"use client";
// concepts · useConceptMock: the Probeklausur under engine "team" — the forecast, the sitting's soft timer, „Abgeben“, the result, its day

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import type { UseConceptAnswersResult } from "@/hooks/useConceptAnswers";
import { hasAnswer } from "@/lib/concepts/answer-compose";
import { MOCK_TICK_MS, mockRefusalText, mockRemainingMs } from "@/lib/concepts/library-sync";
import { answerOf, shownAnswer, type RundeAnswer, type RundeControls, type RundeDraft, type RundeEvent, type RundeState } from "@/lib/concepts/runde-state";
import { requestTimeout } from "@/lib/concepts/runde-sync";
import { POLL_RESULTS_MS, type MockRequest, type MockView, type RundeView } from "@/lib/concepts/study-views";

// useLayoutEffect on the client (the live mirrors are current before the next event), useEffect
// during the SSR pass (silences React's server warning). (PP-1, hooks rule 9)
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export interface UseConceptMockParams {
  /** Granted and engine "team" (useConceptDesk); false keeps every effect and control inert. */
  active: boolean;
  /** useConceptRunde's state, its dispatch, its loader (a view in, its sheet drafts restored) and its controls. */
  state: RundeState;
  dispatch: Dispatch<RundeEvent>;
  loaded: (runde: RundeView) => void;
  controls: RundeControls;
  /** useConceptRunde's answer send (true once the server took it) and the quick drafts the sitting shows. */
  save: (a: RundeAnswer) => Promise<boolean | undefined>;
  drafts: Readonly<Record<string, RundeDraft>>;
  /** v2's answer maps (useConceptAnswers): a sheet's or chain's typed text and scribble. */
  individualAnswers: UseConceptAnswersResult["individualAnswers"];
  answerSketches: UseConceptAnswersResult["answerSketches"];
  /** The tab on screen: the sitting's timer ticks only on the dashboard, where the sitting shows. */
  activeTab: string;
  setActiveTab: Dispatch<SetStateAction<string>>;
  /** Forced, coalesced deck refetch (useConceptDesk). */
  fetchDeck: () => Promise<void>;
  /** The exam panel's profiles (useConceptProfiles › refresh, through the library): its mock card follows. */
  refreshProfiles: () => void;
  clearConceptAnswers: UseConceptAnswersResult["clearConceptAnswers"];
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

/** The mock he is about to sit (`MockView.id` and its planned day: „früher als geplant …“ before it). */
export interface MockTarget { mockId: string; day: string | null }

type Sent<T> = { ok: true; body: T } | { ok: false; status: number; error: string | null };

/** A POST of the mock: the reply's body, or its status and `{error}` (0 = no reply). */
async function post<T>(url: string, body: unknown): Promise<Sent<T>> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: requestTimeout(globalThis.AbortSignal) });
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: unknown } | null;
      return { ok: false, status: res.status, error: typeof data?.error === "string" ? data.error : null };
    }
    return { ok: true, body: (await res.json()) as T };
  } catch (err) {
    console.error(`POST ${url} failed:`, err);
    return { ok: false, status: 0, error: null };
  }
}

/** The submitted sitting as the server has it now (its result), or null when it cannot be read. */
async function readRunde(rundeId: string): Promise<RundeView | null> {
  try {
    const res = await fetch(`/api/concepts/runde/${encodeURIComponent(rundeId)}`, { signal: requestTimeout(globalThis.AbortSignal) });
    return res.ok ? ((await res.json()) as RundeView) : null;
  } catch (err) {
    console.error("Failed to load the mock result:", err); // the next tick tries again
    return null;
  }
}

/** The phases of a sitting on screen (the answers, a check, „{n} unbeantwortet — trotzdem abgeben?“). */
const SITTING: ReadonlySet<RundeState["phase"]> = new Set<RundeState["phase"]>(["answering", "checking", "confirmSubmit"]);
const sheetLike = (i: RundeView["items"][number]): boolean => i.answerMode === "sheet" || i.answerMode === "chain";
type Sheet = Pick<UseConceptMockParams, "drafts" | "individualAnswers" | "answerSketches">;
/** What an item's answer in the sitting is compared by: a quick item's as `answerOf` sends it; a sheet's or chain's typed
 *  text and scribble — a chain keeps its text after a step in a sitting, so unchanged it is no next step's answer. */
function draftSig(item: RundeView["items"][number], d: Sheet): string {
  const id = item.id;
  return JSON.stringify(sheetLike(item) ? [d.individualAnswers[id] ?? "", d.answerSketches[id] ?? ""] : answerOf(item, d.drafts[id]));
}

/**
 * Called only by useConceptDesk.ts (hooks rule 2), after useConceptRunde. The Probeklausur under engine
 * "team" (book §6.5 „Mock mode“, §6.8, O22) over the Runde's reducer: `openPredict` shows the forecast
 * on the dashboard (from the day view, or another mock's forecast; during a Runde „Beende erst die
 * laufende Runde.“ instead); `start`
 * puts the Runde in `loading` and POSTs /api/concepts/mock {action:"start", mockId, predicted} — its
 * view loads like a Runde's (drafts restored), a refusal goes back to the day with its sentence
 * (`library-sync.ts › mockRefusalText`; no reply: back to the forecast); „Abgeben“ in the sitting
 * (`confirmSubmit`) first saves the item on screen when it holds an answer not yet saved — what
 * „Speichern“ / Enter would record (`runde-state.ts › shownAnswer`), never again unchanged — and asks
 * only once that is in (a failed save keeps the sitting, the Runde's own refusal shows; VIS14-2); the
 * confirm row's `submit` (its item inert under it, saved when the row opened; from "answering" it saves
 * first too) POSTs the Runde's {action:"submit"}, shows the result and clears the sitting's drafts; `accept` / `move` fix a
 * mock's day. While a sitting with an end is on screen, `remainingMs` ticks every MOCK_TICK_MS from
 * the server's clock (`› mockRemainingMs`) — it never submits by itself; while the result is
 * provisional, GET /api/concepts/runde/[id] every POLL_RESULTS_MS on a visible page (checked in the
 * tick, no listener) brings its head (the answers' grades land through useConceptPending). Every
 * request gives up after `runde-sync.ts › requestTimeout`. Inert while !active: no request, timer or
 * listener, and every control returns first.
 */
export function useConceptMock({
  active, state, dispatch, loaded, controls, save, drafts, individualAnswers, answerSketches, activeTab, setActiveTab, fetchDeck,
  refreshProfiles, clearConceptAnswers, addToast, language,
}: UseConceptMockParams) {
  const de = language !== "english"; // German unless the account is English
  const [predict, setPredict] = useState<MockTarget | null>(null);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** The timer's last tick: the sitting's view it counted from (`syncKey`) and the ms left then. */
  const [tick, setTick] = useState<{ key: string; ms: number } | null>(null);

  const runde = state.runde;
  /** The sitting's view as loaded: a reload (its new `serverNow`) restarts the count from the server's clock. */
  const syncKey = runde ? `${runde.id}|${runde.serverNow}` : "";
  // Live mirrors: replies and ticks decide on the CURRENT Runde, never on a closure's.
  const activeRef = useRef(active);
  const stateRef = useRef(state);
  const controlsRef = useRef(controls);
  const predictRef = useRef(predict);
  /** Bumped while the Runde is back on the day view: a start answered after a pause is dropped. */
  const sessionRef = useRef(0);
  /** When the sitting's view arrived (client clock), for `› mockRemainingMs`. */
  const syncRef = useRef<{ key: string; at: number }>({ key: "", at: 0 });
  const sheetRef = useRef<Sheet>({ drafts, individualAnswers, answerSketches });
  /** Per sitting, each item's last saved answer (`draftSig`) as it stood when the server took it; the last one seen; the view
   *  (`syncKey`) whose answered chains were taken as saved. Reset per sitting — defensive: the pool never serves an item twice. */
  const savedRef = useRef<{ rundeId: string; sigs: Map<string, string>; last: string | null; synced: string }>({ rundeId: "", sigs: new Map(), last: null, synced: "" });
  useIsoLayoutEffect(() => {
    activeRef.current = active;
    stateRef.current = state;
    controlsRef.current = controls;
    predictRef.current = predict;
    sheetRef.current = { drafts, individualAnswers, answerSketches };
    if (state.phase === "idle") sessionRef.current += 1;
    if (syncKey !== syncRef.current.key) syncRef.current = { key: syncKey, at: Date.now() };
    // A sitting's answer just taken ("answered"; fields stay read-only while it is checked): what he had typed then.
    const r = state.runde, last = state.lastAttempt, saved = savedRef.current;
    if (r?.mode !== "mock") return;
    if (saved.rundeId !== r.id) savedRef.current = { rundeId: r.id, sigs: new Map(), last: null, synced: "" };
    // [P14 visual-check review VISREV-01; recheck RC-04] A view loaded (a reload, a resume): a chain he answered in it counts as
    // saved as its restored text stands (`loaded` restores the drafts in the same render), so its kept step-1 text never goes out
    // as step 2's answer. A written answer is not seeded: its restored draft may be an edit typed after the save (autosaved), and
    // sending it once more is harmless (the latest counts). One saved in this mount keeps what it had.
    if (savedRef.current.synced !== syncKey) {
      savedRef.current.synced = syncKey;
      const answered = new Set(r.attempts.filter((a) => a.state !== "void").map((a) => a.itemId));
      for (const i of r.items) if (i.answerMode === "chain" && answered.has(i.id) && !savedRef.current.sigs.has(i.id)) savedRef.current.sigs.set(i.id, draftSig(i, sheetRef.current));
    }
    const item = last && last.id !== savedRef.current.last ? r.items.find((i) => i.id === last.itemId) : undefined;
    if (item) savedRef.current.sigs.set(item.id, draftSig(item, sheetRef.current));
    savedRef.current.last = last?.id ?? null;
  }, [active, state, controls, predict, syncKey, drafts, individualAnswers, answerSketches]);
  const startingRef = useRef(false);
  const submittingRef = useRef(false);
  const confirmingRef = useRef(false);

  /** „Probeklausur starten“ (the exam panel, the day view): the forecast first, on the dashboard. */
  const openPredict = useCallback((t: MockTarget) => {
    if (!activeRef.current) return;
    const phase = stateRef.current.phase;
    if (phase !== "idle" && phase !== "predict") {
      addToast("error", de ? "Beende erst die laufende Runde." : "Finish the current round first.");
      return;
    }
    setPredict(t);
    dispatch({ type: "predict" });
    setActiveTab("dashboard");
  }, [addToast, de, dispatch, setActiveTab]);

  /** „Los geht's“ with his forecast (0–100). */
  const start = useCallback(async (predicted: number) => {
    const target = predictRef.current;
    if (!activeRef.current || !target || stateRef.current.phase !== "predict" || startingRef.current) return;
    const session = sessionRef.current;
    startingRef.current = true;
    setStarting(true);
    dispatch({ type: "load" });
    const body: MockRequest = { action: "start", mockId: target.mockId, predicted };
    const r = await post<RundeView>("/api/concepts/mock", body);
    startingRef.current = false;
    setStarting(false);
    if (session !== sessionRef.current) return; // paused meanwhile: the day view stays
    if (r.ok) { loaded(r.body); return; }
    const lost = r.status === 0 || r.status >= 500;
    dispatch({ type: "failed", reason: lost ? "network" : "refused" }); // no Runde yet: back on the day view
    if (r.status === 409 && r.error === "engine") { void fetchDeck(); return; } // the desk turns back to the ladder
    addToast("error", mockRefusalText(r.status, r.error, de));
    if (lost) { dispatch({ type: "predict" }); return; } // his forecast again, to send once more
    void fetchDeck();
    refreshProfiles();
  }, [dispatch, loaded, fetchDeck, addToast, de, refreshProfiles]);

  /** The item on screen holds an answer not saved (typed, never „Speichern“ / Enter; or changed since): saved now, as
   *  „Speichern“ would. True when nothing is left unsaved; false when the save did not go through. */
  const saveShown = useCallback(async (): Promise<boolean> => {
    const s = stateRef.current, d = sheetRef.current;
    const a = shownAnswer(s, d.drafts, (id) => hasAnswer(id, d.individualAnswers, d.answerSketches));
    const item = a && s.runde?.items.find((i) => i.id === a.itemId);
    if (!a || !item || (savedRef.current.rundeId === s.runde?.id && savedRef.current.sigs.get(item.id) === draftSig(item, d))) return true;
    return (await save(a)) === true;
  }, [save]);

  /** „Abgeben“ in the sitting (its header's, the bar's): the item on screen saved first, then „{n} unbeantwortet …“. */
  const confirmSubmit = useCallback(async () => {
    if (!activeRef.current || confirmingRef.current) return;
    confirmingRef.current = true;
    try {
      if (await saveShown()) dispatch({ type: "confirmSubmit" });
    } finally {
      confirmingRef.current = false;
    }
  }, [dispatch, saveShown]);
  const cancelSubmit = useCallback(() => { if (activeRef.current) dispatch({ type: "cancelSubmit" }); }, [dispatch]);
  /** The forecast's „Zurück“ and the result's way out: the Runde's pause (the day view, refetched). */
  const leave = useCallback(() => { if (activeRef.current) controlsRef.current.pause(); }, []);

  /** „Abgeben“: the answers unseal; the result shows (provisional while grades are out). His drafts of the
   *  sitting go — the sheets' and the quick ones (a pool item served in a later Runde starts empty). From
   *  "answering" the item on screen is saved first; a failed save submits nothing. */
  const submit = useCallback(async () => {
    const s = stateRef.current, sitting = s.runde;
    if (!activeRef.current || !sitting || sitting.mode !== "mock" || (s.phase !== "confirmSubmit" && s.phase !== "answering") || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    const r = (await saveShown()) ? await post<RundeView>(`/api/concepts/runde/${encodeURIComponent(sitting.id)}`, { action: "submit" }) : null;
    submittingRef.current = false;
    setSubmitting(false);
    if (!r) return; // the save's refusal shows in the Runde; the sitting stays
    if (r.ok) {
      dispatch({ type: "submitted", runde: r.body });
      const sheets = r.body.items.filter(sheetLike).map((i) => i.id);
      if (sheets.length) clearConceptAnswers(sheets);
      for (const i of r.body.items) if (!sheetLike(i)) controlsRef.current.setDraft(i.id, {});
      void fetchDeck();
      refreshProfiles();
      return;
    }
    if (r.status === 404 || (r.status === 409 && r.error === "engine")) {
      dispatch({ type: "failed", reason: "runde_gone" });
      void fetchDeck();
      if (r.status === 404) addToast("error", de ? "Diese Runde gibt es nicht mehr — die Übersicht wird neu geladen." : "This round no longer exists — the overview reloads.");
      return;
    }
    if (r.status === 409) { controlsRef.current.resume(sitting.id); return; } // submitted elsewhere or closed: the sitting as it is now
    addToast("error", de ? "Nicht gesendet — nochmal versuchen" : "Not sent — try again");
  }, [dispatch, saveShown, clearConceptAnswers, fetchDeck, refreshProfiles, addToast, de]);

  /** „Übernehmen“ (a proposed day) and „Tag wählen“ (another day, pinned). */
  const change = useCallback(async (body: MockRequest): Promise<boolean> => {
    if (!activeRef.current) return false;
    const r = await post<MockView>("/api/concepts/mock", body);
    if (r.ok) {
      void fetchDeck();
      refreshProfiles();
      return true;
    }
    void fetchDeck(); // whatever the answer: the day view (or the ladder desk) as it is now
    if (r.status === 409 && r.error === "engine") return false;
    addToast("error", mockRefusalText(r.status, r.error, de));
    if (r.status === 404 || r.status === 409) refreshProfiles();
    return false;
  }, [fetchDeck, refreshProfiles, addToast, de]);
  const accept = useCallback((mockId: string) => change({ action: "accept", mockId }), [change]);
  const move = useCallback((mockId: string, day: string) => change({ action: "move", mockId, day }), [change]);

  /** „Fortsetzen“ of a sitting begun before (the exam panel's running mock): back on the dashboard. */
  const resume = useCallback((rundeId: string) => {
    if (!activeRef.current) return;
    setActiveTab("dashboard");
    controlsRef.current.resume(rundeId);
  }, [setActiveTab]);

  // ---- The sitting's soft timer: only while a sitting with an end is on screen (the dashboard tab).
  const sitting = active && !!runde && runde.mode === "mock" && !!runde.endsAt && SITTING.has(state.phase);
  const endsAt = sitting && activeTab === "dashboard" ? runde?.endsAt ?? null : null;
  const serverNow = runde?.serverNow ?? "";
  useEffect(() => {
    if (!endsAt) return;
    const id = window.setInterval(() => {
      const sync = syncRef.current, now = Date.now();
      setTick({ key: syncKey, ms: mockRemainingMs(endsAt, serverNow, sync.key === syncKey ? sync.at : now, now) ?? 0 });
    }, MOCK_TICK_MS);
    return () => window.clearInterval(id);
  }, [endsAt, serverNow, syncKey]);
  // Before the first tick of a view: what its server said was left.
  const remainingMs = sitting && runde ? (tick?.key === syncKey ? tick.ms : mockRemainingMs(runde.endsAt, runde.serverNow, 0, 0)) : null;

  // ---- The provisional result: its head polled until every grade is in.
  const resultId = active && state.phase === "submitted" && runde?.mode === "mock" && runde.mockResult?.provisional ? runde.id : null;
  useEffect(() => {
    if (!resultId) return;
    let stopped = false, busy = false;
    const id = window.setInterval(() => {
      if (stopped || busy || document.visibilityState !== "visible") return;
      busy = true;
      void readRunde(resultId).then((view) => {
        busy = false;
        const now = stateRef.current;
        if (stopped || !view?.mockResult || now.phase !== "submitted" || now.runde?.id !== resultId) return;
        // Only the head: the answers' grades land (and are said) through useConceptPending's poll.
        dispatch({ type: "polled", runde: { ...now.runde, mockResult: view.mockResult } });
      });
    }, POLL_RESULTS_MS);
    return () => {
      stopped = true;
      window.clearInterval(id);
    };
  }, [resultId, dispatch]);

  return {
    predictFor: active && state.phase === "predict" ? predict : null, starting, submitting, remainingMs,
    openPredict, cancelPredict: leave, start, confirmSubmit, cancelSubmit, submit, leave, accept, move, resume,
  };
}

export type UseConceptMockResult = ReturnType<typeof useConceptMock>;
