export const dynamic = "force-dynamic";

/**
 * The phone's „Heute“ widget (`src/lib/concepts/widget-feed.ts`): today's open Runden per module, each with the
 * address that opens its next Runde.
 *
 *   GET /api/widget/today   Authorization: Bearer <widget token>   → WidgetFeed
 *
 * The widget made the token itself and he confirmed it in the signed-in app (POST /api/widget/pair); only its
 * SHA-256 is stored. No session, read-only: the answer comes from the latest copy of the day, and an older copy is read
 * anew after the response (`after()`, the day only — a poll every 30 minutes is no activity and starts no drain).
 * Anything but a paired token answers 401, which the widget turns into „tippen, um zu verbinden“.
 */
import { NextRequest, NextResponse, after } from "next/server";
import { readWidgetFeed, widgetUserOf } from "@/lib/concepts/widget-feed";

export async function GET(req: NextRequest) {
  const owner = await widgetUserOf(req.headers.get("authorization"));
  if (!owner) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const { feed, refresh } = await readWidgetFeed(owner.userId, owner.language !== "english");
    if (refresh) after(refresh);
    return NextResponse.json(feed, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[widget/today] read failed:", err);
    return NextResponse.json({ error: "Failed to read today" }, { status: 500 });
  }
}
