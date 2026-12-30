/**
 * The fixtures of the P9b upload files (tests/test-team-upload-p9b.ts, tests/test-team-upload-p9d.ts;
 * the harness: tests/team-upload-harness.ts): a five-page statistics deck whose fourth slide says what
 * it says in a picture, the Reader's, the transcriber's and the builders' inline replies, and a
 * verifier that supports every claim with its sentence — the Kern core UNSUPPORTED on its first check
 * (its unit gets the one repair). Split from tests/test-team-upload-p9b.ts along its size cap (P9d).
 * Statistics only (root rule 12).
 */
import { PDFDocument, StandardFonts } from "pdf-lib";
import { strToU8, zlibSync } from "fflate";

/** An RGB PNG of w × h pixels (CRC-32 and zlib by hand, so no image fixture is needed); [P9e] the transcript suite's deck too. */
export function png(w: number, h: number): Uint8Array {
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

/* ── the deck: a scatter plot's slide is a picture under its title ───────────────────── */

export const SLIDES: { title: string; lines: string[]; picture?: true }[] = [
  { title: "Zusammenhangsmaße", lines: ["Vorlesung 4"] },
  { title: "Korrelation", lines: [
    "Die Korrelation beschreibt den linearen Zusammenhang zweier Merkmale.",
    "Der Korrelationskoeffizient r liegt zwischen minus eins und plus eins.",
    "Ein Wert nahe null bedeutet keinen linearen Zusammenhang.",
  ] },
  { title: "Kovarianz", lines: [
    "Die Kovarianz misst, wie zwei Merkmale gemeinsam variieren.",
    "Ihr Wert hängt von den Einheiten der beiden Merkmale ab.",
    "Die Korrelation ist die standardisierte Kovarianz.",
  ] },
  { title: "Streudiagramm", lines: [], picture: true },
  { title: "Literatur", lines: ["Bortz und Schuster (2010): Statistik für Human- und Sozialwissenschaftler."] },
];
/** What the picture on slide 4 prints (the transcriber copies it; the text layer has only the title). */
export const PICTURE_LINES = ["Jeder Punkt steht für eine Person mit zwei Messwerten", "Lernzeit | Klausurpunkte"];
const line = (title: string, i: number) => SLIDES.find((s) => s.title === title)?.lines[i] ?? "";

export async function deck(slides = SLIDES): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica), picture = await doc.embedPng(png(16, 10));
  for (const s of slides) {
    const p = doc.addPage([960, 540]);
    p.drawText(s.title, { x: 60, y: 470, size: 30, font });
    s.lines.forEach((l, i) => p.drawText(l, { x: 60, y: 400 - 40 * i, size: 18, font }));
    if (s.picture) p.drawImage(picture, { x: 200, y: 60, width: 560, height: 360 });
  }
  return doc.save();
}

/* ── the inline replies ───────────────────────────────────────────────────────────────── */

export const block = (name: string, fields: [string, string | number][]) => [`===${name}_START===`, ...fields.map(([k, v]) => `${k}: ${v}`), `===${name}_END===`].join("\n");
const unit = (key: string, name: string, kern: boolean, tier: string, page: number, anchor: string) => block("UNIT", [
  ["KEY", key], ["TOPIC", "T1"], ["NAME", name], ["KIND", "Begriff"], ["KERN", kern ? "ja" : "nein"], ["TRICKY", "nein"], ["TIER", tier], ["PRECISION", "nein"],
  ["SET_LIKE", "nein"], ["PAGES", page], ["ANCHOR", `„${anchor}“`], ["EMPHASIS", "-"], ["DEPENDS_ON", "-"], ["CONFUSABLE_WITH", "-"], ["EXISTING", "-"],
]);
export const READER = [
  block("MAP", [["MATERIAL_LANGUAGE", "Deutsch"], ["DISCIPLINE", "statistics"], ["SUBFIELD", "Deskriptive Statistik"], ["MODULE_FIT", "ja"],
    ["ARGUMENT", "\n- definition: Die Korrelation misst den linearen Zusammenhang [S. 2]"], ["NOTATION", "r"], ["SKIP", "S. 1: Titelfolie; S. 5: Literatur"]]),
  block("TOPIC", [["KEY", "T1"], ["TITLE", "Zusammenhangsmaße"], ["SUMMARY", "Korrelation, Kovarianz und das Streudiagramm beschreiben Zusammenhänge."]]),
  unit("U1", "Korrelation", true, "T1", 2, line("Korrelation", 0)), unit("U2", "Kovarianz", false, "T2", 3, line("Kovarianz", 0)),
  unit("U3", "Streudiagramm", false, "T2", 4, "Streudiagramm"),
  block("SUMMARY", [["UNITS", 3], ["FIGURES", 1], ["LAST_PAGE_READ", 5]]),
].join("\n");
export const TRANSCRIPT = [block("TRANSCRIPT", [["PAGE", 4], ["TEXT", `\n${PICTURE_LINES.join("\n")}`]]), block("SUMMARY", [["PAGES", 1]])].join("\n");
export const fact = (key: string, u: string, facet: string, type: string, tier: string, subject: string, relation: string, value: string, page: number, anchor: string) => block("FACT", [
  ["KEY", key], ["UNIT", u], ["FACET", facet], ["TYPE", type], ["TIER", tier], ["SUBJECT", subject], ["RELATION", relation], ["VALUE", value], ["QUALIFIER", "-"],
  ["DIRECTION", "none"], ["SYSTEM", "-"], ["SET", "-"], ["POS", "-"], ["ALSO_CALLED", "-"], ["PAGE", page], ["ANCHOR", `„${anchor}“`],
]);
const F_CORE = fact("F1", "U1", "definition", "definition", "T1", "Korrelation", "beschreibt", "den linearen Zusammenhang zweier Merkmale", 2, line("Korrelation", 0));
export const BUILD = [
  F_CORE,
  fact("F2", "U1", "properties", "property", "T2", "Ein Wert nahe null", "bedeutet", "keinen linearen Zusammenhang", 2, line("Korrelation", 2)),
  fact("F3", "U2", "definition", "definition", "T2", "Kovarianz", "misst", "wie zwei Merkmale gemeinsam variieren", 3, line("Kovarianz", 0)),
  // Printed only in the picture: the transcript's line is the anchor (anchorKind image).
  fact("F4", "U3", "properties", "property", "T2", "Jeder Punkt", "steht für", "eine Person mit zwei Messwerten", 4, PICTURE_LINES[0]),
  ...["U1", "U2", "U3"].map((u) => block("UNIT_STATUS", [["KEY", u], ["FACTS", "-"], ["EMPTY", "example"], ["NOTE", "-"]])),
  block("SUMMARY", [["FACTS", 4], ["UNITS", 3]]),
].join("\n");
export const REPAIR = [F_CORE, block("SUMMARY", [["FACTS", 1], ["UNITS", 1]])].join("\n");

const SENTENCES = [...SLIDES.flatMap((s) => s.lines), PICTURE_LINES[0]];
const words = (s: string) => new Set(s.toLowerCase().split(/[^a-zäöüß]+/).filter((w) => w.length > 3));
/** The verifier: SUPPORTED with the sentence a claim came from — except the Kern core on its first
 *  check (UNSUPPORTED: its unit gets the one repair). */
export function verifierReply(text: string, first: boolean): string {
  const blocks = text.split("<<<CLAIM>>>").slice(1);
  return [...blocks.map((b) => {
    const key = /KEY: (C\d+)/.exec(b)?.[1] ?? "C0";
    const claim = /CLAIM: ([^\n]+)/.exec(b)?.[1] ?? "";
    if (first && claim.includes("linearen Zusammenhang zweier")) return block("VERDICT", [["KEY", key], ["VERDICT", "UNSUPPORTED"], ["QUOTE", "-"], ["MISSING", "-"], ["WHY", "nicht so belegt"]]);
    const cw = words(claim);
    const best = [...SENTENCES].sort((a, c) => [...words(c)].filter((w) => cw.has(w)).length - [...words(a)].filter((w) => cw.has(w)).length)[0];
    return block("VERDICT", [["KEY", key], ["VERDICT", "SUPPORTED"], ["QUOTE", `„${best}“`], ["MISSING", "-"], ["WHY", "steht so auf der Folie"]]);
  }), block("SUMMARY", [["CLAIMS", blocks.length]])].join("\n");
}
