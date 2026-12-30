// @suite vpsdeploy
/**
 * The flat-rate server's deploy and clock — run with `npm run test:vpsdeploy`.
 *
 * Offline: `deploy-vps.sh` and `scripts/vps-cron.sh` run for real in a temp folder on stubbed `ssh`, `npm`, `node`,
 * `git`, `curl`, `sleep` and `logger`, with a stand-in `.env` and a clean environment (nothing of this shell's, no
 * network, no dotenv). Pins: the env file is deploy-gcp.sh's allowlist taken literally and travels on SSH's stdin only,
 * a dry run touches nothing and prints no value, the one-step modes do one step, the TraiNex probe sends the scraper's
 * own request, and the clock is off until switched on and keeps each secret off curl's command line. The database on the
 * server (VPS_DB=first|check, and setup|move for a move from Turso): it starts only with its key, a new server gets one
 * before the app's first build and .env learns its address without a value printed, the app next to it gets the internal
 * address, a deploy never puts the app back on data it left, and the move backs up, stops, copies and restarts in that
 * order. Where the server is comes from the command line or .env.server, and without it nothing runs.
 */
// SECTIONS (grep "^// §"):
//   §1 harness · §2 the files as text · §3 deploy-vps.sh · §4 scripts/vps-cron.sh
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TRAINEX_BASE } from "../src/lib/uni/trainex";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), "utf8");

// §1 harness
const ORIGIN = "https://lernen.example.test";
const HOST = "203.0.113.7";
/** Every secret value of the stand-in `.env`: none may show in an argv, on stdout or on stderr. */
const SECRETS = ["standin-turso-0001", "standin-nextauth-0002", "standin-google-0003", "MIIstandin0004", "standin0005", "standin-team-0006", "standin-db-0009"];
/** The server database's token as the stubbed server hands it out (the shape of a JWT). */
const DB_TOKEN = "eyJhbGciOiJFZERTQSJ9.eyJhIjoicncifQ.standin-db-0009";
const DB_PUBLIC = "https://db.lernen.example.test";
const ENV_FILE = [
  "DATABASE_URL=file:/nowhere/standin.db", "TURSO_DATABASE_URL=libsql://standin.example", "TURSO_AUTH_TOKEN=standin-turso-0001",
  "NEXTAUTH_SECRET=standin-nextauth-0002", "NEXTAUTH_URL=https://old.example.test", "GOOGLE_CLIENT_ID=standin-client", "GOOGLE_CLIENT_SECRET=standin-google-0003",
  "ADMIN_EMAILS=chef@example.test", "GEMINI_SUBSCRIPTION_EMAILS=chef@example.test",
  "GOOGLE_SERVICE_ACCOUNT_EMAIL=files@standin-project.iam.gserviceaccount.com",
  String.raw`GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nMIIstandin0004\n-----END PRIVATE KEY-----\n"`,
  `VAPID_EMAIL='mailto:o$wner "x"@example.test'`, "META_MODEL_API_KEY='LLM|123|standin0005'",
  "CONCEPT_TEAM_SECRET=standin-team-0006", "ALLOW_LOCAL_FILE_URLS=1", "GEMINI_CLI_LOCAL_LOGIN=1",
].join("\n") + "\n";

const SSH_STUB = `#!/bin/bash
n=$(( $(cat "$STUB_DIR/n" 2>/dev/null || echo 0) + 1 )); echo "$n" > "$STUB_DIR/n"
f="$STUB_DIR/ssh-$(printf '%03d' "$n")"
cmd="\${@: -1}"
printf '%s' "$*" > "$f.argv"
cat > "$f.stdin"
printf 'ssh %s\\n' "$(printf '%s' "$cmd" | head -n 1)" >> "$STUB_LOG"
case "$cmd" in
  *student_layout.cfm*) printf '%b' "$PROBE_HEAD" ;;
  "test -d "*) exit "\${SETUP_CODE:-0}" ;;
  "test -f /opt/srs/db/jwt.pub"*) exit "\${DB_STATE_CODE:-0}" ;;
  *"vps-db.sh check"*) exit "\${DB_CHECK_CODE:-0}" ;;
  "cat /opt/srs/db/token") printf '%s' "\${DB_TOKEN_STUB:-}" ;;
  "touch /opt/srs/db/live") exit "\${TOUCH_CODE:-0}" ;;
esac
exit 0
`;
const LOG_STUB = (name: string, tail = "") => `#!/bin/bash\nprintf '${name} %s\\n' "$*" >> "$STUB_LOG"\n${tail}`;
const GIT_STUB = `#!/bin/bash
case "$1" in
  rev-parse) exit "\${GIT_REPO_CODE:-0}" ;;
  rev-list) echo 0 ;;
  ls-files) printf 'ls-files %s\\n' "$*" >> "$STUB_LOG"; printf 'Dockerfile\\0package.json\\0deleted-but-tracked.txt\\0' ;;
esac
`;
/** node: logs its arguments; as the copy (scripts/vps-db-copy.mjs) it checks the tokens it got and, unless told to fail, switches .env as the real one does. */
const NODE_STUB = LOG_STUB("node", `case "$*" in
  *vps-db-copy.mjs*--env-only*)
    if [ "$COPY_TO_TOKEN" = "$DB_TOKEN_STUB" ] && [ "$COPY_TO_URL" = "${DB_PUBLIC}" ]; then echo "copy-env right" >> "$STUB_LOG"; else echo "copy-env wrong" >> "$STUB_LOG"; fi ;;
  *vps-db-copy.mjs*)
    if [ "$COPY_FROM_TOKEN" = standin-turso-0001 ] && [ "$COPY_TO_TOKEN" = "$DB_TOKEN_STUB" ] && [ "$COPY_TO_URL" = "${DB_PUBLIC}" ]; then echo "copy-env right" >> "$STUB_LOG"; else echo "copy-env wrong" >> "$STUB_LOG"; fi
    [ "\${COPY_CODE:-0}" = 0 ] || exit "$COPY_CODE"
    perl -pi -e 's|^TURSO_DATABASE_URL=.*|TURSO_DATABASE_URL=$ENV{COPY_TO_URL}|; s|^TURSO_AUTH_TOKEN=.*|TURSO_AUTH_TOKEN=$ENV{COPY_TO_TOKEN}|' .env ;;
esac
`);
const CRON_CURL_STUB = `#!/bin/bash
printf 'curl-argv %s\\n' "$*" >> "$STUB_LOG"
printf 'curl-stdin %s\\n' "$(cat)" >> "$STUB_LOG"
printf '%s' "$CURL_CODE"
[ "$CURL_CODE" != "000" ]
`;

interface SshCall { argv: string; stdin: Buffer }
function inTemp<T>(prefix: string, stubs: Record<string, string>, body: (t: string, env: Record<string, string>) => T): T {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try {
    for (const d of ["bin", "stub", "scripts", "src/lib/uni"]) fs.mkdirSync(path.join(t, d), { recursive: true });
    for (const [name, text] of Object.entries(stubs)) {
      fs.writeFileSync(path.join(t, "bin", name), text);
      fs.chmodSync(path.join(t, "bin", name), 0o755);
    }
    fs.writeFileSync(path.join(t, "stub.log"), "");
    // a clean env: nothing of this shell's reaches the script
    return body(t, { PATH: `${path.join(t, "bin")}:/usr/bin:/bin`, HOME: t, STUB_LOG: path.join(t, "stub.log"), STUB_DIR: path.join(t, "stub") });
  } finally {
    fs.rmSync(t, { recursive: true, force: true });
  }
}

function runDeploy(knobs: Record<string, string>, dotenv = ENV_FILE, server = "") {
  const stubs = { ssh: SSH_STUB, npm: LOG_STUB("npm"), node: NODE_STUB, git: GIT_STUB, curl: LOG_STUB("curl", `printf '%s' "\${HEALTH_CODE:-200}"\n`), sleep: "#!/bin/bash\n" };
  return inTemp("vps-deploy-", stubs, (t, env) => {
    for (const f of ["deploy-vps.sh", "deploy-gcp.sh", "scripts/vps-bootstrap.sh", "scripts/vps-compose.yml", "scripts/vps-Caddyfile", "scripts/vps-cron.sh", "scripts/vps-crontab",
      "scripts/vps-db.sh", "scripts/vps-db.mjs", "scripts/vps-db-crontab", "scripts/vps-db-copy.mjs", "src/lib/uni/trainex.ts"]) {
      fs.copyFileSync(path.join(process.cwd(), f), path.join(t, f));
    }
    fs.writeFileSync(path.join(t, "Dockerfile"), "FROM scratch\n");
    fs.writeFileSync(path.join(t, "package.json"), "{}\n");
    if (dotenv) fs.writeFileSync(path.join(t, ".env"), dotenv);
    if (server) fs.writeFileSync(path.join(t, ".env.server"), server);
    const r = spawnSync("/bin/bash", [path.join(t, "deploy-vps.sh")], { encoding: "utf8", input: "", env: { ...env, ...knobs } as unknown as NodeJS.ProcessEnv });
    const names = fs.readdirSync(path.join(t, "stub")).filter((n) => n.endsWith(".argv")).sort();
    const ssh: SshCall[] = names.map((n) => ({ argv: fs.readFileSync(path.join(t, "stub", n), "utf8"), stdin: fs.readFileSync(path.join(t, "stub", n.replace(/\.argv$/, ".stdin"))) }));
    // the source stream, listed by the real tar
    const src = ssh.find((c) => c.argv.includes("src.new"));
    let shipped: string[] = [];
    if (src) {
      fs.writeFileSync(path.join(t, "src.tgz"), src.stdin);
      shipped = spawnSync("/usr/bin/tar", ["-tzf", path.join(t, "src.tgz")], { encoding: "utf8" }).stdout.split("\n").filter(Boolean).sort();
    }
    const dotenvAfter = fs.existsSync(path.join(t, ".env")) ? fs.readFileSync(path.join(t, ".env"), "utf8") : "";
    return { code: r.status, out: r.stdout, err: r.stderr, log: fs.readFileSync(path.join(t, "stub.log"), "utf8").split("\n").filter(Boolean), ssh, shipped, dotenvAfter };
  });
}
type Run = ReturnType<typeof runDeploy>;
const leaks = (r: Run) => SECRETS.filter((s) => r.out.includes(s) || r.err.includes(s) || r.ssh.some((c) => c.argv.includes(s)) || r.log.some((l) => l.includes(s)));
const envFileOf = (r: Run) => r.ssh.find((c) => c.argv.includes("app.env.new"))?.stdin.toString("utf8") ?? "";
const valueOf = (file: string, name: string) => file.split("\n").find((l) => l.startsWith(`${name}=`))?.slice(name.length + 1);

function runCron(job: string, o: { clock?: boolean; lines?: string[]; code?: string } = {}) {
  return inTemp("vps-cron-", { curl: CRON_CURL_STUB, logger: LOG_STUB("logger") }, (t, env) => {
    fs.writeFileSync(path.join(t, "app.env"), (o.lines ?? [`NEXTAUTH_URL=${ORIGIN}`, "UNI_SYNC_SECRET=standin-uni-0007", "DAILY_READING_SECRET=standin-daily-0008", "CONCEPT_TEAM_SECRET=standin-team-0006"]).join("\n") + "\n");
    if (o.clock !== false) fs.writeFileSync(path.join(t, "clock-on"), "");
    const r = spawnSync("/bin/bash", [path.join(process.cwd(), "scripts/vps-cron.sh"), job], { encoding: "utf8", input: "", env: { ...env, SRS_DIR: t, CURL_CODE: o.code ?? "202" } as unknown as NodeJS.ProcessEnv });
    return { code: r.status, log: fs.readFileSync(path.join(t, "stub.log"), "utf8").split("\n").filter(Boolean) };
  });
}

/** The live Cloud Scheduler jobs the server's clock replaces (docs/infrastructure.md › "Cloud Scheduler"). */
const JOBS = [
  { name: "uni-portal-sync", when: "7 * * * *", route: "/api/uni/worker", secret: "standin-uni-0007", body: "" },
  { name: "daily-reading-run", when: "0 19 * * *", route: "/api/library/daily", secret: "standin-daily-0008", body: '{"phase":"run"}' },
  { name: "daily-reading-notify", when: "0 20 * * *", route: "/api/library/daily", secret: "standin-daily-0008", body: '{"phase":"notify"}' },
  { name: "concept-team-tick", when: "*/10 * * * *", route: "/api/concepts/team/drain", secret: "standin-team-0006", body: '{"phase":"tick"}' },
];

function main() {
  // §2 the files as text
  console.log("§2 the files as text");
  const VS = read("deploy-vps.sh");
  const gcpNames = (/^ENV_NAMES="([^"]*)"$/m.exec(read("deploy-gcp.sh"))?.[1] ?? "").split(/\s+/).filter(Boolean);
  check("deploy-vps.sh carries no name list of its own: it reads deploy-gcp.sh › ENV_NAMES", !/^ENV_NAMES="[A-Z]/m.test(VS) && VS.includes(`sed -n 's/^ENV_NAMES="\\(.*\\)"$/\\1/p' deploy-gcp.sh`) && gcpNames.length > 30, gcpNames.length);
  check("the source is the worktree minus what git ignores (so .env never travels in it) and minus .claude/", VS.includes("git ls-files -z -co --exclude-standard -- . ':(exclude).claude'"));
  check("…packed without macOS file attributes (the server's tar warns once per file otherwise)", VS.includes("COPYFILE_DISABLE=1 tar --no-xattrs --null -T - -czf -"));
  const GS = read("deploy-gcp.sh");
  const chain = GS.slice(GS.indexOf("── The rented server follows"));
  check("deploy-gcp.sh ends by deploying the rented server, on $SKIP_SERVER (read before .env, readonly), never for an image deploy", GS.indexOf("bash ./deploy-vps.sh") > GS.indexOf("Deployment complete")
    && GS.indexOf('SKIP_SERVER="${SKIP_VPS:-}"') >= 0 && GS.indexOf('SKIP_SERVER="${SKIP_VPS:-}"') < GS.indexOf("source ./.env") && /^readonly .*\bSKIP_SERVER\b/m.test(GS)
    && chain.includes('if [ "$SKIP_SERVER" != "1" ] && [ "$REGION" = "europe-west3" ] && [ -z "$IMAGE" ]; then'));
  check("deploy-gcp.sh bills srs-saas per request since the switch (the server runs the after() work), and says so when it ends", /^FLAGS=\(.* --cpu-throttling /m.test(GS) && !/^FLAGS=\(.*--no-cpu-throttling/m.test(GS)
    && /^echo "Deployment complete .*Billed per request/m.test(GS));
  check("…the chained run carries none of Cloud Run's knobs and no one-step mode left in the shell", ["PUBLIC_ORIGIN", "DRY_RUN", "ROLLBACK", "VPS_PROBE", "VPS_BOOTSTRAP", "VPS_CLOCK"].every((k) => chain.includes(`-u ${k} `))
    && chain.includes("VPS_CHAINED=1 bash ./deploy-vps.sh"));
  const compose = read("scripts/vps-compose.yml");
  const appBlock = compose.slice(compose.indexOf("\n  app:"), compose.indexOf("\n  caddy:"));
  check("compose: the app's env file is taken literally, and only Caddy publishes a port", /path: \/opt\/srs\/app\.env\n\s+format: raw/.test(appBlock) && !appBlock.includes("ports:") && compose.slice(compose.indexOf("\n  caddy:")).includes('- "443:443"'));
  check("compose: uploads go onto the server's disk, into a folder no deploy touches", appBlock.includes("STORAGE_DIR: /data/files") && appBlock.includes("- /opt/srs/files:/data/files") && !gcpNames.includes("STORAGE_DIR"));
  check("git ignores .env and .env.server and keeps both templates; the example names every value a deploy asks for", (() => {
    const ignored = read(".gitignore").split("\n");
    const example = read(".env.example");
    return ignored.includes(".env*") && ignored.includes("!.env.example") && ignored.includes("!.env.server.example") && /^VPS_HOST=$/m.test(read(".env.server.example")) && /^PUBLIC_ORIGIN=$/m.test(read(".env.server.example"))
      && ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "NEXTAUTH_SECRET", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "ADMIN_EMAILS", "CONCEPT_TEAM_SECRET", "GEMINI_SUBSCRIPTION_EMAILS"].every((n) => new RegExp(`^${n}=$`, "m").test(example))
      && [...example.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].every((m) => gcpNames.includes(m[1]));
  })());
  check("Caddy never buffers and never cancels the request behind a client that hung up", /reverse_proxy app:3000 \{\n\t\tflush_interval -1\n\t\}/.test(read("scripts/vps-Caddyfile")));
  const tab = read("scripts/vps-crontab").split("\n").filter((l) => l && !l.startsWith("#"));
  check("the crontab is the four live Scheduler jobs, minute for minute, as root", tab.join("|") === JOBS.map((j) => `${j.when} root /opt/srs/vps-cron.sh ${j.name}`).join("|"), tab);
  check("…and every route it calls exists", JOBS.every((j) => fs.existsSync(path.join(process.cwd(), "src/app", j.route, "route.ts"))));
  const infra = read("docs/infrastructure.md");
  check("docs/infrastructure.md lists each of those jobs, and both docs say who runs the clock (the server, since 2026-11-26)", JOBS.every((j) => infra.includes(`| \`${j.name}\` |`)) && read("docs/flat-rate-server.md").startsWith("# The flat-rate server — it runs the clock")
    && infra.includes("the rented server's cron took over"));
  check("no Bearer on a curl command line in scripts/vps-cron.sh", !/curl[^\n]*Bearer/.test(read("scripts/vps-cron.sh")));
  const dbBlock = compose.slice(compose.indexOf("\n  db:"), compose.indexOf("\nvolumes:"));
  check("compose: the database is Turso's server pinned to a release AND its digest, in the db profile only, standalone, its key read-only", /image: ghcr\.io\/tursodatabase\/libsql-server:v\d+\.\d+\.\d+@sha256:[0-9a-f]{64}\n/.test(dbBlock)
    && dbBlock.includes('profiles: ["db"]') && dbBlock.includes('SQLD_NODE: "standalone"') && dbBlock.includes('SQLD_AUTH_JWT_KEY_FILE: "/run/srs-db/jwt.pub"') && dbBlock.includes("- /opt/srs/db/jwt.pub:/run/srs-db/jwt.pub:ro")
    && dbBlock.includes("- db_data:/var/lib/sqld") && /\n {2}db_data:\n?$/.test(compose.trimEnd() + "\n"), dbBlock.slice(0, 200));
  check("…it publishes no port (only Caddy does), and its response caps sit above sqld's 10MB/32MB", !dbBlock.includes("ports:") && /SQLD_MAX_RESPONSE_SIZE: "(\d+)MB"/.test(dbBlock)
    && Number(/SQLD_MAX_RESPONSE_SIZE: "(\d+)MB"/.exec(dbBlock)?.[1]) > 10 && Number(/SQLD_MAX_TOTAL_RESPONSE_SIZE: "(\d+)MB"/.exec(dbBlock)?.[1]) > 32);
  check("Caddy serves the database under db.<the app's name>, to the db container", /\ndb\.\{\$SRS_DOMAIN\} \{\n\treverse_proxy db:8080\n\}/.test(read("scripts/vps-Caddyfile")));
  const dbTab = read("scripts/vps-db-crontab").split("\n").filter((l) => l && !l.startsWith("#"));
  check("the database's backup has a crontab of its own: one line, nightly, as root", dbTab.join("|") === "30 3 * * * root /opt/srs/vps-db.sh backup", dbTab);
  check("deploy-vps.sh switches the db profile on only for a real PEM public key", VS.includes(`grep -q '^-----BEGIN PUBLIC KEY-----\\$' $APP_DIR/db/jwt.pub; then DBP='--profile db'; fi`));

  // §3 deploy-vps.sh
  console.log("§3 deploy-vps.sh, run on a stubbed ssh");
  const base = { VPS_HOST: HOST, PUBLIC_ORIGIN: ORIGIN };
  for (const [label, knobs] of [
    ["an empty VPS_HOST", { VPS_HOST: "", PUBLIC_ORIGIN: ORIGIN }], ["an empty PUBLIC_ORIGIN", { VPS_HOST: HOST, PUBLIC_ORIGIN: "" }], ["an http:// origin", { VPS_HOST: HOST, PUBLIC_ORIGIN: "http://lernen.example.test" }],
    ["an origin with a path", { VPS_HOST: HOST, PUBLIC_ORIGIN: `${ORIGIN}/app` }], ["a host with a space", { VPS_HOST: "a b", PUBLIC_ORIGIN: ORIGIN }], ["VPS_CLOCK=maybe", { ...base, VPS_CLOCK: "maybe" }],
  ] as const) {
    const r = runDeploy(knobs);
    check(`${label}: exit 1 before anything runs`, r.code === 1 && r.log.length === 0 && r.err.includes("ABBRUCH"), { code: r.code, log: r.log });
  }
  {
    const r = runDeploy({ ...base, DRY_RUN: "1" });
    const listed = [...r.out.matchAll(/^ {2}([A-Z0-9_]+)=<(set|empty)>$/gm)].map((m) => m[1]);
    check("DRY_RUN: exit 0, no ssh, no npm, no migration", r.code === 0 && r.log.length === 0, { code: r.code, log: r.log, err: r.err });
    check("…it lists deploy-gcp.sh's names in order plus SPEECH_PROJECT_ID, and no secret", listed.join(" ") === [...gcpNames, "SPEECH_PROJECT_ID"].join(" ") && leaks(r).length === 0 && r.out.includes(`NEXTAUTH_URL=${ORIGIN}`), { listed: listed.length, leaks: leaks(r) });
  }
  {
    const r = runDeploy({ DRY_RUN: "1" });
    check("no knob and no .env.server: exit 1, nothing runs, it says where the address belongs — no server is built in", r.code === 1 && r.log.length === 0 && r.err.includes("VPS_HOST ist leer") && r.err.includes(".env.server"), { code: r.code, err: r.err });
  }
  {
    const file = `# mein Server\nVPS_HOST=${HOST}\nVPS_USER="lerner"\nPUBLIC_ORIGIN='${ORIGIN}'\r\n`;
    const r = runDeploy({ DRY_RUN: "1" }, ENV_FILE, file);
    const wins = runDeploy({ DRY_RUN: "1", VPS_HOST: "203.0.113.9" }, ENV_FILE, file);
    const empty = runDeploy({ DRY_RUN: "1", VPS_HOST: "" }, ENV_FILE, file);
    check(".env.server names the server, quoted or not, with a Windows line end or without", r.code === 0 && r.log.length === 0 && r.out.includes(`Target:  lerner@${HOST} (/opt/srs)`) && r.out.includes(`NEXTAUTH_URL=${ORIGIN}\n`), { code: r.code, err: r.err, out: r.out.split("\n").slice(0, 6) });
    check("…the command line wins over it, also with an empty value", wins.out.includes("Target:  lerner@203.0.113.9") && empty.code === 1 && empty.err.includes("VPS_HOST ist leer"), { wins: wins.out.split("\n").slice(0, 3), empty: empty.err });
  }
  for (const name of ["GOOGLE_CLIENT_ID", "ADMIN_EMAILS", "CONCEPT_TEAM_SECRET", "TURSO_DATABASE_URL"]) {
    const r = runDeploy(base, ENV_FILE.replace(new RegExp(`^${name}=.*$`, "m"), `${name}=`));
    check(`${name} empty: exit 1 naming it, nothing sent, no migration`, r.code === 1 && r.err.includes(`${name} ist leer`) && r.ssh.length === 0 && !r.log.includes("node migrate-turso.mjs"), { code: r.code, err: r.err });
  }
  {
    const r = runDeploy(base, ENV_FILE.replace(/^GEMINI_SUBSCRIPTION_EMAILS=.*$/m, "GEMINI_SUBSCRIPTION_EMAILS="));
    check("neither a Gemini-Abo address nor an API key: exit 1 — the app could read and grade nothing", r.code === 1 && r.err.includes("GEMINI_SUBSCRIPTION_EMAILS und GEMINI_API_KEY") && r.ssh.length === 0, { code: r.code, err: r.err });
  }
  {
    const r = runDeploy({ ...base, GIT_REPO_CODE: "128" });
    check("a folder that is no git checkout (a ZIP download): exit 1, no source sent, no build", r.code === 1 && r.err.includes("git clone") && r.shipped.length === 0 && !r.ssh.some((c) => c.argv.includes("docker build")), { code: r.code, err: r.err });
  }
  {
    const r = runDeploy(base);
    const env = envFileOf(r);
    const step = (re: RegExp) => r.log.findIndex((l) => re.test(l));
    check("a deploy: exit 0; typecheck, tests, the setup check, the migration, the source, then the build", r.code === 0
      && step(/^npm run typecheck$/) === 0 && step(/^npm test$/) === 1 && step(/^ssh test -d \/opt\/srs/) > 1 && step(/^node migrate-turso\.mjs$/) > step(/^ssh test -d/)
      && step(/^ssh set -e; rm -rf \/opt\/srs\/src\.new/) > step(/^node migrate/) && step(/^ssh set -e$/) > step(/app\.env\.new/), { code: r.code, err: r.err, log: r.log });
    check("…the source stream holds the listed files that exist, nothing else", r.shipped.join(" ") === "Dockerfile package.json", r.shipped);
    check("…the env file has deploy-gcp.sh's names in order plus SPEECH_PROJECT_ID, written owner-only", env.trimEnd().split("\n").map((l) => l.split("=")[0]).join(" ") === [...gcpNames, "SPEECH_PROJECT_ID"].join(" ")
      && (r.ssh.find((c) => c.argv.includes("app.env.new"))?.argv.includes("umask 077") ?? false));
    check("…values are literal: escaped line breaks, a $ and quotes arrive as written", valueOf(env, "GOOGLE_PRIVATE_KEY") === String.raw`-----BEGIN PRIVATE KEY-----\nMIIstandin0004\n-----END PRIVATE KEY-----\n`
      && valueOf(env, "VAPID_EMAIL") === 'mailto:o$wner "x"@example.test', { key: valueOf(env, "GOOGLE_PRIVATE_KEY"), mail: valueOf(env, "VAPID_EMAIL") });
    check("…the computed values: the new origin, the b64: Meta key, the speech project", valueOf(env, "NEXTAUTH_URL") === ORIGIN
      && valueOf(env, "META_MODEL_API_KEY") === `b64:${Buffer.from("LLM|123|standin0005").toString("base64")}` && valueOf(env, "SPEECH_PROJECT_ID") === "standin-project", env.split("\n").filter((l) => /^(NEXTAUTH_URL|SPEECH)/.test(l)));
    check("…a name outside the allowlist never reaches the server", !env.includes("ALLOW_LOCAL_FILE_URLS") && !env.includes("GEMINI_CLI_LOCAL_LOGIN"));
    check("…no secret in any ssh argv, on stdout or on stderr", leaks(r).length === 0, leaks(r));
    const build = r.ssh.find((c) => c.argv.includes("docker build"))?.argv ?? "";
    check("…the build keeps the image before it as srs-app:prev, then starts the new one and waits for it", build.indexOf("docker tag srs-app:live srs-app:prev") > build.indexOf("docker build -t srs-app:new src")
      && build.indexOf("up -d --remove-orphans") > build.indexOf("docker tag srs-app:new srs-app:live") && build.includes("http://127.0.0.1:3000/manifest.json") && build.includes("ROLLBACK=1 ./deploy-vps.sh"));
    check("…Caddy's site is the origin's host", r.ssh.find((c) => c.argv.includes("compose.env"))?.stdin.toString("utf8") === "SRS_DOMAIN=lernen.example.test\n");
  }
  {
    const r = runDeploy({ ...base, VPS_CHAINED: "1" });
    check("VPS_CHAINED=1 (both just passed on this worktree): no second preflight; the migration check, the source and the build still run", r.code === 0 && !r.log.some((l) => l.startsWith("npm"))
      && r.log.includes("node migrate-turso.mjs") && r.shipped.join(" ") === "Dockerfile package.json" && r.ssh.some((c) => c.argv.includes("docker build")), { code: r.code, log: r.log.slice(0, 4) });
  }
  {
    const r = runDeploy(base, ENV_FILE + "SCRIBBLE_ALLOWED_EMAILS=$'a@example.test\\nb@example.test'\n");
    check("a line break inside a value: exit 1, no env file, no migration", r.code === 1 && envFileOf(r) === "" && !r.log.includes("node migrate-turso.mjs") && r.err.includes("SCRIBBLE_ALLOWED_EMAILS"), { code: r.code, err: r.err });
  }
  {
    const r = runDeploy(base, "");
    check("no .env: exit 1 after the preflight, no ssh", r.code === 1 && r.ssh.length === 0 && r.err.includes(".env fehlt"), { code: r.code });
  }
  {
    const r = runDeploy({ ...base, SETUP_CODE: "1" });
    check("a server that is not set up: exit 1 naming VPS_BOOTSTRAP, no migration, nothing sent", r.code === 1 && r.err.includes("VPS_BOOTSTRAP=1") && !r.log.includes("node migrate-turso.mjs") && r.ssh.length === 1, { code: r.code, ssh: r.ssh.length });
  }
  // the database on the server
  const onServer = ENV_FILE.replace("TURSO_DATABASE_URL=libsql://standin.example", `TURSO_DATABASE_URL=${DB_PUBLIC}`);
  const ssh = (r: Run, needle: string) => r.ssh.find((c) => c.argv.includes(needle))?.argv ?? "";
  {
    const r = runDeploy(base);
    const build = ssh(r, "docker build");
    check("a deploy on Turso: the app's env file keeps .env's database; the build starts the db profile only for a real key", valueOf(envFileOf(r), "TURSO_DATABASE_URL") === "libsql://standin.example"
      && build.includes("DBP=''; if [ -f /opt/srs/db/jwt.pub ]") && build.includes("--env-file /opt/srs/compose.env $DBP up -d --remove-orphans"), build.slice(-400));
    check("…and it ships the database's job, its tool and its own crontab", ssh(r, "cat > /opt/srs/vps-db.sh && chmod 755") !== "" && ssh(r, "cat > /opt/srs/vps-db.mjs") !== "" && ssh(r, "tee /etc/cron.d/srs-db") !== ""
      && r.ssh.find((c) => c.argv.includes("tee /etc/cron.d/srs-db"))?.stdin.toString("utf8") === read("scripts/vps-db-crontab"));
  }
  {
    const r = runDeploy({ ...base, SETUP_CODE: "11" }, onServer);
    const env = envFileOf(r);
    check("data on the server and .env naming it: the app there gets the compose network's address, the same token, and the migration runs against the public name",
      r.code === 0 && valueOf(env, "TURSO_DATABASE_URL") === "http://db:8080" && valueOf(env, "TURSO_AUTH_TOKEN") === "standin-turso-0001" && r.log.includes("node migrate-turso.mjs") && leaks(r).length === 0, { code: r.code, err: r.err });
  }
  {
    const r = runDeploy({ ...base, SETUP_CODE: "0" }, onServer);
    check(".env naming the server's database before it is ready: exit 1 naming VPS_DB=first and VPS_DB=move — no migration, no env file, no build", r.code === 1 && r.err.includes("VPS_DB=first") && r.err.includes("VPS_DB=move")
      && !r.log.includes("node migrate-turso.mjs") && envFileOf(r) === "" && ssh(r, "docker build") === "", { code: r.code, err: r.err });
  }
  {
    const r = runDeploy({ ...base, SETUP_CODE: "11" });
    check("data on the server but .env naming Turso: exit 1 — the deploy would put the app back on the old data; no migration, no env file, no build", r.code === 1 && r.err.includes(`TURSO_DATABASE_URL=${DB_PUBLIC}`)
      && !r.log.includes("node migrate-turso.mjs") && envFileOf(r) === "" && ssh(r, "docker build") === "", { code: r.code, err: r.err });
  }
  {
    const a = runDeploy({ ...base, DRY_RUN: "1" }, onServer);
    const b = runDeploy({ ...base, DRY_RUN: "1" });
    check("DRY_RUN says where the database is, and nothing else changes", a.code === 0 && a.out.includes("Datenbank: auf dem Server") && b.out.includes("Datenbank: nicht auf dem Server") && a.log.length === 0 && leaks(a).length === 0);
  }
  {
    const r = runDeploy({ ...base, VPS_DB: "maybe" });
    check("VPS_DB=maybe: exit 1 before anything runs", r.code === 1 && r.log.length === 0 && r.err.includes("VPS_DB"));
  }
  // a new server: VPS_DB=first
  const fresh = ENV_FILE.replace("TURSO_DATABASE_URL=libsql://standin.example", "TURSO_DATABASE_URL=").replace("TURSO_AUTH_TOKEN=standin-turso-0001", "TURSO_AUTH_TOKEN=");
  {
    const r = runDeploy({ ...base, VPS_DB: "first", DB_TOKEN_STUB: DB_TOKEN }, fresh);
    const at = (needle: string) => r.ssh.findIndex((c) => c.argv.includes(needle));
    const step = (re: RegExp) => r.log.findIndex((l) => re.test(l));
    const start = ssh(r, " up -d --no-deps db caddy");
    check("VPS_DB=first: no preflight, no migration, no build; the files, the key, the database with Caddy but without the app, the check, the public name, .env, db/live — in that order", r.code === 0
      && !r.log.some((l) => l.startsWith("npm") || l.includes("migrate")) && ssh(r, "docker build") === "" && at("cat > /opt/srs/compose.yml") < at("/opt/srs/vps-db.sh keys") && at("/opt/srs/vps-db.sh keys") < at(" up -d --no-deps db caddy")
      && start.includes("if [ -z \"$DBP\" ]; then echo 'ABBRUCH") && step(/vps-db\.sh check$/) < step(/^curl .*\/health$/) && step(/^curl .*\/health$/) < step(/^node scripts\/vps-db-copy\.mjs --env-only \.env$/)
      && step(/^node scripts/) < step(/^ssh touch \/opt\/srs\/db\/live$/) && r.out.includes("./deploy-vps.sh"), { code: r.code, err: r.err, log: r.log });
    check("…an app.env Compose can read is made only when there is none, owner-only", ssh(r, "app.env").includes("umask 077; test -e /opt/srs/app.env || : > /opt/srs/app.env"), ssh(r, "app.env"));
    check("…the tool that writes .env got the server's address and token on its environment; no token in any argv, on stdout or on stderr", r.log.includes("copy-env right") && leaks(r).length === 0, { log: r.log.filter((l) => l.startsWith("copy-env")), leaks: leaks(r) });
    check("…the folder for the uploaded files belongs to the app's own user", ssh(r, "/opt/srs/files").includes("install -d -o 1001 -g 1001 -m 0750 /opt/srs/files") && /USER nextjs/.test(read("Dockerfile")) && /useradd --system --uid 1001 --gid nodejs nextjs/.test(read("Dockerfile")));
    const again = runDeploy({ ...base, VPS_DB: "first", DB_TOKEN_STUB: DB_TOKEN }, onServer);
    check("…run a second time, with .env already naming it: the same steps, exit 0", again.code === 0 && again.log.includes("copy-env right") && ssh(again, "touch /opt/srs/db/live") !== "", { code: again.code, err: again.err });
  }
  {
    const turso = runDeploy({ ...base, VPS_DB: "first", DB_TOKEN_STUB: DB_TOKEN });
    const noEnv = runDeploy({ ...base, VPS_DB: "first", DB_TOKEN_STUB: DB_TOKEN }, "");
    check("VPS_DB=first refuses before the first ssh: .env naming another database, no .env at all", turso.code === 1 && turso.ssh.length === 0 && turso.err.includes("andere Datenbank") && noEnv.code === 1 && noEnv.ssh.length === 0 && noEnv.err.includes(".env.example"), [turso.err, noEnv.err]);
    const bare = runDeploy({ ...base, VPS_DB: "first", DB_TOKEN_STUB: DB_TOKEN, SETUP_CODE: "10" }, fresh);
    check("…on a server that is not set up: one ssh call, exit 1 naming VPS_BOOTSTRAP", bare.code === 1 && bare.ssh.length === 1 && bare.err.includes("VPS_BOOTSTRAP=1"), { code: bare.code, err: bare.err });
    const unsafe = runDeploy({ ...base, VPS_DB: "first", DB_TOKEN_STUB: DB_TOKEN, DB_CHECK_CODE: "1" }, fresh);
    const hidden = runDeploy({ ...base, VPS_DB: "first", DB_TOKEN_STUB: DB_TOKEN, HEALTH_CODE: "502" }, fresh);
    const odd = runDeploy({ ...base, VPS_DB: "first", DB_TOKEN_STUB: "<html>" }, fresh);
    const untouched = (x: Run) => x.code === 1 && x.dotenvAfter === fresh && !x.log.some((l) => l.startsWith("node")) && ssh(x, "touch /opt/srs/db/live") === "";
    check("…a failed check (the database stops again), a public name that does not answer, an answer that is no token: exit 1, .env unchanged, no db/live", untouched(unsafe) && ssh(unsafe, "$DBP stop db") !== "" && untouched(hidden) && hidden.err.includes("VPS_DB=first") && untouched(odd),
      [unsafe, hidden, odd].map((x) => ({ code: x.code, err: x.err.slice(0, 160), log: x.log.slice(-3) })));
  }
  {
    const r = runDeploy({ ...base, VPS_DB: "setup" });
    const at = (needle: string) => r.ssh.findIndex((c) => c.argv.includes(needle));
    const start = ssh(r, " up -d db");
    check("VPS_DB=setup: no preflight, no migration, no build; the files, then the key, then the database (only with a real key), then the check", r.code === 0 && !r.log.some((l) => l.startsWith("npm") || l.startsWith("node"))
      && ssh(r, "docker build") === "" && at("cat > /opt/srs/compose.yml") < at("/opt/srs/vps-db.sh keys") && at("/opt/srs/vps-db.sh keys") < at(" up -d db") && at(" up -d db") < at("/opt/srs/vps-db.sh check")
      && start.includes("if [ -z \"$DBP\" ]; then echo 'ABBRUCH") && start.includes("caddy reload") && r.out.includes("VPS_DB=move ./deploy-vps.sh") && envFileOf(r) === "", { code: r.code, err: r.err, log: r.log });
  }
  {
    const r = runDeploy({ ...base, VPS_DB: "setup", DB_CHECK_CODE: "1" });
    check("…a failed check stops the database again and exits 1; the app is never touched", r.code === 1 && ssh(r, "$DBP stop db") !== "" && !r.ssh.some((c) => / (stop|start|up -d[^\n]*) app\b/.test(c.argv)), { code: r.code, err: r.err });
  }
  {
    const r = runDeploy({ ...base, VPS_DB: "check" });
    check("VPS_DB=check: one ssh call (the check), no preflight, nothing written", r.code === 0 && r.ssh.length === 1 && r.ssh[0].argv.endsWith("/opt/srs/vps-db.sh check") && !r.log.some((l) => l.startsWith("npm")));
  }
  {
    const r = runDeploy({ ...base, VPS_DB: "move", SETUP_CODE: "11", DB_TOKEN_STUB: DB_TOKEN });
    const step = (re: RegExp) => r.log.findIndex((l) => re.test(l));
    const env = envFileOf(r);
    check("VPS_DB=move: the database's state, its check, a Turso backup, the token, the app stopped, the copy, db/live — in that order", r.code === 0
      && step(/^ssh test -f \/opt\/srs\/db\/jwt\.pub/) === 0 && step(/vps-db\.sh check$/) === 1 && step(/^npm run backup$/) === 2 && step(/^ssh cat \/opt\/srs\/db\/token$/) === 3
      && step(/ stop app/) === 4 && step(/^node scripts\/vps-db-copy\.mjs --switch-env \.env$/) === 5 && step(/^ssh touch \/opt\/srs\/db\/live$/) > 5, { code: r.code, err: r.err, log: r.log });
    check("…the copy got Turso's token and the server's on its environment, the server's public name as its target", r.log.includes("copy-env right"), r.log.filter((l) => l.startsWith("copy-env")));
    check("…then the env file names the compose network's address with the server's token, and the app alone is recreated — no build, no migration", valueOf(env, "TURSO_DATABASE_URL") === "http://db:8080"
      && valueOf(env, "TURSO_AUTH_TOKEN") === DB_TOKEN && ssh(r, "up -d --force-recreate app") !== "" && ssh(r, "docker build") === "" && !r.log.includes("node migrate-turso.mjs")
      && r.out.includes("geht verloren"), { env: env.split("\n").filter((l) => l.startsWith("TURSO")), log: r.log });
    check("…and no token in any ssh argv, on stdout or on stderr", leaks(r).length === 0, leaks(r));
  }
  {
    const r = runDeploy({ ...base, VPS_DB: "move", DB_TOKEN_STUB: DB_TOKEN, COPY_CODE: "1" });
    check("VPS_DB=move, a copy that fails: the app starts again on Turso, .env and the env file untouched, no db/live, exit 1", r.code === 1 && ssh(r, " start app") !== ""
      && r.dotenvAfter === ENV_FILE && envFileOf(r) === "" && ssh(r, "touch /opt/srs/db/live") === "", { code: r.code, log: r.log });
  }
  {
    const r = runDeploy({ ...base, VPS_DB: "move", SETUP_CODE: "11", DB_TOKEN_STUB: DB_TOKEN, TOUCH_CODE: "255" });
    check("VPS_DB=move, db/live not written after the copy and the switch: exit 1 with the two commands that finish it, no env file", r.code === 1 && r.err.includes("touch /opt/srs/db/live — dann ./deploy-vps.sh")
      && envFileOf(r) === "" && r.dotenvAfter.includes(`TURSO_DATABASE_URL=${DB_PUBLIC}`), { code: r.code, err: r.err });
  }
  {
    const r = runDeploy({ ...base, VPS_DB: "move", DB_STATE_CODE: "20", DB_TOKEN_STUB: DB_TOKEN });
    const s21 = runDeploy({ ...base, VPS_DB: "move", DB_STATE_CODE: "21", DB_TOKEN_STUB: DB_TOKEN });
    const bad = runDeploy({ ...base, VPS_DB: "move", DB_CHECK_CODE: "1", DB_TOKEN_STUB: DB_TOKEN });
    const done = runDeploy({ ...base, VPS_DB: "move", DB_TOKEN_STUB: DB_TOKEN }, onServer);
    const untouched = (x: Run) => x.code === 1 && !x.log.some((l) => / (stop|start) app|vps-db-copy|npm run backup/.test(l));
    check("VPS_DB=move refuses, before any backup, stop or copy: no database set up (VPS_DB=setup), data already there, a failed check, .env already moved",
      untouched(r) && r.err.includes("VPS_DB=setup") && untouched(s21) && s21.err.includes("db/live") && untouched(bad) && untouched(done) && done.ssh.length === 0,
      [r, s21, bad, done].map((x) => ({ code: x.code, err: x.err.slice(0, 120) })));
  }
  const agent = /"User-Agent": "([^"]+)"/.exec(read("src/lib/uni/trainex.ts"))?.[1] ?? "";
  {
    const r = runDeploy({ VPS_HOST: HOST, VPS_PROBE: "1", PROBE_HEAD: "HTTP/2 200\\r\\nserver: cloudflare\\r\\n" });
    check("VPS_PROBE, three login pages: exit 0, the scraper's own address and browser name, no preflight", r.code === 0 && r.ssh.length === 3 && agent.length > 40
      && r.ssh.every((c) => c.argv.includes(`'${TRAINEX_BASE}/navigation/student_layout.cfm'`) && c.argv.includes(`-A '${agent}'`)) && !r.log.some((l) => l.startsWith("npm")), { code: r.code, out: r.out });
  }
  {
    const r = runDeploy({ VPS_HOST: HOST, VPS_PROBE: "1", PROBE_HEAD: "HTTP/2 403\\r\\ncf-mitigated: challenge\\r\\n" });
    check("VPS_PROBE, a Cloudflare challenge: exit 1, and it says the Uni tab gets nothing from here", r.code === 1 && r.out.includes("403 (cf-mitigated: challenge)") && r.err.includes("bekommt von hier keine Daten"), { code: r.code, out: r.out });
  }
  {
    const on = runDeploy({ VPS_HOST: HOST, VPS_CLOCK: "on" });
    const off = runDeploy({ VPS_HOST: HOST, VPS_CLOCK: "off" });
    check("VPS_CLOCK: on creates the marker, off removes it — one ssh call each, nothing else", on.code === 0 && off.code === 0 && on.ssh.length === 1 && off.ssh.length === 1
      && on.ssh[0].argv.endsWith("touch /opt/srs/clock-on") && off.ssh[0].argv.endsWith("rm -f /opt/srs/clock-on") && on.log.length === 1, { on: on.log, off: off.log });
  }
  {
    const r = runDeploy({ VPS_HOST: HOST, ROLLBACK: "1" });
    const a = r.ssh[0]?.argv ?? "";
    check("ROLLBACK: swaps srs-app:live and srs-app:prev and restarts the app — no preflight, no build", r.code === 0 && r.ssh.length === 1 && a.indexOf("docker tag srs-app:prev srs-app:live") > a.indexOf("docker tag srs-app:live srs-app:undone")
      && a.includes("up -d app") && !a.includes("docker build") && !r.log.some((l) => l.startsWith("npm")), { code: r.code, log: r.log });
  }
  {
    const r = runDeploy({ VPS_HOST: HOST, VPS_BOOTSTRAP: "1" });
    check("VPS_BOOTSTRAP: copies scripts/vps-bootstrap.sh over, then runs it with no stdin to lose", r.code === 0 && r.ssh.length === 2 && r.ssh[0].stdin.toString("utf8") === read("scripts/vps-bootstrap.sh")
      && r.ssh[1].argv.includes('bash "$HOME/srs-bootstrap.sh" </dev/null'), { code: r.code, ssh: r.ssh.length });
  }

  // §4 scripts/vps-cron.sh
  console.log("§4 scripts/vps-cron.sh, run on a stubbed curl");
  for (const j of JOBS) {
    const r = runCron(j.name);
    const argv = r.log.find((l) => l.startsWith("curl-argv")) ?? "";
    check(`${j.name}: POSTs ${j.route} with its body; the secret on curl's stdin only`, r.code === 0 && argv.endsWith(` ${ORIGIN}${j.route}`) && argv.includes(`--data ${j.body}`) && argv.includes("-X POST")
      && !r.log.some((l) => !l.startsWith("curl-stdin") && l.includes(j.secret)) && r.log.includes(`curl-stdin header = "Authorization: Bearer ${j.secret}"`), r.log);
  }
  {
    const r = runCron("concept-team-tick", { clock: false });
    check("the clock is off without /opt/srs/clock-on: exit 0, curl never called", r.code === 0 && r.log.length === 0, r);
  }
  {
    const r = runCron("concept-team-tick", { lines: [`NEXTAUTH_URL=${ORIGIN}`, "CONCEPT_TEAM_SECRET="] });
    check("an empty secret skips the job (the route is closed anyway): exit 0, curl never called", r.code === 0 && !r.log.some((l) => l.startsWith("curl")), r);
  }
  {
    const r = runCron("uni-portal-sync", { lines: [`NEXTAUTH_URL=${ORIGIN}`, "UNI_SYNC_SECRET=standin-uni-0007"] });
    check("the portal's hourly sweep is this server's own", r.code === 0 && r.log.some((l) => l.startsWith("curl-argv") && l.includes(`${ORIGIN}/api/uni/worker`)), r);
  }
  {
    const r = runCron("concept-team-tick", { code: "401" });
    check("a refusal is a failure: exit 1 and a FAILED line", r.code === 1 && r.log.some((l) => /^logger .*concept-team-tick: FAILED 401$/.test(l)), r);
  }
  {
    const r = runCron("concept-team-tick", { code: "000" });
    check("no answer at all is a failure too", r.code === 1 && r.log.some((l) => l.includes("FAILED 000")), r);
  }
  {
    const r = runCron("concept-team-backstop");
    check("an unknown job: exit 2, curl never called", r.code === 2 && r.log.length === 0, r);
  }

  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

main();
