// @suite conceptprocedure
// P14 review round 1 on a throwaway SQLite (tests/team-upload-harness.ts › openWorld; no model call): the reducer's sub-task groups
// and the rotation, the mock pool and an open mock's hold over them, across units too (SPEC14-01, SEC14-02); the pool's rest in
// study days (SPEC14-03, COR-09, RQ-06; the pool's P14 pins moved here from -1); a muted concept's sheet (DS14-01); the nearest
// stage through the day plan (SPEC14-02, COR-04); the verdict's source and canonical (SPEC14-04, -05); the served view's masks
// (SEC14-01). Statistics only. Round 2 here: the group rest's study-day boundary (§3, RQ-03), the first question day beside a muted
// concept (§4); the rest: -13.
// SECTIONS (grep "  // §"): §1 groups and the rotation · §2 the mock pool · §3 the hold across units · §4 a muted concept · §5 the
// nearest stage · §6 verdicts · §7 masks
import type { ConceptAttempt } from "@prisma/client";
import type { ItemSecret, NumberKey, ProcedureTaskReply } from "../src/lib/concepts/concept-item-types";
import type { ItemRow } from "../src/lib/concepts/concept-items-store";
import { checkProcedureTask, procedureItemDrafts, type ProcedureLayout } from "../src/lib/concepts/concept-procedure";
import { namesKeyValue, subTaskOf } from "../src/lib/concepts/concept-procedure-keys";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);
const eq = (a: unknown, b: unknown) => js(a) === js(b);

// The sheet and its Musterlösung as page text (-1's Aufgaben 2 and 3: 3b starts with 3a's step, SE = 0,85).
const S2 = ["IQ: Mittelwert 100, SD 15.", "Eine Person erreicht 112.", "a) Berechnen Sie ihren z-Wert."];
const S3 = ["20 Studierende erreichen einen Mittelwert von 24,6 (s = 3,82).", "a) Berechnen Sie den Standardfehler.", "b) Prüfen Sie gegen den Normwert 22: t?"];
const A = { dev: "Abweichung: 112 – 100 = 12", z: "z = 12 / 15 = 0,80", se: "SE = 3,82 / Wurzel(20) = 0,85", t: "t(19) = (24,6 – 22) / 0,85 = 3,06" };
const SHEET = ["Übungsblatt 4", "Aufgabe 2", ...S2, "Aufgabe 3", ...S3].join("\n"), SOLUTION = ["Musterlösung", "Aufgabe 2a", A.dev, A.z, "Aufgabe 3a", A.se, `3b) ${A.t}`].join("\n");
const Q = (text: string, anchor: string) => ({ text, anchor, page: 1 });
const step = (text: string, result: string, anchor: string) => ({ text, result: Q(result, anchor) });
const task = (key: string, label: string, procedure: string, lines: string[], o: Partial<ProcedureTaskReply>): ProcedureTaskReply => ({
  key, label, procedure, variant: null, statement: lines.join("\n"), statementAnchor: lines[lines.length - 1].slice(3), statementPage: 1, table: null, steps: [], final: null,
  interpretation: null, selfExplain: null, ...o,
});
const SE3 = step("Standardfehler", "SE = 0,85", A.se);
const T2A = task("T1", "Aufgabe 2a", "P1", S2, { steps: [step("Abweichung", "Abweichung = 12", A.dev), step("z-Wert", "z = 0,80", A.z)], final: Q("z = 0,80", A.z) });
const T3A = task("T2", "Aufgabe 3a", "P1", S3.slice(0, 2), { steps: [SE3], final: Q("SE = 0,85", A.se) });
const T3B = task("T3", "Aufgabe 3b", "P1", [S3[0], S3[2]], { steps: [SE3, step("Prüfgröße", "t(19) = 3,06", A.t)], final: Q("t(19) = 3,06", A.t) });

async function main() {
  const W = await openWorld("concept-procedure-10");
  const { prisma } = W;
  try {
    const [{ procedureReducer }, { createRun, readRun }, { sheetStart }, { readTask }, { berlinDateOfDay }, { dayOfIso }, { loadPlanData }, { planInputFor }, { selectItemForUnit },
      { assembleMock }, { upsertDrafts, ITEM_SELECT }, { muteUnits }, { verdictView }, { serveItemView }, { procedureKeysOf }] = await Promise.all([
      import("../src/lib/team/team-procedure-reducers"), import("../src/lib/concepts/concept-team-runs"), import("../src/lib/concepts/concept-team-dag"),
      import("../src/lib/concepts/concept-team-queue"), import("../src/lib/concepts/concept-days"), import("../src/lib/concepts/concept-calendar"),
      import("../src/lib/concepts/concept-plan-load"), import("../src/lib/concepts/concept-plan-candidates"), import("../src/lib/concepts/concept-item-select"),
      import("../src/lib/concepts/concept-mock-blueprint"), import("../src/lib/concepts/concept-items-store"), import("../src/lib/concepts/concept-tracking"),
      import("../src/lib/concepts/concept-attempt-verdicts"), import("../src/lib/concepts/concept-item-views"), import("../src/lib/concepts/concept-item-views")]);
    const T = dayOfIso("2026-11-02"), at = (day: number, hours = 10) => new Date(berlinDateOfDay(day).getTime() + hours * 3_600_000), E = T + 21;
    const MOD = { semester: 1, subjectMain: "Statistik I" }, M = { ...MOD, moduleCode: "M24" };
    let seq = 0;
    /** His module: a lecture (T−30) and its Procedure concepts. */
    const world = async (names: string[]) => {
      const u = await W.mkUser(), l = await prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...M, title: "VL", lane: "team", createdAt: at(T - 30) } });
      const cs = [];
      for (const name of names) cs.push(await prisma.concept.create({ data: { userId: u, lectureId: l.id, ...M, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Procedure", tier: "T1" } }));
      return { u, l, cs };
    };
    /** One sheet's reply reduced as the drain would (its sources' pages are the text above). */
    const sheet = async (u: string, keyMap: Record<string, string>, tasks: ProcedureTaskReply[]) => {
      const jobId = `job-${++seq}`;
      const src = async (kind: string, text: string, sha256: string) => (await prisma.conceptSource.create({ data: { userId: u, uploadId: jobId, ordinal: 0, kind, name: kind,
        mimeType: "application/pdf", format: "pdf", pageCount: 1, ...MOD, sha256, pages: { create: [{ userId: u, page: 1, title: "", text, tableText: "" }] } } })).id;
      const [sheetSourceId, solutionSourceId] = [await src("sheet", SHEET, "5ac0ffee5ac0ffee5ac0"), await src("solution", SOLUTION, `s${seq}`)];
      const { run } = await createRun({ userId: u, kind: "sheet", jobId, subjectMain: MOD.subjectMain },
        sheetStart({ sheetSourceId, solutionSourceId, moduleCode: "M24", procedureIds: Object.values(keyMap) }), at(T));
      const { id } = await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id, role: "author_procedure" } });
      await prisma.conceptTask.update({ where: { id }, data: { keyMap: js(keyMap) } });
      const ctx = { userId: u, language: "german" as const, now: at(T), run: (await readRun(run.id))!, served: null, taskId: id, warn: () => {} };
      return procedureReducer.reduce(ctx, (await readTask(id)) as never, { tasks, none: null });
    };
    const itemsOf = async (u: string) => (await prisma.conceptItem.findMany({ where: { userId: u }, orderBy: { id: "asc" } })).map((i) => ({ ...i, p: JSON.parse(i.payload) }));
    type Item = Awaited<ReturnType<typeof itemsOf>>[number];
    const find = (items: Item[], label: string, form: string, blank?: number) => items.find((i) => i.p.label === label && i.form === form && (blank === undefined || i.p.blankSteps === blank))?.id ?? "?";
    /** Every procedure row of his: due today at `stage` (both dates, as a test may write them). */
    const due = (u: string, stage: number) => prisma.conceptMemory.updateMany({ where: { userId: u, unitKind: "procedure" },
      data: { stage, phase: "review", ladderDueDate: berlinDateOfDay(T), nextReviewDate: berlinDateOfDay(T) } });
    const serve = (id: string, day: number, hours = 10) => prisma.conceptItem.update({ where: { id }, data: { exposures: 1, lastServedAt: at(day, hours) } });
    const unitOf = async (conceptId: string) => (await prisma.conceptProcedure.findFirstOrThrow({ where: { conceptId } })).id;
    const pick = async (u: string, unit: string, stage: "worked" | "faded" | "full") => {
      const b = (await loadPlanData(u, at(T), T)).banks.get(`procedure:${unit}`);
      const s = b ? selectItemForUnit(b.unit, { kind: "procedure", stage }, b.bank, { today: T }) : null;
      return s && "itemId" in s ? s.itemId : "need";
    };
    /** An exam in three weeks with a confirmed calc profile and a mock assembled at T: its first slot. */
    const calcMock = async (u: string) => {
      const exam = await prisma.exam.create({ data: { userId: u, ...MOD, date: berlinDateOfDay(E) } });
      await prisma.conceptModuleProfile.create({ data: { userId: u, ...M, examId: exam.id, formatMix: js({ calc: 100 }), durationMin: 8, confirmedAt: at(T - 5) } });
      const mock = await prisma.conceptMock.create({ data: { userId: u, ...M, examId: exam.id, plannedDay: berlinDateOfDay(E - 7), durationMin: 8 } });
      return { mock, slot: (await assembleMock(u, mock.id, at(T)))?.blueprint.slots[0] };
    };
    const status = async (id: string) => (await prisma.conceptItem.findUniqueOrThrow({ where: { id } })).status;

    // §1 groups and the rotation
    console.log("§1 the reducer's sub-task groups and the rotation (SPEC14-01)");
    const g1 = await world(["t-Test"]);
    await sheet(g1.u, { P1: g1.cs[0].id }, [T2A, T3A, T3B]);
    const i1 = await itemsOf(g1.u), task3a = i1.find((i) => i.p.label === "Aufgabe 3a")?.p.task;
    check("3b's items carry 3a's sub-task as their group; 3a's and 2a's none", !!task3a && i1.filter((i) => i.p.label === "Aufgabe 3b").every((i) => i.p.group === task3a)
      && i1.filter((i) => i.p.label !== "Aufgabe 3b").every((i) => i.p.group === undefined) && i1.length === 3 + 1 + 3, i1.map((i) => [i.p.label, i.form, i.p.group]));
    await due(g1.u, 3);
    await serve(find(i1, "Aufgabe 2a", "worked"), T - 20);
    await serve(find(i1, "Aufgabe 3b", "faded", 1), T - 2);
    const unit1 = await unitOf(g1.cs[0].id);
    check("after 3b's faded:1 showed SE = 0,85, 3a's full is no fresh problem: 2a's full (rested 20 days) instead",
      (await pick(g1.u, unit1, "full")) === find(i1, "Aufgabe 2a", "full"), await pick(g1.u, unit1, "full"));
    await serve(find(i1, "Aufgabe 3b", "faded", 1), T - 20);
    await serve(find(i1, "Aufgabe 2a", "worked"), T - 15);
    check("counter-case: the group met 20 days ago, 2a 15 → a full item of the group (the older serve)",
      [find(i1, "Aufgabe 3a", "full"), find(i1, "Aufgabe 3b", "full")].includes(String(await pick(g1.u, unit1, "full"))));

    // §2 the mock pool
    console.log("§2 the mock pool: full items whose group rested 14 study days (D60, SK-08, SPEC14-03)");
    const g2 = await world(["t-Test"]);
    await sheet(g2.u, { P1: g2.cs[0].id }, [T3A, T3B]);
    const i2 = await itemsOf(g2.u);
    await serve(find(i2, "Aufgabe 3b", "faded", 1), T - 2);
    const m2 = await calcMock(g2.u);
    check("3b's faded:1 served 2 days before: 3a's never-seen full item is NOT pooled (its group was met)", m2.slot?.fresh === true && m2.slot.itemId === null
      && (await status(find(i2, "Aufgabe 3a", "full"))) === "live", m2.slot);
    const g3 = await world(["t-Test"]);
    await sheet(g3.u, { P1: g3.cs[0].id }, [T3A, T3B]);
    const i3 = await itemsOf(g3.u);
    await serve(find(i3, "Aufgabe 3b", "faded", 1), T - 20);
    const m3 = await calcMock(g3.u);
    check("counter-case: met 20 days before → a full item of the group pooled and held out", [find(i3, "Aufgabe 3a", "full"), find(i3, "Aufgabe 3b", "full")].includes(m3.slot?.itemId ?? "")
      && (await status(m3.slot?.itemId ?? "")) === "holdout", m3.slot);
    // the pool's pins from -1: one z sub-task per lecture's unit, a calc mock assembled at T
    const zr = checkProcedureTask(T2A, { sheet: [{ sourceId: "x", page: 1, text: SHEET, tableText: "", figureHeavy: false, textless: false }],
      solution: [{ sourceId: "y", page: 1, text: SOLUTION, tableText: "", figureHeavy: false, textless: false }], whenFact: null, procedureName: "z", language: "german" });
    if (!zr.ok) throw new Error(zr.detail);
    const Z: ProcedureLayout = zr.layout;
    const poolWorld = async (lectures: number, withItems: number[], tweak: (ids: Record<string, string>, u: string) => Promise<unknown> = async () => {}) => {
      const u = await W.mkUser(), units: string[] = [];
      for (let i = 0; i < lectures; i++) {
        const l = await prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...M, title: "VL", lane: "team", createdAt: at(T - 20 + 5 * i) } });
        const c = await prisma.concept.create({ data: { userId: u, lectureId: l.id, ...M, handle: `K${++seq}`, name: `V${i}`, rank: "A", card: "{}", lane: "team", cardKind: "Procedure", tier: "T1" } });
        const proc = await prisma.conceptProcedure.create({ data: { userId: u, conceptId: c.id, handle: "P1" } });
        await prisma.conceptMemory.create({ data: { userId: u, conceptId: c.id, lectureId: l.id, ...M, unitKind: "procedure", unitId: proc.id, tier: "T1" } });
        if (withItems.includes(i)) await upsertDrafts(u, procedureItemDrafts(Z, { ...M, task: `pool:${i}`, procedureId: proc.id, conceptId: c.id, lectureId: l.id, runId: "r", authorTaskId: "t", servedModel: null }));
        units.push(proc.id);
      }
      const ids = Object.fromEntries((await prisma.conceptItem.findMany({ where: { userId: u } })).map((i) => [`${i.form}:${subTaskOf(i.payload, i.id)}`, i.id]));
      await tweak(ids, u);
      return { units, ids, slot: (await calcMock(u)).slot };
    };
    const served = (days: number, hours = 10) => async (ids: Record<string, string>) => serve(ids["worked:pool:0"], T - days, hours);
    const answered = (days: number) => async (ids: Record<string, string>, u: string) => prisma.conceptAttempt
      .create({ data: { userId: u, itemId: ids["faded:pool:0"], clientAttemptId: `a${++seq}`, studyDay: T - days, submittedAt: at(T - days) } });
    const CASES: [string, ((ids: Record<string, string>, u: string) => Promise<unknown>) | undefined, boolean][] = [
      ["an untouched sub-task's full item → calc, holdout", undefined, true], ["worked sibling served 5 days before → not", served(5), false],
      ["…served 20 days before → pooled", served(20), true], ["faded sibling answered 3 days before → not", answered(3), false],
      ["a worked or faded item never fills it", async (ids) => prisma.conceptItem.update({ where: { id: ids["full:pool:0"] }, data: { status: "retired" } }), false],
      ["RQ-06: served on study day T−13 → not", served(13), false], ["…on study day T−14 → rested (the selector's ≥ 14), pooled", served(14), true],
      ["…at 01:30 on the date T−13 — study day T−14 — → pooled", served(13, 1.5), true], ["…on study day T−15 → pooled", served(15), true],
      ["answered on study day T−14 → pooled; T−13 → not", answered(14), true], ["…answered T−13", answered(13), false],
    ];
    for (const [what, tweak, pooled] of CASES) {
      const w = await poolWorld(1, [0], tweak), full = w.ids["full:pool:0"];
      check(what, pooled ? w.slot?.itemId === full && (await status(full)) === "holdout" && (await status(w.ids["worked:pool:0"])) === "live"
        : w.slot?.fresh === true && w.slot.itemId === null && (await status(full)) !== "holdout", w.slot);
    }
    const two = await poolWorld(2, [1]), bare = await poolWorld(2, []);
    check("calc → the lecture with the pool item; none → the first, fresh", two.slot?.unitId === two.units[1]
      && two.slot.itemId === two.ids["full:pool:1"] && bare.slot?.unitId === bare.units[0] && bare.slot.fresh, [two.slot, bare.slot]);

    // §3 the hold across units
    console.log("§3 an open mock's hold and a group's rest across units (SEC14-02)");
    const g4 = await world(["Standardfehler des Mittelwerts", "Einstichproben-t-Test"]);
    await sheet(g4.u, { P1: g4.cs[0].id, P2: g4.cs[1].id }, [T3A, { ...T3B, procedure: "P2" }]);
    const i4 = await itemsOf(g4.u), [seUnit, tUnit] = [await unitOf(g4.cs[0].id), await unitOf(g4.cs[1].id)];
    await due(g4.u, 1);
    const held = js({ durationMin: 8, slots: [{ format: "calc", points: 100, unitKind: "procedure", unitId: seUnit, itemId: find(i4, "Aufgabe 3a", "full"), fresh: false }] });
    await prisma.conceptItem.update({ where: { id: find(i4, "Aufgabe 3a", "full") }, data: { status: "holdout", holdout: true } });
    const exam4 = await prisma.exam.create({ data: { userId: g4.u, ...MOD, date: berlinDateOfDay(E) } });
    const mock4 = await prisma.conceptMock.create({ data: { userId: g4.u, ...M, examId: exam4.id, status: "ready", plannedDay: berlinDateOfDay(T + 5), durationMin: 8, blueprint: held } });
    const bankOf = async (unit: string) => (await loadPlanData(g4.u, at(T), T)).banks.get(`procedure:${unit}`)?.bank ?? [];
    check("3a's full item held (unit SE): 3b's items in the t-test unit's bank are held too — none serves",
      (await bankOf(tUnit)).every((i) => i.heldOpen === true) && (await pick(g4.u, tUnit, "worked")) === "need", await bankOf(tUnit));
    await prisma.conceptMock.update({ where: { id: mock4.id }, data: { status: "skipped" } });
    check("counter-case: the mock skipped → 3b's worked item serves", (await pick(g4.u, tUnit, "worked")) === find(i4, "Aufgabe 3b", "worked"));
    const g5 = await world(["Standardfehler des Mittelwerts", "Einstichproben-t-Test"]);
    await sheet(g5.u, { P1: g5.cs[0].id, P2: g5.cs[1].id }, [{ ...T2A, procedure: "P1" }, T3A, { ...T3B, procedure: "P2" }]);
    const i5 = await itemsOf(g5.u), unit5 = await unitOf(g5.cs[0].id);
    await due(g5.u, 3);
    await serve(find(i5, "Aufgabe 2a", "worked"), T - 20);
    await serve(find(i5, "Aufgabe 3b", "worked"), T - 2);
    check("3b's worked item (t-test unit) shown 2 days ago rests 3a in the SE unit: 2a's full instead", (await pick(g5.u, unit5, "full")) === find(i5, "Aufgabe 2a", "full"));
    // r2 RQ-03: the rest across units counts study days (04:00 Berlin), as the pool does: 3b at 01:30 on the date T−13 is study day T−14
    const boundary = async (hours: number) => {
      const g = await world(["Standardfehler des Mittelwerts", "Einstichproben-t-Test"]);
      await sheet(g.u, { P1: g.cs[0].id, P2: g.cs[1].id }, [{ ...T2A, procedure: "P1" }, T3A, { ...T3B, procedure: "P2" }]);
      const i = await itemsOf(g.u);
      await due(g.u, 3);
      await prisma.conceptItem.update({ where: { id: find(i, "Aufgabe 2a", "worked") }, data: { exposures: 3 } });
      await serve(find(i, "Aufgabe 3b", "worked"), T - 13, hours);
      return { got: await pick(g.u, await unitOf(g.cs[0].id), "full"), i };
    };
    const [night, morning] = [await boundary(1.5), await boundary(10)];
    check("r2 RQ-03: 3b served at 01:30 on the date T−13 (study day T−14): the 3a group has rested, its full item before the more exposed 2a",
      night.got === find(night.i, "Aufgabe 3a", "full"), night.got);
    check("…counter-case: the same serve at 10:00 on T−13 (study day T−13): 2a's full", morning.got === find(morning.i, "Aufgabe 2a", "full"), morning.got);

    // §4 a muted concept
    console.log("§4 a sheet on a concept he muted (DS14-01)");
    const g6 = await world(["t-Test für unabhängige Stichproben", "z-Standardisierung"]);
    const when = (g: typeof g6) => prisma.conceptFact.create({ data: { userId: g.u, conceptId: g.cs[0].id, lectureId: g.l.id, handle: "F1", type: "criterion", facet: "when",
      subject: "t-Test", text: "Der t-Test vergleicht zwei Mittelwerte.", anchor: "vergleicht zwei Mittelwerte", page: 4, status: "verified" } });
    await when(g6);
    const mutedTap = await muteUnits(g6.u, "concept", g6.cs[0].id, true, at(T - 1));
    await sheet(g6.u, { P1: g6.cs[0].id, P2: g6.cs[1].id }, [T3A, { ...T2A, procedure: "P2" }]);
    const rows6 = await prisma.conceptMemory.findMany({ where: { userId: g6.u, unitKind: "procedure" } }), mutedConcept = g6.cs[0].id;
    const D6 = await loadPlanData(g6.u, at(T + 60), T + 60);
    check("the muted concept's new procedure row is muted, its items kept; the plan holds no row of it; the other concept's row unmuted",
      mutedTap.ok && rows6.length === 2 && rows6.find((r) => r.conceptId === mutedConcept)?.muted === true && rows6.find((r) => r.conceptId !== mutedConcept)?.muted === false
      && (await prisma.conceptItem.count({ where: { userId: g6.u, conceptId: mutedConcept } })) === 1 && !D6.rows.some((r) => r.conceptId === mutedConcept)
      && D6.rows.some((r) => r.unitKind === "procedure"), rows6.map((r) => [r.conceptId === mutedConcept, r.muted]));
    const firstDue = async (u: string) => JSON.parse((await prisma.conceptRun.findFirstOrThrow({ where: { userId: u, kind: "sheet" }, orderBy: { createdAt: "desc" } })).summary).sheet.firstDue;
    check("r2 RQ pins: the mixed sheet's first question day is the unmuted row's", (await firstDue(g6.u)) === rows6.find((r) => r.conceptId !== mutedConcept)?.nextReviewDate?.toISOString());
    const g6b = await world(["t-Test für unabhängige Stichproben"]);
    await when(g6b);
    await muteUnits(g6b.u, "concept", g6b.cs[0].id, true, at(T - 1));
    await sheet(g6b.u, { P1: g6b.cs[0].id }, [T3A]);
    check("…a sheet whose only task maps onto the muted concept announces no first day (its row muted, due on its intake day)",
      (await firstDue(g6b.u)) === null && (await prisma.conceptMemory.findFirst({ where: { userId: g6b.u, unitKind: "procedure" } }))?.muted === true);
    await muteUnits(g6.u, "concept", mutedConcept, false, at(T));
    check("„Wieder abfragen“ brings its procedure row back", (await prisma.conceptMemory.findFirst({ where: { userId: g6.u, conceptId: mutedConcept, unitKind: "procedure" } }))?.muted === false);

    // §5 the nearest stage
    console.log("§5 an output-only unit through the day plan (SPEC14-02, COR-04)");
    const g7 = await world(["Standardfehler des Mittelwerts"]);
    await sheet(g7.u, { P1: g7.cs[0].id }, [T3A]);
    await due(g7.u, 1);
    const unit7 = await unitOf(g7.cs[0].id), full7 = find(await itemsOf(g7.u), "Aufgabe 3a", "full");
    const D7 = await loadPlanData(g7.u, at(T), T), slot7 = planInputFor(D7, D7.today).slots.get(`procedure:${unit7}`);
    check("stage 1 (worked) on a bank of one full item: the day's slot serves it (it never could)", slot7?.itemId === full7 && slot7.item.hasItem === true, slot7?.item);

    // §6 verdicts
    console.log("§6 the verdict's sources (SPEC14-04, SPEC14-05; D6: the Musterlösung's words, the „when“ fact's slide)");
    const K: NumberKey = { id: "f.1", label: "t", value: 3.06, decimals: 2, unit: null, tolerance: "last_digit", anchor: A.t, page: 1 };
    const el = (text: string, factIds: string[], kind: "fact" | "reasoning") => ({ id: "E1", text, factIds, core: true, kind });
    const [WHEN, WHY, MEANS] = [el("Er vergleicht zwei Mittelwerte.", ["F-when"], "fact"), el("Die Varianzen sind ähnlich, daher wird gepoolt.", [], "reasoning"),
      el("Der Wert liegt über dem Normwert.", [], "reasoning")];
    const secret = (selfExplain: typeof WHY | null): ItemSecret => ({ family: "procedure", procedure: "P", variant: null, steps: [{ id: "s1", text: "t", result: [K] }], final: [K],
      interpretation: MEANS, selfExplain });
    const SRC = { lectureId: "l", lectureNo: 2, lectureTitle: "t-Tests", moduleCode: "M24", sourceId: "s", page: 4, anchor: "vergleicht zwei Mittelwerte", anchorKind: "text" as const };
    const data = { language: "german", today: T, items: new Map(), sources: new Map([["F-when", SRC]]), concepts: new Map(), follow: new Map(), runden: new Map(), tasks: [] } as never;
    const v = (form: string, s: ItemSecret) => verdictView({ id: "a", status: "graded", revealedAt: null, rundeId: null, verdict: "wrong", grader: "code", confidentError: "no",
      codeResult: js({ fields: [] }), gaveUp: true, answerPayload: null } as unknown as ConceptAttempt,
      { id: "i", family: "procedure", form, targets: "{}", payload: "{}", moduleCode: "M24", subjectMain: "Statistik", lectureId: null } as unknown as ItemRow, s, data);
    const [wWhen, fWhen, wWhy] = [v("worked", secret(WHEN)), v("faded", secret(WHEN)), v("worked", secret(WHY))];
    const quotes = (x: typeof wWhen) => x?.sources.map((q) => [!!q.sheet, q.anchor, q.page]);
    check("worked „when“-fact: its slide's source alone (never the fact's rendered text)", eq(wWhen?.sources, [SRC]) && wWhen?.result === "dont_know");
    check("faded of the same secret: no slide (the Musterlösung is its source) — its blank step's key quote, then its interpretation",
      eq(quotes(fWhen), [[true, A.t, 1], [true, MEANS.text, null]]), quotes(fWhen));
    check("worked with the Musterlösung's justification: that quote, no slide; none → none",
      eq(quotes(wWhy), [[true, WHY.text, null]]) && eq(v("worked", secret(null))?.sources, []), wWhy);

    // §7 masks
    console.log("§7 the served view's masks (SEC14-01)");
    const g8 = await world(["t-Test"]), unit8 = (await prisma.conceptProcedure.create({ data: { userId: g8.u, conceptId: g8.cs[0].id, handle: "P1" } })).id;
    const nk = (id: string, label: string, value: number): NumberKey => ({ id, label, value, decimals: 2, unit: null, tolerance: "last_digit", anchor: "", page: 1 });
    const LAY: ProcedureLayout = { label: "Aufgabe 1", statement: "Zwei Gruppen mit je 15 Personen. Berechnen Sie t.", table: null, interpretation: null, selfExplain: null,
      selfExplainPrompt: null, variant: null, steps: [{ id: "s1", text: "Differenz D = 24,6 – 23,9 = 0,70", result: [nk("s1.1", "D", 0.7)] },
        { id: "s2", text: "Standardfehler: SE = √(1,44/15 + 1,21/15) = 0,4203", result: [nk("s2.1", "SE", 0.42)] },
        { id: "s3", text: "Pruefgroesse t(28) = 0,70 / 0,42 = 1,6667", result: [nk("s3.1", "t", 1.67)] }], final: [nk("f.1", "t", 1.67)] };
    await upsertDrafts(g8.u, procedureItemDrafts(LAY, { ...M, task: "mask", procedureId: unit8, conceptId: g8.cs[0].id, lectureId: g8.l.id, runId: "r", authorTaskId: "t", servedModel: null }));
    const rows8 = await prisma.conceptItem.findMany({ where: { userId: g8.u }, select: ITEM_SELECT });
    const view = (form: string, blank?: number) => {
      const r = rows8.find((x) => x.form === form && JSON.parse(x.payload).blankSteps === blank) as ItemRow;
      return { v: serveItemView(r, { language: "german", mode: "study", lecture: null, conceptName: "t-Test", exposures: 0, intake: false, criterion: null, examFormat: false,
        refresh: false, estSeconds: 180 }), asked: procedureKeysOf(LAY as never, form, JSON.parse(r.payload)) };
    };
    const [f1, f2] = [view("faded", 1), view("faded", 2)];
    check("faded:1 asks t = 1,67: the step printing 1,6667 reads „t berechnen“", eq(f1.v.procedure?.steps.map((s) => s.text), [LAY.steps[0].text, LAY.steps[1].text, "t berechnen"]));
    check("faded:2 asks SE = 0,42: the step printing 0,4203 reads „SE berechnen“", eq(f2.v.procedure?.steps.map((s) => s.text), [LAY.steps[0].text, "SE berechnen", "t berechnen"]));
    const strings = (x: unknown): string[] => (typeof x === "string" ? [x] : Array.isArray(x) ? x.flatMap(strings) : x && typeof x === "object" ? Object.values(x).flatMap(strings) : []);
    check("no string of a faded or full view states a number it asks (the grader's tolerance)", [f1, f2, view("full")].every((x) => x.asked.length > 0
      && !strings(x.v).some((s) => namesKeyValue(s, x.asked))));
  } finally {
    W.close();
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptprocedure (tests/test-concept-procedure-10.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
