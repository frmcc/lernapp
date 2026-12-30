/**
 * The rows and flags his tracking taps write (`concept-tracking.ts › applyTracking`, P13; split out of it in the P13
 * review): a memory row muted or unmuted, a fact's or a set's flag, the sweep-only rows' `updatedAt` kept around a tap's
 * writes, the Kern core rule of a team unit, and when a concept counts as muted.
 *
 * One CAS per row, ≤ 2 re-reads, then „busy“; never a `$transaction` (root rule 5), never a date (root rule 4), and never
 * one of a `Concept`'s ladder columns (book §3.2, D5: under engine "team" a lane-„ladder“ concept's tracking, Stufe, both
 * dates, exam columns, ride scores and `version` are what a flip back resumes from).
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { setRowPlan } from "@/lib/concepts/concept-fact-rows";
import { CARD_KINDS, isTeachable, type AnchorLevel, type CardKind, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import { UNIT_BUILDING_STATES } from "@/lib/concepts/concept-library-taps";
import { kernCoreReady } from "@/lib/concepts/concept-row-reconcile";

/** One CAS and up to two re-reads. */
export const CAS_TRIES = 3;
/** A unit still being built: no tap until its build commit landed (`concept-library-taps.ts › UNIT_BUILDING_STATES`). */
export const isBuilding = (buildState: string): boolean => UNIT_BUILDING_STATES.includes(buildState);
/** A fact's note as its comma-joined parts. */
export const noteParts = (note: string | null | undefined): string[] => (note ?? "").split(",").map((p) => p.trim()).filter(Boolean);

export const FACT_SELECT = {
  id: true, conceptId: true, status: true, type: true, facet: true, subject: true, relation: true, value: true, qualifier: true, keySlot: true,
  anchor: true, anchorKind: true, sourceId: true, page: true, setId: true, match: true, framed: true, risk: true, muted: true, version: true,
  verifiedBy: true, note: true, concept: { select: { buildState: true, lane: true, cardRev: true } },
} as const;
export const readFact = (userId: string, id: string) => prisma.conceptFact.findFirst({ where: { id, userId }, select: FACT_SELECT });
export type FactRow = NonNullable<Awaited<ReturnType<typeof readFact>>>;
export const teachable = (f: { status: string; type: string; match: string; framed: boolean; risk: boolean }): boolean =>
  isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });

export const readConcept = (userId: string, id: string) => prisma.concept.findFirst({
  where: { id, userId, mergedIntoId: null },
  select: {
    id: true, lane: true, kern: true, kernLocked: true, tracked: true, dialsAdoptedAt: true, buildState: true, version: true,
    lecture: { select: { uploadId: true } },
  },
});
export type ConceptRow = NonNullable<Awaited<ReturnType<typeof readConcept>>>;
export const coreRowOf = (userId: string, conceptId: string) => prisma.conceptMemory.findFirst({ where: { userId, unitKind: "core", unitId: conceptId }, select: { muted: true } });

/**
 * Is a concept muted („Nicht mehr abfragen“, the library's `ConceptDetailView.muted`)? Over its taught facts and its core
 * row. Team: it has a taught fact and all of them are muted, else its core row is. Ladder (adopted, or never: its tracking
 * columns are the ladder's, P13 review DS-01): no taught fact of it is live, and — a Kern — its core row is muted, or —
 * not Kern — it has a taught fact (an unplanned Kern's core is muted without him muting it).
 */
export function conceptMuted(c: { lane: string; kern: boolean }, taught: readonly { muted: boolean }[], core: { muted: boolean } | null | undefined): boolean {
  if (c.lane === "team") return taught.length ? taught.every((f) => f.muted) : !!core?.muted;
  if (taught.some((f) => !f.muted)) return false;
  return c.kern ? !!core?.muted : taught.length > 0;
}

/** A memory row muted or unmuted by a CAS on `version` (+1, a sweep-only row's `updatedAt` kept), a core row still at
 *  version 0 by a CAS on (version 0, muted) without a bump: an adopted core on its copied dates stays one (P12's realign
 *  skips `COPIED_CORE`). False: so already; "none": no row. */
export async function writeRowMuted(userId: string, ref: { unitKind: string; unitId: string }, muted: boolean): Promise<boolean | "none" | "busy"> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const row = await prisma.conceptMemory.findFirst({ where: { userId, ...ref }, select: { id: true, unitKind: true, muted: true, version: true, sweepOnly: true, updatedAt: true } });
    if (!row) return "none";
    if (row.muted === muted) return false;
    const keep = row.sweepOnly ? { updatedAt: row.updatedAt } : {};
    const cas = row.unitKind === "core" && row.version === 0
      ? await prisma.conceptMemory.updateMany({ where: { id: row.id, userId, version: 0, muted: !muted }, data: { muted, ...keep } })
      : await prisma.conceptMemory.updateMany({ where: { id: row.id, userId, version: row.version }, data: { muted, version: { increment: 1 }, ...keep } });
    if (cas.count) return true;
  }
  return "busy";
}

/** A fact's columns by a CAS on `version` (+1); `patch` sees the fresh row (null: nothing to write; `row` null: gone). */
export async function casFact(userId: string, id: string, patch: (f: FactRow) => Prisma.ConceptFactUpdateManyMutationInput | null): Promise<{ wrote: boolean; row: FactRow | null } | "busy"> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const f = await readFact(userId, id);
    const data = f ? patch(f) : null;
    if (!f || !data) return { wrote: false, row: f };
    if ((await prisma.conceptFact.updateMany({ where: { id, userId, version: f.version }, data: { ...data, version: { increment: 1 } } })).count) return { wrote: true, row: f };
  }
  return "busy";
}

/** Runs `write` (commit, row step, retire, core rule) and gives each sweep-only row of `conceptIds` its `updatedAt` back —
 *  the day view's demotion time (`concept-plan-queries.ts › dayView`) — by a CAS on the version after, also on a throw. */
export async function withSweepTimes<T>(userId: string, conceptIds: readonly string[], write: () => Promise<T>): Promise<T> {
  const before = await prisma.conceptMemory.findMany({ where: { userId, conceptId: { in: [...new Set(conceptIds)] }, sweepOnly: true }, select: { id: true, updatedAt: true } });
  try {
    return await write();
  } finally {
    const was = new Map(before.map((r) => [r.id, r.updatedAt.getTime()]));
    const after = was.size ? await prisma.conceptMemory.findMany({ where: { userId, id: { in: [...was.keys()] } }, select: { id: true, updatedAt: true, version: true } }) : [];
    for (const r of after) {
      const at = was.get(r.id) as number;
      if (r.updatedAt.getTime() !== at) await prisma.conceptMemory.updateMany({ where: { id: r.id, userId, version: r.version }, data: { updatedAt: new Date(at) } });
    }
  }
}

/**
 * A concept's facts in (page, ordinal) order, its live ones (teachable, unmuted) and the core its Kern would ask over them
 * (`concept-row-reconcile.ts › kernCoreReady`, its card kind — Definition by default): `coreRule` reads it, and so does a
 * merge's sole core fact (`concept-merge-units.ts › soleCoreOf`, P15 review r2 review RQ-05), so the two never drift.
 */
export async function liveCoreOf(userId: string, conceptId: string, cardKind: string | null) {
  const facts = await prisma.conceptFact.findMany({ where: { userId, conceptId }, orderBy: [{ page: "asc" }, { ordinal: "asc" }], select: FACT_SELECT });
  const live = facts.filter((f) => !f.muted && teachable(f));
  const kind = (CARD_KINDS as readonly string[]).includes(cardKind ?? "") ? (cardKind as CardKind) : "Definition";
  return { facts, live, core: await kernCoreReady(userId, kind, live) };
}

/**
 * The Kern core rule (lane team, after every tap): the core row is live iff Kern and a core to ask over the teachable,
 * unmuted facts (`› liveCoreOf`); while live, the sole core fact's own row is muted (the core carries it), else every live
 * fact's row follows its fact (muted only where `setRowPlan` studies it through its set). A row that kept changing waits
 * for the next tap. Returns the rows changed.
 */
export async function coreRule(userId: string, conceptId: string): Promise<number> {
  const c = await prisma.concept.findFirst({ where: { id: conceptId, userId, lane: "team", mergedIntoId: null }, select: { kern: true, cardKind: true } });
  if (!c) return 0;
  const { facts, live, core } = await liveCoreOf(userId, conceptId, c.cardKind);
  const coreLive = c.kern && core.ready;
  const sets = await prisma.conceptFactSet.findMany({ where: { userId, conceptId, status: { not: "dropped" } }, select: { id: true, muted: true } });
  const plan = setRowPlan(sets, facts.map((f) => ({ ...f, live: live.includes(f) })));
  let changed = 0;
  const put = async (unitKind: string, unitId: string, muted: boolean) => {
    const r = await writeRowMuted(userId, { unitKind, unitId }, muted);
    if (r === "busy") console.warn(`[concepts/tracking] the ${unitKind} row of ${unitId} kept changing — the next tap sets it`);
    else if (r === true) changed++;
  };
  await put("core", conceptId, !coreLive);
  for (const f of live) await put("fact", f.id, plan.rowless.has(f.id) || (coreLive && f.id === core.sole));
  return changed;
}

/** A fact's own row, then its flag; the row comes back only for a teachable fact. Returns the writes. */
export async function setFactMuted(userId: string, f: FactRow, muted: boolean): Promise<number | "busy"> {
  const row = muted || teachable(f) ? await writeRowMuted(userId, { unitKind: "fact", unitId: f.id }, muted) : false;
  if (row === "busy") return "busy";
  const flag = await casFact(userId, f.id, (x) => (x.muted === muted ? null : { muted }));
  return flag === "busy" ? flag : Number(row === true) + Number(flag.wrote);
}

/** A set's flag by a CAS on the flag (no version), muting its row first; unmuted, the set rule brings its row back. */
export async function setSetMuted(userId: string, setId: string, muted: boolean): Promise<number | "busy"> {
  const first = muted ? await writeRowMuted(userId, { unitKind: "set", unitId: setId }, true) : false;
  if (first === "busy") return "busy";
  return Number(first === true) + (await prisma.conceptFactSet.updateMany({ where: { id: setId, userId, muted: !muted }, data: { muted } })).count;
}
