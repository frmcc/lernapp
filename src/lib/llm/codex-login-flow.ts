// „Mit ChatGPT anmelden“: runs Codex's device sign-in on the server and stores what it writes. Route:
// api/admin/codex-login. The stored sign-in: codex-login.ts. Server only. Suite: codex.
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { codexEnv, makeCodexHome } from "./codex-config";
import { codexFailure } from "./codex-errors";
import { readCodexAuth, saveCodexLogin } from "./codex-login";
import { tokenLoginsEnabled } from "./gemini-cli-logins";

/**
 * WHAT `codex login --device-auth` DOES, measured against codex-cli 0.180.0 on 2027-01-02: it prints, with colour codes,
 *
 *   1. Open this link in your browser and sign in to your account
 *      https://auth.openai.com/codex/device
 *   2. Enter this one-time code (expires in 15 minutes)
 *      ABCD-12345
 *
 * then asks OpenAI by itself until the code was entered there, writes $CODEX_HOME/auth.json, says „Successfully logged
 * in“ and ends with 0. Nothing comes back through the browser, so the sign-in goes on when Settings is closed or the
 * phone is put away: it lives in this process, not in a request, and Settings asks how it stands.
 *
 * ChatGPT lets an account use device codes only once that is switched on in its security settings; Settings says so.
 */

/** Why a sign-in ended without an account; Settings words each in his language. */
export type CodexLoginFailure = "unsupported" | "no_cli" | "device_off" | "expired" | "no_subscription" | "failed";

export interface CodexLoginFlow {
  id: string;
  phase: "starting" | "waiting" | "done" | "failed";
  url: string | null;
  code: string | null;
  /** When the code runs out (ms). */
  expiresAt: number | null;
  error: CodexLoginFailure | null;
  /** The CLI's own last line, for a failure nobody foresaw. */
  detail: string | null;
}

interface Running { flow: CodexLoginFlow; child: ChildProcess | null; cancelled: boolean }

/** On globalThis, like codex-login.ts's: the request that asks may be served by another copy of this module. */
const state = ((globalThis as { __codexLoginFlow?: { running: Running | null } }).__codexLoginFlow ??= { running: null });

/** How long the start request waits for the code to show. */
const CODE_WAIT_MS = 25_000;
/** The CLI's own limit for the code, when its line does not say. */
const CODE_MINUTES = 15;
/** It ends by itself when the code runs out; this much later it is ended. */
const OVERTIME_MS = 60_000;

const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;

/** The address and the code out of what the CLI has printed so far; null until both are there. */
export function readDevicePrompt(printed: string): { url: string; code: string; minutes: number } | null {
  const text = printed.replace(ANSI, "");
  const url = /https?:\/\/\S+/.exec(text)?.[0];
  const code = /^\s*([A-Z0-9]{4,5}-[A-Z0-9]{4,6})\s*$/m.exec(text)?.[1];
  return url && code ? { url, code, minutes: Number(/expires in (\d+) minutes/i.exec(text)?.[1] ?? CODE_MINUTES) } : null;
}

const failureOf = (printed: string): CodexLoginFailure =>
  /not enabled|disabled|device code login is not/i.test(printed) ? "device_off" : /expired|timed out/i.test(printed) ? "expired" : "failed";

/** The sign-in under way or the last one of this process; null = none yet, or cancelled. */
export function codexLoginFlow(): CodexLoginFlow | null {
  return state.running?.flow ?? null;
}

const active = (flow: CodexLoginFlow | undefined): boolean => flow?.phase === "starting" || flow?.phase === "waiting";

function stop(run: Running): void {
  run.cancelled = true;
  try { if (run.child?.pid) process.kill(-run.child.pid, "SIGKILL"); } catch { /* already gone */ }
}

export function cancelCodexLogin(): void {
  if (state.running) stop(state.running);
  state.running = null;
}

/** Starts a sign-in (or joins the one under way) and answers as soon as its code is there. `onSignedIn` runs once the
 *  account is stored, whether or not anyone still looks. */
export async function startCodexLogin(onSignedIn: () => Promise<void>): Promise<CodexLoginFlow> {
  if (state.running && active(state.running.flow)) return state.running.flow;
  const flow: CodexLoginFlow = { id: randomUUID(), phase: "starting", url: null, code: null, expiresAt: null, error: null, detail: null };
  const run: Running = { flow, child: null, cancelled: false };
  state.running = run;
  if (!tokenLoginsEnabled()) return Object.assign(flow, { phase: "failed", error: "unsupported" } as const);
  let shown = () => {};
  const code = new Promise<void>((resolve) => { shown = resolve; });
  void drive(run, shown, onSignedIn).catch((err: unknown) => {
    Object.assign(flow, { phase: "failed", error: "failed", detail: err instanceof Error ? err.message.slice(0, 200) : null });
  }).finally(shown);
  await Promise.race([code, new Promise((resolve) => setTimeout(resolve, CODE_WAIT_MS).unref())]);
  return flow;
}

async function drive(run: Running, shown: () => void, onSignedIn: () => Promise<void>): Promise<void> {
  const { flow } = run;
  const fail = (error: CodexLoginFailure, detail: string | null = null) => { Object.assign(flow, { phase: "failed", error, detail }); };
  const home = await makeCodexHome();
  try {
    let printed = "";
    const code = await new Promise<number | null | "missing">((resolve) => {
      if (run.cancelled) { resolve(null); return; }
      const child = spawn("codex", ["login", "--device-auth"], { env: codexEnv(home), cwd: home, detached: true, stdio: ["ignore", "pipe", "pipe"] });
      run.child = child;
      let timer = setTimeout(() => stop(run), CODE_MINUTES * 60_000 + OVERTIME_MS);
      const read = (chunk: Buffer) => {
        printed = (printed + chunk.toString("utf8")).slice(-20_000);
        const prompt = flow.phase === "starting" ? readDevicePrompt(printed) : null;
        if (!prompt) return;
        Object.assign(flow, { phase: "waiting", url: prompt.url, code: prompt.code, expiresAt: Date.now() + prompt.minutes * 60_000 });
        clearTimeout(timer);
        timer = setTimeout(() => stop(run), prompt.minutes * 60_000 + OVERTIME_MS);
        shown();
      };
      child.stdout.on("data", read);
      child.stderr.on("data", read);
      child.on("error", (e: NodeJS.ErrnoException) => { clearTimeout(timer); resolve(e.code === "ENOENT" ? "missing" : null); });
      child.on("close", (c) => { clearTimeout(timer); resolve(c); });
    });
    if (code === "missing") return fail("no_cli");
    // Cancelled by him (nobody sees this flow any more), or its time was up.
    if (run.cancelled) return fail("expired");
    const text = printed.replace(ANSI, "").trim();
    if (code !== 0) return fail(failureOf(text), codexFailure(text.split("\n").pop() ?? "").message.slice(0, 200));
    const auth = await fs.readFile(path.join(home, "auth.json"), "utf8").catch(() => "");
    // An API key's sign-in, or none that can be renewed.
    if (!readCodexAuth(auth)) return fail("no_subscription");
    await saveCodexLogin(auth);
    Object.assign(flow, { phase: "done", code: null });
    await onSignedIn().catch((err: unknown) => console.warn("[Codex] waiting work could not be started:", err instanceof Error ? err.message : err));
  } finally {
    await fs.rm(home, { recursive: true, force: true }).catch(() => {});
  }
}
