export const dynamic = "force-dynamic";

import { NextRequest, NextResponse, after } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { accessForUser } from "@/lib/access/access";
import { fetchLectureDetail } from "@/lib/concepts/concept-lecture-detail";
import { deleteLecture } from "@/lib/concepts/concept-store";
import { deleteFile } from "@/lib/platform/blob-storage";

/** Every archived object the lecture's material JSON names (fileUrl and files[].url). */
function archivedUrls(content: string | null): string[] {
  if (!content) return [];
  try {
    const parsed = JSON.parse(content) as { fileUrl?: unknown; files?: { url?: unknown }[] };
    const urls = [parsed.fileUrl, ...(Array.isArray(parsed.files) ? parsed.files.map((f) => f?.url) : [])];
    return [...new Set(urls.filter((u): u is string => typeof u === "string" && u.length > 0))];
  } catch {
    return []; // not JSON — nothing downloadable was archived
  }
}

/**
 * Deletes one Konzept-Lernen lecture (docs/concepts.md §6): its concepts and questions
 * cascade; repeats of its A concepts in later lectures are re-tracked
 * (src/lib/concepts/concept-store.ts › deleteLecture). Session (401), the `concepts`
 * grant (403), tenant-scoped (a foreign id answers 404). The archived material is shared
 * by every lecture of one upload, so it is removed after the response — as v1's module
 * delete did — only with the last of them.
 */
export async function DELETE(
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
    const deleted = await deleteLecture(userId, id);
    if (!deleted) {
      return NextResponse.json({ error: "Not Found or Unauthorized" }, { status: 404 });
    }
    if (!deleted.archiveStillUsed) {
      const urls = archivedUrls(deleted.sourceMaterialContent);
      if (urls.length) {
        after(async () => {
          const results = await Promise.allSettled(urls.map((url) => deleteFile(url)));
          for (const r of results) {
            if (r.status === "rejected") console.error(`[concepts/lectures] GCS cleanup failed for lecture ${id}:`, r.reason);
          }
        });
      }
    }
    return NextResponse.json({ success: true, retracked: deleted.retracked });
  } catch (err: unknown) {
    console.error("[concepts/lectures] delete failed:", err);
    return NextResponse.json({ error: "Failed to delete lecture" }, { status: 500 });
  }
}

/**
 * One Konzept-Lernen lecture under the team engine, loaded when he opens it in the library (book §6.1 „lectures“,
 * §6.7): its line of argument, exam hints and coverage, its typed cards with memory and depth, its facts and lists
 * with their slide sources, the facts awaiting his „Stimmt“ and its upload's open number conflicts, as
 * src/lib/concepts/library-views.ts › LectureDetailView (src/lib/concepts/concept-lecture-detail.ts ›
 * fetchLectureDetail). Session (401), the `concepts` grant (403), engine "team" (409 `{error:"engine"}`),
 * tenant-scoped (a foreign or deleted lecture answers 404 `{error:"lecture"}`); private, never cached. Never an
 * item's text or key; reading never kicks a drain.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  const userId = session?.user?.id;
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const access = await accessForUser(userId);
  if (!access.concepts) {
    return NextResponse.json({ error: "Konzept-Lernen is not unlocked for this account" }, { status: 403 });
  }
  if (access.conceptEngine !== "team") {
    return NextResponse.json({ error: "engine" }, { status: 409 });
  }
  try {
    const { id } = await params;
    const detail = await fetchLectureDetail(userId, id, new Date());
    if (!detail) {
      return NextResponse.json({ error: "lecture" }, { status: 404 });
    }
    return NextResponse.json(detail, { headers: { "Cache-Control": "private, no-store" } });
  } catch (err) {
    console.error("[concepts/lectures] read failed:", err);
    return NextResponse.json({ error: "Failed to load the lecture" }, { status: 500 });
  }
}
