export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { fetchSprintDays } from "@/lib/concepts/concept-sprint-day";

/**
 * His running „Klausur-Sprints“ under the team engine (owner, 2026-12-29; docs/concepts-sprint.md):
 *
 *   GET → {sprints}: per running sprint its next Runde, today's minutes and what is left (`study-views.ts › SprintDayView`)
 *
 * Read by the section on „Heute“ while the day view names a running sprint. Which modules are on it, and their phase, is
 * in the day view and the library summary; the switch is `/api/concepts/scope`; its Runden start through
 * `/api/concepts/runde` by their key. Writes nothing.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped.
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  try {
    return NextResponse.json(await fetchSprintDays(userId, new Date()), { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/sprints] read failed:", err);
    return NextResponse.json({ error: "Failed to read the sprints" }, { status: 500 });
  }
}
