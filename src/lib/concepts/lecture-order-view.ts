/**
 * His order of a module's lectures as the Bibliothek shows it [owner, 2026-11-18] (the server's half:
 * `src/lib/concepts/concept-lecture-order.ts`): a module's uploads in „VL n“ order from the summary, a move by one place,
 * and the rows as a move he has made shows them until the summary is read anew — „VL n“ by the upload's new place, newest
 * first. The unit is the upload: its topic lectures share one „VL n“ and move together. No React, no DOM; client-safe.
 */
import type { ConceptLectureSummary } from "@/lib/concepts/library-views";

type Row = Pick<ConceptLectureSummary, "id" | "uploadId" | "lectureNo" | "createdAt">;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** A module's uploads, VL 1 first: by the summary's „VL n“, then the upload's oldest topic, then its id. */
export function uploadOrder(lectures: readonly Row[]): string[] {
  const first = new Map<string, { no: number; at: string }>();
  for (const l of lectures) {
    const f = first.get(l.uploadId);
    if (!f) first.set(l.uploadId, { no: l.lectureNo, at: l.createdAt });
    else first.set(l.uploadId, { no: Math.min(f.no, l.lectureNo), at: l.createdAt < f.at ? l.createdAt : f.at });
  }
  return [...first].sort(([a, x], [b, y]) => x.no - y.no || cmp(x.at, y.at) || cmp(a, b)).map(([u]) => u);
}

/** The order with `uploadId` one place later (`by` 1: toward the newest, a higher „VL n“) or earlier (-1); the same array
 *  where it cannot move (an end, or not in it). */
export function movedOrder(order: readonly string[], uploadId: string, by: 1 | -1): readonly string[] {
  const i = order.indexOf(uploadId), j = i + by;
  if (i < 0 || j < 0 || j >= order.length) return order;
  const next = [...order];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** A module's rows as his pending order (VL 1 first) shows them: „VL n“ = the upload's place, newest first, an upload's topics
 *  newest first; without an order, or one that is not exactly the rows' uploads, the rows as they are. */
export function rowsInOrder<T extends Row>(lectures: T[], order?: readonly string[]): T[] {
  if (!order) return lectures;
  const place = new Map(order.map((u, i) => [u, i + 1]));
  const uploads = new Set(lectures.map((l) => l.uploadId));
  if (uploads.size !== place.size || [...uploads].some((u) => !place.has(u))) return lectures;
  return lectures.map((l) => ({ ...l, lectureNo: place.get(l.uploadId) as number }))
    .sort((a, b) => b.lectureNo - a.lectureNo || cmp(b.createdAt, a.createdAt) || cmp(a.id, b.id));
}

/** The reorder list's lines: one per upload, newest first — its „VL n“ and its topics' titles (oldest first). */
export function uploadLines(lectures: readonly (Row & Pick<ConceptLectureSummary, "title">)[]): { uploadId: string; no: number; titles: string[] }[] {
  return uploadOrder(lectures).reverse().map((uploadId) => {
    const own = lectures.filter((l) => l.uploadId === uploadId).sort((a, b) => cmp(a.createdAt, b.createdAt) || cmp(a.id, b.id));
    return { uploadId, no: Math.min(...own.map((l) => l.lectureNo)), titles: own.map((l) => l.title.trim()).filter(Boolean) };
  });
}
