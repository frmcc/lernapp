export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { applyStatsAction, parseStatsAction } from "@/lib/reviews/stats-filter";
import { fetchStatsPayload } from "@/lib/reviews/stats-query";

/**
 * Slim, tenant-scoped stats payload for the Statistik tab, already filtered by the user's own Statistik filter (a reset point
 * and hidden modules; `src/lib/reviews/stats-filter.ts`). Only raw review logs (last 365 days) + all-time totals + the
 * module lists are returned — the aggregation itself is client-side (`fetchStatsPayload` says why).
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    return NextResponse.json(await fetchStatsPayload(session.user.id));
  } catch (err) {
    console.error("[stats] Failed to load stats:", err);
    return NextResponse.json({ error: "Failed to load stats" }, { status: 500 });
  }
}

/**
 * One write to the Statistik filter — { action: "reset" | "restore_history" } or { action: "hide" | "show", module } — answered
 * with the fresh payload, so the tab updates in one round trip. It deletes nothing: no review, level or date is touched.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const act = parseStatsAction(body);
  if (!act) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  try {
    const applied = await applyStatsAction(userId, act);
    if (!applied.ok) {
      return NextResponse.json({ error: applied.error }, { status: applied.status });
    }
    return NextResponse.json(await fetchStatsPayload(userId));
  } catch (err) {
    console.error("[stats] Failed to update the stats filter:", err);
    return NextResponse.json({ error: "Failed to update stats" }, { status: 500 });
  }
}
