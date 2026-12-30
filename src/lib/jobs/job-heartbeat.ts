// The BackgroundJob heartbeat (startJobHeartbeat): keeps a long LLM step's job row fresh
// for the stale-job detector. Suite: test:heartbeat.
import { prisma } from "@/lib/db";

/**
 * The one heartbeat for BackgroundJob rows.
 *
 * A job row is only written at pipeline step boundaries, but a single LLM step
 * (a subscription call paging a long PDF, a blueprint ensemble) legitimately
 * runs 10-30+ minutes. Without a mid-step beat a perfectly healthy run is
 * indistinguishable from a dead worker to anything reading the row — and the
 * stale-job detector in GET /api/quiz/submit acts on exactly that reading.
 *
 * WHY AN EXPLICIT `updatedAt`, not an empty write: `data: {}` does NOT touch
 * the row. Measured on this repo's Prisma 7 + better-sqlite3 adapter with query
 * logging: an empty-data update emits only SELECTs — no UPDATE at all — and
 * `updatedAt` was byte-identical before and after; `data: { updatedAt: new
 * Date() }` emits `UPDATE main.BackgroundJob SET updatedAt = ?` and the
 * timestamp moves. `@updatedAt` accepts an explicit value and does not
 * overwrite it (one assignment in the emitted SQL). Every earlier copy of this
 * helper wrote `data: {}` on the belief that "any update bumps @updatedAt", so
 * the heartbeat had never once beaten — which is why a Shortcut upload whose
 * blueprint step ran past ten minutes was stamped "Job timed out". Pinned by
 * `npm run test:heartbeat`.
 *
 * WHY NOT SOME OTHER COLUMN: `cancelRequested: false` would silently eat the
 * stop button (src/lib/jobs/pipeline-cancel.ts) and `status: "processing"` would
 * clobber a job the caller has deliberately left "pending". A heartbeat must
 * write the heartbeat field and nothing else.
 *
 * SHARED, not copied: four routes had their own copy of the broken idiom. A
 * route module may only export request handlers and segment config, so the
 * shared version has to live here in @/lib — importing from @/lib is fine.
 */

/**
 * Beat interval. GET /api/quiz/submit calls a job with no beat for ten minutes
 * dead, and that rule is written against THIS interval — three beats of margin.
 */
export const HEARTBEAT_MS = 3 * 60 * 1000;

/**
 * One beat. Best effort: a job row that cannot be written must never fail the
 * run it is only reporting on.
 */
export async function beatJob(jobId: string): Promise<void> {
  await prisma.backgroundJob
    .update({ where: { id: jobId }, data: { updatedAt: new Date() } })
    .catch(() => {});
}

/** Keep a job's `updatedAt` fresh while a long-running worker owns it. */
export function startJobHeartbeat(jobId: string): () => void {
  const timer = setInterval(() => { void beatJob(jobId); }, HEARTBEAT_MS);
  return () => clearInterval(timer);
}
