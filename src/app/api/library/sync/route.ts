export const dynamic = "force-dynamic";

/**
 * "Sync & index" — the one deliberate button behind the reading library
 * (docs/daily-reading.md §3). Answers 202 immediately and then, in after():
 *
 *   1. every `pending` book (dropped into the app, bytes already in GCS);
 *   2. every EPUB in the Drive inbox folder not yet indexed.
 *
 * Sequential on purpose: each book is one text-only Abo call, and thirty books
 * are ~20 minutes of background work — nothing on the rented server, which is
 * always on (Cloud Run needed --no-cpu-throttling for it), with no parallel
 * quota burst. ONE RUN AT A TIME:
 * the job row beats while the run lives (startJobHeartbeat), and a run counts
 * as live by its last beat, never by its start (liveLibrarySyncWhere) — keyed
 * on the start, a 130-book run looked finished after an hour and a second tap
 * summarised every remaining book again. Idempotent: a re-tap after a dead run
 * resumes where it stopped (indexed books skip for free), and
 * `needs_review` / `unindexed` rows are NOT retried automatically — a broken
 * book must not cost a model call per sync forever; the CLI's --reindex is the
 * deliberate retry.
 */
import { NextResponse } from "next/server";
import { after } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { downloadFile } from "@/lib/platform/blob-storage";
import { beatJob, startJobHeartbeat } from "@/lib/jobs/job-heartbeat";
import { ingestBook, driveInboxSources, liveLibrarySyncWhere, LIBRARY_SYNC_STALE_MS, type BookSource } from "@/lib/reading/library-ingest";

export async function POST() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const userId = session.user.id;
  const access = await accessForUser(userId);
  if (!access.dailyReading) return NextResponse.json({ error: "Not enabled for this account" }, { status: 403 });

  const now = new Date();
  const inFlight = await prisma.backgroundJob.findFirst({ where: liveLibrarySyncWhere(userId, now), select: { id: true } });
  if (inFlight) return NextResponse.json({ started: false, reason: "a sync is already running" }, { status: 409 });
  // A run that stopped beating died with its instance (a deploy, a scale-in):
  // say so on its row instead of leaving it "processing" forever.
  await prisma.backgroundJob.updateMany({
    where: { userId, type: "library_index", status: { in: ["pending", "processing"] }, updatedAt: { lt: new Date(now.getTime() - LIBRARY_SYNC_STALE_MS) } },
    data: { status: "error", error: "stopped without finishing — its instance went away", completedAt: now },
  });

  // The work-list is assembled BEFORE the 202, so the response can say how
  // much there is to do — the panel shows "indexing N books".
  const pending = await prisma.libraryBook.findMany({
    where: { userId, status: "pending" },
    select: { id: true, title: true, fileUrl: true },
    orderBy: { createdAt: "asc" },
  });
  const pendingSources: BookSource[] = pending.map((b) => ({
    name: b.title,
    load: async () => new Uint8Array(await downloadFile(b.fileUrl)),
  }));

  let driveSources: BookSource[] = [];
  const folder = process.env.LIBRARY_DRIVE_FOLDER_ID?.trim();
  if (folder) {
    try {
      driveSources = await driveInboxSources(folder);
    } catch (err) {
      // The inbox being unreachable must not block indexing what was uploaded.
      console.warn("[library/sync] Drive inbox unreadable:", err instanceof Error ? err.message : err);
    }
  }

  if (!pendingSources.length && !driveSources.length) {
    return NextResponse.json({ started: false, reason: "nothing to index" });
  }

  const job = await prisma.backgroundJob.create({
    data: { type: "library_index", status: "processing", subjectMain: "Reading library", subjectSub: "Library", userId },
  });
  // Two taps at once both passed the check above. The older live job wins; the
  // younger stands down before it has done anything.
  const first = await prisma.backgroundJob.findFirst({
    where: liveLibrarySyncWhere(userId),
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true },
  });
  if (first && first.id !== job.id) {
    await prisma.backgroundJob.update({
      where: { id: job.id },
      data: { status: "cancelled", error: "another sync was already starting", completedAt: new Date() },
    });
    return NextResponse.json({ started: false, reason: "a sync is already running" }, { status: 409 });
  }

  after(async () => {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const stopBeat = startJobHeartbeat(job.id);
    let indexed = 0, skipped = 0, failed = 0;
    try {
      for (const src of [...pendingSources, ...driveSources]) {
        try {
          const outcome = await ingestBook(src, userId, ai, {
            progress: (m) => console.log(`[LibrarySync] ${m}`),
          });
          console.log(`[LibrarySync] ${outcome.status}: ${outcome.detail}`);
          if (outcome.status === "indexed") indexed++;
          else if (outcome.status === "skipped") skipped++;
          else failed++;
          // A beat per book on top of the timer's (startJobHeartbeat above).
          await beatJob(job.id);
        } catch (err) {
          failed++;
          console.error(`[LibrarySync] ${src.name} failed:`, err instanceof Error ? err.message : err);
        }
      }
      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: {
          status: "done",
          error: failed ? `${failed} book(s) failed — see their rows` : null,
          completedAt: new Date(),
        },
      });
      console.log(`[LibrarySync] done — ${indexed} indexed, ${skipped} skipped, ${failed} failed`);
    } catch (err) {
      console.error("[LibrarySync] run died:", err);
      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: { status: "error", error: String(err).slice(0, 500), completedAt: new Date() },
      }).catch(() => {});
    } finally {
      stopBeat();
    }
  });

  return NextResponse.json(
    { started: true, toIndex: pendingSources.length, inboxListed: driveSources.length },
    { status: 202 },
  );
}
