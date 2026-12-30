/**
 * The real Abo previews' rejected facts, rewritten as statistics (root rule 12) with the SAME
 * STRUCTURE: the slide layout the page intake produced, the builder's slots and anchor, what the
 * run said, and what code must say now. Read by tests/test-concept-anchor-edges.ts § 5.
 *
 * REALRUN_* — the first preview (2026-09-26, a 49-slide lecture; run evidence in
 * v2-design/agent-team-build/preview-runs/eoai-2026-09-26/preview.json): title lines, label lines,
 * lead-in bullets, a table whose first-column cells wrap onto a second row, bullets under a
 * three-column table (P6b findings 3 and 4b). P9b moved three of its cases: a 1–3-word anchor that
 * is whole lines of its page now stands (F13–F15).
 *
 * REALRUN2_* — the second preview (2026-09-28, a 69-slide lecture; evidence in
 * v2-design/agent-team-build/preview-runs/haem-2026-09-28/judge/facts-db.json), P9b Must 3–6 and
 * Could F15: a running deck header above the real title, a subject on a definition bullet or a
 * lead-in above its values, a narrow text box whose lines wrap after „als“ or „des“, one-word list
 * lines under a lead-in, a short anchor over two lines entered after „ - “ or „;“, a hedge or an
 * approximator in a sibling clause, a dropped „nicht“, a threshold „> n“ under a rise, wrapped
 * prose and a labelled list on a figure-heavy slide. Checked through the anchor path
 * (`locateAnchorOrMiss` → `nearestHeading` → `checkSlots` → `fragmentAnchor`), never a model.
 */
import type { BuilderFactReply, BuildUnit, KnowledgePage } from "../src/lib/concepts/concept-knowledge";

const page = (n: number, title: string, text: string, tableText = "", flags: { figureHeavy?: boolean; textless?: boolean } = {}): KnowledgePage =>
  ({ sourceId: "R1", page: n, title, text, tableText, figureHeavy: !!flags.figureHeavy, textless: !!flags.textless, words: text.split(/\s+/).filter(Boolean).length });

/** Real p. 13: a three-column table (header, wrapped descriptions, „Examples:“ row), its examples as
 *  bullets below it; the title names the columns in the plural. */
const TABLE3 = ["Maß | Test | Norm", "Kennzahl, die eine | Verfahren, das eine | Bezugsgröße, an der ein",
  "Verteilung beschreibt | Hypothese prüft | Rohwert eingeordnet wird", "Beispiele: | Beispiele: | Beispiel:"];
/** Real p. 15: the entity names wrap onto a second row („Moral / status“); an examples cell merged
 *  into the attribute cell with its qualifier („… usually: adult humans“). */
const TABLE_WRAP = [
  "Zentrale | typischer Wert [Lage] | Mittelwert, Median, | Spannweite",
  "Tendenz |  | Modus.",
  "Relative | Streuung bezogen auf den Mittelwert meist: Variationskoeffizient |  | Varianz, absolute",
  "Streuung |  |  | Abweichungen, Spannweite",
  "Schiefe | Asymmetrie der Verteilung rechtsschiefe Einkommen |  | Normalverteilung",
];

export const REALRUN_PAGES: KnowledgePage[] = [
  page(1, "Maße – Tests – Normen", ["Maße – Tests – Normen", ...TABLE3, "- Median,", "- Varianz,", "- Spannweite, …", "- t-Test für zwei Gruppen.",
    "- Kein Test ohne Hypothese", "- Kein Test ohne Stichprobe", "- Rohwerte in z-Werte umrechnen.", "- Nicht über den Rohwert urteilen.",
    "- Werte an der Stichprobe einordnen."].join("\n"), TABLE3.join("\n")),
  // real p. 14: a 3-word anchor inside a longer line
  page(2, "Lage und Streuung", "Lage und Streuung\nLage: Wo liegen die Werte; typischer Wert der Verteilung.\nBeispiel: Median = Lage & Rang; Varianz = meist Streuung."),
  page(3, "Zentrale Tendenz – relative Streuung – Schiefe", ["Zentrale Tendenz – relative Streuung – Schiefe", "Kernmerkmal", "Beispiele", "Gegenbeispiel", ...TABLE_WRAP].join("\n"),
    TABLE_WRAP.join("\n")),
  // real p. 17: a figure of three schools, each a label line above its definition
  page(4, "Lagemaße (zentrale Tendenz)", ["Lagemaße (zentrale Tendenz)", "Der Mittelwert eines Merkmals hängt von allen", "Werten der Stichprobe ab.",
    "Die drei großen", "Maße der Lage", "in der Statistik", "Median", "Der Median teilt die geordneten Werte in", "zwei Hälften.", "Modus",
    "bezeichnet den häufigsten der Werte einer", "Verteilung."].join("\n")),
  // real p. 27: two numbered versions, each a lead-in bullet above its quoted wording
  page(5, "Stichprobenvarianz: zwei Formeln", ["Stichprobenvarianz: zwei Formeln", "Wie schätzt man die Streuung der Population?", "- Varianzformel, Version 1:",
    "„Teile die Summe der quadrierten Abweichungen vom Mittelwert durch", "den Stichprobenumfang.“", "Karl Pearson", "1857–1936", "- Varianzformel, Version 2:",
    "„Teile so, dass du die Summe der quadrierten Abweichungen durch die Freiheitsgrade teilst und", "nie einfach durch den Umfang.“", "(Bessel-Korrektur, 1838)"].join("\n")),
  // real pp. 23, 24: a one-word bullet, a question
  page(6, "Mittelwert in der Praxis", "Mittelwert in der Praxis\nDer Mittelwert steht in vielen Berichten.\n- Bootstrap\n- Jackknife\nFrage der Verteilung: Wer profitiert vom Mittelwert?"),
];

export const REALRUN_UNITS: BuildUnit[] = [
  { id: "u-norm", key: "U1", name: "Normen", kind: "Definition", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "R1", pageFrom: 1, pageTo: 1, inCall: true },
  { id: "u-lage", key: "U2", name: "Lagemaße", kind: "Construct", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "R1", pageFrom: 2, pageTo: 6, inCall: true },
  { id: "u-var", key: "U3", name: "Stichprobenvarianz", kind: "Procedure", kern: false, tier: "T2", emphasis: 0, lectureId: "L1", sourceId: "R1", pageFrom: 5, pageTo: 5, inCall: true },
];

/** One record: the builder's fact, what the real run said (its reason code), what code says now
 *  (`anchored`, `figure`, or the drop note's first reason; `anchored+risk:true:<slot codes>` = stored for the
 *  verifier on a soft slot word, 2026-11-06, read by tests/test-concept-anchor-lines.ts). */
export interface RealRunCase { fact: BuilderFactReply; was: string; now: string; why: string }

const fr = (key: string, unit: string, facet: string, type: string, subject: string, relation: string, value: string, qualifier: string, pageNo: number, anchor: string,
  direction = "none"): BuilderFactReply =>
  ({ key, unit, facet, type, tier: "T2", subject, relation, value, qualifier, direction, system: "-", set: "-", pos: "-", alsoCalled: "-", page: pageNo, anchor });

export const REALRUN_CASES: RealRunCase[] = [
  // finding 3: the SUBJECT stands in the title (plural) or a heading, not in the anchor
  { fact: fr("F1", "U1", "example", "example", "Norm", ":", "Rohwerte umrechnen", "in z-Werte", 1, "Rohwerte in z-Werte umrechnen."),
    was: "slot_word_missing:subject", now: "anchored", why: "title prints the plural („Normen“)" },
  { fact: fr("F2", "U1", "example", "example", "Norm", ":", "über den Rohwert urteilen", "Nicht", 1, "Nicht über den Rohwert urteilen."),
    was: "slot_word_missing:subject", now: "anchored", why: "title plural; the negation kept" },
  { fact: fr("F3", "U1", "example", "example", "Norm", ":", "Werte einordnen", "an der Stichprobe", 1, "Werte an der Stichprobe einordnen."),
    was: "slot_word_missing:subject", now: "anchored", why: "title plural" },
  { fact: fr("F4", "U2", "definition", "property", "Modus der Werte", "bezeichnet", "den häufigsten der Werte einer Verteilung", "-", 4, "bezeichnet den häufigsten der Werte einer Verteilung."),
    was: "slot_word_missing:subject", now: "anchored", why: "the label line right above the anchor" },
  { fact: fr("F5", "U3", "formula", "definition", "Varianzformel, Version 1", ":", "Teile die Summe der quadrierten Abweichungen vom Mittelwert durch den Stichprobenumfang", "-", 5,
    "Teile die Summe der quadrierten Abweichungen vom Mittelwert durch den Stichprobenumfang."),
  was: "slot_word_missing:subject", now: "anchored", why: "the lead-in bullet above, its number too" },
  { fact: fr("F6", "U3", "formula", "definition", "Varianzformel, Version 2", ":", "du die Summe der quadrierten Abweichungen durch die Freiheitsgrade teilst", "-", 5,
    "du die Summe der quadrierten Abweichungen durch die Freiheitsgrade teilst"),
  was: "slot_word_missing:subject", now: "anchored", why: "an anchor mid-line under its lead-in bullet" },
  { fact: fr("F7", "U3", "formula", "definition", "Varianzformel, Version 1", ":", "du die Summe der quadrierten Abweichungen durch die Freiheitsgrade teilst", "-", 5,
    "du die Summe der quadrierten Abweichungen durch die Freiheitsgrade teilst"),
  was: "slot_word_missing:subject", now: "slots:number_missing", why: "the other version's heading: its number is not there" },
  // finding 4: table anchors
  { fact: fr("F8", "U2", "definition", "definition", "Relative Streuung", ":", "Streuung bezogen auf den Mittelwert", "-", 3,
    "Relative | Streuung bezogen auf den Mittelwert meist: Variationskoeffizient |  | Varianz, absolute"),
  was: "qualifier_missing", now: "slots:qualifier_missing", why: "the whole row keeps its qualifier; the guard stays" },
  { fact: fr("F9", "U2", "definition", "definition", "Relative Streuung", ":", "Streuung bezogen auf den Mittelwert", "-", 3, "Relative Streuung | Streuung bezogen auf den Mittelwert"),
    was: "(new prompt form)", now: "anchored", why: "cells verbatim, the wrapped name over two rows" },
  { fact: fr("F10", "U2", "definition", "definition", "Relative Streuung", ":", "Streuung bezogen auf den Mittelwert", "-", 3, "Relative Streuung = Streuung bezogen auf den Mittelwert"),
    was: "anchor_not_found", now: "anchor:not_found", why: "a joined paraphrase is no cell" },
  { fact: fr("F11", "U2", "example", "example", "Relative Streuung", ":", "Variationskoeffizient", "-", 3, "Relative Streuung | Variationskoeffizient | Varianz, absolute Abweichungen"),
    was: "(new prompt form)", now: "anchor:not_found", why: "the segment cuts „meist:“ off its cell" },
  { fact: fr("F12", "U2", "definition", "definition", "Relative Streuung", ":", "typischer Wert", "-", 3, "Relative Streuung | typischer Wert [Lage]"),
    was: "(new prompt form)", now: "anchor:not_found", why: "cells of two different rows" },
  // P9b Must 4: a 1–3-word anchor that is whole lines of its page (the first entered after „;“) stands
  { fact: fr("F13", "U2", "example", "example", "Varianz", "=", "Streuung", "meist", 2, "Varianz = meist Streuung."),
    was: "anchor_not_found", now: "anchored", why: "3 words: the rest of its line after „;“ (P9b)" },
  { fact: fr("F14", "U1", "example", "example", "Maß", ":", "Median", "-", 1, "Median,"), was: "anchor_not_found", now: "anchored", why: "one word, a whole bullet line (P9b)" },
  { fact: fr("F15", "U2", "example", "example", "Bootstrap", "-", "-", "-", 6, "Bootstrap"), was: "anchor_not_found", now: "no_content",
    why: "one word, a whole bullet line (P9b) — located, but an empty VALUE says nothing beyond its SUBJECT (P9e Must 2b)" },
  // never teachable: a question
  { fact: fr("F16", "U2", "example", "example", "Mittelwert", ":", "Frage der Verteilung: Wer profitiert vom Mittelwert", "-", 6, "Frage der Verteilung: Wer profitiert vom Mittelwert?"),
    was: "anchor_question", now: "slots:anchor_question", why: "a question is no fact" },
];

// The second preview (P9b): the same slide structures, in statistics.

/** The running deck header every content slide prints above its own title (`SourcePageDraft.header`). */
const HEADER = "Statistik I, Methoden – Grundlagen";

export const REALRUN2_PAGES: KnowledgePage[] = [
  // real p. 17: a definition bullet over its values, a lead-in naming the subject of the bullets below it
  page(1, "Streuung II.", [HEADER, "Streuung II.", "Aufgabe: Streuungsmaße beschreiben die Breite einer Verteilung",
    "- Varianz = mittlere quadrierte Abweichung vom Mittelwert", "- Stichprobe: 4,1 bis 4,6", "- Population: 3,9 bis 4,4", "- Form: nie negativ, quadrierte Einheit",
    "Rechenweg: 4 Schritte", "- wichtigstes Streuungsmaß: Standardabweichung", "- misst die Breite der Verteilung", "- 2 Formen: mit jeweils 1 Nenner (n oder n − 1)"].join("\n")),
  // real p. 9: a narrow text box — short lines that wrap after „als“, „des“, „im“
  page(2, "Lagemaße", [HEADER, "Lagemaße", "Median + Modus:", "brauchen keine Intervallskala", "gelten auf dem", "Ordinalniveau", "bleiben unter schiefen",
    "Verteilungen während des", "gesamten Auswertungsweges im", "Wertebereich", "Mittelwert nutzt alle Werte", "zählt jeden Wert für kurze Zeit als", "Summand",
    "verschiebt sich mit Extremwerten"].join("\n"), "", { figureHeavy: true }),
  // real p. 29: one-word list lines under a lead-in, on a figure-heavy slide
  page(3, "Resampling - Verfahren", [HEADER, "Resampling - Verfahren", "zur Schätzung mit Wiederholungen:", "Bootstrap", "Jackknife", "Permutationstests",
    "Kreuzvalidierung", "→ Standardfehler", "(z.B. für den Median)"].join("\n"), "", { figureHeavy: true }),
  // real pp. 19, 38: an anchor on two lines, entered after „ - “ or after „;“; a dropped „nicht“
  page(4, "Skalenniveaus", [HEADER, "Skalenniveaus", "Skalen - Nominalskala:", "Kategorien ohne Ordnung", "2 Lagemaße", "= Median und Modus; Vergleich möglich",
    "= robust", "es werden nur Rangtests für nicht normalverteilte Stichproben empfohlen (Robustheit)"].join("\n")),
  // real pp. 33, 55, 57, 66: a hedge or an approximator in a sibling clause
  page(5, "Verfahren: Tests", [HEADER, "Verfahren: Tests", "Definition:", "Vergleich von Gruppenmittelwerten mit einer Prüfgröße",
    "ANOVA = Varianzanalyse (eher bei drei Gruppen, hier robust)", "Median (ca. 50 % der Werte darunter, robust, Lagemaß)",
    "Prognose:", "t-Test: je nach Verteilung, Einsatz bei großen Stichproben möglich, keine Aussage bei kleinen Stichproben",
    "Signifikanztest, immer zweiseitig (Ziel: p < .05)"].join("\n")),
  // real p. 60: a threshold under a rise
  page(6, "Effektstärken", [HEADER, "Effektstärken", "Deutlicher Anstieg der Effektstärke (großer Effekt nach Cohen) > 0,8", "Mittlerer Effekt: 0,5",
    "Abnahme der Teststärke bei kleinen Stichproben"].join("\n")),
  // real pp. 14, 38: wrapped prose and a labelled list on a figure-heavy slide, and a figure's two labels
  page(7, "Signifikanz II.", [HEADER, "Signifikanz II.", "Fläche", "Grenze", "kritischer Wert bei", "α = 0,05: > 1,96", "(zweiseitig)", "→ Ablehnung von H0",
    "Beispiele für Rangtests", "Mann-Whitney-Test (U-Test)", "Wilcoxon-Test", "Kruskal-Wallis-Test"].join("\n"), "", { figureHeavy: true }),
  // real pp. 35, 51, 65: a label over un-bulleted text, a label over long items, a chain of lead-ins over a run of like lines
  page(8, "Gütekriterien II:", [HEADER, "Gütekriterien II:", "Reliabilität", "wenn ein Test bei Wiederholung dasselbe misst",
    "Test ist zuverlässig bei stabilen Merkmalen (Retest)", "wird durch Testlänge erhöht", "Fehlerquellen der Messung",
    "Verzerrung durch Stichprobenwahl (Selektionsbias)", "Messfehler des Instruments, Rundung", "Mangel an Sorgfalt (häufigste Ursache!)",
    "Skalengerechte Verfahren:", "Tests:", "Nominal: Chi-Quadrat-Test", "Ordinal: U-Test", "Intervall: t-Test",
    "Skalengerechte Kennwerte: Modus, Median"].join("\n")),
];

/** One Construct unit: every REALRUN2 fact carries a facet of its KIND, so the real reduce keeps it to its anchor path. */
export const REALRUN2_UNITS: BuildUnit[] = [
  { id: "u2-streu", key: "U1", name: "Streuung", kind: "Construct", kern: false, tier: "T1", emphasis: 0, lectureId: "L2", sourceId: "R1", pageFrom: 1, pageTo: 8, inCall: true },
];

export const REALRUN2_CASES: RealRunCase[] = [
  // Must 3b: SUBJECT from the definition bullet over its values (siblings skipped), from a lead-in's last words
  { fact: fr("G1", "U1", "conditions", "number", "Varianz", ":", "4,1 bis 4,6", "Stichprobe", 1, "Stichprobe: 4,1 bis 4,6"),
    was: "slot_word_missing:subject", now: "anchored", why: "the definition bullet directly above" },
  { fact: fr("G2", "U1", "conditions", "number", "Varianz", ":", "3,9 bis 4,4", "Population", 1, "Population: 3,9 bis 4,4"),
    was: "slot_word_missing:subject", now: "anchored", why: "the definition bullet above its run of like lines" },
  { fact: fr("G3", "U1", "definition", "structure_function", "Standardabweichung", "misst", "die Breite der Verteilung", "-", 1, "misst die Breite der Verteilung"),
    was: "slot_word_missing:subject", now: "anchored", why: "a lead-in whose last word is the subject, directly above" },
  { fact: fr("G4", "U1", "conditions", "structure_function", "Standardabweichung", ":", "mit jeweils 1 Nenner", "2 Formen", 1, "2 Formen: mit jeweils 1 Nenner (n oder n − 1)"),
    was: "slot_word_missing:subject", now: "anchored", why: "the lead-in's subject two lines up, past a sibling item" },
  { fact: fr("G5", "U1", "conditions", "number", "Median", ":", "3,9 bis 4,4", "Population", 1, "Population: 3,9 bis 4,4"),
    was: "slot_word_missing:subject", now: "anchored+risk:true:slot_word_missing:subject:median", why: "no heading above names it; the verifier's (2026-11-06)" },
  // Must 3b: the label over a narrow box, never the wrapped line „Summand“
  { fact: fr("G6", "U1", "property", "property", "Mittelwert", "verschiebt sich", "mit Extremwerten", "-", 2, "verschiebt sich mit Extremwerten"),
    was: "slot_word_missing:subject", now: "anchored", why: "the label „Mittelwert nutzt alle Werte“, past a wrapped line" },
  { fact: fr("G7", "U1", "property", "property", "Summand", "verschiebt sich", "mit Extremwerten", "-", 2, "verschiebt sich mit Extremwerten"),
    was: "slot_word_missing:subject", now: "anchored+risk:true:slot_word_missing:subject:summand", why: "a wrapped continuation line is never a heading; the verifier's (2026-11-06)" },
  // Must 4: one-word list lines; short anchors over two lines entered after „ - “ and „;“
  { fact: fr("G8", "U1", "example", "example", "Resampling-Verfahren", ":", "Jackknife", "-", 3, "Jackknife"),
    was: "anchor_not_found", now: "anchored", why: "one word, a whole list line, unique on its page; a list under a lead-in is text" },
  { fact: fr("G9", "U1", "definition", "definition", "Nominalskala", ":", "Kategorien", "-", 4, "Nominalskala: Kategorien"),
    was: "anchor_not_found", now: "anchor:not_line_aligned", why: "2 words, but „Kategorien“ is only the start of its line" },
  { fact: fr("G10", "U1", "property", "property", "Vergleich", "=", "robust", "möglich", 4, "Vergleich möglich = robust"),
    was: "anchor_not_found", now: "anchored", why: "3 words over two lines, the first entered after „;“" },
  // Must 6: hedges in their clause
  { fact: fr("G11", "U1", "definition", "definition", "ANOVA", "=", "Varianzanalyse", "-", 5, "ANOVA = Varianzanalyse (eher bei drei Gruppen, hier robust)"),
    was: "qualifier_missing:eher", now: "anchored", why: "„eher“ hedges „bei drei Gruppen“, which the fact does not state" },
  { fact: fr("G12", "U1", "property", "property", "Median", ":", "robust", "-", 5, "Median (ca. 50 % der Werte darunter, robust, Lagemaß)"),
    was: "qualifier_missing:ca", now: "anchored", why: "„ca.“ binds to 50 %, which the fact does not state" },
  { fact: fr("G13", "U1", "conditions", "number", "Median", ":", "50 % der Werte darunter", "-", 5, "Median (ca. 50 % der Werte darunter, robust, Lagemaß)"),
    was: "qualifier_missing:ca", now: "slots:qualifier_missing:ca", why: "the fact states the number „ca.“ hedges" },
  { fact: fr("G14", "U1", "property", "property", "t-Test", ":", "keine Aussage", "bei kleinen Stichproben", 5,
    "t-Test: je nach Verteilung, Einsatz bei großen Stichproben möglich, keine Aussage bei kleinen Stichproben"),
  was: "qualifier_missing:moeglich", now: "anchored", why: "„möglich“ belongs to the sibling clause" },
  { fact: fr("G15", "U1", "conditions", "number", "Signifikanztest", ":", "Ziel: p < .05", "-", 5, "Signifikanztest, immer zweiseitig (Ziel: p < .05)"),
    was: "qualifier_missing:immer", now: "anchored", why: "„immer“ belongs to „zweiseitig“" },
  { fact: fr("G16", "U1", "property", "property", "Rangtests", "empfohlen", "für normalverteilte Stichproben", "-", 4,
    "es werden nur Rangtests für nicht normalverteilte Stichproben empfohlen"),
  was: "negation_missing:nicht,qualifier_missing:nur", now: "slots:negation_missing:nicht", why: "a dropped „nicht“ inverts the fact; „nur“ stays in scope" },
  // Could F15: a threshold „> n“ under a rise
  { fact: fr("G17", "U1", "conditions", "criterion", "großer Effekt", ":", "> 0,8", "-", 6, "Deutlicher Anstieg der Effektstärke (großer Effekt nach Cohen) > 0,8"),
    was: "direction_mismatch:none≠up", now: "anchored", why: "„> 0,8“ states the rise" },
  // Must 5: prose and list lines on a figure-heavy slide are text; stitched labels stay the figure's
  { fact: fr("G18", "U1", "conditions", "criterion", "kritischer Wert", "bei", "α = 0,05: > 1,96", "zweiseitig", 7, "kritischer Wert bei α = 0,05: > 1,96 (zweiseitig)"),
    was: "cap_figure", now: "anchored", why: "wrapped prose with numbers and signs" },
  { fact: fr("G19", "U1", "example", "example", "Rangtests", ":", "Wilcoxon-Test", "-", 7, "Wilcoxon-Test"),
    was: "cap_figure", now: "anchored", why: "a list line under the label „Beispiele für Rangtests“" },
  { fact: fr("G20", "U1", "example", "example", "Fläche", ":", "Grenze", "-", 7, "Fläche Grenze"),
    was: "cap_figure", now: "figure", why: "a chart's two one-word labels under the title, stitched, stay the figure's" },
  // Must 3b: a label over un-bulleted text, a label over long items, the chain of lead-ins
  { fact: fr("G21", "U1", "property", "property", "Reliabilität", "wird erhöht durch", "Testlänge", "-", 8, "wird durch Testlänge erhöht", "up"),
    was: "slot_word_missing:subject", now: "anchored", why: "the label two lines up" },
  { fact: fr("G22", "U1", "example", "example", "Fehlerquellen der Messung", ":", "Mangel an Sorgfalt", "häufigste Ursache!", 8, "Mangel an Sorgfalt (häufigste Ursache!)"),
    was: "slot_word_missing:subject", now: "anchored", why: "the label over long item lines" },
  { fact: fr("G23", "U1", "example", "example", "Skalengerechte Verfahren", ":", "Modus, Median", "Skalengerechte Kennwerte", 8, "Skalengerechte Kennwerte: Modus, Median"),
    was: "slot_word_missing:subject", now: "anchored", why: "the chain of lead-ins, past the run of like lines" },
];
