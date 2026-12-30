/**
 * The answer matcher of the Konzept-Lernen team engine (book §5.3.6). `gradeTerm` grades a typed
 * term against its key without a model: exact after normalising, a typo within `FUZZY_EDITS`, or a
 * model form not on the page (`pending`: the micro-grader decides); it refuses what only looks like
 * a typo (hedge, minimal pair, number, closer term). Attribution keys go by their persons (K-B6);
 * `termsInText` finds terms inside a quote (K-D3). A key's KEY_ALT (the request-language term, P8b)
 * is one more key form under the same rules (`keyDisplayLabel`, `keyFormsOf`). P9f: number
 * endings fold, a joined key may come in any order, a near miss goes on (`nearMiss`). P9g: a
 * rounding word before a number and a percent on a bare number key pass, a stem sibling and a
 * „none“ answer go on. P9h2: a bound word reads as its sign, an arrow key takes its direction in words.
 * P9h3: an arrow term key reads by its term, a numbered frame's member by its number. P9h4: labels, lent lexicon forms, natural
 * answers (`concept-match-natural.ts`). P9h5 (the cross-lecture runs 9–11): the key's world split off (`concept-match-world.ts`), a
 * closer term code-final only as a set sibling, a minimal pair or another code (call 5: any other goes to the micro-grader), „X (Y)“,
 * its own unit, a genitive as its compound, codes (`concept-code-labels.ts`).
 *
 * The spelling, the typo-class edits, the minimal pairs and the text windows are
 * `concept-term-forms.ts`; the other number and P9g's answer shapes `concept-match-shapes.ts`, P9h3's
 * numbered frames `concept-match-frames.ts`. A trailing `OPTIONAL_HEADS` noun (own word or hyphen part) may be missing on one side, unless it
 * alone separates two lexicon terms (K-B4). Pure; server-side.
 */
// SECTIONS (grep "^// §"):
//   §1 the key's world · §2 joined keys in any order · §3 gradeTerm · §4 persons · §5 terms in a text
import type { ItemSecret, LexiconTerm, ModuleLexicon, TermKey, TermMatch } from "@/lib/concepts/concept-item-types";
import {
  NEGATING, arrowNear, arrowTermAnswer, boundUnknownTo, cheapestAssignment, foldedPair, formOrNumber, keyOnly, numberPair, numberTwin, saysNoneTo, statesArrow,
  stemSiblings,
} from "@/lib/concepts/concept-match-shapes";
import { framesKey, labelAnswer, otherTrailingLabel } from "@/lib/concepts/concept-match-frames";
import { gradePersons } from "@/lib/concepts/concept-match-persons";
import { initialsOf, numberWordTo, ownFormOf, rootShared } from "@/lib/concepts/concept-match-natural";
import { codeKeyOf } from "@/lib/concepts/concept-code-labels";
import {
  altOf, answerCodes, bestAccept, closerTerm, hedged, keyPartials, keyWorld, meets, ownSystem, readingsOf, type Form, type KeyWorld,
  type Other, type Reading,
} from "@/lib/concepts/concept-match-world";
import { numberRule, numberWords } from "@/lib/concepts/concept-match-numbers";
import {
  acceptEdits, bestSpan, findForm, keepApart, labelSwap, minOf, minimalPair, prepare, textTokens, windowIndex, wordsOf, type Prepared,
} from "@/lib/concepts/concept-term-forms";

export interface MatchContext {
  /** The module lexicon (O17); the key's own term (same `ownerId` or a key form) never counts. */
  lexicon?: ModuleLexicon | readonly LexiconTerm[];
  /** His cue: its terms are no hedge, its words may be echoed, it may ask a year or a unit. */
  cue?: string | null;
  /** Extra closer terms (a list line's sibling members). */
  siblings?: readonly LexiconTerm[];
  /** [P9h5, X1] The concept the item asks (a reverse cue's `conceptId`): its own unit's name is no closer term or hedge rival, a key
   *  form with a theory head swapped, added or dropped, else a pending form (`concept-match-world.ts › keyWorld`); a list never reads
   *  it (`concept-keyed-grade.ts › gradeSet`). */
  ownUnit?: string;
}

// §1 the key's world (its forms, his readings and the refusals: `concept-match-world.ts`, split along the size cap in P9h5)

/** The key as a result shows it: „KEY_ALT (KEY)“ when the author gave the request-language term, else the label. */
export function keyDisplayLabel(key: Pick<TermKey, "label" | "keyAlt">): string {
  const alt = altOf(key);
  return alt ? `${alt} (${key.label})` : key.label;
}

/** Every printed form of a reverse cue's key — label, KEY_ALT, ACCEPT, pending: what a cue must not leak and a header never shows. */
export function keyFormsOf(key: Pick<TermKey, "label" | "keyAlt" | "accept" | "pending">): string[] {
  const alt = altOf(key);
  return [key.label, ...(alt ? [alt] : []), ...key.accept.map((a) => a.form), ...key.pending];
}

/** The KEY_ALT of stored reverse cues by the fact they key (`TermKey.ownerId`) and of stored lists'
 *  members by their fact (review CR-2): the module lexicon's extra forms of that fact's term
 *  (`concept-module-lexicon.ts`). An unreadable secret or another family is skipped. */
export function keyAltsByFact(secrets: readonly (string | null | undefined)[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const add = (factId: string | null | undefined, key: Pick<TermKey, "label" | "keyAlt">) => {
    const alt = altOf(key), list = factId ? out.get(factId) ?? [] : [];
    if (factId && alt && !list.includes(alt)) out.set(factId, [...list, alt]);
  };
  for (const raw of secrets) {
    let s: ItemSecret | null = null;
    try { s = raw ? (JSON.parse(raw) as ItemSecret) : null; } catch { s = null; }
    if (s?.family === "reverse_cue" && s.key) add(s.key.ownerId, s.key);
    else if (s?.family === "set_recall") for (const m of s.members ?? []) add(m.factId, m);
  }
  return out;
}

// §2 joined keys in any order

/** A key form's joined parts („Mittelwert + Standardabweichung“, „Validität und Reliabilität“); [P9g] a pair key
 *  splits the same way (`concept-item-terms.ts › keyTermKind`). */
export const KEY_JOINER = /\s+(?:und|and|\+)\s+/i;
/** How an answer joins them: „und“, "and", „sowie“, „&“, „+“, „;“ or a comma (never a decimal one). */
const ANSWER_JOINER = /\s+(?:und|and|sowie|&|\+)\s+|\s*(?:;|(?<!\d),|,(?!\d))\s*/i;
/** At most this many joined parts are matched in any order (and make a pair key). */
export const JOINED_MAX = 6;

function joinedParts(text: string, joiner: RegExp): Prepared[] | null {
  const parts = text.split(joiner).map((s) => prepare(s.trim())).filter((p) => p.tokens.length);
  return parts.length >= 2 && parts.length <= JOINED_MAX && parts.every((p) => p.content.length) ? parts : null;
}

/** A joined key form in any order (P9f, run 4 L1: „Standardabweichung und Mittelwert“
 *  for „Mittelwert + Standardabweichung“): one answer part per key part, within tolerance or number
 *  endings, the fewest edits; an inexact part lies no nearer another lexicon term (the key's parts,
 *  and their twins, are none). */
function anyOrder(answer: string, w: KeyWorld): { form: Form; edits: number } | null {
  const mine = joinedParts(answer, ANSWER_JOINER);
  let best: { form: Form; edits: number } | null = null;
  for (const f of mine ? w.forms.filter((x) => !x.headless) : []) {
    const keyParts = joinedParts(f.printed, KEY_JOINER);
    if (!mine || keyParts?.length !== mine.length) continue;
    const rivals = w.others.flatMap((o) => (o.forms.some((p) => keyParts.some((k) => k.compact === p.compact || numberTwin(p, k))) ? [] : o.forms));
    const near = (a: Prepared, e: number) => rivals.some((p) => { const x = acceptEdits(a, p); return x !== null && x <= e; });
    const cost = mine.map((a) => keyParts.map((k) => {
      const e = formOrNumber(a, k);
      return e === null || (e > 0 && near(a, e)) ? null : e;
    }));
    const edits = cheapestAssignment(cost);
    if (edits !== null && (!best || edits < best.edits)) best = { form: f, edits };
  }
  return best;
}

// §3 gradeTerm

function termMatch(verdict: TermMatch["verdict"], over: Partial<Omit<TermMatch, "verdict">> = {}): TermMatch {
  return { verdict, matchedForm: null, edits: null, refusal: null, closer: null, ...over };
}

/** [P9h5, X1] `final`: a code-final closer term (`concept-match-world.ts › KeyWorld`'s `finalOf`), read only by `nearMiss`. */
const closerOf = (o: Other, final: boolean): TermMatch["closer"] => ({ termId: o.term.id, label: o.term.label, ...(final ? { final: true as const } : {}) });

/**
 * Grades a typed term (book §5.3.6): empty → `wrong` („empty“); persons (§6); an exact form →
 * `correct`, an exact pending form → `pending`, [P9h4] its label alone `correct`, another's a minimal pair (`labelAnswer`),
 * [P9h2] an arrow key's direction in words
 * (`statesArrow`), [P9h3] an arrow term key's term (`arrowTermAnswer`: its `near` meets no closer term) and a numbered
 * frame's member (`framesKey`) and a joined key in any order `correct`; the refusals
 * [P9h5] the key's own inflection `correct` across number endings, else never a closer term and at least `pending` (`ownFormOf`); the refusals
 * hedge, minimal pair (a label swap among them), number, closer term → `wrong`, [P9h4] an O for a zero `no_match` (`labelSwap`;
 * only an ACCEPT form passes it); a form within `FUZZY_EDITS` or number
 * endings → `correct` with its edits, a pending one → `pending`; else `wrong` („no_match“).
 * `closer` names the term the answer is nearer to, if any. [P9h5, X12] A code he writes other than every code of the key is a minimal
 * pair (run 11's „F45.3“, „F 45.3“, „F45.40“ for „… (F45.4)“; `concept-code-labels.ts › codeKey`) — [P9h5 review, COR-1, GEN-B1] a code of
 * the key's own system beside no key name (`namesKeyBeside`; „H1“ is one, „(ICD-10)“, „G1“ and „Nullhypothese, nicht H1“ are not); [P9h5, X1] an answer holding a form
 * the world adds beside other words (`concept-match-world.ts › KeyWorld`'s `extra`: L19's „Stressmodell nach Selye“ on the unit
 * „Stressmodell“) is `pending` when no correct path matched.
 */
export function gradeTerm(answer: string, key: TermKey, ctx: MatchContext = {}): TermMatch {
  const a = prepare(answer);
  if (!a.tokens.length) return termMatch("wrong", { refusal: "empty" });
  const w = keyWorld(key, ctx);
  const byPersons = key.persons?.required.length ? gradePersons(a, w) : null;
  if (byPersons) return byPersons;
  const readings = readingsOf(a, w, answer);
  const exact = (forms: Form[]) => forms.find((f) => readings.some((r) => meets(r, f) && r.p.compact === f.p.compact));
  const hit = exact(w.forms);
  if (hit) return termMatch("correct", { matchedForm: hit.printed, edits: 0 });
  const ask = exact(w.pending);
  if (ask) return termMatch("pending", { matchedForm: ask.printed, edits: 0 });
  const label = key.slotType === "number" || key.number ? null : labelAnswer(readings.map((r) => r.p), w.forms.filter((f) => !f.headless).map((f) => f.p));
  if (label === "correct") return termMatch("correct", { matchedForm: key.label, edits: 0 });
  if (label) return termMatch("wrong", { refusal: label === "swap" ? "minimal_pair" : "no_match" });
  const arrowed = arrowTermAnswer(answer, key.label, ctx.cue);
  if (statesArrow(answer, key.label, ctx.cue) || arrowed === "correct" || framesKey(answer, key, ctx.cue)) return termMatch("correct", { matchedForm: key.label, edits: 0 });
  const swapped = anyOrder(answer, w);
  if (swapped) return termMatch("correct", { matchedForm: swapped.form.printed, edits: swapped.edits });
  const own = key.slotType === "number" || key.number ? null : ownFormOf(readings, w.forms, w.pending, w.others);   // [P9h5, SYS10-2]
  if (own?.number) return termMatch("correct", { matchedForm: own.form.printed, edits: own.edits });
  const codes = answerCodes(answer, w);   // [P9h5, X12]
  const other = arrowed === "near" || own ? null : closerTerm(a, readings, w, codes);
  const closer = other && closerOf(other.o, other.final);
  if (arrowed === "hedge" || arrowed === "minimal_pair") return termMatch("wrong", { refusal: arrowed, closer });
  if (hedged(a, w)) return termMatch("wrong", { refusal: "hedge", closer });
  // [P9h5 review, COR-1, GEN-B1] a code of the key's system (`ownSystem`) and no key name beside it: „Nullhypothese, nicht H1“ names H1 as context
  const codePair = codes.some((c) => ownSystem(c, w)) && !codes.some((c) => w.codes.has(c)) && !namesKeyBeside(readings, w);
  const pairs = w.forms.filter((f) => !w.respelled.has(f.p.compact));
  if (codePair || readings.some((r) => pairs.some((f) => minimalPair(r.p, f.p) || foldedPair(r.p, f.p)))) return termMatch("wrong", { refusal: "minimal_pair", closer });
  if (readings.some((r) => w.forms.some((f) => labelSwap(r.p, f.p) === "lookalike"))) return termMatch("wrong", { refusal: "no_match" });
  const numbers = numberRule(readings, w);
  const words = numbers === "ok" && (key.slotType === "number" || key.number) ? minOrUnit(readings.map((r) => numberWords(r.p, w))) : null;
  if (numbers === "refused" || words === "unit") return termMatch("wrong", { refusal: "number", closer });
  if (closer) return termMatch("wrong", { refusal: "closer_term", closer });
  if (words !== null) return termMatch("correct", { matchedForm: key.label, edits: words });
  const fuzzy = bestAccept(readings, w.forms);
  if (fuzzy) return termMatch("correct", { matchedForm: fuzzy.form.printed, edits: fuzzy.edits });
  const only = keyOnly(a, w.forms.map((f) => f.p));
  if (only !== null) return termMatch("correct", { matchedForm: key.label, edits: only });
  const pending = bestAccept(readings, w.pending);
  if (pending) return termMatch("pending", { matchedForm: pending.form.printed, edits: pending.edits });
  // [P9h5, X1] a form the world adds, beside other words (`nearMiss` reads only the stored forms): the micro-grader
  const added = bestSpan(windowIndex(a.tokens), a.tokens.length, w.extra)?.edits === 0;
  return termMatch(own || added ? "pending" : "wrong", { refusal: "no_match" });
}

const minOrUnit = (xs: (number | "unit" | null)[]) => minOf(xs, (x) => (typeof x === "number" ? x : null)) ?? (xs.includes("unit") ? "unit" : null);
/** [P9h5 review, GEN-B1] Does a reading hold a key name — a key form that is no code alone — word for word among other words? */
const namesKeyBeside = (readings: readonly Reading[], w: KeyWorld): boolean => {
  const names = w.forms.filter((f) => !f.headless && codeKeyOf(f.printed) === null).map((f) => f.p);
  return readings.some((r) => bestSpan(windowIndex(r.p.tokens), r.p.tokens.length, names)?.edits === 0);
};

/** A near miss's shared word has this many letters at least („ä“ = „ae“). */
export const NEAR_MISS_WORD_MIN = 5;
/** [P9h6] A one-word answer that is a key word's compound head has this many letters at least („ä“ = „ae“), its modifier
 *  `COMPOUND_MODIFIER_MIN`: „Serum“ of „Blutserum“ (`nearMiss`). */
export const COMPOUND_HEAD_MIN = 4;
const COMPOUND_MODIFIER_MIN = 3;

/** P9f (run 4 Must 2): a `no_match` sharing a content word of ≥ `NEAR_MISS_WORD_MIN` letters
 *  with a key form (or one number apart; not a word echoed from the cue, not one the key negates)
 *  becomes `pending`: the micro-grader decides („Alpha nach Cronbach“). [P9g, run 5 Should 3] So does
 *  a one-word answer of a key word's stem („…hemmer“ for „…hemmung“, `stemSiblings`) and a „none“
 *  answer to a key that says none (`saysNoneTo`: „kein Antigen“, „weder A noch B“). [P9h2 review] So do the key's
 *  number behind a bound code cannot read (`boundUnknownTo`) and an arrow key's state or direction among other words (`arrowNear`), [P9h3] a
 *  frame member under a compound of its class (`framesKey` near). [P9h4, SYS-7] So do a shared root (`rootShared`), initials
 *  (`initialsOf`) and number words (`numberWordTo`), never an O for a zero, [P9h4 review, FID-3] never another member's label at its end
 *  (`concept-match-frames.ts › otherTrailingLabel`: „Gruppe B“ for „Versuchsgruppe A“). [P9h5, SYS10-2] A hyphen compound shares as one
 *  word too (run 10's L19 „intra-individuelle Variation“). [P9h5, X1; call 5 of the eleventh run] So does a closer term that is not
 *  code-final (`TermMatch.closer.final`: a set sibling, a minimal pair, another code), its refusal and closer kept: run 10's six W items
 *  and run 11's L19, L22, L31, L35 lost natural answers to their own unit, a twin or a wider name. So does an answer equal to a part of
 *  a key name (`concept-match-world.ts › keyPartials`: „Varianz“ of „Varianz (Streuung)“). [P9h6, run 12's S3 (IT12-2 b, ACC12-7)] So does
 *  a one-word answer, not echoed from the cue, that is a key word's compound head (`COMPOUND_HEAD_MIN` letters behind a modifier of
 *  ≥ 3, never a negation: „Responder“ of „Non-Responder“ stays wrong): run 12's L69 graded „Serum“ for „Blutserum“ wrong — its 5-letter tail under the shared root's 6 (`ROOT_MIN`, unchanged) —, while
 *  „Plasma“ for it went pending. Any other match comes back as it was. */
export function nearMiss(answer: string, key: TermKey, m: TermMatch, cue?: string | null): TermMatch {
  if (m.verdict === "wrong" && m.refusal === "closer_term" && !m.closer?.final) return { ...m, verdict: "pending" };   // [P9h5, X1]
  if (m.verdict !== "wrong" || m.refusal !== "no_match") return m;
  const cueWords = cue ? prepare(cue).content : [], echoed = new Set(cueWords);
  const forms = keyFormsOf(key).map(prepare), a = prepare(answer);
  if (keyPartials(key).some((p) => p.compact === a.compact)) return { ...m, verdict: "pending" };   // [P9h5, X1]
  if (forms.some((f) => labelSwap(a, f) === "lookalike") || otherTrailingLabel(a, forms)) return m;
  const wordsOfForm = (p: Prepared) => {
    const parts = p.tokens.flatMap((t) => t.split("-"));
    return wordsOf(p).filter((w) => !parts.some((x, i) => x === w && NEGATING.has(parts[i - 1] ?? "")));
  };
  const keyWords = forms.flatMap(wordsOfForm), joined = (p: Prepared) => p.tokens.filter((t) => /^[a-z]+(?:-[a-z]+)+$/.test(t)).map((t) => t.replace(/-/g, ""));
  const mine = wordsOf(a).filter((t) => !echoed.has(t)), whole = [...keyWords, ...forms.flatMap(joined)];
  const shared = [...mine, ...joined(a)].some((t) => t.length >= NEAR_MISS_WORD_MIN && whole.some((k) => k === t || numberPair(t, k)));
  const stem = a.content.length === 1 && mine.length === 1 && keyWords.some((k) => stemSiblings(mine[0], k));
  const modifier = (k: string) => k.slice(0, k.length - mine[0].length).replace(/-$/, "");   // [P9h6, S3] never a negation („Non-“)
  const head = a.content.length === 1 && mine.length === 1 && mine[0].length >= COMPOUND_HEAD_MIN
    && whole.some((k) => k.endsWith(mine[0]) && modifier(k).length >= COMPOUND_MODIFIER_MIN && !NEGATING.has(modifier(k)));
  return shared || stem || head || saysNoneTo(a, forms, cueWords) || boundUnknownTo(a, forms) || arrowNear(answer, key.label) || framesKey(answer, key, cue, true)
    || rootShared(mine, forms, wordsOfForm, cueWords) || initialsOf(a, forms) || numberWordTo(a, forms)
    ? { ...m, verdict: "pending" } : m;
}

/** A lexicon term as a key, its forms page forms (check 9: would `gradeTerm` accept a form for it?). */
export function termKeyOf(term: LexiconTerm): TermKey {
  return {
    label: term.label, ownerId: term.ownerId, slotType: term.slotType, pending: [],
    accept: [{ form: term.label, origin: "key" }, ...term.forms.filter((f) => f !== term.label).map((form) => ({ form, origin: "page" as const }))],
  };
}

// §4 persons: `concept-match-persons.ts › gradePersons` (split along the size cap in P9h4)

// §5 terms in a text

/** What a text names: the key and the other terms of its slot type, without overlaps. */
export interface TextTerms { key: { form: string; edits: number } | null; others: { termId: string; label: string; edits: number }[] }

/** The key and other terms inside a grader's verified quote (K-D3: `assign` needs the concept
 *  named; the rule-out partner or another term of its slot type makes it wrong). No cue here. */
export function termsInText(text: string, key: TermKey, ctx: Pick<MatchContext, "lexicon" | "siblings"> = {}): TextTerms {
  const tokens = textTokens(text, false);
  const w = keyWorld(key, ctx);
  const windows = windowIndex(tokens);
  const spans = [
    ...w.forms.flatMap((f) => { const s = findForm(windows, tokens.length, f.p); return s ? [{ ...s, key: true, form: f.printed, o: null }] : []; }),
    ...w.others.filter((o) => o.term.slotType === key.slotType).flatMap((o) => {
      const s = bestSpan(windows, tokens.length, o.forms);
      return s ? [{ ...s, key: false, form: o.term.label, o }] : [];
    }),
  ].sort((x, y) => x.edits - y.edits);
  const kept = keepApart(spans);
  const keySpan = kept.find((s) => s.key);
  return {
    key: keySpan ? { form: keySpan.form, edits: keySpan.edits } : null,
    others: kept.flatMap((s) => (s.o ? [{ termId: s.o.term.id, label: s.o.term.label, edits: s.edits }] : [])),
  };
}
