export const dynamic = "force-dynamic";

/**
 * The morning "Wiederholungen fällig" reminder counted v1's due quiz items — the only
 * thing it ever counted. v1 is removed (docs/decisions.md 2026-11-29) and Konzept-Lernen
 * has no morning push yet (docs/concepts.md step 5, planned; a new surface is frozen), so
 * the URL stays as a frozen contract (docs/infrastructure.md › "NOT YET CREATED" names
 * its job) and sends nothing. The old sweep: `git show v1-final:src/app/api/push/due/route.ts`.
 *
 * Bearer-secret auth (DUE_PUSH_SECRET), unchanged: an unset secret means the endpoint is
 * OFF rather than open.
 */
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";

function authorized(req: NextRequest): boolean {
  const secret = process.env.DUE_PUSH_SECRET?.trim();
  if (!secret) return false; // unset secret = endpoint off, never open
  const got = Buffer.from((req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim());
  const want = Buffer.from(secret);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    pushed: [],
    note: "v1 removed 2026-11-29: nothing counts as due here; Konzept-Lernen has no morning push yet.",
  });
}
