// ops · write a backup dump back into the configured database (npm run restore)
/**
 * restore-turso.ts — write a dump made by `backup-turso.ts` back into whatever
 * `DATABASE_URL` / `TURSO_DATABASE_URL` currently point at.
 *
 *   npm run restore                                   # newest dump, dry run
 *   npx tsx scripts/restore-turso.ts --from ~/srs-backups/2026-09-10T…
 *   npx tsx scripts/restore-turso.ts --from … --yes   # actually writes
 *
 * DRY RUN UNLESS `--yes`. It first prints the target, the dump, and for every
 * table "N rows in the dump / M rows in the target". A restore is the one
 * command in this repo that can overwrite prod with month-old rows, so the
 * default has to be the harmless one — and an unexercised restore is not a
 * backup, so this is meant to be run for real against a throwaway copy now and
 * then.
 *
 * UPSERT, NEVER WIPE. Rows are written one by one, keyed by the unique key the
 * manifest records — so a restore into a live database repairs what is missing
 * and refreshes what is stale, and nothing that only exists in the target is
 * destroyed. Deleting first would be the faster way to a clean copy and also
 * the way to lose everything written since the dump.
 *
 * A row whose parent is missing is SKIPPED and reported, not fatal — see the
 * comment at the catch. Every other error still aborts the run.
 *
 * NOT wrapped in $transaction: the libSQL / better-sqlite3 adapters hold one
 * global lock for the whole transaction, so a many-row write loop inside one
 * would block the database for the length of the restore. The price is that an
 * aborted restore is partial — which is why it is an upsert: run it again.
 *
 * The manifest, not this file, decides which tables exist and in which order
 * they are written (parents first). That way an old dump still restores after
 * the schema has grown.
 */
// MUST STAY THE FIRST IMPORT — same trap as in `backup-turso.ts`, and worse
// here: `src/lib/db.ts` builds its adapter *eagerly* at import time, so dotenv
// running below the imports meant the client had already fallen back to
// `file:./dev.db` while the printed target — computed later, with .env loaded —
// named Turso. A restore that writes into a database other than the one it
// names is the one failure this script exists to prevent. Never move it down.
import "dotenv/config";

import fs from "fs";
import path from "path";
import os from "os";
import zlib from "zlib";
import readline from "readline";
import { prisma } from "../src/lib/db";

// ── Arguments ────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const value = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const CONFIRMED = argv.includes("--yes");

// ── Which database this actually is ──────────────────────────────────────────

/**
 * Derived from *exactly* the expression `createPrismaClient()` in
 * `src/lib/db.ts` branches on, read in this same process after dotenv — so the
 * printed target and the adapter that does the writing cannot disagree. `db.ts`
 * exports the client but not its decision, hence the mirror; the twin lives in
 * `backup-turso.ts`, and if that branch ever changes, both change with it.
 *
 * Truthiness, not `!== undefined`: `scripts/dev-local.sh` forces the local path
 * with `TURSO_DATABASE_URL=""` (dotenv does not overwrite a key that is already
 * present, empty or not) and `db.ts` reads "" as unset too.
 *
 * Never echoes the TURSO url (its auth token sits beside it in .env); the local
 * branch does print its `file:` path, which is a path rather than a credential
 * and is exactly what tells you which throwaway copy you are about to write.
 * Naming the kind of target is what makes you notice you are aimed at prod.
 */
function resolvedTarget(): string {
  if (process.env.TURSO_DATABASE_URL) return "Turso (libSQL) — PRODUCTION";
  const file = process.env.DATABASE_URL?.startsWith("file:") ? process.env.DATABASE_URL : "file:./dev.db";
  return `local SQLite ${file}`;
}

type ManifestTable = { model: string; delegate: string; file: string; rows: number; key: string[] };
type Manifest = { createdAt: string; source: string; totalRows: number; tables: ManifestTable[] };

type Row = Record<string, unknown>;
type Delegate = {
  count(): Promise<number>;
  upsert(args: Record<string, unknown>): Promise<unknown>;
};
const delegateFor = (name: string): Delegate | undefined =>
  (prisma as unknown as Record<string, Delegate | undefined>)[name];

/** Undo `backup-turso.ts`'s replacer. Only the tagged wrappers are touched, so
 *  a String column holding an ISO timestamp stays a string. */
function revive(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  const obj = value as Record<string, unknown>;
  if (typeof obj.__date === "string") return new Date(obj.__date);
  if (typeof obj.__bigint === "string") return BigInt(obj.__bigint);
  if (typeof obj.__bytes === "string") return Buffer.from(obj.__bytes, "base64");
  return value;
}

function reviveRow(row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) out[k] = revive(v);
  return out;
}

/** The `where` for one row: `{ id }`, or Prisma's compound-key shape
 *  (`{ identifier_token: { identifier, token } }`) for a multi-column key. */
function whereFor(key: string[], row: Row): Record<string, unknown> {
  if (key.length === 1) return { [key[0]]: row[key[0]] };
  const compound: Row = {};
  for (const k of key) compound[k] = row[k];
  return { [key.join("_")]: compound };
}

/** Prisma's foreign-key violation. Matched on the code, not the message —
 *  P2003 is the same on libSQL and better-sqlite3. */
function isForeignKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2003";
}

/** Stream a gzipped JSONL table, one revived row at a time — the dump is read
 *  the same way it was written, so a big table never lands in memory whole. */
async function* readTable(file: string): AsyncGenerator<Row> {
  const stream = fs.createReadStream(file).pipe(zlib.createGunzip());
  const lines = readline.createInterface({ input: stream, crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    yield reviveRow(JSON.parse(line) as Row);
  }
}

/** Newest timestamped directory under BACKUP_DIR — the dump you almost always
 *  mean when you did not say. */
function newestDump(root: string): string | undefined {
  if (!fs.existsSync(root)) return undefined;
  const dirs = fs
    .readdirSync(root)
    .map((name) => path.join(root, name))
    .filter((p) => fs.existsSync(path.join(p, "manifest.json")))
    .sort();
  return dirs[dirs.length - 1];
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const root = process.env.BACKUP_DIR?.trim() || path.join(os.homedir(), "srs-backups");
  const dir = value("from") || newestDump(root);
  if (!dir) {
    console.error(`No dump found under ${root}. Pass --from <dir>, or run \`npm run backup\` first.`);
    process.exit(2);
  }

  const manifestPath = path.join(dir, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    console.error(`${manifestPath} does not exist — that directory is not a backup.`);
    process.exit(2);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as Manifest;

  const target = resolvedTarget();

  console.log(`Dump:   ${dir}`);
  console.log(`        taken ${manifest.createdAt} from ${manifest.source}, ${manifest.totalRows} rows`);
  console.log(`Target: ${target}\n`);

  // The plan, printed before anything is written — including what is already
  // there, because "0 → 4812" and "4812 → 4812" are very different actions.
  let planned = 0;
  for (const table of manifest.tables) {
    const delegate = delegateFor(table.delegate);
    if (!delegate) {
      console.error(`\nThe dump has a table this client does not know: ${table.model}. Aborting.`);
      process.exit(2);
    }
    const have = await delegate.count();
    planned += table.rows;
    console.log(`  ${table.model.padEnd(20)} ${String(table.rows).padStart(8)} rows → target has ${have}`);
  }

  if (!CONFIRMED) {
    console.log(`\nDry run. ${planned} rows would be upserted into ${target}.`);
    console.log("Nothing was written. Re-run with --yes to do it.");
    return;
  }

  console.log(`\nRestoring ${planned} rows …`);
  let written = 0;
  const orphaned: { model: string; rows: number }[] = [];

  for (const table of manifest.tables) {
    const delegate = delegateFor(table.delegate)!;
    const file = path.join(dir, table.file);
    if (!fs.existsSync(file)) {
      console.error(`  ${table.model.padEnd(20)} MISSING ${table.file} — skipped`);
      continue;
    }
    let n = 0;
    let skipped = 0;
    // Per-row upsert, no $transaction (see the header).
    for await (const row of readTable(file)) {
      try {
        await delegate.upsert({ where: whereFor(table.key, row), create: row, update: row });
        n++;
      } catch (err) {
        // A dump can legitimately contain orphans: SQLite enforces foreign keys
        // per CONNECTION and defaults them OFF, so a delete run outside Prisma
        // leaves children behind (dev-local.db carries four such LibraryChapter
        // rows from a purged book). Refusing the whole restore over rows the
        // source itself tolerated would be the wrong trade — skip them, count
        // them, and say so at the end. Everything else still throws: a real
        // bug must not be swallowed by a rescue path.
        if (!isForeignKeyError(err)) throw err;
        skipped++;
      }
    }
    written += n;
    if (skipped) orphaned.push({ model: table.model, rows: skipped });
    const note = skipped
      ? `  (${skipped} skipped — foreign key)`
      : n === table.rows
        ? ""
        : `  (manifest said ${table.rows})`;
    console.log(`  ${table.model.padEnd(20)} ${String(n).padStart(8)} rows${note}`);
  }

  console.log(`\n${written} of ${planned} rows restored into ${target}.`);
  if (orphaned.length) {
    const total = orphaned.reduce((sum, o) => sum + o.rows, 0);
    console.log(
      `INCOMPLETE: ${total} row(s) had no parent to hang on and were skipped — ` +
        orphaned.map((o) => `${o.model} ${o.rows}`).join(", ") + ".",
    );
    console.log("Restore the missing parent rows and run this again; upserts make a second pass free.");
  }
}

main()
  .catch((err) => {
    console.error("Restore failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
