/**
 * The shapes of a natural answer the Konzept-Lernen answer matcher reads as its key (book §5.3.6;
 * split from `concept-match.ts` along the size cap in P9g — it grades on them). P9f (run 4 Must 2):
 * a word in the other grammatical number (`numberPair`, `formOrNumber`, `numberTwin`, `foldedPair`).
 * [P9g, the fifth live run's Should 3] a hedge word that only rounds the number after it
 * (`withoutRounding`: „ca. 120 Tage“ is „120 Tage“, „ca. 12 Tage“ still the number refusal), a percent
 * sign on a bare number key (`PERCENT`: „11 %“ for „11“), one word of a key word's stem
 * (`stemSiblings`: „…hemmer“ for „…hemmung“) and an answer that says „none“ to a key that does
 * (`saysNoneTo`: „kein Antigen“, „weder A noch B“) — the last two only route to the micro-grader
 * (`concept-match.ts › nearMiss`), code never passes them alone. [P9h2, the seventh live run's Must 3] a
 * bound word before a number as its sign (`withBoundSigns`: „unter 50 Kopien/ml“ is „< 50 Kopien/ml“) and
 * an arrow key's direction in words (`statesArrow`: „erniedrigt“ for „↓“). [P9h2 review] A bound this file
 * cannot read (`unknownBound`) and an arrow's state or its direction among other words (`arrowNear`: „niedrig“ for „↓“)
 * only route to the micro-grader; an arrow answer passes only with nothing beside its direction (`statesArrow`).
 * [P9h3, the eighth live run's Must 3] a term key with a trailing arrow read by its term when the direction is stated
 * or the cue states it (`arrowTermAnswer`: „Ferritin“ for „Ferritin ↓“); a numbered frame's member by its number is
 * `concept-match-frames.ts`'s; [P9h4] number words, ranges in words and the natural near misses `concept-match-natural.ts`'s.
 * [P9h5] An answer made only of key forms (`keyOnly`, moved here from `concept-match.ts` along the size cap); [P9h5, X1] two names one by
 * a theory head swapped, added or dropped (`theoryTwin`, its own unit's name for a key). Pure; server-side.
 */
// SECTIONS (grep "^// §"):
//   §1 the other number · §2 a number's hedge word, bound and unit · §3 stems · §4 none · §5 an arrow's direction ·
//   §6 an arrow term key · §7 a joined answer in any order · §8 an answer of key forms only · §9 a theory head and a linking letter
import { DIRECTION_DOWN, DIRECTION_UP, STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { compactForm, directionsOf, findEntries, hasEntry, hasNegation, isNumberToken, normalizeDe, stripLeading, tokensOf, withParts } from "@/lib/concepts/concept-normalize";
import { acceptEdits, fromTokens, minOf, minimalPair, sameList, windowIndex, wordsOf, type Prepared } from "@/lib/concepts/concept-term-forms";

// §1 the other number

/** Singular/plural endings (P9f, run 4 Must 2: „Varianz(en)“, „Modell(e)“, „Stichprobe(n)“). */
const NUMBER_ENDINGS: ReadonlySet<string> = new Set(["e", "en", "n"]);
/** The shorter word keeps at least this many letters, so „Rang“ never reads as „Range“. */
export const NUMBER_FOLD_MIN = 5;

/** One word in two numbers: the longer is the shorter plus such an ending. Letters only. */
export function numberPair(x: string, y: string): boolean {
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s !== l && s.length >= NUMBER_FOLD_MIN && /^[a-z]+$/.test(l) && l.startsWith(s) && NUMBER_ENDINGS.has(l.slice(s.length));
}

/** A form's words as typed: hyphen parts split, numbers and signs out, a stop word only as a single
 *  letter („Faktor A“ keeps its „a“; „und“ goes). */
const partsOf = (p: Prepared) => p.tokens.flatMap((t) => t.split("-")).filter((t) => /[a-z]/.test(t) && (t.length < 2 || !STOPWORDS.has(t)));

/** The same name in the other number, word for word („Rasch-Modell“ / „Rasch Modelle“, with
 *  its numbers and signs); „Faktoren“ is no twin of „Faktor A“. */
export function numberTwin(p: Prepared, q: Prepared): boolean {
  const a = partsOf(p), b = partsOf(q);
  return p.compact !== q.compact && a.length === b.length && a.every((x, i) => x === b[i] || numberPair(x, b[i]))
    && sameList(p.numbers, q.numbers) && sameList(p.signs, q.signs);
}

/** The answer with each word of the form in the other number written as the form has it, and
 *  how many it rewrote; null when none. */
function numberFolded(a: Prepared, f: Prepared): { p: Prepared; folds: number } | null {
  const words = partsOf(f);
  let folds = 0;
  const tokens = a.tokens.map((t) => t.split("-").map((w) => {
    const twin = words.includes(w) ? undefined : words.find((k) => numberPair(w, k));
    if (twin) folds++;
    return twin ?? w;
  }).join("-"));
  return folds ? { p: fromTokens(tokens), folds } : null;
}

/** Edits across number endings, one per fold: the rewritten answer within tolerance, else the
 *  whole name written together or apart („Raschmodell“); never a minimal pair or a lost word. */
function numberEdits(a: Prepared, f: Prepared): number | null {
  const x = numberFolded(a, f);
  const e = x && partsOf(x.p).length === partsOf(f).length ? acceptEdits(x.p, f) : null;
  if (x && e !== null && !minimalPair(x.p, f)) return e + x.folds;
  const whole = sameList(a.numbers, f.numbers) && sameList(a.signs, f.signs) && numberPair(partsOf(a).join(""), partsOf(f).join(""));
  return whole && !minimalPair(a, f) ? 1 : null;
}

/** The fewer edits: within tolerance, or across number endings („Varianz“ for „Varianzen“: 1, not 2). */
export const formOrNumber = (a: Prepared, f: Prepared) => minOf([acceptEdits(a, f), numberEdits(a, f)], (e) => e);

/** A minimal pair hidden behind a number ending („Non-Responder-Gruppe“ for „Responder Gruppen“). */
export function foldedPair(a: Prepared, f: Prepared): boolean {
  const x = numberFolded(a, f);
  return !!x && minimalPair(x.p, f);
}

// §2 a number's hedge word, bound and unit (P9g, P9h2)

/** Words that only round the number after them (normalised): „ca.“, „circa“, „etwa“, „ungefähr“,
 *  „rund“, „annähernd“, "about", "approx.". A bound is none of them („über“ reads as „>“, „mindestens“,
 *  „bis zu“, „knapp“ stay words that miss the key). */
export const ROUNDING_WORDS: ReadonlySet<string> = new Set([
  "ca", "circa", "zirka", "etwa", "ungefaehr", "rund", "annaehernd", "about", "approx", "approximately", "around", "roughly",
]);

/** The answer without a rounding word right before a number („ca. 120 Tage“ → „120 Tage“; a hedge word
 *  elsewhere stays a word, and two numbers stay two). */
export function withoutRounding(a: Prepared): Prepared {
  const kept = a.tokens.filter((t, i) => !(ROUNDING_WORDS.has(t) && i + 1 < a.tokens.length && isNumberToken(a.tokens[i + 1])));
  return kept.length < a.tokens.length ? fromTokens(kept) : a;
}

/** The percent sign („Prozent“ normalises to it): the one unit a bare number key takes unasked
 *  („11 %“ for the chart value „11“); a key with words or a unit of its own never. */
export const PERCENT = "%";

/** [P9h2, K7] Bound words (normalised) and the comparison sign each reads as right before a number. Run 7's
 *  L42 keyed „Viruslast < 50 Kopien/ml“, and „unter 50 Kopien/ml“ got a hard number refusal. A bound with
 *  its edge (≥ „mindestens“, ≤ „höchstens“) stays a word that misses a strict key. [P9h2 review, P9H2-COR-2] The
 *  comparatives of age, time and frequency too: once a key printed with a bound word („mehr als 6 Monate“) reads
 *  as its sign, „länger als 6 Monate“, „jünger als 18 Jahre“, „älter als 65 Jahre“ or „n geringer als 30“ got
 *  the hard number refusal (HEAD: no_match or the micro-grader). */
export const BOUND_SIGNS: readonly (readonly [readonly string[], "<" | ">"])[] = [
  ...["unter", "unterhalb", "weniger als", "kleiner als", "niedriger als", "geringer als", "kuerzer als", "juenger als", "frueher als", "seltener als",
    "under", "below", "less than", "fewer than", "lower than", "smaller than", "shorter than", "younger than", "earlier than"].map((b) => [b.split(" "), "<"] as const),
  ...["ueber", "oberhalb", "mehr als", "groesser als", "hoeher als", "laenger als", "aelter als", "spaeter als", "haeufiger als", "oefter als",
    "over", "above", "more than", "greater than", "higher than", "larger than", "longer than", "older than", "later than"].map((b) => [b.split(" "), ">"] as const),
];

/** [P9h2, K7] The form with each bound word right before a number written as its sign („unter 50“ →
 *  „< 50“, „mehr als 2“ → „> 2“), so a printed sign and its word compare equal; the form itself when it
 *  holds none (a bound before a word, „über mindestens 14 Tage“, stays). */
export function withBoundSigns(a: Prepared): Prepared {
  const out: string[] = [];
  let signed = false;
  for (let i = 0; i < a.tokens.length; i++) {
    const hit = BOUND_SIGNS.find(([words]) => words.every((w, k) => a.tokens[i + k] === w) && isNumberToken(a.tokens[i + words.length] ?? ""));
    if (!hit) { out.push(a.tokens[i]); continue; }
    out.push(hit[1]);
    i += hit[0].length - 1;
    signed = true;
  }
  return signed ? fromTokens(out) : a;
}

/** Symbols an answer may put before a number key („r = .91“, „α = .05“, „n = 30“, C06; `concept-match-world.ts › numberWords`;
 *  moved here from `concept-match.ts` along the size cap in P9h3). */
export const STAT_SYMBOLS: ReadonlySet<string> = new Set(["r", "rtt", "rs", "r2", "n", "p", "alpha", "beta", "t", "f", "d", "g", "m", "md", "sd", "se", "z", "df", "eta2", "chi2"]);

/** [P9h2, K7] Spoken slashes: „Kopien pro ml“ is „Kopien/ml“ — a number key's unit with a „/“ takes them unasked. */
export const UNIT_SLASH_WORDS: ReadonlySet<string> = new Set(["pro", "per"]);

/** [P9h2 review, K7] Words a number key's answer may add that claim nothing: run 7's L15 panel graded „120 Tage lang“
 *  wrong for „120 Tage“ (`concept-match-world.ts › numberWords`); „120 Tage später“ still misses. */
export const NUMBER_FILLERS: ReadonlySet<string> = new Set(["lang", "long"]);

/** [P9h2 review, P9H2-COR-2] Words of a bound `BOUND_SIGNS` does not list, right before a number: a comparative's „als“ /
 *  "than" after its word („tiefer als 30“) and „ab“ (≥, „ab 65 Jahren“). */
const UNREAD_BOUNDS: ReadonlySet<string> = new Set(["als", "than", "ab"]);

/** [P9h2 review, P9H2-COR-2] Does a form (its listed bound words already signs, `withBoundSigns`) hold a bound this file
 *  cannot read before a number? Its sign is unknown, so the number rule never refuses it (`concept-match.ts ›
 *  numberRule`): „ab 65 Jahren“ for „über 65 Jahre“ goes to the micro-grader. */
export function unknownBound(a: Prepared): boolean {
  return a.tokens.some((t, i) => UNREAD_BOUNDS.has(t) && isNumberToken(a.tokens[i + 1] ?? "") && (t === "ab" || /^[a-z]/.test(a.tokens[i - 1] ?? "")));
}

/** [P9h2 review, P9H2-COR-2] Does the answer state a key form's numbers behind a bound this file cannot read? Then the
 *  micro-grader decides (`concept-match.ts › nearMiss`), never code's number refusal. */
export function boundUnknownTo(a: Prepared, keyForms: readonly Prepared[]): boolean {
  const p = withBoundSigns(a);
  return unknownBound(p) && p.numbers.length > 0 && keyForms.some((k) => sameList(p.numbers, k.numbers));
}

// §3 stems (P9g)

/** A stem near miss shares at least this many letters at the start („thrombozytenaggregationshemm…“)… */
export const STEM_MIN = 8;
/** …and each word runs at most this many letters past it („-er“ / „-ung“; „Thrombozytose“ is no
 *  stem sibling of „Thrombozytopenie“). */
export const STEM_TAIL = 4;

/** A key word behind one of these is its opposite („Responder“ in „Non-Responder“): never shared by a near miss
 *  (`concept-match.ts › nearMiss`; moved here from `concept-match.ts` along the size cap in P9h3). */
export const NEGATING: ReadonlySet<string> = new Set(["non", "nicht"]);

/** The letters two words share at the start. */
export function sharedStem(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/** Two words of one stem: letters only, ≥ `STEM_MIN` shared, `a` runs ≤ `tailA` and `b` ≤ `tailB`
 *  letters past it, never one word. */
export function stemSiblings(a: string, b: string, tailA: number = STEM_TAIL, tailB: number = STEM_TAIL): boolean {
  if (a === b || !/^[a-z]+$/.test(a) || !/^[a-z]+$/.test(b)) return false;
  const s = sharedStem(a, b);
  return s >= STEM_MIN && a.length - s <= tailA && b.length - s <= tailB;
}

// §4 none (P9g)

/** Words that say „none“ (normalised); „nicht“ negates a word, it names no empty set. */
const NONE_WORDS: ReadonlySet<string> = new Set(["kein", "keine", "keiner", "keines", "keinen", "keinem", "nichts", "none", "no", "nothing"]);
/** Words that only stress it („gar keine“, „überhaupt keine“, "none at all"). */
const NONE_STRESS: ReadonlySet<string> = new Set(["gar", "ueberhaupt", "absolut", "all"]);

/** How a form says „none“: „kein Antigen“, „keines“ (`none`); „weder A noch B“, "neither A nor B"
 *  (`neither`); else null. */
export function saysNone(p: Prepared): "none" | "neither" | null {
  const t = p.tokens;
  const first = t.findIndex((x) => !NONE_STRESS.has(x));
  if (first >= 0 && NONE_WORDS.has(t[first])) return "none";
  const at = (w: string) => t.indexOf(w);
  return (at("weder") >= 0 && t.indexOf("noch", at("weder")) > 0) || (at("neither") >= 0 && t.indexOf("nor", at("neither")) > 0) ? "neither" : null;
}

/**
 * Does the answer say the „none“ a key form says? „neither A nor B“ always; „kein …“ when every other
 * content word is a none or stress word, a one-letter or number label („kein A- und kein B-Antigen“) or
 * a word of the key forms or the cue, as written, in the other number or of one stem („kein Antigen“
 * under „Welche Antigene …?“ for „kein Agglutinogen“). „kein Antikörper“ there names another class.
 */
export function saysNoneTo(a: Prepared, keyForms: readonly Prepared[], cueWords: readonly string[]): boolean {
  if (!keyForms.some((k) => saysNone(k) === "none")) return false;
  const says = saysNone(a);
  if (says !== "none") return says === "neither";
  const known = [...keyForms.flatMap(wordsOf), ...cueWords];
  return a.content.every((t) => NONE_WORDS.has(t) || NONE_STRESS.has(t) || t.length < 2 || isNumberToken(t)
    || known.some((k) => k === t || numberPair(t, k) || stemSiblings(t, k)));
}

// §5 an arrow's direction (P9h2)

/** The direction an arrow key names: a label that is one arrow („↓“ down, „↑“ up; ⬇ ⬆ normalise to them), else null. */
export function arrowOf(label: string): "up" | "down" | null {
  const t = tokensOf(normalizeDe(label));
  return t.length !== 1 ? null : t[0] === "↑" ? "up" : t[0] === "↓" ? "down" : null;
}

/** [P9h2 review, P9H2-COR-1] Words that take an arrow answer's direction back, even when the cue holds them: an
 *  alternative („oder“, „bzw.“), no change („gleich“, „unverändert“, „konstant“, „normal“, „stabil“) or a hedge
 *  („vielleicht“, „eventuell“). Lexicon entries (normalised). */
export const ARROW_HEDGES: readonly string[] = [
  "oder|bzw|beziehungsweise|entweder|or|either", "gleich*|unveraendert*|konstant*|normal*|stabil*|unchanged|constant*|stable|same",
  "vielleicht|eventuell*|evtl|moeglicherweise|wahrscheinlich*|vermutlich*|eher|maybe|perhaps|possibl*|probabl*",
];
/** [P9h2 review, P9H2-COR-1] Degree words an arrow answer may add („deutlich erniedrigt“, "slightly lower"). Normalised. */
export const ARROW_DEGREE: ReadonlySet<string> = new Set([
  "deutlich", "stark", "leicht", "etwas", "sehr", "merklich", "signifikant", "clearly", "strongly", "slightly", "somewhat", "very", "significantly", "markedly",
]);
/** [P9h2 review, K7] The state each arrow points to (a level, no change): entries (normalised). */
const ARROW_STATES = {
  down: ["niedrig|niedrige|niedrigen|niedriges|niedrigem", "tief|tiefe|tiefen", "gering|geringe|geringen", "low"],
  up: ["hoch|hohe|hohen|hohes|hohem", "high"],
} as const;

/** The answer's tokens once the entries of `list` are out; a separable verb keeps its gap words („nimmt bei Frauen ab“
 *  leaves „bei frauen“). Normalised text in. */
function beside(n: string, list: readonly string[]): string[] {
  const rest: string[] = [];
  let at = 0;
  for (const h of findEntries(n, list)) {
    if (h.at < at) continue;
    rest.push(...tokensOf(n.slice(at, h.at)), ...(h.entry.includes(" ... ") ? tokensOf(h.text).slice(1, -1) : []));
    at = h.at + h.text.length;
  }
  return [...rest, ...tokensOf(n.slice(at))];
}
/** Only words that add nothing: stop words, degree words, words of his cue („Der Standardfehler sinkt“), `also`. */
const bare = (rest: readonly string[], cue: string | null | undefined, also: string): boolean => {
  const echoed = new Set(withParts(tokensOf(normalizeDe(cue ?? ""))));
  return rest.every((t) => STOPWORDS.has(t) || ARROW_DEGREE.has(t) || echoed.has(t) || t === also);
};

/**
 * [P9h2, K7] Does the answer state an arrow key's direction in words? Run 7's L36 (a „In welche Richtung …?“
 * cue, key „↓“) graded „erniedrigt“, „sinkt“ and „vermindert“ wrong, „verringert“ a hard closer term.
 * Exactly the key's direction as `concept-normalize.ts › directionsOf` reads it („erniedrigt“, „sinkt“,
 * „vermindert“ / „erhöht“, „steigt“) and no negation: the other direction, both („erhöht oder
 * erniedrigt“), none („niedrig“, a state) or a negated one („nicht erhöht“) stay what the matcher says.
 * [P9h2 review, P9H2-COR-1] …and nothing beside it but stop words, degree words, words of his cue (`cue`) and,
 * for „↓“, the particle „ab“ („sinkt ab“): the review's „erniedrigt oder normal“, „sinkt oder bleibt gleich“,
 * „sinkt bzw. bleibt konstant“, „vielleicht sinkt er“, „eventuell erniedrigt“ and „erst sinkt er, dann bleibt er
 * gleich“ were code's correct (HEAD: no_match); an alternative, a no-change or hedge word (`ARROW_HEDGES`) never passes.
 */
export function statesArrow(answer: string, label: string, cue?: string | null): boolean {
  const dir = arrowOf(label);
  if (!dir) return false;
  const n = normalizeDe(answer);
  const dirs = directionsOf(n);
  if (dirs.size !== 1 || !dirs.has(dir) || hasNegation(n) || hasEntry(n, ARROW_HEDGES)) return false;
  return bare(beside(n, dir === "up" ? DIRECTION_UP : DIRECTION_DOWN), cue, dir === "down" ? "ab" : "");
}

/**
 * [P9h2 review, K7] Does an answer `statesArrow` does not pass still point the arrow's way — its direction with other
 * words beside it („Ferritin erniedrigt“ under a cue that names no Ferritin), or, with no direction word, the state the
 * arrow points to („niedrig“ for „↓“, „hoch“ for „↑“)? Never with a negation, an alternative or hedge
 * (`ARROW_HEDGES`) or both directions. A lab arrow („Ferritin ↓“) is a state, a change arrow („wächst n,
 * ↓“) is not, and only the cue tells them apart: the micro-grader decides (`concept-match.ts › nearMiss`). Run 7's L36
 * panel graded „niedrig“ wrong.
 */
export function arrowNear(answer: string, label: string): boolean {
  const dir = arrowOf(label);
  if (!dir) return false;
  const n = normalizeDe(answer);
  if (hasNegation(n) || hasEntry(n, ARROW_HEDGES)) return false;
  const dirs = directionsOf(n);
  return dirs.size ? dirs.size === 1 && dirs.has(dir) : hasEntry(n, ARROW_STATES[dir]);
}

// §6 an arrow term key (P9h3)

/** [P9h3, R3] A key that is a term with one arrow after it („Ferritin ↓“: a flowchart branch read as its VALUE), its term's
 *  tokens and the arrow's direction; else null. A mark beside the arrow („Ferritin n/↑“: normal or up) makes none. */
function arrowTermOf(label: string): { term: string[]; dir: "up" | "down" } | null {
  if (!/[↑↓⬆⬇]\s*$/u.test(label)) return null;   // every graded term passes here: the cheap test first
  const t = tokensOf(normalizeDe(label)), last = t[t.length - 1], term = t.slice(0, -1);
  const dir = last === "↓" ? "down" : last === "↑" ? "up" : null;
  return dir && !label.includes("/") && term.some((x) => /[a-z]/.test(x)) && !term.some((x) => x === "↑" || x === "↓") ? { term, dir } : null;
}
/** What an arrow-term answer may write beside its term: direction words, alternatives, no-change and hedge words, states. */
const ARROW_MARKS: readonly string[] = [...DIRECTION_UP, ...DIRECTION_DOWN, ...ARROW_HEDGES, ...ARROW_STATES.down, ...ARROW_STATES.up];
/** How `arrowTermAnswer` reads an answer that names the term (`concept-match.ts › gradeTerm` acts on each). */
export type ArrowTermRead = "correct" | "near" | "minimal_pair" | "hedge";

/**
 * [P9h3, R3] An arrow term key („Ferritin ↓“) read by its term. Run 8's L17 (p52's flowchart „MCV ↓ → Ferritin ↓“ /
 * „Ferritin n/↑“) asked „Welcher Laborparameter ist bei einem erniedrigten MCV typischerweise ebenfalls vermindert?“:
 * „Ferritin“, „Ferritin vermindert“, „das Ferritin“ were a hard closer term to the other branch „Ferritin n/↑“ and
 * „Ferritin erniedrigt“ went to the micro-grader. When the answer names the term — beside its direction words, stop and
 * degree words and words of his cue — it is `correct` with the key's direction stated, or with none when the cue states
 * exactly that direction (the arrow then leaves the key: the cue asks only the term); `near` (the micro-grader, never a
 * closer term: the same noun under another mark is the key's own line) when the cue states none, beside a state word
 * („Ferritin niedrig“, as `arrowNear`) or beside other words; `hedge` with an alternative or a hedge word or both
 * directions; `minimal_pair` with the other direction, its state, a no-change word or a negation („Ferritin erhöht“,
 * „Ferritin normal“: the other branch). Null for any other key or an answer that names no term of it.
 */
export function arrowTermAnswer(answer: string, label: string, cue?: string | null): ArrowTermRead | null {
  const key = arrowTermOf(label);
  if (!key) return null;
  const n = normalizeDe(answer), echoed = new Set(withParts(tokensOf(normalizeDe(cue ?? ""))));
  const rest = beside(n, ARROW_MARKS).filter((t) => !STOPWORDS.has(t) && !ARROW_DEGREE.has(t) && (!echoed.has(t) || key.term.includes(t)));
  const term = fromTokens(key.term), names = (xs: string[]) => xs.length > 0 && acceptEdits(fromTokens(xs), term) !== null;
  const exact = names(rest);
  if (!exact && !rest.some((_, i) => names(rest.slice(i, i + key.term.length)))) return null;
  const dirs = directionsOf(n), states = (["up", "down"] as const).filter((d) => hasEntry(n, ARROW_STATES[d]));
  if (dirs.size > 1 || hasEntry(n, [ARROW_HEDGES[0], ARROW_HEDGES[2]])) return "hedge";
  if (hasNegation(n) || hasEntry(n, [ARROW_HEDGES[1]]) || [...dirs, ...states].some((d) => d !== key.dir)) return "minimal_pair";
  if (!exact || (!dirs.size && states.length)) return "near";
  const cueDirs = directionsOf(normalizeDe(cue ?? ""));
  return dirs.size || (cueDirs.size === 1 && cueDirs.has(key.dir)) ? "correct" : "near";
}

// §7 a joined answer in any order (P9f; moved here along the size cap in P9h3)

/** The fewest edits of a one-to-one assignment (rows to columns), or null when none exists: a joined key's parts against an
 *  answer's in any order (`concept-match.ts › anyOrder`). */
export function cheapestAssignment(cost: readonly (number | null)[][]): number | null {
  let best: number | null = null;
  const used = cost.map(() => false);
  const walk = (row: number, sum: number) => {
    if (best !== null && sum >= best) return;
    if (row === cost.length) { best = sum; return; }
    cost[row].forEach((c, col) => { if (c !== null && !used[col]) { used[col] = true; walk(row + 1, sum + c); used[col] = false; } });
  };
  walk(0, 0);
  return best;
}

// §8 an answer of key forms only (moved here from `concept-match.ts` along the size cap in P9h5)

/** The answer made only of key forms („Standardabweichung (SD)“, `concept-match.ts › gradeTerm`): the edits, or null. At least two
 *  forms; every other word a function word of ≥ 2 letters — a stray label beside them is none (P9h4 review RT-3: „Standardabweichung
 *  (SD) A“ goes to the micro-grader). */
export function keyOnly(a: Prepared, forms: readonly Prepared[]): number | null {
  const windows = windowIndex(a.tokens);
  const covered = new Array<boolean>(a.tokens.length).fill(false);
  let edits = 0;
  let covers = 0;
  for (let len = a.tokens.length; len >= 1; len--) {
    for (const win of windows(len)) {
      const e = covered.slice(win.start, win.end).some(Boolean) ? null : minOf(forms, (f) => acceptEdits(win.p, f));
      if (e === null) continue;
      covered.fill(true, win.start, win.end);
      edits += e;
      covers++;
    }
  }
  return covers >= 2 && a.tokens.every((t, i) => covered[i] || (t.length > 1 && STOPWORDS.has(t))) ? edits : null;
}

// §9 a theory head and a linking letter (P9h5)

/** [P9h5, X2] Linking letters between a compound's parts („Datenerhebung-s-phase“, „Stichprobe-n-modell“): `concept-match-natural.ts ›
 *  genitiveCompounds`, `theoryTwin`, `concept-set-lines.ts › cueHeadOf`. */
export const LINKING: readonly string[] = ["", "s", "es", "n", "en", "e"];

/** [P9h5, X1] A name's theory head (normalised, longest first: „modell“ before „model“). */
const THEORY_HEADS: readonly string[] = ["theorie", "modell", "konzept", "hypothese", "ansatz", "paradigma", "prinzip", "theory", "model", "concept",
  "hypothesis", "approach", "paradigm", "principle"].sort((a, b) => b.length - a.length);
/** A theory head leaves a stem of at least this many letters („Stress-“). */
const THEORY_STEM_MIN = 4;
const lettersOnly = (raw: string): string => compactForm(stripLeading(normalizeDe(raw))).replace(/[^a-z0-9]/g, "");
const theoryStem = (c: string): [string, string | null] => {
  const h = THEORY_HEADS.find((x) => c.endsWith(x) && c.length - x.length >= THEORY_STEM_MIN);
  return h ? [c.slice(0, -h.length), h] : [c, null];
};

/**
 * [P9h5, X1] Are two names one by a trailing theory head swapped, added or dropped (theorie, modell, konzept, hypothese, ansatz,
 * paradigma, prinzip; EN theory, model, concept, hypothesis, approach, paradigm, principle), a linking letter aside? Run 11's L19 keyed
 * „Stresstheorie“ on its unit „Stressmodell“ and L30 „Alexithymie“ on „Alexithymiekonzept“: the unit's name graded a closer term.
 */
export function theoryTwin(a: string, b: string): boolean {
  const [sa, ha] = theoryStem(lettersOnly(a)), [sb, hb] = theoryStem(lettersOnly(b));
  return (!!ha || !!hb) && ha !== hb && (sa === sb || LINKING.some((l) => !!l && (sa === sb + l || sb === sa + l)));
}
