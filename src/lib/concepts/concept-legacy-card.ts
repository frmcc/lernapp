/**
 * A ladder concept's v1 card as the team engine's legacy depth calls read it (book §5.6, P11): the
 * card's fields as the ladder's writer and grader read them (`concept-card.ts › cardText`), its
 * typed KIND, and — the writer's card only — the source pages its EVIDENCE names, once a
 * „Nachbauen“ saved the lecture's file as ConceptSourcePage rows (the reads find them:
 * `src/lib/quiz/team-depth-reads.ts › legacyPagesAt`).
 *
 * Pure: imports only the v1 card and the KIND rule (`concept-facts.ts › cardKindOfLegacy`).
 */
import { cardText, type ConceptCard } from "@/lib/concepts/concept-card";
import { CARD_KINDS, cardKindOfLegacy, type CardKind } from "@/lib/concepts/concept-facts";

/** Source pages a legacy card shows at most (the first ones in page order). */
export const LEGACY_PAGES_MAX = 4;
/** A shown page's text is cut at a word to at most this many characters („…“ included). */
export const LEGACY_PAGE_CHARS = 2_500;
/** A range in EVIDENCE („Folien 3–12“) names its pages only while it spans at most this many. */
export const LEGACY_RANGE_PAGES = 10;

/** A source page as a legacy card shows it: its 1-based file page, printed number, title and text. */
export interface LegacyPage { page: number; label: string | null; title: string; text: string }

/** A ladder concept as `legacyCardView` reads it: name, the ladder's KIND word, `Concept.cardKind`, the v1 card. */
export interface LegacyConcept { name: string; kind: string; cardKind: string | null; card: ConceptCard }

/** The typed KIND: `Concept.cardKind` when it is one, else the ladder KIND's (`cardKindOfLegacy`). */
const kindOf = (c: LegacyConcept): CardKind =>
  (CARD_KINDS as readonly string[]).includes(c.cardKind ?? "") ? (c.cardKind as CardKind) : cardKindOfLegacy(c.kind, c.card.workedExample);

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** `text` cut at a word to at most `max` characters, „…“ marking the cut (a hard cut when no word
 *  break lies in its second half). */
function cutAtWord(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = max - 1, head = text.slice(0, room);
  const at = /\s/.test(text[room]) ? room : head.search(/\s\S*$/);
  return `${(at > room / 2 ? head.slice(0, at) : head).trimEnd()}…`;
}

/** One page under PAGES: „[Folie <label ?? page>] <title>“, then its text — blank lines and indents
 *  folded, a first line repeating the title dropped, cut at a word to `LEGACY_PAGE_CHARS`. */
function pageLines(p: LegacyPage): string {
  const title = oneLine(p.title), lines = p.text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (title && lines[0] && oneLine(lines[0]) === title) lines.shift();
  const head = `[Folie ${p.label?.trim() || p.page}]${title ? ` ${title}` : ""}`;
  return lines.length ? `${head}\n${cutAtWord(lines.join("\n"), LEGACY_PAGE_CHARS)}` : head;
}

/**
 * The v1 card as a legacy depth call reads it: `cardText` (a partner's short form for `o.partner`),
 * then `KIND: <typed KIND>`, then — the writer's card with pages — PAGES: at most
 * `LEGACY_PAGES_MAX` pages with a title or text, in page order.
 */
export function legacyCardView(c: LegacyConcept, pages: readonly LegacyPage[] = [], o: { partner?: boolean } = {}): string {
  const lines = [cardText(c.name, c.card, o), `KIND: ${kindOf(c)}`];
  const shown = o.partner ? [] : pages.filter((p) => p.title.trim() || p.text.trim()).sort((a, b) => a.page - b.page).slice(0, LEGACY_PAGES_MAX);
  if (shown.length) lines.push(`PAGES:\n${shown.map(pageLines).join("\n")}`);
  return lines.join("\n");
}

// The page references of EVIDENCE: a marker word or abbreviation, then numbers joined by ranges
// and lists („Folien 3–4 und 7“, "pp. 5-6"). „S.“ only upper-case (lower-case „s.“ is „siehe“),
// „p.“/„pp.“ only lower-case (an upper-case „P.“ is an initial); a decimal („Folie 3.2“) is none.
const MARKER = String.raw`(?:\b(?:[Ff]olien?|FOLIEN?|[Ss]eiten?|SEITEN?|[Ss]lides?|SLIDES?|[Pp]ages?|PAGES?)(?![A-Za-zÄÖÜäöüß])|\b(?:S|pp?)\.)`;
const NUMBER = String.raw`\d{1,4}(?!\d|\.\d)`;
const JOIN = String.raw`\s*(?:[-–—‐‑/,;&+]|bis\b|to\b|und\b|and\b|u\.)\s*`;
const REF = new RegExp(`${MARKER}\\s*:?\\s*(${NUMBER}(?:${JOIN}${NUMBER})*)`, "g");
const JOIN_SPLIT = /\s*([-–—‐‑/,;&+]|bis|to|und|and|u\.)\s*/;
const RANGE_JOIN = /^(?:[-–—‐‑]|bis|to)$/;
/** A four-digit year (1500–2099) is never a page („Anscombe 1973“, „Folie 12, 2019“). */
const isYear = (n: number) => n >= 1500 && n <= 2099;

/** The numbers of one reference run: a range expands while it spans ≤ `LEGACY_RANGE_PAGES` pages
 *  (a wider or falling one names none); „12/45“ is slide 12 of 45, „3/4“ two slides. */
function numbersOf(run: string): number[] {
  const t = run.split(JOIN_SPLIT), out: number[] = []; // numbers at even indices, their joins between
  for (let i = 0; i < t.length; i += 2) {
    const a = Number(t[i]), join = t[i + 1], b = Number(t[i + 2]);
    if (join !== undefined && RANGE_JOIN.test(join)) {
      if (b >= a && b - a < LEGACY_RANGE_PAGES) for (let n = a; n <= b; n++) out.push(n);
      i += 2;
    } else if (join === "/") {
      out.push(a, ...(b === a + 1 ? [b] : []));
      i += 2;
    } else out.push(a);
  }
  return out;
}

/**
 * The page numbers a v1 card's EVIDENCE names — „Folie 12“, „Folien 3–4“ / „3-4“, „S. 7“,
 * „Seite 7“, "slide 5", "p. 5", lists („Folien 3, 5 und 7“) — distinct and ascending; none → [].
 * A number names a page only after a marker, a year never, page 0 never.
 */
export function evidencePageRefs(card: Pick<ConceptCard, "evidence">): number[] {
  const out = new Set<number>();
  for (const line of card.evidence) for (const m of line.matchAll(REF)) for (const n of numbersOf(m[1])) if (n >= 1 && !isYear(n)) out.add(n);
  return [...out].sort((a, b) => a - b);
}
