import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

/**
 * The stop button behind BOTH brakes — the background-task tray's (every
 * account) and the admin debug panel's. Sets `cancelRequested` on ONE of the
 * caller's own, still-running jobs; the pipeline polls the flag between
 * steps (src/lib/jobs/pipeline-cancel.ts) and aborts with nothing persisted.
 *
 * Tenant-scoped by construction: the update is keyed on (id AND userId), so
 * a guessed job id belonging to someone else updates zero rows. Terminal
 * jobs are excluded the same way — stopping a finished job is a no-op, not
 * an error, and the response says which of the two happened.
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let jobId: unknown;
  try {
    ({ jobId } = await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (typeof jobId !== "string" || !jobId.trim()) {
    return NextResponse.json({ error: "jobId is required" }, { status: 400 });
  }

  try {
    const updated = await prisma.backgroundJob.updateMany({
      where: { id: jobId, userId: session.user.id, status: { in: ["pending", "processing"] } },
      data: { cancelRequested: true },
    });
    return NextResponse.json({ ok: true, stopping: updated.count > 0 });
  } catch (err) {
    console.error("[jobs/cancel] failed:", err);
    return NextResponse.json({ error: "Failed to request the stop" }, { status: 500 });
  }
}
