// The code role `plan_week` (book §4.4 code roles, §4.6 „week“, §5.3.1 integration, §7.14; D66, K-I1; notes L345–347; P15):
// what the week run authors on its Saturday — the week's integration items, ≤ 2 modules in turn × ≤ 2 items, never holdout —
// planned by code from his modules, their graphs and their exams. Suite: conceptgraphdb.
// SECTIONS (grep "^// §"):
//   §1 Expired items · §2 The week's modules · §3 The module · §4 The cross linker
import { prisma } from "@/lib/db";
import { dayOfIso } from "@/lib/concepts/concept-calendar";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { moduleCodeOf, type CardKind } from "@/lib/concepts/concept-facts";
import { pickLinkCandidates, validateEdges, type LinkNode, type LinkPoolNode } from "@/lib/concepts/concept-graph";
import { commitEdges, linkCandidateRows, linkEdgeContext } from "@/lib/concepts/concept-graph-store";
import {
  CROSS_LINK_NODES_MAX, INTEGRATION_PAIR_TYPES, integrationExpiry, isUsablePair, saturdayOfWeek, weekModules, type WeekModuleCandidate,
} from "@/lib/concepts/concept-integration";
import type { ItemStatus } from "@/lib/concepts/concept-item-contract";
import { setItemStatus } from "@/lib/concepts/concept-items-store";
import { dialPlanningFor } from "@/lib/concepts/concept-memory-events";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { effectiveMix, type ModuleProfile } from "@/lib/concepts/concept-profile";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { GROUP, crossLinkKey, integrationKey } from "@/lib/concepts/concept-team-dag";
import { parseJson, readKeyMap } from "@/lib/concepts/concept-team-queue";
import type { CodeTaskModule, IntegratorTaskInput, NewTask, PlanWeekInput, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { INTEGRATION_EXPIRED } from "@/lib/quiz/team-integrator-io";
import type { LinkerTaskInput } from "@/lib/quiz/team-knowledge-io";
import type { LinkerReply } from "@/lib/quiz/team-knowledge-parse";

/**
 * Code decides, never a model: `plan_week` runs once per week run (`concept-team-dag.ts › weekStart`, Saturday from 02:00,
 * class 4) on the week's Saturday S (`concept-integration.ts › saturdayOfWeek`, a study day number):
 *   expired   his integration items nobody answered (no attempt, never holdout) whose `expiresDay` lies before S are
 *             retired („integration_expired“): an item is kept for its own Saturday and, once, the next one (orchestrator
 *             decision before P15; the planner skips it past `expiresDay` already, `concept-plan-candidates.ts`);
 *   S off     a Saturday that is no study day (his calendar: a free day, the term break) authors nothing;
 *   modules   his modules (semester, subject, code) with ≥ 2 built, unmerged concepts and ≥ 1 usable pair edge with an end
 *             among them (`isUsablePair`, both ends built and unmerged), their exam days and the Saturday their last
 *             integration items were authored for → `weekModules` (≤ `CONCEPT_POLICY.weekly.modulesPerWeek`, in turn,
 *             none dormant, none in its last 7 days before an exam, one per code);
 *   per module  a cross-module linker `link:cross:<code>` when its built concepts (Kern first, ≤ `CROSS_LINK_NODES_MAX`) have
 *             candidates among OTHER modules' built, unmerged concepts (`concept-graph.ts › pickLinkCandidates`; never the
 *             module's own; reduced by `withCrossLinker`, §4: it settles no lecture), then `author_integration:<code>` after it (onDepFail "run": a failed linker still leaves the
 *             module's own pairs) with `CONCEPT_POLICY.weekly.itemsPerModule` items, kept until `integrationExpiry(S, its exam
 *             days)`, a long answer allowed when a profile of the module asks for open long answers (`effectiveMix`).
 * Never holdout (K-I1): the items it asks for are practice only and stay out of the mock pool. A repeat (stale recovery
 * re-runs a code task) re-enqueues the same keys, which the queue keeps (P2002); a retirement is a CAS on the item.
 */

// §1 Expired items

/** The states an unanswered integration item is retired from (a reported or suspended one waits for its report). */
const RETIRABLE: ItemStatus[] = ["live", "verifying", "stale"];

/** His integration items nobody answered, never holdout, whose last Saturday lies before `saturday` → retired. */
async function retireExpired(userId: string, saturday: number): Promise<number> {
  const rows = await prisma.conceptItem.findMany({
    where: { userId, family: "integration", holdout: false, status: { in: RETIRABLE }, expiresDay: { lt: saturday }, attempts: { none: {} } },
    select: { id: true },
  });
  let retired = 0;
  for (const r of rows) if (await setItemStatus(userId, r.id, "retired", { from: RETIRABLE, reason: INTEGRATION_EXPIRED })) retired++;
  return retired;
}

// §2 The week's modules

interface BuiltConcept { id: string; semester: number; subjectMain: string; code: string; kern: boolean }
const moduleKey = (m: { semester: number; subjectMain: string; code: string }) => `${m.semester}|${m.subjectMain}|${m.code}`;
const WEEK_KEY_RE = /^int:(\d{4}-W\d{2}):/;

/** The Saturday an integration item was authored for: its dedupe key's week (`integrationDedupeKey`), else its creation day. */
function authoredDay(item: { dedupeKey: string; createdAt: Date }): number {
  const week = WEEK_KEY_RE.exec(item.dedupeKey)?.[1];
  if (week) { try { return dayOfIso(saturdayOfWeek(week)); } catch { /* not a week: the creation day */ } }
  return studyDayNumber(item.createdAt);
}

/** His built, unmerged concepts (oldest first) and the usable pair edges between two of them. */
async function graphOf(userId: string): Promise<{ concepts: BuiltConcept[]; edges: { fromId: string; toId: string }[] }> {
  const rows = await prisma.concept.findMany({
    where: { userId, buildState: "built", mergedIntoId: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, semester: true, subjectMain: true, moduleCode: true, kern: true },
  });
  const concepts = rows.map((r) => ({ id: r.id, semester: r.semester, subjectMain: r.subjectMain, code: r.moduleCode || moduleCodeOf(r.subjectMain), kern: r.kern }));
  const ids = new Set(concepts.map((c) => c.id));
  const edges = ids.size < 2 ? [] : await prisma.conceptEdge.findMany({
    where: { userId, status: { in: ["active", "proposed"] }, type: { in: [...INTEGRATION_PAIR_TYPES] } }, select: { fromId: true, toId: true, type: true, status: true },
  });
  return { concepts, edges: edges.filter((e) => e.fromId !== e.toId && ids.has(e.fromId) && ids.has(e.toId) && isUsablePair(e)) };
}

/** Every module of his with ≥ 2 built concepts as `weekModules` reads it: its pairs, exams and last authored Saturday. */
async function candidatesOf(userId: string, planning: ReturnType<typeof dialPlanningFor>, concepts: readonly BuiltConcept[],
  edges: readonly { fromId: string; toId: string }[]): Promise<WeekModuleCandidate[]> {
  const groups = new Map<string, BuiltConcept[]>();
  for (const c of concepts) groups.set(moduleKey(c), [...(groups.get(moduleKey(c)) ?? []), c]);
  const items = await prisma.conceptItem.findMany({ where: { userId, family: "integration" }, select: { moduleCode: true, dedupeKey: true, createdAt: true } });
  const last = new Map<string, number>();
  for (const i of items) last.set(i.moduleCode, Math.max(last.get(i.moduleCode) ?? -Infinity, authoredDay(i)));
  const out: WeekModuleCandidate[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const own = new Set(g.map((c) => c.id));
    const { semester, subjectMain, code } = g[0];
    const examDays = (await planning.module(semester, subjectMain)).exams.map((e) => e.day);
    out.push({ semester, subjectMain, moduleCode: code, examDays, lastAuthoredDay: last.get(code) ?? null, pairCount: edges.filter((e) => own.has(e.fromId) || own.has(e.toId)).length });
  }
  return out;
}

// §3 The module

/** A stored profile row as the pure format rules read it (only a confirmed mix counts, `concept-profile.ts › effectiveMix`). */
type ProfileRow = { semester: number; subjectMain: string; moduleCode: string; teil: number; examId: string | null; formatMix: string; software: string | null; confirmedAt: Date | null };
const profileOf = (p: ProfileRow): ModuleProfile => ({
  id: null, semester: p.semester, subjectMain: p.subjectMain, moduleCode: p.moduleCode, teil: p.teil === 1 || p.teil === 2 ? p.teil : 0, examId: p.examId,
  formatMix: parseJson(p.formatMix, {}), durationMin: null, aids: [], literature: { slides: true, chapters: [] }, teilScope: "own",
  software: p.software === "spss" || p.software === "r" || p.software === "none" ? p.software : null, successorCode: null, hasAltklausur: false, source: null, note: "",
  confirmedAt: p.confirmedAt?.toISOString() ?? null,
});
/** May the module's items include a long answer: a profile of it (any Teil) whose effective mix gives open long answers points. */
const openFormatOf = (profiles: readonly ProfileRow[], m: WeekModuleCandidate) =>
  profiles.some((p) => p.semester === m.semester && p.subjectMain === m.subjectMain && (effectiveMix(profileOf(p)).open_long ?? 0) > 0);

/** The module's cross-module linker call: its built concepts (Kern first, ≤ CROSS_LINK_NODES_MAX) over OTHER modules' built,
 *  unmerged concepts only; null when they offer no candidate. */
function crossLinkOf(code: string, concepts: readonly BuiltConcept[], rows: ReadonlyMap<string, LinkPoolNode>): NewTask | null {
  const mine = concepts.filter((c) => c.code === code);
  const nodes: LinkNode[] = [...mine.filter((c) => c.kern), ...mine.filter((c) => !c.kern)].flatMap((c) => {
    const r = rows.get(c.id);
    return r && r.kind ? [{ id: r.id, name: r.name, kind: r.kind as CardKind, moduleCode: code, lectureId: r.lectureId, definition: r.definition }] : [];
  }).slice(0, CROSS_LINK_NODES_MAX);
  const pool = concepts.filter((c) => c.code !== code).flatMap((c) => { const r = rows.get(c.id); return r ? [{ ...r, moduleCode: c.code }] : []; });
  const call = pickLinkCandidates(nodes, pool)[0];
  if (!call?.candidates.length) return null;
  return {
    key: crossLinkKey(code), role: "linker", groupKey: GROUP.link, priorityClass: PRIORITY_CLASS.week,
    input: { lectureId: "", nodeIds: call.nodeIds, candidateIds: call.candidates.map((x) => x.id), mode: "cross" } satisfies LinkerTaskInput,
  };
}

async function runPlanWeek(ctx: ReduceContext, task: TaskRecord<PlanWeekInput>): Promise<ReduceOutcome> {
  const week = String(task.input?.week ?? "");
  const saturday = dayOfIso(saturdayOfWeek(week));
  const { userId } = ctx;
  const retired = await retireExpired(userId, saturday);
  // [owner, 2026-10-20] the graph is off (`CONCEPT_POLICY.connections`): a week run still open at the deploy plans nothing
  if (!CONCEPT_POLICY.connections.on) return { status: "done", followUps: [], warnings: [`plan_week ${week}: switched off — no integration item`], commits: { retired, modules: 0, links: 0, authors: 0 } };
  const planning = dialPlanningFor(userId, ctx.now);
  if (!(await planning.study()).isStudy(saturday)) {
    return { status: "done", followUps: [], warnings: [`plan_week ${week}: its Saturday is no study day — no integration item this week`], commits: { retired, modules: 0, links: 0, authors: 0 } };
  }
  const { concepts, edges } = await graphOf(userId);
  const picked = weekModules(await candidatesOf(userId, planning, concepts, edges), saturday, CONCEPT_POLICY.weekly.modulesPerWeek);
  if (!picked.length) return { status: "done", followUps: [], warnings: [`plan_week ${week}: no module to author for`], commits: { retired, modules: 0, links: 0, authors: 0 } };
  const [profiles, rows] = await Promise.all([
    prisma.conceptModuleProfile.findMany({ where: { userId }, select: { semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, formatMix: true, software: true, confirmedAt: true } }),
    linkCandidateRows(userId, "").then((r) => new Map(r.pool.map((p) => [p.id, p]))),
  ]);
  const followUps: NewTask[] = [];
  let links = 0;
  for (const m of picked) {
    const link = crossLinkOf(m.moduleCode, concepts, rows);
    if (link) { followUps.push(link); links++; }
    const input = {
      moduleCode: m.moduleCode, semester: m.semester, subjectMain: m.subjectMain, week, saturday, keepUntil: integrationExpiry(saturday, m.examDays),
      want: CONCEPT_POLICY.weekly.itemsPerModule, openFormat: openFormatOf(profiles, m),
    } satisfies IntegratorTaskInput;
    followUps.push({ key: integrationKey(m.moduleCode), role: "author_integration", deps: link ? [link.key] : [], onDepFail: "run", priorityClass: PRIORITY_CLASS.week, input });
  }
  return { status: "done", followUps, warnings: [], commits: { retired, modules: picked.length, links, authors: picked.length } };
}

/** The code role `plan_week` (the week run's start, book §4.6). */
export const planWeekModule: CodeTaskModule<PlanWeekInput> = { role: "plan_week", run: runPlanWeek };

// §4 The cross linker

/** The week's cross-module linker call (`mode` "cross", `lectureId` "", `crossLinkOf`): its edges through the linker's
 *  code checks (`concept-graph.ts › validateEdges`) into rows (`concept-graph-store.ts › commitEdges`, no source
 *  lecture), the dropped ones counted by reason. It belongs to no lecture, so it ends no lecture's build (the lecture
 *  linker's `team-linker-reducer.ts › linkerReducer` settles its own). Idempotent: it exits once `reducedAt` is set. */
async function reduceCrossLinker(ctx: ReduceContext, task: TaskRecord<LinkerTaskInput>, parsed: LinkerReply): Promise<ReduceOutcome> {
  if (task.reducedAt) return { status: "done", followUps: [], warnings: [], commits: {} };
  const checked = validateEdges(parsed.edges, await linkEdgeContext(ctx.userId, await readKeyMap(task.id), task.input.nodeIds));
  const res = await commitEdges(ctx.userId, checked.edges.map((e) => ({
    fromId: e.fromId, toId: e.toId, type: e.type, basis: e.basis, origin: e.origin, status: e.status, feature: e.feature, prediction: e.prediction,
    why: e.why, factIds: e.factIds, sourceLectureId: null, taskId: task.id,
  })));
  const reasons = new Map<string, number>();
  for (const d of checked.dropped) reasons.set(d.reason, (reasons.get(d.reason) ?? 0) + 1);
  return {
    status: "done", followUps: [], warnings: [...reasons].map(([r, n]) => `${n} edge(s) dropped: ${r}`),
    commits: { edges: res.created, updated: res.updated, proposed: checked.edges.filter((e) => e.status === "proposed").length, dropped: checked.dropped.length },
  };
}

/** The linker's reducer with the week's cross-module calls (P15) taken out: a cross call is reduced here, every other
 *  one by `reducer` unchanged; a failed cross call leaves no edge and settles nothing (its author still runs on the
 *  module's own pairs, onDepFail "run"). */
export function withCrossLinker(reducer: TeamRoleReducer<LinkerTaskInput, LinkerReply>): TeamRoleReducer<LinkerTaskInput, LinkerReply> {
  return {
    reduce: (ctx, task, parsed) => (task.input?.mode === "cross" ? reduceCrossLinker(ctx, task, parsed) : reducer.reduce(ctx, task, parsed)),
    onFailed: async (ctx, task) => (task.input?.mode === "cross"
      ? { status: "degraded", followUps: [], warnings: [`${task.key} failed — no cross-module edges this week`] }
      : reducer.onFailed ? reducer.onFailed(ctx, task) : { status: "degraded", followUps: [], warnings: [] }),
  };
}
