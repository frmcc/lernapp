// NotebookLM calls the Konzept notebook sweep needs beyond notebooklm.ts (owner, 2026-10-28): typed HTTP errors
// (NlmHttpError), the account's notebooks (listNotebooks, notebookListed), source readiness (listSources,
// waitForSources), one video kickoff (startVideo), one completion poll (pollArtifactOnce), the notebook's videos
// (listVideoArtifacts), a finished video's file (openVideoDownload) and the error classes (isQuotaError, isAuthError,
// isNotebookLimitError, asLimitError). Callers: src/lib/quiz/concept-nlm-sweep.ts, src/lib/quiz/concept-nlm-fetch.ts.
/*
 * Shapes verified read-only against the wrapper (`~/notebooklm-rest-api/app.py`) and notebooklm-py 0.8.0:
 * - a Source comes back as its dataclass `__dict__`: `{id, title, url, _type_code, created_at, status}`, `status` an int
 *   (`rpc/types.py › SourceStatus`: 1 processing, 2 ready, 3 error, 5 preparing). The upload route returns as soon as
 *   the bytes are in, so a fresh source is usually still 1 or 5 — and a video started then covers what is ready only.
 * - an Artifact likewise: `{id, title, _artifact_type, status, created_at, url, _variant, generation_prompt}`, video =
 *   `_artifact_type` 3, `status` 1 processing · 2 pending · 3 completed · 4 failed. The wrapper's `?type=` filter calls
 *   `artifacts.list(…, type=…)`, a keyword the library does not have (`artifact_type`), so it 500s: listVideoArtifacts
 *   lists everything and filters here.
 * - a poll is `{status: {task_id, status, url, error, error_code, metadata}}`, status pending | in_progress |
 *   completed | failed | not_found ("removed" only from the blocking wait, which nothing here uses).
 * - errors: the wrapper maps an RPCError by text ("auth" → 401, "rate"/"429" → 429, else 502); a quota refusal at
 *   kickoff is a RateLimitError ("API rate limit or quota exceeded", 429); a failed client init is a 500 "Failed to
 *   initialize NotebookLM client: …". NotebookLimitError and ValidationError are uncaught → a plain 500 WITHOUT their
 *   text, so isNotebookLimitError only sees the limit through a wrapper that forwards the message; until then
 *   asLimitError reads a create's bare 500 against the account's owned-notebook count. notebooklm.ts's
 *   create/upload/delete throw plain `Error(text)`, classified by text.
 * - a download (GET …/artifacts/download?type=video&artifact_id=<task id>) is the wrapper's dedicated command for the file
 *   itself: notebooklm-py lists the notebook's artifacts, reads the video's media URL and streams it with the account's
 *   cookies into the wrapper's /tmp, which the wrapper then answers (Starlette's FileResponse: video/mp4 with a
 *   Content-Length; a `Range: bytes=a-b` gets a 206 with `Content-Range: bytes a-b/size`). Cloud Run refuses any response
 *   over 32 MiB („Response size was too large“ in the wrapper's log, a 500 to us), so a video is asked for in ranges below
 *   it; every range makes the wrapper fetch the whole file from Google again. A video not ready or not listed, an
 *   unreadable artifact or a refused media fetch (ArtifactNotReadyError, ArtifactNotFoundError, ArtifactParseError,
 *   ArtifactDownloadError: no RPCError) is a plain 500 without text; the wrapper never removes its temp file
 *   (docs/notebooklm-wrapper.md). Without `artifact_id` it takes the notebook's first completed video.
 * - a Notebook likewise: `{id, title, created_at, sources_count, is_owner, modified_at}` (GET /v1/notebooks → items[]).
 *   The wrapper has no 404: a notebook that is gone answers 502 "Notebook not found" or a 401, so only the account's
 *   listing tells "gone" apart from a hiccup (notebookListed).
 */
import { FETCH_TIMEOUT_MS, getApiUrl, nlmFetch, type NlmTarget } from "./notebooklm";
import type { BriefOptions, VideoOptions } from "./nlm-artifact-options";

/** A wrapper answer that was not 2xx; `status` 0 = the request never got one (network error, timeout, abort). */
export class NlmHttpError extends Error {
  readonly status: number;
  readonly body: string;
  constructor(status: number, body: string, what: string) {
    super(`${what}: ${status ? `HTTP ${status}` : "no answer"}${body ? ` — ${body.slice(0, 300)}` : ""}`);
    this.name = "NlmHttpError";
    this.status = status;
    this.body = body;
  }
}

export const notebookUrlOf = (notebookId: string) => `https://notebooklm.google.com/notebook/${notebookId}`;

/** One source of a notebook; `status` is notebooklm-py's SourceStatus (null when the wrapper sent none). */
export type NlmSource = { id: string; status: number | null };
const SOURCE_READY = 2;
const SOURCE_ERROR = 3;
const VIDEO_TYPE = 3;
const AUDIO_TYPE = 1;
const ARTIFACT_FAILED = 4;
/** A video listed after a generate whose answer was lost counts as that generate's when it is at most this much older
 *  than the kickoff (the clocks of Google and Cloud Run differ a little). */
const ADOPT_SLACK_MS = 10 * 60_000;
/** How long the wrapper may take to answer a download's headers: it fetches the whole MP4 from Google first. */
const VIDEO_OPEN_MS = 5 * 60_000;
/** notebooklm-py's RPC read timeout is 30 s (`_runtime/config.py › DEFAULT_TIMEOUT`): a generate that 500s sooner did not
 *  time out after CREATE_ARTIFACT went out (the old wrapper's `.value` crash answers in seconds, before the RPC). */
const PRE_RPC_500_MS = 25_000;
/** The notebook caps Google lists: Free 100, Plus 200, Pro and Ultra 500 (docs/concepts-notebooklm.md › limits). */
const NOTEBOOK_CAPS = [100, 200, 500];

/** GET/POST one wrapper path; a non-2xx answer or a network failure becomes an NlmHttpError, the body parsed JSON. */
async function call(path: string, what: string, ep: NlmTarget, init: RequestInit = {}): Promise<unknown> {
  const url = `${getApiUrl(ep)}${path}`; // no URL at all stays a plain Error: nothing was sent
  let res: Response;
  try {
    res = await nlmFetch(url, init, FETCH_TIMEOUT_MS, ep);
  } catch (err) {
    throw new NlmHttpError(0, err instanceof Error ? err.message : String(err), what);
  }
  if (!res.ok) throw new NlmHttpError(res.status, await res.text().catch(() => ""), what);
  return res.json().catch(() => null);
}

const record = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const itemsOf = (data: unknown): Record<string, unknown>[] => {
  const items = record(data).items;
  return Array.isArray(items) ? items.map(record) : [];
};
const nb = (notebookId: string) => `/v1/notebooks/${encodeURIComponent(notebookId)}`;

/** One notebook of the account; `createdAt` an ISO string (null when the wrapper sent none). */
export type NlmNotebook = { id: string; title: string; createdAt: string | null; sourcesCount: number; isOwner: boolean };

/** GET /v1/notebooks: every notebook the account sees (its own and shared ones). Throws NlmHttpError. */
export async function listNotebooks(ep?: NlmTarget): Promise<NlmNotebook[]> {
  return itemsOf(await call("/v1/notebooks", "list notebooks", ep))
    .filter((n) => typeof n.id === "string" && n.id)
    .map((n) => ({
      id: n.id as string, title: typeof n.title === "string" ? n.title : "", createdAt: typeof n.created_at === "string" ? n.created_at : null,
      sourcesCount: typeof n.sources_count === "number" ? n.sources_count : 0, isOwner: n.is_owner !== false,
    }));
}

/** Whether the account still lists this notebook. False only when the listing answered with notebooks and lacks the
 *  id (an empty listing proves nothing: the account owns this one at least); throws (NlmHttpError) when it did not
 *  answer — the caller keeps the id then. */
export async function notebookListed(notebookId: string, ep?: NlmTarget): Promise<boolean> {
  const all = await listNotebooks(ep);
  return !all.length || all.some((n) => n.id === notebookId);
}

export async function listSources(notebookId: string, ep?: NlmTarget): Promise<NlmSource[]> {
  return itemsOf(await call(`${nb(notebookId)}/sources`, "list sources", ep))
    .filter((s) => typeof s.id === "string" && s.id)
    .map((s) => ({ id: s.id as string, status: typeof s.status === "number" ? s.status : null }));
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));

/**
 * Wait until no source is still processing (1) or preparing (5). "ready" = at least one usable source (a missing
 * status reads as ready, the library's default); "failed" = every source is in ERROR; "empty" = the notebook lists no
 * source; "timeout" = still processing at the deadline, or the listing kept failing — the caller may go on.
 */
export async function waitForSources(
  notebookId: string, ep?: NlmTarget, timeoutMs = 180_000, everyMs = 4_000,
): Promise<"ready" | "failed" | "timeout" | "empty"> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const sources = await listSources(notebookId, ep);
      if (!sources.length) return "empty";
      const settled = sources.every((s) => s.status === null || s.status === SOURCE_READY || s.status === SOURCE_ERROR);
      if (settled) return sources.some((s) => s.status !== SOURCE_ERROR) ? "ready" : "failed";
    } catch {
      // a wrapper hiccup: ask again until the deadline
    }
    if (Date.now() + everyMs > deadline) return "timeout";
    await sleep(everyMs);
  }
}

/**
 * POST …/artifacts/generate for one Video Overview. `language` is the app's ("english" → "en", else "de": the library
 * defaults to English). A retry without `video_format`/`video_style` (a wrapper from before the enum coercion crashes on
 * them) happens ONCE and only where no CREATE_ARTIFACT can have gone out: a 400 (the coercion refused a name) or a 500
 * answered within PRE_RPC_500_MS (the old `.value` crash). A 500 can also be the library's uncaught timeout AFTER the
 * RPC (RPCTimeoutError, ≥ 30 s): so on any 500 the notebook's videos are listed first and one started since the kickoff
 * is adopted (a listing that fails rethrows), and a slow 500 with nothing listed is rethrown, never re-posted — the
 * caller re-pends the row, whose resume at step "uploaded" adopts a video Google lists later. Never on a 502 (an
 * RPCError: the RPC was sent), 503/504 (ambiguous), 401/403/429, a quota text or status 0: a second try could render a
 * second video and spend the budget twice.
 */
export async function startVideo(
  notebookId: string, instructions: string, language: string | undefined, ep: NlmTarget, options: VideoOptions,
): Promise<{ taskId?: string }> {
  const base = { instructions, language: language === "english" ? "en" : "de" };
  const post = (opts: Record<string, string>) => call(`${nb(notebookId)}/artifacts/generate`, "generate video", ep, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "video", options: opts }),
  });
  const kickedAt = Date.now();
  let data: unknown;
  try {
    data = await post({ ...base, ...options });
  } catch (err) {
    const status = err instanceof NlmHttpError ? err.status : -1;
    if ((status !== 400 && status !== 500) || isQuotaError(err) || isAuthError(err)) throw err;
    if (status === 500) {
      const answeredMs = Date.now() - kickedAt;
      const videos = await listVideoArtifacts(notebookId, ep).catch(() => null);
      if (!videos) throw err;
      const started = videos.find((v) => !v.failed && (!v.createdAt || Date.parse(v.createdAt) >= kickedAt - ADOPT_SLACK_MS));
      if (started) return { taskId: started.id };
      if (answeredMs >= PRE_RPC_500_MS) throw err; // the RPC may be out, its video not listed yet: never post twice
    }
    console.warn(`[NotebookLM] video: wrapper rejected the shape options (HTTP ${status}) — retrying without them.`);
    data = await post(base);
  }
  const taskId = record(record(data).status).task_id;
  return { taskId: typeof taskId === "string" && taskId ? taskId : undefined };
}

/**
 * POST …/artifacts/generate for one lecture brief ([owner, 2026-11-29]): NotebookLM's short video or audio format with
 * the brief's instruction. ONE post, never a second without the shape options (`startVideo`'s fallback would make an
 * explainer, or a full-length podcast, of a brief): a 400 (the wrapper refused a name) is thrown as it is, the caller
 * ends the row. On a 500 the notebook's artifacts of that type are listed first and one started since the kickoff is
 * adopted (the library's timeout after the RPC); otherwise the error is rethrown and the row's resume at step "uploaded"
 * adopts what Google lists later.
 */
export async function startBrief(
  notebookId: string, instructions: string, language: string | undefined, ep: NlmTarget, brief: BriefOptions,
): Promise<{ taskId?: string }> {
  const kickedAt = Date.now();
  let data: unknown;
  try {
    data = await call(`${nb(notebookId)}/artifacts/generate`, `generate ${brief.type} brief`, ep, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: brief.type, options: { instructions, language: language === "english" ? "en" : "de", ...brief.options } }),
    });
  } catch (err) {
    if (!(err instanceof NlmHttpError) || err.status !== 500 || isQuotaError(err) || isAuthError(err)) throw err;
    const made = await listVideoArtifacts(notebookId, ep, brief.type).catch(() => null);
    const started = made?.find((v) => !v.failed && (!v.createdAt || Date.parse(v.createdAt) >= kickedAt - ADOPT_SLACK_MS));
    if (!started) throw err;
    return { taskId: started.id };
  }
  const taskId = record(record(data).status).task_id;
  return { taskId: typeof taskId === "string" && taskId ? taskId : undefined };
}

export type ArtifactPoll = { state: "completed" | "failed" | "pending" | "not_found"; url?: string; error?: string };

/** One GET …/artifacts/tasks/{task}?wait=false. Throws NlmHttpError when the wrapper does not answer 2xx. A failed
 *  task's `error_code` (USER_DISPLAYABLE_ERROR = quota) is folded into `error` so isQuotaError can read it. */
export async function pollArtifactOnce(notebookId: string, taskId: string, ep?: NlmTarget): Promise<ArtifactPoll> {
  const status = record(record(await call(`${nb(notebookId)}/artifacts/tasks/${encodeURIComponent(taskId)}?wait=false`, "poll video", ep)).status);
  const state = status.status;
  if (state === "completed") return { state: "completed", url: typeof status.url === "string" ? status.url : undefined };
  if (state === "failed" || state === "removed") {
    const text = typeof status.error === "string" && status.error ? status.error : String(state);
    const code = typeof status.error_code === "string" && status.error_code ? ` (${status.error_code})` : "";
    return { state: "failed", error: `${text}${code}` };
  }
  if (state === "not_found") return { state: "not_found" };
  return { state: "pending" }; // pending | in_progress | unknown
}

/** The notebook's Video Overviews — or, with `type` "audio", its Audio Overviews (a lecture's audio brief) —, newest
 *  first; `status` 4 = failed. Lists every artifact (see the header: the wrapper's type filter 500s) and keeps
 *  `_artifact_type` 3 (audio: 1, `rpc/types.py › ArtifactTypeCode`), or an item that names its kind. */
export async function listVideoArtifacts(
  notebookId: string, ep?: NlmTarget, type: "video" | "audio" = "video",
): Promise<{ id: string; status: number | null; createdAt: string | null; failed: boolean }[]> {
  const code = type === "audio" ? AUDIO_TYPE : VIDEO_TYPE;
  const isVideo = (a: Record<string, unknown>) =>
    a._artifact_type === code || (a._artifact_type === undefined && (a.kind === type || a.type === type));
  return itemsOf(await call(`${nb(notebookId)}/artifacts`, "list artifacts", ep))
    .filter((a) => typeof a.id === "string" && a.id && isVideo(a))
    .map((a) => {
      const status = typeof a.status === "number" ? a.status : null;
      return { id: a.id as string, status, createdAt: typeof a.created_at === "string" ? a.created_at : null, failed: status === ARTIFACT_FAILED };
    })
    .sort((a, b) => (Date.parse(b.createdAt ?? "") || 0) - (Date.parse(a.createdAt ?? "") || 0));
}

/** One answer of a video download: the bytes, and for a 206 the span and the file's size (null for a whole 200). */
export type VideoPart = { body: ReadableStream<Uint8Array>; start: number; end: number | null; total: number | null };

/**
 * GET …/artifacts/download?type=video[&artifact_id=…] with `Range: bytes=<start>-<end>`: one span of the finished Video
 * Overview's MP4 as a byte stream (the wrapper's dedicated download, never a chat message). A 206 names its span and the
 * file's size; a 200 (a wrapper that ignores the range) is the whole file from byte 0. Throws NlmHttpError when the
 * wrapper answers neither within VIDEO_OPEN_MS, sends no body, or a 206 without a readable Content-Range. The stream has
 * no deadline here: the caller pipes it under its own (`concept-nlm-fetch.ts`) and must consume or cancel it. `type`
 * "audio": a lecture's audio brief (the wrapper's same command; notebooklm-py takes the Audio Overview's `audio/mp4`
 * media, so the file is an MP4 too).
 */
export async function openVideoDownload(
  notebookId: string, artifactId: string | null, ep: NlmTarget, range: { start: number; end: number }, type: "video" | "audio" = "video",
): Promise<VideoPart> {
  const artifact = artifactId ? `&artifact_id=${encodeURIComponent(artifactId)}` : "";
  const url = `${getApiUrl(ep)}${nb(notebookId)}/artifacts/download?type=${type}${artifact}`;
  let res: Response;
  try {
    res = await nlmFetch(url, { headers: { Range: `bytes=${range.start}-${range.end}` } }, VIDEO_OPEN_MS, ep);
  } catch (err) {
    throw new NlmHttpError(0, err instanceof Error ? err.message : String(err), "download video");
  }
  if (!res.ok) throw new NlmHttpError(res.status, await res.text().catch(() => ""), "download video");
  if (!res.body) throw new NlmHttpError(0, "no body", "download video");
  if (res.status !== 206) return { body: res.body, start: 0, end: null, total: null };
  const span = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(res.headers.get("content-range") ?? "");
  if (!span) {
    await res.body.cancel().catch(() => {});
    throw new NlmHttpError(0, `unreadable Content-Range ${JSON.stringify(res.headers.get("content-range"))}`, "download video");
  }
  return { body: res.body, start: Number(span[1]), end: Number(span[2]), total: Number(span[3]) };
}

/** The text an error carries: an NlmHttpError's message and body, an Error's message, or a string as it is. */
function textOf(e: unknown): string {
  if (e instanceof NlmHttpError) return `${e.message} ${e.body}`;
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : "";
}

/** NotebookLM's usage budget is spent: a 429, or notebooklm-py's quota wording (GenerationStatus.is_rate_limited). */
export function isQuotaError(e: unknown): boolean {
  if (e instanceof NlmHttpError && e.status === 429) return true;
  return /rate limit|quota|limit exceeded|USER_DISPLAYABLE_ERROR/i.test(textOf(e));
}

/** The wrapper's Google session (or its API key) no longer works: a 401/403, or the texts a plain Error carries. */
export function isAuthError(e: unknown): boolean {
  if (e instanceof NlmHttpError && (e.status === 401 || e.status === 403)) return true;
  return /Authentication expired|Failed to initialize NotebookLM client|Invalid API key/i.test(textOf(e));
}

/** The account owns as many notebooks as its plan allows (notebooklm-py's NotebookLimitError). */
export function isNotebookLimitError(e: unknown): boolean {
  return /NotebookLimitError|notebook limit/i.test(textOf(e));
}

/**
 * A create's failure read against the notebook cap, for a wrapper that does not forward NotebookLimitError: only the
 * bare-500 shape (`createNotebook`'s "Failed to create notebook: Internal Server Error", no JSON `detail` — an exception
 * that is no RPCError reached Starlette) is checked, with one GET /v1/notebooks. An owned count at a listed cap (or one
 * below it: the library allows that much slack) → an Error isNotebookLimitError reads; anything else, or a listing that
 * fails → null (the failure stays what it was). A guess from the listed caps: the account's real limit is not exposed.
 */
export async function asLimitError(err: unknown, ep?: NlmTarget): Promise<Error | null> {
  if (!(err instanceof Error) || err instanceof NlmHttpError || !/^Failed to create notebook:\s*Internal Server Error\s*$/.test(err.message)) return null;
  const owned = (await listNotebooks(ep).catch(() => null))?.filter((n) => n.isOwner).length;
  if (owned === undefined || !NOTEBOOK_CAPS.some((cap) => owned >= cap - 1 && owned <= cap)) return null;
  return new Error(`NotebookLimitError: ${owned} owned notebooks — at the notebook limit (create answered a bare 500)`);
}
