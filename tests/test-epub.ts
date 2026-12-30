// @suite epub
/**
 * EPUB parsing / chapter-extraction tests — run with `npm run test:epub`.
 * No LLM calls, no network: the books are built here with fflate and cut for
 * real, the same way test-topic-split.ts builds and cuts PDFs.
 *
 * The feature: one chapter of one book, as a standalone EPUB, on the e-reader
 * each evening — not used in this copy, which keeps the reader. What matters, and is pinned here:
 *
 *   1. A CHAPTER IS A BYTE RANGE IN THE CONCATENATED SPINE. The nav anchor for
 *      a chapter routinely sits near the END of the PREVIOUS document — 78% and
 *      99% through, measured in "Thinking, Fast and Slow". Treating the
 *      anchor's document as the chapter gives a seven-word chapter 1 and slides
 *      every later TITLE onto the PREVIOUS chapter's text, silently. Fixture 1
 *      reproduces exactly that layout; it is the reason this file exists.
 *   2. NOTHING IS LOST AT THE END. The last chapter runs to the end of the
 *      spine, so a chapter split across files keeps its tail.
 *   3. A SLICE IS STILL VALID XHTML. Cutting at a byte offset orphans closing
 *      tags and leaves others open; readers may reject that outright.
 *   4. WHAT COMES OUT PARSES BACK IN. Every built chapter is re-parsed and must
 *      carry the same words — the cheapest guard against shipping a file the
 *      Boox cannot open.
 *   5. ANY EPUB, NOT JUST WELL-MADE ONES. The five sample books are a sample,
 *      not the specification. Reliability beats precision by the owner's
 *      explicit call — a chapter that runs on into the next one is worth far
 *      more than a book that never arrives — so a missing table of contents, an
 *      OPF that breaks strict XML, a missing container.xml, a nav pointing at
 *      files that are not there, a spine that resolves to nothing and a
 *      Windows-1252 document all DEGRADE rather than fail. Section 8.
 *   6. REFUSAL IS STILL SAFE where nothing can be salvaged. DRM and a
 *      non-archive throw an EpubError, and the book stays out of the catalogue
 *      rather than entering it half-read.
 */
import { zipSync, strToU8, type Zippable } from "fflate";
import {
  parseEpub,
  readableChapters,
  buildChapterEpub,
  chapterText,
  chapterExcerpt,
  chapterFileName,
  balanceHtml,
  xhtmlToText,
  countWords,
  EpubError,
} from "../src/lib/reading/epub";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
function near(actual: number, expected: number, tolerance = 0.02): boolean {
  return Math.abs(actual - expected) <= Math.max(3, expected * tolerance);
}

// Statistics/maths content per AGENTS.md — never chemistry or biology.
const SENTENCE = "Die Standardabweichung misst die Streuung einer Verteilung um ihren Mittelwert. ";
const WORDS_PER_SENTENCE = countWords(SENTENCE);
const prose = (words: number) => SENTENCE.repeat(Math.ceil(words / WORDS_PER_SENTENCE));

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;

function book(files: Record<string, string>, extra: Zippable = {}): Uint8Array {
  const z: Zippable = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
    "META-INF/container.xml": strToU8(CONTAINER),
    ...extra,
  };
  for (const [p, c] of Object.entries(files)) z[p] = strToU8(c);
  return zipSync(z);
}

function opf2(items: string, spine: string, title: string): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="2.0" unique-identifier="id">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>Kahneman, Daniel</dc:creator><dc:language>de</dc:language><dc:identifier id="id">urn:x:1</dc:identifier></metadata>
  <manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>${items}</manifest>
  <spine toc="ncx">${spine}</spine>
</package>`;
}
function ncx(points: { label: string; src: string }[]): string {
  return `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap>
${points.map((p, i) => `<navPoint id="n${i}" playOrder="${i + 1}"><navLabel><text>${p.label}</text></navLabel><content src="${p.src}"/></navPoint>`).join("\n")}
</navMap></ncx>`;
}
const page = (body: string) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body>${body}</body></html>`;

// ── 1. The Kahneman layout: anchors at the END of the preceding document ─────
console.log("anchor-to-anchor extents (the Thinking-Fast-and-Slow layout)");
{
  // split_003 Introduction text · split_004 part divider carrying ch1's anchor
  // near its end · split_005 chapter 1 text, carrying ch2's anchor at 99% ·
  // split_006 chapter 2 text.
  const files: Record<string, string> = {
    "OEBPS/content.opf": opf2(
      [3, 4, 5, 6].map((n) => `<item id="s${n}" href="split_00${n}.html" media-type="application/xhtml+xml"/>`).join(""),
      [3, 4, 5, 6].map((n) => `<itemref idref="s${n}"/>`).join(""),
      "Schnelles Denken, langsames Denken",
    ),
    "OEBPS/toc.ncx": ncx([
      { label: "Introduction", src: "split_003.html" },
      { label: "1. Die Personen der Handlung", src: "split_004.html#filepos49531" },
      { label: "2. Aufmerksamkeit und Anstrengung", src: "split_005.html#filepos80617" },
    ]),
    "OEBPS/split_003.html": page(`<p>${prose(2000)}</p>`),
    // The anchor sits AFTER the divider's own words, near the end of the file.
    "OEBPS/split_004.html": page(`<p>Erster Teil</p><p id="filepos49531"></p>`),
    // Chapter 1's text, with chapter 2's anchor at the very end.
    "OEBPS/split_005.html": page(`<p>${prose(4000)}</p><p id="filepos80617"></p>`),
    "OEBPS/split_006.html": page(`<p>${prose(3000)}</p>`),
  };
  const epub = parseEpub(book(files));
  const chapters = readableChapters(epub);

  check("the divider page is not mistaken for chapter 1", chapters.length === 3, `got ${chapters.length} readable chapters`);
  const ch1 = chapters.find((c) => c.title.startsWith("1."));
  const ch2 = chapters.find((c) => c.title.startsWith("2."));
  check("chapter 1 carries its own text, not the divider's", !!ch1 && near(ch1.wordCount, 4000), `got ${ch1?.wordCount}`);
  check("chapter 2 carries its own text, not chapter 1's", !!ch2 && near(ch2.wordCount, 3000), `got ${ch2?.wordCount}`);
  check("chapter 1 spans the two documents it really occupies", ch1?.docs === 2, `got ${ch1?.docs}`);
  check("a mid-document start is flagged interior", ch2?.interior === true);
  check("the text of chapter 1 is the text of chapter 1", !!ch1 && near(countWords(chapterText(epub, ch1)), 4000));
}

// ── 1b. Anchors that land mid-word, and the page break that is the real edge ─
console.log("anchors that are not where the chapter starts");
{
  // Verbatim shape of the Kahneman file: `filepos` values are byte positions
  // from the original MOBI, so Calibre drops an EMPTY <a> wherever they fall —
  // here inside the word "role", inside chapter 1's closing quote box. The
  // chapter really starts at the page break that ends the document.
  const files: Record<string, string> = {
    "OEBPS/content.opf": opf2(
      `<item id="a" href="a.html" media-type="application/xhtml+xml"/><item id="b" href="b.html" media-type="application/xhtml+xml"/>`,
      `<itemref idref="a"/><itemref idref="b"/>`,
      "Schnelles Denken",
    ),
    "OEBPS/toc.ncx": ncx([
      { label: "Kapitel 1", src: "a.html" },
      { label: "Kapitel 2", src: "a.html#filepos264857" },
    ]),
    "OEBPS/a.html": page(
      `<h2>Kapitel 1</h2><p>${prose(1200)}</p>` +
        `<blockquote><p>Er sieht aus wie fuer eine Fuehrungsro<a id="filepos264857" class="calibre6"></a>lle.</p></blockquote>` +
        `<blockquote><p>${prose(40)}</p></blockquote>` +
        `<div class="mbppagebreak" id="calibre_pb_34"></div>`,
    ),
    "OEBPS/b.html": page(`<h2>Kapitel 2</h2><p>${prose(900)}</p>`),
  };
  const epub = parseEpub(book(files));
  const [c1, c2] = epub.chapters;
  const t2 = chapterText(epub, c2);

  check("no attribute text leaks in when the anchor sits inside a tag", !/class\s*=|calibre6|filepos/.test(t2), t2.slice(0, 80));
  check("the chapter starts at its own heading, not mid-word", t2.startsWith("Kapitel 2"), JSON.stringify(t2.slice(0, 60)));
  check("the previous chapter keeps its closing quotes", near(c1.wordCount, 1200 + 8 + 40, 0.1), `got ${c1.wordCount}`);
  check("and the split word is not divided between them", !/Fuehrungsro\b/.test(t2) && !t2.includes("lle."));
}

// ── 1b2. Anchors that miss by a few HUNDRED words ────────────────────────────
console.log("anchors that land well before the page break");
{
  // Kahneman chapters 26–38: the anchor lands ~300 words before the document's
  // terminating page break, far outside the tight heading budget. The page
  // break ends the document, so the chapter plainly starts in the next one.
  const files: Record<string, string> = {
    "OEBPS/content.opf": opf2(
      `<item id="a" href="a.html" media-type="application/xhtml+xml"/><item id="b" href="b.html" media-type="application/xhtml+xml"/>`,
      `<itemref idref="a"/><itemref idref="b"/>`,
      "Schnelles Denken",
    ),
    "OEBPS/toc.ncx": ncx([
      { label: "Kapitel 25", src: "a.html" },
      { label: "Kapitel 26", src: "a.html#filepos752484" },
    ]),
    "OEBPS/a.html": page(
      `<h2>Kapitel 25</h2><p>${prose(1200)}</p><p>Viele Gelehrte haben sch<a id="filepos752484" class="calibre6"></a>on einmal daran gedacht.</p>` +
        `<p>${prose(300)}</p><div class="mbppagebreak" id="calibre_pb_90"></div>`,
    ),
    "OEBPS/b.html": page(`<h2>Kapitel 26</h2><p>${prose(900)}</p>`),
  };
  const epub = parseEpub(book(files));
  const [c25, c26] = epub.chapters;
  const t26 = chapterText(epub, c26);
  check("a 300-word miss still snaps to the terminating page break", t26.startsWith("Kapitel 26"), JSON.stringify(t26.slice(0, 60)));
  check("the skipped tail stays with the previous chapter", near(c25.wordCount, 1200 + 300 + 8, 0.1), `got ${c25.wordCount}`);
  check("and no word is split across the boundary", !t26.includes("on einmal") && !/sch$/.test(chapterText(epub, c25).trimEnd()));
}

// ── 1c. Snapping is bounded — it must not swallow real prose ─────────────────
console.log("bounded snapping");
{
  const files: Record<string, string> = {
    "OEBPS/content.opf": opf2(
      `<item id="a" href="a.html" media-type="application/xhtml+xml"/>`,
      `<itemref idref="a"/>`,
      "X",
    ),
    "OEBPS/toc.ncx": ncx([
      { label: "Kapitel 1", src: "a.html" },
      { label: "Kapitel 2", src: "a.html#start2" },
    ]),
    // 400 words of real prose sit between the anchor and the next heading, far
    // more than a stray quote box: the anchor must stand.
    "OEBPS/a.html": page(`<p>${prose(500)}</p><p id="start2">${prose(400)}</p><h2>Ein spaeterer Abschnitt</h2><p>${prose(300)}</p>`),
  };
  const epub = parseEpub(book(files));
  check("a distant heading does not steal 400 words from the chapter", near(epub.chapters[1].wordCount, 700, 0.05), `got ${epub.chapters[1].wordCount}`);
}

// ── 2. Chapters spread over several files, and the tail of the book ──────────
console.log("multi-file chapters");
{
  const parts = ["a", "b", "c"];
  const files: Record<string, string> = {
    "OEBPS/content.opf": opf2(
      [1, 2].flatMap((n) => parts.map((p) => `<item id="c${n}${p}" href="ch${n}${p}.html" media-type="application/xhtml+xml"/>`)).join(""),
      [1, 2].flatMap((n) => parts.map((p) => `<itemref idref="c${n}${p}"/>`)).join(""),
      "Die Kunst des klaren Denkens",
    ),
    "OEBPS/toc.ncx": ncx([
      { label: "Kapitel 1", src: "ch1a.html" },
      { label: "Kapitel 2", src: "ch2a.html" },
    ]),
  };
  for (const n of [1, 2]) for (const p of parts) files[`OEBPS/ch${n}${p}.html`] = page(`<p>${prose(1000)}</p>`);
  const epub = parseEpub(book(files));
  const [c1, c2] = epub.chapters;
  check("a chapter split across three files keeps all three", near(c1.wordCount, 3000) && c1.docs === 3, `got ${c1.wordCount} / ${c1.docs} docs`);
  check("the LAST chapter runs to the end of the spine", near(c2.wordCount, 3000) && c2.docs === 3, `got ${c2.wordCount} / ${c2.docs} docs`);
}

// ── 3. A fragment that is only a scroll target must not read as interior ─────
console.log("fragments that are not chapter boundaries");
{
  const files: Record<string, string> = {
    "OEBPS/content.opf": opf2(
      [1, 2].map((n) => `<item id="c${n}" href="ch${n}.html" media-type="application/xhtml+xml"/>`).join(""),
      [1, 2].map((n) => `<itemref idref="c${n}"/>`).join(""),
      "Statistik für Ungeduldige",
    ),
    "OEBPS/toc.ncx": ncx([
      { label: "Kapitel 1", src: "ch1.html#top" },
      { label: "Kapitel 2", src: "ch2.html#top" },
    ]),
    "OEBPS/ch1.html": page(`<div id="top"><p>${prose(1500)}</p></div>`),
    "OEBPS/ch2.html": page(`<div id="top"><p>${prose(1500)}</p></div>`),
  };
  const epub = parseEpub(book(files));
  check("an #id at the head of a file is not an interior boundary", epub.chapters.every((c) => !c.interior));
  check("and the chapter is still the whole file", near(epub.chapters[0].wordCount, 1500), `got ${epub.chapters[0].wordCount}`);
}

// ── 4. Apparatus is never a reading recommendation ───────────────────────────
console.log("front and back matter");
{
  const labels = ["Cover", "Inhalt", "Kapitel 1: Wahrscheinlichkeit", "Anmerkungen", "Register", "EULA"];
  const files: Record<string, string> = {
    "OEBPS/content.opf": opf2(
      labels.map((_, i) => `<item id="d${i}" href="d${i}.html" media-type="application/xhtml+xml"/>`).join(""),
      labels.map((_, i) => `<itemref idref="d${i}"/>`).join(""),
      "Der Zufall und die Zahlen",
    ),
    "OEBPS/toc.ncx": ncx(labels.map((label, i) => ({ label, src: `d${i}.html` }))),
    ...Object.fromEntries(labels.map((_, i) => [`OEBPS/d${i}.html`, page(`<p>${prose(2000)}</p>`)])),
  };
  const epub = parseEpub(book(files));
  const readable = readableChapters(epub);
  check("apparatus is dropped however long it is", readable.length === 1, `kept ${readable.map((c) => c.title).join(", ")}`);
  check("the real chapter survives", readable[0]?.title.startsWith("Kapitel 1"));
}

// ── 5. Repairing a slice ─────────────────────────────────────────────────────
console.log("balanceHtml");
{
  check("orphan closing tags are dropped", balanceHtml("</div><p>hi</p>") === "<p>hi</p>");
  check("open tags are closed", balanceHtml("<div><p>hi") === "<div><p>hi</p></div>");
  check("void elements are not closed", balanceHtml("<p>a<br/>b") === "<p>a<br/>b</p>");
  check("self-closing tags are left alone", balanceHtml('<img src="x.png"/>') === '<img src="x.png"/>');
  check("well-formed input is unchanged", balanceHtml("<p><em>x</em></p>") === "<p><em>x</em></p>");
  check("attributes containing '>' survive", balanceHtml('<p title="a>b">x') === '<p title="a>b">x</p>');
}

// ── 6. What comes out must parse back in ─────────────────────────────────────
console.log("building a standalone chapter");
{
  const files: Record<string, string> = {
    "OEBPS/content.opf": opf2(
      `<item id="a" href="a.html" media-type="application/xhtml+xml"/><item id="b" href="b.html" media-type="application/xhtml+xml"/><item id="img" href="img/fig.png" media-type="image/png"/><item id="css" href="style.css" media-type="text/css"/>`,
      `<itemref idref="a"/><itemref idref="b"/>`,
      "Denkfehler",
    ),
    "OEBPS/toc.ncx": ncx([
      { label: "Kapitel 1: Die Basisrate", src: "a.html" },
      { label: "Kapitel 2", src: "b.html#mitte" },
    ]),
    // Chapter 1 ends mid-b.html, and references an image and a stylesheet.
    "OEBPS/a.html": page(`<link rel="stylesheet" href="style.css"/><p>${prose(1200)}</p><p><img src="img/fig.png" alt="Streudiagramm"/></p>`),
    "OEBPS/b.html": page(`<p>${prose(800)}</p><p id="mitte">${prose(600)}</p>`),
    "OEBPS/style.css": "p { margin: 1em 0 }",
  };
  const zipped = book(files, { "OEBPS/img/fig.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]) });
  const epub = parseEpub(zipped);
  const ch = epub.chapters[0];
  check("the chapter stops at the next chapter's anchor", near(ch.wordCount, 2000), `got ${ch.wordCount}`);

  const built = buildChapterEpub(epub, ch);

  // The classic hand-built-EPUB failure: readers reject an archive whose first
  // entry is not a STORED `mimetype`.
  const name = new TextDecoder().decode(built.slice(30, 38));
  const method = built[8] | (built[9] << 8);
  check("mimetype is the first zip entry", name === "mimetype", `first entry is "${name}"`);
  check("mimetype is stored, not deflated", method === 0, `compression method ${method}`);

  const round = parseEpub(built);
  check("the built file parses back as an EPUB", round.chapters.length === 1);
  check("with the chapter's title", round.title === ch.title, `got "${round.title}"`);
  check("and its words intact", near(round.chapters[0].wordCount, ch.wordCount, 0.05), `${round.chapters[0].wordCount} vs ${ch.wordCount}`);
  check("the referenced image travelled with it", Object.keys(round.files).some((f) => f.includes("assets/") && f.endsWith(".png")));
  check("the stylesheet travelled with it", Object.keys(round.files).some((f) => f.endsWith(".css")));
  check("asset references were rewritten", !/src="img\/fig\.png"/.test(new TextDecoder().decode(round.files["OEBPS/chapter.xhtml"])));
  check("no <body> tags survived inside the chapter body", (new TextDecoder().decode(round.files["OEBPS/chapter.xhtml"]).match(/<body/g) || []).length === 1);
  check("the excerpt is capped", countWords(chapterExcerpt(epub, ch, 100)) <= 101);
  // The colon goes: the Boox's storage is FAT/exFAT, where it is illegal.
  check(
    "the filename is filesystem-safe and dated",
    chapterFileName(epub, ch, new Date("2026-08-12")) === "2026-08-12 — Kahneman — Kapitel 1 Die Basisrate.epub",
    chapterFileName(epub, ch, new Date("2026-08-12")),
  );
}

// ── 7. Refusal ───────────────────────────────────────────────────────────────
console.log("refusals");
{
  const thrown = (fn: () => unknown): string => {
    try { fn(); return ""; } catch (err) { return err instanceof EpubError ? err.message : `wrong error type: ${err}`; }
  };
  const drm = book(
    {
      "OEBPS/content.opf": opf2(`<item id="a" href="a.html" media-type="application/xhtml+xml"/>`, `<itemref idref="a"/>`, "X"),
      "OEBPS/toc.ncx": ncx([{ label: "Kapitel 1", src: "a.html" }]),
      "OEBPS/a.html": page("<p>x</p>"),
    },
    {
      "META-INF/encryption.xml": strToU8(`<encryption><EncryptedData><CipherData><CipherReference URI="OEBPS/a.html"/></CipherData></EncryptedData></encryption>`),
    },
  );
  check("DRM is refused", /DRM-encrypted/.test(thrown(() => parseEpub(drm))));

  const fontsOnly = book(
    {
      "OEBPS/content.opf": opf2(`<item id="a" href="a.html" media-type="application/xhtml+xml"/>`, `<itemref idref="a"/>`, "X"),
      "OEBPS/toc.ncx": ncx([{ label: "Kapitel 1", src: "a.html" }]),
      "OEBPS/a.html": page(`<p>${prose(500)}</p>`),
    },
    {
      "META-INF/encryption.xml": strToU8(`<encryption><EncryptedData><CipherData><CipherReference URI="OEBPS/f.otf"/></CipherData></EncryptedData></encryption>`),
    },
  );
  check("font obfuscation is NOT mistaken for DRM", parseEpub(fontsOnly).chapters.length === 1);

  check("a non-zip is refused", /not readable as a zip/.test(thrown(() => parseEpub(new Uint8Array([1, 2, 3, 4])))));
  check(
    "an archive with no package document is refused",
    /missing from the archive|no package document/.test(thrown(() => parseEpub(book({})))),
    thrown(() => parseEpub(book({}))),
  );
}

// ── 8. Any EPUB, not just well-made ones ─────────────────────────────────────
//
// The five sample books are a SAMPLE, not the specification. The owner's call
// is explicit: reliability over precision — a chapter that runs on into the
// next one is worth far more than a book that never arrives. So every rung of
// the fallback ladder is pinned here, because each one only ever runs on a book
// nobody tested against.
console.log("degrading instead of failing");
{
  const proseDoc = (n: number, title = "") => page(`${title ? `<h2>${title}</h2>` : ""}<p>${prose(n)}</p>`);

  // No navigation at all → chapters from the spine's own document splits.
  {
    const b = book({
      "OEBPS/content.opf": `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Ohne Inhaltsverzeichnis</dc:title><dc:identifier id="id">u</dc:identifier></metadata><manifest>${[1, 2, 3].map((n) => `<item id="d${n}" href="d${n}.html" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${[1, 2, 3].map((n) => `<itemref idref="d${n}"/>`).join("")}</spine></package>`,
      "OEBPS/d1.html": proseDoc(2500, "Erstes Kapitel"),
      "OEBPS/d2.html": proseDoc(2500, "Zweites Kapitel"),
      "OEBPS/d3.html": proseDoc(2500, "Drittes Kapitel"),
    });
    const e = parseEpub(b);
    check("a book with no navigation still yields chapters", readableChapters(e).length === 3, `got ${readableChapters(e).length}`);
    check("and says so, rather than pretending the author named them", e.navKind === "spine");
    check("taking each chapter's title from its own heading", e.chapters[0].title === "Erstes Kapitel", e.chapters[0].title);
  }

  // Hundreds of fragments and no nav → readable blocks, not 400 chapters.
  {
    const n = 400;
    const files: Record<string, string> = {
      "OEBPS/content.opf": `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Zersplittert</dc:title><dc:identifier id="id">u</dc:identifier></metadata><manifest>${Array.from({ length: n }, (_, i) => `<item id="f${i}" href="f${i}.html" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${Array.from({ length: n }, (_, i) => `<itemref idref="f${i}"/>`).join("")}</spine></package>`,
    };
    for (let i = 0; i < n; i++) files[`OEBPS/f${i}.html`] = page(`<p>${prose(120)}</p>`);
    const e = parseEpub(book(files));
    const ch = readableChapters(e);
    check("400 fragments become readable blocks, not 400 chapters", ch.length > 3 && ch.length < 60, `got ${ch.length}`);
    check("and no text is lost doing it", near(ch.reduce((s, c) => s + c.wordCount, 0), n * 120, 0.05));
  }

  // An OPF a strict XML parser refuses (bare & in a title).
  {
    const b = book({
      "OEBPS/content.opf": `<?xml version="1.0"?><package version="2.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Wahrscheinlichkeit & Statistik</dc:title><dc:creator>Bayes, Thomas</dc:creator></metadata><manifest><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="a" href="a.html" media-type="application/xhtml+xml"/><item id="b" href="b.html" media-type="application/xhtml+xml"/></manifest><spine toc="ncx"><itemref idref="a"/><itemref idref="b"/></spine></package>`,
      "OEBPS/toc.ncx": ncx([
        { label: "Kapitel 1", src: "a.html" },
        { label: "Kapitel 2", src: "b.html" },
      ]),
      "OEBPS/a.html": proseDoc(1500),
      "OEBPS/b.html": proseDoc(1500),
    });
    const e = parseEpub(b);
    check("an OPF that breaks strict XML is read anyway", readableChapters(e).length === 2, `got ${readableChapters(e).length}`);
    check("and its metadata survives", /Statistik/.test(e.title), e.title);
  }

  // No container.xml — the package document is found in the archive instead.
  {
    const z: Zippable = { mimetype: [strToU8("application/epub+zip"), { level: 0 }] };
    z["OEBPS/content.opf"] = strToU8(opf2(`<item id="a" href="a.html" media-type="application/xhtml+xml"/>`, `<itemref idref="a"/>`, "Ohne Container"));
    z["OEBPS/toc.ncx"] = strToU8(ncx([{ label: "Kapitel 1", src: "a.html" }]));
    z["OEBPS/a.html"] = strToU8(proseDoc(1500));
    const e = parseEpub(zipSync(z));
    check("a missing container.xml is survivable", readableChapters(e).length === 1);
  }

  // A navigation pointing at files the archive does not contain.
  {
    const b = book({
      "OEBPS/content.opf": opf2(
        `<item id="a" href="a.html" media-type="application/xhtml+xml"/><item id="b" href="b.html" media-type="application/xhtml+xml"/>`,
        `<itemref idref="a"/><itemref idref="b"/>`,
        "Kaputtes Verzeichnis",
      ),
      "OEBPS/toc.ncx": ncx([
        { label: "Kapitel 1", src: "../woanders/nope.html" },
        { label: "Kapitel 2", src: "fehlt-auch.html" },
      ]),
      "OEBPS/a.html": proseDoc(1500, "Echtes Kapitel"),
      "OEBPS/b.html": proseDoc(1500, "Noch eines"),
    });
    const e = parseEpub(b);
    check("a nav pointing nowhere falls back to the spine", readableChapters(e).length === 2, `got ${readableChapters(e).length}`);
    check("and the fallback keeps every word", near(readableChapters(e).reduce((s, c) => s + c.wordCount, 0), 3000, 0.05));
  }

  // A spine whose idrefs match nothing in the manifest.
  {
    const b = book({
      "OEBPS/content.opf": opf2(
        `<item id="a" href="a.html" media-type="application/xhtml+xml"/>`,
        `<itemref idref="does-not-exist"/>`,
        "Kaputter Spine",
      ),
      "OEBPS/toc.ncx": ncx([{ label: "Kapitel 1", src: "a.html" }]),
      "OEBPS/a.html": proseDoc(1500),
    });
    const e = parseEpub(b);
    check("a spine that resolves to nothing falls back to the manifest", readableChapters(e).length === 1, `got ${readableChapters(e).length}`);
  }

  // Windows-1252 — a mis-decode here is worse than a crash: it ships.
  {
    const latin1 = (s: string) => Uint8Array.from([...s].map((c) => c.charCodeAt(0) & 0xff));
    const doc =
      `<?xml version="1.0" encoding="windows-1252"?>\n<html xmlns="http://www.w3.org/1999/xhtml"><head><title>x</title></head><body><h2>Gr\xf6\xdfenordnung</h2><p>` +
      "Die Standardabweichung mi\xdft die Streuung einer Verteilung um ihren Mittelwert. ".repeat(150) +
      `</p></body></html>`;
    const z: Zippable = {
      mimetype: [strToU8("application/epub+zip"), { level: 0 }],
      "META-INF/container.xml": strToU8(CONTAINER),
      "OEBPS/content.opf": strToU8(opf2(`<item id="a" href="a.html" media-type="application/xhtml+xml"/>`, `<itemref idref="a"/>`, "Kodierung")),
      "OEBPS/toc.ncx": strToU8(ncx([{ label: "Kapitel 1", src: "a.html" }])),
      "OEBPS/a.html": latin1(doc),
    };
    const e = parseEpub(zipSync(z));
    const t = chapterText(e, e.chapters[0]);
    check("a Windows-1252 document decodes to real umlauts", t.includes("Größenordnung") && t.includes("mißt"), JSON.stringify(t.slice(0, 40)));
    check("and not to replacement characters", !t.includes("�") && !t.includes("Ã"));
  }

  // A UTF-8 byte-order mark must not become a stray character.
  {
    const withBom = (s: string) => {
      const body = strToU8(s);
      const out = new Uint8Array(body.length + 3);
      out.set([0xef, 0xbb, 0xbf]);
      out.set(body, 3);
      return out;
    };
    const z: Zippable = {
      mimetype: [strToU8("application/epub+zip"), { level: 0 }],
      "META-INF/container.xml": strToU8(CONTAINER),
      "OEBPS/content.opf": withBom(opf2(`<item id="a" href="a.html" media-type="application/xhtml+xml"/>`, `<itemref idref="a"/>`, "Mit BOM")),
      "OEBPS/toc.ncx": strToU8(ncx([{ label: "Kapitel 1", src: "a.html" }])),
      "OEBPS/a.html": withBom(proseDoc(1500)),
    };
    const e = parseEpub(zipSync(z));
    check("a byte-order mark does not break the package document", e.title === "Mit BOM", e.title);
    check("nor leak into the chapter text", !chapterText(e, e.chapters[0]).startsWith("﻿"));
  }

  // Pathological markup must not hang or throw the scanner.
  {
    const nasty = [
      "<p".repeat(300),
      "</div>".repeat(300),
      "<p>" + "<span>".repeat(500),
      '<p title="<<<>>>">x</p>',
      "<!-- unterminated comment <p>text",
      "<p>text</p" + "\0".replace("\0", ""),
    ];
    let ok = true;
    for (const s of nasty) {
      try {
        balanceHtml(s);
        xhtmlToText(s);
      } catch {
        ok = false;
      }
    }
    check("balanceHtml and xhtmlToText survive pathological markup", ok);
  }
}

console.log(failures ? `\n${failures} test(s) failed.` : "\nAll EPUB tests passed.");
process.exit(failures ? 1 : 0);
