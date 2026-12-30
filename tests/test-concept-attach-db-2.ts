// @suite conceptattachdb
/**
 * The attachment focus on the database, part 2 (`concept-focus-store.ts`; part 1: tests/test-concept-attach-db.ts). A
 * throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call; statistics only (root rule 12). §4 the
 * guard, Kern and prerequisites; the foreground from units and slide facts; no gap, no sync · §5 a version bumped between
 * read and write converges · §6 a `bg` row whose ladder was nulled is restored through the replay with both dates · §7 the
 * night: a row built after the attach follows the plan, an orphaned attachment loses its markers and is deleted, an account
 * with nothing reads two counts · A1 / R0 an answered lift or add stays spaced as it is when released (only its marker
 * cleared, no date written), an attempt before the focus does not count · §8 the plan-time readers: the plan's `focus` flag on the fg, lifted and added rows only;
 * the day view's debt list and recent demotions without the `bg` row; readiness without it and with the spaced T3 row as
 * T2; a mock's T1 slot for the foreground, none for the background (T3); the exam window for a foreground row at any R(E);
 * chronic debt never demotes a foreground row and counts a changed one from its `focusAt` (each against the same rows
 * without markers: today's readers).
 */
import fs from "node:fs";
import { BORN_SWEEP, MOD, check, failures, mappingJson, openDb, world } from "./concept-attach-db-harness";

async function main() {
  const db = await openDb("concept-attach-db-2");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-2.ts: guard, concurrency, replay, night, answered releases, readers): all checks passed");
}

async function run({ prisma, log, hook }: Awaited<ReturnType<typeof openDb>>) {
  const F = await import("../src/lib/concepts/concept-focus-store");
  const Q = await import("../src/lib/concepts/concept-plan-queries");
  const { assembleMock } = await import("../src/lib/concepts/concept-mock-blueprint");
  const { demoteChronicDebt } = await import("../src/lib/team/team-night-upkeep");
  const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
  const unit = (unitId: string) => prisma.conceptMemory.findFirst({ where: { unitId } });
  const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
  const switchOff = (userId: string) => prisma.conceptAttachment.updateMany({ where: { userId }, data: { focusOn: false, version: { increment: 1 } } });
  type W = Awaited<ReturnType<typeof world>>;
  // T2 rows: a T1 row is never swept (owner B3, tests/test-concept-attach-db-6.ts)
  const reviewed = (w: W, ladder: number) => ({ tier: "T2", stability: 6, reps: 3, lastReviewAt: w.at(w.T - 3), lastForm: "reverse", lastCorrect: true, ladderDueDate: w.date(ladder), nextReviewDate: w.date(ladder) });

  console.log("§4 the guard, Kern, prerequisites");
  {
    const w = await world(prisma, "guard");
    const { T, at, userId } = w;
    const V0 = await w.lecture(T - 28, "Grundbegriffe"), V1 = await w.lecture(T - 14), V3 = await w.lecture(T - 7, "Streuungsmaße");
    const X = await w.concept(V0.id, "Merkmal"), Y = await w.concept(V1.id, "Skalenniveau");
    const [P, Q, R, S, Wc] = [await w.concept(V3.id, "Varianz"), await w.concept(V3.id, "Mittelwert"), await w.concept(V3.id, "Standardabweichung", { kern: true }),
      await w.concept(V3.id, "Spannweite"), await w.concept(V3.id, "Quartilsabstand")];
    const fW = await w.fact(Wc, "T1", { page: 4 });
    const rows = new Map<string, string>();
    for (const [name, c] of [["X", X], ["Y", Y], ["P", P], ["Q", Q], ["R", R], ["S", S]] as const) rows.set(name, (await w.row(c, (await w.fact(c, "T1")).id, reviewed(w, T + 3))).id);
    rows.set("W", (await w.row(Wc, fW.id, reviewed(w, T + 3))).id);
    await prisma.conceptEdge.create({ data: { userId, fromId: P.id, toId: Q.id, type: "DEPENDS_ON", basis: "source", status: "active", origin: "linker" } });
    // a file on V1 that asks only about an older lecture's concept: no foreground in its targets → no background
    await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [X.id] }]));
    await w.attach(V3.uploadId, mappingJson([V3.uploadId], [{ units: [P.id], slides: [{ sourceId: "src-guard", page: 4 }] }]));
    const inputs = await F.readFocusInputs(userId, MOD);
    check("readFocusInputs: the cited slide names the concept with a live fact on it; P's prerequisite edge is read",
      JSON.stringify(inputs.onSlide.get("src-guard|4")) === JSON.stringify([Wc.id]) && JSON.stringify(inputs.dependsOn.get(P.id)) === JSON.stringify([Q.id]), [...inputs.onSlide]);
    const res = await F.applyFocus(userId, MOD, at(T, 10));
    const f = async (n: string) => (await mem(rows.get(n) as string)).focus;
    check("the foreground: the named older concept, the named unit and the slide's concept are marked fg", (await f("X")) === "fg" && (await f("P")) === "fg" && (await f("W")) === "fg");
    check("guard: the first file's own lecture keeps its rows (no foreground there, no background)", (await f("Y")) === "" && !(await mem(rows.get("Y") as string)).sweepOnly);
    check("Kern and the prerequisite (DEPENDS_ON target of the foreground) never go to the background; the rest does",
      (await f("R")) === "" && (await f("Q")) === "" && (await f("S")) === "bg", { R: await f("R"), Q: await f("Q"), S: await f("S") });
    check("A1: no foreground concept misses a unit → no syncUnitRows, nothing added", res.synced === 0 && res.added === 0 && res.swept === 1 && res.marked === 3, res);
  }

  console.log("§5 concurrency");
  {
    const w = await world(prisma, "race");
    const { T, at, userId } = w;
    const V1 = await w.lecture(T - 14);
    const A = await w.concept(V1.id, "Skalenniveau"), B = await w.concept(V1.id, "Median");
    const rA = await w.row(A, (await w.fact(A, "T1")).id, reviewed(w, T + 3)), rB = await w.row(B, (await w.fact(B, "T1")).id, reviewed(w, T + 4));
    await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [A.id] }]));
    hook.bump = true;
    const res = await F.applyFocus(userId, MOD, at(T, 10));
    const [a, b] = [await mem(rA.id), await mem(rB.id)];
    check("a version bumped between the read and the compare-and-set: the write misses once, re-reads and lands",
      hook.bumped === 1 && a.focus === "fg" && b.focus === "bg" && b.sweepOnly && res.swept === 1 && res.marked === 1, { bumped: hook.bumped, res });
    const src = fs.readFileSync("src/lib/concepts/concept-focus-store.ts", "utf8");
    check("the store holds no transaction (root rule 5)", !src.includes("$transaction"));
  }

  console.log("§6 the ladderless restore");
  {
    const w = await world(prisma, "replay");
    const { T, at, userId } = w;
    const V1 = await w.lecture(T - 14);
    const A = await w.concept(V1.id, "Skalenniveau"), B = await w.concept(V1.id, "Median");
    await w.row(A, (await w.fact(A, "T1")).id, reviewed(w, T + 3));
    const rB = await w.row(B, (await w.fact(B, "T1")).id, { tier: "T2", phase: "new", stability: 1, reps: 0, ladderDueDate: w.date(T + 2), nextReviewDate: w.date(T + 2) });
    await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [A.id] }]));
    await F.applyFocus(userId, MOD, at(T, 10));
    // a replay during the focus folded the swept row under sweep rules: no ladder
    await prisma.conceptMemory.update({ where: { id: rB.id }, data: { ladderDueDate: null, version: { increment: 1 } } });
    await switchOff(userId);
    const off = await F.applyFocus(userId, MOD, at(T, 11));
    const b = await mem(rB.id);
    check("a bg row without a ladder is restored and replayed: spaced, no marker, BOTH dates planned again",
      off.restored === 1 && off.replayed === 1 && !b.sweepOnly && b.focus === "" && b.ladderDueDate !== null && b.nextReviewDate !== null, { off, b });
  }

  console.log("§7 the night");
  {
    const w = await world(prisma, "night");
    const { T, at, userId } = w;
    const V0 = await w.lecture(T - 28, "Grundbegriffe"), V1 = await w.lecture(T - 14), V9 = await w.lecture(T - 2, "Zusammenhangsmaße");
    const A = await w.concept(V1.id, "Skalenniveau"), B = await w.concept(V1.id, "Median"), G = await w.concept(V0.id, "Merkmal");
    await w.concept(V9.id, "Korrelation");
    await w.row(A, (await w.fact(A, "T1")).id, reviewed(w, T + 3));
    await w.row(B, (await w.fact(B, "T1")).id, reviewed(w, T + 4));
    const rG = await w.row(G, (await w.fact(G, "T1")).id, reviewed(w, T + 5));
    const kept = await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [A.id] }]));
    const orphan = await w.attach(V9.uploadId, mappingJson([V9.uploadId], [{ units: [G.id] }]));
    const first = await F.reconcileFocus(userId, at(T, 2));
    check("the night applies the focus per module", first.modules === 1 && first.written === 3 && (await mem(rG.id)).focus === "fg", first);
    const late = await w.row(B, (await w.fact(B, "T1")).id, reviewed(w, T + 5));
    await prisma.conceptLecture.delete({ where: { id: V9.id } });
    const night = await F.reconcileFocus(userId, at(T + 1, 2));
    const [l, g] = [await mem(late.id), await mem(rG.id)];
    check("a fact row built after the attach is swept by the night", l.focus === "bg" && l.sweepOnly, l);
    check("an attachment whose upload lost its lectures acts no more: its foreground loses its marker, the attachment is deleted",
      g.focus === "" && !g.sweepOnly && night.deleted === 1 && !(await prisma.conceptAttachment.findUnique({ where: { id: orphan.id } }))
      && !!(await prisma.conceptAttachment.findUnique({ where: { id: kept.id } })), night);
    const nobody = await world(prisma, "nobody");
    log.length = 0;
    const none = await F.reconcileFocus(nobody.userId, nobody.at(nobody.T + 1, 2));
    // [owner, 2026-11-11] and his switches: a module on „Nur Folien-Hinweise“ is reached without an attachment or a marker
    check("an account with nothing attached, no marker and no such switch: two counts and his switches, no write", none.modules === 0 && none.written === 0
      && JSON.stringify([...log].sort()) === JSON.stringify(["AppConfig.findUnique", "ConceptAttachment.count", "ConceptMemory.count"]), log);
  }

  console.log("A1 releases after an answer");
  {
    const w = await world(prisma, "answered");
    const { T, at, userId } = w;
    const NOW = at(T, 10);
    const V1 = await w.lecture(T - 14);
    const A = await w.concept(V1.id, "Skalenniveau");
    const [fU, fE, fT] = [await w.fact(A, "T2"), await w.fact(A, "T2"), await w.fact(A, "T3")];
    const [rU, rE] = [await w.row(A, fU.id, BORN_SWEEP), await w.row(A, fE.id, BORN_SWEEP)];
    await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [A.id] }]));
    const on = await F.applyFocus(userId, MOD, NOW);
    const liftU = await mem(rU.id), ladderU = liftU.ladderDueDate, add = await unit(fT.id);
    check("fixture: two lifts and an add", on.lifted === 2 && on.added === 1 && !!ladderU && add?.focus === "add", on);
    const { attachView } = await import("../src/lib/concepts/concept-attach-queries");
    const shown = (await attachView(userId, V1.id, { uniPortal: false, now: NOW }))?.focus;
    check("C10: the view counts concepts, not rows — one foreground concept, three rows lifted or added: „Im Fokus (1, davon 1 …)“",
      shown?.fg.length === 1 && shown.lifted === 1, shown);
    await w.answer(A, { kind: "fact", id: fU.id }, at(T, 11));
    await w.answer(A, { kind: "fact", id: fT.id }, at(T, 11));
    await w.answer(A, { kind: "fact", id: fE.id }, at(T - 1));   // before the focus: no study event of the lift
    await switchOff(userId);
    const off = await F.applyFocus(userId, MOD, at(T, 12));
    const [u, e, t] = [await mem(rU.id), await mem(rE.id), await unit(fT.id)];
    check("R0: an answered up row stays spaced as it is — no marker, both dates as they were, focusAt now",
      !u.sweepOnly && u.focus === "" && ms(u.ladderDueDate) === ms(ladderU) && ms(u.nextReviewDate) === ms(liftU.nextReviewDate) && ms(u.focusAt) === ms(at(T, 12)), u);
    check("…an answered add row too (spaced, both dates kept)", !!t && !t.sweepOnly && t.focus === "" && ms(t.nextReviewDate) === ms(add?.nextReviewDate)
      && ms(t.ladderDueDate) === ms(add?.ladderDueDate), t);
    check("an attempt before the focus is no answer: that lift goes back to its born state (no ladder)", e.sweepOnly && e.ladderDueDate === null && e.focus === "", e);
    check("…three releases, nothing deleted, the two answered still spaced", off.released === 3 && (await prisma.conceptMemory.count({ where: { userId, sweepOnly: false } })) === 2
      && (await prisma.conceptMemory.count({ where: { userId } })) === 3, off);
  }

  console.log("§8 the plan-time readers");
  {
    const w = await world(prisma, "readers");
    const { T, at, date, userId } = w;
    const NOW = at(T, 10), E = T + 30;
    const exam = await w.exam(E);
    const V0 = await w.lecture(T - 28, "Grundbegriffe"), V1 = await w.lecture(T - 14);
    const [A, B, C, N] = [await w.concept(V1.id, "Skalenniveau"), await w.concept(V1.id, "Median"), await w.concept(V0.id, "Merkmal"), await w.concept(V0.id, "Stichprobe")];
    const [fA2, fAu, fA3, fB, fC, fN] = [await w.fact(A, "T2"), await w.fact(A, "T2"), await w.fact(A, "T3"), await w.fact(B, "T1"), await w.fact(C, "T2"), await w.fact(N, "T2")];
    await w.row(A, fA2.id, { ...reviewed(w, T + 3), tier: "T2" });
    await w.row(A, fAu.id, BORN_SWEEP);
    const rB = await w.row(B, fB.id, { ...reviewed(w, T + 4), tier: "T1" });
    // chronic T2 debt demoted two days ago (markSweepOnly: the ladder kept, no day), and a spaced T2 row of the older lecture
    await w.row(C, fC.id, { ...reviewed(w, T - 9), tier: "T2", sweepOnly: true, nextReviewDate: null, updatedAt: at(T - 2) });
    await w.row(N, fN.id, { ...reviewed(w, T + 3), tier: "T2" });
    await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [A.id] }]));
    await F.applyFocus(userId, MOD, at(T, 9));
    const add = await unit(fA3.id);
    check("fixture: A's rows fg, lifted and added; B's T1 row left spaced and unmarked (B3)",
      (await unit(fA2.id))?.focus === "fg" && (await unit(fAu.id))?.focus === "up" && add?.focus === "add" && (await mem(rB.id)).focus === "" && !(await mem(rB.id)).sweepOnly);
    // the readers read the marker, never the tier: B's T1 row is put in the background by hand, as the focus swept such a
    // row before B3, so the pins below compare one bg row against the same row unmarked (a T1 sweep row is reachable as debt)
    await prisma.conceptMemory.update({ where: { id: rB.id }, data: { sweepOnly: true, focus: "bg", focusAt: at(T, 9), nextReviewDate: null, version: { increment: 1 } } });
    if (!add) return;

    const slots = [...(await Q.fetchDayPlan(userId, NOW, { day: T + 5 })).slots.values()];
    const flagged = slots.filter((x) => x.item.focus === true).map((x) => x.item.unitId).sort();
    check("the plan flags the items of the fg, lifted and added rows (the T3 one due as an intake); another row's item has no `focus` key",
      eq(flagged, [fA2.id, fAu.id, fA3.id].sort()) && slots.some((x) => x.item.unitId === fA3.id && x.item.kind === "intake")
      && slots.some((x) => x.item.unitId === fN.id && !("focus" in x.item)), slots.map((x) => [x.item.unitId, x.item.kind, x.item.focus]));
    const view = (await Q.fetchDayPlan(userId, NOW)).view!;
    const lines = (v: typeof view) => v.sweepOnly.map((l) => [l.tier, l.count]).sort();
    check("the day view: the chronic row is debt and a recent demotion, the background row neither",
      eq(lines(view), [["T2", 1]]) && eq(view.demotedRecent, { t1: 0, t2: 1 }), [view.sweepOnly, view.demotedRecent]);
    check("readiness: the background row counts nowhere, the spaced T3 row counts as T2", eq(view.exams[0]?.projection?.units, { high: 0, t2: 4, core: 0 }), view.exams[0]?.projection);
    await prisma.conceptMemory.updateMany({ where: { id: { in: [rB.id, add.id] } }, data: { focus: "" } });
    const bare = (await Q.fetchDayPlan(userId, NOW)).view!;
    check("…the same rows without their markers (today's readers): the T1 sweep row is debt, demoted and in readiness, the T3 row out",
      eq(lines(bare), [["T1", 1], ["T2", 1]]) && eq(bare.demotedRecent, { t1: 1, t2: 1 }) && eq(bare.exams[0]?.projection?.units, { high: 1, t2: 3, core: 0 }),
      [bare.sweepOnly, bare.demotedRecent, bare.exams[0]?.projection?.units]);
    await prisma.conceptMemory.update({ where: { id: rB.id }, data: { focus: "bg" } });
    await prisma.conceptMemory.update({ where: { id: add.id }, data: { focus: "add" } });

    // two single-choice slots: quotas give one to T1, one to T2, none to T3 (MOCK_TIER_WEIGHTS 0.6 / 0.3 / 0.1)
    await prisma.conceptModuleProfile.create({ data: { userId, ...MOD, examId: exam.id, formatMix: JSON.stringify({ sc: 100 }), durationMin: 2, confirmedAt: NOW } });
    const mock = await prisma.conceptMock.create({ data: { userId, ...MOD, examId: exam.id, plannedDay: date(E - 7), status: "planned", durationMin: 2 } });
    const picked = async () => (await assembleMock(userId, mock.id, NOW))?.blueprint.slots.map((x) => x.unitId) ?? [];
    const FG = new Set([fA2.id, fAu.id, fA3.id]), withFocus = await picked();
    check("an unassembled mock: a foreground row takes the T1 slot, the background row (now T3) none",
      withFocus.length === 2 && withFocus.filter((id) => FG.has(id)).length === 1 && !withFocus.includes(fB.id) && withFocus.some((id) => id === fC.id || id === fN.id), withFocus);
    await prisma.conceptMemory.updateMany({ where: { userId }, data: { focus: "" } });
    await prisma.conceptMock.update({ where: { id: mock.id }, data: { blueprint: "{}", status: "planned" } });
    const without = await picked();
    check("…without the markers the T1 slot is that row's (its own tier T1)", without.length === 2 && without.includes(fB.id), without);
  }
  {
    const w = await world(prisma, "window");
    const { T, at, date, userId } = w;
    const E = T + 15;
    await w.exam(E);
    const V0 = await w.lecture(T - 28, "Grundbegriffe"), V1 = await w.lecture(T - 14);
    const S = await w.concept(V1.id, "Varianz"), O = await w.concept(V0.id, "Mittelwert");
    // reviewed yesterday, stability 400: R(E) already above the T2 exam target
    const strong = { tier: "T2", stability: 400, reps: 4, lastReviewAt: at(T - 1), lastForm: "reverse", lastCorrect: true, ladderDueDate: date(T + 40), nextReviewDate: date(T + 40) };
    const rS = await w.row(S, (await w.fact(S, "T2")).id, strong), rO = await w.row(O, (await w.fact(O, "T2")).id, strong);
    await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [S.id] }]));
    await F.applyFocus(userId, MOD, at(T, 9));
    const [s, o] = [await mem(rS.id), await mem(rO.id)];
    const day = ms(s.windowDay);
    check("the exam window: the foreground row gets its refresh in [E−10, E−2] at any R(E); its twin without the marker none",
      s.focus === "fg" && day !== null && day >= (ms(date(E - 10)) as number) && day <= (ms(date(E - 2)) as number) && o.windowDay === null, { s: s.windowDay, o: o.windowDay });
  }
  {
    const w = await world(prisma, "debt");
    const { T, at, date, userId } = w;
    const V1 = await w.lecture(T - 30);
    const K = await w.concept(V1.id, "Spannweite");
    const overdue = { tier: "T2", stability: 3, reps: 2, lastReviewAt: at(T - 20), ladderDueDate: date(T - 12), nextReviewDate: date(T - 12) };
    const mk = async (x: Record<string, unknown>) => (await w.row(K, (await w.fact(K, "T2")).id, { ...overdue, ...x })).id;
    const ids = { fg: await mk({ focus: "fg" }), up: await mk({ focus: "up" }), plain: await mk({}), graced: await mk({ focusAt: at(T - 2) }), old: await mk({ focusAt: at(T - 20) }) };
    const n = await demoteChronicDebt(userId, T, at(T + 1, 2));
    const swept = async (id: string) => (await mem(id)).sweepOnly;
    check("chronic debt: an fg or up row is never demoted; a restored or released row counts overdue from its focusAt (an older one from its due day)",
      n === 2 && !(await swept(ids.fg)) && !(await swept(ids.up)) && !(await swept(ids.graced)) && (await swept(ids.plain)) && (await swept(ids.old)), n);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
