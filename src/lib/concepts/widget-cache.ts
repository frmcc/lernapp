/**
 * The phone widget's copy of the latest day view per account, in this server process's memory.
 *
 * Reading today for the widget costs what the desk's read costs: on his data 11–23 s on the rented server (measured
 * 2026-11-26). Every team deck read (`src/lib/concepts/concept-queries.ts › teamDeck`: the desk, the page, the TV
 * status, the widget itself) leaves its day view here, so GET /api/widget/today answers at once from the latest one
 * (`src/lib/concepts/widget-feed.ts › readWidgetFeed`): after a Runde the desk reads the day anew, and the widget,
 * asked as he leaves the web app, already sees it. A copy from another study day is never used.
 *
 * Memory only, by design: one process serves him (the rented server); a restart or a deploy empties it, and the next
 * widget request reads the day itself. Day views hold names and counts, never answers.
 */
import { studyDayNumber } from "@/lib/concepts/concept-days";
import type { ConceptDayView } from "@/lib/concepts/study-views";

/** Younger than this, a copy is answered as it is; older, it is answered and read anew after the response. */
export const WIDGET_FRESH_MS = 2 * 60 * 1000;

interface Copy {
  day: ConceptDayView;
  at: number;
  studyDay: number;
}

const DAYS = new Map<string, Copy>();

/** Called by every team deck read with the day it built. */
export function rememberWidgetDay(userId: string, day: ConceptDayView, now: Date): void {
  DAYS.set(userId, { day, at: now.getTime(), studyDay: studyDayNumber(now) });
}

/** The latest day view of this study day, whether it is fresh and when it was read; null without one (or only yesterday's). */
export function widgetDayOf(userId: string, now: Date): { day: ConceptDayView; fresh: boolean; at: number } | null {
  const copy = DAYS.get(userId);
  if (!copy || copy.studyDay !== studyDayNumber(now)) return null;
  return { day: copy.day, fresh: now.getTime() - copy.at < WIDGET_FRESH_MS, at: copy.at };
}

/** Suites only: start from nothing. */
export function forgetWidgetDays(): void {
  DAYS.clear();
}
