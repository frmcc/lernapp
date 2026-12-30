/**
 * What follows an answer's stored row (book §6.4, D20; split from `concept-attempts.ts` for its size cap): its move in the
 * Runde's queue (`moveAnswer`), and the repeat that finishes what a failed request left undone. Root rule 5 keeps the row,
 * its ONE grade task and the move separate writes, so a request that fails in between (a Turso blip, an instance gone)
 * leaves the answer `pending` with no task, which nothing else ever grades: the client resends the same `clientAttemptId`
 * after a 5xx or a lost reply (`runde-sync.ts › keepsClientId`; `finishAnswer`), the Runde's load, end and abandonment
 * finish one whose repeat never comes (`finishOrphans`), and a re-tap of „erneut bewerten“ or
 * Einspruch tells such an answer from one whose grading runs (`gradeOrphaned`, `appealOrphaned`). Every step is safe to
 * repeat: a task key exists once per run (`concept-team-queue.ts › enqueueTasks`), a pending answer's move is an await
 * slot. Also split off for the size cap: what a report's „Folie sagt etwas anderes“ suspends (`suspendDisputed`). Every
 * query scoped by userId; library code only enqueues (D41).
 */
import type { ConceptAttempt, ConceptRunde } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import { DEEPISH, microType, moveFor, type GradeTaskSpec } from "@/lib/concepts/concept-attempt-grade";
import { enqueueAnswerGrade } from "@/lib/concepts/concept-grade-hold";
import { ITEM_SELECT, itemsCiting, secretOf, type ItemRow } from "@/lib/concepts/concept-items-store";
import { applyRundeMove, dropFromOpenRunden, entriesOf, type RundeEntry } from "@/lib/concepts/concept-runde-queue";
import { REQUEUE_FAMILIES } from "@/lib/concepts/concept-session";
import { TERMINAL_TASK_STATUSES } from "@/lib/concepts/concept-team-contract";
import { appealKey, gradeKey } from "@/lib/concepts/concept-team-dag";

/** The ONE grade task of an LLM-graded answer by its family, as `concept-attempt-grade.ts › gradeAnswer` routes it. */
export const gradeSpecOf = (item: Pick<ItemRow, "family" | "form">): GradeTaskSpec =>
  item.family === "chain" ? { role: "chain" } : DEEPISH.has(item.family) ? { role: "grader_deep" } : { role: "grader_micro", type: microType(item) };

/** An answer's move in its Runde: a chain's once, after its last step; a quick one's by its outcome (`pending` while the
 *  grader has it, an await slot); any other leaves the queue. */
export async function moveAnswer(userId: string, runde: ConceptRunde, a: ConceptAttempt, item: ItemRow, entry: RundeEntry, pending: boolean, chainLast: boolean, now: Date): Promise<void> {
  const family = item.family as ItemFamily;
  if (family === "chain") {
    if (chainLast) await applyRundeMove(userId, runde.id, item.id, { kind: "done", line: null }, now);
  } else if (REQUEUE_FAMILIES.has(family) || family === "retry") {
    // [owner, 2026-10-23] D5: left `ungraded` by a stopped grading: a counted requeue (≤ maxRequeuesPerUnit), never an await that loops
    const outcome = pending ? "pending" : a.verdict === "correct" ? "correct" : a.verdict === "partial" ? "partial" : "wrong";
    await applyRundeMove(userId, runde.id, item.id, await moveFor(userId, runde, a, item, entry, outcome), now);
  } else {
    await applyRundeMove(userId, runde.id, item.id, { kind: "none" }, now);
  }
}

/**
 * A repeat of a practice answer (`concept-attempts.ts › recordAttempt`, its `clientAttemptId` again): an answer still
 * `pending` without its grade task (`gradeTaskId` is written last, the move follows it) gets the task and the move its
 * first request never reached; a chain step before the last waits for it, as it should. True when it enqueued (the route
 * kicks); anything else — a mock, a code grade, an answer whose task exists — is left as stored.
 */
export async function finishAnswer(userId: string, runde: ConceptRunde, a: ConceptAttempt, now: Date): Promise<boolean> {
  if (a.mode !== "practice" || a.status !== "pending" || a.gradeTaskId) return false;
  const item = await prisma.conceptItem.findFirst({ where: { id: a.itemId, userId }, select: ITEM_SELECT });
  const secret = item ? secretOf(item) : null;
  const entry = entriesOf(runde).find((e) => e.itemId === a.itemId);
  if (!item || !secret || !entry) return false;
  const chainLast = secret.family === "chain" && a.stepId === secret.steps[secret.steps.length - 1]?.id;
  if (item.family === "chain" && !chainLast) return false;
  const pending = await enqueueAnswerGrade(userId, runde, a, item, gradeSpecOf(item), now);
  if (runde.status === "open") await moveAnswer(userId, runde, a, item, entry, pending, chainLast, now);
  return true;
}

/** How long an answer of an OPEN Runde may sit `pending` without its grade task before `finishOrphans` finishes it: past the
 *  client's 45 s request timeout (`runde-sync.ts › RUNDE_REQUEST_TIMEOUT_MS`) with room for a slow server, so a first request
 *  still writing its task and move is never doubled. */
export const ORPHAN_GRACE_MS = 120_000;

/**
 * The backstop when no repeat comes: a reload or an edited resend mints a new `clientAttemptId`, which `recordAttempt`
 * refuses (409 „answered“: the first answer still counts as with the grader), so the first row stayed `pending` with no
 * task and no move for good, and the Runde's summary waited („Wird noch bewertet …“) for good. The Runde's practice answers
 * still `pending` without a grade task are finished as their repeat would (`finishAnswer`: the ONE task, and the move while
 * the Runde is open): on its load (`concept-runde-store.ts › fetchRunde`, which the waiting summary polls) once past
 * `ORPHAN_GRACE_MS`; at its end and its abandonment at once (no move then, the grade only). A chain step before its last
 * waits as before. How many it enqueued.
 */
export async function finishOrphans(userId: string, runde: ConceptRunde, now: Date): Promise<number> {
  const before = runde.status === "open" ? new Date(now.getTime() - ORPHAN_GRACE_MS) : now;
  const orphans = await prisma.conceptAttempt.findMany({
    where: { userId, rundeId: runde.id, mode: "practice", status: "pending", gradeTaskId: null, submittedAt: { lte: before } },
    orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
  });
  let enqueued = 0;
  for (const a of orphans) if (await finishAnswer(userId, runde, a, now)) enqueued++;
  return enqueued;
}

/**
 * „erneut bewerten“ tapped on a `pending` answer no grade task is open for (`gr:<attemptId>`, its regrades and retries;
 * every task of it ended): the tap that flipped it from `ungraded` failed before its enqueue, so this one enqueues it.
 * A chain step of an open Runde never tasked yet is no such answer: its chain waits for the last step (a mock's answers
 * have their own repair, `concept-mock-submit.ts`).
 */
export async function gradeOrphaned(userId: string, a: Pick<ConceptAttempt, "id" | "mode" | "status" | "stepId" | "gradeTaskId" | "rundeId">): Promise<boolean> {
  if (a.mode !== "practice" || a.status !== "pending") return false;
  if (a.stepId && !a.gradeTaskId && a.rundeId && (await prisma.conceptRunde.count({ where: { id: a.rundeId, userId, status: "open" } }))) return false;
  return !(await prisma.conceptTask.count({ where: { userId, key: { startsWith: gradeKey(a.id) }, status: { notIn: [...TERMINAL_TASK_STATUSES] } } }));
}

/** Einspruch tapped again on an answer whose appeal is `pending` with no `ap:<attemptId>` task: the first tap's run never
 *  got it (`concept-attempts.ts › requestAppeal` enqueues it now; a task that ended shows as „error“ in the view). */
export async function appealOrphaned(userId: string, a: Pick<ConceptAttempt, "id" | "appeal">): Promise<boolean> {
  return a.appeal === "pending" && !(await prisma.conceptTask.count({ where: { userId, key: appealKey(a.id) } }));
}

/**
 * „Folie sagt etwas anderes“ (`concept-attempts.ts › reportItem`, `concept-session.ts › reportPlan`): the reported item's
 * facts suspended at once, and their other live items with them — taken out of every open study Runde too
 * (`concept-runde-queue.ts › dropFromOpenRunden`), so none of them is served and graded against the fact he just said the
 * slide contradicts in the sitting still open (bug sweep #34). The re-check brings back what it confirms
 * (`src/lib/team/team-resolve-facts.ts › keepFacts`).
 */
export async function suspendDisputed(userId: string, itemId: string, facts: readonly string[], now: Date): Promise<void> {
  await prisma.conceptFact.updateMany({ where: { userId, id: { in: [...facts] }, status: { in: ["verified", "anchored"] } }, data: { status: "suspended", version: { increment: 1 } } });
  const others = (await itemsCiting(userId, facts, ["live"])).filter((id) => id !== itemId);
  if (!others.length) return;
  await prisma.conceptItem.updateMany({ where: { userId, id: { in: others } }, data: { status: "suspended", version: { increment: 1 } } });
  await dropFromOpenRunden(userId, others, now);
}
