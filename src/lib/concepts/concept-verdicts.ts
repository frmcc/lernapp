/**
 * The verdicts of the LLM-graded items in the Konzept-Lernen team engine (docs/concepts-items.md,
 * book §5.3.7, D17–D19, D63): the model marks elements, judges the operation and — [owner,
 * 2026-10-23] — gives the answer's VERDICT, which is final; code checks every quote, decides the
 * `assign` element, RECALL, the error route, the RETRY, the audit draw and its resolution.
 *
 * - `decideDeep` (a deep answer or one chain step): quotes through `concept-quote.ts ›
 *   verifyQuote` (the typed answer, else his handwriting's transcript), the assignment by term,
 *   RECALL from the core fact elements (≥ 1 on a pass), pass = the model's VERDICT — only
 *   without one code's rules: OP forced to fail without the rule-out or the assignment, grounded
 *   pass = RECALL 2 ∧ OP pass ∧ no verified core gap ∧ no verified contradiction of a page on a
 *   core element (legacy: OP pass ∧ MASTERY ≥ 80 ∧ no core gap) —, MASTERY clamped to the
 *   verdict, PROBLEM → void, no MASTERY → ungraded, the RETRY, and the feedback card rewritten so
 *   every line he reads is code-checked (K-R4, `concept-feedback-card.ts › renderDeepFeedback`).
 * - `decideMicro` (forward cues, reasons, retries, why_wrong, terms, lists, calculations): the
 *   VERDICT, or without one the marks (`microVerdict`).
 * - `deriveErrorRoute`, `needsAudit` (deterministic by attempt id), `resolveAudit` (a disputed
 *   audit voids the attempt, K-D7), `acceptAppeal` (the appeal's VERDICT: raise, keep, lower),
 *   `appealAllowed`, `combineChain` (a chain's elements by step, `chainElementId`).
 *
 * Confidence never reaches a grader; it only picks audit rule (d). Pure: the caller (the grader
 * reducers of `src/lib/grading/`) parses the reply and passes the model-text check (`keepLine`,
 * `keepNote`; `concept-feedback-card.ts › modelLineKeeper` builds it); terms are matched by
 * `concept-match.ts › termsInText`; concepts never import grading (D67).
 */
// SECTIONS (grep "^// §"):
//   §1 Shapes · §2 Quotes and marks · §3 The assignment (K-D3) · §4 RECALL, OP, pass, mastery
//   §5 Contradictions of the pages · §6 The RETRY · §7 The deep decision · §8 The micro decision
//   §9 Error route, audit · §10 Appeals
import {
  passesNeeded, type Confidence, type Depth, type DepthForm, type ErrorRoute, type IntegrationForm, type ItemFamily,
} from "@/lib/concepts/concept-item-contract";
import type { DeepVerdict, ElementMark, ItemElement, LexiconTerm } from "@/lib/concepts/concept-item-types";
import { renderDeepFeedback } from "@/lib/concepts/concept-feedback-card";
import { PASS_FRACTION } from "@/lib/concepts/concept-ladder";
import { NEGATION } from "@/lib/concepts/concept-lexicon";
import { stableFraction } from "@/lib/concepts/concept-memory";
import { termKeyOf, termsInText } from "@/lib/concepts/concept-match";
import { compactForm, contentTokens, isEntryWord, isNumberToken, normalizeDe, stemMatch, stripLeading, tokensOf } from "@/lib/concepts/concept-normalize";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { quoteHaystack, verifyPageQuote, verifyQuote, type QuoteHaystack, type QuotePage } from "@/lib/concepts/concept-quote";

// §1 Shapes

/** grounded: the team's items (RECALL, elements); legacy: a ladder question's twin (OP, MASTERY). */
export type GradeMode = "grounded" | "legacy";
/** A grader's element mark before code checked its quote. */
export interface RawMark { id: string; mark: ElementMark["mark"]; quote: string | null }
/** A CONTRADICTS_PAGE line: the answer's claim and the page text it contradicts. */
export interface PageContradiction { answerQuote: string; pageQuote: string; page: number | null; elementId?: string | null }
/** A contradiction whose two quotes code found, with the elements it concerns. */
export interface VerifiedContradiction { answerQuote: string; pageQuote: string; page: number; elementIds: string[]; core: boolean }
/** A cited fact of the item, to tie a contradiction's page quote to the elements citing it. */
export interface CitedFact { id: string; page: number | null; anchor: string }
/** A partner concept the grader may name (CONFUSED_WITH, CONFUSION), by its names. */
export interface PartnerRef { id: string; names: readonly string[] }
/** The `assign` element's terms (K-D3): the concept (its ACCEPT forms) and the module lexicon's
 *  other terms (those of its slot type count; the rule-out partner among them). */
export interface AssignTerms { concept: LexiconTerm; others: readonly LexiconTerm[] }

/** A deep grade (one ASSESSMENT) as the reducer parsed it, plus what code checks it against. */
export interface DeepGradeInput {
  /** false = no usable ASSESSMENT after the format retry. */
  parsed: boolean;
  marks: readonly RawMark[];
  op: "pass" | "fail";
  /** The model's RECALL (code decides; a disagreement is logged). */
  recall: 0 | 1 | 2 | null;
  /** The model's MASTERY; null = „-“. */
  mastery: number | null;
  /** [owner, 2026-10-23] The model's VERDICT — the pass; null or absent: code's rules decide (`passOf`). */
  verdict?: "pass" | "fail" | null;
  coreGap: { quote: string; note: string } | null;
  contradictions: readonly PageContradiction[];
  /** CONFUSED_WITH: a partner's name, or null for „-“. */
  confusedWith: string | null;
  /** PROBLEM yes: the item is defective. */
  problem: { note: string } | null;
  /** The RETRY line, or null for „-“. */
  retry: string | null;
  /** His typed answer and the transcript of his handwriting (TRANSCRIPT), if any. */
  answer: string; transcript: string | null;
  question: string;
  family: ItemFamily; form: DepthForm | IntegrationForm | null;
  /** The item's RULE_OUT (secret.ruleOut): its `rule_out` elements must be present for OP. */
  ruleOut: string | null;
  pages: readonly QuotePage[]; facts?: readonly CitedFact[];
  partners: readonly PartnerRef[];
  assign: AssignTerms | null;
  language: "german" | "english";
  /** FEEDBACK to rewrite: code's good-answer lines (fact text „(S. N)“) and the line check. */
  feedback?: { text: string; goodAnswer: readonly string[]; keepLine: (line: string) => boolean } | null;
}
/** The RETRY a fail or a missed core element brings (served after the result is seen, K-U2). */
export interface RetryDraft { text: string; elementIds: string[]; fallback: boolean }
export type DeepGradeOutcome =
  | {
    status: "graded"; verdict: DeepVerdict; pass: boolean; marks: ElementMark[];
    /** The grader's own OP before code forced it (an appeal decides again from it). */
    modelOp: "pass" | "fail";
    /** A credited or charged quote stood only in the transcript (audit rule f). */
    transcriptBased: boolean;
    /** Code's RECALL differs from the model's (logged; code wins). */
    recallDisagrees: boolean;
    contradictions: VerifiedContradiction[];
    /** The assignment as code read it: the term it names, and the partner when that is one. */
    assign: { elementId: string; mark: ElementMark["mark"]; termId: string | null; partnerId: string | null } | null;
    retry: RetryDraft | null;
    /** A pass carrying exactly its core elements and none of the others (audit rule a). */
    borderline: boolean;
    feedback: string | null; warnings: string[];
  }
  | { status: "ungraded"; reason: "unparseable" | "no_mastery" }
  | { status: "void"; reason: "problem"; note: string };

/** Mastery at and above which a grade reads as a pass (PASS_FRACTION 0.8 → 80). */
export const PASS_MASTERY = Math.round(PASS_FRACTION * 100);
/** A RETRY line's length window; outside it (or leaking a core value) the fallback is used. */
export const RETRY_MIN_CHARS = 10;
export const RETRY_MAX_CHARS = 200;
export const RETRY_FALLBACK = {
  german: "Schreib aus dem Gedächtnis auf, was deiner Antwort eben gefehlt hat.",
  english: "Write down from memory what your answer just missed.",
} as const;
/** Appeals: one per attempt, within 14 days of the grade, an argument of ≤ 1,000 characters. */
export const APPEAL_WINDOW_DAYS = 14;
export const APPEAL_MAX_CHARS = 1_000;
/** The families an appeal may target: every LLM-graded answer — [owner, 2026-10-23] every typed one: a key, a list and a
 *  calculation too (a statement's reason included). */
export const APPEAL_FAMILIES: ReadonlySet<ItemFamily> = new Set<ItemFamily>(["deep", "chain", "integration", "forward_cue", "statement", "reverse_cue", "set_recall", "procedure"]);
/** Families whose answer is a term, a list line or a number: a one-word quote counts (`MicroGradeInput.shortQuotes`). */
const SHORT_QUOTES: ReadonlySet<string> = new Set(["reverse_cue", "set_recall", "procedure"]);
/** Forms whose failed operation is a method error (with integration methods_lens / study_design). */
const METHOD_FORMS: ReadonlySet<string> = new Set(["design_logic", "interpret_finding", "critique", "methods_lens", "study_design"]);

// §2 Quotes and marks

const MARK_RANK: Record<ElementMark["mark"], number> = { wrong: 0, absent: 1, partial: 2, present: 3 };

/** The two haystacks a grade's quotes may stand in: his typed answer, then the transcript. */
interface Hay { answer: QuoteHaystack; transcript: QuoteHaystack | null; minWords?: number }
function hayOf(answer: string, transcript: string | null, minWords?: number): Hay {
  return { answer: quoteHaystack(answer), transcript: transcript && transcript.trim() && transcript.trim() !== "-" ? quoteHaystack(transcript) : null, minWords };
}
/** Where a quote of his answer stands: "answer", "transcript" (only there), or null. The span is
 *  the matched text of his own words (normalised). */
function locateAnswerQuote(hay: Hay, quote: string | null): { where: "answer" | "transcript"; span: string } | null {
  if (!quote || !quote.trim()) return null;
  for (const where of ["answer", "transcript"] as const) {
    const h = hay[where];
    if (!h) continue;
    const c = verifyQuote(h, quote, hay.minWords);
    if (c.ok) return { where, span: c.fragments.map((f) => f.found ?? "").join(" ") };
  }
  return null;
}

interface CheckedMarks { marks: ElementMark[]; spans: Map<string, string>; transcriptBased: boolean; warnings: string[] }

/**
 * Every element gets exactly one mark: a present, partial or wrong mark keeps its quote only when
 * code finds it in the answer (else absent, `verified` false, the quote kept for the log); an
 * element without a mark is absent; unknown ids and repeated marks are dropped with a warning.
 */
function checkMarks(raw: readonly RawMark[], elements: readonly ItemElement[], hay: Hay): CheckedMarks {
  const byId = new Map<string, RawMark>();
  const warnings: string[] = [];
  for (const m of raw) {
    if (!elements.some((e) => e.id === m.id)) warnings.push(`unknown_element:${m.id}`);
    else if (byId.has(m.id)) warnings.push(`repeated_mark:${m.id}`);
    else byId.set(m.id, m);
  }
  const spans = new Map<string, string>();
  let transcriptBased = false;
  const marks = elements.map((e): ElementMark => {
    const m = byId.get(e.id);
    if (!m || m.mark === "absent") return { id: e.id, mark: "absent", quote: m?.quote ?? null, verified: false };
    const hit = locateAnswerQuote(hay, m.quote);
    if (!hit) return { id: e.id, mark: "absent", quote: m.quote, verified: false };
    spans.set(e.id, hit.span);
    if (hit.where === "transcript") transcriptBased = true;
    return { id: e.id, mark: m.mark, quote: m.quote, verified: true };
  });
  return { marks, spans, transcriptBased, warnings };
}

// §3 The assignment (K-D3)

const TERM_NEGATIONS: readonly string[] = [...NEGATION, "statt|anstatt|anstelle", "than"];
/** Where a negated mention ends: the contrast that follows it („nicht X, sondern Y“). */
const CLAUSE_BREAKS: ReadonlySet<string> = new Set(["sondern", "vielmehr", "aber", "jedoch", "but", "rather", "however"]);
/** Words after a negation that it covers at most („nicht um einen typischen Deckeneffekt“). */
const NEGATED_WORDS = 4;

/**
 * His words without the negated mentions: a negation or rule-out word („nicht“, „kein“, „statt“,
 * "rather than") and up to four words after it, or up to the contrast that follows („sondern“),
 * are left out — a rule-out names the partner without assigning it. „nicht nur“ / "not only"
 * negates nothing.
 */
function withoutNegated(words: readonly string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const notOnly = (words[i] === "nicht" || words[i] === "not") && words[i + 1] === (words[i] === "nicht" ? "nur" : "only");
    if (notOnly || !isEntryWord(words[i], TERM_NEGATIONS)) { out.push(words[i]); continue; }
    let j = i + 1;
    while (j < words.length && j <= i + NEGATED_WORDS && !CLAUSE_BREAKS.has(words[j])) j++;
    i = j - 1;
  }
  return out;
}

/**
 * The `assign` element decided by code (K-D3, D63): present only when the span of his answer the
 * grader quoted names the concept — an ACCEPT form within `concept-match.ts › termsInText`
 * (gradeTerm's forms, typo classes and minimal pairs) — and no other term of its slot type;
 * naming another term (the rule-out partner above all) is wrong; neither is absent. A term inside
 * the concept's own name („Regression“ in „Regression zur Mitte“) is no second naming, and a
 * negated mention (`withoutNegated`) is none at all.
 */
export function judgeAssignment(span: string, terms: AssignTerms): { mark: "present" | "wrong" | "absent"; termId: string | null } {
  const text = withoutNegated(tokensOf(normalizeDe(span))).join(" ");
  const found = termsInText(text, termKeyOf(terms.concept), { lexicon: terms.others.filter((t) => t.id !== terms.concept.id) });
  if (found.others.length) return { mark: "wrong", termId: found.others[0].termId };
  return found.key ? { mark: "present", termId: terms.concept.id } : { mark: "absent", termId: null };
}

const compactNorm = (s: string) => compactForm(stripLeading(normalizeDe(s)));

/** A named partner resolved to its id (normalised compact names); null for „-“ or a stranger. */
export function resolvePartner(name: string | null, partners: readonly PartnerRef[]): string | null {
  const n = name ? compactNorm(name) : "";
  if (!n || n === "-") return null;
  return partners.find((p) => p.names.some((x) => compactNorm(x) === n))?.id ?? null;
}

// §4 RECALL, OP, pass, mastery

/** The elements RECALL reads: the core fact elements (legacy elements in legacy items); without
 *  any, the other core elements but the assignment and the rule-out; without those, all such. */
function recallElements(elements: readonly ItemElement[]): ItemElement[] {
  const facts = elements.filter((e) => e.core && (e.kind === "fact" || e.kind === "legacy"));
  if (facts.length) return facts;
  const core = elements.filter((e) => e.core && e.kind !== "assign" && e.kind !== "rule_out");
  return core.length ? core : elements.filter((e) => e.kind !== "assign" && e.kind !== "rule_out");
}

/** RECALL by code: 2 = every recall element present; 1 = one present or partial and none wrong; else 0. */
export function recallOf(marks: readonly ElementMark[], elements: readonly ItemElement[]): 0 | 1 | 2 {
  const on = recallElements(elements);
  if (!on.length) return 0;
  const markOf = (id: string) => marks.find((m) => m.id === id)?.mark ?? "absent";
  const ms = on.map((e) => markOf(e.id));
  if (ms.every((m) => m === "present")) return 2;
  return ms.some((m) => m === "present" || m === "partial") && !ms.includes("wrong") ? 1 : 0;
}

/** OP: the model's judgement, forced to fail when a RULE_OUT is set and a rule-out element is
 *  not present, or when an assignment element is not present. */
function opOf(modelOp: "pass" | "fail", marks: readonly ElementMark[], elements: readonly ItemElement[], ruleOut: string | null, warnings: string[]): "pass" | "fail" {
  const present = (e: ItemElement) => marks.find((m) => m.id === e.id)?.mark === "present";
  const ruleOuts = elements.filter((e) => e.kind === "rule_out");
  if (ruleOut && !ruleOuts.length) warnings.push("rule_out_without_element");
  if (ruleOut && ruleOuts.some((e) => !present(e))) return "fail";
  if (elements.some((e) => e.kind === "assign" && !present(e))) return "fail";
  return modelOp;
}

/** MASTERY as he sees it, clamped to the verdict: a fail at most 79, a pass at least 80. */
export function clampMastery(mastery: number, pass: boolean): number {
  const m = Math.round(Math.min(100, Math.max(0, Number.isFinite(mastery) ? mastery : 0)));
  return pass ? Math.max(PASS_MASTERY, m) : Math.min(PASS_MASTERY - 1, m);
}

interface Grounds { recall: 0 | 1 | 2; op: "pass" | "fail"; coreGap: boolean; coreContradiction: boolean; mastery: number }
function passOf(g: Grounds, mode: GradeMode): boolean {
  if (mode === "legacy") return g.op === "pass" && g.mastery >= PASS_MASTERY && !g.coreGap;
  return g.recall === 2 && g.op === "pass" && !g.coreGap && !g.coreContradiction;
}

// §5 Contradictions of the pages

/** Two normalised spans of his answer overlap: they share a run of min(3, both lengths) words. */
function overlaps(a: string, b: string): boolean {
  const x = a.split(" ").filter(Boolean), y = b.split(" ").filter(Boolean);
  const run = Math.min(3, x.length, y.length);
  if (!run) return false;
  for (let i = 0; i + run <= x.length; i++) {
    if (` ${y.join(" ")} `.includes(` ${x.slice(i, i + run).join(" ")} `)) return true;
  }
  return false;
}

/**
 * CONTRADICTS_PAGE lines whose answer quote stands in his answer and whose page quote stands on a
 * page; the rest is dropped. Each is tied to the elements it concerns — the element the reducer
 * named, the elements whose credited or charged span it overlaps, the elements citing a fact
 * whose anchor holds the page quote — and is `core` when one of them is.
 */
function checkContradictions(lines: readonly PageContradiction[], hay: Hay, pages: readonly QuotePage[], elements: readonly ItemElement[],
  spans: ReadonlyMap<string, string>, facts: readonly CitedFact[]): { verified: VerifiedContradiction[]; transcript: boolean } {
  const verified: VerifiedContradiction[] = [];
  let transcript = false;
  for (const c of lines) {
    const inAnswer = locateAnswerQuote(hay, c.answerQuote);
    const onPage = verifyPageQuote(pages, c.pageQuote, c.page);
    if (!inAnswer || !onPage) continue;
    if (inAnswer.where === "transcript") transcript = true;
    const ids = new Set<string>();
    if (c.elementId && elements.some((e) => e.id === c.elementId)) ids.add(c.elementId);
    for (const [id, span] of spans) if (overlaps(inAnswer.span, span)) ids.add(id);
    for (const f of facts) {
      if (f.page !== null && f.page !== onPage.page) continue;
      if (!verifyQuote(f.anchor, c.pageQuote).ok && !verifyQuote(c.pageQuote, f.anchor).ok) continue;
      for (const e of elements) if (e.factIds.includes(f.id)) ids.add(e.id);
    }
    const elementIds = elements.filter((e) => ids.has(e.id)).map((e) => e.id);
    verified.push({
      answerQuote: c.answerQuote, pageQuote: c.pageQuote, page: onPage.page, elementIds,
      core: elements.some((e) => e.core && ids.has(e.id)),
    });
  }
  return { verified, transcript };
}

// §6 The RETRY

/** The same word, or the same word inflected (`stemMatch`: „beschreibt“/„beschreibe“, never a
 *  compound's head alone: „Stichprobe“ is not „Stichprobenumfang“). */
const sameWord = (a: string, b: string) => a === b || stemMatch(a, b);

/** The value words of the missed core elements a RETRY must not contain: their content words and
 *  numbers that the question does not already show. */
function coreValueWords(missed: readonly ItemElement[], question: string): string[] {
  const asked = contentTokens(normalizeDe(question));
  return [...new Set(missed.flatMap((e) => contentTokens(normalizeDe(e.text))))]
    .filter((t) => (isNumberToken(t) || t.length >= 4) && !asked.some((q) => sameWord(q, t)));
}

/** [2026-12-30] Does a follow-up question (`concept-tutor.ts › followProblem`) give one of its own elements away: a number
 *  of it, or more than half of its value words (two at least), that `shown` — what he has read or written already — does not
 *  hold? Coarser than a RETRY's rule on purpose: a RETRY has a fixed fallback, a follow-up has none, and the blind check
 *  (`item_check`) judges the finer cases. */
export function givesAway(text: string, elements: readonly ItemElement[], shown: string): boolean {
  const said = contentTokens(normalizeDe(text));
  return elements.some((e) => {
    const words = coreValueWords([e], shown), told = words.filter((v) => said.some((t) => sameWord(t, v)));
    return told.some((t) => isNumberToken(t)) || (told.length >= 2 && told.length * 2 > words.length);
  });
}

/**
 * The RETRY of a grade (book §5.3.7 rule 10): due when a core element is not present (absent,
 * partial, wrong — a fail on RECALL, the assignment or the rule-out) or a verified page
 * contradiction concerns it; elements = those missed core elements. Its text is the grader's
 * RETRY line when it has 10–200 characters and none of their value words, else the fixed
 * fallback in his language. A fail on OP alone (or on a core gap tied to no element) brings none:
 * a RETRY is graded against its missed elements, and the error route's worked contrast or methods
 * lens is that fail's remedy.
 */
export function retryFor(line: string | null, missed: readonly ItemElement[], question: string, language: "german" | "english"): RetryDraft | null {
  if (!missed.length) return null;
  const elementIds = missed.map((e) => e.id);
  const text = (line ?? "").trim();
  const values = coreValueWords(missed, question);
  const leaks = contentTokens(normalizeDe(text)).some((t) => values.some((v) => sameWord(v, t)));
  if (text && text !== "-" && text.length >= RETRY_MIN_CHARS && text.length <= RETRY_MAX_CHARS && !leaks) return { text, elementIds, fallback: false };
  return { text: RETRY_FALLBACK[language], elementIds, fallback: true };
}

// §7 The deep decision

/**
 * One deep answer (or one chain step) from its parsed ASSESSMENT (book §5.3.7 rules 1–10).
 * Order: unparseable → ungraded; PROBLEM → void (the item retires, a replacement is authored);
 * MASTERY „-“ → ungraded (never silently graded, O4); else graded: quotes verified, the
 * assignment by code, RECALL by code (a disagreement logged), the core gap and page
 * contradictions only when verified, [owner, 2026-10-23] pass = the model's VERDICT (good enough
 * counts: a pass lifts RECALL to at least 1 and OP to pass, and brings no RETRY) — without one,
 * OP forced and pass by `mode` —, MASTERY clamped, the error route, the RETRY, the feedback card.
 */
export function decideDeep(marks: readonly RawMark[], elements: readonly ItemElement[], modelOp: "pass" | "fail", mode: GradeMode,
  extra: Omit<DeepGradeInput, "marks" | "op">): DeepGradeOutcome {
  if (!extra.parsed) return { status: "ungraded", reason: "unparseable" };
  if (extra.problem) return { status: "void", reason: "problem", note: extra.problem.note };
  if (extra.mastery === null || !Number.isFinite(extra.mastery)) return { status: "ungraded", reason: "no_mastery" };

  const hay = hayOf(extra.answer, extra.transcript);
  const checked = checkMarks(marks, elements, hay);
  const warnings = [...checked.warnings];
  let assign: Extract<DeepGradeOutcome, { status: "graded" }>["assign"] = null;
  const assignEl = elements.find((e) => e.kind === "assign");
  if (assignEl) {
    const i = checked.marks.findIndex((m) => m.id === assignEl.id);
    const span = checked.spans.get(assignEl.id);
    if (!extra.assign) warnings.push("assign_without_terms");
    const judged = span && extra.assign ? judgeAssignment(span, extra.assign) : { mark: "absent" as const, termId: null };
    const named = judged.mark === "wrong" ? extra.assign?.others.find((t) => t.id === judged.termId) : undefined;
    const partnerId = named && extra.partners.some((p) => p.id === named.ownerId) ? named.ownerId : null;
    checked.marks[i] = { ...checked.marks[i], mark: judged.mark, verified: checked.marks[i].verified && judged.mark !== "absent" };
    assign = { elementId: assignEl.id, mark: judged.mark, termId: judged.termId, partnerId };
  }

  const codeRecall = recallOf(checked.marks, elements);
  const forcedOp = opOf(modelOp, checked.marks, elements, extra.ruleOut, warnings);
  const gapAt = extra.coreGap ? locateAnswerQuote(hay, extra.coreGap.quote) : null;
  const coreGap = gapAt && extra.coreGap ? { quote: extra.coreGap.quote, note: extra.coreGap.note } : null;
  const contra = checkContradictions(extra.contradictions, hay, extra.pages, elements, checked.spans, extra.facts ?? []);
  // [owner, 2026-10-23] „gut genug“: the model's VERDICT is the pass; code's rules only when it gave none
  const ai = extra.verdict === "pass" || extra.verdict === "fail" ? extra.verdict === "pass" : null;
  if (ai === null) warnings.push("verdict_missing");
  const pass = ai ?? passOf({ recall: codeRecall, op: forcedOp, coreGap: !!coreGap, coreContradiction: contra.verified.some((c) => c.core), mastery: extra.mastery }, mode);
  const recall: 0 | 1 | 2 = ai ? (Math.max(codeRecall, 1) as 1 | 2) : codeRecall;
  const op = ai === null ? forcedOp : ai ? "pass" : modelOp;
  const masteryShown = clampMastery(extra.mastery, pass);
  const confusedWith = resolvePartner(extra.confusedWith, extra.partners) ?? assign?.partnerId ?? null;
  if (extra.confusedWith && extra.confusedWith.trim() !== "-" && !resolvePartner(extra.confusedWith, extra.partners)) warnings.push("confused_with_unknown");
  const errorRoute = deriveErrorRoute({ disputed: false, pass, recall, op, confusedWith, family: extra.family, form: extra.form });

  const markOf = (id: string) => checked.marks.find((m) => m.id === id)?.mark ?? "absent";
  const contradicted = new Set(contra.verified.flatMap((c) => c.elementIds));
  const missed = elements.filter((e) => e.core && (markOf(e.id) !== "present" || contradicted.has(e.id)));
  const retry = ai ? null : retryFor(extra.retry, missed, extra.question, extra.language);
  const nonCore = elements.filter((e) => !e.core);
  const borderline = pass && nonCore.length > 0 && nonCore.every((e) => markOf(e.id) !== "present");
  const transcriptBased = checked.transcriptBased || (gapAt?.where === "transcript") || contra.transcript;
  const feedback = extra.feedback
    ? renderDeepFeedback(extra.feedback.text, { masteryShown, goodAnswer: extra.feedback.goodAnswer, keepLine: extra.feedback.keepLine, language: extra.language })
    : null;
  return {
    status: "graded", pass, marks: checked.marks, modelOp, transcriptBased, recallDisagrees: extra.recall !== null && extra.recall !== codeRecall,
    contradictions: contra.verified, assign, retry, borderline, feedback, warnings,
    verdict: { verdict: pass ? "pass" : "fail", recall, op, masteryShown, coreGap, confusedWith, errorRoute, retryText: retry?.text ?? null },
  };
}

/** A chain step's element as the chain's merged marks, contradictions and RETRY name it („S2:E1“):
 *  each step numbers its elements from E1 (book §7.9 ELEMENTS_n), so a bare id is ambiguous across
 *  steps (P7 review C05). The retry author and the result view resolve it against the chain secret. */
export const chainElementId = (stepId: string, elementId: string): string => `${stepId}:${elementId}`;

/**
 * A chain's verdict from its steps' decisions (D19, K-D4), each step by its secret step id: any
 * step ungraded → ungraded; any void → void; else pass only when every step passes; RECALL the
 * lowest, OP fail when any fails, MASTERY the mean clamped to the chain's verdict, the first
 * failing step's core gap, partner and route, and one RETRY over every step's missed core
 * elements. Every element id in the result is step-qualified (`chainElementId`).
 */
export function combineChain(steps: readonly { stepId: string; outcome: DeepGradeOutcome }[], language: "german" | "english"): DeepGradeOutcome {
  if (!steps.length) return { status: "ungraded", reason: "unparseable" };
  const bad = steps.find((s) => s.outcome.status === "ungraded") ?? steps.find((s) => s.outcome.status === "void");
  if (bad) return bad.outcome;
  const graded = steps.map((s) => ({ stepId: s.stepId, g: s.outcome as Extract<DeepGradeOutcome, { status: "graded" }> }));
  const qualify = (stepId: string, ids: readonly string[]) => ids.map((id) => chainElementId(stepId, id));
  const pass = graded.every((s) => s.g.pass);
  const first = graded.find((s) => !s.g.pass) ?? graded[0];
  const mean = graded.reduce((a, s) => a + s.g.verdict.masteryShown, 0) / graded.length;
  const missed = graded.flatMap((s) => qualify(s.stepId, s.g.retry?.elementIds ?? []));
  const lines = graded.map((s) => s.g.retry).filter((r): r is RetryDraft => !!r);
  const retry: RetryDraft | null = !missed.length ? null
    : { ...(lines.length === 1 && !lines[0].fallback ? lines[0] : { text: RETRY_FALLBACK[language], fallback: true }), elementIds: missed };
  const verdict: DeepVerdict = {
    verdict: pass ? "pass" : "fail", recall: Math.min(...graded.map((s) => s.g.verdict.recall)) as 0 | 1 | 2,
    op: graded.some((s) => s.g.verdict.op === "fail") ? "fail" : "pass", masteryShown: clampMastery(mean, pass),
    coreGap: first.g.verdict.coreGap, confusedWith: first.g.verdict.confusedWith, errorRoute: pass ? null : first.g.verdict.errorRoute, retryText: retry?.text ?? null,
  };
  const assign = first.g.assign && { ...first.g.assign, elementId: chainElementId(first.stepId, first.g.assign.elementId) };
  return {
    status: "graded", verdict, pass, marks: graded.flatMap((s) => s.g.marks.map((m) => ({ ...m, id: chainElementId(s.stepId, m.id) }))),
    modelOp: graded.some((s) => s.g.modelOp === "fail") ? "fail" : "pass", transcriptBased: graded.some((s) => s.g.transcriptBased),
    recallDisagrees: graded.some((s) => s.g.recallDisagrees),
    contradictions: graded.flatMap((s) => s.g.contradictions.map((c) => ({ ...c, elementIds: qualify(s.stepId, c.elementIds) }))), assign,
    retry, borderline: pass && graded.some((s) => s.g.borderline), feedback: null, warnings: graded.flatMap((s) => s.g.warnings.map((w) => `${s.stepId}:${w}`)),
  };
}

// §8 The micro decision

/** A micro grade (one Q block) as the reducer parsed it. */
export interface MicroGradeInput {
  marks: readonly RawMark[];
  /** CONFUSION: the partner the answer drew on, with its quote; null for „-“. */
  confusion: { partner: string; quote: string | null } | null;
  note: string | null;
  answer: string; transcript?: string | null;
  partners: readonly PartnerRef[];
  /** A NOTE reaches him only through `checkModelText` (K-R4); without the check it is dropped. */
  keepNote?: (note: string) => boolean;
  /** [owner, 2026-10-23] The model's VERDICT — the answer's verdict; null or absent: the marks decide (`microVerdict`). */
  verdict?: "correct" | "partial" | "wrong" | null;
  /** [owner, 2026-10-19] A term answer (a reverse cue's key, a list, a calculation's numbers): a one-word quote counts — the key is one
   *  word, and „die Erbanlagen, also …“ lost its credit to the two-word minimum (the Entwicklungspsychologie test: 7 of 16). */
  shortQuotes?: boolean;
  /** [owner, 2026-10-23] A statement's tap (`concept-keyed-grade.ts › StatementMatch.verdict`), read only without a VERDICT. */
  tap?: "correct" | "wrong" | null;
}
export interface MicroOutcome {
  verdict: "correct" | "partial" | "wrong"; marks: ElementMark[];
  confusedWith: string | null; note: string | null; transcriptBased: boolean; warnings: string[];
}

/**
 * A micro grade (book §5.3.7): [owner, 2026-10-23] the verdict is the model's VERDICT („gut genug“: code never overrides it);
 * only without one do the checked marks decide (`microVerdict`, a warning) — a statement's tap first: a wrong tap is wrong, a right
 * one correct unless its reason holds a wrong mark (partial; prompt rule 9 reason). Marks: a present or wrong mark without a verified
 * quote → absent — but a present one still counts present (a list's member hit, the stored marks) when the VERDICT is correct.
 * The CONFUSION partner counts only by a known name and a verified quote; the NOTE only through `keepNote`.
 */
export function decideMicro(elements: readonly ItemElement[], g: MicroGradeInput): MicroOutcome {
  const hay = hayOf(g.answer, g.transcript ?? null, g.shortQuotes ? 1 : undefined);
  const checked = checkMarks(g.marks, elements, hay);
  const rule = microVerdict(checked.marks, elements);
  const said = (id: string) => g.marks.find((m) => m.id === id)?.mark;
  const marks = g.verdict !== "correct" ? rule.marks
    : rule.marks.map((m): ElementMark => (m.mark === "absent" && !m.verified && said(m.id) === "present" ? { ...m, mark: "present" } : m));
  const fallback = g.tap === "wrong" ? "wrong" : g.tap === "correct" ? (rule.anyWrong ? "partial" : "correct") : rule.verdict;
  return {
    verdict: g.verdict ?? fallback, marks, ...microExtras(g, hay), transcriptBased: checked.transcriptBased,
    warnings: [...checked.warnings, ...(g.verdict ? [] : ["verdict_missing"])],
  };
}

/** The micro verdict from checked marks — [owner, 2026-10-23] the fallback when a GRADE block has no VERDICT. An element
 *  list without a core flag (a RETRY's missed elements are all core; a hand-built why_wrong or term check may carry none)
 *  counts every element as core, so such an item can still be answered correctly. */
function microVerdict(marks: readonly ElementMark[], elements: readonly ItemElement[]): Pick<MicroOutcome, "verdict" | "marks"> & { anyWrong: boolean } {
  const markOf = (id: string) => marks.find((m) => m.id === id)?.mark ?? "absent";
  const flagged = elements.filter((e) => e.core);
  const core = flagged.length ? flagged : elements;
  const coreAllPresent = core.length > 0 && core.every((e) => markOf(e.id) === "present");
  const anyWrong = elements.some((e) => markOf(e.id) === "wrong");
  const coreWrong = core.some((e) => markOf(e.id) === "wrong");
  // [owner, 2026-10-20] a partial mark (part of an element's meaning, a required part missing) makes the answer partial, never correct
  const anyPresent = elements.some((e) => markOf(e.id) === "present" || markOf(e.id) === "partial");
  const verdict = coreWrong || !anyPresent ? "wrong" : coreAllPresent && !anyWrong ? "correct" : "partial";
  return { verdict, marks: [...marks], anyWrong };
}

function microExtras(g: MicroGradeInput, hay: Hay): Pick<MicroOutcome, "confusedWith" | "note"> {
  const partner = g.confusion ? resolvePartner(g.confusion.partner, g.partners) : null;
  const confusedWith = partner && g.confusion && locateAnswerQuote(hay, g.confusion.quote) ? partner : null;
  const note = g.note && g.note.trim() && g.note.trim() !== "-" && g.keepNote?.(g.note.trim()) ? g.note.trim() : null;
  return { confusedWith, note };
}

// §9 Error route, audit

/**
 * The error route of a graded deep answer (book §5.3.7 rule 9): a pass or a disputed audit →
 * none; RECALL 0 → memory; a verified confusion partner (CONFUSED_WITH, or an assignment naming
 * the partner) → confusion; OP failed in a methods form (design_logic, interpret_finding,
 * critique, the methods lens, integration study_design) → method; OP failed → application; else none.
 */
export function deriveErrorRoute(x: { disputed: boolean; pass: boolean; recall: 0 | 1 | 2; op: "pass" | "fail"; confusedWith: string | null;
  family: ItemFamily; form: DepthForm | IntegrationForm | null }): ErrorRoute | null {
  if (x.disputed || x.pass) return null;
  if (x.recall === 0) return "memory";
  if (x.confusedWith) return "confusion";
  if (x.op === "fail") return x.form !== null && METHOD_FORMS.has(x.form) ? "method" : "application";
  return null;
}

/** A graded deep answer as the audit draw reads it. */
export interface AuditInput {
  attemptId: string; pass: boolean; masteryShown: number;
  /** His tapped level (never shown to a grader; it only picks rule d). */
  confidence: Confidence | null;
  mode: "practice" | "mock"; holdout: boolean; transcriptBased: boolean; borderline: boolean;
  /** The pass would count for a climb (spaced, at the concept's depth, not remedial, climbs open). */
  countsForClimb: boolean;
  /** The item's depth and the concept's target (null for integration items). */
  depth: Depth | null; target: number | null;
  /** Counting passes the concept holds toward its next step (`Concept.depthPasses`): rule (c)
   *  audits only the pass that climbs into or completes depth 4 (P7 review SPEC-07). */
  passesSoFar: number;
}
export type AuditRule = "mock" | "sure_fail" | "fast_path" | "depth_four" | "transcript" | "borderline" | "sample";
/** Audit rule (a): a pass whose shown MASTERY lies in this band is borderline (clamped, so 80–85). */
export const AUDIT_BORDERLINE_MASTERY: readonly [number, number] = [70, 85];

/**
 * Whether a graded deep answer gets a second grading (book §5.3.7, D18), deterministic by
 * `hash(attemptId)` (`concept-memory.ts › stableFraction`): (e) mock and holdout answers 100 %;
 * (d) a fail at „sicher“ 100 %, before any remedy; (b) a fast-path candidate — a counting pass at
 * MASTERY ≥ `depth.fastPassPercent` where the step needs two passes — 100 %; (c) the counting pass
 * that climbs into or completes depth 4 (`passesSoFar` + 1 reaches `passesNeeded`), 100 %; (f) a
 * transcript-based pass `audit.transcriptPassRate`;
 * (a) a borderline pass (MASTERY 70–85, or exactly its core elements) `baseRate + borderlineExtra`;
 * (g) the rest `baseRate`. Ungraded and void attempts are never audited (the caller skips them).
 */
export function needsAudit(a: AuditInput, p: Pick<ConceptPolicy, "audit" | "depth"> = CONCEPT_POLICY): { audit: boolean; rule: AuditRule; rate: number } {
  const climb = a.pass && a.countsForClimb && a.depth !== null && a.target !== null;
  const at = climb && a.depth !== null && a.target !== null ? (a.depth < a.target ? a.depth + 1 : a.depth) : 0;
  const pick = (rule: AuditRule, rate: number) => ({ audit: rate >= 1 || stableFraction(a.attemptId, 0, "audit") < rate, rule, rate: Math.min(1, rate) });
  if (a.mode === "mock" || a.holdout) return pick("mock", 1);
  if (!a.pass && a.confidence === "sure") return pick("sure_fail", 1);
  if (climb && a.masteryShown >= p.depth.fastPassPercent && passesNeeded(a.depth as Depth, a.target as number, p.depth) === 2) return pick("fast_path", 1);
  if (climb && at >= 4 && a.passesSoFar + 1 >= passesNeeded(a.depth as Depth, a.target as number, p.depth)) return pick("depth_four", 1);
  if (a.pass && a.transcriptBased) return pick("transcript", p.audit.transcriptPassRate);
  const [lo, hi] = AUDIT_BORDERLINE_MASTERY;
  if (a.pass && ((a.masteryShown >= lo && a.masteryShown <= hi) || a.borderline)) return pick("borderline", p.audit.baseRate + p.audit.borderlineExtra);
  return pick("sample", p.audit.baseRate);
}

/**
 * The audit's end (D18, K-D7): the same verdict → confirmed (a pass ≥ `fastPassPercent` then
 * counts as both passes); a different one → disputed: the attempt is void for memory and depth
 * (`reviseAttemptSignal` with void — no lapse on a coin flip between two same-model grades), the
 * card reads „Zweitbewertung weicht ab — zählt nicht“ with Einspruch; no third tiebreak. No audit
 * grade (failed, or absent after 24 h) → none: a plain single pass. A sure fail's confident error
 * is confirmed or refuted with it.
 */
export function resolveAudit(primary: { pass: boolean; masteryShown: number }, audit: { pass: boolean } | null, opts: { confidentError?: boolean } = {},
  p: Pick<ConceptPolicy["depth"], "fastPassPercent"> = CONCEPT_POLICY.depth):
  { audit: "confirmed" | "disputed" | "none"; void: boolean; fastPass: boolean; confidentError: "confirmed" | "refuted" | null } {
  if (!audit) return { audit: "none", void: false, fastPass: false, confidentError: null };
  const same = audit.pass === primary.pass;
  return {
    audit: same ? "confirmed" : "disputed", void: !same, fastPass: same && primary.pass && primary.masteryShown >= p.fastPassPercent,
    confidentError: opts.confidentError ? (same ? "confirmed" : "refuted") : null,
  };
}

// §10 Appeals

/**
 * May he appeal (book §5.3.7): a graded LLM grade of an answer in `APPEAL_FAMILIES` — [owner,
 * 2026-10-23] every typed answer the AI grades —, none filed yet for it, within 14 days of the grade. A
 * code-graded answer (a tap) is disputed through „Ich meinte das“ or „Folie sagt etwas anderes“, an
 * ungraded attempt through „erneut bewerten“ — never an appeal.
 */
export function appealAllowed(a: { family: ItemFamily; gradedBy: "code" | "micro" | "deep" | "override"; status: "pending" | "graded" | "ungraded" | "void";
  appeal: string; gradedDay: number | null; today: number }): boolean {
  if (a.status !== "graded" || (a.gradedBy !== "micro" && a.gradedBy !== "deep") || a.appeal !== "none") return false;
  if (!APPEAL_FAMILIES.has(a.family) || a.gradedDay === null) return false;
  return a.today - a.gradedDay <= APPEAL_WINDOW_DAYS;
}

/** The appeal grader's reply as the reducer parsed it (`===APPEAL_START===`). */
export interface AppealReply {
  verdict: "raise" | "keep" | "lower";
  /** Every element re-marked with quotes by the deep-grade rules. */
  marks: readonly RawMark[];
  /** PAGE_SUPPORT: a page quote showing his claim is on the page, and his claim quoted from his
   *  answer (without that quote it counts for nothing). */
  pageSupport: { pageQuote: string; page: number | null; answerQuote: string | null } | null;
  cardWrong: boolean; patches: readonly string[]; note: string;
}
/** The stored grade the appeal is against. */
export interface StoredGrade {
  kind: "deep" | "micro"; marks: readonly ElementMark[];
  /** Deep: the grader's own OP (`DeepGradeOutcome.modelOp`, before code forced it), the OP that
   *  stood, the model's MASTERY, and the verified core gap, contradictions, partner and route. */
  modelOp: "pass" | "fail" | null; op: "pass" | "fail" | null; mastery: number | null; masteryShown: number | null; recall: 0 | 1 | 2 | null;
  pass: boolean | null; coreGap: { quote: string } | null; contradictions: readonly VerifiedContradiction[];
  confusedWith: string | null; errorRoute: ErrorRoute | null;
  /** Micro: the stored verdict. */
  outcome: "correct" | "partial" | "wrong" | null;
}
export interface AppealDecision {
  state: "raised" | "kept" | "lowered";
  marks: ElementMark[];
  /** Deep: the new grounds and route (the stored ones when kept). */
  pass: boolean | null; recall: 0 | 1 | 2 | null; op: "pass" | "fail" | null;
  before: number | null; after: number | null;
  /** Micro: the new verdict. */
  outcome: "correct" | "partial" | "wrong" | null;
  errorRoute: ErrorRoute | null;
  /** A verified PAGE_SUPPORT, shown with the result („Folie S. 7: …“). */
  pageSupport: { page: number; quote: string } | null;
  /** CARD_WRONG with PATCH lines: a pro recheck of the patched facts (reason „appeal“ when it verifies). */
  recheck: string[] | null;
  note: string;
}

/**
 * Merge the appeal's re-marks into the stored ones: an improvement counts only with a quote code
 * finds in his answer; a downgrade only to partial or wrong with such a quote (never to absent
 * for want of a quote); anything else keeps the stored mark.
 */
function mergeMarks(stored: readonly ElementMark[], appeal: readonly ElementMark[], elements: readonly ItemElement[]): ElementMark[] {
  return elements.map((e) => {
    const s = stored.find((m) => m.id === e.id) ?? { id: e.id, mark: "absent" as const, quote: null, verified: false };
    const a = appeal.find((m) => m.id === e.id);
    if (!a || !a.verified || a.mark === s.mark) return s;
    return MARK_RANK[a.mark] > MARK_RANK[s.mark] || a.mark === "partial" || a.mark === "wrong" ? a : s;
  });
}

/**
 * Whether an appeal changes the grade (book §5.3.7, §7.18): [owner, 2026-10-23] the appeal's VERDICT decides, no code gate —
 * raise → correct (a quick answer) or pass (deep: RECALL at least 1, OP pass), lower → wrong or fail, keep (or a raise of a
 * correct, a lower of a wrong answer) → unchanged. The re-marks are merged by `mergeMarks` and stored; a PAGE_SUPPORT counts
 * only with his claim quoted from his answer AND the page quote on a page (shown with the result). MASTERY moves across the
 * pass line (fail → 80, pass → 79). CARD_WRONG with PATCH lines asks for a recheck. An ungraded attempt has no appeal
 * (`appealAllowed`).
 */
export function acceptAppeal(reply: AppealReply, stored: StoredGrade, ctx: {
  elements: readonly ItemElement[]; answer: string; transcript: string | null; pages: readonly QuotePage[]; mode: GradeMode;
  ruleOut: string | null; assign: AssignTerms | null; family: ItemFamily; form: DepthForm | IntegrationForm | null;
}): AppealDecision {
  const hay = hayOf(ctx.answer, ctx.transcript, SHORT_QUOTES.has(ctx.family) ? 1 : undefined);
  const checked = checkMarks(reply.marks, ctx.elements, hay);
  const marks = mergeMarks(stored.marks, checked.marks, ctx.elements);
  const claim = reply.pageSupport ? locateAnswerQuote(hay, reply.pageSupport.answerQuote) : null;
  const onPage = claim && reply.pageSupport ? verifyPageQuote(ctx.pages, reply.pageSupport.pageQuote, reply.pageSupport.page) : null;
  const pageSupport = onPage && reply.pageSupport ? { page: onPage.page, quote: reply.pageSupport.pageQuote } : null;
  const recheck = reply.cardWrong && reply.patches.length ? [...reply.patches] : null;
  const kept = (m: ElementMark[] = [...stored.marks]): AppealDecision => ({
    state: "kept", marks: m, pass: stored.pass, recall: stored.recall, op: stored.op, before: stored.masteryShown, after: stored.masteryShown,
    outcome: stored.outcome, errorRoute: stored.errorRoute, pageSupport, recheck, note: reply.note,
  });

  if (stored.kind === "micro") {
    const was = stored.outcome ?? "wrong";
    // as in `decideMicro`: a present re-mark whose quote code did not find stays present on the raised (correct) grade — a list's hit
    const said = (id: string) => reply.marks.find((m) => m.id === id)?.mark;
    const lifted = marks.map((m, i): ElementMark => (m.mark !== "present" && said(m.id) === "present" ? { ...checked.marks[i], mark: "present" } : m));
    if (reply.verdict === "raise" && was !== "correct") return { ...kept(lifted), state: "raised", outcome: "correct" };
    if (reply.verdict === "lower" && was !== "wrong") return { ...kept(marks), state: "lowered", outcome: "wrong" };
    return kept();
  }

  if (stored.pass === null || stored.recall === null) return kept();
  const assignEl = ctx.elements.find((e) => e.kind === "assign");
  if (assignEl && ctx.assign) {
    const i = marks.findIndex((m) => m.id === assignEl.id);
    const mark = marks[i];
    const span = mark.verified && mark.quote ? locateAnswerQuote(hay, mark.quote)?.span ?? null : null;
    marks[i] = { ...mark, mark: span ? judgeAssignment(span, ctx.assign).mark : "absent" };
  }
  const raise = reply.verdict === "raise" && !stored.pass, lower = reply.verdict === "lower" && stored.pass;
  if (!raise && !lower) return kept();
  const pass = raise, codeRecall = recallOf(marks, ctx.elements);
  const recall: 0 | 1 | 2 = pass ? (Math.max(codeRecall, 1) as 1 | 2) : codeRecall;
  const op = pass ? "pass" : opOf(stored.modelOp ?? stored.op ?? "fail", marks, ctx.elements, ctx.ruleOut, []);
  const before = stored.masteryShown;
  return {
    ...kept(marks), state: raise ? "raised" : "lowered", pass, recall, op, after: before === null ? null : clampMastery(before, pass),
    errorRoute: deriveErrorRoute({ disputed: false, pass, recall, op, confusedWith: stored.confusedWith, family: ctx.family, form: ctx.form }),
  };
}
