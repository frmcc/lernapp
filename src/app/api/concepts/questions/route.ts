export const maxDuration = 3600; // one writer call; an Abo call can queue behind other runs; Cloud Run caps at 3600s
import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { assertCredits } from "@/lib/billing/metering";
import { aiMissing } from "@/lib/llm/ai-setup";
import { conceptRunErrorMessage } from "@/lib/concepts/concept-run-errors";
import { claimRefillJob, runQuestionRefill } from "@/lib/quiz/concept-writer";

/**
 * Konzept-Lernen refill (docs/concepts.md §4 "refill", design §4.4): writes every question
 * debt outside write backoff, up to 30 slots, in ONE writer call — the desk's "N Fragen
 * fehlen — erstellen". Optional JSON body {language}. NDJSON reply: job{jobId},
 * progress{step,message}, then done{success,message} | error{message,cancelled?,code?}.
 *
 * Gates before the stream: session (401), the `concepts` grant (403), the API key (400, as
 * /api/concepts/grade), credits (402), then single-flight — a live concept_questions or
 * concept_grade run of the user answers 409 {busy:true} before anything is spent
 * (`src/lib/quiz/concept-writer.ts › claimRefillJob`). Every query is scoped to the user.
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
  // The AI he chose in Settings has to be able to answer (a Google login, or an API key).
  const missing = await aiMissing(userId);
  if (missing) {
    return NextResponse.json({ error: missing }, { status: 400 });
  }
  try {
    await assertCredits(userId);
  } catch {
    return NextResponse.json({
      error: "Payment Required: Insufficient Credits.",
      details: "You do not have enough credits to write questions. Please top up your balance."
    }, { status: 402 });
  }

  const body = (await req.json().catch(() => ({}))) as { language?: unknown };
  const language = typeof body?.language === "string" ? body.language : "german";

  const claim = await claimRefillJob(userId);
  if (claim.busy) {
    return NextResponse.json({ busy: true }, { status: 409 });
  }
  const { jobId } = claim;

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
        await runQuestionRefill({ userId, jobId, language, send });
      } catch (err) {
        // runQuestionRefill never throws; a crash here is a bug, reported as an error event.
        console.error("[concepts/questions] run crashed:", err);
        send("error", { message: conceptRunErrorMessage("refill", language, err, "unknown") });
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
