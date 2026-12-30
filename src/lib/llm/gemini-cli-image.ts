// Gemini-Abo headless image generation: spawns `agy -p` with the built-in `image-generator` subagent
// (Nano Banana) on the owner's personal subscription login, extracts the generated image from the
// conversation's artifacts directory before ephemeral HOME cleanup, and returns verified image bytes.
// Strictly personal (root rule 2): gated by geminiCliAllowedForUser; never falls back to the paid API.
// SECTIONS (grep "^// §"): §1 Pure parsers and validation · §2 Driver model · §3 Spawn and harvest · §4 Dispatcher
import { spawn } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import { geminiCliAllowedForUser, geminiCliConfigured } from "./gemini-cli-agent";
import { loginKey, runAgyModels } from "./gemini-cli-catalogue";
import { catalogueEntries, catalogueModels } from "./gemini-cli-exact";
import { holdGeminiCliLogin } from "./gemini-cli-load";
import { benchFailedLogin, geminiCliLoginsForCall, type GeminiCliLogin } from "./gemini-cli-logins";
import { recordGeminiCliLoginOutcome } from "./gemini-cli-logins-store";
import type { GeminiCliModelSpec } from "./gemini-cli-models";
import {
  AGY_LINGER_MS,
  EFFORT_UNSUPPORTED,
  GeminiCliPromptRefusedError,
  MODEL_SELECTION_REJECTED,
  agyPromptRefusal,
  firstMeaningfulLine,
  logGeminiCliUsage,
  type AgyModelArgForm,
} from "./gemini-cli-process";
import { FAILOVER_TEXT_MAX } from "./gemini-cli-quota-text";
import {
  GeminiCliGenerationError,
  cliEnv,
  createCliHome,
  withAgySessionGate,
  writeCliGuardrails,
  type CliHome,
} from "./gemini-cli-runtime";

// §1 Pure parsers and validation

export type GeneratedImageMime = "image/jpeg" | "image/png" | "image/webp";

export interface GeminiCliImageResult {
  bytes: Buffer;
  mimeType: GeneratedImageMime;
  servedModel: string;
  login?: string;
  inputTokens: number;
  outputTokens: number;
}

/** Allowed generated image byte bounds: guards against truncated/empty files and runaway blobs. */
export const IMAGE_MIN_BYTES = 1_024;
export const IMAGE_MAX_BYTES = 15 * 1024 * 1024;
/** Default timeout for one image generation (outer driver + Nano Banana subagent with up to 3 attempts). */
export const IMAGE_TIMEOUT_MIN = 5;
const IMAGE_EXT_RE = /\.(jpe?g|png|webp)$/i;
const SAFE_CONV_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

/** Session-only deny list passed via `--settings` so both Linux ephemeral homes and macOS real homes
 *  forbid shell/file-edit/URL tools while permitting the built-in `image-generator` subagent. */
const IMAGE_SETTINGS_JSON = JSON.stringify({
  permissions: { deny: ["run_command", "write_to_file", "replace_file_content", "read_url_content"] },
});

/** Detect JPEG, PNG or WebP by magic bytes (never trusts the filename extension alone). */
export function detectImageMime(buf: Buffer): GeneratedImageMime | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
    && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) return "image/png";
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return null;
}

export function extForImageMime(mime: GeneratedImageMime): ".jpg" | ".png" | ".webp" {
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  return ".jpg";
}

export interface StreamJsonSummary {
  conversationId: string | null;
  status: string | null;
  response: string;
  error: string | null;
  inputTokens: number;
  outputTokens: number;
  hasResult: boolean;
}

/** Parse `agy -p --output-format stream-json` NDJSON output into its conversation id and final result event. */
export function parseStreamJsonEnvelope(stdout: string): StreamJsonSummary {
  let conversationId: string | null = null;
  let status: string | null = null;
  let response = "";
  let error: string | null = null;
  let inputTokens = 0;
  let outputTokens = 0;
  let hasResult = false;
  for (const raw of stdout.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("{")) continue;
    let obj: Record<string, unknown>;
    try {
      const parsed = JSON.parse(line) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) continue;
      obj = parsed as Record<string, unknown>;
    } catch {
      continue;
    }
    if (typeof obj.conversation_id === "string" && obj.conversation_id) conversationId = obj.conversation_id;
    const res = obj.event === "result" && obj.result && typeof obj.result === "object"
      ? (obj.result as Record<string, unknown>)
      : typeof obj.status === "string" && ("response" in obj || "error" in obj)
        ? obj
        : null;
    if (!res) continue;
    hasResult = true;
    if (typeof res.conversation_id === "string" && res.conversation_id) conversationId = res.conversation_id;
    if (typeof res.status === "string") status = res.status;
    if (typeof res.response === "string") response = res.response;
    if (typeof res.error === "string") error = res.error;
    else if (res.error && typeof res.error === "object" && typeof (res.error as { message?: unknown }).message === "string") {
      error = (res.error as { message: string }).message;
    }
    const usage = res.usage && typeof res.usage === "object" ? (res.usage as Record<string, unknown>) : null;
    if (usage) {
      if (typeof usage.input_tokens === "number") inputTokens = usage.input_tokens;
      if (typeof usage.output_tokens === "number") outputTokens = usage.output_tokens;
    }
  }
  return { conversationId, status, response, error, inputTokens, outputTokens, hasResult };
}

/** Extract candidate absolute image paths named in the agent's final response text (last mentioned first,
 *  so if a prompt reply lists v1 then v2, v2 is tried first). */
export function mentionedImagePaths(responseText: string): string[] {
  const matches = responseText.match(/(?:\/[^\s"'`<>|]+)+\.(?:jpe?g|png|webp)/gi) ?? [];
  return [...new Set(matches)].reverse();
}

// §2 Driver model (lightweight outer model that delegates to the built-in `image-generator` subagent)

const DRIVER_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const DRIVER_FAIL_TTL_MS = 10 * 60 * 1000;
const driverCache = new Map<string, { at: number; spec: GeminiCliModelSpec; ok: boolean }>();
const FALLBACK_DRIVER: GeminiCliModelSpec = { base: "gemini-4-hydrogen", effort: "low" };

/** Preferred lightweight non-orchestrator Gemini families for the outer driver call, lightest first. */
const DRIVER_FAMILY_ORDER = ["hydrogen", "carbon", "argon", "flash", "neon"] as const;

/** Pick the lightest non-orchestrator Gemini model listed by `agy models` at its lowest effort. */
export function pickImageDriverModel(modelsStdout: string): GeminiCliModelSpec {
  const models = catalogueModels(catalogueEntries(modelsStdout))
    .filter((m) => m.id.startsWith("gemini-") && !m.id.includes("orchestrator"));
  if (!models.length) return FALLBACK_DRIVER;
  const rankOf = (id: string) => {
    const idx = DRIVER_FAMILY_ORDER.findIndex((fam) => id.includes(`-${fam}`));
    return idx < 0 ? DRIVER_FAMILY_ORDER.length : idx;
  };
  const sorted = [...models].sort((a, b) => rankOf(a.id) - rankOf(b.id) || b.id.localeCompare(a.id));
  const best = sorted[0];
  return { base: best.id, effort: best.efforts[0] ?? "" };
}

async function resolveImageDriver(login?: GeminiCliLogin): Promise<GeminiCliModelSpec> {
  const key = loginKey(login);
  const cached = driverCache.get(key);
  if (cached && Date.now() - cached.at < (cached.ok ? DRIVER_CACHE_TTL_MS : DRIVER_FAIL_TTL_MS)) {
    return cached.spec;
  }
  let home: CliHome | null = null;
  try {
    home = await createCliHome(login);
    const cliHome = home;
    const { code, stdout } = await withAgySessionGate(key, () => runAgyModels(cliHome.path));
    if (code === 0 && stdout.trim()) {
      const spec = pickImageDriverModel(stdout);
      driverCache.set(key, { at: Date.now(), spec, ok: true });
      return spec;
    }
  } catch {
    /* fall back below */
  } finally {
    if (home?.ephemeral) fs.rm(home.path, { recursive: true, force: true }).catch(() => {});
  }
  driverCache.set(key, { at: Date.now(), spec: FALLBACK_DRIVER, ok: false });
  return FALLBACK_DRIVER;
}

// §3 Spawn and harvest

function isInsideDir(target: string, root: string): boolean {
  return target === root || target.startsWith(root + path.sep);
}

async function readValidImage(candidatePath: string, allowedRoots: readonly string[]): Promise<{ bytes: Buffer; mimeType: GeneratedImageMime } | null> {
  try {
    const real = await fs.realpath(candidatePath);
    if (!allowedRoots.some((root) => isInsideDir(real, root))) return null;
    const stat = await fs.stat(real);
    if (!stat.isFile() || stat.size < IMAGE_MIN_BYTES || stat.size > IMAGE_MAX_BYTES) return null;
    const bytes = await fs.readFile(real);
    const mimeType = detectImageMime(bytes);
    return mimeType ? { bytes, mimeType } : null;
  } catch {
    return null;
  }
}

/** Harvest the generated image strictly inside this run's conversation brain directory (or workDir).
 *  Prefers the path named by the agent's final reply; falls back to the newest valid image file
 *  directly inside `brain/<conversationId>/` (so `v2` wins over `v1`). */
export async function findGeneratedImage(
  home: string,
  workDir: string,
  conversationId: string | null,
  responseText: string,
): Promise<{ bytes: Buffer; mimeType: GeneratedImageMime } | null> {
  const roots: string[] = [];
  const realWork = await fs.realpath(workDir).catch(() => null);
  if (realWork) roots.push(realWork);
  let brainDir: string | null = null;
  if (conversationId && SAFE_CONV_ID_RE.test(conversationId)) {
    const rawBrain = path.join(home, ".gemini", "antigravity-cli", "brain", conversationId);
    brainDir = await fs.realpath(rawBrain).catch(() => null);
    if (brainDir) roots.push(brainDir);
  }
  if (!roots.length) return null;

  for (const mentioned of mentionedImagePaths(responseText)) {
    const found = await readValidImage(mentioned, roots);
    if (found) return found;
  }

  for (const dir of [brainDir, realWork]) {
    if (!dir) continue;
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => []);
    const candidates: { full: string; mtimeMs: number }[] = [];
    for (const ent of entries) {
      if (!ent.isFile() || ent.name.startsWith(".") || !IMAGE_EXT_RE.test(ent.name)) continue;
      const full = path.join(dir, ent.name);
      const st = await fs.stat(full).catch(() => null);
      if (st && st.size >= IMAGE_MIN_BYTES && st.size <= IMAGE_MAX_BYTES) {
        candidates.push({ full, mtimeMs: st.mtimeMs });
      }
    }
    candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
    for (const c of candidates) {
      const found = await readValidImage(c.full, roots);
      if (found) return found;
    }
  }
  return null;
}

function modelArgs(form: AgyModelArgForm, spec: GeminiCliModelSpec): string[] {
  if (form === "bare" || !spec.effort) return ["--model", spec.base];
  return form === "split"
    ? ["--model", spec.base, "--effort", spec.effort]
    : ["--model", `${spec.base}-${spec.effort}`];
}

function runAgyImage(
  form: AgyModelArgForm,
  spec: GeminiCliModelSpec,
  prompt: string,
  home: string,
  workDir: string,
  timeoutMin = IMAGE_TIMEOUT_MIN,
  lingerMs = AGY_LINGER_MS,
): Promise<{ summary: StreamJsonSummary; servedModel: string }> {
  const minutes = Number.isFinite(timeoutMin) && timeoutMin > 0 ? Math.ceil(timeoutMin) : IMAGE_TIMEOUT_MIN;
  const backstopMs = minutes * 60_000 + 30_000;
  const servedModel = form === "bare" || !spec.effort ? spec.base : `${spec.base}-${spec.effort}`;
  return new Promise<{ summary: StreamJsonSummary; servedModel: string }>((resolve, reject) => {
    const child = spawn(
      "agy",
      [
        "-p", prompt.replace(/\0/g, ""),
        ...modelArgs(form, spec),
        "--output-format", "stream-json",
        "--print-timeout", `${minutes}m`,
        "--log-file", os.devNull,
        "--settings", IMAGE_SETTINGS_JSON,
      ],
      {
        env: cliEnv(home),
        cwd: workDir,
        // Pipe (never "ignore" / /dev/null) so broken auth fails in ~1s instead of blocking 60s.
        stdio: ["pipe", "pipe", "pipe"] as const,
      },
    );
    child.stdin?.end();

    let stdout = "";
    let stderr = "";
    let settled = false;
    let genTimer: NodeJS.Timeout | null = null;
    let lingerTimer: NodeJS.Timeout | null = null;

    const done = () => {
      settled = true;
      if (genTimer) clearTimeout(genTimer);
      if (lingerTimer) clearTimeout(lingerTimer);
    };
    const hardKill = () => {
      child.kill("SIGKILL");
      child.stdin?.destroy();
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.unref();
    };

    genTimer = setTimeout(() => {
      if (settled) return;
      done();
      hardKill();
      reject(new GeminiCliGenerationError(`Antigravity CLI image generation timed out after ${minutes} min`));
    }, backstopMs);

    const settle = (code: number | null) => {
      const summary = parseStreamJsonEnvelope(stdout);
      if (summary.hasResult) {
        if (summary.error) {
          const hint = firstMeaningfulLine(stderr);
          reject(new GeminiCliGenerationError(
            `Antigravity CLI error: ${summary.error.slice(0, 300)}${hint && !summary.error.includes(hint) ? ` — stderr: ${hint.slice(0, 200)}` : ""}`,
          ));
          return;
        }
        if (summary.status && !/^(success|completed|ok)$/i.test(summary.status)) {
          reject(new GeminiCliGenerationError(`Antigravity CLI image run ended with status "${summary.status}"`));
          return;
        }
        resolve({ summary, servedModel });
        return;
      }
      const hint = firstMeaningfulLine(stderr) || stdout.slice(0, 200) || "no output";
      reject(new GeminiCliGenerationError(
        code === 0
          ? `Antigravity CLI produced no result event: ${hint.slice(0, 300)}`
          : `Antigravity CLI exited ${code}: ${hint.slice(0, 300)}`,
      ));
    };

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (d: string) => {
      stdout += d;
      if (settled || lingerTimer || !stdout.includes('"event":"result"')) return;
      if (!parseStreamJsonEnvelope(stdout).hasResult) return;
      lingerTimer = setTimeout(() => {
        lingerTimer = null;
        if (settled) return;
        done();
        hardKill();
        settle(null);
      }, lingerMs);
    });
    child.stderr.on("data", (d: string) => { stderr += d; });
    child.on("error", (err) => {
      if (settled) return;
      done();
      reject(new GeminiCliGenerationError(`Antigravity CLI could not be started: ${err.message}`));
    });
    child.on("close", (code) => {
      if (settled) return;
      done();
      settle(code);
    });
  }).catch((err: unknown) => {
    if (err instanceof GeminiCliGenerationError) throw err;
    const code = (err as NodeJS.ErrnoException | null)?.code ?? "";
    const msg = `Antigravity CLI could not be started: ${(err instanceof Error ? err.message : String(err)).slice(0, 200)}`;
    throw code === "E2BIG" || code.startsWith("ERR_INVALID_ARG") ? new GeminiCliPromptRefusedError(`prompt not CLI-servable — ${msg}`) : new GeminiCliGenerationError(msg);
  });
}

async function spawnImageOnLogin(
  prompt: string,
  login: GeminiCliLogin | undefined,
  throwIfCancelled?: () => Promise<void>,
  timeoutMin = IMAGE_TIMEOUT_MIN,
): Promise<GeminiCliImageResult> {
  const refusal = agyPromptRefusal(prompt);
  if (refusal) throw refusal;

  const spec = await resolveImageDriver(login);
  const workDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "gemini-cli-img-")));
  let created: CliHome | null = null;
  let ranMs = 0;

  try {
    created = await createCliHome(login);
    const home = created.path;
    const gateKey = loginKey(login);
    const forms: AgyModelArgForm[] = ["split", "fused"];
    let lastErr: unknown;

    for (let i = 0; i < forms.length; i++) {
      const form = forms[i];
      try {
        const result = await withAgySessionGate(gateKey, async () => {
          await throwIfCancelled?.();
          if (created?.ephemeral) {
            await writeCliGuardrails(home).catch((err) =>
              console.warn("[GeminiCLI] could not refresh CLI guardrails:", err instanceof Error ? err.message : err));
          }
          const started = Date.now();
          try {
            const { summary, servedModel } = await runAgyImage(form, spec, prompt, home, workDir, timeoutMin);
            const img = await findGeneratedImage(home, workDir, summary.conversationId, summary.response);
            if (!img) {
              throw new GeminiCliGenerationError("Antigravity CLI finished without a generated image file");
            }
            return {
              bytes: img.bytes,
              mimeType: img.mimeType,
              servedModel,
              inputTokens: summary.inputTokens,
              outputTokens: summary.outputTokens,
            };
          } finally {
            ranMs += Date.now() - started;
          }
        });
        return result;
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (!MODEL_SELECTION_REJECTED.test(msg)) throw err;
        if (EFFORT_UNSUPPORTED.test(msg) && !forms.includes("bare")) {
          forms.splice(i + 1, forms.length, "bare");
        }
        if (i === forms.length - 1) throw err;
      }
    }
    throw lastErr;
  } catch (err) {
    if (err instanceof GeminiCliGenerationError) err.ranMs = ranMs;
    throw err;
  } finally {
    fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    if (created?.ephemeral) fs.rm(created.path, { recursive: true, force: true }).catch(() => {});
  }
}

// §4 Dispatcher

const IMAGE_FAILOVER_MAX_RUN_MS = 4 * 60_000;

function imageFailoverWorthy(err: unknown): boolean {
  if (err instanceof PipelineCancelledError) return false;
  const msg = err instanceof Error ? err.message : String(err);
  if (/timed out after \d+ min/i.test(msg)) return false;
  return !(err instanceof GeminiCliGenerationError && (err.ranMs ?? 0) >= IMAGE_FAILOVER_MAX_RUN_MS);
}

/**
 * Generate ONE Merkbild via headless `agy` (`image-generator` subagent / Nano Banana) on the owner's
 * personal Gemini-Abo pool. Strictly gated by `geminiCliAllowedForUser` (root rule 2); never falls back
 * to the paid Gemini API.
 */
export async function geminiCliGenerateImage(
  prompt: string,
  opts: { userId: string; throwIfCancelled?: () => Promise<void>; timeoutMin?: number },
): Promise<GeminiCliImageResult> {
  if (!(await geminiCliAllowedForUser(opts.userId))) {
    throw new GeminiCliGenerationError("Gemini-Abo image generation is not enabled for this account");
  }
  const { order, labelled, release } = await geminiCliLoginsForCall(geminiCliConfigured(), { userId: opts.userId });
  if (order.length === 0) {
    release();
    throw new GeminiCliGenerationError("no Gemini-Abo login is available to this account — every login is reserved for another account, paused, or removed in Settings");
  }
  if (!labelled) {
    try {
      const res = await spawnImageOnLogin(prompt, undefined, opts.throwIfCancelled, opts.timeoutMin);
      logGeminiCliUsage(opts.userId, "concept_image", res.servedModel, res.inputTokens, res.outputTokens);
      return res;
    } finally {
      release();
    }
  }

  const failures: string[] = [];
  for (let i = 0; i < order.length; i++) {
    const login = order[i];
    const hold = i ? holdGeminiCliLogin(login.id) : release;
    try {
      const res = await spawnImageOnLogin(prompt, login.token === null ? undefined : login, opts.throwIfCancelled, opts.timeoutMin);
      void recordGeminiCliLoginOutcome(login, null);
      logGeminiCliUsage(opts.userId, "concept_image", res.servedModel, res.inputTokens, res.outputTokens);
      return { ...res, login: login.email };
    } catch (err) {
      if (err instanceof PipelineCancelledError || err instanceof GeminiCliPromptRefusedError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      void recordGeminiCliLoginOutcome(login, msg);
      if (err instanceof GeminiCliGenerationError) err.loginId = login.id;
      if (!imageFailoverWorthy(err)) throw err;
      benchFailedLogin(login.id, msg, order.length);
      failures.push(`${login.email}: ${msg.slice(0, 160)}`);
      const next = order[i + 1];
      if (!next) {
        const all = new GeminiCliGenerationError(`every Gemini-Abo login failed — ${failures.join(" | ")}`.slice(0, FAILOVER_TEXT_MAX));
        all.loginId = login.id;
        throw all;
      }
      console.warn(`[GeminiCLI] image login ${login.email} failed (${msg.slice(0, 200)}) — handing the call to ${next.email}`);
    } finally {
      hold();
    }
  }
  throw new GeminiCliGenerationError("no Gemini-Abo login to dispatch on");
}
