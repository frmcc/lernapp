// prompts · assembles the quiz prompt pairs into the exports Konzept-Lernen's generation and the previews import
/*
 * One file per key sits beside this one (`quiz-<key>.prompt.ts`), each exporting a single
 * `{ de, en }` const whose two literals are the authored text byte for byte. Changing a prompt
 * therefore means editing its pair file, never this one: src/lib/prompts/AGENTS.md › Change a prompt.
 * v1's keys (blueprint, topic_scan, quiz_tag_*, tutor_prompt_*), its podcast scripts and the
 * coverage-ledger helpers left with v1 on 2026-11-29; their text is in legacy/v1/README.md.
 */
import { CONCEPT_ATTACH } from "./quiz-concept-attach.prompt";
import { CONCEPT_ATTACH_MODULE } from "./quiz-concept-attach-module.prompt";
import { CONCEPT_BRIEF_DESIGN } from "./quiz-concept-brief-design.prompt";
import { CONCEPT_BUILD } from "./quiz-concept-build.prompt";
import { CONCEPT_BUILD_OUTPUT } from "./quiz-concept-build-output.prompt";
import { CONCEPT_BUILD_CONSTRUCT } from "./quiz-concept-build-construct.prompt";
import { CONCEPT_BUILD_PRECISION } from "./quiz-concept-build-precision.prompt";
import { CONCEPT_BUILD_PROCEDURE } from "./quiz-concept-build-procedure.prompt";
import { CONCEPT_BUILD_STUDY } from "./quiz-concept-build-study.prompt";
import { CONCEPT_BUILD_THEORY } from "./quiz-concept-build-theory.prompt";
import { CONCEPT_CLOSED_AUTHOR } from "./quiz-concept-closed-author.prompt";
import { CONCEPT_DEPTH_AUTHOR } from "./quiz-concept-depth-author.prompt";
import { CONCEPT_DEPTH_FORMS } from "./quiz-concept-depth-forms.prompt";
import { CONCEPT_FOLLOW_AUTHOR } from "./quiz-concept-follow-author.prompt";
import { CONCEPT_GOALS } from "./quiz-concept-goals.prompt";
import { CONCEPT_GROUNDING } from "./quiz-concept-grounding.prompt";
import { CONCEPT_HALL_MEMO } from "./quiz-concept-hall-memo.prompt";
import { CONCEPT_LEAD } from "./quiz-concept-lead.prompt";
import { CONCEPT_HOLDOUT_AUTHOR } from "./quiz-concept-holdout-author.prompt";
import { CONCEPT_INTEGRATOR } from "./quiz-concept-integrator.prompt";
import { CONCEPT_INVENTORY } from "./quiz-concept-inventory.prompt";
import { CONCEPT_ITEM_CHECK } from "./quiz-concept-item-check.prompt";
import { CONCEPT_KIND_FORMS } from "./quiz-concept-kind-forms.prompt";
import { CONCEPT_LANGUAGE } from "./quiz-concept-language.prompt";
import { CONCEPT_LEVEL_1 } from "./quiz-concept-level-1.prompt";
import { CONCEPT_LEVEL_2 } from "./quiz-concept-level-2.prompt";
import { CONCEPT_LEVEL_3 } from "./quiz-concept-level-3.prompt";
import { CONCEPT_LEVEL_4 } from "./quiz-concept-level-4.prompt";
import { CONCEPT_LEVEL_5 } from "./quiz-concept-level-5.prompt";
import { CONCEPT_LINK } from "./quiz-concept-link.prompt";
import { CONCEPT_PROCEDURE_AUTHOR } from "./quiz-concept-procedure-author.prompt";
import { CONCEPT_QUESTIONS } from "./quiz-concept-questions.prompt";
import { CONCEPT_QUICK_AUTHOR } from "./quiz-concept-quick-author.prompt";
import { CONCEPT_READ } from "./quiz-concept-read.prompt";
import { CONCEPT_READ_GOALS } from "./quiz-concept-read-goals.prompt";
import { CONCEPT_RELEARN } from "./quiz-concept-relearn.prompt";
import { CONCEPT_RELEARN_AUTHOR } from "./quiz-concept-relearn-author.prompt";
import { CONCEPT_REVISE } from "./quiz-concept-revise.prompt";
import { CONCEPT_TEAM_DATA } from "./quiz-concept-team-data.prompt";
import { CONCEPT_TEAM_RETRY } from "./quiz-concept-team-retry.prompt";
import { CONCEPT_TRANSCRIBE } from "./quiz-concept-transcribe.prompt";
import { CONCEPT_TUTOR } from "./quiz-concept-tutor.prompt";
import { CONCEPT_VERIFY } from "./quiz-concept-verify.prompt";
import { MERKBILD_CONCEPT } from "./quiz-merkbild-concept.prompt";
import { NLM_CONCEPT_VIDEO } from "./quiz-nlm-concept-video.prompt";
import { NLM_LECTURE_BRIEF } from "./quiz-nlm-lecture-brief.prompt";
import { STUDENT_CONTEXT } from "./quiz-student-context.prompt";

export const STUDENT_CONTEXT_DE = STUDENT_CONTEXT.de;

export const QUIZ_PROMPTS_DE = {
  // Konzept-Lernen, the ladder engine (docs/concepts.md).
  concept_inventory: CONCEPT_INVENTORY.de,
  concept_questions: CONCEPT_QUESTIONS.de,
  concept_level_1: CONCEPT_LEVEL_1.de,
  concept_level_2: CONCEPT_LEVEL_2.de,
  concept_level_3: CONCEPT_LEVEL_3.de,
  concept_level_4: CONCEPT_LEVEL_4.de,
  concept_level_5: CONCEPT_LEVEL_5.de,
  concept_relearn: CONCEPT_RELEARN.de,
  concept_language: CONCEPT_LANGUAGE.de,
  // Konzept-Lernen team engine (docs/concepts-team.md): the knowledge roles' pairs, composed only by
  // src/lib/quiz/team-prompts.ts › composeTeamSystem; every key above stays byte-identical.
  concept_team_data: CONCEPT_TEAM_DATA.de,
  concept_grounding: CONCEPT_GROUNDING.de,
  concept_read: CONCEPT_READ.de,
  concept_read_goals: CONCEPT_READ_GOALS.de,
  concept_goals: CONCEPT_GOALS.de,
  concept_transcribe: CONCEPT_TRANSCRIBE.de,
  concept_build: CONCEPT_BUILD.de,
  concept_build_output: CONCEPT_BUILD_OUTPUT.de,
  concept_build_study: CONCEPT_BUILD_STUDY.de,
  concept_build_theory: CONCEPT_BUILD_THEORY.de,
  concept_build_precision: CONCEPT_BUILD_PRECISION.de,
  concept_build_construct: CONCEPT_BUILD_CONSTRUCT.de,
  concept_build_procedure: CONCEPT_BUILD_PROCEDURE.de,
  concept_verify: CONCEPT_VERIFY.de,
  concept_link: CONCEPT_LINK.de,
  concept_team_retry: CONCEPT_TEAM_RETRY.de,
  // The item roles' pairs (docs/concepts-items.md): author_quick, author_closed, item_check.
  concept_quick_author: CONCEPT_QUICK_AUTHOR.de,
  concept_closed_author: CONCEPT_CLOSED_AUTHOR.de,
  concept_item_check: CONCEPT_ITEM_CHECK.de,
  // P9 (docs/concepts-items.md): the depth author with its two form catalogues, the relearn author.
  concept_depth_author: CONCEPT_DEPTH_AUTHOR.de,
  concept_depth_forms: CONCEPT_DEPTH_FORMS.de,
  concept_kind_forms: CONCEPT_KIND_FORMS.de,
  concept_relearn_author: CONCEPT_RELEARN_AUTHOR.de,
  // P12: the mock exam's holdout author, only for a blueprint's fresh slots (K-E2).
  concept_holdout_author: CONCEPT_HOLDOUT_AUTHOR.de,
  // P14: the procedure author of an Übungsblatt.
  concept_procedure_author: CONCEPT_PROCEDURE_AUTHOR.de,
  // P15: the reviser of a merge and the weekly integration author.
  concept_revise: CONCEPT_REVISE.de,
  concept_integrator: CONCEPT_INTEGRATOR.de,
  // 2026-10-19: the Hörsaal memo, one call per slide (docs/concepts-hall.md › "Step 2: Zum Merken").
  concept_hall_memo: CONCEPT_HALL_MEMO.de,
  // 2026-10-28: the attach reader, two calls (passes) per attached Kontrollfragen or seminar file (docs/concepts-team-upload.md ›
  // "Kontrollfragen und Seminare").
  concept_attach: CONCEPT_ATTACH.de,
  // 2026-11-05: the same reader for a seminar of the whole module, mapped onto every team lecture (docs/concepts-attach.md ›
  // "Seminare eines Moduls"; `ROLE_STATIC.attach_reader.promptKeys` `concept_attach{scope}`).
  concept_attach_module: CONCEPT_ATTACH_MODULE.de,
  // 2026-11-28: the team lead, at most one call a night (docs/concepts-lead.md).
  concept_lead: CONCEPT_LEAD.de,
  // 2026-11-29: the brief director, one call per lecture brief (docs/concepts-brief.md).
  concept_brief_design: CONCEPT_BRIEF_DESIGN.de,
  // 2026-12-30: a module's tutor, one call per module he answered in, and the author of the follow-up questions the head
  // tutor (concept_lead) picks, one call a night (docs/concepts-tutors.md).
  concept_tutor: CONCEPT_TUTOR.de,
  concept_follow_author: CONCEPT_FOLLOW_AUTHOR.de,
  // 2026-10-28: the NotebookLM video brief of one T1 concept — no model call, filled by code
  // (src/lib/quiz/concept-nlm-brief.ts › videoBriefFor; not `concept_*`: that prefix needs a flow node).
  nlm_concept_video: NLM_CONCEPT_VIDEO.de,
  // 2026-11-29: the frame of a lecture brief's NotebookLM instruction — no model call, filled by code with the brief
  // director's fields (src/lib/quiz/team-brief-design-io.ts › lectureBriefFor).
  nlm_lecture_brief: NLM_LECTURE_BRIEF.de,
  // 2026-12-11: Merkbild brief for one concept — passed to headless `agy` (`image-generator` subagent / Nano Banana)
  // via src/lib/quiz/concept-image-prompt.ts › merkbildPromptFor (not `concept_*`: outside the team role flow map).
  merkbild_concept: MERKBILD_CONCEPT.de,
};

export const STUDENT_CONTEXT_EN = STUDENT_CONTEXT.en;

export const QUIZ_PROMPTS_EN: typeof QUIZ_PROMPTS_DE = {
  concept_inventory: CONCEPT_INVENTORY.en,
  concept_questions: CONCEPT_QUESTIONS.en,
  concept_level_1: CONCEPT_LEVEL_1.en,
  concept_level_2: CONCEPT_LEVEL_2.en,
  concept_level_3: CONCEPT_LEVEL_3.en,
  concept_level_4: CONCEPT_LEVEL_4.en,
  concept_level_5: CONCEPT_LEVEL_5.en,
  concept_relearn: CONCEPT_RELEARN.en,
  concept_language: CONCEPT_LANGUAGE.en,
  concept_team_data: CONCEPT_TEAM_DATA.en,
  concept_grounding: CONCEPT_GROUNDING.en,
  concept_read: CONCEPT_READ.en,
  concept_read_goals: CONCEPT_READ_GOALS.en,
  concept_goals: CONCEPT_GOALS.en,
  concept_transcribe: CONCEPT_TRANSCRIBE.en,
  concept_build: CONCEPT_BUILD.en,
  concept_build_output: CONCEPT_BUILD_OUTPUT.en,
  concept_build_study: CONCEPT_BUILD_STUDY.en,
  concept_build_theory: CONCEPT_BUILD_THEORY.en,
  concept_build_precision: CONCEPT_BUILD_PRECISION.en,
  concept_build_construct: CONCEPT_BUILD_CONSTRUCT.en,
  concept_build_procedure: CONCEPT_BUILD_PROCEDURE.en,
  concept_verify: CONCEPT_VERIFY.en,
  concept_link: CONCEPT_LINK.en,
  concept_team_retry: CONCEPT_TEAM_RETRY.en,
  concept_quick_author: CONCEPT_QUICK_AUTHOR.en,
  concept_closed_author: CONCEPT_CLOSED_AUTHOR.en,
  concept_item_check: CONCEPT_ITEM_CHECK.en,
  concept_depth_author: CONCEPT_DEPTH_AUTHOR.en,
  concept_depth_forms: CONCEPT_DEPTH_FORMS.en,
  concept_kind_forms: CONCEPT_KIND_FORMS.en,
  concept_relearn_author: CONCEPT_RELEARN_AUTHOR.en,
  concept_holdout_author: CONCEPT_HOLDOUT_AUTHOR.en,
  concept_procedure_author: CONCEPT_PROCEDURE_AUTHOR.en,
  concept_revise: CONCEPT_REVISE.en,
  concept_integrator: CONCEPT_INTEGRATOR.en,
  concept_hall_memo: CONCEPT_HALL_MEMO.en,
  concept_attach: CONCEPT_ATTACH.en,
  concept_attach_module: CONCEPT_ATTACH_MODULE.en,
  concept_lead: CONCEPT_LEAD.en,
  concept_brief_design: CONCEPT_BRIEF_DESIGN.en,
  concept_tutor: CONCEPT_TUTOR.en,
  concept_follow_author: CONCEPT_FOLLOW_AUTHOR.en,
  nlm_concept_video: NLM_CONCEPT_VIDEO.en,
  nlm_lecture_brief: NLM_LECTURE_BRIEF.en,
  merkbild_concept: MERKBILD_CONCEPT.en,
};

export function quizPromptsFor(language: string) {
  return language === "english" ? QUIZ_PROMPTS_EN : QUIZ_PROMPTS_DE;
}

export function studentContextFor(language: string) {
  return language === "english" ? STUDENT_CONTEXT_EN : STUDENT_CONTEXT_DE;
}
