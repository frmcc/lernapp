// @suite conceptprocedure
// P14 review round 2 on a throwaway SQLite (tests/team-upload-harness.ts › openWorld; no model call): sub-task groups by what an
// item shows, through the reducer, an open mock's hold and the mock pool (COR-02, SEC-R2-01); one stage of a group a day in the
// plan (SEC-R2-03); a sheet never writes a memory row he already has (DS14R2-01); the „when“ fact dropped or retired keeps the
// calculations (DS14R2-02), a reported card's suspension of the worked item too (visual-check review RT-01; never his own report
// of it, recheck RECHK-06); the day's counts name a procedure unit's relearn a calculation (the P14 visual check, VIS14-1) and
// its own serve keeps its group (review RT-05).
// Statistics only. The pure side: -12; the visual check's other pins: -14.
// SECTIONS (grep "  // §"): §1 groups by what shows · §2 one stage of a group a day · §3 his existing row · §4 the „when“ fact
// · §5 the day's counts
import type { ProcedureTaskReply } from "../src/lib/concepts/concept-item-types";
import type { ItemRow } from "../src/lib/concepts/concept-items-store";
import { openWorld } from "./team-upload-harness";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const js = (x: unknown) => JSON.stringify(x);

// Aufgabe 3b computes with 3a's SE = 0,85 as an operand and never copies 3a's step; its statement may name it too.
const S2 = ["IQ: Mittelwert 100, SD 15.", "Eine Person erreicht 112.", "a) Berechnen Sie ihren z-Wert."];
const S3 = ["20 Studierende erreichen einen Mittelwert von 24,6 (s = 3,82).", "a) Berechnen Sie den Standardfehler.", "b) Prüfen Sie gegen den Normwert 22: t?",
  "c) Prüfen Sie gegen den Normwert 22. Rechnen Sie mit SE = 0,85."];
const A = { dev: "Abweichung: 112 – 100 = 12", z: "z = 12 / 15 = 0,80", se: "SE = 3,82 / Wurzel(20) = 0,85", d: "Differenz: 24,6 – 22 = 2,6", t: "t(19) = 2,6 / 0,85 = 3,06" };
const SHEET = ["Übungsblatt 4", "Aufgabe 2", ...S2, "Aufgabe 3", ...S3].join("\n");
const SOLUTION = ["Musterlösung", "Aufgabe 2a", A.dev, A.z, "Aufgabe 3a", A.se, "3b)", A.d, A.t].join("\n");
const Q = (text: string, anchor: string) => ({ text, anchor, page: 1 });
const step = (text: string, result: string, anchor: string) => ({ text, result: Q(result, anchor) });
const task = (key: string, label: string, procedure: string, lines: string[], o: Partial<ProcedureTaskReply>): ProcedureTaskReply => ({
  key, label, procedure, variant: null, statement: lines.join("\n"), statementAnchor: lines[lines.length - 1].slice(3), statementPage: 1, table: null, steps: [], final: null,
  interpretation: null, selfExplain: null, ...o,
});
const T2A = task("T1", "Aufgabe 2a", "P1", S2, { steps: [step("Abweichung", "Abweichung = 12", A.dev), step("z-Wert", "z = 0,80", A.z)], final: Q("z = 0,80", A.z) });
const T3A = task("T2", "Aufgabe 3a", "P1", S3.slice(0, 2), { steps: [step("Standardfehler", "SE = 0,85", A.se)], final: Q("SE = 0,85", A.se) });
const B_STEPS = { steps: [step("Differenz", "Differenz = 2,6", A.d), step("Prüfgröße", "t(19) = 3,06", A.t)], final: Q("t(19) = 3,06", A.t) };
const T3B = task("T3", "Aufgabe 3b", "P2", [S3[0], S3[2]], B_STEPS);
const T3C = task("T4", "Aufgabe 3c", "P2", [S3[0], S3[3]], B_STEPS);

async function main() {
  const W = await openWorld("concept-procedure-13");
  const { prisma } = W;
  try {
    const [{ procedureReducer }, { createRun, readRun }, { sheetStart }, { readTask }, { berlinDateOfDay }, { dayOfIso }, { loadPlanData }, { planInputFor }, { selectItemForUnit },
      { assembleMock }, { muteUnits }, { fixWrongFacts }, { retireImageFact }, { serveItemView }, { ITEM_SELECT }, { reportItem }] = await Promise.all([
      import("../src/lib/team/team-procedure-reducers"), import("../src/lib/concepts/concept-team-runs"), import("../src/lib/concepts/concept-team-dag"),
      import("../src/lib/concepts/concept-team-queue"), import("../src/lib/concepts/concept-days"), import("../src/lib/concepts/concept-calendar"),
      import("../src/lib/concepts/concept-plan-load"), import("../src/lib/concepts/concept-plan-candidates"), import("../src/lib/concepts/concept-item-select"),
      import("../src/lib/concepts/concept-mock-blueprint"), import("../src/lib/concepts/concept-tracking"), import("../src/lib/team/team-resolve-facts"),
      import("../src/lib/concepts/concept-image-facts"), import("../src/lib/concepts/concept-item-views"), import("../src/lib/concepts/concept-items-store"),
      import("../src/lib/concepts/concept-attempts")]);
    const T = dayOfIso("2026-11-02"), at = (day: number, hours = 10) => new Date(berlinDateOfDay(day).getTime() + hours * 3_600_000), E = T + 21;
    const MOD = { semester: 1, subjectMain: "Statistik I" }, M = { ...MOD, moduleCode: "M24" };
    let seq = 0;
    /** His module: a lecture (T−30) and its Procedure concepts, each with a verified „when“ fact. */
    const world = async (names: string[]) => {
      const u = await W.mkUser(), l = await prisma.conceptLecture.create({ data: { userId: u, uploadId: `up-${++seq}`, ...M, title: "VL", lane: "team", createdAt: at(T - 30) } });
      const cs = [], whens = [];
      for (const name of names) {
        const c = await prisma.concept.create({ data: { userId: u, lectureId: l.id, ...M, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Procedure", tier: "T1",
          buildState: "built" } });
        cs.push(c);
        whens.push(await prisma.conceptFact.create({ data: { userId: u, conceptId: c.id, lectureId: l.id, handle: `F${++seq}`, type: "criterion", facet: "when", subject: name,
          text: `${name}: prüft einen Mittelwert gegen einen Normwert.`, anchor: "gegen einen Normwert", page: 3, status: "verified" } }));
      }
      return { u, l, cs, whens };
    };
    /** One sheet's reply reduced as the drain would (`again`: the same task's retry). */
    const sheet = async (u: string, keyMap: Record<string, string>, tasks: ProcedureTaskReply[]) => {
      const jobId = `job-${++seq}`;
      const src = async (kind: string, text: string, sha256: string) => (await prisma.conceptSource.create({ data: { userId: u, uploadId: jobId, ordinal: 0, kind, name: kind,
        mimeType: "application/pdf", format: "pdf", pageCount: 1, ...MOD, sha256, pages: { create: [{ userId: u, page: 1, title: "", text, tableText: "" }] } } })).id;
      const [sheetSourceId, solutionSourceId] = [await src("sheet", SHEET, "5ac0ffee5ac0ffee5ac0"), await src("solution", SOLUTION, `s${seq}`)];
      const { run } = await createRun({ userId: u, kind: "sheet", jobId, subjectMain: MOD.subjectMain },
        sheetStart({ sheetSourceId, solutionSourceId, moduleCode: "M24", procedureIds: Object.values(keyMap) }), at(T));
      const { id } = await prisma.conceptTask.findFirstOrThrow({ where: { runId: run.id, role: "author_procedure" } });
      await prisma.conceptTask.update({ where: { id }, data: { keyMap: js(keyMap) } });
      const reduce = async () => procedureReducer.reduce({ userId: u, language: "german" as const, now: at(T), run: (await readRun(run.id))!, served: null, taskId: id, warn: () => {} },
        (await readTask(id)) as never, { tasks, none: null });
      await reduce();
      return reduce;
    };
    const itemsOf = async (u: string) => (await prisma.conceptItem.findMany({ where: { userId: u }, orderBy: { id: "asc" } })).map((i) => ({ ...i, p: JSON.parse(i.payload) }));
    type Item = Awaited<ReturnType<typeof itemsOf>>[number];
    const find = (items: Item[], label: string, form: string) => items.find((i) => i.p.label === label && i.form === form)?.id ?? "?";
    const due = (u: string, stage: number, day = T) => prisma.conceptMemory.updateMany({ where: { userId: u, unitKind: "procedure" },
      data: { stage, phase: "review", ladderDueDate: berlinDateOfDay(day), nextReviewDate: berlinDateOfDay(day) } });
    const serve = (id: string, day: number, hours = 10) => prisma.conceptItem.update({ where: { id }, data: { exposures: 1, lastServedAt: at(day, hours) } });
    const unitOf = async (conceptId: string) => (await prisma.conceptProcedure.findFirstOrThrow({ where: { conceptId } })).id;
    const pick = async (u: string, unit: string, stage: "worked" | "faded" | "full", day = T) => {
      const b = (await loadPlanData(u, at(day), day)).banks.get(`procedure:${unit}`);
      const s = b ? selectItemForUnit(b.unit, { kind: "procedure", stage }, b.bank, { today: day }) : null;
      return s && "itemId" in s ? s.itemId : "need";
    };
    /** The day plan's slot of a unit: its item, "need" while one would be written, null when the unit plans nothing that day. */
    const slotOf = async (u: string, unit: string, day = T, hours = 10) => {
      const D = await loadPlanData(u, at(day, hours), day), s = planInputFor(D, day).slots.get(`procedure:${unit}`);
      return s ? s.itemId ?? "need" : null;
    };
    const mock = async (u: string, itemId: string, unit: string) => {
      await prisma.conceptItem.update({ where: { id: itemId }, data: { status: "holdout", holdout: true } });
      const exam = await prisma.exam.create({ data: { userId: u, ...MOD, date: berlinDateOfDay(E) } });
      return prisma.conceptMock.create({ data: { userId: u, ...M, examId: exam.id, status: "ready", plannedDay: berlinDateOfDay(T + 5), durationMin: 8,
        blueprint: js({ durationMin: 8, slots: [{ format: "calc", points: 100, unitKind: "procedure", unitId: unit, itemId, fresh: false }] }) } });
    };

    // §1 groups by what shows
    console.log("§1 groups by what an item shows, through the reducer, the hold and the pool (COR-02, SEC-R2-01)");
    const g1 = await world(["Standardfehler des Mittelwerts", "Einstichproben-t-Test"]);
    await sheet(g1.u, { P1: g1.cs[0].id, P2: g1.cs[1].id }, [T2A, T3A, T3B]);
    const i1 = await itemsOf(g1.u), task3a = i1.find((i) => i.p.label === "Aufgabe 3a")?.p.task;
    check("3b computes with 3a's 0,85 as an operand, no step copied: its items carry 3a's group; 2a's none",
      !!task3a && i1.filter((i) => i.p.label === "Aufgabe 3b").every((i) => i.p.group === task3a) && i1.filter((i) => i.p.label === "Aufgabe 2a").every((i) => i.p.group === undefined),
      i1.map((i) => [i.p.label, i.form, i.p.group ?? null]));
    const g1c = await world(["Standardfehler des Mittelwerts", "Einstichproben-t-Test"]);
    await sheet(g1c.u, { P1: g1c.cs[0].id, P2: g1c.cs[1].id }, [T3A, T3C]);
    const i1c = await itemsOf(g1c.u);
    check("…3c's statement „Rechnen Sie mit SE = 0,85.“: one group too", i1c.filter((i) => i.p.label === "Aufgabe 3c").every((i) => i.p.group === i1c.find((x) => x.p.label === "Aufgabe 3a")?.p.task));
    const [seUnit, tUnit] = [await unitOf(g1.cs[0].id), await unitOf(g1.cs[1].id)];
    await due(g1.u, 1);
    const m1 = await mock(g1.u, find(i1, "Aufgabe 3a", "full"), seUnit);
    check("a ready mock holds 3a's full item: 3b's worked item, which shows 0,85, never serves in the t-test unit — and the unit plans no slot",
      (await pick(g1.u, tUnit, "worked")) === "need" && (await slotOf(g1.u, tUnit)) === null);
    await prisma.conceptMock.update({ where: { id: m1.id }, data: { status: "skipped" } });
    check("…counter-case: the mock skipped → 3b's worked item serves", (await pick(g1.u, tUnit, "worked")) === find(i1, "Aufgabe 3b", "worked"));
    const poolOf = async (servedDaysAgo: number) => {
      const g = await world(["Standardfehler des Mittelwerts", "Einstichproben-t-Test"]);
      await sheet(g.u, { P1: g.cs[0].id, P2: g.cs[1].id }, [T3A, T3B]);
      const i = await itemsOf(g.u);
      await serve(find(i, "Aufgabe 3b", "worked"), T - servedDaysAgo);
      const exam = await prisma.exam.create({ data: { userId: g.u, ...MOD, date: berlinDateOfDay(E) } });
      await prisma.conceptModuleProfile.create({ data: { userId: g.u, ...M, examId: exam.id, formatMix: js({ calc: 100 }), durationMin: 8, confirmedAt: at(T - 5) } });
      const m = await prisma.conceptMock.create({ data: { userId: g.u, ...M, examId: exam.id, plannedDay: berlinDateOfDay(E - 7), durationMin: 8 } });
      return { slot: (await assembleMock(g.u, m.id, at(T)))?.blueprint.slots[0], full: [find(i, "Aufgabe 3a", "full"), find(i, "Aufgabe 3b", "full")] };
    };
    const [near, far] = [await poolOf(2), await poolOf(20)];
    check("3b's worked item shown 2 days before: the pool holds out no full item of the group (3a's answer was on screen)",
      near.slot?.fresh === true && near.slot.itemId === null, near.slot);
    check("…counter-case: shown 20 days before → a full item of the group pooled", far.full.includes(far.slot?.itemId ?? ""), far.slot);

    // §2 one stage of a group a day
    console.log("§2 one stage of a group a day (SEC-R2-03)");
    const g2 = await world(["Standardfehler des Mittelwerts", "Einstichproben-t-Test"]);
    await sheet(g2.u, { P1: g2.cs[0].id, P2: g2.cs[1].id }, [T3A, T3B]);
    const i2 = await itemsOf(g2.u), [se2, t2] = [await unitOf(g2.cs[0].id), await unitOf(g2.cs[1].id)], group2 = new Set(i2.map((i) => i.id));
    await due(g2.u, 1);
    const day1 = [await slotOf(g2.u, se2), await slotOf(g2.u, t2)];
    check("both units due on the sheet's first day: one slot takes an item of the group, the other unit plans nothing (it waits)",
      day1.filter((x) => x !== null && group2.has(x)).length === 1 && day1.includes(null), day1);
    const waited = day1[0] === null ? se2 : t2, took = day1[0] === null ? day1[1] : day1[0];
    await serve(String(took), T);
    await prisma.conceptMemory.updateMany({ where: { userId: g2.u, unitId: waited === se2 ? t2 : se2 }, data: { ladderDueDate: berlinDateOfDay(T + 6), nextReviewDate: berlinDateOfDay(T + 6) } });
    const next = await slotOf(g2.u, waited, T + 1);
    check("…the next day the waiting unit serves its item of the group", next !== null && next !== "need" && group2.has(next), next);
    const g3 = await world(["Standardfehler des Mittelwerts", "Einstichproben-t-Test"]);
    await sheet(g3.u, { P1: g3.cs[0].id, P2: g3.cs[1].id }, [T3A, T3B]);
    const i3 = await itemsOf(g3.u), [se3, t3] = [await unitOf(g3.cs[0].id), await unitOf(g3.cs[1].id)];
    await due(g3.u, 3);
    await prisma.conceptMemory.updateMany({ where: { userId: g3.u, unitId: t3 }, data: { ladderDueDate: berlinDateOfDay(T + 6), nextReviewDate: berlinDateOfDay(T + 6) } });
    const evening = async (shownOn: number) => { await serve(find(i3, "Aufgabe 3b", "worked"), shownOn, 8); return slotOf(g3.u, se3, T, 18); };
    const [today, yesterday] = [await evening(T), await evening(T - 1)];
    check("3b's worked item shown this morning in the t-test unit: the SE unit, whose only group it is, plans nothing that evening (the rest alone would serve 3a's full)",
      today === null, today);
    check("…counter-case: shown yesterday → the SE unit serves 3a's full item", yesterday === find(i3, "Aufgabe 3a", "full"), yesterday);

    // §3 his existing row
    console.log("§3 a sheet never writes a memory row he already has (DS14R2-01)");
    const g4 = await world(["z-Transformation", "Standardfehler des Mittelwerts"]);
    const [kF, kM] = g4.cs;
    const steps = await prisma.conceptFact.create({ data: { userId: g4.u, conceptId: kF.id, lectureId: g4.l.id, handle: "F-steps", type: "criterion", facet: "steps", subject: kF.name,
      text: "Erst die Abweichung vom Mittelwert, dann durch die Standardabweichung teilen.", anchor: "durch die Standardabweichung teilen", page: 3, status: "verified" } });
    const pF = await prisma.conceptProcedure.create({ data: { userId: g4.u, conceptId: kF.id, handle: "P1", builtBy: "build-task", status: "active" } });
    const live = await prisma.conceptMemory.create({ data: { userId: g4.u, conceptId: kF.id, lectureId: g4.l.id, ...M, unitKind: "procedure", unitId: pF.id, tier: "T1", phase: "review",
      reps: 3, stage: 2, ladderDueDate: berlinDateOfDay(T + 3), nextReviewDate: berlinDateOfDay(T + 3), version: 4 } });
    for (const f of [g4.whens[0], steps]) await muteUnits(g4.u, "fact", f.id, true, at(T - 2));
    await muteUnits(g4.u, "concept", kM.id, true, at(T - 2));
    const before = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: live.id } });
    const again = await sheet(g4.u, { P1: kF.id, P2: kM.id }, [{ ...T2A, procedure: "P1" }, { ...T3A, procedure: "P2" }]);
    await again();
    const after = await prisma.conceptMemory.findUniqueOrThrow({ where: { id: live.id } });
    const fresh = await prisma.conceptMemory.findFirst({ where: { userId: g4.u, unitKind: "procedure", conceptId: kM.id } });
    check("his facts muted one by one, his live procedure row untouched by the sheet (and its retry): unmuted, version, both dates the same",
      before.muted === false && js([after.muted, after.version, after.ladderDueDate, after.nextReviewDate, after.stage]) === js([false, 4, before.ladderDueDate, before.nextReviewDate, 2]),
      [before.version, after.version, after.muted]);
    check("…and still in his plan on its day; the muted concept's new row is created muted (version 0 after the retry)",
      (await loadPlanData(g4.u, at(T + 3), T + 3)).rows.some((r) => r.id === live.id) && fresh?.muted === true && fresh.version === 0, fresh);

    // §4 the „when“ fact
    console.log("§4 the „when“ fact dropped or retired keeps the calculations (DS14R2-02)");
    const quick = (u: string, l: string, c: string, factId: string) => prisma.conceptItem.create({ data: { userId: u, dedupeKey: `q-${++seq}`, ...M, lectureId: l, conceptId: c,
      family: "forward_cue", lane: "breadth", form: "forward", text: "Wann passt der Einstichproben-t-Test?", status: "live", targets: js({ facts: [factId], sets: [], cores: [], procedures: [],
        edges: [], primary: { kind: "fact", id: factId } }), secret: js({ family: "forward_cue", elements: [{ id: "E1", text: "Mittelwert gegen Normwert", factIds: [factId], core: true }] }) } });
    // [P14 visual-check review RT-01, COR-05, DS-VIS-R2-02] „Folie sagt etwas anderes“ on the fact's card first suspends the worked item
    // through its line: the drop brings it back live without it — unless an answer of it was refuted or a fact it still cites is out
    // (keepFacts' restore rule); [recheck RECHK-06] only a suspended one: the worked item he reported himself stays reported
    for (const [what, drop, report, kept] of [["fixWrongFacts", "fix", false, null], ["retireImageFact", "retire", false, null],
      ["a report, then fixWrongFacts", "fix", true, null], ["a report, then retireImageFact", "retire", true, null],
      ["a report, a refuted answer, then fixWrongFacts", "fix", true, "refuted"], ["a report, another cited fact out, then fixWrongFacts", "fix", true, "fact"],
      ["the worked item reported itself, then retireImageFact", "retire", "self", "self"]] as const) {
      const g = await world(["Einstichproben-t-Test"]), w = g.whens[0];
      await sheet(g.u, { P1: g.cs[0].id, P2: g.cs[0].id }, [{ ...T3B, procedure: "P1" }]);
      const q = await quick(g.u, g.l.id, g.cs[0].id, w.id);
      const workedId = (await prisma.conceptItem.findFirstOrThrow({ where: { userId: g.u, family: "procedure", form: "worked" } })).id;
      if (report) {
        await reportItem(g.u, report === "self" ? workedId : q.id, { reason: "slide_differs" }, at(T + 1));
        if (kept === "refuted") await prisma.conceptAttempt.create({ data: { userId: g.u, itemId: workedId, clientAttemptId: `r${++seq}`, studyDay: T, status: "graded",
          grader: "code", verdict: "wrong", confidence: "sure", confidentError: "refuted", answerMs: 60_000, submittedAt: at(T) } });
        if (kept === "fact") {
          const other = await prisma.conceptFact.create({ data: { userId: g.u, conceptId: g.cs[0].id, lectureId: g.l.id, handle: `F${++seq}`, type: "criterion", facet: "steps",
            subject: g.cs[0].name, text: "Erst die Differenz, dann durch den Standardfehler teilen.", anchor: "durch den Standardfehler", page: 3, status: "suspended" } });
          await prisma.conceptItem.update({ where: { id: workedId }, data: { targets: js({ facts: [other.id], sets: [], cores: [], procedures: [], edges: [], primary: null }) } });
        }
        check(`${what}: ${report === "self" ? "the worked item reported" : "the report suspends the fact and the worked item through its line"}; faded and full stay live`,
          (await prisma.conceptItem.findUniqueOrThrow({ where: { id: workedId } })).status === (report === "self" ? "reported" : "suspended")
          && (await prisma.conceptFact.findUniqueOrThrow({ where: { id: w.id } })).status === (report === "self" ? "verified" : "suspended"));
      }
      if (drop === "fix") await fixWrongFacts({ userId: g.u, language: "german", now: at(T + 1), run: null, served: null, taskId: "recheck-1", warn: () => {} } as never,
        [{ factId: w.id, result: false, quote: null, note: "nicht auf der Folie", taskId: "recheck-1" }], "fix");
      else await retireImageFact(g.u, w.id, g.cs[0].id, at(T + 1), false, "conflict_lost");
      const items = await prisma.conceptItem.findMany({ where: { userId: g.u, family: "procedure" }, select: ITEM_SELECT });
      const worked = items.find((i) => i.form === "worked") as ItemRow;
      const lineGone = JSON.parse(worked.secret).selfExplain === null && !("selfExplain" in JSON.parse(worked.payload)) && JSON.parse(worked.secret).steps.length === 2;
      if (kept) {
        const held = kept === "self" ? "reported" : "suspended";
        if (kept === "self") await due(g.u, 1, T + 2);
        check(`counter-case, ${what}: its line goes, the worked item stays ${held} (${kept === "self" ? "its re-check is open; never served" : kept === "fact" ? "a fact it cites is out" : "an answer of it was refuted"}); faded and full live`,
          lineGone && worked.status === held && items.filter((i) => i.form !== "worked").every((i) => i.status === "live")
          && (kept !== "self" || (await pick(g.u, await unitOf(g.cs[0].id), "worked", T + 2)) !== worked.id), items.map((i) => [i.form, i.status]));
        continue;
      }
      const view = serveItemView(worked, { language: "german", mode: "study", lecture: null, conceptName: g.cs[0].name, exposures: 0, intake: false, criterion: null, examFormat: false,
        refresh: false, estSeconds: 180 });
      check(`${what}: worked, faded and full ${report ? "live (the worked item back from suspended)" : "stay live"}; the worked item loses only its self-explanation and its question`,
        items.length === 3 && items.every((i) => i.status === "live") && lineGone, items.map((i) => [i.form, i.status]));
      await due(g.u, 1, T + 2);
      check(`…it asks code's default line and serves on the unit's next day; an item keyed by the fact goes ${drop === "fix" ? (report ? "nowhere (reported)" : "stale") : "retired"}`,
        view.procedure?.selfExplain === "Erkläre in einem Satz, warum der letzte Schritt so gerechnet wird."
        && (await pick(g.u, await unitOf(g.cs[0].id), "worked", T + 2)) === worked.id
        && (await prisma.conceptItem.findUniqueOrThrow({ where: { id: q.id } })).status === (drop === "fix" ? (report ? "reported" : "stale") : "retired"));
    }

    // §5 the day's counts
    console.log("§5 the day's counts: every slot of a procedure unit is a calculation, its relearn too (VIS14-1)");
    {
      const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
      const g = await world(["z-Standardisierung"]);
      await sheet(g.u, { P1: g.cs[0].id }, [T2A]);
      await due(g.u, 3);
      const unit = await unitOf(g.cs[0].id), full = find(await itemsOf(g.u), "Aufgabe 2a", "full");
      // the counter-case beside it: a fact unit of the same lecture, a reverse cue due today
      const c = await prisma.concept.create({ data: { userId: g.u, lectureId: g.l.id, ...M, handle: `K${++seq}`, name: "Standardabweichung", rank: "A", card: "{}", lane: "team",
        cardKind: "Definition", tier: "T1" } });
      const f = await prisma.conceptFact.create({ data: { userId: g.u, conceptId: c.id, lectureId: g.l.id, moduleCode: "M24", handle: `F${++seq}`, type: "definition", facet: "definition",
        tier: "T1", subject: "Standardabweichung", text: "Standardabweichung: die Wurzel der Varianz.", anchor: "die Wurzel der Varianz", page: 4, status: "verified" } });
      await prisma.conceptMemory.create({ data: { userId: g.u, conceptId: c.id, lectureId: g.l.id, ...M, unitKind: "fact", unitId: f.id, tier: "T1", phase: "review", stability: 20, reps: 3,
        lastReviewAt: at(T - 10), lastForm: "reverse", lastCorrect: true, ladderDueDate: berlinDateOfDay(T), nextReviewDate: berlinDateOfDay(T) } });
      const cue = await prisma.conceptItem.create({ data: { userId: g.u, ...M, lectureId: g.l.id, conceptId: c.id, family: "reverse_cue", lane: "breadth", status: "live",
        text: "Wie heißt die Wurzel der Varianz?", secret: "{}", targets: js({ facts: [f.id], sets: [], cores: [], procedures: [], edges: [], primary: { kind: "fact", id: f.id } }),
        dedupeKey: `q-${++seq}` } });
      /** The day's Runden: state, cards (quick + closed), calculations, relearns. */
      const rows = async () => (await fetchDayPlan(g.u, at(T, 11))).view?.runden.map((r) => [r.state, r.counts.quick + r.counts.closed, r.counts.procedure, r.counts.relearn]);
      const planned = await rows();
      check("planned: the due calculation counts as one, the fact's cue as a card", js(planned) === js([["planned", 1, 1, 0]]), planned);
      // both answered wrong in a finished Runde (the full item „sicher“, as the Pearson item in the pane): each unit's criterion stays open
      const runde = await prisma.conceptRunde.create({ data: { userId: g.u, key: `vis14-${++seq}`, semester: 1, subjectMain: MOD.subjectMain, studyDay: T, status: "done", startedAt: at(T, 9),
        items: js([{ itemId: full, unitKind: "procedure", unitId: unit, planKind: "procedure", criterion: 1 }, { itemId: cue.id, unitKind: "fact", unitId: f.id, planKind: "review", criterion: 1 }]),
        queue: "[]" } });
      for (const [itemId, confidence] of [[full, "sure"], [cue.id, null]] as const) {
        await prisma.conceptAttempt.create({ data: { userId: g.u, itemId, clientAttemptId: `v${++seq}`, rundeId: runde.id, studyDay: T, status: "graded", grader: "code", verdict: "wrong",
          confidence, answerMs: 60_000, submittedAt: at(T, 9) } });
      }
      const after = await rows();
      check("…both wrong: the relearn Runde counts the calculation's relearn as a calculation (it read „1 Karte“ more), the fact's relearn still as a card; the done Runde by its items",
        js(after) === js([["planned", 1, 1, 2], ["done", 1, 1, 0]]), after);
      // [P14 visual-check review RT-05] the unit's own serve this morning (a relearn) keeps its group: its other stages stay plannable
      await serve(full, T, 9);
      const group5 = new Set((await itemsOf(g.u)).filter((i) => i.p.label === "Aufgabe 2a").map((i) => i.id)), relearn = await slotOf(g.u, unit, T, 11);
      check("…its full item served this morning in that Runde: the relearn still plans a slot of the group (a serve in another unit holds it: §2)",
        relearn !== null && relearn !== "need" && group5.has(relearn), relearn);
    }
  } finally {
    W.close();
  }
  if (failures) {
    console.error(`\n${failures} check(s) failed`);
    process.exit(1);
  }
  console.log("\nconceptprocedure (tests/test-concept-procedure-13.ts): all checks passed");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
