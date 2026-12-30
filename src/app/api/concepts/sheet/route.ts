export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { canAffordModules } from "@/lib/billing/module-credits";
import { startJobHeartbeat } from "@/lib/jobs/job-heartbeat";
import { makeCancelChecker } from "@/lib/jobs/pipeline-cancel";
import { SHEET_TEXT, createSheetJob, prepareSheet, sheetLanguage, streamTeamSheet, type PreparedSheet } from "@/lib/quiz/concept-team-sheet";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

/**
 * „Übungsblatt hinzufügen“ under the team engine (book §4.6 „sheet“, §4.7, §6.1, §6.7; D35, D41, D46; R8, R12):
 *
 *   POST multipart {semester, subjectMain, language, sheet: File, solution: File}
 *     → NDJSON job{jobId, engine:"team", runId} · progress{step 1–4, message} · done{success, continued, runId, message}
 *       | error{message, cancelled?}
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), one module's credits (402, the
 * upload route's text: the sheet spends a model call), then every refusal before any spend as `{error}` in the
 * request's language (`src/lib/quiz/concept-team-sheet.ts › prepareSheet`), the job (500 when it cannot be stored),
 * and the stream (`streamTeamSheet`). The drain is kicked as soon as the run's tasks are enqueued (`onEnqueued`, D41)
 * and outlives the stream through `after()`, registered here while the response is certainly open; the tray's stop
 * (`/api/jobs/cancel`) reaches the run through the job's `cancelRequested`. Logic lives in the lib.
 */
async function gate(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  if (!(await canAffordModules(userId, 1))) {
    return NextResponse.json({
      error: "Payment Required: Insufficient Credits.",
      details: "You do not have enough credits to generate this module. Please top up your balance.",
    }, { status: 402 });
  }
  return { userId };
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const { userId } = g;
  const form = await req.formData().catch(() => null);
  const language = sheetLanguage(form);
  let prepared: PreparedSheet;
  let jobId: string;
  try {
    const prep = await prepareSheet(userId, form, language);
    if (!prep.ok) return NextResponse.json({ error: prep.error }, { status: prep.status });
    prepared = prep;
    jobId = await createSheetJob(userId, prep, language);
  } catch (err) {
    console.error("[concepts/sheet] start failed:", err);
    return NextResponse.json({ error: language === "english" ? SHEET_TEXT.notStarted.en : SHEET_TEXT.notStarted.de }, { status: 500 });
  }

  let resolveRunSettled!: () => void;
  const runSettled = new Promise<void>((resolve) => { resolveRunSettled = resolve; });
  const drains: Promise<unknown>[] = [];
  after(async () => {
    await runSettled;
    await Promise.allSettled(drains);
  });
  const origin = kickOrigin(req.headers);
  const throwIfCancelled = makeCancelChecker(jobId, language);

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: Record<string, unknown>) => {
        try {
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ event, data }) + "\n"));
        } catch {
          // Client disconnected — the run continues server-side.
        }
      };
      const stopHeartbeat = startJobHeartbeat(jobId);
      try {
        await streamTeamSheet({
          userId, jobId, language, module: prepared.module, procedures: prepared.procedures, sheet: prepared.sheet, solution: prepared.solution, throwIfCancelled,
        }, send, () => {
          drains.push(startDrainIfIdle(userId, "sheet", origin).catch((e) => console.error("[concepts/sheet] kick failed:", e)));
        });
      } finally {
        stopHeartbeat();
        resolveRunSettled();
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-cache",
    },
  });
}
