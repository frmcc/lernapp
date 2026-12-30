// @suite conceptui
/**
 * Konzept-Lernen team engine P10 — the build queue on a database (`concept-queue-queries.ts`:
 * `fetchQueueStatus`, `queueControlRequestOf`, `controlQueue`), run with `npm run test:conceptui`
 * (book §4.7, §6.1, §9.4).
 * DB-backed like tests/test-concept-plan-db.ts (throwaway SQLite via `prisma db push`, no dotenv,
 * no Turso, no model call); every instant is passed in. Statistics only. The deck's engine branch,
 * the day view, the report note and the routes' text: tests/test-concept-ui-queue-2.ts.
 *
 * §1 the queue view · §2 the request's shape · §3 stop, resume, retry · §4 scopes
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
const json = (v: unknown) => JSON.stringify(v);

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-ui-queue-test-"));
  const dbUrl = `file:${path.join(dir, "queue.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const Q = await import("../src/lib/concepts/concept-queue-queries");
    const V = await import("../src/lib/concepts/concept-team-studied");
    const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    type View = Awaited<ReturnType<typeof Q.fetchQueueStatus>>;

    const TUE = dayOfIso("2026-11-10");
    const at = (day: number, hour = 10, min = 0) => new Date(berlinDateOfDay(day).getTime() + hour * 60 * MIN + min * MIN);
    const NOW = at(TUE, 10);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    let seq = 0;

    async function account(tag: string, language = "german") {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      await prisma.appConfig.create({ data: { userId: user.id, conceptEngine: "team", conceptsOverride: true, language } });
      return user.id;
    }
    /** An upload of his: its run (id = upload id = job id, as the upload route makes it) and one team lecture per title. */
    async function upload(userId: string, titles: string[], day: number, run: Record<string, unknown> = {}, lecture: Record<string, unknown> = {}) {
      const id = `up-${++seq}`;
      await prisma.conceptRun.create({ data: { id, userId, kind: "upload", status: "running", jobId: id, priorityClass: 1, callCap: 40, createdAt: at(day, 9), ...run } });
      const lectures: string[] = [];
      for (const [i, title] of titles.entries()) {
        lectures.push((await prisma.conceptLecture.create({ data: { userId, uploadId: id, ...MOD, title, lane: "team", status: "ready", buildState: "building", createdAt: at(day, 9, i + 1), ...lecture } })).id);
      }
      return { runId: id, lectures };
    }
    const task = (userId: string, runId: string, data: Record<string, unknown> = {}) =>
      prisma.conceptTask.create({ data: { runId, userId, key: `t${++seq}`, role: "builder", priorityClass: 1, status: "queued", ...data } });
    const source = (userId: string, uploadId: string) => prisma.conceptSource.create({
      data: { userId, uploadId, ordinal: ++seq, name: "Statistik II VL 3.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 12, semester: 3, subjectMain: "Statistik II", sha256: `s${seq}` },
    });
    const ids = (v: View) => v.lectures.map((l) => l.lectureId);
    const status = async (id: string) => (await prisma.conceptTask.findUniqueOrThrow({ where: { id } })).status;
    const runStatus = async (id: string) => (await prisma.conceptRun.findUniqueOrThrow({ where: { id } })).status;

    console.log("§1 the queue view");
    const en = await account("queue-en", "english");
    const older = await upload(en, ["Kovarianz"], TUE - 5, {}, { buildState: "ready" });     // linked, the deep stage still runs
    await task(en, older.runId, { status: "done" });
    await task(en, older.runId, { role: "author_depth", status: "running" });
    await task(en, older.runId, { role: "linker", status: "parked", parkReason: "quota", notBefore: at(TUE, 14, 30) });
    const two = await upload(en, ["Varianz", "Standardabweichung"], TUE - 3);
    await task(en, two.runId, { status: "done" });
    await task(en, two.runId, { role: "verifier", status: "running" });
    await task(en, two.runId, { role: "linker", depsPending: 1 });
    const done = await upload(en, ["Median"], TUE - 4, { status: "done", completedAt: at(TUE - 4, 11) }, { buildState: "ready" });
    await task(en, done.runId, { status: "done" });
    const grading = await prisma.conceptRun.create({ data: { userId: en, kind: "grade", status: "running", periodKey: "runde:r-en", priorityClass: 0, callCap: 10 } });
    await task(en, grading.id, { role: "grader_micro", priorityClass: 0 });
    const ladderLecture = await prisma.conceptLecture.create({ data: { userId: en, uploadId: "legacy-1", ...MOD, title: "Lageparameter", status: "ready" } });
    const other = await account("queue-other");
    const foreign = await upload(other, ["Quantil"], TUE - 9);
    await task(other, foreign.runId);

    const v1 = await Q.fetchQueueStatus(en, null, NOW);
    check("his lectures still being built, oldest first: a linked one whose deep stage runs, then both topics of an upload",
      json(ids(v1)) === json([...older.lectures, ...two.lectures]), json(ids(v1)));
    check("…not the finished one, a ladder lecture or another account's", !ids(v1).includes(done.lectures[0]) && !ids(v1).includes(ladderLecture.id) && !ids(v1).includes(foreign.lectures[0]));
    check("the lines speak his UI language (English), not the material's (German)",
      v1.lectures.every((l) => l.message?.startsWith("Building cards … ")) && v1.lectures[1].message === "Building cards … 1/3", json(v1.lectures.map((l) => l.message)));
    check("a lecture is shown as its build run shows it (run, state, progress)", v1.lectures[1].runId === two.runId && v1.lectures[1].state === "running" && v1.lectures[1].done === 1 && v1.lectures[1].total === 3);
    check("no studied coverage before the upload stored one", v1.lectures.every((l) => !("studied" in l)));
    check("background: class ≥ 1 tasks only — one waiting (the linker behind its dependency), one parked; a grade (class 0) and another account's task are not counted",
      v1.background.queued === 1 && v1.background.parked === 1, json(v1.background));
    check("…and nothing to wait for while a task of it runs", v1.background.waiting === null);
    await prisma.appConfig.update({ where: { userId: en }, data: { language: "german" } });
    const v1de = await Q.fetchQueueStatus(en, null, NOW);
    check("his language switched to German: the same lines in German", v1de.lectures[1].message === "Karten werden gebaut … 1/3", json(v1de.lectures[1].message));

    const stored = {
      contentPages: 12, studied: {
        topics: [
          { lectureId: two.lectures[0], t1: 3, t2: 2, t3: 1, units: 4, studiedUnits: 3, sets: 1, setMembers: 4 },
          { lectureId: two.lectures[1], t1: 2, t2: 1, t3: 0, units: 2, studiedUnits: 2, sets: 0, setMembers: 0 },
        ],
        t1UnitsWithout: [{ name: "Kurtosis" }], studiedFacts: 8,
        rows: { T1: { fact: 5, set: 1, core: 1, procedure: 0, slots: 9 }, T2: { fact: 3, set: 0, core: 0, procedure: 0, slots: 3 } },
      },
    };
    await prisma.conceptLecture.updateMany({ where: { uploadId: two.runId }, data: { coverage: json(stored) } });
    const v2 = await Q.fetchQueueStatus(en, null, NOW);
    const studied = (await V.studiedViews([{ id: two.runId, jobId: two.runId, kind: "upload" }])).get(two.runId);
    const [, topicA, topicB] = v2.lectures;
    check("once stored, both topic lectures of the upload carry its studied coverage — the run view's (`studiedViews`)",
      !!studied && json(topicA.studied) === json(studied) && json(topicB.studied) === json(studied), json(topicA.studied));
    check("…topics titled by their lectures, the Reader-T1 units without a studied fact, the studied rows",
      topicA.studied?.topics[0].title === "Varianz" && topicA.studied.topics[1].title === "Standardabweichung" && topicA.studied.topics[0].setMembers === 4
      && json(topicA.studied.t1UnitsWithout) === json(["Kurtosis"]) && topicA.studied.rows.T1.slots === 9 && topicA.studied.studiedFacts === 8);
    check("…the other upload, which stored none, still carries none", !("studied" in v2.lectures[0]));

    const item = await (async () => {
      const c = await prisma.concept.create({ data: { userId: en, lectureId: older.lectures[0], ...MOD, handle: "K1", name: "Kovarianz", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
      return prisma.conceptItem.create({ data: { userId: en, ...MOD, lectureId: older.lectures[0], conceptId: c.id, family: "reverse_cue", lane: "breadth", text: "Welches Maß beschreibt den gemeinsamen Verlauf zweier Variablen?",
        secret: "{}", targets: "{}", dedupeKey: `k${++seq}`, status: "live" } });
    })();
    const attempt = (userId: string, data: Record<string, unknown>) => prisma.conceptAttempt.create({ data: { userId, itemId: item.id, clientAttemptId: `c${++seq}`, studyDay: TUE, submittedAt: at(TUE, 9, seq % 60), ...data } });
    await attempt(en, { status: "pending", grader: "micro", gradeTaskId: "t-1" });
    await attempt(en, { status: "pending", grader: "deep", stepId: "s1" });                          // a chain step without a grade task yet
    await attempt(en, { status: "pending", grader: "deep", stepId: "s2", gradeTaskId: "t-2" });
    await attempt(en, { status: "ungraded", grader: "micro" });
    await attempt(en, { status: "ungraded", grader: "deep" });
    await attempt(en, { status: "pending", mode: "mock" });
    await attempt(en, { status: "graded", verdict: "correct" });
    await attempt(other, { status: "pending", grader: "micro", gradeTaskId: "t-3" });
    const v3 = await Q.fetchQueueStatus(en, null, NOW);
    const day = (await fetchDayPlan(en, NOW)).view;
    check("grades in work: practice answers pending, without the chain step that waits for its chain; ungraded ones",
      v3.pendingGrades === 2 && v3.ungraded === 2, `${v3.pendingGrades}/${v3.ungraded}`);
    check("…counted exactly as the day view counts them", !!day && day.pendingGrades === v3.pendingGrades && day.ungradedCount === v3.ungraded);

    const lone = await Q.fetchQueueStatus(en, done.lectures[0], NOW);
    check("?lecture: that one lecture whatever its state (the library's row): a finished build", json(ids(lone)) === json(done.lectures) && lone.lectures[0].state === "done" && lone.lectures[0].message === null);
    check("…a foreign, an unknown or a never team-built lecture: none",
      (await Q.fetchQueueStatus(en, foreign.lectures[0], NOW)).lectures.length === 0 && (await Q.fetchQueueStatus(en, "no-such-lecture", NOW)).lectures.length === 0
      && (await Q.fetchQueueStatus(en, ladderLecture.id, NOW)).lectures.length === 0);
    check("…the counts stay his whole queue's", lone.pendingGrades === 2 && lone.background.parked === 1);

    const w = await account("queue-wait");
    const parked = await upload(w, ["Spannweite"], TUE - 1, { status: "parked" });
    await task(w, parked.runId, { status: "parked", parkReason: "long_park", notBefore: at(TUE, 15) });
    await task(w, parked.runId, { status: "parked", parkReason: "quota", notBefore: at(TUE, 14, 30) });
    await task(w, parked.runId, { role: "verifier", depsPending: 1 });
    const wg = await prisma.conceptRun.create({ data: { userId: w, kind: "grade", status: "running", periodKey: "runde:r-w", priorityClass: 0, callCap: 10 } });
    await task(w, wg.id, { role: "grader_micro", priorityClass: 0, status: "running" });
    const wv = await Q.fetchQueueStatus(w, null, NOW);
    check("nothing of the background runs or is ready: it waits for the earliest parked task (quota, 14:30) — a running grade does not count",
      json(wv.background) === json({ queued: 1, parked: 2, waiting: { reason: "quota", until: at(TUE, 14, 30).toISOString() } }), json(wv.background));
    check("…and the lecture says so", wv.lectures[0].state === "waiting_quota" && wv.lectures[0].message === "wartet auf Kontingent (ab 14:30)", json(wv.lectures[0].message));
    await task(w, parked.runId, { role: "linker", notBefore: at(TUE, 16) });
    check("a waiting task not due yet keeps the wait", (await Q.fetchQueueStatus(w, null, NOW)).background.waiting?.reason === "quota");
    await task(w, parked.runId, { role: "linker" });
    check("a ready one ends it", (await Q.fetchQueueStatus(w, null, NOW)).background.waiting === null);

    console.log("§2 the request's shape");
    const parse = Q.queueControlRequestOf;
    check("no object, no or an unknown action, a target that is no id, an unknown scope → null",
      [null, [], "stop", {}, { action: "pause", runId: "r" }, { action: "stop", runId: 7 }, { action: "stop", lectureId: "" }, { action: "stop", scope: "all" },
        { action: "stop", lectureId: "x".repeat(201) }, { action: "constructor", runId: "r" }].every((b) => parse(b) === null));
    check("a body keeps only the request's own fields; a target sent as null is absent",
      json(parse({ action: "stop", lectureId: "L1" })) === json({ action: "stop", lectureId: "L1" })
      && json(parse({ action: "resume", runId: "R1", lectureId: null, scope: null, extra: 1 })) === json({ action: "resume", runId: "R1" })
      && json(parse({ action: "stop", runId: null, lectureId: "L2" })) === json({ action: "stop", lectureId: "L2" })
      && json(parse({ action: "stop", scope: "grading" })) === json({ action: "stop", scope: "grading" }));
    check("which targets go together is controlQueue's (both parse)", !!parse({ action: "stop", runId: "R", lectureId: "L" }) && !!parse({ action: "resume", scope: "background" }));

    console.log("§3 stop, resume, retry");
    const s = await account("queue-stop");
    const s1 = await upload(s, ["Varianz", "Kovarianz"], TUE - 6);                                  // nothing verified yet
    const s1Running = await task(s, s1.runId, { status: "running" });
    const s1Queued = await task(s, s1.runId, { role: "verifier" });
    const s1Parked = await task(s, s1.runId, { role: "linker", status: "parked", parkReason: "quota", notBefore: at(TUE, 12) });
    await source(s, s1.runId);
    await source(s, s1.runId);
    const s2 = await upload(s, ["Median"], TUE - 5);                                                // one fact verified
    const s2Task = await task(s, s2.runId);
    await source(s, s2.runId);
    const c2 = await prisma.concept.create({ data: { userId: s, lectureId: s2.lectures[0], ...MOD, handle: "K2", name: "Median", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
    await prisma.conceptFact.create({ data: { userId: s, conceptId: c2.id, lectureId: s2.lectures[0], moduleCode: "M5", handle: "F1", type: "definition", facet: "definition", tier: "T1",
      subject: "Median", text: "Der Median teilt die geordnete Stichprobe in zwei gleich große Hälften.", anchor: "teilt die geordnete Stichprobe", page: 4, status: "verified", runId: s2.runId } });
    const s3 = await upload(s, ["Quantil"], TUE - 4);
    const s3Task = await task(s, s3.runId);
    const s4 = await upload(s, ["Spannweite"], TUE - 7, { status: "degraded", completedAt: at(TUE - 6, 8) }, { buildState: "degraded" });
    await task(s, s4.runId, { status: "done" });
    const s4Failed = await task(s, s4.runId, { role: "author_depth", status: "failed", error: "timeout" });
    const s5 = await upload(s, ["Modus"], TUE - 8, { status: "done", completedAt: at(TUE - 8, 12) }, { buildState: "ready" });
    const sLadder = await prisma.conceptLecture.create({ data: { userId: s, uploadId: "legacy-2", ...MOD, title: "Lageparameter", status: "ready" } });
    const control = (req: Parameters<typeof Q.controlQueue>[1]) => Q.controlQueue(s, req, NOW);
    const refused = (r: Awaited<ReturnType<typeof Q.controlQueue>>) => (r.ok ? "ok" : `${r.status} ${r.error}`);

    const bad = await Promise.all([
      control({ action: "stop", runId: s3.runId, lectureId: s3.lectures[0] }), control({ action: "resume", scope: "background" }), control({ action: "stop" }),
      control({ action: "retry", scope: "grading" }), control({ action: "stop", lectureId: "" }),
    ]);
    check("400: two targets, a scope with resume or retry, no target, an empty id", bad.every((r) => !r.ok && r.status === 400 && r.error === Q.QUEUE_CONTROL_SHAPE), bad.map(refused).join(", "));
    check("404: another account's run or lecture, his ladder lecture, an unknown lecture — nothing touched",
      refused(await control({ action: "stop", runId: foreign.runId })) === "404 run" && refused(await control({ action: "stop", lectureId: foreign.lectures[0] })) === "404 lecture"
      && refused(await control({ action: "stop", lectureId: sLadder.id })) === "404 lecture" && refused(await control({ action: "resume", lectureId: "no-such-lecture" })) === "404 lecture"
      && (await runStatus(foreign.runId)) === "running");
    check("409 {error:\"state\"}: stop a finished build, resume a running run, retry a running build, resume a degraded one — nothing touched",
      refused(await control({ action: "stop", lectureId: s5.lectures[0] })) === "409 state" && refused(await control({ action: "resume", runId: s3.runId })) === "409 state"
      && refused(await control({ action: "retry", lectureId: s3.lectures[0] })) === "409 state" && refused(await control({ action: "resume", lectureId: s4.lectures[0] })) === "409 state"
      && (await runStatus(s3.runId)) === "running" && (await status(s3Task.id)) === "queued" && (await runStatus(s4.runId)) === "degraded");

    const stop1 = await control({ action: "stop", lectureId: s1.lectures[0] });
    check("stop a lecture's build: ok, no kick", stop1.ok && stop1.kick === false);
    check("…its run is cancelled, its waiting tasks cancelled, the running one finishes",
      (await runStatus(s1.runId)) === "cancelled" && (await status(s1Queued.id)) === "cancelled" && (await status(s1Parked.id)) === "cancelled" && (await status(s1Running.id)) === "running");
    check("…stopped before a verified fact: both topic lectures and the sources go (book §4.7)",
      (await prisma.conceptLecture.count({ where: { uploadId: s1.runId } })) === 0 && (await prisma.conceptSource.count({ where: { uploadId: s1.runId } })) === 0);
    check("…the answer is the full list, never one lecture: the other builds are still in it", stop1.ok && json(ids(stop1.view)) === json([...s2.lectures, ...s3.lectures]), stop1.ok ? json(ids(stop1.view)) : "");

    const stop2 = await control({ action: "stop", lectureId: s2.lectures[0] });
    check("stop a build with a verified fact: cancelled, the lecture and its source stay, shown as stopped",
      stop2.ok && (await runStatus(s2.runId)) === "cancelled" && (await status(s2Task.id)) === "cancelled" && (await prisma.conceptLecture.count({ where: { id: s2.lectures[0] } })) === 1
      && (await prisma.conceptSource.count({ where: { uploadId: s2.runId } })) === 1 && stop2.view.lectures[0].state === "stopped" && stop2.view.lectures[0].message === "gestoppt");
    check("…stopping it again or „Nochmal bauen“ on it (a stopped build resumes): 409 state",
      refused(await control({ action: "stop", lectureId: s2.lectures[0] })) === "409 state" && refused(await control({ action: "retry", lectureId: s2.lectures[0] })) === "409 state"
      && (await runStatus(s2.runId)) === "cancelled");
    const resume = await control({ action: "resume", lectureId: s2.lectures[0] });
    const revived = await prisma.conceptTask.findUniqueOrThrow({ where: { id: s2Task.id } });
    check("„Fortsetzen“: the run runs again, its cancelled task waits with fresh attempts, kick",
      resume.ok && resume.kick === true && (await runStatus(s2.runId)) === "running" && revived.status === "queued" && revived.attempts === 0 && resume.view.lectures[0].state === "queued");
    check("…retry while it runs: 409 state", refused(await control({ action: "retry", runId: s2.runId })) === "409 state");
    const retry = await control({ action: "retry", lectureId: s4.lectures[0] });
    check("„Nochmal bauen“ on a degraded build: its failed step waits again, the run is open, kick, and it is back in the list",
      retry.ok && retry.kick === true && (await runStatus(s4.runId)) === "running" && (await status(s4Failed.id)) === "queued"
      && json(ids(retry.view)) === json([...s4.lectures, ...s2.lectures, ...s3.lectures]), retry.ok ? json(ids(retry.view)) : "");
    const byRun = await control({ action: "stop", runId: s3.runId });
    check("stop by run id: cancelled and, with nothing verified, cleaned up", byRun.ok && (await runStatus(s3.runId)) === "cancelled"
      && (await prisma.conceptLecture.count({ where: { uploadId: s3.runId } })) === 0 && json(ids(byRun.view)) === json([...s4.lectures, ...s2.lectures]));

    console.log("§4 scopes");
    const t = await account("queue-scope");
    const tUp = await upload(t, ["Wahrscheinlichkeit"], TUE - 2);
    const tBuild = await task(t, tUp.runId);
    const night = await prisma.conceptRun.create({ data: { userId: t, kind: "night", status: "queued", periodKey: "night:2026-11-11", priorityClass: 3, callCap: 10 } });
    const plan = await task(t, night.id, { role: "plan_night", priorityClass: 3 });
    const g = await prisma.conceptRun.create({ data: { userId: t, kind: "grade", status: "running", periodKey: "runde:r-t", priorityClass: 0, callCap: 10 } });
    const tOld = await upload(t, ["Zufallsvariable"], TUE - 20, { status: "done", completedAt: at(TUE - 20, 12) }, { buildState: "ready" });   // the answered item's lecture
    const tItem = await prisma.conceptItem.create({ data: { userId: t, ...MOD, lectureId: tOld.lectures[0], conceptId: (await prisma.concept.create({ data: { userId: t, lectureId: tOld.lectures[0], ...MOD,
      handle: "K1", name: "Wahrscheinlichkeit", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } })).id, family: "statement", lane: "breadth", text: "„Die Wahrscheinlichkeit liegt zwischen 0 und 1.“ Stimmt das?",
      secret: "{}", targets: "{}", dedupeKey: `k${++seq}`, status: "live" } });
    const answer = await prisma.conceptAttempt.create({ data: { userId: t, itemId: tItem.id, clientAttemptId: "c-t", studyDay: TUE, status: "pending", grader: "micro", submittedAt: at(TUE, 9) } });
    const micro = await task(t, g.id, { role: "grader_micro", priorityClass: 0, input: json({ attemptId: answer.id }) });
    await prisma.conceptAttempt.update({ where: { id: answer.id }, data: { gradeTaskId: micro.id } });
    const audit = await task(t, g.id, { role: "grader_audit", priorityClass: 1 });
    const before = await Q.fetchQueueStatus(t, null, NOW);
    check("before: one grade in work; the build, the night and the audit wait in the background (the grade itself is class 0)",
      before.pendingGrades === 1 && json(before.background) === json({ queued: 3, parked: 0, waiting: null }) && json(ids(before)) === json(tUp.lectures), json(before.background));
    const bg = await Q.controlQueue(t, { action: "stop", scope: "background" }, NOW);
    check("scope background: every background run stopped, its tasks cancelled, no kick",
      bg.ok && bg.kick === false && (await runStatus(tUp.runId)) === "cancelled" && (await runStatus(night.id)) === "cancelled" && (await status(tBuild.id)) === "cancelled" && (await status(plan.id)) === "cancelled");
    check("…the grading run stays open: its grade still waits, only its audit (class ≥ 1) is cancelled",
      (await runStatus(g.id)) === "running" && (await status(micro.id)) === "queued" && (await status(audit.id)) === "cancelled");
    check("…the stopped upload had nothing verified: its lecture is gone from the database and the list", bg.ok && bg.view.lectures.length === 0
      && (await prisma.conceptLecture.count({ where: { id: tUp.lectures[0] } })) === 0 && (await prisma.conceptLecture.count({ where: { id: tOld.lectures[0] } })) === 1
      && json(bg.view.background) === json({ queued: 0, parked: 0, waiting: null }));
    const gr = await Q.controlQueue(t, { action: "stop", scope: "grading" }, NOW);
    const after = await prisma.conceptAttempt.findUniqueOrThrow({ where: { id: answer.id } });
    check("scope grading: the waiting grade is cancelled, its answer ungraded (never counted, one tap regrades it)",
      gr.ok && gr.kick === false && (await status(micro.id)) === "cancelled" && after.status === "ungraded" && gr.view.pendingGrades === 0 && gr.view.ungraded === 1);
    check("…task by task: the grading run is not stopped as a run (it closes degraded, the next answer is graded as usual)", (await runStatus(g.id)) === "degraded");
    check("a scope never answers 409: stopping again is ok", (await Q.controlQueue(t, { action: "stop", scope: "background" }, NOW)).ok);

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptui queue checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
