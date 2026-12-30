/**
 * A shared database harness (once the module page's suite `moduledb`, whose seeded world went with that page on 2026-11-24;
 * suites conceptnlm and activework use what is left): a throwaway SQLite (`prisma db push`), no dotenv, no Turso, no model
 * call; the client on `globalThis.prisma` before the modules under test load, every SQL statement kept in `queryLog`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

let failed = 0;
export function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failed++; console.error(`  ✗ FAIL ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
}
export const failures = () => failed;
/** Every SQL statement the client ran, in order (Prisma query events): the read budgets count round trips, as Turso runs them
 *  one after another. */
export const queryLog: string[] = [];

/** A throwaway database with the schema pushed; `run` gets the client, the folder is removed afterwards. */
export async function withDb(tag: string, run: (db: PrismaClient, dir: string) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `module-db-${tag}-`));
  const dbUrl = `file:${path.join(dir, "modules.db")}`;
  let db: PrismaClient | null = null;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GCS_BUCKET_NAME"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const client = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }), log: [{ emit: "event", level: "query" }] });
    client.$on("query", (e) => { queryLog.push(e.query); });
    db = client;
    (globalThis as { prisma?: unknown }).prisma = db;
    await run(db, dir);
  } finally {
    await db?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
