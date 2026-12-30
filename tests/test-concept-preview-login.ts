// @suite teammeasure
/**
 * The previews' environment and Abo login (`scripts/concept-preview-login.ts`, used by
 * `scripts/concept-team-preview.ts` and `scripts/concept-item-preview.ts`) — pure over a fake
 * environment, plus each script's refusal run as a child in a folder without .env: no dotenv read,
 * no Turso, no model call, never a real token. Second file of `npm run test:teammeasure`.
 *
 * Pinned (run 6, 2026-10-02): without --cloud-login the environment after isolate is exactly the one
 * the scripts set before the switch existed, in every mode (the Mac's keychain login:
 * GEMINI_CLI_LOCAL_LOGIN "1", GEMINI_CLI_OAUTH_CREDS gone). With it (an Abo run only) the .env token
 * stays, LOCAL_LOGIN is not "1", GEMINI_CLI_TOKEN_LOGINS is "0", GEMINI_API_KEY, the relay and Turso
 * are gone, and nothing else differs; an empty token or no --email (item preview: nor the knowledge
 * run's) is a usage error
 * (never echoing a value), --api and --fake refuse the switch, the intake stage leaves it inert. The
 * run's private TMPDIR (`cloudLoginTmp`, 0700, every token home inside it) is gone after a hard stop
 * too — SIGTERM, a lone Ctrl-C, the drain's second Ctrl-C, an error — with the script's children
 * killed first, so an orphaned agy cannot write the token back.
 * P9i: --abo-width N (a whole 1–8; refused with --api, a bad value or none, before any file is read)
 * sets GEMINI_CLI_SESSIONS_PER_LOGIN after the .env load, nothing else; without it isolate leaves the
 * knob as it was; both usage lines name it. --pace N (a whole 1–1000, refused the same way) hands
 * the drain the policy with N as `loginBackgroundCallsPerHour` and every other value unchanged;
 * without it the drain gets the policy itself (40); both scripts pass the width to isolate and the
 * paced policy to their one drain call, and print both on the model line.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { ABO_WIDTH, ABO_WIDTH_MAX, CLOUD_LOGIN, PACE, PACE_MAX, aboWidthArg, cloudLoginOn, cloudLoginProblem, isolatePreviewEnv, paceArg, pacedTeam } from "../scripts/concept-preview-login";
import { CONCEPT_POLICY } from "../src/lib/concepts/concept-policy";
import type { PreviewMode } from "../scripts/concept-team-report";

type Env = Record<string, string | undefined>;
let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const sorted = (env: Env) => JSON.stringify(Object.entries(env).sort(([a], [b]) => a.localeCompare(b)));

/** The scripts' isolate before the switch (P9g, 43cf7cd), verbatim but for `env` and the parameters. */
function legacyIsolate(env: Env, mode: PreviewMode, dbFile: string, email: string, bucket: string) {
  env.DATABASE_URL = `file:${dbFile}`;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "CONCEPT_TEAM_FAKE_FILE",
    "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "GEMINI_CLI_OAUTH_CREDS", "GEMINI_CLI_RELAY_URL", "GEMINI_CLI_RELAY_SECRET",
    "GOOGLE_PRIVATE_KEY", "GOOGLE_SERVICE_ACCOUNT_EMAIL"]) delete env[k];
  Object.assign(env, { ALLOW_LOCAL_FILE_URLS: "1", GCS_BUCKET_NAME: bucket });
  env.GEMINI_SUBSCRIPTION_EMAILS = mode === "api" ? "" : email;
  env.GEMINI_CLI_LOCAL_LOGIN = mode === "api" ? "" : "1";
  if (mode !== "api") delete env.GEMINI_API_KEY;
}

// A fake .env as loaded on a dev box: every blanked variable set, a FAKE token (base64 of a JSON
// stand-in), an API key, prod's subscription list; `mac` adds the keychain switch and a pool override.
const FAKE_TOKEN = Buffer.from(JSON.stringify({ auth_method: "fake", token: "statistik-vorschau-token" })).toString("base64");
const loaded = (mac = false): Env => ({
  PATH: "/usr/bin", STATS_MARKER: "varianz", TURSO_DATABASE_URL: "libsql://fake.example", TURSO_AUTH_TOKEN: "fake-turso", CONCEPT_TEAM_SECRET: "s",
  CONCEPT_TEAM_BASE_URL: "https://fake.example", NEXTAUTH_URL: "https://fake.example", CONCEPT_TEAM_FAKE_FILE: "/fake.json", NEXT_PUBLIC_VAPID_PUBLIC_KEY: "v",
  VAPID_PRIVATE_KEY: "v", GEMINI_CLI_OAUTH_CREDS: FAKE_TOKEN, GEMINI_CLI_RELAY_URL: "https://relay.example", GEMINI_CLI_RELAY_SECRET: "r",
  GOOGLE_PRIVATE_KEY: "g", GOOGLE_SERVICE_ACCOUNT_EMAIL: "sa@example.test", GEMINI_API_KEY: "fake-api-key", GEMINI_SUBSCRIPTION_EMAILS: "owner@example.test",
  ...(mac ? { GEMINI_CLI_LOCAL_LOGIN: "1", GEMINI_CLI_TOKEN_LOGINS: "1" } : {}),
});
const O = { dbFile: "/tmp/statistik/preview.db", email: "lernende@example.test" };
const run = (mode: PreviewMode, cloudLogin: boolean, base = loaded(), bucket = "concept-team-preview-local") => {
  const env = { ...base };
  isolatePreviewEnv(env, { ...O, mode, bucket, cloudLogin });
  return env;
};

async function main() {
  console.log("Previews: environment and Abo login (--cloud-login)");

  // Without the switch: the environment as before, in every mode and for both scripts' buckets.
  const modes: PreviewMode[] = ["abo", "api", "fake", "offline"];
  const same = modes.flatMap((mode) => [false, true].flatMap((mac) => ["concept-team-preview-local", "concept-item-preview-local"].map((bucket) => {
    const legacy = { ...loaded(mac) };
    legacyIsolate(legacy, mode, O.dbFile, O.email, bucket);
    return sorted(run(mode, false, loaded(mac), bucket)) === sorted(legacy) ? null : `${mode}${mac ? " (mac)" : ""} ${bucket}`;
  }))).filter(Boolean);
  check("no switch: isolate leaves exactly the pre-switch environment (4 modes × 2 .env shapes × 2 scripts)", same.length === 0, same);
  check("… an Abo run: the keychain login, the token and the API key gone, nothing else", sorted(run("abo", false)) === sorted({
    PATH: "/usr/bin", STATS_MARKER: "varianz", DATABASE_URL: `file:${O.dbFile}`, ALLOW_LOCAL_FILE_URLS: "1", GCS_BUCKET_NAME: "concept-team-preview-local",
    GEMINI_SUBSCRIPTION_EMAILS: O.email, GEMINI_CLI_LOCAL_LOGIN: "1",
  }), run("abo", false));

  // With the switch: prod's mechanism.
  const cloud = run("abo", true), plain = run("abo", false);
  check("--cloud-login: the .env token kept as it was", cloud.GEMINI_CLI_OAUTH_CREDS === FAKE_TOKEN);
  check("… no keychain login, only the builtin login serves (TOKEN_LOGINS 0)", cloud.GEMINI_CLI_LOCAL_LOGIN !== "1" && cloud.GEMINI_CLI_TOKEN_LOGINS === "0", [cloud.GEMINI_CLI_LOCAL_LOGIN, cloud.GEMINI_CLI_TOKEN_LOGINS]);
  check("… no API key, relay or Turso", ["GEMINI_API_KEY", "GEMINI_CLI_RELAY_URL", "GEMINI_CLI_RELAY_SECRET", "TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN"].every((k) => !(k in cloud)));
  const rest = (env: Env) => sorted(Object.fromEntries(Object.entries(env).filter(([k]) => !["GEMINI_CLI_OAUTH_CREDS", "GEMINI_CLI_LOCAL_LOGIN", "GEMINI_CLI_TOKEN_LOGINS"].includes(k))));
  check("… every other variable as without the switch", rest(cloud) === rest(plain));
  const mac = run("abo", true, loaded(true));
  check("… a .env with the keychain switch and the pool forced on: both overridden", mac.GEMINI_CLI_LOCAL_LOGIN === "" && mac.GEMINI_CLI_TOKEN_LOGINS === "0" && mac.GEMINI_CLI_OAUTH_CREDS === FAKE_TOKEN);
  check("… no call, no login: api, fake and the intake stage ignore it inside isolate", (["api", "fake", "offline"] as PreviewMode[]).every((m) => sorted(run(m, true)) === sorted(run(m, false))));
  const empty = { ...loaded(), GEMINI_CLI_OAUTH_CREDS: "  " };
  let threw = "";
  try { isolatePreviewEnv(empty, { ...O, mode: "abo", bucket: "b", cloudLogin: true }); } catch (err) { threw = err instanceof Error ? err.message : String(err); }
  check("… an empty token throws before anything is set", threw.includes("GEMINI_CLI_OAUTH_CREDS") && !("DATABASE_URL" in empty), threw);

  // The flag: on for an Abo run, a usage error with --api or --fake or without the token.
  check("cloudLoginOn: an Abo run with the flag only", cloudLoginOn([CLOUD_LOGIN], "abo") && !cloudLoginOn([CLOUD_LOGIN], "offline") && !cloudLoginOn([], "abo"));
  let probed = 0;
  const env = (creds?: string) => () => { probed++; return { GEMINI_CLI_OAUTH_CREDS: creds }; };
  check("no flag: no problem, .env never probed", cloudLoginProblem(["--file", "streuung.pdf"], "abo", env()) === null && probed === 0);
  const withApi = cloudLoginProblem(["--api", CLOUD_LOGIN], "api", env(FAKE_TOKEN)), withFake = cloudLoginProblem([CLOUD_LOGIN, "--fake", "r.json"], "fake", env(FAKE_TOKEN));
  check("--cloud-login with --api or --fake is refused", !!withApi?.includes("--api") && !!withFake?.includes("--fake") && probed === 0, [withApi, withFake]);
  const missing = cloudLoginProblem([CLOUD_LOGIN], "abo", env("")), blank = cloudLoginProblem([CLOUD_LOGIN], "abo", env(" \n"));
  check("… an Abo run with an empty token is refused, naming the variable", !!missing?.includes("GEMINI_CLI_OAUTH_CREDS") && missing === blank, [missing, blank]);
  check("… with the token: no problem; the intake stage never probes", cloudLoginProblem([CLOUD_LOGIN], "abo", env(FAKE_TOKEN)) === null && probed === 3
    && cloudLoginProblem(["--stage", "intake", CLOUD_LOGIN], "offline", env()) === null && probed === 3, probed);
  const noEmail = cloudLoginProblem([CLOUD_LOGIN], "abo", env(FAKE_TOKEN), false);
  check("… an Abo run without --email (the team preview's default is no Google account) is refused before .env",
    !!noEmail?.includes("--email") && probed === 3 && cloudLoginProblem([CLOUD_LOGIN, "--api"], "api", env(FAKE_TOKEN), false)?.includes("--api") === true, noEmail);

  // --abo-width (P9i): the agy sessions per Abo login for the run, handed to the gate through the knob.
  const w = (...args: string[]) => aboWidthArg(args);
  check("--abo-width: absent → no width and no problem; 1 to 8 taken as given",
    w("--file", "streuung.pdf").width === null && w("--file", "streuung.pdf").problem === null && ABO_WIDTH_MAX === 8
    && [1, 2, 5, 8].every((n) => w(ABO_WIDTH, String(n)).width === n && w(ABO_WIDTH, String(n)).problem === null));
  const bad = ["0", "9", "1.5", "zwei", "05", "-3"].map((v) => w(ABO_WIDTH, v));
  check("…0, 9, a fraction, a word or no value is a usage problem naming the range",
    bad.every((r) => r.width === null && !!r.problem?.includes("1 to 8")) && !!w(ABO_WIDTH).problem?.includes("1 to 8") && !!w(ABO_WIDTH, "--fake", "r.json").problem, bad.map((r) => r.problem));
  check("…--api refuses it (no Abo call to widen), --fake keeps it",
    !!w(ABO_WIDTH, "2", "--api").problem?.includes("excludes --api") && w(ABO_WIDTH, "2", "--api").width === null && w("--fake", "r.json", ABO_WIDTH, "3").width === 3);
  const wide = (width: number | null, mode: PreviewMode = "abo", base = loaded()) => {
    const e = { ...base };
    isolatePreviewEnv(e, { ...O, mode, bucket: "concept-team-preview-local", cloudLogin: false, aboWidth: width });
    return e;
  };
  const withKnob = { ...loaded(), GEMINI_CLI_SESSIONS_PER_LOGIN: "2" };
  check("isolate without a width leaves the knob as it was (absent, or the .env's value)",
    sorted(wide(null)) === sorted(run("abo", false)) && !("GEMINI_CLI_SESSIONS_PER_LOGIN" in wide(null)) && wide(null, "abo", withKnob).GEMINI_CLI_SESSIONS_PER_LOGIN === "2");
  const { GEMINI_CLI_SESSIONS_PER_LOGIN: knob, ...others } = wide(5);
  check("…with --abo-width 5: GEMINI_CLI_SESSIONS_PER_LOGIN=5, over the .env's value too, and nothing else changes",
    knob === "5" && sorted(others) === sorted(run("abo", false)) && wide(5, "abo", withKnob).GEMINI_CLI_SESSIONS_PER_LOGIN === "5" && wide(3, "fake").GEMINI_CLI_SESSIONS_PER_LOGIN === "3", knob);

  // --pace (P9i): the background calls an hour per Abo login for the preview's drain, through `pacedTeam`.
  const p = (...args: string[]) => paceArg(args);
  check("--pace: absent → no pace and no problem; 1 to 1000 taken as given",
    p("--file", "streuung.pdf").pace === null && p("--file", "streuung.pdf").problem === null && PACE_MAX === 1000
    && [1, 40, 200, 1000].every((n) => p(PACE, String(n)).pace === n && p(PACE, String(n)).problem === null));
  const slow = ["0", "1001", "2.5", "zehn", "040", "-3"].map((v) => p(PACE, v));
  check("…0, 1001, a fraction, a word, a leading zero or no value is a usage problem naming the range",
    slow.every((r) => r.pace === null && !!r.problem?.includes("1 to 1000")) && !!p(PACE).problem?.includes("1 to 1000") && !!p(PACE, "--fake", "r.json").problem, slow.map((r) => r.problem));
  check("…--api refuses it, --fake keeps it, and it leaves --abo-width alone",
    !!p(PACE, "200", "--api").problem?.includes("excludes --api") && p(PACE, "200", "--api").pace === null && p("--fake", "r.json", PACE, "200").pace === 200
    && w(PACE, "200", ABO_WIDTH, "6").width === 6 && p(PACE, "200", ABO_WIDTH, "6").pace === 200 && w(PACE, "200").width === null);
  const T = CONCEPT_POLICY.team, paced = pacedTeam(T, 200);
  const { loginBackgroundCallsPerHour: hourly, ...rest200 } = paced, { loginBackgroundCallsPerHour: policy, ...restPolicy } = T;
  check("the drain's policy with --pace 200: loginBackgroundCallsPerHour 200, every other value the policy's, the policy itself untouched",
    hourly === 200 && JSON.stringify(rest200) === JSON.stringify(restPolicy) && policy === 40 && T.loginBackgroundCallsPerHour === 40, [hourly, policy]);
  check("…without --pace the drain gets the policy itself (40 an hour per login)",
    pacedTeam(T, p("--file", "streuung.pdf").pace) === T && pacedTeam(T, null).loginBackgroundCallsPerHour === 40);

  // Each script refuses before any file, database or .env: run in an empty folder (no .env), no token.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "preview-login-"));
  try {
    const repo = path.resolve(__dirname, "..");
    const childEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GEMINI_|DOTENV_|TURSO_)/.test(k)));
    const script = (name: string, args: string[]) => spawnSync(path.join(repo, "node_modules", ".bin", "tsx"), ["--tsconfig", path.join(repo, "tsconfig.json"), path.join(repo, "scripts", name), ...args],
      { cwd: dir, env: childEnv as NodeJS.ProcessEnv, encoding: "utf8", timeout: 60_000 });
    fs.writeFileSync(path.join(dir, "preview.json"), "{}");
    fs.writeFileSync(path.join(dir, "preview.db"), "");
    const team = script("concept-team-preview.ts", ["--file", "streuung.pdf", "--stage", "verify", "--api", CLOUD_LOGIN]);
    const item = script("concept-item-preview.ts", ["--facts", dir, "--api", CLOUD_LOGIN]);
    check("concept-team-preview.ts and concept-item-preview.ts refuse --cloud-login with --api (exit 2)", team.status === 2 && team.stderr.includes("excludes --api")
      && item.status === 2 && item.stderr.includes("excludes --api"), [team.status, team.stderr.slice(0, 300), item.status, item.stderr.slice(0, 300)]);
    const noToken = script("concept-team-preview.ts", ["--file", "streuung.pdf", "--stage", "verify", "--email", O.email, CLOUD_LOGIN]);
    check("… and an Abo run without the token, before touching a file", noToken.status === 2 && noToken.stderr.includes("GEMINI_CLI_OAUTH_CREDS") && !noToken.stderr.includes("no file"),
      [noToken.status, noToken.stderr.slice(0, 300)]);
    const noEmailRun = script("concept-team-preview.ts", ["--file", "streuung.pdf", "--stage", "verify", CLOUD_LOGIN]);
    check("… and the team preview without --email", noEmailRun.status === 2 && noEmailRun.stderr.includes("--email <the token's Google account>"), [noEmailRun.status, noEmailRun.stderr.slice(0, 300)]);
    const itemNoEmail = script("concept-item-preview.ts", ["--facts", dir, CLOUD_LOGIN]), itemNoToken = script("concept-item-preview.ts", ["--facts", dir, "--email", O.email, CLOUD_LOGIN]);
    check("… and the item preview without --email or the knowledge run's, then without the token", itemNoEmail.status === 2 && itemNoEmail.stderr.includes("--email <the token's Google account>")
      && itemNoToken.status === 2 && itemNoToken.stderr.includes("GEMINI_CLI_OAUTH_CREDS"), [itemNoEmail.status, itemNoEmail.stderr.slice(0, 300), itemNoToken.status, itemNoToken.stderr.slice(0, 300)]);
    const itemUsage = script("concept-item-preview.ts", []);
    check("… the item preview's usage line names the switch", itemUsage.status === 2 && itemUsage.stderr.includes("[--api | --fake replies.json | --cloud-login]"), itemUsage.stderr.slice(0, 300));
    // --abo-width is parsed first: a bad width or --api exits 2 before any file is read or written.
    const before = fs.readdirSync(dir).sort().join();
    const widths = [
      script("concept-team-preview.ts", ["--file", "streuung.pdf", "--stage", "verify", ABO_WIDTH, "9"]),
      script("concept-team-preview.ts", ["--file", "streuung.pdf", "--stage", "verify", ABO_WIDTH, "2", "--api"]),
      script("concept-item-preview.ts", ["--facts", dir, ABO_WIDTH, "9"]),
      script("concept-item-preview.ts", ["--facts", dir, ABO_WIDTH, "2", "--api"]),
    ];
    check("both previews exit 2 on --abo-width 9 and on --abo-width 2 --api, before any file check",
      widths.every((r, i) => r.status === 2 && r.stderr.includes(i % 2 ? "excludes --api" : "1 to 8") && !/no file|holds no preview|intake-stage/.test(r.stderr))
      && fs.readdirSync(dir).sort().join() === before, widths.map((r) => [r.status, r.stderr.slice(0, 200)]));
    const teamUsage = script("concept-team-preview.ts", []);
    check("… and both usage lines name --abo-width", teamUsage.status === 2 && teamUsage.stderr.includes("[--abo-width 1-8]") && itemUsage.stderr.includes("[--abo-width 1-8]"),
      [teamUsage.stderr.slice(0, 300), itemUsage.stderr.slice(0, 300)]);
    // --pace is parsed as early: a bad pace or --api exits 2 before any file is read or written; a good
    // one (with a width) passes the flags and stops only at the missing lecture or facts.
    const paces = [
      script("concept-team-preview.ts", ["--file", "streuung.pdf", "--stage", "verify", PACE, "0"]),
      script("concept-team-preview.ts", ["--file", "streuung.pdf", "--stage", "verify", PACE, "2", "--api"]),
      script("concept-item-preview.ts", ["--facts", dir, PACE, "1001"]),
      script("concept-item-preview.ts", ["--facts", dir, PACE, "2", "--api"]),
    ];
    check("both previews exit 2 on --pace 0 or 1001 and on --pace 2 --api, before any file check",
      paces.every((r, i) => r.status === 2 && r.stderr.includes(i % 2 ? "excludes --api" : "1 to 1000") && !/no file|holds no preview|intake-stage/.test(r.stderr))
      && fs.readdirSync(dir).sort().join() === before, paces.map((r) => [r.status, r.stderr.slice(0, 200)]));
    const goodTeam = script("concept-team-preview.ts", ["--file", "streuung.pdf", "--stage", "verify", PACE, "200", ABO_WIDTH, "6"]);
    const goodItem = script("concept-item-preview.ts", ["--facts", dir, PACE, "200", ABO_WIDTH, "6"]);
    check("… --pace 200 --abo-width 6 is accepted by both: they stop at the missing lecture or facts, nothing written",
      goodTeam.status === 2 && goodTeam.stderr.includes("no file streuung.pdf") && goodItem.status === 2 && goodItem.stderr.includes("intake-stage")
      && !/--pace|--abo-width/.test(goodTeam.stderr.split("\n")[0] + goodItem.stderr.split("\n")[0]) && fs.readdirSync(dir).sort().join() === before,
      [goodTeam.stderr.slice(0, 200), goodItem.stderr.slice(0, 200)]);
    check("… and both usage lines name --pace", teamUsage.stderr.includes("[--pace 1-1000]") && itemUsage.stderr.includes("[--pace 1-1000]"));
    // The wiring the children never reach: each script hands isolate the width and its ONE drain call
    // the paced policy, and prints both on the model line (whitespace-collapsed source).
    const wiring = ["concept-team-preview.ts", "concept-item-preview.ts"].map((name) => {
      const src = fs.readFileSync(path.join(repo, "scripts", name), "utf8").replace(/\s+/g, " ");
      return [name, src.includes("aboWidth: WIDTH.width"), src.includes("const team = pacedTeam(CONCEPT_POLICY.team, PACE.pace);"),
        src.split("runDrainSlice(").length === 2 && src.includes("runDrainSlice(userId, systemTeamClock, generate, { registry, team, rekick: async () => false })"),
        src.includes("${sessionsPerLogin()} Abo sessions and ${team.loginBackgroundCallsPerHour} background calls/h per login")];
    });
    check("both scripts pass the width to isolate and the paced policy to their one drain call, and print both on the model line",
      wiring.every((r) => r.slice(1).every(Boolean)), wiring);

    // cloudLoginTmp after a hard stop: a child holds a token home (as createCliHome) and an "agy" that
    // writes into it a second later unless killed, then stops as named; the TMPDIR must be gone. Plain
    // node with tsx's loader: the tsx CLI's own signal relay (which exits through process.exit too)
    // must not stand in for the helper's handlers.
    const holder = path.join(dir, "hold.ts");
    fs.writeFileSync(holder, [
      `import { spawn } from "node:child_process"; import fs from "node:fs"; import os from "node:os"; import path from "node:path";`,
      `import { cloudLoginTmp } from ${JSON.stringify(path.join(repo, "scripts", "concept-preview-login.ts"))};`,
      `const dir = cloudLoginTmp(), home = fs.mkdtempSync(path.join(os.tmpdir(), "gemini-cli-home-"));`,
      `fs.mkdirSync(path.join(home, ".gemini")); fs.writeFileSync(path.join(home, ".gemini", "oauth_creds.json"), "fake-varianz-token", { mode: 0o600 });`,
      `spawn("sh", ["-c", 'sleep 1; mkdir -p "$0/.gemini"; echo fake > "$0/.gemini/oauth_creds.json"', home], { stdio: "ignore" });`,
      `console.log("HOLD " + JSON.stringify({ dir, mode: fs.statSync(dir).mode & 0o777, inside: home.startsWith(dir + path.sep) }));`,
      `const how = process.argv[2];`,
      `if (how === "term") process.kill(process.pid, "SIGTERM");`,
      `if (how === "hup") process.kill(process.pid, "SIGHUP");`,
      `if (how === "int") process.kill(process.pid, "SIGINT");`,
      `if (how === "drain") { let n = 0; process.on("SIGINT", () => (n++ ? process.exit(130) : console.log("stop")));`,
      `  process.kill(process.pid, "SIGINT"); setTimeout(() => process.kill(process.pid, "SIGINT"), 300); }`,
      `if (how === "error") setTimeout(() => { throw new Error("streuung"); }, 50);`,
    ].join("\n"));
    const hold = (how: string) => new Promise<{ how: string; status: number | null; out: string }>((resolve) => {
      const child = spawn(process.execPath, ["--import", pathToFileURL(require.resolve("tsx", { paths: [repo] })).href, holder, how],
        { cwd: dir, env: { ...(childEnv as NodeJS.ProcessEnv), TMPDIR: dir }, stdio: ["ignore", "pipe", "pipe"] });
      let out = "";
      child.stdout.on("data", (d) => (out += d));
      child.on("close", (status) => resolve({ how, status, out }));
    });
    const held = await Promise.all(["term", "hup", "int", "drain", "error"].map(hold));
    await new Promise((r) => setTimeout(r, 1_500));
    for (const h of held) {
      const line = h.out.split("\n").find((l) => l.startsWith("HOLD "));
      const info = line ? (JSON.parse(line.slice(5)) as { dir: string; mode: number; inside: boolean }) : null;
      const want = { term: 143, hup: 129, int: 130, drain: 130, error: 1 }[h.how];
      check(`cloudLoginTmp, ${h.how}: a 0700 TMPDIR holding the token home, gone with the script and its children (exit ${want})`,
        !!info && info.mode === 0o700 && info.inside && h.status === want && !fs.existsSync(info.dir) && h.out.includes(`tmp      ${info.dir}`)
        && (h.how !== "drain" || h.out.split("\n").filter((l) => l === "stop").length === 1), [h.status, h.out.slice(0, 300)]);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall preview-login checks passed");
}

void main();
