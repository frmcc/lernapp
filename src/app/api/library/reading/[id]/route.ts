export const dynamic = "force-dynamic";

/**
 * One evening's chapter, for its owner (docs/daily-reading.md §5.3 floor).
 *
 *   GET    the cut chapter as an EPUB download — the Boox runs Android with a
 *          browser, so this link always works, whatever happens to Drive sync.
 *   PATCH  "mark as read" — sets readAt (history/display; the 90-day repeat
 *          exclusion keys on lastServedAt, not on this).
 *
 * TENANT-SCOPED like api/source/[id]: the reading must belong to the signed-in
 * user. Both verbs also refuse before revealAt — the card is a teaser until
 * 20:00, and the file must not be fetchable out of the page source earlier.
 */
import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { downloadFile } from "@/lib/platform/blob-storage";

async function ownedReading(req: NextRequest, id: string, userId: string) {
  const reading = await prisma.dailyReading.findFirst({
    where: { id, userId },
    select: { id: true, status: true, revealAt: true, readAt: true, extractUrl: true, forDate: true, chapterId: true },
  });
  if (!reading) return { error: new NextResponse("Not found.", { status: 404 }) };
  if (reading.status !== "ready") return { error: new NextResponse("This evening has no chapter.", { status: 404 }) };
  if (reading.revealAt.getTime() > Date.now()) {
    return { error: new NextResponse("Not yet — the chapter unlocks at 20:00.", { status: 403 }) };
  }
  return { reading };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const { reading, error } = await ownedReading(req, id, session.user.id);
    if (error) return error;
    if (!reading.extractUrl) return new NextResponse("No file was stored for this evening.", { status: 404 });

    // An EPUB chapter, or the original pages of a PDF-born one.
    const fileUrl = reading.extractUrl;
    let buffer: Buffer | null = null;
    try { buffer = await downloadFile(fileUrl); } catch { buffer = null; }
    const isPdf = /\.pdf(\?|$)/i.test(fileUrl);
    const ext = isPdf ? "pdf" : "epub";
    const mime = isPdf ? "application/pdf" : "application/epub+zip";
    if (!buffer || !buffer.length) return new NextResponse("The chapter file could not be loaded.", { status: 502 });

    // Filename from the catalogue rows (soft reference — absence degrades the
    // name, never the download).
    const chapter = await prisma.libraryChapter.findUnique({
      where: { id: reading.chapterId },
      select: { title: true, book: { select: { author: true } } },
    });
    const date = reading.forDate.toISOString().slice(0, 10);
    const safe = (s: string) => s.replace(/[/\\?%*:|"<>]/g, "").replace(/\s+/g, " ").trim();
    const name = chapter
      ? `${date} — ${safe((chapter.book.author.split(",")[0] || chapter.book.author).trim())} — ${safe(chapter.title).slice(0, 80)}.${ext}`
      : `${date} — chapter.${ext}`;
    // HTTP headers are ByteStrings (ISO-8859-1): the em-dash above threw
    // "Cannot convert argument to a ByteString" and turned every download into
    // a 500. RFC 5987 shape — an ASCII fallback in `filename`, the real name
    // percent-encoded in `filename*`, which every modern reader prefers.
    const asciiName = name.replace(/[^\x20-\x7e]/g, "-");
    const utf8Name = encodeURIComponent(name).replace(/['()]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": mime,
        // attachment, not inline: the Boox browser should hand it to the
        // reading app, not try to render it.
        "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
        // Per-user content — never cache in a shared/CDN layer.
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[library/reading] download failed:", err);
    return new NextResponse(err instanceof Error ? err.message : "Internal Server Error", { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const { reading, error } = await ownedReading(req, id, session.user.id);
    if (error) return error;

    // Idempotent — the first press wins, a re-press changes nothing.
    if (!reading.readAt) {
      await prisma.dailyReading.update({ where: { id: reading.id }, data: { readAt: new Date() } });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[library/reading] mark-read failed:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
