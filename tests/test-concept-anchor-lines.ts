// @suite conceptanchor
/**
 * Konzept-Lernen team engine — P9b's source binding by line (book §5.2.2; the second Abo preview's
 * findings), statistics fixtures only. Third file of `npm run test:conceptanchor`. Pins:
 *   1. a 1–3-word anchor as 1–3 whole lines of its page, unique there, the first entered after
 *      „ - “, „:“ or „;“ (Must 4); why an anchor was missed (`locateAnchorOrMiss`); a page's
 *      transcript after the mark, a hit there `fromImage` (decision b);
 *   2. `checkSlots`: a SUBJECT from the nearest heading line that covers it (soft
 *      `subject_from_heading`), qualifiers per clause and approximators per number (Must 6), a
 *      threshold as the rise or fall (Could F15);
 *   3. the heading walk (Must 3b) and the figure's fragments (Must 5);
 *   4. the second run's rejected facts through `reduceBuild` (tests/concept-realrun-fixtures.ts);
 *   5. [P9e, Must 4] the parent line over a run of items, the topic line past the walk, the direction
 *      words „gesteigert*“ and „verkuerz*“, an example's direction scoped to the clauses it touches.
 *   The live P9b re-run's findings (P9d): tests/test-concept-anchor-p9d.ts.
 */
import {
  ANCHOR_MAX_WORDS, IMAGE_TEXT_MARK, SOFT_SLOT_REASONS, applyTranscripts, checkSlots, fragmentAnchor, locateAnchor, locateAnchorOrMiss, nameLexicon,
  nearestHeading, ownText, type PageText, type SlotContext,
} from "../src/lib/concepts/concept-anchor";
import type { FactDraft } from "../src/lib/concepts/concept-facts";
import { factCapsOf, type KnowledgePage } from "../src/lib/concepts/concept-knowledge";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import { reduceBuild } from "../src/lib/concepts/concept-build-reduce";
import { REALRUN2_CASES, REALRUN2_PAGES, REALRUN2_UNITS } from "./concept-realrun-fixtures";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const pg = (page: number, text: string, tableText = "", sourceId = "s1"): PageText => ({ sourceId, page, text, tableText, figureHeavy: false, textless: false });
const hit = (page: number, level: string) => ({ sourceId: "s1", page, level, ambiguous: false });
type Slots = Pick<FactDraft, "subject" | "relation" | "value" | "qualifier" | "direction" | "system">;
const fact = (subject: string, relation: string, value: string, qualifier = "-", direction: Slots["direction"] = "none"): Slots =>
  ({ subject, relation, value, qualifier, direction, system: null });
const NAMES = nameLexicon([]);
const run = (f: Slots, anchor: string, over: Partial<SlotContext> = {}) => checkSlots(f, anchor, { names: NAMES, pageText: "", pageTitle: "", heading: null, ...over });
const codes = (r: ReturnType<typeof run>) => r.reasons.map((x) => `${x.code}${x.detail ? `:${x.detail}` : ""}`);
const is = (f: Slots, anchor: string, want: string[], over: Partial<SlotContext> = {}) => eq(codes(run(f, anchor, over)), want);
const ok = (f: Slots, anchor: string, over: Partial<SlotContext> = {}) => run(f, anchor, over).ok;
const has = (f: Slots, anchor: string, code: string) => codes(run(f, anchor)).includes(code);

// 1. Short anchors, the reasons for a miss, transcripts
console.log("short anchors, miss reasons, transcripts (P9b)");
{
  const short = [
    pg(1, "Lagemaße\n- Median\n- Median\nDer Modus ist der häufigste Wert der Verteilung\n- Quartil,"),
    pg(2, "Streuungsmaße\nMaße - Varianz:\nquadrierte Abweichungen\nMittelwert; Spannweite\n= Differenz\n- Kennwerte: Lage, Streuung, Form"),
  ];
  const why = (a: string, page = 1) => { const r = locateAnchorOrMiss(a, short, { page }); return "miss" in r ? r.miss : `${r.level}@${r.page}`; };
  check("a 1-word whole list line, trailing punctuation aside", why("Quartil") === "exact@1" && why("Quartil,") === "exact@1");
  check("1–3 whole lines, the first entered after „ - “ or „;“", why("Varianz: quadrierte Abweichungen", 2) === "exact@2" && why("Spannweite = Differenz", 2) === "exact@2");
  check("…and a line's end after „:“: 3 words, the rest of their line", why("Lage, Streuung, Form", 2) === "exact@2");
  check("miss reasons: too_short (whole lines twice on a page), not_line_aligned (inside a line), not_found, too_long",
    why("Median") === "too_short" && why("Modus") === "not_line_aligned" && why("Varianz: quadrierte", 2) === "not_line_aligned"
    && why("Interquartilsabstand") === "not_found" && why("Die Varianz ist nie negativ und in quadrierten Einheiten") === "not_found"
    && why(Array.from({ length: ANCHOR_MAX_WORDS + 1 }, (_, i) => `wort${i}`).join(" ")) === "too_long" && why("„ “") === "too_short",
    ["Median", "Modus", "Varianz: quadrierte", "Interquartilsabstand", "„ “"].map((a) => why(a, a === "Varianz: quadrierte" ? 2 : 1)));
  check("locateAnchor is the hit or null", locateAnchor("Median", short, { page: 1 }) === null && locateAnchor("Quartil", short, { page: 1 })?.page === 1);
  // P9b review: twice on its cited page is too_short though another page holds it once; the cited
  // page inside a line is not_line_aligned; a running header's tail is entered nowhere.
  const cited = [...short, pg(5, "Kennwerte\nMedian\nModus")];
  const whyC = (a: string, page = 1) => { const r = locateAnchorOrMiss(a, cited, { page }); return "miss" in r ? r.miss : `${r.level}@${r.page}`; };
  const headed = [1, 2].map((n) => ({ ...pg(n, `Statistik I – Grundlagen der Inferenz\nFolie ${n}\n- Mittelwert: Summe durch n`), title: `Folie ${n}` }));
  check("a short anchor never leaves its cited page when it stands there: twice → too_short, in a line → not_line_aligned; the header's tail is no line",
    whyC("Median") === "too_short" && whyC("Modus") === "not_line_aligned" && whyC("Modus", 5) === "exact@5"
    && locateAnchorOrMiss("Grundlagen der Inferenz", headed, { page: 1 }).hasOwnProperty("miss") && locateAnchor("Summe durch n", headed, { page: 2 })?.page === 2,
    [whyC("Median"), whyC("Modus"), locateAnchorOrMiss("Grundlagen der Inferenz", headed, { page: 1 })]);

  const own = [pg(1, "Boxplot\nAbbildung rechts"), pg(2, "Lagemaße\nDer Median teilt die geordneten Werte")];
  const read = applyTranscripts(own, [{ sourceId: "s1", page: 1, lines: ["Die Box reicht vom ersten bis zum dritten Quartil", " Whisker ", ""] },
    { sourceId: "s1", page: 3, lines: ["nirgends"] }]);
  check("applyTranscripts: the own text, the mark on its line, the transcript's lines; a page without one is the same object",
    read[0].text === `Boxplot\nAbbildung rechts\n${IMAGE_TEXT_MARK}\nDie Box reicht vom ersten bis zum dritten Quartil\nWhisker` && read[1] === own[1] && own[0].text === "Boxplot\nAbbildung rechts"
    && read.length === 2, read[0].text);
  check("…applied again it replaces the transcript; ownText drops it", applyTranscripts(read, [{ sourceId: "s1", page: 1, lines: ["Median"] }])[0].text === `Boxplot\nAbbildung rechts\n${IMAGE_TEXT_MARK}\nMedian`
    && ownText(read[0].text) === "Boxplot\nAbbildung rechts");
  check("an anchor found only in a transcript is fromImage; in the own text it is not; the mark itself is no text",
    eq(locateAnchor("Die Box reicht vom ersten bis zum dritten Quartil", read, { page: 1 }), { ...hit(1, "exact"), fromImage: true })
    && eq(locateAnchor("Whisker", read, { page: 1 }), { ...hit(1, "exact"), fromImage: true }) && eq(locateAnchor("Abbildung rechts", read, { page: 1 }), hit(1, "exact"))
    && locateAnchor("aus Bild gelesen", read, { page: 1 }) === null);
  // [P9h5, SYS10-4] re-premised: the cited page first and whole — its own text, then its transcript, then any other page.
  const rep = applyTranscripts(own, [{ sourceId: "s1", page: 1, lines: ["Der Median teilt die geordneten Werte", "Abbildung rechts"] }]);
  check("the own text wins over its page's transcript; the cited page's transcript over another page's own text (cited there, that)",
    eq(locateAnchor("Abbildung rechts", rep, { page: 1 }), hit(1, "exact")) && eq(locateAnchor("Der Median teilt die geordneten Werte", rep, { page: 1 }), { ...hit(1, "exact"), fromImage: true })
    && eq(locateAnchor("Der Median teilt die geordneten Werte", rep, { page: 2 }), hit(2, "exact")));
}

// 2. checkSlots
console.log("checkSlots (P9b)");
{
  const heads = run(fact("Varianz", ":", "4,1 bis 4,6", "Stichprobe"), "Stichprobe: 4,1 bis 4,6", { heading: "Median\nVarianz = mittlere quadrierte Abweichung" });
  check("SUBJECT from the nearest heading line that covers it: soft subject_from_heading, never code-teachable",
    heads.ok && !heads.teachableByCode && heads.subjectFrom === "title" && eq(codes(heads), ["subject_from_heading:varianz = mittlere quadrierte abweichung"]), codes(heads));
  check("…from the page title it stays code-teachable; from no line it is missing",
    run(fact("Varianz", ":", "4,1 bis 4,6", "Stichprobe"), "Stichprobe: 4,1 bis 4,6", { pageTitle: "Varianz" }).teachableByCode
    && is(fact("Modus", ":", "4,1 bis 4,6", "Stichprobe"), "Stichprobe: 4,1 bis 4,6", ["slot_word_missing:subject:modus"], { heading: "Median\nVarianz" }));
  const m = "Median der Stichprobe", md = ["Median\nStichprobe", `Kennwerte\n${m}`].map((heading) => run(fact(m, ":", "robust"), "robust", { heading }));
  check("…one heading line covers every missing word: never pieced from two lines (2026-11-06: the verifier's)", md.every((r) => r.ok)
    && eq(md.map(codes), [["slot_word_missing:subject:median", "slot_word_missing:subject:stichprobe"], ["subject_from_heading:median der stichprobe"]]));
  const M = "Median: robust, ca. 50 % der Werte darunter";
  check("an approximator binds to its number: out of scope for another clause, required with the number",
    ok(fact("Median", ":", "robust"), M) && is(fact("Median", ":", "50 % der Werte darunter"), M, ["qualifier_missing:ca"]));
  check("a hedge in a sibling clause is out of scope; in the fact's own clause it stays",
    ok(fact("ANOVA", "=", "Varianzanalyse"), "ANOVA = Varianzanalyse (eher bei drei Gruppen, hier robust)")
    && is(fact("ANOVA", "bei", "drei Gruppen"), "ANOVA = Varianzanalyse (eher bei drei Gruppen, hier robust)", ["qualifier_missing:eher"])
    && is(fact("Rangtests", "empfohlen", "für normalverteilte Stichproben"), "es werden nur Rangtests für nicht normalverteilte Stichproben empfohlen",
      ["negation_missing:nicht", "qualifier_missing:nur"]));
  check("P9b review: a restriction in its own clause („nur bei …“) binds the claim before it; a hedge's own modifier („fast“) is no content",
    is(fact("Mittelwert", "=", "Median"), "Mittelwert = Median (nur bei symmetrischen Verteilungen)", ["qualifier_missing:nur"])
    && is(fact("Normalverteilung", ":", "Mittelwert = Median"), "Normalverteilung: Mittelwert = Median, nur bei symmetrischen Verteilungen", ["qualifier_missing:nur"])
    && is(fact("Varianz", "ist", "positiv"), "Varianz: positiv, fast immer", ["qualifier_missing:immer"])
    && ok(fact("Median", "ist", "robust"), "Median: robust, ca. 50 % der Werte darunter") && ok(fact("ANOVA", "=", "Varianzanalyse"), "ANOVA = Varianzanalyse (eher bei drei Gruppen)")
    && ok(fact("Mittelwert", "=", "Median", "nur bei symmetrischen Verteilungen"), "Mittelwert = Median (nur bei symmetrischen Verteilungen)"));
  check("a threshold comparison in the slots states the anchor's rise or fall",
    ok(fact("großer Effekt", ":", "> 0,8"), "Deutlicher Anstieg der Effektstärke (großer Effekt) > 0,8")
    && ok(fact("kleiner Effekt", ":", "< 0,2"), "Abnahme der Effektstärke (kleiner Effekt) < 0,2")
    && has(fact("großer Effekt", ":", "> 0,8"), "Deutliche Abnahme der Effektstärke (großer Effekt) > 0,8", "direction_mismatch:none≠down")
    && ok(fact("H0", "wird verworfen bei", "p < .05"), "H0 wird verworfen bei p < .05"));
}

// 3. The heading walk, a figure's fragments
console.log("heading walk, fragments (P9b)");
{
  const walk = { title: "Streuung II.", text: ["Statistik I, Methoden – Grundlagen", "Streuung II.", "Aufgabe: Streuungsmaße beschreiben die Breite",
    "- Varianz = mittlere quadrierte Abweichung", "- Stichprobe: 4,1 bis 4,6", "- Population: 3,9 bis 4,4", "Rechenweg: 4 Schritte",
    "- wichtigstes Streuungsmaß: Standardabweichung", "- misst die Breite der Verteilung", "- 2 Formen: n oder n − 1",
    "Kennwerte:", "Lage:", "Mittel: Summe durch n", "Mitte: Median", "Verteilungsformen: Schiefe, Wölbung"].join("\n") };
  check("nearestHeading (P9b): the definition line over the anchor's run of like lines, a lead-in's subject, the chain of lead-ins",
    nearestHeading("Stichprobe: 4,1 bis 4,6", walk) === "Varianz = mittlere quadrierte Abweichung" && nearestHeading("Population: 3,9 bis 4,4", walk) === "Varianz = mittlere quadrierte Abweichung"
    && nearestHeading("misst die Breite der Verteilung", walk) === "wichtigstes Streuungsmaß: Standardabweichung"
    && nearestHeading("2 Formen: n oder n − 1", walk) === "Standardabweichung"
    && nearestHeading("Verteilungsformen: Schiefe, Wölbung", walk) === "Lage\nKennwerte",
    ["Stichprobe: 4,1 bis 4,6", "Population: 3,9 bis 4,4", "misst die Breite der Verteilung", "2 Formen: n oder n − 1", "Verteilungsformen: Schiefe, Wölbung"].map((a) => nearestHeading(a, walk)));
  const box = { title: "Lagemaße", text: ["Lagemaße", "Median + Modus:", "brauchen keine Intervallskala", "Mittelwert nutzt alle Werte", "zählt jeden Wert für kurze Zeit als",
    "Summand", "verschiebt sich mit Extremwerten", "Bootstrap", "Jackknife", IMAGE_TEXT_MARK, "Streuung der Schätzer"].join("\n") };
  check("…a label over a narrow box, never a wrapped line; a label over a like line is a list; never past a transcript's mark",
    nearestHeading("verschiebt sich mit Extremwerten", box) === "Mittelwert nutzt alle Werte" && nearestHeading("Jackknife", box) === null
    && nearestHeading("Streuung der Schätzer", box) === null && nearestHeading("brauchen keine Intervallskala", box) === "Median + Modus",
    ["verschiebt sich mit Extremwerten", "Jackknife", "Streuung der Schätzer"].map((a) => nearestHeading(a, box)));
  // P9b review: under a lead-in whose first item opens lower-case, a capitalised noun phrase is one
  // more item (the replay's p9 shape), while a line with a claim of its own („Mittelwert nutzt alle
  // Werte“, above) still heads its block.
  const h = "hängen vom Stichprobenumfang ab", preds = (item: string) => ({ title: "Kennwerte", text: ["Kennwerte", "Streuungsmaße:", "messen die Breite", item, h].join("\n") });
  check("…a capitalised noun-phrase item of a predicate list reaches the list's lead-in, never stops the walk as a label",
    ["Quadrierte Abweichungen", "Berechnung im Datensatz"].every((i) => nearestHeading(h, preds(i)) === "Streuungsmaße"
      && is(fact("Streuungsmaße", "hängen ab", "vom Stichprobenumfang"), h, ["subject_from_heading:streuungsmasse"], { heading: nearestHeading(h, preds(i)), pageText: preds(i).text, pageTitle: "Kennwerte" }))
    && nearestHeading(h, preds("Varianz quadriert die Abweichungen")) === "Varianz quadriert die Abweichungen",
    ["Quadrierte Abweichungen", "Berechnung im Datensatz", "Varianz quadriert die Abweichungen"].map((i) => nearestHeading(h, preds(i))));
  const items = { title: "Lagemaße II.", text: ["Lagemaße II.", "Drei Lagemaße:", "Median", "Modus", "Mittelwert", "Die Streuung folgt später."].join("\n") };
  check("…every item of a one-word list reaches the list's lead-in past its like lines, not only the first",
    ["Median", "Modus", "Mittelwert"].every((a) => nearestHeading(a, items) === "Drei Lagemaße"), ["Median", "Modus", "Mittelwert"].map((a) => nearestHeading(a, items)));
  // The settle slot's case: the lead-in alone names the subject, the title does not; every item passes.
  const bare = { title: "Kennwerte II.", text: ["Kennwerte II.", "Lagemaße:", "Median", "Modus", "Mittelwert", "Die Streuung folgt später."].join("\n") };
  const listed = ["Median", "Modus", "Mittelwert"].map((a) => run(fact("Lagemaße", "umfassen", a), a, { heading: nearestHeading(a, bare), pageText: bare.text, pageTitle: bare.title }));
  check("…so „Lagemaße:⏎Median⏎Modus⏎Mittelwert“ gives every item its subject from the lead-in (soft subject_from_heading), never slot_word_missing:subject",
    listed.every((r) => r.ok && eq(codes(r), ["subject_from_heading:lagemasse"])), listed.map(codes));
  const read = { title: "Boxplot", text: ["Boxplot", IMAGE_TEXT_MARK, "Robuste Kennwerte", "▪ Median bleibt bei schiefen", "Verteilungen", "stabil",
    "▪ Quartile teilen die Box", "▪ Whisker: bis 1,5 IQR", "Ausreißer einzeln"].join("\n") };
  check("…a line hanging under a bullet (its wrapped rest, capital or not) is never a heading; nor a bulleted lead-in's line",
    nearestHeading("Quartile teilen die Box", read) === "Robuste Kennwerte" && nearestHeading("Median bleibt bei schiefen Verteilungen stabil", read) === "Robuste Kennwerte"
    && nearestHeading("Ausreißer einzeln", read) === "Whisker: bis 1,5 IQR",
    ["Quartile teilen die Box", "Median bleibt bei schiefen Verteilungen stabil", "Ausreißer einzeln"].map((a) => nearestHeading(a, read)));
  // Review P9D-COR-3: a lower-case descriptor under its term, over a predicate or a formula, runs on to the term (P9d's label needs a bare item below).
  const term = (lines: string[]) => ({ title: "Kennwerte", text: ["Kennwerte", ...lines].join("\n") });
  const described = [
    [term(["Median", "robuste Lageschätzung", "teilt die geordnete Reihe in zwei Hälften"]), "teilt die geordnete Reihe in zwei Hälften", fact("Median", "teilt", "die geordnete Reihe in zwei Hälften")],
    [term(["Nominalskala", "keine Rangfolge", "nur Gleichheit prüfbar"]), "nur Gleichheit prüfbar", fact("Nominalskala", ":", "nur Gleichheit prüfbar")],
    [term(["Varianz", "mittlere quadrierte Abweichung", "s² = Summe der Quadrate durch n − 1"]), "s² = Summe der Quadrate durch n − 1", fact("Varianz", "=", "Summe der Quadrate durch n − 1")],
  ] as const;
  const describedRuns = described.map(([page, anchor, f]) => ({ heading: nearestHeading(anchor, page), r: run(f, anchor, { heading: nearestHeading(anchor, page), pageText: page.text, pageTitle: page.title }) }));
  check("…a lower-case descriptor over a predicate or a formula is no label: the walk reaches the term, the SUBJECT comes from it (never slot_word_missing:subject)",
    describedRuns.every(({ heading, r }, i) => (heading ?? "").split("\n").includes(described[i][2].subject) && r.ok && codes(r).every((c) => !c.startsWith("slot_word_missing"))),
    describedRuns.map(({ heading, r }) => [heading, codes(r)]));
  const fig = { title: "Streudiagramm", text: "Streudiagramm\nAlter\nPunkte\nr = 0,82\n- Die Punkte streuen um die Gerade" };
  const sig = { title: "Signifikanz", text: ["Signifikanz", "Fläche", "Grenze", "kritischer Wert bei", "Alpha von", "fünf Prozent", "(zweiseitig)",
    "Verfahren mit Rängen:", "Vorzeichen", "Rangsumme", "Beispiele für Rangtests", "Wilcoxon", "Mediantest", "z-Wert", "0,05", "Tabelle"].join("\n") };
  check("fragmentAnchor (P9b Must 5): never ≥ 4 words, a digit, a comparison sign or a parenthesis",
    !fragmentAnchor("Alter Punkte r = 0,82", fig) && !fragmentAnchor("0,05", sig) && !fragmentAnchor("(zweiseitig)", sig) && fragmentAnchor("Fläche Grenze", sig));
  check("…never wrapped prose (a line ending „bei“ or „von“, a next line opening lower-case)",
    !fragmentAnchor("bei Alpha von", sig) && !fragmentAnchor("Alpha von fünf", sig) && !fragmentAnchor("Grenze kritischer", sig));
  check("…never a list line under a lead-in „…:“ or a list label (≥ 3 words), past its like lines",
    !fragmentAnchor("Rangsumme", sig) && !fragmentAnchor("Mediantest", sig) && !fragmentAnchor("Wilcoxon Mediantest", sig));
}

// 4. The second run's rejected facts
console.log("the second Abo preview's rejected facts (P9b regression)");
{
  // The real reduce (P9b review): facet, illegible marks, the body-sparse path, no_content and the
  // figure path all run between the anchor checks; rooms wide enough that nothing is held.
  const names = nameLexicon(REALRUN2_PAGES);
  const caps = factCapsOf(40, { ...CONCEPT_POLICY.facts, t2PerLecture: 40, perBuilderCall: 60, perUnit: 40 });
  const red = reduceBuild({ facts: REALRUN2_CASES.map((c) => c.fact), sets: [], contrasts: [], procs: [], statuses: [], newUnits: [] },
    { mode: "units", units: REALRUN2_UNITS, pages: REALRUN2_PAGES, names, existing: [], caps });
  const slotsOf = (keys: string[]) => REALRUN2_CASES.filter((c) => keys.includes(c.fact.key)).map(({ fact: f }) => {
    const page = REALRUN2_PAGES.find((p) => p.page === f.page) as KnowledgePage;
    return checkSlots({ subject: f.subject, relation: f.relation, value: f.value, qualifier: f.qualifier, direction: f.direction as Slots["direction"], system: null }, f.anchor,
      { names, pageText: page.text, pageTitle: page.title, heading: nearestHeading(f.anchor, page), tableText: page.tableText });
  });
  const verdictOf = (key: string): string => {
    const f = red.facts.find((x) => x.key === key);
    return !f ? "missing" : f.status === "anchored" ? `anchored${f.note?.includes("slot_word_missing") ?`+risk:${f.risk}:${codes(slotsOf([key])[0])}` : ""}` : f.status === "figure_pending" ? "figure" : `${f.status === "dropped" ? "" : `${f.status}:`}${f.note ?? ""}`;
  };
  const got = REALRUN2_CASES.map((c) => ({ c, v: verdictOf(c.fact.key) }));
  const off = got.filter(({ c, v }) => (c.now.startsWith("anchored") || c.now === "figure" ? v !== c.now : !v.startsWith(c.now)));
  const passed = got.filter(({ v }) => v.startsWith("anchored")).length;
  check(`${passed} of ${REALRUN2_CASES.length} now pass (header title, heading walk, whole short lines, clause-scoped hedges, thresholds, text on figure slides; 2026-11-06: the verifier's); the rest fail for their reason`,
    !off.length && passed === 19, off.map(({ c, v }) => `${c.fact.key} (${c.why}): ${v}`));
  const fromHeading = slotsOf(["G1", "G2", "G3", "G4", "G6", "G19", "G21", "G22", "G23"]);
  check("a SUBJECT found by the heading walk is never code-teachable: the verifier confirms it",
    fromHeading.every((r) => r.ok && !r.teachableByCode && r.reasons.every((x) => SOFT_SLOT_REASONS.has(x.code) && x.code !== "slot_word_missing") && r.reasons.some((x) => x.code === "subject_from_heading")),
    fromHeading.map((r) => r.reasons));
}

// 5. P9e: the parent line, the topic line, direction words
console.log("parent line, topic line, direction words (P9e, Must 4)");
{
  const model = { title: "Modellprüfung", text: ["Statistik II – Regression", "Modellprüfung", "Vorgehen:", "Regressionsanalyse, immer mit Residuenplot (Ziel: unauffällige Reste)",
    "Prüfung der Normalverteilung", "Prüfung der Homoskedastizität", "Eingewöhnung (30 %): 1 - 6 Wochen nach Studienbeginn", "unregelmäßige Antworten",
    "Die Varianz misst die Streuung, nicht die Lage.", "Standardabweichung"].join("\n") };
  const parent = "Regressionsanalyse, immer mit Residuenplot (Ziel: unauffällige Reste)\nVorgehen";
  check("the parent line ending its own clause heads its run of items, then the lead-in above it; „… (30 %): 1 - 6 Wochen …“ heads the item below it",
    nearestHeading("Prüfung der Normalverteilung", model) === parent && nearestHeading("Prüfung der Homoskedastizität", model) === parent
    && nearestHeading("unregelmäßige Antworten", model) === "Eingewöhnung (30 %): 1 - 6 Wochen nach Studienbeginn\nVorgehen",
    ["Prüfung der Normalverteilung", "Prüfung der Homoskedastizität", "unregelmäßige Antworten"].map((a) => nearestHeading(a, model)));
  check("…a sentence ending in a full stop heads nothing; the item's SUBJECT from the parent line is soft (subject_from_heading)",
    nearestHeading("Standardabweichung", model) !== "Die Varianz misst die Streuung, nicht die Lage."
    && is(fact("Regressionsanalyse", ":", "Prüfung der Homoskedastizität"), "Prüfung der Homoskedastizität", ["subject_from_heading:regressionsanalyse, immer mit residuenplot (ziel: unauffaellige reste)"],
      { heading: nearestHeading("Prüfung der Homoskedastizität", model), pageText: model.text, pageTitle: model.title }),
    nearestHeading("Standardabweichung", model));
  const survey = { title: "Befragung", text: ["Befragung", "Online-Fragebogen: kostengünstig, schnell", "Nachteile", "soziale Erwünschtheit", "geringe Rücklaufquote"].join("\n") };
  const q = "geringe Rücklaufquote", nh = nearestHeading(q, survey);
  const polar = ["Nachteile", "Online-Fragebogen"].map((s) => run(fact(s, "-", q), q, { heading: nh, pageText: survey.text, pageTitle: survey.title }));
  check("[review P9E-COR-5] a bare label over a lower-case run („Nachteile“) heads its run — the lead line above it is no parent; a SUBJECT from the label passes, one without its polarity does not (2026-11-06: the verifier's)",
    nh === "Nachteile" && polar.every((r) => r.ok) && eq(polar.map(codes), [["subject_from_heading:nachteile"], ["slot_word_missing:subject:online-fragebogen"]]), polar.map(codes));
  const topic = { title: "Intervallschätzung:", text: ["Statistik II – Schätzen", "Intervallschätzung:", "Anwendung: Konfidenzintervall",
    "um den Schätzwert liegt ein Bereich plausibler Werte", "Folgen: schmale Intervalle bei großem n", "Breite:", "hängt von n und der Streuung ab"].join("\n") };
  const pairs = { title: "Kennwerte", text: "Statistik II\nKennwerte\nLagemaß: Median\nStreuungsmaß: Varianz\nFormmaß: Schiefe" };
  const br = "Breite: hängt von n und der Streuung ab", head = nearestHeading(br, topic);
  check("the topic line „Anwendung: Konfidenzintervall“ heads „Breite: …“ three lines below, past the definition line that closes the walk; a run of „Label: Term“ pairs is no topic",
    head === "Folgen: schmale Intervalle bei großem n\nAnwendung: Konfidenzintervall" && nearestHeading("Formmaß: Schiefe", pairs) === null
    && is(fact("Konfidenzintervall", "Breite:", "hängt von n und der Streuung ab"), br, ["subject_from_heading:anwendung: konfidenzintervall"], { heading: head, pageText: topic.text, pageTitle: topic.title }),
    [head, nearestHeading("Formmaß: Schiefe", pairs)]);
  check("direction words: „verkürzte Intervalle bei großem n“ reads down, „gesteigerter Stichprobenumfang“ up (the live run dropped both as direction_mismatch)",
    ok(fact("großes n", ":", "verkürzte Intervalle", "-", "down"), "verkürzte Intervalle bei großem n") && ok(fact("Teststärke", ":", "gesteigerter Stichprobenumfang", "-", "up"),
      "Teststärke: gesteigerter Stichprobenumfang") && has(fact("großes n", ":", "Intervalle"), "verkürzte Intervalle bei großem n", "direction_mismatch:none≠down"));
  const effects = "Messfehler, verkürzte Skalen (Deckeneffekt, Bodeneffekt)";
  const ex = (type: string) => checkSlots({ ...fact("Messfehler", ":", "Deckeneffekt, Bodeneffekt"), type }, effects, { names: NAMES, pageText: "", pageTitle: "", heading: null });
  check("an example drops a direction only in a clause its slots touch; any other fact still keeps the anchor's direction",
    ex("example").ok && ex("property").reasons.some((r) => r.code === "direction_mismatch") && !checkSlots({ ...fact("Skalen", ":", "Deckeneffekt"), type: "example" },
      "verkürzte Skalen (Deckeneffekt)", { names: NAMES, pageText: "", pageTitle: "", heading: null }).ok, [ex("example").reasons, ex("property").reasons]);
}

if (failures) {
  console.error(`\nconceptanchor: ${failures} check(s) failed (lines)`);
  process.exit(1);
}
console.log("\nconceptanchor: all checks passed (lines: short anchors, transcripts, headings, clauses)");
