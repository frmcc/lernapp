// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — a Probeklausur end to end (`npm run test:conceptmock`; book §5.4.8, §4.6 „mock“, D25,
 * K-E2): his module „Statistik II“ with an exam 12 days out and a confirmed profile, through the REAL deck heals
 * (`concept-queries.ts › teamDeck`), drainer, executor, code roles, holdout IO and reducer, item check, graders and audit on
 * the app's registry (`src/lib/team/team-drain.ts › runDrainSlice`) over tests/concept-mock-harness.ts (a throwaway SQLite,
 * a manual clock, the inline script of every model call). Pinned: the deck read places the mock on E−7 and, its day − 9
 * past, opens its run (language, label) with the assembly at once; the assembly moves a never-exposed live single choice to
 * holdout, never an exposed one or a twin; the holdout call waits for the next night in the mock's run and asks every family
 * (sc, statement, reverse, set, deep); its drafts pass their checks and become `holdout`; a read on the mock day keeps it
 * there, mandatory (SK12-01); the sitting seals its answers; the submit unseals them and puts the grades and 100 % audits
 * into the mock's run; the next read signals every counted answer as climbContext "mock" (SK12-02) and the result settles
 * graded. The profile's mix is sc 20 · statement 10 · open_short 50 · case 20 in 12 minutes (one slot per family; no
 * statement slot without a statement-family format). Then the heals' order (realign after the adoption, settle after
 * realign, both before the plan) and a heal that throws never failing the read; a ladder account: its deck JSON
 * byte-identical with a team period's rows present, none read, and the exams route's twin silent; the mock route's text and
 * its chain (move, placement, read back). No model call, no dotenv, no Turso; statistics only (root rule 12).
 */
// SECTIONS (grep "  // §"):
//   §1 profile and placement · §2 assembly · §3 the holdout night · §4 the mock day · §5 the sitting and its submit
//   §6 grades, signals, result · §7 the heals' order, a failing heal · §8 a ladder account · §9 the mock route
import fs from "node:fs";
import { DEEP_ANSWER, REASON, SCALES, SUBJ, DERIVED, check, drainAt, finish, js, mockModel, openMockWorld, probe, seedModule } from "./concept-mock-harness";

async function main() {
  const { prisma, close } = await openMockWorld("concept-mock-3-test");
  try {
    await run(prisma);
  } finally {
    await close();
  }
  finish("tests/test-concept-mock-3.ts");
}

async function run(prisma: Awaited<ReturnType<typeof openMockWorld>>["prisma"]) {
  const { fetchConceptDeck } = await import("../src/lib/concepts/concept-queries");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { saveProfile } = await import("../src/lib/concepts/concept-profile-store");
  const { acceptProposedMock, fetchMockView, moveMock, startMock } = await import("../src/lib/concepts/concept-mock-store");
  const { placeUserMocks } = await import("../src/lib/concepts/concept-mock-placement");
  const { accessForUser } = await import("../src/lib/access/access");
  const { mockResultView, submitMock } = await import("../src/lib/concepts/concept-mock-submit");
  const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
  const { letterOf, optionOrder } = await import("../src/lib/concepts/concept-item-views");
  const { parseBlueprint, mockSlotId } = await import("../src/lib/concepts/concept-mocks");
  const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay, berlinDayNumber } = await import("../src/lib/concepts/concept-days");
  const { nextNightStart } = await import("../src/lib/concepts/concept-team-periods");
  type Req = import("../src/lib/concepts/study-views").AttemptRequest;

  const TODAY = dayOfIso("2027-01-20");   // a Wednesday
  const E = TODAY + 12, MOCK_DAY = E - 7;  // the exam Monday 01.02.2027; the mock Monday 25.01. = today + 5
  const w = await seedModule(prisma, { email: "mock3@example.test", today: TODAY, examDay: E });
  const { userId, at, se, question, fRange, fVar, poolSc, seenSc, exam } = w;
  const { gen, calls } = await mockModel();
  const deck = (t: Date) => fetchConceptDeck(userId, t, "team");
  const mockRow = () => prisma.conceptMock.findFirstOrThrow({ where: { userId, kind: "app" } });
  const tasks = (runId: string) => prisma.conceptTask.findMany({ where: { runId }, orderBy: { createdAt: "asc" } });
  const roles = (xs: { role: string }[]) => xs.map((x) => x.role);
  let seq = 0;

  // §1 profile and placement
  console.log("§1 the profile saved, the deck read places the mock and opens its run with the assembly");
  const saved = await saveProfile(userId, { semester: 1, subjectMain: SUBJ, moduleCode: "M5", examId: exam.id, durationMin: 12,
    formatMix: { sc: 20, statement: 10, open_short: 50, case: 20 } }, true, at(TODAY, 9));
  check("the confirmed profile renames the module to its code (lectures, memory rows)", saved.ok
    && (await prisma.conceptLecture.count({ where: { userId, moduleCode: "M5" } })) === 3 && (await prisma.conceptMemory.count({ where: { userId, moduleCode: DERIVED } })) === 0, saved);
  const d1 = await deck(at(TODAY));
  const m1 = await mockRow();
  const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId, kind: "mock" } });
  const t1 = await tasks(run.id);
  check("one mock on E−7 (today + 5), planned, M5, the profile's 12 minutes; the day view lists it upcoming", berlinDayNumber(m1.plannedDay as Date) === MOCK_DAY
    && m1.status === "planned" && m1.moduleCode === "M5" && m1.teil === 0 && m1.examId === exam.id && m1.durationMin === 12 && !m1.pinned
    && d1.day?.upcomingMocks.some((m) => m.id === m1.id) === true, [m1.status, m1.plannedDay, d1.day?.upcomingMocks]);
  check("its day − 9 has passed: its run (mock:<id>, German, „Probeklausur · Statistik II“) with the assembly ready now", run.periodKey === `mock:${m1.id}`
    && run.language === "german" && run.label === "Probeklausur · Statistik II" && js(roles(t1)) === js(["assemble_mock"]) && t1[0].key === `mock:${m1.id}`
    && (t1[0].notBefore?.getTime() ?? 0) <= at(TODAY).getTime(), [run.periodKey, run.label, t1.map((t) => [t.key, t.notBefore])]);
  const twin = await prisma.conceptItem.findFirst({ where: { userId, legacyQuestionId: question.id } });
  const core = await prisma.conceptMemory.findFirst({ where: { userId, unitKind: "core", unitId: se.id } });
  check("the same read adopted „Standardfehler“ as a Kern (its core row planned for the exam: realign ran after the adoption) and twinned its open question",
    twin?.status === "live" && twin.family === "deep" && twin.depth === 3 && (await prisma.concept.findUniqueOrThrow({ where: { id: se.id } })).kern === true
    && core?.examId === exam.id && core.ladderDueDate?.getTime() === berlinDateOfDay(TODAY + 4).getTime(), [twin?.status, core?.examId]);

  // §2 assembly
  console.log("§2 the assembly: the blueprint, the pool, the holdout call for the next night");
  await drainAt(userId, at(TODAY, 10.5), gen);
  const m2 = await mockRow();
  const bp = parseBlueprint(m2.blueprint);
  const slot = (kind: string, id: string) => bp?.slots.find((s) => s.unitKind === kind && s.unitId === id);
  check("assembled once: ready, sc ×2 · statement · open_short ×2 · case, each unit of the exam once", m2.status === "ready" && bp?.slots.length === 6
    && js(bp.slots.map((s) => s.format)) === js(["sc", "sc", "statement", "open_short", "open_short", "case"]), bp?.slots.map((s) => `${s.format}:${s.unitKind}:${s.fresh}`));
  check("the never-exposed live single choice is its fact's pool slot, moved to holdout", slot("fact", fRange.id)?.itemId === poolSc.id && slot("fact", fRange.id)?.fresh === false
    && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: poolSc.id } })).status === "holdout", slot("fact", fRange.id));
  check("…an exposed one stays live (its fact's slot fresh); the twin stays live, outside the mock (its core's case slot fresh)",
    (await prisma.conceptItem.findUniqueOrThrow({ where: { id: seenSc.id } })).status === "live" && slot("fact", fVar.id)?.fresh === true
    && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: twin?.id ?? "-" } })).status === "live" && slot("core", se.id)?.fresh === true && slot("core", se.id)?.format === "case"
    && !bp?.slots.some((s) => s.itemId === twin?.id), bp?.slots);
  const t2 = await tasks(run.id);
  const ho = t2.find((t) => t.role === "author_holdout");
  check("ONE holdout call for the five fresh slots in the mock's run, not before the next night's 02:00 (SK12-19); nothing called yet", !!ho && ho.key === `ho:${m2.id}`
    && t2.filter((t) => t.role === "author_holdout").length === 1 && ho.status === "queued" && ho.notBefore?.getTime() === nextNightStart(at(TODAY, 10.5).getTime())
    && js(JSON.parse(ho.input).slotIds.sort()) === js(bp?.slots.filter((s) => s.fresh).map(mockSlotId).sort()) && calls.length === 0, ho && [ho.key, ho.status, ho.notBefore, ho.input]);

  // §3 the holdout night
  console.log("§3 the night: the holdout author, the blind checks, the mock's items holdout");
  await drainAt(userId, new Date(nextNightStart(at(TODAY, 10.5).getTime()) + 10 * 60_000), gen);
  const asked = calls.find((c) => c.role === "author_holdout")?.request ?? "";
  check("the holdout request: MODULE „M5 Statistik II“, REGISTER „Sie“, every family counted, the bank", /MODULE: M5 Statistik II/.test(asked) && /REGISTER: Sie/.test(asked)
    && /COUNTS: sc 1, statement 1, reverse 1, set 1, deep 1/.test(asked) && /===BANK_START===/.test(asked), asked.slice(0, 600));
  const drafts = await prisma.conceptItem.findMany({ where: { userId, dedupeKey: { startsWith: `ho:${m2.id}:` } } });
  check("five drafts, one per fresh slot, holdout after their checks (sc, statement, reverse, set, deep), each in its slot's exam format",
    drafts.length === 5 && drafts.every((d) => d.status === "holdout" && d.holdout && d.authorRole === "author_holdout" && d.runId === run.id)
    && js(drafts.map((d) => d.family).sort()) === js(["deep", "reverse_cue", "set_recall", "single_choice", "statement"])
    && drafts.every((d) => d.examFormat === bp?.slots.find((s) => d.dedupeKey === `ho:${m2.id}:${mockSlotId(s)}`)?.format), drafts.map((d) => [d.family, d.status, d.rejectReason]));
  const t3 = await tasks(run.id);
  check("the checks ran in the mock's run (candidates, options ×2, solve); no re-author, every task done", t3.filter((t) => t.role === "item_check").length === 4
    && t3.every((t) => t.status === "done") && !t3.some((t) => t.key.endsWith(":r1")), t3.map((t) => `${t.key}:${t.status}`));

  // §4 the mock day
  console.log("§4 the mock day: kept and mandatory");
  await deck(at(MOCK_DAY - 1));
  check("the day before: still on its day, not today's", berlinDayNumber((await mockRow()).plannedDay as Date) === MOCK_DAY
    && !(await fetchDayPlan(userId, at(MOCK_DAY - 1))).plan.planned.some((p) => p.kind === "mock"));
  const d4 = await deck(at(MOCK_DAY));
  const m4 = await mockRow();
  const plan = (await fetchDayPlan(userId, at(MOCK_DAY))).plan;
  check("a read on the mock day keeps it there (SK12-01) and the day plan lists it mandatory in the format lane", berlinDayNumber(m4.plannedDay as Date) === MOCK_DAY
    && m4.status === "ready" && d4.day?.mock?.id === m4.id && plan.planned.some((p) => p.key === `mock:${m4.id}` && p.mandatory && p.lane === "format"),
    [m4.status, d4.day?.mock, plan.planned.map((p) => p.key)]);

  // §5 the sitting and its submit
  console.log("§5 the sitting: sealed answers, the submit");
  const sitting = await startMock(userId, m4.id, 70, at(MOCK_DAY, 10.2));
  if ("ok" in sitting) throw new Error(`startMock refused: ${sitting.error}`);
  check("the sitting: mode mock, all six slots, a 12-minute countdown, his forecast", sitting.mode === "mock" && sitting.items.length === 6 && sitting.predicted === 70
    && new Date(sitting.endsAt ?? 0).getTime() - new Date(sitting.startedAt).getTime() === 12 * 60_000, [sitting.items.length, sitting.endsAt]);
  const answer = async (itemId: string, x: Partial<Req>) => {
    const res = await recordAttempt(userId, sitting.id, { itemId, clientAttemptId: `c${++seq}`, confidence: null, guessed: false, dontKnow: false, answerMs: 30_000, ...x }, at(MOCK_DAY, 10.4));
    if (!res.ok) throw new Error(`answer refused: ${res.error}`);
    return res.response.attempt;
  };
  const sealed: string[] = [];
  for (const it of sitting.items) {
    const row = await prisma.conceptItem.findUniqueOrThrow({ where: { id: it.id } });
    const options = (JSON.parse(row.secret) as { options?: { correct: boolean }[] }).options ?? [];
    const a = row.family === "single_choice" ? await answer(it.id, { choice: letterOf(options.findIndex((o) => o.correct), optionOrder(it.id, row.exposures, options.length)) ?? "A" })
      : row.family === "statement" ? await answer(it.id, { verdict: false, reason: REASON }) : row.family === "reverse_cue" ? await answer(it.id, { text: "Standardabweichung" })
        : row.family === "set_recall" ? await answer(it.id, { members: SCALES }) : await answer(it.id, { text: DEEP_ANSWER, confidence: "sure" });
    sealed.push(a.state);
  }
  check("every answer is sealed until the submit; nothing signalled, no grade enqueued", sealed.length === 6 && sealed.every((s) => s === "sealed")
    && (await prisma.conceptAttempt.count({ where: { userId, signalSentAt: { not: null } } })) === 0 && !(await tasks(run.id)).some((t) => t.role.startsWith("grader")), sealed);
  const sub = await submitMock(userId, sitting.id, at(MOCK_DAY, 10.5));
  if (!sub.ok) throw new Error(`submit refused: ${sub.error}`);
  const t5 = await tasks(run.id);
  const open = await prisma.conceptAttempt.findMany({ where: { userId, rundeId: sitting.id, status: "pending" } });
  check("submitted: the answers unsealed, the result provisional; a micro grade per typed answer (statement, key, list), a deep grade and its 100 % audit in the mock's run", sub.enqueued
    && sub.view.attempts.every((a) => a.state !== "sealed") && sub.view.mockResult?.provisional === true && (await mockRow()).status === "submitted"
    && js(roles(t5.filter((t) => t.status === "queued")).sort()) === js(["grader_audit", "grader_deep", "grader_micro", "grader_micro", "grader_micro"]) && open.length === 4
    && open.every((a) => a.runId === run.id && !!a.gradeTaskId), [t5.map((t) => `${t.role}:${t.status}`), open.length]);

  // §6 grades, signals, result
  console.log("§6 the grades land; the next read signals every answer and settles the result");
  await drainAt(userId, at(MOCK_DAY, 10.6), gen);
  const graded = await prisma.conceptAttempt.findMany({ where: { userId, rundeId: sitting.id } });
  check("every answer graded; the grades and the audit done", graded.length === 6 && graded.every((a) => a.status === "graded")
    && (await tasks(run.id)).every((t) => t.status === "done"), graded.map((a) => `${a.status}:${a.verdict}`));
  check("…a landed model grade is not signalled for a mock (landGrade signals practice only)", graded.filter((a) => a.grader !== "code").length === 4
    && graded.filter((a) => a.grader !== "code").every((a) => a.signalSentAt === null), graded.map((a) => [a.grader, a.signalSentAt]));
  await deck(at(MOCK_DAY, 12));
  const after = await prisma.conceptAttempt.findMany({ where: { userId, rundeId: sitting.id } });
  check("the next read's settle signals every counted answer once, climbContext „mock“ (SK12-02)", after.every((a) => a.climbContext === "mock" && a.signalSentAt !== null),
    after.map((a) => [a.climbContext, a.signalSentAt]));
  const res = await mockResultView(userId, sitting.id, at(MOCK_DAY, 12));
  const m6 = await mockRow();
  check("the result: settled, graded, scored by the blueprint's points (the deep answer at 90 %)", res?.provisional === false && res.openPending === 0 && m6.status === "graded"
    && m6.score === res.score && res.score === 98 && res.predicted === 70, [res, m6.status, m6.score]);

  // §7 the heals' order, a failing heal
  console.log("§7 the heals: their order, a failing one");
  const queries = fs.readFileSync(new URL("../src/lib/concepts/concept-queries.ts", import.meta.url), "utf8");
  const body = queries.slice(queries.indexOf("async function teamDeck("));
  const order = ["transitionMemberRows", "adoptLegacyConcepts", "ensureLegacyTwins", "proposeLegacySameAs", "realignDials", "settleMocks"].map((l) => body.indexOf(`await heal("${l}", `));
  check("teamDeck: P11's four heals, then realignDials, then settleMocks, each through heal, all before fetchDayPlan", order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1]))
    && body.indexOf("(await fetchDayPlan(userId, now)).view") > order[5] && body.includes("realignDials(userId, now)") && body.includes("settleMocks(userId, now)"), order);
  const B = await seedModule(prisma, { email: "mock3-b@example.test", today: TODAY, examDay: E });
  await fetchConceptDeck(B.userId, B.at(TODAY), "team");
  const mB = await prisma.conceptMock.findFirstOrThrow({ where: { userId: B.userId } });
  const sitB = await startMock(B.userId, mB.id, 50, B.at(TODAY, 11));
  const dB = await fetchConceptDeck(B.userId, B.at(TODAY + 1), "team");
  check("a sitting left open yesterday: the next read's settle submits it BEFORE the plan (its exam row reads „done“, not „open“)", !("ok" in sitB)
    && dB.day?.exams.find((x) => x.examId === B.exam.id)?.mock.state === "done" && (await prisma.conceptMock.findUniqueOrThrow({ where: { id: mB.id } })).status === "graded",
    dB.day?.exams.map((x) => x.mock));
  const C = await seedModule(prisma, { email: "mock3-c@example.test", today: TODAY, examDay: E });
  probe.fail = [{ userId: C.userId, model: "ConceptMock", operation: "create" }, { userId: C.userId, model: "ConceptRunde", operation: "findMany", where: { mode: "mock" } }];
  const dC = await fetchConceptDeck(C.userId, C.at(TODAY), "team");
  check("realignDials and settleMocks throwing (placement's create, settle's read): the read still answers today's day view, no mock yet",
    dC.engine === "team" && dC.day?.day === isoOfDay(TODAY) && (await prisma.conceptMock.count({ where: { userId: C.userId } })) === 0);
  probe.fail = [];
  await fetchConceptDeck(C.userId, C.at(TODAY, 11), "team");
  const mC = await prisma.conceptMock.findFirst({ where: { userId: C.userId, kind: "app" } });
  check("…the next read heals: the mock placed on E−7", !!mC && berlinDayNumber(mC.plannedDay as Date) === MOCK_DAY);

  // §8 a ladder account
  console.log("§8 a ladder account: nothing of P12 reaches it");
  const L = await seedModule(prisma, { email: "mock3-l@example.test", today: TODAY, examDay: E });
  await prisma.appConfig.update({ where: { userId: L.userId }, data: { conceptEngine: "ladder" } });
  const ladderDeck = async () => js(await fetchConceptDeck(L.userId, L.at(TODAY)));
  const before = await ladderDeck();
  await prisma.conceptMock.create({ data: { userId: L.userId, semester: 1, subjectMain: SUBJ, moduleCode: DERIVED, examId: L.exam.id, plannedDay: berlinDateOfDay(MOCK_DAY), status: "planned", durationMin: 60 } });
  await prisma.conceptModuleProfile.create({ data: { userId: L.userId, semester: 1, subjectMain: SUBJ, moduleCode: DERIVED, examId: L.exam.id, formatMix: js({ sc: 100 }), confirmedAt: L.at(TODAY - 1) } });
  const rows = async () => js([await prisma.conceptMock.findMany({ where: { userId: L.userId } }), await prisma.conceptMemory.findMany({ where: { userId: L.userId }, orderBy: { id: "asc" } }),
    await prisma.conceptModuleProfile.findMany({ where: { userId: L.userId } }), await prisma.conceptRun.count({ where: { userId: L.userId } })]);
  const rowsBefore = await rows();
  probe.watch = L.userId;
  probe.counts.clear();
  const afterDeck = await ladderDeck();
  const touched = [...probe.counts.keys()].filter((k) => /^Concept(Mock|Run|Task|Memory|ModuleProfile|Item|Runde)\./.test(k));
  probe.watch = "";
  const parsed = JSON.parse(afterDeck) as Record<string, unknown>;
  check("a ladder account with an exam: its deck JSON byte-identical with a team period's mock and profile present; no team row read or written",
    (await accessForUser(L.userId)).conceptEngine === "ladder" && before === afterDeck && !("engine" in parsed) && !("day" in parsed) && touched.length === 0 && (await rows()) === rowsBefore,
    [touched, before === afterDeck]);
  const exams = fs.readFileSync(new URL("../src/app/api/exams/route.ts", import.meta.url), "utf8");
  check("the exams route: its twin answers 0 for any account off engine team before any recompute; dialsRescheduled joins a response only when > 0",
    /if \(\(await accessForUser\(userId\)\)\.conceptEngine !== "team"\) return 0;\s*return await recomputeExamDials\(/.test(exams)
    && exams.includes("const dialsPart = (n: number) => (n > 0 ? { dialsRescheduled: n } : {});") && (exams.match(/\.\.\.conceptsPart\(concepts\), \.\.\.dialsPart\(dials\) \}\)/g) ?? []).length === 3);

  // §9 the mock route
  console.log("§9 POST /api/concepts/mock");
  const route = fs.readFileSync(new URL("../src/app/api/concepts/mock/route.ts", import.meta.url), "utf8");
  const pos = (needle: string) => route.indexOf(needle);
  check("force-dynamic, POST only; the gate 401 → 403 (grant) → 409 {error:\"engine\"}, then a body of another shape 400",
    route.startsWith('export const dynamic = "force-dynamic";') && pos("export async function POST") > 0 && pos("export async function GET") < 0 && pos("{ status: 401 }") < pos("!access.concepts")
    && pos("!access.concepts") < pos("{ status: 403 }") && pos("{ status: 403 }") < pos('{ error: "engine" }, { status: 409 }') && pos("const g = await gate();") < pos("mockRequestOf(await req.json()")
    && pos("mockRequestOf(await req.json()") < pos("{ error: SHAPE }, { status: 400 }"));
  check("start → startMock → its RundeView, no kick; move → moveMock, accept → acceptProposedMock; a refusal answers its status with {error}",
    /if \(request\.action === "start"\) \{\s*const res = await startMock\(g\.userId, request\.mockId, request\.predicted, now\);\s*if \("ok" in res\) return NextResponse\.json\(\{ error: res\.error \}, \{ status: res\.status \}\);\s*return NextResponse\.json\(res, \{ headers: NO_STORE \}\);/.test(route)
    && route.includes("await moveMock(g.userId, request.mockId, request.day, now)") && route.includes("await acceptProposedMock(g.userId, request.mockId)"));
  check("after a move or an accept: the mocks placed again, then the mock read back, then the kick „tap“ in after(); private, no-store; a fixed 500",
    pos("await placeAgain(g.userId, now);") > pos("await acceptProposedMock(") && pos("await placeAgain(g.userId, now);") < pos("await fetchMockView(g.userId, request.mockId)")
    && pos("await fetchMockView(g.userId, request.mockId)") < pos("kickAfter(g.userId, req);") && /after\(async \(\) => \{\s*try \{\s*await startDrainIfIdle\(userId, "tap", origin\);/.test(route)
    && route.includes("await placeUserMocks(userId, now);") && route.includes('{ "Cache-Control": "private, no-store" }') && route.includes('{ error: "Failed to change the mock exam" }, { status: 500 }')
    && !route.includes("err.message"));
  const moved = await moveMock(C.userId, mC?.id ?? "-", isoOfDay(E - 6), C.at(TODAY, 12));
  await placeUserMocks(C.userId, C.at(TODAY, 12));
  const viewC = await fetchMockView(C.userId, mC?.id ?? "-");
  check("the route's chain: a move pins the day, placement keeps it, the mock read back shows it", !("ok" in moved) && viewC?.day === isoOfDay(E - 6) && viewC.pinned && viewC.status === "planned", viewC);
  const eve = await moveMock(C.userId, mC?.id ?? "-", isoOfDay(E - 1), C.at(TODAY, 12));
  const accept = await acceptProposedMock(C.userId, mC?.id ?? "-");
  check("…counter-cases: the exam's eve answers 409 „day“, accepting a planned mock 409 „state“; the day stands", "ok" in eve && eve.status === 409 && eve.error === "day"
    && "ok" in accept && accept.status === 409 && accept.error === "state" && (await fetchMockView(C.userId, mC?.id ?? "-"))?.day === isoOfDay(E - 6), [eve, accept]);
}

main().catch((err) => { console.error(err); process.exit(1); });
