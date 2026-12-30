/**
 * The harness of suite conceptt1only (tests/test-concept-t1-only.ts, tests/test-concept-t1-only-2.ts): a throwaway SQLite
 * (`prisma db push`), no dotenv, no Turso, no model call; every instant passed in. One account with two modules — M5
 * „Statistik II“ (semester 3) and MA1 „Analysis I“ (semester 3) — each a lecture, a Kern concept with its core row and a
 * plain concept with fact rows of tier T1 and T2. Statistics and maths content only (root rule 12).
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

/** A throwaway database with the schema pushed; `run` gets the client (also `globalThis.prisma`), the folder goes afterwards. */
export async function withDb(run: (db: PrismaClient) => Promise<void>): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-t1-only-"));
  const dbUrl = `file:${path.join(dir, "t1.db")}`;
  let db: PrismaClient | null = null;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "GCS_BUCKET_NAME"]) delete process.env[k];
    const { prisma } = await import("../src/lib/db");
    db = prisma;
    await run(db);
  } finally {
    await db?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

export const MIN = 60_000;
export const STAT = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
export const ANA = { semester: 3, subjectMain: "Analysis I", moduleCode: "MA1" };
export type Mod = typeof STAT;
export const keyOf = (m: Mod) => `${m.semester}|${m.subjectMain}`;
let seq = 0;

/** One account (engine team, Mon–Fri 60, Saturday 45, Sunday off) and a per-module builder; `day` = the study day number of TUE. */
export async function world(db: PrismaClient, tag: string, TUE: number, date: (day: number) => Date) {
  const user = await db.user.create({ data: { email: `${tag}@example.test` } });
  await db.appConfig.create({ data: { userId: user.id, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
  const userId = user.id;
  /** A module: its lecture, a Kern concept with its core row, a plain concept; `fact` adds a verified fact and its row. */
  async function module(m: Mod) {
    const lecture = await db.conceptLecture.create({ data: { userId, uploadId: `up-${tag}-${m.moduleCode}`, ...m, title: `${m.subjectMain}: Grundbegriffe`, lane: "team", createdAt: date(TUE - 14) } });
    const concept = (name: string, extra: Record<string, unknown> = {}) => db.concept.create({
      data: { userId, lectureId: lecture.id, ...m, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", ...extra },
    });
    const kern = await concept(m === STAT ? "Varianz" : "Grenzwert", { kern: true });
    const base = await concept(m === STAT ? "Spannweite" : "Folge");
    const row = (unitKind: string, unitId: string, conceptId: string, data: Record<string, unknown> = {}) => db.conceptMemory.create({
      data: { userId, conceptId, lectureId: lecture.id, ...m, unitKind, unitId, tier: "T1", phase: "review", stability: 20, reps: 3, lastReviewAt: date(TUE - 10),
        lastForm: "reverse", lastCorrect: true, ladderDueDate: date(TUE), nextReviewDate: date(TUE), ...data },
    });
    const core = await row("core", kern.id, kern.id);
    const fact = async (subject: string, tier: string, mem: Record<string, unknown> = {}) => {
      const f = await db.conceptFact.create({ data: { userId, conceptId: base.id, lectureId: lecture.id, moduleCode: m.moduleCode, handle: `F${++seq}`, type: "definition",
        facet: "definition", tier, subject, text: `${subject} ist ein Kennwert.`, anchor: `${subject} ist ein Kennwert`, page: 3, status: "verified" } });
      const r = await row("fact", f.id, base.id, { tier, ...mem });
      return { factId: f.id, rowId: r.id };
    };
    return { lecture, kern, base, core, row, fact };
  }
  return { userId, module };
}

/** Every memory row of the account as it stands (dates, flags, version, updatedAt): the switch must never move one. */
export async function memorySnapshot(db: PrismaClient, userId: string): Promise<string> {
  return JSON.stringify(await db.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } }));
}
