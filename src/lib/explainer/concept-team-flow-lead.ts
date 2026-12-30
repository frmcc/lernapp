/**
 * The Konzept-Lernen team engine's flow-map nodes of the tutors (2026-12-30, docs/concepts-tutors.md) and their head, the
 * team lead (2026-11-28, docs/concepts-lead.md) — the module tutors who read his answers, the night's brief (code), the one
 * call that reads both, and the author of the follow-up questions it picks; structure only, no prompt text.
 *
 * A stage sibling like `./concept-team-flow-hall.ts`: `./concept-team-flow.ts` holds the types, the prompt ids and the
 * phases and joins this list after the night's authors into `CONCEPT_TEAM_FLOW_NODES`. Same rule as the map: no prompt
 * literals — the client-half pin of `tests/test-concept-flow.ts` reads every `concept-team-flow*.ts` of this folder. The
 * role is built: the team registry runs it (`src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`), `plan_night` plans it
 * (`src/lib/team/team-lead-reducer.ts › planLead`, `src/lib/team/team-tutor-reducers.ts › planTutors`).
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** The night's reading of him: one call per module he answered in → the brief code counts → at most one call of the head
 *  tutor → its notes and the one call that writes the follow-up questions. */
export const CONCEPT_TEAM_LEAD_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_tutor",
    phase: "schedule",
    kind: "llm",
    role: "tutor",
    stepKey: "topic_scan",
    meterLabel: "concept_team_tutor",
    promptIds: ["concept_tutor", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: { de: "Ein Aufruf je Modul mit neuen Antworten, höchstens vier je Nacht", en: "One call per module with new answers, at most four a night" },
    title: { de: "Fachtutor", en: "Module tutor" },
    tagline: {
      de: "Liest, was du in einem Modul wirklich geschrieben hast, und hält fest, wie du dort denkst — mit deinen Worten als Beleg",
      en: "Reads what you really wrote in a module and records how you think there — with your words as proof",
    },
    detail: {
      de: "Liest bis zu 40 deiner Antworten aus den letzten 60 Tagen, die neuen zuerst, jeweils neben der Frage und dem, was gefragt war. Schreibt das Bild des Moduls: wie du antwortest, Muster, die sich in mehreren Antworten zeigen, was inzwischen sitzt, und Antworten, bei denen sich eine Rückfrage lohnt. Code sucht jedes Zitat in der Antwort, zu der es gehören soll; eine Aussage ohne Beleg fällt weg. Ein Muster gilt erst ab zwei verschiedenen Fragen und reicht dann bis zu den Autoren deiner nächsten Tiefenfragen und Nacharbeit. Das Bild entsteht jede Nacht neu aus deinen Antworten, nie aus dem Bild davor, und die Bewerter sehen es nie.",
      en: "Reads up to 40 of your answers from the last 60 days, the new ones first, each beside its question and what was asked for. Writes the module's picture: how you answer, patterns that show in several answers, what holds by now, and answers worth asking back about. Every quote is searched for by code in the place it is said to be from; a statement without proof is dropped. A pattern counts only from two different questions on, and then reaches the authors of your next depth questions and remediation. The picture is made afresh from your answers, never from the picture before, and the graders never see it.",
    },
    inputs: [{ de: "Deine Antworten in diesem Modul, mit Frage und Ergebnis", en: "Your answers in this module, with question and result" }],
    outputs: [{ de: "Das Bild des Moduls: Muster mit Belegen, was sitzt, Stellen zum Nachhaken", en: "The module's picture: patterns with proof, what holds, places to ask back" }],
    built: true,
  },
  {
    id: "team_lead_brief",
    phase: "schedule",
    kind: "system",
    // the last code step of the night's planning task (`src/lib/team/team-night.ts › runPlanNight`)
    role: "plan_night",
    title: { de: "Lagebild für den Haupttutor", en: "The brief for the head tutor" },
    tagline: {
      de: "Code zählt jede Nacht frisch, wie es um dein Semester steht — und entscheidet, ob es überhaupt etwas zu sagen gibt",
      en: "Every night code counts afresh how your semester stands — and decides whether there is anything to say at all",
    },
    detail: {
      de: "Kein KI-Schritt. Am Ende der Nachtplanung zählt Code ein festes Lagebild aus der Datenbank: deine Antworten (nie ihre Dauer), die Vorlesungen, je Modul den Klausurtermin, deine Schalter, Kern und Fakten nach Stand (wartend, in Arbeit, bekannt, geparkt), Kern ohne Frage, was der Planer geparkt hat, wie die letzten Nächte und Uploads endeten und was in der Warteschlange liegt. Ein Aufruf folgt nur, wenn sich etwas von außen geändert hat — eine Antwort, ein Upload, ein Klausurtermin, ein Schalter, ein Fehler — oder eine Woche vergangen ist. Ändert sich nichts, bleibt es still: kein Aufruf, keine Notiz.",
      en: "Not an AI step. At the end of the night's planning, code counts a fixed brief from the database: your answers (never their duration), the lectures, each module's exam date, your switches, Kern and facts by state (waiting, in progress, known, parked), Kern without a question, what the planner parked, how the last nights and uploads ended and what waits in the queue. A call follows only when something changed from outside — an answer, an upload, an exam date, a switch, a failure — or a week has passed. If nothing changes it stays quiet: no call, no note.",
    },
    inputs: [{ de: "Zahlen aus der Datenbank, das Lagebild des letzten Aufrufs", en: "Counts from the database, the brief of the last call" }],
    outputs: [{ de: "Das Lagebild dieser Nacht; höchstens ein Auftrag an den Haupttutor", en: "Tonight's brief; at most one task for the head tutor" }],
    built: true,
  },
  {
    id: "team_lead",
    phase: "schedule",
    kind: "llm",
    role: "lead",
    stepKey: "topic_scan",
    meterLabel: "concept_team_lead",
    promptIds: ["concept_lead", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: { de: "Höchstens ein Aufruf je Nacht", en: "At most one call a night" },
    title: { de: "Haupttutor", en: "Head tutor" },
    tagline: {
      de: "Sieht als Einziger das ganze Bild, entscheidet, worauf das Team bei dir zurückkommt, und schreibt dir, wenn du etwas wissen solltest",
      en: "The only one that sees the whole picture, decides what the team comes back to with you, and writes to you when you should know something",
    },
    detail: {
      de: "Bekommt das Lagebild dieser Nacht mit dem Unterschied zum letzten Mal, die Bilder der Fachtutoren, was aus den letzten Rückfragen wurde, und seine eigenen letzten Notizen mit deinen Antworten darauf — als frühere Worte, nicht als Fakten. Er urteilt frei, was auffällt, wählt höchstens zwei deiner Antworten für eine Rückfrage und schreibt höchstens zwei kurze Notizen an dich und drei ans Team: Ein Thema hat einen festen Namen, eine spätere Nacht schreibt es neu oder schließt es, statt es zu wiederholen. Eine Notiz, die dir einen Satz in den Mund legt, den du nie geschrieben hast, streicht Code. Er ändert keinen Termin, keine Note und keine Einstellung; was er ändern würde, steht als Notiz ans Team im Logbuch. Deine Notizen stehen über dem Tag auf „Heute“, mit „Warum?“, „Gelesen“ und „Antworten“.",
      en: "Gets tonight's brief with what changed since last time, the module tutors' pictures, how the latest follow-ups turned out, and its own latest notes with your replies — as earlier words, not as facts. It judges freely what stands out, picks at most two of your answers for a follow-up question and writes at most two short notes to you and three to the team: a topic has a fixed name, a later night rewrites or closes it instead of repeating it. Code strikes a note that puts a sentence in your mouth you never wrote. It changes no date, no grade and no setting; what it would change is a note to the team in the logbook. Your notes stand above the day on “Heute”, with “Warum?”, “Gelesen” and “Antworten”.",
    },
    inputs: [{ de: "Das Lagebild, die Bilder der Fachtutoren, die eigenen letzten Notizen mit deinen Antworten", en: "The brief, the module tutors' pictures, its own latest notes with your replies" }],
    outputs: [{ de: "Notizen an dich und ans Team, höchstens zwei Stellen für eine Rückfrage", en: "Notes to you and to the team, at most two places for a follow-up question" }],
    built: true,
  },
  {
    id: "team_follow",
    phase: "schedule",
    kind: "llm",
    role: "author_follow",
    stepKey: "topic_scan",
    meterLabel: "concept_team_follow",
    promptIds: ["concept_follow_author", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: { de: "Höchstens ein Aufruf je Nacht", en: "At most one call a night" },
    title: { de: "Rückfragen-Autor", en: "Follow-up author" },
    tagline: {
      de: "Schreibt die Frage, die bei deinen eigenen Worten ansetzt — sie steht am Anfang deiner nächsten Runde",
      en: "Writes the question that starts from your own words — it opens your next Runde",
    },
    detail: {
      de: "Bekommt deine ganze Antwort, die Stelle, um die es geht, und die Fakten des Konzepts. Die Frage muss dich wörtlich zitieren und darf ihre Antwort nicht verraten; Code prüft beides, danach löst sie ein Prüfer blind. Was durchfällt, kommt nicht. Eine Rückfrage zählt für keinen Termin, und zu jeder Antwort gibt es höchstens eine. Machst du keine Runde, wartet sie vier Tage.",
      en: "Gets your whole answer, the place it is about and the concept's facts. The question must quote you verbatim and must not give its answer away; code checks both, then a checker solves it blind. What fails does not come. A follow-up counts for no date, and there is at most one per answer. If you do no Runde, it waits four days.",
    },
    inputs: [{ de: "Deine Antwort, die gewählte Stelle, die Fakten des Konzepts", en: "Your answer, the chosen place, the concept's facts" }],
    outputs: [{ de: "Höchstens zwei Rückfragen für die nächste Runde", en: "At most two follow-up questions for the next Runde" }],
    built: true,
  },
];
