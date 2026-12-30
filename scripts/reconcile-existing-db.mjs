// prov · historical: apply prisma/reconcile-existing-db.sql to an existing Turso/SQLite database
// Applies prisma/reconcile-existing-db.sql to an EXISTING Turso/SQLite database,
// ignoring "duplicate column" / "already exists" errors so it is safe to re-run.
//
// WHY THIS EXISTS: `prisma db push` fails against a libsql:// URL (P1012 — the
// sqlite provider only accepts file: URLs), so schema changes never reach the
// production Turso DB on deploy. Run this after any additive schema change to
// bring the live DB in sync.
//
// Usage (loads .env automatically if present):
//   node scripts/reconcile-existing-db.mjs
//   # or explicitly:
//   TURSO_DATABASE_URL=... TURSO_AUTH_TOKEN=... node scripts/reconcile-existing-db.mjs

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createClient } from "@libsql/client";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Best-effort .env load (no dependency): only fills vars that aren't already set.
try {
  const env = readFileSync(join(__dirname, "..", ".env"), "utf8");
  for (const line of env.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"\n]*)"?\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
} catch { /* no .env — rely on the shell environment */ }

const url = process.env.TURSO_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("Set TURSO_DATABASE_URL (+ TURSO_AUTH_TOKEN) or DATABASE_URL.");
  process.exit(1);
}

const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });

const IGNORE = /duplicate column name|already exists/i;

// Strip full-line comments FIRST, then split — so a ';' inside a comment can't
// fracture a statement (the exact trap that broke the naive split).
const sqlPath = join(__dirname, "..", "prisma", "reconcile-existing-db.sql");
const statements = readFileSync(sqlPath, "utf8")
  .split("\n")
  .filter((l) => !l.trim().startsWith("--"))
  .join("\n")
  .split(";")
  .map((s) => s.trim())
  .filter(Boolean);

let applied = 0;
let skipped = 0;
for (const stmt of statements) {
  try {
    await client.execute(stmt);
    applied++;
  } catch (e) {
    if (IGNORE.test(String(e?.message))) {
      skipped++;
    } else {
      console.error("FAILED:", stmt.split("\n")[0], "\n ", e.message);
      process.exit(1);
    }
  }
}

console.log(`Reconcile complete: ${applied} applied, ${skipped} already present.`);
