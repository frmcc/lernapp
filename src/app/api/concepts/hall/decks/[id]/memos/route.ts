export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { accessForUser } from "@/lib/access/access";
import { memoActionOf } from "@/lib/concepts/lecture-hall-memo";
import { readMemos, startMemos } from "@/lib/concepts/lecture-hall-memo-store";
import { deckParam, hallGate } from "@/lib/concepts/lecture-hall-gate";
import { kickIfStale, kickOrigin, startDrainIfIdle } from "@/lib/team/team-kick";

/**
 * The memos of a Hörsaal deck (docs/concepts-hall.md › "Step 2: Zum Merken"), one per slide:
 *
 *   GET  → `HallMemoView` (its state, progress and every slide's memo); while its run is open a stale drain is kicked after
 *          the answer (`kickIfStale`), as every team poll does.
 *   POST `{ action: "start" | "retry" | "rewrite" }` → the view after it; a started or resumed run kicks the drain after
 *          the answer (`startDrainIfIdle`, reason "hall").
 *
 * Session (401), the `concepts` grant (403); a malformed id or body 400, another account's or an unknown deck 404. POST
 * needs engine "team" (409 `{ error: "engine" }`; GET answers state "engine"). Logic lives in the lib.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await hallGate();
  if ("error" in gate) return gate.error;
  const p = await deckParam(params);
  if ("error" in p) return p.error;
  try {
    const engine = (await accessForUser(gate.userId)).conceptEngine;
    const view = await readMemos(gate.userId, p.deckId, engine);
    if (!view) return NextResponse.json({ error: "Not found" }, { status: 404 });
    if (view.state === "preparing") {
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await kickIfStale(gate.userId, origin);
        } catch (err) {
          console.error("[concepts/hall/memos] kick failed:", err);
        }
      });
    }
    return NextResponse.json(view);
  } catch (err) {
    console.error("[concepts/hall/memos] GET failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await hallGate();
  if ("error" in gate) return gate.error;
  const p = await deckParam(params);
  if ("error" in p) return p.error;
  const action = memoActionOf(await req.json().catch(() => null));
  if (!action) return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  try {
    const engine = (await accessForUser(gate.userId)).conceptEngine;
    if (engine !== "team") return NextResponse.json({ error: "engine" }, { status: 409 });
    const outcome = await startMemos(gate.userId, p.deckId, action);
    if (!outcome.ok) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
    if (outcome.started) {
      const origin = kickOrigin(req.headers);
      after(async () => {
        try {
          await startDrainIfIdle(gate.userId, "hall", origin);
        } catch (err) {
          console.error("[concepts/hall/memos] kick failed:", err);
        }
      });
    }
    return NextResponse.json(await readMemos(gate.userId, p.deckId, engine));
  } catch (err) {
    console.error("[concepts/hall/memos] POST failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
