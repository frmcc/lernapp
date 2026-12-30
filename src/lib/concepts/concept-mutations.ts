/**
 * The key and its neighbours in the Konzept-Lernen team engine (book §5.3.3–§5.3.4, D62, D65,
 * K-R10): what may count as the key (the ACCEPT screen, check 9), what code offers as wrong — the
 * mutation candidates of a teachable fact, never a model's invention — and the checks that hold a
 * single-choice or statement draft to them (closed hygiene, check 11; the statement link, 12).
 *
 * Every candidate carries its source fact ids and a `why` rendered from facts. Fewer than 2
 * candidates → no single choice for that fact (`singleChoiceAllowed`). `basisAllowed` keeps a
 * concept's statements near half true, half false. The other authoring checks and the types they
 * share are `concept-item-checks.ts`; which checks a single-choice or statement draft runs,
 * `concept-item-drafts.ts`.
 *
 * Pure: the word lists, the normaliser, the matcher; raw strings in, normalised here once.
 */
// SECTIONS (grep "^// §"):
//   §1 ACCEPT screen (9) · §2 candidates · §3 statement basis · §4 closed hygiene (11) · §5 statement link (12)
import type { FactPersons } from "@/lib/concepts/concept-facts";
import type { AcceptForm, LexiconTerm, ModuleLexicon, MutationCandidate, MutationKind } from "@/lib/concepts/concept-item-types";
import { ANTONYMS, CAUSAL, CORRELATIONAL, NEGATION, QUALIFIER } from "@/lib/concepts/concept-lexicon";
import {
  comparisonsOf, compactForm, confusablePair, contrastPairs, directionsOf, dropNotOnly, findEntries, foldTransliteration, hasEntry, hasNegation, hasPhrase,
  isNumberToken, normalizeDe, numbersOf, skeletonOf, skeletonSpans, stripLeading, tokensOf, withParts,
} from "@/lib/concepts/concept-normalize";
import { coverOf, coverTokens, covered, relationProblem } from "@/lib/concepts/concept-cover";
import { gradeTerm, termKeyOf } from "@/lib/concepts/concept-match";
import {
  comparisonContradictions, comparisonMatch, factText, itemIssue as issue, joinSlots, keyTextOf, slotText as slot, type CheckFact, type ItemIssue,
} from "@/lib/concepts/concept-item-checks";

// §1 ACCEPT screen (9)

/** Would a keyed answer count as this lexicon term? */
export type TermAccepts = (answer: string, term: LexiconTerm) => boolean;
/** `concept-match.ts › gradeTerm` against the term as a key: correct, a fuzzy typo included. */
export const gradedAsTerm: TermAccepts = (answer, term) => gradeTerm(answer, termKeyOf(term)).verdict === "correct";
const compactNorm = (s: string) => compactForm(stripLeading(normalizeDe(s)));
/** One of the term's forms exactly (normalised, compact). */
const isTermForm = (answer: string, term: LexiconTerm) => {
  const a = compactNorm(answer);
  return !!a && [term.label, ...term.forms].some((f) => compactNorm(f) === a);
};
export interface AcceptScreen {
  kept: AcceptForm[];
  dropped: { form: string; reason: "other_term" | "contrast" | "confusable"; termId: string | null }[];
  /** Another node of the module has this key: the item is rejected and logged as a homonym. */
  homonym: LexiconTerm | null;
}

/**
 * Check 9: a non-key ACCEPT form (page-origin, ALT, verified equivalent) is dropped when it is
 * another term of the module lexicon (a form of it, or what `accepts` grades as it), forms a
 * `CONFUSABLE_SEED` pair with the key or another term, or differs from the key by a contrast
 * morpheme. `own` = the key's owner ids (its fact, concept, set): their terms are the key's, never
 * "another term". A drop names the other term when there is one. A key another node carries is
 * the homonym.
 */
export function screenAcceptForms(key: { label: string; own: ReadonlySet<string> }, forms: readonly AcceptForm[], lexicon: ModuleLexicon,
  accepts: TermAccepts = gradedAsTerm): AcceptScreen {
  const others = lexicon.terms.filter((t) => !key.own.has(t.ownerId));
  const nk = stripLeading(normalizeDe(key.label));
  const keyWords = withParts(tokensOf(nk));
  const out: AcceptScreen = { kept: [], dropped: [], homonym: others.find((t) => isTermForm(key.label, t)) ?? null };
  for (const form of forms) {
    if (form.origin === "key") { out.kept.push(form); continue; }
    const nf = stripLeading(normalizeDe(form.form));
    const words = withParts(tokensOf(nf));
    const named = others.find((t) => isTermForm(form.form, t));
    const seed = others.find((t) => [t.label, ...t.forms].some((o) => confusablePair(nf, stripLeading(normalizeDe(o)))));
    const drop = (reason: AcceptScreen["dropped"][number]["reason"], termId: string | null) => out.dropped.push({ form: form.form, reason, termId });
    if (named) drop("other_term", named.id);
    else if (seed || confusablePair(nf, nk)) drop("confusable", seed?.id ?? null);
    else if (contrastPairs(words, keyWords).length || contrastPairs(keyWords, words).length) drop("contrast", null);
    else {
      const other = others.find((t) => accepts(form.form, t));
      if (other) drop("other_term", other.id);
      else out.kept.push(form);
    }
  }
  return out;
}

// §2 candidates

/** A fact as the mutations read it. `teachable` false keeps it from being a source. */
export interface MutationFact extends CheckFact {
  conceptId: string; setId?: string | null; pos?: number | null; persons?: FactPersons | null; teachable?: boolean;
}
export interface MutationContext {
  /** Teachable facts of the concept, its partners (CONFUSED_WITH, RIVAL_OF) and sibling units. */
  siblings: readonly MutationFact[];
  /** The fact's set with its members (set_neighbour moves along an ordered one). */
  set?: { ordered: boolean; members: readonly MutationFact[] } | null;
  /** Attribution facts of the module (author_swap). */
  authors?: readonly MutationFact[];
  /** The raw text of the lecture's pages (number_other). */
  pages?: readonly string[];
  /** The key's ACCEPT forms; the lexicon's synonyms of the key are never a wrong value either. */
  keyForms?: readonly string[]; lexicon?: ModuleLexicon;
  /** The study's design facts: a causal upgrade needs a correlational one. */
  designFacts?: readonly CheckFact[];
}
/** Mutations for statements only; the rest also make single-choice distractors. */
const STATEMENT_ONLY: ReadonlySet<MutationKind> = new Set<MutationKind>(["qualifier_drop", "causal_upgrade"]);
/** Candidates a single choice uses (3 distractors → 4 options) and a statement input offers. */
export const CANDIDATES_MAX = { sc: 3, statement: 4 } as const;
const YEAR_MIN = 1600;
const YEAR_MAX = 2099;
const SHIFTS = [0.75, 1.25];
const CORRELATIONAL_DESIGN = /korrelativ|querschnitt|beobachtung|observational|cross-sectional/;

/** A single choice needs ≥ 2 code candidates (K-R10). */
export const singleChoiceAllowed = (candidates: readonly MutationCandidate[]): boolean => candidates.length >= 2;

/** The key's number as printed („.91“, „0,05“, „30“), its value and what kind of number it is. */
interface KeyNumber { printed: string; value: number; decimals: number; comma: boolean; bare: boolean; unit: string | null; kind: "unit" | "coefficient" | "year" | null }
function keyNumber(raw: string): KeyNumber | null {
  const norm = normalizeDe(raw);
  const tokens = tokensOf(norm);
  const at = tokens.findIndex((t) => isNumberToken(t) && !/\d-\d/.test(t));
  if (at < 0) return null;
  const value = Number(tokens[at]);
  const printed = [...raw.matchAll(PRINTED_NUMBER_RE)].map((m) => m[0]).find((p) => numbersOf(normalizeDe(p))[0] === String(value));
  if (!printed || !Number.isFinite(value)) return null;
  const next = tokens[at + 1] ?? "";
  const unit = next === "%" || /^[a-z]{1,15}$/.test(next) ? next : null;
  const decimals = (tokens[at].split(".")[1] ?? "").length;
  const kind = unit ? "unit" : decimals > 0 && Math.abs(value) <= 1 ? "coefficient" : Number.isInteger(value) && value >= YEAR_MIN && value <= YEAR_MAX ? "year" : null;
  return { printed, value, decimals, comma: printed.includes(","), bare: /^[-−]?[.,]/.test(printed), unit, kind };
}
/** A number in the key's printed style (separator, leading zero) at `decimals`. */
function styled(value: number, k: KeyNumber, decimals: number): string {
  let s = value.toFixed(decimals);
  if (k.bare) s = s.replace(/^(-?)0\./, "$1.");
  return k.comma ? s.replace(".", ",") : s;
}
/** Another number of the same kind on the lecture's pages: same unit word (or inflection), a
 *  coefficient for a coefficient, a year for a year. */
function sameKindNumbers(k: KeyNumber, pages: readonly string[]): { value: number; decimals: number }[] {
  const out: { value: number; decimals: number }[] = [];
  for (const page of pages) {
    const tokens = tokensOf(normalizeDe(page));
    tokens.forEach((t, i) => {
      if (!isNumberToken(t) || /\d-\d/.test(t)) return;
      const value = Number(t);
      const decimals = (t.split(".")[1] ?? "").length;
      const next = tokens[i + 1] ?? "";
      const fits = k.kind === "unit" ? next === k.unit || (k.unit!.length >= 5 && next.startsWith(k.unit!.slice(0, 5)))
        : k.kind === "coefficient" ? decimals > 0 && Math.abs(value) <= 1
        : k.kind === "year" ? Number.isInteger(value) && value >= YEAR_MIN && value <= YEAR_MAX : false;
      if (fits && value !== k.value && !out.some((o) => o.value === value)) out.push({ value, decimals });
    });
  }
  return out;
}
/** ×0.75 and ×1.25 at the key's precision, while the number stays plausible (a coefficient in
 *  [−1, 1], a percentage ≤ 100; never a year). */
function shifted(k: KeyNumber): number[] {
  if (k.kind === "year") return [];
  const round = (v: number) => Number(v.toFixed(k.decimals));
  return SHIFTS.map((m) => round(k.value * m))
    .filter((v) => v !== k.value && (k.kind !== "coefficient" || Math.abs(v) <= 1) && (k.unit !== "%" || v <= 100));
}
/** The fact's direction word from `ANTONYMS` (RELATION first, then VALUE) and its partner. */
function directionWord(f: CheckFact): { word: string; partner: string } | null {
  for (const text of [slot(f.relation), slot(f.value)]) {
    const n = normalizeDe(text);
    const hits = ANTONYMS.flatMap(([a, b]) => [{ word: a, partner: b }, { word: b, partner: a }]).filter((h) => hasPhrase(n, normalizeDe(h.word)));
    const best = hits.sort((x, y) => y.word.length - x.word.length)[0];
    if (best && !hasPhrase(n, normalizeDe(best.partner))) return best;
  }
  return null;
}
/** The raw text with the words dropped whose normalised form is one of `drop`. */
function withoutWords(raw: string, drop: ReadonlySet<string>): string {
  return raw.split(/\s+/).filter((w) => !drop.has(normalizeDe(w).replace(/[^a-z0-9]/g, ""))).join(" ").trim();
}
/** Words of a printed author string that are no surname („et al.“, „u. a.“, „und“). */
const NAME_FILLERS = new Set(["et", "al", "ua", "und", "and"]);
/** The surname keys of a printed author string (years, initials and fillers out, names folded). */
const surnames = (s: string) => withParts(tokensOf(normalizeDe(s))).filter((t) => t.length >= 2 && !isNumberToken(t) && !NAME_FILLERS.has(t)).map(foldTransliteration);
/** A printed number („.91“, „−0,5“, „10.000“). */
const PRINTED_NUMBER_RE = /[-−]?(?:\d+(?:[.,]\d+)*|[.,]\d+)/g;

/**
 * The code candidates for a teachable fact (book §5.3.4), in this order, each once by value:
 * `set_neighbour` (the adjacent members of an ordered set, never ±1 of a value), `sibling_value`
 * (the key side of a sibling's or partner's teachable fact of the same type and key slot; never
 * for attribution or number keys), `author_swap` (an author of another module fact, never a
 * co-author or a name in the same anchor), `number_other` (another number of the key's kind on
 * the lecture pages), `number_shift` (×0.75 / ×1.25 at the key's precision, only without
 * `number_other`), `direction_flip` (an `ANTONYMS` word of RELATION or VALUE, not when the
 * qualifier states a direction) and — statements only — `qualifier_drop` and `causal_upgrade`
 * (a correlation claimed as a cause, only when the study's design is correlational). A value that
 * is the key, one of its forms or a lexicon synonym of it is never a candidate. A single-choice
 * option replaces the key side, so there an author swap needs the author as the key and a
 * direction flip the direction word inside the key.
 */
export function candidatesFor(fact: MutationFact, ctx: MutationContext, format: "sc" | "statement" = "sc"): MutationCandidate[] {
  const key = keyTextOf(fact);
  const keyTerms = (ctx.lexicon?.terms ?? []).filter((t) => isTermForm(key, t));
  const keyLike = (v: string) => [key, ...(ctx.keyForms ?? [])].some((k) => compactNorm(k) === compactNorm(v)) || keyTerms.some((t) => isTermForm(v, t));
  const out: MutationCandidate[] = [];
  const add = (kind: MutationKind, value: string, factIds: string[], why: string) => {
    const v = value.trim();
    if (!v || keyLike(v) || out.some((c) => compactNorm(c.value) === compactNorm(v))) return;
    if (format === "sc" && STATEMENT_ONLY.has(kind)) return;
    out.push({ id: `${fact.id}:${kind}:${out.filter((c) => c.kind === kind).length}`, kind, value: v, factIds: [...new Set([...factIds, fact.id])], why });
  };
  const truth = factText(fact);
  // A number key (a value that is a number with at most a unit) takes number mutations only.
  // A key printed without decimals takes the decimal comma when its anchor or pages use one.
  const printedKey = keyNumber(key);
  const commaPages = /\d,\d/.test([fact.anchor, ...(ctx.pages ?? [])].join(" "));
  const k = printedKey && printedKey.decimals === 0 && !printedKey.comma && commaPages ? { ...printedKey, comma: true } : printedKey;
  const numeric = !!k?.kind && (fact.type === "number" || !/\p{L}{4}/u.test(key.replace(PRINTED_NUMBER_RE, "")));
  if (ctx.set?.ordered && fact.pos != null) {
    for (const m of ctx.set.members) if (m.id !== fact.id && m.pos != null && Math.abs(m.pos - fact.pos) === 1) add("set_neighbour", keyTextOf(m), [m.id], factText(m));
  }
  if (fact.type !== "attribution" && !numeric) {
    for (const s of ctx.siblings) {
      if (s.id === fact.id || s.teachable === false || s.type !== fact.type || s.keySlot !== fact.keySlot) continue;
      add("sibling_value", keyTextOf(s), [s.id], factText(s));
    }
  }
  if (fact.type === "attribution" && (format === "statement" || fact.keySlot === "subject")) {
    const taken = new Set([...(fact.persons?.required ?? []), ...(fact.persons?.optional ?? []), fact.anchor, fact.subject].flatMap(surnames));
    for (const a of ctx.authors ?? []) {
      if (a.id === fact.id || a.teachable === false || surnames(a.subject).some((s) => taken.has(s))) continue;
      add("author_swap", slot(a.subject), [a.id], factText(a));
    }
  }
  if (numeric && k) {
    const others = sameKindNumbers(k, ctx.pages ?? []);
    for (const o of others) add("number_other", key.replace(k.printed, styled(o.value, k, o.decimals)), [], truth);
    if (!out.some((c) => c.kind === "number_other")) for (const v of shifted(k)) add("number_shift", key.replace(k.printed, styled(v, k, k.decimals)), [], truth);
  }
  const dir = directionWord(fact);
  const onKeySide = (w: string) => format === "statement" || hasPhrase(normalizeDe(key), normalizeDe(w));
  if (dir && !directionsOf(normalizeDe(slot(fact.qualifier))).size && onKeySide(dir.word)) add("direction_flip", dir.partner, [], truth);
  const qualifier = qualifierOf(fact);
  if (qualifier) {
    const drop = new Set(tokensOf(normalizeDe(qualifier)));
    add("qualifier_drop", slot(fact.qualifier) ? factText({ ...fact, qualifier: "" }) : factText({ ...fact, relation: withoutWords(fact.relation, drop), value: withoutWords(fact.value, drop) }), [], truth);
  }
  const rel = joinSlots(fact.relation, fact.value);
  const hit = findEntries(rel, CORRELATIONAL)[0];
  if (hit && !hasEntry(rel, CAUSAL) && (ctx.designFacts ?? []).some((d) => { const t = normalizeDe(factText(d)); return hasEntry(t, CORRELATIONAL) || CORRELATIONAL_DESIGN.test(t); })) {
    add("causal_upgrade", /^(correl|assoc|relation|covar)/.test(hit.text) ? "leads to" : "führt zu", [], truth);
  }
  return out.slice(0, CANDIDATES_MAX[format]);
}

// §3 statement basis

/** BASIS_ALLOWED of a statement target (book §5.3.4): true and false near half each per concept —
 *  after two true statements in a row only candidates, after two false ones only true; no
 *  candidate → only true. `recent` = the concept's latest statement verdicts, oldest first. */
export function basisAllowed(recent: readonly ("true" | "false")[], candidates: readonly MutationCandidate[]): { true: boolean; candidateIds: string[] } {
  const ids = candidates.map((c) => c.id);
  const last = recent.slice(-2);
  if (!ids.length) return { true: true, candidateIds: [] };
  if (last.length === 2 && last.every((v) => v === "true")) return { true: false, candidateIds: ids };
  if (last.length === 2 && last.every((v) => v === "false")) return { true: true, candidateIds: [] };
  return { true: true, candidateIds: ids };
}

// §4 closed hygiene (11)

const ALL_NONE_RE = /\b(?:alle|keine)(?: der)? (?:genannten|obigen|oben genannten)\b|\b(?:all|none) of the above\b/;
/** Absolutes a statement or option may use only when the anchor has them. */
const ABSOLUTES_RE = /(?<![a-z0-9])(immer|stets|nie|niemals|ausnahmslos|always|never)(?![a-z0-9])/;
const OPTION_SPREAD = [0.6, 1.6] as const;

/** The comparisons of `value` (normalised) that `text` (normalised) does not state with the same
 *  operator („p < .05“ is not held by „p > .05“ nor by „p = .05“, P7 review C02). */
function comparisonsMissing(t: string, v: string): string[] {
  const inText = comparisonsOf(t);
  return comparisonsOf(v).filter((c) => !inText.some((d) => comparisonMatch(c, d) === "same")).map((c) => [c.left, c.op, c.right].filter(Boolean).join(" "));
}

/** Does the text carry this value: its comparisons with their operators, and then as a phrase, or
 *  every content word covered and every number there? */
export function carriesValue(text: string, value: string): boolean {
  const t = normalizeDe(text);
  const v = normalizeDe(slot(value));
  if (!v) return true;
  if (comparisonsMissing(t, v).length) return false;
  if (hasPhrase(t, v)) return true;
  const nums = new Set(numbersOf(t));
  if (!numbersOf(v).every((n) => nums.has(n))) return false;
  const cover = coverOf(t);
  const words = coverTokens(v);
  return words.length > 0 ? words.every((w) => covered(w, cover)) : numbersOf(v).length > 0;
}
function absoluteIssues(texts: readonly string[], anchor: string): ItemIssue[] {
  if (ABSOLUTES_RE.test(normalizeDe(anchor))) return [];
  const hit = texts.map((x) => ABSOLUTES_RE.exec(normalizeDe(x))?.[1]).find(Boolean);
  return hit ? [issue("absolute", hit)] : [];
}
const negations = (text: string) => findEntries(dropNotOnly(normalizeDe(text)), NEGATION).length;

/** Does a distractor name the key: as a phrase or on word edges, with the key's comparisons — never
 *  as a compound part („Partialkorrelation“ is no „Korrelation“, P7 review C11). */
function namesKey(text: string, value: string): boolean {
  const t = normalizeDe(text);
  const v = stripLeading(normalizeDe(slot(value)));
  const skel = skeletonOf(v);
  return !!v && (hasPhrase(t, v) || (skel.length >= 3 && skeletonSpans(t, skel).length > 0)) && !comparisonsMissing(t, v).length;
}

export interface ClosedDraft { stem: string; key: string; distractors: readonly { candidateId: string; text: string }[] }

/** Check 11: 3 or 4 options, never from fewer than 2 candidates (K-R10); each distractor from an
 *  input candidate, carrying its value and not naming the key (`namesKey`); the key option
 *  carrying the key with its comparisons (`carriesValue`); no
 *  „alle/keine der genannten“, no double negation, no two options alike; lengths within ×0.6–1.6
 *  of the median; absolutes only when the anchor has them. */
export function closedIssues(d: ClosedDraft, ctx: { keyValue: string; candidates: readonly MutationCandidate[]; anchor: string }): ItemIssue[] {
  const out: ItemIssue[] = [];
  const byId = new Map(ctx.candidates.map((c) => [c.id, c]));
  const options = [d.key, ...d.distractors.map((x) => x.text)];
  if (!singleChoiceAllowed(ctx.candidates)) out.push(issue("closed_count", `${ctx.candidates.length} candidates`));
  if (options.length < 3 || options.length > 4) out.push(issue("closed_count", `${options.length} options`));
  if (!carriesValue(d.key, ctx.keyValue)) out.push(issue("closed_key", "key option lacks the key"));
  for (const x of d.distractors) {
    const c = byId.get(x.candidateId);
    if (!c) { out.push(issue("closed_source", x.candidateId || "-")); continue; }
    if (!carriesValue(x.text, c.value)) out.push(issue("closed_option", `${x.candidateId}: lacks its value`));
    if (namesKey(x.text, ctx.keyValue)) out.push(issue("closed_option", `${x.candidateId}: carries the key`));
  }
  const seen = new Set<string>();
  for (const o of options) { if (seen.has(compactNorm(o))) out.push(issue("closed_option", `duplicate „${o}“`)); seen.add(compactNorm(o)); }
  if ([d.stem, ...options].some((x) => ALL_NONE_RE.test(normalizeDe(x)))) out.push(issue("closed_all_none", "all/none of the above"));
  const stemNeg = negations(d.stem);
  if (stemNeg >= 2 || options.some((o) => stemNeg + negations(o) >= 2)) out.push(issue("closed_negation", "double negation"));
  const lengths = options.map((o) => o.trim().length).sort((a, b) => a - b);
  const mid = lengths.length / 2;
  const median = lengths.length % 2 ? lengths[Math.floor(mid)] : (lengths[mid - 1] + lengths[mid]) / 2;
  if (median > 0 && lengths.some((l) => l < OPTION_SPREAD[0] * median || l > OPTION_SPREAD[1] * median)) out.push(issue("closed_length", lengths.join("/")));
  return [...out, ...absoluteIssues([d.stem, ...options], ctx.anchor)];
}

// §5 statement link (12)

/** The fact's qualifier: its QUALIFIER slot, else the first qualifier word of RELATION or VALUE. */
export function qualifierOf(f: Pick<CheckFact, "relation" | "value" | "qualifier">): string {
  return slot(f.qualifier) || (findEntries(dropNotOnly(joinSlots(f.relation, f.value)), QUALIFIER)[0]?.text ?? "");
}
/** The printed partner of a direction word („sinkt“ → „steigt“), or "". */
export function antonymOf(word: string): string {
  const w = normalizeDe(word);
  const pair = ANTONYMS.find(([a, b]) => normalizeDe(a) === w || normalizeDe(b) === w);
  return !pair ? "" : normalizeDe(pair[0]) === w ? pair[1] : pair[0];
}
/** What a mutation replaced: the author, the qualifier, the direction word, else the key side. */
export function mutationOriginal(c: Pick<MutationCandidate, "kind" | "value">, f: CheckFact): string {
  switch (c.kind) {
    case "author_swap": return slot(f.subject);
    case "qualifier_drop": return qualifierOf(f);
    case "direction_flip": return antonymOf(c.value);
    case "causal_upgrade": return "";
    default: return keyTextOf(f);
  }
}

/** Check 12: a true statement carries its fact's SUBJECT, VALUE and QUALIFIER words, numbers,
 *  comparisons with their operators (and states none against them, P7 review C02) and negation, and
 *  its RELATION (`concept-cover.ts › relationProblem`: a free connective, the words or a word of
 *  their class; an arrow only as an arrow); a mutated one carries the candidate's value
 *  and not what it replaced (a qualifier drop: no qualifier; a causal upgrade: a causal word, no
 *  correlational one); absolutes only when the anchor has them. */
export function statementIssues(text: string, fact: CheckFact, basis: "true" | MutationCandidate): ItemIssue[] {
  const t = normalizeDe(text);
  const out: ItemIssue[] = [];
  if (basis === "true") {
    const cover = coverOf(t);
    const nums = new Set(numbersOf(t));
    const missing = coverTokens(joinSlots(fact.subject, fact.value, fact.qualifier)).filter((w) => !covered(w, cover));
    const rel = relationProblem(normalizeDe(slot(fact.relation)), t, cover);
    if (rel) missing.push(rel);
    missing.push(...numbersOf(normalizeDe(factText(fact))).filter((n) => !nums.has(n)));
    missing.push(...comparisonsMissing(t, normalizeDe(factText(fact))), ...comparisonContradictions(text, factText(fact)));
    if (hasNegation(normalizeDe(factText(fact))) && !hasNegation(t)) missing.push("¬");
    if (missing.length) out.push(issue("statement_link", missing.join(", ")));
  } else if (basis.kind === "causal_upgrade") {
    if (!hasEntry(t, CAUSAL) || hasEntry(t, CORRELATIONAL)) out.push(issue("statement_mutation", "no causal claim"));
  } else {
    const original = normalizeDe(mutationOriginal(basis, fact));
    const origNums = numbersOf(original);
    if (basis.kind !== "qualifier_drop" && !carriesValue(text, basis.value)) out.push(issue("statement_mutation", `lacks „${basis.value}“`));
    const keeps = basis.kind === "qualifier_drop" ? carriesValue(text, original) : hasPhrase(t, original) || (origNums.length > 0 && origNums.every((n) => numbersOf(t).includes(n)));
    if (original && keeps) out.push(issue("statement_mutation", `keeps „${original}“`));
  }
  return [...out, ...absoluteIssues([text], fact.anchor)];
}
