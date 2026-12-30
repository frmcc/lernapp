/**
 * The merge store of the Konzept-Lernen team engine (book §5.2.5 „Reviser“, §5.5, D49; P15): when a SAME_AS / EXTENDS
 * proposal can be merged (`mergeWaitingOf`, the one OFFERABLE rule), his taps on it (`acceptMerge`, `rejectMerge`) and
 * on any other edge (`removeEdge`), a merge run's snapshot (`MergeRunInput`, written once into `ConceptRun.input` by
 * `startMergeRun`), what one reviser part sees (`mergeInputs`) and the night's retry (`retryMerges`). The one merge
 * writer is `concept-merge-apply.ts › applyMerge`.
 *
 * Target = the older end (its lecture's createdAt, then its own, then its id), source = the other. A never-rebuilt ladder
 * concept (cardRev 0) waits for its Nachbauen: no merge writes a revision onto it or hides its v1 card. Library code only
 * enqueues (D41): the route kicks the drain. ConceptEdge has no `version`: every edge write is guarded by the status it
 * read; never `$transaction` (root rule 5); every query is scoped to the user, so a foreign id reads as absent; id lists
 * are chunked. Nothing here writes a date or a ladder Concept column (root rule 4).
 */
// SECTIONS (grep "^// §"): §1 Requests and ends · §2 Offerable · §3 The snapshot · §4 Taps · §5 Reviser inputs · §6 Night retry
import { isUniqueViolation, prisma } from "@/lib/db";
import { CARD_KINDS, isTeachable, moduleCodeOf, type AnchorLevel, type CardKind, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import { codeDuplicates, type MergeFact } from "@/lib/concepts/concept-graph";
import { lectureInfo } from "@/lib/concepts/concept-item-views";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { mergeStart, resolveKey, reviseKey, taskKey } from "@/lib/concepts/concept-team-dag";
import { createRun } from "@/lib/concepts/concept-team-runs";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import type { GraphRequest } from "@/lib/concepts/library-views";

// §1 Requests and ends

/** Facts one reviser call sees at most (TARGET block + NEW slice); more split NEW in halves. */
export const MERGE_FACTS_MAX = 60;
/** A NEW half holds at most this many facts; what two halves leave is decided by code (`uncovered`). */
export const MERGE_SLICE_MAX = 30;
/** Merge runs one decision of his gets (the night restarts a failed one once), then the proposal is his again. */
export const MERGE_RUNS_PER_DECISION = 2;
/** Accepted merges the night retries at most (oldest decision first). */
export const MERGE_RETRIES_PER_NIGHT = 4;
/** What POST /api/concepts/graph answers a body of another shape with (400). */
export const GRAPH_SHAPE = 'Expected {action:"merge"|"separate", proposalId} or {action:"remove_edge", edgeId}: a non-empty id of at most 64 characters';

/** The edge types only his tap merges. */
export const MERGE_TYPES: readonly ("SAME_AS" | "EXTENDS")[] = ["SAME_AS", "EXTENDS"];
export const isMergeType = (t: string): t is "SAME_AS" | "EXTENDS" => t === "SAME_AS" || t === "EXTENDS";
/** Ids one query names at most. */
export const ID_CHUNK = 200;
const ID_MAX = 64;
const OPEN_RUN = ["queued", "running", "parked"];
/** A lecture in these states is still being built or imported: its units wait. */
const BUILDING_LECTURE: ReadonlySet<string> = new Set(["building", "facts", "importing"]);
const SETTLED_UNIT: ReadonlySet<string> = new Set(["built", "empty"]);

/** `read` over `ids` (deduplicated, empty ones out) in chunks of `ID_CHUNK`. */
export async function inChunks<T>(ids: readonly string[], read: (chunk: string[]) => Promise<T[]>): Promise<T[]> {
  const all = [...new Set(ids)].filter(Boolean);
  const out: T[] = [];
  for (let i = 0; i < all.length; i += ID_CHUNK) out.push(...(await read(all.slice(i, i + ID_CHUNK))));
  return out;
}

const idOf = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const t = v.trim();
  return t && t.length <= ID_MAX ? t : null;
};

/** POST /api/concepts/graph's body: merge | separate with a proposal (edge) id, remove_edge with an edge id; each a
 *  non-empty string of at most 64 characters (trimmed). Null for anything else — the route's 400 with `GRAPH_SHAPE`. */
export function graphRequestOf(x: unknown): GraphRequest | null {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (o.action === "merge" || o.action === "separate") {
    const id = idOf(o.proposalId);
    return id ? { action: o.action, proposalId: id } : null;
  }
  if (o.action === "remove_edge") {
    const id = idOf(o.edgeId);
    return id ? { action: "remove_edge", edgeId: id } : null;
  }
  return null;
}

/** Why a proposal cannot be merged yet (null = offerable). */
export type MergeWaiting = "build" | "merge";

/** One end of a merge as the rules read it. `moduleCode` as the edges store it (the concept's, else its subject's). */
export interface MergeEndRow {
  id: string; name: string; kind: CardKind | null; kern: boolean; lane: string; lectureId: string; lectureCreatedAt: Date; createdAt: Date;
  semester: number; subjectMain: string; moduleCode: string; mergedIntoId: string | null; cardRev: number; buildState: string; lectureBuildState: string;
}

const END_SELECT = {
  id: true, name: true, cardKind: true, kern: true, lane: true, lectureId: true, createdAt: true, semester: true, subjectMain: true, moduleCode: true,
  mergedIntoId: true, cardRev: true, buildState: true, lecture: { select: { createdAt: true, buildState: true } },
} as const;
const kindOf = (k: string | null): CardKind | null => CARD_KINDS.find((x) => x === k) ?? null;

/** His concepts among `ids` (merged ones included), by id. */
export async function mergeEndRows(userId: string, ids: readonly string[]): Promise<Map<string, MergeEndRow>> {
  const rows = await inChunks(ids, (chunk) => prisma.concept.findMany({ where: { userId, id: { in: chunk } }, select: END_SELECT }));
  return new Map(rows.map((c) => [c.id, {
    id: c.id, name: c.name, kind: kindOf(c.cardKind), kern: c.kern, lane: c.lane, lectureId: c.lectureId, lectureCreatedAt: c.lecture.createdAt,
    createdAt: c.createdAt, semester: c.semester, subjectMain: c.subjectMain, moduleCode: c.moduleCode || moduleCodeOf(c.subjectMain),
    mergedIntoId: c.mergedIntoId, cardRev: c.cardRev, buildState: c.buildState, lectureBuildState: c.lecture.buildState,
  }]));
}

/** Target = the older end (lecture createdAt, then concept createdAt, then id); source = the other. */
export function orderEnds<T extends Pick<MergeEndRow, "id" | "createdAt" | "lectureCreatedAt">>(a: T, b: T): { target: T; source: T } {
  const d = a.lectureCreatedAt.getTime() - b.lectureCreatedAt.getTime() || a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return d <= 0 ? { target: a, source: b } : { target: b, source: a };
}

// §2 Offerable

/**
 * THE OFFERABLE rule (null = he may merge it now): both ends are his, distinct, unmerged, in no other accepted SAME_AS /
 * EXTENDS edge (an edge never counts against itself) — else "merge" —, typed (a CardKind), settled (cardRev ≥ 1,
 * buildState built | empty) and their lectures not building (buildState ∉ building | facts | importing) — else "build".
 * A never-rebuilt ladder concept (cardRev 0) therefore waits for its Nachbauen.
 */
export async function mergeWaitingOf(userId: string, edges: readonly { id: string; fromId: string; toId: string }[]): Promise<Map<string, MergeWaiting | null>> {
  const out = new Map<string, MergeWaiting | null>();
  if (!edges.length) return out;
  const ends = [...new Set(edges.flatMap((e) => [e.fromId, e.toId]))];
  const rows = await mergeEndRows(userId, ends);
  const busy = new Map((await inChunks(ends, (chunk) => prisma.conceptEdge.findMany({
    where: { userId, status: "accepted", type: { in: [...MERGE_TYPES] }, OR: [{ fromId: { in: chunk } }, { toId: { in: chunk } }] },
    select: { id: true, fromId: true, toId: true },
  }))).map((e) => [e.id, e]));
  const settled = (c: MergeEndRow) => c.kind !== null && c.cardRev >= 1 && SETTLED_UNIT.has(c.buildState) && !BUILDING_LECTURE.has(c.lectureBuildState);
  for (const e of edges) {
    const a = rows.get(e.fromId), b = rows.get(e.toId);
    if (!a || !b || a.id === b.id) { out.set(e.id, "build"); continue; }
    const inMerge = (c: MergeEndRow) => !!c.mergedIntoId || [...busy.values()].some((x) => x.id !== e.id && (x.fromId === c.id || x.toId === c.id));
    out.set(e.id, inMerge(a) || inMerge(b) ? "merge" : settled(a) && settled(b) ? null : "build");
  }
  return out;
}

// §3 The snapshot

/** A merge run's `ConceptRun.input`, written once by `startMergeRun` (the M ↔ V contract): the target's facts the
 *  decisions run over (any status when re-read), the NEW slices one reviser part each, and what code decides alone. */
export interface MergeRunInput {
  edgeId: string; targetId: string; sourceId: string; type: "SAME_AS" | "EXTENDS";
  targetFactIds: string[]; parts: string[][]; uncovered: string[];
}

const idList = (v: unknown): string[] | null => (Array.isArray(v) && v.every((s) => typeof s === "string" && s.length > 0) ? [...(v as string[])] : null);

/** A stored snapshot (object or JSON text), read strictly: null for any other shape. */
export function mergeRunInputOf(x: unknown): MergeRunInput | null {
  let v = x;
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { return null; } }
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const [edgeId, targetId, sourceId] = [o.edgeId, o.targetId, o.sourceId].map((s) => (typeof s === "string" && s ? s : null));
  const targetFactIds = idList(o.targetFactIds), uncovered = idList(o.uncovered);
  const parts = Array.isArray(o.parts) && o.parts.length <= 2 ? o.parts.map(idList) : null;
  if (!edgeId || !targetId || !sourceId || targetId === sourceId || typeof o.type !== "string" || !isMergeType(o.type)) return null;
  if (!targetFactIds || !uncovered || !parts || parts.some((p) => !p || !p.length)) return null;
  return { edgeId, targetId, sourceId, type: o.type, targetFactIds, parts: parts as string[][], uncovered };
}

/** NEW in reviser parts (pure): none without incoming facts; one part showing everything when target + incoming ≤
 *  MERGE_FACTS_MAX; else NEW in two halves of ≤ MERGE_SLICE_MAX each (book „NEW halves“), the rest `uncovered`. */
export function planMergeParts(targetCount: number, incomingIds: readonly string[]): { parts: string[][]; uncovered: string[] } {
  const ids = [...incomingIds];
  if (!ids.length) return { parts: [], uncovered: [] };
  if (Math.max(0, targetCount) + ids.length <= MERGE_FACTS_MAX) return { parts: [ids], uncovered: [] };
  const first = Math.min(MERGE_SLICE_MAX, Math.ceil(ids.length / 2));
  const second = Math.min(MERGE_SLICE_MAX, ids.length - first);
  return { parts: [ids.slice(0, first), ids.slice(first, first + second)].filter((p) => p.length), uncovered: ids.slice(first + second) };
}

/** A merge run's start tasks: no part → the code `resolve` alone; one → `concept-team-dag.ts › mergeStart`; two →
 *  both reviser halves, `resolve` after both (a failed half skips it: nothing is applied, the night retries). */
export function mergeTasks(edgeId: string, parts: 0 | 1 | 2): NewTask[] {
  const resolve = (deps: string[]): NewTask => ({
    key: resolveKey(edgeId), role: "resolve", ...(deps.length ? { deps } : {}), priorityClass: PRIORITY_CLASS.upload, input: { mode: "merge", edgeId },
  });
  if (parts === 0) return [resolve([])];
  if (parts === 1) return mergeStart(edgeId);
  const half = (part: 1 | 2): NewTask => ({
    key: part === 1 ? reviseKey(edgeId) : taskKey("rev", edgeId, "h2"), role: "reviser", priorityClass: PRIORITY_CLASS.upload, input: { edgeId, part, parts: 2 },
  });
  return [half(1), half(2), resolve([reviseKey(edgeId), taskKey("rev", edgeId, "h2")])];
}

const TEACH_SELECT = { id: true, status: true, type: true, match: true, framed: true, risk: true } as const;
const FACT_ORDER = [{ page: "asc" as const }, { ordinal: "asc" as const }, { id: "asc" as const }];
const teachable = (f: { status: string; type: string; match: string; framed: boolean; risk: boolean }) =>
  isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });

/** The snapshot: the target's teachable setId-null facts of its current card (revFrom ≤ cardRev) and the source's,
 *  both in (page, ordinal, id) order. A source already merged into the target (a cut apply) → resolve only: its
 *  remaining facts are decided by code against the target's pre-merge facts. */
async function snapshotOf(userId: string, edge: { id: string; type: "SAME_AS" | "EXTENDS" }, target: MergeEndRow, source: MergeEndRow): Promise<MergeRunInput> {
  const read = (conceptId: string, extra: object) => prisma.conceptFact.findMany({ where: { userId, conceptId, setId: null, ...extra }, orderBy: FACT_ORDER, select: TEACH_SELECT });
  const targetFactIds = (await read(target.id, { revFrom: { lte: target.cardRev } })).filter(teachable).map((f) => f.id);
  const incoming = (await read(source.id, {})).filter(teachable).map((f) => f.id);
  const base = { edgeId: edge.id, targetId: target.id, sourceId: source.id, type: edge.type, targetFactIds };
  return source.mergedIntoId === target.id ? { ...base, parts: [], uncovered: incoming } : { ...base, ...planMergeParts(targetFactIds.length, incoming) };
}

/** A merge run `merge:<edgeId>:<n>` with its snapshot and start tasks, in his language; n = 1 + the highest n stored
 *  (P15 review COR-05: housekeeping deletes old runs — a count could name an existing run). Enqueues only. */
async function startMergeRun(userId: string, edge: { id: string; type: "SAME_AS" | "EXTENDS" }, target: MergeEndRow, source: MergeEndRow, now: Date): Promise<string> {
  const snapshot = await snapshotOf(userId, edge, target, source);
  const language = (await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } }))?.language === "english" ? "english" : "german";
  const prefix = `merge:${edge.id}:`;
  const stored = await prisma.conceptRun.findMany({ where: { userId, periodKey: { startsWith: prefix } }, select: { periodKey: true } });
  const n = 1 + stored.reduce((max, r) => Math.max(max, Number.parseInt((r.periodKey ?? "").slice(prefix.length), 10) || 0), 0);
  // The queue's line: „Zusammenführen: Standardabweichung“, or both names when they differ (an EXTENDS).
  const names = source.name === target.name ? target.name : `${source.name} → ${target.name}`;
  const { run } = await createRun({
    userId, kind: "merge", periodKey: `merge:${edge.id}:${n}`, language, label: `${language === "english" ? "Merge" : "Zusammenführen"}: ${names}`,
    subjectMain: target.subjectMain, input: { ...snapshot },
  }, mergeTasks(edge.id, Math.min(2, snapshot.parts.length) as 0 | 1 | 2), now);
  return run.id;
}

// §4 Taps

const EDGE_SELECT = { id: true, fromId: true, toId: true, type: true, status: true, fromModule: true, decidedAt: true } as const;
const readEdge = (userId: string, edgeId: string) => prisma.conceptEdge.findFirst({ where: { id: edgeId, userId }, select: EDGE_SELECT });
type EdgeRow = NonNullable<Awaited<ReturnType<typeof readEdge>>>;

/** The ends of an edge as target and source; null when one is not his. */
async function endsOf(userId: string, edge: EdgeRow): Promise<{ target: MergeEndRow; source: MergeEndRow } | null> {
  const rows = await mergeEndRows(userId, [edge.fromId, edge.toId]);
  const a = rows.get(edge.fromId), b = rows.get(edge.toId);
  return a && b && a.id !== b.id ? orderEnds(a, b) : null;
}

/** A CAS that missed: "missing" when the edge went, "already" when it now stands in one of `done`, else "state". */
async function missed(userId: string, edgeId: string, done: readonly string[]): Promise<"missing" | "already" | "state"> {
  const now = await readEdge(userId, edgeId);
  return !now ? "missing" : done.includes(now.status) ? "already" : "state";
}

/**
 * His „Zusammenführen“: foreign or gone → "missing"; accepted or applied → "already" (no second run); another type, not
 * proposed or not offerable → "state"; else proposed → accepted (decidedAt now) by CAS. Another accepted SAME_AS /
 * EXTENDS on an end after the CAS is a concurrent accept (the offerable check refused older ones): this one goes back
 * to proposed ("state") — both may yield, never both run (P15 review COR-04). Then the merge run (enqueued, never
 * kicked). `moduleCode`: the target's.
 */
export async function acceptMerge(userId: string, edgeId: string, now: Date = new Date()): Promise<{ status: "accepted" | "already" | "state" | "missing"; moduleCode: string | null; enqueued: boolean }> {
  const edge = await readEdge(userId, edgeId);
  if (!edge) return { status: "missing", moduleCode: null, enqueued: false };
  const ends = await endsOf(userId, edge);
  const moduleCode = ends?.target.moduleCode ?? edge.fromModule;
  const answer = (status: "already" | "state" | "missing") => ({ status, moduleCode: status === "missing" ? null : moduleCode, enqueued: false });
  if (!isMergeType(edge.type)) return answer("state");
  if (edge.status === "accepted" || edge.status === "applied") return answer("already");
  if (edge.status !== "proposed" || !ends || (await mergeWaitingOf(userId, [edge])).get(edge.id) != null) return answer("state");
  const cas = await prisma.conceptEdge.updateMany({ where: { id: edge.id, userId, status: "proposed" }, data: { status: "accepted", decidedAt: now } });
  if (!cas.count) return answer(await missed(userId, edge.id, ["accepted", "applied"]));
  const rivals = await prisma.conceptEdge.count({
    where: { userId, id: { not: edge.id }, status: "accepted", type: { in: [...MERGE_TYPES] }, OR: [{ fromId: { in: [edge.fromId, edge.toId] } }, { toId: { in: [edge.fromId, edge.toId] } }] },
  });
  if (rivals) {
    await prisma.conceptEdge.updateMany({ where: { id: edge.id, userId, status: "accepted", decidedAt: now }, data: { status: "proposed", decidedAt: null } });
    return answer("state");
  }
  await startMergeRun(userId, { id: edge.id, type: edge.type }, ends.target, ends.source, now);
  return { status: "accepted", moduleCode, enqueued: true };
}

/** His „Getrennt lassen“ — for good: a proposed SAME_AS / EXTENDS (offerable or waiting) → rejected (decidedAt now), then
 *  the pair (`rejectPair`); rejected → "already" (the pair finished again); accepted, applied or another type → "state".
 *  `moduleCode`: the target's. */
export async function rejectMerge(userId: string, edgeId: string, now: Date = new Date()): Promise<{ status: "rejected" | "already" | "state" | "missing"; moduleCode: string | null }> {
  const edge = await readEdge(userId, edgeId);
  if (!edge) return { status: "missing", moduleCode: null };
  const moduleCode = (await endsOf(userId, edge))?.target.moduleCode ?? edge.fromModule;
  if (!isMergeType(edge.type)) return { status: "state", moduleCode };
  if (edge.status === "rejected") { await rejectPair(userId, edge, now); return { status: "already", moduleCode }; }
  if (edge.status !== "proposed") return { status: "state", moduleCode };
  const cas = await prisma.conceptEdge.updateMany({ where: { id: edge.id, userId, status: "proposed" }, data: { status: "rejected", decidedAt: now } });
  if (cas.count) { await rejectPair(userId, edge, now); return { status: "rejected", moduleCode }; }
  const status = await missed(userId, edge.id, ["rejected"]);
  return { status, moduleCode: status === "missing" ? null : moduleCode };
}

/** „Getrennt lassen“ keeps the PAIR apart (P15 review COR-03): every other SAME_AS / EXTENDS between its concepts, either
 *  direction, stands rejected — a missing one as a rejected row (origin "code"), a proposed one by CAS — so a later linker
 *  finds it stored (`concept-graph.ts › validateEdges`: a repeat; `concept-graph-store.ts › commitEdges` never moves a
 *  decided edge). An accepted or applied one stays. */
async function rejectPair(userId: string, edge: EdgeRow, now: Date): Promise<void> {
  const ends = await mergeEndRows(userId, [edge.fromId, edge.toId]);
  for (const type of MERGE_TYPES) {
    for (const [fromId, toId] of [[edge.fromId, edge.toId], [edge.toId, edge.fromId]]) {
      const from = ends.get(fromId), to = ends.get(toId);
      if (!from || !to || (type === edge.type && fromId === edge.fromId)) continue;
      const data = { userId, fromId, toId, type, basis: "reasoning", origin: "code", status: "rejected", decidedAt: now, fromModule: from.moduleCode, toModule: to.moduleCode };
      try { await prisma.conceptEdge.create({ data }); continue; } catch (err) { if (!isUniqueViolation(err)) throw err; }
      await prisma.conceptEdge.updateMany({ where: { userId, fromId, toId, type, status: "proposed" }, data: { status: "rejected", decidedAt: now } });
    }
  }
}

/** His „Kein Zusammenhang“ on an edge of another type: active | proposed → removed (decidedAt now); removed →
 *  "already"; a SAME_AS / EXTENDS (his merge taps decide those) or any other status → "state". No revision is written.
 *  `moduleCode`: the edge's fromModule. */
export async function removeEdge(userId: string, edgeId: string, now: Date = new Date()): Promise<{ status: "removed" | "already" | "state" | "missing"; moduleCode: string | null }> {
  const edge = await readEdge(userId, edgeId);
  if (!edge) return { status: "missing", moduleCode: null };
  const moduleCode = edge.fromModule;
  if (isMergeType(edge.type)) return { status: "state", moduleCode };
  if (edge.status === "removed") return { status: "already", moduleCode };
  if (edge.status !== "active" && edge.status !== "proposed") return { status: "state", moduleCode };
  const cas = await prisma.conceptEdge.updateMany({ where: { id: edge.id, userId, status: edge.status }, data: { status: "removed", decidedAt: now } });
  if (cas.count) return { status: "removed", moduleCode };
  const status = await missed(userId, edge.id, ["removed"]);
  return { status, moduleCode: status === "missing" ? null : moduleCode };
}

// §5 Reviser inputs

/** A fact of the merge as the reviser and the decisions read it, with the slide it stands on. */
export interface MergeFactRow extends MergeFact { lectureId: string; lectureNo: number; page: number }
export interface MergeEnd { id: string; name: string; kind: CardKind | null; moduleCode: string; lectureId: string; lectureNo: number }
export interface MergeInputs {
  edgeId: string; type: "SAME_AS" | "EXTENDS"; part: 1 | 2; parts: 1 | 2; target: MergeEnd; source: MergeEnd;
  /** The part's TARGET block: every code duplicate's old fact, then facts sharing a facet with the slice, then by page, ≤ 60 − |slice|. */
  targetFacts: MergeFactRow[];
  /** The part's NEW slice, in snapshot order. */
  incoming: MergeFactRow[];
  /** `concept-graph.ts › codeDuplicates` over ALL the snapshot's target facts and the slice. */
  duplicates: { newId: string; oldId: string }[];
}

/** His facts by id (any status, any concept), in the order of `ids`; a deleted one is left out. */
export async function readMergeFacts(userId: string, ids: readonly string[]): Promise<(MergeFact & { lectureId: string; page: number })[]> {
  const rows = await inChunks(ids, (chunk) => prisma.conceptFact.findMany({
    where: { userId, id: { in: chunk } }, select: { id: true, type: true, facet: true, value: true, text: true, anchor: true, lectureId: true, page: true },
  }));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return [...new Set(ids)].flatMap((id) => { const r = byId.get(id); return r ? [r] : []; });
}

/** What reviser part `part` of a merge run sees; null unless the snapshot parses, names that part, its edge is
 *  accepted and both ends exist. Every fact carries its own lecture's „VL n“ (`concept-item-views.ts › lectureInfo`). */
export async function mergeInputs(userId: string, runInput: unknown, part: 1 | 2): Promise<MergeInputs | null> {
  const snap = mergeRunInputOf(runInput);
  const slice = snap?.parts[part - 1];
  if (!snap || !slice) return null;
  const edge = await prisma.conceptEdge.findFirst({ where: { id: snap.edgeId, userId }, select: { status: true } });
  if (edge?.status !== "accepted") return null;
  const ends = await mergeEndRows(userId, [snap.targetId, snap.sourceId]);
  const target = ends.get(snap.targetId), source = ends.get(snap.sourceId);
  if (!target || !source) return null;
  const all = await readMergeFacts(userId, snap.targetFactIds);
  const incoming = await readMergeFacts(userId, slice);
  const duplicates = codeDuplicates(all, incoming);
  const olds = new Set(duplicates.map((d) => d.oldId)), facets = new Set(incoming.map((f) => f.facet));
  const block = [...all.filter((f) => olds.has(f.id)), ...all.filter((f) => !olds.has(f.id) && facets.has(f.facet)), ...all.filter((f) => !olds.has(f.id) && !facets.has(f.facet))]
    .slice(0, Math.max(0, MERGE_FACTS_MAX - incoming.length));
  const info = await lectureInfo(userId, [...block, ...incoming].map((f) => f.lectureId).concat([target.lectureId, source.lectureId]));
  const no = (lectureId: string) => info.get(lectureId)?.no ?? 0;
  const row = (f: (typeof all)[number]): MergeFactRow => ({ ...f, lectureNo: no(f.lectureId) });
  const end = (c: MergeEndRow): MergeEnd => ({ id: c.id, name: c.name, kind: c.kind, moduleCode: c.moduleCode, lectureId: c.lectureId, lectureNo: no(c.lectureId) });
  return {
    edgeId: snap.edgeId, type: snap.type, part, parts: snap.parts.length === 2 ? 2 : 1, target: end(target), source: end(source),
    targetFacts: block.map(row), incoming: incoming.map(row), duplicates,
  };
}

// §6 Night retry

/**
 * The night's merge retry (plan_night): his accepted SAME_AS / EXTENDS edges, oldest decision first, at most
 * MERGE_RETRIES_PER_NIGHT acted on. An open run → nothing; the source already merged into the target (a cut apply) →
 * a resolve-only run („resumed“); ends no longer offerable, or MERGE_RUNS_PER_DECISION runs since his decision →
 * proposed again (decidedAt null, „reopened“); else a fresh run („restarted“). Enqueues only.
 */
export async function retryMerges(userId: string, now: Date = new Date()): Promise<{ restarted: number; resumed: number; reopened: number }> {
  const out = { restarted: 0, resumed: 0, reopened: 0 };
  const edges = await prisma.conceptEdge.findMany({
    where: { userId, status: "accepted", type: { in: [...MERGE_TYPES] } }, orderBy: [{ decidedAt: "asc" }, { id: "asc" }], select: EDGE_SELECT,
  });
  for (const edge of edges) {
    if (out.restarted + out.resumed + out.reopened >= MERGE_RETRIES_PER_NIGHT) break;
    const runs = await prisma.conceptRun.findMany({ where: { userId, periodKey: { startsWith: `merge:${edge.id}:` } }, select: { status: true, createdAt: true } });
    if (runs.some((r) => OPEN_RUN.includes(r.status)) || !isMergeType(edge.type)) continue;
    const ends = await endsOf(userId, edge);
    if (!ends) continue;
    const { target, source } = ends;
    const reopen = async () => {
      const cas = await prisma.conceptEdge.updateMany({ where: { id: edge.id, userId, status: "accepted" }, data: { status: "proposed", decidedAt: null } });
      out.reopened += cas.count;
    };
    if (source.mergedIntoId === target.id) {
      await startMergeRun(userId, { id: edge.id, type: edge.type }, target, source, now);
      out.resumed++;
    } else if ((await mergeWaitingOf(userId, [edge])).get(edge.id) != null) await reopen();
    else if (runs.filter((r) => !edge.decidedAt || r.createdAt.getTime() >= edge.decidedAt.getTime()).length < MERGE_RUNS_PER_DECISION) {
      await startMergeRun(userId, { id: edge.id, type: edge.type }, target, source, now);
      out.restarted++;
    } else await reopen();
  }
  return out;
}
