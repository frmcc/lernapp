// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — a mock's submit, result and settling on a database (`npm run test:conceptmock`):
 * `concept-mock-submit.ts › submitMock` (the latest answer per item counts, code grades signalled as climbContext "mock",
 * micro grades typed by family and deep grades with their 100 % audits in the mock's run, priority and stamps, a stopped run,
 * the cap of a long case mock, idempotent, a Runde closed before its steps), `› mockResultView` (provisional, settled, by
 * format, weak concepts, a regrade re-scores) and `› settleMocks` (landed grades signalled — window consumed, a miss lapses,
 * depth unchanged — stragglers, a sitting left open yesterday); the route: tests/test-concept-mock-4.ts. A throwaway SQLite,
 * no dotenv, no Turso, no model call (grades land as reducers write them); statistics only.
 */
// SECTIONS (grep "  // §"): §1 submit · §2 result and settling · §3 stragglers, closed early, yesterday · §4 runs and caps
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const SUBJ = "Statistik I";

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-6-test-"));
  const dbUrl = `file:${path.join(dir, "mock6.db")}`;
  try {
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
  console.log("\nconceptmock (tests/test-concept-mock-6.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { startMock } = await import("../src/lib/concepts/concept-mock-store");
  const { mockResultView, settleMocks, submitMock } = await import("../src/lib/concepts/concept-mock-submit");
  const { recordAttempt, landGrade } = await import("../src/lib/concepts/concept-attempts");
  const { optionOrder, letterOf } = await import("../src/lib/concepts/concept-item-views");
  const { gradingPriority } = await import("../src/lib/concepts/concept-team-periods");
  const { ensureRun } = await import("../src/lib/concepts/concept-team-runs");
  const { mockKey } = await import("../src/lib/concepts/concept-mocks");
  const { studyDayNumber, berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  type Req = import("../src/lib/concepts/study-views").AttemptRequest;

  const NOW = new Date("2026-11-10T09:00:00Z");   // Tuesday 10:00 Berlin
  const TODAY = studyDayNumber(NOW), E = TODAY + 6;   // the exam in 6 days: today lies in the window [E−10, E−2]
  const at = (min: number) => new Date(NOW.getTime() + min * 60_000);
  let seq = 0;
  const el = (text: string, factId: string) => [{ id: "E1", text, factIds: [factId], core: true, kind: "fact" }];
  /** An account, its exam, a lecture and an item factory: every item a holdout of the mock, on a unit with a review row. */
  const world = async (tag: string) => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team" } });
    const exam = await prisma.exam.create({ data: { userId, semester: 1, subjectMain: SUBJ, date: berlinDateOfDay(E) } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, semester: 1, subjectMain: SUBJ, title: "Streuung", lane: "team", moduleCode: "M7", createdAt: berlinDateOfDay(TODAY - 20) } });
    const base = { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", lectureId: lecture.id };
    const slots: { format: string; points: number; unitKind: string; unitId: string; itemId: string; fresh: boolean }[] = [];
    const memory = (conceptId: string, unitKind: string, unitId: string, x: Record<string, unknown> = {}) => prisma.conceptMemory.create({
      data: { ...base, conceptId, unitKind, unitId, tier: "T1", phase: "review", stability: 6, reps: 3, lastReviewAt: berlinDateOfDay(TODAY - 6), lastCorrect: true,
        ladderDueDate: berlinDateOfDay(TODAY + 4), nextReviewDate: berlinDateOfDay(TODAY + 4), ...x },
    });
    /** A unit (a fact, or a Kern core for `deep`) and its holdout item in `format`, worth `points`. */
    const add = async (name: string, family: string, format: string, points: number, secret: (factId: string) => object, x: Record<string, unknown> = {}, mem: Record<string, unknown> = {}) => {
      const deep = family === "deep";
      const c = await prisma.concept.create({ data: { ...base, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory", ...(deep ? { kern: true, depth: 3, depthPasses: 1 } : {}) } });
      const f = await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, moduleCode: "M7", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1",
        subject: name, value: `${name} (Wert)`, text: `${name}: Definition`, anchor: name, page: 2, status: "verified", verifiedBy: "pro" } });
      const unit = deep ? { kind: "core", id: c.id } : { kind: "fact", id: f.id };
      await memory(c.id, unit.kind, unit.id, mem);
      const item = await prisma.conceptItem.create({
        data: { ...base, conceptId: c.id, family, lane: deep ? "depth" : "breadth", depth: deep ? 3 : null, form: family === "forward_cue" ? "forward" : deep ? "vignette" : null,
          text: `Frage zu ${name}`, secret: js(secret(f.id)), targets: js({ facts: deep ? [] : [f.id], sets: [], cores: deep ? [c.id] : [], procedures: [], edges: [], primary: unit }),
          dedupeKey: `k${++seq}`, status: "holdout", holdout: true, examFormat: format, ...x },
      });
      slots.push({ format, points, unitKind: unit.kind, unitId: unit.id, itemId: item.id, fresh: false });
      return { c, f, item, unit };
    };
    const mock = async (minutes: number) => prisma.conceptMock.create({
      data: { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", examId: exam.id, plannedDay: berlinDateOfDay(TODAY), status: "ready", durationMin: minutes, blueprint: js({ durationMin: minutes, slots }) },
    });
    return { userId, exam, lecture, add, mock, slots };
  };
  const sc = (label: string) => (factId: string) => ({ family: "single_choice", factId, options: [
    { text: label, correct: true, source: "fact", candidateId: null, factIds: [factId], mutation: null, whyWrong: null },
    { text: `nicht ${label}`, correct: false, source: "mutation", candidateId: "m1", factIds: [factId], mutation: "number_shift", whyWrong: null }] });
  const deepSecret = (factId: string) => ({ family: "deep", elements: el("Vergleicht Mittelwerte mehrerer Gruppen", factId), ruleOut: null });
  const req = (itemId: string, x: Partial<Req> = {}): Req => ({ itemId, clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 40_000, ...x });
  const letter = (itemId: string, correct: boolean) => letterOf(correct ? 0 : 1, optionOrder(itemId, 1, 2)) ?? "-";
  const answer = async (userId: string, rundeId: string, r: Req, min: number) => {
    const res = await recordAttempt(userId, rundeId, r, at(min));
    if (!res.ok) throw new Error(`answer refused: ${res.error}`);
    return res.response.attempt;
  };
  const attemptRow = (id: string) => prisma.conceptAttempt.findUniqueOrThrow({ where: { id } });
  const memRow = (unitId: string) => prisma.conceptMemory.findFirstOrThrow({ where: { unitId } });
  const mockRow = (id: string) => prisma.conceptMock.findUniqueOrThrow({ where: { id } });
  const tasksOf = (userId: string) => prisma.conceptTask.findMany({ where: { userId }, include: { run: { select: { kind: true, periodKey: true, label: true, callCap: true } } } });
  const view = (v: unknown) => (v && typeof v === "object" && "ok" in v && (v as { ok: boolean }).ok ? (v as unknown as { view: { id: string; attempts: { state: string }[]; mockResult: Record<string, unknown> | null }; enqueued: boolean }) : null);

  // §1 submit
  console.log("§1 submit: the latest answer per item counts; code grades signalled; the rest to the mock's run");
  const S = await world("sitting");
  const sc1 = await S.add("Varianz", "single_choice", "sc", 10, sc("mittlere quadrierte Abweichung"));
  const sc2 = await S.add("Standardabweichung", "single_choice", "sc", 10, sc("Wurzel der Varianz"));
  const sc3 = await S.add("Spannweite", "single_choice", "sc", 10, sc("Maximum minus Minimum"));
  const st = await S.add("Median", "statement", "statement", 10, (f) => ({ family: "statement", verdict: "true", factId: f, mutation: null, correction: { text: "Median", factIds: [f] }, elements: el("Median", f) }));
  const rc = await S.add("Mittlere absolute Abweichung", "reverse_cue", "open_short", 10, (f) => ({ family: "reverse_cue", key: { label: "Mittlere absolute Abweichung", ownerId: f, slotType: "term",
    accept: [{ form: "Mittlere absolute Abweichung", origin: "key" }], pending: ["Durchschnittsabweichung"] } }), {}, { lapses: 2 });
  const fw = await S.add("Quartilsabstand", "forward_cue", "open_short", 10, (f) => ({ family: "forward_cue", elements: el("Abstand zwischen erstem und drittem Quartil", f) }));
  const ls = await S.add("Lagemaße", "set_recall", "open_short", 10, (f) => ({ family: "set_recall", ordered: false, members: [
    { label: "Mittelwert", accept: [{ form: "Mittelwert", origin: "key" }], position: 1, factId: f }, { label: "Modus", accept: [{ form: "Modus", origin: "key" }], position: 2, factId: null }] }));
  const dp = await S.add("Varianzanalyse", "deep", "case", 30, deepSecret);
  const sMock = await S.mock(40);
  const v0 = await startMock(S.userId, sMock.id, 65, NOW);
  const rid = (v0 as { id: string }).id;
  const depthBefore = js(await prisma.concept.findUniqueOrThrow({ where: { id: dp.c.id }, select: { depth: true, depthPasses: true, depthLastPassAt: true, depthLastDeepAt: true, depthRoute: true } }));
  const a1 = await answer(S.userId, rid, req(sc1.item.id, { choice: letter(sc1.item.id, true) }), 1);
  const a2early = await answer(S.userId, rid, req(sc2.item.id, { choice: letter(sc2.item.id, false) }), 2);
  const a2 = await answer(S.userId, rid, req(sc2.item.id, { choice: letter(sc2.item.id, true) }), 3);
  const aSt = await answer(S.userId, rid, req(st.item.id, { verdict: true, reason: "Er halbiert die geordnete Stichprobe." }), 4);
  const aRc = await answer(S.userId, rid, req(rc.item.id, { text: "Durchschnittsabweichung" }), 5);
  const aFw = await answer(S.userId, rid, req(fw.item.id, { text: "Der Abstand zwischen erstem und drittem Quartil." }), 6);
  const aLs = await answer(S.userId, rid, req(ls.item.id, { members: ["Mittelwert", "Modus"] }), 7);
  const aDp = await answer(S.userId, rid, req(dp.item.id, { text: "Die Varianzanalyse vergleicht Mittelwerte mehrerer Gruppen.", confidence: "sure" }), 8);
  check("before the submit every answer is sealed and nothing is signalled or enqueued", [a1, a2, aSt, aDp].every((a) => a.state === "sealed")
    && (await prisma.conceptAttempt.count({ where: { userId: S.userId, signalSentAt: { not: null } } })) === 0 && (await prisma.conceptTask.count({ where: { userId: S.userId } })) === 0);
  const sub = view(await submitMock(S.userId, rid, at(30)));
  const m1 = await mockRow(sMock.id);
  check("submitted: the Runde closed, the answers unsealed, the mock submitted (submittedAt), a grade enqueued", sub?.enqueued === true
    && (await prisma.conceptRunde.findUniqueOrThrow({ where: { id: rid } })).status === "submitted" && sub.view.attempts.every((a) => a.state !== "sealed")
    && m1.status === "submitted" && m1.submittedAt?.getTime() === at(30).getTime());
  check("two answers to one item: the latest counts, the earlier is void (never signalled)", (await attemptRow(a2early.id)).status === "void" && !(await attemptRow(a2early.id)).signalSentAt
    && !!(await attemptRow(a2.id)).signalSentAt);
  const f1 = await memRow(sc1.unit.id);
  check("a code grade signals as climbContext mock: lastSource mock, its exam's window in [E−10, E−2] consumed, no growth",
    (await attemptRow(a1.id)).climbContext === "mock" && f1.lastSource === "mock" && f1.windowDoneAt?.getTime() === berlinDateOfDay(TODAY).getTime() && f1.examId === S.exam.id
      && f1.stability === 6 && f1.reps === 3 && f1.phase === "review", { f1 });
  check("…no pending answer (a list the AI's too)", (await attemptRow(aLs.id)).status === "pending" && !(await attemptRow(aSt.id)).signalSentAt);
  const tasks = await tasksOf(S.userId);
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const typeOf = (id: string) => (JSON.parse(byKey.get(`gr:${id}`)?.input ?? "{}") as { type?: string }).type;
  check("micro grades typed by family: reason, term (a key), forward, list",
    typeOf(aSt.id) === "reason" && typeOf(aRc.id) === "term" && typeOf(aFw.id) === "forward" && typeOf(aLs.id) === "list" && [aSt, aRc, aFw].every((a) => byKey.get(`gr:${a.id}`)?.role === "grader_micro"));
  check("the deep answer: grader_deep and its audit after it (100 %); micro answers no audit", byKey.get(`gr:${aDp.id}`)?.role === "grader_deep"
    && byKey.get(`au:${aDp.id}`)?.role === "grader_audit" && byKey.get(`au:${aDp.id}`)?.deps === js([`gr:${aDp.id}`]) && !byKey.has(`au:${aSt.id}`) && tasks.length === 6);
  check("all in ONE run: kind mock, period mock:<id>, labelled „Probeklausur · Statistik I“", tasks.every((t) => t.run.kind === "mock" && t.run.periodKey === mockKey(sMock.id) && t.run.label === "Probeklausur · Statistik I"));
  const pri = (weak: boolean, kern: boolean, confidence: string | null) => gradingPriority({ examInDays: 6, weak, kern, confidence, role: "mock" });
  check("priority: the mock role, 6 days to its exam, a weak unit (2 lapses), Kern, „sicher“", byKey.get(`gr:${aSt.id}`)?.priority === pri(false, false, null) && pri(false, false, null) === 3420
    && byKey.get(`gr:${aRc.id}`)?.priority === pri(true, false, null) && byKey.get(`gr:${aDp.id}`)?.priority === pri(false, true, "sure"));
  const stamped = await Promise.all([aSt, aRc, aFw, aDp].map((a) => attemptRow(a.id)));
  check("each answer carries its run, grade task and priority", stamped.every((a) => a.runId === byKey.get(`gr:${a.id}`)?.runId && a.gradeTaskId === byKey.get(`gr:${a.id}`)?.id
    && a.priority === byKey.get(`gr:${a.id}`)?.priority && a.status === "pending"));
  const memV = (await memRow(sc1.unit.id)).version;
  const again = view(await submitMock(S.userId, rid, at(31)));
  check("a second submit: the steps again, nothing new, enqueued false", again?.enqueued === false && (await tasksOf(S.userId)).length === 6
    && (await memRow(sc1.unit.id)).version === memV && (await mockRow(sMock.id)).submittedAt?.getTime() === at(30).getTime());
  check("…and recordAttempt refuses a later answer (409)", !(await recordAttempt(S.userId, rid, req(sc3.item.id, { choice: letter(sc3.item.id, true) }), at(32))).ok);

  // §2 result and settling
  console.log("§2 the result: provisional, landed grades signalled by settleMocks, settled, re-scored");
  const r1 = sub?.view.mockResult as { provisional: boolean; openPending: number; score: number; predicted: number; byFormat: { format: string; pct: number | null }[]; weak: { conceptId: string; name: string }[] } | undefined;
  check("provisional while 5 answers are open; score so far 20, his forecast 65",
    r1?.provisional === true && r1.openPending === 5 && r1.score === 20 && r1.predicted === 65, r1);
  check("…by format: sc 67 % (an unanswered slot counts 0), the others still open (null)",
    js(r1?.byFormat) === js([{ format: "sc", pct: 67 }, { format: "statement", pct: null }, { format: "open_short", pct: null }, { format: "case", pct: null }]), r1?.byFormat);
  check("…weak: the unanswered Spannweite (its concept, by name)", js(r1?.weak) === js([{ conceptId: sc3.c.id, name: "Spannweite" }]));
  const T = at(90);
  await prisma.conceptAttempt.update({ where: { id: aSt.id }, data: { status: "graded", grader: "micro", verdict: "partial", gradedAt: T } });
  await prisma.conceptAttempt.update({ where: { id: aRc.id }, data: { status: "graded", grader: "micro", verdict: "wrong", gradedAt: T } });
  await prisma.conceptAttempt.update({ where: { id: aLs.id }, data: { status: "graded", grader: "micro", verdict: "correct", gradedAt: T } });
  await prisma.conceptAttempt.update({ where: { id: aFw.id }, data: { status: "ungraded" } });
  await prisma.conceptAttempt.update({ where: { id: aDp.id }, data: { status: "graded", grader: "deep", verdict: "pass", recall: 2, op: "pass", mastery: 80, gradedAt: T, audit: "pending" } });
  const landed = await Promise.all([aSt, aRc, aLs, aDp].map((a) => landGrade(S.userId, a.id)));
  check("landGrade signals no mock answer (practice only)", landed.every((l) => !l.signalled) && !(await attemptRow(aSt.id)).signalSentAt);
  const r2 = await mockResultView(S.userId, rid, at(91));
  check("one answer ungraded → still provisional (1 open), not settled", r2?.provisional === true && r2.openPending === 1 && (await mockRow(sMock.id)).status === "submitted");
  const s1 = await settleMocks(S.userId, at(92));
  const [fSt, fRc, core] = await Promise.all([memRow(st.unit.id), memRow(rc.unit.id), memRow(dp.unit.id)]);
  check("settleMocks signals the micro and deep grades landed (lastSource mock, window consumed)", s1.signalled === 4 && [fSt, fRc, core].every((r) => r.lastSource === "mock"
    && r.windowDoneAt?.getTime() === berlinDateOfDay(TODAY).getTime()), s1);
  check("…a miss lapses (relearn, lapses 2 → 3), a success never grows (stability 6), depth unchanged",
    fRc.phase === "relearn" && fRc.lapses === 3 && fSt.lastSource === "mock" && core.stability === 6 && core.reps === 3 && core.phase === "review" && js(await prisma.concept.findUniqueOrThrow({ where: { id: dp.c.id },
      select: { depth: true, depthPasses: true, depthLastPassAt: true, depthLastDeepAt: true, depthRoute: true } })) === depthBefore);
  await prisma.conceptAttempt.update({ where: { id: aFw.id }, data: { status: "graded", grader: "micro", verdict: "correct", gradedAt: at(120) } });
  const s2 = await settleMocks(S.userId, at(121));
  const m2 = await mockRow(sMock.id);
  check("the regraded answer lands: signalled, settled — graded, score 69 (a partial statement ½)",
    s2.signalled === 1 && s2.settled === 1 && m2.status === "graded" && m2.score === 69 && m2.gradedAt?.getTime() === at(121).getTime(), { s2, score: m2.score });
  const r3 = await mockResultView(S.userId, rid, at(122));
  check("…final: by format 67/50/67/80; weak = the unanswered slot and the wrong cue; forecast kept",
    r3?.provisional === false && r3.openPending === 0 && r3.score === 69 && r3.predicted === 65
      && js(r3.byFormat.map((b) => b.pct)) === js([67, 50, 67, 80]) && js(r3.weak.map((w) => w.name)) === js(["Spannweite", "Mittlere absolute Abweichung"]), r3);
  check("…reading it again writes nothing", (await mockRow(sMock.id)).version === m2.version);
  await prisma.conceptAttempt.update({ where: { id: aDp.id }, data: { mastery: 100, gradedAt: at(200) } });
  const r4 = await mockResultView(S.userId, rid, at(201));
  check("a later regrade re-scores: the case at 100 → 75", r4?.score === 75 && await mockRow(sMock.id).then((m) => m.score === 75 && m.gradedAt?.getTime() === at(201).getTime()));

  // §3 stragglers, closed early, yesterday
  console.log("§3 stragglers; a Runde closed before its steps; a sitting left open yesterday; refusals");
  const C = await world("straggler");
  const cf = await C.add("Quartilsabstand", "forward_cue", "open_short", 50, (f) => ({ family: "forward_cue", elements: el("Abstand der Quartile", f) }));
  const cr = await C.add("Mittlere absolute Abweichung", "reverse_cue", "open_short", 50, (f) => ({ family: "reverse_cue", key: { label: "Mittlere absolute Abweichung", ownerId: f, slotType: "term",
    accept: [{ form: "Mittlere absolute Abweichung", origin: "key" }], pending: ["Durchschnittsabweichung"] } }));
  const cMock = await C.mock(8);
  const crid = ((await startMock(C.userId, cMock.id, 50, NOW)) as { id: string }).id;
  const cfa = await answer(C.userId, crid, req(cf.item.id, { text: "Abstand der Quartile." }), 1);
  const cra = await answer(C.userId, crid, req(cr.item.id, { text: "Durchschnittsabweichung" }), 2);
  await submitMock(C.userId, crid, at(10));
  const mk = (itemId: string, when: Date, id: string) => prisma.conceptAttempt.create({ data: { id, userId: C.userId, itemId, clientAttemptId: id, rundeId: crid, mockId: cMock.id,
    studyDay: TODAY, mode: "mock", climbContext: "mock", answerText: "Abstand zwischen den Quartilen.", submittedAt: when, status: "pending", grader: "micro" } });
  await mk(cf.item.id, at(11), "late-forward");
  await mk(cr.item.id, at(0), "early-reverse");
  const s3 = await settleMocks(C.userId, at(12));
  const old = await prisma.conceptTask.findFirstOrThrow({ where: { userId: C.userId, key: `gr:${cfa.id}` } });
  check("an answer recorded after the submit's read is enqueued; the one it supersedes void, its grade cancelled",
    !!(await prisma.conceptTask.findFirst({ where: { userId: C.userId, key: "gr:late-forward" } })) && (await attemptRow("late-forward")).gradeTaskId !== null
      && (await attemptRow(cfa.id)).status === "void" && old.status === "cancelled", s3);
  check("…an earlier straggler is void at once; the counted reverse answer keeps its grade", (await attemptRow("early-reverse")).status === "void"
    && (await attemptRow(cra.id)).status === "pending" && s3.voided === 2 && s3.enqueued === 1);
  const B = await world("closed-early");
  const bf = await B.add("Quartilsabstand", "forward_cue", "open_short", 50, (f) => ({ family: "forward_cue", elements: el("Abstand der Quartile", f) }));
  const bs = await B.add("Varianz", "single_choice", "sc", 50, sc("mittlere quadrierte Abweichung"));
  const bMock = await B.mock(5);
  const brid = ((await startMock(B.userId, bMock.id, 50, NOW)) as { id: string }).id;
  const bfa = await answer(B.userId, brid, req(bf.item.id, { text: "Abstand der Quartile." }), 1);
  const bsa = await answer(B.userId, brid, req(bs.item.id, { choice: letter(bs.item.id, true) }), 2);
  await prisma.conceptRunde.update({ where: { id: brid }, data: { status: "submitted" } });
  const s4 = await settleMocks(B.userId, at(5));
  check("a Runde closed before its steps ran: settleMocks grades, signals and submits it",
    s4.enqueued === 1 && s4.signalled === 1 && !!(await attemptRow(bfa.id)).gradeTaskId && !!(await attemptRow(bsa.id)).signalSentAt && (await mockRow(bMock.id)).status === "submitted", s4);
  const B2 = await world("closed-early-submit");
  const b2f = await B2.add("Quartilsabstand", "forward_cue", "open_short", 100, (f) => ({ family: "forward_cue", elements: el("Abstand der Quartile", f) }));
  const b2Mock = await B2.mock(4);
  const b2rid = ((await startMock(B2.userId, b2Mock.id, 50, NOW)) as { id: string }).id;
  await answer(B2.userId, b2rid, req(b2f.item.id, { text: "Abstand der Quartile." }), 1);
  await prisma.conceptRunde.update({ where: { id: b2rid }, data: { status: "submitted" } });
  check("…or the next submit does", view(await submitMock(B2.userId, b2rid, at(5)))?.enqueued === true && (await mockRow(b2Mock.id)).status === "submitted");
  const Y = await world("yesterday");
  const ys = await Y.add("Varianz", "single_choice", "sc", 100, sc("mittlere quadrierte Abweichung"));
  const yMock = await Y.mock(1);
  const yesterday = new Date(NOW.getTime() - 24 * 3_600_000);
  const yrid = ((await startMock(Y.userId, yMock.id, 80, yesterday)) as { id: string }).id;
  const ya = await recordAttempt(Y.userId, yrid, req(ys.item.id, { choice: letter(ys.item.id, true) }), new Date(yesterday.getTime() + 60_000));
  check("settleMocks on the same study day leaves the open sitting open", (await settleMocks(Y.userId, new Date(yesterday.getTime() + 3_600_000))).submitted === 0
    && (await prisma.conceptRunde.findUniqueOrThrow({ where: { id: yrid } })).status === "open");
  const s5 = await settleMocks(Y.userId, NOW);
  check("a sitting left open yesterday is submitted by settleMocks: signalled, graded at once (100)",
    s5.submitted === 1 && (await prisma.conceptRunde.findUniqueOrThrow({ where: { id: yrid } })).status === "submitted" && ya.ok && !!(await attemptRow(ya.response.attempt.id)).signalSentAt
      && await mockRow(yMock.id).then((m) => m.status === "graded" && m.score === 100), s5);
  const study = await prisma.conceptRunde.create({ data: { userId: Y.userId, key: "1|Statistik I#1@2026-11-10", semester: 1, subjectMain: SUBJ, studyDay: TODAY } });
  const done = await prisma.conceptRunde.create({ data: { userId: Y.userId, key: "mock:other", mode: "mock", mockId: yMock.id, semester: 1, subjectMain: SUBJ, studyDay: TODAY, status: "done" } });
  const refusal = async (u: string, r: string) => { const x = await submitMock(u, r, NOW); return x.ok ? null : `${x.status} ${x.error}`; };
  check("refusals: a study Runde 409 mode, an ended mock Runde 409 state, another user's 404 runde", await refusal(Y.userId, study.id) === "409 mode"
    && await refusal(Y.userId, done.id) === "409 state" && await refusal(S.userId, yrid) === "404 runde" && (await mockResultView(Y.userId, study.id)) === null);

  // §4 runs and caps
  console.log("§4 a stopped mock run; the cap of a 180-minute case mock");
  const X = await world("cancelled");
  const xf = await X.add("Quartilsabstand", "forward_cue", "open_short", 100, (f) => ({ family: "forward_cue", elements: el("Abstand der Quartile", f) }));
  const xMock = await X.mock(4);
  const xrid = ((await startMock(X.userId, xMock.id, 50, NOW)) as { id: string }).id;
  const xa = await answer(X.userId, xrid, req(xf.item.id, { text: "Abstand der Quartile." }), 1);
  const stopped = (await ensureRun({ userId: X.userId, kind: "mock", periodKey: mockKey(xMock.id), language: "german" }, [], NOW)).run;
  await prisma.conceptRun.update({ where: { id: stopped.id }, data: { status: "cancelled" } });
  await submitMock(X.userId, xrid, at(5));
  const xt = await prisma.conceptTask.findFirstOrThrow({ where: { userId: X.userId, key: `gr:${xa.id}` }, include: { run: true } });
  check("its mock run stopped: the grade goes to mock:<id>:submit", xt.run.periodKey === `${mockKey(xMock.id)}:submit` && xt.run.kind === "mock"
    && xt.status === "queued" && await attemptRow(xa.id).then((a) => a.status === "pending" && a.runId === xt.runId));
  const L = await world("long");
  for (let i = 1; i <= 30; i++) await L.add(`Kennwert ${i}`, "deep", "case", 100 / 30, deepSecret);
  const lMock = await L.mock(180);
  const lrid = ((await startMock(L.userId, lMock.id, 50, NOW)) as { id: string }).id;
  for (const [i, s] of L.slots.entries()) await answer(L.userId, lrid, req(s.itemId, { text: `Antwort ${i + 1}: Mittelwerte mehrerer Gruppen.`, confidence: "unsure" }), i);
  await submitMock(L.userId, lrid, at(181));
  const lt = await tasksOf(L.userId);
  check("a 180-minute case mock: 30 grades + 30 audits, the cap raised past 40 to 64",
    lt.length === 60 && lt.every((t) => t.run.callCap === 64), { n: lt.length, cap: lt[0]?.run.callCap });

}

main().catch((err) => { console.error(err); process.exit(1); });
