// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — a mock's sitting and its day on a database (`npm run test:conceptmock`):
 * `concept-mock-store.ts › startMock` (any day, the filled slots — a pool item still holdout, a fresh slot's status-holdout
 * `ho:` item in its format — the mock shrunk by the rest, an unassembled mock assembled at once with pool items only, the
 * stored blueprint of a proposed one, 409 empty, the forecast's 400, idempotent, exposures bumped once, a re-placeable
 * skip), `› moveMock` (the validity table, pinned, proposed → planned | ready), `› acceptProposedMock`, and the text of
 * POST /api/concepts/runde/[id] (submit, a mock's end, GET's result); a start that finds its Runde, a list answer's micro type,
 * an appeal's re-score. A throwaway SQLite via `prisma db push`, no dotenv, no
 * Turso, no model call; statistics only (root rule 12).
 */
// SECTIONS (grep "  // §"): §1 the sitting · §2 assembled at the start, proposed, skipped, refusals · §3 move and accept · §4 recovery, a list answer, an appeal · §5 the route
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-4-test-"));
  const dbUrl = `file:${path.join(dir, "mock4.db")}`;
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
  console.log("\nconceptmock (tests/test-concept-mock-4.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { assembleMock } = await import("../src/lib/concepts/concept-mock-blueprint");
  const { acceptProposedMock, moveMock, startMock, mockRundeOf } = await import("../src/lib/concepts/concept-mock-store");
  const { holdoutDedupeKey, mockKey, mockSlotId, parseBlueprint } = await import("../src/lib/concepts/concept-mocks");
  const { studyDayNumber, berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  const { isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  type View = { id: string; mode: string; endsAt: string | null; startedAt: string; predicted: number | null; items: { id: string; examFormat: boolean }[] };
  const ok = (v: unknown): View | null => (v && typeof v === "object" && "mode" in v ? (v as View) : null);
  const err = (v: unknown) => (v && typeof v === "object" && "ok" in v ? (v as unknown as { status: number; error: string }) : null);

  const NOW = new Date("2026-11-10T09:00:00Z");   // Tuesday 10:00 Berlin
  const TODAY = studyDayNumber(NOW), E = TODAY + 30;   // the exam: Thursday 10.12.
  let seq = 0;
  const world = async (tag: string, minutes: number, x: { status?: string; examDay?: number; calendar?: boolean } = {}) => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team", ...(x.calendar ? { conceptCalendar: js({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } : {}) } });
    const exam = await prisma.exam.create({ data: { userId, semester: 1, subjectMain: SUBJ, date: berlinDateOfDay(x.examDay ?? E) } });
    await prisma.conceptModuleProfile.create({ data: { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", examId: exam.id, formatMix: js({ sc: 100 }), durationMin: minutes, confirmedAt: NOW } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, semester: 1, subjectMain: SUBJ, title: "Lagemaße", lane: "team", moduleCode: "M7", createdAt: berlinDateOfDay(TODAY - 20) } });
    const mock = await prisma.conceptMock.create({ data: { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", examId: exam.id, plannedDay: berlinDateOfDay(E - 7), status: x.status ?? "planned", durationMin: minutes } });
    const facts: { id: string }[] = [];
    const unit = async (name: string) => {
      const c = await prisma.concept.create({ data: { userId, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, moduleCode: "M7", handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
      const f = await prisma.conceptFact.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, moduleCode: "M7", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject: name, value: `${name} (Wert)`, text: name, anchor: name, page: 3, status: "verified" } });
      await prisma.conceptMemory.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, moduleCode: "M7", unitKind: "fact", unitId: f.id, tier: "T1", phase: "review" } });
      facts.push(f);
      return f;
    };
    const sc = (factId: string, x2: Record<string, unknown> = {}) => prisma.conceptItem.create({
      data: { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", lectureId: lecture.id, family: "single_choice", lane: "breadth", text: `Welche Aussage stimmt? (${++seq})`,
        secret: js({ family: "single_choice", factId, options: [{ text: "richtig", correct: true, source: "fact", candidateId: null, factIds: [factId], mutation: null, whyWrong: null },
          { text: "falsch", correct: false, source: "mutation", candidateId: "m1", factIds: [factId], mutation: "number_shift", whyWrong: null }] }),
        targets: js({ facts: [factId], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: factId } }), dedupeKey: `k${++seq}`, status: "live", examFormat: "sc", ...x2 },
    });
    /** The holdout author's draft for a fresh slot (as `holdoutReducer` writes it, after the item check). */
    const ho = (mockId: string, factId: string, x2: Record<string, unknown> = {}) => sc(factId, { dedupeKey: holdoutDedupeKey(mockId, `fact:${factId}`), status: "holdout", holdout: true, authorRole: "author_holdout", ...x2 });
    return { userId, exam, lecture, mock, unit, sc, ho, facts };
  };
  const mockRow = (id: string) => prisma.conceptMock.findUniqueOrThrow({ where: { id } });
  const itemRow = (id: string) => prisma.conceptItem.findUniqueOrThrow({ where: { id } });

  // §1 the sitting
  console.log("§1 startMock: the filled slots sit, the mock shrinks by the rest");
  const A = await world("sitting", 6);
  const F = await Promise.all(["Mittelwert", "Median", "Modus", "Varianz", "Spannweite", "Quartilsabstand"].map((n) => A.unit(n)));
  const pool1 = await A.sc(F[0].id), pool2 = await A.sc(F[1].id);
  const bp = (await assembleMock(A.userId, A.mock.id, NOW))?.blueprint;
  const fresh = new Map((bp?.slots ?? []).filter((s) => s.fresh).map((s) => [s.unitId, s]));
  check("setup: 6 sc slots, F1 and F2 pool slots (holdout), F3–F6 fresh", bp?.slots.length === 6 && fresh.size === 4 && (await itemRow(pool1.id)).status === "holdout" && (await itemRow(pool2.id)).status === "holdout");
  const hoGood = await A.ho(A.mock.id, F[2].id);
  const hoVerifying = await A.ho(A.mock.id, F[3].id, { status: "verifying" });
  const hoRetired = await A.ho(A.mock.id, F[4].id, { status: "retired", holdout: true });
  const hoOther = await A.ho(A.mock.id, F[5].id, { examFormat: "mc" });
  await prisma.conceptItem.update({ where: { id: pool2.id }, data: { status: "live", holdout: false } });
  const v1 = ok(await startMock(A.userId, A.mock.id, 70, NOW));
  const order = (bp?.slots ?? []).filter((s) => s.unitId === F[0].id || s.unitId === F[2].id).map((s) => (s.unitId === F[0].id ? pool1.id : hoGood.id));
  check("a RundeView of mode mock: the pool item still holdout and the ho: item of the slot's format sit, in slot order",
    v1?.mode === "mock" && js(v1.items.map((i) => i.id)) === js(order) && v1.items.every((i) => i.examFormat), v1?.items.map((i) => i.id));
  check("…a verifying, a retired and an other-format ho: draft fill nothing, nor a pool item no longer holdout",
    !v1?.items.some((i) => [hoVerifying.id, hoRetired.id, hoOther.id, pool2.id].includes(i.id)));
  check("…before the planned day (E − 7), the countdown = now + the shrunk minutes (6 × 2/6 = 2), his forecast kept",
    v1?.startedAt === NOW.toISOString() && v1.endsAt === new Date(NOW.getTime() + 2 * 60_000).toISOString() && v1.predicted === 70);
  const runde = v1 ? await prisma.conceptRunde.findUniqueOrThrow({ where: { id: v1.id } }) : null;
  const entries = JSON.parse(runde?.items ?? "[]") as { itemId: string; unitKind: string; unitId: string; planKind: string; criterion: number; formKey: string; minutes: number; exp: number; nonPromoting: boolean; examFormat: boolean }[];
  check("the Runde: key mock:<id>, mode mock, its mock, today, the queue in slot order; entries planKind mock, criterion 1, no minutes key, 1 minute, exp 1, exam format",
    runde?.key === mockKey(A.mock.id) && runde.mode === "mock" && runde.mockId === A.mock.id && runde.studyDay === TODAY && runde.queue === js(order)
      && entries.every((e) => e.planKind === "mock" && e.criterion === 1 && e.formKey === "" && e.minutes === 1 && e.exp === 1 && !e.nonPromoting && e.examFormat && e.unitKind === "fact"), entries);
  const m1 = await mockRow(A.mock.id);
  const sat = parseBlueprint(m1.blueprint);
  const was = (bp?.slots ?? []).filter((s) => s.unitId === F[0].id || s.unitId === F[2].id).map((s) => s.points);
  check("the mock runs: startedAt, forecast, its Runde, itemIds in slot order, the blueprint as sat (2 slots renormalised to 100 in their old ratio, the fresh slot naming its item), 2 minutes",
    m1.status === "running" && m1.startedAt?.getTime() === NOW.getTime() && m1.predictedScore === 70 && m1.rundeId === v1?.id && m1.itemIds === js(order) && m1.durationMin === 2
      && sat?.slots.length === 2 && Math.abs(sat.slots[0].points + sat.slots[1].points - 100) < 1e-9 && Math.abs(sat.slots[0].points / sat.slots[1].points - was[0] / was[1]) < 0.01
      && js(sat.slots.map((s) => s.itemId)) === js(order) && sat.slots.some((s) => s.fresh && s.itemId === hoGood.id), { sat, was });
  check("exposures bumped once for the two sitting items, never for the others", (await itemRow(pool1.id)).exposures === 1 && (await itemRow(hoGood.id)).exposures === 1
    && (await itemRow(pool2.id)).exposures === 0 && (await itemRow(hoVerifying.id)).exposures === 0);
  const v2 = ok(await startMock(A.userId, A.mock.id, 30, new Date(NOW.getTime() + 60_000)));
  check("a second call answers the same Runde; nothing bumped again, the forecast stays 70", v2?.id === v1?.id && v2?.predicted === 70 && (await itemRow(pool1.id)).exposures === 1
    && (await prisma.conceptRunde.count({ where: { userId: A.userId } })) === 1 && (await mockRow(A.mock.id)).predictedScore === 70);
  check("mockRundeOf: the sitting, never a study Runde or another user's", (await mockRundeOf(A.userId, v1?.id ?? "-"))?.id === v1?.id && (await mockRundeOf("someone-else", v1?.id ?? "-")) === null);

  // §2 assembled at the start, proposed, skipped, refusals
  console.log("§2 an unassembled mock at the start; a proposed one; a skipped one; the refusals");
  const U = await world("unassembled", 4);
  const uf = await Promise.all(["Mittelwert", "Median", "Modus", "Varianz"].map((n) => U.unit(n)));
  const u1 = await U.sc(uf[0].id), u2 = await U.sc(uf[1].id);
  const vu = ok(await startMock(U.userId, U.mock.id, 55, NOW));
  const mu = await mockRow(U.mock.id);
  check("unassembled → assembled at once with pool items only: the two pool items sit (→ holdout), the empty fresh slots are dropped",
    js(vu?.items.map((i) => i.id).sort()) === js([u1.id, u2.id].sort()) && (await itemRow(u1.id)).status === "holdout" && (await itemRow(u2.id)).status === "holdout");
  check("…points renormalised (2 × 50), minutes scaled (4 × 2/4 = 2), the mock running",
    mu.status === "running" && mu.durationMin === 2 && js(parseBlueprint(mu.blueprint)?.slots.map((s) => s.points)) === js([50, 50]) && vu?.endsAt === new Date(NOW.getTime() + 2 * 60_000).toISOString());
  const PR = await world("proposed", 3);
  const pf = await Promise.all(["Mittelwert", "Median", "Modus"].map((n) => PR.unit(n)));
  const p1 = await PR.sc(pf[0].id);
  const pbp = (await assembleMock(PR.userId, PR.mock.id, NOW))?.blueprint;
  await prisma.conceptMock.update({ where: { id: PR.mock.id }, data: { status: "proposed" } });
  const late = await PR.sc(pf[1].id);
  for (const s of pbp?.slots ?? []) if (s.fresh && s.unitId === pf[2].id) await PR.ho(PR.mock.id, pf[2].id);
  const vp = ok(await startMock(PR.userId, PR.mock.id, 40, NOW));
  check("ready → proposed → start: the stored blueprint (a live item written since does not join)",
    js(vp?.items.map((i) => i.id).sort()) === js([p1.id, (await prisma.conceptItem.findFirstOrThrow({ where: { dedupeKey: holdoutDedupeKey(PR.mock.id, `fact:${pf[2].id}`) } })).id].sort())
      && (await itemRow(late.id)).status === "live" && (await mockRow(PR.mock.id)).status === "running", vp?.items);
  const N = await world("nothing", 2);
  await Promise.all(["Mittelwert", "Median"].map((n) => N.unit(n)));
  check("nothing filled → 409 empty; the mock assembled but not running", err(await startMock(N.userId, N.mock.id, 50, NOW))?.error === "empty" && (await mockRow(N.mock.id)).status === "ready"
    && (await prisma.conceptRunde.count({ where: { userId: N.userId } })) === 0);
  const bad = await Promise.all([101, 2.5, undefined, -1, Number.NaN].map((p) => startMock(A.userId, U.mock.id, p as number, NOW)));
  check("his forecast must be an integer 0–100: 101, 2.5, missing, −1, NaN → 400 predicted", bad.every((b) => err(b)?.status === 400 && err(b)?.error === "predicted"));
  check("a foreign mock → 404 mock; an unknown one too", err(await startMock(A.userId, U.mock.id, 50, NOW))?.status === 404 && err(await startMock(A.userId, "nope", 50, NOW))?.error === "mock");
  for (const status of ["submitted", "graded"]) {
    const W = await world(`state-${status}`, 2, { status });
    check(`a ${status} mock → 409 state`, err(await startMock(W.userId, W.mock.id, 50, NOW))?.error === "state");
  }
  const SK = await world("skipped", 2, { status: "skipped" });
  const skf = await SK.unit("Mittelwert");
  const ski = await SK.sc(skf.id);
  const vs = ok(await startMock(SK.userId, SK.mock.id, 60, NOW));
  check("a re-placeable skip (never started, exam ahead): planned, assembled, it runs", vs?.mode === "mock" && js(vs.items.map((i) => i.id)) === js([ski.id]) && (await mockRow(SK.mock.id)).status === "running");
  const FS = await world("final-skip", 2, { status: "skipped", examDay: TODAY - 1 });
  await FS.sc((await FS.unit("Mittelwert")).id);
  check("a final skip (its exam passed) → 409 state, untouched", err(await startMock(FS.userId, FS.mock.id, 60, NOW))?.error === "state" && (await mockRow(FS.mock.id)).status === "skipped");
  const GE = await world("gone-exam", 2);
  await GE.sc((await GE.unit("Mittelwert")).id);
  await prisma.exam.delete({ where: { id: GE.exam.id } });
  check("an unassembled mock whose exam is gone → 409 state", err(await startMock(GE.userId, GE.mock.id, 60, NOW))?.error === "state");

  // §3 move and accept
  console.log("§3 moveMock: the validity table; acceptProposedMock");
  const M = await world("move", 2, { status: "proposed", calendar: true });
  const other = (subjectMain: string, day: number) => prisma.exam.create({ data: { userId: M.userId, semester: 1, subjectMain, date: berlinDateOfDay(day) } });
  await other("Methodenlehre", TODAY + 22);   // another Klausur on Wednesday 02.12.
  const mockOn = async (subjectMain: string, day: number, x: Record<string, unknown>) => {
    const ex = await other(subjectMain, E + 10 + ++seq);
    return prisma.conceptMock.create({ data: { userId: M.userId, semester: 1, subjectMain, examId: ex.id, plannedDay: berlinDateOfDay(day), durationMin: 60, ...x } });
  };
  await mockOn("Statistik II", TODAY + 25, { status: "planned", pinned: true });
  await mockOn("Testtheorie", TODAY + 16, { status: "running" });
  await mockOn("Diagnostik", TODAY + 17, { status: "planned", pinned: false });
  const move = (day: number | string) => moveMock(M.userId, M.mock.id, typeof day === "number" ? isoOfDay(day) : day, NOW);
  const table: [string, number][] = [
    ["today", TODAY], ["a past day", TODAY - 3], ["E − 1 (the eve)", E - 1], ["the exam day itself", E], ["another Klausur's day", TODAY + 22],
    ["the eve of another Klausur", TODAY + 21], ["an off day (Sunday)", TODAY + 5], ["another mock's pinned day", TODAY + 25], ["a running mock's day", TODAY + 16],
  ];
  for (const [name, day] of table) check(`move to ${name} → 409 day`, err(await move(day))?.error === "day", isoOfDay(day));
  check("a malformed day → 400 day", err(await move("2026-13-40"))?.status === 400 && err(await move("morgen"))?.error === "day");
  check("…the mock untouched after every refusal", await mockRow(M.mock.id).then((m) => m.version === 0 && !m.pinned && m.status === "proposed"));
  const moved = await move(TODAY + 17);
  const mm = await mockRow(M.mock.id);
  check("an unpinned mock's day is free: moved, pinned, the proposal planned (unassembled), its MockView",
    (moved as { day?: string }).day === isoOfDay(TODAY + 17) && (moved as { pinned?: boolean }).pinned === true && (moved as { status?: string }).status === "planned"
      && mm.pinned && mm.status === "planned" && mm.plannedDay?.getTime() === berlinDateOfDay(TODAY + 17).getTime());
  const again = await move(TODAY + 24);
  check("moved again (Friday 04.12.): a planned mock stays planned", (again as { status?: string }).status === "planned" && (await mockRow(M.mock.id)).plannedDay?.getTime() === berlinDateOfDay(TODAY + 24).getTime());
  const RD = await world("move-ready", 2, { status: "proposed", calendar: true });
  await RD.sc((await RD.unit("Mittelwert")).id);
  await assembleMock(RD.userId, RD.mock.id, NOW);
  check("an assembled proposal moved → ready", ((await moveMock(RD.userId, RD.mock.id, isoOfDay(TODAY + 24), NOW)) as { status?: string }).status === "ready");
  check("a running or submitted mock never moves → 409 state; a foreign one → 404",
    err(await moveMock(A.userId, A.mock.id, isoOfDay(TODAY + 24), NOW))?.error === "state" && err(await moveMock(A.userId, M.mock.id, isoOfDay(TODAY + 24), NOW))?.status === 404);
  const AC = await world("accept", 2, { status: "proposed" });
  const acc = await acceptProposedMock(AC.userId, AC.mock.id);
  const am = await mockRow(AC.mock.id);
  check("accept: a proposal → planned and pinned, on its proposed day", (acc as { status?: string }).status === "planned" && am.status === "planned" && am.pinned
    && am.plannedDay?.getTime() === berlinDateOfDay(E - 7).getTime());
  check("accept only from proposed: planned → 409 state, running → 409 state, foreign → 404", err(await acceptProposedMock(AC.userId, AC.mock.id))?.error === "state"
    && err(await acceptProposedMock(A.userId, A.mock.id))?.error === "state" && err(await acceptProposedMock(A.userId, AC.mock.id))?.status === 404);
  const AR = await world("accept-ready", 2, { status: "proposed" });
  await AR.sc((await AR.unit("Mittelwert")).id);
  await assembleMock(AR.userId, AR.mock.id, NOW);
  check("an assembled proposal accepted → ready", ((await acceptProposedMock(AR.userId, AR.mock.id)) as { status?: string }).status === "ready" && (await mockRow(AR.mock.id)).pinned);
  check("slot ids stay the blueprint's after the start (mockSlotId)", (parseBlueprint(m1.blueprint)?.slots ?? []).every((s) => /^fact:/.test(mockSlotId(s))));
  // §4 a Runde already there, a pending list answer, a grade moved later
  console.log("§4 a start that finds its Runde; a pending list answer's micro type; a grade moved without a new gradedAt");
  const { submitMock, mockResultView } = await import("../src/lib/concepts/concept-mock-submit");
  const { recordAttempt } = await import("../src/lib/concepts/concept-attempts");
  const { optionOrder, letterOf } = await import("../src/lib/concepts/concept-item-views");
  const RC = await world("recover", 2);
  const rf = await Promise.all(["Mittelwert", "Median"].map((n) => RC.unit(n)));
  const ri = await Promise.all(rf.map((f) => RC.sc(f.id)));
  await assembleMock(RC.userId, RC.mock.id, NOW);
  // a start that died after creating its Runde (then one item) and before the mock ran
  const crashed = await prisma.conceptRunde.create({ data: { userId: RC.userId, key: mockKey(RC.mock.id), mode: "mock", mockId: RC.mock.id, semester: 1, subjectMain: SUBJ, studyDay: TODAY,
    items: js([{ itemId: ri[0].id, unitKind: "fact", unitId: rf[0].id, planKind: "mock", criterion: 1, formKey: "", minutes: 1, exp: 1, nonPromoting: false, examFormat: true }]),
    queue: js([ri[0].id]), predicted: 45, startedAt: NOW, endsAt: new Date(NOW.getTime() + 60_000) } });
  const vr = ok(await startMock(RC.userId, RC.mock.id, 90, new Date(NOW.getTime() + 120_000)));
  const mr = await mockRow(RC.mock.id);
  check("a start that finds its Runde (P2002): the mock runs with THAT Runde — its one item, forecast and start; the blueprint shrunk to it (100 points, 1 minute)",
    vr?.id === crashed.id && mr.status === "running" && mr.rundeId === crashed.id && mr.itemIds === js([ri[0].id]) && mr.predictedScore === 45 && mr.startedAt?.getTime() === NOW.getTime()
      && js(parseBlueprint(mr.blueprint)?.slots.map((s) => [s.itemId, s.points])) === js([[ri[0].id, 100]]) && mr.durationMin === 1, mr);
  check("…only that item's exposure bumped", (await itemRow(ri[0].id)).exposures === 1 && (await itemRow(ri[1].id)).exposures === 0);
  const LS = await world("list", 4);
  const lc = await prisma.concept.create({ data: { userId: LS.userId, lectureId: LS.lecture.id, semester: 1, subjectMain: SUBJ, handle: "K-ls", name: "Lagemaße", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
  const lset = await prisma.conceptFactSet.create({ data: { userId: LS.userId, conceptId: lc.id, lectureId: LS.lecture.id, handle: "S1", name: "Lagemaße", size: 2, status: "complete" } });
  await prisma.conceptMemory.create({ data: { userId: LS.userId, conceptId: lc.id, lectureId: LS.lecture.id, semester: 1, subjectMain: SUBJ, unitKind: "set", unitId: lset.id, tier: "T1", phase: "review" } });
  const li = await prisma.conceptItem.create({ data: { userId: LS.userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", lectureId: LS.lecture.id, family: "set_recall", lane: "breadth", text: "Nenne die Lagemaße.",
    secret: js({ family: "set_recall", ordered: false, members: [] }), targets: js({ facts: [], sets: [lset.id], cores: [], procedures: [], edges: [], primary: { kind: "set", id: lset.id } }),
    dedupeKey: "ls-1", status: "holdout", holdout: true, examFormat: "open_short" } });
  await prisma.conceptMock.update({ where: { id: LS.mock.id }, data: { status: "ready", blueprint: js({ durationMin: 4, slots: [{ format: "open_short", points: 100, unitKind: "set", unitId: lset.id, itemId: li.id, fresh: false }] }) } });
  const lrid = ok(await startMock(LS.userId, LS.mock.id, 50, NOW))?.id ?? "-";
  // [owner, 2026-10-23] a list answer waits for the micro-grader whole (`concept-attempt-grade.ts › gradeAnswer`): stored as recordAttempt stores it
  const la = await prisma.conceptAttempt.create({ data: { userId: LS.userId, itemId: li.id, clientAttemptId: "list-1", rundeId: lrid, mockId: LS.mock.id, studyDay: TODAY, mode: "mock",
    climbContext: "mock", answerText: "Mittelwert\nMedan", status: "pending", grader: "micro" } });
  const lsub = await submitMock(LS.userId, lrid, NOW);
  const lt = await prisma.conceptTask.findFirst({ where: { userId: LS.userId, key: `gr:${la.id}` } });
  check("a pending list answer's micro grade is typed list, as in practice (SK12-03)", lsub.ok && lsub.enqueued && lt?.role === "grader_micro" && JSON.parse(lt.input).type === "list", lt?.input);
  const AP = await world("appeal", 1);
  const api = await AP.sc((await AP.unit("Mittelwert")).id);
  await assembleMock(AP.userId, AP.mock.id, NOW);
  const aprid = ok(await startMock(AP.userId, AP.mock.id, 60, NOW))?.id ?? "-";
  const apa = await recordAttempt(AP.userId, aprid, { itemId: api.id, clientAttemptId: "ap-1", choice: letterOf(0, optionOrder(api.id, 1, 2)) ?? "-", confidence: null, guessed: false,
    dontKnow: false, answerMs: 9_000 }, NOW);
  await submitMock(AP.userId, aprid, NOW);
  const ap1 = await mockRow(AP.mock.id);
  await prisma.conceptAttempt.update({ where: { id: apa.ok ? apa.response.attempt.id : "-" }, data: { verdict: "wrong" } });
  const ap2 = await mockResultView(AP.userId, aprid, new Date(NOW.getTime() + 60_000));
  check("all code-graded: settled at the submit (graded, 100); a grade moved later without a new gradedAt (an appeal) re-scores as it is read (0)",
    ap1.status === "graded" && ap1.score === 100 && ap2?.score === 0 && ap2.provisional === false && (await mockRow(AP.mock.id)).score === 0, { ap1: ap1.score, ap2 });
  // §5 the route
  console.log("§5 POST /api/concepts/runde/[id]");
  const route = fs.readFileSync(new URL("../src/app/api/concepts/runde/[id]/route.ts", import.meta.url), "utf8");
  const post = route.slice(route.indexOf("export async function POST")), get = route.slice(route.indexOf("export async function GET"), route.indexOf("export async function POST"));
  const submitAt = post.indexOf('if (body.action === "submit") {'), endAt = post.indexOf('if (body.action === "end") {');
  check("submit → submitMock; its refusals pass through; the grade kick only when it enqueued (after(), reason grade); the view, private no-store",
    submitAt > 0 && post.includes("const res = await submitMock(g.userId, id, now);") && post.includes("if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });")
      && /if \(res\.enqueued\) kickAfter\(g\.userId, "grade", req\);\s*return NextResponse\.json\(res\.view, \{ headers: NO_STORE \}\);/.test(post.slice(submitAt)) && /after\(async \(\) => \{\s*try \{\s*await startDrainIfIdle\(userId, reason, origin\);/.test(route));
  check("end on a mock sitting → 409 {error:\"mock\"} before endRunde can close it", endAt > submitAt && /if \(await mockRundeOf\(g\.userId, id\)\) return NextResponse\.json\(\{ error: "mock" \}, \{ status: 409 \}\);\s*const view = await endRunde\(g\.userId, id, now\);/.test(post));
  check("GET sets mockResult only for a mock sitting; the study paths as before", /if \(view\.mode === "mock"\) view\.mockResult = await mockResultView\(g\.userId, id, now\);/.test(get)
    && post.includes("res = await recordAttempt(g.userId, id, request, now);") && post.includes("res = await recordStudy(g.userId, id, body.itemId, now);") && route.includes('{ error: "Failed to save the answer" }, { status: 500 }'));
  check("the header names the submit and the mock's end", /POST \{action:"submit"\}/.test(route) && route.includes('a mock sitting answers 409 `{error:"mock"}`') && route.startsWith('export const dynamic = "force-dynamic";'));
}

main().catch((err) => { console.error(err); process.exit(1); });
