/**
 * Prompt-id → prompt text, for the Konzept-Lernen (v2) in-app flow map.
 *
 * SERVER ONLY, the same reason and shape as `./pipeline-prompts.ts`: it pulls in the quiz and
 * grade prompt modules so the client half (`./concept-flow-map.ts`) never has to. FE2 (`src/lib/
 * concepts/AGENTS.md`) allows exactly this: prompt-composing code lives in concept-* files
 * under `src/lib/quiz/` and `src/lib/grading/`, and the explainer domain is allowed to import
 * the assembled prompt objects to resolve an id to text — it never composes a system
 * instruction itself.
 *
 * Unlike `composeWriterPrompt` / `composeGraderPrompt`, this returns each key's prompt RAW
 * (no composition, no placeholders filled), exactly the way `pipelinePromptText` returns
 * `quiz.blueprint` or `grade.co_pruefer` untouched — the flow map shows what each piece IS,
 * not what one particular call sends.
 *
 * The `switch` is exhaustive over `ConceptFlowPromptId` — adding an id to that union without
 * adding a case here is a type error, not a blank panel. The team engine's map
 * (`./concept-team-flow.ts`) resolves through `conceptTeamFlowPromptText` below instead.
 */
import type { ConceptFlowPromptId } from "./concept-flow-map";
import type { ConceptTeamNodePromptId } from "./concept-team-flow";
import { QUIZ_PROMPTS_DE, quizPromptsFor } from "@/lib/prompts/quiz-prompts";
import { GRADE_PROMPTS_DE, gradePromptsFor } from "@/lib/prompts/grade-prompts";

export function conceptFlowPromptText(id: ConceptFlowPromptId, language: string): string {
  const quiz = quizPromptsFor(language);
  const grade = gradePromptsFor(language);

  switch (id) {
    case "concept_inventory": return quiz.concept_inventory;
    case "concept_questions": return quiz.concept_questions;
    case "concept_level_1": return quiz.concept_level_1;
    case "concept_level_2": return quiz.concept_level_2;
    case "concept_level_3": return quiz.concept_level_3;
    case "concept_level_4": return quiz.concept_level_4;
    case "concept_level_5": return quiz.concept_level_5;
    case "concept_relearn": return quiz.concept_relearn;
    case "concept_language": return quiz.concept_language;
    case "concept_grade": return grade.concept_grade;
  }
}

/** Every key of the two assembled prompt objects (both languages share one key set). */
type AssembledPromptKey = keyof typeof QUIZ_PROMPTS_DE | keyof typeof GRADE_PROMPTS_DE;

/**
 * The team engine's resolver (book D70): one generic key lookup — the quiz prompts first, then the
 * grade prompts — instead of a switch, so a later phase that adds a team key touches only its
 * assembler and `./concept-team-flow.ts`, never this file. Returned RAW, like the ladder's.
 *
 * It also resolves a ladder key a team node shares (`concept_language`) to the same text as
 * `conceptFlowPromptText`. An id in `CONCEPT_TEAM_PROMPT_IDS` that names no assembled key is a type
 * error here (the assignment below), and `tests/test-concept-flow.ts` pins that every id resolves
 * to real, different text in both languages.
 */
export function conceptTeamFlowPromptText(id: ConceptTeamNodePromptId, language: string): string {
  const key: AssembledPromptKey = id;
  const quiz: Record<string, string> = quizPromptsFor(language);
  if (Object.hasOwn(quiz, key)) return quiz[key];
  const grade: Record<string, string> = gradePromptsFor(language);
  if (Object.hasOwn(grade, key)) return grade[key];
  throw new Error(`conceptTeamFlowPromptText: "${key}" is neither a quiz nor a grade prompt key`);
}
