"use client";
// ConceptLevelStepper: the Stufe 1–5 timeline of one tracked concept, with a relearn ring and the Stufe-5 maintenance loop note.
// ConceptDepthDial: a team concept's depth dial (Erklären · Abgrenzen · Fall · Transfer) with its target ring, passes and pauses.

import { Fragment } from "react";
import { CheckIcon } from "@heroicons/react/24/outline";
import { Tip } from "@/components/ui/Tooltip";
import type { Stufe } from "@/lib/concepts/concept-card";
import { DEPTH_LABEL, label } from "@/lib/concepts/concept-labels";
import type { Depth } from "@/lib/concepts/concept-item-contract";
import type { DepthStateView } from "@/lib/concepts/library-views";

/** Short node labels, docs/concepts.md §5 (thinking-step names, one word each). */
const STUFE_LABEL: Record<Stufe, { de: string; en: string }> = {
  1: { de: "Anker", en: "Anchor" },
  2: { de: "Verstehen", en: "Understand" },
  3: { de: "Unterscheiden", en: "Distinguish" },
  4: { de: "Transfer", en: "Transfer" },
  5: { de: "Synthese", en: "Synthesis" },
};
const STUFEN: Stufe[] = [1, 2, 3, 4, 5];

export interface ConceptLevelStepperProps {
  level: Stufe;
  phase: "review" | "relearn";
  maintenance: number;
  language: string;
}

export function ConceptLevelStepper({ level, phase, maintenance, language }: ConceptLevelStepperProps) {
  const de = language === "german";
  const relearning = phase === "relearn";
  return (
    <div>
      <div className="flex items-start">
        {STUFEN.map((s) => {
          const passed = s < level;
          const current = s === level;
          const reached = s <= level;
          const label = de ? STUFE_LABEL[s].de : STUFE_LABEL[s].en;
          const status = passed
            ? (de ? "Bestanden" : "Passed")
            : current
              ? (relearning ? (de ? "Wird wiederholt" : "Relearning") : (de ? "Aktuell" : "Current"))
              : (de ? "Ausstehend" : "Locked");
          return (
            <Fragment key={s}>
              {s > 1 && <div className={`flex-1 h-[2px] mt-2 rounded-full transition-colors ${reached ? "bg-amber-500" : "bg-(--hairline-card)"}`} />}
              <div className="flex flex-col items-center gap-1.5 shrink-0">
                <Tip label={`${label}: ${status}`}>
                  <div className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                    passed
                      ? "bg-amber-500"
                      : current
                        ? (relearning
                            ? "bg-(--paper-hover) border-2 border-(--grade-fail-accent)"
                            : "bg-(--paper-hover) border-2 border-amber-500 shadow-[0_0_8px_color-mix(in_srgb,var(--a-g2)_35%,transparent)]")
                        : "bg-(--paper-hover) border-2 border-(--hairline-card)"
                  }`}>
                    {passed && <CheckIcon className="w-3 h-3 text-(--accent-on)" strokeWidth={2.6} />}
                    {current && <div className={`w-1.5 h-1.5 rounded-full ${relearning ? "bg-(--grade-fail-accent)" : "bg-amber-500"}`} />}
                  </div>
                </Tip>
                <span className={`w-14 text-center text-[9px] leading-none whitespace-nowrap ${current ? (relearning ? "text-(--grade-fail-text) font-semibold" : "text-(--accent-text-strong) font-semibold") : passed ? "text-ink-600 font-medium" : "text-ink-300 font-medium"}`}>
                  {label}
                </span>
              </div>
            </Fragment>
          );
        })}
      </div>
      {level === 5 && maintenance > 0 && (
        <p className="text-[10px] text-ink-400 mt-2.5">
          {de ? `In der Erhalt-Schleife (×${maintenance}).` : `In the maintenance loop (×${maintenance}).`}
        </p>
      )}
    </div>
  );
}

const DEPTHS: Depth[] = [1, 2, 3, 4];

export interface ConceptDepthDialProps {
  depth: DepthStateView;
  language: string;
}

/** A team concept's depth dial (book §6.7), in ink — progress is his, not a due-now signal: no accent, no glow. The depths passed
 *  filled, the next one ringed while it is worked on, the target outlined; Transfer only when the target is 4 (or already
 *  reached). Under it „Ziel: {l}“ and where it stands: frozen inside E−7, waiting for room for its first deep item, else
 *  „{passes}/{need} bestanden“. A legacy Stufe arrives as its depth; a KIND without depth practice (target 0: a procedure climbs
 *  its stages instead) shows only what it reached. */
export function ConceptDepthDial({ depth, language }: ConceptDepthDialProps) {
  const de = language !== "english"; // German unless the account is English
  const shown = DEPTHS.filter((d) => d <= 3 || depth.target === 4 || depth.current === 4);
  const target = depth.target > 0 ? (depth.target as Depth) : null;
  const paused = depth.frozen || depth.waiting;
  const status = target === null
    ? ""
    : depth.frozen
      ? (de ? "eingefroren bis zur Klausur" : "frozen until the exam")
      : depth.waiting
        ? (de ? "Tiefe startet, sobald Platz ist" : "Depth starts as soon as there is room")
        : (de ? `${depth.passes}/${depth.need} bestanden` : `${depth.passes}/${depth.need} passed`);
  const line = [target !== null ? `${de ? "Ziel" : "Target"}: ${label(DEPTH_LABEL, target, de)}` : "", status].filter(Boolean).join(" · ");
  return (
    <div>
      <p className="caps-label mb-2.5">{de ? "Tiefe" : "Depth"}</p>
      <ol className="flex items-start">
        {shown.map((d) => {
          const passed = d <= depth.current;
          const working = !paused && target !== null && d === depth.current + 1 && d <= target;
          const state = passed ? (de ? "bestanden" : "passed") : working ? (de ? "in Arbeit" : "in progress") : (de ? "offen" : "open");
          return (
            <li key={d} className={d > 1 ? "flex items-start flex-1" : "flex items-start"}>
              {d > 1 && <span aria-hidden="true" className={`flex-1 h-[2px] mt-2 rounded-full transition-colors ${passed ? "bg-ink-600" : "bg-(--hairline-card)"}`} />}
              <span className="flex flex-col items-center gap-1.5 shrink-0">
                <span aria-hidden="true" className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors ${
                  passed
                    ? "bg-ink-600"
                    : working
                      ? "bg-(--paper-hover) border-2 border-ink-900"
                      : "bg-(--paper-hover) border-2 border-(--hairline-card)"
                }${d === target ? " outline-1 outline-dashed outline-offset-2 outline-ink-400" : ""}`}>
                  {passed && <CheckIcon className="w-3 h-3 text-paper-1" strokeWidth={2.6} />}
                  {working && <span className="w-1.5 h-1.5 rounded-full bg-ink-900" />}
                </span>
                <span className={`w-14 text-center text-[9px] leading-none whitespace-nowrap ${working ? "text-ink-900 font-semibold" : passed ? "text-ink-600 font-medium" : "text-ink-400 font-medium"}`}>
                  {label(DEPTH_LABEL, d, de)}
                  <span className="sr-only">{`: ${state}${d === target ? (de ? ", Ziel" : ", target") : ""}`}</span>
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      {line && <p className="mt-2.5 text-[11.5px] leading-snug text-ink-600 tnum">{line}</p>}
    </div>
  );
}
