/**
 * The ONE text normaliser of the Konzept-Lernen team engine (book §5.2.2, D12): page text and
 * every model or student string pass through `normalizeDe` before code compares them, so an
 * anchor, a slot, a quote and an answer meet in one spelling. Plus the token helpers built on it
 * (tokens, numbers, comparisons, skeleton and its word-edge spans, the signal key a skeleton match
 * must keep, compact form, articles, phonetic fold, transliteration fold), the
 * edit distance, the word-trigram Jaccard, the lexicon-entry matcher of `concept-lexicon.ts` and
 * the text signals (direction, negation, cause) and token-level minimal-pair rules (contrast
 * morphemes, confusable terms, inflection) that the anchor checks, the item checks and the answer
 * matcher share.
 *
 * Raw text goes into `normalizeDe`, `stripQuotes`, `signalsOf`, `trigramSimilarity` and
 * `editDistance`; every other helper expects `normalizeDe` output. Normalise raw text exactly once:
 * `normalizeDe` is idempotent except for a decimal comma with three decimals („1,960“ → „1.960“,
 * which a second pass reads as German thousands → „1960“).
 *
 * Pure: imports only the word lists; `src/lib/concepts` never value-imports quiz (D67), so
 * `trigramSimilarity` is a byte-for-byte copy of `src/lib/quiz/concept-questions.ts ›
 * trigramJaccard` (the `conceptanchor` suite pins them equal).
 */
import {
  ARROW, ARTICLES, CAUSAL, CONFUSABLE_SEED, CONTRAST_PAIRS, CORRELATIONAL, DIRECTION_DOWN, DIRECTION_UP, NEGATION, NO_DIRECTION, STOPWORDS,
  TRANSLITERATIONS,
} from "@/lib/concepts/concept-lexicon";

/* ── normalizeDe ───────────────────────────────────────────────────────────────────────── */

export interface NormalizeOptions {
  /** Keep line breaks: one "\n" between non-empty lines (line-scoped checks: framing, headings). */
  keepLines?: boolean;
  /** Step 10 (`normalizeNumbers`); default on. */
  numbers?: boolean;
}

/** A thin, narrow or no-break space inside a digit group („10 000“) — joined before NFKC turns
 *  it into a plain space that no longer tells a thousands group from two numbers. */
const THIN_THOUSANDS = /(\d)[\u00A0\u2007\u2009\u200A\u202F](?=\d{3}(?!\d))/g;
const INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF]/g;
const LINE_HYPHEN = /([a-zäöüß])[-\u2010\u2011][^\S\n]*\n\s*([a-zäöüß])/g;
const DASHES = /[\u2010-\u2015\u2212]/g;
/** → ⇒ ➔ ➜ ⟶ ↦ and ASCII -> (the slides' arrows); ⟹ and => are the fat arrow. The spaces before an arrow or a comparison are
 *  step 7's: a leading `[^\S\n]*` was quadratic on a run of them (P14 last review SEC-FIN-04). The trailing run stays in the
 *  match (linear: it starts at the token) — it swallows a lone \r, U+2028 or U+2029 after the token, so BULLETS sees no new
 *  line there and the output is byte-equal to 684c227's. */
const ARROWS = /(?:[\u2192\u2794\u279C\u27F6\u21A6]|-{1,2}>)[^\S\n]*/g;
const FAT_ARROWS = /(?:[\u21D2\u27F9]|={1,2}>)[^\S\n]*/g;
const QUOTES = /[\u201E\u201C\u201D\u201F\u00AB\u00BB\u2039\u203A\u201A\u2018\u2019\u201B\u2032\u2033"']/g;
/** A bullet glyph at line start („-“ only before a space: „-0,5“ stays a number). */
const BULLETS = /^[^\S\n]*(?:[•▪◦‣●○■□·∙*▸►▶➢◆◇❖✓✔]+|-(?=\s))[^\S\n]*/gm;
const UMLAUTS: Record<string, string> = { "ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss" };
/** Greek letters spelled out, so „α-Fehler“ = „Alpha-Fehler“ and „χ²“ = „Chi²“ (statistics). */
const GREEK: Record<string, string> = {
  "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "ε": "epsilon", "ζ": "zeta", "η": "eta", "θ": "theta",
  "ι": "iota", "κ": "kappa", "λ": "lambda", "μ": "mu", "ν": "nu", "ξ": "xi", "ο": "omikron", "π": "pi", "ρ": "rho",
  "σ": "sigma", "ς": "sigma", "τ": "tau", "υ": "ypsilon", "φ": "phi", "χ": "chi", "ψ": "psi", "ω": "omega",
};
/**
 * Comparison signs as stable tokens (P4 review RULES-01, a deviation from book §5.2.2 step 9): the
 * NFD of step 9 would turn „≠“ into „=“ and „≮“ into „<“, so „H1: μ1 ≠ μ2“ would read as H0. A
 * negated sign is written as what it means (≮ = ≥, ≰ = >).
 */
const COMPARISON_SIGNS: readonly [RegExp, string][] = [
  [/[\u2260\u2262]/g, " != "], [/[\u2264\u2266\u2A7D]/g, " <= "], [/[\u2265\u2267\u2A7E]/g, " >= "],
  [/\u226E/g, " >= "], [/\u226F/g, " <= "], [/\u2270/g, " > "], [/\u2271/g, " < "],
];
/** An ASCII comparison, spaced as its own token — never the „>“ of an arrow („->“, „=>“) nor the
 *  „<“ of „<-“ („< -0.5“ is one). */
const ASCII_COMPARISON = /(<=|>=|!=|<(?!=|-+(?![\d.]))|(?<![-=<>!])>)[^\S\n]*/g;
/** The sum sign is no standard deviation: Σ and ∑ read „summe“, σ stays „sigma“. */
const SUM_SIGN = /[\u03A3\u2211]/g;
/** A statistic's bar or hat over a consonant, y or a Greek letter carries meaning (x̄ „xquer“ is
 *  the mean, ŷ „ydach“ the prediction, σ̂ an estimate); over a vowel it is an accent and goes. */
const STAT_MARK = /([b-df-hj-np-tv-z\u03B1-\u03C9])([\u0304\u0302])/g;

/**
 * Normalises German (and English) text for comparison, in order: (0) digit groups joined across
 * thin spaces; (1) NFKC (ligatures, full-width, superscript digits); (2) soft hyphen and
 * zero-width characters deleted; (3) a line-end hyphen between lower-case letters healed;
 * (4) every dash → „-“, arrows → „ -> “ (fat arrows „ => “), ⬆ ⬇ → ↑ ↓, comparison signs as spaced
 * tokens („≠“ → „ != “, „≤“ → „ <= “, „≥“ → „ >= “, „<“ and „>“ kept), Σ → „summe“; (5) quotes and
 * primes deleted; (6) bullet glyphs at line start deleted; (7) whitespace collapsed (lines kept
 * with `keepLines`), trimmed; (8) lower case (de); (9) ä ö ü ß → ae oe ue ss, a statistic's bar or
 * hat kept as „quer“/„dach“ (x̄ → „xquer“, ŷ → „ydach“), Greek letters spelled out, remaining
 * diacritics stripped; (10) `normalizeNumbers`.
 */
export function normalizeDe(s: string, opts: NormalizeOptions = {}): string {
  let t = (s ?? "").replace(THIN_THOUSANDS, "$1").normalize("NFKC").replace(INVISIBLE, "");
  for (const [re, token] of COMPARISON_SIGNS) t = t.replace(re, token);
  t = t.replace(LINE_HYPHEN, "$1$2")
    .replace(DASHES, "-")
    .replace(ARROWS, " -> ")
    .replace(FAT_ARROWS, " => ")
    .replace(ASCII_COMPARISON, " $1 ")
    .replace(SUM_SIGN, " summe ")
    .replace(/\u2B06/g, "↑").replace(/\u2B07/g, "↓")
    .replace(QUOTES, "")
    .replace(BULLETS, "");
  t = opts.keepLines
    ? t.split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n")
    : t.replace(/\s+/g, " ").trim();
  t = t.toLocaleLowerCase("de")
    .replace(/[äöüß]/g, (c) => UMLAUTS[c])
    .normalize("NFD")
    .replace(STAT_MARK, (_, base: string, mark: string) => base + (mark === "\u0304" ? "quer" : "dach"))
    .replace(/[α-ω]/g, (c) => GREEK[c] ?? c)
    .replace(/[\u0300-\u036F]/g, "");
  return opts.numbers === false ? t : normalizeNumbers(t);
}

/**
 * Numbers in one spelling (German material): thousands dots removed („10.000“ → „10000“, never
 * after a leading 0); decimal comma → point („0,91“ → „0.91“); a leading-dot or leading-comma
 * decimal gets its 0 („= .05“, „r = ,91“ → „= 0.05“, „r = 0.91“); „bis“/"to" between numbers
 * and a spaced dash become a range („7 bis 11“ = „7 – 11“ = „7-11“); „Prozent“/"percent" → „%“,
 * written „30 %“. Input: lower case.
 */
export function normalizeNumbers(s: string): string {
  return s
    .replace(/(?<![\d.,])[1-9]\d{0,2}(?:\.\d{3})+(?!\d|\.\d)/g, (m) => m.replace(/\./g, ""))
    .replace(/(\d),(?=\d)/g, "$1.")
    .replace(/(?<![0-9a-z])[.,](?=\d)/g, "0.")
    .replace(/(\d) ?\b(?:bis|to)\b ?(?=-?\d)/g, "$1-")
    .replace(/(\d) ?- ?(?=\d)/g, "$1-")
    .replace(/\b(?:prozent|percent)\b/g, "%")
    .replace(/(\d) ?%/g, "$1 %");
}

/* ── quotes and phrases ────────────────────────────────────────────────────────────────── */

const OPEN_QUOTES = "„“”\"‚‘’'«»‹›";
/** One pair of surrounding quotes removed (the prompts enclose ANCHOR and QUOTE in „…“). Raw text. */
export function stripQuotes(s: string): string {
  const t = (s ?? "").trim();
  return t.length >= 2 && OPEN_QUOTES.includes(t[0]) && OPEN_QUOTES.includes(t[t.length - 1]) ? t.slice(1, -1).trim() : t;
}

const ALNUM = /[a-z0-9]/;
/** A normalised substring on word boundaries („varianz ist …“ is not found inside „kovarianz ist …“). */
export function hasPhrase(hay: string, needle: string): boolean {
  if (!needle) return false;
  const l = ALNUM.test(needle[0]);
  const r = ALNUM.test(needle[needle.length - 1]);
  for (let i = hay.indexOf(needle); i >= 0; i = hay.indexOf(needle, i + 1)) {
    if (!(l && ALNUM.test(hay[i - 1] ?? "")) && !(r && ALNUM.test(hay[i + needle.length] ?? ""))) return true;
  }
  return false;
}

/* ── similarity and distance ───────────────────────────────────────────────────────────── */

const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);

/** Word-trigram Jaccard similarity of two texts (0…1): the rule of
 *  `src/lib/quiz/concept-questions.ts › trigramJaccard`, copied (D67). Raw text in. */
export function trigramSimilarity(a: string, b: string): number {
  const grams = (s: string) => {
    const w = words(s);
    const out = new Set<string>();
    for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
    return out;
  };
  const x = grams(a);
  const y = grams(b);
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const g of x) if (y.has(g)) inter++;
  return inter / (x.size + y.size - inter);
}

/** Optimal-string-alignment distance (Damerau-Levenshtein with adjacent transpositions); stops
 *  early and returns `max + 1` once the distance must exceed `max`. */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2: number[] = [];
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, prev2[j - 2] + 1);
      cur.push(d);
      rowMin = Math.min(rowMin, d);
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

/* ── tokens, numbers, forms ────────────────────────────────────────────────────────────── */

/** Letters and digits only: the match of last resort („Hippocampus-Formation (HF)“ →
 *  „hippocampusformationhf“). */
export function skeletonOf(s: string): string {
  return s.replace(/[^a-z0-9]/g, "");
}

/** The comparison operators `normalizeDe` keeps as tokens (P4 review RULES-01). */
export const COMPARISON_OPERATORS: ReadonlySet<string> = new Set(["<", ">", "<=", ">=", "!="]);
/** An arrow is no token (the lexicon class `ARROW` reads it from the text); „<-0.5“ is no arrow. */
const ARROW_SIGN = /(?:-{1,2}|={1,2})>|<-{1,2}(?![\d.])/g;

/**
 * The words of a normalised text, split on everything but `[a-z0-9.%↑↓-]`: a signed decimal
 * („-0.5“) or a range („7-11“) stays one token, a hyphenated compound too („a-nicht-b“);
 * „%“, „↑“, „↓“ and the comparison operators („<“, „>“, „<=“, „>=“, „!=“) are tokens of their own;
 * arrows are none; dots and dashes at a token's edge are dropped.
 */
export function tokensOf(s: string): string[] {
  const out: string[] = [];
  for (const piece of s.replace(ARROW_SIGN, " ").replace(/(<=|>=|!=|[<>%↑↓])/g, " $1 ").split(/\s+/)) {
    if (COMPARISON_OPERATORS.has(piece)) { out.push(piece); continue; }
    for (const raw of piece.split(/[^a-z0-9.%↑↓-]+/)) {
      let t = raw.replace(/^\.+/, "").replace(/[.-]+$/, "");
      if (!/^-\d/.test(t)) t = t.replace(/^-+/, "");
      if (t && /[a-z0-9%↑↓]/.test(t)) out.push(t);
    }
  }
  return out;
}

/** Tokens without the function words of `STOPWORDS` and without comparison operators (numbers stay). */
export function contentTokens(s: string): string[] {
  return tokensOf(s).filter((t) => !STOPWORDS.has(t) && !COMPARISON_OPERATORS.has(t));
}

/** One comparison of a normalised text with the tokens on either side („p < 0.05“ → <, p, 0.05). */
export interface Comparison { op: string; left: string | null; right: string | null }

/** The comparisons a normalised text states, in text order. */
export function comparisonsOf(s: string): Comparison[] {
  const tokens = tokensOf(s);
  return tokens.flatMap((t, i) => (COMPARISON_OPERATORS.has(t) ? [{ op: t, left: tokens[i - 1] ?? null, right: tokens[i + 1] ?? null }] : []));
}

/**
 * What a match below `exact` must print exactly like the anchor beside its letters (P4 review C02):
 * the numbers by value (sign and decimal point included), the comparison operators, %, ↑ ↓ and the
 * arrows. A skeleton drops all of these, so „p < .05“ and „p > .05“ share one skeleton.
 */
export function signalKey(s: string): string {
  const signs = tokensOf(s).filter((t) => COMPARISON_OPERATORS.has(t) || t === "%" || t === "↑" || t === "↓");
  return JSON.stringify([numbersOf(s), signs, (s.match(ARROW_SIGN) ?? []).length]);
}

/** A word edge in a normalised text at `i` (the gap before char i): not inside a word, and not
 *  inside a decimal („0.05“ is one word here). */
function wordEdge(s: string, i: number): boolean {
  const alnum = (c: string | undefined) => !!c && /[a-z0-9]/.test(c);
  if (!alnum(s[i - 1]) || !alnum(s[i])) {
    const dot = s[i - 1] === "." ? i - 1 : s[i] === "." ? i : -1;
    return !(dot >= 0 && /\d/.test(s[dot - 1] ?? "") && /\d/.test(s[dot + 1] ?? ""));
  }
  return false;
}

/**
 * Where a skeleton (`skeletonOf`) stands in a normalised text on word edges: the matched spans of
 * the text, in order. „abhaengige variable“ is not found inside „unabhaengige variable“, nor
 * „varianz“ inside „kovarianz“ (P4 review C02).
 */
export function skeletonSpans(s: string, skel: string): string[] {
  if (!skel) return [];
  const at: number[] = [];
  let flat = "";
  for (let i = 0; i < s.length; i++) if (/[a-z0-9]/.test(s[i])) { at.push(i); flat += s[i]; }
  const out: string[] = [];
  for (let k = flat.indexOf(skel); k >= 0; k = flat.indexOf(skel, k + 1)) {
    const start = at[k], end = at[k + skel.length - 1] + 1;
    if (wordEdge(s, start) && wordEdge(s, end)) out.push(s.slice(start, end));
  }
  return out;
}

const NUMBER_RE = /(?<![a-z0-9.])-?\d+(?:\.\d+)?/g;

/** The numbers of a normalised text by value („0.50“ → "0.5"); a range yields both ends („7-11“
 *  → 7, 11), a sign only when no digit precedes the dash. */
export function numbersOf(s: string): string[] {
  return [...s.matchAll(NUMBER_RE)].map((m) => String(Number(m[0])));
}

/** True for a token that is only a number („0.91“, „-3“, „7-11“). */
export function isNumberToken(t: string): boolean {
  return /^-?\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?$/.test(t);
}

/** Spaces and hyphens removed: „hippocampus-formation“ = „hippocampusformation“. */
export function compactForm(s: string): string {
  return s.replace(/[\s-]+/g, "");
}

const LEADING_ARTICLES = new RegExp(`^(?:(?:${ARTICLES.join("|")}) )+(?!(?:priori|posteriori|fortiori)\\b)`);

/** Leading articles removed („die stichprobe“ → „stichprobe“; „a priori“ stays); never to nothing. */
export function stripLeading(s: string): string {
  const out = s.replace(LEADING_ARTICLES, "");
  return out || s;
}

/**
 * A spelling-insensitive form for distances only (never stored, never shown): c before a/o/u/l/r
 * → k, before e/i/y → z; ph → f; th → t; sky → ski; y → i; w → v; doubled consonants single.
 * „kortisol“ = „cortisol“, „pawlow“ = „pavlov“, „kalzium“ = „calcium“.
 */
export function phoneticFold(s: string): string {
  return s
    .replace(/ph/g, "f").replace(/th/g, "t")
    .replace(/c(?=[aoulr])/g, "k").replace(/c(?=[eiy])/g, "z")
    .replace(/sky/g, "ski").replace(/y/g, "i").replace(/w/g, "v")
    .replace(/([b-df-hj-np-tv-z])\1+/g, "$1");
}

const TRANSLIT = new Map<string, string>(TRANSLITERATIONS.flatMap((group) => group.map((spelling) => [spelling, group[0]] as [string, string])));

/** One spelling per transliterated name („pavlov“ → „pawlow“); other tokens unchanged. */
export function foldTransliteration(token: string): string {
  return TRANSLIT.get(token) ?? token;
}

/* ── lexicon entries (syntax: concept-lexicon.ts header) ───────────────────────────────── */

/** Words a separable particle may stand after its verb („löst … aus“). */
const GAP_WORDS = 8;
const EDGE = "[a-z0-9]";
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function wordPattern(word: string): string {
  const star = word.endsWith("*");
  const body = star ? word.slice(0, -1) : word;
  const core = body.split("-").map(escapeRe).join(" ?- ?");
  const left = /^[a-z0-9]/.test(body) ? `(?<!${EDGE})` : "";
  const right = star ? `${EDGE}*(?!${EDGE})` : /[a-z0-9]$/.test(body) ? `(?!${EDGE})` : "";
  return left + core + right;
}

function entryPattern(entry: string): string {
  return entry.split("|").map((alt) => alt.split(" ... ")
    .map((chunk) => chunk.split(" ").map(wordPattern).join(" "))
    .join(`(?: [^\\s.;!?]+){0,${GAP_WORDS}} `)).join("|");
}

const entryCache = new Map<string, RegExp>();
function entryRe(entry: string): RegExp {
  let re = entryCache.get(entry);
  if (!re) {
    re = new RegExp(entryPattern(entry), "g");
    entryCache.set(entry, re);
  }
  return re;
}

/** One match of a lexicon entry in a normalised text. */
export interface EntryHit { entry: string; text: string; at: number }

/** Every match of the list's entries in a normalised text, in text order. */
export function findEntries(s: string, entries: readonly string[]): EntryHit[] {
  const out: EntryHit[] = [];
  for (const entry of entries) for (const m of s.matchAll(entryRe(entry))) out.push({ entry, text: m[0], at: m.index ?? 0 });
  return out.sort((x, y) => x.at - y.at);
}

/** Does any entry of the list occur in the normalised text? */
export function hasEntry(s: string, entries: readonly string[]): boolean {
  return entries.some((entry) => s.search(entryRe(entry)) >= 0);
}

/** The text with every match of the list's entries blanked to a space. */
export function stripEntries(s: string, entries: readonly string[]): string {
  let out = s;
  for (const entry of entries) out = out.replace(entryRe(entry), " ");
  return out.replace(/\s+/g, " ").trim();
}

/** Is this single token (a whole word) an entry of the list? */
export function isEntryWord(token: string, entries: readonly string[]): boolean {
  return findEntries(token, entries).some((h) => h.text === token);
}

/* ── minimal pairs: contrast morphemes and confusable terms ────────────────────────────── */

/** Tokens plus the parts of hyphenated ones („a-nicht-b“ → a, nicht, b). */
export function withParts(tokens: readonly string[]): string[] {
  return tokens.flatMap((t) => (t.includes("-") ? [t, ...t.split("-").filter(Boolean)] : [t]));
}

/** Both sides of every contrast pair, longest morpheme first (parasympath before sympath). */
const MORPHEMES = CONTRAST_PAIRS.flatMap(([x, y]) => [{ m: x, other: y }, { m: y, other: x }]).sort((p, q) => q.m.length - p.m.length);

/** A morpheme shorter than this („cs“, „ur“, „pro“, „vor“) is letters inside a longer word
 *  („Ausreißer“, „Struktur“, „Stichprobe“): for `hasContrastMorpheme` it counts only as a whole
 *  token or hyphen part (P4 review RULES-03). */
const WHOLE_PART_BELOW = 4;

/** Does the token hold a `CONTRAST_PAIRS` morpheme (then no fuzzy edit may touch it)? A short
 *  morpheme only as the whole token or a whole hyphen part („cs-us-intervall“). */
export function hasContrastMorpheme(token: string): boolean {
  const parts = token.split("-");
  return MORPHEMES.some((h) => (h.m.length < WHOLE_PART_BELOW ? parts.includes(h.m) : token.includes(h.m)));
}

/** Contrast morphemes in a token; a shorter morpheme inside a longer one's match is skipped. */
function morphemeHits(token: string): { at: number; m: string; other: string }[] {
  const out: { at: number; m: string; other: string }[] = [];
  for (const h of MORPHEMES) {
    for (let i = token.indexOf(h.m); i >= 0; i = token.indexOf(h.m, i + 1)) {
      const end = i + h.m.length;
      if (!out.some((o) => o.m.length > h.m.length && i < o.at + o.m.length && end > o.at)) out.push({ at: i, ...h });
    }
  }
  return out;
}

/** Word endings that belong together after a swapped morpheme: two inflection endings („-er“/„-en“),
 *  one extending the other („-isch“/„-ische“), or a shared suffix („-ilität“/„-ität“). */
function alignTail(v: string, w: string): boolean {
  if (v === w || (v.length <= 3 && w.length <= 3)) return true;
  if ((v.startsWith(w) || w.startsWith(v)) && Math.abs(v.length - w.length) <= 3) return true;
  let k = 0;
  while (k < v.length && k < w.length && v[v.length - 1 - k] === w[w.length - 1 - k]) k++;
  return k >= 3 && k >= Math.min(v.length, w.length) - 2;
}

/** [P9f, the fourth live run's R5] Contrast pairs whose members are prepositions as whole tokens: „für“ also means
 *  'about' or 'applies to' („welche Regel gilt für die Antikörperbildung?“) and „gegen“ 'directed at' („Agglutinine
 *  gegen … Agglutinogene“), so the two contrast only in one frame — after the same word, inflected too („spricht
 *  für“ / „sprechen gegen“, "evidence for" / "evidence against"), or both opening their list. Normalised. */
const FRAMED_PAIRS: ReadonlySet<string> = new Set(["fuer", "gegen", "for", "against"]);
/** The words a token stands right after in a token list (a hyphen compound read by its last part; "" opens it). */
function framesOf(tokens: readonly string[], t: string): Set<string> {
  const out = new Set<string>();
  tokens.forEach((x, i) => { if (x === t) out.add(i ? tokens[i - 1].split("-").filter(Boolean).at(-1) ?? "" : ""); });
  return out;
}

/** Token pairs [x, y] of two normalised token lists: x only in the first, y only in the second,
 *  y = x with one contrast morpheme swapped for its partner („einseitig“/„zweiseitige“). [P9f] Two
 *  prepositions of a pair (`FRAMED_PAIRS`) count only in one frame (`framesOf`); inside a longer word
 *  („dafür“/„dagegen“) the morpheme counts as before. */
export function contrastPairs(xs: readonly string[], ys: readonly string[]): [string, string][] {
  const xset = new Set(xs);
  const yset = new Set(ys);
  const out: [string, string][] = [];
  const framed = (x: string, y: string) => !FRAMED_PAIRS.has(x) || !FRAMED_PAIRS.has(y)
    || [...framesOf(xs, x)].some((w) => [...framesOf(ys, y)].some((v) => v === w || (!!v && !!w && stemMatch(v, w))));
  for (const x of xset) {
    if (yset.has(x)) continue;
    for (const h of morphemeHits(x)) {
      const head = x.slice(0, h.at) + h.other;
      const tail = x.slice(h.at + h.m.length);
      for (const y of yset) if (!xset.has(y) && y.startsWith(head) && alignTail(tail, y.slice(head.length)) && framed(x, y)) out.push([x, y]);
    }
  }
  return out;
}

/** Normalised seed term → its `CONFUSABLE_SEED` group indices. */
const SEED_GROUPS = new Map<string, number[]>();
Object.values(CONFUSABLE_SEED).flat().forEach((group, g) => {
  for (const term of group) {
    const key = normalizeDe(term);
    SEED_GROUPS.set(key, [...(SEED_GROUPS.get(key) ?? []), g]);
  }
});

/** Two different normalised terms of one `CONFUSABLE_SEED` group (Cortisol/Cortison): a minimal
 *  pair, never a typo or an inflection. */
export function confusablePair(a: string, b: string): boolean {
  const ga = SEED_GROUPS.get(a);
  const gb = SEED_GROUPS.get(b);
  return !!ga && !!gb && a !== b && ga.some((g) => gb.includes(g));
}

/** The same word in another inflection: both ≥ 5 chars, common prefix ≥ max(4, shorter − 3),
 *  length difference ≤ 4 („reaktion/reaktionen“ yes, „extinktion/extingierten“ no), and neither a
 *  confusable pair nor a contrast swap. Normalised tokens in. */
export function stemMatch(t: string, a: string): boolean {
  if (t.length < 5 || a.length < 5 || Math.abs(t.length - a.length) > 4) return false;
  let k = 0;
  while (k < t.length && k < a.length && t[k] === a[k]) k++;
  return k >= Math.max(4, Math.min(t.length, a.length) - 3) && !confusablePair(t, a) && !contrastPairs([t], [a]).length;
}

/* ── text signals: direction, negation, cause ──────────────────────────────────────────── */

/** „nicht nur … sondern auch“ / "not only … but also" blanked: neither a negation nor a restriction. */
export function dropNotOnly(s: string): string {
  return s.replace(/(?<![a-z0-9])(?:nicht nur|not only)(?![a-z0-9])(?=.*?(?<![a-z0-9])(?:sondern auch|but also)(?![a-z0-9]))/g, " ");
}

/** Does the normalised text negate (a `NEGATION` word outside „nicht nur … sondern auch“)? */
export function hasNegation(s: string): boolean {
  return hasEntry(dropNotOnly(s), NEGATION);
}

/** The direction classes a normalised text states: up (steigt, erhöht, ↑ …), down (sinkt, ↓ …), both or none.
 *  [P9g] A bound („weniger als 5“) and „nicht mehr“ state none (`concept-lexicon.ts › NO_DIRECTION`). */
export function directionsOf(s: string): Set<"up" | "down"> {
  const out = new Set<"up" | "down">();
  const t = stripEntries(s, NO_DIRECTION);
  if (hasEntry(t, DIRECTION_UP)) out.add("up");
  if (hasEntry(t, DIRECTION_DOWN)) out.add("down");
  return out;
}

export interface TextSignals { up: boolean; down: boolean; negation: boolean; causal: boolean; correlational: boolean; arrow: boolean }

/** The signals of a text as the slot checks read them, for the items' cue-fidelity check (K-R5: a
 *  cue may omit, never contradict its fact). Raw text in. */
export function signalsOf(text: string): TextSignals {
  const n = normalizeDe(text);
  const dirs = directionsOf(n);
  return {
    up: dirs.has("up"), down: dirs.has("down"), negation: hasNegation(n), causal: hasEntry(n, CAUSAL),
    correlational: hasEntry(n, CORRELATIONAL), arrow: hasEntry(n, ARROW),
  };
}
