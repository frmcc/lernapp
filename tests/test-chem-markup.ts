// @suite chem
/**
 * Unit tests for src/lib/chem/chem-markup.ts — run with `npm run test:chem`.
 * Plain node:assert via tsx, matching the repo's ad-hoc script culture
 * (no test framework exists here).
 */
import assert from "node:assert/strict";
import {
  looksLikeChemMarkup,
  splitChemBlocks,
  splitChemInline,
  stripChemForSpeech,
  tokenizeChem,
  unescapeChemText,
  type ChemSegment,
} from "../src/lib/chem/chem-markup";

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`✗ ${name}`);
    throw err;
  }
}

const types = (segs: ChemSegment[]) => segs.map((s) => s.type).join(",");

/* ------------------------------------------------------------ fast path */

check("looksLikeChemMarkup: plain text → false", () => {
  assert.equal(looksLikeChemMarkup("Aufgabe 1: Erkläre die Oktettregel."), false);
});
check("looksLikeChemMarkup: triggers on $, fences, bare \\ce, \\(", () => {
  assert.equal(looksLikeChemMarkup("costs $5"), true);
  assert.equal(looksLikeChemMarkup("```smiles\nCCO\n```"), true);
  assert.equal(looksLikeChemMarkup("\\ce{H2O}"), true);
  assert.equal(looksLikeChemMarkup("\\(x\\)"), true);
});

/* --------------------------------------------------------- inline math */

check("prices stay literal: closing $ needs non-space before it", () => {
  const segs = splitChemInline("costs $5 and $10 more");
  assert.equal(types(segs), "text");
  assert.equal(segs[0].type === "text" && segs[0].content, "costs $5 and $10 more");
});
check("escaped \\$ stays literal and unescapes", () => {
  const segs = splitChemInline("Preis: \\$19.99 heute");
  assert.equal(types(segs), "text");
  assert.equal(unescapeChemText((segs[0] as { content: string }).content), "Preis: $19.99 heute");
});
check("$x^2$ mid-sentence is inline math", () => {
  const segs = splitChemInline("Es gilt $x^2$ hier.");
  assert.equal(types(segs), "text,math,text");
  const m = segs[1];
  assert.ok(m.type === "math" && !m.display && m.content === "x^2" && m.raw === "$x^2$");
});
check("single-char math $x$ works", () => {
  assert.equal(types(splitChemInline("$x$")), "math");
});
check("escaped dollar inside math content survives", () => {
  const segs = splitChemInline("$a\\$b$");
  assert.ok(segs[0].type === "math" && segs[0].content === "a\\$b");
});
check("newline inside $…$ prevents a match", () => {
  assert.equal(types(splitChemInline("$a\nb$")), "text");
});
check("unmatched single $ stays literal", () => {
  assert.equal(types(splitChemInline("nur $50 insgesamt")), "text");
});
check("bare \\ce{…} outside $ is tolerated (LLM slip)", () => {
  const segs = splitChemInline("Gleichung: \\ce{2H2 + O2 -> 2H2O} fertig");
  assert.equal(types(segs), "text,math,text");
  assert.ok(segs[1].type === "math" && segs[1].content === "\\ce{2H2 + O2 -> 2H2O}");
});
check("bare \\ce with one nested brace level", () => {
  const segs = splitChemInline("\\ce{Fe^{3+} + e^- -> Fe^{2+}}");
  assert.equal(types(segs), "math");
});
check("\\(…\\) inline delimiters are tolerated", () => {
  const segs = splitChemInline("Wert \\(K_c = 4\\) hier");
  assert.equal(types(segs), "text,math,text");
  assert.ok(segs[1].type === "math" && segs[1].content === "K_c = 4");
});
check("over-cap inline math degrades to text", () => {
  const big = `$${"x".repeat(3000)}$`;
  assert.equal(types(splitChemInline(big)), "text");
});

/* -------------------------------------------------------- display math */

check("multiline $$…$$ is display math", () => {
  const segs = splitChemBlocks("Vorher\n$$\n\\Delta G = -RT \\ln K\n$$\nNachher");
  assert.equal(types(segs), "text,math,text");
  const m = segs[1];
  assert.ok(m.type === "math" && m.display && m.content === "\\Delta G = -RT \\ln K");
});
check("$$x$$$y$ → display x then inline y", () => {
  const segs = tokenizeChem("$$x$$$y$");
  assert.equal(types(segs), "math,math");
  assert.ok(segs[0].type === "math" && segs[0].display && segs[0].content === "x");
  assert.ok(segs[1].type === "math" && !segs[1].display && segs[1].content === "y");
});
check("stray unmatched $$ stays literal", () => {
  assert.equal(types(splitChemBlocks("Nur $$ hier ohne Ende")), "text");
});
check("\\[…\\] display delimiters are tolerated", () => {
  const segs = splitChemBlocks("A\n\\[ E = mc^2 \\]\nB");
  assert.equal(types(segs), "text,math,text");
  assert.ok(segs[1].type === "math" && segs[1].display && segs[1].content === "E = mc^2");
});
check("block boundaries eat one newline each side", () => {
  const segs = splitChemBlocks("Zeile A\n$$x$$\nZeile B");
  assert.equal((segs[0] as { content: string }).content, "Zeile A");
  assert.equal((segs[2] as { content: string }).content, "Zeile B");
});

/* ------------------------------------------------------------- smiles */

check("smiles fence with captions parses", () => {
  const segs = splitChemBlocks("Strukturen:\n```smiles\nCC(=O)OC1=CC=CC=C1C(=O)O | Aspirin\nCCO\n```\nEnde");
  assert.equal(types(segs), "text,smiles,text");
  const s = segs[1];
  assert.ok(s.type === "smiles");
  assert.equal(s.lines.length, 2);
  assert.deepEqual(s.lines[0], { smiles: "CC(=O)OC1=CC=CC=C1C(=O)O", caption: "Aspirin" });
  assert.deepEqual(s.lines[1], { smiles: "CCO", caption: undefined });
});
check("fence tag is case/space tolerant", () => {
  assert.equal(types(splitChemBlocks("``` SMILES \nCCO\n```")), "smiles");
});
check("unclosed fence stays literal", () => {
  assert.equal(types(splitChemBlocks("```smiles\nCCO\nkein Ende")), "text");
});
check("empty fence stays literal", () => {
  assert.equal(types(splitChemBlocks("```smiles\n\n```")), "text");
});
check("over-cap fence (13 structures) degrades to text", () => {
  const body = Array.from({ length: 13 }, () => "CCO").join("\n");
  assert.equal(types(splitChemBlocks("```smiles\n" + body + "\n```")), "text");
});
check("over-long SMILES line degrades whole fence to text", () => {
  assert.equal(types(splitChemBlocks("```smiles\n" + "C".repeat(600) + "\n```")), "text");
});
check("$$ inside a fence body is not display math", () => {
  const segs = splitChemBlocks("```smiles\nCCO | kostet $$ viel\n```");
  assert.equal(types(segs), "smiles");
});

/* ------------------------------------------------------ full tokenize */

check("mixed quiz text tokenizes fully", () => {
  const quiz = [
    "Aufgabe 1 (4 Punkte):",
    "Berechne $K_c$ für $\\ce{N2 + 3H2 <=> 2NH3}$.",
    "$$K_c = \\frac{[NH3]^2}{[N2][H2]^3}$$",
    "```smiles",
    "N | Ammoniak",
    "```",
    "Viel Erfolg!",
  ].join("\n");
  const segs = tokenizeChem(quiz);
  assert.equal(types(segs), "text,math,text,math,text,math,smiles,text");
});
check("plain German quiz stays one text segment", () => {
  const segs = tokenizeChem("Aufgabe 2: Nenne drei Alkane.\nAntwort in Stichpunkten.");
  assert.equal(types(segs), "text");
});

/* ----------------------------------------------------------------- TTS */

check("stripChemForSpeech is a no-op on plain text", () => {
  const t = "Aufgabe 1: Erkläre die Oktettregel.";
  assert.equal(stripChemForSpeech(t), t);
});
check("stripChemForSpeech speaks \\ce bodies with unicode arrows", () => {
  const spoken = stripChemForSpeech("Reaktion: $\\ce{2H2 + O2 -> 2H2O}$ fertig");
  assert.equal(spoken.includes("$"), false);
  assert.ok(spoken.includes("2H2 + O2 → 2H2O"));
});
check("stripChemForSpeech flattens fractions", () => {
  const spoken = stripChemForSpeech("$K = \\frac{a}{b}$");
  assert.ok(spoken.includes("(a / b)"));
});
check("stripChemForSpeech replaces structures with caption", () => {
  const spoken = stripChemForSpeech("Hier:\n```smiles\nCCO | Ethanol\n```\nfertig");
  assert.ok(spoken.includes("Ethanol"));
  assert.equal(spoken.includes("CCO"), false);
});
check("stripChemForSpeech uses language placeholder without captions", () => {
  assert.ok(stripChemForSpeech("```smiles\nCCO\n```", "english").includes("structure shown"));
  assert.ok(stripChemForSpeech("```smiles\nCCO\n```").includes("Strukturformel"));
});

console.log(`chem-markup: all ${passed} checks passed`);
