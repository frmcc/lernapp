// prompts · assembles the grading prompt pairs into the exports the grading pipeline imports
/*
 * One file per key sits beside this one (`grade-<key>.prompt.ts`), each exporting a single
 * `{ de, en }` const whose two literals are the authored text byte for byte. This module
 * rebuilds every export the single grading prompt module used to have — same names, same key
 * order, same values — and keeps the two language resolvers, which were always code and never
 * prompt text. Changing a prompt therefore means editing its pair file, never this one:
 * src/lib/prompts/AGENTS.md › Change a prompt.
 */
import { CHEF_PRUEFER } from "./grade-chef-pruefer.prompt";
import { CO_PRUEFER } from "./grade-co-pruefer.prompt";
import { CONCEPT_APPEAL } from "./grade-concept-appeal.prompt";
import { CONCEPT_DEEP_GRADE } from "./grade-concept-deep-grade.prompt";
import { CONCEPT_GRADE } from "./grade-concept-grade.prompt";
import { CONCEPT_MICRO_GRADE } from "./grade-concept-micro-grade.prompt";
import { COMPREHENSION_QUIZ } from "./grade-comprehension-quiz.prompt";
import { MASTERY_QUIZ } from "./grade-mastery-quiz.prompt";
import { RETRY_QUIZ_FAIL } from "./grade-retry-quiz-fail.prompt";
import { VIDEO_PASS } from "./grade-video-pass.prompt";
import { VIDEO_REPEAT } from "./grade-video-repeat.prompt";

export const GRADE_PROMPTS_DE = {
  co_pruefer: CO_PRUEFER.de,
  chef_pruefer: CHEF_PRUEFER.de,
  video_pass: VIDEO_PASS.de,
  video_repeat: VIDEO_REPEAT.de,
  retry_quiz_fail: RETRY_QUIZ_FAIL.de,
  mastery_quiz: MASTERY_QUIZ.de,
  comprehension_quiz: COMPREHENSION_QUIZ.de,
  // Konzept-Lernen (v2, docs/concepts.md): new keys only; v1 keys above stay byte-identical.
  concept_grade: CONCEPT_GRADE.de,
  // Konzept-Lernen team engine (docs/concepts-items.md): the graders of the Runde's LLM-graded
  // answers (grader_micro; grader_deep and grader_audit share concept_deep_grade) and the appeal.
  concept_micro_grade: CONCEPT_MICRO_GRADE.de,
  concept_deep_grade: CONCEPT_DEEP_GRADE.de,
  concept_appeal: CONCEPT_APPEAL.de,
};

type GradePrompts = typeof GRADE_PROMPTS_DE;

export const GRADE_PROMPTS_EN: GradePrompts = {
  co_pruefer: CO_PRUEFER.en,
  chef_pruefer: CHEF_PRUEFER.en,
  video_pass: VIDEO_PASS.en,
  video_repeat: VIDEO_REPEAT.en,
  retry_quiz_fail: RETRY_QUIZ_FAIL.en,
  mastery_quiz: MASTERY_QUIZ.en,
  comprehension_quiz: COMPREHENSION_QUIZ.en,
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
