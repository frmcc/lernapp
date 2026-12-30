// @suite teamitemsio
// Team engine — P9h4 (SYS-3): the blind item check's CONTEXT shows each fact's slide section and a „:“ fact's facet word, pure.
/*
 * What is pinned, and why it matters (ORCHESTRATOR-NOTES „Real-run findings — ninth live run (2026-10-03, …)“ SYS-3, and
 * „Orchestrator decisions on the ninth run“ item 3, Must 3's CONTEXT half): run 9's Kern
 * core item retired twice as ambiguous (R25, R33) because the CONTEXT showed a slide's „Folge“ line as „UNIT: VALUE“ beside
 * the „Definition · UNIT — …“ lines, so the check read it as a fourth definition line; R30 and R19 retired off the context
 * for words only a heading held.
 *   §1 `concept-page-sections.ts › sectionOf`: the section over an anchor — a transcript's „Definition“ / „Folge“ over their
 *      bullets, a lead-in „…:“, a section word alone, a list's head, the anchor's own heading line, sibling labels; the
 *      page's title when nothing heads it; null (unknown, never another section) for a run's head, a wrapped line's rest, a
 *      label under a bullet, a sub-heading line, a table row, an anchor off the page — and Statistik I's own text layer.
 *   §2 `anchorLead`, `sharesWord`, `facetHeading`: the facet word an anchor opens with; never a SUBJECT's word, a sentence's
 *      piece or a citation.
 *   §3 `concept-facts.ts › renderFact` with `facetWord`: „SUBJECT · WORD: VALUE“ for a „:“ fact only; every other caller (no
 *      facetWord, a row's own `facet` key) renders byte-identical.
 *   §4 `team-items-context.ts › contextFacts` through the solve composer: R25's shape reads „UNIT · Folge: …“; a heading in
 *      front of a line that does not show it; nothing for the page's title or a list the heading names; a reads without
 *      sections prints as before.
 *   §5 `› factSectionOf`, the S1 ↔ S2 contract: the section the reads attach, trimmed; null when there is none.
 * Test content: statistics (root rule 12); §1's last block is Statistik I's own text layer (lecture 1, Schäfer).
 */
// SECTIONS (grep "^// §"):
//   §1 sections · §2 facet words · §3 renderFact · §4 CONTEXT lines · §5 the contract

import { renderFact } from "../src/lib/concepts/concept-facts";
import { anchorLead, facetHeading, sectionOf, sharesWord } from "../src/lib/concepts/concept-page-sections";
import { factSectionOf } from "../src/lib/quiz/team-items-context";
import { itemsIO } from "../src/lib/quiz/team-items-io";
import type { ItemFact, ItemReads, ItemSet, StoredItem } from "../src/lib/quiz/team-items-reads";
import { check, concept, ctxOf, eq, fact, finish, reads, stored, targetsOf, taskOf, texts } from "./team-items-fixtures";

const page = (title: string, ...lines: string[]) => ({ title, text: lines.join("\n") });

// §1 sections
function sections() {
  console.log("P9h4 — the slide section over an anchor (`sectionOf`)");
  // Run 9's p49 shape in statistics: a transcript's „Definition“ over three bullets, „Folge“ over one, „Berechnung“ over one.
  const se = page("Standardfehler", "Statistik I", "Standardfehler", "[aus Bild gelesen]", "Statistik I – Standardfehler", "Definition",
    "- Streuung der Stichprobenmittelwerte", "- Standardabweichung der Stichprobenverteilung", "- „Messgenauigkeit des Mittelwerts“", "Folge",
    "- breitere Konfidenzintervalle bei kleinen Stichproben", "Berechnung", "- Standardabweichung geteilt durch die Wurzel aus n");
  const got = ["Streuung der Stichprobenmittelwerte", "Messgenauigkeit des Mittelwerts", "breitere Konfidenzintervalle bei kleinen Stichproben",
    "Standardabweichung geteilt durch die Wurzel aus n", "Statistik I – Standardfehler"].map((a) => sectionOf(a, se));
  check("a transcript's „Definition“ heads its three bullets, „Folge“ the next, „Berechnung“ the last (run 9's p49 shape); a line under no heading past the mark: the title",
    eq(got, ["Definition", "Definition", "Folge", "Berechnung", "Standardfehler"]), got);
  const tt = page("t-Test", "t-Test", "Voraussetzungen:", "Normalverteilung der Werte", "Varianzhomogenität", "(Levene-Test)", "Unabhängigkeit der Messungen",
    "Praktische Bedeutsamkeit:", "Effektstärke", "(„Cohens d“)", "kleine Stichproben:", "geringe Teststärke");
  const lead = ["Normalverteilung der Werte", "Varianzhomogenität", "Unabhängigkeit der Messungen", "Praktische Bedeutsamkeit: Effektstärke („Cohens d“)", "geringe Teststärke"]
    .map((a) => sectionOf(a, tt));
  check("a lead-in heads its run of labels and asides; the anchor's own first line heads it (R30's shape); a lower-case lead-in, adjective and noun",
    eq(lead, ["Voraussetzungen", "Voraussetzungen", "Voraussetzungen", "Praktische Bedeutsamkeit", "kleine Stichproben"]), lead);
  const ki = page("Konfidenzintervall", "Konfidenzintervall", "Definition („Vertrauensbereich“)", "Bereich, der den Parameter mit 95 % Sicherheit überdeckt",
    "Interpretation", "bei wiederholter Ziehung enthalten 95 % der Intervalle den Parameter");
  const word = ["Bereich, der den Parameter mit 95 % Sicherheit überdeckt", "Definition („Vertrauensbereich“) Bereich, der den Parameter mit 95 % Sicherheit überdeckt",
    "bei wiederholter Ziehung enthalten 95 % der Intervalle den Parameter"].map((a) => sectionOf(a, ki));
  check("a section word alone heads an unbulleted line, its aside kept (R19's „Definition („…“)“ shape, the anchor opening with it too)",
    eq(word, ["Definition („Vertrauensbereich“)", "Definition („Vertrauensbereich“)", "Interpretation"]), word);
  const run = page("Kennwerte", "Kennwerte", "Lagemaße:", "der Median teilt die Verteilung", "Die Varianz misst die Streuung", "nutzt alle Werte", "reagiert auf Ausreißer");
  check("a capitalised line over lower-case predicates heads their run: no lead-in above it is their section (null), the line right under it keeps it",
    sectionOf("nutzt alle Werte", run) === null && sectionOf("reagiert auf Ausreißer", run) === null && sectionOf("der Median teilt die Verteilung", run) === "Lagemaße");
  const fig = page("Streuungsmaße", "Streuungsmaße", "Spannweite", "- Maximum minus Minimum", "Varianz", "- mittlere quadrierte Abweichung");
  const prose = page("Streuungsmaße", "Streuungsmaße", "Spannweite", "- Maximum minus Minimum", "Varianz misst die Streuung um den Mittelwert", "- quadriert die Abweichungen");
  check("a label over a bullet after the title heads it; a label or a sentence right under a bullet is a wrapped rest or a figure's label: unknown, never the heading above",
    sectionOf("Maximum minus Minimum", fig) === "Spannweite" && sectionOf("mittlere quadrierte Abweichung", fig) === null && sectionOf("quadriert die Abweichungen", prose) === null,
    sectionOf("quadriert die Abweichungen", prose));
  const sentence = page("Ausreißer", "Ausreißer", "Beispiele zeigen die Verzerrung", "durch Ausreißer im Datensatz");
  const claim = page("Konfidenzintervall", "Konfidenzintervall", "95 % der Werte:", "liegen im Intervall");
  check("a section word heads only alone („Beispiele zeigen die Verzerrung“ is a line of prose); a lead-in opening with a number is a claim („95 % der Werte:“)",
    sectionOf("durch Ausreißer im Datensatz", sentence) === null && sectionOf("liegen im Intervall", claim) === "Konfidenzintervall",
    [sectionOf("durch Ausreißer im Datensatz", sentence), sectionOf("liegen im Intervall", claim)]);
  const sub = page("Varianz", "Varianz", "Definition", "mittlere quadrierte Abweichung vom Mittelwert", "Unterschied zur Standardabweichung: quadrierte Einheit",
    "deshalb schwer zu deuten");
  check("a sub-heading line („Unterschied zur …: …“) takes no heading from above, nor does a line past it",
    sectionOf("mittlere quadrierte Abweichung vom Mittelwert", sub) === "Definition" && sectionOf("Unterschied zur Standardabweichung: quadrierte Einheit", sub) === null
    && sectionOf("deshalb schwer zu deuten", sub) === null);
  const split = page("Streuungsmaße: Überblick", "Streuungsmaße: Überblick", "[aus Bild gelesen]", "Streuungsmaße:", "Überblick", "- Spannweite", "- Varianz");
  const table = page("Quantile", "Quantile", "Kennwert:", "Anteil [%]", "Median | 50");
  check("a transcript's split title („Streuungsmaße: ⏎ Überblick“) is the title, never a heading; a table row, an anchor off the page, no page: null",
    sectionOf("Varianz", split) === "Streuungsmaße: Überblick" && sectionOf("Anteil [%] | Median | 50", table) === null && sectionOf("Interquartilsabstand", fig) === null
    && sectionOf("Spannweite", null) === null, sectionOf("Varianz", split));
  const wrapped = page("Kennwerte", "Kennwerte", "Wichtige Kennwerte der Verteilung sind", "Mittelwert und Median", "- beide beschreiben die Lage");
  const comma = page("Kennwerte", "Kennwerte", "Lagemaße wie Mittelwert,", "Median und Modus", "- beschreiben die Lage");
  check("a wrapped line's rest over a bullet is no list head — the line above ends on a lower-case word or a comma: unknown",
    sectionOf("beide beschreiben die Lage", wrapped) === null && sectionOf("beschreiben die Lage", comma) === null, [sectionOf("beide beschreiben die Lage", wrapped), sectionOf("beschreiben die Lage", comma)]);
  const cite = page("Kennwerte", "Kennwerte", "Quelle:", "Bortz & Schuster (2016), Kapitel 2");
  check("a citation's lead-in („Quelle:“) heads nothing: the title", sectionOf("Bortz & Schuster (2016), Kapitel 2", cite) === "Kennwerte", sectionOf("Bortz & Schuster (2016), Kapitel 2", cite));

  // Statistik I (lecture 1, Schäfer): its text layer as the intake reads it — p3, p16, p24, p25, p28.
  const head = "VL STATISTIK I – THOMAS SCHÄFER";
  const p3 = page("HERZLICH WILLKOMMEN", head, "HERZLICH WILLKOMMEN", "3", "Aufbau des Moduls M24 – STATISTIK I & II", "In diesem Semester", "§ Vorlesung Statistik I",
    "§ plus Übung/Seminar (Vertiefung und Einüben der Inhalte der Vorlesung, Fragen,", "Wiederholung, Softwaretraining)", "§ Abschluss: Klausur", "Im nächsten Semester",
    "§ Vorlesung Statistik II");
  const p16 = page("Beispiel: Brustkrebs-Screening bei Frauen", head, "Beispiel: Brustkrebs-Screening bei Frauen", "Fazit des Leibniz-Institut für Wirtschaftsforschung:",
    "Wie kommen die Berichte nun aber zu der Behauptung, dass das Screening die", "Sterblichkeit um 20 – 30% verringert?");
  const p24 = page("HYPOTHESEN IN DER PSYCHOLOGIE", head, "HYPOTHESEN IN DER PSYCHOLOGIE", "Hypothesen: vorläufige/vermutete", "Antworten auf Forschungsfragen",
    "§ verbinden Theorie und Empirie", "§ kommen aus Alltag oder aus", "Theorien/Modellen");
  const p25 = page("VARIABLEN IN DER PSYCHOLOGIE", head, "VARIABLEN IN DER PSYCHOLOGIE", "Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten",
    "betreffen", "§ Merkmale können von Person zu Person variieren (inter-individuell) oder innerhalb", "einer Person über verschiedene Zeitpunkte oder Situationen hinweg (intra-",
    "individuell)", "Variablen lassen sich unterscheiden", "§ nach der Art ihrer Ausprägungen", "§ nach ihrer Beobachtbarkeit");
  const p28 = page("VARIABLEN IN DER PSYCHOLOGIE", head, "VARIABLEN IN DER PSYCHOLOGIE", "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei",
    "Experimenten)", "§ unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable", "erfasst (z.B. Hintergrundmusik in Supermarkt A, aber nicht in Supermarkt B)");
  const stat = [sectionOf("Vorlesung Statistik I", p3), sectionOf("Vorlesung Statistik II", p3), sectionOf("Wie kommen die Berichte nun aber zu der Behauptung", p16),
    sectionOf("verbinden Theorie und Empirie", p24), sectionOf("nach ihrer Beobachtbarkeit", p25),
    sectionOf("Variable: Menge von Merkmalsausprägungen (mind. 2), die Erleben und Verhalten", p25),
    sectionOf("unabhängig: wird systematisch variiert bzw. als Ursache für eine andere Variable", p28)];
  // [P9h5, SYS10-5] p28's item now takes its wrapped list head (run 10's R9/R11 retired off the context under the title alone;
  // tests/test-concept-sections-p9h5.ts pins the rule).
  check("Statistik I: p3 „In diesem Semester“ heads its bullets, „Im nächsten Semester“ right under a bullet is not read (null); p16's lead-in; p24's wrapped „Antworten auf Forschungsfragen“ heads nothing (null); p25's „Variablen lassen sich unterscheiden“; p25's definition line: the title; [P9h5] p28's item: its list head „… (bei ⏎ Experimenten)“",
    eq(stat, ["In diesem Semester", null, "Fazit des Leibniz-Institut für Wirtschaftsforschung", null, "Variablen lassen sich unterscheiden",
      "VARIABLEN IN DER PSYCHOLOGIE", "Zwei Möglichkeiten der Rolle von Variablen im Forschungsprozess (bei Experimenten)"]), stat);
}

// §2 facet words
function facetWords() {
  console.log("P9h4 — the facet word an anchor opens with (`anchorLead`, `sharesWord`, `facetHeading`)");
  const leads = ["Folgen: breitere Konfidenzintervalle", "- Beispiel: Körpergröße in cm", "Praktische Bedeutsamkeit: Effektstärke („Cohens d“)"].map(anchorLead);
  check("„W: …“ names its VALUE by W (a bullet off; up to four words)", eq(leads, ["Folgen", "Beispiel", "Praktische Bedeutsamkeit"]), leads);
  const none = ["Quelle: Bortz & Schuster (2016)", "Werte, die: oberhalb des Medians liegen", "Mittelwert, Median: Lagemaße", "Anteil der Werte unter: 50 %", "Varianz = mittlere quadrierte Abweichung",
    "Konfidenzintervall (95 %): Bereich um den Schätzwert", "Die Stichprobe ist zu klein", "Effektstärken nach Cohen in drei Stufen geordnet: klein, mittel, groß"].map(anchorLead);
  check("never a citation, a sentence's piece (a comma, a function word last), „=“, a bracket before the colon, no colon, more than four words",
    none.every((x) => x === null), none);
  check("`sharesWord`: the same word, ≥ 6 first letters, a hyphenated part or a compound's tail; a facet word shares none",
    sharesWord("Stichprobenumfang", "Stichprobe") && sharesWord("Prüfgröße", "t-Prüfgröße") && sharesWord("Varianz", "Fehlervarianz") && sharesWord("Median", "Median")
    && !sharesWord("Folgen", "Kleine Stichproben") && !sharesWord("Lebensdauer", "Standardfehler") && !sharesWord("Beispiel", "Verhältnisskala"));
  check("`facetHeading`: a section word first names a VALUE („Folge“, „Voraussetzungen“, „Definition („…“)“); a name never („Anscombe-Quartett“, „Praktische Bedeutsamkeit“)",
    facetHeading("Folge") && facetHeading("Voraussetzungen") && facetHeading("Definition („Vertrauensbereich“)") && !facetHeading("Anscombe-Quartett")
    && !facetHeading("Praktische Bedeutsamkeit"));
}

// §3 renderFact
function render() {
  console.log("P9h4 — `renderFact`'s facetWord");
  const se = { subject: "Standardfehler", relation: ":", value: "breitere Konfidenzintervalle", qualifier: "", system: null };
  check("a „:“ fact with its facet word reads „SUBJECT · WORD: VALUE“, its conditions after it",
    renderFact({ ...se, facetWord: "Folge" }) === "Standardfehler · Folge: breitere Konfidenzintervalle"
    && renderFact({ ...se, qualifier: "bei kleinen Stichproben", facetWord: "Folge:" }) === "Standardfehler · Folge: breitere Konfidenzintervalle (bei kleinen Stichproben)",
    renderFact({ ...se, facetWord: "Folge" }));
  const row = { ...se, facet: "course", type: "property" };
  check("without facetWord byte-identical — a fact row carrying its own `facet` key („course“) too: every other caller is unchanged",
    renderFact(se) === "Standardfehler: breitere Konfidenzintervalle" && renderFact(row) === renderFact(se) && renderFact({ ...se, facetWord: "" }) === renderFact(se), renderFact(row));
  const verb = renderFact({ subject: "Der Standardfehler", relation: "sinkt", value: "mit wachsendem n", qualifier: "", system: null, facetWord: "Folge" });
  const member = renderFact({ subject: "Median", relation: ":", value: "teilt die Verteilung", qualifier: "", system: null, setName: "Lagemaße", facetWord: "Definition" });
  const arrow = renderFact({ subject: "Kleine Stichproben", relation: "→", value: "breite Intervalle", qualifier: "", system: null, facetWord: "Folge" });
  check("a verb relation, a list member and an arrow ignore it", verb === "Der Standardfehler sinkt mit wachsendem n" && member === "Lagemaße · Median — teilt die Verteilung"
    && arrow === "Kleine Stichproben → breite Intervalle", [verb, member, arrow]);
  const carried = renderFact({ subject: "Folgen kleiner Stichproben", relation: ":", value: "breite Intervalle", qualifier: "", system: null, facetWord: "Folgen" });
  const lead = renderFact({ subject: "Folgen", relation: ":", value: "breite Intervalle", qualifier: "", system: null, unitName: "Kleine Stichproben", facetWord: "Folgen" });
  check("a SUBJECT that carries the word already gets it not twice (its unit's lead included)",
    carried === "Folgen kleiner Stichproben: breite Intervalle" && lead === "Kleine Stichproben – Folgen: breite Intervalle", [carried, lead]);
}

// §4 CONTEXT lines
type Sectioned = ItemFact & { section?: string | null };
const sectioned = (f: ItemFact, section: string | null): Sectioned => ({ ...f, section });
const D1 = fact("F-sf-1", { conceptId: "C-sf", facet: "definition", setId: "S-sf", pos: 1, subject: "Standardfehler", relation: ":", value: "Streuung der Stichprobenmittelwerte",
  page: 21, anchor: "Streuung der Stichprobenmittelwerte" });
const D2 = fact("F-sf-2", { ...D1, id: "F-sf-2", pos: 2, value: "Standardabweichung der Stichprobenverteilung", anchor: "Standardabweichung der Stichprobenverteilung", text: undefined });
const D3 = fact("F-sf-3", { ...D1, id: "F-sf-3", pos: 3, value: "Messgenauigkeit des Mittelwerts", anchor: "Messgenauigkeit des Mittelwerts", text: undefined });
const FOLGE = fact("F-sf-folge", { conceptId: "C-sf", type: "property", facet: "course", subject: "Standardfehler", relation: ":",
  value: "breitere Konfidenzintervalle bei kleinen Stichproben", page: 21, anchor: "breitere Konfidenzintervalle bei kleinen Stichproben" });
const NORM = fact("F-tt-norm", { conceptId: "C-tt", type: "assumption", facet: "assumptions", subject: "Die Werte", relation: "sind", value: "normalverteilt", page: 30,
  anchor: "Normalverteilung der Werte" });
const TITLED = fact("F-tt-df", { conceptId: "C-tt", type: "number", facet: "formula", subject: "Freiheitsgrade", relation: ":", value: "n - 1", page: 30, anchor: "Freiheitsgrade: n - 1" });
const EXAMPLE = fact("F-tt-ex", { conceptId: "C-tt", type: "example", facet: "example", subject: "Verhältnisskala", relation: ":", value: "Körpergröße in cm", page: 30,
  anchor: "Beispiel: Körpergröße in cm" });
const FORMULA = fact("F-sf-formel", { conceptId: "C-sf", type: "formula", facet: "formula", subject: "Standardfehler", relation: ":", value: "Standardabweichung geteilt durch Wurzel n",
  page: 21, anchor: "Standardfehler (Standardabweichung geteilt durch Wurzel n)" });
const PRETEST = fact("F-tt-pre", { conceptId: "C-tt", type: "number", facet: "result", subject: "Mittelwert", relation: ":", value: "12 Punkte", qualifier: "Pretest; Gruppe A",
  page: 30, anchor: "Gruppe A Pretest: 12 Punkte" });
const DEFSET: ItemSet = { id: "S-sf", conceptId: "C-sf", name: "Definition", ordered: false, size: 3, status: "complete", anchor: "Definition", page: 21, members: [D1, D2, D3] };
const CORE = stored("I-sf-core", "forward_cue", { family: "forward_cue", elements: [D1, D2, D3].map((d, i) => ({ id: `E${i + 1}`, text: d.text, factIds: [d.id], core: true, kind: "fact" as const })) },
  { conceptId: "C-sf", form: "core", text: "Standardfehler – wie lautet die Definition? Zwei bis drei Sätze.", targets: targetsOf({ facts: [D1.id, D2.id, D3.id], cores: ["C-sf"], primary: { kind: "core", id: "C-sf" } }) });
const FWD = stored("I-tt-fwd", "forward_cue", { family: "forward_cue", elements: [{ id: "E1", text: NORM.text, factIds: [NORM.id], core: true, kind: "fact" }] },
  { conceptId: "C-tt", form: "forward", text: "t-Test – welche Verteilung setzt er voraus? Ein Satz.", targets: targetsOf({ facts: [NORM.id], primary: { kind: "fact", id: NORM.id } }) });

/** In-memory reads over the §4 facts: `withSections` attaches each fact's section as the item reads do (`sectionOf` over its page). */
function contextReads(withSections: boolean): ItemReads {
  const sections: Record<string, string | null> = { "F-sf-1": "Definition", "F-sf-2": "Definition", "F-sf-3": "Definition", "F-sf-folge": "Folge",
    "F-sf-formel": "Berechnung", "F-tt-norm": "Voraussetzungen", "F-tt-df": "t-Test", "F-tt-ex": null, "F-tt-pre": null };
  const all = [D1, D2, D3, FOLGE, FORMULA, NORM, TITLED, EXAMPLE, PRETEST].map((f) => (withSections ? sectioned(f, sections[f.id]) : f));
  const items: StoredItem[] = [CORE, FWD];
  return {
    ...reads,
    facts: async (_u, ids) => all.filter((f) => ids.includes(f.id)),
    conceptFacts: async (_u, ids) => all.filter((f) => ids.includes(f.conceptId)),
    concepts: async (_u, ids) => [concept("C-sf", "Standardfehler", { kern: true, kind: "Construct" }), concept("C-tt", "t-Test", { kind: "Method" })].filter((c) => ids.includes(c.id)),
    sets: async (_u, ids) => [{ ...DEFSET, members: all.filter((f) => f.setId === "S-sf") }].filter((s) => ids.includes(s.id)),
    items: async (_u, ids) => items.filter((i) => ids.includes(i.id)),
    pageTitles: async (_u, pages) => new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, p.page === 21 ? "Standardfehler" : "t-Test"])),
  };
}
const contextOf = async (r: ItemReads, language: "german" | "english" = "german") => {
  const call = await itemsIO(r).check.compose(ctxOf({ language }), taskOf("chk:qa:p9h4:solve:0", "item_check", { mode: "solve", itemIds: [CORE.id, FWD.id], purpose: "draft" }));
  return (/===CONTEXT_START===\n([\s\S]*?)\n===CONTEXT_END===/.exec(texts(call)[1])?.[1] ?? "").split("\n").filter((l) => /^F\d+: /.test(l)).map((l) => l.replace(/^F\d+: /, ""));
};

async function contextLines() {
  console.log("P9h4 — the CONTEXT's fact lines (`contextFacts`, `sectionLine`)");
  const now = await contextOf(contextReads(true)), before = await contextOf(contextReads(false)), en = await contextOf(contextReads(true), "english");
  check("R25's shape: the „Folge“ line beside the „Definition“ list reads „UNIT · Folge: …“ (it read „UNIT: …“ without its section); the list lines stay as they were",
    now.includes("Standardfehler · Folge: breitere Konfidenzintervalle bei kleinen Stichproben [S. 21]")
    && before.includes("Standardfehler: breitere Konfidenzintervalle bei kleinen Stichproben [S. 21]")
    && ["Streuung der Stichprobenmittelwerte", "Standardabweichung der Stichprobenverteilung", "Messgenauigkeit des Mittelwerts"]
      .every((v) => now.includes(`Definition · Standardfehler — ${v} [S. 21]`) && before.includes(`Definition · Standardfehler — ${v} [S. 21]`)), { now, before });
  check("a heading the line does not show stands in front („Voraussetzungen › …“); the page's title prints nothing",
    now.includes("Voraussetzungen › Die Werte sind normalverteilt [S. 30]") && now.includes("Freiheitsgrade: n - 1 [S. 30]") && !now.some((l) => l.startsWith("t-Test ›")), now);
  check("an anchor's own lead names its VALUE even where the reads attach no section („Verhältnisskala · Beispiel: …“), never a lead the line holds already",
    now.includes("Verhältnisskala · Beispiel: Körpergröße in cm [S. 30]") && before.includes("Verhältnisskala · Beispiel: Körpergröße in cm [S. 30]")
    && now.includes("Mittelwert: 12 Punkte (Pretest; Gruppe A) [S. 30]"), now);
  check("a SUBJECT its anchor prints takes its section in front, never as a facet word („Berechnung › Standardfehler: …“; run 9's p49 shape, a term under its section)",
    now.includes("Berechnung › Standardfehler: Standardabweichung geteilt durch Wurzel n [S. 21]"), now);
  const plain = [D1, D2, D3].map((d) => `Definition · Standardfehler — ${d.value} [S. 21]`);
  check("a reads without sections prints every line as `renderFact` did, but for an anchor's lead; the same lines in an English request (slide words)",
    plain.every((l) => before.includes(l)) && before.includes("Die Werte sind normalverteilt [S. 30]") && eq(now.length, before.length)
    && eq(en.map((l) => l.replace(/\[p\. (\d+)\]$/, "[S. $1]")), now), { before, en });
}

// §5 the contract
function contract() {
  console.log("P9h4 — `factSectionOf` (S1 ↔ S2)");
  check("the section the reads attach, one space between words; null for none, an empty or blank one, a fact without the field",
    factSectionOf({ section: "  Klinische   Bedeutsamkeit " }) === "Klinische Bedeutsamkeit" && factSectionOf({ section: "" }) === null && factSectionOf({ section: "  " }) === null
    && factSectionOf({ section: null }) === null && factSectionOf({ page: 3 }) === null && factSectionOf(undefined) === null && factSectionOf(null) === null);
}

async function main() {
  sections();
  facetWords();
  render();
  await contextLines();
  contract();
  finish("test-team-context-p9h4.ts");
}
main().catch((e) => { console.error(e); process.exit(1); });
