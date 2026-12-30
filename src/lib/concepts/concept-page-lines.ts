/**
 * The line structure of a page's text, for the anchor checks of `concept-anchor.ts` (P9b Must 3b,
 * 5 and decision b): a page's lines raw and normalised and the lines an anchor spans; the shapes a
 * line takes — a lead („X: …“, „X = …“), a lead-in ending „:“, a label, a list label, a wrapped
 * continuation (`runsOnInto`) —; the walk up to an anchor's heading lines (`headingWalk`) and to the
 * head of the list a line stands in (`underListHead`). A page's transcript (`concept-anchor.ts ›
 * applyTranscripts`) is a floor these walks never pass; its mark line is found here (`markIndex`).
 * [P9e, Must 4] The walk also takes the parent line over a run of items (`parentLine`) and the
 * topic line „<Label>: <Term>“ nearest above (`topicLine`). [P9f, Must 4] A short line with a closing
 * parenthetical heads its run (`parenLabel`), a transcript's labels head the labels below them, a line
 * of numbers alone heads nothing, and a transcript's label lines may name what an anchor read there
 * belongs to (`imageLines`). [P9h5b, X7] An item's walk climbs over its sibling items to their label or
 * section line, and the nearest section line („III.“) heads its block (`headingWalk`); the line shapes:
 * `concept-line-shapes.ts`.
 *
 * Pure: raw strings in, `normalizeDe` here.
 */
import { RUN_ON_WORDS } from "@/lib/concepts/concept-cover";
import { normalizeDe, skeletonOf } from "@/lib/concepts/concept-normalize";
import {
  BULLET_START, LABEL_LINE_WORDS, OWN_SUBJECT, SECTION_ALONE, SECTION_NAMED, VALUE_LINE, bulletParent, headingLabel, isLabel, leadIn, leadOf, listLabel,
  lowerLeadShape, markerOf, nounPhrase, ownsSubject, withoutParenthetical,
} from "@/lib/concepts/concept-line-shapes";
import { BULLET } from "@/lib/concepts/concept-page-model";

// SECTIONS (grep "^// §"):
//   §1 Lines and shapes · §2 The heading walk, a list's head, a transcript's labels

// §1 Lines and shapes

/** The line that opens a page's transcript in its text and table rows (`concept-anchor.ts ›
 *  IMAGE_TEXT_MARK`, P9b decision b; P9d Must 6). */
const IMAGE_MARK_LINE = /^\s*\[\s*aus Bild gelesen\s*\]\s*$/i;
/** The index of a transcript's mark among these lines (a page's text or its `tableText` rows), -1 when none. */
export const markIndex = (lines: readonly string[]): number => lines.findIndex((l) => IMAGE_MARK_LINE.test(l));

/** The page's non-empty lines, raw and normalised (aligned). */
export function pageLines(text: string): { raw: string[]; norm: string[] } {
  const raw = (text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  const kept = raw.map((l) => ({ l, n: normalizeDe(l) })).filter((x) => x.n);
  return { raw: kept.map((x) => x.l), norm: kept.map((x) => x.n) };
}

/** Which lines an anchor spans (its normalised phrase, else its skeleton), first and last; null: not on the page. */
export function lineSpan(anchorNorm: string, lines: string[]): [number, number] | null {
  const find = (parts: string[], needle: string, sep: string): [number, number] | null => {
    if (!needle) return null;
    const starts: number[] = [];
    let flat = "";
    for (const p of parts) {
      starts.push(flat.length);
      flat += p + sep;
    }
    const at = flat.indexOf(needle);
    if (at < 0) return null;
    const lineAt = (pos: number) => starts.filter((s) => s <= pos).length - 1;
    return [lineAt(at), lineAt(at + needle.length - 1)];
  };
  return find(lines, anchorNorm, " ") ?? find(lines.map(skeletonOf), skeletonOf(anchorNorm), "");
}

/** A list item as the page intake writes it („- “ bullets, „1. “, „a) “). */
export const LIST_ITEM = /^(?:[-•▪◦‣●○■□·∙*▸►▶➢◆◇❖✓✔–—]\s|\d{1,2}[.)]\s|[a-z][.)]\s)/;

/** Does line `prev` run on into `next` — a wrapped line of prose: `prev` ends in a hyphen, a comma
 *  or a word like „des“, or `next` opens lower-case or with „(“? Raw lines in. */
export function runsOnInto(prev: string, next: string): boolean {
  const p = prev.replace(BULLET_START, "").trim(), n = next.trim();
  if (!p || !n || LIST_ITEM.test(n)) return false;
  if (/[-‐,]$/.test(p) || /^[(\p{Ll}]/u.test(n)) return true;
  const last = normalizeDe(p).split(" ").pop() ?? "";
  return RUN_ON_WORDS.has(last);
}

/** [P9f, Must 4a] A line whose only extra is a closing parenthetical: a heading label before it, whatever the
 *  aside's length — „Verminderung der Thrombozytenzahl (Thrombozytopenie)“, „Konfidenzintervall (KI, 95 %)“. */
const parenLabel = (line: string) => withoutParenthetical(line) !== line && headingLabel(withoutParenthetical(line));

// §2 The heading walk, a list's head, a transcript's labels

/** How far the walk goes up (lines). */
const HEADING_WALK = 8;
/** A lead-in's subject after its colon: at most this many words („wichtigster Wert: Median“). */
const LEAD_SUBJECT_WORDS = 3;
/** A complete item a lower-case lead may follow: at most this many words (P9d, Should 7). */
const COMPLETE_ITEM_WORDS = 6;
/** A parent line over a run of items: at most this many characters (P9e, Must 4). */
const PARENT_MAX_CHARS = 100;
/** A topic line's label and its term: at most this many words each (P9e, Must 4). */
const TOPIC_WORDS = 3;
/** A quoted label over a bare lead-in wraps over at most this many lines (P9g, Should 2). */
const QUOTED_LABEL_LINES = 3;
/** A label's opening and closing quotation marks (German „…“, English “…”, guillemets, plain). */
const QUOTE_OPEN = /^[„“"«‚‘']/;
const QUOTE_CLOSE = /[“”"»‘’']$/;

/** The last word of a line, normalised. */
const lastWord = (line: string) => normalizeDe(line).split(" ").pop() ?? "";
/** A term: ≤ TOPIC_WORDS words, a capital first, no digit, parenthesis or sentence punctuation, a noun
 *  phrase („Rhesus-Unverträglichkeit“, „Konfidenzintervall“). */
const termShape = (s: string) => s.split(/\s+/).length <= TOPIC_WORDS && /^\p{Lu}/u.test(s) && !/[\d.,;:!?()[\]]/.test(s) && nounPhrase(s);
/** A topic line „<Label>: <Term>“: a heading label of ≤ TOPIC_WORDS words before „: “, a term after it
 *  („Klinische Bedeutung: Rhesus-Unverträglichkeit“, „Anwendung: Konfidenzintervall“). Bullet stripped. */
function topicShape(line: string): boolean {
  const l = leadOf(line);
  return !!l && l.sep === ":" && headingLabel(l.lead) && l.lead.split(/\s+/).length <= TOPIC_WORDS && termShape(l.rest);
}

/**
 * The lines that hang under a bullet (a bullet's wrapped rest, or what a bulleted lead-in holds): on
 * a page with bullet glyphs, the lines without one after a bullet, until a line ends a sentence
 * („.“, „!“, „?“) or a line of their own opens a block („Weitere Annahmen:“). „▪ Asthma selten bei
 * jüngeren“ / „Geschwistern“: the second line is no heading, whatever its capital.
 */
function hangingLines(printed: readonly string[]): boolean[] {
  let open = false;
  return printed.map((line) => {
    if (BULLET_START.test(line)) {
      open = !/[.!?]$/.test(line);
      return false;
    }
    const hangs = open && !leadIn(line);
    if (!hangs || /[.!?]$/.test(line)) open = false;
    return hangs;
  });
}

/**
 * The heading lines above line `s0` (`concept-anchor.ts › nearestHeading` holds the rules; an item
 * of a predicate list reaches its lead-in, `predicateHead`), nearest first: `printed` and `norm` are `pageLines`; `startsLine` — the anchor starts its line (a label
 * heads only such an anchor); `title` — the page title, normalised; `floor` — the lowest line the
 * walk may read (above it: the page's own text when `s0` stands in a transcript). [P9d, Should 7]
 * A lower-case lead after a complete item and over a bare item is a label, never that item's wrapped
 * rest („Störungen der T-Zellen“ ⏎ „weitere erworbene Ursachen“ ⏎ „Krebserkrankungen“); over a
 * predicate or a formula it describes the term above it and runs on as before (review P9D-COR-3:
 * „Median“ ⏎ „robuste Lageschätzung“ ⏎ „teilt die geordnete Reihe …“ keeps „Median“). A line at the
 * anchor's list level is never returned (`midList`: „Mangelernährung“ over „Infektionen (HIV)“ is an item).
 * [P9e, Must 4] Two more heads, both found by structure:
 *   - the parent line: the line directly above the anchor's run of items (short lines of their own,
 *     no lead, no sentence) that ends its own clause and holds an inner one — „Regressionsanalyse,
 *     immer mit Residuenplot“ over „Prüfung der Normalverteilung“ ⏎ „Prüfung der Homoskedastizität“,
 *     „akute Phase (30%): 1 - 6 Wochen danach“ over „grippeähnliche Symptome“ — is their heading, then
 *     the chain of lead-ins above it; before, the item above an item was taken as its label;
 *   - the topic line: the nearest „<Label>: <Term>“ line above (`topicShape`; no lead line „X: …“
 *     beside it) heads every line below it up to the title, past the walk's 8 lines — „Klinische
 *     Bedeutung: X“ over a paragraph, a „Folgen: …“ line and „Prophylaxe:“. It comes last.
 * [P9f, Must 4a] Two layouts the fourth run lost seven facts to:
 *   - a short line whose only extra is a closing parenthetical (`parenLabel`) heads the run below it,
 *     whatever its length (the 80-character skip does not apply) — „Abnormer Anstieg der
 *     Thrombozytenzahl (Thrombozythämie …)“ over „> 450.000/μl“. Such a line may as well be an item
 *     with its aside („Verzerrung durch Stichprobenwahl (Selektionsbias)“ under the label „Fehlerquellen
 *     der Messung“), so over an item it closes nothing: the walk goes on and every such line up to the
 *     first other heading is one more, nearest first (`checkSlots` takes the one that covers the SUBJECT,
 *     the verifier confirms it). [P9f review] Over a value line („> 450.000/μl“, `VALUE_LINE`) it heads a run
 *     of its own and closes the walk as a lead-in does: a line above it heads an earlier run („Abnormer
 *     Anstieg …“ over „> 450.000/μl“ never heads „< 150.000/μl“ under „Verminderung …“). Over a bare item it
 *     is an item of a list itself („Median der Abweichungen (MAD, robust)“ over „Quartilsabstand“) and
 *     heads nothing;
 *   - on a transcript (`floor` > 0) a label over a label heads it: a figure's text has no lead-ins and
 *     no indents, so every label of the anchor's run up to its first other line is a heading, nearest
 *     first („Akutes HIV-Syndrom“ over „Starke Virenverbreitung“ over „Befall lymphatischer Organe“).
 * [P9g, Should 2] A lead-in without a word of its own („=:“) is named by the quoted label right over it,
 * wrapped over up to QUOTED_LABEL_LINES lines (`quotedOver`): „„Grading und“ ⏎ „staging““ ⏎ „=:“ heads
 * „Histologie (Referenz!) und …“ as „Grading und staging“ (run 5 dropped it, slot_word_missing).
 * [P9h5b, X7] Run 11 (Psychosomatik) dropped four correct facts as slot_word_missing:subject under headings the
 * walk missed (seen in runs 4, 5, 7, 8, 10, 11): p25's „1991 von WHO entwickelt …“ (ICD-10) under „ICD-10
 * (International Classification of Diseases)“, read as the rest of the bullet above it; p25's „bevorzugter
 * Gebrauch …“ (DSM-5), mid-line on a bullet under „DSM-5-System (…)“; p47's Herzneurose criteria, „Herzneurose:“
 * hidden by „… Frauen auf“ (a run-on word); p35's „Häufig lange Krankheitsgeschichte …“ nine lines under „III.“ ⏎
 * „Somatoforme autonome Funktionsstörungen (…)“. So:
 *   - the climb: from the anchor's item (its first line a list item, `BULLET`, or the wrapped rest of one) past the
 *     items of its marker and their wrapped rests (`runsOnInto`), the first other line heads the run when it is a
 *     label ending „:“ („Herzneurose:“, „X :“, an item's lead-in too), a section line, or a heading label with or
 *     without a closing parenthetical that is no wrapped rest (the line above it ends on no lower-case word, it runs
 *     on into no line below), whether or not the anchor starts its line, past the walk's 8 lines; it never passes the
 *     title, the floor or that line, and an earlier head of the walk keeps its place („Lebensdauer: 120 Tage“ over
 *     bullets on Hämoglobin heads nothing);
 *   - a capitalised label ending „:“ (≤ 6 words) is never a wrapped rest (`capLead`), and past the block's own short
 *     lead-in one like it with lines of its own between them heads a sibling block, no parent (`siblingLead`:
 *     „Varianz:“ ⏎ … ⏎ „Standardabweichung:“; „Broken-Heart-Syndrom:“ ⏎ … ⏎ „Herzneurose:“);
 *   - the nearest section line above („III.“ ⏎ its name, „II. Robuste Maße“) heads the anchor's block up to the
 *     title, never its own line or name (`sectionAt`); it comes last.
 * [2026-10-19] After them a flattened bullet's parent (`concept-line-shapes.ts › bulletParent`, ≤ 8 lines up): it adds a line,
 * never reorders or hides one (where the walk found a head, `heads[0]` and a set's name keep it).
 */
export function headingWalk(printed: readonly string[], norm: readonly string[], s0: number, startsLine: boolean, title: string, floor = 0): string[] {
  const raw = printed.map((l) => l.replace(BULLET_START, "").trim());
  const bulleted = (i: number) => BULLET_START.test(printed[i]);
  const stop = (i: number) => i < floor || norm[i] === title;
  const hanging = hangingLines(printed);
  const runsOn = (i: number) => i > 0 && !stop(i - 1) && !bulleted(i) && !leadIn(printed[i - 1]) && runsOnInto(printed[i - 1], printed[i]);
  // A complete item: a short line of its own, neither a wrapped rest nor running on, nor a lead-in.
  const complete = (j: number) => j >= 0 && !stop(j) && !hanging[j] && !runsOn(j) && !leadIn(printed[j]) && !/[-‐,]$/.test(raw[j])
    && raw[j].split(/\s+/).length <= COMPLETE_ITEM_WORDS && !RUN_ON_WORDS.has(normalizeDe(raw[j]).split(" ").pop() ?? "");
  // A bare item: a heading-shaped noun phrase, a closing parenthetical aside („Infektionen (HIV)“).
  const bareItem = (j: number) => j < raw.length && headingLabel(withoutParenthetical(raw[j]));
  const lowerLabel = (i: number) => !bulleted(i) && lowerLeadShape(raw[i]) && complete(i - 1) && bareItem(i + 1);
  // [P9h5b, X7] A capitalised label ending „:“ is never a wrapped rest („… Frauen auf“ ⏎ „Herzneurose:“).
  const capLead = (i: number) => !bulleted(i) && leadIn(printed[i]) && /^[\p{Lu}\d]/u.test(raw[i]) && raw[i].replace(/:\s*$/, "").trim().split(/\s+/).length <= LABEL_LINE_WORDS;
  const continuation = (i: number) => hanging[i] || (runsOn(i) && !lowerLabel(i) && !capLead(i));
  const shape = (i: number) => { const l = leadOf(raw[i]); return l ? `${bulleted(i)}${l.sep}` : null; };
  const like = (j: number) => j >= 0 && !stop(j) && !bulleted(j) && headingLabel(raw[j]);
  // [P9f] A line with a closing parenthetical over its run (never over a bare item: then it is one).
  const parenHead = (j: number) => startsLine && !bulleted(j) && !continuation(j) && parenLabel(raw[j]) && j + 1 < raw.length && !bareItem(j + 1);
  // [P9f review] …over a value line: it heads that run, and the lines above it head earlier runs.
  const headsValues = (j: number) => VALUE_LINE.test(raw[j + 1] ?? "");
  // [P9f] A label of the anchor's run on a transcript.
  const runLabel = (j: number) => floor > 0 && startsLine && !bulleted(j) && headingLabel(raw[j]) && !ownsSubject(raw[s0]);
  const head = (j: number) => j >= 0 && (norm[j] === title || (!stop(j) && (leadIn(printed[j]) || lowerLabel(j))));
  // [P9g] The quoted label over a bare lead-in („=:“), quotes off, or null.
  const quotedOver = (i: number): string | null => {
    if (/[\p{L}\d]/u.test(raw[i]) || !QUOTE_CLOSE.test(raw[i - 1] ?? "")) return null;
    for (let j = i - 1; j >= Math.max(0, i - QUOTED_LABEL_LINES) && !stop(j); j--) {
      if (!QUOTE_OPEN.test(raw[j])) continue;
      const label = raw.slice(j, i).join(" ").replace(QUOTE_OPEN, "").replace(QUOTE_CLOSE, "").trim();
      return label && isLabel(label) && !/[„“”"«»]/.test(label) ? label : null;
    }
    return null;
  };
  // Mid-list: over an item with a closing parenthetical, under a like line that follows a like line or a head.
  const midList = (i: number) => headingLabel(withoutParenthetical(raw[i + 1] ?? "")) && like(i - 1) && (like(i - 2) || head(i - 2));
  const label = (i: number) => {
    const below = raw[i + 1] ?? "";
    if (lowerLabel(i)) return startsLine && !ownsSubject(below);
    return !bulleted(i) && headingLabel(raw[i]) && startsLine && !ownsSubject(below) && !(!bulleted(i + 1) && headingLabel(below))
      && !(i > 0 && !stop(i - 1) && (leadIn(printed[i - 1]) || lowerLabel(i - 1))) && !midList(i);
  };
  // A lead-in whose first item opens lower-case heads a list of predicates for its subject
  // („Streuungsmaße:⏎messen die Breite⏎Quadrierte Abweichungen⏎hängen …“): a capitalised noun
  // phrase among its unbulleted items is one more item (German nouns open with a capital), never a
  // label (P9b review); a line with a word of its own after its subject („Mittelwert nutzt alle
  // Werte“) still heads its block. The lead-in's line, or -1.
  const predicateHead = (i: number) => {
    if (!nounPhrase(raw[i])) return -1;
    for (let j = i - 1, walked = 0; j >= 0 && walked < HEADING_WALK && !stop(j); j--, walked++) {
      if (leadIn(printed[j])) return j + 1 < i && !bulleted(j + 1) && /^\p{Ll}/u.test(raw[j + 1]) ? j : -1;
      if (bulleted(j) || /[.!?]$/.test(raw[j]) || ownsSubject(raw[j])) return -1;
    }
    return -1;
  };

  // [P9e] An item of a run under a parent line: a short line of its own — no lead, no lead-in, no
  // sentence, no wrapped rest, no cut-off end, and above the anchor no bare label over a lower-case line
  // (`labelOver`: „Nachteile“ over „soziale Erwünschtheit“ heads its run, review P9E-COR-5). The parent:
  // the line above the run that ends its own clause and holds an inner one („…, immer mit …“, „… (30%):
  // 1 - 6 Wochen …“), itself no item.
  const labelOver = (j: number) => { const w = raw[j].split(/\s+/); return j !== s0 && headingLabel(raw[j]) && w.length <= 2 && w.every((x) => /^[\p{Lu}\d]/u.test(x)) && /^\p{Ll}/u.test(raw[j + 1] ?? ""); };
  const item = (j: number) => j >= 0 && !stop(j) && !hanging[j] && !leadIn(printed[j]) && !leadOf(raw[j]) && !/[.!?,;‐-]$/.test(raw[j])
    && raw[j].split(/\s+/).length <= COMPLETE_ITEM_WORDS && !OWN_SUBJECT.test(raw[j]) && !RUN_ON_WORDS.has(lastWord(raw[j])) && !labelOver(j);
  const parentLine = (j: number) => j >= 0 && !stop(j) && !item(j) && !continuation(j) && raw[j].length <= PARENT_MAX_CHARS
    && !leadIn(printed[j]) && !/[.!?,;‐-]$/.test(raw[j]) && !OWN_SUBJECT.test(raw[j]) && !RUN_ON_WORDS.has(lastWord(raw[j]))
    && /[,;:]\s+\S/.test(raw[j]);
  let top = s0;
  while (item(s0) && item(top - 1)) top--;
  const parent = item(s0) && !shape(s0) && parentLine(top - 1) ? top - 1 : -1;

  // [P9h5b, X7] The climb: the anchor's item (its line, or the item it is the wrapped rest of), past its marker's items and their rests.
  const marker = (j: number) => markerOf(printed[j]);
  const restOf = (j: number) => !marker(j) && runsOn(j) && !lowerLabel(j) && !capLead(j);
  // A line that may run on into the next: a lower-case last word (quotes aside), no sentence end („… vorläufige/vermutete“ ⏎
  // „Antworten auf …“, „… auf eine „seltene““ ⏎ „Diagnose“).
  const openEnd = (j: number) => j >= floor && !stop(j) && !/[.!?:;]$/.test(raw[j]) && /(?:^|\s)[„“"'‚‘(]*\p{Ll}\S*$/u.test(raw[j]);
  // The run's head: a lead-in (an item's too), a section line, or a heading label (a closing parenthetical allowed) that is no rest;
  // never a table row („Reihenfolge | Inhalt“ over its rows).
  const climbHead = (c: number) => {
    const t = printed[c].replace(BULLET, "").trim();
    if (!/\p{L}/u.test(t) || /\s\|\s/.test(t)) return null;
    if (leadIn(printed[c])) return marker(c) || /^[\p{Lu}\d]/u.test(t) ? t : null;
    const label = (headingLabel(t) || parenLabel(t)) && !openEnd(c - 1) && !runsOnInto(printed[c], printed[c + 1] ?? "");
    return !marker(c) && (SECTION_NAMED.test(t) || label) ? t : null;
  };
  let b = s0, climbAt = -1, climbText: string | null = null;
  while (b > floor && restOf(b)) b--;
  const kind = marker(b);
  if (kind && !stop(b)) {
    let c = b - 1;
    while (c >= floor && !stop(c) && ((marker(c) === kind && !leadIn(printed[c])) || restOf(c))) c--;
    climbText = c >= floor && !stop(c) ? climbHead(c) : null;
    if (climbText) climbAt = c;
  }
  // [P9h5b, X7] A short lead-in without brackets („Varianz:“, „Welch-Test :“); past the block's own, one with lines of its own
  // between them heads a sibling block, no parent („Plasmaproteine (s. nächste Folie:“ is no such head).
  const bareLead = (j: number) => {
    const w = printed[j].replace(BULLET, "").replace(/:\s*$/, "").trim();
    return leadIn(printed[j]) && /\p{L}/u.test(w) && !/[()[\]]/.test(w) && w.split(/\s+/).length <= LABEL_LINE_WORDS;
  };
  // [P9h5 review, COR-4] Lines of its own: in its block, up to the next lead-in — a parent lead-in right over a child's („Kennwerte:“ ⏎
  // „Lagemaße:“) has none and still heads the second child's anchor.
  const siblingLead = (i: number, h: number) => {
    const next = printed.findIndex((l, j) => j > i && j < h && leadIn(l));
    return bareLead(i) && marker(i) === marker(h) && printed.slice(i + 1, next < 0 ? h : next).some((l) => !leadIn(l));
  };

  const out: string[] = [];
  const take = (h: string) => { const t = h.replace(/:\s*$/, "").trim(); if (t && !out.includes(t)) out.push(t); };
  // The anchor's run of like lines (or of items under a parent line), and the line directly above it.
  const own = shape(s0);
  let d = parent >= 0 ? parent : s0 - 1;
  while (own && d >= 0 && !stop(d) && shape(d) === own) d--;
  let chainOnly = false, inList = false, headLead = -1;
  for (let i = s0 - 1, walked = 0; i >= 0 && walked < HEADING_WALK && !stop(i); i--, walked++) {
    // A heading label or a section line ends the walk, as `label` does; a lead-in or a parenthetical label opens the chain.
    if (i === climbAt && !chainOnly) {
      take(climbText!);
      if (!leadIn(printed[i]) && !parenLabel(climbText!)) break;
      chainOnly = true; if (bareLead(i)) headLead = i; continue;
    }
    if (i > d) continue;
    if (i === parent) { take(raw[i]); chainOnly = true; continue; }
    const line = raw[i];
    if (!chainOnly && parenHead(i)) { take(line); chainOnly = headsValues(i); continue; }
    const skip = line.length > 80 || continuation(i);
    if (!skip && leadIn(printed[i])) {
      if (headLead >= 0 && siblingLead(i, headLead)) continue;
      if (!chainOnly && bareLead(i)) headLead = i;
      take(quotedOver(i) ?? line); chainOnly = true; continue;
    }
    if (chainOnly) continue;
    // Past a list of like lines only the list's own head counts: anything else ends the walk.
    if (skip) { if (inList) break; continue; }
    const lead = leadOf(line);
    if (i === d && lead) { take(line); chainOnly = true; continue; }
    if (lead?.sep === ":" && !/\d/.test(lead.rest) && !/[,;]/.test(lead.rest) && lead.rest.split(/\s+/).length <= LEAD_SUBJECT_WORDS) {
      take(lead.rest);
      chainOnly = true;
      continue;
    }
    if (runLabel(i)) { take(line); inList = true; continue; }
    if (label(i)) {
      const list = lowerLabel(i) ? -1 : predicateHead(i);
      if (list < 0) { take(line); break; }
      walked += i - list - 1;
      i = list + 1;
      continue;
    }
    // A like line of the list („Median“ / „Modus“ over „Mittelwert“): walk on to the list's head.
    if (!bulleted(i) && headingLabel(line)) { inList = true; continue; }
    if (inList) break;
  }
  // [P9h5b, X7] The climb's head past the walk's 8 lines, when the walk found none.
  if (climbText && !out.length) take(climbText);
  // [P9e] The topic line nearest above heads the anchor's block up to the title (beside a lead line
  // „X: …“ it is one of a run of siblings, no topic).
  const sibling = (j: number) => j >= 0 && j < raw.length && !stop(j) && !!leadOf(raw[j]);
  for (let i = s0 - 1; i >= 0 && !stop(i); i--) {
    if (!topicShape(raw[i]) || sibling(i - 1) || sibling(i + 1)) continue;
    const term = leadOf(raw[i])?.rest ?? "";
    if (!out.includes(term)) take(raw[i]);
    break;
  }
  // [P9h5b, X7] The section line at `i` and its name: on its line, or below a numeral alone, wrapped while a line ends open
  // („… der Bewegung und“ ⏎ „Sinnesempfindung (…)“), up to QUOTED_LABEL_LINES lines; `end` its last line.
  const sectionAt = (i: number): { text: string; end: number } | null => {
    if (SECTION_NAMED.test(raw[i])) return { text: raw[i], end: i };
    if (!SECTION_ALONE.test(raw[i])) return null;
    let end = i + 1;
    if (end >= raw.length || marker(end) || !/^[\p{Lu}\d„"]/u.test(raw[end])) return { text: "", end: i };
    while (end + 1 < raw.length && end - i < QUOTED_LABEL_LINES && !marker(end + 1) && (/[-‐,/]$/.test(raw[end]) || RUN_ON_WORDS.has(lastWord(raw[end])))) end++;
    return { text: raw.slice(i + 1, end + 1).join(" "), end };
  };
  // [P9h5b, X7] The nearest section line above heads the anchor's block up to the title: never its own line or name; it comes last.
  for (let i = s0; i >= 0 && !stop(i); i--) {
    const sec = sectionAt(i);
    if (!sec) continue;
    if (sec.end < s0) take(sec.text);
    break;
  }
  // [2026-10-19] A flattened bullet's parent, after every other head.
  const up = bulletParent(printed, s0, restOf, (j) => j >= floor && !stop(j));
  if (up >= 0 && s0 - up <= HEADING_WALK) take(raw[up]);
  return out;
}

/**
 * Do the lines above line `s0` make it an item of a list (`concept-anchor.ts › fragmentAnchor`,
 * P9b Must 5)? Walking up past short lines (≤ `maxWords` normalised words) like it, the first other
 * line is a lead-in „…:“ or a list label (≥ 3 words, no sentence punctuation). The page title, a
 * longer line or the `floor` ends the walk: no list.
 */
export function underListHead(printed: readonly string[], norm: readonly string[], s0: number, title: string, maxWords: number, floor = 0): boolean {
  for (let i = s0 - 1; i >= floor; i--) {
    if (norm[i] === title) return false;
    if (leadIn(printed[i]) || listLabel(printed[i])) return true;
    if (norm[i].split(" ").filter((w) => /[a-z0-9%]/.test(w)).length > maxWords) return false;
  }
  return false;
}

/**
 * [P9f, Must 4c] The lines of a page's transcript that may name what an anchor read there belongs to
 * (`concept-anchor.ts › checkSlots`, a soft `subject_from_heading`): a chart's legend or label line
 * („Eisenmangelanämie“ beside its bars) names the values below it wherever the transcript writes it, so
 * the walk up from the anchor (`headingWalk`) may not reach it. When the anchor's first line stands after
 * the transcript's mark: the transcript's other label lines (≤ 6 words, no sentence punctuation, a letter
 * in them — a line of numbers alone never heads), normalised, nearest first; else none.
 */
export function imageLines(text: string, anchorNorm: string): string[] {
  const { raw, norm } = pageLines(text);
  const mark = markIndex(raw), span = mark >= 0 ? lineSpan(anchorNorm, norm) : null;
  if (!span || span[0] <= mark) return [];
  return norm.map((n, i) => ({ n, i, far: i < span[0] ? span[0] - i : i - span[1] }))
    .filter(({ i, far }) => i > mark && far > 0 && isLabel(raw[i]) && /\p{L}/u.test(raw[i]))
    .sort((x, y) => x.far - y.far || x.i - y.i).map((x) => x.n);
}
