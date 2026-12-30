export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { activeWork } from "@/lib/jobs/active-work";

/**
 * GET → `{ items: ActiveWorkItem[] }`: what still runs server-side for the signed-in user (`src/lib/jobs/active-work.ts ›
 * activeWork`) — the background-task tray reads it on load and while a restored row shows, so a reload never hides a
 * running upload, build or NotebookLM video (owner, 2026-11-01). Session → 401; tenant-scoped; private, no-store.
 */
export async function GET() {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json({ items: await activeWork(userId) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[jobs/active] read failed:", err);
    return NextResponse.json({ error: "Failed to read the running work" }, { status: 500 });
  }
}
