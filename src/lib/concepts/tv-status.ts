/**
 * The TV sticks' daily unlock (Zeitkonto: the owner's two Android TV sticks share one daily
 * budget). Today's study done by 23:00 Berlin earns tomorrow's TV time, anything else earns
 * none. The sticks poll GET /api/tv/status (`src/app/api/tv/status/route.ts`), keep the first
 * `earned` they see for a day and turn it into the next day's budget; this file only answers
 * "how does today stand right now".
 *
 * "Today's study" is everything on Heute: the Konzept-Lernen Runden of the day, done when none
 * of them is planned or open any more (the desk's count, `src/components/concepts/ConceptDesk.tsx
 * › dayLine`). The day is the STUDY day (`src/lib/concepts/concept-days.ts › studyDayNumber`,
 * from 04:00 Berlin), which is also when the sticks start a new day. v1's lecture reviews counted
 * too until 2026-12-01: since v1 left (2026-11-29) no screen can grade one, so a due row of his
 * would have kept every day open for good — they are no longer read, and `reviews` is always 0
 * (the sticks still parse the field).
 *
 * A day off counts as done when it was planned: a rest weekday, an exam day or a holiday
 * (offReason "weekday", "exam", "off"). „krank“ never counts [owner, 2026-11-03].
 *
 * `doneAt` is when the day's last Runde ended, not when a stick happened to ask, so a poll a
 * minute after 23:00 still earns a day that was finished at 22:59. Only a Runde of his normal day
 * counts (`› lastWorkOf`): a Referat project's or a running sprint's, ended at 23:30, takes no
 * finished day back. A day with nothing to do is done from its first minute.
 *
 * Two sticks ask every 2 to 10 minutes and reading the day costs 11–23 s on the server
 * (`src/lib/concepts/widget-cache.ts`), so a stick is answered from the latest day view any deck
 * read left there while that copy still tells today's Runden (`› copyHolds`): younger than
 * `DAY_COPY_MAX_MS` and no study Runde started or ended since. Only then is the day read anew —
 * one read per account at a time, which both sticks share.
 */
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { isoOfDay } from "@/lib/concepts/concept-calendar";
import { berlinDateOfDay, studyDayNumber, studyDayStart } from "@/lib/concepts/concept-days";
import type { ConceptDeckData } from "@/lib/concepts/concept-contract";
import { inScope, planScopeOf } from "@/lib/concepts/concept-project-scope";
import { fetchConceptDeck } from "@/lib/concepts/concept-queries";
import { widgetDayOf } from "@/lib/concepts/widget-cache";
import type { ConceptDayView } from "@/lib/concepts/study-views";

/** The Berlin hour by which today's study must be done to earn tomorrow's TV time. */
export const CUTOFF_HOUR = 23;
const HOUR_MS = 60 * 60 * 1000;
/** A day view older than this is read anew for a stick, even when no Runde moved: what else can finish a day
 *  (a module paused, an exam entered for today) is rare and changes the day in the app, whose own read replaces the copy. */
export const DAY_COPY_MAX_MS = 30 * 60 * 1000;
/** Days off that count as done. */
const REST_DAYS: ReadonlySet<string> = new Set(["weekday", "exam", "off"]);

/** open = work left before the cut-off · earned = done by it · missed = not done by it. */
export type TvState = "open" | "earned" | "missed";

/** GET /api/tv/status. Times are ISO instants. */
export interface TvStatus {
  /** The study day, yyyy-mm-dd. */
  day: string;
  state: TvState;
  cutoff: string;
  doneAt: string | null;
  /** Why Konzept-Lernen has no minutes today (the desk's reason), null on a study day. */
  offReason: ConceptDayView["offReason"];
  /** Runden not done yet (engine "ladder": today's rounds with an open question). */
  runden: number;
  /** Always 0 since v1 left (its lecture reviews; the sticks still read the field). */
  reviews: number;
}

export interface TvInput {
  /** The study day number and the instant it began (04:00 Berlin). */
  day: number;
  dayStart: Date;
  offReason: ConceptDayView["offReason"];
  runden: number;
  /** When the day's last Runde ended, null without one. */
  lastWorkAt: Date | null;
}

/** 23:00 Berlin on the study day: an hour before the next calendar day begins (no DST switch
 *  ever falls between 23:00 and midnight). */
export function cutoffOf(day: number): Date {
  return new Date(berlinDateOfDay(day + 1).getTime() - (24 - CUTOFF_HOUR) * HOUR_MS);
}

/** The day's standing at `now` (pure: the reads are `fetchTvStatus`'s). */
export function tvStatusOf(input: TvInput, now: Date): TvStatus {
  const cutoff = cutoffOf(input.day);
  const rest = input.offReason !== null && REST_DAYS.has(input.offReason);
  // „krank“ plans no Runde, so nothing is left, yet the day must not count as done
  const done = rest || (input.offReason !== "sick" && input.runden === 0);
  const doneAt = !done ? null : rest || !input.lastWorkAt || input.lastWorkAt < input.dayStart ? input.dayStart : input.lastWorkAt;
  const state: TvState = doneAt && doneAt < cutoff ? "earned" : now < cutoff ? "open" : "missed";
  return {
    day: isoOfDay(input.day), state, cutoff: cutoff.toISOString(), doneAt: doneAt ? doneAt.toISOString() : null,
    offReason: input.offReason, runden: input.runden, reviews: 0,
  };
}

/** Whether a day view read at `at` still tells today's Runden: young enough, and no study Runde started or ended since. */
export async function copyHolds(userId: string, at: number, now: Date): Promise<boolean> {
  if (now.getTime() - at >= DAY_COPY_MAX_MS) return false;
  const since = new Date(at);
  const moved = await prisma.conceptRunde.count({ where: { userId, mode: "study", OR: [{ startedAt: { gte: since } }, { endedAt: { gte: since } }] } });
  return moved === 0;
}

/** Accounts whose day is being read for a stick: both sticks ask at the same minute and share the one read. */
const READING = new Map<string, Promise<ConceptDeckData>>();

/** The team engine's day for a stick: the latest copy while it holds, else read as the desk does (its heals included). */
async function teamDay(userId: string, now: Date): Promise<ConceptDayView | null> {
  const copy = widgetDayOf(userId, now);
  if (copy && (await copyHolds(userId, copy.at, now))) return copy.day;
  let reading = READING.get(userId);
  if (!reading) {
    reading = fetchConceptDeck(userId, now, "team").finally(() => READING.delete(userId));
    READING.set(userId, reading);
  }
  return (await reading).day ?? null;
}

/** When the last Runde of his normal day ended, null without one: as `runden` counts them, so without the Runden of his
 *  Referat projects and running sprints (`concept-project-scope.ts › inScope`). */
async function lastWorkOf(userId: string, day: number): Promise<Date | null> {
  const [scope, ended] = await Promise.all([
    planScopeOf(userId, day),
    prisma.conceptRunde.findMany({ where: { userId, studyDay: day, mode: "study", endedAt: { not: null } }, select: { semester: true, subjectMain: true, endedAt: true } }),
  ]);
  return inScope(ended, scope).reduce<Date | null>((last, r) => (r.endedAt && (!last || r.endedAt > last) ? r.endedAt : last), null);
}

/** How the user's study day stands now. */
export async function fetchTvStatus(userId: string, now: Date = new Date()): Promise<TvStatus> {
  const day = studyDayNumber(now), dayStart = studyDayStart(now);
  const access = await accessForUser(userId);
  let offReason: ConceptDayView["offReason"] = null, runden = 0;
  if (access.concepts && access.conceptEngine === "team") {
    const view = await teamDay(userId, now);
    if (view) {
      offReason = view.offReason;
      runden = view.runden.filter((r) => r.state !== "done").length;
    }
  } else if (access.concepts) {
    const deck = await fetchConceptDeck(userId, now, access.conceptEngine);
    runden = deck.rounds.filter((r) => r.questions.some((q) => q.status === "open")).length;
  }
  return tvStatusOf({ day, dayStart, offReason, runden, lastWorkAt: await lastWorkOf(userId, day) }, now);
}
