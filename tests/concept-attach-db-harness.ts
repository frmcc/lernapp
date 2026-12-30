/**
 * The harness of suite conceptattachdb (tests/test-concept-attach-db.ts and -2.ts … -10.ts): a throwaway SQLite (`prisma db
 * push`), no dotenv, no Turso, no model call; every database call logged as "<Model>.<operation>" and counted while in
 * flight (`drive` settles a drain on a manual clock), and one armed version bump that lands between a row's read and its
 * compare-and-set; a statistics world (one module, lectures, concepts, facts, memory rows, attachments inserted directly
 * with their mapping JSON). Statistics only (root rule 12).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";

const tally = { failures: 0 };
export function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { tally.failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
export const failures = () => tally.failures;

const HOUR = 3_600_000;
export const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
/** The suite's study day: a Monday in the lecture period (Sunday off). */
export const T_ISO = "2026-11-02";

/** Database calls in flight, so `drive` moves a manual clock only once they settled. */
let inFlight = 0;

/** Settles `p` on a manual clock (the drain's timers, tests/team-upload-harness.ts › ManualClock): until no database call
 *  has been in flight for a few event-loop turns, then the clock moves timer by timer. */
export async function drive<T>(p: Promise<T>, clock: { now(): number; step(): boolean }): Promise<T> {
  const s: { done: boolean; v?: T; e?: unknown; failed?: boolean } = { done: false };
  p.then((v) => { s.done = true; s.v = v; }, (e) => { s.done = s.failed = true; s.e = e; });
  const limit = clock.now() + 6 * HOUR;
  for (;;) {
    for (let quiet = 0, i = 0; quiet < 6 && i < 200_000; i++) { await new Promise((r) => setImmediate(r)); quiet = inFlight ? 0 : quiet + 1; }
    if (s.done) break;
    if (clock.now() > limit || !clock.step()) throw new Error("drive: the clock ran out");
  }
  if (s.failed) throw s.e;
  return s.v as T;
}

/** A throwaway database behind `src/lib/db.ts`: the call log, the armed bump (`hook.bump`), the raw client beside it. */
export async function openDb(tag: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `${tag}-`));
  const dbUrl = `file:${path.join(dir, "attach.db")}`;
  execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
  process.env.DATABASE_URL = dbUrl;
  for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN"]) delete process.env[k];
  const { PrismaClient: Client } = await import("@prisma/client");
  const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
  const raw = new Client({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
  const log: string[] = [];
  const hook = { bump: false, bumped: 0 };
  (globalThis as { prisma?: unknown }).prisma = raw.$extends({
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          log.push(`${model}.${operation}`);
          inFlight++;
          try {
            const where = (args as { where?: { id?: unknown; version?: unknown } }).where;
            if (hook.bump && model === "ConceptMemory" && operation === "updateMany" && typeof where?.id === "string" && where.version !== undefined) {
              hook.bump = false;
              hook.bumped++;
              await raw.conceptMemory.updateMany({ where: { id: where.id }, data: { version: { increment: 1 } } });
            }
            return await query(args);
          } finally {
            inFlight--;
          }
        },
      },
    },
  });
  const { prisma } = await import("../src/lib/db");
  const close = async () => { await raw.$disconnect().catch(() => {}); fs.rmSync(dir, { recursive: true, force: true }); };
  return { prisma, raw, log, hook, close };
}

export interface MappingQuestion { units?: string[]; slides?: { sourceId: string; page: number }[]; practice?: boolean }
/** A verified mapping as `concept-attach.ts › verifyAttach` stores it (gen 1). */
export const mappingJson = (uploads: string[], questions: MappingQuestion[], statements: { weight: "plus" | "minus"; units: string[] }[] = []) => JSON.stringify({
  gen: 1, uploads,
  questions: questions.map((q, i) => ({
    key: `K${i + 1}`, no: String(i + 1), text: "Welche fünf Skalenniveaus gibt es? Erläutern Sie jedes kurz.", page: 1, practice: q.practice === true,
    solutionPage: null, slides: q.slides ?? [], units: q.units ?? [], parts: [],
  })),
  statements: statements.map((s, i) => ({ key: `S${i + 1}`, quote: "Das ist klausurrelevant.", page: 2, weight: s.weight, slides: [], units: s.units })),
  extras: [], dropped: 0,
});

/** One account on the statistics module: lectures, concepts, facts, rows, attachments; `at(day, hour)` Berlin instants. */
export async function world(prisma: PrismaClient, tag: string) {
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const T = dayOfIso(T_ISO);
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  const date = (day: number) => berlinDateOfDay(day);
  let seq = 0;
  const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
  const userId = user.id;
  await prisma.appConfig.create({
    data: { userId, conceptsOverride: true, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [120, 120, 120, 120, 120, 120, 0] }) },
  });
  const lecture = (day: number, title = "Messen und Skalenniveaus", uploadId = `up-${tag}-${++seq}`) =>
    prisma.conceptLecture.create({ data: { userId, uploadId, ...MOD, title, lane: "team", createdAt: at(day) } });
  const concept = (lectureId: string, name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
    data: { userId, lectureId, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", ...extra },
  });
  const fact = (c: { id: string; lectureId: string }, tier: "T1" | "T2" | "T3", extra: Record<string, unknown> = {}) => prisma.conceptFact.create({
    data: {
      userId, conceptId: c.id, lectureId: c.lectureId, handle: `F${++seq}`, type: "definition", facet: "definition", tier, subject: "Median",
      text: "Der Median teilt die geordneten Werte in zwei Hälften.", anchor: "Der Median teilt die geordneten Werte", page: 3, status: "verified", sourceId: `src-${tag}`, ...extra,
    },
  });
  /** A memory row (default: a T1 fact in review). */
  const row = (c: { id: string; lectureId: string }, unitId: string, data: Record<string, unknown> = {}) => prisma.conceptMemory.create({
    data: { userId, conceptId: c.id, lectureId: c.lectureId, ...MOD, unitKind: "fact", unitId, tier: "T1", phase: "review", ...data },
  });
  const attach = (uploadId: string, mapping: string, extra: Record<string, unknown> = {}) => prisma.conceptAttachment.create({
    data: { userId, uploadId, ...{ semester: MOD.semester, subjectMain: MOD.subjectMain }, kind: "kontrollfragen", name: "Kontrollfragen Statistik.pdf", format: "pdf", sha256: `sha-${++seq}`, pageCount: 2, mapping, ...extra },
  });
  /** A graded attempt whose signal reached the unit's row, submitted at `when`. */
  const answer = async (c: { id: string; lectureId: string }, unit: { kind: "fact" | "set"; id: string }, when: Date) => {
    const targets = unit.kind === "fact" ? { facts: [unit.id], primary: unit } : { sets: [unit.id], primary: unit };
    const item = await prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: c.lectureId, conceptId: c.id, family: "reverse_cue", lane: "breadth", text: "Was teilt der Median?", secret: "{}", targets: JSON.stringify(targets), dedupeKey: `k${++seq}`, status: "live" },
    });
    return prisma.conceptAttempt.create({
      data: {
        userId, itemId: item.id, clientAttemptId: `c-${++seq}`, rundeId: `r-${seq}`, studyDay: T, climbContext: "spaced", status: "graded", grader: "code",
        verdict: "correct", submittedAt: when, signalSentAt: when,
      },
    });
  };
  const exam = (day: number, subjectMain = MOD.subjectMain, semester = MOD.semester) => prisma.exam.create({ data: { userId, semester, subjectMain, date: date(day) } });
  return { userId, T, at, date, lecture, concept, fact, row, attach, answer, exam };
}

/** A T2 unit born sweep-only: no ladder, no day until the exam layer places a sweep. */
export const BORN_SWEEP = { tier: "T2", sweepOnly: true, phase: "new", stability: 1 };

/** Every row of the account keyed "<unitKind>:<unitId>", without the columns the focus may change for bookkeeping. */
export async function snapshot(prisma: PrismaClient, userId: string): Promise<Map<string, string>> {
  const rows = await prisma.conceptMemory.findMany({ where: { userId } });
  const skip = new Set(["version", "updatedAt", "focusAt", "focus"]);
  return new Map(rows.map((r) => [`${r.unitKind}:${r.unitId}`,
    JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !skip.has(k))))]));   // dates as ISO instants
}

/** The keys whose snapshot differs (or exists on one side only). */
export const snapshotDiff = (a: Map<string, string>, b: Map<string, string>): string[] =>
  [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k));
