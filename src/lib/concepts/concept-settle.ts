/**
 * The rooms of an upload and its one tier settle, pure (P9b Must 1, the Hämatologie run of
 * 2026-09-28; FID-5, P9c; FID-6, P9d; docs/concepts-settle.md, „Stufenabgleich (settle)“). A
 * builder call keeps what fits the rooms of its call — its units, the call, the figure taps, the
 * upload's tiers — and HOLDS the rest (`cap_held`, the builder's tier in the note, `heldNote`).
 * After the last builder,
 * repair and gap reduce, `settleTiers` ranks every anchored, verified, figure-pending and held fact
 * of the upload ONCE against the caps. Every memory row the upload introduces counts inside its
 * tier's cap: only a Kern's core facts stay on top, and a list he recalls by name is a set row at
 * `facts.setRowSlots` whose bare members get no row. The ranking — kinds, the band, the parts of
 * a set, the candidates' order — is `concept-settle-rank.ts`, who studies through whom
 * `concept-settle-members.ts` [P9g], the passes `concept-settle-passes.ts` [P9h5]. The same facts in any builder order get
 * the same tiers.
 *
 * Also here: the room a builder call is told (`builderRoomOf`, [P9e] a gap call's per page:
 * `gapRoomOf`) and which figure facts cost one of his taps (`countsAsFigure`); which copy of a
 * near-duplicate dedupe keeps is `concept-fact-dedupe.ts › preferCopy` [P9e], what he studies per
 * topic `concept-settle-coverage.ts › studiedCoverage`; what the settle reads and returns is
 * `concept-settle-types.ts` [P9e]; [owner preview, 2026-10-19] which units a studied place needs a card for `studiedUnitsOf`.
 * Pure: no I/O; the team reducers write what the settle decides, row by row.
 */
import type { Tier } from "@/lib/concepts/concept-facts";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { isFigureAnchor } from "@/lib/concepts/concept-anchor";
import { candidatesOf, placeFixed, runPasses, settleState } from "@/lib/concepts/concept-settle-passes";
import type { FactCaps, PlanUnit } from "@/lib/concepts/concept-knowledge";
import type { Refill, SettleFact, SettleSet, SettleUnit, SettleUpdate, Settlement } from "@/lib/concepts/concept-settle-types";

// SECTIONS (grep "^// §"):
//   §1 Rooms and notes · §2 The settle · §3 The refill after verification (studied coverage: `concept-settle-coverage.ts`)
//   §4 Who needs a card

// §1 Rooms and notes

/** Why a builder call held a fact: over its unit's, the call's, the figure taps', its tier's or [P9e] its gap page's room. */
export type HeldRoom = "unit" | "call" | "figure" | "tier" | "page";
/** A held fact's note: its soft slot reasons, then `cap_held:<builder tier>:<room>`. */
export const heldNote = (tier: Tier, room: HeldRoom, note: string | null): string => [note, `cap_held:${tier}:${room}`].filter(Boolean).join(",");
/** The note without its held token (the soft reasons stay for the verifier). */
export const unheldNote = (note: string | null | undefined): string | null =>
  (note ?? "").split(",").filter((x) => x && !x.startsWith("cap_held:")).join(",") || null;
/** Held, or dropped for a cap: `cap_held:…`, `cap`, `cap:T3`, `cap_unit:T1`, `cap_figure:T2`, `cap_call`, `cap_set`. */
export const isCapNote = (note: string | null | undefined): boolean => /(?:^|,)cap(?:_[a-z]+)?(?::|,|$)/.test(note ?? "");
/** The builder's tier of a stored fact: a held note's, a settled one's (`settledNote`) or a pre-P9b
 *  `demoted:` note's, else its tier. */
export function builderTierOf(tier: Tier, note: string | null | undefined): Tier {
  const m = /(?:^|,)(?:cap_held|settled|demoted):(T[123])/.exec(note ?? "");
  return m ? (m[1] as Tier) : tier;
}
/** A kept fact's note once the settle moved its tier or unheld it: `settled:<builder tier>` keeps
 *  the builder's tier readable, so a settle retried after a partial write ranks the same facts to
 *  the same places (P9b review); [P9h4, SYS-9] a verdict keeps the token (`settledToken`) for the refill. */
export const settledNote = (builderTier: Tier, note: string | null): string =>
  /(?:^|,)settled:T[123]/.test(note ?? "") ? (note as string) : [note, `settled:${builderTier}`].filter(Boolean).join(",");
export const settledToken = (note: string | null | undefined): string | null => /(?:^|,)(settled:T[123])/.exec(note ?? "")?.[1] ?? null;

/** A page whose body is no text: textless, or body-sparse (`concept-page-model.ts › BODY_SPARSE_WORDS`). */
export const sparseBody = (page: { textless: boolean; bodySparse?: boolean } | undefined): boolean => page?.textless === true || page?.bodySparse === true;
/**
 * Does a figure-path fact cost one of his taps (P9b Must 5, Should 2)? A figure anchor („[Abbildung
 * S. n: …]“), or a fact of a textless or body-sparse page. A fragment read on a text slide or an
 * unconfirmed table read also waits for his tap, but never takes a real figure's place.
 */
export const countsAsFigure = (anchor: string, page: { textless: boolean; bodySparse?: boolean } | undefined): boolean =>
  isFigureAnchor(anchor) || sparseBody(page);

/** What a builder call may still write; code holds the rest (`cap_held`) for the settle. [P9e, Must 6]
 *  `perPage`: a gap call's room on each of its gap pages (`gapRoomOf`; a set takes one place, its members
 *  none, so a cause list stays with its parent), none on any other page. */
export interface BuilderRoom { call: number; perKern: number; perUnit: number; perPage?: number }
/**
 * The room of a builder call over `units` (P9b Must 1c): each unit's cap (facts.perKernUnit /
 * perUnit) less the admitted plain facts it keeps (`stored` by unit id; [P9c] a set one, its members
 * none, as in the settle); per Kern and other units the emptiest's room (the prompt names one number
 * each); the call the smaller of facts.perBuilderCall and the units' sum. Never below 1.
 */
export function builderRoomOf(
  units: readonly Pick<PlanUnit, "id" | "kern">[], stored: ReadonlyMap<string, number> = new Map(), f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts,
): BuilderRoom {
  const left = (u: Pick<PlanUnit, "id" | "kern">) => Math.max(0, (u.kern ? f.perKernUnit : f.perUnit) - (stored.get(u.id) ?? 0));
  const most = (kern: boolean, cap: number) => { const r = units.filter((u) => u.kern === kern).map(left); return r.length ? Math.max(...r) : cap; };
  const sum = units.reduce((n, u) => n + left(u), 0);
  return { call: Math.max(1, Math.min(f.perBuilderCall, sum)), perKern: Math.max(1, most(true, f.perKernUnit)), perUnit: Math.max(1, most(false, f.perUnit)) };
}

/** [P9e, Must 6] A gap page keeps at most this many facts of its call. */
export const GAP_PAGE_ROOM_MAX = 4;
/**
 * [P9e, Must 6] A gap call's room over `pages` gap pages: each page its own share of the call's room,
 * ⌊call ÷ pages⌋ within [1, `GAP_PAGE_ROOM_MAX`], and the call no more than its pages hold. The third
 * Hämatologie run's gap call (8 pages, one room of 16) wrote 8 facts on one table and 8 restating
 * covered slides, and 7 of its pages got nothing; now each of the 8 gets 2.
 */
export function gapRoomOf(room: BuilderRoom, pages: number): BuilderRoom {
  const n = Math.max(1, Math.floor(pages));
  const perPage = Math.max(1, Math.min(GAP_PAGE_ROOM_MAX, Math.floor(room.call / n)));
  return { ...room, call: Math.max(1, Math.min(room.call, perPage * n)), perPage };
}

// §2 The settle

/**
 * The upload's one tier settle (P9b Must 1b; FID-5, P9c; FID-6, P9d): every memory row the upload
 * introduces counts inside its tier's cap.
 *
 * Fixed first: locked facts and set rows keep tier and status and fill the rooms; the first core
 * fact of every core facet of a Kern unit is T1 on top of the caps within its unit's room (a locked
 * one on T1 holds its facet), never an outline fact (a Kern with no real definition waits); a
 * set-like Kern (`fillsCore`) has its set row as its core (`coreSets`), [P9e, FID-4a] on top too.
 * Every other fact is a candidate at one slot — extra core facts, a non-askable set's members and
 * every claim member of an askable set (`setPartsOf`; FID-6: sets are divisible) — and so is every
 * askable set's row at `facts.setRowSlots`, carrying its members without a row of their own
 * (`noRow`). The parts of a set share ONE slot of their unit, as in the builder's rooms.
 *
 * [P9e, Must 2] A unit named after a member of another unit's list (`memberUnitsOf`) buys no breadth
 * of its own: its facts rank as that list's claims in the list's unit (its slot, its pair), and one
 * that only restates the member stays in the library; two readings of one statement on a page
 * (`nestedTwinsOf`) take one studied slot, the other units studied through it; a fact that says
 * nothing beyond its SUBJECT, an outline fact and a set row of outline members only go to T3;
 * [call 4] an example buys a Reader-T1 unit's first row only as its last resort; [call 5] a
 * Reader-T3 unit's candidate reaches T2 at most — its own unit's tier, also when it ranks in a list's
 * unit (review P9E-COR-3). [P9f, call 2] An acronym expansion (`spellsAcronym`) without a QUALIFIER ranks
 * as a name (`NAME_RANK`, never a defining fact) unless it is its unit's only fact he can study (the QUALIFIER
 * carve-out is the settle slot's reading, beyond call 2's text: OPEN in the P9f errata); [P9g, Should 1] so does a
 * bare chart number (`namesOf`). [P9g, Must 3; call 1] A line of rule 11's definition-lines set is a plain fact for the
 * core rule: a Kern's first of its facet is on top, its other lines ride the core row (`readersOf`: library only).
 *
 * Passes fill T1, T2, T3: a candidate takes its builder's tier or a lower one — a band fact and what
 * buys a Reader-T1 unit its first studied row may take T1 —; each pick is the first by
 * `concept-settle-rank.ts › candidateOrder`, never by status or builder order. A studied tier needs
 * its slots, the unit's room and, for taps, the figure allowance; else the candidate falls to T3,
 * the library, bounded only by `caps.t3PerPage` text facts a page ([P9e, FID-7] no upload total).
 * What finds no place is dropped with `cap:<builder tier>` (`cap_figure:` for the taps), a set row
 * with its rowless members (`droppedSets`). A held fact kept becomes anchored (or figure-pending)
 * and is `promoted`; a kept fact whose tier moved or that was held keeps its builder's tier in the
 * note (`settledNote`), so a retry after a partial write converges. [P9h5, R17] The passes — the state and the closures they
 * share, the fixed places, the candidates, the passes over T1, T2, T3 — are `concept-settle-passes.ts`; this writes the updates.
 */
export function settleTiers(
  facts: readonly SettleFact[], units: readonly SettleUnit[], caps: FactCaps,
  o: { sets?: readonly SettleSet[]; f?: Pick<ConceptPolicy["facts"], "setRowSlots"> } = {},
): Settlement {
  const st = settleState(facts, units, caps, { sets: o.sets ?? [], rowSlots: (o.f ?? CONCEPT_POLICY.facts).setRowSlots, builderTier: (f) => builderTierOf(f.tier, f.note) });
  placeFixed(st);
  runPasses(st, candidatesOf(st));
  const { all, placed, onTop, why, builderTier, membersOf, setTiers, coreSets, noRow, tierUse, memberUnits } = st;

  const updates: SettleUpdate[] = [];
  const promoted: string[] = [];
  const counts: Settlement["counts"] = { T1: 0, T2: 0, T3: 0, core: 0, figure: 0, promoted: 0, dropped: 0 };
  for (const f of all) {
    const tier = placed.get(f.id);
    if (tier) {
      if (onTop.has(f.id)) counts.core++; else counts[tier]++;
      if (f.locked) continue;
      const held = f.status === "cap_held";
      const status = held ? (f.figure ? "figure_pending" : "anchored") : (f.status as SettleUpdate["status"]);
      if (status === "figure_pending") counts.figure++;
      if (held && status === "anchored") promoted.push(f.id);
      const kept = held ? unheldNote(f.note) : f.note;
      const note = held || tier !== builderTier(f) ? settledNote(builderTier(f), kept) : kept;
      if (tier !== f.tier || status !== f.status || note !== f.note) updates.push({ factId: f.id, tier, status, note });
      continue;
    }
    counts.dropped++;
    updates.push({ factId: f.id, tier: builderTier(f), status: "dropped", note: `${why.get(f.id) ?? "cap"}:${builderTier(f)}` });
  }
  counts.promoted = promoted.length;
  const droppedSets = [...membersOf.keys()].filter((id) => !(id in setTiers)).sort();
  return {
    updates, promoted, tiers: Object.fromEntries(placed), counts, setTiers, coreSets: coreSets.sort(), droppedSets, noRow, slots: { ...tierUse },
    memberUnits: Object.fromEntries([...memberUnits].map(([id, m]) => [id, m.setId])),
  };
}

// §3 The refill after verification

/**
 * [P9f, Should 1] The refill at c2 (`src/lib/team/team-knowledge-settle.ts › refillFreedSlots`, no call): the
 * T1/T2 slots verification freed (a dropped fact, an anchored one that teaches nothing, a set row whose
 * members it dropped) go to the library's verified facts (`open`, on T3) as the settle places them, every
 * other fact `locked`, as a Kern repair is settled. Only rises are kept: nothing locked moves, nothing
 * drops. The fourth Hämatologie run left 3 of 28 T1 slots studying nothing.
 */
export function refillTiers(facts: readonly SettleFact[], units: readonly SettleUnit[], caps: FactCaps, open: ReadonlySet<string>,
  o: { sets?: readonly SettleSet[]; f?: Pick<ConceptPolicy["facts"], "setRowSlots"> } = {}): Refill {
  const r = settleTiers(facts.map((f) => ({ ...f, locked: !open.has(f.id) })), units, caps, o);
  const was = new Map(facts.map((f) => [f.id, f.tier]));
  const rises = (t: Tier, from: Tier | undefined) => t !== "T3" && from === "T3";
  return {
    updates: r.updates.filter((u) => open.has(u.factId) && u.status !== "dropped" && rises(u.tier, was.get(u.factId))),
    setTiers: Object.fromEntries(Object.entries(r.setTiers).filter(([id, t]) => rises(t, (o.sets ?? []).find((x) => x.id === id)?.tier))),
    left: { T1: Math.max(0, caps.t1 - r.slots.T1), T2: Math.max(0, caps.t2 - r.slots.T2) },
  };
}

// §4 Who needs a card

/**
 * [owner preview, 2026-10-19] The units `tiers` give a studied place (a fact on T1 or T2 — on top, a set row's rider or a plain
 * one). Each needs its card: its memory rows come only with it (`concept-fact-store.ts › commitCardRevision`), and only a
 * `pending` unit is committed (`src/lib/team/team-code-roles.ts › completeUnits`), yet a build that failed with nothing stored
 * leaves its units `unbuilt` (`src/lib/team/team-builder-failed.ts › builderFailed`) while a gap build may still file their
 * facts: the Entwicklungspsychologie preview's Heritabilität (its one-unit build failed twice, gap:1 filed its p17 definition,
 * the settle gave it the 3rd of 8 T1 slots, the verifier confirmed it) had no card and so no memory row — its slot studied
 * nothing. c2's refill reads it over the facts that still hold a place after every verdict and sets these units `pending`
 * (`src/lib/team/team-knowledge-settle.ts › refillFreedSlots`).
 */
export function studiedUnitsOf(tiers: Readonly<Record<string, Tier>>, facts: readonly { id: string; conceptId: string }[]): string[] {
  return [...new Set(facts.filter((f) => tiers[f.id] === "T1" || tiers[f.id] === "T2").map((f) => f.conceptId))].sort();
}
