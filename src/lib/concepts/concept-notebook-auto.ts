// concepts · what NotebookLM may do by itself (owner, 2026-11-25: „too many signals to the account and I get shut down
// because of suspicious activity … only the KERN Konzepte for each lecture, with a slight delay in between, and the one
// where I choose to create a video I can still do“). Callers: concept-notebook-store.ts (claims, needsSweep, the upload's
// arming), concept-nlm-sweep.ts (spacing, retiring), team-tick-gate.ts. No network.
/*
 * Three rules, one place:
 *   1. His switch („NotebookLM automatisch“, AppConfig.notebookLmMode) rules only what happens without a press: the videos
 *      an upload's close arms (`autoVideosOn`). A row he pressed for (`ConceptNotebook.manual`, and every lecture
 *      notebook) runs with the grant alone; an automatic row waits while the switch is off (`mayRun`).
 *   2. Automatic videos are the Kern's alone: an automatic row never started whose concept is no Kern (the old rule armed
 *      every T1 concept) is cancelled before the sweep claims (`retireNonKernAuto`); „nochmal“ or „Abgebrochene neu
 *      starten“ queue it again as his own.
 *   3. Videos start one at a time per account, at least VIDEO_GAP_MS apart (`videoSlotFree`): one kickoff is a create, an
 *      upload and a generate, and a burst of them is what the account flags.
 *   4. A finished video's file is fetched by itself only for a Kern, or for a row he pressed for (`fetchDue`; owner
 *      2026-11-28: „in library for the kern konzepts … a button that when I press it I can watch the video“), one at a
 *      time per account. His switch does not rule this: nothing new is made, a finished video is only brought over.
 *      Any other ready video is fetched when he presses „Video ansehen“ on it (`fetchAsked`, first in line; owner the same
 *      evening: „make sure it is really always shown there“).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { MEDIA_KINDS } from "@/lib/concepts/concept-notebook-contract";

/** The least time between two video starts of one account (the last one's `startedAt`: its create, then its generate). */
export const VIDEO_GAP_MS = 5 * 60_000;

/** The download of a finished video's file (`src/lib/quiz/concept-nlm-fetch.ts`): at most `perSweep` a sweep, a failed one
 *  again after retryMs × 2^(failures so far), the `maxTries`-th failure final until he presses „Video ansehen“ again (the
 *  player offers „Nochmal versuchen“); a sign-in failure waits authMs and counts nothing; `timeoutMs` bounds one file's
 *  stream (each range's answer has 5 min of its own, `nlm-notebook-ops.ts › openVideoDownload`: together under the
 *  claim's 20-min lease). `rangeBytes`: one request's span, below Cloud Run's 32 MiB response limit on the wrapper. */
export const VIDEO_FETCH = {
  perSweep: 1, maxTries: 5, retryMs: 30 * 60_000, authMs: 3_600_000, timeoutMs: 10 * 60_000, rangeBytes: 30 * 1024 * 1024,
} as const;

/** The automatic videos may be armed and run: the NotebookLM grant AND his switch, Konzept-Lernen on the team engine.
 *  False on any error. */
export async function autoVideosOn(userId: string): Promise<boolean> {
  try {
    const access = await accessForUser(userId);
    return access.notebookLm && access.concepts && access.conceptEngine === "team";
  } catch {
    return false;
  }
}

/** The pending rows a sweep may start: all of them with the switch on; else a lecture notebook or a row he pressed for. */
export const mayRun = (autoOn: boolean): Prisma.ConceptNotebookWhereInput =>
  autoOn ? {} : { OR: [{ kind: "lecture" }, { manual: true }] };

/** No video kickoff of his in flight (a pending video row under a live lease) and his last video started at least
 *  VIDEO_GAP_MS ago. The sweep claims a video only then; a lecture notebook (no video) never waits for it. [2026-11-29] A
 *  lecture's brief — video or audio — counts as a video here and waits like one (`MEDIA_KINDS`): one generate at a time. */
export async function videoSlotFree(userId: string, now: Date): Promise<boolean> {
  const [busy, last] = await Promise.all([
    prisma.conceptNotebook.count({ where: { userId, kind: { in: MEDIA_KINDS }, status: "pending", leaseUntil: { gt: now } } }),
    prisma.conceptNotebook.findFirst({
      where: { userId, kind: { in: MEDIA_KINDS }, startedAt: { not: null } }, orderBy: { startedAt: "desc" }, select: { startedAt: true },
    }),
  ]);
  return busy === 0 && (!last?.startedAt || now.getTime() - last.startedAt.getTime() >= VIDEO_GAP_MS);
}

/** Cancels his automatic video rows never started (pending, step "", no notebook, lease free) whose concept is no Kern —
 *  or gone or merged. Returns how many. One read of the rows, one of their concepts (flat IN), one updateMany on the same
 *  conditions (a parallel claim wins its row); no transaction (root rule 5). */
export async function retireNonKernAuto(userId: string, now: Date): Promise<number> {
  const unstarted: Prisma.ConceptNotebookWhereInput = {
    userId, kind: "video", manual: false, status: "pending", step: "", notebookId: null,
    OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
  };
  const rows = await prisma.conceptNotebook.findMany({ where: unstarted, select: { id: true, conceptId: true } });
  if (!rows.length) return 0;
  const ids = [...new Set(rows.map((r) => r.conceptId).filter(Boolean))];
  const kern = new Set(ids.length
    ? (await prisma.concept.findMany({ where: { userId, id: { in: ids }, kern: true, mergedIntoId: null }, select: { id: true } })).map((c) => c.id)
    : []);
  const off = rows.filter((r) => !kern.has(r.conceptId)).map((r) => r.id);
  if (!off.length) return 0;
  const res = await prisma.conceptNotebook.updateMany({
    where: { id: { in: off }, AND: [unstarted] },
    data: { status: "cancelled", notBefore: null, error: null, leaseUntil: null },
  });
  return res.count;
}

/** The ready videos (and briefs: `MEDIA_KINDS`) whose file is still to fetch: in a notebook (without a task id the wrapper takes the notebook's first
 *  completed video), no file yet, under VIDEO_FETCH.maxTries failures, the next try due, lease free. */
export const awaitsFile = (now: Date): Prisma.ConceptNotebookWhereInput => ({
  kind: { in: MEDIA_KINDS }, status: "ready", videoFile: null, notebookId: { not: null },
  fetchTries: { lt: VIDEO_FETCH.maxTries },
  AND: [{ OR: [{ fetchAfter: null }, { fetchAfter: { lte: now } }] }, { OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] }],
});

/** One of his downloads is in flight: a ready video row under a live lease (only a download leases a ready row). */
const fetching = async (userId: string, now: Date): Promise<boolean> =>
  (await prisma.conceptNotebook.count({ where: { userId, kind: { in: MEDIA_KINDS }, status: "ready", leaseUntil: { gt: now } } })) > 0;

/** A file of his is on its way: a download in flight, or one a sweep may start now. The Bibliothek keeps reading then. */
export const fetchPending = async (userId: string, now: Date): Promise<boolean> =>
  (await fetching(userId, now)) || (await fetchDue(userId, now)).length > 0;

/** The ids of his videos a sweep may fetch now: first those he pressed „Video ansehen“ on (`fetchAsked`, the earliest press
 *  first, any tier), then, newest finished first, `awaitsFile` rows he pressed for (`manual`) or whose concept is a Kern
 *  and not merged away. None while one of his downloads is in flight (a ready video row under a live lease): one at a time
 *  per account, in every process. One read of the rows, one of their concepts (flat IN). */
export async function fetchDue(userId: string, now: Date): Promise<string[]> {
  if (await fetching(userId, now)) return [];
  const rows = await prisma.conceptNotebook.findMany({
    where: { userId, ...awaitsFile(now) }, orderBy: [{ completedAt: "desc" }, { id: "asc" }],
    select: { id: true, conceptId: true, manual: true, fetchAsked: true },
  });
  const ids = [...new Set(rows.filter((r) => !r.manual && !r.fetchAsked && r.conceptId).map((r) => r.conceptId))];
  const kern = new Set(ids.length
    ? (await prisma.concept.findMany({ where: { userId, id: { in: ids }, kern: true, mergedIntoId: null }, select: { id: true } })).map((c) => c.id)
    : []);
  const asked = rows.filter((r) => r.fetchAsked).sort((a, b) => (a.fetchAsked as Date).getTime() - (b.fetchAsked as Date).getTime());
  return [...asked, ...rows.filter((r) => !r.fetchAsked && (r.manual || kern.has(r.conceptId)))].map((r) => r.id);
}

/** His press „Video ansehen“ on a ready video whose file is not stored yet: fetched first, whatever its tier, its failed
 *  tries forgotten (`fetchAsked` now, `fetchTries` 0, no wait). "stored" when its file is there already, "asked" when it
 *  is now in line (or was), "not_found" for no such ready video of his in a notebook. One update, no network. */
export async function askVideoFile(userId: string, id: string, now: Date = new Date()): Promise<"asked" | "stored" | "not_found"> {
  const row = await prisma.conceptNotebook.findFirst({
    where: { id, userId, kind: { in: MEDIA_KINDS }, status: "ready", notebookId: { not: null } }, select: { videoFile: true },
  });
  if (!row) return "not_found";
  if (row.videoFile) return "stored";
  await prisma.conceptNotebook.updateMany({ where: { id, userId, videoFile: null }, data: { fetchAsked: now, fetchTries: 0, fetchAfter: null } });
  return "asked";
}
