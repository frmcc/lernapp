/**
 * The names an Übungsblatt's Musterlösung gives its printed numbers (book §7.13; D60; P14, split from
 * `concept-procedure-numbers.ts` along the size cap in the P14 last review): a key's label — the text left of its first „=“
 * without degrees of freedom and the words leading into it, a nameless substitution continuing its formula's, never one whose
 * own numbers state its key —, when a nameless step of a chain hands on to the statement after it, and when a label or a
 * value names an interval. Its reader: `src/lib/concepts/concept-procedure-numbers.ts › printedNumbers`.
 *
 * Pure: raw strings in; no DB, no model call, no date.
 */
import { namesKeyValue } from "@/lib/concepts/concept-procedure-keys";

/** Degrees of freedom in a label: „t(28)“, „F(2, 57)“, „F(2; 57)“, „t(df = 28)“ — integers only, as the grader strips them
 *  (`concept-keyed-grade.ts › DF_PARENS`): a bracket holding a decimal stays („t(19; 0,975)“, „Φ(1,5)“, Welch's „t(19,5)“; a
 *  comma joins two groups only before a space). One optional second group: linear (P14 final review SEC-02; last review
 *  COR-FIN-04: a quantile or a function value lost its argument). */
const DF_PARENS = /\s*\(\s*(?:df\s*=\s*)?\d+(?:\s*(?:;|,\s)\s*\d+)?\s*\)/gi;
/** A word that joins another statement to a value („bei α = .05“, „mit p = .002“): never part of a computation. */
export const JOINING_WORD = /^(?:bei|mit|wobei|für|fuer|also|somit|damit|daher|dann|und|oder|bzw|sowie|wenn|falls|where|with|at|for|given|and|or|so|hence|thus|while|whereas)$/i;
/** Words that open a statement and name nothing in it: adverbs, copulas, pronouns („Somit SE“, „Damit gilt s²“, „Also ist t“,
 *  „hier SE“, „Zunächst s/√n“, „Daraus folgt, dass t“, „we get t“; the joining words too). */
const LEAD_WORD = /^(?:hier|nun|jetzt|zunächst|zuerst|ist|sind|gilt|gelten|folgt|ergibt|ergeben|sich|erhält|erhalten|man|wir|es|daraus|dass|insgesamt|schließlich|letztlich|is|are|we|get|gives|yields|obtain|here|now|then|therefore|it|follows|that|finally)$/i;
/** A label that names nothing — digits, operators, roots and brackets only („1,66/√20“): a substitution (P14 final review COR-03;
 *  „s/√n“, „1 − β“, „x̄1 − x̄2“, „χ²/df“ name a quantity of their own). */
const NAMES_NOTHING = /^[^\p{L}]*$/u;
/** A plain word: two letters or more, not all capitals („eingesetzt“, „in“, „Wurzel“; never „SE“, „t“, „x̄1“, „t_krit“). */
const PROSE = /^(?!\p{Lu}+$)\p{L}{2,}$/u;
/** What a computation opens with: a number, a bracket, a root, a bar or an operator. */
const MATH_START = /^[\d([√|+\-*/·×÷±⋅∙∗∕⁄\u2010-\u2015\u2212]/u;
/** A function's name before its bracket („pt(3,06; 19)“, „Wurzel(0,7225)“): no quantity of its own. */
const FUNCTION_NAME = /\p{L}{2,}(?=\()/gu;
/** A second bound after a value: joined by „;“ („[22,93; 26,27]“) or a „≤ … ≤“ pair („22,93 ≤ μ ≤ 26,27“). */
const SECOND_BOUND = /^\s*;\s*[-+]?[.,]?\d|[≤<][^≤<≥>]*[≤<]|[≥>][^≤<≥>]*[≥>]/;

/** `s` without the trailing `marks` — an integer's „!“ kept, a factorial („Anzahl = 5!“, „n = 4!.“; P14 last review COR-FIN-03).
 *  A backward loop: an end-anchored `[.,;:!]+$` was quadratic on a run (last review SEC-01). */
export function trimMarks(s: string, marks: string): string {
  let e = s.length;
  while (e > 0 && marks.includes(s[e - 1]) && !(s[e - 1] === "!" && /\d/.test(s[e - 2] ?? ""))) e--;
  return s.slice(0, e);
}

/** A label's own text: left of its first „=“ without degrees of freedom („t(28)“ → t) and without the words that lead into it —
 *  never its last word („ES = 0,5“ stays), never one in capitals („OR für Raucher“, „ES nach Cohen“ stay whole; P14 final review
 *  COR-04) (P14 visual-check recheck RC-05, RECHK-03: „Somit SE“, „Damit gilt s²“, „also SE“, „hier SE“ → SE, s²). */
function ownLabel(text: string): string {
  const words = text.replace(DF_PARENS, "").replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lead = (w: string) => { const bare = trimMarks(w, ",:;"); return !/^\p{Lu}{2,}$/u.test(bare) && (JOINING_WORD.test(bare) || LEAD_WORD.test(bare)); };
  while (words.length > 1 && lead(words[0])) words.shift();
  return words.join(" ");
}

/** Does a label name nothing once the plain words leading into its computation („eingesetzt 3,82/√20“, „in Zahlen (24,6 −
 *  22)/0,85“, „Wurzel aus 0,7225“, „Das ergibt 2,6/0,85“) and its functions' names („2 · (1 − pt(3,06; 19))“) are dropped (P14
 *  last review COR-FIN-01, LAST-COR-04)? Words alone stay a name („obere Grenze“), and so does a symbol („SE · 2“). */
function namesNothing(own: string): boolean {
  const words = own.split(" ");
  let i = 0;
  while (i < words.length && PROSE.test(words[i])) i++;
  const math = i > 0 && i < words.length && MATH_START.test(words[i]) ? words.slice(i).join(" ") : own;
  return NAMES_NOTHING.test(math.replace(FUNCTION_NAME, ""));
}

/** A key's label (`ownLabel`). `outer`: the label of the statement a stop continued — taken where this one names nothing
 *  (`namesNothing`: „SE = s/√n ⇒ 1,66/√20 = 0,37“ → SE); a named one keeps its own („SE = s/√n ⇒ t_krit · SE = 1,78“; P14 final
 *  review COR-03) — unless its own numbers state its key („gerundet 0,854“ for 0,85, `namesKeyValue` exact): then `outer`, else
 *  none („Ergebnis“; last review COR-FIN-01). */
export function labelOf(text: string, outer: string | null, key?: { value: number; decimals: number }): string | null {
  const own = ownLabel(text);
  if (outer !== null && namesNothing(own)) return outer;
  if (own && key && namesKeyValue(own, [{ ...key, tolerance: key.decimals >= 1 ? "last_digit" : "exact" }], true)) return outer;
  return own || null;
}

/** [P14 last review LAST-COR-01] Does a nameless step in a formula's chain (its label text `text`) continue — the statement after
 *  its stop (label text `next`) naming nothing either or the formula itself („x̄ = Σx/n ⇒ 24 + 26 + 23 + 25 = 98 ⇒ 98/4 = 24,5“ →
 *  x̄ = 24,5; „… = 2,6 → t = 2,6/0,85 = 3,06“ → t = 3,06)? Never an intermediate under the formula's name; before another name the
 *  value stays („… = 3,06 > t_krit = 2,09“ → t = 3,06). */
export function continues(text: string, outer: string | null, next: string): boolean {
  if (outer === null || !namesNothing(ownLabel(text))) return false;
  const own = ownLabel(next);
  return own === outer || namesNothing(own);
}

/** [P14 last review LAST-COR-03] An interval, never a value: a label naming one („KI“, „95%-KI für μ“, „Konfidenzintervall“,
 *  „Grenzen“, „M ± SD“; not one of its values: „untere Grenze“, „KI-Breite“, „Intervallgrenze“) or a second bound after the value
 *  (`after`: „[– 0,2; 1,4]“, „22,93 ≤ μ ≤ 26,27“). „M = 24,6 ± 3,82“ stays M. */
export function isInterval(label: string | null, after: string): boolean {
  if (SECOND_BOUND.test(after)) return true;
  if (label === null) return false;
  return label.includes("±")
    || ((/(?<!\p{L})(?:KI|CI)(?!\p{L})/u.test(label) || /interval|(?<!\p{L})(?:grenzen|bounds|limits)(?!\p{L})/iu.test(label))
      && !/untere|obere|lower|upper|breite|width|grenze(?!n)|bound(?!s)|limit(?!s)|länge|length|mitte(?!l)|cent(?:er|re)|margin/iu.test(label));
}
