"use client";
// ConceptSitting: one round's questions — a QuizTaskCard per open question, "wird bewertet" for locked ones, a small tag for relearn questions.

import { QuizTaskCard } from "@/components/quiz/QuizTaskCard";
import type { ConceptDeskBundle } from "@/hooks/useConceptDesk";
import type { ConceptRound } from "@/lib/concepts/concept-contract";

export interface ConceptSittingProps {
  round: ConceptRound;
  language: string;
  /** conceptDesk.sheet: the answer maps and tools, spread straight onto QuizTaskCard. */
  sheet: ConceptDeskBundle["sheet"];
  lockedIds: ReadonlySet<string>;
}

export function ConceptSitting({ round, language, sheet, lockedIds }: ConceptSittingProps) {
  const de = language !== "english"; // German unless the account is English
  return (
    <div className="flex flex-col gap-4">
      {round.questions.map((q, idx) => {
        const locked = lockedIds.has(q.id);
        const header = `${q.lectureTitle} · ${de ? "Stufe" : "Level"} ${q.level}`;
        // docs/concepts.md §5: only Stufe 1–2 and relearn questions name their concept; from
        // Stufe 3 on, recognising it is part of the task, so the card label must not say it.
        const named = q.kind === "relearn" || q.level <= 2;
        return (
          <div key={q.id} className="card-surface-elevated p-6 md:p-8 relative">
            {/* In the flow, not absolute: pinned in the corner it covered the card's label row. */}
            {q.kind === "relearn" && (
              <div className="mb-3">
                <span className="inline-flex items-center text-[10px] font-bold uppercase tracking-[0.1em] px-2 py-0.5 rounded-full bg-paper-2 text-ink-600">
                  {de ? "Wiederholung" : "Relearn"}
                </span>
              </div>
            )}
            {locked ? (
              <div className="flex items-center gap-3 py-6">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0" aria-hidden="true" />
                <p className="text-sm text-ink-400">
                  <span className="font-semibold text-ink-600">{named ? q.conceptName : header}</span> — {de ? "wird bewertet" : "being graded"}
                </p>
              </div>
            ) : (
              /* No tutor props (the Tutor button stays hidden): the sheet carries every
               * other QuizTaskCard prop, verified against the contract by D1's placeholder. */
              <QuizTaskCard
                {...sheet}
                task={{ id: q.id, header, label: named ? q.conceptName : header, questionText: q.text }}
                idx={idx}
                isMC={false}
                language={language}
                // v2 has no interactive mode to dictate in; the chemistry hint stays (it is true here too).
                placeholder={sheet.chemEnabled ? undefined : de ? "Antworte in eigenen Worten." : "Answer in your own words."}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
