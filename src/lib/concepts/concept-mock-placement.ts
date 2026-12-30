/**
 * Where each module's Probeklausur goes, on the database (book §5.4.8, O22, D25; docs/concepts-exam.md): one mock per
 * upcoming exam whose subject holds a unit, placed by `concept-mocks.ts › placeMocks`, skipped when its exam is gone,
 * passed or leaves no day, and its blueprint's assembly enqueued once it is due.
 *
 * The ROW CONTRACT (book §5.4.8, P12): a mock is assembled exactly when `concept-mocks.ts › parseBlueprint` reads its
 * blueprint (planned → ready, proposed stays proposed). A started mock (running, submitted, graded, or with a start or a
 * Runde) is never touched; a skipped one whose exam is gone or passed stays skipped; one skipped for want of a day is
 * placed again while its exam lies ahead. A skip hands the blueprint's pool items back (holdout → live) and resets the
 * blueprint "{}" and the item ids "[]". A not-started mock on today stays on today (SK12-01: the day plan lists it
 * mandatory); one whose day passed is placed again; his pin holds while its day stays valid. The assembly (`assemble_mock`
 * in the mock's ONE run, periodKey `mockKey`) is enqueued at max(today, day − blueprintLeadDays) once that is at most
 * tomorrow (SK12-22), re-timed when the mock moves, and enqueued again under a fresh key on a later study day when it ended
 * without a blueprint — so a background stop holds for its day — never into a stopped or failed run; an assembled mock gets
 * it too while holdout work no call of its run holds is left (a start before the assembly, P12-COR-01). Library code only
 * enqueues (the caller kicks); CAS on `version`, never a transaction around rows; every query scoped by userId.
 */
// SECTIONS (grep "^// §"): §1 one mock's write · §2 placement · §3 the assembly
import type { ConceptMock, ConceptTask, Prisma } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { languageOf } from "@/lib/concepts/concept-attempt-grade";
import { berlinDateOfDay, studyDayNumber } from "@/lib/concepts/concept-days";
import { legacyCores, readDialReads, type DialReads, type ExamLite } from "@/lib/concepts/concept-dial-stale";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { covers, dayOf, dialPlanningFor, type DialPlanning } from "@/lib/concepts/concept-memory-events";
import { freshWork, heldHoldout } from "@/lib/concepts/concept-mock-blueprint";
import {
  HOLDOUT_FORMATS, mockKey, mockRunLabel, mockSlotId, parseBlueprint, placeMocks, type MockBlueprint, type MockModule, type MockPlacement,
} from "@/lib/concepts/concept-mocks";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { assembleMockKey, mockStart } from "@/lib/concepts/concept-team-dag";
import { enqueueTasks } from "@/lib/concepts/concept-team-queue";
import { ensureRun } from "@/lib/concepts/concept-team-runs";
import type { ModuleExam } from "@/lib/concepts/concept-window";

const P = CONCEPT_POLICY;
type Mock = ConceptMock;
type MockData = Prisma.ConceptMockUpdateManyMutationInput;
const STARTED: readonly string[] = ["running", "submitted", "graded"];
/** Assemble tasks that ended (stopped, failed, skipped, done): another is enqueued only for a mock still unassembled, or one
 *  whose holdout work no call holds (`unheldWork`). */
const ENDED: readonly string[] = ["cancelled", "failed", "skipped", "done"];
const BUSY: readonly string[] = ["parked", "running", "reducing"];

export interface MockPlacementResult {
  /** Mocks created, moved or given a new status. */
  placed: number;
  /** Mocks skipped by this call (exam gone or passed, no day, no unit). */
  skipped: number;
  /** Assemble tasks enqueued (first or again). */
  enqueued: number;
}

const started = (m: Mock): boolean => m.startedAt !== null || m.rundeId !== null || STARTED.includes(m.status);

// §1 one mock's write

/** One mock row's change by a compare-and-set on `version`; a miss re-reads and asks `change` again (null = nothing to do).
 *  Returns the row the change was made on, or null. */
async function casMock(userId: string, first: Mock, change: (m: Mock) => MockData | null): Promise<{ before: Mock; data: MockData } | null> {
  let m: Mock | null = first;
  for (let attempt = 0; attempt < CAS_ATTEMPTS && m; attempt++) {
    const data = change(m);
    if (!data) return null;
    const res = await prisma.conceptMock.updateMany({ where: { id: m.id, userId, version: m.version }, data: { ...data, version: { increment: 1 } } });
    if (res.count) return { before: m, data };
    m = await prisma.conceptMock.findFirst({ where: { id: first.id, userId } });
  }
  return null;
}

/** Skips a not-started mock: status skipped, no day, no pin, blueprint "{}", item ids "[]" — the mock first, so a start that
 *  races it wins — then its blueprint's pool items go back live (where still holdout). True when this call skipped it. */
async function skipMock(userId: string, mock: Mock): Promise<boolean> {
  const hit = await casMock(userId, mock, (m) => (started(m) || m.status === "skipped" ? null
    : { status: "skipped", plannedDay: null, pinned: false, blueprint: "{}", itemIds: "[]" }));
  if (!hit) return false;
  const pool = (parseBlueprint(hit.before.blueprint)?.slots ?? []).flatMap((s) => (!s.fresh && s.itemId ? [s.itemId] : []));
  if (pool.length) {
    await prisma.conceptItem.updateMany({ where: { userId, id: { in: pool }, status: "holdout", holdout: true }, data: { status: "live", holdout: false, version: { increment: 1 } } });
  }
  return true;
}

// §2 placement

/** One upcoming exam's mock as placement sees it. */
interface Plan {
  exam: ExamLite; module: MockModule; mock: Mock | null;
  /** A not-started mock on today: held there (SK12-01), its status and pin kept. */
  todayPin: boolean;
  /** The pin the mock keeps (his, while its day is valid). */
  pinned: boolean;
  /** The profile's durationMin ?? the default; written only while the mock is unassembled. */
  durationMin: number;
}

/** His pinned day is still valid: from tomorrow on, before the exam's eve, no exam day and no exam's eve. Minutes are not
 *  asked — an accepted weekend proposal may lie on a day off. */
const pinHolds = (day: number, examDay: number, today: number, examDays: ReadonlySet<number>): boolean =>
  day >= today + 1 && day < examDay - 1 && !examDays.has(day) && !examDays.has(day + 1);

/** Creates or moves the mock of `plan` to its placement. A mock another writer moved, pinned or started since it was read is
 *  left to the next call. True when its day or status changed. */
async function writePlacement(userId: string, plan: Plan, p: MockPlacement): Promise<boolean> {
  let read = plan.mock;
  if (!read) {
    try {
      await prisma.conceptMock.create({
        data: { userId, semester: plan.exam.semester, subjectMain: plan.exam.subjectMain, moduleCode: p.moduleCode, teil: p.teil, examId: p.examId, kind: "app",
          plannedDay: berlinDateOfDay(p.day), status: p.status, durationMin: plan.durationMin },
      });
      return true;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      read = await prisma.conceptMock.findFirst({ where: { userId, examId: p.examId, kind: "app" } });
      if (!read || started(read)) return false;
    }
  }
  const base = read;
  const hit = await casMock(userId, base, (m) => {
    if (started(m) || m.status !== base.status || m.pinned !== base.pinned || dayOf(m.plannedDay) !== dayOf(base.plannedDay)) return null;
    const assembled = parseBlueprint(m.blueprint) !== null;
    const status = p.status === "proposed" || (plan.todayPin && m.status === "proposed") ? "proposed" : assembled ? "ready" : "planned";
    const data: MockData = {};
    if (dayOf(m.plannedDay) !== p.day) data.plannedDay = berlinDateOfDay(p.day);
    if (m.status !== status) data.status = status;
    if (m.moduleCode !== p.moduleCode) data.moduleCode = p.moduleCode;
    if (m.teil !== p.teil) data.teil = p.teil;
    if (m.pinned !== plan.pinned) data.pinned = plan.pinned;
    if (!assembled && m.durationMin !== plan.durationMin) data.durationMin = plan.durationMin;
    return Object.keys(data).length ? data : null;
  });
  return hit !== null && ("plannedDay" in hit.data || "status" in hit.data);
}

/**
 * The mocks of his upcoming exams (book §5.4.8 `placeUserMocks`): per exam ahead whose subject holds a covered, unmuted unit
 * row — no legacy adopted core, which holds no mock unit — one `MockModule` (teil and code from the profile linking the
 * exam, else 0 and the lecture's code); `placeMocks` over all of his exam days → created (P2002: it exists) or moved by
 * CAS (day, status, code, teil, pin, and durationMin while unassembled); no placement, a gone or passed exam → skipped.
 * Then the due assemblies. `ctx` shares a caller's reads (`concept-dial-schedule.ts › realignDials`). Idempotent.
 */
export async function placeUserMocks(userId: string, now: Date, ctx?: { planning: DialPlanning; reads: DialReads }): Promise<MockPlacementResult> {
  const out: MockPlacementResult = { placed: 0, skipped: 0, enqueued: 0 };
  const planning = ctx?.planning ?? dialPlanningFor(userId, now);
  const today = planning.today;
  const [reads, mocks] = await Promise.all([ctx?.reads ?? readDialReads(userId, today), prisma.conceptMock.findMany({ where: { userId, kind: "app" } })]);
  for (const m of mocks) {
    const E = reads.examDay.get(m.examId);
    if (!started(m) && m.status !== "skipped" && (E === undefined || E <= today) && (await skipMock(userId, m))) out.skipped++;
  }
  const upcoming = reads.exams.filter((e) => e.day > today);
  if (upcoming.length) await placeUpcoming(userId, planning, reads, upcoming, mocks, out);
  await enqueueAssembly(userId, today, now, out);
  return out;
}

async function placeUpcoming(userId: string, planning: DialPlanning, reads: DialReads, upcoming: ExamLite[], mocks: Mock[], out: MockPlacementResult): Promise<void> {
  const { today } = reads;
  const { isStudy } = await planning.study();
  const examDays = new Set(reads.exams.map((e) => e.day));
  const unitless = [...(await legacyCores(userId))];
  const lectures = await prisma.conceptMemory.groupBy({
    by: ["semester", "subjectMain", "lectureId"],
    where: { userId, muted: false, OR: upcoming.map((e) => ({ semester: e.semester, subjectMain: e.subjectMain })), ...(unitless.length ? { NOT: { unitKind: "core", unitId: { in: unitless } } } : {}) },
  });
  const plans: Plan[] = [];
  for (const exam of upcoming) {
    const mock = mocks.find((m) => m.examId === exam.id) ?? null;
    if (mock && started(mock)) continue;
    const mod = await planning.module(exam.semester, exam.subjectMain);
    const me: ModuleExam = mod.exams.find((x) => x.examId === exam.id) ?? { examId: exam.id, day: exam.day, teil: 0, teilScope: "own" };
    const lectureId = lectures.find((g) => g.semester === exam.semester && g.subjectMain === exam.subjectMain && covers(me, reads.lectures.get(g.lectureId)?.day ?? today, mod.exams))?.lectureId;
    if (lectureId === undefined) {
      if (mock && (await skipMock(userId, mock))) out.skipped++;
      continue;
    }
    const profile = reads.profiles.find((p) => p.examId === exam.id) ?? null;
    const day = mock ? dayOf(mock.plannedDay) : null;
    const todayPin = mock !== null && mock.status !== "skipped" && day === today;
    const pinned = mock !== null && mock.pinned && day !== null && (todayPin || pinHolds(day, exam.day, today, examDays));
    plans.push({
      exam, mock, todayPin, pinned, durationMin: profile?.durationMin ?? P.mock.defaultMinutes,
      module: { moduleCode: profile?.moduleCode || reads.lectures.get(lectureId)?.moduleCode || moduleCodeOf(exam.subjectMain), teil: profile ? profile.teil : 0,
        examId: exam.id, examDay: exam.day, pinnedDay: todayPin || pinned ? day : null },
    });
  }
  const placements = placeMocks(plans.map((x) => x.module), [...examDays], isStudy, today, P.mock);
  for (const plan of plans) {
    const p = placements.find((x) => x.examId === plan.exam.id);
    if (!p) {
      if (plan.mock && (await skipMock(userId, plan.mock))) out.skipped++;
    } else if (await writePlacement(userId, plan, p)) out.placed++;
  }
}

// §3 the assembly

/** Whether a stored blueprint still has holdout work — a fresh slot of a holdout format with facts to write from
 *  (`concept-mock-blueprint.ts › freshWork`) — that no `author_holdout` call of its run holds (`› heldHoldout`). */
async function unheldWork(userId: string, mockId: string, bp: MockBlueprint, tasks: readonly Pick<ConceptTask, "role" | "key" | "input" | "status" | "calls">[]): Promise<boolean> {
  const held = heldHoldout(mockId, tasks.filter((t) => t.role === "author_holdout")).slots;
  if (bp.slots.every((s) => !s.fresh || !HOLDOUT_FORMATS.has(s.format) || held.has(mockSlotId(s)))) return false;
  return (await freshWork(userId, bp)).some((w) => !held.has(w.slotId));
}

/**
 * The due assemblies (SK12-22): an open (planned or proposed), not-started, unassembled mock is assembled from
 * max(today, day − blueprintLeadDays); so is an assembled one (ready or proposed) while holdout work no call of its run
 * holds is left (`unheldWork`: a start before the assembly stores the blueprint and plans no call, P12-COR-01 — the role
 * plans the missing calls). A queued assemble task is re-timed to that day's Berlin start when it differs (as
 * `concept-runde-store.ts › endRunde` re-times plan_night: an id-scoped `updateMany`); a running one is left; none yet and
 * due by tomorrow → `concept-team-dag.ts › mockStart` into the mock's run (`ensureRun`: kind "mock", periodKey `mockKey`,
 * his language, the subject, `mockRunLabel`). One that ended on an earlier study day is enqueued again as
 * "<assembleMockKey>:a<n>" (n = the ended ones + 1) unless the run was stopped or failed.
 */
async function enqueueAssembly(userId: string, today: number, now: Date, out: MockPlacementResult): Promise<void> {
  const open = (await prisma.conceptMock.findMany({
    where: { userId, kind: "app", status: { in: ["planned", "proposed", "ready"] }, plannedDay: { not: null }, startedAt: null, rundeId: null },
    select: { id: true, subjectMain: true, plannedDay: true, blueprint: true },
  })).map((m) => ({ ...m, bp: parseBlueprint(m.blueprint) })).filter((m) => m.bp === null || m.bp.slots.some((s) => s.fresh && HOLDOUT_FORMATS.has(s.format)));
  if (!open.length) return;
  const runs = await prisma.conceptRun.findMany({
    where: { userId, kind: "mock", periodKey: { in: open.map((m) => mockKey(m.id)) } },
    select: { id: true, userId: true, status: true, periodKey: true, tasks: { where: { role: { in: ["assemble_mock", "author_holdout"] } },
      select: { id: true, role: true, key: true, input: true, status: true, calls: true, notBefore: true, finishedAt: true, updatedAt: true } } },
  });
  let language: "german" | "english" | null = null;
  for (const m of open) {
    const assembleDay = Math.max(today, (dayOf(m.plannedDay) as number) - P.mock.blueprintLeadDays);
    const at = berlinDateOfDay(assembleDay);
    const run = runs.find((r) => r.periodKey === mockKey(m.id)) ?? null;
    const tasks = (run?.tasks ?? []).filter((t) => t.role === "assemble_mock");
    const queued = tasks.find((t) => t.status === "queued");
    if (queued) {
      // two instants that have both passed mean the same „now“: no write
      const was = queued.notBefore?.getTime() ?? 0;
      if (was !== at.getTime() && Math.max(was, at.getTime()) > now.getTime()) {
        await prisma.conceptTask.updateMany({ where: { id: queued.id, userId, status: "queued" }, data: { notBefore: at } });
      }
      continue;
    }
    if (assembleDay > today + 1 || tasks.some((t) => BUSY.includes(t.status)) || run?.status === "cancelled" || run?.status === "failed") continue;
    const ended = tasks.filter((t) => ENDED.includes(t.status));
    if (ended.length && Math.max(...ended.map((t) => studyDayNumber(t.finishedAt ?? t.updatedAt))) >= today) continue;
    if (m.bp && !(await unheldWork(userId, m.id, m.bp, run?.tasks ?? []))) continue;
    const task = { ...mockStart(m.id, at)[0], ...(ended.length ? { key: `${assembleMockKey(m.id)}:a${ended.length + 1}` } : {}) };
    if (run) {
      out.enqueued += (await enqueueTasks(run, [task], now)).created.length;
      continue;
    }
    language ??= await languageOf(userId);
    await ensureRun({ userId, kind: "mock", periodKey: mockKey(m.id), subjectMain: m.subjectMain, language, label: mockRunLabel(m.subjectMain, language), input: { mockId: m.id } }, [task], now);
    out.enqueued++;
  }
}
