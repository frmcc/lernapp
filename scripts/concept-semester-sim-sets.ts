// dev · Konzept-Lernen team engine: the semester simulation's set model (P9c, P9d, P9e, P9f) — the set load per upload, members and their minutes
/**
 * The set model of `scripts/concept-semester-sim.ts` (§3 there), split from it at P9c (its size
 * allowlist). Since the FID-5 decision (2026-09-30) every memory row an upload introduces counts
 * inside its tier's cap: a list he can recall by name is ONE set row at `facts.setRowSlots` slots,
 * its members get no row of their own, and only the first core fact of each core facet stays on top
 * of T1 (`concept-settle.ts › settleTiers`). [P9d, FID-6] A claim member ranks on its own at one slot
 * (priced as a plain fact already), and a set-like Kern has its list's set row as its core instead of
 * core facts (`KERN_SET_LOAD`, `coreRowsOf`) — [P9e, FID-4a] on top of the T1 cap like every other Kern
 * core, as the orchestrator decided (`uploadRowsOf` no longer charges it). [P9f, call 3] A Kern whose core is ONE
 * askable fact has no fact row for it, the core row carries it (`KERN_SOLE_LOAD`). The student recalls each member on its own (the member
 * model): a member keeps its own true memory, and a set answer counts as recalled when
 * `concept-memory.ts › setHitsNeeded` members are (the draw: `concept-semester-sim.ts › drawSet`).
 * „C·P9b“ carries the P9b load instead (`MEASURED_LOAD`: every member its own fact row, every
 * measured core fact on top of the caps). Pure: nothing module-level is mutated.
 */
import { decideMemory, intakeCriterionFor, type MemoryState, type ReviewEvent } from "../src/lib/concepts/concept-memory";
import type { ConceptPolicy } from "../src/lib/concepts/concept-policy";
import type { Variant } from "./concept-semester-sim-variants";

/** [P9b review] What a real deck put on top of the caps under P9b (the Hämatologie replay after the
 *  P9b review, 66 content pages): a Kern unit's core facts — 12 for its 3 Kern, a core facet holding
 *  several facts, never fewer than the KIND's core facets nor more than facts.perKernUnit — and the
 *  members of its sets, each its own fact row outside the tier slots (T1 16, T2 5), per content
 *  page. Only „C·P9b“ carries it (P9c: the budget cannot, 4/7). */
export const MEASURED_LOAD = { corePerKern: 4, t1SetMembersPerPage: 16 / 66, t2SetMembersPerPage: 5 / 66 };
/** [P9c] The set rows a deck brings (the default): the Hämatologie replay through the P9c settle
 *  (66 content pages) keeps 2 T1 set rows, „Beispiele für Typ-I-Allergien“ (6 members) and „Anämien
 *  Ursachen“ (4), and none on T2 (the Zytokine and B-Symptomatik lists end on T3, the Anaphylaxie
 *  course is no set row). Sizes cycle per upload. */
export const SET_UNIT_LOAD = { t1SetsPerPage: 2 / 66, t2SetsPerPage: 0 / 66, t1Sizes: [6, 4], t2Sizes: [4, 2] } as const;
/** [P9d, FID-6] A set-like Kern — no core fact of its own, a named list filling its core facet („4 Arten
 *  von Allergien“: four forms filed under definition) — has that list's set row as its core instead of
 *  core facts, placed first on T1 on top of the cap [P9e] (`concept-settle.ts › settleTiers`, `coreSets`). The
 *  live Hämatologie replay through the allocation's settle had 1 of its 3 Kern so (4 members), the old
 *  replay 0 of 3: every third Kern of an upload here (at the Kern cap of 3, one an upload). The deck's
 *  own set rows stay P9c's `SET_UNIT_LOAD` (both replays keep 1 T1 set row, 3 and 4 members: the sim
 *  prices more than they bring). */
export const KERN_SET_LOAD = { every: 3, sizes: [4] } as const;
/** [P9f, call 3] A Kern whose core is ONE askable fact (`concept-fact-rows.ts › soleCoreFactOf`) gets no fact
 *  row for it: the core row carries it (`memoryUnitsOf`), so it brings its core row and no core fact on top.
 *  The fourth Hämatologie run had 1 of its 3 Kern so (AIDS), the run that also measured `KERN_SET_LOAD`
 *  (the three live runs together: 2 of 9, P9b's Anämien and run 4's AIDS): the second Kern of every three of an
 *  upload (`at`), never a set-like one (the third). */
export const KERN_SOLE_LOAD = { every: 3, at: 1 } as const;
/** [P9f] Is an upload's `kern`-th Kern a one-fact core (`KERN_SOLE_LOAD`; none under „C·capsOnly“ nor
 *  „C·P9b“, as `coreSetsOf`)? */
export const soleCoreOf = (v: Variant, kern: number): boolean => !v.capsOnly && !v.membersLoad && kern % KERN_SOLE_LOAD.every === KERN_SOLE_LOAD.at;
/** [P9c] The ·setsAll variants: every live set of the P9b replay a set row at its builder's tier —
 *  4 T1 (3, 3, 6, 4 members) and 2 T2 (4, 2) per 66 content pages. */
export const ALL_SETS = { t1SetsPerPage: 4 / 66, t2SetsPerPage: 2 / 66, t1Sizes: [3, 3, 6, 4], t2Sizes: [4, 2] } as const;
/** [J, P9c] The ·sizeMin variants: a set item's minutes grow with its members (base + per member ×
 *  n) instead of the flat priors `minutesPrior.set` 0.75 and `intake_set` 1.5 (equal at 3–4 members). */
export const SIZE_MINUTES = { set: [0.25, 0.15], intake_set: [0.5, 0.3] } as const;

/** A set row's member: his own true memory of it (× k = S*), reviewed with its set. */
export interface Member { truth: MemoryState; k: number }
/** [P9c] Set rows inside the caps and their members, [P9d] core set rows apart (a set-like Kern's,
 *  [P9e] on top of T1); planned minutes and units by `<unit kind>_<tier>` (what a set costs against a
 *  fact: the price's measure). Plain sums, so seeds add up field by field. */
export interface SetStats { setUnits: number; setUnitMembers: number; coreSetUnits: number; kindMinutes: Record<string, number>; kindUnits: Record<string, number> }
export const emptySetStats = (): SetStats => ({ setUnits: 0, setUnitMembers: 0, coreSetUnits: 0, kindMinutes: {}, kindUnits: {} });

/** A Kern's core facts on top of the T1 cap: the first of each core facet (P9c; further ones compete
 *  inside the cap), or under „C·P9b“ the measured count (`MEASURED_LOAD.corePerKern`, in
 *  [core facets, facts.perKernUnit]). */
export function coreFactsOnTop(v: Variant, facts: ConceptPolicy["facts"], coreFacets: number): number {
  return v.membersLoad ? Math.min(facts.perKernUnit, Math.max(coreFacets, MEASURED_LOAD.corePerKern)) : coreFacets;
}

/** [P9d] How many of an upload's `kernCap` Kern are set-like (every `KERN_SET_LOAD.every`-th; none
 *  under „C·capsOnly“, which brings no sets, nor „C·P9b“, whose measured load has none). */
export const coreSetsOf = (v: Variant, kernCap: number): number => (v.capsOnly || v.membersLoad ? 0 : Math.floor(kernCap / KERN_SET_LOAD.every));

/**
 * [P9d] A Kern's core rows (`kern`: its index in its upload): a set-like Kern's ONE core set row of
 * `set` members (`coreSetsOf`; [P9e, FID-4a] on top of the T1 cap), [P9f, call 3] a one-fact core's
 * none (`soleCoreOf`: its core row carries that fact), else its core facts on top of the T1 cap
 * (`coreFactsOnTop`).
 */
export function coreRowsOf(v: Variant, facts: ConceptPolicy["facts"], coreFacets: number, kern: number): { facts: number; set: number } {
  const { every, sizes } = KERN_SET_LOAD;
  // The Kern that brings its upload's count of set-like Kern up (the third, the sixth …), as `uploadRowsOf` charges them.
  const set = coreSetsOf(v, kern + 1) > coreSetsOf(v, kern) ? sizes[Math.floor(kern / every) % sizes.length] : 0;
  return set ? { facts: 0, set } : { facts: soleCoreOf(v, kern) ? 0 : coreFactsOnTop(v, facts, coreFacets), set: 0 };
}

/** One upload's rows by tier (index 0 = T1, 1 = T2). `plain`: its plain fact rows, what the tier's
 *  cap keeps after its set rows; `sets`: the member counts of its set rows; `members`: „C·P9b“'s set
 *  members as extra fact rows outside the caps. */
export interface UploadRows { plain: [number, number]; sets: [number[], number[]]; members: [number, number] }

/**
 * The rows an upload with `pages` content pages keeps under caps `t1` and `t2`: its set rows (the
 * load × `setDensity`, rounded per tier) — [P9e, FID-4a] a set-like Kern's core set row sits on top
 * of the T1 cap (`coreRowsOf`) and takes no slot here —,
 * each paying `facts.setRowSlots` slots of its tier's cap — one its tier cannot pay moves down (T1 →
 * T2; from T2: T3, no row), as the settle's T1 → T2 → T3 passes place it — and the plain facts the
 * rest of each cap keeps. „C·capsOnly“ brings no sets; „C·P9b“ none either, but its measured members on top.
 */
export function uploadRowsOf(v: Variant, facts: ConceptPolicy["facts"], pages: number, lecture: number, t1: number, t2: number): UploadRows {
  if (v.membersLoad) {
    const members = [MEASURED_LOAD.t1SetMembersPerPage, MEASURED_LOAD.t2SetMembersPerPage].map((perPage) => Math.round(perPage * pages));
    return { plain: [t1, t2], sets: [[], []], members: [members[0], members[1]] };
  }
  const room = [Math.max(0, t1), t2], sets: [number[], number[]] = [[], []];
  if (!v.capsOnly) {
    const load = v.allSets ? ALL_SETS : SET_UNIT_LOAD, slots = facts.setRowSlots;
    const tiers = [{ perPage: load.t1SetsPerPage, sizes: load.t1Sizes }, { perPage: load.t2SetsPerPage, sizes: load.t2Sizes }];
    tiers.forEach(({ perPage, sizes }, j) => {
      const n = Math.round(perPage * pages * (v.setDensity ?? 1));
      for (let i = 0; i < n; i++) {
        const t = room[j] >= slots ? j : j === 0 && room[1] >= slots ? 1 : -1;
        if (t < 0) continue;
        room[t] -= slots;
        sets[t].push(sizes[(lecture + i) % sizes.length]);
      }
    });
  }
  return { plain: [Math.max(0, Math.round(room[0])), Math.max(0, Math.round(room[1]))], sets, members: [0, 0] };
}

/** A set row's members at its intake: its state, each member's S* factor around the set's own
 *  (`draw` = e^N(0, memberSd): members of one list share its cue). */
export function newMembers(size: number, s: MemoryState, k: number, draw: () => number): Member[] {
  return Array.from({ length: size }, () => ({ truth: s, k: k * draw() }));
}

/** P(at least `needed` of independent members recalled), each at its own chance `ps[j]`: the
 *  Poisson-binomial tail by dynamic programming (0 needed or an empty set: 1). */
export function setSuccess(ps: readonly number[], needed: number): number {
  let dist = [1];
  for (const p of ps) {
    const next = new Array<number>(dist.length + 1).fill(0);
    dist.forEach((q, i) => { next[i] += q * (1 - p); next[i + 1] += q * p; });
    dist = next;
  }
  return dist.slice(Math.max(0, needed)).reduce((a, b) => a + b, 0);
}

/**
 * His members' true memories after one set answer: the feedback shows the whole list, so each member
 * takes the event with its own result (`hits[j]`) under his memory dial; in the intake Runde its
 * own count of recalls so far (`intakeCounts`), else its tier's criterion when recalled. `grow`
 * draws the S* growth factor (called only on growth, so the random stream is used as before).
 */
export function updateMembers(members: readonly Member[], ev: ReviewEvent, hits: readonly boolean[], target: number,
  x: { examDay: number; memory: ConceptPolicy["memory"]; grow: () => number }, intakeCounts?: readonly number[]): void {
  members.forEach((m, j) => {
    const sessionCorrect = intakeCounts ? intakeCounts[j] : hits[j] ? intakeCriterionFor(m.truth, x.memory) : 0;
    const tru = decideMemory(m.truth, { ...ev, examDay: x.examDay, correct: hits[j], sessionCorrect }, target, x.memory);
    if (tru.outcome === "grow") m.k *= x.grow();
    m.truth = tru.next;
  });
}

/** The minute priors a unit's items are estimated with: a set row's under ·sizeMin grow with its
 *  members (`SIZE_MINUTES`), every other unit's are the policy's. */
export function minutesPriorOf(prior: ConceptPolicy["minutesPrior"], members: number | null, sizeMinutes: boolean): ConceptPolicy["minutesPrior"] {
  if (!sizeMinutes || members === null) return prior;
  const by = ([base, perMember]: readonly [number, number]) => base + perMember * members;
  return { ...prior, set: by(SIZE_MINUTES.set), intake_set: by(SIZE_MINUTES.intake_set) };
}

/** Planned minutes per unit over the term for `<kind>_<tier>` (null without such units). */
export function minutesPerUnit(s: SetStats, key: string): number | null {
  const n = s.kindUnits[key] ?? 0;
  return n > 0 ? (s.kindMinutes[key] ?? 0) / n : null;
}
const fixed = (x: number | null, digits = 1) => (x === null || !Number.isFinite(x) ? "–" : x.toFixed(digits));
/** The report's per-variant line: planned minutes per unit over the term by kind and tier. */
export function minutesLine(s: SetStats): string {
  return ["fact_T1", "set_T1", "fact_T2", "set_T2", "core_T1"].filter((k) => minutesPerUnit(s, k) !== null).map((k) => `${k} ${fixed(minutesPerUnit(s, k), 2)}`).join(" · ");
}
/** The report's „Sets (P9c)“ columns after the policy, and one variant's cells there (null without
 *  set rows): set rows per upload inside the caps, members each, [P9d] core set rows per upload inside
 *  the T1 cap (`uploadRowsOf` charges them first), minutes per T1 set (a core set included) · T1 fact,
 *  and their ratio. */
export const SET_COLUMNS = ["set rows per upload", "members each", "core set rows per upload", "min per T1 set · T1 fact", "set ÷ fact"] as const;
export function setCells(s: SetStats, uploads: number): string[] | null {
  if (!(s.setUnits > 0)) return null;
  const set = minutesPerUnit(s, "set_T1"), fact = minutesPerUnit(s, "fact_T1"), perUpload = (n: number) => fixed(uploads > 0 ? n / uploads : null, 2);
  return [perUpload(s.setUnits), fixed(s.setUnitMembers / s.setUnits), perUpload(s.coreSetUnits), `${fixed(set)} · ${fixed(fact)}`,
    set !== null && fact ? `× ${fixed(set / fact)}` : "–"];
}
