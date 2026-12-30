/**
 * Code labels of printed names ([P9h5, X12]; raw strings in): what a label written with a code is also called. The eleventh live run
 * (Psychosomatik) keyed „Anhaltende somatoforme Schmerzstörung (F45.4)“ and „DSM-5-System“: „F 45.4“ and „F 45,3“ graded wrong, the bare
 * name only pending, „somatoforme Schmerzstörung (F45.4)“ a closer term to „… (F45.3)“, „DSM-V“ a number refusal (L6, L31). The
 * contract, which `concept-twin-names.ts` reads too: a CODE is 1–6 upper-case letters, an optional hyphen, 1–4 digits and optionally
 * „.“ or „,“ with 1–3 digits — the point and the comma are one (`codeKey`: „F45,4“ = „F45.4“; „F45.40“ is another code, a GM sub-code)
 * —, its trailing number 1–12 also spelled Roman („DSM-V“ = „DSM-5“, `romanCode`); a CODE-Head name is a CODE, a hyphen and a capitalised
 * noun of ≥ 4 letters, equal to its CODE (`codeHeadOf`: „DSM-5-System“, „ISO-3534-Norm“). A label „X (Y)“ names X and Y when Y is an
 * abbreviation or a CODE (`abbreviatedName`). The matcher (`concept-match-world.ts › keyWorld`, `› codeFinal`) reads these; this file
 * imports none of the matchers. Pure; server-side.
 */
// SECTIONS (grep "^// §"):
//   §1 codes · §2 names a code stands for · §3 „X (Y)“

// §1 codes

/** The Roman numerals I–XII, by value − 1. */
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
/** The Roman numerals, longest first (a regex alternation must not stop at „I“ of „III“). */
const ROMAN_ALT = [...ROMAN].sort((a, b) => b.length - a.length).join("|");
/** A code's letters this long at most; a code's number has at most `NUMBER_DIGITS` digits and `DECIMAL_DIGITS` decimals. */
const LETTERS_MAX = 6, NUMBER_DIGITS = 4, DECIMAL_DIGITS = 3;
/** A Roman spelling needs this many letters before it („DSM-V“, „ICD-X“; „T-I“ for „T1“ is no spelling of its own). */
const ROMAN_LETTERS_MIN = 2;

/** One code as a text writes it: its letters (as typed), a separator („-“, „ “ or none), its number in digits or Roman, its decimals. */
const CODE_RE = new RegExp(
  `(?<![\\p{L}\\p{N}])(\\p{L}{1,${LETTERS_MAX}})(-| |)(?:(\\d{1,${NUMBER_DIGITS}})(?:[.,](\\d{1,${DECIMAL_DIGITS}}))?|(${ROMAN_ALT}))(?![\\p{L}\\p{N}]|[.,]\\d)`, "gu");

/** A code found in a text: `key` (`codeKey`'s spelling), `printed` (as written, a space dropped), where it stands. */
export interface CodeHit { key: string; printed: string; start: number; end: number }

/** The one spelling two writings of a code share: its letters upper-case, its number in digits, „.“ and its decimals („dsm-V“ →
 *  „DSM5“, „F 45,4“ → „F45.4“). */
export const codeKey = (letters: string, number: string | number, decimals?: string | null): string =>
  `${letters.toUpperCase()}${Number(number)}${decimals ? `.${decimals}` : ""}`;

/**
 * The CODEs a raw text writes ([P9h5, X12]): as written („F45.4“, „DSM-5“, „SCL-90“), spaced — the letters, one space, the digits
 * („F 45.4“, „DSM 5“: the reading `joinedCodes` makes) — or with its trailing number Roman after a hyphen or space („DSM-V“, „ICD X“).
 * Upper-case letters only, unless `letters` names the run (a key's codes' letters, upper-case: he types „dsm 5“, „f45.3“); a
 * number-first word („2x2“), a word with lower-case letters („Stufe 3“, „Typ-1-Diabetes“) and digits without letters are none.
 */
export function codesIn(raw: string, letters: ReadonlySet<string> = new Set()): CodeHit[] {
  const text = (raw ?? "").normalize("NFKC"), out: CodeHit[] = [];
  for (const m of text.matchAll(CODE_RE)) {
    const [whole, l, sep, num, dec, roman] = m;
    if ((roman && !sep) || (!/^\p{Lu}+$/u.test(l) && !letters.has(l.toUpperCase())) || !/^[A-Za-z]+$/.test(l)) continue;
    const n = num ?? String(ROMAN.indexOf(roman) + 1);
    out.push({ key: codeKey(l, n, dec), printed: whole.replace(" ", ""), start: m.index ?? 0, end: (m.index ?? 0) + whole.length });
  }
  return out;
}

/** The whole raw text as one CODE (`codesIn`'s rule), its key, else null („F45.4“ → „F45.4“, „DSM-V“ → „DSM5“, „F45.4 Störung“ → null). */
export function codeKeyOf(raw: string, letters?: ReadonlySet<string>): string | null {
  const t = (raw ?? "").trim(), hits = codesIn(t, letters);
  return hits.length === 1 && hits[0].start === 0 && hits[0].end === t.normalize("NFKC").length ? hits[0].key : null;
}

/** A raw text with every spaced code joined („F 45.4“ → „F45.4“, „dsm 5“ → „dsm5“ when `letters` holds „DSM“), never a Roman one;
 *  `skip`: letters that stay apart (a statistic's symbol before a number key's number: „N 30“, „F 4,51“). */
export function joinedCodes(raw: string, letters: ReadonlySet<string> = new Set(), skip: (letters: string) => boolean = () => false): string {
  const text = (raw ?? "").normalize("NFKC");
  let out = "", at = 0;
  for (const h of codesIn(text, letters)) {
    const spaced = text.slice(h.start, h.end);
    if (!/^\p{L}+ \d/u.test(spaced) || skip(spaced.split(" ")[0])) continue;
    out += text.slice(at, h.start) + spaced.replace(" ", "");
    at = h.end;
  }
  return at ? out + text.slice(at) : raw;
}

/** [P9h5, X12] A code's Roman spelling: its letters, a hyphen and its number I–XII („DSM-5“, „DSM5“ → „DSM-V“); null for a number
 *  beyond 12, a code with decimals, or fewer than `ROMAN_LETTERS_MIN` letters. Printed (upper-case) in, printed out. */
export function romanCode(printed: string): string | null {
  const m = /^([A-Z]+)-?(\d{1,2})$/.exec((printed ?? "").trim().replace(" ", ""));
  const n = m ? Number(m[2]) : 0;
  return m && m[1].length >= ROMAN_LETTERS_MIN && n >= 1 && n <= ROMAN.length ? `${m[1]}-${ROMAN[n - 1]}` : null;
}

/** [P9h5, X12] A number 1–12 in Roman numerals („3“ → „III“), else null. */
export const romanNumeral = (n: number): string | null => (Number.isInteger(n) && n >= 1 && n <= ROMAN.length ? ROMAN[n - 1] : null);

/**
 * [P9h5, X12] A printed name with its one Arabic label 1–12 after a capitalised word in Roman numerals („Stufe 3“ → „Stufe III“,
 * „Typ-1-Diabetes“ → „Typ-I-Diabetes“, „DSM-5“ → „DSM-V“), else null (none, or two). `concept-match-world.ts › keyWorld` keeps it unless another term holds it;
 * „Typ 1“ for „Typ I“ was already one label respelled (`concept-term-forms.ts › labelSwap`), this reads it in every rule.
 */
export function romanLabelOf(printed: string): string | null {
  const hits = [...printed.matchAll(/(?<=(?:^|[\s(])\p{Lu}\p{L}*[\s-])(\d{1,2})(?=$|[\s),;-])/gu)].filter((m) => romanNumeral(Number(m[1])) !== null);
  if (hits.length !== 1) return null;
  const at = hits[0].index ?? 0;
  return `${printed.slice(0, at)}${romanNumeral(Number(hits[0][1]))}${printed.slice(at + hits[0][1].length)}`;
}

// §2 names a code stands for

/** A CODE-Head name: a CODE as written, a hyphen and a capitalised noun of ≥ 4 letters. */
const CODE_HEAD = new RegExp(`^([A-Z]{1,${LETTERS_MAX}}-?\\d{1,${NUMBER_DIGITS}}(?:[.,]\\d{1,${DECIMAL_DIGITS}})?)-(\\p{Lu}\\p{Ll}{3,})$`, "u");
/** A name ending in a CODE after its head words („Kennziffer K 12“, „Vitamin B12“, „… Schmerzstörung F45.4“). */
const HEAD_CODE = new RegExp(`^(.*\\p{L}.*?)\\s+([A-Z]{1,${LETTERS_MAX}}(?:-| |)\\d{1,${NUMBER_DIGITS}}(?:[.,]\\d{1,${DECIMAL_DIGITS}})?)$`, "u");

/** [P9h5, X12] The CODE of a CODE-Head name as printed („DSM-5-System“ → „DSM-5“, „ISO-3534-Norm“ → „ISO-3534“), else null
 *  („ICD-10-GM“: „GM“ is no noun; „Typ-1-Diabetes“: no CODE). */
export function codeHeadOf(name: string): string | null {
  return CODE_HEAD.exec((name ?? "").trim())?.[1] ?? null;
}

/**
 * [P9h5, X12] The CODE a name is also called by, printed and joined: a CODE-Head name's (`codeHeadOf`), or the CODE a name ends in
 * after its head words („Kennziffer K 12“ → „K12“: the head noun only says it is a code) — else null. A name that is a CODE alone has
 * none: it is its own spelling.
 */
export function codeNameOf(name: string): string | null {
  const t = (name ?? "").trim();
  return codeHeadOf(t) ?? HEAD_CODE.exec(t)?.[2].replace(" ", "") ?? null;
}

// §3 „X (Y)“

/** A label's name before a trailing parenthetical and what that encloses („Standardabweichung (SD)“ → „Standardabweichung“, „SD“). */
const TRAILING_ASIDE = /^(.*?\S)\s*\(([^()]+)\)\s*$/;
/** An abbreviation has 2–8 characters; one with lower-case letters past its first ≤ `ABBREVIATION_PREFIX` letters its name opens with. */
const ABBREVIATION_MIN = 2, ABBREVIATION_MAX = 8, ABBREVIATION_PREFIX = 3;

/** A label's (name, aside) at a trailing parenthetical, else null. */
export function nameAndAside(label: string): { name: string; aside: string } | null {
  const m = TRAILING_ASIDE.exec((label ?? "").trim());
  return m ? { name: m[1].trim(), aside: m[2].trim() } : null;
}

/** [P9h5, X1] Is `aside` an abbreviation of `name`: 2–8 characters, no space, no lower-case letter after its first — unless it has at
 *  most 3 letters the name opens with („Var“ of „Varianz“, „Rh“ of „Rhesus-Faktor“)? „BSS“, „SD“, „SCL-90-R“ are; „Streuung“, „Md“
 *  (of „Median“) and „PsychThG“ are not. */
export function isAbbreviation(aside: string, name: string): boolean {
  const a = (aside ?? "").trim(), letters = (a.match(/\p{L}/gu) ?? []).join("");
  if (a.length < ABBREVIATION_MIN || a.length > ABBREVIATION_MAX || /\s/.test(a) || !letters) return false;
  if (!/\p{Ll}/u.test(a.slice(1))) return true;
  const fold = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
  return letters.length <= ABBREVIATION_PREFIX && fold(name.trim()).startsWith(fold(letters));
}

/**
 * [P9h5, X1] A label „X (Y)“ whose Y is an abbreviation (`isAbbreviation`) or a CODE (`codeKeyOf`): [X, Y], both names of the key —
 * run 11's L35 keyed „Beeinträchtigungsschwere-Score (BSS)“ (the bare name a closer term, its BSS only the builder's ALSO_CALLED) and
 * L6 „Anhaltende somatoforme Schmerzstörung (F45.4)“ (the bare name pending, „F45.4“ only pending). Else null: „Varianz (Streuung)“
 * names its aside beside it, never as it.
 */
export function abbreviatedName(label: string): [string, string] | null {
  const x = nameAndAside(label);
  return x && (isAbbreviation(x.aside, x.name) || codeKeyOf(x.aside) !== null) ? [x.name, x.aside] : null;
}
