// The reviser's code half and the merge's `resolve` (book §4.4 reviser, §4.6 „merge“, §5.2.5 „Reviser“, §7.6; P15): a
// part's reply is recorded on its task and read back by the run's `resolve`, which hands every part to the one merge writer
// `src/lib/concepts/concept-merge-apply.ts › applyMerge` — code decides, never a model. Suite: conceptgraphdb.
// SECTIONS (grep "^// §"):
//   §1 Replies as stored · §2 The reviser · §3 The merge's resolve
import { prisma } from "@/lib/db";
import type { ReviserReply } from "@/lib/concepts/concept-graph";
import { applyMerge, type MergeOutcome, type MergeReplyPart } from "@/lib/concepts/concept-merge-apply";
import { parseJson, readKeyMap } from "@/lib/concepts/concept-team-queue";
import type { ReduceContext, ReduceOutcome, ReviserTaskInput, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";

/**
 * A merge run (`concept-merge-store.ts › startMergeRun`, his „Zusammenführen“) holds one reviser task per part — none when
 * nothing new comes in or when a cut apply resumes, two when the facts do not fit one call — and a `resolve` that waits for
 * them (`onDepFail` "skip": a part that failed applies nothing).
 *   reviser   its reducer writes no row: the part's parsed reply and keyMap stay on its task (`parsed`, `keyMap`) and its
 *             counts go to the run view. A part that finally fails is degraded: the edge stays `accepted`, the run's
 *             `resolve` is skipped, and the night's `concept-merge-store.ts › retryMerges` starts the merge once more
 *             (`MERGE_RUNS_PER_DECISION` runs per decision of his), then offers it to him anew.
 *   resolve   `resolveMerge` reads the run's done reviser tasks — each part's reply read tolerantly, its keyMap, its part
 *             number — and calls `applyMerge` with the run's snapshot (`ConceptRun.input`). Applied or already applied → done
 *             with the writer's counts; an edge or an end gone, or an edge no longer accepted → done with a warning (nothing
 *             to apply, nothing to retry here). `applyMerge` is idempotent and resumable, so a repeat (stale recovery re-runs a
 *             code task) finds its work done.
 */

// §1 Replies as stored

type Entry = Record<string, unknown>;
const entries = (v: unknown): Entry[] => (Array.isArray(v) ? v.filter((x): x is Entry => !!x && typeof x === "object") : []);
const text = (v: unknown): string => (typeof v === "string" ? v : "");

/** A stored `parsed` read as a ReviserReply: missing lists are empty, an entry without both keys is left out (code's
 *  decision stands for its fact), a field of another type reads as "". */
export function reviserReplyOf(parsed: unknown): ReviserReply {
  const o: Entry = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Entry) : {};
  const pair = (x: Entry) => ({ newKey: text(x.newKey), oldKey: text(x.oldKey) });
  const keyed = <T extends { newKey: string; oldKey: string }>(x: T) => !!x.newKey && !!x.oldKey;
  return {
    refine: entries(o.refine).map((x) => ({ ...pair(x), note: text(x.note) })).filter(keyed),
    conflict: entries(o.conflict).map((x) => ({ ...pair(x), note: text(x.note) })).filter(keyed),
    distinct: entries(o.distinct).map((x) => ({ ...pair(x), difference: text(x.difference) })).filter(keyed),
  };
}

// §2 The reviser

/** Nothing to write: the reply waits on the task (`parsed`, `keyMap`) for the run's resolve; the counts go to the run view. */
async function reduceReviser(_ctx: ReduceContext, task: TaskRecord<ReviserTaskInput>, parsed: ReviserReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return { status: "done", followUps: [], warnings: [] };
  const reply = reviserReplyOf(parsed);
  return { status: "done", followUps: [], warnings: [], commits: { refine: reply.refine.length, conflict: reply.conflict.length, distinct: reply.distinct.length } };
}

/** A part that finally failed: nothing applied now; the edge stays accepted and the night retries the merge. */
async function reviserFailed(_ctx: ReduceContext, task: TaskRecord<ReviserTaskInput>): Promise<ReduceOutcome> {
  const part = task.input?.parts === 2 ? ` (part ${task.input.part ?? 1} of 2)` : "";
  return {
    status: "degraded", followUps: [],
    warnings: [`${task.key}${part} failed — the merge of edge ${task.input?.edgeId ?? "-"} applies nothing now; the edge stays accepted and the night retries it`],
  };
}

/** reviser: records the part's reply only (`resolveMerge` applies the merge); onFail degrade. */
export const reviserReducer: TeamRoleReducer<ReviserTaskInput, ReviserReply> = { reduce: reduceReviser, onFailed: reviserFailed };

// §3 The merge's resolve

/** The run's done reviser parts for `edgeId`, one per part number (the first by key), part 1 first. */
async function doneParts(runId: string, edgeId: string): Promise<MergeReplyPart[]> {
  const rows = await prisma.conceptTask.findMany({
    where: { runId, role: "reviser", status: "done" }, orderBy: { key: "asc" }, select: { id: true, input: true, parsed: true },
  });
  const byPart = new Map<number, MergeReplyPart>();
  for (const r of rows) {
    const input = parseJson<Partial<ReviserTaskInput>>(r.input, {});
    if (input.edgeId !== undefined && input.edgeId !== edgeId) continue;
    const part = input.part === 2 ? 2 : 1;
    if (byPart.has(part)) continue;
    byPart.set(part, { part, reply: reviserReplyOf(parseJson<unknown>(r.parsed, null)), keyMap: await readKeyMap(r.id) });
  }
  return [...byPart.values()].sort((a, b) => a.part - b.part);
}

/** The run view's counts of an applied merge: what moved and what the card took in (`kern` 1 when the target took the
 *  source's Kern), the parts read and whether the edge was applied before (`already`). */
export function mergeCommits(outcome: MergeOutcome, parts: number): Record<string, number> {
  const { added, duplicates, refined, conflicts, rows, items, sets, procedures, edges } = outcome;
  return {
    added, duplicates, refined, conflicts, rows, items, sets, procedures, edges, kern: outcome.kern ? 1 : 0, rev: outcome.rev ?? 0, parts,
    already: outcome.status === "already" ? 1 : 0,
  };
}

/**
 * `resolve` mode "merge" (team-resolve.ts): every done part of the run → `applyMerge(userId, run.input, parts, {taskId,
 * now})`. A run whose snapshot names another edge applies nothing (a warning). Applied or already → done with the
 * writer's counts (`mergeCommits`) and warnings; gone or state → done with a warning: nothing to apply ("state": the edge
 * is no longer accepted, or its ends stopped being mergeable and it went back to proposed for his tap; "gone": the snapshot,
 * the edge or an end is gone).
 */
export async function resolveMerge(ctx: ReduceContext, task: TaskRecord<unknown>, input: { mode: "merge"; edgeId: string }): Promise<ReduceOutcome> {
  const snapshotEdge = ctx.run.input?.edgeId;
  if (typeof snapshotEdge === "string" && snapshotEdge !== input.edgeId) {
    return { status: "done", followUps: [], warnings: [`resolve merge ${input.edgeId}: the run's snapshot is edge ${snapshotEdge} — nothing applied`], commits: {} };
  }
  const parts = await doneParts(task.runId, input.edgeId);
  const outcome = await applyMerge(ctx.userId, ctx.run.input, parts, { taskId: task.id, now: ctx.now });
  if (outcome.status === "gone" || outcome.status === "state") {
    const why = outcome.status === "gone" ? "the snapshot, the edge or one of its concepts is gone" : "the edge is no longer accepted or its ends are no longer mergeable";
    return { status: "done", followUps: [], warnings: [`resolve merge ${input.edgeId}: ${why} — nothing applied`, ...outcome.warnings], commits: { parts: parts.length } };
  }
  return { status: "done", followUps: [], warnings: [...outcome.warnings], commits: mergeCommits(outcome, parts.length) };
}
