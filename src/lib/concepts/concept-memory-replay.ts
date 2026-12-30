/**
 * The revisions of the team's memory and depth dials (book §5.4.9, §5.3.9; split from
 * `concept-memory-store.ts` along the size cap): an audit, appeal, report, override or refutation
 * changed a final attempt, so every unit it scheduled is replayed from its attempt history, a
 * core's depth-1 credit follows the replay (never an integration attempt's, P15), and a deep
 * attempt's depth is revised. A date writer like the store (root rule 4): both dates on every
 * ladder move, one compare-and-set per row on `version` with at most two re-read retries, never a
 * `$transaction`, every query scoped by userId.
 */
// SECTIONS (grep "^// §"): §1 replay · §2 revisions
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { nextStudyDayBy } from "@/lib/concepts/concept-calendar";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { creditCoreRecall, decideStage, isRemedial, reviseDepth, revokeCoreCredit, type DeepDecision } from "@/lib/concepts/concept-depth";
import type { ClimbContext, DepthForm } from "@/lib/concepts/concept-item-contract";
import type { AttemptSignal, MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { decideMemory, newState, seedCoreFromLadder, type MemoryDecision, type MemoryState, type ReviewEvent, type ReviewSource } from "@/lib/concepts/concept-memory";
import {
  DEEP_FAMILIES, EMPTY_DEPTH, attemptHistory, dateOf, dayOf, deepResultOfFacts, dialPlanningFor, factsOfSignal, findUnit, memoryEvent, stateOf, tierOf, unitDay,
  type DialPlanning, type MemoryRow, type UnitRef,
} from "@/lib/concepts/concept-memory-events";
import { applyDepthFromDeep, instantOf, place, placedColumns, writeDepth } from "@/lib/concepts/concept-memory-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { upsertConceptReviewLog, type ReviewLogResult } from "@/lib/concepts/concept-review-log";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { windowConsumedBy } from "@/lib/concepts/concept-window";

const P = CONCEPT_POLICY;

// §1 replay

export interface ReplayResult {
  outcome: "replayed" | "unchanged" | "missing" | "conflict";
  decisions: { day: number; outcome: MemoryDecision["outcome"]; context: ClimbContext }[];
  ladderDay: number | null; nextDay: number | null;
}

const SEED_SELECT = {
  id: true, createdAt: true, kern: true, lane: true, dialsAdoptedAt: true, level: true, phase: true, maintenance: true, lapseCount: true, lastGradedAt: true, ladderDueDate: true,
  nextReviewDate: true,
} as const;
/** Merges `coreSeedOf` follows a chain through at most (a guard: each link is one applied merge). */
const MERGE_CHAIN_MAX = 16;
/** A merge revision's note prefix (`concept-merge-apply.ts › mergedFromNote`; a local copy: that module imports this one). */
const MERGED_FROM = "merged_from:";
const adoptedLadder = (c: { lane: string; dialsAdoptedAt: Date | null }): boolean => c.lane === "ladder" && c.dialsAdoptedAt !== null;
const seedRow = (userId: string, id: string) => prisma.concept.findFirst({ where: { id, userId }, select: SEED_SELECT });
type SeedRow = NonNullable<Awaited<ReturnType<typeof seedRow>>>;

/** The concepts merged into `conceptId`, down a chain of merges too, in the order the merges brought them in: the direct
 *  ones by their merge revision on it (`merged_from:<id>`, rev ascending; one without a revision yet — a cut merge — after
 *  them, then by createdAt and id), each followed by those merged into it before. */
async function mergedIn(userId: string, conceptId: string, seen: Set<string>, depth: number): Promise<SeedRow[]> {
  if (depth >= MERGE_CHAIN_MAX) return [];
  const merged = (await prisma.concept.findMany({ where: { userId, mergedIntoId: conceptId }, select: SEED_SELECT })).filter((m) => !seen.has(m.id));
  if (!merged.length) return [];
  for (const m of merged) seen.add(m.id);
  const revs = await prisma.conceptCardRevision.findMany({
    where: { userId, conceptId, reason: "merge", note: { in: merged.map((m) => `${MERGED_FROM}${m.id}`) } }, select: { rev: true, note: true },
  });
  const revOf = new Map(revs.map((r) => [(r.note ?? "").slice(MERGED_FROM.length), r.rev]));
  const at = (m: SeedRow) => revOf.get(m.id) ?? Number.MAX_SAFE_INTEGER;
  merged.sort((a, b) => at(a) - at(b) || a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const out: SeedRow[] = [];
  for (const m of merged) out.push(m, ...(await mergedIn(userId, m.id, seen, depth + 1)));
  return out;
}

/**
 * The concept whose frozen ladder columns seed a core row of `conceptId` (book §5.6): the concept itself when it is an
 * adopted ladder concept; else (P15 review DS-02, r2 RQ-02 / DS-03) the FIRST adopted ladder Kern concept the merges
 * brought in (`› mergedIn`: by merge, directly or down a chain) — whether its core row moved onto `conceptId`
 * (`concept-merge-units.ts › carryKern`: a target without a core row, so no seed before it) or stands muted beside the
 * target's own, which the merge's step 11 replayed from this seed (`concept-merge-apply.ts › applyMerge`). A later merge
 * never displaces a seed already established (r2 review DS-02, RQ-01: an older adopted Kern merged second would re-seed
 * the carried core). Null: a new unit's seed. A source concept deleted with its lecture takes its seed with it
 * (docs/concepts-graph.md OPEN 2).
 */
export async function coreSeedOf(userId: string, conceptId: string) {
  const own = await seedRow(userId, conceptId);
  if (own && adoptedLadder(own)) return own;
  return (await mergedIn(userId, conceptId, new Set([conceptId]), 0)).find((m) => m.kern && adoptedLadder(m)) ?? null;
}

/** The fold's seed: an adopted ladder core from its frozen Concept columns (with the instants
 *  adoption copied, book §5.6) — its own, or a merged adopted ladder Kern's (`coreSeedOf`) —, else
 *  a new unit (its dates: the intake day from today). */
async function seedOf(userId: string, r: MemoryRow): Promise<{ state: MemoryState; adopted: { ladder: Date | null; next: Date | null; at: Date | null } | null }> {
  if (r.unitKind === "core") {
    const c = await coreSeedOf(userId, r.unitId);
    if (c) {
      const state = seedCoreFromLadder(c.level, c.phase === "relearn" ? "relearn" : "review", c.maintenance, c.lapseCount,
        c.lastGradedAt ? studyDayNumber(c.lastGradedAt) : null, dayOf(c.ladderDueDate), P.memory);
      return { state, adopted: { ladder: c.ladderDueDate, next: c.nextReviewDate, at: c.lastGradedAt } };
    }
  }
  return { state: { ...newState(r.unitKind as MemoryUnitKind, tierOf(r.tier), P.memory), sweepOnly: r.sweepOnly }, adopted: null };
}

const MEMORY_KEYS = ["phase", "stability", "reps", "lapses", "lastReviewDay", "lastCorrect", "lastConfidence", "lastForm"] as const;

/**
 * Replays a unit (book §5.4.9): `decideMemory` over `events` in day order from the seed, then
 * both dates levelled on the current load (a unit left without events returns to its seed: an
 * adopted core to the dates adoption copied, a new unit to intake on the next study day, a
 * sweep-only one to no date until its sweep day), window and pull consumption and a
 * procedure's stage recomputed from the events. A replay that reproduces the stored state
 * writes nothing.
 */
export async function replayUnit(userId: string, unitKind: MemoryUnitKind, unitId: string, events: readonly ReviewEvent[], now: Date = new Date(),
  planning: DialPlanning = dialPlanningFor(userId, now)): Promise<ReplayResult> {
  const { isStudy } = await planning.study();
  const load = await planning.load();
  const ref: UnitRef = { kind: unitKind, id: unitId };
  const sorted = [...events].sort((a, b) => a.day - b.day);
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const r = await findUnit(userId, ref);
    if (!r) return { outcome: "missing", decisions: [], ladderDay: null, nextDay: null };
    const seed = await seedOf(userId, r);
    let state = seed.state;
    let wrote = false;
    let stage = unitKind === "procedure" ? 1 : r.stage;
    let lastSource: ReviewSource | null = null;
    let lastGap = 0;
    let lastFloor: number | null = null;
    const done = { window: null as number | null, pull: null as number | null };
    const winExamId = r.examId;
    const pullDay = dayOf(r.pullDay);
    const decisions: ReplayResult["decisions"] = [];
    for (const ev of sorted) {
      const ctx = await unitDay(planning, r, ev.day);
      const d = decideMemory(state, { ...ev, examDay: ev.examDay ?? ctx.exam?.day ?? null }, ctx.target, P.memory);
      decisions.push({ day: ev.day, outcome: d.outcome, context: ev.context });
      state = d.next;
      if (unitKind === "procedure" && (ev.context === "spaced" || ev.context === "refresh")) stage = decideStage(stage, ev.correct, P.procedure);
      if (d.gapDays === null) continue;
      [wrote, lastSource, lastGap, lastFloor] = [true, ev.source, d.gapDays, d.floorDay];
      const winExam = (winExamId && ctx.mod.exams.find((e) => e.examId === winExamId)) || ctx.exam;
      if (!r.sweepOnly && done.window === null && winExam && windowConsumedBy(ev.day, winExam.day, P.window)) done.window = ev.day;
      if (done.pull === null && pullDay !== null && pullDay <= ev.day) done.pull = ev.day;
    }
    const stored = stateOf(r);
    const same = MEMORY_KEYS.every((k) => stored[k] === state[k]) && stage === r.stage && done.window === dayOf(r.windowDoneAt) && done.pull === dayOf(r.pullDoneAt);
    // [P15 review r2 review DS-04, COR-03] a spaced row without its pristine plan (a merge turned a sweep-only row spaced)
    // is never settled: the replay plans both dates — its events', or the intake day without any (root rule 4)
    const unplanned = !r.sweepOnly && r.ladderDueDate === null && !seed.adopted;
    if (same && !unplanned) {
      // a replay cut between the row and its procedure's display copy finishes the copy (P15 review: cut and resume)
      if (unitKind === "procedure") await prisma.conceptProcedure.updateMany({ where: { id: unitId, userId, stage: { not: stage } }, data: { stage } });
      return { outcome: "unchanged", decisions, ladderDay: dayOf(r.ladderDueDate), nextDay: dayOf(r.nextReviewDate) };
    }
    let data: Prisma.ConceptMemoryUpdateManyMutationInput;
    let nextDay: number | null;
    let ladderDay: number | null;
    if (!wrote || state.lastReviewDay === null) {
      const a = seed.adopted;
      ladderDay = a ? dayOf(a.ladder) : r.sweepOnly ? null : nextStudyDayBy(planning.today, isStudy);
      nextDay = a ? dayOf(a.next) : ladderDay;
      data = {
        ladderDueDate: a ? a.ladder : dateOf(ladderDay), nextReviewDate: a ? a.next : dateOf(nextDay), lastReviewAt: a ? a.at : null, lastSource: null,
        windowDoneAt: null, pullDoneAt: null,
      };
    } else {
      const ctx = await unitDay(planning, r, state.lastReviewDay);
      const placed = place({ ...r, windowDoneAt: null, pullDoneAt: null }, state, lastGap, lastFloor, state.lastReviewDay, ctx, isStudy, load, done);
      [ladderDay, nextDay] = [placed.ladderDay, placed.nextDay];
      const keepAt = r.lastReviewAt && studyDayNumber(r.lastReviewAt) === state.lastReviewDay ? r.lastReviewAt : null;
      data = { ...placedColumns(placed), lastReviewAt: instantOf(state.lastReviewDay, keepAt), lastSource };
    }
    const cas = await prisma.conceptMemory.updateMany({
      where: { id: r.id, userId, version: r.version },
      data: {
        ...data, phase: state.phase, stability: state.stability, reps: state.reps, lapses: state.lapses, lastConfidence: state.lastConfidence,
        lastForm: state.lastForm, lastCorrect: state.lastCorrect, ruleVersion: state.ruleVersion, stage, version: { increment: 1 },
      },
    });
    if (!cas.count) continue;
    load.move(dayOf(r.nextReviewDate), nextDay, unitKind);
    if (stage !== r.stage) await prisma.conceptProcedure.updateMany({ where: { id: unitId, userId }, data: { stage } });
    return { outcome: "replayed", decisions, ladderDay, nextDay };
  }
  return { outcome: "conflict", decisions: [], ladderDay: null, nextDay: null };
}
// §2 revisions

/**
 * The depth revision of an appealed, audited or voided deep attempt (book §5.4.2): not applied
 * yet → applied now with the new grade (a void one is settled, never applied); applied → raised
 * +1 pass at the current depth with nothing counted after it, lowered or voided −1 pass when it
 * had counted (`concept-depth.ts › reviseDepth`, no demotion).
 */
export async function reviseDepthForAttempt(signal: AttemptSignal, previous: AttemptSignal, conceptId: string, planning?: DialPlanning): Promise<DeepDecision["outcome"] | "revised" | "deferred" | "skipped"> {
  const { userId } = signal;
  const a = await prisma.conceptAttempt.findFirst({ where: { id: signal.attemptId, userId }, select: { depthAppliedAt: true, submittedAt: true } });
  if (!a) return "skipped";
  const f = factsOfSignal(signal);
  if (!a.depthAppliedAt) {
    if (f.void) {
      await prisma.conceptAttempt.updateMany({ where: { id: signal.attemptId, userId, depthAppliedAt: null }, data: { depthAppliedAt: new Date() } });
      return "skipped";
    }
    if (signal.audit === "pending") return "deferred";
    return applyDepthFromDeep(userId, conceptId, deepResultOfFacts(f), f.day, { attemptId: signal.attemptId, planning });
  }
  const [was, is] = [previous.pass === true, signal.pass === true];
  const change = f.void ? "voided" : was !== is ? (is ? "raised" : "lowered") : null;
  if (!change) return "skipped";
  const laterCounted = (await prisma.conceptAttempt.count({
    where: {
      userId, id: { not: signal.attemptId }, status: "graded", verdict: "pass", climbContext: "spaced", depthAppliedAt: { not: null },
      submittedAt: { gt: a.submittedAt }, item: { conceptId, family: { in: [...DEEP_FAMILIES] } },
    },
  })) > 0;
  const hadCounted = was && previous.climbContext === "spaced" && !previous.void && previous.audit !== "disputed" &&
    !isRemedial(previous.form as DepthForm, null, previous.depth ?? 0, P.depth);
  const res = await writeDepth(userId, conceptId, (s, target) => reviseDepth(s, target, { change, atCurrentDepth: signal.depth === s.depth, laterCounted, hadCounted, day: f.day }, P.depth));
  return res ? "revised" : "skipped";
}

export interface ReviseResult { units: (ReplayResult & UnitRef)[]; depth: Awaited<ReturnType<typeof reviseDepthForAttempt>> | null; reviewLog: ReviewLogResult | null }

/** A replayed memory decision on a core as `creditCoreRecall` reads it. */
const creditEvent = (d: ReplayResult["decisions"][number]) => ({ day: d.day, grew: d.outcome === "grow", context: d.context, intro: d.outcome === "intro" });

/**
 * An audit, appeal, report, override or refutation changed a final attempt (book §5.3.9):
 * every unit of the old and new signal is replayed from its attempt history with the new
 * version (`replayUnit`); a core whose revised study day no longer earns the depth-1 credit
 * loses it (`revokeCoreCredit`, errata F3) and the replayed events credit again
 * (`creditCoreRecall`: its next intake success or grown spaced recall, never after a deep item);
 * a deep attempt's depth is revised (`reviseDepthForAttempt`); then the ReviewLog row. The
 * attempt counts as signalled from here on, so a late `applyAttemptSignal` cannot apply it twice.
 * [P15] The history is put in day order (stable) before the replay, so its decision i is attempt
 * i's: a decision of an integration attempt neither keeps the credit nor earns it (P3b erratum 2,
 * as `concept-memory-store.ts › reviewUnit`) — only what the core's other attempts earn stands.
 */
export async function reviseAttemptSignal(signal: AttemptSignal, previous: AttemptSignal, planning?: DialPlanning): Promise<ReviseResult> {
  const { userId } = signal;
  const item = await prisma.conceptItem.findFirst({ where: { id: signal.itemId, userId }, select: { lectureId: true, conceptId: true } });
  if (!item) return { units: [], depth: null, reviewLog: null };
  await prisma.conceptAttempt.updateMany({ where: { id: signal.attemptId, userId, signalSentAt: null }, data: { signalSentAt: new Date() } });
  const f = factsOfSignal(signal);
  const plan = planning ?? dialPlanningFor(userId, new Date());
  const refs = new Map<string, UnitRef>();
  for (const u of [...previous.unitRefs, ...signal.unitRefs]) refs.set(`${u.kind}:${u.id}`, u);
  const units: ReviseResult["units"] = [];
  for (const ref of refs.values()) {
    // day order, stable (the replay's own sort keeps it): decision i is attempt i's
    const history = (await attemptHistory(userId, ref, f)).sort((a, b) => a.day - b.day);
    const res = await replayUnit(userId, ref.kind, ref.id, history.map((h) => memoryEvent(h, ref.kind, null)), new Date(), plan);
    units.push({ ...ref, ...res });
    // The credit follows the replay only when the row was replayed (or already agreed): a replay
    // that lost every compare-and-set moved nothing, so its empty decisions must not revoke.
    if (ref.kind !== "core" || (res.outcome !== "replayed" && res.outcome !== "unchanged")) continue;
    const credits = res.decisions.filter((_, i) => history[i]?.family !== "integration");   // [P15] never the dial
    await writeDepth(userId, ref.id, (s, target) => {
      const stillCredits = credits.some((d) => d.day === previous.studyDay && creditCoreRecall(EMPTY_DEPTH, target, creditEvent(d), P.depth) !== EMPTY_DEPTH);
      let x = stillCredits ? s : revokeCoreCredit(s, target, previous.studyDay, P.depth);
      for (const d of credits) x = creditCoreRecall(x, target, creditEvent(d), P.depth);
      return x;
    });
  }
  const conceptId = signal.unitRefs.find((u) => u.kind === "core")?.id ?? item.conceptId;
  const depth = DEEP_FAMILIES.has(signal.family) && conceptId ? await reviseDepthForAttempt(signal, previous, conceptId, plan) : null;
  const reviewLog = item.lectureId ? await upsertConceptReviewLog(userId, item.lectureId, signal.studyDay) : null;
  return { units, depth, reviewLog };
}
