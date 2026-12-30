export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { isAdminEmail } from "@/lib/access/admin";
import { teamRunView } from "@/lib/concepts/concept-team-view";

/**
 * One Konzept-Lernen team run (docs/concepts-team.md › "Queue"), as
 * src/lib/concepts/concept-team-contract.ts › TeamRunView: its phases, what it waits for,
 * its counts and a code-built message; a grade or mock run also lists the attempts graded so
 * far (`graded`).
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`),
 * tenant-scoped (a foreign or unknown id answers 404). Only an admin's view carries the
 * per-task debug rows (`tasks`); nobody's carries an item's key, `expected` or text
 * (src/lib/concepts/concept-team-view.ts › teamRunView). Reading never kicks a drain.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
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
    const { id } = await params;
    const view = await teamRunView(id, { userId, admin: isAdminEmail(session?.user?.email) });
    if (!view) {
      return NextResponse.json({ error: "Not Found or Unauthorized" }, { status: 404 });
    }
    return NextResponse.json(view, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/team/runs] run read failed:", err);
    return NextResponse.json({ error: "Failed to load the run" }, { status: 500 });
  }
}
