/**
 * Berlin days for Konzept-Lernen (docs/concepts.md §5 "Scheduler"): the one server file
 * that turns instants into days and back. Every v2 date (ladderDueDate, nextReviewDate,
 * the exam pull days) is the START of a Berlin day, stored as 22:00 or 23:00 UTC of the
 * previous calendar day, so a question is due for the whole day it falls on. The pure
 * scheduler files work on integer day numbers; only this file converts, and only through
 * `src/lib/reading/daily-reading.ts › dayStart`, so v2 and the Abendkapitel agree on when
 * a Berlin day begins.
 *
 * Day number n = the Berlin calendar date as days since 1970-01-01 (the date, not the
 * instant), so day arithmetic is plain integer arithmetic across DST changes. A Berlin day
 * lasts 23, 24 or 25 hours; noon UTC always lies inside the same Berlin date (13:00 or
 * 14:00 local), which is what both conversions below lean on.
 *
 * Two kinds of day, never mixed up: a STORED date is read as its Berlin calendar day
 * (berlinDayNumber), while "today" of a clock instant — now, an answer's gradedAt — is its
 * STUDY day (studyDayNumber), which begins at 04:00 Berlin
 * (`src/lib/concepts/concept-contract.ts › STUDY_DAY_START_HOUR`). So a concept dated D is
 * due from 04:00 on D, and an upload at 00:30 dates its first questions to the calendar day
 * that has just begun, i.e. the morning the student wakes up to.
 */
import { dayStart } from "@/lib/reading/daily-reading";
import { berlinClock, STUDY_DAY_START_HOUR } from "@/lib/concepts/concept-contract";

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const NOON_MS = 12 * HOUR_MS;

/** The instant the Berlin day containing `date` begins (a stored v2 date). */
export function berlinDayStart(date: Date = new Date()): Date {
  return dayStart(date);
}

/** The Berlin day number of an instant (see the header). */
export function berlinDayNumber(date: Date = new Date()): number {
  // Berlin midnight is 22:00/23:00 UTC of the previous date; +12 h lands on the date itself.
  return Math.floor((dayStart(date).getTime() + NOON_MS) / DAY_MS);
}

/** The stored instant for Berlin day number `day`: the start of that Berlin day. */
export function berlinDateOfDay(day: number): Date {
  return dayStart(new Date(day * DAY_MS + NOON_MS));
}

/** The start of the next Berlin calendar day. v2 code uses studyTomorrow instead. */
export function berlinTomorrow(now: Date = new Date()): Date {
  return berlinDateOfDay(berlinDayNumber(now) + 1);
}

/** The study day of a clock instant: its Berlin day number, or the day before between
 *  00:00 and 03:59 Berlin. Never used on a stored date (those are calendar days). */
export function studyDayNumber(now: Date = new Date()): number {
  const ms = now.getTime(), known = STUDY_DAYS.get(ms);
  if (known !== undefined) return known;
  const day = berlinDayNumber(now) - (berlinClock(now).hour < STUDY_DAY_START_HOUR ? 1 : 0);
  if (STUDY_DAYS.size >= STUDY_DAY_MEMO_MAX) STUDY_DAYS.clear();
  STUDY_DAYS.set(ms, day);
  return day;
}
/** `studyDayNumber` by instant (a pure function of it; the planner asks it of the same answers and dates many times a
 *  request — `src/lib/reading/daily-reading.ts › dayStart` keeps the calendar days the same way). Bounded. */
const STUDY_DAYS = new Map<number, number>();
const STUDY_DAY_MEMO_MAX = 50_000;

/** The stored date of the next study day: a new concept's first date, and the dueness
 *  cut-off (a concept is due while its next date lies before this instant). */
export function studyTomorrow(now: Date = new Date()): Date {
  return berlinDateOfDay(studyDayNumber(now) + 1);
}

/** The instant the current study day began: 04:00 Berlin on its date, exact on the two DST
 *  nights (the switch happens before 04:00, so a guess off by one hour is corrected once). */
export function studyDayStart(now: Date = new Date()): Date {
  const guess = new Date(berlinDateOfDay(studyDayNumber(now)).getTime() + STUDY_DAY_START_HOUR * HOUR_MS);
  return new Date(guess.getTime() - (berlinClock(guess).hour - STUDY_DAY_START_HOUR) * HOUR_MS);
}

/** "yyyymmdd" of a Berlin day number, for the ICS all-day events (docs/concepts.md §7):
 *  never from the stored instant's UTC date, which is the previous calendar day. */
export function yyyymmddOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10).replace(/-/g, "");
}

/** "yyyymmdd" of the Berlin day an instant falls on. */
export function berlinYyyymmdd(date: Date = new Date()): string {
  return yyyymmddOfDay(berlinDayNumber(date));
}
