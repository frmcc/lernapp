// dev · Konzept-Lernen team engine: the knowledge and item previews' isolated environment and their Abo login (--cloud-login)
/**
 * concept-preview-login.ts — what `scripts/concept-team-preview.ts` and
 * `scripts/concept-item-preview.ts` set in the environment before their first app module loads
 * (`isolatePreviewEnv`), and the switch that picks their Abo login (`cloudLoginOn`).
 *
 * Default: the Abo on this Mac's keychain login — GEMINI_CLI_LOCAL_LOGIN=1, so
 * `src/lib/llm/gemini-cli-runtime.ts › createCliHome` spawns agy with the machine's real HOME, and
 * the .env token is blanked. --cloud-login (an Abo run on a box without a machine login): prod's
 * mechanism instead — GEMINI_CLI_OAUTH_CREDS from .env (agy's Linux token file, base64) written per
 * call into a private 0700 throwaway HOME that is deleted after the call (docs/llm-providers.md §2,
 * §4), and only that builtin login serves (GEMINI_CLI_TOKEN_LOGINS=0: no DB login pool, see
 * `src/lib/llm/gemini-cli-logins.ts › tokenLoginsEnabled`). createCliHome writes the account's
 * address (--email) as agy's active account, so it is the token's Google account. Those homes live in
 * the run's private TMPDIR (`cloudLoginTmp`), removed on any exit but a kill -9. Either way the
 * relay, Turso and GEMINI_API_KEY stay out: no API key reaches agy (subscriptionOnly).
 * --abo-width N (P9i, `aboWidthArg`): N agy sessions per Abo login for this run, so the drainer
 * runs N Abo lanes on it; absent, the knob GEMINI_CLI_SESSIONS_PER_LOGIN as it is (1 unless set).
 * --pace N (`paceArg`, `pacedTeam`): N background calls an hour per Abo login for this run's drain;
 * absent, `CONCEPT_POLICY.team.loginBackgroundCallsPerHour` (prod's pacing is never touched).
 * Suite: `npm run test:teammeasure` (tests/test-concept-preview-login.ts).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import type { ConceptPolicy } from "../src/lib/concepts/concept-policy";
import type { PreviewMode } from "./concept-team-report";

export const CLOUD_LOGIN = "--cloud-login";
export const ABO_WIDTH = "--abo-width";
/** The widest --abo-width: `src/lib/llm/gemini-cli-runtime.ts › SESSIONS_PER_LOGIN_MAX`, mirrored
 *  (scripts/AGENTS.md › Mirrors) since this helper loads before isolate and so never imports the
 *  runtime (that loads `@/lib/db`). */
export const ABO_WIDTH_MAX = 8;
export const PACE = "--pace";
/** The highest --pace: a preview's own hourly budget per login, never prod's. */
export const PACE_MAX = 1000;
/** process.env, or a stand-in for it. */
type Env = Record<string, string | undefined>;

/** Blanked in every mode: prod's database, the team kick, push, the fake file, the service account,
 *  the relay. GEMINI_CLI_OAUTH_CREDS joins them unless --cloud-login keeps it. */
const BLANKED = ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "CONCEPT_TEAM_FAKE_FILE",
  "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "GEMINI_CLI_RELAY_URL", "GEMINI_CLI_RELAY_SECRET", "GOOGLE_PRIVATE_KEY", "GOOGLE_SERVICE_ACCOUNT_EMAIL"];

/** Is the switch on? Only an Abo run calls agy: the intake stage ("offline", no call) leaves it inert. */
export const cloudLoginOn = (argv: readonly string[], mode: PreviewMode): boolean => mode === "abo" && argv.includes(CLOUD_LOGIN);

/** The environment isolate will see (.env loaded under process.env), process.env left untouched. */
export function envWithDotenv(): Env {
  const env = { ...process.env } as Record<string, string>;
  loadEnv({ quiet: true, processEnv: env });
  return env;
}

/** The switch's usage error, or null: --api and --fake exclude it, an Abo run needs the token's
 *  account (`emailGiven`: --email, or for the item preview the knowledge run's; the default address
 *  is no Google account) and the token (`env` is read only then; its value is never echoed). */
export function cloudLoginProblem(argv: readonly string[], mode: PreviewMode, env: () => Env, emailGiven = true): string | null {
  if (!argv.includes(CLOUD_LOGIN)) return null;
  if (argv.includes("--api") || argv.includes("--fake")) return `${CLOUD_LOGIN} is an Abo switch: it excludes --api and --fake`;
  if (!cloudLoginOn(argv, mode)) return null;
  if (!emailGiven) return `${CLOUD_LOGIN} needs --email <the token's Google account>: createCliHome makes it agy's active account`;
  if (!env().GEMINI_CLI_OAUTH_CREDS?.trim()) {
    return `${CLOUD_LOGIN} needs GEMINI_CLI_OAUTH_CREDS in .env (agy's Linux token file, base64): it is empty`;
  }
  return null;
}

/** An Abo switch's whole number from 1 to `max`, or null when the switch is absent. A usage problem,
 *  before anything is touched: --api (no Abo lane to widen or pace), a missing value, or anything
 *  but a whole number from 1 to `max` (a leading zero too). */
function aboNumber(argv: readonly string[], name: string, max: number, what: string): { n: number | null; problem: string | null } {
  const at = argv.indexOf(name);
  if (at < 0) return { n: null, problem: null };
  if (argv.includes("--api")) return { n: null, problem: `${name} is an Abo switch: it excludes --api` };
  const raw = argv[at + 1] ?? "";
  const n = /^[1-9]\d*$/.test(raw) ? Number(raw) : NaN;
  if (!(n <= max)) return { n: null, problem: `${name} takes a whole number from 1 to ${max} (${what})${raw ? `, not "${raw}"` : ""}` };
  return { n, problem: null };
}

/** --abo-width N: the width, or null when absent (the knob stays as it is); `aboNumber`'s problems
 *  up to ABO_WIDTH_MAX. --fake keeps it: the lanes widen, no agy runs (a reply file's `#n` cases
 *  then follow the order in which the parallel calls start). */
export function aboWidthArg(argv: readonly string[]): { width: number | null; problem: string | null } {
  const { n, problem } = aboNumber(argv, ABO_WIDTH, ABO_WIDTH_MAX, "agy sessions per Abo login");
  return { width: n, problem };
}

/** --pace N: the background calls an hour each Abo login may take in this preview's drain, or null
 *  when absent (the policy's budget); `aboNumber`'s problems up to PACE_MAX. --fake keeps it: its
 *  scripted calls run on the Abo lanes, and pacing counts them. */
export function paceArg(argv: readonly string[]): { pace: number | null; problem: string | null } {
  const { n, problem } = aboNumber(argv, PACE, PACE_MAX, "background calls an hour per Abo login");
  return { pace: n, problem };
}

/** The team policy a preview hands its drain (`src/lib/team/team-drain.ts › DrainOptions.team`):
 *  --pace's budget as `loginBackgroundCallsPerHour`, every other value the policy's; without
 *  --pace the policy itself. */
export function pacedTeam(team: ConceptPolicy["team"], pace: number | null): ConceptPolicy["team"] {
  return pace === null ? team : { ...team, loginBackgroundCallsPerHour: pace };
}

/** Everything app code reads from the environment (abo and api: .env already loaded into `env`). */
export function isolatePreviewEnv(env: Env, o: { mode: PreviewMode; dbFile: string; email: string; bucket: string; cloudLogin: boolean; aboWidth?: number | null }): void {
  const cloud = o.cloudLogin && o.mode === "abo";
  if (cloud && !env.GEMINI_CLI_OAUTH_CREDS?.trim()) throw new Error(`${CLOUD_LOGIN}: GEMINI_CLI_OAUTH_CREDS is empty`);
  env.DATABASE_URL = `file:${o.dbFile}`;
  for (const k of cloud ? BLANKED : [...BLANKED, "GEMINI_CLI_OAUTH_CREDS"]) delete env[k];
  // No GCS: file:// copies (the bucket name only tells them apart).
  Object.assign(env, { ALLOW_LOCAL_FILE_URLS: "1", GCS_BUCKET_NAME: o.bucket });
  // Abo and scripted runs: the builtin login alone (its lanes: one per agy session, --abo-width; the
  // fake spawns no agy) — the machine's, or (--cloud-login) the .env token in a throwaway HOME per
  // call, with no DB login pool.
  env.GEMINI_SUBSCRIPTION_EMAILS = o.mode === "api" ? "" : o.email;
  env.GEMINI_CLI_LOCAL_LOGIN = o.mode === "api" || cloud ? "" : "1";
  if (cloud) env.GEMINI_CLI_TOKEN_LOGINS = "0";
  if (o.mode !== "api") delete env.GEMINI_API_KEY;
  // After the .env load, so the flag wins; read by `sessionsPerLogin()` at each gate and lane count.
  if (o.aboWidth) env.GEMINI_CLI_SESSIONS_PER_LOGIN = String(o.aboWidth);
}

/** --cloud-login, once the out folder exists: the run's private TMPDIR (mkdtemp: 0700). os.tmpdir()
 *  reads TMPDIR at each call, so every HOME createCliHome seeds with the decoded token, and agy's run
 *  folders, land inside it. Removed on any exit (a finished run, the second Ctrl-C, SIGTERM, SIGHUP,
 *  an error) after the script's own children are killed (an orphaned agy could write the token
 *  back); a kill -9 leaves it, so its path is printed (never its contents). */
export function cloudLoginTmp(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-preview-cloud-"));
  process.env.TMPDIR = dir;
  process.on("exit", () => {
    try { execFileSync("pkill", ["-KILL", "-P", String(process.pid)], { stdio: "ignore" }); } catch { /* no child left */ }
    fs.rmSync(dir, { recursive: true, force: true });
  });
  // A signal's default death skips "exit". SIGINT only while no other listener owns it: the drain's
  // Ctrl-C handler keeps its first press (stop gently) and its second (process.exit).
  process.on("SIGTERM", () => process.exit(143));
  process.on("SIGHUP", () => process.exit(129));
  process.on("SIGINT", () => process.listenerCount("SIGINT") === 1 && process.exit(130));
  console.log(`tmp      ${dir} (${CLOUD_LOGIN}: the per-call token homes; removed on exit, after a kill -9: rm -rf it)`);
  return dir;
}
