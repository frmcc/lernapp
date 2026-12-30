// Gemini API file transport: File API uploads with a content-hash cache, per-call deadlines
// (withTimeout), request adaptation inline ↔ file_api, and the silent-drop tripwire. Used by gemini-retry.ts.
import { GoogleGenAI } from "@google/genai";
import { createHash } from "crypto";
import os from "os";
import path from "path";
import fs from "fs/promises";

/**
 * How file bytes travel to Gemini: sizable files go through the native File API
 * upload, small parts (scribble PNGs) stay inline as base64 `inlineData`.
 * File API URIs are account-scoped.
 */
type FileTransport = "inline" | "file_api";

/** Thrown when a file could not be delivered via the File API and inlining was impossible. */
export class FileUploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileUploadError";
  }
}

/**
 * Thrown when the response's prompt-token count is far below what the attached
 * files must have produced — i.e. the backend silently discarded the file and
 * the model answered without ever seeing the document.
 */
export class FileDroppedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FileDroppedError";
  }
}

/** Per-call soft deadline: a hung upstream socket must not consume the whole
 *  route. On timeout we reject with a transient error so the loop can retry. */
const CALL_TIMEOUT_MS = 180_000;
/** Uploads move megabytes — give them more room than a generate call. */
const UPLOAD_TIMEOUT_MS = 300_000;

export class CallTimeoutError extends Error {
  constructor(label: string, ms: number) {
    super(`timeout: ${label} exceeded ${Math.round(ms / 1000)}s`);
    this.name = "CallTimeoutError";
  }
}

/**
 * Run an SDK call under a deadline AND abort the underlying HTTP request when
 * it fires. The old bare Promise.race left the losing call running upstream —
 * Google still billed it, its spend was never metered (the response is
 * discarded, so deductCredits never saw it), and the retry loop stacked a
 * duplicate in-flight copy of the same large prompt on top. The task factory
 * receives an AbortSignal to pass as `config.abortSignal`. The timer is also
 * cleared on settle (it used to pin a live timer for up to 180s per call).
 */
export function withTimeout<T>(run: (signal: AbortSignal) => Promise<T>, label: string, ms: number = CALL_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new CallTimeoutError(label, ms));
    }, ms);
    run(controller.signal).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

// ---------------------------------------------------------------------------
// File transport: upload cache + per-backend request adaptation
// ---------------------------------------------------------------------------

type BackendId = "official";

type PartLike = {
  text?: string;
  inlineData?: { data: string; mimeType: string };
  fileData?: { fileUri: string; mimeType: string };
} & Record<string, unknown>;

/** Official request-size ceiling is 20 MB — stay under it with headroom for
 *  the prompt text. Above this, inline mode auto-promotes parts to uploads. */
const INLINE_SOFT_LIMIT_B64 = 19_000_000;
/** Tiny payloads (scribble PNGs etc.) are cheaper inline than as an upload
 *  round-trip — file_api mode only uploads parts at least this big. */
const FILE_API_MIN_B64 = 64_000;

/** File API objects live 48h; refresh well before that. */
const UPLOAD_CACHE_TTL_MS = 40 * 60 * 60 * 1000;

interface CachedUpload {
  uri: string;
  mimeType: string;
  expiresAt: number;
}

/** content-hash+backend → uploaded file, so one PDF is uploaded once per
 *  backend instead of once per pipeline step (a grading run makes ~6 calls). */
const uploadCache = new Map<string, CachedUpload>();
/** URIs WE uploaded, and to which backend — distinguishes our fileData parts
 *  from foreign ones (e.g. legacy items holding official File API URIs). */

function pruneUploadCache() {
  const now = Date.now();
  for (const [key, entry] of uploadCache) {
    if (entry.expiresAt <= now) {
      uploadCache.delete(key);
    }
  }
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function uploadToBackend(
  client: GoogleGenAI,
  backendId: BackendId,
  b64: string,
  mimeType: string,
  progressCallback: (message: string) => void,
  stepLabel: string,
  /** The run's UI language — these lines are shown verbatim to the user. */
  language?: string
): Promise<CachedUpload> {
  pruneUploadCache();
  const key = `${backendId}:${createHash("sha256").update(b64).digest("hex")}`;
  const hit = uploadCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit;

  const bytes = Buffer.from(b64, "base64");
  progressCallback(language === "english"
    ? `Uploading file (${Math.round(bytes.length / 1024)} KB, Gemini API)…`
    : `Lade Datei hoch (${Math.round(bytes.length / 1024)} KB, Gemini API)…`);
  const tmpPath = path.join(os.tmpdir(), `gemini-upload-${createHash("md5").update(key).digest("hex")}`);
  await fs.writeFile(tmpPath, bytes);

  let uploaded;
  try {
    uploaded = await withTimeout(
      (signal) => client.files.upload({ file: tmpPath, config: { mimeType, abortSignal: signal } }),
      `${stepLabel} file upload`,
      UPLOAD_TIMEOUT_MS
    );
  } finally {
    await fs.unlink(tmpPath).catch(() => {});
  }

  // Files enter PROCESSING before they are usable — wait for ACTIVE, or the
  // generate call would 400 with "file is not in an ACTIVE state".
  let file = uploaded;
  const deadline = Date.now() + 90_000;
  while (file.state === "PROCESSING" && file.name && Date.now() < deadline) {
    await sleep(2_000);
    file = await client.files.get({ name: file.name });
  }
  if (!file.uri || (file.state && file.state !== "ACTIVE")) {
    throw new FileUploadError(`File upload for ${stepLabel} ended in state ${file.state ?? "unknown"} (no usable URI).`);
  }

  const entry: CachedUpload = {
    uri: file.uri,
    mimeType: file.mimeType || mimeType,
    expiresAt: Date.now() + UPLOAD_CACHE_TTL_MS,
  };
  uploadCache.set(key, entry);
  return entry;
}

export type GenerateRequest = Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">;

interface AdaptedRequest {
  request: GenerateRequest;
  /** Number of file parts (inline or fileData) the model is EXPECTED to see. */
  fileCount: number;
  /** Rough floor of prompt tokens the attached files must contribute. */
  fileTokenFloor: number;
  /** Total characters of text parts + system instruction (for drop detection). */
  textChars: number;
  /** Human-readable notes about anything that was dropped or downgraded. */
  degraded: string[];
}

/** Gemini bills ≈258 tokens per PDF page. Page count is unknown here, so the
 *  floor assumes VERY heavy pages (1 MB/page — iPhone scans) at half credit:
 *  129 tokens per MB, minimum one page. */
function fileTokenFloorFor(b64Length: number, mimeType: string): number {
  if (mimeType === "application/pdf") {
    const approxBytes = (b64Length * 3) / 4;
    return Math.max(129, Math.round((approxBytes / 1_000_000) * 129));
  }
  return 129;
}

function collectSystemInstructionChars(request: GenerateRequest): number {
  const si = (request as { config?: { systemInstruction?: unknown } }).config?.systemInstruction;
  if (!si) return 0;
  if (typeof si === "string") return si.length;
  const parts = (si as { parts?: unknown }).parts;
  if (Array.isArray(parts)) {
    return parts.reduce((sum: number, p) => sum + (typeof (p as PartLike)?.text === "string" ? ((p as PartLike).text as string).length : 0), 0);
  }
  return 0;
}

/**
 * Rewrites a request's parts for one backend under one transport mode:
 *  - inline mode keeps inlineData as-is, auto-promoting to uploads only when
 *    the total would blow Google's 20 MB request cap;
 *  - file_api mode uploads every non-trivial inlineData part to THIS backend
 *    (cached) and swaps in the fileData URI, falling back to inline when an
 *    upload fails but the bytes still fit;
 *  - foreign fileData URIs (not uploaded by us to this backend) are kept for
 *    the official API but stripped for the wrapper — its AI Studio account
 *    cannot read files that belong to the official API key's project.
 */
export async function adaptRequestForBackend(
  client: GoogleGenAI,
  backendId: BackendId,
  request: GenerateRequest,
  transport: FileTransport,
  progressCallback: (message: string) => void,
  stepLabel: string,
  /** The run's UI language — see uploadToBackend. */
  language?: string
): Promise<AdaptedRequest> {
  const degraded: string[] = [];
  let fileCount = 0;
  let fileTokenFloor = 0;
  let textChars = collectSystemInstructionChars(request);
  let inlineTotal = 0;

  if (!Array.isArray(request.contents)) {
    return { request, fileCount, fileTokenFloor, textChars, degraded };
  }

  // Pass 1: adapt each part. `parts: null` = leave the content untouched.
  type Adapted = { part: PartLike; inlineB64Len: number };
  const adaptedContents: { content: Record<string, unknown>; parts: Adapted[] | null }[] = [];
  for (const content of request.contents) {
    if (typeof content !== "object" || content === null || !("parts" in content) || !Array.isArray((content as { parts?: unknown }).parts)) {
      adaptedContents.push({ content: content as Record<string, unknown>, parts: null });
      continue;
    }
    const outParts: Adapted[] = [];
    for (const rawPart of (content as { parts: PartLike[] }).parts) {
      const part = rawPart as PartLike;
      if (typeof part?.text === "string") {
        textChars += part.text.length;
        outParts.push({ part, inlineB64Len: 0 });
        continue;
      }
      if (part?.inlineData?.data) {
        const b64 = part.inlineData.data;
        const mime = part.inlineData.mimeType || "application/octet-stream";
        if (transport === "file_api" && b64.length >= FILE_API_MIN_B64) {
          try {
            const up = await uploadToBackend(client, backendId, b64, mime, progressCallback, stepLabel, language);
            fileCount++;
            fileTokenFloor += fileTokenFloorFor(b64.length, mime);
            outParts.push({ part: { fileData: { fileUri: up.uri, mimeType: up.mimeType } }, inlineB64Len: 0 });
            continue;
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            if (b64.length <= INLINE_SOFT_LIMIT_B64) {
              console.warn(`[Gemini Files] Upload failed for ${stepLabel} (${backendId}) — sending inline instead: ${msg}`);
              degraded.push(language === "english"
                ? `Upload failed, sending the file inline (${Math.round((b64.length * 3) / 4 / 1024)} KB).`
                : `Upload fehlgeschlagen, Datei wird inline gesendet (${Math.round((b64.length * 3) / 4 / 1024)} KB).`);
              // fall through to inline handling below
            } else {
              throw new FileUploadError(`Upload failed for ${stepLabel} and the file is too large to inline: ${msg}`);
            }
          }
        }
        fileCount++;
        fileTokenFloor += fileTokenFloorFor(b64.length, mime);
        inlineTotal += b64.length;
        outParts.push({ part, inlineB64Len: b64.length });
        continue;
      }
      if (part?.fileData?.fileUri) {
        // There is exactly one backend ("official"), so every minted URI is
        // ours. The old foreign-URI strip branch here was scaffolding for the
        // removed AI-Studio wrapper and could never run.
        fileCount++;
        fileTokenFloor += 129;
        outParts.push({ part, inlineB64Len: 0 });
        continue;
      }
      outParts.push({ part, inlineB64Len: 0 });
    }
    adaptedContents.push({ content: content as Record<string, unknown>, parts: outParts });
  }

  // Pass 2 (inline mode): if the combined inline payload would exceed the
  // request cap, promote the biggest parts to uploads until it fits.
  if (inlineTotal > INLINE_SOFT_LIMIT_B64) {
    const allInline = adaptedContents
      .flatMap((c) => c.parts ?? [])
      .filter((p) => p.inlineB64Len > 0)
      .sort((a, b) => b.inlineB64Len - a.inlineB64Len);
    for (const entry of allInline) {
      if (inlineTotal <= INLINE_SOFT_LIMIT_B64) break;
      const inline = entry.part.inlineData!;
      const up = await uploadToBackend(client, backendId, inline.data, inline.mimeType, progressCallback, stepLabel, language);
      progressCallback(language === "english"
        ? `File too large to send inline — attached via file upload (${stepLabel}).`
        : `Datei zu groß für Inline-Versand — per File-Upload angehängt (${stepLabel}).`);
      inlineTotal -= entry.inlineB64Len;
      entry.part = { fileData: { fileUri: up.uri, mimeType: up.mimeType } };
      entry.inlineB64Len = 0;
    }
  }

  const rebuiltContents = adaptedContents.map(({ content, parts }) =>
    parts === null ? content : { ...content, parts: parts.map((p) => p.part) }
  );

  return {
    request: { ...request, contents: rebuiltContents as GenerateRequest["contents"] },
    fileCount,
    fileTokenFloor,
    textChars,
    degraded,
  };
}

export type GenerateResponse = Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>;

/**
 * Silent-drop tripwire. Preferred signal: usageMetadata.promptTokensDetails —
 * a request whose files reached the model bills a non-TEXT modality with a
 * non-zero token count. Backends that omit the per-modality breakdown fall
 * back to a lowballed byte floor; no usageMetadata at all ⇒ no verdict.
 */
export function assertFilesWereSeen(response: GenerateResponse, adapted: AdaptedRequest, backendId: BackendId, stepLabel: string) {
  if (adapted.fileCount === 0) return;
  const usage = response.usageMetadata;
  const promptTokens = usage?.promptTokenCount;
  if (!usage || typeof promptTokens !== "number") {
    console.warn(`[Gemini Files] ${stepLabel} (${backendId}): no usageMetadata — cannot verify the file reached the model.`);
    return;
  }
  const details = usage.promptTokensDetails;
  if (Array.isArray(details) && details.length > 0) {
    const fileTokens = details
      .filter((d) => d.modality && !String(d.modality).includes("TEXT"))
      .reduce((sum, d) => sum + (d.tokenCount ?? 0), 0);
    if (fileTokens === 0) {
      throw new FileDroppedError(
        `${stepLabel} (${backendId}): the ${adapted.fileCount} attached file(s) billed 0 non-text prompt tokens — the file was silently discarded.`
      );
    }
    return;
  }
  const floor = Math.round(adapted.textChars / 4 / 2) + adapted.fileTokenFloor;
  if (promptTokens < floor) {
    throw new FileDroppedError(
      `${stepLabel} (${backendId}): prompt was only ${promptTokens} tokens but the ${adapted.fileCount} attached file(s) require ≥${floor} — the file was silently discarded.`
    );
  }
}
