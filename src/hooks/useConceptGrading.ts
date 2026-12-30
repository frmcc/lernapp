"use client";
// concepts · useConceptGrading: Bewerten (NDJSON grade runs into the tray, parallel per batch), the inline assessment, the refill run

import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { useToasts } from "@/components/ui/Toast";
import { composeAnswer, hasAnswer } from "@/lib/concepts/answer-compose";
import {
  CONCEPT_GRADE_RESULT_STEP, CONCEPT_GRADE_STEPS, MAX_BATCH_IMAGES, MAX_BATCH_QUESTIONS,
  type ConceptBatchView, type ConceptDeckData, type ConceptDeckQuestion, type ConceptGradeRequest,
} from "@/lib/concepts/concept-contract";
import type { BgTask } from "@/lib/jobs/bg-tasks";
import { fallbackErrorMsg, STREAM_TIMEOUT_MS, readNdjsonStream } from "@/lib/jobs/ndjson-stream";

export interface UseConceptGradingParams {
  conceptsGranted: boolean;
  deck: ConceptDeckData | null;
  /** Forced, coalesced deck refetch (useConceptDesk). */
  fetchDeck: () => Promise<void>;
  activeTabRef: RefObject<string>;
  setActiveTab: Dispatch<SetStateAction<string>>;
  bgTasks: BgTask[];
  newBgTask: (t: Omit<BgTask, "id" | "startedAt">) => string;
  patchBgTask: (id: string, patch: Partial<BgTask>) => void;
  dismissBgTask: (id: string) => void;
  setPendingWork: Dispatch<SetStateAction<string | null>>;
  setShowCreditsModal: Dispatch<SetStateAction<{ isOpen: boolean; mode: "out" | "buy" }>>;
  refreshBalance: () => void;
  individualAnswers: Record<string, string>;
  answerSketches: Record<string, string>;
  clearConceptAnswers: (questionIds: string[]) => void;
  addToast: ReturnType<typeof useToasts>["addToast"];
  language: string;
}

/** The assessment shown inline on the desk: one batch, its view once loaded. */
export interface ConceptAssessmentState {
  batchId: string;
  view: ConceptBatchView | null;
  loading: boolean;
  /** The last GET failed and no view is held: the desk offers a retry. */
  failed: boolean;
}

/** Every deck question in deck order (rounds as the server planned them). */
function deckQuestions(deck: ConceptDeckData | null): ConceptDeckQuestion[] {
  return deck ? deck.rounds.flatMap((r) => r.questions) : [];
}

/** A refused POST before its stream opened, already worded for the student. */
class RunRefusedError extends Error {}

/**
 * The toast text for a v2 route's JSON refusal (401/403/400/413/404/409 before any stream),
 * instead of the route's English developer string. 402 never lands here (credits wall).
 */
function refusalText(status: number, serverError: string, run: "grade" | "refill", de: boolean): string {
  switch (status) {
    case 401: return de ? "Du bist nicht mehr angemeldet — bitte lade die Seite neu." : "You are signed out — please reload the page.";
    case 403: return /scribble/i.test(serverError)
      ? (de ? "Skizzen-Antworten sind für dein Konto nicht freigeschaltet." : "Sketch answers are not enabled for your account.")
      : (de ? "Konzept-Lernen ist für dein Konto nicht freigeschaltet." : "Concept learning is not enabled for your account.");
    case 413: return de ? "Antworten oder Bilder sind zu groß — kürze den Text oder nimm ein Bild weg." : "Answers or images are too large — shorten the text or remove an image.";
    case 404: return de ? "Diese Fragen gibt es nicht mehr — die Übersicht wird neu geladen." : "These questions no longer exist — reloading the overview.";
    case 409: return de ? "Es läuft bereits ein Lauf — bitte warte, bis er fertig ist." : "A run is already going — please wait until it finishes.";
    case 400: return run === "grade"
      ? (de ? "Die Antworten konnten nicht gesendet werden — bitte lade die Seite neu und versuche es erneut." : "The answers could not be sent — please reload the page and try again.")
      : (de ? "Die Anfrage wurde abgelehnt — bitte lade die Seite neu und versuche es erneut." : "The request was refused — please reload the page and try again.");
    default: return run === "grade"
      ? (de ? "Die Bewertung konnte nicht starten — bitte versuche es erneut." : "Grading could not start — please try again.")
      : (de ? "Die Fragen konnten nicht erstellt werden — bitte versuche es erneut." : "The questions could not be written — please try again.");
  }
}

async function fetchBatchView(batchId: string): Promise<ConceptBatchView | null> {
  try {
    const res = await fetch(`/api/concepts/batches/${encodeURIComponent(batchId)}`);
    if (!res.ok) throw new Error(`Server returned status ${res.status}`);
    return (await res.json()) as ConceptBatchView;
  } catch (err) {
    console.error("Failed to load the concept batch:", err);
    return null;
  }
}

/**
 * Called only by useConceptDesk.ts (hooks rule 2). Inert while !conceptsGranted: every
 * action returns first, so no request is ever sent. Runs are independent (hooks rule 6,
 * keyed by batch): each press locks its own questions while its POST is in flight, the
 * server then marks them "grading" on the deck, and other answered questions can be
 * graded in parallel. `refreshBalance` after every metered run (hooks rule 7).
 */
export function useConceptGrading({
  conceptsGranted, deck, fetchDeck, activeTabRef, setActiveTab, bgTasks, newBgTask, patchBgTask, dismissBgTask,
  setPendingWork, setShowCreditsModal, refreshBalance, individualAnswers, answerSketches,
  clearConceptAnswers, addToast, language,
}: UseConceptGradingParams) {
  const de = language !== "english"; // German unless the account is English
  const [assessment, setAssessment] = useState<ConceptAssessmentState | null>(null);
  // Live mirror written together with the state, so stream callbacks decide on the
  // CURRENT assessment instead of the one their closure saw.
  const assessmentRef = useRef<ConceptAssessmentState | null>(null);
  const showAssessment = useCallback((next: ConceptAssessmentState | null) => {
    assessmentRef.current = next;
    setAssessment(next);
  }, []);
  const bgTasksRef = useRef(bgTasks);
  useEffect(() => { if (conceptsGranted) bgTasksRef.current = bgTasks; }, [conceptsGranted, bgTasks]);

  /** Question ids of POSTs still in flight, per run (bg task id). The ref guards a
   *  double press inside one render; the state renders the lock. */
  const [localLocks, setLocalLocks] = useState<Record<string, string[]>>({});
  const lockedRef = useRef<Set<string>>(new Set());

  const lockedIds = useMemo(() => {
    const ids = new Set<string>(Object.values(localLocks).flat());
    for (const q of deckQuestions(deck)) if (q.status === "grading") ids.add(q.id);
    return ids as ReadonlySet<string>;
  }, [deck, localLocks]);

  /** Open questions with an answer, in deck order — what Bewerten would take (the
   *  first MAX_BATCH_QUESTIONS of them within MAX_BATCH_IMAGES images; the rest stay
   *  drafts and stay due). */
  const answeredIds = useMemo(
    () => deckQuestions(deck)
      .filter((q) => q.status === "open" && !lockedIds.has(q.id) && hasAnswer(q.id, individualAnswers, answerSketches))
      .map((q) => q.id),
    [deck, lockedIds, individualAnswers, answerSketches],
  );

  /** Batches whose final grades (status past "grading", i.e. commit A) were on the
   *  dashboard: never re-opened uninvited after "Zur Übersicht", and their run needs no
   *  receipt in the tray once it ends. */
  const seenRef = useRef<Set<string>>(new Set());

  /** Load a batch's view; graded and voided answers are consumed. Updates the open
   *  assessment when it shows this batch, or opens it (`reveal`) when the student is on
   *  the dashboard with no other assessment open and has not seen it yet. Resolves true
   *  when its final grades are, or were, on screen. */
  const loadResult = useCallback(async (batchId: string, reveal: boolean): Promise<boolean> => {
    const view = await fetchBatchView(batchId);
    if (view) clearConceptAnswers(view.questions.filter((q) => q.status !== "open").map((q) => q.id));
    const cur = assessmentRef.current;
    if (cur?.batchId === batchId) {
      showAssessment({ batchId, view: view ?? cur.view, loading: false, failed: !view && !cur.view });
    } else if (reveal && view && !cur && activeTabRef.current === "dashboard" && !seenRef.current.has(batchId)) {
      showAssessment({ batchId, view, loading: false, failed: false });
    }
    const shown = assessmentRef.current?.batchId === batchId ? assessmentRef.current.view : null;
    if (shown && shown.status !== "grading" && activeTabRef.current === "dashboard") seenRef.current.add(batchId);
    return seenRef.current.has(batchId);
  }, [clearConceptAnswers, showAssessment, activeTabRef]);

  /** Tray row, toast action, deep link: switch to the dashboard and show the batch. A
   *  finished row is consumed (viewed = receipt no longer needed); an errored run graded
   *  nothing, so it lands on the desk with its answers still there. */
  const openConceptBatch = useCallback((batchId: string) => {
    if (!conceptsGranted) return;
    setActiveTab("dashboard");
    const tasks = bgTasksRef.current.filter((t) => !t.dismissed && t.batchId === batchId);
    for (const t of tasks) if (t.status !== "running") dismissBgTask(t.id);
    if (tasks.some((t) => t.status === "error")) return;
    const cur = assessmentRef.current;
    showAssessment({ batchId, view: cur?.batchId === batchId ? cur.view : null, loading: true, failed: false });
    void loadResult(batchId, false);
  }, [conceptsGranted, setActiveTab, dismissBgTask, showAssessment, loadResult]);

  const closeAssessment = useCallback(() => showAssessment(null), [showAssessment]);

  const grade = useCallback(async (questionIds?: string[]) => {
    if (!conceptsGranted || !deck) return;
    const only = questionIds ? new Set(questionIds) : null;
    // Deck order, at most MAX_BATCH_QUESTIONS answers and MAX_BATCH_IMAGES images (scribbles +
    // R plots; the route refuses more): an answer whose images would overflow the batch stays a
    // draft and stays due, like the answers past the answer cap.
    const picked: ConceptDeckQuestion[] = [];
    const answers: ConceptGradeRequest["answers"] = [];
    const sketches: ConceptGradeRequest["sketches"] = [];
    let heldForImages = 0;
    for (const q of deckQuestions(deck)) {
      if (picked.length >= MAX_BATCH_QUESTIONS) break;
      if ((only && !only.has(q.id)) || q.status !== "open" || lockedRef.current.has(q.id)
        || !hasAnswer(q.id, individualAnswers, answerSketches)) continue;
      const c = composeAnswer(q.id, individualAnswers[q.id] ?? "", answerSketches[q.id], de);
      if (sketches.length + c.sketches.length > MAX_BATCH_IMAGES) { heldForImages++; continue; }
      picked.push(q);
      answers.push({ questionId: q.id, text: c.text });
      sketches.push(...c.sketches);
    }
    if (heldForImages > 0) {
      addToast(picked.length ? "success" : "error", de
        ? `Höchstens ${MAX_BATCH_IMAGES} Bilder pro Bewertung — ${heldForImages} ${heldForImages === 1 ? "Antwort bleibt" : "Antworten bleiben"} als Entwurf liegen.`
        : `At most ${MAX_BATCH_IMAGES} images per grading run — ${heldForImages} ${heldForImages === 1 ? "answer stays a draft" : "answers stay drafts"}.`);
    }
    if (picked.length === 0) return;
    const body: ConceptGradeRequest = { answers, sketches, language };
    const n = picked.length;
    const subjects = [...new Set(picked.map((q) => q.subjectMain))].join(" · ");
    const label = `${subjects} — ${n} ${de ? (n === 1 ? "Antwort" : "Antworten") : (n === 1 ? "answer" : "answers")}`;

    const taskId = newBgTask({
      kind: "grade", label, step: 0, totalSteps: CONCEPT_GRADE_STEPS.de.length, status: "running",
      message: de ? "Starte Bewertung…" : "Starting grading…",
    });
    const ids = picked.map((q) => q.id);
    for (const id of ids) lockedRef.current.add(id);
    setLocalLocks((prev) => ({ ...prev, [taskId]: ids }));

    let batchId: string | null = null;
    // Set once the result step was reached: from commit A on the grades are final and
    // the run always ends as done (docs/concepts.md §6), whatever the stream says next.
    let graded = false;
    const watching = () => activeTabRef.current === "dashboard";
    const failTask = (msg: string, cancelled = false) => {
      patchBgTask(taskId, { status: "error", error: msg, message: msg });
      addToast(cancelled ? "success" : "error", cancelled
        ? (de
            ? "Bewertung gestoppt — nichts bewertet, die Fragen bleiben fällig. Verbrauchte Credits werden nicht erstattet."
            : "Grading stopped — nothing was graded, the questions stay due. Credits already spent are not refunded.")
        : `${de ? "Bewertungsfehler" : "Grading error"}: ${msg}`);
    };
    const creditsWall = () => {
      if (watching()) {
        setPendingWork(label);
        setShowCreditsModal({ isOpen: true, mode: "out" });
      } else {
        addToast("error", de ? `Credits aufgebraucht — „${label}“ wurde nicht bewertet.` : `Out of credits — "${label}" wasn't graded.`);
      }
    };
    const finishDone = (message: string) => {
      patchBgTask(taskId, { status: "done", step: CONCEPT_GRADE_STEPS.de.length, message });
      const id = batchId;
      if (!id) return;
      void loadResult(id, true).then((seen) => {
        if (seen) { dismissBgTask(taskId); return; } // the result seen on screen IS the receipt
        // Finished in the background: the row stays as unread work, plus a toast.
        patchBgTask(taskId, { reviewPending: true });
        addToast("undo", de ? `„${subjects}“ bewertet.` : `"${subjects}" graded.`, {
          action: { label: de ? "Ergebnis ansehen" : "View result", onClick: () => openConceptBatch(id) },
        });
      });
    };

    const abortController = new AbortController();
    const timeoutId = window.setTimeout(() => abortController.abort(), STREAM_TIMEOUT_MS);
    try {
      const res = await fetch("/api/concepts/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: abortController.signal,
      });
      if (!res.ok) {
        if (res.status === 402) {
          const creditsMsg = de ? "Credits aufgebraucht." : "Out of credits.";
          patchBgTask(taskId, { status: "error", error: creditsMsg, message: creditsMsg });
          creditsWall();
          return;
        }
        const errorData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new RunRefusedError(refusalText(res.status, errorData.error ?? "", "grade", de));
      }
      const sawTerminalEvent = await readNdjsonStream(res, (evt) => {
        if (evt.event === "job") {
          batchId = typeof evt.data.jobId === "string" ? evt.data.jobId : null;
          if (batchId) patchBgTask(taskId, { jobId: batchId, batchId });
        } else if (evt.event === "progress") {
          patchBgTask(taskId, { ...(typeof evt.data.step === "number" ? { step: evt.data.step } : {}), message: evt.data.message ?? "" });
          if (!graded && batchId && typeof evt.data.step === "number" && evt.data.step >= CONCEPT_GRADE_RESULT_STEP) {
            graded = true;
            // Commit A: the grades are final — show them now, the writer runs on.
            void loadResult(batchId, true).then(() => fetchDeck());
          }
        } else if (evt.event === "done") {
          graded = true;
          finishDone(evt.data.message || (de ? "Bewertet — nächste Fragen geplant." : "Graded — next questions planned."));
        } else if (evt.event === "superseded") {
          // Nothing was claimable (another run holds these questions): no error, no
          // toast — the refetch in `finally` shows the deck as it really is.
          patchBgTask(taskId, { status: "done", step: CONCEPT_GRADE_STEPS.de.length, message: de ? "Bereits in einer anderen Bewertung." : "Already in another grading run." });
          dismissBgTask(taskId);
        } else if (evt.event === "error") {
          const msg = evt.data.message ?? fallbackErrorMsg(language);
          if (graded) { finishDone(msg); return; }
          failTask(msg, evt.data.cancelled === true);
          // failTask already toasted: the wall adds only the modal, and only when watched.
          if (evt.data.code === "insufficient_credits" && watching()) creditsWall();
        }
      });
      if (!sawTerminalEvent) {
        // The stream died silently; the server keeps going after a disconnect.
        const msg = de ? "Verbindung unterbrochen — Stand wird neu geladen…" : "Connection lost — reloading status…";
        if (graded) finishDone(msg); else failTask(msg);
      }
    } catch (e) {
      console.error(e);
      // Never a raw browser or server string ("Load failed", "Unauthorized") in the toast.
      const message = e instanceof DOMException && e.name === "AbortError"
        ? (de ? "Zeitüberschreitung — Verbindung unterbrochen. Stand wird neu geladen…" : "Timeout — connection lost. Reloading status…")
        : e instanceof RunRefusedError ? e.message : (de ? "Verbindung zum Server fehlgeschlagen." : "Failed to connect to the grading server.");
      if (graded) finishDone(message); else failTask(message);
    } finally {
      window.clearTimeout(timeoutId);
      for (const id of ids) lockedRef.current.delete(id);
      setLocalLocks((prev) => {
        const next = { ...prev };
        delete next[taskId];
        return next;
      });
      void fetchDeck();
      refreshBalance();
    }
  }, [
    conceptsGranted, deck, individualAnswers, answerSketches, de, language, newBgTask, patchBgTask,
    dismissBgTask, addToast, activeTabRef, setPendingWork, setShowCreditsModal, loadResult, openConceptBatch, fetchDeck,
    refreshBalance,
  ]);

  // ---- Refill: writes the missing questions ("N Fragen fehlen — erstellen"), one call.
  const [refill, setRefill] = useState<{ running: boolean; step: number; message: string }>({ running: false, step: 0, message: "" });
  const refillBusyRef = useRef(false);
  const runRefill = useCallback(async () => {
    if (!conceptsGranted || refillBusyRef.current) return;
    refillBusyRef.current = true;
    setRefill({ running: true, step: 0, message: de ? "Fragen werden geschrieben…" : "Writing questions…" });
    const abortController = new AbortController();
    const timeoutId = window.setTimeout(() => abortController.abort(), STREAM_TIMEOUT_MS);
    try {
      const res = await fetch("/api/concepts/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
        signal: abortController.signal,
      });
      if (res.status === 409) {
        addToast("success", de ? "Es läuft bereits ein Lauf — die Fragen kommen danach." : "A run is already going — the questions come after it.");
        return;
      }
      if (res.status === 402) {
        setPendingWork(de ? "Fehlende Fragen" : "Missing questions");
        setShowCreditsModal({ isOpen: true, mode: "out" });
        return;
      }
      if (!res.ok) {
        const errorData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new RunRefusedError(refusalText(res.status, errorData.error ?? "", "refill", de));
      }
      const sawTerminalEvent = await readNdjsonStream(res, (evt) => {
        if (evt.event === "progress") {
          setRefill((prev) => ({ ...prev, ...(typeof evt.data.step === "number" ? { step: evt.data.step } : {}), message: evt.data.message ?? prev.message }));
        } else if (evt.event === "done") {
          addToast("success", evt.data.message || (de ? "Fehlende Fragen geschrieben." : "Missing questions written."));
        } else if (evt.event === "error") {
          if (evt.data.code === "insufficient_credits") {
            setPendingWork(de ? "Fehlende Fragen" : "Missing questions");
            setShowCreditsModal({ isOpen: true, mode: "out" });
          } else if (evt.data.cancelled !== true) {
            addToast("error", evt.data.message ?? fallbackErrorMsg(language));
          }
        }
      });
      if (!sawTerminalEvent) addToast("error", de ? "Verbindung unterbrochen — Stand wird neu geladen…" : "Connection lost — reloading status…");
    } catch (e) {
      console.error(e);
      addToast("error", e instanceof RunRefusedError ? e.message : fallbackErrorMsg(language));
    } finally {
      window.clearTimeout(timeoutId);
      refillBusyRef.current = false;
      setRefill({ running: false, step: 0, message: "" });
      void fetchDeck();
      refreshBalance();
    }
  }, [conceptsGranted, de, language, addToast, setPendingWork, setShowCreditsModal, fetchDeck, refreshBalance]);

  return { assessment, openConceptBatch, closeAssessment, lockedIds, answeredIds, grade, refill, runRefill };
}

export type UseConceptGradingResult = ReturnType<typeof useConceptGrading>;
