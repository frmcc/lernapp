"use client";
// ConceptBudget: the day view's „Tagesbudget“ under engine "team" (book §6.6 item 11, P3d errata 3 and 6; P13) — a disclosure beside
// his desk switches: minutes per weekday, a day off given back, the Kern cap, his periods (read-only) and what minutes buy. No
// proposal here: the editor only drafts; „Speichern“ is his tap (useConceptBudget sends).

import { ChevronDownIcon, MinusIcon, PlusIcon } from "@heroicons/react/24/outline";
import { dayMonth } from "@/components/concepts/ConceptExamStrip";
import { DEPTH_LABEL, label } from "@/lib/concepts/concept-labels";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { ConceptDayView } from "@/lib/concepts/study-views";
import { fmtPercent } from "@/lib/ui/format";

/** The weekday steppers move in 5-minute steps (book §6.6 item 11). */
export const BUDGET_STEP_MIN = 5;
const WEEKDAYS = {
  de: { short: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"], long: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"] },
  en: { short: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], long: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] },
};
/** The calendar's derived periods are stored with their German names; the views localise them by id. His own read their label. */
const PERIOD_NAME: Record<string, { de: string; en: string }> = {
  xmas: { de: "Weihnachtsferien", en: "Christmas break" },
  exams: { de: "Klausurzeit", en: "Exam period" },
  examprep: { de: "Klausurvorbereitung", en: "Exam preparation" },
};

/**
 * „Was Minuten bringen“ (orchestrator notes, P3d item 3: the semester simulation at Mon–Sat 60 … 180 minutes, Sunday 60): per
 * lecture the facts that hold on exam day (T1 · T2), the Kern cap and the share of Kern concepts reaching depth 4. A measured
 * record, not policy: it changes only with a new simulation run.
 */
const MINUTES_BUY: readonly { minutes: number; t1: number; t2: number; kern: number; depth4: number }[] = [
  { minutes: 60, t1: 9.8, t2: 1.9, kern: 2, depth4: 0 },
  { minutes: 75, t1: 11.3, t2: 2.1, kern: 2, depth4: 0 },
  { minutes: 90, t1: 14.2, t2: 2.1, kern: 3, depth4: 0 },
  { minutes: 120, t1: 17.2, t2: 7.0, kern: 3, depth4: 31 },
  { minutes: 150, t1: 20.9, t2: 7.8, kern: 3, depth4: 30 },
  { minutes: 180, t1: 23.3, t2: 8.2, kern: 3, depth4: 31 },
];

/** One step down / up on the 5-minute grid, within 0 … max (an off-grid value snaps to the grid first). */
const stepDown = (m: number, max: number) => Math.min(max, Math.max(0, m % BUDGET_STEP_MIN ? m - (m % BUDGET_STEP_MIN) : m - BUDGET_STEP_MIN));
const stepUp = (m: number, max: number) => Math.min(max, Math.max(0, m % BUDGET_STEP_MIN ? m + BUDGET_STEP_MIN - (m % BUDGET_STEP_MIN) : m + BUDGET_STEP_MIN));

const minutesText = (m: number, de: boolean) => (m <= 0 ? (de ? "frei" : "off") : `${m} ${de ? "Min" : "min"}`);
const decimal = (n: number, de: boolean) => (de ? n.toFixed(1).replace(".", ",") : n.toFixed(1));

/** Under the table ([P3c C], orchestrator notes P3d item 6): what „behalten“ counts, that the T1 recall covers those T1 facts, when
 *  T2 facts are recalled (`CONCEPT_POLICY.facts.t2SpacedMinutesPerUpload` per lecture a week) and what depth 4 is. */
function minutesNote(de: boolean): string {
  const t2 = CONCEPT_POLICY.facts.t2SpacedMinutesPerUpload, depth4 = label(DEPTH_LABEL, 4, de);
  return de
    ? "Behalten: Fakten je Vorlesung, die am Prüfungstag voraussichtlich sitzen (Semester-Simulation) — der T1-Abruf gilt für diese "
      + `behaltenen T1-Fakten. T2-Fakten werden ab ${t2} Minuten je Vorlesung und Woche verteilt abgefragt (bei 120 Minuten am Tag sitzen `
      + `am Prüfungstag 53–69\u202F%), darunter nur als Wiedererkennen vor der Klausur. Tiefe 4: Anteil der Kernkonzepte, die bis zur `
      + `Klausur ${depth4} erreichen.`
    : "Kept: facts per lecture likely to hold on exam day (semester simulation) — the T1 recall covers these kept T1 facts. T2 facts are "
      + `asked spaced from ${t2} minutes per lecture a week (at 120 minutes a day 53–69% hold on exam day), below that only as recognition `
      + `before the exam. Depth 4: the share of core concepts that reach ${depth4} by the exam.`;
}

/** A period's week: „täglich 240 Min“, else runs of equal days („Mo–Sa 120 Min, So 60 Min“; 0 reads „frei“). */
function weekText(minutes: readonly number[], de: boolean): string {
  const days = WEEKDAYS[de ? "de" : "en"].short;
  if (minutes.length !== 7) return "";
  if (minutes.every((m) => m === minutes[0])) return minutes[0] <= 0 ? (de ? "frei" : "off") : de ? `täglich ${minutes[0]} Min` : `${minutes[0]} min daily`;
  const runs: string[] = [];
  for (let i = 0; i < 7; ) {
    let j = i;
    while (j + 1 < 7 && minutes[j + 1] === minutes[i]) j++;
    runs.push(`${i === j ? days[i] : `${days[i]}–${days[j]}`} ${minutesText(minutes[i], de)}`);
    i = j + 1;
  }
  return runs.join(", ");
}

/** − value + with its bounds; the value reads out when it changes. A button at its bound is aria-disabled and takes no tap,
 *  never disabled: a focused button that turns disabled drops the focus to the body, where Enter would start a review (P13
 *  review COR-01). `stacked`: the name above (the weekday tiles, two to a phone's row), else beside it (wrapping before the
 *  controls do). */
function Stepper({ name, text, less, more, onLess, onMore, lessLabel, moreLabel, stacked = false }: {
  name: string; text: string; less: boolean; more: boolean; onLess: () => void; onMore: () => void; lessLabel: string; moreLabel: string; stacked?: boolean;
}) {
  const btn = "btn-ghost-icon tap-target w-8 h-8 flex items-center justify-center shrink-0 cursor-pointer aria-disabled:opacity-40 aria-disabled:cursor-not-allowed";
  const controls = (
    <div className="flex items-center gap-1 shrink-0">
      <button type="button" aria-label={lessLabel} aria-disabled={!less || undefined} onClick={() => { if (less) onLess(); }} className={btn}>
        <MinusIcon className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
      <span aria-live="polite" className="min-w-[52px] text-center text-[13px] text-ink-900 tnum">{text}</span>
      <button type="button" aria-label={moreLabel} aria-disabled={!more || undefined} onClick={() => { if (more) onMore(); }} className={btn}>
        <PlusIcon className="w-3.5 h-3.5" strokeWidth={2} />
      </button>
    </div>
  );
  return stacked ? (
    <div className="flex flex-col items-center gap-0.5 rounded-[12px] bg-paper-2 px-1.5 pt-2 pb-1">
      <span className="text-[12px] font-semibold text-ink-600">{name}</span>
      {controls}
    </div>
  ) : (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[12px] bg-paper-2 pl-3 pr-1.5 py-1.5">
      <span className="min-w-0 text-[12.5px] leading-snug font-semibold text-ink-600">{name}</span>
      {controls}
    </div>
  );
}

export interface ConceptBudgetProps {
  day: ConceptDayView;
  language: string;
  /** The editor is open (useConceptBudget: `open`). */
  open: boolean;
  /** Mo–So minutes and the Kern cap as he is editing them (the day's while closed). */
  draftWeekdays: readonly number[];
  draftKernCap: number;
  /** A budget request is under way: „Speichern“ is busy, the day-off button waits (both aria-disabled, never disabled). */
  saving: boolean;
  onToggle: () => void;
  onWeekday: (i: number, min: number) => void;
  onKernCap: (cap: number) => void;
  onSave: () => void;
  onOffToday: (off: boolean) => void;
}

const PANEL_ID = "concept-budget";

export function ConceptBudget({ day, language, open, draftWeekdays, draftKernCap, saving, onToggle, onWeekday, onKernCap, onSave, onOffToday }: ConceptBudgetProps) {
  const de = language !== "english"; // German unless the account is English
  const lang = de ? "german" : "english";
  const { maxDayMinutes } = CONCEPT_POLICY.calendar;
  const { capMin, capMax } = CONCEPT_POLICY.kern;

  const days = WEEKDAYS[de ? "de" : "en"];
  const week = days.short.map((_, i) => Math.min(maxDayMinutes, Math.max(0, Math.round(draftWeekdays[i] ?? 0))));
  // the table's row of his Mon–Sat budget, while all six days carry the same minutes
  const monSat = week.slice(0, 6).every((m) => m === week[0]) ? week[0] : null;
  // A day off (a holiday) can be given back. „Heute frei nehmen“ is gone [owner, 2026-11-03]: today's study earns tomorrow's
  // TV time (`src/lib/concepts/tv-status.ts`). Any other day off (Sunday, an exam day, sick) offers nothing here.
  const off = day.offReason === "off";
  const periods = (day.periods ?? []).filter((p) => p.to >= day.day).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const range = (from: string, to: string) => (from === to ? dayMonth(from, de) : `${dayMonth(from, de)}–${dayMonth(to, de)}`);

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? PANEL_ID : undefined}
        onClick={onToggle}
        className="btn-ghost is-bar is-edge shrink-0"
      >
        {de ? "Tagesbudget" : "Daily budget"}
        <ChevronDownIcon aria-hidden="true" className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
      </button>
      {open && (
        // The parent's tools row wraps: the panel takes a line of its own below the switch.
        <div id={PANEL_ID} className="order-last basis-full card-surface p-4 sm:p-5 flex flex-col gap-5">
          {off && (
            <div className="flex flex-col items-start gap-2">
              <button
                type="button"
                aria-disabled={saving || undefined}
                aria-busy={saving || undefined}
                onClick={() => { if (!saving) onOffToday(false); }}
                className="min-h-11 px-4 py-2 rounded-[12px] text-[13px] font-semibold inline-flex items-center cursor-pointer transition-colors aria-disabled:opacity-40 aria-disabled:cursor-wait btn-secondary"
              >
                {de ? "Heute doch lernen" : "Study today after all"}
              </button>
            </div>
          )}

          <div className="flex flex-col gap-3 @container">
            {/* As many tiles a row as fit (a tile needs 136 px): two on a phone, three beside the rail. [owner, 2026-12-02] From
                568 px of room the week is 4 + 3, and all seven stand in one row once they fit (976 px) — never six and a lone Sunday. */}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(136px,1fr))] @[568px]:grid-cols-4 @[976px]:grid-cols-7 gap-2 @[976px]:gap-1">
              {days.short.map((d, i) => (
                <Stepper
                  key={d}
                  stacked
                  name={d}
                  text={minutesText(week[i], de)}
                  less={week[i] > 0}
                  more={week[i] < maxDayMinutes}
                  onLess={() => onWeekday(i, stepDown(week[i], maxDayMinutes))}
                  onMore={() => onWeekday(i, stepUp(week[i], maxDayMinutes))}
                  lessLabel={de ? `${days.long[i]}: ${BUDGET_STEP_MIN} Minuten weniger` : `${days.long[i]}: ${BUDGET_STEP_MIN} minutes less`}
                  moreLabel={de ? `${days.long[i]}: ${BUDGET_STEP_MIN} Minuten mehr` : `${days.long[i]}: ${BUDGET_STEP_MIN} minutes more`}
                />
              ))}
            </div>
            {/* His periods as the calendar derives them (break, exam time) and his own: shown, not edited here. */}
            <ul className="flex flex-col gap-1 text-[12.5px] leading-snug text-ink-600 tnum">
              {periods.map((p) => {
                const name = PERIOD_NAME[p.id];
                return (
                  <li key={`${p.id}:${p.from}`}>
                    {[name ? (de ? name.de : name.en) : p.label.trim() || p.id, range(p.from, p.to), weekText(p.weekdayMinutes, de)].filter(Boolean).join(" · ")}
                  </li>
                );
              })}
              <li>{de ? "Klausurtage: frei" : "Exam days: off"}</li>
            </ul>
          </div>

          <Stepper
            name={de ? `Kernkonzepte je Vorlesung (${capMin}–${capMax})` : `Core concepts per lecture (${capMin}–${capMax})`}
            text={String(draftKernCap)}
            less={draftKernCap > capMin}
            more={draftKernCap < capMax}
            onLess={() => onKernCap(Math.max(capMin, draftKernCap - 1))}
            onMore={() => onKernCap(Math.min(capMax, draftKernCap + 1))}
            lessLabel={de ? "Ein Kernkonzept weniger" : "One core concept fewer"}
            moreLabel={de ? "Ein Kernkonzept mehr" : "One core concept more"}
          />

          <div>
            <p className="caps-label mb-2">{de ? "Was Minuten bringen" : "What minutes buy"}</p>
            <table className="w-full text-[12px] tnum">
              <thead>
                <tr className="text-left text-ink-400">
                  <th scope="col" className="font-medium py-1 pr-3">{de ? "Mo–Sa" : "Mon–Sat"}</th>
                  <th scope="col" className="font-medium py-1 pr-3">{de ? "T1 · T2 behalten" : "T1 · T2 kept"}</th>
                  <th scope="col" className="font-medium py-1 pr-3">{de ? "Kern" : "Core"}</th>
                  <th scope="col" className="font-medium py-1">{de ? "Tiefe 4" : "Depth 4"}</th>
                </tr>
              </thead>
              <tbody>
                {MINUTES_BUY.map((r) => {
                  const his = r.minutes === monSat;
                  return (
                    <tr key={r.minutes} className={`border-t border-(--hairline-card) ${his ? "text-ink-900 font-semibold" : "text-ink-600"}`}>
                      <td className="py-1 pr-3 whitespace-nowrap">
                        {`${r.minutes} ${de ? "Min" : "min"}`}
                        {his && <span className="sr-only">{de ? " (dein Budget)" : " (your budget)"}</span>}
                      </td>
                      <td className="py-1 pr-3 whitespace-nowrap">{`${decimal(r.t1, de)} · ${decimal(r.t2, de)}`}</td>
                      <td className="py-1 pr-3">{r.kern}</td>
                      <td className="py-1 whitespace-nowrap">{fmtPercent(r.depth4, lang)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-600">
              {minutesNote(de)}
            </p>
          </div>

          <div>
            <button
              type="button"
              aria-disabled={saving || undefined}
              aria-busy={saving || undefined}
              onClick={() => { if (!saving) onSave(); }}
              className="btn-secondary h-11 px-5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer aria-disabled:cursor-wait"
            >
              {saving && <span aria-hidden="true" className="spinner animate-spin shrink-0" />}
              {de ? "Speichern" : "Save"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
