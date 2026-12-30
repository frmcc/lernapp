// @suite conceptpages
/**
 * Konzept-Lernen team engine — P9h5 part A, the page intake's picture planning and symbol arrows
 * (SYS10-7's first half and SYS10-11 of run 10, Statistik I). Every PDF drawn with pdf-lib,
 * statistics content only (root rule 12). Pins:
 *   1. running lines: a line printed on ≥ 3 pages in a row (run 10's sub-heading „Beispiel: …“ over
 *      p8–p18) leaves the body-word count — the page's header once, never twice; 2 pages in a row, 3
 *      pages with a gap, a lone mark, a numbered variant or a list item built up slide by slide never
 *      run; without running keys the count is P9b's; a screenshot under a running title and a 6–8-word
 *      caption is a picture body;
 *   2. a large figure: a non-template figure covering ≥ 30 % of the page plans it whatever its
 *      caption (run 10's p9, p11–p15: 31.6–44.5 %); 20 % under the same caption does not; an image hung
 *      mostly off the page counts by its visible part; a template background never; [P9h5 review, COR-1,
 *      GEN-01] it makes no picture body (`largeFigure`): run 10's title slide p1 and literature slide p6
 *      (144 words beside its book covers), both Reader skips, are planned but no picture bodies, so P9e
 *      never lifts their skip; [P9h5 review, GEN-07] Statistik I's „§“ items built up slide by slide never run;
 *   3. the Wingdings arrow: „à“ set in a Wingdings font reads „→“ (and „ß“ „á“ „â“ ← ↑ ↓), so
 *      „diskret → können gezählt werden“ passes the slot check its „à“ anchor failed; an „à“ of a text
 *      font („4 Gruppen à 25 Personen“, „vis-à-vis“), Wingdings 2's „à“ and Wingdings' „§“ bullet stay;
 *      a bullet mapped to <0000> on the same page drops out and the arrows still read „→“.
 */
import { PDFDict, PDFDocument, PDFName, StandardFonts, type PDFFont } from "pdf-lib";
import { strToU8, zlibSync } from "fflate";
import { extractSourcePages } from "../src/lib/concepts/concept-pages";
import {
  BODY_SPARSE_WORDS, EXTRACTOR_VERSION, RUNNING_LINE_PAGES, bodyWordsOf, runningLinesOf, transcriberPagesOf, type SourceExtract,
} from "../src/lib/concepts/concept-page-model";
import { checkSlots, nameLexicon } from "../src/lib/concepts/concept-anchor";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const show = (x: unknown) => JSON.stringify(x);
const pdf = (name: string, bytes: Uint8Array) => ({ name, mimeType: "application/pdf", bytes });
const W = 960, H = 540;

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

/**
 * Run 10's shape in statistics: a course line in the header band and „n / 10“ in the footer on every
 * page, a logo (template); p2–p6 under the running title „Beispiel: Mittelwert und Median im Vergleich“
 * (6 words) — p2 a 6-word caption over a picture of 11.6 % of the page, p3 an 8-word caption over the
 * same size, p4 a 12-word caption over a screenshot of 34.4 %, p5 the same caption over 19.9 %, p6 a
 * text slide; p7–p8 „Streuungsmaße“ on 2 pages only, each over an 8-word caption and a picture of
 * 11.6 %; p9 a 12-word caption over a screenshot painted mostly off the page (34.4 % painted, 6.4 %
 * visible); p10 a 12-word caption over a screenshot of 31.6 %.
 */
async function screening(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), logo = await doc.embedPng(png(6, 4));
  const N = 10;
  const RUN = "Beispiel: Mittelwert und Median im Vergleich";
  const CAP12 = "Die Tabelle zeigt Mittelwert und Median der Einkommen in zwei kleinen Stichproben";
  for (let n = 1; n <= N; n++) {
    const p = doc.addPage([W, H]);
    const t = (s: string, x: number, y: number, size: number) => p.drawText(s, { x, y, size, font });
    const pic = async (w: number, h: number, x: number, y: number, pw: number, ph: number) => p.drawImage(await doc.embedPng(png(w, h)), { x, y, width: pw, height: ph });
    t("Statistik I · WS 2026/27", 760, 522, 10);
    t(`${n} / ${N}`, 890, 20, 10);
    p.drawImage(logo, { x: 900, y: 498, width: 30, height: 20 });
    if (n === 1) {
      t("Deskriptive Statistik", 200, 300, 40);
      t("Vorlesung 2: Lagemaße und Streuung", 240, 250, 22);
    }
    if (n >= 2 && n <= 6) t(RUN, 60, 470, 28);
    if (n === 2) { t("im Juli erscheint eine neue Vergleichsuntersuchung", 60, 420, 20); await pic(12, 8, 330, 120, 300, 200); }
    if (n === 3) { t("die Studie berichtet nur den Mittelwert der Einkommen", 60, 420, 20); await pic(13, 8, 330, 120, 300, 200); }
    if (n === 4) { t(CAP12, 60, 420, 20); await pic(14, 8, 210, 60, 540, 330); }
    if (n === 5) { t(CAP12, 60, 420, 20); await pic(15, 8, 265, 120, 430, 240); }
    if (n === 6) {
      ["Der Median teilt die geordnete Reihe in zwei gleich große Hälften", "Der Mittelwert reagiert empfindlich auf Ausreißer",
        "Bei schiefen Verteilungen liegen Mittelwert und Median auseinander"].forEach((s, k) => t(`• ${s}`, 60, 420 - 34 * k, 20));
    }
    if (n === 7 || n === 8) t("Streuungsmaße", 60, 470, 28);
    if (n === 7) { t("die Spannweite ist von allen Maßen leicht berechenbar", 60, 420, 20); await pic(16, 8, 330, 120, 300, 200); }
    if (n === 8) { t("die Varianz mittelt die quadrierten Abweichungen vom Mittelwert", 60, 420, 20); await pic(17, 8, 330, 120, 300, 200); }
    if (n === 9) { t("Kennwerte", 60, 470, 28); t(CAP12, 60, 420, 20); await pic(18, 8, 860, 60, 540, 330); }
    if (n === 10) { t("Kennwerte im Überblick", 60, 470, 28); t(CAP12, 60, 420, 20); await pic(19, 8, 220, 60, 520, 315); }
  }
  return doc.save();
}

/** A full-page background on every slide (template) under a title and a 13-word caption of its own;
 *  p4 also a screenshot of 34.4 %. */
async function backdrop(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), bg = await doc.embedPng(png(16, 9));
  for (let n = 1; n <= 4; n++) {
    const p = doc.addPage([W, H]);
    p.drawImage(bg, { x: 0, y: 0, width: W, height: H });
    p.drawText(`Kennwerte ${n}`, { x: 60, y: 470, size: 28, font });
    p.drawText(`Die Tabelle ${n} zeigt Mittelwert und Median der Einkommen in zwei kleinen Stichproben`, { x: 60, y: 420, size: 20, font });
    if (n === 4) p.drawImage(await doc.embedPng(png(12, 8)), { x: 210, y: 60, width: 540, height: 330 });
  }
  return doc.save();
}

/** [P9h5 review, COR-1, GEN-01] Run 10's skipped text slides with large figures: p1 a title slide (10 words over a picture of
 *  ≈ 60 %), p2 a literature slide (the title, then two columns of book entries, „Autor (Jahr). Titel | Autor (Jahr). Titel“, beside
 *  a picture of the covers of ≈ 56 %), p3 a slide of 12 body words over a screenshot of 34.4 % (planned, as run 10's p12). */
async function skipped(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const books = ["Bortz, J. (2005). Statistik für Human- und Sozialwissenschaftler", "Field, A. (2018). Discovering Statistics Using SPSS",
    "Eid, M., Gollwitzer, M. & Schmitt, M. (2017). Statistik und Forschungsmethoden", "Sedlmeier, P. & Renkewitz, F. (2018). Forschungsmethoden und Statistik",
    "Schäfer, T. (2016). Methodenlehre und Statistik", "Bühner, M. & Ziegler, M. (2017). Statistik für Psychologen und Sozialwissenschaftler"];
  for (let n = 1; n <= 3; n++) {
    const p = doc.addPage([W, H]);
    const t = (s: string, x: number, y: number, size: number) => p.drawText(s, { x, y, size, font });
    t("Statistik I · WS 2026/27", 760, 522, 10);
    if (n === 1) {
      t("VORLESUNG STATISTIK I", 60, 470, 32); t("Forschungsprozess, Hypothesen und Variablen im Überblick", 60, 430, 18);
      p.drawImage(await doc.embedPng(png(20, 9)), { x: 90, y: 40, width: 780, height: 360 });
    }
    if (n === 2) {
      t("Literaturhinweise", 60, 480, 28);
      books.forEach((b, k) => { t(b.slice(0, 48), 40, 430 - 22 * k, 11); t(b.slice(48) || "Lehrbuch", 40, 419 - 22 * k, 11); });
      p.drawImage(await doc.embedPng(png(21, 9)), { x: 400, y: 40, width: 540, height: 300 });
      books.forEach((b, k) => t(b.slice(0, 30), 420, 380 - 14 * k, 9));
    }
    if (n === 3) { t("Kennwerte", 60, 470, 28); t("Die Tabelle zeigt Mittelwert und Median der Einkommen in zwei kleinen Stichproben", 60, 420, 20);
      p.drawImage(await doc.embedPng(png(22, 8)), { x: 210, y: 60, width: 540, height: 330 }); }
  }
  return doc.save();
}

/** `font` as a font of the given PDF name (pdf-lib only draws standard fonts here; the codes stay
 *  WinAnsi, as pdf.js hands back an embedded Wingdings subset's: 0xE0 is „à“). Call after drawing. */
async function rename(doc: PDFDocument, font: PDFFont, name: string): Promise<void> {
  await font.embed();
  doc.context.lookup(font.ref, PDFDict).set(PDFName.of("BaseFont"), PDFName.of(name));
}

/** Statistik I's p26 and p28 shapes: arrows set in Wingdings, a „§“ bullet in Wingdings, an „à“ in
 *  Helvetica twice, an „à“ in Wingdings 2, and a „•“ bullet whose ToUnicode maps it to <0000>. */
async function arrows(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const wing = await doc.embedFont(StandardFonts.Helvetica), wing2 = await doc.embedFont(StandardFonts.Helvetica);
  const nul = await doc.embedFont(StandardFonts.Helvetica);
  const p = doc.addPage([W, H]);
  /** One line of parts left to right, a word space apart (one segment, as the deck's lines are). */
  const row = (y: number, parts: (string | [string, PDFFont])[], x = 90, size = 20) => {
    for (const part of parts) {
      const [text, f] = typeof part === "string" ? [part, font] : part;
      p.drawText(text, { x, y, size, font: f });
      x += f.widthOfTextAtSize(text, size) + font.widthOfTextAtSize(" ", size);
    }
  };
  row(480, ["Variablen in der Psychologie"], 60, 28);
  row(430, [["§", wing], "diskret: endliche Anzahl möglicher Ausprägungen"], 60);
  row(400, ["(Anzahl von Geschwistern, Fehlern)", ["à", wing], "können gezählt werden"]);
  row(360, [["à", wing], "Unabhängige Variable (UV)"]);
  row(320, ["Mittelwert", ["á", wing], "Streuung", ["â", wing], "Fehler", ["ß", wing], "Ausreißer"]);
  row(280, ["4 Gruppen à 25 Personen, Versuchsleiter vis-à-vis"]);
  row(240, ["Skalen", ["à", wing2], "Nominalskala"]);
  row(200, [["•", nul], "Der Mittelwert reagiert auf Ausreißer"]);
  row(522, ["Statistik I · WS 2026/27"], 760, 10);
  await rename(doc, wing, "AAAAAL+Wingdings-Regular");
  await rename(doc, wing2, "AAAABC+Wingdings2");
  await nul.embed();
  const cmap = "/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /NulBullet def /CMapType 2 def 1 begincodespacerange <00> <FF> endcodespacerange 1 beginbfchar <95> <0000> endbfchar endcmap CMapName currentdict /CMap defineresource pop end end";
  doc.context.lookup(nul.ref, PDFDict).set(PDFName.of("ToUnicode"), doc.context.register(doc.context.stream(cmap)));
  return doc.save();
}

async function main() {
  check("EXTRACTOR_VERSION is slides-7 [P9h5, bug sweep #8, #89]", EXTRACTOR_VERSION === "slides-7", EXTRACTOR_VERSION);

  // §1 Running lines
  console.log("running lines (SYS10-7 (1))");
  const RUN = "Beispiel: Mittelwert und Median im Vergleich";
  const ITEM = "- der Median teilt die geordnete Reihe";
  const texts = [
    "Deskriptive Statistik", `${RUN}\nim Juli erscheint eine neue Studie`, `${RUN.toUpperCase()}\n- die Studie berichtet nur den Mittelwert`, `${RUN}  \nDie Tabelle zeigt Werte`,
    "Streuungsmaße\nSpannweite", "Streuungsmaße\nVarianz", "Beispiel 1\nSD", "Beispiel 2\nSD", "Beispiel 3\nSD", "§\n12", "§\n13", "§\n14",
    `Lagemaße\n${ITEM}`, `Lagemaße im Detail\n${ITEM}\n- der Modus ist der häufigste Wert`, `Lagemaße im Überblick\n${ITEM}\n- der Modus ist der häufigste Wert\n- der Mittelwert ist das arithmetische Mittel`,
  ];
  const run = runningLinesOf(texts);
  const key = RUN.toLowerCase();
  check(`a line on ${RUNNING_LINE_PAGES} pages in a row runs on each of them (case and spacing folded)`,
    [1, 2, 3].every((i) => run[i].size === 1 && run[i].has(key)) && !run[0].size, show(run.map((s) => [...s])));
  check("2 pages in a row never run; numbered variants („Beispiel 1“, „Beispiel 2“) are no repeat; a lone mark or number never runs",
    [4, 5].every((i) => !run[i].has("streuungsmaße")) && [6, 7, 8].every((i) => run[i].size === 1 && run[i].has("sd")) && [9, 10, 11].every((i) => !run[i].size),
    show(run.map((s) => [...s])));
  check("a list item repeated as the slides build up never runs: the items stay the pages' own words",
    [12, 13, 14].every((i) => !run[i].size) && bodyWordsOf(texts[12], null, run[12]) === 7, show(run.slice(12).map((s) => [...s])));
  const SQ = ["§ kategorial: mehrere Ausprägungen", "§ diskret: endliche Anzahl", "§ kontinuierlich: unendliche Anzahl"];
  const built = ["Ausprägungen", "Ausprägungen im Detail", "Ausprägungen im Überblick"].map((t, i) => [t, ...SQ.slice(0, i + 1)].join("\n"));
  const sq = runningLinesOf(built);
  check("[P9h5 review, GEN-07] …nor does an item behind any bullet glyph: Statistik I's „§“ items built up over three slides keep 5/11/15 body words (their first item ran: 1/7/11)",
    sq.every((x) => !x.size) && show(built.map((b, i) => bodyWordsOf(b, null, sq[i]))) === show([5, 11, 15]), show(sq.map((x) => [...x])));
  const gap = runningLinesOf([`${RUN}\na`, `${RUN}\nb`, "Varianz\nc", `${RUN}\nd`]);
  check("3 pages with a gap never run", gap.every((s) => !s.has(key)), show(gap.map((s) => [...s])));
  const HD = "Statistik I – Grundlagen";
  const page = `${HD}\n${RUN}\nim Juli erscheint eine neue Studie\nQuelle: https://www.destatis.de/studie.html`;
  check("bodyWordsOf: the running title out, the header subtracted once (even when it runs too), a source line out",
    bodyWordsOf(page, HD, new Set([key, HD.toLowerCase()])) === 6 && bodyWordsOf(page, HD, new Set([key])) === 6, [bodyWordsOf(page, HD, new Set([key, HD.toLowerCase()])), bodyWordsOf(page, HD, new Set([key]))]);
  check("bodyWordsOf without running keys counts as P9b did (title in, header and source line out)",
    bodyWordsOf(page, HD) === 12 && bodyWordsOf(page, HD, new Set()) === 12, [bodyWordsOf(page, HD), bodyWordsOf(page, HD, new Set())]);

  const s = await extractSourcePages(pdf("lagemasse.pdf", await screening()));
  const at = (n: number) => s.pages[n - 1];
  const flags = (x: SourceExtract) => x.pages.map((p) => ({ page: p.page, title: p.title, body: p.bodyWords, sparse: p.bodySparse, pic: p.pictureBody, big: p.largeFigure }));
  check("the running title is the slides' title and still printed (only the count leaves it)",
    [2, 3, 4, 5, 6].every((n) => at(n).title === RUN && at(n).text.split("\n")[0] === RUN), flags(s));
  check(`a 6-word and an 8-word caption over a picture under the running title: body-sparse (≤ ${BODY_SPARSE_WORDS}), picture bodies (run 10's p9, p11, p15)`,
    at(2).bodyWords === 6 && at(3).bodyWords === 8 && [2, 3].every((n) => at(n).bodySparse && at(n).pictureBody && !at(n).textless), flags(s));
  check("the text slide under the running title counts its own words only and is no picture body", at(6).bodyWords === 25 && !at(6).bodySparse && !at(6).pictureBody, flags(s));
  check("a title on 2 pages in a row stays in the count: 1 + 8 words over a picture are no picture body",
    [7, 8].every((n) => at(n).title === "Streuungsmaße" && at(n).bodyWords === 9 && !at(n).bodySparse && !at(n).pictureBody), flags(s));

  // §2 A large figure
  console.log("a large figure (SYS10-7 (2))");
  check("a 12-word caption over a screenshot of 34.4 % (under the running title): planned (a large figure), no picture body, not body-sparse (run 10's p12–p13)",
    at(4).bodyWords === 12 && !at(4).bodySparse && at(4).largeFigure === true && !at(4).pictureBody && !at(4).figureHeavy, flags(s));
  check("…the same caption over 19.9 % is none", at(5).bodyWords === 12 && !at(5).largeFigure && !at(5).pictureBody, flags(s));
  check("a 12-word caption over 31.6 % under its own title: planned (run 10's p14)", at(10).bodyWords === 15 && at(10).largeFigure === true && !at(10).pictureBody, flags(s));
  check("a screenshot painted mostly off the page counts by its visible part (34.4 % painted, 6.4 % seen): none", at(9).bodyWords === 13 && !at(9).largeFigure && !at(9).pictureBody, flags(s));
  check("the title slide and the logo on every page plan nothing: p2, p3, p4, p10 planned (`transcriberPagesOf`), p2 and p3 the picture bodies",
    show(transcriberPagesOf(s.pages)) === show([2, 3, 4, 10]) && show(s.pages.filter((p) => p.pictureBody).map((p) => p.page)) === show([2, 3]), flags(s));
  const bd = await extractSourcePages(pdf("hintergrund.pdf", await backdrop()));
  check("a template background covering every slide never plans one; the screenshot over it does",
    show(transcriberPagesOf(bd.pages)) === show([4]) && !bd.pages.some((p) => p.pictureBody) && bd.pages.every((p) => p.bodyWords === 15), flags(bd));
  const sk = await extractSourcePages(pdf("literatur.pdf", await skipped()));
  check("[P9h5 review, COR-1, GEN-01] run 10's title slide p1 (10 words, ≈ 60 % picture) and literature slide p6 (book entries beside their covers): planned, never picture bodies — a Reader's skip of them stays trusted",
    show(transcriberPagesOf(sk.pages)) === show([1, 2, 3]) && sk.pages.every((p) => p.largeFigure === true && !p.pictureBody && !p.bodySparse) && sk.pages[1].words >= 40,
    { flags: flags(sk), words: sk.pages.map((p) => p.words) });

  // §3 Wingdings arrows
  console.log("Wingdings arrows (SYS10-11)");
  const a = await extractSourcePages(pdf("variablen.pdf", await arrows()));
  const lines = a.pages[0].text.split("\n");
  const line = (start: string) => lines.find((l) => l.startsWith(start)) ?? "";
  const D = line("(Anzahl");
  check("„à“ set in Wingdings reads „→“ (Statistik I p26 and p28)",
    D === "(Anzahl von Geschwistern, Fehlern) → können gezählt werden" && line("→ Unabhängige") === "→ Unabhängige Variable (UV)", lines);
  check("…and Wingdings' „á“ „â“ „ß“ read ↑ ↓ ←", line("Mittelwert") === "Mittelwert ↑ Streuung ↓ Fehler ← Ausreißer", lines);
  check("an „à“ of a text font stays: „4 Gruppen à 25 Personen“, „vis-à-vis“", line("4 Gruppen") === "4 Gruppen à 25 Personen, Versuchsleiter vis-à-vis", lines);
  check("Wingdings 2's „à“ stays (its code draws another glyph); Wingdings' „§“ bullet stays", line("Skalen") === "Skalen à Nominalskala" && lines.some((l) => l.startsWith("§ diskret")), lines);
  check("a bullet mapped to <0000> drops out of the text (agy's argv takes no U+0000), and its page keeps the arrows: both reads drop it alike",
    !a.pages[0].text.includes("\0") && line("Der Mittelwert") === "Der Mittelwert reagiert auf Ausreißer" && D.includes("→"), lines);
  const fact = { subject: "diskret", relation: "->", value: "können gezählt werden", qualifier: "-", direction: "none" as const, system: null };
  const ctx = (text: string) => ({ names: nameLexicon([]), pageText: text, pageTitle: "Variablen in der Psychologie", heading: null });
  const anchor = `diskret: endliche Anzahl möglicher Ausprägungen ${D}`, old = anchor.replace("→", "à");
  const now = checkSlots(fact, anchor, ctx(a.pages[0].text)), before = checkSlots(fact, old, ctx(a.pages[0].text.replace(/→/g, "à")));
  check("„diskret → können gezählt werden“ passes the slot check on the extracted anchor; on run 10's „à“ anchor it failed (slot_word_missing:relation:->; 2026-11-06: the verifier's)",
    now.ok && now.teachableByCode && !now.reasons.length && before.ok && !before.teachableByCode && before.reasons.some((r) => r.code === "slot_word_missing" && r.detail === "relation:->"), { now: now.reasons, before: before.reasons });

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptpages: all checks passed (P9h5)");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
