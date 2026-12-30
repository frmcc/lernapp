export const maxDuration = 3600; // the inventory call reads the whole PDF; Cloud Run caps at 3600s
import { prisma } from "@/lib/db";
import { NextRequest, NextResponse, after } from "next/server";
import os from "os";
import fs from "fs/promises";
import path from "path";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { assertCanAffordModule } from "@/lib/billing/module-credits";
import { InsufficientCreditsError } from "@/lib/billing/metering";
import { makeCancelChecker, PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { startJobHeartbeat } from "@/lib/jobs/job-heartbeat";
import { runConceptUpload } from "@/lib/quiz/concept-upload";
import { TEAM_UPLOAD_JOB_TYPE, streamTeamUpload } from "@/lib/quiz/concept-team-upload";
import { TeamUploadRefusal, teamLanguage, teamUploadIntake, type TeamUploadIntake } from "@/lib/quiz/concept-team-intake";
import { cleanupTempFiles, type QuizGenerationFile } from "@/lib/quiz/quiz-generator";
import { isSupportedUpload } from "@/lib/quiz/upload-contract";
import { fetchUniMaterial } from "@/lib/uni/uni-material-fetch";
import { TrainexError } from "@/lib/uni/trainex";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";
import { sweepConceptNotebooks } from "@/lib/quiz/concept-nlm-sweep";
import { sweepConceptImages } from "@/lib/quiz/concept-image-sweep";
import { PROFILE_LIMITS } from "@/lib/concepts/concept-profile";
import { isProjectSubject } from "@/lib/concepts/concept-project";

/**
 * Konzept-Lernen upload (docs/concepts.md §6 "Upload"): the v2 twin of /api/quiz for an
 * account with the `concepts` grant. Same multipart fields (subjectMain, subjectSub,
 * language, content, files[], uniDids) and the same intake, copied rather than imported so
 * the frozen v1 route stays byte-identical; then src/lib/quiz/concept-upload.ts ›
 * runConceptUpload streams v1's NDJSON events (job, progress{step,message},
 * done{success,message}, error{message,cancelled?,code?}).
 *
 * Two commit points (the recorded R12 deviation): a failure before the concepts are saved
 * ends in `error` with nothing stored (retryable); after that the run always ends in
 * `done`, so the upload tab never restores the form and invites a duplicate upload.
 *
 * Engine "team" (docs/concepts-team.md › "Upload-Ablauf") branches after the shared intake
 * into `teamUpload` below: PDF and Word only (415, D46) and the page intake (422 for a scan)
 * before any spend (src/lib/quiz/concept-team-intake.ts › teamUploadIntake), then
 * src/lib/quiz/concept-team-upload.ts › streamTeamUpload runs the upload, enqueues the run and
 * streams its steps; this route kicks the drain (`onEnqueued`, kept alive by `after()`). The
 * stream ends at `done{continued}` while the rest builds in the background. The ladder path
 * below the branch is unchanged.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const uid = session?.user?.id;
  if (!uid) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const access = await accessForUser(uid);
  if (!access.concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }

  // The fast door (src/app/api/quiz/route.ts explains why a whole module, not "> 0").
  try {
    await assertCanAffordModule(uid);
  } catch {
    return NextResponse.json({
      error: "Payment Required: Insufficient Credits.",
      details: "You do not have enough credits to generate this module. Please top up your balance."
    }, { status: 402 });
  }

  // An account the Gemini-Abo serves needs no API key (src/lib/access/access.ts › subscriptionProvider).
  if (!process.env.GEMINI_API_KEY && !access.subscriptionProvider) {
    return NextResponse.json({
      error: "Missing API Key",
      details: "Set GEMINI_API_KEY in your .env file, or give this account the Gemini-Abo (/admin)."
    }, { status: 500 });
  }

  const savedFiles: QuizGenerationFile[] = [];

  try {
    const formData = await req.formData();
    // [owner, 2026-11-30] a source of a Referat or project (docs/concepts-project.md): `projectId` names one of his
    // projects, and the upload lands in that project's own module — its name and semester come from the row, never
    // from the form. The team engine only.
    const projectId = ((formData.get("projectId") as string) || "").trim();
    const project = projectId ? await prisma.conceptProject.findFirst({ where: { id: projectId, userId: uid }, select: { id: true, semester: true, subjectMain: true, minutes: true } }) : null;
    if (projectId && !project) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }
    if (project && access.conceptEngine !== "team") {
      return NextResponse.json({ error: "engine" }, { status: 409 });
    }
    const subjectMain = project ? project.subjectMain : ((formData.get("subjectMain") as string) || "").trim();
    if (!project && isProjectSubject(subjectMain)) {
      return NextResponse.json({ error: "This module belongs to a Referat project — add its sources in the Referat section." }, { status: 400 });
    }
    const subjectSub = ((formData.get("subjectSub") as string) || "").trim();
    const textContent = (formData.get("content") as string) || "";
    const language = (formData.get("language") as string) || "german";
    const files = formData.getAll("files") as File[];
    const uniDids = ((formData.get("uniDids") as string) || "")
      .split(",").map((d) => d.trim()).filter((d) => /^\d{1,12}$/.test(d));

    if (!subjectMain || (!textContent && files.length === 0 && uniDids.length === 0)) {
      return NextResponse.json({ error: "Missing subject or content." }, { status: 400 });
    }
    // Every subject writer's cap (a profile, a preset, a rename).
    if (subjectMain.length > PROFILE_LIMITS.subjectMax) {
      return NextResponse.json({ error: `Subject too long (max ${PROFILE_LIMITS.subjectMax} characters).` }, { status: 400 });
    }

    // Bound uploads BEFORE reading any bodies into RAM.
    const MAX_FILES = 10;
    const MAX_FILE_BYTES = 25 * 1024 * 1024;
    if (files.length + uniDids.length > MAX_FILES) {
      return NextResponse.json({ error: `Too many files (max ${MAX_FILES}).` }, { status: 413 });
    }
    if (files.some((f) => f.size > MAX_FILE_BYTES)) {
      return NextResponse.json({ error: "File too large (max 25 MB per file)." }, { status: 413 });
    }
    // The picker enforces the list natively; a drop or a hand-written request does not.
    const unsupported = files.find((f) => f.size > 0 && !isSupportedUpload(f.name));
    if (unsupported) {
      return NextResponse.json({ error: `Unsupported file type: ${unsupported.name}` }, { status: 415 });
    }

    const uploadsDir = path.join(os.tmpdir(), "srs-uploads");
    await fs.mkdir(uploadsDir, { recursive: true });

    for (const file of files) {
      if (file.size === 0) {
        console.warn(`[concepts/upload] Skipping 0-byte upload: ${file.name}`);
        continue;
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const uniqueFileName = `${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, "_")}`;
      const localFilePath = path.join(uploadsDir, uniqueFileName);
      await fs.writeFile(localFilePath, buffer);
      savedFiles.push({
        name: file.name,
        path: localFilePath,
        mimeType: file.type || "application/octet-stream",
        base64: buffer.toString("base64"),
      });
    }

    // Portal material: behind the Uni-Portal grant, tenant-checked per did inside
    // fetchUniMaterial, exactly as /api/quiz does it.
    if (uniDids.length > 0) {
      if (!access.uniPortal) {
        await cleanupTempFiles(savedFiles);
        return NextResponse.json({ error: "Uni-Portal is not unlocked for this account" }, { status: 403 });
      }
      for (const did of uniDids) {
        const file = await fetchUniMaterial(uid, did, { forQuiz: true });
        if (file.buffer.length === 0) {
          console.warn(`[concepts/upload] Skipping empty portal file DID ${did}`);
          continue;
        }
        if (file.buffer.length > MAX_FILE_BYTES) {
          await cleanupTempFiles(savedFiles);
          return NextResponse.json({ error: `„${file.title}" ist größer als 25 MB.` }, { status: 413 });
        }
        const uniqueFileName = `${crypto.randomUUID()}-${file.filename.replace(/[^a-zA-Z0-9.-]/g, "_")}`;
        const localFilePath = path.join(uploadsDir, uniqueFileName);
        await fs.writeFile(localFilePath, file.buffer);
        savedFiles.push({
          name: file.filename,
          path: localFilePath,
          mimeType: file.contentType || "application/pdf",
          base64: file.buffer.toString("base64"),
        });
      }
    }

    if (!textContent && savedFiles.length === 0) {
      return NextResponse.json({ error: "All uploaded files were empty." }, { status: 400 });
    }

    if (access.conceptEngine === "team") {
      return await teamUpload(req, { userId: uid, subjectMain, subjectSub, textContent, language, savedFiles, project });
    }

    // Registered NOW, while the response is certainly open (see /api/quiz): the temp files
    // are removed once the run settles, even when the client disconnected mid-stream.
    let resolveRunSettled!: () => void;
    const runSettled = new Promise<void>((resolve) => { resolveRunSettled = resolve; });
    after(async () => {
      await runSettled;
      await cleanupTempFiles(savedFiles);
    });

    // The stop button's rendezvous; the job id is also every lecture's uploadId.
    let jobId: string | undefined;
    try {
      const job = await prisma.backgroundJob.create({
        data: { type: "concept_upload", status: "pending", userId: uid, subjectMain, subjectSub: subjectSub || "Konzepte" },
        select: { id: true },
      });
      jobId = job.id;
    } catch (err) {
      console.warn("[concepts/upload] job row creation failed — run continues without stop support:", err instanceof Error ? err.message : err);
    }
    const throwIfCancelled = makeCancelChecker(jobId, language === "english" ? "english" : "german");

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (event: string, data: Record<string, unknown>) => {
          try {
            controller.enqueue(new TextEncoder().encode(JSON.stringify({ event, data }) + "\n"));
          } catch {
            // Client disconnected — the run continues server-side.
          }
        };
        const stopHeartbeat = jobId ? startJobHeartbeat(jobId) : () => {};

        try {
          if (jobId) sendEvent("job", { jobId });
          const result = await runConceptUpload({
            userId: uid,
            jobId,
            subjectMain,
            subjectSub,
            textContent,
            language,
            files: savedFiles,
            onProgress: (step, message) => sendEvent("progress", { step, message }),
            throwIfCancelled,
          });
          sendEvent("done", { success: true, message: result.message });
        } catch (err: unknown) {
          if (err instanceof PipelineCancelledError) {
            console.log(`[concepts/upload] upload stopped by the user (job ${jobId}).`);
            sendEvent("error", { message: err.message, cancelled: true });
            return;
          }
          const error = err instanceof Error ? err : new Error(String(err));
          console.error("[concepts/upload] upload error:", error);
          if (error instanceof InsufficientCreditsError) {
            sendEvent("error", {
              code: "insufficient_credits",
              message: language === "english"
                ? "Out of credits — the generation stopped. Please top up your balance."
                : "Credits aufgebraucht — die Generierung wurde abgebrochen. Bitte lade dein Guthaben auf.",
            });
            return;
          }
          sendEvent("error", { message: error.message });
        } finally {
          stopHeartbeat();
          resolveRunSettled();
          try { controller.close(); } catch { /* already closed */ }
        }
      }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache",
      }
    });
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error("[concepts/upload] form parsing error:", error);
    await cleanupTempFiles(savedFiles);
    if (error instanceof TrainexError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.code === "network" || error.code === "blocked" ? 502 : 400 });
    }
    return NextResponse.json({ error: "Failed to parse form data." }, { status: 500 });
  }
}

interface TeamUploadForm {
  userId: string;
  subjectMain: string;
  subjectSub: string;
  textContent: string;
  language: string;
  savedFiles: QuizGenerationFile[];
  /** A Referat project's source: the project's row (`concept-team-upload.ts › TeamUploadParams.project`), else null. */
  project: { id: string; semester: number; subjectMain: string; minutes: number } | null;
}

/**
 * The team engine's branch (book §4.6, §4.7): the refusals and the page intake answer before
 * any spend (415 / 422 with the German or English sentence); then the job (its id is the run's
 * and every lecture's uploadId) and the NDJSON stream — `job{jobId, engine, runId}`, the five
 * team steps, `done{success, continued, runId, message}` or `error{message, cancelled?}`. The
 * drain starts as soon as the run's tasks are enqueued and outlives the stream through
 * `after()`, registered here while the response is certainly open; after the drain, the same
 * `after()` sweeps the account's NotebookLM notebooks (Kern videos armed when the run closed).
 */
async function teamUpload(req: NextRequest, f: TeamUploadForm): Promise<Response> {
  const { userId, subjectMain, subjectSub, savedFiles } = f;
  const language = teamLanguage(f.language);
  let intake: TeamUploadIntake;
  try {
    intake = await teamUploadIntake(savedFiles, f.textContent, language);
  } catch (err) {
    await cleanupTempFiles(savedFiles);
    if (err instanceof TeamUploadRefusal) return NextResponse.json({ error: err.text(language) }, { status: err.status });
    console.error("[concepts/upload] team intake failed:", err);
    return NextResponse.json({
      error: language === "english" ? "The files could not be read — please try again." : "Die Dateien ließen sich nicht lesen — bitte versuche es erneut.",
    }, { status: 500 });
  }

  let jobId: string;
  try {
    const job = await prisma.backgroundJob.create({
      data: { type: TEAM_UPLOAD_JOB_TYPE, status: "pending", userId, subjectMain, subjectSub: subjectSub || "Konzepte" },
      select: { id: true },
    });
    jobId = job.id;
  } catch (err) {
    await cleanupTempFiles(savedFiles);
    console.error("[concepts/upload] team job row creation failed:", err);
    return NextResponse.json({ error: language === "english" ? "The upload could not be started." : "Der Upload ließ sich nicht starten." }, { status: 500 });
  }

  let resolveRunSettled!: () => void;
  const runSettled = new Promise<void>((resolve) => { resolveRunSettled = resolve; });
  const drains: Promise<unknown>[] = [];
  after(async () => {
    await runSettled;
    await cleanupTempFiles(savedFiles);
    await Promise.allSettled(drains);
    await sweepConceptNotebooks(userId);
    await sweepConceptImages(userId);
  });
  const origin = kickOrigin(req.headers);
  const throwIfCancelled = makeCancelChecker(jobId, language);

  const stream = new ReadableStream({
    async start(controller) {
      const sendEvent = (event: string, data: Record<string, unknown>) => {
        try {
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ event, data }) + "\n"));
        } catch {
          // Client disconnected — the run continues server-side.
        }
      };
      const stopHeartbeat = startJobHeartbeat(jobId);
      try {
        await streamTeamUpload({ userId, jobId, subjectMain, subjectSub, language, intake, throwIfCancelled, ...(f.project ? { project: f.project } : {}) }, sendEvent, () => {
          drains.push(startDrainIfIdle(userId, "upload", origin).catch((e) => console.error("[concepts/upload] team drain failed:", e)));
        });
      } finally {
        stopHeartbeat();
        resolveRunSettled();
        try { controller.close(); } catch { /* already closed */ }
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-cache",
    }
  });
}
