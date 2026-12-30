/**
 * The lecture delete's re-home of what accepted merges joined (P16; book §3.5; docs/concepts-graph.md OPEN 1, 2). A merge
 * is not reversible (its replays rewrote rows over both histories, procedures folded, ReviewLog days were recomputed, a
 * Kern was carried), so a delete a merge touched re-homes, never un-merges: `concept-store.ts › deleteLecture` calls
 * `› rehomeMergesBeforeDelete` before the cascade (not caught: a throw deletes nothing) and `› rerenderAfterDelete` after
 * its cleanup (a retry finding the lecture gone: `› finishLectureDelete`). Engine "team" only, and data-gated: one read
 * of his merged concepts; none (every account without a merge) → no other read, no write; with one, the engine is read
 * (`› engineOf`: a failed lookup throws, so the delete stops) and anything but "team" (the default, a rollback to
 * „Leiter“) → no write: under the ladder a delete is as at P15 (what that loses: docs/concepts-graph.md OPEN). L = the
 * lecture:
 * (0) gate, reads only: M1 = concepts on L something is merged into, with ≥ 1 such source on another lecture; M2 = merge
 *     targets off L holding facts or sets whose `lectureId` is L; M3 = merged adopted ladder Kern concepts on L whose end
 *     (down the chain) stands off L or is in M1. All empty → zeros.
 * (1) an M1 target moves onto the lecture of its earliest surviving merged-in source (its `merged_from:` revision, rev
 *     ascending; else createdAt, then id): the next free K-handle there, its located pages cleared, and — when that
 *     lecture is of the target's module (`› moduleCopy`) — that lecture's semester and subject; across modules the
 *     concept keeps its whole module identity (semester, subject, code; its rows' exam window). moduleCode, kern, tier,
 *     card, dates and every ladder column untouched. First its items on L (its own, or naming it in `targets.cores` /
 *     `primary`: a twin's too) follow (`lectureId` only), then its core and procedure rows on L (lecture, and the module
 *     copies as the concept's; no date), the concept row last (the resume marker). Rounds until no target on L has a
 *     source off it: each re-reads the graph, and a target whose direct source moves in the same round waits for the next
 *     (it then takes the source's new lecture) — so a re-homed concept is never left merged into one the cascade takes.
 * (2) an M3 concept, and the merged links on L between it and its end, move onto the end's current lecture the same way,
 *     still merged (hidden on the team's surfaces): `concept-memory-replay.ts › coreSeedOf` keeps seeding the end's core.
 *     A tracked one stays tracked: after a rollback to „Leiter“ the ladder deck lists it under that lecture (OPEN).
 * (3) per survivor C (M2 after (1)–(2)), of what the cleanup takes (`concept-upload-store.ts › deleteLectureKnowledge`):
 *     (i) a retired fact a leaving fact refined, no staying one → verified, revTo null; (ii) a fact whose conflict partner
 *     leaves drops that id from its note, verified when conflicted with no partner left; (iii) a leaving live fact Y his
 *     staying copies repeat: the first copy D on C or on a merged concept (unmuted first, then page, ordinal, id) moves onto
 *     C, Y's other copies name D, then D verified with dupOfId null (the resume marker); (iv) a soft `setId` naming a
 *     leaving set is cleared. The fact that stands in (i), (iii) takes the leaving fact's row when it has none, its row's
 *     mute follows the fact's (its own row unmuted) and it takes the stronger tier of its own and its row's
 *     (`concept-merge-survivor.ts › settleSurvivor`).
 * Every step re-derives from the rows: a second call writes nothing, one cut after any write finishes on the next. What
 * stays lost is listed in docs/concepts-graph.md (OPEN).
 *
 * Root rule 4: no date written — a memory row changes only unit, concept, lecture and module copies and mute (a sweep-only
 * row keeps `updatedAt`). No ladder Concept column (`tests/test-concept-graph-e2e.ts › LADDER`), never `Concept.version`: a
 * concept moves by a CAS on the columns read (lectureId, handle). Root rule 5: row by row, CAS on `version` (ConceptFact,
 * ConceptItem, ConceptMemory), ≤ 2 re-read retries, never `$transaction`; every query scoped to the user. concept-store.ts
 * imports this file: what reaches it back (`concept-fact-store.ts`, `concept-tracking-rows.ts`, the merge writers) loads
 * inside `› rerenderAfterDelete` only.
 */
// SECTIONS (grep "^// §"): §1 Contract · §2 Shared · §3 The gate · §4 Concepts onto a surviving lecture · §5 rehomeMergesBeforeDelete · §6 rerenderAfterDelete · §7 finishLectureDelete
import type { Prisma } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { accessFor } from "@/lib/access/access";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { nextHandles } from "@/lib/concepts/concept-knowledge";
import { inChunks } from "@/lib/concepts/concept-merge-store";
import { HANDLE_TRIES, casRow, settleSurvivor, type Survivor } from "@/lib/concepts/concept-merge-survivor";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";
import { deleteLectureKnowledge } from "@/lib/concepts/concept-upload-store";

// §1 Contract

/** `rehomed`: the concepts moved off the lecture ((1), (2)); `survivors`: those left holding its facts or sets (M2). */
export interface RehomeResult {
  rehomed: string[]; survivors: string[];
  unretired: number; unconflicted: number; promoted: number; rowsBack: number; itemsMoved: number; setsCleared: number;
}

/** The note of the card revision a survivor gets after the delete. */
export const lectureDeletedNote = (lectureId: string): string => `lecture_deleted:${lectureId}`;

// §2 Shared

/** `concept-merge-apply.ts › mergedFromNote`'s prefix (a local copy, see the import note). */
const MERGED_FROM = "merged_from:";
/** Links a chain of merges is followed through at most (as `concept-memory-replay.ts › coreSeedOf`). */
const MERGE_CHAIN_MAX = 16;
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

type Home = { id: string; semester: number; subjectMain: string; moduleCode: string };
/** A module's code as the edges store it: its own, else its subject's (`concept-merge-store.ts › mergeEndRows`). */
const codeOf = (x: { moduleCode: string; subjectMain: string }): string => x.moduleCode || moduleCodeOf(x.subjectMain);
/** The module copies a concept and its rows take on `to`: its semester and subject while `to` is of the concept's module;
 *  none across modules (a cross-module merge's target keeps semester, subject, code and its rows' exam window together). */
const moduleCopy = (c: { moduleCode: string; subjectMain: string }, to: Home): { semester?: number; subjectMain?: string } =>
  (codeOf(c) === codeOf(to) ? { semester: to.semester, subjectMain: to.subjectMain } : {});

// §3 The gate

type Node = { id: string; lectureId: string; mergedIntoId: string | null };
const MERGED = { id: true, lectureId: true, mergedIntoId: true, lane: true, kern: true, dialsAdoptedAt: true, createdAt: true } as const;
type Merged = Prisma.ConceptGetPayload<{ select: typeof MERGED }>;
interface Graph { merged: Merged[]; nodes: Map<string, Node>; targets: string[] }

/** The account's engine, read without `access.ts › accessForUser`'s fail-closed catch: a failed lookup throws, so the
 *  delete stops before its cascade (nothing deleted, as at every other failure here) instead of reading as „Leiter“ and
 *  letting the cascade take what the merges joined. `access.ts › accessFor` still decides ("team" needs the `concepts`
 *  grant AND exactly "team"); no AppConfig row is the ladder. */
async function engineOf(userId: string): Promise<"ladder" | "team"> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { conceptsOverride: true, conceptEngine: true } });
  return accessFor(null, cfg).conceptEngine;
}

/** His merged concepts and every concept one is merged into (the chain's nodes); null when he has no merge. */
async function mergeGraph(userId: string): Promise<Graph | null> {
  const merged = await prisma.concept.findMany({ where: { userId, mergedIntoId: { not: null } }, orderBy: { id: "asc" }, select: MERGED });
  if (!merged.length) return null;
  const targets = [...new Set(merged.map((m) => m.mergedIntoId as string))].sort(cmp);
  const ends = await inChunks(targets, (chunk) => prisma.concept.findMany({ where: { userId, id: { in: chunk } }, select: { id: true, lectureId: true, mergedIntoId: true } }));
  const nodes = new Map<string, Node>([...ends, ...merged].map((n) => [n.id, { id: n.id, lectureId: n.lectureId, mergedIntoId: n.mergedIntoId }]));
  return { merged, nodes, targets: targets.filter((id) => nodes.has(id)) };
}

/** The chain from `id` to the concept it is finally merged into: the links before it and that end; null when a link is
 *  gone, the chain loops or runs past `MERGE_CHAIN_MAX`. */
function chainOf(g: Graph, id: string): { links: Node[]; end: Node } | null {
  const links: Node[] = [];
  let cur = g.nodes.get(id);
  for (let i = 0; cur?.mergedIntoId && i < MERGE_CHAIN_MAX; i++) {
    if (links.some((l) => l.id === cur?.id)) return null;
    links.push(cur);
    cur = g.nodes.get(cur.mergedIntoId);
  }
  return cur && !cur.mergedIntoId && links.length ? { links, end: cur } : null;
}

/** M1: merge targets on the lecture with a direct source on another lecture (the graph's lectures as read). */
const m1Of = (g: Graph, lectureId: string): string[] =>
  g.targets.filter((t) => g.nodes.get(t)?.lectureId === lectureId && g.merged.some((m) => m.mergedIntoId === t && m.lectureId !== lectureId));

/** M3: merged adopted ladder Kern concepts on the lecture whose end stands off it or is in M1. */
const m3Of = (g: Graph, lectureId: string, m1: readonly string[]): string[] => g.merged.filter((m) => {
  if (m.lectureId !== lectureId || m.lane !== "ladder" || !m.dialsAdoptedAt || !m.kern) return false;
  const chain = chainOf(g, m.id);
  return !!chain && (chain.end.lectureId !== lectureId || m1.includes(chain.end.id));
}).map((m) => m.id);

/** M2: merge targets off the lecture that hold facts or sets whose soft `lectureId` is it (re-read: the moves change it). */
async function m2Of(userId: string, lectureId: string, targets: readonly string[]): Promise<string[]> {
  const off = (await inChunks(targets, (chunk) => prisma.concept.findMany({ where: { userId, id: { in: chunk }, lectureId: { not: lectureId } }, select: { id: true } }))).map((c) => c.id);
  if (!off.length) return [];
  const [facts, sets] = await Promise.all([
    inChunks(off, (chunk) => prisma.conceptFact.findMany({ where: { userId, lectureId, conceptId: { in: chunk } }, distinct: ["conceptId"], select: { conceptId: true } })),
    inChunks(off, (chunk) => prisma.conceptFactSet.findMany({ where: { userId, lectureId, conceptId: { in: chunk } }, distinct: ["conceptId"], select: { conceptId: true } })),
  ]);
  return [...new Set([...facts, ...sets].map((r) => r.conceptId))].sort(cmp);
}

// §4 Concepts onto a surviving lecture

/** One concept from `from` onto `to` under the next free K-handle there (P2002 → the next) and `› moduleCopy`'s columns,
 *  by a CAS on lectureId and handle; `clearPages`: `pageFrom`/`pageTo` (the old lecture's pages) go. True when it stands
 *  on `to`, false when gone or elsewhere; throws when it cannot move (the delete stops). */
async function moveConcept(userId: string, id: string, from: string, to: Home, clearPages: boolean): Promise<boolean> {
  let misses = 0, clashes = 0;
  while (misses < CAS_ATTEMPTS && clashes < HANDLE_TRIES) {
    const c = await prisma.concept.findFirst({ where: { id, userId }, select: { lectureId: true, handle: true, moduleCode: true, subjectMain: true } });
    if (!c || c.lectureId !== from) return c?.lectureId === to.id;
    const taken = (await prisma.concept.findMany({ where: { userId, lectureId: to.id }, select: { handle: true } })).map((h) => h.handle);
    const [handle] = nextHandles(taken, "K", 1);
    try {
      const res = await prisma.concept.updateMany({
        where: { id, userId, lectureId: from, handle: c.handle },
        data: { lectureId: to.id, handle, ...moduleCopy(c, to), ...(clearPages ? { pageFrom: null, pageTo: null } : {}) },
      });
      if (res.count) return true;
      misses++;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;   // a concurrent writer took the handle: the next one
      clashes++;
    }
  }
  throw new Error(`[concept-merge-rehome] concept ${id} could not move onto lecture ${to.id}: the lecture stays`);
}

const homeOf = (userId: string, lectureId: string): Promise<Home | null> =>
  prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: { id: true, semester: true, subjectMain: true, moduleCode: true } });

/** Does an item belong to the target or name its core (`targets.cores`, `targets.primary`)? */
function namesConcept(it: { conceptId: string | null; targets: string }, conceptId: string): boolean {
  if (it.conceptId === conceptId) return true;
  const t = json<{ cores?: unknown; primary?: { id?: unknown } | null } | null>(it.targets, null);
  return !!t && ((Array.isArray(t.cores) && t.cores.includes(conceptId)) || t?.primary?.id === conceptId);
}

/** (1) for one target: its items on the lecture (throws when one keeps changing), its core and procedure rows there,
 *  then the concept (the marker). The items moved; null when it did not move. */
async function rehomeTarget(userId: string, lectureId: string, g: Graph, targetId: string): Promise<number | null> {
  const sources = g.merged.filter((m) => m.mergedIntoId === targetId && m.lectureId !== lectureId);
  const revs = await prisma.conceptCardRevision.findMany({
    where: { userId, conceptId: targetId, reason: "merge", note: { in: sources.map((s) => `${MERGED_FROM}${s.id}`) } }, select: { rev: true, note: true },
  });
  const revOf = new Map(revs.map((r) => [r.note.slice(MERGED_FROM.length), r.rev]));
  const at = (m: Merged) => revOf.get(m.id) ?? Number.MAX_SAFE_INTEGER;
  sources.sort((a, b) => at(a) - at(b) || a.createdAt.getTime() - b.createdAt.getTime() || cmp(a.id, b.id));
  let to: Home | null = null;
  for (const s of sources) if ((to = await homeOf(userId, s.lectureId))) break;
  const target = await prisma.concept.findFirst({ where: { id: targetId, userId }, select: { moduleCode: true, subjectMain: true } });
  if (!to || !target) return null;
  let moved = 0;
  const items = await prisma.conceptItem.findMany({ where: { userId, lectureId, OR: [{ conceptId: targetId }, { targets: { contains: targetId } }] }, orderBy: { id: "asc" }, select: { id: true } });
  for (const { id } of items) {
    let done = false;
    for (let attempt = 0; !done && attempt < CAS_ATTEMPTS; attempt++) {
      const it = await prisma.conceptItem.findFirst({ where: { id, userId }, select: { lectureId: true, conceptId: true, targets: true, version: true } });
      if (!it || it.lectureId !== lectureId || !namesConcept(it, targetId)) { done = true; break; }
      if ((await prisma.conceptItem.updateMany({ where: { id, userId, lectureId, version: it.version }, data: { lectureId: to.id, version: { increment: 1 } } })).count) { moved++; done = true; }
    }
    if (!done) throw new Error(`[concept-merge-rehome] item ${id} kept changing: lecture ${lectureId} stays`);
  }
  const home = to, copy = moduleCopy(target, to);
  const rows = await prisma.conceptMemory.findMany({ where: { userId, conceptId: targetId, lectureId, unitKind: { in: ["core", "procedure"] } }, select: { id: true } });
  for (const r of rows) {
    const wrote = await casRow(userId, r.id, (x) => (x.conceptId === targetId && x.lectureId === lectureId ? { lectureId: home.id, ...copy } : null));
    if (!wrote && (await prisma.conceptMemory.count({ where: { id: r.id, userId, lectureId } }))) {
      console.warn(`[concept-merge-rehome] the memory row ${r.id} of ${targetId} kept changing — it keeps lecture ${lectureId}`);
    }
  }
  return (await moveConcept(userId, targetId, lectureId, home, true)) ? moved : null;
}

/** (2) for one adopted ladder Kern source: its merged links on the lecture (nearest the end first, so a cut keeps the
 *  chain whole), then the source, onto the end's current lecture. The ids moved. */
async function rehomeSource(userId: string, lectureId: string, g: Graph, sourceId: string): Promise<string[]> {
  const chain = chainOf(g, sourceId);
  const end = chain ? await prisma.concept.findFirst({ where: { id: chain.end.id, userId }, select: { lectureId: true } }) : null;
  const to = end && end.lectureId !== lectureId ? await homeOf(userId, end.lectureId) : null;
  if (!chain || !to) return [];
  const out: string[] = [];
  for (const link of [...chain.links].reverse()) {
    if (link.lectureId === lectureId && (await moveConcept(userId, link.id, lectureId, to, false))) out.push(link.id);
  }
  return out;
}

// §5 rehomeMergesBeforeDelete

/** Steps (0)–(3) of the header, before the lecture's cascade: zeros and no write without a merge touching it or under an
 *  engine other than "team"; throws (the delete stops, nothing is deleted, the next call resumes) when the engine cannot
 *  be read or a concept or an item cannot move. */
export async function rehomeMergesBeforeDelete(userId: string, lectureId: string, now: Date = new Date()): Promise<RehomeResult> {
  void now;   // the re-home writes no date; `now` keeps the delete's clock in its signature
  const out: RehomeResult = { rehomed: [], survivors: [], unretired: 0, unconflicted: 0, promoted: 0, rowsBack: 0, itemsMoved: 0, setsCleared: 0 };
  const gate = await mergeGraph(userId);
  if (!gate || (await engineOf(userId)) !== "team") return out;
  const m1 = m1Of(gate, lectureId);
  if (!m1.length && !m3Of(gate, lectureId, m1).length && !(await m2Of(userId, lectureId, gate.targets)).length) return out;

  // (1) in rounds over a fresh graph: each moves ≥ 1 target off the lecture or gives one up (no surviving home)
  let g: Graph = gate;
  const givenUp = new Set<string>();
  for (let round = 0, rounds = gate.targets.length + 1; round < rounds; round++) {
    const open = m1Of(g, lectureId).filter((t) => !givenUp.has(t));
    if (!open.length) break;
    const ready = open.filter((t) => !g.merged.some((m) => m.mergedIntoId === t && open.includes(m.id)));   // its sources move first
    for (const id of ready.length ? ready : open) {
      const items = await rehomeTarget(userId, lectureId, g, id);
      if (items === null) { givenUp.add(id); continue; }
      out.itemsMoved += items;
      out.rehomed.push(id);
    }
    g = (await mergeGraph(userId)) ?? g;
  }
  for (const id of m3Of(g, lectureId, [])) for (const moved of await rehomeSource(userId, lectureId, g, id)) if (!out.rehomed.includes(moved)) out.rehomed.push(moved);

  out.survivors = await m2Of(userId, lectureId, g.targets);
  if (!out.survivors.length) return out;
  const onL = new Set((await prisma.concept.findMany({ where: { userId, lectureId }, select: { id: true } })).map((c) => c.id));
  const leaving = (f: { lectureId: string; conceptId: string }) => f.lectureId === lectureId || onL.has(f.conceptId);
  const leavingSets = new Set((await prisma.conceptFactSet.findMany({
    where: { userId, OR: [{ lectureId }, ...(onL.size ? [{ conceptId: { in: [...onL] } }] : [])] }, select: { id: true },
  })).map((s) => s.id));
  const rows: Survivor[] = await prisma.concept.findMany({ where: { userId, id: { in: out.survivors } }, orderBy: { id: "asc" }, select: { id: true, semester: true, subjectMain: true, moduleCode: true, cardRev: true } });
  for (const c of rows) await settleSurvivor(userId, c, leaving, leavingSets, out);
  return out;
}

// §6 rerenderAfterDelete

/**
 * After the cascade and the cleanup: each survivor's card revision n+1 (reason "repair", note `› lectureDeletedNote`;
 * `concept-fact-store.ts › commitCardRevision`, whose unit rows introduce a row, with both dates, for a teachable fact left
 * without one), then a team concept's Kern core rule (`concept-tracking-rows.ts › coreRule`: the core row live iff Kern
 * with a core to ask, the sole core fact's own row muted beside it — never a date), as after a merge. A failure is logged
 * per concept, never thrown. Returns the cards committed (a merged or gone concept has none).
 */
export async function rerenderAfterDelete(userId: string, lectureId: string, conceptIds: readonly string[], now: Date = new Date()): Promise<number> {
  if (!conceptIds.length) return 0;
  const [{ commitCardRevision }, { coreRule }] = await Promise.all([import("@/lib/concepts/concept-fact-store"), import("@/lib/concepts/concept-tracking-rows")]);
  let n = 0;
  for (const id of conceptIds) {
    try {
      if (!(await commitCardRevision(userId, id, "repair", null, now, lectureDeletedNote(lectureId)))) continue;
      n++;
      await coreRule(userId, id);
    } catch (err) {
      console.error(`[concept-merge-rehome] re-rendering ${id} after the delete of lecture ${lectureId} failed:`, err);
    }
  }
  return n;
}

// §7 finishLectureDelete

/**
 * [P16 review PRIORMUT-1] A delete cut after its cascade (`concept-store.ts › deleteLecture` threw: its cleanup failed twice
 * with facts or sets whose soft `lectureId` is the gone lecture still on a concept the re-home moved or kept; the route's
 * 500, his row comes back until the library reloads). The retry, which finds no lecture, finishes it:
 * `concept-upload-store.ts › deleteLectureKnowledge` turns the items naming them stale, then takes them with their memory
 * rows, facts last (the upload's sources stay), then `› rerenderAfterDelete` re-renders the concepts that held them.
 * Data-gated (two reads; none → nothing else), merge or not (the delete takes every fact or set whose soft `lectureId` is
 * the lecture, a merge's or another topic lecture's anchor alike), then engine "team" only (`› engineOf`; under „Leiter“
 * a gone lecture answers as at P15) and only while the lecture is gone. Throws on a failed step (not caught: the route's
 * 500 again, the next retry resumes; one cut at its fact delete leaves a holder of sets only without its re-render).
 * Returns the facts and sets taken.
 */
export async function finishLectureDelete(userId: string, lectureId: string, now: Date = new Date()): Promise<number> {
  const where = { userId, lectureId };
  const [facts, sets] = await Promise.all([
    prisma.conceptFact.findMany({ where, distinct: ["conceptId"], select: { conceptId: true } }),
    prisma.conceptFactSet.findMany({ where, distinct: ["conceptId"], select: { conceptId: true } }),
  ]);
  if (!facts.length && !sets.length) return 0;
  if ((await engineOf(userId)) !== "team" || (await prisma.conceptLecture.count({ where: { id: lectureId, userId } }))) return 0;
  const holders = [...new Set([...facts, ...sets].map((r) => r.conceptId))].sort(cmp);
  const done = await deleteLectureKnowledge(userId, { lectureId, uploadId: "", conceptIds: [], factIds: [], setIds: [], procedureIds: [] },
    { lastOfUpload: false, sourceMaterialContent: null });
  await rerenderAfterDelete(userId, lectureId, holders, now);
  return done.movedFacts + done.movedSets;
}
