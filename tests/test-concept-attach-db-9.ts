// @suite conceptattachdb
/**
 * The attachment focus on the database, part 9 — a background copy in a merge (second review S1, 2026-10-28), run with
 * `npm run test:conceptattachdb`; beside tests/test-concept-attach-db-6.ts §13 (R1 merges), split off at its size cap. A
 * throwaway SQLite through `prisma db push`, no dotenv, no Turso, no model call; statistics only (root rule 12).
 *   §13b the REAL step 6 (`concept-merge-units.ts › standSurvivor`): the newer lecture's Kontrollfragen leave its copy of a
 *        repeated concept out, so the focus sweeps that copy (`bg`); the night merges it into the older lecture's
 *        sweep-only survivor — born sweep, chronic or T3 —, the copy answered and not. Each is compared with the same
 *        world without an attachment: the survivor stands as that merge leaves it (spaced, replayed), no marker carried,
 *        with the focus still on (the night's pass after the merges) and after focus off. While the survivor's own concept
 *        is a background wish (Kontrollfragen on the older lecture too) the next pass sweeps it with its own `bg`, and
 *        focus off brings it back to the control. A spaced survivor the focus swept too stays as it is — its plan never
 *        re-planned by the merge — and its own `bg` restores it to the control.
 */
import { BORN_SWEEP, MOD, check, failures, mappingJson, openDb, snapshot, world } from "./concept-attach-db-harness";

const js = (x: unknown) => JSON.stringify(x);

async function main() {
  const db = await openDb("concept-attach-db-9");
  try {
    await run(db);
  } finally {
    await db.close();
  }
  if (failures()) { console.error(`\n${failures()} check(s) failed`); process.exit(1); }
  console.log("\nconceptattachdb (tests/test-concept-attach-db-9.ts: a background copy in a merge): all checks passed");
}

type Survivor = "born" | "chronic" | "t3" | "spaced";

async function run({ prisma }: Awaited<ReturnType<typeof openDb>>) {
  const F = await import("../src/lib/concepts/concept-focus-store");
  const U = await import("../src/lib/concepts/concept-merge-units");
  const MS = await import("../src/lib/concepts/concept-merge-store");
  const mem = (id: string) => prisma.conceptMemory.findUniqueOrThrow({ where: { id } });
  const ms = (d: Date | null | undefined) => (d ? d.getTime() : null);
  type W = Awaited<ReturnType<typeof world>>;
  /** Merge step 6 as `applyMerge` runs it (as tests/test-concept-attach-db-6.ts › merge): the source merged into the
   *  target (the older lecture's), the gone fact a code duplicate of the fact that stands, then `moveMemoryRows`. */
  const merge = async (w: W, targetId: string, sourceId: string, pair: { keepId: string; goneId: string }, now: Date) => {
    const ends = await MS.mergeEndRows(w.userId, [targetId, sourceId]);
    const o = MS.orderEnds(ends.get(targetId)!, ends.get(sourceId)!);
    if (o.target.id !== targetId) throw new Error("fixture: orderEnds picked another target");
    await prisma.concept.update({ where: { id: sourceId }, data: { mergedIntoId: targetId } });
    await prisma.conceptFact.update({ where: { id: pair.goneId }, data: { status: "duplicate", dupOfId: pair.keepId } });
    const tally = { rows: 0, items: 0, sets: 0, procedures: 0, edges: 0, kern: false, warnings: [] as string[] };
    await U.moveMemoryRows({ userId: w.userId, target: o.target, source: o.source, now, revFrom: 99, handles: [], tally }, [{ ...pair, refine: false }]);
  };
  /** The survivor's row without the columns that name its place (the snapshot drops the focus bookkeeping). */
  const keepCols = (s: string | undefined) => { if (!s) throw new Error("fixture: the survivor has no row"); const o = JSON.parse(s); for (const k of ["id", "userId", "conceptId", "lectureId", "unitId", "createdAt"]) delete o[k]; return js(o); };

  /**
   * Two lectures repeating „Streuung“: the older one's fact (`keep`) has a row of shape `survivor` (sweep-only, or a
   * fresh spaced one with its intake day), the newer one's (`gone`) a spaced T2 row — studied (three answers) when
   * `answered`, else fresh from its upload. With `focus` the newer lecture's Kontrollfragen name only its „Median“ (so its
   * „Streuung“ is swept), with `bgOld` the older lecture's name only its „Modus“ too (so the survivor's concept is a
   * background wish). Then the merge at T + 1, the night's pass with the focus still on, and focus off.
   */
  const scene = async (tag: string, o: { survivor: Survivor; answered: boolean; focus: boolean; bgOld?: boolean }) => {
    const w = await world(prisma, tag);
    const { T, at, date, userId } = w;
    const Vold = await w.lecture(T - 14), Vnew = await w.lecture(T - 7, "Lagemaße");
    const Aold = await w.concept(Vold.id, "Streuung"), Anew = await w.concept(Vnew.id, "Streuung");
    const B = await w.concept(Vnew.id, "Median"), C = await w.concept(Vold.id, "Modus");
    const keep = await w.fact(Aold, o.survivor === "t3" ? "T3" : "T2"), gone = await w.fact(Anew, "T2");
    const [fb, fc] = [await w.fact(B, "T2"), await w.fact(C, "T2")];
    const mineShape = o.survivor === "chronic" ? { ...BORN_SWEEP, phase: "review", reps: 2, ladderDueDate: date(T - 5) } : o.survivor === "t3" ? { ...BORN_SWEEP, tier: "T3" }
      : o.survivor === "spaced" ? { tier: "T2", phase: "new", stability: 1, reps: 0, ladderDueDate: date(T + 3), nextReviewDate: date(T + 3) } : BORN_SWEEP;
    const mine = await w.row(Aold, keep.id, mineShape);
    const theirs = await w.row(Anew, gone.id, o.answered
      ? { tier: "T2", phase: "review", stability: 6, reps: 3, lastReviewAt: at(T - 3, 9), ladderDueDate: date(T + 6), nextReviewDate: date(T + 6) }
      : { tier: "T2", phase: "new", stability: 1, reps: 0, ladderDueDate: date(T + 2), nextReviewDate: date(T + 2) });
    if (o.answered) for (const d of [T - 6, T - 5, T - 3]) await w.answer(Anew, { kind: "fact", id: gone.id }, at(d, 9));
    await w.row(B, fb.id, { tier: "T2", phase: "review", stability: 6, reps: 3, ladderDueDate: date(T + 5), nextReviewDate: date(T + 5) });
    await w.row(C, fc.id, { tier: "T2", phase: "review", stability: 6, reps: 3, ladderDueDate: date(T + 4), nextReviewDate: date(T + 4) });
    if (o.focus) {
      await w.attach(Vnew.uploadId, mappingJson([Vnew.uploadId], [{ units: [B.id] }]));
      if (o.bgOld) await w.attach(Vold.uploadId, mappingJson([Vold.uploadId], [{ units: [C.id] }]));
      await F.applyFocus(userId, MOD, at(T, 10));
    }
    const [swept, sweptMine] = [await mem(theirs.id), await mem(mine.id)];
    await merge(w, Aold.id, Anew.id, { keepId: keep.id, goneId: gone.id }, at(T + 1, 1));
    await F.reconcileFocus(userId, at(T + 1, 2));
    const night = await mem(mine.id), nightSnap = (await snapshot(prisma, userId)).get(`fact:${keep.id}`);
    if (o.focus) {
      await prisma.conceptAttachment.updateMany({ where: { userId }, data: { focusOn: false, version: { increment: 1 } } });
      await F.applyFocus(userId, MOD, at(T + 1, 12));
    }
    return { swept, sweptMine, night, nightSnap, after: await mem(mine.id), snap: (await snapshot(prisma, userId)).get(`fact:${keep.id}`) };
  };

  // §13b a background copy in a merge
  console.log("§13b S1: a swept (bg) copy merged into a sweep-only survivor stands as the spaced row it was");
  const shapes: [Survivor, boolean][] = [["born", true], ["born", false], ["chronic", true], ["chronic", false], ["t3", true], ["t3", false]];
  const controls = new Map<string, Awaited<ReturnType<typeof scene>>>();
  for (const [survivor, answered] of shapes) {
    const name = `${survivor}-${answered ? "ans" : "fresh"}`;
    const ctl = await scene(`${name}-ctl`, { survivor, answered, focus: false });
    const foc = await scene(name, { survivor, answered, focus: true });
    controls.set(name, ctl);
    check(`${name}: fixture — the focus swept the newer copy (bg, sweep-only, its ladder kept); without it the merge turns the survivor spaced`,
      foc.swept.focus === "bg" && foc.swept.sweepOnly && foc.swept.ladderDueDate !== null && !ctl.after.sweepOnly && ctl.after.ladderDueDate !== null, { swept: foc.swept, ctl: ctl.after });
    check(`${name}: the focus still on (the night's pass after the merge) — the survivor stands as without the focus: spaced, its replayed dates, no marker`,
      !foc.night.sweepOnly && foc.night.focus === "" && keepCols(foc.nightSnap) === keepCols(ctl.nightSnap), { foc: keepCols(foc.nightSnap), ctl: keepCols(ctl.nightSnap) });
    check(`${name}: …and after focus off, as the merge without a focus leaves it`,
      foc.after.focus === "" && keepCols(foc.snap) === keepCols(ctl.snap), { foc: keepCols(foc.snap), ctl: keepCols(ctl.snap) });
  }
  for (const [survivor, answered] of [["born", true], ["chronic", false]] as [Survivor, boolean][]) {
    const name = `${survivor}-${answered ? "ans" : "fresh"}`;
    const ctl = controls.get(name)!;
    const foc = await scene(`${name}-bgold`, { survivor, answered, focus: true, bgOld: true });
    check(`${name}, the survivor's concept a background wish too: the next pass sweeps it with its own bg (its replayed ladder kept, no due day)`,
      foc.night.focus === "bg" && foc.night.sweepOnly && foc.night.nextReviewDate === null && ms(foc.night.ladderDueDate) === ms(ctl.night.ladderDueDate), foc.night);
    check(`${name}, …and focus off restores it: as the merge without a focus leaves it`,
      !foc.after.sweepOnly && foc.after.focus === "" && keepCols(foc.snap) === keepCols(ctl.snap), { foc: keepCols(foc.snap), ctl: keepCols(ctl.snap) });
  }
  for (const answered of [false, true]) {
    const name = `spaced-${answered ? "ans" : "fresh"}`;
    const ctl = await scene(`${name}-ctl`, { survivor: "spaced", answered, focus: false });
    const foc = await scene(`${name}-bgold`, { survivor: "spaced", answered, focus: true, bgOld: true });
    check(`${name}: fixture — the focus swept both rows (bg, sweep-only, their ladders kept)`,
      foc.sweptMine.focus === "bg" && foc.sweptMine.sweepOnly && ms(foc.sweptMine.ladderDueDate) === ms(ctl.sweptMine.ladderDueDate) && foc.swept.focus === "bg" && foc.swept.sweepOnly, foc.sweptMine);
    check(`${name}: a survivor the focus swept too stays as it is through the merge (its own bg, its ladder as without the focus — never re-planned)`,
      foc.night.focus === "bg" && foc.night.sweepOnly && ms(foc.night.ladderDueDate) === ms(ctl.night.ladderDueDate) && foc.night.phase === ctl.night.phase && foc.night.reps === ctl.night.reps, { foc: foc.night, ctl: ctl.night });
    check(`${name}: …and focus off restores it: as the merge without a focus leaves it`,
      !foc.after.sweepOnly && foc.after.focus === "" && keepCols(foc.snap) === keepCols(ctl.snap), { foc: keepCols(foc.snap), ctl: keepCols(ctl.snap) });
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
