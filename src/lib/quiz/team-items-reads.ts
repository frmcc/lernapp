/**
 * What the Konzept-Lernen team engine's item roles read (docs/concepts-items.md, book §4.9), and the rows and rules the
 * composers and the reducers share: the task inputs, a stored fact / concept / list / item as the item roles see it, the
 * cue forms code asks of a fact, a study brief's and a Kern core's facts, the call-local keys of a quick task.
 *
 * `ItemReads` is the seam: `team-items-io.ts` composes over any implementation (suites pass rows of
 * their own) and `src/lib/team/team-item-reducers.ts` reads through the same one, so an author and
 * its reducer see a fact the same way; `DB_ITEM_READS` is the database's. Read-only, every query
 * scoped to the user.
 */
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { CARD_KINDS, CORE_FACETS, isCoreFactOf, isTeachable, pictureRead, type AnchorLevel, type CardKind, type FactPersons, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import type { AcceptForm, ItemSecret, ItemTargets, LexiconTerm, ModuleLexicon } from "@/lib/concepts/concept-item-types";
import type { ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { ClosedAuthorInput, ItemCheckInput, QuickAuthorInput } from "@/lib/concepts/concept-item-dag";
import type { MutationContext, MutationFact } from "@/lib/concepts/concept-mutations";
import { definitionLinesOf, listMember, memberRowsOf, setRowPlan, soleCoreFactOf } from "@/lib/concepts/concept-fact-rows";
import { keyTextOf, slotText } from "@/lib/concepts/concept-item-checks";
import { baseCueForms, forwardOwn } from "@/lib/concepts/concept-cue-forms";
import { moduleLexicon } from "@/lib/concepts/concept-module-lexicon";
import { isOutlineFact, noCoreClaim } from "@/lib/concepts/concept-fact-content";
import { oneColumn } from "@/lib/concepts/concept-item-keys";
import { sectionOf } from "@/lib/concepts/concept-page-sections";

// SECTIONS (grep "^// §"):
//   §1 Inputs, rows and shared rules · §2 Reads

// §1 Inputs, rows and shared rules

export type CueForm = "reverse" | "forward" | "set" | "study_brief" | "core";
export const CUE_FORMS: readonly CueForm[] = ["reverse", "forward", "set", "study_brief", "core"];
/** A rejected draft asked again with its reason (K-R8: one re-author, then the form is unsuitable). `ref` = the fact, set
 *  or unit id; `form` = the cue form, "sc" or "statement"; `from` [P9e Should 1 (e)] = the dead draft's form when the redo
 *  asks another one (a forward card for a key-bound reverse). */
export interface RedoRequest { ref: string; form: string; text: string; reason: string; from?: string }
export type QuickTaskInput = QuickAuthorInput & { redo?: RedoRequest[] };
export type ClosedTaskInput = ClosedAuthorInput & { redo?: RedoRequest[] };
/** `attemptId`: the „Ich meinte das“ attempt whose string an equivalence check judges. */
export type ItemCheckTaskInput = ItemCheckInput & { attemptId?: string };

/** A stored fact as the item roles read it. `aliases`: its ALSO_CALLED names (P9b Must 8: a subject key's are ACCEPT
 *  forms, a value key's only names of SUBJECT a cue may use); `note`: why it was dropped (`anchoredFacts`). */
export interface ItemFact extends MutationFact {
  lectureId: string; moduleCode: string; sourceId: string | null; page: number; facet: string; tier: Tier; status: FactStatus;
  variant: string | null; accept: AcceptForm[]; text: string; unsuitable: string[]; verifiedBy: string | null; aliases?: string[]; note?: string | null;
  /** [P9d] On an outline line of its page (`concept-fact-content.ts › isOutlineFact`): never core. */
  outline?: boolean;
  /** [P9h] `ConceptFact.anchorKind`: read from a picture (`concept-facts.ts › pictureRead`), core only by its TYPE. */
  anchorKind?: string | null;
  /** [P9h4, SYS-3] The slide heading over its anchor (`concept-page-sections.ts › sectionOf`). */
  section?: string | null;
}
export interface ItemConcept {
  id: string; name: string; kind: CardKind; kern: boolean; lectureId: string; moduleCode: string; semester: number; subjectMain: string; cardRev: number;
  /** CONFUSED_WITH and RIVAL_OF partners with the edge's feature. */
  partners: { id: string; name: string; feature: string }[];
}
export interface ItemSet { id: string; conceptId: string; name: string; ordered: boolean; size: number; status: string; anchor: string; page: number | null; members: ItemFact[] }
/** `language`: the material's (`ConceptLecture.language`), which reads a printed number key. */
export interface ItemLecture { id: string; title: string; moduleCode: string; subjectMain: string; semester: number; uploadId: string; language: string }
export interface StoredItem {
  id: string; family: ItemFamily; form: string | null; depth: number | null; text: string; secret: ItemSecret | null; targets: ItemTargets;
  conceptId: string | null; lectureId: string | null; moduleCode: string; status: string; holdout: boolean; lectureOnly: boolean; checkNote: string | null; version: number;
  authorRole: string | null; authorTaskId: string | null; dedupeKey: string;
}

/** Facts of a study brief or a core (their elements, book §5.3.1: 2–4). */
export const BRIEF_FACTS = 4;
/** Closed LAST_STEMS per concept. */
const LAST_STEMS = 6;
const STUDY_DESIGN = new Set(["design", "procedure"]);

const json = <T,>(text: string | null | undefined, fallback: T): T => { try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; } };
const asKind = (k: string | null | undefined): CardKind => ((CARD_KINDS as readonly string[]).includes(k ?? "") ? (k as CardKind) : "Definition");
const asTier = (t: string): Tier => (t === "T1" || t === "T3" ? t : "T2");
/** A page reference's word in the call's language, and a verbatim quote as the prompts show it. */
export const pageWord = (language: string) => (language === "english" ? "p." : "S.");
export const quoted = (s: string) => `„${slotText(s)}“`;

type FormFact = Pick<ItemFact, "type" | "keySlot" | "subject" | "relation" | "value" | "unsuitable">;
/** May a forward card ask the fact in place of its reverse one: forward not marked unsuitable, the
 *  fact states something beyond its key, and the key is no number (a number with its unit is a key
 *  worth knowing)? `instead` [P9e]: only where code asks no forward card of its own (`forwardOwn`) —
 *  a stand-in planned for a reverse that died for its key, never a second forward. */
export const forwardMayStandIn = (f: FormFact, instead = false): boolean => !f.unsuitable.includes("forward") && f.type !== "number" && !/\d/.test(keyTextOf(f))
  && (f.keySlot === "subject" ? !!(slotText(f.value) || slotText(f.relation)) : !!slotText(f.subject)) && !(instead && forwardOwn(f));
/** Does a forward card stand in for an asked reverse one (quick author rule 2, P8b: a key that is no
 *  term to know — a descriptive phrase — is asked by its statement instead), or [P9e Should 1 (e)]
 *  for a reverse one that died for its key (marked unsuitable): forward not asked itself, and it may
 *  (`forwardMayStandIn`)? */
const forwardStandsIn = (f: FormFact, forms: readonly CueForm[]) => (forms.includes("reverse") || f.unsuitable.includes("reverse")) && !forms.includes("forward")
  && forwardMayStandIn(f);

/** The cue forms code asks of a fact (the selector serves the other one when a form is missing):
 *  reverse when its key has ≤ 6 words; forward by `forwardOwn`; forms marked unsuitable (K-R8) never (`concept-cue-forms.ts ›
 *  baseCueForms`, [P9h5] moved along the size cap: the settle reads the same rule);
 *  a redo asks only its forms (a forward that stood in for the reverse is re-authored as forward). */
export function cueFormsFor(f: FormFact, redo: readonly string[] = []): CueForm[] {
  const forms: CueForm[] = baseCueForms(f);
  if (!redo.length) return forms;
  const asked = forms.filter((x) => redo.includes(x));
  return redo.includes("forward") && !asked.includes("forward") && forwardStandsIn(f, forms) ? [...asked, "forward"] : asked;
}
/** Does a cue of this form stand for the fact: a form code asked, or a forward card in place of an
 *  asked reverse one (`forwardStandsIn`) — only when the reply wrote no reverse card for the fact
 *  (`reverseWritten`), since the forward replaces it and never joins it. */
export function cueFormTaken(f: FormFact, form: CueForm, redo: readonly string[] = [], reverseWritten = false): boolean {
  const forms = cueFormsFor(f, redo);
  return forms.includes(form) || (form === "forward" && !reverseWritten && forwardStandsIn(f, forms));
}
/** A Study's brief facts (K-B3): its verified design/procedure and result facts, or null when either is missing. */
export function studyFactsOf(facts: readonly ItemFact[]): ItemFact[] | null {
  const verified = facts.filter((f) => f.status === "verified");
  const design = verified.filter((f) => STUDY_DESIGN.has(f.facet)), result = verified.filter((f) => f.facet === "result");
  return design.length && result.length ? [...design.slice(0, BRIEF_FACTS - 1), ...result].slice(0, BRIEF_FACTS) : null;
}
/** A Kern unit's core facts: its teachable core facts of the KIND's core facets (never an example, a step, a list
 *  member — [P9g] a definition line is none —, [P9d] an outline line's fact, [P9h] a picture-read fact of no
 *  `PICTURE_CORE_TYPES` type, run 5's p52, `concept-facts.ts › isCoreFactOf`, [P9h3, P9h4] a remark, a count heading,
 *  `noCoreClaim`), ≤ `BRIEF_FACTS` — each core facet's first before a second of any (P9b Must 7: a Clinical core keeps its
 *  definition by its criteria), T1 first within a facet, facet by facet in `CORE_FACETS` order; [P9e Could 3] one column of a
 *  facet's table cells (`concept-item-keys.ts › oneColumn`). `facets`: those a core cue names (`coreCueFacets`). */
export function coreFactsOf(kind: CardKind, facts: readonly ItemFact[], facets: readonly string[] = CORE_FACETS[kind]): ItemFact[] {
  const order = CORE_FACETS[kind].filter((f) => facets.includes(f));
  // [P9g, call 1] A line of a set of definition lines is no list member: the core cue asks the lines together.
  const lines = definitionLinesOf(facts.filter((f) => f.teachable).map((f) => ({ ...f, setId: f.setId ?? null })));
  const core = (f: ItemFact, facet: string) => f.teachable && f.facet === facet
    && isCoreFactOf(kind, { facet, type: f.type, setMember: listMember({ setId: f.setId ?? null }, lines), outline: !!f.outline, pictureRead: pictureRead(f.anchorKind) }) && !noCoreClaim(f);
  const groups = order.map((facet) => oneColumn(facts.filter((f) => core(f, facet)).sort((a, b) => Number(b.tier === "T1") - Number(a.tier === "T1"))));
  const picked = new Set([...groups.flatMap((g) => g.slice(0, 1)), ...groups.flatMap((g) => g.slice(1))].slice(0, BRIEF_FACTS));
  return groups.flat().filter((f) => picked.has(f));
}
/** [P9f, call 3] The id of a Kern's ONLY askable core fact among its unit's teachable facts (`concept-fact-rows.ts ›
 *  soleCoreFactOf`; an outline line's never, `outline` standing for the page; [P9h] `anchorKind` and [P9h2] `relation`
 *  go along: never a Theory onset), else null: its core item asks it in place of a fact item, as the core row
 *  carries it in place of a fact row. */
export function soleCoreOf(unit: Pick<ItemConcept, "kern" | "kind"> | undefined, facts: readonly ItemFact[]): string | null {
  if (!unit?.kern) return null;
  return soleCoreFactOf(unit.kind, facts.filter((f) => f.teachable && !f.outline).map((f) => ({ ...f, setId: f.setId ?? null })), new Map());
}
/** The members of a list code asks for by name (P8b 2, review IQ-2): taught, with a label
 *  (`concept-item-terms.ts › memberNamesOf` over the taught members: a claim member or a pronoun
 *  SUBJECT has none, a SUBJECT every member shares names the set and its VALUEs the members [P9c], so do
 *  a numbered frame's [P9h2]), each label once — two members sharing one (claims about one SUBJECT) are no names to recall. The
 *  quick composer's MEMBERS and the list draft read the same members in the same order; ≥ 2 of them
 *  make the set one memory row — the flags of `concept-fact-rows.ts › memberRowsOf`, by which
 *  `setRowPlan` introduces (a member not asked here keeps a fact row of its own). */
export function askableMembers<T extends { teachable?: boolean; type: string; keySlot: string; subject: string; value: string }>(members: readonly T[]): T[] {
  const taught = members.filter((m) => m.teachable);
  const { askable } = memberRowsOf(taught);
  return taught.filter((_, i) => askable[i]);
}
/** The memory unit a fact's cue or closed item books on, its `primary` [P9c]: the set's one row for
 *  a member without a row of its own — a member of a set he recalls by name that states no claim of
 *  its own (`concept-fact-rows.ts › setRowPlan` over the set's live members, the card commit's
 *  rule) — else the fact's own row. Such an item asks one member, never the list:
 *  its answer is an in-Runde exposure of the set row (`concept-memory-events.ts › memoryEvent`).
 *  `pool`: facts that may share its set (the draft context's). */
export function bookingOf(f: Pick<ItemFact, "id" | "setId">, pool: Iterable<ItemFact>): { kind: "fact" | "set"; id: string } {
  const setId = f.setId;
  if (!setId) return { kind: "fact", id: f.id };
  const members = [...pool].filter((m) => m.setId === setId).map((m) => ({ ...m, setId, live: !!m.teachable }));
  const plan = setRowPlan([{ id: setId, muted: false }], members);
  return plan.unitSets.has(setId) && plan.rowless.has(f.id) ? { kind: "set", id: setId } : { kind: "fact", id: f.id };
}
/** The call-local keys of a quick task: F per fact, S per set, U per study or core unit, by input position. */
export function quickKeys(input: QuickAuthorInput): { facts: [string, string][]; sets: [string, string][]; units: [string, string][] } {
  const units = [...new Set([...input.studyIds, ...input.coreIds])];
  return { facts: input.factIds.map((id, i) => [`F${i + 1}`, id]), sets: input.setIds.map((id, i) => [`S${i + 1}`, id]), units: units.map((id, i) => [`U${i + 1}`, id]) };
}
/** Deterministic order by a seed (FNV-1a per element): the candidate list, the option letters. */
export function seededOrder<T>(items: readonly T[], seed: string, idOf: (x: T) => string): T[] {
  const h = (s: string) => { let x = 0x811c9dc5; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 0x01000193); } return x >>> 0; };
  return [...items].sort((a, b) => h(`${seed}|${idOf(a)}`) - h(`${seed}|${idOf(b)}`) || idOf(a).localeCompare(idOf(b)));
}

// §2 Reads

export interface ItemReads {
  lecture(userId: string, lectureId: string): Promise<ItemLecture | null>;
  facts(userId: string, ids: readonly string[]): Promise<ItemFact[]>;
  /** Every live fact of these concepts. */
  conceptFacts(userId: string, conceptIds: readonly string[]): Promise<ItemFact[]>;
  /** The concepts' facts code located on their page but dropped over a cap (`cap…` notes, P9b
   *  Should 6): on the slide, never taught — CONTEXT for a forward cue's solve check. Optional: a
   *  reads without it shows live siblings only. */
  anchoredFacts?(userId: string, conceptIds: readonly string[]): Promise<ItemFact[]>;
  /** The titles of these source pages (`sourceId|page` → title; P9d Must 5 (c): a check's UNIT line
   *  names its item's slide). Optional: a reads without it shows no slide title. */
  pageTitles?(userId: string, pages: readonly { sourceId: string | null; page: number }[]): Promise<Map<string, string>>;
  concepts(userId: string, ids: readonly string[]): Promise<ItemConcept[]>;
  sets(userId: string, ids: readonly string[]): Promise<ItemSet[]>;
  items(userId: string, ids: readonly string[]): Promise<StoredItem[]>;
  lexicon(userId: string, moduleCode: string): Promise<ModuleLexicon>;
  /** A one-line definition per lexicon owner (a concept's first core fact, a fact's text). */
  definitions(userId: string, terms: readonly LexiconTerm[]): Promise<Map<string, string>>;
  /** Everything `candidatesFor` reads for these facts (siblings, set, module authors, pages, lexicon, design facts). */
  mutationContexts(userId: string, facts: readonly ItemFact[]): Promise<Map<string, MutationContext>>;
  /** The concepts' latest closed stems and statements, newest first. */
  recentStems(userId: string, conceptIds: readonly string[]): Promise<Map<string, string[]>>;
  /** His string of a „Ich meinte das“: the attempt's answer, else the item's open meant_that flag. */
  meantAnswer(userId: string, itemId: string, attemptId?: string): Promise<string | null>;
}

const FACT_SELECT = {
  id: true, conceptId: true, lectureId: true, moduleCode: true, sourceId: true, page: true, type: true, facet: true, tier: true, status: true, match: true,
  framed: true, risk: true, muted: true, subject: true, relation: true, value: true, qualifier: true, direction: true, system: true, variant: true, keySlot: true,
  persons: true, setId: true, setPos: true, accept: true, alsoCalled: true, anchor: true, text: true, unsuitableForms: true, verifiedBy: true, note: true, anchorKind: true,
} as const;
type FactSelected = Prisma.ConceptFactGetPayload<{ select: typeof FACT_SELECT }>;
const DEAD = ["dropped", "duplicate", "retired", "conflicted", "suspended"];

export function itemFactOf(f: FactSelected): ItemFact {
  const persons = json<Partial<FactPersons>>(f.persons, {});
  return {
    id: f.id, conceptId: f.conceptId, lectureId: f.lectureId, moduleCode: f.moduleCode, sourceId: f.sourceId, page: f.page, type: f.type as FactType, facet: f.facet,
    tier: asTier(f.tier), status: f.status as FactStatus, subject: f.subject, relation: f.relation, value: f.value, qualifier: f.qualifier,
    direction: f.direction === "up" || f.direction === "down" ? f.direction : "none", system: f.system as ItemFact["system"], variant: f.variant,
    keySlot: f.keySlot === "value" ? "value" : "subject", persons: persons.required?.length ? { required: persons.required, optional: persons.optional ?? [] } : null,
    setId: f.setId, pos: f.setPos, accept: json<AcceptForm[]>(f.accept, []), anchor: f.anchor, text: f.text, unsuitable: json<string[]>(f.unsuitableForms, []),
    verifiedBy: f.verifiedBy, teachable: !f.muted && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk }),
    aliases: json<unknown[]>(f.alsoCalled, []).filter((a): a is string => typeof a === "string" && !!a.trim()), note: f.note, anchorKind: f.anchorKind,
  };
}
/** The user's facts `where` selects, each flagged against its page when on an outline line (P9d Must 3). */
async function factsWhere(where: Prisma.ConceptFactWhereInput & { userId: string }): Promise<ItemFact[]> {
  const rows = await prisma.conceptFact.findMany({ where, orderBy: [{ setPos: "asc" }, { ordinal: "asc" }, { id: "asc" }], select: FACT_SELECT });
  const sourceId = { in: [...new Set(rows.flatMap((r) => (r.sourceId ? [r.sourceId] : [])))] };
  const pages = new Map((sourceId.in.length ? await prisma.conceptSourcePage.findMany({ where: { userId: where.userId, sourceId, page: { in: rows.map((r) => r.page) } },
    select: { sourceId: true, page: true, text: true, title: true } }) : []).map((p) => [`${p.sourceId}|${p.page}`, p]));
  return rows.map((r) => { const p = pages.get(`${r.sourceId}|${r.page}`); return { ...itemFactOf(r), outline: !!p && isOutlineFact(r, p), section: p ? sectionOf(r.anchor, p) : null }; });
}

/** The item roles' reads against the database; every query scoped to the user. */
export const DB_ITEM_READS: ItemReads = {
  lecture: (userId, lectureId) => prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: { id: true, title: true, moduleCode: true, subjectMain: true, semester: true, uploadId: true, language: true } }),
  facts: (userId, ids) => (ids.length ? factsWhere({ userId, id: { in: [...new Set(ids)] } }) : Promise.resolve([])),
  conceptFacts: (userId, conceptIds) => (conceptIds.length ? factsWhere({ userId, conceptId: { in: [...new Set(conceptIds)] }, status: { notIn: DEAD } }) : Promise.resolve([])),
  anchoredFacts: (userId, conceptIds) => (conceptIds.length ? factsWhere({ userId, conceptId: { in: [...new Set(conceptIds)] }, status: "dropped", note: { startsWith: "cap" } })
    : Promise.resolve([])),
  async pageTitles(userId, pages) {
    const sources = [...new Set(pages.flatMap((p) => (p.sourceId ? [p.sourceId] : [])))];
    if (!sources.length) return new Map();
    const rows = await prisma.conceptSourcePage.findMany({
      where: { userId, sourceId: { in: sources }, page: { in: [...new Set(pages.map((p) => p.page))] } }, select: { sourceId: true, page: true, title: true },
    });
    return new Map(rows.filter((r) => slotText(r.title)).map((r) => [`${r.sourceId}|${r.page}`, slotText(r.title)]));
  },
  async concepts(userId, ids) {
    if (!ids.length) return [];
    const want = [...new Set(ids)];
    const [rows, edges] = await Promise.all([
      prisma.concept.findMany({ where: { userId, id: { in: want } }, select: { id: true, name: true, cardKind: true, kern: true, lectureId: true, moduleCode: true, semester: true, subjectMain: true, cardRev: true } }),
      prisma.conceptEdge.findMany({
        where: { userId, type: { in: ["CONFUSED_WITH", "RIVAL_OF"] }, status: { in: ["active", "accepted", "applied"] }, OR: [{ fromId: { in: want } }, { toId: { in: want } }] },
        select: { fromId: true, toId: true, feature: true, from: { select: { name: true } }, to: { select: { name: true } } },
      }),
    ]);
    return rows.map((c) => ({
      id: c.id, name: c.name, kind: asKind(c.cardKind), kern: c.kern, lectureId: c.lectureId, moduleCode: c.moduleCode, semester: c.semester, subjectMain: c.subjectMain, cardRev: c.cardRev,
      partners: edges.filter((e) => e.fromId === c.id || e.toId === c.id).map((e) => (e.fromId === c.id ? { id: e.toId, name: e.to.name, feature: e.feature } : { id: e.fromId, name: e.from.name, feature: e.feature })),
    }));
  },
  async sets(userId, ids) {
    if (!ids.length) return [];
    const rows = await prisma.conceptFactSet.findMany({ where: { userId, id: { in: [...new Set(ids)] } }, select: { id: true, conceptId: true, name: true, ordered: true, size: true, status: true, anchor: true, page: true } });
    const members = rows.length ? await factsWhere({ userId, setId: { in: rows.map((s) => s.id) }, status: { notIn: DEAD } }) : [];
    return rows.map((s) => ({ ...s, anchor: s.anchor ?? "", members: members.filter((m) => m.setId === s.id) }));
  },
  async items(userId, ids) {
    if (!ids.length) return [];
    const rows = await prisma.conceptItem.findMany({ where: { userId, id: { in: [...new Set(ids)] } } });
    return rows.map((r) => ({
      id: r.id, family: r.family as ItemFamily, form: r.form, depth: r.depth, text: r.text, secret: json<ItemSecret | null>(r.secret, null),
      targets: json<ItemTargets>(r.targets, { facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null }), conceptId: r.conceptId, lectureId: r.lectureId,
      moduleCode: r.moduleCode, status: r.status, holdout: r.holdout, lectureOnly: r.lectureOnly, checkNote: r.checkNote, version: r.version, authorRole: r.authorRole, authorTaskId: r.authorTaskId, dedupeKey: r.dedupeKey,
    }));
  },
  lexicon: (userId, moduleCode) => moduleLexicon(userId, moduleCode),
  async definitions(userId, terms) {
    const out = new Map<string, string>();
    const factIds = terms.filter((t) => t.ownerKind === "fact" || t.ownerKind === "set_member").map((t) => t.ownerId);
    const conceptIds = terms.filter((t) => t.ownerKind === "concept").map((t) => t.ownerId);
    for (const f of await DB_ITEM_READS.facts(userId, factIds)) out.set(f.id, f.text);
    const [concepts, facts] = await Promise.all([DB_ITEM_READS.concepts(userId, conceptIds), DB_ITEM_READS.conceptFacts(userId, conceptIds)]);
    for (const c of concepts) {
      const mine = facts.filter((f) => f.conceptId === c.id && f.teachable);
      const first = coreFactsOf(c.kind, mine)[0] ?? mine.find((f) => f.facet === "definition") ?? mine[0];
      if (first) out.set(c.id, first.text);
    }
    return out;
  },
  async mutationContexts(userId, facts) {
    const out = new Map<string, MutationContext>();
    const lectures = [...new Set(facts.map((f) => f.lectureId))], modules = [...new Set(facts.map((f) => f.moduleCode))];
    const concepts = await DB_ITEM_READS.concepts(userId, [...new Set(facts.map((f) => f.conceptId))]);
    const partnerIds = concepts.flatMap((c) => c.partners.map((p) => p.id));
    const [lectureConcepts, uploads] = await Promise.all([
      prisma.concept.findMany({ where: { userId, lectureId: { in: lectures }, mergedIntoId: null }, select: { id: true } }),
      prisma.conceptLecture.findMany({ where: { userId, id: { in: lectures } }, select: { uploadId: true } }),
    ]);
    const [pool, authors, sets, lexicons, pageRows] = await Promise.all([
      DB_ITEM_READS.conceptFacts(userId, [...new Set([...lectureConcepts.map((c) => c.id), ...partnerIds])]),
      factsWhere({ userId, moduleCode: { in: modules }, type: "attribution", status: { notIn: DEAD } }),
      DB_ITEM_READS.sets(userId, [...new Set(facts.flatMap((f) => (f.setId ? [f.setId] : [])))]),
      Promise.all(modules.map((m) => DB_ITEM_READS.lexicon(userId, m))),
      prisma.conceptSourcePage.findMany({ where: { userId, source: { uploadId: { in: uploads.map((l) => l.uploadId) } } }, select: { text: true, tableText: true } }),
    ]);
    for (const f of facts) {
      const concept = concepts.find((c) => c.id === f.conceptId);
      const near = new Set([f.conceptId, ...(concept?.partners.map((p) => p.id) ?? [])]);
      const set = f.setId ? sets.find((s) => s.id === f.setId) : null;
      out.set(f.id, {
        siblings: pool.filter((x) => x.teachable && (near.has(x.conceptId) || x.lectureId === f.lectureId)),
        set: set ? { ordered: set.ordered, members: set.members } : null,
        authors: authors.filter((a) => a.teachable && a.moduleCode === f.moduleCode), pages: pageRows.map((p) => `${p.text}\n${p.tableText}`),
        keyForms: f.accept.map((a) => a.form), lexicon: lexicons[modules.indexOf(f.moduleCode)],
        designFacts: pool.filter((x) => x.conceptId === f.conceptId && x.facet === "design"),
      });
    }
    return out;
  },
  async recentStems(userId, conceptIds) {
    if (!conceptIds.length) return new Map();
    const rows = await prisma.conceptItem.findMany({
      where: { userId, conceptId: { in: [...new Set(conceptIds)] }, family: { in: ["single_choice", "statement"] }, status: { notIn: ["retired"] } },
      orderBy: { createdAt: "desc" }, select: { conceptId: true, text: true }, take: 200,
    });
    const out = new Map<string, string[]>();
    for (const r of rows) if (r.conceptId && (out.get(r.conceptId)?.length ?? 0) < LAST_STEMS) out.set(r.conceptId, [...(out.get(r.conceptId) ?? []), r.text]);
    return out;
  },
  async meantAnswer(userId, itemId, attemptId) {
    const a = attemptId ? await prisma.conceptAttempt.findFirst({ where: { id: attemptId, userId }, select: { answerText: true } }) : null;
    if (a?.answerText.trim()) return a.answerText.trim();
    const flag = await prisma.conceptItemFlag.findFirst({ where: { userId, itemId, kind: "meant_that", status: "open" }, orderBy: { createdAt: "desc" }, select: { answer: true } });
    return flag?.answer?.trim() || null;
  },
};
