/**
 * Page intake for the Konzept-Lernen team engine (book §5.2.1, D46): a lecture PDF or Word file
 * becomes numbered pages the whole team cites. No model call, no database.
 *
 * The page model, the refusals and the draft helpers are `concept-page-model.ts`; slides and
 * handouts are read box by box in `concept-slide-text.ts` (the handbook reader
 * `src/lib/reading/pdf-book.ts › extractPdfText` would delete a recurring slide title and split
 * every page down the middle); Word files are paged in `concept-docx-pages.ts`. Only a
 * `document` takes the handbook reader.
 *
 * WHAT A PAGE SHOWS BESIDE TEXT comes from pdf.js's operator list: images with the area they are
 * painted at (a logo is no figure, a background every text page carries is no content) and drawn
 * paths. No rasterizer exists; a "page image" is a one-page cut PDF (`buildPagesPdf`). [P9h5] The
 * fonts it sets tell a Wingdings arrow from a letter (`› withSymbolArrows`).
 *
 * Refused before any spend (`concept-page-model.ts › SourceRefusal`): anything but PDF/DOCX (415),
 * a scan (≥ 50 % textless pages), a file without text, and a PDF pdf.js cannot read or pdf-lib
 * cannot cut (broken, encrypted).
 *
 * SECTIONS (grep "^// §"):
 *   §1 Entry points, content pages · §2 PDF pages · §3 Duplicates
 */
import { createHash } from "crypto";
import { PDFDocument } from "pdf-lib";
import { getResolvedPDFJS } from "unpdf";
import {
  detectRunningLines, isPdfBytes, itemText, openDoc, pageRuns, runningKey, runsToPageBlocks, segmentLines, type TextRun,
} from "@/lib/reading/pdf-book";
import {
  DOC_PAGE_MAX, SourceRefusal, TEXTLESS_WORDS, TITLE_MAX, draftOf, dropRunningLines, errText, summarise, type SourceExtract, type SourceLayout,
  type SourcePageDraft,
} from "@/lib/concepts/concept-page-model";
import {
  HANDOUT_TITLE, RECUR_SHARE, bodySizeOf, inBand, slidePages, stripBands, tableRowsOf, titleLike, type PageRead, type Seg, type SegPage,
} from "@/lib/concepts/concept-slide-text";
import { fragmentsOf } from "@/lib/concepts/concept-slide-lists";
import { docxPages } from "@/lib/concepts/concept-docx-pages";

const SLIDE_RATIO = 1.2;                     // width / height of a slide page
const HANDOUT_APART = 0.25;                  // a handout's two titles lie ≥ 25 % of the height apart
const FIGURE_AREA = 0.015, DRAWN_EXTRA = 3;
/** [P9h5, SYS10-7] A page whose largest non-template figure covers at least this share of it (≈ ⅓,
 *  clipped to the page) is planned for the transcriber whatever its caption (`largeFigure`): run 10's
 *  screenshots p9 and p11–p15 cover 31.6–44.5 % of their pages under a running sub-heading and 6–12
 *  caption words; p12–p14 (31.6–33.1 %, 14–16 body words without that sub-heading) are planned by
 *  nothing else. [P9h5 review, COR-1, GEN-01] It makes no picture body: the rule also plans text slides
 *  the Reader skips (run 10's title, opening, literature and section slides p1, p2, p6, p20, 48.7–59.7 %;
 *  p6 lists 144 words beside its book covers), whose kept transcript would have lifted the skip. */
const PICTURE_SHARE = 0.3;
/** A figure-heavy page: at least this many short fragments, making at least this share of its segments. */
const FIGURE_FRAGMENTS = 6, FIGURE_FRAGMENT_SHARE = 0.6;

// §1 Entry points, content pages

const isZip = (b: Uint8Array) => b.length > 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** One uploaded file → its pages, or a `SourceRefusal`. The bytes decide the format, never the name. */
export async function extractSourcePages(file: { name: string; mimeType: string; bytes: Uint8Array }): Promise<SourceExtract> {
  const { name, mimeType, bytes } = file;
  let out: SourceExtract;
  if (isPdfBytes(bytes)) out = await extractPdf(bytes);
  else if (isZip(bytes)) {
    const doc = docxPages(bytes);
    out = summarise("docx", "document", doc.pages, doc.warnings);
  } else {
    const claimed = /\.(pdf|docx)$/i.test(name) || mimeType === "application/pdf" || mimeType === DOCX_MIME;
    throw new SourceRefusal(claimed ? "unreadable" : "format", `${name} (${mimeType || "?"})`);
  }
  if (out.stats.words < TEXTLESS_WORDS) throw new SourceRefusal("empty", name);
  return out;
}

/** A PDF of exactly these 1-based file pages, in the order given (duplicates and pages outside the
 *  file dropped), copied verbatim with pdf-lib — the one cutter of the team (P2-SPEC-05). */
export async function buildPagesPdf(bytes: Uint8Array, pages: readonly number[]): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  if (src.isEncrypted) throw new Error("verschlüsselte PDF — Seiten lassen sich nicht ausschneiden");
  const count = src.getPageCount();
  const indices = [...new Set(pages)].filter((p) => Number.isInteger(p) && p >= 1 && p <= count).map((p) => p - 1);
  if (!indices.length) throw new Error(`keine gültigen Seiten (${pages.join(", ")}) in einer PDF mit ${count} Seiten`);
  const out = await PDFDocument.create();
  for (const page of await out.copyPages(src, indices)) out.addPage(page);
  return out.save();
}

/**
 * [P9b] How many pages of one file carry content (decision a of 2026-09-29: the week's T1 budget
 * is split over the uploads by it): a page with at least TEXTLESS_WORDS body words
 * (`SourcePageDraft.bodyWords`: header and source lines aside) or a picture body (it is
 * transcribed, decision b) — never a textless page without a picture, a blank page or a divider —
 * and no repeat of an earlier page of the file (the same text, a picture-body page aside: two
 * pictures under one title differ). An upload's count is the sum over its files.
 */
export function contentPagesOf(pages: readonly Pick<SourcePageDraft, "text" | "bodyWords" | "pictureBody">[]): number {
  const seen = new Set<string>();
  let n = 0;
  for (const p of pages) {
    const key = p.text.toLowerCase().replace(/\s+/g, " ").trim();
    const repeat = !p.pictureBody && !!key && seen.has(key);
    if (key) seen.add(key);
    if (!repeat && (p.pictureBody || p.bodyWords >= TEXTLESS_WORDS)) n++;
  }
  return n;
}

// §2 PDF pages

type PdfDoc = Awaited<ReturnType<typeof openDoc>>;
type PdfPageProxy = Awaited<ReturnType<PdfDoc["getPage"]>>;
type OpCodes = Awaited<ReturnType<typeof getResolvedPDFJS>>["OPS"];
type Matrix = number[];
/** An image as painted: its box in user space, its area in pt² and its pixel size (`id`). */
interface Painted { x0: number; y0: number; x1: number; y1: number; area: number; id: string }
/** What a page paints beside text, and [P9h5] the fonts it sets (pdf.js ids); null when pdf.js's
 *  operator list failed. */
interface Ink { images: Painted[]; paints: number; fonts: string[] }
/** `view` [P9h5]: the visible page box in user space (pdf.js's `view`), where images are painted. */
interface PdfPage extends SegPage { runs: TextRun[]; width: number; ink: Ink | null; view: number[] }

async function extractPdf(bytes: Uint8Array): Promise<SourceExtract> {
  // pdf-lib must be able to cut this file later (Reader parts, builders' figure pages).
  try {
    const cutter = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    if (cutter.isEncrypted) throw new SourceRefusal("encrypted");
  } catch (err) {
    throw err instanceof SourceRefusal ? err : new SourceRefusal("unreadable", `pdf-lib: ${errText(err)}`);
  }
  let doc: PdfDoc;
  try {
    doc = await openDoc(bytes);
  } catch (err) {
    throw new SourceRefusal("unreadable", `pdf.js: ${errText(err)}`);
  }
  try {
    let ops: OpCodes | null = null;
    try { ops = (await getResolvedPDFJS()).OPS; } catch { ops = null; }
    const pages: PdfPage[] = [];
    for (let i = 0; i < doc.numPages; i++) {
      try { pages.push(await readPdfPage(doc, i, ops)); } catch (err) { throw new SourceRefusal("unreadable", `S. ${i + 1}: ${errText(err)}`); }
    }
    if (!pages.length) throw new SourceRefusal("empty", "0 Seiten");
    const warnings: string[] = [];
    if (pages.some((p) => !p.ink)) warnings.push("Bildanalyse nicht verfügbar — Abbildungsseiten nur aus dem Text geschätzt");
    const layout = layoutOf(pages);
    const reads = layout === "document" ? documentPages(pages, warnings) : slidePages(pages, layout === "handout");
    dropRunningLines(reads.map((r) => r.draft));
    flagPages(reads, pages);
    const out = summarise("pdf", layout, reads.map((r) => r.draft), warnings);
    if (out.stats.textlessPages * 2 >= out.pageCount) throw new SourceRefusal("scan", `${out.stats.textlessPages}/${out.pageCount} Seiten ohne Text`);
    const bare = out.pages.filter((p) => p.textless).map((p) => p.page);
    if (bare.length) warnings.push(`ohne Textebene: S. ${bare.join(", ")} — nur als Abbildung lesbar`);
    return out;
  } finally {
    await doc.loadingTask.destroy().catch(() => undefined);
  }
}

async function readPdfPage(doc: PdfDoc, index: number, ops: OpCodes | null): Promise<PdfPage> {
  const { runs: read, width, height } = await pageRuns(doc, index);
  const page = await doc.getPage(index + 1);
  let ink: Ink | null = null;
  if (ops) {
    try { ink = inkOf(await page.getOperatorList(), ops); } catch { ink = null; }
  }
  const runs = ink ? await withSymbolArrows(page, read, ink.fonts) : read;
  // pdf.js reports the gap between two items as a whitespace run as wide as the gap; it would
  // glue a footer to the page number across the whole slide. A rotated page's runs come in the
  // unrotated space and are turned into the page as shown (width/height are already turned).
  const vp = page.getViewport({ scale: 1 }), turned = page.rotate % 360 !== 0;
  const clean = runs.filter((r) => r.str.trim()).map((r) => {
    if (!turned) return r;
    const [x, y] = vp.convertToViewportPoint(r.x, r.y);
    return { ...r, x, y: vp.height - y };
  });
  const view = page.view;
  page.cleanup();
  return { runs: clean, width, height, ink, view, segs: segmentsOf(clean) };
}

const mul = (a: Matrix, b: Matrix): Matrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

/** The unit square an image is painted into under the current transform, and its pixel size
 *  (`[objId, w, h]` for an XObject, `[{width, height}]` inline) — a template repeats both. */
function painted(m: Matrix, args: ArrayLike<unknown> | null): Painted {
  const xs = [m[4], m[0] + m[4], m[2] + m[4], m[0] + m[2] + m[4]], ys = [m[5], m[1] + m[5], m[3] + m[5], m[1] + m[3] + m[5]];
  const img = args?.[0] as { width?: unknown; height?: unknown } | null | undefined;
  const id = typeof args?.[1] === "number" ? `${args[1]}x${args[2]}` : img && typeof img === "object" ? `${img.width}x${img.height}` : "";
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys), area: Math.abs(m[0] * m[3] - m[1] * m[2]), id };
}

/** Images (with where they land), painted paths and [P9h5] the fonts set, following
 *  save/restore/transform and forms. */
function inkOf(list: { fnArray: number[]; argsArray: unknown[] }, O: OpCodes): Ink {
  const paint = new Set([O.stroke, O.closeStroke, O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke, O.shadingFill, O.rawFillPath]);
  const single = new Set([O.paintImageXObject, O.paintInlineImageXObject, O.paintImageMaskXObject, O.paintSolidColorImageMask]);
  const grouped = new Set([O.paintImageXObjectRepeat, O.paintImageMaskXObjectRepeat, O.paintInlineImageXObjectGroup, O.paintImageMaskXObjectGroup]);
  const identity: Matrix = [1, 0, 0, 1, 0, 0];
  const images: Painted[] = [], stack: Matrix[] = [], fonts = new Set<string>();
  let m = identity, paints = 0;
  list.fnArray.forEach((fn, i) => {
    const args = list.argsArray[i] as ArrayLike<unknown> | null;
    if (fn === O.save || fn === O.paintFormXObjectBegin) {
      stack.push(m);
      const form = fn === O.paintFormXObjectBegin ? args?.[0] : null;
      if (form && typeof form === "object") m = mul(m, Array.from(form as ArrayLike<number>));
    } else if (fn === O.restore || fn === O.paintFormXObjectEnd) m = stack.pop() ?? identity;
    else if (fn === O.transform && args) m = mul(m, Array.from(args as ArrayLike<number>));
    else if (single.has(fn)) images.push(painted(m, args));
    else if (grouped.has(fn)) images.push({ x0: 0, y0: 0, x1: 0, y1: 0, area: 0, id: "group" }); // tiles, glyph masks: never a figure
    else if (fn === O.setFont) { if (typeof args?.[0] === "string") fonts.add(args[0]); }
    else if (fn === O.constructPath ? paint.has(Number(args?.[0])) : paint.has(fn)) paints++;
  });
  return { images, paints, fonts: [...fonts] };
}

/** [P9h5, SYS10-11] Wingdings draws its arrows at Latin-1 codes that pdf.js hands back as letters —
 *  „à“ (0xE0, its glyph barb2right) is the right arrow of PowerPoint's „à“ trick: left, right, up,
 *  down at 0xDF–0xE2 (barb2*), 0xE7–0xEA (barb4*) and 0xEF–0xF2 (b*), the font's own glyph names.
 *  Every other glyph (its „§“ square bullet) stays. */
const WINGDINGS_ARROWS: Readonly<Record<string, string>> = {
  "ß": "←", "à": "→", "á": "↑", "â": "↓", "ç": "←", "è": "→", "é": "↑", "ê": "↓", "ï": "←", "ð": "→", "ñ": "↑", "ò": "↓",
};
const ARROW_SET = `[${Object.keys(WINGDINGS_ARROWS).join("")}]`;
const ARROW_CODE = new RegExp(ARROW_SET), ARROW_CODES = new RegExp(ARROW_SET, "g");
/** A Wingdings face by its PDF name (subset prefix and style aside); never Wingdings 2 or 3, whose
 *  codes draw other glyphs. Symbol is mapped by pdf.js itself (its 0xE0 is a lozenge, no arrow). */
const WINGDINGS = /(?:^|[^a-z])wingdings(?![\s_-]*[23])/i;

/** A font's PDF name („AAAAAL+Wingdings-Regular“) from pdf.js's objects, "" when it is not loaded. */
function fontNameOf(page: PdfPageProxy, id: string): string {
  try {
    return page.commonObjs.has(id) ? String(page.commonObjs.get(id)?.name ?? "") : "";
  } catch {
    return "";
  }
}

/**
 * [P9h5, SYS10-11] A Wingdings arrow as the arrow it draws (`WINGDINGS_ARROWS`). Run 10: p17, p26
 * and p28 read „… Fehlern) à können gezählt werden“, so the builders' „diskret → können gezählt
 * werden“ failed the slot check against that anchor and was dropped (GEN-1 had fixed grading only).
 * Only a glyph set in a Wingdings font the page's operator list set (`Ink.fonts`) — never an „à“ of
 * a text font („4 Gruppen à 25 Personen“, „vis-à-vis“). `pageRuns` keeps no font id, so such a page
 * is read once more for each run's font; the two reads must agree run for run, else the runs stay
 * (both through `src/lib/reading/pdf-book.ts › itemText`, or a <0000> bullet would part them).
 */
async function withSymbolArrows(page: PdfPageProxy, runs: TextRun[], fonts: readonly string[]): Promise<TextRun[]> {
  if (!runs.some((r) => ARROW_CODE.test(r.str))) return runs;
  const symbol = new Set(fonts.filter((id) => WINGDINGS.test(fontNameOf(page, id))));
  if (!symbol.size) return runs;
  let items: { str: string; fontName: string }[];
  try {
    items = (await page.getTextContent()).items.flatMap((it) => ("str" in it && typeof it.str === "string" && it.transform ? [it] : []));
  } catch {
    return runs;
  }
  if (items.length !== runs.length || items.some((it, i) => itemText(it.str) !== runs[i].str)) return runs;
  return runs.map((r, i) => (symbol.has(items[i].fontName) ? { ...r, str: r.str.replace(ARROW_CODES, (c) => WINGDINGS_ARROWS[c] ?? c) } : r));
}

/** Runs of one segment as text: a space only where the gap is wider than a sliver of the glyph
 *  (pdf.js hands one kerned word back as several runs). */
function runText(runs: TextRun[]): string {
  let out = "", end = -Infinity;
  for (const r of [...runs].sort((a, b) => a.x - b.x)) {
    if (out && r.x - end > Math.max(1, (r.h || 10) * 0.12)) out += " ";
    out += r.str;
    end = Math.max(end, r.x + r.w);
  }
  return out.replace(/\s+/g, " ").trim();
}

function segmentsOf(runs: TextRun[]): Seg[] {
  const order = new Map(runs.map((r, i) => [r, i]));
  return segmentLines(runs)
    .map((s) => ({ x: s.x, xEnd: s.xEnd, y: s.y, h: s.h || 10, text: runText(s.runs), order: Math.min(...s.runs.map((r) => order.get(r) ?? 0)) }))
    .filter((s) => s.text);
}

/** slide: wide pages; handout: portrait with two title-like lines far apart; else a document. */
function layoutOf(pages: PdfPage[]): SourceLayout {
  const n = pages.length;
  if (pages.filter((p) => p.width / p.height >= SLIDE_RATIO).length >= 0.6 * n) return "slide";
  const twoTitles = (p: PdfPage) => {
    if (p.width >= p.height) return false;
    const segs = p.segs.filter((s) => !inBand(s, p.height)), min = bodySizeOf(segs) * HANDOUT_TITLE;
    const ys = segs.filter((s) => titleLike(s, min)).map((s) => s.y);
    return ys.length >= 2 && Math.max(...ys) - Math.min(...ys) >= HANDOUT_APART * p.height;
  };
  return pages.filter(twoTitles).length >= 0.5 * n ? "handout" : "document";
}

function documentPages(pages: PdfPage[], warnings: string[]): PageRead[] {
  const running = detectRunningLines(pages);
  return pages.map((p, i) => {
    const { label, rest } = stripBands(p, (s) => running.has(runningKey(s.text)));
    const blocks = runsToPageBlocks(p.runs, p.width, p.height, { running });
    let text = blocks.map((b) => b.text).join("\n\n");
    if (text.length > DOC_PAGE_MAX) {
      const cut = text.lastIndexOf(" ", DOC_PAGE_MAX);
      text = text.slice(0, cut > DOC_PAGE_MAX / 2 ? cut : DOC_PAGE_MAX).trimEnd();
      warnings.push(`S. ${i + 1}: Text nach ${DOC_PAGE_MAX} Zeichen gekürzt`);
    }
    const head = blocks.slice(0, 3).find((b) => b.kind === "h2" || b.kind === "h3")?.text ?? "";
    const table = tableRowsOf(rest);
    const free = rest.filter((s) => !table.used.has(s));
    const rows = table.regions.flatMap((r) => r.rows);
    return { draft: draftOf(i + 1, label, head.length <= TITLE_MAX ? head : "", text, rows), fragments: fragmentsOf(free), segments: rest.length };
  });
}

/** [P9h5] An image's share of its page: its box clipped to the page's `view`, times the share of the
 *  box it fills (a turned image fills less of its box). */
function shareOf(b: Painted, p: PdfPage): number {
  const v = p.view.length === 4 ? p.view : [0, 0, p.width, p.height];
  const x0 = Math.min(v[0], v[2]), x1 = Math.max(v[0], v[2]), y0 = Math.min(v[1], v[3]), y1 = Math.max(v[1], v[3]);
  const page = (x1 - x0) * (y1 - y0), box = (b.x1 - b.x0) * (b.y1 - b.y0);
  if (!(page > 0) || !(box > 0)) return 0;
  const clipped = Math.max(0, Math.min(b.x1, x1) - Math.max(b.x0, x0)) * Math.max(0, Math.min(b.y1, y1) - Math.max(b.y0, y0));
  return (clipped * Math.min(1, b.area / box)) / page;
}

/**
 * figureHeavy [P9b] = ≥ 6 short fragments making ≥ 60 % of the segments (a figure's labels, a
 * diagram's boxes) — a picture beside bullets or prose no longer makes a page figure-heavy: its
 * text is text; [P9d, Should 7] nor do short list lines under a label (`concept-slide-lists.ts ›
 * labelledLists`). textless = < 5 words on a page that paints something: a non-template image, or
 * clearly more paths than the text pages' template. pictureBody [P9b] = body-sparse
 * (`concept-page-model.ts › BODY_SPARSE_WORDS`; [P9h5] its running lines aside, `› dropRunningLines`)
 * and painting a figure image (not template, ≥ 1.5 % of the page): the slide says what it says in a
 * picture. largeFigure [P9h5, SYS10-7] = a non-template figure covering ≥ `PICTURE_SHARE` of the page
 * whatever its caption (`› shareOf`): planned for the transcriber, never a picture body by itself.
 * Template = what ≥ 60 % of the text pages paint at the same place in the same pixel size (background, logo).
 */
function flagPages(reads: PageRead[], pages: PdfPage[]): void {
  const text = reads.flatMap((r, i) => (r.draft.words >= TEXTLESS_WORDS && pages[i].ink ? [pages[i].ink as Ink] : []));
  const key = (b: Painted) => `${[b.x0, b.y0, b.x1, b.y1].map((v) => Math.round(v / 4)).join(":")}:${b.id}`;
  const seen = new Map<string, number>();
  for (const ink of text) for (const k of new Set(ink.images.map(key))) seen.set(k, (seen.get(k) ?? 0) + 1);
  const need = Math.max(2, Math.ceil(text.length * RECUR_SHARE));
  const template = new Set([...seen].filter(([, n]) => text.length >= 2 && n >= need).map(([k]) => k));
  const paintBase = text.length >= 2 ? Math.min(...text.map((ink) => ink.paints)) : 0;
  reads.forEach(({ draft, fragments, segments }, i) => {
    const { ink, width, height } = pages[i];
    const content = ink ? ink.images.filter((b) => !template.has(key(b))) : [];
    const figures = content.filter((b) => b.area >= FIGURE_AREA * width * height).length;
    draft.figureHeavy = fragments >= FIGURE_FRAGMENTS && fragments >= FIGURE_FRAGMENT_SHARE * segments;
    draft.textless = draft.words < TEXTLESS_WORDS && (!ink || content.length > 0 || ink.paints >= paintBase + DRAWN_EXTRA);
    draft.pictureBody = draft.bodySparse && figures > 0;
    draft.largeFigure = content.some((b) => shareOf(b, pages[i]) >= PICTURE_SHARE);
  });
}

// §3 Duplicates

/** A later file whose word trigrams are ≥ 60 % already in an earlier file of the upload adds nothing. */
export const DUPLICATE_OVERLAP = 0.6;
export interface SourceFingerprint { name: string; sha256: string; shingles: ReadonlySet<string> }

/** sha256 of the bytes plus the skeleton word trigrams of all page text (umlauts folded, [a-z0-9] only). */
export function sourceFingerprint(name: string, bytes: Uint8Array, extract: SourceExtract): SourceFingerprint {
  const tokens = extract.pages.map((p) => p.text).join(" ").toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .split(/[^a-z0-9]+/).filter(Boolean);
  const shingles = new Set<string>();
  for (let i = 0; i + 2 < tokens.length; i++) shingles.add(`${tokens[i]} ${tokens[i + 1]} ${tokens[i + 2]}`);
  return { name, sha256: createHash("sha256").update(bytes).digest("hex"), shingles };
}

/** The earlier file this one duplicates: equal bytes, or ≥ 60 % of its trigrams contained in it.
 *  Containment of the NEW file: a re-upload of part of a deck counts, a new version that adds
 *  more than 40 % of new text does not. */
export function duplicateOf(fp: SourceFingerprint, earlier: readonly SourceFingerprint[]): { name: string; by: "sha256" | "text"; overlap: number } | null {
  const same = earlier.find((e) => e.sha256 === fp.sha256);
  if (same) return { name: same.name, by: "sha256", overlap: 1 };
  if (fp.shingles.size < 10) return null;
  let best: { name: string; by: "text"; overlap: number } | null = null;
  for (const e of earlier) {
    let hit = 0;
    for (const s of fp.shingles) if (e.shingles.has(s)) hit++;
    const overlap = hit / fp.shingles.size;
    if (overlap >= DUPLICATE_OVERLAP && (!best || overlap > best.overlap)) best = { name: e.name, by: "text", overlap };
  }
  return best;
}

export function duplicateNotice(fileName: string, dup: { name: string }, language: string): string {
  return language === "english" ? `${fileName} skipped — same content as ${dup.name}.` : `${fileName} übersprungen — gleicher Inhalt wie ${dup.name}.`;
}
