/**
 * The prompt-shaped half of the Konzept-Lernen team engine's knowledge roles (docs/concepts-team.md,
 * book §4.4, §4.9): `readerIO`, `builderIO`, `verifierIO` and `linkerIO` compose one call from the
 * task's refs and the current database and parse its reply (`team-knowledge-parse.ts`); their reducer
 * twins (`team-knowledge-reducers.ts`, the linker's `team-linker-reducer.ts`) join in `team-registry.ts`.
 *
 * The system instruction comes only from the pair files (`ROLE_STATIC[role].promptKeys` through
 * `team-prompts.ts › composeTeamSystem`, the knowledge placeholders from `CONCEPT_POLICY` and the
 * run's `UploadRunCaps`); every page, index, note, record and concept block goes out behind the
 * `concept_team_data` line, its markers defused. Call-local keys are deterministic and saved as
 * the task's `keyMap` — U1… by position in the task's unit list (a unit deleted since keeps its
 * number but gets no entry), then the upload's other units; T1… per topic lecture; F1… per repair
 * record or linker fact; N1…/C1… per linker node and candidate — so a `:r1` retry of the same
 * input shows the same keys. The DB reads sit behind `team-knowledge-reads.ts › KnowledgeReads`;
 * page text and cut PDFs come from the ComposeContext.
 */
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, NewTask, RunRecord, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { PROCEDURE_VARIANTS } from "@/lib/concepts/concept-facts";
import { TWO_Q_CAP } from "@/lib/concepts/concept-ladder";
import { ANCHOR_MAX_WORDS } from "@/lib/concepts/concept-anchor";
import { hasPhrase, normalizeDe } from "@/lib/concepts/concept-normalize";
import { MAX_UNITS } from "@/lib/concepts/concept-reader-join";
import { claimTextOf, type VerifierTaskInput } from "@/lib/concepts/concept-verify";
import { EDGES_PER_NODE } from "@/lib/concepts/concept-graph";
import { GAP_PAGE_ROOM_MAX } from "@/lib/concepts/concept-settle";
import { pageKey, sortPages, upperKey, type BuilderReply, type BuilderTaskInput, type PageRef, type ReaderReply } from "@/lib/concepts/concept-knowledge";
import { argvBudget, composeTeamSystem, dataBlock, dataLine, fieldLines, inputBlock, pdfPart, teamCall, withReminder } from "@/lib/quiz/team-prompts";
import {
  parseBuilderReply, parseLinkerReply, parseReaderReply, parseVerifierReply, type LinkerReply, type VerifierReply,
} from "@/lib/quiz/team-knowledge-parse";
import { DB_KNOWLEDGE_READS, type ContrastRow, type FactRow, type KnowledgeReads, type NodeRow, type UnitRow } from "@/lib/quiz/team-knowledge-reads";
import { unitLine, unwrittenLines } from "@/lib/quiz/team-knowledge-lines";
import { fileNames, pageBlock, range, textsOf, type PageText } from "@/lib/quiz/team-page-blocks";
import { goalLines } from "@/lib/quiz/team-goals-io";

// SECTIONS (grep "^// §"):
//   §1 Inputs and placeholders · §2 Reader and builder · §3 Verifier and linker · §4 The role IO

// §1 Inputs and placeholders

/** A reader task's input (`concept-team-dag.ts › uploadStart`, the join's `rest` part, a backfill). */
export interface ReaderTaskInput { uploadId: string; sourceId: string; pages: [number, number]; part: number; parts: number; mode: "new" | "rest" | "backfill"; lectureId?: string }
/** A linker task's input: a lecture's built units and the candidates code picked (`concept-graph.ts › pickLinkCandidates`). */
export interface LinkerTaskInput { lectureId: string; nodeIds: string[]; candidateIds: string[]; mode: "lecture" | "cross" }

/** Figure or textless pages one builder call attaches as a cut PDF. */
export const BUILD_FIGURE_PAGES = 6;

/**
 * The caps of an upload (or an import's backfill) in its run input — the contract between the
 * run's creator and every reader of the caps (P3c errata 2–3). The creator (P6
 * `concept-team-upload.ts › runTeamUpload`, P11's import) writes, once, into `ConceptRun.input`:
 * `kernCap` = `concept-policy.ts › kernCapOf(AppConfig.conceptKernCap, CONCEPT_POLICY.kern,
 * weekdayBudgetOf(the upload's 7 days))` and `t1Cap` = `› t1CapOf(…)` (non-core T1 facts only);
 * [P3d] `fullSlots` = `› fullSlotsOf(…)` (depth-4 Kern) and `t2Spaced` = `› factRoleOf("T2", …)`
 * is "spaced", both by the upload's minutes per upload (a run without them: 0, sweeps).
 * [P9b] `contentPages` = the upload's content pages (`concept-pages.ts › contentPagesOf`, summed
 * over its files, at intake): `t1Cap` split the week's T1 budget by them, the T3 and figure caps
 * (`concept-knowledge.ts › factCapsOf`) scale with them, and later uploads read them back as the
 * weekly page rate (`concept-policy.ts › pagesPerWeekOf`); null for a run made before P9b. [P9b
 * review] `t2Cap` = `› t2CapOf(…)`, the T2 facts by the same pages ({T2_FACT_CAP}, the settle);
 * null for an older run (then `facts.t2PerLecture`).
 * The Reader's {KERN_CAP} / {T1_FACT_CAP} and the reader reducer's `reduceReader` ctx.kernCap both
 * read them through `uploadCapsOf`, so the prompt and the join never disagree.
 */
export interface UploadRunCaps { kernCap: number; t1Cap: number; fullSlots: number; t2Spaced: boolean; contentPages: number | null; t2Cap: number | null }

/** The run's `UploadRunCaps`, or null when its input lacks them (then `composeReader` refuses rather
 *  than quote a default); `contentPages` below 1 or absent → null, `t2Cap` below 0 or absent → null. */
export function uploadCapsOf(run: Pick<RunRecord, "input">): UploadRunCaps | null {
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);
  const kernCap = num(run.input.kernCap), t1Cap = num(run.input.t1Cap), fullSlots = Math.max(0, num(run.input.fullSlots) ?? 0);
  const pages = num(run.input.contentPages), contentPages = pages !== null && pages >= 1 ? pages : null;
  const t2 = num(run.input.t2Cap), t2Cap = t2 !== null && t2 >= 0 ? t2 : null;
  return kernCap !== null && kernCap >= 1 && t1Cap !== null && t1Cap >= 0 ? { kernCap, t1Cap, fullSlots, t2Spaced: run.input.t2Spaced === true, contentPages, t2Cap } : null;
}

/** Every knowledge placeholder; formatPrompt fills the ones a pair has. {KERN_CAP} and
 *  {T1_FACT_CAP} only from the run's `UploadRunCaps` — a run without them leaves the Reader's
 *  placeholders unfilled, which `composeTeamSystem` refuses. [P9b Must 1c] A builder call's room
 *  (`BuilderTaskInput.room`, `concept-settle.ts › builderRoomOf`) replaces the policy's caps in
 *  {FACT_CAP_CALL}, {FACTS_PER_KERN} and {FACTS_PER_UNIT}: what its units may still take; [P9e Must 6] a gap
 *  call's room per page (`concept-settle.ts › gapRoomOf`) fills {FACTS_PER_GAP_PAGE}, else its maximum. */
export function knowledgePlaceholders(run: Pick<RunRecord, "input">, room?: BuilderTaskInput["room"]): Record<string, string | number> {
  const f = CONCEPT_POLICY.facts;
  const caps = uploadCapsOf(run);
  return {
    ANCHOR_MAX_WORDS, MAX_UNITS, TWO_Q_CAP, ...(caps ? { KERN_CAP: caps.kernCap, T1_FACT_CAP: caps.t1Cap } : {}), T2_FACT_CAP: caps?.t2Cap ?? f.t2PerLecture,
    FACT_CAP_CALL: room?.call ?? f.perBuilderCall, FACTS_PER_KERN: room?.perKern ?? f.perKernUnit, FACTS_PER_UNIT: room?.perUnit ?? f.perUnit,
    FACTS_PER_GAP_PAGE: room?.perPage ?? GAP_PAGE_ROOM_MAX,
    FIGURE_FACT_CAP: f.figureFactsPerLecture, EDGES_PER_NODE, VARIANT_KEYS: Object.entries(PROCEDURE_VARIANTS).map(([k, v]) => `${k} = ${v.join(" | ")}`).join("; "),
  };
}

// §2 Reader and builder

/**
 * Reader: MODULE, MODULE_CODE, LECTURE_TITLE and PART („31–60 / 64“: the file pages this part
 * holds), STUDENT_NOTE (his module profile's note, when there is one), LECTURER_GOALS (the lecturer's verified
 * objectives and check questions of the whole upload, `team-goals-io.ts › goalLines`), PAGE_INDEX (file position,
 * printed label, title, words, flags), EXISTING (backfill), then the part as a cut PDF whose first
 * page is the part's first file page — or, for a .docx, its pages inline while the call fits one command line
 * (`team-prompts.ts › argvBudget`): PART and PAGE_INDEX then end at the last page sent, the join's `rest` part reads on.
 */
async function composeReader(reads: KnowledgeReads, ctx: ComposeContext, task: TaskRecord<ReaderTaskInput>): Promise<ComposedCall> {
  const input = task.input;
  const lang = ctx.language;
  if (!uploadCapsOf(ctx.run)) throw new Error(`Lauf ${ctx.run.id}: kernCap/t1Cap fehlen im Lauf-Input (UploadRunCaps) — der Leser nennt keinen Standard-Deckel`);
  const [source] = await reads.sources(ctx.userId, [input.sourceId]);
  if (!source) throw new Error(`Quelle ${input.sourceId} nicht gefunden`);
  const from = Math.max(1, Math.min(...input.pages)), to = Math.min(source.pageCount, Math.max(...input.pages));
  const refs = range(from, to).map((page) => ({ sourceId: source.id, page }));
  const [lecture, pages] = await Promise.all([
    reads.lecture(ctx.userId, ctx.run, { sourceId: source.id, lectureId: input.lectureId, backfill: input.mode === "backfill" }),
    reads.pages(ctx.userId, refs),
  ]);
  /** The fields and blocks before the pages, PART ending at `last` and PAGE_INDEX over the pages `shown`. */
  const head = (last: number, shown: typeof pages): TeamPart[] => {
    const parts: TeamPart[] = [{
      text: fieldLines([["MODULE", lecture.module], ["MODULE_CODE", lecture.moduleCode], ["LECTURE_TITLE", lecture.lectureTitle], ["PART", `${from}–${last} / ${source.pageCount}`]]),
    }];
    if (lecture.studentNote.trim()) parts.push({ text: dataBlock("note", inputBlock("STUDENT_NOTE", lecture.studentNote), lang) });
    if (lecture.goals?.length) parts.push({ text: dataBlock("goals", inputBlock("LECTURER_GOALS", goalLines(lecture.goals, lang)), lang) });
    const index = shown.map((p) => {
      const flags = [p.hasTable && "table", p.figureHeavy && "figure", p.textless && "textless"].filter(Boolean).join(", ");
      return [`PAGE: ${p.page}`, p.label ? `LABEL: ${p.label}` : "", `TITLE: ${p.title.trim() || "-"}`, `WORDS: ${p.words}`, flags ? `FLAGS: ${flags}` : ""].filter(Boolean).join(" | ");
    });
    parts.push({ text: dataBlock("index", inputBlock("PAGE_INDEX", index.join("\n") || "-"), lang) });
    if (input.mode === "backfill") parts.push({ text: inputBlock("EXISTING", lecture.existing.map((e) => `${e.handle} | ${e.name} | ${e.kind}`).join("\n") || "-") });
    return parts;
  };
  const system = composeTeamSystem(ROLE_STATIC.reader.promptKeys, lang, knowledgePlaceholders(ctx.run));
  if (source.format === "pdf") {
    const pdf = pdfPart(await ctx.pdf(source.id, from === 1 && to === source.pageCount ? undefined : range(from, to)));
    return teamCall(system, withReminder([...head(to, pages), { text: dataLine("page", lang) }, pdf], ctx, "UNIT", lang));
  }
  const texts = await textsOf(ctx, refs);
  const blocks = pages.map((p) => pageBlock(p, texts.get(pageKey(p)), lang, { title: p.title }));
  const budget = argvBudget(system, withReminder(head(to, pages), ctx, "UNIT", lang));
  let kept = Math.max(1, blocks.filter((b) => budget.fits(b)).length);
  // A LAST_PAGE_READ one short of the file's end reads as the whole part (`concept-reader-reread.ts › readerRestRange`).
  if (kept > 1 && kept === blocks.length - 1 && to === source.pageCount) { kept--; budget.skip(1); }
  for (const w of budget.warnings()) console.warn(`[team] reader ${task.key}: ${w}`);
  const last = kept < pages.length ? pages[kept - 1].page : to;
  return teamCall(system, withReminder([...head(last, pages.slice(0, kept)), ...blocks.slice(0, kept).map((text) => ({ text }))], ctx, "UNIT", lang));
}

/**
 * Builder: LECTURE (MODULE, NOTATION, TOPICS T1…), UNITS (U1… in the task's order), ALL_UNITS (the upload's other
 * units), REPAIR (repair mode: F1… per record with its code note, [P9h5] or a core facet the unit lacks), GAP_PAGES (gap
 * mode; [P9h6] an open-line call's UNWRITTEN lines, `team-knowledge-lines.ts › unwrittenLines`), the pages ±1 with their titles (a transcript stands in its page's TEXT below the line „[aus Bild gelesen]“, P9b),
 * and one cut PDF per file of the chunk's figure, textless or picture-body pages (≤ 6, each page block says ATTACHED; a
 * FILE / ATTACHED_PAGES line names them in the PDF's order); the call's room fills its caps (`knowledgePlaceholders`). A
 * gap call builds no unit of its own: UNITS is „-“ and every unit of the upload stands under ALL_UNITS with KERN and TIER
 * (`planGapTasks`), so the model owes no UNIT_STATUS judged from the gap pages alone. A `:r1` shows the same input; its
 * reminder names the units asked again that it still shows.
 */
async function composeBuilder(reads: KnowledgeReads, ctx: ComposeContext, task: TaskRecord<BuilderTaskInput>): Promise<ComposedCall> {
  const input = task.input;
  const lang = ctx.language;
  const scope = await reads.units(ctx.userId, input.unitIds);
  const keyMap: Record<string, string> = {};
  const unitKey = new Map<string, string>();
  const resolved = new Set([...scope.units, ...scope.others].map((u) => u.id));
  [...input.unitIds, ...scope.others.map((u) => u.id)].forEach((id, i) => {
    unitKey.set(id, `U${i + 1}`);
    if (resolved.has(id)) keyMap[`U${i + 1}`] = id;
  });
  const topicKey = new Map(scope.topics.map((t, i) => [t.lectureId, `T${i + 1}`]));
  for (const [lectureId, key] of topicKey) keyMap[key] = lectureId;
  const repair = input.mode === "repair" ? input.repair ?? [] : [];
  repair.forEach((r, i) => { if (r.factId) keyMap[`F${i + 1}`] = r.factId; });

  const shown = sortPages(input.pages.flatMap((p) => [p.page - 1, p.page, p.page + 1].filter((n) => n >= 1).map((page) => ({ sourceId: p.sourceId, page }))));
  const [meta, sources, repairFacts] = await Promise.all([
    reads.pages(ctx.userId, shown), reads.sources(ctx.userId, [...new Set(shown.map((p) => p.sourceId))]),
    repair.length ? reads.facts(ctx.userId, repair.map((r) => r.factId).filter(Boolean)) : Promise.resolve([] as FactRow[]),
  ]);
  const texts = await textsOf(ctx, meta);
  const files = fileNames(sources, meta);
  const core = new Set(input.pages.map(pageKey));
  const pdfSources = new Set(sources.filter((s) => s.format === "pdf").map((s) => s.id));
  const attached = meta.filter((p) => core.has(pageKey(p)) && (p.figureHeavy || p.textless || p.pictureBody) && pdfSources.has(p.sourceId)).slice(0, BUILD_FIGURE_PAGES);
  const attachedKeys = new Set(attached.map(pageKey));

  const parts: TeamPart[] = [{
    text: inputBlock("LECTURE", fieldLines([
      ["MODULE", scope.module], ["NOTATION", scope.notation], ["TOPICS", scope.topics.map((t) => `${topicKey.get(t.lectureId)} | ${t.title}`).join("\n")],
    ])),
  }];
  const line = (u: UnitRow, full: boolean) => unitLine(unitKey.get(u.id) as string, u, topicKey.get(u.lectureId), full);
  const gapCall = input.mode === "gap";
  parts.push({ text: inputBlock("UNITS", gapCall ? "-" : scope.units.map((u) => line(u, true)).join("\n") || "-") });
  const all = [...(gapCall ? scope.units.map((u) => line(u, true)) : []), ...scope.others.map((u) => line(u, false))];
  if (all.length) parts.push({ text: inputBlock("ALL_UNITS", all.join("\n")) });
  if (repair.length) {
    const byId = new Map(repairFacts.map((f) => [f.id, f]));
    const records = repair.flatMap((r, i) => {
      const f = byId.get(r.factId), key = ["KEY", `F${i + 1}`] as const;
      // [P9h5] No stored fact: a core facet the unit lacks (`concept-kern-repair.ts › missingFacetRecords`).
      if (!f) return r.facet ? [fieldLines([key, ["UNIT", unitKey.get(input.unitIds[0])], ["FACET", r.facet], ["NOTE", r.note]])] : [];
      return [fieldLines([
        key, ["UNIT", unitKey.get(f.conceptId)], ["FACET", f.facet], ["TYPE", f.type], ["SUBJECT", f.subject], ["RELATION", f.relation],
        ["VALUE", f.value], ["QUALIFIER", f.qualifier], ["PAGE", f.page], ["ANCHOR", `„${f.anchor}“`], ["NOTE", r.note],
      ])];
    });
    if (records.length) parts.push({ text: dataBlock("records", inputBlock("REPAIR", records.join("\n\n")), lang) });
  }
  if (input.mode === "gap") {
    const gap = sortPages(input.gapPages ?? input.pages);
    const lines = [...new Set(gap.map((p) => p.sourceId))].map((s) => {
      const list = gap.filter((p) => p.sourceId === s).map((p) => p.page).join(", ");
      return files.has(s) ? `FILE: ${files.get(s)} | PAGES: ${list}` : list;
    });
    // [P9h6, run-13 S3] An open-line call names its pages' unwritten lines (slide text: behind the data line, as a page is).
    const unwritten = unwrittenLines(input.gapLines ?? [], gap, files), block = inputBlock("GAP_PAGES", [...lines, ...unwritten].join("\n"));
    parts.push({ text: unwritten.length ? dataBlock("page", block, lang) : block });
  }
  for (const p of meta) parts.push({ text: pageBlock(p, texts.get(pageKey(p)), lang, { file: files.get(p.sourceId), title: p.title, attached: attachedKeys.has(pageKey(p)) }) });
  for (const sourceId of new Set(attached.map((p) => p.sourceId))) {
    const pages = attached.filter((p) => p.sourceId === sourceId).map((p) => p.page);
    parts.push({ text: dataBlock("page", fieldLines([...(files.has(sourceId) ? [["FILE", files.get(sourceId)] as const] : []), ["ATTACHED_PAGES", pages.join(", ")]]), lang) });
    parts.push(pdfPart(await ctx.pdf(sourceId, pages)));
  }
  const keys = ROLE_STATIC.builder.promptKeys.map((k) => k.replace("{family}", input.family));
  // A `:r1` asks only for units the call still shows (a unit deleted since has no UNITS line).
  const listed = new Set(scope.units.map((u) => unitKey.get(u.id)));
  const asked = ctx.onlyKeys?.filter((k) => listed.has(upperKey(k))) ?? [];
  const reminder = { formatReminder: ctx.formatReminder, onlyKeys: asked.length ? asked : ctx.onlyKeys };
  return teamCall(composeTeamSystem(keys, lang, knowledgePlaceholders(ctx.run, input.room)), withReminder(parts, reminder, "FACT", lang, "units"), keyMap);
}

// §3 Verifier and linker

/** Does an anchor run across the page break (the claim's page alone does not hold it)? */
export function straddles(anchor: string, here: PageText | undefined, next: PageText | undefined): boolean {
  const a = normalizeDe(anchor);
  if (!here || !next || !a || anchor.trim().startsWith("[")) return false;
  return !hasPhrase(normalizeDe(`${here.text}\n${here.tableText}`), a) && hasPhrase(normalizeDe(`${here.text}\n${next.text}`), a);
}

/**
 * Verifier: the claim pages (+ the next page where a fact's anchor straddles the break), then one
 * CLAIM block per claim in key order — a fact's rendered text (`claimTextOf`: an ordered member
 * without its step number, P9f), a canary's false claim (never marked as one), a contrast as a
 * derivation from SOURCE_1 / SOURCE_2. The builder's anchor is
 * withheld. A `:r1` carries only the claims still without a verdict. [P9b decision (b)] The page
 * of a fact read from a picture (anchorKind "image", or `input.imagePages`) goes along as its cut
 * PDF — its page block says ATTACHED, an ATTACHED_PAGES line names the PDF's pages — so the
 * verifier reads the words on the slide image (a .docx source has none to attach).
 */
async function composeVerifier(reads: KnowledgeReads, ctx: ComposeContext, task: TaskRecord<VerifierTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language;
  const only = ctx.onlyKeys?.length ? new Set(ctx.onlyKeys.map(upperKey)) : null;
  const claims = task.input.claims.filter((c) => !only || only.has(upperKey(c.key)));
  const [facts, contrasts] = await Promise.all([
    reads.facts(ctx.userId, claims.flatMap((c) => (c.factId ? [c.factId] : []))),
    reads.contrasts(ctx.userId, claims.flatMap((c) => (c.contrastId ? [c.contrastId] : []))),
  ]);
  const factById = new Map(facts.map((f) => [f.id, f]));
  const contrastById = new Map(contrasts.map((c) => [c.id, c]));
  const at = (f: FactRow): PageRef[] => (f.sourceId ? [{ sourceId: f.sourceId, page: f.page }] : []);
  const cited = sortPages(claims.flatMap((c) => {
    if (c.canary) return [{ sourceId: c.canary.sourceId, page: c.canary.page }];
    const f = c.factId ? factById.get(c.factId) : undefined;
    const x = c.contrastId ? contrastById.get(c.contrastId) : undefined;
    return f ? at(f) : x ? [...x.a.facts, ...x.b.facts].flatMap(at) : [];
  }));
  const texts = await textsOf(ctx, sortPages(cited.flatMap((p) => [p, { sourceId: p.sourceId, page: p.page + 1 }])));
  const next = claims.flatMap((c) => {
    const f = c.factId ? factById.get(c.factId) : undefined;
    if (!f?.sourceId) return [];
    const after = { sourceId: f.sourceId, page: f.page + 1 };
    return straddles(f.anchor, texts.get(pageKey({ sourceId: f.sourceId, page: f.page })), texts.get(pageKey(after))) ? [after] : [];
  });
  const shown = sortPages([...cited, ...next]);
  const sources = await reads.sources(ctx.userId, [...new Set(shown.map((p) => p.sourceId))]);
  const files = fileNames(sources, shown);
  const pdfSources = new Set(sources.filter((x) => x.format === "pdf").map((x) => x.id));
  const imaged = new Set([...(task.input.imagePages ?? []), ...claims.flatMap((c) => {
    const f = c.factId ? factById.get(c.factId) : undefined;
    return f?.anchorKind === "image" ? at(f) : [];
  })].map(pageKey));
  const attached = shown.filter((p) => imaged.has(pageKey(p)) && pdfSources.has(p.sourceId));
  const attachedKeys = new Set(attached.map(pageKey));
  const parts: TeamPart[] = shown.map((p) => ({ text: pageBlock(p, texts.get(pageKey(p)), lang, { file: files.get(p.sourceId), attached: attachedKeys.has(pageKey(p)) }) }));
  for (const sourceId of new Set(attached.map((p) => p.sourceId))) {
    const pages = attached.filter((p) => p.sourceId === sourceId).map((p) => p.page);
    parts.push({ text: dataBlock("page", fieldLines([...(files.has(sourceId) ? [["FILE", files.get(sourceId)] as const] : []), ["ATTACHED_PAGES", pages.join(", ")]]), lang) });
    parts.push(pdfPart(await ctx.pdf(sourceId, pages)));
  }
  const file = (sourceId: string | null) => (sourceId && files.has(sourceId) ? [["FILE", files.get(sourceId)] as const] : []);
  const side = (s: ContrastRow["a"]) => `${s.name}\n${s.facts.map((f) => `- [${f.page}] ${claimTextOf(f)}`).join("\n") || "-"}`;
  for (const c of claims) {
    const f = c.factId ? factById.get(c.factId) : undefined;
    const x = c.contrastId ? contrastById.get(c.contrastId) : undefined;
    const body = c.canary ? fieldLines([["KEY", c.key], ["PAGE", c.canary.page], ...file(c.canary.sourceId), ["CLAIM", c.canary.claim]])
      : f ? fieldLines([["KEY", c.key], ["PAGE", f.page], ...file(f.sourceId), ["CLAIM", claimTextOf(f)]])
      : x ? fieldLines([
        ["KEY", c.key], ["CLAIM_TYPE", "derivation"], ["PAGE", [...new Set([...x.a.facts, ...x.b.facts].map((y) => y.page))].sort((m, n) => m - n).join(", ")],
        ["CLAIM", `${x.a.name} ↔ ${x.b.name}: ${x.feature}`], ["SOURCE_1", side(x.a)], ["SOURCE_2", side(x.b)],
      ])
      : null;
    if (body) parts.push({ text: inputBlock("CLAIM", body) });
  }
  return teamCall(composeTeamSystem(ROLE_STATIC.verifier.promptKeys, lang, knowledgePlaceholders(ctx.run)), withReminder(parts, ctx, "VERDICT", lang));
}

/**
 * Linker: NEW (the lecture's built units as N1…, each with MODULE, LECTURE and ≤ 3 facts F1…) and
 * CANDIDATES (C1…, one line each with its definition), each behind one data line.
 */
async function composeLinker(reads: KnowledgeReads, ctx: ComposeContext, task: TaskRecord<LinkerTaskInput>): Promise<ComposedCall> {
  const input = task.input;
  const lang = ctx.language;
  const [nodes, candidates] = await Promise.all([reads.nodes(ctx.userId, input.nodeIds), reads.nodes(ctx.userId, input.candidateIds)]);
  const keyMap: Record<string, string> = {};
  const nodeById = new Map<string, NodeRow>(nodes.map((n) => [n.id, n]));
  const candById = new Map<string, NodeRow>(candidates.map((n) => [n.id, n]));
  let fact = 0;
  const news = input.nodeIds.flatMap((id, i) => {
    const n = nodeById.get(id);
    if (!n) return [];
    keyMap[`N${i + 1}`] = id;
    const lines = n.facts.map((f) => { keyMap[`F${++fact}`] = f.id; return `[F${fact}] ${f.text}`; });
    return [fieldLines([["NODE", `N${i + 1}`], ["NAME", n.name], ["KIND", n.kind], ["MODULE", n.moduleCode], ["LECTURE", n.lecture], ["FACTS", lines.join("\n")]])];
  });
  const cands = input.candidateIds.flatMap((id, j) => {
    const c = candById.get(id);
    if (!c) return [];
    keyMap[`C${j + 1}`] = id;
    return [[`NODE: C${j + 1}`, `NAME: ${c.name}`, `KIND: ${c.kind}`, `MODULE: ${c.moduleCode}`, `LECTURE: ${c.lecture}`, `DEFINITION: ${c.definition || "-"}`].join(" | ")];
  });
  const parts: TeamPart[] = [
    { text: dataBlock("concepts", inputBlock("NEW", news.join("\n\n") || "-"), lang) },
    { text: dataBlock("candidates", inputBlock("CANDIDATES", cands.join("\n") || "-"), lang) },
  ];
  return teamCall(composeTeamSystem(ROLE_STATIC.linker.promptKeys, lang, knowledgePlaceholders(ctx.run)), withReminder(parts, ctx, "EDGE", lang), keyMap);
}

// §4 The role IO

/** The same task again (key, role, tier, group, class): the executor makes it `<key>:r1` with `onlyKeys`. */
function again<I>(task: TaskRecord<I>, input: I): NewTask<I> {
  return {
    key: task.key, role: task.role, ...(task.tier ? { tier: task.tier } : {}), ...(task.groupKey ? { groupKey: task.groupKey } : {}),
    priorityClass: task.priorityClass, priority: task.priority, input,
  };
}

export interface KnowledgeIO {
  reader: TeamRoleIO<ReaderTaskInput, ReaderReply>;
  builder: TeamRoleIO<BuilderTaskInput, BuilderReply>;
  verifier: TeamRoleIO<VerifierTaskInput, VerifierReply>;
  linker: TeamRoleIO<LinkerTaskInput, LinkerReply>;
}

/**
 * The four knowledge IOs over a set of reads. A builder `:r1` keeps its input (the unit keys stay;
 * the reminder names the units asked again); a verifier `:r1` carries only the claims still
 * without a verdict (keys kept, no canary). The Reader and the linker never narrow: the Reader's
 * unread pages become a `rest` part (a reply cut off before LAST_PAGE_READ counts as read only
 * up to its cut: `parseReaderReply`), and no edge is an answer too.
 */
export function knowledgeIO(reads: KnowledgeReads): KnowledgeIO {
  return {
    reader: { compose: (ctx, task) => composeReader(reads, ctx, task), parse: (raw, task) => parseReaderReply(raw, task.input) },
    builder: {
      compose: (ctx, task) => composeBuilder(reads, ctx, task),
      parse: (raw, task) => parseBuilderReply(raw, task.input),
      narrow: (task, missing) => (task.input.mode === "units" && missing.length ? again(task, { ...task.input }) : null),
    },
    verifier: {
      compose: (ctx, task) => composeVerifier(reads, ctx, task),
      parse: (raw, task) => parseVerifierReply(raw, task.input),
      narrow: (task, missing) => {
        const want = new Set(missing.map(upperKey));
        const claims = task.input.claims.filter((c) => !c.canary && want.has(upperKey(c.key)));
        return claims.length ? again(task, { ...task.input, claims }) : null;
      },
    },
    linker: { compose: (ctx, task) => composeLinker(reads, ctx, task), parse: (raw) => parseLinkerReply(raw) },
  };
}

const DB_IO = knowledgeIO(DB_KNOWLEDGE_READS);
/** The Reader (book §7.2): compose + parse; reducer `team-knowledge-reducers.ts › readerReducer`. */
export const readerIO = DB_IO.reader;
/** The builders (book §7.3): compose + parse + the `:r1` narrow; reducer `› builderReducer`. */
export const builderIO = DB_IO.builder;
/** The Source Verifier (book §7.4): compose + parse + the `:r1` narrow; reducer `› verifierReducer`. */
export const verifierIO = DB_IO.verifier;
/** The Linker (book §7.5): compose + parse; reducer `team-linker-reducer.ts › linkerReducer`. */
export const linkerIO = DB_IO.linker;
