/**
 * The authoring checks per draft of the Konzept-Lernen team engine (docs/concepts-items.md, book
 * §5.3.3): which of checks 1–14 each model-written draft runs before the blind item check sees it —
 * a quick cue (`checkCueDraft`), a deep item or chain (`checkDeepDraft`), a single choice
 * (`checkClosedDraft`) and a statement (`checkStatementDraft`). The checks themselves live in
 * `concept-item-checks.ts` (1–8, 10, 13, 14; check 1's leaks in `concept-item-cues.ts`),
 * `concept-item-terms.ts` (P8b's key terms), `concept-item-elements.ts` (element sense, the core count and, P9g, the
 * core a cue asks) and `concept-mutations.ts` (9, 11, 12).
 *
 * An issue rejects the draft (one re-author, then the form is unsuitable, K-R8). Pure; raw strings in.
 * [P9h6] `uniqueIssues` and check 1's `CORE_ECHO`, read here only, moved from `concept-item-checks.ts` along the size cap.
 */
// SECTIONS (grep "^// §"):
//   §1 quick cues · §2 deep items and chains · §3 single choice and statements
import type { CardKind } from "@/lib/concepts/concept-facts";
import type { Depth, DepthForm } from "@/lib/concepts/concept-item-contract";
import type { ItemElement, ItemSecret, MutationCandidate } from "@/lib/concepts/concept-item-types";
import {
  CHAIN_STEPS, WORD_CAPS, checkChainText, checkDeepText, copiedRun, cueContradictions, deepDuplicateThreshold, elementIssues,
  itemIssue, keyTextOf, lengthIssue, namesByDepth, operationAndForm, pageIssues, setCueIssues, slotText, sourcePointer,
  type CheckFact, type ItemIssue, type SetCueSpec,
} from "@/lib/concepts/concept-item-checks";
import { answerLeaks, valueLeaks } from "@/lib/concepts/concept-item-cues";
import { keyTermIssues, type KeyTermContext } from "@/lib/concepts/concept-item-terms";
import { elementSenseIssues, unaskedCoreIssues } from "@/lib/concepts/concept-item-elements";
import { closedIssues, statementIssues, type ClosedDraft } from "@/lib/concepts/concept-mutations";
import { dropNotOnly, isEntryWord, normalizeDe, tokensOf, trigramSimilarity } from "@/lib/concepts/concept-normalize";
import { NEGATION } from "@/lib/concepts/concept-lexicon";
import { numberedFrame, shortNamesOf, type FrameLabel } from "@/lib/concepts/concept-numbered-frame";
import { INSTEAD, NAME_PAIRS, NAME_WORD_RE } from "@/lib/concepts/concept-set-cue-words";

// §1 quick cues

/** The issues without repeats (a draft's checks overlap). */
export function uniqueIssues(list: readonly ItemIssue[]): ItemIssue[] {
  const seen = new Set<string>();
  return list.filter((i) => !seen.has(`${i.code}|${i.detail}`) && !!seen.add(`${i.code}|${i.detail}`));
}

export type CueForm = "reverse" | "forward" | "study_brief" | "core" | "set";
/** A quick cue, its target fact(s), the key's forms (reverse), what it may name (forward, brief,
 *  core), the set, the facts' raw pages and the upload's name lexicon (normalised surnames). P8b:
 *  a reverse cue's KEY_ALT (`keyAlt`, the request-language term) and what its key may name
 *  (`keyTerms`: unit, concept and list names, fact subjects, the module lexicon, the material's
 *  language; the target facts' subjects and `names` always count); a forward cue's elements as code
 *  built them (`elements`). */
export interface CueDraftCheck {
  form: CueForm; text: string; facts: readonly CheckFact[];
  keyForms?: readonly string[]; named?: readonly string[]; set?: SetCueSpec;
  pages: readonly string[]; names: ReadonlySet<string>;
  keyAlt?: string | null; keyTerms?: Omit<KeyTermContext, "surnames">; elements?: readonly ItemElement[];
}

/** Checks 1, 5, 6, 7, 8, 10 and 13 on a quick cue; P8b: a reverse cue's key is a term (read with its
 *  fact: a number fact's VALUE, a VALUE its RELATION names; KEY_ALT leaks like the key), a forward
 *  cue's elements mean something; [P9g Must 5] a forward cue on an acronym's expansion asks its core
 *  (`concept-item-elements.ts › unaskedCoreIssues`); [P9h3, R2] a list named by its VALUEs asks no numbers (`numberedCueIssues`).
 *  [P9h5, X9] Check 8 lets a forward, reverse, set or core cue copy its facts' own SUBJECTs (`concept-item-checks.ts › copiedRun`'s
 *  `own`: run 11's R22/R23); a study brief keeps the plain check. [P9h6, run-13 S4] Check 13 reads a reverse cue without its key and
 *  every form with its pages' abbreviations spelled out (`concept-item-checks.ts › cueContradictions`: run 13's R3, 1gtwdmcu). */
export function checkCueDraft(d: CueDraftCheck): ItemIssue[] {
  const reverse = d.form === "reverse";
  const alt = slotText(d.keyAlt);
  const leaks = reverse ? answerLeaks(d.text, [...(d.keyForms ?? d.facts.map(keyTextOf)), ...(alt ? [alt] : [])])
    : d.form === "set" ? [] : valueLeaks(d.text, d.facts, d.named ?? []);
  const keyTerms: KeyTermContext = { ...d.keyTerms, names: [...(d.keyTerms?.names ?? []), ...d.facts.map((f) => f.subject)], surnames: d.names };
  return uniqueIssues([
    ...leaks.map((l) => itemIssue("answer_in_cue", l)),
    ...(reverse ? d.facts.flatMap((f) => keyTermIssues(keyTextOf(f), alt, keyTerms, { ...f, pages: d.pages })) : []),
    ...(reverse || d.form === "set" || !d.elements ? [] : elementSenseIssues(d.elements)),
    ...(d.form === "forward" && d.elements ? unaskedCoreIssues(d.text, d.facts, d.elements) : []),
    ...(d.form !== "set" ? [] : d.set ? [...setCueIssues(d.text, d.set), ...numberedCueIssues(d.text, d.set)] : [itemIssue("set_count", "no set")]),
    ...pageIssues(d.text, { pages: d.set ? [...d.pages, String(d.set.count)] : d.pages, names: d.names }),
    ...sourcePointer(d.text),
    ...lengthIssue(d.text, WORD_CAPS[d.form], d.form),
    ...copiedRun(d.text, d.facts.map((f) => f.anchor), undefined, d.form === "study_brief" ? [] : d.facts.map((f) => f.subject)),
    ...(d.form === "set" ? [] : cueContradictions(d.text, d.facts, { reverse, pages: d.pages })),
  ]);
}

/** [P9h3, R2] Roman numerals I–XII as a normalised text writes a list's numbers („typ iv“). */
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
const numeralOf = (w: string): number | null => { const r = ROMAN.indexOf(w); return r >= 0 ? r + 1 : /^(?:[1-9]|1[0-2])$/.test(w) ? Number(w) : null; };
/** [P9h3, R2] A word that names a list's numbering, normalised and without hyphens („Typbezeichnung“, „Typ-Nummer“,
 *  „Nummerierung“, „römisch“, "numbering"); `NUMBERING_PAIRS` its English two-word forms. */
const NUMBERING_RE = /^(?:[a-z]*typ(?:en|e|s)?(?:bezeichnung|nummer)[a-z]*|nummern?|nummerierung[a-z]*|[a-z]*nummeriert[a-z]*|ziffern?|roemisch[a-z]*|numbering|numbered|numerals?|roman)$/;
const NUMBERING_PAIRS: ReadonlySet<string> = new Set(["type designation", "type designations", "type number", "type numbers", "by number", "by numbers"]);
// [P9h3, R2] The names words (`NAME_WORD_RE`, `NAME_PAIRS`) and `INSTEAD` live in `concept-set-cue-words.ts` since P9h4 (check 10 reads them too).
/** [P9h3, R2] Words that join a list's numbers into one run („Typ I bis Typ IV“, „I, II und III“; a dash splits like a space). */
const RUN_JOINERS: ReadonlySet<string> = new Set(["bis", "und", "oder", "sowie", "to", "and", "or", "through"]);

/** [P9h3, R2] A list's numbering as a text names it (`numberingIn`): the word or the numbers (`at`, as written: „Typbezeichnung“,
 *  „Typ I … Typ IV“), whether a numbering word named it (`word`) and whether a names word stands beside it (`names`). */
export interface NumberingHit { at: string; word: boolean; names: boolean }
/** A word as the text writes it, found by its normalised form without hyphens. */
const asWritten = (text: string, word: string): string => text.split(/[^\p{L}\p{N}-]+/u).find((w) => normalizeDe(w).replace(/-/g, "") === word) ?? word;
/**
 * [P9h3, R2] Where a text names a numbered list's numbering instead of its members' names, else null: a numbering word
 * (`NUMBERING_RE`, `NUMBERING_PAIRS`; run 8's L51 „… nach ihrer Typbezeichnung (nicht nach Reaktionsbezeichnung)“), or two or
 * more of the frame's numbers after its head word („Typ I bis Typ IV“, „Allergietypen I–IV“, „Typ-I- und Typ-II-Allergie“:
 * run 8's R4 note „… entweder als Typ I bis Typ IV oder mit ihren Reaktionsbezeichnungen …“) or in one run of Roman numerals
 * („(I bis IV)“) — neither within three words after a negation („nicht nach Typ I–IV“; „nicht nur … sondern auch“ is none).
 * `frames`: the list's numbered frame (`concept-numbered-frame.ts › numberedFrame`); without it only a numbering word counts.
 */
export function numberingIn(text: string, frames: readonly FrameLabel[] | null): NumberingHit | null {
  const t = dropNotOnly(normalizeDe(text));
  const words = tokensOf(t).map((w) => w.replace(/-/g, "")), parts = t.split(/[^a-z0-9]+/).filter(Boolean);
  const free = (ws: readonly string[], i: number) => !ws.slice(Math.max(0, i - 3), i).some((w) => INSTEAD.has(w) || isEntryWord(w, NEGATION));
  const pair = (i: number) => `${words[i]} ${words[i + 1] ?? ""}`;
  const names = words.some((w, i) => i > 0 && ((NAME_WORD_RE.test(w) && !NUMBERING_RE.test(w)) || NAME_PAIRS.has(pair(i))) && free(words, i));
  const word = words.findIndex((w, i) => (NUMBERING_RE.test(w) || NUMBERING_PAIRS.has(pair(i))) && free(words, i));
  if (word >= 0) return { at: NUMBERING_RE.test(words[word]) ? asWritten(text, words[word]) : `${asWritten(text, words[word])} ${asWritten(text, words[word + 1])}`, word: true, names };
  if (!frames?.length) return null;
  const head = normalizeDe(frames[0].head[frames[0].head.length - 1] ?? "").replace(/[^a-z0-9]/g, "");
  const isHead = (w: string) => !!head && new RegExp(`^[a-z]*${head}(?:en|n|e|s|es)?$`).test(w);
  const own = new Set(frames.map((f) => f.number)), seen = new Set<number>();
  // The frame's numbers one run names from `from` on, joined by „bis“, „und“, a dash or the head word; `roman`: Roman ones only.
  const run = (from: number, roman: boolean) => {
    const out = new Set<number>();
    for (let j = from; j < parts.length && j <= from + 8; j++) {
      const n = numeralOf(parts[j]);
      if (n !== null && own.has(n) && (!roman || ROMAN.includes(parts[j]))) out.add(n);
      else if (!RUN_JOINERS.has(parts[j]) && !isHead(parts[j])) break;
    }
    return out;
  };
  parts.forEach((w, i) => {
    if (!free(parts, i)) return;
    if (isHead(w)) run(i + 1, false).forEach((n) => seen.add(n));
    else if (ROMAN.includes(w) && !isHead(parts[i - 1] ?? "")) { const r = run(i, true); if (r.size >= 2) r.forEach((n) => seen.add(n)); }
  });
  if (seen.size < 2) return null;
  const label = (n: number) => shortNamesOf(frames.find((f) => f.number === n) as FrameLabel)[0];
  return { at: `${label(Math.min(...seen))} … ${label(Math.max(...seen))}`, word: false, names };
}

/** [P9h3, R2] Does a list's cue ask the numbering — a numbering word, or the frame's numbers without a names word
 *  („Wie heißen die Allergien vom Typ I bis IV?“ asks the names)? What it names, else null (`numberingIn`). */
export function asksNumbers(text: string, frames: readonly FrameLabel[] | null): string | null {
  const hit = numberingIn(text, frames);
  return hit && (hit.word || !hit.names) ? hit.at : null;
}

/**
 * [P9h3, R2] A list whose members its VALUEs name within a numbered frame (P9h2's `frame`, `concept-item-terms.ts ›
 * memberNamesOf`) is recalled by those names, so its cue never asks the numbers (quick author rule 4: „nur nach den Namen der
 * Glieder, nie nach ihren … Zahlen“): run 8's Kern set „4 Arten von Allergien“ ended with L51 „Nenne die vier Arten von Allergien
 * nach ihrer Typbezeichnung (nicht nach Reaktionsbezeichnung).“, a recall of „Typ I“ … „Typ IV“ the judges rated trivia; under
 * P9h2's names the solver's four labels grade 0 of 4. `set_values` (rule 4), so its one redo asks the names.
 */
function numberedCueIssues(text: string, set: SetCueSpec): ItemIssue[] {
  const framed = set.members.flatMap((m) => (m.frame ? [m.frame] : []));
  const frames = framed.length >= 2 ? numberedFrame(framed) : null;
  const hit = frames ? asksNumbers(text, frames) : null;
  return hit ? [itemIssue("set_values", `„${hit}“ asks the numbers of a numbered list — ask its members' names (MEMBERS)`)] : [];
}

/** [P9h3, R2] What `asksMemberNames` reads of an item: a draft or a stored item (its cue `text` and `secret`), or a row of the item
 *  preview's items.json (`family`, `text` and the members' labels — or labels with their `frame`). */
export interface RecallItem { text: string; family?: string | null; secret?: ItemSecret | null; members?: readonly (string | { label: string; frame?: string })[] }

/**
 * [P9h3, R2 — the contract `scripts/concept-team-accounting.ts › kernBar` counts a numbered-frame Kern set row through] Does a
 * set recall ask its members' names, never only their numbers? False for another family, for a recall whose labels are a
 * numbered frame themselves (run 7's L30 and run 8's L51 recalled „Typ-I-Allergie“ … „Typ-IV-Allergie“ while the slide's names
 * stood behind them) and for a cue that asks the numbering (`asksNumbers` over the members' `frame`s; L51's „… nach ihrer
 * Typbezeichnung …“); true for a recall by the VALUE names whose cue asks no numbers (P9h2's `frame` secret: „Nenne die vier
 * Arten von Allergien mit ihren Reaktionsbezeichnungen.“) and for any other set recall whose cue names no numbering word. A
 * Kern set row is numbered-frame when `memberNamesOf` gives its members a `frame`.
 */
export function asksMemberNames(item: RecallItem): boolean {
  const s = item.secret;
  if ((s?.family ?? item.family) !== "set_recall") return false;
  const members = s?.family === "set_recall" ? s.members : (item.members ?? []).map((m) => (typeof m === "string" ? { label: m } : m));
  if (members.length >= 2 && numberedFrame(members.map((m) => m.label))) return false;
  const framed = members.flatMap((m) => (m.frame ? [m.frame] : []));
  return !asksNumbers(item.text, framed.length >= 2 ? numberedFrame(framed) : null);
}

// §2 deep items and chains

/** Check 1 (deep): a stem restating a core element (word-trigram Jaccard ≥ this) leaks. */
export const CORE_ECHO = 0.5;

/** A deep item (a chain: `steps` with their elements), concept and partner forms, every input
 *  fact by id, the facets `formAllowed` reads, the unit's last texts and the pages. */
export interface DeepDraftCheck {
  depth: Depth; form: DepthForm; operation: string | null; kind: CardKind; facets: ReadonlySet<string>;
  text: string; elements: readonly ItemElement[]; steps?: readonly { text: string; elements: readonly ItemElement[] }[];
  ruleOutId: string | null; concept: { forms: readonly string[] }; partners: readonly { id: string; forms: readonly string[] }[];
  facts: ReadonlyMap<string, CheckFact>; previous: readonly string[]; failedAuthorings?: number;
  legacy?: boolean; route?: boolean; requested?: readonly DepthForm[]; pages: readonly string[]; names: ReadonlySet<string>;
}
/** Forms whose scenario may invent numbers (check 5). */
const SCENARIO_FORMS: ReadonlySet<DepthForm> = new Set<DepthForm>(["vignette", "transfer"]);

/** v2's deep-text rules (a chain's per step) and checks 1–8 and 13 on a deep item or chain. Check
 *  13 runs at every depth (P7 review SPEC-04/05) except on an invented scenario (a vignette or
 *  transfer case states its own directions); a chain's every step against the facts of its own
 *  elements. A chain has 2–4 steps and names its study (its header is the module only, and naming
 *  it gives no step away): check 2 holds only its partners. */
export function checkDeepDraft(d: DeepDraftCheck): ItemIssue[] {
  const steps = d.form === "chain" && d.steps?.length ? d.steps : null;
  const texts = steps ? steps.map((s) => s.text) : [d.text];
  const all = texts.join("\n");
  const elements = steps ? steps.flatMap((s) => s.elements) : d.elements;
  const known = new Set(d.facts.keys());
  const scenario = SCENARIO_FORMS.has(d.form);
  const factsOf = (ids: Iterable<string>) => [...new Set(ids)].map((id) => d.facts.get(id)).filter((f): f is CheckFact => !!f);
  const out: ItemIssue[] = [];
  const threshold = deepDuplicateThreshold(d.failedAuthorings ?? 0);
  const text = steps ? checkChainText(texts, d.previous, threshold) : [checkDeepText(all, d.previous, threshold)].filter((t): t is string => !!t);
  out.push(...text.map((t) => itemIssue("deep_text", t)));
  const stepCount = d.steps?.length ?? 0;
  if (d.form === "chain" && (stepCount < CHAIN_STEPS.min || stepCount > CHAIN_STEPS.max)) out.push(itemIssue("form_kind", `chain steps ${stepCount} ∉ [${CHAIN_STEPS.min}, ${CHAIN_STEPS.max}]`));
  for (const e of elements) if (e.core && e.kind === "fact" && texts.some((x) => trigramSimilarity(x, e.text) >= CORE_ECHO)) out.push(itemIssue("answer_in_cue", `${e.id}: stem restates it`));
  out.push(...namesByDepth(all, d.depth, steps ? { forms: [] } : d.concept, d.partners, d.ruleOutId));
  out.push(...operationAndForm({ depth: d.depth, form: d.form, operation: d.operation }, d.kind, d.facets, { route: d.route, requested: d.requested }));
  if (steps) {
    for (const s of steps) out.push(...elementIssues(s.elements, { known, depth: d.depth, legacy: d.legacy, min: 1, max: 4, requireCore: false }));
    if (!d.legacy && !elements.some((e) => e.core && e.kind === "fact")) out.push(itemIssue("element_core", "no core fact element"));
    steps.forEach((s, i) => out.push(...lengthIssue(s.text, WORD_CAPS.chainStep, `step ${i + 1}`)));
  } else {
    out.push(...elementIssues(elements, { known, depth: d.depth, legacy: d.legacy, assignNeeded: d.form === "vignette", conceptForms: d.concept.forms, ruleOut: !!d.ruleOutId }));
    out.push(...lengthIssue(d.text, d.form === "vignette" ? WORD_CAPS.vignette : WORD_CAPS.deep, d.form));
  }
  const clinical = d.kind === "Clinical" ? { criterionFacts: [...d.facts.values()].filter((f) => f.type === "criterion"), elements } : undefined;
  out.push(...pageIssues(all, { pages: d.pages, names: d.names, scenario, clinical }));
  out.push(...sourcePointer(all));
  out.push(...copiedRun(all, factsOf(elements.flatMap((e) => e.factIds)).map((f) => f.anchor)));
  if (steps) for (const s of steps) out.push(...cueContradictions(s.text, factsOf(s.elements.flatMap((e) => e.factIds))));
  else if (!scenario) out.push(...cueContradictions(all, factsOf(elements.filter((e) => e.core).flatMap((e) => e.factIds))));
  return uniqueIssues(out);
}

// §3 single choice and statements

/** „laut Vorlesung“ / "according to the lecture": the closed author writes it when the fact
 *  carries a SYSTEM or a VARIANT (book §7.10 rule 6), so check 6 lets that phrase alone pass. */
const PER_LECTURE_RE = /\b(?:laut (?:der )?Vorlesung|according to the lecture)\b/gi;
/** Check 6 on closed text: the per-lecture phrase passes when the fact has a system or variant. */
function closedPointer(text: string, fact: CheckFact, variant?: boolean): ItemIssue[] {
  return sourcePointer(fact.system || variant ? text.replace(PER_LECTURE_RE, " ") : text);
}

/** A single-choice draft: checks 1 (the key and its ACCEPT forms stay out of the stem), 5, 6, 8, 11
 *  and 13. `variant`: the fact states a procedure variant (with `fact.system`, „laut Vorlesung“ is
 *  allowed). */
export function checkClosedDraft(d: ClosedDraft & {
  fact: CheckFact; candidates: readonly MutationCandidate[]; pages: readonly string[]; names: ReadonlySet<string>; variant?: boolean; keyForms?: readonly string[];
}): ItemIssue[] {
  const keyValue = keyTextOf(d.fact);
  return uniqueIssues([
    ...answerLeaks(d.stem, [keyValue, ...(d.keyForms ?? [])]).map((l) => itemIssue("answer_in_cue", l)),
    ...pageIssues(d.stem, { pages: d.pages, names: d.names }),
    ...closedPointer([d.stem, d.key, ...d.distractors.map((x) => x.text)].join("\n"), d.fact, d.variant),
    ...copiedRun(d.stem, [d.fact.anchor]),
    ...closedIssues(d, { keyValue, candidates: d.candidates, anchor: d.fact.anchor }),
    ...cueContradictions(d.stem, [d.fact]),
  ]);
}

/** A statement draft: checks 5 (a mutated value may stand off the page), 6 (as a single choice's),
 *  7, 8, 12 and — true statements only — 13. */
export function checkStatementDraft(d: { text: string; fact: CheckFact; basis: "true" | MutationCandidate; pages: readonly string[]; names: ReadonlySet<string>; variant?: boolean }): ItemIssue[] {
  const mutated = d.basis === "true" ? null : d.basis;
  return uniqueIssues([
    ...pageIssues(d.text, { pages: mutated ? [...d.pages, mutated.value] : d.pages, names: d.names }),
    ...closedPointer(d.text, d.fact, d.variant),
    ...lengthIssue(d.text, WORD_CAPS.statement, "statement"),
    ...copiedRun(d.text, [d.fact.anchor]),
    ...statementIssues(d.text, d.fact, d.basis),
    ...(mutated ? [] : cueContradictions(d.text, [d.fact])),
  ]);
}
