export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { attemptViews } from "@/lib/concepts/concept-attempts";
import { POLL_IDS_MAX } from "@/lib/concepts/study-views";
import { kickIfStale, kickOrigin } from "@/lib/team/team-kick";

/**
 * His recorded answers and whatever grading has landed for them (docs/concepts-items.md ›
 * "Runde", book §6.1, §6.9), the pending poll of the Runde, its summary and the day view:
 *
 *   GET ?ids=<id>,<id>,…  (≤ 40)  → {attempts: AttemptView[]}
 *
 * In the order asked; a foreign or unknown id is left out (`concept-attempts.ts ›
 * attemptViews`). A view shows the key, the anchor and the element meanings only because the
 * attempt is recorded. Session (401), the `concepts` grant (403), engine "team" (409
 * `{error:"engine"}`); more than 40 ids answer 400. The poll kicks only a stale drainer with
 * ready work (`src/lib/team/team-kick.ts › kickIfStale`, D29).
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const access = await accessForUser(userId);
  if (!access.concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }
  if (access.conceptEngine !== "team") {
    return NextResponse.json({ error: "engine" }, { status: 409 });
  }
  const ids = [...new Set((req.nextUrl.searchParams.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean))];
  if (ids.length > POLL_IDS_MAX) {
    return NextResponse.json({ error: `At most ${POLL_IDS_MAX} ids` }, { status: 400 });
  }
  try {
    const attempts = ids.length ? await attemptViews(userId, ids, new Date()) : [];
    const origin = kickOrigin(req.headers);
    after(async () => {
      try {
        await kickIfStale(userId, origin);
      } catch (err) {
        console.error("[concepts/attempts] poll kick failed:", err);
      }
    });
    return NextResponse.json({ attempts }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/attempts] read failed:", err);
    return NextResponse.json({ error: "Failed to load the answers" }, { status: 500 });
  }
}
