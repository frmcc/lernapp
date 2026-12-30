"use client";
// ConceptWorkArea: the working area under a calculation (book §6.4 „numeric“) — QuizTaskCard's sheet with Scribble, never graded.

import { QuizTaskCard } from "@/components/quiz/QuizTaskCard";
import type { ConceptDeskBundle } from "@/hooks/useConceptDesk";
import type { RundeItemView } from "@/lib/concepts/study-views";

export interface ConceptWorkAreaProps {
  /** The calculation it stands under (a faded or full procedure stage). */
  item: RundeItemView;
  /** The item's place in the Runde (the card's number, as ConceptDeepItem's). */
  idx: number;
  /** `conceptDesk.sheet`: v2's answer maps and tools, spread straight onto QuizTaskCard. The working
   *  lives under the item's id in `individualAnswers` and `answerSketches`; the Runde hook
   *  clears it once the item's answer is accepted (`src/hooks/useConceptRunde.ts › useConceptRunde`). */
  sheet: ConceptDeskBundle["sheet"];
  language: string;
}

/**
 * Book §6.4 „numeric“ and §5.3.1 procedure: the optional working area of a faded or full calculation —
 * typed working and Scribble — through QuizTaskCard unchanged, inside `card-surface-elevated p-6 md:p-8 relative` (its focus ring is
 * absolute), with no question of its own. Nothing here is sent or graded: the answer is the number fields
 * above it (`src/components/concepts/ConceptQuickItem.tsx`). Its title stays short, „Nebenrechnung“ / "Scratch
 * work" (QuizTaskCard's title is one truncated line: at 375 px a longer one was cut, VIS14-5); its placeholder
 * says it is not graded. Its field carries no `data-number-field`, so Enter keeps its newline there
 * (`src/lib/concepts/runde-keys.ts › keyAction`). Props only: no hook, no fetch, no listener.
 */
export function ConceptWorkArea({ item, idx, sheet, language }: ConceptWorkAreaProps) {
  const de = language !== "english"; // German unless the account is English
  return (
    <div className="card-surface-elevated p-6 md:p-8 relative mt-4">
      <QuizTaskCard
        {...sheet}
        task={{ id: item.id, header: "", label: de ? "Nebenrechnung" : "Scratch work", questionText: "" }}
        idx={idx}
        isMC={false}
        language={language}
        placeholder={de ? "Dein Rechenweg (wird nicht bewertet)" : "Your working (not graded)"}
      />
    </div>
  );
}
