/**
 * The prompt-shaped half of the Konzept-Lernen team engine's goal reader (owner, 2026-10-15; docs/concepts-team-upload.md
 * › "Lernziele"): `goalsIO` composes ONE flash call over the upload's slide text — MODULE, then every page with text as a
 * `<<<PAGE n>>>` block behind the `concept_team_data` line, while the call fits one command line — and parses its reply
 * into the objectives and check questions the slides print (`parseGoalsReply`); its system is concept_goals +
 * concept_grounding, as every knowledge role's (the source binding carries the language rule). What code keeps of them is
 * the reducer twin's (`src/lib/team/team-goals-reducer.ts`, through `src/lib/concepts/concept-goals.ts › verifyGoals`).
 *
 * The readers get the kept goals as LECTURER_GOALS (`goalLines`, composed by `team-knowledge-io.ts › readerIO`). The
 * system instruction comes only from the pair files (`ROLE_STATIC.goal_reader.promptKeys` through `team-prompts.ts ›
 * composeTeamSystem`). Blocks are read by their fields, never by position; no raw-text fallback; no `:r1` (a missing goal
 * has no key to ask for — the call reads the whole upload once).
 */
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, ParseResult, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { countMarkers, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { intsIn } from "@/lib/concepts/concept-knowledge";
import { ANCHOR_MAX_WORDS } from "@/lib/concepts/concept-anchor";
import type { GoalsReply, GoalsTaskInput, LecturerGoal } from "@/lib/concepts/concept-goals";
import { argvBudget, composeTeamSystem, fieldLines, teamCall, withReminder } from "@/lib/quiz/team-prompts";
import { pageBlock, range } from "@/lib/quiz/team-page-blocks";

// SECTIONS (grep "^// §"):
//   §1 Compose · §2 Parse · §3 The readers' block · §4 The role IO

// §1 Compose

/** A composed goal reader call, with what the command line left out (the IO logs it; suites read it). */
export type GoalsCall = ComposedCall & { warnings: string[] };

/**
 * The goal reader's call: MODULE, then the upload's pages with text in upload order (FILE when it has several files), each
 * as the builders see a page; a page without text says nothing and is left out. Pages go while the call fits one command
 * line (`team-prompts.ts › argvBudget`); the rest is left out, warned (a lecture deck is far below; a book-sized upload
 * keeps its first pages, where objectives stand).
 */
export async function composeGoals(ctx: ComposeContext, task: TaskRecord<GoalsTaskInput>): Promise<GoalsCall> {
  const lang = ctx.language;
  const sources = task.input.sources;
  if (!sources.length) throw new Error(`Lernziele ${task.key}: keine Datei im Auftrag`);
  const parts: TeamPart[] = [{ text: fieldLines([["MODULE", ctx.run.subjectMain]]) }];
  const system = composeTeamSystem(ROLE_STATIC.goal_reader.promptKeys, lang, { ANCHOR_MAX_WORDS });
  const budget = argvBudget(system, withReminder(parts, ctx, "SUMMARY", lang));
  for (const s of sources) {
    if (budget.full) { budget.skip(s.pageCount); continue; }
    const texts = await ctx.pageTexts(s.sourceId, range(1, s.pageCount));
    for (const page of range(1, s.pageCount)) {
      const t = texts.get(page);
      if (!t?.text.trim() && !t?.tableText.trim()) continue;
      const block = pageBlock({ sourceId: s.sourceId, page }, t, lang, sources.length > 1 ? { file: s.name || `${sources.indexOf(s) + 1}` } : {});
      if (budget.fits(block)) parts.push({ text: block });
    }
  }
  return { ...teamCall(system, withReminder(parts, ctx, "SUMMARY", lang)), warnings: budget.warnings() };
}

// §2 Parse

const OBJECTIVE_FIELDS = ["PAGE", "TEXT"];
const QUESTION_FIELDS = ["PAGE", "QUESTION", "ANSWER", "ANSWER_PAGE"];
const SUMMARY_FIELDS = ["OBJECTIVES", "QUESTIONS"];
const firstInt = (v: string | undefined): number | null => intsIn(v ?? "")[0] ?? null;

/**
 * A goal reader reply: OBJECTIVE blocks (PAGE, TEXT), QUESTION blocks (PAGE, QUESTION, ANSWER, ANSWER_PAGE), SUMMARY
 * (OBJECTIVES, QUESTIONS — advisory). A block without its text is dropped; „-“ as ANSWER is none. Usable (`ok`) with any
 * kept block or a SUMMARY („the slides state none“ is an answer). Truncated: a block opened more often than closed, or no
 * SUMMARY.
 */
export function parseGoalsReply(raw: string): ParseResult<GoalsReply> {
  const warnings: string[] = [];
  const objectives = splitMarkedBlocks(raw, "OBJECTIVE").map((b) => readFields(b, OBJECTIVE_FIELDS)).flatMap((f) => {
    if (!f.TEXT?.trim()) { warnings.push("OBJECTIVE without TEXT dropped"); return []; }
    return [{ page: firstInt(f.PAGE), text: f.TEXT.trim() }];
  });
  const questions = splitMarkedBlocks(raw, "QUESTION").map((b) => readFields(b, QUESTION_FIELDS)).flatMap((f) => {
    if (!f.QUESTION?.trim()) { warnings.push("QUESTION without QUESTION dropped"); return []; }
    const answer = (f.ANSWER ?? "").trim();
    return [{ page: firstInt(f.PAGE), question: f.QUESTION.trim(), answer: answer === "-" ? "" : answer, answerPage: firstInt(f.ANSWER_PAGE) }];
  });
  const summary = splitMarkedBlocks(raw, "SUMMARY").map((b) => readFields(b, SUMMARY_FIELDS))[0];
  for (const [field, n] of [["OBJECTIVES", objectives.length], ["QUESTIONS", questions.length]] as const) {
    const said = firstInt(summary?.[field]);
    if (said !== null && said !== n) warnings.push(`SUMMARY ${field} ${said}, parsed ${n}`);
  }
  const open = ["OBJECTIVE", "QUESTION", "SUMMARY"].filter((n) => countMarkers(raw, `${n}_START`, true) > countMarkers(raw, `${n}_END`, true));
  if (open.length) warnings.push(`unclosed block: ${open.join(", ")}`);
  if (!summary) warnings.push("no SUMMARY block");
  return {
    ok: objectives.length + questions.length > 0 || !!summary, value: { objectives, questions }, missingKeys: [],
    truncated: open.length > 0 || !summary, warnings,
  };
}

// §3 The readers' block

/**
 * The LECTURER_GOALS lines a reader part gets (the whole upload's, whatever part it reads): one line per goal, its key,
 * its file page and its text; a question's printed answer after „→“ with its page when it stands elsewhere.
 * „O1 · S. 3 · Sie können …“ · „Q1 · S. 19 · Welcher Begriff …? → Reifung (S. 20)“.
 */
export function goalLines(goals: readonly LecturerGoal[], language: string): string {
  const p = language === "english" ? "p." : "S.";
  return goals.map((g) => {
    const answer = g.answer ? ` → ${g.answer}${g.answerPage !== null && g.answerPage !== g.page ? ` (${p} ${g.answerPage})` : ""}` : "";
    return `${g.key} · ${p} ${g.page} · ${g.text}${answer}`;
  }).join("\n");
}

// §4 The role IO

/** The goal reader: compose + parse, no narrow. Registered in `src/lib/team/team-registry.ts › TEAM_ROLE_MODULES` with its
 *  reducer (`src/lib/team/team-goals-reducer.ts › goalsReducer`). What the command line left out goes to the log. */
export const goalsIO: TeamRoleIO<GoalsTaskInput, GoalsReply> = {
  async compose(ctx, task) {
    const { warnings, ...call } = await composeGoals(ctx, task);
    for (const w of warnings) console.warn(`[team] goals ${task.input.uploadId}: ${w}`);
    return call;
  },
  parse: (raw) => parseGoalsReply(raw),
};
