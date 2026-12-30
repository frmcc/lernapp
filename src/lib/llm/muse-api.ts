// Meta Model API client for Muse: a Gemini-shaped request becomes one streamed Responses-API call at the pinned
// effort, returning text + usage or throwing MuseApiError. No DB, no metering (muse-dispatch.ts). Suite: test:muse.
import { createHash } from "crypto";
import { PDFDocument } from "pdf-lib";
import { MUSE_EFFORT } from "./muse-models";

/**
 * Why the Responses protocol (`POST /v1/responses`) and not Chat Completions: its
 * terminal `response.completed` event is documented to carry the usage object, which
 * metering needs; Chat Completions documents no usage for a streamed call.
 *
 * Why streaming: Meta answers a long NON-streaming request with HTTP 504, and at
 * `xhigh` the model reasons for minutes before its first visible token.
 */
const MUSE_API_BASE = "https://api.meta.ai/v1";

/** Per-call deadline. Streaming removes Meta's own time limit, so this is the only thing
 *  that stops a hung stream from eating the 60-min request (docs/infrastructure.md). */
export const MUSE_CALL_TIMEOUT_MS = 15 * 60_000;

/** How often a running stream asks the pipeline's stop checker — a stop must not wait
 *  out a multi-minute reasoning phase. */
const CANCEL_POLL_MS = 15_000;

/** Output cap, set to the model's maximum: reasoning tokens count against it, and the
 *  default is only "model-dependent" — an xhigh run must not be cut off by it. */
export const MUSE_MAX_OUTPUT_TOKENS = 131_072;

/** Meta extracts the text of a PDF's first 100 pages only (and keeps the first 50 page
 *  images). A longer PDF would be read silently incomplete, so the step goes to Gemini. */
export const MUSE_PDF_PAGE_LIMIT = 100;

/** Meta's inline-file cap is 50 MB; counted on the base64 text, which is what travels. */
const MUSE_INLINE_B64_LIMIT = 50_000_000;

// ── Request translation ─────────────────────────────────────────────────────

type Part = { text?: string; inlineData?: { data?: string; mimeType?: string }; fileData?: unknown };
type Content = string | { role?: string; parts?: Part[] };

type MuseContentPart =
  | { type: "input_text"; text: string }
  | { type: "output_text"; text: string }
  | { type: "input_file"; filename: string; file_data: string }
  | { type: "input_image"; image_url: string };

export interface MusePayload {
  instructions: string;
  input: { role: "user" | "assistant"; content: MuseContentPart[] }[];
  temperature?: number;
}

export type MusePayloadResult = { ok: true; payload: MusePayload } | { ok: false; reason: string };

const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"]);
const baseMime = (m: string): string => m.split(";")[0].trim().toLowerCase();

/** Config fields the translation carries over. Any other one (a response schema, tools)
 *  has no Muse equivalent here, and silently dropping it would change what the step
 *  returns — such a request is left to the Gemini API. */
const TRANSLATED_CONFIG = new Set(["systemInstruction", "temperature", "abortSignal"]);

function instructionText(si: unknown): string {
  if (!si) return "";
  if (typeof si === "string") return si;
  if (Array.isArray(si)) return si.map(instructionText).join("\n");
  if (typeof si === "object") {
    const o = si as { text?: unknown; parts?: unknown };
    if (typeof o.text === "string") return o.text;
    if (Array.isArray(o.parts)) return o.parts.map(instructionText).join("\n");
  }
  return "";
}

const pageCounts = new Map<string, number | null>();

/** A base64 PDF's page count, or null when pdf-lib cannot parse it (Meta may still read
 *  it — only a KNOWN overlong PDF is refused). Memoised by content hash: every stage and
 *  every co-examiner of a run sends the same file. */
async function pdfPageCount(b64: string): Promise<number | null> {
  const key = createHash("sha256").update(b64).digest("hex");
  if (pageCounts.has(key)) return pageCounts.get(key) ?? null;
  let pages: number | null = null;
  try {
    pages = (await PDFDocument.load(Buffer.from(b64, "base64"), { ignoreEncryption: true })).getPageCount();
  } catch {
    pages = null;
  }
  if (pageCounts.size >= 64) pageCounts.clear();
  pageCounts.set(key, pages);
  return pages;
}

/** Translate a Gemini GenerateRequest-shaped object into a Responses-API payload: the
 *  system instruction becomes `instructions`, each turn a message, PDFs `input_file` and
 *  images `input_image` parts (inline base64 data URLs). `ok: false` names why Muse
 *  cannot serve it — audio, a File-API part, an overlong PDF, an untranslated config. */
export async function toMusePayload(request: { contents?: unknown; config?: Record<string, unknown> }): Promise<MusePayloadResult> {
  const config = request.config ?? {};
  const untranslated = Object.keys(config).filter((k) => config[k] !== undefined && !TRANSLATED_CONFIG.has(k));
  if (untranslated.length) return { ok: false, reason: `config field(s) ${untranslated.join(", ")} have no Muse translation` };

  const contents: Content[] = Array.isArray(request.contents)
    ? (request.contents as Content[])
    : request.contents !== undefined
      ? [request.contents as Content]
      : [];
  const input: MusePayload["input"] = [];
  let b64Total = 0;
  let pdfs = 0;
  for (const content of contents) {
    if (typeof content === "string") {
      input.push({ role: "user", content: [{ type: "input_text", text: content }] });
      continue;
    }
    const role = content.role === "model" ? "assistant" : "user";
    const parts: MuseContentPart[] = [];
    for (const part of content.parts ?? []) {
      if (typeof part.text === "string") {
        parts.push(role === "assistant" ? { type: "output_text", text: part.text } : { type: "input_text", text: part.text });
        continue;
      }
      const data = part.inlineData?.data;
      const mime = baseMime(part.inlineData?.mimeType ?? "");
      if (role === "user" && data && mime === "application/pdf") {
        const pages = await pdfPageCount(data);
        if (pages !== null && pages > MUSE_PDF_PAGE_LIMIT) {
          return { ok: false, reason: `a ${pages}-page PDF (Meta reads the first ${MUSE_PDF_PAGE_LIMIT} pages only)` };
        }
        pdfs++;
        b64Total += data.length;
        parts.push({ type: "input_file", filename: `material-${pdfs}.pdf`, file_data: `data:application/pdf;base64,${data}` });
        continue;
      }
      if (role === "user" && data && IMAGE_MIMES.has(mime)) {
        b64Total += data.length;
        parts.push({ type: "input_image", image_url: `data:${mime};base64,${data}` });
        continue;
      }
      const what = part.fileData ? "a File-API part" : mime ? `an attachment of type ${mime}` : "a non-text part";
      return { ok: false, reason: role === "assistant" ? `${what} in a model turn` : what };
    }
    if (parts.length) input.push({ role, content: parts });
  }
  if (!input.length) return { ok: false, reason: "an empty request" };
  if (b64Total > MUSE_INLINE_B64_LIMIT) return { ok: false, reason: `attachments over Meta's ${MUSE_INLINE_B64_LIMIT / 1_000_000} MB inline cap` };

  const payload: MusePayload = { instructions: instructionText(config.systemInstruction), input };
  if (typeof config.temperature === "number") payload.temperature = config.temperature;
  return { ok: true, payload };
}

// ── The call ────────────────────────────────────────────────────────────────

export class MuseApiError extends Error {
  status?: number;
  param?: string;
  code?: string;
  /** Worth one more attempt: rate limit, server error, a dropped connection. */
  retryable: boolean;
  retryAfterMs?: number;
  constructor(message: string, o: { status?: number; param?: string; code?: string; retryable?: boolean; retryAfterMs?: number } = {}) {
    super(message);
    this.name = "MuseApiError";
    this.status = o.status;
    this.param = o.param;
    this.code = o.code;
    this.retryable = o.retryable ?? false;
    this.retryAfterMs = o.retryAfterMs;
  }
}

export interface MuseResult {
  text: string;
  inputTokens: number;
  /** Visible + reasoning tokens: Meta bills reasoning as output and counts it here. */
  outputTokens: number;
  reasoningTokens: number;
  cachedTokens: number;
  /** The model id Meta reports having served — the log line names this one. */
  servedModel: string;
}

/** The key, read per call (never at module load) and never logged. Raw in a local `.env`;
 *  in prod it arrives as `b64:<base64>`, the form deploy-gcp.sh forwards it in — Meta
 *  documents keys as `LLM|<app id>|<token>`, and "|" is the delimiter of its
 *  --set-env-vars string (keys issued in 2026-09 used "_"; the encoding covers both). */
export function museApiKey(): string {
  const raw = process.env.META_MODEL_API_KEY?.trim() ?? "";
  return raw.startsWith("b64:") ? Buffer.from(raw.slice(4), "base64").toString("utf8").trim() : raw;
}

/** Optional request fields Meta has refused BY NAME in this process — see museGenerate. */
const OPTIONAL_FIELDS = ["max_output_tokens", "store"];
const droppedFields = new Set<string>();

/** The Responses-API request body for one call. */
export function museRequestBody(model: string, payload: MusePayload): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model,
    input: payload.input,
    reasoning: { effort: MUSE_EFFORT },
    stream: true,
    // No server-side copy: nothing here is ever fetched again (`previous_response_id`),
    // and Meta's default, `true`, keeps the response indefinitely.
    store: false,
    max_output_tokens: MUSE_MAX_OUTPUT_TOKENS,
  };
  if (payload.instructions) body.instructions = payload.instructions;
  if (payload.temperature !== undefined) body.temperature = payload.temperature;
  for (const f of droppedFields) delete body[f];
  return body;
}

async function httpError(res: Response): Promise<MuseApiError> {
  let message = `HTTP ${res.status}`;
  let param: string | undefined;
  let code: string | undefined;
  try {
    const body = (await res.json()) as { error?: { message?: string; type?: string; param?: string | null; code?: string | null } };
    if (body.error?.message) message = `HTTP ${res.status}${body.error.type ? ` ${body.error.type}` : ""}: ${body.error.message}`;
    param = body.error?.param ?? undefined;
    code = body.error?.code ?? body.error?.type ?? undefined;
  } catch {
    /* not the JSON envelope — the status says enough */
  }
  const raw = res.headers.get("retry-after");
  const seconds = raw === null ? NaN : Number(raw);
  return new MuseApiError(message, {
    status: res.status,
    param,
    code,
    retryable: res.status === 429 || res.status >= 500,
    retryAfterMs: Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined,
  });
}

/** A 400 that names one of the optional fields — the one field worth dropping and retrying. */
function refusedOptionalField(err: MuseApiError): string | null {
  if (err.status !== 400) return null;
  return OPTIONAL_FIELDS.find((f) => !droppedFields.has(f) && (err.param === f || err.message.includes(f))) ?? null;
}

const serverSide = (code: string | undefined): boolean => /server|shutting|overload|rate_limit|unavailable/i.test(code ?? "");

interface ResponseObject {
  status?: string;
  model?: string;
  error?: { message?: string; code?: string } | null;
  incomplete_details?: { reason?: string } | null;
  output?: { type?: string; content?: { type?: string; text?: string }[] }[];
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    input_tokens_details?: { cached_tokens?: number };
    output_tokens_details?: { reasoning_tokens?: number };
  };
}

interface ResponsesEvent {
  type?: string;
  delta?: string;
  message?: string;
  code?: string;
  error?: { message?: string; code?: string } | null;
  response?: ResponseObject;
}

/** A finished response object → the result, or the error its status stands for. The
 *  object's own output is the text; the streamed deltas are the fallback. */
function finishResponse(r: ResponseObject, deltas: string, requestedModel: string): MuseResult {
  if (r.status === "incomplete") {
    throw new MuseApiError(`incomplete response (${r.incomplete_details?.reason ?? "no reason given"})`, { code: "incomplete" });
  }
  if (r.status === "failed") {
    throw new MuseApiError(`response failed: ${r.error?.message ?? "no message"}`, { code: r.error?.code, retryable: serverSide(r.error?.code) });
  }
  const full = (r.output ?? [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .filter((c) => c.type === "output_text" && typeof c.text === "string")
    .map((c) => c.text)
    .join("");
  const text = full || deltas;
  if (!text.trim()) throw new MuseApiError("empty response", { code: "empty", retryable: true });
  const u = r.usage ?? {};
  return {
    text,
    inputTokens: u.input_tokens ?? 0,
    outputTokens: u.output_tokens ?? 0,
    reasoningTokens: u.output_tokens_details?.reasoning_tokens ?? 0,
    cachedTokens: u.input_tokens_details?.cached_tokens ?? 0,
    servedModel: r.model || requestedModel,
  };
}

/** Fold one SSE event block into the stream's state: text deltas accumulate, the terminal
 *  events finish (completed) or throw (incomplete, failed, error). The event's name is
 *  its JSON `type`, else its `event:` line. */
function foldEvent(block: string, state: { deltas: string }, requestedModel: string): MuseResult | null {
  const lines = block.split(/\r?\n/);
  const name = lines.find((l) => l.startsWith("event:"))?.slice(6).trim();
  const data = lines
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trimStart())
    .join("\n");
  if (!data || data === "[DONE]") return null;
  let ev: ResponsesEvent;
  try {
    ev = JSON.parse(data) as ResponsesEvent;
  } catch {
    return null; // a keep-alive or a line we do not read
  }
  switch (ev.type ?? name) {
    case "response.output_text.delta":
      if (typeof ev.delta === "string") state.deltas += ev.delta;
      return null;
    case "response.completed":
      return finishResponse({ ...ev.response, status: "completed" }, state.deltas, requestedModel);
    case "response.incomplete":
      return finishResponse({ ...ev.response, status: "incomplete" }, state.deltas, requestedModel);
    case "response.failed":
      return finishResponse({ ...ev.response, status: "failed" }, state.deltas, requestedModel);
    case "error": {
      const code = ev.code ?? ev.error?.code;
      throw new MuseApiError(`stream error: ${ev.message ?? ev.error?.message ?? "no message"}`, { code, retryable: serverSide(code) });
    }
    default:
      return null;
  }
}

/** Read a Responses-API SSE stream to its terminal event. Exported for the suite. */
export async function readMuseStream(body: ReadableStream<Uint8Array>, requestedModel: string): Promise<MuseResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const state = { deltas: "" };
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    buffer += value ? decoder.decode(value, { stream: true }) : "";
    if (done) buffer += decoder.decode() + "\n\n";
    for (let cut = buffer.search(/\r?\n\r?\n/); cut >= 0; cut = buffer.search(/\r?\n\r?\n/)) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut).replace(/^\r?\n\r?\n/, "");
      const result = foldEvent(block, state, requestedModel);
      if (result) {
        reader.cancel().catch(() => {});
        return result;
      }
    }
    if (done) break;
  }
  throw new MuseApiError("the stream ended before response.completed", { code: "truncated", retryable: true });
}

/**
 * One Muse call: POST the request, read the stream, return text + usage. Throws
 * MuseApiError (or the stop checker's own error). Never retries a failed call — that
 * is the dispatcher's decision — with one exception: a 400 that names an OPTIONAL field
 * (`max_output_tokens`, `store`) is re-sent without it at once, and the field stays off
 * for the rest of the process, so a limit Meta does not accept costs one round trip and
 * says so in the log instead of failing every Muse step.
 */
export async function museGenerate(
  model: string,
  payload: MusePayload,
  opts: { checkCancelled?: () => Promise<void>; timeoutMs?: number } = {},
): Promise<MuseResult> {
  const key = museApiKey();
  if (!key) throw new MuseApiError("META_MODEL_API_KEY is not set", { code: "no_key" });
  const controller = new AbortController();
  const ms = opts.timeoutMs ?? MUSE_CALL_TIMEOUT_MS;
  let stopReason: unknown = null;
  const timer = setTimeout(() => {
    stopReason = new MuseApiError(`timeout: no complete answer within ${Math.round(ms / 1000)}s`, { code: "timeout" });
    controller.abort();
  }, ms);
  const check = opts.checkCancelled;
  const poll = check
    ? setInterval(() => {
        check().catch((err: unknown) => {
          stopReason = err;
          controller.abort();
        });
      }, CANCEL_POLL_MS)
    : null;
  try {
    for (;;) {
      const res = await fetch(`${MUSE_API_BASE}/responses`, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(museRequestBody(model, payload)),
        signal: controller.signal,
      });
      if (!res.ok) {
        const err = await httpError(res);
        const field = refusedOptionalField(err);
        if (!field) throw err;
        droppedFields.add(field);
        console.warn(`[Muse] the API refused "${field}" (${err.message.slice(0, 160)}) — sending requests without it from now on`);
        continue;
      }
      // A server that answers a streamed request with one JSON object instead of SSE
      // still sent a complete response — read it rather than failing the step.
      if ((res.headers.get("content-type") ?? "").includes("application/json")) {
        return finishResponse((await res.json()) as ResponseObject, "", model);
      }
      if (!res.body) throw new MuseApiError("the response has no body", { code: "truncated", retryable: true });
      return await readMuseStream(res.body, model);
    }
  } catch (err) {
    if (stopReason) throw stopReason;
    if (err instanceof MuseApiError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    const cause = (err as { cause?: { code?: string } } | null)?.cause?.code;
    throw new MuseApiError(`network: ${msg}${cause ? ` (${cause})` : ""}`, { code: "network", retryable: true });
  } finally {
    clearTimeout(timer);
    if (poll) clearInterval(poll);
  }
}
