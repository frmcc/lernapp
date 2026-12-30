export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { deckArchive } from "@/lib/concepts/lecture-hall-decks";
import { deckParam, hallGate } from "@/lib/concepts/lecture-hall-gate";
import { downloadFile } from "@/lib/platform/blob-storage";

/**
 * GET /api/concepts/hall/decks/<id>/file — a Hörsaal deck's archived PDF, inline (docs/concepts-hall.md): the hall draws
 * it, the pipeline handover attaches it to the upload form. Session (401), the `concepts` grant (403); a malformed id 400,
 * another account's or an unknown deck 404, an unreadable archive 502. A storage message never reaches the client.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const gate = await hallGate();
  if ("error" in gate) return gate.error;
  const p = await deckParam(params);
  if ("error" in p) return p.error;
  const archive = await deckArchive(gate.userId, p.deckId).catch((err: unknown) => {
    console.error("[concepts/hall/decks/id/file] lookup failed:", err);
    return undefined;
  });
  if (archive === undefined) return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  if (!archive) return new Response("Diese Folien gibt es nicht.", { status: 404 });
  const buffer = await downloadFile(archive.archiveUrl).catch((err: unknown) => {
    console.error("[concepts/hall/decks/id/file] download failed:", err);
    return null;
  });
  if (!buffer || buffer.length === 0) return new Response("Die Folien konnten nicht geladen werden.", { status: 502 });
  const ascii = archive.fileName.normalize("NFKD").replace(/[^a-zA-Z0-9 ._-]/g, "").trim() || "Folien.pdf";
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${ascii}"`,
      // Per-user content — never cache in a shared/CDN layer.
      "Cache-Control": "private, no-store",
    },
  });
}
