// @suite pdf
/**
 * PDF book tests — run with `npm run test:pdf`. No LLM, no network: the books
 * are built here with pdf-lib (real outlines, real two-column pages) and read
 * back through the actual parser in src/lib/reading/pdf-book.ts.
 *
 * The feature: the reading library's handbooks arrive as two-column academic
 * PDFs. What matters, and is pinned here:
 *
 *   1. THE CHAPTER LEVEL IS CHOSEN BY PAGE SPAN. A handbook outline nests
 *      Part → Chapter; taking the top level hands the reader a 100-page
 *      "chapter". The shallowest level whose entries look chapter-sized wins.
 *   2. COLUMNS ARE READ IN ORDER. A two-column page must come out left column
 *      then right column — never zig-zagged line by line across the gutter,
 *      which is what a naive concatenation (and Calibre) produces.
 *   3. THE SLICE IS THE ORIGINAL PAGES, TRIMMED. Exactly the chapter's pages,
 *      a CropBox narrower than the MediaBox, and never a crop that eats the
 *      page or applies to a rotated one. The Boox's article mode reflows them.
 *   4. NO BOOKMARKS → HEADINGS. A large heading at the top of a page is a
 *      chapter opener; a book whose openers are typeset gets chapters anyway,
 *      reported as derived. Neither → `chapterSource: "none"`, and the ingest
 *      refuses rather than guesses.
 */
import { PDFDict, PDFDocument, PDFName, PDFString, PDFRef, StandardFonts, degrees, type PDFObject } from "pdf-lib";
import {
  parsePdfBook, extractPdfText, pdfChapterText, readablePdfChapters, buildChapterPdf,
  runsToPageText, runsToPageBlocks, pdfChapterBlocks, chaptersFromHeadings, pdfChapterFromRange,
  chaptersFromOutline, chapterCropBox, isPdfBytes, segmentLines, detectRunningLines, type TextRun,
} from "../src/lib/reading/pdf-book";
import { countWords } from "../src/lib/reading/epub";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

// ── Builders ─────────────────────────────────────────────────────────────────

type Node = { title: string; page: number; children?: Node[] }; // page 0-based

/** Attach a real /Outlines tree to a pdf-lib document. */
function addOutline(doc: PDFDocument, tree: Node[]): void {
  const ctx = doc.context;
  const pageRefs = doc.getPages().map((p) => p.ref);
  const outlinesRef = ctx.nextRef();

  const build = (nodes: Node[], parent: PDFRef): { first: PDFRef; last: PDFRef; count: number } => {
    const refs = nodes.map(() => ctx.nextRef());
    let count = 0;
    nodes.forEach((n, i) => {
      const dict: Record<string, PDFObject | string | number> = {
        Title: PDFString.of(n.title),
        Parent: parent,
        Dest: ctx.obj([pageRefs[n.page], PDFName.of("Fit")]),
      };
      if (i > 0) dict.Prev = refs[i - 1];
      if (i + 1 < nodes.length) dict.Next = refs[i + 1];
      if (n.children?.length) {
        const kids = build(n.children, refs[i]);
        dict.First = kids.first; dict.Last = kids.last; dict.Count = kids.count;
        count += kids.count;
      }
      ctx.assign(refs[i], ctx.obj(dict));
      count += 1;
    });
    return { first: refs[0], last: refs[refs.length - 1], count };
  };
  const top = build(tree, outlinesRef);
  ctx.assign(outlinesRef, ctx.obj({ Type: "Outlines", First: top.first, Last: top.last, Count: top.count }));
  doc.catalog.set(PDFName.of("Outlines"), outlinesRef);
}

const WORDS = "mean variance skew kurtosis median mode range quantile sample population estimate bias".split(" ");
const prose = (n: number, seed: string) => Array.from({ length: n }, (_, i) => `${seed}${WORDS[i % WORDS.length]}`).join(" ");

/** A page of two columns (tagged L…/R…), a full-width heading, a running head and a folio. */
async function twoColumnBook(pages: number, tree?: Node[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let p = 0; p < pages; p++) {
    const page = doc.addPage([612, 792]);
    page.drawText(`Running Head of the Handbook — ${p + 1}`, { x: 72, y: 770, size: 8, font });
    page.drawText(`${p + 1}`, { x: 300, y: 20, size: 9, font });
    page.drawText(`Heading on ${WORDS[p % WORDS.length]} spanning both columns`, { x: 72, y: 730, size: 14, font });
    for (let line = 0; line < 22; line++) {
      // Three tagged words per line ≈ 180 pt at 9 pt — well inside a 230 pt column.
      page.drawText(prose(3, `L${p}_${line}_`), { x: 72, y: 700 - line * 14, size: 9, font });
      page.drawText(prose(3, `R${p}_${line}_`), { x: 320, y: 700 - line * 14, size: 9, font });
    }
  }
  if (tree) addOutline(doc, tree);
  return doc.save();
}

/** Pages of given lines at x=72 (or per-line x), one column, 11 pt body. */
async function linesBook(pages: { text: string; x?: number; size?: number }[][], tree: Node[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const lines of pages) {
    const page = doc.addPage([612, 792]);
    lines.forEach((l, i) => page.drawText(l.text, { x: l.x ?? 72, y: 700 - i * 14, size: l.size ?? 11, font }));
  }
  addOutline(doc, tree);
  return doc.save();
}

(async () => {
  // ── 1. The chapter level ────────────────────────────────────────────────────
  console.log("choosing the chapter level from the outline");
  {
    // Handbook shape: 3 Parts (depth 0, ~30 pages each) holding 3 chapters each
    // (depth 1, ~10 pages), plus matter at depth 0. 100 pages.
    const entries = [
      { title: "Contents", page: 1, depth: 0, hasChildren: false },
      { title: "List of Contributors", page: 3, depth: 0, hasChildren: false },
      { title: "Introduction", page: 8, depth: 0, hasChildren: false },
      ...[0, 1, 2].flatMap((part) => [
        { title: `Part ${["I", "II", "III"][part]} Foundations`, page: 10 + part * 30, depth: 0, hasChildren: true },
        ...[0, 1, 2].map((ch) => ({ title: `Chapter ${part * 3 + ch + 1}: Topic ${part}${ch}`, page: 10 + part * 30 + ch * 10, depth: 1, hasChildren: false })),
      ]),
      { title: "Index", page: 97, depth: 0, hasChildren: false },
    ];
    const { chapters, level } = chaptersFromOutline(entries, 100);
    check("the CHAPTER level (depth 1) is chosen over the Parts", level === 1, `level ${level}`);
    const titles = chapters.map((c) => c.title);
    check("all nine chapters are present", titles.filter((t) => t.startsWith("Chapter")).length === 9, titles.join(" | "));
    check("a top-level leaf beside the Parts (Introduction) is kept", titles.includes("Introduction"));
    check("Parts themselves are NOT chapters", !titles.some((t) => /^Part /.test(t)));
    check("Contents / Contributors / Index are flagged as matter", chapters.filter((c) => /Contents|Contributors|Index/.test(c.title)).every((c) => c.matter));
    const ch1 = chapters.find((c) => c.title.startsWith("Chapter 1:"))!;
    const ch2 = chapters.find((c) => c.title.startsWith("Chapter 2:"))!;
    check("chapter 1 runs from its page to the page before chapter 2", ch1.startPage === 11 && ch1.endPage === 20, `${ch1.startPage}–${ch1.endPage}`);
    check("chapter 2 starts where chapter 1 stopped", ch2.startPage === 21, String(ch2.startPage));
    const last = chapters[chapters.length - 1];
    check("the last entry runs to the end of the book", last.endPage === 100, String(last.endPage));

    // A flat outline — chapters at the top level — is taken as it is.
    const flat = Array.from({ length: 12 }, (_, i) => ({ title: `Chapter ${i + 1}`, page: i * 20, depth: 0, hasChildren: false }));
    check("a flat chapter outline stays at depth 0", chaptersFromOutline(flat, 240).level === 0);

    // Three long chapters and nothing else: the fallback keeps them.
    const thin = [0, 1, 2].map((i) => ({ title: `Ch ${i}`, page: i * 120, depth: 0, hasChildren: false }));
    check("three 120-page chapters are still three chapters", chaptersFromOutline(thin, 360).chapters.length === 3);
    check("no entries → no chapters, level -1", chaptersFromOutline([], 10).level === -1);
  }

  // ── 2. Column order ─────────────────────────────────────────────────────────
  console.log("reading two columns in order");
  {
    const mk = (str: string, x: number, y: number, w = 100): TextRun => ({ str, x, y, w, h: 9 });
    // Interleaved input order, as pdf.js emits it: line by line across the page.
    const runs: TextRun[] = [];
    for (let i = 0; i < 5; i++) {
      runs.push(mk(`left${i}`, 72, 700 - i * 14));
      runs.push(mk(`right${i}`, 320, 700 - i * 14));
    }
    runs.push(mk("Running Head", 72, 775, 120));
    runs.push(mk("42", 300, 18, 10));
    const text = runsToPageText(runs, 612, 792);
    const firstRight = text.indexOf("right0");
    const lastLeft = text.lastIndexOf("left4");
    check("every left-column line precedes every right-column line", lastLeft >= 0 && firstRight > lastLeft, text.slice(0, 120));
    check("lines within a column stay top-to-bottom", text.indexOf("left0") < text.indexOf("left4") && text.indexOf("right0") < text.indexOf("right4"));
    check("the running head is dropped", !text.includes("Running Head"));
    check("the folio is dropped", !/\b42\b/.test(text));

    // Single column: plain top-to-bottom.
    const single = [0, 1, 2].map((i) => mk(`line${i}`, 72, 700 - i * 14, 400));
    const st = runsToPageText(single, 612, 792);
    check("a single-column page reads top to bottom", st.indexOf("line0") < st.indexOf("line2"));

    // Word runs split by pdf.js are rejoined; gaps become spaces.
    const split = [mk("prob", 72, 700, 20), mk("ability", 92.2, 700, 30), mk("theory", 130, 700, 30)];
    check("adjacent runs rejoin into one word, gaps become spaces", /probability theory/.test(runsToPageText(split, 612, 792)), runsToPageText(split, 612, 792));

    // End-of-line hyphenation heals across lines.
    const hy = [mk("the distri-", 72, 700, 60), mk("bution is", 72, 686, 60)];
    check("end-of-line hyphens are healed", /distribution is/.test(runsToPageText(hy, 612, 792)), runsToPageText(hy, 612, 792));
    // [bug sweep #89] …but a suspension hyphen before „und“ / „or“ stays, with a space (it read „Einund“, „oneor“).
    const susp = [mk("Ein-", 72, 700, 60), mk("und Ausschlusskriterien der Studie", 72, 686, 60), mk("one-", 72, 672, 60), mk("or two-tailed tests", 72, 658, 60)];
    check("a suspension hyphen at a line end is kept", /Ein- und Ausschlusskriterien der Studie one- or two-tailed tests/.test(runsToPageText(susp, 612, 792)), runsToPageText(susp, 612, 792));

    // A vertical gap much larger than the line spacing is a paragraph break.
    const para = [mk("one", 72, 700, 50), mk("two.", 72, 686, 50), mk("Three", 72, 640, 50)];
    check("a large vertical gap becomes a paragraph break", /two\.\n\nThree/.test(runsToPageText(para, 612, 792)), JSON.stringify(runsToPageText(para, 612, 792)));
    // …unless BOTH signs of a cut sentence are there (no full stop, lowercase after):
    // that is a figure interrupting a paragraph, and it heals.
    const cut = [mk("one", 72, 700, 50), mk("two", 72, 686, 50), mk("three", 72, 640, 50)];
    check("a large gap with the sentence running on across it is healed", runsToPageText(cut, 612, 792) === "one two three", JSON.stringify(runsToPageText(cut, 612, 792)));
  }

  // ── 3. End to end on a real (synthetic) two-column handbook ────────────────
  console.log("end to end: a bookmarked two-column PDF");
  {
    const bytes = await twoColumnBook(30, [
      { title: "Contents", page: 0 },
      { title: "Part I", page: 2, children: [
        { title: "Chapter 1 Foundations", page: 2 },
        { title: "Chapter 2 Estimation", page: 8 },
        { title: "Chapter 3 Inference", page: 14 },
      ] },
      { title: "Part II", page: 20, children: [
        { title: "Chapter 4 Models", page: 20 },
        { title: "Chapter 5 Designs", page: 25 },
      ] },
    ]);
    check("isPdfBytes recognises it", isPdfBytes(bytes));
    const book = await parsePdfBook(bytes, { extractText: true });
    check("chapters come from the outline", book.chapterSource === "outline");
    check("30 pages counted", book.pageCount === 30);
    const readable = readablePdfChapters(book);
    check("five chapters are readable (Contents dropped, Parts not chapters)", readable.length === 5, readable.map((c) => c.title).join(" | "));
    const ch2 = readable.find((c) => c.title.startsWith("Chapter 2"))!;
    check("chapter 2 spans pages 9–14", ch2.startPage === 9 && ch2.endPage === 14, `${ch2.startPage}–${ch2.endPage}`);
    check("word counts were extracted", ch2.wordCount > 600, String(ch2.wordCount));
    const text = pdfChapterText(book, ch2);
    check("the chapter text holds only its own pages", text.includes("L8_0_") && !text.includes("L7_0_") && !text.includes("L14_0_"));
    // The decisive one: on every page, the whole left column precedes the right.
    let ordered = true;
    for (let p = 8; p <= 13; p++) {
      const a = text.lastIndexOf(`L${p}_21_`), b = text.indexOf(`R${p}_0_`);
      if (a < 0 || b < 0 || a > b) ordered = false;
    }
    check("on every page the left column is read before the right", ordered);
    check("running heads did not leak into the chapter text", !text.includes("Running Head"));
    check("the heading is kept", /Heading on \w+ spanning/.test(text));

    // The catalogue adapter hands out an excerpt of the right chapter.
    const { catalogueBookFromPdf } = await import("../src/lib/reading/pdf-book");
    const cat = catalogueBookFromPdf(book);
    const ex = cat.excerpt({ ordinal: ch2.ordinal, title: ch2.title, wordCount: ch2.wordCount }, 40);
    check("the catalogue excerpt opens with the chapter's first page", ex.includes("L8_0_") && countWords(ex) <= 41, ex.slice(0, 80));

    // ── 4. The slice ──
    const sliced = await buildChapterPdf(book, ch2);
    const out = await PDFDocument.load(sliced);
    check("the slice has exactly the chapter's pages", out.getPageCount() === 6, String(out.getPageCount()));
    check("the slice carries the chapter title", out.getTitle() === ch2.title, String(out.getTitle()));
    const pg = out.getPage(0);
    const media = pg.getMediaBox(); const cropBox = pg.getCropBox();
    check("margins are trimmed: CropBox narrower than MediaBox", cropBox.width < media.width && cropBox.height < media.height, `${cropBox.width}x${cropBox.height} vs ${media.width}x${media.height}`);
    check("…but the text block is inside the crop", cropBox.x <= 72 && cropBox.x + cropBox.width >= 320 + 100, JSON.stringify(cropBox));
    check("the slice parses back as a PDF with no stale outline", (await parsePdfBook(sliced)).chapterSource === "none");
    check("the slice is much smaller than the book", sliced.length < bytes.length);

    // Lazy extraction path (the nightly run): parse without text, extract one range.
    const lazy = await parsePdfBook(bytes);
    check("without extraction, word counts are 0 and chapters still listed", lazy.chapters.length > 0 && lazy.chapters.every((c) => c.wordCount === 0));
    const c3 = lazy.chapters.find((c) => c.title.startsWith("Chapter 3"))!;
    await extractPdfText(lazy, c3.startPage, c3.endPage);
    check("extracting one chapter's range fills only that range", pdfChapterText(lazy, c3).includes("L14_0_") && lazy.pageText[0] === undefined);
    check("…and its word count becomes known", c3.wordCount > 600, String(c3.wordCount));
  }

  // ── 4a. Page layout: the real handbook page (Stevens', "Functional Organization
  //        of the Visual System", p. 19) — two columns, a full-width figure caption
  //        at the bottom, a SOURCE line, a running head ─────────────────────────
  console.log("page layout: bands, captions, wide content");
  {
    const mk = (str: string, x: number, y: number, w: number, h = 9, font?: string): TextRun => ({ str, x, y, w, h, font });
    const page: TextRun[] = [mk("Functional Organization of the Visual System 19", 330, 780, 200, 8)]; // running head
    for (let i = 0; i < 10; i++) page.push(mk(`left${i} body text of the left column`, 72, 700 - i * 14, 230));
    page[page.length - 1] = mk("sparse feature tuning of V1 neurons as well", 72, 700 - 9 * 14, 230); // ends mid-sentence
    page.push(mk("as evidence of a hierarchical organization", 320, 700, 230));                      // right column continues it
    for (let i = 1; i < 10; i++) page.push(mk(`right${i} body text of the right column`, 320, 700 - i * 14, 230));
    // Figure region (image, no text) then a FULL-WIDTH caption and a short SOURCE line.
    page.push(mk("Figure 1.11 Hubel and Wiesel's proposed model of a V1 simple cell. Hubel and Wiesel", 72, 300, 470));
    page.push(mk("proposed an excitatory feedforward convergence model to account for the orientation", 72, 286, 470));
    page.push(mk("with collinearly organized on-center receptive fields.", 72, 272, 260));         // short last caption line → ends before the gutter
    page.push(mk("SOURCE: From Hubel and Wiesel (1968).", 72, 258, 180));                           // trailer, short, left
    const blocks = runsToPageBlocks(page, 612, 792);
    const order = blocks.map((b) => b.kind + ":" + b.text.slice(0, 14)).join(" | ");
    const firstRight = blocks.findIndex((b) => /^as evidence/.test(b.text));
    const lastLeft = blocks.map((b) => /V1 neurons as well$/.test(b.text)).lastIndexOf(true);
    const cap = blocks.findIndex((b) => b.kind === "caption");
    check("the left column comes before the right column", lastLeft >= 0 && firstRight > lastLeft, order);
    check("the bottom caption comes AFTER the right column, not between the columns", cap > firstRight, order);
    check("the caption is its own kind, out of the text flow", blocks[cap]?.kind === "caption");
    check("the caption's short last line and the SOURCE trailer belong to the caption", /on-center receptive fields\. SOURCE: From Hubel/.test(blocks[cap]?.text ?? ""), blocks[cap]?.text);
    check("the running head is gone", !blocks.some((b) => /Functional Organization/.test(b.text)));
    check("the right stream's first block is a stream start (healable)", blocks[firstRight]?.streamStart === true);
    check("the caption is NOT a stream start (must never heal into a sentence)", !blocks[cap]?.streamStart);

    // pdf.js hands one caption line back as TWO runs — a short label and the
    // rest. Classified run by run, "Figure 2.1" is left-column text and the
    // caption becomes a wide paragraph. Classified as a LINE, it is a caption.
    const split: TextRun[] = [];
    for (let i = 0; i < 6; i++) { split.push(mk(`left${i} text in the left column`, 72, 700 - i * 14, 230)); split.push(mk(`right${i} text in the right column`, 320, 700 - i * 14, 230)); }
    split.push(mk("Figure 2.1", 72, 116, 34.9, 8.5));
    split.push(mk("A schematic of the process described in this chapter, spanning both columns.", 113.3, 116, 380.3, 8.5));
    split.push(mk("SOURCE: Rendered for testing.", 72, 94, 109.5, 8.5));
    const sb = runsToPageBlocks(split, 612, 792);
    const scap = sb.find((b) => b.kind === "caption");
    check("a caption whose label is a separate run is still ONE caption", !!scap && /^Figure 2\.1 A schematic/.test(scap.text), JSON.stringify(sb.map((b) => [b.kind, b.text.slice(0, 30)])));
    check("…and its SOURCE trailer travels with it", /SOURCE: Rendered for testing\.$/.test(scap?.text ?? ""), scap?.text);
    check("…and nothing of it leaked into the columns", !sb.some((b) => b.kind === "p" && /Figure 2\.1|schematic|SOURCE/.test(b.text)));
    const segs = segmentLines(split);
    check("the two columns on one baseline are separate segments", segs.filter((g) => Math.abs(g.y - 700) < 1).length === 2);

    // Running heads recur across pages; a page's first body line does not.
    const pagesRuns = [0, 1, 2, 3].map((p) => ({
      width: 612, height: 792,
      runs: [
        mk("Make It Stick", 72, 752, 43.6, 8), mk(String(p + 4), 121.6, 752, 4, 8),   // head, 40 pt from the top
        mk(`first body line about ${["alpha", "beta", "gamma", "delta"][p]} tuning`, 72, 720, 230),
        mk(`then more on ${["apples", "pears", "plums", "figs"][p]} in the column`, 72, 706, 230),
        mk(String(p + 4), 301, 30, 4.5, 9),                                          // folio
      ],
    }));
    const running = detectRunningLines(pagesRuns);
    check("the recurring head is recognised (page number aside)", running.has("make it stick #"), JSON.stringify([...running]));
    check("a per-page body line is not", ![...running].some((k) => /first body line|then more on/.test(k)), JSON.stringify([...running]));
    const rb = runsToPageBlocks(pagesRuns[1].runs, 612, 792, { running });
    check("with that knowledge the head at 40 pt is dropped", !rb.some((b) => /Make It Stick/.test(b.text)), JSON.stringify(rb.map((b) => b.text)));
    check("…the folio too", !rb.some((b) => /^\d+$/.test(b.text)));
    check("…and the first body line survives", rb.some((b) => /first body line about beta tuning/.test(b.text)), JSON.stringify(rb.map((b) => b.text)));

    // A wide HEADING in the middle of a two-column page stays in place, between the bands.
    const mid: TextRun[] = [];
    for (let i = 0; i < 5; i++) { mid.push(mk(`L1_${i} upper left`, 72, 700 - i * 14, 230)); mid.push(mk(`R1_${i} upper right`, 320, 700 - i * 14, 230)); }
    mid.push(mk("A Heading Spanning Both Columns", 72, 600, 400, 14));
    for (let i = 0; i < 5; i++) { mid.push(mk(`L2_${i} lower left`, 72, 560 - i * 14, 230)); mid.push(mk(`R2_${i} lower right`, 320, 560 - i * 14, 230)); }
    const mb = runsToPageBlocks(mid, 612, 792);
    const seq = mb.map((b) => (b.kind === "h2" ? "H" : b.text.slice(0, 2))).join(",");
    check("upper left, upper right, HEADING, lower left, lower right", /^L1.*R1.*H.*L2.*R2/.test(seq) && !/R1.*L1|R2.*L2|L2.*H/.test(seq), seq);

    // A wide CAPTION in the middle (figure mid-page): text flows around it, caption goes last.
    const midCap: TextRun[] = [];
    for (let i = 0; i < 4; i++) { midCap.push(mk(`L1_${i} upper left text`, 72, 700 - i * 14, 230)); midCap.push(mk(`R1_${i} upper right text`, 320, 700 - i * 14, 230)); }
    midCap.push(mk("Figure 2.3 A caption across both columns of the page.", 72, 560, 470));
    for (let i = 0; i < 4; i++) { midCap.push(mk(`L2_${i} lower left text`, 72, 520 - i * 14, 230)); midCap.push(mk(`R2_${i} lower right text`, 320, 520 - i * 14, 230)); }
    const cb = runsToPageBlocks(midCap, 612, 792);
    const cseq = cb.map((b) => (b.kind === "caption" ? "C" : b.text.slice(0, 2))).join(",");
    check("a mid-page figure caption is deferred to the end: L1,R1,L2,R2,…,C", /^L1.*R1.*L2.*R2.*C$/.test(cseq), cseq);

    // A column-width figure interrupting a paragraph: big gap, no sentence end,
    // lowercase continuation → ONE paragraph. With a sentence end → two.
    const interrupted = [mk("the signal travels along the", 72, 700, 200), mk("optic nerve and then it", 72, 686, 200), mk("reaches the thalamus intact.", 72, 520, 200), mk("A new paragraph follows.", 84, 506, 200)];
    const ib = runsToPageBlocks(interrupted, 612, 792).filter((b) => b.kind === "p");
    check("a gap left by a column-width figure is healed when the sentence runs on", ib[0]?.text === "the signal travels along the optic nerve and then it reaches the thalamus intact.", JSON.stringify(ib.map((b) => b.text)));
    check("…and the following, indented paragraph stays separate", ib.length === 2);
    check("a page that opens with body text marks its first paragraph as a stream start", ib[0]?.streamStart === true);

    // A run-in heading set in another FACE at body size (bold italic section head).
    const faced = [
      mk("end of the previous paragraph here.", 72, 700, 150, 9, "body"),
      mk("Orientation Selectivity and the Excitatory", 72, 680, 220, 9, "bolditalic"),
      mk("Convergence Model", 72, 666, 110, 9, "bolditalic"),
      mk("It is now part of neuroscience lore that", 72, 650, 225, 9, "body"),
      mk("orientation selectivity was discovered.", 72, 636, 225, 9, "body"),
    ];
    const fb = runsToPageBlocks(faced, 612, 792);
    check("a body-sized line in a non-body face, standing alone, is a heading", fb.some((b) => b.kind === "h3" && /^Orientation Selectivity/.test(b.text)), JSON.stringify(fb));
    check("…and its wrapped second line joins it", fb.some((b) => b.kind === "h3" && /Excitatory Convergence Model$/.test(b.text)), JSON.stringify(fb.map((b) => b.text)));

  }

  // ── 4b. Structure: headings, paragraphs, healing ─────────────────────────────
  console.log("structure: headings, paragraphs, healing");
  {
    const mk = (str: string, x: number, y: number, w: number, h = 9): TextRun => ({ str, x, y, w, h });
    // A heading (14 pt) over body lines (9 pt); a paragraph marked ONLY by a
    // first-line indent; another ended by a short sentence-final line.
    const runs: TextRun[] = [
      mk("Attention and Effort", 72, 720, 200, 14),
      mk("body line one of the first paragraph", 72, 700, 220),
      mk("body line two of the first paragraph", 72, 686, 220),
      mk("indented start of the second paragraph", 84, 672, 210),   // indent → new paragraph
      mk("second paragraph continues here ok.", 72, 658, 120),      // short + sentence end → paragraph ends
      mk("third paragraph begins after it", 72, 644, 220),
      mk("A Subheading", 72, 620, 120, 11),                           // 11/9 ≈ 1.22 → h3
      mk("fourth paragraph under the subheading", 72, 606, 220),
    ];
    const blocks = runsToPageBlocks(runs, 612, 792);
    const kinds = blocks.map((b) => b.kind).join(",");
    check("the 14 pt line is an h2 and the 11 pt line an h3", blocks[0]?.kind === "h2" && blocks.some((b) => b.kind === "h3" && b.text === "A Subheading"), kinds);
    check("a first-line INDENT starts a new paragraph", blocks.some((b) => b.text.startsWith("indented start")) && blocks.some((b) => b.text.endsWith("of the first paragraph")), kinds);
    check("a short sentence-final line ends its paragraph", blocks.some((b) => b.text === "second paragraph continues here ok." || b.text.endsWith("continues here ok.")) && blocks.some((b) => b.text.startsWith("third paragraph")), JSON.stringify(blocks.map((b) => b.text)));
    // The page OPENS with a heading, so its first paragraph is a new paragraph —
    // nothing on this page may heal into the previous page's text.
    check("a page that opens with a heading marks NO stream start", !blocks.some((b) => b.streamStart));
    check("body paragraphs are not headings", blocks.filter((b) => b.kind === "p").length >= 4, kinds);

    // Hanging indents — a bullet whose continuation lines are indented — must
    // NOT be cut line by line: the continuation is the same block.
    const bullets: TextRun[] = [
      mk("• first bullet point which runs on", 72, 700, 200),
      mk("  to a second line indented", 84, 686, 180),
      mk("  and a third line indented", 84, 672, 180),
      mk("• second bullet point", 72, 658, 150),
    ];
    const bb = runsToPageBlocks(bullets, 612, 792).filter((b) => b.kind === "p");
    check("a hanging indent keeps the bullet and its continuation together", bb.length === 2 && /first bullet point which runs on to a second line indented and a third/.test(bb[0].text), JSON.stringify(bb.map((b) => b.text)));

    // Healing across a PAGE break: page 1 ends mid-sentence, page 2 opens lowercase.
    const healed = await linesBook([
      [{ text: "Chapter 1 Sampling", size: 16 }, { text: "The distribution of the sample" }, { text: "mean narrows as the sample grows and the" }],
      [{ text: "estimate settles on the population value." }, { text: "A second paragraph starts here.", x: 84 }],
      [{ text: "Chapter 2 Next", size: 16 }, { text: "Unrelated." }],
    ], [{ title: "Chapter 1 Sampling", page: 0 }, { title: "Chapter 2 Next", page: 2 }]);
    const hb = await parsePdfBook(healed, { extractText: true });
    const c1 = hb.chapters[0];
    const merged = pdfChapterBlocks(hb, c1);
    const paras = merged.filter((b) => b.kind === "p").map((b) => b.text);
    check("a paragraph cut by the page break is healed into one", paras.some((t) => /sample mean narrows.*settles on the population value\./.test(t)), JSON.stringify(paras));
    check("…and the next paragraph (capital after a full stop) stays separate", paras.some((t) => t.startsWith("A second paragraph")));
    check("the chapter title duplicated at the top is dropped", !merged.some((b) => b.kind !== "p" && /Chapter 1 Sampling/.test(b.text)), JSON.stringify(merged));

    // The healed paragraph must read as one, for the judge's text view.
    check("the healed chapter text contains the whole sentence", /sample mean narrows.*settles on the population value\./.test(pdfChapterText(hb, c1)));
  }

  // ── 4c. No bookmarks → chapters from page headings ──────────────────────────
  console.log("chapters from page headings (no bookmarks)");
  {
    // A book with NO outline whose chapter openers are big titles at the top
    // of a page, every 5 pages; body pages carry no large heading.
    const pages: { text: string; x?: number; size?: number }[][] = [];
    for (let p = 0; p < 20; p++) {
      if (p % 5 === 0) pages.push([{ text: `Chapter ${p / 5 + 1}`, size: 22 }, { text: `Topic ${p / 5 + 1} Title`, size: 22 }, { text: prose(12, "o") }, { text: prose(12, "p") }]);
      else pages.push([{ text: prose(12, `b${p}_`) }, { text: prose(12, `c${p}_`) }, { text: prose(12, `d${p}_`) }]);
    }
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (const lines of pages) {
      const page = doc.addPage([612, 792]);
      lines.forEach((l, i) => page.drawText(l.text, { x: 72, y: 700 - i * 16, size: l.size ?? 11, font }));
    }
    const noOutline = await doc.save();
    const book = await parsePdfBook(noOutline, { extractText: true });
    check("chapters were derived from headings", book.chapterSource === "headings", book.chapterSource);
    check("four openers, four chapters", book.chapters.length === 4, String(book.chapters.length));
    // Two title lines at one size are one wrapped heading, so the opener's
    // title carries both — "Chapter 1 Topic 1 Title".
    check("the title carries both heading lines of the opener", /^Chapter 1\b.*Topic 1 Title$/.test(book.chapters[0]?.title ?? ""), book.chapters[0]?.title);
    check("page ranges run opener to opener", book.chapters[0]?.startPage === 1 && book.chapters[0]?.endPage === 5 && book.chapters[3]?.endPage === 20, JSON.stringify(book.chapters.map((c) => [c.startPage, c.endPage])));
    check("word counts are filled", book.chapters.every((c) => c.wordCount > 50));

    // Without extraction (the nightly run) nothing is derived — it serves from
    // the stored range instead.
    const lazy = await parsePdfBook(noOutline);
    check("the lazy parse of a bookmark-less PDF has no chapters", lazy.chapterSource === "none");
    const fromRow = pdfChapterFromRange(2, "Chapter 3: Topic 3 Title", 11, 15, 400);
    await extractPdfText(lazy, fromRow.startPage, fromRow.endPage);
    check("…but a stored range serves the right pages", pdfChapterText(lazy, fromRow).includes("b11_") && !pdfChapterText(lazy, fromRow).includes("b10_"));

    // Pure-prose pages, no big headings anywhere → nothing is invented.
    const plain = chaptersFromHeadings([[{ kind: "p", text: "x" }], [{ kind: "p", text: "y" }], [{ kind: "p", text: "z" }]], 3);
    check("no headings → no chapters", plain.length === 0);
    // Adjacent openers collapse: a part-title page then the chapter page.
    const adjacent = chaptersFromHeadings([
      [{ kind: "h2", text: "Part I" }], [{ kind: "h2", text: "Chapter 1" }], [{ kind: "p", text: "…" }], [{ kind: "p", text: "…" }],
      [{ kind: "h2", text: "Chapter 2" }], [{ kind: "p", text: "…" }], [{ kind: "p", text: "…" }],
      [{ kind: "h2", text: "Chapter 3" }], [{ kind: "p", text: "…" }],
    ], 9);
    check("an opener right after another is one opener (the later wins)", adjacent.length === 3 && adjacent[0].title === "Chapter 1" && adjacent[0].startPage === 2, JSON.stringify(adjacent.map((c) => [c.title, c.startPage, c.endPage])));
  }

  // ── 5. Refusal and guards ───────────────────────────────────────────────────
  console.log("refusal and guards");
  {
    const noOutline = await twoColumnBook(5);
    const book = await parsePdfBook(noOutline);
    check("a PDF without bookmarks yields no chapters", book.chapterSource === "none" && book.chapters.length === 0);
    check("a non-PDF is refused", await parsePdfBook(new Uint8Array([1, 2, 3, 4, 5])).then(() => false, (e) => /not a PDF/.test(String(e))));

    // Crop guard: a box that is the whole page (or nonsense) must not crop.
    check("a text box covering the whole page yields a crop that is skipped", (() => {
      const b = chapterCropBox([{ x0: 0, y0: 0, x1: 612, y1: 792 }]);
      return !!b && b.x0 < 0; // padding pushes it outside; buildChapterPdf's frac guard then skips it
    })());
    check("no boxes → no crop", chapterCropBox([undefined, undefined]) === null);

    // A rotated page keeps its full MediaBox.
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < 4; i++) {
      const page = doc.addPage([612, 792]);
      page.setRotation(degrees(90));
      page.drawText(prose(40, `w${i}_`), { x: 100, y: 400, size: 10, font, maxWidth: 300 });
    }
    addOutline(doc, [{ title: "Chapter A", page: 0 }, { title: "Chapter B", page: 2 }]);
    const rot = await parsePdfBook(await doc.save(), { extractText: true });
    const chA = rot.chapters[0];
    const slicedRot = await buildChapterPdf(rot, chA);
    const outRot = await PDFDocument.load(slicedRot);
    const p0 = outRot.getPage(0);
    check("a rotated page is copied without a crop", p0.getCropBox().width === p0.getMediaBox().width);

    // A font whose ToUnicode maps a glyph (here WinAnsi's bullet, 0x95) to <0000>: pdf.js hands the NUL back as text.
    const nulDoc = await PDFDocument.create();
    const nulFont = await nulDoc.embedFont(StandardFonts.Helvetica);
    nulDoc.addPage([612, 792]).drawText("\u2022 Der Mittelwert", { x: 72, y: 700, size: 11, font: nulFont });
    await nulDoc.flush();
    const cmap = "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /NulBullet def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <95> <0000> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end";
    nulDoc.context.lookup(nulFont.ref, PDFDict).set(PDFName.of("ToUnicode"), nulDoc.context.register(nulDoc.context.stream(cmap)));
    const nulBook = await parsePdfBook(await nulDoc.save(), { extractText: true });
    check("a glyph mapped to U+0000 leaves no NUL in the page text or the title (agy's argv takes none)",
      nulBook.pageText[0] === "Der Mittelwert" && nulBook.title === "Der Mittelwert", JSON.stringify([nulBook.pageText[0], nulBook.title]));
  }

  console.log(failures ? `\n${failures} test(s) failed.` : "\nAll PDF tests passed.");
  process.exit(failures ? 1 : 0);
})();
