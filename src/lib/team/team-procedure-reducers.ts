// The procedure author's code half (book §4.4 author_procedure, §4.6 sheet, §5.3.1 procedure, §7.13; D35, D60; P14): each TASK of
// the reply mapped onto a known procedure of the module, held to the Übungsblatt and its Musterlösung by code
// (`src/lib/concepts/concept-procedure.ts › checkProcedureTask`) and built into its worked, faded and full items — live at once, no
// model check: the Musterlösung is the truth. Suite: conceptprocedure.
// SECTIONS (grep "^// §"):
//   §1 Reads · §2 Units · §3 The run summary · §4 The reducer
import { isUniqueViolation, prisma } from "@/lib/db";
import type { PageText } from "@/lib/concepts/concept-anchor";
import { isTeachable, type AnchorLevel, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import type { ProcedureReply, ProcedureTaskReply } from "@/lib/concepts/concept-item-types";
import { upsertDrafts, type ItemDraft } from "@/lib/concepts/concept-items-store";
import { nextHandles } from "@/lib/concepts/concept-knowledge";
import { moduleCodeFor } from "@/lib/concepts/concept-knowledge-store";
import { introduceUnits, type NewUnit } from "@/lib/concepts/concept-memory-store";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import {
  checkProcedureTask, procedureGroups, procedureItemDrafts, procedureStages, shownTextsOf, subTaskKeyOf, type ProcedureLayout,
} from "@/lib/concepts/concept-procedure";
import { readKeyMap } from "@/lib/concepts/concept-team-queue";
import { conceptMuted } from "@/lib/concepts/concept-tracking-rows";
import type { ProcedureAuthorInput, ReduceContext, ReduceOutcome, SheetRunSummary, SheetSkipReason, TeamRoleReducer } from "@/lib/concepts/concept-team-types";

/**
 * Code maps, checks and builds every sheet item (book §5.3.1, §7.13; spec B, E, F), never a model:
 *   sources    both of the upload's sources, his and of their kinds (sheet, solution), with their pages; one gone → nothing built,
 *              degraded, the run's sheet summary with no task;
 *   mapping    a TASK's PROCEDURE through the call's keyMap (P<n> → concept) onto a known procedure: his unmerged cardKind
 *              "Procedure" concept of the sheet's module, any lane — else "no_procedure"; past the LIMIT → "limit";
 *   checks     `checkProcedureTask` (its reason skips the task) and `procedureStages` (no stage left → "steps");
 *   a taken task  its procedure unit (the concept's first active ConceptProcedure, else a new one — SK-25), its memory row
 *              (`introduceUnits` when it has none: the concept's lecture and module, its tier, a T3 one too; [P14 review DS14-01,
 *              r2 DS14R2-01] created muted when he muted the concept, so „Wieder abfragen“ brings it back with the concept — an
 *              existing row is never written: his taps on its facts never muted it), its drafts under the sub-task key of the
 *              sheet's sha256 (`subTaskKeyOf`) and the group of the reply's sub-tasks one of which shows another's answer
 *              (`procedureGroups`, SPEC14-01, r2 COR-02);
 *   writes     ONE `upsertDrafts` for every draft (the same sheet again keeps its rows); `ConceptRun.summary.sheet` by
 *              compare-and-set (the sheet stream's reader; its first due day an unmuted row's).
 * Idempotent, row by row, never inside a transaction (root rule 5); no date column written (the memory store dates a new unit); no
 * file or source deleted (the stream cleans up).
 */

const CAS_TRIES = 3;
const asTier = (t: string | null | undefined): Tier => (t === "T1" || t === "T3" ? t : "T2");
/** A summary as an object (anything else reads as {}). */
const objectOf = (text: string | null | undefined): Record<string, unknown> => {
  try {
    const v: unknown = text ? JSON.parse(text) : null;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch { return {}; }
};
/** A task's label as the summary and the warnings name it. */
const labelOf = (t: Pick<ProcedureTaskReply, "key" | "label">) => (t.label ?? "").replace(/\s+/g, " ").trim() || t.key;

// §1 Reads

type Source = { id: string; sha256: string; semester: number; subjectMain: string };

/** The upload's two sources, his and of their kinds (sheet, solution); null when one is gone. */
async function readSources(userId: string, input: ProcedureAuthorInput): Promise<{ sheet: Source; solution: Source } | null> {
  const rows = await prisma.conceptSource.findMany({
    where: { userId, id: { in: [input.sheetSourceId, input.solutionSourceId] } }, select: { id: true, kind: true, sha256: true, semester: true, subjectMain: true },
  });
  const sheet = rows.find((r) => r.id === input.sheetSourceId && r.kind === "sheet");
  const solution = rows.find((r) => r.id === input.solutionSourceId && r.kind === "solution");
  return sheet && solution ? { sheet, solution } : null;
}

/** A source's pages as the anchor checks read them, in page order. */
async function readPages(userId: string, sourceId: string): Promise<PageText[]> {
  return prisma.conceptSourcePage.findMany({
    where: { userId, sourceId }, orderBy: { page: "asc" },
    select: { sourceId: true, page: true, title: true, text: true, tableText: true, figureHeavy: true, textless: true },
  });
}

/** A known procedure a TASK maps onto; `muted`: he muted the concept („Nicht mehr abfragen“). */
interface KnownProcedure {
  id: string; name: string; lectureId: string; semester: number; subjectMain: string; moduleCode: string; tier: Tier;
  whenFact: { id: string; text: string } | null; muted: boolean;
}

/**
 * The PROCEDURES the call showed, by key (its keyMap's P<n> → concept id): his unmerged cardKind "Procedure" concepts of the sheet's
 * module, each with its first teachable, unmuted „when“ fact (verified first, then card order) — the self-explanation's fallback —
 * and whether he muted it (`concept-tracking-rows.ts › conceptMuted` over its taught facts and core row, the library's rule). A
 * key whose concept is gone, merged, of another KIND or module maps onto nothing.
 */
async function readProcedures(userId: string, keyMap: Readonly<Record<string, string>>, module: Pick<Source, "semester" | "subjectMain">): Promise<Map<string, KnownProcedure>> {
  const keys = Object.entries(keyMap).filter(([k, id]) => /^P\d+$/.test(k) && typeof id === "string");
  const ids = [...new Set(keys.map(([, id]) => id))];
  if (!ids.length) return new Map();
  const [concepts, facts, cores] = await Promise.all([
    prisma.concept.findMany({
      where: { userId, id: { in: ids }, cardKind: "Procedure", mergedIntoId: null, semester: module.semester, subjectMain: module.subjectMain },
      select: { id: true, name: true, lectureId: true, semester: true, subjectMain: true, moduleCode: true, tier: true, lane: true, kern: true },
    }),
    prisma.conceptFact.findMany({
      where: { userId, conceptId: { in: ids } }, orderBy: [{ ordinal: "asc" }, { id: "asc" }],
      select: { id: true, conceptId: true, facet: true, text: true, muted: true, status: true, type: true, match: true, framed: true, risk: true },
    }),
    prisma.conceptMemory.findMany({ where: { userId, unitKind: "core", unitId: { in: ids } }, select: { unitId: true, muted: true } }),
  ]);
  const when = new Map<string, { id: string; text: string }>();
  const teachable = facts.filter((f) => isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk }));
  const asked = teachable.filter((f) => f.facet === "when" && !f.muted);
  for (const f of [...asked.filter((x) => x.status === "verified"), ...asked.filter((x) => x.status !== "verified")]) {
    if (!when.has(f.conceptId) && f.text.trim()) when.set(f.conceptId, { id: f.id, text: f.text.trim() });
  }
  const byId = new Map(concepts.map((c): [string, KnownProcedure] => [c.id, {
    id: c.id, name: c.name, lectureId: c.lectureId, semester: c.semester, subjectMain: c.subjectMain, moduleCode: c.moduleCode, tier: asTier(c.tier),
    whenFact: when.get(c.id) ?? null, muted: conceptMuted(c, teachable.filter((f) => f.conceptId === c.id), cores.find((r) => r.unitId === c.id)),
  }]));
  return new Map(keys.flatMap(([k, id]) => { const p = byId.get(id); return p ? [[k, p] as [string, KnownProcedure]] : []; }));
}

/** A TASK's PROCEDURE as a keyMap key („[P2]“, „p2“ → „P2“); null for „-“. */
const procedureKeyOf = (raw: string | null): string | null => {
  const k = (raw ?? "").replace(/[[\]\s]/g, "").toUpperCase();
  return /^P\d+$/.test(k) ? k : null;
};

// §2 Units

/**
 * The concept's procedure unit (spec B, SK-25): its first active ConceptProcedure; else one created under the next free „P“ handle,
 * built by this task. A lost race (P2002 on the handle) re-reads — the winner's active row, else the next handle —, ≤ 3 tries: never a
 * second active one. Null after three lost tries.
 */
async function procedureUnit(userId: string, conceptId: string, taskId: string): Promise<string | null> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const rows = await prisma.conceptProcedure.findMany({ where: { userId, conceptId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, handle: true, status: true } });
    const active = rows.find((r) => r.status === "active");
    if (active) return active.id;
    const [handle] = nextHandles(rows.map((r) => r.handle), "P", 1);
    try {
      return (await prisma.conceptProcedure.create({ data: { userId, conceptId, handle, builtBy: taskId, status: "active" }, select: { id: true } })).id;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }
  }
  return null;
}

/** The units his memory has no row for get one (`introduceUnits`, which dates it; [P14 review r2 DS14R2-01] a unit of a concept he
 *  muted created muted: no window in which the sheet brings it into study, and a retry finds the row and leaves it); an existing
 *  row is kept as it is, its `muted` too. The count made. */
async function introduceMissing(userId: string, units: readonly NewUnit[], now: Date): Promise<number> {
  if (!units.length) return 0;
  const have = new Set((await prisma.conceptMemory.findMany({
    where: { userId, unitKind: "procedure", unitId: { in: units.map((u) => u.unitId) } }, select: { unitId: true },
  })).map((r) => r.unitId));
  const fresh = units.filter((u) => !have.has(u.unitId));
  return fresh.length ? (await introduceUnits(userId, fresh, now)).created : 0;
}

/** The units' earliest due day (`nextReviewDate`, ISO) of an unmuted row — a read only. */
async function firstDueOf(userId: string, unitIds: readonly string[]): Promise<string | null> {
  if (!unitIds.length) return null;
  const row = await prisma.conceptMemory.findFirst({
    where: { userId, unitKind: "procedure", unitId: { in: [...unitIds] }, muted: false, nextReviewDate: { not: null } }, orderBy: { nextReviewDate: "asc" },
    select: { nextReviewDate: true },
  });
  return row?.nextReviewDate?.toISOString() ?? null;
}

// §3 The run summary

const EMPTY: SheetRunSummary = { tasks: 0, taken: 0, items: 0, kept: 0, units: 0, firstDue: null, skipped: [], none: null };

/**
 * `ConceptRun.summary.sheet` (the sheet stream reads it) by compare-and-set on the summary string, every other key kept, ≤ 3 tries;
 * `ifNone`: only while the summary holds no sheet. False when the run is gone, holds a sheet (`ifNone`) or three tries lost.
 */
async function saveSheetSummary(runId: string, userId: string, sheet: SheetRunSummary, ifNone: boolean): Promise<boolean> {
  for (let t = 0; t < CAS_TRIES; t++) {
    const row = await prisma.conceptRun.findFirst({ where: { id: runId, userId }, select: { summary: true } });
    if (!row) return false;
    const summary = objectOf(row.summary);
    if (ifNone && summary.sheet !== undefined) return false;
    const cas = await prisma.conceptRun.updateMany({ where: { id: runId, userId, summary: row.summary }, data: { summary: JSON.stringify({ ...summary, sheet }) } });
    if (cas.count) return true;
  }
  return false;
}

/** Of the rows `upsertDrafts` kept, those this run wrote itself (a re-run of this reduce): they count as built, not as kept. */
async function ownRows(userId: string, ids: readonly string[], runId: string): Promise<number> {
  return ids.length ? prisma.conceptItem.count({ where: { userId, id: { in: [...ids] }, runId } }) : 0;
}

// §4 The reducer

export const procedureReducer: TeamRoleReducer<ProcedureAuthorInput, ProcedureReply> = {
  async reduce(ctx: ReduceContext, task, parsed): Promise<ReduceOutcome> {
    const tasks = Array.isArray(parsed?.tasks) ? parsed.tasks : [];
    const none = typeof parsed?.none === "string" && parsed.none.trim() ? parsed.none.trim() : null;
    const warnings: string[] = [];
    const sources = await readSources(ctx.userId, task.input);
    if (!sources) {
      warnings.push("author_procedure: the sheet or its Musterlösung is gone — nothing built");
      if (!(await saveSheetSummary(ctx.run.id, ctx.userId, { ...EMPTY }, false))) warnings.push("author_procedure: the run's sheet summary was not written");
      return { status: "degraded", followUps: [], warnings, commits: { tasks: 0, taken: 0, items: 0, kept: 0, units: 0 } };
    }
    const [sheetPages, solutionPages, keyMap] = await Promise.all([
      readPages(ctx.userId, sources.sheet.id), readPages(ctx.userId, sources.solution.id), readKeyMap(task.id),
    ]);
    const known = await readProcedures(ctx.userId, keyMap, sources.sheet);
    const limit = task.input.limit ?? CONCEPT_POLICY.procedure.sheetTasks;
    const servedModel = ctx.served?.served ?? task.servedModel ?? null;
    const skipped: SheetRunSummary["skipped"] = [];
    const subTasks = new Set<string>();
    const units = new Map<string, NewUnit>();
    const codes = new Map<string, string>();
    const taken: { sub: string; unit: string; proc: KnownProcedure; moduleCode: string; layout: ProcedureLayout }[] = [];
    for (const [i, t] of tasks.entries()) {
      const skip = (reason: SheetSkipReason, detail: string) => {
        skipped.push({ task: t.key, label: labelOf(t), reason });
        warnings.push(`author_procedure ${t.key} „${labelOf(t)}“: ${reason} — ${detail}`);
      };
      if (i >= limit) { skip("limit", `past LIMIT ${limit}`); continue; }
      const key = procedureKeyOf(t.procedure);
      const proc = key ? known.get(key) : undefined;
      if (!proc) { skip("no_procedure", key ? `${key} is no known procedure of the module` : "PROCEDURE -"); continue; }
      const check = checkProcedureTask(t, { sheet: sheetPages, solution: solutionPages, whenFact: proc.whenFact, procedureName: proc.name, language: ctx.language });
      if (!check.ok) { skip(check.reason, check.detail); continue; }
      if (!procedureStages(check.layout).length) { skip("steps", "its statement names every number a stage would ask"); continue; }
      warnings.push(...check.warnings.map((w) => `author_procedure ${t.key}: ${w}`));
      const unit = await procedureUnit(ctx.userId, proc.id, task.id);
      if (!unit) throw new Error(`author_procedure: no procedure unit for concept ${proc.id} after ${CAS_TRIES} tries`);
      let moduleCode = proc.moduleCode || codes.get(proc.id);
      if (!moduleCode) codes.set(proc.id, (moduleCode = await moduleCodeFor(ctx.userId, proc.semester, proc.subjectMain)));
      units.set(unit, {
        unitKind: "procedure", unitId: unit, conceptId: proc.id, lectureId: proc.lectureId, semester: proc.semester, subjectMain: proc.subjectMain,
        moduleCode, tier: proc.tier, ...(proc.muted ? { muted: true } : {}),
      });
      const sub = subTaskKeyOf(sources.sheet.sha256, sources.sheet.semester, sources.sheet.subjectMain, t.label, t.key, subTasks);
      subTasks.add(sub);
      taken.push({ sub, unit, proc, moduleCode, layout: check.layout });
    }
    const groups = procedureGroups(taken.map((x) => ({ task: x.sub, keys: [...x.layout.steps.flatMap((s) => s.result), ...x.layout.final], shown: shownTextsOf(x.layout) })));
    const drafts: ItemDraft[] = taken.flatMap(({ sub, unit, proc, moduleCode, layout }) => procedureItemDrafts(layout, {
      task: sub, group: groups.get(sub), procedureId: unit, conceptId: proc.id, lectureId: proc.lectureId, semester: proc.semester, subjectMain: proc.subjectMain,
      moduleCode, runId: ctx.run.id, authorTaskId: task.id, servedModel,
    }));
    await introduceMissing(ctx.userId, [...units.values()], ctx.now);
    const written = drafts.length ? await upsertDrafts(ctx.userId, drafts) : { created: [], updated: [], kept: [] };
    const again = await ownRows(ctx.userId, written.kept, ctx.run.id);
    const items = written.created.length + written.updated.length + again, kept = written.kept.length - again;
    const sheet: SheetRunSummary = {
      tasks: tasks.length, taken: taken.length, items, kept, units: units.size, firstDue: await firstDueOf(ctx.userId, [...units.keys()]), skipped, none,
    };
    if (!(await saveSheetSummary(ctx.run.id, ctx.userId, sheet, false))) warnings.push("author_procedure: the run's sheet summary was not written");
    return { status: taken.length ? "done" : "degraded", followUps: [], warnings, commits: { tasks: tasks.length, taken: taken.length, items, kept, units: units.size } };
  },

  /** A finally failed call (onFail "degrade", SK-06): the run's sheet summary says so — only when none exists. */
  async onFailed(ctx: ReduceContext): Promise<ReduceOutcome> {
    const wrote = await saveSheetSummary(ctx.run.id, ctx.userId, { ...EMPTY, failed: true }, true);
    return { status: "degraded", followUps: [], warnings: wrote ? ["author_procedure failed: the sheet summary says so"] : [] };
  },
};
