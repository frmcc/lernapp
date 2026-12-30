// @suite conceptexamdb
/**
 * Konzept-Lernen team engine P12 — the exam layer's date writer: review fixes on a database (`concept-dial-schedule.ts`,
 * `concept-profile-store.ts`, `concept-plan-queries.ts › examRows`), run with `npm run test:conceptexamdb`. A throwaway
 * SQLite through `prisma db push` and an extended Prisma client whose hooks let another writer win a compare-and-set; no
 * dotenv, no Turso, no model call; statistics only (root rule 12). Each pin with its counter-case:
 *   §1 an off adopted core: a second re-plan the same day writes nothing, the refresh days stay (P12-COR-02);
 *   §2 a weekday off is a study day in exam time: an exam delete masks those days again, a create gives them back, both to
 *      the ladder instant (P12-DS-01);
 *   §3 the deck heal's first realign of a study day re-derives the mask (an exam made under engine ladder), a second does
 *      not, `realignInFull` (a failed exams-route twin) makes the next one full (P12-DS-01, P12-COR-05);
 *   §4 a demoted row's placed sweep day: no mask and no exam edit re-derives it (TQ-4);
 *   §5 compare-and-set misses: the window writer keeps another writer's `windowDoneAt` and leaves a row muted or demoted
 *      meanwhile untouched, the budget keeps another tab's week (TQ-1, RR1-TQ-05);
 *   §6 a debt row's `updatedAt` (the day view's demotion time) and a retired or stale item's survive a module-code rename,
 *      the debt row's a near exam's re-plan too (P12-SPEC-03, P12-DS-02, DS2-02; on the wall clock, which Prisma stamps);
 *   §7 an arrived sweep day of the range — E−11 included — is no missed sweep before the exam day, on it it is (P12-COR-06,
 *      COR-R2-02);
 *   §8 deleting the earlier of two exams snaps a unit due on the later exam's eve, outside the deleted exam's band (P12-DS-01's
 *      upper bound, COR-R2-05).
 */
// SECTIONS (grep "  // §"): §1 off cores · §2 exam time · §3 the deck heal · §4 sweep rows · §5 races · §6 updatedAt · §7 sweepsMissed ·
//   §8 standing exams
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
/** Hook switches: run `race.memory` before the next window write (a memory update carrying `windowDay`), `race.budget` before
 *  the next settings compare-and-set — each once, as another writer that lands first. */
const race: { memory: (() => Promise<unknown>) | null; budget: (() => Promise<unknown>) | null } = { memory: null, budget: null };

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "concept-exam-db-6-test-"));
  const dbUrl = `file:${path.join(dir, "exam6.db")}`;
  try {
    execFileSync(path.join("node_modules", ".bin", "prisma"), ["db", "push", `--url=${dbUrl}`], { stdio: "pipe" });
    process.env.DATABASE_URL = dbUrl; // before the first import: src/lib/db.ts takes the client below
    for (const k of ["TURSO_DATABASE_URL", "TURSO_AUTH_TOKEN", "CONCEPT_TEAM_FAKE_FILE"]) delete process.env[k];
    const { PrismaClient } = await import("@prisma/client");
    const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
    (globalThis as { prisma?: unknown }).prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: dbUrl }) }).$extends({
      query: {
        conceptMemory: {
          async updateMany({ args, query }) {
            if (race.memory && "windowDay" in (args.data as object)) { const r = race.memory; race.memory = null; await r(); }
            return query(args);
          },
        },
        appConfig: {
          async updateMany({ args, query }) {
            if (race.budget) { const r = race.budget; race.budget = null; await r(); }
            return query(args);
          },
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
  console.log("\nconceptexamdb (tests/test-concept-exam-db-6.ts): all checks passed");
}

async function run() {
  const { prisma } = await import("../src/lib/db");
  const S = await import("../src/lib/concepts/concept-dial-schedule");
  const { renameModuleCode, saveBudget } = await import("../src/lib/concepts/concept-profile-store");
  const { fetchDayPlan } = await import("../src/lib/concepts/concept-plan-queries");
  const { dayOfIso, isoOfDay } = await import("../src/lib/concepts/concept-calendar");
  const { berlinDateOfDay, berlinDayNumber, studyDayNumber } = await import("../src/lib/concepts/concept-days");

  const T = dayOfIso("2026-11-02"); // a Monday in the lecture period
  const WEEK = [60, 120, 60, 60, 60, 45, 0];
  const M5 = { semester: 3, subjectMain: "Statistik II", moduleCode: "M5" }, M9 = { semester: 3, subjectMain: "Statistik V", moduleCode: "M9" };
  type Mod = typeof M5;
  const at = (day: number, hour = 10, min = 0) => new Date(berlinDateOfDay(day).getTime() + hour * HOUR + min * 60_000);
  const date = (day: number) => berlinDateOfDay(day);
  const dd = (d: Date | null | undefined) => (d ? berlinDayNumber(d) : null);
  const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
  let seq = 0;

  /** One team account (`week`, no off day) with lectures per module held 20 days before `lectureDay`'s base. */
  async function world(tag: string, week: number[] = WEEK, lectureDay = T - 20) {
    const userId = (await prisma.user.create({ data: { email: `${tag}@example.test` } })).id;
    await prisma.appConfig.create({ data: { userId, conceptsOverride: true, conceptEngine: "team", conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: week, offDays: [] }) } });
    const lectures = new Map<string, { id: string; concept: string }>();
    const lectureOf = async (mod: Mod) => {
      const hit = lectures.get(mod.subjectMain);
      if (hit) return hit;
      const l = await prisma.conceptLecture.create({ data: { userId, uploadId: `up-${tag}-${++seq}`, ...mod, title: "Streuungsmaße", lane: "team", createdAt: at(lectureDay) } });
      const c = await prisma.concept.create({ data: { userId, lectureId: l.id, ...mod, handle: `K${++seq}`, name: "Varianz", rank: "A", card: "{}", lane: "team", cardKind: "Definition" } });
      const v = { id: l.id, concept: c.id };
      lectures.set(mod.subjectMain, v);
      return v;
    };
    /** A memory row of `mod` (default: a T1 fact in review). */
    const row = async (data: Record<string, unknown>, mod: Mod = M5) => {
      const l = await lectureOf(mod);
      return prisma.conceptMemory.create({ data: { userId, conceptId: l.concept, lectureId: l.id, ...mod, unitKind: "fact", unitId: `f${String(++seq).padStart(3, "0")}`, tier: "T1", phase: "review", ...data } });
    };
    const exam = (day: number, mod: Mod = M5) => prisma.exam.create({ data: { userId, semester: mod.semester, subjectMain: mod.subjectMain, label: "Klausur", date: date(day) } });
    return { userId, row, exam, lectureOf };
  }
  /** A reviewed unit: last review on `last`, ladder (and due day) on `ladder` (an instant, or a day's start), stability `s`. */
  const reviewed = (last: number, ladder: number | Date, s = 10) => {
    const due = typeof ladder === "number" ? date(ladder) : ladder;
    return { stability: s, reps: 3, lastReviewAt: at(last), lastForm: "reverse", lastCorrect: true, ladderDueDate: due, nextReviewDate: due };
  };
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
  const windowDays = async (ids: string[]) => (await prisma.conceptMemory.findMany({ where: { id: { in: ids } }, orderBy: { id: "asc" } })).map((r) => dd(r.windowDay));

  // §1 off cores
  console.log("§1 an off adopted core: the re-plan stays idempotent (P12-COR-02)");
  {
    const tight = [5, 10, 5, 5, 5, 5, 0];
    const replans = async (tag: string, offCore: boolean) => {
      const w = await world(tag, tight);
      if (offCore) {
        // an adopted ladder core he muted (its core row, P13 review DS-01), in another subject: no row of the re-planned module
        const other = await w.lectureOf({ semester: 3, subjectMain: "Methodenlehre", moduleCode: "M1" });
        const c = await prisma.concept.create({ data: { userId: w.userId, lectureId: other.id, semester: 3, subjectMain: "Methodenlehre", moduleCode: "M1", handle: `K${++seq}`,
          name: "Stichprobe", rank: "A", card: "{}", lane: "ladder", kern: true, dialsAdoptedAt: at(T - 5), tracked: true, trackedReason: "rank", cardKind: "Definition" } });
        await prisma.conceptMemory.create({ data: { userId: w.userId, conceptId: c.id, lectureId: other.id, semester: 3, subjectMain: "Methodenlehre", moduleCode: "M1",
          unitKind: "core", unitId: c.id, tier: "T1", phase: "review", muted: true, ...reviewed(T - 3, T + 12), windowDay: date(T + 6) } });
      }
      const ids = [];
      for (let i = 0; i < 4; i++) ids.push((await w.row(reviewed(T - 3, T + 17))).id);
      await w.exam(T + 14);
      await S.recomputeExamDials(w.userId, [T + 14], at(T));
      const first = await windowDays(ids);
      const second = await S.recomputeUserWindows(w.userId, at(T, 12));
      const after2 = await windowDays(ids);
      const third = await S.recomputeUserWindows(w.userId, at(T, 14));
      return { first, second, after2, third, after3: await windowDays(ids) };
    };
    const plain = await replans("plain", false), off = await replans("offcore", true);
    check("without an off core: refreshes placed once, a second and third re-plan move nothing", plain.first.every((d) => d !== null) && plain.second.rescheduled === 0
      && plain.third.rescheduled === 0 && JSON.stringify(plain.after3) === JSON.stringify(plain.first), plain);
    check("with a muted adopted core elsewhere: the same days, no move on the second or third re-plan (its own refreshes are no load)",
      JSON.stringify(off.first) === JSON.stringify(plain.first) && off.second.rescheduled === 0 && off.third.rescheduled === 0 && off.second.unplaced === 0
        && JSON.stringify(off.after2) === JSON.stringify(off.first) && JSON.stringify(off.after3) === JSON.stringify(off.first), off);
  }

  // §2 exam time
  console.log("§2 exam time makes a weekday off a study day: delete and create re-derive it (P12-DS-01)");
  {
    const T2 = dayOfIso("2027-01-25"); // a Monday before lectureEnd (04.02.2027)
    const E = dayOfIso("2027-02-26");  // a Friday, 32 days ahead: exam time 05.02 … 26.02
    const sundays = ["2027-02-07", "2027-02-14", "2027-02-21"].map(dayOfIso);
    const SIX = [120, 120, 120, 120, 120, 120, 0];
    const sundayRows = async (w: Awaited<ReturnType<typeof world>>) => {
      const out = [];
      for (const mod of [M5, M9]) for (const s of sundays) out.push({ id: (await w.row(reviewed(T2 - 3, at(s, 15, 30), 30), mod)).id, sunday: s });
      return out;
    };
    const a = await world("anna", SIX, T2 - 40);
    const rows = await sundayRows(a);
    const x = await a.exam(E);
    await S.recomputeMaskedDates(a.userId, T2 + 1, E + 1, at(T2));
    const due = async () => Promise.all(rows.map(async (r) => ms((await mem(r.id)).nextReviewDate)));
    check("the exam set: every Sunday of exam time is a study day, each row due on its 15:30 ladder instant",
      JSON.stringify(await due()) === JSON.stringify(rows.map((r) => ms(at(r.sunday, 15, 30)))));
    await prisma.exam.delete({ where: { id: x.id } });
    const moved = await S.recomputeExamDials(a.userId, [E], at(T2));
    const afterDelete = await Promise.all(rows.map(async (r) => mem(r.id)));
    check("deleted: the Sundays are off again — all six rows (both modules) due on the Saturday before, the ladder untouched",
      moved >= 6 && afterDelete.every((m, i) => dd(m.nextReviewDate) === rows[i].sunday - 1 && ms(m.ladderDueDate) === ms(at(rows[i].sunday, 15, 30))), [moved, afterDelete.map((m) => dd(m.nextReviewDate))]);
    await a.exam(E);
    const back = await S.recomputeExamDials(a.userId, [E], at(T2));
    check("created again: the rows back on their Sunday 15:30 ladder instants, byte for byte", back >= 6 && JSON.stringify(await due()) === JSON.stringify(rows.map((r) => ms(at(r.sunday, 15, 30)))), back);
  }

  // §3 the deck heal
  console.log("§3 the first realign of a study day re-derives the mask; realignInFull makes the next one full (P12-DS-01, P12-COR-05)");
  {
    const E = T + 40; // Saturday 12.12.2026
    const r = await world("rita");
    const other = await r.row(reviewed(T - 3, at(E, 13, 5), 40), M9); // another module's unit due on the coming exam day
    await r.row(reviewed(T - 3, T + 60, 40));
    await S.realignDials(r.userId, at(T));
    const x = await r.exam(E); // made under engine ladder: no twin ran
    await S.realignDials(r.userId, at(T, 15));
    check("a second realign the same study day re-derives no mask: still due on the exam day", ms((await mem(other.id)).nextReviewDate) === ms(at(E, 13, 5)));
    S.realignInFull(r.userId);
    await S.realignDials(r.userId, at(T, 16));
    const masked = await mem(other.id);
    check("after realignInFull (a failed twin) the next realign masks it to the study day before; the ladder untouched", dd(masked.nextReviewDate) === E - 1
      && ms(masked.ladderDueDate) === ms(at(E, 13, 5)), dd(masked.nextReviewDate));
    await prisma.exam.delete({ where: { id: x.id } });
    await S.realignDials(r.userId, at(T, 17));
    check("the exam deleted the same day: no full realign yet, still masked", dd((await mem(other.id)).nextReviewDate) === E - 1);
    await S.realignDials(r.userId, at(T + 1));
    check("the next study day's first realign restores the 13:05 ladder instant byte for byte", ms((await mem(other.id)).nextReviewDate) === ms(at(E, 13, 5)));
  }

  // §4 sweep rows
  console.log("§4 a demoted row's placed sweep day: no mask, no exam edit re-derives it (TQ-4)");
  {
    const E = T + 15;
    const s = await world("sina");
    const sweep = await s.row({ tier: "T2", sweepOnly: true, stability: 5, reps: 2, lastReviewAt: at(T - 40), ladderDueDate: date(T - 25) });
    await s.exam(E);
    await S.recomputeUserWindows(s.userId, at(T));
    const placed = await mem(sweep.id);
    const S0 = dd(placed.nextReviewDate) as number;
    check("the setup: its sweep day placed in [E−21, E−11] from tomorrow", S0 >= T + 1 && S0 <= E - 11 && placed.sweepOnly, S0);
    const beside = await s.row(reviewed(T - 3, S0)); // a non-sweep row due the same day
    await prisma.appConfig.update({ where: { userId: s.userId }, data: { conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: WEEK, offDays: [isoOfDay(S0)] }) } });
    const masked = await S.recomputeMaskedDates(s.userId, S0 - 1, S0 + 1, at(T));
    const [sw, bs] = [await mem(sweep.id), await mem(beside.id)];
    check("a day off on it: the mask moves the non-sweep row (counter-case), the sweep row keeps both dates and its updatedAt", masked === 1 && dd(bs.nextReviewDate) === S0 - 1
      && ms(sw.nextReviewDate) === ms(placed.nextReviewDate) && ms(sw.ladderDueDate) === ms(date(T - 25)) && ms(sw.updatedAt) === ms(placed.updatedAt), [masked, dd(bs.nextReviewDate), dd(sw.nextReviewDate)]);
    await prisma.appConfig.update({ where: { userId: s.userId }, data: { conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: WEEK, offDays: [] }) } });
    await s.exam(S0 + 1, M9); // another module's exam the day after: its mask band covers the sweep day
    await S.recomputeExamDials(s.userId, [S0 + 1], at(T));
    const sw2 = await mem(sweep.id);
    check("an exam edit whose mask band covers it: both dates byte-identical", ms(sw2.nextReviewDate) === ms(placed.nextReviewDate) && ms(sw2.ladderDueDate) === ms(date(T - 25)),
      [dd(sw2.nextReviewDate), S0]);
  }

  // §5 races
  console.log("§5 compare-and-set misses keep the other writer's change (TQ-1)");
  {
    const w = await world("wanda");
    const u = await w.row(reviewed(T - 3, T + 17));
    await w.exam(T + 14);
    race.memory = () => prisma.conceptMemory.update({ where: { id: u.id }, data: { windowDoneAt: at(T, 8), version: { increment: 1 } } });
    await S.recomputeUserWindows(w.userId, at(T));
    const m = await mem(u.id);
    check("the window write loses to an attempt writer's consumption: windowDoneAt kept, the day derived from the stored row (window consumed → the ladder), ladder untouched",
      race.memory === null && ms(m.windowDoneAt) === ms(at(T, 8)) && m.windowDay !== null && ms(m.nextReviewDate) === ms(date(T + 17)) && ms(m.ladderDueDate) === ms(date(T + 17)),
      [m.windowDoneAt, dd(m.windowDay), dd(m.nextReviewDate)]);
    const c = await world("carl");
    const cu = await c.row(reviewed(T - 3, T + 17));
    await c.exam(T + 14);
    await S.recomputeUserWindows(c.userId, at(T));
    const cm = await mem(cu.id);
    check("counter-case: without the race the refresh day is the due day", cm.windowDoneAt === null && cm.windowDay !== null && ms(cm.nextReviewDate) === ms(cm.windowDay), dd(cm.nextReviewDate));
    for (const change of [{ muted: true }, { sweepOnly: true }]) {
      const z = await world(`zora-${Object.keys(change)[0]}`);
      const zu = await z.row(reviewed(T - 3, T + 17));
      await z.exam(T + 14);
      const raced: { row: Awaited<ReturnType<typeof mem>> | null } = { row: null };
      race.memory = async () => { raced.row = await prisma.conceptMemory.update({ where: { id: zu.id }, data: { ...change, version: { increment: 1 } } }); };
      await S.recomputeUserWindows(z.userId, at(T));
      const zm = await mem(zu.id);
      check(`a row ${"muted" in change ? "muted" : "demoted to sweep-only"} before the window write lands: left to the next re-plan — no window, no exam, its due day, updatedAt and version as the other writer left them`,
        race.memory === null && !!raced.row && zm.windowDay === null && zm.examId === null && ms(zm.nextReviewDate) === ms(date(T + 17)) && ms(zm.updatedAt) === ms(raced.row.updatedAt)
          && zm.version === raced.row.version, [dd(zm.windowDay), zm.examId, dd(zm.nextReviewDate), zm.version]);
    }

    const b = await world("berta");
    const tab = [60, 90, 60, 60, 60, 45, 0];
    race.budget = () => prisma.appConfig.update({ where: { userId: b.userId }, data: { conceptCalendar: JSON.stringify({ v: 1, weekdayMinutes: tab, offDays: [] }) } });
    await saveBudget(b.userId, { offToday: true }, at(T));
    const cal = JSON.parse((await prisma.appConfig.findUniqueOrThrow({ where: { userId: b.userId } })).conceptCalendar ?? "{}") as { weekdayMinutes?: number[]; offDays?: string[] };
    check("the budget's write loses to another tab's week: both changes stored (Tuesday 90 and today off)", race.budget === null
      && JSON.stringify(cal.weekdayMinutes) === JSON.stringify(tab) && (cal.offDays ?? []).includes(isoOfDay(T)), cal);
  }

  // §6 updatedAt
  console.log("§6 a debt row's demotion time survives a rename and a near exam (P12-SPEC-03, P12-DS-02)");
  {
    const NOW = new Date(), WT = studyDayNumber(NOW); // the wall clock: Prisma stamps updatedAt with it
    const v = await world("sven", WEEK, WT - 40);
    const OLD = { semester: 3, subjectMain: "Statistik II", moduleCode: "S:statistik-ii" };
    const debt: string[] = [];
    for (let i = 0; i < 12; i++) {
      debt.push((await v.row({ tier: "T2", sweepOnly: true, stability: 5, reps: 2, lastReviewAt: at(WT - 35), ladderDueDate: at(WT - 25), nextReviewDate: null }, OLD)).id);
    }
    const live = await v.row(reviewed(WT - 3, WT + 30), OLD);
    const lec = await v.lectureOf(OLD);
    const item = (status: string) => prisma.conceptItem.create({ data: { userId: v.userId, ...OLD, lectureId: lec.id, conceptId: lec.concept, family: "reverse_cue", lane: "breadth",
      text: `Wie heißt das Streuungsmaß? (${status})`, secret: "{}", status, dedupeKey: `q:sven:${status}` } });
    const [retired, stale, liveItem] = [await item("retired"), await item("stale"), await item("live")];
    const demoted = at(WT - 30);
    await prisma.conceptMemory.updateMany({ where: { userId: v.userId }, data: { updatedAt: demoted } });
    await prisma.conceptItem.updateMany({ where: { userId: v.userId }, data: { updatedAt: demoted } }); // rejected and gone stale a month ago
    const recent = async () => (await fetchDayPlan(v.userId, NOW)).view?.demotedRecent;
    const stamps = async () => (await prisma.conceptMemory.findMany({ where: { id: { in: debt } } })).map((r) => ms(r.updatedAt));
    check("the setup: twelve T2 rows demoted 30 days ago, none recent", JSON.stringify(await recent()) === JSON.stringify({ t1: 0, t2: 0 }));
    const moved = await renameModuleCode(v.userId, "S:statistik-ii", "M5");
    check("a module-code rename moves all 13 rows; the debt rows keep their updatedAt, the footer still reads none recent",
      moved.memory === 13 && (await stamps()).every((t) => t === ms(demoted)) && JSON.stringify(await recent()) === JSON.stringify({ t1: 0, t2: 0 }), [moved.memory, await recent()]);
    check("…counter-case: the live row's updatedAt moves with the rename", ms((await mem(live.id)).updatedAt)! > ms(demoted)!);
    const items = await Promise.all([retired, stale, liveItem].map((i) => prisma.conceptItem.findUniqueOrThrow({ where: { id: i.id } })));
    check("the retired and the stale item move to M5 with their updatedAt (the rejection and staleness order, DS2-02); the live item's moves (counter-case)",
      moved.item === 3 && items.every((i) => i.moduleCode === "M5") && ms(items[0].updatedAt) === ms(demoted) && ms(items[1].updatedAt) === ms(demoted) && ms(items[2].updatedAt)! > ms(demoted)!,
      [moved.item, items.map((i) => [i.status, i.moduleCode, ms(i.updatedAt) === ms(demoted)])]);
    await v.exam(WT + 13, M5);
    await S.recomputeExamDials(v.userId, [WT + 13], NOW);
    const after = await prisma.conceptMemory.findMany({ where: { id: { in: debt } } });
    check("an exam 13 days ahead: sweep days placed or missed and the exam stamped — every debt row keeps its updatedAt, none counts as demoted this week",
      after.every((r) => r.examId !== null && ms(r.updatedAt) === ms(demoted)) && after.some((r) => r.nextReviewDate !== null)
        && JSON.stringify(await recent()) === JSON.stringify({ t1: 0, t2: 0 }), [after.map((r) => [r.examId !== null, dd(r.nextReviewDate)]), await recent()]);
  }

  // §7 sweepsMissed
  console.log("§7 an arrived sweep day of the range is no missed sweep (P12-COR-06)");
  {
    const E = T + 15; // the sweep range [E−21, E−11] = [T−6, T+4]
    const p = await world("paul");
    const x = await p.exam(E);
    const SWEEP = { tier: "T2", sweepOnly: true, phase: "review", stability: 5, reps: 2, lastReviewAt: at(T - 40), ladderDueDate: date(T - 30) };
    await p.row({ ...SWEEP, examId: x.id, nextReviewDate: date(T - 1) });  // its sweep day arrived yesterday: still due, kept
    await p.row({ ...SWEEP, examId: x.id, nextReviewDate: date(T + 2) });  // a sweep day ahead
    await p.row(SWEEP);                                                     // no sweep day: missed
    await p.row({ ...SWEEP, examId: x.id, nextReviewDate: date(T - 8) });  // a day before the range: missed
    await p.row({ ...SWEEP, examId: x.id, nextReviewDate: date(E - 11) }); // the range's last day
    const missed = async (day: number) => (await fetchDayPlan(p.userId, at(day))).view?.exams.find((e) => e.examId === x.id)?.sweepsMissed;
    const now = await missed(T);
    check("sweepsMissed counts the row with no day and the one before the range, not the arrived, the coming or the E−11 sweep day", now === 2, now);
    const [eve, onE] = [await missed(E - 1), await missed(E)];
    check("the exam's eve: the three days of the range arrived and still due — still 2; on the exam day no sweep can be done: all 5 missed (COR-R2-02)",
      eve === 2 && onE === 5, [eve, onE]);
  }

  // §8 standing exams
  console.log("§8 deleting the earlier of two exams snaps a unit due on the later exam's eve (COR-R2-05)");
  {
    const eveOf = async (tag: string, del: boolean) => {
      const u = await world(tag);
      const x1 = await u.exam(T + 4);
      await u.exam(T + 25);
      const unit = await u.row(reviewed(T - 3, T + 24, 200)); // strong: with E1 ahead no snap, due on its ladder day (E2's eve)
      if (del) await prisma.exam.delete({ where: { id: x1.id } });
      await S.recomputeExamDials(u.userId, [T + 4], at(T));
      return mem(unit.id);
    };
    const gone = await eveOf("ulla", true), kept = await eveOf("uwe", false);
    check("E1 deleted: E2 is its next exam, so the snap moves it to E2 + 1, though E2's eve lies outside E1's band; the ladder untouched",
      dd(gone.nextReviewDate) === T + 26 && ms(gone.ladderDueDate) === ms(date(T + 24)), dd(gone.nextReviewDate));
    check("counter-case: E1 standing (an edit of it), the unit stays due on its ladder day", dd(kept.nextReviewDate) === T + 24 && ms(kept.ladderDueDate) === ms(date(T + 24)),
      dd(kept.nextReviewDate));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
