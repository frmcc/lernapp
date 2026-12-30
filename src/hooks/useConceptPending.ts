"use client";
// concepts · useConceptPending: grades still out under engine "team" — the open Runde's poll, the summary's and day view's result poll, toasts

import { useCallback, useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { acceptPoll, awaited, landedOf, pendingPollMs, type RundeEvent, type RundeState } from "@/lib/concepts/runde-state";
import { beforeOf, landingNotes, liveTextAfter, pollIdsOf, requestTimeout } from "@/lib/concepts/runde-sync";
import { POLL_RESULTS_MS, type AttemptView, type ConceptDayView, type RundeView } from "@/lib/concepts/study-views";

export interface UseConceptPendingParams {
  /** Granted and engine "team" (useConceptDesk); false keeps both polls off. */
  active: boolean;
  state: RundeState;
  /** The live state (useConceptRunde's mirror): a reply compares against what is on screen NOW. */
  stateRef: RefObject<RundeState>;
  dispatch: Dispatch<RundeEvent>;
  /** The deck's day view: its pending ids are polled while no Runde is on screen. */
  day: ConceptDayView | null;
  /** useConceptRunde's mutation epoch and POSTs in flight (`runde-state.ts › acceptPoll`). */
  epochRef: RefObject<number>;
  inFlightRef: RefObject<number>;
  fetchDeck: () => Promise<void>;
  refreshBalance: () => void;
  /** The Runde is gone on the server: reset, refetch the deck, say so. */
  rundeGone: () => void;
  activeTabRef: RefObject<string>;
  setActiveTab: Dispatch<SetStateAction<string>>;
  openResult: (attemptId: string | null) => void;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

/** Between a landing (or a turned-away read) and the next read of the ended Runde's summary. */
const SUMMARY_RECOUNT_MS = 1_000;

/** What the Runde poll shows, without the server's clock: a change keeps the poll fast. */
const signatureOf = (r: RundeView) => JSON.stringify([
  r.queue, r.pending, r.summary !== null, r.items.length, r.attempts.map((a) => [a.id, a.state, a.appeal?.state ?? null, a.queuePos]),
]);

/**
 * Called only by useConceptRunde.ts (hooks rule 2). Grades that are still out (book §6.9):
 * - the open Runde, while it awaits a grade or an appeal (`runde-state.ts › awaited`): GET
 *   /api/concepts/runde/[id] at `› pendingPollMs` (slower after a stretch without change), paused
 *   while the page is hidden, at once when it shows again; never sent beside one of the Runde's
 *   POSTs, and its reply dropped when one went out meanwhile (`› acceptPoll`);
 * - outside it — the summary of an ended Runde, or the day view's pending ids without a settled
 *   view (`runde-sync.ts › pollIdsOf`) — GET /api/concepts/attempts?ids= every POLL_RESULTS_MS while
 *   visible, until none is left; a day id is compared as `runde-sync.ts › beforeOf` has it.
 * [2026-12-30] A result that lands on an ended Runde's summary has the summary read anew (GET /api/concepts/runde/[id],
 *   repeated until one is accepted — the „seen“ the landing itself sends turns the first away): its first tries and „n in
 *   Arbeit“ are the server's count, and stood still under results already graded.
 * Every landing (`› landedOf`) refreshes the balance and refetches the day view while it is shown;
 * `runde-sync.ts › landingNotes` says it — off the dashboard a toast per result that leads back to
 * it, on it the desk's live region (`liveText`, `› liveTextAfter`: a repeated line is spoken again).
 * Both polls give up a GET after `› requestTimeout` like a failed one and poll on (P10R2-COR-08).
 */
export function useConceptPending({
  active, state, stateRef, dispatch, day, epochRef, inFlightRef, fetchDeck, refreshBalance, rundeGone, activeTabRef, setActiveTab,
  openResult, addToast, language,
}: UseConceptPendingParams) {
  const de = language !== "english"; // German unless the account is English
  /** What the desk's live region says about the last landings while he is on the dashboard. */
  const [liveText, setLiveText] = useState("");
  /** The ended Runde whose summary a landing left behind; a new object per landing. */
  const [recount, setRecount] = useState<{ rundeId: string } | null>(null);

  const announce = useCallback((landed: AttemptView[]) => {
    if (landed.length === 0) return;
    refreshBalance();
    if (stateRef.current.phase === "idle") void fetchDeck();
    const notes = landingNotes(landed, activeTabRef.current === "dashboard", de);
    if (notes.live) setLiveText((prev) => liveTextAfter(prev, notes.live));
    for (const t of notes.toasts) {
      addToast("undo", t.text, {
        action: { label: de ? "Ansehen" : "View", onClick: () => { setActiveTab("dashboard"); openResult(t.id); } },
      });
    }
  }, [refreshBalance, stateRef, fetchDeck, activeTabRef, addToast, de, setActiveTab, openResult]);

  // ---- The open Runde
  const pollRundeId = active && state.runde && !state.ended && awaited(state).length > 0 ? state.runde.id : null;
  useEffect(() => {
    if (!pollRundeId) return;
    let stopped = false;
    let busy = false;
    let timer = 0;
    let changedAt = Date.now();
    let last = "";
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void tick(); }, pendingPollMs(Date.now() - changedAt));
    };
    const tick = async () => {
      if (stopped || busy) return;
      if (document.visibilityState !== "visible") return; // paused: the page showing again polls at once
      if (inFlightRef.current > 0) { schedule(); return; } // never beside one of the Runde's POSTs
      busy = true;
      const sent = epochRef.current;
      try {
        const res = await fetch(`/api/concepts/runde/${encodeURIComponent(pollRundeId)}`, { signal: requestTimeout(globalThis.AbortSignal) });
        if (stopped) return;
        if (res.status === 404) { stopped = true; rundeGone(); return; }
        if (!res.ok) throw new Error(`Server returned status ${res.status}`);
        const runde = (await res.json()) as RundeView;
        if (stopped) return;
        const sig = signatureOf(runde);
        if (sig !== last) { last = sig; changedAt = Date.now(); }
        // Applied only where the reducer takes a poll (never over a reload after a 409), so a
        // landing is announced exactly once.
        const now = stateRef.current;
        if (acceptPoll(sent, epochRef.current, inFlightRef.current) && now.phase !== "loading" && now.phase !== "checking") {
          const landed = landedOf(now.views, runde.attempts);
          dispatch({ type: "polled", runde });
          announce(landed);
        }
      } catch (err) {
        console.error("Runde poll failed:", err); // the next tick tries again
      } finally {
        busy = false;
      }
      if (!stopped) schedule();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState !== "visible" || stopped) return;
      window.clearTimeout(timer);
      void tick();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    schedule();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [pollRundeId, epochRef, inFlightRef, stateRef, dispatch, announce, rundeGone]);

  // ---- Outside the Runde: the ended Runde's summary, or the day view
  const fromDay = active && state.phase === "idle";
  const idsKey = pollIdsOf(state, day?.pendingIds ?? null, active).join(",");
  useEffect(() => {
    if (!idsKey) return;
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      if (stopped) return;
      if (document.visibilityState === "visible" && inFlightRef.current === 0) {
        const sent = epochRef.current;
        try {
          const res = await fetch(`/api/concepts/attempts?ids=${encodeURIComponent(idsKey)}`, { signal: requestTimeout(globalThis.AbortSignal) });
          if (!res.ok) throw new Error(`Server returned status ${res.status}`);
          const { attempts } = (await res.json()) as { attempts: AttemptView[] };
          if (!stopped && acceptPoll(sent, epochRef.current, inFlightRef.current)) {
            const views = stateRef.current.views;
            const landed = landedOf(fromDay ? beforeOf(views, idsKey.split(","), attempts) : views, attempts);
            dispatch({ type: "landed", attempts });
            announce(landed);
            const ended = stateRef.current.phase === "summary" ? stateRef.current.runde : null;
            if (landed.length && ended) setRecount({ rundeId: ended.id });
          }
        } catch (err) {
          console.error("Result poll failed:", err); // the next tick tries again
        }
      }
      if (!stopped) timer = window.setTimeout(() => { void tick(); }, POLL_RESULTS_MS);
    };
    timer = window.setTimeout(() => { void tick(); }, POLL_RESULTS_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [idsKey, fromDay, epochRef, inFlightRef, stateRef, dispatch, announce]);

  // ---- The ended Runde's summary, once a result landed on it
  const recountId = active && state.phase === "summary" && recount?.rundeId === state.runde?.id ? recount : null;
  useEffect(() => {
    if (!recountId) return;
    let stopped = false;
    let timer = 0;
    const tick = async () => {
      if (document.visibilityState === "visible" && inFlightRef.current === 0) {
        const sent = epochRef.current;
        try {
          const res = await fetch(`/api/concepts/runde/${encodeURIComponent(recountId.rundeId)}`, { signal: requestTimeout(globalThis.AbortSignal) });
          if (stopped || res.status === 404) return;
          if (!res.ok) throw new Error(`Server returned status ${res.status}`);
          const runde = (await res.json()) as RundeView;
          if (stopped) return;
          if (acceptPoll(sent, epochRef.current, inFlightRef.current)) {
            dispatch({ type: "polled", runde });
            setRecount(null);
            return;
          }
        } catch (err) {
          console.error("Summary read failed:", err); // the next tick tries again
        }
      }
      if (!stopped) timer = window.setTimeout(() => { void tick(); }, SUMMARY_RECOUNT_MS);
    };
    timer = window.setTimeout(() => { void tick(); }, SUMMARY_RECOUNT_MS);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [recountId, epochRef, inFlightRef, dispatch]);

  return { liveText };
}

export type UseConceptPendingResult = ReturnType<typeof useConceptPending>;
