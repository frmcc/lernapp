/**
 * PDF books — the second format of the reading library, and in practice the
 * FIRST: the handbooks the owner can actually obtain (Wiley, Oxford, APA,
 * Cambridge, Guilford, MIT Press) are two-column academic PDFs, and converting
 * those to EPUB interleaves the columns line by line. So PDFs are read as PDFs.
 *
 * WHAT MAKES THIS RELIABLE, in the order it matters:
 *
 *   1. CHAPTER BOUNDARIES COME FROM THE PDF'S OWN BOOKMARKS. Publisher PDFs
 *      carry an outline — one entry per chapter, each pointing at a real page
 *      object. That is exact and free: no ToC-reading model, no printed-page-
 *      vs-file-page offset to calibrate (the trap docs/daily-reading.md §3.2
 *      warns about). A PDF with NO outline is refused (`needs_review`) rather
 *      than guessed at — a wrong guess serves twenty pages of the wrong chapter
 *      and nothing downstream notices.
 *
 *   2. THE RIGHT OUTLINE LEVEL IS CHOSEN BY PAGE SPAN, NOT BY DEPTH. Handbooks
 *      nest Volume → Part → Chapter, and the top level is often a dozen Parts of
 *      a hundred pages each — the exact mistake the EPUB parser once made with
 *      nav levels. Parts span ~100 pages, chapters ~10–60: the shallowest level
 *      whose median span looks like a chapter wins.
 *
 *   3. TEXT IS READ COLUMN BY COLUMN. pdf.js hands back positioned glyph runs;
 *      naively concatenating them reads a two-column page left-right-left-right
 *      across the gutter, one line at a time. Runs are sorted into columns by
 *      their x position and each column read top to bottom. That text feeds the
 *      catalogue summaries and the nightly judge; nothing the reader sees is
 *      built from it.
 *
 *   4. THE CHAPTER THE READER GETS IS THE ORIGINAL PAGES. `buildChapterPdf`
 *      copies the chapter's page objects verbatim with pdf-lib — figures,
 *      tables, typesetting untouched — and trims the margins to the text block.
 *      The Boox Go 7's article mode reflows a two-column page column by column
 *      on the device itself (owner-verified), which is why nothing here tries
 *      to rebuild an EPUB from extracted text: that was built, and it lost
 *      exactly what a handbook's methods chapters are made of. The crop is
 *      guarded: only when the result is a plausible fraction of the page, and
 *      never on rotated pages.
 *
 *   5. NO BOOKMARKS IS NOT THE END. A PDF without an outline still gets
 *      chapters when its chapter openers are typeset as such: a large heading
 *      at the top of a page is a chapter start (`chaptersFromHeadings`) — the
 *      same "derived, not declared" rung the EPUB parser has for a book with no
 *      nav. Reported as `chapterSource: "headings"` so the catalogue and the
 *      probe can say the boundaries are the typesetter's, not the author's.
 *
 * pdf-lib cannot read outlines or text, unpdf (pdf.js) cannot write — hence
 * both. Nothing here touches the network or the database.
 *
 * SECTIONS (grep "^// §"):
 *   §1 Types and errors · §2 Text: column-aware page reading · §3 Document access and chapter text
 *   §4 Chapters from the outline · §5 Parsing · §6 The chapter the reader gets
 */
import { PDFDocument, PDFName } from "pdf-lib";
import { getDocumentProxy } from "unpdf";
import { MATTER, MIN_CHAPTER_WORDS, countWords } from "./epub";
import type { CatalogueBook, CatalogueChapter } from "./library";

// §1 Types and errors
export interface PdfChapter {
  /** Stable index into ParsedPdf.chapters — what the database stores. */
  ordinal: number;
  title: string;
  /** 1-based, inclusive, file-absolute (NOT printed folios). */
  startPage: number;
  endPage: number;
  /** 0 until the pages have been extracted (see `extractPdfText`). */
  wordCount: number;
  /** Apparatus by title (contents, index, contributors …). */
  matter: boolean;
  /** Outline depth the entry came from — a diagnostic, not a behaviour. */
  depth: number;
}

/** Text bounding box of one page in PDF user space (origin bottom-left). */
export interface PageBox { x0: number; y0: number; x1: number; y1: number }

export interface ParsedPdf {
  format: "pdf";
  title: string;
  author: string;
  pageCount: number;
  chapters: PdfChapter[];
  /** Where the chapters came from: the PDF's own bookmarks, or — failing those —
   *  large headings at the tops of pages. "none" means neither — refused. */
  chapterSource: "outline" | "headings" | "none";
  /** True once every page's text has been extracted (ingestion); the nightly
   *  run extracts only the pages it needs (`extractPdfText(book, from, to)`). */
  textComplete: boolean;
  /** 0-based page index → column-ordered text. Sparse until extracted. */
  pageText: (string | undefined)[];
  /** 0-based page index → structured blocks (the EPUB builder's input). */
  pageBlocks: (PdfBlock[] | undefined)[];
  /** 0-based page index → text bounding box, filled alongside pageText. */
  pageBox: (PageBox | undefined)[];
  /** Retained for slicing (pdf-lib) — and NEVER handed to pdf.js directly,
   *  which transfers (detaches) any buffer it is given; see `openDoc`. */
  bytes: Uint8Array;
  /** The opened pdf.js document, kept so lazy extraction re-uses it. */
  doc?: PdfDoc;
}

export class PdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfError";
  }
}

export function isPdfBytes(bytes: Uint8Array): boolean {
  return bytes.length > 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46; // %PDF
}

// §2 Text: column-aware page reading

/** One positioned glyph run, as pdf.js reports it (user space, origin bottom-left).
 *  `font` is an opaque per-face key: pdf.js exposes no bold/italic flag, but a
 *  bold or italic face IS a different font resource with its own metrics, and
 *  that is enough to tell "set in the body face" from "set in another one". */
export interface TextRun { str: string; x: number; y: number; w: number; h: number; font?: string }

interface Line { y: number; x: number; xEnd: number; text: string; h: number; /** ≥80 % of the glyphs in a non-body face. */ minorityFont: boolean }

/** Fraction of the page height treated as header/footer band. Handbook margins
 *  run ~7 % (54 pt of 792), so 4.5 % only ever catches running heads and folios. */
const BAND = 0.045;
/** A line in the band shorter than this is a running head / page number. */
const BAND_MAX_CHARS = 80;

/** Group runs into lines, join runs inside a line, return top-to-bottom. */
function runsToLines(runs: TextRun[], bodyFont?: string, bodySize = 10): Line[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; h: number; runs: TextRun[] }[] = [];
  for (const r of sorted) {
    const last = lines[lines.length - 1];
    // Same baseline within a third of the glyph height — pdf.js splits one
    // visual line into many runs, and superscripts sit a hair above it.
    if (last && Math.abs(last.y - r.y) <= Math.max(2, last.h * 0.35)) last.runs.push(r);
    else lines.push({ y: r.y, h: r.h || 10, runs: [r] });
  }
  return lines.map((l) => {
    const inOrder = l.runs.sort((a, b) => a.x - b.x);
    let text = "";
    let prevEnd = -Infinity;
    let minorityChars = 0, totalChars = 0;
    for (const r of inOrder) {
      const gap = r.x - prevEnd;
      // A gap wider than a sliver of the glyph height is a word break; pdf.js
      // often hands one word back as several adjacent runs.
      if (text && gap > Math.max(1, (r.h || 10) * 0.12)) text += " ";
      text += r.str;
      totalChars += r.str.length;
      // A body-sized run in a non-body face (bold, italic). Superscripts and
      // footnote markers are small and do not count.
      if (!!bodyFont && !!r.font && r.font !== bodyFont && r.h >= bodySize * 0.8) minorityChars += r.str.length;
      prevEnd = r.x + r.w;
    }
    return {
      y: l.y, x: inOrder[0].x, xEnd: Math.max(...inOrder.map((r) => r.x + r.w)), h: l.h,
      text: text.replace(/\s+/g, " ").trim(),
      minorityFont: totalChars > 0 && minorityChars / totalChars >= 0.8,
    };
  }).filter((l) => l.text);
}

/** One unit of the chapter's structure, as the EPUB builder needs it. */
export interface PdfBlock {
  kind: "h2" | "h3" | "p" | "caption";
  text: string;
  /** First block of a column stream — the only place a paragraph may have
   *  been cut by a column or page break and need healing (pdfChapterBlocks). */
  streamStart?: boolean;
}

/** Join the lines of ONE paragraph: end-of-line hyphens healed when the next
 *  line continues in lowercase, otherwise a space. */
function joinLines(lines: Line[]): string {
  let out = lines[0].text;
  for (let i = 1; i < lines.length; i++) out = joinContinuation(out, lines[i].text);
  return out;
}

/** A line opening with a coordinating word continues a suspension hyphen („Unter-“ / „und Obergrenze“,
 *  „one-“ / „or two-tailed“), never a word split by hyphenation (bug sweep #89). English „to“ stays out (pho-/to). */
const SUSPENSION_NEXT = /^(?:und|oder|sowie|bzw\.?|bis|als\s+auch|and|or)(?![\p{L}\p{N}])/u;

/** Does line `a`'s end hyphen heal into line `b` („Ab-“ + „weichung“ → „Abweichung“)? A letter, then the
 *  hyphen, then a lowercase continuation that is no coordinating word. Shared with the slide reader
 *  (`src/lib/concepts/concept-slide-text.ts › joinWrapped`). */
export const healsLineHyphen = (a: string, b: string): boolean =>
  /[A-Za-zÄÖÜäöüß]-$/.test(a) && /^[a-zäöüß]/.test(b) && !SUSPENSION_NEXT.test(b);

/** `a` + `b` as running text: heal a line-end hyphen, else a space (a suspension hyphen kept). */
function joinContinuation(a: string, b: string): string {
  if (healsLineHyphen(a, b)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

/** Sentence-final punctuation — a paragraph that ends here and short is over. */
const ENDS_SENTENCE = /[.!?…:”"’'\)\]]\s*$/;
/** A figure/table caption opens with its label. */
const CAPTION_START = /^(?:Figure|Fig\.|Table|Tab\.|Box|Plate|Exhibit|Chart|Abbildung|Abb\.|Tabelle|Tab\.)\s*\d/i;
/** Lines that continue a caption block even when they look like body text. */
const CAPTION_TRAILER = /^(?:SOURCE|Source|Sources|Note|Notes|Adapted|Reprinted|From|Data|Quelle|Anmerkung)\b/;
/** Does paragraph `b` continue paragraph `a` across a break?
 *  Yes when `a` did not finish its sentence, or `b` opens in lowercase. */
function continues(a: string, b: string): boolean {
  return !ENDS_SENTENCE.test(a) || /^[a-zäöüß]/.test(b);
}

/**
 * Lines of one column stream → blocks. THE PARAGRAPH RULES, because academic
 * typesetting gives almost nothing away:
 *   - a line set in a clearly bigger face, and short, is a HEADING — so is a
 *     short line set entirely in a NON-body face (bold, italic) that stands
 *     alone (run-in section heads are body-sized bold italic);
 *   - a vertical gap well above the usual leading is a paragraph break — UNLESS
 *     the text plainly continues across it (a column-width figure interrupting
 *     a paragraph leaves exactly this: a gap, no sentence end, lowercase after);
 *   - a FIRST-LINE INDENT is a paragraph break — most handbooks mark paragraphs
 *     by indent alone, with uniform leading, so a gap-only rule collapses a
 *     whole chapter into one block;
 *   - a SHORT line that ends a sentence is the last line of its paragraph;
 *   - a bullet or enumerator opens an item; a hanging indent keeps it together;
 *   - a line opening "Figure 1.11" (…Table, Box) starts a CAPTION block that
 *     absorbs what follows it until a gap or a heading. Captions are handed
 *     back as their own kind so the page layout can take them OUT of the text
 *     flow — a figure is not part of the argument, its caption must not land
 *     mid-sentence.
 */
function linesToBlocks(lines: Line[], bodySize: number): PdfBlock[] {
  if (!lines.length) return [];
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) gaps.push(Math.abs(lines[i - 1].y - lines[i].y));
  // Lower quartile, not median: line spacing is the SMALLEST repeated gap. A
  // median over few gaps can land on a paragraph gap and hide every break.
  const typical = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * 0.25)] : 12;
  const colLeft = Math.min(...lines.map((l) => l.x));
  const colWidth = Math.max(...lines.map((l) => l.xEnd)) - colLeft;
  const indentPt = Math.max(4, bodySize * 0.6);

  const blocks: PdfBlock[] = [];
  let cur: Line[] = [];
  let curKind: "p" | "caption" = "p";
  const flush = () => { if (cur.length) { blocks.push({ kind: curKind, text: joinLines(cur) }); cur = []; curKind = "p"; } };
  /** Consecutive indented lines at one x ending at the previous line — a
   *  hanging/block indent in progress (bullet continuation, quotation). */
  let hangingRun = 0;

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const prev = lines[i - 1];
    const next = lines[i + 1];
    const gap = prev ? Math.abs(prev.y - l.y) : 0;
    const bigGap = gap > typical * 1.6;
    const lineIndented = l.x > colLeft + indentPt;
    const continuesHang = lineIndented && !!prev && prev.x > colLeft + indentPt && Math.abs(prev.x - l.x) < 2;
    const plain = l.text;
    const short = plain.length <= 120;
    const startsItem = /^(?:[•◦▪‣●○■□–—*·]|\(?\d{1,2}[.)]|[a-z][.)])\s/.test(plain);
    const isCaption = CAPTION_START.test(l.text);

    // Headings: by size, or by face when the line stands alone.
    // …or a bare "Chapter 12" / "Teil III" kicker, whose face pdf.js may not
    // distinguish from the body's.
    const kicker = /^(?:Chapter|Kapitel|Part|Teil|Section|Abschnitt|Unit|Lecture)\s+[IVXLC\d]{1,4}\s*[:.]?$/i.test(plain);
    const bySize = (l.h >= bodySize * 1.15 && short) || kicker;
    const standsAlone = !prev || bigGap || ENDS_SENTENCE.test(prev.text) || (blocks.length > 0 && !cur.length);
    const byFace = l.minorityFont && l.h >= bodySize * 0.95 && short && standsAlone && !startsItem && !isCaption && !/[,;]$/.test(plain);
    if (bySize || byFace) {
      flush();
      const kind: PdfBlock["kind"] = l.h >= bodySize * 1.5 ? "h2" : "h3";
      const last = blocks[blocks.length - 1];
      // A heading wrapped onto a second line stays one heading.
      if (last && last.kind === kind && prev && gap <= typical * 1.3 && Math.abs(prev.h - l.h) < 0.5) last.text += " " + l.text;
      else blocks.push({ kind, text: l.text });
      hangingRun = 0;
      continue;
    }

    if (isCaption) {
      flush();
      curKind = "caption";
      cur.push(l);
      hangingRun = 0;
      continue;
    }

    if (cur.length && prev) {
      if (curKind === "caption") {
        // A caption absorbs its continuation: anything close below it, or a
        // trailer line (SOURCE: …), until a real gap.
        if (!bigGap || CAPTION_TRAILER.test(l.text)) { cur.push(l); continue; }
        flush();
      } else {
        // A FIRST-LINE indent: this line steps in, the previous did not — and the
        // following line steps back out. If the following line is indented at the
        // same x, this is a HANGING or block indent (a bullet's continuation, a
        // quotation), which must not be cut into paragraphs line by line.
        const stepsIn = lineIndented && !(prev.x > colLeft + indentPt);
        const hanging = !!next && next.x > colLeft + indentPt && Math.abs(next.x - l.x) < 2;
        const indented = stepsIn && !hanging;
        // Stepping OUT after a hanging block of two or more lines ends that block.
        const stepsOut = hangingRun >= 2 && !lineIndented;
        const prevShort = prev.xEnd < colLeft + colWidth * 0.7 && ENDS_SENTENCE.test(prev.text);
        // A big gap alone is NOT a break when the text plainly runs on across it
        // — the shape a column-width figure leaves in the text it interrupts.
        // STRICTER than the column/page healing: inside a column a big gap is
        // nearly always a real break, so BOTH signs of a cut sentence are
        // required (no sentence end before, lowercase after), not either.
        const runsOn = !ENDS_SENTENCE.test(joinLines(cur)) && /^[a-zäöüß]/.test(l.text);
        const gapBreak = bigGap && !runsOn;
        if (gapBreak || indented || stepsOut || prevShort || startsItem) flush();
      }
    }
    cur.push(l);
    hangingRun = continuesHang ? hangingRun + 1 : lineIndented ? 1 : 0;
  }
  flush();
  return blocks;
}

/** Wide (full-width) lines grouped into vertical bands. */
interface Band { top: number; bottom: number; lines: Line[] }

function groupBands(lines: Line[]): Band[] {
  const bands: Band[] = [];
  for (const l of [...lines].sort((a, b) => b.y - a.y)) {
    const last = bands[bands.length - 1];
    if (last && last.bottom - l.y <= Math.max(last.lines[last.lines.length - 1].h, l.h) * 2.5) {
      last.lines.push(l); last.bottom = Math.min(last.bottom, l.y);
    } else bands.push({ top: l.y + l.h, bottom: l.y, lines: [l] });
  }
  return bands;
}

/** A visual line segment: runs on one baseline with no horizontal gap wider
 *  than a gutter between them. Built for CLASSIFICATION only — the streams are
 *  re-lined by runsToLines afterwards. */
interface Segment { runs: TextRun[]; x: number; xEnd: number; y: number; h: number; text: string }

/**
 * Group runs into line segments: same baseline, then split wherever the gap
 * between two runs is wider than a word space could be (a column gutter).
 * pdf.js routinely hands one visual line back as several runs — "Figure 2.1"
 * and "A schematic …" — and classifying RUNS put the short label in the left
 * column while the rest of the caption went full-width. Classifying the
 * SEGMENT keeps a line together; the gutter split keeps two columns apart.
 */
export function segmentLines(runs: TextRun[]): Segment[] {
  const sorted = [...runs].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows: TextRun[][] = [];
  for (const r of sorted) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].y - r.y) <= Math.max(2, (last[0].h || 10) * 0.35)) last.push(r);
    else rows.push([r]);
  }
  const out: Segment[] = [];
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    let seg: TextRun[] = [];
    let prevEnd = -Infinity;
    const flush = () => {
      if (!seg.length) return;
      out.push({
        runs: seg, x: seg[0].x, xEnd: Math.max(...seg.map((r) => r.x + r.w)), y: seg[0].y, h: seg[0].h,
        text: seg.map((r) => r.str).join(" ").replace(/\s+/g, " ").trim(),
      });
      seg = [];
    };
    for (const r of row) {
      if (seg.length && r.x - prevEnd > Math.max(8, (r.h || 10) * 1.2)) flush();
      seg.push(r); prevEnd = Math.max(prevEnd, r.x + r.w);
    }
    flush();
  }
  return out;
}

/** The key a running head or folio recurs under: digits are page numbers. */
export const runningKey = (text: string) => text.replace(/\d+/g, "#").toLowerCase().replace(/\s+/g, " ").trim();
/** Zone at either edge of the page in which running heads and folios live. */
const RUNNING_ZONE = 0.12;

/**
 * Which texts are running heads / folios, judged across PAGES: a line in the
 * top or bottom zone that recurs (page number aside) on at least three pages,
 * or on 30 % of the pages seen, is furniture. A page's first body line never
 * recurs, however close to the edge it sits — which is why a fixed band can
 * never be made wide enough to catch a head at 40 pt without eating tight-
 * margined body text. Pure numbers in the zones are folios regardless.
 */
export function detectRunningLines(pages: { runs: TextRun[]; width: number; height: number }[]): Set<string> {
  const seen = new Map<string, number>();
  for (const pg of pages) {
    const keys = new Set<string>();
    for (const seg of segmentLines(pg.runs)) {
      const inZone = seg.y > pg.height * (1 - RUNNING_ZONE) || seg.y < pg.height * RUNNING_ZONE;
      if (inZone && seg.text.length <= BAND_MAX_CHARS) keys.add(runningKey(seg.text));
    }
    for (const k of keys) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const threshold = Math.max(3, Math.ceil(pages.length * 0.3));
  const out = new Set<string>();
  for (const [k, n] of seen) if (n >= threshold && k !== "#") out.add(k);
  return out;
}

export interface PageBlockOptions {
  /** Running-head keys detected across pages (detectRunningLines). */
  running?: Set<string>;
}

/**
 * Column-ordered BLOCKS of one page — the page LAYOUT, in one place.
 *
 * A two-column page is not two streams: full-width content (a figure's caption
 * spanning both columns, a wide heading, a wide paragraph) cuts it into
 * vertical BANDS, and the text flows left-then-right INSIDE each band. Read the
 * page as bands from the top: [left, right] of band 1, the wide block, [left,
 * right] of band 2 … Treating wide text as part of the left stream (the
 * obvious shortcut) lands a bottom-of-page caption between the left and right
 * columns, in the middle of a sentence — measured on a real handbook page.
 *
 * CAPTIONS LEAVE THE FLOW. A caption belongs to its figure, not to the
 * argument, so caption blocks — full-width or column-width — are appended at
 * the END of the page, after all the body text, and never heal into a
 * paragraph. Wide NON-caption content (a heading spanning both columns) stays
 * in place.
 *
 * The first body block of the page and of the right stream of every band is
 * flagged `streamStart`, so pdfChapterBlocks can heal a paragraph that a
 * column or page break cut in two.
 */
export function runsToPageBlocks(runs: TextRun[], pageWidth: number, pageHeight: number, opts: PageBlockOptions = {}): PdfBlock[] {
  const clean = runs.filter((r) => r.str && r.str.trim());
  if (!clean.length) return [];

  // Drop running heads and folios. Two rules, either suffices: a short line
  // hugging the very edge (tight band — safe even on one page), or a line in
  // the wider zone whose text RECURS across pages (detectRunningLines), or is a
  // bare number there.
  const top = pageHeight * (1 - BAND);
  const bottom = pageHeight * BAND;
  const zoneTop = pageHeight * (1 - RUNNING_ZONE), zoneBottom = pageHeight * RUNNING_ZONE;
  const furniture = new Set<TextRun>();
  for (const seg of segmentLines(clean)) {
    const inBand = seg.y > top || seg.y < bottom;
    const inZone = seg.y > zoneTop || seg.y < zoneBottom;
    const short = seg.text.length <= BAND_MAX_CHARS;
    const folio = /^[\divxlc]{1,5}$/i.test(seg.text);
    const recurs = !!opts.running && opts.running.has(runningKey(seg.text));
    if ((inBand && short && seg.xEnd - seg.x < pageWidth * 0.6) || (inZone && short && (folio || recurs))) {
      for (const r of seg.runs) furniture.add(r);
    }
  }
  const body = clean.filter((r) => !furniture.has(r));
  // A page that is ONLY furniture (a blank page with its running head and
  // folio) has no content. Falling back to "keep everything" here would hand
  // the running head to the chapter as a paragraph.
  if (!body.length) return [];
  const runsUsed = body;
  // Body size = the CHARACTER-weighted median run height. A plain median over
  // runs is fooled by a sparse chapter-opener page — two title lines and two
  // body lines put the median ON the title size, and the title then is not a
  // heading. Body text always dominates by glyph count, even on such a page.
  const weighted = runsUsed.filter((r) => r.h > 0).map((r) => ({ h: r.h, n: r.str.length })).sort((a, b) => a.h - b.h);
  const totalChars = weighted.reduce((n, w) => n + w.n, 0);
  let bodySize = 10, acc = 0;
  for (const w of weighted) { acc += w.n; if (acc >= totalChars / 2) { bodySize = w.h; break; } }
  // The body face: the font key carrying the most body-sized glyphs.
  const fontChars = new Map<string, number>();
  for (const r of runsUsed) if (r.font && Math.abs(r.h - bodySize) <= bodySize * 0.15) fontChars.set(r.font, (fontChars.get(r.font) ?? 0) + r.str.length);
  const bodyFont = [...fontChars.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];

  // Column test on LINE SEGMENTS, not runs: a segment that ENDS left of the
  // gutter is left-column, one that STARTS right of it is right-column, and
  // one straddling the middle is full-width. Runs alone misfile a short label
  // run ("Figure 2.1") that opens a wide caption line.
  const mid = pageWidth / 2;
  const slack = pageWidth * 0.02;
  const left: TextRun[] = [], right: TextRun[] = [], wide: TextRun[] = [];
  for (const seg of segmentLines(runsUsed)) {
    if (seg.xEnd <= mid + slack) left.push(...seg.runs);
    else if (seg.x >= mid - slack) right.push(...seg.runs);
    else wide.push(...seg.runs);
  }
  const twoColumn = left.length >= runsUsed.length * 0.2 && right.length >= runsUsed.length * 0.2;

  const flow: PdfBlock[] = [];
  const captions: PdfBlock[] = [];
  const emit = (blocks: PdfBlock[], markStart: boolean) => {
    let first = true;
    for (const b of blocks) {
      if (b.kind === "caption") { captions.push(b); continue; }
      if (markStart && first && b.kind === "p") b.streamStart = true;
      first = false;
      flow.push(b);
    }
  };

  if (!twoColumn) {
    emit(linesToBlocks(runsToLines(runsUsed, bodyFont, bodySize), bodySize), true);
    return [...flow, ...captions];
  }

  // Bands of wide content split the page; columns flow inside each band gap.
  const wideLines = runsToLines(wide, bodyFont, bodySize);
  const bands = groupBands(wideLines);
  // A short line just under a wide band that continues it (a caption's last
  // line that happened to end before the gutter, a "SOURCE:" trailer) is part
  // of that band, not a one-line column.
  const leftLines = runsToLines(left, bodyFont, bodySize);
  const rightLines = runsToLines(right, bodyFont, bodySize);
  const absorbed = new Set<Line>();
  for (const band of bands) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const l of [...leftLines, ...rightLines]) {
        if (absorbed.has(l)) continue;
        const lastLine = band.lines[band.lines.length - 1];
        const isTrailer = CAPTION_TRAILER.test(l.text);
        // A continuation line sits one leading below; a "SOURCE:" trailer is
        // often set a blank line further down — allow that for trailers only.
        const closeBelow = l.y < band.bottom && band.bottom - l.y <= Math.max(lastLine.h, l.h) * (isTrailer ? 3.5 : 1.8);
        const alignedLeft = Math.abs(l.x - Math.min(...band.lines.map((b) => b.x))) <= 6;
        const isCaptionBand = band.lines.some((b) => CAPTION_START.test(b.text));
        if (closeBelow && (alignedLeft || CAPTION_TRAILER.test(l.text)) && (isCaptionBand || CAPTION_TRAILER.test(l.text))) {
          band.lines.push(l); band.bottom = l.y; absorbed.add(l); changed = true;
        }
      }
    }
  }
  const colL = leftLines.filter((l) => !absorbed.has(l));
  const colR = rightLines.filter((l) => !absorbed.has(l));

  // Regions between bands, top to bottom. Region k spans (band k-1 bottom, band k top).
  const edges = [Infinity, ...bands.flatMap((b) => [b.top, b.bottom]), -Infinity];
  for (let k = 0; k < bands.length + 1; k++) {
    const hi = edges[2 * k], lo = edges[2 * k + 1];
    const inRegion = (l: Line) => l.y < hi && l.y >= lo;
    emit(linesToBlocks(colL.filter(inRegion), bodySize), true);
    emit(linesToBlocks(colR.filter(inRegion), bodySize), true);
    const band = bands[k];
    if (band) {
      // Wide content in place, NOT a stream start: a caption must never heal
      // into the sentence above it, and a wide heading is its own thing.
      emit(linesToBlocks(band.lines.sort((a, b) => b.y - a.y), bodySize), false);
    }
  }
  return [...flow, ...captions];
}

const blocksToText = (blocks: PdfBlock[]): string => blocks.map((b) => b.text).join("\n\n");

/** Column-ordered text of one page (the catalogue's and the judge's view). */
export function runsToPageText(runs: TextRun[], pageWidth: number, pageHeight: number): string {
  return blocksToText(runsToPageBlocks(runs, pageWidth, pageHeight));
}

/** Union box of a page's runs — the text block the crop trims to. */
function runsToBox(runs: TextRun[]): PageBox | undefined {
  const clean = runs.filter((r) => r.str.trim() && r.w > 0);
  if (!clean.length) return undefined;
  return {
    x0: Math.min(...clean.map((r) => r.x)),
    y0: Math.min(...clean.map((r) => r.y)),
    x1: Math.max(...clean.map((r) => r.x + r.w)),
    y1: Math.max(...clean.map((r) => r.y + r.h)),
  };
}

// §3 Document access and chapter text
type PdfDoc = Awaited<ReturnType<typeof getDocumentProxy>>;

/** Open a pdf.js document over a COPY of the bytes. pdf.js posts the buffer to
 *  its (loopback) worker with a transfer list, which DETACHES the caller's
 *  ArrayBuffer: a second open on the same bytes dies with DataCloneError, and
 *  pdf-lib handed the same Uint8Array afterwards would slice an empty buffer.
 *  Measured the moment the tests opened one book twice. */
export async function openDoc(bytes: Uint8Array): Promise<PdfDoc> {
  // verbosity 0 = errors only: pdf.js otherwise prints a "TT: undefined
  // function" warning for every TrueType quirk, once per page, into the log.
  return getDocumentProxy(new Uint8Array(bytes), { verbosity: 0 });
}

/** A text item's string as `pageRuns` keeps it: U+0000 dropped — a font whose
 *  ToUnicode maps a glyph (a bullet, a symbol) to <0000> hands it back as text, and
 *  stored page text, titles and chapters would carry it into every prompt (agy's
 *  argv takes none). A second read of a page compares through it too
 *  (`src/lib/concepts/concept-pages.ts › withSymbolArrows`). */
export const itemText = (str: string) => str.replace(/\0/g, "");

/** The positioned runs of one page, plus its size. */
export async function pageRuns(doc: PdfDoc, pageIndex: number): Promise<{ runs: TextRun[]; width: number; height: number }> {
  const page = await doc.getPage(pageIndex + 1);
  const vp = page.getViewport({ scale: 1 });
  const tc = await page.getTextContent();
  const styles = (tc.styles ?? {}) as Record<string, { fontFamily?: string; ascent?: number; descent?: number }>;
  // Font KEY from the face's metrics, not its id: pdf.js names every subset of
  // one face differently (g_d0_f2, g_d0_f3 …) while a bold or italic face has
  // its own ascent/descent — so metrics merge the subsets and keep the faces.
  const fontKey = (id?: string) => {
    if (!id) return undefined;
    const st = styles[id];
    return st ? `${st.fontFamily ?? ""}|${(st.ascent ?? 0).toFixed(3)}|${(st.descent ?? 0).toFixed(3)}` : id;
  };
  const runs: TextRun[] = [];
  for (const it of tc.items as Array<{ str?: string; transform?: number[]; width?: number; height?: number; fontName?: string }>) {
    if (typeof it.str !== "string" || !it.transform) continue;
    runs.push({ str: itemText(it.str), x: it.transform[4], y: it.transform[5], w: it.width ?? 0, h: it.height ?? Math.abs(it.transform[3]) ?? 10, font: fontKey(it.fontName) });
  }
  return { runs, width: vp.width, height: vp.height };
}

/** One page's runs → its text, blocks and text box. */
function extractPage(pg: { runs: TextRun[]; width: number; height: number }, opts: PageBlockOptions): { text: string; blocks: PdfBlock[]; box: PageBox | undefined } {
  const blocks = runsToPageBlocks(pg.runs, pg.width, pg.height, opts);
  return { text: blocksToText(blocks), blocks, box: runsToBox(pg.runs) };
}

/** Extract the text (and text box) of pages [from, to] — 1-based, inclusive —
 *  into the book's cache. Idempotent; already-extracted pages are skipped. */
export async function extractPdfText(book: ParsedPdf, from = 1, to = book.pageCount): Promise<void> {
  const doc = book.doc ?? (book.doc = await openDoc(book.bytes));
  const lo = Math.max(1, from), hi = Math.min(book.pageCount, to);
  // Two passes: every page's runs first, so running heads can be recognised
  // by RECURRENCE across the range, then the blocks with that knowledge.
  const pending: { p: number; pg: { runs: TextRun[]; width: number; height: number } }[] = [];
  for (let p = lo; p <= hi; p++) {
    if (book.pageText[p - 1] !== undefined) continue;
    pending.push({ p, pg: await pageRuns(doc, p - 1) });
  }
  const running = detectRunningLines(pending.map((x) => x.pg));
  for (const { p, pg } of pending) {
    const { text, blocks, box } = extractPage(pg, { running });
    book.pageText[p - 1] = text;
    book.pageBlocks[p - 1] = blocks;
    book.pageBox[p - 1] = box;
  }
  fillChapterWordCounts(book);
  book.textComplete = book.pageText.length === book.pageCount && book.pageText.every((t) => t !== undefined);
}

/** Word counts for every chapter whose pages are all extracted. */
function fillChapterWordCounts(book: ParsedPdf): void {
  for (const c of book.chapters) {
    if (c.wordCount !== 0) continue;
    let n = 0, complete = true;
    for (let p = c.startPage; p <= c.endPage; p++) {
      const t = book.pageText[p - 1];
      if (t === undefined) { complete = false; break; }
      n += countWords(t);
    }
    if (complete) c.wordCount = n;
  }
}

/** A chapter from a stored page range — what the nightly run builds from the
 *  LibraryChapter row, so serving never depends on re-deriving the boundaries
 *  (a parser change could shift ordinals; the stored pages cannot move). */
export function pdfChapterFromRange(ordinal: number, title: string, startPage: number, endPage: number, wordCount = 0): PdfChapter {
  return { ordinal, title, startPage: Math.max(1, startPage), endPage: Math.max(startPage, endPage), wordCount, matter: false, depth: 0 };
}

/** Plain text of a chapter — what the nightly judge and the catalogue read.
 *  Built from the HEALED blocks (pdfChapterBlocks), so a paragraph cut by a
 *  column or page break reads as one and captions sit after the body. Pages
 *  not yet extracted read as empty; callers extract the range first. */
export function pdfChapterText(book: ParsedPdf, chapter: PdfChapter): string {
  return blocksToText(pdfChapterBlocks(book, chapter)).trim();
}

export function pdfChapterExcerpt(book: ParsedPdf, chapter: PdfChapter, words = 500): string {
  const all = pdfChapterText(book, chapter).split(/\s+/).filter(Boolean);
  return all.length <= words ? all.join(" ") : `${all.slice(0, words).join(" ")} …`;
}

/**
 * The chapter's blocks in reading order, with paragraphs HEALED across column
 * and page breaks: a stream's first paragraph is glued onto the previous
 * paragraph when the previous one did not finish its sentence (or this one
 * opens in lowercase). A hyphen at the seam is healed the same way as inside a
 * paragraph. A duplicate of the chapter title at the top is dropped.
 */
export function pdfChapterBlocks(book: ParsedPdf, chapter: PdfChapter): PdfBlock[] {
  const out: PdfBlock[] = [];
  for (let p = chapter.startPage; p <= chapter.endPage; p++) {
    for (const b of book.pageBlocks[p - 1] ?? []) {
      const last = out[out.length - 1];
      if (b.kind === "p" && b.streamStart && last?.kind === "p" && continues(last.text, b.text)) {
        last.text = joinContinuation(last.text, b.text);
        continue;
      }
      out.push({ kind: b.kind, text: b.text });
    }
  }
  // A heading among the opening blocks that repeats the chapter's own title is
  // the title, not content — dropped. Looked for among the first three blocks,
  // not only the first: a "Chapter 12" kicker or a stray line may precede it.
  const norm = (t: string) => t.toLowerCase().replace(/[^a-z0-9äöüß]+/g, " ").trim();
  const title = norm(chapter.title);
  const dup = out.slice(0, 3).findIndex((b) => b.kind !== "p" && norm(b.text).length > 3 && (title.includes(norm(b.text).slice(0, 40)) || norm(b.text).includes(title.slice(0, 40))));
  if (dup >= 0) out.splice(dup, 1);
  return out;
}

// §4 Chapters from the outline

interface OutlineEntry { title: string; page: number; depth: number; hasChildren: boolean }

type OutlineNode = { title: string; dest: unknown; url?: string | null; items?: OutlineNode[] };

async function flattenOutline(doc: PdfDoc, nodes: OutlineNode[], depth: number, out: OutlineEntry[]): Promise<void> {
  for (const n of nodes) {
    let page = -1;
    try {
      let dest: unknown = n.dest;
      if (typeof dest === "string") dest = await doc.getDestination(dest);
      if (Array.isArray(dest) && dest[0] && typeof dest[0] === "object") page = await doc.getPageIndex(dest[0] as never);
      else if (Array.isArray(dest) && typeof dest[0] === "number") page = dest[0]; // some producers store the index directly
    } catch {
      /* unresolvable destination — the entry is skipped below */
    }
    const title = (n.title || "").replace(/\s+/g, " ").trim();
    if (page >= 0 && title) out.push({ title, page, depth, hasChildren: !!n.items?.length });
    if (n.items?.length) await flattenOutline(doc, n.items, depth + 1, out);
  }
}

/** Part-divider titles — never reading, whatever their length. */
const PART_TITLE = /^\s*(part|teil|section|volume|band|book)\s+[ivxlc\d]+\b/i;

/**
 * Pick the outline level that holds CHAPTERS and turn it into page ranges.
 *
 * The rule is span, not depth: a level whose entries typically run 4–80 pages
 * is chapters; a level whose entries run longer is parts or volumes. The
 * shallowest chapter-looking level wins, and leaves ABOVE it (a top-level
 * "Introduction" sitting beside the Parts) are kept so nothing that has no
 * children is lost. Exported for the tests.
 */
export function chaptersFromOutline(entries: OutlineEntry[], pageCount: number): { chapters: PdfChapter[]; level: number } {
  if (!entries.length) return { chapters: [], level: -1 };
  const maxDepth = Math.max(...entries.map((e) => e.depth));
  const median = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : 0);
  const isApparatus = (e: OutlineEntry) => MATTER.test(e.title) || PART_TITLE.test(e.title);

  /** The entries that could be reading at this depth, with their page spans.
   *  Matter and "Part N" titles are excluded from the STATISTICS (a Contents
   *  entry of two pages drags a median down until a Parts level looks like
   *  chapters) but not from the final list, where they are merely flagged. */
  const stats = (depth: number) => {
    const at = entries.filter((e) => e.depth === depth).sort((a, b) => a.page - b.page);
    const spans = at.map((e, i) => (i + 1 < at.length ? at[i + 1].page : pageCount) - e.page);
    const body = at.map((e, i) => ({ e, span: spans[i] })).filter(({ e, span }) => !isApparatus(e) && span >= 1);
    return {
      count: body.length,
      median: median(body.map((b) => b.span)),
      withChildren: body.filter((b) => b.e.hasChildren).length,
      partTitled: at.filter((e) => PART_TITLE.test(e.title)).length,
      total: at.length,
    };
  };

  let level = -1;
  for (let d = 0; d <= maxDepth; d++) {
    const here = stats(d);
    if (here.count < 4 || here.median < 3 || here.median > 80) continue;
    // Does this level CONTAIN the chapters rather than BE them? Three signs,
    // any one of which says "go one deeper": most entries are titled like
    // Parts; or the entries have children whose spans are themselves
    // chapter-sized (≥ 6 pages — sections never average that) AND either these
    // entries run ≥ 2.5× longer than their children or the children are at
    // least twice as many. Chapters with sections underneath fail the 6-page
    // test and are kept; Parts with chapters underneath pass it and are skipped.
    if (d < maxDepth) {
      const below = stats(d + 1);
      const titledLikeParts = here.total > 0 && here.partTitled >= Math.ceil(here.total / 2);
      const containsChapters =
        here.withChildren >= Math.ceil(here.count / 2) &&
        below.count >= 4 && below.median >= 6 && below.median <= 80 &&
        (here.median >= 2.5 * below.median || below.count >= 2 * here.count);
      if (titledLikeParts || containsChapters) continue;
    }
    level = d;
    break;
  }
  if (level < 0) {
    // Nothing looks like a chapter run; fall back to the shallowest level with
    // at least three non-apparatus entries — a thin book with three long
    // chapters, or a book whose Parts are all there is (its Part titles are
    // then flagged as matter and nothing is readable: an honest refusal).
    // …or, failing even that, whatever the shallowest level holds: two
    // chapters are still two chapters, and ingestion's own "fewer than three"
    // rule refuses them with a message that names the count.
    for (let d = 0; d <= maxDepth; d++) if (stats(d).count >= 3 || entries.filter((e) => e.depth === d).length >= 3) { level = d; break; }
    if (level < 0) for (let d = 0; d <= maxDepth; d++) if (stats(d).count >= 1) { level = d; break; }
  }
  if (level < 0) return { chapters: [], level: -1 };

  const chosen = entries
    .filter((e) => e.depth === level || (e.depth < level && !e.hasChildren))
    .sort((a, b) => a.page - b.page || a.depth - b.depth);

  // Same page, same title → one entry (duplicated bookmarks happen).
  const dedup: OutlineEntry[] = [];
  for (const e of chosen) {
    const last = dedup[dedup.length - 1];
    if (last && last.page === e.page && last.title.toLowerCase() === e.title.toLowerCase()) continue;
    dedup.push(e);
  }

  const chapters: PdfChapter[] = dedup.map((e, i) => {
    const next = dedup[i + 1];
    const startPage = e.page + 1;
    // The next chapter's first page may carry the tail of this one; it is
    // included here too — over-delivering a page beats cutting a paragraph.
    const endPage = next ? Math.max(startPage, next.page + 1 - (next.page > e.page ? 1 : 0)) : pageCount;
    return {
      ordinal: i,
      title: e.title,
      startPage,
      endPage: Math.min(Math.max(endPage, startPage), pageCount),
      wordCount: 0,
      matter: MATTER.test(e.title) || PART_TITLE.test(e.title),
      depth: e.depth,
    };
  });
  return { chapters, level };
}

/**
 * Chapters for a PDF with NO outline: a large heading at the top of a page is a
 * chapter opener. Needs every page's blocks, so it runs at ingestion (where the
 * text is extracted anyway) and in the probe — the nightly run serves from the
 * stored page ranges and never has to re-derive these.
 *
 * Two openers on adjacent pages are one opener (a part-title page followed by
 * the chapter's first page): the later wins. Fewer than three openers is not a
 * book with chapters — "none", and the ingest refuses rather than guesses.
 */
export function chaptersFromHeadings(pageBlocks: (PdfBlock[] | undefined)[], pageCount: number): PdfChapter[] {
  const starts: { page: number; title: string }[] = [];
  for (let p = 0; p < pageCount; p++) {
    const head = (pageBlocks[p] ?? []).slice(0, 3);
    const h2s = head.filter((b) => b.kind === "h2");
    if (!h2s.length) continue;
    const title = h2s.map((b) => b.text).join(": ").replace(/\s+/g, " ").trim();
    if (title.length < 3) continue;
    starts.push({ page: p, title });
  }
  const dedup = starts.filter((s, i) => !(starts[i + 1] && starts[i + 1].page - s.page <= 1));
  if (dedup.length < 3) return [];
  return dedup.map((s, i) => ({
    ordinal: i,
    title: s.title,
    startPage: s.page + 1,
    endPage: dedup[i + 1] ? Math.max(s.page + 1, dedup[i + 1].page) : pageCount,
    wordCount: 0,
    matter: MATTER.test(s.title) || PART_TITLE.test(s.title),
    depth: 0,
  }));
}

// §5 Parsing

export interface ParsePdfOptions {
  /** Extract every page's text now (ingestion: word counts + excerpts). The
   *  nightly run passes false and extracts only the candidates' pages. */
  extractText?: boolean;
}

export async function parsePdfBook(bytes: Uint8Array, opts: ParsePdfOptions = {}): Promise<ParsedPdf> {
  if (!isPdfBytes(bytes)) throw new PdfError("not a PDF (no %PDF header)");
  let doc: PdfDoc;
  try {
    doc = await openDoc(bytes);
  } catch (err) {
    throw new PdfError(`unreadable PDF: ${err instanceof Error ? err.message : err}`);
  }

  const pageCount = doc.numPages;
  if (!pageCount) throw new PdfError("the PDF has no pages");

  let title = "", author = "";
  try {
    const meta = await doc.getMetadata();
    const info = (meta?.info ?? {}) as Record<string, unknown>;
    title = String(info.Title ?? "").trim();
    author = String(info.Author ?? "").trim();
  } catch { /* metadata is a nicety */ }

  const entries: OutlineEntry[] = [];
  try {
    const outline = (await doc.getOutline()) as OutlineNode[] | null;
    if (outline?.length) await flattenOutline(doc, outline, 0, entries);
  } catch { /* no outline → refused below */ }

  const { chapters } = chaptersFromOutline(entries, pageCount);

  const book: ParsedPdf = {
    format: "pdf",
    title: title || "(untitled)",
    author: author || "(unknown)",
    pageCount,
    chapters,
    chapterSource: chapters.length ? "outline" : "none",
    textComplete: false,
    pageText: new Array(pageCount),
    pageBlocks: new Array(pageCount),
    pageBox: new Array(pageCount),
    bytes,
    doc,
  };

  // A title that is the filename-ish junk producers leave ("Microsoft Word -
  // handbook.docx") is not a title; the first big line of page 1 usually is.
  if ((!title || /\.(docx?|indd|pdf)$/i.test(title) || /^microsoft word/i.test(title)) && pageCount) {
    try {
      const { text } = extractPage(await pageRuns(doc, 0), {});
      const first = text.split("\n").map((l) => l.trim()).find((l) => l.length >= 8 && l.length <= 140);
      if (first) book.title = first;
    } catch { /* keep whatever we had */ }
  }

  if (opts.extractText) {
    await extractPdfText(book);
    if (book.chapterSource === "none") {
      const derived = chaptersFromHeadings(book.pageBlocks, pageCount);
      if (derived.length) {
        book.chapters = derived;
        book.chapterSource = "headings";
        fillChapterWordCounts(book);
      }
    }
  }
  return book;
}

/** Chapters worth recommending. Word counts are only trusted once extracted —
 *  before that, only the title filter applies. */
export function readablePdfChapters(book: ParsedPdf): PdfChapter[] {
  return book.chapters.filter((c) => !c.matter && (!book.textComplete || c.wordCount >= MIN_CHAPTER_WORDS));
}

/** Adapter for the catalogue prompt builder (src/lib/reading/library.ts). */
export function catalogueBookFromPdf(book: ParsedPdf): CatalogueBook {
  return {
    title: book.title,
    author: book.author,
    excerpt: (chapter: CatalogueChapter, words: number) => {
      const c = book.chapters.find((x) => x.ordinal === chapter.ordinal);
      return c ? pdfChapterExcerpt(book, c, words) : "";
    },
  };
}

// §6 The chapter the reader gets

/** Padding around the text block when trimming margins, in points. */
const CROP_PAD = 14;

/** Trimmed box for a chapter: percentile bounds over its pages, so one stray
 *  running head or a wide figure on a single page cannot dictate the crop. */
export function chapterCropBox(boxes: (PageBox | undefined)[]): PageBox | null {
  const bs = boxes.filter((b): b is PageBox => !!b && b.x1 > b.x0 && b.y1 > b.y0);
  if (bs.length < 1) return null;
  const pct = (xs: number[], p: number) => {
    const s = [...xs].sort((a, b) => a - b);
    return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))];
  };
  return {
    x0: pct(bs.map((b) => b.x0), 0.1) - CROP_PAD,
    y0: pct(bs.map((b) => b.y0), 0.1) - CROP_PAD,
    x1: pct(bs.map((b) => b.x1), 0.9) + CROP_PAD,
    y1: pct(bs.map((b) => b.y1), 0.9) + CROP_PAD,
  };
}

export interface BuildChapterPdfOptions {
  /** Trim margins to the chapter's text block. Default on. */
  crop?: boolean;
}

/**
 * A standalone PDF of exactly the chapter's pages, copied verbatim.
 *
 * Needs the chapter's pages extracted if `crop` is wanted (the text boxes come
 * from extraction); without them the pages are copied untrimmed. The crop is
 * applied per page as a CropBox — the page content is untouched, readers just
 * show less margin — and only when the result is 30–97 % of the page and the
 * page is unrotated, so a page whose text box is nonsense keeps its margins.
 */
export async function buildChapterPdf(book: ParsedPdf, chapter: PdfChapter, opts: BuildChapterPdfOptions = {}): Promise<Uint8Array> {
  const crop = opts.crop ?? true;
  const src = await PDFDocument.load(book.bytes, { ignoreEncryption: true, updateMetadata: false });
  const out = await PDFDocument.create();
  const indices: number[] = [];
  for (let p = chapter.startPage; p <= chapter.endPage; p++) indices.push(p - 1);
  if (!indices.length) throw new PdfError(`chapter ${chapter.ordinal} ("${chapter.title}") spans no pages`);

  const copied = await out.copyPages(src, indices);
  const box = crop ? chapterCropBox(indices.map((i) => book.pageBox[i])) : null;

  for (let k = 0; k < copied.length; k++) {
    const page = copied[k];
    out.addPage(page);
    if (!box) continue;
    if (page.getRotation().angle !== 0) continue;
    const media = page.getMediaBox();
    const x0 = Math.max(media.x, box.x0), y0 = Math.max(media.y, box.y0);
    const x1 = Math.min(media.x + media.width, box.x1), y1 = Math.min(media.y + media.height, box.y1);
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) continue;
    const frac = (w * h) / (media.width * media.height);
    if (frac < 0.3 || frac > 0.97) continue;
    page.setCropBox(x0, y0, w, h);
  }

  out.setTitle(chapter.title);
  if (book.author !== "(unknown)") out.setAuthor(book.author);
  out.setSubject(book.title);
  // No /Outlines in the slice: a single chapter needs no bookmarks, and a
  // stale outline pointing at pages that are no longer here confuses readers.
  out.catalog.delete(PDFName.of("Outlines"));
  return out.save({ useObjectStreams: true });
}
