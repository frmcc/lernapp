/**
 * The Konzept-Lernen team engine's flow-map nodes of the knowledge roles (P5) — the upload from
 * page intake to the builders; from the code checks to the linker: `./concept-team-flow-facts.ts`
 * (split at P9b). Structure only, no prompt text. [P16] The run intake (`team_intake`) is the node
 * of the code role `intake` (`src/lib/team/team-intake.ts › intakeModule`), and every node here
 * runs under "team" (`built: true`).
 *
 * One sibling file per build stage keeps each under the code size cap (book D32):
 * `./concept-team-flow.ts` holds the types, the prompt ids and the phases and joins every
 * sibling's nodes into `CONCEPT_TEAM_FLOW_NODES`; a later phase adds its nodes in a sibling of
 * its own (`concept-team-flow-<stage>.ts`) plus one spread there. Same rule as the map: no prompt
 * literals — the client-half pin of `tests/test-concept-flow.ts` reads every
 * `concept-team-flow*.ts` of this folder.
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** Upload: pages → run intake → reader and transcriber → units → builders (the rest: `./concept-team-flow-facts.ts`). */
export const CONCEPT_TEAM_KNOWLEDGE_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_pages",
    phase: "upload",
    kind: "system",
    title: { de: "Seiten erfassen", en: "Page intake" },
    tagline: {
      de: "Code zerlegt PDF und Word in Seiten — noch kein Modell",
      en: "Code splits PDF and Word into pages — no model yet",
    },
    detail: {
      de: "Kein KI-Schritt. Noch in der Upload-Anfrage zieht extractSourcePages aus jeder Datei Seitentext, Folientitel und Tabellenzeilen und merkt sich Abbildungsseiten und Seiten ohne Textebene. Angenommen werden nur PDF und Word; eine PDF, die überwiegend aus Seiten ohne Text besteht (ein Scan), wird abgelehnt, bevor ein Aufruf Kontingent kostet, und eine doppelt hochgeladene Datei wird übergangen.\n\nDanach legt Code den Lauf mit seiner Aufrufgrenze an (ein fester Block je angefangene 30 Seiten, gezählt nach der größeren Zahl aus Text- und Inhaltsseiten — eine Folie, deren Inhalt ein Bild ist, zählt als Inhaltsseite mit) und reiht die Leser-Aufgaben ein; die Seiten bleiben gespeichert, damit jeder spätere Schritt dieselbe Seite zitiert.",
      en: "Not an AI step. Still inside the upload request, extractSourcePages pulls page text, slide titles and table rows out of every file and notes figure pages and pages without a text layer. Only PDF and Word are accepted; a PDF made mostly of pages without text (a scan) is refused before any call spends quota, and a file uploaded twice is skipped.\n\nCode then creates the run with its call cap (a fixed block per started 30 pages, counted by the larger of its text and content pages — a slide whose content is a picture counts as a content page) and queues the reader tasks; the pages stay stored, so every later step cites the same page.",
    },
    inputs: [{ de: "Dein Vorlesungsmaterial (PDF oder Word)", en: "Your lecture material (PDF or Word)" }],
    outputs: [
      { de: "Seiten mit Text, Titel und Tabellenzeilen", en: "Pages with text, title and table rows" },
      { de: "Ein Lauf mit Aufrufgrenze und Leser-Aufgaben", en: "A run with its call cap and reader tasks" },
    ],
    built: true,
  },
  {
    id: "team_intake",
    phase: "upload",
    kind: "system",
    role: "intake",
    title: { de: "Lauf aufnehmen", en: "Run intake" },
    tagline: {
      de: "Code öffnet die Warteschlange — Nachbauen, Übungsblatt",
      en: "Code opens the queue — rebuild, exercise sheet",
    },
    detail: {
      de: "Kein KI-Schritt. Die Code-Aufgabe „intake“ öffnet die Warteschlange eines Nachbauens und eines Übungsblatts. Einen Upload legt seine Anfrage selbst an — Seiten, Lauf und Leser-Aufgaben, die Aufrufgrenze nach der größeren Zahl aus Text- und Inhaltsseiten —, deshalb reiht heute kein Upload diese Aufgabe ein. Ihr Upload-Modus steht im Code trotzdem bereit, läuft aber nie: Er würde einen solchen Lauf nur nachprüfen — jede gespeicherte Quelle muss alle ihre Seiten halten, sonst scheitert der Schritt, statt dass ein Leser eine Lücke liest, und Leser wie Bild-Abschriften stünden unter denselben Schlüsseln an wie beim Start, nichts entstünde doppelt.\n\nBeim Nachbauen einer älteren Vorlesung lädt sie deren archivierte Originale und liest sie wie einen neuen Upload. Gibt es keine, ist eine davon weder PDF noch Word oder fehlt eine im Archiv, endet der Lauf mit „Für Nachbauen bitte als PDF neu hochladen“, und deine Vorlesungen bleiben, wie sie sind. Sonst übernimmt sie die Themen-Vorlesungen dieses Uploads — nie eine, die schon ein anderer Lauf baut —, speichert ihre Seiten, schreibt die Deckel, die ein Upload an diesem Tag bekäme, hebt die Aufrufgrenze auf die eines Uploads dieser Seiten, wenn die größer ist, und reiht die Leser ein, die deine vorhandenen Konzepte zuordnen, statt neue anzulegen — hinter all deiner übrigen Arbeit. Die Spalten der Leiter (Rang, Stufe, beide Daten, die Karte) fasst sie nicht an.\n\nBeim Übungsblatt prüft sie Blatt und Musterlösung nach: Beide gehören zu diesem Auftrag und haben jede Seite gespeichert; erst dann schreibt der Rechenaufgaben-Autor. Hat ein Stopp eine der beiden Dateien schon entfernt, endet der Lauf ohne weiteren Aufruf.",
      en: "Not an AI step. The code task “intake” opens the queue of a rebuild and of an exercise sheet. An upload's own request creates its run — pages, run and reader tasks, the call cap by the larger of its text and content pages —, so no upload queues this task today. Its upload mode is in the code all the same but never runs: it would only re-check such a run — every stored source must hold all its pages, else the step fails instead of a reader reading a gap, and readers and transcribers would stand queued under the same keys as at the start, nothing created twice.\n\nFor a rebuild of an older lecture it downloads that lecture's archived originals and reads them like a new upload. If there are none, one is neither PDF nor Word, or the archive lost one, the run ends with “To rebuild it, upload it again as a PDF” and your lectures stay as they are. Otherwise it claims the upload's topic lectures — never one another run is already building —, stores their pages, writes the caps an upload would get that day, raises the call cap to an upload's for these pages when that is larger, and queues the readers, which map onto your existing concepts instead of creating new ones — behind all your other work. The ladder's columns (rank, stage, both dates, the card) it never touches.\n\nFor an exercise sheet it re-checks the sheet and the model solution: both belong to this order and have every page stored; only then does the procedure author write. If a stop already removed one of the two files, the run ends with no further call.",
    },
    inputs: [
      { de: "Die gespeicherten Quellen des Laufs", en: "The run's stored sources" },
      { de: "Beim Nachbauen: die archivierten Originale", en: "For a rebuild: the archived originals" },
    ],
    outputs: [
      { de: "Leser- und Abschrift-Aufgaben", en: "Reader and transcriber tasks" },
      { de: "Beim Nachbauen: Deckel und Aufrufgrenze eines Uploads", en: "For a rebuild: an upload's caps and call cap" },
      { de: "Beim Übungsblatt: freie Bahn für den Rechenaufgaben-Autor", en: "For a sheet: the go-ahead for the procedure author" },
    ],
    built: true,
  },
  {
    id: "team_goals",
    phase: "upload",
    kind: "llm",
    carriesSource: true,
    role: "goal_reader",
    stepKey: "topic_scan",
    meterLabel: "concept_team_goals",
    promptIds: ["concept_goals", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: { de: "Ein Aufruf je Upload, vor den Lesern, über den Folientext aller Dateien", en: "One call per upload, before the readers, over the slide text of every file" },
    title: { de: "Lernziel-Leser", en: "Objectives reader" },
    tagline: { de: "Kopiert die Lernziele und Prüffragen des Dozenten wörtlich heraus", en: "Copies the lecturer's objectives and check questions out verbatim" },
    detail: {
      de: "Viele Dozenten schreiben selbst auf die Folien, was du können sollst („Lernziele dieser Sitzung“) und wie sie es prüfen („Überprüfung des Wissens“). Bevor die Leser beginnen, liest dieser schnelle Schritt den Folientext der ganzen Datei und kopiert genau das heraus — jedes Lernziel und jede Prüffrage samt gedruckter Lösung, Wort für Wort, nichts selbst ausgedacht. Gliederung, Denkanstöße und „Haben Sie Fragen?“ zählen nicht.\n\nCode sucht jeden kopierten Text auf den Folien und verwirft, was dort nicht wörtlich steht; eine Lösung bleibt nur, wo sie gedruckt ist. Jeder Leser bekommt die Liste, auch für Seiten außerhalb seines Teils, und markiert, welche Einheit welchem Lernziel dient. Solche Einheiten stehen auf T1 und wiegen mehr, die Obergrenze für T1 bleibt. Die Folie mit den Prüffragen gilt als Stoff, die reine Lernziel-Folie nicht. In der Bibliothek siehst du die Lernziele wörtlich mit ihren Konzepten — und ein Lernziel, zu dem das Team keinen Stoff fand. Scheitert der Aufruf, lesen die Leser ohne Liste wie zuvor.",
      en: "Many lecturers write on the slides themselves what you should be able to do (“Learning objectives of this session”) and how they check it (“Check your knowledge”). Before the readers start, this fast step reads the slide text of the whole file and copies exactly that out — every objective and every check question with its printed answer, word for word, nothing made up. Outlines, prompts for reflection and “Any questions?” do not count.\n\nCode looks for every copied text on the slides and discards what does not stand there verbatim; an answer stays only where it is printed. Every reader gets the list, for pages outside its part too, and marks which unit serves which objective. Such units are T1 and weigh more; the T1 cap stays. The slide with the check questions counts as material, the bare objectives slide does not. In the library you see the objectives verbatim with their concepts — and an objective the team found no material for. If the call fails, the readers read without the list as before.",
    },
    inputs: [{ de: "Der Folientext aller Dateien des Uploads", en: "The slide text of every file of the upload" }],
    outputs: [{ de: "Lernziele und Prüffragen mit Seite, von Code auf den Folien gefunden", en: "Objectives and check questions with their page, found on the slides by code" }],
    built: true,
  },
  {
    id: "team_reader",
    phase: "upload",
    kind: "llm",
    carriesSource: true,
    role: "reader",
    stepKey: "blueprint",
    meterLabel: "concept_team_reader",
    promptIds: ["concept_read", "concept_read_goals", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Ein Aufruf je bis zu 30 Seiten einer Datei (31–60 Seiten: zwei Teile mit einer Seite Überlappung); einmal ein Rest-Teil, wenn ein Teil vor seiner letzten Seite aufhört",
      en: "One call per up to 30 pages of a file (31–60 pages: two parts overlapping by one page); one rest part once if a part stops before its last page",
    },
    title: { de: "Vorlesungs-Leser", en: "Lecture reader" },
    tagline: {
      de: "Kartiert Argumentation, prüfbare Einheiten und ihr Gewicht",
      en: "Maps the argument, the testable units and their weight",
    },
    detail: {
      de: "Liest seinen Teil der PDF vollständig, dazu das Seitenverzeichnis mit den Folientiteln und deine Notiz aus dem Modulprofil. Er schreibt die Themen und den roten Faden der Vorlesung, jede prüfbare Einheit mit ihrer Art (Studie, Theorie, Konstrukt, Methode, Verfahren, Klinisch, Struktur, Begriff), ihren Seiten, ihrem Gewicht und ihrer Stufe T1–T3, dazu Abbildungen, Prüfungshinweise der Folien und Seiten, die nichts Prüfbares tragen. Die zentralsten Einheiten markiert er als Kern-Kandidaten in Rangfolge, über die Themen verteilt.\n\nJede Einheit nennt eine wörtliche Belegstelle, die Code auf der Folie wiederfinden muss. Beim Nachbauen einer älteren Vorlesung bekommt er zusätzlich ihre vorhandenen Konzepte und ordnet ihnen zu, statt sie neu anzulegen.",
      en: "Reads its part of the PDF in full, plus the page index with the slide titles and your note from the module profile. It writes the lecture's topics and line of argument, every testable unit with its kind (study, theory, construct, method, procedure, clinical, structure, term), its pages, its weight and its tier T1–T3, plus figures, exam hints on the slides and pages that carry nothing testable. It marks the most central units as ranked Kern candidates, spread across the topics.\n\nEvery unit names a verbatim anchor that code must find again on the slide. When an older lecture is rebuilt, it also gets that lecture's existing concepts and maps onto them instead of creating new ones.",
    },
    inputs: [
      { de: "Die PDF, in Teilen bis 30 Seiten (Word: der Seitentext)", en: "The PDF, in parts of up to 30 pages (Word: the page text)" },
      { de: "Seitenverzeichnis mit Folientiteln", en: "Page index with slide titles" },
      { de: "Deine Notiz aus dem Modulprofil", en: "Your note from the module profile" },
      { de: "Was der Dozent als Lernziel oder Prüffrage notiert hat", en: "What the lecturer noted as objectives or check questions" },
    ],
    outputs: [
      { de: "Themen und roter Faden", en: "Topics and line of argument" },
      { de: "Einheiten mit Art, Seiten, Stufe und Belegstelle", en: "Units with kind, pages, tier and anchor" },
      { de: "Kern-Kandidaten in Rangfolge", en: "Ranked Kern candidates" },
    ],
    built: true,
  },
  {
    id: "team_transcribe",
    phase: "upload",
    kind: "llm",
    carriesSource: true,
    role: "transcriber",
    stepKey: "blueprint",
    meterLabel: "concept_team_transcriber",
    promptIds: ["concept_transcribe", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Nur für Folien, deren Inhalt ein eingefügtes Bild ist: ein Aufruf je Datei für alle diese Seiten, bei mehr als 12 solchen Seiten gleichmäßig auf mehrere Aufrufe verteilt; ein einziger Aufruf über mehr als 6 Seiten wird in Teile zu höchstens 6 Seiten geteilt, die freie Spuren gleichzeitig lesen; einmal nachgefragt für Seiten, die die Antwort auslässt; eine verworfene oder gesperrte Abschrift einmal neu in Gruppen zu 3–4 Seiten",
      en: "Only for slides whose content is a pasted picture: one call per file for all such pages, spread evenly over several calls above 12 such pages; a single call over more than 6 pages is split into parts of at most 6 pages that idle lanes read at once; asked once more for pages the reply leaves out; a rejected or blocked transcript read once more in groups of 3–4 pages",
    },
    title: { de: "Bild-Abschrift", en: "Picture transcriber" },
    tagline: {
      de: "Schreibt ab, was auf eingefügten Bildern steht — Zeile für Zeile",
      en: "Copies what pasted pictures say — line by line",
    },
    detail: {
      de: "Manche Folien zeigen ihren Stoff als eingefügtes Bild — einen Screenshot, ein Schaubild, eine Tabelle als Grafik. Code erkennt solche Seiten schon beim Erfassen; ihre Wörter sähe sonst kein späterer Schritt. Neben dem Leser bekommt dieser Schritt genau diese Seiten als ausgeschnittene PDF und schreibt ab, was darauf gedruckt ist — wörtlich, in Lesereihenfolge, Tabellenzeilen mit „ | “, ein unsicheres Wort als „[unlesbar]“, nichts ergänzt, übersetzt oder beschrieben.\n\nCode prüft jede Abschrift an ihrer Seite: Kopfzeile und Titel schreibt der Abschreiber immer zuerst ab; fehlen die Wörter, die die Seite als Text trägt, gilt die Abschrift als erfunden und wird verworfen, zwei solche Seiten verwerfen die ganze Antwort. Von einer angenommenen Abschrift lässt Code die Zeilen weg, die die Seite ohnehin als Text trägt; der Rest wird für diese Seite zum Folientext „aus Bild gelesen“, Tabellenzeilen auch zu ihren Tabellenzeilen. Eine verworfene Seite wird nach ihrer Gruppe noch einmal allein gelesen, höchstens sechs je Upload. Eine Seite, die der Leser überspringt, behält ihre Abschrift nur, wenn sie etwas sagt (mindestens zwölf Inhaltswörter) — dann zählt sie wieder als gewöhnliche Seite. Bauer, die diese Seiten bearbeiten, warten auf die Abschrift. Ein Fakt, dessen Beleg daraus stammt, geht immer mit dem Seitenbild an den Prüfer; seit dem 1. November 2026 fragt dich die App danach nicht mehr, ob er stimmt — das Urteil des Prüfers gilt. Scheitert die Abschrift, bleiben diese Seiten Abbildungsseiten wie bisher — der Lauf geht weiter.",
      en: "Some slides show their material as a pasted picture — a screenshot, a chart, a table as a graphic. Code spots such pages at intake already; otherwise no later step would see their words. Beside the reader, this step gets exactly these pages as a cut PDF and copies what is printed on them — verbatim, in reading order, table rows with “ | ”, an uncertain word as “[unlesbar]”, nothing completed, translated or described.\n\nCode checks every transcript against its page: the transcriber always copies the header and the title first; when the words the page carries as text are missing, the transcript counts as invented and is rejected, and two such pages reject the whole reply. Of an accepted transcript code drops the lines the page already holds as text; the rest becomes that page's slide text, “read from a picture”, its table rows its table rows too. A rejected page is read once more on its own after its group, at most six per upload. A page the reader skips keeps its transcript only when it says something (at least twelve content words) — then it counts as an ordinary page again. Builders working on these pages wait for the transcript. A fact whose anchor comes from it always goes to the verifier with the page image; since 1 November 2026 the app no longer asks you afterwards whether it is right — the verifier's verdict stands. If the transcript fails, these pages stay figure pages as before — the run goes on.",
    },
    inputs: [
      { de: "Die Seiten, deren Inhalt ein Bild ist, als ausgeschnittene PDF", en: "The pages whose content is a picture, as a cut PDF" },
      { de: "Der Modulname als Lesehilfe", en: "The module name as a reading aid" },
    ],
    outputs: [
      { de: "Je Seite der gedruckte Text, Zeile für Zeile", en: "Per page the printed text, line by line" },
      { de: "Folientext „aus Bild gelesen“ für die Bauer", en: "Slide text “read from a picture” for the builders" },
    ],
    built: true,
  },
  {
    id: "team_units",
    phase: "upload",
    kind: "system",
    title: { de: "Einheiten festlegen & Commit 1", en: "Fix the units & commit 1" },
    tagline: {
      de: "Code setzt den Kern-Deckel — ab hier bleibt die Vorlesung",
      en: "Code applies the Kern cap — the lecture stays from here on",
    },
    detail: {
      de: "Kein KI-Schritt. Erst wenn jeder Leser-Teil fertig ist, führt reduceReader sie zusammen (eine Einheit, die zwei Teile nennen, zählt einmal), sucht jede Belegstelle auf ihrer Folie und rückt die Seiten danach zurecht; ein Prüfungshinweis, dessen Zitat nicht auf der Folie steht, fällt weg. Kern werden nur so viele Kandidaten, wie dein Kern-Deckel je Upload erlaubt (deine Einstellung, sonst aus deinem Minutenbudget); die übrigen bleiben Konzepte mit Fakten, keines geht verloren.\n\nCommit 1 legt eine ConceptLecture je Thema und eine Concept-Zeile je Einheit an, in der Spur „team“ und nie von der Leiter getrackt, übernimmt die Voraussetzungen und Verwechslungspaare des Lesers als Kanten und plant die Bauer-Aufrufe. Scheitert der Leser endgültig, bleibt nichts zurück.",
      en: "Not an AI step. Only once every reader part is done does reduceReader join them (a unit two parts name counts once), find every anchor on its slide and re-centre the pages on it; an exam hint whose quote is not on the slide is dropped. Only as many candidates become Kern as your Kern cap per upload allows (your setting, else derived from your minute budget); the rest stay concepts with facts, none is lost.\n\nCommit 1 creates one ConceptLecture per topic and one Concept row per unit, in the \"team\" lane and never tracked by the ladder, keeps the reader's prerequisites and confusable pairs as edges, and plans the builder calls. If the reader fails for good, nothing is left behind.",
    },
    inputs: [
      { de: "Alle Leser-Antworten", en: "Every reader reply" },
      { de: "Die gespeicherten Seiten", en: "The stored pages" },
    ],
    outputs: [
      { de: "ConceptLecture- und Concept-Zeilen", en: "ConceptLecture and Concept rows" },
      { de: "Bauer-Aufgaben je Familie, Kern zuerst", en: "Builder tasks per family, Kern first" },
    ],
    built: true,
  },
  {
    id: "team_build",
    phase: "upload",
    kind: "llm",
    role: "builder",
    stepKey: "blueprint",
    meterLabel: "concept_team_builder",
    promptIds: [
      "concept_build", "concept_build_study", "concept_build_theory", "concept_build_precision", "concept_build_procedure",
      "concept_build_output", "concept_grounding", "concept_team_data", "concept_team_retry",
    ],
    fanOut: {
      de: "Je Familie, Kern-Einheiten zuerst: bis 5 Einheiten und 8 Seiten je Aufruf, eine Einheit über mehr als 8 Seiten allein; dazu bis zu 2 Lücken-Aufrufe je Upload und höchstens eine Reparatur je Einheit",
      en: "Per family, Kern units first: up to 5 units and 8 pages per call, a unit spanning more than 8 pages alone; plus up to 2 gap calls per upload and at most one repair per unit",
    },
    title: { de: "Faktenbauer", en: "Fact builders" },
    tagline: {
      de: "Fakten mit wörtlicher Belegstelle, Einheit für Einheit",
      en: "Facts with a verbatim anchor, unit by unit",
    },
    detail: {
      de: "Je Familie ein eigener Bauer mit eigenem Zusatz zum gemeinsamen Kern: Studien (Fragestellung, Design, Stichprobe, Befund, Kritik), Theorien (Behauptung, Vorhersagen, Rivalen, Belege, Grenzen), Präzision (Strukturen, Störungsbilder und jede Einheit, die der Leser als detailgenau markiert hat) und Verfahren (Anwendungsfall, Voraussetzungen, Schritte, Formel, Varianten wie n oder n−1). Ein Aufruf bekommt den Seitentext seiner Einheiten samt Nachbarseite und Folientiteln, Abbildungs- und textlose Seiten als ausgeschnittene PDF.\n\nEr schreibt Fakten mit Typ, Facette, Wert und einer wörtlichen Belegstelle, dazu Aufzählungen, Abgrenzungen und Verfahrensschritte; eine Facette, die die Folien nicht hergeben, meldet er leer, statt sie zu ergänzen. Nach der Deckungsprüfung schreiben die Lücken-Aufrufe Fakten für Inhaltsseiten, die noch keinen haben; bleibt ein Aufruf frei, fragt einer die Zeilen ab, die auf Seiten mit Fakten noch ungeschrieben sind. Ein Kernfakt, den Code verwirft, bekommt einen Reparatur-Aufruf. Hat eine Kern-Einheit beim Stufenabgleich unter ihren behaltenen Fakten keinen abfragbaren Kern (ein aus einem Bild oder einer Abbildung gelesener Fakt taugt nur als Definition, Annahme oder Formel zum Kern, eine ausgeschriebene Abkürzung nie), gibt sie ihren Platz ohne weiteren Aufruf an den nächsten Kern-Kandidaten des Lesers ab, dessen Kern sich abfragen lässt — hat ihr Leser-Teil keinen mehr, an die beste solche Einheit dieses Teils; nur wenn keiner bereitsteht, bekommt sie selbst einen Reparatur-Aufruf — beides mit einer Warnung.",
      en: "One builder per family, each adding its own block to the shared core: studies (question, design, sample, result, critique), theories (claim, predictions, rivals, evidence, limits), precision (structures, clinical pictures and every unit the reader marked as detail-exact) and procedures (when to use, assumptions, steps, formula, variants such as n or n−1). A call gets its units' page text with the neighbouring page and the slide titles, figure and textless pages as a cut PDF.\n\nIt writes facts with type, facet, value and a verbatim anchor, plus sets, contrasts and procedure steps; a facet the slides do not give, it reports empty instead of filling it in. After the coverage check, the gap calls write facts for content pages that still have none; when a call is left, one asks for the lines still unwritten on pages that have facts. A core fact code rejects gets one repair call. A Kern unit whose kept facts hold no askable core at the tier settle (a fact read from a picture or a figure is core only as a definition, assumption or formula, a spelled-out acronym never) hands its place, with no extra call, to the reader's next Kern candidate whose core can be asked — when its Reader part has none left, to that part's best such unit; only when none is ready does it get a repair call itself — either way with a warning.",
    },
    inputs: [
      { de: "Die Einheiten des Aufrufs mit Art, Stufe und Seiten", en: "The call's units with kind, tier and pages" },
      { de: "Seitentext ±1 Seite, Abbildungsseiten als PDF", en: "Page text ±1 page, figure pages as PDF" },
    ],
    outputs: [
      { de: "Fakten mit Belegstelle", en: "Facts with an anchor" },
      { de: "Aufzählungen, Abgrenzungen, Verfahren", en: "Sets, contrasts, procedures" },
      { de: "Leer gemeldete Facetten je Einheit", en: "Facets reported empty per unit" },
    ],
    built: true,
  },
  {
    id: "team_build_construct",
    phase: "upload",
    kind: "llm",
    role: "builder",
    stepKey: "blueprint",
    meterLabel: "concept_team_builder",
    promptIds: ["concept_build", "concept_build_construct", "concept_build_output", "concept_grounding", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Wie die übrigen Bauer: je Aufruf bis 5 Einheiten und 8 Seiten, Kern-Einheiten zuerst",
      en: "As the other builders: up to 5 units and 8 pages per call, Kern units first",
    },
    title: { de: "Faktenbauer Konstrukte", en: "Construct builder" },
    tagline: {
      de: "Konstrukte, Methoden und Begriffe — die häufigste Familie",
      en: "Constructs, methods and terms — the most frequent family",
    },
    detail: {
      de: "Derselbe Kern wie bei den übrigen Bauern, mit dem Zusatz für Einheiten der Art Konstrukt, Methode und Begriff: Definition, Merkmale, wodurch es gemessen oder gezeigt wird, Beispiel und Gegenbeispiel, Abgrenzung. Wie jede Rolle läuft sie standardmäßig auf Gemini 3.8 Flash (high) (TEAM_ALL_FLASH; je Rolle wählbar: Flash oder Argon); im ersten echten Lauf schrieb Flash hier je behaltenem Fakt ein Vielfaches an Text. Nach dem fünften Lauf hast du am 2. Oktober 2026 entschieden, bei Flash zu bleiben: Die Ausnahmeliste je Rolle (TEAM_PRO_ROLES) ist leer. Eine solche Einheit, die der Leser als detailgenau markiert hat, geht an den Präzisions-Bauer.",
      en: "The same core as the other builders, with the block for units of kind construct, method and term: definition, features, what measures or shows it, example and non-example, distinction. Like every role it runs on Gemini 3.8 Flash (high) by default (TEAM_ALL_FLASH; per role: Flash or Argon); in the first real run flash wrote many times more text per kept fact here. After the fifth run you chose on 2 October 2026 to stay on flash: the per-role exception list (TEAM_PRO_ROLES) is empty. Such a unit the reader marked as detail-exact goes to the precision builder.",
    },
    inputs: [
      { de: "Konstrukt-, Methoden- und Begriffs-Einheiten", en: "Construct, method and term units" },
      { de: "Seitentext ±1 Seite", en: "Page text ±1 page" },
    ],
    outputs: [{ de: "Fakten mit Belegstelle", en: "Facts with an anchor" }],
    built: true,
  },
];
