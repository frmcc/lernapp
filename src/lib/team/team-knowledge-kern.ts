/**
 * The Kern checks of the upload's DAG. [P9h, decision 1] The hand-over: the join keeps the Readers' Kern proposals per part
 * (`saveKernBench`), and the settle stage — before it ranks anything — hands the place of a Kern without an askable core
 * among its kept facts to the next ready candidate of that bench (`kernHandovers`; the pure plan:
 * `concept-kern-handover.ts`). The sixth Hämatologie run ended with no Kern core of three; replayed, run 5's Rh hands over
 * to AB0-System and Hygiene-Hypothese to 4 Arten von Allergien. [P9g, Must 4; call 2] A Kern still without an askable core
 * after the settle (no candidate was ready) gets the one repair build a verifier-dropped core gets and a warning
 * (`kernRepairs`; [P9h5] naming the core facets it asks for, none when its pages hold no line of one); c2 warns again for
 * each Kern still without one — it then has no core row and misses the Kern bar — and
 * [P9h, run 6's Must 2] names every other Kern's core (`kernWarningsAtC2`). The rules are pure in `concept-kern-repair.ts`
 * and `concept-kern-handover.ts`; every warning about a Kern opens with `KERN_CORE_GAP`, `KERN_HANDOVER` or `KERN_CORE`,
 * which the measure lists — [P9h review RT-5] all but the two that say the hand-over could not run (`saveKernBench`'s „kern
 * bench not saved …“, `kernHandovers`' „kern hand-over: its plan could not be recorded …“): no hand-over is no Kern's line,
 * so measure.txt shows P9g's gap warnings then, and report.html's task table these two. [P9h6, run-13 S1] A Kern its bench leaves
 * without a successor takes its own Reader part's best ready unit off the bench (`planSwaps` reads the run's reader tasks for
 * the pools); [P9h6, run-12 S1] a set named like another unit stands in for no core (`coreViewOf`, `planSwaps`). Suite: teamupload.
 */
import { prisma } from "@/lib/db";
import { CORE_FACETS, isTeachable, type AnchorLevel, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { NewTask, ReduceContext } from "@/lib/concepts/concept-team-types";
import { GROUP } from "@/lib/concepts/concept-team-dag";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import type { BuilderTaskInput } from "@/lib/concepts/concept-knowledge";
import { sourcePageFlags } from "@/lib/concepts/concept-knowledge-store";
import { kernC2Warnings, kernCoreGaps, kernRepairPlan, repairTask, statusReportsOf, type KernCoreGap } from "@/lib/concepts/concept-kern-repair";
import { definitionLinesOf } from "@/lib/concepts/concept-fact-rows";
import { coreAskable } from "@/lib/concepts/concept-item-core-cues";
import {
  coreLayer, coreSetOf, handoverTwins, isKeptFact, kernCoreLine, kernHandover, kernHandoverLine, kernPools, kernReady, type KernBenchPart, type KernCoreView,
} from "@/lib/concepts/concept-kern-handover";
import { labelListsOf } from "@/lib/concepts/concept-twin-names";
import type { ReaderTaskInput } from "@/lib/quiz/team-knowledge-io";
import type { UploadUnit } from "@/lib/concepts/concept-upload-store";
import { isCoreFact, planUnitOf, repairedUnits, roomsUsed, uploadState, type FactRow, type LiveSet, type UploadState } from "@/lib/team/team-code-roles";

// SECTIONS (grep "^// §"):
//   §1 The bench (the join) · §2 The hand-over (the settle stage, first) · §3 A Kern without an askable core (the settle stage, c2)

/** A stored fact that teaches now, unmuted (`concept-facts.ts › isTeachable`; the refill's reading too). */
const teaches = (f: FactRow) => !f.muted && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });
/** A fact the settle keeps for the verifier or that it verified: the Kern check's reading at the settle stage. */
const keptForVerify = (f: FactRow) => !f.muted && (f.status === "anchored" || f.status === "verified");

/** The pages of an upload without a transcript to read (the guard rejected it, or [P9g, Could 1] the content filter
 *  blocked its single read: `concept-knowledge-store.ts › sourcePageFlags`), as `<sourceId>|<page>`. */
async function unreadPages(userId: string, uploadId: string): Promise<Set<string>> {
  const sources = await prisma.conceptSource.findMany({ where: { userId, uploadId }, select: { id: true, stats: true } });
  return new Set(sources.flatMap((x) => [...sourcePageFlags(x.stats).transcriptRejected].map((page) => `${x.id}|${page}`)));
}

/**
 * The core a line names for unit `u` as a Kern over `facts` (its kept or its teachable ones): its first askable core fact —
 * by the KIND's core facets, then tier, page and text; `team-code-roles.ts › isCoreFact`, the rule of `concept-fact-rows.ts ›
 * hasCoreToAsk` — with how many it has, else the set row that stands in (`concept-kern-handover.ts › coreSetOf` over `sets`:
 * ≥ 2 members he recalls by name, [P9h review P9H-COR-2] at c2 too, as `concept-kern-repair.ts › kernCoreGaps` reads it now),
 * else null. `settled` (c2): `sets` are the T1 sets the settle placed, and the line names the set's tier. [P9h2, K5] The line
 * names and counts only the core facts the core item can ask (`concept-item-core-cues.ts › coreAskable`, as
 * `concept-fact-rows.ts › soleCoreFactOf` counts them; all of them when it can ask none): run 7's c2 line called AB0's p19
 * rule „1 of 2 core facts“ beside the onset claim no core cue asks. [P9h6, run-12 S1] A set named like another of `units` and not
 * like its own stands in for none (`concept-kern-handover.ts › misnamedSet`).
 */
function coreViewOf(u: UploadUnit, facts: readonly FactRow[], sets: readonly LiveSet[], pages: UploadState["pageByKey"], settled: boolean, units: readonly UploadUnit[]): KernCoreView | null {
  const lines = definitionLinesOf(facts);
  const all = facts.filter((f) => isCoreFact({ kern: true, kind: u.kind }, f, f.sourceId ? pages.get(`${f.sourceId}|${f.page}`) : undefined, lines));
  const asked = coreAskable(u.kind, all), cores = asked.length ? asked : all;
  const facet = (f: FactRow) => CORE_FACETS[u.kind].indexOf(f.facet);
  const top = [...cores].sort((a, b) => facet(a) - facet(b) || a.tier.localeCompare(b.tier) || a.page - b.page || a.text.localeCompare(b.text) || a.id.localeCompare(b.id))[0];
  if (top) return { kind: "fact", page: top.page, layer: coreLayer(top.anchorKind), facet: top.facet, text: top.text, of: cores.length };
  const set = coreSetOf(u.kind, u.id, facts, sets, pages, units);
  return set ? { kind: "set", name: set.set.name, members: set.members, ...(settled ? { tier: set.set.tier } : {}) } : null;
}

/**
 * Writes `value` under `key` into the run's summary unless it holds one already — a compare-and-set on the summary, as
 * `team-backfill-join.ts › claimJoin` writes `readerJoin` —: returns what the summary holds then (this value, or an
 * earlier attempt's, read by `read`), null when the run is gone or three attempts lost the race.
 */
async function recordOnce<T>(runId: string, key: string, value: T, read: (v: unknown) => T | null): Promise<T | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { summary: true } });
    if (!row) return null;
    const summary = parseJson<Record<string, unknown>>(row.summary, {});
    const held = read(summary[key]);
    if (held !== null) return held;
    const res = await prisma.conceptRun.updateMany({ where: { id: runId, summary: row.summary }, data: { summary: JSON.stringify({ ...summary, [key]: value }) } });
    if (res.count) return value;
  }
  return null;
}

// §1 The bench (the join)

/** A run summary's bench (`saveKernBench`), null when it holds none. */
function benchOf(v: unknown): KernBenchPart[] | null {
  if (!Array.isArray(v)) return null;
  return v.flatMap((p: Partial<KernBenchPart> | null) => (p && typeof p.part === "string" && Array.isArray(p.unitIds)
    ? [{ part: p.part, unitIds: p.unitIds.filter((id): id is string => typeof id === "string") }] : []));
}

/**
 * [P9h, decision 1] After K1 (`team-knowledge-reducers.ts › joinReader`): the join's bench (`concept-reader-join.ts ›
 * ReaderJoin.kernBench`, each part's Kern proposals as join handles in reply order) mapped to unit ids through K1's handles
 * (`concept-knowledge-store.ts › TeamLectures.units`) and kept as `ConceptRun.summary.kernBench` (a compare-and-set; a re-run
 * of the join keeps the first). Returns null, or a warning when it could not be saved: the settle stage then hands no place
 * over, and P9g's repair and warnings run alone.
 */
export async function saveKernBench(runId: string, bench: readonly { part: string; handles: readonly string[] }[], units: ReadonlyMap<string, { id: string }>): Promise<string | null> {
  const parts: KernBenchPart[] = bench.map((p) => ({ part: p.part, unitIds: [...new Set(p.handles.flatMap((h) => units.get(h)?.id ?? []))] }));
  const lost = (why: string) => `kern bench not saved (${why}) — the settle hands no Kern's place over`;
  try {
    return (await recordOnce(runId, "kernBench", parts, benchOf)) ? null : lost("the run is gone or its summary kept changing");
  } catch (err) {
    return lost(err instanceof Error ? err.message : String(err));
  }
}

// §2 The hand-over (the settle stage, first)

/** One hand-over as `ConceptRun.summary.kernSwaps` records it before any row write: the Kern that hands its place over
 *  (`from`; `rank`: its rank then — B, C on T3), its successor (`to`; `depthFull`: the old Kern's and a KIND that takes depth
 *  4, `CONCEPT_POLICY.depth.fullKinds`) and the warning naming both. */
export interface SwapRecord { from: string; to: string; rank: "B" | "C"; depthFull: boolean; warning: string }
/** A run summary's plan (an empty one too), null when it holds none. */
function swapsOf(v: unknown): SwapRecord[] | null {
  if (!Array.isArray(v)) return null;
  return v.flatMap((r: Partial<SwapRecord> | null) => (r && typeof r.from === "string" && typeof r.to === "string"
    ? [{ from: r.from, to: r.to, rank: r.rank === "C" ? "C" as const : "B" as const, depthFull: r.depthFull === true, warning: typeof r.warning === "string" ? r.warning : "" }] : []));
}

/**
 * The plan over the upload's state before the settle (`concept-kern-handover.ts › kernHandover`, each unit's readiness by
 * `› kernReady` over its kept facts and live sets; his Kern locks, committed cards and likely repeats — a SAME_AS proposal
 * still open — bar a candidate), each swap with what its rows get and its warning: why the Kern hands over (the pages its
 * core waits on for his tap, `concept-kern-repair.ts › kernCoreGaps`, and those of its pages without a transcript) and its
 * successor's core (`coreViewOf`). [P9h6, run-13 S1] The pools: each of the run's reader tasks (`ReaderTaskInput`: its source and
 * pages) with the units its pages overlap by their stored pages (`concept-kern-handover.ts › kernPools`; a unit without pages in
 * none), and each unit's twins by its kept facts' label lists and sources (`› handoverTwins`).
 */
async function planSwaps(ctx: ReduceContext, s: UploadState, bench: readonly KernBenchPart[]): Promise<SwapRecord[]> {
  const ids = s.units.map((u) => u.id);
  const [flags, repeats, readers] = await Promise.all([
    prisma.concept.findMany({ where: { userId: ctx.userId, id: { in: ids } }, select: { id: true, kernLocked: true, depthFull: true, pageFrom: true, pageTo: true } }),
    prisma.conceptEdge.findMany({ where: { userId: ctx.userId, fromId: { in: ids }, type: "SAME_AS", status: { notIn: ["rejected", "removed"] } }, select: { fromId: true } }),
    prisma.conceptTask.findMany({ where: { runId: ctx.run.id, role: "reader" }, select: { key: true, input: true } }),
  ]);
  const flagOf = new Map(flags.map((f) => [f.id, f])), repeat = new Set(repeats.map((e) => e.fromId));
  const readiness = new Map(s.units.map((u) => [u.id, kernReady(u, s.facts, s.sets, s.pageByKey, s.units)]));
  const pools = kernPools(readers.map((r) => {
    const input = parseJson<Partial<ReaderTaskInput>>(r.input, {});
    return { key: r.key, sourceId: input.sourceId ?? "", pages: Array.isArray(input.pages) ? input.pages : [] };
  }), s.units.map((u) => ({ id: u.id, sourceId: u.sourceId, pageFrom: flagOf.get(u.id)?.pageFrom ?? null, pageTo: flagOf.get(u.id)?.pageTo ?? null })));
  const kept = (u: UploadUnit) => s.facts.filter((f) => f.conceptId === u.id && isKeptFact(f));
  const twins = handoverTwins(s.units.map((u) => ({ id: u.id, name: u.name, lists: labelListsOf(kept(u)), sources: [...new Set(kept(u).flatMap((f) => (f.sourceId ? [f.sourceId] : [])))] })));
  const swaps = kernHandover(s.units.filter((u) => u.kern).map((u) => u.id), bench, readiness, s.units.map((u, index) => ({
    id: u.id, tier: u.tier, emphasis: u.emphasis, index, cardRev: u.cardRev, kernLocked: flagOf.get(u.id)?.kernLocked ?? false, repeat: repeat.has(u.id), twins: twins.get(u.id) ?? [],
  })), pools);
  if (!swaps.length) return [];
  const unread = await unreadPages(ctx.userId, s.uploadId);
  return swaps.map((x): SwapRecord => {
    const from = s.unitById.get(x.from) as UploadUnit, to = s.unitById.get(x.to) as UploadUnit;
    const waiting = kernCoreGaps([from], s.facts, [], s.pageByKey, isKeptFact)[0]?.waiting ?? [];
    const range = Array.from({ length: from.pageTo - from.pageFrom + 1 }, (_, i) => ({ sourceId: from.sourceId, page: from.pageFrom + i }));
    const why = { waiting: waiting.map((p) => p.page), unread: [...range, ...waiting].filter((p) => unread.has(`${p.sourceId}|${p.page}`)).map((p) => p.page) };
    const core = coreViewOf(to, s.facts.filter((f) => f.conceptId === to.id && isKeptFact(f)), s.sets, s.pageByKey, false, s.units);
    return {
      from: x.from, to: x.to, rank: from.tier === "T3" ? "C" : "B", depthFull: (flagOf.get(x.from)?.depthFull ?? false) && CONCEPT_POLICY.depth.fullKinds.includes(to.kind),
      warning: kernHandoverLine(from.name, to.name, x.own, why, core, !!x.pool),
    };
  });
}

/**
 * [P9h, decision 1] The settle stage's first step (`team-knowledge-settle.ts › runSettleStage`, before it ranks anything, so
 * the successor's core facts rank as a Kern's): each Kern without an askable core among its kept facts hands its place to the
 * next ready candidate of the Readers' bench (`saveKernBench`, `planSwaps`). The plan is recorded in
 * `ConceptRun.summary.kernSwaps` by compare-and-set before any row is written — an empty plan too —, so a retry only
 * re-applies it; then row by row, each a conditional `updateMany` (never `$transaction`, root rule 5): the old Kern kern
 * false, rank B (C on T3), tricky false, cycle size 1, no depth 4; the new Kern kern true, rank A, tricky false (K1 kept
 * TRICKY only for Kerns), cycle size 1, depth 4 when the old one had it and its KIND takes it. A run without a bench (saved
 * before P9h, or its save failed) hands nothing over: P9g's repair and warnings alone. `settleLateBuild` and the refill
 * never call this. Returns the swaps, the rows written and the warning per swap (`KERN_HANDOVER`).
 */
export async function kernHandovers(ctx: ReduceContext, s: UploadState): Promise<{ swaps: number; written: number; warnings: string[] }> {
  const row = await prisma.conceptRun.findUnique({ where: { id: ctx.run.id }, select: { summary: true } });
  const summary = parseJson<Record<string, unknown>>(row?.summary, {});
  let plan = swapsOf(summary.kernSwaps);
  if (!plan) {
    const bench = benchOf(summary.kernBench);
    if (!bench) return { swaps: 0, written: 0, warnings: [] };
    plan = await recordOnce(ctx.run.id, "kernSwaps", await planSwaps(ctx, s, bench), swapsOf);
    if (!plan) return { swaps: 0, written: 0, warnings: ["kern hand-over: its plan could not be recorded — no Kern's place handed over"] };
  }
  let written = 0;
  for (const x of plan) {
    written += (await prisma.concept.updateMany({
      where: { id: x.from, userId: ctx.userId, kern: true, kernLocked: false },
      data: { kern: false, rank: x.rank, tricky: false, cycleSize: 1, depthFull: false, version: { increment: 1 } },
    })).count;
    written += (await prisma.concept.updateMany({
      where: { id: x.to, userId: ctx.userId, kern: false, kernLocked: false, cardRev: 0 },
      data: { kern: true, rank: "A", tricky: false, cycleSize: 1, depthFull: x.depthFull, version: { increment: 1 } },
    })).count;
  }
  return { swaps: plan.length, written, warnings: plan.map((x) => x.warning).filter(Boolean) };
}

// §3 A Kern without an askable core (the settle stage, c2)

/** The upload's Kerns without an askable core over the facts `live` reads (`concept-kern-repair.ts › kernCoreGaps`),
 *  with the units that had their repair (`team-code-roles.ts › repairedUnits`) and the pages without a transcript;
 *  [P9h5, SYS10-6 (a)] each gap with its core facets, from the EMPTY reports of the run's finished builds (`› statusReportsOf`). */
async function kernGapsOf(ctx: ReduceContext, s: UploadState, live: (f: FactRow) => boolean): Promise<{ gaps: KernCoreGap[]; repaired: Set<string>; unread: Set<string> }> {
  const gaps = kernCoreGaps(s.units, s.facts, s.sets, s.pageByKey, live);
  if (!gaps.length) return { gaps, repaired: new Set(), unread: new Set() };
  const [repaired, unread, builds] = await Promise.all([
    repairedUnits(ctx.run.id), unreadPages(ctx.userId, s.uploadId),
    prisma.conceptTask.findMany({ where: { runId: ctx.run.id, role: "builder", status: "done" }, select: { input: true, parsed: true, keyMap: true } }),
  ]);
  return { gaps: kernCoreGaps(s.units, s.facts, s.sets, s.pageByKey, live, statusReportsOf(builds)), repaired, unread };
}

/**
 * [P9g, Must 4] After the settle's writes (`s`), each Kern without an askable core among its anchored and verified facts —
 * [P9h] one the hand-over found no successor for — gets the one repair build a Kern whose core the verifier dropped gets
 * (`concept-kern-repair.ts › repairTask`; group verify, c2 waits for it; `team-knowledge-settle.ts › settleLateBuild` settles
 * its facts into the room left) — inside the run's call cap beside this settle's `verifyCalls`, never a second one, none for a
 * core that waits for his tap — and a warning names each such Kern (`concept-kern-repair.ts › kernRepairPlan`). [P9h5,
 * SYS10-6 (a)] Its REPAIR records name the core facets it asks for; none when its pages hold no line of one (P9g sent none).
 */
export async function kernRepairs(ctx: ReduceContext, s: UploadState, verifyCalls: number): Promise<{ repairs: NewTask<BuilderTaskInput>[]; warnings: string[] }> {
  const { gaps, repaired, unread } = await kernGapsOf(ctx, s, keptForVerify);
  const plan = kernRepairPlan(gaps, { repaired, unread, room: ctx.run.callCap - ctx.run.callCount - verifyCalls });
  const used = roomsUsed(s);
  const repairs = plan.repair.map((id) => ({ ...repairTask(planUnitOf(s.unitById.get(id) as UploadUnit), plan.asks.get(id) ?? [], used), groupKey: GROUP.verify }));
  return { repairs, warnings: plan.warnings };
}

/** c2's lines, one per Kern in the join's order: a Kern still without an askable core among its teachable facts after the
 *  verifies, the repairs and the refill (`concept-kern-repair.ts › kernC2Warnings`) has no core row and misses the Kern bar;
 *  [P9h, run 6's Must 2] every other Kern's core (`KERN_CORE`, `coreViewOf`: the fact its core row asks — page, layer, facet,
 *  text, sole or one of n — or its set row on T1). */
export async function kernWarningsAtC2(ctx: ReduceContext, uploadId: string): Promise<string[]> {
  const s = await uploadState(ctx.userId, { ...ctx.run, input: { ...ctx.run.input, uploadId } });
  const { gaps, repaired, unread } = await kernGapsOf(ctx, s, teaches);
  const gapLines = kernC2Warnings(gaps, { repaired, unread });
  const gapOf = new Map(gaps.map((g, i) => [g.unitId, gapLines[i]]));
  return s.units.filter((u) => u.kern).flatMap((u) => {
    const gap = gapOf.get(u.id);
    if (gap) return [gap];
    const core = coreViewOf(u, s.facts.filter((f) => f.conceptId === u.id && teaches(f)), s.sets.filter((x) => x.tier === "T1"), s.pageByKey, true, s.units);
    return core ? [kernCoreLine(u.name, core)] : [];
  });
}
