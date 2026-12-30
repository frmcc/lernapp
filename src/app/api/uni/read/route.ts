export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { uniGate } from "@/lib/uni/uni-gate";
import { markMaterialsRead, parseReadBody } from "@/lib/uni/uni-material-read";

/**
 * POST the app's „gelesen“ for Uni-Portal files (`src/lib/uni/uni-material-read.ts › markMaterialsRead`):
 * `{ dids: string[] }` (1–2000 TraiNex dids) or `{ all: true }` (every unread file), optional `read: false` — the undo,
 * with dids only:
 *
 *   200 {changed: string[], readAt: string | null} — the dids whose state flipped, and the time they carry now
 *   400 {error:"body"} · 500 {error:"Konnte nicht gespeichert werden."|"Could not be saved."}
 *
 * uniGate (401 signed out, 403 without `uniPortal`), tenant-scoped. Writes only UniMaterial.readAt; TraiNex is never
 * written (src/lib/uni/AGENTS.md).
 */
export async function POST(req: NextRequest) {
  const gate = await uniGate();
  if ("error" in gate) return gate.error;
  const body = parseReadBody(await req.json().catch(() => null));
  if (!body) return NextResponse.json({ error: "body" }, { status: 400 });
  const now = new Date();
  try {
    const { changed } = await markMaterialsRead(gate.userId, body.sel, body.read, now);
    return NextResponse.json({ changed, readAt: body.read ? now.toISOString() : null });
  } catch (err) {
    console.error("[uni/read] not stored:", err);
    return NextResponse.json({ error: gate.language === "english" ? "Could not be saved." : "Konnte nicht gespeichert werden." }, { status: 500 });
  }
}
