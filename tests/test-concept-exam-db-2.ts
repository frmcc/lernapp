// @suite conceptexamdb
/**
 * Konzept-Lernen team engine P12 — sweeps, Teil I → II pulls, the study-day mask and the day view's exam row on a database
 * (`concept-dial-schedule.ts`, `concept-dial-stale.ts`, `concept-plan-queries.ts › examRows`), run with
 * `npm run test:conceptexamdb` (split from `tests/test-concept-exam-db.ts` along the size cap). A throwaway SQLite through
 * `prisma db push`, no dotenv, no Turso, no model call; every instant passed in; statistics only (root rule 12).
 *
 * §1 sweeps: placed in lecture order, kept, done, missed (a held future day cleared), a deleted exam's sweep day back to
 * none (a swept row keeps its own day), a day outside [E−21, E−11] after an exam move placed again (SK12-05 c) and its
 * counter-case · §1b another module's open refreshes count as load, a moved exam's refresh outside its range is stale ·
 * §2 Teil I → II pulls: none without a Teil II lecture, then once, none past `teilPullDays`, only the
 * DEPENDS_ON targets once edges exist, released when the Teil II exam is deleted (SK12-05 d) · §3 masks (SK12-05 a, b):
 * another module's row on a new exam day masked to the study day before and restored byte-identically, the exam snap of
 * a far exam (only the mask range re-derives it) and back, a far exam moved
 * onto a row's ladder day masks it and unmasks its old day, an off day (reversible, ladder untouched) · §4 the exam row: an
 * off adopted core out of projection, Kern coverage and the open refreshes (its tracked counter-case in), `sweepsMissed`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  if (ok) console.log(`  ✓ ${name}`);
  else { failures++; console.error(`  ✗ FAIL ${name}${detail === undefined ? "" : ` — ${JSON.stringify(detail)}`}`); }
}
const HOUR = 3_600_000;

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-exam-db-2-test-"));
  const dbUrl = `file:${path.join(dir, "exam2.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts picks its adapter at load
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptexamdb (tests/test-concept-exam-db-2.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const S = await import("../src/lib/concepts/concept-dial-schedule");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay, berlinDayNumber } = await import("../src/lib/concepts/concept-days");

  const T = dayOfIso("2026-11-02"); // a Monday in the lecture period
  const WEEK = [60, 120, 60, 60, 60, 45, 0];
  const M5 = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
  type Mod = typeof M5;
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  const date = (day: number) => berlinDateOfDay(day);
  const dd = (d: Date | null | undefined) => (d ? berlinDayNumber(d) : null);
  const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
  let seq = 0;

  async function world(tag: string, offDays: string[] = [], week = WEEK) {
    const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
    const userId = user.id;
    await prisma.appConfig.create({ data: { userId, conceptsOverride: true, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: week, offDays }) } });
    const lecture = (day: number, mod: Mod = M5, title = "Streuungsmaße") =>
      prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}-${++seq}`, ...mod, title, lane: "team", createdAt: at(day) } });
    const concept = (lectureId: string, name: string, mod: Mod = M5, extra: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId, lectureId, ...mod, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", ...extra },
    });
    const row = (c: { id: string; lectureId: string }, data: Record<string, unknown>, mod: Mod = M5) => prisma.conceptMemory.create({
      data: { userId, conceptId: c.id, lectureId: c.lectureId, ...mod, unitKind: "fact", unitId: `f${String(++seq).padStart(3, "0")}`, tier: "T1", phase: "review", ...data },
    });
    const exam = (day: number, mod: Mod = M5) => prisma.exam.create({ data: { userId, semester: mod.semester, subjectMain: mod.subjectMain, label: "Klausur", date: date(day) } });
    return { userId, lecture, concept, row, exam };
  }
  const reviewed = (last: number, ladder: number, s = 10) => ({ stability: s, reps: 3, lastReviewAt: at(last), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(ladder), nextReviewDate: date(ladder) });
  /** A T2 sweep-only unit never reviewed: no ladder, no day until a sweep is placed. */
  const SWEEP = { tier: "T2", sweepOnly: true, phase: "new", stability: 1 };
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });

  console.log("§1 sweeps");
  {
    const E = T + 18; // sweep range [E−21, E−11] → study days T+1 … T+7 (Sunday T+6 off)
    const h = await world("hans");
    const older = await h.concept((await h.lecture(T - 30)).id, "Varianz");
    const younger = await h.concept((await h.lecture(T - 20)).id, "Spannweite");
    const s1 = await h.row(older, SWEEP), s2 = await h.row(older, SWEEP), s3 = await h.row(younger, SWEEP);
    const kept = await h.row(older, { ...SWEEP, nextReviewDate: date(T) });                 // its sweep day is today
    const done = await h.row(older, { ...SWEEP, phase: "review", lastReviewAt: at(T - 2), ladderDueDate: date(T + 21), nextReviewDate: date(T + 21) }); // swept at E−20
    const x = await h.exam(E);
    const res = await S.recomputeUserWindows(h.userId, at(T));
    const days = await Promise.all([s1, s2, s3].map(async (s) => dd((await mem(s.id)).nextReviewDate)));
    check("three units spread over the six study days in lecture order: T+1, T+3, T+5 (the younger lecture last)", JSON.stringify(days) === JSON.stringify([T + 1, T + 3, T + 5]), days);
    check("each placed sweep is planned for the exam", (await Promise.all([s1, s2, s3].map(async (s) => (await mem(s.id)).examId))).every((id) => id === x.id));
    check("an arrived sweep day stays (kept), a unit swept in the range keeps its day (done)", ms((await mem(kept.id)).nextReviewDate) === ms(date(T)) && ms((await mem(done.id)).nextReviewDate) === ms(date(T + 21)));
    check("sweeps write no ladder (a sweep unit has none)", (await mem(s1.id)).ladderDueDate === null && res.missed === 0, res);
    check("…planned: a staleOnly pass finds nothing stale (the swept unit's own day after the exam is no sweep day)",
      (await S.recomputeUserWindows(h.userId, at(T, 12), { staleOnly: true })).modules.length === 0);
    await prisma.exam.delete({ where: { id: x.id } });
    const gone = await S.recomputeUserWindows(h.userId, at(T), { staleOnly: true });
    check("the exam deleted: stale → the placed sweep days and the arrived one back to none, no exam", gone.modules.length === 1
      && (await Promise.all([s1, s2, s3, kept].map(async (s) => mem(s.id)))).every((r) => r.nextReviewDate === null && r.examId === null), gone);
    const sw = await mem(done.id);
    check("…the swept unit keeps the day its review gave it (on its ladder day), no exam", ms(sw.nextReviewDate) === ms(date(T + 21)) && sw.examId === null);

    const i = await world("ida");
    const ix = await i.exam(T + 12); // sweep range [E−21, E−11] from tomorrow: Tuesday T+1 alone → 12 units a day
    const first = await i.concept((await i.lecture(T - 30)).id, "Median");
    const late = await i.concept((await i.lecture(T - 10)).id, "Modus");
    for (let k = 0; k < 12; k++) await i.row(first, SWEEP);
    const last = await i.row(late, { ...SWEEP, examId: ix.id, nextReviewDate: date(T + 5) }); // a day an earlier plan gave it
    const r2 = await S.recomputeUserWindows(i.userId, at(T));
    check("thirteen units, one study day of twelve: the younger lecture's unit is missed, its future day cleared", r2.missed === 1 && (await mem(last.id)).nextReviewDate === null
      && (await mem(last.id)).examId === ix.id, r2);
    check("…the twelve sit on Tuesday", (await prisma.conceptMemory.count({ where: { userId: i.userId, nextReviewDate: date(T + 1) } })) === 12);

    const j = await world("jo");
    const jc = await j.concept((await j.lecture(T - 30)).id, "Quartilsabstand");
    const sweeps = [await j.row(jc, SWEEP), await j.row(jc, SWEEP), await j.row(jc, SWEEP)];
    const jx = await j.exam(E);
    await S.recomputeUserWindows(j.userId, at(T));
    await prisma.exam.update({ where: { id: jx.id }, data: { date: date(E + 1) } }); // range now [T−2, T+8]: every day still fits
    const still = await S.recomputeUserWindows(j.userId, at(T), { staleOnly: true });
    check("moved +1: every sweep day still lies in [E'−21, E'−11] → not stale", still.modules.length === 0, still);
    await prisma.exam.update({ where: { id: jx.id }, data: { date: date(E - 4) } }); // range [T−7, T+3]: the T+5 day no longer fits
    const moved = await S.recomputeUserWindows(j.userId, at(T), { staleOnly: true });
    const mdays = await Promise.all(sweeps.map(async (s) => dd((await mem(s.id)).nextReviewDate)));
    check("moved −4: a sweep day outside [E'−21, E'−11] makes it stale (SK12-05 c) → placed again over T+1 … T+3", moved.modules.length === 1
      && JSON.stringify(mdays) === JSON.stringify([T + 1, T + 2, T + 3]), [moved.modules, mdays]);
  }

  console.log("§1b refreshes across modules");
  {
    // a 1-minute week (Tuesday 2): room 0.6 a day, 1.2 on Tuesday — two refreshes of 0.5 fill Tuesday
    const M9 = { semester: 3, subjectMain: "Statistik V", moduleCode: "M9" };
    const r = await world("rex", [], [1, 2, 1, 1, 1, 1, 0]);
    const bc = await r.concept((await r.lecture(T - 20, M9)).id, "Kovarianz", M9);
    const b1 = await r.row(bc, reviewed(T - 3, T + 17), M9), b2 = await r.row(bc, reviewed(T - 3, T + 17), M9);
    const bx = await r.exam(T + 14, M9);
    await prisma.conceptModuleProfile.create({ data: { userId: r.userId, ...M9, teil: 0, examId: bx.id } });
    const ax = await r.exam(T + 14);
    await S.recomputeUserWindows(r.userId, at(T));
    check("Statistik V's two refreshes share Tuesday (1.2 min of room)", dd((await mem(b1.id)).windowDay) === T + 8 && dd((await mem(b2.id)).windowDay) === T + 8);
    const al = await r.lecture(T - 20);
    const a1 = await r.row(await r.concept(al.id, "Varianz"), reviewed(T - 3, T + 17));
    const ad = await r.concept(al.id, "Standardfehler", M5, { lane: "ladder", kern: true, cardKind: "Theory", tracked: true, trackedReason: "rank", dialsAdoptedAt: at(T - 30), depth: 2 });
    const core = await prisma.conceptMemory.create({ data: { userId: r.userId, conceptId: ad.id, lectureId: al.id, ...M5, unitKind: "core", unitId: ad.id, tier: "T1", phase: "review", ...reviewed(T - 3, T + 17) } });
    const only = await S.recomputeUserWindows(r.userId, at(T, 12), { staleOnly: true });
    check("Statistik II alone re-planned (its new units); Statistik V's open refreshes are load: Tuesday is full, the latest 0.6 day (Saturday) takes the fact",
      only.modules.join() === "3|Statistik II" && dd((await mem(a1.id)).windowDay) === T + 12, [only.modules, dd((await mem(a1.id)).windowDay)]);
    check("…the adopted core is planned with its deep minutes (2.0 at depth 2): no day has room, listed unplaced, never crammed", only.unplaced === 1 && (await mem(core.id)).windowDay === null, only);
    await prisma.exam.update({ where: { id: ax.id }, data: { date: date(T + 9) } }); // E' − 2 = T+7: the Saturday refresh no longer fits
    const out = await S.recomputeUserWindows(r.userId, at(T, 13), { staleOnly: true });
    const w = dd((await mem(a1.id)).windowDay);
    check("the unlinked exam moved: an open refresh outside [E'−10, E'−2] makes it stale → placed again inside", out.modules.join() === "3|Statistik II" && w !== null && w >= T + 1 && w <= T + 7,
      [out.modules, w]);
  }

  console.log("§2 Teil I → II pulls");
  {
    const M7a = { semester: 3, subjectMain: "Statistik III", moduleCode: "M7" }, M7b = { semester: 3, subjectMain: "Statistik IV", moduleCode: "M7" };
    /** Teil I (exam on `e1`, passed) and Teil II (exam ahead) of code M7 as two subjects, Teil I's units weak and strong. */
    async function teil(tag: string, e1: number) {
      const w = await world(tag);
      const [x1, x2] = [await w.exam(e1, M7a), await w.exam(T + 60, M7b)];
      await prisma.conceptModuleProfile.create({ data: { userId: w.userId, ...M7a, teil: 1, examId: x1.id } });
      await prisma.conceptModuleProfile.create({ data: { userId: w.userId, ...M7b, teil: 2, examId: x2.id } });
      const l1 = await w.lecture(e1 - 30, M7a, "Regression");
      const [c1, c2] = [await w.concept(l1.id, "Regressionsgerade", M7a), await w.concept(l1.id, "Bestimmtheitsmaß", M7a)];
      const weak1 = await w.row(c1, reviewed(e1 - 25, T + 30), M7a);
      const weak2 = await w.row(c2, reviewed(e1 - 25, T + 31), M7a);
      const strong = await w.row(c1, reviewed(T - 5, T + 40, 300), M7a);
      const t2 = await w.row(c2, { ...reviewed(e1 - 25, T + 32), tier: "T2" }, M7a);
      return { w, x2, c1, weak1, weak2, strong, t2 };
    }
    const j = await teil("jana", T - 3);
    const none = await S.recomputeUserWindows(j.w.userId, at(T));
    check("no Teil II lecture yet: no pull", none.pulls === 0 && (await mem(j.weak1.id)).pullDay === null, none);
    await j.w.lecture(T - 1, M7b, "Multiple Regression"); // on/after the Teil I exam day, 1 study day old
    const pulled = await S.recomputeUserWindows(j.w.userId, at(T));
    const [p1, p2] = [await mem(j.weak1.id), await mem(j.weak2.id)];
    check("the first Teil II lecture: both weak T1 units pulled (teil_prereq) into the next study days from today", pulled.pulls === 2 && p1.pullReason === "teil_prereq"
      && p2.pullReason === "teil_prereq" && JSON.stringify([dd(p1.pullDay), dd(p2.pullDay)].sort()) === JSON.stringify([T, T + 1]), [pulled, dd(p1.pullDay), dd(p2.pullDay)]);
    check("…each due on its pull day, its ladder kept", ms(p1.nextReviewDate) === ms(p1.pullDay) && ms(p1.ladderDueDate) === ms(date(T + 30)));
    check("a strong unit and a T2 unit get none", (await mem(j.strong.id)).pullDay === null && (await mem(j.t2.id)).pullDay === null);
    await prisma.conceptMemory.update({ where: { id: j.weak1.id }, data: { pullDoneAt: date(T) } }); // one pull consumed, its unit still weak
    const twice = await S.recomputeUserWindows(j.w.userId, at(T + 1));
    check("the pulls are planned once (a consumed pull is not planned again)", twice.pulls === 0, twice);
    await prisma.exam.delete({ where: { id: j.x2.id } });
    const freed = await S.recomputeUserWindows(j.w.userId, at(T + 1, 12), { staleOnly: true });
    const [q1, q2] = [await mem(j.weak1.id), await mem(j.weak2.id)];
    check("the Teil II exam deleted: the open pull released, due on its ladder instant again (SK12-05 d)", freed.released === 1 && q2.pullDay === null && q2.pullReason === null
      && ms(q2.nextReviewDate) === ms(q2.ladderDueDate), freed);
    check("…the consumed one stays as it was", q1.pullReason === "teil_prereq" && dd(q1.pullDay) === dd(p1.pullDay) && q1.pullDoneAt !== null);

    const k = await teil("kurt", T - 12);
    await k.w.lecture(T - 10, M7b, "Multiple Regression"); // on/after the Teil I exam, but 8 study days old
    const late = await S.recomputeUserWindows(k.w.userId, at(T));
    check("a first Teil II lecture past teilPullDays (5) study days: no pull", late.pulls === 0 && (await mem(k.weak1.id)).pullDay === null, late);

    const l = await teil("lars", T - 3);
    const l2 = await l.w.lecture(T - 1, M7b, "Multiple Regression");
    const dep = await l.w.concept(l2.id, "Partielle Regression", M7b);
    await prisma.conceptEdge.create({ data: { userId: l.w.userId, fromId: dep.id, toId: l.c1.id, type: "DEPENDS_ON", basis: "builder", status: "active", origin: "linker" } });
    const narrow = await S.recomputeUserWindows(l.w.userId, at(T));
    check("with a DEPENDS_ON edge only its target's weak unit is pulled", narrow.pulls === 1 && (await mem(l.weak1.id)).pullDay !== null && (await mem(l.weak2.id)).pullDay === null, narrow);
  }

  console.log("§3 masks");
  {
    const M9 = { semester: 3, subjectMain: "Statistik V", moduleCode: "M9" };
    const D = T + 23; // a Wednesday
    const m = await world("mia");
    const mc = await m.concept((await m.lecture(T - 20, M9)).id, "Kovarianz", M9);
    const instant = new Date(Date.UTC(2026, 10, 25, 13, 37)); // 14:37 Berlin on D
    const rb = await m.row(mc, { ...reviewed(T - 3, D), ladderDueDate: instant, nextReviewDate: instant }, M9);
    const x = await m.exam(D); // Statistik II's exam on Statistik V's ladder day
    const masked = await S.recomputeExamDials(m.userId, [D], at(T));
    const b = await mem(rb.id);
    check("another module's row whose ladder day is the new exam day: masked to the study day before (SK12-05 a)", dd(b.nextReviewDate) === D - 1 && ms(b.ladderDueDate) === instant.getTime() && masked === 1,
      [dd(b.nextReviewDate), masked]);
    await prisma.exam.delete({ where: { id: x.id } });
    await S.recomputeExamDials(m.userId, [D], at(T));
    check("the exam deleted: restored to its 14:37 ladder instant byte for byte", ms((await mem(rb.id)).nextReviewDate) === instant.getTime());

    const pz = await world("pia");
    const pc = await pz.concept((await pz.lecture(T - 20)).id, "Schiefe");
    const snapped = await pz.row(pc, reviewed(T - 2, T + 28, 60)); // ladder E−2, R(E) ≈ 0.95
    const px = await pz.exam(T + 30);                               // far: no window, the mask re-derives it
    await S.recomputeExamDials(pz.userId, [T + 30], at(T));
    check("the exam snap: a high unit whose ladder day lies in [E−2, E) with R(E) near target is due from E+1", ms((await mem(snapped.id)).nextReviewDate) === ms(date(T + 31))
      && ms((await mem(snapped.id)).ladderDueDate) === ms(date(T + 28)));
    await prisma.exam.delete({ where: { id: px.id } });
    await S.recomputeExamDials(pz.userId, [T + 30], at(T));
    check("…the exam deleted: back on its ladder instant", ms((await mem(snapped.id)).nextReviewDate) === ms(date(T + 28)));

    const F = T + 30, G = T + 26; // both far from today: windows do not apply
    const n = await world("nina");
    const nc = await n.concept((await n.lecture(T - 20, M9)).id, "Korrelation", M9);
    const onF = await n.row(nc, reviewed(T - 3, F), M9), onG = await n.row(nc, reviewed(T - 3, G), M9);
    const nx = await n.exam(F);
    await S.recomputeExamDials(n.userId, [F], at(T));
    check("an exam created on a ladder day masks that row", dd((await mem(onF.id)).nextReviewDate) === F - 1);
    await prisma.exam.update({ where: { id: nx.id }, data: { date: date(G) } });
    await S.recomputeExamDials(n.userId, [F, G], at(T));
    check("the far exam moved onto the other row's ladder day: that one masked, the old day unmasked to its ladder instant (SK12-05 b)",
      dd((await mem(onG.id)).nextReviewDate) === G - 1 && ms((await mem(onF.id)).nextReviewDate) === ms(date(F)));

    const o = await world("olga");
    const oc = await o.concept((await o.lecture(T - 20)).id, "Interquartilsabstand");
    const D2 = T + 10;
    const target = await o.row(oc, reviewed(T - 3, D2)), beside = await o.row(oc, reviewed(T - 3, D2 + 1));
    const muted = await o.row(oc, { ...reviewed(T - 3, D2), muted: true });
    const calendar = (offDays: string[]) => prisma.appConfig.update({ where: { userId: o.userId }, data: { conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: WEEK, offDays }) } });
    await calendar([isoOfDay(D2)]);
    const off = await S.recomputeMaskedDates(o.userId, D2, D2, at(T));
    check("an off day on the ladder day: due the study day before, the ladder untouched", off === 1 && dd((await mem(target.id)).nextReviewDate) === D2 - 1
      && ms((await mem(target.id)).ladderDueDate) === ms(date(D2)), off);
    check("…a row outside the range and a muted row are not touched", ms((await mem(beside.id)).nextReviewDate) === ms(date(D2 + 1)) && ms((await mem(muted.id)).nextReviewDate) === ms(date(D2)));
    await calendar([]);
    const back = await S.recomputeMaskedDates(o.userId, D2, D2, at(T));
    check("the day given back: restored to the ladder instant (reversible)", back === 1 && ms((await mem(target.id)).nextReviewDate) === ms(date(D2)));
  }

  console.log("§4 the exam row: off adopted cores, sweepsMissed");
  {
    const E = T + 15;
    const p = await world("paul");
    const pl = await p.lecture(T - 20);
    const adopted = (name: string) => p.concept(pl.id, name, M5, { lane: "ladder", kern: true, cardKind: "Theory", tracked: true, trackedReason: "rank", dialsAdoptedAt: at(T - 30), depth: 2 });
    const [off, on] = [await adopted("Konfidenzintervall"), await adopted("Standardfehler")];
    for (const c of [off, on]) {   // [P13 review DS-01] his mute: the core row muted (never a ladder column)
      await prisma.conceptMemory.create({ data: { userId: p.userId, conceptId: c.id, lectureId: pl.id, ...M5, unitKind: "core", unitId: c.id, tier: "T1", phase: "review",
        muted: c === off, ...reviewed(T - 5, T + 19, 6) } });
    }
    const x = await p.exam(E);
    const base = await p.concept(pl.id, "Stichprobe");
    await p.row(base, SWEEP);                                                              // no sweep day: missed
    await p.row(base, { ...SWEEP, examId: x.id, nextReviewDate: date(T + 2) });            // a sweep day in [today, E−11]
    await p.row(base, { ...SWEEP, phase: "review", lastReviewAt: at(T - 1), ladderDueDate: date(E + 1), nextReviewDate: date(E + 1) }); // swept at E−16
    const row = async () => (await fetchDayPlan(p.userId, at(T))).view!.exams.find((e) => e.examId === x.id)!;
    const r1 = await row();
    check("an adopted core he muted counts nowhere: one core in the projection, one Kern, one open refresh",
      r1.projection?.units.core === 1 && r1.coverage.kernTotal === 1 && r1.windowUnplaced === 1, [r1.projection?.units, r1.coverage.kernTotal, r1.windowUnplaced]);
    check("sweepsMissed: the sweep unit with no day; not the one with a day ahead, not the swept one", r1.sweepsMissed === 1, r1.sweepsMissed);
    await prisma.conceptMemory.updateMany({ where: { unitKind: "core", unitId: off.id }, data: { muted: false } });
    const r2 = await row();
    check("unmuted (the counter-case): both cores, both Kern, both refreshes count", r2.projection?.units.core === 2 && r2.coverage.kernTotal === 2 && r2.windowUnplaced === 2,
      [r2.projection?.units, r2.coverage.kernTotal, r2.windowUnplaced]);
    await prisma.exam.update({ where: { id: x.id }, data: { date: date(T + 30) } });
    check("an exam more than 21 days out has no missed sweeps yet", (await row()).sweepsMissed === 0);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
