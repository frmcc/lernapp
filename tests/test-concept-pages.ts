// @suite conceptpages
/**
 * Konzept-Lernen team engine — page intake (book §5.2.1, D46).
 * Offline: every PDF is drawn with pdf-lib, every Word file zipped with fflate (never a binary
 * fixture), statistics content only (root rule 12). Pins:
 *   1. slides: a title recurring in the header band stays the first line; furniture goes, the
 *      page number becomes `label`; bullets → "- ", wrapped bullets and hyphens healed; two
 *      boxes side by side read one after the other; a 3-column table → rows; /Rotate 90 pages;
 *      [bug sweep #8] cells opening „z. B.“ stay table cells, never list items (`ITEM`);
 *   2. flags: a PNG under a title → picture body, never figure-heavy (P9b); logo → no; a drawn
 *      chart's labels → figureHeavy; blank page → neither; image-only → textless;
 *   3. 2-up and 2×2 handouts frame by frame; a document via the handbook reader;
 *   4. Word: real breaks, heading styles (German ids), lists, tables, field codes and deletions
 *      skipped, text boxes once, pseudo-pages ≤ 2,500 chars, oversize pages cut;
 *   5. refusals (non-PDF/DOCX 415, scan, empty, unreadable), `buildPagesPdf`, duplicates.
 * P9b's deck and section headers, body words, content pages, and the template background under
 * picture bodies: tests/test-concept-pages-headers.ts.
 */
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from "pdf-lib";
import { strToU8, zipSync, zlibSync } from "fflate";
import { buildPagesPdf, contentPagesOf, duplicateOf, extractSourcePages, sourceFingerprint } from "../src/lib/concepts/concept-pages";
import { ITEM } from "../src/lib/concepts/concept-slide-lists";
import { EXTRACTOR_VERSION, SourceRefusal, sourceRefusalText, type SourceExtract } from "../src/lib/concepts/concept-page-model";
import { docxPages } from "../src/lib/concepts/concept-docx-pages";
import { openDoc, pageRuns } from "../src/lib/reading/pdf-book";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const show = (x: unknown) => JSON.stringify(x);

// ── Builders

/** An RGB PNG of w × h pixels (CRC-32 and zlib by hand, so no image fixture is needed). */
function png(w: number, h: number): Uint8Array {
  const crc = (buf: Uint8Array) => ~buf.reduce((c, b) => { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); return c; }, ~0) >>> 0;
  const chunk = (type: string, data: Uint8Array) => {
    const out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer);
    out.set(strToU8(type), 4); out.set(data, 8);
    dv.setUint32(0, data.length); dv.setUint32(8 + data.length, crc(out.subarray(4, 8 + data.length)));
    return out;
  };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
  dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 2;
  const raw = new Uint8Array(h * (1 + w * 3)).map((_, i) => (i * 37) & 0xff);
  for (let y = 0; y < h; y++) raw[y * (1 + w * 3)] = 0;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlibSync(raw)), chunk("IEND", new Uint8Array())];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((o, p) => (out.set(p, o), o + p.length), 0);
  return out;
}

/** The statistics deck: header band course line, footer, „n / 9“, a logo on every page. */
async function deck(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), logo = await doc.embedPng(png(6, 4)), picture = await doc.embedPng(png(16, 10));
  const N = 9;
  for (let n = 1; n <= N; n++) {
    const p = doc.addPage([960, 540]);
    const t = (s: string, x: number, y: number, size: number) => p.drawText(s, { x, y, size, font });
    t("Statistik I", 760, 522, 10);
    t("Statistik I · WS 2026/27 · Prof. Beispiel", 40, 20, 10);
    t(`${n} / ${N}`, 890, 20, 10);
    p.drawImage(logo, { x: 900, y: 498, width: 30, height: 20 });
    if (n >= 2 && n <= 7) t("Streuungsmaße", 60, 512, 28);
    if (n === 1) {
      t("Deskriptive Statistik", 200, 300, 40);
      t("Vorlesung 3: Streuungsmaße", 240, 250, 22);
    } else if (n === 2) {
      t("• Die Varianz ist die mittlere quadrierte Ab-", 60, 430, 20);
      t("weichung vom Mittelwert", 82, 405, 20);
      t("• Die Standardabweichung ist die Wurzel", 60, 370, 20);
      t("aus der Varianz", 82, 345, 20);
      t("•", 60, 310, 20);
      t("Spannweite = Maximum minus Minimum", 100, 310, 20);
    } else if (n === 3) {
      t("Beide Maße beschreiben, wie weit die Werte um den Mittelwert streuen", 60, 455, 20);
      ["• Quadrierte Abweichungen", "• Einheit zum Quadrat", "• Empfindlich für Ausreißer"].forEach((s, k) => t(s, 60, 420 - 30 * k, 20));
      ["• Wurzel der Varianz", "• Gleiche Einheit wie die Daten", "• Anschaulicher zu deuten"].forEach((s, k) => t(s, 500, 420 - 30 * k, 20));
    } else if (n === 4) {
      ["Die Varianz fasst die Streuung der", "Messwerte um ihren Mittelwert in", "einer einzigen Kennzahl zusammen."].forEach((s, k) => t(s, 60, 420 - 28 * k, 18));
      ["Die Standardabweichung ist leichter", "zu deuten, weil sie dieselbe Einheit", "wie die Messwerte selbst besitzt."].forEach((s, k) => t(s, 500, 420 - 28 * k, 18));
      p.drawImage(picture, { x: 880, y: 300, width: 24, height: 24 });
    } else if (n === 5) {
      const right = (s: string, y: number) => t(s, 760 - font.widthOfTextAtSize(s, 18), y, 18);
      const rows: [string, string, string][] = [["Kennwert", "Formelzeichen", "Wert"], ["Mittelwert", "M", "4,2"], ["Varianz", "s²", "1,69"], ["Interquartilsabstand", "Q3 minus", "12,5"]];
      rows.forEach(([a, b, c], k) => { const y = 420 - 36 * k; t(a, 100, y, 18); t(b, 420, y, 18); right(c, y); });
      t("Q1", 420, 420 - 36 * 3 - 21, 18);
    } else if (n === 6) {
      p.drawImage(picture, { x: 280, y: 130, width: 400, height: 250 });
      t("Abbildung 1: Histogramm der Reaktionszeiten", 280, 100, 16);
    } else if (n === 7) {
      p.drawLine({ start: { x: 150, y: 120 }, end: { x: 750, y: 120 }, thickness: 1 });
      p.drawLine({ start: { x: 150, y: 120 }, end: { x: 150, y: 440 }, thickness: 1 });
      [120, 260, 200, 90, 40].forEach((h, k) => p.drawRectangle({ x: 200 + 110 * k, y: 120, width: 60, height: h, color: rgb(0.3, 0.4, 0.8) }));
      ["0", "10", "20", "30"].forEach((s, k) => t(s, 115, 116 + 80 * k, 14));
      ["A", "B", "C", "D", "E"].forEach((s, k) => t(s, 225 + 110 * k, 95, 14));
      t("Anzahl", 60, 450, 14);
    } else if (n === 9) {
      p.drawImage(picture, { x: 100, y: 80, width: 760, height: 400 });
    }
  }
  return doc.save();
}

/** Slides saved as portrait pages turned by /Rotate 90: text drawn sideways, upright when shown. */
async function rotated(): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  for (let n = 1; n <= 3; n++) {
    const p = doc.addPage([540, 960]);
    p.setRotation(degrees(90));
    const put = (s: string, X: number, Y: number, size: number) => p.drawText(s, { x: 540 - Y, y: X, size, font, rotate: degrees(90) });
    put("Streuungsmaße", 60, 470, 28); put("• Die Varianz misst die Streuung", 60, 400, 20); put("Statistik I", 40, 20, 10); put(`${n} / 3`, 890, 20, 10);
  }
  return doc.save();
}

/** [bug sweep #8] Table cells opening with a spaced abbreviation („z. B. …“, DIN 5008): p1 a tight
 *  2-column table whose every example cell starts „z. B.“, p2 a 3-column table with one such row. */
async function abbrevTables(): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  const pages: [string, string[][]][] = [
    ["Skalenniveaus", [["Skala", "Beispiel"], ["Nominal", "z. B. Geschlecht"], ["Ordinal", "z. B. Schulnoten"], ["Intervall", "z. B. Temperatur in Grad"], ["Verhältnis", "z. B. Körpergewicht"]]],
    ["Lagemaße", [["Kennwert", "Skala", "Hinweis"], ["Modus", "Nominal", "häufigster Wert"], ["Median", "Ordinal", "z. B. bei Schulnoten"], ["Mittelwert", "Intervall", "anfällig für Ausreißer"]]],
  ];
  for (const [title, rows] of pages) {
    const p = doc.addPage([960, 540]);
    p.drawText(title, { x: 60, y: 480, size: 28, font });
    rows.forEach((row, k) => row.forEach((c, j) => p.drawText(c, { x: 100 + 280 * j, y: 400 - 26 * k, size: 18, font })));
  }
  return doc.save();
}

/** [bug sweep #89] A suspension hyphen at a line end („Unter-“ / „und Obergrenze …“) beside a word split by
 *  hyphenation („Ab-“ / „weichung …“): p1 a text box, p2 a table cell. */
async function suspension(): Promise<Uint8Array> {
  const doc = await PDFDocument.create(), font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([960, 540]), p2 = doc.addPage([960, 540]);
  const t = (p: PDFPage, s: string, x: number, y: number, size: number) => p.drawText(s, { x, y, size, font });
  t(p1, "Konfidenzintervalle", 60, 480, 28);
  ["Die Unter-", "und Obergrenze des Konfidenzintervalls", "liegen symmetrisch um die mittlere Ab-", "weichung der Stichprobe"].forEach((s, k) => t(p1, s, 60, 360 - 25 * k, 20));
  t(p2, "Hypothesentests", 60, 480, 28);
  [["Test", "Richtung", "Prüfgröße"], ["z-Test", "links-", "z"], ["t-Test", "zweiseitig", "t"], ["F-Test", "rechtsseitig", "F"]]
    .forEach((row, k) => row.forEach((c, j) => t(p2, c, 100 + 280 * j, 420 - 36 * k, 18)));
  t(p2, "oder rechtsseitig", 380, 420 - 36 - 21, 18);
  return doc.save();
}

/** Portrait handouts: two slides a page (2-up), the last page 2×2. */
async function handout(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const t = (p: PDFPage, s: string, x: number, y: number, size: number) => p.drawText(s, { x, y, size, font });
  const frame = (p: PDFPage, x: number, y: number, title: string, bullets: string[]) => {
    t(p, title, x, y, 16);
    bullets.forEach((b, k) => t(p, `• ${b}`, x + 10, y - 30 - 16 * k, 10));
  };
  for (let n = 1; n <= 3; n++) {
    const p = doc.addPage([595, 842]);
    t(p, "Handout Statistik I", 40, 20, 8);
    t(p, String(n), 550, 20, 8);
    if (n < 3) {
      frame(p, 60, 780, `Folie ${2 * n - 1}: Lagemaße`, ["Mittelwert als Schwerpunkt", "Median halbiert die Reihe"]);
      frame(p, 60, 390, `Folie ${2 * n}: Streuungsmaße`, ["Varianz in Quadrateinheiten", "Standardabweichung in Originaleinheit"]);
    } else {
      frame(p, 40, 780, "Oben links: Modus", ["häufigster Wert", "auch nominal"]);
      frame(p, 320, 780, "Oben rechts: Median", ["mittlerer Wert", "robust gegen Ausreißer"]);
      frame(p, 40, 390, "Unten links: Quartile", ["teilen in Viertel", "Q2 ist der Median"]);
      frame(p, 320, 390, "Unten rechts: Boxplot", ["zeigt Quartile", "markiert Ausreißer"]);
    }
  }
  return doc.save();
}

const SENT = "Der Mittelwert einer Stichprobe schätzt den Erwartungswert der Population erwartungstreu. ";

/** A lecture script: running head, printed folios 12–15 (file pages 1–4), the last page overlong. */
async function script(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let n = 1; n <= 4; n++) {
    const p = doc.addPage([595, 842]);
    p.drawText("Skript Statistik I — Kapitel 2", { x: 60, y: 815, size: 9, font });
    p.drawText(String(11 + n), { x: 290, y: 30, size: 9, font });
    p.drawText(n === 1 ? "2.1 Lagemaße" : `2.${n} Abschnitt ${n}`, { x: 60, y: 770, size: 14, font });
    const lines = n === 4 ? 115 : 20, size = n === 4 ? 4 : 10;
    for (let k = 0; k < lines; k++) p.drawText(`${k + 1}. ${SENT}`.slice(0, n === 4 ? 95 : 80), { x: 60, y: 740 - k * (size + 2), size, font });
  }
  return doc.save();
}

/** Pages of one full-page PNG each, then `textPages` ordinary text pages. */
async function scans(scanned: number, textPages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), img = await doc.embedPng(png(12, 16));
  for (let k = 0; k < scanned; k++) doc.addPage([595, 842]).drawImage(img, { x: 0, y: 0, width: 595, height: 842 });
  for (let k = 0; k < textPages; k++) doc.addPage([595, 842]).drawText(`Der Median teilt die geordnete Reihe in zwei Hälften (${k + 1}).`, { x: 60, y: 700, size: 12, font });
  return doc.save();
}

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
const run = (s: string) => `<w:r><w:t xml:space="preserve">${s}</w:t></w:r>`;
const para = (inner: string, style?: string, extraPr = "") => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${extraPr}</w:pPr>${inner}</w:p>`;
function docx(body: string, styles?: string): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    "word/document.xml": strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body}<w:sectPr/></w:body></w:document>`),
  };
  if (styles) files["word/styles.xml"] = strToU8(`<?xml version="1.0"?><w:styles ${W}>${styles}</w:styles>`);
  return zipSync(files);
}

async function refusal(file: { name: string; mimeType: string; bytes: Uint8Array }): Promise<SourceRefusal | null> {
  try { await extractSourcePages(file); return null; } catch (err) { return err instanceof SourceRefusal ? err : null; }
}
const pdf = (name: string, bytes: Uint8Array) => ({ name, mimeType: "application/pdf", bytes });
const lines = (x: SourceExtract, page: number) => x.pages[page - 1].text.split("\n");

async function main() {
  check("EXTRACTOR_VERSION is slides-7", EXTRACTOR_VERSION === "slides-7");

  // 1 + 2. The statistics deck
  console.log("slides: furniture, titles, bullets, boxes, tables, figures");
  const deckBytes = await deck();
  const d = await extractSourcePages(pdf("vl3.pdf", deckBytes));
  check("slide layout, 9 pages, pdf", d.layout === "slide" && d.pageCount === 9 && d.format === "pdf" && d.pages.every((p, i) => p.page === i + 1));
  check("page numbers „n / 9“ become the label", show(d.pages.map((p) => p.label)) === show(["1", "2", "3", "4", "5", "6", "7", "8", "9"]));
  check("header course line and footer are furniture", d.pages.every((p) => !p.text.includes("Statistik I") && !p.text.includes("WS 2026") && !/\b\d \/ 9\b/.test(p.text)));
  check("a title recurring in the header band stays title and first line, no header (none stands over a title)",
    [2, 3, 4, 5, 6, 7].every((n) => d.pages[n - 1].title === "Streuungsmaße" && lines(d, n)[0] === "Streuungsmaße") && d.pages.every((p) => !p.header),
    show(d.pages.map((p) => p.title)));
  check("title slide: title outside the top 30 % → no page title, the text keeps it",
    d.pages[0].title === "" && show(lines(d, 1)) === show(["Deskriptive Statistik", "Vorlesung 3: Streuungsmaße"]), show(lines(d, 1)));
  check("bullets → „- “, hyphen healed before lowercase, wrapped bullet joined, lone glyph merged", show(lines(d, 2)) === show([
    "Streuungsmaße", "- Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert",
    "- Die Standardabweichung ist die Wurzel aus der Varianz", "- Spannweite = Maximum minus Minimum",
  ]), show(lines(d, 2)));
  check("a line spanning two bullet boxes, the left box, then the right — never across", show(lines(d, 3)) === show([
    "Streuungsmaße", "Beide Maße beschreiben, wie weit die Werte um den Mittelwert streuen", "- Quadrierte Abweichungen", "- Einheit zum Quadrat", "- Empfindlich für Ausreißer",
    "- Wurzel der Varianz", "- Gleiche Einheit wie die Daten", "- Anschaulicher zu deuten",
  ]), show(lines(d, 3)));
  check("two prose boxes on shared baselines: no table, box by box",
    !d.pages[3].hasTable && lines(d, 4)[1] === "Die Varianz fasst die Streuung der" && lines(d, 4)[4] === "Die Standardabweichung ist leichter", show(lines(d, 4)));
  const table = ["Kennwert | Formelzeichen | Wert", "Mittelwert | M | 4,2", "Varianz | s² | 1,69", "Interquartilsabstand | Q3 minus Q1 | 12,5"];
  check("3-column table: right-aligned numbers, an empty-first-column row continues its row",
    d.pages[4].hasTable && d.pages[4].tableText === table.join("\n"), d.pages[4].tableText);
  check("the rows sit in the page text too, after the title", show(lines(d, 5)) === show(["Streuungsmaße", ...table]), show(lines(d, 5)));
  const pic = (i: number) => d.pages[i].figureHeavy || d.pages[i].pictureBody;
  check("PNG figure (operator list, ≥ 1.5 %) under a title and a caption → picture body, not figureHeavy (P9b), not textless",
    d.pages[5].pictureBody && !d.pages[5].figureHeavy && !d.pages[5].textless && d.pages[5].words >= 5, show(d.pages[5]));
  check("the logo on every page makes no page a figure", !pic(1) && !pic(2) && !pic(4));
  check("a small icon (< 1.5 % of the page) on one page is no figure", !pic(3) && d.pages[3].words < 60);
  check("a drawn chart's axis labels (short fragments) → figureHeavy", d.pages[6].figureHeavy && !d.pages[6].textless, show(d.pages[6]));
  check("blank page (furniture only): 0 words, only body-sparse", d.pages[7].words === 0 && !d.pages[7].textless && !pic(7) && d.pages[7].bodySparse && d.pages[7].text === "");
  check("image-only page → textless, a picture body", d.pages[8].textless && d.pages[8].pictureBody && !d.pages[8].figureHeavy);
  check("stats: the drawn chart is the figure page", show(d.stats) === show({ textPages: 7, tablePages: 1, figurePages: 1, textlessPages: 1, words: d.pages.reduce((n, p) => n + p.words, 0) }), show(d.stats));
  check("content pages: never the blank page", contentPagesOf(d.pages) === 8, show(contentPagesOf(d.pages)));
  check("warnings name the textless page", d.warnings.some((w) => w.includes("ohne Textebene: S. 9")), show(d.warnings));
  const r = await extractSourcePages(pdf("gedreht.pdf", await rotated()));
  check("a page turned by /Rotate 90 is read as shown", r.layout === "slide" && r.pages[0].label === "1" && r.pages[0].text === "Streuungsmaße\n- Die Varianz misst die Streuung", show(r.pages[0]));
  // [bug sweep #8] „z. B.“ / „d. h.“ / „n. s.“ open no list item, so their cells stay table cells.
  check("ITEM: „a) “, „a. “, „1. “, „- “ items; „z. B.“, „d. h.“, „n. s.“ none",
    ["a) Mittelwert", "b. Median", "1. Modus", "- Varianz"].every((x) => ITEM.test(x)) && !["z. B. Geschlecht", "d. h. die Streuung", "n. s."].some((x) => ITEM.test(x)));
  const ab = await extractSourcePages(pdf("skalen.pdf", await abbrevTables()));
  const skalen = ["Skala | Beispiel", "Nominal | z. B. Geschlecht", "Ordinal | z. B. Schulnoten", "Intervall | z. B. Temperatur in Grad", "Verhältnis | z. B. Körpergewicht"];
  check("a 2-column table whose cells open „z. B.“ is a table, row by row, and no figure page",
    ab.pages[0].hasTable && ab.pages[0].tableText === skalen.join("\n") && !ab.pages[0].figureHeavy, show(ab.pages[0]));
  const lage = ["Kennwert | Skala | Hinweis", "Modus | Nominal | häufigster Wert", "Median | Ordinal | z. B. bei Schulnoten", "Mittelwert | Intervall | anfällig für Ausreißer"];
  check("a 3-column table with one „z. B.“ row keeps that row and the rows below it",
    ab.pages[1].hasTable && ab.pages[1].tableText === lage.join("\n"), show(ab.pages[1]));
  // [bug sweep #89] a line-end hyphen before „und“, „oder“, „bis“ … is a suspension hyphen: kept, with a space
  const su = await extractSourcePages(pdf("konfidenz.pdf", await suspension()));
  check("a box: „Unter-“ / „und Obergrenze …“ → „Unter- und Obergrenze …“ (it read „Unterund“), „Ab-“ / „weichung“ still heals",
    su.layout === "slide" && show(lines(su, 1)) === show(["Konfidenzintervalle", "Die Unter- und Obergrenze des Konfidenzintervalls", "liegen symmetrisch um die mittlere Abweichung der Stichprobe"]), show(lines(su, 1)));
  check("a table cell wrapped after „links-“ keeps „links- oder rechtsseitig“", su.pages[1].hasTable && (su.pages[1].tableText ?? "").includes("z-Test | links- oder rechtsseitig | z"), show(su.pages[1]));

  // 3. Handouts and documents
  console.log("handouts and documents");
  const h = await extractSourcePages(pdf("handout.pdf", await handout()));
  check("portrait with two titles far apart → handout", h.layout === "handout" && h.pageCount === 3);
  check("2-up: frame by frame, the page titled by its first slide", h.pages[0].title === "Folie 1: Lagemaße" && show(lines(h, 1)) === show([
    "Folie 1: Lagemaße", "- Mittelwert als Schwerpunkt", "- Median halbiert die Reihe",
    "Folie 2: Streuungsmaße", "- Varianz in Quadrateinheiten", "- Standardabweichung in Originaleinheit",
  ]), show(lines(h, 1)));
  check("2×2: each frame whole, left before right, top before bottom", show(lines(h, 3)) === show([
    "Oben links: Modus", "- häufigster Wert", "- auch nominal", "Oben rechts: Median", "- mittlerer Wert", "- robust gegen Ausreißer",
    "Unten links: Quartile", "- teilen in Viertel", "- Q2 ist der Median", "Unten rechts: Boxplot", "- zeigt Quartile", "- markiert Ausreißer",
  ]), show(lines(h, 3)));
  check("handout furniture gone, label kept", h.pages.every((p, i) => !p.text.includes("Handout") && p.label === String(i + 1)));

  const s = await extractSourcePages(pdf("skript.pdf", await script()));
  check("one heading a page → document", s.layout === "document" && s.pageCount === 4);
  check("running head removed by the handbook reader", s.pages.every((p) => !p.text.includes("Skript Statistik")));
  check("the printed folio is the label, the file index the page", show(s.pages.map((p) => [p.page, p.label])) === show([[1, "12"], [2, "13"], [3, "14"], [4, "15"]]));
  check("title from the page's heading", s.pages[0].title === "2.1 Lagemaße" && s.pages[0].text.startsWith("2.1 Lagemaße"), s.pages[0].text.slice(0, 60));
  check("a document page over 8,000 chars is cut with a warning",
    s.pages[3].text.length <= 8000 && s.pages[3].text.length > 7000 && s.warnings.some((w) => w.includes("S. 4") && w.includes("gekürzt")), `${s.pages[3].text.length} ${show(s.warnings)}`);

  // 4. Word
  console.log("docx");
  const styles = '<w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/></w:style><w:style w:type="paragraph" w:styleId="Standard"><w:name w:val="Normal"/></w:style>';
  const body = [
    para(run("Lagemaße"), "berschrift1"),
    para(`${run("Der Mittelwert ist die Summe")}<w:r><w:tab/></w:r>${run("geteilt durch n.")}`),
    para(run("Median: mittlerer Wert der geordneten Reihe"), undefined, '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>'),
    para(`${run("Siehe Seite ")}<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText> PAGEREF _Toc1 \\h </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>${run("3")}<w:r><w:fldChar w:fldCharType="end"/></w:r><w:del><w:r><w:delText>gelöscht</w:delText></w:r></w:del>`),
    para(`${run("Ende Seite eins.")}<w:r><w:br w:type="page"/></w:r>`),
    para(run("Streuungsmaße"), "Heading2"),
    `<w:tbl><w:tblPr/><w:tr><w:tc><w:tcPr/>${para(run("Kennwert"))}</w:tc><w:tc>${para(run("Symbol"))}</w:tc><w:tc>${para(run("Wert"))}</w:tc></w:tr>` +
      `<w:tr><w:tc>${para(run("Varianz"))}</w:tc><w:tc>${para(`<w:r><w:sym w:font="Symbol" w:char="F073"/></w:r>${run("²")}`)}</w:tc><w:tc>${para(run("1,69"))}</w:tc></w:tr></w:tbl>`,
    para(`<w:r><w:lastRenderedPageBreak/><w:t>Die Spannweite ist Maximum minus Minimum.</w:t></w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><w:txbxContent>${para(run("Merke: robust gegen Ausreißer"))}</w:txbxContent></w:drawing></mc:Choice><mc:Fallback><w:pict>${para(run("Merke: robust gegen Ausreißer"))}</w:pict></mc:Fallback></mc:AlternateContent>`),
  ].join("");
  const w = await extractSourcePages({ name: "skript.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", bytes: docx(body, styles) });
  check("docx: real breaks → 3 pages, no labels", w.format === "docx" && w.layout === "document" && w.pageCount === 3 && w.pages.every((p) => p.label === null));
  check("page 1: German heading id (styles.xml), tab, list bullet; field code, deletion skipped", w.pages[0].title === "Lagemaße" && show(lines(w, 1)) === show([
    "Lagemaße", "Der Mittelwert ist die Summe geteilt durch n.", "- Median: mittlerer Wert der geordneten Reihe", "Siehe Seite 3", "Ende Seite eins.",
  ]), show(lines(w, 1)));
  check("page 2: Heading2 id titles it; table rows with the Symbol-font σ", w.pages[1].title === "Streuungsmaße" && w.pages[1].hasTable &&
    w.pages[1].tableText === "Kennwert | Symbol | Wert\nVarianz | σ² | 1,69", w.pages[1].tableText);
  check("page 3: lastRenderedPageBreak opens it, section title carried, text box once",
    w.pages[2].title === "Streuungsmaße" && show(lines(w, 3)) === show(["Die Spannweite ist Maximum minus Minimum.", "Merke: robust gegen Ausreißer"]), show(lines(w, 3)));
  check("docx drawings are counted, never read, and warned", docxPages(docx(body, styles)).drawings === 1 && w.warnings.some((x) => x.includes("Abbildung")));
  check("docx pages: no figure page, header or picture body", w.pages.every((p) => !p.figureHeavy && !p.textless && !p.header && !p.pictureBody));

  const long = SENT.repeat(7).trim(); // ~640 chars a paragraph
  const flow = [para(run("Kapitel 2"), "Heading1"), ...Array.from({ length: 9 }, (_, k) => para(run(`${k + 1}. ${long}`))), para(run(SENT.repeat(70).trim()))].join("");
  const pseudo = docxPages(docx(flow));
  const texts = pseudo.pages.map((p) => p.text);
  check("no break → pseudo-pages ≤ 2,500 chars", !pseudo.realBreaks && pseudo.pages.length >= 5 && texts.every((t) => t.length <= 2500), show(texts.map((t) => t.length)));
  check("pseudo-pages cut at paragraph ends", texts.slice(0, 3).every((t) => t.split("\n").every((l) => l === "Kapitel 2" || l.endsWith("erwartungstreu."))));
  check("a paragraph over 2,500 chars cut at sentence ends", texts.slice(-2).every((t) => t.endsWith("erwartungstreu.") && t.startsWith("Der Mittelwert")));
  check("the heading titles every pseudo-page", pseudo.pages.every((p) => p.title === "Kapitel 2"));
  const oversize = docxPages(docx(para(`${run("Vorwort.")}<w:r><w:br w:type="page"/></w:r>`) + para(run(SENT.repeat(110).trim()))));
  check("a real page over 8,000 chars → pseudo-pages, not truncated", oversize.realBreaks && oversize.pages.length >= 5 &&
    oversize.pages.slice(1).reduce((n, p) => n + p.text.length, 0) >= SENT.repeat(110).trim().length - 10 && oversize.warnings.some((x) => x.includes("Word-Seite 2")), show(oversize.pages.map((p) => p.text.length)));

  // 5. Refusals
  console.log("refusals");
  const csv = await refusal({ name: "daten.csv", mimeType: "text/csv", bytes: strToU8("Mittelwert;Median\n4,2;4,0\n") });
  check("csv → 415 with the D46 text", csv?.code === "format" && csv.status === 415 && csv.message === "Für Konzept-Lernen bitte als PDF hochladen (Word geht auch).");
  check("png, xlsx-like zip → format", (await refusal({ name: "folie.png", mimeType: "image/png", bytes: png(4, 4) }))?.code === "format" &&
    (await refusal({ name: "tabelle.xlsx", mimeType: "application/zip", bytes: zipSync({ "xl/workbook.xml": strToU8("<workbook/>") }) }))?.code === "format");
  check("a broken PDF or DOCX → unreadable (422)", (await refusal(pdf("kaputt.pdf", strToU8("%PDF-1.7\n kaputt"))))?.status === 422 &&
    (await refusal({ name: "kaputt.docx", mimeType: "application/octet-stream", bytes: new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9, 9, 9, 9]) }))?.code === "unreadable");
  const scan = await refusal(pdf("scan.pdf", await scans(3, 0)));
  check("a scan → refused with the book's text", scan?.code === "scan" && scan.message === "Diese PDF hat keine Textebene (Scan) — bitte eine PDF mit Text hochladen");
  check("≥ 50 % textless pages → scan", (await refusal(pdf("halb.pdf", await scans(2, 2))))?.code === "scan");
  const mostly = await extractSourcePages(pdf("fast.pdf", await scans(1, 3)));
  check("one scanned page of four: accepted, flagged textless", mostly.pages[0].textless && mostly.stats.textlessPages === 1 && mostly.stats.textPages === 3);
  const blank = await PDFDocument.create();
  blank.addPage([595, 842]);
  check("no text at all → empty; an empty Word file too", (await refusal(pdf("leer.pdf", await blank.save())))?.code === "empty" &&
    (await refusal({ name: "leer.docx", mimeType: "", bytes: docx(para("")) }))?.code === "empty");
  check("English copy", sourceRefusalText("format", "english") === "For Konzept-Lernen please upload a PDF (Word works too).");

  // buildPagesPdf
  console.log("buildPagesPdf");
  const cut = await buildPagesPdf(deckBytes, [5, 2, 5, 99, 0]);
  const cdoc = await openDoc(cut);
  const firstRuns = (await pageRuns(cdoc, 0)).runs.map((r) => r.str).join(" "), second = await pageRuns(cdoc, 1);
  check("the given pages in order, duplicates and strays dropped, verbatim",
    cdoc.numPages === 2 && firstRuns.includes("Kennwert") && second.runs.some((r) => r.str.includes("Spannweite")) && second.width === 960, `${cdoc.numPages} ${firstRuns.slice(0, 60)}`);
  let threw = false;
  try { await buildPagesPdf(deckBytes, [0, 42]); } catch { threw = true; }
  check("no valid page → throws", threw);

  // Duplicates
  console.log("duplicates");
  const fpDeck = sourceFingerprint("vl3.pdf", deckBytes, d);
  check("equal bytes → duplicate by sha256", duplicateOf(sourceFingerprint("vl3 (1).pdf", deckBytes, d), [fpDeck])?.by === "sha256" && /^[0-9a-f]{64}$/.test(fpDeck.sha256));
  const resaved = await (await PDFDocument.load(deckBytes)).save({ useObjectStreams: false });
  const fpResaved = sourceFingerprint("vl3-neu.pdf", resaved, await extractSourcePages(pdf("vl3-neu.pdf", resaved)));
  const dupText = duplicateOf(fpResaved, [fpDeck]);
  check("same slides, other bytes → duplicate by text", fpResaved.sha256 !== fpDeck.sha256 && dupText?.by === "text" && dupText.overlap >= 0.95, show(dupText));
  const partBytes = await buildPagesPdf(deckBytes, [2, 3]);
  const fpPart = sourceFingerprint("teil.pdf", partBytes, await extractSourcePages(pdf("teil.pdf", partBytes)));
  check("containment of the NEW file: part of an earlier deck is a duplicate, the deck after its part is not",
    duplicateOf(fpPart, [fpDeck])?.name === "vl3.pdf" && duplicateOf(fpDeck, [fpPart]) === null, `${show(duplicateOf(fpPart, [fpDeck]))} ${show(duplicateOf(fpDeck, [fpPart]))}`);
  check("a different lecture is no duplicate", duplicateOf(sourceFingerprint("skript.pdf", new Uint8Array([1]), s), [fpDeck, fpPart]) === null);

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptpages: all checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
