// The dashboard's 30-day pass rate (fetchPassRate30) for the right-rail card, read server-side by src/app/page.tsx.
// v1's review list (fetchReviewList, also behind /api/reviews) left with v1 on 2026-11-29 (docs/decisions.md).
import { prisma } from "@/lib/db";
import { readStatsFilterSafely, statsLogWhere } from "@/lib/reviews/stats-filter";

/** 30-day pass/total counts for the dashboard's right-rail card — computed
 *  server-side so the card paints with the first render instead of popping in
 *  after a client /api/stats round-trip. Tenant-scoped, narrowed to the last
 *  30 days — and to what the Statistik filter (reset point, hidden modules;
 *  `stats-filter.ts`) lets count, so the card and the Stats tab show one set.
 *
 *  `since` (optional): the exact window start. Without it (SSR, where the viewer's
 *  timezone is unknown) a rolling now−30d window. */
export async function fetchPassRate30(userId: string, since?: Date): Promise<{ passed: number; total: number }> {
  let cutoff = since;
  if (!cutoff || isNaN(cutoff.getTime())) {
    cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
  }
  const where = statsLogWhere(userId, await readStatsFilterSafely(userId), cutoff);
  const [total, passed] = await Promise.all([
    prisma.reviewLog.count({ where }),
    prisma.reviewLog.count({ where: { ...where, passed: true } }),
  ]);
  return { passed, total };
}
