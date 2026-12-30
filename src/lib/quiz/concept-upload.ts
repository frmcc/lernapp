/**
 * The Konzept-Lernen upload (docs/concepts.md §4, §6): two calls and two commit points.
 * Call 1 reads the material and writes topics, concepts and cards; code applies SAME_AS,
 * the A cap and TWO_Q_CAP; call 2 (text only, no PDF) writes the first question for every
 * tracked A concept, two for a kept TRICKY one.
 *
 * The calls are two exported phases, `draftInventory` and `draftFirstQuestions`, so the
 * route's run (`runConceptUpload`) can commit the lectures and concepts between them: a
 * failure in the cheap call 2 never throws away the PDF read. `draftConceptUpload` runs
 * both phases back to back without the database for scripts/concept-preview.ts, so what
 * the owner judged in the preview is what ships. Dispatch goes only through
 * generateContentWithRetry, inside one login rotation per run.
 *
 * SECTIONS (grep "^// §"): §1 The two phases and the preview draft · §2 The upload run
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import { GoogleGenAI } from "@google/genai";
import { prisma } from "@/lib/db";
import { generateContentWithRetry } from "@/lib/llm/gemini-retry";
import { withGeminiCliModuleRotation } from "@/lib/llm/gemini-cli-logins";
import { resolveStepModels, DEFAULT_MODEL } from "@/lib/llm/model-resolution";
import { modelForStep } from "@/lib/llm/step-models";
import { accessForUser } from "@/lib/access/access";
import { assertCredits, InsufficientCreditsError } from "@/lib/billing/metering";
import { uploadFile, deleteFile } from "@/lib/platform/blob-storage";
import { sendPushNotification } from "@/lib/platform/push";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { A_CAP_DEFAULT, applyRankCap, type Rank } from "@/lib/concepts/concept-ladder";
import { conceptUploadSteps, STUDY_DAY_START_HOUR } from "@/lib/concepts/concept-contract";
import { berlinDayNumber } from "@/lib/concepts/concept-days";
import { conceptRunErrorMessage } from "@/lib/concepts/concept-run-errors";
import { createLectureWithConcepts, saveFirstQuestions, type CommittedUpload, type SavedQuestions } from "@/lib/concepts/concept-store";
import { fetchKnownConcepts } from "@/lib/concepts/concept-queries";
import { inventorySystemPrompt, inventoryUserParts, parseInventory, type InventoryConcept, type ParsedInventory } from "@/lib/quiz/concept-inventory";
import { composeWriterPrompt } from "@/lib/quiz/concept-prompt";
import { parseQuestions, writerUserParts, type WriterLecture, type WriterSlot, type WrittenQuestion } from "@/lib/quiz/concept-questions";
import { ALLOWED_LANGUAGES, type QuizGenerationFile } from "@/lib/quiz/quiz-generator";
import type { QuizPart } from "@/lib/quiz/quiz-stage";

// §1 The two phases and the preview draft

/** TokenUsageLog action labels of the upload's two calls. */
export const CONCEPT_METER = { inventory: "concept_inventory", questions: "concept_questions" } as const;

export interface DraftFile {
  name: string;
  mimeType: string;
  bytes: Buffer;
}

export interface DraftConcept extends InventoryConcept {
  finalRank: Rank;
  rankBeforeSameAs: Rank | null;
  tracked: boolean;
  cycleSize: 1 | 2;
}

export interface ConceptDraft {
  inventory: ParsedInventory;
  concepts: DraftConcept[];
  lectures: WriterLecture[];
  slots: WriterSlot[];
  questions: WrittenQuestion[];
  debts: { item: string; reason: string }[];
  warnings: string[];
  raw: { inventory: string; questions: string };
  timings: { inventoryMs: number; questionsMs: number };
  calls: number;
}

/** What the first-questions phase needs (no material: call 2 never sees the PDF). */
export interface QuestionOptions {
  ai: GoogleGenAI;
  language: string;
  models: { inventory: string; questions: string };
  userId?: string;
  progress?: (message: string) => void;
  throwIfCancelled?: () => Promise<void>;
  onSpend?: (credits: number) => void;
}

export interface DraftOptions extends QuestionOptions {
  material: QuizPart[];
  knownConcepts: string[];
  aCap?: number;
}

/** Phase 1's result: the ranked inventory and the first-question slots, no questions yet. */
export interface InventoryPhase {
  inventory: ParsedInventory;
  concepts: DraftConcept[];
  lectures: WriterLecture[];
  slots: WriterSlot[];
  warnings: string[];
  raw: string;
  ms: number;
}

/** Phase 2's result: the parsed, validated questions and the slots left as question debt. */
export interface QuestionsPhase {
  questions: WrittenQuestion[];
  debts: { item: string; reason: string }[];
  warnings: string[];
  raw: string;
  ms: number;
  /** False when there was no slot to write, so no call was made. */
  called: boolean;
}

/** How a SAME_AS value is matched against the known concept names. */
export const knownConceptKey = (name: string) => name.trim().toLowerCase();

/** The material as v1's generation sent it: a caption, then the bytes, per file. */
export function materialParts(files: readonly DraftFile[], text: string, language: string): QuizPart[] {
  const en = language === "english";
  const parts: QuizPart[] = [];
  for (const f of files) {
    parts.push({ text: en ? `Source material "${f.name}":` : `Quellmaterial „${f.name}“:` });
    parts.push({ inlineData: { data: f.bytes.toString("base64"), mimeType: f.mimeType } });
  }
  if (text.trim()) parts.push({ text: `\n\n${en ? "Additional text material" : "Zusätzliches Textmaterial"}:\n${text}` });
  return parts;
}

/**
 * Phase 1: call 1 (the inventory, with the material), then code: SAME_AS against the known
 * names, the A cap across topics, TWO_Q_CAP, and one first-question slot per tracked slot.
 * Throws when no CONCEPT block parses. Does not open a login rotation (the caller does).
 */
export async function draftInventory(o: DraftOptions): Promise<InventoryPhase> {
  const progress = o.progress ?? (() => {});
  const aCap = o.aCap ?? A_CAP_DEFAULT;
  const t0 = Date.now();
  const invRes = await generateContentWithRetry(o.ai, o.models.inventory, {
    contents: [{ role: "user", parts: inventoryUserParts(o.material, o.knownConcepts, o.language) }],
    config: { systemInstruction: inventorySystemPrompt(o.language, aCap) },
  }, progress, CONCEPT_METER.inventory, o.userId, o.onSpend, { throwIfCancelled: o.throwIfCancelled, language: o.language });
  const raw = invRes.text || "";
  const ms = Date.now() - t0;
  const inventory = parseInventory(raw);
  const warnings = [...inventory.warnings];
  if (!inventory.concepts.length) throw new Error("concept inventory: no CONCEPT block could be parsed");

  const known = new Set(o.knownConcepts.map(knownConceptKey));
  const indexOf = new Map(inventory.concepts.map((c, i) => [c.handle, i]));
  const ranks = applyRankCap(inventory.concepts.map((c) => {
    const repeat = c.sameAs && known.has(knownConceptKey(c.sameAs)) ? c.sameAs : null;
    if (c.sameAs && !repeat) warnings.push(`concept "${c.name}": SAME_AS "${c.sameAs}" is not a known concept — ignored`);
    const dependsOn = c.dependsOn.flatMap((h) => (indexOf.has(h) ? [indexOf.get(h) as number] : []));
    return { topic: c.topic, rank: c.rank, tricky: c.tricky, sameAs: repeat, dependsOn };
  }), aCap);
  const concepts: DraftConcept[] = inventory.concepts.map((c, i) => ({
    ...c, finalRank: ranks[i].rank, rankBeforeSameAs: ranks[i].rankBeforeSameAs, tracked: ranks[i].tracked, cycleSize: ranks[i].cycleSize,
  }));

  const lectureOf = new Map(inventory.topics.map((t, i) => [t.key, `L${i + 1}`]));
  const lectures: WriterLecture[] = inventory.topics.map((t, i) => ({ id: `L${i + 1}`, title: t.title, summary: t.summary, notation: inventory.notation }));
  const byHandle = new Map(concepts.map((c) => [c.handle, c]));
  const slots: WriterSlot[] = [];
  for (const c of concepts.filter((x) => x.tracked)) {
    const partners = [...c.confusedWith, ...c.dependsOn].slice(0, 3).flatMap((h) => {
      const p = byHandle.get(h);
      return p ? [{ name: p.name, card: p.card }] : [];
    });
    for (let s = 1; s <= c.cycleSize; s++) {
      slots.push({
        item: `S${slots.length + 1}`, handle: c.handle, conceptName: c.name, lectureId: lectureOf.get(c.topic) ?? "L1",
        stufe: 1, kind: "first", slot: s as 1 | 2, count: c.cycleSize, card: c.card, partners,
        previous: [], lastResult: null, alsoCandidates: [], changeRepresentation: false, relaxDuplicates: false,
      });
    }
  }
  return { inventory, concepts, lectures, slots, warnings, raw, ms };
}

/**
 * Phase 2: call 2 (text only: lecture context, cards, plan lines), parsed and validated
 * against phase 1's slots. No slot, no call. Throws what the call throws (a stop, the Abo
 * gate); the caller decides what that costs.
 */
export async function draftFirstQuestions(o: QuestionOptions, inv: InventoryPhase): Promise<QuestionsPhase> {
  if (!inv.slots.length) return { questions: [], debts: [], warnings: [], raw: "", ms: 0, called: false };
  await o.throwIfCancelled?.();
  const t1 = Date.now();
  const qRes = await generateContentWithRetry(o.ai, o.models.questions, {
    contents: [{ role: "user", parts: writerUserParts(inv.lectures, inv.slots, o.language) }],
    config: { systemInstruction: composeWriterPrompt(o.language, inv.slots.map((s) => s.stufe)) },
  }, o.progress ?? (() => {}), CONCEPT_METER.questions, o.userId, o.onSpend, { throwIfCancelled: o.throwIfCancelled, language: o.language });
  const raw = qRes.text || "";
  const written = parseQuestions(raw, inv.slots);
  return { ...written, raw, ms: Date.now() - t1, called: true };
}

/** Runs both upload calls and returns everything the owner judges; stores nothing. */
export async function draftConceptUpload(o: DraftOptions): Promise<ConceptDraft> {
  return withGeminiCliModuleRotation(async () => {
    const inv = await draftInventory(o);
    const written = await draftFirstQuestions(o, inv);
    return {
      inventory: inv.inventory,
      concepts: inv.concepts,
      lectures: inv.lectures,
      slots: inv.slots,
      questions: written.questions,
      debts: written.debts,
      warnings: [...inv.warnings, ...written.warnings],
      raw: { inventory: inv.raw, questions: written.raw },
      timings: { inventoryMs: inv.ms, questionsMs: written.ms },
      calls: written.called ? 2 : 1,
    };
  });
}

// §2 The upload run

export interface ConceptUploadParams {
  userId: string;
  /** The concept_upload BackgroundJob id: the run owns its lifecycle (processing →
   *  done | cancelled | error) and every lecture of the upload stores it as uploadId. */
  jobId?: string;
  subjectMain: string;
  /** The form's subjectSub, possibly "": the archive folder and a title fallback. */
  subjectSub: string;
  textContent: string;
  language?: string;
  /** The saved uploads; the caller owns the temp files and removes them afterwards. */
  files: QuizGenerationFile[];
  onProgress?: (step: number, message: string) => void;
  throwIfCancelled?: () => Promise<void>;
}

export interface ConceptUploadResult {
  lectureIds: string[];
  topics: number;
  concepts: number;
  tracked: number;
  /** First questions stored. */
  questions: number;
  /** First-question slots left as question debt (a stop, no credits or a rejected text). */
  missing: number;
  /** The done event's text, built by code (conceptUploadDoneMessage). */
  message: string;
}

/** The request language as the prompts read it: "english", else "german". */
function requestLanguage(raw: string | undefined): string {
  const v = (raw || "german").toLowerCase();
  return ALLOWED_LANGUAGES.includes(v) && v.startsWith("engl") ? "english" : "german";
}

/** The inventory's MATERIAL_LANGUAGE as a lecture language ("german", "english", or the word). */
function materialLanguage(raw: string, fallback: string): string {
  const v = raw.trim().toLowerCase();
  if (!v) return fallback;
  if (/^(en|engl)/.test(v)) return "english";
  if (/^(de|ger|deu)/.test(v)) return "german";
  return v.slice(0, 40);
}

/**
 * When the first questions come, for step 5, the done message and the push: "fällig ab
 * Samstag, 26.9." — a concrete day instead of "morgen". An upload between 00:00 and 03:59
 * still belongs to the evening before (the study day, `src/lib/concepts/concept-days.ts`),
 * so its first date is the calendar day that has just begun: "fällig heute ab 4 Uhr".
 */
export function firstDuePhrase(language: string, firstDue: Date, now: Date = new Date()): string {
  const en = language === "english";
  if (berlinDayNumber(firstDue) <= berlinDayNumber(now)) {
    return en ? `due today from ${STUDY_DAY_START_HOUR} am` : `fällig heute ab ${STUDY_DAY_START_HOUR} Uhr`;
  }
  const day = firstDue.toLocaleDateString(en ? "en-GB" : "de-DE", {
    timeZone: "Europe/Berlin", weekday: "long", day: "numeric", month: en ? "long" : "numeric",
  });
  return en ? `due from ${day}` : `fällig ab ${day}`;
}

/** "3 Themen erkannt · 14 Konzepte, 8 Fragen — fällig ab Samstag, 26.9."; the topics part
 *  only for more than one topic (docs/concepts.md §6); `due` is firstDuePhrase. */
export function conceptUploadDoneMessage(language: string, n: { topics: number; concepts: number; questions: number }, due: string): string {
  const en = language === "english";
  const count = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const topics = n.topics > 1 ? (en ? `${n.topics} topics found · ` : `${n.topics} Themen erkannt · `) : "";
  return en
    ? `${topics}${count(n.concepts, "concept", "concepts")}, ${count(n.questions, "question", "questions")} — ${due}`
    : `${topics}${count(n.concepts, "Konzept", "Konzepte")}, ${count(n.questions, "Frage", "Fragen")} — ${due}`;
}

/**
 * Archives every uploaded file (or the pasted text) exactly as v1's generation did and returns the same
 * sourceMaterialContent JSON. A failed upload is logged and tolerated: the JSON is written
 * either way, `filesExpected` tells a reader that files are missing.
 */
export async function archiveMaterial(a: { userId: string; semester: number; subjectMain: string; subjectSub: string; files: QuizGenerationFile[]; textContent: string; en: boolean }): Promise<{ content: string; urls: string[] }> {
  let mainPdfUrl = "";
  const archivedFiles: { url: string; mimeType: string; name: string }[] = [];
  try {
    const safeMain = a.subjectMain.replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "module";
    const safeSub = a.subjectSub.replace(/[^a-zA-Z0-9 _-]/g, "").trim() || "Konzepte";
    const basePath = `users/${a.userId}/semester-${a.semester}/${safeMain}/${safeSub}`;
    if (a.files.length > 0) {
      for (const [i, file] of a.files.entries()) {
        try {
          const bytes = file.base64 ? Buffer.from(file.base64, "base64") : await fs.readFile(file.path);
          // the last part of the name only: a file name must never choose the folder it lands in
          const baseName = (file.name || "").split(/[\\/]/).pop()?.replace(/^\.+/, "") || (a.en ? "Lecture-material.pdf" : "Vorlesungsmaterial.pdf");
          const name = i === 0 ? baseName : `${i + 1}-${baseName}`;
          const url = await uploadFile(`${basePath}/${name}`, bytes, file.mimeType);
          archivedFiles.push({ url, mimeType: file.mimeType, name });
        } catch (fileErr) {
          console.error(`[concept-upload] GCS upload failed for "${file.name || file.path}":`, fileErr);
        }
      }
      mainPdfUrl = archivedFiles[0]?.url ?? "";
    } else if (a.textContent) {
      const name = a.en ? "Lecture-material.txt" : "Vorlesungsmaterial.txt";
      mainPdfUrl = await uploadFile(`${basePath}/${name}`, a.textContent, "text/plain");
      archivedFiles.push({ url: mainPdfUrl, mimeType: "text/plain", name });
    }
  } catch (e) {
    console.error("[concept-upload] GCS upload failed:", e);
  }
  const content = JSON.stringify({
    fileUrl: mainPdfUrl,
    files: archivedFiles,
    ...(a.files.length > 0 ? { filesExpected: a.files.length } : {}),
    ...(a.files.length > 0 && a.textContent.trim() ? { text: a.textContent } : {}),
  });
  return { content, urls: archivedFiles.map((f) => f.url) };
}

/**
 * One upload, one turn of the login rotation (docs/concepts.md §6 "Upload"). Progress steps
 * are src/lib/concepts/concept-contract.ts › CONCEPT_UPLOAD_STEPS (1 inventory · 2 archive ·
 * 3 commit 1 · 4 first questions · 5 commit 2); the route sends done (step 6).
 * Before commit 1 a stop or failure persists nothing: the job ends cancelled or error and
 * this throws (retryable) — a stop or missing credits as they are, any other failure as an
 * Error whose message is the student-facing sentence (`conceptRunErrorMessage`; the raw
 * error is its `cause`, the job row and the log keep the raw text). After commit 1 it never
 * throws: a stop, missing credits, the Abo gate or a failed call leave the missing first
 * questions as question debt, and the result is always a success with the code-built done
 * message.
 */
export function runConceptUpload(p: ConceptUploadParams): Promise<ConceptUploadResult> {
  return withGeminiCliModuleRotation(() => uploadConcepts(p));
}

async function uploadConcepts(p: ConceptUploadParams): Promise<ConceptUploadResult> {
  const { userId, subjectMain, textContent } = p;
  const language = requestLanguage(p.language);
  const en = language === "english";
  const steps = conceptUploadSteps(language);
  const progress = p.onProgress ?? (() => {});
  const throwIfCancelled = p.throwIfCancelled ?? (async () => {});
  const uploadId = p.jobId ?? randomUUID();
  const touchJob = (data: Record<string, unknown>) => (p.jobId
    ? prisma.backgroundJob.update({ where: { id: p.jobId }, data }).then(() => {}, (e) => console.error(`[concept-upload] job ${p.jobId} not updated:`, e))
    : Promise.resolve());

  const pushUploadFailed = (text: string) => sendPushNotification({
    title: en ? "❌ Concept upload failed" : "❌ Konzept-Upload fehlgeschlagen",
    body: `${subjectMain}: ${text}`,
    tag: `concept-upload-error-${uploadId}`,
    userId,
  }).catch(() => {});

  await touchJob({ status: "processing" });
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY! });
  let archivedUrls: string[] = [];
  let inv: InventoryPhase;
  let committed: CommittedUpload;
  let models: { inventory: string; questions: string };
  // What the inventory call charged: a failure may say "nothing was charged" only at zero.
  let spent = 0;

  // ── before commit 1: nothing is persisted on any failure
  try {
    const appConfig = await prisma.appConfig.upsert({
      where: { userId },
      update: {},
      create: { userId, currentSemester: 1, modulePresets: "[]", language: "german", aiModel: DEFAULT_MODEL },
    });
    const access = await accessForUser(userId);
    const { defaultModel, stepModelsJson } = await resolveStepModels(access.selfModels, appConfig);
    models = {
      inventory: modelForStep(stepModelsJson, "blueprint", defaultModel),
      questions: modelForStep(stepModelsJson, "next_quiz", defaultModel),
    };
    const known = await fetchKnownConcepts(userId, appConfig.currentSemester, subjectMain);
    const knownId = new Map(known.map((k) => [knownConceptKey(k.name), k.id]));
    const drafts: DraftFile[] = [];
    for (const f of p.files) {
      try {
        drafts.push({ name: f.name || f.path.split("/").pop() || (en ? "File" : "Datei"), mimeType: f.mimeType, bytes: f.base64 ? Buffer.from(f.base64, "base64") : await fs.readFile(f.path) });
      } catch (err) {
        console.error(`[concept-upload] file ${f.name || f.path} unreadable:`, err);
      }
    }
    const material = materialParts(drafts, textContent, language);
    material.unshift({ text: `${en ? "Module" : "Modul"}: ${subjectMain}` });

    await throwIfCancelled();
    progress(1, steps[0]);
    inv = await draftInventory({
      ai, material, knownConcepts: known.map((k) => k.name), language, aCap: appConfig.conceptACap, models, userId,
      progress: (m) => progress(1, m), throwIfCancelled, onSpend: (credits) => { spent += credits; },
    });

    await throwIfCancelled();
    progress(2, steps[1]);
    await touchJob({ status: "processing" });
    const archive = await archiveMaterial({ userId, semester: appConfig.currentSemester, subjectMain, subjectSub: p.subjectSub, files: p.files, textContent, en });
    archivedUrls = archive.urls;

    await throwIfCancelled();
    progress(3, steps[2]);
    committed = await createLectureWithConcepts({
      userId, uploadId, semester: appConfig.currentSemester, subjectMain,
      notation: inv.inventory.notation,
      language: materialLanguage(inv.inventory.materialLanguage, language),
      sourceMaterialContent: archive.content,
      topics: inv.inventory.topics.map((t) => ({ key: t.key, title: t.title || p.subjectSub || subjectMain, summary: t.summary })),
      concepts: inv.concepts.map((c) => ({
        topic: c.topic, handle: c.handle, name: c.name, rank: c.finalRank, rankBeforeSameAs: c.rankBeforeSameAs,
        kind: c.kind, tricky: c.tracked && c.cycleSize === 2, tracked: c.tracked, cycleSize: c.cycleSize, card: c.card,
        sameAsId: c.sameAs ? knownId.get(knownConceptKey(c.sameAs)) ?? null : null,
        partners: [...new Set([...c.confusedWith, ...c.dependsOn])],
      })),
    });
  } catch (err) {
    const error = err instanceof Error ? err : new Error(String(err));
    const stopped = error instanceof PipelineCancelledError;
    await touchJob({ status: stopped ? "cancelled" : "error", error: error.message, completedAt: new Date() });
    // Nothing references the archive now: drop it so a retry does not leave orphans.
    await Promise.allSettled(archivedUrls.map((url) => deleteFile(url)));
    if (stopped || error instanceof InsufficientCreditsError) {
      if (!stopped) await pushUploadFailed(en ? "Out of credits." : "Credits aufgebraucht.");
      throw error;
    }
    // The route sends this message in its error event: never a provider's raw text.
    const message = conceptRunErrorMessage("upload", language, error, spent === 0 ? "none" : "unknown");
    await pushUploadFailed(message);
    throw new Error(message, { cause: error });
  }

  // ── after commit 1: the run always ends with done; missing questions are question debt
  let written: QuestionsPhase | null = null;
  try {
    await assertCredits(userId);
    await throwIfCancelled();
    progress(4, steps[3]);
    await touchJob({ status: "processing" });
    written = await draftFirstQuestions({ ai, language, models, userId, progress: (m) => progress(4, m), throwIfCancelled }, inv);
    if (written.debts.length) console.warn(`[concept-upload] ${written.debts.length} first question(s) rejected: ${written.debts.map((d) => `${d.item} ${d.reason}`).join("; ")}`);
  } catch (err) {
    console.warn(`[concept-upload] first questions not written (${err instanceof Error ? err.name : "error"}) — ${inv.slots.length} slot(s) stay question debt:`, err instanceof Error ? err.message : err);
  }

  const due = firstDuePhrase(language, committed.dueDate);
  progress(5, `${steps[4]} — ${due}`);
  let saved: SavedQuestions = { saved: 0, duplicate: 0, gone: 0, failed: 0 };
  try {
    saved = await saveFirstQuestions(userId, (written?.questions ?? []).flatMap((q) => {
      const concept = committed.concepts.get(q.slot.handle);
      return concept ? [{ conceptId: concept.id, slot: q.slot.slot, text: q.text, expected: q.expected, operation: q.operation, angle: q.angle }] : [];
    }));
  } catch (err) {
    console.error("[concept-upload] commit 2 failed — the first questions stay question debt:", err);
  }

  const tracked = inv.concepts.filter((c) => c.tracked).length;
  const message = conceptUploadDoneMessage(language, { topics: committed.lectures.length, concepts: committed.concepts.size, questions: saved.saved }, due);
  await touchJob({ status: "done", completedAt: new Date() });
  sendPushNotification({
    title: en ? "✅ Concepts saved" : "✅ Konzepte gespeichert",
    body: `${subjectMain}: ${message}`,
    tag: `concept-upload-${uploadId}`,
    url: "/",
    userId,
  }).catch((e) => console.error("[concept-upload] push failed:", e));
  return {
    lectureIds: committed.lectures.map((l) => l.id),
    topics: committed.lectures.length,
    concepts: committed.concepts.size,
    tracked,
    questions: saved.saved,
    missing: Math.max(0, inv.slots.length - saved.saved),
    message,
  };
}
