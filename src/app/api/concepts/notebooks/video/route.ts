export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { storedMediaOf } from "@/lib/concepts/concept-notebook-store";
import { videoResponse } from "@/lib/concepts/concept-video-file";

/**
 * One Konzept video — or a lecture's brief, video or audio ([owner, 2026-11-29]) — as the Bibliothek plays it (owner, 2026-11-28; docs/concepts-video-files.md):
 * `GET ?id=<ConceptNotebook.id>` → the MP4 the sweep downloaded from NotebookLM into the app's storage, for a `<video>`:
 * the app answers its byte ranges itself (never a link into the bucket: his Pixel's Via lets video through from this
 * address and path only).
 * Session (401), the `concepts` grant (403), tenant-scoped: an unknown or foreign id, a notebook row, or a video not
 * fetched yet answers 404. Read-only: it starts no sweep and calls no NotebookLM.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await accessForUser(userId)).concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }
  const id = req.nextUrl.searchParams.get("id") ?? "";
  try {
    const media = id && id.length <= 100 ? await storedMediaOf(userId, id) : null;
    if (!media) return new Response("Video nicht gefunden.", { status: 404 });
    return await videoResponse(media.file, req.headers.get("range"), media.type);
  } catch (err) {
    // a storage message (paths, the bucket's name) never reaches the client
    console.error("[concepts/notebooks/video] serving failed:", err);
    return new Response("Video konnte nicht geladen werden.", { status: 500 });
  }
}
