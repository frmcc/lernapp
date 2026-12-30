// @suite conceptexamdb
/**
 * Konzept-Lernen team engine P12 — the exam layer's date writer on a database (`concept-dial-schedule.ts`,
 * `concept-dial-stale.ts`), run with `npm run test:conceptexamdb` (book §9.4). A throwaway SQLite through `prisma db push`
 * and an extended Prisma client that counts one account's memory-row reads and writes (src/lib/db.ts takes it); no dotenv,
 * no Turso, no model call; every instant passed in; statistics only (root rule 12).
 *
 * §1 an exam create: the refresh lands in [E−10, E−2] on the roomiest day, a planned mock's minutes count, the ladder never
 * moves (row dumps) · §2 an exam moved ≤ 3 days keeps a consumption, > 3 resets it — the profile's stamp read both ways ·
 * §3 an exam delete restores `nextReviewDate` to the masked ladder instant byte-identically (an adopted 14:37 instant too);
 * a muted adopted core's window left alone ·
 * §4 `staleOnly` reads no memory row and writes nothing while nothing is near-and-unplanned or stale — an adopted Kern core
 * in the account too (P13 review r2 RR2-RT-02) —, and re-plans after a
 * far exam comes within 21 days, a new unit arrives, a profile links the exam, the exam passes · §5 the daily re-plan
 * (SK12-04) · §6 a ladder or ungranted account: the exams-route twin returns 0 and writes nothing; a twin that fails makes
 * the next deck read the same day a full one (COR-R2-05); the route's text.
 * Sweeps, Teil pulls, masks and the day view's exam row: `tests/test-concept-exam-db-2.ts`.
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
/** Memory-row reads and writes of the account under watch (`watch`), counted by the client's query hooks. */
const counted = { reads: 0, writes: 0 };
let watch = "";
const seen = (where: unknown, kind: "reads" | "writes") => { if (watch && (where as { userId?: unknown } | undefined)?.userId === watch) counted[kind]++; };
/** The account whose next memory-row read throws (a database that went away), once. */
let failNext = "";
const failIf = (where: unknown) => {
  if (failNext && (where as { userId?: unknown } | undefined)?.userId === failNext) { failNext = ""; throw new Error("the database went away"); }
};

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-exam-db-test-"));
  const dbUrl = `file:${path.join(dir, "exam.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts takes the client below
    delete process.env.TURSO_DATABASE_URL;
    delete process.env.TURSO_AUTH_TOKEN;
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: {
        conceptMemory: {
          async findMany({ args, query }) { seen(args.where, "reads"); failIf(args.where); return query(args); },
          async findFirst({ args, query }) { seen(args.where, "reads"); return query(args); },
          async findUnique({ args, query }) { seen(args.where, "reads"); return query(args); },
          async updateMany({ args, query }) { seen(args.where, "writes"); return query(args); },
          async update({ args, query }) { seen(args.where, "writes"); return query(args); },
        },
      },
    });
    await run();
  } finally {
    const { prisma } = await import("../src/lib/db").catch(() => ({ prisma: null }));
    await prisma?.$disconnect().catch(() => {});
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failures) { console.error(`\n${failures} check(s) failed`); process.exit(1); }
  console.log("\nconceptexamdb (tests/test-concept-exam-db.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  // [owner, 2026-11-24] the dial schedule is pinned with a past module planned in full, as before the past rule
  // (`concept-past.ts`; the rule itself and its re-plan: tests/test-concept-past.ts)
  ((await import("../src/lib/concepts/concept-policy")).CONCEPT_POLICY.past as { keep: string }).keep = "all";
  const S = await import("../src/lib/concepts/concept-dial-schedule");
  const { accessForUser } = await import("../src/lib/access/access");
  const { dayOfIso } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay, berlinDayNumber } = await import("../src/lib/concepts/concept-days");

  const T = dayOfIso("2026-11-02"); // a Monday in the lecture period: no derived exam-time period, no Christmas
  const WEEK = [60, 120, 60, 60, 60, 45, 0]; // Tuesday the roomiest day, Sunday off
  const MOD = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" };
  const at = (day: number, hour = 10) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR);
  const date = (day: number) => berlinDateOfDay(day);
  const dd = (d: Date | null | undefined) => (d ? berlinDayNumber(d) : null);
  const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
  let seq = 0;

  /** One account (engine team, granted; `cfg` overrides) with a lecture of M5 held on `lectureDay`. */
  async function world(tag: string, cfg: Record<string, unknown> = {}, lectureDay = T - 20) {
    const user = await prisma.user.create({ data: { email: `${tag}@example.test` } });
    await prisma.appConfig.create({ data: { userId: user.id, conceptsOverride: true, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: WEEK, offDays: [] }), ...cfg } });
    const lecture = await prisma.conceptLecture.create({ data: { userId: user.id, uploadId: `up-${tag}`, ...MOD, title: "Streuungsmaße", lane: "team", createdAt: at(lectureDay) } });
    const concept = (name: string, extra: Record<string, unknown> = {}) => prisma.concept.create({
      data: { userId: user.id, lectureId: lecture.id, ...MOD, handle: `K${++seq}`, name, rank: "A", card: "{}", lane: "team", cardKind: "Definition", ...extra },
    });
    const base = await concept("Varianz");
    /** A memory row (default: a T1 fact of „Varianz“ in review). */
    const row = (data: Record<string, unknown>) => prisma.conceptMemory.create({
      data: { userId: user.id, conceptId: base.id, lectureId: lecture.id, ...MOD, unitKind: "fact", unitId: `f${++seq}`, tier: "T1", phase: "review", ...data },
    });
    const exam = (day: number) => prisma.exam.create({ data: { userId: user.id, semester: MOD.semester, subjectMain: MOD.subjectMain, label: "Klausur", date: date(day) } });
    return { userId: user.id, lecture, base, concept, row, exam };
  }
  /** A reviewed unit: last review on `last`, ladder (and due day) on `ladder`, stability `s`. */
  const reviewed = (last: number, ladder: number, s = 10) => ({ stability: s, reps: 3, lastReviewAt: at(last), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(ladder), nextReviewDate: date(ladder) });
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
  /** Every memory row of an account, each column as text: the before/after dumps. */
  const dump = async (userId: string) => JSON.stringify(await prisma.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } }));
  const ladders = async (userId: string) => JSON.stringify((await prisma.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } })).map((r) => [r.id, ms(r.ladderDueDate)]));

  console.log("§1 an exam create: the refresh on the roomiest day, a mock's minutes, the ladder kept");
  {
    const a = await world("anna");
    const needs = await a.row(reviewed(T - 3, T + 17));   // R(E) = 0.9^(17/10) ≈ 0.84, ladder after E − 2
    const natural = await a.row(reviewed(T - 3, T + 5));  // due inside the window anyway: no refresh
    const strong = await a.row(reviewed(T - 3, T + 40, 200));
    const before = await ladders(a.userId);
    const E = T + 14;
    const x = await a.exam(E);
    const moved = await S.recomputeExamDials(a.userId, [E], at(T));
    const [n, nat, st] = [await mem(needs.id), await mem(natural.id), await mem(strong.id)];
    check("the weak unit's refresh: Tuesday E−6 (0.6 × 120 min), the roomiest study day of [E−10, E−2], not the latest one", dd(n.windowDay) === T + 8 && n.examId === x.id, [dd(n.windowDay), n.examId]);
    check("…its due day is the refresh day; the ladder day stays (root rule 4)", ms(n.nextReviewDate) === ms(date(T + 8)) && ms(n.ladderDueDate) === ms(date(T + 17)));
    check("a unit due inside the window and a strong one: planned for the exam, no refresh, due days unchanged",
      nat.examId === x.id && nat.windowDay === null && ms(nat.nextReviewDate) === ms(date(T + 5)) && st.examId === x.id && st.windowDay === null && ms(st.nextReviewDate) === ms(date(T + 40)));
    check("no ladderDueDate written (row dumps before/after)", (await ladders(a.userId)) === before);
    check("the twin counts the moved due day", moved === 1, moved);
    const mock = await prisma.conceptMock.findFirst({ where: { userId: a.userId, examId: x.id } });
    check("…and places the exam's mock (planned E−7)", mock?.status === "planned" && dd(mock.plannedDay) === E - 7, [mock?.status, dd(mock?.plannedDay)]);
    const again = await S.recomputeUserWindows(a.userId, at(T));
    check("a second re-plan the same day writes nothing new: the refresh stays where it is", again.rescheduled === 0 && dd((await mem(needs.id)).windowDay) === T + 8, again);

    const b = await world("bert");
    const bNeeds = await b.row(reviewed(T - 3, T + 17));
    const bx = await b.exam(E);
    await prisma.conceptMock.create({ data: { userId: b.userId, ...MOD, examId: bx.id, plannedDay: date(T + 8), pinned: true, status: "planned", durationMin: 60 } });
    await S.recomputeUserWindows(b.userId, at(T));
    check("a planned 60-minute mock on that Tuesday leaves it 12 min: the refresh takes the latest of the 36-minute days (Friday E−3)",
      dd((await mem(bNeeds.id)).windowDay) === T + 11, dd((await mem(bNeeds.id)).windowDay));
  }

  console.log("§2 an exam moved: ≤ 3 days keeps a consumption, > 3 resets it (the stamp read)");
  {
    const today = T + 10, E = T + 14;
    const consumed = (w: Awaited<ReturnType<typeof world>>, examId: string) => w.row({ ...reviewed(T + 5, T + 21), examId, windowDoneAt: date(T + 5) }); // reviewed at E−9
    const c = await world("carla");
    const cx = await c.exam(E);
    await prisma.conceptModuleProfile.create({ data: { userId: c.userId, ...MOD, teil: 0, examId: cx.id, windowPlannedFor: `${cx.id}#${E}` } });
    const cu = await consumed(c, cx.id);
    const d = await world("dora"); // the same without a profile: no stamp
    const dx = await d.exam(E);
    const du = await consumed(d, dx.id);
    for (const id of [cx.id, dx.id]) await prisma.exam.update({ where: { id }, data: { date: date(E + 3) } });
    await S.recomputeUserWindows(c.userId, at(today));
    await S.recomputeUserWindows(d.userId, at(today));
    const profile = await prisma.conceptModuleProfile.findFirstOrThrow({ where: { userId: c.userId } });
    check("moved +3 from the stamped day: the consumption at E−9 stays (outside the new window — only the stamp keeps it)", dd((await mem(cu.id)).windowDoneAt) === T + 5);
    check("…the linked profile is stamped with the new day", profile.windowPlannedFor === `${cx.id}#${E + 3}`, profile.windowPlannedFor);
    check("without a stamp the same move resets it (the consumption lies outside [E'−10, E'−2])", (await mem(du.id)).windowDoneAt === null);
    await prisma.exam.update({ where: { id: cx.id }, data: { date: date(E - 1) } });
    await S.recomputeUserWindows(c.userId, at(today));
    check("moved −4 from the stamped day: reset, although the consumption lies inside the new window", (await mem(cu.id)).windowDoneAt === null);
    check("…and the ladder never moved", ms((await mem(cu.id)).ladderDueDate) === ms(date(T + 21)));
  }

  console.log("§3 an exam delete restores the masked ladder instant (an adopted 14:37 instant too)");
  {
    const e = await world("emil");
    const fact = await e.row(reviewed(T - 3, T + 17));
    const adopted = await e.concept("Standardabweichung", { lane: "ladder", kern: true, cardKind: "Theory", tracked: true, trackedReason: "rank", dialsAdoptedAt: at(T - 30), depth: 2 });
    const instant = new Date(Date.UTC(2026, 10, 21, 13, 37)); // 14:37 Berlin on Saturday T+19, as adoption copied it
    const core = await prisma.conceptMemory.create({
      data: { userId: e.userId, conceptId: adopted.id, lectureId: e.lecture.id, ...MOD, unitKind: "core", unitId: adopted.id, tier: "T1", phase: "review", stability: 8, reps: 4,
        lastReviewAt: at(T - 4), ladderDueDate: instant, nextReviewDate: instant },
    });
    const before = await ladders(e.userId);
    const x = await e.exam(T + 14);
    await S.recomputeExamDials(e.userId, [T + 14], at(T));
    const [f1, c1] = [await mem(fact.id), await mem(core.id)];
    check("with the exam both get a refresh (the adopted core asked deep at its depth 2)", dd(f1.windowDay) === T + 8 && dd(c1.windowDay) === T + 8 && c1.examId === x.id
      && ms(c1.nextReviewDate) === ms(date(T + 8)), [dd(f1.windowDay), dd(c1.windowDay)]);
    await prisma.exam.delete({ where: { id: x.id } });
    await S.recomputeExamDials(e.userId, [T + 14], at(T));
    const [f2, c2] = [await mem(fact.id), await mem(core.id)];
    check("deleted: the fact is due on its ladder instant again, examId and windowDay null", ms(f2.nextReviewDate) === ms(f2.ladderDueDate) && f2.examId === null && f2.windowDay === null);
    check("deleted: the adopted core's nextReviewDate is its 14:37 ladder instant byte for byte", ms(c2.nextReviewDate) === instant.getTime() && c2.examId === null && c2.windowDay === null,
      c2.nextReviewDate?.toISOString());
    check("the ladder instants never changed", (await ladders(e.userId)) === before);
    check("the skipped mock of the deleted exam", (await prisma.conceptMock.findFirst({ where: { userId: e.userId } }))?.status === "skipped");

    // an adopted core he mutes holds no window: left out of the re-plans and of the stale scan
    const o = await world("otto");
    const tracked = await o.concept("Konfidenzintervall", { lane: "ladder", kern: true, cardKind: "Theory", tracked: true, trackedReason: "rank", dialsAdoptedAt: at(T - 30), depth: 1 });
    const oc = await prisma.conceptMemory.create({
      data: { userId: o.userId, conceptId: tracked.id, lectureId: o.lecture.id, ...MOD, unitKind: "core", unitId: tracked.id, tier: "T1", phase: "review", ...reviewed(T - 4, T + 17, 8) },
    });
    await o.row(reviewed(T - 3, T + 40, 200));
    await o.exam(T + 14);
    await S.recomputeUserWindows(o.userId, at(T));
    check("a tracked adopted core gets its refresh", dd((await mem(oc.id)).windowDay) === T + 8);
    // [P13 review DS-01] his mute lives in the team rows: the core row muted (its tracking columns are the ladder's)
    await prisma.conceptMemory.update({ where: { id: oc.id }, data: { muted: true } });
    const held = await mem(oc.id);
    await S.recomputeUserWindows(o.userId, at(T, 12));
    const kept = await mem(oc.id);
    check("muted (off): no re-plan reads or writes its row — its refresh waits as it was, no load on that day",
      ms(kept.updatedAt) === ms(held.updatedAt) && dd(kept.windowDay) === T + 8 && kept.examId === held.examId);
    check("…and the stale scan leaves it out (no perpetual re-plan)", (await S.recomputeUserWindows(o.userId, at(T, 13), { staleOnly: true })).modules.length === 0);
  }

  console.log("§4 staleOnly: nothing near-and-unplanned or stale → no memory read, no write; what makes a module stale");
  {
    const f = await world("fritz");
    const u = await f.row(reviewed(T - 3, T + 40));
    // an adopted ladder Kern core with its live core row, as an account that switched engines has them
    const sd = await f.concept("Standardabweichung", { lane: "ladder", kern: true, cardKind: "Theory", tracked: true, trackedReason: "rank", dialsAdoptedAt: at(T - 30), depth: 1 });
    const core = await f.row({ unitKind: "core", unitId: sd.id, conceptId: sd.id, ...reviewed(T - 4, T + 45, 8) });
    const x = await f.exam(T + 30); // far: windows wait until it is 21 days away
    const quiet = async (label: string, now: Date, staleOnly = true) => {
      watch = f.userId;
      counted.reads = counted.writes = 0;
      const res = await S.recomputeUserWindows(f.userId, now, { staleOnly });
      watch = "";
      check(`${label}: no module, no memory-row read, no write`, res.modules.length === 0 && counted.reads === 0 && counted.writes === 0, { res, counted });
    };
    await quiet("a far exam only (staleOnly)", at(T));
    await quiet("a far exam only (full: nothing near either)", at(T), false);
    const entered = await S.recomputeUserWindows(f.userId, at(T + 9), { staleOnly: true });
    check("the exam comes within 21 days: stale (its rows are planned for no exam yet) → re-planned", entered.modules.join() === "3|Statistik II" && (await mem(u.id)).examId === x.id
      && (await mem(core.id)).examId === x.id, entered);
    await quiet("the same day again (no profile, rows planned)", at(T + 9, 15));
    const fresh = await f.row(reviewed(T + 8, T + 12));
    const arrived = await S.recomputeUserWindows(f.userId, at(T + 9, 16), { staleOnly: true });
    check("a new unit arrives: stale → re-planned, the new row planned for the exam", arrived.modules.length === 1 && (await mem(fresh.id)).examId === x.id, arrived);
    await prisma.conceptModuleProfile.create({ data: { userId: f.userId, ...MOD, teil: 0, examId: x.id } });
    const linked = await S.recomputeUserWindows(f.userId, at(T + 9, 17), { staleOnly: true });
    const stamp = (await prisma.conceptModuleProfile.findFirstOrThrow({ where: { userId: f.userId } })).windowPlannedFor;
    check("a profile links the near exam: unstamped → re-planned and stamped", linked.modules.length === 1 && stamp === `${x.id}#${T + 30}`, [linked.modules, stamp]);
    await quiet("near, stamped, planned", at(T + 9, 18));
    const passed = await S.recomputeUserWindows(f.userId, at(T + 31), { staleOnly: true });
    check("the exam passed: stale → re-planned, the rows planned for no exam", passed.modules.length === 1 && (await mem(u.id)).examId === null && (await mem(fresh.id)).examId === null, passed);
    await quiet("after the exam", at(T + 31, 15));
  }

  console.log("§5 the daily re-plan (SK12-04)");
  {
    const E = T + 23, D0 = E - 15; // a Tuesday; the next study day is a Wednesday
    const g = await world("gerd");
    const x = await g.exam(E);
    await prisma.conceptModuleProfile.create({ data: { userId: g.userId, ...MOD, teil: 0, examId: x.id } });
    const u = await g.row(reviewed(T - 1, D0, 6)); // due on D0: a natural review before the window, no refresh
    const first = await S.realignDials(g.userId, at(D0));
    check("D0's first realign is a full re-plan: the module planned and stamped, no refresh for a unit due today", first.windows.modules.length === 1 && (await mem(u.id)).windowDay === null
      && (await mem(u.id)).examId === x.id, first.windows);
    // the attempt writer's review on D0 (E−15): ladder E+5, no window placed (it places none)
    await prisma.conceptMemory.update({ where: { id: u.id }, data: { lastReviewAt: at(D0, 11), stability: 10, reps: 4, ladderDueDate: date(E + 5), nextReviewDate: date(E + 5), version: { increment: 1 } } });
    const second = await S.realignDials(g.userId, at(D0, 15));
    check("a second realign on D0 is staleOnly: nothing stale, no refresh yet", second.windows.modules.length === 0 && (await mem(u.id)).windowDay === null
      && ms((await mem(u.id)).nextReviewDate) === ms(date(E + 5)), second.windows);
    const next = await S.realignDials(g.userId, at(D0 + 1));
    const n = await mem(u.id);
    check("the next study day's first realign places its refresh (Tuesday E−8, the roomiest day from E−10)", next.windows.modules.length === 1 && dd(n.windowDay) === E - 8
      && ms(n.nextReviewDate) === ms(date(E - 8)) && ms(n.ladderDueDate) === ms(date(E + 5)), [dd(n.windowDay), next.windows]);
  }

  console.log("§6 a ladder or ungranted account: the twin returns 0 and writes nothing; a failed twin; the exams route's text");
  {
    // the route's twin (`src/app/api/exams/route.ts › safeRecomputeDials`, text-pinned below) with its try/catch
    const twin = async (userId: string, days: number[], now: Date) => {
      try {
        return (await accessForUser(userId)).conceptEngine !== "team" ? 0 : await S.recomputeExamDials(userId, days, now);
      } catch {
        S.realignInFull(userId);
        return 0;
      }
    };
    const r = await world("rosa", { conceptEngine: "ladder" });
    const ungranted = await world("ugo", { conceptsOverride: false });
    for (const w of [r, ungranted]) await w.row(reviewed(T - 3, T + 17));
    const [rx, ux] = [await r.exam(T + 14), await ungranted.exam(T + 14)];
    const [rBefore, uBefore] = [await dump(r.userId), await dump(ungranted.userId)];
    check("engine ladder → 0, every memory column unchanged", (await twin(r.userId, [T + 14], at(T))) === 0 && (await dump(r.userId)) === rBefore);
    check("engine team without the grant → 0, unchanged", (await twin(ungranted.userId, [T + 14], at(T))) === 0 && (await dump(ungranted.userId)) === uBefore);
    check("…and no mock for either", (await prisma.conceptMock.count({ where: { examId: { in: [rx.id, ux.id] } } })) === 0);
    const t = await world("tea");
    await t.row(reviewed(T - 3, T + 17));
    await t.exam(T + 14);
    check("a granted team account → the re-plan runs (1 moved)", (await twin(t.userId, [T + 14], at(T))) === 1);
    // a twin whose re-plan throws: its catch clears this process's realign memo, so the next deck read the same day masks
    const failed = async (tag: string, catcher: typeof twin) => {
      const f = await world(tag);
      const E = T + 40;
      const due = await f.row(reviewed(T - 3, E, 40)); // due on the coming exam day
      await S.realignDials(f.userId, at(T));           // this process's first read of his study day: nothing to mask yet
      await f.exam(E);
      failNext = f.userId;                              // the twin's first memory read throws
      const res = await catcher(f.userId, [E], at(T, 11));
      const before = dd((await mem(due.id)).nextReviewDate);
      await S.realignDials(f.userId, at(T, 12));
      return { res, thrown: failNext === "", before, after: dd((await mem(due.id)).nextReviewDate) };
    };
    const healed = await failed("finja", twin);
    check("a twin that throws answers 0 and masks nothing; the next deck read the same study day re-plans in full: masked to the study day before",
      healed.res === 0 && healed.thrown && healed.before === T + 40 && healed.after === T + 39, healed);
    const partial = await failed("falk", async (userId, days, now) => { try { return await S.recomputeExamDials(userId, days, now); } catch { return 0; } });
    check("counter-case: a catch that swallows the failure without realignInFull leaves the next read of that day partial — still due on the exam day",
      partial.thrown && partial.after === T + 40, partial);

    const route = fs.readFileSync(new URL("../src/app/api/exams/route.ts", import.meta.url), "utf8");
    const twinBody = /async function safeRecomputeDials\(userId: string, examDays: number\[\]\): Promise<number> \{([\s\S]*?)\n\}/.exec(route)?.[1] ?? "";
    const twinPin = /try \{\s*if \(\(await accessForUser\(userId\)\)\.conceptEngine !== "team"\) return 0;\s*return await recomputeExamDials\(userId, examDays, new Date\(\)\);\s*\} catch \(err\) \{\s*console\.error\([^;]*\);\s*realignInFull\(userId\);\s*return 0;\s*\}\s*$/;
    check("the twin: its own try/catch, the engine gate (team only) before the re-plan; a failure logged, realignInFull(userId), then 0 (COR-R2-05)",
      twinPin.test(twinBody), twinBody);
    check("…counter-case: the pin fails on a catch without the realignInFull call", !twinPin.test(twinBody.replace(/\s*realignInFull\(userId\);/, "")));
    const action = (days: string, json: string) => new RegExp(
      `const concepts = await safeRecomputeConcepts\\([^)]*\\);\\s*const dials = await safeRecomputeDials\\(userId, \\[${days}\\]\\);\\s*return NextResponse\\.json\\(\\{ ${json}, \\.\\.\\.conceptsPart\\(concepts\\), \\.\\.\\.dialsPart\\(dials\\) \\}\\);`).test(route);
    check("create: the twin after safeRecomputeConcepts with the new exam day", action("berlinDayNumber\\(exam\\.date\\)", "exam"));
    check("update: with the old and the new day", action("berlinDayNumber\\(existing\\.date\\), berlinDayNumber\\(exam\\.date\\)", "exam"));
    check("delete: with the old day", action("berlinDayNumber\\(existing\\.date\\)", "deleted: existing\\.id"));
    check("dialsRescheduled joins only when > 0; v1's recompute is gone (removed 2026-11-29)", route.includes("const dialsPart = (n: number) => (n > 0 ? { dialsRescheduled: n } : {});")
      && !route.includes("safeRecompute(") && (route.match(/safeRecomputeDials\(/g) ?? []).length === 4);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
