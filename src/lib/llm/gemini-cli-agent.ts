// The Gemini-Abo provider: runs `gemini-cli-*` steps through the Antigravity CLI (agy) on a
// Google AI subscription login. Called by gemini-retry.ts; suites: test:cli, test:cliserial.
// SECTIONS (grep "^// §"):
//   §1 Configuration and the per-account gate · §2 Spawn state, attempts and failover · §3 The dispatcher
//   §4 The own login and one spawn
import { cachedAccessPick, type AccessPickCache } from "@/lib/access/access";
import { PipelineCancelledError } from "@/lib/jobs/pipeline-cancel";
import {
  benchFailedLogin,
  geminiCliLoginPool,
  geminiCliLoginsForCall,
  type GeminiCliBuiltinSource,
  type GeminiCliLogin,
} from "./gemini-cli-logins";
import { recordGeminiCliLoginOutcome } from "./gemini-cli-logins-store";
import { holdGeminiCliLogin } from "./gemini-cli-load";
import { FAILOVER_TEXT_MAX } from "./gemini-cli-quota-text";
import {
  DEMOTION_MS, GeminiCliFloorError, demotedBases, floorFailure, floorFailures, fusedSlug, geminiCliResolvedSlug, loginKey, relayModelAtFloor,
  resolveGeminiCliSpec, tierStandIn, type GeminiCliFlashFloor,
} from "./gemini-cli-catalogue";
import { standInTurn } from "./gemini-cli-standin";
import { geminiCliModelSpec, type GeminiCliModelSpec } from "./gemini-cli-models";
import { EXT_BY_MIME, baseMime, type GeminiCliPayload } from "./gemini-cli-payload";
import {
  EFFORT_UNSUPPORTED,
  GeminiCliPromptRefusedError,
  MODEL_SELECTION_REJECTED,
  agyPromptRefusal,
  geminiCliRelayGenerate,
  runAgy,
  type AgyModelArgForm,
  type GeminiCliResult,
} from "./gemini-cli-process";
import { GeminiCliGenerationError, agyGateBusy, createCliHome, releaseCliGuardrails, withAgySessionGate, writeCliGuardrails, type CliHome } from "./gemini-cli-runtime";
import fs from "fs/promises";
import os from "os";
import path from "path";

/**
 * The Antigravity CLI (`agy`) as the SECOND provider, powered by the owner's
 * Google AI subscription instead of the pay-per-token API key. Strictly
 * personal: only accounts
 * in GEMINI_SUBSCRIPTION_EMAILS may route through here (enforced server-side
 * at dispatch, not just in the UI), because (a) SaaS traffic would burn the
 * owner's daily quota in no time and (b) the subscription licenses
 * individual use, not a backend for third parties.
 *
 * WHY ANTIGRAVITY, NOT GEMINI CLI: on 2026-06-18 Google stopped serving
 * individual accounts (free / AI Pro / AI Ultra) through the classic Gemini
 * CLI's Login-with-Google — attempting it now fails with "This client is no
 * longer supported for Gemini Code Assist for individuals". The Antigravity
 * CLI is the designated successor and keeps the same headless shape:
 * `agy -p … --output-format json`.
 *
 * Every caller flows through generateContentWithRetry (gemini-retry.ts),
 * which dispatches here for `gemini-cli-*` models and FALLS BACK to the
 * Gemini API on any failure — a run must never die on the subscription
 * provider (quota exhausted, expired token, CLI missing).
 *
 * CONTAINER AUTH: since 2026-08-25 prod serves the subscription IN-CONTAINER,
 * from a Linux-issued OAuth token (GEMINI_CLI_OAUTH_CREDS → login source
 * "token", plus the extra logins of gemini-cli-logins.ts); no relay is
 * involved. A DEV BOX uses its keychain login. The earlier finding that
 * headless container auth was impossible (upstream issue #479, three failed
 * prod iterations) is history of the original project.
 *
 * MEASURED against the real agy 1.1.8 (headless probes against an installed
 * but deliberately UNAUTHENTICATED binary — no quota spent). These four facts
 * shape the code below; please do not "tidy" them away:
 *   1. A failing run still prints a COMPLETE JSON envelope on stdout and exits
 *      1: {"status":"ERROR",…,"error":"authentication failed or timed out",…}
 *      — stderr only carries the banner. Flag/usage errors are the opposite:
 *      exit 2, stdout EMPTY, reason + usage block on stderr. So: parse stdout
 *      first, always; fall back to stderr only when there is no envelope.
 *   2. stdin decides how fast a broken login fails. With a PIPE agy detects a
 *      non-interactive session and gives up in ~0.8s ("Error: authentication
 *      required. Run 'agy' to log in, then retry."). With /dev/null — which is
 *      what Node's stdio "ignore" hands it, a character device — it mistakes
 *      that for a terminal, prints an OAuth URL and blocks a HARD-CODED 60s
 *      that NO flag shortens (identical ~60.7s at --print-timeout 1s/5s/90s
 *      and the 5m default).
 *   3. cwd becomes the agent's workspace root (log line
 *      `workspaceDirs=[<cwd>]`), and $HOME is where agy reads settings.json
 *      and config/hooks.json — hooks run shell commands and are loaded BEFORE
 *      auth. Both directories must therefore be private and unpredictable,
 *      never a shared, guessable path under /tmp.
 *   4. --print-timeout is a Go duration and REQUIRES a unit: "30m" is fine,
 *      a bare "1800" aborts the whole call with exit 2.
 * MODEL CATALOGUE — read from `agy models` on an authenticated machine. It is
 * fetched from Google after login, so no model id exists anywhere in the
 * binary and it cannot be re-derived offline. As of 2026-08-26:
 *   gemini-3.7-flash-high | -medium | -low   ← newest
 *   gemini-3.6-flash-high | -medium | -low
 *   gemini-3.5-flash-high | -medium | -low
 *   gemini-3.1-pro-high   | -low            ← the Pro tier stops at 3.1
 *   (also claude-sonnet-4-6, claude-opus-4-6-thinking, gpt-oss-120b-medium)
 * There is NO gemini-3.6-pro-*, which is exactly what this file used to offer:
 * every Pro call would have been rejected and silently served by the metered
 * API — the one outcome this provider exists to prevent. The split spelling
 * (`--model gemini-3.6-flash --effort high`) is PROVEN to work; the fused id is
 * the spelling `agy models` prints. Both stay live — see geminiCliModelSpec.
 * The reasoning level is NOT part of that selection: every call runs at
 * GEMINI_CLI_EFFORT ("high"), whatever the stored id says.
 *
 * That list is also WHY the picker's ids float. There is no `-latest` alias in
 * it — Google ships a new version as a new concrete id — so a pinned entry in
 * GEMINI_CLI_MODELS silently keeps serving the old model: `3.6 Flash` stayed
 * selected, and generating, for weeks after 3.7 Flash had shipped, with
 * nothing anywhere to say so. resolveGeminiCliSpec closes that by READING the
 * catalogue (cached, gated, fallback-pinned) instead of trusting a constant.
 *
 * CREDITS — two separate meters, and only one of them is free. The plan quota
 * pays for calls; purchasable Google One "AI credits" are spent ONLY as overage
 * once that quota is gone ("Use your AI credits for model calls once your
 * plan's quota runs out"), gated by the CLI's own "Use G1 Credits" setting.
 * We found no documented settings key to pin that off from here and will not
 * guess one: an unrecognised key risks agy discarding the whole settings file
 * and the tool deny-list with it. Residual risk, accepted knowingly — if the
 * owner buys credits AND enables that setting, a quota-exhausted server call
 * could spend real money. The default is a zero balance with the setting off.
 *
 * IMPORTANT: the subprocess env must NEVER carry GEMINI_API_KEY /
 * GOOGLE_API_KEY / ANTIGRAVITY_API_KEY. The CLI prefers an API key over
 * cached OAuth, which would silently turn "subscription" calls into
 * per-token billing — the ANTHROPIC_API_KEY trap, other vendor.
 */

// §1 Configuration and the per-account gate

/** Token present (prod) or explicitly using the machine's local `agy` login
 *  (dev, keyring-backed). Without either, dispatch falls back to the API
 *  before ever spawning the CLI. */
export function geminiCliConfigured(): boolean {
  return !!process.env.GEMINI_CLI_OAUTH_CREDS?.trim() || process.env.GEMINI_CLI_LOCAL_LOGIN === "1" || geminiCliRelayConfigured();
}

/** Owner's-Mac RELAY (see geminiCliGenerate): both halves must be set — a URL
 *  without a shared secret would be an unauthenticated door to the CLI. */
export function geminiCliRelayConfigured(): boolean {
  return !!process.env.GEMINI_CLI_RELAY_URL?.trim() && !!process.env.GEMINI_CLI_RELAY_SECRET?.trim();
}

// userId → allowed, cached briefly: the gate sits on every pipeline step and
// must not add a DB lookup per LLM call within one run.
const allowCache: AccessPickCache = new Map();
const ALLOW_CACHE_TTL_MS = 60_000;

/** Is there ANY login this process can dispatch on — its own, or a stored
 *  token login added in Settings › „KI“ (gemini-cli-logins.ts)? */
async function geminiCliAvailable(): Promise<boolean> {
  return geminiCliConfigured() || (await geminiCliLoginPool(false)).length > 0;
}

/** How the deployment's own login is wired — the admin panel's label for it.
 *  Same precedence as dispatch: a token beats the keychain (createCliHome),
 *  and either beats the relay (geminiCliOwnLoginGenerate). */
export function geminiCliBuiltinSource(): { configured: boolean; source: GeminiCliBuiltinSource } {
  if (process.env.GEMINI_CLI_OAUTH_CREDS?.trim()) return { configured: true, source: "token" };
  if (process.env.GEMINI_CLI_LOCAL_LOGIN === "1") return { configured: true, source: "keychain" };
  if (geminiCliRelayConfigured()) return { configured: true, source: "relay" };
  return { configured: false, source: null };
}

export async function geminiCliAllowedForUser(userId: string | null | undefined): Promise<boolean> {
  if (!userId || !(await geminiCliAvailable())) return false;
  // access.subscriptionProvider, NOT access.selfModels: the "own models"
  // grant says an account may CHOOSE its models, it does not say the owner's
  // personal subscription is one of the choices. Gating on selfModels let any
  // SaaS user granted that toggle spend the owner's Google AI Pro quota at
  // zero credits (AGENTS.md rule 2). One predicate, resolved in access.ts.
  // A failed lookup is never cached: it gets the last answer read, else false for this call alone — one blip no longer
  // refuses his Abo for a minute while subscriptionOnly stays true (bug sweep 2026-11-26).
  return cachedAccessPick(allowCache, userId, (a) => a.subscriptionProvider, ALLOW_CACHE_TTL_MS);
}

// §2 Spawn state, attempts and failover

/** The form that last worked, remembered for the process lifetime so the probe
 *  costs at most one extra handshake per deploy. Not treated as gospel: the
 *  loop below still tries the other form if the remembered one stops working
 *  (Google renaming ids should not need a redeploy). "bare" is deliberately
 *  never remembered — it is a property of ONE model's catalogue entry, not of
 *  the server's spelling, so caching it would strip the effort off every other
 *  model's call for the rest of the process. */
let acceptedArgForm: Exclude<AgyModelArgForm, "bare"> | null = null;

/** One attempt, as the dispatcher announces it. */
export interface GeminiCliAttempt {
  /** The fused selection agy is about to be given — for a floating alias, the
   *  catalogue's answer. */
  selection: string;
  /** The Google account the attempt runs on — null while the deployment's own
   *  login is the only one, so a single-login deployment reads as before. */
  login: string | null;
}

export interface GeminiCliGenerateOptions {
  /** Called as each login is tried, before it queues for the session gate — the
   *  dispatcher's progress line. A failover calls it again for the next login. */
  onAttempt?: (attempt: GeminiCliAttempt) => void;
  /** The call found its login's gate busy and is queued behind another session
   *  on the same account — the "waiting" state the task queue shows. The login
   *  is null while the deployment's own login is the only one. */
  onQueued?: (login: string | null) => void;
  /** The call holds its gate and agy is being spawned — the moment a queued
   *  call is running again. Called once per login attempt. */
  onStarted?: (login: string | null) => void;
  /** Try this login LAST: the dispatcher's fresh-session retry passes the login
   *  whose session just timed out (GeminiCliGenerationError.loginId). */
  avoidLogin?: string;
  /** The app account the call runs for — it decides WHICH pool (its own
   *  reserved logins, or the shared pool; gemini-cli-logins.ts). */
  userId?: string | null;
  /** agy's --print-timeout and the backstop, in minutes, per spawn (runAgy).
   *  Only the team engine passes it — its task deadline; absent = 30. */
  timeoutMin?: number;
  /** The team's flash floor as the dispatcher applied it (flashFloorFor): no
   *  base below it, no demotion, no ladder. Absent = v1, unchanged. */
  flashFloor?: GeminiCliFlashFloor | null;
}

/** The gate hooks as the spawn path sees them — the login already resolved. */
interface GateHooks {
  onQueued?: () => void;
  onStarted?: () => void;
}

/** A login attempt whose agy runs added up to at least this before failing is
 *  NOT handed to the next login. Cloud Run caps the whole request at 60 min and
 *  one generation's backstop alone is 30, so a second long attempt can take the
 *  whole run down with it. The failures failover exists for — quota, rate
 *  limits, a stale or wrong token — come back in SECONDS. */
const FAILOVER_MAX_RUN_MS = 5 * 60_000;

/** A failure of the model or its login: not a user stop, a refused prompt or a timeout (the ladder and the stand-in). */
const modelFailureOf = (err: unknown): boolean =>
  !(err instanceof PipelineCancelledError || err instanceof GeminiCliPromptRefusedError) && !/timed out/i.test(err instanceof Error ? err.message : String(err));

/** Should a failed attempt move on to the next login? Judged by how long agy
 *  RAN, not by the message: agy's own auth failure literally reads
 *  "authentication failed or timed out", so a timeout regex would have kept
 *  exactly the broken-token case from failing over. The one phrase trusted is
 *  our own backstops' ("timed out after N min"). A user stop never moves on. */
function failoverWorthy(err: unknown): boolean {
  if (err instanceof PipelineCancelledError) return false;
  const msg = err instanceof Error ? err.message : String(err);
  if (/timed out after \d+ min/i.test(msg)) return false;
  return !(err instanceof GeminiCliGenerationError && (err.ranMs ?? 0) >= FAILOVER_MAX_RUN_MS);
}

// §3 The dispatcher

/**
 * One-shot generation via the Antigravity CLI in headless JSON mode. The
 * system instruction travels inside the prompt (headless agy has no separate
 * system slot). Tools that would need approval are soft-denied by agy in
 * headless mode — irrelevant here, plain generation needs none, and we keep it
 * that way (no --dangerously-skip-permissions).
 *
 * The model selection is tried in both spellings agy accepts, second one only
 * if the first is rejected as a MODEL/EFFORT error: that check runs after
 * authentication but before the conversation is created, so a rejected form
 * costs one handshake and ZERO subscription quota. The winner is remembered
 * process-wide. A rejection that names the EFFORT rather than the model buys
 * one last attempt without --effort (EFFORT_UNSUPPORTED) instead of a second
 * spelling, so a model with no `high` tier still runs here and not on the
 * metered API.
 *
 * MORE THAN ONE LOGIN (gemini-cli-logins.ts): the call runs on the login the
 * rotation puts first — its module's turn, or between modules the login whose
 * turn is next — and a login that fails FAST hands the call to the next one
 * and is benched, so the rest of the run does not re-pay its handshake. Not
 * after a long run and never on a user stop (failoverWorthy). With the
 * deployment's own login alone this is exactly the one path it always was.
 */
export async function geminiCliGenerate(
  model: string,
  payload: GeminiCliPayload,
  throwIfCancelled?: () => Promise<void>,
  opts?: GeminiCliGenerateOptions,
): Promise<GeminiCliResult> {
  const { order, labelled, release } = await geminiCliLoginsForCall(geminiCliConfigured(), { userId: opts?.userId, avoidId: opts?.avoidLogin });
  const hooksFor = (login: string | null): GateHooks => ({
    onQueued: opts?.onQueued ? () => opts.onQueued?.(login) : undefined,
    onStarted: opts?.onStarted ? () => opts.onStarted?.(login) : undefined,
  });
  // An account whose pool is EMPTY — the server login reserved for someone
  // else or removed in Settings, and no shared or own login left — must not
  // quietly borrow another account's subscription. The dispatcher turns this
  // into the API fallback, or the subscriptionOnly failure, with the reason named.
  if (order.length === 0) {
    throw new GeminiCliGenerationError("no Gemini-Abo login is available to this account — every login is reserved for another account, paused, or removed in Settings");
  }
  const floor = opts?.flashFloor ?? null;
  if (!labelled) {
    if (opts?.onAttempt) opts.onAttempt({ selection: await geminiCliResolvedSlug(model, floor), login: null });
    return geminiCliOwnLoginGenerate(model, payload, throwIfCancelled, hooksFor(null), opts?.timeoutMin, floor);
  }

  const failures: string[] = [];
  /** Every failure so far was a floored model failure (none of a login's own). */
  let floorOnly = true;
  for (let i = 0; i < order.length; i++) {
    const login = order[i];
    // [P9i2, O3] Counted on its login while it runs (gemini-cli-load.ts).
    const hold = i ? holdGeminiCliLogin(login.id) : release;
    try {
      if (opts?.onAttempt) {
        const selection = login.token === null
          ? await geminiCliResolvedSlug(model, floor)
          : fusedSlug(await resolveGeminiCliSpec(model, login, floor));
        opts.onAttempt({ selection, login: login.email });
      }
      const res = login.token === null
        ? await geminiCliOwnLoginGenerate(model, payload, throwIfCancelled, hooksFor(login.email), opts?.timeoutMin, floor)
        : await geminiCliSpawn(model, payload, throwIfCancelled, login, hooksFor(login.email), opts?.timeoutMin, floor);
      void recordGeminiCliLoginOutcome(login, null);
      return { ...res, login: login.email };
    } catch (err) {
      // Neither is the login's fault: no outcome recorded, nothing benched, no next login.
      if (err instanceof PipelineCancelledError || err instanceof GeminiCliPromptRefusedError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      void recordGeminiCliLoginOutcome(login, msg);
      if (err instanceof GeminiCliGenerationError) err.loginId = login.id;
      if (!failoverWorthy(err)) throw err;
      // [P9i2, K1/O1] 2+ logins: a quota text benches it to its reset (loginQuotaBenchUntil).
      benchFailedLogin(login.id, msg, order.length);
      failures.push(`${login.email}: ${msg.slice(0, 160)}`);
      floorOnly &&= err instanceof GeminiCliFloorError;
      const next = order[i + 1];
      if (!next) {
        // Every login refused. One message naming each, so the run's error —
        // and subscriptionOnly's "Grund:" — says which account said what. A
        // floored model failure on each is the floor's failure, not a quota wait
        // by itself: its reasons lead (floorFailures), so agy's own quota does.
        const all = floorOnly && floor
          ? floorFailures(failures, floor)
          : new GeminiCliGenerationError(`every Gemini-Abo login failed — ${failures.join(" | ")}`.slice(0, FAILOVER_TEXT_MAX));
        all.loginId = login.id;
        throw all;
      }
      console.warn(`[GeminiCLI] login ${login.email} failed (${msg.slice(0, 200)}) — handing the call to ${next.email}`);
    } finally {
      hold();
    }
  }
  // Unreachable: a labelled pool holds at least one login.
  throw new GeminiCliGenerationError("no Gemini-Abo login to dispatch on");
}

// §4 The own login and one spawn

/** The deployment's own login: the two ways this process has always reached
 *  the subscription. */
async function geminiCliOwnLoginGenerate(model: string, payload: GeminiCliPayload, throwIfCancelled?: () => Promise<void>, hooks?: GateHooks, timeoutMin?: number, floor: GeminiCliFlashFloor | null = null): Promise<GeminiCliResult> {
  // Two ways to reach the subscription, tried in this order:
  //
  //  1. Spawn agy HERE. Possible with a keychain login (dev machine, relay) or
  //     with a Linux token file in GEMINI_CLI_OAUTH_CREDS (containers). Cheapest
  //     and dependency-free — no hop, nothing external to be awake.
  //  2. Ship it to a relay (owner's Mac / the abo-relay VM), which owns a real
  //     login. Container auth was long believed impossible (#479); it is not —
  //     agy 1.1.9 authenticates fine on headless Linux from a token file — but
  //     that token can go stale, and then the relay still gets the run home.
  //     Inert since both relay hosts died on 2026-08-25: GEMINI_CLI_RELAY_URL
  //     is empty in prod (provider doc §3); the path stays as the
  //     re-provisioning option.
  //
  // Whatever both refuse ends up throwing, and gemini-retry.ts turns that into
  // the paid-API fallback. LOCAL_LOGIN forces path 1 outright, so the personal
  // instance and the relay process itself can never loop a call back to
  // themselves.
  const localLogin = process.env.GEMINI_CLI_LOCAL_LOGIN === "1";
  const canSpawn = localLogin || !!process.env.GEMINI_CLI_OAUTH_CREDS?.trim();
  const canRelay = geminiCliRelayConfigured() && !localLogin;

  if (canSpawn) {
    try {
      return await geminiCliSpawn(model, payload, throwIfCancelled, undefined, hooks, timeoutMin, floor);
    } catch (err) {
      // A user stop is not a provider failure — never spend the relay on it; nor a
      // prompt no command line takes, the relay's included.
      if (!canRelay || err instanceof PipelineCancelledError || err instanceof GeminiCliPromptRefusedError) throw err;
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[GeminiCLI] local agy failed (${msg.slice(0, 200)}) — trying the relay`);
    }
  }
  await throwIfCancelled?.();
  return geminiCliRelayGenerate(relayModelAtFloor(model, floor), payload);
}

/** Opens EVERY prompt agy is given. The shell is off in these sessions — the
 *  deny-list names run_command and headless mode soft-denies the rest (see
 *  writeCliGuardrails) — and it stays off: the prompts carry uploaded study
 *  material, and the home holds the login's token. But a model that reaches
 *  for it anyway gets nothing back: measured in prod 2026-09-23, the
 *  catalogue's newest gemini-3.8-flash asked for the "command" permission
 *  mid-generation, agy auto-denied it and returned an EMPTY response, twice —
 *  so the ladder served 3.6 and benched 3.8. 3.6 did it once too
 *  (Themen-Scan). Saying so up front costs one line per call. One line, so a
 *  prompt's first line is this note (test:clilogins pins it). */
export const NO_SHELL_NOTE =
  "HEADLESS TEXT TASK — NO SHELL: running commands, scripts or code is switched off in this session, and a blocked attempt ends the task with no answer at all. Do not try it; do any counting, calculating or checking in your own reasoning. Everything you need is in this message (and in any attached files). Write your answer directly, in the format the task asks for.";

/** agy's prompt for a payload's text — attachment refs aside — the ONE argument
 *  AGY_ARG_MAX_BYTES caps (team composers size their pages against it). */
export function agyPromptOf(payload: Pick<GeminiCliPayload, "systemInstruction" | "prompt">): string {
  const task = payload.systemInstruction
    ? `SYSTEM INSTRUCTIONS (follow these for the whole task):\n${payload.systemInstruction}\n\n---\n\n${payload.prompt}`
    : payload.prompt;
  return `${NO_SHELL_NOTE}\n\n${task}`;
}

/** Path 1: run agy in this process's own environment. */
async function geminiCliSpawn(model: string, payload: GeminiCliPayload, throwIfCancelled?: () => Promise<void>, login?: GeminiCliLogin, hooks?: GateHooks, timeoutMin?: number, floor: GeminiCliFlashFloor | null = null): Promise<GeminiCliResult> {
  // Resolved HERE, on the machine that owns the login — the only place that
  // can ask what the catalogue holds. A relay therefore resolves it itself
  // (the alias id is what travels over the wire), so a relay box on a newer
  // checkout keeps serving the newest model without prod redeploying.
  const resolved = await resolveGeminiCliSpec(model, login, floor);
  // The offline meaning of the same id — for a floating alias, its pinned
  // fallback base. The LADDER below retries on this when the catalogue's
  // newest fails: "latest" must never be WORSE than the pinned id it
  // replaced (measured in prod: a listed model the account cannot serve dies
  // with agy status "CANCELED" — see demotedBases).
  const pinned = geminiCliModelSpec(model);
  // Fresh, empty workspace for EVERY call — see the cwd note in runAgy.
  // realpath is NOT cosmetic: on macOS os.tmpdir() yields /var/folders/…,
  // where /var is a symlink to /private/var. agy resolves the attachment to
  // its real path, so a read_file(/var/folders/…) allow-rule never matches
  // and the read is auto-denied (empty response, whole step falls back to the
  // paid API). Resolving here makes the rule and agy's view the same string.
  const workDir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "gemini-cli-run-")));
  // Attachment files need an explicit read_file allow-rule (headless
  // soft-denies the read otherwise — see writeCliGuardrails).
  const attachmentPaths = payload.attachments.map((a, i) => path.join(workDir, `att-${i + 1}${EXT_BY_MIME[baseMime(a.mimeType)] ?? ".bin"}`));
  let created: CliHome | null = null;
  /** How long agy actually ran for this call, gate queueing excluded (see
   *  GeminiCliGenerationError.ranMs). */
  let ranMs = 0;

  try {
    created = await createCliHome(login);
    const home = created.path;
    let prompt = agyPromptOf(payload);

    if (payload.attachments.length) {
      // Only reachable with GEMINI_CLI_ALLOW_ATTACHMENTS=1 — toGeminiCliPayload
      // otherwise hands attachment requests back to the API (see the note
      // there). The files land in the workspace root, so no --add-dir is
      // needed; whether the model actually reads them is still its own call.
      const refs: string[] = [];
      for (let i = 0; i < payload.attachments.length; i++) {
        await fs.writeFile(attachmentPaths[i], Buffer.from(payload.attachments[i].data, "base64"));
        refs.push(`@${attachmentPaths[i]}`);
      }
      // @refs at the end; the [Attached file: att-N.ext] markers inside the
      // prompt tie each file back to the text that describes it.
      //
      // The completeness demand is kept from the removed Claude path. Measured: agy DOES
      // reach the last page of a 30-page PDF unprompted (codes hidden on pages
      // 1/15/30 were all found, with correct page numbers) — but that probe
      // asked for "all codes", whereas a blueprint prompt only asks for a
      // learning map and gives the model no reason to page to the end. Cheap
      // insurance against a silently half-read lecture, which would degrade
      // every downstream quiz with nothing anywhere to signal it.
      prompt +=
        `\n\nAttached files (referenced above by name): ${refs.join(" ")}` +
        `\n\nRead the attached file(s) COMPLETELY before answering — every page, in order,` +
        ` to the very last one. Study diagrams, figures, tables and formulas that appear as` +
        ` images, not just the text. Never answer from a partial reading.`;
    }

    // Checked on the finished prompt, before any gate or spawn: past the argv cap
    // `spawn` throws E2BIG on Linux, and the ladder and every login would retry
    // the same bytes.
    const refusal = agyPromptRefusal(prompt);
    if (refusal) throw refusal;

    // This login's gate (see withAgySessionGate), sessionsPerLogin() wide: the
    // deployment's own login and every stored one queue separately.
    const gateKey = loginKey(login);
    let gateReported = false;

    /** The spelling-retry loop for ONE (base, effort) selection. */
    const runWithSpec = async (spec: GeminiCliModelSpec): Promise<GeminiCliResult> => {
      const forms: AgyModelArgForm[] = acceptedArgForm === "fused" ? ["fused", "split"] : ["split", "fused"];
      let lastErr: unknown;
      for (let i = 0; i < forms.length; i++) {
        const form = forms[i];
        try {
          // Before EVERY spawn, not just the first: agy up to 1.1.x wiped
          // settings.json once it had read it, so the retry below would otherwise
          // start with an empty deny-list. Best effort — a failed write costs
          // defence in depth, not the call.
          // The write and the spawn sit INSIDE the same gate slot: agy reads
          // settings.json at startup. A sibling slot on the same real home only
          // adds or removes its OWN rule, under the writer's lock.
          const attempt = async () => {
            // Checked the moment this call ACQUIRES a slot: with sessions gated
            // per login, a fan-out spends most of its life queued here, and
            // this is what lets a stop land within the in-flight calls instead
            // of after the whole fan-out (the grading stop took 4+ minutes
            // before this existed).
            await throwIfCancelled?.();
            if (!gateReported) {
              gateReported = true;
              hooks?.onStarted?.();
            }
            await writeCliGuardrails(home, attachmentPaths).catch((err) =>
              console.warn("[GeminiCLI] could not refresh CLI guardrails:", err instanceof Error ? err.message : err));
            const started = Date.now();
            try {
              return await runAgy(form, spec, prompt, home, workDir, timeoutMin);
            } finally {
              ranMs += Date.now() - started;
            }
          };
          // EVERY spawn goes through the login's session gate — concurrent
          // sessions on one subscription account got parked forever in prod (see
          // withAgySessionGate). The runAgy timeout is armed inside the slot,
          // so a queued call does not burn its budget while waiting. A call
          // that will queue says so first, so the task queue can show it.
          // [P9h3] Wider than 1, a call with attachments starts ≥ 1 s after the
          // login's previous one (ATTACHMENT_START_SPACING_MS: run 8's reader:2).
          if (!gateReported && agyGateBusy(gateKey)) hooks?.onQueued?.();
          const res = await withAgySessionGate(gateKey, attempt, attachmentPaths.length > 0);
          if (form !== "bare") acceptedArgForm = form;
          return { ...res, servedModel: form === "bare" || !spec.effort ? spec.base : `${spec.base}-${spec.effort}` };
        } catch (err) {
          lastErr = err;
          const msg = err instanceof Error ? err.message : String(err);
          if (!MODEL_SELECTION_REJECTED.test(msg)) throw err;
          // agy rejected the EFFORT, not the model: this model's catalogue entry
          // has no `high`. The other spelling would be refused the same way, so
          // drop it and spend the remaining attempt on the bare id — the model
          // then runs at its own default depth, still on the subscription.
          if (EFFORT_UNSUPPORTED.test(msg) && !forms.includes("bare")) {
            console.warn(`[GeminiCLI] ${spec.base} does not offer effort "${spec.effort}" (${msg}) — retrying once without --effort`);
            forms.splice(i + 1, forms.length, "bare");
          } else if (i < forms.length - 1) {
            // Worth a warning: agy answers a rejected selection with its own
            // catalogue, so this line names the ids the server actually serves —
            // the fastest way to spot Google renaming one under us.
            console.warn(`[GeminiCLI] "${form}" model form rejected (${msg}) — retrying once as "${forms[i + 1]}"`);
          }
          if (i === forms.length - 1) throw err;
        }
      }
      throw lastErr;
    };

    // THE LADDER: catalogue's newest first; if it fails, once more on the
    // pinned base — still the subscription, never the paid API. "Latest" may
    // be stale for a cooldown (demotedBases), but it must never be BROKEN
    // where the pinned id would have worked. Not on a timeout (the 30-min
    // budget is already spent, and a second wait would blow the request), a user
    // stop or a refused prompt (neither is a model problem). Under the
    // team's flash floor there is no rung below: the call fails as itself and
    // its caller retries it (GeminiCliFloorError); nothing is demoted.
    try {
      return await runWithSpec(resolved);
    } catch (first) {
      const who = login?.token ? ` for ${login.email}` : "";
      const key = loginKey(login);
      // [owner, 2026-11-06] A Flash or Argon out of quota hands the call to this login's stand-in
      // (gemini-cli-standin.ts); the floor and the ladder see what failed last.
      const turn = await standInTurn(first, resolved, key, who, (s) => tierStandIn(s, login, floor), runWithSpec, modelFailureOf);
      if ("res" in turn) return turn.res;
      const { err, failed } = turn;
      const msg = err instanceof Error ? err.message : String(err);
      const modelFailure = modelFailureOf(err);
      if (floor && modelFailure) {
        console.warn(`[GeminiCLI] ${failed.base} failed${who} (${msg.slice(0, 200)}) — no retry below the flash floor ${floor}, nothing demoted`);
        throw floorFailure(failed.base, floor, msg);
      }
      // The base the call runs without a stand-in: the pinned one itself never ladders.
      const listed = resolved.standIn ?? resolved.base;
      const canLadder = listed !== pinned.base && modelFailure;
      if (!canLadder) throw err;
      console.warn(`[GeminiCLI] ${failed.base} failed${who} (${msg.slice(0, 200)}) — retrying on the pinned ${pinned.base}`);
      const res = await runWithSpec(pinned);
      // Demoted for THIS login only: what one account's token cannot serve says
      // nothing about another's. The listed base, never a stand-in.
      const demoted = demotedBases.get(key) ?? new Map<string, number>();
      demoted.set(listed, Date.now() + DEMOTION_MS);
      demotedBases.set(key, demoted);
      console.warn(`[GeminiCLI] ${listed} is listed but not servable${who} — demoted for ${DEMOTION_MS / 60000} min, ${res.servedModel} served this call`);
      return res;
    }
  } catch (err) {
    if (err instanceof GeminiCliGenerationError) err.ranMs = ranMs;
    throw err;
  } finally {
    // The real home's read_file rules leave BEFORE their files do: a sibling
    // session's agy may read settings.json at any moment (releaseCliGuardrails).
    if (created && !created.ephemeral) {
      await releaseCliGuardrails(created.path, attachmentPaths).catch((err) =>
        console.warn("[GeminiCLI] could not release CLI guardrails:", err instanceof Error ? err.message : err));
    }
    fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    // Only ever our own mkdtemp home — the local-login path hands back the
    // developer's real HOME, which must survive the call.
    if (created?.ephemeral) fs.rm(created.path, { recursive: true, force: true }).catch(() => {});
  }
}
