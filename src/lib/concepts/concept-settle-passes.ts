/**
 * The passes of the upload's one tier settle (`concept-settle.ts › settleTiers`; P9b Must 1, FID-5, FID-6;
 * docs/concepts-settle.md, „Stufenabgleich (settle)“), pure. Split out of `concept-settle.ts` along its size cap (P9h5,
 * R17): the settle's state and the closures its passes share (`settleState`), the fixed places (`placeFixed`: locked
 * facts and rows, a Kern's core facts and a set-like Kern's set row on top), the candidates (`candidatesOf`) and the
 * passes over T1, T2, T3 (`runPasses`). `concept-settle.ts` keeps every export: `settleTiers` runs these four in that
 * order and writes the updates. The ranking is `concept-settle-rank.ts`, who studies through whom
 * `concept-settle-members.ts`. This file never value-imports `concept-settle.ts`: a fact's builder tier comes in as
 * `SettleOptions.builderTier`. Never a fact's status nor the builder order decides a place. [P9h5, X3; call 7] One of the four
 * settle rules passed the replay gate on runs 9–11 and is built: R-form (`candidatesOf`). R-cap and R-slice moved a topic's only
 * studied row out on two lectures each, and [P9h5 review, FID-1] R-pair, run alone on run 10, studied the relative half by
 * pushing another distinction's halves apart („diskret“ T1 → T2, „kontinuierlich“ T2 → T3, the very split SYS10-9 named): none of
 * the three is built (errata of P9h5 part B and its review round). [X4 c] A Kern's set of ≥ 3 named members is its core (`placeFixed`).
 * [P9h6, run-12 S1] Never an acronym's name nor a set named like another unit (`placeFixed`); [P9h6, run-12 S6] a set's id rides a fact
 * candidate only while the set is askable (`candidatesOf`).
 */
import { CORE_FACETS, NON_CORE_TYPES, type Tier } from "@/lib/concepts/concept-facts";
import { normalizeDe } from "@/lib/concepts/concept-normalize";
import { noCoreClaim, saysNothing } from "@/lib/concepts/concept-fact-content";
import {
  bandOf, buysBreadth, candidateOrder, fillsCore, isDefining, lineKinds, namesOf, pageKeyOf, pairNeedOf, setPartsOf, tierRank,
  type RankState, type RankedCandidate,
} from "@/lib/concepts/concept-settle-rank";
import { namedMembersOf } from "@/lib/concepts/concept-set-recall";
import { readersOf } from "@/lib/concepts/concept-settle-members";
import { asksAnyForm } from "@/lib/concepts/concept-cue-forms";
import { misnamedSet } from "@/lib/concepts/concept-kern-handover";
import type { FactCaps } from "@/lib/concepts/concept-knowledge";
import type { SettleFact, SettleSet, SettleUnit } from "@/lib/concepts/concept-settle-types";

// SECTIONS (grep "^// §"):
//   §1 The state · §2 The fixed places · §3 The candidates · §4 The passes

// §1 The state

/** Statuses the settle ranks. */
const RANKED: ReadonlySet<string> = new Set(["anchored", "verified", "figure_pending", "cap_held"]);

/** Why a fact found no place: the caps, or his taps. */
export type DropKind = "cap" | "cap_figure";
/** A candidate of the passes: a plain fact, or a set row with its rowless members (`facts`); `outline`:
 *  library only; [P9e] `restates`: a member-named unit's fact that only restates its member — library
 *  only and outside the page bound (the member carries its words; FID-7: none dropped for a bound). */
export interface Candidate extends RankedCandidate {
  facts: SettleFact[]; outline: boolean; restates?: boolean; figureTaps: number;
  /** [P9h5, X3 R-form] A fact code asks no cue form of (`concept-cue-forms.ts › asksAnyForm`): library only. */
  formless?: boolean;
}

/** What the settle reads beside its facts, units and caps: the live sets, a set row's slots (`facts.setRowSlots`) and a
 *  fact's builder tier (`concept-settle.ts › builderTierOf` over its tier and note). */
export interface SettleOptions { sets: readonly SettleSet[]; rowSlots: number; builderTier: (f: SettleFact) => Tier }

/**
 * The settle's state and the closures its passes share, over the ranked facts (`RANKED`, of a unit the settle reads):
 * the parts of the askable sets (`concept-settle-rank.ts › setPartsOf`), who studies through whom (`concept-settle-members.ts ›
 * readersOf`), the names and kinds the order reads, the rooms used so far — tiers, units, topics, pages, the library's
 * page bound, his taps (`use.figure`) — and the places: `placed` (fact → tier), `onTop` (a Kern's core on top of the
 * caps), `why` (a drop for his taps), `setTiers`, `coreSets`, `noRow`. `placeFact` and `placeSet` are the only writers.
 */
export function settleState(facts: readonly SettleFact[], units: readonly SettleUnit[], caps: FactCaps, o: SettleOptions) {
  const rowSlots = o.rowSlots;
  const unitOf = new Map(units.map((u) => [u.id, u]));
  const all = facts.filter((f) => RANKED.has(f.status) && unitOf.has(f.unitId));
  const setOf = new Map(o.sets.map((x) => [x.id, x]));
  const { membersOf, rowMember, riders } = setPartsOf(all, new Set(o.sets.filter((x) => x.askable).map((x) => x.id)));
  const isRider = (f: SettleFact) => !!f.setId && membersOf.has(f.setId) && !rowMember.has(f.id);
  const byId = new Map(all.map((f) => [f.id, f]));
  const setUnitRaw = (setId: string) => { const x = setOf.get(setId) as SettleSet; return unitOf.has(x.unitId) ? x.unitId : firstOf(membersOf.get(setId) as SettleFact[]).unitId; };
  // [P9e, Must 2] A member-named unit ranks in its list's unit (its facts are that member's claims), nested readings share a slot.
  // [P9g, Must 3; call 1] A Kern's definition line is core (`coreLines`); the core row asks the others (`carried`).
  const { memberUnits, homeUnit, homeSet, twins, coreLines, carried, lineOrder } = readersOf(all, units, membersOf, setUnitRaw, isRider, (id) => !!setOf.get(id)?.askable);

  const tierUse: Record<Tier, number> = { T1: 0, T2: 0, T3: 0 };
  const tierCap: Record<Tier, number> = { T1: caps.t1, T2: caps.t2, T3: caps.t3 };
  const unitUse = new Map<string, number>(), topicUse = new Map<string, number>(), pageUse = new Map<string, number>(), t3PageUse = new Map<string, number>();
  const best = new Map<string, number>(), studiedPages = new Set<string>(), shadowed = new Set<string>();
  const use = { figure: 0 };
  const bump = (m: Map<string, number>, key: string) => m.set(key, (m.get(key) ?? 0) + 1);
  const unitCap = (unitId: string) => ((unitOf.get(unitId) as SettleUnit).kern ? caps.perKernUnit : caps.perUnit);
  /** The parts of a set share one slot of their unit, whichever is studied first. */
  const setUnitsTaken = new Set<string>();
  const unitSlotOf = (setId: string | null) => (setId && setOf.has(setId) && setUnitsTaken.has(setId) ? 0 : 1);
  const roomFor = (unitId: string, setId: string | null) => (unitUse.get(unitId) ?? 0) + unitSlotOf(setId) <= unitCap(unitId);
  const takeUnitSlot = (unitId: string, setId: string | null) => { if (unitSlotOf(setId)) bump(unitUse, unitId); if (setId && setOf.has(setId)) setUnitsTaken.add(setId); };
  const builderTier = o.builderTier;
  // [P9f, call 2; P9g, Should 1] A name (an acronym expansion saying nothing else, a bare chart number) ranks low, unless
  // its unit has nothing else he can study now (`concept-settle-rank.ts › namesOf`).
  const names = namesOf(all, (f) => !f.outline && !f.figure && !saysNothing(f.slots, !!f.setId));
  // [P9g, Should 1; call 3] One set's claim members on a page take their kinds in line order (`› lineKinds`).
  const kind = lineKinds(all, names, isRider);
  const textKey = new Map(all.map((f) => [f.id, normalizeDe(f.text)]));
  const taps = (fs: readonly SettleFact[]) => fs.filter((f) => f.figure && f.figureCap).length;
  function firstOf(fs: readonly SettleFact[]) { return [...fs].sort((a, b) => a.sourceId.localeCompare(b.sourceId) || a.page - b.page || a.id.localeCompare(b.id))[0]; }
  /** [P9f, Should 3] A set row's line: the first of its facts on its page. */
  const firstLine = (fs: readonly SettleFact[], at: SettleFact) => {
    const lines = fs.filter((f) => f.sourceId === at.sourceId && f.page === at.page && f.line !== undefined).map((f) => f.line as number);
    return lines.length ? Math.min(...lines) : undefined;
  };
  const placed = new Map<string, Tier>(), onTop = new Set<string>(), why = new Map<string, DropKind>();
  const setTiers: Record<string, Tier> = {}, coreSets: string[] = [], noRow: string[] = [];
  const studiedAt = (unitId: string, tier: Tier) => best.set(unitId, Math.min(best.get(unitId) ?? 9, tierRank(tier)));
  /** A row of a unit placed: its best tier, studied page, spread. */
  const mark = (unitId: string, at: SettleFact, tier: Tier) => {
    studiedAt(unitId, tier);
    if (tier !== "T3") studiedPages.add(pageKeyOf(at));
    bump(topicUse, (unitOf.get(unitId) as SettleUnit).lectureId); bump(pageUse, pageKeyOf(at));
  };
  /** A fact placed: its slot (not on top), its unit's room (studied) or page (T3); [P9e, Must 2c] a studied
   *  one shadows its nested twins, whose units count as studied through it. */
  const placeFact = (f: SettleFact, tier: Tier, top = false) => {
    const unitId = homeUnit(f.unitId);
    placed.set(f.id, tier); use.figure += taps([f]);
    if (top) onTop.add(f.id); else tierUse[tier]++;
    if (tier !== "T3") takeUnitSlot(unitId, homeSet(f)); else if (!f.figure && !carried.has(f.id)) bump(t3PageUse, pageKeyOf(f));
    mark(unitId, f, tier);
    if (tier !== "T3") for (const id of twins.get(f.id) ?? []) { shadowed.add(id); studiedAt(homeUnit((byId.get(id) as SettleFact).unitId), tier); }
  };
  const setUnit = (setId: string) => homeUnit(setUnitRaw(setId));
  /** A set row placed with its riders: `setRowSlots` slots (none on top), one on T3. */
  const placeSet = (setId: string, tier: Tier, top = false) => {
    const rs = riders.get(setId) as SettleFact[], unitId = setUnit(setId);
    for (const f of rs) { placed.set(f.id, tier); noRow.push(f.id); if (top) onTop.add(f.id); }
    setTiers[setId] = tier; use.figure += taps(rs);
    if (!top) tierUse[tier] += tier === "T3" ? 1 : rowSlots;
    if (tier !== "T3") takeUnitSlot(unitId, setId);
    mark(unitId, firstOf(rs.length ? rs : membersOf.get(setId) as SettleFact[]), tier);
  };
  return {
    caps, rowSlots, units, unitOf, all, setOf, membersOf, rowMember, riders, isRider, byId, setUnitRaw, setUnit,
    memberUnits, homeUnit, homeSet, twins, coreLines, carried, lineOrder,
    tierUse, tierCap, unitUse, unitCap, topicUse, pageUse, t3PageUse, best, studiedPages, shadowed, use, roomFor, builderTier, names, kind, textKey, taps, firstOf, firstLine,
    placed, onTop, why, setTiers, coreSets, noRow, placeFact, placeSet,
  };
}
/** The settle's state (`settleState`). */
export type SettleState = ReturnType<typeof settleState>;

// §2 The fixed places

/**
 * Fixed first (`concept-settle.ts › settleTiers`): locked facts and set rows keep tier and status and fill the rooms (review
 * P9D-COR-5: before anything new; a locked T1 core fact holds its facet on top, a locked row with any member its locked riders'
 * best tier, else its stored one); then the first core fact of every core facet of a Kern unit, T1 on top within its unit's
 * room, never an outline fact; then a set-like Kern's row (`fillsCore`, no core fact of its own: `coreSets`), [P9e, FID-4a] T1
 * on top within its unit's room and, for riders on the figure path, his taps. [P9h6, run-12 S1] A core fact never says only what
 * `concept-fact-content.ts › noCoreClaim` rules out (read from the fact's slots and QUALIFIER, so neither a stored core flag of an
 * older reduce nor a definition line, `coreLines`, puts an acronym's name on top: run 12's „HIV: Human Immundeficiency Virus“),
 * and a set named like another unit and not like its own is no set-like Kern's core (`concept-kern-handover.ts › misnamedSet`).
 */
export function placeFixed(st: SettleState): void {
  const { all, units, membersOf, riders, setOf, unitOf, kind, textKey, coreLines, lineOrder, isRider, setUnit, placeFact, placeSet, roomFor, placed, setTiers, coreSets, caps, taps, use } = st;
  // A set-like Kern (`fillsCore`, no core fact of its own) has its set's row as its core; [P9h5, X4 c; call 4] so has one whose set
  // has ≥ 3 members he recalls by name (`concept-set-recall.ts › namedMembersOf`; an ordered set's by its recall), whatever their
  // facet, TYPE or layer: run 10's Forschungsprozess (10 transcript steps, a GAP at c2), run 11's I–IV typology (handed over) and
  // run 9's „4 Blutgruppen“ (AB0's core was the count line „4 Blutgruppen“, then the hand-over to Thrombozyten).
  const coreSetOf = (setId: string, coreUnits: ReadonlySet<string>) => {
    const unitId = setUnit(setId), u = unitOf.get(unitId) as SettleUnit, ms = membersOf.get(setId) as SettleFact[];
    return u.kern && !coreUnits.has(unitId) && !misnamedSet(setOf.get(setId) ?? { unitId }, units) && fillsCore(u.kind, ms, namedMembersOf(ms.map((m) => ({ ...m.slots, type: m.type, outline: m.outline, pos: m.pos })), !!setOf.get(setId)?.ordered));
  };
  // Fixed: locked facts and rows (a row with any member: its locked riders' best tier, else its stored one).
  const lockedSets = new Map<string, Tier>();
  const bestTier = (fs: readonly SettleFact[]) => fs.map((f) => f.tier).sort((x, y) => tierRank(x) - tierRank(y))[0];
  for (const [setId, ms] of membersOf) {
    const rs = (riders.get(setId) as SettleFact[]).filter((f) => f.locked);
    if (ms.some((f) => f.locked)) lockedSets.set(setId, rs.length ? bestTier(rs) : setOf.get(setId)?.tier ?? bestTier(ms.filter((f) => f.locked)));
  }
  const lockedPlain = all.filter((f) => f.locked && !isRider(f));
  // The first core fact of every core facet, T1 on top within its Kern unit's room (a locked one on T1 holds it).
  const facetRank = (f: SettleFact) => CORE_FACETS[(unitOf.get(f.unitId) as SettleUnit).kind].indexOf(f.facet);
  const claim = (f: SettleFact) => !noCoreClaim({ type: f.type, facet: f.facet, subject: f.slots.subject, relation: f.slots.relation, value: f.slots.value, qualifier: f.slots.qualifier });
  const core = all.filter((f) => (f.core || coreLines.has(f.id)) && !f.outline && !saysNothing(f.slots, !!f.setId) && claim(f) && !isRider(f) && (!f.locked || f.tier === "T1")).sort((a, b) => a.unitId.localeCompare(b.unitId) || facetRank(a) - facetRank(b)
    || Number(!!b.locked) - Number(!!a.locked) || (kind.get(b.id) as number) - (kind.get(a.id) as number) || lineOrder(a, b) || a.sourceId.localeCompare(b.sourceId) || a.page - b.page
    || (textKey.get(a.id) as string).localeCompare(textKey.get(b.id) as string) || a.id.localeCompare(b.id));
  const facetsHeld = new Set<string>(), coreUnits = new Set<string>();
  const facetFree = (f: SettleFact) => !facetsHeld.has(`${f.unitId}|${f.facet}`);
  const holdFacet = (f: SettleFact) => { facetsHeld.add(`${f.unitId}|${f.facet}`); coreUnits.add(f.unitId); };
  // Locked ones fill the rooms before anything new (review P9D-COR-5): a locked T1 core fact holds its facet on top,
  // then the locked rows (a set-like Kern's T1 row on top, [P9e, FID-4a]) and facts at their tiers.
  for (const f of core) if (f.locked && facetFree(f)) { placeFact(f, "T1", true); holdFacet(f); }
  for (const [setId, tier] of lockedSets) {
    const asCore = tier === "T1" && coreSetOf(setId, coreUnits);
    placeSet(setId, tier, asCore);
    if (asCore) { coreSets.push(setId); coreUnits.add(setUnit(setId)); }
  }
  for (const f of lockedPlain) if (!placed.has(f.id)) placeFact(f, f.tier);
  for (const f of core) if (!f.locked && facetFree(f) && roomFor(f.unitId, f.setId)) { placeFact(f, "T1", true); holdFacet(f); }
  // An open set-like Kern's row: T1 on top [P9e, FID-4a], within its unit's room and, for riders on the figure path, his taps.
  for (const setId of [...membersOf.keys()].sort()) {
    if (setId in setTiers || !coreSetOf(setId, coreUnits) || !roomFor(setUnit(setId), setId) || use.figure + taps(riders.get(setId) as SettleFact[]) > caps.figure) continue;
    placeSet(setId, "T1", true); coreSets.push(setId); coreUnits.add(setUnit(setId));
  }
}

// §3 The candidates

/**
 * The candidates (`concept-settle.ts › settleTiers`): every open fact that rides no row, every askable set's row not placed.
 * [P9e, Must 2] Library only (T3): an outline fact, one that says nothing beyond its SUBJECT, a member-named unit's fact that
 * only restates its member, a set row whose members are all outline; [P9h5, X3 R-form; SYS-12] a fact code asks no cue form of
 * (`concept-cue-forms.ts › asksAnyForm`: beyond P9e's facts that say nothing beyond their SUBJECT, a VALUE key left empty beside
 * a RELATION) — a studied row no item could ask, which counts against the rows-without-a-live-item bar (run 9's SYS-12: „a T1 row
 * with no plannable form gives up its slot“); runs 9–11 hold no such fact, so the gate moved nothing and the rule guards the
 * shape. [call 4] A Reader-T1 unit whose only studyable candidates are examples or steps: they are its last resort; [R-form] a
 * formless fact never blocks that. [P9h6, run-12 S6] A fact candidate carries its home set's id only while that set is askable
 * (`membersOf`; `placeFact` still shares the set's slot through `homeSet`): run 12's p49 „Definition“ set (two lines, askable
 * false) hid its members from `concept-settle-rank.ts › candidateOrder`'s defining facts, so the Anämie definition stayed T3 and a
 * p52 flowchart box opened its Reader-T1 unit (E21 lost); replayed, p49 nx8a3a T3 → T1 and p52 nd1q0g T1 → T3, runs 9–11 unmoved.
 */
export function candidatesOf(st: SettleState): Candidate[] {
  const { all, units, unitOf, membersOf, riders, setOf, placed, isRider, carried, homeUnit, homeSet, kind, builderTier, textKey, taps, names, setTiers, setUnit, setUnitRaw, firstOf, firstLine, rowSlots } = st;
  const candidates: Candidate[] = [];
  for (const f of all) {
    if (placed.has(f.id) || isRider(f)) continue;
    const restates = carried.has(f.id), home = homeSet(f);
    candidates.push({
      key: f.id, kind: "fact", unitId: homeUnit(f.unitId), sourceId: f.sourceId, page: f.page, rank: kind.get(f.id) as number, builder: builderTier(f), slots: 1, carries: 1,
      text: textKey.get(f.id) as string, fact: f, facts: [f], setId: home && membersOf.has(home) ? home : null, figure: f.figure, outline: !!f.outline || saysNothing(f.slots, !!f.setId) || restates, restates, figureTaps: taps([f]),
      readerTier: (unitOf.get(f.unitId) as SettleUnit).tier, name: names.has(f.id), line: f.line, ...(asksAnyForm(f.slots) ? {} : { formless: true }),
    });
  }
  for (const [setId, members] of membersOf) {
    if (setId in setTiers) continue;
    const rs = riders.get(setId) as SettleFact[], at = firstOf(rs.length ? rs : members), x = setOf.get(setId) as SettleSet;
    candidates.push({
      key: `set:${setId}`, kind: "set", unitId: setUnit(setId), sourceId: at.sourceId, page: at.page, slots: rowSlots, carries: rs.length,
      rank: Math.max(x.ordered ? 3 : -1, ...rs.filter((f) => !NON_CORE_TYPES.has(f.type)).map((f) => kind.get(f.id) as number)),
      builder: (rs.length ? rs : members).map(builderTier).sort((a, b) => tierRank(a) - tierRank(b))[0], text: normalizeDe(x.name), fact: null,
      facts: rs, setId, figure: rs.length > 0 && rs.every((f) => f.figure), outline: (rs.length ? rs : members).every((f) => !!f.outline), figureTaps: taps(rs),
      readerTier: (unitOf.get(setUnitRaw(setId)) as SettleUnit).tier, line: firstLine(rs.length ? rs : members, at),
    });
  }
  // [call 4] A Reader-T1 unit whose only studyable candidates are examples or steps: they are its last resort.
  for (const u of units) {
    const mine = candidates.filter((c) => c.unitId === u.id && !c.outline && !c.figure && !c.formless);
    if (u.tier === "T1" && mine.length && mine.every((c) => c.rank < 0)) for (const c of mine) c.lastResort = true;
  }
  return candidates;
}

// §4 The passes

/**
 * The passes over T1, T2, T3 (`concept-settle.ts › settleTiers`): the Reader-T1 band (`concept-settle-rank.ts › bandOf`), the
 * claims of each askable list (its members with a row, [P9e] the facts of a unit named after one of its members) and the pair a
 * Reader-T1 list still needs (`› pairNeedOf`); a candidate takes its builder's tier or a lower one — a band fact and what buys a
 * Reader-T1 unit its first studied row may take T1 —, each pick the first by `› candidateOrder`; a studied tier needs its slots,
 * the unit's room and, for taps, the figure allowance; else the candidate falls to T3, the library, bounded by `caps.t3PerPage`.
 * [R-form] A fact no cue form asks takes T3 only.
 */
export function runPasses(st: SettleState, candidates: readonly Candidate[]): void {
  const { all, units, unitOf, membersOf, rowMember, memberUnits, placed, names, kind, best, studiedPages, topicUse, pageUse, shadowed, tierUse, tierCap, caps, use, why, t3PageUse, roomFor, placeFact, placeSet, setUnit } = st;
  const band = bandOf(units, candidates.filter((c) => !c.outline && !c.formless),
    (unitId) => all.some((f) => f.unitId === unitId && !f.outline && placed.has(f.id) && placed.get(f.id) !== "T3" && isDefining(f) && !names.has(f.id)));

  // The claims of each askable list (its members with a row, [P9e] the facts of a unit named after one of its members); [R-form] none no cue asks.
  const formless = new Set(candidates.filter((c) => c.formless).map((c) => c.key));
  const claimsOf = new Map([...membersOf].map(([setId, ms]) => [setId, ms.filter((m) => rowMember.has(m.id) && !formless.has(m.id))]));
  for (const c of candidates) { const f = c.facts[0]; if (c.kind === "fact" && !c.outline && !c.formless && !f.setId && c.setId && memberUnits.has(f.unitId)) claimsOf.get(c.setId)?.push(f); }
  const isClaim = (c: Candidate) => c.kind === "fact" && !!c.setId && !!claimsOf.get(c.setId)?.includes(c.facts[0]);
  const pairNeed = pairNeedOf(claimsOf, (setId) => (unitOf.get(setUnit(setId)) as SettleUnit).tier, (m) => kind.get(m.id) as number,
    (m) => placed.has(m.id) && placed.get(m.id) !== "T3");
  const state: RankState = { units: unitOf, band, best, studiedPages, pairNeed, topicUse, pageUse };
  /** A Reader-T1 unit without a studied row: what buys it breadth may take T1. */
  const lifted = (c: Candidate) => buysBreadth(c) && (unitOf.get(c.unitId) as SettleUnit).tier === "T1" && (best.get(c.unitId) ?? 9) > tierRank("T2");
  const eligible = (c: Candidate, tier: Tier) => tier === "T3" || (!c.outline && !c.formless && !(c.kind === "fact" && shadowed.has(c.key))
    && !(tier === "T1" && (c.readerTier ?? (unitOf.get(c.unitId) as SettleUnit).tier) === "T3") && (band.has(c.key) || lifted(c) || tierRank(c.builder) <= tierRank(tier)));
  let left = candidates.slice();
  for (const tier of ["T1", "T2", "T3"] as const) {
    const passed = new Set<Candidate>();
    for (;;) {
      const pool = left.filter((c) => !passed.has(c) && eligible(c, tier));
      if (!pool.length || tierUse[tier] >= tierCap[tier]) break;
      const top = pool.reduce((x, y) => (candidateOrder(y, x, tier, state) < 0 ? y : x));
      passed.add(top);
      if (tierUse[tier] + (tier === "T3" ? 1 : top.slots) > tierCap[tier] + 1e-9) continue;
      if (tier !== "T3" && !roomFor(top.unitId, top.setId)) continue;
      if (top.figureTaps && use.figure + top.figureTaps > caps.figure) { for (const f of top.facts) why.set(f.id, "cap_figure"); left = left.filter((c) => c !== top); continue; }
      if (tier === "T3" && top.kind === "fact" && !top.figure && !top.restates && (t3PageUse.get(pageKeyOf(top)) ?? 0) >= caps.t3PerPage) continue;
      if (top.kind === "set") placeSet(top.setId as string, tier); else placeFact(top.facts[0], tier);
      if (tier !== "T3" && pairNeed.has(top.setId as string) && isClaim(top) && buysBreadth(top)) pairNeed.set(top.setId as string, (pairNeed.get(top.setId as string) ?? 0) - 1);
      left = left.filter((c) => c !== top);
    }
  }
}
