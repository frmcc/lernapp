export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { placeUserMocks } from "@/lib/concepts/concept-mock-placement";
import { acceptProposedMock, fetchMockView, moveMock, startMock } from "@/lib/concepts/concept-mock-store";
import type { MockRequest, MockView } from "@/lib/concepts/study-views";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };
const SHAPE = 'Expected {action:"start", mockId, predicted} | {action:"move", mockId, day} | {action:"accept", mockId}';

/**
 * A Probeklausur's sitting and its day under the team engine (book §5.4.8, §6.1 „mock“, D25, O22;
 * `docs/concepts-exam.md › "Probeklausuren: Ablauf"`):
 *
 *   POST {action:"start", mockId, predicted}  → RundeView (mode "mock", any day; his forecast 0–100)
 *   POST {action:"move", mockId, day}          → MockView (another valid day, yyyy-mm-dd, pinned); kicks the drain
 *   POST {action:"accept", mockId}             → MockView (a proposed weekend day taken, pinned); kicks the drain
 *
 * `start` opens the mock's ONE Runde (`src/lib/concepts/concept-mock-store.ts › startMock`: an
 * unassembled mock is assembled at once, a running one answers its Runde). After a move or an accept
 * the mocks are placed again (`src/lib/concepts/concept-mock-placement.ts › placeUserMocks`: the pinned
 * day holds, an unpinned mock on that day moves, an assembly now due is enqueued) and the moved mock
 * is read back; a failed placement is logged, the move stands (the next deck read places again).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped; a
 * body of another shape 400; the store's refusals answer their status with `{error}`: 404 "mock",
 * 409 "state" | "empty" | "day", 400 "predicted" | "day". Logic lives in `concept-mock-store.ts`;
 * this route only kicks (D41): after a move or an accept, reason "tap".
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

/** The body as a `MockRequest`, or null for any other shape (the values are the store's to judge). */
function mockRequestOf(body: unknown): MockRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (typeof b.mockId !== "string" || !b.mockId) return null;
  if (b.action === "start") return typeof b.predicted === "number" ? { action: "start", mockId: b.mockId, predicted: b.predicted } : null;
  if (b.action === "move") return typeof b.day === "string" ? { action: "move", mockId: b.mockId, day: b.day } : null;
  if (b.action === "accept") return { action: "accept", mockId: b.mockId };
  return null;
}

/** The drain slice outlives the response (D41); a failed kick waits for the next poll or tick. */
function kickAfter(userId: string, req: NextRequest) {
  const origin = kickOrigin(req.headers);
  after(async () => {
    try {
      await startDrainIfIdle(userId, "tap", origin);
    } catch (err) {
      console.error("[concepts/mock] kick failed:", err);
    }
  });
}

/** The mocks placed again after he fixed a day; a failure is logged and the move stands. */
async function placeAgain(userId: string, now: Date): Promise<void> {
  try {
    await placeUserMocks(userId, now);
  } catch (err) {
    console.error("[concepts/mock] placement after the move failed (the next deck read places again):", err);
  }
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const request = mockRequestOf(await req.json().catch(() => null));
  if (!request) {
    return NextResponse.json({ error: SHAPE }, { status: 400 });
  }
  try {
    const now = new Date();
    if (request.action === "start") {
      const res = await startMock(g.userId, request.mockId, request.predicted, now);
      if ("ok" in res) return NextResponse.json({ error: res.error }, { status: res.status });
      return NextResponse.json(res, { headers: NO_STORE });
    }
    const res = request.action === "move"
      ? await moveMock(g.userId, request.mockId, request.day, now)
      : await acceptProposedMock(g.userId, request.mockId);
    if ("ok" in res) return NextResponse.json({ error: res.error }, { status: res.status });
    await placeAgain(g.userId, now);
    const view: MockView = (await fetchMockView(g.userId, request.mockId)) ?? res;
    kickAfter(g.userId, req);
    return NextResponse.json(view, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/mock] action failed:", err);
    return NextResponse.json({ error: "Failed to change the mock exam" }, { status: 500 });
  }
}
