// @suite conceptdials
// Konzept-Lernen team engine — the memory and depth dials on the database (concept-memory-*.ts, concept-review-log.ts).
/*
 * DB-backed (`prisma db push` into a temp dir, no dotenv, no Turso); every instant passed in;
 * statistics fixtures. §1 introduceUnits · §2 applyAttemptSignal by
 * climbContext + guards · §3 levelling, exam window, exam snap (ladderDueDate keeps the plan) ·
 * §4 depth-1 credit and its revocation (errata F3), climbs, audits · §5 replay · §6 procedure
 * stages · §7 upsertConceptReviewLog · §8 markSweepOnly, confirmConfidentError.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: string) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail ? ` — ${detail}` : ""}`); }
}
const MIN = 60_000;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-dials-test-"));
  const dbUrl = `file:${path.join(dir, "dials.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { prisma } = await import("../src/lib/db");
    const store = { ...(await import("../src/lib/concepts/concept-memory-events")), ...(await import("../src/lib/concepts/concept-memory-store")), ...(await import("../src/lib/concepts/concept-memory-replay")),
      ...(await import("../src/lib/concepts/concept-review-log")) };
    const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
    const { berlinDateOfDay, berlinDayNumber } = await import("../src/lib/concepts/concept-days");
    type Sig = import("../src/lib/concepts/concept-item-types").AttemptSignal;
    type Ctx = Sig["climbContext"];

    const D = (iso: string) => dayOfIso(iso);
    const at = (day: number) => new Date(berlinDateOfDay(day).getTime() + 10 * 60 * MIN); // 10:00 Berlin
    const dd = (d: Date | null | undefined) => (d ? berlinDayNumber(d) : null);
    const due = (day: number) => ({ ladderDueDate: berlinDateOfDay(day), nextReviewDate: berlinDateOfDay(day) });
    const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
    const [MON, TUE, THU, FRI, SAT, SUN] = ["2026-10-12", "2026-10-13", "2026-10-15", "2026-10-16", "2026-10-17", "2026-10-18"].map(D);
    const [MON2, TUE2, WED2, THU2, FRI2, SAT2] = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24"].map(D);
    const WED3 = D("2026-10-28");
    let seq = 0;

    async function world(tag: string) {
      const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
      // Sunday off (P3d's default studies it): the examples need an off day
      await prisma.appConfig.create({ data: { userId: user.id, conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: [60, 60, 60, 60, 60, 45, 0] }) } });
      const lecture = await prisma.conceptLecture.create({
        data: { userId: user.id, uploadId: `up-${tag}`, ...MOD, title: "Lineare Regression", lane: "team", createdAt: at(MON) },
      });
      const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
        data: { userId: user.id, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Theory", ...extra },
      });
      const item = (conceptId: string, family: string, targets: object, extra: Record<string, unknown> = {}) => prisma.conceptItem.create({
        data: { userId: user.id, ...MOD, lectureId: lecture.id, conceptId, family, lane: family === "deep" ? "depth" : "breadth", text: "Was misst der Standardfehler?", secret: "{}", targets: JSON.stringify(targets), dedupeKey: `k${++seq}`, status: "live", ...extra },
      });
      const unit = (kind: "fact" | "core" | "procedure", unitId: string, conceptId: string, tier: "T1" | "T2" | "T3" = "T1") =>
        ({ unitKind: kind, unitId, conceptId, lectureId: lecture.id, ...MOD, tier });
      /** A stored memory row (default: a T1 fact in review). */
      const row = (conceptId: string, unitId: string, data: Record<string, unknown>) => prisma.conceptMemory.create({
        data: { userId: user.id, conceptId, lectureId: lecture.id, ...MOD, unitKind: "fact", unitId, tier: "T1", phase: "review", ...data },
      });
      return { userId: user.id, lecture, concept, item, unit, row };
    }
    type World = Awaited<ReturnType<typeof world>>;
    type Item = Awaited<ReturnType<World["item"]>>;
    interface Ans {
      verdict: "correct" | "partial" | "wrong" | "pass" | "fail"; ctx?: Ctx; runde?: string; sc?: number; guess?: boolean;
      conf?: Sig["confidence"]; recall?: 0 | 1 | 2; audit?: Sig["audit"]; mastery?: number; route?: Sig["errorRoute"]; coreGap?: boolean; status?: string;
    }
    /** One attempt row + its signal, as P8's recordAttempt and the grade reducers build them. */
    async function answer(w: World, it: Item, day: number, o: Ans): Promise<Sig> {
      const id = `att${++seq}`, ctx = o.ctx ?? "spaced", deep = it.family === "deep", family = it.family as Sig["family"];
      const submittedAt = new Date(at(day).getTime() + seq * MIN);
      const binary = o.verdict === "pass" || o.verdict === "fail";
      const shared = { recall: o.recall ?? null, confidence: o.conf ?? null, guessFlag: !!o.guess, errorRoute: o.route ?? null, audit: o.audit ?? "none", requeueIndex: ctx === "in_session" ? 1 : 0, studyDay: day };
      await prisma.conceptAttempt.create({
        data: {
          ...shared, id, userId: w.userId, itemId: it.id, clientAttemptId: `c-${id}`, rundeId: o.runde ?? `r-${day}`, mode: ctx === "mock" ? "mock" : "practice", climbContext: ctx,
          status: o.status ?? "graded", grader: ctx === "override" ? "override" : deep ? "deep" : "code", verdict: o.verdict, mastery: o.mastery ?? null, coreGap: o.coreGap ?? null, submittedAt,
        },
      });
      return {
        ...shared, attemptId: id, userId: w.userId, itemId: it.id, family, lane: deep ? "depth" : "breadth", depth: (it.depth ?? null) as Sig["depth"],
        unitRefs: store.unitRefsOf(family, store.targetsOf(it.targets)), codeGraded: !deep, closed: store.isClosedFamily(family), outcome: binary ? null : (o.verdict as Sig["outcome"]),
        op: null, pass: binary ? o.verdict === "pass" : null, masteryShown: o.mastery ?? null, gaveUp: false, climbContext: ctx, answerMs: 20_000, void: false,
        sessionCorrect: o.sc ?? (o.verdict === "correct" ? 1 : 0), retry: false, confusedWithConceptId: null, form: it.form ?? "", mockId: ctx === "mock" ? "mock-1" : null, at: submittedAt.toISOString(),
      };
    }
    const setAttempt = (s: Sig, data: Record<string, unknown>) => prisma.conceptAttempt.update({ where: { id: s.attemptId }, data });
    const mem = (unitId: string) => prisma.conceptMemory.findFirstOrThrow({ where: { unitId } });
    const dates = async (unitId: string) => { const r = await mem(unitId); return [dd(r.ladderDueDate), dd(r.nextReviewDate)]; };
    const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);
    const apply = (s: Sig) => store.applyAttemptSignal(s);
    const revise = (s: Sig, prev: Sig, day: number) => store.reviseAttemptSignal(s, prev, store.dialPlanningFor(s.userId, at(day)));
    const conceptRow = (id: string) => prisma.concept.findUniqueOrThrow({ where: { id } });

    console.log("§1 introduceUnits");
    const iw = await world("intro");
    const kern = await iw.concept("Standardfehler", { kern: true });
    const other = await world("intro-other");
    const foreign = await other.concept("Varianz");
    const units = [
      { ...iw.unit("fact", "f-t1", kern.id), factType: "definition" as const }, iw.unit("fact", "f-t2", kern.id, "T2"), iw.unit("fact", "f-t3", kern.id, "T3"),
      iw.unit("core", kern.id, kern.id), iw.unit("procedure", "p-1", kern.id), { ...iw.unit("fact", "f-bf", kern.id, "T2"), backfill: true },
      other.unit("fact", "f-foreign", foreign.id),
    ];
    const intro = await store.introduceUnits(iw.userId, units, at(SAT));
    check("roles: 3 spaced, 2 sweep-only, T3 library-only, a foreign concept skipped", intro.created === 5 && intro.library === 1 && intro.foreign === 1);
    check("a T1 fact uploaded on Saturday: intake Monday (Sunday is off) as both dates, phase new", same(await dates("f-t1"), [MON2, MON2]) && (await mem("f-t1")).phase === "new" && intro.firstIntakeDay === MON2);
    check("the core and a procedure are introduced like T1; a procedure starts at stage 1", same(await dates(kern.id), [MON2, MON2]) && (await mem("p-1")).stage === 1 && (await mem("p-1")).tier === "T1");
    const t2 = await mem("f-t2");
    const bf = await mem("f-bf");
    check("T2 (and backfilled T2) is sweep-only, no date until the exam layer places it", t2.sweepOnly && bf.sweepOnly && t2.ladderDueDate === null && t2.nextReviewDate === null);
    check("T3 has no row; the foreign unit has none either", (await prisma.conceptMemory.count({ where: { unitId: { in: ["f-t3", "f-foreign"] } } })) === 0);
    const again = await store.introduceUnits(iw.userId, units, at(MON2));
    check("again: every row exists (P2002), the dates are kept", again.created === 0 && again.existing === 5 && same(await dates("f-t1"), [MON2, MON2]));
    await store.introduceUnits(iw.userId, [{ ...iw.unit("fact", "f-t2s", kern.id, "T2"), t2Spaced: true }, { ...iw.unit("fact", "f-t2w", kern.id, "T2"), t2Spaced: false },
      { ...iw.unit("fact", "f-t2b", kern.id, "T2"), t2Spaced: true, backfill: true }], at(SAT));
    const [sp2, sw2, bf2] = [await mem("f-t2s"), await mem("f-t2w"), await mem("f-t2b")];
    check("P3d: a T2 unit whose upload chose spaced T2 (t2Spaced) is phase new with its intake day (+2 → Monday) as both dates; t2Spaced false and a backfill stay sweep-only",
      sp2.phase === "new" && !sp2.sweepOnly && same(await dates("f-t2s"), [MON2, MON2]) && sw2.sweepOnly && sw2.ladderDueDate === null && bf2.sweepOnly && bf2.ladderDueDate === null);

    console.log("§2 applyAttemptSignal by climbContext");
    const w = await world("ctx");
    const reg = await w.concept("Regressionsgewicht", { kern: false, cardKind: "Definition" });
    await store.introduceUnits(w.userId, [w.unit("fact", "F", reg.id), w.unit("fact", "G", reg.id)], at(THU));
    const RF = await w.item(reg.id, "reverse_cue", { facts: ["F"], primary: { kind: "fact", id: "F" } });
    const a1 = await answer(w, RF, FRI, { verdict: "correct", runde: "q1", sc: 1 });
    const r1 = await apply(a1);
    check("intake: 1 of the 2 correct a T1 fact needs → learning, due the next study day", r1.units[0].outcome === "criterion_pending" && same(await dates("F"), [SAT, SAT]));
    check("the (lecture, study day) ReviewLog row is created", r1.reviewLog === "created");
    const a2 = await answer(w, RF, FRI, { verdict: "correct", ctx: "in_session", runde: "q1", sc: 2 });
    const r2 = await apply(a2);
    const f2 = await mem("F");
    check("the in-session requeue meets the criterion → review, S 1, reps 1", r2.units[0].outcome === "intro" && f2.phase === "review" && f2.stability === 1 && f2.reps === 1);
    check("root rule 4: the ladder day is Sunday (gap 2), the derived day the Saturday before", same(await dates("F"), [SUN, SAT]));
    check("the second signal of the day updates the ReviewLog row (P2002 → update)", r2.reviewLog === "updated");
    const dup = await apply(a2);
    check("a repeated signal is a no-op", !dup.applied && dup.reason === "duplicate" && (await mem("F")).version === f2.version);
    const a3 = await apply(await answer(w, RF, SAT, { verdict: "correct", runde: "q2" }));
    const f3 = await mem("F");
    check("spaced success: S 1 → 2.5 (×2.5 on elapsed 1), gap 4 → Wednesday", a3.units[0].outcome === "grow" && f3.stability === 2.5 && f3.reps === 2 && same(await dates("F"), [WED2, WED2]));
    check("the predicted recall before the attempt is returned (calibration)", Math.abs((a3.units[0].predicted ?? 0) - 0.9) < 1e-9);
    const a4 = await apply(await answer(w, RF, SAT, { verdict: "correct", runde: "q2", sc: 2 }));
    const a5 = await apply(await answer(w, RF, SAT, { verdict: "wrong", ctx: "in_session", runde: "q2" }));
    check("a 2nd spaced attempt that day → same_day, an in-session miss → ignored; no write", a4.units[0].outcome === "same_day" && a5.units[0].outcome === "ignored" && (await mem("F")).version === f3.version);
    const a6 = await answer(w, RF, WED2, { verdict: "wrong", runde: "q3" });
    await apply(a6);
    const f6 = await mem("F");
    check("a spaced miss lapses: S max(1, 2.5 × 0.25), lapses 1, relearn, due Thursday", f6.stability === 1 && f6.lapses === 1 && f6.phase === "relearn" && same(await dates("F"), [THU2, THU2]));
    await setAttempt(a6, { grader: "override", verdict: "correct", climbContext: "override" });
    const ov = await revise({ ...a6, climbContext: "override", outcome: "correct" }, a6, WED2);
    const fo = await mem("F");
    check("„Ich meinte das“ replays as a weak event: S and lapses as before the miss, due the next study day",
      ov.units[0].outcome === "replayed" && fo.stability === 2.5 && fo.lapses === 0 && fo.reps === 2 && fo.phase === "review" && same(await dates("F"), [THU2, THU2]));
    await apply(await answer(w, RF, THU2, { verdict: "correct", ctx: "mock" }));
    const fm = await mem("F");
    check("a mock success never grows: S 2.5 kept, the interval from the mock day", fm.stability === 2.5 && fm.reps === 2 && fm.lastSource === "mock" && same(await dates("F"), [MON2 + 7, MON2 + 7]));
    await apply(await answer(w, RF, FRI2, { verdict: "wrong", ctx: "mock" }));
    check("a mock miss lapses", (await mem("F")).lapses === 1 && (await mem("F")).phase === "relearn" && same(await dates("F"), [SAT2, SAT2]));
    const a9 = await answer(w, RF, SAT2, { verdict: "correct", ctx: "refresh" });
    await apply(a9);
    const r10 = await apply(await answer(w, RF, SAT2, { verdict: "correct", ctx: "refresh" }));
    check("a first-of-day refresh grows (S 2.5, 4 days); the second is same_day", (await mem("F")).reps === 3 && same(await dates("F"), [WED3, WED3]) && r10.units[0].outcome === "same_day");
    const ungraded = await answer(w, RF, SAT2, { verdict: "wrong", status: "ungraded" });
    const ug = await apply(ungraded);
    check("an ungraded attempt never signals (and stays unsent)", ug.reason === "not_graded" && (await setAttempt(ungraded, {})).signalSentAt === null);
    const bob = await world("ctx-bob");
    const theft = await apply({ ...(await answer(w, RF, SAT2, { verdict: "wrong" })), userId: bob.userId });
    const voided = await apply(await answer(w, RF, SAT2, { verdict: "wrong", audit: "disputed" }));
    check("another user's signal finds nothing; a disputed (void) one moves nothing", theft.reason === "missing" && voided.reason === "void" && (await mem("F")).lapses === 1);

    console.log("§3 levelling, exam window, exam snap");
    const lw = await world("level");
    const lc = await lw.concept("Determinationskoeffizient");
    const [NOV4, NOV5, NOV6] = ["2026-11-04", "2026-11-05", "2026-11-06"].map(D);
    await lw.row(lc.id, "L1", { stability: 5, reps: 2, lastReviewAt: at(MON), ...due(SAT) });
    for (const [id, day] of [["busy1", NOV5], ["busy2", NOV5], ["busy3", NOV4]] as const) await lw.row(lc.id, id, due(day));
    const LI = await lw.item(lc.id, "reverse_cue", { primary: { kind: "fact", id: "L1" } });
    await apply(await answer(lw, LI, SAT, { verdict: "correct" }));
    check("gap 19 (S 12.5) is levelled ±2 onto the lightest study day, not the loaded Thu/Wed", (await mem("L1")).stability === 12.5 && same(await dates("L1"), [NOV6, NOV6]));

    const xw = await world("exam");
    const xc = await xw.concept("Konfidenzintervall");
    const E = D("2026-11-27");
    const exam = await prisma.exam.create({ data: { userId: xw.userId, semester: 3, subjectMain: "Statistik II", date: berlinDateOfDay(E) } });
    await xw.row(xc.id, "S1", { stability: 9, reps: 3, lastReviewAt: at(E - 22), ...due(E - 13) });
    await xw.row(xc.id, "S2", { stability: 20, reps: 4, lastReviewAt: at(E - 12), ...due(E - 6) });
    const X1 = await xw.item(xc.id, "reverse_cue", { primary: { kind: "fact", id: "S1" } });
    const X2 = await xw.item(xc.id, "reverse_cue", { primary: { kind: "fact", id: "S2" } });
    await apply(await answer(xw, X1, E - 13, { verdict: "correct", guess: true }));
    const s1 = await mem("S1");
    check("exam snap: ladder E−2 (S 10.8, gap 11 at the run-up target 0.90), derived day E+1",
      s1.stability === 10.8 && same(await dates("S1"), [E - 2, E + 1]) && s1.windowDoneAt === null, JSON.stringify(await dates("S1")));
    await apply(await answer(xw, X2, E - 6, { verdict: "correct" }));
    const s2 = await mem("S2");
    check("a review in [E−10, E−2] consumes the window of that exam; no snap past the exam", dd(s2.windowDoneAt) === E - 6 && s2.examId === exam.id && same(await dates("S2"), [E + 19, E + 19]));

    console.log("§4 core credit, revocation, deep climbs, audits");
    const cw = await world("core");
    const K = await cw.concept("Standardfehler des Mittelwerts", { kern: true });
    await store.introduceUnits(cw.userId, [cw.unit("core", K.id, K.id)], at(MON));
    const QC = await cw.item(K.id, "forward_cue", { cores: [K.id], primary: { kind: "core", id: K.id } }, { form: "core" });
    const D2 = await cw.item(K.id, "deep", { cores: [K.id] }, { depth: 2, form: "contrast" });
    const c1 = await answer(cw, QC, TUE, { verdict: "correct", runde: "k1", sc: 1 });
    await apply(c1);
    check("a core needs 2 correct in its intake Runde: no credit after one", (await mem(K.id)).phase === "learning" && (await conceptRow(K.id)).depth === 0);
    const c2 = await answer(cw, QC, TUE, { verdict: "correct", ctx: "in_session", runde: "k1", sc: 2 });
    await apply(c2);
    const k2 = await conceptRow(K.id);
    check("intake success credits depth 1: depth 2, passes 0, cadence clock that day", k2.depth === 2 && k2.depthPasses === 0 && dd(k2.depthLastPassAt) === TUE && dd(k2.depthLastDeepAt) === TUE);
    const c3 = await answer(cw, QC, TUE, { verdict: "correct", ctx: "in_session", runde: "k1", sc: 3 });
    await apply(c3);
    const d1 = await answer(cw, D2, FRI, { verdict: "fail", recall: 1, conf: "unsure", route: "application", coreGap: true });
    const rd = await apply(d1);
    const kd = await conceptRow(K.id);
    check("a failed depth-2 item: RECALL 1 grows the core (S 3.2), the depth dial routes a worked contrast",
      rd.depth === "fail" && (await mem(K.id)).stability === 3.2 && kd.depth === 2 && kd.depthRoute === "worked_contrast" && dd(kd.depthLastDeepAt) === FRI);
    const once = await store.applyDepthFromDeep(cw.userId, K.id, store.deepResultOf(d1), FRI, { attemptId: d1.attemptId });
    check("the deep result is applied once (depthAppliedAt)", once === "skipped");
    await setAttempt(c1, { status: "void" });
    const v1 = await revise({ ...c1, void: true }, c1, FRI);
    const kv1 = await conceptRow(K.id);
    check("voiding a non-crediting attempt: the intake still succeeds that day → the credit and the route stay",
      kv1.depth === 2 && kv1.depthRoute === "worked_contrast" && dd(kv1.depthLastPassAt) === TUE && v1.units[0].outcome === "unchanged");
    check("the day's ReviewLog row is deleted once nothing on it counts", v1.reviewLog === "deleted");
    await setAttempt(c3, { status: "void" });
    const v3 = await revise({ ...c3, void: true }, c3, FRI);
    const kv3 = await conceptRow(K.id);
    const core3 = await mem(K.id);
    check("voiding the crediting attempt revokes depth 1; the later deep item keeps its day and route, nothing credits",
      kv3.depth === 0 && kv3.depthPasses === 0 && kv3.depthLastPassAt === null && dd(kv3.depthLastDeepAt) === FRI && kv3.depthRoute === "worked_contrast");
    check("…and the core replays: the deep recall is now its intake (S 1), ladder Sunday, derived Saturday",
      v3.units[0].outcome === "replayed" && core3.reps === 1 && core3.stability === 1 && same(await dates(K.id), [SUN, SAT]));

    const K2 = await cw.concept("t-Verteilung", { kern: true, depth: 2, depthLastPassAt: berlinDateOfDay(MON), depthLastDeepAt: berlinDateOfDay(MON) });
    await cw.row(K2.id, K2.id, { unitKind: "core", stability: 5, reps: 2, lastReviewAt: at(MON), ...due(THU) });
    const DK2 = await cw.item(K2.id, "deep", { cores: [K2.id] }, { depth: 2, form: "contrast" });
    const DK3 = await cw.item(K2.id, "deep", { cores: [K2.id] }, { depth: 3, form: "vignette" });
    const e1 = await apply(await answer(cw, DK2, THU, { verdict: "pass", recall: 2, conf: "sure", mastery: 80 }));
    const k21 = await conceptRow(K2.id);
    check("a counted spaced pass at depth 2 climbs to 3", e1.depth === "climb" && k21.depth === 3 && k21.depthPasses === 0);
    const e2 = await answer(cw, DK3, MON2, { verdict: "pass", recall: 2, conf: "sure", mastery: 80, audit: "pending" });
    const re2 = await apply(e2);
    check("audit pending: the core moves now, the depth waits (D18)", re2.depth === "deferred" && (await conceptRow(K2.id)).depthPasses === 0 && dd((await mem(K2.id)).lastReviewAt) === MON2);
    await setAttempt(e2, { audit: "confirmed" });
    const ce2 = await revise({ ...e2, audit: "confirmed" }, e2, MON2);
    const k22 = await conceptRow(K2.id);
    check("the confirmed audit applies the depth: complete at target 3", ce2.depth === "complete" && k22.depthPasses === 1 && dd(k22.depthLastPassAt) === MON2);
    const e3 = await answer(cw, DK3, WED2, { verdict: "fail", recall: 0, conf: "sure", audit: "pending" });
    await apply(e3);
    check("a RECALL-0 deep fail lapses the core", (await mem(K2.id)).lapses === 1);
    await setAttempt(e3, { audit: "disputed" });
    const de3 = await revise({ ...e3, audit: "disputed" }, e3, WED2);
    const k2d = await conceptRow(K2.id);
    check("a disputed audit voids it for memory and depth: the lapse is undone, the depth untouched",
      de3.depth === "skipped" && (await mem(K2.id)).lapses === 0 && k2d.depth === 3 && k2d.depthPasses === 1 && k2d.depthRoute === null);
    check("…and „zählt nicht“ in the ReviewLog: its day has nothing left, the row goes", de3.reviewLog === "deleted");
    const e4 = await apply(await answer(cw, DK3, THU2, { verdict: "pass", recall: 2, conf: "sure", ctx: "mock" }));
    check("a mock deep pass never counts for depth", e4.depth === "not_counted" && (await conceptRow(K2.id)).depthPasses === 1);
    const K3 = await cw.concept("Stichprobenverteilung", { kern: true, depth: 3, depthRoute: "contrast_pair", depthRoutePartnerId: K2.id, depthRouteAt: berlinDateOfDay(MON) });
    const CK3 = await cw.item(K3.id, "deep", { cores: [K3.id] }, { depth: 3, form: "contrast" });
    const e5 = await apply(await answer(cw, CK3, THU, { verdict: "pass", recall: 2, conf: "sure", mastery: 95 }));
    const k3 = await conceptRow(K3.id);
    check("a contrast pair on its route above depth 2 remedies, never counts: route cleared, no pass (no core row: missing)",
      e5.depth === "not_counted" && k3.depthPasses === 0 && k3.depthRoute === null && e5.units[0].outcome === "missing");

    console.log("§5 reviseAttemptSignal replay");
    const RG = await w.item(reg.id, "reverse_cue", { primary: { kind: "fact", id: "G" } });
    await apply(await answer(w, RG, FRI, { verdict: "correct", runde: "g1", sc: 1 }));
    const g2 = await answer(w, RG, FRI, { verdict: "correct", ctx: "in_session", runde: "g1", sc: 2 });
    await apply(g2);
    await apply(await answer(w, RG, SAT, { verdict: "correct", runde: "g2" }));
    check("G introduced Friday and grown Saturday", (await mem("G")).stability === 2.5);
    await setAttempt(g2, { status: "void" });
    const vg = await revise({ ...g2, void: true }, g2, SAT);
    const g = await mem("G");
    check("voiding the requeue that met the criterion: never introduced, Saturday's recall counts once",
      vg.units[0].outcome === "replayed" && g.phase === "learning" && g.reps === 0 && g.stability === 1);
    check("…due the next study day: ladder Sunday, derived Monday (never before the last review)", same(await dates("G"), [SUN, MON2]));
    // a late grade (a regrade, a resumed run) of an earlier study day's answer after a newer review landed
    const hw = await world("late");
    const hc = await hw.concept("Stichprobenvarianz", { cardKind: "Definition" });
    await store.introduceUnits(hw.userId, [hw.unit("fact", "LT", hc.id)], at(THU));
    const RH = await hw.item(hc.id, "reverse_cue", { primary: { kind: "fact", id: "LT" } });
    await apply(await answer(hw, RH, FRI, { verdict: "correct", runde: "h1", sc: 1 }));
    await apply(await answer(hw, RH, FRI, { verdict: "correct", ctx: "in_session", runde: "h1", sc: 2 }));
    await apply(await answer(hw, RH, SAT, { verdict: "correct", runde: "h2" }));
    const late = await answer(hw, RH, WED2, { verdict: "wrong", conf: "sure", status: "ungraded", runde: "h3" });
    await apply(await answer(hw, RH, THU2, { verdict: "correct", runde: "h4" }));
    const h1 = await mem("LT");
    await setAttempt(late, { status: "graded" });
    const lr = await apply(late);
    const h2 = await mem("LT");
    check("a late grade of Wednesday's miss after Thursday's recall is stale: no lapse, lastReviewAt stays Thursday, no prediction",
      lr.applied && lr.units[0].outcome === "stale" && lr.units[0].predicted === null && h2.version === h1.version && h2.phase === "review" && h2.lapses === 0 && dd(h2.lastReviewAt) === THU2);
    check("…its confident error is refused (the newer review stays newer)", !(await store.confirmConfidentError(hw.userId, { kind: "fact", id: "LT" }, late.attemptId)));
    const hr = await store.replayUnit(hw.userId, "fact", "LT", await store.unitEvents(hw.userId, { kind: "fact", id: "LT" }), at(THU2));
    check("…and the replay agrees: the stale answer stays out of the fold", hr.outcome === "unchanged" && hr.decisions.length === 4);

    console.log("§6 procedure stages");
    const pc = await w.concept("t-Test durchführen", { cardKind: "Procedure" });
    const proc = await prisma.conceptProcedure.create({ data: { userId: w.userId, conceptId: pc.id, handle: "P1" } });
    await store.introduceUnits(w.userId, [w.unit("procedure", proc.id, pc.id)], at(THU));
    const PI = await w.item(pc.id, "procedure", { procedures: [proc.id], primary: { kind: "procedure", id: proc.id } });
    const pr1 = await apply(await answer(w, PI, FRI, { verdict: "correct" }));
    const stage = async () => [(await mem(proc.id)).stage, (await prisma.conceptProcedure.findUniqueOrThrow({ where: { id: proc.id } })).stage];
    check("a stage item introduces the procedure on one success and moves it worked → faded", pr1.units[0].outcome === "intro" && same(await stage(), [2, 2]));
    await apply(await answer(w, PI, SAT, { verdict: "correct", ctx: "mock" }));
    check("a mock stage attempt moves memory only, never the stage", same(await stage(), [2, 2]) && (await mem(proc.id)).lastSource === "mock");
    await apply(await answer(w, PI, MON2, { verdict: "wrong" }));
    check("a failure never drops below the faded floor", same(await stage(), [2, 2]) && (await mem(proc.id)).lapses === 1);
    await apply(await answer(w, PI, TUE2, { verdict: "correct" }));
    check("the next success reaches the full problem", same(await stage(), [3, 3]));

    console.log("§7 upsertConceptReviewLog");
    const logId = `cl_${w.lecture.id}_${FRI}`;
    const log = await prisma.reviewLog.findUniqueOrThrow({ where: { id: logId } });
    check("deterministic id, source concepts, the lecture as itemId and subjectSub, breadth → level 0",
      log.source === "concepts" && log.itemId === w.lecture.id && log.subjectSub === "Lineare Regression" && log.subjectMain === "Statistik II" && log.level === 0 && log.passed);
    check("feedback is a code line", (log.feedback ?? "").startsWith("Konzept-Lernen: 3 Antworten, 3 richtig (100 %)"), log.feedback ?? "");
    check("recomputed on demand: P2002 → update", (await store.upsertConceptReviewLog(w.userId, w.lecture.id, FRI)) === "updated");
    const deepLog = await prisma.reviewLog.findUniqueOrThrow({ where: { id: `cl_${cw.lecture.id}_${FRI}` } });
    check("a deep fail with a core gap: level = depth − 1, not passed", deepLog.level === 1 && !deepLog.passed && (deepLog.feedback ?? "").includes("1 Tiefenfrage, 0 bestanden · Tiefe 2"));
    check("tenant scope: another user's lecture writes nothing", (await store.upsertConceptReviewLog(bob.userId, w.lecture.id, FRI)) === "none");
    // [bug sweep 2026-11-01 #92] a Friday session that runs past midnight: Statistik buckets the row by its calendar day
    const nw = await world("night");
    const nc = await nw.concept("Konfidenzintervall");
    const NI = await nw.item(nc.id, "reverse_cue", { facts: ["KI"], primary: { kind: "fact", id: "KI" } });
    const ea = await answer(nw, NI, FRI, { verdict: "correct" }), nightId = `cl_${nw.lecture.id}_${FRI}`;
    await store.upsertConceptReviewLog(nw.userId, nw.lecture.id, FRI);
    const sameDay = (await prisma.reviewLog.findUniqueOrThrow({ where: { id: nightId } })).completedAt;
    const la = await answer(nw, NI, FRI, { verdict: "correct" });
    await setAttempt(la, { submittedAt: new Date(berlinDateOfDay(SAT).getTime() + 15 * MIN) }); // 00:15 Saturday, Friday's study day
    const lateRes = await store.upsertConceptReviewLog(nw.userId, nw.lecture.id, FRI);
    const lateLog = await prisma.reviewLog.findUniqueOrThrow({ where: { id: nightId } });
    check("a same-day row keeps its latest answer's exact time; an answer at 00:15 keeps the row on Friday (23:59:59.999 Berlin), not Saturday",
      sameDay.toISOString() === ea.at && lateRes === "updated" && lateLog.completedAt.getTime() === berlinDateOfDay(SAT).getTime() - 1 && dd(lateLog.completedAt) === FRI
      && (lateLog.feedback ?? "").startsWith("Konzept-Lernen: 2 Antworten"), JSON.stringify([sameDay.toISOString(), ea.at, lateRes, lateLog.completedAt.toISOString(), lateLog.feedback]));

    console.log("§8 markSweepOnly, confirmConfidentError");
    const sw = await world("sweep");
    const sc = await sw.concept("Effektstärke");
    await store.introduceUnits(sw.userId, [sw.unit("fact", "D1", sc.id), sw.unit("core", sc.id, sc.id)], at(MON));
    await sw.row(sc.id, "D2", { stability: 4, ladderDueDate: berlinDateOfDay(SUN), nextReviewDate: berlinDateOfDay(SAT) });
    const before = await Promise.all(["D1", "D2"].map(mem));
    const moved = await store.markSweepOnly(sw.userId, ["D1", "D2", "D2", sc.id, "F"]);
    const after = await Promise.all(["D1", "D2"].map(mem));
    check("two fact rows demoted; the core and another user's unit untouched", moved === 2 && !(await mem(sc.id)).sweepOnly && !(await mem("F")).sweepOnly);
    check("sweep-only: nextReviewDate cleared, ladderDueDate byte-identical, tier and phase kept",
      after.every((r, i) => r.sweepOnly && r.nextReviewDate === null && r.ladderDueDate?.getTime() === before[i].ladderDueDate?.getTime() && r.tier === "T1" && r.phase === before[i].phase));
    check("again: nothing left to demote", (await store.markSweepOnly(sw.userId, ["D1", "D2"])) === 0);
    check("a confident error is refused when a newer review landed", !(await store.confirmConfidentError(w.userId, { kind: "fact", id: "F" }, a6.attemptId)));
    const confirmed = await store.confirmConfidentError(w.userId, { kind: "fact", id: "F" }, a9.attemptId);
    check("…and confirmed on the latest review: next-day priority", confirmed && (await mem("F")).highConfError);

    await prisma.$disconnect();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) {
    console.error(`\n${failures} conceptdials check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll conceptdials checks passed.");
}

main().catch((err) => { console.error(err); process.exit(1); });
