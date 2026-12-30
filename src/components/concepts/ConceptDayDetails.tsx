// ConceptDayDetails: what the day view's parts share — a fold's summary look (`FOLD_SUMMARY`), the modules' names by code
// (`moduleNames`), and the lines of an exam's row in the exam strip: its exam-day projection (`projectionText`, in the
// `NEAR_PHASES`) and the exam reviews not reached (`sweepsMissedText`). No component of its own.

import { moduleTag } from "@/lib/concepts/concept-labels";
import { fmtPercent } from "@/lib/ui/format";
import type { ConceptDayView, ExamPhase, ExamReadinessRow } from "@/lib/concepts/study-views";

/** E−21…E−1 (run-up, refresh window, freeze, eve): a module's exam-day projection is shown. */
export const NEAR_PHASES: ReadonlySet<ExamPhase> = new Set<ExamPhase>(["runup", "window", "freeze", "eve"]);

/** A day-view fold's summary row: at least 48 px, an inset
 *  keyboard ring, a quiet hover; the caller adds its padding and its group's rotating chevron. */
export const FOLD_SUMMARY = "flex min-h-12 cursor-pointer list-none items-center gap-3 py-2.5 select-none press-row hover:bg-(--paper-hover) focus-visible:outline-offset-[-2px] [&::-webkit-details-marker]:hidden";

/** The module's name as the day's other rows carry it: for a day-view tap line (ConceptDayTaps). */
export function moduleNames(day: ConceptDayView): Map<string, string> {
  const names = new Map<string, string>();
  for (const r of [...day.dropped, ...day.mix, ...day.runden, ...day.exams]) {
    if (r.moduleName && !names.has(r.moduleCode)) names.set(r.moduleCode, r.moduleName);
  }
  return names;
}

/** „ Teil I“ / „ Teil II“ after a Teil exam's module; "" for the whole module. */
const teilOf = (e: ExamReadinessRow, de: boolean) => (e.teil === 1 ? (de ? " Teil I" : " Part I") : e.teil === 2 ? (de ? " Teil II" : " Part II") : "");

/** „{module} am Prüfungstag: {pct} % Kernfakten (Ziel {t} %)“ over its T1 facts, sets and procedures;
 *  a module with none of them but Kern cores (an adopted ladder module before its Nachbauen) „…
 *  Kernkonzepte …“ over those; neither: no line — an empty class reads 1 in its mean, never „100 %“
 *  of nothing (VIS11-4). The module as `moduleTag` names it (VIS11-1), or `who` (the exam's own row: "" → „Am Prüfungstag: …“). */
export function projectionText(e: ExamReadinessRow, projection: NonNullable<ExamReadinessRow["projection"]>, de: boolean, who?: string): string | null {
  const facts = projection.units.high > 0;
  if (!facts && projection.units.core === 0) return null;
  const lang = de ? "german" : "english";
  const teil = teilOf(e, de);
  const pct = fmtPercent(Math.round((facts ? projection.high : projection.core) * 100), lang);
  const target = fmtPercent(Math.round(projection.targetHigh * 100), lang);
  const what = facts ? (de ? "Kernfakten" : "of core facts") : (de ? "Kernkonzepte" : "of core concepts");
  const mod = (who ?? `${moduleTag(e.moduleCode, e.moduleName)}${teil}`).trim();
  return de
    ? `${mod ? `${mod} am Prüfungstag` : "Am Prüfungstag"}: ${pct} ${what} (Ziel ${target})`
    : `${mod ? `${mod} on exam day` : "On exam day"}: ${pct} ${what} (target ${target})`;
}

/** „{module}: {n} Klausur-Wiederholungen nicht geschafft“ (P12's `sweepsMissed`: recognition sweeps of the exam that no sweep
 *  day reaches any more); `who` names the module with its Teil, "" (the exam's own row) the count alone. */
export function sweepsMissedText(who: string, n: number, de: boolean): string {
  const rest = de
    ? `${n} ${n === 1 ? "Klausur-Wiederholung" : "Klausur-Wiederholungen"} nicht geschafft`
    : `${n} ${n === 1 ? "exam review" : "exam reviews"} not reached`;
  return who ? `${who}: ${rest}` : rest;
}
