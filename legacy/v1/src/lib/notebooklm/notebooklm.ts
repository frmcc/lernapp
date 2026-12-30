// NotebookLM client (the operator's wrapper or the user's own): notebooks, sources, chat,
// artifacts, and the podcast and video workers the pipelines start.
// SECTIONS (grep "^// §"):
//   §1 Target, URL and fetch · §2 Video prompts worker · §3 Notebooks, sources and chat
//   §4 Artifacts · §5 Podcast worker
import { prisma } from "@/lib/db";
import fs from "fs/promises";
import path from "path";
import { sendPushNotification } from "@/lib/platform/push";
import { downloadFile } from "@/lib/platform/blob-storage";
import { nlmEndpointForUser } from "./notebooklm-endpoint";
import { alignStyleLine, audioOptionsFor, pickVideoStyle, styleLabel, videoOptionsFor } from "./nlm-artifact-options";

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

// §2 Video prompts worker
/**
 * Background worker that builds the two post-grading study videos.
 *
 * It creates a notebook, uploads the lecture PDF and generates one Video
 * Overview per episode brief. It used to only *type the briefs into the
 * notebook chat* — the same bug the podcast had before it was fixed: the chat
 * never reaches the Video-Overview customization field, so nothing was ever
 * rendered and the "Video" chip linked to a notebook with two chat messages
 * in it.
 */
export async function generateVideoPromptsWorker(
  itemId: string,
  isPass: boolean,
  subjectMain: string,
  prompt1: string,
  prompt2: string,
  language?: string
) {
  const en = language === "english";
  console.log(`[NotebookLM Video] Starting worker for item ${itemId} (Pass: ${isPass})`);
  
  let itemUserId: string | undefined;
  
  try {
    const item = await prisma.sRSItem.findUnique({ where: { id: itemId } });
    if (!item) throw new Error("Item not found");
    itemUserId = item.userId;
    /* Whose wrapper. Resolved from the item's OWNER, not the caller — grading
       runs in a background `after()` where there is no session, and the
       notebook must land in the account of whoever the module belongs to. */
    const ep = (await nlmEndpointForUser(item.userId)) ?? undefined;

    // 1. Create a new notebook
    const title = `${isPass ? "Pass" : "Repeat"}: ${subjectMain}`;
    console.log(`[NotebookLM Video] Creating notebook: ${title}`);
    const notebookId = await createNotebook(title, ep);

    // 2. Upload the original PDF
    const sourceMaterial = item.sourceMaterialContent ? JSON.parse(item.sourceMaterialContent as string) : null;
    if (sourceMaterial && sourceMaterial.fileUrl) {
      console.log(`[NotebookLM Video] Downloading file from Blob Storage: ${sourceMaterial.fileUrl}`);
      try {
        const buffer = await downloadFile(sourceMaterial.fileUrl);
        await uploadFile(notebookId, "Vorlesungsmaterial.pdf", buffer.toString("base64"), "Vorlesungsmaterial.pdf", ep);
      } catch (e) {
        console.error(`[NotebookLM Video] Failed to download/upload file from Blob ${sourceMaterial.fileUrl}`, e);
      }
    } else {
      console.log(`[NotebookLM Video] No Blob URL found, skipping PDF upload.`);
    }

    // 3. Give NotebookLM time to ingest and index the PDF before asking it to
    //    build anything out of it (the podcast worker waits the same 30 s).
    console.log(`[NotebookLM Video] Waiting 30 seconds for the source to be indexed...`);
    await new Promise(resolve => setTimeout(resolve, 30000));

    // 4. Generate the episodes as real Video Overviews.
    //
    //    Format is always EXPLAINER — these are teaching videos, and the
    //    briefs already say "Format: Erklärvideo". The visual style is drawn
    //    at random per grading run, ONE style shared by both episodes so a
    //    two-part series looks like a series, and never anime or kawaii. The
    //    brief templates hardcode "Visueller Stil: Whiteboard", so that line
    //    is rewritten to whatever was actually requested — otherwise the model
    //    is told one style and the renderer is given another.
    const style = pickVideoStyle();
    const videoOptions = videoOptionsFor(style);
    console.log(`[NotebookLM Video] Style for this run: ${style} (format ${videoOptions.video_format}).`);

    const episodes = [
      { label: "1", prompt: prompt1 },
      { label: "2", prompt: prompt2 },
    ].filter(e => !!e.prompt);

    const started: { label: string; taskId: string }[] = [];
    for (const episode of episodes) {
      const brief = alignStyleLine(episode.prompt, style, language);
      try {
        const { taskId } = await generateArtifact(notebookId, "video", brief, language, ep, videoOptions);
        console.log(`[NotebookLM Video] Episode ${episode.label} triggered (task ${taskId ?? "unknown"}).`);
        if (taskId) started.push({ label: episode.label, taskId });
      } catch (e) {
        console.error(`[NotebookLM Video] artifacts/generate failed for episode ${episode.label} — falling back to chat-ask:`, e);
        // Same stance as the podcast worker: a wrapper that cannot generate
        // still gets the brief into the notebook, where the owner can press
        // the button themselves. Better than an empty notebook.
        await askChat(notebookId, brief, ep).catch(err =>
          console.error(`[NotebookLM Video] chat-ask fallback failed for episode ${episode.label}`, err));
      }
    }

    // 7. Save the notebook link to the database
    const newVideoUrl = `https://notebooklm.google.com/notebook/${notebookId}`;
    console.log(`[NotebookLM Video] Success! Saving videoUrl: ${newVideoUrl}`);
    
    let saved = false;
    let attempts = 0;
    while (!saved && attempts < 3) {
      const currentItem = await prisma.sRSItem.findUnique({ where: { id: itemId } });
      if (!currentItem) break;

      let videoHistory: { level: number, url: string, date: string }[] = [];
      if (currentItem.videoUrl) {
        try {
          const parsed = JSON.parse(currentItem.videoUrl);
          if (Array.isArray(parsed)) {
            videoHistory = parsed;
          } else {
            // Legacy string migration
            videoHistory = [{ level: currentItem.currentLevel - (isPass ? 1 : 0), url: currentItem.videoUrl, date: new Date().toISOString() }];
          }
        } catch {
          // Legacy string migration
          videoHistory = [{ level: currentItem.currentLevel - (isPass ? 1 : 0), url: currentItem.videoUrl, date: new Date().toISOString() }];
        }
      }

      videoHistory.push({
        level: currentItem.currentLevel,
        url: newVideoUrl,
        date: new Date().toISOString()
      });

      const result = await prisma.sRSItem.updateMany({
        where: { id: itemId, videoUrl: currentItem.videoUrl },
        data: { videoUrl: JSON.stringify(videoHistory) }
      });

      if (result.count > 0) {
        saved = true;
      } else {
        attempts++;
        await new Promise(resolve => setTimeout(resolve, 500)); // wait and retry
      }
    }

    // 8. Only now say anything. A video overview renders slower than audio,
    //    and the notebook link is saved above either way — so a wait that
    //    times out costs the message's precision, never the result. This
    //    worker used to push only on ERROR, so a finished video announced
    //    itself not at all.
    if (started.length > 0) {
      const results = await Promise.all(started.map(t => waitForArtifact(notebookId, t.taskId, ep)));
      const done = results.filter(r => r.state === "completed").length;
      const failed = results.filter(r => r.state === "failed").length;
      const label = styleLabel(style, language);
      const push =
        done > 0
          ? {
              title: `🎬 ${en ? "Video ready" : "Video fertig"}: ${subjectMain}`,
              body: en
                ? `${done} of ${started.length} episode(s) rendered in ${label} style.`
                : `${done} von ${started.length} Episode(n) im Stil „${label}“ fertig gerendert.`,
            }
          : failed === started.length
            ? {
                title: `❌ ${en ? "Video failed" : "Video fehlgeschlagen"}: ${subjectMain}`,
                body: en
                  ? "NotebookLM could not render the study video."
                  : "NotebookLM konnte das Lernvideo nicht rendern.",
              }
            : {
                title: `🎬 ${en ? "Video still rendering" : "Video läuft noch"}: ${subjectMain}`,
                body: en
                  ? "The video is taking longer than usual. The notebook is already linked in your list."
                  : "Das Video dauert länger als üblich. Das Notebook ist in der Liste bereits verlinkt.",
              };
      await sendPushNotification({
        ...push,
        tag: `video-${itemId}`,
        url: `/`,
        userId: itemUserId,
      }).catch(e => console.error("[NotebookLM Video] Push failed:", e));
    }

  } catch (err) {
    console.error(`[NotebookLM Video] Worker Error:`, err);
    if (itemUserId) {
      await sendPushNotification({
        title: "❌ Video Prompt Fehler",
        body: `Fehler bei der Video-Generierung für Item ${itemId}.`,
        tag: `video-error-${itemId}`,
        userId: itemUserId,
      }).catch(() => {});
    }
  }
}

// §3 Notebooks, sources and chat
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

export async function askChat(notebookId: string, question: string, ep?: NlmTarget) {
  const res = await nlmFetch(`${getApiUrl(ep)}/v1/notebooks/${notebookId}/chat/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question })
  }, FETCH_TIMEOUT_MS, ep);
  if (!res.ok) throw new Error(`Failed to ask chat: ${await res.text()}`);
  return await res.json();
}

// §4 Artifacts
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

// §5 Podcast worker
/**
 * Background worker that handles the full NotebookLM orchestration.
 * We run this detached from the main request because it takes 3-5 minutes.
 */
export async function generatePodcastWorker(
  itemId: string,
  podcastType: "pre" | "post",
  notebookId: string,
  textContent?: string,
  // `url` is the shape the generation pipeline now archives (a GCS object per
  // uploaded file). Older rows carry `base64`/`path`; both are still handled.
  memoryFiles?: {name?: string, base64?: string, mimeType: string, path?: string, url?: string}[],
  language?: string
) {
  const en = language === "english";
  console.log(`[NotebookLM] Starting worker for item ${itemId} (Type: ${podcastType}, Notebook: ${notebookId})`);
  
  let itemUserId: string | undefined;
  
  try {
    const item = await prisma.sRSItem.findUnique({ where: { id: itemId } });
    if (!item) throw new Error("Item not found");
    itemUserId = item.userId;
    /* Same as the video worker: the item's owner decides whose NotebookLM this
       podcast is created in, not whatever session happened to trigger it. */
    const ep = (await nlmEndpointForUser(item.userId)) ?? undefined;

    // Upload texts
    if (textContent) {
      console.log(`[NotebookLM] Uploading text material...`);
      await uploadText(notebookId, en ? "Lecture script" : "Vorlesungsskript", textContent, ep);
    }
    
    // Upload files from memory (base64) or disk (path) — uploadFile falls back
    // to fs.readFile(path) when no base64 is given. The old `if (!file.base64)
    // continue;` silently skipped every disk-backed file.
    // Only entries this function can actually READ count as memory files. A
    // non-empty array of entries it cannot read used to take this branch, skip
    // every one of them AND skip the blob fallback below — an empty notebook,
    // reported as success. (That is exactly what a url-only row did.)
    const usableFiles = (memoryFiles ?? []).filter((f) => f.base64 || f.path || f.url);
    if (usableFiles.length > 0) {
      for (const file of usableFiles) {
        console.log(`[NotebookLM] Uploading file: ${file.name || file.path || file.url}`);
        try {
          let base64 = file.base64;
          if (!base64 && !file.path && file.url) {
            base64 = (await downloadFile(file.url)).toString("base64");
          }
          await uploadFile(notebookId, file.path || file.name || "fallback.pdf", base64, file.name, ep);
        } catch(e) {
          console.error(`[NotebookLM] Failed to upload file ${file.name || file.path || file.url}`, e);
        }
      }
    } else {
      // Fallback: If no memory files were passed, try to fetch from Blob!
      const sourceMaterial = item.sourceMaterialContent ? JSON.parse(item.sourceMaterialContent as string) : null;
      if (sourceMaterial && sourceMaterial.fileUrl) {
        console.log(`[NotebookLM] Downloading file from Blob Storage: ${sourceMaterial.fileUrl}`);
        try {
          const buffer = await downloadFile(sourceMaterial.fileUrl);
          await uploadFile(notebookId, "Vorlesungsmaterial.pdf", buffer.toString("base64"), "Vorlesungsmaterial.pdf");
        } catch (e) {
          console.error(`[NotebookLM] Failed to download/upload file from Blob ${sourceMaterial.fileUrl}`, e);
        }
      }
    }
    
    // Select the prompt based on podcastType
    const aiPrompt = podcastType === "pre" ? item.prePodcastPrompt : item.postPodcastPrompt;
    const defaultInstruction = en
      ? "CRITICAL: Speak English! Structure the podcast as an interactive, easy-to-follow lecture."
      : "CRITICAL: Sprich Deutsch! Formuliere den Podcast als interaktive, leicht verständliche Vorlesung.";
    let finalInstructions = aiPrompt || defaultInstruction;

    // Ensure the output language is always enforced even if the AI forgot the
    // directive — but only prepend when NEITHER language token is present:
    // an English prompt must not get a German override glued on top.
    if (aiPrompt && !aiPrompt.includes("Sprich Deutsch") && !aiPrompt.includes("Speak English")) {
      finalInstructions = `${defaultInstruction}\n\n${aiPrompt}`;
    }
    
    // NotebookLM needs time to ingest and index the uploaded PDF before we can ask questions about it.
    console.log(`[NotebookLM] Waiting 30 seconds for NotebookLM to index the uploaded materials...`);
    await new Promise(resolve => setTimeout(resolve, 30000));
    
    // START the podcast: /artifacts/generate is the purpose-built endpoint —
    // it applies the Regieanweisung as the Audio-Overview customization AND
    // kicks off generation. The old chat-ask ("Erstelle mir einen podcast …")
    // only typed into the notebook chat: sources arrived, but the instruction
    // prompt never reached the customization field and nothing was generated —
    // the reported bug. The chat-ask stays as a best-effort fallback for an
    // automation service that predates the artifacts endpoint.
    console.log(`[NotebookLM] Triggering audio generation with instructions...`);
    // The two podcasts are deliberately different shapes: `pre` is the short
    // Brief you listen to on the way in, `post` is the full Deep Dive at
    // default length for consolidation after the quiz. Before this, the app
    // sent no format at all, so both were whatever NotebookLM defaulted to.
    // (src/lib/notebooklm/nlm-artifact-options.ts, pinned by `npm run test:nlmopts`.)
    const audioOptions = audioOptionsFor(podcastType);
    let audioTaskId: string | undefined;
    try {
      ({ taskId: audioTaskId } = await generateArtifact(notebookId, "audio", finalInstructions, language, ep, audioOptions));
      console.log(`[NotebookLM] Audio generation triggered for ${podcastType} (${audioOptions.audio_format}/${audioOptions.audio_length}, task ${audioTaskId ?? "unknown"}).`);
    } catch (e) {
      console.error(`[NotebookLM] artifacts/generate failed — falling back to chat-ask:`, e);
      const makeComQuestion = en
        ? `Create a podcast for me — here is the director brief: ${finalInstructions}`
        : `Erstelle mir einen podcast  hier die Regieanweisung: ${finalInstructions}`;
      await askChat(notebookId, makeComQuestion);
    }

    console.log(`[NotebookLM] Finished configuring NotebookLM for ${podcastType}.`);
    // Update DB with just a placeholder to mark it as configured
    // Update DB with the actual link to the Notebook
    const notebookUrl = `https://notebooklm.google.com/notebook/${notebookId}`;
    if (podcastType === "pre") {
      await prisma.sRSItem.update({
        where: { id: itemId },
        data: { prePodcastUrl: notebookUrl }
      });
    } else {
      await prisma.sRSItem.update({
        where: { id: itemId },
        data: { postPodcastUrl: notebookUrl }
      });
    }
    
    console.log(`[NotebookLM] Success! Notebook configured.`);

    // Wait for the render before claiming it is ready. The old push fired
    // right here — the moment generation was merely TRIGGERED — so "Audio
    // Ready" routinely arrived while the notebook was still rendering and the
    // tap landed on an empty Studio panel. The notebook link is already saved
    // above, so a wait that cannot conclude costs the message's precision and
    // nothing else.
    const audioReady = audioTaskId
      ? await waitForArtifact(notebookId, audioTaskId, ep)
      : { state: "unknown" as const };
    const kind = podcastType === "pre"
      ? (en ? "Warm-up audio (before)" : "Kurz-Audio (vorher)")
      : (en ? "Deep dive (after)" : "Deep Dive (nachher)");
    const push =
      audioReady.state === "completed"
        ? {
            title: `🎧 ${en ? "Audio ready" : "Audio fertig"}: ${item.subjectMain}`,
            body: en
              ? `${kind} has finished rendering and is ready to listen to.`
              : `${kind} ist fertig gerendert und kann angehört werden.`,
          }
        : audioReady.state === "failed"
          ? {
              title: `❌ ${en ? "Audio failed" : "Audio fehlgeschlagen"}: ${item.subjectMain}`,
              body: en
                ? `NotebookLM could not create ${kind.toLowerCase()}${audioReady.error ? `: ${audioReady.error}` : "."}`
                : `NotebookLM konnte ${kind} nicht erstellen${audioReady.error ? `: ${audioReady.error}` : "."}`,
            }
          : {
              title: `🎧 ${en ? "Audio still rendering" : "Audio läuft noch"}: ${item.subjectMain}`,
              body: en
                ? `${kind} is taking longer than usual. The notebook is already linked in your list.`
                : `${kind} dauert länger als üblich. Das Notebook ist in der Liste bereits verlinkt.`,
            };
    await sendPushNotification({
      ...push,
      tag: `podcast-${podcastType}-${itemId}`,
      url: `/`,
      userId: item.userId || undefined,
    }).catch(e => console.error("Push failed:", e));

  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    console.error(`[NotebookLM] Worker error for item ${itemId}:`, error);

    // Attempt error push
    await sendPushNotification({
      title: "❌ Podcast Fehler",
      body: `Fehler bei der Generierung: ${error.message}`,
      tag: `podcast-error-${itemId}`,
      userId: itemUserId,
    }).catch(() => {});

    // Rethrow so callers can record the failure: swallowing here made
    // podcast/generate's job row read "done" on EVERY failure (its
    // status-"error" branch was dead code — the push above, which most users
    // never enabled, was the only signal). quiz-generator awaits these
    // workers via Promise.allSettled, so the rethrow is absorbed there.
    throw error;
  }
}
