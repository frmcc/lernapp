// A key's numbered short forms (book §5.3.5, check 9), pure: „Typ I“ and „Typ 1“ for „Typ-I-Fehler“. Split from
// `team-item-acceptance.ts` along its size cap in P9h6 (R17), verbatim, so that both the blind check's acceptance
// (`team-item-acceptance.ts › judgeCandidates`) and the reverse key (`team-item-keys.ts › reverseKey`) read one rule without
// importing each other. A leaf: it imports only the normaliser. Suite: teamitemsio.
import { compactForm, normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";

/** Roman numerals a numbered short form reads (`numberedShortForms`), I to XII. */
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x", "xi", "xii"];
const numeralOf = (w: string): number | null => {
  const r = ROMAN.indexOf(w.toLowerCase());
  return r >= 0 ? r + 1 : /^(?:[1-9]|1[0-2])$/.test(w) ? Number(w) : null;
};
/**
 * [P9g, the fifth live run's R5, R10] A key's numbered short forms: its words up to a Roman or Arabic number of its
 * own that more words follow, in both spellings — „Typ I“ and „Typ 1“ for „Typ-I-Fehler“ (the run's „Typ I“ of a
 * summary slide for its „Typ-I-…“ key). None for a key without such a number or ending in it.
 */
export function numberedShortForms(label: string): string[] {
  const words = label.split(/[\s-]+/).filter(Boolean);
  const at = words.findIndex((w, i) => i > 0 && numeralOf(w) !== null);
  if (at < 1 || at === words.length - 1) return [];
  const head = words.slice(0, at).join(" "), n = numeralOf(words[at]) as number;
  return [`${head} ${ROMAN[n - 1].toUpperCase()}`, `${head} ${n}`];
}

/** A name as a short form compares: normalised, a leading article out, no spaces or hyphens. */
const compactName = (s: string) => compactForm(stripLeading(normalizeDe(s)));
/**
 * [P9h6, run 12's S4 (IT12-5, ACC12-4)] Is `short` one of `long`'s numbered short forms (`numberedShortForms`)? The rule read both
 * ways: run 12's R3 and its redo R26 (key „Typ I“, p42 „Allergie-Typen“) retired „fits: also Typ-I-Allergie“ — the key's own type
 * under its long name — because only the key's short forms were read, never a rival's whose short form is the key; a different
 * number („Typ-II-Allergie“ for „Typ I“) is none.
 */
export function isNumberedShortForm(short: string, long: string): boolean {
  const s = compactName(short);
  return !!s && numberedShortForms(long).some((x) => compactName(x) === s);
}
