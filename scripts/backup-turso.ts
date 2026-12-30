// ops · dump every table of the configured database to disk (npm run backup)
/**
 * backup-turso.ts — dump every table of the configured database to disk.
 *
 *   npm run backup                          # → ~/srs-backups/<timestamp>/
 *   BACKUP_DIR=/Volumes/Stick npm run backup
 *   npx tsx scripts/backup-turso.ts --page 200
 *
 * WHY THIS EXISTS: until now the repo had no backup path at all. Prod Turso is
 * the only copy of every module a semester produced, and a `deleteMany` typed
 * against the wrong `DATABASE_URL` is one keystroke. Restore lives next door in
 * `restore-turso.ts` and reads exactly what this writes.
 *
 * It dumps whatever `src/lib/db.ts` connects to — Turso when
 * `TURSO_DATABASE_URL` is set, the local SQLite file otherwise. Same client,
 * same adapter, so there is no second connection story to keep true.
 *
 * THE DUMP IS SECRET. A prod dump contains `Account` rows — OAuth refresh and
 * access tokens in cleartext — plus API tokens and the encrypted TraiNex
 * credentials. The directory is created 0700 and every file 0600, so a dump on
 * a shared or synced disk is at least not readable by another account.
 *
 * FORMAT: one gzipped JSONL file per table plus `manifest.json`. JSONL because
 * it is written as the pages arrive (nothing is ever held whole in memory) and
 * a truncated dump costs the tail of one table instead of the file; gzip
 * because ReviewLog and TokenUsageLog are the rows that actually pile up. The
 * manifest is the contract with the restore: table order, row counts, and the
 * unique key each row is upserted by.
 *
 * THE TABLE LIST IS CHECKED, NOT TRUSTED. `TABLES` below is compared against
 * the models actually declared in `prisma/schema.prisma` and the run ABORTS on
 * a mismatch. A backup that silently skips a model added last month is worse
 * than no backup, because it is believed.
 *
 * Never prints row contents — dumps carry user material and the AES-encrypted
 * TraiNex credentials. Counts only.
 */
// MUST STAY THE FIRST IMPORT. `src/lib/db.ts` builds its adapter *eagerly* at
// import time — the moment it is evaluated it has already branched on
// `TURSO_DATABASE_URL` and there is no second chance. Loading dotenv further
// down (as a `loadEnv()` call under the imports) therefore ran AFTER that
// decision: the client was the local `file:./dev.db` fallback while the banner,
// computed later with .env in place, said "Turso". Never move this line down,
// and never let another import overtake it.
import "dotenv/config";

import fs from "fs";
import path from "path";
import os from "os";
import zlib from "zlib";
import { prisma } from "../src/lib/db";

// ── Arguments ────────────────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const value = (name: string): string | undefined => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};

/** Rows per query. Small enough that one page is never a memory event, large
 *  enough that a 200k-row ReviewLog is not 200k round trips to Turso. */
const PAGE = Math.max(1, Number(value("page") ?? 500) || 500);

// ── Which database this actually is ──────────────────────────────────────────

/**
 * The banner used to be decorative and could contradict the adapter. Now it is
 * derived from *exactly* the expression `createPrismaClient()` in
 * `src/lib/db.ts` branches on, read in this same process after dotenv — so the
 * two cannot disagree. `db.ts` exports the client but not its decision, hence
 * the mirror; if that branch ever changes, change this with it.
 *
 * Truthiness, not `!== undefined`, on purpose: `scripts/dev-local.sh` exports
 * `TURSO_DATABASE_URL=""` to force the local path (dotenv does not overwrite an
 * already-present key, empty or not) and `db.ts` reads "" as unset too.
 *
 * Never echoes the TURSO url: the auth token lives next to it in .env and the
 * habit is what matters. The local branch does print its `file:` path — that is
 * a path, not a credential, and it is the one thing you need to read before a
 * dump or a restore names the wrong file. Restore has the same helper.
 */
function resolvedTarget(): { source: "turso" | "local-file"; label: string } {
  if (process.env.TURSO_DATABASE_URL) {
    return { source: "turso", label: "Turso (libSQL) — PRODUCTION" };
  }
  const file = process.env.DATABASE_URL?.startsWith("file:") ? process.env.DATABASE_URL : "file:./dev.db";
  return { source: "local-file", label: `local SQLite ${file}` };
}

/** Dump directory / files. Owner-only: see the header — a prod dump carries
 *  OAuth tokens in cleartext. A mode never *adds* bits past the umask, so
 *  these are upper bounds and need no follow-up chmod. */
const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

// ── What gets dumped ─────────────────────────────────────────────────────────

type TableSpec = {
  /** Model name as written in schema.prisma. */
  model: string;
  /** Fields of the unique key a restore upserts by. Defaults to ["id"]. */
  key?: string[];
  /** Set only for a model without a single-column id — it pages by offset
   *  instead of by cursor, which is fine because it is always tiny. */
  orderBy?: Record<string, "asc">[];
};

/** Parents before children, so a restore never writes a row whose foreign key
 *  target does not exist yet. Every relation in this schema points at User
 *  except LibraryChapter → LibraryBook and the two inside Konzept-Lernen (v2):
 *  Concept → ConceptLecture and ConceptQuestion → Concept. The team engine's
 *  §13 tables add: ConceptSourcePage → ConceptSource; the knowledge rows
 *  (ConceptCardRevision, ConceptFact, ConceptFactSet, ConceptProcedure, both
 *  ends of ConceptEdge) and ConceptMemory → Concept; ConceptItem →
 *  ConceptLecture; ConceptAttempt, ConceptItemFlag and ConceptCalibrationAnswer
 *  → ConceptItem; ConceptTask → ConceptRun. The Hörsaal-Modus adds
 *  ConceptSlideMark and ConceptHallSlide → ConceptHallDeck. */
const TABLES: TableSpec[] = [
  { model: "User" },
  { model: "Account" },
  { model: "Session" },
  { model: "VerificationToken", key: ["identifier", "token"], orderBy: [{ identifier: "asc" }, { token: "asc" }] },
  { model: "GlobalConfig" },
  { model: "AppConfig" },
  { model: "Exam" },
  { model: "SRSItem" },
  { model: "ReviewLog" },
  { model: "TokenUsageLog" },
  { model: "CreditPurchase" },
  { model: "StripeEvent" },
  { model: "BackgroundJob" },
  { model: "PushSubscription" },
  { model: "LibraryBook" },
  { model: "LibraryChapter" },
  { model: "DailyReading" },
  { model: "UniPortalAccount" },
  { model: "UniEvent" },
  { model: "UniMaterial" },
  { model: "UniMessage" },
  { model: "UniNotice" },
  { model: "UniNotebook" },
  { model: "GeminiCliLogin" },
  { model: "GeminiCliLoginFlow" },
  { model: "CompareRun" },
  { model: "ConceptLecture" },
  { model: "Concept" },
  { model: "ConceptQuestion" },
  { model: "ConceptBatch" },
  { model: "ConceptSource" },
  { model: "ConceptSourcePage" },
  { model: "ConceptCardRevision" },
  { model: "ConceptFact" },
  { model: "ConceptFactSet" },
  { model: "ConceptProcedure" },
  { model: "ConceptEdge" },
  { model: "ConceptMemory" },
  { model: "ConceptItem" },
  { model: "ConceptAttempt" },
  { model: "ConceptItemFlag" },
  { model: "ConceptCalibrationAnswer" },
  { model: "ConceptRunde" },
  { model: "ConceptModuleProfile" },
  { model: "ConceptMock" },
  { model: "ConceptRun" },
  { model: "ConceptTask" },
  { model: "ConceptDrainer" },
  { model: "ConceptLeadNote" },
  { model: "ConceptProject" },
  { model: "ConceptHallDeck" },
  { model: "ConceptSlideMark" },
  { model: "ConceptHallSlide" },
  { model: "ConceptAttachment" },
  { model: "ConceptNotebook" },
  { model: "ConceptImage" },
  { model: "ModuleLink" },
  { model: "ModuleTodo" },
  { model: "ModuleNote" },
];

/** Prisma's delegate name: only the first character is lowercased, so `SRSItem`
 *  is reached as `prisma.sRSItem`. */
const delegateName = (model: string) => model.charAt(0).toLowerCase() + model.slice(1);

type Row = Record<string, unknown>;
type Delegate = {
  findMany(args: Record<string, unknown>): Promise<Row[]>;
};
const delegateFor = (model: string): Delegate =>
  (prisma as unknown as Record<string, Delegate>)[delegateName(model)];

/** The models schema.prisma actually declares — the yardstick for TABLES. */
function declaredModels(): string[] {
  const schema = fs.readFileSync(path.join(__dirname, "..", "prisma", "schema.prisma"), "utf8");
  return [...schema.matchAll(/^model\s+(\w+)\s*\{/gm)].map((m) => m[1]);
}

// ── Serialisation ────────────────────────────────────────────────────────────

/**
 * `JSON.stringify` flattens a Date to a plain ISO string, and nothing on the
 * way back could tell that apart from a String column that happens to hold a
 * timestamp — a restore would write text into a DateTime column. So Dates are
 * tagged. `this[key]` is the value *before* `toJSON()` ran, which is the only
 * place the real type is still visible.
 */
function replacer(this: Row, key: string, value: unknown): unknown {
  const raw = this[key];
  if (raw instanceof Date) return { __date: raw.toISOString() };
  if (typeof raw === "bigint") return { __bigint: raw.toString() };
  if (raw instanceof Uint8Array) return { __bytes: Buffer.from(raw).toString("base64") };
  return value;
}

// ── Writing ──────────────────────────────────────────────────────────────────

/** A gzip stream with honest backpressure — 200k rows through a stream that is
 *  never awaited is how a dump ends up as an OOM instead of a file. */
function openTable(file: string) {
  const out = fs.createWriteStream(file, { mode: FILE_MODE });
  const gz = zlib.createGzip();
  gz.pipe(out);
  const done = new Promise<void>((resolve, reject) => {
    out.on("finish", resolve);
    out.on("error", reject);
    gz.on("error", reject);
  });
  return {
    write: (line: string) =>
      gz.write(line) ? Promise.resolve() : new Promise<void>((r) => gz.once("drain", () => r())),
    close: async () => {
      gz.end();
      await done;
    },
  };
}

async function dumpTable(spec: TableSpec, dir: string): Promise<number> {
  const delegate = delegateFor(spec.model);
  if (!delegate) throw new Error(`No Prisma delegate ${delegateName(spec.model)} — is the client generated?`);

  const file = path.join(dir, `${spec.model}.jsonl.gz`);
  const sink = openTable(file);
  let written = 0;

  try {
    // NEVER inside $transaction: the libSQL / better-sqlite3 adapters hold one
    // global lock for the whole transaction, and a full-table read loop would
    // hold it for the length of the backup.
    if (spec.orderBy) {
      for (;;) {
        const rows = await delegate.findMany({ take: PAGE, skip: written, orderBy: spec.orderBy });
        if (rows.length === 0) break;
        for (const row of rows) await sink.write(JSON.stringify(row, replacer) + "\n");
        written += rows.length;
        if (rows.length < PAGE) break;
      }
    } else {
      let cursor: string | undefined;
      for (;;) {
        const rows = await delegate.findMany({
          take: PAGE,
          orderBy: { id: "asc" },
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        if (rows.length === 0) break;
        for (const row of rows) await sink.write(JSON.stringify(row, replacer) + "\n");
        written += rows.length;
        cursor = String(rows[rows.length - 1].id);
        if (rows.length < PAGE) break;
      }
    }
  } finally {
    await sink.close();
  }

  return written;
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const declared = declaredModels();
  const covered = new Set(TABLES.map((t) => t.model));
  const missing = declared.filter((m) => !covered.has(m));
  const unknown = TABLES.map((t) => t.model).filter((m) => !declared.includes(m));
  if (missing.length || unknown.length) {
    if (missing.length) console.error(`schema.prisma declares models this backup does not dump: ${missing.join(", ")}`);
    if (unknown.length) console.error(`TABLES lists models schema.prisma no longer has: ${unknown.join(", ")}`);
    console.error("Fix the TABLES list in scripts/backup-turso.ts — an incomplete backup is worse than none.");
    process.exit(2);
  }

  const { source, label } = resolvedTarget();

  const root = process.env.BACKUP_DIR?.trim() || path.join(os.homedir(), "srs-backups");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = path.join(root, stamp);
  fs.mkdirSync(root, { recursive: true, mode: DIR_MODE });
  fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE });

  console.log(`Backing up ${label}`);
  console.log(`→ ${dir}  (owner-only, 0700/0600 — this dump holds OAuth tokens in cleartext)\n`);

  const tables: { model: string; delegate: string; file: string; rows: number; key: string[] }[] = [];
  let total = 0;

  for (const spec of TABLES) {
    const rows = await dumpTable(spec, dir);
    const key = spec.key ?? ["id"];
    tables.push({ model: spec.model, delegate: delegateName(spec.model), file: `${spec.model}.jsonl.gz`, rows, key });
    total += rows;
    console.log(`  ${spec.model.padEnd(20)} ${String(rows).padStart(8)} rows`);
  }

  const manifest = {
    createdAt: new Date().toISOString(),
    source,
    page: PAGE,
    totalRows: total,
    tables,
  };
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", { mode: FILE_MODE });

  console.log(`\n${total} rows in ${tables.length} tables → ${dir}`);
  console.log(`Restore with:  npx tsx scripts/restore-turso.ts --from ${dir}`);
}

main()
  .catch((err) => {
    console.error("Backup failed:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
