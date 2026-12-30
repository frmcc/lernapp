export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { isAdminEmail } from "@/lib/access/admin";
import { teamRunsData } from "@/lib/concepts/concept-team-view";

/**
 * His Konzept-Lernen team runs (docs/concepts-team.md › "Queue"), as
 * src/lib/concepts/concept-team-contract.ts › TeamRunsData, newest first.
 *
 *   GET ?live=1   what is building now: open runs, runs finished in the last 10 minutes, and
 *                 night or week runs that failed in the last 24 hours
 *   GET           the newest 30 runs, whatever their state
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}` — the
 * ladder engine has no runs). Every row is the user's own. Only an admin's view carries the
 * per-task debug rows (`tasks`: role, login, served model, error); nobody's carries an item's
 * key, `expected` or text (src/lib/concepts/concept-team-view.ts › teamRunsData). Reading
 * never kicks a drain.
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
  try {
    const data = await teamRunsData(userId, {
      live: req.nextUrl.searchParams.get("live") === "1",
      admin: isAdminEmail(session?.user?.email),
    });
    return NextResponse.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/team/runs] read failed:", err);
    return NextResponse.json({ error: "Failed to load the team runs" }, { status: 500 });
  }
}
