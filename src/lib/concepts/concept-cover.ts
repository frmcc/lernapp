/**
 * The word rules behind `concept-anchor.ts › checkSlots` (book §5.2.2, D62): when a slot's word
 * stands in the anchor — equal, inflected, a compound of covered parts, inside a longer word unless
 * negated or its contrast partner, transliterated names folded — when a page title or heading
 * covers a SUBJECT word, when a RELATION passes, when two texts state the same comparisons, when a
 * table fact sits in ONE row, when a clinical system is printed, [P9b] when a qualifier bears on
 * what the slots state and which rise or fall a threshold states, [P9d] when a negation does and
 * [P9e] when a direction does.
 * The anchor checks call them; they decide nothing on their own.
 *
 * Pure: word lists and the normaliser; every text here is `normalizeDe` output.
 */
// SECTIONS (grep "^// §"):
//   §1 cover · §2 relation · §3 comparisons · §4 tables · §5 clinical systems · §6 qualifier scope, thresholds
import {
  ARROW, ATTRIBUTION, CAUSAL, CORRELATIONAL, DIRECTION_DOWN, DIRECTION_UP, FREE_CONNECTIVES, MODALITY, NEGATING_PREFIXES, NEGATION, QUALIFIER,
  SEQUENCE_AFTER, SEQUENCE_BEFORE,
} from "@/lib/concepts/concept-lexicon";
import {
  comparisonsOf, compactForm, confusablePair, contentTokens, contrastPairs, directionsOf, dropNotOnly, findEntries, foldTransliteration, hasEntry, isEntryWord,
  isNumberToken, normalizeDe, numbersOf, stemMatch, stripEntries, tokensOf, withParts, type Comparison,
} from "@/lib/concepts/concept-normalize";

/** An anchor lies in a table when this share of its content tokens occurs in the table rows. */
const TABLE_REGION_SHARE = 0.6;

// §1 cover

/** Coverage evidence of a text: its tokens with hyphen parts, their compact forms; transliterated
 *  names folded. */
export interface Cover { set: Set<string>; list: string[]; compact: Set<string> }

export function coverOf(norm: string): Cover {
  const list = withParts(tokensOf(norm)).map(foldTransliteration);
  return { set: new Set(list), list, compact: new Set(list.map(compactForm)) };
}

export const EMPTY_COVER: Cover = { set: new Set(), list: [], compact: new Set() };

/** A negating prefix directly before the slot word („un“konditioniert, „para“sympathisch); „a“
 *  before a stem ≥ 6 chars, „an“ before a vowel. */
function negatedInside(before: string, stem: string): boolean {
  const b = before.replace(/-$/, "");
  return NEGATING_PREFIXES.some((p) => b.endsWith(p) && (p !== "a" || stem.length >= 6) && (p !== "an" || /^[aeiou]/.test(stem)));
}

/** The slot word (≥ 5 chars) inside a longer anchor word, not negated and not its contrast partner. */
function insideMatch(t: string, a: string): boolean {
  if (t.length < 5 || a.length <= t.length) return false;
  for (let i = a.indexOf(t); i >= 0; i = a.indexOf(t, i + 1)) {
    if (!negatedInside(a.slice(0, i), t) && !confusablePair(t, a) && !contrastPairs([t], [a]).length) return true;
  }
  return false;
}

const LINKERS = ["", "s", "es", "n", "en", "e", "er"];

/** A compound of ≥ 2 covered parts of ≥ 4 chars („furchtkonditionierung“ from „Konditionierung von
 *  Furcht“), German linking letters allowed between them. */
function compoundMatch(t: string, c: Cover): boolean {
  if (t.length < 8) return false;
  const partOk = (p: string) => c.set.has(p) || c.list.some((a) => stemMatch(p, a) || insideMatch(p, a));
  const memo = new Map<number, boolean>();
  const rest = (i: number): boolean => {
    if (memo.has(i)) return memo.get(i)!;
    let ok = false;
    for (let j = i + 4; j <= t.length && !ok; j++) {
      if (!partOk(t.slice(i, j))) continue;
      if (j === t.length) ok = i > 0;
      else ok = LINKERS.some((l) => t.startsWith(l, j) && j + l.length < t.length && rest(j + l.length));
    }
    memo.set(i, ok);
    return ok;
  };
  return rest(0);
}

/** Is one slot token covered by the text: equal or compact-equal, every hyphen part covered,
 *  inflected (`stemMatch`), inside a longer word, or a compound of covered parts? */
export function covered(token: string, c: Cover): boolean {
  const t = foldTransliteration(token);
  if (c.set.has(t) || c.compact.has(compactForm(t))) return true;
  if (t.includes("-") && t.split("-").filter(Boolean).every((p) => isNumberToken(p) || covered(p, c))) return true;
  if (c.list.some((a) => stemMatch(t, a) || insideMatch(t, a))) return true;
  return compoundMatch(t, c);
}

/** Endings a title or heading may print on a short SUBJECT word („Norm“ under „Normen“, „Test“
 *  under „Tests“); a word of ≥ 5 letters inflects through `stemMatch` already. */
const LABEL_ENDINGS = ["s", "es", "e", "en", "n"];

/** Is a SUBJECT word covered by the page title or a heading (K-R1, P6b finding 3): `covered`, or
 *  a word of ≥ 3 letters without digits that the heading prints with a plural or case ending
 *  (or the reverse). Only the title cover takes this; anchors keep `covered`. */
export function coveredAsLabel(token: string, c: Cover): boolean {
  if (covered(token, c)) return true;
  const t = foldTransliteration(token);
  return t.length >= 3 && !/\d/.test(t) && c.list.some((a) => a.length >= 3 && LABEL_ENDINGS.some((e) => a === t + e || t === a + e));
}

/** The tokens a slot must cover: content words; numbers and negations have their own checks. */
export function coverTokens(norm: string): string[] {
  return [...new Set(contentTokens(norm))].filter((t) => !isNumberToken(t) && !isEntryWord(t, NEGATION));
}

// §2 relation

const RELATION_CLASSES = [ATTRIBUTION, DIRECTION_UP, DIRECTION_DOWN, CAUSAL, CORRELATIONAL, SEQUENCE_BEFORE, SEQUENCE_AFTER];

/** RELATION passes as a free connective, when its words are covered, or by a word of the same
 *  class in the anchor; an arrow only against an arrow (K-R3). The first uncovered word, or null. */
export function relationProblem(rel: string, anchor: string, A: Cover): string | null {
  if (!rel) return null;
  let rest = rel;
  if (hasEntry(rest, ARROW)) {
    if (!hasEntry(anchor, ARROW)) return "->";
    rest = stripEntries(rest, ARROW);
  }
  rest = stripEntries(rest, FREE_CONNECTIVES);
  for (const cls of RELATION_CLASSES) if (hasEntry(rest, cls) && hasEntry(anchor, cls)) rest = stripEntries(rest, cls);
  return coverTokens(rest).find((t) => !covered(t, A)) ?? null;
}

// §3 comparisons

const comparisonText = (c: Comparison) => [c.left, c.op, c.right].filter(Boolean).join(" ");
const sameComparison = (x: Comparison, y: Comparison) =>
  x.op === y.op && ((x.left !== null && x.left === y.left) || (x.right !== null && x.right === y.right));

/**
 * Comparison operators (P4 review RULES-01): every comparison of the slots stands in the anchor
 * with the same operator and a shared operand, and a comparison of the anchor whose operands the
 * slots both name stands in the slots too — „p > .05“ against „p < .05“, „μ1 = μ2“ against „μ1 ≠ μ2“
 * and „d = 0,8“ against „d > 0,8“ fail. The details, one per problem.
 */
export function comparisonProblems(slots: string, anchor: string): string[] {
  const inSlots = comparisonsOf(slots);
  const inAnchor = comparisonsOf(anchor);
  const slotTokens = new Set(tokensOf(slots));
  const out: string[] = [];
  for (const c of inSlots) {
    if (inAnchor.some((d) => sameComparison(c, d))) continue;
    const near = inAnchor.filter((d) => [c.left, c.right].some((o) => o !== null && (o === d.left || o === d.right)));
    out.push(`${comparisonText(c)}≠${near.map(comparisonText).join(", ") || "none"}`);
  }
  for (const d of inAnchor) {
    const operands = [d.left, d.right].filter((o): o is string => o !== null);
    if (operands.length && operands.every((o) => slotTokens.has(o)) && !inSlots.some((c) => sameComparison(c, d))) out.push(`none≠${comparisonText(d)}`);
  }
  return out;
}

// §4 tables

/**
 * A fact anchored in a table sits in ONE row: SUBJECT and VALUE words there (header words may add;
 * SUBJECT may use the title cover `T`) and every number — [P9d Must 6] a SUBJECT's number may stand
 * in the header like its words („Gruppe 0“ heading its column). The row is the located one (`tableRow`,
 * raw), else any of the page's rows (`tableText`, raw) when the anchor's words lie in the table;
 * the header is the located row's region header (`tableHeader`, raw — the second table on a slide
 * has its own), else the page's first row. No such row: pieces spread over rows →
 * `table_rows_mixed`; not found row-wise (a flat column read) → `table_unconfirmed`. Null: no
 * table fact, or it fits.
 */
export function tableProblem(slot: { subject: string; value: string; qualifier: string }, a: string,
  table: { tableRow?: string; tableHeader?: string; tableText?: string }, T: Cover): { code: "table_rows_mixed" | "table_unconfirmed"; detail: string } | null {
  const rows = (table.tableText ?? "").split("\n").map((r) => normalizeDe(r)).filter(Boolean);
  const given = table.tableRow ? normalizeDe(table.tableRow) : null;
  if (!given) {
    const anchorTokens = contentTokens(a);
    const tableTokens = new Set(rows.flatMap((r) => withParts(tokensOf(r))));
    if (anchorTokens.length < 2 || anchorTokens.filter((t) => tableTokens.has(t)).length / anchorTokens.length < TABLE_REGION_SHARE) return null;
  }
  const subject = coverTokens(slot.subject);
  const value = coverTokens(slot.value);
  const nums = [...new Set(numbersOf([slot.subject, slot.value, slot.qualifier].join(" ; ")))];
  if (!subject.length && !value.length && !nums.length) return null;
  const headerText = table.tableHeader ? normalizeDe(table.tableHeader) : rows[0] ?? "";
  const header = headerText ? coverOf(headerText) : EMPTY_COVER;
  const subjectNums = new Set(numbersOf(slot.subject).filter((num) => numbersOf(headerText).includes(num)));
  const fits = (row: string) => {
    const R = coverOf(row);
    const rowNums = new Set(numbersOf(row));
    return subject.every((t) => covered(t, R) || covered(t, header) || covered(t, T))
      && value.every((t) => covered(t, R) || covered(t, header)) && nums.every((num) => rowNums.has(num) || subjectNums.has(num));
  };
  if ((given ? [given] : rows).some(fits)) return null;
  const pool = rows.length ? rows : [given!];
  const covers = pool.map(coverOf);
  const detail = [...subject, ...value, ...nums].join(" ");
  const spread = [...subject, ...value].every((t) => covers.some((R) => covered(t, R)) || covered(t, T))
    && nums.every((num) => pool.some((r) => numbersOf(r).includes(num)));
  return { code: spread ? "table_rows_mixed" : "table_unconfirmed", detail };
}

// §5 clinical systems

const SYSTEM_RE: Record<string, RegExp> = {
  "ICD-10": /(?<![a-z0-9])icd ?-? ?10(?!\d)/,
  "ICD-11": /(?<![a-z0-9])icd ?-? ?11(?!\d)/,
  "DSM-5": /(?<![a-z0-9])dsm ?-? ?(?:5|v)(?![0-9a-z])(?! ?-? ?tr(?![a-z]))/,
  "DSM-5-TR": /(?<![a-z0-9])dsm ?-? ?(?:5|v) ?-? ?tr(?![a-z])/,
};

/** A fact's criteria SYSTEM (never „lecture“) printed neither in its anchor (normalised) nor on its
 *  page (raw): `system_missing`. */
export function systemMissing(system: string, anchor: string, pageText: string): boolean {
  const re = system !== "lecture" ? SYSTEM_RE[system] : undefined;
  return !!re && !re.test(anchor) && !re.test(normalizeDe(pageText));
}

// §6 qualifier scope, thresholds

/** Approximators bind to the number after them (P9b Must 6): „ca. 80 %“ hedges 80, not the clause. */
const APPROXIMATORS: ReadonlySet<string> = new Set(["ca", "circa", "etwa", "ungefaehr", "rund", "approximately", "about", "around"]);
/** The anchor's clauses for the qualifier scope (P9b Must 6). */
export const CLAUSE_SPLIT = /[,;():=]/;
const HEDGE_WORDS = [...QUALIFIER, ...MODALITY, ...NEGATION];
/** Words that only modify a hedge („fast immer“, „nahezu nie“): no content of their clause. */
const HEDGE_MODIFIERS: ReadonlySet<string> = new Set(["fast", "nahezu", "beinahe", "almost", "nearly", "virtually"]);
/** A clause opened by a restriction („nur bei …“, „wenn nur …“) states no claim of its own: its
 *  hedge restricts the clause before it (P9b review). */
const RESTRICTIVE: ReadonlySet<string> = new Set(["nur", "lediglich", "ausschliesslich", "only", "solely", "exclusively"]);
const CONDITION: ReadonlySet<string> = new Set(["bei", "wenn", "falls", "sofern", "if", "when", "unless"]);

/** An anchor's clauses (`CLAUSE_SPLIT`) with, for a clause a restriction opens (`RESTRICTIVE`, or a
 *  `CONDITION` word before one), the nearest non-empty clause before it: the claim it restricts. */
export function hedgeClauses(anchorNorm: string): { clause: string; before: string | null }[] {
  const parts = anchorNorm.split(CLAUSE_SPLIT);
  return parts.map((clause, i) => {
    const [first, second] = tokensOf(clause);
    const opens = RESTRICTIVE.has(first ?? "") || (CONDITION.has(first ?? "") && RESTRICTIVE.has(second ?? ""));
    const before = opens ? parts.slice(0, i).reverse().find((p) => tokensOf(p).length) ?? null : null;
    return { clause, before };
  });
}

/**
 * Is a qualifier or hedge in the slots' scope (P9b Must 6)? An approximator hedges the number after
 * it in its clause: in scope when the slots state that number. Any other one is in scope when the
 * slots cover at least half of its clause's other content words (numbers, prepositions, articles
 * and a hedge's own modifiers aside; in scope when there are none) — „eher“ in „(eher selten, gute
 * Passung)“ is out of scope for „gute Passung“ — or, in a restriction's clause (`hedgeClauses`),
 * half of the claim `before` it: „Mittelwert = Median (nur bei symmetrischen Verteilungen)“
 * restricts „Median“.
 */
export function qualifierInScope(clause: string, hit: { text: string; at: number }, S: Cover, slotNums: ReadonlySet<string>, before: string | null = null): boolean {
  const after = clause.slice(hit.at + hit.text.length);
  if (APPROXIMATORS.has(hit.text)) {
    const num = numbersOf(after)[0];
    if (num !== undefined) return slotNums.has(num);
  }
  const bears = (ws: readonly string[]) => !ws.length || ws.filter((t) => covered(t, S)).length * 2 >= ws.length;
  return bears(scopeWords(`${clause.slice(0, hit.at)} ${after}`)) || (before !== null && bears(scopeWords(before)));
}
/** A clause's content words for a hedge's scope: numbers, run-on words, hedge modifiers and hedges aside. */
const scopeWords = (text: string): string[] =>
  contentTokens(text).filter((t) => !isNumberToken(t) && !RUN_ON_WORDS.has(t) && !HEDGE_MODIFIERS.has(t) && !isEntryWord(t, HEDGE_WORDS));

/**
 * The anchor's negation the slots leave out while it bears on what they state (P9d, Should 3): the
 * first `NEGATION` word of a clause (`hedgeClauses`) the slots touch at all — one covered content word
 * of the clause, or of the claim a restriction's clause restricts, or a clause with no other content
 * word —, else null. Stricter than a qualifier's half (review P9D-COR-1): „Mittelwert: kein robustes
 * Maß bei schiefen Verteilungen mit Ausreißern“ for „Mittelwert: robustes Maß“ covers two of six words
 * and still states the opposite. A negation in a clause the slots never touch stays out of scope, and a
 * verifier's quote widened into the line above a definition („Immuntoleranz ist … nicht mehr gegeben“)
 * is checked on the anchor instead (`src/lib/concepts/concept-verify.ts › slotCheck`).
 */
export function negationInScope(anchorNorm: string, S: Cover): string | null {
  const touched = (ws: readonly string[]) => !ws.length || ws.some((t) => covered(t, S));
  for (const { clause, before } of hedgeClauses(dropNotOnly(anchorNorm))) {
    for (const h of findEntries(clause, NEGATION)) {
      if (touched(scopeWords(`${clause.slice(0, h.at)} ${clause.slice(h.at + h.text.length)}`)) || (before !== null && touched(scopeWords(before)))) return h.text;
    }
  }
  return null;
}

/**
 * The anchor's directions in the clauses the slots touch (P9e, with Must 4's „verkuerz*“): a clause
 * (`hedgeClauses`) with a direction word counts when the slots cover one of its other content words, or
 * of the claim a restriction's clause restricts, or when it has none beside its direction words („X:
 * steigt“). An example drops a direction only there (`concept-anchor.ts › checkSlots`): the examples
 * „Kugelzellanämie, …“ read from „Hämolyse, verkürzte Lebensdauer (Kugelzellanämie, …)“ drop none, the
 * example „Varianz: bei Ausreißern“ read from „Varianz steigt bei Ausreißern“ still does.
 */
export function directionsInScope(anchorNorm: string, S: Cover): Set<"up" | "down"> {
  const out = new Set<"up" | "down">();
  const touched = (ws: readonly string[]) => ws.some((t) => covered(t, S));
  for (const { clause, before } of hedgeClauses(anchorNorm)) {
    const dirs = directionsOf(clause);
    if (!dirs.size) continue;
    const ws = scopeWords(clause).filter((t) => !directionsOf(t).size);
    if (!ws.length || touched(ws) || (before !== null && touched(scopeWords(before)))) dirs.forEach((d) => out.add(d));
  }
  return out;
}

/** The directions a slot's comparison claims before a number (P9b, Could F15): „> 450“ rises
 *  above a threshold, „< 150“ falls below it. */
export function thresholdDirections(norm: string): Set<"up" | "down"> {
  const out = new Set<"up" | "down">();
  for (const c of comparisonsOf(norm)) {
    if (c.right === null || !isNumberToken(c.right)) continue;
    if (c.op === ">" || c.op === ">=") out.add("up");
    if (c.op === "<" || c.op === "<=") out.add("down");
  }
  return out;
}

/** Words a line runs on after („… während des“ / „gesamten …“): articles, prepositions,
 *  conjunctions (German and English); a qualifier's scope leaves them out too. Normalised. */
export const RUN_ON_WORDS: ReadonlySet<string> = new Set([
  "der", "die", "das", "des", "dem", "den", "ein", "eine", "einer", "eines", "einem", "einen", "und", "oder", "sowie", "bzw", "als", "wie",
  "im", "in", "ins", "am", "an", "auf", "aus", "bei", "beim", "mit", "von", "vom", "zu", "zum", "zur", "fuer", "ueber", "unter", "durch",
  "nach", "vor", "gegen", "ohne", "um", "zwischen", "waehrend", "dass", "wenn", "weil", "nicht", "sich",
  "the", "a", "an", "of", "and", "or", "to", "in", "on", "at", "by", "for", "with", "from", "as", "than", "that", "between", "during",
]);
