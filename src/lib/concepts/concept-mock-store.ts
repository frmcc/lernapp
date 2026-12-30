/**
 * A Probeklausur's sitting and its day (book §5.4.8, §6.1 „mock“, §6.5 mock mode, D25, O22; P12):
 * `startMock` opens the mock's ONE Runde any day before its exam with his forecast — its items frozen from the
 * blueprint's filled slots (the mock shrinks by the empty ones), a countdown of the blueprint's
 * minutes — `moveMock` puts it on another valid day (pinned), `acceptProposedMock` takes a proposed
 * weekend day, `mockRundeOf` finds a mock sitting, `fetchMockView` reads one back. The submit, the
 * result and the late settling are `concept-mock-submit.ts`; the blueprint
 * `concept-mock-blueprint.ts`; placement `concept-mock-placement.ts › placeUserMocks`.
 *
 * Row contract (`concept-mocks.ts`): planned | proposed (blueprint "{}") → assembled (planned → ready,
 * proposed stays) → running → submitted → graded; skipped = not started and its exam gone (final) or
 * no valid day (re-placeable while never started and the exam ahead). A pool slot is filled while its
 * item is still holdout; a fresh slot by a status-holdout item of dedupe key
 * `holdoutDedupeKey(mockId, slotId)` in the slot's format. Answers are sealed until the submit
 * (`concept-attempts.ts › recordAttempt`). Library code only enqueues (D41); CAS on `version`, never a
 * `$transaction`; every query scoped by userId; no date writes beyond the mock's own day.
 */
// SECTIONS (grep "^// §"): §1 reads · §2 the sitting · §3 the day
import type { ConceptMock, ConceptRunde } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { dayOfIso, isIsoDay } from "@/lib/concepts/concept-calendar";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { refuse, type Refused } from "@/lib/concepts/concept-attempt-grade";
import { bumpExposure } from "@/lib/concepts/concept-items-store";
import { dayOf, dialPlanningFor } from "@/lib/concepts/concept-memory-events";
import { assembleMock } from "@/lib/concepts/concept-mock-blueprint";
import {
  MOCK_ITEM_MINUTES, holdoutDedupeKey, mockKey, mockSlotId, mockViewOf, parseBlueprint, shrinkBlueprint, type MockBlueprint, type MockSlot,
} from "@/lib/concepts/concept-mocks";
import { entriesOf, type RundeEntry } from "@/lib/concepts/concept-runde-queue";
import { rundeView } from "@/lib/concepts/concept-runde-store";
import type { MockView, RundeView } from "@/lib/concepts/study-views";

const CAS_TRIES = 3;
const MINUTE_MS = 60_000;
/** States a sitting starts from (any day before its exam, O22); a re-placeable skipped one joins them (`startMock`). */
const STARTABLE = ["planned", "proposed", "ready"];

// §1 reads

const findMock = (userId: string, mockId: string) => prisma.conceptMock.findFirst({ where: { id: mockId, userId, kind: "app" } });

/** A mock row as the views show it (`concept-mocks.ts › mockViewOf`). */
export function viewOfMock(m: Pick<ConceptMock, "id" | "moduleCode" | "subjectMain" | "semester" | "teil" | "examId" | "plannedDay" | "status" | "durationMin" | "predictedScore" | "score" | "pinned">): MockView {
  return mockViewOf({ ...m, plannedDay: dayOf(m.plannedDay) });
}

/** A mock of his as the views show it, read now (the mock route's answer once a move or an accept
 *  has placed the mocks again), or null — a paper mock, foreign, unknown or gone. */
export async function fetchMockView(userId: string, mockId: string): Promise<MockView | null> {
  const m = await findMock(userId, mockId);
  return m ? viewOfMock(m) : null;
}

/** A mock sitting of his (`ConceptRunde.mode` "mock"), or null — a study Runde, foreign or unknown. */
export function mockRundeOf(userId: string, rundeId: string): Promise<ConceptRunde | null> {
  return prisma.conceptRunde.findFirst({ where: { id: rundeId, userId, mode: "mock" } });
}

/** The day of the mock's exam (its Berlin day), or null when the Exam row is gone. */
async function examDayOf(userId: string, examId: string): Promise<number | null> {
  const exam = await prisma.exam.findFirst({ where: { id: examId, userId }, select: { date: true } });
  return exam ? berlinDayNumber(exam.date) : null;
}

/** A skipped mock that is no final skip: never started and its exam still ahead (after today — from the exam day on a skip
 *  is final, as `concept-mock-placement.ts › placeUserMocks` skips it, P12-SPEC-04). */
async function replaceable(userId: string, m: ConceptMock, today: number): Promise<boolean> {
  if (m.status !== "skipped" || m.startedAt || m.rundeId) return false;
  const E = await examDayOf(userId, m.examId);
  return E !== null && E > today;
}

// §2 the sitting

/**
 * The blueprint's filled slots → their item: a pool slot while its item is still holdout, a fresh
 * slot by the status-holdout item the holdout author wrote for it (`holdoutDedupeKey`) in the slot's
 * format — a verifying, retired or other-format draft fills nothing. Twins never (row contract).
 */
async function filledItems(userId: string, mockId: string, bp: MockBlueprint): Promise<Map<string, { itemId: string; exposures: number }>> {
  const pool = bp.slots.filter((s) => !s.fresh && s.itemId);
  const fresh = bp.slots.filter((s) => s.fresh);
  const where = { userId, status: "holdout", holdout: true, legacyQuestionId: null };
  const [poolRows, freshRows] = await Promise.all([
    pool.length ? prisma.conceptItem.findMany({ where: { ...where, id: { in: pool.map((s) => s.itemId as string) } }, select: { id: true, exposures: true } }) : [],
    fresh.length ? prisma.conceptItem.findMany({
      where: { ...where, dedupeKey: { in: fresh.map((s) => holdoutDedupeKey(mockId, mockSlotId(s))) } }, select: { id: true, exposures: true, dedupeKey: true, examFormat: true },
    }) : [],
  ]);
  const out = new Map<string, { itemId: string; exposures: number }>();
  for (const s of pool) {
    const row = poolRows.find((r) => r.id === s.itemId);
    if (row) out.set(mockSlotId(s), { itemId: row.id, exposures: row.exposures });
  }
  for (const s of fresh) {
    const row = freshRows.find((r) => r.dedupeKey === holdoutDedupeKey(mockId, mockSlotId(s)) && r.examFormat === s.format);
    if (row) out.set(mockSlotId(s), { itemId: row.id, exposures: row.exposures });
  }
  return out;
}

/** One frozen mock item (`ConceptRunde.items`): its slot's unit, plan kind "mock", criterion 1, no
 *  minutes key (the planner's medians never read a mock), the format's minutes, the serve exposure. */
function mockEntry(s: MockSlot, itemId: string, exposures: number): RundeEntry {
  return {
    itemId, unitKind: s.unitKind, unitId: s.unitId, planKind: "mock", criterion: 1, formKey: "", minutes: MOCK_ITEM_MINUTES[s.format], exp: exposures + 1,
    nonPromoting: false, examFormat: true,
  };
}

/** The blueprint the sitting keeps: the slots its Runde froze, each with the item that fills it (a
 *  fresh slot's too), shrunk to them (points renormalised to 100, minutes scaled). */
function sittingBlueprint(bp: MockBlueprint, runde: ConceptRunde): MockBlueprint {
  const held = new Map(entriesOf(runde).flatMap((e) => (e.unitKind && e.unitId ? [[mockSlotId({ unitKind: e.unitKind, unitId: e.unitId }), e.itemId] as const] : [])));
  const kept = shrinkBlueprint(bp, (s) => held.has(mockSlotId(s)));
  return { durationMin: kept.durationMin, slots: kept.slots.map((s) => ({ ...s, itemId: held.get(mockSlotId(s)) ?? s.itemId })) };
}

/**
 * POST /api/concepts/mock {action:"start", mockId, predicted} (book §6.1, O22): opens the sitting any
 * day before its exam — a planned, proposed or ready mock, or a re-placeable skipped one (back to planned
 * first); a running one answers its Runde. `predicted`: his forecast, an integer 0–100 (else 400 "predicted").
 * An unassembled mock is assembled at once (`concept-mock-blueprint.ts › assembleMock`; only pool
 * items can fill it then). The filled slots (`filledItems`) shrink the blueprint (`shrinkBlueprint`);
 * none → 409 "empty". The Runde: key `mockKey(id)`, mode "mock", one entry per slot in slot order, the
 * forecast, `endsAt` = now + the blueprint's minutes (P2002 → the one there). Then by CAS the mock
 * runs: `startedAt`, `predictedScore`, `rundeId`, `itemIds` and the blueprint as sat (a fresh slot
 * names its item), its minutes — and only the call that made it run bumps each item's exposure.
 * 404 "mock" (foreign, unknown, a paper mock), 409 "state" (submitted, graded, a final skip, a
 * not-started one whose exam is gone or not ahead — from its exam day on placement skips it, P12-SPEC-04, and
 * a start before any deck read of that day must not sit it either, COR-R2-03).
 */
export async function startMock(userId: string, mockId: string, predicted: number, now: Date = new Date()): Promise<RundeView | Refused> {
  if (typeof predicted !== "number" || !Number.isInteger(predicted) || predicted < 0 || predicted > 100) return refuse(400, "predicted");
  const today = studyDayNumber(now);
  for (let t = 0; t < CAS_TRIES; t++) {
    let mock = await findMock(userId, mockId);
    if (!mock) return refuse(404, "mock");
    if (mock.status === "running") {
      const own = mock.rundeId ? await mockRundeOf(userId, mock.rundeId) : null;
      return own ? rundeView(userId, own, now) : refuse(409, "state");
    }
    if (mock.status === "skipped") {
      if (!(await replaceable(userId, mock, today))) return refuse(409, "state");
      await prisma.conceptMock.updateMany({ where: { id: mock.id, userId, version: mock.version, status: "skipped", startedAt: null, rundeId: null }, data: { status: "planned", version: { increment: 1 } } });
      continue;
    }
    if (!STARTABLE.includes(mock.status)) return refuse(409, "state");
    const E = await examDayOf(userId, mock.examId);
    if (E === null || E <= today) return refuse(409, "state");
    let bp = parseBlueprint(mock.blueprint);
    if (!bp) {
      const assembled = await assembleMock(userId, mock.id, now);
      if (!assembled) return refuse(409, "state");
      if (assembled.blueprint.slots.length) {
        mock = await findMock(userId, mockId);
        if (!mock) return refuse(404, "mock");
        if (!STARTABLE.includes(mock.status)) continue;
      }
      bp = parseBlueprint(mock.blueprint) ?? assembled.blueprint;
    }
    const filled = await filledItems(userId, mock.id, bp);
    const shrunk = shrinkBlueprint(bp, (s) => filled.has(mockSlotId(s)));
    if (!shrunk.slots.length) return refuse(409, "empty");
    const entries = shrunk.slots.map((s) => { const f = filled.get(mockSlotId(s)) as { itemId: string; exposures: number }; return mockEntry(s, f.itemId, f.exposures); });
    let runde: ConceptRunde;
    try {
      runde = await prisma.conceptRunde.create({
        data: {
          userId, key: mockKey(mock.id), mode: "mock", mockId: mock.id, semester: mock.semester, subjectMain: mock.subjectMain, studyDay: today,
          items: JSON.stringify(entries), queue: JSON.stringify(entries.map((e) => e.itemId)), requeues: "[]", predicted, startedAt: now,
          endsAt: new Date(now.getTime() + shrunk.durationMin * MINUTE_MS),
        },
      });
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      runde = await prisma.conceptRunde.findUniqueOrThrow({ where: { userId_key: { userId, key: mockKey(mock.id) } } });
    }
    const sat = sittingBlueprint(bp, runde);
    const cas = await prisma.conceptMock.updateMany({
      where: { id: mock.id, userId, version: mock.version, status: mock.status },
      data: {
        status: "running", startedAt: runde.startedAt, predictedScore: runde.predicted ?? predicted, rundeId: runde.id, itemIds: JSON.stringify(sat.slots.map((s) => s.itemId)),
        blueprint: JSON.stringify(sat), durationMin: sat.durationMin, version: { increment: 1 },
      },
    });
    if (cas.count) {
      await bumpExposure(userId, sat.slots.flatMap((s) => (s.itemId ? [s.itemId] : [])), now);
      return rundeView(userId, runde, now);
    }
  }
  const last = await findMock(userId, mockId);
  const own = last?.status === "running" && last.rundeId ? await mockRundeOf(userId, last.rundeId) : null;
  return own ? rundeView(userId, own, now) : refuse(409, "state");
}

// §3 the day

/** The status a mock takes when he fixes its day: a proposal becomes planned (ready when its
 *  blueprint is stored), as does a re-placeable skip; planned and ready stay. */
const fixedStatus = (m: ConceptMock): string => (m.status === "proposed" || m.status === "skipped" ? (parseBlueprint(m.blueprint) ? "ready" : "planned") : m.status);

/**
 * POST /api/concepts/mock {action:"move", mockId, day} (D25, O22): the mock on day `day` (yyyy-mm-dd,
 * else 400 "day"), pinned (placement keeps a pinned valid day). The day must be valid: from tomorrow
 * on, before the exam's eve (< E − 1), a study day, no exam day of his and no Klausur's eve, and no
 * other mock of his running or pinned on it (an unpinned one is re-placed by the next placement) —
 * else 409 "day". A planned, proposed or ready mock moves, and a re-placeable skipped one; a
 * proposal or a skip becomes planned (ready when assembled). 404 "mock", 409 "state" (started,
 * submitted, graded, a final skip, its exam gone). → its `MockView`.
 */
export async function moveMock(userId: string, mockId: string, day: string, now: Date = new Date()): Promise<MockView | Refused> {
  if (!isIsoDay(day)) return refuse(400, "day");
  const d = dayOfIso(day);
  const planning = dialPlanningFor(userId, now);
  const today = planning.today;
  for (let t = 0; t < CAS_TRIES; t++) {
    const mock = await findMock(userId, mockId);
    if (!mock) return refuse(404, "mock");
    if (!STARTABLE.includes(mock.status) && !(await replaceable(userId, mock, today))) return refuse(409, "state");
    const E = await examDayOf(userId, mock.examId);
    if (E === null) return refuse(409, "state");
    const { isStudy, examDays } = await planning.study();
    const taken = await prisma.conceptMock.count({
      where: {
        userId, kind: "app", id: { not: mock.id }, plannedDay: { gte: berlinDateOfDay(d), lt: berlinDateOfDay(d + 1) },
        OR: [{ status: "running" }, { pinned: true, status: { in: STARTABLE } }],
      },
    });
    if (d < today + 1 || d >= E - 1 || !isStudy(d) || examDays.has(d) || examDays.has(d + 1) || taken > 0) return refuse(409, "day");
    const status = fixedStatus(mock);
    const cas = await prisma.conceptMock.updateMany({
      where: { id: mock.id, userId, version: mock.version, status: mock.status }, data: { plannedDay: berlinDateOfDay(d), pinned: true, status, version: { increment: 1 } },
    });
    if (cas.count) return viewOfMock({ ...mock, plannedDay: berlinDateOfDay(d), pinned: true, status });
  }
  return refuse(409, "state");
}

/**
 * POST /api/concepts/mock {action:"accept", mockId} („Übernehmen“, D25): a proposed weekend day taken
 * as it is — planned (ready when assembled) and pinned. Only a proposal: anything else 409 "state";
 * 404 "mock". → its `MockView`.
 */
export async function acceptProposedMock(userId: string, mockId: string): Promise<MockView | Refused> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const mock = await findMock(userId, mockId);
    if (!mock) return refuse(404, "mock");
    if (mock.status !== "proposed") return refuse(409, "state");
    const status = fixedStatus(mock);
    const cas = await prisma.conceptMock.updateMany({ where: { id: mock.id, userId, version: mock.version, status: "proposed" }, data: { status, pinned: true, version: { increment: 1 } } });
    if (cas.count) return viewOfMock({ ...mock, status, pinned: true });
  }
  return refuse(409, "state");
}
