/**
 * The exam layer's date writer of the Konzept-Lernen team engine (book §5.4.7, §5.4.9; docs/concepts-exam.md): window
 * refreshes, recognition sweeps and Teil I → II pulls re-planned per module, the study-day mask re-derived over a day range,
 * an exam edit's twin, and the deck heal that keeps all of it current.
 *
 * Root rule 4: this file writes `nextReviewDate`, `examId`, `windowDay`, `windowDoneAt`, `pullDay` and `pullReason`, never
 * `ladderDueDate`. Every due day it derives is `concept-memory.ts › deriveNextDay` over the stored ladder, window and pull
 * with the floor of `› derivedFloorDay` (the unit's next exam as of today, the target read on its last review day: the rule
 * of `concept-memory-store.ts › place`), so without window and pull the day is the masked ladder; a day equal to the ladder
 * day writes the stored `ladderDueDate` instant, so deleting an exam restores `nextReviewDate` byte-identically, an adopted
 * non-midnight instant included. Sweep days are the one date not derived: `concept-window.ts › placeSweeps` places them.
 * Root rule 5: one compare-and-set per row on `version` (a miss re-reads, keeps what another writer changed since and
 * derives again), never a transaction around rows; every query scoped by userId. Reads: `concept-dial-stale.ts`.
 */
// SECTIONS (grep "^// §"): §1 one row's write · §2 windows and sweeps · §3 Teil I → II pulls · §4 masks, exam edits, the deck heal
import type { ConceptMemory, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { budgetFor } from "@/lib/concepts/concept-calendar";
import { berlinDateOfDay } from "@/lib/concepts/concept-days";
import {
  TEIL_PULL, coreInfo, dependsOnTargets, moduleKey, moduleOfKey, plannedExam, readDialReads, readLectures, stampedDay, staleScan,
  teilPullCandidates, unitDayAt, windowMinutes, windowStamp, type DialReads, type StaleScan,
} from "@/lib/concepts/concept-dial-stale";
import { deriveNextDay, derivedFloorDay } from "@/lib/concepts/concept-memory";
import { covers, dayOf, dialPlanningFor, isForegroundRow, stateOf, type DialModule, type DialPlanning } from "@/lib/concepts/concept-memory-events";
import { placeUserMocks, type MockPlacementResult } from "@/lib/concepts/concept-mock-placement";
import { MASK_DAYS } from "@/lib/concepts/concept-profile-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { withoutResting } from "@/lib/concepts/concept-t1-only";
import { placeSweeps, placeWindowReviews, planTeilPrereqPulls, unitExamFor, type SweepUnit, type TeilUnit, type WindowUnit } from "@/lib/concepts/concept-window";

const P = CONCEPT_POLICY;
type Row = ConceptMemory;
type Patch = Partial<Pick<Row, "examId" | "windowDay" | "windowDoneAt" | "pullDay" | "pullReason" | "nextReviewDate">>;
const PATCH_KEYS = ["examId", "windowDay", "windowDoneAt", "pullDay", "pullReason", "nextReviewDate"] as const;
/** Where a unit's derived day is read from: its module's exams and its lecture's study day. */
export interface UnitPlace { mod: DialModule; lectureDay: number }
type IsStudy = (day: number) => boolean;

export interface WindowsResult {
  /** The modules re-planned ("<semester>|<subjectMain>", sorted): near ∪ stale, the stale ones only with `staleOnly`. */
  modules: string[];
  /** Rows whose due day moved. */
  rescheduled: number;
  /** Window refreshes no day could take („Klausurauffrischungen ohne freien Tag“) and sweep units likewise. */
  unplaced: number; missed: number;
  /** Teil I → II pulls placed, and pulls released because no Teil II exam lies ahead any more. */
  pulls: number; released: number;
}

// §1 one row's write

const unitKey = (r: Pick<Row, "unitKind" | "unitId">): string => `${r.unitKind}:${r.unitId}`;
const same = (a: unknown, b: unknown): boolean => (a instanceof Date ? a.getTime() : a ?? null) === (b instanceof Date ? b.getTime() : b ?? null);

/** The stored instant of due day `day` on `row`: the ladder's own instant on its own day (an adopted 14:37 stays 14:37), the
 *  stored due instant when the day did not change, else the Berlin day start. */
export function instantOn(row: Pick<Row, "ladderDueDate" | "nextReviewDate">, day: number): Date {
  if (row.ladderDueDate && dayOf(row.ladderDueDate) === day) return row.ladderDueDate;
  return row.nextReviewDate && dayOf(row.nextReviewDate) === day ? row.nextReviewDate : berlinDateOfDay(day);
}

/** A day column's new value: the stored instant when the day is unchanged, else the Berlin day start (null clears it). */
const dayColumn = (stored: Date | null, day: number | null): Date | null => (day === null ? null : stored && dayOf(stored) === day ? stored : berlinDateOfDay(day));

/** The due day of a stored row by the attempt writer's rule (`concept-memory-store.ts › place`): its ladder masked to a
 *  study day, its open window and pull, the exam snap or sweep floor of its next exam as of `today` at the target of its
 *  last review day. Null without a ladder day. */
export function derivedDay(row: Row, at: UnitPlace, today: number, isStudy: IsStudy): number | null {
  const s = stateOf(row);
  if (s.ladderDay === null) return null;
  const target = unitDayAt(at.mod, at.lectureDay, s.kind, s.tier, s.lastReviewDay ?? today).target;
  const floorDay = derivedFloorDay(s, unitExamFor(at.lectureDay, at.mod.exams, today)?.day ?? null, target, P.memory);
  return deriveNextDay({
    ladderDay: s.ladderDay, lastReviewDay: s.lastReviewDay, windowDay: dayOf(row.windowDay), windowDone: row.windowDoneAt !== null,
    pullDay: dayOf(row.pullDay), pullDone: row.pullDoneAt !== null, floorDay,
  }, isStudy);
}

/**
 * One row's change (root rules 4, 5): `patch` over the stored columns, then — with `derive` — the due day derived from the
 * patched row; written by a compare-and-set on `version`. A miss re-reads the row: a patched column another writer changed
 * since `read` keeps that writer's value, and the day is derived again from what is stored now; a row muted, demoted or gone
 * meanwhile is left to the next re-plan. `ladderDueDate` is never among the columns. A sweep-only row keeps its `updatedAt`:
 * the day view dates a demotion by it (`concept-plan-queries.ts › dayView`, P12-SPEC-03).
 */
async function writeRow(userId: string, read: Row, patch: Patch, derive: ((row: Row) => number | null) | null): Promise<{ wrote: boolean; moved: boolean }> {
  let row = read;
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const next: Row = { ...row };
    for (const k of PATCH_KEYS) if (k in patch && same(row[k], read[k])) Object.assign(next, { [k]: patch[k] });
    if (derive) {
      const day = derive(next);
      if (day !== null) next.nextReviewDate = instantOn(next, day);
    }
    const data: Prisma.ConceptMemoryUpdateManyMutationInput = {};
    for (const k of PATCH_KEYS) if (!same(next[k], row[k])) Object.assign(data, { [k]: next[k] });
    if (!Object.keys(data).length) return { wrote: false, moved: false };
    if (row.sweepOnly) data.updatedAt = row.updatedAt;
    const cas = await prisma.conceptMemory.updateMany({ where: { id: row.id, userId, version: row.version }, data: { ...data, version: { increment: 1 } } });
    if (cas.count) return { wrote: true, moved: "nextReviewDate" in data };
    const fresh = await prisma.conceptMemory.findFirst({ where: { id: read.id, userId } });
    if (!fresh || fresh.muted || fresh.sweepOnly !== read.sweepOnly) return { wrote: false, moved: false };
    row = fresh;
  }
  return { wrote: false, moved: false };
}

// §2 windows and sweeps

/**
 * A sweep-only row's due day is still the sweep day the layer placed — not the day the attempt writer derived once he swept
 * it, which lies on or before its new ladder day — when the row has no ladder (a T2 sweep unit never reviewed) or the day
 * lies after its ladder day (a demoted row's overdue plan).
 */
function sweepDayStands(r: Row): boolean {
  const next = dayOf(r.nextReviewDate), ladder = dayOf(r.ladderDueDate);
  return next !== null && (ladder === null || next > ladder);
}

/**
 * Re-plans the window refreshes and sweeps of `modules` (book §5.4.7). Window units are the non-sweep rows with a ladder day
 * (a muted row is none: an adopted core he muted keeps its window as it was, P13 review r2); each gets `alignWindow` against
 * its planned exam with the exam day its profile's stamp records, an arrived placement stays, a future one is released and
 * placed again by `placeWindowReviews` on the day with the most room — 0.6 × the day's budget less the planned or ready
 * mocks of that day and the open refreshes of the modules not re-planned here (a row in the focus's foreground,
 * `isForegroundRow`, goes as a `focus` unit: always refreshed, ranked with the cores). Sweep-only rows go to `placeSweeps` in
 * lecture order: placed → its day and exam; kept and done stay; missed → no day when it held a future one; one placed for
 * an exam no longer planned, not reviewed since → no day, no exam. Changed rows by CAS; the near exams' linked profiles
 * are stamped "<examId>#<E>" afterwards. [P15 review r2 SPEC-01] A fact row whose fact stands `conflicted` is neither placed
 * nor counted (as `concept-plan-load.ts › loadPlanData` skips it): its dates wait as they are until he picks a side.
 * [owner, 2026-11-01] Neither is a row his „Nur T1“ module rests (`concept-t1-only.ts › withoutResting`, `DialReads.t1Only`):
 * its dates wait as they are until he switches the module back, and it holds no day's room.
 */
async function replanModules(userId: string, reads: DialReads, planning: DialPlanning, scan: StaleScan, modules: ReadonlySet<string>, out: WindowsResult): Promise<void> {
  const { today } = reads;
  const { calendar, examDays, isStudy } = await planning.study();
  const scope = [...modules].map(moduleOfKey);
  const [read, readOthers, mocks] = await Promise.all([
    prisma.conceptMemory.findMany({ where: { userId, muted: false, OR: scope } }),
    prisma.conceptMemory.findMany({
      where: { userId, muted: false, windowDoneAt: null, windowDay: { gte: berlinDateOfDay(today + 1) }, NOT: { OR: scope } },
      select: { unitKind: true, unitId: true, tier: true, stage: true, windowDay: true, semester: true, subjectMain: true, focus: true, sweepOnly: true },
    }),
    prisma.conceptMock.findMany({ where: { userId, kind: "app", status: { in: ["planned", "ready"] }, plannedDay: { gte: berlinDateOfDay(today + 1) } }, select: { plannedDay: true, durationMin: true } }),
  ]);
  // his conflicted facts are few (a pick settles each): read them, not the module's fact ids
  const conflicted = new Set((await prisma.conceptFact.findMany({ where: { userId, status: "conflicted" }, select: { id: true } })).map((f) => f.id));
  const [rows, others] = [read, readOthers].map((list) => withoutResting(list.filter((r) => r.unitKind !== "fact" || !conflicted.has(r.unitId)), reads.t1Only)) as [typeof read, typeof readOthers];
  const cores = await coreInfo(userId, [...rows, ...others].filter((r) => r.unitKind === "core").map((r) => r.unitId));
  const mockMinutes = new Map<number, number>(), load = new Map<number, number>();
  const add = (m: Map<number, number>, day: number | null, minutes: number) => { if (day !== null) m.set(day, (m.get(day) ?? 0) + minutes); };
  for (const m of mocks) add(mockMinutes, dayOf(m.plannedDay), m.durationMin);
  for (const r of others) add(load, dayOf(r.windowDay), windowMinutes(r, cores.get(r.unitId)));

  const writes: { r: Row; patch: Patch; at: UnitPlace | null }[] = [];
  const windowRows: { r: Row; at: UnitPlace }[] = [], units: WindowUnit[] = [];
  const sweepRows: { r: Row; exam: ReturnType<typeof plannedExam> }[] = [], sweeps: SweepUnit[] = [];
  for (const r of rows) {
    const at: UnitPlace = { mod: await planning.module(r.semester, r.subjectMain), lectureDay: reads.lectures.get(r.lectureId)?.day ?? today };
    const exam = plannedExam(at.lectureDay, at.mod, today);
    if (r.sweepOnly) {
      sweepRows.push({ r, exam });
      sweeps.push({ key: unitKey(r), moduleCode: moduleKey(r), sweepOnly: true, order: reads.lectures.get(r.lectureId)?.at ?? Number.MAX_SAFE_INTEGER,
        lastReviewDay: stateOf(r).lastReviewDay, nextDay: dayOf(r.nextReviewDate), exam });
    } else if (r.ladderDueDate === null) {
      writes.push({ r, patch: { examId: exam?.examId ?? null }, at: null });
    } else {
      const s = stateOf(r);
      const stamp = exam ? reads.profiles.find((p) => p.examId === exam.examId)?.windowPlannedFor : null;
      windowRows.push({ r, at });
      units.push({
        key: unitKey(r), unitKind: s.kind, tier: s.tier, sweepOnly: false, state: s, minutes: windowMinutes(r, cores.get(r.unitId)), exam,
        baseNextDay: derivedDay({ ...r, windowDay: null }, at, today, isStudy) as number, plannedExamDay: exam ? stampedDay(stamp, exam.examId) : null,
        examId: r.examId, windowDay: dayOf(r.windowDay), windowDoneDay: dayOf(r.windowDoneAt), ...(isForegroundRow(r) ? { focus: true } : {}),
      });
    }
  }
  const windows = placeWindowReviews(units, today, {
    budgetOf: (d) => budgetFor(d, calendar, examDays), mockMinutes: (d) => mockMinutes.get(d) ?? 0, load: (d) => load.get(d) ?? 0,
  }, P);
  out.unplaced += windows.unplaced.length;
  windows.placements.forEach((p, i) => {
    const { r, at } = windowRows[i];
    writes.push({ r, at, patch: { examId: p.examId, windowDay: dayColumn(r.windowDay, p.windowDay), windowDoneAt: dayColumn(r.windowDoneAt, p.windowDoneDay) } });
  });
  const swept = placeSweeps(sweeps, today, isStudy, P.window);
  out.missed += swept.missed.length;
  swept.placements.forEach((p, i) => {
    const { r, exam } = sweepRows[i];
    const next = dayOf(r.nextReviewDate);
    let patch: Patch;
    if (exam && p.status === "placed") patch = { examId: exam.examId, nextReviewDate: dayColumn(r.nextReviewDate, p.day) };
    else if (exam && p.status === "missed") patch = { examId: exam.examId, ...(next !== null && next > today ? { nextReviewDate: null } : {}) };
    else if (exam) patch = { examId: exam.examId };
    else patch = r.examId === null ? {} : { examId: null, ...(sweepDayStands(r) ? { nextReviewDate: null } : {}) };
    writes.push({ r, patch, at: null });
  });
  for (const w of writes) {
    if (!Object.keys(w.patch).length) continue;
    const at = w.at;
    const res = await writeRow(userId, w.r, w.patch, at ? (row) => derivedDay(row, at, today, isStudy) : null);
    if (res.moved) out.rescheduled++;
  }
  for (const { module, exam } of scan.nearExams) {
    const linked = modules.has(module) ? reads.profiles.find((p) => p.examId === exam.examId) : undefined;
    if (linked && linked.windowPlannedFor !== windowStamp(exam)) {
      await prisma.conceptModuleProfile.updateMany({ where: { id: linked.id, userId }, data: { windowPlannedFor: windowStamp(exam) } });
    }
  }
}

/**
 * The windows, sweeps and Teil pulls of the team engine (book §5.4.9 `recomputeUserWindows`): re-plans the modules with an
 * exam 2–21 days ahead and those the stale scan names (`concept-dial-stale.ts › staleScan`) — with `staleOnly` the stale
 * ones alone, so a deck read with nothing near-and-unplanned and nothing stale reads no memory row and writes nothing —
 * releases the Teil pulls whose Teil II exam is gone, and (not with `staleOnly`) plans the Teil pulls that are due.
 */
export async function recomputeUserWindows(userId: string, now: Date, opts: { staleOnly?: boolean } = {}): Promise<WindowsResult> {
  const planning = dialPlanningFor(userId, now);
  return recompute(userId, planning, await readDialReads(userId, planning.today), opts.staleOnly === true);
}

async function recompute(userId: string, planning: DialPlanning, reads: DialReads, staleOnly: boolean): Promise<WindowsResult> {
  const scan = await staleScan(userId, reads, planning);
  const modules = staleOnly ? scan.stale : new Set([...scan.near, ...scan.stale]);
  const out: WindowsResult = { modules: [...modules].sort(), rescheduled: 0, unplaced: 0, missed: 0, pulls: 0, released: 0 };
  if (modules.size) await replanModules(userId, reads, planning, scan, modules, out);
  if (scan.release.size) await releasePulls(userId, reads, planning, scan.release, out);
  if (!staleOnly) await placeTeilPulls(userId, reads, planning, out);
  return out;
}

// §3 Teil I → II pulls

/** An open Teil pull of a module whose code has no Teil II exam ahead any more (the Teil II exam deleted or passed) is
 *  released — pullDay and pullReason null, the day derived again (SK12-05 d). */
async function releasePulls(userId: string, reads: DialReads, planning: DialPlanning, release: ReadonlySet<string>, out: WindowsResult): Promise<void> {
  const { isStudy } = await planning.study();
  const rows = await prisma.conceptMemory.findMany({ where: { userId, muted: false, pullReason: TEIL_PULL, pullDoneAt: null, pullDay: { not: null }, OR: [...release].map(moduleOfKey) } });
  for (const r of rows) {
    const at: UnitPlace = { mod: await planning.module(r.semester, r.subjectMain), lectureDay: reads.lectures.get(r.lectureId)?.day ?? reads.today };
    const res = await writeRow(userId, r, { pullDay: null, pullReason: null }, r.sweepOnly ? null : (row) => derivedDay(row, at, reads.today, isStudy));
    if (res.wrote) out.released++;
    if (res.moved) out.rescheduled++;
  }
}

/**
 * Teil I → II (book §5.4.7, M1/M24): for each module code due its pull plan (`concept-dial-stale.ts › teilPullCandidates`),
 * the Teil I exam's covered high units with R < 0.85 — only the DEPENDS_ON targets of the first Teil II lecture once it has
 * edges — get a pull day over the next `teilPullDays` study days at ≤ `teilPullMinutes` a day (`planTeilPrereqPulls`),
 * `pullReason` "teil_prereq", the day derived again. Sweep-only and muted rows take no pull, and neither does a row his „Nur T1“
 * module rests (`concept-t1-only.ts › withoutResting`): no write, no share of the day's pull minutes; a module whose covered
 * rows all rest is not planned yet, so a switch-off lets a later run plan its pulls.
 */
async function placeTeilPulls(userId: string, reads: DialReads, planning: DialPlanning, out: WindowsResult): Promise<void> {
  const { isStudy } = await planning.study();
  for (const c of await teilPullCandidates(userId, reads, isStudy)) {
    const mod = await planning.module(c.teil1.semester, c.teil1.subjectMain);
    const exam = mod.exams.find((e) => e.examId === c.teil1.examId);
    if (!exam) continue;
    const dayOfLecture = (r: Row) => reads.lectures.get(r.lectureId)?.day ?? reads.today;
    const rows = withoutResting((await prisma.conceptMemory.findMany({ where: { userId, muted: false, sweepOnly: false, semester: c.teil1.semester, subjectMain: c.teil1.subjectMain } }))
      .filter((r) => r.ladderDueDate !== null && covers(exam, dayOfLecture(r), mod.exams)), reads.t1Only);
    if (!rows.length) continue;
    const cores = await coreInfo(userId, rows.filter((r) => r.unitKind === "core").map((r) => r.unitId));
    const units: TeilUnit[] = rows.map((r) => {
      const s = stateOf(r);
      return { key: unitKey(r), unitKind: s.kind, conceptId: r.conceptId, tier: s.tier, state: s, minutes: windowMinutes(r, cores.get(r.unitId)), pullDay: dayOf(r.pullDay), pullDoneDay: dayOf(r.pullDoneAt) };
    });
    const byKey = new Map(rows.map((r) => [unitKey(r), r]));
    for (const p of planTeilPrereqPulls(units, c.startDay, isStudy, P, await dependsOnTargets(userId, c.lectureId)).pulls) {
      const r = byKey.get(p.key);
      if (!r) continue;
      const at: UnitPlace = { mod, lectureDay: dayOfLecture(r) };
      const res = await writeRow(userId, r, { pullDay: berlinDateOfDay(p.pullDay), pullReason: p.pullReason }, (row) => derivedDay(row, at, reads.today, isStudy));
      if (res.wrote) out.pulls++;
      if (res.moved) out.rescheduled++;
    }
  }
}

// §4 masks, exam edits, the deck heal

/** The core row of an adopted ladder concept no team write has touched since its adoption (`version` 0): both instants are
 *  still the Concept's (`concept-adopt.ts › adoptLegacyConcepts`; P11: the flip keeps his due days). */
const COPIED_CORE: Prisma.ConceptMemoryWhereInput = { unitKind: "core", version: 0, concept: { dialsAdoptedAt: { not: null } } };

/**
 * The study-day mask over [fromDay, toDay] (book §5.4.9): every non-sweep, unmuted row whose ladder or due day lies in the
 * range gets its due day derived again — an exam day or an off day there masks to the study day before, a day given back
 * restores the stored ladder instant — and only `nextReviewDate` is written. With `keepCopies` an adopted core still on its
 * copied instants (`COPIED_CORE`) is left out: a near exam's re-plan, an exam edit's band around its day, a budget change and
 * his first answer re-derive it, not a heal (DS2-01). Returns the rows whose due day moved.
 */
export async function recomputeMaskedDates(userId: string, fromDay: number, toDay: number, now: Date, opts: { keepCopies?: boolean } = {}): Promise<number> {
  if (!(toDay >= fromDay)) return 0;
  const range = { gte: berlinDateOfDay(fromDay), lt: berlinDateOfDay(toDay + 1) };
  const rows = await prisma.conceptMemory.findMany({
    where: { userId, muted: false, sweepOnly: false, OR: [{ ladderDueDate: range }, { nextReviewDate: range }], ...(opts.keepCopies ? { NOT: COPIED_CORE } : {}) },
  });
  if (!rows.length) return 0;
  const planning = dialPlanningFor(userId, now);
  const [{ isStudy }, lectures] = await Promise.all([planning.study(), readLectures(userId)]);
  let moved = 0;
  for (const r of rows) {
    const at: UnitPlace = { mod: await planning.module(r.semester, r.subjectMain), lectureDay: lectures.get(r.lectureId)?.day ?? planning.today };
    if ((await writeRow(userId, r, {}, (row) => derivedDay(row, at, planning.today, isStudy))).moved) moved++;
  }
  return moved;
}

/**
 * What an exam create, update or delete re-plans under engine "team" (`src/app/api/exams/route.ts › safeRecomputeDials`,
 * whose caller gates the engine): the mask over the band [min − examSnapDays − 1, max + 1] of the old and new exam days —
 * the exam day itself, the snap band before it and the sweep floor after it, in every module (SK12-05) — then from
 * min(tomorrow, the band's start) to the last exam day of his, old, new or standing, + 1: the study days of the exam time
 * and exam-prep stretch the edit moves (`concept-calendar.ts › derivePeriods`: a weekday off is a study day there,
 * P12-DS-01), there without an adopted core on its copied instants (DS2-01); only rows whose day moves are written — then
 * the windows, sweeps and Teil pulls, then the mocks. Returns the rows whose due day moved.
 */
export async function recomputeExamDials(userId: string, examDays: readonly number[], now: Date): Promise<number> {
  const days = examDays.filter((d) => Number.isInteger(d));
  const planning = dialPlanningFor(userId, now);
  const reads = await readDialReads(userId, planning.today);
  let masked = 0;
  if (days.length) {
    const lo = Math.min(...days) - P.memory.examSnapDays - 1, hi = Math.max(...days) + 1;
    masked += await recomputeMaskedDates(userId, lo, hi, now);
    masked += await recomputeMaskedDates(userId, Math.min(planning.today + 1, lo), Math.max(hi, ...reads.exams.map((e) => e.day + 1)), now, { keepCopies: true });
  }
  const windows = await recompute(userId, planning, reads, false);
  await placeUserMocks(userId, now, { planning, reads });
  return masked + windows.rescheduled;
}

/** userId → the study day of this process's last full re-plan (SK12-04): a module-level memo, not a stamp, since a module
 *  without a profile has no `windowPlannedFor` to stamp. Written only here (`realignInFull` clears it). */
const fullRealignDay = new Map<string, number>();

/**
 * The deck heal (book §5.4.9 `realignDials`, `concept-queries.ts › teamDeck`): the windows of the stale modules on every
 * read, and on this process's first read of his study day a full re-plan — the study-day mask from tomorrow over the coming
 * year, the range a new budget week masks (`concept-profile-store.ts › MASK_DAYS`: an exam edited under engine "ladder", a
 * failed exams-route twin or budget mask, P12-DS-01, P12-COR-05), an adopted core on its copied instants left as the flip
 * copied it (DS2-01), then the near modules' windows, so a unit reviewed at E−15 whose ladder day lies after the exam gets
 * its refresh the next study day (SK12-04) — then the mocks.
 */
export async function realignDials(userId: string, now: Date): Promise<{ windows: WindowsResult; mocks: MockPlacementResult }> {
  const planning = dialPlanningFor(userId, now);
  const full = fullRealignDay.get(userId) !== planning.today;
  if (full) await recomputeMaskedDates(userId, planning.today + 1, planning.today + MASK_DAYS.weekdays, now, { keepCopies: true });
  const reads = await readDialReads(userId, planning.today);
  const windows = await recompute(userId, planning, reads, !full);
  if (full) fullRealignDay.set(userId, planning.today);
  return { windows, mocks: await placeUserMocks(userId, now, { planning, reads }) };
}

/** This process's next `realignDials` for him re-plans in full, masks included (`src/app/api/exams/route.ts ›
 *  safeRecomputeDials` after a failed twin): the next deck read heals what the twin left, not only the next study day's. */
export function realignInFull(userId: string): void {
  fullRealignDay.delete(userId);
}
