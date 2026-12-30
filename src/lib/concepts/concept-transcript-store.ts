/**
 * [P9d, live-run Must 1] The transcript writes below the knowledge store (docs/concepts-team.md):
 * a source's `stats` JSON read-modify-written with its stored text as the compare-and-set
 * (`patchSourceStats`: `concept-knowledge-store.ts › saveTranscripts` notes the transcribed and the
 * rejected pages through it) and the transcripts of the pages the Reader skipped settled at the join
 * (`dropSkippedTranscripts`). The transcriber runs beside the Reader, so its plan cannot know the
 * skips: the join (`concept-knowledge-store.ts › createTeamLectures`) settles what the transcriber
 * wrote before it, and every transcriber reduce after it (`team-transcribe-reducer.ts`) settles again
 * with the upload's stored skips (`concept-knowledge-store.ts › uploadSkips`), so whichever lands
 * last leaves every skipped page settled.
 *
 * [P9e, third-run Must 5] Settled is no longer always dropped: a picture-body page whose transcript
 * says something (`concept-transcribe.ts › keepsSkippedTranscript`) keeps it, and its skip is lifted
 * from the upload's K1 records (`liftSkips`), so it reaches the coverage and the gap plan as an
 * ordinary page — no reader of the skips special-cases it. Its source's stats name it
 * (`skipKeptPages`).
 *
 * Row by row, every query scoped to the user, never inside `$transaction` (root rule 5); nothing
 * here writes a date or a ladder column. Split from the knowledge store along its size cap; it
 * imports nothing of it, so the store may call it.
 */
import { prisma } from "@/lib/db";
import { ownText } from "@/lib/concepts/concept-anchor";
import { keepsSkippedTranscript } from "@/lib/concepts/concept-transcribe";

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

/** The real file pages of a stats list (1-based integers); anything else reads as none. */
export const pagesIn = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n >= 1) : []);

/** Read-modify-write of a source's `stats` JSON, the stored text as the compare-and-set (≤ 3 tries).
 *  False when the source is gone or the compare kept losing. */
export async function patchSourceStats(userId: string, sourceId: string, patch: (stats: Record<string, unknown>) => Record<string, unknown>): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.conceptSource.findFirst({ where: { id: sourceId, userId }, select: { stats: true } });
    if (!row) return false;
    const res = await prisma.conceptSource.updateMany({ where: { id: sourceId, userId, stats: row.stats }, data: { stats: JSON.stringify(patch(json(row.stats, {}))) } });
    if (res.count) return true;
  }
  return false;
}

/** A page of an upload's source. */
export interface SourcePageRef { sourceId: string; page: number }

/** [P11 review r2 SEC-01] The reason of a K1 skip on a page of a topic lecture he deleted (`concept-backfill-store.ts ›
 *  commitBackfillUnits`): never lifted (`liftSkips`), never content (`concept-upload-store.ts › computeAndStoreCoverage`). */
export const LOST_TOPIC_SKIP = "lost_topic";

/**
 * [P9e] The `pages` taken out of the upload's skips: every lecture's K1 record (a team upload's, [P11] or an
 * imported ladder upload's: `coverage.k1.skips`) read-modify-written with its `updatedAt` as the compare-and-set (≤ 3
 * tries), as `concept-knowledge-store.ts › patchCoverage` writes it — so the coverage numbers and
 * the K1 record never erase each other; a deleted topic's skip (`LOST_TOPIC_SKIP`) stays. Idempotent.
 */
async function liftSkips(userId: string, uploadId: string, pages: readonly SourcePageRef[]): Promise<void> {
  if (!pages.length) return;
  const lift = new Set(pages.map((p) => `${p.sourceId}|${p.page}`));
  const lectures = await prisma.conceptLecture.findMany({ where: { userId, uploadId }, select: { id: true } });
  for (const l of lectures) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const row = await prisma.conceptLecture.findFirst({ where: { id: l.id, userId }, select: { coverage: true, updatedAt: true } });
      if (!row) break;
      const cov = json<Record<string, unknown>>(row.coverage, {});
      const k1 = (cov.k1 && typeof cov.k1 === "object" ? cov.k1 : {}) as { skips?: unknown };
      const skips = Array.isArray(k1.skips) ? (k1.skips as SourcePageRef[]) : [];
      const kept = skips.filter((s) => (s as { reason?: unknown } | null)?.reason === LOST_TOPIC_SKIP || !lift.has(`${s?.sourceId}|${s?.page}`));
      if (kept.length === skips.length) break;
      const res = await prisma.conceptLecture.updateMany({
        where: { id: l.id, userId, updatedAt: row.updatedAt }, data: { coverage: JSON.stringify({ ...cov, k1: { ...k1, skips: kept } }) },
      });
      if (res.count) break;
    }
  }
}

/**
 * The transcripts of the upload's `skips` settled. [P9e, Must 5] A picture-body page (its source's
 * `pictureBodyPages`) whose transcript says something (`concept-transcribe.ts ›
 * keepsSkippedTranscript`) keeps it: its skip is lifted (`liftSkips`) and its source's stats note it
 * in `skipKeptPages`. Any other skipped page whose text or table rows hold a transcript goes back to
 * its own text and rows (`concept-anchor.ts › ownText`, compare-and-set on both) and leaves its
 * source's `transcribedPages`. Idempotent; returns the pages it dropped and the pages it kept.
 */
export async function dropSkippedTranscripts(
  userId: string, uploadId: string, skips: readonly SourcePageRef[],
): Promise<{ dropped: SourcePageRef[]; kept: SourcePageRef[] }> {
  const out = { dropped: [] as SourcePageRef[], kept: [] as SourcePageRef[] };
  if (!skips.length) return out;
  const sources = await prisma.conceptSource.findMany({ where: { userId, uploadId }, select: { id: true, stats: true } });
  for (const s of sources) {
    const gone = new Set(skips.filter((k) => k.sourceId === s.id).map((k) => k.page));
    if (!gone.size) continue;
    const pictureBody = new Set(pagesIn(json<Record<string, unknown>>(s.stats, {}).pictureBodyPages));
    const rows = await prisma.conceptSourcePage.findMany({ where: { userId, sourceId: s.id, page: { in: [...gone] } }, select: { page: true, text: true, tableText: true } });
    const dropped = new Set<number>(), kept: number[] = [];
    for (const r of rows) {
      const own = ownText(r.text), ownRows = ownText(r.tableText);
      if (own === r.text && ownRows === r.tableText) continue;
      if (pictureBody.has(r.page) && keepsSkippedTranscript(r.text)) { kept.push(r.page); continue; }
      const res = await prisma.conceptSourcePage.updateMany({
        where: { userId, sourceId: s.id, page: r.page, text: r.text, tableText: r.tableText }, data: { text: own, tableText: ownRows },
      });
      if (res.count) dropped.add(r.page);
    }
    out.dropped.push(...[...dropped].sort((a, b) => a - b).map((page) => ({ sourceId: s.id, page })));
    out.kept.push(...kept.sort((a, b) => a - b).map((page) => ({ sourceId: s.id, page })));
    const stats = json<Record<string, unknown>>(s.stats, {});
    const untranscribed = pagesIn(stats.transcribedPages).some((p) => gone.has(p) && !kept.includes(p));
    if (untranscribed || kept.some((p) => !pagesIn(stats.skipKeptPages).includes(p))) {
      await patchSourceStats(userId, s.id, (st) => ({
        ...st,
        transcribedPages: pagesIn(st.transcribedPages).filter((p) => !gone.has(p) || kept.includes(p)),
        ...(kept.length || pagesIn(st.skipKeptPages).length ? { skipKeptPages: [...new Set([...pagesIn(st.skipKeptPages), ...kept])].sort((a, b) => a - b) } : {}),
      }));
    }
  }
  await liftSkips(userId, uploadId, out.kept);
  return out;
}
