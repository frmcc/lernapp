"use client";
// ConceptGradeBar: the "Bewerten" row, an inline notice and its own live region; it floats once one answer exists.

import { useEffect, useRef } from "react";
import { SparklesIcon } from "@heroicons/react/24/outline";
import { MAX_BATCH_QUESTIONS } from "@/lib/concepts/concept-contract";

/** Room between the bar's top and the task tray above it: on phones the bar sits 0.5rem
 *  higher than the tray's own lane (5.25rem vs 4.75rem above the tab bar), plus an 8px gap. */
const TRAY_CLEARANCE_PX = 16;

export interface ConceptGradeBarProps {
  language: string;
  answeredCount: number;
  /** Some due, unlocked, open question on the desk carries no answer at all —
   *  those stay due no matter how many are graded. */
  someUnanswered: boolean;
  onGrade: () => void;
}

export function ConceptGradeBar({ language, answeredCount, someUnanswered, onGrade }: ConceptGradeBarProps) {
  const de = language !== "english"; // German unless the account is English
  // Nothing answered: the bar stays in the flow at the end of the rounds and covers nothing.
  const sticky = answeredCount > 0;
  const barRef = useRef<HTMLDivElement>(null);
  // While it floats, the task tray (src/components/jobs/BgTaskTray.tsx) and the toasts
  // (src/components/ui/Toast.tsx) ride above it: they add --concept-bar-h to their lane.
  // Absent — every v1 account, and this bar in the flow — they sit exactly where they did.
  useEffect(() => {
    const el = barRef.current;
    if (!sticky || !el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--concept-bar-h", `${el.offsetHeight + TRAY_CLEARANCE_PX}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--concept-bar-h");
    };
  }, [sticky]);

  const overCap = answeredCount > MAX_BATCH_QUESTIONS;
  const notice = overCap
    ? (de
        ? `Höchstens ${MAX_BATCH_QUESTIONS} pro Bewertung — der Rest bleibt fällig.`
        : `At most ${MAX_BATCH_QUESTIONS} per grading run — the rest stays due.`)
    : someUnanswered && answeredCount > 0
      ? (de
          ? `Nur diese ${answeredCount} werden bewertet — die anderen bleiben fällig.`
          : `Only these ${answeredCount} will be graded — the rest stays due.`)
      : "";
  return (
    <div
      ref={barRef}
      className={sticky ? "sticky z-30 bottom-[calc(4.5rem_+_env(safe-area-inset-bottom)_+_0.75rem)] md:bottom-[max(1.25rem,env(safe-area-inset-bottom))] mt-6" : "mt-6"}
    >
      <div className="card-surface-elevated px-4 py-2.5 sm:px-5 sm:py-3">
        {/* At phone width the button takes the whole row. */}
        <div className="flex items-center gap-2 sm:gap-4">
          <button
            type="button"
            disabled={answeredCount === 0}
            onClick={onGrade}
            className="btn-primary flex-1 sm:flex-none min-w-0 h-11 px-4 sm:px-5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <SparklesIcon className="w-4 h-4 shrink-0 max-[380px]:hidden" strokeWidth={1.8} />
            <span className="truncate">{de ? `Bewerten (${answeredCount} beantwortet)` : `Grade (${answeredCount} answered)`}</span>
          </button>
        </div>
        {notice && <p className="mt-1 text-[11.5px] leading-snug text-ink-400">{notice}</p>}
      </div>
      {/* Its own live region, for the inline notice above only: the grading result
          is spoken by the desk's region (src/components/concepts/ConceptDesk.tsx). */}
      <div className="sr-only" role="status" aria-live="polite">{notice}</div>
    </div>
  );
}
