/**
 * The harness of suite statsfilter (tests/test-stats-filter.ts, tests/test-stats-filter-2.ts): a throwaway SQLite
 * (`prisma db push`), no dotenv, no Turso, no model call; one seeded world — user A with three modules (a Statistik I with a
 * Konzept-Lernen per-day row, a Lineare Algebra, an Analysis I whose lectures are gone), SRS items and an exam; user B, who
 * shares a module name with A; user C, who has no AppConfig row. Statistics and maths content only (root rule 12).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

let failed = 0;
export const failures = () => failed;
export function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failed++; console.error(`  ✗ FAIL ${name}${detail !== undefined ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`); }
}

/** A throwaway database with the schema pushed; `run` gets the client, the folder is removed afterwards. */
export async function withDb(run: (db: PrismaClient) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stats-filter-"));
  const dbUrl = `file:${path.join(dir, "stats.db")}`;
  let db: PrismaClient | null = null;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GCS_BUCKET_NAME"]) delete process.env[k];
    const { PrismaClient: Client } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    db = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
    (globalThis as { prisma?: unknown }).prisma = db; // before any module that imports @/lib/db loads
    await run(db);
  } finally {
    await db?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export const DAY = 86_400_000;
export const NOW = new Date("2026-10-25T10:00:00.000Z");
export const ago = (days: number) => new Date(NOW.getTime() - days * DAY);
export const STAT = "Statistik I";
export const ALGEBRA = "Lineare Algebra";
export const OLD = "Analysis I";

export interface World { a: string; b: string; c: string; items: string[] }

/** User A: three modules (a Statistik I with a v2 per-day row, a Lineare Algebra, an Analysis I whose lectures are gone), SRS items, an exam. User B shares a module name with A. */
export async function seed(db: PrismaClient): Promise<World> {
  const a = (await db.user.create({ data: { email: "stats-a@example.test" } })).id;
  const b = (await db.user.create({ data: { email: "stats-b@example.test" } })).id;
  const c = (await db.user.create({ data: { email: "stats-c@example.test" } })).id; // no AppConfig row, ever, until a write makes one
  await db.appConfig.create({ data: { userId: a, language: "german" } });
  await db.appConfig.create({ data: { userId: b, language: "german" } });

  const item = (subjectMain: string, subjectSub: string, semester: number, currentLevel: number, nextDays: number, version: number) =>
    db.sRSItem.create({
      data: {
        userId: a, subjectMain, subjectSub, semester, currentLevel, version,
        nextReviewDate: new Date(NOW.getTime() + nextDays * DAY), ladderDueDate: new Date(NOW.getTime() + (nextDays + 2) * DAY),
        lastFeedback: `Rückmeldung ${subjectSub}`,
      },
    });
  const i1 = await item(STAT, "Lagemaße", 1, 2, 3, 4);
  const i2 = await item(STAT, "Streuung", 1, 0, 1, 1);
  const i3 = await item(ALGEBRA, "Matrizen", 2, 1, 7, 2);
  await db.exam.create({ data: { userId: a, semester: 1, subjectMain: STAT, label: "Klausur", date: new Date(NOW.getTime() + 30 * DAY) } });

  const log = (userId: string, subjectMain: string, subjectSub: string, daysAgo: number, passed: boolean, level: number, itemId: string | null = null, extra: object = {}) =>
    db.reviewLog.create({ data: { userId, subjectMain, subjectSub, level, passed, completedAt: ago(daysAgo), itemId, feedback: passed ? null : `Wiederholen: ${subjectSub}`, ...extra } });
  // Statistik I: six v1 reviews (4 passed) + the v2 per-day row (passed)
  for (const [d, sub, p, l, it] of [
    [0.1, "Lagemaße", true, 0, i1.id], [1, "Lagemaße", true, 1, i1.id], [3, "Streuung", false, 1, i2.id],
    [10, "Lagemaße", true, 2, i1.id], [40, "Streuung", true, 2, i2.id], [100, "Streuung", false, 0, i2.id],
  ] as const) await log(a, STAT, sub, d, p, l, it);
  await log(a, STAT, "Konzept-Lernen: Lagemaße", 0.2, true, 0, "lec1", { id: "cl_lec1_5", source: "concepts" });
  // Lineare Algebra: four (3 passed)
  for (const [d, p] of [[2, true], [5, false], [20, true], [60, true]] as const) await log(a, ALGEBRA, "Matrizen", d, p, 1, i3.id);
  // Analysis I: lectures deleted long ago (no itemId) — five reviews older than the tab's 365-day window, two inside it (4 of 7 passed)
  for (const [d, p] of [[400, true], [420, false], [450, true], [500, false], [520, true], [150, true], [200, false]] as const) await log(a, OLD, "Differenzieren", d, p, 0);
  // B: the same module name, its own reviews
  for (const [d, p] of [[1, true], [2, false], [3, true]] as const) await log(b, STAT, "Lagemaße", d, p, 0);
  return { a, b, c, items: [i1.id, i2.id, i3.id] };
}

/** Every row the filter must never touch, as JSON: reviews, SRS items (levels, both dates, version, feedback) and exams. */
export async function snapshotOf(db: PrismaClient, userId: string): Promise<string> {
  const [logs, items, exams] = await Promise.all([
    db.reviewLog.findMany({ where: { userId }, orderBy: { id: "asc" } }),
    db.sRSItem.findMany({ where: { userId }, orderBy: { id: "asc" } }),
    db.exam.findMany({ where: { userId }, orderBy: { id: "asc" } }),
  ]);
  return JSON.stringify({ logs, items, exams });
}

export const rawFilter = async (db: PrismaClient, userId: string) => (await db.appConfig.findUnique({ where: { userId } }))?.statsFilter ?? null;
