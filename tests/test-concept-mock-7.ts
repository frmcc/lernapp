// @suite conceptmock
/**
 * Konzept-Lernen team engine P12 — mock placement on a database (`concept-mock-placement.ts › placeUserMocks`), run with
 * `npm run test:conceptmock` (book §9.4: placement incl. proposals and pins). A throwaway SQLite through `prisma db push`,
 * no dotenv, no Turso, no model call, no drain; every instant passed in; statistics only (root rule 12).
 *
 * §1 placement: E−7 planned, E−7 an exam day → E−6, the whole window blocked → the nearest weekend day proposed, his pin
 * kept or dropped once invalid, ready stays ready, an assembled proposal keeps its blueprint, no mock without a covered unit
 * (off and legacy adopted cores hold none), an idempotent second call · §2 days: a not-started mock on today stays and the
 * day plan lists it mandatory (SK12-01), a past day placed again, an exam two days out → skipped → moved 20 days out →
 * planned (SK12-06), durationMin and code from the linked profile while unassembled · §3 skips: a deleted exam → skipped,
 * its pool items live again, the blueprint reset, a fresh holdout item kept; a started mock untouched · §4 the assembly
 * (SK12-22): the run (language, label) and the task only once day − 9 ≤ tomorrow, re-timed on a move, one stopped
 * yesterday enqueued again as `…:a2` while one stopped today is not, none into a stopped run.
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-mock-7-test-"));
  const dbUrl = `file:${path.join(dir, "mock7.db")}`;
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
  console.log("\nconceptmock (tests/test-concept-mock-7.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const { placeUserMocks } = await import("../src/lib/concepts/concept-mock-placement");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay, berlinDayNumber } = await import("../src/lib/concepts/concept-days");

  const T = dayOfIso("2026-11-02"); // a Monday
  const WEEK = [60, 120, 60, 60, 60, 45, 0];
  const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" }, M9 = { semester: 3, subjectMain: "Statistik V", moduleCode: "M9" };
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  const date = (day: number) => berlinDateOfDay(day);
  const dd = (d: Date | null | undefined) => (d ? berlinDayNumber(d) : null);
  const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => isoOfDay(from + i));
  const BLUEPRINT = (itemId: string | null) => JSON.stringify({ durationMin: 45, slots: [
    { format: "sc", points: 50, unitKind: "fact", unitId: "f-varianz", itemId, fresh: itemId === null },
    { format: "open_short", points: 50, unitKind: "fact", unitId: "f-median", itemId: null, fresh: true },
  ] });
  let seq = 0;

  /** One team account with a lecture of M5, a concept and one reviewed T1 fact row (a covered unit). */
  async function world(tag: string, cfg: { offDays?: string[]; language?: string } = {}) {
    const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
    const userId = user.id;
    await prisma.appConfig.create({ data: { userId, conceptsOverride: true, conceptEngine: "team", language: cfg.language ?? "german",
      conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: WEEK, offDays: cfg.offDays ?? [] }) } });
    const lecture = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}`, ...MOD, title: "Streuungsmaße", lane: "team", createdAt: at(T - 20) } });
    const concept = await prisma.concept.create({ data: { userId, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name: "Varianz", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
    await prisma.conceptMemory.create({ data: { userId, conceptId: concept.id, lectureId: lecture.id, ...MOD, unitKind: "fact", unitId: `f${++seq}`, tier: "T1", phase: "review",
      stability: 10, reps: 3, lastReviewAt: at(T - 3), ladderDueDate: date(T + 9), nextReviewDate: date(T + 9) } });
    const exam = (day: number, mod = MOD) => prisma.exam.create({ data: { userId, semester: mod.semester, subjectMain: mod.subjectMain, label: "Klausur", date: date(day) } });
    const mock = (examId: string, data: Record<string, unknown>) => prisma.conceptMock.create({ data: { userId, ...MOD, examId, status: "planned", durationMin: 60, ...data } });
    const item = (dedupeKey: string, data: Record<string, unknown> = {}) => prisma.conceptItem.create({
      data: { userId, ...MOD, lectureId: lecture.id, conceptId: concept.id, family: "single_choice", lane: "format", text: "Welches Maß beschreibt die Streuung um den Mittelwert?",
        secret: "{}", targets: "{}", dedupeKey, status: "holdout", holdout: true, ...data },
    });
    return { userId, lecture, concept, exam, mock, item };
  }
  const only = (userId: string) => prisma.conceptMock.findFirstOrThrow({ where: { userId } });
  const of = (examId: string) => prisma.conceptMock.findFirst({ where: { examId } });
  const E = T + 21; // a Monday; window [E−10, E−5] = T+11 … T+16, E−7 = T+14

  console.log("§1 placement");
  {
    const a = await world("amy");
    await a.exam(E);
    const r1 = await placeUserMocks(a.userId, at(T));
    const m1 = await only(a.userId);
    check("E−7 planned, the lecture's code, teil 0, the default 60 minutes, no pin", m1.status === "planned" && dd(m1.plannedDay) === E - 7 && m1.moduleCode === "M5" && m1.teil === 0
      && m1.durationMin === 60 && !m1.pinned && r1.placed === 1 && r1.skipped === 0, [m1.status, dd(m1.plannedDay), r1]);
    const r2 = await placeUserMocks(a.userId, at(T, 15));
    check("a second call is idempotent: nothing placed, skipped or enqueued, the row untouched", JSON.stringify(r2) === JSON.stringify({ placed: 0, skipped: 0, enqueued: 0 })
      && (await only(a.userId)).version === m1.version, r2);

    const b = await world("ben");
    const bx = await b.exam(E);
    const other = await b.exam(E - 7, M9); // Statistik V's exam on E−7: no unit of its own
    await placeUserMocks(b.userId, at(T));
    check("E−7 an exam day (and E−8 its eve): E−6", dd((await of(bx.id))?.plannedDay) === E - 6, dd((await of(bx.id))?.plannedDay));
    check("no covered unit → no mock for that exam", (await of(other.id)) === null);

    const c = await world("cleo", { offDays: span(E - 10, E - 5) });
    await c.exam(E);
    await placeUserMocks(c.userId, at(T));
    const mc = await only(c.userId);
    check("the whole window blocked: the nearest weekend day to E−7 is proposed (Sunday E−8)", mc.status === "proposed" && dd(mc.plannedDay) === E - 8, [mc.status, dd(mc.plannedDay)]);

    const d = await world("dan");
    const dx = await d.exam(E);
    await d.mock(dx.id, { plannedDay: date(E - 9), pinned: true });
    await placeUserMocks(d.userId, at(T));
    const md = await only(d.userId);
    check("his pin on a valid day holds", dd(md.plannedDay) === E - 9 && md.pinned);
    const e = await world("eva");
    const ex = await e.exam(E);
    await e.mock(ex.id, { plannedDay: date(E - 9), pinned: true });
    await e.exam(E - 8, M9); // E−9 becomes the eve of a Klausur
    await placeUserMocks(e.userId, at(T));
    const me = await only(e.userId);
    check("a pin made invalid (now an exam's eve) is dropped and the mock placed again (E−7)", !me.pinned && dd(me.plannedDay) === E - 7, [me.pinned, dd(me.plannedDay)]);

    const f = await world("fay");
    const fx = await f.exam(E);
    await f.mock(fx.id, { plannedDay: date(E - 6), status: "ready", blueprint: BLUEPRINT(null), durationMin: 45 });
    await placeUserMocks(f.userId, at(T));
    const mf = await only(f.userId);
    check("an assembled mock moved stays ready with its blueprint", mf.status === "ready" && dd(mf.plannedDay) === E - 7 && mf.blueprint === BLUEPRINT(null), [mf.status, dd(mf.plannedDay)]);
    const g = await world("gus", { offDays: span(E - 10, E - 5) });
    const gx = await g.exam(E);
    await prisma.conceptModuleProfile.create({ data: { userId: g.userId, ...MOD, teil: 0, examId: gx.id, durationMin: 90 } });
    await g.mock(gx.id, { plannedDay: date(E - 8), status: "proposed", blueprint: BLUEPRINT(null), durationMin: 45 });
    await placeUserMocks(g.userId, at(T));
    const mg = await only(g.userId);
    check("an assembled proposal keeps its blueprint, stays proposed, and keeps its blueprint's minutes over the profile's",
      mg.status === "proposed" && mg.blueprint === BLUEPRINT(null) && mg.durationMin === 45, [mg.status, mg.durationMin]);

    const l = await world("lea");
    const off = await prisma.concept.create({ data: { userId: l.userId, lectureId: l.lecture.id, ...M9, handle: `K${++seq}`, name: "Konfidenzintervall", rank: "A", card: "{}",
      lane: "ladder", kern: true, cardKind: "Theory", tracked: true, trackedReason: "rank", dialsAdoptedAt: at(T - 30) } });
    // [P13 review DS-01] his mute: the core row muted (never a ladder column)
    await prisma.conceptMemory.create({ data: { userId: l.userId, conceptId: off.id, lectureId: l.lecture.id, ...M9, unitKind: "core", unitId: off.id, tier: "T1", phase: "review",
      stability: 10, lastReviewAt: at(T - 3), ladderDueDate: date(T + 9), nextReviewDate: date(T + 9), muted: true } });
    const lx = await l.exam(E, M9);
    await placeUserMocks(l.userId, at(T));
    check("a subject whose only row is a muted adopted core gets no mock", (await of(lx.id)) === null);
    await prisma.conceptMemory.updateMany({ where: { unitKind: "core", unitId: off.id }, data: { muted: false } });
    await placeUserMocks(l.userId, at(T));
    check("…unmuted but without a teachable fact (legacy): still none", (await of(lx.id)) === null);
  }

  console.log("§2 days");
  {
    const h = await world("hal");
    const hx = await h.exam(T + 8);
    await h.mock(hx.id, { plannedDay: date(T) });
    await placeUserMocks(h.userId, at(T));
    const mh = await only(h.userId);
    check("a not-started mock on today stays on today (SK12-01; placement alone would take T+1)", dd(mh.plannedDay) === T && mh.status === "planned" && !mh.pinned);
    const plan = await fetchDayPlan(h.userId, at(T));
    check("…and the day plan lists it, mandatory", plan.slots.get(`mock:${mh.id}`)?.item.mandatory === true && plan.plan.planned.some((i) => i.kind === "mock"));
    const iv = await world("ivy");
    const ix = await iv.exam(E);
    await iv.mock(ix.id, { plannedDay: date(T - 1), pinned: true });
    await placeUserMocks(iv.userId, at(T));
    const mi = await only(iv.userId);
    check("a past day he never sat is placed again (its pin dropped)", dd(mi.plannedDay) === E - 7 && !mi.pinned && mi.status === "planned");

    const k = await world("kai");
    const kx = await k.exam(E);
    await placeUserMocks(k.userId, at(T));
    await prisma.exam.update({ where: { id: kx.id }, data: { date: date(T + 2) } });
    const sk = await placeUserMocks(k.userId, at(T));
    check("the exam moved two days out: no valid day → skipped", sk.skipped === 1 && (await only(k.userId)).status === "skipped" && (await only(k.userId)).plannedDay === null, sk);
    await prisma.exam.update({ where: { id: kx.id }, data: { date: date(T + 20) } });
    await placeUserMocks(k.userId, at(T));
    const mk = await only(k.userId);
    check("moved 20 days out: planned again (SK12-06; E−7 is a Sunday off, the later of E−8 and E−6)", mk.status === "planned" && dd(mk.plannedDay) === T + 14, [mk.status, dd(mk.plannedDay)]);

    const o = await world("olaf");
    const ox = await o.exam(E);
    const profile = await prisma.conceptModuleProfile.create({ data: { userId: o.userId, ...MOD, moduleCode: "M50", teil: 1, examId: ox.id, durationMin: 90 } });
    await placeUserMocks(o.userId, at(T));
    const m1 = await only(o.userId);
    check("the linked profile gives code, teil and minutes", m1.moduleCode === "M50" && m1.teil === 1 && m1.durationMin === 90, [m1.moduleCode, m1.teil, m1.durationMin]);
    await prisma.conceptModuleProfile.update({ where: { id: profile.id }, data: { durationMin: 120 } });
    await placeUserMocks(o.userId, at(T));
    check("unassembled: the minutes follow the profile", (await only(o.userId)).durationMin === 120);
    await prisma.conceptMock.update({ where: { id: m1.id }, data: { blueprint: BLUEPRINT(null), status: "ready" } });
    await prisma.conceptModuleProfile.update({ where: { id: profile.id }, data: { durationMin: 150 } });
    await placeUserMocks(o.userId, at(T));
    check("assembled: they stay", (await only(o.userId)).durationMin === 120);
  }

  console.log("§3 skips");
  {
    const j = await world("jan");
    const jx = await j.exam(E);
    const mock = await j.mock(jx.id, { plannedDay: date(E - 7), status: "ready", durationMin: 45 });
    const pool = await j.item(`q:1:f-varianz-${++seq}`);
    const fresh = await j.item(`ho:${mock.id}:fact:f-median`, { family: "forward_cue", lane: "breadth" });
    await prisma.conceptMock.update({ where: { id: mock.id }, data: { blueprint: BLUEPRINT(pool.id) } });
    const sx = await j.exam(T + 25, M9);
    const running = await prisma.conceptMock.create({ data: { userId: j.userId, ...M9, examId: sx.id, status: "running", plannedDay: date(T), startedAt: at(T, 9), rundeId: "runde-1",
      durationMin: 45, blueprint: BLUEPRINT(null) } });
    await prisma.exam.delete({ where: { id: jx.id } });
    await prisma.exam.delete({ where: { id: sx.id } });
    const res = await placeUserMocks(j.userId, at(T));
    const m = await prisma.conceptMock.findUniqueOrThrow({ where: { id: mock.id } });
    check("its exam deleted: skipped, no day, blueprint \"{}\", item ids \"[]\"", res.skipped === 1 && m.status === "skipped" && m.plannedDay === null && m.blueprint === "{}" && m.itemIds === "[]", res);
    const [p, f] = [await prisma.conceptItem.findUniqueOrThrow({ where: { id: pool.id } }), await prisma.conceptItem.findUniqueOrThrow({ where: { id: fresh.id } })];
    check("its pool item is live again (holdout false); the fresh holdout item written for it stays holdout", p.status === "live" && !p.holdout && f.status === "holdout" && f.holdout);
    const r = await prisma.conceptMock.findUniqueOrThrow({ where: { id: running.id } });
    check("a started mock is never touched, its exam gone or not", r.status === "running" && r.blueprint === BLUEPRINT(null) && r.version === running.version);
    check("a skipped mock of a deleted exam stays skipped (final)", JSON.stringify(await placeUserMocks(j.userId, at(T + 1))) === JSON.stringify({ placed: 0, skipped: 0, enqueued: 0 }));
  }

  console.log("§4 the assembly");
  {
    const mx = await world("max", { language: "english" });
    await mx.exam(E);
    const early = await placeUserMocks(mx.userId, at(T));
    const mock = await only(mx.userId);
    const runOf = () => prisma.conceptRun.findFirst({ where: { userId: mx.userId, kind: "mock", periodKey: `mock:${mock.id}` } });
    const tasks = () => prisma.conceptTask.findMany({ where: { userId: mx.userId, role: "assemble_mock" }, orderBy: { createdAt: "asc" } });
    check("assembly day E−16 is not yet tomorrow: no run, no task", early.enqueued === 0 && (await runOf()) === null);
    const due = await placeUserMocks(mx.userId, at(E - 17));
    const run1 = await runOf();
    const [t1] = await tasks();
    check("from E−17 the run exists: kind mock, his language, „Mock exam · Statistik II“, the subject", due.enqueued === 1 && run1?.language === "english"
      && run1.label === "Mock exam · Statistik II" && run1.subjectMain === "Statistik II", [due, run1?.language, run1?.label]);
    check("…with its assemble task keyed mock:<id>, waiting for the Berlin start of E−16", t1?.key === `mock:${mock.id}` && t1.status === "queued" && t1.notBefore?.getTime() === date(E - 16).getTime());
    await prisma.conceptMock.update({ where: { id: mock.id }, data: { plannedDay: date(E - 9), pinned: true, version: { increment: 1 } } });
    await placeUserMocks(mx.userId, at(E - 17));
    check("he moves it to E−9: the queued task is re-timed to today's start (E−18 is past)", (await tasks())[0].notBefore?.getTime() === date(E - 17).getTime() && dd((await only(mx.userId)).plannedDay) === E - 9);
    await prisma.conceptTask.update({ where: { id: t1.id }, data: { status: "cancelled", finishedAt: at(E - 17, 11) } });
    const same = await placeUserMocks(mx.userId, at(E - 17, 12));
    check("a background stop holds for its day: nothing enqueued the day it was stopped", same.enqueued === 0 && (await tasks()).length === 1, same);
    const next = await placeUserMocks(mx.userId, at(E - 16));
    const all = await tasks();
    check("the next study day: enqueued again as mock:<id>:a2", next.enqueued === 1 && all.length === 2 && all[1].key === `mock:${mock.id}:a2` && all[1].status === "queued", all.map((t) => t.key));

    const n = await world("ned");
    await n.exam(E);
    await placeUserMocks(n.userId, at(E - 17));
    const nm = await only(n.userId);
    await prisma.conceptRun.updateMany({ where: { userId: n.userId, kind: "mock" }, data: { status: "cancelled" } });
    await prisma.conceptTask.updateMany({ where: { userId: n.userId, role: "assemble_mock" }, data: { status: "cancelled", finishedAt: at(E - 17, 11) } });
    const stopped = await placeUserMocks(n.userId, at(E - 15));
    check("none into a stopped run", stopped.enqueued === 0 && (await prisma.conceptTask.count({ where: { userId: n.userId, role: "assemble_mock" } })) === 1 && nm.status === "planned", stopped);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
