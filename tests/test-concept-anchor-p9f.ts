// @suite conceptanchor
/**
 * Konzept-Lernen team engine — P9f's source binding (the fourth live run's Must 4 and Could 1, 2026-10-01),
 * statistics fixtures only (rule 12). Fifth file of `npm run test:conceptanchor`. Each fix beside the case
 * that still fails. Pins:
 *   1. Must 4a: a short line whose only extra is a closing parenthetical heads its run, past the
 *      80-character skip (`concept-page-lines.ts › headingWalk`); over a bare item it heads nothing, and a
 *      label above it still heads; over a value line it closes the walk (the review's cross-run case);
 *   2. Must 4a: on a transcript a label over a label heads it — each label of the run, nearest first; on a
 *      slide's own text such a run stays a list;
 *   3. Must 4c: a line of numbers alone never heads; an anchor read from the picture takes its SUBJECT from
 *      a label line of the transcript (`imageLines`, soft `subject_from_heading`), its own text never;
 *   4. Must 4b: a SUBJECT's own brackets and its heading line's link it to another page's subject
 *      (`concept-fact-conflicts.ts › numberConflicts`), with the page text or the anchors standing there;
 *   5. Could 1: a row label as prefix of the first cell and the column headers left above the table, each
 *      heading the column it stands over (`concept-anchor-cells.ts › cellRowHit`); the members a category VALUE lists as its VALUE
 *      (`concept-build-repairs.ts › parentheticalOf`, through `reduceBuild`), never the VALUE's own names.
 */
import { applyTranscripts, checkSlots, locateAnchorOrMiss, nameLexicon, nearestHeading, type PageText } from "../src/lib/concepts/concept-anchor";
import { imageLines } from "../src/lib/concepts/concept-page-lines";
import { normalizeDe } from "../src/lib/concepts/concept-normalize";
import { numberConflicts, type ConflictFact } from "../src/lib/concepts/concept-fact-conflicts";
import { parentheticalOf } from "../src/lib/concepts/concept-build-repairs";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import type { FactDraft } from "../src/lib/concepts/concept-facts";
import { factCapsOf, type BuildUnit, type BuilderFactReply } from "../src/lib/concepts/concept-knowledge";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pg = (page: number, text: string, tableText = ""): PageText => ({ sourceId: "s1", page, text, tableText, figureHeavy: false, textless: false });
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system">;
const fact = (subject: string, relation: string, value: string, qualifier = "-"): Slots => ({ subject, relation, value, qualifier, direction: "none", system: null });
const NAMES = nameLexicon([]);
type Slide = { text: string; title: string };
/** The slot checks of a fact on a slide, its heading walked as the reduce walks it: the reasons as „code:detail“. */
const reasons = (f: Slots, anchor: string, slide: Slide): string[] => {
  const r = checkSlots(f, anchor, { names: NAMES, pageText: slide.text, pageTitle: slide.title, heading: nearestHeading(anchor, slide) });
  return [String(r.ok), ...r.reasons.map((x) => `${x.code}:${x.detail}`)];
};

// 1. Must 4a: a line with a closing parenthetical heads its run
console.log("a line with a closing parenthetical over its run (P9f, Must 4a)");
{
  // The run's p60 in statistics: an 86-character head over a value line, items with asides of their own, a wrapped one.
  const LONG = "Deutlicher Anstieg der Fehlervarianz (Heteroskedastizität und reaktive Überdispersion)";
  const DOWN = "Verminderung der Fehlervarianz (Unterdispersion)";
  const ROUND = "Gerundete Messwerte (Rundung des Messgeräts/ grobe Skalen, Kürzung durch bspw. Software, Ausschluss extremer Werte)";
  const spread: Slide = { title: "Streuung", text: ["Statistik II – Kennwerte", "Streuung", LONG, "> 2,0", "Primäre Überdispersion (zu kleine Stichproben)",
    "Sekundäre Überdispersion (Ausreißer, Gruppeneffekte, Zeittrends, schiefe", "Verteilungen)", DOWN, "< 0,5", "Deckeneffekt (begrenzte Skala oder Boden-/ Deckenwerte)",
    "Gerundete Messwerte (Rundung des Messgeräts/ grobe Skalen, Kürzung durch bspw. Software,", "Ausschluss extremer Werte)", "Ausreißerbereinigung"].join("\n") };
  const heads = ["> 2,0", "< 0,5", ROUND, "Ausreißerbereinigung"].map((a) => (nearestHeading(a, spread) ?? "").split("\n"));
  check("the 86-character line heads the value below it (no length skip); every such line up the run is a heading, nearest first",
    LONG.length > 80 && eq(heads[0], [LONG]) && heads[1][0] === DOWN && heads[2].includes(DOWN) && heads[3].includes(DOWN), heads);
  const soft = (f: Slots, anchor: string, head: string) => eq(reasons(f, anchor, spread), ["true", `subject_from_heading:${normalizeDe(head)}`]);
  check("…its SUBJECT passes, soft (the verifier confirms it): over a threshold, a wrapped item and a bare item at the run's end",
    soft(fact("Deutlicher Anstieg der Fehlervarianz", ">", "2,0"), "> 2,0", LONG) && soft(fact("Verminderung der Fehlervarianz", ":", "< 0,5"), "< 0,5", DOWN)
    && soft(fact("Verminderung der Fehlervarianz", ":", "Gerundete Messwerte", "Rundung des Messgeräts/ grobe Skalen, Kürzung durch bspw. Software, Ausschluss extremer Werte"), ROUND, DOWN)
    && soft(fact("Verminderung der Fehlervarianz", ":", "Ausreißerbereinigung"), "Ausreißerbereinigung", DOWN),
    [reasons(fact("Verminderung der Fehlervarianz", ":", "Ausreißerbereinigung"), "Ausreißerbereinigung", spread)]);
  check("…a SUBJECT no heading line covers is still rejected (and the direction it adds)",
    eq(reasons(fact("Anstieg der Mittelwerte", ":", "< 0,5"), "< 0,5", spread), ["false", "slot_word_missing:subject:anstieg", "slot_word_missing:subject:mittelwerte", "direction_mismatch:up≠none"]),
    reasons(fact("Anstieg der Mittelwerte", ":", "< 0,5"), "< 0,5", spread));
  // [P9f review] The line over a value line heads that run; lines above it head an earlier one (the run's p14/p60 sign class).
  check("…a line over a value line closes the walk: the line heading the run above, and that run's items, head nothing below it — that run's item as SUBJECT stays slot_word_missing, soft (2026-11-06: the verifier's)",
    eq(heads[1], [DOWN]) && !heads[2].includes(LONG) && !heads[3].includes(LONG) && !heads[3].includes("Primäre Überdispersion (zu kleine Stichproben)")
    && reasons(fact("Deutlicher Anstieg der Fehlervarianz", ":", "< 0,5"), "< 0,5", spread)[0] === "false"
    && eq(reasons(fact("Primäre Überdispersion", "<", "0,5"), "< 0,5", spread), ["true", "slot_word_missing:subject:primaere", "slot_word_missing:subject:ueberdispersion"]),
    [heads, reasons(fact("Deutlicher Anstieg der Fehlervarianz", ":", "< 0,5"), "< 0,5", spread), reasons(fact("Primäre Überdispersion", "<", "0,5"), "< 0,5", spread)]);
  const lists: Slide = { title: "Kennwerte", text: "Statistik II\nKennwerte\nLagemaße\nMittelwert (arithmetisch)\nMedian" };
  const sources: Slide = { title: "Gütekriterien", text: ["Statistik II", "Gütekriterien", "Fehlerquellen der Messung", "Verzerrung durch Stichprobenwahl (Selektionsbias)",
    "Messfehler des Instruments, Rundung", "Mangel an Sorgfalt (häufigste Ursache!)"].join("\n") };
  const items = (nearestHeading("Mangel an Sorgfalt (häufigste Ursache!)", sources) ?? "").split("\n");
  check("over a bare item it is an item itself and heads nothing; under a label it closes nothing — the label above still heads",
    nearestHeading("Median", lists) === "Lagemaße" && items.includes("Fehlerquellen der Messung")
    && eq(reasons(fact("Fehlerquellen der Messung", ":", "Mangel an Sorgfalt", "häufigste Ursache!"), "Mangel an Sorgfalt (häufigste Ursache!)", sources), ["true", "subject_from_heading:fehlerquellen der messung"]),
    [nearestHeading("Median", lists), items, reasons(fact("Fehlerquellen der Messung", ":", "Mangel an Sorgfalt", "häufigste Ursache!"), "Mangel an Sorgfalt (häufigste Ursache!)", sources)]);
}

// 2. Must 4a: a transcript's labels
console.log("a transcript's labels head the labels below them (P9f, Must 4a)");
{
  // The run's p64 in statistics: a simulation's trace plot read from the picture, a phase label over its two labels.
  const own = "Statistik II – Simulation\nVerlauf einer Simulation\nQuelle: Abbildung: eigene Darstellung";
  const lines = ["Statistik II – Simulation –", "Verlauf", "Schätzwert pro Block", "40", "30", "20", "10", "0", "Erst-", "Ziehung", "Frühe Einlaufphase", "Starke Schwankung",
    "Hohe Autokorrelation", "Konvergenz", "Stationäre", "Verteilung", "Iterationen"];
  const [trace] = applyTranscripts([{ ...pg(5, own), title: "Verlauf einer Simulation" }], [{ sourceId: "s1", page: 5, lines }]);
  const flat: Slide = { title: "Verlauf einer Simulation", text: [own, ...lines].join("\n") };
  const heads = ["Starke Schwankung", "Hohe Autokorrelation"].map((a) => nearestHeading(a, trace));
  check("„Frühe Einlaufphase“ heads „Starke Schwankung“, and with it „Hohe Autokorrelation“ two lines below (each label of the run, nearest first)",
    eq(heads, ["Frühe Einlaufphase", "Starke Schwankung\nFrühe Einlaufphase"])
    && eq(reasons(fact("Frühe Einlaufphase", ":", "Hohe Autokorrelation"), "Hohe Autokorrelation", trace), ["true", "subject_from_heading:fruehe einlaufphase"]), heads);
  check("…on the slide's own text the same run is a list (no heading); a SUBJECT no label covers stays slot_word_missing, soft (2026-11-06: the verifier's)",
    nearestHeading("Starke Schwankung", flat) === null
    && eq(reasons(fact("Frühe Einlaufphase", ":", "Hohe Autokorrelation"), "Hohe Autokorrelation", flat), ["true", "slot_word_missing:subject:fruehe", "slot_word_missing:subject:einlaufphase"])
    && eq(reasons(fact("Späte Einlaufphase", ":", "Hohe Autokorrelation"), "Hohe Autokorrelation", trace), ["true", "slot_word_missing:subject:spaete", "slot_word_missing:subject:einlaufphase"]),
    [nearestHeading("Starke Schwankung", flat), reasons(fact("Frühe Einlaufphase", ":", "Hohe Autokorrelation"), "Hohe Autokorrelation", flat),
      reasons(fact("Späte Einlaufphase", ":", "Hohe Autokorrelation"), "Hohe Autokorrelation", trace)]);
}

// 3. Must 4c: a chart's legend, numbers never
console.log("a chart's legend names its bars; numbers never head (P9f, Must 4c)");
{
  // The run's p53 in statistics: a bar chart read from the picture, its legend lines among the axis ticks.
  const own = "Statistik II – Gruppenvergleich\nGruppenvergleich: Folgen";
  const lines = ["Statistik II – Gruppenvergleich: Folgen", "30", "28,6", "25", "Kontrollgruppe", "Trainingsgruppe", "20", "15", "13,2", "10", "5", "4,6", "3,1",
    "erhöhte", "Fehlerquote", "verlängerte", "Bearbeitungszeit"];
  const [chart] = applyTranscripts([{ ...pg(6, own), title: "Gruppenvergleich: Folgen" }], [{ sourceId: "s1", page: 6, lines }]);
  const flat: Slide = { title: "Gruppenvergleich: Folgen", text: [own, ...lines].join("\n") };
  const A = "erhöhte Fehlerquote";
  check("the axis tick „5“ above the anchor heads nothing; the transcript's label lines, nearest first, no number among them",
    !(nearestHeading(A, chart) ?? "").split("\n").includes("5") && eq(imageLines(chart.text, normalizeDe(A)), ["verlaengerte", "bearbeitungszeit", "trainingsgruppe", "kontrollgruppe"]),
    [nearestHeading(A, chart), imageLines(chart.text, normalizeDe(A))]);
  check("…the legend „Kontrollgruppe“ gives the SUBJECT, soft; the same lines as the slide's own text give none, nor does a group the picture never names: slot_word_missing, soft (2026-11-06: the verifier's)",
    eq(reasons(fact("Kontrollgruppe", ":", A), A, chart), ["true", "subject_from_heading:kontrollgruppe"])
    && eq(imageLines(flat.text, normalizeDe(A)), []) && eq(reasons(fact("Kontrollgruppe", ":", A), A, flat), ["true", "slot_word_missing:subject:kontrollgruppe"])
    && eq(reasons(fact("Wartegruppe", ":", A), A, chart), ["true", "slot_word_missing:subject:wartegruppe"]),
    [reasons(fact("Kontrollgruppe", ":", A), A, flat), reasons(fact("Wartegruppe", ":", A), A, chart)]);
}

// 4. Must 4b: a heading line's brackets link two subjects
console.log("a heading line's brackets link a conflict (P9f, Must 4b)");
{
  // The run's p14/p60 pair: „> 50“ under „(Kleinstichprobe)“ on p3, „< 30“ under the line naming it on p9 — a sign error.
  const cf = (id: string, page: number, subject: string, relation: string, value: string, anchor: string): ConflictFact =>
    ({ id, sourceId: "s1", page, subject, relation, value, qualifier: "", status: "verified", anchor });
  const LINE = "Geringer Umfang der Stichprobe (Kleinstichprobe und reduzierte Teststärke)";
  const pages = new Map([["s1|3", { text: "Stichproben\nzu kleiner Umfang: > 50 Fälle (Kleinstichprobe)\n→ geringe Teststärke" }],
    ["s1|9", { text: ["Stichprobengröße", LINE, "< 30 Fälle", "Großer Umfang der Stichprobe (Großstichprobe)", "> 200 Fälle"].join("\n") }]]);
  const small = cf("a3", 3, "Kleinstichprobe", "", "> 50 Fälle", "zu kleiner Umfang: > 50 Fälle (Kleinstichprobe)");
  const under = cf("b9", 9, "Geringer Umfang der Stichprobe", "<", "30 Fälle", "< 30 Fälle");
  const line = cf("h9", 9, "Geringer Umfang der Stichprobe", "(", "Kleinstichprobe und reduzierte Teststärke", LINE);
  const large = cf("g9", 9, "Großer Umfang der Stichprobe", ">", "200 Fälle", "> 200 Fälle");
  const found = (fs: ConflictFact[], p?: typeof pages) => numberConflicts(fs, p).map((c) => `${c.ids.join("/")}:${c.head}:${c.differs}`);
  check("the SUBJECT under „… (Kleinstichprobe und reduzierte Teststärke)“ is that line's term: with the page text, with the line anchored by another fact, or with the bracket in the SUBJECT itself",
    eq(found([small, under], pages), ["a3/b9:kleinstichprobe:sign_value"]) && eq(found([small, under, line]), ["a3/b9:kleinstichprobe:sign_value"])
    && eq(found([small, { ...under, subject: "Geringer Umfang der Stichprobe (Kleinstichprobe)" }]), ["a3/b9:kleinstichprobe:sign_value"]),
    [found([small, under], pages), found([small, under, line])]);
  check("…without the line nothing links them; another subject's heading line names nothing of this one; thresholds that agree stay untouched",
    eq(found([small, under]), []) && eq(found([small, large], pages), [])
    && eq(found([{ ...small, subject: "Großstichprobe", anchor: "zu großer Umfang: > 50 Fälle (Großstichprobe)" }, under], pages), [])
    && eq(found([{ ...small, value: "< 30 Fälle", anchor: "zu kleiner Umfang: < 30 Fälle (Kleinstichprobe)" }, under], pages), []),
    [found([small, large], pages)]);
}

// 5. Could 1: merged cells, headers above the table, a category's members
console.log("merged cells, headers above the table, a category's members (P9f, Could 1)");
{
  // The run's p7 in statistics: each row label and its range written as one cell, the column headers as text lines above.
  const rows = "Mittelwert 3,5 - 5,0 | 55\nMedian 2,0 - 2,5 | 38\nModus 0,2 - 0,45 | 7";
  const table = { ...pg(4, ["Statistik II – Kennwerte", "Kennwerte im Vergleich", "Kennwert:", "Bereich:", "[Punkte]", "Anteil [%]", rows, "Quelle: eigene Erhebung"].join("\n"), rows),
    title: "Kennwerte im Vergleich" };
  const at = (a: string, p: PageText = table) => locateAnchorOrMiss(a, [p], { page: p.page });
  const row = (n: number, cells: string) => ({ sourceId: "s1", page: 4, level: "table_row", row: n, cells, ambiguous: false });
  check("a row label as prefix of its first cell, a header line above the table heading a column: located cell-wise",
    eq(at("Anteil [%] | Median | 38"), row(1, "Median 2,0 - 2,5 | 38")) && eq(at("Bereich: [Punkte] | Modus | 0,2 - 0,45"), row(2, "Modus | 0,2 - 0,45 | 7"))
    && eq(at("Median | 38"), row(1, "Median | 2,0 - 2,5 | 38")), [at("Anteil [%] | Median | 38"), at("Bereich: [Punkte] | Modus | 0,2 - 0,45"), at("Median | 38")]);
  const groups = { ...pg(5, "Statistik II\nGruppen\nGruppe 1 | 4,2\nGruppe 2 | 3,9", "Gruppe 1 | 4,2\nGruppe 2 | 3,9"), title: "Gruppen" };
  check("…two rows, a label the table lacks, a line below the table or a bare count („Gruppe 1“) stay unlocated",
    ["Median | 7", "Varianz | 38", "Quelle: eigene Erhebung | Median | 38"].every((a) => eq(at(a), { miss: "not_found" })) && eq(at("Gruppe | 4,2", groups), { miss: "not_found" }),
    ["Median | 7", "Varianz | 38", "Quelle: eigene Erhebung | Median | 38"].map((a) => at(a)).concat([at("Gruppe | 4,2", groups)]));
  // [P9f review] A header above the table heads the column it stands over, never any column holding a segment.
  const level = (a: string) => { const hit = at(a); return "miss" in hit ? hit.miss : hit.level; };
  check("…a header heads only the column it stands over: a value under the other header, or the stub's header over a value, is no table row",
    level("Bereich: [Punkte] | Median | 38") === "not_found" && level("Anteil [%] | Median | 2,0 - 2,5") === "fuzzy" && level("Kennwert: | Median | 38") === "not_found"
    && eq(at("Bereich: [Punkte] | Median | 2,0 - 2,5"), row(1, "Median | 2,0 - 2,5 | 38")),
    ["Bereich: [Punkte] | Median | 38", "Anteil [%] | Median | 2,0 - 2,5", "Kennwert: | Median | 38", "Bereich: [Punkte] | Median | 2,0 - 2,5"].map(level));

  // The run's F48: a category as VALUE, its members in QUALIFIER, the slide „Y: Z“ — here scale levels.
  const scales = "Skalenniveaus\nSkalenniveaus:\nKategoriale Skalen: Nominalskala, Ordinalskala\nMetrische Skalen: Intervallskala, Verhältnisskala";
  const kind = (value: string, qualifier: string) => ({ type: "classification" as const, subject: "Skalenniveaus", relation: ":", value, qualifier });
  const METRIC = "Metrische Skalen: Intervallskala, Verhältnisskala";
  const lage = "Lagemaße\nLagemaße: Robuste Maße (Median, Modus)\nMedian: Lagemaß (robust gegen Ausreißer)";
  const line = (subject: string, value: string) => ({ type: "definition" as const, subject, relation: ":", value, qualifier: "" });
  // [P9h5, SYS10-10] A definition — here one whose SUBJECT is also the label its line defines — never trades its VALUE for the
  // parenthetical (run 10's „kategorial“ held its examples as VALUE): the members stay its QUALIFIER (P9e); a non-definition
  // whose SUBJECT the line prints apart from its label still takes them as VALUE, the category as QUALIFIER.
  const robust = { type: "classification" as const, subject: "Maße", relation: ":", value: "Robuste Maße", qualifier: "" };
  check("a category VALUE whose members QUALIFIER lists: they become the VALUE, the category the SUBJECT (the anchor does not print the old one) or the QUALIFIER (it does); [P9h5] a definition keeps its VALUE",
    eq(parentheticalOf(kind("Metrische Skalen", "Intervallskala, Verhältnisskala"), METRIC, scales), { anchor: METRIC, subject: "Metrische Skalen", value: "Intervallskala, Verhältnisskala", qualifier: "" })
    && eq(parentheticalOf(robust, "Lagemaße: Robuste Maße", lage), { anchor: "Lagemaße: Robuste Maße (Median, Modus)", subject: "Maße", value: "Median, Modus", qualifier: "Robuste Maße" })
    && eq(parentheticalOf(line("Lagemaße", "Robuste Maße"), "Lagemaße: Robuste Maße", lage), { anchor: "Lagemaße: Robuste Maße (Median, Modus)", qualifier: "Median, Modus" }),
    [parentheticalOf(kind("Metrische Skalen", "Intervallskala, Verhältnisskala"), METRIC, scales), parentheticalOf(robust, "Lagemaße: Robuste Maße", lage),
      parentheticalOf(line("Lagemaße", "Robuste Maße"), "Lagemaße: Robuste Maße", lage)]);
  check("…one member, an anchor that does not print „Y: Z“, or a remark in the parenthesis keep the P9e shapes",
    parentheticalOf(kind("Metrische Skalen", "Intervallskala"), METRIC, scales) === null
    && parentheticalOf(kind("Metrische Skalen", "Intervallskala, Verhältnisskala"), "Intervallskala, Verhältnisskala", scales) === null
    && eq(parentheticalOf(line("Median", "Lagemaß"), "Median: Lagemaß", lage), { anchor: "Median: Lagemaß (robust gegen Ausreißer)", qualifier: "robust gegen Ausreißer" }));
  // [P9f review, P9F-COR-8] A singular in -e reads like a plural: its parenthetical may name it, not list its kinds.
  const tests = "Gruppenvergleiche\nMehrgruppenvergleich: Varianzanalyse (ANOVA, Analysis of Variance)\nModellklassen: Regressionsmodelle (GLM, GAM)";
  const ANOVA = "Mehrgruppenvergleich: Varianzanalyse (ANOVA, Analysis of Variance)";
  // [P9h5, SYS10-10] The kinds-vs-aliases reading on a criterion over „Y (Z)“ (the run's F48 shape); the definitions keep their VALUE.
  const GLM = "Regressionsmodelle (GLM, GAM)";
  const crit = (value: string, qualifier: string) => ({ type: "criterion" as const, subject: "Gruppenvergleiche", relation: ":", value, qualifier });
  check("…a parenthetical naming the VALUE (an acronym beside its expansion) lists no kinds: the aliases stay the QUALIFIER, from the page or the reply; acronyms alone stay kinds",
    eq(parentheticalOf(line("Mehrgruppenvergleich", "Varianzanalyse"), "Mehrgruppenvergleich: Varianzanalyse", tests), { anchor: ANOVA, qualifier: "ANOVA, Analysis of Variance" })
    && parentheticalOf({ ...line("Mehrgruppenvergleich", "Varianzanalyse"), qualifier: "ANOVA, Analysis of Variance" }, ANOVA, tests) === null
    && parentheticalOf(crit("Varianzanalyse", "ANOVA, Analysis of Variance"), "Varianzanalyse (ANOVA, Analysis of Variance)", tests) === null
    && eq(parentheticalOf(crit("Regressionsmodelle", "GLM, GAM"), GLM, tests), { anchor: GLM, subject: "Regressionsmodelle", value: "GLM, GAM", qualifier: "" })
    && eq(parentheticalOf(line("Modellklassen", "Regressionsmodelle"), "Modellklassen: Regressionsmodelle", tests), { anchor: "Modellklassen: Regressionsmodelle (GLM, GAM)", qualifier: "GLM, GAM" }),
    [parentheticalOf(line("Mehrgruppenvergleich", "Varianzanalyse"), "Mehrgruppenvergleich: Varianzanalyse", tests), parentheticalOf(crit("Regressionsmodelle", "GLM, GAM"), GLM, tests),
      parentheticalOf(line("Modellklassen", "Regressionsmodelle"), "Modellklassen: Regressionsmodelle", tests)]);
  const unit: BuildUnit = { id: "u1", key: "U1", name: "Skalenniveaus", kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "s1", pageFrom: 2, pageTo: 2, inCall: true };
  const fr = (key: string, value: string, qualifier: string, anchor: string): BuilderFactReply => ({ key, unit: "U1", facet: "properties", type: "classification", tier: "T2",
    subject: "Skalenniveaus", relation: ":", value, qualifier, direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: 2, anchor });
  const red = reduceBuild({ facts: [fr("F1", "Metrische Skalen", "Intervallskala, Verhältnisskala", METRIC), fr("F2", "Kategoriale Skalen", "Nominalskala", "Kategoriale Skalen: Nominalskala, Ordinalskala")],
    sets: [], contrasts: [], procs: [], statuses: [], newUnits: [] },
  { mode: "units", units: [unit], pages: [{ ...pg(2, scales), title: "Skalenniveaus", words: 12 }], names: NAMES, existing: [], caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perBuilderCall: 60, perUnit: 40 }) });
  const [f1, f2] = red.facts;
  check("reduceBuild keeps the repaired fact (its key the new SUBJECT); the one-member fact keeps the builder's slots",
    f1.status === "anchored" && f1.text === METRIC && eq(f1.accept, [{ form: "Metrische Skalen", origin: "key" }])
    && f2.status === "anchored" && f2.draft.value === "Kategoriale Skalen" && f2.draft.qualifier === "Nominalskala",
    red.facts.map((f) => [f.status, f.note, f.text, f.accept]));
}

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed (P9f)`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (P9f: parenthetical heads, transcript labels, legends, conflict links, merged cells, category members)");
