export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { attemptRequestOf } from "@/lib/concepts/concept-attempt-requests";
import { recordAttempt, recordStudy } from "@/lib/concepts/concept-attempts";
import type { KickReason } from "@/lib/concepts/concept-team-contract";
import { endRunde, fetchRunde } from "@/lib/concepts/concept-runde-store";
import { mockRundeOf } from "@/lib/concepts/concept-mock-store";
import { mockResultView, submitMock } from "@/lib/concepts/concept-mock-submit";
import { kickIfStale, kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * One Konzept-Lernen Runde (docs/concepts-items.md › "Runde", book §6.1, §6.4):
 *
 *   GET                                       → RundeView (+ the poll's stale kick, D29)
 *   POST {action:"attempt", …AttemptRequest}  → AttemptResponse; 409 when the item is no longer
 *                                               open (answered on another device) or a chain step
 *                                               comes out of order; a repeated clientAttemptId
 *                                               answers the stored attempt
 *   POST {action:"study", itemId}             → AttemptResponse („Erst ansehen“)
 *   POST {action:"end"}                       → RundeView; a mock sitting answers 409 `{error:"mock"}`
 *                                               (it ends only by its submit)
 *   POST {action:"submit"}                    → RundeView of a mock sitting („Abgeben“, P12): its
 *                                               answers unsealed, `mockResult` set; 404 for a foreign
 *                                               or unknown Runde, 409 `{error:"mode"}` for a study
 *                                               Runde, 409 `{error:"state"}` for an ended one
 *
 * GET of a mock sitting sets `mockResult` (null until the submit; provisional while its grades are
 * open, `concept-mock-submit.ts › mockResultView`).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped
 * (a foreign or unknown Runde or item answers 404). A body of the wrong shape answers 400
 * (`concept-attempt-requests.ts › attemptRequestOf`), a field past its cap 413. Logic lives in
 * `concept-attempts.ts`, `concept-runde-store.ts` and, for a mock sitting, `concept-mock-submit.ts`; this route only
 * kicks (D41): after an answer that enqueued its grade, after `end` (tomorrow's night run may start now, K-U3), and
 * after a submit that enqueued the sitting's grades.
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

/** The drain slice outlives the response (D41); a failed kick waits for the next poll or tick. */
function kickAfter(userId: string, reason: KickReason, req: NextRequest) {
  const origin = kickOrigin(req.headers);
  after(async () => {
    try {
      await startDrainIfIdle(userId, reason, origin);
    } catch (err) {
      console.error("[concepts/runde] kick failed:", err);
    }
  });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  try {
    const { id } = await params;
    const now = new Date();
    const view = await fetchRunde(g.userId, id, now);
    if (!view) return NextResponse.json({ error: "Not Found or Unauthorized" }, { status: 404 });
    if (view.mode === "mock") view.mockResult = await mockResultView(g.userId, id, now);
    const origin = kickOrigin(req.headers);
    after(async () => {
      try {
        await kickIfStale(g.userId, origin);
      } catch (err) {
        console.error("[concepts/runde] poll kick failed:", err);
      }
    });
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/runde] read failed:", err);
    return NextResponse.json({ error: "Failed to load the Runde" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Expected a JSON object" }, { status: 400 });
  }
  try {
    const { id } = await params;
    const now = new Date();
    if (body.action === "attempt" || body.action === "study") {
      let res: Awaited<ReturnType<typeof recordAttempt>>;
      if (body.action === "attempt") {
        const request = attemptRequestOf(body);
        if (!request) return NextResponse.json({ error: "Malformed answer" }, { status: 400 });
        res = await recordAttempt(g.userId, id, request, now);
      } else {
        if (typeof body.itemId !== "string" || !body.itemId) return NextResponse.json({ error: "Expected {action:\"study\", itemId}" }, { status: 400 });
        res = await recordStudy(g.userId, id, body.itemId, now);
      }
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      if (res.enqueued) kickAfter(g.userId, "grade", req);
      return NextResponse.json(res.response, { headers: NO_STORE });
    }
    if (body.action === "submit") {
      const res = await submitMock(g.userId, id, now);
      if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
      if (res.enqueued) kickAfter(g.userId, "grade", req);
      return NextResponse.json(res.view, { headers: NO_STORE });
    }
    if (body.action === "end") {
      if (await mockRundeOf(g.userId, id)) return NextResponse.json({ error: "mock" }, { status: 409 });
      const view = await endRunde(g.userId, id, now);
      if (!view) return NextResponse.json({ error: "Not Found or Unauthorized" }, { status: 404 });
      kickAfter(g.userId, "tap", req);
      return NextResponse.json(view, { headers: NO_STORE });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("[concepts/runde] action failed:", err);
    return NextResponse.json({ error: "Failed to save the answer" }, { status: 500 });
  }
}
