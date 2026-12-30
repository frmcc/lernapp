// What a failed builder leaves behind (book §5.2.5 „Failure matrix“): a chunk that timed out built again one unit at a time, and
// the build states of its units before the settle and after it. Moved out of team-knowledge-reducers.ts along the size cap
// (R17), which registers it as the builder's `onFailed`. Suite: teamupload.
import { prisma } from "@/lib/db";
import type { Tier } from "@/lib/concepts/concept-facts";
import { studiedUnitsOf } from "@/lib/concepts/concept-settle";
import { TEAM_TASK_ERRORS } from "@/lib/concepts/concept-team-policy";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord } from "@/lib/concepts/concept-team-types";
import { GROUP, SETTLE_KEY, splitsOnTimeout, unitBuildKey } from "@/lib/concepts/concept-team-dag";
import { planBuilderTasks, unitsNamedBy, type BuilderTaskInput } from "@/lib/concepts/concept-knowledge";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import { uploadUnits } from "@/lib/concepts/concept-upload-store";
import { OPEN_STATUSES, completeUnits, factRows, outcome as done, planUnitOf, teachableRow, uploadIdOf } from "@/lib/team/team-code-roles";

/** Has the upload's tier settle reduced already (`SETTLE_KEY` done)? A build ending after it — only a
 *  revived one can — is settled on its own, never left holding facts no settle will read. */
export async function settleDone(runId: string): Promise<boolean> {
  return (await prisma.conceptTask.count({ where: { runId, key: SETTLE_KEY, status: "done" } })) > 0;
}

/**
 * What keeps a unit `pending` when a build fails. `held`: an open units build or verifier names it, and its reduce commits the card. A gap
 * build names every unit and builds none; a repair only rewrites facts, and with the unit's own build dead its reduce would close a bare unit
 * `empty`, so neither holds. `stopped`: a stop's cancelled verifier or repair names it. „Fortsetzen“ revives that task, so nothing closes the unit now.
 */
async function unitHolds(task: TaskRecord<BuilderTaskInput>): Promise<{ held: Set<string>; stopped: Set<string> }> {
  const rows = await prisma.conceptTask.findMany({ where: { runId: task.runId, role: { in: ["builder", "verifier"] }, id: { not: task.id }, status: { in: [...OPEN_STATUSES, "cancelled"] } }, select: { status: true, input: true } });
  const named = rows.map((r) => ({ cancelled: r.status === "cancelled", input: parseJson<{ unitIds?: unknown; mode?: unknown }>(r.input, {}) }));
  return {
    held: new Set(named.filter((r) => !r.cancelled && r.input.mode !== "gap" && r.input.mode !== "repair").flatMap((r) => unitsNamedBy(r.input))),
    stopped: new Set(named.filter((r) => r.cancelled && r.input.mode !== "gap" && r.input.mode !== "units").flatMap((r) => unitsNamedBy(r.input))),
  };
}

/** A task a retry revives (`concept-team-runs.ts › resumeRun`; the night re-queues a `failed` one). */
const DEAD_STATUSES: readonly string[] = ["failed", "cancelled", "skipped"];

/** The units a retry can still reach (`concept-team-runs.ts › resumeRun` flips `unbuilt` only for these): those of the failing units build
 *  and of the run's dead units builds. A timed-out chunk no longer counts for a unit whose own `:u<n>` build replied: the night skips that
 *  chunk (`team-night-upkeep.ts › knowledgeRetries`), and re-sent it may only time out again. */
async function retryableUnits(task: TaskRecord<BuilderTaskInput>): Promise<Set<string>> {
  const rows = await prisma.conceptTask.findMany({ where: { runId: task.runId, role: "builder" }, select: { id: true, key: true, status: true, error: true, input: true } });
  const replied = new Set(rows.filter((r) => r.status === "done").map((r) => r.key));
  const out = new Set<string>();
  for (const r of rows) {
    const own = r.id === task.id;
    if (!own && !DEAD_STATUSES.includes(r.status)) continue;
    const input: { mode?: string; unitIds?: string[] } = own ? task.input : parseJson(r.input, {});
    if (input.mode !== "units") continue;
    const split = r.error === TEAM_TASK_ERRORS.timeout && splitsOnTimeout({ role: "builder", key: r.key, input });
    (input.unitIds ?? []).forEach((id, i) => { if (!split || !replied.has(unitBuildKey(r.key, i))) out.add(id); });
  }
  return out;
}

/**
 * [credits-run review] A failed build past the settle (only a revived one): nothing else ends its units now, c2 may be over and no
 * reduce names them. A unit with a teachable fact on a T1 or T2 place gets its card (`concept-settle.ts › studiedUnitsOf`, the refill's
 * rule), unless a build or verify still open commits it. A unit a retry can reach (`retryableUnits`) and nothing studied — bare, library
 * facts only, facts dropped — is `unbuilt`, which keeps the night retry and „Nochmal bauen“: a card over a verified T3 fact would end them.
 * Any other unit a failed gap build names had its own build reply, so `unbuilt` would be a dead end: it ends as that gap's reduce and c2 end it.
 */
async function endUnitsAfterSettle(ctx: ReduceContext, task: TaskRecord<BuilderTaskInput>): Promise<{ unbuilt: number; cards: number }> {
  const unitIds = task.input.unitIds;
  const { held, stopped } = await unitHolds(task);
  const facts = await factRows(ctx.userId, unitIds);
  const studied = studiedUnitsOf(Object.fromEntries(facts.filter(teachableRow).map((f) => [f.id, f.tier as Tier])), facts);
  const retryable = await retryableUnits(task);
  const cards = await completeUnits(ctx, task.runId, unitIds.filter((id) => studied.includes(id) || !retryable.has(id)), stopped);
  const rest = unitIds.filter((id) => retryable.has(id) && !studied.includes(id) && !held.has(id));
  const res = rest.length ? await prisma.concept.updateMany({ where: { userId: ctx.userId, id: { in: rest }, buildState: "pending" }, data: { buildState: "unbuilt" } }) : { count: 0 };
  return { unbuilt: res.count, cards: cards.length };
}

/** A builder that failed after its attempts (book §5.2.5): its units without a stored fact are
 *  `unbuilt` („Karte noch nicht gebaut“, the night retries them); the rest waits for the settle.
 *  A failed repair leaves its unit to be built without the repaired facts — after the settle
 *  (group verify) the unit completes on what it has. [credits-run review] A unit another open build or verify names stays
 *  `pending` whichever of them ends first, so the reduce of the one that replies commits its card and the last to fail marks it;
 *  neither a gap build nor a repair holds one (`unitHolds`). Past the settle a units or gap build ends its units itself
 *  (`endUnitsAfterSettle`): a studied unit a gap build alone still held gets its card. [lane review] Before the settle a timed-out
 *  chunk leaves `pending` a unit whose own `:u<n>` build replied and no re-ask of it died, as a unit with facts: the settle closes it,
 *  where `unbuilt` would be a dead end — the night skips that chunk, and the own build did not fail. */
export async function builderFailed(ctx: ReduceContext, task: TaskRecord<BuilderTaskInput>): Promise<ReduceOutcome> {
  const input = task.input;
  if (input.mode === "gap") {
    return done([`gap build ${task.key} failed — its pages stay uncovered`], [], (await settleDone(task.runId)) ? await endUnitsAfterSettle(ctx, task) : {});
  }
  // [owner, 2026-10-19] A chunk that timed out (`splitsOnTimeout`: failed at its first timeout) is built again one task
  // per pending unit, its pages and room the unit's own (the chunk's deps, class and priority; two attempts each).
  const row = splitsOnTimeout(task) ? await prisma.conceptTask.findUnique({ where: { id: task.id }, select: { error: true } }) : null;
  const replied = new Set<string>();
  if (row?.error === TEAM_TASK_ERRORS.timeout) {
    const pending = (await uploadUnits(ctx.userId, uploadIdOf(ctx.run))).filter((u) => input.unitIds.includes(u.id) && u.buildState === "pending");
    const keyOf = (id: string) => unitBuildKey(task.key, input.unitIds.indexOf(id));
    // [bug sweep #51] Revived after its split, it splits only units without a build of their own (a taken key enqueues none):
    // one still open holds its unit, one that failed leaves it to the unbuilt rule below. [lane review] One that replied leaves
    // its unit to the settle, unless a re-ask of it (`:e1`, `:r1`) died: the night retries that re-ask, never this chunk.
    const builds = await prisma.conceptTask.findMany({ where: { runId: task.runId, key: { startsWith: `${task.key}:u` } }, select: { key: true, status: true } });
    const own = new Map(builds.map((t) => [t.key, t.status]));
    const reaskDied = (id: string) => builds.some((t) => t.key.startsWith(`${keyOf(id)}:`) && DEAD_STATUSES.includes(t.status));
    for (const u of pending) if (own.get(keyOf(u.id)) === "done" && !reaskDied(u.id)) replied.add(u.id);
    const split = pending.filter((u) => !own.has(keyOf(u.id))).map((u): NewTask<BuilderTaskInput> => ({
      ...planBuilderTasks([planUnitOf(u)])[0], key: keyOf(u.id), deps: task.deps, priorityClass: task.priorityClass, priority: task.priority, maxAttempts: 2,
    }));
    if (split.length) return { status: "degraded", followUps: split, warnings: [`${task.key} timed out — its ${split.length} unit(s) are built again one by one`] };
  }
  if (task.groupKey === GROUP.verify) {
    const committed = await completeUnits(ctx, task.runId, input.unitIds);
    return { status: "degraded", followUps: [], warnings: [`${task.key} failed — its unit completes without the repaired facts`], commits: { cards: committed.length } };
  }
  if (input.mode === "units" && (await settleDone(task.runId))) {
    const ended = await endUnitsAfterSettle(ctx, task);
    return { status: "degraded", followUps: [], warnings: [`${task.key} failed: ${ended.unbuilt} unit(s) unbuilt`], commits: ended };
  }
  const { held } = await unitHolds(task);
  const withFacts = new Set((await prisma.conceptFact.findMany({ where: { userId: ctx.userId, conceptId: { in: input.unitIds } }, select: { conceptId: true } })).map((f) => f.conceptId));
  const bare = input.unitIds.filter((id) => !withFacts.has(id) && !held.has(id) && !replied.has(id));
  const res = bare.length ? await prisma.concept.updateMany({ where: { userId: ctx.userId, id: { in: bare }, buildState: "pending" }, data: { buildState: "unbuilt" } }) : { count: 0 };
  return { status: "degraded", followUps: [], warnings: [`${task.key} failed: ${res.count} unit(s) unbuilt`], commits: { unbuilt: res.count } };
}
