// ops · the server database's jobs: keys (key pair, token), check (answers, refuses strangers), backup (nightly dump)
import crypto from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import zlib from "node:zlib";

// scripts/vps-db.sh runs it in a throwaway srs-app:live container on the server. Node built-ins
// only: the app image's node_modules are a build trace, not a promise.
// docs/flat-rate-server.md › "The database". Inside the container:
//   /db            = /opt/srs/db on the server (root only, 0700)
//     jwt.key      the Ed25519 private key — never leaves this folder (0600)
//     jwt.pub      its public half, the only part the database reads (0644)
//     token        a JWT signed with the key: full access, no expiry — the kind Turso issues (0600)
//     live         exists once VPS_DB=first (or move) has finished: the nightly backup runs from then on
//     backups/     srs-<day>.sql.gz, the newest KEEP_LOCAL of them
//   http://db:8080 the database, on the compose network
// `keys` never replaces a key or a token that exists: the app and your computer's .env
// hold the token, and a new one would lock both out.

const DIR = process.env.SRS_DB_DIR || "/db";
const DB_URL = process.env.SRS_DB_URL || "http://db:8080";
const TOKEN_URL = process.env.SRS_GOOGLE_TOKEN_URL || "https://oauth2.googleapis.com/token";
const GCS_URL = process.env.SRS_GCS_URL || "https://storage.googleapis.com";
const KEEP_LOCAL = 14;
const KEEP_BUCKET_DAYS = 30;
const PREFIX = "db-backups";
const DUMP_HEAD = "PRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\n";
const DUMP_TAIL = /COMMIT;\s*$/;

const file = (name) => path.join(DIR, name);
const b64url = (b) => Buffer.from(b).toString("base64url");

function writeAtomic(name, content, mode) {
  const tmp = `${file(name)}.new`;
  fs.writeFileSync(tmp, content, { mode });
  fs.chmodSync(tmp, mode);
  fs.renameSync(tmp, file(name));
}

/** A JWT for the database, signed with its key: header and claims as Turso's own tokens carry them. */
export function mintToken(privateKey, now = Math.floor(Date.now() / 1000)) {
  const input = `${b64url(JSON.stringify({ alg: "EdDSA", typ: "JWT" }))}.${b64url(JSON.stringify({ a: "rw", iat: now }))}`;
  return `${input}.${crypto.sign(null, Buffer.from(input), privateKey).toString("base64url")}`;
}

export function tokenMatchesKey(token, publicKey) {
  const [head, claims, sig] = token.split(".");
  if (!head || !claims || !sig) return false;
  try {
    return crypto.verify(null, Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(sig, "base64url"));
  } catch {
    return false;
  }
}

function keys() {
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  fs.chmodSync(DIR, 0o700);
  let privateKey;
  if (fs.existsSync(file("jwt.key"))) {
    privateKey = crypto.createPrivateKey(fs.readFileSync(file("jwt.key")));
    if (privateKey.asymmetricKeyType !== "ed25519") throw new Error("jwt.key is not an Ed25519 key — left as it is");
    console.log("Schlüssel: vorhanden, behalten.");
  } else {
    privateKey = crypto.generateKeyPairSync("ed25519").privateKey;
    writeAtomic("jwt.key", privateKey.export({ type: "pkcs8", format: "pem" }), 0o600);
    console.log("Schlüssel: neu erzeugt.");
  }
  const publicKey = crypto.createPublicKey(privateKey);
  writeAtomic("jwt.pub", publicKey.export({ type: "spki", format: "pem" }), 0o644);
  const token = fs.existsSync(file("token")) ? fs.readFileSync(file("token"), "utf8").trim() : "";
  if (token && tokenMatchesKey(token, publicKey)) {
    console.log("Token: vorhanden, passt zum Schlüssel, behalten.");
  } else {
    if (token) console.log("Token: passte nicht zum Schlüssel — ersetzt (.env braucht den neuen: docs/flat-rate-server.md › \"The database\").");
    writeAtomic("token", mintToken(privateKey), 0o600);
    if (!token) console.log("Token: neu ausgestellt.");
  }
  fs.mkdirSync(file("backups"), { recursive: true, mode: 0o700 });
}

function readToken() {
  const token = fs.existsSync(file("token")) ? fs.readFileSync(file("token"), "utf8").trim() : "";
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) throw new Error(`no token in ${file("token")} — run VPS_DB=first`);
  return token;
}

const pipeline = (sqls, token) =>
  fetch(`${DB_URL}/v2/pipeline`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ baton: null, requests: [...sqls.map((sql) => ({ type: "execute", stmt: { sql } })), { type: "close" }] }),
  });

/** The first value of each statement's first row, or the error the database gave. */
async function answers(res) {
  const body = await res.json();
  return body.results.slice(0, -1).map((r) => (r.type === "ok" ? r.response.result.rows[0]?.[0]?.value ?? null : { error: r.error?.message ?? "error" }));
}

async function dumpText(token) {
  const res = await fetch(`${DB_URL}/dump`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`the dump answered HTTP ${res.status}`);
  return res.text();
}

async function check() {
  const token = readToken();
  const problems = [];
  let up = false;
  for (let i = 0; i < 30 && !up; i++) {
    try {
      up = (await fetch(`${DB_URL}/health`)).status === 200;
    } catch {
      /* not up yet */
    }
    if (!up) await new Promise((r) => setTimeout(r, 2000));
  }
  if (!up) throw new Error(`${DB_URL}/health does not answer 200 within a minute`);
  console.log("  ✓ die Datenbank antwortet (/health)");
  // Refused = 401 or 403; open = any 2xx. Another code is no answer at all, and the own-token step below says so.
  const refusal = async (label, what, res) => {
    if (res.status >= 200 && res.status < 300) problems.push(`${what} got HTTP ${res.status} — the database is open`);
    else if (res.status === 401 || res.status === 403) console.log(`  ✓ ${label} abgewiesen (${res.status})`);
    else console.log(`  · ${label}: HTTP ${res.status} (kein Zugang, aber auch keine Abweisung)`);
  };
  await refusal("ohne Token", "a request WITHOUT the token", await pipeline(["SELECT 1"], null));
  await refusal("mit fremdem Schlüssel", "a token signed with another key", await pipeline(["SELECT 1"], mintToken(crypto.generateKeyPairSync("ed25519").privateKey)));
  const own = await pipeline(["SELECT 1", "PRAGMA foreign_keys"], token);
  if (own.status !== 200) {
    problems.push(`the server's own token got HTTP ${own.status}`);
  } else {
    const [one, fk] = await answers(own);
    if (String(one) === "1") console.log("  ✓ mit dem Token: SELECT 1");
    else problems.push(`SELECT 1 with the token answered ${JSON.stringify(one)}`);
    console.log(`  · PRAGMA foreign_keys = ${typeof fk === "object" ? JSON.stringify(fk) : fk}`);
  }
  const dump = await dumpText(token);
  if (dump.startsWith(DUMP_HEAD) && DUMP_TAIL.test(dump)) console.log(`  ✓ /dump: vollständig (${dump.length} Zeichen)`);
  else problems.push("the dump does not start with PRAGMA foreign_keys=OFF; BEGIN TRANSACTION; or does not end with COMMIT;");
  console.log(`  · Daten hier: ${fs.existsSync(file("live")) ? "ja (live)" : "noch nicht (VPS_DB=first ist noch nicht fertig)"}`);
  if (problems.length > 0) throw new Error(problems.join("; "));
}

// §backup: the dump, gzipped, on the box and in the bucket
async function googleToken(email, key) {
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: email, scope: "https://www.googleapis.com/auth/devstorage.read_write", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 600 };
  const input = `${b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${b64url(JSON.stringify(claims))}`;
  const assertion = `${input}.${crypto.sign("RSA-SHA256", Buffer.from(input), key).toString("base64url")}`;
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }).toString(),
  });
  if (!res.ok) throw new Error(`Google sign-in for the bucket answered HTTP ${res.status}`);
  return (await res.json()).access_token;
}

const reason = async (res) => {
  try {
    return (await res.json())?.error?.message ?? "";
  } catch {
    return "";
  }
};

/** Private in a fine-grained bucket; a uniform bucket refuses an ACL, and its IAM decides instead. */
async function upload(access, bucket, name, body) {
  for (const acl of ["private", null]) {
    const res = await fetch(`${GCS_URL}/upload/storage/v1/b/${encodeURIComponent(bucket)}/o?uploadType=media&name=${encodeURIComponent(name)}${acl ? `&predefinedAcl=${acl}` : ""}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/gzip" },
      body,
    });
    if (res.ok) return acl ? "private" : "the bucket's uniform access";
    const why = await reason(res);
    if (acl && res.status === 400 && /uniform/i.test(why)) continue;
    throw new Error(`the upload answered HTTP ${res.status}${why ? `: ${why.slice(0, 120)}` : ""}`);
  }
  throw new Error("the upload was refused both ways");
}

/** What a stranger (no sign-in) gets for this object: 401/403 = nothing. 404 = the bucket lets
 *  anyone read and the object is merely missing; 200 = anyone reads it; 0 = no answer. */
async function strangerSees(bucket, name) {
  const res = await fetch(`${GCS_URL}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(name)}`).catch(() => null);
  return res ? res.status : 0;
}
const closed = (status) => status === 401 || status === 403;

export function dayBefore(day, days) {
  return new Date(Date.parse(`${day}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
}

async function backup() {
  if (!fs.existsSync(file("live"))) {
    console.log("übersprungen: hier liegen noch keine Daten (VPS_DB=first ist noch nicht fertig)");
    return;
  }
  const token = readToken();
  const dump = await dumpText(token);
  if (!dump.startsWith(DUMP_HEAD) || !DUMP_TAIL.test(dump) || !dump.includes("CREATE TABLE")) {
    throw new Error(`the dump is incomplete (${dump.length} characters) — the copy of the night before stays`);
  }
  const gz = zlib.gzipSync(dump, { level: 9 });
  const day = process.env.SRS_BACKUP_DAY || new Date().toISOString().slice(0, 10);
  const name = `srs-${day}.sql.gz`;
  fs.mkdirSync(file("backups"), { recursive: true, mode: 0o700 });
  writeAtomic(path.join("backups", name), gz, 0o600);
  const local = fs.readdirSync(file("backups")).filter((n) => /^srs-\d{4}-\d{2}-\d{2}\.sql\.gz$/.test(n)).sort();
  for (const old of local.slice(0, Math.max(0, local.length - KEEP_LOCAL))) fs.rmSync(file(path.join("backups", old)));
  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const key = (process.env.GOOGLE_PRIVATE_KEY || "").replace(/\\n/g, "\n");
  const bucket = process.env.GCS_BUCKET_NAME;
  // No bucket at all is the normal case: the dump is kept here, and the owner copies it off the box himself
  // (docs/flat-rate-server.md › "Backups"). Only a half-configured bucket is a failure.
  if (!email && !key && !bucket) {
    console.log(`ok ${name}: ${dump.length} characters, ${gz.length} bytes gzipped — on the box (${Math.min(local.length, KEEP_LOCAL)} kept), no bucket configured`);
    return;
  }
  if (!email || !key || !bucket) throw new Error(`kept on the box (${name}), NOT in the bucket: GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY or GCS_BUCKET_NAME is missing`);
  // A dump holds every user's data and sign-in tokens: it goes only into a bucket that turns a
  // stranger away. The app's own bucket serves its files by public URL (blob-storage.ts), so
  // there it stays on the box — asked before the upload and again of the object after it.
  const object = `${PREFIX}/${name}`;
  const refused = (s) => `kept on the box (${name}), NOT in the bucket: gs://${bucket} answers a stranger with ${s ? `HTTP ${s}` : "no answer"}, not 401/403 — a database dump goes only into a private bucket (docs/flat-rate-server.md › "The database")`;
  const before = await strangerSees(bucket, object);
  if (!closed(before)) throw new Error(refused(before));
  const access = await googleToken(email, key);
  const how = await upload(access, bucket, object, gz);
  const after = await strangerSees(bucket, object);
  if (!closed(after)) {
    const undo = await fetch(`${GCS_URL}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(object)}`, { method: "DELETE", headers: { Authorization: `Bearer ${access}` } }).catch(() => null);
    throw new Error(`${refused(after)}; the uploaded copy was ${undo?.ok ? "deleted again" : `NOT deleted (HTTP ${undo?.status ?? "no answer"}) — delete ${object} by hand`}`);
  }
  const old = `${PREFIX}/srs-${dayBefore(day, KEEP_BUCKET_DAYS)}.sql.gz`;
  const gone = await fetch(`${GCS_URL}/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(old)}`, { method: "DELETE", headers: { Authorization: `Bearer ${access}` } });
  const pruned = gone.ok || gone.status === 404 ? "" : `; the copy of ${KEEP_BUCKET_DAYS} days ago stays (HTTP ${gone.status})`;
  console.log(`ok ${name}: ${dump.length} characters, ${gz.length} bytes gzipped — on the box (${Math.min(local.length, KEEP_LOCAL)} kept) and in gs://${bucket}/${PREFIX}/ (${how})${pruned}`);
}

const JOBS = { keys, check, backup };

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const job = JOBS[process.argv[2]];
  if (!job) {
    console.error("usage: node vps-db.mjs keys|check|backup");
    process.exit(2);
  }
  Promise.resolve()
    .then(job)
    .catch((e) => {
      console.error(`FAILED: ${(e?.message ?? String(e)).split("\n")[0]}`);
      process.exit(1);
    });
}
