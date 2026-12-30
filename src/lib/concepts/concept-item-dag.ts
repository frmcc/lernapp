/**
 * The authoring chunkers of the Konzept-Lernen team engine (book §4.4 „fan-out“, §4.6, D66): how
 * many author and item-check calls a batch of work becomes, with the refs each call reads and its
 * deterministic key (built on `concept-team-dag.ts`). A reducer or `plan_night` hands the work in;
 * the queue creates what comes out, so a reducer that runs twice re-enqueues the same keys.
 *
 * Fan-out (code, never a model): `author_quick` ≤ 6 facts a call, T1 first then page order, a
 * concept's set, study brief and core with its first fact; `item_check` ≤ 40 cues (candidates),
 * ≤ 20 drafts with ≤ 8 deep (solve), ≤ 15 single choices (options, two lenses); `author_depth` ≤ 8
 * slots with ≤ 3 chains, one module and mode a call; `author_closed` ≤ 15 targets; ONE
 * `author_relearn` a study day (≤ `relearn.targetsPerDay`); `author_holdout` ≤ 8 slots and ≤ 15
 * facts a call; ONE key re-check batch a study day (its item check and its fact recheck).
 *
 * Pure: ids in, `NewTask`s out — refs only, never prompt text.
 */
// SECTIONS (grep "^// §"):
//   §1 quick · §2 item checks · §3 depth · §4 closed · §5 relearn · §6 holdout · §7 key re-check
import type { Tier } from "@/lib/concepts/concept-facts";
import type { Depth, DepthForm, ErrorRoute, ItemFamily } from "@/lib/concepts/concept-item-contract";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { GROUP, UPLOAD_PRIORITY, depthFirstKey, holdoutKey, keyRecheckKey, quickKey, recheckVerifyKey, relearnKey, taskKey } from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";

/** A range key part: the first and last ref of a chunk. */
const range = (refs: readonly string[]) => (refs.length > 1 ? `${refs[0]}-${refs[refs.length - 1]}` : refs[0]);
function chunkBy<T>(items: readonly T[], fits: (chunk: readonly T[], next: T) => boolean): T[][] {
  const out: T[][] = [];
  for (const item of items) {
    const last = out[out.length - 1];
    if (last && fits(last, item)) last.push(item);
    else out.push([item]);
  }
  return out;
}
/** Items grouped by a key, groups in the order of their first item. */
function groupBy<T>(items: readonly T[], keyOf: (x: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const x of items) groups.set(keyOf(x), [...(groups.get(keyOf(x)) ?? []), x]);
  return [...groups.values()];
}

// §1 quick

/** Facts per `author_quick` call (book §4.4). [owner, 2026-10-19] 6, was 30: at high effort the Abo's flash thinks
 *  ≈ 7–8k tokens a fact, so a topic's 13 facts timed out at 20 min six times in a row (the Entwicklungspsychologie
 *  preview, 4 items for the lecture); 5 facts took ≈ 43k tokens. The upload's `team-code-roles.ts › QUICK_CHUNK` mirrors it. */
export const QUICK_FACTS_PER_CALL = 6;
/** One `author_quick` call: refs only; `coreIds` = Kern units whose core gets its own quick
 *  intake item (P3c erratum 4). */
export interface QuickAuthorInput { lectureId: string; factIds: string[]; setIds: string[]; studyIds: string[]; coreIds: string[] }
/** An unauthored teachable fact (never a set member: members go with their set). `focus`: a T3 fact a
 *  foreground row plans (`concept-memory-events.ts › isForegroundRow`, an `add` row), asked like a T2 fact. */
export interface QuickFact { id: string; conceptId: string; tier: Tier; sourceId: string | null; page: number; focus?: true }
export interface QuickWork {
  lectureId: string; facts: readonly QuickFact[];
  sets: readonly { id: string; conceptId: string }[];
  /** Study units with a verified design/procedure AND a verified result fact (K-B3). */
  studyIds: readonly string[];
  /** Kern units whose core has no quick item yet. */
  coreIds: readonly string[];
}

/**
 * One lecture's quick calls: facts in chunks of ≤ 6, T1 first, then page order; a concept's set,
 * study brief and core ride with its first fact's chunk (else, flushing, the last). Without `flush`
 * only full chunks go (≥ 6 facts waiting, book §4.6); with it the rest too, and a call of sets,
 * briefs and cores alone when no fact is left. T3 facts are library only (no memory unit, never
 * asked): they never reach an author — but a `focus` one (a spaced row of its own), in page order like a T2 fact.
 */
export function planQuickChunks(work: QuickWork, flush: boolean): QuickAuthorInput[] {
  const facts = work.facts.filter((f) => f.tier !== "T3" || f.focus).map((f, i) => ({ f, i })).sort((a, b) => Number(b.f.tier === "T1") - Number(a.f.tier === "T1")
    || (a.f.sourceId ?? "").localeCompare(b.f.sourceId ?? "") || a.f.page - b.f.page || a.i - b.i).map((x) => x.f);
  const count = flush ? Math.ceil(facts.length / QUICK_FACTS_PER_CALL) : Math.floor(facts.length / QUICK_FACTS_PER_CALL);
  const chunks = Array.from({ length: count }, (_, i) => facts.slice(i * QUICK_FACTS_PER_CALL, (i + 1) * QUICK_FACTS_PER_CALL));
  if (flush && !chunks.length && (work.sets.length || work.studyIds.length || work.coreIds.length)) chunks.push([]);
  const inputs: QuickAuthorInput[] = chunks.map((c) => ({ lectureId: work.lectureId, factIds: c.map((f) => f.id), setIds: [], studyIds: [], coreIds: [] }));
  const home = (conceptId: string) => {
    const at = chunks.findIndex((c) => c.some((f) => f.conceptId === conceptId));
    return at >= 0 ? at : flush ? inputs.length - 1 : -1;
  };
  for (const s of work.sets) { const at = home(s.conceptId); if (at >= 0) inputs[at].setIds.push(s.id); }
  for (const id of work.studyIds) { const at = home(id); if (at >= 0) inputs[at].studyIds.push(id); }
  for (const id of work.coreIds) { const at = home(id); if (at >= 0) inputs[at].coreIds.push(id); }
  return inputs.filter((x) => x.factIds.length + x.setIds.length + x.studyIds.length + x.coreIds.length > 0);
}

/**
 * The quick calls as tasks (group quick, key `qa:<first>-<last>` over the call's refs). An upload's
 * first call (`order` 0) is class 1, the rest class 2 at `80 − order`; `night` (a planner need)
 * puts every call in class 3.
 */
export function quickTasks(inputs: readonly QuickAuthorInput[], opts: { firstOrder?: number; night?: boolean } = {}): NewTask<QuickAuthorInput>[] {
  const first = opts.firstOrder ?? 0;
  return inputs.map((input, i) => {
    const refs = [...input.factIds, ...input.setIds, ...input.studyIds, ...input.coreIds];
    const order = first + i;
    return {
      key: quickKey(refs[0], refs[refs.length - 1]), role: "author_quick", groupKey: GROUP.quick,
      priorityClass: opts.night ? PRIORITY_CLASS.night : order === 0 ? PRIORITY_CLASS.uploadFirst : PRIORITY_CLASS.upload,
      priority: UPLOAD_PRIORITY.quick - Math.min(order, 9), input: { ...input, factIds: [...input.factIds], setIds: [...input.setIds], studyIds: [...input.studyIds], coreIds: [...input.coreIds] },
    };
  });
}

// §2 item checks

export type CheckMode = "candidates" | "solve" | "options";
export type CheckPurpose = "draft" | "equivalence" | "key_recheck" | "report";
export interface ItemCheckInput { mode: CheckMode; lens?: "context" | "world"; itemIds: string[]; purpose: CheckPurpose }
/** Items per `item_check` call (book §4.4). */
export const CHECK_LIMITS = { candidates: 40, solve: 20, solveDeep: 8, options: 15 } as const;
const DEEP_FAMILIES: ReadonlySet<ItemFamily> = new Set<ItemFamily>(["deep", "chain", "integration"]);

/** How the blind checker sees a family (book §5.3.5): a reverse cue among the module's candidates,
 *  a single choice option by option, everything else solved from CONTEXT. */
export function checkModeOf(family: ItemFamily): CheckMode {
  return family === "reverse_cue" ? "candidates" : family === "single_choice" ? "options" : "solve";
}

/**
 * The blind checks of an author call's drafts: per mode in chunks (candidates ≤ 40; solve ≤ 20 with
 * ≤ 8 deep; options ≤ 15, each chunk twice — the context lens and the world lens). Keys
 * `chk:<authorKey>:<mode>[:<lens>]:<n>`, group check, after the author, at its class and 10 below
 * its priority; `tier` "pro" for an escalation.
 */
export function planCheckTasks(author: { key: string; priorityClass: number; priority?: number }, drafts: readonly { itemId: string; family: ItemFamily }[],
  opts: { purpose?: CheckPurpose; tier?: "pro" } = {}): NewTask<ItemCheckInput>[] {
  const purpose = opts.purpose ?? "draft";
  const priority = (author.priority ?? 0) - UPLOAD_PRIORITY.checkBelow;
  const task = (key: string, input: ItemCheckInput): NewTask<ItemCheckInput> => ({
    key, role: "item_check", groupKey: GROUP.check, deps: [author.key], priorityClass: author.priorityClass, priority,
    ...(opts.tier ? { tier: opts.tier } : {}), input,
  });
  const out: NewTask<ItemCheckInput>[] = [];
  const of = (mode: CheckMode) => drafts.filter((d) => checkModeOf(d.family) === mode);
  chunkBy(of("candidates"), (c) => c.length < CHECK_LIMITS.candidates).forEach((c, n) =>
    out.push(task(taskKey("chk", author.key, "candidates", n), { mode: "candidates", itemIds: c.map((d) => d.itemId), purpose })));
  const deepIn = (c: readonly { family: ItemFamily }[]) => c.filter((d) => DEEP_FAMILIES.has(d.family)).length;
  chunkBy(of("solve"), (c, next) => c.length < CHECK_LIMITS.solve && (!DEEP_FAMILIES.has(next.family) || deepIn(c) < CHECK_LIMITS.solveDeep)).forEach((c, n) =>
    out.push(task(taskKey("chk", author.key, "solve", n), { mode: "solve", itemIds: c.map((d) => d.itemId), purpose })));
  chunkBy(of("options"), (c) => c.length < CHECK_LIMITS.options).forEach((c, n) => {
    for (const lens of ["context", "world"] as const) out.push(task(taskKey("chk", author.key, "options", lens, n), { mode: "options", lens, itemIds: c.map((d) => d.itemId), purpose }));
  });
  return out;
}

// §3 depth

/** Slots and chains per `author_depth` call (book §4.4). */
export const DEPTH_LIMITS = { slots: 8, chains: 3 } as const;
export type DepthPurpose = "first" | "normal" | "worked_contrast" | "exam_format";
/** One slot of an `author_depth` call (refs; the composer reads the card, facts and partners). */
export interface DepthSlotInput { conceptId: string; depth: Depth; forms: DepthForm[]; purpose: DepthPurpose; partnerId?: string | null; examFormat?: string | null; lastResult?: string | null }
export interface DepthAuthorInput { slots: DepthSlotInput[]; mode: "grounded" | "legacy" }
/** A slot to author: `legacy` = a ladder concept without typed facts (ELEMENT_MODE legacy). */
export interface DepthWork extends DepthSlotInput { moduleCode: string; legacy?: boolean }
/** A slot that may come back as a chain counts toward the chain cap. */
const mayChain = (s: DepthSlotInput) => s.forms.includes("chain");
const slotRef = (s: DepthSlotInput) => `${s.conceptId}@${s.depth}`;

/**
 * `author_depth` calls: slots grouped by mode (grounded | legacy) and module, in chunks of ≤ 8
 * slots with ≤ 3 that may be chains. `stage` "first" = the upload's first depth items (key
 * `da:first:<range>`, class 2 at priority 40), "need" = the night's planner needs (key
 * `da:need:<range>`, class 3); range = `<conceptId>@<depth>` of the first and last slot.
 */
export function planDepthTasks(work: readonly DepthWork[], stage: "first" | "need"): NewTask<DepthAuthorInput>[] {
  const out: NewTask<DepthAuthorInput>[] = [];
  for (const group of groupBy(work, (s) => `${s.legacy ? "legacy" : "grounded"}|${s.moduleCode}`)) {
    const chunks = chunkBy(group, (c, next) => c.length < DEPTH_LIMITS.slots && (!mayChain(next) || c.filter(mayChain).length < DEPTH_LIMITS.chains));
    for (const c of chunks) {
      const slots = c.map((s): DepthSlotInput => ({
        conceptId: s.conceptId, depth: s.depth, forms: [...s.forms], purpose: s.purpose,
        ...(s.partnerId !== undefined ? { partnerId: s.partnerId } : {}), ...(s.examFormat !== undefined ? { examFormat: s.examFormat } : {}),
        ...(s.lastResult !== undefined ? { lastResult: s.lastResult } : {}),
      }));
      const ref = range(slots.map(slotRef));
      out.push({
        key: stage === "first" ? depthFirstKey(ref) : taskKey("da", "need", ref), role: "author_depth", groupKey: GROUP.depth,
        priorityClass: stage === "first" ? PRIORITY_CLASS.upload : PRIORITY_CLASS.night, priority: stage === "first" ? UPLOAD_PRIORITY.depthFirst : 0,
        input: { slots, mode: c[0].legacy ? "legacy" : "grounded" },
      });
    }
  }
  return out;
}

// §4 closed

/** Targets per `author_closed` call (book §4.4). */
export const CLOSED_TARGETS_PER_CALL = 15;
/** One target: the fact, the format, its code candidates (`concept-mutations.ts › candidatesFor`)
 *  and — statements — the allowed bases (`› basisAllowed`). */
export interface ClosedTargetInput { factId: string; format: "sc" | "statement"; candidateIds: string[]; basisAllowed: { true: boolean; candidateIds: string[] } | null }
export interface ClosedAuthorInput { targets: ClosedTargetInput[] }

/** `author_closed` calls of the night: targets by module in chunks of ≤ 15, key
 *  `cl:<firstFactId>-<lastFactId>`, group closed, class 3. A single choice without 2 candidates
 *  never gets here (K-R10). */
export function planClosedTasks(targets: readonly (ClosedTargetInput & { moduleCode: string })[]): NewTask<ClosedAuthorInput>[] {
  return groupBy(targets, (t) => t.moduleCode).flatMap((group) => chunkBy(group, (c) => c.length < CLOSED_TARGETS_PER_CALL)).map((c) => ({
    key: taskKey("cl", range(c.map((t) => t.factId))), role: "author_closed", groupKey: GROUP.closed, priorityClass: PRIORITY_CLASS.night,
    input: {
      targets: c.map((t): ClosedTargetInput => ({
        factId: t.factId, format: t.format, candidateIds: [...t.candidateIds],
        basisAllowed: t.basisAllowed && { true: t.basisAllowed.true, candidateIds: [...t.basisAllowed.candidateIds] },
      })),
    },
  }));
}

// §5 relearn

export type RelearnWant = "statement" | "contrast";
export interface RelearnTarget { attemptId: string; route: ErrorRoute; want: RelearnWant[] }
/** What a deep fail's route asks of the relearn author (book §7.11): always a statement; an
 *  application error also a contrast one depth lower (worked contrast). A confusion's single
 *  choice and a method's design item are needs of their own, not the relearn call's. */
export function relearnWant(route: ErrorRoute): RelearnWant[] {
  return route === "application" ? ["statement", "contrast"] : ["statement"];
}

/** The study day's ONE `author_relearn` call (key `ra:<studyDay>`, class 3): the first
 *  `targetsPerDay` targets in the caller's priority order; the rest wait for the next day. */
export function planRelearnTask(studyDay: string, targets: readonly RelearnTarget[], p: ConceptPolicy["relearn"] = CONCEPT_POLICY.relearn): { task: NewTask<{ targets: RelearnTarget[] }> | null; deferred: RelearnTarget[] } {
  const taken = targets.slice(0, Math.max(0, p.targetsPerDay));
  const task = taken.length ? { key: relearnKey(studyDay), role: "author_relearn" as const, priorityClass: PRIORITY_CLASS.night, input: { targets: taken.map((t) => ({ ...t, want: [...t.want] })) } } : null;
  return { task, deferred: targets.slice(taken.length) };
}

// §6 holdout

/** Slots and facts per `author_holdout` call (book §4.6 night). */
export const HOLDOUT_LIMITS = { slots: 8, facts: 15 } as const;
export interface HoldoutSlotWork { slotId: string; factIds: readonly string[] }
export interface HoldoutAuthorInput { mockId: string; slotIds: string[]; factIds: string[] }

/** A mock's fresh slots as `author_holdout` calls of ≤ 8 slots and ≤ 15 distinct facts (a slot
 *  never split); keys `ho:<mockId>`, then `ho:<mockId>:<n>`; group holdout, class 3. */
export function planHoldoutTasks(mockId: string, slots: readonly HoldoutSlotWork[]): NewTask<HoldoutAuthorInput>[] {
  const factsOf = (c: readonly HoldoutSlotWork[]) => new Set(c.flatMap((s) => s.factIds));
  const chunks = chunkBy(slots, (c, next) => c.length < HOLDOUT_LIMITS.slots && new Set([...factsOf(c), ...next.factIds]).size <= HOLDOUT_LIMITS.facts);
  return chunks.map((c, n) => ({
    key: n === 0 ? holdoutKey(mockId) : taskKey("ho", mockId, n), role: "author_holdout", groupKey: GROUP.holdout, priorityClass: PRIORITY_CLASS.night,
    input: { mockId, slotIds: c.map((s) => s.slotId), factIds: [...factsOf(c)] },
  }));
}

// §7 key re-check

/** Facts per recheck call (the verifier's claim cap, book §4.4). */
export const RECHECK_FACTS_PER_CALL = 15;

/**
 * The study day's ONE key re-check batch (K-M2; book §4.4 item_check row, §5.3.8, §7.15): ONE pro
 * `item_check` call `chk:key:<studyDay>` — the confident errors' reverse cues among the candidates
 * (≤ 40), or on a day without one, its single choices by the context lens (≤ 15) — and ONE pro
 * `verifier` recheck of their key facts (`verify:recheck:<studyDay>`, ≤ 15, each a claim under a
 * call-local key C1…, the verifier's key shape). The facts come from
 * `concept-session.ts › factsToRecheck` (each once, never a pro- or student-verified one). A set's
 * or a statement's key IS its facts' slot text, so the fact recheck is its whole check
 * (`factOnlyItems`, like a single choice on a reverse-cue day); what does not fit waits for the
 * next night (`deferredItems`, `deferredFacts`).
 */
export function keyRecheckTasks(studyDay: string, items: readonly { itemId: string; family: ItemFamily }[], factIds: readonly string[]):
  { tasks: NewTask[]; deferredItems: string[]; factOnlyItems: string[]; deferredFacts: string[] } {
  const cues = items.filter((i) => checkModeOf(i.family) === "candidates");
  const mode: CheckMode = cues.length ? "candidates" : "options";
  const pool = cues.length ? cues : items.filter((i) => checkModeOf(i.family) === "options");
  const taken = pool.slice(0, mode === "candidates" ? CHECK_LIMITS.candidates : CHECK_LIMITS.options);
  const facts = [...new Set(factIds)].slice(0, RECHECK_FACTS_PER_CALL);
  const tasks: NewTask[] = [];
  if (taken.length) {
    const itemIds = taken.map((i) => i.itemId);
    tasks.push({
      key: keyRecheckKey(studyDay), role: "item_check", tier: "pro", priorityClass: PRIORITY_CLASS.night,
      input: mode === "options" ? { mode, lens: "context", itemIds, purpose: "key_recheck" } : { mode, itemIds, purpose: "key_recheck" },
    });
  }
  if (facts.length) {
    tasks.push({
      key: recheckVerifyKey(studyDay), role: "verifier", tier: "pro", priorityClass: PRIORITY_CLASS.night,
      input: { tier: "pro", rerun: true, mode: "recheck", claims: facts.map((factId, i) => ({ key: `C${i + 1}`, factId })) },
    });
  }
  const inPool = new Set(pool.map((i) => i.itemId));
  return {
    tasks, deferredItems: pool.slice(taken.length).map((i) => i.itemId), factOnlyItems: items.filter((i) => !inPool.has(i.itemId)).map((i) => i.itemId),
    deferredFacts: [...new Set(factIds)].slice(facts.length),
  };
}
