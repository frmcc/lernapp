/**
 * The key's world of the Konzept-Lernen answer matcher (book §5.3.6), split from `concept-match.ts` along the size cap in P9h5 — its
 * old §1 and the refusals of its §3; `concept-match.ts › gradeTerm` grades on it: the key's forms and pending forms beside the
 * module lexicon's other terms (`keyWorld`), his readings (`readingsOf`), the typo accept (`bestAccept`), and the refusals hedge
 * (`hedged`) and closer term (`closerTerm`); the number refusal moved on to `concept-match-numbers.ts` along the size cap in the
 * P9h5 part-B review round. [P9h5, the cross-lecture X1, X2, X12] The key's
 * further names (§2: „X (Y)“ with Y an abbreviation or a code, a genitive as its compound, its own unit's name, the code it is named
 * by, a label's Roman spelling), the spellings that are only part of it (`KeyWorld.partial`) and the closer terms that stay
 * code-final (`KeyWorld.finalOf`). Pure; server-side; it never imports `concept-match.ts` (whose `MatchContext` it reads
 * structurally, `WorldContext`).
 */
// SECTIONS (grep "^// §"):
//   §1 the key's world · §2 the key's further names (P9h5) · §3 the refusals and the typo accept
import type { LexiconTerm, ModuleLexicon, TermKey } from "@/lib/concepts/concept-item-types";
import { abbreviatedName, codeKeyOf, codeNameOf, codesIn, joinedCodes, romanCode, romanLabelOf } from "@/lib/concepts/concept-code-labels";
import { STAT_SYMBOLS, foldedPair, formOrNumber, numberTwin, theoryTwin } from "@/lib/concepts/concept-match-shapes";
import { frameShortOf, keyAmidCue, partialsOf } from "@/lib/concepts/concept-match-frames";
import { cueWordsOf, genitiveCompounds, keyWordsOf, ownTermsFor, withNumberWords, withoutCueWords, wordForm } from "@/lib/concepts/concept-match-natural";
import { editDistance, hasNegation, normalizeDe, withParts } from "@/lib/concepts/concept-normalize";
import { namesSibling, setSiblings } from "@/lib/concepts/concept-set-lines";
import {
  bestSpan, findForm, formsOf, fromTokens, headless, hedgedBy, minOf, minimalPair, prepare, termEntry, windowIndex, wordsOf,
  type Prepared,
} from "@/lib/concepts/concept-term-forms";

/** What the key's world reads of the matcher's context (`concept-match.ts › MatchContext` is passed as it is). */
export interface WorldContext {
  lexicon?: ModuleLexicon | readonly LexiconTerm[];
  cue?: string | null;
  siblings?: readonly LexiconTerm[];
  ownUnit?: string;
}

export type Reading = { p: Prepared; headless: boolean };

// §1 the key's world

export interface Form { printed: string; p: Prepared; headless: boolean }
export interface Other { term: LexiconTerm; forms: Prepared[] }

export interface KeyWorld {
  key: TermKey;
  /** Label + ACCEPT forms, plus their headless variants where no other term claims them. */
  forms: Form[];
  pending: Form[];
  others: Other[];
  cue: Prepared | null;
  cueNamed(o: Other): boolean;
  yearAsked: boolean;
  unitAsked: boolean;
  /** [P9h5, X1] Key names minus a trailing parenthetical, their last word or hyphen part (`keyPartials`): never a closer term
   *  (`closerTerm`); an answer equal to one goes to the micro-grader (`concept-match.ts › nearMiss`). */
  partial: Prepared[];
  /** [P9h5, X1] Its forms and pending forms the world adds to the stored key (`keyWorld`): `concept-match.ts › nearMiss` reads only the
   *  stored ones, so an answer holding one of these beside other words is pending in `concept-match.ts › gradeTerm`. */
  extra: Prepared[];
  /** [P9h5, X12] Its forms that respell a number in Roman numerals (`concept-code-labels.ts › romanLabelOf`, `› romanCode`): no number
   *  rule nor minimal pair reads them — „Stufe 4“ for „Stufe 3“ stays a number refusal, an answer without the number one too. */
  respelled: ReadonlySet<string>;
  /** [P9h5, X12] The codes its forms and pending forms hold (`concept-code-labels.ts › codeKey`) and their letters (he may type them
   *  lower-case: `answerCodes`). */
  codes: ReadonlySet<string>;
  codeLetters: ReadonlySet<string>;
  /** [P9h5, X1] Is a closer term code-final — a set sibling, a minimal pair of a key form, another code (`codeFinal`)? [P9h6] A set
   *  sibling only for his `readings` that would grade correct for it. */
  finalOf(o: Other, readings: readonly Reading[]): boolean;
}

// A term's prepared forms (`concept-term-forms.ts › termEntry`) and `› formsOf` moved along the size cap in P9h5.

const YEAR_ASKED = /\b(?:jahr|jahres|jahreszahl|wann|year|when)\b/;
const UNIT_ASKED = /\b(?:einheit|einheiten|unit|units)\b/;

/** A key's KEY_ALT (P8b), or null when absent or the label's own spelling. */
export function altOf(key: Pick<TermKey, "label" | "keyAlt">): string | null {
  const alt = (key.keyAlt ?? "").replace(/\s+/g, " ").trim();
  return alt && alt !== "-" && prepare(alt).compact !== prepare(key.label).compact ? alt : null;
}

/** [P9h5] Is a key a number key (its words optional, its codes never a statistic's symbol before its number)? */
const numberKey = (key: Pick<TermKey, "slotType" | "number">): boolean => key.slotType === "number" || !!key.number;
/** The key's stored names: label, KEY_ALT, ACCEPT. */
const storedOf = (key: TermKey): string[] => { const alt = altOf(key); return [key.label, ...(alt ? [alt] : []), ...key.accept.map((a) => a.form)]; };
/** [P9h5, X1] The stored names with X and Y of each „X (Y)“ whose Y is an abbreviation or a code (`concept-code-labels.ts › abbreviatedName`). */
const namesOf = (key: TermKey): string[] => { const s = storedOf(key); return [...s, ...s.flatMap((x) => abbreviatedName(x) ?? [])]; };

/** [P9h5, X1] The parts of the key's names that are no name of it (`concept-match-frames.ts › partialsOf`), a number key none: never a
 *  closer term (`KeyWorld.partial`), and an answer equal to one goes to the micro-grader (`concept-match.ts › nearMiss`). */
export function keyPartials(key: TermKey, named: readonly string[] = namesOf(key)): Prepared[] {
  if (numberKey(key)) return [];
  const own = new Set(formsOf(named).map((f) => f.p.compact));
  return named.flatMap(partialsOf).filter((p) => !own.has(p.compact));
}

/**
 * The key's forms (label, KEY_ALT, ACCEPT; [P9h4] lent lexicon forms; their headless variants where no other term claims them),
 * its pending forms and the other lexicon terms. [P9h5, X1] Its label „X (Y)“ names X and Y (`concept-code-labels.ts ›
 * abbreviatedName`); its own unit's name (`WorldContext.ownUnit`) is a key form with a theory head swapped, added or dropped
 * (`theoryTwin`), any other its pending form, and never a closer term or hedge rival; [P9h5, X2] a genitive form is its compound too
 * (`genitiveCompounds`); [P9h5, X12] a form written with a code apart is its joined spelling too, the code a form is named by is a key
 * form unless another unit's concept term holds it — then a pending one (`codeForms`) —, an Arabic label ≤ 12 is its Roman spelling
 * too unless another term holds it (`romanLabelOf`). A key form's spelling is the key's own term.
 */
export function keyWorld(key: TermKey, ctx: WorldContext): KeyWorld {
  const stored = storedOf(key);
  const lexicon = !ctx.lexicon ? [] : "terms" in ctx.lexicon ? ctx.lexicon.terms : ctx.lexicon;
  const unit = ctx.ownUnit ? lexicon.find((t) => t.ownerKind === "concept" && t.ownerId === ctx.ownUnit) ?? null : null;
  const named = namesOf(key);
  const unitNames = unit ? [unit.label, ...unit.forms] : [], unitForms = unitNames.filter((u) => named.some((x) => theoryTwin(u, x)));
  // [P9h3] a frame member's short name drops the label's tail (`frameShortOf`)
  const base = formsOf([...named, ...unitForms]).map((f) => ({ ...f, headless: frameShortOf(key.label, f.printed) }));
  const own = new Set(base.map((f) => f.p.compact)), side = new Set(formsOf(named).map((f) => f.p.compact));
  const keep = (f: Form) => !own.has(f.p.compact) && !!own.add(f.p.compact);
  const derived = base.flatMap((f): Form[] => [
    ...genitiveCompounds(f.p.tokens).map((c) => ({ printed: f.printed, p: fromTokens(c.split(" ")), headless: false })),
    ...[joinedCodes(f.printed)].filter((j) => j !== f.printed).map((j) => ({ printed: j, p: prepare(j), headless: false })),
  ]).filter(keep);
  const pendingBase = formsOf([...key.pending, ...unitNames.filter((u) => !unitForms.includes(u))]).filter(keep);
  // a key form's spelling, or its twin in the other number (P9f), is the key's own term; [P9h5, X1] so is its own unit
  const others = [...lexicon, ...(ctx.siblings ?? [])].filter((t) => t.ownerId !== key.ownerId && t !== unit)
    .map((term) => ({ term, forms: termWorld(term).forms }))
    .filter((o) => o.forms.length && !o.forms.some((p) => own.has(p.compact) || base.some((f) => numberTwin(p, f.p))));
  const taken = new Set(others.flatMap((o) => termWorld(o.term).claims));   // K-B4
  // [P9h4, SYS-4] its own lexicon term lends forms no other term claims (L20's „negativ“ its „Rh-“, not the „d“ of „D“); [P9h4 review,
  // COR-3] only one labelled by the key's own side: a member's term names its SUBJECT, a value key's cue subject (run 9's
  // „Neutrophile Granulozyten“ was correct for „Zellen des unspezifischen Immunsystems“)
  const lent = formsOf(lexicon.filter((t) => t.ownerId === key.ownerId && side.has(prepare(t.label).compact)).flatMap((t) => [t.label, ...t.forms]))
    .filter((f) => !own.has(f.p.compact) && !taken.has(f.p.compact) && f.p.compact.replace(/[^a-z0-9]/g, "").length >= 2 && own.add(f.p.compact));
  const coded = numberKey(key) ? { forms: [], pending: [] } : codeForms(named, others, ctx.ownUnit);
  const heldBy = (p: Prepared) => taken.has(p.compact) || others.some((o) => o.forms.some((q) => q.compact === p.compact));
  const roman = numberKey(key) ? [] : formsOf(named.flatMap((x) => romanLabelOf(x) ?? [])).filter((f) => !heldBy(f.p));
  const forms = [...base, ...derived, ...lent, ...formsOf(coded.forms).filter(keep), ...roman.filter(keep)];
  const respelled = new Set([...roman, ...formsOf(coded.forms.filter((x) => /-[IVX]+$/.test(x)))].map((f) => f.p.compact));
  const pending = [...pendingBase, ...formsOf(coded.pending).filter(keep)], keyForms = new Set(forms.map((f) => f.p.compact));
  const storedForms = new Set(formsOf([...stored, ...key.pending]).map((f) => f.p.compact));
  const withHeadless = (list: Form[]) => [...list, ...list.flatMap((f) => {
    const h = headless(f.p);
    return h && !taken.has(h.compact) ? [{ printed: f.printed, p: h, headless: true }] : [];
  })];
  const codes = new Set([...forms, ...pending].flatMap((f) => codesIn(f.printed)).map((h) => h.key).filter((c) => !numberKey(key) || !statCode(c)));
  const cue = ctx.cue ? prepare(ctx.cue) : null;
  const cueWindows = cue && windowIndex(cue.tokens);
  const cueNorm = normalizeDe(ctx.cue ?? "");
  let siblings: LexiconTerm[] | null = null;
  const finals = new WeakMap<readonly Reading[], Map<Other, boolean>>();
  const world: KeyWorld = {
    key, others, cue, forms: withHeadless(forms), pending: withHeadless(pending),
    cueNamed: (o) => !!cue && !!cueWindows && o.forms.some((f) => findForm(cueWindows, cue.tokens.length, f) !== null),
    yearAsked: YEAR_ASKED.test(cueNorm),
    unitAsked: UNIT_ASKED.test(cueNorm),
    partial: keyPartials(key, named).filter((p) => !keyForms.has(p.compact)),
    extra: [...forms, ...pending].filter((f) => !storedForms.has(f.p.compact)).map((f) => f.p), respelled,
    codes, codeLetters: new Set([...codes].map((c) => c.replace(/[^A-Z]/g, ""))),
    finalOf: (o, readings) => {
      const byOther = finals.get(readings) ?? new Map<Other, boolean>();
      finals.set(readings, byOther);
      return byOther.get(o) ?? byOther.set(o, codeFinal(o, world, (siblings ??= setSiblings(key.ownerId, named, lexicon, ctx.siblings ?? [])), readings)).get(o)!;
    },
  };
  return world;
}

/** His readings: as written, without an extra head noun (unless that is another term), without
 *  words echoed from the cue („Levene (Varianzhomogenität)“) — [P9h3] never a negation of a key word („nicht Typ I“). [P9h4]
 *  Echoed compound parts too (run 9's L20 „Rhesus-negativ“ under „Welcher Rhesus-Status …?“), number words as digits. [P9h5, SYS10-2]
 *  A cue word in another number or case too, never a key word's (`wordForm`: run 10's R5 „kategoriale Variable“ under „Wie nennt
 *  man Variablen …?“ was a hedge) — [P9h5 review, FID-2] a twin form's head noun is none (`keyWordsOf`). [P9h5, X2, X12] A genitive
 *  as its compound (`genitiveCompounds`) and, where a key form holds a code, a code written apart joined (`joinedCodes` on `raw`). */
export function readingsOf(a: Prepared, w: KeyWorld, raw = ""): Reading[] {
  const out: Reading[] = [];
  const add = (p: Prepared) => {
    out.push({ p, headless: false });
    const h = headless(p);
    if (h && !w.others.some((o) => o.forms.some((f) => f.compact === p.compact))) out.push({ p: h, headless: true });
  };
  const digits = withNumberWords(a);
  for (const x of digits ? [a, digits] : [a]) add(x);
  if (w.cue) {
    const cueTokens = new Set(withParts(w.cue.tokens)), cueWords = cueWordsOf(w.cue);
    const added = new Set(w.extra.map((p) => p.compact));   // [P9h5] a pending name the world adds (its own unit's, a held code) is no key word
    const keyTokens = keyWordsOf(w.key.label, [...w.forms, ...w.pending.filter((f) => !added.has(f.p.compact))]);
    const twin = (t: string, ws: readonly string[]) => ws.some((x) => wordForm(t, x) !== null);
    const echo = (t: string) => (cueTokens.has(t) || twin(t, cueWords)) && !twin(t, keyTokens);
    const kept = a.tokens.flatMap((t, i) => {
      if (echo(t) && !(hasNegation(t) && keyTokens.includes(a.tokens[i + 1] ?? ""))) return [];
      const parts = t.split("-");
      return parts.length > 1 && parts.some(echo) && !parts.every(echo) ? [parts.filter((x) => !echo(x)).join("-")] : [t];
    });
    const s = kept.join(" ") !== a.tokens.join(" ") ? fromTokens(kept) : null;
    if (s?.content.length) add(s);
  }
  // [P9h5, X2] a genitive as its compound („Phase der Datenerhebung“ = „Datenerhebungsphase“), EN „H of X“ as „X H“
  for (const c of genitiveCompounds(a.tokens)) add(fromTokens(c.split(" ")));
  // [P9h5, X12] a code written apart, joined („F 45.4“ = „F45.4“), only where a key form holds a code; never a statistic's symbol
  // before a number key's number („N 30“, „F 4,51“ stay numbers)
  const joined = w.codes.size ? joinedCodes(raw, w.codeLetters, (l) => numberKey(w.key) && STAT_SYMBOLS.has(l.toLowerCase())) : raw;
  if (joined !== raw) add(prepare(joined));
  return out;
}

// §2 the key's further names (P9h5)

/** A lexicon term's forms, claims, codes and short names, once per term. */
const termCache = new WeakMap<LexiconTerm, { forms: Prepared[]; claims: string[]; codes: string[]; shorts: Prepared[] }>();

/** [P9h5, X2, X12] A lexicon term's prepared forms and claimed spellings (`concept-term-forms.ts › termEntry`) with its genitive forms'
 *  compounds (`genitiveCompounds`: the closer detection stays symmetric with the key's), and the codes its name and forms hold. Its „X (Y)“
 *  stays whole: a term's bare X beside a key's would make the key's own shortened name („somatoforme Schmerzstörung“ of „Anhaltende
 *  somatoforme Schmerzstörung (F45.4)“) a closer term to the member „Somatoforme Funktionsstörung (F45.3)“; `shorts` keeps X and Y
 *  apart (`closerTerm` reads them exactly, for a code-final term only). */
export function termWorld(t: LexiconTerm): { forms: Prepared[]; claims: string[]; codes: string[]; shorts: Prepared[] } {
  let out = termCache.get(t);
  if (!out) {
    const e = termEntry(t);
    const more = e.forms.flatMap((p) => genitiveCompounds(p.tokens)).map((c) => fromTokens(c.split(" "))).filter((p, i, all) =>
      !e.forms.some((f) => f.compact === p.compact) && all.findIndex((q) => q.compact === p.compact) === i);
    const claims = [...e.claims, ...more.flatMap((p) => [p.compact, headless(p)?.compact ?? ""]).filter(Boolean)];
    out = { forms: [...e.forms, ...more], claims, codes: [...new Set([t.label, ...t.forms].flatMap((x) => codesIn(x).map((h) => h.key)))],
      shorts: [t.label, ...t.forms].flatMap((x) => abbreviatedName(x) ?? []).map(prepare) };
    termCache.set(t, out);
  }
  return out;
}

/** [P9h5, X12] Is a code a statistic's symbol before a number („N30“, „F4.51“: a number key's number, never a code)? */
const statCode = (code: string): boolean => STAT_SYMBOLS.has(code.replace(/[^A-Z]/g, "").toLowerCase());

/**
 * [P9h5, X12] The code a key's names are called by (`concept-code-labels.ts › codeNameOf`: a CODE-Head name's „DSM-5“ of „DSM-5-System“,
 * „ISO-3534“ of „ISO-3534-Norm“, the trailing „K12“ of „Kennziffer K 12“) and its Roman spelling („DSM-V“, `› romanCode`): key forms —
 * unless another unit's concept term holds the code in either spelling, then pending forms (the micro-grader decides). Run 11's L31
 * („DSM-5-System“, its twin unit „DSM-5“ from the other Reader part) graded „DSM-5“, „das DSM-5“ a closer term and „DSM-V“ a number
 * refusal; with the twins joined (`concept-twin-names.ts`) the code is the key's own again.
 */
function codeForms(named: readonly string[], others: readonly Other[], ownUnit: string | undefined): { forms: string[]; pending: string[] } {
  const out = { forms: [] as string[], pending: [] as string[] };
  for (const x of named) {
    const code = codeNameOf(x), key = code ? codesIn(code)[0]?.key : undefined;
    if (!code || !key) continue;
    const held = others.some((o) => o.term.ownerKind === "concept" && o.term.ownerId !== ownUnit && termWorld(o.term).codes.includes(key));
    (held ? out.pending : out.forms).push(code, ...[romanCode(code)].filter((r): r is string => !!r));
  }
  return out;
}

/**
 * [P9h5, X1; call 5 of the eleventh run] Is a closer term code-final — `wrong` for good —: a set sibling of the key or a term naming one
 * (`concept-set-lines.ts › setSiblings`, `› namesSibling`: run 10's „latente Variable“ for the member „manifest“ is the unit „Latente
 * Variable“, run 11's „Konversionsstörungen“ member IV „Konversionsstörungen/ dissoziative …“), a minimal pair of a
 * key form, or a term holding another code than the key's (X12: „Somatoforme Funktionsstörung (F45.3)“ for „… (F45.4)“)? Every other
 * closer term goes to the micro-grader (`concept-match.ts › nearMiss`): run 10's six W items and run 11's L19, L22, L31, L35 lost a
 * natural answer to a term that was the key's own unit, its twin or a wider name of it. [P9h6, run 12's S3 (IT12-2 c, ACC12-6)] The
 * sibling half is final only when a reading of his answer meets that term's own forms within the accept tolerance (`bestAccept`: the
 * answer would grade correct for it): run 12's „weiße Blutkörperchen“ for L1 „Leukozyten“ met the sibling Erythrozyten only through its
 * form „rote Blutkörperchen“ and was graded wrong for good — now pending; „rote Blutkörperchen“ and „Erythrozyten“ stay final. The
 * minimal-pair and other-code halves are unchanged.
 */
function codeFinal(o: Other, w: Pick<KeyWorld, "forms" | "codes" | "codeLetters">, siblings: readonly LexiconTerm[], readings: readonly Reading[]): boolean {
  if ((siblings.includes(o.term) || namesSibling(o.term, siblings)) && bestAccept([...readings], o.forms.map((p) => ({ printed: o.term.label, p, headless: false }))) !== null) return true;
  if (o.forms.some((p) => w.forms.some((f) => !f.headless && (minimalPair(p, f.p) || foldedPair(p, f.p))))) return true;
  const codes = termWorld(o.term).codes.filter((c) => ownSystem(c, w));
  return w.codes.size > 0 && codes.length > 0 && !codes.some((c) => w.codes.has(c));
}

/** [P9h5, X12] The codes his answer writes (`concept-code-labels.ts › codesIn`, a key code's letters in any case), never a statistic's
 *  symbol before a number key's number; none when no key form holds a code. */
export function answerCodes(raw: string, w: KeyWorld): string[] {
  return w.codes.size ? codesIn(raw, w.codeLetters).map((h) => h.key).filter((c) => !numberKey(w.key) || !statCode(c)) : [];
}

/** [P9h5 review, COR-1, GEN-B1] Is a code one of the key's own system — the letters of a key code („F45.3“ for „F45.4“, „DSM-4“, „DSM-IV“ for
 *  „DSM-5“, „H1“ for „H0“)? Only such a code is „another code“ (call 5's code-final half): any other code-shaped token names a system, a
 *  version or a group beside the key — „(ICD-10)“, „laut DSM-5“, „SPSS 27“, „G1 und G2“ — and is context. The review's probes graded
 *  „Nullhypothese: kein Unterschied zwischen G1 und G2“ and „anhaltende somatoforme Schmerzstörung (ICD-10)“ wrong:minimal_pair for good. */
export const ownSystem = (c: string, w: Pick<KeyWorld, "codeLetters">): boolean => w.codeLetters.has(c.replace(/[^A-Z]/g, ""));

// §3 the refusals and the typo accept

/** Only one side may drop its head. */
export const meets = (r: Reading, f: Form) => !(r.headless && f.headless);

export function bestAccept(readings: Reading[], forms: readonly Form[]): { form: Form; edits: number } | null {
  let best: { form: Form; edits: number } | null = null;
  for (const r of readings) {
    for (const f of forms) {
      const e = meets(r, f) ? formOrNumber(r.p, f.p) : null;
      if (e !== null && (!best || e < best.edits)) best = { form: f, edits: e };
    }
  }
  return best;
}

/** Refusal `hedge` (K-B5, `concept-term-forms.ts › hedgedBy`): ≥ 2 terms of the key's slot type named, none taken from the cue — [P9h5 review,
 *  GEN-B1] beside a key that holds a code, never a term that is a code of another system alone („ICD-10“: „anhaltende somatoforme
 *  Schmerzstörung (ICD-10)“ names where the code comes from, `ownSystem`). */
export const hedged = (a: Prepared, w: KeyWorld) =>
  hedgedBy(a, [...w.forms, ...w.pending].map((f) => f.p), w.others.filter((o) => o.term.slotType === w.key.slotType && !w.cueNamed(o) && !foreignCode(o, w)).map((o) => o.forms));
/** [P9h5 review, GEN-B1] A term that is one code alone, of another system than the key's codes (none when the key holds no code). */
const foreignCode = (o: Other, w: KeyWorld): boolean => { const c = w.codes.size ? codeKeyOf(o.term.label) : null; return c !== null && !ownSystem(c, w); };

/** Refusal `closer_term` (book §5.3.6): another term the answer names, or is no farther from than
 *  from the key (within a third of its letters), while the key does not stand in it exactly — a
 *  typo-close key never shields another term („Kovariate“ for Kovarianz, P7 review SPEC-01). [P9h4, SYS-4] Nor amid his cue's
 *  words (`keyAmidCue`); without a word of ≥ 3 letters only exactly (run 9 gave „A“, „B“, „↑“ the „D“ of „rhesuspositiv“). [P9h5,
 *  SYS10-2] Never the key's own unit, class or sub-unit (`ownTermsFor`: run 10's L19); the key is as near as its words his cue does
 *  not echo (`withoutCueWords`: L21's „abhängig“ is no nearer „unabhängig“). [P9h5, X1] Never a term that is only part of a key form
 *  (`KeyWorld.partial`: run 11's L31 „DSM-5“ for „DSM-5-System“); [P9h5, X12] never a term with another code than his `codes` when a
 *  key form holds his („somatoforme Schmerzstörung (F45.4)“ was a closer term to „… (F45.3)“). `final` (`KeyWorld.finalOf`): of the
 *  nearest terms a code-final one is named first (run 10's „latente Variable“ for „manifest“ named „Variable“, the sibling's
 *  unit „Latente Variable“ as near) — [P9h6] final for his readings (`codeFinal`'s sibling half reads them). */
export function closerTerm(a: Prepared, readings: Reading[], w: KeyWorld, codes: readonly string[] = []): { o: Other; final: boolean } | null {
  if (!w.others.length) return null;
  const windows = windowIndex(a.tokens);
  if (bestSpan(windows, a.tokens.length, w.forms.map((f) => f.p))?.edits === 0 || keyAmidCue(a, w.forms.map((f) => f.p), w.cue)) return null;
  const pick = (o: Other | undefined) => (o ? { o, final: w.finalOf(o, readings) } : null);
  if (!wordsOf(a).some((t) => /[a-z]{3}/.test(t))) return pick(w.others.find((o) => o.forms.some((f) => f.compact === a.compact)));
  const cueWords = cueWordsOf(w.cue), asked = w.forms.flatMap((f) => { const p = withoutCueWords(f.p, cueWords); return p ? [{ ...f, p }] : []; });
  const dKey = minOf(readings.flatMap((r) => [...w.forms, ...asked].filter((f) => meets(r, f)).map((f) => [r, f] as const)), ([r, f]) => editDistance(r.p.fold, f.p.fold)) ?? Infinity;
  if (dKey === 0) return null;
  // [P9h5, X1] his answer is a code-final term's „X (Y)“ name exactly („Hypochondrische Störung“: the member „… (F45.2)“)
  const short = w.others.find((o) => termWorld(o.term).shorts.some((p) => readings.some((r) => r.p.compact === p.compact)) && w.finalOf(o, readings));
  if (short) return { o: short, final: true };
  const own = ownTermsFor(a, w.forms.filter((f) => !f.headless).map((f) => f.p), w.others.map((o) => o.forms), w.cue);
  const partial = (o: Other) => o.forms.some((p) => w.partial.some((q) => q.compact === p.compact));
  const coded = codes.some((c) => w.codes.has(c)), otherCode = (o: Other) => { const t = termWorld(o.term).codes.filter((c) => ownSystem(c, w)); return t.length > 0 && !t.some((c) => codes.includes(c)); };
  const near: { o: Other; d: number }[] = [];
  for (const o of w.others) {
    if (own?.(o.forms) || partial(o) || (coded && otherCode(o))) continue;
    const d = minOf(o.forms, (f) => {
      const cap = Math.min(dKey, Math.max(1, Math.floor(f.fold.length / 3)));
      return Math.min(findForm(windows, a.tokens.length, f)?.edits ?? Infinity,
        minOf(readings, (r) => { const x = editDistance(r.p.fold, f.fold, cap); return x <= cap ? x : null; }) ?? Infinity);
    }) ?? Infinity;
    if (d <= dKey) near.push({ o, d });
  }
  const dMin = Math.min(...near.map((x) => x.d)), ties = near.filter((x) => x.d === dMin).map((x) => x.o);
  return pick(ties.find((o) => w.finalOf(o, readings)) ?? ties[0]);
}
