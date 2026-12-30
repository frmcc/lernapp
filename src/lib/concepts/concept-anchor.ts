/**
 * Holds the model to the slides (docs/concepts-knowledge.md „Quellenbindung (Code-Prüfungen)“, book
 * §5.2.2, D62): `locateAnchor` finds a builder's verbatim ANCHOR and assigns the page code trusts;
 * `checkSlots` proves the slots say only what the anchor says; `nameLexicon` collects the upload's
 * author groups; `framedAnchor` flags a myth, a criticism or a question (K-R2); `contrastClash`
 * spots a minimal-pair swap. Every reason rejects the fact except the soft `direction_ambiguous`
 * and `table_unconfirmed` (the verifier decides; never code-teachable: the reducer marks the fact
 * `risk`, which `concept-facts.ts › isTeachable` reads).
 *
 * A match below `exact` must still be the page's words (P4 review C01, C02): a skeleton or table
 * row match starts and ends on word edges and prints the anchor's numbers, signs, comparison
 * operators and arrows (`concept-normalize.ts › signalKey`), and a page-break match is cut on
 * whole words — so the slot checks against the anchor hold for the page span it matched.
 * `quoteOnPage` holds a verifier's quote to the same rule; `fragmentAnchor` tells a figure's
 * stitched labels from a bullet on a slide that also shows a picture. The slot checks' word rules:
 * `concept-cover.ts`; cell anchors: `concept-anchor-cells.ts`.
 *
 * [P9b] A page's transcript (decision b) stands in its text after IMAGE_TEXT_MARK
 * (`applyTranscripts`); an anchor found only there is `fromImage`, and a miss says why
 * (`locateAnchorOrMiss`; the search: `concept-anchor-locate.ts`; the line shapes and the walks:
 * `concept-page-lines.ts`). [P9d Must 6] Its „a | b“ rows also stand in `tableText` after the
 * mark, so a transcribed table anchors cell-wise, `fromImage` too.
 *
 * Pure: word lists and the normaliser; raw strings in, normalised here once. Grading and items
 * import these checks server-side.
 */
// SECTIONS (grep "^// §"):
//   §1 locate · §2 slot checks · §3 names · §4 framing, headings, contrasts · §5 transcripts
import type { AnchorLevel, FactDraft, SubjectFrom } from "@/lib/concepts/concept-facts";
import { ARROW, CAUSAL, CORRELATIONAL, FRAMING_CUES, MODALITY, NEGATION, QUALIFIER } from "@/lib/concepts/concept-lexicon";
import {
  contrastPairs, directionsOf, dropNotOnly, findEntries, hasEntry, hasNegation, hasPhrase, normalizeDe, numbersOf, signalKey, skeletonOf,
  skeletonSpans, stripQuotes, tokensOf, withParts,
} from "@/lib/concepts/concept-normalize";
import {
  EMPTY_COVER, comparisonProblems, coverOf, coverTokens, covered, coveredAsLabel, directionsInScope, hedgeClauses, negationInScope, qualifierInScope,
  relationProblem, systemMissing, tableProblem, thresholdDirections,
} from "@/lib/concepts/concept-cover";
import { locateOrdered, pageViews, phraseAcrossLines } from "@/lib/concepts/concept-anchor-locate";
import { inProse, isCellRow } from "@/lib/concepts/concept-anchor-cells";
import { authorGroupsIn, isEtAl, namePresent, surnameKeys } from "@/lib/concepts/concept-anchor-names";
import { LIST_ITEM, headingWalk, imageLines, lineSpan, markIndex, pageLines, runsOnInto, underListHead } from "@/lib/concepts/concept-page-lines";

export const ANCHOR_MAX_WORDS = 25;
/** Fewer words (1–3, P9b Must 4) only for an anchor that is 1–3 whole consecutive lines of its page
 *  (the first may be entered after an in-line „ - “, „:“ or „;“), unique there, or one whole table
 *  row or whole cells. */
export const ANCHOR_MIN_WORDS = 4;
/** A figure's fragment: a page line of at most this many words that is no list item (the pages'
 *  `figureHeavy` counts the same fragments). */
const FRAGMENT_MAX_WORDS = 3;
/** A quote matches as a skeleton only from this many letters and digits on (a shorter one exactly). */
const QUOTE_SKELETON_MIN = 12;

export interface PageText { sourceId: string; page: number; text: string; tableText: string; figureHeavy: boolean; textless: boolean; title?: string }
/** `row` indexes `tableText.split("\n")` (table_row); `cells`: a cell anchor's logical row
 *  (`cellRowHit`); `ambiguous`: several pages matched, none cited; `fromImage` [P9b]: found only in
 *  the page's transcript (after IMAGE_TEXT_MARK) — anchorKind "image", risk, the pro verifier. */
export interface AnchorHit { sourceId: string; page: number; level: AnchorLevel; row?: number; cells?: string; ambiguous: boolean; fromImage?: true }
/**
 * Why an anchor was not found (P9b Must 4; the drop note `anchor:<reason>`): `too_long` — more than
 * ANCHOR_MAX_WORDS words; `too_short` — no word, or a 1–3-word anchor whose whole lines stand
 * twice or more on a page, so they pin no place; `not_line_aligned` — a 1–3-word anchor that
 * stands on a page only inside a line or across a line's middle; `not_found` — nowhere.
 */
export type AnchorMissReason = "too_short" | "not_line_aligned" | "not_found" | "too_long";
export interface AnchorMiss { miss: AnchorMissReason }
export type SlotReason = "slot_word_missing" | "number_missing" | "direction_mismatch" | "direction_ambiguous" | "negation_missing" | "negation_added"
  | "qualifier_missing" | "causal_upgrade" | "authors_incomplete" | "contrast_clash" | "system_missing" | "table_rows_mixed" | "anchor_question"
  | "table_unconfirmed" | "comparison_mismatch" | "subject_from_heading";
export interface SlotCheck { ok: boolean; teachableByCode: boolean; reasons: { code: SlotReason; detail: string }[] }
/** `names`: normalised surnames; `groups`: author groups as printed, „et al.“ kept as a member. */
export interface NameLexicon { names: ReadonlySet<string>; groups: readonly string[][] }
export interface SlotContext {
  names: NameLexicon; pageText: string; pageTitle: string;
  /** The heading lines above the anchor, nearest first, one per line (`nearestHeading`), or null. */
  heading: string | null;
  /** The located table row (`AnchorHit.row`; a cell anchor's logical row, `AnchorHit.cells`). */
  tableRow?: string;
  /** Its table's header (`concept-anchor-cells.ts › regionHeader`), else the page's first row. */
  tableHeader?: string;
  /** The page's table rows; with them an anchor found in flat text is checked row-wise too. */
  tableText?: string;
}

/** Reasons the verifier settles; every other reason rejects the fact. `subject_from_heading` [P9b
 *  Must 3b]: the SUBJECT stands only in a heading line above the anchor (never the page title).
 *  `slot_word_missing` [owner, 2026-11-06: „der KI vertrauen“]: blind judges found none of its 66 drops in
 *  nine live uploads wrong — a paraphrase or a helpful word; the verifier reads the page instead. */
export const SOFT_SLOT_REASONS: ReadonlySet<SlotReason> = new Set<SlotReason>(["direction_ambiguous", "table_unconfirmed", "subject_from_heading", "slot_word_missing"]);

const wordsOf = (norm: string) => norm.split(" ").filter((w) => /[a-z0-9%↑↓]/.test(w));

/** The anchor's words after normalisation (> ANCHOR_MAX_WORDS: rejected, never cut). */
export function anchorWordCount(anchor: string): number {
  return wordsOf(normalizeDe(stripQuotes(anchor))).length;
}

/** A figure anchor („[Abbildung S. 14: Kurve rechts oben]“): the figure path, never located. */
export function isFigureAnchor(anchor: string): boolean {
  return /^\[\s*(?:abbildung|abb\.|grafik|figure|fig\.)/i.test(stripQuotes(anchor));
}

// §1 locate

/**
 * Finds the anchor: 4–25 words (1–3 only as 1–3 whole consecutive lines, unique on their page — the
 * first line may be entered after an in-line „ - “, „:“ or „;“ —, or as one whole table row or whole
 * cells); the first level with a match wins — `exact` (normalised phrase on word boundaries, also
 * across a page break cut on whole words, first page) → `table_row` (skeleton in ONE row, else cells
 * „A | B“ of one row, `cellRowHit`) → `skeleton` → `fuzzy` (in order within length + 3 tokens, ≥ 90 %
 * matched, ≤ 1 edit in tokens ≥ 6 chars without digits or contrast morphemes). A skeleton or row
 * match counts only on word edges and with the anchor's numbers, signs and operators (`signalKey`).
 * [P9h5, SYS10-4] The cited page first and whole: its own text and table rows, then its transcript
 * and the transcript's rows (`applyTranscripts`: a hit there is `fromImage`); only then ±1 and every
 * page, own texts before transcripts — a unique match wins, of several the first (`ambiguous`); a
 * 1–3-word anchor never leaves a cited page that holds it (`concept-anchor-locate.ts ›
 * locateOrdered`). A miss says why (`AnchorMissReason`).
 */
export function locateAnchorOrMiss(anchor: string, pages: readonly PageText[], cited: { sourceId?: string; page: number }): AnchorHit | AnchorMiss {
  const quoted = stripQuotes(anchor);
  const norm = normalizeDe(quoted);
  const n = wordsOf(norm).length;
  const skel = skeletonOf(norm);
  if (n > ANCHOR_MAX_WORDS) return { miss: "too_long" };
  if (!n || !skel) return { miss: "too_short" };
  return locateOrdered(quoted, norm, n < ANCHOR_MIN_WORDS, skel, pages, cited);
}

/** `locateAnchorOrMiss` without the reason: the hit, or null. */
export function locateAnchor(anchor: string, pages: readonly PageText[], cited: { sourceId?: string; page: number }): AnchorHit | null {
  const r = locateAnchorOrMiss(anchor, pages, cited);
  return "miss" in r ? null : r;
}

// §2 slot checks

const filled = (s: string | null | undefined) => {
  const t = (s ?? "").trim();
  return t === "-" ? "" : normalizeDe(t);
};

/**
 * One fact's slots against its anchor (K-R1…R3): content words of SUBJECT, VALUE, QUALIFIER covered
 * by anchor words (equal, inflected, compound, inside a longer word unless negated or its contrast
 * partner; SUBJECT alone may use the page title, `coveredAsLabel` → `subjectFrom: "title"`, or —
 * P9b Must 3b — the nearest heading line above the anchor that covers all its missing words, or [P9f]
 * for an anchor read from the picture a label line of its transcript (`imageLines`), which adds the
 * soft `subject_from_heading`: the verifier confirms it); RELATION; numbers by value;
 * comparison operators („p < .05“ is not „p > .05“, „μ1 ≠ μ2“ not „μ1 = μ2“); the direction class
 * equal to the anchor's (added, flipped or dropped: mismatch; both classes in the anchor: ambiguous;
 * a threshold comparison „> n“ / „< n“ in the slots carries rise / fall); a negation kept in every
 * clause the slots touch, qualifiers and hedges where they bear on what the slots state (per clause:
 * P9b Must 6, negation P9d Should 3); no causal upgrade; complete author groups; no contrast swap; the clinical system printed; one
 * table row ([P9g] never for prose under a table, `inProse`).
 * `ok` = no hard reason; `teachableByCode` = no reason at all.
 */
export function checkSlots(f: Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system"> & { type?: string }, anchor: string,
  ctx: SlotContext): SlotCheck & { subjectFrom: SubjectFrom } {
  const reasons: { code: SlotReason; detail: string }[] = [];
  const add = (code: SlotReason, detail: string) => {
    if (!reasons.some((r) => r.code === code && r.detail === detail)) reasons.push({ code, detail });
  };
  const raw = stripQuotes(anchor);
  const a = normalizeDe(raw);
  const A = coverOf(a);
  const title = normalizeDe(ctx.pageTitle ?? "");
  const TT = title ? coverOf(title) : EMPTY_COVER;
  const titleNums = new Set(numbersOf(title));
  const heads = (ctx.heading ?? "").split("\n").map((h) => normalizeDe(h)).filter(Boolean);
  const slot = { subject: filled(f.subject), relation: filled(f.relation), value: filled(f.value), qualifier: filled(f.qualifier) };
  const all = [slot.subject, slot.relation, slot.value, slot.qualifier].filter(Boolean).join(" ; ");
  const anchorNums = new Set(numbersOf(a));
  let fromTitle = false;

  // SUBJECT: the anchor, else the title, else ONE heading line covering every word still missing.
  const subjectWords = coverTokens(slot.subject).filter((t) => !covered(t, A));
  const missingWords = subjectWords.filter((t) => !coveredAsLabel(t, TT));
  const subjectNums = numbersOf(slot.subject).filter((num) => !anchorNums.has(num));
  const missingNums = subjectNums.filter((num) => !titleNums.has(num));
  if (missingWords.length < subjectWords.length || missingNums.length < subjectNums.length) fromTitle = true;
  const coversAll = (h: string, words: string[], nums: string[]) => {
    const H = coverOf(h), hn = new Set(numbersOf(h));
    return words.every((t) => coveredAsLabel(t, H)) && nums.every((num) => hn.has(num));
  };
  const pick = (hs: string[]) => (missingWords.length ? hs.find((h) => coversAll(h, missingWords, [])) : hs.find((h) => coversAll(h, [], missingNums)));
  // [P9f, Must 4c] An anchor read from the picture: a label line of its transcript (a legend) heads it too.
  const viaHeading = missingWords.length + missingNums.length ? pick(heads) ?? pick(imageLines(ctx.pageText, a)) ?? null : null;
  if (viaHeading) fromTitle = true;
  const headNums = new Set(viaHeading ? numbersOf(viaHeading) : []);
  const titleNorm = [title, viaHeading ?? heads[0] ?? ""].filter(Boolean).join("\n");
  const T = titleNorm ? coverOf(titleNorm) : EMPTY_COVER;

  if (/\?$/.test(raw)) add("anchor_question", "?");
  for (const name of ["subject", "value", "qualifier"] as const) {
    for (const t of coverTokens(slot[name])) {
      if (covered(t, A)) continue;
      if (name === "subject" && (coveredAsLabel(t, TT) || (viaHeading && missingWords.includes(t)))) continue;
      add("slot_word_missing", `${name}:${t}`);
    }
  }
  const rel = relationProblem(slot.relation, a, A);
  if (rel) add("slot_word_missing", `relation:${rel}`);

  comparisonProblems(all, a).forEach((detail) => add("comparison_mismatch", detail));

  for (const name of ["subject", "relation", "value", "qualifier"] as const) {
    for (const num of numbersOf(slot[name])) {
      if (anchorNums.has(num)) continue;
      if (name === "subject" && (titleNums.has(num) || headNums.has(num))) continue;
      add("number_missing", num);
    }
  }

  // The direction class equals the anchor's (P4 review SPEC-02): a fact may neither add nor flip
  // nor drop it; a title the SUBJECT came from may add its own; a threshold comparison in the
  // slots („> 450“) states a rise, „< 150“ a fall (P9b, Could F15). [P9e] An example drops a direction
  // only in a clause its slots touch (`directionsInScope`): it names instances, never the change.
  const S = coverOf(all);
  const claimed = directionsOf(all);
  if (f.direction !== "none") claimed.add(f.direction);
  const thresholds = thresholdDirections(all);
  const anchorOwn = directionsOf(a);
  const anchorDirs = fromTitle ? directionsOf(`${a} ; ${titleNorm}`) : anchorOwn;
  const shown = [...claimed].join("+") || "none";
  if (anchorOwn.size === 2 || (claimed.size && anchorDirs.size === 2)) add("direction_ambiguous", shown);
  else if ([...claimed].some((d) => !anchorDirs.has(d)) || [...(f.type === "example" ? directionsInScope(a, S) : anchorOwn)].some((d) => !claimed.has(d) && !thresholds.has(d))) {
    add("direction_mismatch", `${shown}≠${[...anchorDirs].join("+") || "none"}`);
  }

  // Negation per clause (P9d, Should 3): any negation in a clause the slots touch (review P9D-COR-1).
  const slotNums = new Set(numbersOf(all));
  const dropped = hasNegation(a) && !hasNegation(all) ? negationInScope(a, S) : null;
  if (dropped !== null) add("negation_missing", dropped);
  if (!hasNegation(a)) {
    const hit = (["relation", "value", "qualifier", "subject"] as const)
      .find((name) => hasNegation(slot[name]) && !(name === "subject" && hasNegation(titleNorm)));
    if (hit) add("negation_added", `${hit}:${findEntries(dropNotOnly(slot[hit]), NEGATION)[0]?.text ?? ""}`);
  }

  // Qualifiers and hedges, clause by clause (P9b Must 6).
  const slotsClean = dropNotOnly(all);
  for (const { clause, before } of hedgeClauses(dropNotOnly(a))) {
    for (const h of findEntries(clause, [...QUALIFIER, ...MODALITY])) {
      if (hasEntry(slotsClean, [h.entry]) || tokensOf(h.text).every((t) => covered(t, S))) continue;
      if (qualifierInScope(clause, h, S, slotNums, before)) add("qualifier_missing", h.text);
    }
  }

  if (hasEntry(all, CAUSAL) && !hasEntry(a, CAUSAL) && (hasEntry(a, CORRELATIONAL) || hasEntry(a, ARROW))) {
    add("causal_upgrade", findEntries(all, CAUSAL)[0].text);
  }

  for (const group of anchorAuthorGroups(raw, ctx.names)) {
    const members = group.filter((m) => !isEtAl(m));
    const inAnchor = members.filter((m) => namePresent(m, A));
    const inSlots = inAnchor.filter((m) => namePresent(m, S));
    if (!inSlots.length) continue;
    const firstOnly = members.length >= 3 || members.length < group.length;
    const missing = firstOnly ? (inAnchor[0] === members[0] && !inSlots.includes(members[0]) ? [members[0]] : []) : inAnchor.filter((m) => !inSlots.includes(m));
    if (missing.length) add("authors_incomplete", missing.join(", "));
  }

  for (const [x, y] of contrastPairs(withParts(tokensOf(all)), A.list)) if (!T.set.has(x)) add("contrast_clash", `${x}/${y}`);

  if (f.system && systemMissing(f.system, a, ctx.pageText)) add("system_missing", f.system);

  const table = tableProblem(slot, a, ctx.tableRow || !inProse(a, ctx.pageText, ctx.tableText ?? "") ? ctx : { ...ctx, tableText: undefined }, T);
  if (table) add(table.code, table.detail);

  // A SUBJECT only a heading line gives: the verifier confirms it (reported when nothing else fails).
  if (viaHeading && reasons.every((r) => SOFT_SLOT_REASONS.has(r.code))) add("subject_from_heading", viaHeading);

  const ok = reasons.every((r) => SOFT_SLOT_REASONS.has(r.code));
  return { ok, teachableByCode: ok && !reasons.length, reasons, subjectFrom: fromTitle ? "title" : "anchor" };
}

// §3 names

/**
 * The upload's author lexicon: citation patterns in every page's text and table rows (and in the
 * Study unit names, where „A & B“ counts without a year; `concept-anchor-names.ts ›
 * authorGroupsIn`). Names are normalised and transliteration-folded; a name in a slot must stand in
 * the fact's ANCHOR, not merely on the page.
 */
export function nameLexicon(pages: readonly PageText[], unitNames: readonly string[] = []): NameLexicon {
  const groups = authorGroupsIn(pages.flatMap((p) => [p.text, p.tableText]), unitNames);
  return { names: new Set(groups.flat().filter((m) => !isEtAl(m)).flatMap(surnameKeys)), groups };
}

/** The lexicon's author groups with a member in this anchor (printed order, „et al.“ kept):
 *  `concept-facts.ts › personsOf` takes them. */
export function anchorAuthorGroups(anchor: string, lexicon: NameLexicon): string[][] {
  const A = coverOf(normalizeDe(stripQuotes(anchor)));
  return lexicon.groups.filter((g) => g.some((m) => !isEtAl(m) && namePresent(m, A))).map((g) => [...g]);
}

// §4 framing, headings, contrasts

/**
 * K-R2: a framing cue (Mythos, früher nahm man an, widerlegt, „Kritik:“, „Frage:“ …) in the
 * anchor, its line, the line before it or the page title → the fact is framed (risk, verifier on
 * pro, never code-teachable).
 */
export function framedAnchor(anchor: string, page: { text: string; title: string }): boolean {
  const a = normalizeDe(stripQuotes(anchor));
  if (hasEntry(a, FRAMING_CUES) || hasEntry(normalizeDe(page.title), FRAMING_CUES)) return true;
  const { norm } = pageLines(page.text);
  const span = lineSpan(a, norm);
  return !!span && norm.slice(Math.max(0, span[0] - 1), span[1] + 1).some((l) => hasEntry(l, FRAMING_CUES));
}

/**
 * Is the anchor stitched from a figure's short fragments (book §5.2.5, P4 review SPEC-01; P9b Must
 * 5)? It holds ≤ 3 words and no digit, comparison sign or parenthesis; every page line it spans
 * holds ≤ 3 words and is no list item (axis labels, the boxes of a diagram); the lines do not read
 * on as wrapped prose (`runsOnInto`); and they are no list under a lead-in „…:“ or a list label:
 * walking up past lines like them, the first other line is neither. A bullet, a sentence, a list
 * line or a wrapped phrase on a slide that also shows a picture is text, and so is an anchor whose
 * lines are not found: false. The page title never heads a list here.
 */
export function fragmentAnchor(anchor: string, page: { text: string; title?: string }): boolean {
  const quoted = stripQuotes(anchor);
  const a = normalizeDe(quoted);
  if (wordsOf(a).length > FRAGMENT_MAX_WORDS || /\d/.test(a) || /[()<>=≤≥≠]/.test(quoted)) return false;
  const { raw, norm } = pageLines(page.text);
  const span = lineSpan(a, norm);
  if (!span) return false;
  for (let i = span[0]; i <= span[1]; i++) {
    if (LIST_ITEM.test(raw[i]) || wordsOf(norm[i]).length > FRAGMENT_MAX_WORDS) return false;
    if (i > span[0] && runsOnInto(raw[i - 1], raw[i])) return false;
  }
  return !underListHead(raw, norm, span[0], normalizeDe(page.title ?? ""), FRAGMENT_MAX_WORDS, floorOf(raw, span[0]));
}

/**
 * Where a verifier's QUOTE stands on one page (P4 review C03): `exact` — a phrase on word boundaries
 * in the page text (its transcript included) or in one table row (the transcript's too), or [P9d
 * Should 3] with a bullet marker written where the page breaks the line (`phraseAcrossLines`) —
 * else `skeleton` — on word edges, ≥ 12 letters and digits, with the quote's numbers, signs and
 * operators (`signalKey`). `row` is the raw table row it stands in (the slot checks' `tableRow`),
 * else null. Any length; never fuzzy.
 */
export function quoteOnPage(quote: string, page: PageText): { level: "exact" | "skeleton"; row: string | null } | null {
  const q = normalizeDe(stripQuotes(quote));
  const skel = skeletonOf(q);
  if (q.length < 3 || !skel) return null;
  const P = pageViews(page);
  const rowAt = (fits: (row: string) => boolean) => {
    const i = P.rows.findIndex((r, k) => { const row = r || P.imageRows[k]; return row.length > 0 && fits(row); });
    return i >= 0 ? P.rawRows[i] : null;
  };
  const exactRow = rowAt((r) => hasPhrase(r, q));
  const view = P.all ?? P.body, text = view.norm;
  if (hasPhrase(text, q) || exactRow !== null || phraseAcrossLines(view, q)) return { level: "exact", row: exactRow };
  if (skel.length < QUOTE_SKELETON_MIN) return null;
  const signals = signalKey(q);
  const faithful = (text: string) => skeletonSpans(text, skel).some((span) => signalKey(span) === signals);
  const skelRow = rowAt(faithful);
  return faithful(text) || skelRow !== null ? { level: "skeleton", row: skelRow } : null;
}

/**
 * The heading lines above an anchor (K-R1's „heading“; P6b finding 3; P9b Must 3b), printed, nearest
 * first, one per line; null when none. The walk goes up from the anchor's first line — at most 8
 * lines, never past the page title or a transcript's mark — and never takes a wrapped continuation
 * line (`runsOnInto`: „Transportmedium“ under „… kurze Zeit als“). Lines of the anchor line's own
 * shape above it („Männer: 4,3“ over „Frauen: 4,1“) are its siblings, never its heading. The first
 * heading it meets closes the anchor's block:
 *   - the definition line directly above the anchor's run of like lines, „X = …“ or „X: …“ (the
 *     whole line);
 *   - a lead-in's subject after its colon, when that is a short noun phrase („wichtigster Wert:
 *     Median“ → „Median“);
 *   - a lead-in ending „:“;
 *   - a label line (≤ 4 words, no sentence punctuation or parenthesis, not a bullet) over text that
 *     does not name its own subject („Varianz“ / „misst …“, never „Median“ / „Der Mittelwert …“),
 *     for an anchor that starts its line. A label ends the walk. A label over a like line is an item
 *     of a list: past it only the list's own head (a lead-in, a label, a definition) is taken.
 * After the first, only the chain of lead-ins ending „:“ up to the title is taken („Kennwerte:“ ›
 * „Lage:“) — the walk: `concept-page-lines.ts › headingWalk` ([P9f] also a short line with a closing
 * parenthetical over its run, and on a transcript a label over a label; [P9h5b, X7] an item climbs over its
 * sibling items to their label, a section line „III.“ comes last; [2026-10-19] after it the bullet an arrow line or a bulleted
 * statement hangs under, its levels flattened, `concept-line-shapes.ts › bulletParent`). `checkSlots` takes the nearest line
 * that covers the SUBJECT's missing words and marks the fact for the verifier (`subject_from_heading`).
 */
export function nearestHeading(anchor: string, page: { text: string; title: string }): string | null {
  const { raw, norm } = pageLines(page.text);
  const a = normalizeDe(stripQuotes(anchor));
  const span = lineSpan(a, norm);
  if (!span) return null;
  const lineSkel = skeletonOf(norm[span[0]]), aSkel = skeletonOf(a);
  const out = headingWalk(raw, norm, span[0], aSkel.startsWith(lineSkel) || lineSkel.startsWith(aSkel), normalizeDe(page.title), floorOf(raw, span[0]));
  return out.length ? out.join("\n") : null;
}

/** The lowest line a walk up from line `s0` may read: past a transcript's mark above it, never. */
function floorOf(lines: readonly string[], s0: number): number {
  const at = markIndex(lines);
  return at >= 0 && at < s0 ? at + 1 : 0;
}

/** Does one text use one side of a `CONTRAST_PAIRS` pair where the other uses its partner
 *  („einseitig“ vs „zweiseitig“, „Varianz“ vs „Kovarianz“)? Raw texts in. */
export function contrastClash(a: string, b: string): boolean {
  return contrastPairs(withParts(tokensOf(normalizeDe(a))), withParts(tokensOf(normalizeDe(b)))).length > 0;
}

// §5 transcripts

/** The line that opens a page's transcript in its text (P9b decision b): builders see it — the
 *  words below it were read from the slide's picture — and `locateAnchorOrMiss` reads what follows
 *  as `fromImage`. */
export const IMAGE_TEXT_MARK = "[aus Bild gelesen]";

/** One page's transcript as `concept-transcribe.ts` keeps it: its printed lines, in reading order. */
export interface TranscriptOfPage { sourceId: string; page: number; lines: readonly string[] }

/**
 * Pages with their transcripts (P9b decision b): a page with a transcript of at least one line gets
 * its own text, IMAGE_TEXT_MARK on a line of its own, then the transcript's lines; [P9d Must 6] the
 * transcript's table rows („a | b“, `concept-anchor-cells.ts › isCellRow`) also follow the page's
 * own `tableText` after a mark row, so a builder's cell anchor into them is located (`fromImage`).
 * An earlier transcript on the page is replaced in both, a page without one comes back as it was.
 * Flags and the page's word count stay the extraction's. New page objects; the input is never changed.
 */
export function applyTranscripts<P extends PageText>(pages: readonly P[], transcripts: readonly TranscriptOfPage[]): P[] {
  const byPage = new Map(transcripts.map((t) => [`${t.sourceId}|${t.page}`, t.lines.map((l) => l.trim()).filter(Boolean)]));
  const marked = (text: string, lines: readonly string[]) => {
    const own = ownText(text).trimEnd();
    return lines.length ? [...(own ? [own] : []), IMAGE_TEXT_MARK, ...lines].join("\n") : own;
  };
  return pages.map((p) => {
    const lines = byPage.get(`${p.sourceId}|${p.page}`);
    if (!lines?.length) return p;
    return { ...p, text: marked(p.text, lines), tableText: marked(p.tableText, lines.filter(isCellRow)) };
  });
}

/** The page's own text without a transcript (`applyTranscripts`), for a caller that must not read it;
 *  [P9d] a `tableText` too: its own rows without the transcript's. */
export function ownText(text: string): string {
  const lines = (text ?? "").split("\n");
  const at = markIndex(lines);
  return (at >= 0 ? lines.slice(0, at) : lines).join("\n");
}
