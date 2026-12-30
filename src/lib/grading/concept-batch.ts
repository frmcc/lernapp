/**
 * One graded Konzept-Lernen batch (docs/concepts.md §6 "Batch"; design §4.3): claim → grader
 * call → parse → commit A → writer call → commit B, streamed as v1's NDJSON events with the
 * steps of `src/lib/concepts/concept-contract.ts › CONCEPT_GRADE_STEPS` (done = 6).
 *
 * Two commit points (the recorded R12 deviation). Before commit A only the claim exists: a
 * stop or failure releases it; the run's persisted `spent` is refunded
 * (`src/lib/billing/metering.ts › refundCredits`, action concept_grade_refund) only when the
 * run ends in an error with zero grades persisted — the grader reply still unreadable after
 * its ONE format-reminder retry, every judged answer released or its lecture deleted, any
 * other failure after a metered call — never on a stop. After commit A the run ALWAYS ends
 * with `done`: no credits, a stop, the Abo gate or a failed writer call only leave question
 * debt (ConceptBatch.missing), which repair and refill heal. Call budget (root rule 7): the
 * grader, +1 only on that retry, then one writer call when any slot needs a question.
 *
 * The ConceptBatch id IS the BackgroundJob id, so the tray's stop button and the heartbeat
 * sweeps (`src/lib/concepts/concept-sweeps.ts`) work unchanged. The job row exists before
 * the claim: a claim whose job is not live is released by the next deck read.
 *
 * SECTIONS (grep "^// §"): §1 Request validation · §2 The grader request · §3 The batch run
 */
import { prisma } from "@/lib/db";
import { assertCredits, InsufficientCreditsError, refundCredits } from "@/lib/billing/metering";
import { chemEnabledForUser } from "@/lib/access/chem-access";
import { MAX_BATCH_IMAGES, MAX_BATCH_QUESTIONS, conceptGradeSteps } from "@/lib/concepts/concept-contract";
import { commitGrades, gradePushBody, type BatchSketch, type CommitGradesResult, type GradeEntry } from "@/lib/concepts/concept-commit";
import { claimQuestions, releaseClaims, type ClaimResult } from "@/lib/concepts/concept-grades";
import { conceptRunErrorMessage } from "@/lib/concepts/concept-run-errors";
import { collectWriterSlots, type WriterPlan } from "@/lib/concepts/concept-slots";
import { GRADE_REFUND_ACTION } from "@/lib/concepts/concept-sweeps";
import { composeGraderPrompt, GRADER_METER, graderUserParts, parseGraderReply, type GraderItem } from "@/lib/grading/concept-grader";
import { startJobHeartbeat } from "@/lib/jobs/job-heartbeat";
import { makeCancelChecker, PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { withGeminiCliModuleRotation } from "@/lib/llm/gemini-cli-logins";
import { sendPushNotification } from "@/lib/platform/push";
import {
  conceptLanguage, conceptStepModels, liveConceptGenerate, writeConceptQuestions,
  type ConceptGenerate, type ConceptRunSend,
} from "@/lib/quiz/concept-writer";
import type { WriterLecture } from "@/lib/quiz/concept-questions";
import type { QuizPart } from "@/lib/quiz/quiz-stage";

// §1 Request validation

/** Caps copied from v1's grade route (removed 2026-11-29; answer text, images); the image
 *  count, `src/lib/concepts/concept-contract.ts › MAX_BATCH_IMAGES`, is shared with the client. */
export const MAX_ANSWER_CHARS = 40_000;
export const MAX_ANSWERS_TOTAL_CHARS = 400_000;
export const MAX_IMAGE_B64_CHARS = 3_000_000;
export const MAX_IMAGES_TOTAL_B64_CHARS = 16_000_000;
const ALLOWED_IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);
const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
/** BackgroundJob.subjectMain of a batch: its modules, joined, at most this long. */
export const JOB_SUBJECT_MAX = 120;

export interface BatchAnswer {
  questionId: string;
  /** The composed answer (typed text + scribble note), as graded. */
  text: string;
}

/** One image of an answer: bare base64 with its mime type. */
export interface BatchImage {
  questionId: string;
  label: string;
  data: string;
  mimeType: string;
}

export interface GradeRequestInput {
  answers: BatchAnswer[];
  images: BatchImage[];
  language: "english" | "german";
}

export type GradeRequestCheck = { ok: true; value: GradeRequestInput } | { ok: false; status: 400 | 413; error: string };

/**
 * Validates a POST /api/concepts/grade body (`ConceptGradeRequest`) before any stream opens:
 * 1…MAX_BATCH_QUESTIONS answers with a question id each (a repeated id keeps the first), at
 * most 40,000 characters per answer and 400,000 together (413); at most MAX_BATCH_IMAGES
 * images, each a data URL or bare base64 PNG/JPEG/WebP of at most 3,000,000 base64
 * characters and 16,000,000 together (413), each belonging to an answered question. An
 * answer with neither text nor image is dropped (an unanswered question is never graded).
 */
export function normalizeGradeRequest(body: unknown): GradeRequestCheck {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const rawAnswers = b.answers;
  if (!Array.isArray(rawAnswers) || rawAnswers.length === 0) return { ok: false, status: 400, error: "Answers are required" };
  if (rawAnswers.length > MAX_BATCH_QUESTIONS) return { ok: false, status: 400, error: `At most ${MAX_BATCH_QUESTIONS} answers per batch` };
  const answers: BatchAnswer[] = [];
  let total = 0;
  for (const raw of rawAnswers) {
    const a = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const questionId = typeof a.questionId === "string" ? a.questionId.trim() : "";
    const text = typeof a.text === "string" ? a.text : a.text === undefined ? "" : null;
    if (!ID_RE.test(questionId) || text === null) return { ok: false, status: 400, error: "Invalid answer entry" };
    if (text.length > MAX_ANSWER_CHARS || (total += text.length) > MAX_ANSWERS_TOTAL_CHARS) return { ok: false, status: 413, error: "Answer too long" };
    if (!answers.some((x) => x.questionId === questionId)) answers.push({ questionId, text });
  }
  const rawImages = b.sketches ?? [];
  if (!Array.isArray(rawImages) || rawImages.length > MAX_BATCH_IMAGES) return { ok: false, status: 400, error: "Invalid sketches payload" };
  const images: BatchImage[] = [];
  let imageChars = 0;
  for (const raw of rawImages) {
    const s = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const questionId = typeof s.questionId === "string" ? s.questionId.trim() : "";
    const label = typeof s.label === "string" ? s.label.trim().slice(0, 80) : "";
    const image = typeof s.image === "string" ? s.image : "";
    const dataUrl = image.match(/^data:([a-z0-9./+-]+);base64,(.+)$/i);
    const mimeType = dataUrl ? dataUrl[1].toLowerCase() : "image/png";
    const data = dataUrl ? dataUrl[2] : image;
    if (!label || !data || !answers.some((x) => x.questionId === questionId) || !ALLOWED_IMAGE_MIMES.has(mimeType) || !/^[A-Za-z0-9+/=\s]+$/.test(data)) {
      return { ok: false, status: 400, error: "Invalid sketch entry (label/image)" };
    }
    if (data.length > MAX_IMAGE_B64_CHARS || (imageChars += data.length) > MAX_IMAGES_TOTAL_B64_CHARS) return { ok: false, status: 413, error: "Sketch images too large" };
    images.push({ questionId, label, data: data.replace(/\s+/g, ""), mimeType });
  }
  const answered = answers.filter((a) => a.text.trim() || images.some((i) => i.questionId === a.questionId));
  if (!answered.length) return { ok: false, status: 400, error: "Answers are required" };
  return { ok: true, value: { answers: answered, images, language: conceptLanguage(typeof b.language === "string" ? b.language : null) } };
}

/** The modules of the user's requested questions, in request order (empty: none is theirs). */
export async function batchModules(userId: string, questionIds: readonly string[]): Promise<string[]> {
  if (!questionIds.length) return [];
  const rows = await prisma.conceptQuestion.findMany({
    where: { userId, id: { in: [...questionIds] } },
    select: { id: true, concept: { select: { subjectMain: true } } },
  });
  const byId = new Map(rows.map((r) => [r.id, r.concept.subjectMain]));
  return [...new Set(questionIds.flatMap((id) => (byId.has(id) ? [byId.get(id) as string] : [])))];
}

/** "Statistik II · Methoden" as BackgroundJob.subjectMain, at most JOB_SUBJECT_MAX characters. */
export function jobSubject(modules: readonly string[]): string {
  const joined = modules.join(" · ") || "Konzept-Lernen";
  return joined.length > JOB_SUBJECT_MAX ? `${joined.slice(0, JOB_SUBJECT_MAX - 1)}…` : joined;
}

// §2 The grader request

/** The one format reminder a grader retry adds (failure path only). */
const GRADER_FORMAT_REMINDER = {
  de: "FORMAT: Deine letzte Antwort enthielt keinen lesbaren ASSESSMENT-Block. Antworte noch einmal, ausschließlich im geforderten Format: je Q genau ein ===ASSESSMENT_START=== … ===ASSESSMENT_END===-Block mit Q, MASTERY, CORE_GAP, PROBLEM, ALSO, NEXT_FOCUS und FEEDBACK, danach ein ===BATCH_SUMMARY_START=== … ===BATCH_SUMMARY_END===-Block.",
  en: "FORMAT: Your last reply contained no readable ASSESSMENT block. Answer again, strictly in the required format: exactly one ===ASSESSMENT_START=== … ===ASSESSMENT_END=== block per Q with Q, MASTERY, CORE_GAP, PROBLEM, ALSO, NEXT_FOCUS and FEEDBACK, then one ===BATCH_SUMMARY_START=== … ===BATCH_SUMMARY_END=== block.",
} as const;

interface GraderRequest {
  parts: QuizPart[];
  system: string;
  /** Q1… → question id. */
  idOf: Map<string, string>;
  answerOf: Map<string, string>;
}

/**
 * The grader's input for the claimed questions (Q1… in claim order): LECTURE blocks L1…, one
 * ANSWER_ITEM per question with its card, plan line, EXPECTED and ride-along short cards, each
 * answer's images right after it, captioned with the label the answer text points at
 * ("Q3 — Skizze 1"). System prompt: concept_grade + notation (chem or maths) + psych didactics
 * + concept_language.
 */
async function graderRequest(userId: string, claim: ClaimResult, input: GradeRequestInput): Promise<GraderRequest> {
  const lectureKey = new Map(claim.lectures.map((l, i) => [l.id, `L${i + 1}`]));
  const lectures: WriterLecture[] = claim.lectures.map((l) => ({ id: lectureKey.get(l.id) as string, title: l.title, summary: l.summary, notation: l.notation }));
  const text = new Map(input.answers.map((a) => [a.questionId, a.text]));
  const idOf = new Map<string, string>();
  const answerOf = new Map<string, string>();
  const items: GraderItem[] = claim.questions.map((q, i) => {
    const key = `Q${i + 1}`;
    idOf.set(key, q.id);
    answerOf.set(q.id, text.get(q.id) ?? "");
    return {
      q: key, conceptName: q.concept.name, lectureId: lectureKey.get(q.concept.lectureId) ?? "L1", stufe: q.level, kind: q.kind,
      operation: q.operation, card: q.concept.card, question: q.text, expected: q.expected,
      alsoCards: q.also.map((a) => ({ handle: a.handle, name: a.name, card: a.card })), answer: text.get(q.id) ?? "",
      images: input.images.filter((img) => img.questionId === q.id).map((img) => ({ label: img.label, data: img.data, mimeType: img.mimeType })),
    };
  });
  // graderUserParts numbers each caption ("<label> <n>"); the client's labels are numbered already.
  const captions = new Map<string, string>(items.flatMap((it) => (it.images ?? []).map((img, i): [string, string] => [`${it.q} — ${img.label} ${i + 1}`, `${it.q} — ${img.label}`])));
  const parts = graderUserParts(lectures, items, input.language).map((part) =>
    "text" in part && captions.has(part.text) ? { text: captions.get(part.text) as string } : part);
  const [chem, cfg] = await Promise.all([
    chemEnabledForUser(userId),
    prisma.appConfig.findUnique({ where: { userId }, select: { studyProfile: true } }),
  ]);
  const system = composeGraderPrompt(input.language, { chem, psych: !chem && cfg?.studyProfile === "psych" });
  return { parts, system, idOf, answerOf };
}

/** ASSESSMENT blocks that matched a Q (scored or "MASTERY: -"): zero = unreadable reply. */
function assessedBlocks(parsed: ReturnType<typeof parseGraderReply>): number {
  return parsed.graded.length + parsed.released.filter((r) => r.reason !== "no assessment block").length;
}

/** An ending whose message is already written for the student — sent as it is, unlike a
 *  provider's raw error, which `fail` replaces with `conceptRunErrorMessage`. */
class BatchNotice extends Error {}

class UnreadableGraderReplyError extends BatchNotice {
  constructor(en: boolean) {
    super(en
      ? "The examiner returned no readable assessment — the questions stay due."
      : "Der Prüfer hat keine lesbare Bewertung geliefert — die Fragen bleiben fällig.");
    this.name = "UnreadableGraderReplyError";
  }
}

// §3 The batch run

export interface ConceptBatchParams {
  userId: string;
  /** From `normalizeGradeRequest`. */
  request: GradeRequestInput;
  /** NDJSON events: job, progress{step,message}, then done | superseded | error{message,cancelled?,code?}. */
  send?: ConceptRunSend;
  generate?: ConceptGenerate;
  /** The stop check for the batch's job id (default `makeCancelChecker`: the tray's flag). */
  cancelCheck?: (jobId: string) => () => Promise<void>;
  /** The route's `batchModules` read; read here when absent. */
  modules?: string[];
  now?: Date;
}

export interface ConceptBatchResult {
  status: "done" | "superseded" | "cancelled" | "error";
  batchId: string | null;
  message: string;
  graded: number;
  voided: number;
  released: number;
  missing: number;
  refunded: number;
  /** Model calls made (grader, its retry, writer). */
  calls: number;
}

/** The done text: the push body, then what was not assessed, replaced or is still missing. */
export function batchDoneMessage(language: string, r: Pick<CommitGradesResult, "graded" | "voided" | "released" | "tally">, missing: number): string {
  const en = language === "english";
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  let text = gradePushBody(language, r);
  if (r.released) text += en ? ` · ${n(r.released, "answer", "answers")} not assessed — still due` : ` · ${n(r.released, "Antwort", "Antworten")} nicht bewertet — ${r.released === 1 ? "bleibt" : "bleiben"} fällig`;
  if (r.voided) text += en ? ` · ${n(r.voided, "flawed question", "flawed questions")} replaced` : ` · ${n(r.voided, "fehlerhafte Frage", "fehlerhafte Fragen")} ersetzt`;
  if (missing) text += en ? ` · ${n(missing, "question", "questions")} still missing` : ` · ${n(missing, "Frage fehlt", "Fragen fehlen")} noch`;
  return text;
}

/**
 * One graded batch, one turn of the login rotation. Never throws: every ending is an event
 * and a result. Creates the ConceptBatch row and its BackgroundJob{id: batch id,
 * type concept_grade, subjectMain = the modules, subjectSub "Bewertung", itemId = batch id},
 * sends `job`, beats the heartbeat for the whole run and persists ConceptBatch.spent after
 * every metered call.
 */
export function runConceptBatch(p: ConceptBatchParams): Promise<ConceptBatchResult> {
  return withGeminiCliModuleRotation(() => gradeBatch(p));
}

async function gradeBatch(p: ConceptBatchParams): Promise<ConceptBatchResult> {
  const { userId, request } = p;
  const language = request.language;
  const en = language === "english";
  const steps = conceptGradeSteps(language);
  const send: ConceptRunSend = p.send ?? (() => {});
  const progress = (step: number, message: string) => send("progress", { step, message });
  const clock = () => p.now ?? new Date();
  const base = p.generate ?? liveConceptGenerate();
  let calls = 0;
  const generate: ConceptGenerate = (c) => { calls++; return base(c); };
  const out = (r: Partial<ConceptBatchResult> & Pick<ConceptBatchResult, "status" | "message">): ConceptBatchResult =>
    ({ batchId: null, graded: 0, voided: 0, released: 0, missing: 0, refunded: 0, ...r, calls });

  // Rows first: the job must exist before the claim (a claim without a live job is released).
  let batchId: string;
  let modules: string[];
  try {
    modules = p.modules ?? await batchModules(userId, request.answers.map((a) => a.questionId));
    batchId = (await prisma.conceptBatch.create({ data: { userId, language, status: "grading" }, select: { id: true } })).id;
    try {
      await prisma.backgroundJob.create({
        data: { id: batchId, type: "concept_grade", status: "processing", userId, subjectMain: jobSubject(modules), subjectSub: "Bewertung", itemId: batchId },
      });
    } catch (err) {
      await prisma.conceptBatch.deleteMany({ where: { id: batchId, userId } }).catch(() => {});
      throw err;
    }
  } catch (err) {
    console.error("[concept-batch] batch rows not created — nothing claimed, nothing spent:", err);
    const message = en ? "Grading could not start — please try again." : "Die Bewertung konnte nicht starten — bitte versuche es erneut.";
    send("error", { message });
    return out({ status: "error", message });
  }
  send("job", { jobId: batchId });
  const throwIfCancelled = (p.cancelCheck ?? ((id: string) => makeCancelChecker(id, language)))(batchId);
  const stopHeartbeat = startJobHeartbeat(batchId);
  const finishJob = (status: string, error?: string) => prisma.backgroundJob.updateMany({ where: { id: batchId, userId }, data: { status, error: error ?? null, completedAt: new Date() } })
    .then(() => {}, (e) => console.error(`[concept-batch] job ${batchId} not finished:`, e));
  const finishBatch = (status: string, data: Record<string, unknown> = {}) => prisma.conceptBatch.updateMany({ where: { id: batchId, userId, status: { in: ["grading", "graded"] } }, data: { status, completedAt: clock(), ...data } })
    .then((r) => r.count, (e) => { console.error(`[concept-batch] batch ${batchId} not finished:`, e); return 0; });
  let spent = 0;
  let spentWrite: Promise<unknown> = Promise.resolve();
  const onSpend = (credits: number) => {
    spent += credits;
    const value = spent;
    spentWrite = spentWrite.then(() => prisma.conceptBatch.updateMany({ where: { id: batchId, userId }, data: { spent: value } }))
      .catch((e) => console.error(`[concept-batch] spent of ${batchId} not persisted:`, e));
  };
  /** Zero grades persisted and not a stop: error, and the refund when THIS CAS ends the batch. */
  const fail = async (error: Error): Promise<ConceptBatchResult> => {
    await releaseClaims(batchId).catch((e) => console.error("[concept-batch] claims not released:", e));
    const won = await finishBatch("error", { gradedCount: 0 });
    await spentWrite;
    let refunded = 0;
    if (won && spent > 0) {
      await refundCredits(userId, GRADE_REFUND_ACTION, spent);
      refunded = spent;
    }
    await finishJob("error", error.message);
    if (error instanceof InsufficientCreditsError) {
      const message = en ? "Out of credits — the grading stopped. Please top up your balance." : "Credits aufgebraucht — die Bewertung wurde abgebrochen. Bitte lade dein Guthaben auf.";
      send("error", { code: "insufficient_credits", message });
      return out({ status: "error", batchId, message, refunded });
    }
    // The student reads a short sentence, never the provider's text (that stays in the job row
    // and the log); "nothing charged" only when no credit was spent or the refund went through.
    const message = !(error instanceof BatchNotice)
      ? conceptRunErrorMessage("grade", language, error, refunded ? "refunded" : spent === 0 ? "none" : "unknown")
      : refunded ? `${error.message}${en ? " The credits spent on it were refunded." : " Die dafür verbrauchten Credits wurden erstattet."}` : error.message;
    send("error", { message });
    return out({ status: "error", batchId, message, refunded });
  };

  try {
    // ── 1 claim · 2 grader call · parse (before commit A: a stop or failure releases the claim)
    let claim: ClaimResult;
    let grader: GraderRequest;
    let parsed: ReturnType<typeof parseGraderReply>;
    let graderModel: string;
    let writerModel: string;
    try {
      await throwIfCancelled();
      progress(1, steps[0]);
      claim = await claimQuestions(userId, batchId, request.answers.map((a) => a.questionId), clock());
      if (!claim.questions.length) {
        await finishBatch("cancelled");
        await finishJob("done");
        const message = en ? "These questions are already being graded or are no longer due." : "Diese Fragen werden schon bewertet oder sind nicht mehr fällig.";
        send("superseded", { message });
        return out({ status: "superseded", batchId, message });
      }
      ({ grader: graderModel, writer: writerModel } = await conceptStepModels(userId));
      grader = await graderRequest(userId, claim, request);
      const qs = [...grader.idOf.keys()];
      // A stop pressed while the grader call ran lands right after it: before commit A the
      // reply is discarded (nothing graded, no refund), as the tray's stop confirm promises.
      const call = async (extra: QuizPart[]) => {
        const reply = await generate({
          model: graderModel, request: { contents: [{ role: "user", parts: [...grader.parts, ...extra] }], config: { systemInstruction: grader.system } },
          progress: (m) => progress(2, m), stepLabel: GRADER_METER, userId, onSpend, throwIfCancelled, language,
        });
        await throwIfCancelled();
        return reply;
      };
      await throwIfCancelled();
      progress(2, steps[1]);
      parsed = parseGraderReply(await call([]), qs);
      if (!assessedBlocks(parsed)) {
        console.warn(`[concept-batch] ${batchId}: no ASSESSMENT block — one format-reminder retry`);
        await throwIfCancelled();
        parsed = parseGraderReply(await call([{ text: en ? GRADER_FORMAT_REMINDER.en : GRADER_FORMAT_REMINDER.de }]), qs);
        if (!assessedBlocks(parsed)) throw new UnreadableGraderReplyError(en);
      }
      if (parsed.warnings.length) console.warn(`[concept-batch] ${batchId}: ${parsed.warnings.join("; ")}`);
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      if (error instanceof PipelineCancelledError) {
        await releaseClaims(batchId).catch((e) => console.error("[concept-batch] claims not released:", e));
        await spentWrite;
        await finishBatch("cancelled");
        await finishJob("cancelled", error.message);
        send("error", { message: error.message, cancelled: true });
        return out({ status: "cancelled", batchId, message: error.message });
      }
      console.error(`[concept-batch] ${batchId} failed before commit A:`, error);
      return await fail(error);
    }

    // ── 3 commit A: the grades become final
    const graded: GradeEntry[] = parsed.graded.flatMap((g) => {
      const questionId = grader.idOf.get(g.q);
      return questionId && g.mastery !== null ? [{
        questionId, answerText: grader.answerOf.get(questionId) ?? "", mastery: g.mastery, coreGap: g.coreGap, coreGapNote: g.coreGapNote,
        problem: g.problem, also: g.also, nextFocus: g.nextFocus, feedback: g.feedback,
      }] : [];
    });
    const sketches: Record<string, BatchSketch[]> = {};
    for (const img of request.images) {
      if (claim.questions.some((q) => q.id === img.questionId)) (sketches[img.questionId] ??= []).push({ label: img.label, data: img.data, mimeType: img.mimeType });
    }
    let commit: CommitGradesResult;
    try {
      commit = await commitGrades({
        userId, batchId, graded, released: parsed.released.flatMap((r) => grader.idOf.get(r.q) ?? []), summary: parsed.summary,
        model: graderModel, language, sketches: Object.keys(sketches).length ? sketches : undefined, now: clock(),
      });
    } catch (err) {
      console.error(`[concept-batch] ${batchId}: commit A failed part-way:`, err);
      await releaseClaims(batchId).catch(() => {});
      const persisted = await prisma.conceptQuestion.count({ where: { userId, batchId, status: { in: ["graded", "void"] } } }).catch(() => 0);
      if (!persisted) return await fail(err instanceof Error ? err : new Error(String(err)));
      // Some grades are final: the run ends done; reconcile decides their cycles on the next deck read.
      await spentWrite;
      await finishBatch("done", { gradedCount: persisted });
      await finishJob("done");
      const message = en ? `${persisted} answers graded — the result is incomplete.` : `${persisted} Antworten bewertet — das Ergebnis ist unvollständig.`;
      send("done", { success: true, message });
      return out({ status: "done", batchId, message, graded: persisted });
    }
    if (commit.graded + commit.voided === 0) {
      return await fail(new BatchNotice(en
        ? "No answer could be graded — the questions stay due."
        : "Keine Antwort konnte bewertet werden — die Fragen bleiben fällig."));
    }
    progress(3, steps[2]);

    // ── 4 writer call · 5 commit B (after commit A: every ending is done)
    let missing = 0;
    let plan: WriterPlan | null = null;
    try {
      plan = await collectWriterSlots(userId, {
        batchId, decidedConceptIds: commit.decidedConceptIds, promotedConceptIds: commit.promotedConceptIds, voidSlots: commit.voidSlots, now: clock(),
      });
      if (plan.slots.length) {
        await assertCredits(userId);
        await throwIfCancelled();
        progress(4, steps[3]);
        const written = await writeConceptQuestions({
          userId, plan, language, model: writerModel, generate, progress: (m) => progress(4, m), throwIfCancelled, onSpend, batchId, now: clock(),
        });
        missing = written.saved.missing;
      }
    } catch (err) {
      missing = plan?.targets.length ?? 0;
      console.warn(`[concept-batch] ${batchId}: writer stage skipped (${err instanceof Error ? err.name : "error"}) — ${missing} slot(s) stay question debt:`, err instanceof Error ? err.message : err);
    }
    progress(5, steps[4]);
    await spentWrite;
    await finishBatch("done", { missing });
    await finishJob("done");
    const message = batchDoneMessage(language, commit, missing);
    sendPushNotification({
      title: `📘 ${gradePushBody(language, commit)}`,
      body: modules.join(" · ") || "Konzept-Lernen",
      tag: `concept-grade-${batchId}`,
      url: "/",
      userId,
    }).catch((e) => console.error("[concept-batch] push failed:", e));
    send("done", { success: true, message });
    return out({ status: "done", batchId, message, graded: commit.graded, voided: commit.voided, released: commit.released, missing });
  } finally {
    stopHeartbeat();
  }
}
