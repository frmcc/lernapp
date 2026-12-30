/**
 * The words of a set cue (check 10, `concept-item-checks.ts › setCueIssues`; book §5.3.3, K-B2): the count it states, the
 * words that ask the members' names (`NAME_WORD_RE`, `NAME_PAIRS`, read by `concept-item-drafts.ts › numberingIn` too) and
 * [P9h4, SYS-1] where a value word asks the members' values (`valueAsks`). Moved here from `concept-item-checks.ts`
 * (`COUNT_WORDS`) and `concept-item-drafts.ts` (the names words, `INSTEAD`) so both files read one copy.
 *
 * [P9h4, SYS-1] Run 9's set-like Kern „4 Arten von Allergien“ died at code three runs running (runs 7 and 8 on paper, run 9
 * MISSED): its redo R27 „Nenne die vier Arten von Allergien anhand ihrer beschreibenden Namen (ohne Typenbezeichnungen).“ —
 * the check note's own words — failed `set_values: beschreibenden`, a word that only qualified the names it asked. Any word of
 * the old list failed a set cue wherever it stood, so Statistik I's „Nenne die vier Skalenniveaus von Merkmalen.“, „Nenne die
 * drei Lagemaße eines Merkmals.“ or „Welche drei Kennwerte beschreiben die zentrale Tendenz?“ failed too, though none asks a
 * value. A value word now asks only where it asks. Pure; raw strings in.
 */
// SECTIONS (grep "^// §"):
//   §1 counts and names · §2 value words
import { NEGATION } from "@/lib/concepts/concept-lexicon";
import { contentTokens, dropNotOnly, isEntryWord, normalizeDe, stemMatch, stripLeading, withParts } from "@/lib/concepts/concept-normalize";

// §1 counts and names

/** The count words a set cue states its count by (check 10), normalised; one or two digits count too (`countOf`). */
export const COUNT_WORDS: Readonly<Record<string, number>> = {
  beide: 2, beiden: 2, zwei: 2, drei: 3, vier: 4, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, zwoelf: 12,
  both: 2, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
/** The count a normalised word states, else null. */
export const countOf = (w: string): number | null => (w in COUNT_WORDS ? COUNT_WORDS[w] : /^\d{1,2}$/.test(w) ? Number(w) : null);

/** [P9h3, R2] A word by which a cue asks the members' names („mit ihren Reaktionsbezeichnungen“, „Namen“, „Wie heißen …?“, „Wie
 *  nennt man …?“, "by their names"), never the cue's first word (its list verb: „Benenne …“, "Name the four …"). Normalised,
 *  without hyphens; `NAME_PAIRS` its two-word forms. */
export const NAME_WORD_RE = /^(?:[a-z]*bezeichnung(?:en)?|[a-z]*namen|[a-z]+name|heisst|heissen|benenn[a-z]*|benannt[a-z]*|names|called|terms)$/;
export const NAME_PAIRS: ReadonlySet<string> = new Set(["nennt man", "nennen sich", "nennt sich"]);
/** [P9h3, R2] Words that put what follows outside the ask, beside `NEGATION`'s („statt nach Typbezeichnung“, "instead of"). */
export const INSTEAD: ReadonlySet<string> = new Set(["statt", "anstatt", "anstelle", "instead", "rather"]);

// §2 value words

/** The words that may ask a member's value (K-B2, the old `VALUE_REQUEST_RE` split in two): nouns of a value … */
const VALUE_NOUN_RE = /^(?:alter|alters|altersangabe\w*|altersspanne\w*|wert|werte|werten|zahlenwert\w*|merkmal\w*|ages?|values?|features?)$/;
/** … and the verbs of an explanation with their derivations; `EXPLAIN_NOUN_RE` their nouns („Beschreibung“, „Erklärungsansätze“),
 *  read as value nouns. */
const EXPLAIN_RE = /^(?:beschreib|erklaer|definier|describe|explain|define)\w*$/;
const EXPLAIN_NOUN_RE = /^(?:beschreib|erklaer|definier)ung/;
/** An inflected participle is an attribute („beschreibenden Namen“, „der beschreibenden Statistik“, „die definierten Skalen“). */
const ATTRIBUTE_RE = /^(?:(?:beschreib|erklaer|definier)end(?:e[mnrs]?)?|(?:erklaert|definiert)e[mnrs]?)$/;
/** The du-imperative: an instruction wherever it stands („… und beschreibe sie“). */
const IMPERATIVE_RE = /^(?:beschreibe?|erklaere?|definiere?)$/;
/** What a clause opens with when the list is its subject: a „welche“ question, a relative clause after a comma. */
const ASKERS: ReadonlySet<string> = new Set(["welche", "welcher", "welches", "welchen", "welchem", "which"]);
const RELATIVES: ReadonlySet<string> = new Set(["der", "die", "das", "denen", "welche", "welcher", "welches", "which", "that", "who"]);
const PREPOSITIONS: ReadonlySet<string> = new Set(["an", "auf", "aus", "bei", "durch", "fuer", "in", "mit", "nach", "von", "zu", "by", "for", "from", "of", "with"]);
/** Words a verb-final relative clause may end with after its verb („…, die sie beschreiben können“). */
const AUX: ReadonlySet<string> = new Set([
  "kann", "kannst", "koennen", "koennt", "koennte", "koennten", "soll", "sollst", "sollen", "sollte", "sollten", "muss", "musst", "muessen", "werden", "wird",
  "will", "willst", "wollen", "wollte", "wollten", "lassen", "laesst", "can", "could", "may",
]);
/** Words that make a value noun the members' own (within `OWN_WINDOW` words before it; [P9h4 review, FID-2] the singular „sein …“ too:
 *  „gib für jedes seinen Wert an“) … */
const OWNERS: ReadonlySet<string> = new Set([
  "ihr", "ihre", "ihren", "ihrer", "ihrem", "ihres", "sein", "seine", "seinen", "seiner", "seinem", "seines", "deren", "dessen", "jeweils", "jeweilige",
  "jeweiligen", "jeweiliger", "jeweiligem", "je", "their", "its", "each", "respective", "mit", "samt", "nebst", "inklusive", "inkl", "einschliesslich", "plus",
  "with", "including",
]);
/** … or a distributive pronoun in its clause, before or after it, that stands for the members (`distributes`) … */
const DISTRIBUTIVES: ReadonlySet<string> = new Set(["jede", "jedem", "jeden", "jeder", "jedes", "every", "each"]);
/** … or add it to the names: right after „und“, or after „und“ and an article, with one word between at most („und die Merkmale“,
 *  „und das typische Alter“; „qualitativer und quantitativer Merkmale“ adds nothing). */
const AND: ReadonlySet<string> = new Set(["und", "sowie", "and"]);
const ARTICLES: ReadonlySet<string> = new Set(["die", "der", "das", "den", "dem", "des", "ein", "eine", "einen", "einem", "einer", "the", "a", "an"]);
/** … or make it the head of the ask, ahead of the members' count („Welche Merkmale haben die vier …?“, „Nenne die Merkmale der …“). */
const HEADS: ReadonlySet<string> = new Set([...ASKERS, "what", "nenne", "nennen", "nennt", "benenne", "benennen", "gib", "gebt", "zaehle", "zaehl", "liste", "name", "list", "give", "state"]);
const OWN_WINDOW = 3;
/** A clause ends at a mark, or at a coordinator that opens a clause of its own — a question word, a pronoun or an explanation verb
 *  after it („… gibt es und wie beschreibt man sie?“, „… nennen und beschreiben“); one that joins two words of a phrase („Erleben und
 *  Verhalten“, „somatischer und psychischer Faktoren“) ends nothing. */
const MARK = /^[,;:?!.()]$/;
const COORDINATORS: ReadonlySet<string> = new Set(["und", "oder", "sowie", "bzw", "and", "or"]);
const OPENERS: ReadonlySet<string> = new Set([
  "wie", "was", "welche", "welcher", "welches", "welchen", "welchem", "wer", "wo", "wann", "warum", "wozu", "wodurch", "weshalb", "man", "sie", "er", "es", "du", "ihr", "wir",
  "how", "what", "which", "who", "where", "when", "why", "they", "you", "it", "we",
]);

/** A cue's words and clause marks, normalised („nicht nur … sondern auch“ dropped; a spaced dash splits like a semicolon). */
const cueTokens = (text: string): string[] => dropNotOnly(normalizeDe(text)).replace(/\s-\s/g, " ; ").match(/[a-z0-9]+(?:-[a-z0-9]+)*|[,;:?!.()]/g) ?? [];
/** Does a clause end after word `j` (`OPENERS`)? */
const endsAfter = (toks: readonly string[], j: number): boolean =>
  MARK.test(toks[j]) || (COORDINATORS.has(toks[j]) && (OPENERS.has(toks[j + 1] ?? "") || EXPLAIN_RE.test(toks[j + 1] ?? "")));
/** Where the clause holding word `i` starts. */
function clauseStart(toks: readonly string[], i: number): number {
  let s = i;
  while (s > 0 && !endsAfter(toks, s - 1)) s--;
  return s;
}
/** The last word of the clause holding word `i`. */
function clauseEnd(toks: readonly string[], i: number): number {
  let e = i;
  while (e + 1 < toks.length && !endsAfter(toks, e)) e++;
  return e;
}

/** The words of a cue as check 10's value rule reads them: its tokens, the list's title words (`frame`), the count words. */
interface CueWords { toks: readonly string[]; title: ReadonlySet<string> }
const namesList = (c: CueWords, w: string): boolean => countOf(w) !== null || c.title.has(w) || [...c.title].some((x) => stemMatch(x, w));

/** Does an explanation verb at `i` ask the members' values? An attribute never; the du-imperative always; a finite form not when
 *  the list — its count or a title word — is its subject: a „welche“ question („Welche drei Kennwerte beschreiben …?“) or a
 *  relative clause on the list's clause („Nenne die drei Kennwerte, die die zentrale Tendenz beschreiben.“, „…, mit denen …
 *  beschreiben will“). „Beschreibe …“, „… nennen und beschreiben“, „wie beschreibt man sie?“ ask values. */
function verbAsks(c: CueWords, i: number): boolean {
  const { toks } = c, w = toks[i];
  if (ATTRIBUTE_RE.test(w)) return false;
  if (IMPERATIVE_RE.test(w)) return true;
  const s = clauseStart(toks, i);
  const asker = ASKERS.has(toks[s]) ? s : PREPOSITIONS.has(toks[s]) && ASKERS.has(toks[s + 1] ?? "") ? s + 1 : -1;
  if (asker >= 0 && asker < i && toks.slice(asker + 1, i).some((x) => namesList(c, x))) return false;
  const rel = RELATIVES.has(toks[s]) ? s : PREPOSITIONS.has(toks[s]) && RELATIVES.has(toks[s + 1] ?? "") ? s + 1 : -1;
  if (rel < 0 || rel >= i || s < 2 || toks[s - 1] !== ",") return true;
  const p = clauseStart(toks, s - 2);
  if (!toks.slice(p, s - 1).some((x) => namesList(c, x))) return true;
  let e = i + 1;
  while (e < toks.length && AUX.has(toks[e])) e++;
  return !(e >= toks.length || MARK.test(toks[e]) || i - rel === 1 || (i - rel === 2 && AUX.has(toks[i - 1])));
}

/**
 * [P9h4 review, FID-2] Does a distributive pronoun at `k` stand for the members — what follows it an article, a preposition, an owner
 * word, a count, a word of the list's title (`namesList`), a mark or nothing („für jedes der vier …“, „zu jedem ein Merkmal“, „für jedes
 * seinen Wert“, "for every level")? As a noun's own determiner („jedes Merkmal“, „in jeder Studie“) it says nothing of them.
 */
function distributes(c: CueWords, k: number): boolean {
  const next = c.toks[k + 1];
  return DISTRIBUTIVES.has(c.toks[k]) && (next === undefined || MARK.test(next) || ARTICLES.has(next) || PREPOSITIONS.has(next) || OWNERS.has(next) || namesList(c, next));
}

/** Does a value noun at `i` ask the members' values: their own (`OWNERS`; [P9h4 review, FID-2] or a distributive pronoun in its clause,
 *  `distributes`: without it „Nenne für jedes der vier Skalenniveaus ein Merkmal.“, „Ordne jedem der vier Skalenniveaus ein Merkmal zu.“
 *  and "… give one feature for every level." passed, which 4e79305 failed), added to the names (`AND`), or the head of the ask
 *  that no count before it in its clause governs (`HEADS`, or its clause's first word with more after it)? The class noun the
 *  count names („die drei Merkmale der B-Symptomatik“), a complement („Skalenniveaus von Merkmalen“, „eines Merkmals“), a topic
 *  before a dash or a generic subject („Wie können Merkmale variieren?“) asks none. */
function nounAsks(c: CueWords, i: number): boolean {
  const { toks } = c;
  const s = clauseStart(toks, i);
  if (toks.slice(Math.max(s, i - OWN_WINDOW), i).some((x) => OWNERS.has(x))) return true;
  for (let k = s; k <= clauseEnd(toks, i); k++) if (k !== i && distributes(c, k)) return true;
  const [b3, b2, b1] = [toks[i - 3] ?? "", toks[i - 2] ?? "", toks[i - 1] ?? ""];
  if (AND.has(b1) || (AND.has(b2) && ARTICLES.has(b1)) || (AND.has(b3) && ARTICLES.has(b2))) return true;
  const head = (i === s && i + 1 < toks.length && !MARK.test(toks[i + 1])) || toks.slice(Math.max(s, i - 2), i).some((x) => HEADS.has(x));
  return head && !toks.slice(s, i).some((x) => countOf(x) !== null);
}

/**
 * [P9h4, SYS-1] The first word of a set cue that asks the members' values, else null — what check 10's `set_values` names. A
 * word of the old list (`VALUE_NOUN_RE`, `EXPLAIN_RE`) asks unless: it is a word of the list's title or its unit's name
 * (`frame`, `SetCueSpec.frame`: „Nenne die drei Merkmale der Normalverteilung.“), it is a names word itself („Merkmalsnamen“) or
 * one follows it („beschreibenden Namen“), a negation or `INSTEAD` word stands up to three words before it in its clause („ohne
 * sie zu beschreiben“); an explanation verb asks only as an instruction (`verbAsks`), a value noun only as the members' own,
 * added to the names or as the head of the ask (`nounAsks`). „Nenne die vier Skalenniveaus und beschreibe sie.“, „… mit ihren
 * Merkmalen“, „… samt Altersangabe“ and „Welche Merkmale haben die vier …?“ still fail.
 */
export function valueAsks(text: string, frame: readonly string[] = []): string | null {
  const c: CueWords = { toks: cueTokens(text), title: new Set(frame.flatMap((n) => withParts(contentTokens(stripLeading(normalizeDe(n)))))) };
  const { toks } = c;
  for (let i = 0; i < toks.length; i++) {
    const w = toks[i];
    const verb = EXPLAIN_RE.test(w) && !EXPLAIN_NOUN_RE.test(w);
    if (!verb && !VALUE_NOUN_RE.test(w) && !EXPLAIN_NOUN_RE.test(w)) continue;
    if (c.title.has(w) || [...c.title].some((x) => stemMatch(x, w))) continue;
    if (NAME_WORD_RE.test(w) || NAME_WORD_RE.test(toks[i + 1] ?? "") || NAME_PAIRS.has(`${toks[i + 1] ?? ""} ${toks[i + 2] ?? ""}`)) continue;
    if (toks.slice(Math.max(clauseStart(toks, i), i - 3), i).some((x) => INSTEAD.has(x) || isEntryWord(x, NEGATION))) continue;
    if (verb ? verbAsks(c, i) : nounAsks(c, i)) return w;
  }
  return null;
}
