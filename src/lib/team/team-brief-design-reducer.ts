// The brief director's code half (owner, 2026-11-29; docs/concepts-brief.md): a reply held to its caps
// (`src/lib/concepts/concept-lecture-brief.ts › checkDesign`), set into code's frame (`src/lib/quiz/team-brief-design-io.ts ›
// lectureBriefFor`) and written onto its brief row — only while that row still waits for a direction (`› recordBriefDesign`).
// The NotebookLM sweep then makes the brief; nothing here calls NotebookLM. Suite: conceptbrief.
import type { BriefDesignInput, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { briefSourceOf, checkDesign, failBriefDesign, recordBriefDesign, type BriefDesign } from "@/lib/concepts/concept-lecture-brief";
import { TEXT, say } from "@/lib/quiz/concept-nlm-text";
import { lectureBriefFor } from "@/lib/quiz/team-brief-design-io";
import { outcome as done } from "@/lib/team/team-code-roles";

/** The model's fields as written, cut only where one ran over its cap (warned); the instruction is code's frame around
 *  them. A re-run writes nothing: the row holds its direction already. No follow-up. */
async function reduceDesign(ctx: ReduceContext, task: TaskRecord<BriefDesignInput>, parsed: BriefDesign): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const src = await briefSourceOf(ctx.userId, task.input.briefId);
  if (!src) return done(["the brief or its lecture is gone — nothing written"], [], { briefs: 0 });
  const { design, cut } = checkDesign(parsed);
  const warnings = cut.map((f) => `${f} cut to its cap`);
  const written = await recordBriefDesign(ctx.userId, src.briefId, lectureBriefFor(design, { lecture: src.lecture, module: src.module }, ctx.language));
  if (!written) warnings.push("the brief no longer waits for a direction — nothing written");
  return done(warnings, [], { briefs: written ? 1 : 0 });
}

/** A direction that failed for good: its brief ends in a retryable error, never a brief made without one. */
async function designFailed(ctx: ReduceContext, task: TaskRecord<BriefDesignInput>): Promise<ReduceOutcome> {
  const ended = await failBriefDesign(ctx.userId, task.input.briefId, say(TEXT.noDesign, ctx.language === "english"));
  return { status: "degraded", followUps: [], warnings: [`brief direction ${task.key} failed — ${ended ? "its brief shows the error" : "its brief no longer waited"}`] };
}

/** The brief director's reducer; its IO is `src/lib/quiz/team-brief-design-io.ts › briefDesignIO`. */
export const briefDesignReducer: TeamRoleReducer<BriefDesignInput, BriefDesign> = { reduce: reduceDesign, onFailed: designFailed };
