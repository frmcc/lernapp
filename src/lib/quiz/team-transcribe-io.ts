/**
 * The prompt-shaped half of the Konzept-Lernen team engine's transcriber (decision (b) of
 * 2026-09-29, docs/concepts-team.md): `transcriberIO` composes ONE call from a task's picture-body
 * pages — MODULE, ATTACHED_PAGES and the cut PDF of exactly those pages behind the
 * `concept_team_data` line — and parses its reply into pages
 * (`src/lib/concepts/concept-transcribe.ts › TranscriberReply`); a reply that leaves pages out gets
 * ONE targeted `:r1` for them (a re-read group of a rejected part gets none, P9d). Whether a page's
 * transcript belongs to its page (the guard) and what code keeps of it (text-layer lines removed,
 * illegible marks counted) is `concept-transcribe.ts › checkTranscripts`, `› transcriptsOf`; the
 * reducer twin that stores the accepted transcripts and releases the builders is the team domain's.
 *
 * The system instruction comes only from the pair files (`ROLE_STATIC.transcriber.promptKeys`
 * through `team-prompts.ts › composeTeamSystem`). Blocks are matched by their PAGE field, never by
 * position; a reply whose PAGE fields all name positions of the attached PDF (1…n) instead of file
 * pages is mapped through ATTACHED_PAGES with a warning. Never a raw-text fallback.
 */
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, NewTask, ParseResult, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { countMarkers, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { ANCHOR_MAX_WORDS } from "@/lib/concepts/concept-anchor";
import { intsIn } from "@/lib/concepts/concept-knowledge";
import type { TranscribedPage, TranscriberReply, TranscriberTaskInput } from "@/lib/concepts/concept-transcribe";
import { composeTeamSystem, dataLine, fieldLines, pdfPart, teamCall, withReminder } from "@/lib/quiz/team-prompts";

// SECTIONS (grep "^// §"):
//   §1 Compose · §2 Parse · §3 The role IO

const pagesOf = (pages: readonly number[]): number[] => [...new Set(pages)].filter((p) => Number.isInteger(p) && p >= 1).sort((a, b) => a - b);

// §1 Compose

/**
 * The transcriber's call: MODULE (the run's subject, a reading aid), ATTACHED_PAGES (the file
 * pages in the PDF's order), the data line and the cut PDF of exactly those pages. A `:r1` shows
 * only the pages its task still asks for (its input is narrowed) and names them in the reminder.
 */
async function composeTranscriber(ctx: ComposeContext, task: TaskRecord<TranscriberTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language;
  const pages = pagesOf(task.input.pages);
  if (!pages.length) throw new Error(`Abschrift ${task.key}: keine Seiten im Auftrag`);
  const parts: TeamPart[] = [
    { text: fieldLines([["MODULE", ctx.run.subjectMain], ["ATTACHED_PAGES", pages.join(", ")]]) },
    { text: dataLine("page", lang) },
    pdfPart(await ctx.pdf(task.input.sourceId, pages)),
  ];
  return teamCall(composeTeamSystem(ROLE_STATIC.transcriber.promptKeys, lang, { ANCHOR_MAX_WORDS }), withReminder(parts, ctx, "TRANSCRIPT", lang));
}

// §2 Parse

const FIELDS = ["PAGE", "TEXT"];
/** A whole TEXT that says „nothing printed“ (the pair asks for „-“; models also write these). */
const NO_TEXT = new Set(["-", "—", "–", "keine", "kein text", "keiner", "nichts", "none", "no text", "n/a"]);
/** A line that is only Markdown left over (`***`, `___`, a code fence). */
const MARKDOWN_ONLY = /^[\s*_`]+$/;

/** TEXT as printed lines: trailing blanks cut, Markdown-only lines and the blank lines around the
 *  text dropped; „-“ (or a „nothing printed“ word, bracketed or not) → []. */
function textLines(text: string): string[] {
  const lines = text.split("\n").map((l) => l.replace(/\s+$/, "")).filter((l) => !MARKDOWN_ONLY.test(l));
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (!lines.length) return [];
  if (lines.length === 1 && NO_TEXT.has(lines[0].trim().replace(/^[([„“"]+|[)\]“”"]+$/g, "").trim().toLowerCase())) return [];
  return lines;
}

/** The pages a `:r1` asks again (the executor writes them into its input as `onlyKeys`). */
function onlyPagesOf(input: unknown): number[] | null {
  const keys = (input as { onlyKeys?: unknown } | null)?.onlyKeys;
  return Array.isArray(keys) && keys.length ? pagesOf(keys.flatMap((k) => intsIn(String(k)))) : null;
}

/**
 * A transcriber reply: one TRANSCRIPT block per page (PAGE, TEXT — TEXT runs to the block's end),
 * then SUMMARY (PAGES, advisory). A block is kept when its PAGE names a page the task asked for
 * (of several numbers in PAGE, the asked one: „1 (Dateiseite 7)“ → 7) and it has a TEXT field; a
 * repeated page keeps its first block. When every named page is a position of the attached PDF
 * (1 … the number of pages asked) and at least one of them is no asked page, the reply numbered
 * its blocks by position: ALL of them are mapped through ATTACHED_PAGES, never some (a position
 * that equals an asked file page would store one page's words under another). `missingKeys`
 * are the asked pages without a block (as page numbers), for ONE `:r1`. Truncated: a block opened
 * more often than closed, or no SUMMARY where one is owed (a `:r1` answers its pages only). Usable
 * (`ok`) with any kept block or a SUMMARY.
 */
export function parseTranscriberReply(raw: string, input: Pick<TranscriberTaskInput, "pages">): ParseResult<TranscriberReply> {
  const warnings: string[] = [];
  const only = onlyPagesOf(input);
  const asked = only ?? pagesOf(input.pages);
  const isAsked = new Set(asked);
  const blocks = splitMarkedBlocks(raw, "TRANSCRIPT").map((body) => {
    const f = readFields(body, FIELDS);
    const nums = intsIn(f.PAGE);
    return { nums, page: nums.find((n) => isAsked.has(n)) ?? nums[0] ?? null, text: f.TEXT };
  });
  const named = blocks.flatMap((b) => (b.page === null ? [] : [b.page]));
  const byPosition = named.length > 0 && named.every((p) => p >= 1 && p <= asked.length) && named.some((p) => !isAsked.has(p));
  if (byPosition) warnings.push("PAGE named positions in the attached PDF, mapped through ATTACHED_PAGES");
  const pages: TranscribedPage[] = [];
  for (const b of blocks) {
    if (b.page === null) { warnings.push("TRANSCRIPT without PAGE dropped"); continue; }
    const page = byPosition ? asked[b.page - 1] : b.page;
    if (!isAsked.has(page)) { warnings.push(`TRANSCRIPT for page ${b.page}: not asked, dropped`); continue; }
    if (pages.some((p) => p.page === page)) { warnings.push(`TRANSCRIPT for page ${page} repeated, the first kept`); continue; }
    if (b.text === undefined) { warnings.push(`TRANSCRIPT for page ${page} without TEXT dropped`); continue; }
    pages.push({ page, lines: textLines(b.text) });
  }
  pages.sort((a, b) => a.page - b.page);
  const summary = splitMarkedBlocks(raw, "SUMMARY").map((body) => readFields(body, ["PAGES"]))[0];
  const said = intsIn(summary?.PAGES)[0];
  if (said !== undefined && said !== pages.length) warnings.push(`SUMMARY PAGES ${said}, parsed ${pages.length}`);
  // in linear time (`concept-blocks.ts › countMarkers`; P14 visual-check recheck RC-03: the pattern was quadratic on a run of „=“)
  const open = ["TRANSCRIPT", "SUMMARY"].filter((n) => countMarkers(raw, `${n}_START`, true) > countMarkers(raw, `${n}_END`, true));
  if (open.length) warnings.push(`unclosed block: ${open.join(", ")}`);
  const noSummary = !summary && !only;
  if (noSummary) warnings.push("no SUMMARY block");
  const got = new Set(pages.map((p) => p.page));
  return {
    ok: pages.length > 0 || !!summary, value: { pages }, missingKeys: asked.filter((p) => !got.has(p)).map(String),
    truncated: open.length > 0 || noSummary, warnings,
  };
}

// §3 The role IO

/** The `:r1` of a transcriber task: the same task (key, role, tier, group, class) for the pages the
 *  reply left out; none when no asked page is missing, and none for a re-read group [P9d] (`split`,
 *  `concept-transcribe.ts › planRetranscribeTasks`: read once, its missing pages stay figure
 *  pages). The executor keys it `<key>:r1`. */
function narrowTranscriber(task: TaskRecord<TranscriberTaskInput>, missingKeys: string[]): NewTask<TranscriberTaskInput> | null {
  if (task.input.split) return null;
  const missing = new Set(missingKeys.flatMap((k) => intsIn(k)));
  const pages = pagesOf(task.input.pages).filter((p) => missing.has(p));
  if (!pages.length) return null;
  return {
    key: task.key, role: task.role, ...(task.tier ? { tier: task.tier } : {}), ...(task.groupKey ? { groupKey: task.groupKey } : {}),
    priorityClass: task.priorityClass, priority: task.priority, input: { ...task.input, pages },
  };
}

/** The transcriber (decision (b)): compose + parse + the `:r1` narrow. Registered in
 *  `src/lib/team/team-registry.ts › TEAM_ROLE_MODULES` with its reducer. */
export const transcriberIO: TeamRoleIO<TranscriberTaskInput, TranscriberReply> = {
  compose: (ctx, task) => composeTranscriber(ctx, task),
  parse: (raw, task) => parseTranscriberReply(raw, task.input),
  narrow: (task, missingKeys) => narrowTranscriber(task, missingKeys),
};
