"use client";
// ConceptVerdictSurface: a result's surface (book §6.4; D6) — its tone, the headline with the tone's icon (a verdict word, or what the
// reveal shows), then what the PDF says; ConceptVerdict's quick results and ConceptDeepResult's open panel share it.

import type { ReactNode } from "react";
import { BookOpenIcon, CheckIcon, XMarkIcon } from "@heroicons/react/24/outline";

export type VerdictTone = "pass" | "fail" | "neutral" | "mid";

/** A partial's headline is ink: --grade-mid on paper-2 reads 2.9:1 in the light theme, below the 4.5:1
 *  its 22 px text needs (P10R2-UI-06). */
const SURFACE: Record<VerdictTone, { box: string; title: string }> = {
  pass: { box: "bg-(--grade-pass-wash) border-(--grade-pass-border)", title: "text-(--grade-pass-text)" },
  fail: { box: "bg-(--grade-fail-wash) border-(--grade-fail-border)", title: "text-(--grade-fail-text)" },
  neutral: { box: "bg-paper-2 border-(--hairline-card)", title: "text-ink-600" },
  mid: { box: "bg-paper-2 border-(--hairline-card)", title: "text-ink-900" },
};

export interface ConceptVerdictSurfaceProps {
  tone: VerdictTone;
  title: string;
  /** The headline's id: the section and „Weiter“ name the result by it. */
  headingId?: string;
  /** A caps line above the headline: the result's name where nothing else on screen names it. */
  kicker?: string | null;
  /** A pass lands as a stamp (polish P5; ConceptVerdict only, never an opened result): the sage develops out of the
   *  neutral paper, the check presses in, the word fades in — each time the tone turns pass, also in place when the
   *  AI's grade lands (keyed by tone, globals.css `.verdict-develop`). A miss, a partial and the neutral reveal stay still. */
  stamp?: boolean;
  /** Beside the headline, at its right: „Wird bewertet …“ while the grade is on its way. */
  aside?: ReactNode;
  children?: ReactNode;
}

export function ConceptVerdictSurface({ tone, title, headingId, kicker, stamp = false, aside, children }: ConceptVerdictSurfaceProps) {
  const Icon = tone === "pass" ? CheckIcon : tone === "fail" ? XMarkIcon : tone === "neutral" ? BookOpenIcon : null;
  const stamped = stamp && tone === "pass";
  return (
    <div className={`rounded-[18px] border p-5 md:p-6 flex flex-col gap-3 ${SURFACE[tone].box}${stamped ? " relative isolate" : ""}`}>
      {/* the neutral paper over the sage, fading: the tint develops (opacity only; at rest it is gone) */}
      {stamped && <span key={tone} aria-hidden="true" className="verdict-develop" />}
      {kicker && <span className="caps-label">{kicker}</span>}
      {/* The neutral headline only says what follows („So steht es auf der Folie:“), so it is a label and the slide's sentence the
          text; a verdict is a headline. Both stand in the same 28 px, so a grade that lands turns one into the other in place. */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 min-h-7">
        <h3
          id={headingId}
          className={tone === "neutral"
            ? "flex items-start gap-2 min-w-0 font-sans text-[14px] leading-[1.45] tracking-normal font-semibold text-ink-600"
            : `flex items-start gap-2 min-w-0 font-display text-[22px] leading-[1.25] ${SURFACE[tone].title}`}
          style={tone === "neutral" ? undefined : { fontWeight: 480 }}
        >
          {Icon && <Icon aria-hidden="true" className={`${tone === "neutral" ? "w-4 h-4 mt-[2px]" : "w-5 h-5 mt-[5px]"} shrink-0${stamped ? " verdict-stamp" : ""}`} strokeWidth={tone === "neutral" ? 1.8 : 2.2} />}
          <span key={stamped ? tone : undefined} className={stamped ? "min-w-0 verdict-word" : "min-w-0"}>{title}</span>
        </h3>
        {aside}
      </div>
      {children}
    </div>
  );
}
