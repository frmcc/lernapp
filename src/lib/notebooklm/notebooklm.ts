// NotebookLM client (the operator's wrapper or the user's own): notebooks, sources and artifacts. v1's podcast and
// video-prompt workers (and the chat they fell back to) left with v1 on 2026-11-29: legacy/v1/README.md.
// SECTIONS (grep "^// §"):
//   §1 Target, URL and fetch · §2 Notebooks and sources · §3 Artifacts
import fs from "fs/promises";
import path from "path";

// §1 Target, URL and fetch
/**
 * Which service this call talks to. Passed down from the pipeline, which
 * resolved it once for the user (src/lib/notebooklm/notebooklm-endpoint.ts): their own
 * wrapper if they configured one in Settings, otherwise the operator's.
 *
 * Optional throughout so every existing call site keeps working: omit it and
 * the deployment's NOTEBOOKLM_API_URL is used, exactly as before.
 */
export type NlmTarget = { base: string; key?: string } | undefined;

export const getApiUrl = (ep?: NlmTarget) => {
  const url = ep?.base ?? process.env.NOTEBOOKLM_API_URL;
  if (!url) throw new Error("NOTEBOOKLM_API_URL not set in .env");
  return url.replace(/\/$/, ""); // Remove trailing slash
};

// Every NotebookLM call gets a hard client-side timeout via AbortSignal so a
// hung automation endpoint can't stall the worker indefinitely (undici has no
// overall timeout by default — a wedged /chat/ask left the worker "running"
// forever with no error push, which read as "it just didn't do it").
// Control calls (create/ask/generate) get 120s; file transfers scale with
// PDF size over a home uplink, so uploads/downloads get 10 minutes — a big
// scanned lecture must not be silently dropped from the notebook by a
// too-eager abort (the per-file catch would swallow it).
export const FETCH_TIMEOUT_MS = 120_000;
const TRANSFER_TIMEOUT_MS = 600_000;

/**
 * Shared secret for the wrapper (`NOTEBOOKLM_REST_API_KEY` on its side). The
 * wrapper drives a private Google session as the owner, so an unauthenticated
 * deployment lets anyone who learns the hostname act as that account. Sent on
 * every call, including transfers.
 *
 * Optional on purpose: a wrapper deployed without a key still works, so this
 * can be rolled out to the app before the key is set on the service. Set both
 * and the door closes; set neither and nothing changes.
 */
function nlmHeaders(init: RequestInit, ep?: NlmTarget): Headers {
  const headers = new Headers(init.headers);
  /* A user's own wrapper is used with THEIR key and nothing else. Falling back
     to the deployment's key here would send the operator's shared secret to a
     third-party host the user chose. */
  const key = ep ? ep.key : process.env.NOTEBOOKLM_API_KEY;
  if (key) headers.set("X-API-Key", key);
  return headers;
}

export async function nlmFetch(url: string, init: RequestInit = {}, timeoutMs = FETCH_TIMEOUT_MS, ep?: NlmTarget): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, headers: nlmHeaders(init, ep), signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// §2 Notebooks and sources
export async function createNotebook(title: string, ep?: NlmTarget): Promise<string> {
  const res = await nlmFetch(`${getApiUrl(ep)}/v1/notebooks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title })
  }, FETCH_TIMEOUT_MS, ep);
  if (!res.ok) throw new Error(`Failed to create notebook: ${await res.text()}`);
  const data = await res.json();
  return data.notebook.id;
}

/**
 * Delete a notebook. Used for exactly one thing: removing a notebook that was
 * just created and could not be filled — an empty, titled shell in the owner's
 * NotebookLM account is litter, not a result. Never used on a notebook that
 * has sources: those may carry the owner's own notes and chats by then.
 */
export async function deleteNotebook(notebookId: string, ep?: NlmTarget): Promise<boolean> {
  const res = await nlmFetch(`${getApiUrl(ep)}/v1/notebooks/${notebookId}`, { method: "DELETE" }, FETCH_TIMEOUT_MS, ep);
  return res.ok;
}

export async function uploadText(notebookId: string, title: string, content: string, ep?: NlmTarget) {
  const res = await nlmFetch(`${getApiUrl(ep)}/v1/notebooks/${notebookId}/sources/text`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, content })
  }, FETCH_TIMEOUT_MS, ep);
  if (!res.ok) throw new Error(`Failed to upload text: ${await res.text()}`);
  return await res.json();
}

/** `base64Data` may also be the bytes themselves (a Buffer: no base64 round-trip); neither → the file at `filePath`. */
export async function uploadFile(notebookId: string, filePath: string, base64Data?: string | Buffer, originalName?: string, ep?: NlmTarget) {
  const formData = new FormData();
  
  let fileBuffer: Buffer;
  const fileName = originalName || path.basename(filePath);
  
  if (base64Data) {
    fileBuffer = typeof base64Data === "string" ? Buffer.from(base64Data, "base64") : base64Data;
  } else {
    // Read file as Blob for fetch API
    fileBuffer = await fs.readFile(filePath);
  }
  
  const blob = new Blob([new Uint8Array(fileBuffer)]);
  formData.append("upload", blob, fileName);

  const res = await nlmFetch(`${getApiUrl(ep)}/v1/notebooks/${notebookId}/sources/file`, {
    method: "POST",
    body: formData
  }, TRANSFER_TIMEOUT_MS, ep);
  if (!res.ok) throw new Error(`Failed to upload file: ${await res.text()}`);
  return await res.json();
}

// §3 Artifacts
/**
 * What starting a generation gives us back.
 *
 * `taskId` is what makes completion knowable: the wrapper returns
 * notebooklm-py's GenerationStatus, whose `task_id` doubles as the artifact
 * id, and `waitForArtifact` polls it. A wrapper too old to return one still
 * generates — the caller simply cannot wait for it, and says so.
 */
export type ArtifactStart = { taskId?: string };

export async function generateArtifact(
  notebookId: string,
  type: "audio" | "video",
  instructions?: string,
  language?: string,
  ep?: NlmTarget,
  /**
   * Per-type shape: `audio_format`/`audio_length` or
   * `video_format`/`video_style`. Values MUST be the library's enum member
   * names ("DEEP_DIVE", "EXPLAINER") — src/lib/notebooklm/nlm-artifact-options.ts is the
   * only place that builds them, and explains why a number would 500.
   */
  extraOptions?: Record<string, string>
): Promise<ArtifactStart> {
  const en = language === "english";
  // The old default said "podcast" for both types, so a video generated
  // without a brief was told to structure itself as a lecture podcast.
  const fallbackInstruction = type === "video"
    ? (en
      ? "CRITICAL: Speak English! Build the video as a focused explainer, strictly on the uploaded material."
      : "CRITICAL: Sprich Deutsch! Baue das Video als fokussiertes Erklärvideo, strikt auf dem hochgeladenen Material.")
    : (en
      ? "CRITICAL: Speak English! Structure the podcast as an interactive, easy-to-follow lecture."
      : "CRITICAL: Sprich Deutsch! Formuliere den Podcast als interaktive, leicht verständliche Vorlesung.");
  const baseOptions: Record<string, string> = {
    instructions: instructions || fallbackInstruction,
    language: en ? "en" : "de",
  };
  const start = (options: Record<string, string>) => nlmFetch(
    `${getApiUrl(ep)}/v1/notebooks/${notebookId}/artifacts/generate`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type, options }),
    },
    FETCH_TIMEOUT_MS,
    ep
  );

  let res = await start({ ...baseOptions, ...(extraOptions ?? {}) });
  // A wrapper that predates the enum-coercion patch cannot read
  // audio_format/video_style: notebooklm-py's payload builder does
  // `audio_format.value`, so a JSON string arrives raw and the call dies with
  // "'str' object has no attribute 'value'" (500). Retry ONCE without the
  // shape options rather than let the caller fall through to chat-ask, which
  // generates nothing at all. That makes deploy order stop mattering — an
  // un-patched wrapper still renders the artifact, just at NotebookLM's
  // default shape, and says so in the log.
  if (!res.ok && extraOptions && (res.status === 400 || res.status >= 500)) {
    console.warn(`[NotebookLM] ${type}: wrapper rejected the shape options (HTTP ${res.status}) — retrying without them. Redeploy the wrapper to get ${JSON.stringify(extraOptions)}.`);
    res = await start(baseOptions);
  }
  if (!res.ok) throw new Error(`Failed to trigger generation: ${await res.text()}`);
  const data = await res.json().catch(() => null);
  const taskId = typeof data?.status?.task_id === "string" ? data.status.task_id : undefined;
  return { taskId };
}

/**
 * How long to keep asking whether an artifact has finished, and how often.
 *
 * A Deep Dive takes 3–5 minutes and a video overview longer, so 20 minutes is
 * generous enough that a slow render still produces a truthful notification,
 * and short enough that a wedged task cannot pin a background worker for the
 * rest of the container's life. The wrapper's own tasks endpoint can block
 * (`?wait=true`) but only for 300 s and behind our 120 s fetch timeout, so the
 * loop is driven from here instead.
 */
const ARTIFACT_POLL_INTERVAL_MS = 15_000;
const ARTIFACT_POLL_TIMEOUT_MS = 20 * 60_000;

export type ArtifactState = "completed" | "failed" | "timeout" | "unknown";
export type ArtifactResult = { state: ArtifactState; url?: string; error?: string };

/**
 * Wait until an artifact is actually playable.
 *
 * Why this exists: the "🎧 Audio Ready" push used to fire the moment
 * generation was TRIGGERED, so tapping it landed on a notebook that was still
 * rendering. notebooklm-py's `poll_status` is honest about that difference —
 * it downgrades a COMPLETED row whose media URL is not yet populated back to
 * in-progress — so polling it is precisely what makes the notification mean
 * what it says.
 *
 * Never throws. A wait that cannot conclude returns "timeout"/"unknown" and
 * lets the caller phrase it; losing the message's precision must not cost the
 * notebook, which is already saved by the time we get here.
 */
export async function waitForArtifact(
  notebookId: string,
  taskId: string,
  ep?: NlmTarget,
  timeoutMs = ARTIFACT_POLL_TIMEOUT_MS
): Promise<ArtifactResult> {
  const deadline = Date.now() + timeoutMs;
  let seenPending = false;
  while (Date.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, ARTIFACT_POLL_INTERVAL_MS));
    try {
      const res = await nlmFetch(
        `${getApiUrl(ep)}/v1/notebooks/${notebookId}/artifacts/tasks/${encodeURIComponent(taskId)}`,
        { method: "GET" }, FETCH_TIMEOUT_MS, ep
      );
      if (!res.ok) {
        // A wrapper without the tasks endpoint can never answer this question;
        // don't burn twenty minutes of polling to find that out repeatedly.
        if (res.status === 404 || res.status === 405) return { state: "unknown" };
        continue; // transient 5xx — ask again on the next tick
      }
      const data = await res.json().catch(() => null);
      const status: unknown = data?.status?.status;
      if (status === "completed") {
        const url = typeof data?.status?.url === "string" ? data.status.url : undefined;
        return { state: "completed", url };
      }
      if (status === "failed" || status === "removed") {
        const error = typeof data?.status?.error === "string" ? data.status.error : String(status);
        return { state: "failed", error };
      }
      // "pending" | "in_progress" | "not_found" (not listed yet) → keep waiting.
      if (typeof status === "string") seenPending = true;
    } catch {
      // Network blip: the next tick asks again.
    }
  }
  // "timeout" only if the task was ever actually observed; otherwise we never
  // got a usable answer at all and should not claim the render is slow.
  return { state: seenPending ? "timeout" : "unknown" };
}

export async function downloadArtifact(notebookId: string, type: "audio" | "video", ep?: NlmTarget) {
  const res = await nlmFetch(`${getApiUrl(ep)}/v1/notebooks/${notebookId}/artifacts/download?type=${type}`, {
    method: "GET"
  }, TRANSFER_TIMEOUT_MS, ep);
  
  if (!res.ok) {
    if (res.status === 404 || res.status === 400 || res.status === 500) {
      throw new Error("Artifact not ready or error");
    }
    throw new Error(`Failed to download: ${res.statusText}`);
  }
  
  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}
