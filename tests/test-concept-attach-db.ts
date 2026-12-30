// @suite conceptattachdb
/**
 * Kontrollfragen and seminar slides attached to a team upload — the focus on the database (`concept-focus-store.ts`,
 * spec §2.8–§2.9 with lead amendment A1; T1 rows never swept, owner B3), run with `npm run test:conceptattachdb` (with tests/test-concept-attach-db-2.ts).
 * A throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call; attachments inserted directly with their
 * mapping JSON; every instant passed in; statistics only (root rule 12). §1 the round trip: on, then off, and every column
 * but the bookkeeping is byte-identical (a lifted born-sweep T2 row and an added T3 row included) · §2 a second apply writes
 * nothing · §3 merges: a background row moved to a survivor outside the targets is restored, the foreground reaches the
 * survivor, a spaced `bg` row is swept again.
 */
import { BORN_SWEEP, MOD, check, failures, mappingJson, openDb, snapshot, snapshotDiff, world } from "./concept-attach-db-harness";

async function main() {
  const db = await openDb("concept-attach-db");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db.ts: round trip, idempotence, merges): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  const F = await import("../src/lib/concepts/concept-focus-store");
  const S = await import("../src/lib/concepts/concept-dial-schedule");
  const { intakeDayFor } = await import("../src/lib/concepts/concept-memory");
  const { dateOf, dialPlanningFor } = await import("../src/lib/concepts/concept-memory-events");
  const { nextStudyDayBy } = await import("../src/lib/concepts/concept-calendar");
  const { CONCEPT_POLICY } = await import("../src/lib/concepts/concept-policy");
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
  const unit = (unitId: string) => prisma.conceptMemory.findFirst({ where: { unitId } });
  const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
  const versions = async (userId: string) => JSON.stringify((await prisma.conceptMemory.findMany({ where: { userId }, orderBy: { id: "asc" } })).map((r) => [r.id, r.version]));
  const switchOff = (userId: string) => prisma.conceptAttachment.updateMany({ where: { userId }, data: { focusOn: false, version: { increment: 1 } } });

  console.log("§1 the round trip: focus on, focus off — byte-identical");
  {
    const w = await world(prisma, "round");
    const { T, at, date, userId } = w;
    const NOW = at(T, 10);
    const reviewed = (last: number, ladder: number | Date, s: number) => {
      const d = typeof ladder === "number" ? date(ladder) : ladder;
      return { stability: s, reps: 3, lastReviewAt: at(last), lastForm: "reverse", lastCorrect: true, ladderDueDate: d, nextReviewDate: d };
    };
    const L1 = await w.lecture(T - 14);
    const A = await w.concept(L1.id, "Skalenniveau");
    const B = await w.concept(L1.id, "Median");
    const K = await w.concept(L1.id, "Mittelwert", { kern: true });
    const D = await w.concept(L1.id, "Modus", { kern: true, dialsAdoptedAt: at(T - 30) });
    const [fA1, fA2, fA3] = [await w.fact(A, "T1"), await w.fact(A, "T2"), await w.fact(A, "T3")];
    const fB = [await w.fact(B, "T1"), await w.fact(B, "T2"), await w.fact(B, "T1"), await w.fact(B, "T1"), await w.fact(B, "T1"), await w.fact(B, "T2")];
    const fK = await w.fact(K, "T1");
    const r = {
      a1: await w.row(A, fA1.id, reviewed(T - 3, T + 3, 6)),                                       // a T1 fact of the foreground
      a2: await w.row(A, fA2.id, BORN_SWEEP),                                                      // an unintroduced (born-sweep) T2 fact of the foreground
      window: await w.row(B, fB[0].id, reviewed(T - 3, T + 21, 3)),                                 // a T1 fact under review whose ladder lies after the exam
      t2: await w.row(B, fB[1].id, { tier: "T2", phase: "new", ladderDueDate: date(T + 2), nextReviewDate: date(T + 2) }), // a spaced T2 not yet introduced
      set: await w.row(B, "set-median", { unitKind: "set", tier: "T2", ...reviewed(T - 5, T + 4, 5) }),
      chronic: await w.row(B, fB[2].id, { ...reviewed(T - 20, T - 5, 2), sweepOnly: true, nextReviewDate: null }),
      muted: await w.row(B, fB[3].id, { ...reviewed(T - 3, T + 5, 4), muted: true }),
      pulled: await w.row(B, fB[4].id, { ...reviewed(T - 4, T + 9, 8), pullDay: date(T + 2), pullReason: "teil_prereq" }),
      bornB: await w.row(B, fB[5].id, BORN_SWEEP),
      kern: await w.row(K, K.id, { unitKind: "core", ...reviewed(T - 3, T + 8, 5) }),
      kernFact: await w.row(K, fK.id, reviewed(T - 3, T + 5, 5)),
      adopted: await w.row(D, D.id, { unitKind: "core", ...reviewed(T - 10, new Date(date(T + 3).getTime() + (14 * 60 + 37) * 60_000), 9), reps: 4 }),
    };
    const E1 = await w.exam(T + 15);
    const E2 = await w.exam(T + 60, "Statistik III", 4);
    await prisma.conceptModuleProfile.create({ data: { userId, semester: 3, subjectMain: MOD.subjectMain, moduleCode: "M5", teil: 1, examId: E1.id } });
    await prisma.conceptModuleProfile.create({ data: { userId, semester: 4, subjectMain: "Statistik III", moduleCode: "M5", teil: 2, examId: E2.id } });
    await w.attach(L1.uploadId, mappingJson([L1.uploadId], [{ units: [A.id] }]));
    await S.recomputeUserWindows(userId, NOW);
    const settled = await S.recomputeUserWindows(userId, NOW);
    check("fixture: the plan is settled before the focus (a second re-plan moves nothing); the T1 fact holds an open window, the pulled row its pull",
      settled.rescheduled === 0 && (await mem(r.window.id)).windowDay !== null && (await mem(r.pulled.id)).pullDay !== null, settled);
    const before = await snapshot(prisma, userId);
    const ladders = new Map((await prisma.conceptMemory.findMany({ where: { userId } })).map((x) => [x.id, ms(x.ladderDueDate)]));

    const on = await F.applyFocus(userId, MOD, NOW);
    check("on: the two eligible T2 background rows swept, one foreground row marked, the born-sweep T2 lifted, the T3 fact added (one concept synced)",
      on.swept === 2 && on.marked === 1 && on.lifted === 1 && on.added === 1 && on.synced === 1 && on.restored === 0 && on.released === 0, on);
    const swept = await Promise.all([r.t2, r.set].map((x) => mem(x.id)));
    check("…every swept row: focus bg, sweep-only, its ladder untouched, focusAt now",
      swept.every((x) => x.focus === "bg" && x.sweepOnly && ms(x.ladderDueDate) === ladders.get(x.id) && ms(x.focusAt) === ms(NOW)), swept.map((x) => [x.focus, x.sweepOnly]));
    const a1 = await mem(r.a1.id);
    check("…the foreground's spaced row is only marked fg (its dates as they were)", a1.focus === "fg" && !a1.sweepOnly && ms(a1.ladderDueDate) === ladders.get(a1.id));
    const { isStudy } = await dialPlanningFor(userId, NOW).study();
    const intake = (index: number) => ms(dateOf(intakeDayFor("T2", index, T, (d) => nextStudyDayBy(d, isStudy), CONCEPT_POLICY.memory)));
    const a2 = await mem(r.a2.id);
    check("A1 lift: the born-sweep T2 row of the foreground is spaced (up) with BOTH dates on T2's intake, focusAt now",
      a2.focus === "up" && !a2.sweepOnly && ms(a2.ladderDueDate) === intake(0) && ms(a2.ladderDueDate) !== null && ms(a2.focusAt) === ms(NOW), a2);
    const a3 = await unit(fA3.id);
    check("A1 add: the T3 fact of the foreground gets a spaced row (add, tier T3) with both dates on T2's intake",
      !!a3 && a3.focus === "add" && a3.tier === "T3" && !a3.sweepOnly && a3.phase === "new" && ms(a3.ladderDueDate) === intake(0) && ms(a3.nextReviewDate) === ms(a3.ladderDueDate), a3);
    const quiet = await Promise.all([r.chronic, r.muted, r.bornB, r.kern, r.kernFact, r.adopted].map((x) => mem(x.id)));
    check("…the chronic, muted, born-sweep background, Kern and adopted core rows carry no marker, their ladders untouched",
      quiet.every((x) => x.focus === "" && ms(x.ladderDueDate) === ladders.get(x.id)), quiet.map((x) => [x.unitId, x.focus]));
    const t1 = await Promise.all([r.window, r.pulled].map((x) => mem(x.id))), mid = await snapshot(prisma, userId);
    check("B3: the background concept's T1 rows (an open window, a pull) are never swept — spaced, unmarked, untouched",
      t1.every((x) => !x.sweepOnly && x.focus === "" && x.focusAt === null) && [r.window, r.pulled].every((x) => mid.get(`fact:${x.unitId}`) === before.get(`fact:${x.unitId}`)), t1);

    console.log("§2 idempotence");
    const v = await versions(userId);
    const again = await F.applyFocus(userId, MOD, NOW);
    check("a second apply writes nothing (no step, no sync, every version unchanged)", F.focusWrites(again) === 0 && again.synced === 0 && (await versions(userId)) === v, again);

    await switchOff(userId);
    const off = await F.applyFocus(userId, MOD, NOW);
    check("off: two rows restored, the mark taken back, the lift and the add released (unanswered), nothing replayed",
      off.restored === 2 && off.marked === 1 && off.released === 2 && off.replayed === 0 && off.swept === 0 && off.synced === 0, off);
    const after = await snapshot(prisma, userId);
    const diff = snapshotDiff(before, after);
    check("every row byte-identical to before the focus (version, updatedAt, focusAt, focus aside), the add row gone",
      diff.length === 0 && after.size === before.size && !(await unit(fA3.id)), diff.map((k) => [k, before.get(k), after.get(k)]));
    const a2off = await mem(r.a2.id);
    check("A1: the lift released unanswered is its born state again: sweep-only, no ladder, no due day",
      a2off.sweepOnly && a2off.ladderDueDate === null && a2off.focus === "" && ms(a2off.focusAt) === ms(NOW), a2off);
    check("no marker is left on the account", (await prisma.conceptMemory.count({ where: { userId, focus: { not: "" } } })) === 0);
    const ladderNow = new Map((await prisma.conceptMemory.findMany({ where: { userId } })).map((x) => [x.id, ms(x.ladderDueDate)]));
    check("no ladder moved through on and off", [...ladders].every(([id, l]) => ladderNow.get(id) === l));
  }

  console.log("§3 merges");
  {
    const w = await world(prisma, "merge");
    const { T, at, date, userId } = w;
    const NOW = at(T, 10);
    // T2 rows: a T1 row is never swept (B3)
    const rv = (ladder: number) => ({ tier: "T2", stability: 6, reps: 3, lastReviewAt: at(T - 3), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(ladder), nextReviewDate: date(ladder) });
    const V1 = await w.lecture(T - 14), V2 = await w.lecture(T - 7, "Lagemaße");
    const [A1, B1, C1] = [await w.concept(V1.id, "Skalenniveau"), await w.concept(V1.id, "Median"), await w.concept(V1.id, "Spannweite")];
    const [A2, B2] = [await w.concept(V2.id, "Skalenniveau"), await w.concept(V2.id, "Median")];
    const rA1 = await w.row(A1, "m-a1", rv(T + 3)), rB1 = await w.row(B1, "m-b1", rv(T + 4)), rC1 = await w.row(C1, "m-c1", rv(T + 5));
    const rA2 = await w.row(A2, "m-a2", rv(T + 8)), rB2 = await w.row(B2, "m-b2", rv(T + 9));
    await w.attach(V1.uploadId, mappingJson([V1.uploadId, V2.uploadId], [{ units: [A1.id] }]));
    const on = await F.applyFocus(userId, MOD, NOW);
    check("on: the target lecture's other concepts go to the background, the later lecture's stay as they are",
      on.swept === 2 && on.marked === 1 && (await mem(rB1.id)).focus === "bg" && (await mem(rC1.id)).focus === "bg" && (await mem(rB2.id)).focus === "" && (await mem(rA2.id)).focus === "", on);
    // the night merges the repeats into the later lecture (`concept-merge-units.ts › moveUnitRow` updates a row in place)
    for (const [from, into, rowId] of [[B1, B2, rB1.id], [A1, A2, rA1.id]] as const) {
      await prisma.concept.update({ where: { id: from.id }, data: { mergedIntoId: into.id } });
      await prisma.conceptMemory.update({ where: { id: rowId }, data: { conceptId: into.id, lectureId: V2.id, version: { increment: 1 } } });
    }
    // `standSurvivor` left a background row spaced, its marker kept
    await prisma.conceptMemory.update({ where: { id: rC1.id }, data: { sweepOnly: false, nextReviewDate: date(T + 5), version: { increment: 1 } } });
    const res = await F.applyFocus(userId, MOD, NOW);
    const [b1, a1, a2, c1, b2] = await Promise.all([rB1, rA1, rA2, rC1, rB2].map((x) => mem(x.id)));
    check("the background row moved onto a survivor outside the target lecture is restored: spaced, no marker, its due day re-derived from its ladder",
      !b1.sweepOnly && b1.focus === "" && ms(b1.nextReviewDate) === ms(date(T + 4)) && ms(b1.ladderDueDate) === ms(date(T + 4)), b1);
    check("the foreground reaches the survivor: its own row is marked fg, the moved row keeps fg", a2.focus === "fg" && a1.focus === "fg" && !a2.sweepOnly);
    check("a spaced row still marked bg is swept again; the survivor's own background-free row stays untouched",
      c1.focus === "bg" && c1.sweepOnly && c1.nextReviewDate === null && ms(c1.ladderDueDate) === ms(date(T + 5)) && b2.focus === "" && !b2.sweepOnly, c1);
    check("…one restore, one sweep, one mark", res.restored === 1 && res.swept === 1 && res.marked === 1 && F.focusWrites(res) === 3, res);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
