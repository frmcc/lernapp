/**
 * [P9h, decision 1] The Kern hand-over at the settle stage (spec M3). The join picks the Kerns before any fact exists — run 5's
 * join ran before a transcript was written —, so the pick is completed where the facts are: a Kern without an askable core
 * among its kept facts (`kernReady`) hands its place to the next ready candidate of its own Reader part — the Reader's
 * KERN: ja proposals in reply order, saved at the join as `ConceptRun.summary.kernBench` (`concept-reader-join.ts ›
 * ReaderJoin.kernBench`) —, [P9h2, K4] by bench place, a unit on the first bench that holds it only; none there → once every
 * Kern had its own part's turn, the best ready candidate of any part (a fact core before a set row only on a tie of places);
 * none at all → it keeps its place and P9g's repair and warnings run (`concept-kern-repair.ts`). 0 calls, deterministic
 * (`kernHandover`).
 * Run 6 ended with no Kern core of three: Rh's slide prints no definition, Hygiene-Hypothese's pages and Anämien's
 * definition page p49 were filter-blocked, and a p52 lab cell stood in for Anämien's core. Replayed: run 5 Rh → AB0-System,
 * Hygiene-Hypothese → 4 Arten von Allergien, Anämien stays; the run-6 emulation also Anämien → Leukämien.
 * `src/lib/team/team-knowledge-kern.ts › kernHandovers` records the plan and writes it; the measure lists every line that
 * opens with one of the two leads below (`scripts/concept-team-accounting.ts`).
 * [P9h6, run-13 S1] A Kern its own bench leaves without a successor takes its own Reader part's best ready unit off the bench
 * (`kernPools`, `kernHandover`'s pool step) before another part's bench is read: run 13's „Absolutes und relatives Risiko“ (p17
 * printed worked numbers only, its bench's fourth Gøtzsche picture-read) kept its place with a GAP while six units of its part
 * were ready; replayed, it hands over to Hypothese. A successor is never a twin of a seated Kern (`handoverTwins`, run 12's
 * K12-5: AB0's two units; [P9h6 review COR-3] on every step, not only the pool's). [P9h6, run-12 S1] A set named like another unit
 * and not like its own is no core set (`misnamedSet`):
 * run 12's HIV Kern, its acronym no core any more, would have handed over to Erythrozytenindizes by the figure header „Anämien“.
 *
 * Pure: no I/O.
 */
import { keySlotOf, type CardKind, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { hasCoreToAsk, memberRowsOf, type CoreCandidate } from "@/lib/concepts/concept-fact-rows";
import { fillsCore } from "@/lib/concepts/concept-settle-rank";
import { namedMembersOf } from "@/lib/concepts/concept-set-recall";
import { isOutlineFact } from "@/lib/concepts/concept-fact-content";
import { plainNameKey, sameTermNames, twinUnitsOf, type TwinUnit } from "@/lib/concepts/concept-twin-names";
import { wordForm } from "@/lib/concepts/concept-match-natural";

// SECTIONS (grep "^// §"):
//   §1 The lines (warning leads, the core a line names) · §2 A ready core · §3 The plan

// §1 The lines

/** [P9h] The lead of the settle stage's warning per Kern that handed its place over (`kernHandoverLine`). */
export const KERN_HANDOVER = "Kern handed over";
/** [P9h, run 6's Must 2] The lead of c2's line per final Kern with a core to ask (`kernCoreLine`): which fact or set row
 *  its core row asks, readable in the measure without the database. */
export const KERN_CORE = "Kern core";

/** Where a core fact was read (`ConceptFact.anchorKind`): the page's text layer (a line or a table row), its transcript
 *  (`image`) or the figure path (`figure`). */
export type CoreLayer = "text" | "transcript" | "figure";
export const coreLayer = (anchorKind: string | null | undefined): CoreLayer => (anchorKind === "image" ? "transcript" : anchorKind === "figure" ? "figure" : "text");

/** A Kern's core as a line names it: one askable core fact — its page, layer, facet and text; `of`: how many the Kern has
 *  (1: its sole one, which the core row carries, `concept-fact-rows.ts › soleCoreFactOf`) —, or the set row that stands in
 *  for it (`members`: those he recalls by name; `tier`: where the settle put it). */
export type KernCoreView =
  | { kind: "fact"; page: number; layer: CoreLayer; facet: string; text: string; of: number }
  | { kind: "set"; name: string; members: number; tier?: string };

const pageList = (pages: readonly number[]): string => [...new Set(pages)].sort((a, b) => a - b).map((p) => `p${p}`).join(", ");
const coreText = (c: KernCoreView): string => (c.kind === "set"
  ? `its set row „${c.name}“${c.tier ? ` on ${c.tier}` : ""} (${c.members} member${c.members === 1 ? "" : "s"} he recalls by name)`
  : `p${c.page} ${c.layer === "text" ? "text layer" : c.layer}, ${c.facet}: „${c.text}“ — ${c.of === 1 ? "its sole core fact" : `1 of ${c.of} core facts`}`);

/** Why a Kern hands its place over beyond „no askable core among its kept facts“: the pages its core waits on for his
 *  tap, and those of its pages without a transcript (the guard rejected the read or the content filter blocked it). */
export interface HandoverWhy { waiting: readonly number[]; unread: readonly number[] }

/** [P9h] The settle stage's warning per hand-over: `KERN_HANDOVER`: „A“ → „B“ (whose bench) — why; its core: … (`core`
 *  null: none to name, a reading the readiness check never leaves). [P9h6, run-13 S1] `pool`: the successor came from its own
 *  part's pool, off the bench (`KernSwap.pool`). */
export function kernHandoverLine(from: string, to: string, own: boolean, why: HandoverWhy, core: KernCoreView | null, pool = false): string {
  const notes = [why.waiting.length ? `its core waits for his tap: ${pageList(why.waiting)}` : "", why.unread.length ? `no transcript: ${pageList(why.unread)}` : ""].filter(Boolean);
  const whence = pool ? "from its own part, off the bench" : own ? "next on its part's bench" : "from another part's bench";
  return `${KERN_HANDOVER}: „${from}“ → „${to}“ (${whence}) — no askable core among its kept facts`
    + `${notes.length ? ` (${notes.join("; ")})` : ""}; its core: ${core ? coreText(core) : "—"}`;
}
/** [P9h] c2's line per final Kern with a core to ask: `KERN_CORE`: „K“ — its core. */
export const kernCoreLine = (name: string, core: KernCoreView): string => `${KERN_CORE}: „${name}“ — ${coreText(core)}`;

/** [P9h2, call 1] A fact's live card standing in for a Kern's dead core item: its form and text, the core fact it asks
 *  (page, text) and its id. */
export interface StandInView { form: string; text: string; page: number; fact: string; id: string }
const oneLine = (s: string): string => s.replace(/\s+/g, " ").trim();
/** [P9h2, call 1] The item run's `KERN_CORE` line for a Kern whose core item died (`src/lib/team/team-item-standin.ts ›
 *  bookCoreStandIn`): the card that stands in for its core row and why (`why`), or none — run 7's ART: L41, the forward on
 *  p66's definition, after R23 and R31 retired. The measure lists these lines apart from c2's (`scripts/concept-team-accounting.ts`). */
export const kernStandInLine = (name: string, s: StandInView | null, why = "its core item retired"): string => `${KERN_CORE}: „${name}“ — ${s
  ? `stand-in: ${s.form} „${oneLine(s.text)}“ on p${s.page} „${oneLine(s.fact)}“ (item ${s.id}) — ${why}` : "no stand-in: no live unanswered item on its core facts"}`;
/** [P9h2, A1] The round-1 loop's line for a core it redoes while no live card asks its core facts: the redo also asks a
 *  forward of the first core fact a forward may ask (`team-item-acceptance.ts › planRejections`). */
export const kernA1Line = (name: string, page: number, fact: string): string =>
  `${KERN_CORE}: „${name}“ — no live item on its core facts: its redo also asks a forward of p${page} „${oneLine(fact)}“`;

// §2 A ready core

/** Statuses of a fact the hand-over counts as kept: anchored or held by its build, or verified — never one that waits
 *  for his tap, a dropped one or a repeat (the settle stage's Kern check, `src/lib/team/team-knowledge-kern.ts ›
 *  kernRepairs`, plus the held facts the settle is yet to place). */
const KEPT: ReadonlySet<string> = new Set(["anchored", "cap_held", "verified"]);
/** A stored fact as the readiness check reads it (`ConceptFact`; `anchorKind`: how code found its anchor; `keySlot`, when
 *  not given, its TYPE's; [P9h5, X4 c] `setPos` (`team-code-roles.ts › FACT_SELECT`): two alternatives of an ordered set share one). */
export interface ReadyFact extends CoreCandidate { conceptId: string; status: string; muted: boolean; setPos?: number | null }
/** A page's text and title by `<sourceId>|<page>`. */
export type HandoverPages = ReadonlyMap<string, { text: string; title: string }>;
/** What a unit's core would be as a Kern: an askable core fact, a set row standing in for one, or none. */
export type KernReadiness = "fact" | "set" | null;

/** Is a fact kept for the hand-over: unmuted, anchored, held or verified (`KEPT`)? */
export const isKeptFact = (f: { status: string; muted: boolean }): boolean => !f.muted && KEPT.has(f.status);

/** A unit as the set-name rule reads it (`misnamedSet`): its id and name. */
export interface NamedUnit { id: string; name?: string }
/**
 * [P9h6, run-12 S1] Is a set named like another unit and not like its own: its stored name — as is, no count stripped (run 9's „4
 * Blutgruppen“ is no „Blutgruppen“) — one term with the name of a unit of `units` other than its own (`concept-twin-names.ts ›
 * sameTermNames` over `› plainNameKey`), while it neither is one term with its own unit's name nor one word of it (split at spaces,
 * „/“ and „-“)? Then it is no core set (`coreSetOf`; the settle's set-like Kern core, `concept-settle-passes.ts › placeFixed`). Run 12:
 * the p50 figure header „Anämien“ named Erythrozytenindizes' MCV/MCH/MCHC set beside the unit „Anämien“, so the replayed hand-over
 * of the HIV Kern seated Erythrozytenindizes by that set (run 7: the same set beside „Anämie“). Run 8's „Leukämien“ on „Akute und
 * chronische Leukämien“ is a word of its own unit's name (ALL/AML/CML/CLL are leukaemias) and stays a core set. [P9h6 review COR-5] So
 * is a compound part of one (`compoundPart`): „Hypothesen“ on „Hypothesenarten“ beside a unit „Hypothese“, „Skalen“ on „Skalentypen“
 * beside „Skala“ named their own unit's list and were ruled misnamed. Without `units` or a name: false.
 */
export function misnamedSet(set: { unitId: string; name?: string }, units?: readonly NamedUnit[]): boolean {
  const name = set.name ?? "";
  if (!units?.length || !name.trim() || !units.some((u) => u.id !== set.unitId && !!u.name && sameTermNames(name, u.name, plainNameKey))) return false;
  const own = units.find((u) => u.id === set.unitId)?.name ?? "";
  return !own || !(sameTermNames(name, own, plainNameKey) || plainNameKey(own).split(/[\s/-]+/).some((w) => compoundPart(w, plainNameKey(name))));
}
/** [P9h6 review COR-5] Is `key` a word of a name or a compound part of one: the word itself, or its start or end (≥ 4 letters), in another
 *  number or inflection too (`concept-match-natural.ts › wordForm`: „Skala“ of „Skalentypen“). Normalised. */
function compoundPart(w: string, key: string): boolean {
  if (!key || w === key) return !!key;
  if (key.length < 4 || w.startsWith(key) || w.endsWith(key)) return key.length >= 4;
  for (let n = Math.max(4, key.length - 2); n < w.length && n <= key.length + 3; n++) {
    if (wordForm(w.slice(0, n), key) !== null || wordForm(w.slice(w.length - n), key) !== null) return true;
  }
  return false;
}

/**
 * The set of a unit that stands in for its core, as the settle's `coreSets` take one (`concept-settle-rank.ts › fillsCore`):
 * a member among `facts` filed under a core facet of the KIND — [P9h, decision 2] one read from a picture only by its TYPE —,
 * none of them an outline line, and at least two members he recalls by name (`concept-fact-rows.ts › memberRowsOf`: its set
 * row, `› setRowPlan`'s rule). The first such set by id, with that count; null without one. [P9h review P9H-COR-2] The one
 * rule of the hand-over (`kernReady`), the settle stage's gaps (`concept-kern-repair.ts › kernCoreGaps`) and c2's core
 * line: a set of claims he cannot recall by name has no set row, so it is no core — its Kern gets P9g's repair and warning.
 * [P9h5, X4 c; call 4] Or ≥ 3 members he recalls by name that rest on no outline line (`outline`) and are no example, an ordered
 * set's by its recall (`concept-set-recall.ts › namedMembersOf`), whatever their facet, TYPE or layer: run 10's
 * Forschungsprozess (10 transcript steps; a GAP at c2) and run 11's I–IV typology on p32 (4 transcript classifications; the
 * Kern handed over) are ready by their own set. [P9h6, run-12 S1] Never a set named like another of `units` and not like its own
 * (`misnamedSet`); without `units` (or without a set's name) as before.
 */
export function coreSetOf<S extends { id: string; unitId: string; ordered?: boolean; name?: string }>(
  kind: CardKind, unitId: string, facts: readonly ReadyFact[], sets: readonly S[], pages: HandoverPages, units?: readonly NamedUnit[],
): { set: S; members: number } | null {
  const outline = (f: ReadyFact) => {
    const page = f.sourceId ? pages.get(`${f.sourceId}|${f.page}`) : undefined;
    return !!page && isOutlineFact({ ...f, anchor: f.anchor ?? "" }, page);
  };
  for (const set of sets.filter((x) => x.unitId === unitId && !misnamedSet(x, units)).sort((a, b) => a.id.localeCompare(b.id))) {
    const members = facts.filter((f) => f.conceptId === unitId && f.setId === set.id);
    const rows = members.map((m) => ({ ...m, keySlot: m.keySlot ?? keySlotOf(m.type as FactType), outline: outline(m), pos: m.setPos }));
    const askable = memberRowsOf(rows).askable.filter(Boolean).length;
    if (askable >= 2 && fillsCore(kind, rows.map((m) => ({ facet: m.facet, type: m.type, outline: m.outline, anchorKind: m.anchorKind })), namedMembersOf(rows, !!set.ordered))) {
      return { set, members: askable };
    }
  }
  return null;
}

/**
 * [P9h, decision 1] What a unit's core would be as a Kern at the settle stage, over its kept facts (`isKeptFact`): "fact" when
 * one is an askable core fact (`concept-fact-rows.ts › hasCoreToAsk`, the core row's own rule; [P9h, decision 2] a fact read
 * from a picture only as a definition, assumption or formula), "set" when a live set of it (`sets`) has ≥ 2 members he recalls
 * by name and fills a core facet (`coreSetOf`: its row would be the core) — [P9h5, X4 c] or has ≥ 3 such members, whatever
 * facet, TYPE or layer —, else null. Run 5 at its settle: Rh and Hygiene-Hypothese null (a first step, consequences and a
 * prophylaxis; claims that wait on p46), AB0-System "fact" (the p19 rule), 4 Arten von Allergien "set". [P9h6, run-12 S1] With
 * the upload's `units`, a set named like another unit and not like its own stands in for nothing (`misnamedSet`).
 */
export function kernReady(
  unit: { id: string; kind: CardKind }, facts: readonly ReadyFact[], sets: readonly { id: string; unitId: string; ordered?: boolean; name?: string }[], pages: HandoverPages,
  units?: readonly NamedUnit[],
): KernReadiness {
  const kept = facts.filter((f) => f.conceptId === unit.id && isKeptFact(f));
  if (hasCoreToAsk(unit.kind, kept, pages)) return "fact";
  return coreSetOf(unit.kind, unit.id, kept, sets, pages, units) ? "set" : null;
}

// §3 The plan

/** A unit as the plan reads it: the Kern order keys of `concept-reader-upload.ts › kernRanks` (its emphasis, its tier,
 *  `index`: its place in the join's order) and what bars it from a Kern's place — he chose its Kern flag (`kernLocked`),
 *  its card is committed (`cardRev`), it is a likely repeat of a concept of the module (`repeat`: a SAME_AS proposal);
 *  [P9h6] `twins`: the units that are it under another name (`handoverTwins`), never a pool successor beside it. */
export interface HandoverUnit { id: string; tier: Tier; emphasis: number; index: number; kernLocked?: boolean; cardRev?: number; repeat?: boolean; twins?: readonly string[] }
/** One Reader part's Kern proposals (KERN: ja): unit ids in its reply order, likely repeats left out and [P9h2, K4] units whose
 *  pages lie outside the part (`concept-reader-join.ts › ReaderJoin.kernBench`; a bench saved before P9h2 may hold them). */
export interface KernBenchPart { part: string; unitIds: readonly string[] }
/** One place handed over: `from` the Kern without a ready core, `to` its successor, `how` the successor's core, `own`: the
 *  successor came from the bench of `from`'s own part (`oneBenchEach`); [P9h6] `pool`: from its own part's pool, off the bench
 *  (`kernPools`; set only then, `own` true). */
export interface KernSwap { from: string; to: string; how: "fact" | "set"; own: boolean; pool?: true }

/** [P9h2, K4] A Reader part's place in reading order: `reader:<n>` (`concept-team-dag.ts › readerKey`) by n; a source's rest
 *  part (`› readerRestKey`), which the join reads after every numbered part, and any other key after them (`restOrder`). */
const partNo = (part: string): number => {
  const m = /^reader:(\d+)$/.exec(part);
  return m ? Number(m[1]) : Infinity;
};

/** [follow-up 56d1e31] Two parts after the numbered ones: a source's rest parts in reading order — `readerRestKey` first, a later
 *  one (`readerRestKey:<first page>`, `concept-reader-reread.ts › planRestParts`) by its first page as a number, `…:7` before
 *  `…:10` —, any other two by key. */
const restOrder = (a: string, b: string): number => {
  const x = /^(reader:rest:[^:]+)(?::(\d+))?$/.exec(a), y = /^(reader:rest:[^:]+)(?::(\d+))?$/.exec(b);
  if (x && y && x[1] === y[1]) return Number(x[2] ?? -1) - Number(y[2] ?? -1);
  return a < b ? -1 : a > b ? 1 : 0;
};

/**
 * [P9h2, K4] One bench per unit: the parts in reading order (`partNo`, `restOrder`, whatever order a stored bench lists them in), and a unit
 * on the bench of the first part that benched it only — it leaves every later bench — and once there. Run 7: reader:0 benched
 * AB0-System second and reader:1 third (from p25), so reader:1's Kern Hygiene-Hypothese could take reader:0's next as its own;
 * replayed with Rh ready, it did, and the upload lost its allergy Kern.
 */
function oneBenchEach(bench: readonly KernBenchPart[]): KernBenchPart[] {
  const seen = new Set<string>();
  const first = (id: string): boolean => (seen.has(id) ? false : (seen.add(id), true));
  return [...bench].sort((a, b) => partNo(a.part) - partNo(b.part) || restOrder(a.part, b.part))
    .map((p) => ({ part: p.part, unitIds: p.unitIds.filter(first) }));
}

/**
 * [P9h, decision 1] The hand-over plan. The Kerns (`kerns`, unit ids) without a ready core (`readiness`: `kernReady` per unit;
 * none listed = none) are taken in `kernRanks` order — the place on the bench (`kernAt`, a part's first = 0), emphasis, the
 * higher tier, the join's order —, every unit on one bench ([P9h2, K4] `oneBenchEach`). Each one's place goes to the first
 * ready candidate on its own part's bench; only once every such place has had its own part's turn does a place still free go
 * to the best ready candidate of any part — by bench place, a fact core before a set row only on a tie, then `kernRanks`
 * order —; with none it stays. A candidate is a unit of the bench that is no Kern at that moment (a successor seated earlier
 * in the plan is one), no likely repeat, not locked by him and without a committed card; a Kern he locked or whose card is
 * committed keeps its place. The plan is free of the inputs' order, and a second pass over its result plans nothing: a Kern
 * without a successor found none, and the pool only shrank.
 * [P9h2, K4] Bench place, not a fact core first (P9h's order): replayed on run 7, Hygiene-Hypothese with Rh ready took
 * AB0-System (a fact core, third on reader:1's bench) over 4 Arten von Allergien (a set row, second), and an unready ART took
 * Staging und Grading (third on reader:2's) over Erythrozytenindizes (second); run 7 escaped by the join's order.
 * [P9h2, K4] Own parts first: in P9h's one pass, a Kern without a candidate of its own that ranked earlier took another
 * part's next ahead of that part's own Kern, which then kept its place without a core.
 * [P9h6, run-13 S1] With `pools` (`kernPools`: each Reader part's units by its pages), a Kern its own bench leaves without a
 * successor takes, before any other part's bench, the best ready open unit of its own part's pool — its part the bench part listing
 * it, else the pools holding it —, by `rankOrder`'s keys after the bench place (emphasis, the higher tier, the join's order: off
 * the bench the place is no key), never a twin of another seated Kern (`HandoverUnit.twins`; K12-5) — [P9h6 review COR-3] nor on its own
 * bench or another part's: run 12's reader:1 bench held „Blutgruppen – das AB0-System“, the p25 twin of the seated AB0-System, behind
 * an unready „4 Arten“. Run 13's „Absolutes und relatives Risiko“ (bench: three Kerns and Gøtzsche, picture-read) takes Hypothese.
 * Without `pools`: the plan as before; without `twins`, too.
 */
export function kernHandover(
  kerns: readonly string[], bench: readonly KernBenchPart[], readiness: ReadonlyMap<string, KernReadiness>, units: readonly HandoverUnit[], pools?: readonly KernBenchPart[],
): KernSwap[] {
  const byId = new Map(units.map((u) => [u.id, u]));
  const ready = (id: string): KernReadiness => readiness.get(id) ?? null;
  const placeOf = new Map(oneBenchEach(bench).flatMap((p) => p.unitIds.map((id, at) => [id, { part: p.part, unitIds: p.unitIds, at }] as const)));
  const kernAt = (id: string): number => placeOf.get(id)?.at ?? Infinity;
  const tierOrder = (a: Tier, b: Tier) => (a < b ? -1 : a > b ? 1 : 0);
  const rankOrder = (a: string, b: string): number => {
    const x = byId.get(a) as HandoverUnit, y = byId.get(b) as HandoverUnit, at = kernAt(a) - kernAt(b);
    return (Number.isNaN(at) ? 0 : at) || y.emphasis - x.emphasis || tierOrder(x.tier, y.tier) || x.index - y.index || (a < b ? -1 : a > b ? 1 : 0);
  };
  const fixed = (u: HandoverUnit | undefined) => !u || !!u.kernLocked || (u.cardRev ?? 0) > 0;
  const factFirst = (a: string, b: string) => Number(ready(a) === "set") - Number(ready(b) === "set");
  const seated = new Set(kerns.filter((id) => byId.has(id)));
  const open = (id: string) => !seated.has(id) && ready(id) !== null && !fixed(byId.get(id)) && !byId.get(id)?.repeat;
  const swaps: KernSwap[] = [];
  const seat = (from: string, to: string | undefined, own: boolean, pool = false): boolean => {
    if (!to) return false;
    seated.delete(from);
    seated.add(to);
    swaps.push({ from, to, how: ready(to) as "fact" | "set", own, ...(pool ? { pool: true as const } : {}) });
    return true;
  };
  // [P9h6; review COR-3] Never a twin of another seated Kern, on the bench, in the pool or across benches.
  const twins = (a: string, b: string) => !!byId.get(a)?.twins?.includes(b) || !!byId.get(b)?.twins?.includes(a);
  const twinOfSeated = (id: string, from: string) => [...seated].some((k) => k !== from && twins(k, id));
  const left: string[] = [];
  for (const from of [...seated].filter((id) => !ready(id) && !fixed(byId.get(id))).sort(rankOrder)) {
    if (!seat(from, placeOf.get(from)?.unitIds.find((id) => open(id) && !twinOfSeated(id, from)), true)) left.push(from);
  }
  // [P9h6] Its own part's pool, off the bench: a Kern's part is the bench part listing it, else every pool holding it.
  const poolOf = (kern: string): string[] => {
    const part = placeOf.get(kern)?.part;
    return [...new Set((pools ?? []).filter((p) => (part === undefined ? p.unitIds.includes(kern) : p.part === part)).flatMap((p) => p.unitIds))];
  };
  const offBench = (a: string, b: string): number => {
    const x = byId.get(a) as HandoverUnit, y = byId.get(b) as HandoverUnit;
    return y.emphasis - x.emphasis || tierOrder(x.tier, y.tier) || x.index - y.index || (a < b ? -1 : a > b ? 1 : 0);
  };
  const rest = pools ? left.filter((from) => !seat(from, poolOf(from).filter((id) => open(id) && !twinOfSeated(id, from)).sort(offBench)[0], true, true)) : left;
  const byPlace = (a: string, b: string) => kernAt(a) - kernAt(b) || factFirst(a, b) || rankOrder(a, b);
  for (const from of rest) seat(from, [...placeOf.keys()].filter((id) => open(id) && !twinOfSeated(id, from)).sort(byPlace)[0], false);
  return swaps;
}

/**
 * [P9h6, run-13 S1] Each Reader part's pool for the hand-over (`kernHandover`): the ids of every upload unit whose pages
 * [pageFrom, pageTo] overlap the part's input pages (`team-knowledge-io.ts › ReaderTaskInput.pages`) on its source, the part keyed
 * as its bench is (the task key). A unit without pages is in no pool, and a part without a reader task has none.
 */
export function kernPools(
  parts: readonly { key: string; sourceId: string; pages: readonly number[] }[],
  units: readonly { id: string; sourceId: string; pageFrom: number | null; pageTo: number | null }[],
): KernBenchPart[] {
  return parts.map((p) => {
    const pages = p.pages.filter((n) => Number.isFinite(n)), from = Math.min(...pages), to = Math.max(...pages);
    return { part: p.key, unitIds: units.filter((u) => u.sourceId === p.sourceId && u.pageFrom !== null && u.pageTo !== null && u.pageFrom <= to && u.pageTo >= from).map((u) => u.id) };
  });
}

/**
 * [P9h6, run-12 K12-5] The units that are each unit under another name, for the hand-over's pool step (`HandoverUnit.twins`):
 * `concept-twin-names.ts › twinUnitsOf` over the units with their label lists and sources (`TwinUnit`), or one term by name
 * (`› sameTermNames` over `› plainNameKey`). Run 12's AB0 lived as reader:0's AB0-System (p18–20) and reader:1's „Blutgruppen – das
 * AB0-System“ (p25): replayed, the p25 twin would have taken a second Kern's place had 4 Arten been unready.
 */
export function handoverTwins(units: readonly TwinUnit[]): Map<string, string[]> {
  return new Map(units.map((u) => [u.id, [...new Set([...twinUnitsOf(u, units, plainNameKey), ...units.filter((x) => x.id !== u.id && sameTermNames(x.name, u.name, plainNameKey)).map((x) => x.id)])]]));
}
