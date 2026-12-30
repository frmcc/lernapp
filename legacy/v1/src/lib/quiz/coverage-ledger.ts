/**
 * The coverage ledger, as its own generation step.
 *
 * OPT-IN, per user, from /admin (`access.ledgerStep`, default OFF). With the
 * grant off — which is every account until the owner flips it — none of this
 * runs and the quiz agent writes the ledger as its fourth output block, exactly
 * as it always has. Nothing here changes the default pipeline.
 *
 * The ledger is the spiral's memory: which blueprint ID has been tested, at
 * which cognitive level, on which day, what must not be asked again, what the
 * next interval should deepen. Every later quiz is built from it, so it decides
 * what the student sees for the next two months.
 *
 * As the quiz prompt's fourth block, it is written by the same call that has
 * just produced 10–14 tasks under a hard AQU gate. With the grant on it gets its
 * own agent, its own model key (`coverage_ledger`) and its own attention budget,
 * and the quiz agent is left one job.
 *
 * WHAT DOES NOT CHANGE, deliberately: the ledger's rules and its output. The
 * prompt (`coverage_ledger` / `coverage_ledger_final`, assembled in
 * `src/lib/prompts/quiz-prompts.ts`) is
 * composed at module load from the block inside the quiz prompt itself — the
 * text is never copied, so the two modes cannot drift into different ledger
 * rules. What is new is only the framing every standalone agent needs: who it
 * is, what it receives, and that it must CONTINUE the previous ledger rather
 * than start over (which the quiz agent got for free, having the previous
 * ledger in its own context).
 *
 * NO SOURCE MATERIAL. The ledger maps the quiz it was handed onto blueprint IDs;
 * the lecture PDF adds nothing it can use and would make this the third step
 * carrying megabytes (docs/llm-providers.md §6 — only blueprint and quiz
 * genuinely need the file). Blueprint + previous ledger + the new quiz is the
 * complete input.
 */

import { GoogleGenAI } from "@google/genai";
import { coverageLedgerPromptsFor } from "@/lib/prompts/quiz-prompts";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { intervalLabelFor } from "@/lib/reviews/srs";
import type { QuizPart } from "./quiz-stage";

/** The per-step model key. Ledger runs are cheap and machine-facing, so a user
 *  can pin a smaller model here than for the quiz itself — that is precisely
 *  what a separate step buys. */
export const LEDGER_STEP_KEY = "coverage_ledger";

export interface LedgerStageParams {
  ai: GoogleGenAI;
  /** Generation stage of the quiz this ledger documents: 0 = Tag 1 … 4 = Tag 60. */
  level: number;
  language: string;
  subjectMain: string;
  blueprint: string;
  /** The ledger written after the PREVIOUS quiz. "" for a brand-new module. */
  previousLedger: string;
  /** The quiz agent's complete output — metadata, student quiz, self-audit. */
  quizText: string;
  /**
   * Appended to the prompt verbatim. Callers pass the LANGUAGE INSTRUCTION only:
   * chem notation and the student/exam context are rules about how to write
   * TASKS, and this agent writes none — carrying them here would cost tokens on
   * every run to no effect.
   */
  systemSuffix: string;
  /** PASS follow-ups: the per-task mastery digest of the grading that
   *  triggered this generation — the ledger folds it into the tested IDs'
   *  entries as a running history line ("Ergebnisse: Tag 1 82 % · …").
   *  Absent (quiz 1, and every caller predating it) → request byte-identical. */
  performanceDigest?: string;
  stepModel: (step: string) => string;
  progress: (message: string) => void;
  stepLabel: string;
  userId: string;
  onSpend?: (credits: number) => void;
}

export interface LedgerRequest {
  model: string;
  systemInstruction: string;
  parts: QuizPart[];
  stepLabel: string;
}

/**
 * Build the request for one ledger generation. Pure — no I/O, no LLM, so the
 * "same rules, same output" claim is testable without spending a generation
 * (tests/test-coverage-ledger.ts).
 */
export function buildLedgerRequest(
  p: Pick<LedgerStageParams, "level" | "language" | "subjectMain" | "blueprint" | "previousLedger" | "quizText" | "systemSuffix" | "stepModel" | "stepLabel" | "performanceDigest">,
): LedgerRequest {
  const en = p.language === "english";
  const PROMPTS = coverageLedgerPromptsFor(p.language);
  // Tag 60 closes the spiral and has always had its own ledger shape (final
  // coverage list + progression + avoidance log for FUTURE courses). Levels
  // past the table land there too, mirroring buildQuizRequest's own fallback.
  const basePrompt = p.level >= 4 ? PROMPTS.coverage_ledger_final : PROMPTS.coverage_ledger;

  // The digest sits between the previous ledger and the new quiz: it belongs
  // to the PREVIOUS quiz (whose grading produced it), so the reading order is
  // "what stood → how it went → what is asked next".
  const digestBlock = p.performanceDigest ? `\n\n${p.performanceDigest}` : "";
  const contextText = en
    ? `Module/lecture topic:\n${p.subjectMain}\n\nInterval:\n${intervalLabelFor(p.level, p.language)}\n\nBlueprint:\n${p.blueprint}\n\nCoverage ledger so far:\n${p.previousLedger}${digestBlock}\n\nQuiz agent output (the new quiz):\n${p.quizText}`
    : `Modul/Vorlesungsthema:\n${p.subjectMain}\n\nIntervall:\n${intervalLabelFor(p.level, p.language)}\n\nBlueprint:\n${p.blueprint}\n\nBisheriges Coverage Ledger:\n${p.previousLedger}${digestBlock}\n\nOutput des Quiz-Agenten (das neue Quiz):\n${p.quizText}`;

  const runInstruction = en
    ? "Here are the materials. Please carry out your system instructions."
    : "Hier sind die Materialien. Bitte führe deine System-Instruktionen aus.";

  return {
    model: p.stepModel(LEDGER_STEP_KEY),
    systemInstruction: basePrompt + p.systemSuffix,
    parts: [{ text: contextText }, { text: runInstruction }],
    stepLabel: p.stepLabel,
  };
}

/**
 * Generate one coverage ledger.
 *
 * NEVER THROWS. By the time this runs the quiz already exists and has cost a
 * full generation; letting a failed bookkeeping call take that quiz down with it
 * would be the worst trade in the pipeline. A failure returns "" and the caller
 * keeps the previous ledger — exactly what happened before the split when a quiz
 * came back without its ledger block (grading-pipeline.ts only overwrites
 * `coverageLedger` with a non-empty value). NB: quiz-audit WOULD flag the miss,
 * but nothing calls `auditQuiz` in production yet — see its header.
 */
export async function generateCoverageLedger(p: LedgerStageParams): Promise<{ text: string }> {
  const req = buildLedgerRequest(p);
  try {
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
    return { text: res.text || "" };
  } catch (err) {
    console.error(`[coverage-ledger] ${req.stepLabel} failed — the quiz stands, the ledger keeps its previous value:`,
      err instanceof Error ? err.message : err);
    return { text: "" };
  }
}
