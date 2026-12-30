// @suite vpsdb
/**
 * The server database's own tools — run with `npm run test:vpsdb`.
 *
 * Offline, on temp files and a local stand-in server: `scripts/vps-db-copy.mjs` copies between two SQLite files
 * (`file:` URLs, the same @libsql/client the move uses), `scripts/vps-db.mjs` makes keys and talks to an HTTP stand-in
 * for the database and for Google's sign-in and bucket, `scripts/vps-db.sh` runs on a stubbed docker. Pins: an exact copy
 * (schema text, every row, a value past 2^53, a blob, a row larger than a batch, a child table created before its parent
 * with foreign keys enforced), a non-empty target refused, a half-done copy started over, .env switched through a
 * symlink with the old lines kept; a token that verifies against its key and survives a second `keys`; a check that fails
 * on an open database; a backup that lands on the box and in the bucket privately, prunes both, and refuses a torn dump
 * and a bucket a stranger can read.
 */
// SECTIONS (grep "^// §"):
//   §1 harness · §2 the copy · §3 .env · §4 keys and token · §5 check and backup · §6 scripts/vps-db.sh · §7 the real schema
import { createClient, type Client } from "@libsql/client";
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail, (_k, v) => (typeof v === "bigint" ? `${v}n` : v))}`}`); }
}

// §1 harness
const ROOT = process.cwd();
const NODE = process.execPath;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "vps-db-"));
/** A clean environment: nothing of this shell's (no Turso, no dotenv values) reaches a child. */
const CLEAN = { PATH: "/usr/bin:/bin", HOME: TMP };

function runCopy(from: string, to: string, args: string[] = [], extra: Record<string, string> = {}) {
  const r = spawnSync(NODE, [path.join(ROOT, "scripts/vps-db-copy.mjs"), ...args], {
    encoding: "utf8", cwd: TMP, env: { ...CLEAN, COPY_FROM_URL: `file:${from}`, COPY_TO_URL: `file:${to}`, ...extra } as unknown as NodeJS.ProcessEnv,
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function runAsync(cmd: string, args: string[], env: Record<string, string>): Promise<{ code: number | null; out: string; err: string }> {
  return new Promise((resolve) => {
    const c = spawn(cmd, args, { cwd: TMP, env: env as unknown as NodeJS.ProcessEnv });
    let out = "", err = "";
    c.stdout.on("data", (d) => (out += d));
    c.stderr.on("data", (d) => (err += d));
    c.on("close", (code) => resolve({ code, out, err }));
  });
}

const open = (file: string) => createClient({ url: `file:${file}`, intMode: "bigint" });
async function rowsOf(c: Client, table: string) {
  return (await c.execute(`SELECT * FROM "${table}" ORDER BY rowid`)).rows.map((r) => Array.from(r, (v) => (v instanceof ArrayBuffer ? `blob:${Buffer.from(v).toString("hex")}` : v)));
}
const same = (a: unknown, b: unknown) => JSON.stringify(a, (_k, v) => (typeof v === "bigint" ? `${v}n` : v)) === JSON.stringify(b, (_k, v) => (typeof v === "bigint" ? `${v}n` : v));

const BIG = BigInt("9007199254740993"); // 2^53 + 1: a JavaScript number cannot hold it
const LONG = "Mittelwert ".repeat(150_000); // 1.65 MB: larger than one write batch
/** Statistics only (root rule 12). The child table comes first: creation order is not parent order. */
async function makeSource(file: string, rows = 1_234) {
  const c = open(file);
  await c.migrate([
    `CREATE TABLE "Messung" ("id" TEXT NOT NULL PRIMARY KEY, "kursId" TEXT NOT NULL, "wert" REAL, "zaehler" INTEGER, "roh" BLOB, "notiz" TEXT,
      CONSTRAINT "Messung_kursId_fkey" FOREIGN KEY ("kursId") REFERENCES "Kurs" ("id") ON DELETE CASCADE ON UPDATE CASCADE)`,
    `CREATE TABLE "Kurs" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL)`,
    `CREATE TABLE "_srs_migrations" ("name" TEXT PRIMARY KEY, "appliedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  ]);
  const kurse = Array.from({ length: 5 }, (_, i) => ({ sql: `INSERT INTO "Kurs" VALUES (?, ?)`, args: [`k${i}`, `Statistik ${i + 1}: Varianz σ²`] }));
  const messungen = Array.from({ length: rows }, (_, i) => ({
    sql: `INSERT INTO "Messung" VALUES (?, ?, ?, ?, ?, ?)`,
    args: [`m${String(i).padStart(5, "0")}`, `k${i % 5}`, i % 7 === 0 ? null : i / 3, i === 0 ? BIG : BigInt(i), i % 50 === 0 ? new Uint8Array([0, 255, i % 256]).buffer : null, i === 17 ? LONG : `Median ${i}`],
  }));
  await c.migrate([...kurse, ...messungen, { sql: `INSERT INTO "_srs_migrations" (name) VALUES ('20260101000000_init')`, args: [] }]);
  await c.migrate([`CREATE INDEX "Messung_kursId_idx" ON "Messung"("kursId")`, `CREATE VIEW "MittelProKurs" AS SELECT kursId, avg(wert) AS mittel FROM "Messung" GROUP BY kursId`]);
  c.close();
}

async function main() {
  try {
    await copySection();
    await envSection();
    const keys = await keysSection();
    await serverSection(keys);
    shellSection();
    realSchemaSection();
  } finally {
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

// §2 the copy
async function copySection() {
  console.log("§2 scripts/vps-db-copy.mjs, file to file");
  const src = path.join(TMP, "quelle.db"), dst = path.join(TMP, "ziel.db");
  await makeSource(src);
  const r = runCopy(src, dst);
  check("a copy into an empty database: exit 0, identical", r.code === 0 && r.out.includes("Identical: 3 tables, 1240 rows, foreign_keys=1"), r);
  const a = open(src), b = open(dst);
  const objs = async (c: Client) => (await c.execute("SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY rowid")).rows.map((x) => Array.from(x));
  check("…the same schema text, in the same order, and no marker left behind", same(await objs(a), await objs(b)), { a: (await objs(a)).length, b: (await objs(b)).length });
  for (const t of ["Kurs", "Messung", "_srs_migrations"]) check(`…every row of ${t}, value for value`, same(await rowsOf(a, t), await rowsOf(b, t)));
  const big = (await b.execute(`SELECT zaehler, length(notiz) FROM "Messung" WHERE id IN ('m00000', 'm00017') ORDER BY id`)).rows;
  check("…a value past 2^53 exactly, and the 1.65 MB row whole", big[0]?.[0] === BIG && big[1]?.[1] === BigInt(LONG.length), big.map((x) => Array.from(x)));
  check("…foreign keys hold in the copy (the child came first, inserted with them off)", (await b.execute("PRAGMA foreign_key_check")).rows.length === 0 && (await b.execute("PRAGMA foreign_keys")).rows[0]?.[0] === BigInt(1));
  a.close(); b.close();

  const again = runCopy(src, dst);
  check("a target that holds data and no marker: refused, exit 1, untouched", again.code === 1 && again.err.includes("it is not empty, nothing copied") && same(await rowsOf(open(dst), "Kurs"), await rowsOf(open(src), "Kurs")), again);

  const half = path.join(TMP, "halb.db");
  const h = open(half);
  await h.migrate([`CREATE TABLE "_srs_copy" (state TEXT NOT NULL, startedAt TEXT NOT NULL)`, `INSERT INTO "_srs_copy" VALUES ('running', 'x')`, `CREATE TABLE "Kurs" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL)`, `INSERT INTO "Kurs" VALUES ('alt', 'halb kopiert')`]);
  h.close();
  const resumed = runCopy(src, half);
  check("a copy that stopped half-way (marker 'running'): wiped and copied again, identical", resumed.code === 0 && resumed.out.includes("stopped half-way") && resumed.out.includes("Identical") && (await rowsOf(open(half), "Kurs")).length === 5, resumed);

  const only = runCopy(src, dst, ["--check"]);
  const d = open(dst);
  await d.execute(`DELETE FROM "Messung" WHERE id = 'm00003'`);
  d.close();
  const differs = runCopy(src, dst, ["--check"]);
  check("--check: identical says so; one row gone is named, exit 1, nothing written", only.code === 0 && only.out.includes("Identical") && differs.code === 1 && differs.err.includes("table Messung: 1234 rows in the source, 1233 in the target")
    && (await rowsOf(open(dst), "Messung")).length === 1234 - 1, { only, differs });

  const same1 = runCopy(src, src);
  const noTarget = spawnSync(NODE, [path.join(ROOT, "scripts/vps-db-copy.mjs")], { encoding: "utf8", cwd: TMP, env: { ...CLEAN, COPY_FROM_URL: `file:${src}` } as unknown as NodeJS.ProcessEnv });
  const fresh = path.join(TMP, "frisch.db");
  fs.writeFileSync(path.join(TMP, "gut.env"), "TURSO_DATABASE_URL=libsql://standin.example\nTURSO_AUTH_TOKEN=standin-turso-0001\n");
  const switchToFile = runCopy(src, fresh, ["--switch-env", "gut.env"], { COPY_TO_TOKEN: "a.b.c" });
  const bogus = runCopy(src, fresh, ["--bogus"]);
  check("refused before anything is written: the same database twice, no target, --switch-env to a target that is not https://db.<name>, an unknown flag",
    same1.code === 1 && same1.err.includes("same database") && noTarget.status === 1 && noTarget.stderr.includes("COPY_TO_URL is not set")
    && switchToFile.code === 1 && switchToFile.err.includes("needs a target https://db.<name>") && !fs.existsSync(fresh) && bogus.code === 2, { same1, switchToFile: switchToFile.err, bogus: bogus.code });
  fs.writeFileSync(path.join(TMP, "doppelt.env"), "TURSO_DATABASE_URL=libsql://standin.example\nTURSO_AUTH_TOKEN=standin-turso-0001\nTURSO_AUTH_TOKEN=standin-turso-0001\n");
  const dup = runCopy(src, fresh, ["--switch-env", "doppelt.env"], { COPY_TO_TOKEN: "a.b.c" });
  const missing = runCopy(src, fresh, ["--switch-env", "fehlt.env"], { COPY_TO_TOKEN: "a.b.c" });
  check("a .env the switch would refuse stops the move BEFORE the copy (a finished copy has no marker and would refuse every retry): two token lines, no file",
    dup.code === 1 && dup.err.includes("has 2 TURSO_AUTH_TOKEN= line(s)") && missing.code === 1 && missing.err.includes("fehlt.env does not exist") && !fs.existsSync(fresh), { dup: dup.err, missing: missing.err });
}

// §3 .env
async function envSection() {
  console.log("§3 the .env switch");
  const { switchEnv } = (await import(pathToFileURL(path.join(ROOT, "scripts/vps-db-copy.mjs")).href)) as { switchEnv: (file: string, url: string, token: string, today?: string) => void };
  const real = path.join(TMP, "echte.env"), link = path.join(TMP, "link.env");
  const before = ["# Datenbank", "DATABASE_URL=file:/nowhere/standin.db", `TURSO_DATABASE_URL="libsql://standin.example"`, "TURSO_AUTH_TOKEN=standin-turso-0001", "NEXTAUTH_SECRET=standin-nextauth-0002", ""].join("\n");
  fs.writeFileSync(real, before, { mode: 0o640 });
  fs.symlinkSync(real, link);
  const token = "eyJhbGciOiJFZERTQSJ9.eyJhIjoicncifQ.standin-db-0009";
  switchEnv(link, "https://db.lernen.example.test", token, "2026-11-29");
  const after = fs.readFileSync(real, "utf8");
  const lines = after.split("\n");
  check("through a symlink: the link stays a link, the file it names changes, its mode stays", fs.lstatSync(link).isSymbolicLink() && (fs.statSync(real).mode & 0o777) === 0o640 && after !== before);
  check("…TURSO_DATABASE_URL and TURSO_AUTH_TOKEN name the copy, in their old places; every other line as it was",
    lines[2] === "TURSO_DATABASE_URL=https://db.lernen.example.test" && lines[3] === `TURSO_AUTH_TOKEN=${token}` && lines[0] === "# Datenbank" && lines[1] === "DATABASE_URL=file:/nowhere/standin.db" && lines[4] === "NEXTAUTH_SECRET=standin-nextauth-0002", lines.slice(0, 5));
  check("…the old two lines kept, as written (quotes and all), as TURSO_CLOUD_*", lines.includes(`TURSO_CLOUD_DATABASE_URL="libsql://standin.example"`) && lines.includes("TURSO_CLOUD_AUTH_TOKEN=standin-turso-0001"), lines.slice(5));
  let twice = "";
  try { switchEnv(link, "https://db.lernen.example.test", token); } catch (e) { twice = (e as Error).message; }
  const noToken = path.join(TMP, "ohne.env");
  fs.writeFileSync(noToken, "TURSO_DATABASE_URL=libsql://standin.example\n");
  let missing = "";
  try { switchEnv(noToken, "https://db.lernen.example.test", token); } catch (e) { missing = (e as Error).message; }
  check("refused, file untouched: a second switch (TURSO_CLOUD_* there), a .env without TURSO_AUTH_TOKEN", twice.includes("TURSO_CLOUD_") && fs.readFileSync(real, "utf8") === after
    && missing.includes("0 TURSO_AUTH_TOKEN= line(s)") && fs.readFileSync(noToken, "utf8") === "TURSO_DATABASE_URL=libsql://standin.example\n", { twice, missing });
}

// §4 keys and token
interface DbTool { mintToken: (key: crypto.KeyObject, now?: number) => string; tokenMatchesKey: (token: string, key: crypto.KeyObject) => boolean; dayBefore: (day: string, days: number) => string }
async function keysSection() {
  console.log("§4 scripts/vps-db.mjs keys");
  const tool = (await import(pathToFileURL(path.join(ROOT, "scripts/vps-db.mjs")).href)) as DbTool;
  const dir = path.join(TMP, "db");
  const run = () => spawnSync(NODE, [path.join(ROOT, "scripts/vps-db.mjs"), "keys"], { encoding: "utf8", env: { ...CLEAN, SRS_DB_DIR: dir } as unknown as NodeJS.ProcessEnv });
  const first = run();
  const read = (n: string) => fs.readFileSync(path.join(dir, n), "utf8");
  const mode = (n: string) => fs.statSync(path.join(dir, n)).mode & 0o777;
  const pub = crypto.createPublicKey(read("jwt.pub"));
  const token = read("token");
  const [head, claims] = token.split(".").slice(0, 2).map((p) => JSON.parse(Buffer.from(p, "base64url").toString("utf8") || "null"));
  check("keys: an Ed25519 key (0600), its public half as PEM (0644), a token (0600), the folder 0700", first.status === 0 && mode("jwt.key") === 0o600 && mode("jwt.pub") === 0o644 && mode("token") === 0o600
    && (fs.statSync(dir).mode & 0o777) === 0o700 && pub.asymmetricKeyType === "ed25519" && read("jwt.pub").startsWith("-----BEGIN PUBLIC KEY-----\n"), first);
  check("…the token is a JWT the public key verifies: EdDSA, full access, no expiry", tool.tokenMatchesKey(token, pub) && head?.alg === "EdDSA" && claims?.a === "rw" && claims?.exp === undefined && typeof claims?.iat === "number", { head, claims });
  check("…and it is never printed", !first.stdout.includes(token) && !first.stdout.includes("PRIVATE"));
  const keyBefore = read("jwt.key");
  const second = run();
  check("a second keys keeps the key and the token byte for byte (the app, Cloud Run and .env hold that token)", second.status === 0 && read("jwt.key") === keyBefore && read("token") === token && second.stdout.includes("behalten"), second);
  const foreign = tool.mintToken(crypto.generateKeyPairSync("ed25519").privateKey);
  fs.writeFileSync(path.join(dir, "token"), foreign);
  const third = run();
  check("a token that does not match the key is replaced by one that does", third.status === 0 && read("token") !== foreign && tool.tokenMatchesKey(read("token"), pub) && third.stdout.includes("ersetzt"), third);
  check("dayBefore: 30 days before 2026-12-31 is 2026-12-01, across a month and a leap day", tool.dayBefore("2026-12-31", 30) === "2026-12-01" && tool.dayBefore("2028-03-01", 1) === "2028-02-29");
  return { dir, token: read("token"), pub, tool };
}

// §5 check and backup, against stand-ins for the database and for Google
const DUMP = 'PRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\nCREATE TABLE IF NOT EXISTS "Kurs" ("id" TEXT NOT NULL PRIMARY KEY, "name" TEXT NOT NULL);\nINSERT INTO "Kurs" VALUES(\'k0\',\'Statistik 1\');\nCOMMIT;\n';
async function serverSection(k: Awaited<ReturnType<typeof keysSection>>) {
  console.log("§5 scripts/vps-db.mjs check and backup, on stand-ins");
  const google = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const seen: { method: string; url: string; auth: string; body: Buffer }[] = [];
  const mode = { open: false, torn: false, uniform: false, public: false, leaky: false };
  let leaked = false;
  const authed = (req: http.IncomingMessage) => {
    const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? "");
    return !mode.open ? !!m && k.tool.tokenMatchesKey(m[1], k.pub) : true;
  };
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const url = new URL(req.url ?? "/", "http://x");
      seen.push({ method: req.method ?? "", url: req.url ?? "", auth: req.headers.authorization ?? "", body });
      const json = (status: number, v: unknown) => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(JSON.stringify(v)); };
      if (url.pathname === "/health") return void res.end();
      if (url.pathname === "/v2/pipeline") {
        if (!authed(req)) return json(401, { error: "Unauthorized" });
        const reqs = JSON.parse(body.toString("utf8")).requests as { type: string }[];
        return json(200, { baton: null, results: reqs.map((r) => (r.type === "close" ? { type: "ok", response: { type: "close" } } : { type: "ok", response: { type: "execute", result: { cols: [], rows: [[{ type: "integer", value: "1" }]] } } })) });
      }
      if (url.pathname === "/dump") {
        if (!authed(req)) return json(401, { error: "Unauthorized" });
        return void res.end(mode.torn ? DUMP.slice(0, 80) : DUMP);
      }
      if (url.pathname === "/token") {
        const assertion = new URLSearchParams(body.toString("utf8")).get("assertion") ?? "";
        const [h, c, s] = assertion.split(".");
        const ok = crypto.verify("RSA-SHA256", Buffer.from(`${h}.${c}`), google.publicKey, Buffer.from(s ?? "", "base64url"));
        const claims = JSON.parse(Buffer.from(c ?? "", "base64url").toString("utf8") || "{}");
        if (!ok || claims.iss !== "files@standin-project.iam.gserviceaccount.com" || claims.aud !== "https://oauth2.googleapis.com/token" || !/devstorage\.read_write$/.test(claims.scope)) return json(401, { error: "invalid_grant" });
        return json(200, { access_token: "standin-access-0010", expires_in: 600 });
      }
      // a stranger asking for an object: real GCS answers 401 when the bucket is private, 404 for a
      // missing object when allUsers may read (the app's bucket on 2026-11-30), 200 once it exists
      if (req.method === "GET" && !req.headers.authorization && url.pathname.startsWith("/storage/v1/b/standin-bucket/o/")) {
        if (mode.public) return json(404, { error: { message: "No such object" } });
        if (mode.leaky && leaked) return json(200, { name: "leaked" });
        return json(401, { error: { message: "Anonymous caller does not have storage.objects.get access to the Google Cloud Storage object." } });
      }
      if (req.headers.authorization !== "Bearer standin-access-0010") return json(401, { error: { message: "no" } });
      if (url.pathname.startsWith("/upload/storage/v1/b/standin-bucket/o")) {
        if (mode.uniform && url.searchParams.has("predefinedAcl")) return json(400, { error: { message: "Cannot use ACL API to set object policy when object policies are disabled (uniform bucket-level access)." } });
        leaked = mode.leaky;
        return json(200, { name: url.searchParams.get("name"), size: String(body.length) });
      }
      if (req.method === "DELETE" && url.pathname.startsWith("/storage/v1/b/standin-bucket/o/")) return void res.writeHead(204).end();
      json(404, {});
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as { port: number }).port;
  const base = `http://127.0.0.1:${port}`;
  const env = {
    ...CLEAN, SRS_DB_DIR: k.dir, SRS_DB_URL: base, SRS_GOOGLE_TOKEN_URL: `${base}/token`, SRS_GCS_URL: base, SRS_BACKUP_DAY: "2026-12-31",
    GOOGLE_SERVICE_ACCOUNT_EMAIL: "files@standin-project.iam.gserviceaccount.com", GCS_BUCKET_NAME: "standin-bucket",
    // as app.env holds it: the PEM's line breaks written as \n
    GOOGLE_PRIVATE_KEY: (google.privateKey.export({ type: "pkcs8", format: "pem" }) as string).replace(/\n/g, "\\n"),
  };
  const tool = (job: string) => runAsync(NODE, [path.join(ROOT, "scripts/vps-db.mjs"), job], env);
  const secrets = (s: string) => [k.token, "standin-access-0010", "MII"].filter((x) => s.includes(x));
  try {
    const ok = await tool("check");
    check("check against a database that refuses strangers: exit 0, every step named, foreign_keys shown", ok.code === 0 && ok.out.includes("ohne Token abgewiesen (401)") && ok.out.includes("mit fremdem Schlüssel abgewiesen")
      && ok.out.includes("mit dem Token: SELECT 1") && ok.out.includes("PRAGMA foreign_keys = 1") && ok.out.includes("/dump: vollständig") && secrets(ok.out + ok.err).length === 0, ok);
    mode.open = true;
    const open = await tool("check");
    mode.open = false;
    check("check against an OPEN database (no token needed): exit 1, says so", open.code === 1 && open.err.includes("the database is open"), open);

    seen.length = 0;
    const before = await tool("backup");
    check("backup before the move (no db/live): skipped, nothing read, nothing uploaded", before.code === 0 && before.out.includes("übersprungen") && seen.length === 0, before);
    fs.writeFileSync(path.join(k.dir, "live"), "");
    fs.mkdirSync(path.join(k.dir, "backups"), { recursive: true });
    for (let d = 1; d <= 15; d++) fs.writeFileSync(path.join(k.dir, "backups", `srs-2026-11-${String(d).padStart(2, "0")}.sql.gz`), "alt");
    const done = await tool("backup");
    const local = fs.readdirSync(path.join(k.dir, "backups")).sort();
    const file = path.join(k.dir, "backups", "srs-2026-12-31.sql.gz");
    const up = seen.find((s) => s.url.startsWith("/upload/"));
    const del = seen.find((s) => s.method === "DELETE");
    check("backup: the dump gzipped on the box (0600), the newest 14 kept", done.code === 0 && fs.existsSync(file) && zlib.gunzipSync(fs.readFileSync(file)).toString("utf8") === DUMP
      && (fs.statSync(file).mode & 0o777) === 0o600 && local.length === 14 && local[0] === "srs-2026-11-03.sql.gz" && local.at(-1) === "srs-2026-12-31.sql.gz", { done, local });
    check("…the same bytes in the bucket, as a private object under db-backups/, signed in as the service account", !!up && up.body.equals(fs.readFileSync(file))
      && up.url.includes("name=db-backups%2Fsrs-2026-12-31.sql.gz") && up.url.includes("predefinedAcl=private") && up.auth === "Bearer standin-access-0010", up?.url);
    check("…the bucket's copy of 30 days before is dropped; nothing secret printed", del?.url === "/storage/v1/b/standin-bucket/o/db-backups%2Fsrs-2026-12-01.sql.gz" && secrets(done.out + done.err).length === 0, del?.url);
    mode.uniform = true;
    const uniform = await tool("backup");
    mode.uniform = false;
    check("a bucket with uniform access refuses the ACL: uploaded again without one, and said so", uniform.code === 0 && uniform.out.includes("uniform access"), uniform);
    check("…each time a stranger was asked first and turned away (401), without a sign-in", seen.filter((s) => s.method === "GET" && s.url === "/storage/v1/b/standin-bucket/o/db-backups%2Fsrs-2026-12-31.sql.gz" && !s.auth).length >= 4, seen.map((s) => `${s.method} ${s.url}`));
    mode.public = true;
    seen.length = 0;
    const open2 = await tool("backup");
    mode.public = false;
    check("a bucket anyone may read (the app's own, 2026-11-30): kept on the box, NOT uploaded, not even signed in, exit 1", open2.code === 1 && open2.err.includes("NOT in the bucket") && open2.err.includes("HTTP 404")
      && fs.existsSync(file) && !seen.some((s) => s.url.startsWith("/upload/") || s.url === "/token"), open2);
    mode.leaky = true;
    seen.length = 0;
    const leaky = await tool("backup");
    mode.leaky = false;
    leaked = false;
    check("an object a stranger can read after the upload (an ACL the bucket ignores): deleted again, exit 1", leaky.code === 1 && leaky.err.includes("deleted again")
      && seen.some((s) => s.method === "DELETE" && s.url === "/storage/v1/b/standin-bucket/o/db-backups%2Fsrs-2026-12-31.sql.gz"), leaky);
    mode.torn = true;
    seen.length = 0;
    fs.rmSync(file);
    const torn = await tool("backup");
    mode.torn = false;
    check("a torn dump (no COMMIT;): exit 1, nothing written on the box, nothing uploaded", torn.code === 1 && torn.err.includes("incomplete") && !fs.existsSync(file) && !seen.some((s) => s.url.startsWith("/upload/")), torn);
    const boxOnly = await runAsync(NODE, [path.join(ROOT, "scripts/vps-db.mjs"), "backup"], { ...env, GCS_BUCKET_NAME: "", GOOGLE_SERVICE_ACCOUNT_EMAIL: "", GOOGLE_PRIVATE_KEY: "" });
    check("no bucket at all (the normal case here): the dump stays on the box, exit 0, and it says so", boxOnly.code === 0 && boxOnly.out.includes("on the box") && boxOnly.out.includes("no bucket configured") && fs.existsSync(file), boxOnly);
    const noBucket = await runAsync(NODE, [path.join(ROOT, "scripts/vps-db.mjs"), "backup"], { ...env, GCS_BUCKET_NAME: "" });
    check("only some of the bucket credentials: kept on the box, and a failure (the nightly log says NOT in the bucket)", noBucket.code === 1 && noBucket.err.includes("NOT in the bucket") && fs.existsSync(file), noBucket);
  } finally {
    server.close();
  }
}

// §6 scripts/vps-db.sh, on a stubbed docker
function shellSection() {
  console.log("§6 scripts/vps-db.sh, on a stubbed docker");
  const t = path.join(TMP, "sh");
  fs.mkdirSync(path.join(t, "bin"), { recursive: true });
  const log = path.join(t, "stub.log");
  fs.writeFileSync(path.join(t, "bin", "docker"), `#!/bin/bash\nprintf 'docker %s\\n' "$*" >> "${log}"\nif [ "$1 $2" = "image inspect" ]; then exit "\${IMAGE_CODE:-0}"; fi\necho "letzte Zeile"\nexit "\${DOCKER_CODE:-0}"\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(t, "bin", "logger"), `#!/bin/bash\nprintf 'logger %s\\n' "$*" >> "${log}"\n`, { mode: 0o755 });
  const run = (job: string, extra: Record<string, string> = {}) => {
    fs.writeFileSync(log, "");
    const r = spawnSync("/bin/bash", [path.join(ROOT, "scripts/vps-db.sh"), job], { encoding: "utf8", env: { PATH: `${path.join(t, "bin")}:/usr/bin:/bin`, SRS_DIR: t, ...extra } as unknown as NodeJS.ProcessEnv });
    return { code: r.status, log: fs.readFileSync(log, "utf8").split("\n").filter((l) => l && !l.startsWith("docker image inspect")) };
  };
  const tail = `-v ${t}/db:/db -v ${t}/vps-db.mjs:/srs/vps-db.mjs:ro srs-app:live node /srs/vps-db.mjs`;
  const keys = run("keys");
  check("keys: the app image's node, no network at all, the folder as /db, no env file", keys.code === 0 && keys.log[0] === `docker run --rm -i --user 0:0 --network none ${tail} keys` && (fs.statSync(path.join(t, "db")).mode & 0o777) === 0o700, keys.log);
  const newBox = run("keys", { IMAGE_CODE: "1" });
  check("…on a new server without the app's image: the Dockerfile's own base image instead", newBox.code === 0 && newBox.log[0] === `docker run --rm -i --user 0:0 --network none ${tail.replace("srs-app:live", "node:20-slim")} keys`
    && /^FROM node:20-slim/m.test(fs.readFileSync(path.join(ROOT, "Dockerfile"), "utf8")), newBox.log);
  const chk = run("check");
  check("check: the compose network, no env file", chk.code === 0 && chk.log[0] === `docker run --rm -i --user 0:0 --network srs_default ${tail} check`, chk.log);
  const early = run("backup");
  check("backup before the move (no db/live): exit 0, docker never called", early.code === 0 && early.log.length === 0, early.log);
  fs.writeFileSync(path.join(t, "db", "live"), "");
  const nightly = run("backup");
  check("backup after it: the compose network and the app's env file (the bucket's credentials), its last line to the log", nightly.code === 0 && nightly.log[0] === `docker run --rm -i --user 0:0 --network srs_default --env-file ${t}/app.env ${tail} backup`
    && nightly.log.includes("logger -t srs-db -- backup: letzte Zeile"), nightly.log);
  const failed = run("backup", { DOCKER_CODE: "1" });
  check("a failed job: its exit code, a FAILED line", failed.code === 1 && failed.log.some((l) => l === "logger -t srs-db -- backup: FAILED (1): letzte Zeile"), failed.log);
  const unknown = run("restore");
  check("an unknown job: exit 2, docker never called", unknown.code === 2 && unknown.log.length === 0);
}

// §7 the real schema: dev-local.db (the isolated dev database, never prod) copied and dumped on both sides
function realSchemaSection() {
  console.log("§7 the real schema");
  const devDb = path.join(ROOT, "dev-local.db");
  const sqlite = ["/usr/bin/sqlite3", "/opt/homebrew/bin/sqlite3"].find((p) => fs.existsSync(p));
  if (!fs.existsSync(devDb) || !sqlite) { console.log("  SKIP no dev-local.db or no sqlite3 here"); return; }
  const src = path.join(TMP, "dev-kopie.db"), dst = path.join(TMP, "dev-ziel.db");
  const snap = spawnSync(sqlite, [devDb, `.backup '${src}'`], { encoding: "utf8" });
  if (snap.status !== 0) { console.log(`  SKIP dev-local.db could not be read (${snap.stderr.trim().slice(0, 80)})`); return; }
  const r = runCopy(src, dst);
  const dump = (f: string) => spawnSync(sqlite, [f, ".dump"], { encoding: "utf8", maxBuffer: 512 * 1024 * 1024 }).stdout;
  const a = dump(src), b = dump(dst);
  check("dev-local.db's real schema and rows: copied, and sqlite3 .dump of both sides is identical", r.code === 0 && a.length > 10_000 && a === b, { code: r.code, err: r.err.slice(0, 200), a: a.length, b: b.length });
}

main().catch((e) => { console.error(e); process.exit(1); });
