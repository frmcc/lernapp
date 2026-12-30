/**
 * „Aufholen“ on the database (owner, 2026-11-28; docs/concepts-exam.md › "Aufholen"): what the night parked before he was
 * ever asked it, and how switching „Aufholen“ on brings it back into his days.
 *
 * The night's chronic debt (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`) makes a unit sweep-only when it
 * waited its study days — whether he studied or not. He uploaded 110 lectures and answered 19 questions: 906 units were
 * parked unasked, and a parked unit returns only in the sweep days before its module's exam, never without an exam date.
 * `parkedUnasked` names exactly those rows: a fact or set row of tier T1 or T2, sweep-only, never answered, still
 * carrying its intake day (`ladderDueDate` — `markSweepOnly` keeps it; a unit BORN for the sweeps has none), and not in
 * the attachment focus's hands (`focus` "" or the strict rest's marker; a `bg` row is the focus's own sweep and stays).
 *
 * `restoreParked` is the one write of the switch: `sweepOnly` off and the due day re-derived from the pristine intake day
 * as the attempt writer derives it (`concept-dial-schedule.ts › derivedDay`: the study-day mask, an exam's window and
 * floor) — root rule 4: `ladderDueDate` is never touched, and the night's own demotion remains its exact inverse. Rows of
 * one intake day share a due instant, so the write is one `updateMany` per such group, never one per row and never a
 * `$transaction` (root rule 5). Idempotent: a second run finds nothing parked. Then the module's focus is
 * written (`concept-focus-store.ts › applyFocus`): a restored row his attached Kontrollfragen keep in their background
 * goes there at once (`bg`, the focus's own sweep) instead of waiting for the night's pass.
 *
 * Every parked row of the module is restored, also one another switch rests („Nur T1“ a T2 row, the pause, a past
 * module): that rest is a view, and when its switch goes the row is simply back. The numbers he reads count only what
 * reaches his days: `parkedCounts` leaves out what a switch rests, `CatchUpResult.planned` also what the focus took.
 *
 * While the switch is on the night parks nothing of the module (`concept-t1-only.ts › catchUpOn`); the planner still
 * starts at most its intake cap a day and lists the rest as not planned today — nothing is forced into a day.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { derivedDay, instantOn } from "@/lib/concepts/concept-dial-schedule";
import { readLectures, type LectureLite } from "@/lib/concepts/concept-dial-stale";
import { applyFocus } from "@/lib/concepts/concept-focus-store";
import { dialPlanningFor } from "@/lib/concepts/concept-memory-events";
import { readT1OnlySafely, restsUnderT1Only, withoutResting, type T1OnlyMap } from "@/lib/concepts/concept-t1-only";
import { moduleKeyOf } from "@/lib/concepts/library-sync";

type Module = { semester: number; subjectMain: string };
const ID_CHUNK = 400;
/** The columns the rest rule reads (`concept-t1-only.ts › T1OnlyRow`). */
const REST_COLUMNS = { semester: true, subjectMain: true, unitKind: true, tier: true, focus: true, sweepOnly: true } as const;

/** The rows the night parked before he ever answered them (see the file header); `module`: one module's, else every
 *  module's of the account. */
export function parkedUnasked(userId: string, module?: Module): Prisma.ConceptMemoryWhereInput {
  return {
    userId, ...(module ? { semester: module.semester, subjectMain: module.subjectMain } : {}),
    unitKind: { in: ["fact", "set"] }, tier: { in: ["T1", "T2"] }, sweepOnly: true, muted: false, focus: { in: ["", "rest"] },
    phase: "new", reps: 0, lastReviewAt: null, ladderDueDate: { not: null },
  };
}

/**
 * How many such rows „Aufholen“ would bring into his days, by module key (a module without one has no entry): one grouped
 * count, less the groups another switch of the module rests (`t1`: his switches with the past modules merged in). A row
 * his attached Kontrollfragen would take to their background at once is still counted — only the focus plan knows it, and
 * a library read never runs that; `restoreParked` reports the exact number.
 */
export async function parkedCounts(userId: string, t1: T1OnlyMap): Promise<Map<string, number>> {
  const groups = await prisma.conceptMemory.groupBy({ by: ["semester", "subjectMain", "unitKind", "tier", "focus"], where: parkedUnasked(userId), _count: { _all: true } });
  const out = new Map<string, number>();
  for (const g of groups) {
    if (restsUnderT1Only({ ...g, sweepOnly: false }, t1)) continue;
    out.set(moduleKeyOf(g), (out.get(moduleKeyOf(g)) ?? 0) + g._count._all);
  }
  return out;
}

/** What one „Aufholen“ did: `restored` rows left the night's parking; `planned` of them are in his daily practice now —
 *  not the ones another switch of the module rests, nor the ones his attached Kontrollfragen keep in their background. */
export interface CatchUpResult { restored: number; planned: number }

/**
 * Brings the parked, never-asked rows of `modules` back into daily practice (see the file header). The switch's caller
 * re-plans the windows afterwards (`concept-dial-schedule.ts › recomputeUserWindows`), as after every scope switch. A row
 * another writer changed meanwhile no longer matches `parkedUnasked` and is left as it is. Reads: each module's parked
 * rows, his lectures once; writes: one `updateMany` per due instant across the modules (an intake day is stored at its
 * day start, so the rows of one day share it), in id chunks.
 */
export async function restoreParked(userId: string, modules: readonly Module[], now: Date): Promise<CatchUpResult> {
  const planning = dialPlanningFor(userId, now);
  const out: CatchUpResult = { restored: 0, planned: 0 }, touched: string[] = [], hit: Module[] = [];
  const groups = new Map<number | null, string[]>();
  let reads: { isStudy: (day: number) => boolean; lectures: Map<string, LectureLite> } | null = null;
  for (const m of new Map(modules.map((x) => [moduleKeyOf(x), x])).values()) {
    const rows = await prisma.conceptMemory.findMany({ where: parkedUnasked(userId, m), orderBy: { id: "asc" } });
    if (!rows.length) continue;
    reads ??= { isStudy: (await planning.study()).isStudy, lectures: await readLectures(userId) };
    const mod = await planning.module(m.semester, m.subjectMain);
    for (const row of rows) {
      const next = { ...row, sweepOnly: false };
      const day = derivedDay(next, { mod, lectureDay: reads.lectures.get(row.lectureId)?.day ?? planning.today }, planning.today, reads.isStudy);
      const at = day === null ? null : instantOn(next, day).getTime();
      groups.set(at, [...(groups.get(at) ?? []), row.id]);
    }
    hit.push(m);
    touched.push(...rows.map((r) => r.id));
  }
  for (const [at, ids] of groups) {
    for (let i = 0; i < ids.length; i += ID_CHUNK) {
      const res = await prisma.conceptMemory.updateMany({
        where: { ...parkedUnasked(userId), id: { in: ids.slice(i, i + ID_CHUNK) } },
        data: { sweepOnly: false, nextReviewDate: at === null ? null : new Date(at), version: { increment: 1 } },
      });
      out.restored += res.count;
    }
  }
  if (!out.restored) return out;
  for (const m of hit) await applyFocus(userId, m, now);
  const t1 = await readT1OnlySafely(userId, now);
  for (let i = 0; i < touched.length; i += ID_CHUNK) {
    const live = await prisma.conceptMemory.findMany({ where: { userId, id: { in: touched.slice(i, i + ID_CHUNK) }, sweepOnly: false, muted: false }, select: REST_COLUMNS });
    out.planned += withoutResting(live, t1).length;
  }
  return out;
}
