/**
 * „Frage melden“ on a „Fall zum Ankreuzen“ (owner, 2026-11-24; `concept-case-twin.ts`): code derived the twin, so no model
 * re-checks it and no author rewrites it. `reportItemOrTwin` is what the items route calls: a `case_choice` item is
 * RETIRED at once — never `reported`, so no `reverify` run, no item check, no pro re-check of its facts and no closed
 * item is authored for a fact in its place; his answers to it in the Runde are void (the core's memory row is replayed
 * without them by the existing writer, `concept-attempt-grade.ts › voidAttempt`), it leaves the Runde's queue, and a flag
 * row keeps his reason and note, already resolved. Its `reportCount` keeps the night from deriving it again
 * (`concept-case-twin-store.ts › refreshCaseTwins`); the deep item it came from is untouched and stays his typed
 * question. Every other item goes through `concept-attempts.ts › reportItem` unchanged.
 *
 * Root rule 5: no `$transaction`; every query scoped by userId; no date writes (the dials own both dates).
 */
import { prisma } from "@/lib/db";
import { refuse, voidAttempt, type Refused } from "@/lib/concepts/concept-attempt-grade";
import { seenQueue } from "@/lib/concepts/concept-attempt-views";
import { reportItem, type ReportResult } from "@/lib/concepts/concept-attempts";
import { CASE_FAMILY } from "@/lib/concepts/concept-case-twin";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import type { ReportReason } from "@/lib/concepts/concept-item-contract";
import { applyRundeMove, findRunde } from "@/lib/concepts/concept-runde-queue";

type ReportInput = { reason: ReportReason; note?: string | null; attemptId?: string | null };

/** POST /api/concepts/items/[id] {action:"report"}: a case twin is retired by code (`enqueued` false: nothing to kick),
 *  any other item reported as before. 404 for a foreign or unknown item. */
export async function reportItemOrTwin(userId: string, itemId: string, input: ReportInput, now: Date = new Date()): Promise<ReportResult | Refused> {
  const item = await prisma.conceptItem.findFirst({ where: { id: itemId, userId }, select: { family: true } });
  if (!item) return refuse(404, "item");
  if (item.family !== CASE_FAMILY) return reportItem(userId, itemId, input, now);
  const from = input.attemptId ? await prisma.conceptAttempt.findFirst({ where: { id: input.attemptId, userId, itemId }, select: { rundeId: true, answerText: true } }) : null;
  const runde = from?.rundeId ? await findRunde(userId, from.rundeId)
    : await prisma.conceptRunde.findFirst({ where: { userId, status: "open", studyDay: studyDayNumber(now), queue: { contains: itemId } }, orderBy: { startedAt: "desc" } });
  await prisma.conceptItem.updateMany({
    where: { id: itemId, userId }, data: { status: "retired", rejectReason: `report: ${input.reason}`, reportCount: { increment: 1 }, version: { increment: 1 } },
  });
  if (runde) {
    for (const a of await prisma.conceptAttempt.findMany({ where: { userId, rundeId: runde.id, itemId }, select: { id: true, status: true, signalSentAt: true, gradeTaskId: true } })) await voidAttempt(userId, a, now);
    await applyRundeMove(userId, runde.id, itemId, { kind: "none" }, now);
  }
  await prisma.conceptItemFlag.create({
    data: {
      userId, itemId, attemptId: input.attemptId ?? null, kind: "report", reason: input.reason, note: (input.note ?? "").trim().slice(0, 500), answer: from?.answerText ?? null,
      status: "resolved", resolvedAt: now, resolution: JSON.stringify({ result: "retired", by: "code" }),
    },
  });
  const fresh = runde ? await findRunde(userId, runde.id) : null;
  return { ok: true, voided: true, queue: fresh ? await seenQueue(userId, fresh) : null, enqueued: false };
}
