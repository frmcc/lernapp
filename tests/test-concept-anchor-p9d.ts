// @suite conceptanchor
/**
 * Konzept-Lernen team engine — P9d's source binding (book §5.2.2; the live P9b re-run's findings of
 * 2026-09-30), statistics fixtures only. Fourth file of `npm run test:conceptanchor`. Pins:
 *   1. Must 6: a transcript's „a | b“ rows in `tableText` after a mark row (`applyTranscripts`,
 *      `isCellRow`), anchored cell-wise and `fromImage`, a figure's free labels never splitting the
 *      table (`tableRegions`); a SUBJECT's number from the table header;
 *   2. Should 7: the heading walk's lower-case lead after a complete item and the anchor's list level;
 *   3. Should 3: bullet markers at a quote's line joins (`quoteOnPage`), negation per clause;
 *   4. Could 5 and the reduce: a set named as its page prints it (`printedSetName`), a body-sparse
 *      miss keeping `anchor:<reason>`, a builder's transcript doubt as a warning;
 *   5. P9e (the third live run): a column-oriented table's first column headed (Must 7, `rowOf`); a
 *      quote with a comma at a line join (Could 5); the reduce's list-line parenthetical (Should 3),
 *      ALSO_CALLED as an empty VALUE (Must 2b) and a gap call's room per page (Must 6), a SET's place in it.
 * The header's last segment as a title and labelled lists: tests/test-concept-pages-headers.ts.
 */
import { IMAGE_TEXT_MARK, applyTranscripts, checkSlots, locateAnchor, nameLexicon, nearestHeading, ownText, quoteOnPage, type PageText, type SlotContext } from "../src/lib/concepts/concept-anchor";
import { isCellRow, tableRegions } from "../src/lib/concepts/concept-anchor-cells";
import { printedSetName } from "../src/lib/concepts/concept-set-name";
import type { FactDraft } from "../src/lib/concepts/concept-facts";
import { factCapsOf, type BuildUnit, type BuilderFactReply } from "../src/lib/concepts/concept-knowledge";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { parentheticalOf, valueFromForms } from "../src/lib/concepts/concept-build-repairs";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pg = (page: number, text: string, tableText = "", sourceId = "s1"): PageText => ({ sourceId, page, text, tableText, figureHeavy: false, textless: false });
/** A table_row hit in the locator's key order (`concept-anchor-locate.ts › pick`). */
const rowHit = (page: number, row: number, cells: string, fromImage = false) =>
  ({ sourceId: "s1", page, level: "table_row", row, cells, ambiguous: false, ...(fromImage ? { fromImage: true } : {}) });
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system">;
const fact = (subject: string, relation: string, value: string, qualifier = "-", direction: Slots["direction"] = "none"): Slots =>
  ({ subject, relation, value, qualifier, direction, system: null });
const NAMES = nameLexicon([]);
const run = (f: Slots, anchor: string, over: Partial<SlotContext> = {}) => checkSlots(f, anchor, { names: NAMES, pageText: "", pageTitle: "", heading: null, ...over });
const codes = (r: ReturnType<typeof run>) => r.reasons.map((x) => `${x.code}${x.detail ? `:${x.detail}` : ""}`);
const is = (f: Slots, anchor: string, want: string[], over: Partial<SlotContext> = {}) => eq(codes(run(f, anchor, over)), want);
const ok = (f: Slots, anchor: string, over: Partial<SlotContext> = {}) => run(f, anchor, over).ok;

// 1. Must 6: transcribed tables
console.log("transcribed tables (P9d)");
{
  // Must 6: a transcript's „a | b“ rows follow the own rows after the mark; free labels between rows never split the table.
  const own = [{ ...pg(3, "Kreuztabelle\nHäufigkeiten nach Gruppe", "M | SD\n4,2 | 1,1"), title: "Kreuztabelle" }];
  const lines = ["Gruppe | Anzahl | Anteil", "Gruppe A | 12 | 30 %", "und", "in der Stichprobe", "Gruppe B | 28 | 70 %", "Summe 40", "P(A | B) = 0,3"];
  const read = applyTranscripts(own, [{ sourceId: "s1", page: 3, lines }]);
  const P = read[0];
  check("applyTranscripts: the transcript's table rows join tableText after a mark row; a free label, a sum line and „P(A | B)“ are no rows",
    P.tableText === ["M | SD", "4,2 | 1,1", IMAGE_TEXT_MARK, "Gruppe | Anzahl | Anteil", "Gruppe A | 12 | 30 %", "Gruppe B | 28 | 70 %"].join("\n")
    && !isCellRow("P(A | B) = 0,3") && isCellRow("| Gruppe A | Gruppe B") && ownText(P.tableText) === "M | SD\n4,2 | 1,1", P.tableText);
  check("…applied again it replaces the rows; the regions: the own table, then the transcript's past its free labels (the mark in none)",
    applyTranscripts(read, [{ sourceId: "s1", page: 3, lines: ["Median"] }])[0].tableText === "M | SD\n4,2 | 1,1" && eq(tableRegions(P.text, P.tableText), [[0, 1], [3, 4, 5]]),
    tableRegions(P.text, P.tableText));
  const at = (a: string) => locateAnchor(a, read, { page: 3 });
  check("a cell anchor into a transcribed row is a table_row hit fromImage, a column's header across the free labels too; the own table's is not fromImage",
    eq(at("Gruppe B | 70 %"), rowHit(3, 5, "Gruppe B | 28 | 70 %", true)) && eq(at("Anteil | 70 %"), rowHit(3, 5, "Gruppe B | 28 | 70 %", true))
    && eq(at("SD | 1,1"), rowHit(3, 1, "4,2 | 1,1")),
    [at("Gruppe B | 70 %"), at("Anteil | 70 %"), at("SD | 1,1")]);
  check("…a SUBJECT's number may stand in the header („Gruppe 0“ heading its column), a VALUE's never",
    ok(fact("Gruppe 0", ":", "kein Fall"), "Gruppe 0 | kein Fall", { tableRow: "Fälle | kein Fall | 3 Fälle", tableHeader: "Anzahl | Gruppe 0 | Gruppe 1", tableText: "Anzahl | Gruppe 0 | Gruppe 1\nFälle | kein Fall | 3 Fälle" })
    && !ok(fact("Fälle", ":", "Gruppe 1"), "Fälle | Gruppe 1", { tableRow: "Fälle | kein Fall | 3 Fälle", tableHeader: "Anzahl | Gruppe 0 | Gruppe 1", tableText: "Anzahl | Gruppe 0 | Gruppe 1\nFälle | kein Fall | 3 Fälle" }));
}

// 2. Should 7: the heading walk
console.log("the heading walk (P9d)");
{
  // Should 7: a lower-case lead after a complete item is a label; a line at the anchor's list level is never the heading.
  const causes = { title: "Streuungsmaße", text: ["Kennwerte", "Streuungsmaße", "Definition", "Streuung, Dispersion", "Breite oder Variabilität der geordneten", "Messwerte",
    "Robuste Maße", "Median der Abweichungen (MAD, robust)", "Quartilsabstand", "weitere klassische Maße", "Varianz", "Spannweite", "Standardabweichung",
    "Variationskoeffizient (VK)"].join("\n") };
  const heads = ["Quartilsabstand", "Varianz", "Standardabweichung", "Variationskoeffizient (VK)"].map((a) => nearestHeading(a, causes));
  // [2026-11-06] A SUBJECT the label misses is slot_word_missing, soft too: the label is pinned by its subject_from_heading.
  const label = run(fact("weitere klassische Maße", ":", "Varianz"), "Varianz", { heading: heads[1], pageText: causes.text, pageTitle: causes.title });
  check("nearestHeading: „weitere klassische Maße“ after the item „Quartilsabstand“ is the label of its list, never a wrapped rest; the item over „… (VK)“ is no label",
    eq(heads, ["Robuste Maße", "weitere klassische Maße", "weitere klassische Maße", "weitere klassische Maße"])
    && label.ok && eq(codes(label), ["subject_from_heading:weitere klassische masse"]), [heads, codes(label)]);
  check("…a lower-case predicate („hängen vom Umfang ab“) or a lead after an unfinished line stays a wrapped rest",
    nearestHeading("Varianz", { title: "Kennwerte", text: "Kennwerte\nQuartilsabstand\nhängen vom Umfang ab\nVarianz" }) !== "hängen vom Umfang ab"
    && nearestHeading("Varianz", { title: "Kennwerte", text: "Kennwerte\nMaße der\nweitere klassische Maße\nVarianz" }) !== "weitere klassische Maße");
}

// 3. Should 3: quotes and negation
console.log("quotes and negation (P9d)");
{
  // Should 3: a quote writing a bullet marker at the page's line break is exact; negation per clause.
  const q = { ...pg(1, "Varianz\n- Streuung = mittlere quadrierte Abweichung\n- Stichprobe: 4,1 bis 4,6\n- Population: 3,9 bis 4,4"), title: "Varianz" };
  check("quoteOnPage: bullet markers at line joins read as the join (exact); a marker inside a line is no join",
    quoteOnPage("- Streuung = mittlere quadrierte Abweichung - Stichprobe: 4,1 bis 4,6", q)?.level === "exact"
    && quoteOnPage("Stichprobe: 4,1 bis 4,6 • Population: 3,9 bis 4,4", q)?.level === "exact" && quoteOnPage("Streuung = mittlere - quadrierte Abweichung", q)?.level !== "exact");
  const apart = "Median: robust, Stabilität in sehr kleinen Stichproben nicht gegeben";
  check("negation per clause: a negation in a clause the slots never touch is out of scope; „nicht robust“ for „robust“ stays",
    ok(fact("Median", ":", "robust"), apart) && is(fact("Median", "ist", "robust"), "Median: nicht robust", ["negation_missing:nicht"]),
    codes(run(fact("Median", ":", "robust"), apart)));
  // Review P9D-COR-1: one covered word of a long negated clause is enough — the fact would state the opposite of its slide.
  const long = [
    [fact("Mittelwert", ":", "robustes Maß"), "Mittelwert: kein robustes Maß bei schiefen Verteilungen mit Ausreißern", "kein"],
    [fact("Varianz", "ist", "geeignet"), "Varianz ist nicht geeignet für ordinale Daten mit wenigen Ausprägungen", "nicht"],
    [fact("Median", "wird", "durch Ausreißer verzerrt"), "Der Median wird durch einzelne extreme Ausreißer in kleinen Stichproben nicht verzerrt", "nicht"],
  ] as const;
  check("…a negation in a long clause the slots cover only a few words of still rejects the fact (negation_missing)",
    long.every(([f, anchor, word]) => is(f, anchor, [`negation_missing:${word}`])), long.map(([f, anchor]) => codes(run(f, anchor))));
}

// 4. Could 5 and the reduce
console.log("set names, the reduce (P9d)");
{
  // Could 5 and the reduce: a set named as its page prints it; the body-sparse miss keeps its reason; a transcript doubt warns.
  const shift = { ...pg(7, ["Kennwerte", "Deutlicher Anstieg der Streuung (Heteroskedastizität und reaktive Varianz)", "> 2,0", "Primäre Varianz (Messfehler)",
    "Sekundäre Varianz (Stichprobe, Ausreißer)", "Symptome:", "Ausreißer (Messfehler, Tippfehler und Extremwerte)"].join("\n")), title: "Kennwerte", words: 30 };
  const member = (subject: string, anchor: string, page = shift) => ({ anchor, subject, page });
  // [P9f, Must 4a] The line with a closing parenthetical over the run heads its members: the set takes it; without it, the unit's name.
  const HEAD = "Deutlicher Anstieg der Streuung (Heteroskedastizität und reaktive Varianz)";
  const headless = { ...shift, text: ["Kennwerte", "Primäre Varianz (Messfehler)", "Sekundäre Varianz (Stichprobe, Ausreißer)"].join("\n") };
  const kinds = (page: typeof shift) => [member("Primäre Varianz", "Primäre Varianz (Messfehler)", page), member("Sekundäre Varianz", "Sekundäre Varianz (Stichprobe, Ausreißer)", page)];
  check("printedSetName: a name only inside its members' SUBJECTs and a parenthesis falls back to the heading, else the unit; a name before its members' parenthesis stays",
    printedSetName("Varianz", kinds(shift), "Heteroskedastizität und reaktive Varianz") === HEAD
    && printedSetName("Varianz", kinds(headless), "Heteroskedastizität und reaktive Varianz") === "Heteroskedastizität und reaktive Varianz"
    && printedSetName("Ausreißer", ["Messfehler", "Tippfehler", "Extremwerte"].map((x) => member(x, "Ausreißer (Messfehler, Tippfehler und Extremwerte)")), "Kennwerte") === "Ausreißer"
    && printedSetName("Arten", [{ anchor: "[Abbildung S. 7: Kurven]", subject: "Kurve", page: shift }], "Kennwerte") === "Arten");
  const unit: BuildUnit = { id: "u1", key: "U1", name: "Heteroskedastizität und reaktive Varianz", kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1",
    sourceId: "s1", pageFrom: 7, pageTo: 8, inCall: true };
  const fr = (key: string, subject: string, value: string, page: number, anchor: string, set = "-"): BuilderFactReply => ({ key, unit: "U1", facet: "criteria", type: "classification",
    tier: "T2", subject, relation: ":", value, qualifier: "-", direction: "none", system: "-", set, pos: "-", alsoCalled: "-", page, anchor });
  const sparse = { ...pg(8, "Kennwerte\nStreudiagramm"), title: "Kennwerte", words: 2, bodySparse: true };
  const red = reduceBuild({ facts: [fr("F1", "Primäre Varianz", "Messfehler", 7, "Primäre Varianz (Messfehler)", "S1"), fr("F2", "Sekundäre Varianz", "Stichprobe, Ausreißer", 7,
    "Sekundäre Varianz (Stichprobe, Ausreißer)", "S1"), fr("F3", "Streudiagramm", "enge Punktwolke", 8, "Die Punkte liegen eng an der Geraden")],
  sets: [{ key: "S1", unit: "U1", name: "Varianz", ordered: "nein", tier: "T2", size: "2" }], contrasts: [], procs: [], newUnits: [],
  statuses: [{ key: "U1", facts: ["F1"], empty: [], note: "Der eingelesene Text (OCR) passt nicht zur Folie." }] },
  { mode: "units", units: [unit], pages: [shift, sparse], names: NAMES, existing: [], caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perBuilderCall: 60, perUnit: 40 }) });
  check("reduceBuild: the set carries the printed name (a warning says so), its members render with it; the body-sparse miss is figure_pending with anchor:not_found; a transcript doubt is a warning",
    red.sets[0]?.name === HEAD && red.warnings.some((w) => w.startsWith("SET S1:")) && red.facts[0].text.startsWith(HEAD)
    && red.facts[2].status === "figure_pending" && red.facts[2].note === "anchor:not_found" && red.warnings.some((w) => w.startsWith("U1: a builder doubts a transcript")),
    { sets: red.sets, warnings: red.warnings, f3: [red.facts[2].status, red.facts[2].note] });
}

// 5. P9e: column tables, comma joins, the reduce's repairs and gap rooms
console.log("column tables, comma joins, repairs, gap rooms (P9e)");
{
  // Must 7: a column-oriented table (no stub column) heads its first column too; a corner label or an empty corner keeps today's rule.
  const cols = applyTranscripts([{ ...pg(4, "Gruppenvergleich"), title: "Gruppenvergleich" }],
    [{ sourceId: "s1", page: 4, lines: ["Gruppe 1 | Gruppe 2 | Gruppe 3", "M = 4,2 | M = 5,1 | M = 3,9", "SD = 1,1 | SD = 0,9 | SD = 1,4"] }]);
  const stub = [pg(5, "Kennwert | Wert\nMittelwert | 4,2\nMedian | 3,1", "Kennwert | Wert\nMittelwert | 4,2\nMedian | 3,1"), pg(6, "| Wert\nMittelwert | 4,2\nMedian | 3,1", "| Wert\nMittelwert | 4,2\nMedian | 3,1")];
  check("Must 7: „Gruppe 1 | M = 4,2“ locates in a transcribed column table (fromImage); a corner label („Kennwert“) or an empty corner never heads the row labels",
    eq(locateAnchor("Gruppe 1 | M = 4,2", cols, { page: 4 }), rowHit(4, 2, "M = 4,2 | M = 5,1 | M = 3,9", true)) && eq(locateAnchor("Gruppe 3 | SD = 1,4", cols, { page: 4 }), rowHit(4, 3, "SD = 1,1 | SD = 0,9 | SD = 1,4", true))
    && locateAnchor("Kennwert | Mittelwert", stub, { page: 5 })?.level !== "table_row" && eq(locateAnchor("Wert | 4,2", stub, { page: 5 }), rowHit(5, 1, "Mittelwert | 4,2")),
    [locateAnchor("Gruppe 1 | M = 4,2", cols, { page: 4 }), locateAnchor("Kennwert | Mittelwert", stub, { page: 5 })]);

  // Could 5: a quote that writes a comma where its page breaks the line stands there; across a third line it does not.
  const rt = { ...pg(9, "Reaktionszeit\n- Reaktionszeit = Mittel der Versuche\n- Gruppe A: 310 bis 350 ms\n- Gruppe B: 280 bis 320 ms\n- Gruppe C: 300 ms"), title: "Reaktionszeit" };
  check("Could 5: „Gruppe A: 310 bis 350 ms, Gruppe B: 280 bis 320 ms“ over two bullet lines is exact; joining lines one apart is none",
    eq(quoteOnPage("Gruppe A: 310 bis 350 ms, Gruppe B: 280 bis 320 ms", rt), { level: "exact", row: null }) && quoteOnPage("Gruppe A: 310 bis 350 ms, Gruppe C: 300 ms", rt) === null);

  // Should 3 and Must 2b, the repairs alone; then through the reduce with Must 6's gap room.
  const sd = "Streuungsmaße\nSD = Wurzel aus der Varianz (in Einheiten der Messung)\nVar = Varianz (s. nächste Folie)\nIQR = Interquartilsabstand (robust)";
  const line = (subject: string, value: string, type: "definition" | "example" = "definition") => ({ type, subject, relation: "=", value, qualifier: "" });
  check("Should 3: „SD = Wurzel aus der Varianz (in Einheiten der Messung)“ gives its member the parenthesis as QUALIFIER, the anchor widened; a pointer, one word, an example or a claim the reply states already gives none",
    eq(parentheticalOf(line("SD", "Wurzel aus der Varianz"), "SD = Wurzel aus der Varianz", sd), { anchor: "SD = Wurzel aus der Varianz (in Einheiten der Messung)", qualifier: "in Einheiten der Messung" })
    && parentheticalOf(line("Var", "Varianz"), "Var = Varianz", sd) === null && parentheticalOf(line("IQR", "Interquartilsabstand"), "IQR = Interquartilsabstand", sd) === null
    && parentheticalOf(line("SD", "Wurzel aus der Varianz", "example"), "SD = Wurzel aus der Varianz", sd) === null
    && parentheticalOf(line("SD", "Wurzel aus der Varianz"), "SD = Wurzel aus der Varianz", sd, [{ subject: "SD", relation: "in", value: "Einheiten der Messung", qualifier: "" }]) === null);
  check("Must 2b: an empty VALUE takes the ALSO_CALLED form its anchor prints (and leaves ALSO_CALLED); unprinted forms, an example or a VALUE keep their slots",
    eq(valueFromForms({ type: "definition", value: "", alsoCalled: "Streuung; Dispersion" }, "Varianz (Streuung)"), { value: "Streuung", alsoCalled: "Dispersion" })
    && eq(valueFromForms({ type: "definition", value: "", alsoCalled: "Streuung" }, "Varianz"), { value: "", alsoCalled: "Streuung" })
    && eq(valueFromForms({ type: "example", value: "", alsoCalled: "Streuung" }, "Varianz (Streuung)"), { value: "", alsoCalled: "Streuung" }));
  const unit: BuildUnit = { id: "u1", key: "U1", name: "Streuungsmaße", kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "s1", pageFrom: 10, pageTo: 13, inCall: true };
  const page = (n: number, text: string) => ({ ...pg(n, text), title: text.split("\n")[0], words: 20 });
  const pages = [page(10, sd), page(11, "Lagemaße\nMedian: robust gegen Ausreißer\nModus: häufigster Wert\nMittelwert: nutzt alle Werte"), page(12, "Formmaße\nSchiefe: Asymmetrie der Verteilung"),
    page(13, "Varianz (Streuung)\nmittlere quadrierte Abweichung vom Mittelwert")];
  const fr = (key: string, subject: string, relation: string, value: string, pageNo: number, anchor: string, alsoCalled = "-"): BuilderFactReply => ({ key, unit: "U1", facet: "definition",
    type: "definition", tier: "T2", subject, relation, value, qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled, page: pageNo, anchor });
  const red = reduceBuild({ facts: [fr("F1", "SD", "=", "Wurzel aus der Varianz", 10, "SD = Wurzel aus der Varianz"), fr("F2", "Median", ":", "robust gegen Ausreißer", 11, "Median: robust gegen Ausreißer"),
    fr("F3", "Modus", ":", "häufigster Wert", 11, "Modus: häufigster Wert"), fr("F4", "Mittelwert", ":", "nutzt alle Werte", 11, "Mittelwert: nutzt alle Werte"),
    fr("F5", "Schiefe", ":", "Asymmetrie der Verteilung", 12, "Schiefe: Asymmetrie der Verteilung"), fr("F6", "Varianz", "-", "-", 13, "Varianz (Streuung)", "Streuung")],
  sets: [], contrasts: [], procs: [], statuses: [], newUnits: [] },
  { mode: "gap", units: [unit], pages, names: NAMES, existing: [], caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perUnit: 40 }),
    gapRoom: { pages: [10, 11, 13].map((n) => ({ sourceId: "s1", page: n })), perPage: 2 } });
  const st = (k: string) => red.facts.find((f) => f.key === k);
  check("the reduce: F1 carries its parenthesis; Must 6: two of three facts on a gap page, the third held (cap_held:…:page), a page outside the plan none; F6's VALUE from its form",
    st("F1")?.draft.qualifier === "in Einheiten der Messung" && st("F1")?.draft.anchor === "SD = Wurzel aus der Varianz (in Einheiten der Messung)" && st("F1")?.status === "anchored"
    && eq(["F2", "F3", "F4", "F5"].map((k) => st(k)?.status), ["anchored", "anchored", "cap_held", "cap_held"]) && st("F4")?.note === "cap_held:T2:page"
    && st("F6")?.status === "anchored" && st("F6")?.draft.value === "Streuung" && eq(st("F6")?.draft.alsoCalled, []),
    red.facts.map((f) => [f.key, f.status, f.note, f.draft.value, f.draft.qualifier]));
  // [review P9E-RULES-2] A SET in a gap call takes one place on its first member's page: kept there with room, held with its members off the plan.
  const sets = [page(20, "Skalenniveaus\nNominalskala: Kategorien\nOrdinalskala: Rangordnung\nIntervallskala: gleiche Abstände\nMessen: Zuordnung von Zahlen\nMessfehler: zufällig oder systematisch"),
    page(21, "Lagemaße\nMedian: robust gegen Ausreißer\nModus: häufigster Wert")];
  const member = (key: string, subject: string, value: string, pageNo: number, set: string): BuilderFactReply =>
    ({ ...fr(key, subject, ":", value, pageNo, `${subject}: ${value}`), type: "classification", set });
  const held = reduceBuild({ facts: [member("M1", "Nominalskala", "Kategorien", 20, "S1"), member("M2", "Ordinalskala", "Rangordnung", 20, "S1"),
    member("M3", "Intervallskala", "gleiche Abstände", 20, "S1"), fr("P1", "Messen", ":", "Zuordnung von Zahlen", 20, "Messen: Zuordnung von Zahlen"),
    fr("P2", "Messfehler", ":", "zufällig oder systematisch", 20, "Messfehler: zufällig oder systematisch"),
    member("M4", "Median", "robust gegen Ausreißer", 21, "S2"), member("M5", "Modus", "häufigster Wert", 21, "S2")],
  sets: [{ key: "S1", unit: "U1", name: "Skalenniveaus", ordered: "nein", tier: "T2", size: "3" }, { key: "S2", unit: "U1", name: "Lagemaße", ordered: "nein", tier: "T2", size: "2" }],
  contrasts: [], procs: [], statuses: [], newUnits: [] },
  { mode: "gap", units: [{ ...unit, pageFrom: 20, pageTo: 21 }], pages: sets, names: NAMES, existing: [], caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perUnit: 40 }),
    gapRoom: { pages: [{ sourceId: "s1", page: 20 }], perPage: 2 } });
  const hs = (k: string) => held.facts.find((f) => f.key === k);
  check("…a set on a planned page with room is kept and takes one place there (one plain fact beside it, the next held); a set on a page outside the plan is held with every member (cap_held:…:page)",
    eq(["M1", "M2", "M3"].map((k) => hs(k)?.status), ["anchored", "anchored", "anchored"]) && eq(["P1", "P2"].map((k) => hs(k)?.status).sort(), ["anchored", "cap_held"])
    && eq(["M4", "M5"].map((k) => [hs(k)?.status, hs(k)?.note]), [["cap_held", "cap_held:T2:page"], ["cap_held", "cap_held:T2:page"]]),
    held.facts.map((f) => [f.key, f.status, f.note]));
}

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed (P9d)`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (P9d: transcribed tables, list levels, quotes, set names; P9e: column tables, comma joins, repairs, gap rooms)");
