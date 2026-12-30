export const dynamic = "force-dynamic";

/**
 * Pairs the phone's „Heute“ widget with the signed-in account (`src/lib/concepts/widget-feed.ts › pairWidget`).
 *
 *   POST /api/widget/pair   { token }   → { ok: true }
 *
 * The widget opens the app with its token in the fragment (`/#widget=<token>`, never sent to a server by the
 * browser); the page asks him first and posts it only on his „Verbinden“ (`src/hooks/useWidgetLink.ts`).
 */
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { pairWidget } from "@/lib/concepts/widget-feed";
import { isWidgetToken } from "@/lib/concepts/widget-link";

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await req.json().catch(() => null)) as { token?: unknown } | null;
  const token = body?.token;
  if (!isWidgetToken(token)) {
    return NextResponse.json({ error: "Invalid widget token" }, { status: 400 });
  }
  try {
    if (!(await pairWidget(session.user.id, token))) {
      return NextResponse.json({ error: "No settings for this account yet" }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[widget/pair] failed:", err);
    return NextResponse.json({ error: "Failed to pair the widget" }, { status: 500 });
  }
}
