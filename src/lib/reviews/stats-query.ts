// The Statistik tab's tenant-scoped payload (fetchStatsPayload), shared by GET and POST /api/stats.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { StatsModuleCount, StatsPayload } from "@/lib/reviews/stats-contract";
import { isModuleName, readStatsFilter, statsLogWhere } from "@/lib/reviews/stats-filter";

/** The manage list shows at most this many modules (a student has a few dozen). */
const MODULES_MAX = 200;

/** Reviews per module name under a `where` — one grouped query. */
async function reviewsByModule(where: Prisma.ReviewLogWhereInput): Promise<Map<string, number>> {
  const rows = await prisma.reviewLog.groupBy({ by: ["subjectMain"], where, _count: { _all: true } });
  return new Map(rows.map((r) => [r.subjectMain, r._count._all]));
}

/**
 * Slim, tenant-scoped payload for the Statistik tab, already FILTERED (`stats-filter.ts`): raw review logs of the last
 * 365 days that count, the all-time totals that count, every module that still counts, and the filter itself with the
 * reviews each hidden module would add back. Streak, heatmap, pass rates and per-module aggregation happen CLIENT-side,
 * because "day" boundaries must use the user's local timezone — the server (its container, like Cloud Run before it) runs in UTC and would shift days
 * around local midnight. The due forecast and the level mix need no data from here: the dashboard already has every
 * nextReviewDate in memory.
 */
export async function fetchStatsPayload(userId: string, now: Date = new Date()): Promise<StatsPayload> {
  const filter = await readStatsFilter(userId);
  const since = new Date(now);
  since.setDate(since.getDate() - 365);
  const counted = statsLogWhere(userId, filter);

  const [logs, total, passed, countedModules, hiddenModules] = await Promise.all([
    prisma.reviewLog.findMany({
      where: statsLogWhere(userId, filter, since),
      orderBy: { completedAt: "asc" },
      select: {
        completedAt: true,
        passed: true,
        level: true,
        subjectMain: true,
        // For the client-side semester filter: logs are attributed to a
        // semester via itemId → item lookup, falling back to subject match.
        subjectSub: true,
        itemId: true,
      },
    }),
    prisma.reviewLog.count({ where: counted }),
    prisma.reviewLog.count({ where: { ...counted, passed: true } }),
    reviewsByModule(counted),
    // What showing a hidden module again would add back: its reviews since the reset point.
    filter.hidden.length
      ? reviewsByModule({ userId, subjectMain: { in: filter.hidden }, ...(filter.since ? { completedAt: { gte: filter.since } } : {}) })
      : Promise.resolve(new Map<string, number>()),
  ]);

  // A name the filter could never hide (blank, or past the bound) is not offered, so the card has no button that always fails.
  const modules: StatsModuleCount[] = [...countedModules]
    .filter(([name]) => isModuleName(name))
    .map(([name, reviews]) => ({ name, reviews }))
    .sort((a, b) => b.reviews - a.reviews || a.name.localeCompare(b.name))
    .slice(0, MODULES_MAX);

  return {
    logs: logs.map((log) => ({ ...log, completedAt: log.completedAt.toISOString() })),
    totals: { total, passed },
    modules,
    filter: {
      since: filter.since ? filter.since.toISOString() : null,
      hidden: filter.hidden.map((name) => ({ name, reviews: hiddenModules.get(name) ?? 0 })),
    },
  };
}
