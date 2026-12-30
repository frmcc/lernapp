/**
 * The coalesced verify batches a settle plans (P9b; FID-5, P9c): the anchored facts still without a verdict and the
 * builder contrasts whose sides both cite a kept fact (`contrastsToVerify`), through `concept-verify.ts ›
 * planBatchVerifyTasks` (`verifyBatches`). The upload's settle stage and a repair's late settle plan them
 * (`team-knowledge-settle.ts › runSettleStage`, `› settleLateBuild`). Split out of `team-knowledge-settle.ts` (its §2)
 * at the size cap (P9g). Suite: teamupload.
 */
import { prisma } from "@/lib/db";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import type { NewTask, ReduceContext, TaskRecord } from "@/lib/concepts/concept-team-types";
import { GROUP, verifyHalfKey } from "@/lib/concepts/concept-team-dag";
import { sortPages, type PageRef } from "@/lib/concepts/concept-knowledge";
import { batchCanaries, planBatchVerifyTasks, type VerifierTaskInput, type VerifyClaim, type VerifyContrast, type VerifyFact } from "@/lib/concepts/concept-verify";
import { keyedClaims, makeCanaries } from "@/lib/concepts/concept-verify-canaries";
import { definitionSetsOf, toVerifyFact, uploadState, type FactRow, type UploadState } from "@/lib/team/team-code-roles";

const idsOf = (text: string): string[] => {
  try { const v: unknown = JSON.parse(text); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};
/** Kept by the settle: a verify or his tap may still teach it. */
const KEPT: ReadonlySet<string> = new Set(["anchored", "verified", "figure_pending"]);
/** Canaries in the preview, or live with `canariesLive`. */
const canariesOn = (ctx: ReduceContext): boolean => CONCEPT_POLICY.team.canariesLive || ctx.run.input.canaries === true;

/**
 * The builder contrasts still to verify as derivations (basis `builder`: no verdict yet) between
 * units of the upload whose sides BOTH cite a kept fact — a side the card fills at unit completion
 * (`concept-graph-store.ts › fillContrastSides`) is no derivation yet, it stays a reasoning
 * partner. `onlyTaskId`: the contrasts one build wrote.
 */
export async function contrastsToVerify(userId: string, s: UploadState, onlyTaskId?: string): Promise<VerifyContrast[]> {
  const ids = s.units.map((u) => u.id);
  if (!ids.length) return [];
  const edges = await prisma.conceptEdge.findMany({
    where: {
      userId, type: "CONFUSED_WITH", origin: "builder", basis: "builder", status: { notIn: ["rejected", "removed"] },
      fromId: { in: ids }, toId: { in: ids }, ...(onlyTaskId ? { taskId: onlyTaskId } : {}),
    },
    orderBy: { createdAt: "asc" }, select: { id: true, fromId: true, toId: true, factIds: true },
  });
  const kept = new Map(s.facts.filter((f) => KEPT.has(f.status) && f.sourceId).map((f) => [f.id, f]));
  return edges.flatMap((e) => {
    const cited = idsOf(e.factIds).map((id) => kept.get(id)).filter((f): f is FactRow => !!f);
    if (!cited.some((f) => f.conceptId === e.fromId) || !cited.some((f) => f.conceptId === e.toId)) return [];
    return [{ id: e.id, unitIds: [e.fromId, e.toId], pages: sortPages(cited.map((f) => ({ sourceId: f.sourceId as string, page: f.page }))) }];
  });
}

/**
 * The coalesced verify calls after a settle (`verify:<prefix>:<j>`, group verify): the anchored
 * facts without a verdict (`onlyTaskId`: those of one build) and `contrasts`, with the canaries of
 * the preview or `canariesLive`. Without a class of its own, a batch that holds a Kern unit's fact
 * runs in the first-facts class and the rest in the upload's; `base` is the priority the batches
 * sit above (`UPLOAD_PRIORITY.verifyAbove`).
 */
export function verifyBatches(
  ctx: ReduceContext, s: UploadState, prefix: string, contrasts: readonly VerifyContrast[], o: { onlyTaskId?: string; base: number; priorityClass?: number },
): NewTask<VerifierTaskInput>[] {
  const mine = s.facts.filter((f) => f.status === "anchored" && !f.verifyTaskId && (!o.onlyTaskId || f.buildTaskId === o.onlyTaskId));
  const claimed = new Set(mine.map((f) => f.id));
  const lines = definitionSetsOf(s.facts);
  const tasks = planBatchVerifyTasks(prefix, mine.map((f) => toVerifyFact(f, s.unitById, s.pageByKey, lines)), contrasts, {
    group: GROUP.verify, priorityClass: o.priorityClass ?? PRIORITY_CLASS.upload, priority: o.base, canaries: canariesOn(ctx),
    others: s.facts.filter((f) => (f.status === "anchored" || f.status === "verified") && !claimed.has(f.id)).map((f) => toVerifyFact(f, s.unitById, s.pageByKey, lines)),
    pages: s.pages, names: s.names, language: ctx.language,
  });
  if (o.priorityClass !== undefined) return tasks;
  return tasks.map((t) => (t.input.unitIds.some((id) => s.unitById.get(id)?.kern) ? { ...t, priorityClass: PRIORITY_CLASS.uploadFirst } : t));
}

/**
 * [owner, 2026-10-19] The halves of a verify batch that timed out (`concept-team-dag.ts › splitsOnTimeout`): its claims
 * still to verify (a fact still anchored, a contrast without a verdict) in page order, `verifyHalfKey(key, 0)` the first
 * ⌈n/2⌉, `:h1` the rest, each with a batch's canaries for its size (`concept-verify.ts › batchCanaries`, seeded by its key),
 * its claims' units and pages, the batch's tier, group, class, priority and deps, two attempts. None for fewer than two
 * claims or a half's half (a claim's third deadline): those stay unverified (`team-knowledge-reducers.ts › verifierFailed`).
 */
export async function verifyHalves(ctx: ReduceContext, task: TaskRecord<VerifierTaskInput>): Promise<NewTask<VerifierTaskInput>[]> {
  if (/:h[01]:h[01]$/.test(task.key)) return [];
  const s = await uploadState(ctx.userId, ctx.run);
  const lines = definitionSetsOf(s.facts);
  const vf = (f: FactRow) => toVerifyFact(f, s.unitById, s.pageByKey, lines);
  const facts = new Map(s.facts.filter((f) => f.status === "anchored").map((f) => [f.id, vf(f)]));
  const contrasts = new Map((await contrastsToVerify(ctx.userId, s)).map((c) => [c.id, c]));
  const at = (p: PageRef): PageRef => ({ sourceId: p.sourceId, page: p.page });
  const pagesOf = (c: VerifyClaim): PageRef[] => {
    const f = c.factId ? facts.get(c.factId) : undefined;
    return f ? [at(f)] : (c.contrastId && contrasts.get(c.contrastId)?.pages) || [];
  };
  const open = task.input.claims.flatMap((c, i) => { const p = pagesOf(c)[0]; return p ? [{ c, i, p }] : []; })
    .sort((a, b) => a.p.sourceId.localeCompare(b.p.sourceId) || a.p.page - b.p.page || a.i - b.i).map((x) => x.c);
  if (open.length < 2) return [];
  const claimed = new Set(open.map((c) => c.factId));
  const others = s.facts.filter((f) => (f.status === "anchored" || f.status === "verified") && !claimed.has(f.id)).map(vf);
  const cut = Math.ceil(open.length / 2);
  return ([0, 1] as const).map((half): NewTask<VerifierTaskInput> => {
    const part = half ? open.slice(cut) : open.slice(0, cut), key = verifyHalfKey(task.key, half);
    const real = part.flatMap((c) => (c.factId ? [facts.get(c.factId) as VerifyFact] : []));
    const canaries = canariesOn(ctx) ? makeCanaries(real, { seed: key, count: batchCanaries(part.length), others, pages: s.pages, names: s.names, language: ctx.language }) : [];
    const imagePages = sortPages(real.filter((f) => f.anchorKind === "image").map(at));
    return {
      key, role: "verifier", tier: task.input.tier, groupKey: task.groupKey ?? GROUP.verify, deps: task.deps, priorityClass: task.priorityClass, priority: task.priority, maxAttempts: 2,
      input: {
        tier: task.input.tier, rerun: false, mode: "build", claims: keyedClaims(part.map((c) => (c.factId ? { factId: c.factId } : { contrastId: c.contrastId })), canaries, key),
        unitIds: [...new Set([...real.map((f) => f.unitId), ...part.flatMap((c) => (c.contrastId && contrasts.get(c.contrastId)?.unitIds) || [])])],
        pages: sortPages([...part.flatMap(pagesOf), ...canaries.map(at)]), ...(imagePages.length ? { imagePages } : {}),
      },
    };
  });
}
