"use client";
// QuizTaskCard: one answer card of a Konzept-Lernen sheet (the ladder's batch, a deep item, a work area) — number, the guarded
// question and the answer area with its tools. Born as v1's quiz-sheet card; v1's interactive mode and tutor left with v1.

import { motion, AnimatePresence } from "framer-motion";
import { accordion } from "@/lib/ui/motion";
import { PencilIcon } from "@heroicons/react/24/outline";
import { AutoGrowTextarea } from "@/components/ui/AutoGrowTextarea";
import ChemText from "@/components/chem/ChemText";
import SymbolBar from "@/components/quiz/SymbolBar";
import { beautifyChemInput, beautifyChemText } from "@/lib/chem/chem-input";
import { ScribbleCanvas } from "@/components/quiz/ScribbleCanvas";
import type { UseAnswerToolsResult } from "@/hooks/useAnswerTools";
import type { UseConceptAnswersResult } from "@/hooks/useConceptAnswers";

/** The card's task: what every call site builds from its question. */
export interface QuizTaskCardTask {
  id: string;
  header: string;
  label: string;
  questionText: string;
}

export interface QuizTaskCardProps {
  task: QuizTaskCardTask;
  idx: number;
  isMC: boolean;
  language: string;
  scribbleEnabled: boolean;
  setOpenScribbles: UseConceptAnswersResult["setOpenScribbles"];
  answerSketches: UseConceptAnswersResult["answerSketches"];
  openScribbles: UseConceptAnswersResult["openScribbles"];
  symbolCategories: UseAnswerToolsResult["symbolCategories"];
  symbolCategory: UseAnswerToolsResult["symbolCategory"];
  chooseSymbolCategory: UseAnswerToolsResult["chooseSymbolCategory"];
  symbolBarDefaultOpen: UseAnswerToolsResult["symbolBarDefaultOpen"];
  symbolBarOpenByTask: UseAnswerToolsResult["symbolBarOpenByTask"];
  setSymbolOpenForTask: UseAnswerToolsResult["setSymbolOpenForTask"];
  chemRecents: UseAnswerToolsResult["chemRecents"];
  insertIntoAnswer: UseConceptAnswersResult["insertIntoAnswer"];
  individualAnswers: UseConceptAnswersResult["individualAnswers"];
  blockAnswerPaste: UseAnswerToolsResult["blockAnswerPaste"];
  answerElsRef: UseConceptAnswersResult["answerElsRef"];
  lastAnswerTaskRef: UseConceptAnswersResult["lastAnswerTaskRef"];
  chemEnabled: UseAnswerToolsResult["chemEnabled"];
  revertGuardRef: UseAnswerToolsResult["revertGuardRef"];
  lastChemFixRef: UseAnswerToolsResult["lastChemFixRef"];
  rememberFormula: UseAnswerToolsResult["rememberFormula"];
  setIndividualAnswers: UseConceptAnswersResult["setIndividualAnswers"];
  setAnswerSketches: UseConceptAnswersResult["setAnswerSketches"];
  /** The answer field's placeholder; absent: the chemistry hint or „Antworte in eigenen Worten.“ */
  placeholder?: string;
}

export function QuizTaskCard({
  task, idx, isMC, language, scribbleEnabled, setOpenScribbles,
  answerSketches, openScribbles, symbolCategories, symbolCategory, chooseSymbolCategory,
  symbolBarDefaultOpen, symbolBarOpenByTask, setSymbolOpenForTask, chemRecents, insertIntoAnswer, individualAnswers, blockAnswerPaste, answerElsRef,
  lastAnswerTaskRef, chemEnabled, revertGuardRef, lastChemFixRef, rememberFormula, setIndividualAnswers, setAnswerSketches, placeholder,
}: QuizTaskCardProps) {
  return (
    <>
      <div className="flex items-center gap-3 mb-4 min-w-0">
        <span className="font-display text-xl italic leading-none text-ink-300">{String(idx + 1).padStart(2, "0")}</span>
        <h3 className="caps-label !text-ink-600 truncate">{task.label}</h3>
      </div>
      {/* Anti-cheat: the question can't be selected, long-pressed or
          copied while the quiz is open (.quiz-guard + copy/cut guards). */}
      <div
        className="quiz-guard text-[15px] text-ink-900 whitespace-pre-wrap leading-[1.65] mb-5"
        onCopy={e => e.preventDefault()}
        onCut={e => e.preventDefault()}
      >
        <ChemText text={task.questionText} />
      </div>

      <div className="border-t border-(--hairline) pt-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="caps-label">{language === "german" ? "Deine Antwort" : "Your answer"}</span>
          <div className="flex items-center gap-1.5">
            {scribbleEnabled && (
              <button
                type="button"
                onClick={() => setOpenScribbles(prev => ({ ...prev, [task.id]: !prev[task.id] }))}
                aria-expanded={!!openScribbles[task.id]}
                className={`tap-target inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                  openScribbles[task.id] || answerSketches[task.id]
                    ? "bg-(--accent-wash) text-(--accent-text-strong)"
                    : "bg-paper-2 text-ink-600 hover:text-ink-900"
                }`}
              >
                <PencilIcon className="w-3.5 h-3.5" strokeWidth={1.8} />
                {/* One label: "Scribble schließen/bearbeiten" widened the pill
                    under the cursor and shoved Tutor aside; the tint and
                    aria-expanded carry the state. */}
                Scribble
              </button>
            )}
          </div>
        </div>
        {!isMC && (
          <div className="mb-1.5">
            <SymbolBar
              categories={symbolCategories}
              category={symbolCategory}
              onCategory={chooseSymbolCategory}
              expanded={symbolBarOpenByTask[task.id] ?? symbolBarDefaultOpen}
              onExpandedChange={(open) => setSymbolOpenForTask(task.id, open)}
              recents={chemRecents}
              onInsert={(t) => insertIntoAnswer(t, task.id)}
              language={language}
            />
          </div>
        )}
        <AutoGrowTextarea
          value={individualAnswers[task.id] || ""}
          aria-label={`${task.label} — ${language === "german" ? "Deine Antwort" : "Your answer"}`}
          onPaste={blockAnswerPaste}
          onDrop={blockAnswerPaste}
          onFocus={e => {
            answerElsRef.current[task.id] = e.currentTarget;
            lastAnswerTaskRef.current = task.id;
          }}
          onBlur={e => {
            if (!chemEnabled) return;
            // The answer-final formula never gets a boundary keystroke —
            // catch it (plus anything missed) when the box loses focus.
            // Respect a just-reverted token (revert → blur stays raw),
            // then consume the one-shot guard.
            const el = e.currentTarget;
            const guard = revertGuardRef.current;
            revertGuardRef.current = null;
            const r = beautifyChemText(el.value, guard ? new Set([guard]) : undefined);
            if (r.value !== el.value) {
              lastChemFixRef.current = null;
              r.formulas.forEach(rememberFormula);
              setIndividualAnswers(prev => ({ ...prev, [task.id]: r.value }));
            }
          }}
          onChange={e => {
            const el = e.currentTarget;
            answerElsRef.current[task.id] = el;
            lastAnswerTaskRef.current = task.id;
            let v = el.value;
            if (chemEnabled) {
              const prev = individualAnswers[task.id] || "";
              const fix = lastChemFixRef.current;
              if (fix && fix.taskId === task.id && v.length === prev.length - 1 && v === prev.slice(0, -1) && fix.end === prev.length - 1) {
                // Backspace right after a transform: restore the raw ASCII
                // and arm the one-shot guard so the immediate re-boundary
                // (or a blur) leaves it raw — but only once, so retyping
                // the same formula later still beautifies.
                revertGuardRef.current = fix.raw;
                lastChemFixRef.current = null;
                const restored = v.slice(0, fix.end - fix.pretty.length) + fix.raw;
                const caret = restored.length;
                requestAnimationFrame(() => el.setSelectionRange(caret, caret));
                setIndividualAnswers(p => ({ ...p, [task.id]: restored }));
                return;
              }
              lastChemFixRef.current = null;
              // Consume the one-shot revert guard for exactly this keystroke.
              const guard = revertGuardRef.current;
              revertGuardRef.current = null;
              const skip = guard ? new Set([guard]) : undefined;
              if (v.length - prev.length > 3) {
                // Paste / dictation burst: beautify the whole box, not
                // just the token at the caret.
                const r = beautifyChemText(v, skip);
                if (r.value !== v) {
                  v = r.value;
                  r.formulas.forEach(rememberFormula);
                }
              } else {
                // ASCII → chemistry as you type (H2SO4 → H₂SO₄, -> → →).
                const caretBefore = el.selectionStart ?? v.length;
                const r = beautifyChemInput(v, caretBefore, skip);
                if (r.value !== v) {
                  if (r.formula) {
                    // Raw spelling for backspace-undo: in the pre-transform
                    // value the token ends right before the boundary char.
                    const rawLen = r.formula.length + (v.length - r.value.length);
                    const rawToken = v.slice(caretBefore - 1 - rawLen, caretBefore - 1);
                    lastChemFixRef.current = { taskId: task.id, raw: rawToken, pretty: r.formula, end: r.caret - 1 };
                    rememberFormula(r.formula);
                  }
                  v = r.value;
                  const caret = r.caret;
                  requestAnimationFrame(() => el.setSelectionRange(caret, caret));
                }
              }
            }
            setIndividualAnswers(prev => ({
              ...prev,
              [task.id]: v
            }));
          }}
          placeholder={placeholder ?? (language === "german"
            ? (isMC ? "Tippe A, B, C oder D…" : chemEnabled ? "Antworte in eigenen Worten — h2so4 wird automatisch H₂SO₄, -> wird →." : "Antworte in eigenen Worten.")
            : (isMC ? "Type A, B, C, or D…" : chemEnabled ? "Answer in your own words — h2so4 becomes H₂SO₄ and -> becomes → automatically." : "Answer in your own words."))}
          className={`input-inset w-full px-4 py-3 text-base sm:text-sm leading-[1.6] resize-none overflow-hidden ${isMC ? "min-h-[3rem]" : "min-h-[88px]"}`}
        />
        {/* Scribble pad (allowlist feature): a WIDER canvas breaks out of the
            card padding so formulas/structures have room to breathe. */}
        {/* MO-8 — the pad opens/closes on the shared accordion (like the
            materials disclosure) instead of slamming 340px in/out. The -mx
            breakout lives on the overflow-clipped wrapper so the wider canvas
            isn't clipped horizontally. */}
        <AnimatePresence initial={false}>
        {scribbleEnabled && openScribbles[task.id] && (
          <motion.div
            key="scribble-task"
            variants={accordion}
            initial="initial"
            animate="animate"
            exit="exit"
            className="-mx-3 md:-mx-4"
            style={{ overflow: "hidden" }}
          >
            <div className="mt-3">
            <ScribbleCanvas
              initialDataUrl={answerSketches[task.id] || null}
              language={language}
              onChange={(dataUrl) => setAnswerSketches(prev => {
                const next = { ...prev };
                if (dataUrl) next[task.id] = dataUrl; else delete next[task.id];
                return next;
              })}
            />
            </div>
          </motion.div>
        )}
        {/* The thumbnail shares the pad's presence: it opens as the pad
            closes (one continuous height change) instead of appearing at
            once under the still-collapsing pad. */}
        {scribbleEnabled && !openScribbles[task.id] && answerSketches[task.id] && (
          <motion.div key="scribble-thumb" variants={accordion} initial="initial" animate="animate" exit="exit" style={{ overflow: "hidden" }}>
          <button
            type="button"
            onClick={() => setOpenScribbles(prev => ({ ...prev, [task.id]: true }))}
            className="mt-3 flex items-center gap-3 w-full text-left cursor-pointer group focus-visible:outline-offset-[-2px]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- local data URL preview */}
            <img
              src={answerSketches[task.id]}
              alt={language === "german" ? "Gescribbelte Antwort (angehängt)" : "Scribbled answer (attached)"}
              className="h-16 w-auto max-w-[240px] object-contain rounded-[10px] border border-(--hairline) bg-[#fffefb]"
            />
            <span className="text-[11px] text-ink-400 group-hover:text-ink-600 transition-colors">
              {language === "german"
                ? "Scribble wird mit eingereicht — tippen zum Bearbeiten."
                : "Scribble will be submitted — tap to edit."}
            </span>
          </button>
          </motion.div>
        )}
        </AnimatePresence>
      </div>
    </>
  );
}
