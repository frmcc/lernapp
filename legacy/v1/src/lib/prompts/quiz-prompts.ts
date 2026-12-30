// prompts · assembles the quiz prompt pairs into the exports generation and the previews import
/*
 * One file per key sits beside this one (`quiz-<key>.prompt.ts`), each exporting a single
 * `{ de, en }` const whose two literals are the authored text byte for byte. This module
 * rebuilds every export the single quiz prompt module used to have — same names, same key
 * order, same values — and keeps the coverage-ledger helpers below, which were always code
 * and never prompt text. Changing a prompt therefore means editing its pair file, never
 * this one: src/lib/prompts/AGENTS.md › Change a prompt.
 */
import { BLUEPRINT } from "./quiz-blueprint.prompt";
import { CONCEPT_ATTACH } from "./quiz-concept-attach.prompt";
import { CONCEPT_ATTACH_MODULE } from "./quiz-concept-attach-module.prompt";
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
import { CONCEPT_VERIFY } from "./quiz-concept-verify.prompt";
import { NLM_CONCEPT_VIDEO } from "./quiz-nlm-concept-video.prompt";
import { PODCAST } from "./quiz-podcast.prompt";
import { QUIZ_TAG_1 } from "./quiz-tag-1.prompt";
import { QUIZ_TAG_3 } from "./quiz-tag-3.prompt";
import { QUIZ_TAG_7 } from "./quiz-tag-7.prompt";
import { QUIZ_TAG_21 } from "./quiz-tag-21.prompt";
import { QUIZ_TAG_60 } from "./quiz-tag-60.prompt";
import { STUDENT_CONTEXT } from "./quiz-student-context.prompt";
import { TOPIC_SCAN } from "./quiz-topic-scan.prompt";
import { TUTOR_PROMPT_ASSESSMENT } from "./quiz-tutor-prompt-assessment.prompt";
import { TUTOR_PROMPT_QUIZ } from "./quiz-tutor-prompt-quiz.prompt";

export const STUDENT_CONTEXT_DE = STUDENT_CONTEXT.de;

export const QUIZ_PROMPTS_DE = {
  blueprint: BLUEPRINT.de,
  topic_scan: TOPIC_SCAN.de,
  quiz_tag_1: QUIZ_TAG_1.de,
  quiz_tag_3: QUIZ_TAG_3.de,
  quiz_tag_7: QUIZ_TAG_7.de,
  quiz_tag_21: QUIZ_TAG_21.de,
  quiz_tag_60: QUIZ_TAG_60.de,
  tutor_prompt_quiz: TUTOR_PROMPT_QUIZ.de,
  tutor_prompt_assessment: TUTOR_PROMPT_ASSESSMENT.de,
  // Konzept-Lernen (v2, docs/concepts.md): new keys only; v1 keys above stay byte-identical.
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
  // 2026-10-28: the NotebookLM video brief of one T1 concept — no model call, filled by code
  // (src/lib/quiz/concept-nlm-brief.ts › videoBriefFor; not `concept_*`: that prefix needs a flow node).
  nlm_concept_video: NLM_CONCEPT_VIDEO.de,
};

export const PODCAST_PROMPTS_DE: string = PODCAST.de;

export const STUDENT_CONTEXT_EN = STUDENT_CONTEXT.en;

export const QUIZ_PROMPTS_EN: typeof QUIZ_PROMPTS_DE = {
  blueprint: BLUEPRINT.en,
  topic_scan: TOPIC_SCAN.en,
  quiz_tag_1: QUIZ_TAG_1.en,
  quiz_tag_3: QUIZ_TAG_3.en,
  quiz_tag_7: QUIZ_TAG_7.en,
  quiz_tag_21: QUIZ_TAG_21.en,
  quiz_tag_60: QUIZ_TAG_60.en,
  tutor_prompt_quiz: TUTOR_PROMPT_QUIZ.en,
  tutor_prompt_assessment: TUTOR_PROMPT_ASSESSMENT.en,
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
  nlm_concept_video: NLM_CONCEPT_VIDEO.en,
};

export const PODCAST_PROMPTS_EN: typeof PODCAST_PROMPTS_DE = PODCAST.en;

// ── The coverage ledger as its own step (admin grant `ledgerStep`) ──────────
//
// OFF (the default, every account until the owner grants it): nothing here
// runs. The quiz prompts above are used exactly as they are and the quiz agent
// writes the ledger as its fourth output block, as it always has.
//
// ON: `quizPromptWithoutLedger` takes that block back out of the quiz prompt
// and the ledger prompt below writes it instead — from the SAME text. The
// block is not copied here; it is read out of the quiz prompt at module load,
// so the two modes cannot drift into different ledger rules no matter which
// prompt someone edits later.

/** The ledger block a quiz prompt carries, markers included. */
function ledgerBlockOf(prompt: string): string {
  const m = prompt.match(/===COVERAGE_LEDGER_START===[\s\S]*?===COVERAGE_LEDGER_END===/);
  if (!m) throw new Error("quiz prompt carries no ===COVERAGE_LEDGER=== block — the ledger step has nothing to migrate");
  return m[0];
}

/**
 * The quiz prompt as the ledger step needs it: the ledger block removed, and
 * the two rules that name the ledger as the quiz agent's OWN output rewritten.
 * Every other byte is untouched — and OFF is not a transformation at all.
 *
 * Both languages' replacements are applied; only one language's can match. A
 * replacement that stops matching (someone rewords the rule) costs the wording,
 * not the behaviour: the block removal is anchored on the markers, and
 * quiz-stage.ts strips a stray block from the answer regardless.
 */
export function quizPromptWithoutLedger(prompt: string): string {
  return prompt
    .replace(/\n*===COVERAGE_LEDGER_START===[\s\S]*?===COVERAGE_LEDGER_END===/, "")
    .replace(
      "Schreibe KEINE Musterlösungen und KEINE Bewertungsrubriken! Generiere ausschließlich das Quiz und das Coverage Ledger.",
      "Schreibe KEINE Musterlösungen, KEINE Bewertungsrubriken und KEIN Coverage Ledger! Generiere ausschließlich das Quiz — das Coverage Ledger schreibt danach ein eigener Agent aus deinem Output.")
    .replace(
      "Write NO model solutions and NO grading rubrics! Generate exclusively the quiz and the coverage ledger.",
      "Write NO model solutions, NO grading rubrics, and NO coverage ledger! Generate exclusively the quiz — a separate agent writes the coverage ledger afterwards from your output.")
    .replace("2. FÜR ALLE ANDEREN BLÖCKE (METADATA, COVERAGE_LEDGER, SELF_AUDIT):", "2. FÜR ALLE ANDEREN BLÖCKE (METADATA, SELF_AUDIT):")
    .replace("2. FOR ALL OTHER BLOCKS (METADATA, COVERAGE_LEDGER, SELF_AUDIT):", "2. FOR ALL OTHER BLOCKS (METADATA, SELF_AUDIT):");
}

/** Framing for the ledger agent. Everything the ledger CONTAINS comes from the
 *  block appended below this — the only new rules are the ones a standalone
 *  agent needs: who it is, what it is given, and that it continues the previous
 *  ledger instead of starting a new one (the quiz agent had that for free,
 *  since the previous ledger sat in its own context). */
const LEDGER_HEAD_DE = (task: string, perTaskRule: boolean) =>
  `Du bist der Coverage-Ledger-Agent eines automatisierten Spaced-Repetition-Systems. Du erstellst KEIN Quiz und keine Aufgaben. Deine einzige Aufgabe ist ${task} zu dem Quiz, das der Quiz-Agent soeben erzeugt hat.

INPUT:
[Das Modul/Vorlesungsthema, das Intervall, der didaktische Blueprint, das bisherige Coverage Ledger und der vollständige Output des Quiz-Agenten (Quiz-Metadaten, Studenten-Quiz, Self-Audit) werden unten bereitgestellt — sowie, wenn dieser Generierung eine Bewertung vorausging, die Aufgaben-Ergebnisse der letzten Bewertung (Beherrschung je Aufgabe, schwächste zuerst).]

WICHTIGE REGELN:
1. Nutze ausschließlich den Blueprint, das bisherige Coverage Ledger und das neue Quiz. Erfinde keine Aufgaben, keine Blueprint-IDs und keine Inhalte.
2. Schreibe das bisherige Coverage Ledger FORT: übernimm die bestehenden Einträge und aktualisiere sie um das neue Quiz. Gibt es noch kein Ledger, beginne es.
${perTaskRule ? "3. Jede Aufgabe des neuen Quiz muss im Ledger auftauchen, mit derselben Nummerierung wie im Quiz.\n4." : "3."} Ändere das Quiz nicht, wiederhole es nicht und schreibe keine Musterlösungen.

PERFORMANCE-VERLAUF:
Werden Aufgaben-Ergebnisse der letzten Bewertung mitgeliefert, übertrage die Beherrschung in die Einträge der damals geprüften IDs und schreibe sie als kompakte Verlaufszeile fort (z. B. „Ergebnisse: Tag 1 82 % · Tag 3 60 %"): übernimm vorhandene Verlaufszeilen aus dem bisherigen Ledger und hänge den neuen Wert an. Liegt eine ID im Verlauf wiederholt unter etwa 75 %, markiere ihren Eintrag ausdrücklich als „wiederholt schwach" — sie gehört im nächsten Quiz erneut geprüft, transformiert, nie wörtlich. Ohne mitgelieferte Ergebnisse lässt du bestehende Verlaufszeilen unverändert stehen und erfindest keine Werte.

FORMATIERUNGS-REGEL:
Hier SOLLST du Markdown (Rauten für Überschriften, Sterne für Fettdruck, Listen) verwenden! Diesen Block liest nur die nächste KI. Markdown hilft ihr, deine Struktur besser zu verstehen.

OUTPUT:
Gib den Output exakt in der folgenden Struktur aus.
Kein Text außerhalb der markierten Abschnitte.

`;

const LEDGER_HEAD_EN = (task: string, perTaskRule: boolean) =>
  `You are the coverage-ledger agent of an automated spaced-repetition system. You do NOT create a quiz and you do not create tasks. Your only job is ${task} for the quiz the quiz agent has just produced.

INPUT:
[The module/lecture topic, the interval, the didactic blueprint, the coverage ledger so far, and the complete output of the quiz agent (quiz metadata, student quiz, self-audit) are provided below — plus, when a grading preceded this generation, the per-task results of the last assessment (mastery per task, weakest first).]

IMPORTANT RULES:
1. Use exclusively the blueprint, the coverage ledger so far, and the new quiz. Do not invent tasks, blueprint IDs, or content.
2. CONTINUE the existing coverage ledger: carry over its entries and update them with the new quiz. If there is no ledger yet, start it.
${perTaskRule ? "3. Every task of the new quiz must appear in the ledger, with the same numbering as in the quiz.\n4." : "3."} Do not change the quiz, do not repeat it, and do not write answer keys.

PERFORMANCE HISTORY:
When per-task results of the last assessment are provided, carry the mastery into the entries of the IDs tested back then and continue it as a compact history line (e.g. "Results: day 1 82 % · day 3 60 %"): take over existing history lines from the ledger so far and append the new value. If an ID sits repeatedly below roughly 75 % across its history, mark its entry explicitly as "repeatedly weak" — it belongs in the next quiz again, transformed, never verbatim. Without provided results, leave existing history lines unchanged and never invent values.

FORMATTING RULE:
Here you SHOULD use Markdown (hashes for headings, asterisks for bold, lists)! This block is read only by the next AI. Markdown helps it understand your structure better.

OUTPUT:
Output exactly in the following structure.
No text outside the marked sections.

`;

/**
 * `coverage_ledger` documents one quiz of the running spiral (Tag 1/3/7/21);
 * `coverage_ledger_final` is the Tag-60 close-out, which has always had its own
 * shape — a complete coverage list, the spiral's progression, and an avoidance
 * log for FUTURE courses. The per-task rule is only on the first: the Tag-60
 * template has no per-task section to fill.
 */
export const COVERAGE_LEDGER_PROMPTS_DE = {
  coverage_ledger: LEDGER_HEAD_DE("das fortgeschriebene Compact Cumulative Coverage Ledger", true) + ledgerBlockOf(QUIZ_PROMPTS_DE.quiz_tag_1),
  coverage_ledger_final: LEDGER_HEAD_DE("das finale Compact Coverage Ledger nach Tag 60", false) + ledgerBlockOf(QUIZ_PROMPTS_DE.quiz_tag_60),
};

export const COVERAGE_LEDGER_PROMPTS_EN: typeof COVERAGE_LEDGER_PROMPTS_DE = {
  coverage_ledger: LEDGER_HEAD_EN("the updated compact cumulative coverage ledger", true) + ledgerBlockOf(QUIZ_PROMPTS_EN.quiz_tag_1),
  coverage_ledger_final: LEDGER_HEAD_EN("the final compact coverage ledger after day 60", false) + ledgerBlockOf(QUIZ_PROMPTS_EN.quiz_tag_60),
};

export function coverageLedgerPromptsFor(language: string) {
  return language === "english" ? COVERAGE_LEDGER_PROMPTS_EN : COVERAGE_LEDGER_PROMPTS_DE;
}

export function quizPromptsFor(language: string) {
  return language === "english" ? QUIZ_PROMPTS_EN : QUIZ_PROMPTS_DE;
}

export function studentContextFor(language: string) {
  return language === "english" ? STUDENT_CONTEXT_EN : STUDENT_CONTEXT_DE;
}

export function podcastPromptsFor(language: string) {
  return language === "english" ? PODCAST_PROMPTS_EN : PODCAST_PROMPTS_DE;
}
