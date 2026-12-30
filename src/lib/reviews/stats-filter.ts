/**
 * The Statistik filter (owner, 2026-10-25): reset the statistics, or take a module out of them, without breaking anything.
 *
 * A VIEW over ReviewLog, never a delete. The Abendkapitel (`daily-reading.ts › runDailyReading` briefs on today's rows), the
 * calendar feed, the feedback history, the library's ×N markers and the weak-spot quiz read those rows whole — and
 * Konzept-Lernen recomputes its `cl_<lecture>_<day>` row after every signal: created, updated in place, deleted when nothing
 * counts any more and created again later (`concept-review-log.ts › upsertConceptReviewLog`), so a flag on a row would not
 * survive it. The filter is one fact on AppConfig (`statsFilter`): a
 * reset point (nothing earlier counts) and the names of the modules left out. It is applied only where numbers are counted —
 * `stats-query.ts › fetchStatsPayload` (the Statistik tab) and `review-query.ts › fetchPassRate30` (the dashboard's rail card)
 * — so those two can never disagree. No SRS date and no level is read or written here (root rule 4).
 *
 * Every query scoped by userId; a write is one compare-and-set on the column, never a `$transaction` (root rule 5).
 */
import type { Prisma } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { STATS_HIDDEN_MAX, STATS_NAME_MAX, type StatsAction } from "@/lib/reviews/stats-contract";

/** The filter as the readers apply it: `since` (null = from the beginning) and the module names left out. */
export interface StatsFilter {
  since: Date | null;
  hidden: string[];
}

export const noFilter = (): StatsFilter => ({ since: null, hidden: [] });

/** A usable module name: a non-blank string within the bound. Names are matched as stored, so never trimmed. */
export function isModuleName(x: unknown): x is string {
  return typeof x === "string" && x.trim() !== "" && x.length <= STATS_NAME_MAX;
}

/**
 * The stored JSON as a filter. Total: bad JSON, a wrong shape, a blank, over-long or repeated name and an unreadable date
 * each fall back to "nothing filtered" for that part, so a damaged row can never break a page.
 */
export function parseStatsFilter(raw: string | null | undefined): StatsFilter {
  if (!raw) return noFilter();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return noFilter();
  }
  if (typeof parsed !== "object" || parsed === null) return noFilter();
  const { since, hidden } = parsed as { since?: unknown; hidden?: unknown };
  const at = typeof since === "string" ? new Date(since) : null;
  const names = new Set<string>();
  if (Array.isArray(hidden)) {
    for (const x of hidden) {
      if (isModuleName(x)) names.add(x);
      if (names.size >= STATS_HIDDEN_MAX) break;
    }
  }
  return { since: at && Number.isFinite(at.getTime()) ? at : null, hidden: [...names] };
}

/** The column value of a filter: null when it filters nothing, so a cleared filter leaves nothing behind. */
export function serializeStatsFilter(filter: StatsFilter): string | null {
  if (!filter.since && filter.hidden.length === 0) return null;
  return JSON.stringify({ since: filter.since ? filter.since.toISOString() : null, hidden: filter.hidden });
}

/** The user's filter. A failing read throws: the Statistik tab answers an error and retries rather than show numbers that look unfiltered. */
export async function readStatsFilter(userId: string): Promise<StatsFilter> {
  const row = await prisma.appConfig.findUnique({ where: { userId }, select: { statsFilter: true } });
  return parseStatsFilter(row?.statsFilter);
}

/**
 * The same read for the page that must never fail because of a view filter — the dashboard's pass-rate card is read inside the
 * server-rendered page, which an unmigrated database (no column yet) would otherwise take down: a failing read counts everything.
 */
export async function readStatsFilterSafely(userId: string): Promise<StatsFilter> {
  try {
    return await readStatsFilter(userId);
  } catch (err) {
    console.error("[stats-filter] reading the filter failed, counting everything:", err);
    return noFilter();
  }
}

/**
 * The ReviewLog `where` of a Statistik count: this user's reviews at or after `from` (the later of it and the reset point)
 * and outside the hidden modules. With neither a `from` nor a reset point there is no time bound.
 */
export function statsLogWhere(userId: string, filter: StatsFilter, from?: Date): Prisma.ReviewLogWhereInput {
  const start = from && filter.since ? (from > filter.since ? from : filter.since) : (from ?? filter.since);
  return {
    userId,
    ...(start ? { completedAt: { gte: start } } : {}),
    ...(filter.hidden.length ? { subjectMain: { notIn: filter.hidden } } : {}),
  };
}

/** A POST body as an action, or null when it is none (the route answers 400). Names are checked by `stepStatsFilter`. */
export function parseStatsAction(body: unknown): StatsAction | null {
  if (typeof body !== "object" || body === null) return null;
  const { action, module } = body as { action?: unknown; module?: unknown };
  if (action === "reset" || action === "restore_history") return { action };
  if ((action === "hide" || action === "show") && typeof module === "string") return { action, module };
  return null;
}

export type StatsStep = { filter: StatsFilter } | { error: string };

const BAD_MODULE = `module must be a name of 1–${STATS_NAME_MAX} characters`;

/**
 * One action on a filter, pure. Idempotent: hiding a hidden module or showing a shown one changes nothing, a reset moves the
 * reset point to `now`, and restoring the history clears it. The hidden modules survive both.
 */
export function stepStatsFilter(cur: StatsFilter, act: StatsAction, now: Date): StatsStep {
  switch (act.action) {
    case "reset":
      return { filter: { since: now, hidden: cur.hidden } };
    case "restore_history":
      return { filter: { since: null, hidden: cur.hidden } };
    case "hide":
      if (!isModuleName(act.module)) return { error: BAD_MODULE };
      if (cur.hidden.includes(act.module)) return { filter: cur };
      if (cur.hidden.length >= STATS_HIDDEN_MAX) return { error: `at most ${STATS_HIDDEN_MAX} modules can be hidden` };
      return { filter: { since: cur.since, hidden: [...cur.hidden, act.module] } };
    case "show":
      if (!isModuleName(act.module)) return { error: BAD_MODULE };
      return { filter: { since: cur.since, hidden: cur.hidden.filter((name) => name !== act.module) } };
    default:
      return { error: "unknown action" };
  }
}

export type StatsApplied = { ok: true; filter: StatsFilter } | { ok: false; status: 400 | 409; error: string };

/** Each round of a pile-up lets exactly one writer through, so N writers at once need N attempts; one person has two or three. */
const CAS_ATTEMPTS = 5;

/**
 * One action on the stored filter. Compare-and-set on the column: devices acting at once all land (a loser re-reads and
 * applies its idempotent action again), and an action that changes nothing writes nothing. A missing AppConfig row is
 * created with this one column, like the other lazy creators (`compare-lanes.ts`, `gemini-cli-logins.ts`).
 */
export async function applyStatsAction(userId: string, act: StatsAction, now: Date = new Date()): Promise<StatsApplied> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const row = await prisma.appConfig.findUnique({ where: { userId }, select: { statsFilter: true } });
    const before = row?.statsFilter ?? null;
    const step = stepStatsFilter(parseStatsFilter(before), act, now);
    if ("error" in step) return { ok: false, status: 400, error: step.error };
    const after = serializeStatsFilter(step.filter);
    if (after === before) return { ok: true, filter: step.filter };
    if (!row) {
      try {
        await prisma.appConfig.create({ data: { userId, statsFilter: after } });
        return { ok: true, filter: step.filter };
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
        continue; // the row appeared meanwhile: read it and apply the action again
      }
    }
    const res = await prisma.appConfig.updateMany({ where: { userId, statsFilter: before }, data: { statsFilter: after } });
    if (res.count === 1) return { ok: true, filter: step.filter };
  }
  return { ok: false, status: 409, error: "the filter kept changing, try again" };
}
