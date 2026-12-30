/**
 * What a builder's FACT says, read by code (P9b, the Hämatologie review of 2026-09-28): its slots
 * as code reads them (`slotText`: a quoted „=“ or „->“ is a sign again, never text on his card),
 * whether it says anything beyond a heading or a lead-in (`noContent`, Should 4: „Typ-I-Allergie
 * Arten von Allergien“ was verified as T1), and whether two facts state one definition in both
 * directions (`reversedPair`, H21: „A = B“ and „B = A“ both survived). The builder reduce
 * (`concept-build-reduce.ts › reduceBuild`) drops a `no_content` fact and dedupes a reversed pair.
 * [P9d] Whether a fact rests on a section-overview line „<Kategorie>: X“ (`isOutlineFact`, the live
 * run's Must 3: „Anämien: Erkrankungen der Erythrozyten“ became a Kern's core definition): such a
 * fact is classification — never a definition (`noContent`), never core, never T1/T2 (the settle),
 * one fact across units (`concept-fact-dedupe.ts › dedupeFacts`). [P9e] Which pages are a section
 * overview as a whole (`outlinePagesOf`), a deck's running headers (`runningHeadersOf`), a fact
 * that says nothing beyond its SUBJECT (`saysNothing`), a model's escaped line breaks (`unescapeBreaks`), and a
 * FACT's SYSTEM and DIRECTION fields (`systemOf`, `directionOf`; from the knowledge model).
 * [P9h3, R4] Whether a fact only rates its SUBJECT's weight (`importanceRemark`; [P9h4] it or a count heading, [P9h6] or an
 * acronym's name: `noCoreClaim`). [P9h6] The copula participle (a core ask's verb) moved to `concept-fact-copula.ts` (R17).
 *
 * Pure: no I/O, no prompt text.
 */
import { NON_CORE_TYPES, type ClinicalSystem, type FactDraft, type FactType } from "@/lib/concepts/concept-facts";
import { contentTokens, hasPhrase, normalizeDe } from "@/lib/concepts/concept-normalize";
import { coverOf, covered } from "@/lib/concepts/concept-cover";
import { wordSet } from "@/lib/concepts/concept-graph";
import { unquote } from "@/lib/concepts/concept-blocks";
import { ownText } from "@/lib/concepts/concept-anchor";
import { acronymName, countHeading, type HeadingFact } from "@/lib/concepts/concept-fact-headings";

/** TeX commands a slot may write that open like an escape (`\neq`, `\nu`, `\rho`, `\theta`, `\times`): kept as written. */
const TEX_AFTER_ESCAPE: ReadonlySet<string> = new Set([
  "ne", "neq", "neg", "nu", "nabla", "not", "notin", "ni", "nmid", "nleq", "ngeq", "nless", "ngtr", "nolimits", "newline",
  "rho", "right", "rightarrow", "rangle", "rceil", "rfloor", "rm", "ring", "root",
  "tau", "theta", "times", "text", "textbf", "textit", "textrm", "tilde", "to", "top", "tfrac", "tan", "tanh", "triangle", "tt", "tiny",
]);
/** A line break or tab a model wrote as an escape, „\n“, „\r\n“, „\t“ (also with a doubled backslash), with
 *  the letters after it. */
const ESCAPED_BREAK = /\\{1,2}(r\\{1,2}n|[nrt])([A-Za-zäöüß]*)/g;
/** [P9e, Must 3] An escaped line break a model wrote read as `lineBreak`, an escaped tab as a space — a builder
 *  wrote „Lagemaße \n Median, Modus“ in eight ANCHORs of the third live run, six of which then stood nowhere; a TeX
 *  command (`TEX_AFTER_ESCAPE`) stays as written. Only a fallback (review P9E-COR-6: R code prints „\n“ and „\t“):
 *  the builder reduce reads a FACT so only when its ANCHOR stands nowhere as written and does so
 *  (`concept-build-repairs.ts › readEscapes`), the verifier reduce a QUOTE (`concept-verify.ts › quoteRead`). */
export function unescapeBreaks(raw: string, lineBreak = " "): string {
  return raw.replace(ESCAPED_BREAK, (all: string, esc: string, run: string) =>
    (esc.length === 1 && TEX_AFTER_ESCAPE.has(esc + run) ? all : `${esc === "t" ? " " : lineBreak}${run}`));
}
/** A field as `concept-knowledge.ts › fieldText` reads it (whitespace collapsed, „-“ and „—“ empty), spelled here: the settle
 *  imports this file, never through the knowledge module [P9d]. */
const field = (raw: string | null | undefined): string => { const v = (raw ?? "").replace(/\s+/g, " ").trim(); return v === "-" || v === "—" ? "" : v; };
/** A model slot as code reads it: whitespace collapsed, „-“ empty, one pair of outer quotes off (F13); an escaped
 *  line break stays as written (`unescapeBreaks` is the reduces' fallback). */
export const slotText = (raw: string): string => field(unquote(field(raw)));

/**
 * A criterion's SYSTEM as written („DSM-5“, „DSM 5“, „DSM5“, „DSM-V“, „DSM-5-TR“, „ICD10“, „ICD-11“)
 * → the system; anything else, or none, → "lecture" (P4 review C10). Other TYPEs carry none.
 */
export function systemOf(raw: string, type: FactType): ClinicalSystem | null {
  if (type !== "criterion") return null;
  const r = raw.toUpperCase().replace(/[^A-Z0-9]+/g, "");
  if (/DSM(?:5|V)TR/.test(r)) return "DSM-5-TR";
  if (/DSM(?:5|V)(?![0-9I])/.test(r)) return "DSM-5";
  if (/ICD11/.test(r)) return "ICD-11";
  if (/ICD10/.test(r)) return "ICD-10";
  return "lecture";
}
/** A DIRECTION field („up“, „steigt“, „↓“ …) → up, down or none. */
export function directionOf(raw: string): FactDraft["direction"] {
  const r = raw.trim().toLowerCase();
  if (/^(up|hoch|steigt|zunahme|increase|↑)/.test(r)) return "up";
  if (/^(down|runter|sinkt|abnahme|decrease|↓)/.test(r)) return "down";
  return "none";
}

/** Relations under which „A = B“ and „B = A“ state one fact. */
const SYMMETRIC_RELATIONS: ReadonlySet<string> = new Set(["=", "≙", "≡", ":", "-", "–", "entspricht", "ist gleich", "gleich", "equals", "is equal to", ""]);
/** The same pair with SUBJECT and VALUE swapped under a symmetric relation on both sides. */
export function reversedPair(a: Pick<FactDraft, "subject" | "relation" | "value">, b: Pick<FactDraft, "subject" | "relation" | "value">): boolean {
  if (!SYMMETRIC_RELATIONS.has(a.relation.trim().toLowerCase()) || !SYMMETRIC_RELATIONS.has(b.relation.trim().toLowerCase())) return false;
  const [as, av, bs, bv] = [a.subject, a.value, b.subject, b.value].map((x) => normalizeDe(x));
  return !!as && !!av && as === bv && av === bs;
}

/** Words that only name a kind of thing: a lead-in built from them and the subject's own head says nothing. */
const CATEGORY_WORDS: ReadonlySet<string> = new Set([
  "art", "arten", "typ", "typen", "form", "formen", "klasse", "klassen", "gruppe", "gruppen", "kategorie", "kategorien", "sorte", "sorten",
  "variante", "varianten", "unterform", "unterformen", "beispiel", "beispiele", "bsp",
  "kind", "kinds", "type", "types", "forms", "class", "classes", "group", "groups", "category", "categories", "variant", "variants", "example", "examples",
]);

/* ── outline lines [P9d] ────────────────────────────────────────────────────────────────── */

/** Words that end a category phrase's head („Erkrankungen der Erythrozyten“ → „Erkrankungen“). */
const PHRASE_BREAKS: ReadonlySet<string> = new Set([
  "der", "die", "das", "des", "dem", "den", "von", "vom", "zur", "zum", "zu", "bei", "beim", "mit", "fuer", "nach", "in", "im", "an", "am", "auf",
  "aus", "ueber", "unter", "durch", "gegen", "ohne", "of", "the", "for", "on", "with", "by", "to",
]);
/** A line's words as printed (a word holds a letter or a digit). */
const printed = (s: string): string[] => s.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w));
/** Normalised printed words, edge punctuation off. */
const keysOf = (s: string): string[] => printed(s).map((w) => normalizeDe(w).replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")).filter(Boolean);
/** The head word of a noun phrase, normalised: its last word before the first function word („Erkrankungen der
 *  Erythrozyten“ → „erkrankungen“, „reaktive Thrombozytose“ → „thrombozytose“); "" for none. */
export function phraseHead(phrase: string): string {
  const words = keysOf(phrase);
  const cut = words.findIndex((w) => PHRASE_BREAKS.has(w));
  return (cut > 0 ? words.slice(0, cut) : words).at(-1) ?? "";
}
/** The head of a category phrase is a plural or a category word („Lagemaße“, „Erkrankungen“, „Formen“) — never
 *  a description's singular head („Mangel an Thrombozyten“, „mittlere quadrierte Abweichung“). */
function categoryHead(phrase: string): boolean {
  const head = phraseHead(phrase);
  return head.length >= 4 && (CATEGORY_WORDS.has(head) || /(?:en|e|s)$/.test(head));
}
/** A line „<Kategorie>: X“: the first colon outside brackets splits it into a category phrase (1–5 words, no
 *  number) and one to four bare names (≤ 3 words each, brackets aside, no number) — never a definition line
 *  („Median: Wert in der Mitte der geordneten Reihe“), a threshold („Überschuss: > 450.000/μl“) or a sentence. */
function outlineSides(line: string): { category: string; names: string; items: string[][] } | null {
  let depth = 0, at = -1;
  for (let i = 0; i < line.length && at < 0; i++) {
    const c = line[i];
    if (c === "(" || c === "[") depth++;
    else if ((c === ")" || c === "]") && depth > 0) depth--;
    else if (c === ":" && depth === 0 && /\s/.test(line[i + 1] ?? "")) at = i;
  }
  if (at < 0) return null;
  const category = line.slice(0, at).trim(), names = line.slice(at + 1).trim();
  const catWords = printed(category);
  if (!catWords.length || catWords.length > 5 || /\d/.test(category) || /[.!?]$/.test(names)) return null;
  const bare = names.replace(/\([^()]*\)|\[[^\[\]]*\]/g, " ").trim();
  const items = bare.split(/[,;&]|\s\/\s|\s(?:und|oder|and|or)\s/).map((x) => printed(x)).filter((x) => x.length);
  if (!items.length || items.length > 4 || items.some((x) => x.length > 3 || x.some((w) => /^[<>≤≥~≈]?\d/.test(w)))) return null;
  return { category, names, items };
}
/** The page lines (title first) a normalised anchor lies within; none when it spans lines. */
function linesHolding(anchor: string, page: { text: string; title: string }): string[] {
  const a = normalizeDe(anchor);
  if (!a) return [];
  return [...new Set([page.title, ...page.text.split("\n")].map((l) => l.trim()).filter(Boolean))].filter((l) => hasPhrase(normalizeDe(l), a));
}

/**
 * The section-overview line „<Kategorie>: X“ a fact rests on (normalised), or null [P9d, live-run Must 3]. Every
 * page line holding the ANCHOR must be such a line (`outlineSides`, a plural or category head: `categoryHead`)
 * and either stand on an overview — its category has ≥ 2 words and another short bare line of the page (2–6
 * words, no colon) opens with the category's first word („Erkrankungen der Erythrozyten: Anämien (Blutarmut)“
 * beside „Erkrankungen der Leukozyten“; the deck repeats that overview before each section) — or be read
 * backwards: SUBJECT from the names, VALUE from the category, filed as a definition or a classification
 * („Median: Lagemaße“ from „Lagemaße: Median, Modus“). A member list („Ordinalskala: Rangordnung“, SUBJECT the
 * left side), a numbered type („Typ I: …“) and a description before its term are no overview; a figure anchor
 * rests on no line.
 */
export function outlineLineOf(f: Pick<FactDraft, "subject" | "value" | "anchor"> & { type?: string; facet?: string }, page: { text: string; title: string }): string | null {
  const lines = linesHolding(f.anchor, page);
  if (!lines.length) return null;
  const subject = wordSet(f.subject), value = wordSet(f.value);
  const filedAsDefinition = f.type === "definition" || f.type === "classification" || f.facet === "definition";
  const outline = (line: string): boolean => {
    const sides = outlineSides(line);
    if (!sides || !categoryHead(sides.category)) return false;
    const catWords = keysOf(sides.category);
    const head = catWords[0];
    const overview = catWords.length >= 2 && catWords.slice(1).some((w) => w.length >= 4) && page.text.split("\n").some((other) => {
      const words = keysOf(other);
      return normalizeDe(other) !== normalizeDe(line) && words.length >= 2 && words.length <= 6 && words[0] === head && !outlineSides(other) && !/:\s*$/.test(other.trim());
    });
    if (overview) return true;
    const names = wordSet(sides.names), category = wordSet(sides.category);
    return filedAsDefinition && subject.size > 0 && value.size > 0 && [...subject].every((w) => names.has(w)) && [...value].every((w) => category.has(w));
  };
  return lines.every(outline) ? normalizeDe(lines[0]) : null;
}
/**
 * The names of an outline-shaped line („<Kategorie>: X, Y“, `outlineSides`) that a fact anchored on it classifies —
 * each name whose words all stand in its SUBJECT or VALUE, normalised, sorted and joined by „|“ („Median – Lagemaße“
 * on „Lagemaße: Median, Modus“ → „median“); "" when its anchor lies on no such line or it names none. Dedupe keeps one
 * fact per overview line only among facts naming the same (review P9D-COR-7: a list's members stay apart).
 */
export function outlineNamesOf(f: Pick<FactDraft, "subject" | "value" | "anchor">, page: { text: string; title: string }): string {
  const line = linesHolding(f.anchor, page)[0];
  const sides = line ? outlineSides(line) : null;
  if (!sides) return "";
  const own = new Set([...keysOf(f.subject), ...keysOf(f.value)]);
  return sides.items.map((item) => keysOf(item.join(" "))).filter((keys) => keys.length && keys.every((k) => own.has(k)))
    .map((keys) => keys.join(" ")).sort().join("|");
}
/** Does a fact rest on a section-overview line „<Kategorie>: X“ (`outlineLineOf`)? Then it only classifies X
 *  under the category: never a definition, never core, never the band's defining fact, never T1/T2. */
export const isOutlineFact = (f: Pick<FactDraft, "subject" | "value" | "anchor"> & { type?: string; facet?: string }, page: { text: string; title: string }): boolean =>
  outlineLineOf(f, page) !== null;

/** [P9e, Must 2b] A fact that says nothing beyond its SUBJECT: its VALUE is empty and its RELATION adds no
 *  word („Typ-I-Allergie“ with VALUE „-“, its content only in ALSO_CALLED). Never teachable (`noContent`), never
 *  studied (`concept-settle.ts › settleTiers`); a set member's bare name is its recall (`setMember`). A VALUE
 *  that is a symbol or a number („Stichprobenumfang = n“, „Signifikanzniveau: 5 %“) is content (review P9E-COR-1). */
export const saysNothing = (f: Pick<FactDraft, "subject" | "relation" | "value">, setMember: boolean): boolean =>
  !setMember && !slotText(f.value) && !addedWords(f.subject, f.relation, true).length;
/** The words `rest` adds to a SUBJECT (normalised): its content words of two letters or more — with `symbols`
 *  every content token, a one-letter symbol („n“, „r“, „M“), a Greek letter and a number too — and the
 *  upper-case abbreviations („ES“, „SD“) a stopword list would drop, that the SUBJECT lacks. */
function addedWords(subject: string, rest: string, symbols = false): string[] {
  const tokens = (s: string): string[] => (symbols ? contentTokens(normalizeDe(s)) : [...wordSet(s)]);
  const own = new Set(tokens(subject)), ownPrinted = new Set(printed(subject).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")));
  const abbreviations = printed(rest).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((w) => w.length >= 2 && /\p{L}/u.test(w) && w === w.toUpperCase() && !ownPrinted.has(w)).map((w) => normalizeDe(w));
  return [...new Set([...tokens(rest).filter((w) => !own.has(w)), ...abbreviations])];
}

/** A page as the overview checks read it. */
type DeckPage = { sourceId: string; page: number; title: string; text: string };
const lineKey = (l: string): string => normalizeDe(l).replace(/\s+/g, " ").trim();
/** [P9e, Must 2d] The running headers of a deck (normalised): a first text line that opens at least three
 *  pages of its source („Blut, Immunologie, Allergien – Grundlagen“, „Bluterkrankungen“). */
export function runningHeadersOf(pages: readonly DeckPage[]): Set<string> {
  const count = new Map<string, number>();
  for (const p of pages) { const first = lineKey(ownText(p.text).split("\n")[0] ?? ""); if (first) count.set(`${p.sourceId}|${first}`, (count.get(`${p.sourceId}|${first}`) ?? 0) + 1); }
  return new Set([...count].filter(([, n]) => n >= 3).map(([k]) => k.slice(k.indexOf("|") + 1)));
}
/**
 * [P9e, Must 2d] The overview pages of an upload (`<sourceId>|<page>`), whose facts only classify (library
 * only, no set row, no item): a page the Reader skipped (`skips`) that holds no kept transcript — the
 * overview it skipped as „Gliederung“; a skipped picture page whose transcript is kept is content — and,
 * only as a fallback for a page the Reader kept, one whose own lines below its running header and title
 * (≥ 3, each ≤ 8 words, no digit) recur as the whole of at least two other pages of its source, neither
 * next to it: the deck's overview shown again before each section — never an overlay that builds a slide
 * up over the next pages, nor a recap slide restating one slide (review P9E-COR-9).
 */
export function outlinePagesOf(pages: readonly DeckPage[], skips: readonly { sourceId: string; page: number }[]): Set<string> {
  const headers = runningHeadersOf(pages), skipped = new Set(skips.map((s) => `${s.sourceId}|${s.page}`));
  const linesOf = (p: DeckPage) => ownText(p.text).split("\n").map(lineKey).filter((l, i) => !!l && l !== lineKey(p.title) && !(i === 0 && headers.has(l)));
  const all = pages.map((p) => ({ p, lines: new Set(linesOf(p)) }));
  const out = new Set<string>();
  for (const { p, lines } of all) {
    const key = `${p.sourceId}|${p.page}`;
    if (skipped.has(key)) { if (ownText(p.text) === p.text) out.add(key); continue; }
    const block = [...lines];
    if (block.length < 3 || block.some((l) => l.split(" ").length > 8 || /\d/.test(l))) continue;
    const again = (o: (typeof all)[number]) => o.p.sourceId === p.sourceId && Math.abs(o.p.page - p.page) > 1 && o.lines.size === lines.size && block.every((l) => o.lines.has(l));
    if (all.filter(again).length >= 2) out.add(key);
  }
  return out;
}

/** Words that stand for something named elsewhere: a VALUE of nothing but these says nothing („HIV zerstört sie“);
 *  an upper-case abbreviation („ES“, „ER“) is none. */
const PRONOUNS: ReadonlySet<string> = new Set([
  "sie", "er", "es", "ihn", "ihm", "ihr", "ihnen", "dies", "diese", "dieser", "dieses", "diesen", "diesem", "jene", "jener", "jenes", "jenen",
  "jenem", "der", "die", "das", "den", "dem", "derselbe", "dieselbe", "dasselbe", "it", "its", "they", "them", "their", "this", "these", "those",
  "he", "she", "him", "her", "same",
]);

/**
 * A fact that says nothing beyond a lead-in (Should 4): what it adds to SUBJECT (RELATION, VALUE,
 * QUALIFIER) stands only in the page title, the heading or an anchor line ABOVE the subject's own
 * line — never in that line or below it — and is nothing but category words and the subject's own
 * head („Typ-I-Fehler Arten von Fehlern“ read from „2 Arten von Fehlern⏎Typ-I-Fehler (α-Fehler)“:
 * a Typ-I-Fehler is a kind of Fehler). A member named under a real category („Median: Lagemaß“),
 * a value on the lines below its subject, and a subject from the title are content.
 * [P9d] Also none: a VALUE of pronouns only („HIV zerstört sie“, live-run Should 5); a list member (no
 * example, step or sequence) that adds nothing to its name while its anchor carries more after the name
 * — the parenthesis or label that is its VALUE („Typ A (Sofortreaktion)“ with VALUE „-“; CONCEPT_BUILD
 * rule 11); a DEFINITION resting on an overview line (`outlineLineOf`, live-run Must 3). [P9e, Must 2b]
 * Neither a plain fact (no set member) that says nothing beyond its SUBJECT (`saysNothing`: VALUE empty,
 * its content only in ALSO_CALLED — the reduce takes ALSO_CALLED as its VALUE before this check); a plain
 * fact whose VALUE only repeats its SUBJECT's words stays, as before P9e.
 */
export function noContent(
  f: Pick<FactDraft, "subject" | "relation" | "value" | "qualifier"> & Partial<Pick<FactDraft, "type" | "facet" | "setKey">>,
  anchor: string, page: { text: string; title: string }, heading: string | null,
): boolean {
  const valueWords = printed(f.value);
  if (valueWords.length && valueWords.every((w) => w !== w.toUpperCase() && PRONOUNS.has(keysOf(w)[0] ?? ""))) return true;
  if (f.type === "definition" && outlineLineOf({ ...f, anchor }, page)) return true;
  const subject = wordSet(f.subject), said = addedWords(f.subject, `${f.relation} ${f.value} ${f.qualifier}`);
  if (!said.length) return saysNothing(f, !!f.setKey) || (!!f.setKey && !NON_CORE_TYPES.has(f.type ?? "") && carriesMore(f.subject, anchor));
  const a = normalizeDe(anchor);
  const lines = page.text.split("\n").filter((l) => { const n = normalizeDe(l); return !!n && (hasPhrase(a, n) || hasPhrase(n, a)); });
  const at = lines.findIndex((l) => [...wordSet(l)].some((w) => subject.has(w)));
  if (at < 0) return false;
  const below = new Set(lines.slice(at).flatMap((l) => [...wordSet(l)]));
  if (said.some((w) => below.has(w))) return false;
  const lead = new Set([page.title, heading ?? "", ...lines.slice(0, at)].flatMap((l) => [...wordSet(l)]));
  const own = coverOf(normalizeDe(f.subject));
  return said.every((w) => lead.has(w) && (CATEGORY_WORDS.has(w) || covered(w, own)));
}

/** Does the anchor give the member's name a label of its own — a bracket, a colon or a dash right after it
 *  („Typ A (Sofortreaktion)“, „Typ A: Sofortreaktion“) with words the name lacks? A sibling after a comma
 *  („B-Symptome (Fieber, Nachtschweiß)“ for „Fieber“) is no label; a name the anchor does not print as
 *  written (a subject from the title) carries nothing to judge. */
function carriesMore(subject: string, anchor: string): boolean {
  const a = normalizeDe(anchor), s = normalizeDe(subject);
  if (!s || !hasPhrase(a, s)) return false;
  const tail = a.slice(a.indexOf(s) + s.length).trimStart();
  const label = /^[(\[:=-]/.test(tail) ? tail.slice(1).split(/[)\]]/)[0] : "";
  const own = wordSet(subject);
  return [...wordSet(label)].some((w) => !own.has(w));
}

/* ── importance remarks and core claims [P9h3] ──────────────────────────────────────────── */

/** [P9h3, R4b] Words that only rate a thing's weight („wichtig“, „am wichtigsten“, „entscheidend“, „zentral“, „Bedeutung“,
 *  „relevant“, „klausurrelevant“, …, "crucial"), normalised — never a frequency („am häufigsten“) nor „signifikant“. */
const IMPORTANCE = /^(?:wichtig(?:e[mnrs]?|er|ste[mnrs]?)?|entscheidend(?:e[mnrs]?)?|zentral(?:e[mnrs]?)?|wesentlich(?:e[mnrs]?)?|bedeutsam(?:e[mnrs]?)?|bedeutend(?:e[mnrs]?)?|bedeutung|relevan(?:t|te[mnrs]?|z)|(?:klausur|pruefungs)relevant(?:e[mnrs]?)?|essen[tz]iell(?:e[mnrs]?)?|massgeblich(?:e[mnrs]?)?|grundlegend(?:e[mnrs]?)?|merken|important|importance|crucial|essential|central|key|relevance|fundamental|vital)$/;
/** [P9h3, R4b] Degree words and a rating's frame („spielt eine große Rolle“, „gilt als entscheidend“), normalised. */
const RATING_FRAME: ReadonlySet<string> = new Set([
  "besonders", "sehr", "ganz", "aeusserst", "hoechst", "extrem", "enorm", "vor", "allem", "insbesondere", "gross", "grosse", "grossen", "grosser", "grosses",
  "hoch", "hohe", "hohen", "hoher", "besondere", "besonderen", "klinisch", "klinische", "klinischen", "praktisch", "praktische", "spielt", "spielen", "rolle",
  "gilt", "gelten", "zaehlt", "zaehlen", "gehoert", "gehoeren", "kommt", "zukommt", "most", "very", "highly", "particularly", "especially", "great", "high",
  "clinical", "clinically", "practical", "plays", "play", "role", "considered", "regarded", "matters",
]);

/**
 * [P9h3, R4b] Does a fact only rate its SUBJECT's weight: RELATION and VALUE nothing but importance words (`IMPORTANCE`, ≥ 1)
 * and their frame (`RATING_FRAME`)? Never a Kern's core claim (`noCoreClaim`; `concept-build-reduce.ts › reduceBuild`). Run 8: p18
 * „ABO-System – ist – am wichtigsten“ (reader:0's EMPHASIS line) was a core claim beside the p19 rule; verify:settle:3
 * dropped it PARTLY, a 2-call repair rewrote it, the core items asked it (R16, L59: trivia). An EMPHASIS line counts by this
 * wording (run 7's ART EMPHASIS „immer Kombinationen“ is its core); a rating naming its object („wichtige Rolle bei der
 * Immunabwehr“) and a definition are none; a QUALIFIER is not read.
 */
export function importanceRemark(f: { relation?: string | null; value: string; type?: string | null }): boolean {
  if (f.type === "definition") return false;
  const words = contentTokens(normalizeDe(`${slotText(f.relation ?? "")} ${slotText(f.value)}`));
  return words.some((w) => IMPORTANCE.test(w)) && words.every((w) => IMPORTANCE.test(w) || RATING_FRAME.has(w));
}
/** [P9h4, SYS-2] Never a Kern's core: `importanceRemark` or a count heading (`concept-fact-headings.ts › countHeading`); every core side.
 *  [P9h6, run-12 S1] Nor an acronym's name (`concept-fact-headings.ts › acronymName`: run 12's sole HIV core „HIV: Human Immundeficiency
 *  Virus“, its core item on paper); every side passes the fact's QUALIFIER, which keeps an expansion a core. */
export const noCoreClaim = (f: HeadingFact): boolean => importanceRemark(f) || countHeading(f) || acronymName(f);
