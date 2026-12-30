/**
 * [P9c review] A unit's set and member rows kept to the set rule at every card commit
 * (`concept-fact-store.ts › commitCardRevision`, after `introduceUnits`; docs/concepts-schedule.md ›
 * „Roles“). `introduceUnits` only adds rows and keeps one that exists (P2002), so a set that becomes
 * a UNIT set after its first commit (his taps confirm its members) or stops being one (a verifier
 * drop, a „Stimmt nicht“) would keep a member's fact row beside the new set row, a live set row
 * beside its members' new rows, or a set row `retireMemberRows` muted while its members are rowless.
 * Here, by `concept-fact-rows.ts › setRowPlan` over the unit's live members: a unit set's row and the
 * fact row of every member with a row of its own are unmuted; the fact row of a member studied
 * through its set, and the row of every other set (dropped or muted ones too), are muted. Only
 * `muted` and the version change (`concept-memory-store.ts › setRowsMuted`): both dates stay, so the
 * plan returns as it was (root rule 4). Only set members' fact rows are touched — a row muted for
 * its fact's sake (dropped, retired, muted) belongs to a fact that is not live and stays muted.
 *
 * A member's cue or closed item books on the row it had when it was drafted
 * (`team-items-reads.ts › bookingOf`); when that row changes, its `targets.primary` moves to the
 * member's current one — its own row, or its set's for a member without one — so its next answer
 * reaches a row that is scheduled. Answers already given stay where they were signalled.
 *
 * [P9d review FID-3/FID-4] Also read at every commit: whether a Kern's core row may be introduced
 * (`kernCoreReady`) — the pages its core facts stand on decide whether they are real definitions.
 */
import { prisma, readOrParts } from "@/lib/db";
import { isCoreFactOf, pictureRead, type CardKind } from "@/lib/concepts/concept-facts";
import { definitionLinesOf, hasCoreToAsk, listMember, setRowPlan, soleCoreFactOf, type CoreCandidate, type RowMember } from "@/lib/concepts/concept-fact-rows";
import { setRowsMuted } from "@/lib/concepts/concept-memory-store";
import { targetsOf } from "@/lib/concepts/concept-memory-events";

/** A stored set as the reconcile reads it (every status). */
export interface ReconcileSet { id: string; muted: boolean; status: string }
export interface RowChanges {
  facts: { mute: string[]; unmute: string[] };
  sets: { mute: string[]; unmute: string[] };
  /** Each live member's memory unit: its own fact row, or its set's (`bookingOf`'s rule). */
  booking: Map<string, { kind: "fact" | "set"; id: string }>;
}
export interface ReconcileResult { facts: number; sets: number; items: number }

/** Which rows of a unit's sets and live members the set rule wants muted or unmuted, and where each
 *  live member's items book. Pure. */
export function rowChangesOf(sets: readonly ReconcileSet[], members: readonly RowMember[]): RowChanges {
  const plan = setRowPlan(sets.filter((s) => s.status !== "dropped"), members);
  const out: RowChanges = { facts: { mute: [], unmute: [] }, sets: { mute: [], unmute: [] }, booking: new Map() };
  for (const m of members) {
    if (!m.setId || !m.live) continue;
    out.facts[plan.rowless.has(m.id) ? "mute" : "unmute"].push(m.id);
    out.booking.set(m.id, plan.unitSets.has(m.setId) && plan.rowless.has(m.id) ? { kind: "set", id: m.setId } : { kind: "fact", id: m.id });
  }
  for (const s of sets) out.sets[plan.unitSets.has(s.id) ? "unmute" : "mute"].push(s.id);
  return out;
}

/** The unit's set and member rows to the set rule, and its members' item bookings (see the file
 *  header). Idempotent: only rows and items that differ change; an item a concurrent write moved on
 *  (version) is left for the next commit. `members`: the unit's own facts, `live` = teachable and not
 *  muted. */
export async function reconcileSetRows(userId: string, conceptId: string, members: readonly RowMember[]): Promise<ReconcileResult> {
  const sets = await prisma.conceptFactSet.findMany({ where: { userId, conceptId }, select: { id: true, muted: true, status: true } });
  if (!sets.length) return { facts: 0, sets: 0, items: 0 };
  const c = rowChangesOf(sets, members);
  const facts = await setRowsMuted(userId, "fact", c.facts.mute, true) + await setRowsMuted(userId, "fact", c.facts.unmute, false);
  const setRows = await setRowsMuted(userId, "set", c.sets.mute, true) + await setRowsMuted(userId, "set", c.sets.unmute, false);
  const ids = [...c.booking.keys()];
  if (!ids.length) return { facts, sets: setRows, items: 0 };
  const setOf = new Map(members.map((m) => [m.id, m.setId]));
  const items = await readOrParts(ids.map((id) => ({ targets: { contains: id } })),
    (OR) => prisma.conceptItem.findMany({ where: { userId, family: { not: "set_recall" }, OR }, select: { id: true, targets: true, version: true } }));
  let moved = 0;
  for (const it of new Map(items.map((x) => [x.id, x])).values()) {
    const t = targetsOf(it.targets), factId = t.facts.length === 1 ? t.facts[0] : null;
    const want = factId ? c.booking.get(factId) : undefined, at = t.primary;
    if (!factId || !want || !at) continue;
    // Only an item that asks this one member: it books on the member's own row or on its set's.
    const asksMember = (at.kind === "fact" && at.id === factId) || (at.kind === "set" && at.id === setOf.get(factId));
    if (!asksMember || (at.kind === want.kind && at.id === want.id)) continue;
    let raw: Record<string, unknown> = {};
    try { raw = JSON.parse(it.targets) as Record<string, unknown>; } catch { continue; }
    moved += (await prisma.conceptItem.updateMany({
      where: { id: it.id, userId, version: it.version }, data: { targets: JSON.stringify({ ...raw, primary: want }), version: { increment: 1 } },
    })).count;
  }
  return { facts, sets: setRows, items: moved };
}

/**
 * [P9d review FID-3/FID-4] Does a Kern have a core to ask (`concept-fact-rows.ts › hasCoreToAsk` over
 * its teachable, unmuted `facts` and the pages they stand on)? `commitCardRevision` introduces its core
 * row only then: a Kern whose only core fact is a section-overview line waits, and a set-like Kern is
 * studied through its set row. A later commit that lands a real definition (a repair, his tap) introduces
 * the row then. [P9f, call 3] `sole`: its only askable core fact (`› soleCoreFactOf`), which the core row
 * carries in place of a fact row. [P9g, call 1] A definition line of rule 11's set counts as a plain fact
 * (`› listMember` over the unit's `› definitionLinesOf`): the rule reads all of `facts`, so it sees the set.
 * [P9h, decision 2] Each fact's `anchorKind` (`concept-fact-store.ts › commitCardRevision` selects it): one read
 * from a picture counts only as a definition, an assumption or a formula (`concept-facts.ts › PICTURE_CORE_TYPES`).
 */
export async function kernCoreReady(userId: string, kind: CardKind, facts: readonly (CoreCandidate & { id: string })[]): Promise<{ ready: boolean; sole: string | null }> {
  // Only a core fact's page can decide: the other facts need no read.
  const lines = definitionLinesOf(facts);
  const core = facts.filter((f) => isCoreFactOf(kind, { facet: f.facet, type: f.type, setMember: listMember(f, lines), pictureRead: pictureRead(f.anchorKind) }));
  if (!core.length) return { ready: false, sole: null };
  const pairs = core.flatMap((f) => (f.sourceId ? [{ sourceId: f.sourceId, page: f.page }] : []));
  const pages = pairs.length ? await prisma.conceptSourcePage.findMany({ where: { userId, OR: pairs }, select: { sourceId: true, page: true, text: true, title: true } }) : [];
  const byKey = new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, { text: p.text, title: p.title }]));
  return { ready: hasCoreToAsk(kind, facts, byKey), sole: soleCoreFactOf(kind, facts, byKey) };
}
