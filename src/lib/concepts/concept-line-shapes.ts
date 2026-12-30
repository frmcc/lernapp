/**
 * The shapes a page line takes, for the walks of `concept-page-lines.ts` (`headingWalk`, `underListHead`,
 * `imageLines`): a bullet glyph at its start, a lead-in ending „:“, a label and a list label, a heading
 * label, a lower-case lead, a closing parenthetical, a value line, a noun phrase, a line's lead („X: …“,
 * „X = …“) and a sentence that names its own subject. [P9h5b, R17] Split off `concept-page-lines.ts`
 * (verbatim) at the size cap, before X7's climb, which adds a list item's marker (`markerOf`) and a section
 * line (`SECTION_ALONE`, `SECTION_NAMED`). [2026-10-19] A flattened bullet's parent (`bulletParent`).
 *
 * Pure: raw strings in, `normalizeDe` here.
 */
import { RUN_ON_WORDS } from "@/lib/concepts/concept-cover";
import { normalizeDe } from "@/lib/concepts/concept-normalize";
// [P9h5b, X7] the page model's list-item pattern (any glyph, „§“, „1. “, „a) “), as `concept-page-sections.ts` reads it
import { BULLET } from "@/lib/concepts/concept-page-model";

/** [P9h5b, X7] A label's words before its closing colon, at most („Herzneurose:“, „Welch-Test :“, „Varianz:“). */
export const LABEL_LINE_WORDS = 6;
/** [P9h5b, X7] A Roman numeral I–XII. A section line is a numeral alone („III.“, „2.“) or a Roman one before a capitalised name
 *  („II. Somatoforme …“): an Arabic one before text is a list item (`BULLET`). */
const ROMAN = "(?:XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I)";
export const SECTION_ALONE = new RegExp(`^(?:${ROMAN}|\\d{1,2})\\.$`);
export const SECTION_NAMED = new RegExp(`^${ROMAN}\\.\\s+[\\p{Lu}„"]`, "u");

/** [P9h5b, X7] A list item's marker — its glyph, „1.“ for a number, „a.“ for a letter (`BULLET`, Statistik I's „§“ too) — or null.
 *  Items of one marker are one level: „–“ under „•“ is another. */
export function markerOf(line: string): string | null {
  const m = BULLET.exec(line)?.[0].trim();
  return !m ? null : /^\d/.test(m) ? "1." : /^[a-z]/.test(m) ? "a." : m.charAt(0);
}

/** A bullet glyph at a line's start (the intake writes „- “). */
export const BULLET_START = /^[-•▪◦‣●○■□·∙*▸►▶➢◆◇❖✓✔–—]/;
/** A lead-in: a line ending „:“ (a bullet too). */
export const leadIn = (line: string) => /:\s*$/.test(line);
/** A label that heads a list: ≥ 3 words, no sentence punctuation („Beispiele für die Lagemaße“). */
export const listLabel = (line: string) => isLabel(line.replace(BULLET_START, "").trim()) && line.trim().split(/\s+/).length >= 3;

/** A short label line: ≤ 6 words, no sentence punctuation. */
export const isLabel = (line: string) => line.split(/\s+/).length <= 6 && !/[.,;:!?]/.test(line);
/** A heading label (P9b Must 3b): ≤ 4 words, a capital or digit first, no sentence punctuation, no
 *  parenthesis — „Varianz“, „Weitere Annahmen“; never a list line such as „Mittelwert (M) der Werte“.
 *  [P9f, Must 4c] A letter in it: a line of numbers alone („5“, an axis tick) never heads. */
export const headingLabel = (line: string) => line.split(/\s+/).length <= 4 && /^[\p{Lu}\d]/u.test(line) && !/[.,;:!?()[\]]/.test(line) && /\p{L}/u.test(line);
/** A lower-case lead (P9d, Should 7): 2–4 words, no function word, no parenthesis or sentence punctuation
 *  but a closing „:“, a capitalised noun last — „weitere erworbene Ursachen“, never „messen die Breite“,
 *  „hängen vom Umfang ab“ or „fünf Prozent“ after „Alpha von“ (`headingWalk` asks what stands above). */
export function lowerLeadShape(line: string): boolean {
  const bare = line.replace(/:\s*$/, "").trim(), words = bare.split(/\s+/);
  return /^\p{Ll}/u.test(bare) && words.length >= 2 && words.length <= 4 && !/[.,;:!?()[\]]/.test(bare)
    && /^\p{Lu}/u.test(words[words.length - 1]) && !words.some((w) => RUN_ON_WORDS.has(normalizeDe(w)));
}
/** A list item with a closing parenthetical, read without it: „Infektionen (HIV)“ → „Infektionen“. */
export const withoutParenthetical = (line: string) => line.replace(/\s*\([^()]*\)\s*$/, "").trim();
/** [P9f review] A line that opens with a value: a number, after a comparison sign or not („> 450.000/μl“, „< 0,5“). */
export const VALUE_LINE = /^[<>≤≥=~≈±]?\s*\d/;
/** A noun phrase: after its first word only capitalised words, numbers and function words
 *  („Synthese im Datensatz“, „Quadrierte Abweichungen“) — no verb or adjective of a claim. */
export const nounPhrase = (line: string) => line.split(/\s+/).slice(1).every((w) => /^[\p{Lu}\d]/u.test(w) || RUN_ON_WORDS.has(normalizeDe(w)));
/** A line opens a sentence with a subject of its own („Der Median …“, „The mean …“). */
export const OWN_SUBJECT = /^(?:der|die|das|ein|eine|einer|eines|einem|einen|dieser|diese|dieses|es|er|sie|man|the|a|an|this|these|those|it|they)\s/i;
/** The lead of a definition or label line: ≤ 4 words (no parenthesis) before „ = “ or „: “, the rest after it. */
const LEAD = /^([^=:()]{1,60}?)\s*(=|:)\s*(\S.*)$/;

/** A line's lead („Mittelwert“ of „Mittelwert = Summe durch n“, „Frauen“ of „Frauen: 4,2“) and its
 *  separator, or null (bullet stripped). */
export function leadOf(line: string): { lead: string; sep: string; rest: string } | null {
  const m = LEAD.exec(line);
  return m && m[1].trim().split(/\s+/).length <= 4 ? { lead: m[1].trim(), sep: m[2], rest: m[3].trim() } : null;
}

/** Does this line name its own subject (a label above it heads nothing): an article or pronoun
 *  first, or a capitalised sentence ending in a full stop („Reagiert empfindlich auf Ausreißer.“)? */
export const ownsSubject = (line: string) => OWN_SUBJECT.test(line) || (/^\p{Lu}/u.test(line) && /[.!?]$/.test(line) && !leadOf(line));

/** [2026-10-19] A line that opens with a negation states a claim, never a name („Keine Einigkeit über …“). */
const NEGATED = /^(?:kein|keine|keinem|keinen|keiner|keines|nicht|no|not)\s/i;

/**
 * [2026-10-19] The line that heads line `s0` as its bullet's parent, or -1 (`concept-page-lines.ts › headingWalk`): the slide
 * reader writes every bullet level as „- “ (`concept-slide-text.ts › boxLines` keeps no indent; the Entwicklungspsychologie deck
 * prints level 1 at x 47.9 pt, level 2 at 64.2 pt), so a parent reads as a sibling. By structure, with hard bars:
 *   - an arrow line without a glyph („→ …“, „=> …“): the bullet right over it (past its wrapped rests, `rest`; no lead-in), only
 *     where its block pairs bullets and arrows — another arrow there hangs under a bullet of its own; one arrow after a list
 *     may sum the list up and heads nothing;
 *   - a bulleted statement — longer than a label (> LABEL_LINE_WORDS words), no lead-in, no capitalised lead „Term: …“, no
 *     subject of its own —: the bulleted label over its run of statements, a noun phrase (capitalised, no article second: never
 *     „- Senkt die …“; or an adjective before its noun, `lowerLeadShape`: „- passive Genotyp-Umwelt Passung“, never „- bindet
 *     Sauerstoff“), no open end, no negation first, not opening as the statement below it does (parallel siblings), under no
 *     bulleted label (else it is one of a list of names).
 * `open(j)`: the walk may read line j (floor, title).
 */
export function bulletParent(printed: readonly string[], s0: number, rest: (j: number) => boolean, open: (j: number) => boolean): number {
  const raw = printed.map((l) => l.replace(BULLET_START, "").trim()), bullet = (j: number) => j >= 0 && BULLET_START.test(printed[j]);
  const arrow = (j: number) => j >= 0 && j < raw.length && !bullet(j) && /^[-=]>/.test(normalizeDe(raw[j]));
  const over = (a: number) => { let j = a - 1; while (j > 0 && rest(j)) j--; return bullet(j) && open(j) && !leadIn(printed[j]) ? j : -1; };
  if (arrow(s0)) {
    const up = over(s0), inBlock = (j: number) => j >= 0 && j < raw.length && open(j) && (bullet(j) || rest(j) || arrow(j));
    let lo = s0, hi = s0;
    while (inBlock(lo - 1)) lo--;
    while (inBlock(hi + 1)) hi++;
    return up >= 0 && raw.some((_, a) => a >= lo && a <= hi && a !== s0 && arrow(a) && over(a) >= 0 && over(a) !== up) ? up : -1;
  }
  const said = (j: number) => bullet(j) && raw[j].split(/\s+/).length > LABEL_LINE_WORDS && !leadIn(printed[j])
    && !/^\p{Lu}/u.test(leadOf(raw[j])?.lead ?? "") && !ownsSubject(raw[j]);
  const label = (j: number) => bullet(j) && isLabel(raw[j]), first = (j: number) => normalizeDe(raw[j]).split(" ")[0];
  const named = (t: string) => !NEGATED.test(t) && ((/^\p{Lu}/u.test(t) && nounPhrase(t) && !/^\S+\s(?:die|das|den|dem|eine?[mnrs]?|sich)\s/i.test(t))
    || (lowerLeadShape(t) && /^\p{Ll}+e[mnrs]?\s/u.test(t)));
  if (!said(s0)) return -1;
  let up = s0 - 1;
  while (up >= 0 && open(up) && (said(up) || rest(up))) up--;
  const end = normalizeDe(raw[up] ?? "").split(" ").pop() ?? "";
  return open(up) && label(up) && named(raw[up]) && !RUN_ON_WORDS.has(end) && !/[-‐]$/.test(raw[up]) && said(up + 1) && first(up) !== first(up + 1)
    && !label(up - 1) ? up : -1;
}
