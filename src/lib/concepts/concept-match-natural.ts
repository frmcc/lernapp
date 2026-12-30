/**
 * Natural answers the Konzept-Lernen answer matcher reads (P9h4, the ninth live run's SYS-7; `concept-match.ts › gradeTerm`,
 * `› numberRule`, `› numberWords` and `› nearMiss` use them). Run 9 graded 47 of 188 natural answers on its 32 live keys
 * wrong — a final verdict, no micro-grader —, „Autoimmunerkrankung“, „Thrombopenie“ and „Hkt“ as in run 8; Statistik's
 * „Mittelwert“, „SD“ and „fünf Prozent“ alike. Code reads number words as digits (`withNumberWords`), a range in words as the
 * printed range (`withRanges`) and a unit in another case (`unitTwin`); it sends to the micro-grader (pending, never code's
 * correct) an answer that shares a stem or a compound head with a key word (`rootShared`), inflects one, spells the key's
 * initials or abbreviates it (`initialsOf`), or names a key number in words (`numberWordTo`). Each counter-answer the judges
 * of runs 7–9 wrote stays wrong: a stem behind a combining vowel needs a shared tail („Thrombose“ for „Thrombozytose“ is no
 * near miss, „Thrombopenie“ for „Thrombozytopenie“ is), a new modifier on a shared head must be his cue's („Chemotherapie“ for
 * „Antiretrovirale Therapie“ is none, „Kombinationstherapie“ under „… aus einer Kombination mehrerer Wirkstoffe“ is).
 * [P9h5, SYS10-2] The key's own forms (`concept-match.ts › gradeTerm` reads them before any closer term): its words in the other
 * number or inflected (`ownInflection`, `ownFormOf`), and the lexicon terms that are its own unit, class or sub-unit for an answer that holds it
 * (`ownTermsFor`). [P9h5, X2] A genitive name as its compound (`genitiveCompounds`). Pure; server-side.
 */
// SECTIONS (grep "^// §"):
//   §1 number words · §2 ranges and unit forms · §3 shared roots · §4 initials and abbreviations · §5 the key's own forms ·
//   §6 a genitive as its compound
import { twinHeadOf } from "@/lib/concepts/concept-head-names";
import { SEED_TRANSLATIONS, STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { LINKING, foldedPair, numberPair, sharedStem } from "@/lib/concepts/concept-match-shapes";
import { isNumberToken, withParts } from "@/lib/concepts/concept-normalize";
import { fromTokens, isLabel, minimalPair, sameList, wordsOf, type Prepared } from "@/lib/concepts/concept-term-forms";

// §1 number words

/** [P9h4, SYS-7] Number words (normalised) and their digits. Run 9's L18 graded „Null“ and „Blutgruppe Null“ for
 *  „Blutgruppe 0“ a number refusal, and „fünf Prozent“ for „5 %“ got the same. The articles („ein“, „eine“) are none. */
export const NUMBER_WORDS: ReadonlyMap<string, string> = new Map([
  ...["null", "eins", "zwei", "drei", "vier", "fuenf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwoelf", "dreizehn", "vierzehn",
    "fuenfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn", "zwanzig"].map((w, i) => [w, String(i)] as [string, string]),
  ...["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"].map((w, i) => [w, String(i)] as [string, string]),
  ...([["dreissig", 30], ["vierzig", 40], ["fuenfzig", 50], ["sechzig", 60], ["siebzig", 70], ["achtzig", 80], ["neunzig", 90], ["hundert", 100],
    ["tausend", 1000], ["twenty", 20], ["thirty", 30], ["forty", 40], ["fifty", 50], ["hundred", 100], ["thousand", 1000]] as const)
    .map(([w, n]) => [w, String(n)] as [string, string]),
]);

/** [P9h4, SYS-7] The answer with its number words as digits („Blutgruppe Null“ → „blutgruppe 0“, „fünf Prozent“ → „5 %“), or null
 *  when it holds none (`concept-match-world.ts › readingsOf` grades it as one more reading). A number word inside a compound
 *  („Nullhypothese“, „Zwei-Faktoren-Theorie“) stays. */
export function withNumberWords(a: Prepared): Prepared | null {
  const tokens = a.tokens.map((t) => NUMBER_WORDS.get(t) ?? t);
  return tokens.some((t, i) => t !== a.tokens[i]) ? fromTokens(tokens) : null;
}

/** [P9h4, SYS-7] Does the answer name, in words, a number a key form holds („sieben“ for „7 Krankheiten“)? Then the
 *  micro-grader decides (`concept-match.ts › nearMiss`) when its digits did not already grade it. */
export function numberWordTo(a: Prepared, keyForms: readonly Prepared[]): boolean {
  return a.tokens.some((t) => { const d = NUMBER_WORDS.get(t); return d !== undefined && keyForms.some((k) => k.numbers.includes(d)); });
}

// §2 ranges and unit forms

/** A range's words before, between and after its numbers (normalised). */
const RANGE_BETWEEN: ReadonlySet<string> = new Set(["zwischen", "between"]);
const RANGE_AND: ReadonlySet<string> = new Set(["und", "and"]);
const RANGE_TO: ReadonlySet<string> = new Set(["bis", "to"]);
const RANGE_FROM: ReadonlySet<string> = new Set(["von", "from"]);
const isRange = (t: string) => isNumberToken(t) && /\d-/.test(t);
const plainNumber = (t: string | undefined) => !!t && isNumberToken(t) && !isRange(t);

/** [P9h4, SYS-7] A range in words as the printed range: „zwischen 5 und 12“ / "between 5 and 12" and a „bis“ the number
 *  normaliser left („-1 bis +1“) → „5-12“; „von“ / "from" before a range off („von 5 bis 12“, which `normalizeNumbers` writes
 *  „von 5-12“). Run 9's L15 graded „zwischen 5 und 12 Tagen“ no match for „5 - 12 Tage“ (`concept-match-world.ts › numberRule`,
 *  `› numberWords`). The form itself when it holds none. */
export function withRanges(a: Prepared): Prepared {
  const t = a.tokens, out: string[] = [];
  for (let i = 0; i < t.length; i++) {
    if (RANGE_BETWEEN.has(t[i]) && plainNumber(t[i + 1]) && RANGE_AND.has(t[i + 2] ?? "") && plainNumber(t[i + 3])) {
      out.push(`${t[i + 1]}-${t[i + 3]}`);
      i += 3;
    } else if (plainNumber(t[i]) && RANGE_TO.has(t[i + 1] ?? "") && plainNumber(t[i + 2])) {
      out.push(`${t[i]}-${t[i + 2]}`);
      i += 2;
    } else if (!(RANGE_FROM.has(t[i]) && isRange(t[i + 1] ?? ""))) out.push(t[i]);
  }
  return out.length === t.length && out.every((x, i) => x === t[i]) ? a : fromTokens(out);
}

/** [P9h4, SYS-7] A number key's unit in another case or number („Tagen“ / „Tage“, „Jahren“ / „Jahre“, „Tag“ / „Tage“): no word
 *  he added (`concept-match-world.ts › numberWords`). Letters only, the shorter ≥ 3. */
export function unitTwin(t: string, k: string): boolean {
  const [x, y] = t.length <= k.length ? [t, k] : [k, t];
  return x.length >= 3 && /^[a-z]+$/.test(y) && y.startsWith(x) && ["e", "n", "en", "s", "es"].includes(y.slice(x.length));
}

// §3 shared roots

/** A shared stem or compound head has at least this many letters (SYS-7's „≥ 6“). */
export const ROOT_MIN = 6;
/** A word that is the shared stem plus a rest of at most this many letters is that stem's („Mittel-wert“; P9g's `STEM_TAIL`): a
 *  longer rest is another word („Signifikanz-niveau“ for „Signifikanz“, P9g's pin). */
const REST_MAX = 4;
/** Two rests past a shared stem name one head when they share this many letters in a row („-erkrankung“ / „-krankheit“). */
const HEAD_CORE = 5;
/** A modifier before a shared head has at least this many letters („Blut-“, „Immun-“). */
const MODIFIER_MIN = 3;
/** Endings that inflect or derive one stem (normalised): case and number, „-ie“ / „-isch(e…)“ („Allergie“, „allergische“). */
const STEM_ENDINGS: ReadonlySet<string> = new Set(["e", "en", "n", "s", "es", "er", "em", "ern", "ens", "ie", "isch", "ische", "ischen", "ischer", "isches", "ischem"]);
/** Linking letters between a modifier and its head („Kombination-s-therapie“). */
const LINKS = ["s", "es", "n", "en", "e"];

/** The letters two words share at the end. */
function sharedTail(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

/** Do two strings share `n` letters in a row? */
function shareRun(a: string, b: string, n: number): boolean {
  for (let i = 0; i + n <= a.length; i++) if (b.includes(a.slice(i, i + n))) return true;
  return false;
}

/**
 * [P9h4, SYS-7] Do two words share a stem of ≥ `ROOT_MIN` letters? A stem ending in a combining vowel („thrombo-“, „erythro-“) is cut
 * back to its consonant. Then: both rests endings of one stem („allergische“ for „Allergie“, Statistik's „arithmetischer“ for
 * „arithmetisches“); one word the stem with a rest of ≤ `REST_MAX` letters (run 9's „B-Symptome“ for „B-Symptomatik“, Statistik's
 * „Mittelwert“ for „Mittel“ — P9g's „Signifikanzniveau“ for „Signifikanz“ stays wrong); or both rests one head, sharing ≥
 * `HEAD_CORE` letters (run 9's „Autoimmunerkrankung“ for „Autoimmunkrankheit“, „Thrombopenie“ for „Thrombozytopenie“). „Thrombose“
 * for „Thrombozytose“, „Erythropoese“ for „Erythrozyten“ and P9g's „Standardabweichung“ for „Standardisierung“ are other words.
 */
export function stemShared(t: string, k: string): boolean {
  if (t === k || !/^[a-z]+$/.test(t) || !/^[a-z]+$/.test(k)) return false;
  const stem = t.slice(0, sharedStem(t, k)).replace(/[aeiouy]+$/, "");
  if (stem.length < ROOT_MIN) return false;
  const rt = t.slice(stem.length), rk = k.slice(stem.length), ending = (r: string) => r === "" || STEM_ENDINGS.has(r);
  if (ending(rt) && ending(rk)) return true;
  if (ending(rt) || ending(rk)) return (ending(rt) ? rk : rt).length <= REST_MAX;
  return shareRun(rt, rk, HEAD_CORE);
}

/** Is a modifier one of his cue's words (either grammatical number), or such a word's own head („Plättchen“ of the cue's
 *  „Blutplättchen“), give or take a linking letter („Kombinations-“ for „Kombination“, „Mittelwerts-“ for „Mittelwerte“)? */
function cueModifier(m: string, cueWords: readonly string[]): boolean {
  const bases = [m, ...LINKS.filter((l) => m.endsWith(l)).map((l) => m.slice(0, -l.length))].filter((x) => x.length >= MODIFIER_MIN);
  return cueWords.some((c) => bases.some((b) => c === b || numberPair(c, b) || (b.length >= ROOT_MIN && c.length - b.length >= MODIFIER_MIN && c.endsWith(b))));
}

/**
 * [P9h4, SYS-7] Do two words share a compound head of ≥ `ROOT_MIN` letters? The answer drops the key word's modifier („Gruppe A“ for
 * „Blutgruppe A“, run 9's „Aggregationshemmung“ for „Thrombozytenaggregationshemmung“, „Toleranz“ for „Immuntoleranz“); one
 * modifier extends the other („Blutzellbildung“ for „Blutbildung“); a one-word key form gets a modifier („Schutzimpfung“ for
 * „Impfung“); or the head of a key of several words gets one of his cue's („Kombinationstherapie“ for „Antiretrovirale Therapie“
 * under „… aus einer Kombination mehrerer Wirkstoffe“). A modifier of his own there („Chemotherapie“), another modifier on a
 * compound („Erythropoese“ for „Hämatopoese“) and the cue's word swapped into one („Streuungsfehler“ for „Standardfehler“ under
 * „Wie heißt die Streuung …?“, P8's override pin) keep their no match.
 */
export function headShared(t: string, k: string, oneWordKey: boolean, cueWords: readonly string[]): boolean {
  if (t === k || !/^[a-z]+$/.test(t) || !/^[a-z]+$/.test(k)) return false;
  const h = sharedTail(t, k);
  if (h < ROOT_MIN) return false;
  const mt = t.slice(0, t.length - h), mk = k.slice(0, k.length - h);
  if (!mt) return mk.length >= MODIFIER_MIN;
  if (mt.length < MODIFIER_MIN) return false;
  if (!mk) return oneWordKey || cueModifier(mt, cueWords);
  return mt.startsWith(mk) || mk.startsWith(mt);
}

/** [P9h4, SYS-7] One word inflected („Mittelwerts“ / „Mittelwert“, „lymphatischer“ / „lymphatische“): the longer is the shorter
 *  (≥ 5 letters) plus a case or number ending. */
export function inflectedPair(t: string, k: string): boolean {
  const [x, y] = t.length <= k.length ? [t, k] : [k, t];
  return x !== y && x.length >= 5 && /^[a-z]+$/.test(y) && y.startsWith(x) && STEM_ENDINGS.has(y.slice(x.length)) && !y.slice(x.length).startsWith("i");
}

/**
 * [P9h4, SYS-7] Does one of his words (`mine`: not echoed from the cue), or two or three of them written together („autoimmune
 * Erkrankung“ as „autoimmuneerkrankung“), share a root with a key form's word — a stem (`stemShared`), a compound head
 * (`headShared`) or an inflection (`inflectedPair`)? `keyForms`: the key's printed forms, `keyWords(f)`: a form's words the key
 * does not negate. The micro-grader decides (`concept-match.ts › nearMiss`).
 */
export function rootShared(mine: readonly string[], keyForms: readonly Prepared[], keyWords: (f: Prepared) => string[], cueWords: readonly string[]): boolean {
  const words = mine.length >= 2 && mine.length <= 3 ? [...mine, mine.join("")] : mine;
  return keyForms.some((f) => {
    const ks = keyWords(f), one = ks.length === 1;
    return words.some((t) => ks.some((k) => stemShared(t, k) || headShared(t, k, one, cueWords) || inflectedPair(t, k)));
  });
}

// §4 initials and abbreviations

/** Normalised SEED_TRANSLATIONS twins of a form („standardabweichung“ → „standard deviation“). */
const TWINS = new Map(SEED_TRANSLATIONS.flatMap((g) => g.map((x) => [x, g.filter((y) => y !== x)] as [string, string[]])));
const initials = (words: readonly string[]) => words.map((w) => w[0]).join("");
/** Is `t` a letter subsequence of `w` that starts with its first letter? */
function inOrder(t: string, w: string): boolean {
  let j = 0;
  for (const c of w) if (c === t[j]) j++;
  return t[0] === w[0] && j === t.length;
}

/**
 * [P9h4, SYS-7] Does a one-word answer of 2–6 letters spell a key form's initials or abbreviate it? The initials of its words
 * (Statistik's „UV“ for „Unabhängige Variable“) or of its English twin (`SEED_TRANSLATIONS`: „SD“ for „Standardabweichung“);
 * its letters in order from the first, all consonants or ≤ 3 ending in its last letter (run 9's „Hkt“ for „Hämatokrit“; „SE“
 * is no abbreviation of „Standardabweichung“, a typo like „Atpie“ none); or an acronym of ≤ 8 letters ending in a shorter acronym
 * form of the key (run 9's „HAART“ and „cART“ beside L44's pending „ART“; „rmANOVA“). The micro-grader decides (`concept-match.ts ›
 * nearMiss`).
 */
export function initialsOf(a: Prepared, keyForms: readonly Prepared[]): boolean {
  const t = a.tokens.length === 1 ? a.tokens[0] : "";
  if (!/^[a-z]{2,8}$/.test(t)) return false;
  return keyForms.some((f) => {
    const w = wordsOf(f), twins = TWINS.get(f.tokens.join(" ")) ?? [];
    if (t.length <= 6 && w.length >= 2 && initials(w) === t) return true;
    if (t.length <= 6 && twins.some((x) => x.includes(" ") && initials(x.split(" ")) === t)) return true;
    if (w.length !== 1) return false;
    if (t.length <= 6 && w[0].length >= ROOT_MIN && t.length < w[0].length && inOrder(t, w[0]) && (!/[aeiouy]/.test(t) || (t.length <= 3 && t.endsWith(w[0].slice(-1))))) return true;
    return f.tokens.length === 1 && /^[a-z]{3,5}$/.test(w[0]) && t.length > w[0].length && t.endsWith(w[0]);
  });
}

// §5 the key's own forms (P9h5)

/** Endings a stem takes on both sides of `bothInflected` (normalised): case and number, never a derivation's „-i…“. */
const CASE_ENDINGS: ReadonlySet<string> = new Set(["", "e", "en", "n", "s", "es", "er", "em", "ern", "ens"]);

/** Two inflections of one stem of ≥ 5 letters, neither the bare stem („abhängiger“ / „abhängige“, „latentes“ / „latenten“). */
function bothInflected(t: string, k: string): boolean {
  if (!/^[a-z]+$/.test(t) || !/^[a-z]+$/.test(k)) return false;
  for (let cut = sharedStem(t, k); cut >= 5 && t.length - cut <= 3 && k.length - cut <= 3; cut--) {
    if (CASE_ENDINGS.has(t.slice(cut)) && CASE_ENDINGS.has(k.slice(cut))) return true;
  }
  return false;
}

/** [P9h5 review, GEN-B4] A Latin noun and its German plural (normalised; a stem of ≥ 3 letters): „-um“ / „-en“ („Kriterium“ / „Kriterien“,
 *  „Stadium“ / „Stadien“), „-a“ / „-en“ („Skala“ / „Skalen“), „-us“ / „-en“ („Typus“ / „Typen“). */
const latinPair = (t: string, k: string): boolean => [[t, k], [k, t]].some(([a, b]) => /^[a-z]+$/.test(a) && /^[a-z]+$/.test(b)
  && ["um", "a", "us"].some((e) => a.endsWith(e) && a.length - e.length >= 3 && b === `${a.slice(0, -e.length)}en`));

/** [P9h5, SYS10-2] How a word reads as a key word (normalised): the same, in the other grammatical number
 *  (`concept-match-shapes.ts › numberPair`: „Variablen“, „dichotome“ for „dichotom“; [P9h5 review, GEN-B4] a Latin plural, `latinPair`),
 *  inflected (`inflectedPair`: „latentes“, or `bothInflected`), else null. */
export function wordForm(t: string, k: string): "same" | "number" | "inflected" | null {
  if (t === k) return "same";
  if (numberPair(t, k) || latinPair(t, k)) return "number";
  return inflectedPair(t, k) || bothInflected(t, k) ? "inflected" : null;
}

/** A form's words without function words, numbers and signs, each hyphen compound written together („inter-individuell“ →
 *  „interindividuell“): the second reading of `ownInflection` beside `wordsOf`' hyphen parts. */
const joinedWords = (p: Prepared): string[] =>
  p.tokens.filter((t) => /[a-z]/.test(t) && !isNumberToken(t) && !(t.length > 1 && STOPWORDS.has(t))).map((t) => t.replace(/-/g, ""));

/**
 * [P9h5, SYS10-2] The key form in his inflection: word for word (as hyphen parts or with each compound written together) the same,
 * in the other number or inflected (`wordForm`), at least one not the same, its numbers and signs equal; else null. `number`: every
 * changed word only in the other number or with a number ending — code's correct, as `concept-match-shapes.ts › formOrNumber` grades
 * it; else no closer term and at least the micro-grader (P9h4's SYS-7: „Alphas“ for „Alpha“), a typo accept still passing it (run 9's
 * „Zytotoxische Reaktion“ for „Zytotoxischer Reaktion“). Run 10 graded „abhängige Variablen“ for „Abhängige
 * Variable“ and „dichotome Variable“ for „dichotom“ (the cue's „Variable“ left out, `concept-match-world.ts › readingsOf`) a closer term
 * (the member „abhängig“, the cue's „Variable“): `concept-match.ts › gradeTerm` now reads this before any closer term — a typo is
 * still `concept-match-world.ts › bestAccept`'s, after it (P7 review SPEC-01: „Kovariate“ for „Kovarianz“).
 */
export function ownInflection(r: Prepared, f: Prepared): { edits: number; number: boolean } | null {
  if (!sameList(r.numbers, f.numbers) || !sameList(r.signs, f.signs)) return null;
  for (const [x, y] of [[wordsOf(r), wordsOf(f)], [joinedWords(r), joinedWords(f)]]) {
    if (!x.length || x.length !== y.length) continue;
    const forms = x.map((t, i) => wordForm(t, y[i]));
    if (forms.some((v) => v === null) || forms.every((v) => v === "same")) continue;
    return { edits: forms.filter((v) => v !== "same").length, number: forms.every((v) => v !== "inflected") };
  }
  return null;
}

/** A reading or key form as `concept-match.ts` holds it (`headless`: its head noun dropped, `concept-term-forms.ts › headless`). */
interface Side { p: Prepared; headless: boolean }

/**
 * [P9h5, SYS10-2] The key's own inflection, read before any closer term (`concept-match.ts › gradeTerm`): a reading that is a label,
 * KEY_ALT or ACCEPT form (`forms`; a `pending` form never correct) in his inflection (`ownInflection`; only one side headless), no
 * minimal pair (`concept-term-forms.ts › minimalPair`, `concept-match-shapes.ts › foldedPair`) and no other term's own spelling
 * (`others`); `number` (code's correct) beats an inflection, then the fewest edits. Run 10's L21 „abhängige Variablen“ lost to the
 * member „abhängig“, L6's „dichotome Variable“ to the cue's „Variable“.
 */
export function ownFormOf<F extends Side>(readings: readonly Side[], forms: readonly F[], pending: readonly F[], others: readonly { forms: readonly Prepared[] }[]): { form: F; edits: number; number: boolean } | null {
  let best: { form: F; edits: number; number: boolean } | null = null;
  for (const [list, ask] of [[forms, false], [pending, true]] as const) for (const r of readings) for (const f of list) {
    const x = r.headless && f.headless ? null : ownInflection(r.p, f.p);
    if (!x || minimalPair(r.p, f.p) || foldedPair(r.p, f.p) || others.some((o) => o.forms.some((q) => q.compact === r.p.compact))) continue;
    const y = { form: f, edits: x.edits, number: x.number && !ask };
    if (!best || (y.number && !best.number) || (y.number === best.number && y.edits < best.edits)) best = y;
  }
  return best;
}

/** [P9h5, SYS10-2] A cue's content words of ≥ 3 letters and their hyphen parts (normalised), which an answer may echo in another number
 *  or case; a label never counts as echoed („A“ in „… durch Agglutinogen A …“ is what „Blutgruppe A“ asks). */
export const cueWordsOf = (cue: Prepared | null): string[] => (cue ? withParts(cue.tokens).filter((t) => /^[a-z]{3,}$/.test(t) && !STOPWORDS.has(t)) : []);
/** Does a word echo one of the cue's (`wordForm`: „Variable“ under „Wie nennt man Variablen …?“)? */
export const echoesCue = (t: string, cueWords: readonly string[]): boolean => /^[a-z]{3,}$/.test(t) && cueWords.some((c) => wordForm(t, c) !== null);

/** [P9h5 review, FID-2] The key words his cue never echoes away (`concept-match-world.ts › readingsOf`): every key form's words and hyphen
 *  parts — but a twin form's head noun (`concept-head-names.ts › twinHeadOf`: „Variable“ of the inherited „Dichotome Variable“ for the
 *  key „dichotom“), unless another form holds it too. Run 10's drafted L6 graded „binäre Variable“ and „Variable dichotom“ under „Wie
 *  heißt eine Variable …?“ pending: „Variable“ had turned a key word, so the reading without it was never made. */
export function keyWordsOf(label: string, forms: readonly { printed: string; p: Prepared }[]): string[] {
  return [...new Set(forms.flatMap((f) => { const head = twinHeadOf(label, f.printed); return withParts(f.p.tokens).filter((t) => t !== head); }))];
}

/** [P9h5, SYS10-2] A key form without the words his cue echoes — what the answer must still name („abhängige“ of „Abhängige Variable“
 *  under „Welche Variable …?“) —, or null when it keeps all or none of them (`concept-match-world.ts › closerTerm` measures the key by it too). */
export function withoutCueWords(f: Prepared, cueWords: readonly string[]): Prepared | null {
  const kept = f.tokens.filter((t) => !echoesCue(t, cueWords));
  return kept.length < f.tokens.length && kept.some((t) => /[a-z]{3}/.test(t)) ? fromTokens(kept) : null;
}

/** A form's words for `ownTermsFor`: no function words or signs, each hyphen compound written together, numbers and labels kept
 *  („Blutgruppe 0“ is no „Blutgruppe“). */
const termWords = (p: Prepared): string[] => p.tokens.filter((t) => /[a-z0-9]/.test(t) && !(t.length > 1 && STOPWORDS.has(t))).map((t) => t.replace(/-/g, ""));

/**
 * [P9h5, SYS10-2] Which lexicon terms are the key's own — its unit, class or sub-unit — for this answer: null when the answer holds no
 * key form, else a test of a term's prepared forms. The answer holds every word of a key form his cue does not echo (at least one;
 * each `wordForm`), and its other words (no key form's, no echo of his cue) stand after that key form in some lexicon term (`others`:
 * the head noun of its own unit). Then a term is the key's own when it holds the key form with those words after it (the unit or
 * sub-unit: „Inter- vs. intra-individuelle Variation“ for run 10's L19 „intraindividuelle Variation“, „Diskrete Variable“ for L8's
 * „diskrete Variablen“) or has only words of the key form and those (its class or short name: the member „abhängig“ and „Variable“
 * for „Abhängige Variable“ — L21's „abhängige Variablen“ lost to the member). `concept-match-world.ts › closerTerm` never takes such a term.
 * Rivals stay: „interne Validität“ for „Validität“ (its „interne“ stands before), a hedge naming the unit's other half („inter- und
 * intraindividuelle Variation“), a word no term places after the key („abhängige Störvariable“), another label or number („Stichprobe
 * B“ for „Stichprobe A“, „Stichprobe 2“ for „Stichprobe“).
 */
export function ownTermsFor(a: Prepared, keyForms: readonly Prepared[], others: readonly (readonly Prepared[])[], cue: Prepared | null): ((term: readonly Prepared[]) => boolean) | null {
  const echoed = cueWordsOf(cue), mine = termWords(a), keyWords = keyForms.flatMap(termWords);
  const holds = (ws: readonly string[], x: string) => ws.some((t) => wordForm(t, x) !== null);
  const extra = mine.filter((t) => !holds(keyWords, t) && !echoesCue(t, echoed));
  if (extra.some((t) => isLabel(t) || isNumberToken(t))) return null;   // another member's label or number („Stichprobe 2“)
  const tails = (w: readonly string[], k: readonly string[]) => {
    const at = k.map((x) => w.findIndex((t) => wordForm(t, x) !== null));
    return !at.some((i) => i < 0) && extra.every((t) => holds(w.slice(Math.max(...at) + 1), t));
  };
  const held = keyForms.map(termWords).filter((k) => {
    const asked = k.filter((x) => !echoesCue(x, echoed));
    return asked.length > 0 && asked.every((x) => holds(mine, x)) && (!extra.length || others.some((o) => o.some((f) => tails(termWords(f), k))));
  });
  return !held.length ? null : (term) => term.some((f) => {
    const w = termWords(f);
    return held.some((k) => (w.length > 0 && w.every((t) => holds(k, t) || holds(extra, t))) || tails(w, k));
  });
}

// §6 a genitive as its compound (P9h5)

/** [P9h5, X2] German genitive articles between a head and the noun it names („Phase der Resistenz“, „Schätzung des Parameters“). */
const GENITIVE: ReadonlySet<string> = new Set(["der", "des", "dem", "den"]);
/**
 * [P9h5, X2] A three-token name „H d(er|es|em|en) X“ as its compound X+H, with each linking letter (`concept-match-shapes.ts › LINKING`) and X also without its
 * genitive „-s“ / „-es“ („Fixierung des Symptoms“ → „symptomfixierung“, „Phase der Datenerhebung“ → „datenerhebungsphase“), and EN
 * „H of X“ as „X H“ („phase of planning“ → „planning phase“); else none. Normalised tokens in (a hyphen inside a part dropped),
 * normalised spellings out. Run 11 graded L1's natural „Symptomfixierung“ wrong for „Fixierung des Symptoms“ and L33's „Resistenzphase“,
 * „Erschöpfungsphase“ no member of p21's „Phase der Resistenz“, „Phase der Erschöpfung“ (`concept-keyed-grade.ts › gradeSet`). Read
 * both ways: a key form's compounds (`concept-match-world.ts › keyWorld`), an answer's (`› readingsOf`), a lexicon term's (`concept-match-world.ts › termWorld`), so a closer term is found
 * from either spelling. German morphology; EN „X H“ alike.
 */
export function genitiveCompounds(tokens: readonly string[]): string[] {
  if (tokens.length !== 3) return [];
  const [h, art, x] = tokens.map((t) => t.replace(/-/g, ""));
  if (!/^[a-z]{3,}$/.test(h) || !/^[a-z]{3,}$/.test(x)) return [];
  if (art === "of") return [`${x} ${h}`];
  if (!GENITIVE.has(art)) return [];
  const bases = [x, ...(x.endsWith("es") && x.length >= 6 ? [x.slice(0, -2)] : []), ...(x.endsWith("s") && x.length >= 5 ? [x.slice(0, -1)] : [])];
  return [...new Set(bases.flatMap((b) => LINKING.map((l) => `${b}${l}${h}`)))];
}
