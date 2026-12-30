/**
 * Which memory rows a unit's card commit introduces (P9c, the FID-5 decision; docs/concepts-schedule.md
 * › „Roles“): the list `concept-fact-store.ts › commitCardRevision` hands to `introduceUnits`, split
 * from the fact store along the size cap, and the set rule `concept-memory-store.ts ›
 * retireMemberRows` mutes by, so a commit and the transition of the P9b engine's rows agree.
 *
 * A UNIT set — ≥ 2 of its teachable, unmuted members he can recall by name — is ONE set row at its
 * settled tier (`ConceptFactSet.tier`; none on T3, library only); of its members only those he
 * recalls by name and that state no claim of their own go without a fact row (`memberRowsOf`): a
 * claim member (`concept-facts.ts › isRowMember`) and a member the list recall never asks (no name,
 * or a name another member shares) keep one. Any other set (a course of statements, a set of claims,
 * a set the verifier left with one askable member) has no set row, and its members are plain facts.
 * A muted set has neither: its members live only through it. [P9d review FID-3/FID-4] A Kern's core
 * row needs a core to ask (`hasCoreToAsk`): a teachable core fact off any section-overview line —
 * a Kern with none waits (the commit after a repair or his tap that lands a real definition
 * introduces it), and a set-like Kern's set row stands in for its core. [P9f, call 3] A Kern's ONLY
 * askable core fact (`soleCoreFactOf`) gets no fact row of its own: the core row carries it, so one
 * fact is never two rows (the fourth Hämatologie run's AIDS core asked what its fact row asked).
 * [P9g, Must 3; call 1] The members of a set of definition lines (`definitionLinesOf`, rule 11's set) are
 * plain facts for the core rule (`listMember`): the core item asks the lines together. [P9h, decision 2] A fact
 * read from a picture is core only by its TYPE (`CoreCandidate.anchorKind`, `concept-facts.ts › PICTURE_CORE_TYPES`).
 * [P9h2] A numbered frame's member, recalled by its VALUE, keeps the row rule of its SUBJECT (`memberRowsOf`), and a
 * Kern's only core fact is the only one its core item can ask (`soleCoreFactOf`: a Theory onset never counts). [P9h4] A count
 * heading is no core fact (`askableCore`): a Kern whose only core it was has no core to ask, and the hand-over or P9g's repair acts.
 * [P9h6, run-12 S1] Nor is an acronym's name without a QUALIFIER (`CoreCandidate.qualifier`; run 12's „HIV: Human Immundeficiency Virus“).
 *
 * Pure: rows in, decisions out.
 */
import { NON_CORE_TYPES, isCoreFactOf, isRowMember, keySlotOf, pictureRead, type CardKind, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { isOutlineFact, noCoreClaim } from "@/lib/concepts/concept-fact-content";
import { coreAskable } from "@/lib/concepts/concept-item-core-cues";
import { memberNamesOf } from "@/lib/concepts/concept-item-terms";
import type { NewUnit } from "@/lib/concepts/concept-memory-store";
import { compactForm, normalizeDe, stripLeading } from "@/lib/concepts/concept-normalize";

const asTier = (t: string | null | undefined): Tier => (t === "T1" || t === "T3" ? t : "T2");
/** A procedure memory row needs a taught fact of one of these facets (P9b Must 11). */
const PROCEDURE_ROW_FACETS: ReadonlySet<string> = new Set(["when", "steps", "formula"]);

/** A set as the row rule reads it (a stored `ConceptFactSet`, never a dropped one). */
export interface RowSet { id: string; muted: boolean }
/** A fact as the row rule reads it; `live` = teachable and not muted. */
export interface RowMember { id: string; setId: string | null; type: string; keySlot: string; subject: string; value: string; live: boolean }
export interface SetRowPlan {
  /** Sets with ONE set row: ≥ 2 live members he can recall by name. */
  unitSets: Set<string>;
  /** Live members without a fact row of their own: a unit set's members he recalls by name that
   *  state no claim of their own (`memberRowsOf`), every member of a muted set. */
  rowless: Set<string>;
}

/** A VALUE as the sibling rule compares it ("" when empty or „-“). */
const valueKey = (v: string): string => { const t = v.trim(); return t === "-" ? "" : compactForm(normalizeDe(t)); };

/**
 * [P9c review] Per live member of ONE set (in order): does he recall it by name — labelled
 * (`memberNamesOf` over the live members) and the label once; `team-items-reads.ts › askableMembers`
 * reads the same flags — and does it keep a fact row of its own? A member he recalls by name keeps one only when it
 * states a claim of its own (`concept-facts.ts › isRowMember`) and its VALUE is not the one every
 * member shares (a list written member-first, „Median – Lagemaß“, „Modus – Lagemaß“: the VALUE names
 * the set). A member the list recall never asks — no name (a step that states something, a claim
 * TYPE, a pronoun SUBJECT) or a name another member shares — always keeps one: else no item would
 * ever ask it. The settle prices a set by the same rule (`concept-settle.ts › settleTiers`), so the
 * rows a commit introduces are the slots the caps paid. [P9h2, K5] A numbered frame's member („Typ-I-…: Sofort-Typ“) is
 * recalled by its VALUE (`concept-item-terms.ts › memberNamesOf`), yet its fact pairs its number with that name, which no
 * recall of the names asks: its row is read by its SUBJECT (`MemberName.frame`) as before P9h2 — run 7's members of
 * „4 Arten von Allergien“ keep their rows and slots; only the list's recall changed.
 */
export function memberRowsOf(live: readonly Omit<RowMember, "id" | "setId" | "live">[]): { askable: boolean[]; row: boolean[] } {
  const names = memberNamesOf(live);
  const keys = names.map((n) => compactForm(stripLeading(normalizeDe(n.label))));
  const askable = keys.map((k) => !!k && keys.indexOf(k) === keys.lastIndexOf(k));
  const values = live.map((m) => valueKey(m.value));
  const shared = live.length >= 2 && !!values[0] && values.every((v) => v === values[0]);
  const rowName = (i: number) => (names[i].frame ? { side: "subject" as const, label: names[i].frame } : names[i]);
  return { askable, row: live.map((m, i) => !askable[i] || (!shared && isRowMember(m, rowName(i)))) };
}

/** Which of a unit's sets are UNIT sets (one set row) and which live members get no row: the rule
 *  the card commit introduces by, the P9b transition mutes by and every commit reconciles by
 *  (`concept-row-reconcile.ts › reconcileSetRows`). Members of a set not listed (a dropped one) are
 *  plain facts. [P9h2] A numbered frame's set and rows are as before: its recall names changed, not its flags (`memberRowsOf`). */
export function setRowPlan(sets: readonly RowSet[], members: readonly RowMember[]): SetRowPlan {
  const plan: SetRowPlan = { unitSets: new Set(), rowless: new Set() };
  for (const s of sets) {
    const live = members.filter((m) => m.setId === s.id && m.live);
    if (s.muted) { for (const m of live) plan.rowless.add(m.id); continue; }
    const rows = memberRowsOf(live);
    if (rows.askable.filter(Boolean).length < 2) continue;
    plan.unitSets.add(s.id);
    live.forEach((m, i) => { if (!rows.row[i]) plan.rowless.add(m.id); });
  }
  return plan;
}

/** A set member as the definition-lines rule reads it; `keySlot` from its TYPE when not given. */
export interface LineMember { setId: string | null; type: string; facet: string; subject: string; value: string; keySlot?: string }
/** A SUBJECT as one term (parentheticals out, articles out, no spaces or hyphens). */
const termKey = (s: string): string => compactForm(stripLeading(normalizeDe(s.replace(/\([^)]*\)/g, " ")).trim()));
/**
 * [P9g, Must 3; call 1] The sets among `facts` (a unit's, an upload's) that hold one term's definition lines —
 * rule 11's set (`CONCEPT_BUILD`: lines under a heading such as „Definition“ that define the term only
 * together, one member per line, SUBJECT the term): ≥ 2 members, every SUBJECT that one term, each a
 * definition by TYPE or FACET and none an example, a step or a sequence, and no list he recalls by name
 * (fewer than 2 askable members, `memberRowsOf`; „Lagemaße: Median“, „Lagemaße: Modus“ is one). Run 5's
 * Anämien Kern filed its three p49 lines so; as set members they were never core, and its core fell to a
 * lab criterion on p52.
 */
export function definitionLinesOf(facts: readonly LineMember[]): Set<string> {
  const bySet = new Map<string, LineMember[]>();
  for (const f of facts) if (f.setId) bySet.set(f.setId, [...(bySet.get(f.setId) ?? []), f]);
  const lines = new Set<string>();
  for (const [setId, ms] of bySet) {
    const term = termKey(ms[0].subject);
    const defines = (m: LineMember) => !NON_CORE_TYPES.has(m.type) && (m.type === "definition" || m.facet === "definition");
    if (ms.length < 2 || !term || !ms.every((m) => termKey(m.subject) === term && defines(m))) continue;
    if (memberRowsOf(ms.map((m) => ({ ...m, keySlot: m.keySlot ?? keySlotOf(m.type as FactType) }))).askable.filter(Boolean).length < 2) lines.add(setId);
  }
  return lines;
}
/** [P9g, call 1] Is a fact a set member for the core rule (`concept-facts.ts › isCoreFactOf`'s `setMember`): in a
 *  set that holds no definition lines (`lines`: `definitionLinesOf` over its unit's facts)? */
export const listMember = (f: { setId: string | null }, lines: ReadonlySet<string>): boolean => !!f.setId && !lines.has(f.setId);

/** A unit's fact as the core rule reads it (`hasCoreToAsk`). [P9h, decision 2] `anchorKind` (`ConceptFact.anchorKind`): a fact read
 *  from a picture (`concept-facts.ts › pictureRead`) is core only as a definition, an assumption or a formula — every reader
 *  passes it; without it a fact counts as read from the text layer. [P9h2] `relation`: `soleCoreFactOf` reads a Theory onset by
 *  it („beginnt“); every stored reader passes it, without it only the VALUE's time words count. [P9h6, run-12 S1] `qualifier`: an
 *  acronym's expansion without one is a name, never core (`concept-fact-headings.ts › acronymName`); every stored reader passes it. */
export interface CoreCandidate {
  facet: string; type: string; setId: string | null; subject: string; value: string; anchor: string | null; sourceId: string | null; page: number; keySlot?: string;
  anchorKind?: string | null; relation?: string; qualifier?: string | null;
}

/** A page's text and title by `<sourceId>|<page>`, as the core rule reads them. */
type CorePages = ReadonlyMap<string, { text: string; title: string }>;
/** Is a fact a core fact he can be asked: a core fact of the KIND (`concept-facts.ts › isCoreFactOf`: a
 *  core facet, no member of a list — [P9g] a definition line is none, `lines` —, [P9h] read from a picture only
 *  by its TYPE) that rests on no section-overview line of its page (`concept-fact-content.ts › isOutlineFact`)? [P9h3, R4b] Never a
 *  remark rating its SUBJECT's weight: run 8's p18 kept AB0's p19 rule from being sole; [P9h4, SYS-2] nor a definition or claim
 *  whose VALUE only counts a list (`concept-fact-headings.ts › countHeading`): run 9's p25 „AB0-System: 4 Blutgruppen“ was AB0's
 *  sole core fact, the label over its table; [P9h6] nor an acronym's name without a QUALIFIER (`concept-fact-headings.ts ›
 *  acronymName`): run 12's HIV core. All: `concept-fact-content.ts › noCoreClaim`, the rule of every core side. */
function askableCore(kind: CardKind, f: CoreCandidate, pages: CorePages, lines: ReadonlySet<string>): boolean {
  const page = f.sourceId ? pages.get(`${f.sourceId}|${f.page}`) : undefined;
  return isCoreFactOf(kind, {
    facet: f.facet, type: f.type, setMember: listMember(f, lines), outline: !!page && isOutlineFact({ ...f, anchor: f.anchor ?? "" }, page),
    pictureRead: pictureRead(f.anchorKind),
  }) && !noCoreClaim(f);
}

/**
 * [P9d review FID-3/FID-4; decisions items 3 and 4] Does a Kern have a core to ask: one of `facts` (its
 * teachable, unmuted ones) a core fact (`concept-facts.ts › isCoreFactOf`: a core facet, no member of a
 * list — [P9g] a definition line is one, `definitionLinesOf` over `facts`) that rests on no section-overview
 * line of its page (`concept-fact-content.ts › isOutlineFact`; `pages` by `<sourceId>|<page>`)? The same
 * rule as the first-question planner's (`src/lib/team/team-code-roles.ts › isCoreFact`): no core row is
 * scheduled that no item serves. [P9h, decision 2] A fact read from a picture (`CoreCandidate.anchorKind`) is
 * one only by a definition, assumption or formula TYPE: run 6's Anämien Kern (p49, its definition, blocked by the
 * content filter) took a p52 lab cell for its core row, and both of its core items rightly retired.
 */
export function hasCoreToAsk(kind: CardKind, facts: readonly CoreCandidate[], pages: CorePages): boolean {
  const lines = definitionLinesOf(facts);
  return facts.some((f) => askableCore(kind, f, pages, lines));
}

/**
 * [P9f, call 3] The id of a Kern's ONLY askable core fact — `hasCoreToAsk`'s selection over its teachable,
 * unmuted `facts` holding exactly one ([P9g] two definition lines are two) —, else null (none, or two and
 * more). That fact gets no fact row of its own (`memoryUnitsOf`: the core row carries it), and the core item
 * asks it in place of a fact item. Kern selection is unchanged. [P9h2, K5] Only a fact the core item can ask counts
 * (`concept-item-core-cues.ts › coreAskable`: never a Theory Kern's onset or timing): run 7's AB0 core asked its p19 rule
 * alone, but the onset claim „Antikörperbildung – beginnt – durch Kontakt mit Darmbakterien“ made it one of two, so the rule
 * kept a fact row beside the core row and two items asked it (REG-1).
 */
export function soleCoreFactOf(kind: CardKind, facts: readonly (CoreCandidate & { id: string })[], pages: CorePages): string | null {
  const asked = askableCoreIds(kind, facts, pages);
  return asked.length === 1 ? asked[0] : null;
}

/** [P11 review r2 COR-02] The ids of the core facts a Kern's core item can ask: `hasCoreToAsk`'s selection over its teachable,
 *  unmuted `facts` that `concept-item-core-cues.ts › coreAskable` keeps (never a Theory onset or timing) — the facts the quick
 *  composer and the stand-in write a core cue from. None: no core cue can be written (the planner's `PlanKern.coreless`). */
export function askableCoreIds(kind: CardKind, facts: readonly (CoreCandidate & { id: string })[], pages: CorePages): string[] {
  const lines = definitionLinesOf(facts);
  const core = facts.filter((f) => askableCore(kind, f, pages, lines));
  return coreAskable(kind, core.map((f) => ({ id: f.id, facet: f.facet, subject: f.subject, relation: f.relation ?? "", value: f.value, qualifier: f.qualifier }))).map((f) => f.id);
}

export interface MemoryUnitsInput {
  common: Pick<NewUnit, "conceptId" | "semester" | "subjectMain" | "moduleCode" | "backfill" | "t2Spaced" | "focusAdd">;
  /** `core`: a Kern with a core to ask (`hasCoreToAsk`, read by `concept-row-reconcile.ts › kernCoreReady`);
   *  [P9f, call 3] `soleCore`: its only askable core fact (`soleCoreFactOf`), which the core row carries. */
  unit: { lectureId: string; tier: string | null; kern: boolean; built: boolean; core: boolean; soleCore?: string | null };
  /** The unit's own facts (no reference), card order. */
  facts: readonly (Omit<RowMember, "live"> & { lectureId: string; tier: string; muted: boolean })[];
  /** Ids of the teachable facts the card shows. */
  teachable: ReadonlySet<string>;
  /** Every fact the card shows (references included): a procedure row needs a taught one. */
  shown: readonly { teachable: boolean; facet: string }[];
  /** The unit's sets that are not dropped, card order, with their settled tier. */
  sets: readonly (RowSet & { tier: string })[];
  /** The concept and its confusion partner (`pairKeyOf`), and the facts of a teachable contrast. */
  pairKey: string | null; paired: ReadonlySet<string>;
  /** The unit's active procedure, if any. */
  procedureId: string | null;
  /** The next position among the upload's units of a tier (spreads the T2 intake days). */
  next: (tier: Tier) => number;
}

/**
 * A unit's memory units, in this order: its teachable, unmuted facts that have a row (`setRowPlan`),
 * its unit sets at their settled tier, a built Kern's core (T1) when it has a core to ask
 * (`unit.core`), and the procedure when a when, steps or formula fact of the unit is taught and the
 * unit is not T3. [P9f, call 3] The Kern's only askable core fact (`unit.soleCore`) has no fact row
 * while the core row is introduced: the core row carries it. `introduceUnits` makes a T3 unit library
 * only and keeps a row that exists (P2002), so a fact that becomes the sole core later keeps its row.
 */
export function memoryUnitsOf(x: MemoryUnitsInput): NewUnit[] {
  const { common, unit, next } = x;
  const plan = setRowPlan(x.sets, x.facts.map((f) => ({ ...f, live: x.teachable.has(f.id) && !f.muted })));
  const coreRow = unit.kern && unit.built && unit.core;
  const units: NewUnit[] = [];
  for (const f of x.facts) {
    if (!x.teachable.has(f.id) || f.muted || plan.rowless.has(f.id) || (coreRow && f.id === unit.soleCore)) continue;
    const tier = asTier(f.tier);
    units.push({ ...common, unitKind: "fact", unitId: f.id, lectureId: f.lectureId || unit.lectureId, tier, factType: f.type as FactType, pairKey: x.paired.has(f.id) ? x.pairKey : null, index: next(tier) });
  }
  for (const s of x.sets) {
    if (plan.unitSets.has(s.id)) units.push({ ...common, unitKind: "set", unitId: s.id, lectureId: unit.lectureId, tier: asTier(s.tier), index: next(asTier(s.tier)) });
  }
  if (coreRow) units.push({ ...common, unitKind: "core", unitId: common.conceptId, lectureId: unit.lectureId, tier: "T1", pairKey: x.pairKey, index: next("T1") });
  if (x.procedureId && asTier(unit.tier) !== "T3" && x.shown.some((f) => f.teachable && PROCEDURE_ROW_FACETS.has(f.facet))) {
    units.push({ ...common, unitKind: "procedure", unitId: x.procedureId, lectureId: unit.lectureId, tier: asTier(unit.tier), index: next(asTier(unit.tier)) });
  }
  return units;
}
