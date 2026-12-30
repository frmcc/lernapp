// The code role `assemble_mock` (book §4.4 code roles, §4.6 „mock“, §5.4.8, D66, K-E2; P12): at the mock's day − 9 code
// builds its blueprint and enqueues the holdout author for the slots no never-exposed item fills. Suite: conceptmock.
import { prisma } from "@/lib/db";
import { planHoldoutTasks } from "@/lib/concepts/concept-item-dag";
import { assembleMock, heldHoldout, raiseMockRunCap } from "@/lib/concepts/concept-mock-blueprint";
import { holdoutKey } from "@/lib/concepts/concept-team-dag";
import { nextNightStart } from "@/lib/concepts/concept-team-periods";
import type { CodeTaskModule, NewTask, ReduceContext, ReduceOutcome, TaskRecord } from "@/lib/concepts/concept-team-types";

/**
 * Code decides, never a model (book §4.6 „mock“): the task (`concept-team-dag.ts › mockStart`, key `mock:<mockId>`, in the
 * mock's run `mock:<mockId>`; `concept-mock-placement.ts › placeUserMocks` enqueues it for the mock's day − 9) reads its mock:
 *   planned | proposed | ready  `concept-mock-blueprint.ts › assembleMock` stores the blueprint once (planned → ready) and
 *                       moves the never-exposed live items it took to holdout — or reads back the one stored already (a
 *                       start before the assembly stored it and planned no call, P12-COR-01; a retry) — and its fresh slots
 *                       that no `author_holdout` call of this run holds yet (`› heldHoldout`: one waiting or done, or one
 *                       that asked the model — not one that failed before any call while the mock was skipped) become calls
 *                       (`concept-item-dag.ts › planHoldoutTasks`: ≤ 8 slots and ≤ 15 facts a call, keys `ho:<mockId>`,
 *                       `ho:<mockId>:<n>`, past every earlier call's number: a blueprint assembled again after a skip, P12-COR-04),
 *                       each not before the next night's 02:00 (`concept-team-periods.ts › nextNightStart`, SK12-19), returned
 *                       as follow-ups — the executor enqueues them into this run — with the run's call cap raised to ≥ its
 *                       callCount + 2 × calls + slots + 4 (SK12-14; `› raiseMockRunCap`);
 *   anything else       done with a warning, nothing written (running, submitted, graded, skipped, an unknown id).
 * Holdout is authored only here (K-E2); a slot still empty at the start is dropped and the mock shrinks
 * (`concept-mock-store.ts › startMock`).
 */

export interface AssembleMockInput { mockId: string }
const done = (warnings: string[], followUps: NewTask[] = [], commits: Record<string, number> = {}): ReduceOutcome => ({ status: "done", followUps, warnings, commits });
/** A mock not started yet: its blueprint is assembled, or its holdout calls planned. */
const OPEN = ["planned", "proposed", "ready"];

async function runAssembleMock(ctx: ReduceContext, task: TaskRecord<AssembleMockInput>): Promise<ReduceOutcome> {
  const mockId = typeof task.input?.mockId === "string" ? task.input.mockId : "";
  const mock = mockId ? await prisma.conceptMock.findFirst({ where: { id: mockId, userId: ctx.userId, kind: "app" }, select: { status: true } }) : null;
  if (!mock) return done([`assemble_mock: mock „${mockId}“ not found — nothing to assemble`]);
  if (!OPEN.includes(mock.status)) return done([`assemble_mock ${mockId}: the mock is ${mock.status} — nothing to assemble`]);
  const res = await assembleMock(ctx.userId, mockId, ctx.now);
  if (!res) return done([`assemble_mock ${mockId}: not assembled — its exam is gone or its state changed`]);
  if (!res.blueprint.slots.length) return done([`assemble_mock ${mockId}: no unit of its exam yet — nothing stored`]);
  const held = heldHoldout(mockId, await prisma.conceptTask.findMany({
    where: { runId: ctx.run.id, userId: ctx.userId, role: "author_holdout" }, select: { key: true, input: true, status: true, calls: true },
  }));
  const work = res.fresh.filter((w) => !held.slots.has(w.slotId));
  const notBefore = new Date(nextNightStart(ctx.now.getTime()));
  const followUps: NewTask[] = planHoldoutTasks(mockId, work)
    .map((t, i) => ({ ...t, ...(held.next ? { key: `${holdoutKey(mockId)}:${held.next + i}` } : {}), input: { ...t.input }, notBefore }));
  if (followUps.length) await raiseMockRunCap(ctx.run.id, 2 * followUps.length + work.length);
  const pool = res.blueprint.slots.filter((s) => !s.fresh).length;
  const empty = res.blueprint.slots.length - pool - res.fresh.length;
  return done(
    res.created ? (empty ? [`assemble_mock ${mockId}: ${empty} fresh slot(s) no holdout call can fill (a procedure, or no teachable fact) — dropped at the start`] : [])
      : [`assemble_mock ${mockId}: the blueprint was stored already — ${followUps.length ? `the holdout calls of ${work.length} slot(s) no call held planned` : "every slot it can write is held by a call"}`],
    followUps, { slots: res.blueprint.slots.length, pool, fresh: res.fresh.length, holdoutCalls: followUps.length },
  );
}

/** The code role `assemble_mock` (a mock run's first task, book §4.6). */
export const assembleMockModule: CodeTaskModule<AssembleMockInput> = { role: "assemble_mock", run: runAssembleMock };
