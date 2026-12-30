// @suite conceptgraphdb
// P16 review — the lecture delete's re-home (`concept-merge-rehome.ts › rehomeMergesBeforeDelete`, `› rerenderAfterDelete`;
// `concept-merge-survivor.ts › settleSurvivor`) through real merges (`concept-merge-store.ts › acceptMerge`,
// `concept-merge-apply.ts › applyMerge`) on a throwaway SQLite (tests/team-upload-harness.ts › openWorld; no model call): a
// chain of merges deleted lecture by lecture (COR-01), the module rule (DS16-2, RQ-01 e), the engine gate (DS16-1; ungranted
// and no AppConfig row: PRIORMUT-2) and a failed engine lookup (DS16R2-1), what a survivor keeps (RQ-01 a–d, R9; its handed-back row's module copies, DS16R2-3).
// Statistics only („Statistik I“, „Methodenlehre“).
// SECTIONS (grep "  // §"): §1 a chain, lecture by lecture · §2 the module rule · §3 under „Leiter“ · §4 what a survivor keeps
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail).slice(0, 3000)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const DATES = ["phase", "stability", "reps", "lapses", "lastReviewAt", "ladderDueDate", "nextReviewDate", "examId", "windowDay", "tier", "sweepOnly"] as const;
type Mod = { semester: number; subjectMain: string; moduleCode: string };
const STAT: Mod = { semester: 1, subjectMain: "Statistik I", moduleCode: "statistik-i" };

async function main() {
  const W = await openWorld("concept-graph-db-17");
  const { prisma } = W;
  try {
    // [owner, 2026-10-20] the graph's visible half is off in the app (`CONCEPT_POLICY.connections`); this file pins it as it comes back when on
    ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.connections as { on: boolean }).on = true;
    const [M, { applyMerge }, { deleteLecture }, R, { loadPlanData }, { fetchConceptDeck }, { berlinDateOfDay, studyDayNumber }] = await Promise.all([
      import("../src/lib/concepts/concept-merge-store"), import("../src/lib/concepts/concept-merge-apply"), import("../src/lib/concepts/concept-store"),
      import("../src/lib/concepts/concept-merge-rehome"), import("../src/lib/concepts/concept-plan-load"), import("../src/lib/concepts/concept-queries"),
      import("../src/lib/concepts/concept-days")]);
    const NOW = new Date(Date.UTC(2026, 9, 14, 9)), T0 = studyDayNumber(NOW), date = (d: number) => berlinDateOfDay(d);
    const ZERO = { rehomed: [], survivors: [], unretired: 0, unconflicted: 0, promoted: 0, rowsBack: 0, itemsMoved: 0, setsCleared: 0 };
    let seq = 0;
    type C = { id: string; lectureId: string };
    /** His account on engine "team" (the grant on). */
    const teamUser = async () => { const u = await W.mkUser(); await prisma.appConfig.update({ where: { userId: u }, data: { conceptsOverride: true } }); return u; };
    const lecture = (u: string, title: string, ago: number, m: Mod = STAT) =>
      prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...m, title, status: "ready", lane: "team", buildState: "ready", createdAt: date(T0 - ago) } });
    const concept = (u: string, l: { id: string }, name: string, extra: object = {}, m: Mod = STAT) => prisma.concept.create({
      data: { userId: u, lectureId: l.id, ...m, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Construct", tier: "T1", cardRev: 1, buildState: "built",
        pageFrom: 3, pageTo: 5, ...extra },
    });
    const fact = (u: string, c: C, type: string, facet: string, value: string, text: string, extra: object = {}) => prisma.conceptFact.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, moduleCode: STAT.moduleCode, handle: `F${++seq}`, type, facet, subject: "Varianz", value, text, anchor: text,
        page: seq % 9 + 1, status: "verified", match: "exact", tier: "T1", ...extra },
    });
    const row = (u: string, c: C, unitKind: string, unitId: string, extra: object = {}, m: Mod = STAT) => prisma.conceptMemory.create({
      data: { userId: u, conceptId: c.id, lectureId: c.lectureId, ...m, unitKind, unitId, tier: "T1", phase: "review", reps: 3, stability: 6, lastReviewAt: date(T0 - 5),
        ladderDueDate: date(T0 + 3), nextReviewDate: date(T0 + 3), ...extra },
    });
    const merge = async (u: string, from: { id: string; moduleCode: string }, to: { id: string; moduleCode: string }) => {
      const e = await prisma.conceptEdge.create({ data: { userId: u, fromId: from.id, toId: to.id, type: "SAME_AS", basis: "name", origin: "linker", status: "proposed",
        fromModule: from.moduleCode, toModule: to.moduleCode } });
      const acc = await M.acceptMerge(u, e.id, NOW);
      if (acc.status !== "accepted") throw new Error(`not accepted: ${acc.status}`);
      const run = await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "merge", periodKey: { startsWith: `merge:${e.id}:` } } });
      const out = await applyMerge(u, JSON.parse(run.input), [], { taskId: `task-${++seq}`, now: NOW });
      if (out.status !== "applied") throw new Error(`merge ${out.status}`);
      return out;
    };
    const conceptOf = (id: string) => prisma.concept.findUnique({ where: { id } });
    const factOf = (id: string) => prisma.conceptFact.findUnique({ where: { id } });
    const memOf = (unitKind: string, unitId: string) => prisma.conceptMemory.findFirst({ where: { unitKind, unitId } });
    const rowOf = (id: string) => prisma.conceptMemory.findUnique({ where: { id } });
    const dates = (r: Record<string, unknown> | null | undefined) => js(DATES.map((k) => r?.[k]));
    const planned = async (u: string) => new Set((await loadPlanData(u, NOW, T0 + 60)).rows.map((r) => r.unitId));
    /** Concepts merged into one that no longer exists (hidden for good). */
    const orphans = async (u: string) => {
      const all = await prisma.concept.findMany({ where: { userId: u }, select: { id: true, mergedIntoId: true } });
      return all.filter((c) => c.mergedIntoId && !all.some((x) => x.id === c.mergedIntoId)).map((c) => c.id);
    };
    const DEF = ["definition", "definition", "mittlere quadrierte Abweichung", "Die Varianz ist die mittlere quadrierte Abweichung vom Mittelwert."] as const;

    // §1 a chain deleted lecture by lecture (COR-01): X(VL 3) → A(VL 2) → B(VL 1); VL 1 goes, then VL 2
    console.log("§1 a chain, lecture by lecture");
    {
      const u = await teamUser();
      const [L1, L2, L3] = [await lecture(u, "VL 1 Lagemaße", 50), await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 3 Stichprobe", 9)];
      const [B, A, X] = [await concept(u, L1, "Varianz"), await concept(u, L2, "Varianz"), await concept(u, L3, "Stichprobenvarianz")];
      const fB = await fact(u, B, "property", "measured_by", "Quadrat der Standardabweichung", "Die Varianz ist das Quadrat der Standardabweichung.");
      const fA = await fact(u, A, "property", "conditions", "metrische Daten", "Die Varianz setzt metrische Daten voraus.");
      const fX = await fact(u, X, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      const fX2 = await fact(u, X, "property", "conditions", "erwartungstreu", "Die Stichprobenvarianz ist erwartungstreu.");
      await row(u, B, "fact", fB.id); await row(u, A, "fact", fA.id);
      const [rX, rX2] = [await row(u, X, "fact", fX.id, { stability: 9, ladderDueDate: date(T0 + 6), nextReviewDate: date(T0 + 5) }), await row(u, X, "fact", fX2.id)];
      await merge(u, X, A);
      await merge(u, A, B);
      const onB = async (id: string) => { const f = await factOf(id); return f?.conceptId === B.id && f.lectureId === L3.id && f.status === "verified"; };
      check("the world: X merged into A, A into B; X's facts on B with their lecture", (await conceptOf(X.id))?.mergedIntoId === A.id && (await conceptOf(A.id))?.mergedIntoId === B.id
        && (await onB(fX.id)) && (await onB(fX2.id)), [await factOf(fX.id), await factOf(fX2.id)]);
      await deleteLecture(u, L1.id, NOW);
      check("VL 1 deleted: B re-homed onto A's lecture (its only source); A and B now share VL 2", (await conceptOf(B.id))?.lectureId === L2.id && (await conceptOf(A.id))?.lectureId === L2.id
        && !(await factOf(fB.id)) && js(await orphans(u)) === "[]");
      const r = await R.rehomeMergesBeforeDelete(u, L2.id, NOW);
      check("VL 2's re-home: A first (its source X stands off VL 2), then B in the next round (its source A has left)", js(r.rehomed) === js([A.id, B.id])
        && js(r.survivors) === js([B.id]), r);
      await deleteLecture(u, L2.id, NOW);
      const [b, a, x] = [await conceptOf(B.id), await conceptOf(A.id), await conceptOf(X.id)];
      check("B stands on VL 3 unmerged; A and X on VL 3 still merged down the chain; no concept merged into a deleted one",
        b?.lectureId === L3.id && b.mergedIntoId === null && a?.lectureId === L3.id && a.mergedIntoId === B.id && x?.lectureId === L3.id && x.mergedIntoId === A.id
        && js(await orphans(u)) === "[]", [b?.lectureId, a?.lectureId, x?.lectureId]);
      const [gX, gX2, mX, mX2] = [await factOf(fX.id), await factOf(fX2.id), await rowOf(rX.id), await rowOf(rX2.id)];
      check("X's facts of the surviving VL 3 stay on B, verified, their rows with both dates and their state; A's fact of VL 2 goes",
        gX?.conceptId === B.id && gX.lectureId === L3.id && gX.status === "verified" && gX2?.conceptId === B.id && gX2.status === "verified" && mX?.unitId === fX.id
        && mX.conceptId === B.id && !mX.muted && dates(mX) === dates(rX) && mX2?.conceptId === B.id && dates(mX2) === dates(rX2) && !(await factOf(fA.id)), { gX, gX2, mX, mX2 });
      const plan = await planned(u);
      check("… and the next team deck plans them", plan.has(fX.id) && plan.has(fX2.id), [...plan]);
      check("B's card re-rendered with VL 2's note", (await prisma.conceptCardRevision.findFirst({ where: { conceptId: B.id }, orderBy: { rev: "desc" } }))?.note === R.lectureDeletedNote(L2.id));
    }
    {
      // a target with two sources: one on the deleted lecture that moves first, one elsewhere — it waits for the first
      const u = await teamUser();
      const [L1, L2, L3, L4] = [await lecture(u, "VL 1 Lagemaße", 50), await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 3 Stichprobe", 9),
        await lecture(u, "VL 4 Schätzer", 5)];
      const [B, A, X, Wc] = [await concept(u, L1, "Varianz"), await concept(u, L2, "Varianz"), await concept(u, L3, "Stichprobenvarianz"), await concept(u, L4, "Varianz")];
      await merge(u, X, A);
      await merge(u, A, B);
      await merge(u, Wc, B);
      await deleteLecture(u, L1.id, NOW);
      const r = await R.rehomeMergesBeforeDelete(u, L2.id, NOW);
      check("both on VL 2 with a source off it: A moves first, then B onto its earliest merge's source's new lecture (VL 3), not onto VL 4",
        js(r.rehomed) === js([A.id, B.id]) && (await conceptOf(B.id))?.lectureId === L3.id && (await conceptOf(A.id))?.lectureId === L3.id, [r.rehomed, (await conceptOf(B.id))?.lectureId]);
    }

    // §2 the module rule (DS16-2, RQ-01 e): another semester of the module takes the lecture's semester; another module keeps its own
    console.log("§2 the module rule");
    for (const cross of [false, true]) {
      const u = await teamUser();
      const other: Mod = cross ? { semester: 2, subjectMain: "Methodenlehre", moduleCode: "methodenlehre" } : { ...STAT, semester: 2 };
      const [L0, L1] = [await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, cross ? "VL 3 Messen und Skalen" : "VL 2 Streuungsmaße (Wiederholung)", 9, other)];
      const T = await concept(u, L0, "Varianz", { kern: true, cardKind: "Definition" }), S = await concept(u, L1, "Varianz", { cardKind: "Definition" }, other);
      const own = await fact(u, T, ...DEF);
      await row(u, T, "fact", own.id);
      const kept = await fact(u, S, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      await row(u, S, "fact", kept.id, {}, other);
      const proc = await prisma.conceptProcedure.create({ data: { userId: u, conceptId: T.id, handle: "P1" } });
      const [core, pr] = [await row(u, T, "core", T.id, { stability: 12, ladderDueDate: date(T0 + 9), nextReviewDate: date(T0 + 8) }),
        await row(u, T, "procedure", proc.id, { stage: 2, ladderDueDate: date(T0 + 4), nextReviewDate: date(T0 + 4) })];
      await merge(u, S, T);
      await deleteLecture(u, L0.id, NOW);
      const [t, c, p] = [await conceptOf(T.id), await rowOf(core.id), await rowOf(pr.id)];
      const want = cross ? STAT : other;
      const same = (x: { semester: number; subjectMain: string; moduleCode: string } | null) => !!x && x.semester === want.semester && x.subjectMain === want.subjectMain
        && x.moduleCode === STAT.moduleCode;
      check(cross ? "another module: the target moves onto its lecture but keeps semester, subject and code — and so do its core and procedure rows (both dates kept)"
        : "the module in another semester: the target, its core and procedure rows take that lecture's semester and subject (both dates kept)",
      t?.lectureId === L1.id && same(t) && c?.lectureId === L1.id && same(c) && dates(c) === dates(core) && p?.lectureId === L1.id && same(p) && dates(p) === dates(pr),
      { t: t && [t.semester, t.subjectMain, t.moduleCode], c: c && [c.semester, c.subjectMain, c.moduleCode], p: p && [p.semester, p.subjectMain] });
    }

    // §3 under „Leiter“ (DS16-1): a rollback's delete re-homes nothing — as at P15; under "team" the adopted Kern moves
    console.log("§3 under „Leiter“");
    for (const engine of ["ladder", "team"] as const) {
      const u = await teamUser();
      const [L0, L1] = [await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 5 Streuung und Stichprobe", 9)];
      const T = await concept(u, L0, "Varianz");
      const S2 = await concept(u, L1, "Varianz (Leiter)", { lane: "ladder", tracked: true, trackedReason: "user", level: 4, phase: "review", cycle: 2, lastGradedAt: date(T0 - 10),
        ladderDueDate: date(T0), nextReviewDate: date(T0), dialsAdoptedAt: date(T0 - 9), kern: true, depth: 3, depthPasses: 1 });
      await prisma.conceptQuestion.create({ data: { userId: u, conceptId: S2.id, lectureId: L1.id, cycle: 2, level: 3, text: "Wie berechnet man die Stichprobenvarianz?",
        expected: "durch n − 1", status: "open" } });
      await merge(u, S2, T);
      await prisma.appConfig.update({ where: { userId: u }, data: { conceptEngine: "ladder" } });
      const deck = async () => (await fetchConceptDeck(u, NOW)).rounds.flatMap((x) => x.questions.map((q) => `${q.conceptName} @ ${q.lectureTitle}`));
      const before = await deck();
      if (engine === "team") await prisma.appConfig.update({ where: { userId: u }, data: { conceptEngine: "team" } });
      const tRev = (await conceptOf(T.id))?.cardRev;
      const r = await R.rehomeMergesBeforeDelete(u, L1.id, NOW);
      await deleteLecture(u, L1.id, NOW);
      await prisma.appConfig.update({ where: { userId: u }, data: { conceptEngine: "ladder" } });
      const [s2, after] = [await conceptOf(S2.id), await deck()];
      if (engine === "ladder") {
        check("„Leiter“: the re-home answers zeros (no write); the adopted Kern goes with its lecture, with its question; the target untouched, no card revision",
          js(r) === js(ZERO) && !s2 && (await prisma.conceptQuestion.count({ where: { userId: u } })) === 0 && (await conceptOf(T.id))?.cardRev === tRev
          && (await conceptOf(T.id))?.lectureId === L0.id, { r, s2: s2?.lectureId });
        check("… the ladder deck listed it before and lists nothing after (as at P15)", js(before) === js(["Varianz (Leiter) @ VL 5 Streuung und Stichprobe"]) && js(after) === "[]",
          { before, after });
      } else {
        check("counter: under „Team“ it is re-homed onto the target's lecture, merged; after a rollback the deck lists it there (docs/concepts-graph.md OPEN)",
          js(r.rehomed) === js([S2.id]) && s2?.lectureId === L0.id && s2.mergedIntoId === T.id && s2.tracked && js(after) === js(["Varianz (Leiter) @ VL 2 Streuungsmaße"]),
          { r, after });
      }
    }

    // PRIORMUT-2: the engine is the grant AND exactly "team" (`access.ts › accessFor`), and no AppConfig row is the ladder —
    // an account with a merge but without the grant (its column still "team"), or without a row, re-homes nothing: P15
    for (const kind of ["ungranted", "no AppConfig row"] as const) {
      const u = await teamUser();
      const [L0, L1] = [await lecture(u, "VL 3 Lagemaße", 30), await lecture(u, "VL 6 Streuung", 9)];
      const T = await concept(u, L0, "Varianz"), S = await concept(u, L1, "Varianz");
      const f = await fact(u, S, "property", "computed_by", "durch n − 1", "Die Stichprobenvarianz teilt durch n − 1.");
      await merge(u, S, T);
      if (kind === "ungranted") await prisma.appConfig.update({ where: { userId: u }, data: { conceptsOverride: false, conceptEngine: "team" } });
      else await prisma.appConfig.delete({ where: { userId: u } });
      const r = await R.rehomeMergesBeforeDelete(u, L0.id, NOW);
      await deleteLecture(u, L0.id, NOW);
      check(`${kind} (a merge, the column "team"${kind === "ungranted" ? "" : " gone with its row"}): zeros, the target goes with its moved fact, its source stays merged into it (as at P15)`,
        js(r) === js(ZERO) && !(await conceptOf(T.id)) && !(await factOf(f.id)) && js(await orphans(u)) === js([S.id]), { r, orphans: await orphans(u) });
    }

    {
      // DS16R2-1: the engine lookup fails under „Team“ (the AppConfig table away for one delete) — the delete stops before
      // its cascade: the lecture, the target and the facts the merge moved onto it stay; counter: the lookup back, the same
      // delete re-homes the target onto the source's lecture and keeps them
      const u = await teamUser();
      const [L0, L1] = [await lecture(u, "VL 3 Streuungsmaße", 30), await lecture(u, "VL 6 Standardabweichung", 9)];
      const T = await concept(u, L0, "Varianz"), S = await concept(u, L1, "Standardabweichung");
      const f1 = await fact(u, S, "property", "computed_by", "Wurzel der Varianz", "Die Standardabweichung ist die Wurzel der Varianz.");
      const f2 = await fact(u, S, "property", "measured_by", "Einheit der Daten", "Die Standardabweichung hat die Einheit der Daten.");
      const [r1, r2] = [await row(u, S, "fact", f1.id, { stability: 8, ladderDueDate: date(T0 + 5), nextReviewDate: date(T0 + 4) }), await row(u, S, "fact", f2.id)];
      await merge(u, S, T);
      const kept = async (on: string) => [await factOf(f1.id), await factOf(f2.id)].every((f) => f?.conceptId === T.id && f.lectureId === L1.id && f.status === "verified")
        && (await conceptOf(T.id))?.lectureId === on && (await conceptOf(S.id))?.mergedIntoId === T.id && dates(await rowOf(r1.id)) === dates(r1) && dates(await rowOf(r2.id)) === dates(r2);
      check("the world: S merged into T, its two facts on T with VL 6, their rows", await kept(L0.id));
      await prisma.$executeRawUnsafe(`ALTER TABLE "AppConfig" RENAME TO "AppConfig_away"`);
      const failed = await deleteLecture(u, L0.id, NOW).then(() => "no throw", (e: Error) => e.message)
        .finally(() => prisma.$executeRawUnsafe(`ALTER TABLE "AppConfig_away" RENAME TO "AppConfig"`));
      check("a failed engine lookup under „Team“: the delete throws before its cascade — VL 3, T and its moved facts stay (rows with both dates)",
        failed !== "no throw" && !!(await prisma.conceptLecture.findUnique({ where: { id: L0.id } })) && (await kept(L0.id)) && js(await orphans(u)) === "[]", failed);
      await deleteLecture(u, L0.id, NOW);
      check("counter: the lookup back, the same delete re-homes T onto VL 6 and keeps both facts and their rows", !(await prisma.conceptLecture.findUnique({ where: { id: L0.id } }))
        && (await kept(L1.id)) && js(await orphans(u)) === "[]", await conceptOf(T.id));
    }

    // §4 what a survivor keeps (RQ-01 a–d, R9)
    console.log("§4 what a survivor keeps");
    {
      // (a)–(c): the target's definition Y (T1, a sweep-only row since 10 days, carrying another module's copies as a row a
      // cross-module merge moved does) repeated by two sources' copies (T2, no row), the first by page he muted; the
      // target's lecture goes
      const u = await teamUser();
      const [L0, L1, L2] = [await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 4 Streuung", 20), await lecture(u, "VL 6 Stichprobe", 10)];
      const T = await concept(u, L0, "Varianz"), S1 = await concept(u, L1, "Varianz"), S2 = await concept(u, L2, "Varianz");
      const Y = await fact(u, T, ...DEF, { page: 4 });
      const rY = await row(u, T, "fact", Y.id);
      const D1 = await fact(u, S1, ...DEF, { tier: "T2", page: 1 }), D2 = await fact(u, S2, ...DEF, { tier: "T2", page: 2 });
      await merge(u, S1, T);
      await merge(u, S2, T);
      const DEMOTED = date(T0 - 10);
      await prisma.conceptFact.update({ where: { id: D1.id }, data: { muted: true } });
      const OTHER: Mod = { semester: 2, subjectMain: "Methodenlehre", moduleCode: "methodenlehre" };
      await prisma.conceptMemory.update({ where: { id: rY.id }, data: { sweepOnly: true, nextReviewDate: null, tier: "T1", updatedAt: DEMOTED, ...OTHER } });
      /** The day view's „demoted in the last 7 days“ footer (`concept-plan-queries.ts`: debt rows, no sweep yet, updatedAt ≥ day − 7). */
      const footer = () => prisma.conceptMemory.count({ where: { userId: u, muted: false, sweepOnly: true, tier: { in: ["T1", "T2"] }, ladderDueDate: { not: null },
        nextReviewDate: null, updatedAt: { gte: date(T0 - 7) } } });
      const [y0, d1, d2, m0, f0] = [await factOf(Y.id), await factOf(D1.id), await factOf(D2.id), await rowOf(rY.id), await footer()];
      check("the world: both copies duplicates of Y without a row, the first muted; Y's row sweep-only since 10 days", y0?.status === "verified" && d1?.dupOfId === Y.id
        && d2?.dupOfId === Y.id && d1.muted && !d2.muted && !(await memOf("fact", D1.id)) && !(await memOf("fact", D2.id)) && m0?.unitId === Y.id && m0.sweepOnly
        && +m0.updatedAt === +DEMOTED && m0.moduleCode === OTHER.moduleCode && f0 === 0, { y0, d1, d2, m0, f0 });
      await deleteLecture(u, L0.id, NOW);
      const [p1, p2, mY] = [await factOf(D1.id), await factOf(D2.id), await rowOf(rY.id)];
      check("(c) the unmuted copy stands in, not the first by page he muted; the muted one names it", p2?.conceptId === T.id && p2.status === "verified" && p2.dupOfId === null
        && p1?.conceptId === S1.id && p1.dupOfId === D2.id && p1.muted, { p1, p2 });
      check("(b) it takes the stronger tier of its own (T2) and the row it holds (T1)", p2?.tier === "T1", p2?.tier);
      check("(a) it holds Y's sweep-only row: unitId moved, both dates, its state and its demotion time kept; the footer still counts none",
        mY?.unitId === D2.id && mY.conceptId === T.id && !mY.muted && mY.sweepOnly && dates(mY) === dates(m0) && +mY.updatedAt === +DEMOTED && (await footer()) === 0,
        { mY, footer: await footer() });
      check("(DS16R2-3) … and the survivor's module copies: semester, subject and code of T, not the ones the row carried",
        mY?.semester === STAT.semester && mY.subjectMain === STAT.subjectMain && mY.moduleCode === STAT.moduleCode, mY && [mY.semester, mY.subjectMain, mY.moduleCode]);
    }
    {
      // (d) a Kern survivor whose second definition leaves with the source's lecture: its remaining one becomes the sole
      // core fact (its own row muted beside the live core row, `concept-tracking-rows.ts › coreRule`); (R9) a merged ladder
      // Kern never adopted goes with that lecture
      const u = await teamUser();
      const [L0, L1] = [await lecture(u, "VL 2 Streuungsmaße", 30), await lecture(u, "VL 5 Streuung und Stichprobe", 9)];
      const T = await concept(u, L0, "Varianz", { kern: true, cardKind: "Definition" }), S = await concept(u, L1, "Varianz", { cardKind: "Definition" });
      const S3 = await concept(u, L1, "Varianz (Leiter, nie übernommen)", { lane: "ladder", kern: true, cardKind: "Definition" });
      const Dt = await fact(u, T, ...DEF);
      const Ds = await fact(u, S, "definition", "definition", "zweites zentrales Moment", "Die Varianz ist das zweite zentrale Moment der Verteilung.");
      const [rDt, rC] = [await row(u, T, "fact", Dt.id), await row(u, T, "core", T.id, { stability: 12, ladderDueDate: date(T0 + 9), nextReviewDate: date(T0 + 8) })];
      await row(u, S, "fact", Ds.id);
      await merge(u, S, T);
      await merge(u, S3, T);
      const [b0, c0] = [await rowOf(rDt.id), await rowOf(rC.id)];
      check("the world: two definitions on the Kern — no sole core fact: both rows live beside the core row", !b0?.muted && !c0?.muted && !(await memOf("fact", Ds.id))?.muted
        && (await factOf(Ds.id))?.conceptId === T.id, { b0: b0?.muted, c0: c0?.muted });
      await deleteLecture(u, L1.id, NOW);
      const [b1, c1] = [await rowOf(rDt.id), await rowOf(rC.id)];
      check("(d) after the delete the core rule runs: the core row live, the now sole core fact's own row muted (both dates kept)", !!c1 && !c1.muted && b1?.muted === true
        && dates(b1) === dates(b0) && dates(c1) === dates(c0) && !(await factOf(Ds.id)), { b1, c1 });
      check("(R9) a merged ladder Kern never adopted goes with its lecture (only an adopted one seeds the core)", !(await conceptOf(S3.id)) && js(await orphans(u)) === "[]");
    }
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptgraphdb (test-concept-graph-db-17): all checks passed");
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
