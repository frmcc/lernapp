/**
 * The module graph's pure rules (docs/concepts-team.md): which concepts the Linker sees as
 * candidates for a lecture's new units, which of its EDGE blocks code keeps (and as what
 * status), how a symmetric edge is stored, and the Reviser's merge decisions — code decides
 * what is new and what repeats, the model only refines, flags a conflict or tells a code
 * duplicate apart.
 *
 * Pure: no I/O. The stores (`concept-graph-store.ts`, `concept-merge-store.ts`) read the rows
 * and write what these functions decide, row by row.
 */
import { EDGE_TYPES, type CardKind, type EdgeBasis, type EdgeStatus, type EdgeType } from "@/lib/concepts/concept-facts";
import { contentTokens, normalizeDe, skeletonOf, trigramSimilarity } from "@/lib/concepts/concept-normalize";

// SECTIONS (grep "^// §"):
//   §1 Tokens and edge shapes · §2 Link candidates · §3 Edge validation · §4 Merge decisions

// §1 Tokens and edge shapes

/** Candidates one linker call sees at most; more split the call in two by KIND family. */
export const LINK_CANDIDATES_MAX = 200;
/** Method/Procedure nodes of any module (the methods lens) and same-KIND nodes of other modules. */
export const LINK_METHODS_MAX = 40;
export const LINK_SAME_KIND_MAX = 40;
/** Token Jaccard a same-KIND node of another module needs to be a candidate. */
export const LINK_SAME_KIND_MIN = 0.15;
/** Edges per new node ({EDGES_PER_NODE} of the linker prompt). */
export const EDGES_PER_NODE = 8;
/** A candidate's definition line is cut to this many characters. */
export const LINK_DEFINITION_CHARS = 140;

/** Stored smaller id first; the rest keep their direction. */
export const SYMMETRIC_EDGE_TYPES: ReadonlySet<EdgeType> = new Set<EdgeType>(["CONFUSED_WITH", "RIVAL_OF"]);
/** Which edge wins a node's last slot (first = most valuable). */
export const EDGE_PRIORITY: readonly EdgeType[] = [
  "SAME_AS", "CONFUSED_WITH", "RIVAL_OF", "EVIDENCE_FOR", "EVIDENCE_AGAINST", "DEPENDS_ON", "EXTENDS", "USES_METHOD", "EXPLAINS",
];
/** Words a FEATURE or PREDICTION may add to its sources' own words, normalised: während,
 *  dagegen, im Unterschied zu, hingegen, aber, nicht, sondern; whereas, unlike, but, not. */
export const FEATURE_CONNECTIVES: ReadonlySet<string> = new Set([
  "waehrend", "dagegen", "im", "unterschied", "zu", "hingegen", "aber", "nicht", "sondern",
  "whereas", "unlike", "but", "not",
]);

/** The content words of a raw text: normalised once, stop words and 1-character tokens out. */
export function wordSet(text: string): Set<string> {
  return new Set(contentTokens(normalizeDe(text)).filter((t) => t.length > 1));
}

function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  return inter / (a.size + b.size - inter);
}

/**
 * True when every content token of `text` is one of `allowed` or a connective: a FEATURE or
 * PREDICTION that uses only its sources' words ("" passes — nothing to check). Tokens compare
 * after `normalizeDe`, so inflection is the caller's `allowed` set's business.
 */
export function wordsCovered(text: string, allowed: ReadonlySet<string>): boolean {
  for (const t of wordSet(text)) if (!allowed.has(t) && !FEATURE_CONNECTIVES.has(t)) return false;
  return true;
}

/** An edge as stored: a symmetric type goes smaller id first. */
export function orientEdge(type: EdgeType, fromId: string, toId: string): { fromId: string; toId: string } {
  return SYMMETRIC_EDGE_TYPES.has(type) && toId < fromId ? { fromId: toId, toId: fromId } : { fromId, toId };
}

/** KINDs that may be SAME_AS / EXTENDS each other: equal, or Construct ↔ Definition. */
export function kindsCompatible(a: CardKind | null, b: CardKind | null): boolean {
  if (!a || !b) return true;   // a ladder concept without a typed KIND: the model's word stands
  if (a === b) return true;
  const pair = new Set([a, b]);
  return pair.has("Construct") && pair.has("Definition");
}

// §2 Link candidates

/** A lecture's built unit as the linker's NEW block shows it. */
export interface LinkNode { id: string; name: string; kind: CardKind; moduleCode: string; lectureId: string; definition: string }
/** Any concept of his that could be linked (every lecture, every semester). */
export interface LinkPoolNode {
  id: string; name: string; kind: CardKind | null; moduleCode: string; kern: boolean; lectureId: string;
  /** The typed card's definition/core text or the legacy card's definition. */
  definition: string; mergedIntoId: string | null;
}
export interface LinkCandidate extends LinkPoolNode { reason: "module" | "methods" | "kind" }
/** One linker call: the new nodes it links and the candidates it sees. */
export interface LinkCall { nodeIds: string[]; candidates: LinkCandidate[] }

/** The KIND families a lecture's linker call splits into when its candidates overflow. */
const EMPIRICAL_KINDS: ReadonlySet<CardKind> = new Set<CardKind>(["Study", "Theory", "Method", "Procedure"]);

/** A candidate's definition line for the prompt: whitespace collapsed, ≤ 140 chars. */
export function candidateDefinition(text: string): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length <= LINK_DEFINITION_CHARS ? t : `${t.slice(0, LINK_DEFINITION_CHARS - 1).trimEnd()}…`;
}

function pickFor(nodes: readonly LinkNode[], pool: readonly LinkPoolNode[]): LinkCandidate[] {
  const newIds = new Set(nodes.map((n) => n.id));
  const modules = new Set(nodes.map((n) => n.moduleCode));
  const kinds = new Set(nodes.map((n) => n.kind));
  const nodeTokens = wordSet(nodes.map((n) => `${n.name} ${n.definition}`).join(" "));
  const tokensByKind = new Map<CardKind, Set<string>>();
  for (const n of nodes) {
    const set = tokensByKind.get(n.kind) ?? new Set<string>();
    for (const t of wordSet(`${n.name} ${n.definition}`)) set.add(t);
    tokensByKind.set(n.kind, set);
  }
  const live = pool.filter((c) => !c.mergedIntoId && !newIds.has(c.id));
  const overlap = new Map(live.map((c) => [c.id, jaccard(wordSet(`${c.name} ${c.definition}`), nodeTokens)]));
  const byOverlap = (a: LinkPoolNode, b: LinkPoolNode) => (overlap.get(b.id) ?? 0) - (overlap.get(a.id) ?? 0) || a.name.localeCompare(b.name);

  const sameModule = live.filter((c) => modules.has(c.moduleCode))
    .sort((a, b) => Number(b.kern) - Number(a.kern) || byOverlap(a, b));
  const taken = new Set(sameModule.map((c) => c.id));
  const methods = live.filter((c) => !taken.has(c.id) && (c.kind === "Method" || c.kind === "Procedure"))
    .sort(byOverlap).slice(0, LINK_METHODS_MAX);
  for (const c of methods) taken.add(c.id);
  const sameKind = live
    .filter((c) => !taken.has(c.id) && c.kind !== null && kinds.has(c.kind))
    .map((c) => ({ c, score: jaccard(wordSet(`${c.name} ${c.definition}`), tokensByKind.get(c.kind as CardKind) ?? new Set()) }))
    .filter((x) => x.score >= LINK_SAME_KIND_MIN)
    .sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name))
    .slice(0, LINK_SAME_KIND_MAX)
    .map((x) => x.c);
  return [
    ...sameModule.map((c) => ({ ...c, definition: candidateDefinition(c.definition), reason: "module" as const })),
    ...methods.map((c) => ({ ...c, definition: candidateDefinition(c.definition), reason: "methods" as const })),
    ...sameKind.map((c) => ({ ...c, definition: candidateDefinition(c.definition), reason: "kind" as const })),
  ];
}

/**
 * The linker calls for one lecture's built units. CANDIDATES = every non-merged concept of the
 * same module across all lectures and semesters (Kern first, then token overlap with the new
 * units), then ≤ 40 Method/Procedure nodes of any module (the methods lens), then ≤ 40 same-KIND
 * nodes of other modules with token Jaccard ≥ 0.15. At most 200 per call: more split the new
 * units into two calls by KIND family (Study/Theory/Method/Procedure vs the rest), each with
 * its own candidates, cut to 200 in that order. No new units → no call.
 */
export function pickLinkCandidates(nodes: readonly LinkNode[], pool: readonly LinkPoolNode[]): LinkCall[] {
  if (!nodes.length) return [];
  const all = pickFor(nodes, pool);
  if (all.length <= LINK_CANDIDATES_MAX) return [{ nodeIds: nodes.map((n) => n.id), candidates: all }];
  const groups = [nodes.filter((n) => EMPIRICAL_KINDS.has(n.kind)), nodes.filter((n) => !EMPIRICAL_KINDS.has(n.kind))].filter((g) => g.length);
  return groups.map((g) => ({ nodeIds: g.map((n) => n.id), candidates: pickFor(g, pool).slice(0, LINK_CANDIDATES_MAX) }));
}

// §3 Edge validation

/** One EDGE block as the parser reads it (ids are the call's local keys). */
export interface LinkerEdgeReply { from: string; to: string; type: string; basis: string; feature: string; prediction: string; facts: string[]; why: string }
/** What code knows about a node of the call. */
export interface EdgeNode {
  id: string; name: string; kind: CardKind | null; moduleCode: string;
  /** The topic lecture of a NEW node (NEW ↔ NEW only across topics); a candidate's lecture. */
  lectureId: string;
  /** Its facts (NEW) or definition words (candidate): FEATURE/PREDICTION may use only these. */
  text: string;
}
export interface EdgeFact { id: string; conceptId: string; anchor: string }
export interface EdgeContext {
  /** Call-local key (N1, C7, F3) → row id. */
  keyMap: Readonly<Record<string, string>>;
  newIds: ReadonlySet<string>;
  nodes: ReadonlyMap<string, EdgeNode>;
  facts: ReadonlyMap<string, EdgeFact>;
  /** Module code → the codes of its successor chain (the profile's), for SAME_AS/EXTENDS. */
  successors?: ReadonlyMap<string, readonly string[]>;
  /** "from|to|type" of edges already stored: never proposed twice. */
  existing?: ReadonlySet<string>;
}
export interface EdgeDraft {
  fromId: string; toId: string; type: EdgeType; basis: EdgeBasis; feature: string; prediction: string; why: string;
  factIds: string[]; fromModule: string; toModule: string; status: EdgeStatus; origin: "linker";
}
export interface EdgeValidation { edges: EdgeDraft[]; dropped: { edge: LinkerEdgeReply; reason: string }[] }

const edgeTypeOf = (raw: string): EdgeType | null => {
  const t = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  return (EDGE_TYPES as readonly string[]).includes(t) ? (t as EdgeType) : null;
};
/** A field's text; „-“ (the model's "nothing") reads as empty. */
const none = (v: string): string => { const t = (v ?? "").trim(); return t === "-" || t === "—" ? "" : t; };
const resolve = (key: string, map: Readonly<Record<string, string>>): string | null => {
  const k = key.trim();
  return map[k] ?? map[k.toUpperCase()] ?? null;
};

function sameModuleChain(a: string, b: string, successors: ReadonlyMap<string, readonly string[]> | undefined): boolean {
  if (a === b) return true;
  return !!successors && ((successors.get(a) ?? []).includes(b) || (successors.get(b) ?? []).includes(a));
}

/**
 * The linker's EDGE blocks code keeps. Dropped: unknown ids or type, self-edges, FROM not new
 * (a symmetric type is turned round instead), NEW ↔ NEW inside one topic, SAME_AS/EXTENDS
 * across modules (outside the successor chain) or between incompatible KINDs, repeats and
 * edges already stored. BASIS is "source" only when a cited fact belongs to FROM or TO and its
 * anchor names the other node, else "reasoning"; a FEATURE/PREDICTION with words from neither
 * node is blanked. At most 8 edges per new node, by EDGE_PRIORITY. Status: SAME_AS/EXTENDS
 * proposed (his tap), EXPLAINS/EVIDENCE_* on reasoning proposed (the weekly tap), else active.
 */
export function validateEdges(replies: readonly LinkerEdgeReply[], ctx: EdgeContext): EdgeValidation {
  const dropped: EdgeValidation["dropped"] = [];
  const kept: { e: EdgeDraft; src: LinkerEdgeReply }[] = [];
  const seen = new Set<string>();
  for (const edge of replies) {
    const drop = (reason: string) => { dropped.push({ edge, reason }); };
    const type = edgeTypeOf(edge.type);
    if (!type) { drop("type"); continue; }
    let fromId = resolve(edge.from, ctx.keyMap);
    let toId = resolve(edge.to, ctx.keyMap);
    if (!fromId || !toId || !ctx.nodes.has(fromId) || !ctx.nodes.has(toId)) { drop("unknown_id"); continue; }
    if (fromId === toId) { drop("self"); continue; }
    if (!ctx.newIds.has(fromId)) {
      if (SYMMETRIC_EDGE_TYPES.has(type) && ctx.newIds.has(toId)) [fromId, toId] = [toId, fromId];
      else { drop("from_not_new"); continue; }
    }
    const from = ctx.nodes.get(fromId) as EdgeNode;
    const to = ctx.nodes.get(toId) as EdgeNode;
    if (ctx.newIds.has(toId) && from.lectureId === to.lectureId) { drop("same_topic"); continue; }
    if (type === "SAME_AS" || type === "EXTENDS") {
      if (!sameModuleChain(from.moduleCode, to.moduleCode, ctx.successors)) { drop("module"); continue; }
      if (!kindsCompatible(from.kind, to.kind)) { drop("kind"); continue; }
    }
    const oriented = orientEdge(type, fromId, toId);
    const k = `${oriented.fromId}|${oriented.toId}|${type}`;
    if (seen.has(k) || ctx.existing?.has(k)) { drop("repeat"); continue; }
    seen.add(k);

    const factIds = [...new Set(edge.facts.map((f) => resolve(f, ctx.keyMap)).filter((id): id is string => !!id && ctx.facts.has(id)))];
    const basis: EdgeBasis = factIds.some((id) => {
      const f = ctx.facts.get(id) as EdgeFact;
      const other = f.conceptId === fromId ? to : f.conceptId === toId ? from : null;
      if (!other) return false;
      const anchor = wordSet(f.anchor);
      return [...wordSet(other.name)].some((t) => t.length >= 3 && anchor.has(t));
    }) ? "source" : "reasoning";
    const allowed = new Set([...wordSet(from.text), ...wordSet(from.name), ...wordSet(to.text), ...wordSet(to.name)]);
    const feature = wordsCovered(none(edge.feature), allowed) ? none(edge.feature) : "";
    const prediction = wordsCovered(none(edge.prediction), allowed) ? none(edge.prediction) : "";
    const status: EdgeStatus = type === "SAME_AS" || type === "EXTENDS" ? "proposed"
      : (type === "EXPLAINS" || type === "EVIDENCE_FOR" || type === "EVIDENCE_AGAINST") && basis === "reasoning" ? "proposed"
      : "active";
    kept.push({
      src: edge,
      e: {
        ...oriented, type, basis, feature, prediction, why: none(edge.why), factIds,
        fromModule: ctx.nodes.get(oriented.fromId)?.moduleCode ?? "", toModule: ctx.nodes.get(oriented.toId)?.moduleCode ?? "", status, origin: "linker",
      },
    });
  }
  // ≤ EDGES_PER_NODE per new node, the most valuable types first (reply order on a tie).
  const rank = (t: EdgeType) => EDGE_PRIORITY.indexOf(t);
  const ordered = kept.map((k, i) => ({ ...k, i })).sort((a, b) => rank(a.e.type) - rank(b.e.type) || a.i - b.i);
  const count = new Map<string, number>();
  const edges: EdgeDraft[] = [];
  for (const { e, src } of ordered) {
    const ends = [e.fromId, e.toId].filter((id) => ctx.newIds.has(id));
    if (ends.some((id) => (count.get(id) ?? 0) >= EDGES_PER_NODE)) { dropped.push({ edge: src, reason: "node_full" }); continue; }
    for (const id of ends) count.set(id, (count.get(id) ?? 0) + 1);
    edges.push(e);
  }
  return { edges, dropped };
}

// §4 Merge decisions

/** A fact on either side of a merge (TARGET's current revision = E#, the later unit's = F#). */
export interface MergeFact { id: string; type: string; facet: string; value: string; text: string; anchor: string }
/** The Reviser's blocks as parsed (keys are the call's local E#/F#). */
export interface ReviserReply {
  refine: { newKey: string; oldKey: string; note: string }[];
  conflict: { newKey: string; oldKey: string; note: string }[];
  distinct: { newKey: string; oldKey: string; difference: string }[];
}
/** What happens to one incoming fact. `otherId` = the target fact it duplicates, refines or
 *  conflicts with. */
export interface MergeDecision { factId: string; action: "add" | "duplicate" | "refine" | "conflict"; otherId: string | null; note: string }
export interface MergePlan {
  decisions: MergeDecision[];
  /** Target facts a REFINE retires. */
  retire: { factId: string; refinedBy: string }[];
  /** Target facts a CONFLICT marks conflicted (the incoming side is in `decisions`). */
  conflicted: string[];
  warnings: string[];
}

/** A merge's two facts repeat each other when their text trigrams reach this … */
export const MERGE_TRIGRAM = 0.6;
/** … or their anchors' skeletons overlap this much. */
export const MERGE_ANCHOR_OVERLAP = 0.8;

function charGrams(s: string, n = 5): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i + n <= s.length; i++) out.add(s.slice(i, i + n));
  if (!out.size && s) out.add(s);
  return out;
}

/** How much of the shorter anchor's skeleton the other contains (5-character grams, 0…1). */
export function anchorOverlap(a: string, b: string): number {
  const x = charGrams(skeletonOf(normalizeDe(a)));
  const y = charGrams(skeletonOf(normalizeDe(b)));
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const g of x) if (y.has(g)) inter++;
  return inter / Math.min(x.size, y.size);
}

/**
 * CODE_DUPLICATES of a merge: every (incoming, target) pair with the same TYPE and FACET and an
 * equal normalised VALUE, text trigrams ≥ 0.6, or anchor-skeleton overlap ≥ 0.8. The first
 * target match per incoming fact.
 */
export function codeDuplicates(target: readonly MergeFact[], incoming: readonly MergeFact[]): { newId: string; oldId: string }[] {
  const out: { newId: string; oldId: string }[] = [];
  for (const f of incoming) {
    const old = target.find((t) => t.type === f.type && t.facet === f.facet && (
      normalizeDe(t.value) === normalizeDe(f.value) || trigramSimilarity(t.text, f.text) >= MERGE_TRIGRAM || anchorOverlap(t.anchor, f.anchor) >= MERGE_ANCHOR_OVERLAP));
    if (old) out.push({ newId: f.id, oldId: old.id });
  }
  return out;
}

/**
 * The merge's decisions per incoming fact. Code first: a code duplicate is `duplicate` (dupOfId),
 * everything else `add` (its conceptId moves to the target). Then the Reviser, keys resolved
 * through `keyMap`, a conflict before a refinement before a distinction: CONFLICT → both sides
 * conflicted (not teachable until he picks, never overwritten); REFINE → the incoming fact is
 * added, the old one retired (`refinesId`); DISTINCT on a code duplicate → added, but only when
 * the VALUE slots differ after `normalizeDe`. Silence keeps code's decision.
 */
export function mergeDecisions(
  target: readonly MergeFact[], incoming: readonly MergeFact[], reply: ReviserReply, keyMap: Readonly<Record<string, string>>,
): MergePlan {
  const warnings: string[] = [];
  const targetById = new Map(target.map((f) => [f.id, f]));
  const incomingById = new Map(incoming.map((f) => [f.id, f]));
  const dupOf = new Map(codeDuplicates(target, incoming).map((d) => [d.newId, d.oldId]));
  const decisions = new Map<string, MergeDecision>(incoming.map((f) => [f.id, dupOf.has(f.id)
    ? { factId: f.id, action: "duplicate", otherId: dupOf.get(f.id) as string, note: "" }
    : { factId: f.id, action: "add", otherId: null, note: "" }]));
  const decided = new Set<string>();
  const pair = (newKey: string, oldKey: string, block: string): { n: MergeFact; o: MergeFact } | null => {
    const n = incomingById.get(resolve(newKey, keyMap) ?? "");
    const o = targetById.get(resolve(oldKey, keyMap) ?? "");
    if (!n || !o) { warnings.push(`${block} ${newKey}/${oldKey}: unknown key — ignored`); return null; }
    if (decided.has(n.id)) { warnings.push(`${block} ${newKey}: already decided — ignored`); return null; }
    return { n, o };
  };
  const retire: MergePlan["retire"] = [];
  const conflicted = new Set<string>();
  for (const c of reply.conflict) {
    const p = pair(c.newKey, c.oldKey, "CONFLICT");
    if (!p) continue;
    decided.add(p.n.id);
    conflicted.add(p.o.id);
    decisions.set(p.n.id, { factId: p.n.id, action: "conflict", otherId: p.o.id, note: c.note.trim() });
  }
  for (const r of reply.refine) {
    const p = pair(r.newKey, r.oldKey, "REFINE");
    if (!p) continue;
    if (conflicted.has(p.o.id) || retire.some((x) => x.factId === p.o.id)) { warnings.push(`REFINE ${r.oldKey}: target already conflicted or refined — ignored`); continue; }
    decided.add(p.n.id);
    retire.push({ factId: p.o.id, refinedBy: p.n.id });
    decisions.set(p.n.id, { factId: p.n.id, action: "refine", otherId: p.o.id, note: r.note.trim() });
  }
  for (const d of reply.distinct) {
    const p = pair(d.newKey, d.oldKey, "DISTINCT");
    if (!p) continue;
    if (dupOf.get(p.n.id) !== p.o.id) { warnings.push(`DISTINCT ${d.newKey}/${d.oldKey}: not a code duplicate — code's decision stands`); continue; }
    if (normalizeDe(p.n.value) === normalizeDe(p.o.value)) { warnings.push(`DISTINCT ${d.newKey}/${d.oldKey}: the VALUE slots are equal — stays a duplicate`); continue; }
    decided.add(p.n.id);
    decisions.set(p.n.id, { factId: p.n.id, action: "add", otherId: null, note: d.difference.trim() });
  }
  return { decisions: incoming.map((f) => decisions.get(f.id) as MergeDecision), retire, conflicted: [...conflicted], warnings };
}
