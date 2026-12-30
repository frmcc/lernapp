// @suite conceptattachdb
/**
 * The attachment focus on the database, part 6 — the post-review rules (2026-10-27: lead decisions R0, R1, R5; owner B3),
 * run with `npm run test:conceptattachdb`. A throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call;
 * statistics only (root rule 12).
 *   §12 R0 his answers stay: an answered `up` / `add` row released stays spaced as it is (C2, C4: focus on again marks it,
 *       never a dead end; a bg wish sweeps it restorably); an answer still being graded, or submitted before the lift and
 *       signalled after it, counts (L1).
 *   §13 R1 merges with the REAL step 6 (`concept-merge-units.ts › moveMemoryRows`): a moved or replayed `up` / `add` row he
 *       studied keeps its study at focus off (C1, its family's answers count); a born-sweep survivor that a lifted row turns
 *       spaced carries `up` and goes back to its born state at focus off (C3, C14), stays spaced when he answered; a chronic
 *       survivor is never turned by a lift; with no marker anywhere step 6 writes what it wrote before (pinned as computed
 *       with the code before this change). A swept (`bg`) copy in a merge: tests/test-concept-attach-db-9.ts.
 *   §14 B3: a T1 concept is never background, a T1 row of a background concept never swept.
 *   §15 L3: lifts and adds before a near exam take their intake by E − 2.
 *   §16 a Kern's sole core fact that its core row carries is no gap: no `syncUnitRows` for it on any pass.
 */
import { BORN_SWEEP, MOD, check, failures, mappingJson, openDb, snapshot, world } from "./concept-attach-db-harness";

const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const db = await openDb("concept-attach-db-6");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-6.ts: answers stay, merges, T1, near exam, the sole core): all checks passed");
}

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  const F = await import("../src/lib/concepts/concept-focus-store");
  const U = await import("../src/lib/concepts/concept-merge-units");
  const MS = await import("../src/lib/concepts/concept-merge-store");
  const { dayOf } = await import("../src/lib/concepts/concept-memory-events");
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
  const unit = (unitId: string) => prisma.conceptMemory.findFirst({ where: { unitKind: "fact", unitId } });
  const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
  const setFocus = (userId: string, on: boolean) => prisma.conceptAttachment.updateMany({ where: { userId }, data: { focusOn: on, version: { increment: 1 } } });
  type W = Awaited<ReturnType<typeof world>>;
  /** Merge step 6 as `applyMerge` runs it: the source merged into the target (the older lecture's), each pair's gone fact a
   *  code duplicate of the fact that stands, then `moveMemoryRows`. */
  const merge = async (w: W, targetId: string, sourceId: string, pairs: { keepId: string; goneId: string }[], now: Date) => {
    const ends = await MS.mergeEndRows(w.userId, [targetId, sourceId]);
    const o = MS.orderEnds(ends.get(targetId)!, ends.get(sourceId)!);
    if (o.target.id !== targetId) throw new Error("fixture: orderEnds picked another target");
    await prisma.concept.update({ where: { id: sourceId }, data: { mergedIntoId: targetId } });
    for (const p of pairs) await prisma.conceptFact.update({ where: { id: p.goneId }, data: { status: "duplicate", dupOfId: p.keepId } });
    const tally = { rows: 0, items: 0, sets: 0, procedures: 0, edges: 0, kern: false, warnings: [] as string[] };
    await U.moveMemoryRows({ userId: w.userId, target: o.target, source: o.source, now, revFrom: 99, handles: [], tally }, pairs.map((p) => ({ ...p, refine: false })));
    return tally;
  };
  const studied = (w: W, ladder: number) => ({ phase: "review", stability: 6, reps: 3, lastReviewAt: w.at(w.T - 3, 9), ladderDueDate: w.date(ladder), nextReviewDate: w.date(ladder) });
  /** Two lectures of the module repeating one concept: the older one's (`old`) is the merge target. */
  const repeat = async (w: W) => {
    const Vold = await w.lecture(w.T - 14), Vnew = await w.lecture(w.T - 7, "Lagemaße");
    return { Vold, Vnew, Aold: await w.concept(Vold.id, "Streuung"), Anew: await w.concept(Vnew.id, "Streuung") };
  };

  // §12 R0 his answers stay
  console.log("§12 R0: an answered lift or add stays spaced; on again marks it; a bg wish sweeps it restorably; answers in flight count");
  {
    const w = await world(prisma, "r0");
    const { T, at, userId } = w;
    const V1 = await w.lecture(T - 14);
    const A = await w.concept(V1.id, "Varianz"), B = await w.concept(V1.id, "Median");
    const [fU, fT, fB] = [await w.fact(A, "T2"), await w.fact(A, "T3"), await w.fact(B, "T2")];
    const rU = await w.row(A, fU.id, BORN_SWEEP);
    await w.row(B, fB.id, studied(w, T + 6));
    const kf = await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [A.id] }, { units: [B.id] }]));
    const on = await F.applyFocus(userId, MOD, at(T, 10));
    const lifted = await mem(rU.id), added = await unit(fT.id);
    check("fixture: a lift and an add", on.lifted === 1 && on.added === 1 && !!added, on);
    await w.answer(A, { kind: "fact", id: fU.id }, at(T, 11));
    await w.answer(A, { kind: "fact", id: fT.id }, at(T, 11));
    await setFocus(userId, false);
    await F.applyFocus(userId, MOD, at(T, 12));
    const dates = (r: { sweepOnly: boolean; ladderDueDate: Date | null; nextReviewDate: Date | null }) => js([r.sweepOnly, ms(r.ladderDueDate), ms(r.nextReviewDate)]);
    const [u1, t1] = [await mem(rU.id), await mem(added!.id)];
    check("off: both stay spaced with their dates, only the marker cleared", u1.focus === "" && t1.focus === "" && dates(u1) === dates(lifted) && dates(t1) === dates(added!), [u1, t1]);
    await setFocus(userId, true);
    const on2 = await F.applyFocus(userId, MOD, at(T, 13));
    const [u2, t2] = [await mem(rU.id), await mem(added!.id)];
    check("C2/C4: focus on again — no dead end: both are marked fg, still spaced, no lift, no add, no date written",
      u2.focus === "fg" && t2.focus === "fg" && dates(u2) === dates(lifted) && dates(t2) === dates(added!) && on2.lifted === 0 && on2.added === 0 && on2.synced === 0, on2);
    await setFocus(userId, false);
    await F.applyFocus(userId, MOD, at(T, 14));
    check("…off again: the marks go, the dates stay", (await mem(rU.id)).focus === "" && dates(await mem(rU.id)) === dates(lifted) && (await mem(added!.id)).focus === "");
    // a re-map that names only the Median: the answered Varianz is background now, swept restorably
    await setFocus(userId, true);
    await prisma.conceptAttachment.update({ where: { id: kf.id }, data: { mapping: mappingJson([V1.uploadId], [{ units: [B.id] }]), version: { increment: 1 } } });
    await F.applyFocus(userId, MOD, at(T, 15));
    const u3 = await mem(rU.id);
    check("a bg wish: the answered row (spaced, a ladder) is swept as any spaced row (bg), its ladder kept", u3.focus === "bg" && u3.sweepOnly && ms(u3.ladderDueDate) === ms(lifted.ladderDueDate), u3);
    await setFocus(userId, false);
    await F.applyFocus(userId, MOD, at(T, 16));
    const u4 = await mem(rU.id);
    check("…and restored at focus off: spaced, its ladder as before", !u4.sweepOnly && u4.focus === "" && ms(u4.ladderDueDate) === ms(lifted.ladderDueDate), u4);

    const v = await world(prisma, "l1");
    const L = await v.lecture(v.T - 14);
    const C = await v.concept(L.id, "Standardabweichung");
    const [fa, fb, fc, fd] = [await v.fact(C, "T2"), await v.fact(C, "T3"), await v.fact(C, "T2"), await v.fact(C, "T2")];
    const [ra, rc, rd] = [await v.row(C, fa.id, BORN_SWEEP), await v.row(C, fc.id, BORN_SWEEP), await v.row(C, fd.id, BORN_SWEEP)];
    await v.attach(L.uploadId, mappingJson([L.uploadId], [{ units: [C.id] }]));
    await F.applyFocus(v.userId, MOD, at(v.T, 10));
    const add = await unit(fb.id);
    const attempt = async (unitId: string, data: Record<string, unknown>) => {
      const item = await prisma.conceptItem.create({ data: { userId: v.userId, ...MOD, lectureId: L.id, conceptId: C.id, family: "reverse_cue", lane: "breadth", text: "Was misst die Streuung?",
        secret: "{}", targets: js({ facts: [unitId], primary: { kind: "fact", id: unitId } }), dedupeKey: `l1-${unitId}`, status: "live" } });
      await prisma.conceptAttempt.create({ data: { userId: v.userId, itemId: item.id, clientAttemptId: `c-${unitId}`, studyDay: v.T, climbContext: "spaced", grader: "micro", ...data } });
    };
    await attempt(fb.id, { status: "pending", submittedAt: at(v.T, 11) });                                                     // still being graded
    await attempt(fa.id, { status: "graded", verdict: "correct", submittedAt: at(v.T, 9), signalSentAt: at(v.T, 10) });         // submitted before the lift, signalled with it
    await attempt(fc.id, { status: "void", submittedAt: at(v.T, 11) });                                                        // void: no answer
    await attempt(fd.id, { status: "pending", submittedAt: at(v.T, 9) });                                                      // before the lift, still being graded
    await setFocus(v.userId, false);
    const off = await F.applyFocus(v.userId, MOD, at(v.T, 12));
    const [a2, b2, c2, d2] = [await mem(ra.id), add ? await prisma.conceptMemory.findUnique({ where: { id: add.id } }) : null, await mem(rc.id), await mem(rd.id)];
    check("L1: an answer still being graded keeps the add row (spaced, unmarked) — never deleted under it", !!b2 && !b2.sweepOnly && b2.focus === "", b2);
    check("…one submitted before the lift and signalled at it keeps the lift spaced with its ladder", !a2.sweepOnly && a2.ladderDueDate !== null && a2.focus === "", a2);
    check("…one submitted before the lift and still being graded too (its grade will land on this row)", !d2.sweepOnly && d2.ladderDueDate !== null && d2.focus === "", d2);
    check("…a void attempt is none: that lift goes back to its born state", c2.sweepOnly && c2.ladderDueDate === null && c2.nextReviewDate === null && off.released === 4, { c2, off });
  }

  // §13 R1 merges
  console.log("§13 R1: merges with the real step 6, then focus off");
  {
    const w = await world(prisma, "c1a");
    const { T, at, userId } = w;
    const { Vnew, Aold, Anew } = await repeat(w);
    const f2 = await w.fact(Aold, "T3"), f1 = await w.fact(Anew, "T3");
    await w.attach(Vnew.uploadId, mappingJson([Vnew.uploadId], [{ units: [Anew.id] }]));
    await F.applyFocus(userId, MOD, at(T, 10));
    const add = await unit(f1.id);
    await w.answer(Anew, { kind: "fact", id: f1.id }, at(T, 11));
    await merge(w, Aold.id, Anew.id, [{ keepId: f2.id, goneId: f1.id }], at(T + 1, 1));
    const moved = await mem(add!.id);
    await setFocus(userId, false);
    await F.applyFocus(userId, MOD, at(T + 1, 12));
    const after = await prisma.conceptMemory.findUnique({ where: { id: add!.id } });
    check("C1 (a row moved onto its duplicate): the answered add row on the fact that stands survives focus off, spaced with its dates",
      moved.unitId === f2.id && moved.focus === "add" && !!after && !after.sweepOnly && after.focus === "" && ms(after.ladderDueDate) === ms(moved.ladderDueDate), { moved, after });
  }
  {
    const w = await world(prisma, "c1b");
    const { T, at, userId } = w;
    const { Vold, Aold, Anew } = await repeat(w);
    const f2 = await w.fact(Aold, "T3"), f1 = await w.fact(Anew, "T1");
    const r1 = await w.row(Anew, f1.id, studied(w, T + 4));
    for (const d of [T - 6, T - 5, T - 3]) await w.answer(Anew, { kind: "fact", id: f1.id }, at(d, 9));
    await w.attach(Vold.uploadId, mappingJson([Vold.uploadId], [{ units: [Aold.id] }]));
    await F.applyFocus(userId, MOD, at(T, 10));
    const add = await unit(f2.id);
    await merge(w, Aold.id, Anew.id, [{ keepId: f2.id, goneId: f1.id }], at(T + 1, 1));
    const replayed = await mem(add!.id);
    await setFocus(userId, false);
    await F.applyFocus(userId, MOD, at(T + 1, 12));
    const after = await prisma.conceptMemory.findUnique({ where: { id: add!.id } });
    check("C1 (the target's add row replayed over the source's studied T1 duplicate): kept at focus off — T1, spaced, its replayed ladder, no marker",
      replayed.tier === "T1" && !!after && after.tier === "T1" && !after.sweepOnly && after.ladderDueDate !== null && ms(after.ladderDueDate) === ms(replayed.ladderDueDate) && after.focus === "",
      { replayed, after, r1: await mem(r1.id) });
  }
  {
    const w = await world(prisma, "c1c");
    const { T, at, userId } = w;
    const { Vold, Aold, Anew } = await repeat(w);
    const f2 = await w.fact(Aold, "T2"), f1 = await w.fact(Anew, "T2");
    const r2 = await w.row(Aold, f2.id, BORN_SWEEP);
    await w.row(Anew, f1.id, { tier: "T2", ...studied(w, T + 4) });
    for (const d of [T - 6, T - 5, T - 3]) await w.answer(Anew, { kind: "fact", id: f1.id }, at(d, 9));
    await w.attach(Vold.uploadId, mappingJson([Vold.uploadId], [{ units: [Aold.id] }]));
    await F.applyFocus(userId, MOD, at(T, 10));
    await merge(w, Aold.id, Anew.id, [{ keepId: f2.id, goneId: f1.id }], at(T + 1, 1));
    const replayed = await mem(r2.id);
    await setFocus(userId, false);
    await F.applyFocus(userId, MOD, at(T + 1, 12));
    const after = await mem(r2.id);
    check("C1 (an up row replayed over his studied duplicate's answers): focus off keeps it spaced with that ladder — never nulled",
      replayed.focus === "up" && !after.sweepOnly && after.ladderDueDate !== null && ms(after.ladderDueDate) === ms(replayed.ladderDueDate) && after.focus === "", { replayed, after });
  }
  /** A born-sweep (or chronic) row on the older lecture's fact; the newer lecture's repeat lifted by its Kontrollfragen
   *  (unless `focus` false), answered after the lift when `answered`; then the merge and focus off. */
  const lifted = async (tag: string, o: { focus: boolean; answered?: boolean; chronic?: boolean }) => {
    const w = await world(prisma, tag);
    const { T, at, date, userId } = w;
    const { Vnew, Aold, Anew } = await repeat(w);
    const f2 = await w.fact(Aold, "T2"), f1 = await w.fact(Anew, "T2");
    const mine = await w.row(Aold, f2.id, o.chronic ? { ...BORN_SWEEP, phase: "review", reps: 2, ladderDueDate: date(T - 5) } : BORN_SWEEP);
    const theirs = await w.row(Anew, f1.id, BORN_SWEEP);
    if (o.focus) {
      await w.attach(Vnew.uploadId, mappingJson([Vnew.uploadId], [{ units: [Anew.id] }]));
      await F.applyFocus(userId, MOD, at(T, 10));
    }
    if (o.answered) await w.answer(Anew, { kind: "fact", id: f1.id }, at(T, 11));
    const upRow = await mem(theirs.id);
    await merge(w, Aold.id, Anew.id, [{ keepId: f2.id, goneId: f1.id }], at(T + 1, 1));
    const merged = await mem(mine.id);
    if (o.focus) { await setFocus(userId, false); await F.applyFocus(userId, MOD, at(T + 1, 12)); }
    return { upRow, merged, after: await mem(mine.id), snap: (await snapshot(prisma, userId)).get(`fact:${f2.id}`) };
  };
  {
    const keepCols = (s: string | undefined) => { const o = JSON.parse(s ?? "{}"); for (const k of ["id", "userId", "conceptId", "lectureId", "unitId", "createdAt"]) delete o[k]; return js(o); };
    const control = await lifted("c14-ctl", { focus: false });
    const c14 = await lifted("c14", { focus: true });
    check("C14/C3: the lifted duplicate turns the born-sweep survivor spaced — carrying the marker up and its focusAt in the same write",
      c14.upRow.focus === "up" && !c14.merged.sweepOnly && c14.merged.focus === "up" && ms(c14.merged.focusAt) === ms(c14.upRow.focusAt), c14.merged);
    check("…focus off (unanswered): the survivor is its born state again — sweep-only, no ladder, no due day — as the merge without a focus leaves it",
      c14.after.sweepOnly && c14.after.ladderDueDate === null && c14.after.nextReviewDate === null && c14.after.focus === "" && keepCols(c14.snap) === keepCols(control.snap),
      { after: keepCols(c14.snap), control: keepCols(control.snap) });
    const c3 = await lifted("c3-ans", { focus: true, answered: true });
    check("C3 answered: he studied the lifted copy, so the survivor stays spaced at focus off (its family's answer counts)",
      c3.merged.focus === "up" && !c3.after.sweepOnly && c3.after.ladderDueDate !== null && c3.after.focus === "", c3.after);
    const chrCtl = await lifted("chr-ctl", { focus: false, chronic: true });
    const chr = await lifted("chr", { focus: true, chronic: true });
    check("a chronic survivor (sweep-only with a ladder) is never turned by an unanswered lift: as the merge without a focus leaves it, its ladder kept",
      chr.merged.sweepOnly && chr.merged.focus === "" && ms(chr.merged.ladderDueDate) === ms(chrCtl.merged.ladderDueDate) && keepCols(chr.snap) === keepCols(chrCtl.snap),
      { chr: keepCols(chr.snap), ctl: keepCols(chrCtl.snap) });
  }
  {
    // with no marker anywhere: five survivor shapes, the rows as the code before this change wrote them (computed 2026-10-27
    // on HEAD 6373252's step 6, the same fixture)
    const w = await world(prisma, "nomarker");
    const { T, at, date, userId } = w;
    const { Aold: A2, Anew: A1 } = await repeat(w);
    const names = new Map<string, string>();
    const pair = async (n: string, keepTier: "T1" | "T2" | "T3", goneTier: "T1" | "T2" | "T3", mine: object | null, theirs: object | null, answers = 0) => {
      const keep = await w.fact(A2, keepTier), gone = await w.fact(A1, goneTier);
      names.set(keep.id, `${n}.keep`); names.set(gone.id, `${n}.gone`);
      if (mine) await w.row(A2, keep.id, { tier: keepTier, ...mine });
      if (theirs) await w.row(A1, gone.id, { tier: goneTier, ...theirs });
      for (let i = 0; i < answers; i++) await w.answer(A1, { kind: "fact", id: gone.id }, at(T - 6 + i, 9));
      return { keepId: keep.id, goneId: gone.id };
    };
    const chronic = { ...BORN_SWEEP, phase: "review", reps: 2, ladderDueDate: date(T - 5) };
    const pairs = [
      await pair("S1", "T2", "T2", BORN_SWEEP, studied(w, T + 4), 3), await pair("S2", "T2", "T1", chronic, studied(w, T + 6), 2),
      await pair("S3", "T2", "T1", studied(w, T + 3), BORN_SWEEP), await pair("S4", "T2", "T2", null, studied(w, T + 5), 1), await pair("S5", "T2", "T2", BORN_SWEEP, BORN_SWEEP),
    ];
    const tally = await merge(w, A2.id, A1.id, pairs, at(T + 1, 1));
    const d = (x: Date | null) => (x ? (dayOf(x) as number) - T : null);
    const out = (await prisma.conceptMemory.findMany({ where: { userId } })).map((r) => [names.get(r.unitId), r.conceptId === A2.id ? "A2" : "A1", r.tier, r.sweepOnly, r.muted, r.phase,
      r.reps, r.stability, d(r.ladderDueDate), d(r.nextReviewDate), r.examId, d(r.windowDay), r.focus, r.focusAt]).sort((a, b) => String(a[0]).localeCompare(String(b[0])));
    const HEAD = js({ tally: { rows: 1, warnings: [] }, out: [
      ["S1.gone", "A1", "T2", false, true, "review", 3, 6, 4, 4, null, null, "", null], ["S1.keep", "A2", "T2", false, false, "review", 1, 1, 2, 2, null, null, "", null],
      ["S2.gone", "A1", "T1", false, true, "review", 3, 6, 6, 6, null, null, "", null], ["S2.keep", "A2", "T1", false, false, "learning", 0, 1, 1, 1, null, null, "", null],
      ["S3.gone", "A1", "T2", true, true, "new", 0, 1, null, null, null, null, "", null], ["S3.keep", "A2", "T2", false, false, "review", 3, 6, 3, 3, null, null, "", null],
      ["S4.keep", "A2", "T2", false, false, "review", 3, 6, 5, 5, null, null, "", null], ["S5.gone", "A1", "T2", true, true, "new", 0, 1, null, null, null, null, "", null],
      ["S5.keep", "A2", "T2", true, false, "new", 0, 1, null, null, null, null, "", null],
    ] });
    check("no marker anywhere: step 6 writes exactly what it wrote before (five shapes: turned, chronic turned, raised, moved, both born)",
      js({ tally: { rows: tally.rows, warnings: tally.warnings }, out }) === HEAD, out);
  }

  // §14 B3
  console.log("§14 B3: a T1 concept is never background, a T1 row never swept");
  {
    const w = await world(prisma, "b3");
    const { T, at, userId } = w;
    const V1 = await w.lecture(T - 14);
    const A = await w.concept(V1.id, "Median"), B = await w.concept(V1.id, "Spannweite", { tier: "T2" }), C = await w.concept(V1.id, "Varianz", { tier: "T1" });
    const fA = await w.fact(A, "T2");
    await w.row(A, fA.id, studied(w, T + 5));
    const [fB1, fB2, fC] = [await w.fact(B, "T1"), await w.fact(B, "T2"), await w.fact(C, "T2")];
    const [rB1, rB2, rC] = [await w.row(B, fB1.id, studied(w, T + 4)), await w.row(B, fB2.id, { tier: "T2", ...studied(w, T + 6) }), await w.row(C, fC.id, { tier: "T2", ...studied(w, T + 7) })];
    await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [A.id] }]));
    const on = await F.applyFocus(userId, MOD, at(T, 10));
    const [b1, b2, c] = [await mem(rB1.id), await mem(rB2.id), await mem(rC.id)];
    check("the T2 concept's T2 row is swept (bg); its T1 row stays spaced, unmarked; the T1 concept's rows are untouched",
      b2.focus === "bg" && b2.sweepOnly && !b1.sweepOnly && b1.focus === "" && !c.sweepOnly && c.focus === "" && c.version === rC.version && on.swept === 1, { on, b1, b2, c });
  }

  // §15 L3
  console.log("§15 L3: lifts and adds before a near exam");
  {
    const intakes = async (tag: string, examIn: number | null) => {
      const w = await world(prisma, tag);
      const { T, at, userId } = w;
      const V1 = await w.lecture(T - 14);
      const A = await w.concept(V1.id, "Quartile");
      const rows = [];
      for (let i = 0; i < 4; i++) rows.push(await w.row(A, (await w.fact(A, "T2")).id, BORN_SWEEP));
      const t3 = await w.fact(A, "T3");
      if (examIn !== null) await w.exam(T + examIn);
      await w.attach(V1.uploadId, mappingJson([V1.uploadId], [{ units: [A.id] }]));
      await F.applyFocus(userId, MOD, at(T, 10));
      const got = [...(await Promise.all(rows.map((r) => mem(r.id)))), await unit(t3.id)];
      return got.map((r) => (r ? [(dayOf(r.ladderDueDate) as number) - T, (dayOf(r.nextReviewDate) as number) - T, r.focus] : null));
    };
    const far = await intakes("l3-far", null), near = await intakes("l3-near", 4);
    check("without an exam: T2's spread (+2 … +5), the add at +2", js(far) === js([[2, 2, "up"], [3, 3, "up"], [4, 4, "up"], [5, 5, "up"], [2, 2, "add"]]), far);
    check("an exam on day +4 (Friday): every lift and the add by E − 2 (Wednesday, +2), both dates alike", js(near) === js([[2, 2, "up"], [2, 2, "up"], [2, 2, "up"], [2, 2, "up"], [2, 2, "add"]]), near);
  }

  // §16 the sole core
  console.log("§16 a Kern's sole core fact its core row carries is no gap");
  {
    const w = await world(prisma, "sole");
    const { T, at, date, userId } = w;
    const L1 = await w.lecture(T - 14, "Lagemaße");
    const src = await prisma.conceptSource.create({ data: { userId, uploadId: L1.uploadId, ordinal: 1, name: "VL3 Lagemaße.pdf", mimeType: "application/pdf", format: "pdf", pageCount: 3,
      semester: MOD.semester, subjectMain: MOD.subjectMain, sha256: "sha-sole" } });
    await prisma.conceptSourcePage.create({ data: { sourceId: src.id, userId, page: 3, title: "Lagemaße", words: 20,
      text: ["Lagemaße", "Ein Lagemaß ist ein Kennwert für das Zentrum einer Verteilung.", "Die Spannweite ist die Differenz aus Maximum und Minimum."].join("\n") } });
    const K = await w.concept(L1.id, "Lagemaße", { kern: true, buildState: "built", pageFrom: 3, pageTo: 3 });
    await w.fact(K, "T3", { sourceId: src.id, page: 3, subject: "Lagemaß", relation: "ist", value: "ein Kennwert für das Zentrum einer Verteilung",
      text: "Ein Lagemaß ist ein Kennwert für das Zentrum einer Verteilung.", anchor: "Ein Lagemaß ist ein Kennwert für das Zentrum einer Verteilung" });
    await w.row(K, K.id, { unitKind: "core", phase: "review", stability: 20, reps: 3, lastReviewAt: at(T - 4), ladderDueDate: date(T + 12), nextReviewDate: date(T + 12) });
    await w.attach(L1.uploadId, mappingJson([L1.uploadId], [{ units: [K.id] }]));
    const passes = [await F.applyFocus(userId, MOD, at(T, 10)), await F.applyFocus(userId, MOD, at(T, 11))];
    check("the sole core fact (T3, carried by the core row) sends the Kern to syncUnitRows on no pass, nothing added",
      passes.every((p) => p.synced === 0 && p.added === 0) && (await prisma.conceptMemory.count({ where: { userId } })) === 1, passes);
    const fEx = await w.fact(K, "T3", { sourceId: src.id, page: 3, facet: "example", subject: "Spannweite", relation: "ist", value: "die Differenz aus Maximum und Minimum",
      text: "Die Spannweite ist die Differenz aus Maximum und Minimum.", anchor: "Die Spannweite ist die Differenz aus Maximum und Minimum" });
    const third = await F.applyFocus(userId, MOD, at(T, 12));
    check("…a second T3 fact of it is a real gap: synced once, its add row created", third.synced === 1 && third.added === 1 && (await unit(fEx.id))?.focus === "add", third);
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
