export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { readDeck } from "@/lib/concepts/lecture-hall-decks";
import { deckParam, hallGate } from "@/lib/concepts/lecture-hall-gate";

/**
 * GET /api/concepts/hall/decks/<id> — one Hörsaal deck as the pipeline handover reads it (`src/hooks/useUploadPipeline.ts`,
 * docs/concepts-hall.md): `HallDeckView` (title, module suggestion, file name, page count). Session (401), the `concepts`
 * grant (403); a malformed id 400, another account's or an unknown deck 404.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await hallGate();
  if ("error" in gate) return gate.error;
  const p = await deckParam(params);
  if ("error" in p) return p.error;
  try {
    const deck = await readDeck(gate.userId, p.deckId);
    return deck ? NextResponse.json(deck) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (err) {
    console.error("[concepts/hall/decks/id] GET failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
