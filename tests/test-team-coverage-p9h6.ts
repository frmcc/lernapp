// @suite conceptknowledge
// Konzept-Lernen P9h6 (part A, item 8 = run-13 S3), pure: the lines builders left unwritten on pages with kept facts and their gap call.
/**
 * Statistics only (root rule 12): Statistik I's lines as run 13 stored them (Schäfer, lecture 1: p16–p18, p24–p28) and maths
 * lines. No database, no model call. Evidence (ORCHESTRATOR-NOTES „Runs 12–13 judged …“ item 8, knowledge-K13-1): the src comments.
 *
 *   §1 `concept-open-lines.ts › openLinesIn` / `› openLinesOf` on run 13's pages with their kept anchors: p26's arrow tail +
 *      QUALITATIV and QUANTITATIV + its arrow, p25's two runs (its lead-in with its three items one run), p28's AV half, p17's two
 *      blocks; none on p24 (written whole) and p27 (a list heading over written items).
 *   §2 what reads as body and what covers: the title, the header above it, a running line, a „Quelle:“ line and a page number
 *      never, [P9h6 review FID-1] nor a citation line, and a whole attributed quotation is a motto; a figure or image anchor covers nothing; a page without a kept text-anchored fact, or with none code finds, has none;
 *      a held or cap-dropped fact covers like a taught one (`› keptFact`); a word healed across a line break; count words aside.
 *   §3 the gap plan: `concept-knowledge.ts › computeCoverage` (counts unchanged, `openLines`, `gapCalls`), `concept-open-lines.ts ›
 *      gapPlanOf` (the uncovered calls first with their room, one open-line call after them, none once two uncovered calls are
 *      planned, never a shared call), `concept-knowledge.ts › planGapTasks` (gapLines only on the open-line call).
 * The call's input as composed and the measure line: tests/test-team-unwritten-p9h6.ts (size cap).
 */
// SECTIONS (grep "^// §"):
//   §1 run 13's pages · §2 body and cover · §3 the gap plan
import { GAP_CALLS_MAX, GAP_PAGES_PER_CALL, computeCoverage, planGapTasks, type KnowledgePage, type PageRef, type PlanUnit } from "../src/lib/concepts/concept-knowledge";
import { OPEN_LINE_WORDS, citationLine, gapLinesOf, gapPlanOf, keptFact, openLinesIn, openLinesOf } from "../src/lib/concepts/concept-open-lines";
import type { CoverageFact } from "../src/lib/concepts/concept-settle-coverage";
import { builderRoomOf, gapRoomOf } from "../src/lib/concepts/concept-settle";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// Run 13's pages as stored (Statistik I, slides-5: „→“ read from the symbol font).
const S = "src-stat1";
const HEAD = "ZUM WARMWERDEN – WARUM STATISTIK?", SCREEN = "Beispiel: Brustkrebs-Screening bei Frauen", VAR = "VARIABLEN IN DER PSYCHOLOGIE", HYP = "HYPOTHESEN IN DER PSYCHOLOGIE";
const QUELLE = "Quelle: https://www.rwi-essen.de/presse/wissenschaftskommunikation/unstatistik/detail/relative-risiken-absolute-verwirrung-warum-dasmammographie-screening-nicht-haelt-was-es-verspricht";
const TRICK = ["Der statistische Trick besteht darin, dass man absolutes Risiko und relatives Risiko", "durcheinanderbringt:"];
const TEXT: Record<number, string[]> = {
  16: [HEAD, SCREEN, "Fazit des Leibniz-Institut für Wirtschaftsforschung:", "Wie kommen die Berichte nun aber zu der Behauptung, dass das Screening die", "Sterblichkeit um 20 – 30% verringert?", QUELLE],
  17: [HEAD, SCREEN, ...TRICK, "- Man berichtet nur die Reduktion der Brustkrebssterblichkeit", "- Unterschlagen wird, dass sich die Sterblichkeit von 5 auf 4 in je 1.000 Frauen",
    "reduziert, also um 1 in 1.000, oder um 0,1 Prozentpunkte (absolute Reduktion des", "Risikos)", "- Stattdessen präsentiert man diesen Effekt als relative Reduktion des Risikos von",
    "20 Prozent (von 5 auf 4), oft aufgerundet auf 30 Prozent → damit wird die sehr", "geringe Basisrate der Erkrankung ignoriert", "- Diese Darstellungsweise überhöht den winzigen Effekt dramatisch", QUELLE],
  18: [HEAD, SCREEN, ...TRICK, "1000 Frauen ohne", "Screening in 10 Jahren", "1000 Frauen mit", "Screening in 10 Jahren"],
  24: [HYP, "Hypothesen: vorläufige/vermutete", "Antworten auf Forschungsfragen", "§ verbinden Theorie und Empirie", "§ kommen aus Alltag oder aus", "Theorien/Modellen",
    "§ sollten widerlegbar und", "operationalisierbar sein", "§ können am Anfang oder am Ende des", "Forschungsprozesses auftauchen", "HYPOTHESEN"],
  25: [VAR, "Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten", "betreffen", "§ sie zu beschreiben, erklären, vorherzusagen und verändern ist das zentrale",
    "Anliegen der Psychologie", "§ Merkmale können von Person zu Person variieren (inter-individuell) oder innerhalb",
    "einer Person über verschiedene Zeitpunkte oder Situationen hinweg (intraindividuell)", "Variablen lassen sich unterscheiden", "§ nach der Art ihrer Ausprägungen",
    "§ nach ihrer Beobachtbarkeit", "§ nach ihrer Rolle im Forschungsprozess (bei Experimenten)", "VARIABLEN"],
  26: [VAR, "Möglichkeiten der Ausprägungen von Variablen", "§ kategorial: mehrere Ausprägungen, die verschiedenen Kategorien", "entsprechen (Geschlecht, Schulabschluss, Musikgeschmack)",
    "- Sonderform: dichotom/binär: nur 2 mögliche Ausprägungen (schwanger/nicht schwanger, Raucher/Nichtraucher, krank/gesund → Keine echten Zahlen – keine Rechenoperationen möglich",
    "QUALITATIV", "§ diskret: endliche Anzahl möglicher Ausprägungen (Anzahl von", "Geschwistern, Fehlern) → können gezählt werden",
    "§ kontinuierlich/stetig: prinzipiell unendliche Anzahl möglicher", "Ausprägungen (Alter, Intelligenz, Temperatur) → müssen gemessen", "werden", "QUANTITATIV",
    "→ Echte Zahlen – Rechenoperationen möglich"],
  27: [VAR, "Zwei Möglichkeiten der Beobachtbarkeit von Variablen", "§ manifest: direkt messbar oder beobachtbar (Alter, Geschlecht, Herzfrequenz,", "Schulnoten, Einkommen)",
    "§ latent: nicht direkt messbar oder beobachtbar – die Ausprägungen der Variablen", "müssen erschlossen werden (Intelligenz, Einstellung gegenüber Minderheiten,", "Wohlbefinden)"],
  28: [VAR, "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei", "Experimenten)", "§ unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable",
    "erfasst (z.B. Hintergrundmusik in Supermarkt A, aber nicht in Supermarkt B)", "→ Unabhängige Variable (UV)",
    "§ abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A", "und B) oder beschreibt das interessierende Merkmal", "→ Abhängige Variable (AV)"],
};
const TITLE: Record<number, string> = { 16: SCREEN, 17: SCREEN, 18: SCREEN, 24: HYP, 25: VAR, 26: VAR, 27: VAR, 28: VAR };
const words = (lines: readonly string[]) => lines.join(" ").split(/\s+/).filter(Boolean).length;
const page = (n: number, lines: readonly string[] = TEXT[n], o: Partial<KnowledgePage> = {}): KnowledgePage => ({
  sourceId: S, page: n, title: TITLE[n] ?? lines[0] ?? "", text: lines.join("\n"), tableText: "", figureHeavy: false, textless: false, words: words(lines), ...o,
});
// The kept anchors as run 13 stored them (all text-anchored and verified).
const ANCHORS: Record<number, string[]> = {
  17: ["Sterblichkeit von 5 auf 4 in je 1.000 Frauen reduziert, also um 1 in 1.000, oder um 0,1 Prozentpunkte (absolute Reduktion des Risikos)",
    "relative Reduktion des Risikos von 20 Prozent (von 5 auf 4), oft aufgerundet auf 30 Prozent"],
  24: ["Hypothesen: vorläufige/vermutete Antworten auf Forschungsfragen", "verbinden Theorie und Empirie", "kommen aus Alltag oder aus Theorien/Modellen",
    "sollten widerlegbar und operationalisierbar sein", "können am Anfang oder am Ende des Forschungsprozesses auftauchen"],
  25: ["Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen", "Merkmale können von Person zu Person variieren (inter-individuell)",
    "Merkmale können von Person zu Person variieren (inter-individuell) oder innerhalb einer Person über verschiedene Zeitpunkte oder Situationen hinweg (intraindividuell)"],
  26: ["kategorial: mehrere Ausprägungen, die verschiedenen Kategorien entsprechen (Geschlecht, Schulabschluss, Musikgeschmack)",
    "Sonderform: dichotom/binär: nur 2 mögliche Ausprägungen (schwanger/nicht schwanger, Raucher/Nichtraucher, krank/gesund",
    "diskret: endliche Anzahl möglicher Ausprägungen (Anzahl von Geschwistern, Fehlern) → können gezählt werden",
    "kontinuierlich/stetig: prinzipiell unendliche Anzahl möglicher Ausprägungen (Alter, Intelligenz, Temperatur) → müssen gemessen werden"],
  27: ["manifest: direkt messbar oder beobachtbar (Alter, Geschlecht, Herzfrequenz, Schulnoten, Einkommen)",
    "latent: nicht direkt messbar oder beobachtbar – die Ausprägungen der Variablen müssen erschlossen werden (Intelligenz, Einstellung gegenüber Minderheiten, Wohlbefinden)"],
  28: ["unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable erfasst (z.B. Hintergrundmusik in Supermarkt A, aber nicht in Supermarkt B)",
    "abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A und B)"],
};
const PAGES = [16, 17, 18, 24, 25, 26, 27, 28].map((n) => page(n));
const fact = (pg: number, anchor: string, o: Partial<CoverageFact> = {}): CoverageFact => ({
  sourceId: S, page: pg, lectureId: "L1", status: "verified", teachable: true, figure: false, note: null, anchor, anchorKind: "text", ...o,
});
const FACTS: CoverageFact[] = Object.entries(ANCHORS).flatMap(([pg, as]) => as.map((a) => fact(Number(pg), a)));
const OPEN = {
  17: ["Der statistische Trick besteht darin, dass man absolutes Risiko und relatives Risiko durcheinanderbringt: - Man berichtet nur die Reduktion der Brustkrebssterblichkeit - Unterschlagen wird, dass sich die",
    "→ damit wird die sehr geringe Basisrate der Erkrankung ignoriert - Diese Darstellungsweise überhöht den winzigen Effekt dramatisch"],
  25: ["sie zu beschreiben, erklären, vorherzusagen und verändern ist das zentrale Anliegen der Psychologie",
    "Variablen lassen sich unterscheiden § nach der Art ihrer Ausprägungen § nach ihrer Beobachtbarkeit § nach ihrer Rolle im Forschungsprozess (bei Experimenten) VARIABLEN"],
  26: ["→ Keine echten Zahlen – keine Rechenoperationen möglich QUALITATIV", "QUANTITATIV → Echte Zahlen – Rechenoperationen möglich"],
  28: ["oder beschreibt das interessierende Merkmal → Abhängige Variable (AV)"],
};

// §1 run 13's pages
console.log("§1 run 13's pages: the lines their builders left unwritten (openLinesIn, openLinesOf)");
{
  const open = openLinesIn(PAGES, FACTS);
  check("pages with open lines, in page order: p17, p25, p26, p28 — none on p24 (written whole) or p27 (its list heading over written items); p16 and p18 keep no fact",
    eq(open.map((o) => o.page), [17, 25, 26, 28]), open.map((o) => o.page));
  const at = (n: number) => open.find((o) => o.page === n)?.lines;
  check("p26 as stored: the dichotom line's arrow tail with QUALITATIV, and QUANTITATIV with its arrow line (E13)", eq(at(26), OPEN[26]), at(26));
  check("p25: „sie zu beschreiben … Anliegen der Psychologie“, and its lead-in with its three items as ONE run (E10)", eq(at(25), OPEN[25]), at(25));
  check("p28: „oder beschreibt das interessierende Merkmal“ and its arrow line „→ Abhängige Variable (AV)“ form one run (K13-5's AV half)", eq(at(28), OPEN[28]), at(28));
  check("p17: the „statistischer Trick“ block and the Basisrate / „überhöht“ lines; „Stattdessen präsentiert man diesen Effekt als“ (3 content words) none",
    eq(at(17), OPEN[17]) && OPEN_LINE_WORDS === 4, at(17));
  check("p27: „Zwei Möglichkeiten der Beobachtbarkeit von Variablen“ over its written „§ manifest“ / „§ latent“ is a heading — none", eq(openLinesOf(page(27), ANCHORS[27], new Set()), []));
  const def = "Variable: Menge von Merkmalsausprägungen (mind. 2)";
  const bare = page(27, [VAR, def, "Zwei Möglichkeiten der Beobachtbarkeit von Variablen", "§ manifest: direkt messbar oder beobachtbar", "§ latent: nicht direkt messbar oder beobachtbar"]);
  check("…the same heading over unwritten items runs on into them and is one open line", eq(openLinesOf(bare, [def], new Set()),
    ["Zwei Möglichkeiten der Beobachtbarkeit von Variablen § manifest: direkt messbar oder beobachtbar § latent: nicht direkt messbar oder beobachtbar"]));
  const p28 = TEXT[28];
  const arrowHead = page(28, [VAR, "→ Die Rolle der Variablen im experimentellen Forschungsprozess", ...p28.slice(3)]);
  check("…a run holding an arrow is no heading, however it ends", openLinesOf(arrowHead, ANCHORS[28], new Set())[0] === "→ Die Rolle der Variablen im experimentellen Forschungsprozess",
    openLinesOf(arrowHead, ANCHORS[28], new Set()));
}

// §2 body and cover
console.log("§2 what reads as body and what covers");
{
  const median = "Der Median teilt die geordnete Stichprobe in zwei gleich große Hälften";
  const lage = (lines: string[], o: Partial<KnowledgePage> = {}) => ({ ...page(5, ["Lagemaße der deskriptiven Statistik im Überblick", median, ...lines]), title: "Lagemaße der deskriptiven Statistik im Überblick", ...o });
  check("the title line never counts (5 content words, uncovered); with no title it would",
    eq(openLinesOf(lage([]), [median], new Set()), []) && eq(openLinesOf(lage([], { title: "" }), [median], new Set()), ["Lagemaße der deskriptiven Statistik im Überblick"]));
  const header = page(5, ["Deskriptive Statistik – Kennwerte der Lage und Streuung", "Lagemaße", median]);
  check("…nor the header the extractor prints above the title", eq(openLinesOf({ ...header, title: "Lagemaße" }, [median], new Set()), [])
    && eq(openLinesOf({ ...header, title: "" }, [median], new Set()), ["Deskriptive Statistik – Kennwerte der Lage und Streuung Lagemaße"]));
  const glued = page(5, ["Deskriptive Statistik der Kennwerte – Lagemaße", median]);
  check("…nor a header line the title is glued onto after a dash („ZUM WARMWERDEN – WARUM STATISTIK?“)", eq(openLinesOf({ ...glued, title: "Lagemaße" }, [median], new Set()), []));
  check("a „Quelle: https://…“ line never counts (run 13's p16 and p17)", eq(openLinesOf(lage([QUELLE]), [median], new Set()), [])
    && eq(openLinesIn([page(16)], [fact(16, "Fazit des Leibniz-Institut für Wirtschaftsforschung:")]).flatMap((o) => o.lines),
      ["Wie kommen die Berichte nun aber zu der Behauptung, dass das Screening die Sterblichkeit um 20 – 30% verringert?"]));
  // [P9h6 review FID-1] Citations and mottos (Psychosomatik's p5 attributions and p42 references were open lines; statistics stand-ins).
  const motto = ["„Statistik ist die Grammatik der empirischen Wissenschaften“", "(Karl Pearson, 1892)"], refs = ["*: Cohen J et al. (1992) A power primer for psychological research.",
    "Psychological Bulletin 112:155 – 159.", "(J. Bortz, Statistik für Human- und Sozialwissenschaftler, Springer Verlag 2010)"];
  check("[P9h6 review FID-1] citation lines are no body (`citationLine`: an attribution in brackets, „et al.“, a journal's volume and pages); a whole quotation with its attribution below is a motto, none",
    eq(openLinesOf(lage(motto), [median], new Set()), []) && eq(openLinesOf(lage(refs), [median], new Set()), []) && refs.every(citationLine) && citationLine(motto[1])
    && !citationLine("Anscombe (1973) zeigte vier Datensätze mit gleichen Kennwerten") && !citationLine("Müller et al. (2010) zeigten, dass der Median robust ist")
    && !citationLine("Der Median ist robust gegenüber Ausreißern"));
  check("…the same quotation without its attribution, and a quoted definition's open tail above one, stay open lines",
    eq(openLinesOf(lage(motto.slice(0, 1)), [median], new Set()), [motto[0]])
    && eq(openLinesOf(lage(["„Der Mittelwert ist die Summe der Werte geteilt durch ihre Anzahl.", "Er reagiert empfindlich auf jeden einzelnen Ausreißer.“", motto[1]]),
      [median, "Der Mittelwert ist die Summe der Werte geteilt durch ihre Anzahl."], new Set()), ["Er reagiert empfindlich auf jeden einzelnen Ausreißer.“"]));
  const run = "Statistik I · Sommersemester · Kennwerte und Verteilungen";
  const deck = [6, 7, 8].map((n) => ({ ...page(n, ["Streuungsmaße", median, run]), title: "Streuungsmaße" }));
  check("a running line (printed on three pages in a row) never counts; on one page alone it would",
    eq(openLinesIn(deck, deck.map((p) => fact(p.page, median))), []) && eq(openLinesIn(deck.slice(0, 1), [fact(6, median)]).flatMap((o) => o.lines), [run]));
  const robust = ["Der Median ist robust", "12", "gegenüber Ausreißern"];
  check("a page-number line is no body and ends a run: „Der Median ist robust“ (3) and „gegenüber Ausreißern“ (2) stay none",
    eq(openLinesOf(lage(robust), [median], new Set()), []) && eq(openLinesOf(lage(["Der Median ist robust", "gegenüber Ausreißern"]), [median], new Set()), ["Der Median ist robust gegenüber Ausreißern"]));
  const kinds = (kind: string) => FACTS.filter((f) => f.page === 26).map((f) => ({ ...f, anchorKind: kind }));
  check("a figure or image anchor covers nothing: p26 with only picture-read anchors has no open lines (no text anchor)",
    eq(openLinesIn([page(26)], kinds("image")), []) && eq(openLinesIn([page(26)], kinds("figure")), []));
  const mixed = openLinesIn([page(26)], [FACTS.find((f) => f.page === 26) as CoverageFact, ...kinds("image").slice(1)]).flatMap((o) => o.lines);
  check("…beside a text anchor the lines only an image anchor quotes stay open (the dichotom, diskret and stetig lines)",
    mixed.some((l) => l.startsWith("Sonderform: dichotom/binär")) && mixed.some((l) => l.includes("diskret: endliche Anzahl")), mixed);
  const as = (o: Partial<CoverageFact>) => FACTS.filter((f) => f.page === 26).map((f) => ({ ...f, teachable: false, ...o }));
  check("a page without kept facts has none: dropped by a check, or awaiting nothing; a held or cap-dropped fact covers like a taught one (`keptFact`)",
    eq(openLinesIn([page(26)], as({ status: "dropped", note: "slots:qualifier_missing" })), []) && eq(openLinesIn([page(26)], as({ status: "duplicate" })), [])
    && eq(openLinesIn([page(26)], as({ status: "cap_held", note: "cap_held:T2:unit" }))[0]?.lines, OPEN[26])
    && eq(openLinesIn([page(26)], as({ status: "dropped", note: "cap:T3" }))[0]?.lines, OPEN[26])
    && keptFact({ status: "anchored", teachable: true }) && !keptFact({ status: "anchored", teachable: false }));
  check("a page none of whose kept anchors code finds has none (it cannot tell what was written)", eq(openLinesIn([page(26)], [fact(26, "Fakt 1"), fact(26, "Fakt 2")]), []));
  const sd = page(9, ["Streuungsmaße", "Die Standardab-", "weichung ist die Wurzel der Varianz", "Die Spannweite ist die Differenz zwischen größtem und kleinstem Wert",
    "Der Interquartilsabstand umfasst die mittleren 50 Prozent der Werte"], { title: "Streuungsmaße" });
  check("a word written whole where the slide breaks it over a line („Standardab-“ ⏎ „weichung“) is covered by its letters",
    eq(openLinesOf(sd, ["Die Standardabweichung ist die Wurzel der Varianz", "Die Spannweite ist die Differenz zwischen größtem und kleinstem Wert"], new Set()),
      ["Der Interquartilsabstand umfasst die mittleren 50 Prozent der Werte"]));
  const counted = (line: string) => openLinesOf(lage([line]), [median], new Set());
  check("count words aside: „Drei Lagemaße: Median, Modus“ holds 3 content words — none; „Robuste Lagemaße: Median, Modus“ 4 — open",
    eq(counted("Drei Lagemaße: Median, Modus"), []) && eq(counted("Robuste Lagemaße: Median, Modus"), ["Robuste Lagemaße: Median, Modus"]));
  check("a picture body reads none (its words are a picture's); `only` limits the pages read", eq(openLinesIn([page(26, TEXT[26], { pictureBody: true })], FACTS), [])
    && eq(openLinesIn(PAGES, FACTS, [{ sourceId: S, page: 26 }]).map((o) => o.page), [26]));
  const transcribed = page(26, [...TEXT[26], "[aus Bild gelesen]", "Diese Zeile steht nur im Bild und ist keine gedruckte Zeile der Folie"]);
  check("a transcript below the mark is no printed line", eq(openLinesIn([transcribed], FACTS)[0]?.lines, OPEN[26]));
}

// §3 the gap plan
console.log("§3 the gap plan (computeCoverage, gapPlanOf, planGapTasks)");
const filler = (n: number) => page(n, ["Kennwerte", ...Array.from({ length: 5 }, (_, i) => `Satz ${i + 1}: Die Varianz ist die mittlere quadrierte Abweichung der Werte von ihrem Mittelwert.`)], { title: "Kennwerte" });
const UNCOVERED = [5, 7, 8, 9, 12, 14, 19, 23];
const UNITS: PlanUnit[] = [
  { id: "u-risk", kind: "Construct", precision: true, kern: true, tier: "T1", sourceId: S, pageFrom: 17, pageTo: 17 },
  { id: "u-var", kind: "Construct", precision: true, kern: false, tier: "T2", sourceId: S, pageFrom: 25, pageTo: 28 },
];
{
  const pages = [...UNCOVERED.map(filler), ...PAGES].sort((a, b) => a.page - b.page);
  const cov = computeCoverage(pages, FACTS, [], []);
  const plain = computeCoverage(pages, FACTS.map((f) => ({ ...f, anchor: undefined, anchorKind: undefined })), [], []);
  const without = (c: object) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== "openLines" && k !== "gapCalls"));
  const counts = without(cov), plainCounts = without(plain);
  check("`uncovered`, coveredPages and every count are the anchors' as before (they read no anchor)", eq(counts, plainCounts) && eq(cov.uncovered.map((p) => p.page), UNCOVERED), counts);
  check("run 13's plan: gap:0 = the uncovered [5, 7, 8, 9, 12, 14, 19, 23] as today, then ONE call of the open-line pages [17, 25, 26, 28] with their lines",
    eq(cov.gapCalls.map((c) => c.map((p) => p.page)), [UNCOVERED, [17, 25, 26, 28]]) && cov.gapCalls[0].every((p) => !("lines" in p))
    && eq(cov.gapCalls[1].find((p) => p.page === 26)?.lines, OPEN[26]) && eq(cov.openLines.map((o) => o.page), [17, 25, 26, 28]), cov.gapCalls);
  check("…without anchors (a fact read before P9h6) the plan is today's alone", eq(plain.gapCalls.map((c) => c.map((p) => p.page)), [UNCOVERED]) && eq(plain.openLines, []));
  const nine = computeCoverage([...pages, filler(29)].sort((a, b) => a.page - b.page), FACTS, [], []);
  check("two uncovered calls planned (9 uncovered pages): no open-line call — the open lines stay named, unplanned",
    eq(nine.gapCalls.map((c) => c.map((p) => p.page)), [UNCOVERED, [29]]) && nine.openLines.length === 4, nine.gapCalls);
  const done = computeCoverage(pages, FACTS, [], [], { gapDone: true });
  check("once the upload had its gap builds: no call, the open lines still listed", eq(done.gapCalls, []) && done.openLines.length === 4);
  const only = computeCoverage(PAGES, FACTS, [], []);
  check("no uncovered page: the open-line call is the first", eq(only.gapCalls.map((c) => c.map((p) => p.page)), [[17, 25, 26, 28]]));

  const opens = Array.from({ length: 10 }, (_, i) => ({ sourceId: S, page: 30 + i, lines: [`Zeile ${i}`] }));
  const ref = (n: number): PageRef => ({ sourceId: S, page: n });
  const plan = gapPlanOf([ref(3), ref(4)], opens, GAP_PAGES_PER_CALL, GAP_CALLS_MAX);
  check("gapPlanOf: an open-line page never shares a call with an uncovered one; at most GAP_PAGES_PER_CALL of them, in page order",
    eq(plan.map((c) => c.map((p) => p.page)), [[3, 4], [30, 31, 32, 33, 34, 35, 36, 37]]) && eq(plan[1][0].lines, ["Zeile 0"]) && !("lines" in plan[0][0]));
  check("…the uncovered pages keep both calls, 16 pages at most, and their room (none left for open lines)",
    eq(gapPlanOf(Array.from({ length: 17 }, (_, i) => ref(i + 1)), opens, 8, 2).map((c) => c.length), [8, 8]) && eq(gapPlanOf([], [], 8, 2), []));

  const tasks = planGapTasks(cov.gapCalls, UNITS);
  const [g0, g1] = tasks;
  check("planGapTasks: gap:0's input is today's, key for key (no gapLines)", eq(Object.keys(g0.input), ["family", "unitIds", "pages", "mode", "gapPages", "chunkOrder", "room"])
    && eq(g0.input.pages, UNCOVERED.map(ref)) && eq(g0.input.room, gapRoomOf(builderRoomOf(UNITS), 8)) && g0.key === "gap:0", g0.input);
  check("…gap:1 carries the lines (gapLines), its pages plain refs, the room of its own 4 pages (`gapRoomOf`, unchanged)", g1.key === "gap:1"
    && eq(g1.input.pages, [17, 25, 26, 28].map(ref)) && eq(g1.input.gapPages, g1.input.pages) && eq(g1.input.gapLines?.map((g) => g.page), [17, 25, 26, 28])
    && eq(g1.input.gapLines?.[2].lines, OPEN[26]) && eq(g1.input.room, gapRoomOf(builderRoomOf(UNITS), 4)) && !JSON.stringify(g1.input.pages).includes("lines"), g1.input);
  check("gapLinesOf: plain refs and the pages' lines; none for a call of uncovered pages", eq(gapLinesOf(cov.gapCalls[0]).lines, []) && eq(gapLinesOf(cov.gapCalls[1]).refs, [17, 25, 26, 28].map(ref)));
}

if (failures) {
  console.error(`\n${failures} P9h6 coverage check(s) failed.`);
  process.exit(1);
}
console.log("\nAll P9h6 coverage checks passed.");
