// @suite conceptanchor
/**
 * Konzept-Lernen team engine — P9h5 part B, X7: the heading walk climbs over sibling items to their label or section line
 * (`concept-page-lines.ts › headingWalk`, read by `concept-anchor.ts › nearestHeading` → `› checkSlots`, a soft
 * `subject_from_heading` for the verifier), and part A's Musts 4 and 5 on run 11's shapes (`concept-page-sections.ts ›
 * sectionOf`, `concept-set-name.ts › printedSetName`, `concept-anchor-locate.ts › searchOrder`). Statistics fixtures only
 * (rule 12), each a run-11 (Psychosomatik) or run-9/10 shape. HEAD (5d8c27c) dropped four correct run-11 facts as
 * slot_word_missing:subject: p25's „1991 von WHO entwickelt …“ under „ICD-10 (…)“ (read as the bullet above's wrapped rest),
 * p25's „bevorzugter Gebrauch …“ mid-line on a bullet under „DSM-5-System (…)“, p47's criteria under „Herzneurose:“ (hidden by
 * „… Frauen auf“), p35's „Häufig lange Krankheitsgeschichte …“ nine lines under „III.“ ⏎ its name. Pins, each beside its
 * still-refused counterpart and its HEAD outcome:
 *   1. the climb: a label ending „:“ over sibling bullets (the previous block's label and a sibling bullet's words never
 *      count); a run-on line above a label hides it no more; a Roman section line over its name and bullets; a heading with a
 *      closing parenthetical after a complete bullet; a mid-line anchor on a bullet; past the walk's 8 lines; never a
 *      wrapped rest, a „X: value“ line, a table header row or the transcript's floor; a parent lead-in stays in the chain —
 *      [P9h5 review] RULES-2 unbulleted too (`capLead` in `continuation`), COR-4 also right over a child's lead-in (`siblingLead`
 *      reads a candidate's own block);
 *   2. the section line: „III.“ ⏎ its name heads every line below it, past a label-shaped item and the walk's lines; never
 *      the previous section, never the anchor's own name; a wrapped name joined;
 *   3. through `reduceBuild`: the Welch-Test fact anchored, soft (risk, `subject_from_heading`); the t-Test one too, soft
 *      `slot_word_missing` (2026-11-06: the verifier's, `SOFT_SLOT_REASONS`);
 *   4. Must 4 (p11's shape): the anchor across a label and its bullet keeps no section; the bracketed set name holds; an
 *      unprinted set name falls back to the label over the members, never to a member line;
 *   5. Must 5 (run 11's p8/p32): a label printed in two transcripts stays on its cited page; of several pages beyond the cited
 *      one the nearest wins (the Anteil anchor cited 30–32: p32, not p8).
 */
import { IMAGE_TEXT_MARK, SOFT_SLOT_REASONS, applyTranscripts, checkSlots, locateAnchorOrMiss, nameLexicon, nearestHeading } from "../src/lib/concepts/concept-anchor";
import type { FactDraft } from "../src/lib/concepts/concept-facts";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { sectionOf } from "../src/lib/concepts/concept-page-sections";
import { printedSetName } from "../src/lib/concepts/concept-set-name";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const page = (lines: readonly string[], title = lines[0] ?? "") => ({ title, text: lines.join("\n") });
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system">;
const NAMES = nameLexicon([]);
/** The slot check of SUBJECT `subject` with the anchor as its VALUE, on its page with the root's heading: its reason codes. */
const slots = (subject: string, anchor: string, p: { title: string; text: string }) => {
  const f: Slots = { subject, relation: "-", value: anchor, qualifier: "-", direction: "none", system: null };
  const r = checkSlots(f, anchor, { names: NAMES, pageText: p.text, pageTitle: p.title, heading: nearestHeading(anchor, p) });
  return { ok: r.ok, soft: r.ok && !r.teachableByCode && r.reasons.every((x) => SOFT_SLOT_REASONS.has(x.code)), codes: r.reasons.map((x) => `${x.code}:${x.detail}`) };
};
const passes = (subject: string, anchor: string, p: { title: string; text: string }) => {
  const r = slots(subject, anchor, p);
  return r.soft && r.codes.some((c) => c.startsWith("subject_from_heading:"));
};
const drops = (subject: string, anchor: string, p: { title: string; text: string }, word: string) => slots(subject, anchor, p).codes.includes(`slot_word_missing:subject:${word}`);

// 1. The climb over sibling items
console.log("X7: the climb over sibling items to their label or section line (P9h5b)");
{
  const spread = page(["Streuungsmaße", "Varianz:", "- mittlere quadrierte Abweichung", "- in quadrierten Einheiten", "Standardabweichung:",
    "- Wurzel der Varianz", "- in der Einheit der Daten"]);
  const A = "in der Einheit der Daten";
  check("1a. „Standardabweichung:“ over „- Wurzel der Varianz“ ⏎ „- in der Einheit der Daten“: the second bullet's SUBJECT „Standardabweichung“ passes, soft",
    nearestHeading(A, spread) === "Standardabweichung" && passes("Standardabweichung", A, spread), [nearestHeading(A, spread), slots("Standardabweichung", A, spread)]);
  check("1b. …the previous block's label „Varianz:“ never heads it: SUBJECT „Varianz“ drops (HEAD: the chain took „Varianz“, it passed); a SUBJECT only on a sibling bullet („Wurzel“) drops",
    drops("Varianz", A, spread, "varianz") && drops("Wurzel", A, spread, "wurzel"), [slots("Varianz", A, spread), slots("Wurzel", A, spread)]);

  const welch = page(["Mittelwertvergleiche", "t-Test:", "- vergleicht zwei Mittelwerte", "- setzt gleiche Varianzen voraus",
    "Ungleiche Varianzen treten häufig bei kleinen Stichproben auf", "Welch-Test :", "- korrigiert die Freiheitsgrade", "- keine gleichen Varianzen nötig"]);
  const W = "keine gleichen Varianzen nötig";
  check("1c. a run-on line („… bei kleinen Stichproben auf“) above „Welch-Test :“ hides it no more: SUBJECT „Welch-Test“ passes (HEAD: heading „t-Test“, dropped)",
    nearestHeading(W, welch) === "Welch-Test" && passes("Welch-Test", W, welch), [nearestHeading(W, welch), slots("Welch-Test", W, welch)]);
  check("1d. …and the sibling block's „t-Test:“ above it never heads it: SUBJECT „t-Test“ drops (HEAD: it passed)",
    drops("t-Test", W, welch, "t-test"), slots("t-Test", W, welch));
  // [P9h5 review, RULES-2] the same without bullets: `capLead` keeps the label from reading as the run-on line's wrapped rest (`continuation`)
  const plain = page(["Mittelwertvergleiche", "t-Test:", "vergleicht zwei Mittelwerte", "Ungleiche Varianzen treten häufig bei kleinen Stichproben auf", "Welch-Test :",
    "keine gleichen Varianzen nötig"]);
  check("1c'. [RULES-2] unbulleted: „Welch-Test :“ under a run-on line still heads its line — SUBJECT „Welch-Test“ passes, soft; „t-Test“ drops",
    nearestHeading(W, plain) === "Welch-Test" && passes("Welch-Test", W, plain) && drops("t-Test", W, plain, "t-test"), [nearestHeading(W, plain), slots("t-Test", W, plain)]);
  // [P9h5 review, COR-4] a parent lead-in right over a child's („Kennwerte der Verteilung:“ ⏎ „Lagemaße:“) has no lines of its own: no sibling
  const kenn = page(["Deskriptive Statistik", "Kennwerte der Verteilung:", "Lagemaße:", "- Mittelwert: Summe der Werte durch n", "- Median: der mittlere Wert",
    "Streuungsmaße:", "- Varianz: mittlere quadrierte Abweichung", "- Standardabweichung: Wurzel der Varianz"]);
  const V = "Varianz: mittlere quadrierte Abweichung";
  check("1d'. [COR-4] under the second child „Streuungsmaße:“ the parent „Kennwerte der Verteilung:“ still heads (SUBJECT passes), the sibling „Lagemaße:“ never",
    JSON.stringify((nearestHeading(V, kenn) ?? "").split("\n")) === JSON.stringify(["Streuungsmaße", "Kennwerte der Verteilung"]) && passes("Kennwerte der Verteilung", V, kenn) && drops("Lagemaße", V, kenn, "lagemasse"),
    [nearestHeading(V, kenn), slots("Lagemaße", V, kenn)]);

  const roman = page(["Lagemaße", "I.", "Klassische Maße", "- Mittelwert der Werte", "- Summe durch n", "II.", "Robuste Maße", "- Median der Werte",
    "- unempfindlich gegen Ausreißer"]);
  const inline = page(["Lagemaße", "II. Robuste Maße", "- Median der Werte", "- unempfindlich gegen Ausreißer"]);
  const R = "unempfindlich gegen Ausreißer";
  check("1e. a Roman „II.“ over „Robuste Maße“ and bullets: SUBJECT „Robuste Maße“ passes; section I's „Klassische Maße“ drops",
    passes("Robuste Maße", R, roman) && drops("Klassische Maße", R, roman, "klassische"), [nearestHeading(R, roman), slots("Klassische Maße", R, roman)]);
  check("1f. …and „II. Robuste Maße“ on one line over the bullets heads them (HEAD: no heading, dropped)",
    nearestHeading(R, inline) === "II. Robuste Maße" && passes("Robuste Maße", R, inline), nearestHeading(R, inline));

  const paren = page(["Kennwerte", "Mittelwert (arithmetisches Mittel)", "- Summe der Werte durch n", "- Berechnung: Summe der Werte geteilt durch ihre Anzahl",
    "- empfindlich für Ausreißer", "Median (Zentralwert)", "- teilt die geordnete Reihe in zwei Hälften", "- robust gegen Ausreißer"]);
  const M = "teilt die geordnete Reihe in zwei Hälften";
  check("1g. a heading with a closing parenthetical after a complete bullet („- empfindlich für Ausreißer“) heads the run below it: SUBJECT „Median“ passes (HEAD: read as that bullet's rest, heading „Mittelwert (…)“, dropped)",
    nearestHeading(M, paren) === "Median (Zentralwert)" && passes("Median", M, paren), nearestHeading(M, paren));
  check("1h. …and the previous block's head never heads it: SUBJECT „Mittelwert“ drops (HEAD: it passed)", drops("Mittelwert", M, paren, "mittelwert"), slots("Mittelwert", M, paren));
  const mid = "Summe der Werte geteilt durch ihre Anzahl";
  check("1i. an anchor mid-line on a bullet („- Berechnung: …“) climbs too: SUBJECT „Mittelwert“ passes (HEAD: no heading, dropped)",
    nearestHeading(mid, paren) === "Mittelwert (arithmetisches Mittel)" && passes("Mittelwert", mid, paren), nearestHeading(mid, paren));

  const ten = page(["Testverfahren", "Zwölf Verfahren der Inferenzstatistik:", ...["t-Test", "Welch-Test", "Mann-Whitney-Test", "Wilcoxon-Test", "Varianzanalyse",
    "Kruskal-Wallis-Test", "Chi-Quadrat-Test", "Fisher-Test", "Korrelationstest", "Regressionstest", "Binomialtest", "Vorzeichentest"].map((t, i) => `${i + 1}. ${t}`)]);
  check("1j. past the walk's 8 lines: the twelfth numbered item still reaches „Zwölf Verfahren der Inferenzstatistik:“ (HEAD: no heading); the third as before",
    nearestHeading("Vorzeichentest", ten) === "Zwölf Verfahren der Inferenzstatistik" && nearestHeading("Mann-Whitney-Test", ten) === "Zwölf Verfahren der Inferenzstatistik",
    [nearestHeading("Vorzeichentest", ten), nearestHeading("Mann-Whitney-Test", ten)]);

  const wrapped = page(["Boxplot", "Robuste Kennwerte", "- Median bleibt bei schiefen", "Verteilungen", "stabil", "- Quartile teilen die Box"]);
  const hyp = page(["Hypothesen", "Hypothese: vorläufige/vermutete", "Antworten auf Forschungsfragen", "§ verbinden Theorie und Empirie", "§ sind widerlegbar"]);
  check("1k. never a wrapped rest: „Verteilungen“ under „- Median bleibt bei schiefen“ (the label above it heads), „Antworten auf …“ under „… vorläufige/vermutete“",
    nearestHeading("Quartile teilen die Box", wrapped) === "Robuste Kennwerte" && nearestHeading("sind widerlegbar", hyp) !== "Antworten auf Forschungsfragen",
    [nearestHeading("Quartile teilen die Box", wrapped), nearestHeading("sind widerlegbar", hyp)]);
  // Run 9's p17 shape: „Lebensdauer: 120 Tage“ is a statement among bullets, the bullets below it on another matter; run 11's p23: a table.
  const value = page(["Stichprobe", "Aufgabe: Daten beschreiben", "- 30 Personen befragt", "- empfindlich für fehlende Werte", "Erhebungsdauer: 120 Tage",
    "- wichtigster Kennwert: der Median", "- streut um den Wert 4"]);
  const table = page(["Forschungsprozess", "Schritt | Inhalt", "1. Schritt | Hypothese aufstellen", "2. Schritt | Variablen operationalisieren", "3. Schritt | Daten erheben"]);
  check("1l. never a „X: value“ line over bullets („Erhebungsdauer: 120 Tage“ over the median's bullets) nor a table's header row over a row's member anchor",
    !(nearestHeading("wichtigster Kennwert: der Median", value) ?? "").includes("Erhebungsdauer") && nearestHeading("Schritt | Daten erheben", table) === null,
    [nearestHeading("wichtigster Kennwert: der Median", value), nearestHeading("Schritt | Daten erheben", table)]);
  const read = page(["Boxplot", "Robuste Kennwerte:", "- Median der Daten", IMAGE_TEXT_MARK, "- Quartile teilen die Box", "- Whisker bis 1,5 IQR"]);
  check("1m. a transcript's floor is never passed: a bullet read from the picture gets no label of the page's own text; its SUBJECT „Robuste Kennwerte“ drops",
    nearestHeading("Whisker bis 1,5 IQR", read) === null && drops("Robuste Kennwerte", "Whisker bis 1,5 IQR", read, "robuste"), nearestHeading("Whisker bis 1,5 IQR", read));
  const chain = page(["Kennwerte II.", "Kennwerte:", "Lage:", "- Mittelwert", "- Median"]);
  const bracket = page(["Datensatz", "Kennwerte der Stichprobe:", "Fallzahl", "Lagemaße (siehe nächste Folie:", "Mittelwert, Median,", "Modus)"]);
  check("1n. a parent lead-in stays in the chain: „Kennwerte:“ directly over „Lage:“, and over a bracketed item ending „(siehe nächste Folie:“ (no sibling)",
    nearestHeading("Median", chain) === "Lage\nKennwerte" && (nearestHeading("Mittelwert, Median, Modus)", bracket) ?? "").split("\n").includes("Kennwerte der Stichprobe"),
    [nearestHeading("Median", chain), nearestHeading("Mittelwert, Median, Modus)", bracket)]);
}

// 2. The section line
console.log("X7: the nearest section line heads its block (P9h5b)");
{
  const robust = page(["Schätzverfahren", "II.", "Klassische Schätzer (parametrische Verfahren)", "Setzen eine Normalverteilung voraus", "III.",
    "Robuste Schätzer (resistente Verfahren)", "Schätzen Lage und Streuung trotz Ausreißern", "Stützen sich auf Ränge statt auf Werte,", "auch bei schiefen Verteilungen",
    "Effizienz etwas geringer als beim Mittelwert", "Beispiele: Median, getrimmtes Mittel", "Kein Einfluss einzelner Extremwerte",
    "Häufig in der klinischen Forschung mit kleinen Stichproben"]);
  const H = "Häufig in der klinischen Forschung mit kleinen Stichproben";
  check("2a. „III.“ ⏎ its name heads a line nine lines below, past the label-shaped item „Kein Einfluss einzelner Extremwerte“: SUBJECT „Robuste Schätzer“ passes (HEAD: that item only, dropped)",
    (nearestHeading(H, robust) ?? "").split("\n").pop() === "Robuste Schätzer (resistente Verfahren)" && passes("Robuste Schätzer", H, robust), nearestHeading(H, robust));
  check("2b. …the previous section's name never heads it: SUBJECT „Klassische Schätzer“ drops", drops("Klassische Schätzer", H, robust, "klassische"), slots("Klassische Schätzer", H, robust));
  check("2c. …never the anchor's own section name: the name line gets no section line (nor section II's)",
    !(nearestHeading("Robuste Schätzer (resistente Verfahren)", robust) ?? "").includes("Schätzer"), nearestHeading("Robuste Schätzer (resistente Verfahren)", robust));
  const wrappedName = page(["Schätzverfahren", "IV.", "Verfahren für kleine Stichproben und", "ungleiche Varianzen (Welch-Korrektur)", "Korrigieren die Freiheitsgrade nach unten"]);
  check("2d. a name wrapped over two lines (its first ends on „und“) is read whole",
    (nearestHeading("Korrigieren die Freiheitsgrade nach unten", wrappedName) ?? "").split("\n").includes("Verfahren für kleine Stichproben und ungleiche Varianzen (Welch-Korrektur)"),
    nearestHeading("Korrigieren die Freiheitsgrade nach unten", wrappedName));
}

// 3. Through the reduce
console.log("X7 through reduceBuild (P9h5b)");
{
  const lines = ["Mittelwertvergleiche", "t-Test:", "- vergleicht zwei Mittelwerte", "- setzt gleiche Varianzen voraus",
    "Ungleiche Varianzen treten häufig bei kleinen Stichproben auf", "Welch-Test :", "- korrigiert die Freiheitsgrade", "- keine gleichen Varianzen nötig"];
  const p: KnowledgePage = { sourceId: "s1", page: 12, text: lines.join("\n"), tableText: "", figureHeavy: false, textless: false, title: "Mittelwertvergleiche",
    words: lines.join(" ").split(/\s+/).length };
  const unit = (id: string, key: string, name: string): BuildUnit => ({ id, key, name, kind: "Method", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "s1",
    pageFrom: 12, pageTo: 12, inCall: true });
  const f = (key: string, u: string, subject: string): BuilderFactReply => ({ key, unit: u, facet: "strengths", type: "property", tier: "T2", subject, relation: ":",
    value: "keine gleichen Varianzen nötig", qualifier: "-", direction: "none", system: "-", set: "", pos: "-", alsoCalled: "-", page: 12, anchor: "„keine gleichen Varianzen nötig“" });
  const red = reduceBuild({ facts: [f("F1", "U1", "Welch-Test"), f("F2", "U2", "t-Test")], sets: [], contrasts: [], procs: [], newUnits: [], statuses: [] },
    { mode: "units", units: [unit("u1", "U1", "Welch-Test"), unit("u2", "U2", "t-Test")], pages: [p], names: nameLexicon([p]), existing: [],
      caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perBuilderCall: 60, perUnit: 40 }) });
  const by = (k: string) => red.facts.find((x) => x.key === k);
  const tTest = slots("t-Test", "keine gleichen Varianzen nötig", p);
  check("3a. the Welch-Test property is anchored for the verifier (risk, subject_from_heading); the same line as a t-Test fact too, soft slot_word_missing:subject:t-test (2026-11-06: the verifier's; HEAD: the reverse)",
    by("F1")?.status === "anchored" && !!by("F1")?.risk && (by("F1")?.note ?? "").includes("subject_from_heading")
    && by("F2")?.status === "anchored" && !!by("F2")?.risk && by("F2")?.note === "slot_word_missing" && tTest.soft && tTest.codes.includes("slot_word_missing:subject:t-test"),
    [red.facts.map((x) => [x.key, x.status, x.note, x.risk]), tTest]);
}

// 4. Must 4: run 11's p11 shape
console.log("Must 4: a label over its bullet and the bracketed set name (P9h5b, run 11's p11 shape)");
{
  const lines = ["Statistik in der Praxis", "Seit 1990 in der Studienordnung: Lehre in der", "angewandten Statistik und Methodenlehre",
    "Zwei Programme der Lehre (Statistiksoftware)", "- SPSS und Statistik", "- R und Statistik (seit 1993)", "=> Überschneidungen der Programme", "Konkurrenz?",
    "- Kommerzielle Anbieter (Lizenzen mit Wartung)", "International", "- R ist Standard der Forschung"];
  const p11 = page(lines);
  const members = ["SPSS und Statistik", "R und Statistik (seit 1993)"].map((m) => ({ anchor: m, subject: m.replace(/\s*\(.*$/, ""), page: { ...p11, tableText: "" } }));
  check("4a. the anchor across „International“ and its bullet keeps no section (P9h4: „Konkurrenz?“); the bullet's heading is now its label",
    sectionOf("International - R ist Standard der Forschung", p11) === null && nearestHeading("R ist Standard der Forschung", p11) === "International",
    [sectionOf("International - R ist Standard der Forschung", p11), nearestHeading("R ist Standard der Forschung", p11)]);
  check("4b. the bracketed set name holds whole; an unprinted NAME falls back to the label over the members (HEAD: the unit name), never to a member line",
    printedSetName("Zwei Programme der Lehre (Statistiksoftware)", members, "Statistik in der Praxis") === "Zwei Programme der Lehre (Statistiksoftware)"
    && printedSetName("Programmliste", members, "Statistik in der Praxis") === "Zwei Programme der Lehre (Statistiksoftware)",
    [printedSetName("Zwei Programme der Lehre (Statistiksoftware)", members, "Statistik in der Praxis"), printedSetName("Programmliste", members, "Statistik in der Praxis")]);
  const semester = page(["Aufbau des Moduls", "In diesem Semester", "§ Vorlesung Statistik I", "§ Abschluss: Klausur", "Im nächsten Semester", "§ Vorlesung Statistik II",
    "§ Übung Statistik II"]);
  const next = ["Vorlesung Statistik II", "Übung Statistik II"].map((m) => ({ anchor: m, subject: m, page: { ...semester, tableText: "" } }));
  check("4c. …and never to the previous block's member („§ Abschluss: Klausur“, HEAD's fallback): „Im nächsten Semester“",
    printedSetName("Veranstaltungen", next, "Aufbau des Moduls") === "Im nächsten Semester", printedSetName("Veranstaltungen", next, "Aufbau des Moduls"));
}

// 5. Must 5: run 11's p8/p32 shape
console.log("Must 5: a label printed in two transcripts (P9h5b, run 11's p8/p32 shape)");
{
  const pic = (n: number): KnowledgePage => ({ sourceId: "s1", page: n, text: "Kennwerte", tableText: "", figureHeavy: true, textless: false, title: "Kennwerte", words: 1 });
  const txt = (n: number, lines: string[]): KnowledgePage => ({ sourceId: "s1", page: n, text: lines.join("\n"), tableText: "", figureHeavy: false, textless: false, title: lines[0],
    words: lines.join(" ").split(/\s+/).length });
  const deck = applyTranscripts([pic(8), ...[9, 10, 29, 30, 31].map((n) => txt(n, [`Folie ${n}`, "Text ohne die Kennwerte"])), pic(32),
    txt(37, ["Verteilungsform", "IV.", "Schiefe und Wölbung der Verteilung (Kurtosis)"])], [
    { sourceId: "s1", page: 8, lines: ["Lage", "Median der Werte (robust)", "Streuung", "Varianz der Werte", "Form", "Schiefe und", "Wölbung der Verteilung (Kurtosis)"] },
    { sourceId: "s1", page: 32, lines: ["I) Lage", "Median der Werte (robust)", "II) Streuung", "Varianz der Werte", "IV) Form", "Schiefe und Wölbung der", "Verteilung (Kurtosis)"] },
  ]);
  const at = (anchor: string, cited: number) => {
    const r = locateAnchorOrMiss(anchor, deck, { sourceId: "s1", page: cited });
    return "miss" in r ? `miss:${r.miss}` : `p${r.page}${r.fromImage ? ":img" : ""}`;
  };
  const IV = "Schiefe und Wölbung der Verteilung (Kurtosis)";
  check("5a. group IV's label stays on its cited transcript page, p8 and p32 alike — never p37's text line (P9h4: p37)",
    at(IV, 8) === "p8:img" && at(IV, 32) === "p32:img", [at(IV, 8), at(IV, 32)]);
  check("5b. of several pages beyond the cited one the nearest wins: cited 30 (a range 30–32) → p32, not p8 (HEAD: p8, the first in page order); cited 10 → p8",
    at("Median der Werte (robust)", 30) === "p32:img" && at("Median der Werte (robust)", 10) === "p8:img",
    [at("Median der Werte (robust)", 30), at("Median der Werte (robust)", 10)]);
}

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed (P9h5b X7, Musts 4 and 5)`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (P9h5b: the heading climb, section lines, run 11's p11, p8 and p32)");
