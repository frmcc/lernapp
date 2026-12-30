// @suite tickgate
/**
 * The team tick's gate: its predicate (src/lib/team/team-tick-gate.ts › wakeReasons) — run with `npm run test:tickgate`.
 *
 * Offline, DB-backed like tests/test-team-grade-hold.ts: a throwaway SQLite (`prisma db push`), no dotenv, no Turso, no
 * model call. Pins that every clause flips the verdict and flips back, that open work no clause keeps alive is named in
 * `blind` and never forwarded, that a non-team or ungranted account is ignored, the deliberate deferrals (a quota pause,
 * a render polled lately, a sign-in deferral), that an idle verdict means the tick's own steps would do nothing (no slice,
 * no run), that the gate fails open, and the constants the doc and the Scheduler depend on. Statistics content only
 * (root rule 12).
 */
// SECTIONS (grep "^// §"):
//   §1 every clause flips · §2 scoping · §3 deliberate deferrals · §4 idle ⇒ the tick is a no-op · §5 fail-open · §6 constants
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const MIN = 60_000;
const H = 60 * MIN;
/** A Wednesday noon in Berlin (CET), far from the night window. */
const NOON = new Date("2026-11-04T12:00:00+01:00");
/** 02:30 Berlin the night after. */
const NIGHT = new Date("2026-11-05T02:30:00+01:00");
/** Saturday 03:00 Berlin: the week run's window is open. */
const SAT = new Date("2026-11-07T03:00:00+01:00");
const at = (base: Date, ms: number) => new Date(base.getTime() + ms);

/** The probe's shared state: a uniNotebook.findMany that throws or stalls once (§5). */
const fault: { mode: "none" | "throw" | "stall" } = { mode: "none" };

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-tick-gate-test-"));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;
    for (const k of [
      "TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN",
      "SERVICE_ROLE", "K_SERVICE", "TEAM_TICK_SECRET", "TEAM_TICK_MAIN_URL", "NOTEBOOKLM_API_URL",
    ]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    const client = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) });
    // The fault hook: one uniNotebook.findMany that throws, or answers after 300 ms (the probe budget in §5 is 50 ms).
    (globalThis as { prisma?: unknown }).prisma = client.$extends({
      query: {
        uniNotebook: {
          async findMany({ args, query }) {
            const mode = fault.mode;
            fault.mode = "none";
            if (mode === "throw") throw new Error("a probe that fails");
            if (mode === "stall") await new Promise((r) => setTimeout(r, 300));
            return query(args);
          },
        },
      },
    });
    const { prisma } = await import("../src/lib/db");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { createRun, ensurePeriodicRuns } = await import("../src/lib/concepts/concept-team-runs");
    const { needsSweep } = await import("../src/lib/concepts/concept-notebook-store");
    const { TEXT, AUTH_TEXTS } = await import("../src/lib/quiz/concept-nlm-text");
    const { startDrainIfIdle } = await import("../src/lib/team/team-kick");
    const gate = await import("../src/lib/team/team-tick-gate");
    const { wakeReasons, TICK_DUTIES } = gate;
    type WakeReason = import("../src/lib/team/team-tick-gate").WakeReason;
    type TeamClock = import("../src/lib/concepts/concept-team-types").TeamClock;

    /* the accounts: one team account with the NotebookLM grant, one ladder account */
    const mkUser = async (email: string, team: boolean) => {
      const id = (await prisma.user.create({ data: { email } })).id;
      await prisma.appConfig.create({
        data: { userId: id, currentSemester: 1, modulePresets: "[]", language: "german", conceptsOverride: team, conceptEngine: team ? "team" : "ladder", notebookLmOverride: true },
      });
      return id;
    };
    const U = await mkUser("gate-team@example.test", true);
    const OTHER = await mkUser("gate-ladder@example.test", false);
    const lecture = async (userId: string) => (await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${userId}`, subjectMain: "Statistik I", title: "Streuungsmaße" } })).id;
    const LECTURE = await lecture(U);
    const LECTURE_OTHER = await lecture(OTHER);

    const reset = async () => {
      await prisma.conceptTask.deleteMany({});
      await prisma.conceptRun.deleteMany({});
      await prisma.conceptDrainer.deleteMany({});
      await prisma.backgroundJob.deleteMany({});
      await prisma.conceptNotebook.deleteMany({});
      await prisma.conceptImage.deleteMany({});
      await prisma.uniNotebook.deleteMany({});
      await prisma.uniEvent.deleteMany({});
    };
    const exercised = new Set<WakeReason>();
    const verdict = async (now: Date) => {
      const v = await wakeReasons(now);
      for (const r of v.forward) exercised.add(r);
      return v;
    };
    /** `reason` is forwarded with the fixture and gone once it is undone; nothing else forwards in either state. */
    const flips = async (name: string, reason: WakeReason, now: Date, make: () => Promise<unknown>, undo: () => Promise<unknown>) => {
      const before = await verdict(now);
      await make();
      const on = await verdict(now);
      await undo();
      const off = await verdict(now);
      check(`${name} → "${reason}", undone → gone`, !before.forward.includes(reason) && on.forward.includes(reason) && !off.forward.includes(reason), { before, on, off });
      await reset();
    };
    const run = async (kind: "upload" | "grade", key: string, task: Record<string, unknown>, userId = U) =>
      (await createRun({ userId, kind, ...(kind === "grade" ? { periodKey: `runde:${key}` } : {}) }, [{ key, role: "verifier", priorityClass: 2, input: {}, ...task } as never])).run;
    const notebook = (data: Record<string, unknown>, userId = U, lectureId = LECTURE) =>
      prisma.conceptNotebook.create({ data: { userId, lectureId, kind: "video", conceptId: `c-${Math.random().toString(36).slice(2)}`, title: "Varianz — Streuungsmaße", ...data } });

    // §1 every clause flips
    console.log("§1 every clause flips the verdict");
    await reset();
    const quiet = await verdict(NOON);
    check("an account with nothing to do: nothing forwarded, deferred or blind", !quiet.forward.length && !quiet.deferred.length && !quiet.blind.length, quiet);

    await flips("a live drainer lease", "slice", NOON,
      () => prisma.conceptDrainer.create({ data: { userId: U, holder: "h", leaseUntil: at(NOON, 30_000) } }), () => prisma.conceptDrainer.deleteMany({}));
    await flips("a drainer heartbeat 60 s old (the hand-over gap)", "slice", NOON,
      () => prisma.conceptDrainer.create({ data: { userId: U, heartbeatAt: at(NOON, -60_000) } }), () => prisma.conceptDrainer.deleteMany({}));
    {
      await prisma.conceptDrainer.create({ data: { userId: U, heartbeatAt: at(NOON, -100_000) } });
      const v = await verdict(NOON);
      check("a heartbeat 100 s old (past drainerLeaseMs): no slice", !v.forward.includes("slice"), v);
      await reset();
    }
    const job = (data: Record<string, unknown>) => prisma.backgroundJob.create({ data: { type: "concept_team_upload", status: "processing", subjectMain: "Statistik I", userId: U, ...data } });
    await flips("an upload job beaten 5 min ago", "job", NOON,
      () => job({ createdAt: at(NOON, -20 * MIN), updatedAt: at(NOON, -5 * MIN) }), () => prisma.backgroundJob.deleteMany({}));
    {
      const j = await job({ createdAt: at(NOON, -20 * MIN), updatedAt: at(NOON, -11 * MIN) });
      const v = await verdict(NOON);
      check("an upload job not beaten for 11 min: no job, and it is blind", !v.forward.includes("job") && v.blind.includes("job concept_team_upload 20m"), v);
      await createRun({ userId: U, kind: "upload", jobId: j.id }, []);
      const w = await verdict(NOON);
      check("…once a team run owns that job, it is the run clauses' and not blind", !w.blind.length, w);
      await reset();
    }
    await flips("an Abendkapitel run 40 min in (nothing beats it)", "job", NOON,
      () => job({ type: "daily_reading", createdAt: at(NOON, -40 * MIN), updatedAt: at(NOON, -40 * MIN) }), () => prisma.backgroundJob.deleteMany({}));
    {
      await job({ type: "daily_reading", createdAt: at(NOON, -170 * MIN), updatedAt: at(NOON, -170 * MIN) });
      const v = await verdict(NOON);
      await prisma.backgroundJob.updateMany({ data: { createdAt: at(NOON, -190 * MIN), updatedAt: at(NOON, -190 * MIN) } });
      const w = await verdict(NOON);
      check("an Abendkapitel run 2 h 50 min in: still job; 3 h 10 min in (a dead run): no job, named blind",
        v.forward.includes("job") && !w.forward.includes("job") && w.blind.includes("job daily_reading 190m"), { v, w });
      await reset();
    }
    {
      await job({ type: "podcast_audio", createdAt: at(NOON, -40 * MIN), updatedAt: at(NOON, -40 * MIN) });
      const v = await verdict(NOON);
      await prisma.backgroundJob.updateMany({ data: { createdAt: at(NOON, -50 * MIN), updatedAt: at(NOON, -50 * MIN) } });
      const w = await verdict(NOON);
      check("a v1 podcast 40 min in: job; 50 min in: no job, named blind", v.forward.includes("job") && !w.forward.includes("job") && w.blind.includes("job podcast_audio 50m"), { v, w });
      await reset();
    }
    // `updatedAt` = the build's last write (the start's upsert, then one per uploaded file).
    const uniNb = (createdAt: Date, updatedAt = createdAt) => prisma.uniNotebook.create({ data: { userId: U, scope: "folder", scopeKey: "Statistik I", title: "Statistik I", status: "pending", createdAt, updatedAt } });
    await flips("a Uni notebook build started 30 min ago", "uni-notebook", NOON, () => uniNb(at(NOON, -30 * MIN)), () => prisma.uniNotebook.deleteMany({}));
    {
      await uniNb(at(NOON, -50 * MIN));
      const v = await verdict(NOON);
      check("a Uni notebook build started 50 min ago, nothing since: not forwarded, named blind", !v.forward.includes("uni-notebook") && v.blind.includes("uni-notebook 50m"), v);
      await reset();
    }
    {
      await uniNb(at(NOON, -90 * MIN), at(NOON, -10 * MIN));
      const v = await verdict(NOON);
      check("an org notebook started 90 min ago that uploaded a file 10 min ago: still forwarded", v.forward.includes("uni-notebook"), v);
      await reset();
    }

    {
      const v = await verdict(NIGHT);
      await ensurePeriodicRuns(U, NIGHT);
      const w = await verdict(NIGHT);
      check("02:30 Berlin without the night's run → night; ensured → gone (its plan_night is ready now)",
        v.forward.includes("night") && !w.forward.includes("night") && w.forward.includes("ready"), { v, w });
      await reset();
    }
    {
      await ensurePeriodicRuns(U, NIGHT);
      await prisma.conceptTask.deleteMany({ where: { role: "plan_night" } });
      const v = await verdict(NIGHT);
      check("the night's run without its plan_night (a createRun killed before its enqueue) → night", v.forward.includes("night"), v);
      await reset();
    }
    {
      await prisma.conceptDrainer.create({ data: { userId: U, lastActiveAt: at(NOON, -26 * H) } });
      const v = await verdict(NOON);
      check("15:00-ish with his last activity yesterday: no night", !v.forward.includes("night"), v);
      await prisma.conceptDrainer.updateMany({ data: { lastActiveAt: at(NOON, -1 * H) } });
      const w = await verdict(NOON);
      await ensurePeriodicRuns(U, NOON);
      const x = await verdict(NOON);
      check("active this study day and no run for the night ahead → night; ensured → gone", w.forward.includes("night") && !x.forward.includes("night"), { w, x });
      await reset();
    }
    {
      const connections = CONCEPT_POLICY.connections as { on: boolean };
      const was = connections.on;
      const v0 = await verdict(SAT);
      connections.on = true;
      const v1 = await verdict(SAT);
      await ensurePeriodicRuns(U, SAT);
      const v2 = await verdict(SAT);
      connections.on = was;
      check("Saturday 03:00: no week while connections are off; on → week; ensured → gone",
        !v0.forward.includes("week") && v1.forward.includes("week") && !v2.forward.includes("week"), { v0, v1, v2 });
      if (v1.forward.includes("week")) exercised.add("week");
      await reset();
    }

    await flips("a ready class-2 task", "ready", NOON, () => run("upload", "v1", {}), () => prisma.conceptTask.deleteMany({}));
    await flips("a micro grade inside its hold", "held", NOON,
      () => run("grade", "g1", { role: "grader_micro", priorityClass: 0, notBefore: at(NOON, 20_000) }), () => prisma.conceptTask.deleteMany({}));
    await flips("a running task whose lease ran out", "recover", NOON, async () => {
      const r = await run("upload", "v2", {});
      await prisma.conceptTask.updateMany({ where: { runId: r.id }, data: { status: "running", leaseUntil: at(NOON, -MIN) } });
    }, () => prisma.conceptTask.deleteMany({}));
    // 2026-11-03 stranded runs (concept-team-stranded.ts): a writer killed after its last task's end never settled the run
    await flips("a run left open with every task ended an hour ago", "recover", NOON, async () => {
      const r = await run("upload", "v5", {});
      await prisma.conceptTask.updateMany({ where: { runId: r.id }, data: { status: "done", createdAt: at(NOON, -H), finishedAt: at(NOON, -H), updatedAt: at(NOON, -H) } });
      await prisma.conceptRun.update({ where: { id: r.id }, data: { updatedAt: at(NOON, -H) } });
    }, () => prisma.conceptRun.updateMany({ where: { userId: U }, data: { status: "done", completedAt: at(NOON, -H) } }));
    {
      const r = await run("upload", "v3", {});
      await prisma.conceptTask.updateMany({ where: { runId: r.id }, data: { status: "running", leaseUntil: at(NOON, 5 * MIN) } });
      const v = await verdict(NOON);
      check("a running task under a live lease: nothing to recover, nothing ready", !v.forward.length, v);
      await reset();
    }
    await flips("a NotebookLM kickoff under a live lease", "nlm-kickoff", NOON,
      () => notebook({ status: "pending", leaseUntil: at(NOON, 5 * MIN) }), () => prisma.conceptNotebook.deleteMany({}));
    await flips("a due pending notebook row", "nlm-due", NOON, () => notebook({ status: "pending" }), () => prisma.conceptNotebook.deleteMany({}));
    {
      const prevSub = process.env.GEMINI_SUBSCRIPTION_EMAILS;
      process.env.GEMINI_SUBSCRIPTION_EMAILS = "gate-team@example.test";
      await prisma.appConfig.update({ where: { userId: U }, data: { modelOverride: true } });
      try {
        await flips("a due pending Merkbild row", "image-due", NOON,
          () => prisma.conceptImage.create({ data: { userId: U, lectureId: LECTURE, conceptId: "c-img-1", status: "pending" } }),
          () => prisma.conceptImage.deleteMany({}));
      } finally {
        await prisma.appConfig.update({ where: { userId: U }, data: { modelOverride: false } });
        if (prevSub === undefined) delete process.env.GEMINI_SUBSCRIPTION_EMAILS; else process.env.GEMINI_SUBSCRIPTION_EMAILS = prevSub;
      }
    }
    await flips("a Stundenplan event in 10 min", "lecture", NOON,
      () => prisma.uniEvent.create({ data: { userId: U, uid: "e1", start: at(NOON, 10 * MIN), title: "Statistik I — Vorlesung" } }), () => prisma.uniEvent.deleteMany({}));
    {
      await prisma.uniEvent.create({ data: { userId: U, uid: "e2", start: at(NOON, 14 * MIN), title: "Statistik I — Übung" } });
      const v = await verdict(NOON);
      check("a Stundenplan event in 14 min: not yet", !v.forward.includes("lecture"), v);
      await prisma.uniEvent.updateMany({ data: { start: at(NOON, -15 * MIN) } });
      const w = await verdict(NOON);
      await prisma.uniEvent.updateMany({ data: { start: at(NOON, -25 * MIN) } });
      const x = await verdict(NOON);
      check("…one that started 15 min ago still opens warm (the hall opened late); 25 min ago: no longer", w.forward.includes("lecture") && !x.forward.includes("lecture"), { w, x });
      await reset();
    }
    const want = new Set<WakeReason>([...Object.values(TICK_DUTIES).flat(), "slice", "job", "uni-notebook", "lecture"]);
    const missing = [...want].filter((r) => !exercised.has(r));
    check("every duty in TICK_DUTIES and every keep-alive clause was exercised above", missing.length === 0, missing);

    // §2 scoping
    console.log("§2 scoping");
    await run("upload", "o1", {}, OTHER);
    await notebook({ status: "pending" }, OTHER, LECTURE_OTHER);
    {
      const v = await verdict(NOON);
      check("a ladder account's ready task and due notebook row forward nothing", !v.forward.length, v);
      await prisma.uniEvent.create({ data: { userId: OTHER, uid: "o-e1", start: at(NOON, 10 * MIN), title: "Statistik I — Vorlesung" } });
      const w = await verdict(NOON);
      check("…its next lecture does: the hall opens warm whatever the engine (a flip back to v1 keeps it)", w.forward.join() === "lecture", w);
      await reset();
    }
    await notebook({ status: "pending" });
    await prisma.appConfig.update({ where: { userId: U }, data: { notebookLmOverride: false } });
    {
      const v = await verdict(NOON);
      check("without the NotebookLM grant a due row forwards nothing (the sweep would return at once)", !v.forward.length, v);
      await prisma.appConfig.update({ where: { userId: U }, data: { notebookLmOverride: true } });
      await reset();
    }

    // §3 deliberate deferrals
    console.log("§3 deliberate deferrals");
    {
      await run("upload", "q1", {});
      await prisma.conceptDrainer.create({ data: { userId: U, quotaPauseUntil: at(NOON, 11 * MIN) } });
      const v = await verdict(NOON);
      check("a quota pause past the next gate run holds a class-2 task: deferred, not forwarded", !v.forward.includes("ready") && v.deferred.includes("ready-quota"), v);
      await prisma.conceptDrainer.updateMany({ data: { quotaPauseUntil: at(NOON, 9 * MIN) } });
      const w = await verdict(NOON);
      check("a pause ending before the next gate run: ready", w.forward.includes("ready"), w);
      await prisma.conceptDrainer.updateMany({ data: { quotaPauseUntil: at(NOON, H) } });
      await run("grade", "q2", { role: "grader_deep", priorityClass: 0 });
      const x = await verdict(NOON);
      check("a class-0 task forwards under any pause", x.forward.includes("ready"), x);
      await reset();
      await run("upload", "q3", { role: "resolve" });
      await prisma.conceptDrainer.create({ data: { userId: U, quotaPauseUntil: at(NOON, H) } });
      const y = await verdict(NOON);
      check("a code role forwards under any pause", y.forward.includes("ready"), y);
      await reset();
    }
    {
      await notebook({ status: "rendering", checkedAt: at(NOON, -5 * MIN), startedAt: at(NOON, -20 * MIN) });
      const v = await verdict(NOON);
      check("a render polled 5 min ago: deferred while nobody watches (the sweep would poll it)", !v.forward.includes("nlm-due") && v.deferred.includes("nlm-later") && (await needsSweep(U, NOON)), v);
      await prisma.conceptDrainer.create({ data: { userId: U, lastActiveAt: at(NOON, -5 * MIN) } });
      const a = await verdict(NOON);
      check("…the same render while he read the deck 5 min ago: due at the store's pace (the app is warm anyway)", a.forward.includes("nlm-due") && !a.deferred.includes("nlm-later"), a);
      await prisma.conceptDrainer.deleteMany({});
      await prisma.conceptNotebook.updateMany({ data: { checkedAt: at(NOON, -31 * MIN) } });
      const w = await verdict(NOON);
      check("…polled 31 min ago: due", w.forward.includes("nlm-due"), w);
      await prisma.conceptNotebook.updateMany({ data: { checkedAt: at(NOON, -2 * MIN), misses: 1 } });
      const x = await verdict(NOON);
      check("…missing, polled 2 min ago: due at the store's own pace", x.forward.includes("nlm-due"), x);
      await reset();
      // a sign-in or wrapper outage: every poll fails, the row stays rendering past the 3 h give-up
      for (const misses of [0, 1]) {
        await notebook({ status: "rendering", startedAt: at(NOON, -4 * H), checkedAt: at(NOON, -31 * MIN), misses });
        const y = await verdict(NOON);
        await prisma.conceptNotebook.updateMany({ data: { checkedAt: at(NOON, -(2 * H + MIN)) } });
        const z = await verdict(NOON);
        check(`a render past the give-up (misses ${misses}), polled 31 min ago: deferred; 2 h 1 min ago: due`,
          !y.forward.includes("nlm-due") && y.deferred.includes("nlm-later") && z.forward.includes("nlm-due"), { y, z });
        await reset();
      }
    }
    for (const [label, error] of [["a sign-in deferral", AUTH_TEXTS[0]], ["„nicht eingerichtet“", TEXT.noService.de], ["the notebook limit", TEXT.limit.de]] as const) {
      await notebook({ status: "pending", error, notBefore: at(NOON, -H) });
      const v = await verdict(NOON);
      check(`${label} ended 1 h ago: deferred`, !v.forward.includes("nlm-due") && v.deferred.includes("nlm-later"), v);
      await prisma.conceptNotebook.updateMany({ data: { notBefore: at(NOON, -(2 * H + MIN)) } });
      const w = await verdict(NOON);
      check(`${label} ended 2 h 1 min ago: due`, w.forward.includes("nlm-due"), w);
      await prisma.conceptNotebook.updateMany({ data: { notBefore: at(NOON, -H) } });
      await notebook({ status: "pending" });
      const x = await verdict(NOON);
      check(`…an error-free due row beside it forwards (NOT IN drops NULLs: its own term)`, x.forward.includes("nlm-due"), x);
      await reset();
    }

    // §4 idle ⇒ the tick is a no-op
    console.log("§4 idle ⇒ the tick's own steps do nothing");
    const clock: TeamClock = { now: () => NOON.getTime(), sleep: async () => undefined, setInterval: () => 0, clearInterval: () => undefined };
    const throwing = async () => { throw new Error("no model call may happen here"); };
    const snapshot = async () => JSON.stringify([
      await prisma.conceptRun.findMany({ orderBy: { id: "asc" } }),
      await prisma.conceptTask.findMany({ orderBy: { id: "asc" } }),
      await prisma.conceptNotebook.findMany({ orderBy: { id: "asc" } }),
    ]);
    const fixtures: [string, () => Promise<unknown>][] = [
      ["an empty account", async () => undefined],
      ["today's night run already planned and done", async () => {
        await prisma.conceptDrainer.create({ data: { userId: U, lastActiveAt: at(NOON, -H) } });
        await ensurePeriodicRuns(U, NOON);
        await prisma.conceptTask.updateMany({ where: { role: "plan_night" }, data: { status: "done", finishedAt: at(NOON, -H) } });
        // …and settled, as its writer does: a run left open with every task ended is stranded work the gate forwards
        await prisma.conceptRun.updateMany({ where: { userId: U, kind: "night" }, data: { status: "done", completedAt: at(NOON, -H) } });
      }],
      ["a parked task 3 h ahead", () => run("upload", "p1", { notBefore: at(NOON, 3 * H) })],
      ["a running task under a live lease", async () => {
        const r = await run("upload", "p2", {});
        await prisma.conceptTask.updateMany({ where: { runId: r.id }, data: { status: "running", leaseUntil: at(NOON, 5 * MIN) } });
      }],
      ["a done upload with its job closed", async () => {
        const j = await job({ status: "done", completedAt: at(NOON, -H) });
        const r = (await createRun({ userId: U, kind: "upload", jobId: j.id }, [{ key: "d1", role: "verifier", priorityClass: 2, input: {} }])).run;
        await prisma.conceptTask.updateMany({ where: { runId: r.id }, data: { status: "done", finishedAt: at(NOON, -H) } });
        await prisma.conceptRun.update({ where: { id: r.id }, data: { status: "done", completedAt: at(NOON, -H) } });
      }],
      ["a ready ladder-account task", () => run("upload", "p3", {}, OTHER)],
    ];
    for (const [label, make] of fixtures) {
      await make();
      const v = await verdict(NOON);
      if (v.forward.length || v.deferred.length) {
        check(`${label}: gate idle`, false, v); // a slice on this stand-in clock would never end
        await reset();
        continue;
      }
      const before = await snapshot();
      await ensurePeriodicRuns(U, NOON);
      let began: boolean | null = null;
      const slice = await startDrainIfIdle(U, "tick", null, { clock, generate: throwing, onStart: (s) => { began = s; } });
      const after = await snapshot();
      check(`${label}: gate idle, and the tick starts no slice, creates no run and has no sweep to do`,
        !v.forward.length && !v.deferred.length && slice === null && began === false && after === before && !(await needsSweep(U, NOON)), { v, began, same: after === before });
      await reset();
    }

    // §5 fail-open
    console.log("§5 fail-open");
    fault.mode = "throw";
    const thrown = await wakeReasons(NOON);
    check("a probe that throws → forward (probe-error)", thrown.forward.includes("probe-error"), thrown);
    fault.mode = "stall";
    const slow = await wakeReasons(NOON, 50);
    check("a probe past its budget → forward (probe-error)", slow.forward.includes("probe-error"), slow);
    await new Promise((r) => setTimeout(r, 400)); // let the stalled read finish before the next case

    // §6 constants
    console.log("§6 constants");
    check("DAILY_READING_LIVE_MS covers six Abo calls in a row, each with its 30-min backstop", gate.DAILY_READING_LIVE_MS >= 6 * 30 * MIN);
    check("PODCAST_LIVE_MS covers a v1 podcast's 20-min poll", gate.PODCAST_LIVE_MS >= 20 * MIN);
    check("the blind window outlasts every unbeaten job's window", gate.BLIND_WINDOW_MS > gate.DAILY_READING_LIVE_MS && gate.BLIND_WINDOW_MS > gate.PODCAST_LIVE_MS);
    check("UNI_NOTEBOOK_LIVE_MS covers a folder build", gate.UNI_NOTEBOOK_LIVE_MS >= 20 * MIN);
    check("probe + forward + a cold worker fit the job's 90 s attempt deadline", gate.PROBE_BUDGET_MS + gate.FORWARD_TIMEOUT_MS + 10_000 <= 90_000);
    check("SLOW_ERRORS holds every sign-in text and both „nicht eingerichtet“ and notebook-limit texts",
      AUTH_TEXTS.every((t) => gate.SLOW_ERRORS.includes(t)) && [TEXT.noService, TEXT.limit].every((p) => gate.SLOW_ERRORS.includes(p.de) && gate.SLOW_ERRORS.includes(p.en)));
    check("renders away are polled at least four times inside the 3 h give-up (each poll waits for the next gate run)",
      (gate.RENDER_POLL_AWAY_MS + gate.GATE_TICK_MS) * 4 <= 3 * H);
    check("the gate's cadence is the job's */10", gate.GATE_TICK_MS === 10 * MIN);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\ntickgate (tests/test-team-tick-gate.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
