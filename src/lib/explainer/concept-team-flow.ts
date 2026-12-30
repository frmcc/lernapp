/**
 * The Konzept-Lernen team engine's in-app flow map — structure only, no prompt text.
 *
 * The team twin of `./concept-flow-map.ts` (at its size cap, hence a file of its own: book D32)
 * under the same rule: no prompt literals, so a client importing it never pulls in the prompt
 * modules; `./concept-flow-prompts.ts › conceptTeamFlowPromptText` (SERVER ONLY) resolves the text.
 *
 * `docs/concepts-team.md` says what each node does, `src/lib/concepts/concept-team-contract.ts ›
 * ROLE_STATIC` a role's tier, step key, meter label and prompt keys; `tests/test-concept-flow.ts`
 * pins every llm node against that table and the union of both maps. This file holds the types,
 * the prompt ids and the phases; the nodes live in one sibling per build stage
 * (`./concept-team-flow-knowledge.ts`, P5; `./concept-team-flow-items.ts`, P8;
 * `./concept-team-flow-grading.ts` and `./concept-team-flow-night.ts`, P9;
 * `./concept-team-flow-exam.ts`, P12; `./concept-team-flow-sheet.ts`, P14;
 * `./concept-team-flow-graph.ts`, P15; `./concept-team-flow-hall.ts`, the Hörsaal memo of 2026-10-19;
 * `./concept-team-flow-attach.ts`, an attached Kontrollfragen or seminar file of 2026-10-28;
 * `./concept-team-flow-lead.ts`, the team lead of 2026-11-28), each under the code size cap,
 * and §4 joins them. The phase
 * that adds a team prompt key adds its id here and its node in its stage's sibling; `built` turned
 * true once the role ran for real under "team" (P8's closed author waited for P9's night run).
 *
 * [P16] The map is complete: every node is built, every `TEAM_ROLES` and `CODE_ROLES` entry is the
 * role of a node (`intake` got its own, `team_intake`), and the nine role-less system nodes are code
 * inside another task's reduce or inside a route (the upload request, the Runde's answer, the mock's
 * hand-in) — `tests/test-concept-flow-roles.ts` pins all of it both ways.
 *
 * No team node carries a call count: code fans a role out per upload, answer or study day
 * (`fanOut`), bounded by the run's cap (`src/lib/concepts/concept-team-contract.ts › teamRunCap`),
 * never by the ladder's fixed budget, whose sums count `./concept-flow-map.ts` only.
 *
 * SECTIONS (grep "^// §"):
 *   §1 Prompt ids §2 Phase and node types §3 Phases §4 Nodes
 */

import type { Bilingual } from "./concept-flow-map";
import type { ConceptFlowNode, ConceptFlowPhase, ConceptFlowPromptId } from "./concept-flow-map";
import type { FLASH_STEP_KEY, ModelTier, TaskRole, TeamStepKey } from "@/lib/concepts/concept-team-contract";
import { CONCEPT_TEAM_KNOWLEDGE_NODES } from "./concept-team-flow-knowledge";
import { CONCEPT_TEAM_FACT_NODES } from "./concept-team-flow-facts";
import { CONCEPT_TEAM_ITEM_NODES } from "./concept-team-flow-items";
import { CONCEPT_TEAM_GRADE_NODES } from "./concept-team-flow-grading";
import { CONCEPT_TEAM_NIGHT_AUTHOR_NODES, CONCEPT_TEAM_NIGHT_PLAN_NODES } from "./concept-team-flow-night";
import { CONCEPT_TEAM_EXAM_NODES } from "./concept-team-flow-exam";
import { CONCEPT_TEAM_SHEET_NODES } from "./concept-team-flow-sheet";
import { CONCEPT_TEAM_GRAPH_NODES } from "./concept-team-flow-graph";
import { CONCEPT_TEAM_BRIEF_NODES } from "./concept-team-flow-brief";
import { CONCEPT_TEAM_HALL_NODES } from "./concept-team-flow-hall";
import { CONCEPT_TEAM_ATTACH_NODES } from "./concept-team-flow-attach";
import { CONCEPT_TEAM_LEAD_NODES } from "./concept-team-flow-lead";

// §1 Prompt ids
/**
 * The concept_* keys the team engine adds to the assemblers — an allow-list like
 * `CONCEPT_FLOW_PROMPT_IDS`, disjoint from it; together they name every concept_* key, so a pair
 * file whose phase forgot its node fails `tests/test-concept-flow.ts`.
 */
export const CONCEPT_TEAM_PROMPT_IDS = [
  // P5: the knowledge roles (reader, builders, verifier, linker) and the two pairs code adds
  "concept_team_data",
  "concept_grounding",
  "concept_read",
  "concept_build",
  "concept_build_study",
  "concept_build_theory",
  "concept_build_precision",
  "concept_build_construct",
  "concept_build_procedure",
  "concept_verify",
  "concept_link",
  "concept_team_retry",
  // P8: the item roles (quick author, closed author, the blind item check)
  "concept_quick_author",
  "concept_closed_author",
  "concept_item_check",
  // P9: the depth author with its two form catalogues, the relearn author, the graders and the appeal
  "concept_depth_author",
  "concept_depth_forms",
  "concept_kind_forms",
  "concept_relearn_author",
  "concept_micro_grade",
  "concept_deep_grade",
  "concept_appeal",
  // P9b: the transcriber of picture-body pages (decision (b) of 2026-09-29); the builder's reply blocks, split from concept_build
  "concept_transcribe",
  "concept_build_output",
  // P12: the mock exam's holdout author (a blueprint's fresh slots only)
  "concept_holdout_author",
  // P14: the procedure author of an Übungsblatt
  "concept_procedure_author",
  // P15: the reviser of a merge and the weekly integration author
  "concept_revise",
  "concept_integrator",
  // 2026-10-15: the goal reader (the lecturer's own objectives and check questions) and the reader's addendum for them
  "concept_goals",
  "concept_read_goals",
  // 2026-10-19: the Hörsaal memo, one call per slide
  "concept_hall_memo",
  // 2026-10-28: the attach reader, two calls (passes) per attached Kontrollfragen or seminar file
  "concept_attach",
  // 2026-11-05: the same reader for a seminar of the whole module
  "concept_attach_module",
  // 2026-11-28: the team lead, at most one call a night
  "concept_lead",
  // 2026-11-29: the brief director, one call per lecture brief
  "concept_brief_design",
  // 2026-12-30: a module's tutor, and the author of the follow-up questions
  "concept_tutor",
  "concept_follow_author",
] as const;

export type ConceptTeamPromptId = (typeof CONCEPT_TEAM_PROMPT_IDS)[number];

/** A key a team node composes: its own, or a ladder key the team shares (`concept_language`,
 *  which the item and grading roles append; the knowledge roles never do, book D11). */
export type ConceptTeamNodePromptId = ConceptTeamPromptId | ConceptFlowPromptId;

// §2 Phase and node types
/**
 * upload = from the slides to verified facts, typed cards and first questions · study = the
 * Runde · grade = graders, audits and appeals · schedule = the night run, relearning and the
 * weekly graph work · exam = the exam layer's mocks.
 */
export type ConceptTeamFlowPhaseId = "upload" | "study" | "grade" | "schedule" | "exam" | "hall";

export interface ConceptTeamFlowPhase extends Omit<ConceptFlowPhase, "id"> {
  id: ConceptTeamFlowPhaseId;
}

export interface ConceptTeamFlowNode extends Omit<ConceptFlowNode, "phase" | "calls" | "stepKey" | "promptIds"> {
  phase: ConceptTeamFlowPhaseId;
  /** A `TEAM_ROLES` entry (llm node) or a `CODE_ROLES` entry (a system node that is a queue
   *  task); none for a student node or a step inside another task's reduce or a route. */
  role?: TaskRole;
  /** llm only: the node's tier when it differs from `ROLE_STATIC[role].tier` (none since P9b:
   *  the construct builder follows `KNOWLEDGE_PRO_TIERS` onto pro like the other builders). */
  tier?: ModelTier;
  /** llm only: the `PIPELINE_STEPS` key it dispatches through — `FLASH_STEP_KEY` when flash,
   *  else `ROLE_STATIC[role].stepKey` (book D9). */
  stepKey?: TeamStepKey | typeof FLASH_STEP_KEY;
  /** llm only: how code splits the work into calls (per source, chunk, answer, study day). */
  fanOut?: Bilingual;
  /** The keys its calls send, in composition order: `ROLE_STATIC[role].promptKeys` (a builder
   *  node names its family keys), then `concept_team_data` (before every material block) and
   *  `concept_team_retry` (on a format miss). */
  promptIds?: ConceptTeamNodePromptId[];
}

// §3 Phases
/** The phases the team's nodes fill so far, in reading order; a phase joins with its first node. */
export const CONCEPT_TEAM_FLOW_PHASES: ConceptTeamFlowPhase[] = [
  {
    id: "upload",
    title: { de: "Vom Material zu geprüften Fakten", en: "From material to checked facts" },
    summary: {
      de: "Läuft je Upload unter der Engine „Team“: Code zerlegt das Material in Seiten, ein Leser kartiert die Vorlesung, Bauer schreiben Fakten mit wörtlicher Belegstelle, ein Prüfer gleicht sie blind mit der Folie ab. Wie viele Aufrufe das werden, entscheidet Code aus dem Material — gedeckelt je Lauf, nie von einem Modell.",
      en: "Runs per upload under the \"team\" engine: code splits the material into pages, a reader maps the lecture, builders write facts with a verbatim anchor, a verifier checks them blind against the slide. How many calls that takes, code derives from the material — capped per run, never decided by a model.",
    },
  },
  {
    id: "study",
    title: { de: "Lernen in Runden", en: "Studying in rounds" },
    summary: {
      de: "Eine Runde ist ein kurzer Block eines Moduls aus dem Tagesplan. Jede getippte Antwort wird genau eine Aufgabe für ein Modell — Kurzantworten gesammelt, bis zu acht in einem Aufruf — und landet, während du weiterlernst; ein Antippen vergleicht Code sofort. Verfehltes kommt in derselben Runde nochmal.",
      en: "A round is a short block of one module from the day's plan. Every typed answer becomes exactly one task for a model — short answers collected, up to eight in one call — and lands while you keep studying; a tap code compares at once. A miss comes back in the same round.",
    },
  },
  {
    id: "grade",
    title: { de: "Bewerten, gegenprüfen, Einspruch", en: "Grading, second gradings, appeals" },
    summary: {
      de: "Läuft, während du lernst, vor der übrigen Arbeit: Ein Modell markiert deine Antwort mit Zitaten und gibt das Urteil, das zählt — wohlwollend, gut genug ist richtig. Jede Antwort bekommt ihr Ergebnis einzeln, eine Stichprobe eine zweite Bewertung; scheitert etwas, bleibt die Antwort „Nicht bewertet“ — nie verloren.",
      en: "Runs while you study, ahead of the other work: a model marks your answer with quotes and gives the verdict that counts — leniently, good enough is right. Every answer gets its result on its own, a sample a second grading; when something fails the answer stays “Nicht bewertet” — never lost.",
    },
  },
  {
    id: "schedule",
    title: { de: "Nachts: nachschreiben, was morgen fehlt", en: "At night: writing what tomorrow needs" },
    summary: {
      de: "Läuft je Lerntag im Nachtlauf, nicht während du lernst: Code plant den nächsten Tag und stellt nur die Fragen ein, die dafür noch fehlen, dazu einen Nachlern-Auftrag und einen Stapel Nachprüfungen — gedeckelt je Lauf. Doppelte Karten aus einer späteren Vorlesung führt die Nacht selbst zusammen.",
      en: "Runs once per study day in the night run, not while you study: code plans the next day and queues only the questions it still lacks, plus one relearn call and one batch of re-checks — capped per run. Duplicate cards from a later lecture the night merges by itself.",
    },
  },
  {
    id: "exam",
    title: { de: "Vor der Klausur: die Probeklausur", en: "Before the exam: the mock exam" },
    summary: {
      de: "Je Klausur oder Teilklausur legt Code eine Probeklausur auf einen Lerntag rund eine Woche vorher — nie auf einen Klausurtag oder den Tag davor; passt keiner, schlägt es einen Tag am Wochenende vor. Gut zwei Wochen vorher steht ihr Bauplan im Format deiner Klausur, mit Übungsfragen, die du nie gesehen hast, und neuen, die nur sie stellt. Du schreibst sie unter Zeit nach deiner eigenen Prognose; Code und die Prüfer werten jede Antwort aus.",
      en: "For every exam or partial exam, code puts a mock exam on a study day about a week before — never on an exam day or the day before one; if none fits, it proposes a day at the weekend. A good two weeks before, its blueprint stands in your exam's format, with practice questions you have never seen and new ones only it asks. You sit it against the clock after your own forecast; code and the graders score every answer.",
    },
  },
  {
    id: "hall",
    title: { de: "Im Hörsaal: zu jeder Folie das Wichtigste zum Merken", en: "In the lecture hall: what to remember from every slide" },
    summary: {
      de: "Abgeschaltet seit dem 30. Dezember 2026. Wenn er an ist: Läuft je Deck, sobald du es im Hörsaal öffnest, nicht beim Blättern: Jede Folie geht für sich an das Modell, ein Aufruf je Folie, Folie 1 zuerst. Unter der kleinen Folie liest du dann das Wichtigste, so gesagt, dass es hängen bleibt, und darunter die Aussage im Klartext — gedeckelt je Lauf.",
      en: "Switched off since 30 December 2026. When it is on: runs per deck as soon as you open it in the lecture hall, not while flipping: every slide goes to the model on its own, one call per slide, slide 1 first. Beneath the small slide you then read the most important thing, put so that it sticks, and beneath it the point in plain words — capped per run.",
    },
  },
];

// §4 Nodes
/** Every team node in reading order: the stage siblings' lists joined (import + spread); an
 *  Übungsblatt's nodes (P14) follow the upload's facts, an attached file's (2026-10-28) the Übungsblatt's; the night
 *  reads planner first, then its authors, so P8's closed author sits between P9's two lists; the module graph's merge and week
 *  nodes (P15) follow the night, the tutors' and the team lead's (2026-12-30, 2026-11-28) close it, the brief director's (2026-11-29) follows; the exam layer's mock nodes (P12), then the Hörsaal memo's (2026-10-19) come last.
 *  [P16] Complete: a node for every role the queue runs, every node built; the run intake sits after the page intake. */
export const CONCEPT_TEAM_FLOW_NODES: ConceptTeamFlowNode[] = [
  ...CONCEPT_TEAM_KNOWLEDGE_NODES,
  ...CONCEPT_TEAM_FACT_NODES,
  ...CONCEPT_TEAM_SHEET_NODES,
  ...CONCEPT_TEAM_ATTACH_NODES,
  ...CONCEPT_TEAM_ITEM_NODES.filter((n) => n.phase !== "schedule"),
  ...CONCEPT_TEAM_GRADE_NODES,
  ...CONCEPT_TEAM_NIGHT_PLAN_NODES,
  ...CONCEPT_TEAM_ITEM_NODES.filter((n) => n.phase === "schedule"),
  ...CONCEPT_TEAM_NIGHT_AUTHOR_NODES,
  ...CONCEPT_TEAM_GRAPH_NODES,
  ...CONCEPT_TEAM_LEAD_NODES,
  ...CONCEPT_TEAM_BRIEF_NODES,
  ...CONCEPT_TEAM_EXAM_NODES,
  ...CONCEPT_TEAM_HALL_NODES,
];
