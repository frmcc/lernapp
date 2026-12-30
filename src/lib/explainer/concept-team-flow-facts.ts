/**
 * The Konzept-Lernen team engine's flow-map nodes from the builders' replies to the linker (P5,
 * P9b): the code checks, coverage and the gap calls, the upload's one tier settle, the coalesced
 * verifies, the cards and the linker — in the order the upload runs them (P9b: no verify before
 * the settle). Split from `./concept-team-flow-knowledge.ts` at P9b; the same rules: structure
 * only, no prompt literals, joined into `CONCEPT_TEAM_FLOW_NODES` by `./concept-team-flow.ts`.
 * [P16] Every node here runs under "team" (`built: true`).
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** Upload, continued: code checks → coverage and gap calls → tier settle → verifier → cards → linker. */
export const CONCEPT_TEAM_FACT_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_checks",
    phase: "upload",
    kind: "system",
    title: { de: "Code-Prüfung der Fakten", en: "Code checks on the facts" },
    tagline: {
      de: "Anker, Namen, Zahlen, Richtung — was nicht auf der Folie steht, fällt",
      en: "Anchor, names, numbers, direction — what the slide lacks is dropped",
    },
    detail: {
      de: "Kein KI-Schritt. reduceBuild sucht jede Belegstelle auf ihrer Seite (locateAnchor) und prüft, ob die tragenden Wörter des Fakts — Namen, Zahlen, die Richtung eines Effekts, Einschränkungen wie „teilweise“ — wirklich darin stehen (checkSlots); ein Anker, den die Folie nur als Frage oder Gegenposition rahmt, trägt keinen Fakt. Dubletten werden zusammengelegt, und welche Fassung bleibt, hängt nicht davon ab, welcher Bauer zuerst fertig war; was über den Platz eines Aufrufs geht, wird für den Stufenabgleich zurückgehalten, nie verworfen. Geprüft wird noch nichts, und keine Karte entsteht.\n\nEin Fakt, der nur in einer Abbildung steht, wartet als figure_pending bis zur nächsten Nacht; seit dem 1. November 2026 bestätigt ihn dann Code, ohne Tipp von dir.",
      en: "Not an AI step. reduceBuild finds every anchor on its page (locateAnchor) and checks that the fact's load-bearing words — names, numbers, the direction of an effect, qualifiers such as “partly” — really stand in it (checkSlots); an anchor the slide only frames as a question or an opposing view carries no fact. Duplicates are merged, and which copy stays does not depend on which builder finished first; what exceeds a call's room is held for the tier settle, never dropped. Nothing is verified yet, and no card is written.\n\nA fact that only a figure shows waits as figure_pending until the next night; since 1 November 2026 code then confirms it, with no tap of yours.",
    },
    inputs: [
      { de: "Die Bauer-Antworten", en: "The builder replies" },
      { de: "Die gespeicherten Seiten", en: "The stored pages" },
    ],
    outputs: [
      { de: "Verankerte, zurückgehaltene oder abgelehnte Fakten (mit Grund)", en: "Anchored, held or rejected facts (with the reason)" },
      { de: "Eine Reparatur je Kern-Einheit", en: "One repair per Kern unit" },
    ],
    built: true,
  },
  {
    id: "team_coverage",
    phase: "upload",
    kind: "system",
    role: "barrier",
    title: { de: "Deckung & Lücken", en: "Coverage & gaps" },
    tagline: {
      de: "Welche Folien haben noch keinen Fakt?",
      en: "Which slides still have no fact?",
    },
    detail: {
      de: "Kein KI-Schritt. Wenn alle Bau-Aufrufe durch sind, zählt computeCoverage die Inhaltsseiten (Seiten mit genug Wörtern, Bildtext mitgezählt, die der Leser nicht übersprungen hat; eine übersprungene Bildseite, deren Bildtext behalten wurde, zählt mit) und wie viele davon einen Fakt tragen — auch einen zurückgehaltenen; ein Bildtext, der eine schon gedeckte Folie wiederholt, gilt als gedeckt. Für die Seiten ohne Fakt plant Code einmal je Upload bis zu zwei Lücken-Aufrufe an die Bauer, mit eigenem Platz je Seite (höchstens 4 Fakten), damit keine Seite leer ausgeht; bleibt danach ein Aufruf frei, nennt einer den Bauern die Zeilen, die auf Seiten mit Fakten noch ungeschrieben sind (offene Zeilen); ihre Fakten gehen mit in den Stufenabgleich. Nach den Prüf-Aufrufen stehen die Zahlen an jeder Vorlesung („Folien abgedeckt 34/38“, dazu je Thema, was du lernst); dann ist die Vorlesung fertig.",
      en: "Not an AI step. Once every build call is through, computeCoverage counts the content pages (pages with enough words, transcript included, that the reader did not skip; a skipped picture page whose transcript was kept counts too) and how many of them carry a fact — a held one too; a transcript that restates an already covered slide counts as covered. For the pages without a fact, code plans up to two gap calls to the builders once per upload, with a room of its own per page (at most 4 facts) so that no page comes away empty; when a call is left after them, one gives the builders the lines still unwritten on pages that have facts (open lines); their facts join the tier settle. After the verify calls the numbers show on every lecture (\"slides covered 34/38\", plus what you study per topic); then the lecture is done.",
    },
    inputs: [
      { de: "Die Seiten und alle Fakten des Uploads", en: "The upload's pages and all its facts" },
    ],
    outputs: [
      { de: "Deckung je Vorlesung", en: "Coverage per lecture" },
      { de: "Bis zu zwei Lücken-Aufgaben", en: "Up to two gap tasks" },
    ],
    built: true,
  },
  {
    id: "team_settle",
    phase: "upload",
    kind: "system",
    role: "barrier",
    title: { de: "Stufenabgleich", en: "Tier settle" },
    tagline: {
      de: "Einmal je Upload: welcher Fakt T1, T2 oder T3 wird",
      en: "Once per upload: which fact becomes T1, T2 or T3",
    },
    detail: {
      de: "Kein KI-Schritt. Nach dem letzten Bau- und Lücken-Aufruf gibt zuerst eine Kern-Einheit, die unter ihren behaltenen Fakten keinen abfragbaren Kern hat, ihren Platz an den nächsten Kern-Kandidaten des Lesers ab, dessen Kern sich abfragen lässt (hat ihr Leser-Teil keinen mehr: an die beste solche Einheit dieses Teils) — mit einer Warnung (mehr beim Faktenbauer). Dann ordnet settleTiers alle Fakten des Uploads auf einmal und vergibt T1, T2 und T3 gegen die Deckel des Uploads; T1 richtet sich nach seinen Inhaltsseiten, T3 hat keine Gesamtgrenze. Alles, was du später wiederholst, zählt in den Deckel seiner Stufe; obendrauf kommt nur je Kern-Einheit ihr erster Kernfakt pro Kernfacette; ist der Kern einer Einheit eine Liste, zählt diese als ihr Kern, auf T1 obendrauf wie jeder Kernfakt. Eine Liste, die du mit Namen aufzählen kannst, wird EINE Wiederholung: Sie kostet mehr als ein einzelner Fakt, ihre bloßen Glieder bekommen keinen eigenen Platz; ein Glied mit eigener Aussage steht für sich, mit oder ohne seine Liste. Eine Einheit, die nach einem Glied einer Liste heißt, zählt als dieses Glied und bekommt keinen eigenen Lernplatz — auch jede solche Einheit auf den Folien gleich nach der Liste; eine ausgeschriebene Abkürzung („BMI: Body-Mass-Index“) ist ein Name, keine Definition, außer sie ist der einzige Fakt ihrer Einheit, und nie ein Kern; zwei Lesarten derselben Aussage auf einer Folie nehmen einen Platz, den der Kern behält. Eine Zeile einer Gliederungsfolie („Kategorie: X“) und jeder Fakt einer Folie, die der Leser als Gliederung übersprungen hat, ist nie Definition oder Kern und kommt nur in die Bibliothek (T3). Die Reihenfolge: je T1-Einheit eine Definition, solange ihre Folie noch nichts zum Lernen trägt, und ein abgrenzender Fakt oder eine Regel; dann bekommt jede T1-Einheit ihren ersten Lernplatz (ein Beispiel nur, wenn die Einheit sonst nichts zum Lernen hat), dann jede andere, bevor eine Einheit einen zweiten bekommt; ein Fakt einer T3-Einheit erreicht höchstens T2 und kommt nach denen der T1- und T2-Einheiten; dann zwei Glieder je Liste einer T1-Einheit; dann Einheiten mit noch unbelegten Folien, die Art des Fakts (Definition, Einteilung, Grenzwert, Mechanismus oder Regel, Folge, Therapie) vor dem Gewicht der Einheit (in der Bibliothek umgekehrt) und die Streuung über Themen und Seiten; bei Gleichstand die Zeilenfolge der Folie. Erst hier fällt, was keinen Platz findet — eine Liste mit ihren bloßen Gliedern; die Bibliothek begrenzt nur die Zahl der Textfakten je Seite, die zur Prüfung gehen, nie der Platz einer Einheit. Dieselben Fakten ergeben in jeder Reihenfolge der Bauer dieselben Stufen. Nennen zwei Folien für dasselbe einen widersprüchlichen Grenzwert, hält Code beide zurück, bis du wählst; eine untere und eine obere Grenze desselben Begriffs sind ein Bereich, kein Widerspruch.\n\nDanach bündelt Code die Fakten, die noch ein Urteil brauchen, nach Seiten in wenige Prüf-Aufrufe; eine Einheit, die keiner davon nennt, bekommt ihre Karte sofort. Nach allen Prüfungen füllt Code die T1- und T2-Plätze, die verworfene Fakten frei gemacht haben, nach derselben Ordnung mit geprüften Fakten aus der Bibliothek, bevor die ersten Fragen geschrieben werden — ohne KI-Aufruf.",
      en: "Not an AI step. After the last build and gap call, a Kern unit whose kept facts hold no askable core first hands its place to the reader's next Kern candidate whose core can be asked (when its Reader part has none left: that part's best such unit) — with a warning (more under Fact builders). Then settleTiers ranks all of the upload's facts at once and assigns T1, T2 and T3 against the upload's caps; T1 follows its content pages, T3 has no total. Everything you will later review counts inside its tier's cap; only a core unit's first core fact per core facet comes on top; when a unit's core is a list, that list counts as its core, on top of T1 like every core fact. A list you can recite by name becomes ONE review: it costs more than a single fact, and its bare members take no place of their own; a member stating something of its own stands alone, with or without its list. A unit named after a member of a list counts as that member and gets no place of its own — so does each such unit on the slides right after the list; a spelled-out acronym (“BMI: Body-Mass-Index”) is a name, not a definition, unless it is its unit's only fact, and never a core; two readings of one statement on one slide take one place, which the core keeps. A line of an outline slide (“category: X”) and every fact of a slide the Reader skipped as an outline is never a definition or a core and goes to the library only (T3). The order: for each T1 unit a definition while its slide carries nothing to study yet, and one fact that sets it apart or states a rule; then every T1 unit gets its first studied place (an example only when the unit has nothing else to study), then every other unit, before any unit gets a second; a fact of a T3 unit reaches T2 at most, after those of the T1 and T2 units; then two members of each list of a T1 unit; then units with slides still uncovered, the kind of fact (definition, classification, threshold, mechanism or rule, consequence, therapy) before the unit's weight (the other way round in the library) and the spread over topics and pages; on a tie, the slide's line order. Only here does what finds no place drop — a list with its bare members; the library is bounded only by the number of text facts per page that go to verification, never by a unit's room. The same facts give the same tiers in any order of the builders. When two slides give one subject contradicting thresholds, code holds both back until you pick; a lower and an upper bound of one term are a range, no contradiction.\n\nCode then bundles the facts that still need a verdict, by page, into a few verify calls; a unit none of them names gets its card at once. After every verification, code fills the T1 and T2 places that dropped facts freed with verified library facts, by the same order, before the first questions are written — no AI call.",
    },
    inputs: [
      { de: "Alle verankerten und zurückgehaltenen Fakten des Uploads und seine Listen", en: "All of the upload's anchored and held facts and its lists" },
      { de: "Die Einheiten mit Stufe und Gewicht", en: "The units with their tier and weight" },
    ],
    outputs: [
      { de: "T1, T2 oder T3 je Fakt und Liste; verworfen nur über den Deckeln", en: "T1, T2 or T3 per fact and list; dropped only over the caps" },
      { de: "Gebündelte Prüf-Aufgaben", en: "Bundled verify tasks" },
    ],
    built: true,
  },
  {
    id: "team_verify",
    phase: "upload",
    kind: "llm",
    role: "verifier",
    stepKey: "blueprint",
    meterLabel: "concept_team_verifier",
    promptIds: ["concept_verify", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Nach dem Stufenabgleich gebündelt: ab 6 bis 15 Behauptungen und bis 8 Seiten je Aufruf, nach Seite geordnet; alle auf dem Prüfmodell des Teams",
      en: "Bundled after the tier settle: from 6 up to 15 claims and up to 8 pages per call, ordered by page; all on the team's verify model",
    },
    title: { de: "Quellenprüfer", en: "Source verifier" },
    tagline: {
      de: "Prüft jede Behauptung blind an der Folie",
      en: "Checks every claim blind against the slide",
    },
    detail: {
      de: "Bekommt nur die Seiten und die Behauptungen, nie die Belegstelle des Bauers, und urteilt je Behauptung: gestützt, teilweise, nicht gestützt oder widersprochen — mit einem wörtlichen Zitat, das Code auf der Seite wiederfinden und erneut prüfen muss. Ein Fakt, bei dem ein Fehler die Bedeutung ändert (Namen, Zahlen, Richtung, Reihenfolge, Design, Befund, Formel), wird nur gelehrt, wenn der Prüfer ihn gestützt hat; alles andere als „gestützt“ verwirft ihn mit Begründung. Er läuft wie jede Rolle standardmäßig auf Gemini 3.8 Flash (high), nie unter Version 3.8 (TEAM_ALL_FLASH); nach dem fünften Lauf hast du am 2. Oktober 2026 entschieden, bei Flash zu bleiben — die Ausnahmeliste je Rolle (TEAM_PRO_ROLES) ist leer. Eine Belegstelle, die aus einem Bild gelesen wurde, prüft er am Seitenbild: Stehen ihre Wörter lesbar da?\n\nIn der Vorschau mischt Code je Aufruf 1–2 falsche Lockvogel-Behauptungen aus den Fakten des Stücks unter — nie eine, die so auf ihrer Folie steht; hält der Prüfer eine für gestützt, zählen seine Urteile dieses Aufrufs nicht und das Stück wird einmal mit frischen Lockvögeln wiederholt.",
      en: "Gets only the pages and the claims, never the builder's anchor, and rules on each claim: supported, partly, unsupported or contradicted — with a verbatim quote code must find again on the page and check once more. A fact whose error changes the meaning (names, numbers, direction, order, design, result, formula) is taught only once the verifier supports it; anything short of \"supported\" drops it with a reason. Like every role it runs on Gemini 3.8 Flash (high) by default, never below version 3.8 (TEAM_ALL_FLASH); after the fifth run you chose on 2 October 2026 to stay on flash — the per-role exception list (TEAM_PRO_ROLES) is empty. An anchor read from a picture it checks against the page image: are its words legibly there?\n\nIn the preview, code mixes 1–2 false decoy claims built from the chunk's own facts into each call — never one that stands so on its slide; if the verifier supports one, its verdicts in that call do not count and the chunk is re-run once with fresh decoys.",
    },
    inputs: [
      { de: "Die Seiten der Behauptungen (bei Seitenumbruch die nächste mit)", en: "The claims' pages (the next one too across a page break)" },
      { de: "Die Behauptungen, ohne Belegstelle", en: "The claims, without their anchor" },
    ],
    outputs: [
      { de: "Ein Urteil mit Zitat je Behauptung", en: "One verdict with a quote per claim" },
      { de: "Geprüfte oder verworfene Fakten", en: "Verified or dropped facts" },
    ],
    built: true,
  },
  {
    id: "team_cards",
    phase: "upload",
    kind: "system",
    title: { de: "Karte & Lerneinheiten", en: "Card & study units" },
    tagline: {
      de: "Eine Einheit ist fertig, sobald nichts mehr an ihr baut",
      en: "A unit is done once nothing is still building it",
    },
    detail: {
      de: "Kein KI-Schritt. Sobald für eine Einheit kein Bau-, Prüf- oder Reparatur-Aufruf mehr offen ist, schreibt Code ihre Karte als Revision 1 aus den lehrbaren Fakten (die typisierte Karte, dazu die Kurzform, die die bisherige Bibliothek liest) und legt ihre Lerneinheiten an: T1-Fakten ab dem nächsten Lerntag zum Abrufen, T2-Fakten nur für die Wiederholungen vor der Klausur, T3-Fakten nur auf der Karte. Ein Kern-Konzept bekommt zusätzlich seinen Kernabruf; ist sein Kern ein einziger Fakt, trägt der Kernabruf ihn, ohne eigene Wiederholung dieses Fakts. Die Tiefenfragen folgen später.",
      en: "Not an AI step. Once no build, verify or repair call is open for a unit, code writes its card as revision 1 from the teachable facts (the typed card, plus the short form the existing library reads) and creates its study units: T1 facts for recall from the next study day, T2 facts only for the reviews before the exam, T3 facts on the card only. A Kern concept also gets its core recall; when its core is a single fact, the core recall carries it, with no review of that fact of its own. The deep questions follow later.",
    },
    inputs: [
      { de: "Geprüfte und verankerte Fakten einer Einheit", en: "A unit's verified and anchored facts" },
    ],
    outputs: [
      { de: "Karte, Revision 1", en: "Card, revision 1" },
      { de: "Lerneinheiten je Fakt und Kern", en: "Study units per fact and Kern" },
    ],
    built: true,
  },
  {
    id: "team_link",
    phase: "upload",
    kind: "llm",
    role: "linker",
    stepKey: "blueprint",
    meterLabel: "concept_team_linker",
    promptIds: ["concept_link", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Ein Aufruf je Vorlesung mit bis zu 200 Kandidaten; mehr Kandidaten: zwei Aufrufe nach Art-Familie",
      en: "One call per lecture with up to 200 candidates; more candidates: two calls by kind family",
    },
    title: { de: "Verknüpfer", en: "Linker" },
    tagline: {
      de: "Abgeschaltet: keine Kanten mehr zu dem, was du im Modul schon gelernt hast",
      en: "Switched off: no more edges to what you already know in the module",
    },
    detail: {
      de: "Abgeschaltet seit dem 5. November 2026: Code ruft ihn nicht mehr auf, die Vorlesung ist fertig, sobald ihre Karten stehen, und die Nacht wiederholt keinen gescheiterten Verknüpfer. Verwechslungspartner kommen nur noch vom Leser und von den Bauern (innerhalb eines Uploads) und aus Kanten, die schon gespeichert sind. So lief er vorher: Bekommt die neuen Einheiten der Vorlesung mit ihren wichtigsten Fakten und bis zu 200 Kandidaten: die Konzepte desselben Moduls über alle Vorlesungen und Semester, dazu Methoden und gleichartige Konzepte anderer Module. Er schlägt typisierte Kanten vor — setzt voraus, verwechselbar mit, konkurriert mit, stützt oder widerlegt, erweitert, nutzt die Methode, erklärt, ist dasselbe wie —, jede mit zitiertem Fakt oder Begründung.\n\nCode prüft jede Kante, behält je Knoten die wertvollsten bis zu einer festen Zahl und macht „dasselbe wie“ und „erweitert“ nur zu Vorschlägen. Seit dem 20. Oktober 2026 gibt es keinen Tipp mehr: Die Nacht führt einen Vorschlag selbst zusammen, wenn beide Konzepte wirklich gleich heißen; „erweitert“ wird nie zusammengelegt.",
      en: "Switched off since 5 November 2026: code no longer calls it, a lecture is done once its cards stand, and the night retries no failed linker. Confusion partners now come only from the reader and the builders (within one upload) and from edges already stored. This is how it ran before: gets the lecture's new units with their key facts and up to 200 candidates: the concepts of the same module across all lectures and semesters, plus methods and same-kind concepts of other modules. It proposes typed edges — presupposes, confusable with, rivals, supports or refutes, extends, uses the method, explains, is the same as — each with a cited fact or a reason.\n\nCode checks every edge, keeps the most valuable ones per node up to a fixed number and turns \"is the same as\" and \"extends\" into proposals only. Since 20 October 2026 there is no tap any more: the night merges a proposal itself when both concepts really carry the same name; \"extends\" is never merged.",
    },
    inputs: [
      { de: "Die neuen Einheiten mit ihren Fakten", en: "The new units with their facts" },
      { de: "Kandidaten aus dem Modul und verwandten Modulen", en: "Candidates from the module and related modules" },
    ],
    outputs: [
      { de: "Aktive Kanten", en: "Active edges" },
      { de: "Zusammenlege-Vorschläge (gleicher Name: die Nacht legt sie zusammen)", en: "Merge proposals (same name: the night merges them)" },
    ],
    built: true,
  },
];
