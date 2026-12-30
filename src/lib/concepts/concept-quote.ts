/**
 * Quote verification of the Konzept-Lernen team engine (docs/concepts-items.md, book §5.3.7): an
 * LLM grader credits an answer only with a span code finds in that answer, and a claim about the
 * slides only with a span code finds on the page. `verifyQuote` is the one check for both — the
 * micro and deep graders' element quotes, CORE_GAP and CONTRADICTS_PAGE, an appeal's re-marks and
 * PAGE_SUPPORT.
 *
 * Both sides pass `concept-normalize.ts › normalizeDe` (NFKC, lower case, quotes deleted, dashes
 * folded, numbers in one spelling) and keep only its tokens (`tokensOf`: punctuation dropped,
 * whitespace collapsed). The quote splits on „…“ / "..." into at most three fragments; each must
 * have two words unless the whole haystack has at most three, and each must match, in order, a
 * window of the haystack within max(1, 10 % of its length) edits. A window starts and ends on word
 * edges, so „varianz“ is never found inside „kovarianz“, and the edits may fix typos but never
 * meaning (`faithful`): numbers, comparison signs, negation, direction, cause and qualifiers stay;
 * no word turns into its contrast partner, a confusable term or its negated form („signifikant“ /
 * „insignifikant“); a word changes by a typo only, never into another word („stark“/„schwach“), and
 * only an article or copula may be added or dropped („Kovarianz“ never verifies „Varianz“, „p < 0.05“
 * never „p < 0.01“). The haystack is capped at 8,000 characters. `found` is the haystack's own
 * span: code that reads what the student wrote (the `assign` element, a closer term) reads that
 * span, never the model's copy of it.
 *
 * Pure: no model call, no DB.
 */
import { ARTICLES, NEGATING_PREFIXES } from "@/lib/concepts/concept-lexicon";
import { confusablePair, contrastPairs, directionsOf, editDistance, hasNegation, normalizeDe, signalKey, tokensOf } from "@/lib/concepts/concept-normalize";

/** The haystack (answer, transcript or page) is checked up to this many normalised characters. */
export const QUOTE_HAYSTACK_MAX = 8_000;
/** A quote with more „…“ gaps than this is not a quote. */
export const QUOTE_MAX_FRAGMENTS = 3;
/** Words a fragment needs, unless the whole haystack has at most QUOTE_SHORT_HAYSTACK_WORDS. */
export const QUOTE_MIN_FRAGMENT_WORDS = 2;
export const QUOTE_SHORT_HAYSTACK_WORDS = 3;
/** Edits a fragment may differ by: max(1, ⌊share × its normalised length⌋). */
export const QUOTE_EDIT_SHARE = 0.1;

export type QuoteFailure = "empty" | "too_many_fragments" | "fragment_too_short" | "not_found";
/** One fragment of a quote: its normalised text and the haystack span it matched (null = none). */
export interface QuoteFragment { text: string; found: string | null; edits: number | null }
export interface QuoteCheck { ok: boolean; fragments: QuoteFragment[]; failure: QuoteFailure | null }
/** A normalised haystack, prepared once when many quotes are checked against one text. */
export interface QuoteHaystack { form: string; words: number }

/** „…“, "...", and the bracketed omissions „[…]“ / „(...)“. */
const ELLIPSIS = /\s*(?:\[\s*(?:…|\.{3,})\s*\]|\(\s*(?:…|\.{3,})\s*\)|…|\.{3,})\s*/;

/** The comparison form of a text: `normalizeDe` tokens joined by one space. */
export function quoteForm(text: string): string {
  return tokensOf(normalizeDe(text ?? "")).join(" ");
}

/** The haystack's comparison form, cut at the last word edge within QUOTE_HAYSTACK_MAX. */
export function quoteHaystack(text: string): QuoteHaystack {
  const full = quoteForm(text);
  let form = full;
  if (form.length > QUOTE_HAYSTACK_MAX) {
    const cut = form.lastIndexOf(" ", QUOTE_HAYSTACK_MAX);
    form = form.slice(0, cut > 0 ? cut : QUOTE_HAYSTACK_MAX);
  }
  return { form, words: full ? full.split(" ").length : 0 };
}

const wordStart = (s: string, j: number) => j === 0 || s[j - 1] === " ";
const wordEnd = (s: string, j: number) => j === s.length || s[j] === " ";

/** A word may change by this share of its letters (at least one; words of ≤ 2 letters not at all). */
export const QUOTE_WORD_EDIT_SHARE = 0.2;
const wordAllowance = (w: string) => (w.length <= 2 ? 0 : Math.max(1, Math.floor(QUOTE_WORD_EDIT_SHARE * w.length)));
/** The only words a fuzzy quote may add or drop: articles, copulas, „dass“, „es“, „sich“ — never a
 *  separable particle („nimmt … zu“), a preposition, a qualifier or a negation. */
const DROPPABLE: ReadonlySet<string> = new Set([
  ...ARTICLES, "ist", "sind", "war", "waren", "wird", "werden", "wurde", "wurden", "dass", "es", "sich", "is", "are", "was", "were", "that", "it",
]);
/** A negating prefix is at least this far from the word it negates („in“ + „signifikant“). */
const NEGATED_BASE_MIN = 5;

/** One word is the other with a negating prefix („insignifikant“, „unwahrscheinlich“,
 *  „asymmetrisch“, „ungleich“; „a“ before ≥ 6 letters, „an“ before a vowel). */
function negatedWord(x: string, y: string): boolean {
  const [s, l] = x.length < y.length ? [x, y] : [y, x];
  if (s.length < NEGATED_BASE_MIN || !l.endsWith(s)) return false;
  const p = l.slice(0, l.length - s.length).replace(/-$/, "");
  return NEGATING_PREFIXES.includes(p) && (p !== "a" || s.length >= 6) && (p !== "an" || /^[aeiou]/.test(s));
}

/** Each text states a direction the other does not („nimmt … zu“ / „nimmt … ab“); a direction word
 *  lost to a typo on one side is the word check's to judge. */
function opposedDirections(a: string, b: string): boolean {
  const x = directionsOf(a), y = directionsOf(b);
  return [...x].some((d) => !y.has(d)) && [...y].some((d) => !x.has(d));
}

/** The cheapest word alignment of two texts, as its operations: a word kept or changed (`sub`),
 *  dropped from the quote (`del`), added in the window (`ins`), or two written as one (`join`). */
type WordOp = { op: "sub" | "del" | "ins" | "join"; a: string; b: string };
function alignWords(a: readonly string[], b: readonly string[]): WordOp[] {
  const INF = Number.MAX_SAFE_INTEGER;
  const cost = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(INF));
  const from = Array.from({ length: a.length + 1 }, () => new Array<WordOp | null>(b.length + 1).fill(null));
  const back = Array.from({ length: a.length + 1 }, () => new Array<[number, number]>(b.length + 1).fill([0, 0]));
  cost[0][0] = 0;
  const relax = (i: number, j: number, pi: number, pj: number, c: number, op: WordOp) => {
    if (cost[pi][pj] + c < cost[i][j]) { cost[i][j] = cost[pi][pj] + c; from[i][j] = op; back[i][j] = [pi, pj]; }
  };
  for (let i = 0; i <= a.length; i++) {
    for (let j = 0; j <= b.length; j++) {
      if (i && j) relax(i, j, i - 1, j - 1, editDistance(a[i - 1], b[j - 1]), { op: "sub", a: a[i - 1], b: b[j - 1] });
      if (i) relax(i, j, i - 1, j, a[i - 1].length + 1, { op: "del", a: a[i - 1], b: "" });
      if (j) relax(i, j, i, j - 1, b[j - 1].length + 1, { op: "ins", a: "", b: b[j - 1] });
      if (i > 1 && j) relax(i, j, i - 2, j - 1, editDistance(a[i - 2] + a[i - 1], b[j - 1]) + 1, { op: "join", a: a[i - 2] + a[i - 1], b: b[j - 1] });
      if (i && j > 1) relax(i, j, i - 1, j - 2, editDistance(a[i - 1], b[j - 2] + b[j - 1]) + 1, { op: "join", a: a[i - 1], b: b[j - 2] + b[j - 1] });
    }
  }
  const ops: WordOp[] = [];
  for (let i = a.length, j = b.length; i || j;) {
    const op = from[i][j];
    if (!op) break;
    ops.push(op);
    [i, j] = back[i][j];
  }
  return ops.reverse();
}

/**
 * A fuzzy match keeps the quote's meaning (P7 review C03): the same numbers, comparison signs and %
 * (`signalKey`) and negation, no opposed direction; no token swapped for its contrast partner
 * (`contrastPairs`), a confusable term (`confusablePair`) or its negated form; word by word
 * (`alignWords`) a word changes by a typo at most (`wordAllowance`: never „stark“ → „schwach“,
 * „zu“ → „ab“), and only an article, copula or the like (`DROPPABLE`) is added or dropped. An exact
 * match is faithful by definition.
 */
function faithful(frag: string, found: string, edits: number): boolean {
  if (edits === 0) return true;
  if (signalKey(frag) !== signalKey(found) || hasNegation(frag) !== hasNegation(found) || opposedDirections(frag, found)) return false;
  const a = frag.split(" "), b = found.split(" ");
  if (contrastPairs(a, b).length || contrastPairs(b, a).length) return false;
  const onlyA = a.filter((t) => !b.includes(t)), onlyB = b.filter((t) => !a.includes(t));
  if (onlyA.some((x) => onlyB.some((y) => confusablePair(x, y) || negatedWord(x, y)))) return false;
  return alignWords(a, b).every(({ op, a: x, b: y }) => {
    if (op === "del") return DROPPABLE.has(x);
    if (op === "ins") return DROPPABLE.has(y);
    return x === y || (!negatedWord(x, y) && editDistance(x, y) <= wordAllowance(x.length >= y.length ? x : y));
  });
}

/**
 * The earliest-ending window of `hay` at or after `from` that starts and ends on a word edge, lies
 * within `maxEdits` (Levenshtein) of `frag` and keeps its meaning (`faithful`); null when there is
 * none. Semi-global alignment: the window's start is free at every word start, so the search is
 * one pass of |frag| × |hay|.
 */
function locate(hay: string, frag: string, from: number, maxEdits: number): { start: number; end: number; edits: number } | null {
  const n = hay.length, m = frag.length;
  if (!m || from > n) return null;
  const INF = 1 << 29;
  let prev = new Int32Array(n + 1), prevStart = new Int32Array(n + 1);
  let cur = new Int32Array(n + 1), curStart = new Int32Array(n + 1);
  for (let j = 0; j <= n; j++) {
    prev[j] = j >= from && wordStart(hay, j) ? 0 : INF;
    prevStart[j] = j;
  }
  for (let i = 1; i <= m; i++) {
    const c = frag.charCodeAt(i - 1);
    for (let j = 0; j <= n; j++) {
      if (j < from) { cur[j] = INF; curStart[j] = j; continue; }
      let best = prev[j] + 1, start = prevStart[j];                       // a quote character the window lacks
      if (j > from) {
        const diag = prev[j - 1] + (hay.charCodeAt(j - 1) === c ? 0 : 1);  // match or substitution
        if (diag <= best) { best = diag; start = prevStart[j - 1]; }
        const skip = cur[j - 1] + 1;                                        // a window character the quote lacks
        if (skip < best) { best = skip; start = curStart[j - 1]; }
      }
      cur[j] = Math.min(best, INF);
      curStart[j] = start;
    }
    [prev, cur] = [cur, prev];
    [prevStart, curStart] = [curStart, prevStart];
  }
  for (let j = from; j <= n; j++) {
    if (prev[j] <= maxEdits && wordEnd(hay, j) && prevStart[j] < j && faithful(frag, hay.slice(prevStart[j], j), prev[j])) {
      return { start: prevStart[j], end: j, edits: prev[j] };
    }
  }
  return null;
}

/** Edits a fragment of this normalised length may differ by. */
export function quoteEditAllowance(fragmentLength: number): number {
  return Math.max(1, Math.floor(QUOTE_EDIT_SHARE * fragmentLength));
}

/**
 * Does `quote` stand in `haystack` (book §5.3.7)? ok only when every fragment matched, in order;
 * `fragments` carries each fragment's matched span (`found`, normalised) and edit count, and
 * `failure` names the first reason it did not: an empty quote, more than three fragments, a
 * one-word fragment in a haystack of more than three words, or a fragment not found.
 */
/** [owner, 2026-10-19] `minWords`: a term answer's grade passes 1 — its quote IS the one word the key is (`concept-verdicts.ts ›
 *  decideMicro`, `shortQuotes`). */
export function verifyQuote(haystack: string | QuoteHaystack, quote: string | null | undefined, minWords = QUOTE_MIN_FRAGMENT_WORDS): QuoteCheck {
  const hay = typeof haystack === "string" ? quoteHaystack(haystack) : haystack;
  const texts = (quote ?? "").split(ELLIPSIS).map(quoteForm).filter(Boolean);
  const fragments: QuoteFragment[] = texts.map((text) => ({ text, found: null, edits: null }));
  const fail = (failure: QuoteFailure): QuoteCheck => ({ ok: false, fragments, failure });
  if (!texts.length || !hay.form) return fail("empty");
  if (texts.length > QUOTE_MAX_FRAGMENTS) return fail("too_many_fragments");
  if (hay.words > QUOTE_SHORT_HAYSTACK_WORDS && texts.some((t) => t.split(" ").length < minWords)) return fail("fragment_too_short");
  let from = 0;
  for (const f of fragments) {
    const hit = locate(hay.form, f.text, from, quoteEditAllowance(f.text.length));
    if (!hit) return fail("not_found");
    f.found = hay.form.slice(hit.start, hit.end);
    f.edits = hit.edits;
    from = hit.end;
  }
  return { ok: true, fragments, failure: null };
}

/** The matched span of a verified quote (fragments joined by „…“), or null. */
export function foundSpan(check: QuoteCheck): string | null {
  return check.ok ? check.fragments.map((f) => f.found ?? "").join(" … ") : null;
}

/** A page of the slides as a grader or an appeal cited it. */
export interface QuotePage { page: number; text: string }

/**
 * Where a quote about the slides stands: the cited page first (when given), then every other page
 * in order; null when on none. A page quote is checked with `verifyQuote` against each page alone,
 * never across a page break.
 */
export function verifyPageQuote(pages: readonly QuotePage[], quote: string | null | undefined, cited: number | null = null): { page: number; check: QuoteCheck } | null {
  const order = cited === null ? pages : [...pages.filter((p) => p.page === cited), ...pages.filter((p) => p.page !== cited)];
  for (const p of order) {
    const check = verifyQuote(p.text, quote);
    if (check.ok) return { page: p.page, check };
  }
  return null;
}
