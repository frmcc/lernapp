// ops · copies a whole libSQL database into an empty one, checks it object by object, can point .env at the copy
import { createClient } from "@libsql/client";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

// Turso → the rented server's own database: run by deploy-vps.sh (VPS_DB=move, `deploy-vps.sh › DBMODE`)
// on the owner's Mac. The addresses and tokens come
// from the environment, never from the command line, where `ps` would show them:
//   COPY_FROM_URL, COPY_FROM_TOKEN   the database read from (Turso)
//   COPY_TO_URL,   COPY_TO_TOKEN     the database written to (the server's, empty)
//
//   node scripts/vps-db-copy.mjs                     copy, then check
//   node scripts/vps-db-copy.mjs --check             compare the two only: reads, writes nothing
//   node scripts/vps-db-copy.mjs --switch-env .env   copy, check, then rewrite that .env: TURSO_DATABASE_URL and
//                                                    TURSO_AUTH_TOKEN name the copy; the two old lines stay, as
//                                                    TURSO_CLOUD_DATABASE_URL and TURSO_CLOUD_AUTH_TOKEN
//   node scripts/vps-db-copy.mjs --env-only .env     no copy: only write COPY_TO_URL and COPY_TO_TOKEN into that .env
//                                                    (VPS_DB=first, a new server without Turso)
//
// The copy is the source's own schema — sqlite_master in creation order, not the migrations:
// prod has had hand-applied fixes (migrate-turso.mjs) — and every row, read in rowid order a
// page at a time and written in batches with foreign keys off (`client.migrate`: libSQL
// enforces them by default, and creation order is not parent order). Indexes and views come
// after the rows. `_srs_migrations` is data like any other table, so migrate-turso.mjs finds
// every migration applied.
//
// It writes only into an EMPTY database. The first thing it creates there is `_srs_copy`
// (state 'running'), the last thing it does is drop it. A target with tables and no marker is
// refused; one with the marker is a copy that stopped half-way, wiped and done again. A failed
// check leaves the marker, so a re-run starts over. Nothing printed carries a value.

const MARKER = "_srs_copy";
/** SQLite's and libSQL's own objects: never copied, never compared. */
const INTERNAL = /^(sqlite_|libsql_)/i;
const PAGE_ROWS = 500;
const BATCH_ROWS = 500;
/** A write request stays near this size; one row larger than it goes alone. */
const BATCH_BYTES = 1_000_000;
/** A read the server refused as too large: the page is halved and read again. */
const TOO_BIG = /too (large|big)|response size|max(imum)?[ _-]?response|ResponseTooLarge/i;
const TOKEN_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const SERVER_URL_SHAPE = /^https:\/\/db\.[A-Za-z0-9.-]+\/?$/;

class Refusal extends Error {}
const refuse = (msg) => { throw new Refusal(msg); };
const q = (name) => `"${String(name).replace(/"/g, '""')}"`;

function need(name) {
  const v = process.env[name];
  if (!v) refuse(`${name} is not set`);
  return v;
}

function hostOf(url) {
  try {
    const u = new URL(url);
    return u.protocol === "file:" ? `file ${u.pathname}` : u.host.toLowerCase();
  } catch {
    return url.replace(/[?#].*$/, "");
  }
}

function open(url, token) {
  return createClient({ url, authToken: token || undefined, intMode: "bigint" });
}

/** The user's schema objects, in creation order: what is copied and compared. */
async function userObjects(client) {
  const rs = await client.execute("SELECT type, name, tbl_name, sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY rowid");
  return rs.rows
    .map((r) => ({ type: String(r[0]), name: String(r[1]), table: String(r[2]), sql: String(r[3]) }))
    .filter((o) => !INTERNAL.test(o.name) && !INTERNAL.test(o.table) && o.name !== MARKER);
}

async function firstValue(client, sql) {
  const rs = await client.execute(sql);
  return rs.rows[0]?.[0] ?? null;
}

function sizeOf(args) {
  let n = 0;
  for (const v of args) {
    if (typeof v === "string") n += v.length + 2;
    else if (v instanceof ArrayBuffer) n += Math.ceil(v.byteLength * 1.4);
    else n += 16;
  }
  return n;
}

// §1 the target: empty, or a copy that stopped half-way
async function prepareTarget(dst) {
  const rs = await dst.execute("SELECT type, name FROM sqlite_master WHERE type IN ('table', 'view', 'trigger') AND name NOT LIKE 'sqlite_%'");
  const present = rs.rows.map((r) => ({ type: String(r[0]), name: String(r[1]) }));
  if (present.length > 0) {
    if (!present.some((p) => p.type === "table" && p.name === MARKER)) {
      refuse(`the target already holds ${present.length} table(s) or view(s) and no ${MARKER} marker — it is not empty, nothing copied`);
    }
    const state = await firstValue(dst, `SELECT state FROM ${q(MARKER)} LIMIT 1`);
    if (state !== "running") refuse(`the target's ${MARKER} marker says '${state}', not 'running' — nothing copied`);
    console.log(`The target holds a copy that stopped half-way (${present.length - 1} object(s)): wiped, copied again.`);
    const order = { view: 0, trigger: 1, table: 2 };
    const drops = present
      .sort((a, b) => order[a.type] - order[b.type])
      .map((p) => `DROP ${p.type.toUpperCase()} IF EXISTS ${q(p.name)}`);
    await dst.migrate(drops);
  }
  await dst.migrate([
    `CREATE TABLE ${q(MARKER)} (state TEXT NOT NULL, startedAt TEXT NOT NULL)`,
    { sql: `INSERT INTO ${q(MARKER)} (state, startedAt) VALUES ('running', ?)`, args: [new Date().toISOString()] },
  ]);
}

// §2 the copy
async function copyRows(src, dst, table) {
  let page = PAGE_ROWS;
  let last = null;
  let copied = 0;
  let batch = [];
  let bytes = 0;
  const flush = async () => {
    if (batch.length === 0) return;
    await dst.migrate(batch);
    batch = [];
    bytes = 0;
  };
  for (;;) {
    let rs;
    try {
      rs = await src.execute({
        sql: `SELECT rowid, * FROM ${q(table)}${last === null ? "" : " WHERE rowid > ?"} ORDER BY rowid LIMIT ${page}`,
        args: last === null ? [] : [last],
      });
    } catch (e) {
      if (page > 1 && TOO_BIG.test(String(e?.message ?? e))) {
        page = Math.max(1, Math.floor(page / 2));
        continue;
      }
      throw e;
    }
    if (rs.rows.length === 0) break;
    const cols = rs.columns.slice(1);
    const insert = `INSERT INTO ${q(table)} (${cols.map(q).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`;
    for (const row of rs.rows) {
      const args = cols.map((_, i) => row[i + 1]);
      batch.push({ sql: insert, args });
      bytes += sizeOf(args);
      if (batch.length >= BATCH_ROWS || bytes >= BATCH_BYTES) await flush();
    }
    copied += rs.rows.length;
    last = rs.rows[rs.rows.length - 1][0];
    if (rs.rows.length < page) break;
  }
  await flush();
  return copied;
}

async function copy(src, dst) {
  const objects = await userObjects(src);
  const tables = objects.filter((o) => o.type === "table");
  const rest = objects.filter((o) => o.type !== "table");
  for (const o of objects) {
    if (/^\s*CREATE\s+VIRTUAL\s+TABLE/i.test(o.sql)) refuse(`${o.name} is a virtual table — this copy does not carry those`);
    if (o.type === "table" && /\bWITHOUT\s+ROWID\b/i.test(o.sql)) refuse(`${o.name} is a WITHOUT ROWID table — this copy reads in rowid order`);
  }
  const [fkA, fkB] = await Promise.all([firstValue(src, "PRAGMA foreign_keys"), firstValue(dst, "PRAGMA foreign_keys")]);
  if (String(fkA) !== String(fkB)) refuse(`PRAGMA foreign_keys is ${fkA} in the source and ${fkB} in the target — cascades would behave differently; nothing copied`);
  await prepareTarget(dst);
  await dst.migrate(tables.map((t) => t.sql));
  let rows = 0;
  for (const t of tables) rows += await copyRows(src, dst, t.name);
  if (rest.length > 0) await dst.migrate(rest.map((o) => o.sql));
  console.log(`Copied: ${tables.length} tables, ${rows} rows, ${rest.length} indexes/views/triggers.`);
}

// §3 the check: the same objects, the same rows per table, the same foreign-key setting, an intact file
async function check(src, dst) {
  const a = await userObjects(src);
  const b = await userObjects(dst);
  const diffs = [];
  const key = (o) => `${o.type} ${o.name}`;
  const inB = new Map(b.map((o) => [key(o), o]));
  const inA = new Set(a.map(key));
  for (const o of a) {
    const other = inB.get(key(o));
    if (!other) diffs.push(`${key(o)}: missing in the target`);
    else if (other.sql !== o.sql) diffs.push(`${key(o)}: its definition differs`);
  }
  for (const o of b) if (!inA.has(key(o))) diffs.push(`${key(o)}: only in the target`);
  let rows = 0n;
  for (const t of a.filter((o) => o.type === "table" && inB.has(key(o)))) {
    const [x, y] = await Promise.all([firstValue(src, `SELECT count(*) FROM ${q(t.name)}`), firstValue(dst, `SELECT count(*) FROM ${q(t.name)}`)]);
    if (x !== y) diffs.push(`table ${t.name}: ${x} rows in the source, ${y} in the target`);
    rows += BigInt(x ?? 0);
  }
  const [fkA, fkB] = await Promise.all([firstValue(src, "PRAGMA foreign_keys"), firstValue(dst, "PRAGMA foreign_keys")]);
  if (String(fkA) !== String(fkB)) {
    diffs.push(`PRAGMA foreign_keys is ${fkA} in the source and ${fkB} in the target — cascades would behave differently`);
  }
  const integrity = await firstValue(dst, "PRAGMA integrity_check");
  if (integrity !== "ok") diffs.push(`the target's integrity_check says: ${integrity}`);
  return { diffs, tables: a.filter((o) => o.type === "table").length, rows, fk: fkA };
}

// §4 .env: the copy's address and token in, the old two lines kept under other names
/** What the switch would change — or a refusal. main runs it BEFORE the copy: a .env it cannot switch must stop the
 *  move while the target is still empty, or the finished copy (its marker gone) would refuse every retry. */
export function readEnvPlan(file) {
  let real;
  try {
    real = fs.realpathSync(file);
  } catch {
    refuse(`${file} does not exist — nothing copied`);
  }
  const lines = fs.readFileSync(real, "utf8").split("\n");
  const at = (name) => {
    const hits = lines.flatMap((l, i) => (l.startsWith(`${name}=`) ? [i] : []));
    if (hits.length !== 1) refuse(`${file} has ${hits.length} ${name}= line(s), not one — .env left as it is, nothing copied`);
    return hits[0];
  };
  const urlAt = at("TURSO_DATABASE_URL");
  const tokenAt = at("TURSO_AUTH_TOKEN");
  if (lines.some((l) => /^TURSO_CLOUD_(DATABASE_URL|AUTH_TOKEN)=/.test(l))) {
    refuse(`${file} already holds TURSO_CLOUD_* lines — .env left as it is, nothing copied`);
  }
  return { real, lines, urlAt, tokenAt };
}

export function switchEnv(file, url, token, today = new Date().toISOString().slice(0, 10)) {
  if (!SERVER_URL_SHAPE.test(url)) refuse("the new address is not https://db.<name> — .env left as it is");
  if (!TOKEN_SHAPE.test(token)) refuse("the new token is not a JWT — .env left as it is");
  const { real, lines, urlAt, tokenAt } = readEnvPlan(file);
  const oldUrl = lines[urlAt].slice("TURSO_DATABASE_URL=".length);
  const oldToken = lines[tokenAt].slice("TURSO_AUTH_TOKEN=".length);
  lines[urlAt] = `TURSO_DATABASE_URL=${url}`;
  lines[tokenAt] = `TURSO_AUTH_TOKEN=${token}`;
  while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  // Nothing to go back to: a new server had no database before, or this one is already named.
  if (!oldUrl || oldUrl === url) lines.push("");
  else lines.push(
    "",
    `# Turso Cloud, the database until ${today} — the way back (docs/flat-rate-server.md › "The database"). Never sent anywhere.`,
    `TURSO_CLOUD_DATABASE_URL=${oldUrl}`,
    `TURSO_CLOUD_AUTH_TOKEN=${oldToken}`,
    "",
  );
  const mode = fs.statSync(real).mode & 0o777;
  const tmp = `${real}.srs-new`;
  fs.writeFileSync(tmp, lines.join("\n"), { mode: 0o600 });
  fs.chmodSync(tmp, mode);
  fs.renameSync(tmp, real);
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--env-only" && args.length === 2) {
    switchEnv(args[1], need("COPY_TO_URL"), need("COPY_TO_TOKEN"));
    console.log(`${args[1]}: TURSO_DATABASE_URL and TURSO_AUTH_TOKEN now name the server's database.`);
    return;
  }
  const checkOnly = args.includes("--check");
  const envAt = args.indexOf("--switch-env");
  const envFile = envAt >= 0 ? args[envAt + 1] : null;
  const known = new Set(["--check", "--switch-env", envFile]);
  if (args.some((a) => !known.has(a)) || (envAt >= 0 && !envFile) || (checkOnly && envFile)) {
    console.error("usage: node scripts/vps-db-copy.mjs [--check | --switch-env <.env>]   (COPY_FROM_URL/_TOKEN, COPY_TO_URL/_TOKEN in the environment)");
    process.exit(2);
  }
  if (envFile) readEnvPlan(envFile);
  const fromUrl = need("COPY_FROM_URL");
  const toUrl = need("COPY_TO_URL");
  if (hostOf(fromUrl) === hostOf(toUrl)) refuse("source and target are the same database");
  const toToken = process.env.COPY_TO_TOKEN ?? "";
  if (envFile && (!SERVER_URL_SHAPE.test(toUrl) || !TOKEN_SHAPE.test(toToken))) refuse("--switch-env needs a target https://db.<name> and its JWT — nothing copied");
  const src = open(fromUrl, process.env.COPY_FROM_TOKEN);
  const dst = open(toUrl, toToken);
  console.log(`${checkOnly ? "Comparing" : "Copying"} ${hostOf(fromUrl)} → ${hostOf(toUrl)} ...`);
  const started = Date.now();
  if (!checkOnly) await copy(src, dst);
  const result = await check(src, dst);
  if (result.diffs.length > 0) {
    console.error(`NOT identical (${result.diffs.length}):`);
    for (const d of result.diffs.slice(0, 40)) console.error(`  ${d}`);
    if (!checkOnly) console.error(`The target keeps its ${MARKER} marker: a re-run wipes it and copies again.`);
    process.exit(1);
  }
  if (!checkOnly) await dst.execute(`DROP TABLE ${q(MARKER)}`);
  console.log(`Identical: ${result.tables} tables, ${result.rows} rows, foreign_keys=${result.fk}, integrity ok (${Math.round((Date.now() - started) / 1000)} s).`);
  if (envFile) {
    switchEnv(envFile, toUrl.replace(/\/$/, ""), toToken);
    console.log(`${envFile}: TURSO_DATABASE_URL and TURSO_AUTH_TOKEN now name the copy; the old two lines are TURSO_CLOUD_*.`);
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((e) => {
    console.error(`ABBRUCH: ${e instanceof Refusal ? e.message : (e?.message ?? String(e)).split("\n")[0]}`);
    process.exit(1);
  });
}
