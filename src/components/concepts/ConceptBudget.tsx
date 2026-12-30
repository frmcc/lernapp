"use client";
// ConceptBudget: the day view's „Lernzeit“ under engine "team" — a disclosure beside the desk switch: how many minutes a day,
// in two lines (Monday to Saturday, Sunday), each day of its own behind a fold, and a day off given back. Where a break or the
// exam period plans another number for today, one sentence says so. The editor only drafts; „Speichern“ sends (useConceptBudget).

import { ChevronDownIcon, MinusIcon, PlusIcon } from "@heroicons/react/24/outline";
import { dayMonth } from "@/components/concepts/ConceptExamStrip";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { ConceptDayView } from "@/lib/concepts/study-views";

/** Every stepper here moves in 15-minute steps. */
export const BUDGET_STEP_MIN = 15;
const WEEKDAYS = {
  de: { short: ["Mo", "Di", "Mi", "Do", "Fr", "Sa"], long: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"] },
  en: { short: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], long: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] },
};
const SUNDAY = 6;
/** The calendar's derived periods are stored with their German names; the views localise them by id. An own one reads its label. */
const PERIOD_NAME: Record<string, { de: string; en: string }> = {
  xmas: { de: "Weihnachtsferien", en: "Christmas break" },
  exams: { de: "Klausurzeit", en: "exam period" },
  examprep: { de: "Klausurvorbereitung", en: "exam preparation" },
};

/** One step down / up on the grid, within 0 … max (an off-grid value snaps to the grid first). */
const stepDown = (m: number, max: number) => Math.min(max, Math.max(0, m % BUDGET_STEP_MIN ? m - (m % BUDGET_STEP_MIN) : m - BUDGET_STEP_MIN));
const stepUp = (m: number, max: number) => Math.min(max, Math.max(0, m % BUDGET_STEP_MIN ? m + BUDGET_STEP_MIN - (m % BUDGET_STEP_MIN) : m + BUDGET_STEP_MIN));

const minutesText = (m: number, de: boolean) => (m <= 0 ? (de ? "frei" : "off") : `${m} ${de ? "Min" : "min"}`);

/** Why today has another number than the week says: a break or the exam period covers it („Heute plant die App 240 Min:
 *  Klausurzeit bis 20.02.“); null on every other day. */
function todayNote(day: ConceptDayView, de: boolean): string | null {
  const weekday = (new Date(`${day.day}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 = Monday, of the server's day
  if (!day.studyDay || day.budgetMin === day.weekdays[weekday]) return null;
  const p = (day.periods ?? []).find((x) => x.from <= day.day && day.day <= x.to);
  if (!p) return null;
  const known = PERIOD_NAME[p.id], name = known ? (de ? known.de : known.en) : p.label.trim() || p.id;
  return de
    ? `Heute plant die App ${day.budgetMin} Min: ${name} bis ${dayMonth(p.to, true)}`
    : `Today the app plans ${day.budgetMin} min: ${name} until ${dayMonth(p.to, false)}`;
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
      <span aria-live="polite" className="min-w-[60px] text-center text-[13px] text-ink-900 tnum">{text}</span>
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
      <span className="min-w-0 text-[14px] leading-snug text-ink-900">{name}</span>
      {controls}
    </div>
  );
}

export interface ConceptBudgetProps {
  day: ConceptDayView;
  language: string;
  /** The editor is open (useConceptBudget: `open`). */
  open: boolean;
  /** Mo–So minutes as they are being edited (the day's while closed). */
  draftWeekdays: readonly number[];
  /** A budget request is under way: „Speichern“ is busy, the day-off button waits (both aria-disabled, never disabled). */
  saving: boolean;
  onToggle: () => void;
  onWeekday: (i: number, min: number) => void;
  onSave: () => void;
  onOffToday: (off: boolean) => void;
}

const PANEL_ID = "concept-budget";

export function ConceptBudget({ day, language, open, draftWeekdays, saving, onToggle, onWeekday, onSave, onOffToday }: ConceptBudgetProps) {
  const de = language !== "english"; // German unless the account is English
  const { maxDayMinutes: max } = CONCEPT_POLICY.calendar;
  const days = WEEKDAYS[de ? "de" : "en"];
  const week = days.long.map((_, i) => Math.min(max, Math.max(0, Math.round(draftWeekdays[i] ?? 0))));
  const work = week.slice(0, SUNDAY), top = Math.max(...work), same = work.every((m) => m === work[0]);
  // A day off (a holiday) can be given back; any other day off (Sunday, an exam day, sick) offers nothing here.
  const off = day.offReason === "off";
  const note = todayNote(day, de);
  const less = (who: string) => (de ? `${who}: ${BUDGET_STEP_MIN} Minuten weniger` : `${who}: ${BUDGET_STEP_MIN} minutes less`);
  const more = (who: string) => (de ? `${who}: ${BUDGET_STEP_MIN} Minuten mehr` : `${who}: ${BUDGET_STEP_MIN} minutes more`);
  /** Monday to Saturday in one tap: every day takes the longest one's next step. */
  const setWork = (min: number) => { for (let i = 0; i < SUNDAY; i++) onWeekday(i, min); };
  const workName = de ? "Montag bis Samstag" : "Monday to Saturday";

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? PANEL_ID : undefined}
        onClick={onToggle}
        className="btn-ghost is-bar is-edge shrink-0"
      >
        {de ? "Lernzeit" : "Study time"}
        <ChevronDownIcon aria-hidden="true" className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} strokeWidth={2} />
      </button>
      {open && (
        // The parent's tools row wraps: the panel takes a line of its own below the switch.
        <div id={PANEL_ID} className="order-last basis-full card-surface p-4 sm:p-5 flex flex-col gap-4">
          <p className="text-[15px] font-semibold text-ink-900">{de ? "Wie lange willst du am Tag lernen?" : "How long do you want to study a day?"}</p>
          {off && (
            <button
              type="button"
              aria-disabled={saving || undefined}
              aria-busy={saving || undefined}
              onClick={() => { if (!saving) onOffToday(false); }}
              className="self-start min-h-11 px-4 py-2 rounded-[12px] text-[13px] font-semibold inline-flex items-center cursor-pointer transition-colors aria-disabled:opacity-40 aria-disabled:cursor-wait btn-secondary"
            >
              {de ? "Heute doch lernen" : "Study today after all"}
            </button>
          )}

          <div className="flex flex-col gap-2">
            <Stepper
              name={workName}
              text={same ? minutesText(work[0], de) : de ? "je nach Tag" : "varies"}
              less={top > 0}
              more={top < max || !same}
              onLess={() => setWork(stepDown(top, max))}
              onMore={() => setWork(stepUp(top, max))}
              lessLabel={less(workName)}
              moreLabel={more(workName)}
            />
            <Stepper
              name={days.long[SUNDAY]}
              text={minutesText(week[SUNDAY], de)}
              less={week[SUNDAY] > 0}
              more={week[SUNDAY] < max}
              onLess={() => onWeekday(SUNDAY, stepDown(week[SUNDAY], max))}
              onMore={() => onWeekday(SUNDAY, stepUp(week[SUNDAY], max))}
              lessLabel={less(days.long[SUNDAY])}
              moreLabel={more(days.long[SUNDAY])}
            />
          </div>
          {note && <p className="text-[12.5px] leading-snug text-ink-600 tnum">{note}</p>}

          <details className="group/days @container">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[13px] text-ink-600 select-none hover:text-ink-900 [&::-webkit-details-marker]:hidden">
              {de ? "Einzelne Tage anders einstellen" : "Set single days differently"}
              <ChevronDownIcon aria-hidden="true" className="w-3.5 h-3.5 shrink-0 transition-transform group-open/days:rotate-180" strokeWidth={2} />
            </summary>
            {/* Two tiles a row on a phone, three where they fit, all six once there is room. */}
            <div className="mt-1 grid grid-cols-2 @[430px]:grid-cols-3 @[860px]:grid-cols-6 gap-2">
              {days.short.map((d, i) => (
                <Stepper
                  key={d}
                  stacked
                  name={d}
                  text={minutesText(week[i], de)}
                  less={week[i] > 0}
                  more={week[i] < max}
                  onLess={() => onWeekday(i, stepDown(week[i], max))}
                  onMore={() => onWeekday(i, stepUp(week[i], max))}
                  lessLabel={less(days.long[i])}
                  moreLabel={more(days.long[i])}
                />
              ))}
            </div>
          </details>

          <button
            type="button"
            aria-disabled={saving || undefined}
            aria-busy={saving || undefined}
            onClick={() => { if (!saving) onSave(); }}
            className="self-start btn-secondary h-11 px-5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer aria-disabled:cursor-wait"
          >
            {saving && <span aria-hidden="true" className="spinner animate-spin shrink-0" />}
            {de ? "Speichern" : "Save"}
          </button>
        </div>
      )}
    </>
  );
}
