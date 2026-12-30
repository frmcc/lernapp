/**
 * The memory-row and Kern steps of an accepted merge (book §5.2.5 „Reviser“, §5.5 merge-store row; P15), split from
 * `concept-merge-rows.ts` along the size cap (P15 review): step 6 — the rows of the units that moved onto the target, the
 * rows of the facts the merge left behind, and the fact a code duplicate or a REFINE leaves standing (its tier and its
 * row); step 7 — a Kern carried onto a non-Kern target, with the source's core row. Each step re-reads what it moves,
 * so a cut merge resumes by running it again (`concept-merge-apply.ts › applyMerge`).
 *
 * Root rule 4: dates move only through `concept-memory-replay.ts › replayUnit` (both together); a row moved onto another
 * unit keeps both dates, its window, pull, phase, stability, reps and mute. No ladder Concept column is written (a Kern
 * carry writes team columns by `concept-memory-store.ts › writeDepth`'s CAS rule). Root rule 5: row by row, CAS on
 * `version` with at most two re-read retries, never `$transaction`. Every query is scoped to the user.
 */
// SECTIONS (grep "^// §"): §1 Rows onto another unit · §2 Memory rows · §3 Kern
import { isUniqueViolation, prisma } from "@/lib/db";
import type { Tier } from "@/lib/concepts/concept-facts";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import type { ReviewEvent } from "@/lib/concepts/concept-memory";
import { asksMemberOf, attemptHistory, DEEP_FAMILIES, memoryEvent, targetsOf, unitRefsOf, type AttemptFacts, type UnitRef } from "@/lib/concepts/concept-memory-events";
import { replayUnit } from "@/lib/concepts/concept-memory-replay";
import { inChunks } from "@/lib/concepts/concept-merge-store";
import { casFact, muteMemoryRow, sweepTimeOf, type MergeCtx } from "@/lib/concepts/concept-merge-rows";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { liveCoreOf, teachable } from "@/lib/concepts/concept-tracking-rows";

// §1 Rows onto another unit

/** A pair of the merge's facts of which one stands: `keepId` on the target, `goneId` left behind — a code duplicate
 *  (`refine` false: the target fact it repeats stands) or a REFINE (`refine` true: the new fact stands, the old retires). */
export interface MergeSurvivor { keepId: string; goneId: string; refine: boolean }

const TIER_ORDER: readonly Tier[] = ["T1", "T2", "T3"];
/** A tier's strength, the strongest first (T1 0 … T3 2; anything else reads as the default T2). */
const tierIndex = (t: string): number => { const i = TIER_ORDER.indexOf(t as Tier); return i < 0 ? 1 : i; };

/** Where a row moved onto another unit stands: that unit, its concept, lecture and module (`ConceptMemory` columns). */
interface RowHome { unitId: string; conceptId: string; lectureId: string; semester: number; subjectMain: string; moduleCode: string }

/** One memory row re-pointed onto another unit (`unitId`, `conceptId`, its lecture and module) by CAS on `version` + 1;
 *  both dates, the window, pull, phase, stability, reps, tier and mute kept (root rule 4), a sweep-only row's `updatedAt`
 *  too (`concept-merge-rows.ts › sweepTimeOf`). False when there is none, or the other unit got a row meanwhile (P2002:
 *  that unit keeps its own). */
async function moveUnitRow(userId: string, unitKind: MemoryUnitKind, fromId: string, home: RowHome): Promise<boolean> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const r = await prisma.conceptMemory.findFirst({ where: { userId, unitKind, unitId: fromId }, select: { id: true, sweepOnly: true, updatedAt: true, version: true } });
    if (!r) return false;
    try {
      const data = { ...home, ...sweepTimeOf(r), version: { increment: 1 } };
      if ((await prisma.conceptMemory.updateMany({ where: { id: r.id, userId, unitId: fromId, version: r.version }, data })).count) return true;
    } catch (err) {
      if (isUniqueViolation(err)) return false;
      throw err;
    }
  }
  return false;
}

const SURVIVOR_ROW = { id: true, tier: true, sweepOnly: true, ladderDueDate: true, nextReviewDate: true, updatedAt: true, version: true, focus: true, focusAt: true } as const;
const SURVIVOR_FACT = { id: true, tier: true, conceptId: true, lectureId: true, status: true, type: true, match: true, framed: true, risk: true, muted: true } as const;

/**
 * The fact a code duplicate or a REFINE leaves standing (P15 review COR-01, r2 COR-01): it takes the stronger tier of the
 * two (T1 > T2 > T3; CAS on the fact), and a row — without one of its own, the other fact's row moves onto it (dates
 * kept, so a studied fact never leaves study through a merge); where it has none by rule (r2 COR-02, as
 * `concept-fact-rows.ts › memoryUnitsOf`: a fact he muted, one not teachable, the Kern's sole core fact `soleCore` — its
 * core row carries it) the row is parked there muted (r2 review DS-05: muted first, so a cut run parks it all the same),
 * and his reversing tap — „Wieder abfragen“, „Aus dem Kern nehmen“, a figure's „Stimmt“ — brings that studied row back,
 * never a new unit. With a row of its own that is weaker (a lower tier, or sweep-only against spaced) it takes the other
 * row's tier and sweep flag: a row that stays sweep-only keeps its demotion time (`updatedAt`, r2 review RQ-04), one
 * turned spaced drops its sweep placement — both dates and its exam — for the replay to plan (r2 review DS-04, COR-03).
 * A copy he muted gives nothing — no tier, no row, no history, at this merge or a later one (r2 review COR-01; its
 * answers stay out of `› familyEvents` too; as `carryKern` moves only an unmuted core row). True when it is to be
 * replayed over its answers and the other's (`› moveMemoryRows`) — a REFINE always, a duplicate while the other row
 * still stands beside its own (one that moved onto it carries its history itself) — and the other fact stands for an
 * answer, its own or one its family holds (`› familyEvents`: a fold an earlier merge left on it goes on down a chain,
 * P15 last review COR-01), or its row stands spaced without a plan: all read from the rows, so a cut merge decides the
 * same again. [2026-10-27, R1] A row the attachment focus lifted or added (`focus` "up" / "add", spaced) is spaced by the
 * focus only: turning a born-sweep row spaced it hands on the marker `up` and its `focusAt` in the same write (its release
 * undoes both, `concept-focus-store.ts`), never `add`; a chronic row (sweep-only with a ladder, never lifted) it turns
 * only when he answered it since its `focusAt` (`› answeredSince`). [2026-10-28, second review S1] A row the focus swept
 * (`focus` "bg", sweep-only, its ladder kept) counts as the spaced row it was: it turns a sweep-only survivor spaced as
 * it would without the focus, no marker carried — while the survivor's concept is a background wish the next pass sweeps
 * it with its own `bg`, which focus off restores. A survivor the focus swept too stays as it is (both read as spaced:
 * nothing to turn), its own `bg` restoring it with its plan. Without a marker anywhere nothing changes.
 */
async function standSurvivor(c: MergeCtx, s: MergeSurvivor, soleCore: string | null): Promise<boolean> {
  const { userId, target } = c;
  const [keep, gone] = await Promise.all([s.keepId, s.goneId].map((id) => prisma.conceptFact.findFirst({ where: { id, userId }, select: SURVIVOR_FACT })));
  if (!keep || !gone || keep.conceptId !== target.id || gone.muted) return false;
  if (tierIndex(gone.tier) < tierIndex(keep.tier)) {
    await casFact(userId, keep.id, (f) => (f.conceptId === target.id && tierIndex(gone.tier) < tierIndex(f.tier) ? { tier: gone.tier } : null));
  }
  const rowOf = (id: string) => prisma.conceptMemory.findFirst({ where: { userId, unitKind: "fact", unitId: id }, select: SURVIVOR_ROW });
  let mine = await rowOf(keep.id), theirs = await rowOf(gone.id);
  if (!mine && theirs) {
    if (!(teachable(keep) && !keep.muted && keep.id !== soleCore)) await muteMemoryRow(userId, "fact", gone.id);
    const home = { unitId: keep.id, conceptId: target.id, lectureId: keep.lectureId, semester: target.semester, subjectMain: target.subjectMain, moduleCode: target.moduleCode };
    if (await moveUnitRow(userId, "fact", gone.id, home)) c.tally.rows++;
    [mine, theirs] = [await rowOf(keep.id), await rowOf(gone.id)];
  } else if (mine && theirs) {
    const lent = !theirs.sweepOnly && (theirs.focus === "up" || theirs.focus === "add");
    let studied: boolean | undefined;
    for (let attempt = 0; mine && attempt < CAS_ATTEMPTS; attempt++) {
      const held = lent && mine.sweepOnly && mine.ladderDueDate !== null && !(studied ??= await answeredSince(userId, { kind: "fact", id: gone.id }, theirs.focusAt));
      const theirsSweep = theirs.sweepOnly && (theirs.focus !== "bg" || mine.focus === "bg");
      const tier = tierIndex(theirs.tier) < tierIndex(mine.tier) ? theirs.tier : mine.tier, sweepOnly = mine.sweepOnly && (theirsSweep || held);
      if (tier === mine.tier && sweepOnly === mine.sweepOnly) break;
      const turned = mine.sweepOnly && !sweepOnly ? { ladderDueDate: null, nextReviewDate: null, examId: null, windowDay: null } : {};
      const carry = mine.sweepOnly && !sweepOnly && lent && mine.focus === "" ? { focus: "up", focusAt: theirs.focusAt } : {};
      const data = { tier, sweepOnly, ...turned, ...carry, ...sweepTimeOf({ sweepOnly, updatedAt: mine.updatedAt }), version: { increment: 1 } };
      if ((await prisma.conceptMemory.updateMany({ where: { id: mine.id, userId, version: mine.version }, data })).count) break;
      mine = await rowOf(keep.id);
    }
    mine = await rowOf(keep.id);
  }
  if (!mine || (!s.refine && !theirs)) return false;
  return (!mine.sweepOnly && (mine.ladderDueDate === null || mine.nextReviewDate === null)) || (await familyEvents(userId, gone.id)).length > 0;
}

/** [P15 review r2 COR-02] The target's sole core fact while it is a Kern — or step 7 makes it one (a Kern source, no core
 *  row on the target: `carryKern`'s rule) — with a core to ask over its teachable, unmuted facts
 *  (`concept-tracking-rows.ts › liveCoreOf`, which `coreRule` reads too); else null. */
async function soleCoreOf(c: MergeCtx): Promise<string | null> {
  const { userId, target, source } = c;
  const [t, s, core] = await Promise.all([
    prisma.concept.findFirst({ where: { id: target.id, userId }, select: { kern: true, cardKind: true } }),
    prisma.concept.findFirst({ where: { id: source.id, userId }, select: { kern: true } }),
    prisma.conceptMemory.findFirst({ where: { userId, unitKind: "core", unitId: target.id }, select: { id: true } }),
  ]);
  if (!t || !(t.kern || (s?.kern && !core))) return null;
  return (await liveCoreOf(userId, target.id, t.cardKind)).core.sole;
}

/** Facts a family of duplicates and refinements is followed through at most (a guard; each is one decision). */
const FAMILY_MAX = 64;

/**
 * [P15 review r2 review DS-01] The answers the fact `keepId` stands for: its own, every fact's that stands as its duplicate
 * (`dupOfId`, from any merge), the fact's it refined (`refinesId`), and theirs in turn — each attempt once, as
 * `concept-memory-events.ts › unitEvents` books it on its own fact. So a second merge onto a fact replays the first one's
 * fold too, never only its own duplicate's (step 8 re-points no fact target: docs/concepts-graph.md OPEN 7). A member
 * he muted lends nothing at any merge, as at its own (`› standSurvivor`'s `gone.muted`; P15 visual-check recheck REV-01,
 * RECHK-03): neither its answers nor those of the facts it stands for — the walk stops there, so the fold never hangs
 * on merge order. The answers come in the order he gave them (`› inAnswerOrder`, P15 last review COR-02).
 */
async function familyEvents(userId: string, keepId: string): Promise<ReviewEvent[]> {
  const seen = new Set<string>(), all: AttemptFacts[] = [];
  for (const id of await familyIds(userId, keepId)) {
    for (const f of await attemptHistory(userId, { kind: "fact", id }, null)) {
      if (seen.has(f.attemptId)) continue;
      seen.add(f.attemptId);
      all.push(f);
    }
  }
  return inAnswerOrder(all).map((f) => memoryEvent(f, "fact", null));
}

/** The facts `keepId` stands for, itself first (`› familyEvents`' walk: `dupOfId` duplicates and the `refinesId` chain,
 *  in turn, a member he muted and what it stands for left out, at most FAMILY_MAX). */
export async function familyIds(userId: string, keepId: string): Promise<string[]> {
  const family = new Set([keepId]), met = new Set([keepId]);
  for (let frontier = [keepId]; frontier.length && family.size < FAMILY_MAX;) {
    const [dups, refined] = await Promise.all([
      prisma.conceptFact.findMany({ where: { userId, dupOfId: { in: frontier } }, orderBy: { id: "asc" }, select: { id: true } }),
      prisma.conceptFact.findMany({ where: { userId, id: { in: frontier }, refinesId: { not: null } }, orderBy: { id: "asc" }, select: { refinesId: true } }),
    ]);
    const next = [...dups.map((d) => d.id), ...refined.map((r) => r.refinesId as string)].filter((id) => !met.has(id));
    for (const id of next) met.add(id);
    const live = next.length ? await prisma.conceptFact.findMany({ where: { userId, id: { in: next }, muted: false }, orderBy: { id: "asc" }, select: { id: true } }) : [];
    frontier = live.map((f) => f.id).slice(0, FAMILY_MAX - family.size);
    for (const id of frontier) family.add(id);
  }
  return [...family];
}

/**
 * [2026-10-27, R0] Did he answer the unit since `since` (the focus layer's `focusAt`; null: ever)? Any attempt not void on
 * an item that schedules the unit or, for a fact, a member of its family (`› familyIds`): on another member at any time
 * (a merge folded that history onto this unit), on the unit itself submitted or signalled at or after `since`, or one not
 * yet signalled (still being graded, or ungraded and open to a regrade). In doubt, yes. Reads only.
 */
export async function answeredSince(userId: string, ref: UnitRef, since: Date | null): Promise<boolean> {
  const from = since?.getTime() ?? -Infinity;
  for (const id of ref.kind === "fact" ? await familyIds(userId, ref.id) : [ref.id]) {
    const kind = id === ref.id ? ref.kind : "fact";
    const items = (await prisma.conceptItem.findMany({ where: { userId, targets: { contains: id } }, select: { id: true, family: true, targets: true } }))
      .filter((i) => unitRefsOf(i.family as ItemFamily, targetsOf(i.targets)).some((u) => u.kind === kind && u.id === id)).map((i) => i.id);
    const tries = await inChunks(items, (chunk) => prisma.conceptAttempt.findMany({
      where: { userId, itemId: { in: chunk }, status: { not: "void" } }, select: { submittedAt: true, signalSentAt: true },
    }));
    if (tries.some((a) => id !== ref.id || a.signalSentAt === null || a.submittedAt.getTime() >= from || a.signalSentAt.getTime() >= from)) return true;
  }
  return false;
}

const cmp = (a: number | string, b: number | string): number => (a < b ? -1 : a > b ? 1 : 0);

/**
 * [P15 last review COR-02] A family's answers as one unit's history: by study day, then the instant he submitted, then
 * the attempt id (`concept-memory-events.ts › attemptHistory`'s order within one fact; `replayUnit` re-sorts by day
 * only, stably), so the first answer of a day decides it whichever copy he answered — and `sessionCorrect` counted per
 * Runde across the family, as `attemptHistory` counts them for one unit (two copies right in one Runde are two recalls
 * of the fact that stands). One fact alone keeps its own order and counts.
 */
function inAnswerOrder(facts: readonly AttemptFacts[]): AttemptFacts[] {
  const at = (f: AttemptFacts) => f.at?.getTime() ?? -Infinity;
  const sorted = [...facts].sort((a, b) => a.day - b.day || cmp(at(a), at(b)) || cmp(a.attemptId, b.attemptId));
  const counts = new Map<string, number>();
  return sorted.map((f) => {
    const key = f.rundeId ?? f.attemptId;
    const n = (counts.get(key) ?? 0) + (f.outcome === "correct" && !f.gaveUp && !f.closed && !asksMemberOf(f.family, "fact") ? 1 : 0);
    counts.set(key, n);
    return DEEP_FAMILIES.has(f.family) || f.family === "integration" ? f : { ...f, sessionCorrect: n };
  });
}

// §2 Memory rows

/**
 * Step 6: every memory row of a fact, set or procedure that now sits on the target moves with it — `conceptId` only
 * (version + 1; a sweep-only row keeps its `updatedAt`); the fact each code duplicate and REFINE leaves standing takes its
 * tier and row (`standSurvivor`); the rows of the facts left on the source as duplicates (or retired) and of the target
 * facts a REFINE retired are muted; a fact that stands is replayed where `standSurvivor` says so, over every answer it
 * stands for (`› familyEvents`; `replayUnit`: both dates together, root rule 4).
 */
export async function moveMemoryRows(c: MergeCtx, survivors: readonly MergeSurvivor[]): Promise<void> {
  const { userId, target, source } = c;
  const rows = await prisma.conceptMemory.findMany({ where: { userId, conceptId: source.id, unitKind: { in: ["fact", "set", "procedure"] } }, select: { id: true, unitKind: true, unitId: true } });
  const ids = (kind: string) => rows.filter((r) => r.unitKind === kind).map((r) => r.unitId);
  const select = { id: true, conceptId: true } as const;
  const facts = await inChunks(ids("fact"), (chunk) => prisma.conceptFact.findMany({ where: { userId, id: { in: chunk } }, select: { ...select, status: true } }));
  const sets = await inChunks(ids("set"), (chunk) => prisma.conceptFactSet.findMany({ where: { userId, id: { in: chunk } }, select }));
  const procs = await inChunks(ids("procedure"), (chunk) => prisma.conceptProcedure.findMany({ where: { userId, id: { in: chunk } }, select }));
  const moved = new Set([...facts.map((f) => `fact:${f.id}:${f.conceptId}`), ...sets.map((s) => `set:${s.id}:${s.conceptId}`), ...procs.map((p) => `procedure:${p.id}:${p.conceptId}`)]
    .filter((k) => k.endsWith(`:${target.id}`)).map((k) => k.slice(0, -(target.id.length + 1))));
  for (const r of rows) {
    if (!moved.has(`${r.unitKind}:${r.unitId}`)) continue;
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const now = await prisma.conceptMemory.findFirst({ where: { id: r.id, userId }, select: { conceptId: true, sweepOnly: true, updatedAt: true, version: true } });
      if (!now || now.conceptId !== source.id) break;
      const res = await prisma.conceptMemory.updateMany({
        where: { id: r.id, userId, conceptId: source.id, version: now.version }, data: { conceptId: target.id, ...sweepTimeOf(now), version: { increment: 1 } },
      });
      if (res.count) { c.tally.rows++; break; }
    }
  }
  const replays: MergeSurvivor[] = [];
  const soleCore = survivors.length ? await soleCoreOf(c) : null;
  for (const s of survivors) if (await standSurvivor(c, s, soleCore)) replays.push(s);
  const left = facts.filter((f) => f.conceptId === source.id && (f.status === "duplicate" || f.status === "retired")).map((f) => f.id);
  for (const id of [...left, ...survivors.filter((s) => s.refine).map((s) => s.goneId)]) await muteMemoryRow(userId, "fact", id);
  for (const s of replays) {
    const res = await replayUnit(userId, "fact", s.keepId, await familyEvents(userId, s.keepId), c.now);
    if (res.outcome === "conflict") c.tally.warnings.push(`fact ${s.keepId}: its replay lost every compare-and-set`);
  }
}

// §3 Kern

const KERN_SELECT = {
  lane: true, kern: true, kernLocked: true, depthFull: true, depth: true, depthPasses: true, depthLastPassAt: true, depthLastDeepAt: true,
  depthRoute: true, depthRoutePartnerId: true, depthRouteAt: true, depthLastForm: true, version: true,
} as const;

/**
 * Step 7: a Kern source onto a target that is no Kern and has no core row: the target takes kern, kernLocked, depthFull
 * and every depth column (guarded on kern false; the CAS rule of `concept-memory-store.ts › writeDepth`: a team target by
 * `version` + 1, a ladder one by the columns it read, its `version` never). A route partner naming the target itself is
 * cleared. Then the source's unmuted core row: onto a Kern target still without a core row (carried now or before)
 * and without a ladder seed of its own (not an adopted ladder concept) it moves there (P15 review DS-02: his history,
 * both dates and an adopted ladder source's seed go with it — `concept-memory-replay.ts › coreSeedOf`; its twins'
 * answers follow in step 8, `concept-merge-rows.ts › repointItems`); else it is muted (its dates kept) and the target's
 * core row, introduced by the revision, is replayed over both histories in step 11 — as is a Kern target's own row
 * (both Kern: the target's dial stands) — from the target's own seed, or, a target without one, from an adopted ladder
 * Kern source's (P15 review r2 RQ-02).
 */
export async function carryKern(c: MergeCtx): Promise<void> {
  const { userId, target, source } = c;
  const src = await prisma.concept.findFirst({ where: { id: source.id, userId }, select: KERN_SELECT });
  const core = await prisma.conceptMemory.findFirst({ where: { userId, unitKind: "core", unitId: target.id }, select: { id: true } });
  for (let attempt = 0; src?.kern && !core && attempt < CAS_ATTEMPTS; attempt++) {
    const t = await prisma.concept.findFirst({ where: { id: target.id, userId }, select: KERN_SELECT });
    if (!t || t.kern) break;
    const { version, lane, ...read } = t;
    const res = await prisma.concept.updateMany({
      where: lane === "ladder" ? { id: target.id, userId, ...read } : { id: target.id, userId, kern: false, version },
      data: {
        kern: true, kernLocked: src.kernLocked, depthFull: src.depthFull, depth: src.depth, depthPasses: src.depthPasses, depthLastPassAt: src.depthLastPassAt,
        depthLastDeepAt: src.depthLastDeepAt, depthRoute: src.depthRoute, depthRoutePartnerId: src.depthRoutePartnerId === target.id ? null : src.depthRoutePartnerId,
        depthRouteAt: src.depthRouteAt, depthLastForm: src.depthLastForm, ...(lane === "ladder" ? {} : { version: { increment: 1 } }),
      },
    });
    if (res.count) { c.tally.kern = true; break; }
  }
  const mine = await prisma.conceptMemory.findFirst({ where: { userId, unitKind: "core", unitId: source.id }, select: { muted: true } });
  const t = !src?.kern || core || !mine || mine.muted ? null : await prisma.concept.findFirst({ where: { id: target.id, userId }, select: { kern: true, lane: true, dialsAdoptedAt: true } });
  const home = { unitId: target.id, conceptId: target.id, lectureId: target.lectureId, semester: target.semester, subjectMain: target.subjectMain, moduleCode: target.moduleCode };
  if (t?.kern && !(t.lane === "ladder" && t.dialsAdoptedAt) && (await moveUnitRow(userId, "core", source.id, home))) { c.tally.rows++; return; }
  await muteMemoryRow(userId, "core", source.id);
}
