/**
 * Chem typing assist (chem mode, per-user grant) — pure string transforms, no React.
 *
 * Typing chemistry on a phone keyboard is miserable, so the answer boxes
 * beautify plain ASCII as you type, at token boundaries:
 *   "H2SO4 "  → "H₂SO₄ "     "h2so4 " → "H₂SO₄ "   (lazy-lowercase rescue)
 *   "Fe3+ "   → "Fe³⁺ "      "SO4^2- " → "SO₄²⁻ "
 *   "Ca(OH)2 "→ "Ca(OH)₂ "   "CuSO4*5H2O " → "CuSO₄·5H₂O "
 *   "->"      → "→"          "<=>" → "⇌"          "<->" → "↔"
 *
 * Design rules:
 * - COSMETIC ONLY: the examiner grades ASCII and Unicode identically, so a
 *   missed transform costs nothing. False POSITIVES (mangling prose) are the
 *   real enemy — every formula must fully parse against the periodic table
 *   before anything changes, and transforms only fire at a just-typed
 *   boundary character (space/punctuation), never mid-word.
 * - Charge heuristics err conservative: "Fe3+" reads the 3 as a charge only
 *   because Fe alone is a bare element; in "C2H5+" the digits stay subscripts
 *   and only the sign superscripts. Explicit "^" always wins: "SO4^2-".
 */
import { ELEMENTS } from "./periodic-table";

const SYMBOLS = new Set(ELEMENTS.map((e) => e.symbol));
const SUB = "₀₁₂₃₄₅₆₇₈₉";
const SUP = "⁰¹²³⁴⁵⁶⁷⁸⁹";
const subs = (d: string) => [...d].map((c) => SUB[+c]).join("");
const sups = (d: string) => [...d].map((c) => SUP[+c]).join("");

const MAX_TOKEN = 40;
/** Characters that end a formula token (plus start/end of text) — pretty
 *  arrows count so "H2O→" beautifies as soon as the arrow lands. */
const BOUNDARY = /[\s,.;:!?)→⇌↔]/;
/** Characters a formula token may consist of (backward scan). */
const TOKEN_CHAR = /[A-Za-z0-9()*·^+-]/;

/** True if `raw` is exactly one valid element symbol. Lazy-lowercase input
 *  canonicalizes first, so "fe3+" reads its 3 as a charge like "Fe3+" does. */
function isBareElement(raw: string): boolean {
  if (SYMBOLS.has(raw)) return true;
  if (raw !== raw.toLowerCase() || raw.length < 1 || raw.length > 2) return false;
  const canon = raw[0].toUpperCase() + (raw[1] ?? "").toLowerCase();
  return SYMBOLS.has(canon);
}

/** Lowercase pairs where lazy typists overwhelmingly mean the SPLIT
 *  single-letter elements, not the rare two-letter one: "co2" is CO₂ (not
 *  cobalt), "po4^3-" is PO₄³⁻ (not polonium), "hf" is HF, "cn-" is CN⁻.
 *  Only consulted in recase mode — typed capitalization is authoritative. */
const SPLIT_PREFER = new Set(["co", "no", "po", "hf", "ho", "cn"]);

/**
 * Parse a formula body (no charge tail) into beautified form, or null.
 * `recase` retries with smart capitalization for all-lowercase laziness;
 * a backtracking descent resolves two-letter/one-letter element ambiguity
 * ("cuso4" → Cu,S,O₄ even though C,U,S,O₄ also parses).
 */
function parseBody(body: string, recase: boolean): string | null {
  if (body.length > MAX_TOKEN) return null;

  /** Returns the beautified string from position i, or null. */
  function walk(i: number, depth: number, elements: number): string | null {
    if (i >= body.length) {
      return depth === 0 && elements > 0 ? "" : null;
    }
    const c = body[i];
    if (c === "(") {
      const rest = walk(i + 1, depth + 1, elements);
      return rest === null ? null : "(" + rest;
    }
    if (c === ")") {
      if (depth === 0) return null;
      let j = i + 1;
      let d = "";
      while (j < body.length && /\d/.test(body[j])) d += body[j++];
      const rest = walk(j, depth - 1, elements);
      return rest === null ? null : ")" + subs(d) + rest;
    }
    if (c === "*" || c === "·") {
      // Hydrate separator — the coefficient right after stays full-size.
      let j = i + 1;
      let d = "";
      while (j < body.length && /\d/.test(body[j])) d += body[j++];
      const rest = walk(j, depth, elements);
      return rest === null ? null : "·" + d + rest;
    }
    if (!/[A-Za-z]/.test(c)) return null;

    const two = body.slice(i, i + 2);
    const canonTwo =
      two.length === 2 && /^[A-Za-z]{2}$/.test(two) ? two[0].toUpperCase() + two[1].toLowerCase() : null;
    const canonOne = c.toUpperCase();
    const twoOk = canonTwo !== null && SYMBOLS.has(canonTwo) && (recase || two === canonTwo);
    const oneOk = SYMBOLS.has(canonOne) && (recase || c === canonOne);

    const tryAt = (symbol: string, width: number): string | null => {
      let j = i + width;
      let d = "";
      while (j < body.length && /\d/.test(body[j])) d += body[j++];
      const rest = walk(j, depth, elements + 1);
      return rest === null ? null : symbol + subs(d) + rest;
    };

    // Preference order: typed case is authoritative (greedy two-letter);
    // lowercase-lazy input consults the chemist priors first.
    const preferSplit = recase && canonTwo !== null && SPLIT_PREFER.has(two.toLowerCase());
    const attempts: Array<[boolean, string, number]> = preferSplit
      ? [[oneOk, canonOne, 1], [twoOk, canonTwo as string, 2]]
      : [[twoOk, canonTwo as string, 2], [oneOk, canonOne, 1]];
    for (const [ok, symbol, width] of attempts) {
      if (!ok) continue;
      const r = tryAt(symbol, width);
      if (r !== null) return r;
    }
    return null;
  }

  return walk(0, 0, 0);
}

/**
 * Beautify one candidate token. Returns the pretty form, or null when the
 * token is not a formula or nothing would change.
 */
export function beautifyFormulaToken(raw: string): string | null {
  if (!raw || raw.length > MAX_TOKEN) return null;
  // Nothing to gain without a digit, a charge sign, or a hydrate separator.
  if (!/[\d^*·+-]/.test(raw)) return null;

  let body = raw;
  let charge = "";
  // Lowercase rescue must never recase prose: only tokens whose FORMULA intent
  // is explicit through digits ("fe3+", "so4^2-", "h2o") qualify — a bare
  // trailing sign is not enough ("in-", "so-" stay words).
  let chargeHadDigits = false;

  const caret = body.match(/\^(\d{0,2})([+-])$/);
  if (caret) {
    body = body.slice(0, -caret[0].length);
    chargeHadDigits = caret[1].length > 0;
    charge = (caret[1] ? sups(caret[1]) : "") + (caret[2] === "+" ? "⁺" : "⁻");
  } else if (/[+-]$/.test(body)) {
    const sign = body.endsWith("+") ? "⁺" : "⁻";
    const rest = body.slice(0, -1);
    if (!rest) return null;
    const digits = rest.match(/(\d{1,2})$/);
    if (digits && isBareElement(rest.slice(0, -digits[1].length))) {
      // "Fe3+": bare element + digits + sign — chemists mean the CHARGE.
      body = rest.slice(0, -digits[1].length);
      chargeHadDigits = true;
      charge = sups(digits[1]) + sign;
    } else {
      // "C2H5+", "OH-": only the sign superscripts; digits stay subscripts.
      body = rest;
      charge = sign;
    }
  }
  if (!body) return null;

  let pretty = parseBody(body, false);
  if (pretty === null && (/\d/.test(body) || chargeHadDigits) && body === body.toLowerCase()) {
    // Lazy-lowercase rescue needs explicit digits ("h2so4", "fe3+" — never words).
    pretty = parseBody(body, true);
  }
  if (pretty === null) return null;
  const result = pretty + charge;
  return result !== raw ? result : null;
}

export interface BeautifyResult {
  value: string;
  caret: number;
  /** The beautified formula, when a formula transform fired (feeds recents). */
  formula: string | null;
}

/**
 * As-you-type hook: inspect the text before `caret` and apply at most one
 * transform. Call on every change; returns the input unchanged when there is
 * nothing to do. `skip` is a TRANSIENT one-shot: the caller passes the single
 * raw spelling just restored via backspace so the immediate re-boundary leaves
 * it raw — it is NOT a persistent ban, so retyping the formula later still
 * beautifies.
 */
export function beautifyChemInput(value: string, caret: number, skip?: ReadonlySet<string>): BeautifyResult {
  const none: BeautifyResult = { value, caret, formula: null };
  if (caret < 2) return none;
  const tail = value.slice(0, caret);

  // Arrows fire immediately on the closing keystroke.
  for (const [ascii, pretty] of [["<=>", "⇌"], ["<->", "↔"], ["->", "→"]] as const) {
    if (tail.endsWith(ascii)) {
      // "-->" etc.: leave longer dashes alone rather than eat one char.
      if (ascii === "->" && tail.endsWith("-->")) return none;
      const next = tail.slice(0, -ascii.length) + pretty;
      return { value: next + value.slice(caret), caret: next.length, formula: null };
    }
  }

  // Formula transforms fire when a boundary character was just typed.
  const boundary = tail[caret - 1];
  if (!BOUNDARY.test(boundary)) return none;
  let start = caret - 2;
  while (start >= 0 && TOKEN_CHAR.test(tail[start])) start--;
  let tokenStart = start + 1;
  let token = tail.slice(tokenStart, caret - 1);
  // Leading "(" that never close belong to the surrounding prose, not the
  // formula: "siehe (H2O" beautifies H2O, "Ca(OH)2" keeps its parens.
  while (
    token.startsWith("(") &&
    (token.match(/\(/g) ?? []).length > (token.match(/\)/g) ?? []).length
  ) {
    token = token.slice(1);
    tokenStart++;
  }
  // A leading stoichiometric coefficient stays full-size: "2h2o" → "2H₂O".
  const coeff = token.match(/^\d+/)?.[0] ?? "";
  const raw = token.slice(coeff.length);
  if (skip?.has(raw)) return none;
  const pretty = beautifyFormulaToken(raw);
  if (!pretty) return none;
  const next = tail.slice(0, tokenStart) + coeff + pretty + boundary;
  return { value: next + value.slice(caret), caret: next.length, formula: pretty };
}

/**
 * Full pass over a whole text — used on blur (the answer-final formula never
 * gets a boundary keystroke), on paste, and on bulk dictation inserts.
 * Applies the same token rules everywhere and collects the formulas found.
 * `skip` is the same transient one-shot as beautifyChemInput (a just-reverted
 * spelling to leave raw for this pass), never a persistent ban.
 */
export function beautifyChemText(
  text: string,
  skip?: ReadonlySet<string>,
): { value: string; formulas: string[] } {
  const formulas: string[] = [];
  // Arrows first; a lone "->" beautifies, "-->" stays a long dash arrow.
  let value = text
    .replace(/<=>/g, "⇌")
    .replace(/<->/g, "↔")
    .replace(/(?<!-)->(?!-)/g, "→")
    .replace(/-->/g, "-->");
  // Token pass: every maximal TOKEN_CHAR run, same rules as the live path.
  value = value.replace(/[A-Za-z0-9()*·^+-]+/g, (run, offset: number, whole: string) => {
    let token = run;
    let prefix = "";
    while (
      token.startsWith("(") &&
      (token.match(/\(/g) ?? []).length > (token.match(/\)/g) ?? []).length
    ) {
      prefix += "(";
      token = token.slice(1);
    }
    // Trailing unmatched ")" belong to the prose around the formula.
    let suffix = "";
    while (
      token.endsWith(")") &&
      (token.match(/\)/g) ?? []).length > (token.match(/\(/g) ?? []).length
    ) {
      suffix = ")" + suffix;
      token = token.slice(0, -1);
    }
    const coeff = token.match(/^\d+/)?.[0] ?? "";
    const raw = token.slice(coeff.length);
    if (!raw || skip?.has(raw)) return run;
    const pretty = beautifyFormulaToken(raw);
    if (!pretty) return run;
    void offset;
    void whole;
    formulas.push(pretty);
    return prefix + coeff + pretty + suffix;
  });
  return { value, formulas };
}

/** Insert a token at a selection, returning the new value and caret. */
export function insertAnswerToken(
  value: string,
  selStart: number,
  selEnd: number,
  token: string,
): { value: string; caret: number } {
  const s = Math.max(0, Math.min(selStart, value.length));
  const e = Math.max(s, Math.min(selEnd, value.length));
  return { value: value.slice(0, s) + token + value.slice(e), caret: s + token.length };
}

/** Recents list update: dedupe, most recent first, capped. */
export function pushRecentFormula(list: string[], formula: string, cap = 10): string[] {
  const next = [formula, ...list.filter((f) => f !== formula)];
  return next.slice(0, cap);
}
