/**
 * [owner, 2026-10-23] D4 — „wie viele KI-Aufrufe für wie viele Karten“: the hold of the team engine's quick grades. A
 * practice answer's ONE micro grade task waits `CONCEPT_POLICY.team.microHoldMs` (its `notBefore`), so the answers he
 * gives meanwhile share its flash call: the lead claimed when the first hold passes takes up to `microCoalesce − 1` held
 * siblings along (`concept-team-contract.ts › siblingWhere`, `concept-team-queue.ts › claimSiblingsForCoalescing`).
 * The holds are lifted (`concept-runde-queue.ts › flushHeldGrades`: notBefore → now, CAS on the fresh condition
 * `concept-team-contract.ts › HELD_TASK`, so a parked or backed-off task keeps its own wait) when a move leaves nothing
 * servable in the Runde — an answer of any family, a tap, a report (`concept-runde-queue.ts › applyRundeMove`) —, when his
 * held grades reach `microCoalesce` (the full batch's last task is not held, and the lift follows its enqueue, so one claim
 * takes them all), when the Runde ends (`concept-runde-store.ts › endRunde`), and before a background call takes his only
 * live Abo lane (`heldGradesFirst`). A mock submit, a regrade, a deep grade
 * and an equivalence check never hold. The drainer wakes for a hold: a kick that finds only held work starts a slice that
 * lingers to it, and a passed hold no slice holds counts as stale for a GET poll (`src/lib/team/team-kick.ts ›
 * startDrainIfIdle`, `› kickIfStale`). An answer whose grade task lands `cancelled` (he stopped the Runde's grading) is
 * told apart, so the Runde moves it as a counted requeue (D5, `concept-attempts.ts › recordAttempt`), never as an await
 * that comes back for ever; one whose grade fails later counts its return all the same (`concept-attempt-grade.ts ›
 * moveFor`).
 *
 * Every query scoped by userId; no `$transaction` (root rule 5); library code only enqueues (D41).
 */
import type { ConceptAttempt, ConceptRunde } from "@prisma/client";
import { prisma } from "@/lib/db";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { enqueueGrade, gradeTaskFor, type GradeTaskSpec } from "@/lib/concepts/concept-attempt-grade";
import type { ItemRow } from "@/lib/concepts/concept-items-store";
import { flushHeldGrades } from "@/lib/concepts/concept-runde-queue";
import { HELD_TASK } from "@/lib/concepts/concept-team-contract";
import type { NewTask } from "@/lib/concepts/concept-team-types";

type TeamPolicy = ConceptPolicy["team"];

/** His held micro grades: `waiting` = still inside their hold, `passed` = the hold is over and no drain has claimed
 *  them yet (a fresh task with a notBefore that has passed). */
export async function heldGrades(userId: string, now: Date, which: "waiting" | "passed"): Promise<number> {
  return prisma.conceptTask.count({ where: { userId, ...HELD_TASK, depsPending: 0, notBefore: which === "waiting" ? { gt: now } : { lte: now } } });
}

/** A background call about to take his only live Abo lane (`src/lib/team/team-drain.ts`' pick, which then picks again) lifts
 *  his held grades first, so a grade he already gave never waits behind it (`concept-team-policy.ts › laneAccepts`' starved
 *  sitting exception took that lane during the hold). True when it lifted any. */
export async function heldGradesFirst(userId: string, now: number, priorityClass: number, onlyAboLane: boolean): Promise<boolean> {
  return priorityClass > 0 && onlyAboLane && (await flushHeldGrades(userId, new Date(now))) > 0;
}

/**
 * The grade task of his practice answer with its hold (`now + microHoldMs`; a micro grade only) — none when his held
 * grades would reach `microCoalesce` with it: `full`, the holds so far are lifted once it is enqueued (`enqueueAnswerGrade`).
 */
export async function heldGradeTask(userId: string, task: NewTask, now: Date, team: TeamPolicy = CONCEPT_POLICY.team): Promise<{ task: NewTask; full: boolean }> {
  if (task.role !== "grader_micro" || team.microHoldMs <= 0) return { task, full: false };
  if ((await heldGrades(userId, now, "waiting")) + 1 < team.microCoalesce) return { task: { ...task, notBefore: new Date(now.getTime() + team.microHoldMs) }, full: false };
  return { task, full: true };
}

/**
 * His practice answer's ONE grade task (`concept-attempt-grade.ts › gradeTaskFor`), held (`heldGradeTask`), into the
 * Runde's grade run (`› enqueueGrade`); a full batch's holds lifted only after it exists, so a lingering slice that
 * re-scans in between claims all of them in one call (an unheld lead takes its held siblings along). False when it
 * landed `cancelled` — he stopped the Runde's grading, and `concept-team-queue.ts › enqueueTasks` left the answer
 * `ungraded` — so the Runde moves it as a counted requeue.
 */
export async function enqueueAnswerGrade(userId: string, runde: ConceptRunde, a: ConceptAttempt, item: ItemRow, spec: GradeTaskSpec, now: Date): Promise<boolean> {
  const { task, full } = await heldGradeTask(userId, await gradeTaskFor(userId, a, item, spec), now);
  await enqueueGrade(userId, item, runde.id, [task], now);
  if (full) await flushHeldGrades(userId, now);
  return (await prisma.conceptAttempt.count({ where: { id: a.id, userId, status: "ungraded" } })) === 0;
}
