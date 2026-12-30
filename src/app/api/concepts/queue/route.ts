export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { QUEUE_CONTROL_SHAPE, controlQueue, fetchQueueStatus, queueControlRequestOf } from "@/lib/concepts/concept-queue-queries";
import type { QueueControlResponse } from "@/lib/concepts/library-views";
import { kickIfStale, kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * His build queue, the desk's „Im Bau“ and the library's badges
 * (`docs/concepts-items.md › "Tagesansicht"`, book §4.7 „Stop“, §6.1):
 *
 *   GET [?lecture=<id>]                                → QueueStatusView (+ the poll's stale kick, D29)
 *   POST {action:"stop", runId | lectureId | scope}    → QueueControlResponse (scope "background" | "grading")
 *   POST {action:"resume"|"retry", runId | lectureId}  → QueueControlResponse; kicks the drain
 *
 * GET lists his lectures still being built, or with `lecture` that one lecture of his (none when it
 * is not his). POST answers the full list, never one lecture, and `removed`: the lectures its stop
 * cleaned up (an upload stopped before any verified fact), gone from the list. Exactly one target, a
 * scope only with "stop": another body answers 400, a foreign or unknown run or lecture 404 (a run to
 * resume whose lectures are gone too), a target in no state the action acts on 409 `{error:"state"}`
 * (`src/lib/concepts/concept-queue-queries.ts › controlQueue`).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped.
 * Logic lives in `concept-queue-queries.ts`; this route only kicks (D41): after a resume or retry.
 */
async function gate(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  return { userId };
}

export async function GET(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  try {
    const lecture = (req.nextUrl.searchParams.get("lecture") ?? "").trim() || null;
    const view = await fetchQueueStatus(g.userId, lecture, new Date());
    const origin = kickOrigin(req.headers);
    after(async () => {
      try {
        await kickIfStale(g.userId, origin);
      } catch (err) {
        console.error("[concepts/queue] poll kick failed:", err);
      }
    });
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/queue] read failed:", err);
    return NextResponse.json({ error: "Failed to load the queue" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const request = queueControlRequestOf(await req.json().catch(() => null));
  if (!request) {
    return NextResponse.json({ error: QUEUE_CONTROL_SHAPE }, { status: 400 });
  }
  try {
    const res = await controlQueue(g.userId, request, new Date());
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    if (res.kick) {
      // The drain slice outlives the response (D41); a failed kick waits for the next poll or tick.
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(g.userId, "resume", origin);
        } catch (err) {
          console.error("[concepts/queue] kick failed:", err);
        }
      });
    }
    const body: QueueControlResponse = { ...res.view, removed: res.removed };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/queue] action failed:", err);
    return NextResponse.json({ error: "Failed to change the queue" }, { status: 500 });
  }
}
