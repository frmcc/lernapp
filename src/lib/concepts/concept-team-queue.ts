/**
 * The durable queue of the Konzept-Lernen team engine (docs/concepts-team.md): ConceptTask rows
 * and every state change of one — enqueue, readiness recount, claim (and the grader_micro
 * coalesced claim), the call cap, saved replies, finish, park, requeue, cancel, the reduce
 * retries, stale recovery after a dead slice, and what a grade task that ends without grading
 * leaves behind (its answer `ungraded`, its credits back). Stop and resume of a run live in
 * concept-team-runs.ts (`cancelRunTasks`, `resumeRun`), which settles the run.
 *
 * Every change is a compare-and-set `updateMany` whose `count` says who won, so two lanes, two
 * instances or a late slice never both move a task; nothing wraps a loop in `$transaction`
 * (root rule 5). Library code only enqueues; the drainer claims and runs (src/lib/team), routes
 * kick. Readiness is RECOUNTED, never decremented (D44): `refreshReadiness` reads the run's tasks
 * once and writes only the rows whose count changed.
 */
// SECTIONS (grep "^// §"):
//   §1 Rows · §2 Answers and credits of ended grade tasks · §3 Enqueue and readiness · §4 Claim
//   §5 Replies and endings · §6 Reduce retries and stale recovery
import type { Prisma } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { refundCredits } from "@/lib/billing/metering";
import { GRADE_REFUND_ACTION } from "@/lib/concepts/concept-sweeps";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { ROLE_STATIC, readyWhere, siblingWhere, type ModelTier, type ParkReason, type TaskRole, type TaskStatus, type TeamRole } from "@/lib/concepts/concept-team-contract";
import type { NewTask, TaskRecord } from "@/lib/concepts/concept-team-types";
import { RUN_CLASS, depGroup, enqueueOrder } from "@/lib/concepts/concept-team-dag";
import { pagesBeingRead, pagesBlocked, transcriptScopeOf } from "@/lib/concepts/concept-transcript-deps";
import { REDUCE_MAX_TRIES, TEAM_TASK_ERRORS, isCodeRole, laneLoginId, parkUntil } from "@/lib/concepts/concept-team-policy";

type TeamPolicy = ConceptPolicy["team"];

const WAITING: TaskStatus[] = ["queued", "parked"];
const ACTIVE: TaskStatus[] = ["running", "reducing"];
const OPEN: TaskStatus[] = [...WAITING, ...ACTIVE];
const TERMINAL = new Set<string>(["done", "failed", "cancelled", "skipped"]);
/** The roles whose task IS an answer's grade: when it ends without grading, the answer is
 *  `ungraded` (O4: never counts, one tap re-queues it). */
const GRADE_ROLES = new Set<string>(["grader_micro", "grader_deep"]);
/** The roles that give back what their calls cost when they end without grading (book §4.5). */
const REFUNDING_ROLES = new Set<string>(["grader_micro", "grader_deep", "grader_audit", "appeal"]);
/** A raw reply is kept up to this many characters. */
export const TASK_OUTPUT_MAX_CHARS = 200_000;

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

// §1 Rows

const TASK_SELECT = {
  id: true, runId: true, userId: true, key: true, role: true, tier: true, groupKey: true, priorityClass: true, priority: true,
  status: true, deps: true, attempts: true, maxAttempts: true, calls: true, parkCount: true, input: true, output: true,
  parsed: true, reducedAt: true, laneId: true, avoidLoginId: true, servedModel: true, notBefore: true, leadTaskId: true,
  createdAt: true, updatedAt: true, error: true,
} as const;
type TaskRow = Prisma.ConceptTaskGetPayload<{ select: typeof TASK_SELECT }>;

/** A ready task as the lanes see it: `readySince` = when it last became claimable (its last
 *  write or its notBefore, whichever is later) — the wait of the sitting rule's exception (b). */
export interface ReadyTask extends TaskRecord { createdAt: Date; readySince: Date }

function toRecord(row: TaskRow): ReadyTask {
  return {
    id: row.id, runId: row.runId, userId: row.userId, key: row.key, role: row.role as TaskRole, tier: row.tier as ModelTier | null,
    groupKey: row.groupKey, priorityClass: row.priorityClass, priority: row.priority, status: row.status as TaskStatus,
    deps: parseJson<string[]>(row.deps, []), attempts: row.attempts, maxAttempts: row.maxAttempts, calls: row.calls,
    parkCount: row.parkCount, input: parseJson<Record<string, unknown>>(row.input, {}), output: row.output,
    parsed: parseJson<unknown>(row.parsed, null), reducedAt: row.reducedAt, laneId: row.laneId, avoidLoginId: row.avoidLoginId,
    servedModel: row.servedModel, notBefore: row.notBefore, leadTaskId: row.leadTaskId, createdAt: row.createdAt, error: row.error,
    readySince: row.notBefore && row.notBefore > row.updatedAt ? row.notBefore : row.updatedAt,
  };
}

export async function readTask(taskId: string): Promise<ReadyTask | null> {
  const row = await prisma.conceptTask.findUnique({ where: { id: taskId }, select: TASK_SELECT });
  return row ? toRecord(row) : null;
}

// §2 Answers and credits of ended grade tasks

/** The answers a grade task stands for: `input.attemptId`, plus a chain's steps. */
export function attemptIdsOf(rows: readonly { role: string; input: string }[]): string[] {
  const ids = new Set<string>();
  for (const r of rows) {
    if (!GRADE_ROLES.has(r.role)) continue;
    const input = parseJson<{ attemptId?: unknown; chain?: unknown }>(r.input, {});
    if (typeof input.attemptId === "string") ids.add(input.attemptId);
    if (Array.isArray(input.chain)) for (const id of input.chain) if (typeof id === "string") ids.add(id);
  }
  return [...ids];
}
/** A grade task ended without grading: its pending answers become `ungraded`. */
export async function ungradeAttempts(rows: readonly { role: string; input: string }[]): Promise<number> {
  const ids = attemptIdsOf(rows);
  if (!ids.length) return 0;
  const res = await prisma.conceptAttempt.updateMany({ where: { id: { in: ids }, status: "pending" }, data: { status: "ungraded" } });
  return res.count;
}

/**
 * Grader tasks that ended failed, cancelled or skipped give back what their calls cost (the
 * ladder's GRADE_REFUND_ACTION): once — the row's credits are zeroed by compare-and-set before
 * the refund. Every ending path calls it (finishTask, the recount's skips, cancelWaitingTasks),
 * so a stop or a dead slice refunds like a failed call. Uploads, nights and weeks never refund.
 */
export async function refundTaskCredits(rows: readonly { id: string; role: string }[]): Promise<number> {
  const ids = rows.filter((r) => REFUNDING_ROLES.has(r.role)).map((r) => r.id);
  if (!ids.length) return 0;
  const owed = await prisma.conceptTask.findMany({
    where: { id: { in: ids }, credits: { gt: 0 }, status: { in: ["failed", "cancelled", "skipped"] } }, select: { id: true, userId: true, credits: true },
  });
  let refunded = 0;
  for (const r of owed) {
    const took = await prisma.conceptTask.updateMany({ where: { id: r.id, credits: r.credits }, data: { credits: 0 } });
    if (took.count !== 1) continue;
    await refundCredits(r.userId, GRADE_REFUND_ACTION, r.credits);
    refunded += r.credits;
  }
  return refunded;
}

/** Cancel these tasks where they still wait (queued/parked; a task claimed meanwhile runs on).
 *  The cancelled grade tasks leave their answers `ungraded` and refund what they spent. */
export async function cancelWaitingTasks(ids: readonly string[], now: Date): Promise<{ cancelled: number; ungraded: number }> {
  if (!ids.length) return { cancelled: 0, ungraded: 0 };
  const res = await prisma.conceptTask.updateMany({
    where: { id: { in: [...ids] }, status: { in: WAITING } }, data: { status: "cancelled", finishedAt: now, leaseUntil: null },
  });
  if (!res.count) return { cancelled: 0, ungraded: 0 };
  const gone = await prisma.conceptTask.findMany({ where: { id: { in: [...ids] }, status: "cancelled" }, select: { id: true, role: true, input: true } });
  const ungraded = await ungradeAttempts(gone);
  await refundTaskCredits(gone);
  return { cancelled: res.count, ungraded };
}

// §3 Enqueue and readiness

export interface EnqueueResult { created: string[]; existing: string[] }

/**
 * Enqueue tasks into a run, row by row: an existing key (`src/lib/db.ts › isUniqueViolation`: P2002, or Turso's raw
 * constraint error) is "already there", so a reducer
 * that runs twice enqueues nothing new (D43). A new row starts with `depsPending` = its dep count
 * (never claimable before the recount that follows). Into a stopped or failed run the tasks land
 * `cancelled` (resume revives them) — a grade task among them leaves its answer `ungraded`, as a
 * stop does; a stop that lands while the rows are being created cancels the ones created so far
 * (the run is read again after the loop); a finished run reopens (`queued`) for its new tasks.
 * A Nachbauen run's tasks land in class ≥ `RUN_CLASS.import` (D59).
 */
export async function enqueueTasks(run: { id: string; userId: string }, tasks: readonly NewTask[], now: Date = new Date()): Promise<EnqueueResult> {
  const result: EnqueueResult = { created: [], existing: [] };
  const unique = tasks.filter((t, i) => tasks.findIndex((u) => u.key === t.key) === i);
  if (!unique.length) return result;
  const row = await prisma.conceptRun.findUnique({ where: { id: run.id }, select: { status: true, kind: true } });
  if (!row) throw new Error(`enqueueTasks: run ${run.id} does not exist`);
  const closed = row.status === "cancelled" || row.status === "failed";
  const floor = row.kind === "import" ? RUN_CLASS.import : 0;
  const landedCancelled: { role: string; input: string }[] = [];
  for (const t of enqueueOrder(unique)) {
    const deps = t.deps ?? [];
    const input = JSON.stringify(t.input ?? {});
    try {
      await prisma.conceptTask.create({
        data: {
          runId: run.id, userId: run.userId, key: t.key, role: t.role, tier: t.tier ?? null, groupKey: t.groupKey ?? null,
          priorityClass: Math.max(t.priorityClass, floor), priority: t.priority ?? 0, deps: JSON.stringify(deps), depsPending: deps.length,
          onDepFail: t.onDepFail ?? "skip", input, notBefore: t.notBefore ?? null,
          maxAttempts: t.maxAttempts ?? (isCodeRole(t.role) ? 3 : ROLE_STATIC[t.role as TeamRole].maxAttempts),
          ...(closed ? { status: "cancelled", finishedAt: now } : {}),
        },
      });
      result.created.push(t.key);
      if (closed) landedCancelled.push({ role: t.role, input });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      result.existing.push(t.key);
    }
  }
  if (landedCancelled.length) await ungradeAttempts(landedCancelled);
  if (result.created.length && !closed) {
    // A stop between the first read and the last create saw only some of these rows: nothing
    // claims by run status, so the rest would run despite it.
    const after = await prisma.conceptRun.findUnique({ where: { id: run.id }, select: { status: true } });
    if (after?.status === "cancelled" || after?.status === "failed") {
      const late = await prisma.conceptTask.findMany({ where: { runId: run.id, key: { in: result.created }, status: { in: WAITING } }, select: { id: true } });
      await cancelWaitingTasks(late.map((t) => t.id), now);
      return result;
    }
    await prisma.conceptRun.updateMany({ where: { id: run.id, status: { in: ["done", "degraded"] } }, data: { status: "queued", completedAt: null } });
    await refreshReadiness(run.id, now);
  }
  return result;
}

/** One recount per run at a time in this process; across processes a stale recount loses its
 *  per-row CAS and counts again. */
const recounts = new Map<string, Promise<unknown>>();
function serializedPerRun<T>(runId: string, work: () => Promise<T>): Promise<T> {
  const next = (recounts.get(runId) ?? Promise.resolve()).then(work, work);
  const tail = next.catch(() => undefined);
  recounts.set(runId, tail);
  void tail.then(() => { if (recounts.get(runId) === tail) recounts.delete(runId); });
  return next;
}

export interface ReadinessResult { changed: number; skipped: number }

/**
 * Recount `depsPending` of the run's waiting tasks (D44). A key dep counts as met when that task
 * is `done`, or has ended otherwise and the waiter says `onDepFail: "run"`; with "skip" the
 * waiter is `skipped` (and so on down the chain). A group dep is met when every other task of
 * the group has ended (an empty group is met — group closure keeps that from happening early);
 * [P9h4, SYS-11] the read group scoped to a page (`concept-transcript-deps.ts › transcriptDep`)
 * when no transcriber task of the run that reads that page is open, [P9h5 review, FID-2] or a re-read of it was blocked (`› pagesBlocked`).
 * When nothing of the run is running and no waiting task can ever become ready (a dep that was
 * never enqueued, a cycle), those tasks are skipped too, so the run can settle.
 */
export function refreshReadiness(runId: string, now: Date = new Date()): Promise<ReadinessResult> {
  return serializedPerRun(runId, async () => {
    const total: ReadinessResult = { changed: 0, skipped: 0 };
    for (let pass = 0; pass < 3; pass++) {
      const rows = await prisma.conceptTask.findMany({
        where: { runId }, select: { id: true, key: true, groupKey: true, status: true, deps: true, depsPending: true, onDepFail: true, role: true, input: true, error: true },
      });
      const status = new Map(rows.map((r) => [r.key, r.status]));
      const reading = pagesBeingRead(rows.filter((r) => r.role === "transcriber" && !TERMINAL.has(r.status)).map((r) => ({ role: r.role, input: parseJson<unknown>(r.input, null) })));
      const blocked = pagesBlocked(rows.filter((r) => r.status === "failed").map((r) => ({ ...r, input: parseJson<unknown>(r.input, null) })), TEAM_TASK_ERRORS.contentBlock);
      const openInGroup = (g: string, self: string) => {
        const page = transcriptScopeOf(g);
        if (page !== null) return !blocked.has(page) && (reading === null || reading.has(page));
        return rows.some((r) => r.groupKey === g && r.key !== self && !TERMINAL.has(status.get(r.key) as string));
      };
      const waiting = rows.filter((r) => r.status === "queued" || r.status === "parked");
      const skips = new Map<string, string>();
      for (let changed = true; changed;) {
        changed = false;
        for (const r of waiting) {
          if (skips.has(r.id)) continue;
          const failedDep = parseJson<string[]>(r.deps, []).some((d) => {
            if (depGroup(d) !== null) return false;
            const st = status.get(d);
            return st !== undefined && st !== "done" && TERMINAL.has(st) && r.onDepFail !== "run";
          });
          if (!failedDep) continue;
          skips.set(r.id, TEAM_TASK_ERRORS.depFailed);
          status.set(r.key, "skipped");
          changed = true;
        }
      }
      const pending = new Map<string, number>();
      for (const r of waiting) {
        if (skips.has(r.id)) continue;
        pending.set(r.id, parseJson<string[]>(r.deps, []).filter((d) => {
          const g = depGroup(d);
          if (g !== null) return openInGroup(g, r.key);
          const st = status.get(d);
          return st === undefined || !TERMINAL.has(st);
        }).length);
      }
      const active = rows.some((r) => r.status === "running" || r.status === "reducing");
      if (!active && pending.size && [...pending.values()].every((n) => n > 0)) {
        for (const id of pending.keys()) skips.set(id, TEAM_TASK_ERRORS.depMissing);
        pending.clear();
      }

      let lost = false;
      const skipped: { id: string; role: string; input: string }[] = [];
      for (const r of waiting) {
        const reason = skips.get(r.id);
        if (reason) {
          const res = await prisma.conceptTask.updateMany({
            where: { id: r.id, status: { in: WAITING } }, data: { status: "skipped", error: reason, finishedAt: now, leaseUntil: null },
          });
          if (res.count) { total.skipped++; skipped.push(r); } else lost = true;
          continue;
        }
        const want = pending.get(r.id) as number;
        if (want === r.depsPending) continue;
        const res = await prisma.conceptTask.updateMany({ where: { id: r.id, status: { in: WAITING }, depsPending: r.depsPending }, data: { depsPending: want } });
        if (res.count) total.changed++; else lost = true;
      }
      await ungradeAttempts(skipped);
      await refundTaskCredits(skipped);
      if (!lost) break;
    }
    return total;
  });
}

// §4 Claim

/** The user's claimable tasks in claim order (class ascending, priority descending, oldest
 *  first); the drainer applies the lane filter in code. */
export async function nextReadyTasks(userId: string, now: Date = new Date(), take = 20): Promise<ReadyTask[]> {
  const rows = await prisma.conceptTask.findMany({
    where: { userId, status: { in: WAITING }, ...readyWhere(now) },
    orderBy: [{ priorityClass: "asc" }, { priority: "desc" }, { createdAt: "asc" }], take, select: TASK_SELECT,
  });
  return rows.map(toRecord);
}

export async function readyCount(userId: string, now: Date = new Date()): Promise<number> {
  return prisma.conceptTask.count({ where: { userId, status: { in: WAITING }, ...readyWhere(now) } });
}

/** The sitting rule's exceptions need: is an interactive (class 0) task queued or running, his
 *  last answer, and since when the longest-waiting ready background task is claimable.
 *  [owner, 2026-11-04] `openRundeAt`: his latest open Runde or mock of the last two study days. */
export interface LaneSignals { interactiveOpen: boolean; lastAttemptAt: Date | null; oldestBackgroundReadySince: Date | null; openRundeAt: Date | null }
export async function laneSignals(userId: string, now: Date = new Date()): Promise<LaneSignals> {
  const interactive = await prisma.conceptTask.count({ where: { userId, priorityClass: 0, status: { in: ["queued", ...ACTIVE] } } });
  const last = await prisma.conceptAttempt.findFirst({ where: { userId }, orderBy: { submittedAt: "desc" }, select: { submittedAt: true } });
  const ready = await prisma.conceptTask.findMany({
    where: { userId, priorityClass: { gte: 1 }, status: { in: WAITING }, ...readyWhere(now) },
    orderBy: { updatedAt: "asc" }, take: 20, select: { updatedAt: true, notBefore: true },
  });
  const open = await prisma.conceptRunde.findFirst({
    where: { userId, status: "open", studyDay: { gte: studyDayNumber(now) - 1 } }, orderBy: { startedAt: "desc" }, select: { startedAt: true },
  });
  const since = ready.map((r) => Math.max(r.updatedAt.getTime(), r.notBefore?.getTime() ?? 0));
  return { interactiveOpen: interactive > 0, lastAttemptAt: last?.submittedAt ?? null, oldestBackgroundReadySince: since.length ? new Date(Math.min(...since)) : null, openRundeAt: open?.startedAt ?? null };
}

/** Model calls of background tasks (class ≥ 1) a login started since `since`, across accounts —
 *  the pacing budget `loginBackgroundCallsPerHour`. An Abo lane id `abo:<loginId>` counts every
 *  session slot of the login too (`abo:<loginId>:<k>`, P9i); any other lane id only itself. */
export async function backgroundCallsSince(laneId: string, since: Date): Promise<number> {
  const lane = laneId.startsWith("abo:") ? { OR: [{ laneId }, { laneId: { startsWith: `${laneId}:` } }] } : { laneId };
  const sum = await prisma.conceptTask.aggregate({ _sum: { calls: true }, where: { ...lane, priorityClass: { gte: 1 }, startedAt: { gte: since } } });
  return sum._sum.calls ?? 0;
}

export interface ClaimInput { drainerId: string; laneId: string; model: string | null; now: Date; deadlineMs: number; team?: TeamPolicy }
/** [P9h3 review FID-1] A claim keeps the last park's `parkReason` (and `notBefore`): the measure books a row's parks by it
 *  (`scripts/concept-team-calls.ts`; R5's probe flow — two quota parks on run 8's credits text, then a served probe — booked
 *  them „park (reason not kept)“). Every other reader filters on `parked`; a re-queue from scratch clears it
 *  (`concept-team-runs.ts`, `src/lib/team/team-night-upkeep.ts`). */
const claimData = (c: ClaimInput) => ({
  status: "running", attempts: { increment: 1 }, drainerId: c.drainerId, laneId: c.laneId, model: c.model,
  claimedAt: c.now, startedAt: c.now, deadlineMs: c.deadlineMs, finishedAt: null,
  leaseUntil: new Date(c.now.getTime() + c.deadlineMs + (c.team ?? CONCEPT_POLICY.team).taskLeaseSlackMs),
});

/** Claim one task (compare-and-set: still waiting, no pending dep, due). True = this lane won;
 *  the task is `running` with its attempt counted and a lease of deadline + slack. */
export async function claimTask(taskId: string, claim: ClaimInput): Promise<boolean> {
  const res = await prisma.conceptTask.updateMany({
    where: { id: taskId, status: { in: WAITING }, ...readyWhere(claim.now) },
    data: { ...claimData(claim), leadTaskId: null },
  });
  return res.count === 1;
}

/** D19/O13: with a grader_micro lead claimed, claim ≤ `microCoalesce − 1` more ready tasks of
 *  that role and user — [owner, 2026-10-23] D4: or held (`concept-team-contract.ts › siblingWhere`) —,
 *  each by its own CAS with `leadTaskId` = the lead; one call serves all.
 *  `accept` may refuse a candidate (the 20-image budget of one call, D47). */
export async function claimSiblingsForCoalescing(
  lead: TaskRecord, claim: ClaimInput,
  opts: { max?: number; accept?: (candidate: TaskRecord, taken: readonly TaskRecord[]) => boolean | Promise<boolean> } = {},
): Promise<TaskRecord[]> {
  if (isCodeRole(lead.role)) return [];
  const want = (opts.max ?? (lead.role === "grader_micro" ? (claim.team ?? CONCEPT_POLICY.team).microCoalesce : ROLE_STATIC[lead.role as TeamRole].coalesce?.max ?? 1)) - 1;
  if (want <= 0) return [];
  const due = siblingWhere(lead.role, claim.now);
  const candidates = await prisma.conceptTask.findMany({
    where: { userId: lead.userId, role: lead.role, id: { not: lead.id }, status: { in: WAITING }, ...due },
    orderBy: [{ priorityClass: "asc" }, { priority: "desc" }, { createdAt: "asc" }], take: want * 2, select: TASK_SELECT,
  });
  const taken: TaskRecord[] = [];
  for (const row of candidates) {
    if (taken.length >= want) break;
    const candidate = toRecord(row);
    if (opts.accept && !(await opts.accept(candidate, taken))) continue;
    const res = await prisma.conceptTask.updateMany({
      where: { id: row.id, status: { in: WAITING }, ...due },
      data: { ...claimData(claim), leadTaskId: lead.id },
    });
    if (res.count === 1) taken.push({ ...candidate, status: "running", attempts: candidate.attempts + 1, laneId: claim.laneId, leadTaskId: lead.id });
  }
  return taken;
}

/** Count one model call against the run's cap (CAS `callCount < callCap`). False = the cap is
 *  reached: the drainer fails the task („Aufrufgrenze erreicht“) and the run settles degraded. */
export async function bumpCallCount(runId: string): Promise<boolean> {
  const res = await prisma.conceptRun.updateMany({
    where: { id: runId, callCount: { lt: prisma.conceptRun.fields.callCap } }, data: { callCount: { increment: 1 } },
  });
  return res.count === 1;
}

// §5 Replies and endings

/** One call's reply. `credits`, `calls`, the tokens and `ms` add up over every call of the task —
 *  the format reminder's second call, a retry's attempt (P9b Should 8; coalesced siblings 0);
 *  `keyMap` = the composer's call-local key → row id map. */
export interface TaskOutput {
  output: string; promptHash?: string | null; servedModel?: string | null; provider?: string | null; loginEmail?: string | null;
  inputTokens?: number | null; outputTokens?: number | null; credits?: number; ms?: number | null; calls?: number;
  keyMap?: Record<string, string> | null;
}
/** What a call without a reply cost (a timeout, a transport error): its time, and its tokens when
 *  the provider reported any. */
export type CallCost = Pick<TaskOutput, "inputTokens" | "outputTokens" | "ms" | "calls">;
/** `a + b` over counters a task keeps as null until something was counted: null only while both are. */
const plus = (a: number | null, b: number | null | undefined): number | null => (a === null && (b === null || b === undefined) ? null : (a ?? 0) + (b ?? 0));

/** Add a call's tokens, time and count to a running task this drainer holds (read, then CAS on
 *  the counters read and on `drainerId`: the drainer is the task's only writer while it runs). */
async function addCallCost(taskId: string, drainerId: string, cost: CallCost, data: Prisma.ConceptTaskUpdateManyMutationInput = {}): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.conceptTask.findFirst({ where: { id: taskId, drainerId, status: "running" }, select: { inputTokens: true, outputTokens: true, ms: true } });
    if (!row) return false;
    const res = await prisma.conceptTask.updateMany({
      where: { id: taskId, drainerId, status: "running", inputTokens: row.inputTokens, outputTokens: row.outputTokens, ms: row.ms },
      data: {
        ...data, inputTokens: plus(row.inputTokens, cost.inputTokens), outputTokens: plus(row.outputTokens, cost.outputTokens), ms: plus(row.ms, cost.ms),
        calls: { increment: cost.calls ?? 1 },
      },
    });
    if (res.count === 1) return true;
  }
  return false;
}

/** Save a reply on a running task this drainer holds (CAS on `drainerId`): a recovered or
 *  stopped task refuses the write. The raw reply is cut to TASK_OUTPUT_MAX_CHARS and replaces the
 *  last one; tokens, time, credits and calls add to what earlier calls of the task cost (P9b
 *  Should 8: a retry's cost is kept, the run view sums them). */
export async function saveTaskOutput(taskId: string, drainerId: string, out: TaskOutput): Promise<boolean> {
  return addCallCost(taskId, drainerId, out, {
    output: out.output.slice(0, TASK_OUTPUT_MAX_CHARS), promptHash: out.promptHash ?? null, servedModel: out.servedModel ?? null,
    provider: out.provider ?? null, loginEmail: out.loginEmail ?? null, credits: { increment: out.credits ?? 0 },
    ...(out.keyMap ? { keyMap: JSON.stringify(out.keyMap) } : {}),
  });
}

/** A call that ended without a reply (a timeout, a transport error, a stop) on a running task this
 *  drainer holds: its time (and tokens, when reported) add to the task before the failure is
 *  applied, so a stalled attempt shows in the run's sums (P9b Should 8: the Hämatologie run's
 *  11-minute print timeout was in no task row). */
export async function saveCallCost(taskId: string, drainerId: string, cost: CallCost): Promise<boolean> {
  return addCallCost(taskId, drainerId, cost);
}

export async function readKeyMap(taskId: string): Promise<Record<string, string>> {
  const row = await prisma.conceptTask.findUnique({ where: { id: taskId }, select: { keyMap: true } });
  return parseJson<Record<string, string>>(row?.keyMap, {});
}

/** The parse of a saved reply: the task moves to `reducing` (a recovered reduce-only task is
 *  already there). Parse warnings join the task's warnings. */
export async function saveParsed(taskId: string, drainerId: string, parsed: unknown, warnings: readonly string[] = []): Promise<boolean> {
  const row = await prisma.conceptTask.findUnique({ where: { id: taskId }, select: { warnings: true } });
  const res = await prisma.conceptTask.updateMany({
    where: { id: taskId, drainerId, status: { in: ACTIVE } },
    data: { status: "reducing", parsed: JSON.stringify(parsed ?? null), ...(warnings.length ? { warnings: JSON.stringify([...parseJson<string[]>(row?.warnings, []), ...warnings]) } : {}) },
  });
  return res.count === 1;
}

export interface FinishInput { status: "done" | "failed" | "cancelled" | "skipped"; drainerId?: string | null; error?: string | null; warnings?: readonly string[]; now?: Date }
const FINISH_FROM: Record<FinishInput["status"], TaskStatus[]> = {
  done: ACTIVE, failed: OPEN, cancelled: OPEN, skipped: WAITING,
};
/**
 * End a task (CAS on its status, and on `drainerId` when given). `done` stamps `reducedAt`;
 * output and parse are kept on every ending (debug). A grade task that ends without grading
 * leaves its answer `ungraded`, and a grader's spent credits go back (`refundTaskCredits`). The
 * caller then recounts readiness and settles the run.
 */
export async function finishTask(taskId: string, f: FinishInput): Promise<boolean> {
  const now = f.now ?? new Date();
  const row = await prisma.conceptTask.findUnique({ where: { id: taskId }, select: { role: true, input: true, warnings: true } });
  if (!row) return false;
  const res = await prisma.conceptTask.updateMany({
    where: { id: taskId, status: { in: FINISH_FROM[f.status] }, ...(f.drainerId ? { drainerId: f.drainerId } : {}) },
    data: {
      status: f.status, finishedAt: now, leaseUntil: null, ...(f.status === "done" ? { reducedAt: now } : {}),
      ...(f.error !== undefined ? { error: f.error } : {}),
      ...(f.warnings?.length ? { warnings: JSON.stringify([...parseJson<string[]>(row.warnings, []), ...f.warnings]) } : {}),
    },
  });
  if (res.count !== 1) return false;
  if (f.status !== "done") {
    await ungradeAttempts([row]);
    await refundTaskCredits([{ id: taskId, role: row.role }]);
  }
  return true;
}

/** Park a running task (quota, an unavailable provider, missing credits): its attempt is
 *  refunded and it waits on the park ladder — [P9h2, K8] or until `untilMs`, the policy's park time
 *  (`concept-team-policy.ts › failureAction`: a quota failure that names its reset). Returns when it
 *  may run again (null = CAS lost). */
export async function parkTask(
  task: { id: string; parkCount: number }, drainerId: string, reason: ParkReason, now: Date = new Date(), team: TeamPolicy = CONCEPT_POLICY.team, untilMs?: number,
): Promise<Date | null> {
  const notBefore = new Date(untilMs ?? parkUntil(reason, task.parkCount, now.getTime(), team));
  const res = await prisma.conceptTask.updateMany({
    where: { id: task.id, drainerId, status: "running" },
    data: {
      status: "parked", parkReason: reason, parkCount: { increment: 1 }, notBefore, attempts: { decrement: 1 },
      leaseUntil: null, drainerId: null, leadTaskId: null,
    },
  });
  return res.count === 1 ? notBefore : null;
}

/** Give a running task back to the queue: a retry after `notBefore` preferring another login,
 *  a fenced slice (attempt refunded), or a coalesced sibling whose block was missing. */
export async function requeueTask(
  taskId: string, drainerId: string | null,
  opts: { notBefore?: Date | null; avoidLoginId?: string | null; refund?: boolean; error?: string | null } = {},
): Promise<boolean> {
  const res = await prisma.conceptTask.updateMany({
    where: { id: taskId, status: "running", ...(drainerId ? { drainerId } : {}) },
    data: {
      status: "queued", notBefore: opts.notBefore ?? null, leaseUntil: null, drainerId: null, leadTaskId: null,
      ...(opts.avoidLoginId !== undefined ? { avoidLoginId: opts.avoidLoginId } : {}),
      ...(opts.refund ? { attempts: { decrement: 1 } } : {}), ...(opts.error !== undefined ? { error: opts.error } : {}),
    },
  });
  return res.count === 1;
}

// §6 Reduce retries and stale recovery

/** `reducing` tasks no live slice holds: a reducer threw, or a dead slice left a saved reply. */
export async function nextReducibleTasks(userId: string, now: Date = new Date(), take = 20): Promise<ReadyTask[]> {
  const rows = await prisma.conceptTask.findMany({
    where: { userId, status: "reducing", OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
    orderBy: [{ priorityClass: "asc" }, { priority: "desc" }, { createdAt: "asc" }], take, select: TASK_SELECT,
  });
  return rows.map(toRecord);
}

/** Take a reducible task for one reduce (no model call, no attempt). */
export async function claimReduce(taskId: string, drainerId: string, now: Date, leaseMs: number): Promise<boolean> {
  const res = await prisma.conceptTask.updateMany({
    where: { id: taskId, status: "reducing", OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
    data: { drainerId, claimedAt: now, leaseUntil: new Date(now.getTime() + leaseMs) },
  });
  return res.count === 1;
}

/** A reducer threw: the task stays `reducing` for the next slice, or fails (output kept) after
 *  REDUCE_MAX_TRIES tries. */
export async function markReduceFailed(taskId: string, drainerId: string, error: string, now: Date = new Date()): Promise<"retry" | "failed" | null> {
  const row = await prisma.conceptTask.findUnique({ where: { id: taskId }, select: { reduceTries: true } });
  if (!row) return null;
  if (row.reduceTries + 1 >= REDUCE_MAX_TRIES) {
    await prisma.conceptTask.updateMany({ where: { id: taskId, drainerId, status: "reducing" }, data: { reduceTries: { increment: 1 } } });
    return (await finishTask(taskId, { status: "failed", drainerId, error: `${TEAM_TASK_ERRORS.reduce}: ${error}`.slice(0, 500), now })) ? "failed" : null;
  }
  const res = await prisma.conceptTask.updateMany({
    where: { id: taskId, drainerId, status: "reducing" },
    data: { reduceTries: { increment: 1 }, leaseUntil: null, drainerId: null, error: error.slice(0, 500) },
  });
  return res.count === 1 ? "retry" : null;
}

/** Keep the leases of the tasks a live slice is executing ahead of its own drainer lease (each
 *  heartbeat), so a call or reduce that outlasts its claim lease is never taken for a dead
 *  slice's. Never shortens a lease; only this drainer's running and reducing rows. */
export async function extendTaskLeases(taskIds: readonly string[], drainerId: string, until: Date): Promise<number> {
  if (!taskIds.length) return 0;
  const res = await prisma.conceptTask.updateMany({
    where: { id: { in: [...taskIds] }, drainerId, status: { in: ACTIVE }, OR: [{ leaseUntil: null }, { leaseUntil: { lt: until } }] },
    data: { leaseUntil: until },
  });
  return res.count;
}

export interface RecoveryResult { requeued: number; reducing: number; failed: number; failedTasks: ReadyTask[] }

/**
 * Slice start, after a takeover: tasks whose lease ran out belong to a dead slice. With a saved
 * reply → `reducing` (reduce only, no second call); without → `queued` at once, preferring
 * another login than the lane it died on — or `failed` once its attempts are used up, so a task
 * that kills its slice cannot loop (its answer `ungraded`, its credits back, as `finishTask`
 * does). Stale `reducing` tasks are freed for `claimReduce`. The failed tasks come back in
 * `failedTasks`: the drainer applies their role's `onFailed`, recounts and settles their runs
 * (src/lib/team/team-exec.ts › afterRecoveredFailures), or their dependants and runs would hang.
 */
export async function recoverStaleTasks(userId: string, now: Date = new Date()): Promise<RecoveryResult> {
  const out: RecoveryResult = { requeued: 0, reducing: 0, failed: 0, failedTasks: [] };
  const stale = await prisma.conceptTask.findMany({
    where: { userId, status: { in: ACTIVE }, leaseUntil: { lt: now } },
    select: { id: true, status: true, output: true, laneId: true, drainerId: true, attempts: true, maxAttempts: true },
  });
  for (const t of stale) {
    const where = { id: t.id, status: t.status, drainerId: t.drainerId, leaseUntil: { lt: now } };
    if (t.status === "reducing" || t.output !== null) {
      const res = await prisma.conceptTask.updateMany({ where, data: { status: "reducing", leaseUntil: null, drainerId: null } });
      out.reducing += res.count;
    } else if (t.attempts >= t.maxAttempts) {
      if (!(await finishTask(t.id, { status: "failed", error: TEAM_TASK_ERRORS.transient, now }))) continue;
      out.failed++;
      const record = await readTask(t.id);
      if (record) out.failedTasks.push(record);
    } else {
      const res = await prisma.conceptTask.updateMany({
        where, data: { status: "queued", notBefore: now, avoidLoginId: laneLoginId(t.laneId), leaseUntil: null, drainerId: null, leadTaskId: null },
      });
      out.requeued += res.count;
    }
  }
  return out;
}
