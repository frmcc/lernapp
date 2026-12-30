// The upload's tier settle (P9b Must 1, the Hämatologie run of 2026-09-28; FID-5, P9c; FID-6, P9d): the barrier stage between
// the gap builds and the verifies, the late settle of a repair after it and [P9f, Should 1] the refill at c2. Beside it: the verify
// batches (`team-knowledge-verifies.ts`), [P9g, Must 4] a Kern without an askable core and [P9h] the Kern hand-over before the
// settle (`team-knowledge-kern.ts`). [P11] All three price a set row at its run's set price (`settleInputOf`). Suites: teamupload,
// conceptadopt (the price).
// SECTIONS (grep "^// §"):
//   §1 What the settle and the builds read · §2 Writes (the settlement, displaced copies, conflicts) · §3 The settle stage
//   §4 A repair after the settle · §5 The refill after verification
import { prisma } from "@/lib/db";
import { isTeachable, type AnchorLevel, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { setRowSlotsOf } from "@/lib/concepts/concept-set-price";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import type { CodeTaskModule, NewTask, ReduceContext, ReduceOutcome, RunRecord, TaskRecord } from "@/lib/concepts/concept-team-types";
import { C2_KEY, GROUP, SETTLE_KEY, UPLOAD_PRIORITY, groupDep } from "@/lib/concepts/concept-team-dag";
import { factCapsOf, unitsNamedBy, type BuildReduction, type FactCaps, type KnowledgePage, type UploadFact } from "@/lib/concepts/concept-knowledge";
import { DISPLACEABLE } from "@/lib/concepts/concept-fact-dedupe";
import { contrastsToVerify, verifyBatches } from "@/lib/team/team-knowledge-verifies";
import { kernHandovers, kernRepairs, kernWarningsAtC2 } from "@/lib/team/team-knowledge-kern";
import { countsAsFigure, refillTiers, settleTiers, studiedUnitsOf } from "@/lib/concepts/concept-settle";
import type { SettleFact, SettleSet, SettleUnit, Settlement } from "@/lib/concepts/concept-settle-types";
import { conflictUpdates, numberConflicts } from "@/lib/concepts/concept-fact-conflicts";
import { outlinePagesOf } from "@/lib/concepts/concept-fact-content";
import { lineSpan, pageLines } from "@/lib/concepts/concept-page-lines";
import { normalizeDe } from "@/lib/concepts/concept-normalize";
import { commitCardRevision } from "@/lib/concepts/concept-fact-store";
import { uploadSkips } from "@/lib/concepts/concept-knowledge-store";
import { askableMembers } from "@/lib/quiz/team-items-reads";
import type { VerifierTaskInput } from "@/lib/concepts/concept-verify";
import type { UploadUnit } from "@/lib/concepts/concept-upload-store";
import { uploadCapsOf } from "@/lib/quiz/team-knowledge-io";
import {
  completeUnits, isCoreFact, isOutlineRow, outcome, quickFollowUps, uploadIdOf, uploadState, type BarrierInput, type FactRow, type UploadState,
} from "@/lib/team/team-code-roles";

/**
 * The builders only HOLD what exceeds a room of their call (`cap_held`, `concept-build-reduce.ts ›
 * reduceBuild`); no fact is verified and no card committed before the upload is settled once. The
 * barrier stage `settle` (after c1's gap builds, `withSettle`) ranks every anchored, figure-pending
 * and held fact of the upload (`concept-settle.ts › settleTiers`: every memory row inside the caps
 * but a Kern's first core fact of each core facet — [P9d] a set-like Kern's set row is its core,
 * first on T1 inside the cap; an askable set's row at the run's set price ([P11] `settleInputOf`; `facts.setRowSlots`
 * without one) and each claim member at one slot, apart; the
 * Reader-T1 band, a Reader-T1 unit's first row, breadth, a list's pair, slide breadth, emphasis,
 * kind, spread; an outline fact only T3; the library bounded only per page; the same facts in any
 * builder order get the same tiers), writes tiers, statuses and notes row by row and each placed
 * set's tier, drops only there (`cap:<tier>`, `cap_figure:`; a set row without a place with its
 * rowless members), [P9d] marks the cross-page number conflicts (`markConflicts`), then plans the coalesced verify batches of every
 * anchored fact still without a verdict and of every builder contrast both of whose sides cite a
 * kept fact (`concept-verify.ts › planBatchVerifyTasks`: ≥ 6 claims where the facts allow, by page,
 * a transcript fact on pro with its page image) and `c2` after them. A unit no batch names (its
 * facts all dropped or waiting for his tap, or none) gets its card at once; the verifier reduces
 * commit the others and plan the first questions.
 *
 * A Kern core the verifier drops gets its one repair in group verify (c2 waits for it): its facts
 * are settled at once into the room the upload has left — every other fact locked, a locked set
 * counted once at its price — and verified in batches of their own (`settleLateBuild`). [P9g, Must 4;
 * call 2] So does a Kern the settle leaves without an askable core (`team-knowledge-kern.ts ›
 * kernRepairs`); the settle stage and c2 warn for every such Kern, the measure lists them. [P9h,
 * decision 1] Before it ranks anything, the settle stage hands the place of a Kern without an askable
 * core among its kept facts to the next ready candidate of the Readers' bench (`team-knowledge-kern.ts ›
 * kernHandovers`), so the repair is left only to a Kern without a successor.
 */

// §1 What the settle and the builds read

/** The upload's fact caps: the run's non-core T1 cap and [P9b review] its T2 cap (`UploadRunCaps.
 *  t2Cap`; a run without it: `t2PerLecture`), [P9e, FID-7] no T3 total, the figure allowance by its
 *  picture-body pages. */
export function uploadFactCaps(run: Pick<RunRecord, "input">, pages: readonly KnowledgePage[]): FactCaps {
  const caps = uploadCapsOf(run);
  const byPages = factCapsOf(caps?.t1Cap ?? CONCEPT_POLICY.facts.t1PerLecture, CONCEPT_POLICY.facts, {
    pictureBodyPages: pages.filter((p) => p.pictureBody).length,
  });
  return { ...byPages, t2: caps?.t2Cap ?? byPages.t2 };
}

const pageOf = (s: Pick<UploadState, "pageByKey">, f: Pick<FactRow, "sourceId" | "page">) => (f.sourceId ? s.pageByKey.get(`${f.sourceId}|${f.page}`) : undefined);
/** Does a stored figure-path fact cost one of his taps (`concept-settle.ts › countsAsFigure`)? */
export const figureCapOf = (s: Pick<UploadState, "pageByKey">, f: FactRow): boolean => f.anchorKind === "figure" && countsAsFigure(f.anchor, pageOf(s, f));

/** The upload's stored facts as a build reads them (dedupe, rooms): every one but the build's own
 *  (`taskId`), with its note (held and cap-dropped facts count as repeats), whether it costs a tap
 *  and — for a build after the settle — `locked` (no better copy displaces a settled fact). */
export function existingFacts(s: Pick<UploadState, "facts" | "unitById" | "pageByKey">, taskId: string, locked = false): UploadFact[] {
  return s.facts.filter((f) => f.buildTaskId !== taskId).map((f) => ({
    id: f.id, unitId: f.conceptId, facet: f.facet, type: f.type as FactType, tier: f.tier as Tier, subject: f.subject, relation: f.relation, value: f.value,
    text: f.text, page: f.page, status: f.status as FactStatus, core: isCoreFact(s.unitById.get(f.conceptId), f, pageOf(s, f)), figure: f.anchorKind === "figure",
    setMember: !!f.setId, figureCap: figureCapOf(s, f), note: f.note, anchor: f.anchor, ...(locked ? { locked: true } : {}),
  }));
}

/** A stored fact as the settle ranks it: its set, slots (which name it in its set) and [P9e] anchor,
 *  [P9d] whether it rests on an outline line of its page (`team-code-roles.ts › isOutlineRow`) or
 *  [P9e, Must 2d] on an overview page (`overview`: `concept-fact-content.ts › outlinePagesOf`) — never
 *  core, never T1/T2; [P9f, Should 3] the page line its anchor starts on (`concept-page-lines.ts ›
 *  lineSpan`; a tie goes by line order); `locked`: it keeps tier and status and fills the rooms. */
export function settleFactOf(s: Pick<UploadState, "unitById" | "pageByKey">, f: FactRow, locked: boolean, overview: ReadonlySet<string> = new Set()): SettleFact {
  const page = pageOf(s, f);
  const outline = isOutlineRow(f, page) || (!!f.sourceId && overview.has(`${f.sourceId}|${f.page}`));
  const line = page && f.anchor ? lineSpan(normalizeDe(f.anchor), pageLines(page.text).norm)?.[0] : undefined;
  return {
    id: f.id, unitId: f.conceptId, sourceId: f.sourceId ?? "", page: f.page, type: f.type as FactType, facet: f.facet, tier: f.tier as Tier,
    status: f.status as FactStatus, note: f.note, core: isCoreFact(s.unitById.get(f.conceptId), f, page), figure: f.anchorKind === "figure",
    figureCap: figureCapOf(s, f), text: f.text, setId: f.setId, slots: { subject: f.subject, relation: f.relation, value: f.value, keySlot: f.keySlot, qualifier: f.qualifier },
    anchor: f.anchor, ...(line !== undefined ? { line } : {}), ...(outline ? { outline: true } : {}), ...(locked ? { locked: true } : {}),
    ...(f.anchorKind === "image" ? { picture: true } : {}), ...(f.setId && typeof f.setPos === "number" ? { pos: f.setPos } : {}),
  };
}
/** Member statuses a set counts (a builder's or a verdict's, never a dropped or repeated one) — the
 *  statuses the settle ranks. */
const LIVE_MEMBER: ReadonlySet<string> = new Set(["anchored", "verified", "figure_pending", "cap_held"]);
const liveMembersOf = (s: Pick<UploadState, "facts">, setId: string) => s.facts.filter((f) => f.setId === setId && LIVE_MEMBER.has(f.status));
/**
 * The upload's live sets as the settle ranks them (FID-5, P9c): askable — a set row, a candidate of
 * its own — when ≥ 2 of its live members can be recalled by name (`team-items-reads.ts ›
 * askableMembers`); a course of statements or a set of claims is none, its members rank as plain
 * facts. [P9d] With its stored tier: a locked row whose members all have rows keeps it.
 */
export function settleSetsOf(s: Pick<UploadState, "sets" | "facts">): SettleSet[] {
  return s.sets.map((x) => ({
    id: x.id, unitId: x.unitId, ordered: x.ordered, name: x.name, askable: askableMembers(liveMembersOf(s, x.id).map((f) => ({ ...f, teachable: true }))).length >= 2,
    tier: x.tier,
  }));
}
/** A unit as the settle reads it, [P9e] with its name and pages (a unit named after a list's member). */
export const settleUnitOf = (u: UploadUnit): SettleUnit => ({
  id: u.id, kind: u.kind, kern: u.kern, tier: u.tier, emphasis: u.emphasis, lectureId: u.lectureId, name: u.name, sourceId: u.sourceId, pageFrom: u.pageFrom, pageTo: u.pageTo,
});

/** What one settle over the upload's state ranks: `locked(f)` facts keep their place; [P9e] `skips`, the
 *  Reader's trusted skips, mark the overview pages (`concept-fact-content.ts › outlinePagesOf`); [P11, FID-5] `f`, the
 *  run's set price (`concept-set-price.ts › setRowSlotsOf`: its input's `setRowSlots`, else `facts.setRowSlots`). */
export function settleInputOf(run: Pick<RunRecord, "input">, s: UploadState, locked: (f: FactRow) => boolean, skips: readonly { sourceId: string; page: number }[]) {
  const overview = outlinePagesOf(s.pages, skips);
  return {
    facts: s.facts.map((f) => settleFactOf(s, f, locked(f), overview)), units: s.units.map(settleUnitOf), caps: uploadFactCaps(run, s.pages), sets: settleSetsOf(s),
    f: { setRowSlots: setRowSlotsOf(run.input) },
  };
}
/** One settle over the upload's state (`settleInputOf`), at the run's set price. */
async function settle(ctx: ReduceContext, s: UploadState, locked: (f: FactRow) => boolean): Promise<Settlement> {
  const x = settleInputOf(ctx.run, s, locked, await uploadSkips(ctx.userId, s.uploadId));
  return settleTiers(x.facts, x.units, x.caps, { sets: x.sets, f: x.f });
}

// §2 Writes (the settlement, displaced copies, conflicts)

/** Set statuses the settle reads and writes over (`team-code-roles.ts › uploadState`). */
const LIVE_SET = ["complete", "partial"];
/**
 * The settlement written row by row (never `$transaction`, root rule 5). The facts first: tier,
 * status and note, only while a fact still has the status the settle read (a verdict, a merge or
 * his decision that moved it meanwhile wins). Then the sets (P9c): each placed set's tier
 * (`ConceptFactSet.tier`, the tier of its set row at the card commit), and "dropped" for a set
 * without a place — an askable set the caps left out, or any set none of whose members is live
 * after these writes (a course whose claims the caps dropped; a retry after the facts' writes). A
 * fact write another writer's status change skipped keeps its read status. Returns the rows written.
 */
async function writeSettlement(userId: string, s: Pick<UploadState, "facts" | "sets">, settlement: Pick<Settlement, "updates" | "setTiers" | "droppedSets">): Promise<number> {
  const statusOf = new Map(s.facts.map((f) => [f.id, f.status]));
  let written = 0;
  for (const u of settlement.updates) {
    const was = statusOf.get(u.factId);
    if (was === undefined) continue;
    const res = await prisma.conceptFact.updateMany({
      where: { id: u.factId, userId, status: was }, data: { tier: u.tier, status: u.status, note: u.note, version: { increment: 1 } },
    });
    if (res.count) statusOf.set(u.factId, u.status);
    written += res.count;
  }
  for (const x of s.sets) {
    const tier = settlement.setTiers[x.id];
    if (tier && tier !== x.tier) written += (await prisma.conceptFactSet.updateMany({ where: { id: x.id, userId, status: { in: LIVE_SET } }, data: { tier } })).count;
  }
  const emptied = s.sets.filter((x) => !s.facts.some((f) => f.setId === x.id && LIVE_MEMBER.has(statusOf.get(f.id) as string)));
  const dropped = new Set([...settlement.droppedSets, ...emptied.map((x) => x.id)]);
  for (const id of dropped) written += (await prisma.conceptFactSet.updateMany({ where: { id, userId, status: { in: LIVE_SET } }, data: { status: "dropped" } })).count;
  return written;
}

/**
 * The stored copies a build's better copy displaced (order-free dedupe, `concept-fact-dedupe.ts ›
 * dedupeFacts`): each becomes a duplicate of the build's new row (its note; the reference facet
 * when its card shows the kept copy) while it still has a builder's status, and the duplicates
 * that pointed at it point at the new row. Row by row (root rule 5). Returns the rows written.
 * [P9h5, X4 (a)] Across units a set member is displaced like any copy (run 11's I–IV set of a Reader-T2 twin, whose members the
 * Kern's copies cover): its set keeps its row until the settle, which drops a set with no live member (`writeSettlement`) and
 * ranks the members of one with fewer than 2 as plain facts (`settleSetsOf`).
 */
export async function displaceCopies(userId: string, red: Pick<BuildReduction, "displaced">, factIds: ReadonlyMap<string, string>): Promise<number> {
  let written = 0;
  for (const d of red.displaced) {
    const keep = factIds.get(d.byKey);
    if (!keep) continue;
    const res = await prisma.conceptFact.updateMany({
      where: { id: d.factId, userId, status: { in: [...DISPLACEABLE] } },
      data: { status: "duplicate", dupOfId: keep, note: d.note, ...(d.facet ? { facet: d.facet } : {}), version: { increment: 1 } },
    });
    if (res.count) await prisma.conceptFact.updateMany({ where: { userId, dupOfId: d.factId }, data: { dupOfId: keep } });
    written += res.count;
  }
  return written;
}

/**
 * [P9d, live-run Should 9] The upload's cross-page number conflicts after the settle's writes
 * (`concept-fact-conflicts.ts › numberConflicts`: one subject's threshold printed differently on two
 * slides): both sides `conflicted`, each naming the other (`conflict_of:<id>`, `› conflictUpdates`),
 * row by row while a fact still has the status read (never `$transaction`, no date, no tier). A
 * conflicted fact is neither verified nor taught until his tap picks (P13). Idempotent: a second
 * pass writes nothing. Returns the rows written. [P9f, Must 4b] `pages` give each fact its heading line.
 */
async function markConflicts(userId: string, facts: readonly FactRow[], pages: UploadState["pageByKey"]): Promise<number> {
  const statusOf = new Map(facts.map((f) => [f.id, f.status]));
  let written = 0;
  for (const u of conflictUpdates(facts, numberConflicts(facts, pages))) {
    written += (await prisma.conceptFact.updateMany({
      where: { id: u.factId, userId, status: statusOf.get(u.factId) }, data: { status: u.status, note: u.note, version: { increment: 1 } },
    })).count;
  }
  return written;
}

// §3 The settle stage

/**
 * The barrier stage `settle` (after the gap group): [P9h, decision 1] first the Kern hand-over
 * (`team-knowledge-kern.ts › kernHandovers`, the upload state read again when it wrote a row), then
 * the upload's facts ranked once — facts already on a committed card locked —, the settlement
 * written, the coalesced verifies and `c2` after them; the units no batch names get their cards now
 * (and their first questions once a chunk is full, or all of them when nothing is left to verify).
 * Idempotent: a second pass re-applies the recorded hand-over, ranks the same kept facts to the
 * same places, and the batches of the facts still without a verdict come out under the same keys.
 */
async function runSettleStage(ctx: ReduceContext, task: TaskRecord<BarrierInput>): Promise<ReduceOutcome> {
  const read = await uploadState(ctx.userId, ctx.run);
  if (!read.units.length) return outcome(["settle: the upload has no units any more"]);
  const handover = await kernHandovers(ctx, read);
  const s = handover.written ? await uploadState(ctx.userId, ctx.run) : read;
  const committed = new Set(s.units.filter((u) => u.cardRev > 0).map((u) => u.id));
  const settlement = await settle(ctx, s, (f) => committed.has(f.conceptId));
  const written = await writeSettlement(ctx.userId, s, settlement);
  let after = await uploadState(ctx.userId, ctx.run);
  const conflicts = await markConflicts(ctx.userId, after.facts, after.pageByKey);
  if (conflicts) after = await uploadState(ctx.userId, ctx.run);
  const verifies = verifyBatches(ctx, after, SETTLE_KEY, await contrastsToVerify(ctx.userId, after), { base: UPLOAD_PRIORITY.builder });
  const kern = await kernRepairs(ctx, after, verifies.length);
  const c2: NewTask = {
    key: C2_KEY, role: "barrier", deps: [groupDep(GROUP.verify)], onDepFail: "run", priorityClass: PRIORITY_CLASS.upload,
    priority: UPLOAD_PRIORITY.barrier, input: { uploadId: task.input.uploadId || s.uploadId, stage: "c2" } satisfies BarrierInput,
  };
  const busy = new Set([...verifies, ...kern.repairs].flatMap((t) => unitsNamedBy(t.input)));
  const cards = await completeUnits(ctx, task.runId, after.units.filter((u) => u.buildState === "pending").map((u) => u.id), busy);
  const quick = await quickFollowUps(ctx.userId, task.runId, after.uploadId, !verifies.length && !kern.repairs.length);
  const c = settlement.counts;
  const claims = verifies.reduce((n, t) => n + t.input.claims.filter((x) => !x.canary).length, 0);
  return outcome([...handover.warnings, ...kern.warnings], [...verifies, ...kern.repairs, c2, ...quick], {
    handovers: handover.swaps, t1: c.T1, t2: c.T2, t3: c.T3, core: c.core, figure: c.figure, promoted: c.promoted, dropped: c.dropped, written, conflicts, verifies: verifies.length, claims,
    cards: cards.length, quick: quick.length, repairs: kern.repairs.length, sets: Object.keys(settlement.setTiers).length, setsDropped: settlement.droppedSets.length,
    coreSets: settlement.coreSets.length, memberUnits: Object.keys(settlement.memberUnits).length, slotsT1: settlement.slots.T1, slotsT2: settlement.slots.T2,
  });
}

/** The code role `barrier` with the settle stage (the registry's entry): `settle` runs here, `c1`
 *  and `c2` in `inner` (`team-code-roles.ts › barrierModule`) — [P9f, Should 1] `c2` after the refill of
 *  the slots verification freed (`refillFreedSlots`), so its cards and first-question calls see the
 *  risen facts (here, not in `runC2`: that module may not import this one, the lib graph is acyclic);
 *  [P9g, Must 4] then a warning per Kern still without an askable core and [P9h] a line naming every other Kern's core
 *  (`team-knowledge-kern.ts › kernWarningsAtC2`). */
export function withSettle(inner: CodeTaskModule<BarrierInput>): CodeTaskModule<BarrierInput> {
  return {
    role: "barrier",
    run: async (ctx, task) => {
      if (task.input.stage === "settle" || task.key === SETTLE_KEY) return runSettleStage(ctx, task);
      if (task.input.stage !== "c2" && task.key !== C2_KEY) return inner.run(ctx, task);
      const uploadId = task.input.uploadId || uploadIdOf(ctx.run);
      const refill = await refillFreedSlots(ctx, uploadId);
      const out = await inner.run(ctx, task);
      const kern = await kernWarningsAtC2(ctx, uploadId);
      return { ...out, warnings: [...[...refill.warnings, ...kern].map((w) => `c2: ${w}`), ...out.warnings], commits: { ...out.commits, refilled: refill.refilled, revived: refill.revived } };
    },
  };
}

// §4 A repair after the settle

/**
 * A repair after the settle (group verify: the verifier dropped a Kern unit's core): its facts —
 * the build `task` wrote, anchored or held — settled into the room the upload has left, every
 * other fact locked (a locked set fills the rooms once, at its price, never per member), the
 * settlement written, and their verify batches (`verify:<repair key>:<j>`, the repair's class and
 * priority). Returns the batches and the settlement.
 */
export async function settleLateBuild(ctx: ReduceContext, task: TaskRecord): Promise<{ verifies: NewTask<VerifierTaskInput>[]; settlement: Settlement }> {
  const s = await uploadState(ctx.userId, ctx.run);
  const settlement = await settle(ctx, s, (f) => f.buildTaskId !== task.id);
  await writeSettlement(ctx.userId, s, settlement);
  const after = await uploadState(ctx.userId, ctx.run);
  const verifies = verifyBatches(ctx, after, task.key, await contrastsToVerify(ctx.userId, after, task.id), {
    onlyTaskId: task.id, base: task.priority, priorityClass: task.priorityClass,
  });
  return { verifies, settlement };
}

// §5 The refill after verification

/** A stored fact that teaches now (`concept-facts.ts › isTeachable`), unmuted. */
const teaches = (f: FactRow) => !f.muted && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });
/**
 * [P9f, Should 1] What the refill at c2 ranks (`concept-settle.ts › refillTiers`): the settle's input over the
 * stored facts that still hold a place — one that teaches, a figure-pending one and a conflicted pair (both wait
 * for his tap; a conflicted fact stands in as anchored), locked where it stands — and the library's verified
 * facts (`open`: on T3, unmuted), which may rise. A fact verification dropped, a muted one and one left anchored
 * that teaches nothing (a picture fact's unusable quote) are left out: their slots are free. [P9h4, SYS-9] An open
 * fact rises as far as its builder's tier, which its verdict keeps in its note (`concept-verify.ts › reduceVerify`,
 * `concept-settle.ts › settledToken`): run 9's verifier wrote null, every open fact read T3, and the T2 slot its
 * verify freed stayed empty („refill: 1 T2 slot(s) stay empty“) though a builder-T2 fact of p19 could take it.
 */
export function refillInputOf(run: Pick<RunRecord, "input">, s: UploadState, skips: readonly { sourceId: string; page: number }[]) {
  const open = new Set(s.facts.filter((f) => f.status === "verified" && !f.muted && f.tier === "T3").map((f) => f.id));
  const holds = (f: FactRow) => f.status === "figure_pending" || f.status === "conflicted" || teaches(f);
  const facts = s.facts.filter((f) => open.has(f.id) || holds(f)).map((f) => (f.status === "conflicted" ? { ...f, status: "anchored" } : f));
  return { ...settleInputOf(run, { ...s, facts }, (f) => !open.has(f.id), skips), open };
}

/** [P9f review, P9F-COR-7] The marker a refill's rise leaves in its fact's note: a pass that failed after its writes
 *  finds the units it still owes a revision by it. */
const REFILL_NOTE = "refill";
const refilled = (note: string | null | undefined) => (note ?? "").split(",").includes(REFILL_NOTE);

/**
 * [P9f, Should 1] The refill at c2 (`withSettle` runs it before the c2 barrier's cards and first-question calls): the T1 and T2
 * slots verification freed go to the library's verified facts (`refillInputOf`, `concept-settle.ts ›
 * refillTiers`), no call. The rises written row by row (`writeSettlement`, marked `REFILL_NOTE`, a set without a live member
 * dropped as at the settle), then each committed unit with a risen fact gets a card revision (`fix`, note
 * „refill“: a T3 fact had no memory row, `concept-fact-store.ts › commitCardRevision` introduces it at its
 * new tier). Warns per tier on slots no verified fact may take. Idempotent: a second pass finds the slots
 * filled, and the revision of this task is finished, never repeated. [P9f review] The units to revise come from
 * the stored marks, not from this pass's rises: a retry after a failure between the writes and the revisions
 * (it finds no rise) still revises them; a unit an earlier task revised for its refill is left alone unless this
 * pass raised one of its facts. [owner preview, 2026-10-19] Then an `unbuilt` unit (its own build failed with nothing stored)
 * with a fact holding a T1/T2 place — a gap build's, a rise's — is `pending` again, so `runC2` commits its card and rows
 * (`concept-settle.ts › studiedUnitsOf`); not at the settle: a verdict may still drop the fact, and an empty card ends the night retry.
 */
export async function refillFreedSlots(ctx: ReduceContext, uploadId: string): Promise<{ refilled: number; revived: number; warnings: string[] }> {
  const s = await uploadState(ctx.userId, { ...ctx.run, input: { ...ctx.run.input, uploadId } });
  if (!s.units.length) return { refilled: 0, revived: 0, warnings: [] };
  const x = refillInputOf(ctx.run, s, await uploadSkips(ctx.userId, s.uploadId));
  const r = refillTiers(x.facts, x.units, x.caps, x.open, { sets: x.sets, f: x.f });
  const warnings = (["T1", "T2"] as const).filter((t) => r.left[t] > 0)
    .map((t) => `refill: ${r.left[t]} ${t} slot(s) stay empty — no verified library fact may take them`);
  const rises = r.updates.map((u) => ({ ...u, note: refilled(u.note) ? u.note : [u.note, REFILL_NOTE].filter(Boolean).join(",") }));
  if (rises.length || Object.keys(r.setTiers).length) await writeSettlement(ctx.userId, s, { updates: rises, setTiers: r.setTiers, droppedSets: [] });
  const studied = studiedUnitsOf(Object.fromEntries([...x.facts.map((f) => [f.id, f.tier]), ...r.updates.map((u) => [u.factId, u.tier])]), s.facts);
  const revived = studied.length ? (await prisma.concept.updateMany({ where: { userId: ctx.userId, id: { in: studied }, buildState: "unbuilt", mergedIntoId: null }, data: { buildState: "pending" } })).count : 0;
  const unitOf = new Map(s.facts.map((f) => [f.id, f.conceptId]));
  const fresh = new Set(r.updates.map((u) => unitOf.get(u.factId) as string));
  const owed = [...new Set([...fresh, ...s.facts.filter((f) => refilled(f.note)).map((f) => f.conceptId)])].filter((id) => s.unitById.get(id)?.cardRev);
  const done = owed.length ? new Set((await prisma.conceptCardRevision.findMany({
    where: { userId: ctx.userId, conceptId: { in: owed }, reason: "fix", note: REFILL_NOTE, taskId: { not: ctx.taskId } }, select: { conceptId: true },
  })).map((v) => v.conceptId)) : new Set<string>();
  for (const id of owed.filter((u) => fresh.has(u) || !done.has(u)).sort()) await commitCardRevision(ctx.userId, id, "fix", ctx.taskId, ctx.now, REFILL_NOTE);
  return { refilled: r.updates.length, revived, warnings };
}
