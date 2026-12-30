// @suite conceptgraphdb
// P15 — the review of review round 2 (2026-10-14), each finding with its counter-case, on a throwaway SQLite
// (tests/team-upload-harness.ts › openWorld; no model call). Statistics only („Statistik I“, „Statistik II“).
// SECTIONS (grep "  // §"): §1 the core's seed: the first the merges brought, its own, a Kern only · §2 a moved answer
// counts once in the v1 ReviewLog (a cut, a twin down a chain) · §3 the stale scan leaves a conflicted fact's row out ·
// §4 … and so does the load of another module's windows. The rows of the fact that stands: tests/test-concept-graph-db-12.ts.
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const W = await openWorld("concept-graph-db-13");
  const { prisma } = W;
  try {
    const [S, { applyMerge }, { replayUnit }, { upsertConceptReviewLog }, { recomputeUserWindows }, { berlinDateOfDay, berlinDayNumber, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-memory-replay"),
      import("../src/lib/concepts/concept-review-log"), import("../src/lib/concepts/concept-dial-schedule"), import("../src/lib/concepts/concept-days")]);
    type Mod = { semester: number; subjectMain: string; moduleCode: string };
    const M1: Mod = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" }, M2: Mod = { semester: 1, subjectMain: "Statistik II", moduleCode: "statistik-ii" };
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    let seq = 0;
    const lecture = (u: string, title: string, ago: number, m: Mod = M1) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...m, title, lane: "team", buildState: "ready", createdAt: date(T0 - ago) } });
    type C = { id: string; lectureId: string; semester: number; subjectMain: string; moduleCode: string };
    const concept = (u: string, l: { id: string; semester: number; subjectMain: string }, name: string, extra: object = {}) => prisma.concept.create({
      data: { userId: u, lectureId: l.id, semester: l.semester, subjectMain: l.subjectMain, moduleCode: l.subjectMain === M2.subjectMain ? M2.moduleCode : M1.moduleCode, handle: `K${++seq}`,
        name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", tier: "T1", cardRev: 1, buildState: "built", createdAt: date(T0 - 50 + seq), ...extra },
    });
    const fact = (u: string, c: C, type: string, facet: string, value: string, text: string, extra: object = {}) => prisma.conceptFact.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, moduleCode: c.moduleCode, handle: `F${++seq}`, type, facet, subject: "Varianz", value, text, anchor: text, page: seq % 9 + 1,
        status: "verified", match: "exact", tier: "T1", ...extra },
    });
    const row = (u: string, c: C, unitKind: string, unitId: string, extra: object = {}) => prisma.conceptMemory.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, semester: c.semester, subjectMain: c.subjectMain, moduleCode: c.moduleCode, unitKind, unitId, tier: "T1", phase: "review",
        reps: 3, stability: 6, lastReviewAt: date(T0 - 5), ladderDueDate: date(T0 + 3), nextReviewDate: date(T0 + 3), ...extra },
    });
    const tg = (x: object) => js({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...x });
    const memOf = (unitKind: string, unitId: string) => prisma.conceptMemory.findFirst({ where: { unitKind, unitId } });
    const edge = (u: string, from: C, to: C) => prisma.conceptEdge.create({ data: { userId: u, fromId: from.id, toId: to.id, type: "SAME_AS", basis: "name", origin: "linker",
      status: "proposed", fromModule: from.moduleCode, toModule: to.moduleCode } });
    /** His tap and the merge's resolve by code (no reviser reply). */
    const merge = async (u: string, e: { id: string }) => {
      const acc = await S.acceptMerge(u, e.id, NOW);
      if (acc.status !== "accepted") throw new Error(`not accepted: ${acc.status}`);
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge", periodKey: { startsWith: `merge:${e.id}:` } } });
      return applyMerge(u, JSON.parse(run.input), [], { taskId: `task-${++seq}`, now: NOW });
    };
    const DEF = ["definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."] as const;
    const LADDER = (level: number, due: number, ago: number) => ({ lane: "ladder", tracked: true, trackedReason: "user", level, phase: "review", lastGradedAt: date(T0 - ago),
      ladderDueDate: date(due), nextReviewDate: date(due), dialsAdoptedAt: date(T0 - 9), kern: true });
    const state = (m: { phase: string; stability: number; reps: number; ladderDueDate: Date | null; nextReviewDate: Date | null } | null) =>
      m && js([m.phase, m.stability, m.reps, m.ladderDueDate, m.nextReviewDate]);
    const FRESH = { phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: date(T0 + 1), nextReviewDate: date(T0 + 1) };

    // §1 the core's seed (r2 review DS-02, RQ-01, RQ-06): the first adopted ladder Kern the merges brought — never a later
    // one displacing it; a target's own seed; a concept taken out of the Kern seeds nothing
    console.log("§1 the core's seed");
    {
      const u = await W.mkUser();
      const [l1, l2, l3] = [await lecture(u, "VL 1 Lagemaße", 40), await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 3 Streuung II", 20)];
      const F = await concept(u, l2, "Varianz", LADDER(1, T0 + 1, 3));   // older, Stufe 1
      const E = await concept(u, l3, "Varianz", LADDER(4, T0 + 49, 10));   // newer, Stufe 4
      const Cc = await concept(u, l1, "Varianz");   // a team concept without a core row
      await fact(u, Cc, ...DEF);
      for (const x of [E, F]) {
        await row(u, x, "core", x.id, FRESH);
        await replayUnit(u, "core", x.id, [], NOW);   // its core as adoption seeded it, from its own ladder columns
      }
      const carried = await memOf("core", E.id);
      await merge(u, await edge(u, E, Cc));
      const afterE = await memOf("core", Cc.id);
      await merge(u, await edge(u, F, Cc));
      const afterF = await memOf("core", Cc.id);
      check("E (Stufe 4) merged first carries its core row onto C; F (older, Stufe 1) merged second leaves that state (its seed: E) — it read F's Stufe-1 seed",
        afterE?.id === carried?.id && state(afterE) === state(carried) && state(afterF) === state(carried) && afterF?.phase === "review", { carried: state(carried), afterF: state(afterF) });
      const later = await replayUnit(u, "core", Cc.id, [], NOW);
      check("… a later replay agrees (unchanged); F's row muted beside it", later.outcome === "unchanged" && (await memOf("core", F.id))?.muted === true, later.outcome);

      const v = await W.mkUser();
      const [m1, m2] = [await lecture(v, "VL 1 Lagemaße", 40), await lecture(v, "VL 2 Streuungsmaße", 30)];
      const T = await concept(v, m1, "Varianz", LADDER(3, T0 + 12, 6)), Sx = await concept(v, m2, "Varianz", { kern: true });
      await fact(v, T, ...DEF);
      const copied = await row(v, T, "core", T.id, { ...FRESH, ladderDueDate: date(T0 + 12), nextReviewDate: date(T0 + 12) });   // adoption's copy, version 0
      await row(v, Sx, "core", Sx.id, FRESH);   // a team Kern, never reviewed
      await merge(v, await edge(v, Sx, T));
      const own = await memOf("core", T.id);
      check("an adopted target (its own seed) and an unreviewed team Kern source: its copied core row untouched, still version 0", own?.version === 0
        && state(own) === state(copied), own);

      const w = await W.mkUser();
      const [n1, n2] = [await lecture(w, "VL 1 Lagemaße", 40), await lecture(w, "VL 2 Streuungsmaße", 30)];
      const team = await concept(w, n1, "Varianz", { kern: true }), out = await concept(w, n2, "Varianz", { ...LADDER(4, T0 + 40, 4), kern: false });
      await fact(w, team, ...DEF);
      const fresh = await row(w, team, "core", team.id, FRESH);
      await row(w, out, "core", out.id, { lastReviewAt: date(T0 - 4), ladderDueDate: date(T0 + 40), nextReviewDate: date(T0 + 40) });
      await merge(w, await edge(w, out, team));
      const t = await memOf("core", team.id);
      check("an adopted ladder source he took out of the Kern seeds nothing: the team Kern's core stays a new unit on its dates", t?.phase === "new" && state(t) === state(fresh), t);
    }

    // §2 an answer whose item moves lecture in step 8 counts once in the v1 ReviewLog (r2 review DS-03): the source
    // lecture's row of its day loses it, the target lecture's takes it — and his appeal later recomputes that one row
    console.log("§2 a moved answer counts once");
    {
      const u = await W.mkUser();
      const [l2, l5] = [await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 5 Streuung und Stichprobe", 9)];
      const target = await concept(u, l2, "Varianz"), source = await concept(u, l5, "Varianz"), other = await concept(u, l5, "Stichprobe");
      const D = T0 - 3;
      const item = (c: C) => prisma.conceptItem.create({ data: { userId: u, ...M1, lectureId: c.lectureId, conceptId: c.id, family: "reverse_cue", lane: "quick",
        text: "Wie heißt die mittlere quadrierte Abweichung?", secret: js({ family: "reverse_cue" }), targets: tg({}), dedupeKey: `q:${++seq}`, status: "live" } });
      const answer = (itemId: string, verdict: string) => prisma.conceptAttempt.create({ data: { userId: u, itemId, clientAttemptId: `ca-${++seq}`, studyDay: D,
        submittedAt: new Date(date(D).getTime() + 36e6), signalSentAt: date(D + 1), gradedAt: date(D), status: "graded", verdict, grader: "code", climbContext: "spaced" } });
      const mine = await answer((await item(source)).id, "wrong");
      await answer((await item(other)).id, "correct");
      await upsertConceptReviewLog(u, l5.id, D);   // as his signal on day D wrote it
      const logOf = (l: { id: string }) => prisma.reviewLog.findFirst({ where: { id: `cl_${l.id}_${D}` } });
      const head = (r: { feedback: string | null } | null) => r?.feedback?.split("\n")[0] ?? null;
      const pre = await logOf(l5);
      check("before: VL 5's row of day D counts both answers", head(pre) === "Konzept-Lernen: 2 Antworten, 1 richtig (50 %)" && !(await logOf(l2)));
      const e = await edge(u, source, target);
      await merge(u, e);
      const heads = async () => [head(await logOf(l5)), head(await logOf(l2))];
      const merged = await heads();
      check("after the merge: VL 5's row counts only the answer that stayed, VL 2's the moved one (it stayed counted under VL 5)",
        js(merged) === js(["Konzept-Lernen: 1 Antwort, 1 richtig (100 %)", "Konzept-Lernen: 1 Antwort, 0 richtig (0 %)"]), merged);
      // a cut between its two writes (P15 visual-check recheck REV-02, RECHK-02; a real cut after every write:
      // tests/test-concept-graph-db-9.ts): VL 2's row written first, VL 5's still as before — the resume counts it once again
      const was = pre as NonNullable<typeof pre>;
      await prisma.reviewLog.update({ where: { id: was.id }, data: { feedback: was.feedback, passed: was.passed, level: was.level, completedAt: was.completedAt } });
      await prisma.conceptEdge.update({ where: { id: e.id }, data: { status: "accepted" } });
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge" } });
      const again = await applyMerge(u, JSON.parse(run.input), [], { taskId: `task-${++seq}`, now: NOW });
      check("… cut between the two rows of a day and resumed: the double count repaired, each answer counted once", again.status === "applied" && js(await heads()) === js(merged), await heads());
      await prisma.conceptAttempt.update({ where: { id: mine.id }, data: { verdict: "correct" } });   // his appeal …
      await upsertConceptReviewLog(u, l2.id, D);   // … recomputes its item's lecture (`reviseAttemptSignal`)
      const rows = await prisma.reviewLog.findMany({ where: { userId: u } });
      check("his appeal of the moved answer: still one row per lecture, the answer counted once — passed under VL 2", rows.length === 2 && (await logOf(l2))?.passed === true
        && head(await logOf(l2)) === "Konzept-Lernen: 1 Antwort, 1 richtig (100 %)" && head(await logOf(l5)) === "Konzept-Lernen: 1 Antwort, 1 richtig (100 %)", rows.map((r) => [r.id, head(r)]));
    }

    // … also a twin's answer down a chain of merges (P15 visual-check recheck REV-03, RECHK-01): a twin keeps its concept, so
    // the second merge's source is not its concept — the day it moved lecture on is recomputed all the same
    {
      const u = await W.mkUser();
      const [l1, l2, l3] = [await lecture(u, "VL 1 Lagemaße", 40), await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 3 Streuung II", 20)];
      const [U, T, Sc] = [await concept(u, l1, "Varianz"), await concept(u, l2, "Varianz"), await concept(u, l3, "Varianz")];
      const D = T0 - 3;
      const twin = await prisma.conceptItem.create({ data: { userId: u, ...M1, lectureId: l3.id, conceptId: Sc.id, legacyQuestionId: "q-legacy-1", family: "deep", lane: "depth", depth: 1,
        gradingMode: "legacy", authorRole: "legacy", text: "Was ist die Varianz?", secret: js({ family: "deep", elements: [], ruleOut: null }),
        targets: tg({ cores: [Sc.id], primary: { kind: "core", id: Sc.id } }), dedupeKey: `twin:${++seq}`, status: "live" } });
      await prisma.conceptAttempt.create({ data: { userId: u, itemId: twin.id, clientAttemptId: `ca-${++seq}`, studyDay: D, submittedAt: new Date(date(D).getTime() + 36e6),
        signalSentAt: date(D + 1), gradedAt: date(D), status: "graded", verdict: "pass", grader: "deep", climbContext: "spaced" } });
      await upsertConceptReviewLog(u, l3.id, D);   // as his signal on day D wrote it
      await merge(u, await edge(u, Sc, T));
      await merge(u, await edge(u, T, U));
      const ids = async () => (await prisma.reviewLog.findMany({ where: { userId: u }, orderBy: { id: "asc" } })).map((r) => r.id);
      const after = await ids(), on = (await prisma.conceptItem.findUniqueOrThrow({ where: { id: twin.id } })).lectureId;
      await upsertConceptReviewLog(u, l1.id, D);   // his appeal recomputes the twin's lecture (`reviseAttemptSignal`)
      check("a twin of S answered under VL 3, merged S→T, then T→U: its day's row moved to VL 1 with it — one row, also after his appeal",
        on === l1.id && js(after) === js([`cl_${l1.id}_${D}`]) && js(await ids()) === js(after), { after: after.map((x) => x.replace(l1.id, "VL1").replace(l2.id, "VL2").replace(l3.id, "VL3")), on });
    }

    // §3 the stale scan leaves a conflicted fact's row out, as the re-plan does (r2 review COR-04, DS-06, RQ-03): a deck
    // read after the re-plan settles instead of re-planning the module every time until he picks a side
    console.log("§3 the stale scan and a conflicted fact's row");
    {
      const u = await W.mkUser();
      const c = await concept(u, await lecture(u, "VL 2 Streuungsmaße", 30), "Varianz");
      const SWEEP = { tier: "T2", sweepOnly: true, phase: "new", reps: 0, stability: 1, lastReviewAt: null, ladderDueDate: null, nextReviewDate: null };
      const ok = await fact(u, c, ...DEF, { tier: "T2" });
      const torn = await fact(u, c, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.", { tier: "T2", status: "conflicted" });
      const [rOk] = [await row(u, c, "fact", ok.id, SWEEP), await row(u, c, "fact", torn.id, SWEEP)];
      await prisma.exam.create({ data: { userId: u, semester: M1.semester, subjectMain: M1.subjectMain, label: "Klausur", date: date(T0 + 18) } });
      await recomputeUserWindows(u, NOW);
      const reads = [await recomputeUserWindows(u, NOW, { staleOnly: true }), await recomputeUserWindows(u, NOW, { staleOnly: true })].map((r) => r.modules);
      check("after the re-plan two deck reads re-plan nothing (they re-planned „1|Statistik I“ every time)", js(reads) === "[[],[]]", reads);
      await prisma.conceptMemory.update({ where: { id: rOk.id }, data: { examId: null } });   // the teachable row's plan goes stale
      const back = [await recomputeUserWindows(u, NOW, { staleOnly: true }), await recomputeUserWindows(u, NOW, { staleOnly: true })].map((r) => r.modules);
      check("counter: a teachable row's stale plan still makes its module stale once, then it settles", js(back) === js([["1|Statistik I"], []]), back);

      // … in the windows and sweeps scans too (P15 visual-check recheck RECHK-04): a conflicted row's open window, or its
      // sweep day, after its exam — no deck read re-plans it; the same row unconflicted is stale once, then settles
      for (const kind of ["window", "sweep"] as const) {
        for (const torn of [true, false]) {
          const v = await W.mkUser();
          const k = await concept(v, await lecture(v, "VL 2 Streuungsmaße", 30), "Varianz");
          const x = await prisma.exam.create({ data: { userId: v, semester: M1.semester, subjectMain: M1.subjectMain, label: "Klausur", date: date(T0 + 18) } });
          const f = await fact(v, k, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.", { tier: kind === "window" ? "T1" : "T2", ...(torn ? { status: "conflicted" } : {}) });
          await row(v, k, "fact", f.id, kind === "window" ? { examId: x.id, ladderDueDate: date(T0 + 30), nextReviewDate: date(T0 + 22), windowDay: date(T0 + 22) }
            : { ...SWEEP, examId: x.id, nextReviewDate: date(T0 + 22) });
          const two = [await recomputeUserWindows(v, NOW, { staleOnly: true }), await recomputeUserWindows(v, NOW, { staleOnly: true })].map((r) => r.modules);
          check(torn ? `a conflicted row's ${kind === "window" ? "open window" : "sweep day"} after its exam: two deck reads re-plan nothing`
            : `counter: the same ${kind} row unconflicted makes its module stale once, then it settles`, js(two) === js(torn ? [[], []] : [["1|Statistik I"], []]), two);
        }
      }
    }

    // §4 … and the re-plan's load of other modules' windows leaves it out too (r2 review RQ-07): a module re-planned next to
    // a conflicted fact's open window in another module places its window as if that row were not there
    console.log("§4 another module's conflicted window is no load");
    for (const conflicted of [true, false]) {
      const u = await W.mkUser();
      const [a, b] = [await lecture(u, "VL 2 Streuungsmaße", 30, M1), await lecture(u, "VL 3 Testtheorie", 28, M2)];
      const c1 = await concept(u, a, "Varianz"), c2 = await concept(u, b, "t-Test");
      const E1 = T0 + 15, E2 = T0 + 17;
      await prisma.exam.create({ data: { userId: u, ...{ semester: M1.semester, subjectMain: M1.subjectMain }, label: "Klausur I", date: date(E1) } });
      const x2 = await prisma.exam.create({ data: { userId: u, ...{ semester: M2.semester, subjectMain: M2.subjectMain }, label: "Klausur II", date: date(E2) } });
      const f1 = await fact(u, c1, ...DEF);
      const r1 = await row(u, c1, "fact", f1.id, { examId: null, ladderDueDate: date(T0 + 20), nextReviewDate: date(T0 + 20) });   // planned for no exam yet: stale
      const f2 = await fact(u, c2, "definition", "definition", "Mittelwertvergleich", "Der t-Test vergleicht Mittelwerte.", conflicted ? { status: "conflicted" } : {});
      await row(u, c2, "fact", f2.id, { examId: x2.id, windowDay: date(E1 - 2), ladderDueDate: date(T0 + 30), nextReviewDate: date(E1 - 2) });
      const res = await recomputeUserWindows(u, NOW, { staleOnly: true });
      const w = (await prisma.conceptMemory.findUniqueOrThrow({ where: { id: r1.id } })).windowDay;
      const at = w ? berlinDayNumber(w) - E1 : null;
      check(conflicted ? "Statistik I's window takes E−2, the day Statistik II's conflicted fact holds (no load: its dates wait for his pick)"
        : "counter: a live fact's window there is load — Statistik I's window moves off that day", js(res.modules) === js(["1|Statistik I"]) && (conflicted ? at === -2 : at !== null && at < -2),
        { modules: res.modules, at });
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-13): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
