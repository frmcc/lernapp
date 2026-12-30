export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { MAX_HALL_PDF_BYTES } from "@/lib/concepts/lecture-hall";
import { createUniDeck, createUploadDeck, type DeckOutcome } from "@/lib/concepts/lecture-hall-decks";
import { hallGate } from "@/lib/concepts/lecture-hall-gate";

const answer = (o: DeckOutcome) => (o.ok ? NextResponse.json({ id: o.id }) : NextResponse.json({ error: o.error }, { status: o.status }));

/**
 * POST /api/concepts/hall/decks — a Hörsaal deck (docs/concepts-hall.md), answered `{ id }`: multipart `file` (a PDF
 * uploaded in the hall) or JSON `{ did }` (a Uni-Portal PDF; the `uniPortal` grant too, else 403). The same file or
 * material answers the deck it already has. Session (401), the `concepts` grant (403); 400 nothing to take, 404 an unknown
 * material, 413 over 25 MB, 415 no PDF, 422 an unreadable PDF, 502 the portal failed (its reason in `error`).
 */
export async function POST(req: NextRequest) {
  const gate = await hallGate();
  if ("error" in gate) return gate.error;
  try {
    if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const file = (await req.formData().catch(() => null))?.get("file");
      if (!(file instanceof File) || file.size === 0) {
        return NextResponse.json({ error: "Keine Datei." }, { status: 400 });
      }
      if (file.size > MAX_HALL_PDF_BYTES) {
        return NextResponse.json({ error: "Die PDF ist größer als 25 MB." }, { status: 413 });
      }
      return answer(await createUploadDeck(gate.userId, file.name, Buffer.from(await file.arrayBuffer())));
    }
    const body = (await req.json().catch(() => null)) as { did?: unknown } | null;
    const did = typeof body?.did === "string" && /^\d{1,12}$/.test(body.did) ? body.did : null;
    if (!did) {
      return NextResponse.json({ error: "Keine Datei." }, { status: 400 });
    }
    if (!gate.uniPortal) {
      return NextResponse.json({ error: "Uni-Portal is not unlocked for this account" }, { status: 403 });
    }
    return answer(await createUniDeck(gate.userId, did));
  } catch (err) {
    console.error("[concepts/hall/decks] POST failed:", err);
    return NextResponse.json({ error: "Die Folien konnten nicht gespeichert werden." }, { status: 500 });
  }
}
