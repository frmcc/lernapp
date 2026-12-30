// @suite conceptpages
/**
 * Konzept-Lernen team engine — the page intake's deck and section headers (P9b, the second Abo
 * preview's finding 3a; book §5.2.1), statistics content only (root rule 12), every PDF drawn with
 * pdf-lib. Second file of `npm run test:conceptpages`. Pins: a header recurring above the slides'
 * own titles is told from the title — over a larger title, wrapped over two lines, with a title
 * glued into its second line, a section „Inferenz – …“ on three slides —, never on a title slide
 * below the title zone; under a header over a picture or a list of like lines no title of the page's
 * own — [P9d] the header's last segment („Grundlagen“, a section's „Inferenz“) is its title, [P9e]
 * after a first body line ending „:“ („Streuungsmaße:“), which is the title then; body
 * words without the header and source lines; a picture body; content pages without a repeat; a
 * template background never makes a picture body (the pictures in one placeholder box do); [P9d]
 * short list lines under labels never make a page figure-heavy, a diagram's scattered labels do.
 */
import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { strToU8, zlibSync } from "fflate";
import { contentPagesOf, extractSourcePages } from "../src/lib/concepts/concept-pages";
import type { SourceExtract } from "../src/lib/concepts/concept-page-model";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const show = (x: unknown) => JSON.stringify(x);
const pdf = (name: string, bytes: Uint8Array) => ({ name, mimeType: "application/pdf", bytes });
const lines = (x: SourceExtract, page: number) => x.pages[page - 1].text.split("\n");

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

/** A template background on every slide; the text slides each show their own picture in one placeholder
 *  box under a short line; a two-word divider; a drawn chart without text. */
async function backgrounds(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bg = await doc.embedPng(png(16, 9));
  for (let n = 1; n <= 6; n++) {
    const p = doc.addPage([960, 540]);
    p.drawImage(bg, { x: 0, y: 0, width: 960, height: 540 });
    if (n <= 4) p.drawText(`Der Standardfehler schrumpft mit n (${n}).`, { x: 60, y: 400, size: 24, font });
    if (n <= 4) p.drawImage(await doc.embedPng(png(8 + n, 6)), { x: 600, y: 60, width: 300, height: 200 });
    if (n === 5) p.drawText("Teil II", { x: 400, y: 270, size: 40, font });
    if (n === 6) [150, 90, 210, 60].forEach((h, k) => p.drawRectangle({ x: 200 + 120 * k, y: 100, width: 70, height: h, color: rgb(0.8, 0.3, 0.2) }));
  }
  return doc.save();
}

/** A deck with a running header (P9b): the header over a larger title, wrapped over two lines, with a
 *  title glued into its second line; a section „Inferenz – …“ on three slides; the header over a
 *  picture and a source line, over a list of like lines; a repeat of slide 2; [P9d] the section's
 *  overview slide: „Inferenz“ alone over its like lines; [P9e] the header over a body-size line
 *  ending „:“ and its block. */
async function headed(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), picture = await doc.embedPng(png(16, 10));
  const H = "Statistik I, Methoden – Grundlagen";
  const body = ["Der Mittelwert nutzt alle Werte der geordneten Stichprobe", "Der Median teilt die geordneten Werte in zwei Hälften"];
  const slides: ((t: (s: string, x: number, y: number, size: number) => void, p: PDFPage) => void)[] = [
    (t) => { t("Statistik I", 200, 300, 40); t("Vorlesung 4: Streuung und Tests", 200, 250, 22); },
    (t) => { t(H, 60, 468, 26); t("Lagemaße", 60, 410, 22); body.forEach((s, k) => t(s, 75, 370 - 26 * k, 18)); },
    (t) => {
      t("Statistik I, Methoden", 60, 468, 26); t("– Grundlagen", 60, 440, 26); t("Streuung", 60, 380, 20);
      ["Die Varianz mittelt die quadrierten Abweichungen vom Mittelwert", "Die Standardabweichung ist die Wurzel aus der Varianz"].forEach((s, k) => t(s, 60, 320 - 26 * k, 20));
    },
    (t) => { t("Statistik I, Methoden", 60, 468, 26); t("– Grundlagen Varianz", 60, 440, 26); t("Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert", 60, 380, 20); },
    ...["Konfidenzintervalle", "Signifikanz", "Effektstärken"].map((sub) => (t: (s: string, x: number, y: number, size: number) => void) => {
      t(`Inferenz – ${sub}`, 60, 468, 28); t(`Die ${sub} gehören zur schließenden Statistik und brauchen eine Stichprobe`, 60, 400, 20);
    }),
    (t, p) => { t(H, 60, 468, 26); p.drawImage(picture, { x: 200, y: 80, width: 560, height: 320 }); t("Quelle: https://example.org/streuung/abbildung.png", 60, 30, 10); },
    (t) => { t(H, 60, 468, 26); ["Kennwerte der Lage", "Kennwerte der Streuung", "Kennwerte der Form"].forEach((s, k) => t(s, 77, 384 - 58 * k, 22)); },
    (t) => { t(H, 60, 468, 26); t("Lagemaße", 60, 410, 22); body.forEach((s, k) => t(s, 75, 370 - 26 * k, 18)); },
    (t) => { t("Inferenz", 60, 468, 28); ["Konfidenzintervalle", "Signifikanz", "Effektstärken"].forEach((s, k) => t(s, 77, 384 - 58 * k, 22)); },
    (t) => {
      t(H, 60, 468, 26); t("Streuungsmaße:", 60, 410, 20);
      ["Anwendung: Konfidenzintervall", "Die Varianz misst die mittlere quadrierte Abweichung", "Die Spannweite misst den Abstand der Extremwerte"].forEach((s, k) => t(s, 60, 380 - 26 * k, 20));
    },
  ];
  for (const draw of slides) {
    const p = doc.addPage([960, 540]);
    draw((s, x, y, size) => p.drawText(s, { x, y, size, font }), p);
  }
  return doc.save();
}

/** [P9d] Two slides: labels over indented lists of short lines (a definition, then two groups), and
 *  the control, a diagram's short labels scattered over the slide. */
async function listed(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const lists = doc.addPage([960, 540]);
  const t = (p: PDFPage, s: string, x: number, y: number, size = 22) => p.drawText(s, { x, y, size, font });
  t(lists, "Streuungsmaße", 60, 464, 30);
  [["Definition", 60], ["Streuung, Dispersion", 76], ["Breite der geordneten Messwerte", 76], ["Robuste Maße", 60], ["Quartilsabstand", 76],
    ["Mediane Abweichung (MAD)", 76], ["weitere klassische Maße", 60], ["Varianz", 76], ["Spannweite", 76], ["Standardabweichung", 76],
    ["Variationskoeffizient (VK)", 76]].forEach(([s, x], k) => t(lists, s as string, x as number, 411 - 29 * k));
  const diagram = doc.addPage([960, 540]);
  t(diagram, "Schiefe einer Verteilung", 60, 464, 30);
  [["Dichte", 60, 250], ["Modus", 300, 380], ["Median", 420, 330], ["Mittelwert", 560, 280], ["linksschief", 150, 120], ["rechtsschief", 700, 120],
    ["Messwert", 820, 60]].forEach(([s, x, y]) => t(diagram, s as string, x as number, y as number, 16));
  return doc.save();
}

async function main() {
  console.log("headers, body words, content pages (P9b)");
  const hd = await extractSourcePages(pdf("kopf.pdf", await headed()));
  const at = (n: number) => hd.pages[n - 1];
  const H = "Statistik I, Methoden – Grundlagen";
  check("a title slide below the title zone has no header", at(1).header === null, show(at(1)));
  check("the header over a larger title: header, then the title, each on a line of its own",
    at(2).header === H && at(2).title === "Lagemaße" && show(lines(hd, 2).slice(0, 2)) === show([H, "Lagemaße"]), show([at(2).header, at(2).title, lines(hd, 2)]));
  check("a header wrapped over two lines (the second opening with a dash) is one header; a title alone in its box under it",
    at(3).header === H && at(3).title === "Streuung" && lines(hd, 3)[0] === H, show([at(3).header, at(3).title, lines(hd, 3)]));
  check("a title glued into the header's second line is split off it", at(4).header === H && at(4).title === "Varianz"
    && show(lines(hd, 4).slice(0, 2)) === show([H, "Varianz"]), show([at(4).header, at(4).title, lines(hd, 4)]));
  check("a section on three slides („Inferenz – …“) is their header, the rest of the line their title",
    [5, 6, 7].every((n) => at(n).header === "Inferenz") && show([5, 6, 7].map((n) => at(n).title)) === show(["Konfidenzintervalle", "Signifikanz", "Effektstärken"]),
    show([5, 6, 7].map((n) => [at(n).header, at(n).title])));
  check("the header over a picture and a source line: the header's last segment is the title (P9d), no body word, a picture body, not textless",
    at(8).header === H && at(8).title === "Grundlagen" && at(8).bodyWords === 0 && at(8).bodySparse && at(8).pictureBody && !at(8).textless, show(at(8)));
  check("the header over a list of like lines: the header's last segment is the title — the first item is none, printed once",
    at(9).header === H && at(9).title === "Grundlagen" && at(9).bodyWords === 9 && !at(9).bodySparse && lines(hd, 9)[1] === "Kennwerte der Lage",
    show([at(9).title, at(9).bodyWords, lines(hd, 9)]));
  check("a section's overview slide („Inferenz“ alone over its like lines): the section is header and title (P9d, Should 7)",
    at(11).header === "Inferenz" && at(11).title === "Inferenz" && show(lines(hd, 11)) === show(["Inferenz", "Konfidenzintervalle", "Signifikanz", "Effektstärken"]),
    show([at(11).header, at(11).title, lines(hd, 11)]));
  check("a first body line ending „:“ under a header that fills its chain is the title (P9e, Must 4), before the header's last segment; printed once",
    at(12).header === H && at(12).title === "Streuungsmaße:" && show(lines(hd, 12).slice(0, 3)) === show([H, "Streuungsmaße:", "Anwendung: Konfidenzintervall"]),
    show([at(12).title, lines(hd, 12)]));
  check("body words leave the header out", at(2).bodyWords === at(2).words - 5 && at(5).bodyWords === at(5).words - 1, show([at(2).words, at(2).bodyWords, at(5).words, at(5).bodyWords]));
  check("content pages: a repeat of an earlier slide never counts, a picture body does", contentPagesOf(hd.pages) === 10
    && contentPagesOf([{ text: "A", bodyWords: 0, pictureBody: true }, { text: "A", bodyWords: 0, pictureBody: true }, { text: "Teil II", bodyWords: 2, pictureBody: false }]) === 2,
    show(contentPagesOf(hd.pages)));


  console.log("labelled lists, a diagram's labels (P9d)");
  const ls = await extractSourcePages(pdf("listen.pdf", await listed()));
  check("short list lines indented under labels are text: never figure-heavy (P9d, Should 7)", !ls.pages[0].figureHeavy, show(ls.pages[0]));
  check("…a diagram's scattered short labels still are", ls.pages[1].figureHeavy, show(ls.pages[1]));

  console.log("template backgrounds, picture bodies");
  const b = await extractSourcePages(pdf("hintergrund.pdf", await backgrounds()));
  check("a background on every text slide is template: the divider is neither figure nor textless",
    !b.pages[4].figureHeavy && !b.pages[4].textless, show(b.pages.map((p) => [p.words, p.figureHeavy, p.textless])));
  check("different pictures in one placeholder box under a short line are picture bodies, not template",
    b.pages.slice(0, 4).every((p) => p.pictureBody && !p.figureHeavy && !p.textless) && !b.pages[4].pictureBody, show(b.pages.map((p) => p.pictureBody)));
  check("bars drawn beyond the template on a page without text → textless", b.pages[5].textless && b.stats.textlessPages === 1);

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptpages: all checks passed (headers)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
