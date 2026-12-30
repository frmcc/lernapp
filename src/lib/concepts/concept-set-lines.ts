/**
 * How a list answer's lines read, split from `concept-keyed-grade.ts` along the size cap (P9h2): an answer's lines
 * (`splitSetAnswer`: newlines, semicolons and commas, a line numbered inline, list numbers and bullets), what joins two
 * members within a piece (`JOINERS`) and [P9h2] a line's name beside its aside (`asidesOf`: a trailing parenthetical
 * either way, the two sides of a `SEPARATOR`, a member's number tag); [P9h3] a member's name by its head where the
 * members share a class word the cue names (`tailHeads`); [P9h5, X2] a head his cue names stripped from the members that carry it and
 * from a line (`cueHeadOf`), and a line's arrow-joined members apart (`arrowPieces`); a key's set siblings by the module lexicon
 * (`setSiblings`, `namesSibling`: `concept-match-world.ts › keyWorld`'s code-final closer terms); [P9h6] a member a line's bracket names
 * beside the one it hits (`bracketPair`). `concept-keyed-grade.ts › gradeSet` matches them against the members. Pure; raw strings in.
 */
import type { LexiconTerm } from "@/lib/concepts/concept-item-types";
import { abbreviatedName } from "@/lib/concepts/concept-code-labels";
import { headTwin } from "@/lib/concepts/concept-head-names";
import { STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { wordForm } from "@/lib/concepts/concept-match-natural";
import { LINKING, NUMBER_FOLD_MIN, numberPair } from "@/lib/concepts/concept-match-shapes";
import { compactForm, normalizeDe, stripLeading, tokensOf, withParts } from "@/lib/concepts/concept-normalize";
import { valueNamesOf } from "@/lib/concepts/concept-numbered-frame";

const LIST_NUMBER = /^\s*\(?\d{1,2}[.)]\s*/;
/** [P9h2] A Roman list number of two or more letters („II.“, „IV)“; „I.“ and „V.“ are `LIST_LETTER`'s). */
const LIST_ROMAN = /^\s*\(?(?:i{2,3}|iv|vi{1,3}|ix|xi{1,2})[.)]\s+/i;
const LIST_LETTER = /^\s*\(?[a-z][.)]\s+/i;
const LIST_BULLET = /^\s*[-–—•*·▪◦‣●○■□>]+\s*/;
/** „und“, "and", „sowie“, „&“, „+“, an arrow („→“, „->“) and „/“ between words (never between
 *  digits) join two members — split only where the whole piece is no member. */
export const JOINERS = /\s+(?:und|and|sowie|&|\+)\s+|\s*(?:->|=>|→|⇒|⟶)\s*|(?<!\d)\s*\/\s*(?!\d)/i;
/** [P9h2] What sets a name beside its aside within one line: an arrow, a colon, „=“, a spaced dash („Typ I: Sofort-Typ“). */
export const SEPARATOR = /\s*(?:->|=>|→|⇒|⟶)\s*|\s*[:=]\s*|\s+[–—-]\s+/;
/** An enumerator inside a line („1. Median 2. Modus“, „1) … 2) …“); never a decimal. */
const INLINE_NUMBER = /\s\(?(\d{1,2})[.)]\s/g;

/** [P9h5 review, FID-6] Roman numerals I–XII as a list counts them (upper-case). */
const ROMAN_COUNT = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
/** [P9h5 review, FID-6] A line numbered „I. … II. … III. …“ (a point or bracket after each) split where the count goes on, as
 *  `splitEnumerated` splits „1. … 2. …“: run 11's I–IV typology and the review's „I. Nominalskala II. Ordinalskala III. … IV. …“ were
 *  one line, a hedge (0 of 4), where „1. … 2. …“ scored 4 of 4. */
function splitRoman(line: string): string[] {
  const at = ROMAN_COUNT.indexOf(/^\s*\(?([IVX]{1,4})[.)]\s/.exec(line)?.[1] ?? "");
  if (at < 0) return [line];
  const parts: string[] = [];
  let next = at + 1, start = 0;
  for (const m of line.matchAll(/\s\(?([IVX]{1,4})[.)]\s/g)) {
    if (ROMAN_COUNT.indexOf(m[1]) !== next) continue;
    parts.push(line.slice(start, m.index));
    start = (m.index ?? 0) + 1;
    next++;
  }
  return [...parts, line.slice(start)];
}

/** A line numbered „1. … 2. … 3. …“ split where the count goes on („Fehler 1. Art“ stays whole:
 *  its number does not continue the count); [P9h5 review, FID-6] Roman ones too (`splitRoman`). */
function splitEnumerated(line: string): string[] {
  const first = /^\s*\(?(\d{1,2})[.)]\s/.exec(line);
  if (!first) return splitRoman(line);
  const parts: string[] = [];
  let next = Number(first[1]) + 1;
  let start = 0;
  for (const m of line.matchAll(INLINE_NUMBER)) {
    if (Number(m[1]) !== next) continue;
    parts.push(line.slice(start, m.index));
    start = (m.index ?? 0) + 1;
    next++;
  }
  return [...parts, line.slice(start)];
}

/** A piece without the list number, Roman number, letter or bullet at its start. */
const unmarked = (s: string): string => s.replace(LIST_NUMBER, "").replace(LIST_ROMAN, "").replace(LIST_LETTER, "").replace(LIST_BULLET, "").trim();

/** A line's pieces at semicolons and commas (never a decimal comma between two digits); with
 *  balanced parentheses only outside them (P9f: „Median (Lage, robust)“ stays one). [P9h5, SYS10-3] A run of adjacent pieces
 *  `whole` reads as one member stays one piece, the longest run first: run 10's first Forschungsprozess box „Wundern, Raten,
 *  Fragen“ (p23) fell into three misses, so every recall of the process was partial — for the blind check and for him. */
function splitPieces(line: string, whole?: (text: string) => boolean): string[] {
  const cuts: number[] = [];
  let depth = 0;
  for (let i = 0; i < line.length && depth >= 0; i++) {
    const c = line[i];
    depth += c === "(" ? 1 : c === ")" ? -1 : 0;
    if (!depth && (c === ";" || (c === "," && !(/\d/.test(line[i - 1] ?? "") && /\d/.test(line[i + 1] ?? ""))))) cuts.push(i);
  }
  if (depth) return line.split(/;|(?<!\d),|,(?!\d)/);
  const starts = [-1, ...cuts].map((at) => at + 1), ends = [...cuts, line.length];
  if (!whole || !cuts.length) return starts.map((at, k) => line.slice(at, ends[k]));
  const out: string[] = [];
  for (let i = 0; i < starts.length;) {
    let j = starts.length - 1;
    while (j > i && !whole(unmarked(line.slice(starts[i], ends[j])))) j--;
    out.push(line.slice(starts[i], ends[j]));
    i = j + 1;
  }
  return out;
}

/** [P9h5 review, FID-6] Lines that each open with the next Roman numeral and a space, no point („I Nominalskala, II Ordinalskala,
 *  …“: the review's 2 of 4), without it — only a count of ≥ 2 lines from I on; Arabic numbers without a point stay (a quantity). */
function uncountedRoman(lines: readonly string[]): string[] {
  const m = lines.map((l) => /^\(?([IVX]{1,4})\)?\s+(\S.*)$/.exec(l));
  return lines.length >= 2 && m.every((x, i) => x && x[1] === ROMAN_COUNT[i]) ? m.map((x) => (x as RegExpExecArray)[2]) : [...lines];
}
/** [P9h5 review, GEN-B4] German elliptical coordination: „X-“ before „,“ or „und“/„oder“/„sowie“ takes the tail of the coordination's
 *  last word W (`tailOf(W)`: what the members or the cue name as its head; „-H“ of a hyphenated W): „Inhalts-, Kriteriums- und
 *  Konstruktvalidität“, „Retest-, Paralleltest- und Split-Half-Reliabilität“, „Nominal-, Ordinal-, Intervall-, Verhältnisskala“ graded
 *  1 of 3 or 4 — and L33's own list as „Alarm-, Resistenz- und Erschöpfungsphase“. */
const ELLIPSIS = /((?:[\p{L}\d][\p{L}\d-]*-\s*(?:,\s*|\s+(?:und|oder|sowie|bzw\.?)\s+))+)([\p{L}\d][\p{L}\d-]*[\p{L}\d])/gu;
function expandEllipses(line: string, tailOf: (word: string) => string | null): string {
  return line.replace(ELLIPSIS, (all, lead: string, word: string) => {
    const tail = tailOf(word) ?? (/-/.test(word) ? word.slice(word.lastIndexOf("-")) : null);
    return tail ? lead.replace(/([\p{L}\d])-(?=\s*(?:,|und\b|oder\b|sowie\b|bzw\b))/gu, (_: string, c: string) => `${c}${tail}`) + word : all;
  });
}

/**
 * The lines of a list answer: newlines, semicolons and commas (`splitPieces`), a line numbered
 * inline („1. X 2. Y“), list numbers ([P9h2] Roman ones too, „II.“) and bullets at a line's start removed. „und“,
 * arrows and „/“ are split later, by `gradeSet`, only where the whole piece is no member („Minimum und Maximum“
 * stays one). [P9h5, SYS10-3] `whole`: does a run of pieces name one member whose label holds a comma (`gradeSet`'s)?
 * [P9h5 review, GEN-B4, FID-6] An elliptical coordination completed first (`expandEllipses` with `tailOf`), an undotted Roman count
 * dropped last (`uncountedRoman`).
 */
export function splitSetAnswer(answer: string | readonly string[], whole?: (text: string) => boolean, tailOf?: (word: string) => string | null): string[] {
  const pieces = typeof answer === "string" ? [answer] : [...answer];
  return uncountedRoman(pieces
    .flatMap((s) => (s ?? "").split(/\r?\n/).flatMap((line) => splitPieces(tailOf ? expandEllipses(line, tailOf) : line, whole)))
    .flatMap(splitEnumerated)
    .map(unmarked)
    .filter(Boolean));
}

/** [P9h5 review, GEN-B4] The tail an elliptical coordination's last word W lends its other parts (`expandEllipses`): the compound tail every
 *  member's label ends in (≥ 4 letters, a hyphen before it kept: „validität“, „skala“, „-Reliabilität“), else a head his cue names in any
 *  number (`concept-match-natural.ts › wordForm`: „Phasen“ → the „phase“ of L33's „Erschöpfungsphase“) — W must end in it; else null. */
export function ellipsisTail(labels: readonly string[], cue: string | null | undefined): (word: string) => string | null {
  const low = labels.map((l) => l.trim().toLowerCase()), last = (l: string, n: number) => l[l.length - 1 - n];
  let n = 0;
  while (low.length >= 2 && low.every((l) => l.length > n + HEAD_MIN_LETTERS && last(l, n) === last(low[0], n) && /[\p{L}-]/u.test(last(l, n)))) n++;
  const shared = (low[0]?.slice(low[0].length - n).match(/\p{L}/gu) ?? []).length >= 4 ? low[0].slice(low[0].length - n) : null;
  const cueWords = withParts(tokensOf(normalizeDe(cue ?? ""))).filter((t) => /^[a-z]{4,}$/.test(t) && !STOPWORDS.has(t));
  return (word) => {
    const w = word.toLowerCase();
    if (shared && w.endsWith(shared) && w.length > shared.length) return word.slice(word.length - shared.length);
    for (let k = HEAD_MIN_LETTERS; k <= w.length - 4; k++) if (cueWords.some((c) => wordForm(norm(w.slice(k)), c) !== null)) return word.slice(k);
    return null;
  };
}

/** A line's trailing parenthetical („Typ-I-Quadratsumme (sequenziell)“, run 4 R17): the name before it, what it encloses. */
export const TRAILING_PARENS = /^(.*?\S)\s*\(([^()]*)\)\s*$/;

/** [P9h2] A line's (name, aside, aside in pieces) readings beyond as written, in order: the name before a trailing
 *  parenthetical (P9f, run 4 R17), then what it encloses before what precedes it; the two sides of its first `SEPARATOR`,
 *  either way; a member's number tag (`tagOf`, up to three words) before or after the rest. */
export function asidesOf(text: string, tagOf: (t: string) => number | null): [string, string, boolean][] {
  const out: [string, string, boolean][] = [];
  const p = TRAILING_PARENS.exec(text), s = SEPARATOR.exec(text);
  if (p) out.push([p[1], p[2], false], [p[2], p[1], true]);
  const a = s ? text.slice(0, s.index).trim() : "", b = s ? text.slice(s.index + s[0].length).trim() : "";
  if (a && b) out.push([a, b, true], [b, a, true]);
  const words = text.split(/\s+/).filter(Boolean);
  for (let k = 1; k <= 3 && k < words.length; k++) {
    const lead = words.slice(0, k).join(" "), trail = words.slice(-k).join(" ");
    if (tagOf(lead) !== null) out.push([words.slice(k).join(" "), lead, false]);
    if (tagOf(trail) !== null) out.push([words.slice(0, -k).join(" "), trail, false]);
  }
  return out;
}

/** [P9h6] Words a bracket may hold beside the member it names, normalised („davon … als Sonderform“, „inkl.“, "special case"). */
const BRACKET_FILLERS: ReadonlySet<string> = new Set(["davon", "inkl", "inklusive", "einschliesslich", "als", "sonderform", "sonderformen", "spezialfall",
  "spezialfaelle", "incl", "including", "special", "case", "cases"]);
/** [P9h6 review GEN-2] The fillers that print a hierarchy (`BRACKET_FILLERS` but „als“, "case"): a bracket holding one nests its member. */
const NESTING: ReadonlySet<string> = new Set([...BRACKET_FILLERS].filter((w) => !["als", "case", "cases"].includes(w)));
/** [P9h6 review GEN-2] A bracket that states an equation or a synonym, an example or a doubt: „=“, „d.h.“, „i.e.“, „sog.“, „z.B.“/„e.g.“,
 *  „auch“, „also“, „aka“, a trailing „?“ — its member is the line's own under another name, never a second one. Normalised. */
const BRACKET_GLOSS = /^\s*=|\s=(?=\s|$)|(?:^|\s)(?:d\.?\s?h\.?|i\.?\s?e\.?|e\.?\s?g\.?|z\.?\s?b\.?|sog\.?|auch|also|aka)(?=\s|$)|\?\s*$/;
/** [P9h6, review objection B-bracket-contrast] Hedges, contrasts and negations („oder“, „im Gegensatz zu“, „anders als“, „statt“, „nicht“,
 *  „kein…“, „ohne“, „außer“, "instead of", "rather than", "except") and, on the safe side, a comparison's pointers („Gegenteil“, „im
 *  Unterschied zu“, „vgl.“, „siehe“): a bracket holding one names no member beside the line's own. Normalised. */
const BRACKET_STOPS: ReadonlySet<string> = new Set(["oder", "or", "bzw", "beziehungsweise", "vs", "versus", "alternativ", "gegensatz", "gegenteil", "unterschied",
  "anders", "statt", "anstatt", "anstelle", "nicht", "ohne", "ausser", "vgl", "siehe", "unlike", "instead", "rather", "not", "except", "no", "nor", "cf", "opposite"]);

/**
 * [P9h6, run-13 S5 (IT13-9, K13-4)] A piece whose trailing bracket names a member beside the one its name hits, as its two lines (the
 * name, the bracket without its filler words: `BRACKET_FILLERS`), else null — so both members count. [P9h6 review GEN-2] Only where the
 * slide prints the nesting: the bracket holds a hierarchy filler (`NESTING`: „Sonderform“, „davon“, „inkl.“) or its member is printed
 * under a lead that is not its own label (`nested(i)`: the secret member's `nested`, `team-items-context.ts › nestedMember`), never a
 * gloss (`BRACKET_GLOSS`: „Nominalskala (= Ordinalskala)“, „(d.h. …)“, „(sog. …)“, „(auch …)“, „(Ordinalskala?)“ graded 4 of 4 in the
 * review's probe) — and never in an ordered recall (`concept-keyed-grade.ts › gradeSet`: run 11's „Alarmreaktion (Phase der
 * Resistenz)“ merged two steps into one and graded 3 of 3). Run 13's L18 („Nenne die vier
 * Möglichkeiten der Ausprägungen von Variablen.“) graded the slide's own hierarchy „kategorial (Sonderform: dichotom/binär) | diskret |
 * kontinuierlich/stetig“ and „kategorial (davon dichotom/binär als Sonderform) | …“ 3 of 4: p26 prints „dichotom/binär“ as a sub-bullet
 * „Sonderform:“ of „kategorial“, the list holds it as a fourth member. Never when the piece as written is a member (a label with a
 * bracket), never a bracket with a hedge, contrast or negation (`BRACKET_STOPS`: „kategorial (oder dichotom)“, „… (im Gegensatz zu
 * metrisch)“ grade as before), never one with a number, a hyphen part too (a member's tag keeps P9h2's rule; P9f's „Typ-I-Quadratsumme
 * (Typ-II-Quadratsumme)“ hits neither). `hit`: the member a text names (asides read);
 * `other(text, i)`: the member other than `i` a text names as written (`i` = -1: any).
 */
export function bracketPair(piece: string, hit: (text: string) => number | null, other: (text: string, not: number) => number | null,
  nested: (member: number) => boolean = () => false): [string, string] | null {
  const p = TRAILING_PARENS.exec(piece.trim());
  if (!p || other(piece, -1) !== null || BRACKET_GLOSS.test(normalizeDe(p[2]).trim())) return null;
  const words = p[2].split(/\s+/).map((w) => w.replace(/^[:;,.]+|[:;,]+$/g, "")).filter(Boolean), keys = words.map((w) => normalizeDe(w).replace(/[^a-z0-9]/g, ""));
  if (keys.some((k) => BRACKET_STOPS.has(k) || k.startsWith("kein")) || words.some((w) => /\d/.test(w) || w.split(/[-/]/).some((x) => /^[IVX]{1,4}\.?$/.test(x)))) return null;
  const inner = words.filter((_, k) => !BRACKET_FILLERS.has(keys[k])).join(" ").replace(/[.:]+$/, "").trim(), at = inner ? hit(p[1]) : null;
  const b = at === null ? null : other(inner, at);
  return b !== null && (keys.some((k) => NESTING.has(k)) || nested(b)) ? [p[1].trim(), inner] : null;
}

/** A head with fewer letters names no member alone („F“ of „F-Verteilung“). */
const HEAD_MIN_LETTERS = 4;
/**
 * [P9h3, R3] Each member's head where every member's name ends in one word his cue names. Run 8's L28 („Nenne die drei
 * Formen von Anämien bezüglich der Erythrozyten.“, members „Mikrozytäre | Normozytäre | Makrozytäre Anämie“) graded the
 * natural „mikrozytär | normozytär | makrozytär“ 0 of 3: the shared last word is the list's class, which the cue already
 * names (as written, in the other number or inside a compound of it: „Anämien“, „Anämieformen“), so the head alone names
 * its member („Mikrozytäre“; „mikrozytär“ is its other ending). A head of ≥ `HEAD_MIN_LETTERS` letters that is no other
 * member's name or head; a label with „/“ or brackets (several names), a member that is the class word alone, or a class
 * the cue does not name adds none. [P9h5, X2] Plus each name without the head his cue names that ≥ 2 members carry (`cueHeadOf`).
 * [P9h5 review, FID-6] Plus each part of an alias-list label „X/ Y“ (`aliasPartsOf`, X5's rule of `concept-twin-names.ts › aliasParts`):
 * run 11's member IV „Konversionsstörungen/ dissoziative Störungen …“ and the review's „Streuung/ Dispersion“ graded „Konversionsstörungen“,
 * „Streuung“ a miss (closer term, no match) — never a part another member is called by.
 */
export function tailHeads(labels: readonly string[], cue: string | null | undefined, forms: readonly (readonly string[])[] = []): string[][] {
  const extra = cueHeadOf(labels, cue, forms)?.shorts ?? labels.map((): string[] => []);
  const key = (x: string) => compactForm(stripLeading(normalizeDe(x))), names = labels.map((l, i) => [l, ...(forms[i] ?? [])].map(key));
  const alias = labels.map((l, i) => aliasPartsOf(l).filter((p) => !names.some((ns, j) => j !== i && ns.includes(key(p)))));
  return classHeads(labels, cue).map((h, i) => [...new Set([...h, ...extra[i], ...alias[i]])]);
}
/** [P9h5 review, FID-6] The parts of an alias-list label „X/ Y“ (a slash between words, none inside brackets), each a word of ≥ 3 letters
 *  or an acronym, else none („Punkte/h“, „mmol/l“ are a unit). `concept-twin-names.ts › aliasParts` is the join's copy of the rule; this
 *  file cannot import it (that module reads the item terms, which read the matcher, which reads this file). */
export function aliasPartsOf(label: string): string[] {
  const parts = /[([][^)\]]*\/[^)\]]*[)\]]/.test(label) ? [] : valueNamesOf(label.trim());
  return parts.length >= 2 && parts.every((p) => /\p{L}{3,}/u.test(p) || /^\p{Lu}{2,}$/u.test(p)) ? parts : [];
}

/** P9h3's shared last word (`tailHeads`). */
function classHeads(labels: readonly string[], cue: string | null | undefined): string[][] {
  const none = labels.map((): string[] => []);
  const parts = labels.map((l) => (/[/()]/.test(l) ? null : /^(.*\p{L}.*?)[\s-]+(\p{L}+)$/u.exec(l.trim())));
  if (labels.length < 2 || parts.some((m) => !m)) return none;
  const tail = normalizeDe(parts[0]![2]), same = (a: string, b: string) => a === b || numberPair(a, b);
  const named = withParts(tokensOf(normalizeDe(cue ?? ""))).some((w) => same(w, tail) || (tail.length >= NUMBER_FOLD_MIN && (w.startsWith(tail) || w.endsWith(tail))));
  if (!named || parts.some((m) => !same(normalizeDe(m![2]), tail))) return none;
  const heads = parts.map((m) => m![1].trim()), key = (x: string) => compactForm(stripLeading(normalizeDe(x)));
  return heads.map((h, i) => ((h.match(/\p{L}/gu) ?? []).length >= HEAD_MIN_LETTERS
    && !labels.some((l, j) => j !== i && (key(l) === key(h) || key(heads[j]) === key(h))) ? [h] : []));
}

/** [P9h5, X2] Genitive articles between a head and the noun it names (normalised). */
const GENITIVE_HEAD: ReadonlySet<string> = new Set(["der", "des", "dem", "den"]);
/** A raw name's words, a leading article off. */
const rawWords = (s: string): string[] => s.trim().replace(/^(?:der|die|das|the)\s+/i, "").split(/\s+/).filter(Boolean);
const norm = (s: string): string => normalizeDe(s).replace(/[^a-z]/g, "");

/** [P9h5 review, GEN-B4] Is `x` the head `c` in some number or case (`concept-match-natural.ts › wordForm`, Latin plurals too) — or, a head
 *  of 3–4 letters, with a plain plural ending („Typ“ / „Typen“)? */
const headOf = (x: string, c: string): boolean => x.length >= 3
  && (wordForm(x, c) !== null || (x.length < NUMBER_FOLD_MIN && ["e", "en", "n", "s"].some((e) => c === x + e || x === c + e)));
/** [P9h5 review, GEN-B4] The compound tail every label ends in (normalised, ≥ 4 letters, each label longer by ≥ `HEAD_MIN_LETTERS`), when
 *  a word of his cue opens with it in some number: the list's title in the cue („Nenne die vier Skalenniveaus.“ over „Nominalskala |
 *  Ordinalskala | Intervallskala | Verhältnisskala“: „skalen“ = „skala“) — else null. The review graded „nominal, ordinal, intervall,
 *  verhältnis“ 0 of 4 there. */
function titleTail(labels: readonly string[], words: readonly string[]): string | null {
  const low = labels.map(norm);
  let n = 0;
  while (low.length >= 2 && low.every((l) => l.length > n + HEAD_MIN_LETTERS && l[l.length - 1 - n] === low[0][low[0].length - 1 - n])) n++;
  for (let k = n; k >= 4; k--) {
    const t = low[0].slice(low[0].length - k);
    if (words.some((w) => [...w].some((_, j) => j >= 2 && headOf(w.slice(0, j + 1), t)))) return t;
  }
  return null;
}

/** The name left when the head `c` (his cue's word, `concept-match-natural.ts › wordForm` in any number or case) is stripped: X of
 *  „H d(er|es|em|en) X“ (also without a genitive „-s“, „-es“), or one word's rest before a tail that is `c` — with and without a
 *  linking letter (`concept-match-shapes.ts › LINKING`) —, each of ≥ `HEAD_MIN_LETTERS` letters; else none. */
function headParts(name: string, c: string): string[] {
  const w = rawWords(name), head = (x: string) => headOf(x, c);
  const cut = (x: string, ends: readonly string[]) => [x, ...ends.filter((l) => l && x.toLowerCase().endsWith(l)).map((l) => x.slice(0, -l.length))];
  const out = (xs: string[]) => xs.filter((x) => norm(x).length >= HEAD_MIN_LETTERS);
  if (w.length === 3 && GENITIVE_HEAD.has(norm(w[1])) && head(norm(w[0]))) return out(cut(w[2], ["s", "es"]));   // „Lernens“ → „Lernen“
  if (w.length !== 1) return [];
  const at = [...w[0]].findIndex((_, k) => k >= HEAD_MIN_LETTERS && head(norm(w[0].slice(k))));
  return at < 0 ? [] : out(cut(w[0].slice(0, at).replace(/-$/, ""), LINKING));
}

/**
 * [P9h5, X2] The head his cue names in any number or case that ≥ 2 members carry — as a genitive head („Phase der Resistenz“) or a compound
 * tail („Resistenzphase“), in a label or a form (`forms`) —: each member's names without it (`shorts`), the members that lack it
 * (`lacks`), and a line without it (`strip`: „Alarmreaktionsphase“ → „Alarmreaktion“; „Phase der Erholung“ → „Erholung“, still no
 * member). Run 11's L33 (cue „Nenne die drei Phasen des Stressmodells …“, members „Alarmreaktion | Phase der Resistenz | Phase der
 * Erschöpfung“) graded the natural „Alarmreaktion | Resistenz | Erschöpfung“ 1 of 3. Null when no cue word is such a head. [P9h5 review,
 * GEN-B4] A head in a Latin plural („Stadien“ / „-stadium“) or of 3–4 letters („Typen“ / „-typ“: `headOf`), and the labels' shared compound
 * tail a cue word opens with (`titleTail`), count too.
 */
export function cueHeadOf(labels: readonly string[], cue: string | null | undefined, forms: readonly (readonly string[])[] = [])
  : { shorts: string[][]; lacks: boolean[]; strip: (text: string) => string[] } | null {
  const words = [...new Set(withParts(tokensOf(normalizeDe(cue ?? ""))).filter((t) => /^[a-z]{4,}$/.test(t) && !STOPWORDS.has(t)))];
  const key = (x: string) => compactForm(stripLeading(normalizeDe(x))), title = titleTail(labels, words);
  for (const c of [...words, ...(title ? [title] : [])]) {
    const parts = labels.map((l, i) => [l, ...(forms[i] ?? [])].flatMap((n) => headParts(n, c)));
    if (parts.filter((p) => p.length).length < 2) continue;
    const names = labels.map((l, i) => new Set([l, ...(forms[i] ?? [])].map(key)));
    const shorts = parts.map((p, i) => [...new Set(p)].filter((x) => !names[i].has(key(x)) && !names.some((n, j) => j !== i && (n.has(key(x)) || parts[j].some((y) => key(y) === key(x))))));
    return { shorts, lacks: parts.map((p) => !p.length), strip: (text) => headParts(text, c) };
  }
  return null;
}

/** [P9h5, X2] Arrows between a line's members („Alarmreaktion → Resistenzphase → Erschöpfungsphase“). */
const ARROW_JOIN = /\s*(?:->|=>|→|⇒|⟶)\s*/;

/** [P9h5, X2] A piece's arrow-separated parts when they hit ≥ 2 members (`hit`: the member a text names, or null), else null — split
 *  even where the whole piece reads as its first member beside an aside (`asidesOf`); never where a member's label holds an arrow. */
export function arrowPieces(piece: string, hit: (text: string) => number | null, labels: readonly string[]): string[] | null {
  const parts = piece.split(ARROW_JOIN).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2 || labels.some((l) => ARROW_JOIN.test(l))) return null;
  return new Set(parts.map(hit).filter((h) => h !== null)).size >= 2 ? parts : null;
}

/** [P9h5, X1] Two names one: equal after normalising and articles, word for word in another number or inflection
 *  (`concept-match-natural.ts › wordForm`), or „X“ ≈ „X-e H“ (`concept-head-names.ts › headTwin`). */
export function oneName(x: string, y: string): boolean {
  const key = (s: string) => compactForm(stripLeading(normalizeDe(s))), words = (s: string) => tokensOf(stripLeading(normalizeDe(s)));
  const a = words(x), b = words(y);
  return key(x) === key(y) || (a.length > 0 && a.length === b.length && a.every((t, i) => wordForm(t, b[i]) !== null)) || headTwin(x, y, null);
}

/** [P9h5, X1] A key's set siblings: a list line's other members (`lineSiblings`) and the list members (`LexiconTerm.setId`) of every set a
 *  member term of the key's fact (`ownerId`) belongs to — or, keyed on another fact, a member term its names (`named`) name: run 11's L3
 *  keyed „Somatopsychische Störungen“ on its definition beside member I of p8's „I–IV“, so member II is a sibling. Never the key's own. */
export function setSiblings(ownerId: string, named: readonly string[], lexicon: readonly LexiconTerm[], lineSiblings: readonly LexiconTerm[]): LexiconTerm[] {
  const mine = (t: LexiconTerm) => t.ownerId === ownerId || named.some((x) => oneName(x, t.label));
  const sets = new Set(lexicon.flatMap((t) => (t.ownerKind === "set_member" && t.setId && mine(t) ? [t.setId] : [])));
  return [...lineSiblings, ...lexicon.filter((t) => t.ownerKind === "set_member" && !!t.setId && sets.has(t.setId) && !mine(t))];
}

/** [P9h5, X1] Does a term name one of `siblings` — one name (`oneName`) with a sibling's name, form, a part of its „X/ Y“
 *  (`concept-numbered-frame.ts › valueNamesOf`) or its „X (Y)“ (`concept-code-labels.ts › abbreviatedName`)? */
export function namesSibling(t: LexiconTerm, siblings: readonly LexiconTerm[]): boolean {
  const call = (s: LexiconTerm) => [s.label, ...s.forms].flatMap((y) => [y, ...valueNamesOf(y), ...(abbreviatedName(y) ?? [])]);
  return siblings.some((s) => [t.label, ...t.forms].some((x) => call(s).some((y) => oneName(x, y))));
}
