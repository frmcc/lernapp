// dev · render an EPUB you own into a two-column academic test PDF
/**
 * make-test-pdf-book.ts — render an EPUB you own into a realistic two-column
 * academic PDF, for end-to-end testing of the PDF path without a handbook.
 *
 *   npx tsx scripts/make-test-pdf-book.ts ~/Books/some.epub out.pdf [wordsPerChapter]
 *
 * Realistic means: Times body at 10 pt in two 222 pt columns, running heads
 * and folios, a bold chapter opener on a fresh page, a full-width figure
 * caption on the second page of every chapter (the band layout's hard case),
 * and a real /Outlines tree — one bookmark per chapter — which is what the
 * parser reads chapters from. Private, local, for testing only.
 */
import fs from "fs";
import { PDFDocument, PDFName, PDFString, PDFRef, StandardFonts, rgb, type PDFFont, type PDFObject } from "pdf-lib";
import { parseEpub, readableChapters, chapterText } from "../src/lib/reading/epub";

const [src, out, wordsArg] = process.argv.slice(2);
if (!src || !out) { console.error("usage: make-test-pdf-book.ts <book.epub> <out.pdf> [wordsPerChapter]"); process.exit(2); }
const WORDS = Number(wordsArg || 1800);

const W = 612, H = 792, M = 72, GUTTER = 24, COL = (W - 2 * M - GUTTER) / 2, BODY = 10, LEAD = 12.5;

const INDENT = 14; // first-line indent, as academic typesetting marks paragraphs

/** Wrapped lines; the first line of each paragraph is flagged for indenting. */
function wrap(text: string, font: PDFFont, size: number, width: number): { text: string; indent: boolean }[] {
  const lines: { text: string; indent: boolean }[] = [];
  for (const para of text.split(/\n\n+/)) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "", first = true;
    for (const w of words) {
      const cand = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(cand, size) <= width - (first ? INDENT : 0)) line = cand;
      else { if (line) { lines.push({ text: line, indent: first }); first = false; } line = w; }
    }
    if (line) lines.push({ text: line, indent: first });
  }
  return lines;
}

(async () => {
  const epub = parseEpub(new Uint8Array(fs.readFileSync(src)));
  const chapters = readableChapters(epub);
  const doc = await PDFDocument.create();
  const body = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);
  doc.setTitle(epub.title); doc.setAuthor(epub.author);

  const starts: { title: string; page: number }[] = [];
  let pageNo = 0;
  for (let ci = 0; ci < chapters.length; ci++) {
    const ch = chapters[ci];
    // Keep the paragraphs: cap the words per chapter paragraph by paragraph,
    // not by re-joining — splitting on whitespace would erase every break.
    const paras: string[] = [];
    let budget = WORDS;
    for (const para of chapterText(epub, ch).split(/\n\n+/)) {
      const words = para.split(/\s+/).filter(Boolean);
      if (!words.length) continue;
      paras.push(words.slice(0, budget).join(" "));
      budget -= Math.min(budget, words.length);
      if (budget <= 0) break;
    }
    const text = paras.join("\n\n");
    const lines = wrap(text, body, BODY, COL);
    starts.push({ title: ch.title, page: pageNo });
    let li = 0, first = true, pageInChapter = 0;
    while (li < lines.length) {
      const page = doc.addPage([W, H]); pageNo++; pageInChapter++;
      // running head + folio (must be dropped by the extractor)
      page.drawText(`${epub.title.slice(0, 40)}   ${pageNo}`, { x: M, y: H - 40, size: 8, font: body });
      page.drawText(String(pageNo), { x: W / 2 - 5, y: 30, size: 9, font: body });
      let top = H - M;
      if (first) {
        page.drawText(`Chapter ${ci + 1}`, { x: M, y: top - 10, size: 11, font: bold });
        page.drawText(ch.title.slice(0, 60), { x: M, y: top - 34, size: 18, font: bold });
        top -= 70; first = false;
      }
      // a full-width figure + caption at the bottom of the chapter's 2nd page
      let bottom = M + 20;
      if (pageInChapter === 2) {
        page.drawRectangle({ x: M, y: M + 60, width: W - 2 * M, height: 90, borderColor: rgb(0.4, 0.4, 0.4), borderWidth: 0.8 });
        page.drawText(`Figure ${ci + 1}.1   A schematic of the process described in this chapter, drawn for the test book. It spans both columns of the page.`, { x: M, y: M + 44, size: 8.5, font: body, maxWidth: W - 2 * M, lineHeight: 10.5 });
        page.drawText("SOURCE: Rendered for testing.", { x: M, y: M + 22, size: 8.5, font: body });
        bottom = M + 160;
      }
      for (const col of [0, 1]) {
        let y = top;
        const x = M + col * (COL + GUTTER);
        while (li < lines.length && y > bottom) {
          const l = lines[li];
          page.drawText(l.text, { x: x + (l.indent ? INDENT : 0), y, size: BODY, font: body }); y -= LEAD; li++;
        }
      }
    }
  }

  // /Outlines — one bookmark per chapter
  const ctx = doc.context, pageRefs = doc.getPages().map((p) => p.ref);
  const outlinesRef = ctx.nextRef(), refs = starts.map(() => ctx.nextRef());
  starts.forEach((s, i) => {
    const d: Record<string, PDFObject | string | number> = { Title: PDFString.of(s.title), Parent: outlinesRef, Dest: ctx.obj([pageRefs[s.page], PDFName.of("Fit")]) };
    if (i > 0) d.Prev = refs[i - 1]; if (i + 1 < refs.length) d.Next = refs[i + 1];
    ctx.assign(refs[i], ctx.obj(d));
  });
  ctx.assign(outlinesRef, ctx.obj({ Type: "Outlines", First: refs[0] as PDFRef, Last: refs[refs.length - 1] as PDFRef, Count: refs.length }));
  doc.catalog.set(PDFName.of("Outlines"), outlinesRef);

  fs.writeFileSync(out, await doc.save());
  console.log(`${out}: ${pageNo} pages, ${starts.length} bookmarked chapters, from "${epub.title}"`);
})();
