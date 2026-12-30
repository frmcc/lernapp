/**
 * The prompt-shaped half of the Konzept-Lernen team engine's depth roles (docs/concepts-items.md,
 * book §4.4, §4.9, §7.9, §7.11): `depthIO` (author_depth) asks one deep item or study chain per
 * slot, `relearnIO` (author_relearn, ONE call per study day, K-P4) the remedy statements and
 * contrasts of the day's failed deep answers. Each composes one call from the task's refs and the
 * current database (`team-depth-reads.ts`) and parses its reply; their code halves are
 * `src/lib/team/team-depth-reducers.ts`.
 *
 * Code picks what is asked — a slot's depth and forms (the planner), a relearn target's fact, its
 * candidates and allowed bases (`concept-mutations.ts`) — and the model only words it. Slots and
 * targets go out behind the `concept_team_data` line. A draft rejected before, by the authoring
 * checks or the blind check, comes back on the next call for its slot or target as REJECTED with
 * its reason (K-R8), read from the bank, so a re-author needs no input of its own. Call-local keys:
 * L per lecture, D per slot and T per target (input positions), F per fact, P per partner, K per
 * candidate — saved as the task's keyMap. Neither IO narrows: the depth reducer re-asks a slot the
 * reply left out (`reaskDepth`), a relearn target left open waits for the next study day's call.
 */
import { ROLE_STATIC } from "@/lib/concepts/concept-team-contract";
import type { ComposeContext, ComposedCall, NewTask, ParseResult, TaskRecord, TeamPart, TeamRoleIO } from "@/lib/concepts/concept-team-types";
import { CORE_FACETS } from "@/lib/concepts/concept-facts";
import { renderTypedCard, typedCardText, type RenderedFact } from "@/lib/concepts/concept-typed-card";
import { legacyCardView } from "@/lib/concepts/concept-legacy-card";
import type { RelearnWant } from "@/lib/concepts/concept-item-dag";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { learnerLines } from "@/lib/concepts/concept-tutor";
import { countMarkers, elementLines, fieldValue, readFields, splitMarkedBlocks, unquote, type ElementLine } from "@/lib/concepts/concept-blocks";
import { upperKey } from "@/lib/concepts/concept-knowledge";
import { narrowKey } from "@/lib/concepts/concept-team-dag";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { EXAM_FORMATS, type ExamFormat } from "@/lib/concepts/concept-profile";
import { MOCK_ITEM_MINUTES } from "@/lib/concepts/concept-mocks";
import { studentContextFor } from "@/lib/prompts/quiz-prompts";
import { cognitiveOpsFromLabel } from "@/lib/quiz/quiz-level-specs";
import { composeTeamSystem, dataBlock, fieldLines, itemBlock, teamCall, withReminder, type TeamSystemPart } from "@/lib/quiz/team-prompts";
import { pageWord, quoted, type ItemFact } from "@/lib/quiz/team-items-reads";
import { refOf } from "@/lib/quiz/team-knowledge-parse";
import {
  DB_DEPTH_READS, depthScope, relearnScope, type DepthReads, type DepthSlotScope, type DepthTaskInput, type LastDeep, type RelearnTaskInput, type ScopeConcept,
} from "@/lib/quiz/team-depth-reads";

// SECTIONS (grep "^// §"):
//   §1 Depth author · §2 Relearn author · §3 Parsers · §4 The role IO

/** REJECTED versions shown per slot or form (newest first). */
export const REJECTED_SHOWN = 2;
/** FACTS lines per relearn target: the chosen fact and what he missed first. */
export const RELEARN_FACTS_MAX = 12;

// §1 Depth author

/** Call-local keys by prefix (F1, P1, K1 …): one per row, in first-use order, written to the keyMap. */
function callKeys(keyMap: Record<string, string>): (prefix: string, id: string) => string {
  const seen = new Map<string, string>(), count = new Map<string, number>();
  return (prefix, id) => {
    const at = `${prefix}|${id}`;
    if (!seen.has(at)) { const n = (count.get(prefix) ?? 0) + 1; count.set(prefix, n); seen.set(at, `${prefix}${n}`); keyMap[`${prefix}${n}`] = id; }
    return seen.get(at) as string;
  };
}
type Key = (prefix: string, id: string) => string;
const rendered = (f: ItemFact): RenderedFact => ({ id: f.id, text: f.text, page: f.page, anchor: f.anchor, facet: f.facet, tier: f.tier, status: f.status, teachable: true });
/** A concept's card as the call reads it (book §5.2.4): the typed card — rendered from its facts
 *  when no revision exists — with F keys (a partner's core facets only), or the v1 card (legacy, book
 *  §5.6) with its KIND and — the writer's — the pages its EVIDENCE names (`concept-legacy-card.ts ›
 *  legacyCardView`). */
export function cardOf(c: ScopeConcept, mode: "writer" | "partner", language: string, key: Key, legacy: boolean): string {
  if (legacy) {
    const v1 = c.cards.legacy;
    return v1 ? legacyCardView({ name: c.row.name, kind: c.cards.legacyKind, cardKind: c.cards.cardKind, card: v1 }, c.cards.legacyPages, { partner: mode === "partner" }) : `NAME: ${c.row.name}`;
  }
  const shown = mode === "writer" ? c.facts : c.facts.filter((f) => CORE_FACETS[c.kind].includes(f.facet));
  const facts = new Map(c.facts.map((f) => [f.id, rendered(f)]));
  const card = c.cards.typed ?? renderTypedCard({ id: c.row.id, name: c.row.name, kind: c.kind, tier: "T1", kern: c.row.kern }, [...facts.values()], [], [], null, 0);
  return typedCardText(card, facts, mode, language, new Map(shown.map((f) => [f.id, key("F", f.id)])));
}
const factLines = (facts: readonly ItemFact[], key: Key, lang: string) => facts.map((f) => `${key("F", f.id)}: ${f.text} (${pageWord(lang)} ${f.page})`).join("\n");
const oneLine = (t: string) => t.replace(/\s*\n\s*/g, " → ");
export const partnerLines = (ps: readonly ScopeConcept[], key: Key, lang: string, legacy: boolean) => ps.map((p) => `${key("P", p.row.id)}: ${cardOf(p, "partner", lang, key, legacy)}`).join("\n\n");

/** LAST_RESULT (book §7.9): RECALL · OP · the core elements he missed · NEXT_FOCUS · ROUTE of the slot's last graded deep answer
 *  (a ladder concept without one: the ladder grader's gap and NEXT_FOCUS, `team-depth-reads.ts › legacyLastOf`). */
export function lastResultOf(last: LastDeep | null): string {
  if (!last) return "-";
  return [`RECALL ${last.recall ?? "-"}`, `OP ${last.op ?? "-"}`, `MISSED ${last.missed.join("; ") || "-"}`, `NEXT_FOCUS ${last.nextFocus?.trim() || "-"}`, `ROUTE ${last.route ?? "-"}`].join(" · ");
}
/** An exam format's name as the author reads it (book §7.9: „offene Kurzantwort, ca. 5 Min“). */
export const EXAM_FORMAT_LABELS: Record<ExamFormat, { de: string; en: string }> = {
  sc: { de: "Single Choice", en: "single choice" }, mc: { de: "Multiple Choice", en: "multiple choice" }, kprim: { de: "Kprim (vier Aussagen richtig/falsch)", en: "Kprim (four true/false statements)" },
  statement: { de: "Aussage bewerten", en: "judge a statement" }, open_short: { de: "offene Kurzantwort", en: "short open answer" }, case: { de: "Fallvignette", en: "case vignette" },
  open_long: { de: "offene Langantwort", en: "long open answer" }, calc: { de: "Rechenaufgabe", en: "calculation" }, output: { de: "Software-Output deuten", en: "interpret software output" },
};
/**
 * EXAM_FORMAT as the call shows it: the slot carries the format's id (`team-night-authoring.ts ›
 * examFormatOf`, stored on the item as `ConceptItem.examFormat`), the author reads its name and the
 * time one such exam item takes (`concept-mocks.ts › MOCK_ITEM_MINUTES`; a profile's `durationMin`
 * is the whole exam's). Any other text (a slot written before) is shown as it stands.
 */
export function examFormatLine(format: string | null | undefined, language: string): string | null {
  if (!format) return null;
  if (!(EXAM_FORMATS as readonly string[]).includes(format)) return format;
  const f = format as ExamFormat, en = language === "english", min = MOCK_ITEM_MINUTES[f];
  return en ? `${EXAM_FORMAT_LABELS[f].en}, about ${min} min` : `${EXAM_FORMAT_LABELS[f].de}, ca. ${String(min).replace(".", ",")} Min`;
}
/** A remedy asks for a new representation, and so does a leech core (its lapses ≥ `memory.leechLapses`). */
export const changeRepresentation = (s: Pick<DepthSlotScope, "slot" | "history">) => s.slot.purpose === "worked_contrast" || s.history.lapses >= CONCEPT_POLICY.memory.leechLapses;
/** [2026-12-30] What his tutors saw in the modules of these concepts (docs/concepts-tutors.md), as the call's last material:
 *  how he writes and the firm patterns that touch the concepts asked or their whole module (`concept-tutor.ts › learnerLines`),
 *  one LEARNER block per module. No picture, or nothing in it that fits: no part, the call goes out as it always did. */
async function learnerParts(reads: DepthReads, ctx: ComposeContext, asked: readonly ScopeConcept[]): Promise<TeamPart[]> {
  const pictures = reads.pictures ? await reads.pictures(ctx.userId, asked.map((c) => c.row)) : [], ids = new Set(asked.map((c) => c.row.id)), day = studyDayNumber(ctx.now);
  const blocks = pictures.flatMap((p) => { const lines = learnerLines(p, ids, day); return lines ? [itemBlock("LEARNER", `MODULE: ${p.subjectMain}\n${lines}`)] : []; });
  return blocks.length ? [{ text: dataBlock("pictures", blocks.join("\n"), ctx.language) }] : [];
}
/** The role's pair keys with the student context before `concept_language` (book §4.4). */
export function withStudentContext(keys: readonly string[], language: string): TeamSystemPart[] {
  const at = keys.indexOf("concept_language");
  return at < 0 ? [...keys, { text: studentContextFor(language) }] : [...keys.slice(0, at), { text: studentContextFor(language) }, ...keys.slice(at)];
}

async function composeDepth(reads: DepthReads, ctx: ComposeContext, task: TaskRecord<DepthTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, only = ctx.onlyKeys?.length ? new Set(ctx.onlyKeys.map(upperKey)) : null;
  const scope = await depthScope(reads, ctx.userId, task.input);
  const slots = scope.slots.filter((s) => !only || only.has(s.key));
  if (!slots.length) throw new Error(`author_depth ${task.key}: kein Slot mehr zu schreiben (${scope.warnings.join("; ") || "keiner verlangt"})`);
  const keyMap: Record<string, string> = {};
  const key = callKeys(keyMap);
  const lectures = [...new Map(slots.map((s) => [s.lecture.id, s.lecture])).values()].map((l) => itemBlock("LECTURE", fieldLines([
    ["LECTURE", key("L", l.id)], ["TITLE", l.title], ["SUMMARY", l.summary], ["NOTATION", l.notation], ["MODULE", l.moduleCode || l.subjectMain],
  ])));
  const blocks = slots.map((s) => {
    keyMap[s.key] = s.concept.row.id;
    const facts = scope.legacy ? "-" : factLines(s.concept.facts, key, lang);
    return itemBlock("SLOT", fieldLines([
      ["SLOT", s.key], ["LECTURE", key("L", s.lecture.id)], ["CONCEPT", s.concept.row.name], ["KIND", s.concept.kind], ["DEPTH", s.slot.depth], ["FORMS", s.slot.forms.join(", ")],
      ["PURPOSE", s.slot.purpose], ["CARD", cardOf(s.concept, "writer", lang, key, scope.legacy)], ["FACTS", facts], ["PARTNERS", partnerLines(s.partners, key, lang, scope.legacy)],
      ["PREVIOUS", s.history.deep.map((t) => `- ${oneLine(t)}`).join("\n")], ["LAST_RESULT", lastResultOf(s.last)],
      ["CHANGE_REPRESENTATION", changeRepresentation(s) ? "yes" : "no"], ["EXAM_FORMAT", examFormatLine(s.slot.examFormat, lang)],
      ...(s.rejected.length ? [["REJECTED", s.rejected.slice(0, REJECTED_SHOWN).map((r) => `- ${oneLine(r.text)} — ${r.reason}`).join("\n")] as [string, string]] : []),
    ]));
  });
  const parts: TeamPart[] = [...(scope.legacy ? [{ text: "ELEMENT_MODE: legacy" }] : []), { text: dataBlock("concepts", [...lectures, ...blocks].join("\n"), lang) },
    ...(await learnerParts(reads, ctx, slots.flatMap((s) => [s.concept, ...s.partners])))];
  return teamCall(composeTeamSystem(withStudentContext(ROLE_STATIC.author_depth.promptKeys, lang), lang), withReminder(parts, ctx, "ITEM", lang), keyMap);
}

// §2 Relearn author

async function composeRelearn(reads: DepthReads, ctx: ComposeContext, task: TaskRecord<RelearnTaskInput>): Promise<ComposedCall> {
  const lang = ctx.language, only = ctx.onlyKeys?.length ? new Set(ctx.onlyKeys.map(upperKey)) : null;
  const scope = await relearnScope(reads, ctx.userId, task.input);
  const targets = scope.targets.filter((t) => !only || only.has(t.key));
  if (!targets.length) throw new Error(`author_relearn ${task.key}: kein Ziel mehr (${scope.warnings.join("; ") || "keines verlangt"})`);
  const keyMap: Record<string, string> = {};
  const key = callKeys(keyMap);
  const blocks = targets.map((t) => {
    keyMap[t.key] = t.attempt.id;
    const facts = factLines([...new Set([t.fact, ...t.missed, ...t.concept.facts])].slice(0, RELEARN_FACTS_MAX), key, lang);
    const quote = t.attempt.gapQuote ?? t.attempt.marks.find((m) => m.mark === "wrong" && m.verified && m.quote)?.quote ?? null;
    const cands = t.candidates.map((x) => {
      const src = x.factIds.filter((id) => id !== t.fact.id);
      return `- ${key("K", x.id)} ${x.kind}: ${x.value} [${(src.length ? src : [t.fact.id]).map((id) => key("F", id)).join(", ")}] — ${x.why}`;
    });
    const basis = [...(t.basis.true ? ["true"] : []), ...t.candidates.filter((x) => t.basis.candidateIds.includes(x.id)).map((x) => key("K", x.id))];
    const want = (["statement", "contrast"] as const).filter((w) => t.target.want.includes(w));
    const rejected = want.flatMap((w) => t.rejected[w].slice(0, REJECTED_SHOWN).map((r) => `- ${w}: ${oneLine(r.text)} — ${r.reason}`));
    return itemBlock("TARGET", fieldLines([
      ["TARGET", t.key], ["CONCEPT", t.concept.row.name], ["KIND", t.concept.kind], ["DEPTH", t.depth], ["ROUTE", t.target.route], ["ERROR_QUOTE", quote && quoted(quote)],
      ["NOTE", t.attempt.gapNote], ["MISSED", t.missed.map((f) => `${key("F", f.id)}: ${f.text}`).join("\n")],
      ["CONFUSED_WITH", t.confused && cardOf(t.confused, "partner", lang, key, false)], ["NEXT_FOCUS", t.attempt.nextFocus], ["FACT", key("F", t.fact.id)], ["FACTS", facts],
      ["PARTNERS", partnerLines(t.partners, key, lang, false)], ["CANDIDATES", cands.join("\n")], ["BASIS_ALLOWED", basis.join(", ")], ["WANT", want.join(", ")],
      ["PREVIOUS", t.history.relearn.map((x) => `- ${oneLine(x)}`).join("\n")], ...(rejected.length ? [["REJECTED", rejected.join("\n")] as [string, string]] : []),
    ]));
  });
  const parts: TeamPart[] = [{ text: dataBlock("concepts", blocks.join("\n"), lang) }, ...(await learnerParts(reads, ctx, targets.flatMap((t) => [t.concept, ...(t.confused ? [t.confused] : []), ...t.partners])))];
  return teamCall(composeTeamSystem(ROLE_STATIC.author_relearn.promptKeys, lang), withReminder(parts, ctx, "ITEM", lang), keyMap);
}

// §3 Parsers

export interface DepthReplyItem {
  key: string; form: string; operation: string | null; angle: string; ruleOut: string | null; elements: ElementLine[]; text: string;
  /** A chain's steps (STEP_n with ELEMENTS_n), in order; empty for any other form. */
  steps: { text: string; elements: ElementLine[] }[];
}
export interface DepthReply { items: DepthReplyItem[] }
export interface RelearnReplyItem { key: string; form: RelearnWant; basis: string; statement: string; correction: string; depth: number | null; elements: ElementLine[]; text: string }
export interface RelearnReply { items: RelearnReplyItem[] }

const STEPS = [1, 2, 3, 4];
const DEPTH_LABELS = ["SLOT", "FORM", "OPERATION", "ANGLE", "RULE_OUT", "ELEMENTS", "TEXT", ...STEPS.flatMap((i) => [`STEP_${i}`, `ELEMENTS_${i}`])];
const RELEARN_LABELS = ["TARGET", "FORM", "BASIS", "STATEMENT", "CORRECTION", "DEPTH", "ELEMENTS", "TEXT"];
const truncatedOf = (raw: string) => countMarkers(raw, "ITEM_START") > splitMarkedBlocks(raw, "ITEM").length;
/** The keys a call asked: every input position, or an `:r1`'s onlyKeys. */
const expectedKeys = (prefix: string, n: number, onlyKeys: unknown) => {
  const all = Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
  return Array.isArray(onlyKeys) && onlyKeys.length ? all.filter((k) => onlyKeys.map((x) => upperKey(String(x))).includes(k)) : all;
};
const result = <P,>(value: P, ok: boolean, expected: readonly string[], got: ReadonlySet<string>, raw: string, warnings: string[]): ParseResult<P> =>
  ({ ok, value, missingKeys: expected.filter((k) => !got.has(k)), truncated: truncatedOf(raw), warnings });
/** A form as written („Worked contrast“, "design-logic") as its id. */
const formId = (v: string | null) => (v ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z_]/g, "");
/** A key field's leading key („P1 (Habituation)“, „**K2** sibling_value“ → P1, K2; `team-knowledge-parse.ts ›
 *  refOf`), anything else upper-cased as written (BASIS „true“ → TRUE); „-“, „keine“ → "". */
const keyField = (v: string | null) => upperKey(refOf(v ?? undefined));
/** An OPERATION named by its id or its German or English label („Abgrenzung“) as its id. */
const operationId = (v: string | null) => cognitiveOpsFromLabel(v)[0] ?? (v ?? "").toLowerCase().match(/[a-z]+/)?.[0] ?? null;

/** ITEM blocks keyed by SLOT (book §7.9): usable with a FORM and — a chain — ≥ 1 STEP, else a TEXT
 *  with ≥ 1 element line; a repeated SLOT keeps its first block. */
export function parseDepthReply(raw: string, input: DepthTaskInput): ParseResult<DepthReply> {
  const items: DepthReplyItem[] = [], warnings: string[] = [];
  for (const body of splitMarkedBlocks(raw, "ITEM")) {
    const f = readFields(body, DEPTH_LABELS);
    const key = upperKey(fieldValue(f, "SLOT")), form = formId(fieldValue(f, "FORM"));
    const steps = STEPS.flatMap((i) => { const t = unquote(fieldValue(f, `STEP_${i}`)); return t ? [{ text: t, elements: elementLines(f[`ELEMENTS_${i}`]) }] : []; });
    const item: DepthReplyItem = {
      key, form, operation: operationId(fieldValue(f, "OPERATION")), angle: fieldValue(f, "ANGLE") ?? "", ruleOut: keyField(fieldValue(f, "RULE_OUT")) || null,
      elements: elementLines(f.ELEMENTS), text: unquote(fieldValue(f, "TEXT")), steps: form === "chain" ? steps : [],
    };
    if (!/^D\d+$/.test(key) || !form || !(form === "chain" ? steps.length : item.text && item.elements.length)) { warnings.push(`ITEM ${key || "?"}: incomplete`); continue; }
    if (items.some((x) => x.key === key)) { warnings.push(`ITEM ${key}: repeated, first kept`); continue; }
    items.push(item);
  }
  const expected = expectedKeys("D", input.slots.length, (input as { onlyKeys?: unknown }).onlyKeys);
  return result({ items }, items.length > 0, expected, new Set(items.map((x) => x.key)), raw, warnings);
}

/** ITEM blocks keyed by TARGET + FORM (book §7.11): a statement with BASIS and STATEMENT, a
 *  contrast with TEXT and ≥ 1 element line; a target is answered by any usable block. */
export function parseRelearnReply(raw: string, input: RelearnTaskInput): ParseResult<RelearnReply> {
  const items: RelearnReplyItem[] = [], warnings: string[] = [];
  for (const body of splitMarkedBlocks(raw, "ITEM")) {
    const f = readFields(body, RELEARN_LABELS);
    const key = upperKey(fieldValue(f, "TARGET")), form = formId(fieldValue(f, "FORM"));
    const depth = Number(/\d+/.exec(fieldValue(f, "DEPTH") ?? "")?.[0] ?? NaN);
    const item: RelearnReplyItem = {
      key, form: form === "contrast" ? "contrast" : "statement", basis: keyField(fieldValue(f, "BASIS")), statement: unquote(fieldValue(f, "STATEMENT")),
      correction: fieldValue(f, "CORRECTION") ?? "", depth: Number.isFinite(depth) ? depth : null, elements: elementLines(f.ELEMENTS), text: unquote(fieldValue(f, "TEXT")),
    };
    const usable = /^T\d+$/.test(key) && (form === "statement" ? !!(item.basis && item.statement) : form === "contrast" && !!item.text && item.elements.length > 0);
    if (!usable) { warnings.push(`ITEM ${key || "?"} ${form || "?"}: incomplete`); continue; }
    if (items.some((x) => x.key === key && x.form === item.form)) { warnings.push(`ITEM ${key} ${item.form}: repeated, first kept`); continue; }
    items.push(item);
  }
  const n = Math.min(input.targets.length, CONCEPT_POLICY.relearn.targetsPerDay);
  return result({ items }, items.length > 0, expectedKeys("T", n, (input as { onlyKeys?: unknown }).onlyKeys), new Set(items.map((x) => x.key)), raw, warnings);
}

/**
 * The one targeted re-ask of a partial depth reply (book §4.5): `<key>:r1` with `onlyKeys` = the
 * slots the call SHOWED (its keyMap's D keys) that `answered` lacks. Null when none is missing or
 * the task is an `:r1` already (never `:r2`). A relearn call has none (one call a study day).
 */
export function reaskDepth(task: Pick<TaskRecord<unknown>, "key" | "tier" | "groupKey" | "priorityClass" | "priority" | "input">, keyMap: Readonly<Record<string, string>>,
  answered: ReadonlySet<string>): NewTask | null {
  const key = narrowKey(task.key), missing = Object.keys(keyMap).filter((k) => /^D\d+$/.test(k) && !answered.has(k));
  if (!key || !missing.length) return null;
  return {
    key, role: "author_depth", ...(task.tier ? { tier: task.tier } : {}), ...(task.groupKey ? { groupKey: task.groupKey } : {}), priorityClass: task.priorityClass,
    priority: task.priority, input: { ...((task.input ?? {}) as Record<string, unknown>), onlyKeys: missing },
  };
}

// §4 The role IO

export interface DepthIOs { depth: TeamRoleIO<DepthTaskInput, DepthReply>; relearn: TeamRoleIO<RelearnTaskInput, RelearnReply> }
/** The two depth IOs over a set of reads (no `narrow`: see the header). */
export function depthIOs(reads: DepthReads): DepthIOs {
  return {
    depth: { compose: (ctx, task) => composeDepth(reads, ctx, task), parse: (raw, task) => parseDepthReply(raw, task.input) },
    relearn: { compose: (ctx, task) => composeRelearn(reads, ctx, task), parse: (raw, task) => parseRelearnReply(raw, task.input) },
  };
}

const DB_IO = depthIOs(DB_DEPTH_READS);
/** author_depth (book §7.9): compose + parse; reducer `team-depth-reducers.ts › depthReducer`. */
export const depthIO = DB_IO.depth;
/** author_relearn (book §7.11): compose + parse; reducer `› relearnReducer`. */
export const relearnIO = DB_IO.relearn;
