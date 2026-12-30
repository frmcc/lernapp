/**
 * The words and text shapes the item checks read (P9b, split from `concept-item-terms.ts` and
 * `concept-item-checks.ts` along the size cap): function words and generic heads that never leak,
 * an element's content words, a QUALIFIER sorted into scope, condition, example and content
 * (`qualifierParts`: a forward card asks for one thing — the Hämatologie run's „wohin treten sie
 * über?“ demanded a timing it never asked for), whether a cue names a condition or a count, a
 * negation's scope (`negatedWords`) and what a cue asserts, one term in two inflections and a
 * hypernym of a key (`sameTermStem`, `hypernymOf`), a pasted SUBJECT and two joined questions. P9d:
 * whether a SUBJECT names something (`subjectNamesSomething`, from `concept-item-terms.ts`), a
 * label's brackets balanced (`balancedParens`), a member's name cut at a colon before its noun
 * (`cutNounName`), a time word (`hasTimeWord`); what a Kern's core cue names moved to
 * `concept-item-cues.ts` along the size cap.
 *
 * The issues built on them: `concept-item-checks.ts` (checks 1, 8, 13, rule 11) and
 * `concept-item-terms.ts` (element sense, `core_count`). Pure; raw strings in unless a doc says
 * normalised. No import from the item check files (they import this one).
 */
// SECTIONS (grep "^// §"):
//   §1 words · §2 elements and qualifiers · §3 terms, negations, questions
import { NEGATION, OPTIONAL_HEADS, STOPWORDS } from "@/lib/concepts/concept-lexicon";
import {
  contentTokens, dropNotOnly, findEntries, isNumberToken, normalizeDe, stemMatch, stripEntries, stripLeading, tokensOf,
} from "@/lib/concepts/concept-normalize";
import { coverOf, coverTokens, covered } from "@/lib/concepts/concept-cover";
import { balanceBrackets } from "@/lib/concepts/concept-fact-text";

/** A slot's text; "-" is the authors' "nothing here" (`concept-item-checks.ts › slotText`). */
const slot = (s: string | null | undefined): string => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t === "-" ? "" : t; };

// §1 words

/** Function words `STOPWORDS` keeps for slot coverage (the meaningful prepositions, conjunctions,
 *  negations, pronouns, modals): no content word of an element (`elementWords`) and never
 *  a leak (P9b Must 10: „gegen“ in a cue gave no key away). Normalised. */
export const FUNCTION_WORDS: ReadonlySet<string> = new Set([
  "bei", "beim", "unter", "ueber", "durch", "gegen", "ohne", "vor", "nach", "zwischen", "seit", "bis", "waehrend", "wegen", "trotz", "sondern",
  "innerhalb", "ausserhalb", "aufgrund", "gegenueber", "anhand", "infolge", "statt", "anstatt", "ab", "binnen", "je",
  "aber", "jedoch", "denn", "doch", "wenn", "falls", "weil", "da", "ob", "obwohl", "nicht", "nichts", "kein", "keine", "keinen", "keiner", "noch",
  "schon", "sehr", "nur", "hier", "dort", "dann", "nun", "wir", "uns", "ich", "du", "ihm", "ihn", "ihnen", "muss", "soll", "sollen",
  "within", "into", "onto", "for", "about", "over", "under", "between", "after", "before", "since", "until", "during", "against", "without", "if",
  "when", "whether", "because", "while", "but", "however", "not", "no", "nor", "very", "only", "there", "their", "they", "them", "we", "us", "our",
  "you", "your", "he", "she", "him", "his", "her", "do", "does", "did", "can", "will", "would", "should", "must", "such", "then", "thus", "dont",
  "through", "upon", "via", "per", "among", "across", "towards", "toward", "despite",
]);
/** Generic head nouns of a multi-word accept form („Reaktion“ of „Reaktion vom verzögerten Typ“,
 *  „Typ“, „Phase“, „Störung“): inside a cue word („Überempfindlichkeitsreaktion“) they name no
 *  key (P9b Must 10); the whole form still leaks as a phrase. Normalised. */
export const GENERIC_HEADS: ReadonlySet<string> = new Set([
  ...OPTIONAL_HEADS, "phasen", "stadien", "stufen", "effekte", "theorien", "modelle", "prinzipien", "stoerungen", "tests", "hypothesen", "paradigmen",
  "stages", "effects", "errors", "theories", "models", "principles", "disorders", "procedures", "hypotheses", "paradigms",
  "reaktion", "reaktionen", "reaction", "reactions", "typ", "typen", "type", "types", "form", "formen", "forms", "art", "arten", "klasse", "klassen",
  "class", "classes",
]);

// §2 elements and qualifiers

/** An element needs this many content words of its own (P8b 3). */
export const ELEMENT_MIN_WORDS = 2;

/** Words an element's meaning never rests on (P8b 3): hedges, frequency, vague quantity, the time
 *  of speaking, additive and focus particles, modality, example markers. Normalised; entry syntax
 *  (`findEntries`); whole words, so „Häufigkeit“ and „Möglichkeit“ stay content. */
const ELEMENT_FILLERS: readonly string[] = [
  "within reason", "to some extent", "in general", "more or less", "at times", "as well", "for example", "for instance", "such as",
  "mehr oder weniger", "im rahmen des vernuenftigen", "in gewissem masse", "im allgemeinen", "in der regel", "vor allem", "zum beispiel", "wie etwa",
  "also", "too", "even", "just", "rather", "quite", "somewhat", "most", "mostly", "mainly", "largely", "many", "some", "often", "usually", "frequently",
  "commonly", "generally", "typically", "sometimes", "rarely", "always", "never", "partly|partially", "approximately", "today", "nowadays", "currently",
  "may", "might", "could", "possibly", "presumably", "probably", "likely", "perhaps", "instead", "than",
  "auch", "ebenfalls", "sogar", "eben", "halt", "ziemlich", "etwas", "eher", "meist|meistens", "oft", "haeufig", "selten", "manchmal", "immer", "stets",
  "nie|niemals", "teilweise|teils", "ueberwiegend", "vorwiegend", "tendenziell", "insbesondere", "zumindest", "etwa", "ca", "ungefaehr", "einige",
  "manche", "viele", "gewissermassen", "allgemein", "typischerweise", "mitunter", "bisweilen", "zuweilen", "zeitweise", "heute", "heutzutage",
  "derzeit", "aktuell", "kann|koennen", "moeglicherweise", "vermutlich", "wahrscheinlich", "vielleicht", "beispielsweise", "bspw", "statt|anstatt",
];
/** An example marker („z. B.“, „bspw.“, "e.g.", „u. a.“, „etc.“ …); `EXAMPLE_START` opens a text with one. */
const EXAMPLE_MARKER = "(?:e\\.?\\s?g\\b|z\\.?\\s?b\\b|zb\\b|zum beispiel\\b|beispielsweise\\b|bspw\\b|for example\\b|for instance\\b|such as\\b|wie etwa\\b|wie z\\.?\\s?b\\b"
  + "|u\\.\\s?a\\.|unter anderem\\b|among others\\b|etc\\b|usw\\b|und so weiter\\b)";
/** An example: the text opens with „z. B.“, "e.g.", „zum Beispiel“, "for example", "such as" … */
const EXAMPLE_START = new RegExp(`^[\\s([-]*${EXAMPLE_MARKER}`);
/** An example marker anywhere, on a word edge („mechanische Schädigung durch bspw. …“, P9b Must 9). */
const EXAMPLE_ANY = new RegExp(`(?:^|[\\s([/,;:-])${EXAMPLE_MARKER}`);
/** A scope: the part says from which view, under which theory or in which setting the fact holds
 *  („aus bayesianischer Sicht“, „laut Cohen“, "in a clinical setting", "according to …"; review IQ-3),
 *  or against what it is set off („Unterschied zu …“, „im Gegensatz zu …“, "unlike …": P9b, the
 *  frame a card may name). Normalised; a condition („nur bei großen Stichproben“) is none. */
const SCOPE_START = new RegExp(`^[\\s([-]*(?:${[
  "(?:from|in) (?:an? |the )?(?:[a-z0-9-]+ ){0,3}(?:view|perspective|standpoint|viewpoint|point of view)\\b",
  "(?:in|within|under) (?:an? |the )?(?:[a-z0-9-]+ ){0,3}(?:settings?|contexts?|environments?|frameworks?|approach|theory|paradigm|tradition|model)\\b",
  "according to\\b", "in (?:the )?(?:view|eyes) of\\b",
  "aus (?:der |einer )?(?:[a-z0-9-]+ ){0,3}(?:sicht|perspektive|warte)\\b", "(?:laut|gemaess|zufolge)\\b", "nach (?:ansicht|auffassung|lesart)\\b",
  "(?:im|in (?:einem|einer|der|dem)) (?:[a-z0-9-]+ ){0,3}(?:kontext|umfeld|rahmen|setting|ansatz|paradigma|sinne|verstaendnis)\\b",
  "innerhalb (?:der|des|einer|eines) (?:[a-z0-9-]+ ){0,3}(?:theorie|ansatzes|paradigmas|rahmens|modells)\\b",
  "(?:im )?(?:unterschied|gegensatz) (?:zu|zum|zur)\\b", "anders als\\b", "verglichen mit\\b", "(?:unlike|in contrast to|as opposed to|compared (?:with|to))\\b",
  "(?:difference|contrast) (?:to|from|with)\\b",
].join("|")})`);
/** A condition or a time (P9b Must 9): the part opens — after a focus word („nur“, „vor allem“,
 *  "only") — with a condition, place or time word („bei“, „während“, „nach“, „für“, „wenn“, „in“,
 *  "during", "for"; a scope is read before it), or it names a span of time without a number
 *  („einige Monate nach der Geburt“, „für kurze Zeit“; a measured span such as „120 Tage“ is
 *  content). Normalised. */
const CONDITION_START = new RegExp(`^[\\s([-]*(?:(?:nur|vor allem|v\\. ?a\\.|insbesondere|besonders|meist|meistens|eher|auch|erst|schon|gerade|only|especially|mainly|mostly|even|also|just|particularly) )*(?:${[
  "bei", "beim", "waehrend", "nach", "vor", "seit", "bis", "ab", "binnen", "innerhalb", "unter", "fuer", "wenn", "falls", "sofern", "solange", "sobald", "je nach", "in", "im",
  "when", "whenever", "if", "unless", "during", "after", "before", "since", "until", "till", "once", "while", "within", "under", "upon", "for", "at",
].join("|")})\\b`);
const TIME_WORD = /(?<![a-z0-9])(?:zeit|zeitraum|sekunde\w*|minute\w*|stunde\w*|tag|tage|tagen|woche\w*|monat\w*|jahr\w*|jahrzehnt\w*|lebensjahr\w*|lj|time|period|seconds?|minutes?|hours?|days?|weeks?|months?|years?|decades?)(?![a-z0-9])/;

/** Does the text name a time or a span („einige Monate nach der Geburt“, „120 Tage“), digits allowed? */
export const hasTimeWord = (text: string): boolean => TIME_WORD.test(normalizeDe(slot(text)));

/** Is the text an example or does it hold one („e.g., Aristotle“, „z. B. der Median“, „…
 *  Schädigung durch bspw. Herzklappe, …“; P9b Must 9: a marker anywhere)? */
export const isExampleText = (text: string): boolean => EXAMPLE_ANY.test(normalizeDe(text));
/** Does the text open with an example marker (an element that IS an example, never a fact line
 *  that mentions one)? */
export const opensWithExample = (text: string): boolean => EXAMPLE_START.test(normalizeDe(text));
/** Is the text a scope („From a Bayesian view“, „laut Cohen“, "in a corporate setting", „Unterschied zu …“)? */
export const isScopeText = (text: string): boolean => SCOPE_START.test(normalizeDe(text));
/** Is the text a condition or a time („bei der nächsten Schwangerschaft“, „für kurze Zeit“, „nur
 *  bei großen Stichproben“, "during the first year")? */
export const isConditionText = (text: string): boolean => { const n = normalizeDe(text); return CONDITION_START.test(n) || (TIME_WORD.test(n) && !/\d/.test(n)); };

/** The content words of an element's text: no stop, function or filler words (`ELEMENT_FILLERS`,
 *  `FUNCTION_WORDS`), no single letters („z. B.“); numbers count. */
export function elementWords(text: string): string[] {
  return tokensOf(stripEntries(normalizeDe(text), ELEMENT_FILLERS))
    .filter((t) => isNumberToken(t) || (/[a-z]/.test(t) && t.replace(/[^a-z]/g, "").length >= 2 && !STOPWORDS.has(t) && !FUNCTION_WORDS.has(t)));
}

/** A qualifier split for elements: `inline` stays in the fact's line; `content` is an element of its
 *  own, core only when the cue names a count (`namesCount`); `condition` one the cue names or a
 *  non-core element; `example` a non-core one; `scope` the inline parts a forward card names (review
 *  IQ-3); `named` every part a forward card may name (scopes and conditions). */
export interface QualifierParts { inline: string; content: string | null; condition: string | null; example: string | null; scope: string | null; named: string[] }
/**
 * A fact's QUALIFIER as a forward cue's elements take it (P8b 3, P9b Must 9), per „;“ part: a scope
 * („From a Bayesian view“, „laut Cohen“, „Unterschied zu …“) stays `inline` and is `scope` too — the
 * card names it (quick author rule 3); an example marker anywhere makes the part an `example` (with
 * ≥ `ELEMENT_MIN_WORDS` content words, else it is dropped); a part without a content word („also“,
 * „Always; within reason“, „at times“) stays `inline` in the fact's own line (`renderFact` with it
 * as the qualifier); a condition or time („bei der nächsten Schwangerschaft“, „für kurze Zeit“)
 * with as many is a `condition`, a shorter one („bei Kindern“) stays `inline`, and the card may
 * name either; any other part with as many is `content`, a shorter one stays `inline`.
 */
export function qualifierParts(qualifier: string | null | undefined): QualifierParts {
  const inline: string[] = [], content: string[] = [], condition: string[] = [], example: string[] = [], scope: string[] = [], named: string[] = [];
  for (const part of slot(qualifier).split(/\s*;\s*/).filter(Boolean)) {
    const words = elementWords(part).length, meaningful = words >= ELEMENT_MIN_WORDS;
    if (isScopeText(part)) { inline.push(part); scope.push(part); named.push(part); }
    else if (isExampleText(part)) { if (meaningful) example.push(part); }
    else if (!words) inline.push(part);
    else if (isConditionText(part)) { (meaningful ? condition : inline).push(part); named.push(part); }
    else (meaningful ? content : inline).push(part);
  }
  const joined = (xs: string[]) => (xs.length ? xs.join("; ") : null);
  return { inline: inline.join("; "), content: joined(content), condition: joined(condition), example: joined(example), scope: joined(scope), named };
}

/** A condition word counts as named only when a cue word also carries its stem this far (never
 *  „Messwerte“ for „Messung“, which `stemMatch` alone would take). */
const NAMED_STEM = 5;
/** Does the cue name a condition (P9b Must 9: „Bei der nächsten Schwangerschaft: …“)? It covers at
 *  least half of the condition's content words, inflected or inside a compound („bei einer
 *  Folgeschwangerschaft“ names „bei der nächsten Schwangerschaft“). */
export function namesCondition(cue: string, condition: string): boolean {
  const words = elementWords(condition);
  const c = coverOf(normalizeDe(cue));
  const named = (w: string) => covered(w, c) && c.list.some((a) => a.includes(w.slice(0, Math.max(NAMED_STEM, w.length - 3))));
  return words.length > 0 && words.filter(named).length * 2 >= words.length;
}

/** Spelled-out counts a cue names („zwei bis drei Sätze“, „die beiden …“, "three"); `namesCount`. Normalised. */
const COUNT_NAMES: ReadonlySet<string> = new Set([
  "beide", "beiden", "zwei", "drei", "vier", "fuenf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwoelf",
  "both", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
]);
/** Does the cue name how many things it asks — a spelled-out count ≥ 2 or a digit 2–12 before a
 *  word („zwei Sätze“, „die drei Stadien“, „2 Folgen“; never „Typ 2“ at a cue's end)? */
export function namesCount(text: string): boolean {
  const toks = tokensOf(normalizeDe(text));
  return toks.some((t, i) => COUNT_NAMES.has(t) || (/^(?:[2-9]|1[0-2])$/.test(t) && /^[a-z]/.test(toks[i + 1] ?? "") && !STOPWORDS.has(toks[i + 1] ?? "")));
}

// §3 terms, negations, questions

/** A term's words for comparing names: normalised, leading article off, no stop or function
 *  words, hyphen compounds split into their parts („B-Lymphozyten“ → b, lymphozyten). */
const nameParts = (raw: string): string[] => contentTokens(stripLeading(normalizeDe(slot(raw)))).filter((t) => !FUNCTION_WORDS.has(t)).flatMap((t) => t.split("-")).filter(Boolean);

/** Words that never open a name (moved from `concept-item-terms.ts` in P9d; the core asks read it too): pronouns and question words („It“, „Sie“, "What counts"). Normalised. */
const NOT_NAME_START: ReadonlySet<string> = new Set([
  "it", "its", "they", "them", "their", "he", "she", "this", "that", "these", "those", "we", "you", "one", "what", "which", "who", "how", "why", "there", "here",
  "es", "sie", "er", "ihr", "wir", "man", "dies", "diese", "dieser", "dieses", "das", "was", "wer", "wie", "welche", "welcher", "welches", "warum",
]);

/** Does a SUBJECT name something: no pronoun or question word first, a content word of its own. */
export function subjectNamesSomething(subject: string): boolean {
  const toks = tokensOf(normalizeDe(slot(subject)));
  return toks.length > 0 && !NOT_NAME_START.has(toks[0]) && toks.some((t) => /[a-z]/.test(t) && !STOPWORDS.has(t) && !NOT_NAME_START.has(t));
}

/** A label's brackets balanced (P9d Could 3: „Mangel an Eisen ( häufigste Ursache“ → „Mangel an Eisen
 *  (häufigste Ursache)“): the fact text's rule (`concept-fact-text.ts › balanceBrackets`), an opener
 *  with nothing after it dropped first („Median (“ → „Median“). */
export const balancedParens = (text: string): string => balanceBrackets(slot(text).replace(/[\s([]+$/, ""));

/** RELATIONs that only mark where the slide put a colon or a dash between SUBJECT and VALUE. */
const CUT_RELATIONS: ReadonlySet<string> = new Set(["", ":", "-", "–", "—", "="]);

/** A list member's name the slide cut before its noun (P9d, live-run Should 5: „persistierende
 *  generalisiert: Lymphadenopathie“ retired the stage list twice, the solver's „persistierende
 *  generalisierte Lymphadenopathie“ matching no label): a SUBJECT of lower-case words only (no
 *  German noun), a colon or dash RELATION (known), a VALUE that is one capitalised word (a bracket
 *  after it aside) — SUBJECT and that noun together; else null („nominal: Kategorien ohne Ordnung“
 *  stays „nominal“). `concept-item-terms.ts › memberLabelOf` reads it. */
export function cutNounName(subject: string, value: string, relation: string | undefined): string | null {
  if (relation === undefined || !CUT_RELATIONS.has(slot(relation))) return null;
  const words = slot(subject).split(" ").filter(Boolean);
  const noun = balancedParens(value).replace(/\s*\(.*$/, "").trim();
  return words.length && words.every((w) => /^\p{Ll}/u.test(w)) && /^\p{Lu}[\p{L}-]*$/u.test(noun) ? `${slot(subject)} ${noun}` : null;
}

/** One term in two inflections (P9b Must 10: „Leukämie“ / „Leukämien“, a unit's name and its
 *  fact's key): the same words, each equal or inflected (`stemMatch`), and not the same spelling. */
export function sameTermStem(a: string, b: string): boolean {
  const x = nameParts(a), y = nameParts(b);
  return x.length > 0 && x.length === y.length && x.join(" ") !== y.join(" ") && x.every((t, i) => t === y[i] || stemMatch(t, y[i]));
}

/** A head this long also counts closed into a compound („Korrelation“ of „Scheinkorrelation“). */
const HYPERNYM_HEAD_MIN = 5;
/** Case and plural endings a closed compound's head may carry on either side. */
const HEAD_ENDINGS = ["s", "es", "e", "en", "n"];
/** Is `term` a hypernym of `key` (P9b Must 10: „Lymphozyten“ ⊃ „B-Lymphozyten“, „Allergie“ ⊃
 *  „Typ-IV-Allergie“, „Korrelation“ ⊃ „Scheinkorrelation“): the key's trailing words — a hyphen
 *  compound's last parts, or the head closed into its last word —, the key longer; a trailing
 *  word inflected counts. */
export function hypernymOf(term: string, key: string): boolean {
  const h = nameParts(term), k = nameParts(key);
  if (!h.length || !k.length) return false;
  const same = (a: string, b: string) => a === b || stemMatch(a, b);
  if (h.length < k.length && h.every((t, i) => same(t, k[k.length - h.length + i]))) return true;
  if (h.length !== 1 || h[0].length < HYPERNYM_HEAD_MIN) return false;
  const bare = (w: string) => [w, ...HEAD_ENDINGS.filter((e) => w.endsWith(e) && w.length - e.length >= HYPERNYM_HEAD_MIN).map((e) => w.slice(0, -e.length))];
  const last = k[k.length - 1];
  return bare(h[0]).some((head) => bare(last).some((l) => l.length >= head.length + 3 && l.endsWith(head)));
}

/** Where a negation's scope ends: a clause mark, or the „sondern“/"but" that names the alternative. */
const SCOPE_END = /[,;:()?!]| - |(?<![a-z0-9])(?:sondern|aber|jedoch|but|however|whereas|rather)(?![a-z0-9])/;
/** Question words: a question holding one asserts what it presupposes („Welches Maß ist anfällig
 *  …?“); one without asks („Ist der Median anfällig …?“, „Steigt oder sinkt …?“). Normalised. */
const WH_WORD = /(?<![a-z0-9])(?:was|wer|wen|wem|wessen|wie|wo|wohin|woher|wann|warum|weshalb|weswegen|wodurch|womit|wozu|woran|worauf|worin|wovon|wofuer|welch\w*|inwiefern|inwieweit|nenne\w*|beschreib\w*|erklaer\w*|what|who|whom|whose|how|where|when|why|which|name|describe|explain)(?![a-z0-9])/;

/** The content words a fact's negations scope over (P9b Must 10): per RELATION, VALUE and
 *  QUALIFIER part the words after each negation up to its clause's end — a negated RELATION („ist
 *  nicht“, „hat keinen Einfluss auf“) reaches into VALUE —, never a RELATION or SUBJECT word nor a
 *  function word. Empty when the fact negates nothing („nicht nur … sondern auch“ is none). */
export function negatedWords(f: { subject: string; relation: string; value: string; qualifier: string }): string[] {
  const relation = normalizeDe(slot(f.relation)), value = normalizeDe(slot(f.value));
  const parts = [{ text: relation, next: value }, { text: value, next: "" }, ...slot(f.qualifier).split(/\s*;\s*/).map((q) => ({ text: normalizeDe(q), next: "" }))];
  const own = new Set([...coverTokens(relation), ...coverTokens(normalizeDe(slot(f.subject)))]);
  const scope = parts.flatMap((p) => {
    const t = dropNotOnly(p.text);
    return findEntries(t, NEGATION).map((h) => {
      const rest = t.slice(h.at + h.text.length);
      const clause = rest.split(SCOPE_END)[0];
      return clause.length === rest.length && p.next ? `${clause} ${p.next.split(SCOPE_END)[0]}` : clause;
    });
  });
  return [...new Set(scope.flatMap((s) => coverTokens(s)))].filter((w) => !own.has(w) && !FUNCTION_WORDS.has(w));
}

/** What a cue asserts: every sentence but a question without a question word (a yes/no or an
 *  either/or question asks), normalised. */
export function assertedText(text: string): string {
  return normalizeDe(text.split(/(?<=[.?!])\s+/).filter((s) => !(s.trim().endsWith("?") && !WH_WORD.test(normalizeDe(s)))).join(" "));
}

/** A SUBJECT printed with its field's signs („rhesuspositiv: (Rh+, D)“, „Signifikant: (p < α)“). */
const FIELD_SIGNS = /[:=(→]|->/;
const squash = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
/** Does the cue paste this SUBJECT with its field's signs — a colon, „=“, parentheses, an arrow —
 *  instead of naming it in words (Could H18: „rhesuspositiv: (Rh+, D) – …“)? */
export function pastesSubject(cue: string, subject: string): boolean {
  const s = slot(subject);
  return FIELD_SIGNS.test(s) && squash(cue).includes(squash(s));
}

/** Question words („wie viele“ is one); two of them joined by „und“/„oder“ ask two things. Normalised. */
const QUESTION_WORD = "(?:wie viele|wie viel|wie lange|was|wer|wen|wem|wessen|wie|wo|wohin|woher|wann|warum|weshalb|wodurch|womit|wozu|welche[rsnm]?|how many|how much|how long|what|who|whom|how|where|when|why|which)";
const JOINED_QUESTIONS = new RegExp(`(?<![a-z0-9])${QUESTION_WORD}\\s+(?:und|oder|and|or)\\s+${QUESTION_WORD}(?![a-z0-9])`);
/** Two question words joined in one question („Wie viele und welche …?“), or null. */
export function joinedQuestions(cue: string): string | null {
  return JOINED_QUESTIONS.exec(normalizeDe(cue))?.[0] ?? null;
}
