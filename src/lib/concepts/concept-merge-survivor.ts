/**
 * What a merge target keeps when a lecture whose facts or sets it holds is deleted: step (3) of
 * `concept-merge-rehome.ts › rehomeMergesBeforeDelete` (its header has the whole rule), `› settleSurvivor` per survivor,
 * and the row-by-row CAS writers the re-home shares (`› casRow`). Split from `concept-merge-rehome.ts` along the size cap
 * (P16 review). Root rule 4: no date written — a memory row changes only unit, concept, lecture and module copies and
 * mute (a sweep-only row keeps `updatedAt`). Root rule 5: row by row, CAS on `version` (ConceptFact, ConceptMemory),
 * ≤ 2 re-read retries, never `$transaction`; every query scoped to the user. Suite: conceptgraphdb.
 */
// SECTIONS (grep "^// §"): §1 Shared · §2 What stays of a survivor
import type { Prisma } from "@prisma/client";
import { isUniqueViolation, prisma } from "@/lib/db";
import { CONFLICT_NOTE_PREFIX, conflictsNamed } from "@/lib/concepts/concept-fact-conflicts";
import { nextHandles } from "@/lib/concepts/concept-knowledge";
import { inChunks } from "@/lib/concepts/concept-merge-store";
import { CAS_ATTEMPTS } from "@/lib/concepts/concept-schedule";

// §1 Shared

/** A handle taken meanwhile (P2002) is retried with the next one at most this often. */
export const HANDLE_TRIES = 5;
/** Fact statuses that no longer stand for anything: never promoted. */
const STAYS: ReadonlySet<string> = new Set(["dropped", "duplicate", "retired"]);
const FACT_ORDER = [{ page: "asc" as const }, { ordinal: "asc" as const }, { id: "asc" as const }];
const TIERS = ["T1", "T2", "T3"];
/** The stronger of two tiers (T1 > T2 > T3; anything else reads as T2). */
const stronger = (a: string, b: string): string => { const i = (t: string) => (TIERS.includes(t) ? TIERS.indexOf(t) : 1); return i(b) < i(a) ? b : a; };

const FACT = {
  id: true, conceptId: true, lectureId: true, status: true, refinesId: true, dupOfId: true, note: true, setId: true, page: true, ordinal: true, tier: true,
  muted: true, version: true,
} as const;
type Fact = Prisma.ConceptFactGetPayload<{ select: typeof FACT }>;
const ROW = { id: true, unitId: true, conceptId: true, lectureId: true, tier: true, muted: true, sweepOnly: true, updatedAt: true, version: true } as const;
type Row = Prisma.ConceptMemoryGetPayload<{ select: typeof ROW }>;
/** A survivor as `› settleSurvivor` reads it: its module copies for a row it hands back, its card revision for a fact moved onto it. */
export type Survivor = { id: string; semester: number; subjectMain: string; moduleCode: string; cardRev: number };
/** The counters `› settleSurvivor` adds to (`concept-merge-rehome.ts › RehomeResult` holds them). */
export interface SurvivorTally { unretired: number; unconflicted: number; promoted: number; rowsBack: number; setsCleared: number }

/** A sweep-only row keeps its `updatedAt` (the day view's demotion time), as every merge writer does. */
const sweepTime = (r: Pick<Row, "sweepOnly" | "updatedAt">): { updatedAt?: Date } => (r.sweepOnly ? { updatedAt: r.updatedAt } : {});
const factRow = (userId: string, unitId: string) => prisma.conceptMemory.findFirst({ where: { userId, unitKind: "fact", unitId }, select: ROW });

/** One fact by CAS on `version`; `change(row)` null = nothing (any more) to write. True when this call wrote. */
async function casFact(userId: string, id: string, change: (f: Fact) => Prisma.ConceptFactUpdateManyMutationInput | null): Promise<boolean> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const f = await prisma.conceptFact.findFirst({ where: { id, userId }, select: FACT });
    const data = f ? change(f) : null;
    if (!f || !data) return false;
    if ((await prisma.conceptFact.updateMany({ where: { id, userId, version: f.version }, data: { ...data, version: { increment: 1 } } })).count) return true;
  }
  return false;
}

/** One memory row by CAS on `version`, as `casFact`; a unique clash (the unit got a row meanwhile) is no write. */
export async function casRow(userId: string, id: string, change: (r: Row) => Prisma.ConceptMemoryUpdateManyMutationInput | null): Promise<boolean> {
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const r = await prisma.conceptMemory.findFirst({ where: { id, userId }, select: ROW });
    const data = r ? change(r) : null;
    if (!r || !data) return false;
    try {
      if ((await prisma.conceptMemory.updateMany({ where: { id, userId, version: r.version }, data: { ...data, ...sweepTime(r), version: { increment: 1 } } })).count) return true;
    } catch (err) {
      if (isUniqueViolation(err)) return false;
      throw err;
    }
  }
  return false;
}

/** The fact that stands for leaving ones takes the first one's row when it has none (`unitId`, its concept, lecture and
 *  module; state and both dates as they are: a studied fact never leaves study through a delete); its row's mute then
 *  follows the fact's. Whether a row came back, and the tier of the row it holds. */
async function standRow(userId: string, keep: Fact, from: readonly Fact[], c: Survivor): Promise<{ back: boolean; tier: string | null }> {
  let back = false;
  if (!(await factRow(userId, keep.id))) {
    for (const f of from) {
      const r = await factRow(userId, f.id);
      if (!r) continue;
      back = await casRow(userId, r.id, (x) => (x.unitId === f.id ? {
        unitId: keep.id, conceptId: c.id, lectureId: keep.lectureId, semester: c.semester, subjectMain: c.subjectMain, moduleCode: c.moduleCode,
      } : null));
      if (back) break;
    }
  }
  const mine = await factRow(userId, keep.id);
  if (mine && (mine.conceptId !== c.id || mine.muted !== keep.muted)) {
    await casRow(userId, mine.id, (x) => (x.unitId === keep.id && (x.conceptId !== c.id || x.muted !== keep.muted) ? { conceptId: c.id, muted: keep.muted } : null));
  }
  return { back, tier: mine?.tier ?? null };
}

// §2 What stays of a survivor

/** (3) for one survivor; `leaving(f)`: the cleanup takes it (its lectureId is the lecture, or its concept stands on it). */
export async function settleSurvivor(userId: string, c: Survivor, leaving: (f: Pick<Fact, "lectureId" | "conceptId">) => boolean, leavingSets: ReadonlySet<string>, t: SurvivorTally): Promise<void> {
  const own = await prisma.conceptFact.findMany({ where: { userId, conceptId: c.id }, orderBy: FACT_ORDER, select: FACT });
  const going = own.filter(leaving), staying = own.filter((f) => !leaving(f));
  const exists = async (ids: readonly string[]) => new Map((await inChunks(ids, (chunk) => prisma.conceptFact.findMany({ where: { userId, id: { in: chunk } }, select: FACT }))).map((f) => [f.id, f]));

  // (i) a fact a leaving fact refined, no staying fact refining it: back, verified, with a row
  for (const x of staying.filter((f) => f.status === "retired" && going.some((y) => y.refinesId === f.id))) {
    const refiners = await prisma.conceptFact.findMany({ where: { userId, refinesId: x.id }, orderBy: FACT_ORDER, select: FACT });
    if (refiners.some((r) => !leaving(r))) continue;
    const row = await standRow(userId, x, refiners, c);
    if (row.back) t.rowsBack++;
    if (await casFact(userId, x.id, (f) => (f.conceptId === c.id && f.status === "retired" ? { status: "verified", revTo: null, tier: stronger(f.tier, row.tier ?? f.tier) } : null))) t.unretired++;
  }

  // (ii) a conflict side whose partner leaves: that id out of its note; verified when no partner stays
  const namedByGoing = new Set(going.flatMap((f) => conflictsNamed(f.note)));
  for (const x of staying.filter((f) => f.status !== "dropped" && (conflictsNamed(f.note).length > 0 || namedByGoing.has(f.id)))) {
    const naming = (await prisma.conceptFact.findMany({ where: { userId, note: { contains: `${CONFLICT_NOTE_PREFIX}${x.id}` } }, select: { id: true, note: true } }))
      .filter((f) => conflictsNamed(f.note).includes(x.id)).map((f) => f.id);
    const partners = await exists([...new Set([...conflictsNamed(x.note), ...naming])].filter((id) => id !== x.id));
    if (![...partners.values()].some(leaving)) continue;
    const stays = (id: string) => { const p = partners.get(id); return !!p && !leaving(p); };
    const alone = ![...partners.keys()].some(stays);
    const wrote = await casFact(userId, x.id, (f) => {
      const parts = (f.note ?? "").split(",").map((p) => p.trim()).filter(Boolean);
      const kept = parts.filter((p) => !p.startsWith(CONFLICT_NOTE_PREFIX) || stays(p.slice(CONFLICT_NOTE_PREFIX.length)));
      const verify = f.status === "conflicted" && alone;
      if (kept.length === parts.length && !verify) return null;
      return { note: kept.length ? kept.join(",") : null, ...(verify ? { status: "verified" } : {}) };
    });
    if (wrote) t.unconflicted++;
  }

  // (iii) a leaving live fact his staying copies repeat: the first copy on C or a merged concept stands for it
  for (const y of going.filter((f) => !STAYS.has(f.status))) {
    const copies = (await prisma.conceptFact.findMany({ where: { userId, dupOfId: y.id }, orderBy: FACT_ORDER, select: FACT })).filter((f) => !leaving(f));
    if (!copies.length) continue;
    const merged = new Set((await prisma.concept.findMany({ where: { userId, id: { in: [...new Set(copies.map((f) => f.conceptId))] }, mergedIntoId: { not: null } }, select: { id: true } })).map((m) => m.id));
    const eligible = copies.filter((f) => f.conceptId === c.id || merged.has(f.conceptId));
    const d = eligible.find((f) => !f.muted) ?? eligible[0];
    if (!d) continue;
    if (d.conceptId !== c.id) {
      const handles = (await prisma.conceptFact.findMany({ where: { userId, conceptId: c.id }, select: { handle: true } })).map((h) => h.handle);
      let moved = false;
      for (let tries = 0; !moved && tries < HANDLE_TRIES; tries++) {
        const [handle] = nextHandles(handles, "F", 1);
        handles.push(handle);
        try {
          moved = await casFact(userId, d.id, (f) => (f.conceptId === d.conceptId && f.dupOfId === y.id ? { conceptId: c.id, handle, revFrom: c.cardRev + 1, setId: null, setPos: null } : null));
          if (!moved) break;
        } catch (err) {
          if (!isUniqueViolation(err)) throw err;
        }
      }
      if (!moved) { console.warn(`[concept-merge-rehome] the copy ${d.id} of ${y.id} did not move onto ${c.id}`); continue; }
    }
    for (const o of copies.filter((f) => f.id !== d.id)) await casFact(userId, o.id, (f) => (f.dupOfId === y.id ? { dupOfId: d.id } : null));
    const keep = await prisma.conceptFact.findFirst({ where: { id: d.id, userId }, select: FACT });
    if (!keep || keep.conceptId !== c.id) continue;
    const row = await standRow(userId, keep, [y], c);
    if (row.back) t.rowsBack++;
    if (await casFact(userId, d.id, (f) => (f.conceptId === c.id && f.dupOfId === y.id ? { status: "verified", dupOfId: null, tier: stronger(f.tier, row.tier ?? f.tier) } : null))) t.promoted++;
  }

  // (iv) a soft set link to a leaving set
  for (const f of staying.filter((x) => x.setId !== null && leavingSets.has(x.setId))) {
    if (await casFact(userId, f.id, (x) => (x.setId !== null && leavingSets.has(x.setId) && !leaving(x) ? { setId: null, setPos: null } : null))) t.setsCleared++;
  }
}
