/**
 * Konzept-Lernen exam-driven dates on the database (docs/concepts.md §5 "Exam planner", design
 * §3.7–3.8): the module's next exam, the two day loads the pure planners read, the conversion
 * between the stored exam columns and day numbers, and the module-wide recompute that runs
 * after every exam create, edit or delete (`src/app/api/exams/route.ts`) and on the deck read
 * after an exam passed (`realignPassedExams`).
 *
 * Root rule 4: `recomputeConceptSchedule` writes nextReviewDate and the five exam columns
 * only, never ladderDueDate, so deleting the exam restores nextReviewDate === ladderDueDate
 * exactly (the stored ladder instant is copied, not re-derived). Root rule 5: one
 * compare-and-set per row on Concept.version with at most two re-read retries, never a
 * `$transaction`. The single-concept writers (upload, commit A, promotion, SAME_AS
 * shortening) call `src/lib/concepts/concept-exam.ts › examDayFor` with the loads built here.
 */
import { prisma } from "@/lib/db";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { examFieldsStale, examRefFor, placeExamPulls, type ExamConcept, type ExamFields, type ExamPlacement, type ExamRef } from "@/lib/concepts/concept-exam";

/** Compare-and-set attempts per concept row (one write + at most two re-read retries). */
export const CAS_ATTEMPTS = 3;

/** The stored exam columns of a Concept row (Berlin day starts, or null). */
export interface ExamColumns {
  examKey: string | null;
  examConsolidateDay: Date | null;
  examRefreshDay: Date | null;
  examConsolidatedAt: Date | null;
  examRefreshedAt: Date | null;
}

/** Prisma `select` of the five exam columns. */
export const EXAM_SELECT = {
  examKey: true, examConsolidateDay: true, examRefreshDay: true, examConsolidatedAt: true, examRefreshedAt: true,
} as const;

const dayOf = (d: Date | null): number | null => (d ? berlinDayNumber(d) : null);
const dateOf = (n: number | null): Date | null => (n === null ? null : berlinDateOfDay(n));

/** Stored columns → the planner's day numbers. */
export function examFieldsOf(row: ExamColumns): ExamFields {
  return {
    examKey: row.examKey,
    consolidateDay: dayOf(row.examConsolidateDay),
    refreshDay: dayOf(row.examRefreshDay),
    consolidatedDay: dayOf(row.examConsolidatedAt),
    refreshedDay: dayOf(row.examRefreshedAt),
  };
}

/** The planner's day numbers → stored columns (the start of each Berlin day). */
export function examColumnsOf(f: ExamFields): ExamColumns {
  return {
    examKey: f.examKey,
    examConsolidateDay: dateOf(f.consolidateDay),
    examRefreshDay: dateOf(f.refreshDay),
    examConsolidatedAt: dateOf(f.consolidatedDay),
    examRefreshedAt: dateOf(f.refreshedDay),
  };
}

/** The columns a placement writes: nextReviewDate (the stored ladder instant itself when the
 *  placement lands on the ladder day, so "next === ladder" holds byte for byte) + exam columns. */
export function placementColumns(p: ExamPlacement, ladderDueDate: Date, ladderDay: number): ExamColumns & { nextReviewDate: Date } {
  return { nextReviewDate: p.nextDay === ladderDay ? ladderDueDate : berlinDateOfDay(p.nextDay), ...examColumnsOf(p) };
}

/** A concept row as the planner reads it (`lastGradedAt` is the last review). */
export interface PlannerRow extends ExamColumns {
  id: string;
  level: number;
  maintenance: number;
  ladderDueDate: Date | null;
  lastGradedAt: Date | null;
  lastMastery: number | null;
}

export const PLANNER_SELECT = {
  id: true, level: true, maintenance: true, ladderDueDate: true, lastGradedAt: true, lastMastery: true, ...EXAM_SELECT,
} as const;

/** A tracked row → the planner's ExamConcept (null without a ladder date). */
export function examConceptOf(row: PlannerRow): ExamConcept | null {
  const ladderDay = dayOf(row.ladderDueDate);
  if (ladderDay === null) return null;
  return {
    id: row.id, level: row.level, maintenance: row.maintenance, ladderDay,
    // lastGradedAt is a clock instant, so its day is a study day (concept-days.ts header).
    lastReviewDay: row.lastGradedAt ? studyDayNumber(row.lastGradedAt) : null, lastMastery: row.lastMastery, ...examFieldsOf(row),
  };
}

/** The module's next exam strictly after Berlin day `today` (the soonest), or null. */
export async function moduleExam(userId: string, semester: number, subjectMain: string, today: number): Promise<ExamRef | null> {
  const exams = await prisma.exam.findMany({
    where: { userId, semester, subjectMain, date: { gte: berlinDateOfDay(today) } },
    select: { date: true },
  });
  let best: number | null = null;
  for (const e of exams) {
    const day = berlinDayNumber(e.date);
    if (day > today && (best === null || day < best)) best = day;
  }
  return best === null ? null : examRefFor(semester, subjectMain, best);
}

/** A per-day count the planners read, kept current while one run writes several rows. */
export interface DayLoad {
  at: (day: number) => number;
  add: (day: number | null, delta: number) => void;
}

function dayLoad(entries: Iterable<[number, number]>): DayLoad {
  const map = new Map<number, number>();
  for (const [d, n] of entries) map.set(d, (map.get(d) ?? 0) + n);
  return {
    at: (day) => map.get(day) ?? 0,
    add: (day, delta) => { if (day !== null) map.set(day, Math.max(0, (map.get(day) ?? 0) + delta)); },
  };
}

/** Unconsumed planned days of a field set. */
export function unconsumedPulls(f: ExamFields): number[] {
  const out: number[] = [];
  if (f.consolidateDay !== null && f.consolidatedDay === null) out.push(f.consolidateDay);
  if (f.refreshDay !== null && f.refreshedDay === null) out.push(f.refreshDay);
  return out;
}

/** Moves one concept's pulls in a pull load: its old unconsumed days out, the new ones in. */
export function movePulls(load: DayLoad, before: ExamFields, after: ExamFields): void {
  for (const d of unconsumedPulls(before)) load.add(d, -1);
  for (const d of unconsumedPulls(after)) load.add(d, 1);
}

/**
 * The exam planner's `load(day)`: the module's tracked concepts with a planned, unconsumed
 * pull on that day (both kinds, any key), from two groupBys.
 */
export async function modulePullLoad(userId: string, semester: number, subjectMain: string): Promise<DayLoad> {
  const base = { userId, semester, subjectMain, tracked: true };
  const [cons, refr] = await Promise.all([
    prisma.concept.groupBy({ by: ["examConsolidateDay"], where: { ...base, examConsolidateDay: { not: null }, examConsolidatedAt: null }, _count: { _all: true } }),
    prisma.concept.groupBy({ by: ["examRefreshDay"], where: { ...base, examRefreshDay: { not: null }, examRefreshedAt: null }, _count: { _all: true } }),
  ]);
  const entries: [number, number][] = [];
  for (const g of cons) if (g.examConsolidateDay) entries.push([berlinDayNumber(g.examConsolidateDay), g._count._all]);
  for (const g of refr) if (g.examRefreshDay) entries.push([berlinDayNumber(g.examRefreshDay), g._count._all]);
  return dayLoad(entries);
}

/**
 * Load levelling's `load(day)` (`src/lib/concepts/concept-ladder.ts › balanceDay`): the
 * user's tracked concepts falling due per Berlin day from today on, from one groupBy.
 */
export async function userDueLoad(userId: string, now: Date): Promise<DayLoad> {
  const rows = await prisma.concept.groupBy({
    by: ["nextReviewDate"],
    where: { userId, tracked: true, nextReviewDate: { gte: berlinDateOfDay(studyDayNumber(now)) } },
    _count: { _all: true },
  });
  return dayLoad(rows.flatMap((g) => (g.nextReviewDate ? [[berlinDayNumber(g.nextReviewDate), g._count._all] as [number, number]] : [])));
}

/** One run's planning context: the next exam and the pull load per module, the due load per
 *  user, each read once and kept current as the run writes. */
export interface Planning {
  today: number;
  module: (semester: number, subjectMain: string) => Promise<{ exam: ExamRef | null; load: DayLoad }>;
  due: () => Promise<DayLoad>;
}

export function planningFor(userId: string, now: Date): Planning {
  const today = studyDayNumber(now);
  const modules = new Map<string, Promise<{ exam: ExamRef | null; load: DayLoad }>>();
  let due: Promise<DayLoad> | null = null;
  return {
    today,
    module: (semester, subjectMain) => {
      const key = `${semester}|${subjectMain}`;
      let hit = modules.get(key);
      if (!hit) {
        hit = Promise.all([moduleExam(userId, semester, subjectMain, today), modulePullLoad(userId, semester, subjectMain)])
          .then(([exam, load]) => ({ exam, load }));
        modules.set(key, hit);
      }
      return hit;
    },
    due: () => (due ??= userDueLoad(userId, now)),
  };
}

const sameDate = (a: Date | null, b: Date | null) => (a ? a.getTime() : null) === (b ? b.getTime() : null);

/** True when a placement changes nothing on the row. */
function unchanged(row: PlannerRow & { nextReviewDate: Date | null }, cols: ExamColumns & { nextReviewDate: Date }): boolean {
  return sameDate(row.nextReviewDate, cols.nextReviewDate) && row.examKey === cols.examKey &&
    sameDate(row.examConsolidateDay, cols.examConsolidateDay) && sameDate(row.examRefreshDay, cols.examRefreshDay) &&
    sameDate(row.examConsolidatedAt, cols.examConsolidatedAt) && sameDate(row.examRefreshedAt, cols.examRefreshedAt);
}

export interface RecomputeResult {
  /** Concepts whose nextReviewDate changed. */
  rescheduled: number;
  /** Concepts left without a final refresh because every allowed day was at the cap. */
  unplaced: number;
}

/**
 * The module-wide exam path (design §3.7): every tracked concept of (userId, semester,
 * subjectMain) re-planned by `placeExamPulls` against the module's next exam, then written
 * per row with a compare-and-set on version. A lost CAS re-reads the row and re-plans it
 * alone (`examDayFor` semantics via the same planner), at most twice. Never writes
 * ladderDueDate; with no future exam every next date returns to the ladder date exactly.
 */
export async function recomputeConceptSchedule(userId: string, semester: number, subjectMain: string, now: Date = new Date()): Promise<RecomputeResult> {
  const today = studyDayNumber(now);
  const where = { userId, semester, subjectMain, tracked: true, ladderDueDate: { not: null } };
  const select = { ...PLANNER_SELECT, nextReviewDate: true, version: true } as const;
  const rows = await prisma.concept.findMany({ where, select, orderBy: { id: "asc" } });
  if (!rows.length) return { rescheduled: 0, unplaced: 0 };
  const [exam, load] = await Promise.all([moduleExam(userId, semester, subjectMain, today), modulePullLoad(userId, semester, subjectMain)]);
  const inputs = rows.flatMap((r) => {
    const c = examConceptOf(r);
    return c ? [{ row: r, c }] : [];
  });
  const plan = placeExamPulls(inputs.map((x) => x.c), exam, today, load.at);
  let rescheduled = 0;
  for (let i = 0; i < inputs.length; i++) {
    let row = inputs[i].row;
    let c = inputs[i].c;
    let placement = plan.placements[i];
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const cols = placementColumns(placement, row.ladderDueDate as Date, c.ladderDay);
      if (unchanged(row, cols)) break;
      const cas = await prisma.concept.updateMany({
        where: { id: row.id, userId, version: row.version, tracked: true },
        data: { ...cols, version: { increment: 1 } },
      });
      if (cas.count) {
        movePulls(load, examFieldsOf(row), placement);
        if (!sameDate(row.nextReviewDate, cols.nextReviewDate)) rescheduled++;
        break;
      }
      const fresh = await prisma.concept.findFirst({ where: { ...where, id: row.id }, select });
      const fc = fresh ? examConceptOf(fresh) : null;
      if (!fresh || !fc) break;
      row = fresh;
      c = fc;
      placement = placeExamPulls([fc], exam, today, load.at).placements[0];
    }
  }
  return { rescheduled, unplaced: plan.unplaced.length };
}

/**
 * The deck's exam heal step (design §3.7 step 2): an exam create, edit or delete re-plans its
 * module at once, but an exam that simply passes changes nothing on its own. Every module
 * where a tracked concept's stored exam fields no longer match its next exam
 * (`src/lib/concepts/concept-exam.ts › examFieldsStale`) is re-planned by
 * recomputeConceptSchedule, so the next exam gets its final refreshes and a pull left over
 * from a passed exam returns to the ladder. Returns the modules re-planned.
 */
export async function realignPassedExams(userId: string, now: Date = new Date()): Promise<number> {
  const today = studyDayNumber(now);
  const [rows, exams] = await Promise.all([
    prisma.concept.findMany({ where: { userId, tracked: true, ladderDueDate: { not: null } }, select: { semester: true, subjectMain: true, ...EXAM_SELECT } }),
    prisma.exam.findMany({ where: { userId, date: { gte: berlinDateOfDay(today) } }, select: { semester: true, subjectMain: true, date: true } }),
  ]);
  const next = new Map<string, number>();
  for (const e of exams) {
    const day = berlinDayNumber(e.date);
    const key = `${e.semester}|${e.subjectMain}`;
    if (day > today && day < (next.get(key) ?? Infinity)) next.set(key, day);
  }
  const stale = new Map<string, { semester: number; subjectMain: string }>();
  for (const r of rows) {
    const key = `${r.semester}|${r.subjectMain}`;
    if (stale.has(key)) continue;
    const day = next.get(key);
    if (examFieldsStale(examFieldsOf(r), day === undefined ? null : examRefFor(r.semester, r.subjectMain, day), today)) stale.set(key, r);
  }
  for (const m of stale.values()) await recomputeConceptSchedule(userId, m.semester, m.subjectMain, now);
  return stale.size;
}

/**
 * The deck's unplaced-refresh notice: a dry run of the module-wide planner (no write) for
 * each of the user's modules with a future exam. Only modules with at least one unplaced
 * concept are returned.
 */
export async function unplacedByModule(userId: string, now: Date = new Date()): Promise<{ subjectMain: string; semester: number; count: number; examDay: number }[]> {
  const today = studyDayNumber(now);
  const exams = await prisma.exam.findMany({ where: { userId, date: { gte: berlinDateOfDay(today) } }, select: { semester: true, subjectMain: true } });
  const modules = new Map<string, { semester: number; subjectMain: string }>();
  for (const e of exams) modules.set(`${e.semester}|${e.subjectMain}`, e);
  const out: { subjectMain: string; semester: number; count: number; examDay: number }[] = [];
  for (const { semester, subjectMain } of modules.values()) {
    const exam = await moduleExam(userId, semester, subjectMain, today);
    if (!exam) continue;
    const rows = await prisma.concept.findMany({
      where: { userId, semester, subjectMain, tracked: true, ladderDueDate: { not: null } },
      select: PLANNER_SELECT,
    });
    const concepts = rows.flatMap((r) => { const c = examConceptOf(r); return c ? [c] : []; });
    if (!concepts.length) continue;
    const load = await modulePullLoad(userId, semester, subjectMain);
    const plan = placeExamPulls(concepts, exam, today, load.at);
    if (plan.unplaced.length) out.push({ subjectMain, semester, count: plan.unplaced.length, examDay: exam.day });
  }
  return out;
}
