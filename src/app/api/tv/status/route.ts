export const dynamic = "force-dynamic";

/**
 * The TV sticks' question (Zeitkonto, `src/lib/concepts/tv-status.ts`): how does today's study
 * stand, and was it done by 23:00? The owner's two Android TV sticks poll it and turn an
 * `earned` day into the next day's TV time, any other day into none.
 *
 *   GET /api/tv/status   Authorization: Bearer <TV_STATUS_SECRET>   → TvStatus
 *
 * Bearer-secret auth in the shape of push/due: no session, a machine endpoint, and an unset
 * secret means the endpoint is OFF rather than open. It answers for ONE account, the one
 * TV_STATUS_EMAIL names; an unset e-mail closes it too.
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { fetchTvStatus } from "@/lib/concepts/tv-status";

function authorized(req: NextRequest): boolean {
  const secret = process.env.TV_STATUS_SECRET?.trim();
  if (!secret) return false; // unset secret = endpoint off, never open
  const got = Buffer.from((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim());
  const want = Buffer.from(secret);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export async function GET(req: NextRequest) {
  const email = process.env.TV_STATUS_EMAIL?.trim();
  if (!email || !authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (!user) return NextResponse.json({ error: "No account for TV_STATUS_EMAIL" }, { status: 404 });
    const status = await fetchTvStatus(user.id);
    return NextResponse.json(status, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[tv/status] read failed:", err);
    return NextResponse.json({ error: "Failed to read today's study" }, { status: 500 });
  }
}
