/**
 * „X“ and „X-e + the list's head noun“ as one name ([P9h5, SYS10-1]): an adjective typology's member and its noun phrase.
 * Run 10 (Statistik I p26–p28: the lists „Möglichkeiten der Ausprägungen von Variablen“, „Zwei Möglichkeiten der
 * Beobachtbarkeit von Variablen“, „Unabhängige und abhängige Variable“) keyed its members by their adjectives („kategorial“,
 * „manifest“, „unabhängig“) while the slide („à Unabhängige Variable (UV)“) and the Reader's sub-units („Kategoriale Variable“,
 * „Manifeste Variable“, „Abhängige Variable“) named them as noun phrases: the right „Unabhängige Variable | Abhängige Variable“
 * graded 0/2 (R11, R16: „answer: not the list“), R5 died a homonym of the unit „Kategoriale Variable“'s own fact „kategorial“,
 * R7/R8 retired for „fits: also Manifeste/Latente Variable“, and the AV member's T2 twin took a studied slot of its own. Any
 * adjective typology has the shape („diskret/kontinuierlich“ before „Variable“, „akut/chronisch“, „primär/sekundär“).
 * Readers: `team-item-keys.ts › unitTermOwners`, `› keyOwnersOnPage`, `team-item-page-forms.ts › pageAliases`, `team-item-acceptance.ts ›
 * judgeCandidates`, `concept-settle-members.ts › memberUnitsOf`, `› nestedTwinsOf`; [P9h5, SYS10-15] a list title's head for code's
 * names cue (`pluralTitle`, `titleNamesMember`; `team-item-drafts.ts › namesCueText`); [P9h5 review, FID-2] a twin form's head for
 * the matcher's cue echoes (`twinHeadOf`). Pure; raw strings in.
 */
import type { LexiconTerm } from "@/lib/concepts/concept-item-types";
import { STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { countOf } from "@/lib/concepts/concept-set-cue-words";
import { compactForm, hasPhrase, normalizeDe, stripLeading, tokensOf, withParts } from "@/lib/concepts/concept-normalize";
import { isLabel } from "@/lib/concepts/concept-term-forms";

/** German adjective endings before a noun („unabhängig“ → „unabhängige“, „-en“, „-er“, „-es“, „-em“); English adds none. */
const ADJECTIVE_ENDINGS: readonly string[] = ["e", "en", "er", "es", "em"];
/** A word this short is never read as an adjective or a head noun of its own. */
const WORD_MIN = 3;
/** The shorter of two head nouns keeps this many letters when they differ only by number (as `concept-match-shapes.ts › numberPair`). */
const NUMBER_MIN = 5;
/** Leading articles before a raw name (its case is read from the word after them). */
const LEAD_ARTICLES = /^(?:(?:der|die|das|den|dem|des|ein|eine|einen|einem|einer|eines|the|a|an)\s+)+/i;

/** A name's words: normalised, parentheticals and leading articles out, hyphens kept inside a word. */
const wordsOf = (raw: string): string[] => tokensOf(stripLeading(normalizeDe((raw ?? "").replace(/\([^)]*\)/g, " "))));
const bare = (w: string) => w.replace(/-/g, "");

/** Is `a` the adjective `x` before a noun: `x` itself or `x` with a German ending („kontinuierlich“ → „kontinuierliche“, „träge“ →
 *  „träger“)? Normalised words of letters (and hyphens: „inter-individuell“). */
export function adjectiveForm(x: string, a: string): boolean {
  const [s, t] = [bare(x), bare(a)];
  if (s.length < WORD_MIN || !/^[a-z]+$/.test(s) || !/^[a-z]+$/.test(t) || !t.startsWith(s)) return false;
  const tail = t.slice(s.length);
  return !tail || ADJECTIVE_ENDINGS.includes(tail) || (s.endsWith("e") && ADJECTIVE_ENDINGS.includes(`e${tail}`));
}

/** The words a list's names offer as its head noun: their content words of ≥ 3 letters (the set's printed name, its unit's name). */
export function headWordsOf(...names: readonly (string | null | undefined)[]): Set<string> {
  return new Set(names.flatMap((n) => wordsOf(n ?? "")).filter((w) => w.length >= WORD_MIN && /^[a-z-]+$/.test(w) && !STOPWORDS.has(w)));
}

/** A head noun among `heads`, in either number („Variable“ under „Variablen“, "variable" under "variables"). */
const amongHeads = (h: string, heads: ReadonlySet<string>): boolean => heads.has(h) || [...heads].some((x) => {
  const [s, l] = x.length <= h.length ? [x, h] : [h, x];
  return s.length >= NUMBER_MIN && l.startsWith(s) && ["e", "en", "n", "s", "es"].includes(l.slice(s.length));
});

/**
 * Are two names one by „X“ ≈ „X-e H“? One is a single word written lower-case — an adjective by German orthography („unabhängig“,
 * „kategorial“; a German noun label starts upper-case, so „Rhesus“ never pairs with „Rhesus negativ“, nor „Hodgkin“ with „Hodgkin
 * Lymphome“) —, the other two words: that adjective, with or without an ending (`adjectiveForm`), and a head noun H of ≥ 3 letters.
 * `heads`: the head nouns of the list the names stand in (`headWordsOf`: its set's and its unit's names), H among them in either
 * number; null where the two-word name fixes H itself (a unit's own name, `team-item-keys.ts › unitTermOwners`) — then only with a
 * German ending, so a bare „X“ never pairs with any „X H“.
 */
export function headTwin(a: string, b: string, heads: ReadonlySet<string> | null): boolean {
  const [wa, wb] = [wordsOf(a), wordsOf(b)];
  const pick = wa.length === 1 && wb.length === 2 ? { one: wa[0], two: wb, raw: a } : wb.length === 1 && wa.length === 2 ? { one: wb[0], two: wa, raw: b } : null;
  if (!pick) return false;
  const [adj, head] = pick.two;
  const lower = /^\p{Ll}/u.test(pick.raw.trim().replace(LEAD_ARTICLES, "").replace(/^[^\p{L}]+/u, ""));
  if (!lower || !adjectiveForm(pick.one, adj) || head.length < WORD_MIN || !/^[a-z]+$/.test(head) || STOPWORDS.has(head)) return false;
  return heads === null ? bare(adj) !== bare(pick.one) : amongHeads(head, heads);
}

/**
 * [P9h5 review, FID-2] The head noun H (normalised) of a key form that is the „X-e H“ twin of the key's adjective label („Variable“ of
 * „Dichotome Variable“ for „dichotom“: `headTwin` without a list, so with its ending), else null — never for the label's own noun
 * phrase („Abhängige Variable“ keyed with its twin „abhängig“ keeps its „Variable“). Such a form came from the page or the lexicon
 * (`twinNamesOf`, `team-item-set-draft.ts › inheritedForms`): its head is the list's, no word the key asks, so his cue may still echo it
 * (`concept-match-natural.ts › keyWordsOf`). Run 10's drafted keys graded „binäre Variable“, „Variable dichotom“, „Variable diskret“
 * and „Variable manifest“ pending (correct on P9h4's keys): the twin made the cue's „Variable“ a key word.
 */
export function twinHeadOf(label: string, form: string): string | null {
  const w = wordsOf(form);
  return w.length === 2 && wordsOf(label).length === 1 && headTwin(label, form, null) ? w[1] : null;
}

/** The noun phrases „X-e H“ a raw page prints for the adjective `label` (H among `heads`), as printed, each with the acronym it
 *  prints in brackets right after it („à Unabhängige Variable (UV)“ → „Unabhängige Variable“, „UV“). */
function printedTwins(label: string, heads: ReadonlySet<string>, page: string): string[] {
  const x = label.trim().normalize("NFC");
  if (!/^\p{Ll}[\p{L}-]*$/u.test(x)) return [];
  const re = new RegExp(`(?<![\\p{L}-])(${x}(?:${ADJECTIVE_ENDINGS.join("|")})?)\\s+(\\p{L}[\\p{L}-]*)(?:\\s*\\(\\s*(\\p{Lu}[\\p{Lu}\\d]{1,5})\\s*\\))?`, "giu");
  const out: string[] = [];
  for (const m of page.normalize("NFC").matchAll(re)) {
    const name = `${m[1]} ${m[2]}`;
    if (headTwin(x, name, heads)) out.push(name, ...(m[3] ? [m[3]] : []));
  }
  return out;
}

/**
 * [P9h5, SYS10-1] A key's names by „X“ ≈ „X-e H“ (`headTwin`; `heads` its list's): the lexicon's twin terms, printed or not (the
 * Reader's unit „Kategoriale Variable“ for the member „kategorial“), with those of their forms the key's pages print („AV“ of the
 * fact „Abhängige Variable“); and the twin phrases the key's raw `pages` print with the acronym in brackets after one („à
 * Unabhängige Variable (UV)“, which no term owns). `owners`: the twin terms' owners — the key's own from then on, never a rival.
 */
export function twinNamesOf(label: string, heads: ReadonlySet<string>, terms: readonly LexiconTerm[], pages: readonly string[]): { forms: string[]; owners: string[] } {
  const norm = pages.map((p) => normalizeDe(p));
  const printed = (f: string) => norm.some((p) => hasPhrase(p, normalizeDe(f)));
  const twins = terms.filter((t) => t.ownerKind !== "seed" && headTwin(t.label, label, heads));
  const all = [...twins.map((t) => t.label), ...twins.flatMap((t) => t.forms.filter(printed)), ...pages.flatMap((p) => printedTwins(label, heads, p))];
  const seen = new Set<string>([compactForm(stripLeading(normalizeDe(label)))]);
  const forms = all.filter((f) => { const k = compactForm(stripLeading(normalizeDe(f))); return !!k && !seen.has(k) && !!seen.add(k); });
  return { forms, owners: [...new Set(twins.map((t) => t.ownerId))] };
}

/** Singular articles before a German list title („Der Forschungsprozess“). */
const SINGULAR_LEAD = /^(?:der|das|dem|des|ein|eine|einer|eines|einem|einen)\s/i;
/** Words that end a title's head phrase: prepositions and genitive articles („Arten von Allergien“, „Möglichkeiten der …“). */
const HEAD_END = /^(?:von|vom|der|des|den|im|in|nach|für|bei|zur|zum|mit|of|for|by|on|with)$/i;
/**
 * [P9h5, X11] German head endings only a plural carries, normalised — a closed list: derivational and loan plurals („-ungen“ of
 * „-ung“, „-heiten“, „-keiten“, „-schaften“, „-ionen“, „-täten“, „-nisse“, „-osen“, „-ien“, „-ismen“, „-iken“, „-uren“, „-toren“,
 * „-anten“, „-enten“, „-anden“, „-ome“ of „-om“, „-zyten“ of „-zyt“, „-eaus“: „Skalenniveaus“; „-s“ after m, t, g, d, f, w, y:
 * „Items“, „Tests“, „Ratings“, „Interviews“ — never „-rs“, „-ns“, „-ss“, „-us“: „Kurs“, „Konsens“, „Prozess“, „Status“) and the
 * plurals of common list heads whose singular has no „-e“ or „-en“ („-werte“, „-merkmale“, „-schritte“, „-elemente“, „-modelle“,
 * „-ziele“, „-typen“, „-phasen“, „-methoden“, „-variablen“, „-skalen“, …). „-e“ and „-en“ alone tell nothing: „Hypothese“,
 * „Methode“, „Phase“, „Verhalten“; nor „-arten“ („Kindergarten“).
 */
const PLURAL_HEAD = new RegExp(`(?:${[
  "ungen", "heiten", "keiten", "schaften", "ionen", "taeten", "nisse", "osen", "ien", "ismen", "iken", "uren", "toren", "anten", "enten", "anden",
  "ome", "zyten", "eaus", "[mtgdfwy]s", "werte", "merkmale", "schritte", "elemente", "modelle", "begriffe", "bereiche", "ziele", "aspekte", "effekte",
  "systeme", "probleme", "typen", "formen", "phasen", "stufen", "ebenen", "methoden", "gruppen", "klassen", "skalen", "variablen", "ursachen",
].join("|")})$`);
/** German adjective endings before a noun, normalised („vegetative“, „psychischen“). */
const ADJECTIVE_END = /(?:e|en|er|es|em)$/;
/** [P9h5, X11] Finite verbs a German title may hold, normalised (a title holding one is a sentence; several are also `STOPWORDS`). */
const FINITE: ReadonlySet<string> = new Set([
  "ist", "sind", "war", "waren", "wird", "werden", "wurde", "wurden", "hat", "haben", "hatte", "hatten", "kann", "koennen", "muss", "muessen",
  "soll", "sollen", "gibt", "gilt", "gelten", "zaehlt", "zaehlen", "gehoert", "gehoeren", "heisst", "heissen", "bedeutet", "bedeuten", "entsteht",
  "entstehen", "besteht", "bestehen", "fuehrt", "fuehren", "zeigt", "zeigen", "liegt", "liegen", "macht", "machen", "umfasst", "umfassen",
  "beschreibt", "beschreiben", "bildet", "bilden",
]);
/** The function words of a German title, normalised: `STOPWORDS` and the prepositions and conjunctions beyond them („nach“, „bei“). */
const TITLE_FUNCTION: ReadonlySet<string> = new Set([...STOPWORDS, "nach", "bei", "beim", "ueber", "unter", "vor", "durch", "gegen", "ohne", "zwischen",
  "seit", "bis", "ab", "laut", "gemaess", "wegen", "waehrend", "innerhalb", "ausserhalb", "bezueglich", "sondern", "aber", "versus", "sowohl", "weder",
  "noch", "je", "pro", "per", "via"]);
/** A German title of more content words than this is a sentence or a description, no list's name. */
const SENTENCE_WORDS = 6;
/** A word written lower-case — by its last hyphen part („AIDS-definierende“ is, „z-Werte“ is not): an adjective, a verb, an adverb. */
const lowerWord = (w: string) => /^\p{Ll}/u.test(w.split("-").at(-1) ?? "");
const upperWord = (w: string) => /^\p{Lu}/u.test(w.split("-").at(-1) ?? "");
/** A word no function word or count („zwei“). */
const contentWord = (w: string) => { const n = normalizeDe(w); return /\p{L}/u.test(n) && !TITLE_FUNCTION.has(n) && countOf(n) === null; };
/** Does the lower-case word at `i` stand before a noun as its adjective: an adjective ending and a capitalised word next, or another
 *  such adjective („häufigsten psychischen Erkrankungen“)? */
const attributive = (words: readonly string[], i: number): boolean => {
  const next = words[i + 1];
  if (!ADJECTIVE_END.test(normalizeDe(words[i])) || !next) return false;
  return upperWord(next) || (lowerWord(next) && contentWord(next) && attributive(words, i + 1));
};
/** [P9h5, X11] Is a German title a sentence: a question, more than `SENTENCE_WORDS` content words, a finite verb after its first word
 *  (`FINITE`), or a lower-case content word that is no noun's adjective (a verb, an adverb, a predicate)? */
const sentenceTitle = (t: string, words: readonly string[]): boolean => /[?!]\s*$/.test(t) || words.filter(contentWord).length > SENTENCE_WORDS
  || words.some((w, i) => (i > 0 && FINITE.has(normalizeDe(w))) || (lowerWord(w) && contentWord(w) && !attributive(words, i)));

/**
 * [P9h5, SYS10-15] Is a list title a plural noun phrase („Arten von Allergien“, „Skalenniveaus“, "levels of measurement"), so code's
 * names cue may say „Nenne die {n} {Titel}“? Read on its head phrase — the words before a preposition or genitive article —, its
 * last word the head; English by a plural „s“ on the head; a counted title (`counted`: the caller cut its count) is plural. [P9h5, X11]
 * German is plain only for a counted title or a head with an unambiguous plural ending (`PLURAL_HEAD`), never after a singular
 * article, for a title with a colon or a dash, an adjective before its head (lower-case, or the capitalised first word with an
 * adjective ending: „vegetative Grundstörungen“, „Psychische Erkrankungen“ — „Nenne die zwei vegetative …“ is no German) or a sentence
 * (`sentenceTitle`): run 11's set titles broke 7 of 9 names cues („Nenne die vier Psychosomatik …“, „… die zwei vegetative
 * Grundstörungen …“, „… die Zu den häufigsten psychischen Erkrankungen zählen in Deutschland …“), run 10's „Der Forschungsprozess“ gave
 * „Nenne die Der Forschungsprozess …“. A parenthetical is out of the reading („Somatisierungsstörungen (F45)“), and a leading count
 * counts as `counted`. Pure.
 */
export function pluralTitle(title: string, language: "german" | "english", counted = false): boolean {
  const t = title.trim(), de = language === "german";
  if (de && (SINGULAR_LEAD.test(t) || /:|\s[-–—]\s/.test(t))) return false;
  const words = (de ? t.replace(/\([^)]*\)/g, " ") : t).replace(/^(?:die|the)\s+/i, "").split(/\s+/).map((w) => w.replace(/[^\p{L}\d-]+/gu, "")).filter(Boolean);
  const count = de && words.length > 1 && countOf(normalizeDe(words[0])) !== null, own = count ? words.slice(1) : words;
  const end = own.findIndex((w, i) => i > 0 && HEAD_END.test(w));
  const phrase = end < 0 ? own : own.slice(0, end), head = phrase.at(-1) ?? "";
  if (!de) return counted || /[^siu]s$/i.test(head);
  const modified = phrase.slice(0, -1).some((w, i) => contentWord(w) && (lowerWord(w) || (i === 0 && normalizeDe(w).length >= 4 && ADJECTIVE_END.test(normalizeDe(w)))));
  return !modified && !sentenceTitle(t, own) && (counted || count || PLURAL_HEAD.test(normalizeDe(head)));
}

/** [P9h5, SYS10-15] Does a list title name one of its members — every word of ≥ 3 letters of `label` in it, an adjective's ending
 *  aside? Run 10's unit-name fallback „Unabhängige und abhängige Variable“ names „unabhängig“ and „abhängig“: a names cue would leak.
 *  [P9h5 review, FID-8] A shorter word that tells the member apart — its label or number (`concept-term-forms.ts › isLabel`: „A“, „0“ of
 *  „Blutgruppe A | … | 0“, „I“ of „Typ I“) — stands in the title too: run 9's „4 Blutgruppen“, the AB0 Kern's core by call 4, named no
 *  member, yet its names cue was suppressed. */
export function titleNamesMember(title: string, label: string): boolean {
  const t = withParts(wordsOf(title)), all = withParts(wordsOf(label)), l = all.filter((w) => w.length >= WORD_MIN);
  return l.length > 0 && l.every((w) => t.some((x) => adjectiveForm(w, x))) && all.filter((w) => w.length < WORD_MIN && isLabel(w)).every((w) => t.includes(w));
}
