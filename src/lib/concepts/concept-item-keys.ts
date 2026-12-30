// What else names a reverse key or a table cell (P9e, the third live run's Should 1 and Coulds 1 and 3): a noun
// the fact prints, a cell restated on another slide, the terms of a unit's slide titles, a cell's column and label.
// [P9f] A printed noun may stand after any word of its line or follow its printed adjective, in a transcript too.
// [P9g] Or alone on a transcript's line, or coordinated with a printed noun (the fifth live run's R12, R3).
// [P9h3] A key's short name in its numbered frame, and a list heading that names no key (the eighth live run's L5, L38).
/**
 * The third live run retired reverse cues whose key code called no term although the fact prints it as a noun
 * („Erythrozyten + Thrombozyten: haben keinen Zellkern“ → „Zellkern“, `printedNoun`), and whose blind check named
 * the same answer in another spelling: the p25 table restating the p20 cell („Anti-A und Anti-B“ for „Agglutinin
 * A+B“, `restatesCell`) and the slide title of the key's own slide („Immundefekte“ over „Immundefizienz“,
 * `slideTitleTerms`; „Hämatopoese“ for „Blutbildung“ once the picture page stays). Its AB0 core mixed the antibodies
 * of one group with the antigens of the others and read „Blutgruppe A Antigen A Antigen“: a core asks ONE column
 * of a table (`oneColumn`), a cell shows as „Blutgruppe A: Antigen A“ (`cellLabel`).
 *
 * Who reads them: `concept-item-terms.ts › keyTermIssues` (the printed noun), `team-item-keys.ts › reverseKey`
 * (restated cells and slide titles as page forms of the key), `team-items-reads.ts › coreFactsOf` (one column),
 * `concept-item-core-cues.ts › coreAskOf` and the drafts' elements (a cell's column and label), `team-item-keys.ts ›
 * reverseKey` (a frame's short name, a list heading). Pure; raw strings in.
 */
// SECTIONS (grep "^// §"):
//   §1 printed nouns · §2 restated cells · §3 slide titles · §4 cells · §5 a numbered frame's short name, a list heading
import { numberedForms } from "@/lib/concepts/concept-keyed-grade";
import { STOPWORDS } from "@/lib/concepts/concept-lexicon";
import { numberedFrame } from "@/lib/concepts/concept-numbered-frame";
import { hasNegation, normalizeDe, numbersOf, tokensOf } from "@/lib/concepts/concept-normalize";
import { IMAGE_TEXT_MARK } from "@/lib/concepts/concept-anchor";

/** A slot's text; "-" is the authors' "nothing here" (`concept-item-checks.ts › slotText`). */
const slot = (s: string | null | undefined): string => { const t = (s ?? "").replace(/\s+/g, " ").trim(); return t === "-" ? "" : t; };
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// §1 printed nouns

/** A printed noun has at least this many letters. */
const NOUN_MIN = 4;
/** RELATIONs that only say what SUBJECT is: the noun after them characterises it („Punktschätzungen sind
 *  Näherungen“), never names a thing of its own. Normalised. */
const COPULA = /^(?:ist|sind|war|waren|sei|wird|werden|wurde|wurden|bleibt|bleiben|gilt als|gelten als)$/;

/** A noun's shape: a capital first, a lower-case letter in it („Anti-B“, never „AIDS“). */
const NOUN_SHAPE = /^\p{Lu}[\p{L}-]*\p{Ll}[\p{L}-]*$/u;
/** A word printed as a modifier, never as a noun: lower-case, or a hyphen compound ending in a lower-case part („AIDS-definierende“). */
const printedModifier = (w: string) => /^[\p{L}\d-]+$/u.test(w) && (/^\p{Ll}/u.test(w) || /-\p{Ll}\p{L}*$/u.test(w));
/** [P9h5, X9] The brackets and quotes that may stand right around a printed noun as its word boundary: each opening mark with its
 *  closing ones („(…)“, „[…]“, „„…“ or „„…”“, „"…"“, „‚…‘“ or „‚…’“). */
const WRAPS: readonly (readonly [string, string])[] = [["(", ")"], ["[", "]"], ["„", "“”"], ['"', '"'], ["‚", "‘’"]];
/** A pattern for the key `at` bare or wrapped in one pair of `WRAPS`. */
const wrapped = (at: string) => `(?:${at}|${WRAPS.map(([o, c]) => `${escaped(o)}${at}[${escaped(c)}]`).join("|")})`;
/** Any opening mark of `WRAPS`, at most one, before a coordinated noun („„Faktor-A“ und „Faktor-B““). */
const OPENING = `[${WRAPS.map(([o]) => escaped(o)).join("")}]?`;

/**
 * Is a key a noun its fact prints (P9e Should 1 (d)): a single capitalised word of ≥ 4 letters, no acronym, no
 * function word, the object of its RELATION, not a copula's predicate („haben keinen Zellkern“ → „Zellkern“; „sind
 * nur Näherungen“ stays a slide phrase), standing in the anchor after another word of its line — German capitalises
 * a word there only when it is a noun. [P9f, the fourth live run's R13, R29] That word may be any word, a capital
 * or a numeral too („Typ I Mastzelle“), and a noun after its printed adjective is one with it („AIDS-definierende
 * Malignome: Kaposi-Sarkom, …“; never „Zytotoxische Reaktion“, whose first word may be capitalised as the line's
 * start); `pages` adds the transcripts of the fact's pages (their lines after `IMAGE_TEXT_MARK`). [P9g, the fifth
 * live run's R12, R3] A single noun may also stand alone on a transcript's line — a figure's label („Thymus“ in a
 * diagram) — or before „und“/„oder“ and a printed noun it is coordinated with („Anti-A und Anti-B“ in a table cell).
 * Never at a slide line's start alone, never in English, where capitals are no sign. [P9h5, X9] One bracket or quote right before
 * the key and its closing one right after are its word boundary in all three (`WRAPS`): run 11's p15 transcript prints „Körper
 * verharrt im Zustand der Bereitstellung (Sympathikusaktivierung)“, and the reverse keys „Sympathikusaktivierung“ (R2) and
 * „Parasympathikusaktivierung“ (R3) died key_not_term, two clear wrong retirements; a bracket holding more than the key, or a phrase
 * of more than two words, still prints none.
 */
export function printedNoun(key: string, fact: { anchor: string; relation?: string; pages?: readonly string[] }, language?: string): boolean {
  const words = slot(key).split(" ");
  const head = words.at(-1) ?? "";
  if (language === "english" || words.length > 2 || !NOUN_SHAPE.test(head) || head.replace(/[^\p{L}]/gu, "").length < NOUN_MIN) return false;
  if ((words.length === 2 && !printedModifier(words[0])) || words.some((w) => STOPWORDS.has(normalizeDe(w))) || COPULA.test(normalizeDe(slot(fact.relation)))) return false;
  const one = words.length === 1, at = wrapped(words.map(escaped).join("[ \\t]+"));
  const printed = new RegExp(`${one ? "[\\p{L}\\d][ \\t]+" : "(?<![\\p{L}\\d-])"}${at}(?![\\p{L}\\d-])`, "u");
  const coordinated = new RegExp(`(?<![\\p{L}\\d-])${at}[ \\t]+(?:und|oder|sowie|bzw\\.)[ \\t]+${OPENING}([\\p{L}\\d-]+)`, "gu");
  const transcripts = (fact.pages ?? []).flatMap((p) => (p.includes(IMAGE_TEXT_MARK) ? [p.slice(p.indexOf(IMAGE_TEXT_MARK))] : []));
  const alone = new RegExp(`^[ \\t]*${at}[ \\t]*$`, "mu");
  return [fact.anchor, ...transcripts].some((t) => printed.test(t) || (one && [...t.matchAll(coordinated)].some((m) => NOUN_SHAPE.test(m[1]))))
    || (one && transcripts.some((t) => alone.test(t)));
}

// §2 restated cells

/** A table cell's fact as the restatement test reads it. */
export interface CellFact { id: string; conceptId: string; page: number; keySlot: string; subject: string; value: string }
/** The letter codes a VALUE names: capitals of one or two letters standing alone („Agglutinin A+B“ → A, B;
 *  „Anti-A und Anti-B“ → A, B). Sorted, each once. */
export function cellMarks(value: string): string[] {
  return [...new Set([...slot(value).matchAll(/(?<![\p{L}\d])\p{Lu}{1,2}(?![\p{L}\d])/gu)].map((m) => m[0]))].sort();
}
/**
 * Does `other` restate the cell `key` keys on another slide (P9e Should 1 (a))? Both of one unit, both keyed by
 * VALUE, on two pages, with one SUBJECT, VALUEs naming the same letter codes (`cellMarks`, at least one) and
 * neither negated — the p25 row „Blutgruppe 0 | Antikörper im Blut | Anti-A und Anti-B“ restates p20's
 * „Blutgruppe 0 | Agglutinin A+B“, never „Blutgruppe 0 | Antigen | keines“.
 */
export function restatesCell(key: CellFact, other: CellFact): boolean {
  if (other.id === key.id || other.conceptId !== key.conceptId || other.page === key.page || key.keySlot !== "value" || other.keySlot !== "value") return false;
  if (normalizeDe(slot(key.subject)) !== normalizeDe(slot(other.subject))) return false;
  const a = cellMarks(key.value), b = cellMarks(other.value);
  return a.length > 0 && a.join(" ") === b.join(" ") && !hasNegation(normalizeDe(key.value)) && !hasNegation(normalizeDe(other.value));
}

// §3 slide titles

/** A title term has at most this many words. */
const TITLE_TERM_WORDS = 2;
/** The stored title spans at most this many of the page's first lines (a transcript prints „Blut:“ ⏎ „- Grundlagen“). */
const TITLE_LINES = 3;
/** The words a slide heading uses for its role, never for a term (review P9E-COR-2: „Beispiel“, „Übung“ became accepted
 *  answers to a unit's reverse cue). Normalised. */
const HEADING_WORDS: ReadonlySet<string> = new Set([
  "beispiel", "beispiele", "fallbeispiel", "fallbeispiele", "uebung", "uebungen", "uebungsaufgabe", "uebungsaufgaben", "aufgabe", "aufgaben",
  "zusammenfassung", "definition", "definitionen", "literatur", "quellen", "quelle", "fazit", "fragen", "frage", "kontrollfragen", "einleitung",
  "einfuehrung", "ueberblick", "uebersicht", "gliederung", "inhalt", "inhalte", "agenda", "wiederholung", "rueckblick", "lernziele", "diskussion",
  "ausblick", "anhang", "grundlagen", "hintergrund", "methode", "methoden", "ergebnisse", "anwendung", "anwendungen", "exkurs", "merke", "hinweis",
  "hinweise", "abbildung", "tabelle", "vertiefung", "organisatorisches",
  "example", "examples", "exercise", "exercises", "task", "tasks", "summary", "definitions", "literature", "references", "sources", "conclusion",
  "conclusions", "questions", "question", "introduction", "overview", "outline", "contents", "recap", "review", "objectives", "discussion",
  "outlook", "appendix", "background", "basics", "methods", "results", "application", "applications", "note", "notes", "figure", "table",
]);
/** One or two words, letters and hyphens only, no function word, not a heading word alone: a name, never a heading phrase. */
const isTerm = (s: string) => {
  const words = s.split(" ").filter(Boolean);
  return words.length >= 1 && words.length <= TITLE_TERM_WORDS && words.every((w) => /^\p{L}[\p{L}-]*$/u.test(w) && !STOPWORDS.has(normalizeDe(w)))
    && !(words.length === 1 && HEADING_WORDS.has(normalizeDe(words[0])));
};
/** The term a „<Kopf> der/des/von <Term>“ phrase is about („Stammbaum der Hämatopoese“ → „Hämatopoese“), or null. */
const complementOf = (s: string) => { const m = /^\p{L}[\p{L}-]*\s+(?:der|des|von|vom|of)\s+(.+)$/iu.exec(s); return m && isTerm(m[1]) ? m[1] : null; };

/**
 * The terms a slide's title names (P9e Could 1): the title itself when it is a term (≤ 2 words, no separator, no
 * digit: „Immundefekte“), or the complement of a „<Kopf> der <Term>“ title; when the stored title is no such
 * thing (the running header filled it: „Blut: - Grundlagen“), the complement of a title the first body lines
 * after it print, one line wrapped into the next („Stammbaum“ ⏎ „der Hämatopoese“ → „Hämatopoese“; a picture
 * mark line „[aus Bild gelesen]“ skipped). Never a body line alone („Definition“ under a title is a heading),
 * never a title cut from the running header („Grundlagen“ of „Blut, Immunologie, Allergien – Grundlagen“), never a
 * heading word alone („Beispiel“, „Übung“, „Zusammenfassung“: `HEADING_WORDS`).
 */
export function slideTitleTerms(title: string, text: string): string[] {
  const t = slot(title);
  const lines = text.split("\n").map(slot).filter((l) => l && !/^\[[^\]]*\]$/.test(l));
  const head = lines[0] ?? "";
  if (head !== t && normalizeDe(head).includes(normalizeDe(t))) return [];
  if (isTerm(t)) return [t];
  const own = complementOf(t);
  if (own) return [own];
  let at = -1;
  for (let i = 0, seen = ""; i < Math.min(TITLE_LINES, lines.length) && at < 0; i++) {
    seen = `${seen} ${lines[i]}`.trim();
    if (normalizeDe(seen) === normalizeDe(t)) at = i;
  }
  const [first, next] = at >= 0 ? lines.slice(at + 1, at + 3) : [];
  if (!first) return [];
  const term = complementOf(next && /^\p{Ll}/u.test(next) ? `${first} ${next}` : first);
  return term ? [term] : [];
}

// §4 cells

/** The cell separator of a transcribed or extracted table row's anchor. */
const CELL = " | ";
/** Words that say a cell holds nothing („kein Agglutinin“, „keines“). Normalised. */
const EMPTY_CELL = /^(?:kein\w*|no|none)$/;

/** A table cell's column (its anchor printed with „ | “): its RELATION when that has a word („Antigen“), else its
 *  VALUE's first noun past „kein“ („Agglutinin A+B“, „kein Agglutinin“ → „Agglutinin“). Raw; null for no cell. */
export function cellColumn(f: { relation: string; value: string; anchor: string }): string | null {
  if (!f.anchor.includes(CELL)) return null;
  const relation = slot(f.relation);
  if (/\p{L}{2}/u.test(relation)) return relation.replace(/[:\s]+$/, "");
  return slot(f.value).split(" ").find((w) => /^\p{Lu}\p{Ll}{2}/u.test(w) && !EMPTY_CELL.test(normalizeDe(w))) ?? null;
}

/**
 * A table cell as an item shows it (P9e Could 3): „SUBJECT: RELATION VALUE“ without the column word the VALUE
 * repeats („Blutgruppe A | Antigen | A Antigen“ → „Blutgruppe A: Antigen A“), „SUBJECT – RELATION: VALUE“ when it
 * repeats none, „SUBJECT: VALUE“ without a RELATION. Null for a fact that is no cell (its own text stands).
 */
export function cellLabel(f: { subject: string; relation: string; value: string; anchor: string }): string | null {
  if (!f.anchor.includes(CELL)) return null;
  const subject = slot(f.subject), relation = slot(f.relation).replace(/[:\s]+$/, ""), value = slot(f.value);
  if (!/\p{L}{2}/u.test(relation)) return `${subject}: ${value}`;
  const column = new Set(tokensOf(normalizeDe(relation)));
  const words = value.split(" ");
  const rest = words.filter((w) => !column.has(normalizeDe(w).replace(/[^a-z0-9-]/g, "")));
  return rest.length < words.length ? `${subject}: ${relation} ${rest.join(" ")}`.trim() : `${subject} – ${relation}: ${value}`;
}

/**
 * A core facet's facts as ONE column of a table (P9e Could 3): when its cells (`cellColumn`) span ≥ 2 columns,
 * only the cells of the column that covers the most rows (distinct SUBJECTs; a tie keeps the column of the
 * earlier fact, the T1-first order the caller sorts by), with every fact that is no cell — the AB0 core asked the
 * antibodies of group 0 beside the antigens of A, B and AB. Order kept.
 */
export function oneColumn<T extends { subject: string; relation: string; value: string; anchor: string }>(facts: readonly T[]): T[] {
  const keyOf = (f: T) => { const c = cellColumn(f); return c ? normalizeDe(c) : null; };
  const columns = [...new Set(facts.flatMap((f) => keyOf(f) ?? []))];
  if (columns.length < 2) return [...facts];
  const rows = (c: string) => new Set(facts.filter((f) => keyOf(f) === c).map((f) => normalizeDe(slot(f.subject)))).size;
  const best = columns.reduce((a, b) => (rows(b) > rows(a) ? b : a));
  return facts.filter((f) => { const k = keyOf(f); return k === null || k === best; });
}

// §5 a numbered frame's short name, a list heading (P9h3)

/**
 * [P9h3, R3] A reverse key's short name in its numbered frame (`concept-keyed-grade.ts › numberedForms`) when one of `peers`
 * (its set's members, the module's terms) writes the same frame with another number („Typ-II-Allergie“ beside the key
 * „Typ-I-Allergie“): its head with its number as the label writes it („Typ I“). Run 8's Kern reverse L5 („Welche
 * immunologische Reaktionsform wird als anaphylaktische Reaktion bzw. Sofortreaktion bezeichnet?“) graded „Typ I“ and
 * „Typ-I-Reaktion“ no match. A spelling with a number the label does not print („Typ 1“) is no form — a cue's „1“ would
 * leak it —; the matcher reads both spellings and the frame's tail or the cue's class beside them
 * (`concept-match-frames.ts › framesKey`). None outside a frame („Faktor-V-Leiden“ alone).
 */
export function frameShortNames(label: string, peers: readonly string[]): string[] {
  const peer = peers.find((p) => numberedFrame([label, p]) !== null), printed = new Set(numbersOf(normalizeDe(label)));
  return peer ? numberedForms([label, peer])[0].filter((x) => numbersOf(normalizeDe(x)).every((n) => printed.has(n))) : [];
}

/** [P9h3, R3] The part nouns a list heading ends in („Blutbestandteile“). „Komponenten“ and „Anteile“ are no such heading:
 *  statistics names terms so („Hauptkomponenten“, „Varianzkomponenten“, „Varianzanteil“). Normalised. */
const PART_HEADS: readonly string[] = ["bestandteil", "bestandteile"];
/**
 * [P9h3, R3] Is a SUBJECT a list heading — ending in a part noun (`PART_HEADS`) over a VALUE that lists ≥ 2 parts? Run 8's
 * L38 keyed p5's „Blutbestandteile: Blutplasma und Zellen“ under „Wie lautet die Sammelbezeichnung für Plasma und zelluläre
 * Anteile des Kreislaufs?“, and the natural „Blut“ (and „Bestandteile des Blutes“) graded wrong: a heading names the parts
 * of a whole, and the whole answers a cue that lists them. Such a SUBJECT is no reverse key (`team-item-keys.ts ›
 * reverseKey`'s `key_not_term`, which no re-author fixes: `team-item-acceptance.ts › redoFixes`); the fact keeps its
 * forward card. Parts are things — each ends in a capitalised noun or a number („Blutplasma und Zellen“) —, so a property
 * („Testbestandteile: kurz und verständlich“) heads no list; German nouns are the sign, so an English deck keeps its key. A
 * kind or cause heading („Blutgruppen“, „Ursachen …“) stays a key: its compound may be the term itself.
 */
export function listHeading(subject: string, value: string): boolean {
  const last = tokensOf(normalizeDe(slot(subject))).pop() ?? "";
  const parts = slot(value).split(/\s*(?:[,;+]|\s(?:und|sowie)\s)\s*/i).filter((x) => /\p{L}/u.test(x));
  return PART_HEADS.some((h) => last.endsWith(h)) && parts.length >= 2 && parts.every((x) => /^[\p{Lu}\d]/u.test(x.split(/\s+/).pop() ?? ""));
}
