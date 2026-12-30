export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { canAffordModules } from "@/lib/billing/module-credits";
import { adoptLegacyConcepts } from "@/lib/concepts/concept-adopt";
import { BACKFILL_SHAPE, backfillRequestOf, startBackfill } from "@/lib/concepts/concept-backfill";
import type { BackfillResponse } from "@/lib/concepts/library-views";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * „Nachbauen“ under the team engine (book §4.6 „import“, §5.6, §6.1; D41, D59, D73;
 * `docs/concepts-transition.md › "Umstieg und Rückweg"`):
 *
 *   POST {lectureId} | {moduleCode} | {semester, subjectMain} | {all: true}
 *     → BackfillResponse {enqueued, lectureIds}; kicks the drain
 *
 * One import run per ladder upload the target names (that lecture's upload, every upload of the
 * module code, a module card's own — its semester and subject —, or all), oldest exam first; an
 * upload rebuilt or rebuilding is never started twice, so a second call answers `enqueued` 0. His
 * tracked ladder concepts are adopted first
 * (`src/lib/concepts/concept-adopt.ts › adoptLegacyConcepts`): an import builds them as Kern, and the
 * module codes it reads are filled.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), one module's
 * credits (402, the upload route's text: a Nachbauen spends model calls like an upload), then the
 * body (400 `{error: BACKFILL_SHAPE}`); a lecture that is no ladder lecture of his answers 404
 * `{error:"lecture"}`. Logic lives in `src/lib/concepts/concept-backfill.ts › startBackfill`, which
 * only enqueues; this route kicks (D41), after the response, when it enqueued a run.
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
  const request = backfillRequestOf(await req.json().catch(() => null));
  if (!request) {
    return NextResponse.json({ error: BACKFILL_SHAPE }, { status: 400 });
  }
  try {
    const now = new Date();
    await adoptLegacyConcepts(g.userId, now);
    const res = await startBackfill(g.userId, request, now);
    if (!res) return NextResponse.json({ error: "lecture" }, { status: 404 });
    if (res.enqueued > 0) {
      // The drain slice outlives the response (D41); a failed kick waits for the next poll or tick.
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(g.userId, "import", origin);
        } catch (err) {
          console.error("[concepts/backfill] kick failed:", err);
        }
      });
    }
    const body: BackfillResponse = { enqueued: res.enqueued, lectureIds: res.lectureIds };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/backfill] start failed:", err);
    return NextResponse.json({ error: "Failed to start the rebuild" }, { status: 500 });
  }
}
