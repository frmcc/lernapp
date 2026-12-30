// dev · the acceptance test a book must pass before it joins the Abendkapitel library
/**
 * probe-epub.ts — the acceptance test a book must pass BEFORE it is bought in
 * bulk or joins the Abendkapitel library (docs/daily-reading.md).
 *
 *   npx tsx scripts/probe-epub.ts ~/Books/*.epub ~/Books/*.pdf
 *
 * PDFs are probed too (src/lib/reading/pdf-book.ts): chapters come from the file's own
 * bookmarks, chosen by page span so a handbook's Parts are not mistaken for its
 * chapters. A PDF with no bookmarks is a FAIL — its chapter boundaries are
 * unknowable, and the system refuses to guess.
 *
 * No LLM, no DB, no network. All the real work lives in src/lib/reading/epub.ts — the
 * same parser the indexer and the nightly pipeline use, so what this reports is
 * what the feature will actually do with the book, not a second opinion that
 * could drift from it.
 *
 * It answers the three questions that decide whether a seller's EPUBs are
 * usable, and how hard the chapters are to cut out:
 *
 *   1. IS IT DRM-FREE? A wrapped EPUB is an opaque blob — no ToC, no chapters,
 *      no catalogue entry. A purchasing criterion, not a problem to solve
 *      later. Font obfuscation also writes META-INF/encryption.xml and is
 *      harmless; the two are told apart rather than lumped together.
 *   2. DOES THE NAV NAME REAL CHAPTERS? A nav listing only "Teil I / Teil II"
 *      puts the book on the degraded, LLM-reads-the-ToC path.
 *   3. HOW DO CHAPTERS SIT IN THE FILES? A property of the PUBLISHER'S
 *      toolchain, not of the book — which is why one sample answers it for a
 *      seller's whole catalogue:
 *        CLEAN       one chapter, one document
 *        MULTI-FILE  one chapter spread over several documents
 *        ANCHOR      chapters share documents, boundaries fall mid-file
 *      All three are one code path (see the header of src/lib/reading/epub.ts); the
 *      label is a difficulty signal, not a branch.
 *
 * Exit code is the number of books that FAILED, so this can gate a purchase.
 */
import fs from "fs";
import path from "path";
import { parseEpub, readableChapters, isDrmEncrypted, type ParsedEpub, type EpubChapter } from "../src/lib/reading/epub";
import { parsePdfBook, readablePdfChapters, isPdfBytes } from "../src/lib/reading/pdf-book";
import { unzipSync } from "fflate";

/** Fewer real chapters than this and the nav is naming parts, not chapters. */
const MIN_CHAPTERS = 3;
const num = (n: number) => n.toLocaleString("de-DE");

function mappingOf(chapters: EpubChapter[]): "CLEAN" | "MULTI-FILE" | "ANCHOR" {
  if (chapters.some((c) => c.interior)) return "ANCHOR";
  if (chapters.some((c) => c.docs > 1)) return "MULTI-FILE";
  return "CLEAN";
}

async function probePdf(file: string, bytes: Uint8Array): Promise<boolean> {
  let book;
  try {
    book = await parsePdfBook(bytes, { extractText: true });
  } catch (err) {
    console.log(`  ✗ FAIL — ${err instanceof Error ? err.message : err}`);
    return false;
  }
  console.log(`  ${book.title} — ${book.author}`);
  const src = book.chapterSource === "outline" ? "bookmarks" : book.chapterSource === "headings" ? "page HEADINGS (no bookmarks — derived, not declared)" : "NOTHING";
  console.log(`  PDF · ${book.pageCount} pages · chapters from ${src}`);
  if (book.chapterSource === "none") {
    console.log("  ✗ FAIL — no bookmarks and no recognisable chapter headings. Boundaries are unknowable; the system will not guess.");
    console.log("    Look for a bookmarked edition (publisher PDFs usually have one; scans and prints-to-PDF do not).");
    return false;
  }
  const readable = readablePdfChapters(book);
  const matter = book.chapters.filter((c) => c.matter).length;
  const short = book.chapters.length - readable.length - matter;
  const why = [matter ? `${matter} matter/parts` : "", short ? `${short} under 300 words` : ""].filter(Boolean).join(", ");
  console.log(`  ${book.chapters.length} bookmark entries at the chapter level · ${readable.length} real chapters${why ? ` (dropped: ${why})` : ""}`);
  if (short && short >= book.chapters.length / 2) {
    console.log("    NOTE: most bookmarks point at a page or two of text — one per slide or section, not per chapter.");
  }
  for (const c of readable.slice(0, 15)) {
    console.log(`    ${c.title.slice(0, 52).padEnd(54)}${num(c.wordCount).padStart(7)} Wörter  pp. ${c.startPage}–${c.endPage}`);
  }
  if (readable.length > 15) console.log(`    … ${readable.length - 15} more`);
  if (readable.length < MIN_CHAPTERS) {
    console.log(`  ✗ FAIL — only ${readable.length} chapter(s) of substance; the bookmarks name parts, not chapters.`);
    return false;
  }
  const total = readable.reduce((n, c) => n + c.wordCount, 0);
  const median = [...readable].sort((a, b) => a.wordCount - b.wordCount)[Math.floor(readable.length / 2)].wordCount;
  console.log(`  ✓ PASS — ${num(total)} words total, median chapter ${num(median)} words (~${Math.round(median / 200)} min)`);
  if (median > 12_000) console.log("    NOTE: long chapters — over an hour each. The evening pick weighs length; consider reading by section.");
  return true;
}

async function probe(file: string): Promise<boolean> {
  console.log(`\n\x1b[1m${path.basename(file)}\x1b[0m`);
  const bytes = new Uint8Array(fs.readFileSync(file));
  if (isPdfBytes(bytes) || /\.pdf$/i.test(file)) return probePdf(file, bytes);

  // Reported before parsing, because font obfuscation is a PASS and worth
  // seeing, while parseEpub simply refuses real DRM.
  try {
    const enc = isDrmEncrypted(unzipSync(bytes));
    if (!enc.encrypted && enc.detail) console.log(`  · encryption.xml present — ${enc.detail}, harmless`);
  } catch {
    /* parseEpub reports the unreadable archive properly below */
  }

  let epub: ParsedEpub;
  try {
    epub = parseEpub(bytes);
  } catch (err) {
    console.log(`  ✗ FAIL — ${err instanceof Error ? err.message : err}`);
    if (String(err).includes("DRM")) console.log("    Unusable: no ToC, no chapters. Do not buy from this seller.");
    return false;
  }

  const readable = readableChapters(epub);
  const dropped = epub.chapters.length - readable.length;

  console.log(`  ${epub.title} — ${epub.author}`);
  console.log(`  EPUB ${epub.version} · ${epub.navKind} · ${epub.spine.length} spine items`);
  console.log(
    `  ${epub.chapters.length} nav entries · ${readable.length} real chapters` +
      `${dropped ? ` (${dropped} front/back matter dropped)` : ""} · mapping: \x1b[1m${mappingOf(readable)}\x1b[0m`,
  );

  for (const c of readable.slice(0, 15)) {
    const span = `${c.docs} file${c.docs === 1 ? "" : "s"}${c.interior ? ", mid-file start" : ""}`;
    console.log(`    ${c.title.slice(0, 52).padEnd(54)}${num(c.wordCount).padStart(7)} Wörter  ${span}`);
  }
  if (readable.length > 15) console.log(`    … ${readable.length - 15} more`);

  if (epub.navKind === "spine") {
    console.log("    NOTE: this book names no chapters — they were derived from its document splits,");
    console.log("          so a chapter may run on into the next. Usable, just not exact.");
  }

  if (readable.length < MIN_CHAPTERS) {
    console.log(`  ✗ FAIL — only ${readable.length} chapter(s) of substance; the nav names parts, not chapters.`);
    return false;
  }

  const total = readable.reduce((n, c) => n + c.wordCount, 0);
  const median = [...readable].sort((a, b) => a.wordCount - b.wordCount)[Math.floor(readable.length / 2)].wordCount;
  // ~200 wpm on an e-reader; the evening selector has to honour "a chapter I
  // can finish tonight", and a library whose median chapter is an hour long
  // changes what it should pick.
  console.log(`  ✓ PASS — ${num(total)} words total, median chapter ${num(median)} words (~${Math.round(median / 200)} min)`);
  if (mappingOf(readable) === "ANCHOR") console.log("    NOTE: chapter boundaries fall inside documents — the slicer cuts between #ids.");
  return true;
}

const files = process.argv.slice(2).filter((f) => /\.(epub|pdf)$/i.test(f));
if (!files.length) {
  console.error("usage: npx tsx scripts/probe-epub.ts <book.epub|book.pdf> [more …]");
  process.exit(2);
}

(async () => {
  let failed = 0;
  for (const file of files) {
    try {
      if (!(await probe(file))) failed++;
    } catch (err) {
      console.log(`  ✗ FAIL — ${err instanceof Error ? err.stack : err}`);
      failed++;
    }
  }
  console.log(
    `\n${files.length - failed}/${files.length} passed.` +
      (failed ? ` \x1b[1m${failed} book(s) unusable as-is.\x1b[0m` : " Safe to buy more from these sellers."),
  );
  process.exit(failed);
})();
