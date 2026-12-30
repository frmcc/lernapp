// @suite conceptadopt
/**
 * Konzept-Lernen P11 — his ladder rows under engine "team" (concept-adopt.ts, the P11 edits of concept-slots.ts and
 * team-grade-reducers.ts) on a throwaway SQLite; statistics, no model call; each pin with its counter-case.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "M3 Statistik";
const NOW = new Date("2026-10-14T08:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
/** The Concept columns adoption writes; every other one (the ladder's, `version` too) stays. */
const WRITES = ["kern", "depthFull", "cardKind", "moduleCode", "depth", "depthPasses", "depthLastPassAt", "depthLastDeepAt", "depthRoute", "depthRoutePartnerId", "depthRouteAt",
  "depthLastForm", "dialsAdoptedAt", "updatedAt"];
const omit = (rows: object[], skip: readonly string[] = []) => js(rows.map((r) => Object.entries(r).filter(([k]) => !skip.includes(k))));
const WORKED = "t = (x̄ − μ) / (s / √n) = 2,5";
const REPLY = (quote: string) => `===ASSESSMENT_START===\nQ: Q1\nE1: present | "${quote}"\nE2: absent\nRECALL: 1\nOP: pass\nMASTERY: 85\nFEEDBACK:\n- Gut.\n===ASSESSMENT_END===`;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-adopt-test-"));
  try {
    const dbUrl = `file:${path.join(dir, "adopt.db")}`;
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl;   // before src/lib/db.ts loads
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nall checks passed");
}

async function run() {
  const { prisma: db } = await import("../src/lib/db");
  const ad = await import("../src/lib/concepts/concept-adopt");
  const { slotStates, currentCycleRows, collectDebtSlots } = await import("../src/lib/concepts/concept-slots");
  const { cardKindOfLegacy } = await import("../src/lib/concepts/concept-facts");
  const { seedDepthFromStufe } = await import("../src/lib/concepts/concept-depth");
  const { depthTargetFor } = await import("../src/lib/concepts/concept-item-contract");
  const { replayUnit } = await import("../src/lib/concepts/concept-memory-replay");
  const { studyDayNumber: studyDay, berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const { CONCEPT_POLICY: P } = await import("../src/lib/concepts/concept-policy");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
  const { readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { readRun } = await import("../src/lib/concepts/concept-team-runs");
  const { deepIO } = await import("../src/lib/grading/team-grade-io");
  const { deepReducer } = await import("../src/lib/team/team-grade-reducers");
  type CycleRow = import("../src/lib/concepts/concept-slots").CycleRow;
  type X = Record<string, unknown>;
  const TODAY = studyDay(NOW), at = (d: number) => berlinDateOfDay(TODAY + d);
  const dayStart = (day: number | null) => ms(day === null ? null : berlinDateOfDay(day));

  console.log("§1 pure rules");
  const DIAL: X = { Method: "Method", Theory: "Theory", Finding: "Study", Example: "Construct", "": "Definition" };
  check("legacyDialKind: a worked-example method stays Method", Object.entries(DIAL).every(([k, want]) => ad.legacyDialKind(k, WORKED) === want)
    && cardKindOfLegacy("Method", WORKED) === "Procedure");
  const FORMS: X = { recall: "explain", explanation: "explain", comparison: "contrast", differentiation: "contrast", vignette: "vignette", application: "vignette",
    transfer: "transfer", synthesis: "transfer", integration: "transfer", critique: "critique", constructor: "explain", "": "explain" };
  check("twinFormOf: the operation table; relearn → worked_contrast", Object.entries(FORMS).every(([op, f]) => ad.twinFormOf({ kind: "normal", operation: op || null }) === f)
    && ["transfer", null].every((operation) => ad.twinFormOf({ kind: "relearn", operation }) === "worked_contrast"));
  const el = (n: number, text: string) => ({ id: `E${n}`, text, factIds: [], core: true, kind: "legacy" });
  check("twinElementsOf: a core legacy element per line, none for bad input", js(ad.twinElementsOf(js(["Abweichungsquadrate", " ", " ihre Wurzel "])))
    === js([el(1, "Abweichungsquadrate"), el(2, "ihre Wurzel")]) && ["", "[Median", "[]", "\"Median\"", "{\"a\":1}", "[3]"].every((e) => !ad.twinElementsOf(e).length));
  const row = (rev: number, status: string) => ({ id: `q${rev}`, slot: 1, rev, status }) as CycleRow;
  const st = (status: string) => slotStates(2, [row(0, "void"), row(1, status)]);
  check("slotStates: migrated, void are debt (rev latest + 1); open, grading, graded not", st("migrated")[0].debt && st("migrated")[0].nextRev === 2
    && st("migrated")[1].debt && ["open", "grading", "graded"].every((s) => !st(s)[0].debt && st(s)[0].nextRev === 2) && st("void")[0].debt);

  const card = (definition: string, workedExample = "", partners?: string[]) => js({ v: 1, definition, evidence: ["Folie 4"], workedExample, plans: [], ...(partners ? { partners } : {}) });
  const userOf = async (tag: string, engine = "team") => {
    const { id } = await db.user.create({ data: { email: `${tag}@example.test` } });
    await db.appConfig.create({ data: { userId: id, conceptsOverride: true, conceptEngine: engine } });
    return id;
  };
  const lecture = (userId: string, uploadId: string, title: string, lane = "ladder") =>
    db.conceptLecture.create({ data: { userId, uploadId, semester: 1, subjectMain: SUBJ, title, status: "ready", lane } });
  let seq = 0;
  const concept = (userId: string, l: { id: string }, name: string, x: X = {}) => db.concept.create({
    data: { userId, lectureId: l.id, semester: 1, subjectMain: SUBJ, handle: `K${++seq}`, name, rank: "A", kind: "Definition", card: card(name), tracked: true, level: 2,
      lastGradedAt: ago(3), ladderDueDate: at(4), nextReviewDate: at(4), ...x },
  });
  type C = { id: string; lectureId: string };
  const untracked = { rank: "B", tracked: false, trackedReason: null };
  const question = (userId: string, c: C, x: X = {}) => db.conceptQuestion.create({
    data: { userId, conceptId: c.id, lectureId: c.lectureId, cycle: 1, level: 2, operation: "explanation", text: `Erkläre ${c.id.slice(-6)} an Daten.`,
      expected: js(["die Definition", "ein Beispiel"]), ...x },
  });
  const now = (id: string) => db.concept.findUniqueOrThrow({ where: { id } });
  const byId = { orderBy: { id: "asc" as const } };
  const dump = async (userId: string) => [omit(await db.concept.findMany({ where: { userId }, ...byId }), WRITES),
    omit(await db.conceptLecture.findMany({ where: { userId }, ...byId }), ["moduleCode", "updatedAt"]), omit(await db.conceptQuestion.findMany({ where: { userId }, ...byId }))].join();

  console.log("§2 adoption");
  const A = await userOf("ada");
  const la = await lecture(A, "up-ada", "Streuung"), lb = await lecture(A, "up-ada", "Regression");
  const a1 = await concept(A, la, "Varianz", { level: 1, lastGradedAt: null, ladderDueDate: at(0), nextReviewDate: at(0) });
  const a2 = await concept(A, lb, "Regression zur Mitte", { kind: "Theory", cycleSize: 2, nextReviewDate: at(2) });   // an exam pull
  const a3 = await concept(A, la, "Stichprobenfehler", { kind: "Study", level: 3, phase: "relearn", lapseCount: 2, lastGradedAt: ago(1), ladderDueDate: at(1), nextReviewDate: at(1) });
  const a4 = await concept(A, la, "t-Test", { kind: "Method", card: card("t-Test", WORKED), level: 5, maintenance: 1, cycleSize: 2, lastGradedAt: ago(30), ladderDueDate: at(150) });
  const others = [await concept(A, la, "Konfidenzintervall", { ...untracked, ladderDueDate: null, nextReviewDate: null }), await concept(A, la, "Effektstärke", { trackedReason: "muted" }),
    await concept(A, lb, "Standardfehler", { mergedIntoId: a2.id }), await concept(A, la, "Teststärke", { lane: "team" }), await concept(A, la, "Median", { cardKind: "Construct", dialsAdoptedAt: ago(10) })];
  const a10 = await concept(A, la, "Spannweite", { kind: "Theory", cardKind: "Clinical" }), a11 = await concept(A, lb, "Korrelation", { nextReviewDate: null });
  const a12 = await concept(A, lb, "Kovarianz");
  await concept(A, la, "Varianz (Wiederholung)", { ...untracked, rank: "C", sameAsId: a1.id, rankBeforeSameAs: "A" });
  const maint = { level: 5, kind: "maintenance" };
  const untwinned = [await question(A, a1, { level: 1, kind: "first", status: "grading", claimJobId: "batch-1" }), await question(A, a2, { slot: 2, expected: "" }),
    await question(A, a4, { ...maint, slot: 2, operation: "synthesis", status: "void" }), await question(A, others[0]), await question(A, others[4])];
  const q2 = await question(A, a2, { operation: "comparison" }), q3 = await question(A, a3, { level: 3, kind: "relearn", operation: "application" });
  const q4 = await question(A, a4, { ...maint, operation: "transfer" }), q4b = await question(A, a4, { ...maint, slot: 2, rev: 1, operation: "critique" });
  const q10 = await question(A, a10), q11 = await question(A, a11, { operation: "differentiation" });
  const q12 = await question(A, a12, { operation: "vignette", expected: js(["die gemeinsame Streuung zweier Variablen", "das Vorzeichen zeigt die Richtung"]) });
  const before = await dump(A);
  const first = await ad.adoptLegacyConcepts(A, NOW);
  const adopted = [a1, a2, a3, a4, a10, a11, a12];
  check("adopts the 7 tracked ladder concepts: 7 core rows", first.adopted === 7 && first.cores === 7);
  const coreOf = (id: string) => db.conceptMemory.findFirst({ where: { unitKind: "core", unitId: id } });
  const cores = await Promise.all(adopted.map((c) => coreOf(c.id))), xs = await Promise.all(adopted.map((c) => now(c.id)));
  const states = cores.slice(0, 4).map((r) => r && [r.phase, r.stability, r.reps, r.lapses, r.lastCorrect]);
  check("seeds: Stufe 1 never graded new, 2, 3 relearn, 5 maintained", js(states) === js([["new", 1, 0, 0, null], ["review", 3, 1, 0, true], ["relearn", 1.8, 2, 2, false],
    ["review", 180, 5, 0, true]]), states);
  check("both instants exact (null kept), last review = lastGradedAt, T1", adopted.every((c, i) => {
    const r = cores[i];
    return !!r && ms(r.ladderDueDate) === ms(c.ladderDueDate) && ms(r.nextReviewDate) === ms(c.nextReviewDate) && ms(r.lastReviewAt) === ms(c.lastGradedAt) && r.tier === "T1"
      && r.examId === null && r.lastSource === null && !r.highConfError && !r.sweepOnly && r.moduleCode === "M3";
  }) && cores[5]?.nextReviewDate === null && cores[0]?.lastReviewAt === null);
  const replays = await Promise.all(adopted.map(async (c) => (await replayUnit(A, "core", c.id, [], NOW)).outcome));
  check("core = seedCoreFromLadder: replayUnit(core, []) → unchanged", replays.every((o) => o === "unchanged"), replays);
  check("depth = seedDepthFromStufe as day starts; Kern, module code, no depthFull", adopted.every((c, i) => {
    const x = xs[i], last = c.lastGradedAt ? studyDay(c.lastGradedAt) : null;
    const d = seedDepthFromStufe(c.level, c.phase === "relearn" ? "relearn" : "review", c.maintenance, depthTargetFor(x.cardKind as "Theory", false, P.depth), last);
    return x.depth === d.depth && x.depthPasses === d.passes && ms(x.depthLastPassAt) === dayStart(d.lastPassDay) && ms(x.depthLastDeepAt) === dayStart(last) && x.depthRoute === null
      && x.depthRouteAt === null && x.depthLastForm === null && x.kern && !x.depthFull && ms(x.dialsAdoptedAt) === ms(NOW) && x.moduleCode === "M3";
  }) && xs[3].depth === 3 && xs[3].depthPasses === 1 && xs[2].depthPasses === 0);
  const kinds = xs.map((x) => x.cardKind).join();
  check("cardKind only where null; Method never Procedure", kinds === "Definition,Theory,Study,Method,Clinical,Definition,Definition", kinds);
  const rest = await Promise.all(others.map((c) => now(c.id)));
  check("untracked, muted, merged, lane-team, adopted: untouched", rest.every((x, i) => !x.kern && x.depth === 0 && ms(x.dialsAdoptedAt) === ms(others[i].dialsAdoptedAt)
    && x.cardKind === others[i].cardKind) && (await db.conceptMemory.count({ where: { unitId: { in: rest.map((x) => x.id) } } })) === 0);
  check("a second call: {0, 0}", js(await ad.adoptLegacyConcepts(A, NOW)) === js({ adopted: 0, cores: 0 }));
  const [t1, t2] = await Promise.all([ad.ensureLegacyTwins(A, NOW), ad.ensureLegacyTwins(A, NOW)]);
  const proposed = await ad.proposeLegacySameAs(A), retiredRows = await ad.transitionMemberRows(A);
  check("ladder columns, version, lectures, questions unchanged by the four heals", (await dump(A)) === before && proposed === 1 && retiredRows === null);

  console.log("§2b depthFull, concurrency");
  const B = await userOf("ben"), lb1 = await lecture(B, "up-ben", "Regression"), lb2 = await lecture(B, "up-ben", "Stichproben");
  await concept(B, lb1, "Varianz", { handle: "K2", level: 4 });
  const b10 = await concept(B, lb2, "Stichprobenfehler", { handle: "K10", kind: "Study", level: 4 }), b9 = await concept(B, lb1, "Regression zur Mitte", { handle: "K9", kind: "Theory", level: 4 });
  const ONE = { ...P, depth: { ...P.depth, fullPerLecture: 1 } };
  const [p1, p2] = await Promise.all([ad.adoptLegacyConcepts(B, NOW, ONE), ad.adoptLegacyConcepts(B, NOW, ONE)]);
  check("two concurrent adoptions: one core row each, adopted once", p1.adopted + p2.adopted === 3 && p1.cores + p2.cores === 3
    && (await db.conceptMemory.count({ where: { userId: B } })) === 3);
  const b1 = await concept(B, lb1, "Determinationskoeffizient", { handle: "K1", kind: "Theory" });
  await ad.adoptLegacyConcepts(B, NOW, ONE);
  const [x9, x10, x1] = await Promise.all([b9, b10, b1].map((c) => now(c.id)));
  check("fullPerLecture 1: first full KIND by handle number (K9) targets 4, once", x9.depthFull && x9.depth === 4 && x9.depthPasses === 0
    && !x10.depthFull && x10.depth === 3 && x10.depthPasses === 1 && !x1.depthFull);

  console.log("§3 twins");
  const heal = () => ad.ensureLegacyTwins(A, NOW), mig = (attemptId: string) => ad.migrateTwinQuestion(A, attemptId);
  const twinsOf = (q: { id: string }) => db.conceptItem.findMany({ where: { legacyQuestionId: q.id } });
  const twinOk = async ([q, c, form, depth, cardKind]: readonly [typeof q2, C, string, number, string]) => {
    const [t, ...more] = await twinsOf(q);
    const want: X = { dedupeKey: `${ad.LEGACY_TWIN_PREFIX}${q.id}`, family: "deep", lane: "depth", gradingMode: "legacy", status: "live", authorRole: "legacy", holdout: false, depth, form,
      operation: q.operation, text: q.text, cardKind, moduleCode: "M3", conceptId: c.id, lectureId: c.lectureId, semester: 1, subjectMain: SUBJ, payload: "{}", cardRev: null, runId: null,
      examFormat: null, secret: js({ family: "deep", elements: ad.twinElementsOf(q.expected), ruleOut: null }),
      targets: js({ facts: [], sets: [], cores: [c.id], procedures: [], edges: [], primary: { kind: "core", id: c.id } }) };
    return !more.length && !!t && Object.entries(want).every(([k, v]) => (t as X)[k] === v);
  };
  check("two concurrent heals: one twin per question; no EXPECTED skipped", t1.created + t2.created === 7 && t1.skipped === 1 && t2.skipped === 1
    && (await db.conceptItem.count({ where: { userId: A } })) === 7);
  const shapes = await Promise.all(([[q2, a2, "contrast", 2, "Theory"], [q3, a3, "worked_contrast", 3, "Study"], [q4, a4, "transfer", 4, "Method"], [q4b, a4, "critique", 4, "Method"],
    [q10, a10, "explain", 2, "Clinical"], [q11, a11, "contrast", 2, "Definition"], [q12, a12, "vignette", 2, "Definition"]] as const).map(twinOk));
  check("each twin: form, depth min(Stufe, 4), elements; a cycle of 2 → two", shapes.every(Boolean), shapes);
  check("none while grading (adopted), old void rev, untracked, no core row",
    (await db.conceptItem.count({ where: { legacyQuestionId: { in: untwinned.map((q) => q.id) } } })) === 0);

  console.log("§4 migration");
  const tw = async (q: { id: string }) => (await twinsOf(q))[0];
  const [T2, T3, T4b, T12] = [await tw(q2), await tw(q3), await tw(q4b), await tw(q12)];
  const plain = await db.conceptItem.create({ data: { ...T12, id: undefined, dedupeKey: "d:kov", legacyQuestionId: null, authorRole: null } });
  let cid = 0;
  const answer = (itemId: string, status: string) => db.conceptAttempt.create({ data: { userId: A, itemId, clientAttemptId: `c${++cid}`, studyDay: TODAY, status } });
  const statusOf = async (q: { id: string }) => (await db.conceptQuestion.findUniqueOrThrow({ where: { id: q.id } })).status;
  const held = await Promise.all(["pending", "ungraded", "void"].map(async (s) => mig((await answer(T3.id, s)).id)));
  check("pending, ungraded, void twin answers: false", held.every((x) => !x) && (await statusOf(q3)) === "open");
  check("… a graded answer to a non-twin: false", !(await mig((await answer(plain.id, "graded")).id)));
  const ids = [T2.id, T12.id, plain.id];
  const runde = await db.conceptRunde.create({ data: { userId: A, key: "r-hook", semester: 1, subjectMain: SUBJ, studyDay: TODAY, startedAt: NOW, queue: js(ids),
    items: js(ids.map((itemId) => ({ itemId }))) } });
  const gradeDeep = async (itemId: string) => {
    const res = await recordAttempt(A, runde.id, { itemId, clientAttemptId: `h${++cid}`, confidence: "sure", guessed: false, dontKnow: false, answerMs: 60_000,
      text: "Die Kovarianz beschreibt die gemeinsame Streuung zweier Variablen." }, NOW);
    if (!res.ok) throw new Error(`refused: ${res.error}`);
    const id = res.response.attempt.id, row = await db.conceptTask.findFirstOrThrow({ where: { userId: A, key: `gr:${id}` } });
    const task = (await readTask(row.id))!, run = (await readRun(row.runId))!;
    const reduce = () => deepReducer.reduce({ userId: A, language: "german", now: NOW, run, served: null, taskId: task.id, warn: () => {} }, task as never,
      deepIO.parse(REPLY("die gemeinsame Streuung zweier Variablen"), task as never).value as never);
    await reduce();
    return { id, reduce, status: (await db.conceptAttempt.findUniqueOrThrow({ where: { id } })).status };
  };
  const engine = (conceptEngine: string) => db.appConfig.update({ where: { userId: A }, data: { conceptEngine } });
  await engine("ladder");
  const g2 = await gradeDeep(T2.id), open2 = await statusOf(q2), g4 = await answer(T4b.id, "graded");
  check("under ladder: graded twin answers (reducer, direct) leave it open", g2.status === "graded" && open2 === "open"
    && !(await mig(g4.id)) && (await statusOf(q4b)) === "open");
  await engine("team");
  await g2.reduce();
  check("the deep reducer's re-run under team migrates it, once", (await statusOf(q2)) === "migrated" && !(await mig(g2.id)));
  const healed = await heal(), spent = await db.conceptItem.findMany({ where: { id: { in: [T2.id, T4b.id] } } });
  check("the next heal migrates the other, retires both, no reason", healed.migrated === 1 && healed.retired === 2 && healed.created === 0
    && (await statusOf(q4b)) === "migrated" && spent.every((t) => t.status === "retired" && t.rejectReason === null));
  const a2slots = slotStates(2, (await currentCycleRows(A, [{ id: a2.id, cycle: 1 }])).get(a2.id) ?? []);
  check("the migrated slot is ladder debt (rev 1 next)", a2slots[0].debt && a2slots[0].nextRev === 1 && !a2slots[1].debt);
  const questions = async () => omit(await db.conceptQuestion.findMany({ where: { userId: A }, ...byId }));
  const qBefore = await questions(), plainGrade = await gradeDeep(plain.id);
  check("deep reducer, a plain deep item: no question changes", plainGrade.status === "graded" && (await questions()) === qBefore);
  const hook = await gradeDeep(T12.id);
  check("… a twin under team: migrated; the next heal retires it", hook.status === "graded" && (await statusOf(q12)) === "migrated"
    && (await heal()).retired === 1 && (await tw(q12)).status === "retired");

  console.log("§5 retirement");
  await db.conceptQuestion.update({ where: { id: q10.id }, data: { status: "graded", gradedAt: NOW } });
  await db.conceptQuestion.update({ where: { id: q4.id }, data: { status: "void" } });
  const q4r1 = await question(A, a4, { ...maint, rev: 1, operation: "vignette" });
  await db.concept.update({ where: { id: a3.id }, data: { tracked: false } });
  await db.concept.update({ where: { id: a11.id }, data: { trackedReason: "muted" } });
  const doomed = [T3.id, (await tw(q4)).id, (await tw(q10)).id, (await tw(q11)).id];
  const ret = await heal(), gone = await db.conceptItem.findMany({ where: { id: { in: doomed } } });
  check("graded by the ladder, voided, untracked, muted: retired, no reason", ret.retired === 4 && gone.length === 4
    && gone.every((t) => t.status === "retired" && t.rejectReason === null));
  check("… the void slot's rev 1 gets a twin, the only live one", ret.created === 1 && (await twinOk([q4r1, a4, "vignette", 4, "Method"]))
    && (await db.conceptItem.count({ where: { userId: A, status: "live", legacyQuestionId: { not: null } } })) === 1);
  const idle = await heal();
  check("a further heal changes nothing", idle.created === 0 && idle.retired === 0 && idle.migrated === 0 && idle.revived === 0);

  console.log("§6 writer plan");
  const D = await userOf("dora", "ladder"), ld = await lecture(D, "up-dora", "Streuungsmaße");
  await concept(D, ld, "Varianz", { card: card("Varianz", "", ["K9"]) });
  await concept(D, ld, "Spannweite", untracked);
  const plan = async () => { const p = await collectDebtSlots(D, { now: NOW }); return js([p.slots, p.targets]); };
  const alone = await plan();
  const k9 = await concept(D, ld, "Interquartilsabstand", { ...untracked, handle: "K9", lane: "team" });
  const withTeam = await plan();
  await db.concept.update({ where: { id: k9.id }, data: { lane: "ladder" } });
  const withLadder = await plan();
  check("collectDebtSlots: a lane-team K9 changes no partner or ALSO candidate", withTeam === alone && alone.includes("Spannweite"));
  check("… a lane-ladder K9 would be both", withLadder !== alone && withLadder.includes("Interquartilsabstand"));

  console.log("§7 proposals");
  const E = await userOf("eli"), le = await lecture(E, "up-eli", "Lagemaße"), le2 = await lecture(E, "up-eli-2", "Lagemaße II");
  const o1 = await concept(E, le, "Median"), o2 = await concept(E, le, "Modus", { mergedIntoId: o1.id });
  const rep = (name: string, sameAsId: string, x: X = {}) => concept(E, le2, name, { ...untracked, rank: "C", sameAsId, rankBeforeSameAs: "A", ...x });
  const r1 = await rep("Median (Wiederholung)", o1.id);
  await rep("Modus (Wiederholung)", o2.id);
  await rep("Varianz (fremd)", a1.id);
  const r4 = await rep("Median, robust", o1.id);
  await rep("Median (dritte Folie)", o1.id, { mergedIntoId: o1.id });
  await db.conceptEdge.create({ data: { userId: E, fromId: o1.id, toId: r4.id, type: "SAME_AS", basis: "name", status: "rejected", origin: "reader" } });
  const n1 = await ad.proposeLegacySameAs(E), edges = omit(await db.conceptEdge.findMany({ where: { userId: E }, ...byId }));
  const p = await db.conceptEdge.findMany({ where: { userId: E, status: "proposed" } });
  check("one proposal repeat → original; none for merged or foreign", n1 === 1
    && p.length === 1 && p[0].fromId === r1.id && p[0].toId === o1.id && p[0].type === "SAME_AS" && p[0].origin === "legacy" && p[0].basis === "name");
  check("… a rejected reversed edge untouched", (await db.conceptEdge.count({ where: { userId: E, fromId: o1.id, toId: r4.id, status: "rejected", origin: "reader" } })) === 1);
  check("a second call creates none, changes no row", (await ad.proposeLegacySameAs(E)) === 0 && omit(await db.conceptEdge.findMany({ where: { userId: E }, ...byId })) === edges);

  console.log("§8 P9b member and set rows");
  const F = await userOf("fay");
  check("null without a fact set", (await ad.transitionMemberRows(F)) === null);
  const lf = await lecture(F, "up-fay", "Lagemaße", "team");
  const u = await concept(F, lf, "Lagemaße", { ...untracked, lane: "team", cardKind: "Definition" });
  const set = (handle: string, status: string) => db.conceptFactSet.create({ data: { userId: F, conceptId: u.id, lectureId: lf.id, handle, name: "Lagemaße", tier: "T1", size: 3, status } });
  const lage = await set("S1", "complete"), dropped = await set("S2", "dropped");
  const members = await Promise.all(["Median", "Modus", "Mittelwert"].map((value, i) => db.conceptFact.create({ data: { userId: F, conceptId: u.id, lectureId: lf.id, handle: `F${i + 1}`,
    type: "classification", facet: "subtypes", subject: "Lagemaße", value, keySlot: "value", text: `Lagemaße: ${value}`, anchor: value, page: 2, status: "verified", setId: lage.id } })));
  const mem = (unitKind: string, unitId: string, tier = "T1") => db.conceptMemory.create({ data: { userId: F, conceptId: u.id, lectureId: lf.id, semester: 1, subjectMain: SUBJ,
    unitKind, unitId, tier, phase: "review", stability: 3, reps: 2, lastReviewAt: ago(5), ladderDueDate: at(0), nextReviewDate: at(0) } });
  for (const m of members) await mem("fact", m.id);   // P9b: a row per member and per set
  await mem("set", lage.id);
  await mem("set", dropped.id, "T2");
  const task = await db.conceptTask.create({ data: { userId: F, key: "plan", role: "plan_night", priorityClass: 1, status: "running",
    run: { create: { userId: F, kind: "night", priorityClass: 1, callCap: 10 } } } });
  check("null while a task of his runs, nothing muted", (await ad.transitionMemberRows(F)) === null && (await db.conceptMemory.count({ where: { userId: F, muted: true } })) === 0);
  await db.conceptTask.update({ where: { id: task.id }, data: { status: "done" } });
  const planKeys = async () => { const p = (await fetchDayPlan(F, NOW, { view: false })).plan; return new Set([...p.planned, ...p.dropped].map((x) => x.key)); };
  const retiredKeys = [...members.map((m) => `fact:${m.id}`), `set:${dropped.id}`];
  const keysBefore = await planKeys();
  const rows = async () => db.conceptMemory.findMany({ where: { userId: F }, ...byId });
  const rowsBefore = await rows(), once = await ad.transitionMemberRows(F), rowsAfter = await rows();
  check("mutes bare member rows and the dropped set's row", once?.facts === 3 && once?.sets === 1
    && rowsAfter.filter((r) => r.muted).map((r) => `${r.unitKind}:${r.unitId}`).sort().join() === [...retiredKeys].sort().join(), once);
  check("… dates and tiers kept, the unit set's row unmuted", rowsAfter.every((r, i) => ms(r.ladderDueDate) === ms(rowsBefore[i].ladderDueDate)
    && ms(r.nextReviewDate) === ms(rowsBefore[i].nextReviewDate) && r.tier === rowsBefore[i].tier) && !rowsAfter.find((r) => r.unitId === lage.id)?.muted);
  const twice = await ad.transitionMemberRows(F);
  check("the next call {0, 0}, then null (remembered)", twice?.facts === 0 && twice?.sets === 0 && (await ad.transitionMemberRows(F)) === null);
  const keysAfter = await planKeys();
  check("fetchDayPlan: planned before, no muted row after", retiredKeys.some((k) => keysBefore.has(k)) && !retiredKeys.some((k) => keysAfter.has(k))
    && keysAfter.has(`set:${lage.id}`), [...keysBefore]);
}

main().catch((err) => { console.error(err); process.exit(1); });
