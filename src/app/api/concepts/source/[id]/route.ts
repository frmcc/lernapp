export const dynamic = "force-dynamic";

import { prisma } from "@/lib/db";
import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { downloadFile } from "@/lib/platform/blob-storage";

/**
 * Serves the ORIGINAL uploaded material of a Konzept-Lernen lecture: born as the twin of
 * v1's source route (removed 2026-11-29) over ConceptLecture.sourceMaterialContent (the same
 * JSON shape v1 archived). Session (401), the `concepts` grant (403), tenant-scoped: a
 * foreign or unknown id answers 404. Opens inline (the PDF viewer offers a download).
 *
 * `?source=<ConceptSource.id>` (engine "team", book §6.1, K-U6: the Runde's „Folie öffnen“
 * link, `#page=` added by the client): that one file of the lecture's upload, streamed from its
 * archive (`serveSource`); a source of another upload or account, or one without an archived
 * file, answers 404. Without the parameter the route answers as it always did.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!(await accessForUser(userId)).concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }

  try {
    const { id } = await params;
    const sourceId = req.nextUrl.searchParams.get("source");
    if (sourceId) {
      return await serveSource(userId, id, sourceId).catch((err: unknown) => {
        console.error("[concepts/source] Failed to serve an archived source:", err);
        return new Response("Original-Material konnte nicht geladen werden.", { status: 500 });
      });
    }
    const lecture = await prisma.conceptLecture.findFirst({
      where: { id, userId },
      select: { subjectMain: true, title: true, sourceMaterialContent: true },
    });
    if (!lecture || !lecture.sourceMaterialContent) {
      return new Response("Kein Original-Material vorhanden.", { status: 404 });
    }

    let fileUrl = "";
    try {
      fileUrl = JSON.parse(lecture.sourceMaterialContent).fileUrl || "";
    } catch {
      /* not JSON — no downloadable file */
    }
    if (!fileUrl) {
      return new Response("Kein Original-Material für diese Vorlesung vorhanden.", { status: 404 });
    }

    const buffer = await downloadFile(fileUrl);
    if (!buffer || buffer.length === 0) {
      return new Response("Original-Material konnte nicht geladen werden.", { status: 502 });
    }

    // The archived object is a PDF (file upload) or a .txt (text-only upload).
    const isPdf = /\.pdf(\?|$)/i.test(fileUrl);
    const isTxt = /\.txt(\?|$)/i.test(fileUrl);
    const contentType = isPdf ? "application/pdf" : isTxt ? "text/plain; charset=utf-8" : "application/octet-stream";
    const ext = isPdf ? "pdf" : isTxt ? "txt" : "bin";
    const safeName =
      `${lecture.subjectMain}${lecture.title ? " - " + lecture.title : ""}`
        .replace(/[^a-zA-Z0-9 _-]/g, "")
        .trim() || "Vorlesungsmaterial";

    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `inline; filename="${safeName}.${ext}"`,
        // Per-user content — never cache in a shared/CDN layer.
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[concepts/source] Failed to serve source file:", err);
    return new Response(err instanceof Error ? err.message : "Internal Server Error", { status: 500 });
  }
}

/** The archived formats of a team upload (D46) and how they are served. */
const SOURCE_FORMATS = new Map<string, { type: string; ext: string }>([
  ["pdf", { type: "application/pdf", ext: "pdf" }],
  ["docx", { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ext: "docx" }],
]);

/** One archived file of the lecture's upload, inline, under an ASCII name from its file name. Its
 *  failures answer fixed texts: a storage or database message (paths, bucket names) never reaches
 *  the client — it is logged. */
async function serveSource(userId: string, lectureId: string, sourceId: string): Promise<Response> {
  const lecture = await prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: { uploadId: true } });
  const source = lecture
    ? await prisma.conceptSource.findFirst({ where: { id: sourceId, userId, uploadId: lecture.uploadId }, select: { name: true, format: true, archiveUrl: true } })
    : null;
  if (!source?.archiveUrl) {
    return new Response("Kein Original-Material vorhanden.", { status: 404 });
  }
  const buffer = await downloadFile(source.archiveUrl).catch((err: unknown) => {
    console.error("[concepts/source] Failed to load an archived source:", err);
    return null;
  });
  if (!buffer || buffer.length === 0) {
    return new Response("Original-Material konnte nicht geladen werden.", { status: 502 });
  }
  const format = SOURCE_FORMATS.get(source.format) ?? { type: "application/octet-stream", ext: "bin" };
  const safeName = source.name
    .replace(/\.(pdf|docx)$/i, "")
    .normalize("NFKD")
    .replace(/[^a-zA-Z0-9 _-]/g, "")
    .replace(/\s+/g, " ")
    .trim() || "Vorlesungsmaterial";
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": format.type,
      "Content-Disposition": `inline; filename="${safeName}.${format.ext}"`,
      // Per-user content — never cache in a shared/CDN layer.
      "Cache-Control": "private, no-store",
    },
  });
}
