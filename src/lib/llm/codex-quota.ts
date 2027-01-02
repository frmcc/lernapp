// What is left of the ChatGPT subscription: its 5-hour and weekly window as Codex's own app server reports them, for the
// sidebar meter and for sharing work between two subscriptions. Server only. Suite: codex.
import { spawn } from "node:child_process";
import { codexEnv } from "./codex-config";
import { codexAllowedForUser, codexLoginView, withCodexSlot } from "./codex-login";
import type { AboQuotaLoginView, AboQuotaModel, AboQuotaRead } from "./gemini-cli-quota";

/**
 * Measured against codex-cli 0.180.0 on 2027-01-02: `codex app-server` speaks JSON lines on stdin and stdout. After
 * `initialize` / `initialized`, `account/rateLimits/read` answers within a second with `rateLimits.primary` and
 * `.secondary`, each `{ usedPercent, windowDurationMins, resetsAt (epoch s) }`. It asks OpenAI's usage page, runs no model
 * and spends nothing. The server ends when its stdin does, so stdin stays open until the answer is there.
 */

export const CODEX_QUOTA_ID = "chatgpt";
/** How long a read is believed; a failed one is repeated sooner. */
const TTL_MS = 5 * 60_000;
const ERROR_TTL_MS = 60_000;
const READ_TIMEOUT_MS = 20_000;
const HOUR_MIN = 60, WEEK_MIN = 7 * 24 * HOUR_MIN;

interface Window { usedPercent?: unknown; windowDurationMins?: unknown; resetsAt?: unknown }

/** „5h“ and „weekly“ are the names the meter knows (gemini-cli-quota-total.ts › quotaWindowKind). */
function windowName(minutes: unknown): string | null {
  if (typeof minutes !== "number" || !(minutes > 0)) return null;
  if (minutes === WEEK_MIN) return "weekly";
  if (minutes < 24 * HOUR_MIN) return `${Math.max(1, Math.round(minutes / HOUR_MIN))}h`;
  return `${Math.round(minutes / (24 * HOUR_MIN))} days`;
}

/** The windows in an answer of `account/rateLimits/read`, as lines of the quota view. */
export function codexQuotaLines(result: unknown): AboQuotaModel[] {
  const limits = (result as { rateLimits?: { primary?: Window | null; secondary?: Window | null } } | null)?.rateLimits;
  return [limits?.primary, limits?.secondary].flatMap((w): AboQuotaModel[] => {
    if (!w || typeof w.usedPercent !== "number") return [];
    return [{
      label: "ChatGPT", id: null, window: windowName(w.windowDurationMins),
      remaining: Math.min(1, Math.max(0, 1 - w.usedPercent / 100)),
      resetAt: typeof w.resetsAt === "number" && w.resetsAt > 0 ? new Date(w.resetsAt * 1000).toISOString() : null,
    }];
  });
}

/** One question to the app server; its `result`, or an error saying why there is none. */
function askAppServer(home: string, method: string, params: object): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn("codex", ["app-server"], { env: codexEnv(home), cwd: home, detached: true, stdio: ["pipe", "pipe", "ignore"] });
    let open = "", done = false;
    const finish = (settle: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { process.kill(-child.pid!, "SIGTERM"); } catch { /* already gone */ }
      settle();
    };
    const timer = setTimeout(() => finish(() => reject(new Error("Codex did not answer in time"))), READ_TIMEOUT_MS);
    child.on("error", (err) => finish(() => reject(err)));
    child.on("close", () => finish(() => reject(new Error("Codex ended without an answer"))));
    child.stdin.on("error", () => {});
    child.stdout.on("data", (chunk: Buffer) => {
      open += chunk.toString("utf8");
      const lines = open.split("\n");
      open = lines.pop() ?? "";
      for (const line of lines) {
        let msg: { id?: unknown; result?: unknown; error?: { message?: unknown } };
        try { msg = JSON.parse(line); } catch { continue; }
        if (msg.id !== 2) continue;
        finish(() => (msg.error ? reject(new Error(String(msg.error.message ?? "no reason given").slice(0, 240))) : resolve(msg.result)));
      }
    });
    for (const m of [{ id: 1, method: "initialize", params: { clientInfo: { name: "app", version: "1" } } }, { method: "initialized" }, { id: 2, method, params }]) {
      child.stdin.write(`${JSON.stringify(m)}\n`);
    }
  });
}

/** On globalThis like the sign-in's state (codex-login.ts): the meter's route and the drainer share one read. */
const state = ((globalThis as { __codexQuota?: { email: string | null; read: AboQuotaRead | null; running: Promise<AboQuotaRead | "busy"> | null } }).__codexQuota
  ??= { email: null, read: null, running: null });

async function readNow(): Promise<AboQuotaRead | "busy"> {
  const at = () => new Date().toISOString();
  try {
    // Beside the runs, not in one of their places; "busy" only while one of them may be renewing the sign-in.
    const result = await withCodexSlot({ noWait: true, beside: true }, (home) => askAppServer(home.dir, "account/rateLimits/read", { excludeResetCreditDetails: true }));
    if (result === null) return "busy";
    const models = codexQuotaLines(result);
    return { at: at(), models, raw: null, error: models.length ? null : "ChatGPT nannte kein Kontingent." };
  } catch (err) {
    return { at: at(), models: [], raw: null, error: (err instanceof Error ? err.message : String(err)).slice(0, 240) };
  }
}

/** The ChatGPT account as one login of the quota view; null while none is signed in, or the account may not use it. */
export async function codexQuotaLogin(userId: string | null | undefined, mine: boolean, calls: { day: number; week: number }, refresh = false): Promise<AboQuotaLoginView | null> {
  if (!(await codexAllowedForUser(userId))) return null;
  const login = await codexLoginView();
  if (!login.supported || !login.signedIn) return null;
  if (state.email !== login.email) Object.assign(state, { email: login.email, read: null });
  const age = state.read ? Date.now() - Date.parse(state.read.at) : Infinity;
  let busy = false;
  if (refresh || age > (state.read?.error ? ERROR_TTL_MS : TTL_MS)) {
    state.running ??= readNow().finally(() => { state.running = null; });
    const read = await state.running;
    busy = read === "busy";
    // A failed read keeps the last good one while that is still worth something.
    if (read !== "busy" && (!read.error || !state.read || state.read.error || age > 4 * TTL_MS)) state.read = read;
  }
  return {
    id: CODEX_QUOTA_ID, provider: "chatgpt", email: login.email ?? "ChatGPT", builtin: false, active: true, mine, ownerEmail: null, quota: state.read, busy,
    untestable: null, benchedUntil: null, lastError: null, lastErrorAt: null, calls,
  };
}
