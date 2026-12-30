/**
 * Slides and handouts read box by box for the Konzept-Lernen team engine's intake (book §5.2.1
 * steps 4–6, D46): furniture only in the edge bands, the title kept even when it recurs, a deck
 * or section header told from the slide's own title, text boxes clustered and read one after the
 * other, a handout frame by frame, tables as rows of cells in any layout, and the short fragments
 * that make a page figure-heavy (`concept-slide-lists.ts`: bullets, list items, labelled lists).
 * Input: the visual line segments of `concept-pages.ts`'s PDF reader; output: page drafts
 * (`concept-page-model.ts`).
 *
 * WHY NOT THE HANDBOOK READER: `src/lib/reading/pdf-book.ts › extractPdfText` is built for
 * two-column books — it deletes a slide title that recurs like a running head, splits every page
 * down the middle and moves captions.
 */
import { healsLineHyphen, runningKey } from "@/lib/reading/pdf-book";
import { TITLE_MAX, draftOf, wordsOf, type SourcePageDraft } from "@/lib/concepts/concept-page-model";
import { BULLET_START, ITEM, fragmentsOf, mergeBullets, sameLine } from "@/lib/concepts/concept-slide-lists";

// SECTIONS (grep "^// §"):
//   §1 Segments and bands · §2 Slides and handouts · §3 Tables · §4 Deck and section headers

// §1 Segments and bands

const FOOT_BAND = 0.1, HEAD_BAND = 0.06;     // furniture lives only in these edge bands
/** … and recurs on ≥ 60 % of the pages (≥ 3); the figure template recurs the same way. */
export const RECUR_SHARE = 0.6;
const TITLE_ZONE = 0.3;
const BOX_X = 12, BOX_GAP = 1.8;             // one text box: x-start within 12 pt or overlap, pitch ≤ 1.8 lines
const TABLE_X = 6, TABLE_PITCH = 3, WRAP_PITCH = 1.35;
/** A handout's slide title is at least this many times the body size. */
export const HANDOUT_TITLE = 1.3;

/** One visual line segment (pdf-book's `segmentLines`), its text joined by the gaps between runs. */
export interface Seg { x: number; xEnd: number; y: number; h: number; text: string; order: number }
/** A page as the slide reader needs it: its segments and its height (y grows upwards). */
export interface SegPage { height: number; segs: Seg[] }
/** A read page before its figure/textless flags: fragments count toward `figureHeavy`. */
export interface PageRead { draft: SourcePageDraft; fragments: number; segments: number }

/** Body size = the character-weighted median glyph height (a sparse title slide cannot fool it). */
export function bodySizeOf(segs: Seg[]): number {
  const w = segs.map((s) => ({ h: s.h, n: s.text.length })).sort((a, b) => a.h - b.h);
  const total = w.reduce((n, x) => n + x.n, 0);
  let acc = 0;
  for (const x of w) if ((acc += x.n) >= total / 2) return x.h;
  return 10;
}

const LABEL = /^(?:(?:folie|seite|slide|page|s\.)\s*)?(\d{1,4})(?:\s*(?:\/|von|of)\s*\d{1,4})?$/i;
/** In the foot or head band, where furniture (footers, page numbers) lives. */
export const inBand = (s: Seg, height: number) => s.y < height * FOOT_BAND || s.y > height * (1 - HEAD_BAND);
/** At least `minH` high, short, and no list item: a title candidate. */
export const titleLike = (s: Seg, minH: number) => s.h >= minH && s.text.length <= TITLE_MAX && !ITEM.test(s.text) && !BULLET_START.test(s.text);
const xNear = (a: Seg, b: Seg) => Math.abs(a.x - b.x) <= BOX_X || (a.x < b.xEnd && b.x < a.xEnd);

/** Band texts recurring (page numbers aside) on ≥ 60 % of the pages, at least three. */
export function recurringKeys(pages: SegPage[]): Set<string> {
  const seen = new Map<string, number>();
  for (const p of pages) {
    for (const k of new Set(p.segs.filter((s) => inBand(s, p.height)).map((s) => runningKey(s.text)))) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const need = Math.max(3, Math.ceil(pages.length * RECUR_SHARE));
  return new Set([...seen].filter(([k, n]) => n >= need && k !== "#").map(([k]) => k));
}

/** A page's printed number (a bare number or „n / m“ in a band) and its furniture split off. */
export function stripBands(p: SegPage, recurs: (s: Seg) => boolean): { label: string | null; rest: Seg[]; band: Seg[] } {
  const rest: Seg[] = [], band: Seg[] = [], labels: Seg[] = [];
  for (const s of p.segs) {
    if (!inBand(s, p.height)) rest.push(s);
    else if (LABEL.test(s.text)) labels.push(s);
    else (recurs(s) ? band : rest).push(s);
  }
  labels.sort((a, b) => a.y - b.y || b.x - a.x); // the bottom band first, then the rightmost
  return { label: labels.length ? (LABEL.exec(labels[0].text)?.[1] ?? null) : null, rest, band };
}

// §2 Slides and handouts

/**
 * Slides (or a handout's frames) as page reads. On slides a deck or section header recurring
 * across the deck (`headersOf`, §4) is told from the slide's title: the header line comes first,
 * then the title — the rest of the header's line, or the heading-like line below it — then the
 * body; `draft.header` holds the header as printed, `draft.title` the slide's own title.
 */
export function slidePages(pages: SegPage[], handout: boolean): PageRead[] {
  const keys = recurringKeys(pages);
  const split = pages.map((p) => stripBands(p, (s) => keys.has(runningKey(s.text))));
  const heads = handout ? null : headersOf(pages, split.map((x) => x.rest));
  return pages.map((p, i) => {
    const { label, rest, band } = split[i];
    const body = bodySizeOf(rest);
    const head = heads?.[i] ?? null;
    const frames = handout ? handoutFrames(rest, body) : null;
    const read = frames ?? [head ? { title: head.title, segs: head.segs } : singleFrame(rest, band, body, p.height)];
    const lines: string[] = head ? head.lines.slice() : [], rows: string[] = [];
    let fragments = 0, segments = 0;
    for (const f of read) {
      const r = readFrame(f.segs);
      if (f.title && !head) lines.push(f.title);
      lines.push(...r.lines);
      rows.push(...r.rows);
      fragments += r.fragments;
      segments += r.segments;
    }
    const title = read.find((f) => f.title)?.title ?? "";
    return { draft: draftOf(i + 1, label, title, lines.join("\n"), rows, head?.header ?? null), fragments, segments };
  });
}

interface Frame { title: string; segs: Seg[] }

/** `a` + `b` of one wrapped line: a line-end hyphen heals before a lowercase continuation, but a suspension
 *  hyphen before „und“, „oder“, „bis“ … stays with a space („Unter- und Obergrenze“; `pdf-book.ts › healsLineHyphen`). */
const joinWrapped = (a: string, b: string) => (healsLineHyphen(a, b) ? a.slice(0, -1) + b : `${a} ${b}`);

/** A title segment plus the lines it wraps onto (same size, directly below, same box). */
function withWrap(t: Seg, pool: Seg[]): Seg[] {
  const segs = [t];
  for (let last = t; ; ) {
    const next = pool.find((s) => !segs.includes(s) && s.y < last.y && last.y - s.y <= BOX_GAP * t.h && Math.abs(s.h - t.h) <= 0.5 && xNear(s, last) && !BULLET_START.test(s.text));
    if (!next) return segs;
    segs.push(next);
    last = next;
  }
}

/**
 * A slide's title: the largest-font segment in the top 30 % (a recurring band text only when it is
 * clearly bigger than the body — a frame title in the header band), kept even if it recurs. A
 * body-sized candidate counts only as the topmost line standing alone (a title-only slide).
 */
function singleFrame(rest: Seg[], band: Seg[], body: number, height: number): Frame {
  const pool = [...rest.filter((s) => s.y >= height * (1 - TITLE_ZONE)), ...band.filter((s) => s.h >= body * 1.2)]
    .filter((s) => s.text.length <= TITLE_MAX && !BULLET_START.test(s.text) && !ITEM.test(s.text));
  const none = { title: "", segs: rest };
  if (!pool.length) return none;
  const t = pool.reduce((a, b) => (b.h > a.h + 0.5 || (Math.abs(b.h - a.h) <= 0.5 && (b.y > a.y || (b.y === a.y && b.order < a.order))) ? b : a));
  if (t.h < body * 1.1) {
    const topmost = rest.every((s) => s === t || s.y < t.y);
    const alone = !rest.some((s) => s !== t && s.y < t.y && t.y - s.y <= BOX_GAP * t.h && xNear(s, t));
    if (!topmost || !alone) return none;
  }
  let segs = withWrap(t, rest);
  let title = segs.map((s) => s.text).reduce(joinWrapped);
  if (title.length > TITLE_MAX) { segs = [t]; title = t.text; }
  return { title, segs: rest.filter((s) => !segs.includes(s)) };
}

/**
 * A handout page holds several slides: every title-like line (≥ 1.3 × body) opens a frame, titles
 * on one row split the page into columns at their midpoints, and each segment belongs to the
 * nearest title above it in its column. Frames are read top to bottom, left to right.
 */
function handoutFrames(rest: Seg[], body: number): Frame[] | null {
  const heads: Seg[][] = [];
  for (const s of rest.filter((x) => titleLike(x, body * HANDOUT_TITLE)).sort((a, b) => b.y - a.y || a.x - b.x)) {
    if (!heads.some((h) => h.includes(s))) heads.push(withWrap(s, rest));
  }
  if (!heads.length) return null;
  const mid = (s: Seg) => (s.x + s.xEnd) / 2;
  const frames = heads.map((h) => {
    const t = h[0];
    const row = heads.map((o) => o[0]).filter((o) => Math.abs(o.y - t.y) <= 2 * t.h).sort((a, b) => mid(a) - mid(b));
    const k = row.indexOf(t);
    const left = k > 0 ? (mid(row[k - 1]) + mid(t)) / 2 : -Infinity, right = k < row.length - 1 ? (mid(t) + mid(row[k + 1])) / 2 : Infinity;
    return { t, left, right, title: h.map((s) => s.text).reduce(joinWrapped), segs: [] as Seg[] };
  });
  const used = new Set(heads.flat());
  const preamble: Seg[] = [];
  for (const s of rest) {
    if (used.has(s)) continue;
    const home = frames.filter((f) => f.t.y + 1 >= s.y && mid(s) >= f.left && mid(s) < f.right).sort((a, b) => a.t.y - b.t.y)[0];
    (home ? home.segs : preamble).push(s);
  }
  const ordered = orderBlocks(frames.map((f) => ({ ...f, top: f.t.y, x: f.t.x, h: f.t.h }))).map(({ title, segs }) => ({ title, segs }));
  return preamble.length ? [{ title: "", segs: preamble }, ...ordered] : ordered;
}

/**
 * Text boxes: segments whose x-starts lie within 12 pt (or overlap) and whose baselines are at most
 * 1.8 lines apart, transitively — but two boxes never merge when that would put two segments of
 * one baseline side by side into one box (that is two columns, read one after the other).
 */
function clusterBoxes(segs: Seg[]): Seg[][] {
  const sorted = [...segs].sort((a, b) => b.y - a.y || a.x - b.x || a.order - b.order);
  const parent = sorted.map((_, i) => i);
  const members = sorted.map((s) => [s]);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const besides = (A: Seg[], B: Seg[]) => A.some((a) => B.some((b) => sameLine(a, b) && (a.xEnd <= b.x || b.xEnd <= a.x)));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i], b = sorted[j];
      if (a.y - b.y > BOX_GAP * Math.max(a.h, b.h) || !xNear(a, b)) continue;
      const ra = find(i), rb = find(j);
      if (ra === rb || besides(members[ra], members[rb])) continue;
      parent[rb] = ra;
      members[ra].push(...members[rb]);
    }
  }
  return sorted.map((_, i) => i).filter((i) => find(i) === i).map((i) => members[i]);
}

/** A box's lines top to bottom: a line-end hyphen heals before lowercase, a bullet's hanging
 *  continuation (indented past the bullet, one line down) joins its item. */
function boxLines(box: Seg[]): string[] {
  const lines: string[] = [];
  let bulletX: number | null = null, prev: Seg | null = null;
  for (const s of [...box].sort((a, b) => b.y - a.y || a.order - b.order)) {
    const n = lines.length - 1;
    if (prev && /[A-Za-zÄÖÜäöüß]-$/.test(lines[n]) && /^[a-zäöüß]/.test(s.text)) lines[n] = joinWrapped(lines[n], s.text);
    else if (prev && bulletX !== null && !ITEM.test(s.text) && s.x > bulletX + 2 && prev.y - s.y <= 1.5 * Math.max(prev.h, s.h)) lines[n] += ` ${s.text}`;
    else {
      lines.push(s.text);
      bulletX = s.text.startsWith("- ") ? s.x : null;
    }
    prev = s;
  }
  return lines;
}

/** Blocks by top, those starting within a line of each other as one row read left to right. */
function orderBlocks<T extends { top: number; x: number; h: number }>(blocks: T[]): T[] {
  const sorted = [...blocks].sort((a, b) => b.top - a.top || a.x - b.x);
  const out: T[] = [];
  for (let k = 0; k < sorted.length; ) {
    const head = sorted[k], row = [head];
    for (k++; k < sorted.length && head.top - sorted[k].top <= Math.max(head.h, sorted[k].h); k++) row.push(sorted[k]);
    out.push(...row.sort((a, b) => a.x - b.x));
  }
  return out;
}

function readFrame(segs: Seg[]): { lines: string[]; rows: string[]; fragments: number; segments: number } {
  const merged = mergeBullets(segs);
  const table = tableRowsOf(merged);
  const free = merged.filter((s) => !table.used.has(s));
  const top = (b: Seg[]) => ({ top: Math.max(...b.map((s) => s.y)), x: Math.min(...b.map((s) => s.x)), h: Math.max(...b.map((s) => s.h)) });
  const blocks = [...clusterBoxes(free).map((b) => ({ ...top(b), lines: boxLines(b) })), ...table.regions];
  return { lines: orderBlocks(blocks).flatMap((b) => b.lines), rows: table.regions.flatMap((r) => r.rows), fragments: fragmentsOf(free), segments: merged.length };
}

// §3 Tables

interface Col { x: number; xEnd: number }
interface TableRegion { top: number; x: number; h: number; lines: string[]; rows: string[] }

/** Left-, right- or centre-aligned to a column (statistics tables right-align their numbers). */
const aligns = (s: Seg, c: Col) => Math.abs(s.x - c.x) <= TABLE_X || Math.abs(s.xEnd - c.xEnd) <= TABLE_X || Math.abs(s.x + s.xEnd - c.x - c.xEnd) <= 2 * TABLE_X;
const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);

function rowsOf(segs: Seg[]): Seg[][] {
  const rows: Seg[][] = [];
  for (const s of [...segs].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const last = rows[rows.length - 1];
    if (last && sameLine(last[0], s)) last.push(s);
    else rows.push([s]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x));
}

/**
 * Tables in any layout: rows = segments on one baseline; a region starts at a row of ≥ 2 cells and
 * grows by rows whose cells align to its columns, a row with an empty first column (or a lone
 * first-column line set one line down) continuing the previous row. It is a table when ≥ 3 full
 * rows share ≥ 2 columns and the cells look like cells, not two text boxes side by side: ≥ 3
 * columns with a median cell ≤ 25 chars, or 2 columns whose first-column median is ≤ 30 chars.
 */
export function tableRowsOf(segs: Seg[]): { regions: TableRegion[]; used: Set<Seg> } {
  const rows = rowsOf(segs), regions: TableRegion[] = [], used = new Set<Seg>();
  const cellRow = (r: Seg[]) => r.length >= 2 && !r.some((s) => ITEM.test(s.text));
  for (let i = 0; i < rows.length; ) {
    if (!cellRow(rows[i])) { i++; continue; }
    const cols: Col[] = rows[i].map((s) => ({ x: s.x, xEnd: s.xEnd }));
    const region: { segs: Seg[]; full: boolean }[] = [{ segs: rows[i], full: true }];
    let j = i + 1;
    for (; j < rows.length; j++) {
      const prev = region[region.length - 1].segs, row = rows[j];
      const h = Math.max(...prev.map((s) => s.h), ...row.map((s) => s.h)), pitch = prev[0].y - row[0].y;
      if (pitch > TABLE_PITCH * h || row.some((s) => ITEM.test(s.text))) break;
      const hit = row.filter((s) => cols.some((c) => aligns(s, c)));
      const first = cols.reduce((a, c) => (c.x < a.x ? c : a));
      if (cellRow(row) && hit.length >= 2) {
        for (const s of row) if (!hit.includes(s) && !cols.some((c) => s.x < c.xEnd && c.x < s.xEnd)) cols.push({ x: s.x, xEnd: s.xEnd });
        region.push({ segs: row, full: true });
      } else if (hit.length === row.length && (row.every((s) => !aligns(s, first)) || (row.length === 1 && pitch <= WRAP_PITCH * h))) {
        region.push({ segs: row, full: false });
      } else break;
    }
    cols.sort((a, b) => a.x - b.x);
    const colOf = (s: Seg) => {
      const hits = cols.map((c, k) => ({ k, d: Math.abs(s.x - c.x) })).filter(({ k }) => aligns(s, cols[k]));
      return hits.length ? hits.sort((a, b) => a.d - b.d)[0].k : cols.findIndex((c) => s.x < c.xEnd && c.x < s.xEnd);
    };
    const full = region.filter((r) => r.full);
    const shared = cols.filter((_, k) => full.filter((r) => r.segs.some((s) => colOf(s) === k)).length >= 3).length;
    const grid: string[][] = [];
    for (const r of region) {
      if (r.full || !grid.length) grid.push(cols.map(() => ""));
      const cells = grid[grid.length - 1];
      for (const s of r.segs) {
        const k = Math.max(0, colOf(s));
        cells[k] = cells[k] ? joinWrapped(cells[k], s.text) : s.text;
      }
    }
    const cellLike = shared >= 3
      ? median(grid.flat().filter(Boolean).map((c) => c.length)) <= 25
      : median(grid.map((c) => c[0]).filter(Boolean).map((c) => c.length)) <= 30;
    if (full.length >= 3 && shared >= 2 && cellLike) {
      const all = region.flatMap((r) => r.segs);
      all.forEach((s) => used.add(s));
      const lines = grid.map((c) => c.slice(0, Math.max(1, c.reduce((n, x, k) => (x ? k + 1 : n), 0))).join(" | "));
      regions.push({ top: Math.max(...all.map((s) => s.y)), x: Math.min(...all.map((s) => s.x)), h: Math.max(...all.map((s) => s.h)), lines, rows: lines });
      i = j;
    } else i++;
  }
  return { regions, used };
}

// §4 Deck and section headers

/**
 * A deck or section header (P9b, finding 3a of the second real run): a slide's top line — with the
 * lines it wraps onto — whose dash-folded key (`headKey`: dashes one, no space before a comma, case
 * and digits folded) opens the top lines of HEADER_SHARE of the deck's pages or of HEADER_PAGES
 * (≥ 3), with a title under it on at least half of them; a title recurring on a topic's slides has
 * none, so it stays the title. A key ends where a line or a dash ends; a key of ≥ 3 words also
 * opens a line mid-way (the title glued into the header's line).
 */
export const HEADER_SHARE = 0.25;
export const HEADER_PAGES = 8;
/** A title follows the header on at least this share of its pages. */
const HEADER_FOLLOW = 0.5;
/** A title under a header: at most this many words … */
const HEAD_TITLE_WORDS = 6;
/** … and at least this many times the body size below it, unless it stands alone in its box … */
const HEAD_SIZE = 1.08;
/** … never smaller than this share of the deck's body size (a caption, an axis label). */
const HEAD_MIN = 0.95;
/** A glued header (the title printed on its line) needs this many words. */
const GLUED_MIN_WORDS = 3;
/** The header chain: the top line and at most this many lines it wraps onto. */
const CHAIN_MAX = 3;
/** List items under a would-be title: left edges within this many pt, pitch ≤ 3 lines. */
const LIST_X = 4, LIST_PITCH = 3;

const DASH_TOKEN = /^[-\u2010-\u2015]$/;
/** A continuation line of a header may open with a dash („– Grundlagen“). */
const DASH_LEAD = /^[-\u2010-\u2015]\s/;

/** A page's header, title, the lines they print, the segments left for the body. */
export interface PageHead { header: string; title: string; lines: string[]; segs: Seg[] }

/** The topmost line in the title zone (the leftmost of a baseline), or null. */
function topIn(rest: Seg[], height: number): Seg | null {
  const zone = rest.filter((s) => s.y >= height * (1 - TITLE_ZONE));
  return zone.length ? zone.reduce((a, b) => (b.y > a.y + 0.5 || (Math.abs(b.y - a.y) <= 0.5 && b.x < a.x) ? b : a)) : null;
}

/** The top line in the title zone and the same-size lines it wraps onto (a dash may lead them). */
function topChain(rest: Seg[], height: number): Seg[] {
  const first = topIn(rest, height);
  if (!first) return [];
  if ((ITEM.test(first.text) || BULLET_START.test(first.text)) && !DASH_LEAD.test(first.text)) return [];
  const chain = [first];
  for (let last = first; chain.length < CHAIN_MAX; ) {
    const next = rest
      .filter((s) => !chain.includes(s) && s.y < last.y && last.y - s.y <= BOX_GAP * last.h && Math.abs(s.h - last.h) <= 0.6 && xNear(s, last)
        && (DASH_LEAD.test(s.text) || (!ITEM.test(s.text) && !BULLET_START.test(s.text))))
      .sort((a, b) => b.y - a.y)[0];
    if (!next || [...chain, next].map((s) => s.text).join(" ").length > TITLE_MAX) break;
    chain.push(next);
    last = next;
  }
  return chain;
}

/** A chain's printed tokens (a space before a comma dropped), the segment each ends, and its keys. */
interface Tokens { printed: string[]; keys: string[]; segEnd: Set<number> }
function tokensOfChain(chain: Seg[]): Tokens {
  const printed: string[] = [], segEnd = new Set<number>();
  for (const s of chain) {
    printed.push(...s.text.replace(/\s+(?=[,;:.])/g, "").split(/\s+/).filter(Boolean));
    segEnd.add(printed.length);
  }
  return { printed, keys: printed.map(headKey), segEnd };
}

/** One token of a header key: a dash is „-“, case and digits folded. */
const headKey = (t: string) => (DASH_TOKEN.test(t) ? "-" : t.toLowerCase().replace(/\d+/g, "#"));
const keyWords = (keys: string[]) => keys.filter((k) => k !== "-").length;

/** Where a key may end in a chain: at the end of a line or before a dash (trailing dashes cut). */
function boundaries(t: Tokens): number[] {
  const out = new Set<number>();
  t.keys.forEach((k, i) => { if (k === "-" && i > 0) out.add(i); });
  for (const e of t.segEnd) out.add(e);
  return [...out].filter((b) => keyWords(t.keys.slice(0, b)) > 0).sort((a, b) => a - b);
}

/** The printed words after a header's `k` tokens (leading dashes and colons dropped). */
function remainder(t: Tokens, k: number): string {
  let i = k;
  while (i < t.printed.length && (t.keys[i] === "-" || /^[:–]$/.test(t.printed[i]))) i++;
  return t.printed.slice(i).join(" ");
}

/** A line fit to be a slide title under a header. */
const titleish = (text: string) => wordsOf(text) <= HEAD_TITLE_WORDS && text.length <= TITLE_MAX && !ITEM.test(text) && !BULLET_START.test(text)
  && /^[\p{Lu}\d„“"'(]/u.test(text) && !/[,;]$/.test(text);

/** A title line and the same-size lines it wraps onto: directly below, on the same left edge. */
function titleWrap(top: Seg, pool: Seg[]): Seg[] {
  const segs = [top];
  for (let last = top; ; ) {
    const next = pool.find((s) => !segs.includes(s) && s.y < last.y && last.y - s.y <= BOX_GAP * top.h && Math.abs(s.h - top.h) <= 0.5
      && Math.abs(s.x - top.x) <= LIST_X && !BULLET_START.test(s.text) && !ITEM.test(s.text));
    if (!next || !titleish([...segs, next].map((x) => x.text).reduce(joinWrapped))) return segs;
    segs.push(next);
    last = next;
  }
}

/**
 * The heading-like line under a header: the topmost line left in the title zone, alone on its
 * baseline (no table row, no column piece), title-like, not smaller than the deck's body text, and
 * clearly larger than the body below it, or over a body indented past it (a heading over its
 * block), or standing alone in its box and not the first of a list of like lines. With the lines it
 * wraps onto (`titleWrap`); null when there is none.
 */
function titleUnder(rest: Seg[], height: number, deckBody: number): Seg[] | null {
  const top = topIn(rest, height);
  if (!top || rest.some((s) => s !== top && sameLine(s, top)) || !titleish(top.text) || top.h < HEAD_MIN * deckBody) return null;
  const segs = titleWrap(top, rest);
  const others = rest.filter((s) => !segs.includes(s));
  if (!others.length || top.h >= HEAD_SIZE * bodySizeOf(others)) return segs;
  const last = segs[segs.length - 1];
  const below = others.filter((s) => s.y < last.y).sort((a, b) => b.y - a.y);
  const next = below[0];
  if (next && !/:$/.test(top.text) && next.x >= top.x + LIST_X && last.y - next.y <= LIST_PITCH * top.h) return segs;
  const alone = !below.some((s) => last.y - s.y <= BOX_GAP * last.h && xNear(s, last));
  const listHead = !!next && Math.abs(next.x - top.x) <= LIST_X && Math.abs(next.h - top.h) <= 0.5 && titleish(next.text)
    && last.y - next.y <= LIST_PITCH * top.h;
  return alone && !listHead ? segs : null;
}

/** [P9e, Must 4] Under a header that fills its chain, the first body line ending „:“ („Blutgruppen – das
 *  Rhesus System:“) is the title — alone on its baseline, title-like, not smaller than the deck's body —
 *  before any header segment; null when it is none. Only for the page's title, never to qualify a header. */
function colonTitle(rest: Seg[], height: number, deckBody: number): Seg | null {
  const top = topIn(rest, height);
  return top && /:$/.test(top.text) && titleish(top.text) && top.h >= HEAD_MIN * deckBody && !rest.some((s) => s !== top && sameLine(s, top)) ? top : null;
}

/** A header matched on one page: its token count, and the title the page prints under it. */
interface HeadMatch { k: number; title: string; titleSegs: Seg[] }

/** Does `key` (tokens) open this chain — at a line end or before a dash, or glued (≥ 3 words)? */
function matchHeader(key: string[], t: Tokens, bounds: number[]): boolean {
  if (key.length > t.keys.length || key.some((k, i) => k !== t.keys[i])) return false;
  return bounds.includes(key.length) || keyWords(key) >= GLUED_MIN_WORDS;
}

/**
 * Every slide's header and title (null: no header — the slide's title is read as before). Header
 * keys are counted over the pages' top chains, kept when they recur on enough pages and a title
 * follows them on at least half; each page takes the longest header key that opens its chain. The
 * title is the rest of the chain after the header when that is title-like, else — when the header
 * fills the chain — the heading-like line below it (`titleUnder`), else [P9e] a first body line ending
 * „:“ (`colonTitle`), else [P9d, Should 7] the header's last segment („Bluterkrankungen“ on the
 * section's overview slide; „… – Grundlagen“ → „Grundlagen“), never printed twice.
 */
export function headersOf(pages: SegPage[], rests: Seg[][]): (PageHead | null)[] {
  const deckBody = bodySizeOf(rests.flat());
  const chains = pages.map((p, i) => topChain(rests[i], p.height));
  const toks = chains.map(tokensOfChain);
  const bounds = toks.map(boundaries);
  const count = new Map<string, number>();
  toks.forEach((t, i) => {
    for (const k of new Set(bounds[i].map((b) => t.keys.slice(0, b).join(" ")))) count.set(k, (count.get(k) ?? 0) + 1);
  });
  const need = Math.max(3, Math.min(Math.ceil(pages.length * HEADER_SHARE), HEADER_PAGES));
  const matchOn = (key: string[], i: number): HeadMatch | null => {
    if (!chains[i].length || !matchHeader(key, toks[i], bounds[i])) return null;
    const rem = remainder(toks[i], key.length);
    if (rem) return { k: key.length, title: titleish(rem) ? rem : "", titleSegs: [] };
    const under = titleUnder(rests[i].filter((s) => !chains[i].includes(s)), pages[i].height, deckBody);
    return { k: key.length, title: under ? under.map((s) => s.text).reduce(joinWrapped) : "", titleSegs: under ?? [] };
  };
  const headers = [...count].filter(([, n]) => n >= need).map(([k]) => k.split(" ")).filter((key) => {
    const hits = pages.map((_, i) => matchOn(key, i)).filter((m): m is HeadMatch => !!m);
    return hits.length >= need && hits.filter((m) => m.title).length >= HEADER_FOLLOW * hits.length;
  }).sort((a, b) => b.length - a.length);
  return pages.map((_, i) => {
    for (const key of headers) {
      const m = matchOn(key, i);
      if (!m) continue;
      const t = toks[i], header = t.printed.slice(0, m.k).join(" ").replace(/\s+[-\u2010-\u2015]$/, "");
      const rem = remainder(t, m.k);
      const colon = m.title || rem ? null : colonTitle(rests[i].filter((s) => !chains[i].includes(s)), pages[i].height, deckBody);
      const segs = colon ? [colon] : m.titleSegs, named = colon?.text ?? m.title;
      const lines = [header, ...(rem ? [rem] : segs.length ? [named] : [])];
      const used = new Set([...chains[i], ...segs]);
      const title = named || (rem ? "" : header.split(/\s[-\u2010-\u2015]\s/).pop()?.trim() ?? "");
      return { header, title, lines, segs: rests[i].filter((s) => !used.has(s)) };
    }
    return null;
  });
}
