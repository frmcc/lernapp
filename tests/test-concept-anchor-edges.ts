// @suite conceptanchor
/**
 * Konzept-Lernen team engine — the edges of source binding by code (book §5.2.2, P4 review),
 * statistics fixtures only. Second file of `npm run test:conceptanchor`. Pins:
 *   1. comparisons are tokens („≠“ is no „=“, „<“ no „>“), a statistic's bar or hat is kept (x̄ is
 *      no x), Σ is no σ — and a fact that flips or drops one fails its slot checks;
 *   2. a match below `exact` is the page's words: on word edges (Varianz is not inside Kovarianz,
 *      abhängig not inside unabhängig) with the anchor's numbers, signs and operators; a page
 *      break is cut on whole words; a typo in an everyday word with „us“/„ur“ inside is forgiven;
 *   3. a fact may neither add, flip nor drop the anchor's direction; a verifier's quote obeys the
 *      same rules; a figure's stitched labels are fragments, a bullet on a picture slide is not;
 *   4. a pdf-lib statistics deck through extraction, anchors and slot checks;
 *   5. P6b (the first Abo preview's losses): SUBJECT from a label line, a lead-in bullet or the
 *      title's plural; table anchors cell by cell (a wrapped cell, any column order, a column
 *      header, the second table's own header, a cell's final period) and what still fails — two
 *      data rows read as one, a phrase cut from inside its cell, two pieces of one cell, a
 *      qualifier ending the wrapped piece above, a headerless first row as header, a label over an
 *      anchor with its own subject (a missing slot word: anchored + risk since 2026-11-06); the real run's rejected facts through `reduceBuild`
 *      (tests/concept-realrun-fixtures.ts). The second run's (P9b): tests/test-concept-anchor-lines.ts.
 */
// SECTIONS (grep "^// §"):
//   §1 comparisons and signs · §2 word edges and page breaks · §3 direction, quotes, figures · §4 a generated deck
//   §5 headings, labels, table cells, the real run
import { PDFDocument, StandardFonts } from "pdf-lib";
import { strToU8, zlibSync } from "fflate";
import {
  ANCHOR_MIN_WORDS, checkSlots, fragmentAnchor, framedAnchor, locateAnchor, nameLexicon, nearestHeading, quoteOnPage, type PageText, type SlotContext,
} from "../src/lib/concepts/concept-anchor";
import type { FactDraft } from "../src/lib/concepts/concept-facts";
import { hasContrastMorpheme, normalizeDe, signalKey, skeletonSpans, tokensOf } from "../src/lib/concepts/concept-normalize";
import { extractSourcePages } from "../src/lib/concepts/concept-pages";
import { MID_CELL_MIN_WORDS, cellRowHit, continuesRow, regionHeader, tableRegions } from "../src/lib/concepts/concept-anchor-cells";
import { coverOf, coveredAsLabel } from "../src/lib/concepts/concept-cover";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { factCapsOf, type BuildUnit, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { REALRUN_CASES, REALRUN_PAGES, REALRUN_UNITS } from "./concept-realrun-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const N = (s: string) => normalizeDe(s);
const pg = (page: number, text: string, tableText = ""): PageText => ({ sourceId: "s1", page, text, tableText, figureHeavy: false, textless: false });
const hit = (page: number, level: string) => ({ sourceId: "s1", page, level, ambiguous: false });
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system">;
const fact = (subject: string, relation: string, value: string, direction: Slots["direction"] = "none"): Slots =>
  ({ subject, relation, value, qualifier: "-", direction, system: null });
const NONE = nameLexicon([]);
const run = (f: Slots, anchor: string, over: Partial<SlotContext> = {}) => checkSlots(f, anchor, { names: NONE, pageText: "", pageTitle: "", heading: null, ...over });
const codes = (f: Slots, anchor: string) => run(f, anchor).reasons.map((x) => `${x.code}${x.detail ? `:${x.detail}` : ""}`);

// §1 comparisons and signs
console.log("comparisons and signs");
{
  const rows: [string, string][] = [
    ["H1: μ1 ≠ μ2", "h1: mu1 != mu2"], ["p ≤ .05 und p ≥ .01", "p <= 0.05 und p >= 0.01"], ["p ≮ .05", "p >= 0.05"],
    ["x̄ = 4,2 und ŷ", "xquer = 4.2 und ydach"], ["Schätzer σ̂ und ê", "schaetzer sigmadach und e"], ["Σ x und σ", "summe x und sigma"],
    ["A → B, x => y, p<.05", "a -> b, x => y, p < 0.05"], ["r < -0,5", "r < -0.5"], ["a <- b", "a <- b"],
  ];
  const off = rows.filter(([s, want]) => N(s) !== want || N(N(s)) !== N(s));
  check("normalizeDe: comparison signs as tokens, bars and hats kept, Σ ≠ σ, arrows untouched; idempotent", !off.length, off.map(([s]) => [s, N(s)]));
  check("tokensOf keeps the operators, never an arrow", eq(tokensOf(N("p < .05, p ≥ .05, r ≠ 0, A -> B")), ["p", "<", "0.05", "p", ">=", "0.05", "r", "!=", "0", "a", "b"]));
  check("signalKey: spacing is no signal, the operator is", signalKey(N("p < .05")) === signalKey(N("p<0,05")) && signalKey(N("p < .05")) !== signalKey(N("p > .05")));
  const H0 = "H0 wird verworfen bei p < .05";
  check("a faithful comparison passes, code-teachable", run(fact("H0", "wird verworfen bei", "p < .05"), H0).teachableByCode);
  check("comparison_mismatch: a flipped operator, ≥ for ≤, = for ≠, > for <",
    eq(codes(fact("H0", "wird verworfen bei", "p > .05"), H0), ["comparison_mismatch:p > 0.05≠p < 0.05", "comparison_mismatch:none≠p < 0.05"])
    && codes(fact("H0", "wird verworfen bei", "p ≥ 0,05"), "H0 wird verworfen bei p ≤ .05").includes("comparison_mismatch:p >= 0.05≠p <= 0.05")
    && eq(codes(fact("H1", ":", "μ1 = μ2"), "H1: μ1 ≠ μ2"), ["comparison_mismatch:none≠mu1 != mu2"])
    && codes(fact("großer Effekt", ":", "d > 0,8"), "großer Effekt bei d < 0,8").includes("comparison_mismatch:d > 0.8≠d < 0.8"));
  check("x̄ is no x (and back)", eq(codes(fact("Mittelwert", ":", "x"), "Mittelwert: x̄"), ["slot_word_missing:value:x"])
    && eq(codes(fact("Mittelwert", ":", "x̄"), "Mittelwert: x"), ["slot_word_missing:value:xquer"]));
  const G = "H0: μ1 = μ2 für beide Gruppen des Tests";
  check("locateAnchor: a „≠“ anchor is not found on an „=“ page; the „=“ anchor is", locateAnchor("μ1 ≠ μ2 für beide Gruppen des Tests", [pg(1, G)], { page: 1 }) === null
    && eq(locateAnchor("μ1 = μ2 für beide Gruppen des Tests", [pg(1, G)], { page: 1 }), hit(1, "exact")));
  const R = "Die Korrelation beträgt r = -.30 in der Stichprobe";
  check("a skeleton keeps the minus sign and the operator", locateAnchor("Die Korrelation beträgt r = .30 in der Stichprobe", [pg(1, R)], { page: 1 }) === null
    && eq(locateAnchor("Die Korrelation beträgt r = -,30 (in der Stichprobe)", [pg(1, R)], { page: 1 }), hit(1, "skeleton"))
    && locateAnchor("H0 wird verworfen, wenn p < .05 gilt", [pg(1, "H0 wird verworfen, wenn p > .05 gilt")], { page: 1 }) === null);
}

// §2 word edges and page breaks
console.log("word edges and page breaks");
{
  check("skeletonSpans stand on word edges", skeletonSpans(N("die unabhängige Variable"), "abhaengigevariable").length === 0
    && eq(skeletonSpans(N("die abhängige Variable!"), "abhaengigevariable"), ["abhaengige variable"]) && skeletonSpans(N("Kovarianz"), "varianz").length === 0);
  const UV = pg(1, "Versuchsplanung\n- Unabhängige Variable: wird vom Versuchsleiter systematisch manipuliert");
  check("a minimal pair is not the slide: abhängig/unabhängig; the true anchor still found as a skeleton",
    locateAnchor("Abhängige Variable: wird vom Versuchsleiter systematisch manipuliert", [UV], { page: 1 }) === null
    && eq(locateAnchor("Unabhängige Variable - wird vom Versuchsleiter systematisch manipuliert", [UV], { page: 1 }), hit(1, "skeleton")));
  check("Varianz is not found where the slide says Kovarianz (exact, skeleton, fuzzy)",
    locateAnchor("Varianz ist ein unstandardisiertes Maß (für den Zusammenhang)", [pg(1, "Die Kovarianz ist ein unstandardisiertes Maß für den Zusammenhang")], { page: 1 }) === null);
  const T = "Kennwert | s² | Wert\nKovarianz der Werte | s² | 1,69";
  check("table_row on word edges: „Varianz der Werte“ is no row of „Kovarianz der Werte“", locateAnchor("Varianz der Werte s² 1,69", [pg(1, "", T)], { page: 1 }) === null
    && eq(locateAnchor("Kovarianz der Werte s² 1,69", [pg(1, "", T)], { page: 1 }), { sourceId: "s1", page: 1, level: "table_row", row: 1, ambiguous: false }));
  const p1 = pg(1, "Zusammenhangsmaße\n- Die Kovarianz ist ein unstandardisiertes Maß des linearen Zusammenhangs");
  const p2 = pg(2, "Korrelationskoeffizient nach Pearson standardisiert die Kovarianz");
  check("a page break is cut on whole words: the tail „…kovarianz ist“ holds no „Varianz ist“",
    locateAnchor("Varianz ist ein unstandardisiertes Maß des linearen Zusammenhangs", [p1, p2], { page: 1 }) === null);
  const p3 = pg(3, "Einleitung zur Streuung und weiteren Kennwerten der deskriptiven Statistik");
  const p4 = pg(4, "Varianzanalyse prüft Mittelwertsunterschiede zwischen mehreren Gruppen");
  check("…and the head of the next page too; a true straddle is found on the first page",
    locateAnchor("Kennwerten der deskriptiven Statistik Varianz", [p3, p4], { page: 3 }) === null
    && eq(locateAnchor("der deskriptiven Statistik Varianzanalyse prüft", [p3, p4], { page: 3 }), hit(3, "exact")));
  check("a short contrast morpheme counts only as a whole token or hyphen part",
    ["ausreisser", "beeinflussen", "wurzel", "struktur", "durch", "zusammenhang", "kurve", "modus"].every((w) => !hasContrastMorpheme(w))
    && ["cs-us-intervall", "ucs", "kovarianz", "einseitig"].every(hasContrastMorpheme));
  check("so a typo in such a word is forgiven (fuzzy), one in a contrast word is not",
    locateAnchor("Ausreißr beeinflussen den Mittelwert stärker als den Median", [pg(1, "Ausreißer beeinflussen den Mittelwert stärker als den Median")], { page: 1 })?.level === "fuzzy"
    && locateAnchor("Die Kovarianz misst den linearen Zusammenhang zweier Variablen", [pg(1, "Die Kowarianz misst den linearen Zusammenhang zweier Variablen")], { page: 1 }) === null);
}

// §3 direction, quotes, figures
console.log("direction, quotes, figures");
{
  const V = "Die Varianz steigt mit der Streuung der Werte";
  check("direction_mismatch when a fact drops the anchor's direction; kept in RELATION or DIRECTION it passes",
    eq(codes(fact("Varianz", ":", "Streuung der Werte"), V), ["direction_mismatch:none≠up"]) && run(fact("Varianz", "steigt mit", "Streuung der Werte"), V).teachableByCode
    && run(fact("Varianz", ":", "Streuung der Werte", "up"), V).teachableByCode && codes(fact("Varianz", "sinkt mit", "Streuung der Werte"), V).includes("direction_mismatch:down≠up"));
  const page = pg(1, "Versuchsplanung\n- Unabhängige Variable: wird vom Versuchsleiter systematisch manipuliert", "Verfahren | Reliabilität\nRetest | ,85");
  check("quoteOnPage: exact on word boundaries, skeleton on word edges, a table row with its raw text",
    eq(quoteOnPage("Unabhängige Variable: wird vom Versuchsleiter", page), { level: "exact", row: null })
    && eq(quoteOnPage("Unabhängige Variable - wird vom Versuchsleiter", page), { level: "skeleton", row: null })
    && eq(quoteOnPage("Retest | ,85", page), { level: "exact", row: "Retest | ,85" }));
  check("quoteOnPage: never a minimal pair, another number, or a short quote with other punctuation",
    quoteOnPage("Abhängige Variable: wird vom Versuchsleiter", page) === null && quoteOnPage("Retest ,58", page) === null && quoteOnPage("Retest: ,85", page) === null);
  const fig = { title: "Streudiagramm", text: "Streudiagramm\nAlter\nPunkte\nr = 0,82\n- Die Punkte streuen um die Gerade" };
  check("fragmentAnchor: a figure's labels yes; a bullet, or an anchor not on the page, no", fragmentAnchor("Alter Punkte", fig)
    && !fragmentAnchor("Die Punkte streuen um die Gerade", fig) && !fragmentAnchor("Varianz der Werte", fig));
}

// §5 headings, labels, table cells, the real run
console.log("headings, labels, table cells (P6b)");
{
  const slide = { title: "Streuungsmaße", text: ["Streuungsmaße", "Beide Maße beschreiben die Streuung.", "Varianz",
    "misst die mittlere quadrierte Abweichung vom Mittelwert.", "Standardabweichung", "ist die Wurzel aus der Varianz.", "- Spannweite, Formel 1:",
    "„Maximum minus Minimum der Werte“", "- Der Median ist robust gegen", "Ausreißer", "Der Mittelwert reagiert empfindlich auf Extremwerte."].join("\n") };
  const ctx = (anchor: string): SlotContext => ({ names: NONE, pageText: slide.text, pageTitle: slide.title, heading: nearestHeading(anchor, slide) });
  const V = "misst die mittlere quadrierte Abweichung vom Mittelwert.", S = "ist die Wurzel aus der Varianz.", W = "Maximum minus Minimum der Werte";
  const M = "Der Mittelwert reagiert empfindlich auf Extremwerte.";
  check("nearestHeading: a label line right above an anchor that starts its line; a lead-in bullet; not mid-line, not a run-on line",
    nearestHeading(V, slide) === "Varianz" && nearestHeading(S, slide) === "Standardabweichung" && nearestHeading(W, slide) === "Spannweite, Formel 1"
    && nearestHeading("quadrierte Abweichung vom Mittelwert", slide) === null && nearestHeading(M, slide) !== "Ausreißer",
    [nearestHeading(V, slide), nearestHeading(S, slide), nearestHeading(W, slide), nearestHeading(M, slide)]);
  const fromLabel = checkSlots(fact("Varianz", "misst", "die mittlere quadrierte Abweichung vom Mittelwert"), V, ctx(V));
  const fromLead = checkSlots(fact("Spannweite, Formel 1", ":", W), W, ctx(W));
  const why = (r: ReturnType<typeof checkSlots>) => r.reasons.map((x) => `${x.code}:${x.detail}`);
  /** ok but never code-teachable: a missing slot word is soft (2026-11-06). */
  const soft = (r: ReturnType<typeof checkSlots>) => r.ok && !r.teachableByCode;
  const absolute = checkSlots(fact("Varianz", "misst", "die mittlere absolute Abweichung vom Mittelwert"), V, ctx(V));
  check("SUBJECT from the label or the lead-in (its number too) → subjectFrom title; the other slots still from the anchor, a missing word soft (2026-11-06: the verifier's)",
    fromLabel.ok && fromLabel.subjectFrom === "title" && fromLead.ok && fromLead.subjectFrom === "title"
    && eq(codes(fact("Varianz", "misst", "die mittlere absolute Abweichung vom Mittelwert"), V), ["slot_word_missing:subject:varianz", "slot_word_missing:value:absolute"])
    && eq(why(absolute), ["slot_word_missing:value:absolute", "subject_from_heading:varianz"]) && soft(absolute) && absolute.subjectFrom === "title",
    [fromLabel.reasons, fromLead.reasons, absolute]);
  const neighbour = checkSlots(fact("Standardabweichung", "misst", "die mittlere quadrierte Abweichung vom Mittelwert"), V, ctx(V));
  const runOn = checkSlots(fact("Ausreißer", "-", "Der Mittelwert reagiert empfindlich auf Extremwerte"), M, ctx(M));
  check("…never the neighbour's label, another version's number, or a run-on line's word: their SUBJECT word is missing, soft (2026-11-06: the verifier's)",
    eq(why(neighbour), ["slot_word_missing:subject:standardabweichung"]) && neighbour.subjectFrom === "anchor" && soft(neighbour)
    && eq(checkSlots(fact("Spannweite, Formel 2", ":", W), W, ctx(W)).reasons.map((r) => r.code), ["number_missing"])
    && eq(why(runOn), ["slot_word_missing:subject:ausreisser"]) && runOn.subjectFrom === "anchor" && soft(runOn), [neighbour, runOn]);
  check("coveredAsLabel: a short word under its plural or case ending, not under another word",
    coveredAsLabel("norm", coverOf(N("Maße – Tests – Normen"))) && coveredAsLabel("test", coverOf(N("Tests"))) && coveredAsLabel("tests", coverOf(N("Test")))
    && !coveredAsLabel("norm", coverOf(N("normal"))) && !coveredAsLabel("wert", coverOf(N("Werk"))));

  const rows = ["Maß | Formel | Einheit", "Mittlere | Summe der Beträge der | wie die Werte", "absolute Abweichung | Abweichungen durch n",
    "Varianz | Summe der quadrierten | quadriert", " | Abweichungen durch n − 1", "Median | meist robust gegen Ausreißer | wie die Werte"];
  const tp = pg(7, ["Kennwerte der Streuung", ...rows, "Beide Tabellen nach Bortz.", "Stichprobe | Symbol", "Mittelwert | x̄", "Varianz | s²"].join("\n"),
    [...rows, "Stichprobe | Symbol", "Mittelwert | x̄", "Varianz | s²"].join("\n"));
  const at = (anchor: string) => locateAnchor(anchor, [tp], { page: 7 });
  const MAD = "Mittlere absolute Abweichung | Summe der Beträge der Abweichungen durch n";
  check("tableRegions: two tables on one slide stand apart", eq(tableRegions(tp.text, tp.tableText), [[0, 1, 2, 3, 4, 5], [6, 7, 8]]));
  check("a cell anchor: each segment verbatim in one (wrapped) cell of a row → table_row with the logical row",
    eq(at(MAD), { sourceId: "s1", page: 7, level: "table_row", row: 1, cells: "Mittlere absolute Abweichung | Summe der Beträge der Abweichungen durch n | wie die Werte", ambiguous: false }),
    at(MAD));
  check("…in any column order, a column header for its column, whole cells for a short anchor",
    at("wie die Werte | Mittlere absolute Abweichung")?.row === 1 && at("Einheit | quadriert")?.row === 3 && at("Varianz | quadriert")?.row === 3
    && at("Formel | Summe der quadrierten Abweichungen durch n − 1")?.row === 3 && at("Formel | quadriert") === null);
  check("the pieces of a wrapped cell quoted as segments of their own are read as one cell; never across rows",
    at("Mittlere | absolute Abweichung | Summe der Beträge der | Abweichungen durch n")?.cells === at(MAD)?.cells
    && at("Mittlere | absolute Abweichung | Summe der quadrierten") === null);
  check("not a cell anchor: a joined paraphrase, cells of two rows, of two tables, a cut qualifier, a paraphrased cell",
    at("Mittlere absolute Abweichung = Summe der Beträge der Abweichungen durch n") === null && at("Varianz | Summe der Beträge der Abweichungen durch n") === null
    && cellRowHit("Median | wie die Werte | Symbol", tp, false) === null && cellRowHit("Median | robust gegen Ausreißer", tp, false) === null
    && cellRowHit("Median | meist robust gegen Ausreißer", tp, false)?.row === 5 && at("Mittlere absolute Abweichung | Summe der absoluten Abweichungen durch n") === null);
  const hitMad = at(MAD);
  const viaCells = checkSlots(fact("Mittlere absolute Abweichung", ":", "Summe der Beträge der Abweichungen durch n"), MAD,
    { names: NONE, pageText: tp.text, pageTitle: "Kennwerte der Streuung", heading: null, tableText: tp.tableText, tableRow: hitMad?.cells });
  check("the slot checks read the logical row: a wrapped name passes, code-teachable", viaCells.ok && viaCells.teachableByCode, viaCells.reasons);
}

console.log("what a cell anchor or a label never proves (P6b review)");
{
  const kp = (n: number, title: string, lines: string[], rows: string[] = []): KnowledgePage =>
    ({ sourceId: "s1", page: n, title, text: [title, ...lines].join("\n"), tableText: rows.join("\n"), figureHeavy: false, textless: false, words: 60 });
  const table = (n: number, title: string, rows: string[], after: string[] = []) => kp(n, title, [...rows, ...after], rows);
  const unit: BuildUnit = { id: "u-lage", key: "U1", name: "Lagemaße", kind: "Construct", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "s1", pageFrom: 1, pageTo: 20, inCall: true };
  const caps = factCapsOf(20, { ...CONCEPT_POLICY.facts, t2PerLecture: 25, perBuilderCall: 40 });
  /** One builder fact through `reduceBuild`: its status, match and note. */
  const built = (page: KnowledgePage, subject: string, value: string, anchor: string, direction = "none") => {
    const r = reduceBuild({ facts: [{ key: "F1", unit: "U1", facet: "definition", type: "definition", tier: "T2", subject, relation: ":", value, qualifier: "-", direction,
      system: "-", set: "-", pos: "-", alsoCalled: "-", page: page.page, anchor }], sets: [], contrasts: [], procs: [], statuses: [], newUnits: [] },
    { mode: "units", units: [unit], pages: [page], names: nameLexicon([page]), existing: [], caps });
    const f = r.facts[0];
    return { status: f?.status, match: f?.match, note: f?.note ?? null, risk: f?.risk };
  };
  const at = (anchor: string, page: KnowledgePage) => locateAnchor(anchor, [page], { page: page.page });
  const dropped = (b: ReturnType<typeof built>) => b.status === "dropped";

  check("MID_CELL_MIN_WORDS is the prose anchor's minimum", MID_CELL_MIN_WORDS === ANCHOR_MIN_WORDS);
  const cells = (row: string) => row.split(" | ").map((c) => c.trim());
  check("continuesRow: a wrap (empty first cell, fewer cells) continues; a full data row, or two stacked numbers under a group label, never",
    continuesRow(cells("Varianz | Summe der quadrierten | quadriert"), cells(" | Abweichungen durch n − 1"))
    && continuesRow(cells("Mittlere | Summe der Beträge der | wie die Werte"), cells("absolute Abweichung | Abweichungen durch n"))
    && continuesRow(cells("Zentrale | typischer Wert [Lage] | Mittelwert, Median, | Spannweite"), cells("Tendenz |  | Modus."))
    && continuesRow(cells("Relative | Streuung bezogen auf den Mittelwert | | Varianz, absolute"), cells("Streuung |  |  | Abweichungen, Spannweite"))
    && !continuesRow(cells("Mittelwert | 4,2"), cells("Median | 3,1")) && !continuesRow(cells("Lage | Mittelwert | 4,2"), cells(" | Median | 3,1")));

  // Two data rows are never one wrapped row (review P6B-CELL-WRAP).
  const values = table(11, "Lagemaße", ["Kennwert | Wert", "Mittelwert | 4,2", "Median | 3,1", "Modus | 2,0"]);
  const words = table(12, "Lagemaße", ["Kennwert | Beschreibung", "Mittelwert | reagiert stark auf Ausreißer", "Median | ist robust gegen Ausreißer"]);
  const bare = table(13, "Streuungsmaße", ["Varianz | quadriert", "Standardabweichung | wie die Werte", "Spannweite | wie die Werte"]);
  check("a cell anchor never joins two data rows: another row's value is no fact (null, dropped)",
    at("Mittelwert | 4,2 3,1", values) === null && dropped(built(values, "Mittelwert", "3,1", "Mittelwert | 4,2 3,1"))
    && at("Mittelwert | Ausreißer ist robust gegen Ausreißer", words) === null && dropped(built(words, "Mittelwert", "ist robust gegen Ausreißer", "Mittelwert | Ausreißer ist robust gegen Ausreißer"))
    && at("Mittelwert | reagiert stark auf Ausreißer | ist robust gegen Ausreißer", words)?.level !== "table_row"
    && dropped(built(words, "Mittelwert", "ist robust gegen Ausreißer", "Mittelwert | reagiert stark auf Ausreißer | ist robust gegen Ausreißer")),
    [at("Mittelwert | 4,2 3,1", values), built(words, "Mittelwert", "ist robust gegen Ausreißer", "Mittelwert | reagiert stark auf Ausreißer | ist robust gegen Ausreißer")]);
  check("…nor does a table without a header row lend its first row as a column header (the first column's header never counts)",
    at("Varianz | Standardabweichung | wie die Werte", bare)?.level !== "table_row" && at("Standardabweichung | wie die Werte", bare) !== null,
    at("Varianz | Standardabweichung | wie die Werte", bare));

  // A segment cut out of its cell (review P6B-CELL-SUBPHRASE).
  const both = table(14, "Lagemaße", ["Kennwert | Eigenschaft", "Median | robust, der Mittelwert dagegen empfindlich gegen Ausreißer", "Modus | häufigster Wert der Verteilung"]);
  const effect = table(15, "Ausreißer", ["Fall | Wirkung", "Ausreißer | Varianz steigt, Mittelwert sinkt", "ohne Ausreißer | beide Maße stabil"]);
  check("a phrase cut from inside its cell (its own subject left behind) or two pieces of one cell reordered: null, dropped",
    at("Median | empfindlich gegen Ausreißer", both) === null && dropped(built(both, "Median", "empfindlich gegen Ausreißer", "Median | empfindlich gegen Ausreißer"))
    && at("Ausreißer | Mittelwert | Varianz steigt", effect) === null && dropped(built(effect, "Mittelwert", "steigt", "Ausreißer | Mittelwert | Varianz steigt", "up"))
    && at("Modus | Wert der Verteilung", both)?.level !== "table_row"
    && at("Median | der Mittelwert dagegen empfindlich gegen Ausreißer", both)?.level === "table_row" && at("Fall | Ausreißer | Varianz steigt, Mittelwert sinkt", effect)?.level !== "table_row");

  // A qualifier that ends the wrapped cell's piece on the row above (review P6B-CELL-QUAL-WRAP).
  const own = table(16, "Streuungsmaße", ["Maß | Beispiel", "Relative | Streuung bezogen auf den Mittelwert meist:", "Streuung | Variationskoeffizient"]);
  const wrapped = table(17, "Streuungsmaße", ["Maß | Beispiel | Einheit", "Relative | Streuung bezogen auf den Mittelwert meist: | ohne", "Streuung | Variationskoeffizient"]);
  const qualified = built(wrapped, "Relative Streuung", "Variationskoeffizient", "Relative Streuung | Streuung bezogen auf den Mittelwert meist: Variationskoeffizient");
  check("a segment after a qualifier that ends the piece above stays refused, in both layouts; the whole cell keeps the qualifier's check",
    at("Relative Streuung | Variationskoeffizient", own) === null && at("Relative Streuung | Variationskoeffizient", wrapped) === null
    && dropped(built(wrapped, "Relative Streuung", "Variationskoeffizient", "Relative Streuung | Variationskoeffizient"))
    && dropped(qualified) && (qualified.note ?? "").includes("qualifier_missing"), qualified);

  // A label above an anchor with its own subject (review P6B-LABEL-HEADING).
  const L = "Der Mittelwert reagiert empfindlich auf Ausreißer.";
  const labelled = kp(18, "Lagemaße im Vergleich", ["Median", L]);
  const twoCols = kp(19, "Lagemaße im Vergleich", ["Mittelwert", "Median", "Reagiert empfindlich auf Ausreißer."]);
  const labelSlots = checkSlots(fact("Median", ":", "empfindlich auf Ausreißer"), L,
    { names: nameLexicon([labelled]), pageText: labelled.text, pageTitle: labelled.title, heading: nearestHeading(L, labelled) });
  check("a label is no heading for an anchor that names its own subject (or opens with a capital): SUBJECT from the label is missing, anchored + risk (2026-11-06: the verifier's)",
    nearestHeading(L, labelled) === null && nearestHeading("Reagiert empfindlich auf Ausreißer.", twoCols) === null
    && eq(labelSlots.reasons.map((r) => `${r.code}:${r.detail}`), ["slot_word_missing:subject:median"]) && labelSlots.subjectFrom === "anchor" && !labelSlots.teachableByCode
    && eq(built(labelled, "Median", "empfindlich auf Ausreißer", L), { status: "anchored", match: "exact", note: "slot_word_missing", risk: true }),
    [labelSlots, built(labelled, "Median", "empfindlich auf Ausreißer", L)]);

  // The second table's own header (review P6B-TABLE-HEADER-REGION).
  const tables = ["Maß | Formel | Einheit", "Varianz | Summe der Quadrate | quadriert", "Spannweite | Maximum minus Minimum | wie die Werte",
    "Kennwert | Symbol der Stichprobe", "Mittelwert | x̄", "Varianz | s²"];
  const twoTables = kp(20, "Kennwerte", [...tables.slice(0, 3), "Beide Tabellen nach Bortz.", ...tables.slice(3)], tables);
  const second = built(twoTables, "Symbol der Varianz in der Stichprobe", "s²", "Symbol der Stichprobe | Varianz | s²");
  check("a column header of the slide's second table covers its own rows: the fact is anchored (table_row); the region header is that table's",
    second.status === "anchored" && second.match === "table_row" && regionHeader(twoTables, 5) === "Kennwert | Symbol der Stichprobe"
    && regionHeader(twoTables, 1) === "Maß | Formel | Einheit", second);

  // A short anchor's whole cells, trailing punctuation aside (review P6B-WHOLE-CELL-PUNCT).
  const dotted = table(21, "Streuungsmaße", ["Maß | Einheit | Formel", "Varianz | quadriert. | Summe durch n", "Spannweite | wie die Werte. | Maximum minus Minimum", "Median | wie die Werte. | Mitte"]);
  check("a 2–3-word cell anchor may drop a cell's final period; a part of a cell still fails",
    ["Varianz | quadriert", "quadriert | Varianz", "Einheit | quadriert", "Einheit | quadriert."].every((a) => at(a, dotted)?.level === "table_row")
    && at("Varianz | Summe", dotted) === null);
}

console.log("the first Abo preview's rejected facts (P6b regression)");
{
  const caps = factCapsOf(20, { ...CONCEPT_POLICY.facts, t2PerLecture: 25, perBuilderCall: 40 });
  const r = reduceBuild({ facts: REALRUN_CASES.map((c) => c.fact), sets: [], contrasts: [], procs: [], statuses: [], newUnits: [] },
    { mode: "units", units: REALRUN_UNITS, pages: REALRUN_PAGES, names: nameLexicon(REALRUN_PAGES), existing: [], caps });
  // "anchored" = no soft slot word either: since 2026-11-06 a lost title/label/lead-in cover is anchored + risk, never dropped.
  const off = REALRUN_CASES.map((c) => ({ c, f: r.facts.find((x) => x.key === c.fact.key) })).filter(({ c, f }) =>
    !f || (c.now === "anchored" ? f.status !== "anchored" || (f.note ?? "").split(",").includes("slot_word_missing")
      : f.status !== "dropped" || !(f.note ?? "").startsWith(c.now)));
  const passed = REALRUN_CASES.filter((c) => c.now === "anchored");
  check(`${passed.length} of ${REALRUN_CASES.length} now pass (title plural, label, lead-in, cells, whole short lines; no slot word missing); the rest still fail for their reason`,
    !off.length && passed.length === 9, off.map(({ c, f }) => `${c.fact.key} (${c.why}): ${f?.status} ${f?.note}`));
  const cells = r.facts.find((x) => x.key === "F9");
  check("the cell anchor is a table_row fact on its page", cells?.match === "table_row" && cells.anchorKind === "table_row" && cells.page === 3);
}

// §4 a generated deck: extraction → anchors → slot checks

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

async function endToEnd(): Promise<void> {
  console.log("extraction → anchors → slot checks");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const slides: { lines: string[]; picture?: [number, number, number, number]; labels?: [string, number, number][] }[] = [
    { lines: ["Streuungsmaße", "• Die Varianz misst die Streuung", "• Die Standardabweichung ist die Wurzel aus der Varianz"] },
    { lines: ["Signifikanz", "Mythos:", "• Ein kleines p beweist einen großen Effekt", "• Der Standardfehler sinkt meist mit wachsendem n (Welch, 1947)"] },
    { lines: ["Welch-Test", "Voraussetzungen:", "• normalverteilte Werte in beiden Gruppen", "• H0 verworfen -> Fehler 1. Art möglich"] },
    // a picture beside two bullets (the reviewer's SPEC-01 slide) and a figure with its labels
    { lines: ["Varianz", "• Die Varianz ist die mittlere quadrierte Abweichung", "• Sie wird in quadrierten Einheiten angegeben"], picture: [600, 150, 300, 200] },
    { lines: ["Streudiagramm"], picture: [150, 110, 520, 300], labels: [["r = 0,82", 700, 420], ["Punkte", 40, 300], ["Alter", 420, 70]] },
  ];
  const image = await doc.embedPng(png(60, 40));
  const chart = await doc.embedPng(png(80, 50));
  slides.forEach((s, k) => {
    const p = doc.addPage([960, 540]);
    p.drawText(s.lines[0], { x: 60, y: 470, size: 32, font });
    s.lines.slice(1).forEach((line, i) => p.drawText(line, { x: 60, y: 400 - 40 * i, size: 20, font }));
    if (s.picture) p.drawImage(k === 3 ? image : chart, { x: s.picture[0], y: s.picture[1], width: s.picture[2], height: s.picture[3] });
    for (const [text, x, y] of s.labels ?? []) p.drawText(text, { x, y, size: 14, font });
    p.drawText("Statistik I · WS 2026/27", { x: 40, y: 20, size: 10, font });
    p.drawText(`${k + 1} / ${slides.length}`, { x: 890, y: 20, size: 10, font });
  });
  const extract = await extractSourcePages({ name: "streuung.pdf", mimeType: "application/pdf", bytes: await doc.save() });
  const pages = extract.pages.map((p) => pg(p.page, p.text, p.tableText));
  const view = (n: number) => ({ text: pages[n - 1].text, title: extract.pages[n - 1].title });
  check("the deck reads as five slide pages", extract.layout === "slide" && pages.length === 5, extract.layout);
  const A = "Die Standardabweichung ist die Wurzel aus der Varianz";
  check("a bullet anchor found exactly, whatever was cited", eq(locateAnchor(A, pages, { page: 3 }), hit(1, "exact")));
  const names = nameLexicon(pages);
  const on = (n: number, anchor: string): SlotContext => ({ names, pageText: view(n).text, pageTitle: view(n).title, heading: nearestHeading(anchor, view(n)) });
  const B = "normalverteilte Werte in beiden Gruppen";
  const viaHeading = checkSlots(fact("Voraussetzungen", ":", B), B, on(3, B));
  check("names, heading, title from the extracted slides; subject from heading",
    names.names.has("welch") && on(3, B).heading === "Voraussetzungen" && viaHeading.ok && viaHeading.subjectFrom === "title", on(3, B));
  check("framing seen through the extracted lines", framedAnchor("Ein kleines p beweist einen großen Effekt", view(2)) && !framedAnchor(A, view(1)));
  const D = "Der Standardfehler sinkt meist mit wachsendem n";
  check("slot checks on extracted pages: qualifier, arrow",
    eq(checkSlots(fact("Standardfehler", "sinkt", "mit wachsendem n", "down"), D, on(2, D)).reasons.map((r) => r.code), ["qualifier_missing"])
    && checkSlots(fact("H0 verworfen", "->", "Fehler 1. Art möglich"), "H0 verworfen -> Fehler 1. Art möglich", on(3, "H0 verworfen")).ok
    && locateAnchor("H0 verworfen → Fehler 1. Art möglich", pages, { page: 3 })?.level === "exact");
  check("a picture beside bullets is text (P9b: no figure page, no picture body); a picture under a title and three labels is a picture body",
    !extract.pages[3].figureHeavy && !extract.pages[3].pictureBody && extract.pages[4].pictureBody && extract.pages[4].bodySparse && !extract.pages[0].figureHeavy,
    extract.pages.map((p) => [p.words, p.figureHeavy, p.pictureBody]));
  const bullet = "Die Varianz ist die mittlere quadrierte Abweichung";
  const labels = view(5).text.split("\n").slice(1);
  check("on the picture slide a bullet is text; two of the figure's word labels are fragments, a label with a number is not (P9b)",
    eq(locateAnchor(bullet, pages, { page: 4 }), hit(4, "exact")) && !fragmentAnchor(bullet, view(4)) && eq(labels, ["r = 0,82", "Punkte", "Alter"])
    && fragmentAnchor("Punkte Alter", view(5)) && eq(locateAnchor("Punkte Alter", pages, { page: 5 }), hit(5, "exact")) && !fragmentAnchor(labels.join(" "), view(5)), labels);
}

endToEnd().then(() => {
  if (failures) {
    console.error(`\nconceptanchor: ${failures} check(s) failed (edges, deck)`);
    process.exit(1);
  }
  console.log("\nconceptanchor: all checks passed (edges, deck)");
}, (err) => {
  console.error(err);
  process.exit(1);
});
