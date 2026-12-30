/**
 * A mock's blueprint on the database (book §5.4.8, D25, D66, K-E2; P12): `assembleMock` builds a
 * Probeklausur's blueprint ONCE — the units its exam covers, his never-exposed live items as the pool
 * ([P14] an Übungsblatt's full items whose sub-task he has not met for `procedure.resolveGapDays`, D60),
 * `concept-mocks.ts › buildMockBlueprint` seeded by the mock's id — stores it on the mock by
 * compare-and-set FIRST, then moves the pool items it took to holdout; the fresh slots the holdout
 * author writes come back as work for `concept-item-dag.ts › planHoldoutTasks` (the `assemble_mock`
 * code role enqueues them, `src/lib/team/team-mock.ts`; a start before the assembly takes the pool
 * items alone). Also the mock run's call cap (SK12-14), which the assembly and the submit raise, and the fresh slots a
 * mock run's holdout calls already hold (`heldHoldout`: the role and placement plan only the rest, P12-COR-01/-04).
 *
 * Scope (SK12-10): a module is (semester, subjectMain) as the attempt writer sees it
 * (`concept-memory-events.ts › dialPlanningFor`); a unit counts when the mock's exam covers its
 * lecture (`› covers`). Twins of ladder questions (`legacyQuestionId`, `authorRole` / `gradingMode`
 * "legacy") never enter the pool; an adopted core he muted (off: its core row muted, so never one
 * of the rows read), or one without a teachable, unmuted fact (legacy), is no unit (the Kern
 * readers' rule, `concept-plan-load.ts › PlanKern`). A row of his attached Kontrollfragen or seminar counts by its focus:
 * a foreground fact or set row (`isForegroundRow`, a spaced T3 one too) as T1, a `bg` one as T3; a row his „Nur Kontrollfragen“
 * module rests (`concept-t1-only.ts › restsUnderFocusOnly`, owner 2026-11-11) is no unit of a mock assembled from then on. Root rule 5: CAS on the mock's `version`, an id-scoped `updateMany` for the items,
 * never a `$transaction`; every query scoped by userId; no date writes.
 */
// SECTIONS (grep "^// §"): §1 units and pool · §2 the fresh slots' facts · §3 assembling · §4 the run's call cap · §5 held calls
import { prisma } from "@/lib/db";
import { berlinDateOfDay, studyDayNumber, studyDayStart } from "@/lib/concepts/concept-days";
import { CARD_KINDS, isTeachable, type AnchorLevel, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { HoldoutSlotWork } from "@/lib/concepts/concept-item-dag";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { asksMemberOf, covers, dialPlanningFor, isForegroundRow, targetsOf, tierOf } from "@/lib/concepts/concept-memory-events";
import { readT1OnlySafely, restsUnderFocusOnly } from "@/lib/concepts/concept-t1-only";
import {
  HOLDOUT_FORMATS, MOCK_DEEP_DEPTH, MOCK_FORMAT_FAMILIES, buildMockBlueprint, mockSlotId, parseBlueprint, type HoldoutPoolEntry, type MockBlueprint,
} from "@/lib/concepts/concept-mocks";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { subTaskOf } from "@/lib/concepts/concept-procedure-keys";
import { EXAM_FORMATS, type ExamFormat, type ModuleProfile } from "@/lib/concepts/concept-profile";
import { holdoutKey } from "@/lib/concepts/concept-team-dag";

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? ((JSON.parse(text) as T) ?? fallback) : fallback; } catch { return fallback; }
};
const CAS_TRIES = 3;
/** Only an unassembled mock of these states is assembled (planned → ready, proposed stays proposed). */
const ASSEMBLE_FROM = ["planned", "proposed"];
/** States whose stored blueprint still owns its pool items (not started yet). */
const NOT_STARTED = ["planned", "proposed", "ready"];
/** States a holdout call ends in without its reply reduced: with no model call made it asked nothing (`heldHoldout`). */
const UNANSWERED: readonly string[] = ["failed", "cancelled", "skipped"];
/** Families never banked as holdout: follow-ups, the week's integration items (K-I1), chains. */
const POOL_EXCLUDED: ItemFamily[] = ["retry", "why_wrong", "integration", "chain"];
/** A fresh core slot hands the holdout author at most this many of its facts (T1 first). */
export const HOLDOUT_CORE_FACTS = 12;
const TIER_RANK: Record<string, number> = { T1: 0, T2: 1, T3: 2 };

/** What `assembleMock` returns: the blueprint (stored now, or found stored) and the fresh slots the
 *  holdout author writes (`HOLDOUT_FORMATS` only, each with the facts its item may rest on). */
export interface AssembledMock { created: boolean; blueprint: MockBlueprint; fresh: HoldoutSlotWork[] }

type MockRow = { id: string; semester: number; subjectMain: string; examId: string; status: string; blueprint: string; version: number };
const MOCK_SELECT = { id: true, semester: true, subjectMain: true, examId: true, status: true, blueprint: true, version: true } as const;
type BlueprintUnit = { unitKind: MemoryUnitKind; unitId: string; lectureId: string; tier: Tier; kern: boolean };
type FactRow = { id: string; conceptId: string; setId: string | null; tier: string; ordinal: number; status: string; type: string; match: string; framed: boolean; risk: boolean };
const FACT_SELECT = { id: true, conceptId: true, setId: true, tier: true, ordinal: true, status: true, type: true, match: true, framed: true, risk: true } as const;
const teachable = (f: FactRow) => isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });
/** A row's tier as a mock weighs it: the focus's foreground T1, its background T3, else the row's own. */
const focusTier = (r: { unitKind: string; tier: string; focus: string; sweepOnly: boolean }): Tier =>
  isForegroundRow(r) ? "T1" : r.focus === "bg" && (r.unitKind === "fact" || r.unitKind === "set") ? "T3" : tierOf(r.tier);
const findMock = (userId: string, mockId: string) => prisma.conceptMock.findFirst({ where: { id: mockId, userId, kind: "app" }, select: MOCK_SELECT });

// §1 units and pool

/**
 * The units a mock may ask: his unmuted memory rows of the mock's (semester, subjectMain) whose
 * lecture its exam covers — facts, sets, procedures, and the cores of Kern concepts with a depth dial
 * (not merged, not KIND Procedure, whose stage dial has no deep form) — tier from the row or its focus (`focusTier`); an adopted
 * core that is off or legacy is left out. In lecture order (the lecture's study day, then its id),
 * then by kind and id, so one mock id always yields one blueprint. Null when its exam is gone.
 */
async function mockUnits(userId: string, mock: MockRow, now: Date): Promise<BlueprintUnit[] | null> {
  const planning = dialPlanningFor(userId, now);
  const mod = await planning.module(mock.semester, mock.subjectMain);
  const exam = mod.exams.find((e) => e.examId === mock.examId);
  if (!exam) return null;
  const [read, scope] = await Promise.all([prisma.conceptMemory.findMany({
    where: { userId, semester: mock.semester, subjectMain: mock.subjectMain, muted: false, unitKind: { in: ["fact", "set", "core", "procedure"] } },
    select: { unitKind: true, unitId: true, lectureId: true, tier: true, focus: true, sweepOnly: true },
  }), readT1OnlySafely(userId, now)]);
  const rows = read.filter((r) => !restsUnderFocusOnly({ ...r, semester: mock.semester, subjectMain: mock.subjectMain }, scope));
  const coreIds = rows.filter((r) => r.unitKind === "core").map((r) => r.unitId);
  const [lectures, kern] = await Promise.all([
    prisma.conceptLecture.findMany({ where: { userId, id: { in: [...new Set(rows.map((r) => r.lectureId))] } }, select: { id: true, createdAt: true } }),
    coreIds.length ? prisma.concept.findMany({
      where: { userId, id: { in: coreIds }, kern: true, mergedIntoId: null, cardKind: { in: CARD_KINDS.filter((k) => k !== "Procedure") } },
      select: { id: true, lane: true, dialsAdoptedAt: true },
    }) : [],
  ]);
  const adopted = kern.filter((k) => k.lane === "ladder" && k.dialsAdoptedAt !== null);
  const taught = new Set(adopted.length
    ? (await prisma.conceptFact.findMany({ where: { userId, conceptId: { in: adopted.map((k) => k.id) }, muted: false }, select: FACT_SELECT })).filter(teachable).map((f) => f.conceptId)
    : []);
  const askable = new Set(kern.filter((k) => {
    const isAdopted = k.lane === "ladder" && k.dialsAdoptedAt !== null;
    return !isAdopted || taught.has(k.id);
  }).map((k) => k.id));
  const lectureDay = new Map(lectures.map((l) => [l.id, studyDayNumber(l.createdAt)]));
  const today = planning.today;
  const units = rows
    .filter((r) => (r.unitKind !== "core" || askable.has(r.unitId)) && covers(exam, lectureDay.get(r.lectureId) ?? today, mod.exams))
    .map((r): BlueprintUnit => ({ unitKind: r.unitKind as MemoryUnitKind, unitId: r.unitId, lectureId: r.lectureId, tier: focusTier(r), kern: r.unitKind === "core" }));
  const day = (u: BlueprintUnit) => lectureDay.get(u.lectureId) ?? today;
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return units.sort((a, b) => day(a) - day(b) || cmp(a.lectureId, b.lectureId) || cmp(a.unitKind, b.unitKind) || cmp(a.unitId, b.unitId));
}

/** The formats a pool item may fill: those whose families (`MOCK_FORMAT_FAMILIES`) include its own;
 *  a deep item only at its depth (`MOCK_DEEP_DEPTH`: 3 a case, 4 a long answer). */
function poolFormats(family: string, depth: number | null): ExamFormat[] {
  return EXAM_FORMATS.filter((f) => (MOCK_FORMAT_FAMILIES[f] as readonly string[]).includes(family) && (family !== "deep" || MOCK_DEEP_DEPTH[f] === depth));
}

/**
 * The holdout pool: his live, non-holdout items of the module never exposed and never answered — no
 * twin, no follow-up, integration item or chain — whose primary unit (`targets.primary`) is one of
 * `units`; one entry per format the item may fill. A member's cue booked on its set's row
 * (`asksMemberOf`) is no item of the set: its answer would move no row (an in-Runde exposure), so it
 * never takes a set's slot. A procedure only at its full stage: a worked or faded one shows the step
 * results its calc or output slot asks for (`concept-item-views.ts › serveItemView`, SEC12-03); and
 * [P14, D60, SK-08] only when no item of its sub-task group (`concept-procedure-keys.ts › subTaskOf`: the
 * sheet's sub-tasks one of which shows another's answer, SPEC14-01; an item without one is its own) was served or
 * answered in the `procedure.resolveGapDays` study days before the assembly's — the selector's rule
 * (`concept-item-select.ts › selectItemForUnit`): one met on study day today − 14 has rested, one at
 * 01:30 on that date belongs to the day before (SPEC14-03) — a sub-task he just met is no unseen
 * problem. In id order (the blueprint takes the first fitting entry).
 */
async function holdoutPool(userId: string, mock: MockRow, units: readonly BlueprintUnit[], now: Date): Promise<HoldoutPoolEntry[]> {
  const byKey = new Map(units.map((u) => [mockSlotId(u), u]));
  // the first instant of study day today − gap + 1 (04:00 Berlin on its date): a serve from it on has not rested
  const since = studyDayStart(new Date(berlinDateOfDay(studyDayNumber(now) - CONCEPT_POLICY.procedure.resolveGapDays + 1).getTime() + 12 * 3_600_000));
  const [items, met] = await Promise.all([
    prisma.conceptItem.findMany({
      where: {
        userId, semester: mock.semester, subjectMain: mock.subjectMain, status: "live", holdout: false, exposures: 0, attempts: { none: {} },
        legacyQuestionId: null, gradingMode: { not: "legacy" }, OR: [{ authorRole: null }, { authorRole: { not: "legacy" } }], family: { notIn: POOL_EXCLUDED },
      },
      orderBy: { id: "asc" }, select: { id: true, family: true, depth: true, form: true, targets: true, payload: true },
    }),
    prisma.conceptItem.findMany({
      where: {
        userId, semester: mock.semester, subjectMain: mock.subjectMain, family: "procedure",
        OR: [{ lastServedAt: { gte: since } }, { attempts: { some: { submittedAt: { gte: since } } } }],
      },
      select: { id: true, payload: true },
    }),
  ]);
  const recent = new Set(met.map((m) => subTaskOf(m.payload, m.id)));
  return items.flatMap((item) => {
    const p = targetsOf(item.targets).primary;
    const unit = p ? byKey.get(mockSlotId({ unitKind: p.kind, unitId: p.id })) : undefined;
    if (!p || !unit || asksMemberOf(item.family, p.kind)) return [];
    if (item.family === "procedure" && (item.form === "worked" || item.form === "faded" || recent.has(subTaskOf(item.payload, item.id)))) return [];
    return poolFormats(item.family, item.depth).map((format): HoldoutPoolEntry => ({ itemId: item.id, format, unitKind: unit.unitKind, unitId: unit.unitId, lectureId: unit.lectureId, tier: unit.tier }));
  });
}

/** The profile linked to the mock's exam (`examId`) as the blueprint reads it (its mix counts once
 *  confirmed, `concept-profile.ts › effectiveMix`; its minutes, else the policy's default), or null. */
async function linkedProfile(userId: string, examId: string): Promise<ModuleProfile | null> {
  const p = await prisma.conceptModuleProfile.findFirst({ where: { userId, examId }, orderBy: { teil: "asc" } });
  if (!p) return null;
  const software = p.software === "spss" || p.software === "r" || p.software === "none" ? p.software : null;
  const source = p.source === "trainex" || p.source === "lecturer" || p.source === "altklausur" || p.source === "estimate" ? p.source : null;
  return {
    id: p.id, semester: p.semester, subjectMain: p.subjectMain, moduleCode: p.moduleCode, teil: p.teil === 1 || p.teil === 2 ? p.teil : 0, examId: p.examId,
    formatMix: json<Partial<Record<ExamFormat, number>>>(p.formatMix, {}), durationMin: p.durationMin, aids: json<string[]>(p.aids, []),
    literature: json<ModuleProfile["literature"]>(p.literature, { slides: true, chapters: [] }), teilScope: p.teilScope === "cumulative" ? "cumulative" : "own",
    software, successorCode: p.successorCode, hasAltklausur: p.hasAltklausur, source, note: p.note, confirmedAt: p.confirmedAt?.toISOString() ?? null,
  };
}

// §2 the fresh slots' facts

/**
 * The holdout author's work for a blueprint's fresh slots in a `HOLDOUT_FORMATS` format (a calc or output
 * slot takes only a pool item — an Übungsblatt's never-seen full item — and a fresh one drops at the
 * start: no model writes printed numbers), in slot order: a fact slot its fact; a set slot
 * its teachable, unmuted members in list order; a core slot ≤ `HOLDOUT_CORE_FACTS` of its concept's
 * teachable, unmuted facts, T1 first (then their order on the card). A set or core with no such fact
 * has nothing to write from: its slot is left out and stays empty.
 */
export async function freshWork(userId: string, bp: MockBlueprint): Promise<HoldoutSlotWork[]> {
  const slots = bp.slots.filter((s) => s.fresh && HOLDOUT_FORMATS.has(s.format));
  const setIds = slots.filter((s) => s.unitKind === "set").map((s) => s.unitId);
  const coreIds = slots.filter((s) => s.unitKind === "core").map((s) => s.unitId);
  const facts = setIds.length || coreIds.length ? (await prisma.conceptFact.findMany({
    where: { userId, muted: false, OR: [...(setIds.length ? [{ setId: { in: setIds } }] : []), ...(coreIds.length ? [{ conceptId: { in: coreIds } }] : [])] },
    orderBy: [{ setPos: "asc" }, { ordinal: "asc" }, { id: "asc" }], select: FACT_SELECT,
  })).filter(teachable) : [];
  const byTier = (a: FactRow, b: FactRow) => (TIER_RANK[a.tier] ?? 1) - (TIER_RANK[b.tier] ?? 1) || a.ordinal - b.ordinal || (a.id < b.id ? -1 : 1);
  return slots.flatMap((s): HoldoutSlotWork[] => {
    const factIds = s.unitKind === "fact" ? [s.unitId]
      : s.unitKind === "set" ? facts.filter((f) => f.setId === s.unitId).map((f) => f.id)
        : s.unitKind === "core" ? facts.filter((f) => f.conceptId === s.unitId).sort(byTier).slice(0, HOLDOUT_CORE_FACTS).map((f) => f.id) : [];
    return factIds.length ? [{ slotId: mockSlotId(s), factIds }] : [];
  });
}

// §3 assembling

/** The pool items a blueprint took, live → holdout in one id-scoped `updateMany` that matches only a
 *  live, non-holdout, never-exposed row (an item served meanwhile stays live; its slot stays empty). */
async function ensureHoldout(userId: string, bp: MockBlueprint): Promise<number> {
  const ids = [...new Set(bp.slots.flatMap((s) => (!s.fresh && s.itemId ? [s.itemId] : [])))];
  if (!ids.length) return 0;
  return (await prisma.conceptItem.updateMany({
    where: { userId, id: { in: ids }, status: "live", holdout: false, exposures: 0 }, data: { status: "holdout", holdout: true, version: { increment: 1 } },
  })).count;
}

/** A stored blueprint: a mock not started yet re-ensures its pool items holdout (a run that died after
 *  the blueprint's CAS left some live) and hands back its fresh work; a started one is returned as is. */
async function storedResult(userId: string, mock: MockRow, stored: MockBlueprint): Promise<AssembledMock> {
  if (!NOT_STARTED.includes(mock.status)) return { created: false, blueprint: stored, fresh: [] };
  await ensureHoldout(userId, stored);
  return { created: false, blueprint: stored, fresh: await freshWork(userId, stored) };
}

/**
 * Assembles mock `mockId` once (SK12-07). A stored blueprint (`parseBlueprint` ≠ null, whatever the
 * status) → `created: false`, its pool items re-ensured holdout. Else only a planned or proposed mock:
 * units and pool as above → `buildMockBlueprint(the linked profile, pool, units, mockId, policy)` →
 * the blueprint, its `durationMin` and the status (planned → ready, proposed stays proposed) by CAS on
 * the mock's version where the blueprint is still "{}" FIRST — a lost CAS re-reads and returns the
 * winner's blueprint — then the pool items live → holdout. `fresh`: the holdout author's work
 * (`freshWork`). A module with no unit yet stores nothing (`created: false`, no slot): a later
 * assembly or the start tries again. Null for a foreign or unknown mock, an unassembled one in another
 * state, or one whose exam is gone.
 */
export async function assembleMock(userId: string, mockId: string, now: Date = new Date()): Promise<AssembledMock | null> {
  let mock = await findMock(userId, mockId);
  if (!mock) return null;
  const stored = parseBlueprint(mock.blueprint);
  if (stored) return storedResult(userId, mock, stored);
  if (!ASSEMBLE_FROM.includes(mock.status)) return null;
  const units = await mockUnits(userId, mock, now);
  if (!units) return null;
  const [pool, profile] = await Promise.all([holdoutPool(userId, mock, units, now), linkedProfile(userId, mock.examId)]);
  const bp = buildMockBlueprint(profile, pool, units, mock.id, CONCEPT_POLICY.mock);
  if (!bp.slots.length) return { created: false, blueprint: bp, fresh: [] };
  for (let t = 0; t < CAS_TRIES; t++) {
    const cas = await prisma.conceptMock.updateMany({
      where: { id: mock.id, userId, version: mock.version, blueprint: "{}", status: { in: ASSEMBLE_FROM } },
      data: { blueprint: JSON.stringify(bp), durationMin: bp.durationMin, status: mock.status === "planned" ? "ready" : mock.status, version: { increment: 1 } },
    });
    if (cas.count) {
      await ensureHoldout(userId, bp);
      return { created: true, blueprint: bp, fresh: await freshWork(userId, bp) };
    }
    const again = await findMock(userId, mockId);
    if (!again) return null;
    const winner = parseBlueprint(again.blueprint);
    if (winner) return storedResult(userId, again, winner);
    if (!ASSEMBLE_FROM.includes(again.status)) return null;
    mock = again;
  }
  return null;
}

// §4 the run's call cap

/** Calls a mock run keeps free beyond its planned calls (`:r1` retries, format reminders; SK12-14). */
export const MOCK_CAP_RESERVE = 4;

/**
 * The mock run's call cap raised to ≥ its callCount + `calls` + `MOCK_CAP_RESERVE`, never lowered
 * (SK12-14): the assembly's holdout calls (two per call, its targeted retry, plus one check per fresh
 * slot), the submit's grades (a deep answer two: its grade and its 100 % audit). CAS on the cap it read.
 * The cap it now has, or null when the run is gone.
 */
export async function raiseMockRunCap(runId: string, calls: number): Promise<number | null> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { callCap: true, callCount: true } });
    if (!run) return null;
    const cap = run.callCount + Math.max(0, Math.ceil(calls)) + MOCK_CAP_RESERVE;
    if (run.callCap >= cap) return run.callCap;
    const cas = await prisma.conceptRun.updateMany({ where: { id: runId, callCap: run.callCap }, data: { callCap: cap } });
    if (cas.count) return cap;
  }
  return null;
}

// §5 held calls

/**
 * The fresh slots the `author_holdout` calls of mock `mockId`'s run hold — their inputs' `slotIds`: a call waiting, running
 * or done, or one that asked the model, whatever came of it (written, rejected or failed: a slot is asked once per mock,
 * K-E2). A call that failed, was cancelled or skipped without a model call (`calls` 0) — it came due while the mock was
 * skipped and had no slot left to show — asked nothing and holds nothing (COR-R2-04). `next` is the first free n of
 * `ho:<mockId>:<n>` past every call's key (0 while the run has none: the first is `ho:<mockId>` itself,
 * `concept-item-dag.ts › planHoldoutTasks`). A blueprint assembled again after a skip plans only the slots no call holds,
 * under keys past the taken ones (P12-COR-04).
 */
export function heldHoldout(mockId: string, tasks: readonly { key: string; input: string; status: string; calls: number }[]): { slots: Set<string>; next: number } {
  const first = holdoutKey(mockId);
  const slots = new Set<string>();
  let next = 0;
  for (const t of tasks) {
    const ids = json<{ slotIds?: unknown }>(t.input, {}).slotIds;
    const asks = t.calls > 0 || !UNANSWERED.includes(t.status);
    if (asks && Array.isArray(ids)) for (const id of ids) if (typeof id === "string") slots.add(id);
    const n = t.key === first ? 0 : t.key.startsWith(`${first}:`) && /^\d+$/.test(t.key.slice(first.length + 1)) ? Number(t.key.slice(first.length + 1)) : null;
    if (n !== null) next = Math.max(next, n + 1);
  }
  return { slots, next };
}
