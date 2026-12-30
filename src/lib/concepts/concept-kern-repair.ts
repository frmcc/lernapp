/**
 * The one repair build of a Kern unit (book §5.2.5) and when it is planned: a core fact the checks rejected
 * (before the settle, group build: `src/lib/team/team-knowledge-reducers.ts › reduceBuilderTask`), a core fact
 * the verifier dropped (after it, group verify: `› reduceVerifierTask`) and [P9g, Must 4] a Kern left without an
 * askable core after the settle (`kernCoreGaps`; group verify too: `src/lib/team/team-knowledge-settle.ts ›
 * runSettleStage`, whose c2 warns again for a Kern still without one). One key per unit (`repair:<unit>`), so
 * never a second build. Split out of `concept-knowledge.ts` (its §3) at the size cap. [P9h5, SYS10-6 (a)] That repair names the
 * core facets it asks for (REPAIR records without a fact, `team-knowledge-io.ts › composeBuilder`), and runs not at all when
 * every build of the unit called each of them EMPTY and filed no fact on one (`kernCoreGaps` over `statusReportsOf`): its pages
 * hold no line of one, and the GAP stays named at the settle and at c2.
 *
 * Pure: no I/O; the reducers enqueue the task and write the warnings.
 */
import { CORE_FACETS, familyOf, isCoreFactOf, pictureRead, type CardKind } from "@/lib/concepts/concept-facts";
import { knowledgeTiers, PRIORITY_CLASS, type KnowledgeTiers } from "@/lib/concepts/concept-team-contract";
import { GROUP, UPLOAD_PRIORITY, repairKey } from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import { familyTier, sortPages, unitPages, upperKey, type BuilderTaskInput, type PlanUnit, type RepairRecord } from "@/lib/concepts/concept-knowledge";
import { builderRoomOf } from "@/lib/concepts/concept-settle";
import { definitionLinesOf, hasCoreToAsk, listMember, type CoreCandidate } from "@/lib/concepts/concept-fact-rows";
import { coreSetOf, type NamedUnit } from "@/lib/concepts/concept-kern-handover";
import { isOutlineFact } from "@/lib/concepts/concept-fact-content";

// SECTIONS (grep "^// §"):
//   §1 The repair task · §2 A Kern without an askable core · §3 What the builds called EMPTY

// §1 The repair task

/** The one repair build of a unit whose Kern core fact failed the checks (never a second); [P9h5] `notes` may name a core facet
 *  without a fact (`kernRepairPlan`'s `asks`). */
export function repairTask(
  unit: PlanUnit, notes: readonly RepairRecord[], stored: ReadonlyMap<string, number> = new Map(), tiers: KnowledgeTiers = knowledgeTiers(),
): NewTask<BuilderTaskInput> {
  const family = familyOf(unit.kind, unit.precision);
  return {
    key: repairKey(unit.id), role: "builder", groupKey: GROUP.build, ...familyTier(family, tiers),
    priorityClass: PRIORITY_CLASS.upload, priority: UPLOAD_PRIORITY.repair,
    input: {
      family, unitIds: [unit.id], pages: sortPages(unitPages(unit)), mode: "repair", repair: notes.map((n) => ({ ...n })), chunkOrder: 0,
      room: builderRoomOf([unit], stored),
    },
  };
}

// §2 A Kern without an askable core

/** [P9g, Must 4] The lead of every warning about a Kern without an askable core, at the settle stage and at c2
 *  (`src/lib/team/team-knowledge-settle.ts`); the measure lists the warnings that carry it. */
export const KERN_CORE_GAP = "Kern without an askable core";

/** A unit as the Kern check reads it. */
export interface KernUnit { id: string; name: string; kind: CardKind; kern: boolean }
/** A stored fact as the Kern check reads it (a `live` test reads `status` and `muted`; [P9h] the core rule its `anchorKind`). */
export interface KernFact extends CoreCandidate { id: string; conceptId: string; status: string; muted: boolean }
/** A Kern without an askable core; `waiting`: the pages of its core facts that wait for his tap (figure-pending or
 *  conflicted), a core he may still confirm; [P9h5] `facets` (with the builds' reports, `kernCoreGaps`): the KIND's core
 *  facets a repair asks for (`missing`) and those its pages hold no line of (`empty`). */
export interface KernCoreGap { unitId: string; name: string; waiting: { sourceId: string; page: number }[]; facets?: { missing: string[]; empty: string[] } }

/** Statuses of a fact that waits for his tap. */
const WAITING: ReadonlySet<string> = new Set(["figure_pending", "conflicted"]);

/**
 * [P9g, Must 4] The Kern units without an askable core: none of their `live` facts is one (`concept-fact-rows.ts ›
 * hasCoreToAsk`, the rule `concept-row-reconcile.ts › kernCoreReady` introduces a core row by; `pages` by
 * `<sourceId>|<page>`), and no set of theirs on T1 stands in for it (a set-like Kern's row, `concept-settle-rank.ts ›
 * fillsCore`; [P9h review P9H-COR-2] only as its set row — ≥ 2 live members he recalls by name, `concept-kern-handover.ts ›
 * coreSetOf`, the hand-over's and c2's rule: a T1 set of claims has no row, yet it closed the gap — a Kern without a
 * successor got no repair and no warning, and c2 named a set row that did not exist). Its `waiting` pages: those of its
 * core facts that wait for his tap ([call 1] a definition line of rule 11's set counts, `concept-fact-rows.ts ›
 * listMember`, as in `hasCoreToAsk`). The fifth Hämatologie run: one Kern kept a
 * first step, two consequences and a prophylaxis — no definition, no criterion —, another only figure-pending claims;
 * neither got a core row. [P9h, decision 2] In all three readings a fact read from a picture counts only as a definition,
 * an assumption or a formula (`concept-facts.ts › PICTURE_CORE_TYPES`): a Kern left with chart cells is a gap — run 6's
 * Anämien counted its p52 lab cell and was never warned —, and a cell that waits for his tap is no core he may confirm.
 * [P9h5, SYS10-6 (a)] With the builds' EMPTY reports (`statusReportsOf`) each gap carries its `facets` (`coreFacetsOf`). [P9h6, run-12
 * S1] A T1 set named like another of `units` and not like its own stands in for nothing (`concept-kern-handover.ts › misnamedSet`);
 * [P9h6 review COR-8] `named`: the upload's units that test reads when `units` holds fewer (`concept-verify.ts › keepsAskableCore` asks
 * one Kern: c2 and the verify read one rule).
 */
export function kernCoreGaps<F extends KernFact>(
  units: readonly KernUnit[], facts: readonly F[], sets: readonly { id: string; unitId: string; tier: string; name?: string }[],
  pages: ReadonlyMap<string, { text: string; title: string }>, live: (f: F) => boolean, reports?: StatusReports, named?: readonly NamedUnit[],
): KernCoreGap[] {
  const outline = (f: F) => {
    const page = f.sourceId ? pages.get(`${f.sourceId}|${f.page}`) : undefined;
    return !!page && isOutlineFact({ ...f, anchor: f.anchor ?? "" }, page);
  };
  const out: KernCoreGap[] = [];
  for (const u of units.filter((x) => x.kern)) {
    const mine = facts.filter((f) => f.conceptId === u.id), alive = mine.filter(live);
    if (hasCoreToAsk(u.kind, alive, pages)) continue;
    if (coreSetOf(u.kind, u.id, alive, sets.filter((s) => s.tier === "T1"), pages, named ?? units)) continue;
    const lines = definitionLinesOf(mine);
    const waiting = mine.filter((f) => WAITING.has(f.status) && !f.muted && f.sourceId
      && isCoreFactOf(u.kind, { facet: f.facet, type: f.type, setMember: listMember(f, lines), outline: outline(f), pictureRead: pictureRead(f.anchorKind) }));
    const pagesOf = new Map(waiting.map((f) => [`${f.sourceId}|${f.page}`, { sourceId: f.sourceId as string, page: f.page }]));
    out.push({ unitId: u.id, name: u.name, waiting: sortPages(pagesOf.values()), ...(reports ? { facets: coreFacetsOf(u.kind, mine, reports.get(u.id) ?? []) } : {}) });
  }
  return out;
}

/** A warning about a gap's Kern: `KERN_CORE_GAP`, its name, then `why`. */
export const kernGapWarning = (gap: Pick<KernCoreGap, "name">, why: string): string => `${KERN_CORE_GAP}: „${gap.name}“ — ${why}`;
/** Why a waiting core gets no build: the pages it waits on, and those of them without a transcript (`unread`: the
 *  guard rejected it or the content filter blocked the read, `<sourceId>|<page>`). */
function waitingWhy(gap: KernCoreGap, unread: ReadonlySet<string>): string {
  const lost = gap.waiting.filter((p) => unread.has(`${p.sourceId}|${p.page}`)).map((p) => `p${p.page}`);
  return `its core waits for his tap (${gap.waiting.map((p) => `p${p.page}`).join(", ")}${lost.length ? `; no transcript: ${lost.join(", ")}` : ""})`;
}

/**
 * [P9g, Must 4; call 2] What the settle stage does with each gap (`kernCoreGaps` over the anchored and verified facts):
 * its one repair build (`repairTask` in group verify; `team-knowledge-settle.ts › settleLateBuild` settles its facts) —
 * none when its core waits for his tap (a build would read the same picture again), when its unit had its repair
 * (`repaired`), or past the run's call cap (`room`: the calls still free) —, and a warning naming the Kern either way.
 * [P9h5, SYS10-6 (a)] A gap with its `facets` gets a repair only for core facets its pages may hold (`missing`), each named
 * in its input (`asks`: a REPAIR record without a fact, `missingFacetRecords`); none when every core facet is `empty` — both
 * builds of run 10's Forschungsprozess (p21–p24, Method) wrote the ten flowchart boxes of p23 and called definition and
 * purpose EMPTY, so the repair (input `repair: []`) spent two calls and held c2 for 4.9 minutes for nothing. Returns the unit ids
 * to repair, in gap order.
 */
export function kernRepairPlan(
  gaps: readonly KernCoreGap[], o: { repaired: ReadonlySet<string>; room: number; unread?: ReadonlySet<string> },
): { repair: string[]; asks: Map<string, RepairRecord[]>; warnings: string[] } {
  const repair: string[] = [], warnings: string[] = [], asks = new Map<string, RepairRecord[]>();
  for (const gap of gaps) {
    const ask = gap.facets?.missing;
    const why = gap.waiting.length ? `${waitingWhy(gap, o.unread ?? new Set())}, no repair build`
      : o.repaired.has(gap.unitId) ? "its one repair build was spent, no second"
      : ask && !ask.length ? `${noLineWhy(gap)}, no repair build`
      : repair.length >= o.room ? "the run's call cap leaves no call for a repair build"
      : null;
    if (!why) {
      repair.push(gap.unitId);
      if (ask) asks.set(gap.unitId, missingFacetRecords(ask));
    }
    warnings.push(kernGapWarning(gap, why ?? `one repair build planned (group verify)${ask ? `, asking for ${ask.join(", ")}` : ""}`));
  }
  return { repair, asks, warnings };
}

/** [P9g, Must 4] c2's warning per Kern still without an askable core (`kernCoreGaps` over the teachable facts after
 *  verification and the repairs): no core row is introduced, so it misses the Kern bar; [P9h5] one its pages hold no line
 *  for says so (`noLineWhy`). */
export function kernC2Warnings(gaps: readonly KernCoreGap[], o: { repaired: ReadonlySet<string>; unread?: ReadonlySet<string> }): string[] {
  return gaps.map((gap) => kernGapWarning(gap, `${gap.waiting.length ? waitingWhy(gap, o.unread ?? new Set())
    : o.repaired.has(gap.unitId) ? "none after its repair build"
    : gap.facets && !gap.facets.missing.length ? `${noLineWhy(gap)}, no repair build` : "no repair build"}; no core row`));
}

// §3 What the builds called EMPTY

/** [P9h5] Per unit id, the EMPTY facets of every finished build reply that answered for it (its UNIT_STATUS; `statusReportsOf`). */
export type StatusReports = ReadonlyMap<string, readonly (readonly string[])[]>;
/** A builder task row as `statusReportsOf` reads it (`ConceptTask.input`, `.parsed`, `.keyMap`, stored JSON). */
export interface BuildRow { input: string | null; parsed: string | null; keyMap: string | null }

const json = <T,>(text: string | null, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) ?? fallback : fallback; } catch { return fallback; }
};
/** A facet as code compares it, the build reducer's spelling (`concept-build-reduce.ts › reduceBuild`). */
const facetWord = (raw: string) => raw.trim().toLowerCase().replace(/[\s-]+/g, "_");

/**
 * [P9h5, SYS10-6 (a)] The builds' EMPTY reports by unit: of each finished builder reply in units or repair mode (a gap call owes
 * no UNIT_STATUS), the facets its UNIT_STATUS calls EMPTY for each of the call's own units (its key through the call's keyMap;
 * a status for another unit is ignored). The rows: `team-knowledge-kern.ts › kernGapsOf` reads them.
 */
export function statusReportsOf(rows: readonly BuildRow[]): Map<string, string[][]> {
  const out = new Map<string, string[][]>();
  for (const row of rows) {
    const input = json<{ unitIds?: unknown; mode?: unknown }>(row.input, {});
    const statuses = json<{ statuses?: unknown }>(row.parsed, {}).statuses;
    const keys = json<Record<string, unknown>>(row.keyMap, {});
    if (input.mode === "gap" || !Array.isArray(statuses)) continue;
    const own = new Set(Array.isArray(input.unitIds) ? input.unitIds.map(String) : []);
    for (const s of statuses as { key?: unknown; empty?: unknown }[]) {
      const id = keys[upperKey(typeof s?.key === "string" ? s.key : "")];
      if (typeof id !== "string" || !own.has(id) || !Array.isArray(s.empty)) continue;
      out.set(id, [...(out.get(id) ?? []), s.empty.map((e) => facetWord(String(e)))]);
    }
  }
  return out;
}

/**
 * [P9h5, SYS10-6 (a)] A gap's core facets: those of its KIND (none holds an askable fact, or it were no gap) split into
 * `empty` — every build reply that answered for the unit called it EMPTY (at least one did) and no fact of the unit, of any
 * status, is filed on it: its pages hold no line of it — and `missing`, the rest, which a repair asks for. Run 10's
 * Forschungsprozess (Method): build:precision:0 filed ten sequence facts under logic and called definition and purpose EMPTY,
 * so both are `empty`; a unit no build answered for (its call failed, a gap build's unit) has every core facet `missing`.
 */
export function coreFacetsOf(kind: CardKind, facts: readonly { facet: string }[], reports: readonly (readonly string[])[]): { missing: string[]; empty: string[] } {
  const filed = new Set(facts.map((f) => facetWord(f.facet)));
  const empty = CORE_FACETS[kind].filter((c) => reports.length > 0 && reports.every((r) => r.includes(c)) && !filed.has(c));
  return { missing: CORE_FACETS[kind].filter((c) => !empty.includes(c)), empty };
}

/** [P9h5] The NOTE of a REPAIR record that names a core facet without a fact: a code token, as every record's reason is. [P9h5
 *  review, RULES-1] What it asks is the build prompt's (`quiz-concept-build.prompt.ts › CONCEPT_BUILD`: its REPAIR legend and rule
 *  13, DE and EN alike — write the unit's fact on that FACET from the pages' words, a statement they print, or name the facet
 *  EMPTY), never English text inside a German call's data. */
export const MISSING_FACET_NOTE = "core_facet_missing";

/** [P9h5] The REPAIR records a repair asks for: one per core facet, no stored fact (`composeBuilder` shows FACET and NOTE). */
export function missingFacetRecords(facets: readonly string[]): RepairRecord[] {
  return facets.map((facet) => ({ factId: "", facet, note: MISSING_FACET_NOTE }));
}

/** [P9h5] Why a gap gets no repair: its pages hold no line for its core facets (the builds called them EMPTY). */
function noLineWhy(gap: KernCoreGap): string {
  return `its pages hold no line for ${gap.facets?.empty.join(", ") ?? "its core facets"} (EMPTY in every build of it)`;
}
