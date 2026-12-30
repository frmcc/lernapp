"use client";
// concepts · useConceptQueue: the build queue under engine "team" — „Im Bau“ and the library's badges polled while lectures build, Stoppen / Fortsetzen

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { LectureBuildView, QueueControlRequest, QueueControlResponse, QueueStatusView } from "@/lib/concepts/library-views";
import type { ConceptDayView } from "@/lib/concepts/study-views";
import { acceptPoll, queuePollMs } from "@/lib/concepts/runde-state";
import { buildMoves, requestTimeout, stopArms } from "@/lib/concepts/runde-sync";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";

export interface UseConceptQueueParams {
  /** Granted and engine "team" (useConceptDesk); false keeps every effect and control inert. */
  active: boolean;
  /** The deck's day view: its `building` lectures start and key the poll. */
  day: ConceptDayView | null;
  activeTab: string;
  activeTabRef: RefObject<string>;
  /** Forced, coalesced deck refetch (useConceptDesk). */
  fetchDeck: () => Promise<void>;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

type Control = QueueControlRequest["action"];

/** The tabs that show the builds: the desk's „Im Bau“ and the library's lecture badges (P13). */
const watching = (tab: string | null): boolean => tab === "dashboard" || tab === "library";

/** A failed control's toast; a 409 (nothing in that state any more) refreshes quietly instead. */
function controlFailedText(action: Control, de: boolean): string {
  if (action === "stop") return de ? "Stoppen ging nicht — versuch es nochmal." : "Stopping failed — try again.";
  if (action === "resume") return de ? "Fortsetzen ging nicht — versuch es nochmal." : "Resuming failed — try again.";
  return de ? "Nochmal bauen ging nicht — versuch es nochmal." : "Building again failed — try again.";
}

async function readQueue(): Promise<QueueStatusView | null> {
  try {
    const res = await fetch("/api/concepts/queue", { signal: requestTimeout(globalThis.AbortSignal) });
    if (!res.ok) throw new Error(`Server returned status ${res.status}`);
    return (await res.json()) as QueueStatusView;
  } catch (err) {
    console.error("Failed to load the build queue:", err); // the next tick tries again
    return null;
  }
}

/**
 * Called only by useConceptDesk.ts (hooks rule 2). The desk's „Im Bau“ and the library's badges
 * under engine "team" (book §6.6 item 6, §6.7, §6.9): while the dashboard or the library tab is
 * visible and the day view lists lectures whose build moves on by itself (`runde-sync.ts ›
 * buildMoves`: a stopped, failed or finished one waits for his tap), GET /api/concepts/queue at once
 * and then every `runde-state.ts › queuePollMs` (it idles after a stretch without change); again at
 * once when those lecture ids change.
 * `lectures` is null until the poll's first answer and again once it stops, so the desk shows
 * `day.building` meanwhile. Stop / resume / retry post one lecture and show the full list the
 * server answers, then refetch the deck; a stop says „Gestoppt — nichts gespeichert.“ only for a
 * lecture its cleanup removed (`removed`), „Gestoppt.“ for one that left the list otherwise —
 * a stopped lecture that stays shows „gestoppt“ with „Fortsetzen“. „Stoppen“ arms first
 * (`stopArmedId`, `runde-sync.ts › stopArms`): a second press within ARM_CONFIRM_MS sends. A lecture
 * leaving the shown list refetches the deck. Every request gives up after `› requestTimeout`. Inert
 * while !active: no request and no timer, and every control returns first.
 */
export function useConceptQueue({ active, day, activeTab, activeTabRef, fetchDeck, addToast, language }: UseConceptQueueParams) {
  const de = language !== "english"; // German unless the account is English
  const buildingIds = active && day ? day.building.filter(buildMoves).map((b) => b.lectureId).join(",") : "";
  const polling = buildingIds !== "" && watching(activeTab);

  /** The last list the server answered, for the building ids it answered under. */
  const [snapshot, setSnapshot] = useState<{ ids: string; lectures: LectureBuildView[] } | null>(null);
  // Live mirrors for the async paths (written after commit; their first values serve the first render).
  const activeRef = useRef(active);
  const dayRef = useRef(day);
  const idsRef = useRef(buildingIds);
  /** What the desk shows now: the last answered list, null = `day.building`. */
  const listRef = useRef<LectureBuildView[] | null>(null);
  useEffect(() => {
    activeRef.current = active;
    dayRef.current = day;
    idsRef.current = buildingIds;
  }, [active, day, buildingIds]);
  /** A control's POST bumps the epoch: a poll sent before it, or answering while it runs, is dropped. */
  const epochRef = useRef(0);
  const inFlightRef = useRef(0);
  const busyRef = useRef<Set<string>>(new Set());

  /** Show an answered list; a lecture that left the shown one has finished or was removed (the deck
   *  is refetched: true). */
  const show = useCallback((lectures: LectureBuildView[]): boolean => {
    const before = (listRef.current ?? dayRef.current?.building ?? []).map((l) => l.lectureId);
    listRef.current = lectures;
    setSnapshot({ ids: idsRef.current, lectures });
    const now = new Set(lectures.map((l) => l.lectureId));
    const left = before.some((id) => !now.has(id));
    if (left) void fetchDeck();
    return left;
  }, [fetchDeck]);

  /** One read outside the poll's rhythm (after a refused control); a poll in its way wins. */
  const refresh = useCallback(async () => {
    const sent = epochRef.current;
    const view = await readQueue();
    if (view && activeRef.current && acceptPoll(sent, epochRef.current, inFlightRef.current)) show(view.lectures);
  }, [show]);

  useEffect(() => {
    if (!polling) return;
    let stopped = false;
    let timer = 0;
    let changedAt = Date.now();
    let last = "";
    listRef.current = null;
    const tick = async () => {
      if (stopped) return;
      // Watching = the dashboard or the library tab and a visible page; otherwise the tick only reschedules.
      if (watching(activeTabRef.current) && document.visibilityState === "visible" && inFlightRef.current === 0) {
        const sent = epochRef.current;
        const view = await readQueue();
        if (stopped) return;
        if (view && acceptPoll(sent, epochRef.current, inFlightRef.current)) {
          const sig = JSON.stringify(view.lectures);
          if (sig !== last) { last = sig; changedAt = Date.now(); }
          show(view.lectures);
        }
      }
      if (!stopped) timer = window.setTimeout(() => { void tick(); }, queuePollMs(Date.now() - changedAt));
    };
    void tick();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      listRef.current = null;
      setSnapshot(null);
    };
  }, [polling, buildingIds, activeTabRef, show]);

  const control = useCallback(async (action: Control, lectureId: string) => {
    if (!activeRef.current || busyRef.current.has(lectureId)) return;
    busyRef.current.add(lectureId);
    epochRef.current += 1;
    inFlightRef.current += 1;
    let status = 0;
    try {
      const body: QueueControlRequest = { action, lectureId };
      const res = await fetch("/api/concepts/queue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: requestTimeout(globalThis.AbortSignal),
      });
      status = res.status;
      if (res.ok) {
        const view = (await res.json()) as QueueControlResponse;
        // The day's „Im Bau“ (and so the poll) follows the new states: the deck once, either way.
        if (!show(view.lectures)) void fetchDeck();
        if (action === "stop" && view.removed.includes(lectureId)) {
          addToast("success", de ? "Gestoppt — nichts gespeichert." : "Stopped — nothing was saved.");
        } else if (action === "stop" && !view.lectures.some((l) => l.lectureId === lectureId)) {
          addToast("success", de ? "Gestoppt." : "Stopped.");
        }
        return;
      }
    } catch (err) {
      console.error(`Queue ${action} failed:`, err);
    } finally {
      inFlightRef.current -= 1;
      busyRef.current.delete(lectureId);
    }
    if (status === 409) { void refresh(); return; } // already in that state (another tap, another device)
    if (status === 404) { void fetchDeck(); return; } // the lecture is gone
    addToast("error", controlFailedText(action, de));
  }, [show, refresh, fetchDeck, addToast, de]);

  // „Stoppen“ arms first: before a verified fact a stop discards the whole upload, every topic of it
  // (P10R2-SEC-01). The first press arms the lecture (the badge reads „Stoppen?“ with the cost), a
  // second within ARM_CONFIRM_MS sends; the arm lapses after it.
  const [stopArmedId, setStopArmedId] = useState<string | null>(null);
  const armRef = useRef<{ lectureId: string; at: number } | null>(null);
  useEffect(() => {
    if (!stopArmedId) return;
    const id = window.setTimeout(() => { armRef.current = null; setStopArmedId(null); }, ARM_CONFIRM_MS);
    return () => window.clearTimeout(id);
  }, [stopArmedId]);
  const stop = useCallback((lectureId: string) => {
    if (!activeRef.current) return;
    const now = Date.now();
    if (stopArms(armRef.current, lectureId, now)) {
      armRef.current = { lectureId, at: now };
      setStopArmedId(lectureId);
      return;
    }
    armRef.current = null;
    setStopArmedId(null);
    void control("stop", lectureId);
  }, [control]);
  const resume = useCallback((lectureId: string) => control("resume", lectureId), [control]);
  const retry = useCallback((lectureId: string) => control("retry", lectureId), [control]);

  const lectures = polling && snapshot && snapshot.ids === buildingIds ? snapshot.lectures : null;
  return { lectures, stop, resume, retry, stopArmedId };
}

export type UseConceptQueueResult = ReturnType<typeof useConceptQueue>;
