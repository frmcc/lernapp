/**
 * [P9h4, SYS-3] Where a fact sits on its slide, for the blind item check (`team-items-context.ts › sectionLine`, `› factSectionOf`):
 * the section heading over its anchor (`sectionOf`, attached to each fact by `team-items-reads.ts › factsWhere`) and the facet word
 * its anchor opens with (`anchorLead`). Run 9: p49's transcript printed „Definition“ over three lines and „Folge“ over „- zu
 * geringe Transportkapazität für Sauerstoff“; the CONTEXT showed that line as „Anämien: zu geringe …“ beside „Definition · Anämien
 * — …“, and the check called it a fourth definition line twice (R25, R33: the Anämien Kern's core item, both answers complete).
 * R30 („… zur klinischen Relevanz …“, p14's „Klinische Relevanz:“) and R19 („Krebserkrankungen“, p57's „Definition
 * („Lymphdrüsenkrebs“)“) retired off the context for words only a heading held. The walk is the anchor checks' cousin
 * (`concept-anchor.ts › nearestHeading`, which supplies a SUBJECT's words and so takes definition lines, a lead-in's subject or a
 * topic line), stricter by design: a wrong section would mislead the check, an unknown one leaves the line as it was.
 * [P9h5, SYS10-5] Run 10 (Statistik I): the text pages p26–p28 gave their facts only the slide title, so R9 and R11 („… im
 * Experiment“) retired off the context while p28's list head „Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei
 * ⏎ Experimenten)“ printed the word — a text page's anchor now takes the nearest list head over its bullet run (`listHeadOver`,
 * `headText`); and p23's transcript, a flowchart of boxes, filed „5. Operationalisierung“ under „bei explorativer Forschung“ (F18)
 * and „10. Implikation für die Theorie“ under the step „Interpretation“ (F22) — a transcript's heading now needs its mark (a „:“
 * line labels only its next line or the bullet run below it, a section word heads only a bullet line), and a list item, a label
 * in a run of labels, is never a heading.
 *
 * Pure: raw strings in, `normalizeDe` here; the page's lines as `concept-page-lines.ts` reads them.
 */
import { RUN_ON_WORDS } from "@/lib/concepts/concept-cover";
import { normalizeDe, stripQuotes, tokensOf } from "@/lib/concepts/concept-normalize";
import { lineSpan, markIndex, pageLines } from "@/lib/concepts/concept-page-lines";
// [P9h5 review, RULES-5] the page model's bullet pattern, shared with its running lines (`runningLinesOf`)
import { BULLET } from "@/lib/concepts/concept-page-model";

/** How far the walk reads up from an anchor's first line (lines). */
const SECTION_WALK = 16;
/** A lead-in heading („Klinische Relevanz:“, „Hinweise … für vermehrtes Auftreten bei:“): at most this many words before its
 *  colon (asides off); a lower-case one („krankhafter Überschuss:“) at most `LOWER_LEAD_IN_WORDS`. */
const LEAD_IN_WORDS = 6;
const LOWER_LEAD_IN_WORDS = 3;
/** A bare label heading („Definition“, „Folge“, „Diagnostik“): at most this many words, a closing aside off. */
const LABEL_WORDS = 4;
/** A facet word an anchor opens with („Folgen: …“, „Klinische Relevanz: …“): at most this many words. */
const FACET_WORDS = 4;
/** [P9h5, SYS10-5] A list head over a text page's bullet run (`headText`): at most this many words once its asides are off (p28's
 *  „Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)“ counts eight)… */
const HEAD_WORDS = 12;
/** […] wrapped over at most this many lines (p28's „(bei ⏎ Experimenten)“). */
const HEAD_LINES = 3;
/** A lead line „W: …“ or „W = …“ (a run's item: „Form: flach“, „ALL = …“), never a block's head; its lead. */
const LEAD = /^([^:=]{1,60}?)\s*[:=]\s*\S/;
/** A table row's cells („Anteil [%] | Serumalbumin 3,5 - 5,0 | 55“). */
const TABLE_ROW = /\s\|\s/;
/** [P9h5] A word whose dots mark an abbreviation („vs.“, „z.B.“, „Nr.“, „II.“), never a sentence's end. */
const ABBREVIATION = /^(?:\p{L}{1,4}\.)+$/u;
/** [P9h5] An inflected adjective's ending („klassischen“, „nächsten“): before a capitalised noun the word is an attribute. Normalised. */
const ATTRIBUTE_END = /(?:e|en|em|er|es)$/;
/** [P9h5] A noun compound under a lower-case letter symbol („t-Tests“, „p-Wert“, „z-Transformation“). */
const NOUN_COMPOUND = /^\p{Ll}{1,3}-\p{Lu}/u;
/** [P9h5] Number words a heading's noun phrase holds lower-case („Zwei Varianten des t-Tests für zwei Stichproben“). Normalised. */
const NUMBER_WORDS: ReadonlySet<string> = new Set(["zwei", "drei", "vier", "fuenf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwoelf",
  "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]);
/** First words of a bare label that heads a slide section without a colon or a bullet below it, and of a section heading that
 *  names a „:“ fact's VALUE (`facetHeading`). Normalised, DE and EN: p57's „Definition („Lymphdrüsenkrebs“)“ over its unbulleted
 *  line, p62's „Definition“, p49's „Folge“. */
const SECTION_WORDS: ReadonlySet<string> = new Set([
  "definition", "definitionen", "begriff", "begriffe", "folge", "folgen", "ursache", "ursachen", "aetiologie", "pathogenese", "pathophysiologie",
  "symptom", "symptome", "symptomatik", "leitsymptome", "klinik", "diagnose", "diagnostik", "differentialdiagnose", "differenzialdiagnose",
  "therapie", "behandlung", "prognose", "verlauf", "komplikationen", "prophylaxe", "praevention", "epidemiologie", "haeufigkeit", "haeufigkeiten",
  "praevalenz", "inzidenz", "vorkommen", "risikofaktoren", "merkmale", "kennzeichen", "eigenschaften", "beispiel", "beispiele", "voraussetzungen",
  "annahmen", "vorteile", "nachteile", "kritik", "grenzen", "ziel", "ziele", "aufgabe", "aufgaben", "funktion", "funktionen", "formel", "berechnung",
  "interpretation", "anwendung", "bedeutung", "einteilung", "klassifikation", "formen", "arten", "typen", "abgrenzung", "zusammenfassung", "fazit",
  "merke", "entstehung", "ablauf", "vorgehen", "ergebnis", "ergebnisse", "befund", "befunde",
  "definitions", "consequence", "consequences", "cause", "causes", "aetiology", "etiology", "pathogenesis", "symptoms", "diagnosis", "diagnostics",
  "therapy", "treatment", "prognosis", "course", "complications", "prophylaxis", "prevention", "epidemiology", "frequency", "prevalence", "incidence",
  "features", "characteristics", "properties", "example", "examples", "assumptions", "prerequisites", "advantages", "disadvantages", "criticism",
  "limitations", "aim", "aims", "goal", "goals", "function", "functions", "formula", "calculation", "application", "classification", "types",
  "forms", "summary", "procedure", "result", "results", "findings",
]);
/** Leads that cite or point rather than name a facet or a section („Quelle: …“, „Abbildung: …“). Normalised, dot off. */
const CITATION_LEADS: ReadonlySet<string> = new Set(["quelle", "quellen", "source", "sources", "abbildung", "abb", "figure", "fig", "grafik", "literatur", "literature", "vgl", "siehe", "see", "cf"]);

const bulletOff = (line: string) => line.replace(BULLET, "").trim();
const wordsOf = (s: string) => s.split(/\s+/).filter(Boolean);
/** Does a line run on into the next — a hyphen or a comma last, or a function word (`RUN_ON_WORDS`: „Erythrozyten werden mit ⏎
 *  Testseren …“)? Then the next line is its rest, never a heading. */
const endsOpen = (line: string | undefined) => line !== undefined && (/[-‐,]$/.test(line.trim()) || RUN_ON_WORDS.has(normalizeDe(line).split(" ").pop() ?? ""));
const citation = (label: string) => CITATION_LEADS.has(normalizeDe(wordsOf(label)[0] ?? "").replace(/\.$/, ""));
/** A lead line whose lead is a phrase of ≥ 2 words, a letter first: a sub-heading with its matter on its line (p21's „Unterschied
 *  zu AB0-System: …“ under „Definition“, p65's „AIDS-definierende Malignome: …“ after „Infektionen:“) — no heading above it is
 *  read as its section, nor past it. */
const subHeading = (line: string) => { const m = LEAD.exec(bulletOff(line)); return !!m && /^\p{L}/u.test(m[1]) && wordsOf(m[1]).length >= 2; };
/** [P9h5] How many brackets a line leaves open (p28's „… im Forschungsprozess (bei“: one). */
const opens = (s: string) => (s.match(/[([]/g)?.length ?? 0) - (s.match(/[)\]]/g)?.length ?? 0);
/** [P9h5] A sentence's run-on end: its last word lower-case („… ist das zentrale ⏎ Anliegen der Psychologie“). */
const RUN_ON_END = /(?:^|\s)\p{Ll}\S*\p{L}$/u;
/** [P9h5] Is line `i` surely the wrapped rest of the bullet line above it — that line ends open (`endsOpen`: Statistik I p27's
 *  „§ manifest: … Herzfrequenz, ⏎ Schulnoten, Einkommen)“)? The walk then reads past it as past a lower-case rest. */
const restOfBullet = (raw: readonly string[], i: number) => i > 0 && BULLET.test(raw[i - 1]) && endsOpen(raw[i - 1]);
/** [P9h5] Or perhaps: that bullet line ends on a lower-case word (p25's „… ist das zentrale ⏎ Anliegen der Psychologie“, also a
 *  clause's verb). An anchor's own line under it stays read as its rest, as P9h4 read it; a walk still stops there. */
const mayContinueBullet = (raw: readonly string[], i: number) => restOfBullet(raw, i) || (i > 0 && BULLET.test(raw[i - 1]) && RUN_ON_END.test(raw[i - 1]));
/** [P9h5] A footnote line („*PET: Positronen-“, „*Posttraumatische Belastungsstörung …“): its star heads no bullet run. */
const FOOTNOTE = /^\*+\S/;
/** [P9h5] Does line `prev` wrap into `next` within one block: a bracket left open, an open end, `next` opening lower-case or with
 *  „(“, or `prev` a sentence whose last word is lower-case (`labelHeading`'s run-on test)? */
const wrapsInto = (prev: string, next: string) => opens(prev) > 0 || endsOpen(prev) || /^[(\p{Ll}]/u.test(next) || RUN_ON_END.test(prev);

/** [P9h5 review, COR-2] A label that is one section word alone („Definition“, „Interpretation“): `labelHeading`'s first case. */
const loneSection = (line: string) => { const w = labelWords(line); return !!w && w.length === 1 && SECTION_WORDS.has(normalizeDe(w[0])); };

/** A lead-in heading's label, colon off, or null: a whole line ending „:“ (a bullet off), ≤ `LEAD_IN_WORDS` words before it, its
 *  asides off („Hinweise/Assoziationen (keine Kausalität!) für vermehrtes Auftreten bei:“ counts five), a letter first, no
 *  sentence punctuation, „=“ or other colon; a lower-case one an adjective before its capitalised noun (2–3 words: „krankhafter
 *  Überschuss:“, never „richtet:“), and no wrapped line's rest (`endsOpen` above it); never a claim opening with a
 *  number (p21's „15% sind negativ:“) or a citation („Quelle:“). */
function leadInLabel(line: string, above: string | undefined): string | null {
  const t = bulletOff(line);
  if (!/:\s*$/.test(t)) return null;
  const label = t.replace(/\s*:\s*$/, "").trim(), bare = label.replace(/\s*[([][^()[\]]*[)\]]/g, " ").replace(/\s+/g, " ").trim(), w = wordsOf(bare);
  if (!w.length || w.length > LEAD_IN_WORDS || !/^\p{L}/u.test(bare) || /[.,;:!?=]/.test(bare) || citation(bare)) return null;
  if (!/^\p{Ll}/u.test(bare)) return label;
  return w.length >= 2 && w.length <= LOWER_LEAD_IN_WORDS && /^\p{Lu}/u.test(w[w.length - 1]) && !endsOpen(above) ? label : null;
}

/** A label's words — no bullet, ≤ `LABEL_WORDS` words once a closing aside and a question mark are off, a capital first, no
 *  punctuation and no bracket left (never Statistik's wrapped „(bei ⏎ Experimenten)“) — or null. */
function labelWords(line: string): string[] | null {
  const bare = line.replace(/\s*[([][^()[\]]*[)\]]\s*$/, "").replace(/\s*\?$/, "").trim(), w = wordsOf(bare);
  return !BULLET.test(line) && w.length && w.length <= LABEL_WORDS && /^\p{Lu}/u.test(bare) && !/[.,;:!?=()[\]]/.test(bare) ? w : null;
}
/** A bare label heading as printed, or null: a label (`labelWords`) that is no wrapped line's rest (p23's „Erythrozyten werden
 *  mit ⏎ Testseren in Kontakt gebracht“) and no citation; either one section word alone („Definition („Lymphdrüsenkrebs“)“,
 *  „Folge“ — never p10's „Entstehung aus Stammzellen“) or a list's head: a bullet line below it, and above it no bullet (p45's
 *  „- Asthma weniger häufig bei jüngeren ⏎ Geschwistern ⏎ - …“ continues one) and no sentence that runs on lower-case
 *  (Psychosomatik's „… durch Ärzt*innen und psychologische ⏎ Psychotherapeut*innen ( Gleichstellung )“). [P9h5, SYS10-5] In a
 *  transcript (`read`) a section word heads only a bullet line below it (p49's „Folge ⏎ - zu geringe …“; never run 10's p23 box
 *  „Interpretation ⏎ Implikation für die Theorie“); on a slide's own text never as an item of a run of labels (`item`). */
function labelHeading(line: string, above: string | undefined, below: string | undefined, read = false, item = false): string | null {
  const w = labelWords(line);
  if (!w || endsOpen(above) || citation(w.join(" "))) return null;
  const overBullet = below !== undefined && BULLET.test(below);
  if (w.length === 1 && SECTION_WORDS.has(normalizeDe(w[0]))) return (read ? overBullet : !item) ? line : null;
  return overBullet && !(above !== undefined && (BULLET.test(above) || /(?:^|\s)\p{Ll}\S*\p{L}$/u.test(above))) ? line : null;
}

/** Does line `i` head the run below it — unbulleted, capitalised, no lead line, over an unbulleted line that opens lower-case
 *  (p9's „Leukozyten besitzen Zellkern“ over „nutzen Blut für kurze Zeit als“)? Past it lies another block. */
function headsRun(raw: readonly string[], i: number): boolean {
  const below = raw[i + 1];
  return !BULLET.test(raw[i]) && /^\p{Lu}/u.test(raw[i]) && !LEAD.test(raw[i]) && below !== undefined && !BULLET.test(below) && /^\p{Ll}/u.test(below);
}
/** Is line `i` an unbulleted capitalised line right under a bullet line, no lead line: a wrapped item's rest or a label of a
 *  figure's run (p49's „- Ikterus ⏎ Haut ⏎ - Blässe“)? Its section is not readable past it. */
function afterBullet(raw: readonly string[], i: number): boolean {
  return i > 0 && BULLET.test(raw[i - 1]) && !BULLET.test(raw[i]) && /^\p{Lu}/u.test(raw[i]) && !LEAD.test(raw[i]);
}

/**
 * [P9h5, SYS10-5] A block of lines over a bullet run read as a heading, colon off, or null: ≤ `HEAD_WORDS` words once its asides
 * are off, a capital or a digit first, its brackets closed, outside its asides no comma (P9h4's „Lagemaße wie Mittelwert, ⏎ Median
 * und Modus“ stays a sentence's rest), „;“, „!“, „?“, „=“, „|“ or inner colon, a dot only in an abbreviation, no open end, no
 * citation; without a closing colon (a lead-in) a noun phrase — each lower-case word a function word (`RUN_ON_WORDS`), a number
 * word, a symbol's compound („t-Tests“) or an inflected attribute before a capitalised word: p26's „Möglichkeiten der Ausprägungen
 * von Variablen“, p28's „Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)“; never a sentence
 * („Die Varianz misst die Streuung“) or a claim („ABO-System und Rhesussystem am wichtigsten“).
 */
function headText(block: string): string | null {
  const t = block.replace(/\s+/g, " ").trim(), lead = /:\s*$/.test(t), body = t.replace(/\s*:\s*$/, "");
  let bare = body;
  for (let k = 0; k < 2; k++) bare = bare.replace(/\s*[([][^()[\]]*[)\]]/g, " ");
  bare = bare.replace(/\s+/g, " ").trim();
  const w = wordsOf(bare);
  if (!w.length || w.length > HEAD_WORDS || opens(body) !== 0 || !/^[\p{Lu}\d]/u.test(bare) || /[,;!?=|:()[\]]/.test(bare)
    || w.some((x) => x.includes(".") && !ABBREVIATION.test(x)) || endsOpen(body) || citation(bare)) return null;
  if (lead) return body;
  const n = w.map((x) => normalizeDe(x).replace(/\.$/, ""));
  const attribute = (k: number): boolean => ATTRIBUTE_END.test(n[k]) && k + 1 < w.length
    && (/^\p{Lu}/u.test(w[k + 1]) || (/^\p{Ll}/u.test(w[k + 1]) && !RUN_ON_WORDS.has(n[k + 1]) && attribute(k + 1)));
  return w.every((x, k) => !/^\p{Ll}/u.test(x) || NOUN_COMPOUND.test(x) || RUN_ON_WORDS.has(n[k]) || NUMBER_WORDS.has(n[k]) || attribute(k)) ? body : null;
}

/**
 * [P9h5, SYS10-5] The list head that line `i` ends when it stands right over a bullet line and is no bullet: its block — `i` and up
 * to `HEAD_LINES` − 1 lines above that wrap into it (`wrapsInto`), never a bullet, the title or past `floor` — with its first line
 * and `headText`'s reading (null: no heading); undefined when `i` heads no bullet run (a footnote's star is none), or the block
 * opens lower-case or as the rest of a bullet line above (`restOfBullet`).
 */
function listHeadOver(raw: readonly string[], i: number, floor: number, onTitle: (i: number) => boolean): { from: number; text: string | null } | undefined {
  if (BULLET.test(raw[i]) || !BULLET.test(raw[i + 1] ?? "") || FOOTNOTE.test(raw[i + 1])) return undefined;
  let k = i;
  while (k - 1 >= floor && i - k + 1 < HEAD_LINES && !BULLET.test(raw[k - 1]) && !onTitle(k - 1) && wrapsInto(raw[k - 1], raw[k])) k--;
  if (!/^[\p{Lu}\d]/u.test(raw[k]) || restOfBullet(raw, k)) return undefined;
  return { from: k, text: headText(raw.slice(k, i + 1).join(" ")) };
}

/**
 * The slide section an anchor sits under on its page, colon off: the anchor's own first line when that is a heading (p57's
 * „Definition („Lymphdrüsenkrebs“)“, p14's „Klinische Relevanz:“; a heading's own fact sits under itself); else the nearest
 * heading walking up from its first line — a lead-in „…:“ (`leadInLabel`), a section word alone or a list's head
 * (`labelHeading`) — past its run's items (bullets, lower-case lines, lead lines, values, long lines) for at most `SECTION_WALK`
 * lines; else, when the walk reaches the page's title (or its first words on a line: a transcript's „Erythrozyten: ⏎ Anämien“),
 * a transcript's mark or the page's top, the page's title. An anchor on a label line under another walks only past its sibling
 * labels and asides. Null — unknown, never „another section“ — when the anchor is a table row (its headings are columns: run 7's
 * p7 „Referenzbereich:“ over „Anteil [%]“), is not on the page, sits on a sub-heading's line (`subHeading`), or the walk meets
 * first a run's head (`headsRun`; only a heading right above it counts), a line under a bullet (`afterBullet`), a label no rule
 * reads (p62's „Angeborene Ursachen“), a sub-heading, the end of a label run, or its own end.
 * [P9h5, SYS10-5] On a slide's own text the nearest list head over the anchor's bullet run (`listHeadOver`) wins over the title and
 * over a heading farther up (run 10's p26–p28: „Möglichkeiten der Ausprägungen von Variablen“, „Zwei Möglichkeiten der
 * Beobachtbarkeit von Variablen“, „Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)“ where
 * P9h4 gave „VARIABLEN IN DER PSYCHOLOGIE“); one `headText` reads as no heading leaves them as they were, and no stop is lifted
 * but a bullet's wrapped rest (`restOfBullet`). In a transcript a „:“ line labels only its next line or the bullet run right below
 * it, else the walk ends unknown (p23's „bei explorativer Forschung: ⏎ Forschungsfrage ⏎ Operationalisierung“, F18), and a section
 * word heads only a bullet line (F22). A section word in a run of labels (a label above it, a label or the end below it, not the
 * title) beside another lone section word is an item of a list of sections, never a heading („Gliederung ⏎ Definition ⏎
 * Interpretation ⏎ Berechnung“: a heading heads content, not the next heading) — [P9h5 review, COR-2] a section word over its
 * content keeps heading it: „Varianz ⏎ Definition ⏎ Mittlere quadrierte Abweichung …“, „Standardabweichung ⏎ Definition ⏎ Wurzel aus
 * der Varianz ⏎ Interpretation ⏎ …“ and „Pearson-Korrelation ⏎ Voraussetzungen ⏎ Intervallskalierte Daten“ (P9h4's reading; the
 * part-A rule, any label run, fell back to the slide title, the CONTEXT's loss of SYS-3). An anchor opening on a line right under a
 * bullet it does not continue (`afterBullet`, `mayContinueBullet`; no piece of the title, run 9's p12 „Blut: ⏎ - Grundlagen“) may as
 * well head a new block: unknown, never the head of the run above (Psychosomatik p25's „ICD-10 (International Classification of
 * Diseases)“ under the DSM-5 bullets, which P9h4 filed under „DSM-5-System (…)“; run 9's p49 box „Verdauung“ under „Augen“).
 */
export function sectionOf(anchor: string, page: { text: string; title: string } | null | undefined): string | null {
  if (!page || TABLE_ROW.test(anchor)) return null;
  const { raw, norm } = pageLines(page.text);
  const span = lineSpan(normalizeDe(stripQuotes(anchor)), norm);
  if (!span) return null;
  // The title's line, or its first or last words on a line of their own (a transcript splits „Erythrozyten: ⏎ Anämien“).
  const title = normalizeDe(page.title), onTitle = (i: number) => {
    const t = normalizeDe(bulletOff(raw[i]).replace(/\s*:\s*$/, ""));
    return !!title && !!t && (norm[i] === title || (title.startsWith(t) && /^(?:$|[^a-z0-9])/.test(title.slice(t.length)))
      || (title.endsWith(t) && /(?:^|[^a-z0-9])$/.test(title.slice(0, title.length - t.length))));
  };
  const s0 = span[0], mark = markIndex(raw), read = mark >= 0 && mark < s0, floor = read ? mark + 1 : 0;
  const label = (j: number) => j >= floor && j < raw.length && !onTitle(j) && !!labelWords(raw[j]);
  const section = (j: number) => label(j) && loneSection(raw[j]);
  // `false`: a transcript's lead-in that labels another line — the walk ends unknown.
  const heading = (i: number): string | null | false => {
    if (onTitle(i)) return null;
    const lead = leadInLabel(raw[i], raw[i - 1]);
    if (lead !== null) return !read || i + 1 >= s0 || BULLET.test(raw[i + 1] ?? "") ? lead : false;
    // [P9h5 review, COR-2] an item: in a label run (a label above, a label or the end below) beside another lone section word
    return labelHeading(raw[i], raw[i - 1], raw[i + 1], read, label(i - 1) && (i + 1 >= raw.length || label(i + 1)) && (section(i - 1) || section(i + 1)));
  };
  const text = (h: string) => h.replace(/\s+/g, " ").trim();
  const own = heading(s0);
  if (own) return text(own);
  if (subHeading(raw[s0]) || (afterBullet(raw, s0) && !mayContinueBullet(raw, s0) && !onTitle(s0 - 1))) return null;
  // An anchor on a label line under another label (asides between) is an item of a run of labels („Voraussetzungen:“ ⏎
  // „Normalverteilung“ ⏎ „Varianzhomogenität“): the labels and asides above are its siblings, anything else ends the run unread (p62's „Angeborene
  // Ursachen“ heads labels under a sentence); the first label after other lines walks on (p57's „Hodgkin Lymphome (…)“ under „Klinik:“).
  let up = s0 - 1;
  while (up >= floor && !/^\p{L}/u.test(raw[up])) up--;
  const sibling = !!labelWords(raw[s0]) && up >= floor && !!labelWords(raw[up]);
  let head: { from: number; text: string | null } | undefined;
  const near = (h: string | null) => head?.text ?? h;
  for (let i = s0 - 1, walked = 0; walked < SECTION_WALK; i--, walked++) {
    if (i < floor || onTitle(i)) { const t = text(page.title); return near(t && t !== "-" ? t : null); }
    const h = heading(i);
    if (h === false) return null;
    if (h) return near(text(h));
    if (sibling) { if (labelWords(raw[i]) || !/^\p{L}/u.test(raw[i])) continue; return null; }
    if (!read && !head) head = listHeadOver(raw, i, floor, onTitle);
    // The list head's own lines stop no walk on their shape (p28's „… (bei ⏎ Experimenten)“); a bullet above it still does.
    const inHead = !!head?.text && i >= head.from;
    if ((afterBullet(raw, i) && !restOfBullet(raw, i)) || subHeading(raw[i]) || (!inHead && labelWords(raw[i]))) return null;
    if (!inHead && headsRun(raw, i)) { const above = i - 1 >= floor ? heading(i - 1) : null; return above ? near(text(above)) : null; }
  }
  return null;
}

/** Does a section heading name what a VALUE is — its first word a section word (`SECTION_WORDS`: „Folge“, „Diagnostik“, never
 *  a name like p38's „Anaphylaktische Reaktion“)? */
export const facetHeading = (section: string): boolean => SECTION_WORDS.has(normalizeDe(wordsOf(section)[0] ?? ""));

/** The word an anchor's lead names its VALUE by — „W: …“ on the slide (p22's „Folgen: Gehirnschäden, intrauteriner Tod“, p13's
 *  „Lebensdauer: 5 - 12 Tage“, p14's „Klinische Relevanz: …“) —: ≤ `FACET_WORDS` words, a letter first, no bracket, quote, „=“
 *  or sentence punctuation in it, no function word last (run 8's „Tötung aller T-Zellen, die: …“), no citation; else null. */
export function anchorLead(anchor: string): string | null {
  const m = /^([^=:()[\]„“"«»]{1,60}?)\s*:\s*\S/u.exec(bulletOff(stripQuotes(anchor)));
  const w = m ? m[1].trim() : "", words = wordsOf(w);
  return w && words.length <= FACET_WORDS && /^\p{L}/u.test(w) && !/[.,;!?]/.test(w) && !RUN_ON_WORDS.has(normalizeDe(words[words.length - 1])) && !citation(w) ? w : null;
}

/** Does a phrase share a word with a SUBJECT — the same word, a SUBJECT word's tail or hyphenated part („Prophylaxe“ of run 8's
 *  „Anti-D-Prophylaxe“), or ≥ 6 first letters („Thrombozyten“ of p14's wrapped „krankhafter Mangel an ⏎ Thrombozyten: < 150.000/μl“
 *  for „Thrombozytopenie“, run 7's „Therapiebeginn später:“ for „Therapiebeginn“)? A facet word („Folgen“, „Lebensdauer“) shares
 *  none: a lead that does names or restates the SUBJECT. Normalised. */
export function sharesWord(phrase: string, subject: string): boolean {
  const own = tokensOf(normalizeDe(subject)), mine = tokensOf(normalizeDe(phrase)).filter((t) => t.length >= 3);
  const near = (o: string, t: string) => o === t || (t.length >= 5 && (o.endsWith(t) || o.split("-").includes(t))) || (o.length >= 6 && t.length >= 6 && o.slice(0, 6) === t.slice(0, 6));
  return mine.some((t) => own.some((o) => near(o, t)));
}
