/**
 * Konzept-Lernen self-healing on every deck read (docs/concepts.md §6 "Stale claims", design
 * §3.8 "repair", §4.3 "Stale batches"): claims of dead runs go back to open, runs killed
 * outright (Cloud Run's 60-minute cap, OOM) get their batch and job rows finished, and cycles
 * that are fully graded but undecided get their outcome.
 *
 * Liveness is the run's BackgroundJob heartbeat (`src/lib/concepts/concept-slots.ts ›
 * jobIsLive`), never a claim's age, so a live run — even a 61-minute subscriptionOnly retry —
 * is never released, and reconcile never touches a live run's cycles. Refund rule (§6): a
 * stale grading batch is refunded its persisted `spent` only when its CAS to error wins and
 * no grade of it persisted; never on a stop, never after commit A. Per-row writes, scoped by
 * userId, no `$transaction`.
 */
import { prisma } from "@/lib/db";
import { refundCredits } from "@/lib/billing/metering";
import { applyCycleOutcome } from "@/lib/concepts/concept-grades";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { planningFor, type Planning } from "@/lib/concepts/concept-schedule";
import { STALE_JOB_MS, currentCycleRows, cycleComplete, jobIsLive, liveJobIds, slotStates } from "@/lib/concepts/concept-slots";

/** TokenUsageLog action of a grading refund (docs/concepts.md §6). */
export const GRADE_REFUND_ACTION = "concept_grade_refund";

/**
 * Every "grading" question of the user whose claiming job is not live (not pending/processing,
 * or no heartbeat for 3 × HEARTBEAT_MS + 60 s) goes back to open, unclaimed. Returns the count.
 */
export async function releaseStaleClaims(userId: string, now: Date = new Date()): Promise<number> {
  const claims = await prisma.conceptQuestion.findMany({ where: { userId, status: "grading" }, select: { claimJobId: true } });
  if (!claims.length) return 0;
  const ids = [...new Set(claims.map((c) => c.claimJobId).filter((x): x is string => !!x))];
  const live = await liveJobIds(ids, now);
  const dead = ids.filter((id) => !live.has(id));
  if (!dead.length && claims.every((c) => c.claimJobId)) return 0;
  const res = await prisma.conceptQuestion.updateMany({
    where: { userId, status: "grading", OR: [{ claimJobId: null }, { claimJobId: { in: dead } }] },
    data: { status: "open", claimJobId: null, claimedAt: null, batchId: null },
  });
  return res.count;
}

/** Question-debt slots still lacking for the concepts a batch touched (ConceptBatch.missing). */
async function missingSlots(userId: string, outcomesJson: string): Promise<number> {
  let ids: string[] = [];
  try {
    const raw = JSON.parse(outcomesJson) as { conceptId?: unknown }[];
    ids = Array.isArray(raw) ? raw.map((o) => String(o?.conceptId ?? "")).filter(Boolean) : [];
  } catch { /* none */ }
  if (!ids.length) return 0;
  const concepts = await prisma.concept.findMany({ where: { userId, id: { in: ids }, tracked: true }, select: { id: true, cycle: true, cycleSize: true } });
  const rows = await currentCycleRows(userId, concepts);
  return concepts.reduce((n, c) => n + slotStates(c.cycleSize, rows.get(c.id) ?? []).filter((s) => s.debt).length, 0);
}

export interface SweepResult {
  /** grading batches finished as error (killed runs) or cancelled/error (runs that ended). */
  errored: number;
  /** of those, refunded (killed before any grade persisted). */
  refunded: number;
  /** graded batches finished as done. */
  finished: number;
}

/**
 * The stale-batch sweep. Batches whose job is live are left alone. For the others:
 * - grading, job killed (still pending/processing with a stale heartbeat, or no job row
 *   STALE_JOB_MS after the batch was created) →
 *   error by CAS; when that CAS wins and no question of the batch was graded or voided, the
 *   persisted `spent` is refunded; the job row becomes error;
 * - grading, job ended (done/error/cancelled: the run did its own bookkeeping) → the batch
 *   follows the job (cancelled, else error), never a refund;
 * - graded (commit A done) → done with `missing` = the touched concepts' debt slots; a killed
 *   job becomes done too (after commit A a run always ends with done, docs/concepts.md §6).
 */
export async function sweepStaleBatches(userId: string, now: Date = new Date()): Promise<SweepResult> {
  const out: SweepResult = { errored: 0, refunded: 0, finished: 0 };
  const batches = await prisma.conceptBatch.findMany({
    where: { userId, status: { in: ["grading", "graded"] } },
    select: { id: true, status: true, spent: true, outcomes: true, createdAt: true },
  });
  if (!batches.length) return out;
  const jobs = new Map((await prisma.backgroundJob.findMany({
    where: { id: { in: batches.map((b) => b.id) } },
    select: { id: true, status: true, updatedAt: true },
  })).map((j) => [j.id, j]));
  for (const b of batches) {
    const job = jobs.get(b.id);
    if (jobIsLive(job, now)) continue;
    // the run creates its batch just before its job row: a young batch without one is starting
    if (!job && now.getTime() - b.createdAt.getTime() <= STALE_JOB_MS) continue;
    const killed = !job || job.status === "pending" || job.status === "processing";
    if (b.status === "grading") {
      const persisted = await prisma.conceptQuestion.count({ where: { userId, batchId: b.id, status: { in: ["graded", "void"] } } });
      const status = killed ? "error" : job?.status === "cancelled" ? "cancelled" : "error";
      const cas = await prisma.conceptBatch.updateMany({
        where: { id: b.id, userId, status: "grading" },
        data: { status, gradedCount: persisted, completedAt: now },
      });
      if (!cas.count) continue;
      out.errored++;
      if (killed && persisted === 0 && b.spent > 0) {
        await refundCredits(userId, GRADE_REFUND_ACTION, b.spent);
        out.refunded++;
      }
      if (killed && job) {
        await prisma.backgroundJob.updateMany({
          where: { id: b.id, userId, status: { in: ["pending", "processing"] } },
          data: { status: "error", error: "Grading timed out (no heartbeat for 10 minutes).", completedAt: now },
        });
      }
      continue;
    }
    const missing = await missingSlots(userId, b.outcomes);
    const cas = await prisma.conceptBatch.updateMany({ where: { id: b.id, userId, status: "graded" }, data: { status: "done", missing, completedAt: now } });
    if (!cas.count) continue;
    out.finished++;
    if (killed && job) {
      await prisma.backgroundJob.updateMany({ where: { id: b.id, userId, status: { in: ["pending", "processing"] } }, data: { status: "done", completedAt: now } });
    }
  }
  return out;
}

/**
 * Repair on every deck read (design §3.8): each tracked concept whose current cycle is fully
 * graded but undecided gets `applyCycleOutcome`, unless one of that cycle's graded questions
 * still carries the claim of a live run (its commit A is in progress). The cycle is decided
 * as of its last grade (the latest gradedAt of its slots, never after `now`), so the ladder
 * counts from the day the student answered, lastGradedAt is that instant and exam pulls are
 * consumed on that day; a ladder date that is already past is simply overdue. Returns the
 * number of cycles this call decided.
 */
export async function reconcileStuckCycles(userId: string, now: Date = new Date()): Promise<number> {
  const concepts = await prisma.concept.findMany({ where: { userId, tracked: true }, select: { id: true, cycle: true, cycleSize: true } });
  if (!concepts.length) return 0;
  const rows = await currentCycleRows(userId, concepts);
  const stuck = concepts.flatMap((c) => {
    const states = slotStates(c.cycleSize, rows.get(c.id) ?? []);
    if (!cycleComplete(states)) return [];
    const last = Math.max(0, ...states.map((s) => s.latest?.gradedAt?.getTime() ?? 0));
    return [{ c, claims: states.map((s) => s.latest?.claimJobId ?? null), decidedAt: last ? new Date(Math.min(last, now.getTime())) : now }];
  });
  if (!stuck.length) return 0;
  const live = await liveJobIds(stuck.flatMap((s) => s.claims), now);
  // one planning per decision day: its loads stay current across the cycles decided on it
  const plannings = new Map<number, Planning>();
  let applied = 0;
  for (const { c, claims, decidedAt } of stuck) {
    if (claims.some((id) => id && live.has(id))) continue;
    const day = studyDayNumber(decidedAt);
    let planning = plannings.get(day);
    if (!planning) plannings.set(day, (planning = planningFor(userId, decidedAt)));
    const r = await applyCycleOutcome(userId, c.id, c.cycle, decidedAt, { planning });
    if (r.status === "applied") applied++;
  }
  return applied;
}
