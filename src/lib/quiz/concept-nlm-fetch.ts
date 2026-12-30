// The Konzept videos' files (owner, 2026-11-28; fetchVideos): a finished Video Overview is downloaded from NotebookLM with
// the wrapper's dedicated download command and kept in the app's storage, so the Bibliothek can play it in place.
// Caller: src/lib/quiz/concept-nlm-sweep.ts (after its completion polls). Never throws.
/*
 * Which rows: `concept-notebook-auto.ts › fetchDue` (one he pressed „Video ansehen“ on first, then a Kern's video or one
 * he asked to be made; one download per account at a time). A claim leases the row like every other sweep step
 * (`concept-notebook-store.ts › claimFetches`); the MP4 is asked for in ranges of VIDEO_FETCH.rangeBytes (Cloud Run
 * refuses a wrapper answer over 32 MiB) and piped straight into storage (never held whole in memory) at a path fixed by
 * the row, so a second try overwrites the first and nothing is orphaned; then `videoFile` is written under the lease.
 * What arrives must be an MP4 (its `ftyp` box): a sign-in page or an error body is never stored. The row stays `ready`
 * whatever happens here: a failed download only shows in the player („Nochmal versuchen“; `fetchTries`, `fetchAfter`:
 * the next try by itself, the fifth failure final until his next press). No model call, no meter.
 */
import { Readable } from "stream";
import { claimFetches, writeClaimed, type Claimed } from "@/lib/concepts/concept-notebook-store";
import { VIDEO_FETCH } from "@/lib/concepts/concept-notebook-auto";
import { isAuthError, openVideoDownload } from "@/lib/notebooklm/nlm-notebook-ops";
import type { NlmTarget } from "@/lib/notebooklm/notebooklm";
import { saveStream } from "@/lib/platform/blob-storage";

/** Where a row's video lives in storage: one object per row, so a retry overwrites it. */
export const videoPathOf = (userId: string, rowId: string): string => `users/${userId}/concept-videos/${rowId}.mp4`;

/** An MP4 opens with a box whose type, bytes 4–7, is "ftyp". */
const isMp4 = (head: Buffer): boolean => head.length >= 8 && head.subarray(4, 8).toString("latin1") === "ftyp";

/** The stream as it came, failing as soon as its first 8 bytes are no MP4 header (or it ends before them). */
async function* mp4Only(source: AsyncIterable<Uint8Array>): AsyncGenerator<Uint8Array> {
  let head: Buffer | null = Buffer.alloc(0);
  for await (const chunk of source) {
    if (head) {
      head = Buffer.concat([head, chunk]);
      if (head.length >= 8) {
        if (!isMp4(head)) throw new Error("the download is no MP4");
        head = null;
      }
    }
    yield chunk;
  }
  if (head) throw new Error("the download ended before an MP4 header");
}

/** The video's bytes in order, one range request after the other (`openVideoDownload`), until the file's size is reached;
 *  a wrapper that answers a range with the whole file (200) is read once. A span that does not start where the last one
 *  ended, or ends short, throws: nothing half is ever stored. */
async function* ranges(notebookId: string, artifactId: string | null, ep: NlmTarget, type: "video" | "audio", span = VIDEO_FETCH.rangeBytes): AsyncGenerator<Uint8Array> {
  let start = 0;
  for (;;) {
    const part = await openVideoDownload(notebookId, artifactId, ep, { start, end: start + span - 1 }, type);
    const body = part.body as unknown as AsyncIterable<Uint8Array>;
    if (part.end === null || part.total === null) {
      if (start > 0) throw new Error("the wrapper answered a later range with the whole file");
      yield* body;
      return;
    }
    if (part.start !== start || part.end < start) throw new Error(`the wrapper answered bytes ${part.start}-${part.end}, not from ${start}`);
    let got = 0;
    for await (const chunk of body) { got += chunk.length; yield chunk; }
    if (got !== part.end - part.start + 1) throw new Error(`a range ended after ${got} of ${part.end - part.start + 1} bytes`);
    start = part.end + 1;
    if (start >= part.total) return;
  }
}

/** One claimed row's MP4 from the wrapper into storage, under VIDEO_FETCH.timeoutMs for the stream. Throws. */
async function store(c: Claimed, ep: NlmTarget): Promise<{ url: string; bytes: number }> {
  // a lecture's audio brief is an Audio Overview: the same command with its type, the file an MP4 (audio) too
  const audio = c.row.kind === "brief_audio";
  const body = Readable.from(mp4Only(ranges(c.row.notebookId as string, c.row.taskId, ep, audio ? "audio" : "video")));
  const timer = setTimeout(() => body.destroy(new Error("the video download timed out")), VIDEO_FETCH.timeoutMs);
  try {
    return await saveStream(videoPathOf(c.row.userId, c.row.id), body, audio ? "audio/mp4" : "video/mp4");
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetch up to VIDEO_FETCH.perSweep of his finished videos' files. `clock` is the sweep's (a download takes a while: every
 * write reads it anew). `signedOut`: the wrapper's Google session refused — the row waits VIDEO_FETCH.authMs without a
 * counted failure, and the sweep stops its kickoffs for the same reason. Any other failure counts and backs off.
 */
export async function fetchVideos(userId: string, ep: NlmTarget, clock: () => Date): Promise<{ fetched: number; signedOut: boolean }> {
  const out = { fetched: 0, signedOut: false };
  try {
    for (const c of await claimFetches(userId, clock(), VIDEO_FETCH.perSweep)) {
      try {
        const saved = await store(c, ep);
        if (await writeClaimed(c, { videoFile: saved.url, videoBytes: saved.bytes, fetchAfter: null, fetchAsked: null }, true)) out.fetched++;
        else console.warn(`[concept-nlm] ${c.row.id}: lease lost after the video download — its next fetch overwrites the file`);
      } catch (err) {
        console.warn(`[concept-nlm] video file ${c.row.id}: ${err instanceof Error ? err.message : String(err)}`);
        const t = clock().getTime();
        // a press that failed is no longer waited for: the player offers „Nochmal versuchen“ (`fetchAsked` cleared)
        if (isAuthError(err)) {
          out.signedOut = true;
          await writeClaimed(c, { fetchAfter: new Date(t + VIDEO_FETCH.authMs), fetchAsked: null }, true);
          break;
        }
        const fetchTries = c.row.fetchTries + 1;
        await writeClaimed(c, { fetchTries, fetchAfter: new Date(t + VIDEO_FETCH.retryMs * 2 ** (fetchTries - 1)), fetchAsked: null }, true);
      }
    }
  } catch (err) {
    console.error(`[concept-nlm] fetching the videos of ${userId} failed:`, err);
  }
  return out;
}
