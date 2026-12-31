"use client";
// ConceptExamStrip: „Nächste Klausuren“ on the day view under engine "team" (book §6.6 item 7, O22; P13) — per upcoming exam its
// day and countdown, the forecast, the profile or the mock, the phase, and from E−21 its exam-day projection and the exam reviews
// not reached (ConceptDayDetails' lines; the panel shows them only without the strip); a row opens the module's „Prüfung & Profil“.
// The next two exams, every near one and every one with a live mock show; the rest fold behind „{n} weitere Klausuren“, and the
// forecast's threshold is said once, behind the heading's „?“. Also exports the day label the day view's P13 parts share (`dayMonth`).
// Server days only, no client clock (PP-1).

import { ChevronDownIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { FOLD_SUMMARY, NEAR_PHASES, projectionText, sweepsMissedText } from "@/components/concepts/ConceptDayDetails";
import { HelpTip } from "@/components/ui/HelpTip";
import { Tip } from "@/components/ui/Tooltip";
import { moduleTag } from "@/lib/concepts/concept-labels";
import type { ExamPhase, ExamReadinessRow, MockView } from "@/lib/concepts/study-views";
import { fmtPercent } from "@/lib/ui/format";

/** „Prognose {pct} %“ only from this many graded spaced reviews of the module (book §6.6 item 7). */
export const FORECAST_MIN_REVIEWS = 20;

const WEEKDAY_SHORT = { de: ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"], en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] };
const MONTH_SHORT_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A real yyyy-mm-dd day as its UTC midnight; anything else null. */
function utcDay(iso: string | null | undefined): Date | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const d = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? null : d;
}
/** „16.02.“ / "16 Feb" of a server day (yyyy-mm-dd); "" for anything else. */
export function dayMonth(iso: string | null | undefined, de: boolean): string {
  const d = utcDay(iso);
  if (!d) return "";
  return de
    ? `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.`
    : `${d.getUTCDate()} ${MONTH_SHORT_EN[d.getUTCMonth()]}`;
}
/** „Mo 16.02.“ / "Mon 16 Feb"; "" for anything but a server day. */
function weekdayDayMonth(iso: string | null | undefined, de: boolean): string {
  const d = utcDay(iso);
  return d ? `${WEEKDAY_SHORT[de ? "de" : "en"][d.getUTCDay()]} ${dayMonth(iso, de)}` : "";
}

/** The phase chip: from the run-up the module is practised in its exam's format, then refreshed, then no new depths. */
const PHASE_CHIP: Partial<Record<ExamPhase, { de: string; en: string }>> = {
  runup: { de: "ab heute im Klausurformat", en: "exam format from today" },
  window: { de: "Auffrischfenster", en: "refresh window" },
  freeze: { de: "keine neuen Tiefen", en: "no new depths" },
  eve: { de: "keine neuen Tiefen", en: "no new depths" },
};

/** The days left, the row's figure at its right: „14 Tage“ from the server's count, set as a number over its word („heute“,
 *  „morgen“ as `src/lib/reviews/exam-dates.ts › examCountdownLabel` words them, a word alone). */
function Countdown({ days, de }: { days: number; de: boolean }) {
  if (days <= 1) return <span className="shrink-0 text-[14px] font-semibold text-ink-900">{days <= 0 ? (de ? "heute" : "today") : de ? "morgen" : "tomorrow"}</span>;
  return (
    <span className="shrink-0 flex flex-col items-end">
      <span className="font-display text-[22px] leading-none tracking-[-0.02em] text-ink-900 tnum">{days}</span>{" "}
      <span className="mt-1 text-[11.5px] leading-none text-ink-600">{de ? "Tage" : "days"}</span>
    </span>
  );
}

const ACTION = "btn-secondary min-h-11 px-4 py-2 text-[13px] leading-snug text-left inline-flex items-center cursor-pointer";

/** Never folded: the next two exams, every exam from E−21 to its day, and every row with a mock to take over, start or resume
 *  (taking one over, starting or resuming it never moves its row). The rest wait one tap away, in server order. */
const SHOWN_FIRST = 2;
const SHOWN_PHASES: ReadonlySet<ExamPhase> = new Set<ExamPhase>(["runup", "window", "freeze", "eve", "examDay"]);
const SHOWN_MOCKS: ReadonlySet<ExamReadinessRow["mock"]["state"]> = new Set<ExamReadinessRow["mock"]["state"]>(["proposed", "planned", "open"]);

export interface ConceptExamStripProps {
  /** `day.exams`: every upcoming exam, soonest first. */
  exams: ExamReadinessRow[];
  /** The day's mocks (`day.mock` and `day.upcomingMocks`): a row's planned mock reads its minutes here. */
  mocks: MockView[];
  /** The study day (yyyy-mm-dd): a mock still to start whose day has passed names that day. */
  today: string;
  language: string;
  /** The row's main button: the module's „Prüfung & Profil“ in the library. */
  onOpen: (row: ExamReadinessRow) => void;
  onAcceptMock: (mockId: string) => void;
  /** The row's own ids, so a mock whose day has passed (no longer among `mocks`) still starts. */
  onStartMock: (target: { mockId: string; day: string | null }) => void;
  onResumeMock: (rundeId: string) => void;
}

export function ConceptExamStrip({ exams, mocks, today, language, onOpen, onAcceptMock, onStartMock, onResumeMock }: ConceptExamStripProps) {
  const de = language !== "english"; // German unless the account is English
  const lang = de ? "german" : "english";
  if (exams.length === 0) return null;
  const minutes = (mockId: string | null) => {
    const m = mockId ? mocks.find((x) => x.id === mockId) : undefined;
    return m && m.durationMin > 0 ? `${m.durationMin} ${de ? "Min" : "min"}` : "";
  };
  const tip = de ? "Eine Schätzung aus deinen bisherigen Antworten — keine Note." : "An estimate from your answers so far — not a grade.";

  /** The profile or the mock: „Profil fehlt“ stands in for the mock line; a running mock stays resumable either way. */
  const status = (e: ExamReadinessRow) => {
    const m = e.mock;
    const resume = m.state === "open" && m.rundeId ? (
      <button type="button" onClick={() => onResumeMock(m.rundeId as string)} className={ACTION}>
        {de ? "Probeklausur fortsetzen" : "Resume mock exam"}
      </button>
    ) : null;
    if (e.profile === "missing") {
      return (
        <>
          <span className="pill pill-todo pill-soft">{de ? "Profil fehlt" : "No profile"}</span>
          {resume}
        </>
      );
    }
    if (resume) return resume;
    const mins = minutes(m.mockId);
    if (m.state === "proposed" && m.mockId) {
      return (
        <button type="button" onClick={() => onAcceptMock(m.mockId as string)} className={ACTION}>
          {de ? `Probeklausur-Vorschlag ${dayMonth(m.day, de)} — übernehmen?` : `Mock suggestion ${dayMonth(m.day, de)} — accept?`}
        </button>
      );
    }
    if (m.state === "planned" && m.availableToday && m.mockId) {
      const passed = !!m.day && m.day < today;
      return (
        <>
          {passed && <span className="text-[12.5px] text-ink-600 tnum">{de ? `geplant für ${dayMonth(m.day, de)}` : `planned for ${dayMonth(m.day, de)}`}</span>}
          <button type="button" onClick={() => onStartMock({ mockId: m.mockId as string, day: m.day })} className={ACTION}>
            {de ? "Probeklausur starten" : "Start mock exam"}
          </button>
          {mins && <span className="text-[12.5px] text-ink-600 tnum">{mins}</span>}
        </>
      );
    }
    if (m.state === "planned") {
      const when = dayMonth(m.day, de);
      return (
        <span className="text-[12.5px] text-ink-600 tnum">
          {[de ? `Probeklausur${when ? ` ${when}` : ""}` : `Mock${when ? ` ${when}` : ""}`, mins].filter(Boolean).join(" · ")}
        </span>
      );
    }
    return null;
  };

  /** One exam's row (every li a focus home: ConceptDesk › lostFocusOf finds its list and place, folded or not). */
  const row = (e: ExamReadinessRow) => {
    const teil = e.teil === 1 ? (de ? " Teil I" : " Part I") : e.teil === 2 ? (de ? " Teil II" : " Part II") : "";
    // a line names its module by its own row's name, else by a real code (P11, VIS11-1)
    const who = `${e.moduleName.trim() || moduleTag(e.moduleCode)}${teil}`.trim();
    const date = weekdayDayMonth(e.date, de);
    const dot = <span className="sr-only">{" · "}</span>;
    const chip = PHASE_CHIP[e.phase];
    // the forecast once it is one; the threshold stands once under the card
    const forecast = e.reviewsSoFar >= FORECAST_MIN_REVIEWS && e.readiness !== null ? (
      <Tip label={tip}>
        <span className="text-[12.5px] text-ink-900 tnum cursor-default">
          {de ? `Prognose ${fmtPercent(e.readiness, lang)}` : `Forecast ${fmtPercent(e.readiness, lang)}`}
          <span className="sr-only">{` — ${tip}`}</span>
        </span>
      </Tip>
    ) : null;
    const what = status(e);
    // E−21…E−1: the exam-day projection and the exam reviews no sweep day reaches any more, on a line of their own
    const near = NEAR_PHASES.has(e.phase);
    const projection = near && e.projection ? projectionText(e, e.projection, de, "") : null;
    const missed = near ? e.sweepsMissed ?? 0 : 0;
    return (
      <li key={e.examId} data-focus-home="" className="border-t border-(--hairline-card) first:border-t-0 px-5 py-3">
        <button type="button" onClick={() => onOpen(e)} className="w-full min-h-11 flex items-center gap-2.5 rounded-[12px] text-left cursor-pointer group">
          <span className="flex-1 min-w-0">
            <span className="block text-[14px] leading-[1.35] font-semibold tracking-[-0.01em] text-ink-900 break-words">{who}</span>
            {date && <>{dot}<span className="block mt-0.5 text-[12.5px] leading-[1.35] text-ink-600 tnum">{date}</span></>}
          </span>
          {dot}
          <Countdown days={e.daysUntil} de={de} />
          <ChevronRightIcon aria-hidden="true" className="w-3.5 h-3.5 text-ink-400 group-hover:text-ink-900 shrink-0 transition-colors" strokeWidth={1.8} />
        </button>
        {(chip || forecast || what) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2">
            {chip && <span className="pill pill-soft">{de ? chip.de : chip.en}</span>}
            {forecast}
            {what}
          </div>
        )}
        {(projection || missed > 0) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-900 tnum">
            {projection && <span>{projection}</span>}
            {projection && e.projection?.estimate && <span className="pill pill-soft">{de ? "Schätzung" : "Estimate"}</span>}
            {projection && missed > 0 && <span aria-hidden="true" className="text-ink-400">·</span>}
            {missed > 0 && <span>{sweepsMissedText("", missed, de)}</span>}
          </div>
        )}
      </li>
    );
  };
  const shown: ExamReadinessRow[] = [], rest: ExamReadinessRow[] = [];
  exams.forEach((e, i) => (i < SHOWN_FIRST || SHOWN_PHASES.has(e.phase) || SHOWN_MOCKS.has(e.mock.state) ? shown : rest).push(e));
  const noProfile = rest.filter((e) => e.profile === "missing").length;

  return (
    <section>
      <div className="flex items-center gap-1.5 mb-3">
        <p className="caps-label">{de ? "Nächste Klausuren" : "Upcoming exams"}</p>
        {exams.some((e) => e.reviewsSoFar < FORECAST_MIN_REVIEWS) && (
          <HelpTip about={de ? "Nächste Klausuren" : "Upcoming exams"} language={language}>
            {de ? `Prognose je Klausur ab ${FORECAST_MIN_REVIEWS} Wiederholungen` : `Forecast per exam after ${FORECAST_MIN_REVIEWS} reviews`}
          </HelpTip>
        )}
      </div>
      <div className="card-surface overflow-hidden">
        <ul>{shown.map(row)}</ul>
        {rest.length > 0 && (
          <details className="group/more">
            <summary className={`${FOLD_SUMMARY} px-5 border-t border-(--hairline-card)`}>
              <span className="min-w-0 flex-1 text-[14px] text-ink-900">{de ? `${rest.length} weitere ${rest.length === 1 ? "Klausur" : "Klausuren"}` : `${rest.length} more ${rest.length === 1 ? "exam" : "exams"}`}</span>
              {noProfile > 0 && <span className="shrink-0 text-[12px] tnum text-ink-400">{de ? `${noProfile} ohne Profil` : `${noProfile} without a profile`}</span>}
              <ChevronDownIcon aria-hidden="true" className="w-4 h-4 shrink-0 text-ink-400 transition-transform duration-200 group-open/more:rotate-180" strokeWidth={2} />
            </summary>
            <ul className="border-t border-(--hairline-card)">{rest.map(row)}</ul>
          </details>
        )}
      </div>
    </section>
  );
}
