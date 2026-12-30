/**
 * The procedure rules several P14 readers share (book §5.3.1, D60): which Übungsblatt sub-task group an
 * item rotates, rests and is held with, how many steps a faded item blanks, how a number field is read
 * before keyed grading, a sign written apart from its number, and whether a printed number or a text
 * states a key. Its readers: the sheet's item builder (`src/lib/concepts/concept-procedure.ts ›
 * checkProcedureTask`, `› procedureStages`, `› procedureGroups`) and its numbers
 * (`src/lib/concepts/concept-procedure-numbers.ts › printedNumbers`, `› inAnchor`), the mock blueprint's
 * holdout pool (`src/lib/concepts/concept-mock-blueprint.ts › assembleMock`), the item bank's loader for
 * the selector's re-solve rotation (`src/lib/concepts/concept-items-store.ts › unitBanks`), an open
 * mock's hold (`src/lib/concepts/concept-plan-load.ts › loadPlanData`), the procedure view
 * (`src/lib/concepts/concept-item-views.ts › serveItemView`) and the attempt grader's number fields
 * (`src/lib/concepts/concept-attempt-grade.ts › gradeAnswer`).
 *
 * Pure: imports only the normaliser; no DB, no model call.
 */
import { normalizeDe } from "@/lib/concepts/concept-normalize";

type PayloadLike = string | Record<string, unknown> | null | undefined;

/** An item's payload as an object: its JSON parsed when a string; anything else → {}. */
function payloadOf(payload: PayloadLike): Record<string, unknown> {
  let value: unknown = payload;
  if (typeof payload === "string") {
    try { value = JSON.parse(payload); } catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** The sub-task group an item rotates, rests and is held with: `ProcedurePayload.group` (the taken
 *  sub-tasks of one sheet one of which shows another's answer, `concept-procedure.ts › procedureGroups`), else
 *  its sub-task `.task` — each when a non-empty string —, else the item's own id (an item no sheet
 *  built, every pre-P14 fixture). */
export function subTaskOf(payload: PayloadLike, itemId: string): string {
  const p = payloadOf(payload);
  for (const key of [p.group, p.task]) if (typeof key === "string" && key.trim() !== "") return key;
  return itemId;
}

/** A faded item's blanked last steps (`ProcedurePayload.blankSteps`); null for any other value. */
export function blankOf(payload: PayloadLike): 1 | 2 | null {
  const blank = payloadOf(payload).blankSteps;
  return blank === 1 || blank === 2 ? blank : null;
}

/** A sign written apart from its number after „=“, „≈“, „(“, „[“, „:“ or „;“ on the same line, any dash: „d = – 0,41“; never a
 *  minus between two terms („21,3 – 23,7“), never across a line break (a line's „– 0,85“ is a list's bullet). */
const SPACED_SIGN = /([=\u2248([:;])([^\S\n]*)[-\u2010-\u2015\u2212][^\S\n]+(?=[\d.,])/g;
/** His field's sign at its start („- 0,41“): a field is one line, so a dash there is never a bullet. */
const FIELD_SIGN = /^(\s*)[-\u2010-\u2015\u2212]\s+(?=[\d.,])/;
/** Any dash before a space and a number, whatever stands before it („A | – 0,41“, „beträgt – 0,41“, a line's „– 0,41“). */
const ANY_SPACED_DASH = /[-\u2010-\u2015\u2212][^\S\n]+(?=[\d.,])/g;

/**
 * [P14 review r2 SEC-R2-04] One rule for a sign written apart from its number („d = – 0,41“ → „d = -0,41“, Word's spaced en
 * dash): the Musterlösung's values and anchors (`concept-procedure-numbers.ts › printedNumbers`, `› inAnchor`) read it as the
 * number's sign, so a key keeps the sign the solution prints; his number fields (`fieldNumberText`) at their start too.
 * [P14 visual-check review COR-03, DS-VIS-R2-04] Never across a line, never at a text's start: a dash opening a line is a
 * list's bullet there (`concept-normalize.ts › normalizeDe`'s BULLETS), so „Gegeben:\n- 0,85“ reads 0,85 and a bulleted bare
 * RESULT („- 3,06“) keys nothing — the leak rules read both signs (`namedNumbers`).
 */
export function joinSpacedSigns(text: string): string {
  return (text ?? "").replace(SPACED_SIGN, "$1$2-");
}

/** A lone group of 1–3 digits, a dot and exactly 3 digits, no digit, dot or comma around it. */
const DOT_DECIMAL = /(?<![\d.,])(\d{1,3})\.(\d{3})(?![\d.,])/;
/** A lone group of 1–3 digits (no leading 0) and comma groups of exactly 3: „1,234“, „12,340“, „2,500“. */
const COMMA_THOUSANDS = /(?<![\d.,])[1-9]\d{0,2}(?:,\d{3})+(?![\d.,])/;
/** English thousands before a decimal point: „1,234.5“ (no German spelling has a comma before a dot). */
const ENGLISH_GROUPS = /(?<![\d.,])(\d{1,3}(?:,\d{3})+)\.(\d+)(?![\d.,])/g;
/** The field's one number in plain-space groups of three, after an optional „label =“: „1 645“. */
const SPACED_GROUPS = /^(\s*(?:[^\d\s=]+\s*=\s*)?[-+\u2212]?)(\d{1,3}(?: \d{3})+)((?:[.,]\d+)?\s*)$/;

/**
 * A number field as `src/lib/concepts/concept-keyed-grade.ts › readNumbers` should read it: a sign written apart from its
 * number joins it („- 0,41“ → „-0,41“, `joinSpacedSigns`), English thousands before a decimal point lose their commas
 * („1,234.5“ → „1234.5“), and a field holding one number in plain-space groups of three joins them („1 645“ → „1645“; two
 * numbers stay two). Then, for a key with decimals (≥ 1), in a field without a comma and with one dot, a lone „d.ddd“ group
 * takes the dot as the decimal point — „1.645“ → „1,645“ (`normalizeNumbers` would read the thousands 1645); for an integer
 * key (decimals 0), in a field without a dot, a lone „d,ddd“ group reads as English thousands — „1,645“ → „1645“ (r2 COR-07)
 * — [P14 visual-check review DS-VIS-R2-01, COR-04, RT-06] only when that reading fits the key and the German decimal does
 * not: „5,000“, „4,998“ and „34,375“ are German answers to 5, 5 and 34 % (`numberFits` rounds a longer answer), „1,645“
 * for n = 1645 English thousands. `key` its value, decimals and tolerance (a bare number of decimals: no thousands
 * reading). Anything else unchanged.
 */
export function fieldNumberText(raw: string, key: number | KeyLike): string {
  const k: KeyLike = typeof key === "number" ? { value: Number.NaN, decimals: key } : key;
  const text = joinSpacedSigns((raw ?? "").replace(FIELD_SIGN, "$1-"))
    .replace(ENGLISH_GROUPS, (_, groups: string, frac: string) => `${groups.replace(/,/g, "")}.${frac}`)
    .replace(SPACED_GROUPS, (_, lead: string, digits: string, tail: string) => `${lead}${digits.replace(/ /g, "")}${tail}`);
  if (k.decimals === 0) return text.includes(".") ? text : commaThousands(text, k);
  if (!(k.decimals >= 1) || text.includes(",") || text.split(".").length !== 2) return text;
  return text.replace(DOT_DECIMAL, "$1,$2");
}

/** An integer key's field with a lone „d,ddd“ group: the thousands reading where only it fits the key — or where the
 *  group is no German decimal at all („1,234,567“) —, else the text as he wrote it. */
function commaThousands(text: string, k: KeyLike): string {
  const m = COMMA_THOUSANDS.exec(text);
  if (!m) return text;
  const sign = /[-\u2010-\u2015\u2212]/.test(text[m.index - 1] ?? "") ? -1 : 1;
  const german = m[0].split(",").length === 2 ? sign * Number(m[0].replace(",", ".")) : Number.NaN;
  if (!Number.isNaN(german) && (fits(german, k) || !fits(sign * Number(m[0].replace(/,/g, "")), k))) return text;
  return text.replace(COMMA_THOUSANDS, (x) => x.replace(/,/g, ""));
}

/** |x| in units of its `places`th decimal, half away from zero (the float guard of
 *  `src/lib/concepts/concept-keyed-grade.ts › numberFits`), signed. */
const unitsAt = (x: number, places: number): number => Math.sign(x) * Math.round(Number((Math.abs(x) * 10 ** places).toFixed(6)));

/** A key as the leak rules read it: its value, printed decimals and (a NumberKey's) tolerance. */
type KeyLike = { value: number; decimals: number; tolerance?: string };

/** Does `given` fit the key as `src/lib/concepts/concept-keyed-grade.ts › numberFits` grades it: equal at the key's printed
 *  precision (a longer answer rounded first), a `last_digit` key ±1 in its last decimal. */
const fits = (given: number, key: KeyLike): boolean => {
  const places = Math.max(0, Math.round(key.decimals));
  return Math.abs(unitsAt(given, places) - unitsAt(key.value, places)) <= (key.tolerance === "last_digit" ? 1 : 0);
};

/**
 * Does a printed number (`decimals` = the digits it prints after the point) state the key? An integer key only by itself
 * („28“, „28,0“). A key with decimals: printed with at least as many, it fits the key at the key's precision — equal, or for a
 * `last_digit` key one off in its last decimal: exactly what `concept-keyed-grade.ts › numberFits` grades correct („1,6667“
 * and „1,66“ state t = 1,67, P14 review SEC14-01); printed with fewer, it is the key rounded to its decimals, unless that
 * reads 0 or a whole number („2,4“ states 2,354, „2,40“ does not; „2“ never states 2,04: it would match every „2“ on a sheet).
 * [P14 review r2 COR-03] `exact`: the key's own printing — equal at its precision, or a longer one that rounds to it
 * („0,854“ states 0,85; „0,86“, „0,9“ do not) — for a number that need not be the same quantity (a sheet's data cell one unit
 * off the mean, another sub-task's text); [P14 visual-check review SEC-VR2-02, -03] a coarser one only as the key's own
 * rounding that the grader accepts for it (`fits`: „3,06“ states 3,061 and „24,6“ the padded 24,60; „2,4“ never 2,354).
 */
export function statesKey(n: { value: number; decimals: number }, key: KeyLike, exact = false): boolean {
  if (!Number.isFinite(n.value) || !Number.isFinite(key.value)) return false;
  const places = Math.max(0, Math.round(key.decimals));
  if (places === 0) return n.value === key.value;
  if (n.decimals >= places) {
    const d = Math.abs(unitsAt(n.value, places) - unitsAt(key.value, places));
    return key.tolerance === "last_digit" && !exact ? d <= 1 : d === 0;
  }
  const rounded = unitsAt(key.value, n.decimals);
  return n.decimals >= 1 && rounded % 10 ** n.decimals !== 0 && unitsAt(n.value, n.decimals) === rounded && (!exact || fits(n.value, key));
}

/** A number of a normalised text with its sign and decimals (`concept-normalize.ts › numbersOf`' pattern). */
const TEXT_NUMBER = /(?<![a-z0-9.])-?\d+(?:\.\d+)?/g;

/** The numbers of a text once normalised (`normalizeDe`), each with its sign and printed decimals. */
const numbersIn = (text: string) => [...normalizeDe(text).matchAll(TEXT_NUMBER)].map((m) => ({ value: Number(m[0]), decimals: m[0].split(".")[1]?.length ?? 0 }));

/** The numbers a text prints as the leak rules read them: a sign apart from its number joined (`joinSpacedSigns`), `normalizeDe`
 *  once — and [P14 visual-check review SEC-VR2-04, COR-03] sign-conservative: a number right after a dash and a space in any
 *  other place (a word, „|“, a line's start: a bullet or a sign) is read with both signs („A | – 0,41“ names −0,41 and 0,41;
 *  „Gegeben:\n- 0,85“ names 0,85). Each number once. */
export function namedNumbers(text: string): { value: number; decimals: number }[] {
  const raw = text ?? "", dashed = raw.replace(ANY_SPACED_DASH, "-");
  const seen = new Set<string>();
  return [...numbersIn(joinSpacedSigns(raw)), ...(dashed === raw ? [] : numbersIn(dashed))].filter((n) => {
    const id = `${n.value}:${n.decimals}`;
    return !seen.has(id) && !!seen.add(id);
  });
}

/**
 * Whether `text` names a key: one of its numbers (`namedNumbers`) states it (`statesKey`, `exact` passed
 * on: the text „2,354“ names the key 2,35; the key 2,354 is named by „2,354“, „2,35“ and „2,4“; „0,4203“
 * names SE = 0,42; „d = – 0,41“ names −0,41). Raw text in, normalised once here.
 */
export function namesKeyValue(text: string, keys: readonly KeyLike[], exact = false): boolean {
  const named = namedNumbers(text);
  return keys.some((key) => named.some((n) => statesKey(n, key, exact)));
}
