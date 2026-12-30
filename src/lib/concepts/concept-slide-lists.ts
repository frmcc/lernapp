/**
 * The list shapes of a slide's line segments, for the slide reader (`concept-slide-text.ts`) and
 * the PDF reader's figure flag (`concept-pages.ts › flagPages`): bullet glyphs merged into „- “
 * items, the marks of a list item, labelled lists and the short fragments that make a page
 * figure-heavy (book §5.2.1 step 6).
 *
 * [P9d, Should 7] A label over an indented list is text, not a figure's labels: „Angeborene
 * Ursachen“ over „Störungen der B-Zellen …“ / „Störungen der T-Zellen“ (`labelledLists`), so a slide
 * of short list lines under labels is never figure-heavy for them.
 *
 * Pure: segments in.
 */
import { wordsOf } from "@/lib/concepts/concept-page-model";
import type { Seg } from "@/lib/concepts/concept-slide-text";

/** A bullet glyph standing alone as a segment (the text it marks stands to its right). */
export const LONE_BULLET = /^[•▪◦‣●○■□∙⁃-]$/;
/** A bullet glyph opening a segment's text. */
export const BULLET_START = /^(?:[•▪◦‣●○■□∙⁃-]\s*|[–*·]\s+)/;
/** A list item as the reader writes it: „- “, „1. “, „a) “, „a. “ — never a spaced abbreviation
 *  („z. B.“, „d. h.“, „n. s.“) opening a table cell or a line (bug sweep #8). */
export const ITEM = /^(?:- |\d{1,2}[.)]\s|[a-z]\)\s|[a-z]\.\s(?!\p{L}\.))/u;
/** Two segments on one baseline. */
export const sameLine = (a: Seg, b: Seg) => Math.abs(a.y - b.y) <= Math.max(2, Math.min(a.h, b.h) * 0.35);

/** A fragment: at most this many words and no list item. */
const FRAGMENT_WORDS = 3;
/** A list's label: at most this many words, no sentence punctuation but a closing „:“ … */
const LIST_LABEL_WORDS = 4;
/** … over at least this many items, indented past it by at least LIST_INDENT pt, starting before its
 *  end, aligned within LIST_ALIGN pt and each at most LIST_PITCH lines below the one above. */
const LIST_MIN_ITEMS = 2, LIST_INDENT = 4, LIST_ALIGN = 4, LIST_PITCH = 3;

/** A lone bullet glyph joins the text to its right; a leading bullet becomes "- ". */
export function mergeBullets(segs: Seg[]): Seg[] {
  const out: Seg[] = [], taken = new Set<Seg>();
  for (const g of segs.filter((s) => LONE_BULLET.test(s.text))) {
    taken.add(g);
    const t = segs
      .filter((s) => !taken.has(s) && !LONE_BULLET.test(s.text) && sameLine(s, g) && s.x >= g.xEnd - 1 && s.x - g.xEnd <= 2.5 * Math.max(g.h, s.h))
      .sort((a, b) => a.x - b.x)[0];
    if (t) {
      taken.add(t);
      out.push({ ...t, x: g.x, text: `- ${t.text.replace(BULLET_START, "")}`, order: Math.min(g.order, t.order) });
    }
  }
  for (const s of segs) if (!taken.has(s)) out.push(BULLET_START.test(s.text) ? { ...s, text: s.text.replace(BULLET_START, "- ") } : s);
  return out;
}

/**
 * The segments of labelled lists (P9d, Should 7): a label — at most LIST_LABEL_WORDS words, no list
 * item, no sentence punctuation but a closing „:“ — and the segments below it in its column that
 * stand indented past it, aligned with each other and close enough to read as one list, at least
 * LIST_MIN_ITEMS of them. A segment of another column (starting at or after the label's end) is
 * passed over; one back at the label's edge or too far below ends the list.
 */
export function labelledLists(segs: readonly Seg[]): Set<Seg> {
  const sorted = [...segs].sort((a, b) => b.y - a.y || a.x - b.x);
  const out = new Set<Seg>();
  sorted.forEach((label, i) => {
    const bare = label.text.replace(/:\s*$/, "");
    if (wordsOf(label.text) > LIST_LABEL_WORDS || /[.,;!?]/.test(bare) || ITEM.test(label.text) || BULLET_START.test(label.text)) return;
    const items: Seg[] = [];
    let last = label;
    for (let j = i + 1; j < sorted.length; j++) {
      const s = sorted[j];
      if (s.x >= label.xEnd || s.xEnd <= label.x) continue;
      if (last.y - s.y > LIST_PITCH * Math.max(last.h, s.h) || s.x < label.x + LIST_INDENT || (items.length && Math.abs(s.x - items[0].x) > LIST_ALIGN)) break;
      items.push(s);
      last = s;
    }
    if (items.length >= LIST_MIN_ITEMS) [label, ...items].forEach((s) => out.add(s));
  });
  return out;
}

/** Short fragments (≤ 3 words, no list item) outside labelled lists: axis labels and diagram boxes. */
export function fragmentsOf(segs: Seg[]): number {
  const listed = labelledLists(segs);
  return segs.filter((s) => !listed.has(s) && wordsOf(s.text) <= FRAGMENT_WORDS && !ITEM.test(s.text)).length;
}
