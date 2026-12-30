// The night's authoring (book §4.4 author rows, §4.6 „night“, §5.4.6): tomorrow's needs from the day plan and the
// depth, quick and closed calls they become, weighed against the night's calls. Suite: teamnight.
// SECTIONS (grep "^// §"):
//   §1 The call budget · §2 Tomorrow's needs · §3 What is in flight · §4 The author tasks
import { prisma } from "@/lib/db";
import { CORE_FACETS, isTeachable, type AnchorLevel, type CardKind, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { KIND_DEPTH_FORMS, ROUTE_FORMS, formAllowed, type Depth, type DepthForm } from "@/lib/concepts/concept-item-contract";
import type { ItemSecret } from "@/lib/concepts/concept-item-types";
import { planClosedTasks, planDepthTasks, planQuickChunks, quickTasks, type ClosedTargetInput, type DepthWork, type QuickWork } from "@/lib/concepts/concept-item-dag";
import type { AuthoringNeed } from "@/lib/concepts/concept-item-select";
import { targetsOf } from "@/lib/concepts/concept-memory-events";
import type { MinutePlan } from "@/lib/concepts/concept-minutes";
import { basisAllowed, candidatesFor, CANDIDATES_MAX } from "@/lib/concepts/concept-mutations";
import type { PlanSlot } from "@/lib/concepts/concept-plan-candidates";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { effectiveMix, practiceClosedShare, type ExamFormat, type ModuleProfile } from "@/lib/concepts/concept-profile";
import type { AuthoringDemand } from "@/lib/concepts/concept-rounds";
import type { TaskStatus } from "@/lib/concepts/concept-team-contract";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import { DB_ITEM_READS, type QuickTaskInput } from "@/lib/quiz/team-items-reads";
import { KERN_CORE } from "@/lib/concepts/concept-kern-handover";
import type { OpenCore } from "@/lib/team/team-item-standin";

/**
 * Code plans the night's authoring, never a model: the selector's needs of the day plan
 * (`nightNeeds`) become `author_depth` slots (≤ 8 a call, `concept-item-dag.ts › planDepthTasks`),
 * `author_quick` chunks (≤ 6 facts, T1 first) and `author_closed` targets with their code
 * candidates (≤ 15), none for a ref an open author task or a `verifying` draft already covers.
 * Each call is weighed against the night's calls (`NightBudget`): depth first (the Kern lane
 * cannot serve without its item), then quick cues, then closed items (their unit is served in its
 * production form meanwhile); what does not fit stays a need for the next night. Refs only.
 */

// §1 The call budget

/** What a planned task costs in calls: its own and its checks' (a single choice is checked through
 *  two lenses; a report's re-check is its item check plus a fact re-check). */
export const NIGHT_CALLS = { key: 2, report: 2, relearn: 2, depth: 2, quick: 2, closedSc: 3, closedStatement: 2, stale: 1 } as const;
/** The night's calls, spent in the order its work is planned; a task that does not fit waits. */
export class NightBudget {
  constructor(public left: number) {}
  take(cost: number): boolean {
    if (cost > this.left) return false;
    this.left -= cost;
    return true;
  }
}

/** Tasks in order while the budget lasts; the rest waits for the next night. */
function within<T extends NewTask>(tasks: readonly T[], cost: (t: T) => number, budget: NightBudget): T[] {
  return tasks.filter((t) => budget.take(cost(t)));
}

const OPEN: TaskStatus[] = ["queued", "parked", "running", "reducing"];
const DEEP_FAMILIES = ["deep", "chain"];
const OPEN_FORMATS: readonly ExamFormat[] = ["open_short", "case", "open_long", "calc", "output"];
const str = (v: unknown): string => (typeof v === "string" ? v : "");
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.length > 0) : []);

// §2 Tomorrow's needs

export interface DeepNeed { conceptId: string; depth: Depth; form: DepthForm | null; partnerId: string | null; examFormat: boolean }
export interface ClosedNeed { factId: string; format: "sc" | "statement"; partnerId?: string }
/** `quick.focusIds` (only when there is one): the T3 facts a spaced row plans (`AuthoringDemand` `focusIds`). */
export interface NightNeeds {
  deep: DeepNeed[]; closed: ClosedNeed[]; quick: { factIds: string[]; setIds: string[]; coreIds: string[]; focusIds?: string[] }; discrimination: { conceptId: string; partnerId: string }[];
}
const asDepth = (d: number): Depth => Math.min(4, Math.max(1, Math.round(d))) as Depth;

/**
 * What the study day still needs written, in plan order (pure): the selector's need of every
 * planned slot and of every slot dropped for want of an item (`no_item`) — a closed need beside
 * the production form it is served with meanwhile, a chain or exam-format need beside a practice
 * item, a set's weak members — then what `concept-rounds.ts › authoringDemand` adds (its slots
 * without an item) and its discrimination pairs. One deep need per concept × depth, one closed
 * need per fact × format; procedure and integration needs are the sheet's and the week's. A T3
 * fact's quick need of a slot that is no sweep (a spaced row: only the attachment focus makes one; a
 * `no_item` drop too) is a focus id.
 */
export function nightNeeds(plan: MinutePlan, slots: ReadonlyMap<string, PlanSlot>, demand: AuthoringDemand): NightNeeds {
  const deep = new Map<string, DeepNeed>();
  const closed = new Map<string, ClosedNeed>();
  const facts = new Set<string>(), sets = new Set<string>(), cores = new Set<string>(), focus = new Set<string>();
  const addDeep = (n: DeepNeed) => { const k = `${n.conceptId}@${n.depth}`; if (!deep.has(k)) deep.set(k, n); };
  const addClosed = (factId: string, format: "sc" | "statement") => { const k = `${factId}|${format}`; if (!closed.has(k)) closed.set(k, { factId, format }); };
  const keys = [...plan.planned.map((i) => i.key), ...plan.dropped.filter((d) => d.reason === "no_item").map((d) => d.key)];
  for (const key of keys) {
    const slot = slots.get(key), need: AuthoringNeed | null | undefined = slot?.need, it = slot?.item;
    if (!need) continue;
    if (need.kind === "quick") {
      need.factIds.forEach((id) => facts.add(id)); need.setIds?.forEach((id) => sets.add(id)); need.coreIds?.forEach((id) => cores.add(id));
      if (it && it.tier === "T3" && it.unitKind === "fact" && it.kind !== "sweep" && it.unitId && need.factIds.includes(it.unitId)) focus.add(it.unitId);
    }
    else if (need.kind === "deep") addDeep({ conceptId: need.conceptId, depth: need.depth, form: need.form ?? null, partnerId: need.partnerId ?? null, examFormat: !!need.examFormat });
    else if (need.kind === "closed") addClosed(need.factId, need.format);
  }
  for (const d of demand.deep) addDeep({ conceptId: d.conceptId, depth: asDepth(d.depth), form: d.forms[0] ?? null, partnerId: d.partnerId, examFormat: d.examFormat });
  for (const c of demand.closed) addClosed(c.unitId, c.format);
  for (const q of demand.quick) { q.factIds.forEach((id) => facts.add(id)); q.setIds.forEach((id) => sets.add(id)); q.focusIds?.forEach((id) => focus.add(id)); }
  return {
    deep: [...deep.values()], closed: [...closed.values()], quick: { factIds: [...facts], setIds: [...sets], coreIds: [...cores], ...(focus.size ? { focusIds: [...focus] } : {}) },
    discrimination: [...demand.discrimination],
  };
}

/** Two plans' needs as one, `a`'s first (pure) — [owner, 2026-11-30] his day's, then each project's own plan
 *  (`src/lib/concepts/concept-project-scope.ts`), so the night's calls go to his day first: one deep need per concept ×
 *  depth, one closed need per fact × format, each id once. */
export function joinNeeds(a: NightNeeds, b: NightNeeds): NightNeeds {
  const once = <T>(xs: T[], key: (x: T) => string): T[] => { const seen = new Set<string>(); return xs.filter((x) => !seen.has(key(x)) && !!seen.add(key(x))); };
  const ids = (x: string[], y: string[]) => [...new Set([...x, ...y])];
  const focus = ids(a.quick.focusIds ?? [], b.quick.focusIds ?? []);
  return {
    deep: once([...a.deep, ...b.deep], (n) => `${n.conceptId}@${n.depth}`), closed: once([...a.closed, ...b.closed], (n) => `${n.factId}|${n.format}`),
    quick: { factIds: ids(a.quick.factIds, b.quick.factIds), setIds: ids(a.quick.setIds, b.quick.setIds), coreIds: ids(a.quick.coreIds, b.quick.coreIds), ...(focus.length ? { focusIds: focus } : {}) },
    discrimination: once([...a.discrimination, ...b.discrimination], (n) => `${n.conceptId}|${n.partnerId}`),
  };
}

/**
 * The forms a depth slot offers its author, 1–3 (book §7.9 „FORMS chosen by code“): a route form
 * or a chain alone; else the asked form first, then the KIND's other forms at that depth that its
 * facets allow (`formAllowed`), never a chain the selector did not ask for. Empty = nothing fits.
 */
export function slotForms(kind: CardKind, depth: Depth, asked: DepthForm | null, facets: ReadonlySet<string>): DepthForm[] {
  if (asked && (ROUTE_FORMS.has(asked) || asked === "chain")) return [asked];
  const ok = (f: DepthForm) => f !== "chain" && formAllowed(f, kind, facets);
  const all = KIND_DEPTH_FORMS[kind][depth] ?? [];
  return [...new Set([...(asked && ok(asked) ? [asked] : []), ...all.filter(ok)])].slice(0, 3);
}

/** A stored profile row as the pure format rules read it (only a confirmed mix counts). */
type ProfileRow = { semester: number; subjectMain: string; moduleCode: string; teil: number; examId: string | null; formatMix: string; confirmedAt: Date | null };
function profileOf(rows: readonly ProfileRow[], semester: number, subjectMain: string): ModuleProfile | null {
  const own = rows.filter((p) => p.semester === semester && p.subjectMain === subjectMain);
  const p = own.find((x) => x.teil === 0) ?? own[0];
  return p ? {
    id: null, semester: p.semester, subjectMain: p.subjectMain, moduleCode: p.moduleCode, teil: 0, examId: p.examId, formatMix: parseJson(p.formatMix, {}),
    durationMin: null, aids: [], literature: { slides: true, chapters: [] }, teilScope: "own", software: null, successorCode: null, hasAltklausur: false, source: null, note: "",
    confirmedAt: p.confirmedAt?.toISOString() ?? null,
  } : null;
}
/** The open format a deep item in exam format is written in: the largest open share of the
 *  module's mix (a confirmed profile, else the default), else a short open answer. */
export function examFormatOf(profile: ModuleProfile | null): ExamFormat {
  const mix = effectiveMix(profile);
  const best = [...OPEN_FORMATS].sort((a, b) => (mix[b] ?? 0) - (mix[a] ?? 0))[0];
  return (mix[best] ?? 0) > 0 ? best : "open_short";
}

// §3 What is in flight

/**
 * What is being written already (refs `fact:`, `set:`, `core:`, `deep:<concept>@<depth>`,
 * `sc:`/`statement:<fact>`): the inputs of every open author task of his (an upload's first
 * questions too) and every draft still `verifying` — a need among them waits for its draft.
 */
async function inFlight(userId: string): Promise<Set<string>> {
  const refs = new Set<string>();
  const [tasks, drafts] = await Promise.all([
    prisma.conceptTask.findMany({ where: { userId, status: { in: OPEN }, role: { in: ["author_quick", "author_depth", "author_closed"] } }, select: { role: true, input: true } }),
    prisma.conceptItem.findMany({ where: { userId, status: "verifying" }, select: { family: true, form: true, depth: true, conceptId: true, targets: true, secret: true } }),
  ]);
  for (const t of tasks) {
    const i = parseJson<Record<string, unknown>>(t.input, {});
    strs(i.factIds).forEach((id) => refs.add(`fact:${id}`)); strs(i.setIds).forEach((id) => refs.add(`set:${id}`)); strs(i.coreIds).forEach((id) => refs.add(`core:${id}`));
    for (const s of Array.isArray(i.slots) ? (i.slots as { conceptId?: unknown; depth?: unknown }[]) : []) refs.add(`deep:${str(s.conceptId)}@${Number(s.depth)}`);
    for (const x of Array.isArray(i.targets) ? (i.targets as { factId?: unknown; format?: unknown }[]) : []) refs.add(`${str(x.format)}:${str(x.factId)}`);
  }
  for (const d of drafts) {
    const t = targetsOf(d.targets);
    if (DEEP_FAMILIES.includes(d.family)) { refs.add(`deep:${d.conceptId}@${d.depth}`); continue; }
    const secret = parseJson<ItemSecret | null>(d.secret, null);
    if (secret && (secret.family === "single_choice" || secret.family === "statement")) { refs.add(`${secret.family === "single_choice" ? "sc" : "statement"}:${secret.factId}`); continue; }
    if (d.family === "forward_cue" && d.form === "core" && d.conceptId) refs.add(`core:${d.conceptId}`);
    t.facts.forEach((id) => refs.add(`fact:${id}`)); t.sets.forEach((id) => refs.add(`set:${id}`));
  }
  return refs;
}

// §4 The author tasks

const FACET_SELECT = { conceptId: true, facet: true, type: true, tier: true, status: true, match: true, framed: true, risk: true, muted: true, id: true } as const;
type FacetRow = { conceptId: string; facet: string; type: string; tier: string; status: string; match: string; framed: boolean; risk: boolean; muted: boolean; id: string };
const teachableRow = (f: FacetRow) => !f.muted && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });

/**
 * Depth slots (book §4.4 `author_depth`, §7.9): per need its concept's KIND forms (`slotForms`),
 * PURPOSE (a route's worked contrast, the exam's format, the concept's first deep item, else
 * normal), EXAM_FORMAT (`examFormatOf`, when the plan asks for it), the partner, `lastResult` = the
 * id of the concept's latest graded deep answer (a ref: the composer renders LAST_RESULT from it)
 * and `legacy` for a ladder concept without a teachable fact (ELEMENT_MODE legacy).
 */
async function depthWorkFor(userId: string, needs: readonly DeepNeed[], busy: ReadonlySet<string>): Promise<DepthWork[]> {
  const want = needs.filter((n) => !busy.has(`deep:${n.conceptId}@${n.depth}`));
  const ids = [...new Set(want.map((n) => n.conceptId))];
  if (!ids.length) return [];
  const [concepts, facts, last, profiles] = await Promise.all([
    prisma.concept.findMany({ where: { userId, id: { in: ids }, mergedIntoId: null }, select: { id: true, cardKind: true, lane: true, moduleCode: true, semester: true, subjectMain: true, depthLastDeepAt: true } }),
    prisma.conceptFact.findMany({ where: { userId, conceptId: { in: ids } }, select: FACET_SELECT }),
    prisma.conceptAttempt.findMany({ where: { userId, status: "graded", mode: "practice", item: { conceptId: { in: ids }, family: { in: DEEP_FAMILIES } } }, orderBy: { submittedAt: "desc" }, select: { id: true, item: { select: { conceptId: true } } } }),
    prisma.conceptModuleProfile.findMany({ where: { userId }, select: { semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, formatMix: true, confirmedAt: true } }),
  ]);
  const byId = new Map(concepts.map((c) => [c.id, c]));
  const out: DepthWork[] = [];
  for (const n of want) {
    const c = byId.get(n.conceptId);
    const kind = c?.cardKind as CardKind | undefined;
    if (!c || !kind || kind === "Procedure" || !KIND_DEPTH_FORMS[kind]) continue;
    const mine = facts.filter((f) => f.conceptId === c.id && teachableRow(f));
    const forms = slotForms(kind, n.depth, n.form, new Set(mine.flatMap((f) => [f.facet, f.type])));
    if (!forms.length) continue;
    const lastResult = last.find((a) => a.item.conceptId === c.id)?.id ?? null;
    const purpose = forms[0] === "worked_contrast" ? "worked_contrast" : n.examFormat ? "exam_format" : !c.depthLastDeepAt && !lastResult ? "first" : "normal";
    out.push({
      conceptId: c.id, depth: n.depth, forms, purpose, partnerId: n.partnerId, lastResult, moduleCode: c.moduleCode || c.subjectMain,
      examFormat: n.examFormat ? examFormatOf(profileOf(profiles, c.semester, c.subjectMain)) : null, legacy: c.lane === "ladder" && mine.length === 0,
    });
  }
  return out;
}

/** Quick work per lecture (book §4.4 `author_quick`, ≤ 6 facts a call, T1 first): the teachable
 *  facts, the complete or partial sets and the Kern cores the day needs cues for, none in flight. A
 *  T3 fact only when it is a focus id (its own spaced row): it rides in the same chunks, never a call of its own.
 *  [2026-11-28] Never the core of a Kern no call can serve (`open`, `coreForwardsFor`): the composer would find nothing to write. */
async function quickWorkFor(userId: string, q: NightNeeds["quick"], busy: ReadonlySet<string>, open: ReadonlySet<string> = new Set()): Promise<QuickWork[]> {
  const focus = new Set(q.focusIds ?? []);
  const factIds = q.factIds.filter((id) => !busy.has(`fact:${id}`)), setIds = q.setIds.filter((id) => !busy.has(`set:${id}`));
  const coreIds = q.coreIds.filter((id) => !busy.has(`core:${id}`) && !open.has(id));
  const [facts, sets, cores] = await Promise.all([
    factIds.length ? prisma.conceptFact.findMany({ where: { userId, id: { in: factIds } }, select: { ...FACET_SELECT, lectureId: true, sourceId: true, page: true } }) : [],
    setIds.length ? prisma.conceptFactSet.findMany({ where: { userId, id: { in: setIds }, status: { in: ["complete", "partial"] }, muted: false }, select: { id: true, conceptId: true, lectureId: true } }) : [],
    coreIds.length ? prisma.concept.findMany({ where: { userId, id: { in: coreIds }, kern: true, mergedIntoId: null }, select: { id: true, lectureId: true } }) : [],
  ]);
  const work = new Map<string, QuickWork & { facts: QuickWork["facts"][number][]; sets: QuickWork["sets"][number][]; coreIds: string[] }>();
  const of = (lectureId: string) => { let w = work.get(lectureId); if (!w) work.set(lectureId, (w = { lectureId, facts: [], sets: [], studyIds: [], coreIds: [] })); return w; };
  for (const f of facts) {
    if (!teachableRow(f) || (f.tier === "T3" && !focus.has(f.id))) continue;
    of(f.lectureId).facts.push({ id: f.id, conceptId: f.conceptId, tier: f.tier as Tier, sourceId: f.sourceId, page: f.page, ...(f.tier === "T3" ? { focus: true as const } : {}) });
  }
  for (const s of sets) of(s.lectureId).sets.push({ id: s.id, conceptId: s.conceptId });
  for (const c of cores) of(c.lectureId).coreIds.push(c.id);
  return [...work.values()];
}

/** Nights that may ask the forward of one core fact in place of its Kern's dead core (A1). */
export const CORE_FORWARD_NIGHTS = 2;
const CORE_FORWARD_REASON = "the core card cannot be written";

/**
 * [2026-11-28] The Kerns among the day's core needs that no call can serve (`team-item-standin.ts › serveOpenCores`: their
 * core form died and no card stands in). Never a core call — it failed every night with nothing to write. One forward of
 * the first of the Kern's core facts a forward may ask (A1: a `redo` from "core", so `team-item-drafts.ts › factDraft`
 * books it on the core row when the fact has no row of its own; a card on the fact's own row is booked by the next
 * night's `serveOpenCores`). None while a card of that fact is on its way (in flight, or among the day's own fact needs)
 * and none for a fact `CORE_FORWARD_NIGHTS` nights already asked; a Kern left with nothing to ask gets its `KERN_CORE`
 * line and no call. A Kern whose card another write beat (`OpenCore.card`) waits for the next night.
 */
async function coreForwardsFor(userId: string, q: NightNeeds["quick"], busy: ReadonlySet<string>, open: readonly OpenCore[]): Promise<{ inputs: QuickTaskInput[]; lines: string[] }> {
  const inputs: QuickTaskInput[] = [], lines: string[] = [];
  for (const o of open) {
    if (o.card || !q.coreIds.includes(o.kernId)) continue;
    let served = false;
    for (const f of o.forwardFacts) {
      served = busy.has(`fact:${f.id}`) || q.factIds.includes(f.id);
      if (served) break;
      const nights = await prisma.conceptTask.count({
        where: { userId, role: "author_quick", run: { kind: "night" }, AND: [{ input: { contains: `"ref":"${f.id}"` } }, { input: { contains: '"from":"core"' } }] },
      });
      if (nights >= CORE_FORWARD_NIGHTS) continue;
      inputs.push({ lectureId: f.lectureId, factIds: [f.id], setIds: [], studyIds: [], coreIds: [], redo: [{ ref: f.id, form: "forward", from: "core", text: "", reason: CORE_FORWARD_REASON }] });
      served = true;
      break;
    }
    if (!served) lines.push(`${KERN_CORE}: „${o.name}“ — no card: no call can write its core and no core fact takes a forward`);
  }
  return { inputs, lines };
}

/**
 * Closed targets (book §5.3.4, §7.10; K-R10): per need its code candidates (`candidatesFor`) —
 * a single choice only with ≥ 2 and never on a form rejected twice (`unsuitable`), a statement
 * with its allowed bases (`basisAllowed` over the concept's latest statements). A discrimination
 * pair (§7.11: confusion → a single choice when the closed share is > 0) asks the concept's first
 * teachable core fact against its partner, partner candidates first, once the concept has no
 * single choice yet.
 */
async function closedTargetsFor(userId: string, needs: NightNeeds, busy: ReadonlySet<string>): Promise<(ClosedTargetInput & { moduleCode: string })[]> {
  const want: ClosedNeed[] = needs.closed.filter((n) => !busy.has(`${n.format}:${n.factId}`));
  if (needs.discrimination.length) {
    const ids = [...new Set(needs.discrimination.map((d) => d.conceptId))];
    const [concepts, facts, choices, profiles] = await Promise.all([
      prisma.concept.findMany({ where: { userId, id: { in: ids } }, select: { id: true, cardKind: true, semester: true, subjectMain: true } }),
      prisma.conceptFact.findMany({ where: { userId, conceptId: { in: ids } }, orderBy: [{ ordinal: "asc" }, { id: "asc" }], select: FACET_SELECT }),
      prisma.conceptItem.findMany({ where: { userId, conceptId: { in: ids }, family: "single_choice", status: { in: ["live", "verifying", "holdout"] } }, select: { conceptId: true } }),
      prisma.conceptModuleProfile.findMany({ where: { userId }, select: { semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, formatMix: true, confirmedAt: true } }),
    ]);
    for (const d of needs.discrimination) {
      const c = concepts.find((x) => x.id === d.conceptId);
      if (!c || choices.some((x) => x.conceptId === c.id) || practiceClosedShare(profileOf(profiles, c.semester, c.subjectMain), CONCEPT_POLICY.format).share <= 0) continue;
      const core = CORE_FACETS[c.cardKind as CardKind] ?? [];
      const pick = facts.filter((f) => f.conceptId === c.id && teachableRow(f)).sort((a, b) => Number(core.includes(b.facet)) - Number(core.includes(a.facet)) || Number(b.tier === "T1") - Number(a.tier === "T1"))[0];
      if (pick && !busy.has(`sc:${pick.id}`) && !want.some((n) => n.factId === pick.id && n.format === "sc")) want.push({ factId: pick.id, format: "sc", partnerId: d.partnerId });
    }
  }
  if (!want.length) return [];
  const facts = (await DB_ITEM_READS.facts(userId, want.map((n) => n.factId))).filter((f) => f.teachable);
  const partners = [...new Set(want.flatMap((n) => (n.partnerId ? [n.partnerId] : [])))];
  const [contexts, statements, partnerFacts] = await Promise.all([
    DB_ITEM_READS.mutationContexts(userId, facts),
    prisma.conceptItem.findMany({ where: { userId, family: "statement", status: { not: "retired" }, conceptId: { in: [...new Set(facts.map((f) => f.conceptId))] } }, orderBy: { createdAt: "asc" }, select: { conceptId: true, secret: true } }),
    partners.length ? DB_ITEM_READS.conceptFacts(userId, partners) : Promise.resolve([]),
  ]);
  const out: (ClosedTargetInput & { moduleCode: string })[] = [];
  for (const n of want) {
    const fact = facts.find((f) => f.id === n.factId), ctx = contexts.get(n.factId);
    if (!fact || !ctx || (n.format === "sc" && fact.unsuitable.includes("sc"))) continue;
    const theirs = new Set(partnerFacts.filter((f) => f.conceptId === n.partnerId).map((f) => f.id));
    const cands = candidatesFor(fact, ctx, n.format).map((c, i) => ({ c, i, partner: c.factIds.some((id) => theirs.has(id)) }))
      .sort((a, b) => Number(b.partner) - Number(a.partner) || a.i - b.i).map((x) => x.c).slice(0, CANDIDATES_MAX[n.format]);
    if (n.format === "sc" && cands.length < 2) continue;
    const recent = statements.filter((s) => s.conceptId === fact.conceptId).map((s) => parseJson<{ verdict?: string }>(s.secret, {}).verdict).filter((v): v is "true" | "false" => v === "true" || v === "false");
    const basis = n.format === "statement" ? basisAllowed(recent, cands) : null;
    if (basis && !basis.true && !basis.candidateIds.length) continue;
    out.push({ factId: fact.id, format: n.format, candidateIds: cands.map((c) => c.id), basisAllowed: basis, moduleCode: fact.moduleCode });
  }
  return out;
}

/**
 * The night's author calls for the day's needs, while the budget lasts: depth slots first, then
 * quick chunks, then closed targets (a call with a single choice costs its two option lenses);
 * `waiting` = the calls that did not fit (their needs stay for the next night). [2026-11-28] `open`: the Kerns no call
 * can serve — no core call, a forward of a core fact first among the quick calls (`coreForwardsFor`; `coreForwards` of
 * them fit the night, `coreLines` name the Kerns left without any).
 */
export async function authoringTasks(userId: string, needs: NightNeeds, budget: NightBudget, open: readonly OpenCore[] = []):
  Promise<{ depth: NewTask[]; quick: NewTask[]; closed: NewTask[]; waiting: number; coreForwards: number; coreLines: string[] }> {
  const busy = await inFlight(userId);
  const forwards = await coreForwardsFor(userId, needs.quick, busy, open);
  const allDepth = planDepthTasks(await depthWorkFor(userId, needs.deep, busy), "need").map((t) => ({ ...t, input: { ...t.input } }));
  const chunks = (await quickWorkFor(userId, needs.quick, busy, new Set(open.map((o) => o.kernId)))).flatMap((w) => planQuickChunks(w, true));
  const allQuick = quickTasks([...forwards.inputs, ...chunks], { night: true }).map((t) => ({ ...t, input: { ...t.input } }));
  const allClosed = planClosedTasks(await closedTargetsFor(userId, needs, busy)).map((t) => ({ ...t, input: { ...t.input } }));
  const depth = within(allDepth, () => NIGHT_CALLS.depth, budget);
  const quick = within(allQuick, () => NIGHT_CALLS.quick, budget);
  const closed = within(allClosed, (t) => (t.input.targets.some((x) => x.format === "sc") ? NIGHT_CALLS.closedSc : NIGHT_CALLS.closedStatement), budget);
  const asked = new Set(forwards.inputs.map((i) => i.factIds[0]));
  return {
    depth, quick, closed, waiting: allDepth.length + allQuick.length + allClosed.length - depth.length - quick.length - closed.length,
    coreForwards: quick.filter((t) => { const i = t.input as { factIds?: string[]; redo?: unknown[] }; return !!i.redo?.length && asked.has(i.factIds?.[0] ?? ""); }).length, coreLines: forwards.lines,
  };
}
