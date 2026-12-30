export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { startRunde } from "@/lib/concepts/concept-runde-store";

/** A Runde key: "<semester>|<subjectMain>#<n>@<yyyy-mm-dd>" (`concept-rounds.ts › groupIntoRounds`). */
const KEY_MAX_CHARS = 300;

/**
 * Starts a Konzept-Lernen Runde (docs/concepts-items.md › "Runde", book §6.1, §6.4):
 *
 *   POST {action:"start", key}  → RundeView
 *
 * Idempotent: a Runde already started under this key today is returned as it stands, on any
 * device; else today's planned round of that key is frozen (`concept-runde-store.ts ›
 * startRunde` over `concept-plan-queries.ts › planRoundItems`). 404 when today's plan has no such
 * round any more (the day view is stale) or nothing in it can be served yet.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`); every row
 * is the user's own. No kick: starting enqueues nothing but the late grade of an answer an abandoned Runde left without
 * its task (`concept-attempt-finish.ts › finishOrphans`), which his next answer's kick or the tick drains.
 */
export async function POST(req: NextRequest) {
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
  const body = (await req.json().catch(() => null)) as { action?: unknown; key?: unknown } | null;
  const key = typeof body?.key === "string" ? body.key.trim() : "";
  if (body?.action !== "start" || !key || key.length > KEY_MAX_CHARS) {
    return NextResponse.json({ error: "Expected {action:\"start\", key}" }, { status: 400 });
  }
  try {
    const view = await startRunde(userId, key, new Date());
    if (!view) {
      return NextResponse.json({ error: "Not Found" }, { status: 404 });
    }
    return NextResponse.json(view, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/runde] start failed:", err);
    return NextResponse.json({ error: "Failed to start the Runde" }, { status: 500 });
  }
}
