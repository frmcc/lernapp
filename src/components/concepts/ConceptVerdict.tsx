"use client";
// ConceptVerdict: what „Prüfen“, „Weiß ich nicht“ and „Erst ansehen“ show under a Runde item (book §6.4; D6, [owner, 2026-10-23]) — the
// verdict and what the PDF says, nothing a model wrote: the headline, a statement's key, the slides' quotes (a calculation's Musterlösung),
// then the trust controls and „Weiter“; a deep „Weiß ich nicht“ shows its graded result instead.

import type { Ref } from "react";
import { motion } from "framer-motion";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { ConceptDeepResult } from "@/components/concepts/ConceptDeepResult";
import { ConceptMerkbild } from "@/components/concepts/ConceptMerkbild";
import { ConceptSources } from "@/components/concepts/ConceptSourceLine";
import { ConceptReportMenu, ConceptVerdictTrust, verdictFromSheet } from "@/components/concepts/ConceptTrust";
import { ConceptVerdictSurface, type VerdictTone } from "@/components/concepts/ConceptVerdictSurface";
import { familyLabelOf, verdictWordOf } from "@/lib/concepts/concept-labels";
import type { AttemptActions, TrustForm } from "@/lib/concepts/runde-state";
import type { AttemptView, RundeItemView, VerdictView } from "@/lib/concepts/study-views";
import { riseChild } from "@/lib/ui/motion";

export interface ConceptVerdictProps {
  item: RundeItemView;
  attempt: AttemptView;
  /** The item is in the Runde's voided list (he reported it). */
  reported: boolean;
  language: string;
  actions: AttemptActions;
  trust: TrustForm | null;
  onNext: () => void;
  /** „Weiter“, where the Runde moves focus once the verdict is up. */
  nextRef?: Ref<HTMLButtonElement>;
}

/** The headline (D6): the verdict word once graded (`concept-labels.ts › verdictWordOf`), else what the reveal shows —
 *  the slide, or a calculation's Musterlösung —; [P14 review r2 COR-06] with no quote to show it says so instead of
 *  promising one under its colon. */
function headlineOf(attempt: AttemptView, v: VerdictView, de: boolean, procedure: boolean): { tone: VerdictTone; text: string } {
  const word = verdictWordOf(attempt, de);
  if (word) return word;
  const sheet = verdictFromSheet(v, procedure);
  if (!v.sources.length) {
    return { tone: "neutral", text: sheet ? (de ? "Notiert — die Musterlösung hat dazu keinen Satz." : "Noted — the model solution has no sentence on this.")
      : (de ? "Notiert — die Folie hat dazu keinen Satz." : "Noted — the slide has no sentence on this.") };
  }
  return { tone: "neutral", text: sheet ? (de ? "So steht es in der Musterlösung:" : "Here's what the model solution says:") : (de ? "So steht es auf der Folie:" : "Here's what the slide says:") };
}

export function ConceptVerdict({ item, attempt, reported, language, actions, trust, onNext, nextRef }: ConceptVerdictProps) {
  const de = language !== "english"; // German unless the account is English
  // One verdict per answer on screen: its id names the headline „Weiter“ is described by.
  const headingId = `concept-verdict-${attempt.id}`;
  const v = attempt.verdict;
  const procedure = item.family === "procedure";
  const head = v ? headlineOf(attempt, v, de, procedure) : null;
  // A miss (graded, counted as a miss): „Weiter“ turns ink, the trust actions show (`ConceptVerdictTrust`).
  const passed = (head ?? verdictWordOf(attempt, de))?.tone === "pass";

  return (
    <motion.section variants={riseChild} initial="initial" animate="animate" className="flex flex-col gap-4" aria-labelledby={head ? headingId : undefined}>
      {v && head ? (
        // a pass lands as a stamp (polish P5), not on his own „Ich meinte das“
        <ConceptVerdictSurface
          tone={head.tone}
          title={head.text}
          headingId={headingId}
          stamp={attempt.gradedBy !== "override"}
          // the AI's grade is on its way: it stands where the verdict will, so nothing under it moves when the grade lands
          aside={attempt.state === "pending" ? (
            <p className="inline-flex items-center gap-1.5 text-[12px] text-ink-600">
              <span aria-hidden="true" className="spinner animate-spin shrink-0" />
              {de ? "Wird bewertet …" : "Being graded …"}
            </p>
          ) : null}
        >
          {/* a statement's key answers its question: one line, no correction text */}
          {v.statementTruth != null && (
            <p className="text-[15px] leading-[1.55] text-ink-900">
              {v.statementTruth ? (de ? "Die Aussage stimmt." : "The statement is true.") : (de ? "Die Aussage stimmt nicht." : "The statement is false.")}
            </p>
          )}
          {/* a ticked case's key: the concept the vignette shows — its name, no explanation */}
          {v.rightOption != null && (
            <p className="text-[15px] leading-[1.55] text-ink-900">{de ? `Richtig ist: ${v.rightOption}` : `The right answer: ${v.rightOption}`}</p>
          )}
          <ConceptSources sources={v.sources} language={language} />
          {v.image && <ConceptMerkbild image={v.image} language={language} compact />}
        </ConceptVerdictSurface>
      ) : (
        <ConceptDeepResult
          attempt={attempt}
          deep={attempt.deep}
          label={attempt.label.concept ?? familyLabelOf(item, de)}
          language={language}
          open
          actions={actions}
          trust={trust}
        />
      )}

      <ConceptVerdictTrust itemId={item.id} procedure={procedure} attempt={attempt} reported={reported} language={language} actions={actions} trust={trust}>
        <ConceptReportMenu itemId={item.id} attemptId={attempt.id} beforeAnswer={false} reported={reported} removed={item.family === "case_choice"} language={language} actions={actions} trust={trust} />
      </ConceptVerdictTrust>

      {/* One dominant next step: amber only after the earned pass, solid ink after a miss. */}
      <div className="flex justify-end">
        <button
          ref={nextRef}
          type="button"
          onClick={onNext}
          aria-describedby={head ? headingId : undefined}
          className={`${passed ? "btn-primary" : "btn-ink"} btn-md w-full sm:w-auto cursor-pointer`}
        >
          {de ? "Weiter" : "Next"}
          <ArrowRightIcon className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>
    </motion.section>
  );
}
