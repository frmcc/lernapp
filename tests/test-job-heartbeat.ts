// @suite heartbeat
/**
 * The BackgroundJob heartbeat — run with `npm run test:heartbeat`.
 *
 * Offline, but NOT pure: this is the one thing about the heartbeat that cannot
 * be reasoned about, only measured, so the suite runs a real PrismaClient
 * against a throwaway SQLite file (`prisma db push` into a temp dir, dropped at
 * the end — the developer's dev.db is never opened).
 *
 * Why it exists: all four copies of the heartbeat used to beat with
 * `prisma.backgroundJob.update({ where, data: {} })`, on the belief that any
 * update bumps `@updatedAt`. It does not — Prisma compiles an empty `data` to
 * a bare SELECT and the row is never written, so the beat had never once
 * beaten and GET /api/quiz/submit reliably stamped "Job timed out" on Shortcut
 * uploads whose blueprint step ran past ten minutes. That is a defect no type
 * checker and no unit test on the interval could see: the code looks right.
 *
 * So the assertions below are deliberately about the DATABASE, not the call:
 *   1. a beat MOVES updatedAt              — fails against the `data: {}` version
 *   2. a beat moves NOTHING ELSE           — `cancelRequested: false` would eat
 *                                            the stop button, `status:
 *                                            "processing"` would promote a job
 *                                            the caller left pending
 *   3. the empty-data write really is inert — the measurement itself, kept so a
 *                                            Prisma upgrade that changes it
 *                                            shows up here and not in prod
 *   4. the beat interval still fits three times into the stale-job window
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "heartbeat-test-"));
  const dbUrl = `file:${path.join(dir, "heartbeat.db")}`;
  try {
    // A throwaway database with the real schema. `--url` overrides whatever
    // prisma.config.ts would have read, so no env of the developer's can point
    // this at a database that matters.
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });

    // Set BEFORE the first import: src/lib/db.ts picks its adapter at module
    // load, and TURSO_DATABASE_URL would send it to production.
    process.env.DATABASE_URL = dbUrl;
    delete process.env.TURSO_DATABASE_URL;
    const { prisma } = await import("../src/lib/db");
    const { beatJob, startJobHeartbeat, HEARTBEAT_MS } = await import("../src/lib/jobs/job-heartbeat");

    const user = await prisma.user.create({ data: { email: "heartbeat@example.test" } });
    const job = await prisma.backgroundJob.create({
      data: {
        type: "quiz_generation",
        // "pending", not "processing": a beat must not promote it (assertion 2).
        status: "pending",
        subjectMain: "Statistik",
        subjectSub: "Konfidenzintervalle",
        // The stop button, already pressed. A beat that writes cancelRequested
        // would silently un-press it.
        cancelRequested: true,
        userId: user.id,
      },
    });
    const read = () => prisma.backgroundJob.findUniqueOrThrow({ where: { id: job.id } });

    console.log("a beat moves updatedAt");
    {
      const before = await read();
      await sleep(30); // ms-precision timestamps: just enough that "same instant" is not the reason
      await beatJob(job.id);
      const after = await read();
      check("updatedAt advanced",
        after.updatedAt.getTime() > before.updatedAt.getTime(),
        `${before.updatedAt.toISOString()} → ${after.updatedAt.toISOString()} (data:{} would leave it untouched)`);
    }

    console.log("a beat moves NOTHING else");
    {
      const before = await read();
      await sleep(30);
      await beatJob(job.id);
      const after = await read();
      const untouched = (Object.keys(before) as (keyof typeof before)[]).filter((k) => k !== "updatedAt");
      for (const key of untouched) {
        const a = before[key] instanceof Date ? (before[key] as Date).getTime() : before[key];
        const b = after[key] instanceof Date ? (after[key] as Date).getTime() : after[key];
        check(`${String(key)} unchanged`, a === b, `${String(a)} → ${String(b)}`);
      }
      // Named explicitly because these two are the tempting wrong beats.
      check("the stop request survived the beat", after.cancelRequested === true);
      check("a pending job was not promoted to processing", after.status === "pending");
    }

    console.log("the dead idiom really is dead");
    {
      const before = await read();
      await sleep(30);
      await prisma.backgroundJob.update({ where: { id: job.id }, data: {} });
      const after = await read();
      check("update with empty data does not touch updatedAt",
        after.updatedAt.getTime() === before.updatedAt.getTime(),
        `${before.updatedAt.toISOString()} → ${after.updatedAt.toISOString()} — if this now PASSES a write, re-read the comment in src/lib/jobs/job-heartbeat.ts`);
    }

    console.log("a beat on a job that is gone is survivable");
    {
      // Best effort by contract: the run must never die because its status row
      // could not be written (a cancelled job's row can be deleted under it).
      let threw: unknown = null;
      await beatJob("no-such-job").catch((e) => { threw = e; });
      check("beating a missing job does not throw", threw === null, String(threw));
    }

    console.log("the timer");
    {
      const stop = startJobHeartbeat(job.id);
      check("returns a stopper", typeof stop === "function");
      const before = await read();
      stop();
      await sleep(50);
      const after = await read();
      check("stopping before the first interval leaves the row alone",
        after.updatedAt.getTime() === before.updatedAt.getTime());
      // The consumer is GET /api/quiz/submit, which calls a job with no beat
      // for STALE_JOB_MS dead. That threshold is derived as 3×HEARTBEAT_MS + 1
      // minute; if the beat interval ever grows past a third of it, a healthy
      // run becomes killable again.
      check("three beats plus slack still make the ten minutes the poller reports",
        3 * HEARTBEAT_MS + 60_000 === 10 * 60_000, `HEARTBEAT_MS=${HEARTBEAT_MS}`);
    }

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }

  if (failures) {
    console.error(`\n${failures} heartbeat check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll heartbeat checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
