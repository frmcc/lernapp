// @suite teamupload
/**
 * Konzept-Lernen team engine — P16, the go-live policy (orchestrator notes: P16 decisions items 5–6, the owner's question of
 * 2026-10-14) on a database (tests/team-upload-harness.ts; no model call). Statistics and maths only (root rule 12).
 * §1 SYS-13 ≡ X15 c: `concept-team-contract.ts › itemLinkAllowance`; §2 `concept-team-allowance.ts › grantItemLinkAllowance` on
 * runs; §3 its callers `team-code-roles.ts › quickFollowUps` and `› runC2`; §4 the six-page upload with its cap lowered to its
 * knowledge calls (SK16-01); §5 `concept-team-intake.ts › activeModulesOf` in `› uploadCapsFor` against the policy's own
 * formulas; §6 `concept-labels.ts › tierLabels` (the T3 literals tests/test-concept-library-5.ts derives from).
 */
// SECTIONS (grep "    // §")
import type { ReduceContext, TaskRecord } from "../src/lib/concepts/concept-team-types";
import type { RunKind } from "../src/lib/concepts/concept-team-contract";
import { BUILD_GAP, BUILD_NOTHING, BUILD_UNITS, ManualClock, T0, U_RANGE, U_SD, U_VAR, check, finish, openWorld, readerReply } from "./team-upload-harness";

async function main() {
  const w = await openWorld("team-golive-p16");
  const { prisma, REG, model, mkUser, upload } = w;
  try {
    const { TEAM_ITEM_LINK_CALLS_MIN, TEAM_ITEM_LINK_CALLS_PER_TOPIC, TEAM_RUN_CAPS, itemLinkAllowance } = await import("../src/lib/concepts/concept-team-contract");
    const { grantItemLinkAllowance: grant } = await import("../src/lib/concepts/concept-team-allowance");
    const { createRun, readRun } = await import("../src/lib/concepts/concept-team-runs");
    const { bumpCallCount, enqueueTasks } = await import("../src/lib/concepts/concept-team-queue");
    const { barrierModule, quickFollowUps } = await import("../src/lib/team/team-code-roles");
    const { commitCardRevision } = await import("../src/lib/concepts/concept-fact-store");
    const { C2_KEY } = await import("../src/lib/concepts/concept-team-dag");
    const { TEAM_TASK_ERRORS } = await import("../src/lib/concepts/concept-team-policy");
    const { activeModulesOf, uploadCapsFor } = await import("../src/lib/quiz/concept-team-intake");
    const P = await import("../src/lib/concepts/concept-policy");
    (P.CONCEPT_POLICY.linker as { on: boolean }).on = true;
    const { TERM_WS2026, budgetFor, parseCalendar } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDayNumber, studyDayNumber } = await import("../src/lib/concepts/concept-days");
    const { TIER_LABEL, label, tierLabels } = await import("../src/lib/concepts/concept-labels");
    const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    const G = (allowance: number, callCap: number, raised: boolean) => ({ allowance, callCap, raised });
    const NOW = new Date(T0);
    const capOf = async (id: string) => { const r = await prisma.conceptRun.findUniqueOrThrow({ where: { id } }); return { cap: r.callCap, count: r.callCount }; };
    const setCount = (id: string, callCount: number) => prisma.conceptRun.update({ where: { id }, data: { callCount } });
    const bumps = async (id: string, n: number) => { const out: boolean[] = []; for (let i = 0; i < n; i++) out.push(await bumpCallCount(id)); return out; };

    // §1 the arithmetic
    console.log("§1 the allowance");
    const table: [number, number][] = [[1, 24], [2, 24], [3, 30], [5, 50], [12, 120], [0, 24], [Number.NaN, 24], [-2, 24], [2.7, 24], [3.9, 30], [Number.POSITIVE_INFINITY, 24]];
    check("1, 2 → 24; 3 → 30; 5 → 50; 12 → 120; 0, NaN, −2, ∞ count 1 topic; a fraction its whole ones (2.7 → 24, 3.9 → 30)",
      table.every(([t, want]) => itemLinkAllowance(t) === want) && TEAM_ITEM_LINK_CALLS_PER_TOPIC === 10 && TEAM_ITEM_LINK_CALLS_MIN === 24, table.map(([t]) => itemLinkAllowance(t)));

    // §2 grants on runs
    console.log("§2 grants on runs");
    const u = await mkUser();
    let seq = 0;
    const mkRun = async (kind: RunKind, callCap: number, callCount: number) => {
      const key = `p16-${kind}-${++seq}`;
      const { run } = await createRun({ userId: u, kind, ...(["upload", "import", "sheet"].includes(kind) ? { jobId: key } : { periodKey: key }), callCap }, [], NOW);
      await setCount(run.id, callCount);
      return run.id;
    };
    const first = await mkRun("upload", 40, 40);
    const g1 = await grant(first, 1), g1Again = await grant(first, 1);
    check("the first item plan at callCount = callCap = 40 → 64", eq(g1, G(24, 64, true)), g1);
    check("…a crash replay at the same callCount re-applies max(): 64, never 88", eq(g1Again, G(24, 64, false)) && (await capOf(first)).cap === 64, g1Again);

    const r11 = await mkRun("upload", 40, 31);
    const p1 = await grant(r11, 1);
    const more = await bumps(r11, 4);
    const c2 = await grant(r11, 2);
    const itemsAndLinks = await bumps(r11, 15 + 3);
    const afterItems = await capOf(r11);
    const tail = await bumps(r11, 7);
    check("run 11's shape: the first item plan at 31 of 40 → 55", eq(p1, G(24, 55, true)), p1);
    check("…two knowledge calls, the first author and its check (35), then c2 with 2 topics → 59", more.every(Boolean) && eq(c2, G(24, 59, true)), c2);
    check("…its 15 item and 3 link calls all counted (53 of 59; 40 refuses 13)", itemsAndLinks.every(Boolean) && eq(afterItems, { cap: 59, count: 53 }), afterItems);
    check("…and it still stops: 6 more calls, the 7th refused", eq(tail, [true, true, true, true, true, true, false]) && eq(await capOf(r11), { cap: 59, count: 59 }), tail);

    const runaway = await mkRun("upload", 40, 40);
    const c2a = await grant(runaway, 1), c2b = await grant(runaway, 1);
    const loop = await bumps(runaway, 25);
    check("a runaway: c2 at 40 → 64, a second c2 at the same count leaves it; 24 calls counted, the 25th refused",
      eq([c2a, c2b], [G(24, 64, true), G(24, 64, false)]) && loop.slice(0, 24).every(Boolean) && !loop[24] && eq(await capOf(runaway), { cap: 64, count: 64 }), { c2a, c2b });

    const fixed: Record<string, unknown> = {};
    for (const kind of ["sheet", "night", "merge"] as const) {
      const id = await mkRun(kind, TEAM_RUN_CAPS[kind], TEAM_RUN_CAPS[kind]);
      const before = await prisma.conceptRun.findUniqueOrThrow({ where: { id } });
      const g = await grant(id, 3);
      fixed[kind] = { g, untouched: eq(before, await prisma.conceptRun.findUniqueOrThrow({ where: { id } })), refused: !(await bumpCallCount(id)) };
    }
    check("sheet, night and merge runs at their fixed caps: not raised, the row untouched, the next call refused",
      (["sheet", "night", "merge"] as const).every((k) => eq(fixed[k], { g: G(30, TEAM_RUN_CAPS[k], false), untouched: true, refused: true })), fixed);
    const gi = await grant(await mkRun("import", 40, 38), 3), gone = await grant("p16-no-such-run", 2);
    check("…an import is granted like an upload (38 + 30); a run that is gone: nothing written", eq([gi, gone], [G(30, 68, true), G(24, 0, false)]), { gi, gone });
    const both = await mkRun("upload", 40, 30);
    const [ga, gb] = await Promise.all([grant(both, 1), grant(both, 5)]);
    check("two grants at once (1 and 5 topics at 30 calls): the larger wins in either order — 80",
      (await capOf(both)).cap === 80 && eq(gb, G(50, 80, true)) && [54, 80].includes(ga.callCap), { ga, gb });

    // Another writer (a mock's raise, the import caps) moves the cap between the read and the write.
    const delegate = prisma.conceptRun as unknown as { updateMany: (a: unknown) => Promise<{ count: number }> };
    const updateMany = delegate.updateMany, warn = console.warn, warned: string[] = [];
    try {
      const moved = await mkRun("upload", 40, 40);
      let cas = 0;
      delegate.updateMany = async (a) => {
        if (++cas === 1) await prisma.conceptRun.update({ where: { id: moved }, data: { callCap: 50 } });
        return updateMany.call(delegate, a);
      };
      const gm = await grant(moved, 1);
      check("a cap moved under the first write (40 → 50) is read again: 64 at the second try", eq(gm, G(24, 64, true)) && cas === 2 && (await capOf(moved)).cap === 64, { gm, cas });
      const stuck = await mkRun("upload", 40, 40);
      cas = 0;
      delegate.updateMany = async () => { cas++; return { count: 0 }; };
      console.warn = (...a: unknown[]) => { warned.push(a.map(String).join(" ")); };
      const gs = await grant(stuck, 1);
      check("…one moving under every write: 3 tries (two re-reads), then left with a warning",
        eq(gs, G(24, 40, false)) && cas === 3 && warned.length === 1 && /no allowance granted/.test(warned[0]) && (await capOf(stuck)).cap === 40, { gs, cas, warned });
    } finally {
      delegate.updateMany = updateMany;
      console.warn = warn;
    }

    // §3 the two grant points on a hand-built upload
    console.log("§3 the two grant points");
    const v = await mkUser();
    const own = { userId: v, semester: 1, subjectMain: "Statistik II" };
    const built = async (UP: string, cap: number, count: number, lectures: [string, [string, string][]][]) => {
      await createRun({ userId: v, kind: "upload", jobId: UP, callCap: cap, subjectMain: "Statistik II", input: { uploadId: UP } }, [], NOW);
      await setCount(UP, count);
      const source = await prisma.conceptSource.create({ data: { ...own, uploadId: UP, ordinal: 0, name: `${UP}.pdf`, mimeType: "application/pdf", format: "pdf", pageCount: lectures.length, sha256: UP } });
      const units: string[] = [];
      for (const [i, [title, facts]] of lectures.entries()) {
        const page = i + 1, lines = facts.map(([s, x]) => `${s}: ${x}`);
        const lecture = await prisma.conceptLecture.create({ data: { ...own, uploadId: UP, title, lane: "team", buildState: "building" } });
        await prisma.conceptSourcePage.create({ data: { sourceId: source.id, userId: v, page, title, text: [title, ...lines].join("\n"), words: 8 * lines.length } });
        const unit = await prisma.concept.create({ data: {
          ...own, lectureId: lecture.id, rank: "A", card: "{}", lane: "team", runId: UP, buildState: "pending", handle: `K${page}`, name: title, kind: "Definition",
          cardKind: "Definition", kern: false, tier: "T1", pageFrom: page, pageTo: page,
        } });
        for (const [j, [subject, value]] of facts.entries()) {
          await prisma.conceptFact.create({ data: {
            userId: v, conceptId: unit.id, lectureId: lecture.id, runId: UP, sourceId: source.id, handle: `F${page}${j}`, type: "definition", facet: "definition", tier: "T1",
            subject, relation: ":", value, text: lines[j], anchor: lines[j], page, status: "verified", match: "exact",
          } });
        }
        units.push(unit.id);
      }
      return units;
    };
    const runC2 = async (runId: string) => {
      const ctx: ReduceContext = { userId: v, language: "german", now: NOW, run: (await readRun(runId))!, served: null, taskId: `task-c2-${runId}`, warn: () => {} };
      const task = { id: ctx.taskId, runId, key: C2_KEY, role: "barrier", status: "running", input: { uploadId: runId, stage: "c2" } } as unknown as TaskRecord<never>;
      return (await barrierModule.run(ctx, task)).commits;
    };

    const A = "up-p16-points";
    const unitsA = await built(A, 40, 40, [
      ["Kovarianz", [["Kovarianz", "misst den gemeinsamen Verlauf zweier Merkmale"]]], ["Korrelation", [["Korrelationskoeffizient", "ist die normierte Kovarianz"]]], ["Regression", []],
    ]);
    await commitCardRevision(v, unitsA[0], "build", null, NOW);
    const notYet = await quickFollowUps(v, A, A, false);
    const capNotYet = (await capOf(A)).cap;
    const plan1 = await quickFollowUps(v, A, A, true);
    check("no call planned (one fact waiting, no flush): no grant, 40", !notYet.length && capNotYet === 40, notYet.length);
    check("the first plan (one built unit of 3 lectures) grants 3 topics: 40 + 30 = 70 (after the built filter: 64)",
      plan1.length === 1 && plan1[0].role === "author_quick" && (await capOf(A)).cap === 70, await capOf(A));
    await enqueueTasks({ id: A, userId: v }, plan1, NOW);
    await setCount(A, 50);
    await commitCardRevision(v, unitsA[1], "build", null, NOW);
    const plan2 = await quickFollowUps(v, A, A, true);
    check("…a later plan (a `qa:` call before it) grants nothing: 70 at 50 calls", plan2.length === 1 && (await capOf(A)).cap === 70, await capOf(A));
    await enqueueTasks({ id: A, userId: v }, plan2, NOW);
    await setCount(A, 55);
    const outA = await runC2(A), againA = await runC2(A);
    check("c2 grants on the calls spent: 55 + 30 (3 lectures) = 85, metric `allowance` 15", outA?.allowance === 15 && (await capOf(A)).cap === 85, outA);
    check("…a replay of c2 at the same callCount: 85, `allowance` 0", againA?.allowance === 0 && (await capOf(A)).cap === 85, againA);

    const B = "up-p16-c2-first";
    await built(B, 40, 40, [["Standardfehler", [["Standardfehler", "ist die Standardabweichung der Stichprobenmittelwerte"]]]]);
    const outB = await runC2(B);
    check("c2 as the first plan (its card committed there): one `qa:` call, 40 + 24 = 64, `allowance` 24",
      outB?.quick === 1 && outB.allowance === 24 && (await capOf(B)).cap === 64, outB);

    const N = "up-p16-night-preview";
    await commitCardRevision(v, (await built(N, 40, 0, [["Median", [["Median", "teilt die geordnete Stichprobe in zwei Hälften"]]]]))[0], "build", null, NOW);
    const { run: night } = await createRun({ userId: v, kind: "night", periodKey: "item-preview:p16", callCap: 30 }, [], NOW);
    await setCount(night.id, 30);
    const nightPlan = await quickFollowUps(v, night.id, N, true);
    check("a night run planning first questions (the item preview): its call returned, both caps untouched",
      nightPlan.length === 1 && eq(await capOf(night.id), { cap: 30, count: 30 }) && (await capOf(N)).cap === 40, await capOf(night.id));

    // §4 one upload, its cap lowered to its knowledge calls
    console.log("§4 the upload with its cap lowered (SK16-01)");
    const script = { "reader:#1": readerReply(4, [U_VAR, U_SD]), "reader:#2": readerReply(6, [U_RANGE]), "builder:#1": BUILD_UNITS, "builder:#2": BUILD_GAP, "builder:#3": BUILD_NOTHING };
    const ms = { reader: 20_000, builder: 30_000, verifier: 10_000, linker: 60_000 };
    const ITEM_ROLES = new Set(["author_quick", "item_check", "linker"]);
    const knowledgeOf = (calls: readonly string[]) => calls.filter((r) => !ITEM_ROLES.has(r)).length;
    const world = async () => {
      const id = await mkUser();
      await prisma.conceptLecture.create({ data: { userId: id, uploadId: `old-${id}`, semester: 1, subjectMain: "Statistik I", title: "VL 1 Lagemaße", status: "ready" } });
      return id;
    };
    const outcomeOf = async (userId: string, jobId: string) => {
      const items = await prisma.conceptItem.findMany({ where: { userId }, select: { family: true, status: true } });
      return { run: await prisma.conceptRun.findUniqueOrThrow({ where: { id: jobId } }), tasks: await prisma.conceptTask.findMany({ where: { runId: jobId } }),
        live: items.filter((i) => i.status === "live").map((i) => i.family).sort() };
    };
    const base = await world(), clock0 = new ManualClock(T0);
    const m0 = model(clock0, script, ms);
    const o0 = await outcomeOf(base, (await upload(base, clock0, m0.gen)).jobId);
    const K = knowledgeOf(m0.calls);
    check("the baseline: 7 knowledge calls (the goal reader's among them), items live, its cap 40 + 1 for the goal reader (a grant never lowers one)",
      K === 7 && o0.run.status === "done" && o0.live.length > 0 && o0.run.callCap === TEAM_RUN_CAPS.upload + 1, { K, cap: o0.run.callCap });

    const low = await world(), clock1 = new ManualClock(T0);
    // A holder: set from the model's callback.
    const seen: { lowered: Promise<number> | null; author: Promise<{ c2: string; count: number; cap: number }> | null } = { lowered: null, author: null };
    let authorClaimed: () => void = () => {};
    const claimed = new Promise<void>((resolve) => { authorClaimed = resolve; });
    const m1 = model(clock1, script, ms, (role) => {
      // At the run's first call (right after intake) the cap holds only the knowledge calls.
      seen.lowered ??= prisma.conceptRun.updateMany({ where: { userId: low, kind: "upload" }, data: { callCap: K } }).then((r) => r.count);
      if (role === "author_quick") seen.author ??= (async () => {
        const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: low, kind: "upload" } });
        const c2Row = await prisma.conceptTask.findUnique({ where: { runId_key: { runId: run.id, key: C2_KEY } } });
        authorClaimed();
        return { c2: c2Row?.status ?? "-", count: run.callCount, cap: run.callCap };
      })();
    });
    // SK16-01 made certain: c2 waits until the first quick author's call is counted (≤ 10 manual minutes: a refused one cannot hang).
    const barrier = REG.barrier;
    REG.barrier = { ...barrier, run: async (ctx: ReduceContext, task: TaskRecord<never>) => {
      if (task.key === C2_KEY && ctx.userId === low) await Promise.race([claimed, clock1.sleep(600_000)]);
      return barrier.run(ctx, task);
    } } as typeof barrier;
    let jobId: string;
    try {
      jobId = (await upload(low, clock1, m1.gen)).jobId;
    } finally {
      REG.barrier = barrier;
    }
    const o1 = await outcomeOf(low, jobId);
    const at = await (seen.author ?? Promise.resolve(null));
    const failed = o1.tasks.filter((t) => t.error === TEAM_TASK_ERRORS.cap || t.status !== "done");
    check("the cap lowered to the 7 knowledge calls; the same 7 ran", (await (seen.lowered ?? Promise.resolve(0))) === 1 && knowledgeOf(m1.calls) === K, m1.calls);
    check("SK16-01: the first quick author claimed before c2 ran, at callCount == the lowered cap, the first plan's 7 + 24 in place",
      at !== null && at.c2 !== "done" && at.count === K + 1 && at.cap === K + 24, at);
    check("…authored and checked, never failed „Aufrufgrenze erreicht“: every task done, the run done", !failed.length && o1.run.status === "done",
      failed.map((t) => `${t.key}:${t.status}:${t.error}`));
    check("…its items live as in the baseline", o1.live.length > 0 && eq(o1.live, o0.live), { low: o1.live, base: o0.live });
    check("…every call within the cap (≥ 7 + 24), the linker counted",
      o1.run.callCap >= K + 24 && o1.run.callCount <= o1.run.callCap && o1.run.callCount === m1.calls.length && m1.calls.includes("linker"), { cap: o1.run.callCap, count: o1.run.callCount });

    // §5 the first-week fallback
    console.log("§5 the first-week fallback (16 content pages)");
    const policyCal = { ...P.CONCEPT_POLICY.calendar, intakeCap: P.CONCEPT_POLICY.planner.intakeCap };
    const today = studyDayNumber(NOW);
    const weekly = (calendar: string | null, examDays: number[] = []) => {
      const cal = parseCalendar(calendar, TERM_WS2026, examDays, policyCal);
      return Array.from({ length: 7 }, (_, i) => budgetFor(today + i, cal, new Set(examDays))).reduce((a, b) => a + b, 0);
    };
    /** The policy's formulas: uploads and pages a week from the fallback (or measured). */
    const formulas = (weeklyMinutes: number, rate: { fallback: number } | { uploads: number; pages: number }, daysToExam: number | null = null) => {
      const uploadsPerWeek = "fallback" in rate ? P.uploadsPerWeekOf([], rate.fallback) : rate.uploads;
      const pagesPerWeek = "fallback" in rate ? P.pagesPerWeekOf([], rate.fallback) : rate.pages;
      const mpu = weeklyMinutes / uploadsPerWeek;
      const caps = { t1Cap: P.t1CapOf({ weeklyMinutes, uploadsPerWeek, daysToExam, contentPages: 16, pagesPerWeek }), t2Cap: P.t2CapOf({ uploadsPerWeek, contentPages: 16, pagesPerWeek }),
        fullSlots: P.fullSlotsOf({ minutesPerUpload: mpu, daysToExam }), t2Spaced: P.factRoleOf("T2", P.CONCEPT_POLICY.facts, mpu) === "spaced" };
      return { caps, mpu };
    };
    const capsOf = async (userId: string, subjectMain = "Statistik I") => {
      const c = await uploadCapsFor(userId, subjectMain, NOW, 16);
      return { caps: { t1Cap: c.t1Cap, t2Cap: c.t2Cap, fullSlots: c.fullSlots, t2Spaced: c.t2Spaced }, kernCap: c.kernCap, contentPages: c.contentPages };
    };
    const lectures = (userId: string, modules: string[], semester = 1) => Promise.all(modules.map((subjectMain, i) =>
      prisma.conceptLecture.create({ data: { userId, uploadId: `up-${userId}-${semester}-${i}`, semester, subjectMain, title: `VL ${i + 1}`, lane: "team", buildState: "ready" } })));
    const profiles = (userId: string, rows: [string, number][], semester = 1) => Promise.all(rows.map(([subjectMain, teil]) =>
      prisma.conceptModuleProfile.create({ data: { userId, semester, subjectMain, moduleCode: subjectMain.toLowerCase().replace(/\s+/g, "-"), teil } })));
    const THREE = ["Statistik I", "Statistik II", "Lineare Algebra"];
    const W0 = weekly(null);

    const one = await mkUser();
    await lectures(one, ["Statistik I", "Statistik I"]);
    await profiles(one, [["Statistik I", 1], ["Statistik I", 2]]);
    const capsOne = await capsOf(one), f1 = formulas(W0, { fallback: 1 });
    check("one module (two lectures, two Teil profiles), no exam, no completed week: 1 active module", (await activeModulesOf(one, "Statistik I")) === 1);
    check("…t1Cap = t1UploadCeiling (40); t2Cap, fullSlots, t2Spaced from the formulas with fallback 1 (HEAD's: fallback 0 → 1)",
      capsOne.caps.t1Cap === P.CONCEPT_POLICY.facts.t1UploadCeiling && capsOne.caps.t1Cap === 40 && eq(capsOne.caps, f1.caps) && eq(formulas(W0, { fallback: 0 }), f1)
      && capsOne.contentPages === 16, capsOne);

    const three = await mkUser();
    await lectures(three, THREE);
    const capsThree = await capsOf(three), f3 = formulas(W0, { fallback: 3 });
    check("three active modules by their lectures: the formulas with fallback 3 (minutesPerUpload = weekly ÷ 3)",
      (await activeModulesOf(three, "Statistik I")) === 3 && eq(capsThree.caps, f3.caps) && f3.mpu === W0 / 3, capsThree);
    check("…a 16-page deck no longer gets the T1 ceiling; the Kern cap and page count stay",
      capsThree.caps.t1Cap < capsOne.caps.t1Cap && capsThree.kernCap === capsOne.kernCap && capsThree.contentPages === 16);
    const byProfile = await mkUser();
    await profiles(byProfile, [["Statistik I", 0], ["Statistik II", 1], ["Statistik II", 2], ["Lineare Algebra", 0]]);
    check("three by their profiles alone (Statistik II twice, Teil I and II): 3, the same values",
      (await activeModulesOf(byProfile, "Statistik I")) === 3 && eq((await capsOf(byProfile)).caps, f3.caps));
    const newModule = await mkUser();
    await lectures(newModule, ["Statistik I", "Statistik II"]);
    check("the upload's own new module counts: lectures in Statistik I and II, an upload to Lineare Algebra → 3",
      (await activeModulesOf(newModule, "Lineare Algebra")) === 3 && eq((await capsOf(newModule, "Lineare Algebra")).caps, f3.caps));
    const otherTerm = await mkUser();
    await prisma.appConfig.update({ where: { userId: otherTerm }, data: { currentSemester: 2 } });
    await lectures(otherTerm, ["Statistik II", "Lineare Algebra"], 1);
    await profiles(otherTerm, [["Lineare Algebra", 0]], 1);
    const otherOne = await activeModulesOf(otherTerm, "Statistik I");
    await lectures(otherTerm, ["Statistik II"], 2);
    check("another semester's rows never count: 1, then 2 with a current one", otherOne === 1 && (await activeModulesOf(otherTerm, "Statistik I")) === 2);
    const bare = (await prisma.user.create({ data: { email: "p16-bare@example.test" } })).id;
    await lectures(bare, ["Statistik II", "Lineare Algebra"]);
    check("no AppConfig: semester 1 (the column default), 2 + the upload's own = 3", (await activeModulesOf(bare, "Statistik I")) === 3);

    const CAL45 = JSON.stringify({ v: 1, weekdayMinutes: [45, 45, 45, 45, 45, 45, 45] });
    const W45 = weekly(CAL45), flipOne = await mkUser(), flipThree = await mkUser();
    for (const id of [flipOne, flipThree]) await prisma.appConfig.update({ where: { userId: id }, data: { conceptCalendar: CAL45 } });
    await lectures(flipThree, THREE);
    const [g451, g453] = [formulas(W45, { fallback: 1 }), formulas(W45, { fallback: 3 })];
    const spacedAt = P.CONCEPT_POLICY.facts.t2SpacedMinutesPerUpload;
    check("a 45-minute week: one module keeps T2 spaced, three flip it to sweeps (minutesPerUpload below t2SpacedMinutesPerUpload)",
      W45 === 7 * 45 && g451.caps.t2Spaced && !g453.caps.t2Spaced && g453.mpu < spacedAt && g451.mpu >= spacedAt
      && eq((await capsOf(flipOne)).caps, g451.caps) && eq((await capsOf(flipThree)).caps, g453.caps), [g451, g453]);

    const exam = (userId: string, subjectMain: string, day: string) => prisma.exam.create({ data: { userId, semester: 1, subjectMain, date: new Date(`${day}T08:00:00Z`) } });
    const dayOf = (day: string) => berlinDayNumber(new Date(`${day}T08:00:00Z`));
    const D3 = ["2027-02-10", "2027-02-12", "2027-02-15"], days2 = D3.slice(0, 2).map(dayOf), days3 = D3.map(dayOf);
    const examTwo = await mkUser();
    await lectures(examTwo, THREE);
    for (const i of [0, 1]) await exam(examTwo, THREE[i], D3[i]);
    const fEx = formulas(weekly(null, days2), { fallback: 3 }, days2[0] - today);
    check("exams ahead for 2 modules and 3 active: fallback 3, not 2 (daysToExam from Statistik I's exam)",
      eq((await capsOf(examTwo)).caps, fEx.caps) && !eq(fEx.caps, formulas(weekly(null, days2), { fallback: 2 }, days2[0] - today).caps), fEx);
    const examThree = await mkUser();
    for (const [i, m] of THREE.entries()) await exam(examThree, m, D3[i]);
    check("…exams ahead for 3 modules, only the upload's own active: still 3 (as before P16)",
      (await activeModulesOf(examThree, "Statistik I")) === 1 && eq((await capsOf(examThree)).caps, formulas(weekly(null, days3), { fallback: 3 }, days3[0] - today).caps));

    const measured = await mkUser();
    await lectures(measured, THREE);
    for (const day of ["2026-10-06", "2026-10-08"]) {
      await prisma.conceptRun.create({ data: {
        userId: measured, kind: "upload", status: "done", priorityClass: 1, callCap: 40, input: JSON.stringify({ contentPages: 30 }), createdAt: new Date(`${day}T10:00:00Z`),
      } });
    }
    const fWeek = formulas(W0, { uploads: 2, pages: 60 }), gotWeek = (await capsOf(measured)).caps;
    check("a completed week (2 uploads of 30 pages) wins over 3 active modules: 2 a week, 60 pages",
      eq(gotWeek, fWeek.caps) && !eq(fWeek.caps, f3.caps), { gotWeek, fWeek });

    // §6 the T3 copy
    console.log("§6 the T3 copy");
    const T12 = { T1: { de: "Kern der Vorlesung", en: "core of the lecture" }, T2: { de: "wichtig", en: "important" } };
    check("t3Role \"library\" (the policy's): T3 „nur in der Bibliothek — wird nicht abgefragt“ / \"library only — never asked\"", P.CONCEPT_POLICY.facts.t3Role === "library"
      && eq(TIER_LABEL, tierLabels("library")) && eq(TIER_LABEL, { ...T12, T3: { de: "nur in der Bibliothek — wird nicht abgefragt", en: "library only — never asked" } }));
    check("\"sweep\": the copy before P16, „nur vor der Klausur“ / \"only before the exam\"; T1, T2 the same",
      eq(tierLabels("sweep"), { ...T12, T3: { de: "nur vor der Klausur", en: "only before the exam" } }));
    const legend = (de: boolean) => (["T1", "T2", "T3"] as const).map((t) => `${t}: ${label(TIER_LABEL, t, de)}`).join(" · ");
    check("the tier chip's tip (ConceptFactList's legend)", legend(true) === "T1: Kern der Vorlesung · T2: wichtig · T3: nur in der Bibliothek — wird nicht abgefragt"
      && legend(false) === "T1: core of the lecture · T2: important · T3: library only — never asked", [legend(true), legend(false)]);
  } finally {
    w.close();
  }
  finish("test-team-golive-p16.ts");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
