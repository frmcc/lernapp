/**
 * The memory and depth dials of the Konzept-Lernen team engine on the database (book §5.4.9,
 * docs/concepts-schedule.md): new units at card commit, every graded attempt's signal, confirmed
 * confident errors, the chronic-debt demotion to sweeps, the P9b member and set rows the P9c rule
 * retires. What the dials read: `concept-memory-events.ts`; the revisions of a changed attempt
 * (audit, appeal, report, override, refutation): `concept-memory-replay.ts`; the (lecture, study day)
 * ReviewLog row a signal recomputes: `concept-review-log.ts`.
 *
 * A team date writer (root rule 4): ladderDueDate is the memory rule's levelled plan,
 * nextReviewDate is derived from it (study-day mask, exam window, pull, exam snap); the sweep
 * demotion writes only nextReviewDate. Root rule 5: one compare-and-set per row on `version`
 * with at most two re-read retries, never a `$transaction`; inserts row by row, P2002 = there
 * (D43); every query scoped by userId. Stored dates are Berlin day starts (`concept-days.ts ›
 * berlinDateOfDay`), lastReviewAt the answer's instant. Rules: `concept-memory.ts`,
 * `concept-depth.ts`, `concept-window.ts`; every number `CONCEPT_POLICY`.
 *
 */
// SECTIONS (grep "^// §"): §1 new units · §2 one unit's review · §3 depth · §4 the signal · §5 flags, sweeps, retired rows
import type { Prisma } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { nextStudyDayBy } from "@/lib/concepts/concept-calendar";
import { berlinDateOfDay, studyDayNumber } from "@/lib/concepts/concept-days";
import {
  creditCoreRecall, decideDeep, decideStage, depthPhaseOf, type DeepDecision, type DeepResult, type DepthState,
} from "@/lib/concepts/concept-depth";
import { CARD_KINDS, isTeachable, type AnchorLevel, type CardKind, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { setRowPlan } from "@/lib/concepts/concept-fact-rows";
import { depthTargetFor, type DepthForm, type DepthRoute } from "@/lib/concepts/concept-item-contract";
import type { AttemptSignal, MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import {
  MEMORY_RULE_VERSION, decideMemory, deriveNextDay, derivedFloorDay, focusIntakeDay, intakeDayFor, levelLadderDay, predictedRecall, type MemoryDecision,
  type MemoryState,
} from "@/lib/concepts/concept-memory";
import {
  DEEP_FAMILIES, covers, dateOf, dayOf, deepResultOfFacts, dialPlanningFor, factsOfSignal, findUnit, memoryEvent, stateOf, unitDay,
  type AttemptFacts, type DialModule, type DialPlanning, type MemoryRow, type MinuteLoad, type UnitDay, type UnitRef,
} from "@/lib/concepts/concept-memory-events";
import { CONCEPT_POLICY, factRoleOf } from "@/lib/concepts/concept-policy";
import { upsertConceptReviewLog, type ReviewLogResult } from "@/lib/concepts/concept-review-log";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { examPhase, unitExamFor, windowConsumedBy } from "@/lib/concepts/concept-window";

const P = CONCEPT_POLICY;
const HOUR_MS = 3_600_000;

// §1 new units

export interface NewUnit {
  unitKind: MemoryUnitKind; unitId: string; conceptId: string; lectureId: string;
  semester: number; subjectMain: string; moduleCode: string;
  /** The unit's own tier; a Kern core and a procedure are introduced like T1. */
  tier: Tier;
  factType?: FactType | null;
  /** Sorted ids of the concept and its CONFUSED_WITH partner (`pairKeyOf`). */
  pairKey?: string | null;
  /** Position among the upload's units of its tier: spreads the T2 intake days. */
  index?: number;
  /** A backfilled lecture (K-L6): its T2 units become sweep-only. */
  backfill?: boolean;
  /** [P3d] The upload's T2 role (`UploadRunCaps.t2Spaced`); absent: `factRoleOf` without minutes. */
  t2Spaced?: boolean;
  /** [P14 review r2 DS14R2-01] Created muted (a sheet's unit of a concept he muted); an existing row is never written. */
  muted?: boolean;
  /** The attachment focus adds it (`concept-focus-store.ts`): a T3 unit is spaced at T2's intake (never past an exam's E − 2,
   *  `concept-memory.ts › focusIntakeDay`), its row marked `add`. */
  focusAdd?: true;
}
export interface IntroduceResult { created: number; existing: number; library: number; foreign: number; firstIntakeDay: number | null }

/** The ConceptMemory pairKey of a concept and its confusion partner. */
export function pairKeyOf(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * At card commit, backfill and revisions (book §5.4.9, errata 3): a spaced unit (T1, a core, a
 * procedure; T2 when its upload chose spaced T2, `t2Spaced` [P3d]) gets a phase-new row with its
 * intake day as both dates; any other T2 unit (a backfilled T2 always) is sweep-only with no date
 * — the exam layer places its sweep day (`concept-window.ts › placeSweeps`); a T3 unit is
 * library-only and gets no row, unless the attachment focus adds it (`focusAdd`: spaced, T2's
 * intake by `focusIntakeDay`, `focus` "add" and `focusAt` now).
 * Row by row, P2002 = the unit already has its row (an unchanged fact keeps it). A unit of a
 * concept the user does not own is skipped.
 */
export async function introduceUnits(userId: string, units: readonly NewUnit[], now: Date): Promise<IntroduceResult> {
  const out: IntroduceResult = { created: 0, existing: 0, library: 0, foreign: 0, firstIntakeDay: null };
  if (!units.length) return out;
  const today = studyDayNumber(now);
  const owned = new Set((await prisma.concept.findMany({ where: { userId, id: { in: [...new Set(units.map((u) => u.conceptId))] } }, select: { id: true } })).map((c) => c.id));
  const planning = dialPlanningFor(userId, now);
  const { isStudy } = await planning.study();
  const nextStudy = (d: number) => nextStudyDayBy(d, isStudy);
  const examDayOf = async (u: NewUnit) =>
    unitExamFor((await planning.lectureDay(u.lectureId)) ?? today, (await planning.module(u.semester, u.subjectMain)).exams, today + 1)?.day ?? null;
  for (const u of units) {
    if (!owned.has(u.conceptId)) { out.foreign++; continue; }
    const spacedKind = u.unitKind === "core" || u.unitKind === "procedure";
    const add = u.focusAdd === true && u.tier === "T3";
    const role = spacedKind || add ? "spaced" : u.backfill && u.tier === "T2" ? "sweep"
      : u.tier === "T2" && u.t2Spaced !== undefined ? (u.t2Spaced ? "spaced" : "sweep") : factRoleOf(u.tier);
    if (role === "library") { out.library++; continue; }
    const intake = add ? focusIntakeDay(u.index ?? 0, today, await examDayOf(u), isStudy, P.memory)
      : role === "spaced" ? intakeDayFor(spacedKind ? "T1" : u.tier, u.index ?? 0, today, nextStudy, P.memory) : null;
    try {
      await prisma.conceptMemory.create({
        data: {
          userId, conceptId: u.conceptId, lectureId: u.lectureId, semester: u.semester, subjectMain: u.subjectMain, moduleCode: u.moduleCode,
          unitKind: u.unitKind, unitId: u.unitId, tier: u.tier, factType: u.factType ?? null, pairKey: u.pairKey ?? null, phase: "new",
          stability: P.memory.initialStability, stage: u.unitKind === "procedure" ? 1 : 0, sweepOnly: role === "sweep", muted: u.muted === true,
          ladderDueDate: dateOf(intake), nextReviewDate: dateOf(intake), ruleVersion: MEMORY_RULE_VERSION, ...(add ? { focus: "add", focusAt: now } : {}),
        },
      });
      out.created++;
      if (intake !== null && (out.firstIntakeDay === null || intake < out.firstIntakeDay)) out.firstIntakeDay = intake;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      out.existing++;
    }
  }
  return out;
}

// §2 one unit's review

/** The answer's instant when it lies in its study day, else noon Berlin of that day. */
export const instantOf = (day: number, at: Date | null): Date => (at && studyDayNumber(at) === day ? at : new Date(berlinDateOfDay(day).getTime() + 12 * HOUR_MS));

export interface Placed { ladderDay: number; nextDay: number; examId: string | null; windowDay: number | null; windowDone: number | null; pullDone: number | null }

/**
 * Both dates after a decision on `day`: the ladder levelled on the minute load (a sweep floor
 * kept), window and pull consumption (any review in [E−10, E−2] consumes the window; a review on
 * or after a pull day the pull), the due day derived with the exam snap as a floor.
 */
export function place(r: MemoryRow, next: MemoryState, gap: number, floor: number | null, day: number, ctx: UnitDay & { mod: DialModule },
  isStudy: (d: number) => boolean, load: MinuteLoad, done: { window: number | null; pull: number | null }): Placed {
  const ladderDay = levelLadderDay(day + gap, gap, load.at, isStudy, floor);
  let examId = r.examId;
  let windowDay = dayOf(r.windowDay);
  let windowDone = done.window;
  const winExam = (r.examId && ctx.mod.exams.find((e) => e.examId === r.examId)) || ctx.exam;
  if (!r.sweepOnly && winExam && windowDone === null && windowConsumedBy(day, winExam.day, P.window)) {
    if (examId !== winExam.examId) { examId = winExam.examId; windowDay = null; }
    windowDone = day;
  }
  const pullDay = dayOf(r.pullDay);
  const pullDone = done.pull ?? (pullDay !== null && pullDay <= day ? day : null);
  const floorDay = derivedFloorDay({ ...next, ladderDay }, ctx.exam?.day ?? null, ctx.target, P.memory);
  const nextDay = deriveNextDay({ ladderDay, lastReviewDay: next.lastReviewDay, windowDay, windowDone: windowDone !== null, pullDay, pullDone: pullDone !== null, floorDay }, isStudy);
  return { ladderDay, nextDay, examId, windowDay, windowDone, pullDone };
}

export function placedColumns(p: Placed) {
  const ladder = berlinDateOfDay(p.ladderDay);
  return {
    ladderDueDate: ladder, nextReviewDate: p.nextDay === p.ladderDay ? ladder : berlinDateOfDay(p.nextDay), examId: p.examId,
    windowDay: dateOf(p.windowDay), windowDoneAt: dateOf(p.windowDone), pullDoneAt: dateOf(p.pullDone),
  };
}

export interface UnitResult {
  kind: MemoryUnitKind; id: string;
  /** `stale`: the answer's study day lies before the row's last review (a late regrade or resumed run) — nothing moved. */
  outcome: MemoryDecision["outcome"] | "missing" | "conflict" | "stale";
  /** The dial's recall for the unit on the attempt day, before the attempt (calibration). */
  predicted: number | null;
  ladderDay: number | null; nextDay: number | null; stage: number | null;
}

/** applyMemoryReview (book §5.4.9): one attempt on one unit, CAS on the memory row. A grown or introduced core earns
 *  its depth-1 credit (`creditCoreRecall`) — [P15] never from an integration item: its answer moves the Kern's core row,
 *  never the depth dial (P3b erratum 2; `concept-integration.ts`). An answer of a study day before the row's last review
 *  is `stale` and moves nothing — no lapse after a newer review, lastReviewAt never back (the replay drops it too:
 *  `concept-memory-events.ts › attemptHistory`). */
async function reviewUnit(userId: string, ref: UnitRef, f: AttemptFacts, planning: DialPlanning): Promise<UnitResult> {
  const { isStudy } = await planning.study();
  const load = await planning.load();
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const r = await findUnit(userId, ref);
    if (!r) return { ...ref, outcome: "missing", predicted: null, ladderDay: null, nextDay: null, stage: null };
    const state = stateOf(r);
    if (state.lastReviewDay !== null && f.day < state.lastReviewDay) {
      return { ...ref, outcome: "stale", predicted: null, ladderDay: dayOf(r.ladderDueDate), nextDay: dayOf(r.nextReviewDate), stage: ref.kind === "procedure" ? r.stage : null };
    }
    const ctx = await unitDay(planning, r, f.day);
    const ev = memoryEvent(f, ref.kind, ctx.exam?.day ?? null);
    const d = decideMemory(state, ev, ctx.target, P.memory);
    const staged = ref.kind === "procedure" && (f.context === "spaced" || f.context === "refresh");
    const stage = staged ? decideStage(r.stage || 1, ev.correct, P.procedure) : r.stage;
    const pairKey = !ev.correct && f.partnerId && f.partnerId !== r.conceptId && !r.pairKey ? pairKeyOf(r.conceptId, f.partnerId) : r.pairKey;
    const result: UnitResult = { ...ref, outcome: d.outcome, predicted: predictedRecall(state, f.day), ladderDay: dayOf(r.ladderDueDate), nextDay: dayOf(r.nextReviewDate), stage: ref.kind === "procedure" ? stage : null };
    let data: Prisma.ConceptMemoryUpdateManyMutationInput = { stage, pairKey };
    let placed: Placed | null = null;
    if (d.gapDays !== null) {
      const n = d.next;
      placed = place(r, n, d.gapDays, d.floorDay, f.day, ctx, isStudy, load, { window: dayOf(r.windowDoneAt), pull: dayOf(r.pullDoneAt) });
      data = {
        ...data, phase: n.phase, stability: n.stability, reps: n.reps, lapses: n.lapses, lastReviewAt: instantOf(f.day, f.at), lastConfidence: n.lastConfidence,
        lastSource: ev.source, lastForm: n.lastForm, lastCorrect: n.lastCorrect, highConfError: false, ruleVersion: n.ruleVersion, ...placedColumns(placed),
      };
    } else if (stage === r.stage && pairKey === r.pairKey) return result;
    const cas = await prisma.conceptMemory.updateMany({ where: { id: r.id, userId, version: r.version }, data: { ...data, version: { increment: 1 } } });
    if (!cas.count) continue;
    if (placed) {
      load.move(dayOf(r.nextReviewDate), placed.nextDay, ref.kind);
      Object.assign(result, { ladderDay: placed.ladderDay, nextDay: placed.nextDay });
    }
    if (stage !== r.stage) await prisma.conceptProcedure.updateMany({ where: { id: r.unitId, userId }, data: { stage } });
    if (ref.kind === "core" && f.family !== "integration" && (d.outcome === "grow" || d.outcome === "intro")) {
      await writeDepth(userId, ref.id, (s, target) => creditCoreRecall(s, target, { day: f.day, grew: d.outcome === "grow", context: f.context, intro: d.outcome === "intro" }, P.depth));
    }
    return result;
  }
  return { ...ref, outcome: "conflict", predicted: null, ladderDay: null, nextDay: null, stage: null };
}

// §3 depth

const DEPTH_SELECT = {
  id: true, lane: true, kern: true, cardKind: true, depthFull: true, lectureId: true, semester: true, subjectMain: true, depth: true, depthPasses: true,
  depthLastPassAt: true, depthLastDeepAt: true, depthRoute: true, depthRoutePartnerId: true, depthRouteAt: true, depthLastForm: true, version: true,
} as const;
type DepthRow = Prisma.ConceptGetPayload<{ select: typeof DEPTH_SELECT }>;
const ROUTES: readonly DepthRoute[] = ["worked_contrast", "contrast_pair", "methods_lens", "stepdown"];

function depthStateOf(c: DepthRow): DepthState {
  return {
    depth: c.depth, passes: c.depthPasses, lastPassDay: dayOf(c.depthLastPassAt), lastDeepDay: dayOf(c.depthLastDeepAt),
    route: ROUTES.find((r) => r === c.depthRoute) ?? null, routePartnerId: c.depthRoutePartnerId, routeDay: dayOf(c.depthRouteAt),
    lastForm: (c.depthLastForm as DepthForm | null) ?? null,
  };
}
const kindOf = (c: DepthRow): CardKind | null => CARD_KINDS.find((k) => k === c.cardKind) ?? null;
const sameDepth = (a: DepthState, b: DepthState) => (Object.keys(a) as (keyof DepthState)[]).every((k) => a[k] === b[k]);

/** CAS on the Concept depth columns of a Kern concept (no-op for any other concept). An adopted ladder concept's `version`
 *  is the ladder's (P11, D5): its CAS compares every column the decision read instead, `version` stays as it was. */
export async function writeDepth(userId: string, conceptId: string, decide: (s: DepthState, target: number, c: DepthRow, kind: CardKind) => DepthState | Promise<DepthState>): Promise<{ before: DepthState; after: DepthState } | null> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const c = await prisma.concept.findFirst({ where: { id: conceptId, userId }, select: DEPTH_SELECT });
    const kind = c ? kindOf(c) : null;
    if (!c || !c.kern || !kind) return null;
    const before = depthStateOf(c);
    const after = await decide(before, depthTargetFor(kind, c.depthFull, P.depth), c, kind);
    if (sameDepth(before, after)) return { before, after };
    const { version, lane, ...read } = c, ladder = lane === "ladder";
    const cas = await prisma.concept.updateMany({
      where: ladder ? { userId, ...read } : { id: c.id, userId, version },
      data: {
        depth: after.depth, depthPasses: after.passes, depthLastPassAt: dateOf(after.lastPassDay), depthLastDeepAt: dateOf(after.lastDeepDay),
        depthRoute: after.route, depthRoutePartnerId: after.routePartnerId, depthRouteAt: dateOf(after.routeDay), depthLastForm: after.lastForm,
        ...(ladder ? {} : { version: { increment: 1 } }),
      },
    });
    if (cas.count) return { before, after };
  }
  return null;
}

/**
 * The depth update of one graded deep attempt (book §5.4.2, D18): `decideDeep` at the phase of
 * the concept's exam on `day` (the attempt's study day) → the Concept depth columns (CAS). With
 * `attemptId` it runs at most once (ConceptAttempt.depthAppliedAt), so the audit resolver may call
 * it after the primary grade. A contrast-pair route records the confusion on the core
 * (`pairKey`): a leech with a recorded confusion is served as a discrimination item.
 */
export async function applyDepthFromDeep(userId: string, conceptId: string, result: DeepResult | ((s: DepthState) => DeepResult), day: number,
  opts: { attemptId?: string; now?: Date; planning?: DialPlanning } = {}): Promise<DeepDecision["outcome"] | "skipped"> {
  const now = opts.now ?? new Date();
  if (opts.attemptId) {
    const claim = await prisma.conceptAttempt.updateMany({ where: { id: opts.attemptId, userId, depthAppliedAt: null }, data: { depthAppliedAt: now } });
    if (!claim.count) return "skipped";
  }
  const planning = opts.planning ?? dialPlanningFor(userId, now);
  let decision: DeepDecision | null = null;
  await writeDepth(userId, conceptId, async (s, target, c, kind) => {
    const mod = await planning.module(c.semester, c.subjectMain);
    const lectureDay = (await planning.lectureDay(c.lectureId)) ?? day;
    const phase = depthPhaseOf(examPhase({ examDays: mod.exams.filter((e) => covers(e, lectureDay, mod.exams)).map((e) => e.day) }, day));
    decision = decideDeep(s, target, typeof result === "function" ? result(s) : result, day, phase, kind, P.depth);
    return decision.next;
  });
  const d = decision as DeepDecision | null;
  if (!d) return "skipped";
  if (d.discrimination) {
    await prisma.conceptMemory.updateMany({
      where: { userId, unitKind: "core", unitId: conceptId, pairKey: null },
      data: { pairKey: pairKeyOf(conceptId, d.discrimination.partnerId), version: { increment: 1 } },
    });
  }
  return d.outcome;
}

// §4 the signal

export interface SignalResult {
  applied: boolean;
  /** Why nothing moved: sent before, void or disputed, no such attempt or item for the user, or
   *  the attempt is not graded (an ungraded, pending or void attempt never signals). */
  reason: "duplicate" | "void" | "missing" | "not_graded" | null;
  units: UnitResult[];
  /** The depth dial: its outcome, "deferred" while the audit is pending, null for other items. */
  depth: DeepDecision["outcome"] | "deferred" | "skipped" | null;
  reviewLog: ReviewLogResult | null;
}

/**
 * Every final attempt, exactly once (book §5.3.9): the attempt's `signalSentAt` is claimed here
 * (CAS where null and status graded), so a repeated call is a no-op and callers never set it.
 * Per `signal.unitRefs` the memory review (`decideMemory` by `climbContext`, the day's target,
 * levelled ladder, derived due day, window and pull consumption, both dates; a core's depth-1
 * credit, never from an integration item [P15]; a procedure's stage), then the deep item's depth
 * update unless its audit is pending (D18), then the ReviewLog row. A void or disputed attempt
 * moves nothing.
 */
export async function applyAttemptSignal(signal: AttemptSignal, planning?: DialPlanning): Promise<SignalResult> {
  const { userId } = signal;
  const none = (reason: SignalResult["reason"]): SignalResult => ({ applied: false, reason, units: [], depth: null, reviewLog: null });
  const claim = await prisma.conceptAttempt.updateMany({ where: { id: signal.attemptId, userId, signalSentAt: null, status: "graded" }, data: { signalSentAt: new Date() } });
  if (!claim.count) {
    const a = await prisma.conceptAttempt.findFirst({ where: { id: signal.attemptId, userId }, select: { signalSentAt: true } });
    return none(!a ? "missing" : a.signalSentAt ? "duplicate" : "not_graded");
  }
  const item = await prisma.conceptItem.findFirst({ where: { id: signal.itemId, userId }, select: { lectureId: true, conceptId: true } });
  if (!item) return none("missing");
  const f = factsOfSignal(signal);
  if (f.void) return none("void");
  const plan = planning ?? dialPlanningFor(userId, f.at ?? new Date());
  const units: UnitResult[] = [];
  for (const ref of signal.unitRefs) units.push(await reviewUnit(userId, ref, f, plan));
  let depth: SignalResult["depth"] = null;
  const conceptId = signal.unitRefs.find((u) => u.kind === "core")?.id ?? item.conceptId;
  if (DEEP_FAMILIES.has(signal.family) && conceptId) {
    depth = signal.audit === "pending" ? "deferred"
      : await applyDepthFromDeep(userId, conceptId, deepResultOfFacts(f), f.day, { attemptId: signal.attemptId, planning: plan });
  }
  const reviewLog = item.lectureId ? await upsertConceptReviewLog(userId, item.lectureId, signal.studyDay) : null;
  return { applied: true, reason: null, units, depth, reviewLog };
}

// §5 flags, sweeps, retired rows

/** Rows one `updateMany` names at most (an id list, never a `$transaction`). */
const ID_CHUNK = 400;

/**
 * A confirmed confident error (D61, K-M2): the unit gets next-day priority
 * (`ConceptMemory.highConfError`, cleared by its next graded review). Refused when a newer
 * review than the attempt's study day already landed.
 */
export async function confirmConfidentError(userId: string, unit: UnitRef, attemptId: string): Promise<boolean> {
  const a = await prisma.conceptAttempt.findFirst({ where: { id: attemptId, userId }, select: { studyDay: true } });
  const r = a ? await findUnit(userId, unit) : null;
  if (!a || !r || (r.lastReviewAt && studyDayNumber(r.lastReviewAt) > a.studyDay)) return false;
  const res = await prisma.conceptMemory.updateMany({ where: { id: r.id, userId }, data: { highConfError: true, version: { increment: 1 } } });
  return res.count > 0;
}

/**
 * Chronic debt (K-L3, errata 7; the night's `plan_night`): fact and set units become sweep-only
 * — recognition before the exam, no spaced recall. `updateMany` by unit id list; the derived day
 * is re-derived for the sweep window, i.e. cleared until the exam layer places the unit's sweep
 * day (`concept-window.ts › placeSweeps`); `ladderDueDate` is never touched, so the plan
 * survives. Tier and phase stay (a demoted T1 fact still counts as T1). Returns the rows changed.
 */
export async function markSweepOnly(userId: string, unitIds: readonly string[]): Promise<number> {
  const ids = [...new Set(unitIds)];
  let changed = 0;
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const res = await prisma.conceptMemory.updateMany({
      where: { userId, unitId: { in: ids.slice(i, i + ID_CHUNK) }, unitKind: { in: ["fact", "set"] }, sweepOnly: false },
      data: { sweepOnly: true, nextReviewDate: null, version: { increment: 1 } },
    });
    changed += res.count;
  }
  return changed;
}

/**
 * [P9c] The P9b engine's member and set rows under the FID-5 rule (P11 runs it once per user,
 * before the first plan): a member of a UNIT set that states no claim of its own, and a muted set's
 * member, are studied through the set row now, and a set that is no unit set (a course of
 * statements, a set of claims, a dropped one) through its members' fact rows — the rule of
 * `concept-fact-rows.ts › setRowPlan`, by which `commitCardRevision` introduces. Mutes those fact
 * and set rows (`muted`, version + 1) and writes no date: both dates stay, so an unmute restores the
 * plan (root rule 4), and a set row keeps its tier. Idempotent (only unmuted rows change);
 * `updateMany` by id list, never `$transaction` (root rule 5). Returns the rows muted.
 */
export async function retireMemberRows(userId: string): Promise<{ facts: number; sets: number }> {
  const sets = await prisma.conceptFactSet.findMany({ where: { userId }, select: { id: true, muted: true, status: true } });
  const members = sets.length ? await prisma.conceptFact.findMany({
    where: { userId, setId: { not: null } },
    select: { id: true, setId: true, type: true, keySlot: true, subject: true, value: true, status: true, match: true, framed: true, risk: true, muted: true },
  }) : [];
  const plan = setRowPlan(sets.filter((s) => s.status !== "dropped"), members.map((f) => ({
    ...f, live: !f.muted && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk }),
  })));
  return {
    facts: await setRowsMuted(userId, "fact", [...plan.rowless], true),
    sets: await setRowsMuted(userId, "set", sets.filter((s) => !plan.unitSets.has(s.id)).map((s) => s.id), true),
  };
}

/** [P9c review] Mutes or unmutes the fact or set rows of `ids` (`muted`, version + 1; rows already so
 *  stay): no date, no tier, so a mute is undone by an unmute (root rule 4); `updateMany` by id list,
 *  never `$transaction` (root rule 5). The set rule's writer (`retireMemberRows`,
 *  `concept-row-reconcile.ts › reconcileSetRows`). Returns the rows changed. */
export async function setRowsMuted(userId: string, unitKind: "fact" | "set", ids: readonly string[], muted: boolean): Promise<number> {
  let changed = 0;
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    changed += (await prisma.conceptMemory.updateMany({
      where: { userId, unitKind, unitId: { in: ids.slice(i, i + ID_CHUNK) }, muted: !muted }, data: { muted, version: { increment: 1 } },
    })).count;
  }
  return changed;
}
