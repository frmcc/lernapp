export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { applyTracking } from "@/lib/concepts/concept-tracking";
import type { TrackingRequest, TrackingResponse } from "@/lib/concepts/library-views";
import { kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

const NO_STORE = { "Cache-Control": "private, no-store" };
/** The actions each target takes (book §6.1 „tracking“); anything else is no tracking request. */
const PAIRS: Record<TrackingRequest["target"], readonly TrackingRequest["action"][]> = {
  concept: ["plan", "unplan", "mute", "unmute"],
  fact: ["mute", "unmute", "figure_ok", "figure_wrong", "image_ok", "image_wrong", "conflict_keep"],
  set: ["mute", "unmute"],
};
/** The longest id a request may name (a cuid is 25). */
const ID_MAX = 64;
const SHAPE = 'Expected {target:"concept", id, action:"plan"|"unplan"|"mute"|"unmute"} | {target:"fact", id, action:"mute"|"unmute"|"figure_ok"|"figure_wrong"|"image_ok"|"image_wrong"|"conflict_keep"} | {target:"set", id, action:"mute"|"unmute"}';

/**
 * His taps in the library and on the day view under the team engine (book §5.4.9, §6.1 „tracking“, §6.7, O9, D48;
 * `docs/concepts-desk.md › "Bibliothek"`):
 *
 *   POST {target:"concept", id, action:"plan"|"unplan"|"mute"|"unmute"}                  → {ok:true} | {ok:true, capBlocked}
 *   POST {target:"fact", id, action:"mute"|"unmute"|"figure_ok"|"figure_wrong"|
 *                                    "image_ok"|"image_wrong"|"conflict_keep"}              → {ok:true}
 *   POST {target:"set", id, action:"mute"|"unmute"}                                       → {ok:true}
 *
 * „Einplanen“ / „Aus dem Kern nehmen“ (a plan at the upload's Kern cap answers `capBlocked`, the cap, and writes
 * nothing), „Nicht mehr abfragen“ / „Wieder abfragen“, a figure fact's „Stimmt“ / „Stimmt nicht“, a picture fact's
 * first-use tap and the side of a number conflict he keeps. Logic and every rule: `src/lib/concepts/concept-tracking.ts
 * › applyTracking`. The same tap twice answers 200 and writes nothing.
 *
 * Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`), tenant-scoped; a body of another
 * shape — a target with an action it does not take, an id that is no string of 1–64 characters — 400. Refusals answer
 * their status with `{error}`: 404 "not_found" (not his), 400 "not_image", 409 "state" (still being built, muted, decided
 * otherwise) | "busy". This route only kicks (D41): after a tap that wrote, reason "tap".
 */
async function gate(): Promise<{ userId: string } | NextResponse> {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const access = await accessForUser(userId);
  if (!access.concepts) return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  if (access.conceptEngine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
  return { userId };
}

/** The body as a `TrackingRequest` with one of its target's actions and an id of 1–64 characters, or null. */
function trackingRequestOf(body: unknown): TrackingRequest | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  if (b.target !== "concept" && b.target !== "fact" && b.target !== "set") return null;
  if (typeof b.id !== "string" || b.id.length < 1 || b.id.length > ID_MAX) return null;
  const action = PAIRS[b.target].find((a) => a === b.action);
  return action ? { target: b.target, id: b.id, action } : null;
}

export async function POST(req: NextRequest) {
  const g = await gate();
  if (g instanceof NextResponse) return g;
  const request = trackingRequestOf(await req.json().catch(() => null));
  if (!request) {
    return NextResponse.json({ error: SHAPE }, { status: 400 });
  }
  try {
    const res = await applyTracking(g.userId, request, new Date());
    if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
    if (res.wrote) {
      // The drain slice outlives the response (D41); a failed kick waits for the next poll or tick.
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(g.userId, "tap", origin);
        } catch (err) {
          console.error("[concepts/tracking] kick failed:", err);
        }
      });
    }
    const body: TrackingResponse = res.capBlocked === undefined ? { ok: true } : { ok: true, capBlocked: res.capBlocked };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (err) {
    console.error("[concepts/tracking] tap failed:", err);
    return NextResponse.json({ error: "Failed to change the tracking" }, { status: 500 });
  }
}
