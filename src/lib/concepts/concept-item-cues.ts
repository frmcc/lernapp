/**
 * What a quick cue may carry (P9d, split from `concept-item-checks.ts` along the size cap): check
 * 1's leaks — a key's forms in a reverse or closed cue (`answerLeaks`), a fact's VALUE and
 * QUALIFIER words in a forward, brief or core cue (`valueLeaks`), a member's name in a set cue —
 * without the words a cue must name, and the trivia a reverse cue never asks.
 *
 * P9d (the live Hämatologie re-run, Must 5 (b)): a set cue's own title — its list's name and its
 * unit's — never leaks a member (`answerLeaks` with a `frame`: „Nenne die sechs Beispiele für
 * Typ-I-Allergien.“, „Nenne die drei Granulozyten.“); a forward cue's SUBJECT and RELATION never
 * leak a VALUE word they carry („Blutbildung“ holds „Bildung“), nor does a condition or place the
 * cue names inside the VALUE (`valueFrames`: „an der Oberfläche“, „bei Antigenkontakt“), nor the
 * object of a verb RELATION the cue names with its verb (`relationObject`: „wie nutzen sie das
 * Blut?“), while the VALUE keeps an answer of its own. Should 10: a reverse cue that spells out its
 * acronym key leaks it (`acronymSpelled`), one that asks for a count of kinds is trivia
 * (`countKeyOf`, `asksCount`), and a raw key label is cleaned (`cleanKeyLabel`). What a Kern's core
 * cue names: `concept-item-core-cues.ts` (split off along the size cap in P9f).
 * [P9f, the fourth live run's Must 1] A clause VALUE's grammatical subject is the cue's to name (`valueSubjectOf`:
 * „Agglutinine werden … induziert“), and so is a fact's class — a one-noun QUALIFIER or a table cell's column —
 * named as the class the cue asks within („welche Antigene …“, `classNamed`). [P9h2, K3] A cue word opening a compound
 * with a VALUE word's stem leaks it (`opensCompound`: run 7's „Kombinationstherapie“ beside „immer Kombinationen“).
 *
 * Which drafts run them: `concept-item-drafts.ts › checkCueDraft`, `› checkClosedDraft`,
 * `concept-item-checks.ts › setCueIssues`, `team-item-drafts.ts › factDraft` and `› unitDraft`,
 * `team-item-keys.ts › reverseKey`.
 * Pure; raw strings in.
 */
// SECTIONS (grep "^// §"):
//   §1 key leaks · §2 value leaks · §3 trivia and key labels
import type { CheckFact } from "@/lib/concepts/concept-item-checks";
import {
  ELEMENT_MIN_WORDS, FUNCTION_WORDS, GENERIC_HEADS, balancedParens, elementWords, namesCondition,
} from "@/lib/concepts/concept-item-words";
import { ARTICLES, FREE_CONNECTIVES, STOPWORDS } from "@/lib/concepts/concept-lexicon";
import {
  confusablePair, contentTokens, contrastPairs, hasPhrase, isEntryWord, isNumberToken, normalizeDe, numbersOf, skeletonOf, skeletonSpans, stemMatch,
  stripLeading, tokensOf, withParts,
} from "@/lib/concepts/concept-normalize";
import { coverTokens } from "@/lib/concepts/concept-cover";
import { cellColumn } from "@/lib/concepts/concept-item-keys";
import { copulaParticiple } from "@/lib/concepts/concept-fact-copula";

/** A slot's text; "-" is the authors' "nothing here" (`concept-item-checks.ts › slotText`). */
const slot = (s: string | null | undefined): string => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t === "-" ? "" : t; };

// §1 key leaks

/** Check 1's word sizes: stems of long words, whole short value words. */
const STEM_MIN = 7;
const STEM_LEN = 6;
const VALUE_WORD_MIN = 4;

/** Does cue word `w` give key word `k` away by its first 6 chars: as itself, inflected, cut or
 *  extended („spontane“), or inside a compound — never a word that only shares the prefix
 *  („Standardabweichung“ for „Standardfehler“), never a minimal pair („Kovarianz“)? */
function stemLeak(k: string, w: string): boolean {
  if (!w.includes(k.slice(0, STEM_LEN))) return false;
  if (w === k || stemMatch(k, w) || k.startsWith(w) || w.startsWith(k)) return true;
  return w.includes(k) && !confusablePair(k, w) && !contrastPairs([k], [w]).length;
}
const leaksWord = (k: string, words: readonly string[]) => k.length >= STEM_MIN && !isNumberToken(k) && words.some((w) => stemLeak(k, w));
/** A compound's rest after a modifier is at least this long („Körper|flüssigkeiten“), longer than an ending. */
const COMPOUND_REST = 4;
/** [P9e Should 1 (b)] Is cue word `w` only the first part of the compound value word `k` („Körper“ of
 *  „Körperflüssigkeiten“): a word of its own the compound opens with, never an inflection of `k`? */
const modifierOf = (w: string, k: string) => w.length < k.length && k.startsWith(w) && k.length - w.length >= COMPOUND_REST && !stemMatch(w, k);
/** [P9h2, K3] An inflection ending: the letters a word and the first part of a compound it opens may each carry beyond
 *  their common stem („Kombination|en“, „Kombination|s|therapie“). */
const OPENER_ENDING = 3;
/**
 * [P9h2, K3] Does cue word `w` open a compound with value word `k`: a first part that is `k` itself or `k` inflected —
 * the two share a stem of ≥ `STEM_LEN` letters and each carries at most `OPENER_ENDING` letters beyond it —, then a
 * rest of ≥ `COMPOUND_REST` letters? Run 7's ART core cue named its unit „Antiretrovirale Kombinationstherapie (ART)“,
 * whose „Kombinations|therapie“ opens with „Kombinationen“ of its core definition „Antiretrovirale Therapie ist immer
 * Kombinationen“; `stemLeak` and `holdsWhole` find a value word only whole inside a cue word or as its start, so code
 * passed the cue and the blind check retired it (R23, leak „Kombinationstherapie“). Never a word that only shares a
 * prefix („Standardabweichung“ for „Standardfehler“: stem „standard“, 6 letters beyond it), never a minimal pair.
 */
function opensCompound(w: string, k: string): boolean {
  let stem = 0;
  while (stem < w.length && stem < k.length && w[stem] === k[stem]) stem++;
  if (stem < STEM_LEN || k.length - stem > OPENER_ENDING || w.length - stem < COMPOUND_REST || isNumberToken(k)) return false;
  return !confusablePair(k, w) && !contrastPairs([k], [w]).length;
}
/** The head noun of a multi-word form: its last word of ≥ 4 letters before its first function word („Allergie vom
 *  Typ II“ → „allergie“, „weiße Blutzellen“ → „blutzellen“, „Agglutinin A+B“ → „agglutinin“). Normalised. */
function formHead(f: string): string | null {
  const tokens = tokensOf(f);
  const stop = tokens.findIndex((t, i) => i > 0 && (FUNCTION_WORDS.has(t) || STOPWORDS.has(t)));
  return [...(stop < 0 ? tokens : tokens.slice(0, stop))].reverse().find((t) => /^[a-z]{4}/.test(t)) ?? null;
}

/** Does the normalised text name this form: as a phrase, a skeleton on word edges, or (one word of
 *  ≥ 7 chars) by its stem among `words` (`stemLeak`: „spontan“ names „Spontanerholung“)? */
export function namesForm(t: string, words: readonly string[], rawForm: string): string | null {
  const f = stripLeading(normalizeDe(rawForm));
  if (!f) return null;
  const skel = skeletonOf(f);
  if (hasPhrase(t, f) || (skel.length >= 3 && skeletonSpans(t, skel).length)) return f;
  const one = contentTokens(f);
  return one.length === 1 && leaksWord(one[0], words) ? `${one[0].slice(0, STEM_LEN)}…` : null;
}

/** The content words of the names a cue may carry (a set cue's list and unit), hyphen parts too. */
const frameWordsOf = (names: readonly string[]) => new Set(names.flatMap((n) => withParts(contentTokens(stripLeading(normalizeDe(slot(n)))))));
/** A cue word that names a frame word — itself or inflected („Allergien“ for „Allergie“), never one
 *  that only holds it inside a compound („Insektenallergie“ names no title „Allergie“). */
const namesFrame = (w: string, frame: ReadonlySet<string>) => frame.has(w) || [...frame].some((s) => stemMatch(s, w));
/** [P9h5, X11] Does a frame word name a word of the forms — equal, one inflected (an ending more: „unabhängige“ of „unabhängig“) or
 *  its stem (`STEM_LEN` letters and more opening it)? Such a title word names a member: no word to exempt. A derivation is none
 *  („Psychosomatik“ beside „psychosomatische“: run 11's „Psychosomatik in Deutschland“ keeps its title). */
const INFLECTION = /^(?:e|en|er|es|em|n|s|ern)$/;
const namesLabelWord = (w: string, words: ReadonlySet<string>) => words.has(w) || [...words].some((k) => {
  const [a, b] = w.length <= k.length ? [w, k] : [k, w];
  return (a.length >= VALUE_WORD_MIN && b.startsWith(a) && INFLECTION.test(b.slice(a.length))) || (w.length >= STEM_LEN && k.startsWith(w));
});

/**
 * Check 1 (key side): each form as a phrase or skeleton, each key word of ≥ 7 chars by its first 6
 * chars (`stemLeak`), each key number — found in the text, it leaks. P9b: a function word never
 * leaks, and a generic head of a multi-word form (`GENERIC_HEADS`) never alone. P9d Must 5 (b): a
 * cue word naming one of `frame` (a set cue's list and unit names: the cue must say which list it
 * asks) gives no key word away by its stem; a form printed whole still leaks. P9e Should 1 (b): a
 * multi-word form's head noun (`formHead`) leaks only beside a discriminating word of the form —
 * alone it names the class the cue asks within („Welcher Allergietyp …?“ for „Allergie vom Typ II“). [P9h5, X11] A frame word
 * naming a word of the forms (`namesLabelWord`) is not exempt: run 10's title „Unabhängige und abhängige Variable“ framed its
 * members „unabhängig“, „abhängig“, so a cue quoting it passed check 10 naming both (P9h5a guarded code's names cue alone). [P9h5 review,
 * COR-2] Only a word that tells the forms apart names one: a word every form holds is the list's class („Blutgruppe“ of run 9's
 * „Blutgruppe A | B | AB | 0“, now the AB0 Kern's core), so „Nenne die vier Blutgruppen mit ihren Namen.“ leaks nothing.
 */
export function answerLeaks(text: string, forms: readonly string[], frame: readonly string[] = []): string[] {
  const t = normalizeDe(text), by = frame.length ? forms.map((f) => new Set(withParts(contentTokens(stripLeading(normalizeDe(slot(f))))))) : [];
  const named = new Set(by.flatMap((ws) => [...ws]).filter((w) => by.length < 2 || !by.every((ws) => ws.has(w))));
  const title = new Set([...frameWordsOf(frame)].filter((w) => !namesLabelWord(w, named)));
  const words = withParts(tokensOf(t)).filter((w) => !namesFrame(w, title));
  const nums = new Set(numbersOf(t));
  const out = new Set<string>();
  for (const raw of forms) {
    const f = stripLeading(normalizeDe(raw));
    const named = f ? namesForm(t, words, raw) : null;
    if (named) { out.add(named); continue; }
    const keyWords = contentTokens(f).filter((k) => !FUNCTION_WORDS.has(k));
    const head = keyWords.length > 1 ? formHead(f) : null;
    const told = !head || keyWords.some((k) => k !== head && words.some((w) => w === k || (k.length >= VALUE_WORD_MIN && stemMatch(k, w))));
    for (const k of keyWords) if (!(keyWords.length > 1 && GENERIC_HEADS.has(k)) && (told || k !== head) && leaksWord(k, words)) out.add(`${k.slice(0, STEM_LEN)}…`);
    for (const n of numbersOf(f)) if (nums.has(n)) out.add(n);
  }
  return [...out];
}

// §2 value leaks

/** A word the cue may name leaks a value word only whole („Interquartilsabstand“ holds „Quartil“),
 *  never by a shared stem (P9b: „Agglutinine“ / „Agglutinogene“). */
const holdsWhole = (w: string, k: string) => w !== k && w.includes(k) && !confusablePair(k, w) && !contrastPairs([k], [w]).length;

/** Prepositions that open a condition, a time or a place inside a VALUE („an der Oberfläche“,
 *  „bei Antigenkontakt“, „im roten Knochenmark“, "during the first year"). Normalised. */
const FRAME_PREPOSITIONS: ReadonlySet<string> = new Set([
  "an", "am", "auf", "bei", "beim", "in", "im", "unter", "waehrend", "nach", "vor", "seit", "ab", "bis", "innerhalb", "ausserhalb", "fuer",
  "at", "on", "during", "under", "after", "before", "since", "within", "upon", "for",
]);
/** Words between a frame preposition and its noun: articles and possessives („an ihrer Oberfläche“). Normalised. */
const FRAME_DETERMINERS: ReadonlySet<string> = new Set([...ARTICLES, "ihrer", "ihrem", "ihren", "seiner", "seinem", "seinen", "their", "its", "his", "her"]);
/** A frame phrase holds at most this many words after its preposition and articles („im roten Knochenmark“). */
const FRAME_WORDS = 3;

/**
 * The condition, time and place phrases inside a VALUE (P9d Must 5 (b)): a frame preposition, its
 * articles and possessives, then its words up to the noun — the first capitalised word (German);
 * without one within `FRAME_WORDS` words, the first word alone (an English VALUE) —, ended early by
 * a clause mark, a function word or another preposition. Raw phrases in order („Erythrozyten tragen
 * an der Oberfläche viele spezielle Moleküle“ → „an der Oberfläche“).
 */
export function valueFrames(value: string): string[] {
  const words = slot(value).split(/\s+/).filter(Boolean);
  const bare = (w: string) => normalizeDe(w).replace(/[^a-z0-9-]/g, "");
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (!FRAME_PREPOSITIONS.has(bare(words[i])) || /[,;:)]$/.test(words[i])) continue;
    const head = [words[i]];
    let j = i + 1;
    while (j < words.length && FRAME_DETERMINERS.has(bare(words[j]))) head.push(words[j++]);
    const noun: string[] = [];
    let capital = false;
    for (; j < words.length && noun.length < FRAME_WORDS; j++) {
      const w = words[j], b = bare(w);
      if (!b || FUNCTION_WORDS.has(b) || FRAME_PREPOSITIONS.has(b) || STOPWORDS.has(b)) break;
      noun.push(w);
      if (/^[^\p{L}]*\p{Lu}/u.test(w)) { capital = true; break; }
      if (/[,;:)]$/.test(w)) break;
    }
    if (noun.length) out.push([...head, ...(capital ? noun : noun.slice(0, 1))].join(" ").replace(/[,;:(]+$/, ""));
  }
  return out.filter((p) => elementWords(p).length > 0);
}

/** RELATION words that only link SUBJECT to what it is, never take an object („ist“, „bedeutet“, "means"). Normalised. */
const COPULAS: ReadonlySet<string> = new Set([
  "ist", "sind", "war", "waren", "sei", "wird", "werden", "wurde", "wurden", "bedeutet", "bedeuten", "heisst", "heissen", "gilt", "gelten", "bezeichnet",
  "is", "are", "was", "were", "be", "means", "mean", "denotes", "refers",
]);
const capitalised = (w: string) => /^[^\p{L}]*\p{Lu}/u.test(w);

/** [P9f] Finite verbs that follow a clause's subject: copulas, auxiliaries, modals. Normalised. [P9h2] Exported: they carry
 *  no content of a RELATION, so a lone claim's core ask names its RELATION only for another verb
 *  (`concept-item-core-cues.ts › coreAskOf`). */
export const SUBJECT_VERBS: ReadonlySet<string> = new Set([
  ...COPULAS, "hat", "haben", "hatte", "hatten", "kann", "koennen", "konnte", "konnten", "muss", "muessen", "soll", "sollen", "darf", "duerfen",
  "bleibt", "bleiben", "has", "have", "had", "can", "could", "must", "will", "would", "may",
]);
/**
 * [P9f, the fourth live run's R7] The grammatical subject a clause VALUE opens with: its first word after the
 * articles, a content word right before a finite verb („Agglutinine werden nicht durch Kontakt mit Bakterien
 * induziert, …“ → „agglutinine“). The cue must name it to ask the clause, as it names SUBJECT. Normalised, or null.
 */
export function valueSubjectOf(value: string): string | null {
  const words = slot(value).split(/\s+/).filter(Boolean);
  const bare = (w: string) => normalizeDe(w).replace(/[^a-z0-9-]/g, "");
  let i = 0;
  while (i < words.length && FRAME_DETERMINERS.has(bare(words[i]))) i++;
  const noun = bare(words[i] ?? ""), verb = bare(words[i + 1] ?? "");
  if (!noun || /[,;:)]$/.test(words[i]) || isNumberToken(noun) || FUNCTION_WORDS.has(noun) || STOPWORDS.has(noun) || !/[a-z]{3}/.test(noun)) return null;
  return SUBJECT_VERBS.has(verb) ? noun : null;
}

/** Interrogative determiners: the word after one (or after its one adjective) names the class a cue asks
 *  within („welche Antigene …“, „welches Agglutinogen …“, "which antigens"). Normalised. */
const ASKING_DETERMINER = /^(?:welche[rsnm]?|which|what)$/;
/** [P9f] A fact's class words: a QUALIFIER of one noun („Antigen“, the column a table row read as its QUALIFIER,
 *  the fourth live run's R8) and a table cell's column (`concept-item-keys.ts › cellColumn`: „Agglutinogen“ of
 *  „Blutgruppe A | Agglutinogen A“). Normalised content words. */
function classWordsOf(f: Pick<CheckFact, "relation" | "value" | "qualifier" | "anchor">): Set<string> {
  const q = slot(f.qualifier).replace(/^\((.*)\)$/, "$1").trim();
  const column = cellColumn({ relation: f.relation, value: f.value, anchor: f.anchor });
  return new Set([...(/^\p{L}[\p{Ll}-]{3,}$/u.test(q) ? [q] : []), ...(column ? [column] : [])].flatMap((x) => elementWords(x)));
}
/**
 * [P9f, the fourth live run's R6 and R8] Does the cue name a class word `k` of the fact only as the class it asks
 * within — every cue word naming `k` right after an interrogative determiner or its one adjective („welche
 * Antigene liegen bei Blutgruppe 0, A, B und AB vor?“) — while VALUE keeps a word of its own beside it („A“,
 * „keines“)? A core cue pasting its column after each row („Blutgruppe A: Agglutinogen, Blutgruppe B:
 * Agglutinogen …“) names it otherwise: it leaks, as a well-formed core cue never needs it so.
 */
function classNamed(text: string, k: string, f: Pick<CheckFact, "relation" | "value" | "qualifier" | "anchor">): boolean {
  if (!classWordsOf(f).has(k) || !tokensOf(normalizeDe(slot(f.value))).some((t) => /[a-z0-9]/.test(t) && t !== k && !stemMatch(k, t))) return false;
  const toks = tokensOf(normalizeDe(text));
  const at = toks.flatMap((t, i) => (t === k || stemMatch(k, t) ? [i] : []));
  return at.length > 0 && at.every((i) => ASKING_DETERMINER.test(toks[i - 1] ?? "") || ASKING_DETERMINER.test(toks[i - 2] ?? ""));
}

/**
 * The object a verb RELATION takes at the head of VALUE, when the cue names both (P9d Must 5 (b),
 * the live run's R26: „Leukozyten – nutzen – Blut für kurze Zeit als Transportmedium“ asked „wie
 * nutzen sie das Blut?“): VALUE's first word after its articles, a content word — a noun in a
 * German VALUE (capitalised) —, never after a copula (its VALUE's head is the answer: „ist
 * Spätreaktion“). The raw word, or null.
 */
export function relationObject(f: Pick<CheckFact, "relation" | "value">, cue: string): string | null {
  const verbs = elementWords(slot(f.relation)).filter((w) => !COPULAS.has(w) && !isNumberToken(w));
  const cueWords = withParts(tokensOf(normalizeDe(cue)));
  if (!verbs.some((v) => cueWords.some((w) => w === v || stemMatch(v, w)))) return null;
  const words = slot(f.value).split(/\s+/).filter(Boolean);
  const bare = (w: string) => normalizeDe(w).replace(/[^a-z0-9-]/g, "");
  const head = words.find((w) => !FRAME_DETERMINERS.has(bare(w))) ?? "";
  const b = bare(head);
  if (!b || isNumberToken(b) || FUNCTION_WORDS.has(b) || STOPWORDS.has(b) || FRAME_PREPOSITIONS.has(b)) return null;
  if (!capitalised(head) && words.some(capitalised)) return null;
  const object = head.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, "");
  return namesCondition(cue, object) ? object : null;
}

/**
 * Check 1 (forward, brief, core): VALUE and QUALIFIER words and numbers stay out, except SUBJECT
 * words and what the cue may name (`named`: key term, study, concept, a scope, a condition or a
 * QUALIFIER part the cue names). P9b: a function word never leaks, and a cue word the cue may name
 * leaks only a value word it holds whole (`holdsWhole`). P9d Must 5 (b): a VALUE word the fact's
 * SUBJECT or RELATION carries — itself or whole inside a compound („Blutbildung“ ⊃ „Bildung“,
 * „Interquartilsabstand“ ⊃ „Quartil“) — is none, since the cue must name them; nor are the words
 * of a condition, time or place inside the VALUE that the cue names (`valueFrames`), nor the
 * object of a verb RELATION the cue names with its verb (`relationObject`), while the VALUE keeps
 * ≥ `ELEMENT_MIN_WORDS` content words beside them and beside the SUBJECT's and RELATION's. P9e Should
 * 1 (b): a cue word that only opens a compound VALUE word (`modifierOf`: „im Körper“ beside
 * „Körperflüssigkeiten“) gives it away no more than it names its first part. [P9f Must 1] Nor does the clause
 * VALUE's grammatical subject (`valueSubjectOf`, R7: „wie kommt es zur Bildung von Agglutininen?“) while the
 * VALUE keeps ≥ `ELEMENT_MIN_WORDS` content words beside it, nor a class word the cue names as the class it asks
 * within (`classNamed`, R8: „welche Antigene …“ beside the QUALIFIER „Antigen“). [P9h2, K3] A cue word that opens a
 * compound with a VALUE word of ≥ `STEM_MIN` letters, itself or inflected (`opensCompound`), leaks it — a word the
 * cue may name too (run 7's R23: the unit „Antiretrovirale Kombinationstherapie (ART)“ beside „immer Kombinationen“) —,
 * unless that cue word is one of the fact's SUBJECT or RELATION words or of a condition inside the VALUE the cue names
 * (`valueFrames`). [P9h3, R4c] A copula RELATION's VALUE participle carries like the RELATION (`concept-fact-copula.ts ›
 * copulaParticiple`): the core ask „Agglutinine werden gebildet“ names „gebildet“ (run 8's p19 rule), not its answer.
 */
export function valueLeaks(text: string, facts: readonly CheckFact[], named: readonly string[] = []): string[] {
  const t = normalizeDe(text);
  const nums = new Set(numbersOf(t));
  const own = [...named, ...facts.map((f) => f.subject)].map((s) => normalizeDe(s));
  const free = new Set(own.flatMap((s) => withParts(tokensOf(s))));
  const cue = withParts(tokensOf(t));
  const freeNums = new Set(own.flatMap(numbersOf));
  const out = new Set<string>();
  for (const f of facts) {
    const carriers = withParts(tokensOf(normalizeDe(`${slot(f.subject)} ${slot(f.relation)} ${copulaParticiple(f.relation, f.value) ?? ""}`)));
    const head = valueSubjectOf(f.value);
    const isHead = (k: string) => !!head && (k === head || stemMatch(head, k));
    const headFree = !!head && elementWords(f.value).filter((k) => !isHead(k) && !carriers.some((w) => w === k || holdsWhole(w, k))).length >= ELEMENT_MIN_WORDS;
    const carried = (k: string) => carriers.some((w) => w === k || holdsWhole(w, k)) || (headFree && isHead(k)) || classNamed(text, k, f);
    const object = relationObject(f, text);
    const frames = [...valueFrames(f.value).filter((p) => namesCondition(text, p)), ...(object ? [object] : [])];
    const frameWords = new Set(frames.flatMap((p) => elementWords(p)));
    const rest = elementWords(f.value).filter((k) => !frameWords.has(k) && !carried(k));
    const mine = new Set([...free, ...(frames.length && rest.length >= ELEMENT_MIN_WORDS ? withParts([...frameWords]) : [])]);
    const words = cue.filter((w) => !mine.has(w)), freeWords = cue.filter((w) => mine.has(w));
    const answer = normalizeDe([f.value, f.qualifier].map(slot).filter(Boolean).join(" ; "));
    for (const k of coverTokens(answer)) {
      if (mine.has(k) || carried(k) || k.length < VALUE_WORD_MIN || FUNCTION_WORDS.has(k) || isEntryWord(k, FREE_CONNECTIVES)) continue;
      const stemmed = k.length >= STEM_MIN && !isNumberToken(k) && words.some((w) => stemLeak(k, w) && !modifierOf(w, k));
      const opened = k.length >= STEM_MIN && cue.some((w) => !carriers.includes(w) && !frameWords.has(w) && opensCompound(w, k));
      if (k.length >= STEM_MIN ? stemmed || opened || freeWords.some((w) => holdsWhole(w, k)) : words.some((w) => w === k || stemMatch(k, w))) out.add(k);
    }
    for (const n of numbersOf(answer)) if (nums.has(n) && !freeNums.has(n)) out.add(n);
  }
  return [...out];
}

// §3 trivia and key labels

/** An acronym key of at least three letters, digits allowed after a hyphen („HIV“, „AIDS“, „ICD-10“):
 *  a two-letter one („SD“) spells out by chance too often. */
const ACRONYM_KEY = /^([A-ZÄÖÜ]{3,6})(?:-\d+)?$/;
/**
 * Should 10: a reverse cue that spells out its acronym key gives it away („Welches Virus wird als
 * Human Immunodeficiency Virus bezeichnet?“ → HIV): consecutive words whose initials are the
 * acronym's letters, stop words between them skipped. The spelled-out words, or null.
 */
export function acronymSpelled(cue: string, key: string): string | null {
  const letters = ACRONYM_KEY.exec(slot(key))?.[1];
  if (!letters) return null;
  const want = normalizeDe(letters);
  const words = cue.split(/[\s/–—]+/).map((w) => w.replace(/^[^\p{L}]+|[^\p{L}-]+$/gu, "")).filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const run: string[] = [];
    for (let j = i, n = 0; j < words.length; j++) {
      const lower = normalizeDe(words[j]);
      if (run.length && STOPWORDS.has(lower)) { run.push(words[j]); continue; }
      if (lower[0] !== want[n]) break;
      run.push(words[j]);
      if (++n === want.length) return run.join(" ");
    }
  }
  return null;
}

/** Spelled-out counts of a count key („zwei Formen“), from two up. Normalised. */
const COUNT_WORDS: readonly string[] = ["zwei", "drei", "vier", "fuenf", "sechs", "sieben", "acht", "neun", "zehn"];
const COUNT_WORDS_EN: readonly string[] = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** A measure after a number, never a count of kinds („120 Tage“, „15 %“, „5 l“, „< 50 Kopien/ml“). Normalised. */
const MEASURE_WORD = /^(?:%|prozent|percent|[a-zμ]{1,3}|\S+\/\S+|tage?n?|wochen?|monate?n?|jahre?n?|stunden?|minuten?|sekunden?|lebensjahr\w*|ssw|punkte?|days?|weeks?|months?|years?|hours?|minutes?|seconds?|points?)$/;
/** A count of kinds is at most this. */
const COUNT_MAX = 20;

/**
 * A key that counts kinds (Should 10): a count (a number up to `COUNT_MAX` or a spelled-out one),
 * alone or before a noun that is no measure („2 Virus-Typen“, „2 Agglutinogene“, „4“; never „120
 * Tage“, „15 %“). Its count and the noun phrase after it ("" for a bare count), or null.
 */
export function countKeyOf(label: string): { count: number; rest: string } | null {
  const m = /^\s*(\d{1,2}|\p{L}+)(?:\s+(.+))?$/u.exec(slot(label));
  if (!m) return null;
  const n = normalizeDe(m[1]);
  const spelled = Math.max(COUNT_WORDS.indexOf(n), COUNT_WORDS_EN.indexOf(n));
  const count = /^\d+$/.test(n) ? Number(n) : spelled >= 0 ? spelled + 2 : NaN;
  if (!Number.isFinite(count) || count < 1 || count > COUNT_MAX) return null;
  const rest = slot(m[2]);
  const head = tokensOf(normalizeDe(rest))[0] ?? "";
  return !rest || (/^\p{L}/u.test(rest) && !MEASURE_WORD.test(head)) ? { count, rest } : null;
}
/** Does a cue ask how many („Wie viele …?“, „Anzahl“, "how many")? */
export const asksCount = (cue: string): boolean => /(?<![a-z])(?:wie viele|wie viel|anzahl|how many|number of)(?![a-z])/.test(normalizeDe(cue));

/**
 * A reverse key's label as the student reads and writes it (Should 10: „negativ: (Rh-, d)“,
 * „2 Agglutinogene“): a label followed by its field signs and a parenthesised list is the label,
 * the list's parts its `forms`; a count of kinds before a noun is dropped (`countKeyOf`: a cue
 * that asks for the count is trivia instead, `team-item-drafts.ts › factDraft`); trailing field
 * signs go and parentheses are balanced. The raw label when nothing is left.
 */
export function cleanKeyLabel(raw: string): { label: string; forms: string[] } {
  const whole = slot(raw);
  let label = whole;
  const forms: string[] = [];
  const signed = /^(.+?)\s*[:=]\s*\(([^()]+)\)\s*$/.exec(label);
  if (signed) {
    label = signed[1];
    forms.push(...signed[2].split(/\s*[,;/]\s*/).map((x) => x.trim()).filter((x) => /[\p{L}\d]/u.test(x)));
  }
  label = label.replace(/\s*[:=,;(]+\s*$/, "").trim();
  const count = countKeyOf(label);
  if (count?.rest) label = count.rest;
  label = balancedParens(label);
  return { label: label || whole, forms };
}
