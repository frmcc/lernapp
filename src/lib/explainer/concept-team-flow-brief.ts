/**
 * The Konzept-Lernen team engine's flow-map node of the brief director (2026-11-29, docs/concepts-brief.md)
 * — the one call that writes the direction of a lecture's short NotebookLM brief; structure only, no prompt text.
 *
 * A stage sibling like `./concept-team-flow-hall.ts`: `./concept-team-flow.ts` holds the types, the prompt ids and the
 * phases and joins this list after the team lead's into `CONCEPT_TEAM_FLOW_NODES`. Same rule as the map: no prompt
 * literals — the client-half pin of `tests/test-concept-flow.ts` reads every `concept-team-flow*.ts` of this folder. The
 * role is built: the team registry runs it (`src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`), his press queues it
 * (`src/lib/concepts/concept-lecture-brief.ts › ensureBriefDesigns`).
 */
import type { ConceptTeamFlowNode } from "./concept-team-flow";

/** A lecture's brief: one call writes its direction, NotebookLM makes the short video or audio from it. */
export const CONCEPT_TEAM_BRIEF_NODES: ConceptTeamFlowNode[] = [
  {
    id: "team_brief_design",
    phase: "study",
    kind: "llm",
    role: "brief_design",
    stepKey: "topic_scan",
    meterLabel: "concept_team_brief_design",
    promptIds: ["concept_brief_design", "concept_language", "concept_team_data", "concept_team_retry"],
    fanOut: { de: "Ein Aufruf je Brief", en: "One call per brief" },
    title: { de: "Brief-Regie", en: "Brief direction" },
    tagline: {
      de: "Entwirft, wie der kurze Einstieg in eine Vorlesung neugierig macht — NotebookLM produziert ihn danach",
      en: "Designs how the short way into a lecture sparks curiosity — NotebookLM then produces it",
    },
    detail: {
      de: "Auf „Brief erstellen“ an einer Vorlesung liest ein Aufruf nur, was die Bibliothek zu ihr speichert: den Gang der Vorlesung, ihre Kernkonzepte und die Lernziele des Dozenten — keine Datei. Er schreibt fünf kurze Felder: den Aufhänger, warum das Thema wichtig ist, den Bogen in drei Schritten, die offene Frage am Schluss und den Ton. Code kürzt jedes Feld auf seine Obergrenze und setzt sie in einen festen Rahmen; das ist die Anweisung, mit der NotebookLM aus den Folien ein kurzes Video oder Audio macht. Scheitert der Aufruf endgültig, zeigt der Brief einen Fehler mit „nochmal“ — NotebookLM wird nie ohne Regie gefragt.",
      en: "On “Brief erstellen” on a lecture, one call reads only what the library stores for it: the lecture's line of argument, its core concepts and the lecturer's objectives — no file. It writes five short fields: the hook, why the topic matters, the arc in three steps, the open question at the end and the tone. Code cuts each field to its cap and sets them into a fixed frame; that is the instruction NotebookLM makes a short video or audio from, out of the slides. If the call fails for good, the brief shows an error with “retry” — NotebookLM is never asked without a direction.",
    },
    inputs: [{ de: "Der gespeicherte Überblick der Vorlesung", en: "The lecture's stored overview" }],
    outputs: [{ de: "Die Anweisung für NotebookLMs Kurz-Brief", en: "The instruction for NotebookLM's short brief" }],
    built: true,
  },
];
