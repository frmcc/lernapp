// Gemini-Abo catalogue: `agy models` per login, the newest base a floating alias resolves to, the
// per-login demotion of a listed but unservable base, the team's opt-in flash floor, and the Flash
// stand-in while a login's Flash quota is out (gemini-cli-standin.ts).
// Suites: test:catalogue, test:clilogins, test:teamlanes, test:cliargon.
import { spawn } from "child_process";
import fs from "fs/promises";
import { BUILTIN_LOGIN_ID, type GeminiCliLogin } from "./gemini-cli-logins";
import {
  GEMINI_CLI_ARGON_EFFORT, GEMINI_CLI_EFFORT, LEGACY_MODEL_ALIASES, geminiCliModelSpec, geminiCliTier, isFloatingAlias, isGeminiCliModel,
  type GeminiCliModelSpec, type GeminiCliTier,
} from "./gemini-cli-models";
import { isExactAboModel } from "./gemini-cli-exact";
import { GeminiCliGenerationError, cliEnv, createCliHome, withAgySessionGate, type CliHome } from "./gemini-cli-runtime";
import { STANDIN_PINNED_BASE, standInSpec, type StandInBases } from "./gemini-cli-standin";

// ── The catalogue: what "latest" means today ─────────────────────────────────

/** `agy models` output is `<id>\t<Label>` per line. Only the Gemini families
 *  concern us; the catalogue also carries claude-* and gpt-oss-* entries the
 *  picker deliberately does not offer. Argon ([owner, 2026-11-06]) is a tier
 *  of its own: `gemini-cli-argon-latest` and the stand-ins resolve to it. */
const CATALOGUE_ID_RE = /^gemini-(\d+(?:\.\d+)?)-(flash|pro|argon)(?:-(low|medium|high))?$/;

/** How long a read catalogue is trusted. Google adds a model every few weeks,
 *  so a few hours of staleness costs nothing and this keeps `agy models` off
 *  the hot path of a pipeline that makes five calls in a row. */
const CATALOGUE_TTL_MS = 6 * 60 * 60 * 1000;
/** A FAILED read is cached far more briefly — an unauthenticated box should
 *  recover on its own once the token is refreshed, but must not spawn agy per
 *  LLM call in the meantime. */
const CATALOGUE_FAILURE_TTL_MS = 10 * 60 * 1000;
/** `agy models` is one HTTPS round trip after auth; anything slower than this
 *  is a hung CLI, and the pinned fallback is a better answer than a stalled
 *  generation. */
const CATALOGUE_TIMEOUT_MS = 30_000;

/** Keyed by login (BUILTIN_LOGIN_ID for the deployment's own): each account's
 *  catalogue — like what it can actually serve — is its own. */
const catalogueCache = new Map<string, { at: number; ids: string[] | null }>();
/** The in-flight read, so a fan-out shares ONE `agy models` spawn. Without it
 *  the assignment below only lands after its own await, so every concurrent
 *  caller still saw `catalogueCache === null` and started its own read — and
 *  since readCatalogue takes the agy session gate, five co-examiners issued
 *  together produced five serialised catalogue spawns (measured ~10.7 s and
 *  five ephemeral CLI homes seeded with the owner's OAuth token) before the
 *  first generation began. */
const catalogueInFlight = new Map<string, Promise<string[] | null>>();

/** Newest bases the LADDER has proven un-servable (base → retry-after epoch
 *  ms). Being listed by `agy models` is not being SERVABLE: measured in prod
 *  2026-08-27, the catalogue offered gemini-3.7-flash while every generation
 *  on it died in seconds with agy status "CANCELED" — same token, same agy
 *  1.1.21 that serves 3.1-pro fine, and the identical call works on the dev
 *  box's keychain login. Some server-side entitlement the container's stored
 *  token lacks. So when the newest model fails and the pinned base then
 *  serves, the newest is benched for a cooldown instead of burning a failed
 *  handshake (~seconds + quota) on every single call. Expiry re-probes
 *  automatically — the day the account can serve it, it comes back by itself. */
export const demotedBases = new Map<string, Map<string, number>>();
export const DEMOTION_MS = 30 * 60 * 1000;

/** The catalogue / demotion key of a login (login → base → retry-after for
 *  demotedBases). The deployment's own login keeps one key, as before. */
export const loginKey = (login?: GeminiCliLogin): string => login?.id ?? BUILTIN_LOGIN_ID;

// ── The flash floor: the team's lower bound ──────────────────────────────────

/** The lowest Abo flash base a call may serve, as agy names it (`gemini-3.8-flash`). */
export type GeminiCliFlashFloor = `gemini-${number}-flash`;

/** [major, minor] of a flash base; null for a pro base or a base nobody can order (an env pin). */
function flashVersion(base: string): [number, number] | null {
  const m = /^gemini-(\d+)(?:\.(\d+))?-flash$/.exec(base);
  return m ? [Number(m[1]), Number(m[2] ?? 0)] : null;
}

/** An older flash than the floor? Compared per part, so a 3.10 is newer than a 3.8. */
export function belowFlashFloor(base: string, floor: GeminiCliFlashFloor): boolean {
  const v = flashVersion(base);
  const f = flashVersion(floor);
  if (!f) throw new Error(`flashFloor "${floor}" is not a flash base`);
  return !!v && (v[0] - f[0] || v[1] - f[1]) < 0;
}

/**
 * The floor one call runs under. The option (`src/lib/llm/gemini-retry.ts ›
 * generateContentWithRetry`'s `flashFloor`, passed only by the team engine) binds a FLASH- or
 * ARGON-tier Abo id ([owner, 2026-11-06]: a team role may run Argon — it keeps the team's no
 * ladder, no demotion, no API, and its Flash stand-in never drops below the floor) — a pro id, the
 * API and Muse dispatch as without it. Null: no floor, which is the v1 and ladder path, byte-identical.
 * [owner, 2026-11-19] A catalogue pick (gemini-cli-exact.ts) is bound whatever it names: a team role
 * set to one never falls back to the API, its failure goes to the queue; only a Flash base below
 * the floor is raised (`atFloor`), every other pick runs as listed.
 */
export function flashFloorFor(model: string, floor: GeminiCliFlashFloor | null | undefined): GeminiCliFlashFloor | null {
  if (!floor || !isGeminiCliModel(model)) return null;
  if (!flashVersion(floor)) throw new Error(`flashFloor "${floor}" is not a flash base`);
  if (isExactAboModel(model)) return floor;
  return geminiCliTier(LEGACY_MODEL_ALIASES[model] ?? model) === "pro" ? null : floor;
}

/** A spec under the floor: an older flash base — a pick, an env pin, the catalogue's newest — is
 *  raised to the floor, and the raise is logged. */
function atFloor(spec: GeminiCliModelSpec, floor: GeminiCliFlashFloor | null, what: string): GeminiCliModelSpec {
  if (!floor || !belowFlashFloor(spec.base, floor)) return spec;
  console.warn(`[GeminiCLI] ${what} → ${floor} (raised from ${spec.base}: below the flash floor)`);
  return { ...spec, base: floor };
}

/** The id a relay is sent under a floor. A relay resolves aliases itself and would ladder to its
 *  pinned base, so it gets the floor's concrete id unless the pick is a concrete flash at or above it. */
export function relayModelAtFloor(model: string, floor: GeminiCliFlashFloor | null): string {
  const id = LEGACY_MODEL_ALIASES[model] ?? model;
  if (!floor || geminiCliTier(id) !== "flash") return model;
  return isFloatingAlias(id) || belowFlashFloor(geminiCliModelSpec(id).base, floor) ? floor.replace(/^gemini-/, "gemini-cli-") : model;
}

/**
 * A floored call's failure (anything but a timeout or a stop): thrown where v1 would ladder to
 * the pinned base, so the caller — the team queue — retries the call with its backoff
 * (`src/lib/concepts/concept-team-policy.ts › classifyFailure` reads the reason: a server error is
 * transient, a quota stays a quota wait). When a failover's every login failed this way, the
 * dispatcher throws one of these naming each, not „every Gemini-Abo login failed“ (a quota wait).
 * Built by `floorFailure` / `floorFailures`, reason first.
 */
export class GeminiCliFloorError extends GeminiCliGenerationError {
  constructor(message: string) {
    super(message);
    this.name = "GeminiCliFloorError";
  }
}
/** One floored call's failure: agy's reason FIRST, the floor after it — `subscriptionOnly` keeps 200 characters
 *  of a reason, and a quota there must stay a quota wait, never a transient retry (P9f review, P9F-COR-5). */
export function floorFailure(base: string, floor: GeminiCliFlashFloor, reason: string): GeminiCliFloorError {
  return new GeminiCliFloorError(`${reason.slice(0, 300)} [${base} under the flash floor ${floor}: no retry below]`);
}
/** A failover's, every login failed under the floor: each login's line („<email>: <reason>“) first, in order. */
export function floorFailures(lines: readonly string[], floor: GeminiCliFlashFloor): GeminiCliFloorError {
  return new GeminiCliFloorError(`${lines.join(" | ").slice(0, 640)} [every login failed under the flash floor ${floor}]`);
}

/** Run `agy models` and return the raw id column. Never throws.
 *
 *  Goes through withAgySessionGate like any other spawn. A catalogue fetch is
 *  probably not a "session" in the sense that parks (see the gate's note), but
 *  nobody has measured that, and the cost of being wrong is the failure mode
 *  that has already eaten two production runs. Being careful is FREE here: the
 *  resolution's own call is about to queue for the same gate anyway, so
 *  ordering it costs no wall-clock that was not already going to be spent. */
async function readCatalogue(login?: GeminiCliLogin): Promise<string[] | null> {
  let home: CliHome | null = null;
  try {
    home = await createCliHome(login);
    const cliHome = home;
    const { code, stdout } = await withAgySessionGate(loginKey(login), () => runAgyModels(cliHome.path));
    if (code !== 0) return null;
    const ids = catalogueIds(stdout);
    return ids.length ? ids : null;
  } catch {
    return null;
  } finally {
    if (home?.ephemeral) fs.rm(home.path, { recursive: true, force: true }).catch(() => {});
  }
}

/** One `agy models` spawn in `home`. Never rejects; `code` is null when agy
 *  could not be started, or hung past CATALOGUE_TIMEOUT_MS and was killed. */
export function runAgyModels(home: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return runAgyRead(home, ["models"]);
}

/** One read-only agy spawn in `home` — a command that opens no conversation
 *  (`models`, print mode's `/usage`). Same contract as runAgyModels. */
export function runAgyRead(home: string, args: string[]): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const child = spawn("agy", args, {
      env: cliEnv(home),
      // Same stdin reasoning as runAgy: a pipe makes an unauthenticated agy
      // fail in ~1s instead of printing an OAuth URL and blocking 60s.
      stdio: ["pipe", "pipe", "pipe"] as const,
    });
    child.stdin?.end();
    let stdout = "";
    let stderr = "";
    let settled = false;
    const done = (code: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code, stdout, stderr });
    };
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      child.stdout?.destroy();
      child.stderr?.destroy();
      done(null);
    }, CATALOGUE_TIMEOUT_MS);
    child.stdout.on("data", (d) => { stdout += d; });
    // Banner + auth hints — only the panels (Prüfen, the quota card) read them.
    child.stderr.on("data", (d) => { stderr += d; });
    child.on("error", () => done(null));
    child.on("close", (code) => done(code));
  });
}

/** The Gemini ids out of `agy models` output. */
export function catalogueIds(stdout: string): string[] {
  return stdout
    .split("\n")
    .map((line) => line.trim().split(/\s+/)[0] ?? "")
    .filter((id) => CATALOGUE_ID_RE.test(id));
}

/** Newest base id in a tier that the catalogue offers at the tier's pinned
 *  effort (`effort`: GEMINI_CLI_EFFORT, Argon GEMINI_CLI_ARGON_EFFORT).
 *  Requiring that variant keeps the effort promise rather than picking a newer
 *  model we would then have to demote; if no version in the tier has one, the
 *  newest overall wins and EFFORT_UNSUPPORTED sorts it out at spawn. Returns
 *  null when the catalogue has no such tier. */
export function newestBaseFor(ids: string[], tier: GeminiCliTier, effort: string = GEMINI_CLI_EFFORT): string | null {
  let best: { version: number; base: string; high: boolean } | null = null;
  for (const id of ids) {
    const m = CATALOGUE_ID_RE.exec(id);
    if (!m || m[2] !== tier) continue;
    const version = parseFloat(m[1]);
    if (!Number.isFinite(version)) continue;
    const high = m[3] === effort;
    const base = `gemini-${m[1]}-${m[2]}`;
    // Prefer any version that offers the pinned effort over one that doesn't;
    // among equals, the higher version number.
    const better = !best
      || (high && !best.high)
      || (high === best.high && version > best.version);
    if (better) best = { version, base, high };
  }
  return best?.base ?? null;
}

/** The (base, effort) agy is actually given for one call.
 *
 *  Concrete ids pass straight through — byte-identical to before this existed,
 *  which is what keeps every stored pick and every pipeline unchanged. A
 *  FLOATING alias is resolved against the live catalogue, cached, and falls
 *  back to its pinned base whenever that cannot be read.
 *
 *  Under a flash floor (flashFloorFor; the team only) every answer is raised to
 *  at least the floor, a catalogue miss dispatches the floor itself, and the
 *  demotion bench is not consulted — each of those would put the call on the
 *  pinned base below it.
 *
 *  Deliberately NOT behind withAgySessionGate: that gate serialises CONVERSATION
 *  creation (the parked-session failure), and a 30-minute generation holding it
 *  would otherwise stall this resolution — which runs *before* the generation it
 *  belongs to. `agy models` creates no session; it is a catalogue fetch. */
async function resolveListedSpec(model: string, login?: GeminiCliLogin, floor: GeminiCliFlashFloor | null = null): Promise<GeminiCliModelSpec> {
  const spec = geminiCliModelSpec(model);
  const id = LEGACY_MODEL_ALIASES[model] ?? model;
  const who = login?.token ? ` for ${login.email}` : "";
  if (!isFloatingAlias(id)) return atFloor(spec, floor, `${model}${who}`);
  // An explicit env pin outranks the catalogue: it exists precisely to force a
  // base id by hand (a rename Google shipped faster than a deploy could).
  const tier = geminiCliTier(id);
  if (process.env[`GEMINI_CLI_MODEL_${tier.toUpperCase()}`]?.trim()) return atFloor(spec, floor, `${model}${who}`);

  // Per login: a second account lists — and can serve — what IT is entitled to.
  const key = loginKey(login);
  const cached = catalogueCache.get(key);
  const fresh = cached && Date.now() - cached.at < (cached.ids ? CATALOGUE_TTL_MS : CATALOGUE_FAILURE_TTL_MS);
  let entry: { at: number; ids: string[] | null };
  if (fresh) {
    entry = cached;
  } else {
    // Publish the PROMISE before awaiting it, so concurrent callers join this
    // read instead of starting their own.
    let inFlight = catalogueInFlight.get(key);
    if (!inFlight) {
      inFlight = readCatalogue(login).finally(() => { catalogueInFlight.delete(key); });
      catalogueInFlight.set(key, inFlight);
    }
    const ids = await inFlight;
    // Whoever resumes first writes the cache; the others reuse that exact entry
    // rather than re-stamping it with a later `at`.
    if (catalogueCache.get(key) === cached) catalogueCache.set(key, { at: Date.now(), ids });
    entry = catalogueCache.get(key) ?? { at: Date.now(), ids };
  }

  const newest = entry.ids ? newestBaseFor(entry.ids, tier, spec.effort) : null;
  if (!newest && floor && tier === "flash") {
    console.warn(`[GeminiCLI] catalogue unavailable${who} — ${model} dispatches the flash floor ${floor}, never the pinned ${spec.base}`);
    return { ...spec, base: floor };
  }
  if (!newest) {
    console.warn(`[GeminiCLI] catalogue unavailable${who} — ${model} falls back to the pinned ${spec.base}`);
    return spec;
  }
  // A newest the ladder has benched (listed but not servable) sits out its
  // cooldown on the pinned base rather than failing every call again — but
  // never under a floor: a v1 ladder's bench must not drop a team call.
  const demotedUntil = floor ? 0 : demotedBases.get(key)?.get(newest) ?? 0;
  if (Date.now() < demotedUntil && newest !== spec.base) {
    console.log(`[GeminiCLI] ${model}${who} → ${spec.base} (pinned — ${newest} demoted after a failed run, re-probe after ${new Date(demotedUntil).toISOString().slice(11, 16)}Z)`);
    return spec;
  }
  if (newest !== spec.base) console.log(`[GeminiCLI] ${model}${who} → ${newest} (catalogue)`);
  return atFloor({ ...spec, base: newest }, floor, `${model}${who}`);
}

/** [owner, 2026-11-06] What can stand in on a login, from its catalogue (null: not read): the newest
 *  Argon at GEMINI_CLI_ARGON_EFFORT (none listed: null; not read: STANDIN_PINNED_BASE), and the newest
 *  Flash at GEMINI_CLI_EFFORT, never below the floor (not read: the floor, else the pinned Flash). */
export function standInBases(ids: string[] | null, floor: GeminiCliFlashFloor | null): StandInBases {
  const argon = ids ? newestBaseFor(ids, "argon", GEMINI_CLI_ARGON_EFFORT) : STANDIN_PINNED_BASE;
  const listed = ids ? newestBaseFor(ids, "flash") : null;
  const flash = floor && (!listed || belowFlashFloor(listed, floor)) ? floor : listed ?? geminiCliModelSpec("gemini-cli-flash-latest").base;
  return { flash, argon };
}

/** [owner, 2026-11-06] The stand-in for `spec` on `login` now (gemini-cli-standin.ts) — Argon for a Flash
 *  whose quota is out, Flash for an Argon whose quota is out — from the catalogue already read, never a
 *  spawn; null while neither is out. */
export function tierStandIn(spec: GeminiCliModelSpec, login?: GeminiCliLogin, floor: GeminiCliFlashFloor | null = null): GeminiCliModelSpec | null {
  return standInSpec(loginKey(login), spec, standInBases(catalogueCache.get(loginKey(login))?.ids ?? null, floor));
}

/** The (base, effort) agy is given for one call (resolveListedSpec), or its stand-in while this
 *  login's quota for it is out — so the progress line and the spawn name the model that runs. */
export async function resolveGeminiCliSpec(model: string, login?: GeminiCliLogin, floor: GeminiCliFlashFloor | null = null): Promise<GeminiCliModelSpec> {
  const spec = await resolveListedSpec(model, login, floor);
  return tierStandIn(spec, login, floor) ?? spec;
}

export const fusedSlug = ({ base, effort }: GeminiCliModelSpec): string => (effort ? `${base}-${effort}` : base);

/** The slug for the DISPATCHER's progress message — resolved against the live
 *  catalogue when this machine can spawn agy, so the task tray names the model
 *  that will actually run (a floating alias's sync slug is the pinned
 *  fallback, which read "3.6" while 3.7 dispatched — a lie on the one surface
 *  the provider doc calls trustworthy). Relay-only machines cannot ask the
 *  catalogue; they name the pinned selection and the relay's `servedModel`
 *  corrects the log line after the fact. Cached like every resolution. Under a
 *  floor a relay-only machine names the floor's id it hands the relay. */
export async function geminiCliResolvedSlug(model: string, floor: GeminiCliFlashFloor | null = null): Promise<string> {
  const canSpawn = process.env.GEMINI_CLI_LOCAL_LOGIN === "1" || !!process.env.GEMINI_CLI_OAUTH_CREDS?.trim();
  const { base, effort } = canSpawn ? await resolveGeminiCliSpec(model, undefined, floor) : geminiCliModelSpec(relayModelAtFloor(model, floor));
  return effort ? `${base}-${effort}` : base;
}
