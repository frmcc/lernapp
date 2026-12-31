/**
 * The periods of the Konzept-Lernen team engine (docs/concepts-team.md): when the night and the week runs start, their
 * period keys and which of them should exist now, when a GET poll kicks a drain, and the priority of a grade task inside
 * class 0. Pure: no I/O, no model call. Split out of `src/lib/concepts/concept-team-policy.ts` (R17, P9i2: the policy
 * needed the room for the multi-login failure rules); it never imports the policy, whose `› parkUntil` reads
 * `› nextNightStart` from here.
 */
import { berlinClock, studyDayIso } from "@/lib/concepts/concept-contract";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";

type TeamPolicy = ConceptPolicy["team"];

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/* ── night, week, polls, grading priority ─────────────────────────────────────────────── */

/** The night run starts at 02:00 Europe/Berlin (the study day itself begins at 04:00). */
export const NIGHT_START_HOUR = 2;
/** The week run starts on Saturday from 02:00 Berlin (0 = Sunday … 6 = Saturday). */
export const WEEK_START_WEEKDAY = 6;

/** yyyy-mm-dd plus `days` (pure UTC calendar arithmetic). */
export function addIsoDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** The weekday of a calendar date (0 = Sunday … 6 = Saturday). */
export function weekdayOfIso(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The ISO-8601 week of a calendar date as "yyyy-Www" (Monday first; the week belongs to the
 *  year of its Thursday, so 2027-01-01 is "2026-W53"). */
export function isoWeekOf(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const thursday = new Date(date.getTime() + (3 - ((date.getUTCDay() + 6) % 7)) * DAY);
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY));
  return `${year}-W${String(week).padStart(2, "0")}`;
}

/** The first instant of Berlin date `iso` whose wall clock reads 02:00 or later: 00:00 UTC in
 *  summer time, 01:00 UTC in winter time; on the spring switch 02:00 does not exist and the
 *  night starts at 03:00 CEST (01:00 UTC); on the autumn switch the first 02:00 counts. */
export function nightStartOn(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  const midnightUtc = Date.UTC(y, m - 1, d);
  for (const h of [0, 1, 2]) {
    const t = midnightUtc + h * HOUR;
    const c = berlinClock(new Date(t));
    if (c.date === iso && c.hour >= NIGHT_START_HOUR) return t;
  }
  return midnightUtc + HOUR;
}

/** The next night start strictly after `nowMs` (02:00 Europe/Berlin, DST-safe). */
export function nextNightStart(nowMs: number): number {
  const today = berlinClock(new Date(nowMs)).date;
  for (let i = 0; i <= 2; i++) {
    const t = nightStartOn(addIsoDays(today, i));
    if (t > nowMs) return t;
  }
  return nowMs + DAY;
}

/** A night run's period key: the study day it prepares (its 02:00 falls on that date). */
export function nightPeriodKey(studyDay: string): string {
  return `night:${studyDay}`;
}
/** A week run's period key: the ISO week of the Saturday it starts on. */
export function weekPeriodKey(isoWeek: string): string {
  return `week:${isoWeek}`;
}
/** A sprint refill's period key: the study day it writes for and what asked for it (`runde:<id>`, `on:<module key>`), so one
 *  Runde starts one refill, and a day's are found by `sprintPeriodKey(studyDay, "")`. */
export const sprintPeriodKey = (studyDay: string, by: string): string => `sprint:${studyDay}:${by}`;
/** The night a deferring reducer targets: the one starting at `nextNightStart(nowMs)`. */
export function nextNight(nowMs: number): { studyDay: string; startMs: number } {
  const startMs = nextNightStart(nowMs);
  return { studyDay: berlinClock(new Date(startMs)).date, startMs };
}

/**
 * Which periodic runs should exist at `nowMs` (`concept-team-runs.ts › ensurePeriodicRuns`):
 * - night: in the Berlin hours [02:00, 04:00) the night of today's date (the study day about
 *   to begin); at any other hour the current study day's night once he has been at the desk
 *   during that study day (`lastActiveAtMs`, noted by the deck read before this runs) — so the
 *   first deck read of a study day that lacks a night run gets one, and the tick alone never
 *   plans a day he does not study;
 * - week: from Saturday 02:00 Berlin to the end of that ISO week (Sunday), its week.
 */
export function periodicDue(nowMs: number, lastActiveAtMs: number | null): { nights: { studyDay: string; startMs: number }[]; week: string | null } {
  const now = new Date(nowMs);
  const { date, hour } = berlinClock(now);
  const nights: { studyDay: string; startMs: number }[] = [];
  if (hour >= NIGHT_START_HOUR && hour < 4) {
    nights.push({ studyDay: date, startMs: nightStartOn(date) });
  } else if (lastActiveAtMs !== null && lastActiveAtMs <= nowMs && studyDayIso(new Date(lastActiveAtMs)) === studyDayIso(now)) {
    const day = studyDayIso(now);
    nights.push({ studyDay: day, startMs: nightStartOn(day) });
  }
  const weekday = weekdayOfIso(date);
  const weekOpen = (weekday === WEEK_START_WEEKDAY && hour >= NIGHT_START_HOUR) || weekday === 0;
  return { nights, week: weekOpen ? isoWeekOf(date) : null };
}

/** Which periodic runs `concept-team-runs.ts › ensurePeriodicRuns` ensures at `nowMs`: the week only while connections are
 *  on. The tick gate (src/lib/team/team-tick-gate.ts) reads the same list, so the two can never disagree. */
export function periodicRunsDue(nowMs: number, lastActiveAtMs: number | null, connectionsOn: boolean = CONCEPT_POLICY.connections.on) {
  const due = periodicDue(nowMs, lastActiveAtMs);
  return { nights: due.nights, week: connectionsOn ? due.week : null };
}

/** D29: a GET poll starts a drain only when the drainer's heartbeat is older than
 *  `pollStaleMs` (or there is none) AND ready tasks exist. */
export function pollShouldKick(heartbeatAtMs: number | null, nowMs: number, readyCount: number, team: TeamPolicy = CONCEPT_POLICY.team): boolean {
  if (readyCount <= 0) return false;
  return heartbeatAtMs === null || nowMs - heartbeatAtMs > team.pollStaleMs;
}

const GRADE_ROLE_BONUS = { grader_micro: 30, mock: 20, grader_deep: 10, appeal: 0 } as const;

/**
 * The priority of a grade task inside class 0: near an exam first (the closer, the higher),
 * then weak units (≥ 2 lapses or the last attempt failed), then Kern, then by role (a micro
 * grade before a mock answer before a deep grade before an appeal), and a „sicher“ answer a
 * little ahead. The day plan orders by the same tiers.
 */
export function gradingPriority(
  p: { examInDays: number | null; weak: boolean; kern: boolean; confidence: string | null; role: "grader_micro" | "grader_deep" | "mock" | "appeal" },
  planner: ConceptPolicy["planner"] = CONCEPT_POLICY.planner,
): number {
  const near = p.examInDays !== null && p.examInDays >= 0 && p.examInDays <= planner.examNearDays ? 4000 - 100 * p.examInDays : 0;
  return near + (p.weak ? 300 : 0) + (p.kern ? 100 : 0) + GRADE_ROLE_BONUS[p.role] + (p.confidence === "sure" ? 5 : 0);
}
