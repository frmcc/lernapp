// The linker's code half (book §5.2.5 „Linker“): a lecture's edges through the code checks into rows, then the lecture's
// build ends. Split from team-knowledge-reducers.ts at P9b (its size cap). Suite: teamupload.
import type { ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { readKeyMap } from "@/lib/concepts/concept-team-queue";
import { validateEdges } from "@/lib/concepts/concept-graph";
import { commitEdges, linkEdgeContext } from "@/lib/concepts/concept-graph-store";
import type { LinkerTaskInput } from "@/lib/quiz/team-knowledge-io";
import type { LinkerReply } from "@/lib/quiz/team-knowledge-parse";
import { outcome as done, settleLectures } from "@/lib/team/team-code-roles";

/**
 * The linker (IO `src/lib/quiz/team-knowledge-io.ts › linkerIO`) runs once a lecture's units have
 * their cards: its edges pass `src/lib/concepts/concept-graph.ts › validateEdges` (the dropped
 * ones counted by reason) and `concept-graph-store.ts › commitEdges` writes them; either way the
 * lecture's build ends (`team-code-roles.ts › settleLectures`). Idempotent: it exits once
 * `reducedAt` is set, and the edge writes are the store's.
 */

async function reduceLinkerTask(ctx: ReduceContext, task: TaskRecord<LinkerTaskInput>, parsed: LinkerReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const input = task.input;
  const keyMap = await readKeyMap(task.id);
  const checked = validateEdges(parsed.edges, await linkEdgeContext(ctx.userId, keyMap, input.nodeIds));
  const res = await commitEdges(ctx.userId, checked.edges.map((e) => ({
    fromId: e.fromId, toId: e.toId, type: e.type, basis: e.basis, origin: e.origin, status: e.status, feature: e.feature, prediction: e.prediction,
    why: e.why, factIds: e.factIds, sourceLectureId: input.lectureId, taskId: task.id,
  })));
  await settleLectures(ctx.userId, task.runId, [input.lectureId], task.id);
  const reasons = new Map<string, number>();
  for (const d of checked.dropped) reasons.set(d.reason, (reasons.get(d.reason) ?? 0) + 1);
  return done([...reasons].map(([r, n]) => `${n} edge(s) dropped: ${r}`), [], {
    edges: res.created, updated: res.updated, proposed: checked.edges.filter((e) => e.status === "proposed").length, dropped: checked.dropped.length,
  });
}

/** A linker that failed: no edges (the night retries once); the lecture's build still ends. */
async function linkerFailed(ctx: ReduceContext, task: TaskRecord<LinkerTaskInput>): Promise<ReduceOutcome> {
  await settleLectures(ctx.userId, task.runId, [task.input.lectureId], task.id);
  return { status: "degraded", followUps: [], warnings: [`${task.key} failed — no edges for now`] };
}

/** The Linker (book §5.2.5 „Linker“). IO `› linkerIO`. */
export const linkerReducer: TeamRoleReducer<LinkerTaskInput, LinkerReply> = { reduce: reduceLinkerTask, onFailed: linkerFailed };
