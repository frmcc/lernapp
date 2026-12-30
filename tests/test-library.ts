// @suite library
/**
 * Catalogue tests — run with `npm run test:library`. No LLM calls, no network:
 * the book is built here with fflate and the model's answer is written by hand.
 *
 * What matters, and is pinned here:
 *
 *   1. THE ORDINAL COMES FROM THE MARKER, NEVER FROM POSITION. If the model
 *      drops or reorders one block, keying by position would slide every
 *      summary onto the wrong chapter — the same silent off-by-one the chapter
 *      boundaries themselves sprang once (src/lib/reading/epub.ts). A wrong summary is
 *      worse than a missing one: it makes the selector confidently pick the
 *      wrong chapter, every evening, for ever.
 *   2. A MIS-PARSE IS SILENT. Nothing crashes when a block is malformed — it
 *      just produces an empty summary, and a chapter with an empty summary is
 *      invisible to the nightly selector permanently. So the parser tolerates
 *      the decorations models actually add, and the indexer counts what came
 *      back and marks the book `needs_review` when too little did.
 *   3. THE PROMPT STAYS BOUNDED. The per-chapter excerpt shrinks as a book gets
 *      more chapters, so no single book can blow up its one call.
 *   4. ONE SYNC AT A TIME, LIVE BY ITS BEAT. "Sync & index" runs ~40 s a book in
 *      the background; a 130-book run outlived the old one-hour window keyed on
 *      its START, the button unlocked, and a second tap summarised every
 *      remaining book again. A run is live while its job row beats.
 */
import { readFileSync } from "fs";
import { zipSync, strToU8, type Zippable } from "fflate";
import { parseEpub, readableChapters, countWords } from "../src/lib/reading/epub";
import {
  parseCatalogueResponse,
  buildCataloguePrompt,
  buildCataloguePrompts,
  chunkChaptersForCatalogue,
  excerptWordsFor,
  EXCERPT_MAX_WORDS,
  EXCERPT_MIN_WORDS,
  EXCERPT_BUDGET_WORDS,
} from "../src/lib/reading/library";
import { liveLibrarySyncWhere, LIBRARY_SYNC_STALE_MS } from "../src/lib/reading/library-ingest";
import { HEARTBEAT_MS } from "../src/lib/jobs/job-heartbeat";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

// Statistics/maths content per AGENTS.md — never chemistry or biology.
const SENTENCE = "Die Standardabweichung misst die Streuung einer Verteilung um ihren Mittelwert. ";
const prose = (words: number) => SENTENCE.repeat(Math.ceil(words / countWords(SENTENCE)));

function testBook(chapterCount: number, words = 1200): Uint8Array {
  const ids = Array.from({ length: chapterCount }, (_, i) => i);
  const z: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(`<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
    "OEBPS/content.opf": strToU8(`<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Statistik für Ungeduldige</dc:title><dc:creator>Bayes, Thomas</dc:creator><dc:language>de</dc:language><dc:identifier id="id">urn:x:1</dc:identifier></metadata>
  <manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>${ids.map((i) => `<item id="c${i}" href="c${i}.html" media-type="application/xhtml+xml"/>`).join("")}</manifest>
  <spine toc="ncx">${ids.map((i) => `<itemref idref="c${i}"/>`).join("")}</spine>
</package>`),
    "OEBPS/toc.ncx": strToU8(`<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap>
${ids.map((i) => `<navPoint id="n${i}" playOrder="${i + 1}"><navLabel><text>Kapitel ${i + 1}</text></navLabel><content src="c${i}.html"/></navPoint>`).join("\n")}
</navMap></ncx>`),
  };
  for (const i of ids) {
    z[`OEBPS/c${i}.html`] = strToU8(
      `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body><h2>Kapitel ${i + 1}</h2><p>${prose(words)}</p></body></html>`,
    );
  }
  return zipSync(z);
}

// ── 1. The ordinal is authoritative ──────────────────────────────────────────
console.log("ordinals come from the marker, not from position");
{
  // The model answered chapters 0 and 2 and skipped 1 — the exact shape that
  // would slide every later summary one chapter forward if read positionally.
  const raw = `===CHAPTER 0===
SUMMARY: Introduces the mean.
TAGS: mean, central tendency

===CHAPTER 2===
SUMMARY: Covers regression to the mean.
TAGS: regression, sampling`;
  const m = parseCatalogueResponse(raw);
  check("a skipped block leaves a GAP, it does not shift", m.has(0) && !m.has(1) && m.has(2), `keys ${[...m.keys()]}`);
  check("and the surviving summaries stay on their own chapters", m.get(2)!.summary.includes("regression"));

  // Out of order, which a model will occasionally do.
  const shuffled = parseCatalogueResponse(`===CHAPTER 5===
SUMMARY: Five.
TAGS: e

===CHAPTER 1===
SUMMARY: One.
TAGS: a`);
  check("out-of-order blocks land on the right ordinals", shuffled.get(1)!.summary === "One." && shuffled.get(5)!.summary === "Five.");
}

// ── 2. Tolerating what models actually emit ──────────────────────────────────
console.log("tolerating decoration and chatter");
{
  const raw = `Sure! Here is the catalogue for this book:

===CHAPTER 0===
**SUMMARY:** Explains the spread of a distribution. Shows why the
mean alone says too little.
**TAGS:** "spread", variance; standard deviation

=== CHAPTER 1 ===
SUMMARY: Second chapter.
TAGS: correlation`;
  const m = parseCatalogueResponse(raw);
  check("a preamble before the first marker is discarded", m.size === 2, `size ${m.size}`);
  check("bold labels are still labels", m.get(0)!.summary.startsWith("Explains the spread"), m.get(0)?.summary);
  check("a multi-line summary is joined into one line", !m.get(0)!.summary.includes("\n"));
  check("the summary stops before TAGS", !/TAGS/i.test(m.get(0)!.summary));
  check("quotes are stripped from tags", m.get(0)!.tags.includes("spread"), JSON.stringify(m.get(0)!.tags));
  check("semicolons separate tags too", m.get(0)!.tags.includes("standard deviation"), JSON.stringify(m.get(0)!.tags));
  check("spaces inside a marker are tolerated", m.has(1));
}

// ── 3. Degenerate answers produce nothing, never nonsense ────────────────────
console.log("degenerate answers");
{
  check("empty input yields an empty map", parseCatalogueResponse("").size === 0);
  check("prose with no markers yields an empty map", parseCatalogueResponse("I am afraid I cannot do that.").size === 0);
  const noBody = parseCatalogueResponse("===CHAPTER 3===\n\n===CHAPTER 4===\nSUMMARY: There.");
  check("a marker with no body is absent, not empty-but-present", !noBody.has(3) && noBody.has(4), `keys ${[...noBody.keys()]}`);
  const tagsOnly = parseCatalogueResponse("===CHAPTER 7===\nTAGS: a, b");
  check("tags without a summary are still recorded", tagsOnly.get(7)?.tags.length === 2 && tagsOnly.get(7)?.summary === "");
  const many = parseCatalogueResponse(`===CHAPTER 0===\nSUMMARY: x\nTAGS: ${Array.from({ length: 20 }, (_, i) => `t${i}`).join(", ")}`);
  check("a runaway tag list is capped", many.get(0)!.tags.length === 8, `${many.get(0)!.tags.length}`);
  check("a negative ordinal is ignored", parseCatalogueResponse("===CHAPTER -1===\nSUMMARY: x").size === 0);

  // The prompt says CHAPTER/SUMMARY, but the parser stays bilingual so a model
  // drifting into the old German register costs nothing.
  const german = parseCatalogueResponse("===KAPITEL 2===\nZUSAMMENFASSUNG: Alte Form.\nTAGS: Heuristik");
  check("the old German-form response still parses (drift tolerance)", german.get(2)?.summary === "Alte Form." && german.get(2)?.tags[0] === "Heuristik", JSON.stringify([...german]));
}

// ── 4. The prompt stays bounded ──────────────────────────────────────────────
console.log("prompt budget");
{
  check("few chapters get the full excerpt", excerptWordsFor(4) === EXCERPT_MAX_WORDS);
  check("many chapters share the budget", excerptWordsFor(40) === Math.floor(EXCERPT_BUDGET_WORDS / 40));
  check("a huge chapter count still gets a usable excerpt", excerptWordsFor(500) === EXCERPT_MIN_WORDS);

  const small = parseEpub(testBook(6));
  const large = parseEpub(testBook(40));
  const pSmall = buildCataloguePrompt(small, readableChapters(small));
  const pLarge = buildCataloguePrompt(large, readableChapters(large));

  check("every chapter appears exactly once, by ordinal", readableChapters(large).every((c) => (pLarge.match(new RegExp(`===CHAPTER ${c.ordinal}===`, "g")) || []).length === 1));
  check("the book's title and author are in the prompt", pSmall.includes("Statistik für Ungeduldige") && pSmall.includes("Bayes, Thomas"));
  check("each block carries its chapter's length", pSmall.includes("LENGTH:"));
  // The real invariant is the BUDGET, not a ratio: a 6-chapter book never
  // reaches it (its excerpts are capped), while a 40-chapter book lands exactly
  // on it instead of growing with the chapter count.
  check("a 40-chapter book spends exactly the budget, not 40 × the maximum", 40 * excerptWordsFor(40) === EXCERPT_BUDGET_WORDS);
  check("a small book stays well under it", 6 * excerptWordsFor(6) < EXCERPT_BUDGET_WORDS);
  check("one call is enough for a normal book", buildCataloguePrompts(large, readableChapters(large)).length === 1);
  check("and it stays a comfortable size", pLarge.length < 120_000, `${pLarge.length} chars`);

  // Beyond ~80 chapters the excerpt floor stops the share shrinking, so the
  // budget can only be held by making more calls.
  const huge = Array.from({ length: 500 }, (_, i) => ({ ...readableChapters(small)[0], ordinal: i }));
  const chunks = chunkChaptersForCatalogue(huge);
  check("a 500-chapter book is split rather than sent as one giant call", chunks.length > 1, `${chunks.length} chunk(s)`);
  check("every chunk stays inside the budget", chunks.every((c) => c.length * excerptWordsFor(huge.length) <= EXCERPT_BUDGET_WORDS));
  check("and no chapter is lost or duplicated by the split",
    chunks.flat().length === huge.length && new Set(chunks.flat().map((c) => c.ordinal)).size === huge.length);
}

// ── 5. Round trip: prompt out, answer in, every chapter covered ──────────────
console.log("round trip");
{
  const epub = parseEpub(testBook(9));
  const chapters = readableChapters(epub);
  // Exactly what a well-behaved model returns for that prompt.
  const answer = chapters
    .map((c) => `===CHAPTER ${c.ordinal}===\nSUMMARY: Summary of ${c.title}.\nTAGS: statistics, chapter${c.ordinal}`)
    .join("\n\n");
  const m = parseCatalogueResponse(answer);
  const covered = chapters.filter((c) => m.get(c.ordinal)?.summary).length;
  check("every chapter of the book comes back covered", covered === chapters.length, `${covered}/${chapters.length}`);
  check("and each summary belongs to its own chapter", chapters.every((c) => m.get(c.ordinal)!.summary.includes(c.title)));
}

console.log("one sync at a time, live by its beat");
{
  const now = new Date("2026-10-31T15:00:00Z");
  const where = liveLibrarySyncWhere("user_1", now);
  const since = (where.updatedAt as { gte: Date }).gte;
  check("a sync is live by its last beat", since.getTime() === now.getTime() - LIBRARY_SYNC_STALE_MS, since.toISOString());
  check("…never by its start", !("createdAt" in where));
  check("…only a running one of this account's library syncs",
    where.userId === "user_1" && where.type === "library_index" && JSON.stringify(where.status) === JSON.stringify({ in: ["pending", "processing"] }));
  check("the window spans three missed beats", LIBRARY_SYNC_STALE_MS >= 3 * HEARTBEAT_MS);

  // The wiring, comments stripped (they quote the code they replaced).
  const strip = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const sync = strip(readFileSync(new URL("../src/app/api/library/sync/route.ts", import.meta.url), "utf8"));
  const books = strip(readFileSync(new URL("../src/app/api/library/books/route.ts", import.meta.url), "utf8"));
  check("the sync route asks the shared rule before it starts", /findFirst\(\{ where: liveLibrarySyncWhere\(userId, now\)/.test(sync));
  check("…and no start-keyed window is left in either route", !/createdAt: \{ gte/.test(sync) && !/createdAt: \{ gte/.test(books));
  check("the run beats while it lives and stops beating when it ends",
    /const stopBeat = startJobHeartbeat\(job\.id\)/.test(sync) && /finally \{\s*stopBeat\(\);/.test(sync));
  check("two taps at once: the older live job wins", /orderBy: \[\{ createdAt: "asc" \}, \{ id: "asc" \}\]/.test(sync) && /first\.id !== job\.id/.test(sync));
  check("the shelf's \"Indexing…\" reads the same rule", /liveLibrarySyncWhere\(gate\.userId\)/.test(books));
}

console.log(failures ? `\n${failures} test(s) failed.` : "\nAll catalogue tests passed.");
process.exit(failures ? 1 : 0);
