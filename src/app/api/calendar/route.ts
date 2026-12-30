export const dynamic = "force-dynamic";

import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { buildCalendar, icsResponse } from "@/lib/reviews/ics";
import { resolveCalendarToken } from "@/lib/reviews/calendar-token";

/**
 * The ICS feed that listed v1's upcoming reviews — now an empty calendar (below), kept for subscribers.
 *
 * Usage:
 * - Browser: Visit /api/calendar to download .ics file
 * - Apple Calendar: Add subscription → <origin>/api/calendar (locally
 *   http://localhost:3002/api/calendar under scripts/dev-local.sh)
 * - Google Calendar: Settings → Import → paste URL or upload file
 */
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const token = url.searchParams.get("token");
  let userId: string | null = null;

  if (token) {
    // Preferred: read-only HMAC calendar token (can't be used as a Bearer API key).
    userId = await resolveCalendarToken(token);
    // Backward compat: legacy full-access apiToken (existing subscriptions).
    if (!userId) {
      const config = await prisma.appConfig.findUnique({ where: { apiToken: token } });
      if (config) userId = config.userId;
    }
  }

  if (!userId) {
    const session = await getServerSession(authOptions);
    userId = session?.user?.id || null;
  }

  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // v1's review dates were the only events here; v1 is removed (docs/decisions.md 2026-11-29). The feed stays
  // a valid, empty calendar so a subscribed calendar app keeps working; the done feed (/api/calendar/done)
  // still lists every graded review. The old feed: `git show v1-final:src/app/api/calendar/route.ts`.
  return icsResponse(buildCalendar("SRS Quiz Reviews", []), "srs-reviews.ics");
}
