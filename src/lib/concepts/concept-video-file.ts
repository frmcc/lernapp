// concepts · a stored Konzept video to its owner's browser (owner, 2026-11-28; videoResponse): the answer of
// `GET /api/concepts/notebooks/video`. Caller: src/app/api/concepts/notebooks/video/route.ts.
/*
 * A `<video>` asks in byte ranges and seeks. The app answers every range itself from its storage
 * (`blob-storage.ts › objectSize`, `› readObjectRange`), never with a link into the bucket: the bytes then come from the
 * app's own address and path, which is the one exception his Pixel's Via makes to its video block (`via/patch/Media.java
 * › SRS_VIDEO` in the Pixel sandbox, docs/concepts-video-files.md). A range answer carries at most MAX_SPAN bytes (the
 * player asks for the rest as it plays), so no answer nears Cloud Run's 32 MiB response limit; a request without a range
 * gets the whole file without a length (streamed, no limit applies).
 */
import { Readable } from "stream";
import { objectSize, readObjectRange } from "@/lib/platform/blob-storage";

/** At most this many bytes in one range answer: a few seconds of video, so a seek is answered at once. */
export const MAX_SPAN = 8 * 1024 * 1024;

const PRIVATE = { "Cache-Control": "private, no-store" };

/** `bytes=a-b`, `bytes=a-` or `bytes=-n` against a file of `size` bytes: the inclusive span, null when it asks for
 *  nothing readable (the route's 416), the whole file when there is no usable header. */
export function rangeOf(header: string | null, size: number): { start: number; end: number } | null {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  if (!m || (!m[1] && !m[2])) return size > 0 ? { start: 0, end: size - 1 } : null;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return start <= end && start < size ? { start, end } : null;
}

const webOf = (body: Readable) => Readable.toWeb(body) as unknown as ReadableStream<Uint8Array>;

/** The stored video at `fileUrl` for a `<video>`: with a `Range` header a 206 of at most MAX_SPAN bytes (416 beyond the
 *  file), without one the whole file (200, streamed), as `type` (an audio brief: "audio/mp4"); 404 when the URL is neither in the bucket nor a permitted dev-local
 *  file. Throws when storage does (the route's 500). */
export async function videoResponse(fileUrl: string, range: string | null, type: "video/mp4" | "audio/mp4" = "video/mp4"): Promise<Response> {
  const size = await objectSize(fileUrl);
  if (size === null) return new Response("Video nicht gefunden.", { status: 404, headers: PRIVATE });
  const head = { ...PRIVATE, "Content-Type": type, "Accept-Ranges": "bytes" };
  if (!range) {
    if (size === 0) return new Response(null, { headers: head });
    return new Response(webOf(await readObjectRange(fileUrl, 0, size - 1)), { headers: head });
  }
  const span = rangeOf(range, size);
  if (!span) return new Response(null, { status: 416, headers: { ...PRIVATE, "Content-Range": `bytes */${size}` } });
  const end = Math.min(span.end, span.start + MAX_SPAN - 1);
  return new Response(webOf(await readObjectRange(fileUrl, span.start, end)), {
    status: 206,
    headers: { ...head, "Content-Length": String(end - span.start + 1), "Content-Range": `bytes ${span.start}-${end}/${size}` },
  });
}
