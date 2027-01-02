// One call of OpenAI's Codex CLI on the ChatGPT subscription: the command line, the spawn, its JSONL answer, and the
// model list. Caller: codex-dispatch.ts. Server only. Suite: codex.
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { codexEnv } from "./codex-config";
import { CODEX_EFFORT, codexModelName, type CodexListedModel } from "./codex-models";
import { CodexGenerationError, codexFailure } from "./codex-errors";
import type { CodexHome } from "./codex-login";

/**
 * WHAT `codex exec` DOES, measured against codex-cli 0.180.0 on 2027-01-02 (re-measure before tidying any of it):
 *
 *   • The prompt comes on stdin with a trailing `-`. `-i <file>…` takes every word after it, so it must never stand
 *     right before that `-`.
 *   • `model_instructions_file` replaces Codex's own 50 KB coding prompt with the step's. It differs per run, so it is the
 *     one setting on the command line; all others stand in the CODEX_HOME's config.toml (codex-config.ts).
 *   • stdout is one JSON object per line. `item.completed` with an `agent_message` is the answer (the last one counts),
 *     `turn.completed` the tokens, `turn.failed` the reason. An `error` line, or an item of type `error`, is a notice
 *     („Reconnecting… 2/5“, a deprecated switch), never the end of the run.
 */

/** Without a time of the caller's own: as long as the Google subscription gets. */
const DEFAULT_TIMEOUT_MIN = 30;
/** What the CLI may take to end by itself once it was told to. */
const KILL_GRACE_MS = 5_000;
/** The model list, and how long one is believed. */
const MODELS_TIMEOUT_MS = 30_000;
const MODELS_TTL_MS = 6 * 60 * 60_000;

export interface CodexRequest {
  /** The step's system instruction. */
  instructions: string;
  prompt: string;
  /** Image files, in the order the prompt numbers them. */
  images: string[];
}

export interface CodexResult {
  text: string;
  /** What served: the model name and its level. */
  served: string;
  inputTokens: number;
  outputTokens: number;
}

/** Said to a coding agent that is asked to be a plain model. */
const NO_TOOLS_NOTE = "You have no tools, no files and no internet here. Everything you need is in the message and its pictures. Reply once, with the final answer only, in exactly the format that is asked for.";

/** The command line of one run (the prompt goes to stdin). `switches` = settings of this run alone (codex-image.ts). */
export function codexExecArgs(o: { dir: string; instructionsFile: string; images: string[]; model: string | null; switches?: string[] }): string[] {
  return [
    "exec", "--json", "--ephemeral", "--skip-git-repo-check", "--ignore-rules",
    ...o.images.flatMap((file) => ["-i", file]),
    "-s", "read-only", "-C", o.dir, "-c", `model_instructions_file=${JSON.stringify(o.instructionsFile)}`,
    ...(o.switches ?? []).flatMap((s) => ["-c", s]),
    ...(o.model ? ["-m", o.model] : []), "-",
  ];
}

interface Finished { code: number | null; stdout: string; stderr: string; timedOut: boolean }

/** Spawns the CLI as a group of its own and ends the whole group at the time limit. */
export function spawnCodex(home: string, args: string[], stdin: string, timeoutMs: number): Promise<Finished> {
  return new Promise((resolve, reject) => {
    const child = spawn("codex", args, { env: codexEnv(home), cwd: home, detached: true, stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [], err: Buffer[] = [];
    let timedOut = false;
    const end = (signal: NodeJS.Signals) => { try { process.kill(-child.pid!, signal); } catch { /* already gone */ } };
    const timer = setTimeout(() => {
      timedOut = true;
      end("SIGTERM");
      hard = setTimeout(() => end("SIGKILL"), KILL_GRACE_MS);
    }, timeoutMs);
    let hard: NodeJS.Timeout | undefined;
    const settle = () => { clearTimeout(timer); clearTimeout(hard); };
    child.stdout.on("data", (b: Buffer) => out.push(b));
    child.stderr.on("data", (b: Buffer) => err.push(b));
    child.on("error", (e: NodeJS.ErrnoException) => {
      settle();
      reject(e.code === "ENOENT" ? new CodexGenerationError("plan", "subscription provider not available: the Codex CLI is not installed on this server") : e);
    });
    child.on("close", (code) => { settle(); resolve({ code, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8"), timedOut }); });
    // A CLI that ends before it read everything closes the pipe: its own answer says why.
    child.stdin.on("error", () => {});
    child.stdin.end(stdin);
  });
}

interface CodexEvent {
  type?: string;
  message?: string;
  item?: { type?: string; text?: string };
  usage?: { input_tokens?: number; output_tokens?: number };
  error?: { message?: string };
}

/** The answer in a run's JSONL, or why there is none. */
export function readCodexEvents(stdout: string): { text: string; inputTokens: number; outputTokens: number; completed: boolean; failed: string | null } {
  let text = "", failed: string | null = null, notice: string | null = null, completed = false, inputTokens = 0, outputTokens = 0;
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    let ev: CodexEvent;
    try { ev = JSON.parse(line) as CodexEvent; } catch { continue; }
    if (ev.type === "item.completed" && ev.item?.type === "agent_message") text = ev.item.text ?? "";
    else if (ev.type === "error") notice = ev.message ?? notice;
    else if (ev.type === "turn.failed") failed = ev.error?.message ?? notice ?? "the run failed";
    else if (ev.type === "turn.completed") {
      completed = true;
      inputTokens += ev.usage?.input_tokens ?? 0;
      outputTokens += ev.usage?.output_tokens ?? 0;
    }
  }
  return { text, inputTokens, outputTokens, completed, failed: failed ?? (completed ? null : notice) };
}

const lastLine = (text: string): string => text.trim().split("\n").pop()?.trim() ?? "";

const modelLists = new Map<string, { at: number; models: CodexListedModel[] }>();

/** The models this sign-in may use. The CLI answers with the list it was built with when OpenAI does not, and an
 *  unreadable one is no reason to stop: the run then goes to Codex's own default. */
async function listedModels(home: CodexHome): Promise<CodexListedModel[]> {
  const known = modelLists.get(home.loginId);
  if (known && Date.now() - known.at < MODELS_TTL_MS) return known.models;
  const run = await spawnCodex(home.dir, ["debug", "models"], "", MODELS_TIMEOUT_MS);
  try {
    const models = (JSON.parse(run.stdout.slice(run.stdout.indexOf("{"))) as { models?: CodexListedModel[] }).models;
    if (!Array.isArray(models) || !models.length) throw new Error("no models");
    modelLists.set(home.loginId, { at: Date.now(), models });
    return models;
  } catch {
    console.warn(`[Codex] the model list could not be read (exit ${run.code}): ${lastLine(run.stderr).slice(0, 200)}`);
    return known?.models ?? [];
  }
}

/** The OpenAI model `modelId` runs on today. */
export async function resolveCodexModel(home: CodexHome, modelId: string): Promise<string | null> {
  return codexModelName(modelId, await listedModels(home));
}

/** One run on `model` (null = Codex's default). Throws CodexGenerationError. */
export async function runCodex(home: CodexHome, model: string | null, request: CodexRequest, timeoutMin: number = DEFAULT_TIMEOUT_MIN): Promise<CodexResult> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-run-"));
  try {
    const instructionsFile = path.join(dir, "instructions.md"), empty = path.join(dir, "work");
    await fs.mkdir(empty);
    await fs.writeFile(instructionsFile, [request.instructions.trim(), NO_TOOLS_NOTE].filter(Boolean).join("\n\n"));
    const run = await spawnCodex(home.dir, codexExecArgs({ dir: empty, instructionsFile, images: request.images, model }), request.prompt, timeoutMin * 60_000);
    if (run.timedOut) throw new CodexGenerationError("timeout", `Codex CLI timed out after ${timeoutMin} min`);
    const answer = readCodexEvents(run.stdout);
    if (answer.failed !== null || !answer.completed) throw codexFailure(answer.failed ?? (lastLine(run.stderr) || `the CLI ended with exit code ${run.code}`));
    if (!answer.text.trim()) throw new CodexGenerationError("other", "Codex: empty reply");
    return { text: answer.text, served: `${model ?? "default"}-${CODEX_EFFORT}`, inputTokens: answer.inputTokens, outputTokens: answer.outputTokens };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
