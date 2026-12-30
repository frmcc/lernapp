/**
 * The module graph's store of the Konzept-Lernen team engine (docs/concepts-team.md, book §5.2.5
 * „Linker“, §5.5): the rows the Linker's candidate pick reads (`linkCandidateRows`), what code knows
 * about the nodes and facts of one linker call (`linkEdgeContext`), the one writer of every edge —
 * the Reader's DEPENDS_ON / CONFUSED_WITH and repeat proposals, the builders' contrasts and the
 * Linker's edges (`commitEdges`), a one-sided contrast's second side (`fillContrastSides`) — and
 * the number the merge taps show (`proposedMergeCount`).
 *
 * Row by row, P2002 = already there (D43), never `$transaction` (root rule 5); every query is scoped
 * to the user, so a foreign id reads as absent. SAME_AS and EXTENDS are always stored `proposed`:
 * only his tap merges (O11). A decision he made (accepted, applied, rejected, removed) is never
 * overwritten by a later proposal of the same edge. The pure rules are `concept-graph.ts`.
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import { parseCard } from "@/lib/concepts/concept-card";
import {
  CARD_KINDS, CORE_FACETS, cardKindOfLegacy, isTeachable, moduleCodeOf,
  type AnchorLevel, type CardKind, type EdgeBasis, type EdgeOrigin, type EdgeStatus, type EdgeType, type FactStatus, type FactType,
} from "@/lib/concepts/concept-facts";
import { orientEdge, pickLinkCandidates, type EdgeContext, type EdgeFact, type EdgeNode, type LinkCall, type LinkNode, type LinkPoolNode } from "@/lib/concepts/concept-graph";
import { contrastFeatureOk } from "@/lib/concepts/concept-build-reduce";
import { toRenderedFact } from "@/lib/concepts/concept-typed-card";

// SECTIONS (grep "^// §"):
//   §1 Edge writes · §2 Linker rows · §3 Merge taps

// §1 Edge writes

/** One edge to store, before orientation (a symmetric type is turned smaller id first). */
export interface EdgeWrite {
  fromId: string; toId: string; type: EdgeType; basis: EdgeBasis; origin: EdgeOrigin; status: EdgeStatus;
  feature?: string; prediction?: string; why?: string; factIds?: readonly string[];
  sourceLectureId?: string | null; taskId?: string | null;
}
export interface EdgeCommit {
  /** `edgeKey(from, to, type)` (as stored, oriented) → the edge id, for every edge written or found. */
  ids: Map<string, string>;
  created: number;
  /** Found and given the new edge's evidence (a builder contrast over the Reader's partner edge). */
  updated: number;
  /** Found and left as it was. */
  existing: number;
  skipped: { edge: EdgeWrite; reason: "self" | "unknown_concept" }[];
}

/** An edge's natural key as stored (`ConceptEdge @@unique([fromId, toId, type])`). */
export const edgeKey = (fromId: string, toId: string, type: EdgeType | string): string => `${fromId}|${toId}|${type}`;

/** Statuses that carry his decision: a later proposal never moves them. */
const DECIDED: ReadonlySet<string> = new Set(["accepted", "applied", "rejected", "removed"]);
/** Only his tap merges or extends. */
const TAP_TYPES: ReadonlySet<EdgeType> = new Set<EdgeType>(["SAME_AS", "EXTENDS"]);
/** Origins whose edge carries checked evidence (a cited fact, a FEATURE code checked). */
const EVIDENCED: ReadonlySet<EdgeOrigin> = new Set<EdgeOrigin>(["builder", "linker"]);

const idsOf = (json: string): string[] => {
  try { const v: unknown = JSON.parse(json); return Array.isArray(v) ? v.map(String) : []; } catch { return []; }
};
const asKind = (k: string | null | undefined): CardKind | null => ((CARD_KINDS as readonly string[]).includes(k ?? "") ? (k as CardKind) : null);

/**
 * Stores edges row by row. Symmetric types (CONFUSED_WITH, RIVAL_OF) go smaller id first;
 * SAME_AS/EXTENDS are forced `proposed`; `fromModule`/`toModule` are the ends' module codes. A
 * self-edge or an end that is not his (or gone: a lecture deleted mid-run) is skipped. An edge
 * already stored (P2002) keeps his decision; an undecided one takes the new edge's evidence when
 * that is stronger — cited facts or a FEATURE where it had none, from a builder or the linker —
 * and a proposed non-tap edge becomes active when the new one is. Repeats inside one call count once.
 */
export async function commitEdges(userId: string, edges: readonly EdgeWrite[]): Promise<EdgeCommit> {
  const out: EdgeCommit = { ids: new Map(), created: 0, updated: 0, existing: 0, skipped: [] };
  if (!edges.length) return out;
  const ends = [...new Set(edges.flatMap((e) => [e.fromId, e.toId]))];
  const concepts = await prisma.concept.findMany({ where: { userId, id: { in: ends } }, select: { id: true, moduleCode: true, subjectMain: true } });
  const moduleOf = new Map(concepts.map((c) => [c.id, c.moduleCode || moduleCodeOf(c.subjectMain)]));
  const seen = new Set<string>();
  for (const e of edges) {
    if (e.fromId === e.toId) { out.skipped.push({ edge: e, reason: "self" }); continue; }
    if (!moduleOf.has(e.fromId) || !moduleOf.has(e.toId)) { out.skipped.push({ edge: e, reason: "unknown_concept" }); continue; }
    const { fromId, toId } = orientEdge(e.type, e.fromId, e.toId);
    const key = edgeKey(fromId, toId, e.type);
    if (seen.has(key)) continue;
    seen.add(key);
    const status: EdgeStatus = TAP_TYPES.has(e.type) ? "proposed" : e.status;
    const factIds = [...new Set(e.factIds ?? [])];
    const data = {
      userId, fromId, toId, type: e.type, basis: e.basis, origin: e.origin, status,
      feature: e.feature ?? "", prediction: e.prediction ?? "", why: e.why ?? "", factIds: JSON.stringify(factIds),
      fromModule: moduleOf.get(fromId) as string, toModule: moduleOf.get(toId) as string,
      sourceLectureId: e.sourceLectureId ?? null, taskId: e.taskId ?? null,
    };
    try {
      const row = await prisma.conceptEdge.create({ data, select: { id: true } });
      out.ids.set(key, row.id);
      out.created++;
      continue;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
    const old = await prisma.conceptEdge.findFirst({ where: { userId, fromId, toId, type: e.type } });
    if (!old) continue;   // gone between the two statements (a concept deleted)
    out.ids.set(key, old.id);
    const oldFacts = idsOf(old.factIds);
    const stronger = EVIDENCED.has(e.origin) && ((factIds.length > 0 && oldFacts.length === 0) || (!!data.feature && !old.feature));
    const activate = !TAP_TYPES.has(e.type) && old.status === "proposed" && status === "active";
    if (DECIDED.has(old.status) || (!stronger && !activate)) { out.existing++; continue; }
    await prisma.conceptEdge.updateMany({
      where: { id: old.id, userId, status: old.status },
      data: {
        ...(stronger ? {
          basis: e.basis, origin: e.origin, factIds: data.factIds, taskId: data.taskId,
          ...(data.feature ? { feature: data.feature } : {}), ...(data.prediction ? { prediction: data.prediction } : {}), ...(data.why ? { why: data.why } : {}),
        } : {}),
        ...(activate ? { status: "active" } : {}),
      },
    });
    out.updated++;
  }
  return out;
}

/** Facts a card may list (the contrast fill takes teachable ones among them). */
const CARD_FACT: FactStatus[] = ["anchored", "verified", "figure_pending", "unverified", "conflicted", "suspended"];
/** Core facts a one-sided contrast takes from the side that lacked them (book §5.2.3). */
const CONTRAST_FILL_MAX = 3;

/**
 * A builder contrast whose FACTS_B were „-“ cites one side only. Once the other side's unit is
 * complete (the unit `conceptId` committing its card now, or a partner already built), code adds
 * up to 3 of that side's teachable core-facet facts and re-checks FEATURE against every cited fact
 * (`contrastFeatureOk`); a FEATURE that no longer holds is blanked and the edge stays a reasoning
 * partner (book §5.2.3 „Contrasts“). Called by `concept-fact-store.ts › commitCardRevision`.
 */
export async function fillContrastSides(userId: string, conceptId: string): Promise<number> {
  const edges = await prisma.conceptEdge.findMany({
    where: { userId, type: "CONFUSED_WITH", origin: "builder", status: { notIn: ["rejected", "removed"] }, OR: [{ fromId: conceptId }, { toId: conceptId }] },
    select: { id: true, fromId: true, toId: true, feature: true, factIds: true },
  });
  let filled = 0;
  for (const e of edges) {
    const ids = idsOf(e.factIds);
    const cited = ids.length ? await prisma.conceptFact.findMany({ where: { userId, id: { in: ids } }, select: { id: true, conceptId: true, text: true } }) : [];
    const added: { id: string; text: string }[] = [];
    for (const side of [e.fromId, e.toId]) {
      if (cited.some((f) => f.conceptId === side)) continue;
      const unit = await prisma.concept.findFirst({ where: { id: side, userId }, select: { cardKind: true, buildState: true, cardRev: true } });
      if (!unit || (side !== conceptId && unit.cardRev === 0 && unit.buildState !== "built" && unit.buildState !== "empty")) continue;
      const core = await prisma.conceptFact.findMany({
        where: { userId, conceptId: side, muted: false, status: { in: CARD_FACT }, facet: { in: [...CORE_FACETS[asKind(unit.cardKind) ?? "Definition"]] } },
        orderBy: [{ page: "asc" }, { ordinal: "asc" }],
        select: { id: true, text: true, page: true, anchor: true, facet: true, tier: true, status: true, type: true, match: true, framed: true, risk: true },
      });
      added.push(...core.map(toRenderedFact).filter((f) => f.teachable).slice(0, CONTRAST_FILL_MAX));
    }
    if (!added.length) continue;
    const holds = !e.feature || contrastFeatureOk(e.feature, [...cited, ...added].map((f) => f.text));
    await prisma.conceptEdge.updateMany({
      where: { id: e.id, userId },
      data: { factIds: JSON.stringify([...ids, ...added.map((f) => f.id)]), ...(holds ? {} : { feature: "", basis: "reasoning" }) },
    });
    filled++;
  }
  return filled;
}

// §2 Linker rows

const legacyCard = (json: string) => {
  try { return parseCard(json); } catch { return null; }
};
/** A concept's typed KIND, or the ladder word's (`cardKindOfLegacy`) for a ladder concept. */
const kindOfRow = (r: { cardKind: string | null; kind: string; card: string }): CardKind =>
  asKind(r.cardKind) ?? cardKindOfLegacy(r.kind, legacyCard(r.card)?.workedExample ?? "");

/**
 * What `concept-graph.ts › pickLinkCandidates` reads for one lecture: its built, unmerged units
 * (NEW) and every other concept of his (the pool: every lecture, every semester, every module).
 * A definition is the v1 card's — for a team unit the projection of its typed card's core
 * facts (`legacyCardOf`) — so the pool costs one query; module codes fall back to
 * `moduleCodeOf(subjectMain)` for ladder rows not yet filled.
 */
export async function linkCandidateRows(userId: string, lectureId: string): Promise<{ nodes: LinkNode[]; pool: LinkPoolNode[] }> {
  const rows = await prisma.concept.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, name: true, cardKind: true, kind: true, card: true, moduleCode: true, subjectMain: true, kern: true, lectureId: true, mergedIntoId: true, buildState: true },
  });
  const nodes: LinkNode[] = [];
  const pool: LinkPoolNode[] = [];
  for (const r of rows) {
    const kind = kindOfRow(r);
    const moduleCode = r.moduleCode || moduleCodeOf(r.subjectMain);
    const definition = legacyCard(r.card)?.definition ?? "";
    if (r.lectureId === lectureId && r.buildState === "built" && !r.mergedIntoId) nodes.push({ id: r.id, name: r.name, kind, moduleCode, lectureId, definition });
    else pool.push({ id: r.id, name: r.name, kind, moduleCode, kern: r.kern, lectureId: r.lectureId, definition, mergedIntoId: r.mergedIntoId });
  }
  return { nodes, pool };
}

/** A lecture's upload linker calls (`concept-graph.ts › pickLinkCandidates` over `linkCandidateRows`); none for a
 *  lecture without a built unit. */
export async function linkCallsOf(userId: string, lectureId: string): Promise<LinkCall[]> {
  const { nodes, pool } = await linkCandidateRows(userId, lectureId);
  return pickLinkCandidates(nodes, pool);
}

/**
 * What code knows about one linker call for `concept-graph.ts › validateEdges`: its nodes (NEW:
 * name, KIND, module, topic lecture and the text of its teachable facts; a candidate: its
 * definition), its facts (F-keys → id, concept, anchor), his modules' successor chains (from the
 * module profiles) and the edges already stored among the call's nodes. `keyMap` is the call's
 * (N…, C…, F… → row ids); `newIds` its NEW nodes.
 */
export async function linkEdgeContext(userId: string, keyMap: Readonly<Record<string, string>>, newIds: readonly string[]): Promise<EdgeContext> {
  const ids = [...new Set(Object.values(keyMap))];
  const [concepts, facts, profiles] = await Promise.all([
    prisma.concept.findMany({
      where: { userId, id: { in: ids } },
      select: { id: true, name: true, cardKind: true, kind: true, card: true, moduleCode: true, subjectMain: true, lectureId: true },
    }),
    prisma.conceptFact.findMany({
      where: { userId, OR: [{ id: { in: ids } }, { conceptId: { in: [...newIds] } }] },
      select: { id: true, conceptId: true, anchor: true, text: true, status: true, type: true, match: true, framed: true, risk: true, muted: true },
    }),
    prisma.conceptModuleProfile.findMany({ where: { userId, successorCode: { not: null } }, select: { moduleCode: true, successorCode: true } }),
  ]);
  const isNew = new Set(newIds);
  const taught = (f: (typeof facts)[number]) => !f.muted
    && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });
  const nodes = new Map<string, EdgeNode>(concepts.map((c) => [c.id, {
    id: c.id, name: c.name, kind: isNew.has(c.id) ? kindOfRow(c) : asKind(c.cardKind), moduleCode: c.moduleCode || moduleCodeOf(c.subjectMain), lectureId: c.lectureId,
    text: isNew.has(c.id)
      ? facts.filter((f) => f.conceptId === c.id && taught(f)).map((f) => f.text).join("\n")
      : legacyCard(c.card)?.definition ?? "",
  }]));
  const keyed = new Set(ids);
  const factMap = new Map<string, EdgeFact>(facts.filter((f) => keyed.has(f.id)).map((f) => [f.id, { id: f.id, conceptId: f.conceptId, anchor: f.anchor }]));
  // Successor chains: M1 → M7 → M12 gives M1 both later codes.
  const next = new Map(profiles.map((p) => [p.moduleCode, p.successorCode as string]));
  const successors = new Map<string, string[]>();
  for (const code of next.keys()) {
    const chain: string[] = [];
    for (let c = next.get(code); c && !chain.includes(c) && c !== code; c = next.get(c)) chain.push(c);
    successors.set(code, chain);
  }
  const stored = concepts.length ? await prisma.conceptEdge.findMany({
    where: { userId, fromId: { in: concepts.map((c) => c.id) }, toId: { in: concepts.map((c) => c.id) } },
    select: { fromId: true, toId: true, type: true },
  }) : [];
  return {
    keyMap, newIds: isNew, nodes, facts: factMap, successors,
    existing: new Set(stored.map((e) => edgeKey(e.fromId, e.toId, e.type))),
  };
}

// §3 Merge taps

/** Proposed SAME_AS / EXTENDS edges touching a module (either end): the merge taps it waits for. */
export async function proposedMergeCount(userId: string, moduleCode: string): Promise<number> {
  return prisma.conceptEdge.count({
    where: { userId, type: { in: ["SAME_AS", "EXTENDS"] }, status: "proposed", OR: [{ fromModule: moduleCode }, { toModule: moduleCode }] },
  });
}
