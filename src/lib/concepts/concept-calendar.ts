/**
 * The study calendar of the Konzept-Lernen team engine (docs/concepts-schedule.md): minutes
 * per weekday, dated periods (Christmas break, exam time), off days, a sick range and the daily
 * intake cap. Stored as JSON
 * (`AppConfig.conceptCalendar`, serializeCalendar); the planner asks it how many minutes a
 * study day has and which days are study days.
 *
 * Days are integer day numbers: the calendar date as days since 1970-01-01, the numbering of
 * `src/lib/concepts/concept-days.ts › berlinDayNumber`. This file converts ISO dates to those
 * numbers with pure UTC arithmetic and never imports concept-days.ts (which reaches the
 * database through src/lib/reading), so client code may use it.
 *
 * A study day has minutes > 0: exam days, off days and the sick range have none. The default
 * periods („xmas“, and exam time „exams“ / „examprep“) are derived from the term and the exam
 * days on every read (parseCalendar), so a new or moved exam moves them; the stored JSON keeps
 * only his choices (weekday minutes, his own periods, off days, sick range). [P3d] The one-tap
 * proposals (January, run-up, exam weeks) are gone: exam time applies by default.
 */
import type { ConceptPolicy } from "@/lib/concepts/concept-policy";

/** A dated budget period; `weekdayMinutes` is Mon..Sun. */
export interface StudyPeriod { id: "xmas" | "exams" | "examprep" | string; label: string; from: string; to: string; weekdayMinutes: number[] }
export interface StudyCalendar {
  v: 1;
  /** Mon..Sun minutes outside every period (defaults `CONCEPT_POLICY.calendar.weekdayMinutes`). */
  weekdayMinutes: number[];
  periods: StudyPeriod[];
  /** ISO dates with 0 minutes (holidays, „Heute frei nehmen“). */
  offDays: string[];
  sick: { from: string; to: string } | null;
  /** New facts introduced per study day at most (`CONCEPT_POLICY.planner.intakeCap`). */
  intakeCap: number;
}
/** The term's fixed dates (ISO): lectures start and end, the Christmas break. */
export interface TermDates { start: string; lectureEnd: string; breakFrom: string; breakTo: string }
/** The budget editor's one change: weekday minutes, today off, or the Kern cap
 *  (1–6 → AppConfig.conceptKernCap). */
export interface BudgetPatch { weekdays?: number[]; offToday?: boolean; kernCap?: number }

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** True for a real calendar date written yyyy-mm-dd (2026-02-30 is not one). */
export function isIsoDay(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const m = ISO_DAY.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo - 1 && back.getUTCDate() === d;
}

/** The day number of an ISO date (yyyy-mm-dd). Throws on anything else, so a corrupt stored
 *  date is loud; tolerant readers check `isIsoDay` first. */
export function dayOfIso(iso: string): number {
  if (!isIsoDay(iso)) throw new RangeError(`concept calendar: not an ISO date: ${JSON.stringify(iso)}`);
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** The ISO date (yyyy-mm-dd) of a day number. Throws on a non-integer day. */
export function isoOfDay(day: number): string {
  if (!Number.isInteger(day)) throw new RangeError(`concept calendar: not a day number: ${day}`);
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** The weekday of a day number, Mon = 0 … Sun = 6 (day 0 = 1970-01-01 was a Thursday), the
 *  index into `weekdayMinutes`. */
export function weekdayOf(day: number): number {
  return (((day + 3) % 7) + 7) % 7;
}

/* ── the term and the derived periods ──────────────────────────────────────────────────── */

/** Winter term 2026/27: lectures 05.10.2026–04.02.2027, Christmas break 21.12.–03.01. */
export const TERM_WS2026: TermDates = { start: "2026-10-05", lectureEnd: "2027-02-04", breakFrom: "2026-12-21", breakTo: "2027-01-03" };

/** Christmas Eve, both holidays, New Year's Eve and New Year's Day. */
const CHRISTMAS_MONTH_DAYS = ["12-24", "12-25", "12-26", "12-31", "01-01"] as const;
/** A scan for a study day gives up after this many days without one (a calendar with every
 *  weekday at 0 minutes has none): the day itself is returned instead. */
const SCAN_LIMIT_DAYS = 366;

/** The Christmas days inside a term's break: a new calendar's off days. */
export function christmasOffDays(term: TermDates): string[] {
  const from = dayOfIso(term.breakFrom);
  const to = dayOfIso(term.breakTo);
  const days: string[] = [];
  for (let y = Number(term.breakFrom.slice(0, 4)); y <= Number(term.breakTo.slice(0, 4)); y++) {
    for (const md of CHRISTMAS_MONTH_DAYS) {
      const iso = `${y}-${md}`;
      const day = dayOfIso(iso);
      if (day >= from && day <= to) days.push(iso);
    }
  }
  return days.sort();
}

/** The off days of WS 2026/27: 24.–26.12., 31.12., 01.01. */
export const DEFAULT_OFF_DAYS: readonly string[] = christmasOffDays(TERM_WS2026);

/** The periods the calendar derives from the term and the exams on every read; a stored period
 *  with another id is his own and kept. `label` is the German name; views localise by id. */
const DERIVED_PERIODS = ["xmas", "exams", "examprep"] as const;
type DerivedPeriodId = (typeof DERIVED_PERIODS)[number];
/** Ids of the retired one-tap proposals [P3d]: a stored period with one is never his own. */
const RETIRED_PERIODS: readonly string[] = ["january", "runup"];
const PERIOD_LABELS: Record<DerivedPeriodId, string> = {
  xmas: "Weihnachtsferien", exams: "Klausurzeit", examprep: "Klausurvorbereitung",
};

function clampMinutes(m: number, max: number): number {
  return Math.min(max, Math.max(0, Math.round(m)));
}

/** Seven finite numbers (Mon..Sun), clamped to 0..max; anything else → null. */
function minutesOf(value: unknown, max: number): number[] | null {
  if (!Array.isArray(value) || value.length !== 7) return null;
  if (!value.every((m) => typeof m === "number" && Number.isFinite(m))) return null;
  return value.map((m: number) => clampMinutes(m, max));
}

/** A derived period's minutes over his base week: Christmas lowers (never above the base day),
 *  exam time raises every day of the week (never below the base day; examMinutes 0 = the base). */
function derivedMinutes(id: DerivedPeriodId, base: readonly number[], p: ConceptPolicy["calendar"]): number[] {
  if (id === "xmas") return base.map((m) => clampMinutes(Math.min(p.xmasMinutes, m), p.maxDayMinutes));
  return base.map((m) => clampMinutes(Math.max(p.examMinutes, m), p.maxDayMinutes));
}

/**
 * The periods of a term [P3d]: `xmas` breakFrom..breakTo; exam time `exams` lectureEnd+1..the
 * last exam, and `examprep` for every run of lecture-free days (the break, or before the term's
 * start) up to lectureEnd that lie at most `examLeadDays` before a Klausur. Exam days inside
 * either stay 0 (`budgetFor`). Without exams only `xmas`. An empty range is left out.
 * `examDays` are this term's Klausur days: exams before the term's start are ignored, and a
 * caller that passes a later term's exam stretches exam time to it, so it filters them first.
 */
function derivePeriods(term: TermDates, examDays: readonly number[], base: readonly number[], p: ConceptPolicy["calendar"]): StudyPeriod[] {
  const start = dayOfIso(term.start);
  const lectureEnd = dayOfIso(term.lectureEnd);
  const breakFrom = dayOfIso(term.breakFrom);
  const breakTo = dayOfIso(term.breakTo);
  const exams = [...new Set(examDays.filter((d) => Number.isInteger(d) && d >= start))].sort((a, b) => a - b);
  const periods: StudyPeriod[] = [];
  const add = (id: DerivedPeriodId, from: number, to: number) => {
    if (from > to) return;
    periods.push({ id, label: PERIOD_LABELS[id], from: isoOfDay(from), to: isoOfDay(to), weekdayMinutes: derivedMinutes(id, base, p) });
  };
  add("xmas", breakFrom, breakTo);
  if (exams.length === 0) return periods;
  const lead = new Set<number>();
  for (const E of exams) {
    for (let d = E - Math.max(0, p.examLeadDays); d < E; d++) if (d <= lectureEnd && (d < start || (d >= breakFrom && d <= breakTo))) lead.add(d);
  }
  const days = [...lead].sort((a, b) => a - b);
  for (let i = 0; i < days.length; ) {
    let j = i;
    while (j + 1 < days.length && days[j + 1] === days[j] + 1) j++;
    add("examprep", days[i], days[j]);
    i = j + 1;
  }
  add("exams", lectureEnd + 1, exams[exams.length - 1]);
  return periods;
}

/* ── build, read, write ────────────────────────────────────────────────────────────────── */

/** A new account's calendar: the policy's week, the term's periods, the Christmas off days, no
 *  sick range. */
export function defaultCalendar(term: TermDates, examDays: readonly number[], p: ConceptPolicy["calendar"] & { intakeCap: number }): StudyCalendar {
  const base = minutesOf(p.weekdayMinutes, p.maxDayMinutes) ?? [0, 0, 0, 0, 0, 0, 0];
  return { v: 1, weekdayMinutes: base, periods: derivePeriods(term, examDays, base, p), offDays: christmasOffDays(term), sick: null, intakeCap: p.intakeCap };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** One of his own stored periods, or null when any field is unusable. */
function customPeriodOf(value: unknown, max: number): StudyPeriod | null {
  if (!isRecord(value)) return null;
  const { id, label, from, to } = value;
  if (typeof id !== "string" || id.length === 0 || id.length > 40 || (DERIVED_PERIODS as readonly string[]).includes(id) || RETIRED_PERIODS.includes(id)) return null;
  if (!isIsoDay(from) || !isIsoDay(to) || from > to) return null;
  const minutes = minutesOf(value.weekdayMinutes, max);
  if (!minutes) return null;
  return { id, label: typeof label === "string" ? label.slice(0, 80) : id, from, to, weekdayMinutes: minutes };
}

/**
 * The stored calendar (`AppConfig.conceptCalendar`) read against the term and today's exam
 * days. Tolerant, never throws: null, unparsable JSON or another version → defaultCalendar; an
 * unusable field falls back to its default alone. The derived periods are rebuilt over his base
 * week (a new exam moves them); his own periods, off days and sick range are kept (a stored
 * retired proposal and its acceptance are ignored). The intake cap is always the policy's (no
 * patch sets it).
 */
export function parseCalendar(json: string | null, term: TermDates, examDays: readonly number[], p: ConceptPolicy["calendar"] & { intakeCap: number }): StudyCalendar {
  let raw: unknown = null;
  try {
    raw = json ? JSON.parse(json) : null;
  } catch {
    raw = null;
  }
  const fallback = defaultCalendar(term, examDays, p);
  if (!isRecord(raw) || raw.v !== 1) return fallback;
  const base = minutesOf(raw.weekdayMinutes, p.maxDayMinutes) ?? fallback.weekdayMinutes;
  const custom = Array.isArray(raw.periods) ? raw.periods.map((x) => customPeriodOf(x, p.maxDayMinutes)).filter((x): x is StudyPeriod => x !== null) : [];
  const offDays = Array.isArray(raw.offDays) ? [...new Set(raw.offDays.filter(isIsoDay))].sort() : fallback.offDays;
  const sick = isRecord(raw.sick) && isIsoDay(raw.sick.from) && isIsoDay(raw.sick.to) && raw.sick.from <= raw.sick.to
    ? { from: raw.sick.from, to: raw.sick.to } : null;
  return { v: 1, weekdayMinutes: base, periods: [...derivePeriods(term, examDays, base, p), ...custom], offDays, sick, intakeCap: p.intakeCap };
}

/** The JSON stored in `AppConfig.conceptCalendar` (parseCalendar reads it back). */
export function serializeCalendar(cal: StudyCalendar): string {
  return JSON.stringify({ v: 1, weekdayMinutes: cal.weekdayMinutes, periods: cal.periods, offDays: cal.offDays, sick: cal.sick, intakeCap: cal.intakeCap });
}

/* ── minutes and study days ────────────────────────────────────────────────────────────── */

interface CompiledCalendar {
  base: number[];
  /** Periods by start day ascending, list order on ties. */
  periods: { from: number; to: number; minutes: number[] }[];
  off: Set<number>;
  sick: { from: number; to: number } | null;
}
/** Day numbers per calendar object: a calendar is treated as immutable (applyBudgetPatch and
 *  parseCalendar return new objects), so its compiled form is computed once. */
const COMPILED = new WeakMap<StudyCalendar, CompiledCalendar>();

function compiled(cal: StudyCalendar): CompiledCalendar {
  const hit = COMPILED.get(cal);
  if (hit) return hit;
  const minutes = (ms: readonly number[]) => Array.from({ length: 7 }, (_, i) => (Number.isFinite(ms[i]) ? Math.max(0, ms[i]) : 0));
  const periods = cal.periods
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => isIsoDay(p.from) && isIsoDay(p.to))
    .map(({ p, i }) => ({ from: dayOfIso(p.from), to: dayOfIso(p.to), minutes: minutes(p.weekdayMinutes), i }))
    .sort((a, b) => a.from - b.from || a.i - b.i)
    .map(({ from, to, minutes: m }) => ({ from, to, minutes: m }));
  const sick = cal.sick && isIsoDay(cal.sick.from) && isIsoDay(cal.sick.to) ? { from: dayOfIso(cal.sick.from), to: dayOfIso(cal.sick.to) } : null;
  const c: CompiledCalendar = { base: minutes(cal.weekdayMinutes), periods, off: new Set(cal.offDays.filter(isIsoDay).map(dayOfIso)), sick };
  COMPILED.set(cal, c);
  return c;
}

/**
 * His minutes on `day`: 0 on exam days, off days and the sick range; else the weekday's minutes
 * of the latest-starting period that covers the day; else the base week.
 */
export function budgetFor(day: number, cal: StudyCalendar, examDays: ReadonlySet<number>): number {
  if (examDays.has(day)) return 0;
  const c = compiled(cal);
  if (c.off.has(day) || (c.sick !== null && day >= c.sick.from && day <= c.sick.to)) return 0;
  const weekday = weekdayOf(day);
  for (let i = c.periods.length - 1; i >= 0; i--) {
    const p = c.periods[i];
    if (day >= p.from && day <= p.to) return p.minutes[weekday];
  }
  return c.base[weekday];
}

/** A study day has minutes: not an exam day, an off day, a sick day or a 0-minute weekday. */
export function isStudyDay(day: number, cal: StudyCalendar, examDays: ReadonlySet<number>): boolean {
  return budgetFor(day, cal, examDays) > 0;
}

/** The first study day on or after `day` under any study-day test (the memory dial passes its
 *  own); none within a year → `day`. */
export function nextStudyDayBy(day: number, isStudy: (day: number) => boolean): number {
  for (let d = day; d <= day + SCAN_LIMIT_DAYS; d++) if (isStudy(d)) return d;
  return day;
}

/** The latest study day in [floor, day]; none → the first study day on or after max(day, floor).
 *  The study-day mask: a due date on an off day moves to the study day before it, never before
 *  `floor` (the day after the last review), else to the next study day. */
export function maskBeforeBy(day: number, floor: number, isStudy: (day: number) => boolean): number {
  const lowest = Math.max(floor, day - SCAN_LIMIT_DAYS);
  for (let d = day; d >= lowest; d--) if (isStudy(d)) return d;
  return nextStudyDayBy(Math.max(day, floor), isStudy);
}

/** The study-day mask of this calendar (maskBeforeBy). */
export function maskBefore(day: number, floor: number, cal: StudyCalendar, examDays: ReadonlySet<number>): number {
  return maskBeforeBy(day, floor, (d) => isStudyDay(d, cal, examDays));
}

/** The first study day on or after `day` (nextStudyDayBy). */
export function nextStudyDay(day: number, cal: StudyCalendar, examDays: ReadonlySet<number>): number {
  return nextStudyDayBy(day, (d) => isStudyDay(d, cal, examDays));
}

/** The n-th study day after `day` (n < 0: before it; 0: `day` itself). A calendar without a
 *  study day for a year counts calendar days instead. */
export function addStudyDays(day: number, n: number, cal: StudyCalendar, examDays: ReadonlySet<number>): number {
  if (!Number.isInteger(n) || n === 0) return day;
  const step = n > 0 ? 1 : -1;
  let left = Math.abs(n);
  let d = day;
  let dry = 0;
  while (left > 0) {
    d += step;
    if (isStudyDay(d, cal, examDays)) { left--; dry = 0; }
    else if (++dry > SCAN_LIMIT_DAYS) return day + n;
  }
  return d;
}

/** Study days in (a, b]: the study days since `a` up to and including `b` (negative when b < a). */
export function studyDaysBetween(a: number, b: number, cal: StudyCalendar, examDays: ReadonlySet<number>): number {
  if (b < a) return -studyDaysBetween(b, a, cal, examDays);
  let n = 0;
  for (let d = a + 1; d <= b; d++) if (isStudyDay(d, cal, examDays)) n++;
  return n;
}

/* ── the budget editor ─────────────────────────────────────────────────────────────────── */

/**
 * One budget edit, as a new calendar: `weekdays` (seven numbers, clamped 0..maxDayMinutes;
 * anything else is ignored) replaces the base week and re-derives the derived periods' minutes
 * over it; `offToday` true takes today off, false gives it back. `kernCap` is not a calendar
 * field (AppConfig.conceptKernCap, `concept-policy.ts › kernCapOf`) and is ignored here.
 */
export function applyBudgetPatch(cal: StudyCalendar, patch: BudgetPatch, today: number, p: ConceptPolicy["calendar"]): StudyCalendar {
  let weekdayMinutes = [...cal.weekdayMinutes];
  let periods = cal.periods.map((x) => ({ ...x, weekdayMinutes: [...x.weekdayMinutes] }));
  let offDays = [...cal.offDays];
  const week = patch.weekdays === undefined ? null : minutesOf(patch.weekdays, p.maxDayMinutes);
  if (week) {
    weekdayMinutes = week;
    periods = periods.map((x) => ((DERIVED_PERIODS as readonly string[]).includes(x.id) ? { ...x, weekdayMinutes: derivedMinutes(x.id as DerivedPeriodId, week, p) } : x));
  }
  if (typeof patch.offToday === "boolean") {
    const iso = isoOfDay(today);
    offDays = offDays.filter((d) => d !== iso);
    if (patch.offToday) offDays = [...offDays, iso].sort();
  }
  return { v: 1, weekdayMinutes, periods, offDays, sick: cal.sick ? { ...cal.sick } : null, intakeCap: cal.intakeCap };
}
