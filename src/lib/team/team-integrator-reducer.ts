// The weekly integrator's code half (book §4.4 author_integration, §4.6 week, §5.3.1 integration, §7.14; D66, K-I1; P15): each
// ITEM of the reply held to the call it answered by code (`src/lib/concepts/concept-integration.ts › checkIntegrationDraft`), the
// first WANT that pass written as integration items (never holdout) and sent to the blind item check. Suite: conceptgraphdb.
// SECTIONS (grep "^// §"):
//   §1 The check context · §2 Drafts · §3 The reducer
import type { FactStatus, FactType } from "@/lib/concepts/concept-facts";
import type { IntegrationForm, ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { ItemElement, RubricPart } from "@/lib/concepts/concept-item-types";
import { checkIntegrationDraft, integrationDedupeKey, type IntegrationCheckContext, type IntegrationReject, type PairEdge } from "@/lib/concepts/concept-integration";
import { planCheckTasks } from "@/lib/concepts/concept-item-dag";
import { upsertDrafts, type ItemDraft } from "@/lib/concepts/concept-items-store";
import { readKeyMap } from "@/lib/concepts/concept-team-queue";
import type { IntegratorTaskInput, NewTask, ReduceContext, ReduceOutcome, TaskRecord, TeamRoleReducer } from "@/lib/concepts/concept-team-types";
import { DB_INTEGRATOR_READS, type IntegrationScope, type IntegratorReads } from "@/lib/quiz/team-integrator-io";
import type { IntegratorReply, IntegratorReplyItem } from "@/lib/quiz/team-integrator-parse";

/**
 * Code checks and writes every integration item, never a model:
 *   context   what the call showed, re-read now (`team-integrator-io.ts › DB_INTEGRATOR_READS`): its P# that are still a usable
 *             pair, its N# still an end of one, its F# still on a node's card (with their concept, type and status) — so a pair
 *             removed or a fact dropped since the call refuses the drafts resting on it; the module's earlier texts, this week's
 *             own drafts excluded, plus each draft accepted before (one near-duplicate check over both);
 *   checks    `checkIntegrationDraft` per reply item in order (form, open format, pair, nodes, elements per node, a duel's
 *             deciding result or design fact, a long answer's rubric, the deep-text rules); a refused draft is not written, its
 *             reason counted in the commits;
 *   writes    the first `input.want` accepted drafts, numbered 1… in that order, by `concept-items-store.ts › upsertDrafts` —
 *             family and lane "integration", holdout false, no concept and no lecture (a module's item: the header names the
 *             module only), the Kern nodes as its cores (an answer moves their core rows, never the depth dial), its pair's
 *             edge, kept until `input.keepUntil` (`ConceptItem.expiresDay`), dedupeKey `int:<week>:<code>:<n>`;
 *   checks    the drafts it created or rewrote go to the blind item check in solve mode (`concept-item-dag.ts ›
 *             planCheckTasks`), whose pass makes them live.
 * Nothing accepted → degraded (the module waits for its next turn). Idempotent: it exits once `reducedAt` is set, and the rows
 * are the item store's (a kept row stays as it is); row by row, never inside a transaction (root rule 5); no date written.
 */

// §1 The check context

/** The call's keys (keyMap) resolved against the current scope: what the draft check reads. */
export function checkContextOf(keyMap: Readonly<Record<string, string>>, scope: IntegrationScope, openFormat: boolean): IntegrationCheckContext & { previous: string[] } {
  const pairById = new Map(scope.pairs.map((p) => [p.id, p]));
  const nodeIds = new Set(scope.nodes.map((n) => n.id));
  const factById = new Map(scope.nodes.flatMap((n) => n.facts.map((f) => [f.id, { id: f.id, conceptId: n.id, type: f.type as FactType, status: f.status as FactStatus }] as const)));
  const pairs: Record<string, PairEdge> = {}, nodes: Record<string, string> = {};
  const facts: Record<string, IntegrationCheckContext["facts"][string]> = {};
  for (const [k, id] of Object.entries(keyMap)) {
    if (/^P\d+$/.test(k) && pairById.has(id)) pairs[k] = pairById.get(id) as PairEdge;
    else if (/^N\d+$/.test(k) && nodeIds.has(id)) nodes[k] = id;
    else if (/^F\d+$/.test(k) && factById.has(id)) facts[k] = factById.get(id) as IntegrationCheckContext["facts"][string];
  }
  return { pairs, nodes, facts, openFormat, previous: [...scope.previous] };
}

// §2 Drafts

/** The draft check's view of a reply item. */
const asDraft = (item: IntegratorReplyItem) => ({
  form: item.form, pair: item.pair, nodes: item.nodes, text: item.text, elements: item.elements, deciding: item.deciding,
  rubric: item.rubric ? item.rubric.map((r) => ({ id: r.id, points: r.points, facts: r.facts })) : null,
});
const keyOf = (k: string) => k.trim().toUpperCase();
const RUBRIC_IDS: ReadonlySet<string> = new Set<RubricPart["id"]>(["CLAIM", "EVIDENCE", "ALTERNATIVE", "LIMIT"]);

/**
 * A checked reply item's secret parts: its elements (each cited F# as its fact id; a line citing none kept only as a
 * reasoning step; ids as written, a missing or repeated one numbered on), the rubric (a long answer's, parts as the check
 * passed them), the deciding fact (a duel's) and every fact the item cites.
 */
export function secretPartsOf(item: IntegratorReplyItem, form: IntegrationForm, ctx: IntegrationCheckContext, warnings: string[]):
  { elements: ItemElement[]; rubric: RubricPart[] | null; deciding: string | null; facts: string[] } {
  const factOf = (k: string) => ctx.facts[keyOf(k)]?.id ?? null;
  const ids = new Set<string>();
  const elements: ItemElement[] = [];
  item.elements.forEach((l, i) => {
    const factIds = [...new Set(l.factKeys.map(factOf).filter((x): x is string => !!x))];
    if (!factIds.length && l.kind !== "reasoning") { warnings.push(`element ${l.id ?? i + 1}: cites no fact — left out`); return; }
    let id = l.id && !ids.has(l.id) ? l.id : "";
    for (let n = elements.length + 1; !id; n++) if (!ids.has(`E${n}`)) id = `E${n}`;
    ids.add(id);
    elements.push({ id, text: l.text, factIds, core: l.core, kind: l.kind === "reasoning" ? "reasoning" : "fact" });
  });
  if (!elements.some((e) => e.core)) warnings.push("no element marked core");
  const rubric = form === "long_answer" && item.rubric
    ? item.rubric.filter((r) => RUBRIC_IDS.has(r.id)).map((r) => ({
      id: r.id as RubricPart["id"], points: r.points, earns: r.earns, factIds: [...new Set(r.facts.map(factOf).filter((x): x is string => !!x))],
    }))
    : null;
  const deciding = form === "duel" && item.deciding ? factOf(item.deciding) : null;
  const facts = [...new Set([...elements.flatMap((e) => e.factIds), ...(rubric ?? []).flatMap((r) => r.factIds), ...(deciding ? [deciding] : [])])];
  return { elements, rubric, deciding, facts };
}

// §3 The reducer

const outcome = (status: ReduceOutcome["status"], warnings: string[], followUps: NewTask[] = [], commits: Record<string, number> = {}): ReduceOutcome =>
  ({ status, followUps, warnings, commits });

/** The integrator's reducer over a set of reads (suites pass stub reads; the registry's uses the database). */
export function integratorReducerWith(reads: IntegratorReads): TeamRoleReducer<IntegratorTaskInput, IntegratorReply> {
  return {
    async reduce(ctx: ReduceContext, task: TaskRecord<IntegratorTaskInput>, parsed: IntegratorReply): Promise<ReduceOutcome> {
      if (task.reducedAt) return outcome("done", []);
      const input = task.input;
      const [keyMap, scope] = await Promise.all([readKeyMap(task.id), reads.scope(ctx.userId, input)]);
      const check = checkContextOf(keyMap, scope, input.openFormat);
      const kern = new Map(scope.nodes.map((n) => [n.id, n.kern]));
      const warnings: string[] = [], rejected = new Map<IntegrationReject | "want", number>();
      const drafts: ItemDraft[] = [];
      parsed.items.forEach((item, i) => {
        const where = `ITEM ${i + 1} (${item.form || "?"})`;
        if (drafts.length >= input.want) { rejected.set("want", (rejected.get("want") ?? 0) + 1); warnings.push(`${where}: beyond WANT ${input.want} — not written`); return; }
        const res = checkIntegrationDraft(asDraft(item), check);
        if (!res.ok) { rejected.set(res.reason, (rejected.get(res.reason) ?? 0) + 1); warnings.push(`${where}: ${res.reason} — ${res.detail}`); return; }
        const w: string[] = [];
        const parts = secretPartsOf(item, res.form, check, w);
        warnings.push(...w.map((x) => `${where}: ${x}`));
        const nodes = item.nodes.map((k) => check.nodes[keyOf(k)]);
        drafts.push({
          dedupeKey: integrationDedupeKey(input.week, input.moduleCode, drafts.length + 1), semester: input.semester, subjectMain: input.subjectMain,
          moduleCode: input.moduleCode, lectureId: null, conceptId: null, runId: ctx.run.id, family: "integration", lane: "integration", depth: null, form: res.form,
          examFormat: res.form === "long_answer" ? "open_long" : null, text: item.text.trim(),
          ...(item.minutes !== null && item.minutes > 0 && item.minutes <= 60 ? { payload: { minutes: item.minutes } } : {}),
          secret: { family: "integration", elements: parts.elements, rubric: parts.rubric, deciding: parts.deciding },
          targets: { facts: parts.facts, sets: [], cores: nodes.filter((id) => kern.get(id)), procedures: [], edges: [check.pairs[keyOf(item.pair)].id], primary: null },
          gradingMode: "grounded", status: "verifying", holdout: false, authorRole: "author_integration", authorTaskId: task.id, promptKey: "concept_integrator",
          servedModel: ctx.served?.served ?? null, expiresDay: input.keepUntil,
        });
        check.previous.push(item.text);
      });
      const refusals = Object.fromEntries([...rejected].map(([r, n]) => [`rejected_${r}`, n]));
      if (!drafts.length) {
        return outcome("degraded", [`author_integration ${task.key}: no draft passed the checks — the module waits for its next turn`, ...warnings], [], { items: 0, ...refusals });
      }
      const res = await upsertDrafts(ctx.userId, drafts);
      const fresh = new Set([...res.created, ...res.updated]);
      const verifying = drafts.flatMap((d) => {
        const id = res.ids.get(d.dedupeKey);
        return id && fresh.has(id) ? [{ itemId: id, family: "integration" as ItemFamily }] : [];
      });
      const checks = planCheckTasks({ key: task.key, priorityClass: task.priorityClass, priority: task.priority }, verifying).map((t) => ({ ...t, input: { ...t.input } }));
      return outcome("done", warnings, checks, { items: res.created.length, rewritten: res.updated.length, kept: res.kept.length, checks: checks.length, ...refusals });
    },
    async onFailed(_ctx: ReduceContext, task: TaskRecord<IntegratorTaskInput>): Promise<ReduceOutcome> {
      return outcome("degraded", [`author_integration ${task.key} failed — no integration item this week; the module waits for its next turn`]);
    },
  };
}

/** author_integration's reducer (book §7.14); registered with `src/lib/quiz/team-integrator-io.ts › integratorIO`. */
export const integratorReducer: TeamRoleReducer<IntegratorTaskInput, IntegratorReply> = integratorReducerWith(DB_INTEGRATOR_READS);
