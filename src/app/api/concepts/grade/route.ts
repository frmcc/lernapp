export const maxDuration = 3600; // grader + writer call; an Abo call can queue behind other runs; Cloud Run caps at 3600s
import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { scribbleEnabledForUser } from "@/lib/access/scribble-access";
import { assertCredits } from "@/lib/billing/metering";
import { conceptRunErrorMessage } from "@/lib/concepts/concept-run-errors";
import { batchModules, normalizeGradeRequest, runConceptBatch } from "@/lib/grading/concept-batch";

/**
 * Konzept-Lernen: grade a batch of answered questions (docs/concepts.md §6 "Batch"). JSON body
 * `src/lib/concepts/concept-contract.ts › ConceptGradeRequest`, NDJSON reply with v1's events:
 * job{jobId} (the batch id: the tray's stop button), progress{step,message} over
 * CONCEPT_GRADE_STEPS (step 3 = the grades are final, fetch GET /api/concepts/batches/<id>),
 * then done{success,message} | superseded{message} | error{message,cancelled?,code?}.
 *
 * Gates before the stream, in order: session (401), the `concepts` grant (403), the API key
 * (400, as /api/grade), credits (402), the body caps copied from /api/grade (400/413), images
 * only with the scribble grant (403), and at least one of the questions must be the user's
 * (404). Tenant scoping and the "due and open" rule are enforced again by the claim. The run
 * lives in `src/lib/grading/concept-batch.ts › runConceptBatch`; it never returns EXPECTED.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const access = await accessForUser(userId);
  if (!access.concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }
  // An account the Gemini-Abo serves needs no API key (src/lib/access/access.ts › subscriptionProvider).
  if (!process.env.GEMINI_API_KEY && !access.subscriptionProvider) {
    return NextResponse.json({
      error: "Missing GEMINI_API_KEY. Please set the GEMINI_API_KEY environment variable in your .env file and restart the server."
    }, { status: 400 });
  }
  try {
    await assertCredits(userId);
  } catch {
    return NextResponse.json({
      error: "Payment Required: Insufficient Credits.",
      details: "You do not have enough credits to grade these answers. Please top up your balance."
    }, { status: 402 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }
  const checked = normalizeGradeRequest(body);
  if (!checked.ok) {
    return NextResponse.json({ error: checked.error }, { status: checked.status });
  }
  const request = checked.value;
  if (request.images.length > 0 && !(await scribbleEnabledForUser(userId))) {
    return NextResponse.json({ error: "Scribble answers are not enabled for this account." }, { status: 403 });
  }
  const modules = await batchModules(userId, request.answers.map((a) => a.questionId));
  if (modules.length === 0) {
    return NextResponse.json({ error: "Questions not found or access denied" }, { status: 404 });
  }

  // Registered while the response is certainly open (see /api/grade): the run outlives a
  // client that disconnects mid-stream, and after() keeps the instance until it settles.
  let resolveRunSettled!: () => void;
  const runSettled = new Promise<void>((resolve) => { resolveRunSettled = resolve; });
  after(() => runSettled);

  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: string, data: Record<string, unknown>) => {
        try {
          controller.enqueue(new TextEncoder().encode(JSON.stringify({ event, data }) + "\n"));
        } catch {
          // Client disconnected — the run continues server-side.
        }
      };
      try {
        await runConceptBatch({ userId, request, modules, send });
      } catch (err) {
        // runConceptBatch never throws; a crash here is a bug, reported as an error event.
        console.error("[concepts/grade] run crashed:", err);
        send("error", { message: conceptRunErrorMessage("grade", request.language, err, "unknown") });
      } finally {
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
