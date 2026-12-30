/**
 * The answer matcher's number refusal (book §5.3.6), split from `concept-match-world.ts` along its size cap in the P9h5 part-B review
 * round (its old §3 tail, moved whole): the key's numbers, signs and bounds against his (`numberRule`) and the words a number key lets
 * stand beside its number (`numberWords`). `concept-match.ts › gradeTerm` reads both on the key's world (`concept-match-world.ts ›
 * keyWorld`). Pure; server-side.
 */
import type { KeyWorld, Reading } from "@/lib/concepts/concept-match-world";
import { altOf } from "@/lib/concepts/concept-match-world";
import { NUMBER_FILLERS, PERCENT, STAT_SYMBOLS, UNIT_SLASH_WORDS, unknownBound, withBoundSigns, withoutRounding } from "@/lib/concepts/concept-match-shapes";
import { unitTwin, withRanges } from "@/lib/concepts/concept-match-natural";
import { minOf, prepare, sameList, tokenEdits, wordsOf, type Prepared } from "@/lib/concepts/concept-term-forms";

/** Refusal `number`: the key's numbers (or NumberKey value) are the answer's, by value (−0,5 =
 *  -0.5, .91 = 0,91, „1 bis 3“ = „1–3“), with the same comparison signs („p > .05“ is not
 *  „p < .05“, C01); an attribution's year is the persons' rule. [P9h2, K7] On both sides a bound word
 *  before a number is its sign (`withBoundSigns`: run 7's L42 „unter 50 Kopien/ml“ for „< 50 Kopien/ml“).
 *  [P9h2 review, P9H2-COR-2] The key's numbers behind a bound it cannot read („ab 65“, `unknownBound`) are no refusal. A range in
 *  words reads both its numbers as „5 - 12“ does; its words are `numberWords`' (P9h4). */
export function numberRule(readings: Reading[], w: KeyWorld): "none" | "ok" | "refused" {
  const n = w.key.number;
  if (w.key.persons?.required.length) return "none";
  const keyForms = w.forms.filter((f) => !f.headless && !w.respelled.has(f.p.compact)).map((f) => withBoundSigns(f.p));
  const mine = readings.map((r) => withBoundSigns(r.p));
  const sameSigns = (p: Prepared) => keyForms.some((k) => sameList(p.signs, k.signs));
  if (n) {
    const at = mine.filter((p) => p.numbers.length === 1 && Number(p.numbers[0]) === n.value);
    return at.some(sameSigns) ? "ok" : at.some(unknownBound) ? "none" : "refused";
  }
  const signal = (p: Prepared) => p.numbers.length > 0 || p.signs.length > 0;
  if (!keyForms.some(signal)) return "none";
  const meets = (p: Prepared, signs: boolean) => keyForms.some((k) => signal(k) && sameList(p.numbers, k.numbers) && (!signs || sameList(p.signs, k.signs)));
  if (mine.some((p) => meets(p, true))) return "ok";
  if (mine.some((p) => unknownBound(p) && meets(p, false))) return "none";
  return mine.every((p) => !signal(p)) && keyForms.some((k) => !signal(k)) ? "none" : "refused";
}

/** A number key's words (a unit) are optional unless the cue asks (missing → "unit"); an added
 *  word must be the label's, the NumberKey's label, the unit's or a statistic's symbol. [P9g, run 5
 *  Should 3] A rounding word before the number is none („ca. 120 Tage“), and a bare number key
 *  takes a percent sign („11 %“ for „11“). [P9h2, K7] A bound word read as its sign is none either,
 *  and a unit with a „/“ takes „pro“ („unter 50 Kopien pro ml“); [P9h2 review] „lang“ too (`NUMBER_FILLERS`). [P9h4] A range's
 *  words are none, a unit may be inflected (`unitTwin`). */
export function numberWords(a: Prepared, w: KeyWorld): number | "unit" | null {
  const unit = w.key.number?.unit ? wordsOf(prepare(w.key.number.unit)) : [];
  const kw = [...wordsOf(prepare(w.key.label)), ...wordsOf(prepare(altOf(w.key) ?? "")), ...wordsOf(prepare(w.key.number?.label ?? "")), ...unit];
  const slash = !!w.key.number?.unit?.includes("/");
  const each = wordsOf(withRanges(withBoundSigns(withoutRounding(a)))).map((t) => (STAT_SYMBOLS.has(t) || (!kw.length && t === PERCENT) || (slash && UNIT_SLASH_WORDS.has(t)) || NUMBER_FILLERS.has(t)
    ? 0 : minOf(kw, (k) => tokenEdits(t, k) ?? (unitTwin(t, k) ? 0 : null))));
  if (each.some((e) => e === null)) return null;
  if (w.unitAsked && !(unit.length ? unit : kw).every((k) => wordsOf(a).some((t) => tokenEdits(t, k) !== null))) return "unit";
  return each.reduce<number>((s, e) => s + (e ?? 0), 0);
}
