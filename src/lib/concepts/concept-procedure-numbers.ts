/**
 * The numbers of an Übungsblatt's Musterlösung as code reads them (book §7.13; D60; P14, split from
 * `concept-procedure.ts` along the size cap in the P14 review): the values a RESULT or FINAL prints
 * (`printedNumbers`) and the keys they become once their ANCHOR assigns each as printed
 * (`numberKeysOf`, `inAnchor`, `keysOf`) — copied, never computed. Its reader: the sheet's item
 * builder (`src/lib/concepts/concept-procedure.ts › checkProcedureTask`). The names the values take:
 * `src/lib/concepts/concept-procedure-labels.ts` (split along the size cap in the P14 last review).
 *
 * Pure: raw strings in; no DB, no model call, no date.
 */
// SECTIONS (grep "^// §"):
//   §1 printed numbers · §2 keys against their anchor
import type { NumberKey, ProcedureQuote } from "@/lib/concepts/concept-item-types";
import { normalizeDe, normalizeNumbers, stripQuotes } from "@/lib/concepts/concept-normalize";
import { joinSpacedSigns } from "@/lib/concepts/concept-procedure-keys";
import { continues, isInterval, JOINING_WORD, labelOf, trimMarks } from "@/lib/concepts/concept-procedure-labels";

type Lang = "german" | "english";

/** The label of a value the solution prints without one. */
const RESULT_LABEL: Record<Lang, string> = { german: "Ergebnis", english: "Result" };
/** A text on one line, whitespace collapsed. */
const oneLine = (s: string | null | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

// §1 printed numbers

/** A printed number of a RESULT or FINAL: label (null for a bare number), value, printed decimals, unit („%“ or one word). */
export interface PrintedNumber { label: string | null; value: number; decimals: number; unit: string | null }

/** A dash before a number is its sign („−0,41“). */
const DASHES = /[\u2010-\u2015\u2212]/g;
/** A thin or no-break space in a digit group is joined; a plain one is ambiguous (refused). */
const THIN_GROUP = /(\d)[\u00A0\u2007\u2009\u200A\u202F](?=\d{3}(?!\d))/g;
/** One printed number: thousands groups, a decimal comma or point, a lone leading mark („.032“). */
const PRINTED = /[+-]?(?:\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:[.,]\d+)?|[.,]\d+)/;
const BARE = new RegExp(`^(${PRINTED.source})(.*)$`);
/** „d.ddd“: thousands or a decimal? `normalizeNumbers` reads 1645 for „1.645“ (SK-03). */
const AMBIGUOUS = /^[+-]?[1-9]\d{0,2}\.\d{3}$/;
/** An exponent form: ·10ⁿ, ×10, 10^n, 10⁻ⁿ, e±n. */
const EXPONENT = /[·×*⋅∙∗]\s*10(?!\d)|10\s*\^|10\s*[⁻⁺]?[⁰¹²³⁴⁵⁶⁷⁸⁹]|\d\s*[eE]\s*[+-]?\s*\d/;
const COMPARISON = /[<>≤≥≠≶≷]/;
/** A RESULT or FINAL is one line of the Musterlösung (the corpus' longest: 72 characters): a longer one is refused before any
 *  pattern runs (P14 last review SEC-FIN-01: 6,000 characters stalled the drain for seconds or overflowed the stack). */
const PRINTED_MAX = 400;
/** Words trailing a value that are no unit. */
const NOT_UNITS: ReadonlySet<string> = new Set(["signifikant", "significant", "nicht", "not", "also", "somit", "damit", "hence", "thus", "und", "and", "oder", "or", "bzw"]);
const UNIT_WORD = /^\p{L}{1,12}$/u;
/** Another assignment after a „,“ or an „und“: ≤ 3 words of label, then „=“ or „≈“. */
const NEXT_ASSIGNMENT = /^\s*(?:[^\s=≈,;()]+\s+){0,2}[^\s=≈,;()]{1,30}(?:\([^()]*\))?\s*(?:=(?![=>])|≈)/;
const CONJUNCTION = /^\s(?:und|and|sowie)\s/i;
/** An arrow ends a chain like a comparison („SE = 1,21 → t = 2,15“; `concept-normalize.ts` reads them „ -> “ / „ => “). */
const ARROW = /[\u2190-\u21FF\u27F0-\u27FF\u2794-\u27BF\u2900-\u297F]/;
/** What may follow a number inside a computation: nothing, an operator (the dot, star and slash operators of an equation
 *  editor too: ⋅ ∙ ∗ ∕ ⁄), a closing bracket, a power, „%“, „!“ or „…“ — „|“ and „(“: `afterNumber`. */
const AFTER_NUMBER = /^\s*(?:$|[-+\u2010-\u2015\u2212*/·×÷:^±∓⋅∙∗∕⁄)\]}%‰!…\u00B2\u00B3\u00B9\u2070-\u207F])/;
/** A number inside a chain's part: digits not glued to a name („n1“ is one). */
const PART_NUMBER = /(?<![\p{L}\p{N}_])\d+(?:[.,]\d+)*/gu;
/** Words of three letters or more a computation may hold after a number: function names, spoken arithmetic („Wurzel aus 20“) and
 *  Greek letters spelled out („1 − beta“). An all-caps symbol (IQR, MSE) and a word right before „(“ (pnorm(2,1)) count too. */
const MATH_WORDS = /^(?:wurzel|sqrt|exp|log|var|kov|cov|kor|cor|corr|abs|min|max|sin|cos|tan|sum|summe|mean|aus|von|über|ueber|durch|mal|plus|minus|hoch|geteilt|alpha|beta|gamma|delta|epsilon|zeta|eta|theta|kappa|lambda|sigma|tau|phi|chi|psi|omega|rho)$/i;
/** A word of a chain's part. */
const WORD = /\p{L}[\p{L}\p{M}\p{N}_]*/gu;
/** A word of three letters or more (its leading letters). */
const longWord = (w: RegExpMatchArray): boolean => (/^\p{L}+/u.exec(w[0])?.[0].length ?? 0) >= 3;
/** A word a computation may hold: a math word, an all-caps symbol (IQR, MSE) or a function's name right before „(“. */
const isSymbol = (text: string, w: RegExpMatchArray): boolean =>
  MATH_WORDS.test(w[0]) || /^\p{Lu}[\p{Lu}\p{N}]+$/u.test(w[0]) || text[(w.index ?? 0) + w[0].length] === "(";

/** The indices of `s` at bracket depth 0 where `at(i)` holds. */
function topLevel(s: string, at: (i: number) => boolean): number[] {
  const out: number[] = [];
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if ((c === ")" || c === "]" || c === "}") && depth > 0) depth--;
    else if (depth === 0 && at(i)) out.push(i);
  }
  return out;
}
/** An assignment: „≈“, or an „=“ that is no part of „<=“, „>=“, „!=“, „==“ or „=>“. */
const isAssign = (s: string, i: number): boolean => s[i] === "≈" || (s[i] === "=" && !"<>!=".includes(s[i - 1] || "#") && s[i + 1] !== "=" && s[i + 1] !== ">");

/** A RESULT's segments: cut at „;“, and at a „, “ or „und“ opening another assignment („t(28) = 2,35, p = .026“ is two values, never
 *  p's under t's label); never inside brackets („F(2, 57)“). */
function segmentsOf(text: string): string[] {
  const cuts = topLevel(text, (i) => text[i] === ";"
    || (text[i] === "," && /\s/.test(text[i + 1] ?? "") && NEXT_ASSIGNMENT.test(text.slice(i + 1)))
    || (CONJUNCTION.test(text.slice(i)) && NEXT_ASSIGNMENT.test(text.slice(i).replace(CONJUNCTION, " "))));
  const out: string[] = [];
  let from = 0;
  for (const c of [...cuts, text.length]) {
    out.push(text.slice(from, c).replace(/^[\s,;]*(?:(?:und|and|sowie)\s+)?/i, ""));
    from = c + 1;
  }
  return out.map((s) => trimMarks(s.trim(), ".,;:!").trim()).filter(Boolean);
}

/** Value and decimals in `normalizeNumbers`' spelling; null for „d.ddd“. */
function readPrinted(token: string): { value: number; decimals: number } | null {
  if (AMBIGUOUS.test(token)) return null;
  const canon = normalizeNumbers(token.toLowerCase());
  const value = Number(canon);
  if (!Number.isFinite(value)) return null;
  const dot = canon.indexOf(".");
  return { value, decimals: dot < 0 ? 0 : canon.length - dot - 1 };
}

/** „%“ right after the number, or one trailing word of ≤ 12 letters; else null. */
function unitOf(after: string): string | null {
  const t = trimMarks(after.trim(), ".,;:!").trim();
  if (t.startsWith("%") || /^(?:prozent|percent)\b/i.test(t)) return "%";
  return UNIT_WORD.test(t) && !NOT_UNITS.has(t.toLowerCase()) ? t : null;
}

/** A fraction („1/6“) or digits split by a plain space („1 234“) after the value. */
const unreadableAfter = (after: string): boolean => /^\s*\/\s*\d/.test(after) || /^ \d/.test(after);

/** Whitespace, then a word (sticky: read at an index, never on a copy of the rest). */
const SPACE_WORD = /\s+\p{L}/uy;
/** A sentence's or a label's end at `i` before a word: „.“, „!“, „?“ or „,“ („1,21. Prüfgröße“, „1,21, gerundet“; never inside a
 *  number), or a „:“ written against its word („Prüfgröße: t“; a spaced „ : “ divides) — and [P14 last review COR-FIN-02] a „:“
 *  glued to a number before a space: „mit QS = 90: 90/9 = 10“ stops at QS = 90, never lends QS the 10. */
const clauseEnd = (s: string, i: number): boolean => {
  if (s[i] === ":" && /\d/.test(s[i - 1] ?? "") && /\s/.test(s[i + 1] ?? "")) return true;
  SPACE_WORD.lastIndex = i + 1;
  return (".!?,".includes(s[i]) || (s[i] === ":" && /\S/.test(s[i - 1] ?? ""))) && SPACE_WORD.test(s);
};

/**
 * Where a computation chain stops inside its part between two „=“/„≈“ (P14 review COR-02; r2 COR-01): at a top-level
 * comparison („2,35 > t_krit“), arrow („1,21 → t“) or sentence's or label's end („1,21. Prüfgröße: t“), or at a joining word
 * („2,35 bei α“) — the first one's index; -1 when the part is a computation („90 / 9“, „√(10/30)“, „Wurzel(…)“, „s / √n“).
 * Null, not readable safely, when before it a word stands right after a number („2,35 df“), a word of three letters or more
 * after one („1,21 (gerundet) t“, „1,21 – Prüfgröße t“; function names, spoken arithmetic, Greek letters, all-caps symbols and
 * a name before „(“ count as computation: „1 − beta“, „1,5 · IQR“, „pnorm(2,1)“), or a top-level number is followed by anything
 * but what may continue a computation (`afterNumber`: „1,21 (≈ 1,2) t“, „1,21 | t“): a second statement there would lend the
 * label the next value. [P14 visual-check review COR-01] An equation editor's chain reads too („1,66 ⋅ 0,5“, „2(1 − 0,975)“,
 * „|−2,6 / 0,85|“).
 */
function chainBreak(part: string): number | null {
  const words = [...part.matchAll(WORD)];
  let stop = topLevel(part, (i) => COMPARISON.test(part[i]) || ARROW.test(part[i]) || clauseEnd(part, i))[0] ?? -1;
  const joining = words.find((w) => JOINING_WORD.test(w[0]) && (stop < 0 || (w.index ?? 0) < stop));
  if (joining) stop = joining.index ?? 0;
  const region = stop < 0 ? part : part.slice(0, stop);
  const numbers = [...region.matchAll(PART_NUMBER)], first = numbers[0]?.index ?? Infinity;
  for (const w of words) {
    const at = w.index ?? 0;
    if (at >= region.length) break;
    if (/\d\s*$/.test(region.slice(0, at))) return null;
    if (at > first && longWord(w) && !isSymbol(part, w)) return null;
  }
  const top = new Set(topLevel(region, () => true));
  for (const m of numbers) if (top.has(m.index ?? 0) && !afterNumber(region, (m.index ?? 0) + m[0].length)) return null;
  return stop;
}

/** A bracket's content that computes: a digit or an arithmetic sign (P14 visual-check recheck RECHK-01). */
const COMPUTES = /[\d+\-\u2010-\u2015\u2212*/·×÷^√⋅∙∗∕⁄]/;
/** May what follows a top-level number at `end` continue a computation (`AFTER_NUMBER`)? [P14 visual-check review COR-01] Also
 *  an absolute value's closing „|“ („|−2,6 / 0,85|“: an odd count of „|“ before it — „1,21 | t“ has none), and a „(“ glued to
 *  the number as a product („2(1 − 0,975)“) whose content is a computation — a digit or an arithmetic sign (`COMPUTES`;
 *  recheck RECHK-01: „(ca.)“, „(KI)“, „(!)“ hold none), no „≈“, no comparison, no word of three letters or more but a symbol
 *  („1,21(gerundet)“, „2(≈ 1,2)“, „1,21(> 1)“ are remarks). */
function afterNumber(region: string, end: number): boolean {
  const rest = region.slice(end);
  if (AFTER_NUMBER.test(rest)) return true;
  if (/^\s*\|/.test(rest)) return (region.slice(0, end).match(/\|/g)?.length ?? 0) % 2 === 1;
  if (rest[0] !== "(") return false;
  let depth = 0, close = -1;
  for (let i = 0; i < rest.length && close < 0; i++) {
    if ("([{".includes(rest[i])) depth++;
    else if (")]}".includes(rest[i]) && --depth === 0) close = i;
  }
  const inner = close > 0 ? rest.slice(1, close) : "";
  return close > 0 && COMPUTES.test(inner) && !/[≈]/.test(inner) && !COMPARISON.test(inner) && ![...inner.matchAll(WORD)].some((w) => longWord(w) && !isSymbol(inner, w));
}

/** A chain's part before its stop that is one value: words without digits or operators („ca.“), then the number and what
 *  marks a value without computing — significance stars, „!“, „…“, „%“, „‰“, a remark in brackets after a space or one of
 *  „!“, „…“, „%“, „‰“ (recheck RC-01: „3,06** > t_krit“, „.40** (n = 30) >“) — and an ASCII arrow's shaft („1,21 -> t“, „-->“).
 *  An operator, a power („3,82² → SD“), a bracket glued to the number or its stars („2(1 − 0,975)“) or a „± …“ tail (a centre
 *  and its margin: „KI = 24,6 ± 1,67 → KI = […]“) makes it a formula. [P14 final review] A star run is taken whole and is
 *  stars only when its first star does not multiply — no digit, „(“ or „√“ after it, as `assignedValues` reads it
 *  („2 * (1 − 0,975)“, „3,82 ∗ (1/√20)“ are products; a run split star by star backtracked exponentially, SEC-01); „!“ marks
 *  only a number with decimals (`FACTORIAL`: „5! → 120“ is a factorial). */
const ONE_VALUE = new RegExp(String.raw`^\s*(?:[^\d\s=+\-*/·×÷^√⋅∙∗∕⁄()[\]{}|]+\s)?${PRINTED.source}(?:\s*(?:(?![*∗]\s*[\d(√])[*∗]+(?![*∗])|!|…|[%‰])|\s*(?<=[\s!…%‰])\([^()]*\))*\s*[-=]*\s*$`);
/** An integer glued to „!“: a factorial („5!“, „n = 4!“), never a marked value (P14 final review COR-02). */
const FACTORIAL = /(?<![\d.,])\d+!/;
/** The statement after a stop: the rest of the part past its stop (a joining word whole), a clause's label before it dropped
 *  („Einsetzen: SE“, „Hier: s²“); its leading words go with its label (`concept-procedure-labels.ts › labelOf`). */
function statementAfter(part: string, stop: number): string {
  const rest = JOINING_WORD.test(/^\p{L}+/u.exec(part.slice(stop))?.[0] ?? "") ? part.slice(stop).replace(/^\p{L}+/u, "") : part.slice(stop + 1);
  return rest.replace(/^.*[.:!?]\s+(?=\S)/u, "");
}

/** One segment's keys: [] for a comparison or plain text, null when its value cannot be read safely. Statement by statement: a
 *  formula before a stop, or a nameless step that `continues`, hands on to the statement after the stop — a loop, never a
 *  recursion (P14 last review SEC-FIN-01: a RESULT of „=→“ overflowed the stack). */
function segmentNumbers(text: string): PrintedNumber[] | null {
  let seg = text, outer: string | null = null, eqs: number[] = [], from = 0, to = 0;
  for (;;) {
    eqs = topLevel(seg, (i) => isAssign(seg, i));
    if (!eqs.length) {
      if (COMPARISON.test(seg)) return [];
      const s = seg.replace(DASHES, "-");
      if (EXPONENT.test(s)) return null;
      const m = BARE.exec(s);
      if (!m) return [];
      if (unreadableAfter(m[2])) return null;
      const unit = unitOf(m[2]);
      if (m[2].trim() && unit === null) return [];
      const n = readPrinted(m[1]);
      return n ? [{ label: null, ...n, unit }] : null;
    }
    // the value: the first number after the last „=“, or before where the chain stops („t = 2,35 > t_krit = 2,05“ → 2,35)
    [from, to] = [eqs[eqs.length - 1] + 1, seg.length];
    let next: string | null = null;
    for (let k = 0; k + 1 < eqs.length; k++) {
      const part = seg.slice(eqs[k] + 1, eqs[k + 1]), stop = chainBreak(part);
      if (stop === null) return null;
      if (stop < 0) continue;
      const after = `${statementAfter(part, stop)}${seg.slice(eqs[k + 1])}`;
      // an integer glued to the stopping „!“ is a factorial, no value („Anzahl = 5! Somit P = …“; P14 last review COR-FIN-03)
      const value = ONE_VALUE.test(part.slice(0, stop).replace(DASHES, "-")) && !FACTORIAL.test(part.slice(0, stop + 1))
        && !continues(seg.slice(0, eqs[0]), outer, after.slice(0, topLevel(after, (i) => isAssign(after, i))[0]));
      if (value) [from, to] = [eqs[k] + 1, eqs[k] + 1 + stop];
      else next = after;
      break;
    }
    if (next === null) break;
    // [P14 visual-check review COR-02] no value before the stop — a formula, then its substitution („SE = s/√n ⇒ SE = 1,66/√20 =
    // 0,37“): what follows is a statement of its own, never the formula's first digit („(n − 1)“)
    outer = labelOf(seg.slice(0, eqs[0]), outer);
    seg = next;
  }
  const rest = seg.slice(from, to).replace(DASHES, "-");
  if (EXPONENT.test(rest)) return null;
  const m = PRINTED.exec(rest);
  if (!m) return [];
  const after = rest.slice(m.index + m[0].length);
  if (unreadableAfter(after)) return null;
  const n = readPrinted(m[0]);
  // [P14 final review COR-02] an integer's „!“ is its factorial („Permutationen = 5! > 100“, „Anzahl = 5! → 120“): refused
  if (!n || (n.decimals === 0 && after.startsWith("!"))) return null;
  const label = labelOf(seg.slice(0, eqs[0]), outer, n);
  // [P14 last review LAST-COR-03] an interval is no value („KI = 24,6 ± 1,78“, „KI = 22,93 ≤ μ ≤ 26,27“): refused
  if (isInterval(label, after)) return null;
  return [{ label, ...n, unit: unitOf(after) }];
}

/**
 * The numbers a RESULT or FINAL prints (spec E2), per segment: the first number after its LAST „=“/„≈“ („s² = 90 / 9 = 10“ → 10, „p =
 * .032 < .05“ → .032) — or, where the chain stops at a comparison, an arrow, a sentence's end or a joining word, after the „=“ before
 * it („t = 2,35 bei df = 28“ → 2,35, „SE = 1,21 → t = 2,15“ → 1,21, „t = 3,06** > t_krit = 2,09“ → 3,06; `chainBreak`) —,
 * labelled by the text left of its first one without degrees of freedom („t(28)“ → t) and the words leading into it (`labelOf`);
 * without one a bare number („34,5 %“) is a key, a comparison or text none. [P14 visual-check review COR-02] A stop whose part
 * holds no single value (`ONE_VALUE`) — a formula, then its substitution („SE = s/√n ⇒ SE = 1,66/√20 = 0,37“, „s² = Σ(x −
 * x̄)²/(n − 1). Hier: s² = 90/9 = 10“) — opens a statement of its own after it, never the formula's first digit. German
 * spelling via `normalizeNumbers`; whitespace folded first (a tab or a line break splits digits like a space; a RESULT is one
 * line), a sign apart from its number joined („d = – 0,41“ → −0,41, `concept-procedure-keys.ts › joinSpacedSigns`; a dash
 * before a bare number at the start reads as a bullet: no key). [] = no key; null = refused: a line over `PRINTED_MAX`, an
 * exponent, a fraction, digits split by a space, „d.ddd“, an integer's factorial („5!“), a part of a chain `chainBreak` cannot
 * read safely, an interval („KI = 24,6 ± 1,78“, „KI = 22,93; 26,27“: a bare value after a labelled one).
 */
export function printedNumbers(text: string): PrintedNumber[] | null {
  const line = (text ?? "").replace(THIN_GROUP, "$1").replace(/\s+/g, " ");
  if (line.length > PRINTED_MAX) return null;
  const out: PrintedNumber[] = [];
  for (const seg of segmentsOf(joinSpacedSigns(line))) {
    const got = segmentNumbers(seg);
    if (got === null || (got.some((p) => p.label === null) && out.some((p) => p.label !== null))) return null;
    out.push(...got);
  }
  return out;
}

// §2 keys against their anchor

/** A number of a normalised text (`numbersOf`' pattern). */
const ANCHOR_NUMBER = /(?<![a-z0-9.])-?\d+(?:\.\d+)?/g;
/** Arithmetic signs after or before an operand (the equation editor's ⋅ ∙ ∕ ⁄ too, P14 visual-check review COR-01); its
 *  star „∗“ is read like „*“ — an operator only before a number („.40∗∗“ are stars; recheck RC-02). */
const ARITHMETIC = "+/·×÷^⋅∙∕⁄";

/** The values an anchor assigns (SK-05): each number right after an „=“, „≈“ or „:“, and its last — never an operand (before an
 *  arithmetic sign; the last also not after one, „(“, „√“ or a comparison: „p = .032 < .05“ assigns .032). A „*“, „∗“ or „-“ is
 *  a sign only before a number („r = .41**“, „r = .40∗∗“ assign .41, .40), a sign apart from its number its sign („d = – 0,41“,
 *  `joinSpacedSigns`).
 *  Normalised once here. */
function assignedValues(anchor: string): { value: number; decimals: number }[] {
  const s = normalizeDe(joinSpacedSigns(stripQuotes(anchor)));
  const back = (i: number) => { let k = i - 1; while (k >= 0 && s[k] === " ") k--; return k; };
  const ahead = (i: number) => { let k = i; while (k < s.length && s[k] === " ") k++; return k; };
  const assigned = (at: number) => { const k = back(at); return s[k] === "≈" || s[k] === ":" || (s[k] === "=" && !"<>!=".includes(s[k - 1] || "#")); };
  const operandAfter = (end: number) => {
    const k = ahead(end), c = s[k] ?? "";
    return (c !== "" && ARITHMETIC.includes(c)) || ((c === "-" || c === "*" || c === "∗") && /[\d(√]/.test(s[ahead(k + 1)] ?? ""));
  };
  const operandBefore = (at: number) => {
    const k = back(at), c = s[k] ?? "";
    if (c !== "" && `${ARITHMETIC}*∗(√<>`.includes(c)) return true;
    if (c === "=") return "<>!".includes(s[k - 1] || "#");
    return c === "-" && /[\d)]/.test(s[back(k)] ?? "");
  };
  const nums = [...s.matchAll(ANCHOR_NUMBER)];
  return nums.flatMap((m, i) => {
    const at = m.index ?? 0, end = at + m[0].length;
    const ok = !(s[end] === "!" && !m[0].includes(".")) && !operandAfter(end) && (assigned(at) || (i === nums.length - 1 && !operandBefore(at)));
    const frac = m[0].split(".")[1];
    return ok ? [{ value: Number(m[0]), decimals: frac ? frac.length : 0 }] : [];
  });
}

/** x in units of its `d`th decimal, half away from zero (`concept-keyed-grade.ts › numberFits`' guard). */
const unitsAt = (x: number, d: number): number => Math.sign(x) * Math.round(Number((Math.abs(x) * 10 ** Math.max(0, d)).toFixed(6)));

/** The same printed number: equal decimals, equal value at them („,468“ = „0,468“; „.47“ ≠ „.468“, „.4“ ≠ „.40“). */
export const samePrinted = (a: { value: number; decimals: number }, b: { value: number; decimals: number }): boolean =>
  a.decimals === b.decimals && unitsAt(a.value, a.decimals) === unitsAt(b.value, b.decimals);

/** Does the anchor assign every printed value as printed — never a rounding, a padding or another precision (P14 review COR-01:
 *  a key takes the printed precision, so a coarser one would widen its last-digit tolerance)? */
export function inAnchor(printed: readonly PrintedNumber[], anchor: string): boolean {
  const values = assignedValues(anchor);
  return printed.every((p) => values.some((v) => samePrinted(v, p)));
}

/** Keys `<prefix>.<j>`: "last_digit" iff printed with decimals, else "exact" (SK-04). */
export function keysOf(printed: readonly PrintedNumber[], at: { anchor: string; page: number }, idPrefix: string, language: Lang): NumberKey[] {
  return printed.map((p, j) => ({
    id: `${idPrefix}.${j + 1}`, label: p.label ?? RESULT_LABEL[language], value: p.value, decimals: p.decimals, unit: p.unit,
    tolerance: p.decimals >= 1 ? "last_digit" : "exact", anchor: at.anchor, page: at.page,
  }));
}

/**
 * The keys of a RESULT or FINAL against its ANCHOR (spec E3): each value assigned there (`assignedValues`) as printed, its
 * decimals too (`inAnchor`) — an operand never passes; unlabelled → „Ergebnis“ / "Result"; anchor and page the quote's. [] when it prints no key;
 * null when a value fails or is unreadable, or anchor or page is missing.
 */
export function numberKeysOf(q: ProcedureQuote, idPrefix: string, language: Lang): NumberKey[] | null {
  const printed = printedNumbers(q.text);
  if (!printed) return null;
  if (!printed.length) return [];
  if (!q.anchor || q.page === null || !inAnchor(printed, q.anchor)) return null;
  return keysOf(printed, { anchor: oneLine(q.anchor), page: q.page }, idPrefix, language);
}
