// Gemini-Abo runtime: the generation error and timeouts, the per-login agy session gate (its width and the
// attachment start spacing), the CLI home with its guardrail settings, and the subprocess env that never carries
// an API key. Suite: test:cliserial.
import { randomUUID } from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { decodeCliToken, type GeminiCliLogin } from "./gemini-cli-logins";

// ── Generation ───────────────────────────────────────────────────────────────

export class GeminiCliGenerationError extends Error {
  /** The login the failed attempt ran on, when more than one is in play
   *  (gemini-cli-logins.ts) — the dispatcher's fresh-session retry starts
   *  somewhere else. */
  loginId?: string;
  /** How long agy actually RAN before this failure, gate queueing excluded —
   *  what tells a fast refusal (quota, stale token) from a spent request
   *  budget. See failoverWorthy. */
  ranMs?: number;
  constructor(message: string) {
    super(message);
    this.name = "GeminiCliGenerationError";
  }
}

/** Told to agy via --print-timeout so IT ends the run with a proper JSON
 *  envelope; our own SIGKILL is only the backstop and fires 30s LATER, or we
 *  would kill the CLI mid-envelope and lose the real error. Both values come
 *  from one constant so they cannot drift apart — agy's own default is 5m,
 *  which used to abort long runs while our timer sat at 30m none the wiser.
 *  NOTE the unit: --print-timeout parses as a Go duration, so it MUST be
 *  written "30m". A bare number derived from the ms value would kill every
 *  call with exit 2 (`invalid value "1800" for flag -print-timeout: time:
 *  missing unit in duration "1800"`). */
export const GEMINI_CLI_GENERATION_TIMEOUT_MIN = 30;
export const GEMINI_CLI_PRINT_TIMEOUT = `${GEMINI_CLI_GENERATION_TIMEOUT_MIN}m`;
export const GEMINI_CLI_GENERATION_TIMEOUT_MS = GEMINI_CLI_GENERATION_TIMEOUT_MIN * 60_000 + 30_000;

/* NOTE — there is deliberately NO second, shorter "auth" timeout here, though
 * an earlier revision had one (an 8s SIGKILL armed by an auth-looking line on
 * stderr). It was removed as a net negative: with a pipe on stdin agy already
 * gives up on a broken login by itself in ~0.8s, so the guard bought nothing,
 * while any run whose stderr merely MENTIONED authentication was killed 8s
 * later — truncating a generation that was going to succeed and sending the
 * pupil's grading to the metered API for no reason. A timer that can only
 * misfire is worse than no timer. Fast failure belongs to the stdin choice
 * (see runAgy); the generation backstop above catches a genuinely stuck CLI. */

/** Belt and braces inside the CLI HOME, on top of the private directory:
 *  an explicit EMPTY hooks file — nothing can be picked up even if the home is
 *  ever shared, and agy loads hooks before authenticating while "Hooks run
 *  shell commands with your full permissions" — plus a deny list for the tools
 *  a plain generation never needs.
 *
 *  Written before EVERY spawn, not once per boot, because agy reads these at
 *  startup and then REWRITES settings.json back to "{}": measured against
 *  1.1.8, run 1 on a fresh HOME logs `permissions=&{Allow:[] Deny:[run_command
 *  write_to_file replace_file_content read_url_content] Ask:[]}` and run 2 on
 *  the SAME home logs `permissions=<nil>`. Seeding once would silently protect
 *  only the first call of each deploy.
 *
 *  Defence in depth, not a guarantee — agy itself warns that some tools
 *  "require approval that settings cannot grant". The actual guard is that
 *  headless print mode soft-denies tool calls by default
 *  (toolPermission=request-review), which we deliberately do NOT relax:
 *  --dangerously-skip-permissions stays OUT of the argv. */
export async function writeCliGuardrails(home: string, allowReadPaths: string[] = []): Promise<void> {
  const settingsPath = cliSettingsPath(home);

  // REAL HOME (relay / personal instance — the only place agy can authenticate,
  // its keychain lookup being HOME-bound: an ephemeral HOME fails auth even on
  // macOS, measured). We must not treat the owner's own machine like an
  // untrusted container: hooks.json stays untouched and no deny-list is
  // imposed on their interactive agy. The ONE thing written is the read_file
  // allow-rule, and only for runs that actually carry attachments — without
  // it headless auto-denies the read and the whole step returns empty (this
  // is what sent every Co-Prüfer back to the paid API). Merged into whatever
  // is there rather than replacing; agy up to 1.1.x reset this file to "{}"
  // after each read, which is also why it is re-written per spawn (1.2.11 keeps
  // it, measured 2026-10-03). The call takes its rule out again when its agy
  // has exited (releaseCliGuardrails), and both run under one lock per file —
  // in THIS process: a second process on the same home can still drop a live
  // rule or bring back a dead one, so one process per real home at a time.
  if (home === os.homedir()) {
    if (!allowReadPaths.length) return;
    await underSettingsLock(settingsPath, async () => {
      const existing = await readSettings(settingsPath);
      const perms = permissionsOf(existing);
      // ONLY the parameterised form. A bare "read_file" alongside it makes agy
      // ignore the whole allow-list — measured: identical run, allow-list with
      // the bare entry => "auto-denied" + empty response; without it => the PDF
      // is read and answered.
      //
      // A read_file rule pointing at a path that no longer exists POISONS the
      // whole allow-list — measured: identical run, list with one stale entry
      // (a previous call's temp dir, deleted in its finally block) => the read
      // is auto-denied; list with only live paths => the PDF is read. So prior
      // read_file rules are kept ONLY while their file still exists, which is
      // exactly the set of sibling calls still in flight — grading fans out with
      // Promise.all (two Co-Prüfer at once) over one shared settings.json, and
      // a blindly replacing write would revoke the sibling's permission. The
      // filter stays for a rule a crashed or other process left behind.
      const prior = Array.isArray(perms.allow) ? perms.allow.filter((v): v is string => typeof v === "string") : [];
      const mine = allowReadPaths.map((p) => `read_file(${p})`);
      const others = prior.filter((v) => !mine.includes(v));
      const liveReadRules: string[] = [];
      for (const rule of others) {
        if (!/^read_file\(/.test(rule)) continue;
        const target = rule.slice("read_file(".length, -1);
        try {
          await fs.access(target);
          liveReadRules.push(rule);
        } catch { /* sibling finished and cleaned up — drop the dead rule */ }
      }
      const nonRead = others.filter((v) => !/^read_file\b/.test(v));
      existing.permissions = { ...perms, allow: [...nonRead, ...liveReadRules, ...mine] };
      await writeSettingsAtomically(settingsPath, existing);
    });
    return;
  }

  await fs.writeFile(path.join(home, ".gemini", "config", "hooks.json"), "{}", { mode: 0o600 });
  // Attachment runs must ALLOW read_file: headless print mode auto-denies any
  // tool that would prompt, and a denied read produces an EMPTY response with
  // the reason only on stderr (measured against 1.1.8: status SUCCESS,
  // response "", stderr "a tool required the \"read_file\" permission that
  // headless mode cannot prompt for … Add an allow-rule under
  // permissions.allow"). Both spellings are written — the bare tool name and
  // the per-path form the stderr message suggests — so whichever the parser
  // wants, it finds; an entry it cannot parse simply never matches.
  await fs.writeFile(
    settingsPath,
    JSON.stringify({
      permissions: {
        ...(allowReadPaths.length
          ? { allow: ["read_file", ...allowReadPaths.map((p) => `read_file(${p})`)] }
          : {}),
        deny: ["run_command", "write_to_file", "replace_file_content", "read_url_content"],
      },
    }),
    { mode: 0o600 },
  );
}

/** Takes this call's read_file rules back out of the REAL home's settings.json
 *  once its agy has exited — BEFORE its workspace, where those files live, is
 *  deleted. A rule whose file is gone poisons the whole allow-list (see above),
 *  and with more than one session per login a sibling's agy may read the file
 *  at any moment: a sibling that finished between our write and our agy's read
 *  used to leave exactly such a rule behind. Only these rules go, under the
 *  same lock as the write; everything else stays. An ephemeral home is deleted
 *  whole, so nothing is done there. */
export async function releaseCliGuardrails(home: string, allowReadPaths: string[]): Promise<void> {
  if (home !== os.homedir() || !allowReadPaths.length) return;
  const settingsPath = cliSettingsPath(home);
  await underSettingsLock(settingsPath, async () => {
    const existing = await readSettings(settingsPath);
    const perms = permissionsOf(existing);
    if (!Array.isArray(perms.allow)) return;
    const mine = new Set(allowReadPaths.map((p) => `read_file(${p})`));
    const allow = perms.allow.filter((v) => typeof v !== "string" || !mine.has(v));
    if (allow.length === perms.allow.length) return;
    existing.permissions = { ...perms, allow };
    await writeSettingsAtomically(settingsPath, existing);
  });
}

function cliSettingsPath(home: string): string {
  return path.join(home, ".gemini", "antigravity-cli", "settings.json");
}

/** One read-modify-write of a settings.json at a time, per file, in this
 *  process: two calls reading the same old file would otherwise each write it
 *  back, and the later write drops the earlier call's rule. Every link waits
 *  for the one before it, however that one ended. */
const settingsLocks = new Map<string, Promise<void>>();
function underSettingsLock(file: string, work: () => Promise<void>): Promise<void> {
  const run = (settingsLocks.get(file) ?? Promise.resolve()).then(work);
  const tail = run.catch(() => {});
  settingsLocks.set(file, tail);
  void tail.then(() => {
    if (settingsLocks.get(file) === tail) settingsLocks.delete(file);
  });
  return run;
}

/** The settings object on disk; {} when missing, empty or unparseable. */
async function readSettings(file: string): Promise<Record<string, unknown>> {
  try {
    const raw: unknown = JSON.parse(await fs.readFile(file, "utf8"));
    if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw as Record<string, unknown>;
  } catch { /* missing, empty or unparseable — start clean */ }
  return {};
}

function permissionsOf(settings: Record<string, unknown>): { allow?: unknown } {
  return (settings.permissions && typeof settings.permissions === "object" ? settings.permissions : {}) as { allow?: unknown };
}

/** A temp file renamed over the target, in its own directory: an agy starting
 *  at any moment reads the old file or the new one, never half of one. Written
 *  through a symlink to its target, as the plain write always was. */
async function writeSettingsAtomically(file: string, settings: Record<string, unknown>): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const target = await fs.realpath(file).catch(() => file);
  const tmp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  try {
    await fs.writeFile(tmp, JSON.stringify(settings), { mode: 0o600 });
    await fs.rename(tmp, target);
  } catch (err) {
    await fs.rm(tmp, { force: true }).catch(() => {});
    throw err;
  }
}

/** The widest the gate may be. The preview scripts' --abo-width takes the same
 *  range (a Mirrors row in scripts/AGENTS.md). */
export const SESSIONS_PER_LOGIN_MAX = 8;

/** Invalid values already warned about: one line per distinct value, not per call. */
const warnedWidths = new Set<string>();

/** How many agy sessions one login may run at once: GEMINI_CLI_SESSIONS_PER_LOGIN,
 *  a whole number from 1 to SESSIONS_PER_LOGIN_MAX. Unset or empty is 1;
 *  anything else is 1 plus one warning. The only reader of that variable, and
 *  it reads it on every call (a preview sets it for its process, a suite per
 *  scenario). It is not in deploy-gcp.sh's ENV_NAMES, so prod runs 1. */
export function sessionsPerLogin(): number {
  const raw = (process.env.GEMINI_CLI_SESSIONS_PER_LOGIN ?? "").trim();
  if (!raw) return 1;
  if (/^[1-9]\d*$/.test(raw) && Number(raw) <= SESSIONS_PER_LOGIN_MAX) return Number(raw);
  if (!warnedWidths.has(raw)) {
    warnedWidths.add(raw);
    console.warn(`[GeminiCLI] GEMINI_CLI_SESSIONS_PER_LOGIN="${raw.slice(0, 40)}" is not a whole number from 1 to ${SESSIONS_PER_LOGIN_MAX} — running 1 session per login`);
  }
  return 1;
}

/**
 * At most sessionsPerLogin() agy sessions at a time PER LOGIN: 1 unless
 * GEMINI_CLI_SESSIONS_PER_LOGIN widens it (docs/llm-providers.md §5). Two
 * independent failure modes trace back to concurrent sessions on one account,
 * so the gate is unconditional and its default is 1:
 *
 * • The settings.json race on a SHARED real home (Mac / relay). agy up to 1.1.x
 *   reset settings.json to "{}" as soon as it had read it, so two concurrent
 *   attachment runs raced over one file: A writes its allow-rule, B appends its
 *   own, A's agy reads and WIPES the file, B's agy then starts with no
 *   permission at all and its read is auto-denied (empty response → the step
 *   falls back to the paid API). Measured exactly this way — grading fans out
 *   with Promise.all, and it was reliably ONE of the two Co-Prüfer that fell
 *   back, ~145k credits a time. agy 1.2.11 keeps the file (measured
 *   2026-10-03), and writeCliGuardrails / releaseCliGuardrails keep every rule
 *   in it live (within this process), so this mode no longer needs width 1.
 *
 * • PARKED sessions on concurrent session creation against the one
 *   subscription account (prod, in-container OAuth path). 2026-08-25: the
 *   coExaminers5 fan-out opened five simultaneous sessions; two were served
 *   (43s / 52s) and three hung FOREVER — no response, no error, no stderr,
 *   container CPU idle at 7% — until the 30-min backstop killed them and
 *   subscriptionOnly failed the whole grading, 31 minutes after it started.
 *   Same signature 2026-08-17 (five issued, four served, one parked). The
 *   sessions that miss the race are not queued server-side; they never
 *   recover, not even after the winners finish. Sequential calls have never
 *   hung, in the entire TokenUsageLog history. On the Mac's keychain login
 *   (agy 1.2.11) 40 of 40 probe calls were served, 38 of them 2–6 at once, none
 *   parked (2026-10-03); prod's Linux token path is unmeasured: prod stays at 1.
 *
 * The old condition (attachments AND real home) covered only the first mode:
 * in prod every call gets a private ephemeral home, so the gate never engaged
 * exactly where the second mode lives, and co-examiners.ts's "the Gemini-Abo
 * provider serialises attachment runs" was true on the Mac and false in prod.
 *
 * PER LOGIN since 2026-09-15 (gemini-cli-logins.ts). Both failure modes are
 * properties of ONE account: the settings.json race lives in one real home,
 * and the parking was measured as one account's sessions racing each other.
 * Sessions on different accounts — different tokens, different ephemeral
 * homes — have nothing to race for, so each login gets its own gate and two
 * logins run two sessions side by side. That is what makes the topic split's
 * modules genuinely parallel on the subscription: module 1 on account A and
 * module 2 on account B at the same time, where one gate made them crawl
 * forward in lockstep. Unmeasured, stated plainly: whether Google also limits
 * sessions per client IP. The bench/failover in geminiCliGenerate is the net
 * under that — and the whole thing is one map lookup away from global again.
 *
 * Cost, per login at width 1: fan-outs on the SAME account (co-examiners, the
 * tutor-prompt pair) still execute back to back — minutes of latency traded
 * for runs that finish on the subscription instead of dying at a timeout.
 * Scope: per process, which is exactly where the observed damage is (one
 * request's Promise.all); two app instances grading at once are not covered,
 * and have never produced more than two concurrent sessions in practice. The
 * width is per process too: N instances run up to N × width per login.
 *
 * The gate is a FIFO semaphore: calls start in arrival order while fewer than
 * the width run, and a call that settles — result or rejection — frees its
 * slot for the next.
 *
 * [P9h3] Wider than 1, an attachment call also waits, holding its slot, for
 * its start turn: ATTACHMENT_START_SPACING_MS after the login's previous one,
 * oldest first (startSpaced). Slots still go in arrival order, never more than
 * the width, so no plain call waits for a turn (it may start before an earlier
 * attachment call). At width 1 nothing waits.
 */
interface AgyGate {
  /** Slots taken on this login right now (at most its width): running
   *  sessions and [P9h3] attachment calls waiting for their start turn. */
  active: number;
  /** Calls waiting for a slot, oldest first; each entry starts one (at the
   *  width admit read). */
  waiting: ((width: number) => void)[];
  /** [P9h3] Attachment calls holding a slot until their start turn, oldest first,
   *  and since when (ms). */
  spaced: { start: () => void; since: number }[];
  /** [P9h3] When the login's last attachment call started at a width above 1 (ms). */
  spacedAt: number;
  /** [P9h3] Whether a timer for the next start turn is armed. */
  spacing: boolean;
}
const agyGates = new Map<string, AgyGate>();
function agyGate(key: string): AgyGate {
  let gate = agyGates.get(key);
  if (!gate) {
    gate = { active: 0, waiting: [], spaced: [], spacedAt: -Infinity, spacing: false };
    agyGates.set(key, gate);
  }
  return gate;
}

/** Start waiting calls, oldest first, while the login has a free slot. */
function admit(gate: AgyGate): void {
  const width = sessionsPerLogin();
  while (gate.active < width) {
    const start = gate.waiting.shift();
    if (!start) return;
    gate.active++;
    start(width);
  }
}

/**
 * [P9h3] The least time between two attachment calls' starts on one login while
 * the gate is wider than 1. Run 8 (width 6): reader:2 started at 05:15:51.144
 * UTC, within 25 ms of four other attachment calls (.128–.153), got 19,311
 * input tokens where readers 0 and 1 got 45,858 and 48,146, and 19 of its 20
 * anchors lay on no page: it read no slide. Unproven as the cause (the
 * 2026-10-03 probe's six PDF calls at once all read, as did 26 of 26 started
 * 1–4 s apart), so this is the cheap companion of re-running an unread Reader
 * part, not its replacement. Per process, like the width.
 */
export const ATTACHMENT_START_SPACING_MS = 1_000;

/** [P9h3] Start the login's waiting attachment calls, oldest first, each
 *  ATTACHMENT_START_SPACING_MS or more after the one before. One timer at a
 *  time, and it reads the clock again when it fires (a timer may fire a
 *  millisecond early). A call that waited says so: a run's task times are
 *  taken before the gate. */
function startSpaced(gate: AgyGate): void {
  while (!gate.spacing && gate.spaced.length) {
    const now = Date.now();
    const left = gate.spacedAt + ATTACHMENT_START_SPACING_MS - now;
    if (left > 0) {
      gate.spacing = true;
      setTimeout(() => {
        gate.spacing = false;
        startSpaced(gate);
      }, left);
    } else {
      const next = gate.spaced.shift();
      gate.spacedAt = now;
      if (next && now > next.since) console.log(`[GeminiCLI] an attachment call waited ${now - next.since} ms for its start turn (${ATTACHMENT_START_SPACING_MS} ms apart per login)`);
      next?.start();
    }
  }
}

/** Would a call on this login queue rather than start at once? True while every
 *  slot is taken or a call already waits — at width 1, while anything is in
 *  flight. What lets a caller say "waiting" before it waits. */
export function agyGateBusy(key: string): boolean {
  const gate = agyGates.get(key);
  return !!gate && (gate.waiting.length > 0 || gate.active >= sessionsPerLogin());
}

/** `attachments` ([P9h3]): the call carries files, so a width above 1 spaces its
 *  start (see the gate's comment above). */
export function withAgySessionGate<T>(key: string, run: () => Promise<T>, attachments = false): Promise<T> {
  const gate = agyGate(key);
  return new Promise<T>((resolve, reject) => {
    const slot = async () => {
      try {
        resolve(await run());
      } catch (err) {
        // A rejection frees its slot like a result does: it must never poison
        // the queue for the following call.
        reject(err);
      } finally {
        gate.active--;
        admit(gate);
      }
    };
    const start = () => void Promise.resolve().then(slot);
    gate.waiting.push((width) => {
      if (attachments && width > 1) {
        gate.spaced.push({ start, since: Date.now() });
        startSpaced(gate);
      } else {
        start();
      }
    });
    admit(gate);
  });
}

/** A HOME for one call, plus whether we own it and must delete it after. */
export interface CliHome {
  path: string;
  ephemeral: boolean;
}

/** Isolated HOME for the CLI subprocess, seeded from GEMINI_CLI_OAUTH_CREDS
 *  with agy's container token file (~/.gemini/antigravity-cli/
 *  antigravity-oauth-token — the location agy itself uses for file-based
 *  storage in containers; see the #479 note in the header).
 *  GEMINI_CLI_LOCAL_LOGIN uses the machine's real HOME instead (dev boxes
 *  authenticate agy via the OS keyring), and that one is never ours to touch.
 *
 *  PER CALL, not once per boot, for two reasons that both bite in production:
 *   • agy REWRITES settings.json back to "{}" once it has read it, so a home
 *     shared between concurrent calls hands the second agy an empty deny-list.
 *     The grading path fans out with Promise.all, so that is the normal case,
 *     not an edge one — and it would strip the guardrail from exactly the
 *     calls built out of user-supplied study material.
 *   • a per-boot home was never deleted, so every container restart left
 *     another randomly-named directory holding the owner's OAuth token on the
 *     tmpfs, under a name no cleanup script could predict. */
export async function createCliHome(login?: GeminiCliLogin): Promise<CliHome> {
  // A stored login (gemini-cli-logins.ts) always gets an ephemeral home seeded
  // with ITS token — never the machine's own login.
  if (!login?.token && process.env.GEMINI_CLI_LOCAL_LOGIN === "1" && !process.env.GEMINI_CLI_OAUTH_CREDS?.trim()) {
    return { path: os.homedir(), ephemeral: false };
  }
  // A PRIVATE, unpredictable HOME (0700), never a fixed /tmp path. Two
  // reasons, both measured against 1.1.8:
  //  • agy loads $HOME/.gemini/config/hooks.json BEFORE authenticating and
  //    hooks run arbitrary shell commands ("Hooks run shell commands with
  //    your full permissions."), so a guessable, world-readable home is a
  //    code-execution slot into the CLI subprocess.
  //  • the owner's OAuth token lives under this home. 0600 on the file does
  //    not help when its parent directories are 0755 at a path anyone can
  //    predict (and pre-create, or symlink).
  const home = await createBlankCliHome();
  const dir = path.join(home, ".gemini", "antigravity-cli");
  // Accept the token file content verbatim, or base64-wrapped for env-var-
  // safe transport (decodeCliToken). A stored login's token was shape-checked
  // and unwrapped when it was added in Settings › „KI“.
  const token = login?.token ?? decodeCliToken(process.env.GEMINI_CLI_OAUTH_CREDS || "");
  await fs.writeFile(path.join(dir, "antigravity-oauth-token"), token, { mode: 0o600 });
  // PROD EVIDENCE (2026-07-31, first live container dispatch): shipping the
  // macOS keyring blob to the token-file path alone died with agy's
  // "authentication failed or timed out". What agy's own login writes on a
  // dev box is ~/.gemini/oauth_creds.json (classic gemini-cli convention) —
  // and the 1.1.3 keyring bypass for D-Bus-less hosts reads "file storage"
  // without documenting WHICH file (the binary carries no literal path
  // string for either candidate). So a JSON payload is mirrored to both
  // locations; the CLI ignores the one it doesn't want, and both copies sit
  // inside the same private 0700 ephemeral HOME that is deleted after the
  // call. Non-JSON payloads (keyring blobs) stay token-file-only.
  if (token.trim().startsWith("{")) {
    // JSON payloads mirror to the gemini-cli-heritage location too. NOTE the
    // provenance trap measured 2026-07-31: ~/.gemini/oauth_creds.json on the
    // dev box belongs to the CLASSIC Gemini CLI (a different OAuth client —
    // agy's runs never touch that file's mtime), so shipping it fails auth
    // in the container. agy's own live credential is the KEYRING blob
    // (non-JSON; keychain item svce "gemini" — created by the IDE era,
    // mtime-updated by every agy run), which lands in the token file below.
    await fs.writeFile(path.join(home, ".gemini", "oauth_creds.json"), token, { mode: 0o600 });
  }
  // The gemini-cli lineage resolves the ACTIVE ACCOUNT before it looks for
  // credentials (google_accounts.json, schema {"active": email, "old": []});
  // a HOME carrying credentials but no account entry may never reach the
  // credential lookup at all. Written for EVERY payload shape — the first
  // live container dispatch shipped the keyring blob WITHOUT this file and
  // died in auth. Synthesised from the subscription allowlist's first entry —
  // that IS the logged-in Google account — or, for a stored login, from the
  // account that login belongs to.
  const activeEmail = login?.token ? login.email : (process.env.GEMINI_SUBSCRIPTION_EMAILS || "").split(/[,|;]/)[0]?.trim();
  if (activeEmail) {
    await fs.writeFile(
      path.join(home, ".gemini", "google_accounts.json"),
      JSON.stringify({ active: activeEmail, old: [] }),
      { mode: 0o600 },
    );
  }
  return { path: home, ephemeral: true };
}

/** A private (0700, unpredictable) HOME with the guardrails written and NO
 *  credential in it — the shell of every ephemeral home above, and on its own
 *  the home a fresh Google login is minted into (gemini-cli-login-flow.ts).
 *  The caller deletes it. */
export async function createBlankCliHome(): Promise<string> {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "gemini-cli-home-"));
  await fs.chmod(home, 0o700);
  await fs.mkdir(path.join(home, ".gemini", "antigravity-cli"), { recursive: true, mode: 0o700 });
  await fs.mkdir(path.join(home, ".gemini", "config"), { recursive: true, mode: 0o700 });
  await writeCliGuardrails(home);
  return home;
}

/** Subprocess env: isolated HOME + NO API keys (see the file header) + the
 *  optional project pin. */
export function cliEnv(home: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, HOME: home };
  delete env.GEMINI_API_KEY;
  delete env.GOOGLE_API_KEY;
  delete env.ANTIGRAVITY_API_KEY;
  delete env.GOOGLE_APPLICATION_CREDENTIALS;
  delete env.GOOGLE_GENAI_USE_VERTEXAI;
  if (process.env.GEMINI_CLI_PROJECT?.trim()) env.GOOGLE_CLOUD_PROJECT = process.env.GEMINI_CLI_PROJECT.trim();
  return env;
}
