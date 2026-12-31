// "Konto hinzufügen": mints a Gemini-Abo login inside the container (runGeminiCliLoginFlow,
// deliverGeminiCliLoginCode). Caller: api/admin/cli-logins. Suite: test:cliflow.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { prisma } from "@/lib/db";
import { cliEnv, createBlankCliHome } from "./gemini-cli-runtime";
import {
  invalidateGeminiCliLoginCache,
  normalizeCliToken,
  normalizeLoginEmail,
  sealCliToken,
  tokenLoginsEnabled,
} from "./gemini-cli-logins";

/**
 * "Konto hinzufügen" — a Gemini-Abo login minted INSIDE the container, so the
 * owner never handles a token file: click, sign in with Google, paste one
 * code, done. The result is a GeminiCliLogin row (gemini-cli-logins.ts) — for
 * the server login's own account too: that row then SUPERSEDES the env token
 * (gemini-cli-logins.ts › supersedesBuiltin), which is how a dead
 * GEMINI_CLI_OAUTH_CREDS is renewed without a redeploy — and how a server
 * login removed in Settings comes back (the row stands in, removed or not).
 *
 * WHAT agy ACTUALLY DOES, measured against 1.6.6 on 2026-12-31 (the shape
 * everything below is built on — re-measure before "tidying" any of it):
 *
 *   • `agy login --no-browser` (since 1.5.28) prints
 *       Open this URL in a browser to sign in with Google:
 *         https://accounts.google.com/o/oauth2/auth?…&redirect_uri=https://antigravity.google/oauth-callback&…
 *       Paste the authorization code (or full callback URL) and press Enter:
 *     Until 1.6.5 print mode (`-p`) asked the same way, and this flow used it;
 *     1.6.6 ended that: `-p` without a login fails at once ("Run 'agy login'").
 *     The redirect is NOT a loopback: Google sends the browser to a hosted
 *     page on antigravity.google, which displays the code with a "Copy to
 *     Clipboard" button and hands it to nobody — no relay to localhost, no
 *     postMessage to the opener (its source was read, 2026-09-15). So the code
 *     cannot reach this server on its own: ONE paste by the owner is inherent,
 *     and everything else is automated around it.
 *   • It runs under `script`, a pseudo-terminal: the print-mode prompt read
 *     stdin only from a terminal, and nothing says `login` never will. A fake
 *     code typed this way produced `oauth2: "invalid_grant" "Bad Request"` —
 *     the input path is real; only Google's verdict differs for a real code.
 *   • It waits five minutes for the code ("login timed out after 5m0s"; print
 *     mode gave up after one). LOGIN_WINDOW_MS stays below that.
 *   • util-linux `script` (2.38, 2.39) does NOT end when agy does while its
 *     stdin is still open: a refused code used to look like silence until the
 *     flow's ceiling. So the command itself leaves agy's exit code in a file.
 *   • On Linux without a keyring the credential lands as a FILE in $HOME
 *     (docs/llm-providers.md §2) — the very artifact the dispatcher needs. On
 *     macOS it goes to the Keychain, so this flow is gated to where token
 *     logins run (tokenLoginsEnabled): the Mac would mint something unusable.
 *   • The account's address is looked up by agy AFTER the token is there (its
 *     changelog, 1.6.5), so the flow gives agy AGY_SETTLE_MS to end by itself
 *     before it takes the file. The address then comes out of the file
 *     (`id_token_email` since agy 1.1.28, before that the id_token's email
 *     claim), google_accounts.json, agy's own "Signed in as …", or Google's
 *     userinfo — the owner types nothing. How the end of a sign-in with a REAL
 *     account looks in 1.6.6 has not been seen yet; hence the four sources.
 *
 * CLOUD RUN: the paste is a second HTTP request and may land on another
 * instance than the one holding the waiting agy. The code therefore travels
 * through GeminiCliLoginFlow.code (a DB row the agy instance polls), never
 * through instance memory — no session affinity to rely on. The start request
 * itself STREAMS (url → exchanging → done/failed) and is by construction served
 * by the instance that runs agy.
 */

export type GeminiCliLoginFlowEvent =
  | { event: "url"; flowId: string; url: string; expiresAt: string }
  | { event: "exchanging"; flowId: string }
  | { event: "done"; flowId: string; email: string; outcome: "added" | "renewed" }
  | { event: "failed"; flowId: string | null; error: string };

/** How long the owner has for Google's page and the paste, counted from the printed URL; agy's own limit is five minutes. */
export const LOGIN_WINDOW_MS = 4 * 60_000;
/** The whole flow's ceiling — the URL wait plus the window plus the exchange. */
const FLOW_CAP_MS = 5 * 60_000;
/** The token is there: how long agy may still take to add the address and end. */
const AGY_SETTLE_MS = 10_000;
/** agy's exit code, written by the shell around it (spawnLogin). */
const EXIT_FILE = "agy-exit";
const POLL_MS = 500;
const OUTPUT_CAP = 64_000;
const CODE_MAX_CHARS = 512;

/** Where agy writes the credential on Linux, in the order to look (§2). */
const TOKEN_FILES = [
  path.join(".gemini", "antigravity-cli", "antigravity-oauth-token"),
  path.join(".gemini", "oauth_creds.json"),
];
/** The last resort for the account's address (emailForCredential). */
const USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";
const USERINFO_TIMEOUT_MS = 8_000;
/** agy's state dirs that never hold a credential — skipped by the fallback scan. */
const SCAN_SKIP = new Set(["builtin", "updater", "cache", "knowledge", "config", "log", "logs", "projects"]);

const ESC = String.fromCharCode(27);
const BEL = String.fromCharCode(7);
const ANSI_RE = new RegExp(`${ESC}\\[[0-9;?]*[A-Za-z]|${ESC}\\][^${BEL}]*${BEL}|${ESC}[=>]`, "g");
const GOOGLE_URL_RE = /https:\/\/accounts\.google\.com\/[^\s'"<>]+/;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 200);
const stripAnsi = (s: string): string => s.replace(ANSI_RE, "");

/** One login at a time per instance: a second agy would fight the first for
 *  the owner's attention, and the panel has exactly one code field. */
let activeFlowId: string | null = null;

// ── Spawning ─────────────────────────────────────────────────────────────────

/** agy under a pseudo-terminal. `script` is bsdutils on Debian (essential —
 *  named in the Dockerfile anyway) and ships with macOS, with different
 *  spellings: util-linux takes the command as one string (-c), BSD script
 *  takes it as arguments.
 *
 *  The `< <(cat)` is not decoration: Node's stdio "pipes" are socket pairs,
 *  and BSD script dies on one at once ("tcgetattr/ioctl: Operation not
 *  supported on socket", measured) while it is happy with a real pipe — which
 *  is what the shell hands it here. The code typed in below travels
 *  Node → cat → pipe → script → pty → agy. Process substitution rather than
 *  `cat |`, because bash waits for every member of a pipeline and cat never
 *  ends on its own (its stdin is this process): with the pipeline, agy's
 *  exit was invisible until the flow's own ceiling. Same shape on Linux, so
 *  the Mac suite exercises exactly what the container runs. Its own process
 *  group, so one kill takes bash, cat, script and agy together. */
function spawnLogin(home: string, workDir: string): ChildProcess {
  const quote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
  const agyCommand = `agy login --no-browser; echo $? > ${quote(path.join(workDir, EXIT_FILE))}`;
  const pipeline = process.platform === "darwin"
    ? `script -q ${os.devNull} sh -c ${quote(agyCommand)} < <(cat)`
    : `script -qec ${quote(agyCommand)} ${os.devNull} < <(cat)`;
  return spawn("bash", ["-c", pipeline], {
    cwd: workDir,
    // BROWSER: agy tries to open the URL itself; /usr/bin/true swallows that
    // where a launcher exists at all. TERM=dumb keeps the escape codes down.
    env: { ...cliEnv(home), BROWSER: "/usr/bin/true", TERM: "dumb" },
    stdio: ["pipe", "pipe", "pipe"],
    detached: true,
  });
}

function killTree(child: ChildProcess): void {
  if (child.pid !== undefined) {
    try {
      process.kill(-child.pid, "SIGKILL");
    } catch {
      try { child.kill("SIGKILL"); } catch { /* already gone */ }
    }
  }
  child.stdin?.destroy();
  child.stdout?.destroy();
  child.stderr?.destroy();
}

// ── Harvesting ───────────────────────────────────────────────────────────────

/** The file's content if it is a credential (a JSON object with a token in
 *  it), else null — a half-written file simply reads as "not yet". */
async function readIfCredential(file: string): Promise<string | null> {
  try {
    const st = await fs.stat(file);
    if (!st.isFile() || st.size === 0 || st.size > 65_536) return null;
    const raw = await fs.readFile(file, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const keys = Object.keys(parsed as object);
    return keys.some((k) => k === "token" || k === "refresh_token" || k === "access_token") ? raw : null;
  } catch {
    return null;
  }
}

/** The credential agy wrote into `home`, if any. The two documented paths
 *  first; then a shallow scan of `.gemini/`, because "which file" is the one
 *  thing about agy's file storage that was never pinned down (§2). */
async function findCredential(home: string): Promise<{ file: string; raw: string } | null> {
  for (const rel of TOKEN_FILES) {
    const raw = await readIfCredential(path.join(home, rel));
    if (raw) return { file: rel, raw };
  }
  const walk = async (dir: string, depth: number): Promise<{ file: string; raw: string } | null> => {
    if (depth > 3) return null;
    let entries: import("node:fs").Dirent[];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return null;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (SCAN_SKIP.has(entry.name)) continue;
        const hit = await walk(full, depth + 1);
        if (hit) return hit;
      } else if (entry.isFile() && !/\.(db|pbtxt|lock|timestamp|txt|md)$/.test(entry.name)) {
        const raw = await readIfCredential(full);
        if (raw) return { file: path.relative(home, full), raw };
      }
    }
    return null;
  };
  return walk(path.join(home, ".gemini"), 0);
}

/** The `email` claim of a Google id_token (a JWT; only the payload is read —
 *  nothing here needs to verify it, the token came out of agy's own login). */
function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null;
  const parts = idToken.split(".");
  if (parts.length < 2) return null;
  try {
    const payload = JSON.parse(Buffer.from(parts[1].replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8")) as { email?: unknown };
    return normalizeLoginEmail(payload?.email);
  } catch {
    return null;
  }
}

/** Google's own answer for whose access token this is — the endpoint the
 *  classic Gemini CLI asks before it writes google_accounts.json. The token
 *  goes in the header, never the URL. */
async function emailFromUserinfo(token: unknown): Promise<string | null> {
  const accessToken = token && typeof token === "object" ? (token as { access_token?: unknown }).access_token : null;
  if (typeof accessToken !== "string" || !accessToken) return null;
  try {
    const res = await fetch(USERINFO_URL, {
      headers: { authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(USERINFO_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    return normalizeLoginEmail(((await res.json()) as { email?: unknown })?.email);
  } catch {
    return null;
  }
}

/** The account a credential belongs to, from the file first. agy 1.1.21 wrote
 *  an `id_token` (a JWT naming the account); since 1.1.28 the file carries the
 *  address as `id_token_email` and the JWT is "legacy", left out of new logins
 *  (both field names read out of the 1.4.12 binary on 2026-11-03, after a 1.4
 *  login was refused for want of an e-mail). google_accounts.json may not exist
 *  at all, so what agy printed and then Google's userinfo answer last. */
async function emailForCredential(raw: string, home: string, output: string): Promise<string | null> {
  let fields: { id_token?: unknown; id_token_email?: unknown; token?: unknown } = {};
  try {
    fields = JSON.parse(raw) as typeof fields;
  } catch { /* fall through */ }
  const fromFile = emailFromIdToken(fields?.id_token) ?? normalizeLoginEmail(fields?.id_token_email);
  if (fromFile) return fromFile;
  try {
    const accounts = JSON.parse(await fs.readFile(path.join(home, ".gemini", "google_accounts.json"), "utf8")) as { active?: unknown };
    const active = normalizeLoginEmail(accounts?.active);
    if (active) return active;
  } catch { /* fall through */ }
  const said = /Signed in as[^\r\n]*?([^\s()<>:]+@[^\s()<>]*[^\s()<>.,])/i.exec(stripAnsi(output));
  return normalizeLoginEmail(said?.[1]) ?? emailFromUserinfo(fields?.token);
}

/** Every account alike, the server login's own included: its row supersedes the
 *  env token instead of joining it, so that account never holds two turns.
 *  GlobalConfig.builtinLoginRemoved is left as it is — the row counts either
 *  way, and deleting it later removes the account again. */
async function storeLogin(email: string, token: string, ownerUserId: string | null): Promise<"added" | "renewed"> {
  const existing = await prisma.geminiCliLogin.findUnique({ where: { email }, select: { id: true } });
  const now = new Date();
  await prisma.geminiCliLogin.upsert({
    where: { email },
    create: { email, tokenEnc: sealCliToken(token), lastOkAt: now, ownerUserId },
    // A fresh login starts clean and back in the rotation: the old token's
    // errors say nothing about this one. The reservation follows the choice
    // made for THIS login — re-logging a known account is how it moves.
    update: { tokenEnc: sealCliToken(token), enabled: true, lastOkAt: now, lastErrorAt: null, lastError: null, ownerUserId },
  });
  invalidateGeminiCliLoginCache();
  return existing ? "renewed" : "added";
}

const WINDOW_OVER = "Zeit abgelaufen: Der Code kam nicht rechtzeitig an. Nochmal starten und ihn gleich nach der Anmeldung einfügen.";

/** One line for the panel out of agy's output — after the URL and the typed
 *  code have been removed from it. */
function describeFailure(output: string, typedCode: string | null, exitedWithoutCode: boolean): string {
  const lines = stripAnsi(output)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !GOOGLE_URL_RE.test(l) && !(typedCode && l.includes(typedCode)));
  const joined = lines.join("\n");
  if (/invalid_grant|Malformed auth code|token exchange failed/i.test(joined)) {
    return "Google hat den Code abgelehnt — war er vollständig kopiert? Nochmal starten und den Code frisch einfügen.";
  }
  if (exitedWithoutCode && /timed out/i.test(joined)) return WINDOW_OVER;
  const last = [...lines].reverse().find((l) => /error|failed|invalid|denied|timed out/i.test(l));
  return `Anmeldung fehlgeschlagen${last ? `: ${last.slice(0, 200)}` : ""}.`;
}

// ── The flow ─────────────────────────────────────────────────────────────────

/**
 * Run one login. Events go to `onEvent` in order: `url` (open it in the
 * popup), `exchanging` (the pasted code is being redeemed), then exactly one
 * of `done` / `failed`. Resolves when the flow is over and everything it made
 * — the process, its HOME, its workspace — is gone. Never rejects; every
 * problem is a `failed` event, because the panel is the only reader.
 */
export async function runGeminiCliLoginFlow(
  onEvent: (e: GeminiCliLoginFlowEvent) => void,
  signal?: AbortSignal,
  /** `ownerUserId`: reserve the resulting login for that app account; null =
   *  shared (gemini-cli-logins.ts). `windowMs` is the suite's. */
  flowOpts: { ownerUserId?: string | null; windowMs?: number } = {},
): Promise<void> {
  if (!tokenLoginsEnabled()) {
    onEvent({ event: "failed", flowId: null, error: "Auf diesem Rechner nicht möglich — hinzugefügte Logins entstehen und laufen nur auf dem Server." });
    return;
  }
  if (activeFlowId) {
    onEvent({ event: "failed", flowId: null, error: "Gerade läuft schon eine Anmeldung — erst die abschließen." });
    return;
  }

  let flowId: string;
  try {
    await prisma.geminiCliLoginFlow.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 24 * 3_600_000) } } }).catch(() => {});
    flowId = (await prisma.geminiCliLoginFlow.create({ data: {} })).id;
  } catch (err) {
    onEvent({ event: "failed", flowId: null, error: `Die Anmeldung konnte nicht angelegt werden (${errText(err)}) — ist die Migration schon auf dieser Datenbank?` });
    return;
  }
  activeFlowId = flowId;

  let home: string | null = null;
  let workDir: string | null = null;
  let child: ChildProcess | null = null;
  let output = "";
  let exited: number | null | "running" = "running";
  let spawnFailure: string | null = null;
  let typedCode: string | null = null;
  let codeDue: number | null = null; // set with the URL
  const windowMs = flowOpts.windowMs ?? LOGIN_WINDOW_MS;

  const record = (status: "done" | "failed", data: { email?: string; error?: string }) =>
    prisma.geminiCliLoginFlow.update({ where: { id: flowId }, data: { status, code: null, ...data } }).catch(() => {});
  const fail = async (error: string) => {
    await record("failed", { error });
    onEvent({ event: "failed", flowId, error });
  };

  try {
    home = await createBlankCliHome();
    workDir = await fs.mkdtemp(path.join(os.tmpdir(), "gemini-cli-login-"));
    child = spawnLogin(home, workDir);
    const proc = child;
    proc.on("error", (err: NodeJS.ErrnoException) => {
      spawnFailure = err.code === "ENOENT"
        ? "Das Terminal-Werkzeug `script` fehlt auf diesem Server (Paket bsdutils) — ohne Terminal nimmt agy keinen Code an."
        : `agy ließ sich nicht starten: ${errText(err)}`;
      exited = null;
    });
    // `exit`, not `close`: the substituted cat inherits stderr and outlives
    // bash, so the streams close only once the group is killed below.
    proc.on("exit", (code) => { exited = code; });
    const onData = (d: Buffer) => { output = (output + d.toString("utf8")).slice(-OUTPUT_CAP); };
    proc.stdout?.on("data", onData);
    proc.stderr?.on("data", onData);
    const started = Date.now();
    const exitFile = path.join(workDir, EXIT_FILE);
    const agyEnded = async () => exited !== "running" || (await fs.stat(exitFile).then((st) => st.size > 0, () => false));

    for (;;) {
      await sleep(POLL_MS);
      if (signal?.aborted) {
        await fail("Abgebrochen — die Verbindung zum Browser ist weg.");
        return;
      }
      if (spawnFailure) {
        await fail(spawnFailure);
        return;
      }
      if (codeDue === null) {
        const m = GOOGLE_URL_RE.exec(stripAnsi(output));
        if (m) {
          codeDue = Date.now() + windowMs;
          onEvent({ event: "url", flowId, url: m[0], expiresAt: new Date(codeDue - 2_000).toISOString() });
        }
      }
      // Asked BEFORE the credential is looked for: agy writes the file and then
      // ends, so an end seen here means the look below finds what it wrote.
      const ended = await agyEnded();
      let credential = await findCredential(home);
      if (credential) {
        const settled = Date.now() + AGY_SETTLE_MS;
        while (Date.now() < settled && !(await agyEnded())) await sleep(POLL_MS);
        killTree(proc);
        credential = (await findCredential(home)) ?? credential;
        const check = normalizeCliToken(credential.raw);
        if (!check.ok) {
          await fail(`agy hat eine Tokendatei unerwarteter Form geschrieben (${credential.file}): ${check.reason}`);
          return;
        }
        const email = await emailForCredential(check.token, home, output);
        if (!email) {
          await fail("Das Konto ließ sich nicht erkennen (keine E-Mail im Token) — das Token wurde verworfen. Notfalls unten manuell mit E-Mail einfügen.");
          return;
        }
        const outcome = await storeLogin(email, check.token, flowOpts.ownerUserId ?? null);
        await record("done", { email });
        console.log(`[GeminiCLI] login flow: ${email} ${outcome}`);
        onEvent({ event: "done", flowId, email, outcome });
        return;
      }
      if (ended) {
        await fail(describeFailure(output, typedCode, typedCode === null));
        return;
      }
      if (codeDue !== null && typedCode === null) {
        const row = await prisma.geminiCliLoginFlow.findUnique({ where: { id: flowId }, select: { code: true } }).catch(() => null);
        if (row?.code) {
          typedCode = row.code;
          proc.stdin?.write(`${row.code}\n`);
          // Consumed: the row must not keep a single-use code around.
          await prisma.geminiCliLoginFlow.update({ where: { id: flowId }, data: { status: "exchanging", code: null } }).catch(() => {});
          onEvent({ event: "exchanging", flowId });
        } else if (Date.now() > codeDue) {
          await fail(WINDOW_OVER);
          return;
        }
      }
      if (Date.now() - started > FLOW_CAP_MS) {
        await fail("Abgebrochen nach fünf Minuten — nochmal starten.");
        return;
      }
    }
  } catch (err) {
    await fail(`Anmeldung fehlgeschlagen: ${errText(err)}`);
  } finally {
    if (child) killTree(child);
    if (workDir) await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    if (home) await fs.rm(home, { recursive: true, force: true }).catch(() => {});
    activeFlowId = null;
  }
}

// ── The paste ────────────────────────────────────────────────────────────────

/** The code out of whatever the owner pasted: the bare code from "Copy to
 *  Clipboard", or the whole callback URL from the address bar (its `code`
 *  param, already URL-decoded). Null when it is neither. */
export function parseAuthorizationCode(raw: string): string | null {
  let s = raw.trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s) || /[?&]code=/.test(s)) {
    try {
      const url = new URL(/^https?:\/\//i.test(s) ? s : `https://x/?${s.replace(/^[?&]/, "")}`);
      s = url.searchParams.get("code") ?? "";
    } catch {
      return null;
    }
  }
  if (/%[0-9A-Fa-f]{2}/.test(s)) {
    try { s = decodeURIComponent(s); } catch { /* keep as pasted */ }
  }
  // A code has no whitespace inside it; a sentence does.
  if (/\s/.test(s) || s.length < 8 || s.length > CODE_MAX_CHARS || !/^[A-Za-z0-9._~/+=-]+$/.test(s)) return null;
  return s;
}

export type DeliverCodeResult = { ok: true } | { ok: false; reason: string; status?: string };

/** Hand the pasted code to the flow — from ANY instance: it goes into the row
 *  the agy instance polls. Exactly once: a second paste, a paste after expiry
 *  or after success is refused with the reason. */
export async function deliverGeminiCliLoginCode(flowId: string, raw: string): Promise<DeliverCodeResult> {
  const code = parseAuthorizationCode(raw);
  if (!code) {
    return { ok: false, reason: "Das sieht nicht nach einem Google-Code aus — auf Googles Seite „Copy to Clipboard“ drücken und hier einfügen." };
  }
  const updated = await prisma.geminiCliLoginFlow.updateMany({ where: { id: flowId, status: "waiting", code: null }, data: { code } });
  if (updated.count === 1) return { ok: true };
  const row = await prisma.geminiCliLoginFlow.findUnique({ where: { id: flowId }, select: { status: true, error: true } });
  if (!row) return { ok: false, reason: "Unbekannte Anmeldung — nochmal starten." };
  if (row.status === "failed") return { ok: false, status: row.status, reason: row.error || "Diese Anmeldung ist schon gescheitert — nochmal starten." };
  if (row.status === "done") return { ok: false, status: row.status, reason: "Diese Anmeldung ist schon abgeschlossen." };
  return { ok: false, status: row.status, reason: "Der Code wurde schon übermittelt — einen Moment." };
}

/** For a panel whose stream broke: the row's verdict, readable from any instance. */
export function geminiCliLoginFlowStatus(flowId: string) {
  return prisma.geminiCliLoginFlow.findUnique({ where: { id: flowId }, select: { status: true, email: true, error: true } });
}
