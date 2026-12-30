/**
 * The prompt-shaped half of the Konzept-Lernen team engine's procedure author (docs/concepts-items.md, book §4.4
 * author_procedure, §4.6 „sheet“, §7.13, D60): `procedureIO` composes ONE call per Übungsblatt with its Musterlösung
 * (`src/lib/concepts/concept-team-dag.ts › sheetStart`) and parses its TASK blocks (`team-procedure-parse.ts`); its code
 * half is `src/lib/team/team-procedure-reducers.ts › procedureReducer`, which checks every copied number on its page.
 *
 * Everything goes out as material, each part behind its `concept_team_data` line: the SHEET — every page of the sheet
 * source in order, „[P<n>] “ + its text, then its table text (cells „ | “) —, the SOLUTION the same with „[Q<n>]“, then the
 * PROCEDURES the author may map a sub-task onto and the MODULE block (MODULE as the views name it, never a derived „S:“
 * code; LIMIT). PROCEDURES are the task's `procedureIds` still his — cardKind "Procedure", unmerged — in input order, each
 * „P<n>: <name> (VL n)“ with up to three of its verified when / formula / variant facts in card order; the keyMap holds
 * P<n> → concept id. Never an item, its key or an answer of his; markers inside the material are defused (`itemBlock`).
 * Both sources must be his and of their kind (sheet, solution): a missing one throws — the executor retries, then fails
 * the task. No `narrow`: one call reads the whole sheet pair, and a total miss gets the executor's one format reminder.
 *
 * `ProcedureReads` is the seam: suites pass rows of their own; `DB_PROCEDURE_READS` is the database's. Read-only, every
 * query scoped to the user.
 */
import { prisma } from "@/lib/db";
import { KIND_FACETS } from "@/lib/concepts/concept-facts";
import { moduleLabel } from "@/lib/concepts/concept-labels";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import { lectureNumberOf } from "@/lib/concepts/concept-team-view";
import type { ProcedureReply } from "@/lib/concepts/concept-item-types";
import type { ComposeContext, ComposedCall, ProcedureAuthorInput, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { composeTeamSystem, dataBlock, fieldLines, itemBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";
import { parseProcedureReply } from "@/lib/quiz/team-procedure-parse";

// SECTIONS (grep "^// §"):
//   §1 Reads · §2 Blocks · §3 Compose and the role IO

// §1 Reads

/** A source of the sheet pair as the composer reads it: its kind (sheet | solution), its pages, its module's name. */
export interface SheetSource { id: string; kind: string; pageCount: number; subjectMain: string }
/** A known procedure: its name, its lecture's number in the module („VL n“, `lectureNumberOf`) and its verified, unmuted
 *  facts of the facets `PROCEDURE_FACETS`, in card order (facet, then page, then the card's own order). */
export interface KnownProcedure { id: string; name: string; lectureNo: number | null; facts: { facet: string; text: string }[] }
export interface ProcedureReads {
  /** Those of `ids` that are his sources (any kind), in any order. */
  sources(userId: string, ids: readonly string[]): Promise<SheetSource[]>;
  /** Those of `ids` that are still his known procedures — cardKind "Procedure", not merged away — in any order. */
  procedures(userId: string, ids: readonly string[]): Promise<KnownProcedure[]>;
}

/** The facets a PROCEDURES line shows, in card order (`KIND_FACETS.Procedure`): when it fits, its formula, the lecture's variant. */
export const PROCEDURE_FACETS: readonly string[] = KIND_FACETS.Procedure.filter((f) => f === "when" || f === "formula" || f === "variant");
/** Facts a PROCEDURES line shows at most (book §7.13 „with their VARIANT facts“; the prompt's „bis zu drei geprüfte Fakten“). */
export const PROCEDURE_FACTS_MAX = 3;

/** The procedure author's reads against the database; every query scoped to the user. */
export const DB_PROCEDURE_READS: ProcedureReads = {
  async sources(userId, ids) {
    const want = [...new Set(ids)].filter(Boolean);
    if (!want.length) return [];
    return prisma.conceptSource.findMany({ where: { userId, id: { in: want } }, select: { id: true, kind: true, pageCount: true, subjectMain: true } });
  },
  async procedures(userId, ids) {
    const want = [...new Set(ids)].filter(Boolean);
    if (!want.length) return [];
    const rows = await prisma.concept.findMany({
      where: { userId, id: { in: want }, cardKind: "Procedure", mergedIntoId: null },
      select: { id: true, name: true, lecture: { select: { id: true, userId: true, uploadId: true, semester: true, subjectMain: true, createdAt: true, orderAt: true } } },
    });
    if (!rows.length) return [];
    const facts = await prisma.conceptFact.findMany({
      where: { userId, conceptId: { in: rows.map((r) => r.id) }, facet: { in: [...PROCEDURE_FACETS] }, status: "verified", muted: false },
      orderBy: [{ page: "asc" }, { ordinal: "asc" }, { id: "asc" }], select: { conceptId: true, facet: true, text: true },
    });
    const lectures = [...new Map(rows.map((r) => [r.lecture.id, r.lecture])).values()];
    const numbers = new Map(await Promise.all(lectures.map(async (l) => [l.id, await lectureNumberOf(l)] as const)));
    const rank = (facet: string) => PROCEDURE_FACETS.indexOf(facet);
    return rows.map((r) => ({
      id: r.id, name: r.name, lectureNo: numbers.get(r.lecture.id) ?? null,
      // Stable: within a facet the page order of the query stays (the typed card's facet rows, `renderTypedCard`).
      facts: facts.filter((f) => f.conceptId === r.id).sort((a, b) => rank(a.facet) - rank(b.facet)).map((f) => ({ facet: f.facet, text: f.text })),
    }));
  },
};

// §2 Blocks

const oneLine = (t: string) => t.replace(/\s+/g, " ").trim();
const pagesOf = (count: number) => Array.from({ length: Math.max(0, count) }, (_, i) => i + 1);

/** The author's LIMIT: the task's when it is a positive whole number, else `CONCEPT_POLICY.procedure.sheetTasks`. */
export function procedureLimit(limit: number | null | undefined): number {
  return typeof limit === "number" && Number.isInteger(limit) && limit > 0 ? limit : CONCEPT_POLICY.procedure.sheetTasks;
}

/** A procedure's facts for its PROCEDURES line, in card order: the first of each facet (when, formula, variant), then the
 *  next ones in card order, `PROCEDURE_FACTS_MAX` at most; a fact without text is left out. */
export function procedureFacts<T extends { facet: string; text: string }>(facts: readonly T[]): T[] {
  const live = facts.filter((f) => oneLine(f.text));
  const picked = new Set(live.filter((f, i) => live.findIndex((g) => g.facet === f.facet) === i).slice(0, PROCEDURE_FACTS_MAX));
  for (const f of live) if (picked.size < PROCEDURE_FACTS_MAX) picked.add(f);
  return live.filter((f) => picked.has(f));
}

/**
 * The PROCEDURES block's entries and their keys: the known ones among `procedureIds` in input order (each once; one no
 * longer known is left out), numbered P1 … in that order, each „P<n>: <name> (VL n)“ and its facts as „- “ lines. Every key
 * shown is written to `keyMap` (P<n> → concept id).
 */
export function procedureLines(procedureIds: readonly string[], known: readonly KnownProcedure[], keyMap: Record<string, string>): string[] {
  const byId = new Map(known.map((p) => [p.id, p]));
  return [...new Set(procedureIds)].flatMap((id) => byId.get(id) ?? []).map((p, i) => {
    const key = `P${i + 1}`;
    keyMap[key] = p.id;
    const head = `${key}: ${oneLine(p.name)}${p.lectureNo ? ` (VL ${p.lectureNo})` : ""}`;
    return [head, ...procedureFacts(p.facts).map((f) => `- ${oneLine(f.text)}`)].join("\n");
  });
}

/** One file of the pair as its SHEET or SOLUTION block holds it: page after page its mark („[P<n>]“ / „[Q<n>]“) with the
 *  page's text on the mark's line, then its table text; a page without text keeps its mark alone. */
async function filePages(ctx: Pick<ComposeContext, "pageTexts">, source: SheetSource, mark: "P" | "Q"): Promise<string> {
  const pages = pagesOf(source.pageCount);
  const texts = pages.length ? await ctx.pageTexts(source.id, pages) : new Map<number, { text: string; tableText: string }>();
  return pages.map((page) => {
    const t = texts.get(page);
    return [`[${mark}${page}] ${t?.text.trim() ?? ""}`.trim(), t?.tableText.trim() ?? ""].filter(Boolean).join("\n");
  }).join("\n\n");
}

// §3 Compose and the role IO

async function composeProcedure(reads: ProcedureReads, ctx: ComposeContext, task: TaskRecord<ProcedureAuthorInput>): Promise<ComposedCall> {
  const input = task.input, lang = ctx.language;
  const sources = await reads.sources(ctx.userId, [input.sheetSourceId, input.solutionSourceId]);
  const sheet = sources.find((s) => s.id === input.sheetSourceId && s.kind === "sheet");
  const solution = sources.find((s) => s.id === input.solutionSourceId && s.kind === "solution");
  if (!sheet || !solution) {
    const missing = [sheet ? "" : `das Übungsblatt ${input.sheetSourceId}`, solution ? "" : `die Musterlösung ${input.solutionSourceId}`].filter(Boolean);
    throw new Error(`author_procedure ${task.key}: ${missing.join(" und ")} ${missing.length > 1 ? "fehlen" : "fehlt"}`);
  }
  const [sheetText, solutionText, known] = await Promise.all([
    filePages(ctx, sheet, "P"), filePages(ctx, solution, "Q"), reads.procedures(ctx.userId, input.procedureIds ?? []),
  ]);
  const keyMap: Record<string, string> = {};
  const procedures = procedureLines(input.procedureIds ?? [], known, keyMap);
  const moduleBlock = itemBlock("MODULE", fieldLines([["MODULE", moduleLabel(input.moduleCode ?? "", sheet.subjectMain)], ["LIMIT", procedureLimit(input.limit)]]));
  const parts: TeamPart[] = [
    { text: dataBlock("page", itemBlock("SHEET", sheetText), lang) },
    { text: dataBlock("page", itemBlock("SOLUTION", solutionText), lang) },
    { text: dataBlock("concepts", `${itemBlock("PROCEDURES", procedures.join("\n") || "-")}\n${moduleBlock}`, lang) },
  ];
  return teamCall(composeTeamSystem(ROLE_STATIC.author_procedure.promptKeys, lang), withReminder(parts, ctx, "TASK", lang), keyMap);
}

/** The procedure author's IO over a set of reads (no `narrow`, see the header). */
export function procedureIOs(reads: ProcedureReads): TeamRoleIO<ProcedureAuthorInput, ProcedureReply> {
  return { compose: (ctx, task) => composeProcedure(reads, ctx, task), parse: (raw) => parseProcedureReply(raw) };
}

/** author_procedure (book §7.13): compose + parse; reducer `team-procedure-reducers.ts › procedureReducer`. */
export const procedureIO = procedureIOs(DB_PROCEDURE_READS);
