"use client";
// concepts · useConceptAnswers: v2's own answer maps (typed, scribbles), per-question typed drafts, the symbol-bar caret insert

import { useCallback, useEffect, useRef, useState } from "react";
import { insertAnswerToken } from "@/lib/chem/chem-input";
import { conceptDraftKey } from "@/lib/concepts/concept-contract";

export interface UseConceptAnswersParams {
  conceptsGranted: boolean;
}

/** A stored draft: `{ text, savedAt }` under `conceptDraftKey(questionId)`, a Runde item's with its `rundeId`. Read for a
 *  Runde (`rundeId`), only that Runde's draft counts: an item comes back in later Runden, so a draft another Runde left
 *  (typed here, answered on another device) or one without a Runde is his OLD answer — removed, never shown (bug sweep #36).
 *  A draft without a Runde saved since this one started (`rundeStartedAt`) was typed in it, before drafts carried their
 *  Runde: his unsent answer, kept. */
function readDraft(questionId: string, rundeId?: string, rundeStartedAt?: number): string | null {
  try {
    const raw = localStorage.getItem(conceptDraftKey(questionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { text?: unknown; savedAt?: unknown; rundeId?: unknown } | null;
    const typedInIt = parsed?.rundeId === undefined && rundeStartedAt !== undefined && typeof parsed?.savedAt === "number" && parsed.savedAt >= rundeStartedAt;
    if (rundeId !== undefined && parsed?.rundeId !== rundeId && !typedInIt) {
      localStorage.removeItem(conceptDraftKey(questionId));
      return null;
    }
    return parsed && typeof parsed.text === "string" && parsed.text.trim() ? parsed.text : null;
  } catch {
    return null; // private mode or a damaged entry: no draft
  }
}

/**
 * Called only by useConceptDesk.ts (hooks rule 2). The desk's answer state, in exactly
 * the shapes src/components/quiz/QuizTaskCard.tsx › QuizTaskCardProps types, keyed by
 * ConceptDeckQuestion.id. Typed text persists per question, a Runde item's per Runde;
 * scribbles never do (hooks rule 6). Inert while !conceptsGranted: the one effect returns
 * first and no draft is ever read.
 */
export function useConceptAnswers({ conceptsGranted }: UseConceptAnswersParams) {
  /** The focused-box refs (QuizTaskCard writes them on focus and change): the symbol bar's caret insert reads them. */
  const answerElsRef = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const lastAnswerTaskRef = useRef<string | null>(null);
  const [individualAnswers, setIndividualAnswers] = useState<Record<string, string>>({});
  const [answerSketches, setAnswerSketches] = useState<Record<string, string>>({});
  const [openScribbles, setOpenScribbles] = useState<Record<string, boolean>>({});
  /** Question ids whose stored draft was already looked up: a restore runs once per
   *  question, so a box the student emptied is never refilled by a later deck fetch. */
  const checkedRef = useRef<Set<string>>(new Set());
  /** What localStorage holds per question, so the autosave writes only what changed. */
  const savedRef = useRef<Record<string, string>>({});
  /** A twin's (P11) answer-map id → the ladder question its draft is stored under: the read,
   *  the autosave and the clear use `conceptDraftKey(alias ?? id)`. A cleared id forgets it. */
  const aliasRef = useRef<Map<string, string>>(new Map());
  /** The Runde each restored un-aliased item belongs to, and the last Runde restored (an item it
   *  appended later, a RETRY, saves under it): its draft is stored with that `rundeId`. A twin never. */
  const rundeOfRef = useRef<Map<string, string>>(new Map());
  const lastRundeRef = useRef<string | undefined>(undefined);

  /** Drop these questions' text, scribble and open states (memory only). */
  const forget = useCallback((questionIds: string[]) => {
    const drop = new Set(questionIds);
    const without = <T,>(prev: Record<string, T>): Record<string, T> => {
      if (!Object.keys(prev).some((k) => drop.has(k))) return prev;
      const next: Record<string, T> = {};
      for (const [k, v] of Object.entries(prev)) if (!drop.has(k)) next[k] = v;
      return next;
    };
    setIndividualAnswers(without);
    setAnswerSketches(without);
    setOpenScribbles(without);
  }, []);

  /** Restore stored drafts for these (deck) questions. Called from the mount pass and
   *  after every deck fetch — never from render, since the server has no localStorage.
   *  A box that already holds text is never overwritten. useConceptRunde passes a Runde's
   *  sheets with `draftKeys` (`runde-sync.ts › draftKeysOf`): a twin keeps the ladder
   *  desk's draft key, so that draft fills its sheet and his typing there stays the ladder's.
   *  With `rundeId` every other item reads that Runde's draft only (`› readDraft`, `rundeStartedAt`: its start in ms on this
   *  device's clock, as `savedAt` is — `useConceptRunde.ts › loaded`); an item
   *  this page last held in another Runde starts empty — what it held then was typed for that one. */
  const restoreDrafts = useCallback((questionIds: string[], draftKeys?: Readonly<Record<string, string>>, rundeId?: string, rundeStartedAt?: number) => {
    const found: Record<string, string> = {};
    const moved: string[] = [];
    if (rundeId) lastRundeRef.current = rundeId;
    for (const id of questionIds) {
      const alias = draftKeys?.[id];
      if (typeof alias === "string" && alias) aliasRef.current.set(id, alias);
      const runde = rundeId && !aliasRef.current.has(id) ? rundeId : undefined;
      if (runde) {
        const was = rundeOfRef.current.get(id);
        rundeOfRef.current.set(id, runde);
        if (was !== undefined && was !== runde) {
          moved.push(id);
          checkedRef.current.delete(id);
          delete savedRef.current[id];
        }
      }
      if (checkedRef.current.has(id)) continue;
      checkedRef.current.add(id);
      const text = readDraft(aliasRef.current.get(id) ?? id, runde, rundeStartedAt);
      if (text === null) continue;
      found[id] = text;
      savedRef.current[id] = text;
    }
    if (moved.length) forget(moved);
    if (Object.keys(found).length === 0) return;
    setIndividualAnswers((prev) => {
      const next = { ...prev };
      for (const [id, text] of Object.entries(found)) if (!(prev[id] ?? "").trim()) next[id] = text;
      return next;
    });
  }, [forget]);

  // Debounced autosave of the typed text, one key per question — a reload or a
  // locked phone must not eat an answer. Writes only the questions that changed.
  useEffect(() => {
    if (!conceptsGranted) return;
    const timeoutId = window.setTimeout(() => {
      const saved = savedRef.current;
      const ids = new Set([...Object.keys(individualAnswers), ...Object.keys(saved)]);
      for (const id of ids) {
        const text = individualAnswers[id] ?? "";
        const want = text.trim() ? text : "";
        if ((saved[id] ?? "") === want) continue;
        const key = conceptDraftKey(aliasRef.current.get(id) ?? id);
        const rundeId = aliasRef.current.has(id) ? undefined : rundeOfRef.current.get(id) ?? lastRundeRef.current;
        try {
          if (want) localStorage.setItem(key, JSON.stringify(rundeId ? { text: want, savedAt: Date.now(), rundeId } : { text: want, savedAt: Date.now() }));
          else localStorage.removeItem(key);
        } catch { /* quota/private mode — drafts are best-effort */ }
        if (want) saved[id] = want; else delete saved[id];
      }
    }, 400);
    return () => window.clearTimeout(timeoutId);
  }, [conceptsGranted, individualAnswers]);

  /** Graded (or voided) questions are consumed: drop their text, scribble, R session and
   *  open states, and the stored draft. Released questions keep theirs (still due). */
  const clearConceptAnswers = useCallback((questionIds: string[]) => {
    if (questionIds.length === 0) return;
    forget(questionIds);
    for (const id of questionIds) {
      delete savedRef.current[id];
      try { localStorage.removeItem(conceptDraftKey(aliasRef.current.get(id) ?? id)); } catch { /* private mode */ }
      aliasRef.current.delete(id);
    }
  }, [forget]);

  /** The symbol bar's caret insert into the desk's answer map (QuizTaskCard's `insertIntoAnswer`). */
  const insertIntoAnswer = useCallback((token: string, taskId?: string | null) => {
    const id = taskId ?? lastAnswerTaskRef.current;
    if (!id) return;
    const el = answerElsRef.current[id];
    setIndividualAnswers((prev) => {
      const cur = prev[id] ?? "";
      const selS = el ? (el.selectionStart ?? cur.length) : cur.length;
      const selE = el ? (el.selectionEnd ?? selS) : selS;
      const r = insertAnswerToken(cur, selS, selE, token);
      if (el) {
        // Restore the caret after React re-renders; refocus only a box that had focus.
        const refocus = document.activeElement === el;
        requestAnimationFrame(() => {
          if (refocus) el.focus();
          el.setSelectionRange(r.caret, r.caret);
        });
      }
      return { ...prev, [id]: r.value };
    });
  }, []);

  return {
    individualAnswers, setIndividualAnswers, answerSketches, setAnswerSketches, openScribbles, setOpenScribbles,
    insertIntoAnswer, answerElsRef, lastAnswerTaskRef, restoreDrafts,
    clearConceptAnswers,
  };
}

export type UseConceptAnswersResult = ReturnType<typeof useConceptAnswers>;
