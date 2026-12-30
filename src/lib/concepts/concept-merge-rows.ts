/**
 * The row moves of an accepted merge (book §5.2.5 „Reviser“, §5.5 merge-store row; P15), split from
 * `concept-merge-apply.ts › applyMerge` along the size cap: the source's sets with their members, its procedures
 * (folded into the target's or moved), the items and mock blueprints naming the source, the pairKeys and depth-route
 * partners naming it, and its other edges. The memory rows and the Kern: `concept-merge-units.ts`. Each step re-reads
 * what it moves, so a cut merge resumes by running it again.
 *
 * Root rule 4: nothing here writes `ladderDueDate` or `nextReviewDate` (only `concept-memory-replay.ts › replayUnit`
 * dates a row, in the apply), and no ladder Concept column. Root rule 5: row by row, CAS on `version` (ConceptFact,
 * ConceptItem, ConceptMemory, ConceptMock) or guarded by the status read (ConceptFactSet, ConceptProcedure,
 * ConceptEdge), at most two re-read retries, id lists chunked, never `$transaction`. Every query is scoped to the user.
 */
// SECTIONS (grep "^// §"): §1 Shared · §2 Sets · §3 Procedures · §6 Items and mocks · §7 Partners · §8 Edges (§4–§5: concept-merge-units.ts)
import type { Prisma } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import type { EdgeStatus, EdgeType } from "@/lib/concepts/concept-facts";
import { orientEdge } from "@/lib/concepts/concept-graph";
import { nextHandles } from "@/lib/concepts/concept-knowledge";
import { pairKeyOf, writeDepth } from "@/lib/concepts/concept-memory-store";
import { itemsCiting } from "@/lib/concepts/concept-items-store";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { parseBlueprint } from "@/lib/concepts/concept-mocks";
import { upsertConceptReviewLog } from "@/lib/concepts/concept-review-log";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { inChunks, type MergeEndRow } from "@/lib/concepts/concept-merge-store";

// §1 Shared

/** What the row steps did (`concept-merge-apply.ts › MergeOutcome` carries it). */
export interface MergeTally { rows: number; items: number; sets: number; procedures: number; edges: number; kern: boolean; warnings: string[] }
/** One merge's ends and clock; `handles` = the target's fact handles (every status), grown as facts move onto it. */
export interface MergeCtx { userId: string; target: MergeEndRow; source: MergeEndRow; now: Date; revFrom: number; handles: string[]; tally: MergeTally }

/** A handle taken meanwhile (P2002) is retried with the next free one at most this often. */
const HANDLE_TRIES = 5;
const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

type FactRow = { conceptId: string; status: string; note: string | null; tier: string; version: number };
type FactData = Prisma.ConceptFactUpdateManyMutationInput;
const FACT_ROW = { conceptId: true, status: true, note: true, tier: true, version: true } as const;

/**
 * Moves one fact from `from` to `to` under the next free F-handle (P2002 → the next), by CAS on `version`; `data(row)`
 * adds the decision's columns from the row as re-read (null = no longer to move). Its `lectureId` and `moduleCode`
 * stay. True when this call moved it.
 */
export async function moveFactRow(userId: string, factId: string, from: string, to: string, handles: string[], data: (row: FactRow) => FactData | null): Promise<boolean> {
  let misses = 0, clashes = 0;
  while (misses < CAS_ATTEMPTS && clashes < HANDLE_TRIES) {
    const f = await prisma.conceptFact.findFirst({ where: { id: factId, userId }, select: FACT_ROW });
    const extra = f && f.conceptId === from ? data(f) : null;
    if (!f || !extra) return false;
    const [handle] = nextHandles(handles, "F", 1);
    handles.push(handle);
    try {
      const res = await prisma.conceptFact.updateMany({ where: { id: factId, userId, conceptId: from, version: f.version }, data: { ...extra, conceptId: to, handle, version: { increment: 1 } } });
      if (res.count) return true;
      misses++;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;   // a concurrent writer took the handle: the next one
      clashes++;
    }
  }
  return false;
}

/** One fact's columns by CAS on `version`; `change(row)` null = nothing (any more) to write. True when this call wrote. */
export async function casFact(userId: string, factId: string, change: (row: FactRow) => FactData | null): Promise<boolean> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const f = await prisma.conceptFact.findFirst({ where: { id: factId, userId }, select: FACT_ROW });
    const data = f ? change(f) : null;
    if (!f || !data) return false;
    if ((await prisma.conceptFact.updateMany({ where: { id: factId, userId, version: f.version }, data: { ...data, version: { increment: 1 } } })).count) return true;
  }
  return false;
}

/** [P15 review r2 review RQ-04] A sweep-only row's `updatedAt` for a merge write to carry: it is the row's demotion time in
 *  the day view (`concept-plan-queries.ts › dayView`'s `demotedRecent`), which every other writer keeps too
 *  (`concept-tracking-rows.ts › writeRowMuted`, the dial's `writeRow`); a spaced row's moves on. */
export const sweepTimeOf = (r: { sweepOnly: boolean; updatedAt: Date }): { updatedAt?: Date } => (r.sweepOnly ? { updatedAt: r.updatedAt } : {});

/** A memory row muted (version + 1; both dates, a sweep-only row's `updatedAt` and the rest kept, so an unmute restores the
 *  plan). True when this call muted it. */
export async function muteMemoryRow(userId: string, unitKind: MemoryUnitKind, unitId: string): Promise<boolean> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const r = await prisma.conceptMemory.findFirst({ where: { userId, unitKind, unitId }, select: { id: true, muted: true, sweepOnly: true, updatedAt: true, version: true } });
    if (!r || r.muted) return false;
    const data = { muted: true, ...sweepTimeOf(r), version: { increment: 1 } };
    if ((await prisma.conceptMemory.updateMany({ where: { id: r.id, userId, version: r.version }, data })).count) return true;
  }
  return false;
}

/** The next free handle of `prefix` written by `write(handle)` (P2002 → the next); the count it wrote. */
async function withFreeHandle(taken: string[], prefix: string, write: (handle: string) => Promise<number>): Promise<number> {
  for (let t = 0; t < HANDLE_TRIES; t++) {
    const [handle] = nextHandles(taken, prefix, 1);
    taken.push(handle);
    try { return await write(handle); } catch (err) { if (!isUniqueViolation(err)) throw err; }
  }
  return 0;
}

// §2 Sets

/** Step 4: the source's sets that are not dropped move to the target (next free S#), then every member of a set the
 *  target now holds that still sits on the source (next free F#, revFrom the merge's revision). */
export async function moveSets(c: MergeCtx): Promise<void> {
  const { userId, target, source } = c;
  const taken = (await prisma.conceptFactSet.findMany({ where: { userId, conceptId: target.id }, select: { handle: true } })).map((s) => s.handle);
  const sets = await prisma.conceptFactSet.findMany({ where: { userId, conceptId: source.id, status: { not: "dropped" } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true } });
  for (const s of sets) {
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const now = await prisma.conceptFactSet.findFirst({ where: { id: s.id, userId }, select: { conceptId: true, status: true } });
      if (!now || now.conceptId !== source.id || now.status === "dropped") break;
      const moved = await withFreeHandle(taken, "S", async (handle) => (await prisma.conceptFactSet.updateMany({
        where: { id: s.id, userId, conceptId: source.id, status: now.status }, data: { conceptId: target.id, handle },
      })).count);
      if (moved) { c.tally.sets++; break; }
    }
  }
  const members = await prisma.conceptFact.findMany({
    where: { userId, conceptId: source.id, setId: { not: null } }, orderBy: [{ setId: "asc" }, { setPos: "asc" }, { id: "asc" }], select: { id: true, setId: true },
  });
  const onTarget = new Set((await inChunks(members.map((m) => m.setId as string), (chunk) => prisma.conceptFactSet.findMany({
    where: { userId, id: { in: chunk }, conceptId: target.id }, select: { id: true },
  }))).map((s) => s.id));
  for (const m of members) {
    if (onTarget.has(m.setId as string)) await moveFactRow(userId, m.id, source.id, target.id, c.handles, () => ({ revFrom: c.revFrom }));
  }
}

// §3 Procedures

type Variants = Record<string, { value: string; factId: string }>;

/**
 * Step 5: the source's procedures. While the target has an active one, an active source procedure folds into it as
 * `concept-fact-store.ts › commitFacts` folds a later build's (the variants: the target's win; worked-example pages: the
 * target's), then stands "merged" and its memory row is muted (a merged one's again, so a cut fold is finished); else it
 * moves (next free P#; its row follows in step 6). Returns source procedure → the target procedure it folded into (a
 * fold of a cut run included), for the items.
 */
export async function mergeProcedures(c: MergeCtx): Promise<Map<string, string>> {
  const { userId, target, source } = c;
  const folded = new Map<string, string>();
  const procs = await prisma.conceptProcedure.findMany({ where: { userId, conceptId: source.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, status: true, variants: true } });
  const taken = (await prisma.conceptProcedure.findMany({ where: { userId, conceptId: target.id }, select: { handle: true } })).map((p) => p.handle);
  const activeOfTarget = () => prisma.conceptProcedure.findFirst({ where: { userId, conceptId: target.id, status: "active" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, variants: true } });
  for (const sp of procs) {
    const tp = await activeOfTarget();
    if (sp.status === "merged") {
      if (tp) folded.set(sp.id, tp.id);
      else c.tally.warnings.push(`procedure ${sp.id}: merged, but the target has no active procedure`);
      await muteMemoryRow(userId, "procedure", sp.id);   // a fold cut before its mute finishes it (P15 review: cut and resume)
      continue;
    }
    if (tp && sp.status === "active") {
      const theirs = json<Variants>(sp.variants, {});
      let cur: { id: string; variants: string } | null = tp;
      for (let attempt = 0; cur && attempt < CAS_ATTEMPTS; attempt++) {
        const mine = json<Variants>(cur.variants, {});
        const next: Variants = { ...mine };
        for (const [k, v] of Object.entries(theirs)) if (!(k in next)) next[k] = v;
        if (Object.keys(next).length === Object.keys(mine).length) break;
        if ((await prisma.conceptProcedure.updateMany({ where: { id: cur.id, userId, status: "active", variants: cur.variants }, data: { variants: JSON.stringify(next) } })).count) break;
        cur = await activeOfTarget();
      }
      c.tally.procedures += (await prisma.conceptProcedure.updateMany({ where: { id: sp.id, userId, conceptId: source.id, status: "active" }, data: { status: "merged" } })).count;
      folded.set(sp.id, tp.id);
      await muteMemoryRow(userId, "procedure", sp.id);
      continue;
    }
    c.tally.procedures += await withFreeHandle(taken, "P", async (handle) => (await prisma.conceptProcedure.updateMany({
      where: { id: sp.id, userId, conceptId: source.id, status: sp.status }, data: { conceptId: target.id, handle },
    })).count);
  }
  return folded;
}

// §6 Items and mocks

const SEALED_MOCK = ["running", "submitted"];
const OPEN_MOCK = ["planned", "proposed", "ready"];
const STALE_FROM = ["live", "verifying", "holdout"] as const;
/** Fact ids one `itemsCiting` call names at most (it asks two clauses per id). */
const CITE_CHUNK = 100;

/** The item's targets with the source's core and folded procedures re-pointed (deduplicated); null when unchanged.
 *  Other keys stay as stored. */
function repointTargets(text: string, sourceId: string, targetId: string, folded: ReadonlyMap<string, string>): string | null {
  const raw = json<Record<string, unknown> | null>(text, null);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  let changed = false;
  const swap = (ids: unknown, map: (id: string) => string) => {
    if (!Array.isArray(ids)) return ids;
    const next = [...new Set(ids.map((id) => (typeof id === "string" ? map(id) : id)))];
    if (next.length !== ids.length || next.some((id, i) => id !== ids[i])) changed = true;
    return next;
  };
  raw.cores = swap(raw.cores, (id) => (id === sourceId ? targetId : id));
  raw.procedures = swap(raw.procedures, (id) => folded.get(id) ?? id);
  const p = raw.primary as { kind?: unknown; id?: unknown } | null | undefined;
  if (p && typeof p === "object" && typeof p.id === "string") {
    const id = p.kind === "core" && p.id === sourceId ? targetId : p.kind === "procedure" ? folded.get(p.id) ?? p.id : p.id;
    if (id !== p.id) { raw.primary = { ...p, id }; changed = true; }
  }
  return changed ? JSON.stringify(raw) : null;
}

/** A procedure item's secret naming a folded procedure → the target's; null when unchanged. */
function repointSecret(text: string, folded: ReadonlyMap<string, string>): string | null {
  const raw = json<Record<string, unknown> | null>(text, null);
  if (!raw || raw.family !== "procedure" || typeof raw.procedure !== "string" || !folded.has(raw.procedure)) return null;
  return JSON.stringify({ ...raw, procedure: folded.get(raw.procedure) });
}

/**
 * Step 8: every item of the source (`conceptId`, and its `lectureId` when it stood on the source's lecture — the
 * relation cascades, so deleting that lecture later never takes the target's items and his attempts with it; P15 review
 * DS-01; a sheet's sources are his module's, no lecture's) and every item naming it (`targets.cores` / `primary`, a
 * folded procedure in `targets` or `secret.procedure`) is re-pointed to the target by CAS. A twin (`legacyQuestionId`)
 * keeps its concept — the deck heal retires a merged concept's twins, a graded answer migrates its question — while its
 * targets and its lecture follow (P15 review r2 DS-01: the target's core history reads his twin answers, also down a
 * chain of merges, and they outlive the source's lecture). Then live | verifying | holdout items citing a fact the merge
 * made a duplicate, retired or conflicted go `stale`. Untouched: every item a running or submitted mock names (it keeps
 * the source's concept and lecture after the sitting: docs/concepts-graph.md OPEN 2); an assembled mock's items that have
 * not started never go stale. The blueprints of planned | proposed | ready mocks re-point their core and folded procedure
 * slots (CAS on `version`); graded and skipped ones stay as sat. An answer that moved lecture with its item moves in the
 * v1 ReviewLog too (`› relogMovedDays`).
 */
export async function repointItems(c: MergeCtx, folded: ReadonlyMap<string, string>, staleFactIds: readonly string[]): Promise<void> {
  const { userId, target, source } = c;
  const mocks = await prisma.conceptMock.findMany({ where: { userId, status: { in: [...SEALED_MOCK, ...OPEN_MOCK] } }, select: { id: true, status: true, blueprint: true, itemIds: true } });
  const sealed = new Set<string>(), held = new Set<string>();
  for (const m of mocks) {
    const ids = [...json<unknown[]>(m.itemIds, []), ...(parseBlueprint(m.blueprint)?.slots ?? []).map((s) => s.itemId)].filter((id): id is string => typeof id === "string");
    for (const id of ids) (SEALED_MOCK.includes(m.status) ? sealed : held).add(id);
  }
  const named = [source.id, ...folded.keys()];
  const items = await prisma.conceptItem.findMany({ where: { userId, OR: [{ conceptId: source.id }, ...named.map((id) => ({ targets: { contains: id } }))] }, select: { id: true } });
  const touched = new Set<string>();
  for (const { id } of items) {
    if (sealed.has(id)) continue;
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const it = await prisma.conceptItem.findFirst({ where: { id, userId }, select: { conceptId: true, lectureId: true, targets: true, secret: true, legacyQuestionId: true, version: true } });
      if (!it) break;
      const targets = repointTargets(it.targets, source.id, target.id, folded), secret = repointSecret(it.secret, folded);
      const twin = it.legacyQuestionId !== null, own = it.conceptId === source.id;
      const conceptId = own && !twin ? target.id : null;
      const lectureId = (own || twin) && it.lectureId === source.lectureId && source.lectureId !== target.lectureId ? target.lectureId : null;
      if (!targets && !secret && !conceptId && !lectureId) break;
      const res = await prisma.conceptItem.updateMany({
        where: { id, userId, version: it.version },
        data: { ...(conceptId ? { conceptId } : {}), ...(lectureId ? { lectureId } : {}), ...(targets ? { targets } : {}), ...(secret ? { secret } : {}), version: { increment: 1 } },
      });
      if (res.count) { touched.add(id); break; }
    }
  }
  for (let i = 0; i < staleFactIds.length; i += CITE_CHUNK) {
    for (const id of await itemsCiting(userId, staleFactIds.slice(i, i + CITE_CHUNK), STALE_FROM)) {
      if (sealed.has(id) || held.has(id)) continue;
      for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
        const it = await prisma.conceptItem.findFirst({ where: { id, userId }, select: { status: true, version: true } });
        if (!it || !(STALE_FROM as readonly string[]).includes(it.status)) break;
        if ((await prisma.conceptItem.updateMany({ where: { id, userId, version: it.version }, data: { status: "stale", version: { increment: 1 } } })).count) { touched.add(id); break; }
      }
    }
  }
  c.tally.items += touched.size;
  if (source.lectureId !== target.lectureId) await relogMovedDays(userId, source.lectureId, target.lectureId);
  for (const m of mocks.filter((x) => OPEN_MOCK.includes(x.status))) {
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const row = await prisma.conceptMock.findFirst({ where: { id: m.id, userId }, select: { status: true, blueprint: true, version: true } });
      const raw = row && OPEN_MOCK.includes(row.status) && parseBlueprint(row.blueprint) ? json<{ slots: Record<string, unknown>[] }>(row.blueprint, { slots: [] }) : null;
      if (!row || !raw) break;
      let changed = false;
      raw.slots = raw.slots.map((s) => {
        const id = s.unitKind === "core" && s.unitId === source.id ? target.id : s.unitKind === "procedure" ? folded.get(String(s.unitId)) : undefined;
        if (!id || id === s.unitId) return s;
        changed = true;
        return { ...s, unitId: id };
      });
      if (!changed) break;
      if ((await prisma.conceptMock.updateMany({ where: { id: m.id, userId, version: row.version }, data: { blueprint: JSON.stringify(raw), version: { increment: 1 } } })).count) break;
    }
  }
}

/**
 * [P15 review r2 review DS-03] The (lecture, study day) ReviewLog rows (`concept-review-log.ts › upsertConceptReviewLog`) of
 * the days an answer moved lecture with its item (step 8: the source's own items and twins — a twin of any concept, also
 * one an earlier merge brought in): the target lecture's and the source lecture's recomputed, so each answer counts
 * exactly once in Statistik, Abendkapitel and the calendar — also after an appeal of it, which recomputes its item's
 * lecture only. Read from the rows (the source lecture's logged days on which his graded answers stand on the target's
 * lecture; no concept filter, P15 visual-check recheck REV-03, RECHK-01: a recompute is idempotent), the target's row
 * first: the source's row of a day stays the resume's marker until both are written (REV-02, RECHK-02), so a cut run
 * finishes it — a cut between the two leaves a double count the resume repairs — and a repeat changes nothing.
 */
async function relogMovedDays(userId: string, from: string, to: string): Promise<void> {
  const prefix = `cl_${from}_`;
  const logged = (await prisma.reviewLog.findMany({ where: { userId, id: { startsWith: prefix } }, select: { id: true } }))
    .map((r) => Number(r.id.slice(prefix.length))).filter((d) => Number.isInteger(d));
  if (!logged.length) return;
  const days = await prisma.conceptAttempt.findMany({
    where: { userId, status: "graded", studyDay: { in: logged }, item: { lectureId: to } },
    distinct: ["studyDay"], orderBy: { studyDay: "asc" }, select: { studyDay: true },
  });
  for (const { studyDay } of days) {
    await upsertConceptReviewLog(userId, to, studyDay);
    await upsertConceptReviewLog(userId, from, studyDay);
  }
}

// §7 Partners

/** Step 9: memory pairKeys naming the source → `pairKeyOf(partner, target)` (null when the partner is the target), by
 *  CAS; Kern depth routes whose partner is the source → the target (the target's own route → none), via `writeDepth`. */
export async function repointPartners(c: MergeCtx): Promise<void> {
  const { userId, target, source } = c;
  const rows = await prisma.conceptMemory.findMany({ where: { userId, pairKey: { contains: source.id } }, select: { id: true } });
  for (const { id } of rows) {
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const r = await prisma.conceptMemory.findFirst({ where: { id, userId }, select: { pairKey: true, sweepOnly: true, updatedAt: true, version: true } });
      const ids = (r?.pairKey ?? "").split("|");
      if (!r || !ids.includes(source.id)) break;
      const partner = ids.find((x) => x !== source.id) ?? target.id;
      const pairKey = partner === target.id ? null : pairKeyOf(partner, target.id);
      if ((await prisma.conceptMemory.updateMany({ where: { id, userId, version: r.version }, data: { pairKey, ...sweepTimeOf(r), version: { increment: 1 } } })).count) break;
    }
  }
  const routed = await prisma.concept.findMany({ where: { userId, depthRoutePartnerId: source.id, id: { not: source.id } }, select: { id: true } });
  for (const r of routed) await writeDepth(userId, r.id, (s) => (s.routePartnerId === source.id ? { ...s, routePartnerId: r.id === target.id ? null : target.id } : s));
}

// §8 Edges

/** Which edge survives a clash after re-pointing (higher wins; a tie keeps the target's). */
const EDGE_RANK: Record<EdgeStatus, number> = { applied: 5, accepted: 4, rejected: 3, removed: 2, active: 1, proposed: 0 };
const rankOf = (s: string) => EDGE_RANK[s as EdgeStatus] ?? -1;

/**
 * Step 10: the source's other edges re-pointed onto the target (a symmetric type oriented smaller id first, the ends'
 * modules with them); one that would join the target to itself is deleted; a unique clash keeps the stronger status
 * (applied > accepted > rejected > removed > active > proposed; a tie keeps the target's edge) and deletes the other.
 * Guarded by the status read; a clash a concurrent writer made is found on the next try.
 */
export async function repointEdges(c: MergeCtx, edgeId: string): Promise<void> {
  const { userId, target, source } = c;
  const edges = await prisma.conceptEdge.findMany({ where: { userId, id: { not: edgeId }, OR: [{ fromId: source.id }, { toId: source.id }] }, select: { id: true } });
  for (const { id } of edges) {
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const e = await prisma.conceptEdge.findFirst({ where: { id, userId }, select: { fromId: true, toId: true, type: true, status: true, fromModule: true, toModule: true } });
      if (!e || (e.fromId !== source.id && e.toId !== source.id)) break;
      const swap = (x: string) => (x === source.id ? target.id : x);
      if (swap(e.fromId) === swap(e.toId)) {
        c.tally.edges += (await prisma.conceptEdge.deleteMany({ where: { id, userId, status: e.status } })).count;
        break;
      }
      const o = orientEdge(e.type as EdgeType, swap(e.fromId), swap(e.toId));
      const moduleOf = (x: string) => (x === target.id ? target.moduleCode : x === e.fromId ? e.fromModule : e.toModule);
      const clash = await prisma.conceptEdge.findFirst({ where: { userId, fromId: o.fromId, toId: o.toId, type: e.type, id: { not: id } }, select: { id: true, status: true } });
      if (clash && rankOf(e.status) <= rankOf(clash.status)) {
        c.tally.edges += (await prisma.conceptEdge.deleteMany({ where: { id, userId, status: e.status } })).count;
        break;
      }
      if (clash) await prisma.conceptEdge.deleteMany({ where: { id: clash.id, userId, status: clash.status } });
      try {
        const res = await prisma.conceptEdge.updateMany({
          where: { id, userId, status: e.status, fromId: e.fromId, toId: e.toId }, data: { fromId: o.fromId, toId: o.toId, fromModule: moduleOf(o.fromId), toModule: moduleOf(o.toId) },
        });
        if (res.count) { c.tally.edges++; break; }
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;   // a concurrent writer stored the re-pointed edge: decide the clash again
      }
    }
  }
}
