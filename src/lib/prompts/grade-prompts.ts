// prompts · assembles the grading prompt pairs into the exports Konzept-Lernen's graders import
/*
 * One file per key sits beside this one (`grade-<key>.prompt.ts`), each exporting a single
 * `{ de, en }` const whose two literals are the authored text byte for byte. Changing a prompt
 * therefore means editing its pair file, never this one: src/lib/prompts/AGENTS.md › Change a prompt.
 * v1's keys (co_pruefer, chef_pruefer, video_*, retry_quiz_fail, mastery_quiz, comprehension_quiz)
 * left with v1 on 2026-11-29; their text is in legacy/v1/README.md.
 */
import { CONCEPT_APPEAL } from "./grade-concept-appeal.prompt";
import { CONCEPT_DEEP_GRADE } from "./grade-concept-deep-grade.prompt";
import { CONCEPT_GRADE } from "./grade-concept-grade.prompt";
import { CONCEPT_MICRO_GRADE } from "./grade-concept-micro-grade.prompt";

export const GRADE_PROMPTS_DE = {
  // Konzept-Lernen, the ladder engine (docs/concepts.md).
  concept_grade: CONCEPT_GRADE.de,
  // Konzept-Lernen team engine (docs/concepts-items.md): the graders of the Runde's LLM-graded
  // answers (grader_micro; grader_deep and grader_audit share concept_deep_grade) and the appeal.
  concept_micro_grade: CONCEPT_MICRO_GRADE.de,
  concept_deep_grade: CONCEPT_DEEP_GRADE.de,
  concept_appeal: CONCEPT_APPEAL.de,
};

type GradePrompts = typeof GRADE_PROMPTS_DE;

export const GRADE_PROMPTS_EN: GradePrompts = {
  concept_grade: CONCEPT_GRADE.en,
  concept_micro_grade: CONCEPT_MICRO_GRADE.en,
  concept_deep_grade: CONCEPT_DEEP_GRADE.en,
  concept_appeal: CONCEPT_APPEAL.en,
};

export function gradePromptsFor(language: string) {
  return language === "english" ? GRADE_PROMPTS_EN : GRADE_PROMPTS_DE;
}

/**
 * The "ALSO_CARDS never moves the primary score" sentence, verbatim as it opens inside both
 * halves of `concept_grade` above — kept here, not inside `grade-concept-grade.prompt.ts`,
 * because every `.prompt.ts` pair file must export exactly one `{ de, en }` const
 * (`tests/test-prompt-parity.ts`). Lets a reader (`tests/test-concept-flow.ts`) confirm both
 * languages still say it without holding its own copy of prompt text.
 */
export const CONCEPT_GRADE_PRIMARY_ONLY = {
  de: "MASTERY und CORE_GAP beurteilen NUR das HAUPTKONZEPT",
  en: "MASTERY and CORE_GAP judge the PRIMARY concept only",
};
