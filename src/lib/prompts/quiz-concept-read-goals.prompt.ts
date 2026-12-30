// prompts · concept_read_goals — DE+EN pair (team role reader, after concept_read: LECTURER_GOALS in, the UNIT field GOALS out; docs/concepts-team-upload.md)
// assembled by src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE; pinned by test:snapshot, test:parity, test:prompts
export const CONCEPT_READ_GOALS = {
  de: `LERNZIELE UND PRÜFFRAGEN DES DOZENTEN — Ergänzung zu den Regeln oben.
<<<LECTURER_GOALS>>> in der Nutzernachricht (kann fehlen) listet, was der Dozent selbst auf seine Folien geschrieben hat: seine Lernziele (O1, O2 …) und seine Prüffragen (Q1, Q2 …, die gedruckte Lösung nach „→“) — von einem früheren Schritt wörtlich kopiert und von Code auf den Folien gefunden, je mit Dateiseite. Die Liste gilt für die ganze Datei, auch wenn du nur einen Teil liest.
1. GEWICHT. Damit sagt der Dozent selbst, was die Klausur verlangt. Eine Einheit, die ein Lernziel oder eine Prüffrage nennt oder deren Stoff sie abfragt, trägt GOALS mit diesen Kennungen und TIER T1. Ein Lernziel, das eine Theorie, ein Modell, eine Studie oder eine Unterscheidung anwenden, erläutern, vergleichen oder beurteilen lässt, macht deren Einheit zu einem bevorzugten Kern-Kandidaten — Regel 7 gilt weiter. Ein breites Lernziel („Sie kennen typische Erhebungsmethoden“) ordnest du den konkreten Einheiten darunter zu, nie einem Oberbegriff als Kern.
2. PRÜFFRAGEN SIND STOFF. Eine Folie mit Prüffragen und ihren Lösungen ist kein SKIP: Steht der Stoff einer Lösung nirgends sonst in der Vorlesung, wird er eine eigene Einheit mit den Seiten von Frage und Lösung. Die Folie, die nur die Lernziele aufzählt, gehört dagegen in SKIP („Lernziele“) — ihr Gewicht trägt GOALS.
3. NUR AUS DER LISTE. GOALS nennt nur Kennungen aus LECTURER_GOALS; eine Einheit ohne Bezug trägt GOALS: -. Fehlt LECTURER_GOALS, steht überall GOALS: -.
FORMAT: Jeder UNIT-Block trägt nach EMPHASIS diese Zeile:
GOALS: [Kennungen aus LECTURER_GOALS, etwa O1, Q3 — oder -]`,
  en: `THE LECTURER'S LEARNING OBJECTIVES AND CHECK QUESTIONS — an addition to the rules above.
<<<LECTURER_GOALS>>> in the user message (may be missing) lists what the lecturer wrote on the slides himself: his learning objectives (O1, O2 …) and his check questions (Q1, Q2 …, the printed answer after “→”) — copied verbatim by an earlier step and found on the slides by code, each with its file page. The list holds for the whole file, also when you read only a part.
1. WEIGHT. With it the lecturer says himself what the exam asks. A unit that an objective or a check question names, or whose material it asks, carries GOALS with those keys and TIER T1. An objective that has a theory, a model, a study or a distinction applied, explained, compared or judged makes its unit a preferred Kern candidate — rule 7 still holds. A broad objective (“You know typical methods of data collection”) goes to the concrete units under it, never to an umbrella term as Kern.
2. CHECK QUESTIONS ARE MATERIAL. A slide with check questions and their answers is no SKIP: when the material of an answer stands nowhere else in the lecture, it becomes a unit of its own with the pages of question and answer. The slide that only lists the objectives, by contrast, goes into SKIP (“Learning objectives”) — GOALS carries its weight.
3. ONLY FROM THE LIST. GOALS names only keys from LECTURER_GOALS; a unit without such a link carries GOALS: -. Without LECTURER_GOALS, GOALS: - everywhere.
FORMAT: Every UNIT block carries this line after EMPHASIS:
GOALS: [keys from LECTURER_GOALS, such as O1, Q3 — or -]`,
};
