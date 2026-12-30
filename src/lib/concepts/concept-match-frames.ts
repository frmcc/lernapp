/**
 * A numbered frame's member as the Konzept-Lernen answer matcher reads it (P9h3, the eighth live run's Must 3; split from
 * `concept-match-shapes.ts` along the size cap — `concept-match.ts` grades on it). Run 8's Kern reverse L5 keyed
 * „Typ-I-Allergie“, a member of p37's „Typ I–IV“ list, and graded the natural „Typ I“, „Typ-I-Reaktion“ and „Allergie vom
 * Typ I“ wrong. A key that carries its frame's short name (`concept-keyed-grade.ts › numberedForms`, given to a list's
 * members and, by `concept-item-keys.ts › frameShortNames`, to a reverse key with a peer of its frame) is read by its number
 * in either spelling with the frame's tail or the cue's class beside it (`framesKey`), and its short name is held headless
 * (`frameShortOf`, `concept-match-world.ts › keyWorld`). The frame rule itself: `concept-numbered-frame.ts › numberedFrame`.
 * [P9h4, SYS-4] A frame member's number may be 0 or beyond 12, or a letter („Typ-A-…“); a key ending in a label is answered by
 * that label alone (`labelAnswer`: run 9's L17 „A“ for „Blutgruppe A“, L18 „0“ for „Blutgruppe 0“), and a list of such labels is
 * a letter frame whose members are called by their label (`letterFrameForms`). [P9h5, X1] A key form's parts that are no name of it
 * (`partialsOf`). Pure; server-side.
 */
import type { TermKey } from "@/lib/concepts/concept-item-types";
import { nameAndAside } from "@/lib/concepts/concept-code-labels";
import { STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { cueWordsOf, echoesCue, wordForm } from "@/lib/concepts/concept-match-natural";
import { NUMBER_FOLD_MIN, numberPair } from "@/lib/concepts/concept-match-shapes";
import { hasNegation, normalizeDe, tokensOf, withParts } from "@/lib/concepts/concept-normalize";
import { fromTokens, isLabel, labelParts, labelSwap, lookalikeLabel, otherLabel, prepare, sameLabel, textTokens, type Prepared } from "@/lib/concepts/concept-term-forms";

/** Roman numerals I–XII, normalised: a member's number as `concept-numbered-frame.ts › numberedFrame` reads it. */
const FRAME_ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
/** A raw label that may hold a member's number or [P9h4] letter after its first word (the cheap test before `keyFrameOf`). */
const NUMBERED = /[\s-](?:[ivx]{1,4}|\d{1,2}|[a-z])(?=[\s-]|$)/i;
/** A word's label: its number, Roman (I–XII) or Arabic ([P9h4] 0–99, beyond 1–12), or — [P9h4, SYS-4] in a letter frame
 *  (`letters`: „Typ-A-…“) — one letter that is no Roman numeral; else null. */
function frameLabel(word: string, letters: boolean): string | null {
  const r = FRAME_ROMAN.indexOf(word);
  if (r >= 0) return String(r + 1);
  if (/^\d{1,2}$/.test(word)) return String(Number(word));
  return letters && /^[a-z]$/.test(word) ? word : null;
}
/** A label's or answer's words: normalised, the article off ([P9h4] a leading label „A“ kept), split at spaces and hyphens. */
const frameWords = (s: string): string[] => textTokens(s, true).flatMap((t) => t.split("-")).filter(Boolean);
interface KeyFrame { head: string[]; label: string; tail: string[]; letters: boolean }
/** Is `form` the frame label's short name — its head words and its number in either spelling („Typ I“, „Typ 1“) or its
 *  letter („Typ A“)? */
const isShortOf = (f: KeyFrame, form: string): boolean => {
  const w = frameWords(form);
  return w.length === f.head.length + 1 && f.head.every((h, i) => w[i] === h) && frameLabel(w[w.length - 1], f.letters) === f.label;
};
/** The key label as a numbered (or [P9h4] letter) frame's member — its head words, its label (after the first word) and its
 *  tail — when one of `forms` is its short name; else null. A number wins over a letter („Typ-I-…“ is numbered). */
function keyFrameOf(label: string, forms: readonly string[]): KeyFrame | null {
  if (!NUMBERED.test(label) || !forms.some((x) => x !== label)) return null;
  const w = frameWords(label), numbered = w.findIndex((x, k) => k > 0 && frameLabel(x, false) !== null);
  const letters = numbered < 1, at = letters ? w.findIndex((x, k) => k > 0 && frameLabel(x, true) !== null) : numbered;
  if (at < 1 || at === w.length - 1) return null;
  const f: KeyFrame = { head: w.slice(0, at), label: frameLabel(w[at], letters) as string, tail: w.slice(at + 1), letters };
  return forms.some((x) => isShortOf(f, x)) ? f : null;
}
/** [P9h3, R3] Is `form` a numbered frame member's short name of `label` („Typ I“ of „Typ-I-Allergie“)? It is the label
 *  without its tail, so the matcher holds it headless (`concept-match-world.ts › keyWorld`): an answer that drops its own head
 *  never meets it („Typ-I-Fehler“, K-B4's one side). */
export const frameShortOf = (label: string, form: string): boolean => keyFrameOf(label, [form]) !== null;

/**
 * [P9h3, R3] Does the answer name a numbered frame's member as its key holds it (the label and its short name,
 * `concept-keyed-grade.ts › numberedForms`, which only a member of a numbered frame gets)? Run 8's Kern reverse L5 keyed
 * „Typ-I-Allergie“ (p37's „Typ I–IV“ list) under „Welche immunologische Reaktionsform wird als anaphylaktische Reaktion
 * bzw. Sofortreaktion bezeichnet?“: „Typ I“, „Typ-I-Reaktion“ and „Typ 1“ no match, „Typ 1 Allergie“ and „Allergie vom Typ
 * I“ a closer term („Allergie“). Its head words with its number right after them, in either spelling, once — no other
 * number, no negation — and beside them only the frame's tail (either grammatical number), stop words and words of his
 * cue (the class the cue asks: „Reaktion“). „Typ II“, „Typ-II-Reaktion“, „Typ I oder Typ II“ stay what the matcher says.
 * `near` (`concept-match.ts › nearMiss`: the micro-grader decides) also takes a compound ending in the tail or in a cue word
 * of ≥ `NUMBER_FOLD_MIN` letters („Typ-I-Überempfindlichkeitsreaktion“), which may name another thing („…kreuzreaktion“).
 */
export function framesKey(answer: string, key: Pick<TermKey, "label" | "accept">, cue?: string | null, near = false): boolean {
  const f = keyFrameOf(key.label, key.accept.map((a) => a.form));
  if (!f || hasNegation(normalizeDe(answer))) return false;
  const w = frameWords(answer), h = f.head.length, label = (x: string) => frameLabel(x, f.letters);
  const at = w.findIndex((x, k) => k >= h && label(x) !== null && f.head.every((y, i) => w[k - h + i] === y));
  if (at < 0 || label(w[at]) !== f.label || w.filter((x) => label(x) !== null).length !== 1) return false;
  const echoed = new Set(withParts(tokensOf(normalizeDe(cue ?? "")))), heads = near ? [...f.tail, ...echoed].filter((t) => t.length >= NUMBER_FOLD_MIN) : [];
  return [...w.slice(0, at - h), ...w.slice(at + 1)].every((x) => (x.length > 1 && STOPWORDS.has(x)) || echoed.has(x) || f.tail.some((t) => t === x || numberPair(t, x))
    || heads.some((t) => x.endsWith(t)));
}

/** [P9h4, SYS-4] A key form's trailing label after its head words („Blutgruppe A“ → „a“, „Blutgruppe-AB“ → „ab“, „Faktor B“,
 *  „Typ 2“), else null: ≥ 2 words, the last a label (`concept-term-forms.ts › isLabel`), another of ≥ 3 letters. */
export function trailingLabel(p: Prepared): string | null {
  const w = labelParts(p);
  return w.length >= 2 && isLabel(w[w.length - 1]) && w.slice(0, -1).some((x) => /[a-z]{3}/.test(x)) ? w[w.length - 1] : null;
}

/** [P9h4 review, FID-3] Does the answer end in another member's label than a key form does (`trailingLabel`, `concept-term-forms.ts ›
 *  otherLabel`)? Its head cut short, `labelSwap` sees no swap, and its shared head sent it to the micro-grader (`concept-match.ts ›
 *  nearMiss`): the replay's „Gruppe B“ for run 9's L17 „Blutgruppe A“ (4e79305: wrong). „Gruppe A“ ends in the key's own label. */
export function otherTrailingLabel(a: Prepared, forms: readonly Prepared[]): boolean {
  const l = trailingLabel(a);
  return !!l && forms.some((f) => { const k = trailingLabel(f); return !!k && otherLabel(l, k); });
}

/** [P9h4, SYS-4] Does the answer hold a key form's words in a row, every other word his cue's or a function word („Rhesus-negativ“
 *  for „negativ“ under „Welcher Rhesus-Status …?“)? Then no other term is its closer one (`concept-match-world.ts › closerTerm`). [P9h5,
 *  SYS10-2] A key word inflected and a cue word in another number or case count too (`concept-match-natural.ts › wordForm`): run 10
 *  graded „diskrete Variable“ for „diskret“ under „Wie bezeichnet man eine Variable …?“ a closer term to the cue's own „Variable“. */
export function keyAmidCue(a: Prepared, forms: readonly Prepared[], cue: Prepared | null): boolean {
  const mine = labelParts(a), echoed = new Set(cue ? withParts(cue.tokens) : []), cueWords = cueWordsOf(cue);
  const keyWord = (t: string | undefined, x: string) => t === x || (t !== undefined && /^[a-z]+$/.test(x) && wordForm(t, x) !== null);
  return forms.some((f) => {
    const k = labelParts(f);
    const at = k.length ? mine.findIndex((_, i) => k.every((x, j) => keyWord(mine[i + j], x))) : -1;
    return at >= 0 && mine.every((t, i) => (i >= at && i < at + k.length) || echoed.has(t) || (/^[a-z]+$/.test(t) && echoesCue(t, cueWords))
      || (t.length > 1 && STOPWORDS.has(t)));
  });
}

/**
 * [P9h4, SYS-4] An answer that is one label alone, against the key forms' trailing labels (`trailingLabel`): `correct` for the
 * key's own, in either numeral („A“ for „Blutgruppe A“ — run 9's L17 graded it a closer term to „rhesuspositiv“ —, „0“ for
 * „Blutgruppe 0“, L18's no match, and „Null“, its number refusal, through `concept-match-world.ts › readingsOf`'s number words);
 * `swap` for another member's label („B“, „AB“ for „Blutgruppe A“: a minimal pair); `lookalike` for the letter O written for a
 * zero (wrong unless a deck-specific ACCEPT form holds it), [P9h4 review, COR-4] an l for an I (`concept-term-forms.ts ›
 * lookalikeLabel`: „l“ for „Achse I“ wrong, its override open); null when no reading is one label or no key form ends in one, and
 * for two numbers (the number rule's). A label in mid-form („I“ for „Typ-I-Allergie“) is no answer alone. A whole form with
 * one label in the other numeral is `correct` too („Typ 1“ for „Typ I“, `concept-term-forms.ts › labelSwap`'s `respelled`).
 */
export function labelAnswer(readings: readonly Prepared[], forms: readonly Prepared[]): "correct" | "swap" | "lookalike" | null {
  if (readings.some((r) => forms.some((f) => labelSwap(r, f) === "respelled"))) return "correct";   // „Typ 1“ for „Typ I“
  const labels = forms.map(trailingLabel).filter((l): l is string => l !== null);
  let out: "swap" | "lookalike" | null = null;
  for (const r of labels.length ? readings : []) {
    const w = labelParts(r).filter((t) => t.length === 1 || !STOPWORDS.has(t));
    if (w.length !== 1 || !isLabel(w[0])) continue;
    if (labels.some((l) => sameLabel(w[0], l))) return "correct";
    if (labels.some((l) => lookalikeLabel(w[0], l))) out = "lookalike";
    else if (!out && labels.some((l) => otherLabel(w[0], l))) out = "swap";
  }
  return out;
}

/**
 * [P9h4, SYS-4] Each label's short names where the labels are one letter frame — ≥ 2 labels, word for word alike but for one
 * label each (`concept-term-forms.ts › isLabel`), all distinct, another word of ≥ 3 letters: „Blutgruppe A“, „Blutgruppe B“,
 * „Blutgruppe AB“, „Blutgruppe 0“ (by its label alone: „A“, „AB“, „0“), „Typ-A-Persönlichkeit“ beside „Typ-B-Persönlichkeit“
 * (by its head with its label: „Typ A“, which `framesKey` then reads); else none. A frame of numerals 1–12 is
 * `concept-numbered-frame.ts › numberedFrame`'s (`concept-keyed-grade.ts › numberedForms` asks it first).
 */
export function letterFrameForms(labels: readonly string[]): string[][] {
  const none = labels.map((): string[] => []);
  const raw = labels.map((l) => l.split(/[\s-]+/).filter(Boolean)), words = raw.map((r) => r.map((x) => normalizeDe(x).replace(/[^a-z0-9]/g, "")));
  const n = words[0]?.length ?? 0;
  if (labels.length < 2 || n < 2 || words.some((w) => w.length !== n || w.some((x) => !x))) return none;
  const at = words[0].findIndex((x, i) => words.some((w) => w[i] !== x));
  const alike = words.every((w) => w.every((x, i) => i === at || x === words[0][i]));
  if (at < 0 || !alike || !words.every((w) => isLabel(w[at])) || new Set(words.map((w) => w[at])).size < labels.length
    || !words[0].some((x, i) => i !== at && /[a-z]{3}/.test(x))) return none;
  return raw.map((r) => [at === n - 1 ? r[at] : [...r.slice(0, at), r[at]].join(" ")]);
}

/** A spelling that is only part of a key form keeps at least this many letters („DSM-5“ of „DSM-5-System“). */
const PARTIAL_LETTERS_MIN = 3;
/** Words joining two parts of one key („Theorie und Empirie“): without its last word such a key is one of its parts, no part of a name. */
const JOINED: ReadonlySet<string> = new Set(["und", "oder", "sowie", "bzw", "beziehungsweise", "and", "or"]);
/** [P9h5 review, FID-5] A name a printed key form attributes itself to at its end: „nach“, „laut“, „gemäß“ (EN "by", "after", "according
 *  to") and 1–4 capitalised words (a particle „von der“, „van“, „de la“ before one, „und“ between two), a year in brackets optional —
 *  never „nach der Intervention“; group 1 is the bare name before it. */
const ATTRIBUTION = /^(.*?\S)\s+(?:nach|laut|gem(?:ä|ae)(?:ß|ss)|by|after|according\s+to)\s+(?:(?:von|van|de|du|zu|di|da)(?:\s+(?:der|den|dem|des|la|le))?\s+)*\p{Lu}[\p{L}'’.-]*(?:\s+(?:(?:von|van|de|du|zu|di|da)(?:\s+(?:der|den|dem|des|la|le))?\s+|(?:und|and|&)\s+)*\p{Lu}[\p{L}'’.-]*){0,3}(?:\s*\(\s*(?:1[6-9]|20)\d{2}\s*\))?$/u;

/**
 * [P9h5, X1] A printed key form's parts that are no name of it: without a trailing parenthetical („Varianz“ of „Varianz (Streuung)“),
 * without its last word, function words before it off („Psychosomatische“ of „Psychosomatische Medizin“, „Fixierung“ of „Fixierung des
 * Symptoms“), or without its last hyphen part („DSM-5“ of „DSM-5-System“) — each with ≥ 3 letters, never without a label or number
 * (`concept-term-forms.ts › isLabel`: „Typ“ of „Typ I“, „Stufe“ of „Stufe 3“ name no member), never one part of a joined key („Theorie“
 * of „Theorie und Empirie“, run 10's L3). Run 11's L31 graded „DSM-5“ a
 * closer term (its twin unit), L35 „Beeinträchtigungsschwere-Score“ one (its twin): such a term is never a closer term, an answer equal
 * to one pending — the micro-grader decides whether the part names the key (`concept-match-world.ts › KeyWorld`'s `partial`).
 * [P9h5 review, FID-5] Also the name before a trailing attribution (`ATTRIBUTION`: „Holy 7“ of run 11's „Holy 7 nach Alexander“, R1's live
 * key since X5, „Rho“ of „Rho nach Spearman“): the last-word rule kept the preposition („holy 7 nach“), and a bare name of short words
 * shares no word of `concept-match.ts › NEAR_MISS_WORD_MIN` letters, so „Holy 7“ and „die Holy 7“ were code-final wrong.
 */
export function partialsOf(printed: string): Prepared[] {
  const out: Prepared[] = [], label = (x: string) => isLabel(x) || /^\d/.test(x);   // the part that tells members apart stays
  const aside = nameAndAside(printed), t = prepare(printed).tokens, last = t[t.length - 1] ?? "", parts = last.split("-");
  if (aside && !label(prepare(aside.aside).compact)) out.push(prepare(aside.name));
  const attributed = ATTRIBUTION.exec((printed ?? "").replace(/\s+/g, " ").trim())?.[1];
  if (attributed) out.push(prepare(attributed));
  if (t.length >= 2 && !label(last)) {
    const k = t.slice(0, -1);
    let joined = false;
    while (k.length > 1 && k[k.length - 1].length > 1 && STOPWORDS.has(k[k.length - 1])) joined ||= JOINED.has(k.pop() as string);
    if (!joined) out.push(fromTokens(k));
  }
  if (parts.length >= 2 && !label(parts[parts.length - 1])) out.push(fromTokens([...t.slice(0, -1), parts.slice(0, -1).join("-")]));
  return out.filter((p) => p.tokens.join("").replace(/[^a-z]/g, "").length >= PARTIAL_LETTERS_MIN);
}
