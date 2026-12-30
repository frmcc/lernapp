/**
 * What the Konzept-Lernen team engine's holdout author reads (docs/concepts-items.md, book §4.4
 * author_holdout, §5.4.8, §7.12, K-E2), and the scope its composer (`team-exam-io.ts`) and its
 * reducer (`src/lib/team/team-exam-reducers.ts`) both build from it, so an author and its reducer
 * see a mock slot the same way: which family code asks it in, which row it stands for, and under
 * which key the family author's own builder reads it.
 *
 * A fresh slot of the mock's blueprint (`concept-mocks.ts › mockSlotId`) is H# by its position in
 * the task's `slotIds` and is asked in code's family (`MOCK_FORMAT_FAMILIES`): a single choice with
 * ≥ 2 code candidates, a statement (mc, kprim, statement) with an allowed basis, a short answer as a
 * list cue on a list, a reverse cue where `cueFormsFor` allows it, else a forward one, a case or a
 * long answer as a deep item at `MOCK_DEEP_DEPTH` in the KIND's forms (no chain, no route form); a
 * closed format on a list slot asks its first qualifying member without a slot of its own. The
 * three synthetic author inputs — quick, closed and depth — are built from the WHOLE task input, so
 * every slot keeps its key in a targeted `:r1` too (SK12-13): quick facts F1…Fn and lists S# as
 * `quickKeys` numbers them, closed targets C# with candidates K# as `closedTargets` numbers them,
 * deep slots D# as `depthScope` does.
 *
 * `HoldoutReads` is the seam (the depth roles' `DepthReads` plus the mock, its bank, the echo bank
 * and the statements' verdicts): suites pass rows of their own; `DB_HOLDOUT_READS` is the database's.
 * Read-only, every query scoped to the user.
 */
import { prisma } from "@/lib/db";
import type { ClosedTargetInput, DepthSlotInput, HoldoutAuthorInput } from "@/lib/concepts/concept-item-dag";
import { KIND_DEPTH_FORMS, ROUTE_FORMS, formAllowed, type Depth } from "@/lib/concepts/concept-item-contract";
import { basisAllowed, candidatesFor, type MutationContext } from "@/lib/concepts/concept-mutations";
import { HOLDOUT_FORMATS, MOCK_DEEP_DEPTH, MOCK_FORMAT_FAMILIES, holdoutDedupeKey, mockSlotId, parseBlueprint, type MockBlueprint, type MockSlot } from "@/lib/concepts/concept-mocks";
import { setRecall } from "@/lib/concepts/concept-set-recall";
import { DB_DEPTH_READS, depthScope, type DepthLecture, type DepthReads, type DepthScope, type DepthTaskInput } from "@/lib/quiz/team-depth-reads";
import type { HoldoutFamily } from "@/lib/quiz/team-exam-parse";
import { closedTargets, type ClosedTarget } from "@/lib/quiz/team-items-io";
import {
  askableMembers, cueFormTaken, cueFormsFor, type ClosedTaskInput, type ItemConcept, type ItemFact, type ItemSet, type QuickTaskInput,
} from "@/lib/quiz/team-items-reads";

// SECTIONS (grep "^// §"):
//   §1 Reads · §2 Slot families · §3 The scope

// §1 Reads

export type HoldoutTaskInput = HoldoutAuthorInput;
/** Bank items per lecture the prompt shows: the latest 30 (book §7.12 „the last 30 bank items“); the echo check reads them all. */
export const HOLDOUT_BANK_MAX = 30;
/** The mock statuses whose fresh slots are still authored: before the sitting (a started mock's empty slots are gone). */
const AUTHORABLE: ReadonlySet<string> = new Set(["planned", "proposed", "ready"]);

/** A mock as the holdout author reads it; `blueprint` null while unassembled (`parseBlueprint`). */
export interface HoldoutMock { id: string; semester: number; subjectMain: string; moduleCode: string; examId: string; status: string; blueprint: MockBlueprint | null }
/** A practice item of a lecture: what the student has seen (its text) and the facts it cites. */
export interface BankStem { id: string; text: string; factIds: string[] }
export interface HoldoutReads extends DepthReads {
  mock(userId: string, mockId: string): Promise<HoldoutMock | null>;
  /** Per lecture its latest ≤ `HOLDOUT_BANK_MAX` items that are not retired, newest first — twins and other mocks' items
   *  included, this mock's own drafts („ho:<mockId>:“) left out. */
  bank(userId: string, lectureIds: readonly string[], mockId: string): Promise<Map<string, BankStem[]>>;
  /** Per lecture EVERY item that is not retired, newest first, this mock's own drafts left out: what the reducer's bank-echo
   *  check holds a draft against (book §7.12 „any bank item of the lecture“, SK12-12) — the prompt shows only `bank`'s 30. */
  echoBank(userId: string, lectureIds: readonly string[], mockId: string): Promise<Map<string, BankStem[]>>;
  /** Per concept its statements' verdicts (retired ones left out), oldest first. */
  verdicts(userId: string, conceptIds: readonly string[]): Promise<Map<string, ("true" | "false")[]>>;
}

const json = <T,>(t: string | null | undefined, f: T): T => { try { return t ? (JSON.parse(t) as T) : f; } catch { return f; } };

/** Per lecture its items that are not retired, newest first (at most `take` each), this mock's own drafts left out. */
async function bankRows(userId: string, lectureIds: readonly string[], mockId: string, take?: number): Promise<Map<string, BankStem[]>> {
  const ids = [...new Set(lectureIds)];
  const rows = await Promise.all(ids.map((lectureId) => prisma.conceptItem.findMany({
    where: { userId, lectureId, status: { not: "retired" }, NOT: { dedupeKey: { startsWith: holdoutDedupeKey(mockId, "") } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }], ...(take ? { take } : {}), select: { id: true, text: true, targets: true },
  })));
  return new Map(ids.map((id, i) => [id, rows[i].map((r) => ({ id: r.id, text: r.text, factIds: json<{ facts?: string[] }>(r.targets, {}).facts ?? [] }))]));
}

/** The holdout author's reads against the database (the depth roles' plus three); every query scoped to the user. */
export const DB_HOLDOUT_READS: HoldoutReads = {
  ...DB_DEPTH_READS,
  async mock(userId, mockId) {
    const m = await prisma.conceptMock.findFirst({
      where: { id: mockId, userId }, select: { id: true, semester: true, subjectMain: true, moduleCode: true, examId: true, status: true, blueprint: true },
    });
    return m ? { ...m, blueprint: parseBlueprint(m.blueprint) } : null;
  },
  bank: (userId, lectureIds, mockId) => bankRows(userId, lectureIds, mockId, HOLDOUT_BANK_MAX),
  echoBank: (userId, lectureIds, mockId) => bankRows(userId, lectureIds, mockId),
  async verdicts(userId, conceptIds) {
    const ids = [...new Set(conceptIds)], out = new Map(ids.map((id) => [id, [] as ("true" | "false")[]]));
    if (!ids.length) return out;
    const rows = await prisma.conceptItem.findMany({
      where: { userId, family: "statement", status: { not: "retired" }, conceptId: { in: ids } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { conceptId: true, secret: true },
    });
    for (const r of rows) {
      const v = json<{ verdict?: string }>(r.secret, {}).verdict;
      if (r.conceptId && (v === "true" || v === "false")) out.get(r.conceptId)?.push(v);
    }
    return out;
  },
};

// §2 Slot families

/** A slot of the task: its call key, its id and its blueprint entry (null when the blueprint no longer has it). */
interface AskedSlot { key: string; slotId: string; slot: MockSlot | null }
/** A slot code asks, before the scopes: its family, the row it stands for (a closed slot's once its target is found), a closed
 *  slot's options (its fact, or its list's members) and target, a deep slot's input. */
interface Pending { a: AskedSlot & { slot: MockSlot }; family: HoldoutFamily; unitId?: string; options?: ItemFact[]; closed?: ClosedTargetInput; deep?: DepthSlotInput }
type Planned = Pending & { unitId: string };

/** A short answer: a list cue on a list with ≥ 2 askable members (none marked unsuitable as a list), a fact's reverse cue where
 *  code asks one, else its forward cue where one may stand (`cueFormTaken`). */
function quickFamily(s: MockSlot, facts: ReadonlyMap<string, ItemFact>, sets: ReadonlyMap<string, ItemSet>): { family: HoldoutFamily; unitId: string } | string {
  if (s.unitKind === "set") {
    const set = sets.get(s.unitId), members = set ? askableMembers(set.members) : [];
    if (!set || setRecall(set, members).members.length < 2) return `list ${s.unitId} has fewer than 2 askable members`;
    if (members.some((m) => m.unsuitable.includes("set"))) return `list ${set.name}: the list cue is marked unsuitable`;
    return { family: "set", unitId: set.id };
  }
  if (s.unitKind !== "fact") return `a ${s.unitKind} unit is no short answer`;
  const f = facts.get(s.unitId);
  if (!f?.teachable) return `fact ${s.unitId} is gone or not teachable`;
  if (cueFormsFor(f).includes("reverse")) return { family: "reverse", unitId: f.id };
  return cueFormTaken(f, "forward") ? { family: "forward", unitId: f.id } : `fact ${f.id}: no cue form left`;
}

/** A case or a long answer: the core's concept at the format's depth in its KIND's forms the facets allow — no chain (one
 *  item, one grading), no route form (a remedy's, never an exam's). */
function deepFamily(s: MockSlot, concepts: ReadonlyMap<string, ItemConcept>, coreFacts: readonly ItemFact[]): DepthSlotInput | string {
  if (s.unitKind !== "core") return `a ${s.unitKind} unit is no ${s.format} slot`;
  const c = concepts.get(s.unitId), depth = MOCK_DEEP_DEPTH[s.format] as Depth;
  if (!c) return `concept ${s.unitId} is gone`;
  const facets = new Set(coreFacts.filter((f) => f.conceptId === c.id && f.teachable).flatMap((f) => [f.facet, f.type]));
  const forms = (KIND_DEPTH_FORMS[c.kind][depth] ?? []).filter((f) => f !== "chain" && !ROUTE_FORMS.has(f) && formAllowed(f, c.kind, facets));
  if (!forms.length) return `${c.name}: no ${c.kind} form at depth ${depth}`;
  return { conceptId: c.id, depth, forms, purpose: "exam_format", examFormat: s.format };
}

/** A closed slot's target: the first option that qualifies — a single choice not marked unsuitable with ≥ 2 code candidates
 *  (K-R10), a statement with an allowed basis over its concept's verdicts (`basisAllowed`, as the night's `closedTargetsFor`). */
function closedTarget(family: "sc" | "statement", options: readonly ItemFact[], contexts: ReadonlyMap<string, MutationContext>,
  verdicts: ReadonlyMap<string, ("true" | "false")[]>): ClosedTargetInput | null {
  for (const f of options) {
    const ctx = contexts.get(f.id);
    if (!ctx || (family === "sc" && f.unsuitable.includes("sc"))) continue;
    const cands = candidatesFor(f, ctx, family);
    if (family === "sc") {
      if (cands.length >= 2) return { factId: f.id, format: "sc", candidateIds: cands.map((c) => c.id), basisAllowed: null };
      continue;
    }
    const basis = basisAllowed(verdicts.get(f.conceptId) ?? [], cands);
    if (basis.true || basis.candidateIds.length) return { factId: f.id, format: "statement", candidateIds: cands.map((c) => c.id), basisAllowed: basis };
  }
  return null;
}

/** `reads` keeping each fact's mutation context across the scope's two reads of it (the families, then `closedTargets`). */
function keptContexts(reads: HoldoutReads): HoldoutReads {
  const kept = new Map<string, MutationContext>();
  return {
    ...reads,
    async mutationContexts(userId, facts) {
      const missing = facts.filter((f) => !kept.has(f.id));
      if (missing.length) for (const [id, c] of await reads.mutationContexts(userId, missing)) kept.set(id, c);
      return new Map(facts.flatMap((f) => { const c = kept.get(f.id); return c ? [[f.id, c] as [string, MutationContext]] : []; }));
    },
  };
}

// §3 The scope

/** A slot code asks: its call key H#, its id and blueprint entry, code's family, its lecture, and the key its family's builder
 *  reads it under (`ref`: F#/S# quick, C# closed, D# deep) with the row that key stands for (`unitId`: fact, list or concept). */
export interface HoldoutSlot { key: string; slotId: string; slot: MockSlot; family: HoldoutFamily; lectureId: string; ref: string; unitId: string }
/** `candidateKeys`: per closed target its candidates' K keys, in the target's order; `facts`, `sets`, `concepts`: every row the
 *  slots read (a closed target's siblings and a deep slot's partners included); `bank`: per slot lecture its practice items. */
export interface HoldoutScope {
  mock: HoldoutMock | null; slots: HoldoutSlot[]; warnings: string[];
  quick: QuickTaskInput; closed: ClosedTaskInput; depth: DepthTaskInput;
  closedTargets: ClosedTarget[]; candidateKeys: Map<string, string[]>; depthScope: DepthScope;
  facts: Map<string, ItemFact>; sets: Map<string, ItemSet>; concepts: Map<string, ItemConcept>; lectures: DepthLecture[]; bank: Map<string, BankStem[]>;
}

const unique = <T,>(xs: Iterable<T>) => [...new Set(xs)];
function emptyScope(mock: HoldoutMock | null, warnings: string[]): HoldoutScope {
  return {
    mock, slots: [], warnings, quick: { lectureId: "", factIds: [], setIds: [], studyIds: [], coreIds: [] }, closed: { targets: [] }, depth: { slots: [], mode: "grounded" },
    closedTargets: [], candidateKeys: new Map(), depthScope: { legacy: false, slots: [], warnings: [] }, facts: new Map(), sets: new Map(), concepts: new Map(), lectures: [], bank: new Map(),
  };
}

/**
 * The slots of a holdout task code asks (H by position in `slotIds`): a slot still in the mock's blueprint, fresh and unfilled,
 * of a holdout format, whose family code can ask (§2) — each other one skipped with a warning; the synthetic author inputs over
 * the WHOLE task input and their scopes (`closedTargets`, `depthScope`: a target or a slot they drop is skipped too), the K keys,
 * the slots' lectures and their banks. A mock that is gone, unassembled or no longer before its sitting has no slot. Read-only.
 */
export async function holdoutScope(reads: HoldoutReads, userId: string, input: HoldoutTaskInput): Promise<HoldoutScope> {
  const mock = await reads.mock(userId, input.mockId);
  if (!mock?.blueprint) return emptyScope(mock, [`mock ${input.mockId} is gone or has no blueprint`]);
  if (!AUTHORABLE.has(mock.status)) return emptyScope(mock, [`mock ${mock.id} is ${mock.status}: its slots are no longer authored`]);
  const bySlot = new Map(mock.blueprint.slots.map((s) => [mockSlotId(s), s]));
  const asked: AskedSlot[] = input.slotIds.map((slotId, i) => ({ key: `H${i + 1}`, slotId, slot: bySlot.get(slotId) ?? null }));
  const unitsOf = (kind: MockSlot["unitKind"]) => unique(asked.flatMap((a) => (a.slot?.unitKind === kind ? [a.slot.unitId] : [])));
  const [factRows, setRows] = await Promise.all([reads.facts(userId, unitsOf("fact")), reads.sets(userId, unitsOf("set"))]);
  const facts = new Map(factRows.map((f) => [f.id, f])), sets = new Map(setRows.map((s) => [s.id, s]));
  const [conceptRows, coreFacts] = await Promise.all([
    reads.concepts(userId, unique([...factRows.map((f) => f.conceptId), ...setRows.map((s) => s.conceptId), ...unitsOf("core")])), reads.conceptFacts(userId, unitsOf("core")),
  ]);
  const concepts = new Map(conceptRows.map((c) => [c.id, c]));
  const warnings: string[] = [], pending: Pending[] = [];
  // A fact the blueprint asks as a slot of its own is never a list slot's closed member too.
  const ownSlot = new Set(mock.blueprint.slots.filter((s) => s.unitKind === "fact").map((s) => s.unitId));
  const seen = new Set<string>();
  for (const a of asked) {
    const skip = (why: string) => warnings.push(`${a.key}: ${why}`);
    const s = a.slot;
    if (seen.has(a.slotId)) { skip(`slot ${a.slotId} is asked twice`); continue; }
    seen.add(a.slotId);
    if (!s) { skip(`slot ${a.slotId} is not in the blueprint`); continue; }
    if (!s.fresh || s.itemId) { skip(`slot ${a.slotId} is filled from the pool`); continue; }
    if (!HOLDOUT_FORMATS.has(s.format)) { skip(`a ${s.format} slot has no holdout author (pool items only)`); continue; }
    const slotted = { ...a, slot: s }, families = MOCK_FORMAT_FAMILIES[s.format];
    if (families.includes("deep")) {
      const d = deepFamily(s, concepts, coreFacts);
      if (typeof d === "string") skip(d); else pending.push({ a: slotted, family: "deep", unitId: d.conceptId, deep: d });
    } else if (families.includes("single_choice") || families.includes("statement")) {
      const fact = s.unitKind === "fact" ? facts.get(s.unitId) : undefined;
      const options = s.unitKind === "fact" ? (fact ? [fact] : []) : s.unitKind === "set" ? (sets.get(s.unitId)?.members ?? []).filter((m) => !ownSlot.has(m.id)) : null;
      if (!options) skip(`a ${s.unitKind} unit is no ${s.format} slot`);
      else pending.push({ a: slotted, family: s.format === "sc" ? "sc" : "statement", options: options.filter((f) => f.teachable) });
    } else {
      const q = quickFamily(s, facts, sets);
      if (typeof q === "string") skip(q); else pending.push({ a: slotted, ...q });
    }
  }
  // closed targets: code's candidates for every option of every closed slot, one read
  const memo = keptContexts(reads), optionFacts = [...new Map(pending.flatMap((p) => p.options ?? []).map((f) => [f.id, f])).values()];
  const [contexts, verdicts]: [Map<string, MutationContext>, Map<string, ("true" | "false")[]>] = optionFacts.length
    ? await Promise.all([memo.mutationContexts(userId, optionFacts), reads.verdicts(userId, unique(optionFacts.map((f) => f.conceptId)))]) : [new Map(), new Map()];
  for (const p of pending) {
    if (!p.options) continue;
    const t = p.options.length ? closedTarget(p.family as "sc" | "statement", p.options, contexts, verdicts) : null;
    if (t) { p.unitId = t.factId; p.closed = t; continue; }
    warnings.push(`${p.a.key}: ${!p.options.length ? `no teachable fact on ${p.a.slot.unitKind} ${p.a.slot.unitId}`
      : p.family === "sc" ? "no fact with 2 code candidates for a single choice" : "no fact with an allowed statement basis"}`);
  }
  const planned = pending.filter((p): p is Planned => !!p.unitId);
  // the synthetic author inputs over every planned slot, and their scopes
  const of = (...fs: HoldoutFamily[]) => planned.filter((p) => fs.includes(p.family));
  const quickPlan = of("reverse", "forward"), setPlan = of("set"), closedPlan = of("sc", "statement"), deepPlan = of("deep");
  const lectureOfSet = (id: string) => concepts.get(sets.get(id)?.conceptId ?? "")?.lectureId;
  const closed: ClosedTaskInput = { targets: closedPlan.map((p) => p.closed as ClosedTargetInput) };
  const depth: DepthTaskInput = { slots: deepPlan.map((p) => p.deep as DepthSlotInput), mode: "grounded" };
  const [cs, ds] = await Promise.all([
    closed.targets.length ? closedTargets(memo, userId, closed) : { targets: [], facts: new Map<string, ItemFact>(), concepts: new Map<string, ItemConcept>() },
    depth.slots.length ? depthScope(reads, userId, depth) : { legacy: false, slots: [], warnings: [] } as DepthScope,
  ]);
  const slots: HoldoutSlot[] = [];
  for (const p of planned) {
    const base = { key: p.a.key, slotId: p.a.slotId, slot: p.a.slot, family: p.family };
    if (p.family === "reverse" || p.family === "forward") {
      slots.push({ ...base, lectureId: facts.get(p.unitId)?.lectureId ?? "", ref: `F${quickPlan.indexOf(p) + 1}`, unitId: p.unitId });
    } else if (p.family === "set") {
      const lectureId = lectureOfSet(p.unitId);
      if (lectureId) slots.push({ ...base, lectureId, ref: `S${setPlan.indexOf(p) + 1}`, unitId: p.unitId });
      else warnings.push(`${p.a.key}: list ${p.unitId} has no concept`);
    } else if (p.family === "deep") {
      const ref = `D${deepPlan.indexOf(p) + 1}`, d = ds.slots.find((x) => x.key === ref);
      if (d) slots.push({ ...base, lectureId: d.lecture.id, ref, unitId: d.concept.row.id });
      else warnings.push(`${p.a.key}: ${ds.warnings.find((x) => x.startsWith(`${ref}:`))?.slice(ref.length + 1).trim() ?? "its concept is no longer writable"}`);
    } else {
      const ref = `C${closedPlan.indexOf(p) + 1}`, t = cs.targets.find((x) => x.key === ref);
      if (t) slots.push({ ...base, lectureId: t.fact.lectureId, ref, unitId: t.fact.id });
      else warnings.push(`${p.a.key}: its ${p.family} target is no longer authorable`);
    }
  }
  // the quick input's lecture: its first slot's (the quick builder reads its facts and lists by key, never by it)
  const quick: QuickTaskInput = {
    lectureId: slots.find((s) => s.family === "reverse" || s.family === "forward" || s.family === "set")?.lectureId ?? "",
    factIds: quickPlan.map((p) => p.unitId), setIds: setPlan.map((p) => p.unitId), studyIds: [], coreIds: [],
  };
  let k = 0;
  const candidateKeys = new Map(cs.targets.map((t): [string, string[]] => [t.key, t.candidates.map(() => `K${++k}`)]));
  const lectureIds = unique(slots.map((s) => s.lectureId).filter(Boolean));
  const [lectures, bank] = lectureIds.length ? await Promise.all([reads.lectureRows(userId, lectureIds), reads.bank(userId, lectureIds, mock.id)]) : [[], new Map<string, BankStem[]>()];
  for (const s of setRows) for (const m of s.members) facts.set(m.id, m);
  for (const [id, f] of cs.facts) facts.set(id, f);
  for (const [id, c] of cs.concepts) concepts.set(id, c);
  for (const d of ds.slots) for (const c of [d.concept, ...d.partners]) { concepts.set(c.row.id, c.row); for (const f of c.facts) facts.set(f.id, f); }
  const slotOrder = (w: string) => Number(/^H(\d+):/.exec(w)?.[1] ?? 0);
  warnings.sort((a, b) => slotOrder(a) - slotOrder(b));
  return { mock, slots, warnings, quick, closed, depth, closedTargets: cs.targets, candidateKeys, depthScope: ds, facts, sets, concepts, lectures, bank };
}
