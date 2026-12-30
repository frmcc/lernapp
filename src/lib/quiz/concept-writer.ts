/**
 * The Konzept-Lernen question writer on the database (docs/concepts.md §4, §6; design §4.4,
 * §4.5): ONE writer call over a slot plan — the graded batch's stage 4
 * (`src/lib/grading/concept-batch.ts › runConceptBatch`) and the refill run below both use
 * `writeConceptQuestions`. `src/lib/quiz/concept-questions.ts` stays the pure request/parse
 * module (the parse suite imports it without a database); the design named it as the refill's
 * home, this file holds it instead.
 *
 * Dispatch goes only through `src/lib/llm/gemini-retry.ts › generateContentWithRetry`
 * (`liveConceptGenerate`), always with the userId, a cancel check and `onSpend`; a suite
 * injects its own `ConceptGenerate` so a whole run stays offline. Models come from the
 * EXISTING step keys (writer → next_quiz, grader → copruefer), never a pinned lane.
 *
 * The refill is single-flight: `claimRefillJob` answers busy while a concept_questions or
 * concept_grade job of the user is live (heartbeat within 10 minutes) — before any spend.
 *
 * SECTIONS (grep "^// §"): §1 Dispatch and models · §2 The writer call · §3 The refill run
 */
import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { InsufficientCreditsError } from "@/lib/billing/metering";
import { MAX_WRITE_SLOTS, type ConceptMeterLabel } from "@/lib/concepts/concept-contract";
import { conceptRunErrorMessage } from "@/lib/concepts/concept-run-errors";
import { collectDebtSlots, jobIsLive, matchWritten, saveWrittenQuestions, type SavedSlots, type WriterPlan } from "@/lib/concepts/concept-slots";
import { startJobHeartbeat } from "@/lib/jobs/job-heartbeat";
import { makeCancelChecker, PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { withGeminiCliModuleRotation } from "@/lib/llm/gemini-cli-logins";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { resolveStepModels } from "@/lib/llm/model-resolution";
import { modelForStep } from "@/lib/llm/step-models";
import { composeWriterPromptForSlots } from "@/lib/quiz/concept-prompt";
import { parseQuestions, writerUserParts } from "@/lib/quiz/concept-questions";
import type { QuizPart } from "@/lib/quiz/quiz-stage";

// §1 Dispatch and models

/** TokenUsageLog action of every question-writing call (upload call 2, stage 4, refill). */
export const WRITER_METER: ConceptMeterLabel = "concept_questions";

/** The NDJSON events a v2 run streams (`src/lib/jobs/ndjson-stream.ts › NdjsonEvent`, unchanged). */
export type ConceptRunEvent = "job" | "progress" | "done" | "error" | "superseded";
export type ConceptRunSend = (event: ConceptRunEvent, data: Record<string, unknown>) => void;

/** One text-only call: user parts + system instruction (no JSON mode, docs/concepts.md §4). */
export interface ConceptRequest {
  contents: { role: "user"; parts: QuizPart[] }[];
  config: { systemInstruction: string };
}

export interface ConceptCall {
  model: string;
  request: ConceptRequest;
  progress: (message: string) => void;
  stepLabel: ConceptMeterLabel;
  userId: string;
  /** Called with the credits each metered attempt charged. */
  onSpend: (credits: number) => void;
  throwIfCancelled?: () => Promise<void>;
  language: string;
}

/** A model call returning the reply text. Production: `liveConceptGenerate()`; suites fake it. */
export type ConceptGenerate = (call: ConceptCall) => Promise<string>;

/** The production dispatcher: generateContentWithRetry with the userId (Abo gate,
 *  subscriptionOnly, Muse, metering), the cancel check and the run's language. */
export function liveConceptGenerate(): ConceptGenerate {
  let ai: GoogleGenAI | null = null;
  return async (c) => {
    ai ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
    const res = await generateContentWithRetry(ai, c.model, c.request, c.progress, c.stepLabel, c.userId, c.onSpend, {
      throwIfCancelled: c.throwIfCancelled,
      language: c.language,
    });
    return res.text || "";
  };
}

/** The request language as the v2 prompts read it: "english", else German (the default). */
export function conceptLanguage(raw: string | null | undefined): "english" | "german" {
  return (raw ?? "").trim().toLowerCase() === "english" ? "english" : "german";
}

/** The run's models through the EXISTING step keys (docs/concepts.md §4 "Dispatch"). */
export async function conceptStepModels(userId: string): Promise<{ writer: string; grader: string }> {
  const [access, appConfig] = await Promise.all([
    accessForUser(userId),
    prisma.appConfig.findUnique({ where: { userId }, select: { aiModel: true, stepModels: true, modelOverride: true } }),
  ]);
  const { defaultModel, stepModelsJson } = await resolveStepModels(access.selfModels, appConfig);
  return {
    writer: modelForStep(stepModelsJson, "next_quiz", defaultModel),
    grader: modelForStep(stepModelsJson, "copruefer", defaultModel),
  };
}

// §2 The writer call

export interface WriteQuestionsInput {
  userId: string;
  plan: WriterPlan;
  language: string;
  model: string;
  generate: ConceptGenerate;
  progress?: (message: string) => void;
  throwIfCancelled?: () => Promise<void>;
  onSpend?: (credits: number) => void;
  /** The grading batch whose stage 4 this is (logs only). */
  batchId?: string | null;
  now?: Date;
}

export interface WriteQuestionsResult {
  /** False when the plan had no slot: no call was made, nothing spent. */
  called: boolean;
  /** Commit B: saved slots and `missing` (rejected texts + failed writes). */
  saved: SavedSlots;
  warnings: string[];
}

const NOTHING_SAVED: SavedSlots = { saved: 0, duplicate: 0, gone: 0, failed: 0, missing: 0 };

/**
 * One writer call over `plan` (docs/concepts.md §4 "Writer validation"): the system prompt of
 * exactly the plan's Stufen (+ relearn), the ITEM parts, one call metered as
 * concept_questions, then parse + validation against the plan's slots and commit B
 * (`src/lib/concepts/concept-slots.ts › saveWrittenQuestions`: a rejected slot stays question
 * debt and counts toward write backoff). Throws what the call throws (a stop, the Abo gate, no
 * credits): the caller decides what that costs — nothing is saved and no backoff is counted.
 */
export async function writeConceptQuestions(input: WriteQuestionsInput): Promise<WriteQuestionsResult> {
  const { plan, language } = input;
  if (!plan.slots.length) return { called: false, saved: { ...NOTHING_SAVED }, warnings: [] };
  await input.throwIfCancelled?.();
  const raw = await input.generate({
    model: input.model,
    request: {
      contents: [{ role: "user", parts: writerUserParts(plan.lectures, plan.slots, language) }],
      config: { systemInstruction: composeWriterPromptForSlots(language, plan.slots) },
    },
    progress: input.progress ?? (() => {}),
    stepLabel: WRITER_METER,
    userId: input.userId,
    onSpend: input.onSpend ?? (() => {}),
    throwIfCancelled: input.throwIfCancelled,
    language,
  });
  const parsed = parseQuestions(raw, plan.slots);
  if (parsed.debts.length) {
    console.warn(`[concept-writer] ${parsed.debts.length} slot(s) rejected${input.batchId ? ` (batch ${input.batchId})` : ""}: ${parsed.debts.map((d) => `${d.item} ${d.reason}`).join("; ")}`);
  }
  const matched = matchWritten(plan, parsed);
  const saved = await saveWrittenQuestions(input.userId, matched.questions, matched.debts, { batchId: input.batchId ?? null, model: input.model, now: input.now });
  return { called: true, saved, warnings: parsed.warnings };
}

// §3 The refill run

/** The refill's progress steps (1…3); the desk shows the current one under its button. */
export const REFILL_STEPS = {
  de: ["Fragenschuld gesammelt", "Fragen werden geschrieben", "Gespeichert"],
  en: ["Question debt collected", "Writing the questions", "Saved"],
} as const;

/** The job the refill's single-flight keys on (BackgroundJob.type). */
export const REFILL_JOB_TYPE = "concept_questions";

/**
 * Single-flight admission (design §4.4), before any spend: busy while a concept_grade or
 * concept_questions job of the user is live. Otherwise creates the refill's job row and
 * re-checks against a refill that started at the same moment — the older job wins, the
 * younger row is deleted again and answers busy.
 */
export async function claimRefillJob(userId: string, now: Date = new Date()): Promise<{ busy: true } | { busy: false; jobId: string }> {
  const live = (types: string[]) => prisma.backgroundJob.findMany({
    where: { userId, type: { in: types }, status: { in: ["pending", "processing"] } },
    select: { id: true, status: true, updatedAt: true, createdAt: true },
  }).then((jobs) => jobs.filter((j) => jobIsLive(j, now)));
  if ((await live(["concept_grade", REFILL_JOB_TYPE])).length) return { busy: true };
  const job = await prisma.backgroundJob.create({
    data: { type: REFILL_JOB_TYPE, status: "pending", userId, subjectMain: "Konzept-Lernen", subjectSub: "Fragen" },
    select: { id: true, createdAt: true },
  });
  const rivals = (await live([REFILL_JOB_TYPE])).filter((j) => j.id !== job.id
    && (j.createdAt < job.createdAt || (j.createdAt.getTime() === job.createdAt.getTime() && j.id < job.id)));
  if (rivals.length) {
    await prisma.backgroundJob.deleteMany({ where: { id: job.id, userId } }).catch(() => {});
    return { busy: true };
  }
  return { busy: false, jobId: job.id };
}

export interface QuestionRefillParams {
  userId: string;
  /** From `claimRefillJob`: the run owns its lifecycle (processing → done | cancelled | error). */
  jobId: string;
  language?: string;
  /** NDJSON events: job, progress{step,message}, done{success,message}, error{message,cancelled?,code?}. */
  send?: ConceptRunSend;
  generate?: ConceptGenerate;
  /** Defaults to the job's stop flag (`src/lib/jobs/pipeline-cancel.ts › makeCancelChecker`). */
  throwIfCancelled?: () => Promise<void>;
  now?: Date;
}

export interface QuestionRefillResult {
  status: "done" | "cancelled" | "error";
  called: boolean;
  saved: number;
  missing: number;
  message: string;
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The refill's done text: what was written, what is still missing or paused. */
export function refillDoneMessage(language: string, n: { saved: number; missing: number; backoff: number; called: boolean }): string {
  const en = language === "english";
  const head = !n.called
    ? (en ? "No question is missing right now" : "Gerade fehlt keine Frage")
    : en ? `${count(n.saved, "question", "questions")} written` : `${count(n.saved, "Frage", "Fragen")} geschrieben`;
  const missing = n.missing ? (en ? ` · ${n.missing} could not be created` : ` · ${n.missing} ${n.missing === 1 ? "konnte" : "konnten"} nicht erstellt werden`) : "";
  const paused = n.backoff
    ? (en ? ` · ${count(n.backoff, "concept", "concepts")} paused for 24 h after two failed attempts` : ` · ${count(n.backoff, "Konzept pausiert", "Konzepte pausieren")} 24 h nach zwei Fehlversuchen`)
    : "";
  return `${head}${missing}${paused}`;
}

/**
 * One refill run (design §4.4): every question debt outside write backoff, up to
 * MAX_WRITE_SLOTS slots, in ONE writer call inside one login rotation. Never throws: a stop
 * ends cancelled, a failure (Abo gate, no credits, a failed call) ends in error with nothing
 * saved; slots the writer's text failed validation for stay debt (write backoff counts them).
 * Uploads and refills are never refunded (docs/concepts.md §6).
 */
export function runQuestionRefill(p: QuestionRefillParams): Promise<QuestionRefillResult> {
  return withGeminiCliModuleRotation(() => refill(p));
}

async function refill(p: QuestionRefillParams): Promise<QuestionRefillResult> {
  const { userId, jobId } = p;
  const language = conceptLanguage(p.language);
  const en = language === "english";
  const steps = en ? REFILL_STEPS.en : REFILL_STEPS.de;
  const send: ConceptRunSend = p.send ?? (() => {});
  const progress = (step: number, message: string) => send("progress", { step, message });
  const throwIfCancelled = p.throwIfCancelled ?? makeCancelChecker(jobId, language);
  const touchJob = (data: Record<string, unknown>) => prisma.backgroundJob.update({ where: { id: jobId }, data })
    .then(() => {}, (e) => console.error(`[concept-writer] refill job ${jobId} not updated:`, e));
  const stopHeartbeat = startJobHeartbeat(jobId);
  // What the writer call charged: an error may say "nothing was charged" only at zero.
  let spent = 0;
  send("job", { jobId });
  try {
    await touchJob({ status: "processing" });
    const models = await conceptStepModels(userId);
    const plan = await collectDebtSlots(userId, { maxSlots: MAX_WRITE_SLOTS, now: p.now });
    progress(1, steps[0]);
    await throwIfCancelled();
    if (plan.slots.length) progress(2, steps[1]);
    const written = await writeConceptQuestions({
      userId, plan, language, model: models.writer, generate: p.generate ?? liveConceptGenerate(),
      progress: (m) => progress(2, m), throwIfCancelled, onSpend: (credits) => { spent += credits; }, now: p.now,
    });
    progress(3, steps[2]);
    const message = refillDoneMessage(language, { saved: written.saved.saved, missing: written.saved.missing, backoff: plan.skipped.backoff, called: written.called });
    await touchJob({ status: "done", completedAt: new Date() });
    send("done", { success: true, message });
    return { status: "done", called: written.called, saved: written.saved.saved, missing: written.saved.missing, message };
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    if (error instanceof PipelineCancelledError) {
      await touchJob({ status: "cancelled", error: error.message, completedAt: new Date() });
      send("error", { message: error.message, cancelled: true });
      return { status: "cancelled", called: false, saved: 0, missing: 0, message: error.message };
    }
    console.error("[concept-writer] refill failed — the debt stays for the next run:", error);
    await touchJob({ status: "error", error: error.message, completedAt: new Date() });
    if (error instanceof InsufficientCreditsError) {
      const message = en
        ? "Out of credits — the questions were not written. Please top up your balance."
        : "Credits aufgebraucht — die Fragen wurden nicht geschrieben. Bitte lade dein Guthaben auf.";
      send("error", { code: "insufficient_credits", message });
      return { status: "error", called: false, saved: 0, missing: 0, message };
    }
    // The job row keeps the raw error; the student reads a short sentence, never a provider's text.
    const message = conceptRunErrorMessage("refill", language, error, spent === 0 ? "none" : "unknown");
    send("error", { message });
    return { status: "error", called: false, saved: 0, missing: 0, message };
  } finally {
    stopHeartbeat();
  }
}
