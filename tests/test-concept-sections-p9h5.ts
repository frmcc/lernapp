// @suite conceptanchor
/**
 * Konzept-Lernen team engine — P9h5 part A, Must 4 (SYS10-5) and Should SYS10-10 (ORCHESTRATOR-NOTES „Real-run findings — tenth
 * live run (2026-10-04, Statistik I, P9h4, …)“ and „Orchestrator decisions on the tenth run (2026-10-04) → P9h5 in two parts …“).
 * Run 10's R9 and R11 („… im Experiment“) retired OFF_CONTEXT for the slide's own word: p28's set lost its name „Zwei
 * Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei ⏎ Experimenten)“ to its unit's, and p26–p28 gave their facts only
 * the hidden slide title; p23's transcript filed F18 („5. Operationalisierung“) under „bei explorativer Forschung“ and F22 („10.
 * Implikation für die Theorie“) under the step „Interpretation“; the studied „kategorial“ row held its examples as VALUE. Pins:
 *   §1 `concept-page-sections.ts › sectionOf`: a text page's anchor takes the nearest list head over its bullet run (wrapped,
 *      bracketed, „à“ or „→“, on one line too — the withdrawn `› nearestHeading` variant returned null on p28), never a sentence
 *      or a footnote's line; a heading farther up loses to it; a transcript's heading needs its mark („:“ labels its next line or
 *      its bullets, a section word heads a bullet line); a label run's items head nothing; an anchor right under a bullet run it
 *      does not continue is unknown, its wrapped rest walks on. [P9h5 review, COR-2] A section word over its content heads it
 *      („Varianz ⏎ Definition ⏎ Mittlere quadrierte Abweichung …“, „… ⏎ Interpretation ⏎ …“, „… ⏎ Voraussetzungen ⏎ …“):
 *      only a list of sections (a section word beside another) heads nothing.
 *   §2 `concept-set-name.ts › printedSetName`: a name with its own parenthetical kept whole when the page prints it so; a
 *      parenthetical the page lacks keeps the fallbacks; one listing the members leaves the name without it; through `reduceBuild`.
 *   §3 `concept-build-repairs.ts › parentheticalOf`: never a VALUE swap for a fact filed as a definition or whose SUBJECT is the
 *      label its line defines (as printed or inflected); an „AIDS-definierende Malignome“-shaped line still swaps; through `reduceBuild`.
 *   §4 `team-items-context.ts › sectionLine`: p28's CONTEXT lines carry „(bei Experimenten)“ — the section in front of a plain
 *      fact, the set's name on a member.
 * Test content: statistics (root rule 12) — Statistik I (lecture 1, Schäfer) as the intake reads its text layer, run 10's p23
 * transcript, and statistics fixtures.
 */
// SECTIONS (grep "^// §"):
//   §1 sections · §2 set names · §3 parentheticals · §4 CONTEXT lines

import { nameLexicon } from "../src/lib/concepts/concept-anchor";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { parentheticalOf } from "../src/lib/concepts/concept-build-repairs";
import { factCapsOf, type BuildUnit, type BuilderFactReply, type BuilderReply } from "../src/lib/concepts/concept-knowledge";
import { sectionOf } from "../src/lib/concepts/concept-page-sections";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { printedSetName } from "../src/lib/concepts/concept-set-name";
import { sectionLine } from "../src/lib/quiz/team-items-context";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const page = (title: string, ...lines: string[]) => ({ title, text: lines.join("\n") });

// Statistik I, lecture 1 (Schäfer): the text layer as the intake reads it (run 10's ConceptSourcePage rows), p23 with its transcript.
const VAR = "VARIABLEN IN DER PSYCHOLOGIE";
const HEAD28 = "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)";
const P23 = page("DER FORSCHUNGSPROZESS", "DER FORSCHUNGSPROZESS", "[aus Bild gelesen]", "Wundern, Raten, Fragen", "bei konfirmatorischer Forschung:", "Theorie",
  "bei konfirmatorischer Forschung:", "Forschungshypothese", "bei explorativer Forschung:", "Forschungsfrage", "Operationalisierung",
  "Durchführung der Studie und Messung", "Daten", "Datenanalyse", "Interpretation", "Implikation für die Theorie");
const P24 = page("HYPOTHESEN IN DER PSYCHOLOGIE", "HYPOTHESEN IN DER PSYCHOLOGIE", "Hypothesen: vorläufige/vermutete", "Antworten auf Forschungsfragen",
  "§ verbinden Theorie und Empirie", "§ kommen aus Alltag oder aus", "Theorien/Modellen", "§ sollten widerlegbar und", "operationalisierbar sein");
const P25 = page(VAR, VAR, "Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten", "betreffen",
  "§ sie zu beschreiben, erklären, vorherzusagen und verändern ist das zentrale", "Anliegen der Psychologie",
  "§ Merkmale können von Person zu Person variieren (inter-individuell) oder innerhalb",
  "einer Person über verschiedene Zeitpunkte oder Situationen hinweg (intraindividuell)", "Variablen lassen sich unterscheiden",
  "§ nach der Art ihrer Ausprägungen", "§ nach ihrer Beobachtbarkeit", "§ nach ihrer Rolle im Forschungsprozess (bei Experimenten)", "VARIABLEN");
const P26_LINES = [VAR, "Möglichkeiten der Ausprägungen von Variablen", "§ kategorial: mehrere Ausprägungen, die verschiedenen Kategorien",
  "entsprechen (Geschlecht, Schulabschluss, Musikgeschmack)",
  "- Sonderform: dichotom/binär: nur 2 mögliche Ausprägungen (schwanger/nicht schwanger, Raucher/Nichtraucher, krank/gesund à Keine echten Zahlen – keine Rechenoperationen möglich",
  "QUALITATIV", "§ diskret: endliche Anzahl möglicher Ausprägungen (Anzahl von", "Geschwistern, Fehlern) à können gezählt werden",
  "§ kontinuierlich/stetig: prinzipiell unendliche Anzahl möglicher", "Ausprägungen (Alter, Intelligenz, Temperatur) à müssen gemessen", "werden",
  "QUANTITATIV", "à Echte Zahlen – Rechenoperationen möglich"];
const P26 = page(VAR, ...P26_LINES);
const P27 = page(VAR, VAR, "Zwei Möglichkeiten der Beobachtbarkeit von Variablen", "§ manifest: direkt messbar oder beobachtbar (Alter, Geschlecht, Herzfrequenz,",
  "Schulnoten, Einkommen)", "§ latent: nicht direkt messbar oder beobachtbar – die Ausprägungen der Variablen",
  "müssen erschlossen werden (Intelligenz, Einstellung gegenüber Minderheiten,", "Wohlbefinden)");
const P28_LINES = [VAR, "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei", "Experimenten)",
  "§ unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable", "erfasst (z.B. Hintergrundmusik in Supermarkt A, aber nicht in Supermarkt B)",
  "à Unabhängige Variable (UV)", "§ abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A",
  "und B) oder beschreibt das interessierende Merkmal", "à Abhängige Variable (AV)"];
const P28 = page(VAR, ...P28_LINES);
const UV = "unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable erfasst";
const AV = "abhängig: misst den Effekt der Variation der UV (z.B. Umsatz in den Supermärkten A und B) oder beschreibt das interessierende Merkmal";

// §1 sections
{
  console.log("P9h5 — the slide section over an anchor (`sectionOf`, SYS10-5)");
  const p28 = [UV, AV, "abhängig: misst den Effekt der Variation der UV", "Unabhängige Variable (UV)"].map((a) => sectionOf(a, P28));
  check("p28: both members, the AV unit's own line and the arrow line sit under the wrapped list head „… (bei ⏎ Experimenten)“ (P9h4: the title)",
    p28.every((s) => s === HEAD28), p28);
  const oneLine = page(VAR, VAR, HEAD28, ...P28_LINES.slice(3));
  const arrow = page(VAR, ...P28_LINES.map((l) => l.replace(/^à /, "→ ")));
  const atIm = page(VAR, VAR, "Zwei Möglichkeiten der Rolle von Variablen im", "Forschungsprozess (bei Experimenten)", ...P28_LINES.slice(3));
  const variants = [sectionOf(UV, oneLine), sectionOf(AV, oneLine), sectionOf(UV, arrow), sectionOf(AV, arrow), sectionOf(UV, atIm), sectionOf(AV, atIm)];
  check("…on one line too (the withdrawn `› nearestHeading` variant returned null there), with the arrow mapped to „→“ at extraction, and wrapped after „im“ (its rest a label line)",
    variants.every((v) => v === HEAD28), variants);
  const p26 = ["kategorial: mehrere Ausprägungen, die verschiedenen Kategorien entsprechen", "dichotom/binär: nur 2 mögliche Ausprägungen",
    "diskret: endliche Anzahl möglicher Ausprägungen"].map((a) => sectionOf(a, P26));
  check("p26: „kategorial“ and its „Sonderform“ sub-bullet under „Möglichkeiten der Ausprägungen von Variablen“; „diskret“ under the side label „QUALITATIV“ stays unknown",
    eq(p26, ["Möglichkeiten der Ausprägungen von Variablen", "Möglichkeiten der Ausprägungen von Variablen", null]), p26);
  const p27 = ["manifest: direkt messbar oder beobachtbar", "latent: nicht direkt messbar oder beobachtbar – die Ausprägungen der Variablen müssen erschlossen werden"]
    .map((a) => sectionOf(a, P27));
  check("p27: „manifest“, and „latent“ past the comma-ended bullet's capitalised rest „Schulnoten, Einkommen)“ (P9h4: the title, unknown)",
    p27.every((s) => s === "Zwei Möglichkeiten der Beobachtbarkeit von Variablen"), p27);
  const kept = [sectionOf("Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten betreffen", P25), sectionOf("nach ihrer Beobachtbarkeit", P25),
    sectionOf("verbinden Theorie und Empirie", P24), sectionOf("Anliegen der Psychologie", P25)];
  check("unchanged: p25's definition line right under the title keeps the title, its bullets their head; p24's sentence rest heads nothing; a bullet's lower-case-ended rest walks on to the title",
    eq(kept, [VAR, "Variablen lassen sich unterscheiden", null, VAR]), kept);

  const f = (a: string) => sectionOf(a, P23);
  const flow = [f("Operationalisierung"), f("Implikation für die Theorie"), f("Interpretation"), f("Durchführung der Studie und Messung"), f("Daten")];
  check("p23 (a transcript): F18 „Operationalisierung“ is no item of „bei explorativer Forschung:“, F22 „Implikation für die Theorie“ none of the box „Interpretation“ — unknown, never a section",
    flow.every((s) => s === null), flow);
  const marked = [f("bei explorativer Forschung: Forschungsfrage"), f("bei konfirmatorischer Forschung: Forschungshypothese"), f("Wundern, Raten, Fragen")];
  check("…a „:“ line labels its next line; a box under no heading takes the title",
    eq(marked, ["bei explorativer Forschung", "bei konfirmatorischer Forschung", "DER FORSCHUNGSPROZESS"]), marked);
  const se = page("Standardfehler", "Standardfehler", "[aus Bild gelesen]", "Statistik I – Standardfehler", "Definition", "- Streuung der Stichprobenmittelwerte",
    "- Standardabweichung der Stichprobenverteilung", "Folge", "- breitere Konfidenzintervalle bei kleinen Stichproben", "Voraussetzungen:", "- Zufallsstichprobe",
    "- unabhängige Messungen", "Berechnung", "Wurzel aus n im Nenner");
  const marks = ["Standardabweichung der Stichprobenverteilung", "breitere Konfidenzintervalle bei kleinen Stichproben", "unabhängige Messungen", "Wurzel aus n im Nenner"]
    .map((a) => sectionOf(a, se));
  check("a transcript's marks still head (run 9's p49 shape): a section word over bullets, a lead-in over its bullet run; a section word over an unbulleted line does not",
    eq(marks, ["Definition", "Folge", "Voraussetzungen", null]), marks);

  const nearer = page("t-Test", "t-Test", "Mittelwertvergleiche:", "Zwei Varianten des t-Tests für zwei Stichproben", "- unabhängige Stichproben", "- verbundene Stichproben");
  const sentence = page("Varianz", "Varianz", "Die Varianz misst die Streuung der Werte", "- quadriert die Abweichungen", "- nutzt alle Werte");
  const footnote = page("Kennwerte", "Kennwerte", "Streuung der Werte um den Mittelwert (SD*)", "*SD: Wurzel der Varianz");
  const heads = [sectionOf("verbundene Stichproben", nearer), sectionOf("nutzt alle Werte", sentence), sectionOf("SD: Wurzel der Varianz", footnote)];
  check("a nearer list head beats the lead-in farther up; a sentence over the bullets or a footnote's line leaves the title",
    eq(heads, ["Zwei Varianten des t-Tests für zwei Stichproben", "Varianz", "Kennwerte"]), heads);
  const toc = page("Konfidenzintervall", "Konfidenzintervall", "Gliederung", "Definition", "Interpretation", "Berechnung");
  const items = ["Interpretation", "Berechnung"].map((a) => sectionOf(a, toc));
  check("a label run's items („Gliederung ⏎ Definition ⏎ Interpretation ⏎ Berechnung“) head nothing: the title (P9h4: each its own heading)",
    items.every((s) => s === "Konfidenzintervall"), items);
  const sd = page("Streuungsmaße", "Streuungsmaße", "Standardabweichung", "Definition", "Wurzel aus der Varianz", "Interpretation", "Typische Abweichung vom Mittelwert");
  const own = [sectionOf("Mittlere quadrierte Abweichung vom arithmetischen Mittelwert", page("Streuungsmaße", "Streuungsmaße", "Varianz", "Definition", "Mittlere quadrierte Abweichung", "vom arithmetischen Mittelwert")),
    sectionOf("Wurzel aus der Varianz", sd), sectionOf("Typische Abweichung vom Mittelwert", sd),
    sectionOf("Intervallskalierte Daten", page("Korrelation", "Korrelation", "Pearson-Korrelation", "Voraussetzungen", "Intervallskalierte Daten", "Linearer Zusammenhang"))];
  check("[P9h5 review, COR-2] a section word over its content keeps heading it (P9h4's reading; part A gave the slide title): Definition, Definition, Interpretation, Voraussetzungen",
    eq(own, ["Definition", "Definition", "Interpretation", "Voraussetzungen"]), own);
  const tests = page("Tests", "Tests", "F-Test (Vergleich zweier Varianzen)", "- Voraussetzung: Normalverteilung der", "Werte in beiden Gruppen", "- Prüfgröße F",
    "U-Test (Mann-Whitney)", "- rangbasiert");
  const under = [sectionOf("U-Test (Mann-Whitney)", tests), sectionOf("rangbasiert", tests), sectionOf("Werte in beiden Gruppen", tests)];
  check("an anchor right under a bullet run it does not continue may head a new block: unknown, never the run's head (P9h4 gave the F-Test's); a wrapped rest keeps it",
    eq(under, [null, null, "F-Test (Vergleich zweier Varianzen)"]), under);
  const split = page("Statistik: - Grundlagen", "Statistik: - Grundlagen", "[aus Bild gelesen]", "Statistik:", "- Grundlagen", "Stichprobe", "Population");
  check("…but a bullet that is a piece of the title („Statistik: ⏎ - Grundlagen“, run 9's p12 shape) is no run above: the title as before",
    sectionOf("Stichprobe", split) === "Statistik: - Grundlagen", sectionOf("Stichprobe", split));
}

// §2 set names
const members28 = [{ anchor: UV, subject: "unabhängig", page: { ...P28, tableText: "" } }, { anchor: AV, subject: "abhängig", page: { ...P28, tableText: "" } }];
{
  console.log("P9h5 — a set's name held to its page (`printedSetName`, SYS10-5)");
  const unit = "Unabhängige und abhängige Variable";
  check("p28: the builder's name with its own parenthetical is kept whole — the page prints it, wrapped (P9h4: the unit's name)",
    printedSetName(HEAD28, members28, unit) === HEAD28, printedSetName(HEAD28, members28, unit));
  const bare = "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess";
  const spaced = page(VAR, VAR, "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess ( bei", "Experimenten )", ...P28_LINES.slice(3));
  check("…the name without it stays as it was; a bracket's inner spaces („( bei ⏎ Experimenten )“) are no difference",
    printedSetName(bare, members28, unit) === bare && printedSetName(HEAD28, members28.map((m) => ({ ...m, page: { ...spaced, tableText: "" } })), unit) === HEAD28);
  check("a parenthetical the page does not print keeps the fallbacks (here the unit's name)",
    printedSetName("Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Quasi-Experimenten)", members28, unit) === unit);
  const scales = { title: "Skalenniveaus", text: ["Skalenniveaus", "Kategoriale Skalen (Nominalskala, Ordinalskala)", "- Nominalskala: Kategorien ohne Rangfolge",
    "- Ordinalskala: Kategorien mit Rangfolge"].join("\n"), tableText: "" };
  const scaleMembers = [{ anchor: "Nominalskala: Kategorien ohne Rangfolge", subject: "Nominalskala", page: scales },
    { anchor: "Ordinalskala: Kategorien mit Rangfolge", subject: "Ordinalskala", page: scales }];
  check("a parenthetical that lists the members leaves the name without it — never the answer in the list's name",
    printedSetName("Kategoriale Skalen (Nominalskala, Ordinalskala)", scaleMembers, "Skalenniveaus") === "Kategoriale Skalen",
    printedSetName("Kategoriale Skalen (Nominalskala, Ordinalskala)", scaleMembers, "Skalenniveaus"));
  check("a name printed outside parentheses as before (p26)",
    printedSetName("Möglichkeiten der Ausprägungen von Variablen", [{ anchor: "kategorial: mehrere Ausprägungen, die verschiedenen Kategorien entsprechen", subject: "kategorial",
      page: { ...P26, tableText: "" } }], "x") === "Möglichkeiten der Ausprägungen von Variablen");
}

// §3 parentheticals
const LINE26 = "kategorial: mehrere Ausprägungen, die verschiedenen Kategorien entsprechen";
const WIDE26 = `${LINE26} (Geschlecht, Schulabschluss, Musikgeschmack)`;
{
  console.log("P9h5 — no VALUE swap on a definition (`parentheticalOf`, SYS10-10)");
  const kat = (type: "classification" | "definition", facet: string, subject = "kategorial") =>
    ({ type, facet, subject, relation: ":", value: "mehrere Ausprägungen, die verschiedenen Kategorien entsprechen", qualifier: "" });
  const run10 = parentheticalOf(kat("classification", "definition"), LINE26, P26.text);
  check("run 10's F11 (TYPE classification, FACET definition): the examples become QUALIFIER, the definition stays the VALUE (P9h4: VALUE the examples)",
    eq(run10, { anchor: WIDE26, qualifier: "Geschlecht, Schulabschluss, Musikgeschmack" }), run10);
  const byLabel = parentheticalOf(kat("classification", "properties"), LINE26, P26.text);
  const inflected = parentheticalOf({ ...kat("classification", "properties", "Kategoriale Variable"), qualifier: "Geschlecht, Schulabschluss, Musikgeschmack" }, WIDE26, P26.text);
  check("…filed elsewhere, its SUBJECT the label the line defines: no swap either; inflected before its head noun („Kategoriale Variable“), its filled QUALIFIER stays (P9h4: SUBJECT := the definition)",
    eq(byLabel, { anchor: WIDE26, qualifier: "Geschlecht, Schulabschluss, Musikgeschmack" }) && inflected === null, [byLabel, inflected]);
  const robustLine = "Lagemaße\nRobuste Lagemaße: robuste Maße (Median, Modus)", ROBUST = "Robuste Lagemaße: robuste Maße";
  const robust = (type: "definition" | "classification", facet: string) => ({ type, facet, subject: "Lagemaße", relation: ":", value: "robuste Maße", qualifier: "" });
  const filed = [parentheticalOf(robust("definition", "definition"), ROBUST, robustLine), parentheticalOf(robust("classification", "properties"), ROBUST, robustLine)];
  check("…filed as a definition, a SUBJECT apart from the line's label keeps its VALUE too; filed otherwise it takes the members (P9f)",
    eq(filed, [{ anchor: `${ROBUST} (Median, Modus)`, qualifier: "Median, Modus" },
      { anchor: `${ROBUST} (Median, Modus)`, subject: "Lagemaße", value: "Median, Modus", qualifier: "robuste Maße" }]), filed);
  const scales = "Skalenniveaus\nSkalenniveaus:\nKategoriale Skalen: Nominalskala, Ordinalskala\nMetrische Skalen: Intervallskala, Verhältnisskala";
  const METRIC = "Metrische Skalen: Intervallskala, Verhältnisskala";
  const aids = parentheticalOf({ type: "criterion", facet: "criteria", subject: "Skalenniveaus", relation: ":", value: "Metrische Skalen", qualifier: "Intervallskala, Verhältnisskala" }, METRIC, scales);
  check("an „AIDS-definierende Malignome“-shaped line (a criterion over „Y: Z“, its SUBJECT from the heading) still swaps: the members the VALUE",
    eq(aids, { anchor: METRIC, subject: "Metrische Skalen", value: "Intervallskala, Verhältnisskala", qualifier: "" }), aids);
}

// §2–§3 through the build reduce
{
  console.log("P9h5 — through `reduceBuild`: p28's set name, p26's definition VALUE");
  const unit = (id: string, key: string, name: string, pageFrom: number): BuildUnit =>
    ({ id, key, name, kind: "Construct", kern: false, tier: "T1", emphasis: 0, lectureId: "L1", sourceId: "s1", pageFrom, pageTo: pageFrom, inCall: true });
  const fr = (key: string, u: string, o: Partial<BuilderFactReply>): BuilderFactReply => ({ key, unit: u, facet: "definition", type: "definition", tier: "T1",
    subject: "-", relation: ":", value: "-", qualifier: "-", direction: "none", system: "-", set: "-", pos: "-", alsoCalled: "-", page: 28, anchor: "-", ...o });
  const reply: BuilderReply = {
    facts: [fr("F1", "U1", { subject: "unabhängig", value: "wird systematisch variiert bzw. als Ursache für eine andere Variable erfasst", set: "S1", anchor: `„${UV}“` }),
      fr("F2", "U1", { subject: "abhängig", value: "misst den Effekt der Variation der UV oder beschreibt das interessierende Merkmal", set: "S1", anchor: `„${AV}“` }),
      fr("F3", "U2", { type: "classification", subject: "kategorial", value: "mehrere Ausprägungen, die verschiedenen Kategorien entsprechen", page: 26, anchor: `„${LINE26}“` })],
    sets: [{ key: "S1", unit: "U1", name: HEAD28, ordered: "nein", tier: "T1", size: "2" }], contrasts: [], procs: [], statuses: [], newUnits: [],
  };
  const pg = (n: number, p: { title: string; text: string }) => ({ sourceId: "s1", page: n, text: p.text, tableText: "", figureHeavy: false, textless: false, title: p.title, words: 80 });
  const red = reduceBuild(reply, { mode: "units", units: [unit("u1", "U1", "Unabhängige und abhängige Variable", 28), unit("u2", "U2", "Möglichkeiten der Ausprägungen von Variablen", 26)],
    pages: [pg(26, P26), pg(28, P28)], names: nameLexicon([]), existing: [], caps: factCapsOf(40, { ...CONCEPT_POLICY.facts, perBuilderCall: 60, perUnit: 40 }) });
  const set = red.sets[0], f3 = red.facts.find((x) => x.key === "F3");
  check("the p28 set keeps „(bei Experimenten)“ in its name, both members in it",
    set?.name === HEAD28 && set.status === "complete" && eq(set.memberKeys, ["F1", "F2"]), [set?.name, set?.status, set?.memberKeys, red.warnings]);
  check("p26's „kategorial“ keeps its definition VALUE, the examples its QUALIFIER",
    f3?.status === "anchored" && f3.draft.value === "mehrere Ausprägungen, die verschiedenen Kategorien entsprechen" && f3.draft.qualifier === "Geschlecht, Schulabschluss, Musikgeschmack",
    [f3?.status, f3?.note, f3?.draft.value, f3?.draft.qualifier]);
}

// §4 CONTEXT lines
{
  console.log("P9h5 — p28's CONTEXT lines (`sectionLine`)");
  const fact = (id: string, subject: string, value: string, anchor: string) =>
    ({ id, subject, relation: ":", value, qualifier: "", system: null, anchor, page: 28, section: sectionOf(anchor, P28) }) as unknown as Parameters<typeof sectionLine>[0];
  const plain = fact("F3", "Abhängige Variable", "misst den Effekt der Variation der UV", "abhängig: misst den Effekt der Variation der UV");
  const member = fact("F7", "abhängig", "misst den Effekt der Variation der UV oder beschreibt das interessierende Merkmal", AV);
  const setName = printedSetName(HEAD28, members28, "Unabhängige und abhängige Variable");
  const lines = [sectionLine(plain, { subject: plain.subject, relation: ":", value: plain.value, qualifier: "", system: null }, true, VAR),
    sectionLine(member, { subject: member.subject, relation: ":", value: member.value, qualifier: "", system: null, setName, pos: null }, false, VAR)];
  check("R9's fact reads „Zwei Möglichkeiten … (bei Experimenten) › Abhängige Variable: …“, R11's member carries the set's name once — „Experimente“ stands in the CONTEXT",
    lines[0] === `${HEAD28} › Abhängige Variable: misst den Effekt der Variation der UV` && lines[1].startsWith(`${HEAD28} · abhängig`) && !lines[1].includes("›"), lines);
}

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed (P9h5 sections)`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (P9h5: list heads, transcript marks, list items, bracketed set names, definitions keep their VALUE)");
