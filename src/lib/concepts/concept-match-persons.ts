/**
 * Attribution keys graded by their persons (K-B6, book §5.3.6): `gradePersons` reads the surnames a key requires and the other
 * lexicon persons an answer names. Split from `concept-match.ts` (its old §4) along the size cap in P9h4; `concept-match.ts ›
 * gradeTerm` calls it with its key world (`concept-match-world.ts › keyWorld`, read through `PersonsWorld`). Pure; server-side.
 */
import type { LexiconTerm, TermKey, TermMatch } from "@/lib/concepts/concept-item-types";
import { foldTransliteration, normalizeDe, withParts } from "@/lib/concepts/concept-normalize";
import { minOf, tokenEdits, type Prepared } from "@/lib/concepts/concept-term-forms";

/** What `gradePersons` reads of the matcher's key world (`concept-match-world.ts › keyWorld`): the key, the other lexicon terms, whether
 *  his cue names one, the key's forms (their years) and whether the cue asks a year. */
export interface PersonsWorld<O extends { term: LexiconTerm }> {
  key: TermKey;
  others: readonly O[];
  cueNamed(o: O): boolean;
  forms: readonly { p: Prepared }[];
  yearAsked: boolean;
}

/** The matcher's verdict shape (`concept-match.ts`' own builder, for this module's verdicts). */
const termMatch = (verdict: TermMatch["verdict"], over: Partial<Omit<TermMatch, "verdict">> = {}): TermMatch =>
  ({ verdict, matchedForm: null, edits: null, refusal: null, closer: null, ...over });
const closerOf = (o: { term: LexiconTerm }) => ({ termId: o.term.id, label: o.term.label });

const ET_AL = /^(?:et\.?\s*al\.?|u\.\s*a\.?)$/i;
const YEAR = /^(?:1[6-9]|20)\d{2}$/;

/** Surname keys of a printed name: capitalised parts (particles out), no initials, normalised and
 *  transliteration-folded („van der Waerden“ → waerden, „J. W. Tukey“ → tukey). */
function surnames(printed: string): string[] {
  const parts = printed.split(/[\s-]+/).filter(Boolean);
  const upper = parts.filter((p) => /^\p{Lu}/u.test(p));
  return (upper.length ? upper : parts).filter((p) => !/^\p{L}\.?$/u.test(p))
    .map((p) => foldTransliteration(normalizeDe(p).replace(/[^a-z0-9]/g, ""))).filter((k) => k.length >= 2);
}

/**
 * By persons (K-B6): every required author → `correct`, some → `partial`, only co-authors →
 * `wrong` (closer term); another lexicon person alone → its closer term, beside his → hedge. A year
 * only when the cue asks: missing → `partial`, another → `number`. Null when nobody is named.
 */
export function gradePersons<O extends { term: LexiconTerm }>(a: Prepared, w: PersonsWorld<O>): TermMatch | null {
  const persons = w.key.persons;
  const keys = (names: readonly string[]) => names.filter((n) => !ET_AL.test(n.trim())).map(surnames).filter((k) => k.length);
  const required = keys(persons?.required ?? []);
  const optional = keys(persons?.optional ?? []);
  if (!required.length) return null;
  const tokens = withParts(a.tokens).filter((t) => !/\d/.test(t));
  const named = (ks: string[]) => {
    const each = ks.map((k) => minOf(tokens, (t) => tokenEdits(t, k)));
    return each.some((e) => e === null) ? null : each.reduce<number>((s, e) => s + (e ?? 0), 0);
  };
  const reqEdits = required.map(named);
  const reqHits = reqEdits.filter((e) => e !== null).length;
  const optHits = optional.filter((k) => named(k) !== null).length;
  const mine = new Set([...required, ...optional].flat());
  const others = w.others.filter((o) => {
    const ks = o.term.slotType === "person" && !w.cueNamed(o) ? surnames(o.term.label) : [];
    return ks.length > 0 && !ks.some((k) => mine.has(k)) && named(ks) !== null;
  });
  if (others.length && (reqHits + optHits > 0 || others.length >= 2)) return termMatch("wrong", { refusal: "hedge" });
  if (others.length) return termMatch("wrong", { refusal: "closer_term", closer: closerOf(others[0]) });
  if (reqHits < required.length) return reqHits ? termMatch("partial", { matchedForm: w.key.label }) : optHits ? termMatch("wrong", { refusal: "closer_term" }) : null;
  const edits = reqEdits.reduce<number>((s, e) => s + (e ?? 0), 0);
  const keyYears = w.forms.flatMap((f) => f.p.numbers).filter((n) => YEAR.test(n));
  const years = a.numbers.filter((n) => YEAR.test(n));
  if (w.yearAsked && keyYears.length && years.some((y) => !keyYears.includes(y))) return termMatch("wrong", { refusal: "number" });
  const yearMissing = w.yearAsked && keyYears.length > 0 && !years.length;
  return termMatch(yearMissing ? "partial" : "correct", { matchedForm: w.key.label, edits });
}
