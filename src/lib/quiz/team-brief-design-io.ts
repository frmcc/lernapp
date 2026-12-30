/**
 * The prompt-shaped half of the brief director (owner, 2026-11-29; docs/concepts-brief.md):
 * `briefDesignIO` composes ONE flash call per lecture brief — FORMAT, MODULE, LECTURE, ARGUMENT, KERN and GOALS as the
 * Bibliothek stores them (`src/lib/concepts/concept-lecture-brief.ts › briefSourceOf`; no file, no slide) behind the
 * `concept_team_data` line — and parses its BRIEF block (HOOK, WHY, ARC, CLOSE, TONE). `lectureBriefFor` then sets those
 * fields into code's frame (`nlm_lecture_brief`): the instruction NotebookLM's short video or audio brief is made from.
 * What code keeps of a reply is the reducer twin's (`src/lib/team/team-brief-design-reducer.ts`).
 *
 * The system instruction comes only from the pair files (`ROLE_STATIC.brief_design.promptKeys` through `team-prompts.ts ›
 * composeTeamSystem`). The block is read by its fields, never by position; no raw-text fallback; no `:r1` (one block, so a
 * miss is a retry of the whole call).
 */
import { BRIEF_DESIGN, briefSourceOf, checkDesign, oneLineCut, type BriefDesign } from "@/lib/concepts/concept-lecture-brief";
import { countMarkers, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { BriefDesignInput, ComposeContext, ComposedCall, ParseResult, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { quizPromptsFor } from "@/lib/prompts/quiz-prompts";
import { composeTeamSystem, dataBlock, fieldLines, itemBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";

// SECTIONS (grep "^// §"):
//   §1 Compose · §2 Parse · §3 The frame · §4 The role IO

// §1 Compose

const numbered = (lines: readonly string[]): string => lines.map((l, i) => `${i + 1}) ${l}`).join("\n");

/** The direction call: the lecture's stored overview as one OVERVIEW block behind its data line. */
async function composeDesign(ctx: ComposeContext, task: TaskRecord<BriefDesignInput>): Promise<ComposedCall> {
  const lang = ctx.language;
  const src = await briefSourceOf(ctx.userId, task.input.briefId);
  if (!src) throw new Error(`Brief ${task.key}: Vorlesung oder Brief nicht gefunden`);
  const overview = fieldLines([
    ["FORMAT", src.format], ["MODULE", src.module || ctx.run.subjectMain], ["LECTURE", src.lecture],
    ["ARGUMENT", src.argument.length ? numbered(src.argument) : src.summary],
    ["KERN", src.kern.join(" · ")], ["GOALS", src.goals.length ? numbered(src.goals) : ""],
  ]);
  const parts: TeamPart[] = [{ text: dataBlock("overview", itemBlock("OVERVIEW", overview), lang) }];
  const system = composeTeamSystem(ROLE_STATIC.brief_design.promptKeys, lang, { MAX_WORDS: BRIEF_DESIGN.words });
  return teamCall(system, withReminder(parts, ctx, "BRIEF", lang));
}

// §2 Parse

const FIELDS = ["HOOK", "WHY", "ARC", "CLOSE", "TONE"];
const blank = (s: string | undefined) => !s || /^[-—–\s]*$/.test(s);
const text = (s: string | undefined): string => (blank(s) ? "" : (s as string).trim());

/**
 * A direction reply: one BRIEF block; a second is ignored (warned). Usable (`ok`) with a HOOK and one of WHY or ARC — a
 * brief needs its opening and something to carry it; a missing CLOSE or TONE only drops that line of the frame (warned).
 * Truncated: the block opened more often than closed.
 */
export function parseBriefDesignReply(raw: string): ParseResult<BriefDesign> {
  const warnings: string[] = [];
  const blocks = splitMarkedBlocks(raw, "BRIEF").map((b) => readFields(b, FIELDS));
  if (blocks.length > 1) warnings.push(`${blocks.length} BRIEF blocks, the first kept`);
  const first = blocks.find((f) => !blank(f.HOOK));
  if (blocks.length && !first) warnings.push("BRIEF without HOOK");
  const value: BriefDesign = { hook: text(first?.HOOK), why: text(first?.WHY), arc: text(first?.ARC), close: text(first?.CLOSE), tone: text(first?.TONE) };
  const ok = !!first && (!!value.why || !!value.arc);
  if (first && !ok) warnings.push("BRIEF without WHY and ARC");
  if (ok) for (const f of ["why", "arc", "close", "tone"] as const) if (!value[f]) warnings.push(`BRIEF without ${f.toUpperCase()}`);
  const truncated = countMarkers(raw, "BRIEF_START", true) > countMarkers(raw, "BRIEF_END", true);
  if (truncated) warnings.push("unclosed BRIEF block");
  return { ok, value, missingKeys: [], truncated, warnings };
}

// §3 The frame

/**
 * The instruction NotebookLM gets for one lecture brief: the language's half of `nlm_lecture_brief` ("english" → EN,
 * anything else DE) with the lecture, its module and the director's five fields set in, in one pass (a value is never
 * re-read as a placeholder); a line whose placeholder resolved empty is dropped — an inline "({{X}})" is cut instead.
 * Every value is held to its cap here (`concept-lecture-brief.ts › checkDesign`, the title and module too), so the whole
 * stays under `BRIEF_DESIGN.instructionsMax` and code's own lines („nichts dazuerfinden“, „Sprich Deutsch!“) are never
 * what a long reply cuts off.
 */
export function lectureBriefFor(design: BriefDesign, lecture: { lecture: string; module: string }, language: string | undefined): string {
  const d = checkDesign(design).design;
  const values: Record<string, string> = {
    LECTURE: oneLineCut(lecture.lecture, BRIEF_DESIGN.title), MODULE: oneLineCut(lecture.module, BRIEF_DESIGN.module), HOOK: d.hook, WHY: d.why, ARC: d.arc, CLOSE: d.close, TONE: d.tone,
  };
  const lines: string[] = [];
  for (let line of quizPromptsFor(language ?? "german").nlm_lecture_brief.split("\n")) {
    for (const key of Object.keys(values)) {
      if (values[key] || !line.includes(`{{${key}}}`)) continue;
      line = line.replace(new RegExp(`\\s*\\(\\{\\{${key}\\}\\}\\)`, "g"), "");
    }
    if ([...line.matchAll(/\{\{([A-Z]+)\}\}/g)].some((m) => !values[m[1]])) continue;
    lines.push(line.replace(/\{\{([A-Z]+)\}\}/g, (_m, key: string) => values[key] ?? ""));
  }
  return lines.join("\n");
}

// §4 The role IO

/** The brief director: compose + parse, no narrow. Registered in `src/lib/team/team-registry.ts › TEAM_ROLE_MODULES` with
 *  its reducer (`src/lib/team/team-brief-design-reducer.ts › briefDesignReducer`). */
export const briefDesignIO: TeamRoleIO<BriefDesignInput, BriefDesign> = {
  compose: (ctx, task) => composeDesign(ctx, task),
  parse: (raw) => parseBriefDesignReply(raw),
};
