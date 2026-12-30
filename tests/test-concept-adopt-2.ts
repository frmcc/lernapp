// @suite conceptadopt
// Konzept-Lernen P11 — adopted ladder cores in the planner: twins on their due day, the deep fallback, off, lectureCount
/*
 * DB-backed like tests/test-concept-plan-db.ts (`prisma db push` into a temp dir, no dotenv, no Turso, no model call); every
 * instant passed in; statistics only (root rule 12). The adopted state is seeded directly, never through `concept-adopt.ts`:
 * a lane-"ladder" concept with `dialsAdoptedAt`, its core row by `concept-memory.ts › seedCoreFromLadder` (both dates
 * copied), its depth by `concept-depth.ts › seedDepthFromStufe`, twins as the P11 spec's §2 writes them. Pins (spec §4,
 * SK-09, SK-10, SK-13): `concept-item-select.ts › openTwinOf`, `concept-items-store.ts › unitBanks`/`› isRelearnItem`,
 * `concept-plan-load.ts › PlanKern`, `concept-plan-candidates.ts › planInputFor`, `concept-plan-queries.ts › dayView`.
 * §1 pure · §2 the due day · §3 served, answered, spent · §4 the fallback · §5 backlog, budget · §6 off, reopened, team
 * Kern, phases, forecast (a rebuilt core: tests/test-concept-adopt-5.ts §3) · §7 lectureCount
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { openTwinOf, selectItemForUnit, type BankItem, type FormRequest, type SelectUnit } from "../src/lib/concepts/concept-item-select";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

console.log("§1 pure: the selector and the relearn twin");
const U: SelectUnit = { kind: "core", id: "C-var", conceptId: "C-var", lastFamily: null, weakMembers: [], hypercorrection: false, productionSuccesses: 0, unsuitableForms: [], deepRejections: 0 };
const bankDeep = (id: string, o: Partial<BankItem> = {}): BankItem => ({ id, family: "deep", status: "live", holdout: false, depth: 2, form: "contrast", exposures: 0, lastServedDay: null, ...o });
const T1 = bankDeep("T-1", { legacy: true, exposures: 1, lastServedDay: 104 }), T2 = bankDeep("T-2", { legacy: true, exposures: 1, lastServedDay: 90 });
const T3 = bankDeep("T-3", { legacy: true, lastServedDay: 104 });
check("openTwinOf: by the selector's order (fewest exposures, longest unseen, id); none → null",
  openTwinOf([T1, T2, T3])?.id === "T-3" && openTwinOf([T1, T2])?.id === "T-2" && openTwinOf([T2, { ...T2, id: "T-0" }])?.id === "T-0"
  && openTwinOf([bankDeep("D-1")]) === null && openTwinOf([]) === null);
check("…never a retired or holdout twin, never an unmarked deep item", openTwinOf([{ ...T3, status: "retired" }, { ...T2, holdout: true }, bankDeep("D-0")]) === null);
const req = (o: Partial<Extract<FormRequest, { kind: "deep" }>> = {}): FormRequest => ({ kind: "deep", depth: 2, forms: ["contrast"], partnerId: null, nonPromoting: false, examFormat: false, ...o });
const opt = { today: 105, studyDaysSince: (d: number) => 105 - d };
check("twinId: the twin is served though served 1 study day ago (no rest rule), before a fresh item",
  eq(selectItemForUnit(U, req({ twinId: "T-1" }), [bankDeep("D-2"), T1], opt), { itemId: "T-1" }));
check("…without twinId the rest rule holds it back; a twinId not live in the bank falls back to the request",
  eq(selectItemForUnit(U, req(), [T1, bankDeep("D-2")], opt), { itemId: "D-2" })
  && eq(selectItemForUnit(U, req({ twinId: "T-1" }), [{ ...T1, status: "retired" }], opt), { need: { kind: "deep", conceptId: "C-var", depth: 2, form: "contrast", partnerId: null, examFormat: false } }));
check("…a hypercorrection still serves its relearn statement first",
  eq(selectItemForUnit({ ...U, hypercorrection: true }, req({ twinId: "T-1" }), [T1, bankDeep("R-1", { family: "statement", form: "relearn", depth: null })], opt), { itemId: "R-1" }));

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-adopt-2-test-"));
  const dbUrl = `file:${path.join(dir, "adopt.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const Q = await import("../src/lib/concepts/concept-plan-queries");
    const L = await import("../src/lib/concepts/concept-plan-load");
    const S = await import("../src/lib/concepts/concept-items-store");
    const { serveItemView } = await import("../src/lib/concepts/concept-item-views");
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay } = await import("../src/lib/concepts/concept-days");
    const { seedDepthFromStufe } = await import("../src/lib/concepts/concept-depth");
    const { KIND_DEPTH_FORMS, depthTargetFor } = await import("../src/lib/concepts/concept-item-contract");
    const { MEMORY_RULE_VERSION, seedCoreFromLadder } = await import("../src/lib/concepts/concept-memory");
    const { RETRY_MINUTES } = await import("../src/lib/concepts/concept-minutes");
    const { CONCEPT_POLICY: P } = await import("../src/lib/concepts/concept-policy");
    type Build = Awaited<ReturnType<typeof Q.buildPlanInput>>;
    type Kind = keyof typeof KIND_DEPTH_FORMS;

    check("isRelearnItem: a relearn question's twin (worked_contrast) is; a plain twin, a team worked contrast are not",
      S.isRelearnItem({ form: "worked_contrast", legacyQuestionId: "q1" }) && !S.isRelearnItem({ form: "explain", legacyQuestionId: "q1" })
      && !S.isRelearnItem({ form: "worked_contrast", legacyQuestionId: null }) && !S.isRelearnItem({ form: "worked_contrast" })
      && S.isRelearnItem({ form: "relearn" }) && S.isRelearnItem({ form: "explain", authorRole: "author_relearn" }));

    const TUE = dayOfIso("2026-11-10"), WED = TUE + 1, THU = TUE + 2;
    const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * 3_600_000);
    const date = (day: number) => berlinDateOfDay(day);
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    /** The spec's §2 form of a twin, for the operations used here (relearn → worked_contrast). */
    const FORM: Record<string, string> = { recall: "explain", explanation: "explain", comparison: "contrast", application: "vignette" };
    let seq = 0;
    type Seed = { level?: number; phase?: "review" | "relearn"; maintenance?: number; lapses?: number; graded?: number | null; due: number; kind?: Kind;
      cardRev?: number; tracked?: boolean; reason?: string | null; adopted?: boolean; lane?: string; cycleSize?: number };

    /** One account (engine team) with a ladder lecture of M5 (Mon–Fri `wd`, Saturday 45, Sunday off). */
    async function world(tag: string, wd = 60) {
      const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
      await prisma.appConfig.create({ data: { userId, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [wd, wd, wd, wd, wd, 45, 0] }) } });
      const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Inferenzstatistik", lane: "ladder", buildState: "legacy", createdAt: at(TUE - 40) } });
      /** An adopted Kern: the ladder columns, the depth seeded from its Stufe, a core row with both dates copied. */
      const core = async (name: string, o: Seed) => {
        const level = o.level ?? 2, phase = o.phase ?? "review", maint = o.maintenance ?? 0, kind = o.kind ?? "Theory", graded = o.graded === undefined ? TUE - 21 : o.graded;
        const ds = seedDepthFromStufe(level, phase, maint, depthTargetFor(kind, false, P.depth), graded);
        const ms = seedCoreFromLadder(level, phase, maint, o.lapses ?? 0, graded, o.due, P.memory);
        const lastGradedAt = graded === null ? null : at(graded, 18), day = (d: number | null) => (d === null ? null : date(d));
        const c = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: o.lane ?? "ladder",
          tracked: o.tracked ?? true, trackedReason: o.reason === undefined ? "rank" : o.reason, level, phase, maintenance: maint, lapseCount: o.lapses ?? 0, cycleSize: o.cycleSize ?? 1,
          ladderDueDate: date(o.due), nextReviewDate: date(o.due), lastGradedAt, kern: true, cardKind: kind, depth: ds.depth, depthPasses: ds.passes,
          depthLastPassAt: day(ds.lastPassDay), depthLastDeepAt: day(ds.lastDeepDay), dialsAdoptedAt: o.adopted === false ? null : at(TUE - 1, 7), cardRev: o.cardRev ?? 0 } });
        await prisma.conceptMemory.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, ...MOD, unitKind: "core", unitId: c.id, tier: "T1", phase: ms.phase,
          stability: ms.stability, reps: ms.reps, lapses: ms.lapses, lastReviewAt: lastGradedAt, lastCorrect: ms.lastCorrect, ladderDueDate: c.ladderDueDate,
          nextReviewDate: c.nextReviewDate, ruleVersion: MEMORY_RULE_VERSION } });
        return c;
      };
      /** The twin of an open ladder question of `c` (P11 spec §2). */
      const twin = async (c: { id: string; name: string; level: number; cycle: number; cardKind: string | null }, o: { kind?: string; operation?: string; slot?: number } = {}) => {
        const kind = o.kind ?? "normal", operation = o.operation ?? "comparison", el = `${c.name} misst die Streuung`;
        const q = await prisma.conceptQuestion.create({ data: { userId, conceptId: c.id, lectureId: lecture.id, cycle: c.cycle, slot: o.slot ?? 1, level: c.level, kind, operation,
          text: `Grenze ${c.name} vom Median ab (${o.slot ?? 1}).`, expected: JSON.stringify([el]) } });
        return prisma.conceptItem.create({ data: { userId, ...MOD, lectureId: lecture.id, conceptId: c.id, family: "deep", lane: "depth", depth: Math.min(c.level, 4),
          form: kind === "relearn" ? "worked_contrast" : FORM[operation] ?? "explain", operation, cardKind: c.cardKind, text: q.text, payload: "{}",
          secret: JSON.stringify({ family: "deep", elements: [{ id: "E1", text: el, factIds: [], core: true, kind: "legacy" }], ruleOut: null }),
          targets: JSON.stringify({ facts: [], sets: [], cores: [c.id], procedures: [], edges: [], primary: { kind: "core", id: c.id } }), gradingMode: "legacy", status: "live",
          authorRole: "legacy", holdout: false, legacyQuestionId: q.id, dedupeKey: `legacy:${q.id}` } });
      };
      const answer = (itemId: string, status: string, day: number, recall = 1) => prisma.conceptAttempt.create({ data: { userId, itemId, clientAttemptId: `a${++seq}`, studyDay: day,
        status, grader: "deep", answerText: "Mittel der Abweichungsquadrate.", submittedAt: at(day, 11),
        ...(status === "graded" ? { recall, verdict: recall ? "pass" : "fail", gradedAt: at(day, 12) } : {}) } });
      const build = (day: number) => Q.buildPlanInput(userId, at(day));
      return { userId, lecture, core, twin, answer, build };
    }
    const slotOf = (b: Build, unitId: string) => [...b.slots.values()].find((s) => s.item.unitId === unitId);
    const slotsOf = (b: Build, unitId: string) => [...b.slots.values()].filter((s) => s.item.unitId === unitId);

    console.log("§2 the core's copied due day: one depth slot, its twin");
    const w = await world("twin");
    const varianz = await w.core("Varianz", { level: 2, due: WED });
    const tw = await w.twin(varianz);
    const onDue = await w.build(WED), sD = slotOf(onDue, varianz.id);
    check("on the copied due day one slot: kind deep, depth lane, the twin at its depth 2 and form contrast, promoting, no intake",
      slotsOf(onDue, varianz.id).length === 1 && sD?.item.kind === "deep" && sD.item.lane === "depth" && sD.itemId === tw.id && sD.item.depth === 2 && sD.item.form === "contrast"
      && !sD.item.nonPromoting && !sD.item.examFormat && sD.item.intakeDay === null && sD.item.dueDay === WED && sD.item.kern && !sD.item.mandatory && sD.need === null, sD?.item);
    check("…deep_2's minutes (prior + the RETRY share), a slack",
      Math.abs((sD?.item.minutes ?? 0) - (P.minutesPrior.deep_2 + (1 - (sD?.item.predictedRecall ?? 0)) * RETRY_MINUTES)) < 1e-9 && sD?.item.slack !== null, sD?.item.minutes);
    check("…the day before, nothing (the copied date, not the Stufe's cadence)", slotsOf(await w.build(TUE), varianz.id).length === 0);
    const se = await w.core("Standardfehler", { level: 4, phase: "relearn", lapses: 1, due: WED });
    const relearnTwin = await w.twin(se, { kind: "relearn" });
    const sR = slotOf(await w.build(WED), se.id);
    check("a relearn core (Stufe 4, dial depth 3): kind deep, never relearn; its relearn twin at the twin's depth 4, not mandatory",
      sR?.item.kind === "deep" && sR.itemId === relearnTwin.id && sR.item.form === "worked_contrast" && sR.item.depth === 4 && !sR.item.mandatory, sR?.item);
    const plan = await Q.fetchDayPlan(w.userId, at(WED));
    const frozen = (await Promise.all(plan.rounds.map((rd) => Q.planRoundItems(w.userId, rd.key, at(WED))))).flatMap((ri) => ri?.items ?? []);
    const fz = (id: string) => frozen.find((i) => i.itemId === id);
    check("the Runde freezes both as planKind deep, promoting, criterion 1, formKey deep_2 / route; nothing over budget",
      fz(tw.id)?.planKind === "deep" && fz(tw.id)?.formKey === "deep_2" && !fz(tw.id)?.nonPromoting && fz(tw.id)?.criterion === 1
      && fz(relearnTwin.id)?.planKind === "deep" && fz(relearnTwin.id)?.formKey === "route" && plan.plan.overBudget === 0, frozen);
    const rowOf = (id: string) => prisma.conceptItem.findUniqueOrThrow({ where: { id }, select: S.ITEM_SELECT });
    const ctx = { language: "german" as const, mode: "study" as const, lecture: null, conceptName: "Standardfehler", exposures: 0, intake: false, criterion: null,
      examFormat: false, refresh: false, estSeconds: 150 };
    const rv = serveItemView(await rowOf(relearnTwin.id), ctx);
    check("serveItemView: the relearn twin reads „Wiederholung“ (labelKey relearn), names its concept; a plain twin has no label",
      rv.labelKey === "relearn" && rv.headerConcept === "Standardfehler" && serveItemView(await rowOf(tw.id), ctx).labelKey === null);

    console.log("§3 served but unanswered comes back; an answer spends the twin");
    await prisma.conceptItem.update({ where: { id: tw.id }, data: { exposures: 1, lastServedAt: at(WED, 9) } });
    const bankOf = async (day: number, id: string) => (await L.loadPlanData(w.userId, at(day), day)).banks.get(`core:${id}`)?.bank ?? [];
    check("served Wednesday, never answered: Thursday (still due) serves it again — no rest rule", slotOf(await w.build(THU), varianz.id)?.itemId === tw.id);
    // a deep item at the fallback's depth and form, served more often than the twin, also on Wednesday
    const plain = await prisma.conceptItem.create({ data: { userId: w.userId, ...MOD, lectureId: w.lecture.id, conceptId: varianz.id, family: "deep", lane: "depth", depth: 2, form: "contrast",
      text: "Wann ist die Varianz null?", secret: "{}", targets: JSON.stringify({ cores: [varianz.id], primary: { kind: "core", id: varianz.id } }), dedupeKey: "d:var:2", status: "live",
      exposures: 2, lastServedAt: at(WED, 9) } });
    const open = await bankOf(THU, varianz.id);
    check("the bank marks the open twin `legacy`; every other item stays as it was (no legacy key)",
      open.find((b) => b.id === tw.id)?.legacy === true && !("legacy" in (open.find((b) => b.id === plain.id) ?? { legacy: 1 })));
    const att = await w.answer(tw.id, "pending", WED);
    for (const status of ["pending", "graded", "ungraded"]) {
      await prisma.conceptAttempt.update({ where: { id: att.id }, data: { status } });
      const thu = slotOf(await w.build(THU), varianz.id), late = slotOf(await w.build(TUE + 13), varianz.id);
      check(`an answer ${status} spends it: Thursday the fallback's need (the other item rests), later that item; never the twin, no bank holds it`,
        thu?.itemId === null && thu.need?.kind === "deep" && thu.item.nonPromoting && late?.itemId === plain.id && !(await bankOf(THU, varianz.id)).some((b) => b.id === tw.id),
        [thu?.itemId, late?.itemId]);
    }
    await prisma.conceptAttempt.update({ where: { id: att.id }, data: { status: "void" } });
    check("…a void answer spends nothing: the twin is open again", slotOf(await w.build(THU), varianz.id)?.itemId === tw.id);
    const pair = await w.core("Kovarianz", { level: 2, due: WED, cycleSize: 2 });
    const p1 = await w.twin(pair, { slot: 1 }), p2 = await w.twin(pair, { slot: 2 });
    const first = slotsOf(await w.build(WED), pair.id);
    const [a, b] = [p1, p2].sort((x, y) => x.id.localeCompare(y.id));
    await w.answer(a.id, "graded", WED);
    const second = slotsOf(await w.build(THU), pair.id);
    check("two open twins of a cycle of 2: one slot a due day — the first by id, after its answer the other", first.length === 1 && first[0].itemId === a.id
      && second.length === 1 && second[0].itemId === b.id);

    console.log("§4 the fallback of a core without an open twin");
    const f = await world("fallback");
    const top = await f.core("Freiheitsgrade", { level: 5, kind: "Definition", due: TUE });
    const never = await f.core("Teststärke", { level: 1, graded: null, due: TUE });
    const proc = await f.core("Bootstrapping", { level: 2, kind: "Procedure", due: TUE });
    const fb = await f.build(TUE), sTop = slotOf(fb, top.id), sNew = slotOf(fb, never.id);
    check("a legacy core complete at target (Stufe 5): a non-promoting deep slot at its depth 3, the KIND's form, its need kind deep",
      sTop?.item.kind === "deep" && sTop.item.lane === "depth" && sTop.item.nonPromoting && sTop.item.depth === 3 && sTop.item.form === KIND_DEPTH_FORMS.Definition[3]?.[0]
      && sTop.itemId === null && !sTop.item.hasItem && eq(sTop.need, { kind: "deep", conceptId: top.id, depth: 3, form: "vignette", partnerId: null, examFormat: false }), sTop);
    const neverRow = (await L.loadPlanData(f.userId, at(TUE), TUE)).rows.find((r) => r.unitId === never.id);
    check("a never-graded legacy core (phase new): a deep fallback at depth 1 (explain), never the core's intake, not mandatory",
      neverRow?.phase === "new" && sNew?.item.kind === "deep" && sNew.item.depth === 1 && sNew.item.form === "explain" && sNew.item.nonPromoting && sNew.need?.kind === "deep", sNew?.item);
    check("a legacy Procedure (no depth forms) gets no slot — no quick core recall either", slotsOf(fb, proc.id).length === 0);
    const fbPlan = await Q.fetchDayPlan(f.userId, at(TUE));
    check("…no candidate of theirs is mandatory, intake or relearn", fbPlan.plan.overBudget === 0 && fbPlan.plan.planned.every((i) => !i.mandatory)
      && [...fb.slots.values()].every((s) => s.item.kind === "deep"));

    console.log("§5 SK-09 backlog and SK-10 budget");
    const g = await world("backlog");
    const due10: string[] = [], twinned = new Map<string, string>(), later: string[] = [];
    for (let i = 0; i < 60; i++) {
      const kind = (["Theory", "Definition", "Construct", "Method", "Clinical"] as const)[i % 5];
      const c = await g.core(`Kennwert ${i}`, { level: 1 + (i % 5), kind, graded: TUE - 14 - (i % 21), due: i < 10 ? TUE - (i % 3) : TUE + 1 + (i % 25) });
      (i < 10 ? due10 : later).push(c.id);
      if (i < 4) twinned.set(c.id, (await g.twin(c, { operation: "explanation" })).id);
    }
    const bl = await g.build(TUE), depthSlots = [...bl.slots.values()].filter((s) => s.item.lane === "depth");
    check("60 legacy cores (Stufe 1–5, graded weeks ago), 10 due: exactly 10 depth slots, the due ones, none of the 50",
      depthSlots.length === 10 && due10.every((id) => slotsOf(bl, id).length === 1) && later.every((id) => slotsOf(bl, id).length === 0) && bl.slots.size === 10, depthSlots.length);
    const needs = new Set([...bl.slots.values()].filter((s) => s.need).map((s) => (s.need as { conceptId: string }).conceptId));
    check("…needs name exactly the due cores without a twin; the 4 twinned ones get their twin",
      eq([...needs].sort(), due10.filter((id) => !twinned.has(id)).sort()) && [...twinned].every(([id, item]) => slotOf(bl, id)?.itemId === item));
    const s = await world("budget", 30);
    for (let i = 0; i < 20; i++) {
      await s.twin(await s.core(`Schätzer ${i}`, { level: 2 + (i % 3), phase: "relearn", lapses: 1, due: TUE }), { kind: "relearn" });
      await s.twin(await s.core(`Hypothese ${i}`, { level: 1, graded: null, due: TUE }), { kind: "first", operation: "recall" });
    }
    const sp = (await Q.fetchDayPlan(s.userId, at(TUE))).plan;
    const plannedMin = sp.planned.reduce((t, i) => t + i.minutes, 0);
    check("20 relearn + 20 never-graded legacy cores due, 30 minutes: none mandatory, overBudget 0, planned within the budget",
      sp.overBudget === 0 && sp.planned.length > 0 && sp.planned.every((i) => !i.mandatory && i.kind === "deep") && plannedMin <= 30 + 1e-9, [sp.planned.length, plannedMin]);
    check("…the rest left out for budget or lane, each candidate once", sp.dropped.length > 0 && sp.dropped.every((d) => d.reason === "budget" || d.reason === "lane")
      && sp.planned.length + sp.dropped.length === 40, sp.dropped.map((d) => d.reason));

    console.log("§6 off, a team Kern, reopened, phases, the forecast");
    const o = await world("off");
    // [P13 review DS-01] his mute lives in the team rows (its core row muted); the ladder's tracking columns are never his tap's
    const untracked = await o.core("Signifikanzniveau", { due: TUE }), muted = await o.core("Effektstärke", { due: TUE, tracked: false, reason: "muted" });
    await prisma.conceptMemory.updateMany({ where: { unitKind: "core", unitId: untracked.id }, data: { muted: true } });
    await o.twin(untracked);
    await o.twin(muted);
    const teamKern = await o.core("Konfidenzintervall", { level: 3, phase: "relearn", lapses: 1, due: TUE, lane: "team", tracked: false, reason: null, cardRev: 1 });
    await prisma.conceptItem.create({ data: { userId: o.userId, ...MOD, lectureId: o.lecture.id, conceptId: teamKern.id, family: "forward_cue", form: "core", lane: "breadth",
      text: "Was gibt ein Konfidenzintervall an?", secret: "{}", targets: JSON.stringify({ cores: [teamKern.id], primary: { kind: "core", id: teamKern.id } }), dedupeKey: "q:core:ki", status: "live" } });
    const Do = await L.loadPlanData(o.userId, at(TUE), TUE), ob = await o.build(TUE);
    check("an adopted core he muted (its core row): off, no candidate; the ladder's untracked, „muted“ columns alone: not off, its twin",
      Do.kern.get(untracked.id)?.off === true && !Do.kern.get(muted.id)?.off && slotsOf(ob, untracked.id).length === 0 && slotsOf(ob, muted.id).length === 1);
    check("a team Kern (tracked false; a stray dialsAdoptedAt adopts no team row) is not off: exactly the old PlanKern keys",
      eq(Object.keys(Do.kern.get(teamKern.id) ?? {}).sort(), ["complete", "kind", "methodEdge", "moduleKey", "s", "target"])
      && eq(Object.keys(Do.kern.get(untracked.id) ?? {}).sort(), ["adopted", "complete", "kind", "legacy", "methodEdge", "moduleKey", "off", "s", "target"]));
    const sTeam = slotOf(ob, teamKern.id), teamPlan = await Q.fetchDayPlan(o.userId, at(TUE));
    check("…in the same relearn state it keeps its quick core recall (relearn, core form, mandatory)",
      sTeam?.item.kind === "relearn" && sTeam.item.form === "core" && teamPlan.plan.planned.some((i) => i.unitId === teamKern.id && i.mandatory), sTeam?.item);
    await prisma.conceptMemory.updateMany({ where: { unitKind: "core", unitId: untracked.id }, data: { muted: false } });
    const back = slotOf(await o.build(TUE), untracked.id);
    check("unmuted, it is back (read-time): its twin", back?.item.kind === "deep" && back.item.lane === "depth" && back.itemId !== null);

    const rp = await world("reopen");
    const rc = await rp.core("Mittelwert", { level: 2, phase: "relearn", lapses: 1, due: WED }), rt = await rp.twin(rc);
    await rp.answer(rt.id, "graded", TUE, 0);
    const sRe = slotOf(await rp.build(TUE), rc.id);
    check("its twin answered wrong today (criterion open, due tomorrow): reopened as a deep fallback, never a mandatory relearn",
      sRe?.item.kind === "deep" && sRe.item.lane === "depth" && sRe.item.nonPromoting && sRe.itemId !== rt.id && !sRe.item.mandatory, sRe?.item);

    // A rebuilt core (P11 review COR-02: a teachable fact, not cardRev 1) takes the team path: tests/test-concept-adopt-5.ts §3.

    const x = await world("phases");
    const pc = await x.core("Teststatistik", { level: 2, due: TUE });
    const pTwin = await x.twin(pc);
    const exam = await prisma.exam.create({ data: { userId: x.userId, semester: 3, subjectMain: "Statistik II", label: "Klausur", date: date(TUE + 1) } });
    check("the eve of the Klausur: nothing for an adopted core", slotsOf(await x.build(TUE), pc.id).length === 0);
    await prisma.exam.update({ where: { id: exam.id }, data: { date: date(TUE - 2) } });
    check("after it (dormant): nothing", slotsOf(await x.build(TUE), pc.id).length === 0);
    await prisma.exam.update({ where: { id: exam.id }, data: { date: date(TUE + 5) } });
    const fr = slotOf(await x.build(TUE), pc.id);
    check("in the freeze: its twin, as practice (not exam format)", fr?.itemId === pTwin.id && !fr.item.examFormat);
    await prisma.exam.delete({ where: { id: exam.id } });
    const fc = await Q.forecastPlannedByDay(x.userId, 3, at(TUE));
    check("the forecast plans it once, not again each day it stays due",
      fc[0].planned > 0 && fc[1].demand === 0 && fc[2].demand === 0, fc);

    console.log("§7 lectureCount");
    const lc = await world("lectures");
    const count = async () => (await Q.fetchDayPlan(lc.userId, at(TUE))).view?.lectureCount;
    await lc.core("Stichprobe", { due: TUE + 3, adopted: false });
    const before = await count();
    const l2 = await prisma.conceptLecture.create({ data: { userId: lc.userId, uploadId: "up-lectures-2", ...MOD, title: "Regressionsanalyse", lane: "ladder", buildState: "legacy" } });
    await prisma.concept.create({ data: { userId: lc.userId, lectureId: l2.id, ...MOD, handle: "K1", name: "Residuum", rank: "A", card: "{}", tracked: true, kern: true,
      dialsAdoptedAt: at(TUE - 1, 7) } });
    const withAdopted = await count();
    await prisma.conceptLecture.create({ data: { userId: lc.userId, uploadId: "up-lectures-3", ...MOD, title: "Varianzanalyse", lane: "team", buildState: "building" } });
    check("a ladder lecture counts once it has an adopted concept; a team lecture counts",
      before === 0 && withAdopted === 1 && (await count()) === 2, [before, withAdopted]);

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} conceptadopt check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptadopt checks passed (adopted cores in the planner).");
}

main().catch((err) => { console.error(err); process.exit(1); });
