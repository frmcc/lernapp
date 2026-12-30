// The depth roles' code halves (book §4.4, §4.9, §5.3.1, §5.3.3, §5.3.5, §7.9, §7.11; K-R4, K-R8,
// K-P4): the deep items, study chains, relearn statements and contrasts code builds from a reply —
// code sets every element's facts, the rule-out partner, a statement's verdict and mutation, a
// contrast's depth and operation —, the authoring checks, the writes and the blind check; the rejection loop
// is team-depth-rejections.ts. Suite: teamdepthio.
// SECTIONS (grep "^// §"):
//   §1 Drafts · §2 Depth drafts · §3 Relearn drafts · §4 Follow-ups · §5 Reducers · §6 Carry-over
import { prisma, readOrParts } from "@/lib/db";
import { ROUTE_FORMS, type Depth, type DepthForm, type ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { ItemElement, ItemTargets } from "@/lib/concepts/concept-item-types";
import { TERMINAL_TASK_STATUSES } from "@/lib/concepts/concept-team-contract";
import type { NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import type { ElementLine } from "@/lib/concepts/concept-blocks";
import { modelLine, type ItemIssue } from "@/lib/concepts/concept-item-checks";
import { checkDeepDraft, checkStatementDraft } from "@/lib/concepts/concept-item-drafts";
import { markUnsuitable, setItemStatus, upsertDrafts, type ItemDraft } from "@/lib/concepts/concept-items-store";
import { RELEARN_FORM } from "@/lib/concepts/concept-item-select";
import { planCheckTasks, type RelearnTarget } from "@/lib/concepts/concept-item-dag";
import { parseJson, readKeyMap } from "@/lib/concepts/concept-team-queue";
import { nameLexicon } from "@/lib/concepts/concept-anchor";
import { uploadPages } from "@/lib/concepts/concept-upload-store";
import type { ItemFact } from "@/lib/quiz/team-items-reads";
import {
  DB_DEPTH_READS, depthPrefix, depthScope, relearnPrefix, relearnScope, type DepthScope, type DepthTaskInput, type RelearnScope, type RelearnTaskInput, type ScopeConcept,
} from "@/lib/quiz/team-depth-reads";
import { reaskDepth, type DepthReply, type RelearnReply } from "@/lib/quiz/team-depth-io";
import { citations } from "@/lib/team/team-item-closed";
import { depthRedoTask, escalate, type AuthorOrigin, type CountedRejection } from "@/lib/team/team-depth-rejections";

/**
 * Code checks first, the blind check second, and code decides (book §4.9, §5.3.5):
 *   author_depth    per slot one deep item or chain (`verifying`, lane depth, the concept's core as
 *                   its unit); a failing one is retired with its reasons at once, the rest go to
 *                   `item_check` in solve mode (`planCheckTasks`, ≤ 8 deep a call).
 *   author_relearn  per target a statement (form "relearn": the selector serves it first after a
 *                   deep confident error) and, when asked, a worked contrast one depth lower.
 * Rejection loop (K-R8, `team-depth-rejections.ts`), for a draft the authoring checks reject here
 * and — through the item check's reducer (`› withDepthLoop`) — for one the blind check rejects: a
 * slot's first rejection gets ONE re-author (`da:redo:<key>`, the rejected version shown as
 * REJECTED); at its second the better draft the blind check alone rejected goes to ONE pro check
 * (`› escalate`) while the selector serves the core recall. A relearn target is never re-authored
 * the same study day (K-P4): `relearnCarryOver` hands what is owed to the next night, and a
 * statement rejected twice marks its fact's form unsuitable. A slot the reply left out is asked
 * once more (`reaskDepth`). Every write is row by row and idempotent, never a `$transaction`.
 */

// §1 Drafts

/** What the draft builders read beside a scope: the pages' raw texts (`sourceId|page`), the
 *  uploads' name lexicon, the request language and the task's identity. */
export interface DepthDraftContext {
  pages: ReadonlyMap<string, string>; names: ReadonlySet<string>; language: "german" | "english"; taskId: string; runId: string; servedModel: string | null;
}
/** A draft with the authoring checks' reasons; `prefix` counts its form's rejections, `ref` = its slot (D1) or attempt. */
export interface BuiltDepthDraft { draft: ItemDraft; prefix: string; ref: string; reasons: string[] }
export interface BuiltDrafts { drafts: BuiltDepthDraft[]; warnings: string[]; answered: Set<string> }

/** A worked contrast asks for one discrimination between two cases (the relearn author writes no OPERATION). */
export const CONTRAST_OPERATION = "differentiation";
const issueReasons = (issues: readonly ItemIssue[]) => issues.map((i) => `${i.code}: ${i.detail}`);
const targetsOf = (t: Partial<ItemTargets>): ItemTargets => ({ facts: [], sets: [], cores: [], procedures: [], edges: [], primary: null, ...t });
const pagesOf = (c: DepthDraftContext, fs: readonly ItemFact[]) => [...new Set(fs.map((f) => c.pages.get(`${f.sourceId}|${f.page}`) ?? "").filter(Boolean))];
/** What `formAllowed` reads: the facet keys and fact types of the concept's teachable facts. */
const facetsOf = (c: ScopeConcept) => new Set(c.facts.flatMap((f) => [f.facet, f.type]));
const factMap = (cs: readonly ScopeConcept[]) => new Map(cs.flatMap((c) => c.facts).map((f) => [f.id, f]));
const partnerForms = (ps: readonly ScopeConcept[]) => ps.map((p) => ({ id: p.row.id, forms: p.forms }));

/** The row fields every draft of a concept shares. */
function base(c: DepthDraftContext, concept: ScopeConcept, role: "author_depth" | "author_relearn"): Omit<ItemDraft, "dedupeKey" | "family" | "lane" | "text" | "secret" | "targets"> {
  const r = concept.row;
  return {
    semester: r.semester, subjectMain: r.subjectMain, moduleCode: r.moduleCode, lectureId: r.lectureId, conceptId: r.id, runId: c.runId, cardKind: concept.kind, cardRev: r.cardRev,
    status: "verifying", authorRole: role, authorTaskId: c.taskId, promptKey: role === "author_depth" ? "concept_depth_author" : "concept_relearn_author", servedModel: c.servedModel,
  };
}

/**
 * An author's element lines as code's elements (book §5.3.3 check 4, K-R4): each cited F key
 * resolved through the call's keyMap to a fact of the call (an unknown key stays `?F9`, which check
 * 4 rejects); an `assign` line means the concept's name (code checks the term, K-D3); every other
 * meaning passes `checkModelText` against its cited facts, the call's names allowed, or is replaced
 * by those facts' text; legacy lines cite nothing; a rule_out line without its own key is `R1`.
 */
export function elementsFrom(lines: readonly ElementLine[], keyMap: Readonly<Record<string, string>>, cited: ReadonlyMap<string, ItemFact>,
  o: { legacy: boolean; concept: string; names: readonly string[] }, warnings: string[]): ItemElement[] {
  let ro = 0;
  return lines.map((l) => {
    const id = l.id ?? `R${++ro}`;
    const factIds = o.legacy ? [] : l.factKeys.map((k) => (keyMap[k] && cited.has(keyMap[k]) ? keyMap[k] : `?${k}`));
    if (l.kind === "assign" || (o.legacy && l.label === "assign")) return { id, text: o.concept, factIds, core: false, kind: "assign" };
    if (o.legacy) return { id, text: l.text, factIds, core: l.core, kind: "legacy" };
    const line = modelLine("element", l.text, factIds.flatMap((x) => cited.get(x) ?? []), { extra: o.names });
    if (line.replaced) warnings.push(`${id}: meaning replaced by its facts (K-R4)`);
    return { id, text: line.text ?? l.text, factIds, core: l.core, kind: l.kind };
  });
}

// §2 Depth drafts

/**
 * The drafts of a depth reply (book §5.3.1, §5.3.3, §7.9): every ITEM whose SLOT the call showed;
 * code sets the depth (the slot's), the elements (`elementsFrom`; a chain's per step S1…Sn), the
 * rule-out partner (RULE_OUT's P key, one of the slot's partners) and the targets (the cited facts,
 * the concept's core as the unit); `checkDeepDraft` gives the reasons — the requested forms, the
 * route forms for a remedy, the unit's last texts and its failed authorings (the relaxed
 * near-duplicate check). `answered`: the SLOT keys a draft came from.
 */
export function depthDrafts(reply: DepthReply, scope: DepthScope, keyMap: Readonly<Record<string, string>>, c: DepthDraftContext): BuiltDrafts {
  const drafts: BuiltDepthDraft[] = [], warnings: string[] = [], answered = new Set<string>();
  for (const item of reply.items) {
    const s = scope.slots.find((x) => x.key === item.key);
    if (!s || !keyMap[item.key]) { warnings.push(`ITEM ${item.key}: not asked`); continue; }
    answered.add(item.key);
    const concept = s.concept.row, w: string[] = [];
    const cited = factMap([s.concept, ...s.partners]);
    const el = (lines: readonly ElementLine[]) => elementsFrom(lines, keyMap, cited, { legacy: scope.legacy, concept: concept.name, names: [concept.name, ...s.partners.map((p) => p.row.name)] }, w);
    const chain = item.form === "chain";
    const steps = chain ? item.steps.map((st, i) => ({ id: `S${i + 1}`, text: st.text, elements: el(st.elements) })) : [];
    const elements = chain ? steps.flatMap((st) => st.elements) : el(item.elements);
    const ruleOutId = item.ruleOut ? keyMap[item.ruleOut] ?? null : null;
    const ruleOutReasons = item.ruleOut && !s.partners.some((p) => p.row.id === ruleOutId) ? [`rule_out: ${item.ruleOut} is no partner of this slot`] : [];
    const factIds = [...new Set(elements.flatMap((e) => e.factIds))].filter((id) => cited.has(id));
    const text = chain ? steps[0]?.text ?? "" : item.text;
    const issues = checkDeepDraft({
      depth: s.slot.depth, form: item.form as DepthForm, operation: item.operation, kind: s.concept.kind, facets: facetsOf(s.concept), text, elements, ...(chain ? { steps } : {}),
      ruleOutId, concept: { forms: s.concept.forms }, partners: partnerForms(s.partners), facts: cited, previous: s.history.deep, failedAuthorings: s.rejected.length,
      legacy: scope.legacy, route: s.slot.purpose === "worked_contrast" || s.slot.forms.some((f) => ROUTE_FORMS.has(f)), requested: s.slot.forms,
      pages: scope.legacy ? [] : pagesOf(c, factIds.flatMap((id) => cited.get(id) ?? [])), names: c.names,
    });
    warnings.push(...w.map((x) => `ITEM ${item.key}: ${x}`));
    drafts.push({
      prefix: depthPrefix(concept.id, s.slot.depth), ref: item.key, reasons: [...ruleOutReasons, ...issueReasons(issues)],
      draft: {
        ...base(c, s.concept, "author_depth"), dedupeKey: `${depthPrefix(concept.id, s.slot.depth)}${c.taskId}:${item.key}`, family: chain ? "chain" : "deep", lane: "depth",
        depth: s.slot.depth, form: item.form, operation: item.operation, examFormat: s.slot.examFormat ?? null, text, payload: chain ? { steps: steps.length } : {},
        secret: chain ? { family: "chain", steps } : { family: "deep", elements, ruleOut: ruleOutId }, gradingMode: scope.legacy ? "legacy" : "grounded",
        targets: targetsOf({ facts: factIds, cores: [concept.id], primary: { kind: "core", id: concept.id } }),
      },
    });
  }
  return { drafts, warnings, answered };
}

// §3 Relearn drafts

/** A statement that gives its verdict away (book §7.11 rule 3): a question, or words that judge it
 *  („Es ist falsch, dass …“, „Es stimmt nicht, dass …“, „Richtig ist, dass …“, „Nicht zutreffend
 *  ist …“, „angeblich“, "it is not the case that", "true or false"). A content use („stimmt nicht mit
 *  … überein“, „richtig berechnet“) stays. The app asks „Stimmt das? Begründe.“. */
const VERDICT_RE = new RegExp([
  String.raw`\?\s*$`,
  String.raw`\b(?:es ist (?:nicht )?(?:falsch|richtig|wahr|zutreffend|korrekt),? dass`,
  String.raw`(?:es|das) stimmt (?:nicht|so nicht),? dass|^\s*(?:das )?stimmt nicht\b|stimmt (?:das|es) (?:nicht|so)`,
  String.raw`(?:es )?trifft (?:nicht )?zu,? dass|(?:nicht |un)?zutreffend ist\b|(?:falsch|richtig|wahr|korrekt|unzutreffend) ist,? dass`,
  String.raw`(?:richtig|wahr) oder falsch|angeblich|f[äa]lschlich\w*`,
  String.raw`it is (?:not )?(?:false|true|wrong|correct|right) that|it is (?:not )?the case that|(?:what is )?(?:false|true|wrong|correct) is that|true or false|allegedly|wrongly|is it true)\b`,
].join("|"), "i");
export function verdictLeak(text: string): string[] {
  const m = VERDICT_RE.exec(text.trim());
  return m ? [`statement_verdict: ${m[0].trim() || "?"}`] : [];
}

/**
 * The drafts of a relearn reply (book §7.11): per target the forms its WANT asked. A statement:
 * code's FACT, its verdict and mutation from BASIS (only an allowed basis; a candidate by its K
 * key), its CORRECTION through the model-text check (else the fact's text), its reason element the
 * true fact; checks 5–8, 12, 13 (`checkStatementDraft`) and no verdict (`verdictLeak`). A contrast:
 * a `worked_contrast` deep item one depth below the failed one (code's depth and operation), naming
 * its concept (check 2 holds only the partners), its elements from the call's facts.
 */
export function relearnDrafts(reply: RelearnReply, scope: readonly RelearnScope[], keyMap: Readonly<Record<string, string>>, c: DepthDraftContext): BuiltDrafts {
  const drafts: BuiltDepthDraft[] = [], warnings: string[] = [], answered = new Set<string>();
  for (const item of reply.items) {
    const t = scope.find((x) => x.key === item.key);
    if (!t || !keyMap[item.key] || !t.target.want.includes(item.form)) { warnings.push(`ITEM ${item.key} ${item.form}: not asked`); continue; }
    answered.add(item.key);
    const concept = t.concept.row, prefix = relearnPrefix(item.form, t.attempt.id), dedupeKey = `${prefix}${c.taskId}`;
    const others = [...t.partners, ...(t.confused ? [t.confused] : [])];
    if (item.form === "statement") {
      const cand = item.basis === "TRUE" ? null : t.candidates.find((x) => x.id === keyMap[item.basis]) ?? null;
      const allowed = item.basis === "TRUE" ? t.basis.true : !!cand && t.basis.candidateIds.includes(cand.id);
      const issues = checkStatementDraft({ text: item.statement, fact: t.fact, basis: cand ?? "true", pages: pagesOf(c, [t.fact]), names: c.names, variant: !!t.fact.variant });
      const corr = citations(item.correction, keyMap);
      const cited = factMap([t.concept, ...others]);
      const correction = modelLine("correction", corr.text, [t.fact, ...corr.factIds.flatMap((id) => cited.get(id) ?? [])], { truth: [t.fact], extra: cand ? [cand.value] : [], language: c.language }).text ?? t.fact.text;
      drafts.push({
        prefix, ref: t.attempt.id, reasons: [...(allowed ? [] : [`statement_mutation: BASIS ${item.basis} not allowed`]), ...verdictLeak(item.statement), ...issueReasons(issues)],
        draft: {
          ...base(c, t.concept, "author_relearn"), dedupeKey, family: "statement", lane: "breadth", form: RELEARN_FORM, text: item.statement,
          secret: { family: "statement", verdict: cand ? "false" : "true", factId: t.fact.id, mutation: cand?.kind ?? null, correction: { text: correction, factIds: [t.fact.id] },
            elements: [{ id: "E1", text: t.fact.text, factIds: [t.fact.id], core: true, kind: "fact" }] },
          targets: targetsOf({ facts: [t.fact.id], primary: { kind: "fact", id: t.fact.id } }),
        },
      });
      continue;
    }
    const depth = Math.max(1, t.depth - 1) as Depth, w: string[] = [];
    if (item.depth !== null && item.depth !== depth) warnings.push(`ITEM ${item.key} contrast: DEPTH ${item.depth}, code's ${depth} kept`);
    const cited = factMap([t.concept, ...others]);
    const elements = elementsFrom(item.elements, keyMap, cited, { legacy: false, concept: concept.name, names: [concept.name, ...others.map((p) => p.row.name)] }, w);
    const factIds = [...new Set(elements.flatMap((e) => e.factIds))].filter((id) => cited.has(id));
    const issues = checkDeepDraft({
      depth, form: "worked_contrast", operation: CONTRAST_OPERATION, kind: t.concept.kind, facets: facetsOf(t.concept), text: item.text, elements, ruleOutId: null,
      concept: { forms: [] }, partners: partnerForms(others), facts: cited, previous: [...t.history.deep, ...t.history.relearn], failedAuthorings: t.rejected.contrast.length,
      route: true, requested: ["worked_contrast"], pages: pagesOf(c, factIds.flatMap((id) => cited.get(id) ?? [])), names: c.names,
    });
    warnings.push(...w.map((x) => `ITEM ${item.key} contrast: ${x}`));
    drafts.push({
      prefix, ref: t.attempt.id, reasons: issueReasons(issues),
      draft: {
        ...base(c, t.concept, "author_relearn"), dedupeKey, family: "deep", lane: "depth", depth, form: "worked_contrast", operation: CONTRAST_OPERATION, text: item.text,
        secret: { family: "deep", elements, ruleOut: null }, targets: targetsOf({ facts: factIds, cores: [concept.id], primary: { kind: "core", id: concept.id } }),
      },
    });
  }
  return { drafts, warnings, answered };
}

// §4 Follow-ups

/** An author's follow-ups: the blind checks of its verifying drafts (solve mode) and — author_depth
 *  only — the one re-author of its rejected slots. A relearn call never spawns another (K-P4). */
export function authorFollowUps(origin: AuthorOrigin<DepthTaskInput | RelearnTaskInput>, verifying: readonly { itemId: string; family: ItemFamily }[], rejected: readonly CountedRejection[]): NewTask[] {
  const redo = origin.role === "author_depth" ? depthRedoTask(origin as AuthorOrigin<DepthTaskInput>, rejected) : null;
  return [...planCheckTasks(origin, verifying), ...(redo ? [redo] : [])].map((t) => ({ ...t, input: { ...t.input } }));
}

// §5 Reducers

const outcome = (warnings: string[], followUps: NewTask[] = [], commits: Record<string, number> = {}): ReduceOutcome => ({ status: "done", followUps, warnings, commits });

/** The pages and name lexicon of the uploads the call's concepts come from. */
export async function draftContext<I>(ctx: ReduceContext, task: TaskRecord<I>, concepts: readonly ScopeConcept[]): Promise<DepthDraftContext> {
  const lectures = await DB_DEPTH_READS.lectureRows(ctx.userId, concepts.map((c) => c.row.lectureId));
  const pages = (await Promise.all([...new Set(lectures.map((l) => l.uploadId))].map((u) => uploadPages(ctx.userId, u)))).flat();
  return {
    pages: new Map(pages.map((p) => [`${p.sourceId}|${p.page}`, [p.title, p.text, p.tableText].filter(Boolean).join("\n")])),
    names: nameLexicon(pages, concepts.filter((c) => c.kind === "Study").map((c) => c.row.name)).names,
    language: ctx.language, taskId: task.id, runId: ctx.run.id, servedModel: ctx.served?.served ?? null,
  };
}

/** Drafts row by row (`upsertDrafts`, D43); a fresh one the checks rejected is retired at once with
 *  its reasons and counted against its form (the prefix's retired rows with a reason). */
async function writeDrafts(userId: string, built: readonly BuiltDepthDraft[]): Promise<{ verifying: { itemId: string; family: ItemFamily }[]; rejected: CountedRejection[]; written: number }> {
  const res = await upsertDrafts(userId, built.map((b) => b.draft));
  const fresh = new Set([...res.created, ...res.updated]);
  const verifying: { itemId: string; family: ItemFamily }[] = [], rejected: CountedRejection[] = [];
  for (const b of built) {
    const id = res.ids.get(b.draft.dedupeKey);
    if (!id || !fresh.has(id)) continue;
    if (!b.reasons.length) { verifying.push({ itemId: id, family: b.draft.family }); continue; }
    if (!(await setItemStatus(userId, id, "retired", { from: ["verifying"], reason: b.reasons.join("; ") }))) continue;
    const count = await prisma.conceptItem.count({ where: { userId, dedupeKey: { startsWith: b.prefix }, status: "retired", rejectReason: { not: null } } });
    rejected.push({ prefix: b.prefix, ref: b.ref, itemId: id, count });
  }
  return { verifying, rejected, written: res.ids.size };
}

async function reduceDepth(ctx: ReduceContext, task: TaskRecord<DepthTaskInput>, parsed: DepthReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return outcome([]);
  const [keyMap, scope] = await Promise.all([readKeyMap(task.id), depthScope(DB_DEPTH_READS, ctx.userId, task.input)]);
  if (!scope.slots.length) return outcome([`author_depth ${task.key}: no slot left to write`, ...scope.warnings]);
  const built = depthDrafts(parsed, scope, keyMap, await draftContext(ctx, task, scope.slots.flatMap((s) => [s.concept, ...s.partners])));
  const w = await writeDrafts(ctx.userId, built.drafts);
  const escalations: NewTask[] = [];
  for (const prefix of new Set(w.rejected.filter((r) => r.count >= 2).map((r) => r.prefix))) {
    const esc = await escalate(ctx.userId, task, prefix);
    if (esc) escalations.push(esc);
  }
  const followUps = authorFollowUps(task, w.verifying, w.rejected), reask = reaskDepth(task, keyMap, built.answered);
  return outcome([...scope.warnings, ...built.warnings], [...followUps, ...escalations, ...(reask ? [reask] : [])], {
    drafts: w.written, verifying: w.verifying.length, rejected: w.rejected.length, redo: followUps.filter((f) => f.role === "author_depth").length, escalated: escalations.length,
  });
}

async function reduceRelearn(ctx: ReduceContext, task: TaskRecord<RelearnTaskInput>, parsed: RelearnReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return outcome([]);
  const [keyMap, scope] = await Promise.all([readKeyMap(task.id), relearnScope(DB_DEPTH_READS, ctx.userId, task.input)]);
  if (!scope.targets.length) return outcome([`author_relearn ${task.key}: no target left to write`, ...scope.warnings]);
  const concepts = scope.targets.flatMap((t) => [t.concept, ...t.partners, ...(t.confused ? [t.confused] : [])]);
  const built = relearnDrafts(parsed, scope.targets, keyMap, await draftContext(ctx, task, concepts));
  const w = await writeDrafts(ctx.userId, built.drafts);
  let unsuitable = 0;
  for (const r of w.rejected.filter((x) => x.count >= 2 && x.prefix.startsWith("r:statement:"))) {
    const t = scope.targets.find((x) => x.attempt.id === r.ref);
    if (t && (await markUnsuitable(ctx.userId, t.fact.id, "statement"))) unsuitable++;
  }
  const open = scope.targets.filter((t) => !built.answered.has(t.key)).length;
  return outcome([...scope.warnings, ...built.warnings, ...(open ? [`author_relearn ${task.key}: ${open} target(s) unanswered — carried to the next study day`] : [])],
    authorFollowUps(task, w.verifying, w.rejected), { drafts: w.written, verifying: w.verifying.length, rejected: w.rejected.length, unsuitable, open });
}

export const depthReducer: TeamRoleReducer<DepthTaskInput, DepthReply> = {
  reduce: reduceDepth,
  onFailed: async (_ctx, task) => ({ status: "degraded", followUps: [], warnings: [`author_depth ${task.key} failed — its slots are asked again on their next need; the selector serves the core recall meanwhile`] }),
};
export const relearnReducer: TeamRoleReducer<RelearnTaskInput, RelearnReply> = {
  reduce: reduceRelearn,
  onFailed: async (_ctx, task) => ({ status: "degraded", followUps: [], warnings: [`author_relearn ${task.key} failed — its targets wait for the next study day's call (one a day, K-P4)`] }),
};

// §6 Carry-over

/**
 * What earlier relearn calls still owe (K-R8, K-P4), for `plan_night` to put first into the next
 * study day's ONE call: each target of an ended call (done, failed, cancelled, skipped; created
 * since `since`) with the WANT forms that have no live, verifying or holdout draft and fewer than
 * two rejections; a target whose answer is no longer graded (voided, gone) is dropped. The composer
 * shows the rejected versions itself (REJECTED).
 */
export async function relearnCarryOver(userId: string, since: Date): Promise<RelearnTarget[]> {
  const tasks = await prisma.conceptTask.findMany({
    where: { userId, role: "author_relearn", createdAt: { gte: since }, status: { in: [...TERMINAL_TASK_STATUSES] } }, orderBy: { createdAt: "asc" }, select: { input: true },
  });
  const targets = [...new Map(tasks.flatMap((t) => parseJson<Partial<RelearnTaskInput>>(t.input, {}).targets ?? []).map((t) => [t.attemptId, t])).values()];
  if (!targets.length) return [];
  const [drafts, graded] = await Promise.all([
    readOrParts(targets.flatMap((t) => t.want.map((w) => ({ dedupeKey: { startsWith: relearnPrefix(w, t.attemptId) } }))),
      (OR) => prisma.conceptItem.findMany({ where: { userId, OR }, select: { id: true, dedupeKey: true, status: true, rejectReason: true } })),
    prisma.conceptAttempt.findMany({ where: { userId, id: { in: targets.map((t) => t.attemptId) }, status: "graded" }, select: { id: true } }),
  ]);
  const live = new Set(graded.map((a) => a.id));
  const items = [...new Map(drafts.map((i) => [i.id, i])).values()];
  return targets.flatMap((t) => {
    const want = t.want.filter((w) => {
      const mine = items.filter((i) => i.dedupeKey.startsWith(relearnPrefix(w, t.attemptId)));
      return !mine.some((i) => i.status !== "retired") && mine.filter((i) => i.rejectReason).length < 2;
    });
    return live.has(t.attemptId) && want.length ? [{ ...t, want }] : [];
  });
}
