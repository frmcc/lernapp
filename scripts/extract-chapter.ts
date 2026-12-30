// dev · cut one chapter out of one book as a standalone EPUB
/**
 * extract-chapter.ts — cut one chapter out of one book as a standalone EPUB.
 *
 *   npx tsx scripts/extract-chapter.ts <book.epub>                  # list chapters
 *   npx tsx scripts/extract-chapter.ts <book.epub> 9 [outDir]       # by number
 *   npx tsx scripts/extract-chapter.ts <book.epub> "easier question"
 *
 * The manual form of what the nightly job does at 20:00 (docs/daily-reading.md
 * §4). Deterministic — no LLM anywhere in this path — and it verifies its own
 * output by parsing the file it just wrote: a chapter EPUB that cannot be
 * re-read is a chapter EPUB the e-reader will not open either.
 */
import fs from "fs";
import path from "path";
import { parseEpub, readableChapters, buildChapterEpub, chapterText, chapterFileName, countWords } from "../src/lib/reading/epub";

const [bookPath, selector, outDir = process.cwd()] = process.argv.slice(2);
if (!bookPath) {
  console.error('usage: npx tsx scripts/extract-chapter.ts <book.epub> [<number>|"title substring"] [outDir]');
  process.exit(2);
}

const epub = parseEpub(new Uint8Array(fs.readFileSync(bookPath)));
const chapters = readableChapters(epub);
console.log(`${epub.title} — ${epub.author}  (${chapters.length} chapters)\n`);

if (!selector) {
  chapters.forEach((c, i) => {
    console.log(`  ${String(i + 1).padStart(3)}. ${c.title.slice(0, 60).padEnd(62)}${c.wordCount.toLocaleString("de-DE").padStart(7)} Wörter  ~${Math.round(c.wordCount / 200)} min`);
  });
  console.log("\nPick one by its number, or by a bit of its title.");
  process.exit(0);
}

const byNumber = /^\d+$/.test(selector) ? chapters[Number(selector) - 1] : undefined;
const matches = byNumber
  ? [byNumber]
  : chapters.filter((c) => c.title.toLowerCase().includes(selector.toLowerCase()));
if (!matches.length) {
  console.error(`No chapter matches "${selector}".`);
  process.exit(1);
}
if (matches.length > 1) {
  console.error(`"${selector}" matches ${matches.length} chapters:\n${matches.map((c) => `  ${c.title}`).join("\n")}`);
  process.exit(1);
}

const chapter = matches[0];
const built = buildChapterEpub(epub, chapter);
const outPath = path.join(outDir, chapterFileName(epub, chapter, new Date()));
fs.writeFileSync(outPath, built);

// Read back what was written — the cheapest guard against shipping a file the
// Boox silently refuses.
const round = parseEpub(new Uint8Array(fs.readFileSync(outPath)));
const sourceWords = countWords(chapterText(epub, chapter));
const builtWords = round.chapters.reduce((n, c) => n + c.wordCount, 0);
const assets = Object.keys(round.files).filter((f) => f.includes("/assets/")).length;
const drift = sourceWords ? Math.abs(builtWords - sourceWords) / sourceWords : 0;

console.log(`  ${chapter.title}`);
console.log(`  ${sourceWords.toLocaleString("de-DE")} Wörter · ${chapter.docs} source file(s)${chapter.interior ? " · mid-file start" : ""} · ~${Math.round(sourceWords / 200)} min`);
console.log(`  → ${outPath}  (${(built.length / 1024).toFixed(0)} KB, ${assets} asset(s) carried over)`);
console.log(`  re-parsed: ${builtWords.toLocaleString("de-DE")} Wörter${drift > 0.02 ? `  ⚠ ${(drift * 100).toFixed(1)}% drift` : "  ✓ intact"}`);
process.exit(drift > 0.02 ? 1 : 0);
