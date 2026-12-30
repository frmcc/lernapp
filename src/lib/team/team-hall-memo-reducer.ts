// The Hörsaal memo's code half (owner, 2026-10-19; docs/concepts-hall.md › "Step 2: Zum Merken"): a slide's reply held to
// its caps (`src/lib/concepts/lecture-hall-memo.ts › checkMemo`) and written onto its slide row — only while the run is the
// deck's current one (`src/lib/concepts/lecture-hall-memo-store.ts › recordHallMemo`). Suite: concepthallmemo.
import type { HallMemoInput, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { checkMemo, type HallMemoReply } from "@/lib/concepts/lecture-hall-memo";
import { recordHallMemo } from "@/lib/concepts/lecture-hall-memo-store";
import { outcome as done } from "@/lib/team/team-code-roles";

/** Code keeps the model's text as written, cutting only a runaway field (warned); a re-run writes the same again. No
 *  follow-up: every slide is its own task. */
async function reduceMemo(ctx: ReduceContext, task: TaskRecord<HallMemoInput>, parsed: HallMemoReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const memo = checkMemo(parsed);
  const warnings = memo.cut.map((f) => `page ${task.input.page}: ${f} cut to its cap`);
  const written = await recordHallMemo(ctx.userId, task.input.deckId, ctx.run.id, task.input.page, memo);
  if (!written) warnings.push("not the deck's current run — nothing written");
  return done(warnings, [], { memos: written ? 1 : 0, skip: written && memo.skip ? 1 : 0 });
}

/** A slide whose call failed for good stays without a memo; the others still run (no dependencies). */
async function memoFailed(_ctx: ReduceContext, task: TaskRecord<HallMemoInput>): Promise<ReduceOutcome> {
  return { status: "degraded", followUps: [], warnings: [`hall memo ${task.key} failed — slide ${task.input.page} stays without a memo`] };
}

/** The memo's reducer; its IO is `src/lib/quiz/team-hall-memo-io.ts › hallMemoIO`. */
export const hallMemoReducer: TeamRoleReducer<HallMemoInput, HallMemoReply> = { reduce: reduceMemo, onFailed: memoFailed };
