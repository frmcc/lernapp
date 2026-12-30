/**
 * The module graph's reads of the Konzept-Lernen team engine (book §6.1 „graph“, §6.6 item 5, §6.7 „ConceptGraph“, D49,
 * D72; P15): what GET and POST /api/concepts/graph answer for one module — its edges, by the group the library shows
 * them in, and the merge proposals waiting for his tap (`library-views.ts › ModuleGraphView`) — and the day view's merge
 * lines („Zusammenführen? „{a}“ und „{b}“ (VL {n}/{m})“, `study-views.ts › MergeTapView`).
 *
 * Reads only, every query scoped to the user (a foreign id reads as absent). A proposal is a SAME_AS/EXTENDS edge stored
 * `proposed` (`concept-graph-store.ts › commitEdges`, P11's legacy repeats): its ends, which of them survives and whether
 * it can be merged now are the merge writer's own rules (`concept-merge-store.ts › mergeEndRows`, `› orderEnds`,
 * `› mergeWaitingOf`), so a proposal this file offers is one `acceptMerge` takes. Never an item's text or key.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { isTeachable, type AnchorLevel, type EdgeType, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import { EDGE_PRIORITY, codeDuplicates, type MergeFact } from "@/lib/concepts/concept-graph";
import { factSources, lectureInfo, type LectureInfo } from "@/lib/concepts/concept-item-views";
import { MERGE_TYPES, isMergeType, mergeEndRows, mergeWaitingOf, orderEnds, type MergeEndRow, type MergeWaiting } from "@/lib/concepts/concept-merge-store";
import type { EdgeView, MergeProposalView, ModuleGraphView, NodeRef } from "@/lib/concepts/library-views";
import type { MergeTapView, SourceRef } from "@/lib/concepts/study-views";

// SECTIONS (grep "^// §"): §1 nodes and proposals · §2 the module graph · §3 the day's merge lines

/** Merge lines the day view shows at most (book §6.6 item 5); the rest wait in the library („+{k} weitere“). */
export const MERGE_TAPS_MAX = 3;
/** Edges one module graph lists at most, the most valuable first (`concept-graph.ts › EDGE_PRIORITY`, then the oldest). */
export const GRAPH_EDGES_MAX = 200;

/** Edge states the graph lists: confirmed, unconfirmed (a reasoning edge he may still drop) and a merge in progress. */
const LISTED_STATES = ["active", "proposed", "accepted"];
/** Fact states `concept-facts.ts › isTeachable` can pass (the read's pre-filter; the rule itself decides). */
const TEACHABLE_STATES = ["verified", "anchored"];

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const idsOf = (json: string): string[] => {
  try { const v: unknown = JSON.parse(json); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};
const priorityOf = (type: string): number => { const i = (EDGE_PRIORITY as readonly string[]).indexOf(type); return i < 0 ? EDGE_PRIORITY.length : i; };

// §1 nodes and proposals

/** A node as the graph names it: its module code as the edges store it, its lecture's „VL n“. */
const nodeRef = (lectures: ReadonlyMap<string, LectureInfo>, r: MergeEndRow): NodeRef =>
  ({ conceptId: r.id, name: r.name, moduleCode: r.moduleCode, lectureNo: lectures.get(r.lectureId)?.no ?? 0 });

const PROPOSAL_EDGE = { id: true, fromId: true, toId: true, type: true, why: true } as const;
type ProposalEdge = Prisma.ConceptEdgeGetPayload<{ select: typeof PROPOSAL_EDGE }>;
/** A proposal with its ends in the merge writer's order: `target` survives (the older end), `source` merges into it;
 *  `waiting` null = offerable. */
interface Proposal { edge: ProposalEdge; target: MergeEndRow; source: MergeEndRow; waiting: MergeWaiting | null }

/**
 * His proposed SAME_AS/EXTENDS edges matching `where` (all of them for {}), oldest first (createdAt, id), each with its
 * ends ordered by `concept-merge-store.ts › orderEnds` and why it cannot be merged yet (`› mergeWaitingOf`, the rule
 * `acceptMerge` applies).
 */
async function proposalsOf(userId: string, where: Prisma.ConceptEdgeWhereInput): Promise<Proposal[]> {
  const edges = await prisma.conceptEdge.findMany({
    where: { ...where, userId, type: { in: [...MERGE_TYPES] }, status: "proposed" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: PROPOSAL_EDGE,
  });
  if (!edges.length) return [];
  const [ends, waiting] = await Promise.all([mergeEndRows(userId, edges.flatMap((e) => [e.fromId, e.toId])), mergeWaitingOf(userId, edges)]);
  return edges.flatMap((e): Proposal[] => {
    const from = ends.get(e.fromId), to = ends.get(e.toId), w = waiting.get(e.id);
    if (!from || !to) return [];
    const { target, source } = orderEnds(from, to);
    return [{ edge: e, target, source, waiting: w === undefined ? "build" : w }];
  });
}

/** A fact as the merge compares it (`concept-graph.ts › MergeFact`) and whether it counts. */
const MERGE_FACT = {
  id: true, conceptId: true, setId: true, revFrom: true, type: true, facet: true, value: true, text: true, anchor: true,
  status: true, match: true, framed: true, risk: true,
} as const;
type MergeFactRow = Prisma.ConceptFactGetPayload<{ select: typeof MERGE_FACT }>;
const teachable = (f: MergeFactRow): boolean => isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });
const mergeFact = (f: MergeFactRow): MergeFact => ({ id: f.id, type: f.type, facet: f.facet, value: f.value, text: f.text, anchor: f.anchor });

/**
 * „+{k} neue Fakten aus VL {m}“ per offerable proposal (edge id → k): the source's teachable facts, list members
 * included, minus its loose ones (`setId` null) that repeat a loose teachable fact of the target's current card
 * (`revFrom` ≤ its `cardRev`) by `concept-graph.ts › codeDuplicates` — what the merge compares (the Reviser may still
 * refine or flag one; the count is code's).
 */
async function newFactCounts(userId: string, offerable: readonly Proposal[]): Promise<Map<string, number>> {
  const ids = [...new Set(offerable.flatMap((p) => [p.target.id, p.source.id]))];
  if (!ids.length) return new Map();
  const facts = (await prisma.conceptFact.findMany({ where: { userId, conceptId: { in: ids }, status: { in: TEACHABLE_STATES } }, select: MERGE_FACT })).filter(teachable);
  return new Map(offerable.map((p) => {
    const target = facts.filter((f) => f.conceptId === p.target.id && f.setId === null && f.revFrom <= p.target.cardRev).map(mergeFact);
    const incoming = facts.filter((f) => f.conceptId === p.source.id);
    const repeats = codeDuplicates(target, incoming.filter((f) => f.setId === null).map(mergeFact)).length;
    return [p.edge.id, incoming.length - repeats];
  }));
}

// §2 the module graph

const EDGE = {
  id: true, fromId: true, toId: true, type: true, basis: true, status: true, feature: true, prediction: true, why: true, factIds: true, createdAt: true,
} as const;
type EdgeRow = Prisma.ConceptEdgeGetPayload<{ select: typeof EDGE }>;

/** A stored edge as the graph lists it: an accepted SAME_AS/EXTENDS is „merging“ (its merge has not applied), a proposed
 *  edge of another type „proposed“ (unconfirmed), an active one plain; anything else — a proposal (listed apart), his
 *  decisions rejected and removed, an applied merge — is no edge row (null). */
function listedState(e: EdgeRow): "merging" | "proposed" | "active" | null {
  if (e.status === "active") return "active";
  if (e.status === "proposed") return isMergeType(e.type) ? null : "proposed";
  return e.status === "accepted" && isMergeType(e.type) ? "merging" : null;
}

/** The line under an edge: a rival theory's divergent prediction, else the distinguishing feature, else the why. */
const noteOf = (e: EdgeRow): string => (e.type === "RIVAL_OF" && e.prediction) || e.feature || e.why;

/**
 * GET /api/concepts/graph?module=<code> (book §6.7 „ConceptGraph“): the module of his with this code, or null when no
 * unmerged concept of his carries it.
 * - edges: his edges with an end in the module (`fromModule` or `toModule`), both ends unmerged — active ones, proposed
 *   ones of the other types (`state` "proposed") and accepted SAME_AS/EXTENDS whose merge has not applied (`state`
 *   "merging"); never a rejected, removed or applied one. At most `GRAPH_EDGES_MAX`, by `EDGE_PRIORITY`, then the oldest.
 *   `basis` "source" for a slide's or a builder's edge, else "reasoning"; `source` = the first cited fact's slide (null
 *   when it cites none, or that fact is gone).
 * - proposals: every proposed SAME_AS/EXTENDS edge with an end in the module — the set the module card's badge counts
 *   (`concept-graph-store.ts › proposedMergeCount`) —, oldest first; `a` the target, `b` the source, `note` its why,
 *   `newFacts` for an offerable one (else 0), `waiting` for one that is not; `conflicts` stay empty (the Reviser decides).
 */
export async function fetchModuleGraph(userId: string, moduleCode: string): Promise<ModuleGraphView | null> {
  const known = await prisma.concept.findFirst({ where: { userId, moduleCode, mergedIntoId: null }, select: { id: true } });
  if (!known) return null;
  const touches: Prisma.ConceptEdgeWhereInput = { OR: [{ fromModule: moduleCode }, { toModule: moduleCode }] };
  const [stored, proposals] = await Promise.all([
    prisma.conceptEdge.findMany({ where: { ...touches, userId, status: { in: LISTED_STATES } }, select: EDGE }),
    proposalsOf(userId, touches),
  ]);
  const shown = stored.filter((e) => listedState(e) !== null);
  const ends = await mergeEndRows(userId, shown.flatMap((e) => [e.fromId, e.toId]));
  const unmerged = (id: string) => ends.get(id)?.mergedIntoId === null;
  const listed = shown.filter((e) => unmerged(e.fromId) && unmerged(e.toId))
    .sort((a, b) => priorityOf(a.type) - priorityOf(b.type) || a.createdAt.getTime() - b.createdAt.getTime() || cmp(a.id, b.id))
    .slice(0, GRAPH_EDGES_MAX);
  const cited = new Map(listed.flatMap((e) => { const first = idsOf(e.factIds)[0]; return first ? [[e.id, first] as const] : []; }));
  const lectures = await lectureInfo(userId, [...listed.flatMap((e) => [e.fromId, e.toId]).map((id) => ends.get(id)?.lectureId ?? ""),
    ...proposals.flatMap((p) => [p.target.lectureId, p.source.lectureId])]);
  const [sources, fresh] = await Promise.all([factSources(userId, [...cited.values()], lectures), newFactCounts(userId, proposals.filter((p) => p.waiting === null))]);
  const sourceOf = (id: string): SourceRef | null => { const f = cited.get(id); return (f && sources.get(f)) || null; };

  const edges = listed.map((e): EdgeView => {
    const state = listedState(e);
    return {
      id: e.id, type: e.type as EdgeType, from: nodeRef(lectures, ends.get(e.fromId) as MergeEndRow), to: nodeRef(lectures, ends.get(e.toId) as MergeEndRow),
      note: noteOf(e), basis: e.basis === "source" || e.basis === "builder" ? "source" : "reasoning", source: sourceOf(e.id),
      ...(state === "merging" || state === "proposed" ? { state } : {}),
    };
  });
  const views = proposals.map((p): MergeProposalView => ({
    id: p.edge.id, kind: p.edge.type === "EXTENDS" ? "extends" : "same_as", a: nodeRef(lectures, p.target), b: nodeRef(lectures, p.source), note: p.edge.why,
    newFacts: fresh.get(p.edge.id) ?? 0, conflicts: [], ...(p.waiting ? { waiting: p.waiting } : {}),
  }));
  return { moduleCode, edges, proposals: views };
}

// §3 the day's merge lines

/**
 * The day view's merge lines (book §6.6 item 5, D49): his proposals he can merge now (`› mergeWaitingOf` null), oldest
 * first, at most `MERGE_TAPS_MAX`; `more` = the offerable ones beyond them, `moreKey` the module key (`semester|subjectMain`,
 * the target's) of the module „+{k} weitere in der Bibliothek“ opens: the one they all share (P15 review SPEC-01), across
 * several modules the first of them in the library's card order (semester, then subject — `concept-library-queries.ts ›
 * fetchLibrarySummary`'s sort), so the line always lands on a module's „Zusammenhänge“, read or not (P15 review r2
 * review: COR-02, SEC-01, RQ-02); "" only with none beyond. `a`/`lectureA` name the target (the older end) and its „VL n“,
 * `b`/`lectureB` the source and its „VL m“; `moduleCode`, `moduleKey` and `moduleName` the target's module.
 */
export async function mergeTapViews(userId: string): Promise<{ merges: MergeTapView[]; more: number; moreKey: string }> {
  const offerable = (await proposalsOf(userId, {})).filter((p) => p.waiting === null);
  if (!offerable.length) return { merges: [], more: 0, moreKey: "" };
  const keyOf = (p: Proposal) => `${p.target.semester}|${p.target.subjectMain}`;
  const shown = offerable.slice(0, MERGE_TAPS_MAX);
  const [first] = offerable.slice(MERGE_TAPS_MAX).map((p) => p.target)
    .sort((a, b) => a.semester - b.semester || a.subjectMain.localeCompare(b.subjectMain));
  const lectures = await lectureInfo(userId, shown.flatMap((p) => [p.target.lectureId, p.source.lectureId]));
  const merges = shown.map((p): MergeTapView => ({
    proposalId: p.edge.id, a: p.target.name, b: p.source.name, lectureA: lectures.get(p.target.lectureId)?.no ?? 0, lectureB: lectures.get(p.source.lectureId)?.no ?? 0,
    moduleCode: p.target.moduleCode, moduleKey: keyOf(p), moduleName: p.target.subjectMain,
  }));
  return { merges, more: offerable.length - shown.length, moreKey: first ? `${first.semester}|${first.subjectMain}` : "" };
}
