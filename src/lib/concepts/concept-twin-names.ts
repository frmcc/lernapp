/**
 * One concept under two unit names ([P9h5, X5]; book §5.2.5 „Reader“). The eleventh live run (Psychosomatik) made five pairs
 * of units out of single concepts: „DSM-5-System“ (reader:0, p25) and „DSM-5“ (reader:1, p25–27: both parts read p25), „Holy
 * Seven“ (p16) and „Holy 7 nach Alexander“ (p34, whose VALUE lists the same seven diseases), the recap figure p8 = p32 under
 * „Störungsspektrum der Psychosomatik“ and „Anteil somatischer und psychischer Faktoren“, the member „Konversionsstörungen/
 * dissoziative Störungen der Bewegung und Sinnesempfindung“ beside the unit „Konversionsstörungen“ — and each twin was the
 * other's rival: 8 of its 23 retirements were „fits: also <twin>“ (R1, R15, R10, R21 among them), L31's „DSM-5“ graded wrong.
 * Run 8 joined AB0 by two parts only because the names were equal (P9h2's K4); run 10's Variable twins were SYS10-1's.
 *   - `sameTermNames`: two names of one term — an alias list's part, a numeral as its number word, one inflection per word, a
 *     CODE-Head name as its CODE; never containment („Konfidenzintervall nach Neyman“), never a shared stem
 *     („Mittelwertvergleich“, Konversionsmodell / Konversionsstörungen, Ausschlussdiagnostik / Ausschlussverfahren).
 *   - `twinUnitsOf`: two units of one concept — `sameTermNames`, or near-equal label lists of one deck under related names.
 *   - `twinClassTerms`: the item check's class excuse built from both (an alias-list term naming the key, the key unit's twins).
 * Readers: `concept-reader-upload.ts › termTwinOf` (the Reader join), `team-item-keys.ts › unitTermOwners`, `team-item-reducers.ts ›
 * reduceCheck`. The name key is a parameter (the join's `concept-reader-join.ts › unitNameKey`, the item side's `plainNameKey`), as
 * `concept-reader-upload.ts › sameReaderUnit` takes it: this module never imports the join (it imports this one). Pure; raw strings in.
 */
import { codeHeadOf, codeKeyOf } from "@/lib/concepts/concept-code-labels";
import type { LexiconTerm } from "@/lib/concepts/concept-item-types";
import { memberLabelOf } from "@/lib/concepts/concept-item-terms";
import { wordForm } from "@/lib/concepts/concept-match-natural";
import { normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";
import { STOPWORDS } from "@/lib/concepts/concept-lexicon";

// SECTIONS (grep "^// §"):
//   §1 Codes · §2 One term, two names · §3 Twin units · §4 The class excuse

// §1 Codes

/**
 * [P9h5, X5/X12] A name's CODE in one spelling (`concept-code-labels.ts › codeKey`: „F45,4“ = „F45.4“, „DSM-V“ = „DSM 5“ =
 * „DSM-5“): the whole name a CODE or its Roman spelling (`bare`, `› codeKeyOf`), or a CODE-Head name, which names its CODE
 * („DSM-5-System“ = „DSM-5“: run 11's two units of p25; `› codeHeadOf`); else null. X12's contract, read from its owner
 * (`concept-code-labels.ts`); a bracket or any other word keeps a name off it („ICD-10 (Kapitel V)“ is no code).
 */
export function codeOf(name: string): { code: string; bare: boolean } | null {
  const bare = codeKeyOf(name);
  if (bare) return { code: bare, bare: true };
  const head = codeHeadOf(name);
  const code = head ? codeKeyOf(head) : null;
  return code ? { code, bare: false } : null;
}

// §2 One term, two names

/** [P9h5, X5] The name key the item side passes (`team-item-keys.ts › unitTermOwners`, `team-item-reducers.ts › reduceCheck`):
 *  normalised, leading articles out, every bracket kept — `sameTermNames`' own relations and no more (the join passes its
 *  `concept-reader-join.ts › unitNameKey`, which also drops a trailing abbreviation, as its named join always did). */
export const plainNameKey = (name: string): string => stripLeading(normalizeDe(name)).replace(/\s+/g, " ").trim();

/** The number words 1–12 (normalised, German and English) and their numerals. */
const NUMBER_WORDS: ReadonlyMap<string, string> = new Map([
  ...["eins", "zwei", "drei", "vier", "fuenf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwoelf"].map((w, i) => [w, String(i + 1)] as [string, string]),
  ...["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"].map((w, i) => [w, String(i + 1)] as [string, string]),
]);
/** A word's number 1–12: its numeral, or the number its word names; null for any other word. */
const numeralOf = (w: string): string | null => (/^(?:[1-9]|1[0-2])$/.test(w) ? w : NUMBER_WORDS.get(w) ?? null);

/** `s` split at `sep` outside brackets („Ulcus pepticus [ventriculi/duodeni]“ stays one piece). */
function splitOutside(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const c of s) {
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth = Math.max(0, depth - 1);
    if (c === sep && depth === 0) { out.push(cur); cur = ""; } else cur += c;
  }
  return [...out, cur];
}
/** A part of an alias list names something: a word of ≥ 3 letters or an acronym („ANOVA“, „SD“) — never a unit's short lower-case
 *  denominator („Kopien/ml“, „g/dl“, „mmol/l“: run 7's lexicon printed „Viruslast < 50 Kopien/ml“). */
const namePart = (p: string): boolean => /\p{L}{3,}/u.test(p) || /^\p{Lu}{2,}$/u.test(p);
/** The parts of an alias list „X/ Y“ (a slash outside brackets, spaces or none), each naming something (`namePart`); else the name. */
export function aliasParts(name: string): string[] {
  const parts = splitOutside(name, "/").map((p) => p.trim()).filter((p) => /\p{L}/u.test(p));
  return parts.length >= 2 && parts.every(namePart) ? parts : [name.trim()];
}
/** Is the name an alias list of ≥ 2 parts? */
export const isAliasList = (name: string): boolean => aliasParts(name).length >= 2;

/** Two names (no alias lists) of one term: one name key, a CODE-Head name and its CODE, or word for word one word (`nameKey`'s
 *  words at spaces and hyphens) as a numeral and its number word or in one inflection (`concept-match-natural.ts › wordForm`). */
function oneName(x: string, y: string, nameKey: (n: string) => string): boolean {
  const kx = nameKey(x), ky = nameKey(y);
  if (!kx || !ky) return false;
  if (kx === ky) return true;
  const cx = codeOf(x), cy = codeOf(y);
  if (cx && cy) return cx.code === cy.code && (cx.bare || cy.bare);
  const tx = kx.split(/[\s-]+/).filter(Boolean), ty = ky.split(/[\s-]+/).filter(Boolean);
  return tx.length === ty.length && tx.every((t, i) => t === ty[i] || (numeralOf(t) !== null && numeralOf(t) === numeralOf(ty[i])) || wordForm(t, ty[i]) !== null);
}

/**
 * [P9h5, X5] Are `a` and `b` two names of one term? Both through `nameKey` (the join's `concept-reader-join.ts › unitNameKey`); an
 * alias list „X/ Y“ splits into its parts and any part pair may match (`aliasParts`); word for word equal, a numeral as its number
 * word 1–12 (German or English: „2-Stichproben-t-Test“ = „Zwei-Stichproben-t-Test“) or one inflection per word („Varianzanalysen“
 * = „Varianzanalyse“); a CODE-Head name equals its CODE (`codeOf`: run 11's „DSM-5-System“ = „DSM-5“), two CODE-Head names of one
 * CODE only by their name key. Never containment („Konfidenzintervall“ ≠ „Konfidenzintervall nach Neyman“; run 11's „Konversionsmodell“
 * ≠ „Konversionsmodell nach Thure von Uexküll“, „Holy Seven“ ≠ „Holy 7 nach Alexander“), never a shared stem („Mittelwert“ ≠
 * „Mittelwertvergleich“; „Ausschlussdiagnostik“ ≠ „Ausschlussverfahren“).
 */
export function sameTermNames(a: string, b: string, nameKey: (n: string) => string): boolean {
  const as = aliasParts(a), bs = aliasParts(b);
  return as.some((x) => bs.some((y) => oneName(x, y, nameKey)));
}

// §3 Twin units

/** Two label lists of two units share at least this many labels when the units are one concept (`twinUnitsOf`). */
export const TWIN_LABELS = 3;
/** [P9h5 review, GEN-B3] …and at least this share of each list: near-equal lists, never one list inside a longer one. */
export const TWIN_SHARE = 0.8;
/** A unit as the twin test reads it: its id, its name, its label lists (`labelListsOf`) and [P9h5 review, GEN-B3] the sources its facts
 *  stand in (`twinUnitsFrom`: one deck). */
export interface TwinUnit { id: string; name: string; lists: readonly (readonly string[])[]; sources?: readonly string[] }
/** A fact as the label lists read it. */
export type ListFact = { setId?: string | null; type: string; keySlot: string; subject: string; value: string; relation?: string; sourceId?: string | null };

/** A text without its bracketed parts („Ulcus pepticus [ventriculi/duodeni]“ → „Ulcus pepticus“). */
const withoutBrackets = (s: string): string => s.replace(/\([^()]*\)|\[[^[\]]*\]/g, " ").replace(/\s+/g, " ").trim();
/** A VALUE's comma items, brackets out, a closing „…“, „etc.“ or „usw.“ off; each with a letter. */
function commaItems(value: string): string[] {
  return withoutBrackets(value).split(",").map((x) => x.replace(/\s*(?:…|\.\.\.|\betc\.?|\busw\.?)\s*$/i, "").trim()).filter((x) => /\p{L}/u.test(x));
}

/**
 * [P9h5, X5] A unit's label lists: each of its sets' member labels (`concept-item-terms.ts › memberLabelOf`; a member without a name
 * none), and the comma items of each fact VALUE with ≥ `TWIN_LABELS` of them, brackets out — run 11's „Holy 7 nach Alexander“ lists
 * the seven diseases of „Holy Seven“'s set in one p34 VALUE („Ulcus pepticus, Colitis ulcerosa/Morbus Crohn, Asthma bronchiale, …“).
 */
export function labelListsOf(facts: readonly ListFact[]): string[][] {
  const sets = new Map<string, string[]>();
  for (const f of facts) {
    const label = f.setId ? memberLabelOf(f) : "";
    if (f.setId && label) sets.set(f.setId, [...(sets.get(f.setId) ?? []), label]);
  }
  return [...sets.values(), ...facts.map((f) => commaItems(f.value)).filter((items) => items.length >= TWIN_LABELS)];
}

/** The endings `concept-match-natural.ts › wordForm` reads as number or case on a stem of ≥ 5 letters (never a derivation's „-i…“). */
const WORD_ENDINGS = ["e", "en", "n", "s", "es", "er", "em", "ern", "ens"];
/** A word's prefilter keys: itself, its number 1–12 (numeral or number word) and its stem of ≥ 5 letters without each ending
 *  (`WORD_ENDINGS`) — two words of one term (same, numeral and word, or `wordForm`'s inflection) always share one. */
const wordKeys = (w: string): string[] => [w, ...(numeralOf(w) ? [numeralOf(w) as string] : []),
  ...WORD_ENDINGS.filter((e) => w.endsWith(e) && w.length - e.length >= 5).map((e) => w.slice(0, -e.length))];
/** A label's prefilter keys: per alias part its word count with its first word's keys (`wordKeys`), and its CODE (`codeOf`) — two
 *  names of one term (`sameTermNames`) share one, so only label pairs sharing a key are compared by `sameTermNames`. */
function termKeys(label: string, nameKey: (n: string) => string): Set<string> {
  return new Set(aliasParts(label).flatMap((p) => {
    const words = nameKey(p).split(/[\s-]+/).filter(Boolean), code = codeOf(p)?.code;
    return [...(words.length ? wordKeys(words[0]).map((k) => `${words.length}:${k}`) : []), ...(code ? [`#${code}`] : [])];
  }));
}
/** `nameKey` remembered per name (a module's labels and names are read many times in one call). */
function remembered(nameKey: (n: string) => string): (n: string) => string {
  const seen = new Map<string, string>();
  return (n) => { let k = seen.get(n); if (k === undefined) { k = nameKey(n); seen.set(n, k); } return k; };
}
/** A label list prepared once: its labels brackets out (each once), each label's prefilter keys and the labels by key. */
interface PreparedList { labels: string[]; keys: Set<string>[]; byKey: Map<string, number[]> }
/** A unit prepared once: its name's prefilter keys and its prepared lists. */
interface PreparedUnit { name: Set<string>; lists: PreparedList[] }
/** Per units array and name key, each unit prepared (by unit id): a check call compares one module's units for every keyed item
 *  (`twinClassTerms`), each name and list label prepared once. */
const PREPARED = new WeakMap<readonly TwinUnit[], Map<(n: string) => string, Map<string, PreparedUnit>>>();
function preparedUnits(units: readonly TwinUnit[], nameKey: (n: string) => string): Map<string, PreparedUnit> {
  const byKey = PREPARED.get(units) ?? new Map<(n: string) => string, Map<string, PreparedUnit>>();
  PREPARED.set(units, byKey);
  let out = byKey.get(nameKey);
  if (!out) {
    const key = remembered(nameKey);
    out = new Map(units.map((u) => [u.id, { name: termKeys(u.name, key), lists: u.lists.map((l) => {
      const labels = [...new Set(l.map(withoutBrackets))], keys = labels.map((x) => termKeys(x, key)), byKey = new Map<string, number[]>();
      keys.forEach((ks, i) => ks.forEach((k) => byKey.set(k, [...(byKey.get(k) ?? []), i])));
      return { labels, keys, byKey };
    }) }]));
    byKey.set(nameKey, out);
  }
  return out;
}
/** Do two prefilter key sets share a key? */
function meet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const k of a) if (b.has(k)) return true;
  return false;
}
/** How many labels two prepared lists share: each label of `a` naming a different label of `b` (`sameTermNames`, brackets out), only
 *  pairs sharing a prefilter key (`byKey`) compared. */
function sharedLabels(a: PreparedList, b: PreparedList, nameKey: (n: string) => string): number {
  if (a.labels.length < TWIN_LABELS || b.labels.length < TWIN_LABELS) return 0;
  const used = new Set<number>();
  let n = 0;
  for (let i = 0; i < a.labels.length; i++) {
    const near = [...new Set([...a.keys[i]].flatMap((k) => b.byKey.get(k) ?? []))].sort((x, y) => x - y);
    const j = near.find((k) => !used.has(k) && sameTermNames(a.labels[i], b.labels[k], nameKey));
    if (j !== undefined) { used.add(j); n++; }
  }
  return n;
}

/** [P9h5 review, GEN-B3] Two lists near-equal: ≥ `TWIN_LABELS` shared labels and ≥ `TWIN_SHARE` of each list. */
const nearEqual = (a: PreparedList, b: PreparedList, nameKey: (n: string) => string): boolean => {
  const n = sharedLabels(a, b, nameKey);
  return n >= TWIN_LABELS && n >= TWIN_SHARE * a.labels.length && n >= TWIN_SHARE * b.labels.length;
};
/** Prepositions a name links its parts with beside `STOPWORDS` (normalised): no shared word („… nach Freud“, „… nach Alexander“). */
const LINK_WORDS: ReadonlySet<string> = new Set(["nach", "laut", "bei", "beim", "ueber", "unter", "vor", "durch", "gegen", "ohne", "zwischen", "seit", "bis", "gemaess", "versus"]);
/** [P9h5 review, GEN-B3] Do two unit names share a content word (in one inflection, `concept-match-natural.ts › wordForm`), a compound's
 *  head of ≥ 4 letters („Lagemaße“ / „Maße der zentralen Tendenz“) or a number 1–12 (a numeral as its word: „Holy Seven“ / „Holy 7 nach
 *  Alexander“)? „t-Test“ / „Varianzanalyse“ share none. */
function relatedNames(a: string, b: string, nameKey: (n: string) => string): boolean {
  const words = (n: string) => nameKey(n).split(/[\s/-]+/).filter((w) => (/^[a-z]{3,}$/.test(w) && !STOPWORDS.has(w) && !LINK_WORDS.has(w)) || numeralOf(w) !== null);
  const wb = words(b), head = (x: string, y: string) => y.length >= 4 && x.length > y.length && x.endsWith(y);
  return words(a).some((x) => wb.some((y) => wordForm(x, y) !== null || head(x, y) || head(y, x) || (numeralOf(x) !== null && numeralOf(x) === numeralOf(y))));
}

/**
 * [P9h5, X5] The units that are `unit` under another name: `sameTermNames` of the two names, or two label lists (`labelListsOf`)
 * sharing ≥ `TWIN_LABELS` labels — run 11's „Holy Seven“ and „Holy 7 nach Alexander“ (seven of seven). Two shared labels make no
 * twin (a list and its sub-list, two lists of one slide). [P9h5 review, GEN-B3] The label path needs near-equal lists (`nearEqual`), two
 * units of one deck (a shared fact source: run 11's two Reader parts of one PDF) and related names (`relatedNames`): over a semester's
 * lexicon „t-Test“ and „Varianzanalyse“ list the same assumptions (4 of 4), and their twinship excused „fits: also Varianzanalyse“ on a
 * t-Test key. The join itself never merges by labels: at the join no member list exists,
 * and a merge after the build would re-key stored concepts, facts, sets and edges (X5's label join LEFT); the item check reads this.
 * Names and lists are prepared once per `units` array and name key (`preparedUnits`; only pairs sharing a prefilter key, `termKeys`,
 * are compared): 20 keyed items over a semester's module of 420 units cost ≈ 0.4 s, ≈ 6.7 s compared pair by pair.
 */
export function twinUnitsOf(unit: TwinUnit, units: readonly TwinUnit[], nameKey: (n: string) => string): string[] {
  const key = remembered(nameKey), all = preparedUnits(units, nameKey);
  const mine = all.get(unit.id) ?? preparedUnits([unit], nameKey).get(unit.id) as PreparedUnit;
  const deck = (u: TwinUnit) => (u.sources ?? []).some((x) => (unit.sources ?? []).includes(x));
  return units.filter((u) => {
    const p = all.get(u.id);
    return u.id !== unit.id && !!p && ((meet(p.name, mine.name) && sameTermNames(u.name, unit.name, key))
      || (deck(u) && relatedNames(u.name, unit.name, key) && p.lists.some((l) => mine.lists.some((m) => nearEqual(l, m, key)))));
  }).map((u) => u.id);
}

/** The module's units as `twinUnitsOf` reads them: each concept term of the lexicon (its owner, its label) with its facts' lists and
 *  [P9h5 review, GEN-B3] their sources. */
export function twinUnitsFrom(terms: readonly LexiconTerm[], facts: readonly (ListFact & { conceptId: string })[]): TwinUnit[] {
  const byUnit = new Map<string, ListFact[]>();
  for (const f of facts) byUnit.set(f.conceptId, [...(byUnit.get(f.conceptId) ?? []), f]);
  return terms.filter((t) => t.ownerKind === "concept").map((t) => {
    const fs = byUnit.get(t.ownerId) ?? [];
    return { id: t.ownerId, name: t.label, lists: labelListsOf(fs), sources: [...new Set(fs.flatMap((f) => (f.sourceId ? [f.sourceId] : [])))] };
  });
}

// §4 The class excuse

/**
 * [P9h5, X5] The lexicon terms a reverse key's candidates check excuses as the key's own class (`team-item-reducers.ts ›
 * reduceCheck` adds them to `classes`; `team-item-acceptance.ts › judgeCandidates`: never right, never a retirement): a term whose
 * label is an alias list with a part naming the key (its label or an ACCEPT form, `sameTermNames`), and the concept terms of the key
 * unit's twins (`twinUnitsOf` over `units`). Run 11 retired R10 „fits: also Konversionsstörungen/ dissoziative Störungen der
 * Bewegung und Sinnesempfindung“ (a member naming the key „Konversionsstörungen“) and R1, R15 „fits: also Holy Seven“ (the twin of
 * the key's unit „Holy 7 nach Alexander“); R21 keeps its rival „Konversionsmodell“ (one stem, no twin).
 */
export function twinClassTerms(key: { label: string; accept?: readonly { form: string }[] }, unitId: string | null, terms: readonly LexiconTerm[],
  units: readonly TwinUnit[], nameKey: (n: string) => string): string[] {
  const names = [key.label, ...(key.accept ?? []).map((a) => a.form)].filter((n) => !!n.trim());
  const alias = terms.filter((t) => isAliasList(t.label) && aliasParts(t.label).some((p) => names.some((n) => sameTermNames(p, n, nameKey))));
  const own = unitId ? units.find((u) => u.id === unitId) : undefined;
  const twins = new Set(own ? twinUnitsOf(own, units, nameKey) : []);
  return [...new Set([...alias.map((t) => t.id), ...terms.filter((t) => t.ownerKind === "concept" && twins.has(t.ownerId)).map((t) => t.id)])];
}
