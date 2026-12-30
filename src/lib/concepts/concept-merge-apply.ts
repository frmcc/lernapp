/**
 * THE merge writer of the Konzept-Lernen team engine (book §5.2.5 „Reviser“, §5.5, K-D12; P15): `applyMerge` folds an
 * accepted SAME_AS / EXTENDS proposal's source concept into its target, from the run's snapshot
 * (`concept-merge-store.ts › MergeRunInput`) and the reviser parts' replies. Code decides first (`concept-graph.ts ›
 * mergeDecisions`: a code duplicate stays a duplicate, everything else is added), the reviser only refines, flags a
 * conflict or tells a code duplicate apart; silence keeps code's decision.
 *
 * Steps (idempotent and resumable; `source.mergedIntoId` = target is the first write and the resume marker): 0 checks ·
 * 1 every decision before any write · 2 the marker · 3 the facts · 4–10 sets, procedures, memory rows, Kern, items and
 * mocks, partners, edges (`concept-merge-rows.ts`; rows and Kern: `concept-merge-units.ts`) · 11 revision n+1 (reason
 * "merge", note `merged_from:<source id>`; a ladder target keeps its v1 `Concept.card`; a revision a cut run wrote gets
 * its rows finished), the replays it needs and a team target's Kern core rule · 12 the edge `applied`.
 *
 * Root rule 4: dates move only through `concept-memory-replay.ts › replayUnit` (both together); no ladder Concept column
 * is written on either end. Root rule 5: row by row, CAS, never `$transaction`. Every query is scoped to the user.
 */
// SECTIONS (grep "^// §"): §1 Contract · §2 Decisions · §3 Facts · §4 applyMerge
import { prisma } from "@/lib/db";
import { codeDuplicates, mergeDecisions, type MergeDecision, type ReviserReply } from "@/lib/concepts/concept-graph";
import { conflictsNamed, withConflictNote } from "@/lib/concepts/concept-fact-conflicts";
import { commitCardRevision, syncUnitRows } from "@/lib/concepts/concept-fact-store";
import { unitEvents } from "@/lib/concepts/concept-memory-events";
import { coreSeedOf, replayUnit } from "@/lib/concepts/concept-memory-replay";
import { inChunks, isMergeType, mergeEndRows, mergeRunInputOf, mergeWaitingOf, readMergeFacts, type MergeRunInput } from "@/lib/concepts/concept-merge-store";
import {
  casFact, mergeProcedures, moveFactRow, moveSets, repointEdges, repointItems, repointPartners, type MergeCtx, type MergeTally,
} from "@/lib/concepts/concept-merge-rows";
import { carryKern, moveMemoryRows, type MergeSurvivor } from "@/lib/concepts/concept-merge-units";
import { coreRule } from "@/lib/concepts/concept-tracking-rows";

// §1 Contract

/** One reviser part's parsed reply and its call-local keys (E# → target fact, F# → incoming fact). */
export interface MergeReplyPart { part: 1 | 2; reply: ReviserReply; keyMap: Readonly<Record<string, string>> }
/** What one `applyMerge` call did ("already": the edge was applied before; "state": it is not accepted, or its ends are
 *  no longer offerable — it went back to proposed; "gone": the snapshot, the edge or an end is gone). */
export interface MergeOutcome {
  status: "applied" | "already" | "state" | "gone"; targetId: string | null; sourceId: string | null; rev: number | null;
  added: number; duplicates: number; refined: number; conflicts: number; rows: number; items: number; sets: number; procedures: number; edges: number;
  kern: boolean; warnings: string[];
}

const EMPTY_REPLY: ReviserReply = { refine: [], conflict: [], distinct: [] };
/** Fact statuses that stay where they are: never moved, compared or re-decided by a merge. */
const STAYS: ReadonlySet<string> = new Set(["dropped", "duplicate", "retired"]);
const FACT_ORDER = [{ page: "asc" as const }, { ordinal: "asc" as const }, { id: "asc" as const }];
/** The note a merge revision carries: which concept it took in. */
export const mergedFromNote = (sourceId: string): string => `merged_from:${sourceId}`;

// §2 Decisions

/**
 * Step 1, before any write: per replied part `mergeDecisions` over ALL the snapshot's target facts (re-read by id, any
 * status) and its slice; a part without a reply and the uncovered rest by code alone. A target fact an earlier part
 * refined or conflicted keeps that: a later part's REFINE / CONFLICT on it falls back to code's decision (+ warning).
 * Code checks a REFINE (P15 review COR-02): it retires the old fact for good, so it stands only between two facts of the
 * same TYPE and FACET (what `concept-graph.ts › codeDuplicates` compares); any other falls back to code's decision (+
 * warning). A CONFLICT is not gated: both sides stay on his screen until he picks one („Welche Angabe gilt?“).
 */
async function decide(userId: string, snap: MergeRunInput, parts: readonly MergeReplyPart[], warnings: string[]): Promise<Map<string, MergeDecision>> {
  const target = await readMergeFacts(userId, snap.targetFactIds);
  const targetById = new Map(target.map((f) => [f.id, f]));
  const out = new Map<string, MergeDecision>();
  const claimed = new Set<string>();
  const replies = new Map(parts.map((p) => [p.part, p]));
  const run = async (ids: readonly string[], reply: ReviserReply, keyMap: Readonly<Record<string, string>>) => {
    const incoming = await readMergeFacts(userId, ids);
    const incomingById = new Map(incoming.map((f) => [f.id, f]));
    const plan = mergeDecisions(target, incoming, reply, keyMap);
    warnings.push(...plan.warnings);
    const code = new Map(codeDuplicates(target, incoming).map((d) => [d.newId, d.oldId]));
    const byCode = (factId: string): MergeDecision => { const old = code.get(factId); return { factId, action: old ? "duplicate" : "add", otherId: old ?? null, note: "" }; };
    const claims: string[] = [];
    for (const d of plan.decisions) {
      const claiming = (d.action === "refine" || d.action === "conflict") && d.otherId;
      if (claiming && claimed.has(d.otherId as string)) {
        warnings.push(`${d.action.toUpperCase()} ${d.factId}/${d.otherId}: an earlier part already refined or conflicted that fact — code's decision stands`);
        out.set(d.factId, byCode(d.factId));
        continue;
      }
      const n = incomingById.get(d.factId), o = targetById.get(d.otherId ?? "");
      if (d.action === "refine" && (!n || !o || n.type !== o.type || n.facet !== o.facet)) {
        warnings.push(`REFINE ${d.factId}/${d.otherId}: not the same TYPE and FACET (${n?.type}/${n?.facet} vs ${o?.type}/${o?.facet}) — code's decision stands`);
        out.set(d.factId, byCode(d.factId));
        continue;
      }
      out.set(d.factId, d);
      if (claiming) claims.push(d.otherId as string);
    }
    for (const id of claims) claimed.add(id);
  };
  for (let i = 0; i < snap.parts.length; i++) {
    const p = replies.get((i + 1) as 1 | 2);
    if (!p) warnings.push(`part ${i + 1}: no reply — code decides`);
    await run(snap.parts[i], p?.reply ?? EMPTY_REPLY, p?.keyMap ?? {});
  }
  if (snap.uncovered.length) await run(snap.uncovered, EMPTY_REPLY, {});
  return out;
}

// §3 Facts

type Counts = Pick<MergeOutcome, "added" | "duplicates" | "refined" | "conflicts">;

/**
 * Step 3: the decided facts still on the source (not dropped | duplicate | retired): add / refine / conflict move to the
 * target (next free F-handle, revFrom = the merge's revision; a refinement names the fact it refines, a conflict stands
 * `conflicted` naming its other side); a duplicate stays, `duplicate` with `dupOfId`. Every other fact of the source
 * that is no set member and not dropped | duplicate | retired moves as added, uncompared. Then, from what the rows say
 * (so a cut run is finished too), the target side of each moved refinement retires (revTo = the card it was on) and of
 * each moved conflict stands conflicted, naming the new one — unless he decided it meanwhile. Facts keep `lectureId`
 * and `moduleCode`. Returns the facts the merge made duplicate, retired or conflicted — the duplicates read from the
 * rows too (a source fact `duplicate` of a target fact older than this merge's revision), so a resolve-only rerun after
 * a cut stales what the cut run's decisions named (P15 review: cut and resume) — and the facts that stand of each
 * duplicate and refinement (`concept-merge-units.ts › MergeSurvivor`).
 */
async function moveFacts(c: MergeCtx, decisions: ReadonlyMap<string, MergeDecision>, count: Counts): Promise<{ stale: string[]; survivors: MergeSurvivor[] }> {
  const { userId, target, source } = c;
  const revTo = c.revFrom - 1;
  const stale = new Set<string>();
  for (const d of decisions.values()) {
    if (d.action === "duplicate") {
      const dup = await casFact(userId, d.factId, (f) => (f.conceptId === source.id && !STAYS.has(f.status) ? { status: "duplicate", dupOfId: d.otherId } : null));
      if (dup) count.duplicates++;
      stale.add(d.factId);
      continue;
    }
    const moved = await moveFactRow(userId, d.factId, source.id, target.id, c.handles, (f) => (STAYS.has(f.status) ? null
      : d.action === "refine" ? { revFrom: c.revFrom, refinesId: d.otherId }
        : d.action === "conflict" ? { revFrom: c.revFrom, status: "conflicted", note: withConflictNote(f.note, [d.otherId as string]) }
          : { revFrom: c.revFrom }));
    if (moved) count[d.action === "refine" ? "refined" : d.action === "conflict" ? "conflicts" : "added"]++;
  }
  const rest = await prisma.conceptFact.findMany({ where: { userId, conceptId: source.id, setId: null, status: { notIn: [...STAYS] } }, orderBy: FACT_ORDER, select: { id: true } });
  for (const f of rest) {
    if (decisions.has(f.id)) continue;
    if (await moveFactRow(userId, f.id, source.id, target.id, c.handles, (r) => (STAYS.has(r.status) ? null : { revFrom: c.revFrom }))) count.added++;
  }
  const moved = await prisma.conceptFact.findMany({
    where: { userId, conceptId: target.id, revFrom: c.revFrom, OR: [{ refinesId: { not: null } }, { status: "conflicted" }] }, select: { id: true, refinesId: true, status: true, note: true },
  });
  const survivors: MergeSurvivor[] = [];
  for (const f of moved) {
    if (f.refinesId) {
      survivors.push({ keepId: f.id, goneId: f.refinesId, refine: true });
      stale.add(f.refinesId);
      await casFact(userId, f.refinesId, (o) => (o.conceptId === target.id && !STAYS.has(o.status) ? { status: "retired", revTo } : null));
    }
    if (f.status !== "conflicted") continue;
    for (const other of conflictsNamed(f.note)) {
      const wrote = await casFact(userId, other, (o) => (o.conceptId !== target.id || STAYS.has(o.status) || (o.status === "conflicted" && conflictsNamed(o.note).includes(f.id)) ? null
        : { status: "conflicted", note: withConflictNote(o.note, [f.id]) }));
      if (wrote || decisions.get(f.id)?.otherId === other) stale.add(other).add(f.id);
    }
  }
  const dups = await prisma.conceptFact.findMany({ where: { userId, conceptId: source.id, status: "duplicate", dupOfId: { not: null } }, orderBy: FACT_ORDER, select: { id: true, dupOfId: true } });
  const originals = new Set((await inChunks(dups.map((d) => d.dupOfId as string), (chunk) => prisma.conceptFact.findMany({
    where: { userId, id: { in: chunk }, conceptId: target.id, revFrom: { lt: c.revFrom } }, select: { id: true },
  }))).map((f) => f.id));
  for (const d of dups) {
    if (!originals.has(d.dupOfId as string)) continue;
    stale.add(d.id);
    survivors.push({ keepId: d.dupOfId as string, goneId: d.id, refine: false });
  }
  return { stale: [...stale], survivors };
}

// §4 applyMerge

/**
 * Applies one merge (steps above). 0: the snapshot, the edge or an end gone → "gone"; applied → "already"; not accepted
 * → "state"; the source already merged into the target → resume; else ends no longer offerable → the edge goes back to
 * proposed (decidedAt null), "state". A repeat after it applied writes nothing, so no second revision.
 */
export async function applyMerge(userId: string, runInput: unknown, parts: readonly MergeReplyPart[], opts: { taskId: string; now: Date }): Promise<MergeOutcome> {
  const tally: MergeTally = { rows: 0, items: 0, sets: 0, procedures: 0, edges: 0, kern: false, warnings: [] };
  const count: Counts = { added: 0, duplicates: 0, refined: 0, conflicts: 0 };
  const snap = mergeRunInputOf(runInput);
  const done = (status: MergeOutcome["status"], rev: number | null = null): MergeOutcome => ({
    status, targetId: snap?.targetId ?? null, sourceId: snap?.sourceId ?? null, rev, ...count, ...tally,
  });
  if (!snap) { tally.warnings.push("the run's snapshot is unreadable"); return done("gone"); }
  const edge = await prisma.conceptEdge.findFirst({ where: { id: snap.edgeId, userId }, select: { id: true, fromId: true, toId: true, type: true, status: true } });
  const ends = await mergeEndRows(userId, [snap.targetId, snap.sourceId]);
  const target = ends.get(snap.targetId), source = ends.get(snap.sourceId);
  const named = edge ? [edge.fromId, edge.toId].sort().join("|") === [snap.targetId, snap.sourceId].sort().join("|") : false;
  if (!edge || !target || !source || !named) return done("gone");
  if (edge.status === "applied") return done("already");
  if (edge.status !== "accepted" || !isMergeType(edge.type)) return done("state");
  if (source.mergedIntoId !== target.id && (await mergeWaitingOf(userId, [edge])).get(edge.id) != null) {
    await prisma.conceptEdge.updateMany({ where: { id: edge.id, userId, status: "accepted" }, data: { status: "proposed", decidedAt: null } });
    return done("state");
  }

  const decisions = await decide(userId, snap, parts, tally.warnings);
  await prisma.concept.updateMany({ where: { id: source.id, userId, mergedIntoId: null }, data: { mergedIntoId: target.id } });
  const marker = await prisma.concept.findFirst({ where: { id: source.id, userId }, select: { mergedIntoId: true } });
  if (marker?.mergedIntoId !== target.id) { tally.warnings.push("the source was merged elsewhere meanwhile"); return done("state"); }

  const note = mergedFromNote(source.id);
  const stored = await prisma.conceptCardRevision.findFirst({ where: { userId, conceptId: target.id, reason: "merge", note }, orderBy: { rev: "desc" }, select: { rev: true, taskId: true } });
  const handles = (await prisma.conceptFact.findMany({ where: { userId, conceptId: target.id }, select: { handle: true } })).map((f) => f.handle);
  const c: MergeCtx = { userId, target, source, now: opts.now, revFrom: stored ? stored.rev : target.cardRev + 1, handles, tally };
  const { stale, survivors } = await moveFacts(c, decisions, count);
  await moveSets(c);
  const folded = await mergeProcedures(c);
  await moveMemoryRows(c, survivors);
  await carryKern(c);
  await repointItems(c, folded, stale);
  await repointPartners(c);
  await repointEdges(c, edge.id);

  let rev = stored?.rev ?? null;
  if (!stored || (stored.taskId && target.cardRev < stored.rev)) {
    const commit = await commitCardRevision(userId, target.id, "merge", stored?.taskId ?? opts.taskId, opts.now, note);
    if (!commit) { tally.warnings.push("the target is gone or merged: no revision"); return done("gone"); }
    rev = commit.rev;
  } else await syncUnitRows(userId, target.id, opts.now);   // a commit cut after its card: its rows are finished (create-only, idempotent)
  // The histories the merge joined: the target's core over its own and the source's core items and twins (re-pointed in
  // step 8) while the source's core row stands muted beside it (one that moved onto the target in step 7 carries its
  // history itself: the source has none left) and was ever reviewed — or the target, without a seed of its own, now takes
  // an adopted ladder Kern source's (P15 review r2 RQ-02, `concept-memory-replay.ts › coreSeedOf`); a folded procedure
  // over both procedures' items when the source's was ever reviewed.
  const rowOf = (unitKind: "core" | "procedure", unitId: string) => prisma.conceptMemory.findFirst({ where: { userId, unitKind, unitId }, select: { lastReviewAt: true } });
  const srcCore = await rowOf("core", source.id);
  const seed = srcCore && !srcCore.lastReviewAt ? await coreSeedOf(userId, target.id) : null;
  if (srcCore && (srcCore.lastReviewAt || (seed && seed.id !== target.id))) {
    await replayUnit(userId, "core", target.id, await unitEvents(userId, { kind: "core", id: target.id }), opts.now);
  }
  for (const [from, into] of folded) {
    if ((await rowOf("procedure", from))?.lastReviewAt) await replayUnit(userId, "procedure", into, await unitEvents(userId, { kind: "procedure", id: into }), opts.now);
  }
  // [P15 review r2 COR-02] A team target's Kern core rule, as after his taps: its core row live iff Kern with a core to ask,
  // the sole core fact's own row muted beside it (a carried Kern's, or a row step 6 brought) — never a date.
  await coreRule(userId, target.id);
  const applied = await prisma.conceptEdge.updateMany({ where: { id: edge.id, userId, status: "accepted" }, data: { status: "applied" } });
  return done(applied.count ? "applied" : "already", rev);
}
