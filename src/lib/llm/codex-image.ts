// One picture on the ChatGPT subscription: the Codex CLI's own image tool (gpt-image-2), run on the owner's sign-in and
// never billed. Caller: subscription-picture.ts. Server only. Suite: codexpicture.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db";
import { onCodexModel } from "./codex-dispatch";
import { CodexGenerationError, codexFailure } from "./codex-errors";
import { codexAllowedForUser, withCodexSlot, type CodexHome } from "./codex-login";
import { codexExecArgs, readCodexEvents, spawnCodex } from "./codex-process";
import { IMAGE_MAX_BYTES, IMAGE_MIN_BYTES, detectImageMime, type GeminiCliImageResult } from "./gemini-cli-image";

/**
 * WHAT THE CLI DOES WITH A PICTURE, measured against codex-cli 0.180.0 on 2027-01-02 (re-measure at a version bump):
 *
 *   • The tool is `image_gen.imagegen` and posts to `…/images/generations`. Most models reach a tool only through „code
 *     mode“, a V8 isolate, so that is switched on for this run as well. Tried inside it: no file system, no process, no
 *     import, no fetch; `apply_patch` is refused by the read-only sandbox. The image tool can take a picture FILE of this
 *     machine as a model to edit, which is why the instructions forbid it: the prompt is built here, from stored facts.
 *   • The file lands in `$CODEX_HOME/generated_images/<thread id>/`, also under `--ephemeral`; stdout names only the thread.
 *   • When the tool fails the run still ends well. The reason stands on stderr alone („image generation failed: http 429 …“).
 */
const SWITCHES = ["features.image_generation=true", "features.code_mode_host=true"];
/** It only hands the prompt on, so the model that uses least. */
const DRIVER = "codex-luna-latest";
/** The tool's own words: „needs a few minutes to finish“. */
const TIMEOUT_MIN = 8;
/** A picture is background work: it gives up rather than wait long for a sign-in that is being renewed. */
const WAIT_MAX_MS = 3 * 60_000;

const INSTRUCTIONS = `You make one picture. Call the image generation tool exactly once. Its prompt is the user's message, word for word and complete.
Pass no file path and no earlier picture, and ask for no transparent background. Use no other tool.
Wait until the picture is finished, then reply with the word OK.`;

/** Why the image tool failed, out of the run's stderr; null = it says nothing. */
export function pictureFailure(stderr: string): CodexGenerationError | null {
  const line = /image generation failed: (.+)/.exec(stderr)?.[1];
  if (!line) return null;
  const quoted = /Some\((".*")\)/.exec(line);
  let body = line;
  try { if (quoted) body = `${line.slice(0, quoted.index)}${JSON.parse(quoted[1]) as string}`; } catch { /* the line as it is */ }
  return codexFailure(body);
}

/** The run's newest picture. Only real image files of this run's own directory count. */
async function readPicture(dir: string): Promise<Pick<GeminiCliImageResult, "bytes" | "mimeType"> | null> {
  const found: { file: string; at: number }[] = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isFile()) continue;
    const file = path.join(dir, entry.name), stat = await fs.stat(file);
    if (stat.size >= IMAGE_MIN_BYTES && stat.size <= IMAGE_MAX_BYTES) found.push({ file, at: stat.mtimeMs });
  }
  for (const { file } of found.sort((a, b) => b.at - a.at)) {
    const bytes = await fs.readFile(file), mimeType = detectImageMime(bytes);
    if (mimeType) return { bytes, mimeType };
  }
  return null;
}

async function draw(home: CodexHome, model: string | null, prompt: string): Promise<GeminiCliImageResult> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-picture-"));
  let pictures: string | null = null;
  try {
    const instructionsFile = path.join(dir, "instructions.md"), empty = path.join(dir, "work");
    await fs.mkdir(empty);
    await fs.writeFile(instructionsFile, INSTRUCTIONS);
    const run = await spawnCodex(home.dir, codexExecArgs({ dir: empty, instructionsFile, images: [], model, switches: SWITCHES }), prompt, TIMEOUT_MIN * 60_000);
    const thread = /"thread_id":"([0-9a-f-]{16,64})"/.exec(run.stdout)?.[1];
    pictures = thread ? path.join(home.dir, "generated_images", thread) : null;
    const picture = pictures ? await readPicture(pictures) : null;
    const answer = readCodexEvents(run.stdout);
    if (picture) return { ...picture, servedModel: model ?? "default", inputTokens: answer.inputTokens, outputTokens: answer.outputTokens };
    if (run.timedOut) throw new CodexGenerationError("timeout", `Codex CLI timed out after ${TIMEOUT_MIN} min`);
    if (answer.failed !== null) throw codexFailure(answer.failed);
    throw pictureFailure(run.stderr) ?? new CodexGenerationError("other", "Codex: the run ended without a picture");
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    if (pictures) await fs.rm(pictures, { recursive: true, force: true }).catch(() => {});
  }
}

/** Draws one picture on the owner's ChatGPT subscription or throws CodexGenerationError. It runs beside the queue's calls:
 *  a picture of several minutes must not hold the slot a grade waits for. */
export async function codexGenerateImage(prompt: string, o: { userId: string }): Promise<GeminiCliImageResult> {
  if (!(await codexAllowedForUser(o.userId))) throw new CodexGenerationError("plan", "subscription provider not available for this account");
  const until = Date.now() + WAIT_MAX_MS;
  const res = (await withCodexSlot({
    beside: true,
    throwIfCancelled: async () => { if (Date.now() > until) throw new CodexGenerationError("other", "Codex: the sign-in was busy for too long"); },
  }, (home) => onCodexModel(home, DRIVER, (model) => draw(home, model, prompt))))!;
  console.log(`[Codex] concept_image drawn through ${res.servedModel} (${Math.round(res.bytes.length / 1024)} KB — subscription, not billed)`);
  prisma.tokenUsageLog
    .create({ data: { userId: o.userId, action: "concept_image", model: DRIVER, backend: "codex", inputTokens: res.inputTokens, outputTokens: res.outputTokens, creditsDeducted: 0 } })
    .catch((err: unknown) => console.warn("[Codex] usage log failed:", err instanceof Error ? err.message : err));
  return res;
}
