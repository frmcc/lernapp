/**
 * His order of a module's lectures [owner, 2026-11-18] („Vorlesung 4 vor 3 hochgeladen — einfach tauschen“): the Bibliothek
 * lists a module's uploads newest first and every „VL n“ counts them by upload time; a move puts an upload in another
 * place. The place is a time: `ConceptLecture.orderAt` (null = its `createdAt`), which every „VL n“ rule and the summary's
 * order read through `orderTimeOf` (`concept-team-view.ts › lectureNumberOf`, `concept-library-queries.ts ›
 * fetchLibrarySummary`, `concept-item-views.ts › lectureInfo`, `concept-plan-load.ts › loadPlanData`) or `uploadsInOrder`
 * (the seminar's and Kontrollfragen's inputs: `concept-attach-module.ts › seminarLectures`, `concept-attach-store.ts ›
 * attachComposeInput`, whose later uploads are the later ones in his order). `createdAt` never moves: it stays the
 * lecture's study day for the dials, the mocks and the planner.
 *
 * `setLectureOrder` takes his whole order of one module's uploads (VL 1 first) and deals the module's own upload times —
 * each upload's earliest `createdAt`, sorted — out in that order (`orderAtOf`); an upload on its own time writes null, so
 * the upload order back writes every row back to null. Every write is computed from the untouched creation times: a write
 * cut halfway is healed by the next. One updateMany per upload whose time changes, scoped by user and module, no
 * $transaction (root rule 5); no date column, no memory row, no model call.
 */
import { prisma } from "@/lib/db";

/** A lecture's time in its module's order: his move's (`orderAt`), else its creation. */
export const orderTimeOf = (l: { orderAt: Date | null; createdAt: Date }): number => (l.orderAt ?? l.createdAt).getTime();

/** POST /api/concepts/library/order's body: every upload of one module, VL 1 first. */
export interface LectureOrderRequest {
  semester: number;
  subjectMain: string;
  uploadIds: string[];
}
/** The most uploads one module's order may name, and the longest subject and id. */
export const LECTURE_ORDER_LIMITS = { uploads: 400, subject: 200, id: 100 } as const;

/** {semester: integer 0–999, subjectMain: 1–200 characters, uploadIds: 1–400 distinct strings of 1–100 characters}, else null. */
export function parseLectureOrderRequest(body: unknown): LectureOrderRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const { semester, subjectMain, uploadIds } = body as Record<string, unknown>;
  if (typeof semester !== "number" || !Number.isInteger(semester) || semester < 0 || semester > 999) return null;
  if (typeof subjectMain !== "string" || !subjectMain.length || subjectMain.length > LECTURE_ORDER_LIMITS.subject) return null;
  if (!Array.isArray(uploadIds) || !uploadIds.length || uploadIds.length > LECTURE_ORDER_LIMITS.uploads) return null;
  if (!uploadIds.every((u) => typeof u === "string" && u.length > 0 && u.length <= LECTURE_ORDER_LIMITS.id)) return null;
  if (new Set(uploadIds).size !== uploadIds.length) return null;
  return { semester, subjectMain, uploadIds: uploadIds as string[] };
}

type Row = { id: string; uploadId: string; createdAt: Date; orderAt: Date | null };
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** Each upload's earliest time: by `pick` (his order's, or the creation's). */
function firstTimes(rows: readonly Row[], pick: (r: Row) => number): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.uploadId, Math.min(out.get(r.uploadId) ?? Infinity, pick(r)));
  return out;
}

/** One module's uploads in his order now, VL 1 first: by their earliest time in it (`orderTimeOf`), a tie as the rows stand
 *  oldest first (createdAt, then id) — the upload order the rules read before, where he moved nothing. */
export function uploadsInOrder(rows: readonly Row[]): string[] {
  const first = firstTimes(rows, orderTimeOf);
  const sorted = [...rows].sort((a, b) => (first.get(a.uploadId) as number) - (first.get(b.uploadId) as number)
    || a.createdAt.getTime() - b.createdAt.getTime() || cmp(a.id, b.id));
  return [...new Set(sorted.map((r) => r.uploadId))];
}

/** His order (VL 1 first) → each upload's `orderAt`: the module's own creation times, sorted, dealt out in that order; null
 *  where an upload lands on its own. An order that names other uploads than the rows' throws. */
export function orderAtOf(rows: readonly Row[], order: readonly string[]): Map<string, Date | null> {
  const own = firstTimes(rows, (r) => r.createdAt.getTime());
  if (own.size !== order.length || order.some((u) => !own.has(u))) throw new Error("the order names other uploads than the module's");
  const slots = [...own.values()].sort((a, b) => a - b);
  return new Map(order.map((u, i) => [u, slots[i] === own.get(u) ? null : new Date(slots[i])]));
}

/** POST /api/concepts/library/order: his order of one module's uploads. 409 "stale" unless it names exactly the module's
 *  uploads now (one came or went meanwhile: the client reads the library anew). `changed` = the uploads written. */
export async function setLectureOrder(userId: string, req: LectureOrderRequest): Promise<{ ok: true; changed: number } | { ok: false; status: 409; error: "stale" }> {
  const where = { userId, semester: req.semester, subjectMain: req.subjectMain };
  const rows = await prisma.conceptLecture.findMany({ where, select: { id: true, uploadId: true, createdAt: true, orderAt: true } });
  const have = new Set(rows.map((r) => r.uploadId));
  if (have.size !== req.uploadIds.length || req.uploadIds.some((u) => !have.has(u))) return { ok: false, status: 409, error: "stale" };
  let changed = 0;
  for (const [uploadId, orderAt] of orderAtOf(rows, req.uploadIds)) {
    const want = orderAt?.getTime() ?? null;
    if (rows.every((r) => r.uploadId !== uploadId || (r.orderAt?.getTime() ?? null) === want)) continue;
    await prisma.conceptLecture.updateMany({ where: { ...where, uploadId }, data: { orderAt } });
    changed++;
  }
  return { ok: true, changed };
}
