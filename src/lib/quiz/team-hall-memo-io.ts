/**
 * The prompt-shaped half of the Hörsaal memo (docs/concepts-hall.md › "Step 2: Zum Merken"): `hallMemoIO` composes ONE
 * flash call per slide — DECK, MODULE and SLIDE („7 / 24“), the `concept_team_data` line and the slide itself, cut from the
 * deck's archived PDF as a one-page PDF — and parses its MEMO block (TEXT, PLAIN). What code keeps of a reply is the reducer
 * twin's (`src/lib/team/team-hall-memo-reducer.ts`, through `src/lib/concepts/lecture-hall-memo.ts › checkMemo`).
 *
 * The system instruction comes only from the pair files (`ROLE_STATIC.hall_memo.promptKeys` through `team-prompts.ts ›
 * composeTeamSystem`). The block is read by its fields, never by position; no raw-text fallback; no `:r1` (a call asks one
 * slide, so a miss is a retry of the whole call).
 */
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import { NothingToWriteError, type ComposeContext, type ComposedCall, type HallMemoInput, type ParseResult, type TaskRecord, type TeamPart, type TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { countMarkers, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { hallMemoDeckOf, hallSlidePdf } from "@/lib/concepts/lecture-hall-memo-store";
import type { HallMemoReply } from "@/lib/concepts/lecture-hall-memo";
import { composeTeamSystem, dataLine, fieldLines, pdfPart, teamCall, withReminder } from "@/lib/quiz/team-prompts";

// SECTIONS (grep "^// §"):
//   §1 Compose · §2 Parse · §3 The role IO

// §1 Compose

/** The memo call: DECK, MODULE, SLIDE, then the data line and the one-page PDF of the task's slide. */
async function composeMemo(ctx: ComposeContext, task: TaskRecord<HallMemoInput>): Promise<ComposedCall> {
  // switched off with memos still queued: each ends here, before its call and for good („Nochmal versuchen“ asks again)
  if (!CONCEPT_POLICY.hall.on) throw new NothingToWriteError(`Hörsaal ${task.key}: zurzeit ausgeschaltet`);
  const lang = ctx.language;
  const deck = await hallMemoDeckOf(ctx.userId, task.input.deckId);
  if (!deck) throw new Error(`Hörsaal ${task.key}: Foliensatz nicht gefunden`);
  const page = task.input.page;
  if (!Number.isInteger(page) || page < 1 || page > deck.pageCount) throw new Error(`Hörsaal ${task.key}: Folie ${page} gibt es nicht`);
  const parts: TeamPart[] = [
    { text: fieldLines([["DECK", deck.title], ["MODULE", deck.module || ctx.run.subjectMain], ["SLIDE", `${page} / ${deck.pageCount}`]]) },
    { text: dataLine("page", lang) },
    pdfPart(await hallSlidePdf(deck.archiveUrl, page)),
  ];
  const system = composeTeamSystem(ROLE_STATIC.hall_memo.promptKeys, lang, { MAX_WORDS: CONCEPT_POLICY.hall.memoWords });
  return teamCall(system, withReminder(parts, ctx, "MEMO", lang));
}

// §2 Parse

const FIELDS = ["TEXT", "PLAIN"];

/**
 * A memo reply: one MEMO block (TEXT, PLAIN — TEXT runs to PLAIN, so a memo of several lines stays whole); a second block
 * is ignored (warned). Usable (`ok`) with a TEXT field — „—“ is an answer too, the slide has nothing to remember. Truncated:
 * the block opened more often than closed.
 */
export function parseHallMemoReply(raw: string): ParseResult<HallMemoReply> {
  const warnings: string[] = [];
  const blocks = splitMarkedBlocks(raw, "MEMO").map((b) => readFields(b, FIELDS));
  if (blocks.length > 1) warnings.push(`${blocks.length} MEMO blocks, the first kept`);
  const first = blocks.find((f) => "TEXT" in f);
  if (blocks.length && !first) warnings.push("MEMO without TEXT");
  const truncated = countMarkers(raw, "MEMO_START", true) > countMarkers(raw, "MEMO_END", true);
  if (truncated) warnings.push("unclosed MEMO block");
  return { ok: !!first, value: { text: first?.TEXT ?? "", plain: first?.PLAIN ?? "" }, missingKeys: [], truncated, warnings };
}

// §3 The role IO

/** The memo role: compose + parse, no narrow. Registered in `src/lib/team/team-registry.ts › TEAM_ROLE_MODULES` with its
 *  reducer (`src/lib/team/team-hall-memo-reducer.ts › hallMemoReducer`). */
export const hallMemoIO: TeamRoleIO<HallMemoInput, HallMemoReply> = {
  compose: (ctx, task) => composeMemo(ctx, task),
  parse: (raw) => parseHallMemoReply(raw),
};
