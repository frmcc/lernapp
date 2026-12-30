/**
 * The prompt-shaped half of the attach reader (owner, 2026-10-27;
 * docs/concepts-attach.md): `attachIO` composes each of the TWO flash calls per
 * attached Kontrollfragen or seminar file (a module seminar's: `composeSeminar`) (its two passes, owner B1) — MODULE, KIND and TOPICS, the UNITS list (U handles;
 * pass 2 lists them in reverse order, the prompt unchanged), the file's pages as `<<<PAGE n>>>` blocks, then the lecture's
 * slides as `<<<SLIDE Dn>>>` blocks (D handles, numbered by code), while the call fits one command line, the file
 * first — and parses its QUESTION, PART, STATEMENT, EXTRA and SUMMARY blocks (`parseAttachReply`). What code
 * keeps of them is the reducer twin's
 * (`src/lib/team/team-attach-reducer.ts`, through `src/lib/concepts/concept-attach.ts › verifyAttach`).
 *
 * The system instruction comes only from the pair files (`ROLE_STATIC.attach_reader.promptKeys` through `team-prompts.ts ›
 * composeTeamSystem`), concept_attach + concept_grounding as the goal reader's. Blocks are read by their fields, never by
 * position; no raw-text fallback; no `:r1` (the call reads the whole file once, a miss is a retry of the whole call).
 */
import { ANCHOR_MAX_WORDS } from "@/lib/concepts/concept-anchor";
import { ATTACH_SOURCE, passOf, type AttachReply, type AttachTaskInput } from "@/lib/concepts/concept-attach";
import { attachComposeInputFor, fairIndex, type SeminarComposeInput } from "@/lib/concepts/concept-attach-module";
import type { AttachComposeInput } from "@/lib/concepts/concept-attach-store";
import type { AttachKind } from "@/lib/concepts/concept-attach-view";
import { countMarkers, readFields, splitMarkedBlocks } from "@/lib/concepts/concept-blocks";
import { intsIn } from "@/lib/concepts/concept-knowledge";
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, ParseResult, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { pageBlock } from "@/lib/quiz/team-page-blocks";
import { argvBudget, composeTeamSystem, dataBlock, fieldLines, inputBlock, teamCall, withReminder } from "@/lib/quiz/team-prompts";

// SECTIONS (grep "^// §"):
//   §1 Compose · §2 Parse · §3 The role IO

// §1 Compose

/** What the composer reads besides the context: the store's input by the row's scope (`concept-attach-module.ts ›
 *  attachComposeInputFor`: a lecture's file or a module seminar); suites pass a stub. */
export interface AttachReads { input(userId: string, attachmentId: string): Promise<AttachComposeInput | SeminarComposeInput | null> }
export const DB_ATTACH_READS: AttachReads = { input: attachComposeInputFor };

/** KIND as the call names it, per language. */
const KIND_FIELD: Record<AttachKind, { de: string; en: string }> = {
  kontrollfragen: { de: "Kontrollfragen", en: "Check questions" },
  seminar: { de: "Seminar", en: "Seminar" },
};
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
/** The role's pair keys with its `{scope}` filled: "" a lecture's file (`concept_attach`), "_module" a module seminar. */
const attachKeys = (scope: "" | "_module") => ROLE_STATIC.attach_reader.promptKeys.map((k) => k.replace("{scope}", scope));
const sizeOf = (t: { text: string; tableText: string } | undefined) => (t?.text.trim().length ?? 0) + (t?.tableText.trim().length ?? 0);

/** A composed attach call, with what the command line left out (the IO logs it; suites read it). */
export type AttachCall = ComposedCall & { warnings: string[] };

/**
 * The attach reader's call (spec §2.5): MODULE, KIND, TOPICS; the UNITS list as `U<n> · <Name> · <Thema>` (pass 2: the list
 * reversed, so the two passes do not read the same order); the file's pages
 * with text (FILE its name); then per upload (the target first, later ones labelled VL), per file by ordinal, every slide
 * with text as `<<<SLIDE Dn>>>` (TITLE, TEXT, TABLE, VL), D numbered across the call. Once a page would pass one command
 * line (`team-prompts.ts › argvBudget`) nothing more is sent, the file always first; the pages left out are warned.
 * keyMap: `U<n>` → concept id, `D<n>` → `"<sourceId>|<page>"`.
 */
export async function composeAttach(ctx: ComposeContext, task: TaskRecord<AttachTaskInput>, reads: AttachReads = DB_ATTACH_READS): Promise<AttachCall> {
  const lang = ctx.language;
  const a = await reads.input(ctx.userId, task.input.attachmentId);
  if (!a) throw new Error(`Anhang ${task.input.attachmentId}: nicht gefunden oder ohne Vorlesung`);
  if ("scope" in a) return composeSeminar(ctx, task, a);
  const keyMap: Record<string, string> = {};
  const units = (passOf(task.input) === 2 ? [...a.units].reverse() : a.units).map((u, i) => {
    keyMap[`U${i + 1}`] = u.id;
    return `U${i + 1} · ${oneLine(u.name)} · ${oneLine(u.topic) || "-"}`;
  });
  const parts: TeamPart[] = [
    { text: fieldLines([["MODULE", a.subjectMain], ["KIND", KIND_FIELD[a.kind][lang === "english" ? "en" : "de"]], ["TOPICS", a.topics.join(" | ")]]) },
    { text: dataBlock("concepts", inputBlock("UNITS", units.join("\n") || "-"), lang) },
  ];
  const system = composeTeamSystem(attachKeys(""), lang, { ANCHOR_MAX_WORDS });
  const budget = argvBudget(system, withReminder(parts, ctx, "SUMMARY", lang));
  for (const p of a.pages) {
    if (!sizeOf(p)) continue;
    const block = pageBlock({ sourceId: ATTACH_SOURCE, page: p.page }, p, lang, { file: a.name });
    if (budget.fits(block)) parts.push({ text: block });
  }
  let d = 0;
  for (const u of a.uploads) {
    for (const s of u.sources) {
      if (budget.full) { budget.skip(s.pages.length); continue; }
      const texts = await ctx.pageTexts(s.sourceId, s.pages.map((p) => p.page));
      for (const p of s.pages) {
        const t = texts.get(p.page);
        if (!sizeOf(t)) continue;
        const body = [
          p.title.trim() ? `TITLE: ${oneLine(p.title)}` : "", `TEXT:\n${t?.text.trim() || "-"}`, t?.tableText.trim() ? `TABLE:\n${t.tableText.trim()}` : "",
          u.label ? `VL: ${u.label}` : "",
        ].filter(Boolean).join("\n");
        const block = dataBlock("page", inputBlock(`SLIDE D${d + 1}`, body), lang);
        if (!budget.fits(block)) continue;
        keyMap[`D${++d}`] = `${s.sourceId}|${p.page}`;
        parts.push({ text: block });
      }
    }
  }
  return { ...teamCall(system, withReminder(parts, ctx, "SUMMARY", lang), keyMap), warnings: budget.warnings() };
}

/**
 * A module seminar's call (owner, 2026-11-05; `concept-attach-module.ts`): the `concept_attach_module` pair; MODULE, KIND
 * and LECTURES („VL n · <Titel>“ per ready team lecture); the UNITS of every lecture as `U<n> · <Name> · VL n` (pass 2
 * reversed, as for a lecture's file); the file's pages (after the units, whose caps leave room for 40 full pages; a page past
 * the command line is left out and warned); then, while room is left, the slide title index as ONE block (`D<n> · VL n · S. p · <Titel>`, `concept-attach-module.ts › fairIndex`: every
 * lecture keeps the same share). Never slide text: a module's slides do not fit one command line. keyMap as for a lecture's
 * file: `U<n>` → concept id, `D<n>` → `"<sourceId>|<page>"`; and `L<n>` → the upload of the n-th listed lecture, never sent
 * (`concept-attach-module.ts › seminarVerifyInput`: the mapping keeps every listed lecture's upload).
 */
async function composeSeminar(ctx: ComposeContext, task: TaskRecord<AttachTaskInput>, a: SeminarComposeInput): Promise<AttachCall> {
  const lang = ctx.language;
  const keyMap: Record<string, string> = {};
  a.uploads.forEach((u, i) => { keyMap[`L${i + 1}`] = u; });   // never shown: which lectures the call listed (the check reads them)
  const units = (passOf(task.input) === 2 ? [...a.units].reverse() : a.units).map((u, i) => {
    keyMap[`U${i + 1}`] = u.id;
    return `U${i + 1} · ${oneLine(u.name)} · ${u.topic}`;
  });
  const parts: TeamPart[] = [
    { text: fieldLines([["MODULE", a.subjectMain], ["KIND", KIND_FIELD.seminar[lang === "english" ? "en" : "de"]], ["LECTURES", a.lectures.join("\n")]]) },
    { text: dataBlock("concepts", inputBlock("UNITS", units.join("\n") || "-"), lang) },
  ];
  const system = composeTeamSystem(attachKeys("_module"), lang, { ANCHOR_MAX_WORDS });
  const budget = argvBudget(system, withReminder(parts, ctx, "SUMMARY", lang));
  const warnings = a.unitsLeft ? [`${a.unitsLeft} concept(s) past the UNITS caps left out`] : [];
  for (const p of a.pages) {
    if (!sizeOf(p)) continue;
    const block = pageBlock({ sourceId: ATTACH_SOURCE, page: p.page }, p, lang, { file: a.name });
    if (budget.fits(block)) parts.push({ text: block });
  }
  const indexOf = (chosen: readonly { title: string; vl: number; page: number }[]) =>
    dataBlock("slides", inputBlock("SLIDES", chosen.map((s, i) => `D${i + 1} · VL ${s.vl} · S. ${s.page} · ${oneLine(s.title)}`).join("\n") || "-"), lang);
  const chosen = budget.full ? [] : fairIndex(a.slides, (c) => Buffer.byteLength(indexOf(c)) <= budget.room);
  if (chosen.length && budget.fits(indexOf(chosen))) {
    chosen.forEach((s, i) => { keyMap[`D${i + 1}`] = `${s.sourceId}|${s.page}`; });
    parts.push({ text: indexOf(chosen) });
  }
  if (chosen.length < a.slides.length) warnings.push(`${chosen.length} of ${a.slides.length} slide titles sent`);
  return { ...teamCall(system, withReminder(parts, ctx, "SUMMARY", lang), keyMap), warnings: [...warnings, ...budget.warnings()] };
}

// §2 Parse

const QUESTION_FIELDS = ["NO", "PAGE", "QUESTION", "MARKER", "SOLUTION_PAGE", "SLIDES", "UNITS"];
const PART_FIELDS = ["OF", "LABEL", "SLIDES", "UNITS"];
const STATEMENT_FIELDS = ["PAGE", "QUOTE", "SLIDES", "UNITS"];
const EXTRA_FIELDS = ["PAGE", "TOPIC"];
const SUMMARY_FIELDS = ["QUESTIONS", "PARTS", "STATEMENTS", "EXTRAS"];
const BLOCKS = ["QUESTION", "PART", "STATEMENT", "EXTRA", "SUMMARY"];
const firstInt = (v: string | undefined): number | null => intsIn(v ?? "")[0] ?? null;
/** A printed number as the reply writes it („2“, „2.“, „2)“); „-“ is none. */
const numberOf = (v: string | undefined): string => {
  const t = (v ?? "").trim().replace(/[.):]+$/, "").trim();
  return t === "-" ? "" : t;
};
const handlesOf = (v: string | undefined, re: RegExp): string[] => [...new Set((v ?? "").match(re) ?? [])];
const slidesOf = (v: string | undefined) => handlesOf(v, /\bD\d{1,4}\b/g);
const unitsOf = (v: string | undefined) => handlesOf(v, /\bU\d{1,4}\b/g);

/**
 * An attach reply: QUESTION (NO, PAGE, QUESTION, MARKER, SOLUTION_PAGE, SLIDES, UNITS), PART (OF, LABEL, SLIDES, UNITS),
 * STATEMENT (PAGE, QUOTE, SLIDES, UNITS), EXTRA (PAGE, TOPIC), SUMMARY (advisory counts) — each read by its fields; a block
 * without its text field is dropped (warned); handles are the `D<n>` / `U<n>` tokens of a field („-“ is none). Usable (`ok`)
 * with any kept block or a SUMMARY („the file asks nothing of these slides“ is an answer). Truncated: a block opened more
 * often than closed, or no SUMMARY.
 */
export function parseAttachReply(raw: string): ParseResult<AttachReply> {
  const warnings: string[] = [];
  const blocks = (name: string, fields: string[], text: string) => splitMarkedBlocks(raw, name).map((b) => readFields(b, fields)).filter((f) => {
    if (f[text]?.trim()) return true;
    warnings.push(`${name} without ${text} dropped`);
    return false;
  });
  const questions = blocks("QUESTION", QUESTION_FIELDS, "QUESTION").map((f) => {
    const marker = (f.MARKER ?? "").trim();
    return {
      no: numberOf(f.NO) || null, page: firstInt(f.PAGE), text: f.QUESTION.trim(), marker: marker === "-" ? "" : marker,
      solutionPage: firstInt(f.SOLUTION_PAGE), slides: slidesOf(f.SLIDES), units: unitsOf(f.UNITS),
    };
  });
  const parts = blocks("PART", PART_FIELDS, "LABEL").map((f) => ({ of: numberOf(f.OF), label: f.LABEL.trim(), slides: slidesOf(f.SLIDES), units: unitsOf(f.UNITS) }));
  const statements = blocks("STATEMENT", STATEMENT_FIELDS, "QUOTE").map((f) => ({ page: firstInt(f.PAGE), quote: f.QUOTE.trim(), slides: slidesOf(f.SLIDES), units: unitsOf(f.UNITS) }));
  const extras = blocks("EXTRA", EXTRA_FIELDS, "TOPIC").map((f) => ({ page: firstInt(f.PAGE), topic: f.TOPIC.trim() }));
  const summary = splitMarkedBlocks(raw, "SUMMARY").map((b) => readFields(b, SUMMARY_FIELDS))[0];
  const counts = [["QUESTIONS", questions.length], ["PARTS", parts.length], ["STATEMENTS", statements.length], ["EXTRAS", extras.length]] as const;
  for (const [field, n] of counts) {
    const said = firstInt(summary?.[field]);
    if (said !== null && said !== n) warnings.push(`SUMMARY ${field} ${said}, parsed ${n}`);
  }
  const open = BLOCKS.filter((n) => countMarkers(raw, `${n}_START`, true) > countMarkers(raw, `${n}_END`, true));
  if (open.length) warnings.push(`unclosed block: ${open.join(", ")}`);
  if (!summary) warnings.push("no SUMMARY block");
  return {
    ok: questions.length + parts.length + statements.length + extras.length > 0 || !!summary,
    value: { questions, parts, statements, extras }, missingKeys: [], truncated: open.length > 0 || !summary, warnings,
  };
}

// §3 The role IO

/** The attach reader: compose + parse, no narrow. Registered in `src/lib/team/team-registry.ts › TEAM_ROLE_MODULES` with its
 *  reducer (`src/lib/team/team-attach-reducer.ts › attachReducer`). What the command line left out goes to the log. */
export const attachIO: TeamRoleIO<AttachTaskInput, AttachReply> = {
  async compose(ctx, task) {
    const { warnings, ...call } = await composeAttach(ctx, task);
    for (const w of warnings) console.warn(`[team] attach ${task.input.attachmentId}: ${w}`);
    return call;
  },
  parse: (raw) => parseAttachReply(raw),
};
