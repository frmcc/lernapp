// @suite conceptknowledge
// Konzept-Lernen team engine — the Reader join (`concept-reader-join.ts › reduceReader`), pure; a
// statistics lecture (root rule 12). Second file of `npm run test:conceptknowledge` (§5, far ranges and repeated pages:
// tests/test-concept-reader-p9b.ts).
/*
 * What is pinned (book §5.2.3, §5.2.5 „Reader“, P3b erratum 1):
 *   §1 parts merge units and topics, KIND words, anchors re-centre pages, SKIP trust, emphasis, the
 *      Kern cap per upload (tracked never), likely repeats, reader edges, failed parts, the rest
 *      range, the small parsers.
 *   §2 unit names keep their parenthetical and join across parts only; Kern only among the
 *      Reader's proposals (a T3 unit never), a free slot to a shared prerequisite.
 *   §3 at most 3 topics (P6b finding 2, P9b): the smallest merges into the nearer of its two
 *      neighbours on the page axis, deterministically; its units follow; a wide topic takes only a
 *      neighbour.
 *   §4 a split read's Kern (P6b finding 1, P9b): ranked over the whole upload, each part's first
 *      candidate before any second, equal ranks by emphasis — no longer one per topic.
 */
// SECTIONS (grep "^// §"):
//   §1 reader join · §2 names and Kern · §3 topics capped · §4 Kern across parts
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { kindOf, tierOf, type KnowledgePage, type ReaderPart, type ReaderReply, type ReaderUnitReply } from "../src/lib/concepts/concept-knowledge";
import { reduceReader, unitNameKey, type JoinedUnit } from "../src/lib/concepts/concept-reader-join";
import { readerRestRange } from "../src/lib/concepts/concept-reader-reread";
import { argumentStep, emphasisQuotes } from "../src/lib/concepts/concept-reader-upload";
import { READER_TOPIC_CAP, capTopics } from "../src/lib/concepts/concept-reader-topics";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A page of a statistics lecture. */
function page(sourceId: string, n: number, title: string, text: string, extra: Partial<KnowledgePage> = {}): KnowledgePage {
  return { sourceId, page: n, title, text, tableText: "", figureHeavy: false, textless: false, words: text.split(/\s+/).filter(Boolean).length, ...extra };
}

// The statistics lecture the reader, builder and verifier sections read (source S1, 13 pages).
const LONG = Array.from({ length: 90 }, (_, i) => `Rechenschritt${i}`).join(" ");
const S1 = [
  page("S1", 1, "Deskriptive Statistik II", "Vorlesung 3 im Wintersemester"),
  page("S1", 2, "Gliederung", "Streuungsmaße\nKorrelation\nt-Test"),
  page("S1", 3, "Varianz", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.\n- Sie wird in quadrierten Einheiten angegeben.\n- Die Varianz steigt mit der Streuung der Werte."),
  page("S1", 4, "Standardabweichung", "Die Standardabweichung ist die Wurzel aus der Varianz.\nEigenschaften:\n- in den Einheiten der Variable\n- bei der Stichprobe wird durch n − 1 geteilt"),
  page("S1", 5, "Anscombe-Quartett", "Anscombe (1973) zeigte vier Datensätze mit gleichen Kennwerten.\nAlle vier haben die Korrelation r = 0,82.\nDie Streudiagramme zeigen völlig verschiedene Muster."),
  page("S1", 6, "Korrelation", "Der Korrelationskoeffizient r nach Pearson misst den linearen Zusammenhang.\nEin hoher Wert von r hängt mit einer engen Punktwolke zusammen.\nKorrelation bedeutet nicht Kausalität."),
  page("S1", 7, "Häufige Fehlschlüsse", "Mythos: Eine hohe Korrelation beweist einen kausalen Effekt."),
  page("S1", 8, "t-Test nach Welch", "Der Welch-Test wird bei ungleichen Varianzen verwendet.\nEr korrigiert die Freiheitsgrade."),
  page("S1", 9, "Kennwerte", "Tabelle der Kennwerte", { tableText: "Gruppe | M | SD\nA | 12,5 | 2,1\nB | 14,0 | 3,4" }),
  page("S1", 10, "", "", { textless: true, words: 0 }),
  page("S1", 11, "Zusammenfassung", "Merke: Die Standardabweichung ist klausurrelevant.\nDie Kennwerte allein zeigen keine Muster."),
  page("S1", 12, "Streudiagramm", "x-Achse Alter\ny-Achse Punkte\nr = 0,82", { figureHeavy: true }),
  page("S1", 13, "Beispielrechnung", LONG),
];

// §1 reader join
console.log("reader join (reduceReader)");
{
  const unit = (key: string, name: string, kind: string, extra: Partial<ReaderUnitReply> = {}): ReaderUnitReply => ({
    key, topic: "T1", name, kind, kern: "nein", tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages: "", anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-", ...extra,
  });
  const reply = (extra: Partial<ReaderReply>): ReaderReply => ({ map: null, topics: [], units: [], figures: [], hints: [], lastPageRead: null, ...extra });
  const part0: ReaderPart = {
    key: "reader:0", sourceId: "S1", pages: [1, 8], reply: reply({
      map: {
        materialLanguage: "Deutsch", discipline: "Statistics", subfield: "Deskriptive Statistik", moduleFit: "ja", notation: "r = Pearson-Korrelation",
        argument: "- phenomenon: Gleiche Kennwerte verbergen verschiedene Muster [S. 5]\n- method: Streuung wird gemessen [S. 3, 4]",
        skip: "S. 1: Titelfolie; S. 2: Gliederung; S. 13: Beispiel",
      },
      topics: [{ key: "T1", title: "Streuungsmaße", summary: "Wie stark Werte streuen." }, { key: "T2", title: "Korrelation und Zusammenhang", summary: "Linearer Zusammenhang." }],
      units: [
        unit("U1", "Standardabweichung", "Konstrukt", { kern: "ja", tier: "T1", pages: "4", anchor: "„Die Standardabweichung ist die Wurzel aus der Varianz.“", emphasis: "S. 11: „klausurrelevant“", dependsOn: ["U2"], confusableWith: ["U2"] }),
        unit("U2", "Varianz", "Construct", { kern: "ja", tier: "T1", pages: "9–10", anchor: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", confusableWith: ["U1", "U9"] }),
        unit("U3", "Anscombe (1973): Anscombe-Quartett", "Studie", { topic: "T2", kern: "ja", pages: "5", anchor: "Anscombe (1973) zeigte vier Datensätze mit gleichen Kennwerten." }),
        unit("U4", "Korrelationskoeffizient", "Kennzahl", { topic: "T2", pages: "6", anchor: "Dieser Satz steht auf keiner Folie der Vorlesung" }),
        unit("U5", "Kennwerte", "Begriff", { topic: "T2", tier: "T3", pages: "9" }),
        unit("U6", "Mittelwert", "Begriff", { pages: "40" }),
        unit("U7", "Punktwolke", "Begriff", { topic: "T2", tier: "T3", pages: "6" }),
      ],
      figures: [{ key: "G1", page: 10, type: "Graph", shows: "Streudiagramme der vier Datensätze", units: ["U3"], textInLayer: "nein" }, { key: "G2", page: 99, type: "table", shows: "-", units: [], textInLayer: "ja" }],
      hints: [{ key: "H1", page: 11, quote: "„Die Standardabweichung ist klausurrelevant“", units: ["U1"] }, { key: "H2", page: 3, quote: "kommt sicher dran", units: [] }],
      lastPageRead: 8,
    }),
  };
  const part1: ReaderPart = {
    key: "reader:1", sourceId: "S1", pages: [8, 13], reply: reply({
      topics: [{ key: "T1", title: "Streuungsmaße", summary: "" }],
      units: [unit("U1", "Die Standardabweichung", "Construct", { tier: "T1", pages: "11" }),
        unit("U2", "Welch-Test", "Verfahren", { kern: "ja", pages: "8", anchor: "Der Welch-Test wird bei ungleichen Varianzen verwendet." })],
      lastPageRead: 13,
    }),
  };
  const part2: ReaderPart = { key: "reader:2", sourceId: "S2", pages: [1, 3], reply: null };
  const join = reduceReader([part0, part1, part2], { pages: S1, kernCap: 2, known: [{ id: "old-1", name: "Der Mittelwert" }, { id: "old-2", name: "Punktwolke" }] });
  const u = (name: string) => join.units.find((x) => x.name === name) as JoinedUnit;
  check("joined: ok, handles K1…K8 in the Reader's order, one unit per normalised name", join.ok && eq(join.units.map((x) => x.handle), ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8"])
    && join.units.filter((x) => x.name.includes("Standardabweichung")).length === 1);
  check("topics: an equal short title joins across parts (trigrams alone would not)", eq(join.topics.map((t) => t.title), ["Streuungsmaße", "Korrelation und Zusammenhang"])
    && eq(join.topics[0].handles, ["K1", "K2", "K6", "K8"]) && u("Welch-Test").handle === "K8");
  check("KIND words: Konstrukt, Studie, Verfahren, Begriff; unknown → Definition + warning", u("Standardabweichung").kind === "Construct" && u("Anscombe (1973): Anscombe-Quartett").kind === "Study"
    && u("Welch-Test").kind === "Procedure" && u("Welch-Test").family === "procedure" && u("Korrelationskoeffizient").kind === "Definition" && join.warnings.some((w) => w.includes("Kennzahl")));
  // [P9h6, run-12 S5] the far range is kept too (`JoinedUnit.alsoPages`)
  check("pages: parts 7 pages apart do not union — the Kern proposal on p. 4 keeps its place, the other range too (warned); the anchor re-centres a wrong range (9–10 → 3–4)",
    u("Standardabweichung").pageFrom === 4 && u("Standardabweichung").pageTo === 4 && join.warnings.some((w) => w.startsWith("unit Standardabweichung:") && w.endsWith("kept 4–4, 11–11 too"))
    && u("Varianz").pageFrom === 3 && u("Varianz").pageTo === 4 && !u("Varianz").pagesUnverified);
  check("an anchor found nowhere keeps the Reader's pages, unverified; pages beyond the source are clipped", u("Korrelationskoeffizient").pagesUnverified && u("Korrelationskoeffizient").pageFrom === 6
    && u("Mittelwert").pageFrom === 13 && u("Mittelwert").pagesUnverified);
  check("Kern: the cap (2) per upload by the Readers' ranks — each part's first candidate first, not one per topic; tracked never; the rest become concepts with facts",
    eq(join.units.filter((x) => x.kern).map((x) => x.handle), ["K1", "K8"]) && join.units.every((x) => x.tracked === false) && u("Varianz").rank === "B"
    && u("Anscombe (1973): Anscombe-Quartett").rank === "B" && u("Welch-Test").rank === "A" && join.warnings.filter((w) => w.includes("over the cap")).length === 2);
  check("emphasis: located quote, title, summary page, hint (4); a T3 unit with emphasis ≥ 2 lifted to T2", u("Standardabweichung").emphasis === 4 && u("Kennwerte").tier === "T2"
    && u("Kennwerte").emphasis === 3 && u("Punktwolke").tier === "T3" && u("Punktwolke").rank === "C");
  check("likely repeats: capped at B (a T3 repeat stays C), a proposed SAME_AS by name, never Kern", u("Mittelwert").sameAsId === "old-1" && u("Mittelwert").rank === "B" && u("Punktwolke").sameAsId === "old-2"
    && join.edges.filter((e) => e.type === "SAME_AS").every((e) => e.status === "proposed" && e.origin === "code" && e.basis === "name") && join.edges.filter((e) => e.type === "SAME_AS").length === 2);
  check("reader edges: DEPENDS_ON, CONFUSED_WITH once per pair, unknown keys warned", eq(join.edges.filter((e) => e.origin === "reader").map((e) => `${e.type}:${e.fromHandle}>${e.toHandle}`),
    ["DEPENDS_ON:K1>K2", "CONFUSED_WITH:K1>K2"]) && join.warnings.some((w) => w.includes("U9")));
  check("depthFull: none without the run's slots (fullPerLecture 0); the first Study/Theory/Method Kern with 1; the run's fullSlots (P3d) win",
    join.units.every((x) => !x.depthFull) && reduceReader([part0, part1], { pages: S1, kernCap: 4, depth: { ...CONCEPT_POLICY.depth, fullPerLecture: 1 } }).units.filter((x) => x.depthFull).map((x) => x.handle).join() === "K3"
    && reduceReader([part0, part1], { pages: S1, kernCap: 4, fullSlots: 2 }).units.filter((x) => x.depthFull).map((x) => x.handle).join() === "K3"
    && reduceReader([part0, part1], { pages: S1, kernCap: 4, fullSlots: 0, depth: { ...CONCEPT_POLICY.depth, fullPerLecture: 1 } }).units.every((x) => !x.depthFull));
  check("figures: located pages, unit handles, TEXT_IN_LAYER; out-of-range dropped", eq(join.figures, [{ sourceId: "S1", page: 10, type: "graph", shows: "Streudiagramme der vier Datensätze", handles: ["K3"], textInLayer: "no" }]));
  check("hints: found quotes go to their units' topic, the rest dropped", eq(join.topics[0].examHints, [{ sourceId: "S1", page: 11, quote: "Die Standardabweichung ist klausurrelevant" }])
    && join.topics[1].examHints.length === 0 && join.warnings.some((w) => w.includes("H2")));
  check("argument steps per topic by their pages (the p. 5 step only where a unit covers p. 5)", eq(join.topics[1].argument, [{ step: "phenomenon", text: "Gleiche Kennwerte verbergen verschiedene Muster", pages: [5] }])
    && eq(join.topics[0].argument, [{ step: "method", text: "Streuung wird gemessen", pages: [3, 4] }]));
  check("SKIP trusted on a near-empty or agenda page only", eq(join.skips.map((x) => x.page), [1, 2]) && join.warnings.some((w) => w.includes("S. 13 not trusted")));
  check("map: first non-empty field, discipline lower case", join.discipline === "statistics" && join.language === "Deutsch" && join.notation === "r = Pearson-Korrelation");
  check("a failed part's range is uncovered", eq(join.uncovered, [{ sourceId: "S2", from: 1, to: 3 }]));
  check("all parts failed / no unit at all", reduceReader([part2], { pages: S1, kernCap: 2 }).failure === "all_parts_failed"
    && reduceReader([{ ...part1, reply: reply({ units: [unit("U1", "-", "Begriff")] }) }], { pages: S1, kernCap: 2 }).failure === "no_units");
  const many = reduceReader([{ key: "reader:0", sourceId: "S1", pages: [1, 13], reply: reply({ units: Array.from({ length: 32 }, (_, i) => unit(`U${i + 1}`, `Kennzahl ${i + 1}`, "Begriff", { tier: i % 10 === 0 ? "T3" : "T2", pages: "3" })) }) }], { pages: S1, kernCap: 2 });
  check("≤ 30 units a part: T3 overflow dropped from the end", many.units.length === 30 && !many.units.some((x) => x.name === "Kennzahl 31" || x.name === "Kennzahl 21") && many.units.some((x) => x.name === "Kennzahl 1"));
  const similar = reduceReader([{ ...part0, reply: reply({ topics: [{ key: "T1", title: "Maße der Streuung in Stichproben", summary: "" }], units: [unit("U1", "Spannweite", "Begriff")] }) },
    { ...part1, reply: reply({ topics: [{ key: "T1", title: "Maße der Streuung in Stichproben:", summary: "" }], units: [unit("U1", "Quartilsabstand", "Begriff")] }) }], { pages: S1, kernCap: 2 });
  check("topics with trigram similarity ≥ 0.6 join", similar.topics.length === 1 && similar.topics[0].handles.length === 2);
  check("rest range: a part that stopped early, from its last page, ≤ 30 pages", eq(readerRestRange({ key: "r", sourceId: "S", pages: [1, 30], reply: reply({ lastPageRead: 20 }) }, 64), [20, 30])
    && readerRestRange({ key: "r", sourceId: "S", pages: [31, 64], reply: reply({ lastPageRead: 63 }) }, 64) === null && readerRestRange({ key: "r", sourceId: "S", pages: [1, 30], reply: reply({}) }, 30) === null);
  check("argument and emphasis parsers", eq(argumentStep("- theory: Rescaling ändert r nicht [S. 6, 7]"), { step: "theory", text: "Rescaling ändert r nicht", pages: [6, 7] })
    && eq(emphasisQuotes("S. 13: „klausurrelevant“; S. 20: »merken«"), [{ page: 13, quote: "klausurrelevant" }, { page: 20, quote: "merken" }]) && emphasisQuotes("-").length === 0);
  check("kindOf and tierOf are tolerant", kindOf("Störungsbild").kind === "Clinical" && kindOf("Theorie / Modell").kind === "Theory" && kindOf("Phänomen").kind === "Construct"
    && !kindOf("Sonstiges").known && tierOf("T1 (Kern)") === "T1" && tierOf("2") === "T2" && tierOf("-") === null);
}

// §2 names and Kern (P4 review C04, C05)
console.log("unit names and Kern within the cap");
{
  const unit = (key: string, name: string, kind: string, extra: Partial<ReaderUnitReply> = {}): ReaderUnitReply => ({
    key, topic: "T1", name, kind, kern: "nein", tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages: "", anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-", ...extra,
  });
  const part = (key: string, pages: [number, number], units: ReaderUnitReply[], topics = [{ key: "T1", title: "Streuungsmaße", summary: "" }]): ReaderPart =>
    ({ key, sourceId: "S1", pages, reply: { map: null, topics, units, figures: [], hints: [], lastPageRead: null } });
  check("unitNameKey: a trailing abbreviation and the article go, every other parenthetical stays", unitNameKey("Die Standardabweichung (SD)") === unitNameKey("Standardabweichung")
    && unitNameKey("t-Test (abhängige Stichproben)") !== unitNameKey("t-Test (unabhängige Stichproben)") && unitNameKey("t-Test (Welch)") !== unitNameKey("t-Test"));
  const t = reduceReader([
    part("reader:0", [1, 8], [unit("U1", "t-Test (unabhängige Stichproben)", "Verfahren", { pages: "8" }), unit("U2", "t-Test (abhängige Stichproben)", "Verfahren", { pages: "9" }),
      unit("U3", "Standardabweichung (SD)", "Konstrukt", { pages: "4" }), unit("U4", "Varianz", "Konstrukt", { pages: "3" }), unit("U5", "Varianz", "Konstrukt", { pages: "6" })]),
    part("reader:1", [8, 13], [unit("U1", "t-Test (abhängige Stichproben)", "Verfahren", { pages: "11" }), unit("U2", "Standardabweichung", "Konstrukt", { pages: "11" })]),
  ], { pages: S1, kernCap: 2, known: [{ id: "old-t", name: "t-Test (Einstichproben)" }, { id: "old-sd", name: "Standardabweichung" }] });
  const names = t.units.map((x) => `${x.name} ${x.pageFrom}-${x.pageTo} ${x.sameAsId ?? "-"}`);
  check("two t-tests stay two units; the same name joins across parts only (≤ 3 pages apart: 9–11; 4 and 11: the first place); repeats by the same key", eq(names, ["t-Test (unabhängige Stichproben) 8-8 -",
    "t-Test (abhängige Stichproben) 9-11 -", "Standardabweichung (SD) 4-4 old-sd", "Varianz 3-3 -", "Varianz 6-6 -"]), JSON.stringify(names));
  const kern = reduceReader([part("reader:0", [1, 13], [
    unit("U1", "Varianz", "Konstrukt", { kern: "ja", tier: "T1", pages: "3" }), unit("U2", "Standardabweichung", "Konstrukt", { kern: "ja", tier: "T1", pages: "4" }),
    unit("U3", "Weiterführende Literatur", "Begriff", { topic: "T2", tier: "T3", pages: "12" }), unit("U4", "Ausblick", "Begriff", { topic: "T2", pages: "13" }),
  ], [{ key: "T1", title: "Streuungsmaße", summary: "" }, { key: "T2", title: "Literatur und Ausblick", summary: "" }])], { pages: S1, kernCap: 2 });
  check("Kern among the Reader's proposals only, in its order: a topic without one gets none, a T3 unit never",
    eq(kern.units.map((x) => `${x.name}:${x.rank}`), ["Varianz:A", "Standardabweichung:A", "Weiterführende Literatur:C", "Ausblick:B"]));
  const pre = reduceReader([part("reader:0", [1, 13], [
    unit("U1", "Varianz", "Konstrukt", { kern: "ja", dependsOn: ["U3", "U4"] }), unit("U2", "Standardabweichung", "Konstrukt", { kern: "ja", dependsOn: ["U3", "U4"] }),
    unit("U3", "Mittelwert", "Begriff"), unit("U4", "Summenzeichen", "Begriff", { tier: "T3" }), unit("U5", "Spannweite", "Begriff"),
  ])], { pages: S1, kernCap: 4 });
  check("a free slot goes to a prerequisite ≥ 2 Kern depend on — never a T3 one, never a unit nothing needs", eq(pre.units.map((x) => x.rank), ["A", "A", "A", "C", "B"]));
}

// §3 topics capped (P6b finding 2)
console.log("at most 3 topics");
{
  const unit = (key: string, topic: string, name: string, pages: string, kern = "nein"): ReaderUnitReply => ({
    key, topic, name, kind: "Begriff", kern, tricky: "nein", tier: "T2", precision: "nein", setLike: "nein", pages, anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-",
  });
  const topics = [["T1", "Wiederholung"], ["T2", "Mittelwert"], ["T3", "Median"], ["T4", "Modus"], ["T5", "Streuung"]].map(([key, title]) => ({ key, title, summary: "" }));
  topics[3].summary = "Der häufigste Wert.";
  const units = [unit("U1", "T1", "Arithmetisches Mittel (Wiederholung)", "2"), unit("U2", "T2", "Mittelwert", "3", "ja"), unit("U3", "T2", "Gewichtetes Mittel", "4"),
    unit("U4", "T3", "Median", "5"), unit("U5", "T4", "Modus", "6", "ja"), unit("U6", "T5", "Varianz", "7", "ja"), unit("U7", "T5", "Standardabweichung", "8"),
    unit("U8", "T5", "Spannweite", "9")];
  const five = reduceReader([{ key: "reader:0", sourceId: "S1", pages: [1, 13], reply: { map: null, topics, units, figures: [], hints: [], lastPageRead: null } }], { pages: S1, kernCap: 3 });
  const topicOf = (name: string) => five.topics.find((t) => t.handles.includes((five.units.find((u) => u.name === name) as JoinedUnit).handle))?.title;
  check(`${READER_TOPIC_CAP} topics of 5: the smallest (1 unit, the later of equals) merges into its nearest neighbour (the one before on a tie)`,
    eq(five.topics.map((t) => [t.title, t.handles.length]), [["Mittelwert", 3], ["Median", 2], ["Streuung", 3]])
    && topicOf("Modus") === "Median" && topicOf("Arithmetisches Mittel (Wiederholung)") === "Mittelwert", JSON.stringify(five.topics.map((t) => [t.title, t.handles])));
  check("the merges are warned in order; a merged topic's summary fills an empty one; Kern by the Reader's ranks",
    eq(five.warnings.filter((w) => w.includes("merged into")), ["topic „Modus“ merged into „Median“ (at most 3 topics)", "topic „Wiederholung“ merged into „Mittelwert“ (at most 3 topics)"])
    && five.topics[1].summary === "Der häufigste Wert." && eq(five.units.filter((u) => u.kern).map((u) => u.name), ["Mittelwert", "Modus", "Varianz"]));
  const place = (topicRef: string, sourceIndex: number, pageFrom: number, pageTo = pageFrom) => ({ topicRef, sourceIndex, pageFrom, pageTo });
  const two = [place("A", 0, 1, 10), place("B", 0, 12), place("C", 1, 1), place("C", 1, 2), place("D", 1, 20, 30)];
  const merges = capTopics([{ ref: "A", title: "", summary: "" }, { ref: "B", title: "", summary: "" }, { ref: "C", title: "", summary: "" }, { ref: "D", title: "", summary: "" }], two);
  check("capTopics: sources in order (a topic of the next file is far), topics without units do not count, cap 1 folds all into one",
    eq(merges, [{ from: "B", into: "A" }]) && eq(two.map((u) => u.topicRef), ["A", "A", "C", "C", "D"])
    && capTopics([{ ref: "A", title: "", summary: "" }, { ref: "X", title: "", summary: "" }], [place("A", 0, 1)]).length === 0
    && new Set((() => { const all = [place("A", 0, 1), place("B", 0, 5), place("C", 0, 9)]; capTopics([{ ref: "A", title: "", summary: "" }, { ref: "B", title: "", summary: "" }, { ref: "C", title: "", summary: "" }], all, 1); return all.map((u) => u.topicRef); })()).size === 1);
  // Seven topics of a long deck; one unit of A spans pp. 14–60, so A's page range touches every
  // other topic. Only a neighbour on the axis of median pages may take the smallest topic.
  const wide = [place("A", 0, 5, 6), place("A", 0, 7, 8), place("A", 0, 9, 10), place("A", 0, 11, 12), place("A", 0, 14, 60),
    place("B", 0, 17, 18), place("B", 0, 19, 20), place("B", 0, 21, 22),
    place("C", 0, 26, 27), place("C", 0, 28, 29), place("C", 0, 30, 31), place("C", 0, 32, 33),
    place("D", 0, 36), place("D", 0, 38), place("E", 0, 48), place("E", 0, 50),
    place("F", 0, 55), place("F", 0, 57), place("F", 0, 59), place("G", 0, 62), place("G", 0, 64), place("G", 0, 66)];
  const seven = ["A", "B", "C", "D", "E", "F", "G"].map((ref) => ({ ref, title: "", summary: "" }));
  const wideMerges = capTopics(seven, wide);
  check("capTopics: a wide topic takes only a neighbour — the smallest joins the nearer median (E → F, D → C, G → F, B → A), the pages stay contiguous",
    eq(wideMerges, [{ from: "E", into: "F" }, { from: "D", into: "C" }, { from: "G", into: "F" }, { from: "B", into: "A" }])
    && eq([...new Set(wide.map((u) => u.topicRef))], ["A", "C", "F"]), JSON.stringify(wideMerges));
}

// §4 Kern across parts (P6b finding 1)
console.log("Kern across the parts of a split read");
{
  const unit = (key: string, topic: string, name: string, pages: string, kern: string): ReaderUnitReply => ({
    key, topic, name, kind: "Theorie", kern, tricky: "nein", tier: "T1", precision: "nein", setLike: "nein", pages, anchor: "-", emphasis: "-",
    dependsOn: [], confusableWith: [], existing: "-",
  });
  const reply = (topics: [string, string][], units: ReaderUnitReply[]): ReaderReply =>
    ({ map: null, topics: topics.map(([key, title]) => ({ key, title, summary: "" })), units, figures: [], hints: [], lastPageRead: null });
  const parts: ReaderPart[] = [
    { key: "reader:0", sourceId: "S1", pages: [1, 7], reply: reply([["T1", "Streuungsmaße"], ["T2", "Korrelation"]], [
      unit("U1", "T1", "Varianz", "3", "ja — Grundlage jedes Streuungsmaßes"), unit("U2", "T1", "Standardabweichung", "4", "ja — in den Einheiten der Variable"),
      unit("U3", "T2", "Korrelationskoeffizient", "6", "ja — misst den linearen Zusammenhang")]) },
    { key: "reader:1", sourceId: "S1", pages: [7, 13], reply: reply([["T1", "t-Test nach Welch"]], [unit("U1", "T1", "Welch-Test", "8", "ja — die These der Vorlesung")]) },
  ];
  const kernOf = (cap: number) => reduceReader(parts, { pages: S1, kernCap: cap }).units.filter((u) => u.kern).map((u) => u.name);
  check("cap 2: the later part's first candidate beats the first part's second — not both places to part 1", eq(kernOf(2), ["Varianz", "Welch-Test"]), JSON.stringify(kernOf(2)));
  check("cap 3: then each part's second candidate — ranked over the whole upload, not one per topic (P9b); a reason after „ja —“ still reads as yes",
    eq(kernOf(3), ["Varianz", "Standardabweichung", "Welch-Test"]), JSON.stringify(kernOf(3)));
  // Equal ranks of two parts: the summary slide (p. 11) and a title name the SD; the correlation
  // coefficient stands on one page only.
  const tie: ReaderPart[] = [
    { key: "reader:0", sourceId: "S1", pages: [1, 7], reply: reply([["T1", "Korrelation"]], [unit("U1", "T1", "Korrelationskoeffizient", "6", "ja — misst den linearen Zusammenhang")]) },
    { key: "reader:1", sourceId: "S1", pages: [7, 13], reply: reply([["T1", "Streuungsmaße"]], [unit("U1", "T1", "Standardabweichung", "4", "ja — in den Einheiten der Variable")]) },
  ];
  const tieJoin = reduceReader(tie, { pages: S1, kernCap: 1 });
  const emphasisOf = (name: string) => (tieJoin.units.find((u) => u.name === name) as JoinedUnit).emphasis;
  check("equal ranks of two parts: the more emphasised candidate takes the one place, whatever its part",
    eq(tieJoin.units.filter((u) => u.kern).map((u) => u.name), ["Standardabweichung"]) && emphasisOf("Standardabweichung") > emphasisOf("Korrelationskoeffizient"));
}

if (failures) {
  console.error(`\n${failures} conceptknowledge check(s) failed (reader join).`);
  process.exit(1);
}
console.log("\nAll conceptknowledge checks passed (reader join).");
