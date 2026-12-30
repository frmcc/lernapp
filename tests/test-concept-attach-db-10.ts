// @suite conceptattachdb
/**
 * The attachment focus on the database, part 10 — the exam's recognition days as the view says them (second review S3,
 * 2026-10-28), run with `npm run test:conceptattachdb`; beside tests/test-concept-attach-db-4.ts §10e (C9, L15), split off at
 * its size cap. A throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call; statistics only (root rule 12).
 *   §10f `concept-attach-queries.ts › examOf` decides from the study days of [max(E − 21, tomorrow), E − 11], the planner
 *        untouched: on E − 11 with the background's sweep placed on today (the planner still serves it) `late` — the summary
 *        says „keine neue Erkennungsrunde“ then, never that no review comes (its copy: tests/test-concept-attach-view.ts §2);
 *        a window of only 0-minute days `late` too (no dates, no capacity), `placeSweeps` placing nothing either; on E − 15
 *        with Saturday and Sunday off the days start on E − 12, the first study day, the very day `placeSweeps` puts the
 *        sweep on.
 *   §10g (second review repair) the days start on E − 20: a night places sweeps only once it sees the exam (E − 21 on,
 *        `concept-dial-stale.ts › plannedExam`), from the day after — so an exam weeks away names the first day the night
 *        really puts the sweep on and counts no day before it; on the exam day itself the view is `late` with `noExam` false
 *        — the summary's „keine neue Erkennungsrunde mehr“, never „Ohne Klausurtermin …“ (that copy in DE and EN:
 *        tests/test-concept-attach-view.ts §2, „C9 / S3“).
 *   §10h (owner, 2026-11-05) a split upload: `attachView` of each of its three topics names all three, oldest first, and
 *        shows the one file attached to the upload; a sheet with the same upload id and another upload's lecture never.
 */
import { MOD, check, failures, mappingJson, openDb, world } from "./concept-attach-db-harness";

const js = (x: unknown) => JSON.stringify(x);
/** Mon..Fri 120 minutes, Saturday and Sunday off. */
const NO_WEEKEND = JSON.stringify({ v: 1, weekdayMinutes: [120, 120, 120, 120, 120, 0, 0] });

async function main() {
  const db = await openDb("concept-attach-db-10");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-10.ts: the recognition days as the view says them): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  const { attachView } = await import("../src/lib/concepts/concept-attach-queries");
  const { applyFocus } = await import("../src/lib/concepts/concept-focus-store");
  const { recomputeUserWindows } = await import("../src/lib/concepts/concept-dial-schedule");
  const { loadPlanData } = await import("../src/lib/concepts/concept-plan-load");
  const { planInputFor } = await import("../src/lib/concepts/concept-plan-candidates");
  const { yyyymmddOfDay } = await import("../src/lib/concepts/concept-days");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const iso = (day: number) => yyyymmddOfDay(day).replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");

  /** A lecture a month back: „Skalenniveaus“ asked by the Kontrollfragen, „Dezile“ not (its T2 row goes to the background). */
  const setup = async (tag: string, calendar: string | null) => {
    const w = await world(prisma, tag);
    if (calendar) await prisma.appConfig.update({ where: { userId: w.userId }, data: { conceptCalendar: calendar } });
    const L1 = await w.lecture(w.T - 30, "Lagemaße");
    await prisma.conceptLecture.update({ where: { id: L1.id }, data: { buildState: "ready" } });
    const A = await w.concept(L1.id, "Skalenniveaus"), B = await w.concept(L1.id, "Dezile");
    const fA = await w.fact(A, "T2"), fB = await w.fact(B, "T2");
    const spaced = { tier: "T2", stability: 6, reps: 3, lastReviewAt: w.at(w.T - 25), ladderDueDate: w.date(w.T + 9), nextReviewDate: w.date(w.T + 9) };
    await w.row(A, fA.id, spaced);
    const rB = await w.row(B, fB.id, spaced);
    await w.attach(L1.uploadId, mappingJson([L1.uploadId], [{ units: [A.id] }]));
    /** The focus on and the night's windows at `day`; B's row after it. */
    const on = async (day: number) => {
      await applyFocus(w.userId, MOD, w.at(day));
      await recomputeUserWindows(w.userId, w.at(day));
      return prisma.conceptMemory.findUniqueOrThrow({ where: { id: rB.id } });
    };
    const view = (day: number) => attachView(w.userId, L1.id, { uniPortal: false, now: w.at(day, 9) });
    return { ...w, L1, fB, on, view };
  };

  console.log("§10f the recognition days from the study days (`examOf`), the planner untouched");
  {
    // E − 11 = T (a Monday): the night of T − 1 places the background's sweep on T, the one day [max(E − 21, T), E − 11] holds
    const w = await setup("e11", null);
    await w.exam(w.T + 11);
    const b = await w.on(w.T - 1);
    const v = await w.view(w.T);
    const D = await loadPlanData(w.userId, w.at(w.T, 9), w.T);
    const served = planInputFor(D, w.T).input.candidates.filter((c) => c.unitId === w.fB.id).map((c) => c.kind);
    check("E − 11 with the sweep placed on today: the planner serves it today; the view late (no study day left for a new round), nothing waiting",
      b.focus === "bg" && b.sweepOnly && b.nextReviewDate?.getTime() === w.date(w.T).getTime() && served.includes("sweep") &&
      js(v?.exam) === js({ sweepFrom: "", sweepTo: "", capacity: 0, waiting: 0, late: true }) && js(v?.focus.bg.map((c) => c.name)) === js(["Dezile"]),
      { next: b.nextReviewDate, served, exam: v?.exam });
  }
  {
    // E = T + 17 (Thu): from T + 4 (Fri) the window [max(E − 21, T + 5), E − 11] is Saturday and Sunday, both 0 minutes
    const w = await setup("zero", NO_WEEKEND);
    await w.exam(w.T + 17);
    const b = await w.on(w.T + 4);
    const v = await w.view(w.T + 4);
    check("a window of only 0-minute days: late — no dates, no capacity, the row waiting; `placeSweeps` placed nothing either",
      b.focus === "bg" && b.sweepOnly && b.nextReviewDate === null &&
      js(v?.exam) === js({ sweepFrom: "", sweepTo: "", capacity: 0, waiting: 1, late: true }), { next: b.nextReviewDate, exam: v?.exam });
  }
  {
    // E = T + 19 (Sat), today E − 15 = T + 4 (Fri): E − 14 and E − 13 are the weekend (0 minutes), E − 12 a Monday
    const w = await setup("e15", NO_WEEKEND);
    await w.exam(w.T + 19);
    const b = await w.on(w.T + 4);
    const v = await w.view(w.T + 4);
    check("E − 15 with a study day on E − 12: the days from E − 12 (not E − 14), two study days' capacity; `placeSweeps` put the sweep on E − 12",
      js(v?.exam) === js({ sweepFrom: iso(w.T + 7), sweepTo: iso(w.T + 8), capacity: 2 * CONCEPT_POLICY.window.t3PerModuleDay, waiting: 1, late: false }) &&
      b.nextReviewDate?.getTime() === w.date(w.T + 7).getTime(), { next: b.nextReviewDate, exam: v?.exam });
  }

  console.log("§10g the first day the night really places a sweep on; the exam day");
  {
    // E = T + 32 (Thu): E − 21 = T + 11 a Friday, E − 20 and E − 19 the weekend (0 minutes), E − 18 = T + 14 a Monday
    const w = await setup("far", NO_WEEKEND);
    await w.exam(w.T + 32);
    const before = await w.on(w.T);
    const v = await w.view(w.T);
    const early = await w.on(w.T + 10);
    const placed = await w.on(w.T + 11);
    check("an exam weeks away: the days from E − 18, the first study day after E − 21 (six study days' capacity) — the very day the night of E − 21 puts the sweep on; none before it",
      before.nextReviewDate === null && early.nextReviewDate === null && placed.nextReviewDate?.getTime() === w.date(w.T + 14).getTime() &&
      js(v?.exam) === js({ sweepFrom: iso(w.T + 14), sweepTo: iso(w.T + 21), capacity: 6 * CONCEPT_POLICY.window.t3PerModuleDay, waiting: 1, late: false }),
      { placed: placed.nextReviewDate, exam: v?.exam });
  }
  {
    // the exam is today: no new round, said so — never „no exam date, enter it“
    const w = await setup("today", null);
    await w.exam(w.T);
    await w.on(w.T - 3);
    const v = await w.view(w.T), next = await w.view(w.T + 1);
    check("on the exam day: late with the exam known (no new round, never „no exam date“); the day after, with no exam ahead, the no-exam line",
      js(v?.exam) === js({ sweepFrom: "", sweepTo: "", capacity: 0, waiting: 1, late: true }) && v?.noExam === false && js(v?.focus.bg.map((c) => c.name)) === js(["Dezile"])
      && next?.exam === null && next.noExam === true, { exam: v?.exam, noExam: v?.noExam, next: next?.exam });
  }

  console.log("§10h a split upload: one file attached at any topic counts for all its topics (owner, 2026-11-05)");
  {
    const w = await world(prisma, "split");
    const L1 = await w.lecture(w.T - 9, "Nominalskala");
    const L2 = await w.lecture(w.T - 9, "Ordinalskala", L1.uploadId);
    const L3 = await w.lecture(w.T - 9, "Intervallskala", L1.uploadId);
    const other = await w.lecture(w.T - 2, "Lagemaße");
    const sheet = await prisma.conceptLecture.create({ data: { userId: w.userId, uploadId: L1.uploadId, ...MOD, title: "Übungsblatt", lane: "team", kind: "sheet", createdAt: w.at(w.T - 1) } });
    for (const l of [L1, L2, L3, other, sheet]) await prisma.conceptLecture.update({ where: { id: l.id }, data: { buildState: "ready" } });
    // the topics in the order the upload wrote them, a minute apart (one id order could tie them otherwise)
    for (const [i, l] of [L1, L2, L3].entries()) await prisma.conceptLecture.update({ where: { id: l.id }, data: { createdAt: new Date(w.at(w.T - 9).getTime() + i * 60_000) } });
    const A = await w.concept(L2.id, "Ordinalskala");
    const file = await w.attach(L1.uploadId, mappingJson([L1.uploadId], [{ units: [A.id] }]));
    const views = await Promise.all([L1, L2, L3, other].map((l) => attachView(w.userId, l.id, { uniPortal: false, now: w.at(w.T, 9) })));
    const topics = [L1, L2, L3].map((l) => ({ id: l.id, title: l.title }));
    check("every topic of the upload names all three, oldest first, and shows the one file (never a sheet of the same id, never another upload)",
      views.slice(0, 3).every((v) => js(v?.topics) === js(topics) && js(v?.attachments.map((a) => a.id)) === js([file.id])),
      views.map((v) => ({ topics: v?.topics, files: v?.attachments.map((a) => a.id) })));
    check("…another upload's lecture: itself alone, no file", js(views[3]?.topics) === js([{ id: other.id, title: "Lagemaße" }]) && views[3]?.attachments.length === 0, views[3]?.topics);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
