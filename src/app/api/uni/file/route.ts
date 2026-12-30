export const dynamic = "force-dynamic";
export const maxDuration = 120;

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { uniGate } from "@/lib/uni/uni-gate";
import { TrainexError } from "@/lib/uni/trainex";
import { dropCachedClient, trainexClientFor } from "@/lib/uni/uni-sync";
import { fetchUniMaterial } from "@/lib/uni/uni-material-fetch";
import { markMaterialsRead } from "@/lib/uni/uni-material-read";
import { materialFileHeaders } from "@/lib/uni/uni-material-types";

/**
 * Streams one Lernmaterial file out of the portal, through the user's own
 * TraiNex session. The portal's download links carry a per-session token
 * (did_sec), so the fresh link is re-resolved from the archive page at
 * download time — nothing volatile is ever stored.
 *
 * SSRF stance: the client only ever fetches TRAINEX_BASE-derived URLs and the
 * did is validated numeric; no user-supplied URL is fetched. A mail
 * attachment's stored URL must point at trainex32.de: the session's cookies go
 * nowhere else.
 *
 * The bytes are third-party, served on the app's origin: only a PDF, a picture
 * or plain text opens in the tab; every other file downloads
 * (`src/lib/uni/uni-material-types.ts › materialFileHeaders`).
 *
 * A file fetched by did is marked read (UniMaterial.readAt, first reading kept).
 */
export async function GET(req: NextRequest) {
  const gate = await uniGate();
  if ("error" in gate) return gate.error;
  const de = gate.language !== "english";
  const did = req.nextUrl.searchParams.get("did") ?? "";
  const att = req.nextUrl.searchParams.get("att") ?? "";
  try {
    let rawName: string;
    let fetchOnce: () => Promise<{ buffer: Buffer; contentType: string }>;

    if (att) {
      // Mail attachment (public/get_mail_attachment.cfm?idc=…&fn=…). Tenant
      // check: the idc must appear in one of THIS user's synced mails.
      if (!/^\d{1,12}$/.test(att)) {
        return NextResponse.json({ error: "Invalid att" }, { status: 400 });
      }
      const owner = await prisma.uniMessage.findFirst({
        where: { userId: gate.userId, attachments: { contains: `idc=${att}&` } },
        select: { attachments: true },
      });
      if (!owner) {
        return new Response(de ? "Unbekannter Anhang." : "Unknown attachment.", { status: 404 });
      }
      const entry = (JSON.parse(owner.attachments) as { fn: string; url: string }[])
        .find((a) => new RegExp(`[?&]idc=${att}&`).test(a.url));
      // The TraiNex cookie jar goes wherever this URL points: TraiNex only (the
      // uni worker route's check; api/uni/data never lists any other host).
      if (!entry || !/^https:\/\/(www\.)?trainex32\.de\//i.test(entry.url)) {
        return new Response(de ? "Unbekannter Anhang." : "Unknown attachment.", { status: 404 });
      }
      rawName = entry.fn || "anhang.pdf";
      fetchOnce = async () => {
        // The tenant check above already proved this attachment is the user's.
        const client = await trainexClientFor(gate.userId);
        return client.downloadBinary(entry.url);
      };
    } else {
      if (!/^\d{1,12}$/.test(did)) {
        return NextResponse.json({ error: "Invalid did" }, { status: 400 });
      }
      // Tenant check and the session retry live in the
      // shared helper — the same one quiz generation from portal material
      // uses, so a download and a quiz can never disagree about a file.
      const uniFile = await fetchUniMaterial(gate.userId, did);
      // Opening a file is reading it (the app's own „gelesen“, src/lib/uni/AGENTS.md); a failed mark never fails the
      // download.
      try {
        await markMaterialsRead(gate.userId, { dids: [did] }, true, new Date());
      } catch (err) {
        console.error("[uni/file] read mark not stored:", err);
      }
      rawName = uniFile.filename;
      fetchOnce = async () => ({ buffer: uniFile.buffer, contentType: uniFile.contentType });
    }

    let file: { buffer: Buffer; contentType: string };
    try {
      file = await fetchOnce();
    } catch (err) {
      // A cached client with a dead session gets one fresh login.
      if (err instanceof TrainexError && err.code === "session") {
        dropCachedClient(gate.userId);
        file = await fetchOnce();
      } else {
        throw err;
      }
    }
    return new Response(new Uint8Array(file.buffer), { headers: materialFileHeaders(rawName, file.contentType) });
  } catch (err) {
    console.error("[uni/file] failed:", err);
    if (err instanceof TrainexError) {
      return new Response(err.message, { status: err.code === "auth" ? 400 : 502 });
    }
    return new Response(de ? "Download fehlgeschlagen." : "Download failed.", { status: 500 });
  }
}
