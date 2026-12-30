"use client";
// ConceptDeskRail: DeskRail, the ladder desk's right rail — today's reading, „Material hinzufügen“, the 30-day pass rate —
// and TeamDeskRail, the team desk's: today's reading and the calibration mini, no upload card and no pass rate.
// Split from ConceptDesk.tsx along the size cap; the ladder desk renders DeskRail unchanged (tests/test-concept-ui-hooks-2.ts §9).

import type { ReactNode } from "react";
import { CloudArrowUpIcon } from "@heroicons/react/24/outline";
import DailyReadingCard, { type DailyReadingCardData } from "@/components/reading/DailyReadingCard";
import { fmtPercent } from "@/lib/ui/format";
import type { UseAppShellResult } from "@/hooks/useAppShell";

/** ConceptDeskProps' rail fields, typed from their sources (this file never imports ConceptDesk: ST-graph). */
export interface DeskRailProps {
  language: string;
  setActiveTab: UseAppShellResult["setActiveTab"];
  dailyReading: DailyReadingCardData | null;
  passRate30: { passed: number; total: number } | null;
  children?: ReactNode;
}

/** The ladder desk's right rail: today's reading, „Material hinzufügen“, the 30-day pass rate; `children`
 *  sit between the last two. */
export function DeskRail({ language, setActiveTab, dailyReading, passRate30, children }: DeskRailProps) {
  const de = language !== "english"; // German unless the account is English
  return (
    <div className="w-full xl:w-[288px] shrink-0 flex flex-col gap-4">
      <DailyReadingCard reading={dailyReading} />
      <div className="card-surface-elevated p-5">
        <div className="w-[34px] h-[34px] rounded-[10px] bg-paper-2 flex items-center justify-center">
          <CloudArrowUpIcon className="w-[18px] h-[18px] text-ink-600" strokeWidth={1.6} />
        </div>
        <div className="text-[15px] font-semibold tracking-[-0.01em] text-ink-900 mt-3">{de ? "Material hinzufügen" : "Add material"}</div>
        <p className="text-[13px] leading-relaxed text-ink-600 mt-1">
          {de
            ? "Wirf eine Vorlesung hinein — Konzepte und Karten entstehen von selbst. Die ersten Fragen kommen morgen."
            : "Drop in a lecture — concepts and cards draft themselves. The first questions land tomorrow."}
        </p>
        <button
          type="button"
          onClick={() => setActiveTab("upload")}
          className="mt-3.5 w-full h-[38px] rounded-xl border border-(--line) bg-transparent hover:bg-paper-2 text-ink-900 text-[13px] font-semibold cursor-pointer transition-colors"
        >
          {de ? "Vorlesung hochladen" : "Upload lecture"}
        </button>
      </div>
      {children}
      {passRate30 && passRate30.total > 0 && (
        <div className="card-surface p-5">
          <div className="caps-label">{de ? "Bestehensquote · 30 Tage" : "Pass rate · last 30 days"}</div>
          <div className="font-display text-[34px] tracking-[-0.01em] text-ink-900 mt-2 leading-none tnum" style={{ fontWeight: 520 }}>
            {fmtPercent((passRate30.passed / passRate30.total) * 100, language)}
          </div>
          <div className="text-[13px] text-ink-600 mt-1.5">
            {de
              ? `${passRate30.passed} von ${passRate30.total} ${passRate30.total === 1 ? "Wiederholung" : "Wiederholungen"} bestanden`
              : `${passRate30.passed} of ${passRate30.total} ${passRate30.total === 1 ? "review" : "reviews"} passed`}
          </div>
          <div className="h-[3px] rounded-full bg-paper-2 mt-3.5 overflow-hidden">
            <div className="h-full rounded-full bg-(--grade-pass-accent)" style={{ width: `${Math.round((passRate30.passed / passRate30.total) * 100)}%` }} />
          </div>
        </div>
      )}
    </div>
  );
}

/** The team desk's right rail: today's reading, then `children` (P13's calibration mini). Upload is the sidebar's
 *  „Material hochladen“ and the pass rate is gone ([owner, 2026-11-26]); with neither card the column collapses
 *  (`empty:hidden`) and stays the row's last child, the one the Fokusmodus hides. */
export function TeamDeskRail({ dailyReading, children }: { dailyReading: DailyReadingCardData | null; children?: ReactNode }) {
  return (
    <div className="w-full xl:w-[288px] shrink-0 flex flex-col gap-4 empty:hidden">
      <DailyReadingCard reading={dailyReading} />
      {children}
    </div>
  );
}
