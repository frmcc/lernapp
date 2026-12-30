// The upload's code steps (book §4.4 code roles, §4.6 „upload“ and „import“): the barriers `c1`/`c2` (the tier settle
// between them is `team-knowledge-settle.ts`'s, the `intake` [P11] `team-intake.ts`'s), plus the upload state, unit
// completion and first-question chunks the knowledge reducers share with them. Suites: teamupload, teamimport.
// SECTIONS (grep "^// §"):
//   §1 Upload state · §2 Cards, first questions, lectures · §3 barrier c1 · §4 barrier c2
import { prisma } from "@/lib/db";
import { isCoreFactOf, isTeachable, pictureRead, type AnchorLevel, type ClinicalSystem, type FactDraft, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { CONCEPT_POLICY, factRoleOf } from "@/lib/concepts/concept-policy";
import { setRowSlotsOf } from "@/lib/concepts/concept-set-price";
import { PRIORITY_CLASS, type TaskStatus } from "@/lib/concepts/concept-team-contract";
import type { CodeTaskModule, NewTask, ReduceContext, ReduceOutcome, RunRecord, TaskRecord } from "@/lib/concepts/concept-team-types";
import { C2_KEY, GROUP, SETTLE_KEY, UPLOAD_PRIORITY, groupDep, linkKey, quickKey, taskKey } from "@/lib/concepts/concept-team-dag";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import { nameLexicon, type NameLexicon } from "@/lib/concepts/concept-anchor";
import { isOutlineFact, noCoreClaim } from "@/lib/concepts/concept-fact-content";
import { planGapTasks, unitsNamedBy, type KnowledgePage, type PlanUnit } from "@/lib/concepts/concept-knowledge";
import type { VerifyFact } from "@/lib/concepts/concept-verify";
import { computeAndStoreCoverage, uploadPages, uploadUnits, type UploadUnit } from "@/lib/concepts/concept-upload-store";
import { commitCardRevision } from "@/lib/concepts/concept-fact-store";
import { definitionLinesOf, listMember, setRowPlan, soleCoreFactOf } from "@/lib/concepts/concept-fact-rows";
import { linkCallsOf } from "@/lib/concepts/concept-graph-store";
import { straddles, type LinkerTaskInput } from "@/lib/quiz/team-knowledge-io";
import { hasRecall } from "@/lib/concepts/concept-set-recall";
import { unaskedRows } from "@/lib/concepts/concept-item-rows";
import { grantItemLinkAllowance } from "@/lib/concepts/concept-team-allowance";

/**
 * Code decides, never a model: no call happens here. [P11] `intake` lives in `team-intake.ts` (an
 * upload's re-check of its sources; the start of a Nachbauen). [P9b Must 1] `c1` opens once every read and build task has ended
 * (no verify runs before the settle): it stores the slide coverage — a fact awaiting its verdict,
 * a held and a cap-dropped one cover their page —, plans the ≤ 2 gap builds with the rooms their
 * units have left and enqueues the tier settle (`SETTLE_KEY`, after the gap group;
 * `team-knowledge-settle.ts › withSettle` runs it: the upload's facts ranked once, the coalesced
 * verifies and `c2`). The verifier reduces commit the cards and plan the first questions. `c2`
 * opens after every verify: it commits any unit they left (the safety net), flushes the first
 * questions — [P9e] naming every studied memory row no question call asks (`concept-item-rows.ts ›
 * unaskedRows`) —, stores the final coverage, moves the lectures to `facts` and enqueues one linker
 * call per lecture (two when its candidates overflow); a lecture without a built unit ends here. [P16] The run's
 * first item plan and c2 grant the item and link allowance (`concept-team-allowance.ts › grantItemLinkAllowance`).
 * Single-choice items are no c2 step: an `author_closed` target carries the candidates code picks
 * from the module's facts (book §5.3.4, P7), so the night's `plan_night` enqueues them from its
 * authoring demand (P9). The knowledge reducers (`team-knowledge-reducers.ts`) and the settle
 * import §1–§2.
 */

// §1 Upload state

export const OPEN_STATUSES: TaskStatus[] = ["queued", "running", "reducing", "parked"];
export const isR1 = (task: { key: string }) => /:r1$/.test(task.key);
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const outcome = (warnings: string[] = [], followUps: NewTask[] = [], commits: Record<string, number> = {}): ReduceOutcome =>
  ({ status: "done", followUps, warnings, commits });

/** The upload a knowledge task works on: the run input's `uploadId`, else the run itself (an
 *  upload run's id is its job id and every lecture's `uploadId`). */
export function uploadIdOf(run: Pick<RunRecord, "id" | "input">): string {
  return str(run.input.uploadId) || run.id;
}

const FACT_SELECT = {
  id: true, conceptId: true, sourceId: true, page: true, type: true, facet: true, tier: true, status: true, risk: true, framed: true, match: true,
  muted: true, text: true, subject: true, relation: true, value: true, qualifier: true, direction: true, system: true, anchor: true, note: true,
  setId: true, setPos: true, keySlot: true, anchorKind: true, buildTaskId: true, verifyTaskId: true,
} as const;
/** The stored facts of some units (every status), oldest first. */
export function factRows(userId: string, unitIds: readonly string[]) {
  return prisma.conceptFact.findMany({ where: { userId, conceptId: { in: [...unitIds] } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: FACT_SELECT });
}
export type FactRow = Awaited<ReturnType<typeof factRows>>[number];
/** [P9d] Does a stored fact rest on a section-overview line „<Kategorie>: X“ of its page
 *  (`concept-fact-content.ts › isOutlineFact`, live-run Must 3)? Never without the page. */
export const isOutlineRow = (f: Pick<FactRow, "subject" | "value" | "anchor" | "type" | "facet">, page: { text: string; title: string } | undefined): boolean =>
  !!page && isOutlineFact(f, page);
/** Is a stored fact core: its unit Kern and the fact a core one (`concept-facts.ts › isCoreFactOf`) —
 *  [P9d] never one on an outline line of its page (`isOutlineRow`); [P9g, call 1] a line of a set in `lines`
 *  (`definitionSetsOf`) is no list member; [P9h] one read from a picture only by its TYPE (`concept-facts.ts › pictureRead`);
 *  [P9h3, P9h4] never a weight remark nor a count heading (`noCoreClaim`: run 8's p18, run 9's p25). */
export const isCoreFact = (u: Pick<UploadUnit, "kern" | "kind"> | undefined, f: Pick<FactRow, "facet" | "type" | "setId" | "subject" | "value" | "anchor" | "anchorKind"> & { relation?: string },
  page?: { text: string; title: string }, lines?: ReadonlySet<string>) =>
  !!u?.kern && isCoreFactOf(u.kind, {
    facet: f.facet, type: f.type, setMember: lines ? listMember(f, lines) : !!f.setId, outline: isOutlineRow(f, page), pictureRead: pictureRead(f.anchorKind),
  }) && !noCoreClaim(f);
/** [P9g, call 1] The sets of definition lines among stored facts not dropped (`concept-fact-rows.ts › definitionLinesOf`). */
export const definitionSetsOf = (facts: readonly FactRow[]): Set<string> => definitionLinesOf(facts.filter((f) => f.status !== "dropped"));
export const teachableRow = (f: FactRow) => !f.muted
  && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });

/** A stored fact as the verify planner, the canaries and the verdicts read it. */
export function toVerifyFact(f: FactRow, units: ReadonlyMap<string, UploadUnit>, pages: ReadonlyMap<string, KnowledgePage>, lines?: ReadonlySet<string>): VerifyFact {
  const at = (page: number) => (f.sourceId ? pages.get(`${f.sourceId}|${page}`) : undefined);
  return {
    id: f.id, unitId: f.conceptId, sourceId: f.sourceId ?? "", page: f.page, type: f.type as FactType, status: f.status as FactStatus,
    risk: f.risk, framed: f.framed, core: isCoreFact(units.get(f.conceptId), f, at(f.page), lines), text: f.text, subject: f.subject, relation: f.relation,
    value: f.value, qualifier: f.qualifier, direction: f.direction as FactDraft["direction"], system: f.system as ClinicalSystem | null,
    anchor: f.anchor, straddle: straddles(f.anchor, at(f.page), at(f.page + 1)), note: f.note, anchorKind: f.anchorKind,
  };
}

const asTier = (t: string | null | undefined): Tier => (t === "T1" || t === "T3" ? t : "T2");
/** A live set of the upload (complete or partial): it takes one slot of its unit, its members none
 *  (P9c); its name ranks it, its tier is the settle's (`team-knowledge-settle.ts › settleSetsOf`). */
export interface LiveSet { id: string; unitId: string; ordered: boolean; name: string; tier: Tier }
/** What a builder or verifier reduce (and the settle) reads of its upload, once. */
export interface UploadState {
  uploadId: string; units: UploadUnit[]; unitById: Map<string, UploadUnit>; pages: KnowledgePage[];
  pageByKey: Map<string, KnowledgePage>; names: NameLexicon; facts: FactRow[]; sets: LiveSet[];
}
export async function uploadState(userId: string, run: RunRecord): Promise<UploadState> {
  const uploadId = uploadIdOf(run);
  const [units, pages] = await Promise.all([uploadUnits(userId, uploadId), uploadPages(userId, uploadId)]);
  const unitIds = units.map((u) => u.id);
  const [facts, sets] = await Promise.all([
    factRows(userId, unitIds),
    prisma.conceptFactSet.findMany({ where: { userId, conceptId: { in: unitIds }, status: { in: ["complete", "partial"] } }, select: { id: true, conceptId: true, ordered: true, name: true, tier: true } }),
  ]);
  return {
    uploadId, units, unitById: new Map(units.map((u) => [u.id, u])), pages, pageByKey: new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, p])),
    names: nameLexicon(pages, units.filter((u) => u.kind === "Study").map((u) => u.name)), facts,
    sets: sets.map((x) => ({ id: x.id, unitId: x.conceptId, ordered: x.ordered, name: x.name, tier: asTier(x.tier) })),
  };
}

/** Not in its unit's room: held for the settle, or out of the upload (`concept-build-reduce.ts`' rule). */
const OUTSIDE_ROOM: ReadonlySet<string> = new Set(["cap_held", "dropped", "duplicate", "retired"]);
/**
 * The facts each unit already keeps against its room (P9b Must 1c; `concept-settle.ts ›
 * builderRoomOf` reads them): its admitted plain facts and [P9c] every set as one, its members none
 * — what a repair or gap build is told it may still add.
 */
export function roomsUsed(s: Pick<UploadState, "facts" | "sets">): Map<string, number> {
  const out = new Map<string, number>();
  const bump = (id: string) => out.set(id, (out.get(id) ?? 0) + 1);
  for (const f of s.facts) if (!f.setId && !OUTSIDE_ROOM.has(f.status)) bump(f.conceptId);
  for (const set of s.sets) bump(set.unitId);
  return out;
}

export const planUnitOf = ({ id, kind, precision, kern, tier, sourceId, pageFrom, pageTo, alsoPages }: UploadUnit): PlanUnit =>
  ({ id, kind, precision, kern, tier, sourceId, pageFrom, pageTo, alsoPages });

/** Units an open builder or verifier of the run (other than `exceptTaskId`) still names. */
async function unitsInOpenTasks(runId: string, exceptTaskId: string): Promise<Set<string>> {
  const rows = await prisma.conceptTask.findMany({ where: { runId, status: { in: OPEN_STATUSES }, role: { in: ["builder", "verifier"] }, id: { not: exceptTaskId } }, select: { input: true } });
  return new Set(rows.flatMap((r) => unitsNamedBy(parseJson<{ unitIds?: unknown }>(r.input, {}))));
}
/** Is a builder or verifier of the run still open (other than `exceptTaskId`)? */
export async function buildsOpen(runId: string, exceptTaskId: string): Promise<boolean> {
  return (await prisma.conceptTask.count({ where: { runId, status: { in: OPEN_STATUSES }, role: { in: ["builder", "verifier"] }, id: { not: exceptTaskId } } })) > 0;
}
/** Units that had their one repair (`repair:<unitId>` exists in the run). */
export async function repairedUnits(runId: string): Promise<Set<string>> {
  const rows = await prisma.conceptTask.findMany({ where: { runId, key: { startsWith: "repair:" } }, select: { key: true } });
  return new Set(rows.map((r) => r.key.split(":")[1]).filter(Boolean));
}

// §2 Cards, first questions, lectures

/**
 * Unit complete (book §5.2.5): every `pending` unit of `unitIds` that no open build or verify
 * and none of `busy` (the caller's own follow-ups) names gets its card — revision 1 of the typed
 * card over its teachable facts, the v1 projection, `built`/`empty` and its memory units
 * (`concept-fact-store.ts › commitCardRevision`; the memory store writes the dates). [P11] In a
 * Nachbauen (an import run) the revision's reason is `backfill` (D59, K-L6): its T1 facts are
 * introduced, its T2 facts sweep-only, and a ladder concept's v1 card stays. Returns the units committed.
 */
export async function completeUnits(ctx: ReduceContext, runId: string, unitIds: readonly string[], busy: ReadonlySet<string> = new Set()): Promise<string[]> {
  if (!unitIds.length) return [];
  const open = await unitsInOpenTasks(runId, ctx.taskId);
  const pending = await prisma.concept.findMany({ where: { userId: ctx.userId, id: { in: [...unitIds] }, buildState: "pending", mergedIntoId: null }, select: { id: true } });
  const reason = ctx.run.kind === "import" ? "backfill" : "build";
  const out: string[] = [];
  for (const { id } of pending) {
    if (open.has(id) || busy.has(id)) continue;
    if (await commitCardRevision(ctx.userId, id, reason, ctx.taskId, ctx.now)) out.push(id);
  }
  return out;
}

/** One `author_quick` call (book §4.4): refs only; `coreIds` = Kern units whose core gets its own
 *  quick intake item (P3c erratum 4). The item check is the quick reducer's follow-up. */
export interface QuickAuthorInput { lectureId: string; factIds: string[]; setIds: string[]; studyIds: string[]; coreIds: string[] }
/** Facts per `author_quick` call (book §4.4). */
export const QUICK_CHUNK = 6;
const STUDY_DESIGN = new Set(["design", "procedure"]);

/**
 * The first-question calls of an upload (book §4.6 „verify.reduce“): per lecture, the teachable
 * T1/T2 facts on committed cards that no `qa:` call of the run holds yet and that have a memory row
 * of their own ([P9c review] a set member too — a claim member, a member the list recall never asks,
 * a member of a course of statements; only a member studied through its set's row goes with its set,
 * `concept-fact-rows.ts › setRowPlan`, the card commit's rule), its complete or partial sets on T1/T2 with ≥ 2 teachable members to
 * recall by name, of any tier [P9e] (`concept-set-recall.ts › hasRecall`: never a list of claims), study briefs (a Study with
 * a verified design/procedure AND a verified result fact, K-B3) and Kern cores with a teachable core
 * fact ([P9d] an outline line's fact is none, `isCoreFact`: a core with nothing to ask waits) — [P9f, call 3] a Kern's
 * only core fact rides in its core, never as a fact of its own (`concept-fact-rows.ts › soleCoreFactOf`). Chunks of ≤ 6
 * facts, T1 first then page order; a concept's set, brief and core ride with its first fact's
 * chunk. Without `flush` only full chunks go (≥ 6 facts waiting); with it, the rest too. [P16, SYS-13] The run's first
 * plan (calls returned, no `qa:` call before) grants the item and link allowance, its topics every lecture of the upload.
 */
export async function quickFollowUps(userId: string, runId: string, uploadId: string, flush: boolean): Promise<NewTask[]> {
  const all = await uploadUnits(userId, uploadId);
  const units = all.filter((u) => u.cardRev > 0 && u.buildState === "built");
  if (!units.length) return [];
  const [facts, sets, prior] = await Promise.all([
    factRows(userId, units.map((u) => u.id)),
    prisma.conceptFactSet.findMany({ where: { userId, conceptId: { in: units.map((u) => u.id) }, status: { in: ["complete", "partial"] } }, select: { id: true, conceptId: true, ordered: true, tier: true, muted: true } }),
    prisma.conceptTask.findMany({ where: { runId, key: { startsWith: "qa:" } }, select: { input: true } }),
  ]);
  const taken = new Set(prior.flatMap((t) => {
    const i = parseJson<Partial<QuickAuthorInput>>(t.input, {});
    return [...(i.factIds ?? []), ...(i.setIds ?? []), ...(i.studyIds ?? []), ...(i.coreIds ?? []).map((id) => `core:${id}`)];
  }));
  const asked = (tier: string) => factRoleOf(asTier(tier)) !== "library";
  const live = facts.filter((f) => teachableRow(f) && asked(f.tier));
  const { rowless } = setRowPlan(sets, facts.map((f) => ({ ...f, live: teachableRow(f) })));
  const verified = (unitId: string, facet: (x: string) => boolean) => facts.some((f) => f.conceptId === unitId && f.status === "verified" && facet(f.facet));
  const pageByKey = new Map(units.some((u) => u.kern) ? (await uploadPages(userId, uploadId)).map((p) => [`${p.sourceId}|${p.page}`, p]) : []);
  const lines = definitionLinesOf(facts.filter(teachableRow));
  const hasCore = (u: UploadUnit) => facts.some((f) => f.conceptId === u.id && teachableRow(f) && isCoreFact(u, f, pageByKey.get(`${f.sourceId}|${f.page}`), lines));
  // [P9f, call 3] A Kern's only core fact has no fact row (`concept-fact-rows.ts › memoryUnitsOf`): its core item asks it.
  const sole = new Set(units.filter((u) => u.kern && hasCore(u)).flatMap((u) => soleCoreFactOf(u.kind, facts.filter((f) => f.conceptId === u.id && teachableRow(f)), pageByKey) ?? []));
  const tasks: NewTask[] = [];
  let order = prior.length;
  for (const lectureId of [...new Set(units.map((u) => u.lectureId))]) {
    const mine = units.filter((u) => u.lectureId === lectureId);
    const ids = new Set(mine.map((u) => u.id));
    const open = live.filter((f) => ids.has(f.conceptId) && !rowless.has(f.id) && !sole.has(f.id) && !taken.has(f.id))
      .sort((a, b) => Number(b.tier === "T1") - Number(a.tier === "T1") || str(a.sourceId).localeCompare(str(b.sourceId)) || a.page - b.page);
    // A list with ≥ 2 members to recall by name (`concept-set-recall.ts › hasRecall`: a list of claims has none, P8b review IQ-2;
    // [P9h5, SYS10-8] an ordered list's two consecutive positions), [P9e Must 1] counted over its teachable members whatever their
    // tier: a set row on an asked tier recalls members that stay on T3 without rows of their own (a set-like Kern's core,
    // `setRowPlan`'s count) — the run left that row itemless.
    const openSets = sets.filter((s) => ids.has(s.conceptId) && !s.muted && asked(s.tier) && !taken.has(s.id)
      && hasRecall(s.ordered, facts.filter((f) => f.setId === s.id && teachableRow(f))));
    const studies = mine.filter((u) => u.kind === "Study" && !taken.has(u.id) && verified(u.id, (x) => STUDY_DESIGN.has(x)) && verified(u.id, (x) => x === "result"));
    const cores = mine.filter((u) => u.kern && !taken.has(`core:${u.id}`) && hasCore(u));
    const count = flush ? Math.ceil(open.length / QUICK_CHUNK) : Math.floor(open.length / QUICK_CHUNK);
    const chunks = Array.from({ length: count }, (_, i) => open.slice(i * QUICK_CHUNK, (i + 1) * QUICK_CHUNK));
    if (flush && !chunks.length && (openSets.length || studies.length || cores.length)) chunks.push([]);
    const inputs: QuickAuthorInput[] = chunks.map((c) => ({ lectureId, factIds: c.map((f) => f.id), setIds: [], studyIds: [], coreIds: [] }));
    // A concept's set, brief and core ride with its first fact's chunk; else (flushing) the last.
    const home = (unitId: string) => {
      const at = chunks.findIndex((c) => c.some((f) => f.conceptId === unitId));
      return at >= 0 ? at : flush ? inputs.length - 1 : -1;
    };
    for (const s of openSets) { const at = home(s.conceptId); if (at >= 0) inputs[at].setIds.push(s.id); }
    for (const u of studies) { const at = home(u.id); if (at >= 0) inputs[at].studyIds.push(u.id); }
    for (const u of cores) { const at = home(u.id); if (at >= 0) inputs[at].coreIds.push(u.id); }
    for (const input of inputs) {
      const refs = [...input.factIds, ...input.setIds, ...input.studyIds, ...input.coreIds];
      if (!refs.length) continue;
      tasks.push({
        key: quickKey(refs[0], refs[refs.length - 1]), role: "author_quick", groupKey: GROUP.quick,
        priorityClass: order === 0 ? PRIORITY_CLASS.uploadFirst : PRIORITY_CLASS.upload, priority: UPLOAD_PRIORITY.quick - Math.min(order, 9), input: { ...input },
      });
      order++;
    }
  }
  if (tasks.length && !prior.length) await grantItemLinkAllowance(runId, new Set(all.map((u) => u.lectureId)).size);
  return tasks;
}

/**
 * A lecture's build ends (book §4.6 „settle“) once no linker call of it is still waiting or
 * calling: `ready` when every unit has its card (built or empty), else `degraded` (a unit left
 * `unbuilt` or `pending`). [P11] Only units in a build count: a ladder concept no Nachbauen mapped
 * (`buildState` "") never degrades its lecture. A linker already reducing does not hold it — it
 * settles the lecture itself — so two linker reduces of one lecture never wait on each other.
 */
export async function settleLectures(userId: string, runId: string, lectureIds: readonly string[], exceptTaskId: string | null): Promise<number> {
  let settled = 0;
  for (const lectureId of lectureIds) {
    const linking = await prisma.conceptTask.count({
      where: {
        runId, role: "linker", status: { in: ["queued", "running", "parked"] }, key: { startsWith: linkKey(lectureId) },
        ...(exceptTaskId ? { id: { not: exceptTaskId } } : {}),
      },
    });
    if (linking) continue;
    const unsettled = await prisma.concept.count({ where: { userId, lectureId, mergedIntoId: null, buildState: { in: ["pending", "unbuilt"] } } });
    const res = await prisma.conceptLecture.updateMany({
      where: { id: lectureId, userId, buildState: { in: ["building", "facts"] } }, data: { buildState: unsettled ? "degraded" : "ready" },
    });
    settled += res.count;
  }
  return settled;
}

// §3 barrier c1

/** A barrier task's input (`concept-team-dag.ts › uploadStart` writes c1's; c1 writes the settle's,
 *  the settle c2's). */
export interface BarrierInput { uploadId: string; stage: "c1" | "settle" | "c2"; lectureId?: string }

/**
 * c1 (P9b): no card yet — the settle ranks the upload first. The coverage counts a fact awaiting
 * its verdict, a held and a cap-dropped one as covering its page (`computeAndStoreCoverage` with
 * `pending`; [P11] a set row at the run's set price, `concept-set-price.ts › setRowSlotsOf`); the
 * uncovered pages get their ≤ 2 gap builds (the rooms their units have left), once per upload;
 * then the settle, after the gap group. [P11 review r2 SEC-01] A Nachbauen missing a topic lecture it
 * started with plans none: he deleted it, and its pages, uncovered now, would be rebuilt onto a sibling.
 */
async function runC1(ctx: ReduceContext, task: TaskRecord<BarrierInput>): Promise<ReduceOutcome> {
  const s = await uploadState(ctx.userId, ctx.run);
  const uploadId = str(task.input.uploadId) || s.uploadId;
  if (!s.units.length) return outcome(["c1: the upload has no units (no K1) — nothing to cover"]);
  const started = ctx.run.kind === "import" && Array.isArray(ctx.run.input.lectureIds) ? ctx.run.input.lectureIds.filter((x): x is string => typeof x === "string") : [];
  const [hadGaps, left] = await Promise.all([
    prisma.conceptTask.count({ where: { runId: task.runId, groupKey: GROUP.gap } }).then((n) => n > 0),
    started.length ? prisma.conceptLecture.count({ where: { userId: ctx.userId, id: { in: started } } }) : Promise.resolve(0),
  ]);
  const coverage = await computeAndStoreCoverage(ctx.userId, uploadId, { gapDone: hadGaps, pending: true, setRowSlots: setRowSlotsOf(ctx.run.input) });
  const lost = left < started.length;
  const gaps = coverage && !hadGaps && !lost ? planGapTasks(coverage.gapCalls, s.units.map(planUnitOf), roomsUsed(s)) : [];
  const settle: NewTask = {
    key: SETTLE_KEY, role: "barrier", deps: [groupDep(GROUP.gap)], onDepFail: "run",
    priorityClass: PRIORITY_CLASS.upload, priority: UPLOAD_PRIORITY.barrier, input: { uploadId, stage: "settle" } satisfies BarrierInput,
  };
  return outcome(lost && coverage?.gapCalls.length && !hadGaps ? ["c1: a topic lecture of the Nachbauen was deleted since its start — no gap build"] : [],
    [...gaps, settle], { gaps: gaps.length, covered: coverage?.coveredPages ?? 0, content: coverage?.contentPages ?? 0 });
}

// §4 barrier c2

/** c2 (P9b): the cards no reducer committed, the first-question calls, coverage, the linker. [P9f, Should 1] The
 *  registry's barrier (`team-knowledge-settle.ts › withSettle`) has refilled the slots verification freed first.
 *  [P11] The lectures it moves to `facts` are its units' and every lecture of his the run builds (`buildRunId`: a
 *  Nachbauen's topic lectures, `importing` — a topic without a unit among them); one without a linker call settles here,
 *  [2026-11-05] all while `CONCEPT_POLICY.linker.on` is false. [P16, SYS-13] Then the item and link allowance on the
 *  calls spent by now (max(), never compounding); metric `allowance` = the cap's gain in c2 (a first plan's grant too). */
async function runC2(ctx: ReduceContext, task: TaskRecord<BarrierInput>): Promise<ReduceOutcome> {
  const uploadId = str(task.input.uploadId) || uploadIdOf(ctx.run);
  const [units, own] = await Promise.all([
    uploadUnits(ctx.userId, uploadId),
    prisma.conceptLecture.findMany({ where: { userId: ctx.userId, buildRunId: task.runId }, select: { id: true } }),
  ]);
  const lectureIds = [...new Set([...units.map((u) => u.lectureId), ...own.map((l) => l.id)])];
  if (!lectureIds.length) return outcome(["c2: the upload has no units any more"]);
  const committed = await completeUnits(ctx, task.runId, units.filter((u) => u.buildState === "pending").map((u) => u.id));
  const quick = await quickFollowUps(ctx.userId, task.runId, uploadId, true);
  const unasked = await unaskedRows(ctx.userId, task.runId, units.map((u) => u.id), quick);
  await computeAndStoreCoverage(ctx.userId, uploadId, { gapDone: true, setRowSlots: setRowSlotsOf(ctx.run.input) });
  await prisma.conceptLecture.updateMany({ where: { userId: ctx.userId, id: { in: lectureIds }, buildState: { in: ["building", "importing"] } }, data: { buildState: "facts" } });

  const links: NewTask[] = [];
  const alone: string[] = [];
  for (const lectureId of lectureIds) {
    const calls = CONCEPT_POLICY.linker.on ? await linkCallsOf(ctx.userId, lectureId) : [];
    if (!calls.length) { alone.push(lectureId); continue; }
    calls.forEach((c, i) => links.push({
      key: i === 0 ? linkKey(lectureId) : taskKey("link", lectureId, i + 1), role: "linker", groupKey: GROUP.link,
      priorityClass: PRIORITY_CLASS.upload, priority: UPLOAD_PRIORITY.link,
      input: { lectureId, nodeIds: c.nodeIds, candidateIds: c.candidates.map((x) => x.id), mode: "lecture" } satisfies LinkerTaskInput,
    }));
  }
  const grant = await grantItemLinkAllowance(task.runId, lectureIds.length);
  const settled = await settleLectures(ctx.userId, task.runId, alone, null);
  const warnings = [...(units.length ? [] : ["c2: the upload has no units any more"]),
    ...(committed.length ? [`c2 committed ${committed.length} card(s) no reducer had`] : []), ...unasked.map((w) => `c2: ${w}`)];
  const allowance = Math.max(0, grant.callCap - ctx.run.callCap);
  return outcome(warnings, [...quick, ...links], { cards: committed.length, quick: quick.length, links: links.length, settled, unasked: unasked.length, allowance });
}

async function runBarrier(ctx: ReduceContext, task: TaskRecord<BarrierInput>): Promise<ReduceOutcome> {
  if (task.input.stage === "c2" || task.key === C2_KEY) return runC2(ctx, task);
  // The settle is `team-knowledge-settle.ts`'s (the registry wraps this module with `withSettle`).
  if (task.input.stage === "settle" || task.key === SETTLE_KEY) throw new Error(`Barriere ${task.key}: der Stufen-Abgleich läuft über withSettle`);
  return runC1(ctx, task);
}

/** The code role `barrier`: the upload's `c1` and `c2` (the registry adds the settle, `withSettle`). */
export const barrierModule: CodeTaskModule<BarrierInput> = { role: "barrier", run: runBarrier };
