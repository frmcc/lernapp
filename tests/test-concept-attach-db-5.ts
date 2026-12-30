// @suite conceptattachdb
/**
 * Kontrollfragen and seminar slides attached to a team upload, part 5 — §11 a focus T3 fact gets its quick item, run with
 * `npm run test:conceptattachdb`. A throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call; statistics
 * only (root rule 12).
 *   §11a the night's needs and quick work on the database (`src/lib/team/team-night-authoring.ts › nightNeeds`,
 *        `› authoringTasks`): without a spaced T3 fact both equal today's (pinned as computed before the change,
 *        2026-10-27); a focus id from the demand or from a slot that is no sweep (a `no_item` drop too; R0: keyed on the
 *        spaced row, never its marker) lets exactly that T3 fact through, a T3 sweep never, in the same chunks.
 *   §11b end to end: an attached Kontrollfragen file puts a Kern in front, the focus adds its T3 fact's spaced `add` row
 *        (amendment A1); the REAL night run on the drain (`plan_night`, the quick author and its blind check answered by
 *        `src/lib/team/team-fake.ts › scriptedGenerate`) writes ONE quick call holding that fact and a live cue booked on
 *        the `add` row, never on the Kern's core; answering it (`concept-memory-store.ts › applyAttemptSignal`) moves that
 *        row and leaves the core row as it was.
 */
import { MOD, check, drive, failures, mappingJson, openDb, world } from "./concept-attach-db-harness";
import { ManualClock } from "./team-upload-harness";

const js = (x: unknown) => JSON.stringify(x);
const B = (name: string, ...fields: string[]) => [`===${name}_START===`, ...fields, `===${name}_END===`].join("\n");

async function main() {
  const db = await openDb("concept-attach-db-5");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-5.ts: a focus T3 fact's quick item): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  for (const k of ["GCS_BUCKET_NAME", "CONCEPT_TEAM_SECRET", "CONCEPT_TEAM_BASE_URL", "NEXTAUTH_URL", "GEMINI_CLI_SESSIONS_PER_LOGIN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
  const A = await import("../src/lib/team/team-night-authoring");
  const F = await import("../src/lib/concepts/concept-focus-store");
  const { ensureNightRun } = await import("../src/lib/concepts/concept-team-runs");
  const { isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { studyDayNumber } = await import("../src/lib/concepts/concept-days");
  const { dayOf, targetsOf } = await import("../src/lib/concepts/concept-memory-events");
  const { applyAttemptSignal } = await import("../src/lib/concepts/concept-memory-store");
  const { rowsWithoutLiveItem, uncoveredRows } = await import("../src/lib/concepts/concept-item-rows");
  const { signalOf } = await import("../src/lib/concepts/concept-attempt-grade");
  const { runDrainSlice, lanesFor } = await import("../src/lib/team/team-drain");
  const { TEAM_ROLE_MODULES } = await import("../src/lib/team/team-registry");
  const { scriptedGenerate } = await import("../src/lib/team/team-fake");
  type Plan = import("../src/lib/concepts/concept-minutes").MinutePlan;
  type Slot = import("../src/lib/concepts/concept-plan-candidates").PlanSlot;
  type Demand = import("../src/lib/concepts/concept-rounds").AuthoringDemand;
  type Needs = import("../src/lib/team/team-night-authoring").NightNeeds;

  // §11a the night's needs and quick work
  console.log("§11a the night's needs and quick work: no foreground T3 fact, no change; a focus id lets exactly that one through");
  {
    const plan = { planned: [{ key: "fact:f1" }, { key: "fact:t3" }], dropped: [{ key: "fact:t4", reason: "no_item" }] } as unknown as Plan;
    const slot = (unitId: string, tier: string, kind: string, focus?: true) => ({ item: { kind, tier, unitKind: "fact", unitId, ...(focus ? { focus } : {}) }, need: { kind: "quick", factIds: [unitId] } });
    // spaced: the T3 slots plan a spaced row (an add row; `marked` false: one released answered), else T3 sweeps (bg rows)
    const slots = (spaced: boolean, marked = spaced) => new Map(Object.entries({
      "fact:f1": slot("f1", "T2", "review", true), "fact:t3": slot("t3", "T3", spaced ? "intake" : "sweep", marked || undefined),
      "fact:t4": slot("t4", "T3", spaced ? "review" : "sweep", marked || undefined),
    })) as unknown as Map<string, Slot>;
    const demand = (focusIds?: string[]) => ({ deep: [], discrimination: [], closed: [], holdout: [],
      quick: [{ lectureId: "L", factIds: ["t5"], setIds: ["s1"], ...(focusIds ? { focusIds } : {}) }] }) as Demand;
    const OFF = { deep: [], closed: [], quick: { factIds: ["f1", "t3", "t4", "t5"], setIds: ["s1"], coreIds: [] }, discrimination: [] };
    check("needs without a spaced T3 slot equal today's (a focus T2 slot, T3 sweeps add nothing; no focusIds key)", js(A.nightNeeds(plan, slots(false), demand())) === js(OFF),
      A.nightNeeds(plan, slots(false), demand()));
    const on = A.nightNeeds(plan, slots(true), demand(["t5"]));
    check("…a spaced T3 slot (planned or dropped as no_item) and the demand's focus ids are focus ids; the rest unchanged",
      js(on.quick.focusIds) === js(["t3", "t4", "t5"]) && js({ ...on, quick: { ...on.quick, focusIds: undefined } }) === js({ ...OFF, quick: { ...OFF.quick, focusIds: undefined } }), on.quick);
    check("…R0: without a marker (released answered) they are focus ids all the same", js(A.nightNeeds(plan, slots(true, false), demand()).quick.focusIds) === js(["t3", "t4"]));

    const w = await world(prisma, "pins");
    const L1 = await w.lecture(w.T - 14), L2 = await w.lecture(w.T - 7, "Streuungsmaße");
    const C = await w.concept(L1.id, "Lagemaße"), D = await w.concept(L2.id, "Streuung");
    const f = [await w.fact(C, "T2", { page: 4 }), await w.fact(C, "T1", { page: 5 }), await w.fact(C, "T3", { page: 2 }), await w.fact(D, "T2", { page: 1 }), await w.fact(D, "T3", { page: 3 })];
    const name = new Map(f.map((x, i) => [x.id, `f${i}`]));
    const quick = async (focusIds?: string[]) => (await A.authoringTasks(w.userId, { deep: [], closed: [], discrimination: [],
      quick: { factIds: f.map((x) => x.id), setIds: [], coreIds: [], ...(focusIds ? { focusIds } : {}) } } as Needs, new A.NightBudget(30))).quick
      .map((t) => ({ input: t.input as { lectureId: string; factIds: string[] }, t }))
      .map(({ input, t }) => ({ lecture: input.lectureId === L1.id ? "L1" : "L2", factIds: input.factIds.map((id) => name.get(id)), keys: Object.keys(input), priorityClass: t.priorityClass, priority: t.priority }));
    const keys = ["lectureId", "factIds", "setIds", "studyIds", "coreIds"];
    check("quick work without a focus id equals today's: T1 first, both T3 facts left out, class 3",
      js(await quick()) === js([{ lecture: "L1", factIds: ["f1", "f0"], keys, priorityClass: 3, priority: 80 }, { lecture: "L2", factIds: ["f3"], keys, priorityClass: 3, priority: 79 }]), await quick());
    check("…a focus id lets that T3 fact into its lecture's chunk in page order (the input's fields unchanged); the other T3 fact still never",
      js(await quick([f[2].id])) === js([{ lecture: "L1", factIds: ["f1", "f2", "f0"], keys, priorityClass: 3, priority: 80 }, { lecture: "L2", factIds: ["f3"], keys, priorityClass: 3, priority: 79 }]),
      await quick([f[2].id]));
    const r = (unitId: string, tier: string, more: object = {}) => ({ unitKind: "fact", unitId, tier, ...more });
    const rows = [r("a", "T1"), r("b", "T2"), r("c", "T3"), r("d", "T3", { sweepOnly: false }), r("e", "T3", { sweepOnly: true }),
      r("g", "T3", { sweepOnly: false }), r("h", "T2", { muted: true })];
    check("item coverage (`uncoveredRows`): T1/T2 as before, and every spaced T3 row (an add row d, one released answered g) — never a sweep-only or fieldless one",
      js(uncoveredRows(rows, new Set()).map((x) => x.unitId)) === js(["a", "b", "d", "g"]) && js(uncoveredRows(rows, new Set(["d", "g"])).map((x) => x.unitId)) === js(["a", "b"])
      && js(uncoveredRows(rows.filter((x) => !("sweepOnly" in x)), new Set()).map((x) => x.unitId)) === js(["a", "b"]));
  }

  // §11b end to end
  console.log("§11b end to end: the focus adds a T3 row, the night writes its cue on that row, an answer moves that row only");
  {
    const w = await world(prisma, "night-t3");
    const { T, at, date, userId } = w;
    const L1 = await w.lecture(T - 14, "Lagemaße");
    await prisma.conceptLecture.update({ where: { id: L1.id }, data: { buildState: "ready" } });
    const PAGE = ["Lagemaße", "Ein Lagemaß ist ein Kennwert für das Zentrum einer Verteilung.", "Die Spannweite ist die Differenz aus Maximum und Minimum."].join("\n");
    const src = await prisma.conceptSource.create({
      data: { userId, uploadId: L1.uploadId, ordinal: 1, name: "VL3 Lagemaße.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 3, semester: MOD.semester, subjectMain: MOD.subjectMain, sha256: "sha-vl3" },
    });
    await prisma.conceptSourcePage.create({ data: { sourceId: src.id, userId, page: 3, title: "Lagemaße", text: PAGE, words: 20 } });
    const K = await w.concept(L1.id, "Lagemaße", { kern: true, buildState: "built", pageFrom: 3, pageTo: 3 });
    const fDef = await w.fact(K, "T1", { sourceId: src.id, page: 3, subject: "Lagemaß", relation: "ist", value: "ein Kennwert für das Zentrum einer Verteilung",
      text: "Ein Lagemaß ist ein Kennwert für das Zentrum einer Verteilung.", anchor: "Ein Lagemaß ist ein Kennwert für das Zentrum einer Verteilung" });
    const fT3 = await w.fact(K, "T3", { sourceId: src.id, page: 3, facet: "example", subject: "Spannweite", relation: "ist", value: "die Differenz aus Maximum und Minimum",
      text: "Die Spannweite ist die Differenz aus Maximum und Minimum.", anchor: "Die Spannweite ist die Differenz aus Maximum und Minimum" });
    const reviewed = { phase: "review", stability: 20, reps: 3, lastReviewAt: at(T - 4), lastForm: "core", lastCorrect: true, ladderDueDate: date(T + 12), nextReviewDate: date(T + 12) };
    const core = await w.row(K, K.id, { unitKind: "core", ...reviewed });
    const defRow = await w.row(K, fDef.id, { ...reviewed, lastForm: "reverse" });
    await w.attach(L1.uploadId, mappingJson([L1.uploadId], [{ units: [K.id] }]));
    const NOW = at(T, 10);
    const on = await F.applyFocus(userId, MOD, NOW);
    const add = await prisma.conceptMemory.findFirst({ where: { userId, unitId: fT3.id } });
    const I = add ? dayOf(add.ladderDueDate) : null;
    check("fixture: the focus adds the Kern's T3 fact a spaced row (add, tier T3, both dates its intake day), nothing else",
      on.added === 1 && !!add && add.focus === "add" && add.tier === "T3" && !add.sweepOnly && add.phase === "new" && I !== null && dayOf(add.nextReviewDate) === I
      && (await prisma.conceptMemory.count({ where: { userId } })) === 3, { on, add });
    if (!add || I === null) return;

    const unserved = async () => (await rowsWithoutLiveItem(userId, [L1.id])).filter((x) => x.includes("Spannweite"));
    check("…before the night its row is named among the rows no live item serves", js(await unserved()) === js(["fact row „Die Spannweite ist die Differenz aus Maximum und Minimum.“ (T3) has no live item"]),
      await unserved());
    const night = I > T ? at(I - 1, 22) : at(T, 11);
    const clock = new ManualClock(night.getTime());
    const drainOpts = {
      registry: TEAM_ROLE_MODULES, lanes: async () => lanesFor([{ id: "L1", email: "l1@example.test" }]), benched: () => false,
      modelConfig: async () => ({ defaultModel: "gemini-cli-pro-latest", stepModels: {} }), rekick: async () => false,
    };
    const fake = scriptedGenerate({
      "author_quick:default": B("CUE", "FOR: {{FACT@VALUE: die Differenz aus Maximum und Minimum}}", "FORM: reverse", "TEXT: Wie heißt der Abstand zwischen dem größten und dem kleinsten Messwert?", "ALT: -", "KEY_ALT: -"),
      "item_check:default": B("RESULT", "ITEM: {{ITEM@CUE: Wie heißt der Abstand zwischen dem größten}}", "FITS: {{^@Spannweite — }}", "WHY: Die Beschreibung passt genau zu diesem Begriff."),
    });
    const run = await ensureNightRun(userId, isoOfDay(Math.max(I, studyDayNumber(night))), night, night);
    await drive(runDrainSlice(userId, clock, fake, drainOpts), clock);
    const tasks = await prisma.conceptTask.findMany({ where: { runId: run.id }, orderBy: { createdAt: "asc" } });
    const qa = tasks.filter((t) => t.role === "author_quick");
    const plan = tasks.find((t) => t.role === "plan_night");
    check("the night: plan_night, then ONE quick call holding the T3 fact (class 3) and its one blind check — no other author call",
      plan?.status === "done" && qa.length === 1 && js(JSON.parse(qa[0].input).factIds) === js([fT3.id]) && qa[0].priorityClass === 3 && qa[0].status === "done"
      && js(fake.calls.filter((c) => c.role !== "lead").map((c) => c.role)) === js(["author_quick", "item_check"]), { tasks: tasks.map((t) => [t.key, t.role, t.status, t.error]), calls: fake.calls.map((c) => c.key) });
    const items = await prisma.conceptItem.findMany({ where: { userId, conceptId: K.id } });
    const cue = items.find((i) => targetsOf(i.targets).facts.includes(fT3.id));
    check("…its cue went live, booked on the add row (primary the T3 fact, no core in its targets)",
      !!cue && cue.status === "live" && cue.family === "reverse_cue" && js(targetsOf(cue.targets).primary) === js({ kind: "fact", id: fT3.id }) && targetsOf(cue.targets).cores.length === 0,
      items.map((i) => [i.family, i.status, i.targets, i.rejectReason]));
    check("…and is no longer named unserved", (await unserved()).length === 0);
    if (!cue) return;

    const before = await Promise.all([core, defRow].map((r) => prisma.conceptMemory.findUniqueOrThrow({ where: { id: r.id } })));
    const when = at(I, 12);
    const attempt = await prisma.conceptAttempt.create({
      data: { userId, itemId: cue.id, clientAttemptId: "c-t3", rundeId: "r-t3", studyDay: I, climbContext: "spaced", status: "graded", grader: "code", verdict: "correct", submittedAt: when },
    });
    const signal = await applyAttemptSignal(signalOf(attempt, cue, 1));
    const after = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: add.id } });
    const others = await Promise.all([core, defRow].map((r) => prisma.conceptMemory.findUniqueOrThrow({ where: { id: r.id } })));
    check("answering it moves the add row (its unit, reviewed now), never the Kern's core row or the core fact's row",
      signal.applied && js(signal.units.map((u) => [u.kind, u.id])) === js([["fact", fT3.id]]) && after.lastReviewAt?.getTime() === when.getTime() && after.version > add.version
      && js(others.map((r) => [r.version, r.lastReviewAt, r.nextReviewDate])) === js(before.map((r) => [r.version, r.lastReviewAt, r.nextReviewDate])),
      { signal, after: [after.phase, after.reps, after.lastReviewAt], others: others.map((r) => [r.unitKind, r.version]) });
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
