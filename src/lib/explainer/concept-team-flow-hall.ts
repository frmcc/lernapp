/**
 * The Konzept-Lernen team engine's flow-map nodes of the Hörsaal memo (2026-10-19,
 * docs/concepts-hall.md › "Step 2: Zum Merken") — opening a deck in the hall, then one call per slide; structure only, no
 * prompt text.
 *
 * A stage sibling like `./concept-team-flow-sheet.ts`: `./concept-team-flow.ts` holds the types, the prompt ids and the
 * phases and joins this list last into `CONCEPT_TEAM_FLOW_NODES`. Same rule as the map: no prompt literals — the
 * client-half pin of `tests/test-concept-flow.ts` reads every `concept-team-flow*.ts` of this folder. The role is built: the
 * team registry runs it (`src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`), the route
 * `POST /api/concepts/hall/decks/<id>/memos` starts the run.
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** The hall: a deck opened → one memo call per slide. */
export const CONCEPT_TEAM_HALL_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_hall_open",
    phase: "hall",
    kind: "student",
    title: { de: "Folien im Hörsaal öffnen", en: "Opening slides in the lecture hall" },
    tagline: {
      de: "Zurzeit abgeschaltet: die Folien einer Vorlesung oder eines Seminars aus dem Uni-Portal",
      en: "Switched off for now: a lecture's or seminar's slides from the Uni-Portal",
    },
    detail: {
      de: "Abgeschaltet seit dem 30. Dezember 2026: In den Materialien steht kein Hörsaal-Knopf, und Code reiht keinen Auftrag ein. So läuft es, wenn er an ist: In den Materialien des Uni-Portals öffnest du die Folien einer Vorlesung oder eines Seminars; Übungen und alles andere öffnen sich als Datei, nie im Hörsaal. Beim ersten Öffnen reiht Code einen Auftrag ein: je Folie ein Aufruf, Folie 1 zuerst, ohne Abhängigkeiten. Beim Blättern läuft kein Aufruf — die Merktexte kommen nach und nach, und die Seite fragt alle paar Sekunden nach.\n\nEin langes Deck öffnest du am besten am Abend vorher: Jeder Aufruf zählt gegen die Abo-Aufrufe je Stunde. „Nochmal versuchen“ holt fehlende Folien nach, „Neu schreiben“ beginnt alle von vorn.",
      en: "Switched off since 30 December 2026: the materials show no lecture-hall button, and code queues no order. This is how it runs when it is on: in the Uni-Portal's materials you open a lecture's or seminar's slides; exercises and everything else open as a file, never in the lecture hall. On the first opening code queues one order: one call per slide, slide 1 first, without dependencies. Flipping runs no call — the memos arrive one by one, and the page asks again every few seconds.\n\nA long deck is best opened the evening before: every call counts against the subscription's calls per hour. “Nochmal versuchen” fetches missing slides, “Neu schreiben” starts them all over.",
    },
    inputs: [{ de: "Ein Folien-PDF", en: "A slide PDF" }],
    outputs: [{ de: "Ein Auftrag: ein Aufruf je Folie", en: "One order: one call per slide" }],
    built: true,
  },
  {
    id: "team_hall_memo",
    phase: "hall",
    kind: "llm",
    carriesSource: true,
    role: "hall_memo",
    stepKey: "topic_scan",
    meterLabel: "concept_team_hall_memo",
    promptIds: ["concept_hall_memo", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: { de: "Ein Aufruf je Folie, bis zu 120 je Deck", en: "One call per slide, up to 120 per deck" },
    title: { de: "Zum Merken", en: "To remember" },
    tagline: {
      de: "Zurzeit abgeschaltet: gibt dir das Wichtigste der Folie so, dass es hängen bleibt — und die Aussage im Klartext",
      en: "Switched off for now: gives you the most important thing on the slide so that it sticks — and a plain statement",
    },
    detail: {
      de: "Abgeschaltet seit dem 30. Dezember 2026 (kein Aufruf mehr). Bekommt genau eine Folie als PDF, mit Abbildungen und Tabellen, dazu den Namen des Foliensatzes, das Modul und welche Folie von wie vielen. Es schreibt das Wichtigste zum Merken in höchstens achtzig Wörtern — mit einem Bild, einer Analogie oder einem Merkhaken —, die Fachbegriffe der Folie fett, und darunter eine nüchterne Zeile mit der eigentlichen Aussage. Eine Titel-, Gliederungs- oder Literaturfolie bekommt nur einen Strich.\n\nCode übernimmt den Text so, wie er kommt, und kürzt nur, was ausufert. Er schreibt ihn nur auf die Folie, solange der Lauf der aktuelle des Decks ist. Scheitert ein Aufruf endgültig, bleibt nur diese Folie leer.",
      en: "Switched off since 30 December 2026 (no call any more). Gets exactly one slide as a PDF, with figures and tables, plus the slide set's name, the module and which slide of how many. It writes the most important thing to remember in at most eighty words — with a picture, an analogy or a memory hook —, the slide's terms in bold, and beneath it a sober line with the actual point. A title, outline or literature slide gets only a dash.\n\nCode keeps the text as it comes and cuts only what runs away. It writes it onto the slide only while the run is the deck's current one. If a call fails for good, only that slide stays empty.",
    },
    inputs: [{ de: "Eine Folie als PDF, Foliensatz, Modul, Foliennummer", en: "One slide as a PDF, slide set, module, slide number" }],
    outputs: [{ de: "Je Folie: der Merktext und der Klartext", en: "Per slide: the memo and the plain statement" }],
    built: true,
  },
];
