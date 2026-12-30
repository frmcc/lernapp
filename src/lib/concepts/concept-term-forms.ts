/**
 * The spelling layer of the Konzept-Lernen answer matcher (book §5.3.6; `concept-match.ts` grades
 * on it): an answer or form prepared once — `normalizeDe`, articles off, names
 * transliteration-folded, ordinals as digits („erster“ → 1), comparison signs kept as signs (only
 * „=“ is noise), no spaces or hyphens for the exact spelling, `phoneticFold` for distances — the
 * typo-class edits of `FUZZY_EDITS` (K-B7), the minimal pairs no edit may cross (contrast
 * morphemes, `CONFUSABLE_SEED`, negating prefixes) and the windows that find a form inside a longer
 * text. A trailing `OPTIONAL_HEADS` noun (own word or hyphen part) may be dropped (`headless`,
 * K-B4). [P9h4, SYS-4] A one-letter label is a word of its own — only the English article „a“ goes (`withoutArticle`) —, a
 * polarity sign after a word reads as its word („Rh-“ = „Rh negativ“, `withPolarity`), and two forms alike but for one label
 * are a minimal pair (`labelSwap`). [P9h4 review] A lone „à“ is a PDF's arrow (`textTokens`), a swap needs the key form's own
 * one-letter label, and an l for an I is a look-alike like an O for a 0 (`lookalikeLabel`). [P9h5, SYS10-13] Two edits that change a
 * word's front make another word (`frontSwap`). [P9h5] A lexicon term's prepared forms (`termEntry`) and the hedge (`hedgedBy`), moved
 * here from `concept-match.ts` along the size cap. Pure; server-side.
 */
// SECTIONS (grep "^// §"):
//   §1 forms · §2 edits · §3 minimal pairs · §4 windows
import type { LexiconTerm } from "@/lib/concepts/concept-item-types";
import { CONFUSABLE_SEED, OPTIONAL_HEADS, STOPWORDS } from "@/lib/concepts/concept-lexicon";
import {
  COMPARISON_OPERATORS, confusablePair, contrastPairs, editDistance, foldTransliteration, isNumberToken, normalizeDe, numbersOf, phoneticFold,
  stripLeading, tokensOf, withParts,
} from "@/lib/concepts/concept-normalize";

/** Edits a key token may take (K-B7): ≤ `exactUpTo` chars none; ≤ `typoUpTo` one of the typo
 *  class (transposition, doubled letter, umlaut spelled out or dropped, phonetic spelling), so
 *  Median/Medial never pass; longer `anyEdits` of any kind. Digits take none. */
export const FUZZY_EDITS = { exactUpTo: 4, typoUpTo: 8, anyEdits: 2 } as const;

// §1 forms

export interface Prepared {
  /** Normalised tokens (comparison operators among them), names transliteration-folded. */
  tokens: string[];
  /** Hyphen parts split (numbers whole), stop words and comparison operators out. */
  content: string[];
  /** The exact-match spelling: no spaces or hyphens, numbers and comparison signs kept apart. */
  compact: string;
  fold: string;
  numbers: string[];
  /** The comparison operators, in order („p < .05“ → ["<"]): a flipped or missing one is no typo. */
  signs: string[];
}
export type Span = { start: number; end: number; edits: number };

const isSign = (t: string) => COMPARISON_OPERATORS.has(t);
export const sameList = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

export function fromTokens(tokens: string[]): Prepared {
  // [P9h4, SYS-4] a one-letter token is a label (`textTokens` drops the article „a“): „Blutgruppe A“ keeps its „a“
  const content = tokens.filter((t) => !isSign(t)).flatMap((t) => (isNumberToken(t) || !t.includes("-") ? [t] : t.split("-").filter(Boolean)))
    .filter((t) => t.length === 1 || !STOPWORDS.has(t));
  const compact = tokens.map((t) => (isNumberToken(t) ? `<${t}>` : isSign(t) ? `{${t}}` : t.replace(/-/g, ""))).join("");
  return { tokens, content, compact, fold: phoneticFold(compact), numbers: numbersOf(tokens.join(" ")), signs: tokens.filter(isSign) };
}

/** Ordinal words read as their digit (C06): „Fehler erster Art“ = „Fehler 1. Art“, "second" = 2. */
const ORDINALS: ReadonlyMap<string, string> = new Map([
  ...["erst", "zweit", "dritt", "viert", "fuenft", "sechst", "siebt", "acht", "neunt", "zehnt"]
    .flatMap((stem, i) => ["e", "er", "es", "en", "em"].map((end) => [stem + end, String(i + 1)] as [string, string])),
  ...["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"].map((w, i) => [w, String(i + 1)] as [string, string]),
]);

/** [P9h4, SYS-4] Words the Latin „a“ stands before („a priori“): no article. Normalised. */
const LATIN_A: ReadonlySet<string> = new Set(["priori", "posteriori", "fortiori"]);
/** The English article „a“ before a word (the word captured), not inside a hyphen compound. */
const ARTICLE_A = /(^|[^\p{L}\p{N}-])([aA])(?=\s+(\p{L}[\p{L}-]*))/gu;

/**
 * [P9h4, SYS-4] The raw text without the English article „a“, its one-letter labels kept. Run 9's L17 keyed „Blutgruppe A“:
 * `ARTICLES`' English „a“ emptied it to „blutgruppe“, so „Blutgruppe B“ graded correct and „A“ alone wrong (statistics
 * alike: „Hypothese A“, „Stichprobe A“, „Faktor A“). An article stands before a word that is no function word („a test“);
 * a capital „A“ is one only at a clause's start („A test …“). „A“ after a word („Blutgruppe A“, „Typ A Persönlichkeit“), before
 * a function word or a mark („A und B“, „A, B“), at the end („blutgruppe a“) or in a compound („Typ-A-…“) is a label, and „a
 * priori“ stays.
 */
export function withoutArticle(raw: string): string {
  return raw.replace(ARTICLE_A, (m: string, before: string, a: string, next: string, at: number, s: string) => {
    const word = normalizeDe(next, { numbers: false });
    if (STOPWORDS.has(word) || LATIN_A.has(word)) return m;
    const prior = s.slice(0, at + before.length).replace(/[\s(\[„“"'‚‘]+$/u, "");
    return a === "A" && prior && !/[.!?:;]$/.test(prior) ? m : before;
  });
}

/** [P9h4, SYS-4] A plus right after a word or number before a space, a mark or the end („Rh+“, „CD4+“). */
const PLUS_SIGN = /([\p{L}\p{N}])\+(?=\s|[)\]},;:.!?/]|$)/gu;
/** [P9h4, SYS-4] A minus right after a word or number that ends the text, closing brackets and a final mark aside („Rh-“,
 *  „Rhesus negativ (Rh-)“) — never an elided or broken compound before more text („Prä- und Post…“, „Kurz-, Mittel- und …“,
 *  „Ein-/Ausgang“, run 7's list member „AIDS- Symptomatik“ and „Antigen-(IgG-) Antikörperkomplexe“) nor a word's hyphen. */
const MINUS_SIGN = /([\p{L}\p{N}])[-\u2010-\u2015\u2212](?=[\s)\]}.!?]*$)/gu;

/**
 * [P9h4, SYS-4] The raw text with each polarity sign as its word: „Rh-“ → „Rh negativ“, „Rh+“ → „Rh positiv“. `tokensOf`
 * drops both signs, so run 9's „Rh-“ and „Rh+“ were one form („rh“): L20's key „negativ“ graded „Rh-“ a closer term to the
 * lexicon's „rhesuspositiv“ (forms „Rh+“, „D“), and a key lending it „Rh-“ would have taken „Rh+“ too. As words, „Rh-“ is
 * „Rh negativ“ and „Rh-negativ“, and „Rh+“ its contrast pair (`concept-lexicon.ts › CONTRAST_PAIRS`).
 */
export function withPolarity(raw: string): string {
  return raw.replace(PLUS_SIGN, "$1 positiv").replace(MINUS_SIGN, "$1 negativ");
}

/** [P9h4 review, GEN-1] A lone „à“ (a space or a line's edge on both sides) is a PDF's arrow glyph: Statistik I's text layer prints
 *  „à Unabhängige Variable (UV)“, „… 30 Prozent à damit …“. Read as „→“, which `normalizeDe` and `tokensOf` drop; `normalizeDe` would
 *  fold it to „a“, a label since P9h4, and a key slot opening with it graded its own glyph-free answer a minimal pair. */
const ARROW_GLYPH = /(^|\s)[àÀ](?=\s|$)/gm;
/** [P9h4, review GEN-1] A raw text opening with an ASCII „a“/„A“ alone: a label („A und B“), never a folded diacritic. */
const LEADING_LABEL = /^[^\p{L}\p{N}]*[aA](?![\p{L}\p{N}])/u;

export function textTokens(raw: string, leading: boolean): string[] {
  const text = withPolarity(withoutArticle((raw ?? "").replace(ARROW_GLYPH, "$1→")));
  const norm = normalizeDe(text);
  // [P9h4] a leading „a“ that survived `withoutArticle` is a label („A und B“), never stripped
  return tokensOf(leading && !LEADING_LABEL.test(text) ? stripLeading(norm) : norm).map((t) => ORDINALS.get(t) ?? t.split("-").map(foldTransliteration).join("-"));
}

export const prepare = (raw: string): Prepared => fromTokens(textTokens(raw, true));
const lettersOf = (p: Prepared) => p.tokens.filter((t) => !isNumberToken(t) && !isSign(t)).join("").replace(/-/g, "");
/** [P9h4, SYS-7] A form's letters without its function words: „in 10 Jahren“ is no negating „in-“ before „Jahre“ (`minimalPair`). */
const wordLetters = (p: Prepared) => p.tokens.filter((t) => !isNumberToken(t) && !isSign(t) && !(t.length > 1 && STOPWORDS.has(t))).join("").replace(/-/g, "");
export const wordsOf = (p: Prepared) => p.content.filter((t) => !isNumberToken(t));

/** The smallest non-null value of `fn` over `items`. */
export function minOf<T>(items: readonly T[], fn: (x: T) => number | null): number | null {
  let best: number | null = null;
  for (const x of items) {
    const v = fn(x);
    if (v !== null && (best === null || v < best)) best = v;
  }
  return best;
}

const HEADS: ReadonlySet<string> = new Set(OPTIONAL_HEADS);
/** A headless form keeps at least this many letters („t-Test“ keeps its head). */
const HEADLESS_MIN = 4;

/** Without a trailing head noun standing as its own word or hyphen part („Wilcoxon-Test“ →
 *  „Wilcoxon“); a head glued into the word („Anpassungstest“) stays. */
export function headless(p: Prepared): Prepared | null {
  const last = p.tokens[p.tokens.length - 1];
  if (!last || isNumberToken(last) || isSign(last)) return null;
  const parts = last.split("-");
  const tokens = HEADS.has(last) && p.tokens.length >= 2 ? p.tokens.slice(0, -1)
    : parts.length >= 2 && HEADS.has(parts[parts.length - 1]) ? [...p.tokens.slice(0, -1), parts.slice(0, -1).join("-")] : null;
  const out = tokens && fromTokens(tokens);
  return out && lettersOf(out).length >= HEADLESS_MIN ? out : null;
}

/** A printed form, prepared (`concept-match.ts`' key and lexicon forms; `headless`: its head noun dropped). */
export interface PrintedForm { printed: string; p: Prepared; headless: boolean }

/** Printed forms, prepared once each, without an empty or repeated spelling (moved here from `concept-match.ts` in P9h5). */
export function formsOf(printed: readonly string[]): PrintedForm[] {
  const seen = new Set<string>();
  return printed.flatMap((s) => {
    const p = prepare(s);
    return p.tokens.length && !seen.has(p.compact) && seen.add(p.compact) ? [{ printed: s, p, headless: false }] : [];
  });
}

/** A term's prepared forms and the compact spellings it claims (forms and headless variants). */
const termCache = new WeakMap<LexiconTerm, { forms: Prepared[]; claims: string[] }>();

/** A lexicon term's prepared forms and claimed spellings, once per term (moved here from `concept-match.ts` in P9h5). */
export function termEntry(t: LexiconTerm): { forms: Prepared[]; claims: string[] } {
  let out = termCache.get(t);
  if (!out) {
    const forms = formsOf([t.label, ...t.forms]).map((f) => f.p);
    out = { forms, claims: forms.flatMap((p) => [p.compact, headless(p)?.compact ?? ""]).filter(Boolean) };
    termCache.set(t, out);
  }
  return out;
}

// §2 edits

type EditClass = 0 | 1 | 2;   // none · typo class · any
const classFor = (length: number): EditClass => (length <= FUZZY_EDITS.exactUpTo ? 0 : length <= FUZZY_EDITS.typoUpTo ? 1 : 2);
/** A compound written together or apart may differ from the key by this many letters. */
const COMPOUND_SLACK = 1;

/** One edit of the typo class: an adjacent transposition, a letter doubled or undoubled, or an
 *  „e“ after a/o/u (an umlaut spelled out or dropped). */
function typoEdit(a: string, b: string): boolean {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < s.length && s[i] === l[i]) i++;
  if (s.length === l.length) return i + 1 < s.length && s[i] === l[i + 1] && s[i + 1] === l[i] && s.slice(i + 2) === l.slice(i + 2);
  if (l.length - s.length !== 1 || s.slice(i) !== l.slice(i + 1)) return false;
  const c = l[i];
  return c === l[i - 1] || c === l[i + 1] || (c === "e" && /[aou]/.test(l[i - 1] ?? ""));
}

/** Edits between an answer token and a key token within `cls`, or null; a phonetic spelling is one. */
function editsWithin(a: string, k: string, cls: EditClass): number | null {
  if (a === k) return 0;
  if (!cls || /\d/.test(a) || /\d/.test(k)) return null;
  const fa = phoneticFold(a);
  const fk = phoneticFold(k);
  if (fa === fk) return 1;
  if (cls === 1) return typoEdit(a, k) || typoEdit(fa, fk) ? 1 : null;
  const d = editDistance(fa, fk, FUZZY_EDITS.anyEdits);
  return d <= FUZZY_EDITS.anyEdits ? d : null;
}

export const tokenEdits = (a: string, k: string) => editsWithin(a, k, classFor(k.length));

/** Fuzzy edits to a key form: the same comparison signs (C01), content tokens aligned in order,
 *  each within its class; a compound written apart („Varianz Analyse“) as one string in the
 *  strictest class, numbers equal, letters within `COMPOUND_SLACK` (an added word is no typo). No
 *  refusal here. */
function formEdits(a: Prepared, f: Prepared): number | null {
  if (a.compact === f.compact) return 0;
  if (!sameList(a.signs, f.signs) || !a.content.length || !f.content.length) return null;
  if (a.content.length === f.content.length) {
    let sum = 0;
    for (let i = 0; i < f.content.length; i++) {
      const e = tokenEdits(a.content[i], f.content[i]);
      if (e === null) return null;
      sum += e;
    }
    return sum;
  }
  const nums = (p: Prepared) => p.content.filter(isNumberToken).join(" ");
  const aw = wordsOf(a).join("");
  const fw = wordsOf(f);
  if (!fw.length || nums(a) !== nums(f) || Math.abs(aw.length - fw.join("").length) > COMPOUND_SLACK) return null;
  return editsWithin(aw, fw.join(""), Math.min(...fw.map((t) => classFor(t.length))) as EditClass);
}

/** Accepted as this form: equal, or within tolerance and no minimal pair of it. */
export function acceptEdits(a: Prepared, f: Prepared): number | null {
  const e = formEdits(a, f);
  return e === null || (e > 0 && minimalPair(a, f)) ? null : e;
}

// §3 minimal pairs

/** Negating prefixes before a word of ≥ 5 letters („insignifikant“, „nichtlinear“). */
const NEG_PREFIXES = ["nicht", "non", "un", "in", "a"];
const NEG_BASE_MIN = 5;

function negatedPair(x: string, y: string): boolean {
  if (!/^[a-z]+$/.test(x) || !/^[a-z]+$/.test(y)) return false;
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  return s.length >= NEG_BASE_MIN && NEG_PREFIXES.some((p) => l === p + s);
}

/** Every `CONFUSABLE_SEED` group once (disciplines share lists), as normalised letters. */
const SEED_GROUPS = [...new Set(Object.values(CONFUSABLE_SEED))].flat().map((g) => g.map((t) => normalizeDe(t).replace(/[^a-z0-9]/g, "")));
/** A seed term this long counts inside a compound; „t“ or „r“ only as a whole token. */
const SEED_IN_COMPOUND_MIN = 4;

/** One compound around two terms of one seed group („Konfidenzintervallbreite“/„Konfidenzniveaubreite“). */
function seedSwap(x: string, y: string): boolean {
  return SEED_GROUPS.some((g) => g.some((s) => s.length >= SEED_IN_COMPOUND_MIN && x.includes(s)
    && g.some((t) => t !== s && t.length >= SEED_IN_COMPOUND_MIN && y.includes(t) && x.replace(s, "") === y.replace(t, ""))));
}

/** [P9h4, SYS-4] A label: one letter, two letters that are no function word („ab“), a Roman numeral up to XII, a whole
 *  number of ≤ 3 digits. Normalised token or hyphen part. */
export function isLabel(t: string): boolean {
  return singleLabel(t) || (/^[a-z]{2}$/.test(t) && !STOPWORDS.has(t));
}
const ROMAN_LABELS = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
/** [P9h4 review, COR-4] A label of its own: one letter, a Roman numeral up to XII, a whole number of ≤ 3 digits — never two letters,
 *  which may abbreviate a word („Rh“, „Hb“, „UV“). */
const singleLabel = (t: string): boolean => /^[a-z]$/.test(t) || ROMAN_LABELS.includes(t) || /^\d{1,3}$/.test(t);
/** A label's number, Roman or Arabic („ii“ = „2“), else null. */
const labelNumber = (t: string): number | null => (ROMAN_LABELS.includes(t) ? ROMAN_LABELS.indexOf(t) + 1 : /^\d+$/.test(t) ? Number(t) : null);
/** A form's words: hyphen parts split, numbers whole, comparison signs out. */
export const labelParts = (p: Prepared): string[] => p.tokens.filter((t) => !isSign(t)).flatMap((t) => (isNumberToken(t) ? [t] : t.split("-").filter(Boolean)));
/** Do two labels name another member („a“/„b“, „a“/„ab“, „i“/„ii“, „a“/„0“)? Not one number in two spellings („i“/„1“), and two
 *  numbers are the number rule's (`concept-match-world.ts › numberRule`). */
function labelsDiffer(s: string, t: string): boolean {
  const x = labelNumber(s), y = labelNumber(t);
  return s !== t && !(x !== null && x === y) && !(/^\d+$/.test(s) && /^\d+$/.test(t));
}

/**
 * [P9h4, SYS-4] Two forms alike but for one label — `swap`: run 9's L17 „Blutgruppe B“ for „Blutgruppe A“ (graded correct,
 * one edit, while `ARTICLES` dropped the „a“), „Blutgruppe AB“, „Blutgruppe 0“, „Typ-B-…“ for „Typ-A-…“, „Stichprobe B“ for
 * „Stichprobe A“, „Hypothese B“ for „Hypothese A“; `lookalike`: the letter O for a zero („Blutgruppe O“ for „Blutgruppe 0“),
 * which only a deck-specific ACCEPT form passes (`concept-match.ts › gradeTerm` keeps it wrong, no minimal pair), [P9h4 review,
 * COR-4] an l for an I (`lookalikeLabel`); `respelled`: one number in the other numeral („Typ 1“ for „Typ I“:
 * `concept-match-frames.ts › labelAnswer`, correct); else null. Both forms hold another word of ≥ 3 letters, every other word equal.
 * [P9h4 review, COR-4] A swap's form `f` (the key's side) differs by a label of its own (`singleLabel`); the answer's two letters
 * count only holding it („AB“ for the „A“ of a letter frame): run 9's L20 graded „D negativ“, „Rhesus-D-negativ“ against the lent
 * „Rh negativ“ a minimal pair.
 */
export function labelSwap(a: Prepared, f: Prepared): "swap" | "lookalike" | "respelled" | null {
  const x = labelParts(a), y = labelParts(f);
  if (x.length !== y.length || x.length < 2) return null;
  const diff = x.flatMap((t, i) => (t === y[i] ? [] : [i]));
  if (diff.length !== 1 || !x.some((t, i) => i !== diff[0] && /[a-z]{3}/.test(t))) return null;
  const s = x[diff[0]], t = y[diff[0]];
  if (!isLabel(s) || !isLabel(t)) return null;
  if (lookalikeLabel(s, t)) return "lookalike";
  if (!labelsDiffer(s, t)) return sameLabel(s, t) ? "respelled" : null;
  return singleLabel(t) && (singleLabel(s) || s.includes(t)) ? "swap" : null;
}

/** [P9h4, SYS-4] The letter O for a zero; [P9h4 review, COR-4] an l (or a 1 among letters) for a Roman I („Typ ll“ for „Typ II“, „Achse l“
 *  for „Achse I“, „Typ-l-Fehler“) — a glyph slip, never another member: `no_match` with its override open, never a minimal pair
 *  (`concept-keyed-grade.ts › overrideAllowed` refuses that, „… kein Tippfehler“). „1“ for „I“ is the number respelled. */
export function lookalikeLabel(s: string, t: string): boolean {
  if ((s === "o" && t === "0") || (s === "0" && t === "o")) return true;
  const fold = (w: string) => w.replace(/[l1]/g, "i");
  return s !== t && !sameLabel(s, t) && fold(s) === fold(t) && ROMAN_LABELS.includes(fold(t));
}

/** [P9h4, SYS-4] Is a lone label another member's („B“, „AB“ for the trailing „A“ of „Blutgruppe A“; not „1“ for „I“)? */
export const otherLabel = (s: string, t: string): boolean => isLabel(s) && isLabel(t) && labelsDiffer(s, t);
/** [P9h4, SYS-4] One label in either spelling („a“/„a“, „ii“/„2“). */
export const sameLabel = (s: string, t: string): boolean => s === t || (labelNumber(s) !== null && labelNumber(s) === labelNumber(t));

/** [P9h5, SYS10-13] A word's front: its first letters as written, where a typo changes at most one (`frontSwap`). */
export const FRONT_LETTERS = 6;

/** [P9h5 review, FID-1] A normalised word as he may have written it: an umlaut one letter again — `normalizeDe` spells it out, so
 *  „Hüpothese“ for „Hypothese“ (an ü for a y, „ue“ against „y“) and „Stöchprobe“ for „Stichprobe“ counted two edits — and „qu“ as its
 *  sound „kw“ („kwalitativ“ for „qualitativ“). */
const writtenWord = (t: string): string => t.replace(/qu/g, "kw").replace(/ae/g, "ä").replace(/oe/g, "ö").replace(/ue/g, "ü");
/** The two spellings the front rule compares, as normalised and as written (`writtenWord`); the fewer edits win, so a pair a typo
 *  makes („operationalisierung“ without its p reads „oe…“) never counts as an umlaut. */
const spellings = (x: string, y: string): [string, string][] => [[x, y], [writtenWord(x), writtenWord(y)]];

/** [P9h5, SYS10-13] The edits between two words' fronts: their first `FRONT_LETTERS` letters as written, [P9h5 review, COR-3] cut
 *  before `phoneticFold`, whose single consonant for a doubled one let „Korrel…“, „Nullhy…“ and „Intell…“ reach their seventh letter
 *  („Imtellegenz“ for „Intelligenz“ was refused); the answer's front one letter shorter or longer, so a dropped or added letter counts
 *  once; the fewer of the two spellings (`spellings`). */
export function frontEdits(x: string, y: string): number {
  return Math.min(...spellings(x, y).flatMap(([a, b]) => {
    const fb = phoneticFold(b.slice(0, FRONT_LETTERS));
    return [-1, 0, 1].map((d) => editDistance(phoneticFold(a.slice(0, FRONT_LETTERS + d)), fb));
  }));
}

/** Does each folded word hold a letter the other lacks (counted)? Not when letters were only dropped, added or moved. */
function lettersSwapped(x: string, y: string): boolean {
  const count = new Map<string, number>();
  for (const c of x) count.set(c, (count.get(c) ?? 0) + 1);
  for (const c of y) count.set(c, (count.get(c) ?? 0) - 1);
  const d = [...count.values()];
  return d.some((n) => n > 0) && d.some((n) => n < 0);
}

/**
 * [P9h5, SYS10-13] Does the answer word `x` pass as the key word `y` only by two edits that swap letters of its front — another word,
 * never a typo? Run 10's probe graded „quantitativ“ for „qualitativ“ (and back) correct with two edits: E13's own pair, printed side by
 * side on p26 (runs 7–8's counter „Intoleranz“ for „Immuntoleranz“ drops letters only and stays as it was). One edit stays a typo
 * („qualitatv“), so do edits behind the front („Kovariate“ for „Kovarianz“, P7 review SPEC-01's lexicon-free pin), letters only dropped
 * (run 9's natural „Hämopoese“ for „Hämatopoese“) and letters only moved („Realibilität“ for „Reliabilität“). No antonym list: it would
 * be language-bound. [P9h5 review, FID-1] Two edits in both spellings (`spellings`): a German student's ü for a y, ö for an i or kw
 * for qu is one letter as written, a typo — „Hüpothese“, „Nullhüpothese“, „Stöchprobe“, „kwalitativ“ had been graded wrong with the
 * override closed.
 */
function frontSwap(x: string, y: string): boolean {
  if (!/^[a-z]+$/.test(x) || !/^[a-z]+$/.test(y) || tokenEdits(x, y) !== 2) return false;
  const folded = spellings(x, y).map(([a, b]) => [phoneticFold(a), phoneticFold(b)] as const);
  return folded.every(([a, b]) => editDistance(a, b) >= 2 && lettersSwapped(a, b)) && frontEdits(x, y) >= 2;
}

/** Refusal `minimal_pair`: a `CONTRAST_PAIRS` swap, two terms of one `CONFUSABLE_SEED` group (as
 *  tokens, phrase or inside a compound), a negating prefix, or [P9h4] a label swap (`labelSwap`), [P9h5] two edits in a word's front
 *  (`frontSwap`). Never a typo, whatever the distance. */
export function minimalPair(a: Prepared, f: Prepared): boolean {
  const A = withParts(a.tokens);
  const F = withParts(f.tokens);
  if (contrastPairs(A, F).length || contrastPairs(F, A).length || labelSwap(a, f) === "swap") return true;
  const onlyF = F.filter((t) => !A.includes(t));
  if (A.some((x) => !F.includes(x) && onlyF.some((y) => confusablePair(x, y) || seedSwap(x, y) || negatedPair(x, y) || frontSwap(x, y)))) return true;
  const la = wordLetters(a);
  const lf = wordLetters(f);
  return la !== lf && (confusablePair(a.tokens.join(" "), f.tokens.join(" ")) || seedSwap(la, lf) || negatedPair(la, lf));
}

/** Are two raw strings a minimal pair (authoring check 9 screens ACCEPT forms with it)? */
export function isMinimalPair(a: string, b: string): boolean {
  return minimalPair(prepare(a), prepare(b));
}

// §4 windows

export interface Window { start: number; end: number; p: Prepared }
/** A form this short is found in a longer text only as the whole text („t“, „r“). */
const TEXT_FORM_MIN = 3;

/** All windows of a token list of one length, prepared once per length. */
export function windowIndex(tokens: string[]): (len: number) => Window[] {
  const cache = new Map<number, Window[]>();
  return (len) => {
    if (!cache.has(len)) cache.set(len, tokens.slice(0, Math.max(0, tokens.length - len + 1)).map((_, i) => ({ start: i, end: i + len, p: fromTokens(tokens.slice(i, i + len)) })));
    return cache.get(len) ?? [];
  };
}

/** The window (fewest edits, then the shortest) of the form's length ±1 accepted as the form. */
export function findForm(windows: (len: number) => Window[], total: number, f: Prepared): Span | null {
  let best: Span | null = null;
  const k = f.tokens.length;
  for (let len = Math.max(1, k - 1); len <= Math.min(total, k + 1); len++) {
    if (f.compact.length < TEXT_FORM_MIN && len !== total) continue;
    for (const win of windows(len)) {
      if (Math.abs(win.p.compact.length - f.compact.length) > FUZZY_EDITS.anyEdits + 2 && win.p.content.length !== f.content.length) continue;
      const e = acceptEdits(win.p, f);
      if (e !== null && (!best || e < best.edits)) best = { start: win.start, end: win.end, edits: e };
    }
  }
  return best;
}

/** The best span of any of the forms in a token list (fewest edits, then the shortest). */
export function bestSpan(windows: (len: number) => Window[], total: number, forms: readonly Prepared[]): Span | null {
  let best: Span | null = null;
  for (const f of forms) {
    const s = findForm(windows, total, f);
    if (s && (!best || s.edits < best.edits || (s.edits === best.edits && s.end - s.start < best.end - best.start))) best = s;
  }
  return best;
}

/** Spans without overlaps: the key first, then the longer span. */
export function keepApart<T extends { start: number; end: number; key: boolean }>(spans: T[]): T[] {
  const kept: T[] = [];
  for (const s of [...spans].sort((x, y) => Number(y.key) - Number(x.key) || (y.end - y.start) - (x.end - x.start))) {
    if (!kept.some((k) => s.start < k.end && k.start < s.end)) kept.push(s);
  }
  return kept;
}

/** Refusal `hedge` (K-B5): ≥ 2 terms of the key's slot type named, none taken from the cue — the key's forms and the `rivals`' (each
 *  term's forms: its slot type's, his cue names none) kept apart (moved here from `concept-match.ts` along the size cap in P9h5). */
export function hedgedBy(a: Prepared, keyForms: readonly Prepared[], rivals: readonly (readonly Prepared[])[]): boolean {
  const windows = windowIndex(a.tokens);
  const k = bestSpan(windows, a.tokens.length, keyForms);
  const spans = rivals.flatMap((forms) => { const s = bestSpan(windows, a.tokens.length, forms); return s ? [{ ...s, key: false }] : []; });
  return keepApart(k ? [{ ...k, key: true }, ...spans] : spans).length >= 2;
}
