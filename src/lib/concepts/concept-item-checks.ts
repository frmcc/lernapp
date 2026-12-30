/**
 * The authoring checks of the Konzept-Lernen team engine (book §5.3.3, D62, D65, D66): what code
 * proves about a model-written item before the blind item check sees it — v2's deep-text rules,
 * checks 1–8, 10 and 13 — and `checkModelText` (14), which holds every model line he reads to the
 * cited facts' words (K-R4), with the code line that replaces a failing one. What counts as the key
 * and what code offers as wrong live in `concept-mutations.ts`: the ACCEPT screen (9), closed
 * hygiene (11) and the statement link (12).
 *
 * Key terms (`key_not_term`, P8b): `concept-item-terms.ts`; element sense, core count, asked core:
 * `concept-item-elements.ts`. Leaks, negation scope, a pasted SUBJECT, joined questions (P9b):
 * `concept-item-words.ts`; check 1's leaks and a reverse cue's trivia (P9d): `concept-item-cues.ts`.
 * Which checks each draft runs: `concept-item-drafts.ts`. An issue rejects the draft (one
 * re-author, then the form is unsuitable, K-R8). Pure, raw strings in. No quiz import (D67):
 * `checkDeepText` carries `src/lib/quiz/concept-questions.ts › rejectQuestion` (suite conceptitems
 * pins them equal).
 */
// SECTIONS (grep "^// §"):
//   §1 facts and texts · §2 deep text (v2) · §3 checks 1–8 · §4 checks 10, 13 · §5 model text (14)
import type { CardKind, ClinicalSystem, FactType, KeySlot } from "@/lib/concepts/concept-facts";
import { renderFact } from "@/lib/concepts/concept-facts";
import { DEPTH_OPERATIONS, formAllowed, type Depth, type DepthForm } from "@/lib/concepts/concept-item-contract";
import type { ItemElement } from "@/lib/concepts/concept-item-types";
import { FREE_CONNECTIVES, NEGATION, STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { GENERIC_HEADS, assertedText, joinedQuestions, negatedWords, pastesSubject } from "@/lib/concepts/concept-item-words";
import { answerLeaks, namesForm } from "@/lib/concepts/concept-item-cues";
import {
  comparisonsOf, contentTokens, contrastPairs, findEntries, foldTransliteration, hasNegation, isEntryWord, isNumberToken,
  normalizeDe, numbersOf, signalsOf, stemMatch, tokensOf, trigramSimilarity, withParts, type Comparison,
} from "@/lib/concepts/concept-normalize";
import { coverOf, covered } from "@/lib/concepts/concept-cover";
import { FEATURE_CONNECTIVES } from "@/lib/concepts/concept-graph";
import { countOf, valueAsks } from "@/lib/concepts/concept-set-cue-words";

// §1 facts and texts

/** A fact as the checks read it (ConceptFact columns). */
export interface CheckFact {
  id: string; type: FactType; subject: string; relation: string; value: string; qualifier: string;
  direction: "up" | "down" | "none"; system: ClinicalSystem | null; keySlot: KeySlot; anchor: string;
}
export type ItemCheckCode = "deep_text" | "answer_in_cue" | "name_by_depth" | "operation_depth" | "form_kind" | "element_cites"
  | "element_count" | "element_core" | "element_kind" | "element_id" | "assign" | "rule_out" | "number_off_page" | "name_off_page" | "criterion_uncited"
  | "source_pointer" | "too_long" | "paraphrase" | "set_count" | "set_order" | "set_values" | "closed_source" | "closed_option"
  | "closed_key" | "closed_all_none" | "closed_negation" | "closed_length" | "closed_count" | "absolute" | "statement_link"
  | "statement_mutation" | "cue_contradicts" | "key_not_term" | "element_meaning" | "element_example" | "core_count" | "compound_cue";
export interface ItemIssue { code: ItemCheckCode; detail: string }

/** A slot's text; "-" is the authors' "nothing here". */
export const slotText = (s: string | null | undefined): string => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t === "-" ? "" : t; };
const slot = slotText;
/** The text an item on this fact asks for: its SUBJECT or VALUE side (`keySlotOf`). */
export const keyTextOf = (f: Pick<CheckFact, "keySlot" | "subject" | "value">): string => slot(f.keySlot === "subject" ? f.subject : f.value);
/** The fact as the student reads it (`renderFact`). */
export const factText = (f: CheckFact): string => renderFact({ subject: f.subject, relation: f.relation, value: f.value, qualifier: f.qualifier, system: f.system });
/** Normalised slots joined for one check. */
export const joinSlots = (...parts: string[]): string => normalizeDe(parts.map(slot).filter(Boolean).join(" ; "));
export const wordCount = (text: string): number => tokensOf(normalizeDe(text)).length;
export const itemIssue = (code: ItemCheckCode, detail: string): ItemIssue => ({ code, detail });
const issue = itemIssue;

// §2 deep text (v2)

const DEEP_MIN_CHARS = 40;
const DEEP_MAX_CHARS = 900;
const OPTION_LINE_RE = /^\s*\(?([A-Da-d])[).:]\s+\S/gm;
const CLOZE_RE = /_{3,}|\[\s*\.{3}\s*\]/;
/** Near-duplicate (word trigrams) of the unit's last DEEP_PREVIOUS texts; relaxed after
 *  DEEP_RELAX_AFTER failed authorings. */
export const DEEP_DUPLICATE = 0.6;
export const DEEP_DUPLICATE_RELAXED = 0.8;
export const DEEP_PREVIOUS = 6;
export const DEEP_RELAX_AFTER = 2;

export function deepDuplicateThreshold(failedAuthorings: number): number {
  return failedAuthorings >= DEEP_RELAX_AFTER ? DEEP_DUPLICATE_RELAXED : DEEP_DUPLICATE;
}

/** Answer options or a cloze in a deep text, or null. */
function shapeIssue(t: string): string | null {
  if (new Set([...t.matchAll(OPTION_LINE_RE)].map((m) => m[1].toUpperCase())).size >= 3) return "answer options (multiple choice)";
  return CLOZE_RE.test(t) ? "fill-in-the-blank" : null;
}
const tooLong = (t: string) => `too long (${t.length} > ${DEEP_MAX_CHARS} chars)`;

/** Why a deep text may not be stored, or null: 40–900 chars, no answer options, no cloze, no
 *  near-duplicate of `previous`. The rules and wording of `concept-questions.ts › rejectQuestion`. */
export function checkDeepText(text: string, previous: readonly string[], threshold: number = DEEP_DUPLICATE): string | null {
  const t = text.trim();
  if (t.length < DEEP_MIN_CHARS) return `too short (${t.length} < ${DEEP_MIN_CHARS} chars)`;
  if (t.length > DEEP_MAX_CHARS) return tooLong(t);
  const shape = shapeIssue(t);
  if (shape) return shape;
  const dup = previous.find((p) => trigramSimilarity(t, p) >= threshold);
  if (dup) return "near-duplicate of an earlier question";
  return null;
}

/** A chain has this many steps (book §5.3.1: 3, from 2 to 4). */
export const CHAIN_STEPS = { min: 2, max: 4 } as const;

/** v2's deep-text rules on a chain (P7 review C12): the caps per step (the first ≥ 40 chars; the
 *  later ones build on its reference), no options or cloze in any, no near-duplicate as a whole. */
export function checkChainText(steps: readonly string[], previous: readonly string[], threshold: number = DEEP_DUPLICATE): string[] {
  const out = steps.flatMap((s, i) => {
    const t = s.trim();
    const shape = shapeIssue(t);
    return [...(i === 0 && t.length < DEEP_MIN_CHARS ? [`too short (${t.length} < ${DEEP_MIN_CHARS} chars)`] : []), ...(t.length > DEEP_MAX_CHARS ? [tooLong(t)] : []),
      ...(shape ? [shape] : [])].map((r) => `step ${i + 1}: ${r}`);
  });
  const whole = steps.join("\n").trim();
  return previous.some((p) => trigramSimilarity(whole, p) >= threshold) ? [...out, "near-duplicate of an earlier question"] : out;
}

// §3 checks 1–8

/** Check 2: from depth 3 the concept is never named; at 4 no partner; at 3 a partner only as the
 *  RULE_OUT target. */
export function namesByDepth(text: string, depth: number, concept: { forms: readonly string[] },
  partners: readonly { id: string; forms: readonly string[] }[], ruleOutId: string | null): ItemIssue[] {
  if (depth < 3) return [];
  const t = normalizeDe(text);
  const words = withParts(tokensOf(t));
  const hits = (forms: readonly string[], who: string) => forms.flatMap((f) => { const h = namesForm(t, words, f); return h ? [issue("name_by_depth", `${who}:${h}`)] : []; });
  return [...hits(concept.forms, "concept"), ...partners.filter((p) => !(depth === 3 && p.id === ruleOutId)).flatMap((p) => hits(p.forms, "partner"))];
}

/** Check 3: OPERATION ∈ `DEPTH_OPERATIONS[depth]`; the FORM fits KIND and facets (`formAllowed`)
 *  and is one code asked for; a chain needs depth ≥ 2. */
export function operationAndForm(d: { depth: Depth; form: DepthForm; operation: string | null }, kind: CardKind, facets: ReadonlySet<string>,
  opts: { route?: boolean; requested?: readonly DepthForm[] } = {}): ItemIssue[] {
  const out: ItemIssue[] = [];
  if (!d.operation || !DEPTH_OPERATIONS[d.depth].includes(d.operation)) out.push(issue("operation_depth", `${d.operation ?? "-"}@${d.depth}`));
  if (!formAllowed(d.form, kind, facets, { route: opts.route })) out.push(issue("form_kind", `${d.form}/${kind}`));
  else if (opts.requested?.length && !opts.requested.includes(d.form)) out.push(issue("form_kind", `${d.form} not requested`));
  if (d.form === "chain" && d.depth < 2) out.push(issue("form_kind", "chain@1"));
  return out;
}

/** Check 4: every element cites ≥ 1 known fact; ids unique in the list (a grader's mark names
 *  one element, P7 review C05); reasoning from depth 3; min–max elements besides the rule-out
 *  line, one a core FACT element (RECALL counts those); a vignette one `assign` element naming the
 *  concept; a RULE_OUT one rule-out line. Legacy mode is exempt. */
export function elementIssues(elements: readonly ItemElement[], ctx: {
  known: ReadonlySet<string>; depth: number | null; legacy?: boolean; assignNeeded?: boolean; conceptForms?: readonly string[];
  ruleOut?: boolean; min?: number; max?: number; requireCore?: boolean;
}): ItemIssue[] {
  if (ctx.legacy) return [];
  const { min = 2, max = 4, requireCore = true } = ctx;
  const out: ItemIssue[] = [];
  for (const e of elements) {
    const unknown = e.factIds.filter((id) => !ctx.known.has(id));
    if (!e.factIds.length || e.kind === "legacy") out.push(issue("element_cites", `${e.id}: no fact`));
    else if (unknown.length) out.push(issue("element_cites", `${e.id}: ${unknown.join(", ")}`));
    if (e.kind === "reasoning" && (ctx.depth ?? 0) < 3) out.push(issue("element_kind", `${e.id}: reasoning below depth 3`));
  }
  const ids = elements.map((e) => e.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) out.push(issue("element_id", `${id} twice`));
  const counted = elements.filter((e) => e.kind !== "rule_out").length;
  if (counted < min || counted > max) out.push(issue("element_count", `${counted} ∉ [${min}, ${max}]`));
  if (requireCore && !elements.some((e) => e.core && e.kind === "fact")) out.push(issue("element_core", "no core fact element"));
  const assigns = elements.filter((e) => e.kind === "assign");
  if (!ctx.assignNeeded && assigns.length) out.push(issue("assign", "assign outside a vignette"));
  else if (ctx.assignNeeded && assigns.length !== 1) out.push(issue("assign", `${assigns.length} assign elements`));
  else if (ctx.assignNeeded) {
    const t = normalizeDe(assigns[0].text);
    if (!(ctx.conceptForms ?? []).some((f) => namesForm(t, withParts(tokensOf(t)), f))) out.push(issue("assign", `${assigns[0].id}: names no concept form`));
  }
  const ruleOuts = elements.filter((e) => e.kind === "rule_out").length;
  if (ctx.ruleOut ? ruleOuts !== 1 : ruleOuts > 0) out.push(issue("rule_out", `${ruleOuts} rule-out lines`));
  return out;
}

/** A number before one of these words touches a criterion (a duration, a count). */
const CRITERION_UNIT_RE = /^(tag|tage|tagen|woche\w*|monat\w*|jahr\w*|stunde\w*|symptom\w*|kriteri\w*|episode\w*|days?|weeks?|months?|years?|hours?|criteri\w*)$/;

/** Check 5: numbers and name-lexicon surnames stand on the cited pages (a scenario may invent
 *  numbers); in a clinical scenario (K-R6) a number touching a criterion stands in an element
 *  citing a criterion fact. No pages (legacy): no check. */
export function pageIssues(text: string, ctx: {
  pages: readonly string[]; names: ReadonlySet<string>; scenario?: boolean;
  clinical?: { criterionFacts: readonly CheckFact[]; elements: readonly ItemElement[] };
}): ItemIssue[] {
  if (!ctx.pages.length) return [];
  const t = normalizeDe(text);
  const page = ctx.pages.map((p) => normalizeDe(p)).join("\n");
  const out: ItemIssue[] = [];
  const pageNums = new Set(numbersOf(page));
  if (!ctx.scenario) for (const n of numbersOf(t)) if (!pageNums.has(n)) out.push(issue("number_off_page", n));
  const pageWords = new Set(withParts(tokensOf(page)).map(foldTransliteration));
  for (const w of withParts(tokensOf(t)).map(foldTransliteration)) if (ctx.names.has(w) && !pageWords.has(w)) out.push(issue("name_off_page", w));
  const clinical = ctx.scenario ? ctx.clinical : undefined;
  if (clinical) {
    const critIds = new Set(clinical.criterionFacts.map((f) => f.id));
    const critNums = new Set(clinical.criterionFacts.flatMap((f) => numbersOf(normalizeDe(factText(f)))));
    const tokens = tokensOf(t);
    tokens.forEach((tok, i) => {
      const nums = isNumberToken(tok) ? numbersOf(tok) : [];
      if (!nums.length || !(nums.some((n) => critNums.has(n)) || CRITERION_UNIT_RE.test(tokens[i + 1] ?? ""))) return;
      const cited = clinical.elements.some((e) => e.factIds.some((id) => critIds.has(id)) && numbersOf(normalizeDe(e.text)).some((n) => nums.includes(n)));
      if (!cited) out.push(issue("criterion_uncited", tok));
    });
  }
  return out;
}

/** Check 6: no pointer to the source (the book's words and their plurals). */
export const SOURCE_POINTER_RE = /\b(Vorlesung(?:en)?|Folien?|Tabellen?|Diagramm(?:e|en)?|lectures?|slides?|tables?|diagrams?)\b/i;
export function sourcePointer(text: string): ItemIssue[] {
  const m = SOURCE_POINTER_RE.exec(text);
  return m ? [issue("source_pointer", m[1])] : [];
}

/** Check 7: words per student-facing text. */
export const WORD_CAPS = { reverse: 25, forward: 25, study_brief: 25, core: 25, set: 30, deep: 60, vignette: 80, chainStep: 45, statement: 30 } as const;
export function lengthIssue(text: string, cap: number, what: string): ItemIssue[] {
  const n = wordCount(text);
  return n > cap ? [issue("too_long", `${what}: ${n} > ${cap} words`)] : [];
}

/** Check 8: no run of ≥ 5 consecutive normalised words shared with an anchor. [P9h5, X9] A shared run lying wholly inside one of
 *  `own` — the card facts' SUBJECTs, which the cue names (`concept-item-drafts.ts › checkCueDraft`) — is no copy: run 11's forward
 *  redos R22/R23 named p15's SUBJECTs „Körper verharrt im Zustand der Bereitstellung“ / „… im Rückzug, statt Handlungen
 *  auszuführen“ and died „paraphrase: koerper verharrt im zustand der“, leaving both „Zwei vegetative Grundstörungen“ rows without
 *  a live item (2 of the run's 3). A copied run of the anchor beyond the SUBJECT still fails. */
export const COPIED_RUN = 5;
export function copiedRun(text: string, anchors: readonly string[], run: number = COPIED_RUN, own: readonly string[] = []): ItemIssue[] {
  const grams = (s: string) => { const w = tokensOf(normalizeDe(s)); return new Set(w.slice(0, Math.max(0, w.length - run + 1)).map((_, i) => w.slice(i, i + run).join(" "))); };
  const mine = grams(text), named = new Set(own.flatMap((s) => [...grams(s)]));
  for (const a of anchors) for (const g of grams(a)) if (mine.has(g) && !named.has(g)) return [issue("paraphrase", g)];
  return [];
}

/** Check 8 (P9b): no SUBJECT pasted with its field's signs (`pastesSubject`). */
export function pastedSubjectIssues(text: string, facts: readonly Pick<CheckFact, "subject">[]): ItemIssue[] {
  return facts.flatMap((f) => (pastesSubject(text, f.subject) ? [issue("paraphrase", `pasted SUBJECT „${slot(f.subject)}“`)] : []));
}

/** Quick author rule 11 (P9b): two joined question words ask two things (`joinedQuestions`). */
export function compoundCueIssues(text: string): ItemIssue[] {
  const hit = joinedQuestions(text);
  return hit ? [issue("compound_cue", hit)] : [];
}

// §4 checks 10, 13

const ORDER_WORDS = new Set(["reihenfolge", "order"]);

/** A set cue's spec; `frame`: the names the cue must carry to say which list it asks (the list's
 *  title and its unit's name, P9d Must 5 (b)) — their words leak no member by a stem; [P9h3, R2] a member's `frame`: its
 *  numbered SUBJECT when its VALUE names it (`concept-item-drafts.ts › numberedCueIssues`: such a cue asks no numbers). */
export interface SetCueSpec { count: number; ordered: boolean; complete: boolean; members: readonly { label: string; value?: string; frame?: string }[]; frame?: readonly string[] }

/** Check 10: the right count (stated whenever the set is complete, never another), „Reihenfolge“
 *  / "order" exactly when ordered, no member named (its title words aside, `SetCueSpec.frame`), no
 *  member value asked — [P9h4, SYS-1] a value word only where it asks (`concept-set-cue-words.ts › valueAsks`: run 9's
 *  redo R27 „… anhand ihrer beschreibenden Namen …“ died here for an attribute of the names it asked). */
export function setCueIssues(text: string, set: SetCueSpec): ItemIssue[] {
  const t = normalizeDe(text);
  const words = tokensOf(t);
  const out: ItemIssue[] = [];
  const stated = new Set(words.flatMap((w) => { const n = countOf(w); return n === null ? [] : [n]; }));
  for (const n of stated) if (n !== set.count) out.push(issue("set_count", `${n} ≠ ${set.count}`));
  if (set.complete && !stated.has(set.count)) out.push(issue("set_count", `count ${set.count} missing`));
  if (words.some((w) => ORDER_WORDS.has(w)) !== set.ordered) out.push(issue("set_order", set.ordered ? "order missing" : "order on an unordered set"));
  const asks = valueAsks(text, set.frame ?? []);
  if (asks) out.push(issue("set_values", asks));
  const nums = new Set(numbersOf(t));
  for (const m of set.members) for (const n of numbersOf(normalizeDe(m.value ?? ""))) if (nums.has(n)) out.push(issue("set_values", n));
  return [...out, ...answerLeaks(text, set.members.map((m) => m.label), set.frame).map((l) => issue("answer_in_cue", l))];
}

const MIRROR: Record<string, string> = { "<": ">", ">": "<", "<=": ">=", ">=": "<=", "!=": "!=" };
/** Two comparisons on a shared operand (mirrored forms too): the same claim, another operator, or
 *  unrelated (null). */
export function comparisonMatch(c: Comparison, d: Comparison): "same" | "other" | null {
  if (c.left === d.left && c.right === d.right) return c.op === d.op ? "same" : "other";
  if (c.left === d.right && c.right === d.left) return MIRROR[c.op] === d.op ? "same" : "other";
  const shared = (c.left !== null && (c.left === d.left || c.left === d.right)) || (c.right !== null && (c.right === d.left || c.right === d.right));
  return shared ? (c.op === d.op ? "same" : "other") : null;
}

/** Comparisons of `text` that contradict one of `truth` (P7 review C02): on a shared operand with
 *  another operator („p > .05“ against „p < .05“), mirrored forms („.05 > p“) the same. */
export function comparisonContradictions(text: string, truth: string): string[] {
  const facts = comparisonsOf(normalizeDe(truth));
  return comparisonsOf(normalizeDe(text)).flatMap((c) => {
    const near = facts.map((d) => comparisonMatch(c, d)).filter((x) => x !== null);
    return near.length && !near.includes("same") ? [[c.left, c.op, c.right].filter(Boolean).join(" ")] : [];
  });
}

/** [P9g, the fifth live run's R7] Words by which a cue states an absence, as a negation does: „das Ausbleiben
 *  einer Bildung von …“ restates „bildet keine …“ („Fehler“ is none) — never one that is itself a word of the
 *  negated scope („aus fehlenden Werten“ for „nur aus nicht fehlenden Werten“ still drops the negation). `NEGATION`'s
 *  own words („kein-“, „nicht“, „ohne“) count as before. Normalised entry syntax. */
const CUE_ABSENCE: readonly string[] = [
  "ausbleib*|ausgeblieben*|bleibt ... aus|bleiben ... aus", "fehlen|fehlt|fehlte|fehlten|fehlend*", "abwesenheit|mangelnde*|unterbleib*|unterbleibt",
  "absence|absent", "lack|lacks|lacking|lacked", "missing", "fail to|fails to|failed to|failure to",
];

/** [P9h6] The words `pages` spell an abbreviation (2–6 capitals) of `text` with: those right before its bracket whose initials spell
 *  it („→ Unabhängige Variable (UV)“), as `concept-item-cues.ts › acronymSpelled` reads a key (from three letters there). */
function spelledOut(text: string, pages: readonly string[]): string[] {
  const abbrs = new Set(text.match(/(?<![\p{L}\p{N}])[A-ZÄÖÜ]{2,6}(?![\p{L}\p{N}])/gu)), out: string[] = [];
  for (const [, before, abbr] of pages.join("\n").matchAll(/([^\n(]*)\(\s*([A-ZÄÖÜ]{2,6})\s*\)/g)) {
    const ws = abbrs.has(abbr) ? tokensOf(normalizeDe(before)) : [];
    for (let j = ws.length - 1, n = abbr.length; j >= 0 && n; j--) {
      if (j < ws.length - 1 && STOPWORDS.has(ws[j])) continue;
      if (ws[j][0] !== normalizeDe(abbr[--n])[0]) break;
      if (!n) out.push(...ws.slice(j));
    }
  }
  return withParts(out);
}

/** [P9h6] The words a fact states un-negated: each slot's but those its own negations scope (`negatedWords`). */
const freeWords = (f: CheckFact): string[] => [{ value: f.subject }, { value: f.relation }, { relation: f.relation, value: f.value }, { qualifier: f.qualifier }].flatMap((p) => {
  const neg = negatedWords({ subject: "", relation: "", value: "", qualifier: "", ...p });
  return withParts(tokensOf(normalizeDe(slot(p.value ?? p.qualifier)))).filter((w) => !neg.includes(w));
});

/** Check 13 (K-R5): a cue may omit, never contradict its fact — no opposite direction, no causal
 *  claim for a correlation or an arrow, no negation dropped while asserting most words of its
 *  scope (P9b: `negatedWords`, `assertedText` — the RELATION word or asking contradicts nothing; P9d:
 *  a generic head of the scope („Reaktion“ of „ohne Reaktion“) is asserted only as a word of its own,
 *  never inside a compound such as „Abwehrreaktion“; P9g: an absence word, `CUE_ABSENCE`,
 *  keeps the negation), no contrast morpheme swapped („einseitig“/„zweiseitig“), no comparison flipped.
 *  [P9h6, run-13 S4] A reverse cue (`o.reverse`) reads its fact with the key slot a gap („…“, its DIRECTION too when the key states
 *  it): R3 (#10, 1gtwdmcu) died on its key „Abhängige Variable“, clear wrong, as a UV cue naming „abhängige Variable“ does. `o.pages`
 *  spell abbreviations (`spelledOut`: „der UV“), pairing no word the fact prints, inflected (run 10's „Abhängige Variable“ on
 *  „abhängig“). A scope word another slot states un-negated is no dropped negation (`freeWords`: R5, #30; run 10's BfS). */
export function cueContradictions(text: string, facts: readonly CheckFact[], o: { reverse?: boolean; pages?: readonly string[] } = {}): ItemIssue[] {
  const cue = signalsOf(text);
  const t = normalizeDe(text);
  const absent = findEntries(t, CUE_ABSENCE).map((h) => h.text.split(" ")[0]);
  const cueWords = withParts(tokensOf(t));
  const asserted = coverOf(assertedText(text));
  const asserts = (w: string) => (GENERIC_HEADS.has(w) ? asserted.list.some((a) => a === w || stemMatch(w, a)) : covered(w, asserted));
  const cueDirs = [...(cue.up ? ["up"] : []), ...(cue.down ? ["down"] : [])];
  const out: ItemIssue[] = [];
  const others = (w: CheckFact) => facts.filter((g) => g !== w).flatMap((g) => withParts(tokensOf(normalizeDe(factText(g)))));
  for (const whole of facts) {
    const f: CheckFact = o.reverse ? { ...whole, [whole.keySlot]: "…" } : whole;
    const ft = factText(f), fs = signalsOf(ft), key = o.reverse ? signalsOf(keyTextOf(whole)) : null;
    const dirs = new Set([...(fs.up ? ["up"] : []), ...(fs.down ? ["down"] : []), ...(f.direction !== "none" && !key?.up && !key?.down ? [f.direction] : [])]);
    if (cueDirs.length && dirs.size && !cueDirs.some((d) => dirs.has(d))) out.push(issue("cue_contradicts", `${f.id}: direction ${cueDirs.join("+")}≠${[...dirs].join("+")}`));
    if ((fs.correlational || fs.arrow) && !fs.causal && cue.causal && !cue.correlational) out.push(issue("cue_contradicts", `${f.id}: causal`));
    const words = cue.negation ? [] : negatedWords(f), free = freeWords(f);
    const scope = absent.some((a) => !words.some((w) => w === a || stemMatch(w, a))) ? [] : words.filter((w) => !free.some((a) => a === w || stemMatch(w, a)));
    if (scope.length && scope.filter(asserts).length * 2 > scope.length) out.push(issue("cue_contradicts", `${f.id}: negation dropped`));
    const printed = withParts(tokensOf(normalizeDe(ft)));
    for (const [x, y] of contrastPairs(cueWords, [...printed, ...spelledOut(ft, o.pages ?? [])])) {
      if (cueWords.some((w) => w === y || stemMatch(w, y)) && others(whole).some((w) => w === x || stemMatch(x, w))) continue;   // a contrast
      if (printed.includes(y) || !printed.some((w) => stemMatch(x, w))) out.push(issue("cue_contradicts", `${f.id}: ${x}/${y}`));
    }
    for (const c of comparisonContradictions(text, ft)) out.push(issue("cue_contradicts", `${f.id}: ${c}`));
  }
  return out;
}

// §5 model text (14)

/** The normalised words of the facts a model line cites. */
export function factTokensOf(facts: readonly CheckFact[]): string[] {
  return facts.flatMap((f) => tokensOf(normalizeDe(factText(f))));
}

/** Check 14 (K-R4): each word and number of a model line is a cited fact's word (equal, inflected,
 *  compound), a free or contrast connective (`concept-graph.ts › FEATURE_CONNECTIVES`) or in
 *  `extra` (a WHY's candidate value); a negation only with `opts.negation` or a negating fact. */
export function checkModelText(text: string, factTokens: readonly string[], extra: readonly string[] = [], opts: { negation?: boolean } = {}): { ok: boolean; stray: string[] } {
  const t = normalizeDe(text);
  const basis = [factTokens.join(" "), ...extra.map((e) => normalizeDe(e))].join(" ; ");
  const allowed = coverOf(basis);
  const nums = new Set(numbersOf(basis));
  const negOk = opts.negation === true || hasNegation(factTokens.join(" "));
  const connectives = new Set(findEntries(t, FREE_CONNECTIVES.filter((e) => /[a-z]/.test(e))).flatMap((h) => tokensOf(h.text)));
  const stray = new Set<string>();
  for (const w of contentTokens(t)) {
    if (/\d/.test(w)) { if (!numbersOf(w).every((n) => nums.has(n))) stray.add(w); }
    else if (isEntryWord(w, NEGATION)) { if (!negOk) stray.add(w); }
    else if (w.length > 1 && !connectives.has(w) && !FEATURE_CONNECTIVES.has(w) && !covered(w, allowed)) stray.add(w);
  }
  return { ok: stray.size === 0, stray: [...stray] };
}

export type ModelLineKind = "element" | "why" | "correction" | "note";
/** The prefix of a replaced WHY: „Laut Folie: {fact}“ (the material's language). */
export const PER_SLIDE = { german: "Laut Folie: ", english: "According to the slide: " } as const;

/** A model line kept when `checkModelText` passes, else code's: an element → its cited facts; a
 *  WHY → „Laut Folie: {fact}“; a CORRECTION → the true fact; a NOTE → null. */
export function modelLine(kind: ModelLineKind, text: string, cited: readonly CheckFact[],
  opts: { extra?: readonly string[]; truth?: readonly CheckFact[]; language?: "german" | "english" } = {}): { text: string | null; replaced: boolean } {
  const truth = opts.truth ?? [];
  const explains = kind === "why" || kind === "correction";
  const check = checkModelText(text, factTokensOf(explains ? [...cited, ...truth] : cited), opts.extra ?? [], { negation: explains });
  if (check.ok && text.trim()) return { text: text.trim(), replaced: false };
  const render = (fs: readonly CheckFact[]) => fs.map(factText).filter(Boolean).join("; ") || null;
  switch (kind) {
    case "element": return cited.length ? { text: render(cited), replaced: true } : { text: text.trim(), replaced: false };
    case "why": { const body = render(cited.length ? cited : truth); return { text: body && PER_SLIDE[opts.language ?? "german"] + body, replaced: true }; }
    case "correction": return { text: render(truth.length ? truth : cited), replaced: true };
    case "note": return { text: null, replaced: true };
  }
}
