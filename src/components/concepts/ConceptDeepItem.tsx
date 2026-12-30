"use client";
// ConceptDeepItem: a deep item — the QuizTaskCard sheet or a chain step by step — with its three-level confidence as the submit (a mock: „Antwort speichern“).

import type { Ref, SyntheticEvent } from "react";
import ChemText from "@/components/chem/ChemText";
import { ConceptConfidence } from "@/components/concepts/ConceptConfidence";
import { QuizTaskCard } from "@/components/quiz/QuizTaskCard";
import { AutoGrowTextarea } from "@/components/ui/AutoGrowTextarea";
import { itemHeaderLabel } from "@/lib/concepts/concept-labels";
import type { ConceptDeskBundle } from "@/hooks/useConceptDesk";
import type { Confidence } from "@/lib/concepts/concept-item-contract";
import type { RundeItemView } from "@/lib/concepts/study-views";

/** A chain step's answer: a few sentences (the server's text cap is far above). */
const STEP_MAX = 4_000;
const noCopy = (e: SyntheticEvent) => e.preventDefault();

/** One step of a chain he already answered: its prompt where the views still carry it, and the
 *  anchors of the facts the step cites (`AttemptView.next.reference`; "" when it cites none). */
export interface ChainStepDone { prompt: string | null; reference: string }

export interface ConceptDeepItemProps {
  item: RundeItemView;
  /** The item's place in the Runde (the card's number). */
  idx: number;
  /** `conceptDesk.sheet`: the answer maps and tools, spread straight onto QuizTaskCard; a chain
   *  step's text lives in `individualAnswers[item.id]` too (the Runde hook sends and clears it). */
  sheet: ConceptDeskBundle["sheet"];
  language: string;
  /** Phase checking: the step field turns readOnly and the confidence takes no tap. */
  readOnly: boolean;
  /** The chain step to answer now (`runde-state › chainStepOf`); null for a sheet. */
  step: { key: string; prompt: string } | null;
  /** A chain's steps answered so far, in order. */
  doneSteps: ChainStepDone[];
  /** `answer-compose › hasAnswer` over the sheet maps (a chain: the step's text). */
  hasAnswer: boolean;
  onConfidence: (confidence: Confidence) => void;
  /** Receives the answer field — the Runde's focus target "field". */
  fieldRef: (el: HTMLElement | null) => void;
  /** „unsicher“, where ⌘/Ctrl+Enter in the field lands (keyAction "focusConfidence"). */
  unsureRef: Ref<HTMLButtonElement>;
  /** A mock item (confidenceMode "none", book §6.5: no confidence): one „Antwort speichern“ takes the
   *  confidence group's place — and `unsureRef`, so ⌘/Ctrl+Enter lands on it; absent in a study Runde. */
  onSave?: () => void;
  /** The level that sent the answer in flight: it holds down in the confidence group (polish P10). */
  picked?: Confidence | null;
}

/**
 * Book §6.4 „Deep items“: a sheet renders through QuizTaskCard unchanged inside
 * `card-surface-elevated p-6 md:p-8 relative` (its focus ring is absolute), labelled by the header
 * rule (`concept-labels › itemHeaderLabel`, never `task.header`); a chain shows the steps answered
 * so far, each with „So steht es auf den Folien:“ and its reference (neither when the step cites no
 * fact), then one field for the current step — graded once after the last. „Confidence is the
 * submit“: geraten · unsicher · sicher stay
 * disabled until there is an answer. In a mock sitting „Antwort speichern“ stands there instead
 * (outside `[data-confidence]`, so 1/2/3 pick nothing): disabled until there is an answer, busy
 * while it is on its way; the answer stays sealed until „Abgeben“.
 */
export function ConceptDeepItem({ item, idx, sheet, language, readOnly, step, doneSteps, hasAnswer, onConfidence, fieldRef, unsureRef, onSave, picked }: ConceptDeepItemProps) {
  const de = language !== "english"; // German unless the account is English
  const label = itemHeaderLabel(item, de);
  const placeholder = de ? "Antworte in eigenen Worten." : "Answer in your own words.";
  const confidence = onSave ? (
    <div className="mt-4">
      {/* aria-disabled while busy, never disabled: a focused button that turns disabled drops the focus to the body. */}
      <button
        ref={unsureRef}
        type="button"
        disabled={!hasAnswer}
        aria-disabled={readOnly || undefined}
        aria-busy={readOnly || undefined}
        onClick={() => { if (!readOnly) onSave(); }}
        className="btn-primary w-full sm:w-auto h-11 px-5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed aria-disabled:cursor-wait"
      >
        {readOnly && <span aria-hidden="true" className="spinner animate-spin shrink-0" />}
        {de ? "Antwort speichern" : "Save answer"}
      </button>
    </div>
  ) : <ConceptConfidence language={language} disabled={!hasAnswer} busy={readOnly} onPick={onConfidence} unsureRef={unsureRef} picked={picked} />;

  if (item.answerMode === "chain" && step) {
    const total = Math.max(item.chain?.stepCount ?? 0, doneSteps.length + 1);
    const current = doneSteps.length + 1;
    return (
      <div>
        <div className="card-surface-elevated p-6 md:p-8 relative">
          <div className="flex items-center gap-3 mb-4 min-w-0">
            <span className="font-display text-xl italic leading-none text-ink-300">{String(idx + 1).padStart(2, "0")}</span>
            <h3 className="caps-label !text-ink-600 truncate">{label}</h3>
            <span className="ml-auto shrink-0 text-[11px] font-semibold text-ink-400 tnum">
              {de ? `Schritt ${current} von ${total}` : `Step ${current} of ${total}`}
            </span>
          </div>
          {/* Anti-cheat: the case can't be selected or copied while the Runde is open. The step's field
              names the case and the step's prompt as its description (P10R2-UI-03). */}
          <div id={`concept-case-${item.id}`} className="quiz-guard text-[15px] text-ink-900 whitespace-pre-wrap leading-[1.65] mb-5" onCopy={noCopy} onCut={noCopy}>
            <ChemText text={item.text} />
          </div>
          {doneSteps.length > 0 && (
            <ol className="flex flex-col gap-4 mb-5">
              {doneSteps.map((s, i) => (
                <li key={i} className="border-l-2 border-(--hairline-card) pl-4">
                  <p className="caps-label mb-1">{de ? `Schritt ${i + 1}` : `Step ${i + 1}`}</p>
                  {s.prompt && (
                    <div className="quiz-guard text-[13px] text-ink-600 whitespace-pre-wrap leading-relaxed mb-2" onCopy={noCopy} onCut={noCopy}>
                      <ChemText text={s.prompt} />
                    </div>
                  )}
                  {s.reference && (
                    <>
                      <p className="text-[12px] font-semibold text-ink-600">{de ? "So steht es auf den Folien:" : "Here's what the slides say:"}</p>
                      <p className="text-[13px] text-ink-900 whitespace-pre-wrap leading-relaxed mt-0.5"><ChemText text={s.reference} /></p>
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
          <div className="border-t border-(--hairline) pt-5">
            <p className="caps-label mb-2">{de ? `Schritt ${current}` : `Step ${current}`}</p>
            <div id={`concept-step-${item.id}`} className="quiz-guard text-[15px] text-ink-900 whitespace-pre-wrap leading-[1.65] mb-3" onCopy={noCopy} onCut={noCopy}>
              <ChemText text={step.prompt} />
            </div>
            {/* AutoGrowTextarea keeps its own ref, so the field is read through its wrapper. */}
            <div ref={(div) => { fieldRef(div?.querySelector("textarea") ?? null); }}>
              <AutoGrowTextarea
                rows={3}
                value={sheet.individualAnswers[item.id] ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  sheet.setIndividualAnswers((prev) => ({ ...prev, [item.id]: v }));
                }}
                readOnly={readOnly}
                maxLength={STEP_MAX}
                onPaste={sheet.blockAnswerPaste}
                onDrop={sheet.blockAnswerPaste}
                placeholder={placeholder}
                aria-label={`${label} — ${de ? `Schritt ${current}` : `step ${current}`}`}
                aria-describedby={`concept-case-${item.id} concept-step-${item.id}`}
                className="input-inset w-full px-4 py-3 text-base sm:text-sm leading-[1.6] resize-none overflow-hidden min-h-[88px]"
              />
            </div>
          </div>
        </div>
        {confidence}
      </div>
    );
  }

  return (
    <div>
      {/* The answer field is the card's last textarea; the
          Runde prefers sheet.answerElsRef, which QuizTaskCard fills on focus. */}
      <div className="card-surface-elevated p-6 md:p-8 relative" ref={(div) => { const all = div?.querySelectorAll("textarea"); fieldRef(all && all.length ? all[all.length - 1] : null); }}>
        <QuizTaskCard
          {...sheet}
          task={{ id: item.id, header: "", label, questionText: item.text }}
          idx={idx}
          isMC={false}
          language={language}
          // As on the ladder desk (ConceptSitting): the chemistry hint stays where it is true.
          placeholder={sheet.chemEnabled ? undefined : placeholder}
        />
      </div>
      {item.rubricHeadings && item.rubricHeadings.length > 0 && (
        <p className="mt-3 text-[12px] text-ink-400">
          {de ? "Gliederung: " : "Structure: "}{item.rubricHeadings.join(" · ")}
        </p>
      )}
      {confidence}
    </div>
  );
}
