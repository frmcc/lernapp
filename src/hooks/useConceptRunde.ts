"use client";
// concepts · useConceptRunde: the Runde under engine "team" — rundeReducer over its routes, quick drafts, answer time, the advance after a send, the end

import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { UseConceptAnswersResult } from "@/hooks/useConceptAnswers";
import { useConceptPending } from "@/hooks/useConceptPending";
import { composeAnswer, hasAnswer } from "@/lib/concepts/answer-compose";
import type { ReportReason } from "@/lib/concepts/concept-item-contract";
import { reportThanks } from "@/lib/concepts/concept-labels";
import { introFor } from "@/lib/concepts/runde-results";
import {
  INITIAL_RUNDE_STATE, acceptPoll, attemptBody, chainStepOf, rundeReducer, shouldEnd,
  type RundeAnswer, type RundeControls, type RundeDraft, type RundeState, type TrustForm,
} from "@/lib/concepts/runde-state";
import {
  NO_CLOCK, SEEN_RETRY_MS, advanceAfterOf, answerSignature, clientIdKey, clockHidden, clockSeen, clockShown, draftKeysOf, imagesFit, keepsClientId, newClientAttemptId,
  openRefusalOf, queueGaps, refusalOf, requestTimeout, seenNowIds, seenRetries, seenStillOpen, sendClientId, showKeyOf, shownDrafts, visibleMsOf, type ShowClock,
} from "@/lib/concepts/runde-sync";
import type { AttemptRequest, AttemptResponse, AttemptView, ConceptDayView, ReportResponse, RundeView, TapResponse } from "@/lib/concepts/study-views";
import { ARM_CONFIRM_MS } from "@/lib/ui/ui-timing";

// useLayoutEffect on the client (the live mirrors are current before the next event), useEffect in
// the SSR pass (no server warning). (PP-1, hooks rule 9)
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseConceptRundeParams {
  /** Granted and engine "team" (useConceptDesk); false keeps every effect and control inert. */
  active: boolean;
  /** The deck's day view: its results open with `openResult`, its pending ids feed the result poll. */
  day: ConceptDayView | null;
  /** Forced, coalesced deck refetch (useConceptDesk). */
  fetchDeck: () => Promise<void>;
  refreshBalance: () => void;
  /** The tab on screen: off the dashboard the answer clock stops (the Runde is not on screen there). */
  activeTab: string;
  activeTabRef: RefObject<string>;
  setActiveTab: Dispatch<SetStateAction<string>>;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
  // v2's answer maps (useConceptAnswers): a sheet item's answer, a chain step's text
  individualAnswers: UseConceptAnswersResult["individualAnswers"];
  answerSketches: UseConceptAnswersResult["answerSketches"];
  restoreDrafts: UseConceptAnswersResult["restoreDrafts"];
  clearConceptAnswers: UseConceptAnswersResult["clearConceptAnswers"];
  /** The first-use picture tap's send (useConceptDesk: the tracking route through the library); absent = hidden. */
  confirmImage?: RundeControls["confirmImage"];
}

type Sent<T> = { ok: true; body: T } | { ok: false; status: number; error: string | null };
type TapBody = { action: "override" | "regrade" | "seen" } | { action: "appeal"; text: string };

const rundeUrl = (rundeId: string) => `/api/concepts/runde/${encodeURIComponent(rundeId)}`;
/** A Runde request that hangs fails as a lost one (`runde-sync.ts › requestTimeout`). */
const timeout = (): AbortSignal | undefined => requestTimeout(globalThis.AbortSignal);

async function errorOf(res: Response): Promise<string | null> {
  const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return typeof data?.error === "string" ? data.error : null;
}

/** A POST of the Runde: it bumps the mutation epoch and counts as in flight while it runs, so a poll
 *  sent before it or answering during it is dropped (`runde-state.ts › acceptPoll`). */
async function post<T>(url: string, body: unknown, epochRef: RefObject<number>, inFlightRef: RefObject<number>): Promise<Sent<T>> {
  epochRef.current += 1;
  inFlightRef.current += 1;
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: timeout() });
    if (!res.ok) return { ok: false, status: res.status, error: await errorOf(res) };
    return { ok: true, body: (await res.json()) as T };
  } catch (err) {
    console.error(`POST ${url} failed:`, err);
    return { ok: false, status: 0, error: null };
  } finally {
    inFlightRef.current -= 1;
  }
}

async function readRunde(rundeId: string): Promise<Sent<RundeView>> {
  try {
    const res = await fetch(rundeUrl(rundeId), { signal: timeout() });
    if (!res.ok) return { ok: false, status: res.status, error: await errorOf(res) };
    return { ok: true, body: (await res.json()) as RundeView };
  } catch (err) {
    console.error("Failed to load the Runde:", err);
    return { ok: false, status: 0, error: null };
  }
}

/** One answer as it stands (GET /api/concepts/attempts?ids=); none when it cannot be read. */
async function readAttempt(attemptId: string): Promise<AttemptView | null> {
  try {
    const res = await fetch(`/api/concepts/attempts?ids=${encodeURIComponent(attemptId)}`, { signal: timeout() });
    return res.ok ? ((await res.json()) as { attempts: AttemptView[] }).attempts[0] ?? null : null;
  } catch (err) {
    console.error("Failed to load the answer:", err);
    return null;
  }
}

/**
 * Called only by useConceptDesk.ts (hooks rule 2). The Runde of engine "team" (book §6.4, §6.5):
 * `runde-state.ts › rundeReducer` over the routes of docs/concepts-items.md › "Runde"; what it
 * decides on a reply, a timer or a landing is `runde-sync.ts`'s. Answers carry a client attempt id
 * per Runde, item, chain step and answer until the server has them (a reply naming an item the Runde
 * has no view of reads it anew: `› queueGaps`), the visible time since the item showed
 * (stopped while the page is hidden — a visibilitychange listener only while a Runde is on screen —
 * or another tab is up); every request gives up after
 * RUNDE_REQUEST_TIMEOUT_MS. Quick drafts live here by item id and survive a pause; an accepted
 * answer clears its draft (a mock's keeps it: he may go back to it), yet stays readable above its
 * verdict (`› shownDrafts`). Sheet and chain answers (a calculation's working area too) live in v2's
 * answer maps, a twin's under its ladder question's key (`› draftKeysOf`), any other's for this Runde only.
 * Timers: the advance after a pro send (a verdict waits for „Weiter“), the armed
 * „Weiß ich nicht“; all end with their phase. The Runde ends on the server once `shouldEnd` holds or
 * a summary button asks; the results in front of him count as seen (`› seenNowIds`). Inert while
 * !active: no request, timer or listener, and every control returns first.
 */
export function useConceptRunde({
  active, day, fetchDeck, refreshBalance, activeTab, activeTabRef, setActiveTab, addToast, language, individualAnswers,
  answerSketches, restoreDrafts, clearConceptAnswers, confirmImage,
}: UseConceptRundeParams) {
  const de = language !== "english"; // German unless the account is English
  const [state, dispatch] = useReducer(rundeReducer, INITIAL_RUNDE_STATE);
  /** Quick items' drafts by item id: cleared when that item's answer is in, kept over a pause. */
  const [drafts, setDrafts] = useState<Record<string, RundeDraft>>({});
  /** The last quick answer the server accepted, as he typed it: shown above its verdict. */
  const [answered, setAnswered] = useState<{ itemId: string; draft: RundeDraft } | null>(null);
  const [openResultId, setOpenResultId] = useState<string | null>(null);

  // Live mirrors: timers and replies decide on the CURRENT Runde, never on a closure's.
  const stateRef = useRef<RundeState>(state);
  const activeRef = useRef(active);
  const dayRef = useRef(day);
  const draftsRef = useRef(drafts);
  const openResultRef = useRef(openResultId);
  useIsoLayoutEffect(() => {
    stateRef.current = state;
    activeRef.current = active;
    dayRef.current = day;
    draftsRef.current = drafts;
    openResultRef.current = openResultId;
  }, [state, active, day, drafts, openResultId]);
  const epochRef = useRef(0);
  const inFlightRef = useRef(0);
  /** Bumped by a pause: a start or resume answering after it is dropped. */
  const sessionRef = useRef(0);
  /** `runde-sync.ts › clientIdKey` → the id its answer carries until the server confirmed it, with the
   *  answer it was sent with (`› answerSignature`: an edited answer goes under a new id). */
  const clientIdsRef = useRef<Map<string, { id: string; sig: string }>>(new Map());
  /** Attempts whose „seen“ is on its way or went through (never two at once; a failed one may go again). */
  const seenPostedRef = useRef<Set<string>>(new Set());
  /** A failed „seen“'s one background retry, waiting `runde-sync.ts › SEEN_RETRY_MS`, by attempt id. */
  const seenRetryRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const endingRef = useRef<{ rundeId: string; done: Promise<void> } | null>(null);
  const clockRef = useRef<ShowClock>(NO_CLOCK);
  const prevPhaseRef = useRef(state.phase);

  const rundeGone = useCallback(() => {
    dispatch({ type: "failed", reason: "runde_gone" });
    void fetchDeck();
    addToast("error", de ? "Diese Runde gibt es nicht mehr — die Übersicht wird neu geladen." : "This round no longer exists — the overview reloads.");
  }, [fetchDeck, addToast, de]);

  /** A fetched view in place; its sheets' drafts restored. A draft's `savedAt` is this device's clock, `startedAt` the
   *  server's: the start goes in on the device's clock — now minus how long ago the server says it began — so a phone clock
   *  off the server's neither deletes an unsent answer typed in this Runde nor brings back one typed before it. */
  const loaded = useCallback((runde: RundeView) => {
    dispatch({ type: "loaded", runde });
    const ago = Date.parse(runde.serverNow) - Date.parse(runde.startedAt);
    restoreDrafts(runde.items.filter((i) => i.answerMode === "sheet" || i.answerMode === "chain").map((i) => i.id), draftKeysOf(runde.items), runde.id,
      Number.isFinite(ago) ? Date.now() - ago : Date.parse(runde.startedAt));
  }, [restoreDrafts]);

  /** A start's or resume's answer (`runde-sync.ts › openRefusalOf`). 404: today's plan has no such
   *  Runde; the engine switched back to "ladder": the deck shows that desk; anything else: back on
   *  the day view (the reducer leaves `loading` without a Runde), and say so. */
  const opened = useCallback((r: Sent<RundeView>) => {
    if (r.ok) { loaded(r.body); return; }
    const next = openRefusalOf(r.status, r.error);
    if (next === "gone") { rundeGone(); return; }
    dispatch({ type: "failed", reason: next === "deck" ? "runde_gone" : "network" });
    if (next === "deck") void fetchDeck();
    else addToast("error", de ? "Nicht gesendet — nochmal versuchen" : "Not sent — try again");
  }, [loaded, rundeGone, fetchDeck, addToast, de]);

  /** A reply naming an item this Runde holds no view of (`runde-sync.ts › queueGaps`), or a tap that took
   *  items out of its queue (the desk's picture tap): the Runde as the server has it, applied like a poll
   *  when nothing was sent meanwhile — the item is served, not skipped. */
  const refetch = useCallback(async (rundeId: string) => {
    const sent = epochRef.current;
    const r = await readRunde(rundeId);
    if (r.ok && acceptPoll(sent, epochRef.current, inFlightRef.current)) dispatch({ type: "polled", runde: r.body });
  }, []);

  /** After a 409: the Runde as the server has it now. */
  const reload = useCallback(async (rundeId: string) => {
    const r = await readRunde(rundeId);
    if (stateRef.current.runde?.id !== rundeId) return;
    if (r.ok) loaded(r.body);
    else if (r.status === 404) rundeGone();
    else dispatch({ type: "failed", reason: "network" });
  }, [loaded, rundeGone]);

  /** A refused answer or study tap, by status (book §6.5, `runde-sync.ts › refusalOf`). */
  const refused = useCallback((r: { status: number; error: string | null }, rundeId: string) => {
    const { event, then } = refusalOf(r.status, r.error);
    if (then === "gone") { rundeGone(); return; }
    dispatch(event);
    if (then === "deck") void fetchDeck();
    else if (then === "reload") void reload(rundeId);
    else if (then === "item_toast") addToast("error", de ? "Diese Frage gibt es nicht mehr." : "This question no longer exists.");
  }, [fetchDeck, reload, rundeGone, addToast, de]);

  // ---- Entering and leaving a Runde

  const start = useCallback(async (key: string) => {
    if (!activeRef.current || stateRef.current.phase === "loading" || stateRef.current.phase === "checking") return;
    const session = sessionRef.current;
    dispatch({ type: "load" });
    const r = await post<RundeView>("/api/concepts/runde", { action: "start", key }, epochRef, inFlightRef);
    if (session === sessionRef.current) opened(r); // else paused meanwhile
  }, [opened]);

  const resume = useCallback(async (rundeId: string) => {
    if (!activeRef.current || stateRef.current.phase === "loading" || stateRef.current.phase === "checking") return;
    const session = sessionRef.current;
    dispatch({ type: "load" });
    const r = await readRunde(rundeId);
    if (session === sessionRef.current) opened(r);
  }, [opened]);

  /** Pause (Esc, „Pause“): back to the day, the server's Runde untouched; never while checking. The
   *  client attempt ids go: an answer the server kept shows on the reload, an item served anew sends anew. */
  const pause = useCallback(() => {
    const phase = stateRef.current.phase;
    if (!activeRef.current || phase === "idle" || phase === "checking") return;
    sessionRef.current += 1;
    clientIdsRef.current.clear();
    dispatch({ type: "pause" });
    void fetchDeck();
  }, [fetchDeck]);

  /** POST end — once per Runde; nothing once it ended. Resolves when the server answered. */
  const end = useCallback((): Promise<void> => {
    const s = stateRef.current;
    if (!activeRef.current || !s.runde || s.ended) return Promise.resolve();
    const rundeId = s.runde.id;
    if (endingRef.current?.rundeId === rundeId) return endingRef.current.done;
    const done = (async () => {
      const r = await post<RundeView>(rundeUrl(rundeId), { action: "end" }, epochRef, inFlightRef);
      if (r.ok) dispatch({ type: "ended", runde: r.body });
      void fetchDeck();
    })().finally(() => { endingRef.current = null; });
    endingRef.current = { rundeId, done };
    return done;
  }, [fetchDeck]);

  // ---- Answers

  /** Resolves true once the server took the answer (a mock's „Abgeben“ saves the item on screen first). */
  const submit = useCallback(async (a: RundeAnswer) => {
    const s = stateRef.current;
    if (!activeRef.current || !s.runde || s.phase !== "answering") return;
    const item = s.runde.items.find((i) => i.id === a.itemId);
    if (!item) return;
    const rundeId = s.runde.id;
    let answer: RundeAnswer = a;
    let sketches: AttemptRequest["sketches"];
    if (item.answerMode === "sheet") {
      if (!a.dontKnow && !hasAnswer(item.id, individualAnswers, answerSketches)) return;
      const c = composeAnswer(item.id, individualAnswers[item.id] ?? "", answerSketches[item.id], de);
      const images = c.sketches.map(({ label, image }) => ({ label, image }));
      if (!imagesFit(images)) {
        addToast("error", de ? "Zu viele oder zu große Bilder — nimm eins weg." : "Too many or too large images — remove one.");
        return; // the draft stays
      }
      answer = { ...a, text: c.text };
      sketches = images.length ? images : undefined;
    } else if (item.answerMode === "chain") {
      answer = { ...a, stepId: a.stepId ?? chainStepOf(s, item.id)?.key, text: individualAnswers[item.id] ?? "" };
    }
    const idKey = clientIdKey(rundeId, item.id, answer.stepId);
    const sig = answerSignature(answer, sketches);
    const clientAttemptId = sendClientId(clientIdsRef.current.get(idKey), sig, () => newClientAttemptId(globalThis.crypto));
    clientIdsRef.current.set(idKey, { id: clientAttemptId, sig });
    const answerMs = visibleMsOf(clockRef.current, Date.now());
    const typed = draftsRef.current[item.id];
    dispatch({ type: "submit" });
    const r = await post<AttemptResponse>(rundeUrl(rundeId), attemptBody(answer, { clientAttemptId, answerMs, sketches }), epochRef, inFlightRef);
    if (!r.ok) {
      if (!keepsClientId(r.status)) clientIdsRef.current.delete(idKey);
      refused(r, rundeId);
      return;
    }
    clientIdsRef.current.delete(idKey);
    dispatch({ type: "answered", res: r.body });
    if (queueGaps(s.runde, r.body.queue, r.body.appended)) void refetch(rundeId);
    setAnswered(typed ? { itemId: item.id, draft: typed } : null);
    if (s.runde.mode === "mock") return true; // a mock keeps his answers: free navigation shows what he saved
    setDrafts((prev) => {
      if (!(item.id in prev)) return prev;
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    if (["sheet", "chain", "numeric"].includes(item.answerMode)) clearConceptAnswers([item.id]);
    return true;
  }, [individualAnswers, answerSketches, de, addToast, refused, refetch, clearConceptAnswers]);

  /** „Erst ansehen“ on an intake item: a study exposure; the item comes back as recall. */
  const study = useCallback(async (itemId: string) => {
    const s = stateRef.current;
    if (!activeRef.current || !s.runde || s.phase !== "answering") return;
    const rundeId = s.runde.id;
    dispatch({ type: "submit" });
    const r = await post<AttemptResponse>(rundeUrl(rundeId), { action: "study", itemId }, epochRef, inFlightRef);
    if (r.ok) dispatch({ type: "studied", res: r.body });
    else refused(r, rundeId);
  }, [refused]);

  // ---- His taps on a recorded answer, reports

  /** POST /api/concepts/attempts/[id]; on the day view the deck follows (its results, counts). */
  const tap = useCallback(async (attemptId: string, body: TapBody): Promise<Sent<TapResponse>> => {
    const idle = stateRef.current.phase === "idle";
    const r = await post<TapResponse>(`/api/concepts/attempts/${encodeURIComponent(attemptId)}`, body, epochRef, inFlightRef);
    if (r.ok) {
      const on = stateRef.current.runde;
      dispatch({ type: "tapped", res: r.body });
      if (on && r.body.rundeId === on.id && queueGaps(on, r.body.queue, r.body.appended)) void refetch(on.id);
      if (idle) void fetchDeck();
    }
    return r;
  }, [fetchDeck, refetch]);

  const notSent = useCallback((r: Sent<TapResponse>) => {
    if (!r.ok && (r.status === 0 || r.status >= 500)) addToast("error", de ? "Nicht gesendet — nochmal versuchen" : "Not sent — try again");
  }, [addToast, de]);

  const override = useCallback(async (attemptId: string) => {
    if (!activeRef.current) return;
    notSent(await tap(attemptId, { action: "override" }));
  }, [tap, notSent]);

  const regrade = useCallback(async (attemptId: string) => {
    if (!activeRef.current) return;
    notSent(await tap(attemptId, { action: "regrade" }));
  }, [tap, notSent]);

  const appeal = useCallback(async (attemptId: string, text: string) => {
    if (!activeRef.current) return;
    const r = await tap(attemptId, { action: "appeal", text });
    if (r.ok) return;
    // A 409 may answer his own first appeal whose reply was lost (P10R2-COR-05): the answer as it stands
    // — carrying that appeal, it closes the editor (the reducer's `landed`) and nothing is wrong.
    const view = r.status === 409 ? await readAttempt(attemptId) : null;
    if (view) dispatch({ type: "landed", attempts: [view] });
    if (view?.appeal) return;
    addToast("error", r.status === 409
      ? (de ? "Für diese Antwort ist kein Einspruch mehr möglich." : "No appeal is possible for this answer any more.")
      : (de ? "Einspruch ging nicht — versuch es nochmal." : "The appeal failed — try again."));
  }, [tap, addToast, de]);

  /** He opened a graded result: `seen` once per attempt (its RETRY may join his open Runde). One that
   *  failed goes once more in the background while the result stays open (VIS-2: `runde-sync.ts ›
   *  seenRetries`, `› seenStillOpen`); an opening meanwhile sends at once and the retry is dropped. */
  const markSeen = useCallback(async (attemptId: string) => {
    const send = async (retried: boolean): Promise<void> => {
      if (seenPostedRef.current.has(attemptId)) return;
      const waiting = seenRetryRef.current.get(attemptId);
      if (waiting !== undefined) clearTimeout(waiting);
      seenRetryRef.current.delete(attemptId);
      seenPostedRef.current.add(attemptId);
      const r = await tap(attemptId, { action: "seen" });
      if (r.ok) return;
      seenPostedRef.current.delete(attemptId); // the next opening tries again
      if (!seenRetries(r.status, retried)) return;
      seenRetryRef.current.set(attemptId, setTimeout(() => {
        seenRetryRef.current.delete(attemptId);
        if (activeRef.current && seenStillOpen(stateRef.current, openResultRef.current, attemptId)) void send(true);
      }, SEEN_RETRY_MS));
    };
    await send(false);
  }, [tap]);

  const report = useCallback(async (itemId: string, reason: ReportReason, note: string | null, attemptId: string | null) => {
    if (!activeRef.current) return;
    const idle = stateRef.current.phase === "idle";
    const r = await post<ReportResponse>(`/api/concepts/items/${encodeURIComponent(itemId)}`, { action: "report", reason, note, attemptId }, epochRef, inFlightRef);
    if (!r.ok) { addToast("error", de ? "Melden ging nicht — versuch es nochmal." : "Reporting failed — try again."); return; }
    const on = stateRef.current.runde;
    dispatch({ type: "reported", itemId, queue: r.body.queue });
    if (on && queueGaps(on, r.body.queue, [])) void refetch(on.id);
    // Before answering the item has moved on: say what became of it.
    if (attemptId === null) addToast("success", reportThanks(de, on?.items.find((i) => i.id === itemId)?.family === "case_choice"));
    if (idle) void fetchDeck();
  }, [fetchDeck, refetch, addToast, de]);

  /** Opens (or, with null, closes) a result; an unseen graded deep result is marked seen. The result
   *  it closes takes its open appeal editor along (a form that no longer shows holds nothing). */
  const openResult = useCallback((attemptId: string | null) => {
    if (!activeRef.current) return;
    const t = stateRef.current.trust;
    const closing = openResultRef.current;
    if (t?.kind === "appeal" && closing && closing !== attemptId && t.attemptId === closing) dispatch({ type: "closeTrust" });
    setOpenResultId(attemptId);
    if (!attemptId) return;
    const s = stateRef.current;
    const a = s.views[attemptId] ?? s.runde?.attempts.find((x) => x.id === attemptId) ?? dayRef.current?.results.find((x) => x.id === attemptId);
    if (a && a.state === "graded" && a.deep && !a.seen) void markSeen(attemptId);
  }, [markSeen]);

  // ---- Plain moves

  const next = useCallback(() => { if (activeRef.current) dispatch({ type: "next" }); }, []);
  const goto = useCallback((itemId: string) => { if (activeRef.current) dispatch({ type: "goto", itemId }); }, []);
  const armDontKnow = useCallback(() => { if (activeRef.current) dispatch({ type: "armDontKnow" }); }, []);
  const disarm = useCallback(() => { if (activeRef.current) dispatch({ type: "disarm" }); }, []);
  const openTrust = useCallback((form: TrustForm) => { if (activeRef.current) dispatch({ type: "openTrust", form }); }, []);
  const closeTrust = useCallback(() => { if (activeRef.current) dispatch({ type: "closeTrust" }); }, []);
  const setDraft = useCallback((itemId: string, d: RundeDraft) => {
    if (activeRef.current) setDrafts((prev) => ({ ...prev, [itemId]: d }));
  }, []);

  // ---- Effects (all return at once unless active)

  // Answer time: the clock restarts when an item (or chain step) shows anew — not when a failed
  // send hands the same item back.
  const showKey = active ? showKeyOf(state) : null;
  useEffect(() => {
    if (!active) return;
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = state.phase;
    if (!showKey) return;
    if ((prev === "answering" || prev === "checking") && clockRef.current.key === showKey) return;
    clockRef.current = clockShown(showKey, Date.now(), clockHidden(document.visibilityState, activeTabRef.current));
  }, [active, state.phase, showKey, activeTabRef]);

  // …and stops while the page is hidden or another tab is up (no keydown listener: the Runde root owns
  // its keys). A tab switch unmounts the Runde, yet its item stays the one on the clock.
  const onScreen = active && state.phase !== "idle" && state.phase !== "summary";
  useEffect(() => {
    if (!onScreen) return;
    const onVisibilityChange = () => {
      clockRef.current = clockSeen(clockRef.current, clockHidden(document.visibilityState, activeTabRef.current), Date.now());
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [onScreen, activeTabRef]);
  useEffect(() => {
    if (onScreen) clockRef.current = clockSeen(clockRef.current, clockHidden(document.visibilityState, activeTab), Date.now());
  }, [onScreen, activeTab]);

  // The advance after a pro send — once per answer shown, never under a form open on the item on
  // screen; a verdict waits for „Weiter“ ([owner, 2026-10-23]).
  const { lastAttempt, armedDontKnow } = state;
  const advanceAfter = advanceAfterOf(state, active);
  const lastId = lastAttempt?.id ?? null;
  useEffect(() => {
    if (advanceAfter === null) return;
    const id = window.setTimeout(() => dispatch({ type: "autoNext" }), advanceAfter);
    return () => window.clearTimeout(id);
  }, [advanceAfter, lastId]);

  // The armed „Weiß ich nicht“ lapses after the shared grace period.
  const armed = active && armedDontKnow;
  useEffect(() => {
    if (!armed) return;
    const id = window.setTimeout(() => dispatch({ type: "disarm" }), ARM_CONFIRM_MS);
    return () => window.clearTimeout(id);
  }, [armed]);

  // The queue ran out and no quick answer can come back into it: the server closes the Runde.
  const endNow = active && shouldEnd(state);
  useEffect(() => {
    if (endNow) void end();
  }, [endNow, end]);

  // The results in front of him count as seen (`runde-sync.ts › seenNowIds`): a graded deep result in the
  // verdict (a deep „Weiß ich nicht“), and those the ended summary shows open — their RETRYs lead his
  // next Runde instead of waiting for him to reopen them on the day (K-U2).
  const seenNow = seenNowIds(state, active).join(",");
  useEffect(() => {
    if (seenNow) for (const id of seenNow.split(",")) void markSeen(id);
  }, [seenNow, markSeen]);
  // A waiting „seen“ retry never outlives the desk.
  useEffect(() => {
    const retries = seenRetryRef.current;
    return () => {
      for (const t of retries.values()) clearTimeout(t);
      retries.clear();
    };
  }, []);

  const { liveText } = useConceptPending({
    active, state, stateRef, dispatch, day, epochRef, inFlightRef, fetchDeck, refreshBalance, rundeGone, activeTabRef, setActiveTab,
    openResult, addToast, language,
  });

  const controls: RundeControls = useMemo(() => ({
    start, resume, submit, study, next, pause, end, armDontKnow, disarm, goto, openResult, setDraft,
    override, regrade, appeal, report, openTrust, closeTrust, confirmImage: active ? confirmImage ?? null : null,
  }), [
    start, resume, submit, study, next, pause, end, armDontKnow, disarm, goto, openResult, setDraft, override, regrade, appeal,
    report, openTrust, closeTrust, active, confirmImage,
  ]);

  const shown = useMemo(() => shownDrafts(drafts, answered, state), [drafts, answered, state]);
  // ---- „Überblick zuerst“ inside the Runde ([owner, 2026-11-29]): a new lecture's intro before its first question. It is no
  // item: the reducer, the queue and the progress never see it; going on only records the lecture for this Runde and
  // restarts the answer clock, so the time he read the intro is never the item's answer time.
  const [introSeen, setIntroSeen] = useState<{ rundeId: string; lectures: readonly string[] }>({ rundeId: "", lectures: [] });
  const introRundeId = state.runde?.id ?? "";
  const intro = active ? introFor(state.runde, state.cursor, state.phase, introSeen.rundeId === introRundeId ? introSeen.lectures : []) : null;
  const dismissIntro = useCallback((lectureId: string) => {
    setIntroSeen((prev) => ({ rundeId: introRundeId, lectures: [...(prev.rundeId === introRundeId ? prev.lectures : []), lectureId] }));
    if (clockRef.current.key) clockRef.current = clockShown(clockRef.current.key, Date.now(), clockHidden(document.visibilityState, activeTabRef.current));
  }, [introRundeId, activeTabRef]);

  return { state, dispatch, loaded, controls, drafts: shown, openResultId, liveText, refetch, save: submit, intro, dismissIntro };
}

export type UseConceptRundeResult = ReturnType<typeof useConceptRunde>;
