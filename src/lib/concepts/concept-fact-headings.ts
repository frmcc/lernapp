/**
 * [P9h4, SYS-2] A count heading read by code (`countHeading`): a definition or a claim whose VALUE is only a count and a plural noun
 * — „4 Skalenniveaus“, „5 Typen“, „Zwei Fachrichtungen“, „Zwei Möglichkeiten der Beobachtbarkeit von Variablen“ — titles the list
 * under it and says nothing a core item could grade, so it is never a Kern's core claim (`concept-fact-content.ts › noCoreClaim`, read
 * by every core side). Run 9: both Readers typed AB0-System a Construct, build:precision:0 wrote the label over the p25 table,
 * „AB0-System: 4 Blutgruppen“, as its definition, and it became the Kern's sole core fact; its live core item L33 („AB0-System –
 * Definition? Ein Satz.“) was answered blind with „Das AB0-System umfasst 4 Blutgruppen.“ (trivia; strict: on paper). Runs 5–6 (a
 * p52 lab cell) and 8 (the p18 remark) failed the same way. A quantity stays a claim: a unit of measure („Lebensdauer: 120 Tage“,
 * „12 Wochen“, „5 Prozent“), a bound or estimate before the count („nur 2 mögliche Ausprägungen“, „ca. 100“), its members in
 * brackets, more after a colon, comma or dash, a verb or a number in its tail („7 Krankheiten von F. Alexander im Jahr 1950 als …
 * beschrieben“), and a term whose SUBJECT counts by that number itself („bivariat: 2 Variablen“, „Vierfeldertafel: 4 Felder“). A
 * VALUE equal to its unit's set name is not read as a heading: a set's name falls back to the line over its first member
 * (`concept-set-name.ts › printedSetName`), and the p9d preview's Thrombozytopenie set was named by its unit's own definition line
 * („Verminderung der Thrombozytenzahl“). The Kern bar prints a live core item asking only count headings „on paper“
 * (`countsOnly`, measure only). Split from `concept-fact-content.ts` along its size cap; it imports nothing of it.
 * [P9h6, run-12 S1] An acronym's name — a definition without a QUALIFIER whose VALUE only spells out its SUBJECT's acronym, or the
 * reverse (`acronymName`) — is never a Kern's core either (`noCoreClaim` again): run 12's HIV-Infektion had p63 „HIV: Human
 * Immundeficiency Virus“ as its sole core, and its live core item L38 asked nothing but the expansion (strict Kern bar 1 of 3). The
 * name test reads initials (`spellsAcronym`, moved here from `concept-settle-rank.ts` along its size cap, P9h6 R17), leading runs
 * („ANOVA: Analysis of Variance“) and a term's twin in the other language (`concept-lexicon.ts › SEED_TRANSLATIONS`: „SD:
 * Standardabweichung“); the Kern bar prints a core item asking only names „on paper“ too (`paperKind`).
 *
 * Pure: raw strings in, `normalizeDe` here.
 */
import { normalizeDe } from "@/lib/concepts/concept-normalize";
import { SEED_TRANSLATIONS } from "@/lib/concepts/concept-lexicon";

/** A fact as the count-heading check reads it — its VALUE, the SUBJECT it may count by, its FACET and TYPE —, and its RELATION, which
 *  `concept-fact-content.ts › noCoreClaim` reads for a weight remark; [P9h6] its QUALIFIER, which keeps an expansion off the names
 *  (`acronymName`). Every core side passes it: absent, an expansion reads as a name. */
export interface HeadingFact { value: string; subject?: string | null; facet?: string | null; type?: string | null; relation?: string | null; qualifier?: string | null }

/** Counts written as words (normalised), German and English: „Zwei Möglichkeiten“, "four scales". */
const COUNT_WORDS: ReadonlyMap<string, number> = new Map([
  ["zwei", 2], ["drei", 3], ["vier", 4], ["fuenf", 5], ["sechs", 6], ["sieben", 7], ["acht", 8], ["neun", 9], ["zehn", 10], ["elf", 11], ["zwoelf", 12],
  ["two", 2], ["three", 3], ["four", 4], ["five", 5], ["six", 6], ["seven", 7], ["eight", 8], ["nine", 9], ["ten", 10], ["eleven", 11], ["twelve", 12],
]);
/** Nouns of a quantity after a number (normalised): „5 Prozent“, „3 Mal“, „2 Millionen“, "3 times" — never a count of kinds. */
const MEASURE_NOUNS: ReadonlySet<string> = new Set([
  "prozent", "prozentpunkte", "promille", "punkt", "punkte", "punkten", "mal", "male", "euro", "cent", "dollar", "stueck", "grad",
  "meter", "zentimeter", "millimeter", "kilometer", "gramm", "kilogramm", "milligramm", "liter", "milliliter", "hundert", "tausend",
  "millionen", "milliarden", "dutzend", "semester", "percent", "points", "times", "euros", "dollars", "degrees", "meters", "metres",
  "grams", "kilograms", "liters", "litres", "hundreds", "thousands", "millions", "billions",
]);
/** A unit of time as a noun or a compound's tail (normalised): „12 Wochen“, „2 Lebensjahre“, „5 Behandlungstage“, "12 days". */
const TIME_TAIL = /(?:tag|tage|tagen|woche|wochen|monat|monate|monaten|jahr|jahre|jahren|jahrzehnte|stunde|stunden|minute|minuten|sekunde|sekunden|days?|weeks?|months?|years?|hours?|minutes?|seconds?)$/;
/** What opens a tail (normalised): a preposition or a genitive article — „der Beobachtbarkeit“, „von Variablen“, „im Forschungsprozess“. */
const TAIL_OPENERS: ReadonlySet<string> = new Set([
  "der", "des", "von", "vom", "zur", "zum", "fuer", "in", "im", "bei", "beim", "nach", "an", "am", "auf", "aus", "mit", "ueber", "unter",
  "gegen", "zwischen", "ohne", "innerhalb", "of", "for", "on", "at", "by", "with", "from", "among", "between", "within",
]);
/** A coordinated noun of the tail („Ursachen und Folgen“), and the articles a heading or a tail's noun may carry. */
const COORDINATORS: ReadonlySet<string> = new Set(["und", "oder", "sowie", "and", "or", "&"]);
const ARTICLES: ReadonlySet<string> = new Set(["der", "die", "das", "den", "dem", "des", "ein", "eine", "einer", "eines", "einem", "einen", "the", "a", "an"]);
/** English verb forms: a tail holding one states something („two types used in research“). */
const ENGLISH_VERB = /^(?:is|are|was|were|be|been|has|have|had|[a-z]{3,}(?:ed|ing))$/;
/** Stems a term counts by (normalised word starts) beside the number words: its count is its meaning („bivariat“, „dichotom“). */
const COUNT_STEMS: ReadonlyMap<number, RegExp> = new Map([
  [2, /^(?:bivariat|binaer|binomial|bimodal|bipolar|bilateral|dichotom|dual|dyad|doppel|paar)/],
  [3, /^(?:trivariat|trias|triade)/],
  [4, /^(?:quadr|tetra)/],
]);

/** A word as the tables read it: normalised, its number words kept („Prozent“ stays „prozent“, never „%“). */
const key = (w: string): string => normalizeDe(w, { numbers: false });
/** A function word of the heading grammar (opener, coordinator or article): never its noun nor a modifier. */
const functionWord = (w: string): boolean => TAIL_OPENERS.has(key(w)) || COORDINATORS.has(key(w)) || ARTICLES.has(key(w));
/** A German noun (capitalised) and a German attributive adjective (lower case, inflected: „diagnostische“, „verschiedene“). */
const germanNoun = (w: string): boolean => /^\p{Lu}/u.test(w) && !functionWord(w);
const germanAdjective = (w: string): boolean => /^\p{Ll}/u.test(w) && !functionWord(w) && /(?:e|en|er|es|em)$/.test(key(w));
/** An English content word of a heading (lower case, no function word, no verb form). */
const englishWord = (w: string): boolean => /^\p{Ll}/u.test(w) && !functionWord(w) && !ENGLISH_VERB.test(key(w));
/** A noun of a quantity (`MEASURE_NOUNS`, `TIME_TAIL`), judged by its last hyphen part („Lebens-Jahre“). */
const measureNoun = (w: string): boolean => { const k = key(w).split("-").at(-1) ?? ""; return MEASURE_NOUNS.has(k) || TIME_TAIL.test(k); };

/** The heading's VALUE without outer quotes, its closing „:“ or „.“, and its brackets — null when a bracket lists members
 *  („4 Skalenniveaus (Nominal-, Ordinal-, Intervall-, Verhältnisskala)“: the list is content). */
function headingText(raw: string): string | null {
  let v = raw.replace(/\s+/g, " ").trim().replace(/^["„“”‚‘’'«»]+|["„“”‚‘’'«»]+$/g, "").trim().replace(/[.:]$/, "").trim();
  for (let k = 0; k < 2; k++) {
    let list = false;
    v = v.replace(/\(([^()]*)\)|\[([^[\]]*)\]/g, (_all: string, round?: string, square?: string) => {
      if (/[,;/]|\s(?:und|oder|sowie|and|or)\s/.test(round ?? square ?? "")) list = true;
      return " ";
    });
    if (list) return null;
  }
  return v.replace(/\s+/g, " ").trim();
}

/** The tail after the noun: groups of an opener or coordinator, an article, modifiers and a noun — German (capitalised nouns,
 *  inflected adjectives) or English (one to three lower-case words, no verb form); false when a word breaks it. */
function tailHolds(words: readonly string[], german: boolean): boolean {
  let i = 0;
  while (i < words.length) {
    const lead = key(words[i]);
    if (!TAIL_OPENERS.has(lead) && !COORDINATORS.has(lead)) return false;
    i++;
    if (i < words.length && ARTICLES.has(key(words[i]))) i++;
    if (german) {
      let mods = 0;
      while (i < words.length && germanAdjective(words[i]) && mods < 2) { i++; mods++; }
      if (i >= words.length || !germanNoun(words[i])) return false;
      i++;
    } else {
      const from = i;
      while (i < words.length && englishWord(words[i])) i++;
      if (i === from || i - from > 3) return false;
    }
  }
  return true;
}

/**
 * [P9h4] The count of a VALUE that is only a count heading, else null: an article at most, then a count ≥ 2 (one or two digits,
 * or a number word: `COUNT_WORDS`), then up to the first function word at most two modifiers and the noun, which is no unit of
 * measure (`measureNoun`) — German: a capitalised noun after inflected adjectives; English: lower-case words, the last a plural in
 * -s —, then only a tail of prepositional or coordinated nouns (`tailHolds`); ≤ 12 words, brackets aside (`headingText`). Every word
 * after the count is letters only: a colon, semicolon, comma, sign, dash, abbreviation or second number is content.
 */
export function countOf(raw: string): number | null {
  const v = headingText(raw);
  if (v === null) return null;
  const words = v.split(" ").filter(Boolean);
  if (words.length > 1 && ARTICLES.has(key(words[0]))) words.shift();
  if (words.length < 2 || words.length > 12) return null;
  const first = key(words[0]), count = /^\d{1,2}$/.test(first) ? Number(first) : COUNT_WORDS.get(first) ?? 0;
  const rest = words.slice(1);
  if (count < 2 || rest.some((w) => !/^\p{L}[\p{L}'’-]*$/u.test(w))) return null;
  const end = rest.findIndex(functionWord), lead = end < 0 ? rest : rest.slice(0, end), tail = end < 0 ? [] : rest.slice(end);
  const noun = lead.at(-1) ?? "";
  if (!lead.length || lead.length > 3 || measureNoun(noun)) return null;
  if (germanNoun(noun)) return lead.slice(0, -1).every(germanAdjective) && tailHolds(tail, true) ? count : null;
  const plural = /[a-z]{2}s$/.test(key(noun)) && !/ss$/.test(key(noun));
  return plural && lead.every(englishWord) && tailHolds(tail, false) ? count : null;
}

/** [P9h4] Does a SUBJECT count by `count` itself — that number in digits, a word of it starting a (compound) word („Zweifaktorielle
 *  Varianzanalyse“, „Big Five“), or a stem of it (`COUNT_STEMS`: „bivariat“, „dichotom/binär“)? Then the count is the term's meaning. */
export function countsBy(subject: string, count: number): boolean {
  const names = [...COUNT_WORDS].filter(([, n]) => n === count).map(([word]) => word), stem = COUNT_STEMS.get(count);
  return normalizeDe(subject).split(/[^a-z0-9]+/).filter(Boolean)
    .some((w) => w === String(count) || names.some((n) => w.startsWith(n)) || !!stem?.test(w));
}

/**
 * [P9h4, SYS-2] Is a fact a count heading — a definition (TYPE or FACET) or a claim (FACET) whose VALUE is only a count and a plural
 * noun (`countOf`), while its SUBJECT does not count by that number (`countsBy`)? Then it titles a list and is never a Kern's core
 * (`concept-fact-content.ts › noCoreClaim`); its fact stays a fact. Any other facet keeps a count („Ergebnis: 3 Faktoren“, a
 * procedure's „2 unabhängige Stichproben“), and so does a quantity, a bound, a bracketed member list or a sentence (see the header).
 */
export function countHeading(f: HeadingFact): boolean {
  if (f.type !== "definition" && f.facet !== "definition" && f.facet !== "claim") return false;
  const count = countOf(f.value);
  return count !== null && !countsBy(f.subject ?? "", count);
}

/**
 * [P9h4, SYS-2] Does a core item ask only count headings: ≥ 1 core element, and each one's fact (`facts`: its unit's, found by the
 * element's text) a count heading (`countHeading`; the text after its first „: “ read as the VALUE, before it as the SUBJECT)? The
 * Kern bar prints such a live core item „on paper“ (`scripts/concept-team-accounting.ts › kernBar`, measure only): run 9's L33 asked
 * „AB0-System: 4 Blutgruppen“ alone. An element with no fact of its text, or without „: “, asks more. [P9h6] `paperKind`'s count case.
 */
export function countsOnly(elements: readonly { text: string; core?: boolean }[], facts: readonly { text: string; type: string; facet: string }[]): boolean {
  return paperKind(elements, facts) === "count";
}

/** Words an expansion may carry beside those its initials spell. */
const LINKING_WORDS: ReadonlySet<string> = new Set(["und", "and", "of", "the", "der", "die", "das", "des", "für", "fuer", "for", "von", "in", "im"]);
/**
 * [P9f, call 2] An acronym expansion, a name: SUBJECT one acronym (2–6 letters, ≥ 2 capitals, a bracket
 * aside), VALUE only the words whose initials spell it, a linking word or a hyphen's parts read either way
 * („HIV: Human Immundeficiency Virus“, „BMI: Body-Mass-Index“). A VALUE that says more is none, and the settle
 * reads a QUALIFIER as more. No other trivia pattern.
 */
export function spellsAcronym(subject: string, value: string): boolean {
  const acronym = subject.replace(/\([^)]*\)/g, " ").trim();
  if (!/^[A-Za-zÄÖÜäöüß]{2,6}$/.test(acronym) || (acronym.match(/[A-ZÄÖÜ]/g) ?? []).length < 2) return false;
  const words = value.trim().replace(/[.;:,!?]+$/, "").split(/\s+/).map((w) => w.replace(/^[„“"'(]+|[“"')]+$/g, "")).filter(Boolean);
  if (!words.length || words.some((w) => !/^[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß-]*$/.test(w))) return false;
  const spells = (ws: readonly string[]) => ws.map((w) => w[0]).join("").toLowerCase() === acronym.toLowerCase();
  const parts = words.flatMap((w) => w.split("-").filter(Boolean));
  const bare = (ws: readonly string[]) => ws.filter((w) => !LINKING_WORDS.has(w.toLowerCase()));
  return [words, parts, bare(words), bare(parts)].some(spells);
}

/** [P9h6, run-12 S1] Does a QUALIFIER count — trimmed, a letter or a digit in it, never the authors' „-“ or „—“? An expansion with one
 *  teaches more than a name: `concept-settle-rank.ts › namesOf` reads it so (P9f call 2: „ALL = akute lymphatische Leukämie (eher im
 *  Kindesalter, …)“), and its forward card asks that QUALIFIER as its core (`team-item-drafts.ts › factDraft`, P9g Must 5). */
const qualified = (q: string | null | undefined): boolean => { const t = (q ?? "").trim(); return t !== "-" && t !== "—" && /[\p{L}\p{N}]/u.test(t); };
/** A side without its outer quotes and spaces (a raw builder slot: „HIV“). */
const unquoted = (s: string): string => s.trim().replace(/^["„“”‚‘’'«»]+|["„“”‚‘’'«»]+$/g, "").trim();
/** The acronym a side is — 2–6 letters, ≥ 2 capitals, a bracket aside (`spellsAcronym`'s reading) —, else null. */
function acronymOf(side: string): string | null {
  const a = side.replace(/\([^)]*\)/g, " ").trim();
  return /^[A-Za-zÄÖÜäöüß]{2,6}$/.test(a) && (a.match(/[A-ZÄÖÜ]/g) ?? []).length >= 2 ? a : null;
}
/** A side's words as `spellsAcronym` reads a VALUE (closing signs and quotes off), each a letter word (a hyphen inside), else null. */
function letterWords(side: string): string[] | null {
  const words = side.trim().replace(/[.;:,!?]+$/, "").split(/\s+/).map((w) => w.replace(/^[„“"'(]+|[“"')]+$/g, "")).filter(Boolean);
  return words.length && words.every((w) => /^[A-Za-zÄÖÜäöüß][A-Za-zÄÖÜäöüß-]*$/.test(w)) ? words : null;
}
/** [P9h6, run-12 S1] Do the words spell `acronym` by leading runs: each word — a hyphen's parts as words — gives a non-empty run of the
 *  acronym's next letters from its own start, a linking word (`LINKING_WORDS`) may give none, and every letter and every other word is
 *  used: „ANOVA: Analysis of Variance“ = AN|O|VA; one word more („… of Variance mit Messwiederholung“) spells nothing. */
function spellsByRuns(acronym: string, words: readonly string[]): boolean {
  const a = acronym.toLowerCase(), parts = words.flatMap((w) => w.split("-").filter(Boolean)).map((w) => w.toLowerCase());
  const from = (i: number, j: number): boolean => {
    if (j === parts.length) return i === a.length;
    const w = parts[j];
    if (LINKING_WORDS.has(w) && from(i, j + 1)) return true;
    for (let k = 1; k <= w.length && i + k <= a.length && w[k - 1] === a[i + k - 1]; k++) if (from(i + k, j + 1)) return true;
    return false;
  };
  return from(0, 0);
}
/** A term's twins in the other language (`concept-lexicon.ts › SEED_TRANSLATIONS`, normalised): „standardabweichung“ → „standard deviation“. */
const SEED_TWINS: ReadonlyMap<string, readonly string[]> = new Map(SEED_TRANSLATIONS.flatMap((g) => g.map((x) => [x, g.filter((y) => y !== x)] as [string, string[]])));
/** [P9h6, run-12 S1] Does side `other` name side `acr`'s acronym and nothing more: only letter words (`letterWords`) that spell it by their
 *  initials (`spellsAcronym`), by leading runs (`spellsByRuns`) or as the term's twin in the other language (`SEED_TWINS`)? */
function namesAcronym(acr: string, other: string): boolean {
  const side = unquoted(acr), rest = unquoted(other), acronym = acronymOf(side), words = letterWords(rest);
  if (!acronym || !words) return false;
  const spells = (value: string, ws: readonly string[]) => spellsAcronym(side, value) || spellsByRuns(acronym, ws);
  return spells(rest, words) || (SEED_TWINS.get(normalizeDe(words.join(" "))) ?? []).some((x) => { const ws = letterWords(x); return !!ws && spells(x, ws); });
}

/**
 * [P9h6, run-12 S1] Is a fact an acronym's name: a definition (TYPE or FACET) without a QUALIFIER (`qualified`) whose VALUE names its
 * SUBJECT's acronym or its SUBJECT its VALUE's (`namesAcronym`: „HIV: Human Immundeficiency Virus“, „ANOVA: Analysis of Variance“,
 * „GLM: generalisiertes lineares Modell“, „SD: Standardabweichung“, „Analysis of Variance: ANOVA“)? Then it is never a Kern's core
 * (`concept-fact-content.ts › noCoreClaim`, every core side); its fact stays a fact. Run 12: HIV-Infektion's sole core was p63's
 * expansion; its live core item L38 („HIV-Infektion – Definition?“) was answered „HIV steht für …“ while the CD4 lines sat on T3 —
 * judged on paper, the strict Kern bar 1 of 3. Per fact: no „only fact of its unit“ carve-out (that is `concept-settle-rank.ts ›
 * namesOf`'s, for ranking). A German compound that does not spell („MRT: Magnetresonanztomographie“, Psychosomatik's „Posttraumatische
 * Belastungsstörung (PTBS)“) stays a core: the safe side.
 */
export function acronymName(f: HeadingFact): boolean {
  if ((f.type !== "definition" && f.facet !== "definition") || qualified(f.qualifier)) return false;
  return namesAcronym(f.subject ?? "", f.value) || namesAcronym(f.value, f.subject ?? "");
}

/**
 * [P9h4, SYS-2; P9h6, run-12 S1] Why a core item asks nothing a core could grade, else null: ≥ 1 core element and each one's fact
 * (`facts`: its unit's, found by the element's text; the text after its first „: “ read as the VALUE, before it as the SUBJECT) a
 * count heading („count“: `countHeading`), or each a count heading or an acronym's name and one a name („name“: `acronymName`). The Kern
 * bar prints such a live core item „on paper“ (`scripts/concept-team-accounting.ts › kernBar`, measure only): run 9's L33 asked
 * „AB0-System: 4 Blutgruppen“ alone, run 12's L38 „HIV: Human Immundeficiency Virus“. An element with no fact of its text, or without
 * „: “, asks more.
 */
export function paperKind(elements: readonly { text: string; core?: boolean }[], facts: readonly { text: string; type: string; facet: string }[]): "count" | "name" | null {
  const kinds = elements.filter((e) => e.core).map((e) => {
    const f = facts.find((x) => x.text === e.text), at = e.text.indexOf(": ");
    if (!f || at <= 0) return null;
    const read = { type: f.type, facet: f.facet, subject: e.text.slice(0, at), value: e.text.slice(at + 2) };
    return countHeading(read) ? "count" : acronymName(read) ? "name" : null;
  });
  if (!kinds.length || kinds.includes(null)) return null;
  return kinds.every((k) => k === "count") ? "count" : "name";
}
