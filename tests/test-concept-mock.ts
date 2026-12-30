// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — a mock's blueprint on a database (`npm run test:conceptmock`):
 * `concept-mock-blueprint.ts › assembleMock` (the pool table, the units its exam covers, off and legacy adopted cores, deep
 * items by depth, a member's cue never a set's item, the fresh slots' facts, one blueprint per mock id, idempotent, a re-run
 * that completes the item moves, two racing assemblies) and the code role `assemble_mock` (`src/lib/team/team-mock.ts`: the
 * holdout calls as follow-ups with the next night's notBefore, ≤ 8 slots and ≤ 15 facts a call, the run's cap, proposed too,
 * anything else written nothing). A throwaway SQLite via `prisma db push`, no dotenv, no Turso, no model call; statistics only
 * (root rule 12). The sitting: tests/test-concept-mock-4.ts; submit, result, settling: -6.
 */
// SECTIONS (grep "  // §"):
//   §1 the pool table · §2 deep slots and adopted cores · §3 sets and the fresh slots' facts · §4 once, re-run, race · §5 assemble_mock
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-test-"));
  const dbUrl = `file:${path.join(dir, "mock.db")}`;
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
  console.log("\nconceptmock (tests/test-concept-mock.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { assembleMock, HOLDOUT_CORE_FACTS } = await import("../src/lib/concepts/concept-mock-blueprint");
  const { assembleMockModule } = await import("../src/lib/team/team-mock");
  const { mockKey, mockSlotId, parseBlueprint } = await import("../src/lib/concepts/concept-mocks");
  const { mockStart } = await import("../src/lib/concepts/concept-team-dag");
  const { ensureRun } = await import("../src/lib/concepts/concept-team-runs");
  const { enqueueTasks, readTask } = await import("../src/lib/concepts/concept-team-queue");
  const { nextNightStart } = await import("../src/lib/concepts/concept-team-periods");
  const { studyDayNumber, berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
  type Mix = Record<string, number>;

  const NOW = new Date("2026-11-10T09:00:00Z");   // Tuesday 10:00 Berlin, term
  const TODAY = studyDayNumber(NOW), E = TODAY + 30;
  let seq = 0;
  /** An account with one Exam of Statistik I in 30 days, its confirmed profile (`mix`, `minutes`) and a planned mock. */
  const world = async (tag: string, mix: Mix, minutes: number, status = "planned") => {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, language: "german", conceptsOverride: true, conceptEngine: "team" } });
    const exam = await prisma.exam.create({ data: { userId, semester: 1, subjectMain: SUBJ, date: berlinDateOfDay(E) } });
    await prisma.conceptModuleProfile.create({ data: { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", examId: exam.id, formatMix: js(mix), durationMin: minutes, confirmedAt: NOW } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, semester: 1, subjectMain: SUBJ, title: "Streuungsmaße", lane: "team", moduleCode: "M7", createdAt: berlinDateOfDay(TODAY - 20) } });
    const mock = await prisma.conceptMock.create({ data: { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", examId: exam.id, plannedDay: berlinDateOfDay(E - 7), status, durationMin: minutes } });
    const concept = (name: string, x: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, moduleCode: "M7", handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory", ...x },
    });
    const fact = (conceptId: string, subject: string, x: Record<string, unknown> = {}) => prisma.conceptFact.create({
      data: { userId, conceptId, lectureId: lecture.id, moduleCode: "M7", handle: `F${++seq}`, type: "definition", facet: "definition", tier: "T1", subject, value: `${subject} (Wert)`,
        text: `${subject}: Definition`, anchor: `${subject} ist definiert`, page: 2, status: "verified", verifiedBy: "flash", ...x },
    });
    const memory = (conceptId: string, unitKind: string, unitId: string, x: Record<string, unknown> = {}) => prisma.conceptMemory.create({
      data: { userId, conceptId, lectureId: lecture.id, semester: 1, subjectMain: SUBJ, moduleCode: "M7", unitKind, unitId, tier: "T1", phase: "review", stability: 6, reps: 2, ...x },
    });
    const item = (family: string, primary: { kind: string; id: string }, x: Record<string, unknown> = {}) => prisma.conceptItem.create({
      data: { userId, semester: 1, subjectMain: SUBJ, moduleCode: "M7", lectureId: lecture.id, family, lane: family === "deep" ? "depth" : "breadth", text: `Frage ${++seq}`,
        secret: js({ family }), targets: js({ facts: primary.kind === "fact" ? [primary.id] : [], sets: primary.kind === "set" ? [primary.id] : [], cores: primary.kind === "core" ? [primary.id] : [], procedures: [], edges: [], primary }),
        dedupeKey: `k${++seq}`, status: "live", ...x },
    });
    /** A fact unit: its concept, fact and memory row. */
    const factUnit = async (name: string, x: Record<string, unknown> = {}) => {
      const c = await concept(name);
      const f = await fact(c.id, name);
      await memory(c.id, "fact", f.id, x);
      return f;
    };
    return { userId, exam, lecture, mock, concept, fact, memory, item, factUnit };
  };
  const itemRow = (id: string) => prisma.conceptItem.findUniqueOrThrow({ where: { id } });
  const mockRow = (id: string) => prisma.conceptMock.findUniqueOrThrow({ where: { id } });
  const slotOf = <S extends { unitId: string }>(bp: { slots: S[] } | null | undefined, unitId: string): S | null => bp?.slots.find((s) => s.unitId === unitId) ?? null;

  // §1 the pool table
  console.log("§1 the pool table (sc 80 %, calc 20 %, 10 minutes)");
  const Q = await world("quick", { sc: 80, calc: 20 }, 10);
  const F = await Promise.all(["Varianz", "Standardabweichung", "Median", "Modus", "Spannweite", "Quartilsabstand"].map((n) => Q.factUnit(n)));
  const pc = await Q.concept("t-Test rechnen", { cardKind: "Procedure" });
  const proc = await prisma.conceptProcedure.create({ data: { userId: Q.userId, conceptId: pc.id, handle: "P1" } });
  await Q.memory(pc.id, "procedure", proc.id);
  const good = await Q.item("single_choice", { kind: "fact", id: F[0].id });
  const exposed = await Q.item("single_choice", { kind: "fact", id: F[1].id }, { exposures: 1 });
  const answered = await Q.item("single_choice", { kind: "fact", id: F[2].id });
  await prisma.conceptAttempt.create({ data: { userId: Q.userId, itemId: answered.id, clientAttemptId: "early", studyDay: TODAY - 3, status: "graded", verdict: "correct" } });
  const twinQ = await Q.item("single_choice", { kind: "fact", id: F[1].id }, { legacyQuestionId: "q-ladder-1" });
  const twinRole = await Q.item("single_choice", { kind: "fact", id: F[2].id }, { authorRole: "legacy" });
  const twinMode = await Q.item("single_choice", { kind: "fact", id: F[3].id }, { gradingMode: "legacy" });
  const retry = await Q.item("retry", { kind: "fact", id: F[3].id });
  const integration = await Q.item("integration", { kind: "fact", id: F[4].id });
  const chain = await Q.item("chain", { kind: "fact", id: F[5].id });
  const verifying = await Q.item("single_choice", { kind: "fact", id: F[4].id }, { status: "verifying" });
  const heldElsewhere = await Q.item("single_choice", { kind: "fact", id: F[5].id }, { status: "holdout", holdout: true });
  const muted = await Q.factUnit("Variationskoeffizient", { muted: true });
  const mutedItem = await Q.item("single_choice", { kind: "fact", id: muted.id });
  const otherConcept = await prisma.concept.create({ data: { userId: Q.userId, lectureId: Q.lecture.id, semester: 2, subjectMain: "Statistik II", handle: "K900", name: "Kovarianz", rank: "A", card: "{}", lane: "team" } });
  const otherFact = await Q.fact(otherConcept.id, "Kovarianz");
  await prisma.conceptMemory.create({ data: { userId: Q.userId, conceptId: otherConcept.id, lectureId: Q.lecture.id, semester: 2, subjectMain: "Statistik II", unitKind: "fact", unitId: otherFact.id } });
  const counter = [exposed, answered, twinQ, twinRole, twinMode, retry, integration, chain, verifying, heldElsewhere, mutedItem];
  const before = await Promise.all(counter.map((i) => itemRow(i.id)));

  const q1 = await assembleMock(Q.userId, Q.mock.id, NOW);
  const bp = q1?.blueprint;
  check("assembled: 6 sc slots (one per fact unit; the 7th and 8th had none) + the procedure's calc slot",
    q1?.created === true && bp?.slots.filter((s) => s.format === "sc").length === 6 && bp.slots.filter((s) => s.format === "calc").length === 1 && slotOf(bp, proc.id)?.format === "calc", bp);
  check("the never-exposed live single choice of a T1 fact fills its slot and moves to holdout (version + 1)",
    slotOf(bp, F[0].id)?.itemId === good.id && slotOf(bp, F[0].id)?.fresh === false
      && await itemRow(good.id).then((r) => r.status === "holdout" && r.holdout && r.version === 1));
  check("counter-cases never move: exposed, answered, a twin (legacyQuestionId / authorRole / gradingMode), a retry, an integration item, a chain, a draft, another mock's holdout",
    js((await Promise.all(counter.map((i) => itemRow(i.id)))).map((r) => [r.status, r.holdout, r.version])) === js(before.map((r) => [r.status, r.holdout, r.version])));
  check("…so the slots of F2–F6 are fresh (no item), the procedure's calc slot too", F.slice(1).every((f) => slotOf(bp, f.id)?.fresh === true && slotOf(bp, f.id)?.itemId === null)
    && slotOf(bp, proc.id)?.fresh === true);
  check("a muted unit and another subject's unit take no slot", !slotOf(bp, muted.id) && !slotOf(bp, otherFact.id));
  check("shrunk to its units: points renormalised to 100 (sc 12.5, calc 25), minutes 10 × 14/16 → 9",
    bp?.durationMin === 9 && Math.abs((bp?.slots.reduce((s, x) => s + x.points, 0) ?? 0) - 100) < 1e-6 && slotOf(bp, F[0].id)?.points === 12.5 && slotOf(bp, proc.id)?.points === 25, bp);
  const qMock = await mockRow(Q.mock.id);
  check("the mock: blueprint, minutes, planned → ready in one CAS", qMock.status === "ready" && qMock.durationMin === 9 && qMock.version === 1
    && js(parseBlueprint(qMock.blueprint)) === js(bp));
  check("fresh work: the five fresh sc slots, each with its fact — not the pool or calc slot",
    js((q1?.fresh ?? []).map((w) => [w.slotId, w.factIds]).sort()) === js(F.slice(1).map((f) => [`fact:${f.id}`, [f.id]]).sort()), q1?.fresh);

  // §2 deep slots and adopted cores
  console.log("§2 deep slots by depth; off, legacy and twin adopted cores");
  const D = await world("deep", { case: 100 }, 24);
  const adopted = { lane: "ladder", dialsAdoptedAt: berlinDateOfDay(TODAY - 9), tracked: true, trackedReason: "rank", kern: true };
  const kernUnit = async (name: string, x: Record<string, unknown> = {}, facts = 1) => {
    const c = await D.concept(name, { kern: true, ...x });
    for (let i = 0; i < facts; i++) await D.fact(c.id, `${name} ${i + 1}`, { ordinal: i });
    await D.memory(c.id, "core", c.id);
    return c;
  };
  const c1 = await kernUnit("Regression"), c2 = await kernUnit("Korrelation", {}, 2), c3 = await kernUnit("Varianzanalyse", adopted, 0);
  for (let i = 0; i < 14; i++) await D.fact(c3.id, `Varianzanalyse ${i + 1}`, { ordinal: i, tier: i < 3 ? "T2" : "T1" });
  const c3muted = await D.fact(c3.id, "Varianzanalyse stumm", { ordinal: 0, muted: true });
  const c3fuzzy = await D.fact(c3.id, "Varianzanalyse unscharf", { ordinal: 0, status: "anchored", match: "fuzzy" });
  const off = await kernUnit("Kovarianz", adopted), mutedCore = await kernUnit("Chi-Quadrat", { ...adopted, tracked: false, trackedReason: "muted" });
  await prisma.conceptMemory.updateMany({ where: { unitKind: "core", unitId: { in: [off.id, mutedCore.id] } }, data: { muted: true } });   // his mute (P13 DS-01)
  const legacy = await kernUnit("Konfidenzintervall", adopted, 0);
  await D.fact(legacy.id, "Konfidenzintervall", { status: "dropped" });
  const notKern = await kernUnit("Stichprobe", { kern: false });
  const procKern = await kernUnit("Rangsummen rechnen", { cardKind: "Procedure" });
  const d3 = await D.item("deep", { kind: "core", id: c1.id }, { conceptId: c1.id, depth: 3, form: "vignette" });
  const d4 = await D.item("deep", { kind: "core", id: c2.id }, { conceptId: c2.id, depth: 4, form: "transfer" });
  const twin = await D.item("deep", { kind: "core", id: c3.id }, { conceptId: c3.id, depth: 3, legacyQuestionId: "q-ladder-9", authorRole: "legacy", gradingMode: "legacy" });
  const offItems = await Promise.all([off, mutedCore, legacy, notKern, procKern].map((c) => D.item("deep", { kind: "core", id: c.id }, { conceptId: c.id, depth: 3 })));
  const d1 = await assembleMock(D.userId, D.mock.id, NOW);
  const dbp = d1?.blueprint;
  check("case slots only for Kern cores with a depth dial; off (his mute: the core row), legacy (no teachable fact), non-Kern and KIND Procedure cores take none",
    js(dbp?.slots.map((s) => s.unitId).sort()) === js([c1.id, c2.id, c3.id].sort()) && !!dbp?.slots.every((s) => s.format === "case"), dbp?.slots);
  check("depth 3 serves a case (→ holdout); depth 4 never a case (its slot fresh, its item live)",
    slotOf(dbp, c1.id)?.itemId === d3.id && (await itemRow(d3.id)).status === "holdout" && slotOf(dbp, c2.id)?.fresh === true && (await itemRow(d4.id)).status === "live");
  check("a twin of an adopted core never enters the pool", slotOf(dbp, c3.id)?.fresh === true && (await itemRow(twin.id)).status === "live");
  check("items of cores without a unit stay live", (await Promise.all(offItems.map((i) => itemRow(i.id)))).every((r) => r.status === "live" && !r.holdout));
  const work = new Map((d1?.fresh ?? []).map((w) => [w.slotId, w.factIds]));
  const c3facts = await prisma.conceptFact.findMany({ where: { conceptId: c3.id, muted: false, status: "verified" }, orderBy: { ordinal: "asc" } });
  const want = [...c3facts.filter((f) => f.tier === "T1"), ...c3facts.filter((f) => f.tier === "T2")].slice(0, HOLDOUT_CORE_FACTS).map((f) => f.id);
  check(`a fresh core slot: ≤ ${HOLDOUT_CORE_FACTS} teachable, unmuted facts, T1 first`,
    js(work.get(`core:${c3.id}`)) === js(want) && want.length === 12 && !want.includes(c3muted.id) && !want.includes(c3fuzzy.id), work.get(`core:${c3.id}`));
  check("…Korrelation's two facts; the pool slot no work", work.get(`core:${c2.id}`)?.length === 2 && !work.has(`core:${c1.id}`));
  const L = await world("long", { open_long: 100 }, 12);
  const l3 = await L.concept("Regression", { kern: true }), l4 = await L.concept("Korrelation", { kern: true });
  for (const c of [l3, l4]) { await L.fact(c.id, c.name); await L.memory(c.id, "core", c.id); }
  const li3 = await L.item("deep", { kind: "core", id: l3.id }, { conceptId: l3.id, depth: 3 });
  const li4 = await L.item("deep", { kind: "core", id: l4.id }, { conceptId: l4.id, depth: 4 });
  const lbp = (await assembleMock(L.userId, L.mock.id, NOW))?.blueprint;
  check("depth 4 serves a long answer; depth 3 never one",
    lbp?.slots.length === 1 && lbp.slots[0].format === "open_long" && lbp.slots[0].itemId === li4.id && (await itemRow(li4.id)).status === "holdout" && (await itemRow(li3.id)).status === "live", lbp);

  // §3 sets and the fresh slots' facts
  console.log("§3 sets: a member's cue is no item of its set");
  const S = await world("sets", { open_short: 100 }, 8);
  const set = async (name: string, members: { subject: string; x?: Record<string, unknown> }[]) => {
    const c = await S.concept(name);
    const s = await prisma.conceptFactSet.create({ data: { userId: S.userId, conceptId: c.id, lectureId: S.lecture.id, handle: `S${++seq}`, name, size: members.length, status: "complete" } });
    const rows = [];
    for (const [i, m] of members.entries()) rows.push(await S.fact(c.id, m.subject, { type: "sequence", setId: s.id, setPos: i + 1, ...m.x }));
    await S.memory(c.id, "set", s.id);
    return { s, rows };
  };
  const scales = await set("Skalenniveaus", [{ subject: "Nominalskala" }, { subject: "Ordinalskala" }, { subject: "Intervallskala", x: { status: "dropped" } }, { subject: "Verhältnisskala", x: { muted: true } }]);
  const lage = await set("Lagemaße", [{ subject: "Mittelwert" }, { subject: "Median" }]);
  const memberCue = await S.item("reverse_cue", { kind: "set", id: scales.s.id });
  const recall = await S.item("set_recall", { kind: "set", id: lage.s.id });
  const s1 = await assembleMock(S.userId, S.mock.id, NOW);
  check("one open_short slot per set: the list recall fills Lagemaße's (→ holdout); a member's cue booked on its set never fills the set's slot",
    slotOf(s1?.blueprint, lage.s.id)?.itemId === recall.id && (await itemRow(recall.id)).status === "holdout"
      && slotOf(s1?.blueprint, scales.s.id)?.fresh === true && (await itemRow(memberCue.id)).status === "live", s1?.blueprint);
  check("a fresh set slot: its teachable, unmuted members in list order",
    js(s1?.fresh) === js([{ slotId: `set:${scales.s.id}`, factIds: [scales.rows[0].id, scales.rows[1].id] }]), s1?.fresh);

  // §4 once, re-run, race
  console.log("§4 one blueprint per mock id; idempotent; a re-run completes the moves; two racing assemblies");
  const again = await assembleMock(Q.userId, Q.mock.id, NOW);
  check("a second call: created false, the same blueprint and work, nothing moved twice (the item's version stays 1)",
    again?.created === false && js(again.blueprint) === js(bp) && js(again.fresh) === js(q1?.fresh) && (await itemRow(good.id)).version === 1 && (await mockRow(Q.mock.id)).version === 1);
  await prisma.conceptItem.update({ where: { id: good.id }, data: { status: "live", holdout: false } });
  const rerun = await assembleMock(Q.userId, Q.mock.id, NOW);
  check("a re-run after the blueprint's CAS but before the move: created false, the item moved now",
    rerun?.created === false && (await itemRow(good.id)).status === "holdout");
  const held = await prisma.conceptItem.findMany({ where: { userId: Q.userId, holdout: true, id: { not: heldElsewhere.id } }, select: { id: true } });
  check("…nothing orphaned: the only other holdout item is the pool item", js(held.map((h) => h.id)) === js([good.id]));
  await prisma.conceptMock.update({ where: { id: Q.mock.id }, data: { blueprint: "{}", status: "planned" } });
  await prisma.conceptItem.update({ where: { id: good.id }, data: { status: "live", holdout: false } });
  const reborn = await assembleMock(Q.userId, Q.mock.id, NOW);
  check("the same mock id, units and pool → the same blueprint", reborn?.created === true && js(reborn.blueprint) === js(bp), reborn?.blueprint);
  const R = await world("race", { sc: 100 }, 3);
  const rf = await Promise.all(["Varianz", "Median", "Modus"].map((n) => R.factUnit(n)));
  const ri = await R.item("single_choice", { kind: "fact", id: rf[0].id });
  const [ra, rb] = await Promise.all([assembleMock(R.userId, R.mock.id, NOW), assembleMock(R.userId, R.mock.id, NOW)]);
  check("two racing assemblies: one created, both the stored blueprint, the item moved once",
    [ra?.created, rb?.created].filter(Boolean).length === 1 && js(ra?.blueprint) === js(rb?.blueprint)
      && js(parseBlueprint((await mockRow(R.mock.id)).blueprint)) === js(ra?.blueprint) && (await itemRow(ri.id)).version === 1);
  const gone = await world("gone", { sc: 100 }, 3);
  await gone.factUnit("Varianz");
  await prisma.exam.delete({ where: { id: gone.exam.id } });
  const ready = await world("ready-noblueprint", { sc: 100 }, 3, "ready");
  check("null: its exam gone, unassembled but not planned/proposed, a foreign mock",
    (await assembleMock(gone.userId, gone.mock.id, NOW)) === null && (await assembleMock(ready.userId, ready.mock.id, NOW)) === null
      && (await assembleMock(Q.userId, R.mock.id, NOW)) === null && (await mockRow(gone.mock.id)).blueprint === "{}");
  const empty = await world("empty", { sc: 100 }, 3);
  const e1 = await assembleMock(empty.userId, empty.mock.id, NOW);
  check("a module without a unit stores nothing (no slot, still planned, \"{}\")",
    e1?.created === false && e1.blueprint.slots.length === 0 && await mockRow(empty.mock.id).then((m) => m.status === "planned" && m.blueprint === "{}"));

  // §5 assemble_mock
  console.log("§5 the code role assemble_mock");
  const moduleRun = async (w: { userId: string; mock: { id: string } }, callCount = 0) => {
    const { run } = await ensureRun({ userId: w.userId, kind: "mock", periodKey: mockKey(w.mock.id), subjectMain: SUBJ, language: "german" }, mockStart(w.mock.id), NOW);
    if (callCount) await prisma.conceptRun.update({ where: { id: run.id }, data: { callCount } });
    const row = await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id, key: `mock:${w.mock.id}` } });
    const task = await readTask(row.id);
    const warnings: string[] = [];
    const ctx = { userId: w.userId, language: "german" as const, now: NOW, run: { ...run, callCount }, served: null, taskId: row.id, warn: (m: string) => warnings.push(m) };
    return { run, task: task as NonNullable<typeof task>, ctx, exec: (t = task as NonNullable<typeof task>) => assembleMockModule.run(ctx, t as never) };
  };
  const M = await world("module", { sc: 80, calc: 20 }, 10);
  const mf = await Promise.all(["Varianz", "Standardabweichung", "Median", "Modus", "Spannweite", "Quartilsabstand"].map((n) => M.factUnit(n)));
  const mpc = await M.concept("t-Test rechnen", { cardKind: "Procedure" });
  const mproc = await prisma.conceptProcedure.create({ data: { userId: M.userId, conceptId: mpc.id, handle: "P1" } });
  await M.memory(mpc.id, "procedure", mproc.id);
  const mItem = await M.item("single_choice", { kind: "fact", id: mf[0].id });
  const mr = await moduleRun(M);
  const out = await mr.exec();
  const ho = out.followUps;
  const night = nextNightStart(NOW.getTime());
  check("planned → ONE author_holdout call ho:<mockId> (group holdout, class 3) for the five fresh slots, not before the next night's 02:00",
    out.status === "done" && ho.length === 1 && ho[0].key === `ho:${M.mock.id}` && ho[0].role === "author_holdout" && ho[0].groupKey === "holdout" && ho[0].priorityClass === 3
      && ho[0].notBefore?.getTime() === night && night > NOW.getTime(), ho);
  const input = ho[0]?.input as { mockId: string; slotIds: string[]; factIds: string[] } | undefined;
  check("…its slots: the fresh fact slots, not the pool or calc slot",
    input?.mockId === M.mock.id && js([...(input?.slotIds ?? [])].sort()) === js(mf.slice(1).map((f) => `fact:${f.id}`).sort())
      && !input?.slotIds.includes(`fact:${mf[0].id}`) && !input?.slotIds.includes(`procedure:${mproc.id}`) && js([...(input?.factIds ?? [])].sort()) === js(mf.slice(1).map((f) => f.id).sort()));
  check("…the mock ready, its pool item holdout", (await mockRow(M.mock.id)).status === "ready" && (await itemRow(mItem.id)).status === "holdout");
  await enqueueTasks(mr.run, ho, NOW);
  await enqueueTasks(mr.run, ho, NOW);
  check("enqueued twice into the mock's run: once", (await prisma.conceptTask.count({ where: { runId: mr.run.id, role: "author_holdout" } })) === 1);
  const v = (await mockRow(M.mock.id)).version;
  const second = await mr.exec();
  check("a second run on the ready mock: a warning, nothing written", second.status === "done" && second.followUps.length === 0 && second.warnings.length === 1
    && (await mockRow(M.mock.id)).version === v);
  const retried = await mr.exec({ ...mr.task, attempts: 2 });
  await prisma.conceptTask.deleteMany({ where: { runId: mr.run.id, role: "author_holdout" } });
  const lost = await mr.exec();
  check("…a retry plans no slot a call holds; the call lost (died before it landed): ho:<mockId> again", !retried.followUps.length
    && js(lost.followUps.map((t) => t.key)) === js([`ho:${M.mock.id}`]) && (await enqueueTasks(mr.run, lost.followUps, NOW)).created.length === 1);
  const P = await world("proposed", { sc: 100 }, 2, "proposed");
  await Promise.all(["Varianz", "Median"].map((n) => P.factUnit(n)));
  const pOut = await (await moduleRun(P)).exec();
  check("a proposed mock is assembled too: it stays proposed, blueprint stored, its call planned",
    pOut.followUps.length === 1 && await mockRow(P.mock.id).then((m) => m.status === "proposed" && parseBlueprint(m.blueprint)?.slots.length === 2));
  for (const status of ["running", "submitted", "graded", "skipped"]) {
    const W = await world(`state-${status}`, { sc: 100 }, 2, status);
    const f = await W.factUnit("Varianz");
    const i = await W.item("single_choice", { kind: "fact", id: f.id });
    const o = await (await moduleRun(W)).exec();
    check(`a ${status} mock: done with a warning, nothing written`, o.status === "done" && o.followUps.length === 0 && o.warnings.some((w) => w.includes(status))
      && await mockRow(W.mock.id).then((m) => m.blueprint === "{}" && m.version === 0) && (await itemRow(i.id)).status === "live");
  }
  const unknown = await mr.exec({ ...mr.task, input: { mockId: "nope" } });
  check("an unknown mock id: done with a warning", unknown.status === "done" && unknown.followUps.length === 0 && /not found/.test(unknown.warnings[0] ?? ""));
  const C = await world("cap", { sc: 100 }, 12);
  await Promise.all(Array.from({ length: 12 }, (_, i) => C.factUnit(`Kennwert ${i + 1}`)));
  const cr = await moduleRun(C, 35);
  const cOut = await cr.exec();
  const slotsPer = cOut.followUps.map((t) => (t.input as { slotIds: string[] }).slotIds.length);
  check("12 fresh slots → two calls of ≤ 8 slots", js(cOut.followUps.map((t) => t.key)) === js([`ho:${C.mock.id}`, `ho:${C.mock.id}:1`]) && js(slotsPer) === js([8, 4]), slotsPer);
  check("the run's cap raised to 35 calls + 2 × 2 + 12 + 4 = 55 (was 40)", (await prisma.conceptRun.findUniqueOrThrow({ where: { id: cr.run.id } })).callCap === 55);
  const K = await world("facts", { case: 100 }, 12);
  for (const n of ["Regression", "Korrelation"]) {
    const c = await K.concept(n, { kern: true });
    for (let i = 0; i < 12; i++) await K.fact(c.id, `${n} ${i + 1}`, { ordinal: i });
    await K.memory(c.id, "core", c.id);
  }
  const kOut = await (await moduleRun(K)).exec();
  const factsPer = kOut.followUps.map((t) => (t.input as { factIds: string[] }).factIds.length);
  check("two fresh cores of 12 facts → two calls (≤ 15 facts a call)", js(factsPer) === js([12, 12]), factsPer);
  check("…the slot ids are the blueprint's", kOut.followUps.every((t) => (t.input as { slotIds: string[] }).slotIds.every((id) => /^core:/.test(id)))
    && js(kOut.followUps.flatMap((t) => (t.input as { slotIds: string[] }).slotIds).sort()) === js((parseBlueprint((await mockRow(K.mock.id)).blueprint)?.slots ?? []).map(mockSlotId).sort()));
}

main().catch((err) => { console.error(err); process.exit(1); });
