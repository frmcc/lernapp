// @suite teamqueue
// Konzept-Lernen team engine — the durable queue and its runs on a throwaway SQLite (no model call).
/*
 * DB-backed like tests/test-concept-store.ts (`prisma db push` into a temp dir, no dotenv, no
 * Turso); every instant is passed in, never the wall clock; statistics fixtures only. §1–§12:
 * enqueue + recount, claim + barrier, failed deps, cap, coalescing, replies/parks/recovery,
 * stop/resume and the stop scopes, settle, periodic runs, housekeeping, views, CAS edges, and
 * §13 the graders' refunds on every ending (a failed call, a stop, a skip, a dead slice).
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
const MIN = 60_000;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "team-queue-test-"));
  const dbUrl = `file:${path.join(dir, "team.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const q = await import("../src/lib/concepts/concept-team-queue");
    const runs = await import("../src/lib/concepts/concept-team-runs");
    const dag = await import("../src/lib/concepts/concept-team-dag");
    const view = await import("../src/lib/concepts/concept-team-view");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");

    const alice = await prisma.user.create({ data: { email: "alice@example.test" } });
    const bob = await prisma.user.create({ data: { email: "bob@example.test" } });
    const t0 = new Date("2026-10-12T08:00:00Z"); // Monday 10:00 CEST
    const D = "local:test:1:d1";
    const DAYS = 24 * 60;
    const at = (min: number) => new Date(t0.getTime() + min * MIN);
    const claim = (now: Date, laneId = "abo:L1", deadlineMs = 4 * MIN) => ({ drainerId: D, laneId, model: "gemini-cli-pro-latest", now, deadlineMs });
    const row = (runId: string, key: string) => prisma.conceptTask.findUniqueOrThrow({ where: { runId_key: { runId, key } } });
    const st = async (runId: string, key: string) => (await row(runId, key)).status;
    const byId = (id: string) => prisma.conceptTask.findUniqueOrThrow({ where: { id } });
    const upd = (id: string, data: Record<string, unknown>) => prisma.conceptTask.update({ where: { id }, data });
    const runRow = (id: string) => prisma.conceptRun.findUniqueOrThrow({ where: { id } });
    const answer = async (id: string) => (await prisma.conceptAttempt.findUniqueOrThrow({ where: { id } })).status;
    const jobRow = (id: string) => prisma.backgroundJob.findUniqueOrThrow({ where: { id } });
    const balance = async (id: string) => (await prisma.user.findUniqueOrThrow({ where: { id } })).tokenBalance;
    const refunds = (userId: string) => prisma.tokenUsageLog.count({ where: { userId, action: "concept_grade_refund" } });
    const done = async (runId: string, key: string, now = t0, status: "done" | "failed" = "done") => {
      const t = await row(runId, key);
      if (t.status !== "running") await q.claimTask(t.id, claim(now));
      if (status === "done") await q.saveParsed(t.id, D, { ok: true });
      await q.finishTask(t.id, { status, drainerId: D, now, error: status === "failed" ? "kaputt" : undefined });
      await q.refreshReadiness(runId, now);
      return runs.settleRun(runId, now);
    };
    const attempt = async (userId: string, id: string) => {
      const item = await prisma.conceptItem.create({ data: { userId, semester: 3, subjectMain: "Statistik II", family: "deep", lane: "depth", text: "Erkläre den Standardfehler.", secret: "{}", dedupeKey: `d:${id}` } });
      return prisma.conceptAttempt.create({ data: { id, userId, itemId: item.id, clientAttemptId: `c-${id}`, studyDay: 20_000 } });
    };
    const grade = (attemptId: string, role: "grader_micro" | "grader_deep" = "grader_deep", priority = 10) => dag.gradeTask({ attemptId, role, priority });
    type NewTask = import("../src/lib/concepts/concept-team-types").NewTask;
    const task = (key: string, role: NewTask["role"], extra: Partial<NewTask> = {}): NewTask => ({ key, role, priorityClass: 2, input: {}, ...extra });
    const mk = (userId: string, kind: "reverify" | "grade" | "merge" | "appeal", periodKey: string, tasks: NewTask[] = [], extra = {}) => runs.createRun({ userId, kind, periodKey, ...extra }, tasks, t0);
    const upload = async (userId: string, jobId: string, pageCount: number, extra = {}) => {
      await prisma.backgroundJob.create({ data: { id: jobId, userId, type: "concept_team_upload", status: "processing", subjectMain: "Statistik II" } });
      return runs.createRun({ userId, kind: "upload", jobId, textPages: pageCount, ...extra }, dag.uploadStart({ uploadId: jobId, sources: [{ sourceId: "s", pageCount }] }), t0);
    };

    console.log("§1 enqueue and recount");
    const start = dag.uploadStart({ uploadId: "job-1", sources: [{ sourceId: "s", pageCount: 45 }] });
    const first = await upload(alice.id, "job-1", 45, { label: "VL 3 Regression" });
    const up = first.run;
    check("an upload run: the job's id, class 1, its page cap", first.created && up.id === "job-1" && up.priorityClass === 1 && up.callCap === 80);
    const again = await runs.createRun({ userId: alice.id, kind: "upload", jobId: "job-1" }, start, t0);
    const redo = await q.enqueueTasks(up, start, t0);
    check("creating it again finds it; re-enqueue is a no-op (P2002)", !again.created && redo.created.length === 0 && redo.existing.length === 3 && (await prisma.conceptTask.count({ where: { runId: up.id } })) === 3);
    const c1 = await row(up.id, "c1");
    check("c1 waits only for the read group (empty groups are met)", c1.depsPending === 1 && (await row(up.id, "reader:0")).depsPending === 0);
    const stamps = async () => (await prisma.conceptTask.findMany({ where: { runId: up.id }, orderBy: { key: "asc" } })).map((t) => t.updatedAt.getTime()).join();
    const stamps1 = await stamps();
    const quiet = await q.refreshReadiness(up.id, t0);
    check("a recount with nothing changed writes no row", quiet.changed === 0 && quiet.skipped === 0 && stamps1 === (await stamps()));

    console.log("§2 claim and the barrier");
    const ready = await q.nextReadyTasks(alice.id, t0);
    check("ready: the two readers, not the barrier", ready.map((t) => t.key).join() === "reader:0,reader:1" && (ready[1].input as { pages: number[] }).pages[0] === 23);
    const r0 = await row(up.id, "reader:0");
    check("claim is a CAS: the second lane loses", (await q.claimTask(r0.id, claim(t0))) && !(await q.claimTask(r0.id, claim(t0, "abo:L2"))));
    check("a task with a pending dep cannot be claimed", !(await q.claimTask(c1.id, claim(t0))));
    const claimed = await row(up.id, "reader:0");
    check("claimed: running, attempt counted, lane, lease = deadline + slack", claimed.status === "running" && claimed.attempts === 1 && claimed.laneId === "abo:L1" && claimed.leaseUntil?.getTime() === +at(4) + CONCEPT_POLICY.team.taskLeaseSlackMs);
    await q.claimTask((await row(up.id, "reader:1")).id, claim(t0));
    await q.enqueueTasks(up, [task(dag.buildKey("study", 0), "builder", { groupKey: "build", priorityClass: 1, priority: 90 })], t0);
    check("the reader join enqueues builds: c1 waits for read and build", (await row(up.id, "c1")).depsPending === 2);
    await done(up.id, "reader:0");
    await done(up.id, "reader:1");
    check("readers done: c1 waits for the build", (await row(up.id, "c1")).depsPending === 1 && (await runRow(up.id)).status === "running");
    const b = await row(up.id, "build:study:0");
    await q.claimTask(b.id, claim(t0));
    // P9b: nothing is verified before the tier settle, so a build's follow-up inside the build group
    // (its Kern repair) is what keeps c1 shut; the verify group is c2's.
    await q.enqueueTasks(up, [task(dag.repairKey("u1"), "builder", { groupKey: "build", priorityClass: 2, priority: 88 })], t0);
    await done(up.id, b.key);
    check("build done, its repair open: c1 still waits", (await row(up.id, "c1")).depsPending === 1);
    const v = await row(up.id, "repair:u1");
    await q.claimTask(v.id, claim(t0));
    await q.saveParsed(v.id, D, {});
    await q.finishTask(v.id, { status: "done", drainerId: D, now: t0 });
    const opened = await q.refreshReadiness(up.id, t0);
    check("the repair done: one row rewritten, c1 ready", opened.changed === 1 && (await row(up.id, "c1")).depsPending === 0);

    console.log("§3 failed deps and dead ends");
    const rv = await mk(alice.id, "reverify", "item:i1", [
      task("x", "item_check"), task("y", "resolve", { deps: ["x"] }), task("z", "resolve", { deps: ["y"] }), task("w", "resolve", { deps: ["x"], onDepFail: "run" }),
    ]);
    await done(rv.run.id, "x", t0, "failed");
    const [y, z, w] = await Promise.all(["y", "z", "w"].map((k) => row(rv.run.id, k)));
    check("a failed dep skips its waiter and the waiter's waiter", y.status === "skipped" && z.status === "skipped" && y.error === "Vorgänger fehlgeschlagen");
    check("…onDepFail run proceeds", w.status === "queued" && w.depsPending === 0);
    check("settle: open work keeps the run running, then degraded", (await runs.settleRun(rv.run.id, t0)) === "running" && (await done(rv.run.id, "w")) === "degraded");
    const dead = await mk(alice.id, "reverify", "item:i2", [task("lonely", "resolve", { deps: ["never"] })]);
    const lonely = await row(dead.run.id, "lonely");
    check("a dep never enqueued is swept once nothing runs", lonely.status === "skipped" && lonely.error === "Vorgänger fehlt" && (await runs.settleRun(dead.run.id, t0)) === "degraded");

    console.log("§4 call cap");
    const capped = await mk(alice.id, "appeal", "appeal:a1", [], { callCap: 2 });
    const bumps = [await q.bumpCallCount(capped.run.id), await q.bumpCallCount(capped.run.id), await q.bumpCallCount(capped.run.id)];
    check("the cap counts to callCap and refuses the next call", bumps.join() === "true,true,false" && (await runRow(capped.run.id)).callCount === 2);

    console.log("§5 coalesced micro grading");
    const g = await mk(alice.id, "grade", "runde:r1");
    for (let i = 0; i < 10; i++) await attempt(alice.id, `a${i}`);
    await q.enqueueTasks(g.run, Array.from({ length: 10 }, (_, i) => grade(`a${i}`, "grader_micro", 100 - i)), t0);
    const [lead] = await q.nextReadyTasks(alice.id, t0, 1);
    await q.claimTask(lead.id, claim(t0));
    const sibs = await q.claimSiblingsForCoalescing(lead, claim(t0), { accept: (c) => c.key !== "gr:a3" });
    check("≤ 8 per call: 7 siblings tagged with the lead, the refused one left", lead.key === "gr:a0" && sibs.length === 7 && !sibs.some((s) => s.key === "gr:a3") && sibs.every((s) => s.leadTaskId === lead.id && s.status === "running"));
    check("…stored on the rows", (await prisma.conceptTask.count({ where: { runId: g.run.id, leadTaskId: lead.id, status: "running" } })) === 7);
    const [lead2] = await q.nextReadyTasks(alice.id, t0, 1);
    await q.claimTask(lead2.id, claim(t0));
    const sibs2 = await q.claimSiblingsForCoalescing(lead2, claim(t0), { max: 2 });
    check("the rest go to the next lead; max comes from the caller", lead2.key === "gr:a3" && sibs2.length === 1 && (await q.readyCount(alice.id, t0)) === 1);

    console.log("§6 replies, parks, requeues, recovery");
    const [s0, s1, s2, s3] = sibs;
    check("a reply is saved only by the holding drainer",
      !(await q.saveTaskOutput(s0.id, "someone-else", { output: "x" })) && (await q.saveTaskOutput(s0.id, D, { output: "Q".repeat(200_050), calls: 0, credits: 0.5, keyMap: { Q1: "a1" } })));
    const saved = await byId(s0.id);
    check("…cut to 200,000 chars, with credits, calls, key map", saved.output?.length === 200_000 && saved.credits === 0.5 && saved.calls === 0 && JSON.stringify(await q.readKeyMap(s0.id)) === '{"Q1":"a1"}');
    // P9b Should 8: every call of a task adds up — the format reminder's, a retry's, one that timed out without a reply.
    await q.saveTaskOutput(s0.id, D, { output: "R1", inputTokens: 1_000, outputTokens: 200, ms: 4_000, credits: 0.5 });
    const stalled = await q.saveCallCost(s0.id, D, { ms: 660_000 });
    await q.saveTaskOutput(s0.id, D, { output: "R2", inputTokens: 1_500, outputTokens: 300, ms: 5_000 });
    const summed = await byId(s0.id);
    check("tokens, time, calls and credits add up over a task's calls (a call without a reply keeps its time); the reply is the last",
      stalled && summed.output === "R2" && summed.inputTokens === 2_500 && summed.outputTokens === 500 && summed.ms === 669_000 && summed.calls === 3 && summed.credits === 1
      && !(await q.saveCallCost(s0.id, "someone-else", { ms: 1 })), JSON.stringify({ tokens: [summed.inputTokens, summed.outputTokens], ms: summed.ms, calls: summed.calls, credits: summed.credits }));
    const until = await q.parkTask(s1, D, "quota", t0);
    const parked = await byId(s1.id);
    check("a quota park: +15 min, attempt refunded, count up, lead cleared", until?.getTime() === +at(15) && parked.status === "parked" && parked.attempts === 0 && parked.parkCount === 1 && parked.leadTaskId === null && parked.drainerId === null);
    check("…not ready before its time, ready after", !(await q.nextReadyTasks(alice.id, at(14))).some((t) => t.id === s1.id) && (await q.nextReadyTasks(alice.id, at(15))).some((t) => t.id === s1.id));
    check("…the next park climbs the ladder (+60 min)", (await q.claimTask(s1.id, claim(at(15)))) && (await q.parkTask({ id: s1.id, parkCount: 1 }, D, "quota", t0))?.getTime() === +at(60));
    const s2r = (await q.requeueTask(s2.id, D, { notBefore: at(1), avoidLoginId: "L1", refund: true })) ? await byId(s2.id) : null;
    check("requeue: notBefore, avoid-login, refund", s2r?.status === "queued" && s2r.avoidLoginId === "L1" && s2r.attempts === 0 && s2r.notBefore?.getTime() === +at(1));
    await q.saveParsed(s3.id, D, { grade: 1 });
    check("a reduce throwing twice waits, the third time fails, reply kept",
      (await q.markReduceFailed(s3.id, D, "boom", t0)) === "retry" && (await q.nextReducibleTasks(alice.id, t0)).some((t) => t.id === s3.id)
      && (await q.claimReduce(s3.id, D, t0, 4 * MIN)) && !(await q.claimReduce(s3.id, D, t0, 4 * MIN)) && (await q.markReduceFailed(s3.id, D, "boom", t0)) === "retry"
      && (await q.claimReduce(s3.id, D, t0, 4 * MIN)) && (await q.markReduceFailed(s3.id, D, "boom", t0)) === "failed" && (await byId(s3.id)).parsed !== null);
    check("…a failed grade leaves its answer ungraded", (await answer((JSON.parse((await byId(s3.id)).input) as { attemptId: string }).attemptId)) === "ungraded");
    const rec = await q.recoverStaleTasks(alice.id, at(10));
    const lost = await byId(sibs[4].id);
    check("stale recovery: a saved reply is reduced, not re-called", (await byId(s0.id)).status === "reducing" && rec.reducing >= 1);
    check("…no reply: queued at once, avoiding the lane's login", lost.status === "queued" && lost.avoidLoginId === "L1" && lost.drainerId === null && lost.notBefore?.getTime() === +at(10) && rec.requeued >= 1);
    await upd(sibs[5].id, { status: "running", attempts: 3, drainerId: D, leaseUntil: t0, credits: 1.5 });
    const paid = await balance(alice.id);
    const used = await q.recoverStaleTasks(alice.id, at(10));
    const s5 = await byId(sibs[5].id);
    check("…attempts used up: failed (a crashing task cannot loop), answer ungraded, credits back",
      s5.status === "failed" && s5.credits === 0 && (await balance(alice.id)) === paid + 1.5 && (await answer((JSON.parse(s5.input) as { attemptId: string }).attemptId)) === "ungraded");
    check("…and handed back, so the drainer runs onFailed, recounts and settles its run", used.failed === 1 && used.failedTasks.map((t) => t.id).join() === sibs[5].id && used.failedTasks[0].runId === g.run.id);
    check("recovery leaves live leases alone", (await q.recoverStaleTasks(alice.id, t0)).requeued === 0);

    console.log("§7 stop and resume");
    const r = await mk(alice.id, "grade", "runde:r2");
    const R = r.run.id;
    for (const id of ["b1", "b2", "b3", "b4", "b5"]) await attempt(alice.id, id);
    await q.enqueueTasks(r.run, ["b1", "b2", "b3"].map((id) => grade(id)), t0);
    await q.claimTask((await row(R, "gr:b1")).id, claim(t0));
    // gr:b2 was billed once already: its reply was unreadable and it went back to the queue.
    await upd((await row(R, "gr:b2")).id, { credits: 2 });
    const [paid7, refunds7] = [await balance(alice.id), await refunds(alice.id)];
    const stop = await runs.cancelRunTasks(R, t0);
    const stati = await Promise.all(["gr:b1", "gr:b2", "gr:b3"].map((k) => st(R, k)));
    check("stop: waiting tasks cancelled + ungraded, the running one goes on", stop.cancelled === 2 && stati.join() === "running,cancelled,cancelled" && stop.ungraded === 2 && (await answer("b1")) === "pending");
    check("…a stopped grader that had spent credits gets them back, once", (await row(R, "gr:b2")).credits === 0 && (await balance(alice.id)) === paid7 + 2 && (await refunds(alice.id)) === refunds7 + 1);
    const followUp = await q.enqueueTasks(r.run, [dag.auditTask("b1")], t0);
    check("…a finishing reducer's follow-up lands cancelled", followUp.created.length === 1 && (await st(R, "au:b1")) === "cancelled");
    const lateGrade = await q.enqueueTasks(r.run, [grade("b4", "grader_micro", 30)], t0);
    check("…a late grade lands cancelled, its answer ungraded (never pending forever)",
      lateGrade.created.length === 1 && (await st(R, "gr:b4")) === "cancelled" && (await answer("b4")) === "ungraded");
    check("…the run closes cancelled once the last task ends", (await runs.settleRun(R, t0)) === "cancelled" && (await done(R, "gr:b1")) === "cancelled" && !!(await runRow(R)).completedAt);
    const res = await runs.resumeRun(R, t0);
    const after = await runRow(R);
    check("resume: revived, answers pending again, cap +50 % once (a grade run's 80, [owner, 2026-10-23])", res?.revived === 4 && res.capRaised && after.callCap === 120 && after.status === "running" && after.completedAt === null
      && (await answer("b2")) === "pending" && (await answer("b4")) === "pending" && (await row(R, "gr:b2")).attempts === 0);
    await runs.cancelRunTasks(R, t0);
    const res2 = await runs.resumeRun(R, t0);
    check("…a second resume keeps the cap", res2?.capRaised === false && (await runRow(R)).callCap === 120);
    const bg = await runs.cancelUserTasks(alice.id, "background", t0);
    check("background stop: grading goes on, its audit is cancelled", bg.cancelled > 0 && (await st(R, "gr:b2")) === "queued"
      && (await st(R, "au:b1")) === "cancelled" && (await st(up.id, "c1")) === "cancelled" && (await runRow(R)).status === "running");
    const upAfter = await runRow(up.id);
    const lateBuild = await q.enqueueTasks(up, [task("link:l0", "linker", { groupKey: "link" })], t0);
    check("…the background runs stop too; a late follow-up lands cancelled",
      upAfter.status === "cancelled" && !!upAfter.completedAt && bg.runIds.includes(up.id) && lateBuild.created.length === 1 && (await st(up.id, "link:l0")) === "cancelled");
    const gs = await runs.cancelUserTasks(alice.id, "grading", t0);
    const rAfter = await runRow(R);
    check("grading stop: waiting grades cancelled + ungraded; the run degraded, not stopped",
      gs.cancelled >= 3 && (await st(R, "gr:b3")) === "cancelled" && (await answer("b3")) === "ungraded" && rAfter.status === "degraded", `${gs.cancelled} ${rAfter.status}`);
    await q.enqueueTasks(r.run, [grade("b5")], t0);
    check("…so his next answer in that Runde is graded as usual", (await st(R, "gr:b5")) === "queued" && (await runRow(R)).status === "queued" && (await answer("b5")) === "pending");

    console.log("§8 settle, job, fail_run");
    const up2 = await upload(alice.id, "job-2", 70);
    check("a 70-page upload gets 3 readers and cap 120", (await prisma.conceptTask.count({ where: { runId: up2.run.id, role: "reader" } })) === 3 && up2.run.callCap === 120);
    const partFailed = await done(up2.run.id, "reader:0", t0, "failed");
    check("a reader part failing while the others still read keeps the run (the join reads without it)", partFailed === "running" && (await st(up2.run.id, "reader:2")) === "queued");
    await done(up2.run.id, "reader:1", t0, "failed");
    const failed = await done(up2.run.id, "reader:2", t0, "failed");
    const job2 = await jobRow("job-2");
    check("…every part failing before any verified fact fails the run", failed === "failed" && (await st(up2.run.id, "c1")) === "cancelled" && job2.status === "error" && !!job2.completedAt);
    const up3 = await upload(alice.id, "job-3", 5);
    await done(up3.run.id, "reader:0");
    check("a clean run closes done and completes its job", (await done(up3.run.id, "c1")) === "done" && (await jobRow("job-3")).status === "done");
    await q.enqueueTasks(up3.run, [task("link:l1", "linker", { groupKey: "link" })], t0);
    const reopened = await runRow(up3.run.id);
    check("new work reopens a finished run", reopened.status === "queued" && reopened.completedAt === null);

    console.log("§9 periodic runs");
    const sat = new Date("2026-09-26T00:30:00Z"); // Saturday 02:30 CEST
    const connections = CONCEPT_POLICY.connections as { on: boolean };
    const p0 = await runs.ensurePeriodicRuns(bob.id, sat);
    check("[owner, 2026-10-20] Saturday 02:30 with the graph off (`CONCEPT_POLICY.connections`): the night only, no week run",
      p0.nights.join() === "night:2026-09-26" && p0.week === null && (await prisma.conceptRun.count({ where: { userId: bob.id, kind: "week" } })) === 0);
    connections.on = true;   // the dormant week run, as it comes back when the switch is on
    const p1 = await runs.ensurePeriodicRuns(bob.id, sat);
    const p2 = await runs.ensurePeriodicRuns(bob.id, new Date(sat.getTime() + 10 * MIN));
    connections.on = false;
    const bobRuns = await prisma.conceptRun.findMany({ where: { userId: bob.id }, include: { tasks: true }, orderBy: { kind: "asc" } });
    check("…switched on: one night, one week, idempotent across ticks", p1.nights.join() === "night:2026-09-26" && p1.week === "week:2026-W39" && p2.week === p1.week && bobRuns.length === 2);
    const night = bobRuns.find((x) => x.kind === "night");
    check("…the night: plan_night at 02:00, class 3, its cap (the tutors' calls in it since 2026-12-30)", night?.tasks.length === 1 && night.tasks[0].role === "plan_night" && night.tasks[0].notBefore?.toISOString() === "2026-09-26T00:00:00.000Z" && night.callCap === 38 && night.priorityClass === 3);
    const fri = new Date("2026-10-02T10:00:00Z");
    check("a weekday tick without a desk visit ensures nothing", (await runs.ensurePeriodicRuns(bob.id, fri)).nights.length === 0);
    await prisma.conceptDrainer.create({ data: { userId: bob.id, lastActiveAt: new Date(fri.getTime() - MIN) } });
    check("…after his deck read it ensures the study day's night", (await runs.ensurePeriodicRuns(bob.id, fri)).nights.join() === "night:2026-10-02");
    const next = await runs.ensureNextNightRun(bob.id, fri);
    check("a deferring reducer gets tomorrow's night and its start", next.run.periodKey === "night:2026-10-03" && next.notBefore.toISOString() === "2026-10-03T00:00:00.000Z");

    console.log("§10 housekeeping and the lecture delete");
    const old = await mk(bob.id, "merge", "merge:e1", [task("rev:e1", "reviser")]);
    const kept = await mk(bob.id, "merge", "merge:e2", [task("rev:e2", "reviser")]);
    await prisma.conceptRun.update({ where: { id: old.run.id }, data: { status: "done", completedAt: at(-181 * DAYS) } });
    await prisma.conceptRun.update({ where: { id: kept.run.id }, data: { status: "done", completedAt: at(-179 * DAYS) } });
    await upd((await row(kept.run.id, "rev:e2")).id, { status: "done", output: "EDGE", parsed: "{}", finishedAt: at(-31 * DAYS) });
    const hk = await runs.housekeepRuns(bob.id, t0);
    check("runs closed > 180 days go, replies > 30 days are cleared",
      hk.runsDeleted === 1 && (await prisma.conceptTask.count({ where: { runId: old.run.id } })) === 0 && (await row(kept.run.id, "rev:e2")).output === null && hk.outputsCleared === 1);
    const lec = await prisma.conceptLecture.create({ data: { userId: bob.id, uploadId: "job-9", subjectMain: "Statistik II", title: "Varianzanalyse", lane: "team" } });
    const up9 = await upload(bob.id, "job-9", 3);
    const wk = await runs.ensureRun({ userId: bob.id, kind: "week", periodKey: "week:2026-W41" }, [task(dag.linkKey(lec.id), "linker", { input: { lectureId: lec.id } }), task("other", "linker", { input: { lectureId: "elsewhere" } })], t0);
    const del = await runs.cancelRunsForLecture(bob.id, lec.id, t0);
    check("lecture delete: its upload run and the tasks naming it stop, no more",
      del.runIds.includes(up9.run.id) && (await st(up9.run.id, "reader:0")) === "cancelled" && (await st(wk.run.id, `link:${lec.id}`)) === "cancelled" && (await st(wk.run.id, "other")) === "queued");

    console.log("§11 views and tenant scope");
    const uv = await view.teamRunView(up3.run.id, { userId: alice.id, admin: true, language: "german", now: t0 });
    check("run view: six upload phases, read done, link queued, admin tasks",
      uv?.phases.map((p) => p.key).join() === "read,facts,check,quick,link,depth" && uv.phases[0].status === "done" && uv.phases[4].status === "queued" && uv.tasks?.some((t) => t.key === "c1") === true);
    check("…a foreign user gets nothing", (await view.teamRunView(up3.run.id, { userId: bob.id })) === null);
    const gv = await view.teamRunView(g.run.id, { language: "english", now: t0 });
    check("grade run view: graded list, English message", Array.isArray(gv?.graded) && /graded/.test(gv?.message ?? "") && gv?.phases.some((p) => p.key === "grade") === true, gv?.message);
    const failedView = await view.teamRunView(up2.run.id, { language: "german" });
    check("a failed build says nothing was saved", failedView?.message === "Bau fehlgeschlagen — nichts gespeichert." && failedView.phases[0].status === "error");
    const live = await view.teamRunsData(bob.id, { live: true, now: t0 });
    check("live runs: open ones, not the old merge", live.runs.some((x) => x.kind === "night") && !live.runs.some((x) => x.id === kept.run.id));
    const lb = await view.lectureBuildView(lec.id, { userId: bob.id, language: "german", now: t0 });
    check("lecture build view: stopped, VL 1, stages (no link: Linker off), module code", lb?.state === "stopped" && lb.lectureNo === 1 && lb.stages.length === 5 && !lb.stages.some((s) => s.key === "link") && lb.moduleCode === "S:statistik-ii" && lb.message === "gestoppt", JSON.stringify(lb));
    check("…foreign lecture: null", (await view.lectureBuildView(lec.id, { userId: alice.id })) === null);
    check("tenant scope: bob sees none of alice's ready tasks", (await q.nextReadyTasks(bob.id, t0)).every((t) => t.userId === bob.id));
    const sig = await q.laneSignals(alice.id, t0);
    check("lane signals: interactive grading open, last answer known", sig.interactiveOpen && sig.lastAttemptAt !== null);

    console.log("§12 CAS refusals, parked runs, lane signals, pacing");
    const carol = await prisma.user.create({ data: { email: "carol@example.test" } });
    const cr = await mk(carol.id, "reverify", "item:c1", [task("k", "item_check"), task("m", "item_check")]);
    const cr2 = await mk(carol.id, "reverify", "item:c2", [task("later", "item_check", { notBefore: at(DAYS) })]);
    const k = await row(cr.run.id, "k");
    const m = await row(cr.run.id, "m");
    check("a waiting task cannot finish done, a running one cannot be skipped",
      !(await q.finishTask(m.id, { status: "done", now: t0 })) && (await q.claimTask(k.id, claim(t0))) && !(await q.finishTask(k.id, { status: "skipped", now: t0 })));
    check("a task not yet due cannot be claimed", !(await q.claimTask((await row(cr2.run.id, "later")).id, claim(t0))));
    check("only the holder saves a parse or finishes, only a running task",
      !(await q.saveParsed(k.id, "someone-else", {})) && !(await q.saveParsed(m.id, D, {})) && !(await q.finishTask(k.id, { status: "done", drainerId: "someone-else", now: t0 })));
    await q.parkTask({ id: k.id, parkCount: 0 }, D, "quota", t0);
    await q.claimTask(m.id, claim(t0));
    await q.parkTask({ id: m.id, parkCount: 1 }, D, "quota", t0);
    check("every open task parked: the run is parked", (await runs.settleRun(cr.run.id, t0)) === "parked");
    const pv = await view.teamRunView(cr.run.id, { language: "german", now: t0 });
    check("…its view waits for the earliest park, in Berlin time", pv?.waiting?.reason === "quota" && pv.waiting.until === at(15).toISOString() && pv.message === "wartet auf Kontingent (ab 10:15)", pv?.message);
    // Exception (b) of the sitting rule: a background task is claimable since its last write or its
    // notBefore, whichever is later (updatedAt pinned here, never the wall clock).
    await upd(k.id, { updatedAt: at(-30) });
    await upd(m.id, { status: "queued", notBefore: null, updatedAt: at(-25) });
    const calm = await q.laneSignals(carol.id, at(20));
    check("lane signals: none interactive, no answer, oldest ready since its last write",
      !calm.interactiveOpen && calm.lastAttemptAt === null && calm.oldestBackgroundReadySince?.getTime() === +at(-25), calm.oldestBackgroundReadySince?.toISOString());
    await upd(m.id, { status: "done", finishedAt: t0 });
    check("…a parked task counts from its notBefore, a future one not at all", (await q.laneSignals(carol.id, at(20))).oldestBackgroundReadySince?.getTime() === +at(15));
    // [owner, 2026-11-04] His open Runde (the quiet-desk rule, concept-team-policy.ts › quietAtDesk): the latest open one of
    // today's or yesterday's study day; a closed one, or an open one of an older study day, does not count.
    const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
    const today = studyDayNumber(at(20));
    const runde = (key: string, startedAt: Date, studyDay: number, status = "open") =>
      prisma.conceptRunde.create({ data: { userId: carol.id, key, semester: 1, subjectMain: "Statistik", studyDay, startedAt, status } });
    check("lane signals: no Runde, no open one", calm.openRundeAt === null);
    await runde("1|Statistik#1@a", at(10), today);
    await runde("1|Statistik#2@a", at(15), today, "done");
    await runde("1|Statistik#3@a", at(18), today - 3);
    const inRunde = await q.laneSignals(carol.id, at(20));
    check("…his latest open Runde of a recent study day: its start; a done one and an old study day's open one not; no answer moved",
      inRunde.openRundeAt?.getTime() === +at(10) && inRunde.lastAttemptAt === null, inRunde.openRundeAt?.toISOString());
    await upd(k.id, { laneId: "abo:L9", startedAt: t0, calls: 2 });
    await upd(m.id, { laneId: "abo:L9", startedAt: at(-120), calls: 4 });
    const other = await mk(bob.id, "grade", "runde:c9", [task("gr:x", "grader_micro", { priorityClass: 0 }), task("bg:y", "verifier")]);
    await upd((await row(other.run.id, "gr:x")).id, { laneId: "abo:L9", startedAt: t0, calls: 5 });
    await upd((await row(other.run.id, "bg:y")).id, { laneId: "abo:L9", startedAt: t0, calls: 1 });
    check("pacing: the login's background calls in the window, any account, not class 0",
      (await q.backgroundCallsSince("abo:L9", at(-60))) === 3 && (await q.backgroundCallsSince("abo:L8", new Date(0))) === 0);
    // P9i: a login's session slots count with it; a login whose id only starts the same does not.
    const slots = await mk(bob.id, "reverify", "item:slots", [task("bg:s1", "verifier"), task("bg:s90", "verifier")]);
    await upd((await row(slots.run.id, "bg:s1")).id, { laneId: "abo:L9:1", startedAt: t0, calls: 2 });
    await upd((await row(slots.run.id, "bg:s90")).id, { laneId: "abo:L90", startedAt: t0, calls: 7 });
    check("…every session slot of the login (abo:L9:1) counts with it; abo:L90 does not count for L9",
      (await q.backgroundCallsSince("abo:L9", at(-60))) === 5 && (await q.backgroundCallsSince("abo:L90", at(-60))) === 7 && (await q.backgroundCallsSince("api:0", new Date(0))) === 0);

    console.log("§13 refunds on every ending");
    const dave = await prisma.user.create({ data: { email: "dave@example.test" } });
    for (const id of ["d1", "d2", "d3"]) await attempt(dave.id, id);
    const dg = await mk(dave.id, "grade", "runde:d", [task("pre", "item_check"), { ...grade("d1"), deps: ["pre"] }, grade("d2"), grade("d3")]);
    const DG = dg.run.id;
    await upd((await row(DG, "pre")).id, { credits: 4 });
    await upd((await row(DG, "gr:d1")).id, { credits: 3 });
    const paid13 = await balance(dave.id);
    await done(DG, "pre", t0, "failed");
    check("a grader skipped behind a failed dep refunds; a non-grader never does",
      (await st(DG, "gr:d1")) === "skipped" && (await row(DG, "gr:d1")).credits === 0 && (await answer("d1")) === "ungraded" && (await row(DG, "pre")).credits === 4 && (await balance(dave.id)) === paid13 + 3);
    const d2 = await row(DG, "gr:d2");
    await q.claimTask(d2.id, claim(t0));
    await q.saveTaskOutput(d2.id, D, { output: "kein Block", credits: 2 });
    const cancelled = await q.finishTask(d2.id, { status: "cancelled", drainerId: D, now: t0 });
    const again13 = await q.refundTaskCredits([{ id: d2.id, role: "grader_deep" }]);
    check("a grader cancelled mid-call refunds once, a second refund finds nothing", cancelled && (await byId(d2.id)).credits === 0 && again13 === 0 && (await balance(dave.id)) === paid13 + 5 && (await refunds(dave.id)) === 2);
    const d3 = await row(DG, "gr:d3");
    await q.claimTask(d3.id, claim(t0));
    await q.saveTaskOutput(d3.id, D, { output: "OK", credits: 1 });
    await q.saveParsed(d3.id, D, {});
    await q.finishTask(d3.id, { status: "done", drainerId: D, now: t0 });
    check("a grader that graded keeps what it cost", (await byId(d3.id)).credits === 1 && (await balance(dave.id)) === paid13 + 5);

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} teamqueue check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll teamqueue checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
