// @suite conceptui
/**
 * Konzept-Lernen team engine P10 — step 0 on a database and the routes' text, run with
 * `npm run test:conceptui` (book §6.1, §6.6, §9.4):
 * - the deck by engine: `src/lib/concepts/concept-queries.ts › fetchConceptDeck`;
 * - the day view's ids, counts and „Im Bau“: `src/lib/concepts/concept-plan-queries.ts › dayView`,
 *   `src/lib/concepts/concept-team-runs.ts › buildingLectureIds`;
 * - the exam rows' calibrated projection: `src/lib/concepts/concept-plan-queries.ts › examRows`;
 * - the report note's cap: `src/lib/concepts/concept-attempts.ts › reportItem`;
 * - text pins of the queue, attempts and source routes.
 * DB-backed like tests/test-concept-plan-db.ts (throwaway SQLite via `prisma db push`, no dotenv,
 * no Turso, no model call); every instant is passed in. Statistics only. The queue itself:
 * tests/test-concept-ui-queue.ts.
 *
 * §1 the deck by engine · §2 the day view · §3 exam rows: the calibration · §4 the report note · §5 text pins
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
/** a190c7e's ConceptDeckData, in its order: what engine "ladder" still answers, byte for byte. */
const LADDER_KEYS = ["today", "dailyCap", "gradedToday", "rounds", "deferred", "minutes", "debt", "backoff", "unplacedExam", "runningBatches", "refillRunning", "upcoming"];

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-ui-queue-2-test-"));
  const dbUrl = `file:${path.join(dir, "queue2.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
    const { fetchConceptDeck } = await import("../src/lib/concepts/concept-queries");
    const { buildingLectureIds } = await import("../src/lib/concepts/concept-team-runs");
    const { reportItem } = await import("../src/lib/concepts/concept-attempts");
    const { calibrationFactor } = await import("../src/lib/concepts/concept-rounds");
    const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
    const { POLL_IDS_MAX } = await import("../src/lib/concepts/study-views");
    const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
    const { examKeyFor } = await import("../src/lib/concepts/concept-exam");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    type Review = Parameters<typeof calibrationFactor>[0][number];

    const TUE = dayOfIso("2026-11-10");
    const at = (day: number, hour = 10, min = 0) => new Date(berlinDateOfDay(day).getTime() + hour * 60 * MIN + min * MIN);
    const NOW = at(TUE, 10);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    let seq = 0;

    async function account(tag: string, engine: "team" | "ladder", granted = true) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      await prisma.appConfig.create({ data: { userId: user.id, conceptEngine: engine, conceptsOverride: granted, conceptCalendar: json({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
      return user.id;
    }
    const lecture = (userId: string, title: string, extra: Record<string, unknown> = {}) => prisma.conceptLecture.create({
      data: { userId, uploadId: `up-${++seq}`, ...MOD, title, lane: "team", status: "ready", buildState: "ready", ...extra },
    });
    const run = (userId: string, data: Record<string, unknown>) => prisma.conceptRun.create({ data: { userId, kind: "upload", priorityClass: 1, callCap: 10, ...data } });
    const concept = (userId: string, lectureId: string, name: string) => prisma.concept.create({
      data: { userId, lectureId, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition" },
    });
    const item = (userId: string, lectureId: string, conceptId: string, family: string) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId, conceptId, family, lane: "breadth", text: "Welches Maß beschreibt die mittlere quadrierte Abweichung?", secret: "{}", targets: "{}", dedupeKey: `k${++seq}`, status: "live" },
    });
    /** A tracked ladder concept whose only exam passed yesterday with its final refresh unanswered: a ladder deck read
     *  re-plans it (`src/lib/concepts/concept-schedule.ts › realignPassedExams`: back to the ladder day, exam fields cleared). */
    async function passedExamConcept(userId: string) {
      const l = await prisma.conceptLecture.create({ data: { userId, uploadId: `legacy-${++seq}`, semester: 2, subjectMain: "Ökonometrie", title: "Regression", status: "ready" } });
      const E = TUE - 1;
      await prisma.exam.create({ data: { userId, semester: 2, subjectMain: "Ökonometrie", date: new Date(`${isoOfDay(E)}T00:00:00Z`) } });
      return prisma.concept.create({ data: { userId, lectureId: l.id, semester: 2, subjectMain: "Ökonometrie", handle: "K1", name: "Bestimmtheitsmaß", rank: "A", card: "{}", tracked: true,
        level: 5, cycle: 6, lastOutcome: "up", lastMastery: 85, lastGradedAt: at(E - 10), ladderDueDate: berlinDateOfDay(E + 40), nextReviewDate: berlinDateOfDay(E - 7),
        examKey: examKeyFor(2, "Ökonometrie", isoOfDay(E)), examRefreshDay: berlinDateOfDay(E - 7) } });
    }
    const dates = async (id: string) => {
      const c = await prisma.concept.findUniqueOrThrow({ where: { id } });
      return json([c.ladderDueDate, c.nextReviewDate, c.examKey, c.examRefreshDay, c.version]);
    };

    console.log("§1 the deck by engine");
    const ladder = await account("ladder", "ladder");
    const ladderConcept = await passedExamConcept(ladder);
    const ladderBefore = await dates(ladderConcept.id);
    const ld = await fetchConceptDeck(ladder, NOW);
    check("engine ladder: exactly a190c7e's deck keys, in order — no engine, no day", json(Object.keys(ld)) === json(LADDER_KEYS), json(Object.keys(ld)));
    const ladderAfter = await prisma.concept.findUniqueOrThrow({ where: { id: ladderConcept.id } });
    check("…its heals still run: the passed exam's unanswered pull returns to the ladder day (the counter-case below)",
      (await dates(ladderConcept.id)) !== ladderBefore && ladderAfter.nextReviewDate?.getTime() === ladderAfter.ladderDueDate?.getTime() && ladderAfter.examKey === null);
    const ungranted = await account("ungranted", "team", false);
    check("engine team without the grant resolves to ladder (v1 for him)", json(Object.keys(await fetchConceptDeck(ungranted, NOW))) === json(LADDER_KEYS));
    const team = await account("team", "team");
    const teamConcept = await passedExamConcept(team);
    const teamBefore = await dates(teamConcept.id);
    const td = await fetchConceptDeck(team, NOW);
    check("engine team: the ladder keys plus engine and day, the ladder fields empty",
      json(Object.keys(td)) === json([...LADDER_KEYS, "engine", "day"]) && td.engine === "team" && td.rounds.length === 0 && td.upcoming.length === 0 && td.gradedToday === 0
      && td.deferred === 0 && td.debt === 0 && td.backoff === 0 && td.unplacedExam.length === 0 && td.runningBatches.length === 0 && td.refillRunning === false);
    const plan = await fetchDayPlan(team, NOW);
    check("…day is fetchDayPlan's view; today and minutes are the day's", !!td.day && json(td.day) === json(plan.view) && td.today === plan.view?.day && td.minutes === plan.view?.plannedMin);
    check("…and no ladder write: his tracked ladder concept with a passed exam keeps both dates and its exam fields", (await dates(teamConcept.id)) === teamBefore, await dates(teamConcept.id));
    check("an explicit engine wins over the account's", (await fetchConceptDeck(ladder, NOW, "team")).engine === "team" && !("engine" in (await fetchConceptDeck(team, NOW, "ladder"))));

    console.log("§2 the day view");
    const u = await account("day", "team");
    const l1 = await lecture(u, "Varianz", { buildState: "building", createdAt: at(TUE - 5) });               // no run yet
    const l2 = await lecture(u, "Kovarianz", { createdAt: at(TUE - 4) });                                     // ready, its upload run still running
    await run(u, { id: l2.uploadId, jobId: l2.uploadId, status: "running" });
    const l3 = await lecture(u, "Median", { createdAt: at(TUE - 3) });                                        // ready, its run done
    await run(u, { id: l3.uploadId, jobId: l3.uploadId, status: "done", completedAt: at(TUE - 3, 12) });
    const l4 = await lecture(u, "Modus", { createdAt: at(TUE - 6) });                                         // its Nachbauen run parked
    await run(u, { kind: "import", periodKey: `import:${l4.id}`, status: "parked" });
    const l5 = await lecture(u, "Quantil", { buildRunId: "run-l5", createdAt: at(TUE - 2) });                 // its buildRunId queued
    await run(u, { id: "run-l5", status: "queued" });
    const l6 = await lecture(u, "Spannweite", { buildState: "facts", createdAt: at(TUE - 1) });
    const l7 = await lecture(u, "Schiefe", { buildState: "importing", createdAt: at(TUE - 7) });
    await lecture(u, "Lageparameter", { lane: "ladder", buildState: "building", createdAt: at(TUE - 8) });
    const l9 = await lecture(u, "Kurtosis", { buildState: "degraded", createdAt: at(TUE - 9) });              // stopped in its deep stage
    await run(u, { id: l9.uploadId, jobId: l9.uploadId, status: "cancelled", createdAt: at(TUE - 9) });
    const l10 = await lecture(u, "Varianzzerlegung", { createdAt: at(TUE - 11) });                           // stopped, then rebuilt: done
    await run(u, { id: l10.uploadId, jobId: l10.uploadId, status: "cancelled", createdAt: at(TUE - 11) });
    await run(u, { kind: "import", periodKey: `import:${l10.id}`, status: "done", createdAt: at(TUE - 2), completedAt: at(TUE - 2, 12) });
    const stranger = await account("stranger", "team");
    await lecture(stranger, "Fremd", { buildState: "building", createdAt: at(TUE - 10) });
    const building = await buildingLectureIds(u);
    check("buildingLectureIds: his team lectures building, facts or importing, or with an open build run (upload, buildRunId, Nachbauen) — or a stopped one while it is the newest, oldest first",
      json(building) === json([l9.id, l7.id, l4.id, l1.id, l2.id, l5.id, l6.id]), json(building));
    const v = (await fetchDayPlan(u, NOW)).view;
    check("„Im Bau“ = those lectures through lectureBuildView, in that order (no run yet: no view), incl. the ready one whose upload still runs and the stopped one („gestoppt“, „Fortsetzen“)",
      json(v?.building.map((b) => b.lectureId)) === json([l9.id, l4.id, l2.id, l5.id]) && v?.building.find((b) => b.lectureId === l2.id)?.state === "queued"
      && v?.building.find((b) => b.lectureId === l9.id)?.state === "stopped", json(v?.building.map((b) => b.lectureId)));
    check("…without the studied coverage (only the queue view carries it)", !!v && v.building.every((b) => !("studied" in b)));

    const c = await concept(u, l2.id, "Kovarianz");
    const quick = await item(u, l2.id, c.id, "reverse_cue"), chain = await item(u, l2.id, c.id, "chain");
    const attempt = (userId: string, itemId: string, data: Record<string, unknown>) => prisma.conceptAttempt.create({ data: { userId, itemId, clientAttemptId: `c${++seq}`, studyDay: TUE, ...data } });
    const p1 = await attempt(u, quick.id, { status: "pending", grader: "micro", gradeTaskId: "t-1", submittedAt: at(TUE, 9, 1) });
    const p2 = await attempt(u, quick.id, { status: "pending", grader: "micro", gradeTaskId: "t-2", submittedAt: at(TUE, 9, 3) });
    await attempt(u, chain.id, { status: "pending", grader: "deep", stepId: "s1", submittedAt: at(TUE, 9, 4) });           // waits for its chain: out
    const stepGraded = await attempt(u, chain.id, { status: "pending", grader: "deep", stepId: "s2", gradeTaskId: "t-3", submittedAt: at(TUE, 9, 5) });
    const appealed = await attempt(u, quick.id, { status: "graded", verdict: "wrong", appeal: "pending", submittedAt: at(TUE, 9, 2) });
    const u1 = await attempt(u, quick.id, { status: "ungraded", grader: "micro", submittedAt: at(TUE, 8) });
    const u2 = await attempt(u, quick.id, { status: "ungraded", grader: "micro", submittedAt: at(TUE, 8, 30) });
    await attempt(u, quick.id, { status: "pending", mode: "mock", submittedAt: at(TUE, 9, 6) });                           // a mock answer: never
    await attempt(stranger, quick.id, { status: "pending", grader: "micro", gradeTaskId: "t-9", submittedAt: at(TUE, 9, 7) }); // not his
    const d1 = (await fetchDayPlan(u, NOW)).view;
    check("pendingIds: his practice answers waiting for a grade or an appeal, newest first — no waiting chain step, no mock, nobody else's",
      json(d1?.pendingIds) === json([stepGraded.id, p2.id, appealed.id, p1.id]), json(d1?.pendingIds));
    check("ungradedIds newest first", json(d1?.ungradedIds) === json([u2.id, u1.id]), json(d1?.ungradedIds));
    check("pendingGrades leaves the waiting chain step and the appeal out (3); ungradedCount 2", d1?.pendingGrades === 3 && d1?.ungradedCount === 2, `${d1?.pendingGrades}/${d1?.ungradedCount}`);
    check("lectureCount: every team lecture of his (9; not the ladder one)", d1?.lectureCount === 9, String(d1?.lectureCount));
    for (let i = 0; i < 45; i++) await attempt(u, quick.id, { status: "ungraded", grader: "micro", submittedAt: at(TUE - 1, 9, i) });
    const d2 = (await fetchDayPlan(u, NOW)).view;
    check("ids capped at POLL_IDS_MAX (40), the newest kept; the count is not capped",
      POLL_IDS_MAX === 40 && d2?.ungradedIds.length === POLL_IDS_MAX && d2.ungradedIds[0] === u2.id && d2.ungradedCount === 47, `${d2?.ungradedIds.length}/${d2?.ungradedCount}`);

    console.log("§3 exam rows: the calibration");
    const cal = await account("calibration", "team");
    const cl = await lecture(cal, "Streuung", { createdAt: at(TUE - 20) });
    const cc = await concept(cal, cl.id, "Varianz");
    const fact = await prisma.conceptFact.create({ data: { userId: cal, conceptId: cc.id, lectureId: cl.id, moduleCode: "M5", handle: "F1", type: "definition", facet: "definition",
      tier: "T1", subject: "Varianz", text: "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert.", anchor: "mittlere quadrierte Abweichung", page: 3, status: "verified" } });
    await prisma.conceptMemory.create({ data: { userId: cal, conceptId: cc.id, lectureId: cl.id, ...MOD, unitKind: "fact", unitId: fact.id, tier: "T1", phase: "review", stability: 30, reps: 4,
      lastReviewAt: at(TUE - 2), lastForm: "reverse", lastCorrect: true, ladderDueDate: berlinDateOfDay(TUE + 30), nextReviewDate: berlinDateOfDay(TUE + 30) } });
    await prisma.exam.create({ data: { userId: cal, semester: 3, subjectMain: "Statistik II", label: "Klausur", date: berlinDateOfDay(TUE + 20) } });
    const cue = await item(cal, cl.id, cc.id, "reverse_cue"), sc = await item(cal, cl.id, cc.id, "single_choice");
    const K = CONCEPT_POLICY.memory.calibrationPriorReviews;
    const counted: Review[] = [];
    const review = (i: number) => {
      counted.push({ moduleCode: "3|Statistik II", context: "spaced", closed: false, predicted: 0.9, correct: i % 3 !== 0 });
      return { userId: cal, itemId: cue.id, clientAttemptId: `r${i}`, studyDay: TUE - 1, status: "graded", climbContext: "spaced", verdict: i % 3 !== 0 ? "correct" : "wrong", answerPayload: json({ predicted: 0.9 }) };
    };
    const row0 = (await fetchDayPlan(cal, NOW)).view?.exams[0];
    check("no review yet: factor 1, an estimate, 0 reviews so far", row0?.projection?.factor === 1 && row0.projection.estimate === true && row0.reviewsSoFar === 0, json(row0?.projection));
    await prisma.conceptAttempt.createMany({ data: Array.from({ length: K - 1 }, (_, i) => review(i)) });
    await prisma.conceptAttempt.createMany({ data: [
      ...Array.from({ length: 30 }, (_, i) => ({ userId: cal, itemId: sc.id, clientAttemptId: `sc${i}`, studyDay: TUE - 1, status: "graded", climbContext: "spaced", verdict: "correct", answerPayload: json({ predicted: 0.5 }) })),
      ...Array.from({ length: 10 }, (_, i) => ({ userId: cal, itemId: cue.id, clientAttemptId: `np${i}`, studyDay: TUE - 1, status: "graded", climbContext: "spaced", verdict: "correct", answerPayload: "{}" })),
      { userId: cal, itemId: cue.id, clientAttemptId: "in-session", studyDay: TUE - 1, status: "graded", climbContext: "in_session", verdict: "correct", answerPayload: json({ predicted: 0.9 }) },
    ] });
    const before = calibrationFactor(counted, CONCEPT_POLICY.memory).get("3|Statistik II");
    const row1 = (await fetchDayPlan(cal, NOW)).view?.exams[0];
    check(`${K - 1} counted reviews (single choice, no predicted recall, in-session: not counted): still „Schätzung“, the factor calibrationFactor's`,
      !!before && before.estimate && row1?.projection?.estimate === true && row1.projection.factor === before.factor && before.factor < 1, `${row1?.projection?.factor} vs ${before?.factor}`);
    check("reviewsSoFar counts every graded spaced practice answer of the module", row1?.reviewsSoFar === K - 1 + 40, String(row1?.reviewsSoFar));
    await prisma.conceptAttempt.create({ data: review(K - 1) });
    const full = calibrationFactor(counted, CONCEPT_POLICY.memory).get("3|Statistik II");
    const row2 = (await fetchDayPlan(cal, NOW)).view?.exams[0];
    check(`${K} counted reviews (memory.calibrationPriorReviews): no longer an estimate, the factor calibrationFactor's`,
      !!full && !full.estimate && row2?.projection?.estimate === false && row2.projection.factor === full.factor, `${row2?.projection?.factor} vs ${full?.factor}`);
    check("the projection is scaled by the factor (he recalls less than the dial predicted)", (row2?.projection?.high ?? 1) < (row0?.projection?.high ?? 0), `${row0?.projection?.high} → ${row2?.projection?.high}`);

    console.log("§4 the report note");
    const note = "Die Formel teilt durch n − 1, die Folie durch n. ".repeat(20).slice(0, 600);
    const reported = await reportItem(u, quick.id, { reason: "other", note: `  ${note}  ` }, NOW);
    const flag = await prisma.conceptItemFlag.findFirst({ where: { userId: u, itemId: quick.id } });
    check("a 600-character note is kept as its first 500 (the report menu's maxLength), trimmed",
      reported.ok && note.length === 600 && flag?.note.length === 500 && flag.note === note.trim().slice(0, 500), String(flag?.note.length));

    console.log("§5 text pins");
    const queueRoute = fs.readFileSync(new URL("../src/app/api/concepts/queue/route.ts", import.meta.url), "utf8");
    const gateAt = (needle: string) => queueRoute.indexOf(needle);
    check("queue route: force-dynamic; the gate answers 401 → 403 (grant) → 409 {error:\"engine\"}, in that order",
      queueRoute.startsWith('export const dynamic = "force-dynamic";') && gateAt("{ status: 401 }") > 0 && gateAt("{ status: 401 }") < gateAt("!access.concepts")
      && gateAt("!access.concepts") < gateAt("{ status: 403 }") && gateAt("{ status: 403 }") < gateAt('access.conceptEngine !== "team"')
      && gateAt('access.conceptEngine !== "team"') < gateAt('{ error: "engine" }, { status: 409 }'));
    const getBody = queueRoute.slice(gateAt("export async function GET"), gateAt("export async function POST"));
    const postBody = queueRoute.slice(gateAt("export async function POST"));
    check("…GET reads ?lecture, kicks a stale drainer after the response (kickIfStale in after()), never starts one",
      /searchParams\.get\("lecture"\)/.test(getBody) && /after\(async \(\) => \{\s*try \{\s*await kickIfStale\(g\.userId, origin\)/.test(getBody) && !getBody.includes("startDrainIfIdle"));
    check("…POST validates the body (400), answers controlQueue's refusal, kicks only when it says so (resume, in after())",
      /queueControlRequestOf\(await req\.json\(\)\.catch\(\(\) => null\)\)/.test(postBody) && postBody.includes("{ status: 400 }") && postBody.includes("{ status: res.status }")
      && /if \(res\.kick\) \{[\s\S]*after\(async \(\) => \{\s*try \{\s*await startDrainIfIdle\(g\.userId, "resume", origin\)/.test(postBody) && !postBody.includes("kickIfStale"));
    check("…private, no-store; errors logged as [concepts/queue]", queueRoute.includes('{ "Cache-Control": "private, no-store" }') && (queueRoute.match(/console\.error\("\[concepts\/queue\] /g) ?? []).length === 4);
    check("…POST answers the full list and `removed`, controlQueue's (the desk's „nichts gespeichert“ reads it)",
      postBody.includes("const body: QueueControlResponse = { ...res.view, removed: res.removed };") && postBody.includes("return NextResponse.json(body, { headers: NO_STORE });"));
    const tapRoute = fs.readFileSync(new URL("../src/app/api/concepts/attempts/[id]/route.ts", import.meta.url), "utf8");
    check("tap route: the reply names the Runde its queue is (`rundeId`), so another open Runde's queue never moves the one on screen",
      tapRoute.includes("const body: TapResponse = { attempt: res.attempt, queue: res.queue, appended: res.appended, rundeId: res.rundeId };"));
    const attemptsRoute = fs.readFileSync(new URL("../src/app/api/concepts/attempts/route.ts", import.meta.url), "utf8");
    check("attempts route: the id cap is study-views' POLL_IDS_MAX, one home", attemptsRoute.includes('import { POLL_IDS_MAX } from "@/lib/concepts/study-views";')
      && attemptsRoute.includes("ids.length > POLL_IDS_MAX") && !/\b40\b/.test(attemptsRoute.replace(/\/\*[\s\S]*?\*\//g, "")));
    const sourceRoute = fs.readFileSync(new URL("../src/app/api/concepts/source/[id]/route.ts", import.meta.url), "utf8");
    check("source route: ?source= is served from his lecture's upload only (userId and uploadId in the query), else 404; its failures answer fixed texts",
      /const sourceId = req\.nextUrl\.searchParams\.get\("source"\);\s*if \(sourceId\) \{\s*return await serveSource\(userId, id, sourceId\)\.catch\(/.test(sourceRoute)
      && /return new Response\("Original-Material konnte nicht geladen werden\.", \{ status: 500 \}\);/.test(sourceRoute)
      && /await downloadFile\(source\.archiveUrl\)\.catch\(/.test(sourceRoute) && !sourceRoute.slice(sourceRoute.indexOf("async function serveSource")).includes("err.message")
      && /conceptLecture\.findFirst\(\{ where: \{ id: lectureId, userId \}/.test(sourceRoute)
      && /conceptSource\.findFirst\(\{ where: \{ id: sourceId, userId, uploadId: lecture\.uploadId \}/.test(sourceRoute)
      && /if \(!source\?\.archiveUrl\) \{\s*return new Response\("Kein Original-Material vorhanden\.", \{ status: 404 \}\)/.test(sourceRoute));
    check("…inline by format (pdf, docx), private no-store; without the parameter the lecture's own material as before",
      sourceRoute.includes('["pdf", { type: "application/pdf", ext: "pdf" }]') && sourceRoute.includes('"application/vnd.openxmlformats-officedocument.wordprocessingml.document"')
      && sourceRoute.includes("inline; filename=\"${safeName}.${format.ext}\"") && sourceRoute.includes("JSON.parse(lecture.sourceMaterialContent).fileUrl"));
    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptui step-0 and route checks passed.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
