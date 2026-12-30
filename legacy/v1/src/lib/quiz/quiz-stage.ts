/**
 * The quiz-generation stage, behind one signature.
 *
 * Two call sites generate a quiz from the same inputs with the same prompt
 * stack, and until now each built the request itself:
 *   • `quiz-generator.ts`   — Quiz 1 (Tag 1) at module creation
 *   • `grading-pipeline.ts` — the PASS follow-up for levels 1–4 (Tag 3/7/21/60)
 * They differ only in which prompt constant, which per-step model key, which
 * progress step and which step label they use. Everything else — the four-field
 * context block, the parts order, the system-instruction composition — was
 * duplicated, and Quiz 1 is simply the same call with an empty previous quiz
 * and an empty ledger.
 *
 * Unifying the two sites means a change to how a quiz is requested — the context
 * block, the parts order, the composed system instruction — is made once, here,
 * and both sites get it.
 *
 * `buildQuizRequest` is pure and exported precisely so the request can be pinned
 * without an LLM call (see tests/test-quiz-stage.ts, which still compares
 * every string against the pre-refactor literals).
 *
 * ONE CALL, OR TWO WITH `ledgerStep`. The admin grant `access.ledgerStep`
 * (default OFF) moves the coverage ledger out of the quiz prompt into its own
 * agent (src/lib/quiz/coverage-ledger.ts):
 *   OFF — one call. The prompt constant is used untouched and its fourth output
 *         block is the ledger, exactly as before the option existed.
 *   ON  — two calls. `quizPromptWithoutLedger` takes the block out of the quiz
 *         prompt, the ledger agent writes it from the same text, and the block
 *         is appended back where the quiz agent used to put it.
 * Either way the returned document has the same four blocks, so both call sites
 * keep extracting the ledger with the same `extractSection(…COVERAGE_LEDGER…)`
 * they always used and everything downstream (quiz-audit, the next quiz's
 * "previous quiz agent output" context, the revisit snapshot) is unaffected.
 * The ledger call sits HERE rather than at the two sites for the same reason
 * the request builder does: two copies would drift.
 */

import { GoogleGenAI } from "@google/genai";
import { quizPromptsFor, quizPromptWithoutLedger } from "@/lib/prompts/quiz-prompts";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { generateCoverageLedger } from "./coverage-ledger";
import { generateQuizEnsemble } from "./quiz-generators5";

export type QuizPart =
  | { text: string }
  | { inlineData: { data: string; mimeType: string } }
  | { fileData: { fileUri: string; mimeType: string } };

/**
 * Prompt constant per generation stage. Mirrors the former `promptsMapping`
 * array the grading pipeline used, index for index — stage 0 is Quiz 1, which that site
 * never reaches but quiz-generator always does.
 */
const QUIZ_PROMPT_KEYS = ["quiz_tag_1", "quiz_tag_3", "quiz_tag_7", "quiz_tag_21", "quiz_tag_60"] as const;

export interface QuizStageParams {
  ai: GoogleGenAI;
  /** Generation stage: 0 = Quiz 1 (Tag 1), 1–4 = the PASS follow-ups. */
  level: number;
  language: string;
  subjectMain: string;
  blueprint: string;
  /** The quiz the student just answered. "" at level 0 — there is none yet. */
  previousQuizText: string;
  /** "" at level 0. */
  coverageLedger: string;
  /** Source material INCLUDING the file bytes — a quiz is one of only two
   *  steps that genuinely needs them (docs/llm-providers.md §6). */
  sourceParts: QuizPart[];
  /**
   * Appended to the prompt constant verbatim: today's callers pass
   * `chemGeneration + STUDENT_CONTEXT + languageInstruction`. Taken as one
   * opaque string rather than three so the composed system instruction is
   * byte-identical to what each site sent before.
   */
  systemSuffix: string;
  /**
   * `access.ledgerStep` — the admin grant that moves the coverage ledger out of
   * this call and into its own (default false, i.e. the quiz prompt keeps its
   * ledger block).
   */
  ledgerStep: boolean;
  /**
   * `access.generators5` — the admin grant for ensemble generation (default
   * false): an architect plans every task, then up to five authors write two
   * each, sequentially, and code assembles (src/lib/quiz/quiz-generators5.ts).
   * The ledger is ALWAYS its own call in ensemble mode — the authors never
   * write the ledger block, because five part-ledgers cannot be merged.
   * ANY ensemble failure falls back to the one-shot call below, so with this
   * flag on the quiz can be slower but never fails for a new reason.
   */
  generators5?: boolean;
  /**
   * The suffix for the LEDGER call — the language instruction alone. Kept
   * separate from `systemSuffix` because the ledger agent writes no tasks:
   * chem notation and the student/exam context would be paid for on every run
   * and used by nothing (see coverage-ledger.ts). Unused when `ledgerStep` is
   * false.
   */
  ledgerSuffix: string;
  stepModel: (step: string) => string;
  /** PASS follow-ups only: per-task mastery digest of the grading that
   *  triggered this generation — how well each task of the JUST-graded quiz
   *  was answered, weakest first, with a short usage note. Built by
   *  grading-pipeline (buildPerformanceDigest), bilingual, self-describing.
   *  Absent (quiz 1, and every caller predating it) → the request is
   *  byte-identical to before. */
  performanceDigest?: string;
  /** Bound by the caller to its own progress step number. */
  progress: (message: string) => void;
  /** The debug panel's stop button — called before each generation call this
   *  stage makes (each ensemble call, and the one-shot). Optional; absent =
   *  no-op, byte-identical behaviour (src/lib/jobs/pipeline-cancel.ts). */
  throwIfCancelled?: () => Promise<void>;
  /** Label for logs, metering and the task tray. */
  stepLabel: string;
  userId: string;
  onSpend?: (credits: number) => void;
}

export interface QuizStageResult {
  /** The full marker document — four blocks, ledger included, in both modes. */
  text: string;
  /** The quiz agent's own output. Identical to `text` with `ledgerStep` off. */
  quizText: string;
  /** The ledger the LEDGER STEP wrote, `===COVERAGE_LEDGER_START===`…`_END===`.
   *  "" when the step is off (the ledger is inside `quizText` then) or when the
   *  call failed — the quiz still stands (see generateCoverageLedger). */
  ledgerText: string;
}

export interface QuizRequest {
  model: string;
  systemInstruction: string;
  parts: QuizPart[];
  stepLabel: string;
}

/**
 * Build the request for one quiz generation. Pure — no I/O, no LLM.
 *
 * The per-step model key stays split between the two sites' historical keys
 * ("quiz" for Quiz 1, "next_quiz" for the follow-ups) because users have those
 * keys pinned in `AppConfig.stepModels`; collapsing them would silently retarget
 * a saved per-step model choice.
 */
export function buildQuizRequest(
  p: Pick<QuizStageParams, "level" | "language" | "subjectMain" | "blueprint" | "previousQuizText" | "coverageLedger" | "sourceParts" | "systemSuffix" | "stepModel" | "stepLabel" | "performanceDigest"> & { ledgerStep?: boolean },
): QuizRequest {
  const en = p.language === "english";
  const PROMPTS = quizPromptsFor(p.language);
  // Mirrors the old `promptsMapping[generationStage] || QUIZ_PROMPTS.quiz_tag_60`
  // fallback, including for an out-of-range stage.
  const promptKey = QUIZ_PROMPT_KEYS[p.level];
  const promptConstant = promptKey ? PROMPTS[promptKey] : PROMPTS.quiz_tag_60;
  // With the ledger step granted, the block leaves this prompt and the ledger
  // agent writes it instead. Without it, the constant is used untouched.
  const basePrompt = p.ledgerStep ? quizPromptWithoutLedger(promptConstant) : promptConstant;

  const contextText = en
    ? `Module/lecture topic:\n${p.subjectMain}\n\nBlueprint:\n${p.blueprint}\n\nPrevious quiz agent output:\n${p.previousQuizText}\n\nCoverage ledger so far:\n${p.coverageLedger}`
    : `Modul/Vorlesungsthema:\n${p.subjectMain}\n\nBlueprint:\n${p.blueprint}\n\nVorheriger Quiz-Agent-Output:\n${p.previousQuizText}\n\nBisheriges Coverage Ledger:\n${p.coverageLedger}`;

  const runInstruction = en
    ? "Here are the materials. Please carry out your system instructions."
    : "Hier sind die Materialien. Bitte führe deine System-Instruktionen aus.";

  return {
    model: p.stepModel(p.level === 0 ? "quiz" : "next_quiz"),
    systemInstruction: basePrompt + p.systemSuffix,
    parts: [
      ...p.sourceParts,
      { text: contextText },
      ...(p.performanceDigest ? [{ text: p.performanceDigest }] : []),
      { text: runInstruction },
    ],
    stepLabel: p.stepLabel,
  };
}

/** A ledger block the QUIZ agent emitted anyway, against its instructions.
 *  It has to go before the real one is appended: `extractSection` takes the
 *  FIRST match, so a leftover block would shadow the ledger agent's output and
 *  the split would silently have changed nothing. Same tolerance as
 *  markers.ts — `={3,}` and stray whitespace. */
const STRAY_LEDGER_RE = /\n*={3,}\s*COVERAGE_LEDGER_START\s*={3,}[\s\S]*?={3,}\s*COVERAGE_LEDGER_END\s*={3,}/gi;

/**
 * The document the callers store and every later step re-reads: the quiz
 * agent's blocks, then the ledger block in the position the quiz agent used to
 * write it itself. Pure, so the "nothing downstream can tell the difference"
 * claim is testable (tests/test-coverage-ledger.ts).
 *
 * An empty ledger returns the quiz untouched — including any stray block, which
 * is then the only ledger there is.
 */
export function assembleQuizDocument(quizText: string, ledgerText: string): string {
  const ledger = ledgerText.trim();
  if (!ledger) return quizText;
  return `${quizText.replace(STRAY_LEDGER_RE, "").trimEnd()}\n\n${ledger}`;
}

/**
 * Generate one quiz — and, with `ledgerStep` granted, its coverage ledger
 * afterwards, in that order, because the ledger documents the quiz that has
 * just been written.
 *
 * Still ONE awaited unit for the callers: the grading pipeline starts this
 * concurrently with its NotebookLM call and awaits both together, and that
 * parallelism is unaffected by what happens inside.
 *
 * An empty quiz short-circuits: both callers throw on it (a module with no quiz
 * is unusable and nothing is persisted), so spending a ledger call to document
 * nothing would only cost credits on the way to that error.
 *
 * Credit admission (`assertCredits`) stays with the callers — both check it at
 * their own stage boundaries, and adding a check here would bill-gate a step
 * that currently is not gated.
 */
export async function generateQuizStage(p: QuizStageParams): Promise<QuizStageResult> {
  // ── Ensemble path (generators5 grant) ──
  // Architect → authors → code assembly, then the ledger agent over the
  // assembled quiz — the same generateCoverageLedger the ledgerStep path uses,
  // and here unconditionally (the authors are told not to write ledger blocks;
  // quizPromptWithoutLedger strips the spec from their base prompt).
  // A null from the ensemble means "fall through": everything below runs
  // exactly as if the grant were off.
  if (p.generators5) {
    const ensembleQuiz = await generateQuizEnsemble({
      level: p.level,
      language: p.language,
      subjectMain: p.subjectMain,
      blueprint: p.blueprint,
      previousQuizText: p.previousQuizText,
      coverageLedger: p.coverageLedger,
      sourceParts: p.sourceParts,
      systemSuffix: p.systemSuffix,
      performanceDigest: p.performanceDigest,
      progress: p.progress,
      call: async ({ systemInstruction, parts, stepLabel, modelKey }) => {
        // Before each sequential ensemble call — the most responsive stop
        // point this stage has. generateQuizEnsemble rethrows the cancel
        // error instead of treating it as a fall-back-to-one-shot failure.
        await p.throwIfCancelled?.();
        const res = await generateContentWithRetry(
          p.ai,
          p.stepModel(modelKey),
          { contents: [{ role: "user", parts }], config: { systemInstruction } },
          p.progress,
          `${p.stepLabel} · ${stepLabel}`,
          p.userId,
          p.onSpend,
          { language: p.language },
        );
        return res.text || "";
      },
    });
    if (ensembleQuiz) {
      const ledger = await generateCoverageLedger({
        ai: p.ai,
        level: p.level,
        language: p.language,
        subjectMain: p.subjectMain,
        blueprint: p.blueprint,
        previousLedger: p.coverageLedger,
        performanceDigest: p.performanceDigest,
        quizText: ensembleQuiz,
        systemSuffix: p.ledgerSuffix,
        stepModel: p.stepModel,
        progress: p.progress,
        stepLabel: `${p.stepLabel} · Coverage Ledger`,
        userId: p.userId,
        onSpend: p.onSpend,
      });
      const ledgerText = ledger.text.trim();
      return { text: assembleQuizDocument(ensembleQuiz, ledgerText), quizText: ensembleQuiz, ledgerText };
    }
    // fell through: the one-shot below is the fallback, byte-identical to the
    // grant being off.
  }

  await p.throwIfCancelled?.();
  const req = buildQuizRequest(p);
  const res = await generateContentWithRetry(
    p.ai,
    req.model,
    { contents: [{ role: "user", parts: req.parts }], config: { systemInstruction: req.systemInstruction } },
    p.progress,
    req.stepLabel,
    p.userId,
    p.onSpend,
    { language: p.language },
  );
  const quizText = res.text || "";
  // Grant off (the default): the quiz agent's document already carries the
  // ledger — hand it back exactly as it came, one call, as it always was.
  if (!p.ledgerStep || !quizText.trim()) return { text: quizText, quizText, ledgerText: "" };

  const ledger = await generateCoverageLedger({
    ai: p.ai,
    level: p.level,
    language: p.language,
    subjectMain: p.subjectMain,
    blueprint: p.blueprint,
    previousLedger: p.coverageLedger,
    performanceDigest: p.performanceDigest,
    quizText,
    systemSuffix: p.ledgerSuffix,
    stepModel: p.stepModel,
    progress: p.progress,
    stepLabel: `${p.stepLabel} · Coverage Ledger`,
    userId: p.userId,
    onSpend: p.onSpend,
  });
  // A failed ledger call hands back exactly what the quiz agent said, stray
  // block and all: something beats nothing there, and the caller already treats
  // an empty ledger as "keep the previous one".
  const ledgerText = ledger.text.trim();
  return { text: assembleQuizDocument(quizText, ledgerText), quizText, ledgerText };
}
