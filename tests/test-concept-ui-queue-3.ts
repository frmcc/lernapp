// @suite conceptui
/**
 * Konzept-Lernen team engine P10, review round — the build queue's stop and resume on a database, run
 * with `npm run test:conceptui` (book §4.7, §6.6 item 4/6):
 * - `src/lib/concepts/concept-queue-queries.ts › controlQueue`: `removed` names exactly the lectures a
 *   stop's cleanup took (the desk's „Gestoppt — nichts gespeichert.“ only for those); a resume or
 *   retry by run id refuses a build whose lectures are gone (404 {error:"lecture"});
 * - `src/lib/concepts/concept-team-runs.ts › buildingLectureIds`: a stopped build stays under „Im
 *   Bau“ while its run is the lecture's newest;
 * - `src/lib/concepts/concept-runde-queue.ts › ungradedAnswers`: each answer once, a chain's steps once
 *   per Runde and item (round 2, P10R2-COR-04), as the day view and the queue view count them.
 * DB-backed like tests/test-concept-ui-queue.ts (throwaway SQLite via `prisma db push`, no dotenv, no
 * Turso, no model call); every instant is passed in. Statistics only.
 *
 * §1 a stop's removed lectures · §2 resume and retry without a lecture · §3 ungraded, one per item ·
 * §4 a build's done line, its singulars (`src/lib/concepts/concept-team-view.ts › buildCountsLine`, the
 * „Im Bau“ badge's message; P10 round 2, VIS-6)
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-ui-queue-3-test-"));
  const dbUrl = `file:${path.join(dir, "queue3.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const Q = await import("../src/lib/concepts/concept-queue-queries");
    const { buildingLectureIds } = await import("../src/lib/concepts/concept-team-runs");
    const { ungradedAnswers } = await import("../src/lib/concepts/concept-runde-queue");
    const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
    const { POLL_IDS_MAX } = await import("../src/lib/concepts/study-views");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");

    const TUE = dayOfIso("2026-11-10");
    const at = (day: number, hour = 10, min = 0) => new Date(berlinDateOfDay(day).getTime() + hour * 60 * MIN + min * MIN);
    const NOW = at(TUE, 10);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    let seq = 0;

    async function account(tag: string) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      await prisma.appConfig.create({ data: { userId: user.id, conceptEngine: "team", conceptsOverride: true } });
      return user.id;
    }
    /** An upload of his: its run (id = upload id = job id) and one team lecture per title, in the build. */
    async function upload(userId: string, titles: string[], day: number, lecture: Record<string, unknown> = {}) {
      const id = `up-${++seq}`;
      await prisma.conceptRun.create({ data: { id, userId, kind: "upload", status: "running", jobId: id, priorityClass: 1, callCap: 40, createdAt: at(day, 9) } });
      const lectures: string[] = [];
      for (const [i, title] of titles.entries()) {
        lectures.push((await prisma.conceptLecture.create({ data: { userId, uploadId: id, ...MOD, title, lane: "team", status: "ready", buildState: "building", createdAt: at(day, 9, i + 1), ...lecture } })).id);
      }
      await prisma.conceptTask.create({ data: { runId: id, userId, key: `t${++seq}`, role: "builder", priorityClass: 1, status: "queued" } });
      return { runId: id, lectures };
    }
    async function verifiedFact(userId: string, lectureId: string, runId: string) {
      const c = await prisma.concept.create({ data: { userId, lectureId, ...MOD, handle: `K${++seq}`, name: "Median", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
      await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId, moduleCode: "M5", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
        subject: "Median", text: "Der Median teilt die geordnete Stichprobe in zwei gleich große Hälften.", anchor: "teilt die geordnete Stichprobe", page: 4, status: "verified", runId } });
    }
    const refused = (r: Awaited<ReturnType<typeof Q.controlQueue>>) => (r.ok ? "ok" : `${r.status} ${r.error}`);
    const runStatus = async (id: string) => (await prisma.conceptRun.findUniqueOrThrow({ where: { id } })).status;

    console.log("§1 a stop's removed lectures");
    const u = await account("queue3-stop");
    const empty = await upload(u, ["Varianz", "Kovarianz"], TUE - 3);                         // nothing verified: the stop takes it
    const kept = await upload(u, ["Median"], TUE - 2, { buildState: "ready" });                 // a verified fact, its deep stage running
    await verifiedFact(u, kept.lectures[0], kept.runId);
    const stopEmpty = await Q.controlQueue(u, { action: "stop", lectureId: empty.lectures[0] }, NOW);
    check("a stop before any verified fact: `removed` names both topic lectures it cleaned up (the desk's „nichts gespeichert“)",
      stopEmpty.ok && json([...stopEmpty.removed].sort()) === json([...empty.lectures].sort()) && (await prisma.conceptLecture.count({ where: { uploadId: empty.runId } })) === 0,
      stopEmpty.ok ? json(stopEmpty.removed) : refused(stopEmpty));
    const stopKept = await Q.controlQueue(u, { action: "stop", lectureId: kept.lectures[0] }, NOW);
    check("a stop after a verified fact (the deep stage of a linked lecture): nothing removed; the lecture stays listed, „gestoppt“ (book §4.7)",
      stopKept.ok && stopKept.removed.length === 0 && json(stopKept.view.lectures.map((l) => [l.lectureId, l.state])) === json([[kept.lectures[0], "stopped"]]),
      stopKept.ok ? json(stopKept.view.lectures.map((l) => [l.lectureId, l.state])) : refused(stopKept));
    check("…and so does buildingLectureIds (the day's „Im Bau“ with „Fortsetzen“)", json(await buildingLectureIds(u)) === json(kept.lectures));
    const resumed = await Q.controlQueue(u, { action: "resume", lectureId: kept.lectures[0] }, NOW);
    check("„Fortsetzen“ on it: running again, removed nothing", resumed.ok && resumed.removed.length === 0 && (await runStatus(kept.runId)) === "running");
    const scoped = await account("queue3-scope");
    const sUp = await upload(scoped, ["Quantil"], TUE - 1);
    const byScope = await Q.controlQueue(scoped, { action: "stop", scope: "background" }, NOW);
    check("a scope stop names the lectures its cleanup took too", byScope.ok && json(byScope.removed) === json(sUp.lectures), byScope.ok ? json(byScope.removed) : refused(byScope));

    console.log("§2 resume and retry without a lecture");
    check("resume by run id of the upload the stop removed: 404 {error:\"lecture\"}, the run stays cancelled, nothing queued",
      refused(await Q.controlQueue(u, { action: "resume", runId: empty.runId }, NOW)) === "404 lecture" && (await runStatus(empty.runId)) === "cancelled"
      && (await prisma.conceptTask.count({ where: { runId: empty.runId, status: "queued" } })) === 0);
    const gone = await prisma.conceptLecture.create({ data: { userId: u, uploadId: "legacy-9", ...MOD, title: "Spannweite", lane: "team", status: "ready", buildState: "ready" } });
    const nachbau = await prisma.conceptRun.create({ data: { userId: u, kind: "import", periodKey: `import:${gone.id}`, status: "failed", priorityClass: 2, callCap: 10 } });
    await prisma.conceptLecture.delete({ where: { id: gone.id } });
    check("retry by run id of a Nachbauen run whose lecture he deleted: 404 {error:\"lecture\"}",
      refused(await Q.controlQueue(u, { action: "retry", runId: nachbau.id }, NOW)) === "404 lecture" && (await runStatus(nachbau.id)) === "failed");
    const night = await prisma.conceptRun.create({ data: { userId: u, kind: "night", periodKey: "night:2026-11-11", status: "cancelled", priorityClass: 3, callCap: 10 } });
    await prisma.conceptTask.create({ data: { runId: night.id, userId: u, key: "plan_night", role: "plan_night", priorityClass: 3, status: "cancelled" } });
    const nightBack = await Q.controlQueue(u, { action: "resume", runId: night.id }, NOW);
    check("…a run that builds no lecture (a night) resumes as before", nightBack.ok && nightBack.kick && (await runStatus(night.id)) === "running");
    check("…a stop by run id is never refused for it (nothing to revive)", refused(await Q.controlQueue(u, { action: "stop", runId: nachbau.id }, NOW)) === "409 state");

    console.log("§3 ungraded, one per item");
    const g = await account("queue3-ungraded");
    const gl = (await upload(g, ["Lagemaße"], TUE - 9, { buildState: "ready" })).lectures[0];
    await prisma.conceptRun.updateMany({ where: { userId: g }, data: { status: "done" } });
    const gc = await prisma.concept.create({ data: { userId: g, lectureId: gl, ...MOD, handle: "K1", name: "Median", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
    const gItem = (family: string) => prisma.conceptItem.create({ data: { userId: g, ...MOD, lectureId: gl, conceptId: gc.id, family, lane: "breadth",
      text: "Erkläre, warum der Median robust gegenüber Ausreißern ist.", secret: "{}", targets: "{}", dedupeKey: `k${++seq}`, status: "live" } });
    const chain = await gItem("chain"), deep = await gItem("deep");
    const ungraded = (itemId: string, rundeId: string, stepId: string | null, min: number) => prisma.conceptAttempt.create({ data: {
      userId: g, itemId, rundeId, stepId, clientAttemptId: `c${++seq}`, studyDay: TUE, status: "ungraded", grader: "deep", submittedAt: at(TUE, 9, min) } });
    const s1 = await ungraded(chain.id, "r-1", "s1", 1), s2 = await ungraded(chain.id, "r-1", "s2", 2), s3 = await ungraded(chain.id, "r-1", "s3", 3);
    const d1 = await ungraded(deep.id, "r-1", null, 4), d2 = await ungraded(deep.id, "r-2", null, 5);
    const one = await ungradedAnswers(g, POLL_IDS_MAX);
    check("a chain's three steps count once, by its latest step; the same deep item in two Runden twice; newest first",
      one.count === 3 && json(one.ids) === json([d2.id, d1.id, s3.id]) && ![s1.id, s2.id].some((id) => one.ids.includes(id)), json(one));
    check("the ids stop at the cap, the count does not", json(await ungradedAnswers(g, 1)) === json({ count: 3, ids: [d2.id] }));
    const day = (await fetchDayPlan(g, NOW)).view;
    const queue = await Q.fetchQueueStatus(g, null, NOW);
    check("the day's „{k} nicht bewertet“ and its ids, and the queue view, count the same (3), not the steps (5)",
      day?.ungradedCount === 3 && json(day.ungradedIds) === json(one.ids) && queue.ungraded === 3, `${day?.ungradedCount}/${queue.ungraded}`);
    // round 2 (P10R2-COR-04): only a chain's steps share one — a requeued quick item answered twice, both left ungraded, counts twice
    const fwd = await gItem("forward_cue");
    const q1 = await ungraded(fwd.id, "r-1", null, 6), q2 = await ungraded(fwd.id, "r-1", null, 7);
    const two = await ungradedAnswers(g, POLL_IDS_MAX);
    check("R2-COR-04: a requeued quick item's two ungraded answers in one Runde count two, newest first (5 in all; the chain still once)",
      two.count === 5 && json(two.ids) === json([q2.id, q1.id, d2.id, d1.id, s3.id]), json(two));

    console.log("§4 a build's done line");
    const { buildCountsLine } = await import("../src/lib/concepts/concept-team-view");
    const line = (factsVerified: number, itemsLive: number, language = "german") =>
      buildCountsLine({ factsVerified, itemsLive } as Parameters<typeof buildCountsLine>[0], language);
    check("VIS-6: one fact and one question read „1 Fakt belegt · 1 Frage bereit“ / „1 fact verified · 1 question ready“",
      line(1, 1) === "1 Fakt belegt · 1 Frage bereit" && line(1, 1, "english") === "1 fact verified · 1 question ready", `${line(1, 1)} / ${line(1, 1, "english")}`);
    check("…counter-case: 0 and more keep the plural („2 Fakten belegt · 0 Fragen bereit“, „0 facts verified · 12 questions ready“)",
      line(2, 0) === "2 Fakten belegt · 0 Fragen bereit" && line(0, 12, "english") === "0 facts verified · 12 questions ready" && line(31, 1) === "31 Fakten belegt · 1 Frage bereit");
    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptui queue (3) checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
