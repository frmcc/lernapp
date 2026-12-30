/**
 * The Konzept-Lernen team engine's flow-map nodes of the graders (P9) — the micro and deep graders,
 * the second grading, how a result lands, the appeal and `resolve`; structure only, no prompt text.
 *
 * A stage sibling like `./concept-team-flow-items.ts` (book D32): `./concept-team-flow.ts` holds the
 * types, the prompt ids and the phases and joins this list into `CONCEPT_TEAM_FLOW_NODES`; the night
 * run's nodes of the same phase are `./concept-team-flow-night.ts`. Same rule as the map: no prompt
 * literals — the client-half pin of `tests/test-concept-flow.ts` reads every `concept-team-flow*.ts`
 * of this folder.
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** Grade: the graders of the Runde's open answers, their second grading, the landing, the appeal and `resolve`. */
export const CONCEPT_TEAM_GRADE_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_micro",
    phase: "grade",
    kind: "llm",
    role: "grader_micro",
    stepKey: "topic_scan",
    meterLabel: "concept_team_micro",
    promptIds: ["concept_micro_grade", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Eine Aufgabe je Antwort; sie wartet 30 Sekunden auf deine nächsten Antworten, dann fasst Code bis zu 8 offene zu einem Aufruf zusammen und teilt die Rückgabe je Antwort wieder auf — sofort, wenn die Runde endet, nichts anderes mehr offen ist oder 8 warten",
      en: "One task per answer; it waits 30 seconds for your next answers, then code joins up to 8 open ones into one call and splits the reply back per answer — at once when the round ends, nothing else is left to answer or 8 are waiting",
    },
    title: { de: "Kurzbewerter", en: "Micro grader" },
    tagline: {
      de: "Bewertet jede getippte Kurzantwort, wohlwollend — gut genug zählt als richtig",
      en: "Grades every typed short answer, leniently — good enough counts as right",
    },
    detail: {
      de: "Bewertet jede getippte Antwort einer Runde außer Tiefenfragen: Begriffe und Aufzählungen, Vorwärtsfragen und Steckbriefe, „Stimmt das?“ mit Begründung, Rechnungen gegen die Musterlösung, das Nachfassen nach einer Tiefenfrage und „Warum ist … falsch?“. Eine angetippte Option und ein bloßes „Stimmt“ vergleicht Code selbst; ein leeres Feld oder „Weiß ich nicht“ kostet keinen Aufruf. Das Modell sieht die Frage, ihre Elemente mit Belegstelle und Seite, die Merkmale der Nachbarbegriffe und deine Antwort als Daten — nie deine Selbsteinschätzung. Je Element sagt es „vorhanden“, „teilweise“, „fehlt“ oder „falsch“ mit den Worten deiner Antwort, dann sein Urteil über die ganze Antwort.\n\nDieses Urteil gilt, und es ist wohlwollend: Steht der Kern da, ist die Antwort richtig, auch wenn Wortwahl, Schreibweise oder ein Nebendetail nicht stimmen; falsch ist sie, wenn der Kern fehlt oder ein anderer Fachbegriff an seiner Stelle steht. Hält Code deinen Begriff für einen anderen des Moduls, steht der für das Modell bei den Verwechslungen — entscheiden tut das Modell. Die geprüften Zitate zählen nur, wo kein Urteil gefragt ist: welche Glieder einer Liste sitzen, eine Verwechslung; fehlt ein Urteil, entscheiden sie. Das Ergebnis landet je Antwort, und „Prüfen“ zeigt dir dazu nur, was in der PDF steht — eine verfehlte Kurzfrage kann noch in derselben Runde wiederkommen.",
      en: "Grades every typed answer of a round except deep questions: terms and lists, forward cues and study briefs, “Stimmt das?” with a reason, calculations against the model solution, the follow-up after a deep question and “Warum ist … falsch?”. A tapped option and a bare “Stimmt” code compares itself; an empty field or “Weiß ich nicht” costs no call. The model sees the question, its elements with anchor and page, the neighbouring terms' features and your answer as data — never your confidence. Per element it says present, partial, absent or wrong in the words of your answer, then its verdict on the whole answer.\n\nThat verdict counts, and it is lenient: when the core is there the answer is right, even if wording, spelling or a minor detail is off; it is wrong when the core is missing or another technical term stands in its place. When code takes your term for another one of the module, that term stands among the confusions for the model — the model decides. The checked quotes count only where no verdict is asked: which members of a list stick, a confusion; when a verdict is missing, they decide. The result lands per answer, and “Prüfen” shows you only what the PDF says beside it — a missed quick question can still come back in the same round.",
    },
    inputs: [
      { de: "Frage, Elemente mit Belegstelle, Nachbarbegriffe", en: "The question, its elements with anchors, the neighbouring terms" },
      { de: "Deine Antwort (als Daten, ohne Selbsteinschätzung)", en: "Your answer (as data, without your confidence)" },
    ],
    outputs: [
      { de: "Je Element eine Markierung mit Zitat", en: "Per element a mark with a quote" },
      { de: "Richtig, teilweise oder falsch — das Urteil des Modells", en: "Correct, partial or wrong — the model's verdict" },
    ],
    built: true,
  },
  {
    id: "team_deep_grade",
    phase: "grade",
    kind: "llm",
    role: "grader_deep",
    stepKey: "copruefer",
    meterLabel: "concept_team_grader",
    promptIds: ["concept_deep_grade", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Eine Aufgabe je Tiefenantwort; eine Studienkette als eine Aufgabe nach ihrem letzten Schritt, alle Schritte in einem Aufruf",
      en: "One task per deep answer; a study chain as one task after its last step, every step in one call",
    },
    title: { de: "Tiefenbewerter", en: "Deep grader" },
    tagline: {
      de: "Bewertet Abgrenzen, Anwenden und Vignetten — gegen Folie und Karte, mit Zitat für jede Gutschrift",
      en: "Grades differentiation, application and vignettes — against slide and card, with a quote for every credit",
    },
    detail: {
      de: "Bekommt die Frage mit ihren Elementen, die Karte des Konzepts im Stand deiner Antwort, die Karten der Nachbarbegriffe, die belegten Folienseiten (höchstens vier, um die Belegstellen gekürzt) und deine Antwort samt Skizzen. Es markiert jedes Element mit einem wörtlichen Zitat, beurteilt die Denkoperation (zuordnen, begründen, ausschließen) und gibt sein Urteil: bestanden oder nicht. Eine Tatsache zählt nur, wenn Folie oder Fakten sie tragen: „nicht auf den Folien“ ist nicht falsch, wird aber nicht angerechnet; ein Gedankengang wird an den Elementen gemessen, nicht an der Folie.\n\nDas Urteil gilt, wohlwollend: Bestanden hat, wer Konzept und Denkoperation im Kern zeigt; kleine Lücken und Ungenauigkeiten schaden nicht. Code prüft jedes Zitat gegen deine Antwort, hält die gespeicherte Beherrschung passend zum Urteil und liest daraus den Fehlerweg; fehlt das Urteil, entscheidet Code wie früher aus Abruf, Zuordnung und Ausschluss. „Prüfen“ zeigt dir das Urteil und die Folienstellen der Elemente, kein Feedback des Modells. Fehlt einem nicht bestandenen Versuch ein Kernelement, kommt ein Nachfassen, sobald du das Ergebnis gesehen hast. Meldet das Modell einen Fehler in der Frage, zählt die Antwort nicht und die Frage wird ersetzt.",
      en: "Gets the question with its elements, the concept's card as of your answer, the neighbouring terms' cards, the cited slide pages (at most four, trimmed around the anchors) and your answer with its sketches. It marks every element with a verbatim quote, judges the operation (assign, justify, rule out) and gives its verdict: pass or fail. A fact counts only when the slide or the facts carry it: “nicht auf den Folien” is not wrong, but it is not credited; a line of reasoning is judged against the elements, not the slide.\n\nThe verdict counts, leniently: a pass is an answer that shows the concept and the operation in essence; small gaps and imprecision do no harm. Code checks every quote against your answer, keeps the stored mastery in line with the verdict and reads the error route from it; when the verdict is missing, code decides as before from recall, assignment and rule-out. “Prüfen” shows you the verdict and the slide passages of the elements, no feedback of the model. When a failed attempt misses a core element, a follow-up comes once you have seen the result. When the model reports a flaw in the question, the answer does not count and the question is replaced.",
    },
    inputs: [
      { de: "Frage, Elemente, Karte im Stand deiner Antwort, Nachbarkarten", en: "Question, elements, the card as of your answer, partner cards" },
      { de: "Belegte Folienseiten", en: "The cited slide pages" },
      { de: "Deine Antwort mit Skizzen (ohne Selbsteinschätzung)", en: "Your answer with sketches (without your confidence)" },
    ],
    outputs: [
      { de: "Bestanden oder nicht — das Urteil des Modells —, Beherrschung dazu", en: "Pass or fail — the model's verdict —, mastery to match" },
      { de: "Fehlerweg, Nachfassen; gegebenenfalls eine Zweitbewertung", en: "Error route, a follow-up; a second grading when drawn" },
    ],
    built: true,
  },
  {
    id: "team_audit",
    phase: "grade",
    kind: "llm",
    role: "grader_audit",
    stepKey: "copruefer",
    meterLabel: "concept_team_audit",
    promptIds: ["concept_deep_grade", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Eine Aufgabe je gezogener Tiefenantwort: jede zehnte, mehr im Grenzbereich, jede zweite aus einer Skizze bestandene; immer beim schnellen Doppelpass, beim Schritt in Tiefe 4, bei einem „sicher“ verfehlten Versuch und in der Probeklausur",
      en: "One task per deep answer drawn: one in ten, more in the borderline band, every second pass read from a sketch; always for the fast double pass, the step into depth 4, a fail tapped “sicher” and in a mock exam",
    },
    title: { de: "Zweitbewertung", en: "Second grading" },
    tagline: {
      de: "Derselbe Maßstab, die Elemente neu gemischt — weicht sie ab, zählt die Antwort nicht",
      en: "The same rubric, the elements reshuffled — if it disagrees, the answer does not count",
    },
    detail: {
      de: "Code zieht nach festen Quoten, welche Tiefenbewertung ein zweites Mal läuft — reproduzierbar aus der Antwort selbst, nie nach Laune. Es ist ein frischer Aufruf mit demselben Prompt, die Elemente in anderer Reihenfolge, damit die zweite Bewertung die erste nicht nachahmt. Das Gedächtnis zählt die erste Bewertung sofort; nur der Aufstieg der Tiefe wartet auf die zweite.\n\nStimmt sie überein, gilt die Bewertung, und ein schneller Doppelpass zählt für die Tiefe doppelt. Weicht sie ab, zählt die Antwort weder für das Gedächtnis noch für die Tiefe — ein Münzwurf zwischen zwei gleichen Modellen kostet dich nichts — und die Karte sagt „Zweitbewertung weicht ab — zählt nicht“; dein Einspruch bleibt dir. Bei einem „sicher“ verfehlten Versuch entscheidet sie auch, ob es ein sicherer Fehler war. Scheitert sie oder kommt sie nach 24 Stunden nicht, zählt die erste Bewertung als einfacher Pass.",
      en: "Code draws by fixed rates which deep grading runs a second time — reproducibly from the answer itself, never at random whim. It is a fresh call with the same prompt, the elements in another order, so the second grading does not copy the first. Memory counts the first grading at once; only the climb in depth waits for the second.\n\nWhen it agrees, the grade stands, and a fast double pass counts twice for the depth. When it disagrees, the answer counts neither for memory nor for depth — a coin flip between two equal models costs you nothing — and the card says “Zweitbewertung weicht ab — zählt nicht”; your appeal stays open. For a fail tapped “sicher” it also settles whether it was a confident error. When it fails or has not come after 24 hours, the first grading counts as a plain single pass.",
    },
    inputs: [
      { de: "Dieselbe Antwort und Karte, die Elemente neu gemischt", en: "The same answer and card, the elements reshuffled" },
    ],
    outputs: [{ de: "Bestätigt, abweichend (zählt nicht) oder ausgefallen (einfacher Pass)", en: "Confirmed, disputed (does not count) or absent (a plain pass)" }],
    built: true,
  },
  {
    id: "team_grade_land",
    phase: "grade",
    kind: "system",
    title: { de: "Ergebnis je Antwort", en: "A result per answer" },
    tagline: {
      de: "Jede Antwort landet einzeln — oder bleibt „Nicht bewertet“, nie verloren",
      en: "Every answer lands on its own — or stays “Nicht bewertet”, never lost",
    },
    detail: {
      de: "Kein KI-Schritt. Die Bewertungen deiner Antworten laufen vor der übrigen Arbeit der Warteschlange, die dringendsten zuerst: nahe Klausur, schwache Einheit, Kern-Konzept, „sicher“ getippt. Jede Antwort landet für sich, sobald ihr Ergebnis da ist: einmal gespeichert, genau einmal ans Gedächtnis gemeldet, dazu der Tageseintrag in der Statistik. Ein sicherer Fehler bei einer Kurzfrage wird nachts gegengeprüft, bevor er dir Vorrang kostet; ein verfehlter Tiefenversuch geht in den Nachlern-Auftrag des nächsten Tages.\n\nScheitert eine Bewertung — kein Format auch nach der Erinnerung, eine Kette weiter unvollständig, ein Anbieterfehler, ein Stopp —, bleibt die Antwort gespeichert und „Nicht bewertet“: Sie zählt nicht, die Kosten des Aufrufs gehen zurück, und „erneut bewerten“ stellt sie mit einem Tipp neu ein. Nie wird eine Antwort still bewertet.",
      en: "Not an AI step. The gradings of your answers run ahead of the queue's other work, the most urgent first: an exam close by, a weak unit, a Kern concept, “sicher” tapped. Every answer lands on its own as soon as its result is there: stored once, reported to memory exactly once, plus the day's entry in the statistics. A confident error on a quick question is re-checked at night before it costs you priority; a failed deep attempt goes into the next study day's relearn call.\n\nWhen a grading fails — no format even after the reminder, a chain still incomplete, a provider error, a stop — the answer stays stored and “Nicht bewertet”: it does not count, the call's cost is refunded, and “erneut bewerten” queues it again with one tap. An answer is never graded silently.",
    },
    inputs: [{ de: "Das Urteil je Antwort: des Modells, bei einem Antippen das von Code", en: "The verdict per answer: the model's, for a tap code's" }],
    outputs: [
      { de: "Ergebnis in der Runde und im Gedächtnis", en: "The result in the round and in memory" },
      { de: "„Nicht bewertet“ mit „erneut bewerten“, Kosten zurück", en: "“Nicht bewertet” with “erneut bewerten”, cost refunded" },
    ],
    built: true,
  },
  {
    id: "team_appeal",
    phase: "grade",
    kind: "llm",
    role: "appeal",
    stepKey: "copruefer",
    meterLabel: "concept_appeal",
    promptIds: ["concept_appeal", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: {
      de: "Ein Aufruf je Einspruch: höchstens einer je Antwort, binnen 14 Tagen, Begründung bis 1.000 Zeichen",
      en: "One call per appeal: at most one per answer, within 14 days, an argument of up to 1,000 characters",
    },
    title: { de: "Einspruch", en: "Appeal" },
    tagline: {
      de: "Dein Argument wird geprüft, nicht geglaubt",
      en: "Your argument is checked, not believed",
    },
    detail: {
      de: "Gegen die Bewertung eines Modells (Kurzantworten, Rechnungen, Tiefenfragen, Ketten); eine angetippte Option bestreitest du mit „Folie sagt etwas anderes“, einen Begriff auch mit „Ich meinte das“. Das Modell bekommt Frage, Antwort, die gespeicherte Bewertung, die Karte im Stand deiner Antwort, die belegten Folienseiten ganz mit ihren Nachbarseiten und dein Argument als Daten. Es markiert jedes Element neu mit Zitaten und darf die Folienstelle nennen, die deine Aussage trägt.\n\nSein Urteil gilt: „anheben“ macht die Antwort richtig (bestanden), „senken“ falsch, sonst bleibt sie. Eine geänderte Bewertung wird im Gedächtnis nachgetragen; du siehst das Urteil mit der Stelle der Folie, nie eine Notiz des Modells. Hält das Modell die Karte selbst für falsch, prüft der Prüfer den Fakt und die Korrektur an der Folie — nur eine Korrektur, die Code wörtlich auf der Seite findet und der Prüfer dort bestätigt, ändert die Karte.",
      en: "Against a model's grading (short answers, calculations, deep questions, chains); a tapped option you dispute with “Folie sagt etwas anderes”, a term also with “Ich meinte das”. The model gets the question, the answer, the stored grading, the card as of your answer, the cited slide pages in full with their neighbours and your argument as data. It marks every element anew with quotes and may name the slide passage that carries your claim.\n\nIts verdict counts: “raise” makes the answer right (a pass), “lower” wrong, otherwise it stays. A changed grade is carried into memory; you see the verdict with the slide passage, never a note of the model. When the model finds the card itself wrong, the verifier checks the fact and the correction against the slide — only a correction code finds verbatim on the page and the verifier confirms there changes the card.",
    },
    inputs: [
      { de: "Frage, Antwort, gespeicherte Bewertung, Karte", en: "Question, answer, the stored grading, the card" },
      { de: "Folienseiten ganz und dein Argument (als Daten)", en: "The slide pages in full and your argument (as data)" },
    ],
    outputs: [
      { de: "Steigt, bleibt oder sinkt — mit der Stelle der Folie", en: "Rises, stays or drops — with the slide passage" },
      { de: "Bei falscher Karte: Nachprüfung und Korrektur", en: "For a wrong card: a re-check and a correction" },
    ],
    built: true,
  },
  {
    id: "team_resolve",
    phase: "grade",
    kind: "system",
    role: "resolve",
    title: { de: "Nachprüfungen auflösen", en: "Settling re-checks" },
    tagline: {
      de: "Code zieht die Folgen aus Meldungen, Schlüssel-Nachprüfungen und Karten-Einsprüchen",
      en: "Code draws the consequences of reports, key re-checks and card appeals",
    },
    detail: {
      de: "Kein KI-Schritt. Nach „Frage melden“ liest Code die blinde Prüfung der Frage und die Nachprüfung ihrer Fakten durch den Prüfer: Eine fehlerhafte Frage wird zurückgezogen und deine Antworten auf sie zählen nicht, eine gesunde bleibt. Ein falscher Fakt wird gestrichen oder durch die geprüfte Korrektur ersetzt — als neuer Kartenstand —, und jede Antwort, die gegen ihn bewertet wurde, wird nachgetragen.\n\nSichere Fehler bei Kurzfragen prüft die Nacht in einem Stapel gegen: Bestätigen Frage und Fakten den Schlüssel, bekommt die Einheit morgen Vorrang; fällt eine Prüfung durch, zählt deine Antwort nicht und die Frage ruht; bleibt eine Prüfung zwei Nächte ohne Antwort, entfällt nur der Vorrang. Nach einem Karten-Einspruch schreibt Code, was aus der Karte wurde, in die Notiz des Einspruchs.",
      en: "Not an AI step. After “Frage melden” code reads the blind check of the question and the verifier's re-check of its facts: a flawed question is retired and your answers to it do not count, a sound one stays. A wrong fact is removed or replaced by its checked correction — as a new card revision — and every answer graded against it is revised.\n\nConfident errors on quick questions are re-checked at night in one batch: when the question and its facts confirm the key, the unit gets priority tomorrow; when a check fails, your answer does not count and the question rests; when a check stays unanswered for two nights, only the priority lapses. After a card appeal code writes what became of the card into the appeal's note.",
    },
    inputs: [{ de: "Ergebnisse der Nachprüfungen", en: "The re-checks' results" }],
    outputs: [
      { de: "Frage behalten oder zurückgezogen, Fakt bestätigt oder berichtigt", en: "Question kept or retired, fact confirmed or corrected" },
      { de: "Nachgetragene Antworten", en: "Revised answers" },
    ],
    built: true,
  },
];
