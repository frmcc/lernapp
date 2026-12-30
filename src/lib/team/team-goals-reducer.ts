// The goal reader's code half (owner, 2026-10-15; docs/concepts-team-upload.md › "Lernziele"): the reply's objectives and
// check questions checked against the upload's own slide text — only what stands there verbatim is kept
// (`src/lib/concepts/concept-goals.ts › verifyGoals`) — and recorded once into the run's summary
// (`src/lib/concepts/concept-goal-store.ts › recordRunGoals`), where the readers that wait for this task read them.
// [owner, 2026-11-17] In a deck row's run („Prüffragen der Folien nachlesen“, `task.input.attach`) the verified check
// questions go to `src/lib/concepts/concept-attach-deck.ts › deckQuestionsRead`, and the two attach passes follow.
// Suites: teamgoals (pure and store), teamupload, conceptattachdb (the deck row).
import type { ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { deckQuestionsRead } from "@/lib/concepts/concept-attach-deck";
import { verifyGoals, type GoalsReply, type GoalsTaskInput } from "@/lib/concepts/concept-goals";
import { recordRunGoals } from "@/lib/concepts/concept-goal-store";
import { uploadPages } from "@/lib/concepts/concept-upload-store";
import { outcome as done } from "@/lib/team/team-code-roles";

/**
 * Code checks, the model only proposes: every objective and question is looked up on the upload's pages, a text found
 * nowhere is dropped (warned), an answer kept only where it stands. The kept goals — none is an answer too — are recorded
 * once; a re-run of this reduce records nothing new. No follow-up at an upload: the readers already wait for this task.
 * A deck row's run: the questions become its page and its two attach passes follow.
 */
async function reduceGoals(ctx: ReduceContext, task: TaskRecord<GoalsTaskInput>, parsed: GoalsReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return done();
  const pages = await uploadPages(ctx.userId, task.input.uploadId);
  const { goals, warnings } = verifyGoals(parsed, pages);
  const held = await recordRunGoals(ctx.run.id, goals);
  if (!held) warnings.push("goals not recorded (the run is gone or its summary kept changing) — the readers go without them");
  const objectives = (held ?? []).filter((g) => g.kind === "objective").length;
  const counts = { objectives, questions: (held ?? []).length - objectives, dropped: parsed.objectives.length + parsed.questions.length - goals.length };
  if (!task.input.attach) return done(warnings, [], counts);
  const deck = await deckQuestionsRead(ctx.userId, task.input.attach, goals);
  return done([...warnings, ...deck.warnings], deck.followUps, { ...counts, questions: deck.questions });
}

/** A goal reader that failed for good leaves nothing behind: its readers run without LECTURER_GOALS (`onDepFail` "run"),
 *  the upload as before the goal reader; the run settles degraded like any run with a failed task. */
async function goalsFailed(_ctx: ReduceContext, task: TaskRecord<GoalsTaskInput>): Promise<ReduceOutcome> {
  return { status: "degraded", followUps: [], warnings: [`goal reader ${task.key} failed — the readers run without the lecturer's goals`] };
}

/** The goal reader's reducer; its IO is `src/lib/quiz/team-goals-io.ts › goalsIO`. */
export const goalsReducer: TeamRoleReducer<GoalsTaskInput, GoalsReply> = { reduce: reduceGoals, onFailed: goalsFailed };
