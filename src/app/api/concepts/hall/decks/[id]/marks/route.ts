export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { parseMarkChanges } from "@/lib/concepts/lecture-hall";
import { applyDeckMarks, readDeckMarks } from "@/lib/concepts/lecture-hall-decks";
import { deckParam, hallGate } from "@/lib/concepts/lecture-hall-gate";

/**
 * The „!“ (the lecturer stressed it) and „?“ (not understood) marks on one Hörsaal deck (docs/concepts-hall.md). Session
 * (401), the `concepts` grant (403); a malformed id 400, another account's or an unknown deck 404.
 *
 * GET → { marks }. PUT { changes: [{ page, kind, on, at }] } applies the presses in order (the hall's outbox; a malformed
 * body 400, a page beyond the deck 422 — nothing written) → { marks } as stored.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await hallGate();
  if ("error" in gate) return gate.error;
  const p = await deckParam(params);
  if ("error" in p) return p.error;
  try {
    const marks = await readDeckMarks(gate.userId, p.deckId);
    return marks ? NextResponse.json({ marks }) : NextResponse.json({ error: "Not found" }, { status: 404 });
  } catch (err) {
    console.error("[concepts/hall/decks/id/marks] GET failed:", err);
    return NextResponse.json({ error: "Markierungen konnten nicht gelesen werden." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await hallGate();
  if ("error" in gate) return gate.error;
  const p = await deckParam(params);
  if ("error" in p) return p.error;
  const changes = parseMarkChanges(await req.json().catch(() => null));
  if (!changes) {
    return NextResponse.json({ error: "Malformed marks" }, { status: 400 });
  }
  try {
    const outcome = await applyDeckMarks(gate.userId, p.deckId, changes);
    if (!outcome.ok) {
      return NextResponse.json({ error: outcome.status === 404 ? "Not found" : "Page beyond the deck" }, { status: outcome.status });
    }
    return NextResponse.json({ marks: outcome.marks });
  } catch (err) {
    console.error("[concepts/hall/decks/id/marks] PUT failed:", err);
    return NextResponse.json({ error: "Markierungen konnten nicht gespeichert werden." }, { status: 500 });
  }
}
