/**
 * The DAG templates of the Konzept-Lernen team engine (docs/concepts-team.md): the deterministic
 * task keys, the barrier groups, the start tasks of every run kind, and the group
 * closure check that keeps a barrier from opening early.
 *
 * Pure: no I/O. Code expands the DAG, never an LLM. A run starts with the tasks its template
 * returns here (`createRun`/`ensureRun` enqueue them); every later task is a reducer's
 * follow-up, keyed by the builders below from content (ids, ranges, the study day), never from a
 * counter, so a reducer that runs twice re-enqueues the same keys and the queue treats them as
 * already there (P2002, D43). HOW MANY follow-ups: their owners' chunkers
 * (`concept-knowledge.ts › planBuilderTasks`, `concept-item-dag.ts`).
 *
 * Dependencies are task keys or "group:<name>". A key dep is satisfied when that task is `done`
 * (or ends otherwise, with `onDepFail: "run"`); a group dep when every task of the run in that
 * group has ended ([P9h4] page-scoped: `concept-transcript-deps.ts`). Group closure
 * (`assertGroupClosure`, suite teampolicy): a barrier's groups may only grow through tasks that
 * are guaranteed to have run before the barrier can open.
 */
import { PRIORITY_CLASS, type RunKind } from "@/lib/concepts/concept-team-contract";
import type { NewTask } from "@/lib/concepts/concept-team-types";

// SECTIONS (grep "^// §"):
//   §1 Groups and keys · §2 Classes and priorities · §3 Start templates · §4 Group closure

// §1 Groups and keys
/* ── groups and keys ──────────────────────────────────────────────────────────────────── */

/** The barrier groups (`ConceptTask.groupKey`). The run view maps each onto a phase. */
export const GROUP = {
  read: "read", build: "build", verify: "verify", gap: "gap", gapverify: "gapverify",
  quick: "quick", check: "check", depth: "depth", closed: "closed", holdout: "holdout",
  link: "link", grade: "grade", audit: "audit",
} as const;
export type GroupName = (typeof GROUP)[keyof typeof GROUP];

const GROUP_PREFIX = "group:";
/** The dep that waits for every task of a group ("group:<name>"). */
export function groupDep(group: GroupName): string {
  return GROUP_PREFIX + group;
}
/** The group a dep names, or null for a key dep. */
export function depGroup(dep: string): string | null {
  return dep.startsWith(GROUP_PREFIX) ? dep.slice(GROUP_PREFIX.length) : null;
}

/** A task key from its parts, joined by ":" (a part may itself be a key). Empty parts are a
 *  bug in the caller: two different tasks would share a key. */
export function taskKey(...parts: (string | number)[]): string {
  if (!parts.length || parts.some((p) => String(p) === "")) throw new Error(`taskKey: empty part in [${parts.join(", ")}]`);
  return parts.map(String).join(":");
}

/** `items` in consecutive chunks of at most `size` (≥ 1). */
export function chunk<T>(items: readonly T[], size: number): T[][] {
  const n = Math.max(1, Math.floor(size));
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += n) out.push(items.slice(i, i + n));
  return out;
}

/** The three upload barriers (code role `barrier`): c1 after the builds, the tier settle after the
 *  gap builds [P9b], c2 after the verifies. */
export const C1_KEY = "c1";
export const SETTLE_KEY = "settle";
export const C2_KEY = "c2";
export const INTAKE_KEY = "intake";
export const PLAN_NIGHT_KEY = "plan_night";
export const PLAN_WEEK_KEY = "plan_week";

export const readerKey = (part: number) => taskKey("reader", part);
/** The first extra reader part for a source the parts did not read to its end; a later one is `<this>:<first page>`
 *  (`concept-reader-reread.ts › planRestParts`). */
export const readerRestKey = (sourceId: string) => taskKey("reader", "rest", sourceId);
export const buildKey = (family: string, chunkOrder: number) => taskKey("build", family, chunkOrder);
/** [owner, 2026-10-19] One unit of a chunk that timed out, built again alone (`splitsOnTimeout`). */
export const unitBuildKey = (chunkKey: string, unitIndex: number) => taskKey(chunkKey, `u${unitIndex}`);
/**
 * [owner, 2026-10-19] A units chunk of ≥ 2 units (`buildKey`, never a split, a narrowed re-ask or an empty-reply retry)
 * fails at its FIRST timeout (`team-exec.ts › applyFailure`) and is built again unit by unit
 * (`team-builder-failed.ts › builderFailed`): at high effort a builder call now and then thinks past any deadline, and
 * resending the chunk took all its units down with it — two of the Entwicklungspsychologie preview's eight chunks timed
 * out on all three attempts at 11 min, three at 20 min (2026-10-19, agy 1.3.1). So does a verify batch of ≥ 2 real claims
 * (`verifyKey`, mode build; never a canary re-run or a `:r1`) and each half of ≥ 2 it splits into (`verifyHalfKey`): verified
 * again in halves, a half once more (`team-knowledge-verifies.ts › verifyHalves`); a half's half fails at its first timeout
 * too and never splits, a one-claim half keeps its second attempt — so a claim whose every call times out meets three
 * deadlines, as the batch's three identical attempts did (the preview's verify:settle:0, 12 claims on 3 pages, timed out
 * three times in a row at 20 min while its three siblings served).
 */
export function splitsOnTimeout(task: { role: string; key: string; input: unknown }): boolean {
  const input = task.input as { mode?: unknown; unitIds?: unknown; rerun?: unknown; claims?: unknown; factIds?: unknown; setIds?: unknown; studyIds?: unknown; coreIds?: unknown; redo?: unknown; itemIds?: unknown; purpose?: unknown } | null;
  if (task.role === "author_quick") {
    const refs = [input?.factIds, input?.setIds, input?.studyIds, input?.coreIds].reduce((n: number, xs) => n + (Array.isArray(xs) ? xs.length : 0), 0);
    return refs > 1 && !input?.redo && /^qa:(?!redo:)/.test(task.key) && !/:(pro|r1)$/.test(task.key);
  }
  if (task.role === "verifier") {
    const real = Array.isArray(input?.claims) ? (input.claims as { canary?: unknown }[]).filter((c) => !c?.canary).length : 0;
    const quarter = /^verify:.+:\d+:h[01]:h[01]$/.test(task.key);
    return input?.mode === "build" && input.rerun !== true && (quarter || (real > 1 && /^verify:.+:\d+(:h[01])?$/.test(task.key)));
  }
  // [owner, 2026-10-20] a blind check of ≥ 2 drafts (the depth preview's 8 vignettes ran past the limit twice): `team-item-reducers.ts › itemCheckReducer`
  if (task.role === "item_check") return input?.purpose === "draft" && Array.isArray(input.itemIds) && input.itemIds.length > 1 && /^chk:/.test(task.key) && !/:(pro|r1)$/.test(task.key);
  return task.role === "builder" && input?.mode === "units" && Array.isArray(input.unitIds) && input.unitIds.length > 1 && /^build:[^:]+:\d+$/.test(task.key);
}
/** [owner, 2026-10-19] Half `i` of a first-question chunk (`author_quick`, ≥ 2 refs, never a redo, a pro re-run or a
 *  re-ask) that timed out: written again in two halves, a half that times out halved again
 *  (`team-item-reducers.ts › quickReducer`), never re-run on „pro“ — under TEAM_ALL_FLASH the same flash. */
export const halfKey = (chunkKey: string, i: number) => taskKey(chunkKey, `h${i}`);
export const verifyKey = (claimsOf: string, part: number) => taskKey("verify", claimsOf, part);
/** [owner, 2026-10-19] A half of a verify batch (or of its half) that timed out (`splitsOnTimeout`): `:h0` holds its first ⌈n/2⌉ claims. */
export const verifyHalfKey = (batchKey: string, half: 0 | 1) => taskKey(batchKey, `h${half}`);
export const repairKey = (unitId: string) => taskKey("repair", unitId);
export const gapKey = (index: number) => taskKey("gap", index);
export const quickKey = (firstFactId: string, lastFactId: string) => taskKey("qa", `${firstFactId}-${lastFactId}`);
export const checkKey = (authorKey: string) => taskKey("chk", authorKey);
export const depthFirstKey = (range: string) => taskKey("da", "first", range);
export const linkKey = (lectureId: string) => taskKey("link", lectureId);
export const crossLinkKey = (moduleCode: string) => taskKey("link", "cross", moduleCode);
export const integrationKey = (moduleCode: string) => taskKey("author_integration", moduleCode);
export const gradeKey = (attemptId: string) => taskKey("gr", attemptId);
/** His n-th one-tap regrade: "gr:<attemptId>:g<n>" — never "…:r<n>", which is the grade's own
 *  targeted retry (`narrowKey`); the book's `gr:<attemptId>:r<n>` collided. */
export const regradeKey = (attemptId: string, n: number) => taskKey("gr", attemptId, `g${n}`);
export const auditKey = (attemptId: string) => taskKey("au", attemptId);
export const equivalenceKey = (attemptId: string) => taskKey("chk", "eq", attemptId);
export const relearnKey = (studyDay: string) => taskKey("ra", studyDay);
export const keyRecheckKey = (studyDay: string) => taskKey("chk", "key", studyDay);
export const recheckVerifyKey = (ref: string) => taskKey("verify", "recheck", ref);
export const appealKey = (attemptId: string) => taskKey("ap", attemptId);
export const patchVerifyKey = (attemptId: string) => taskKey("verify", "patch", attemptId);
export const resolveKey = (ref: string) => taskKey("resolve", ref);
export const reviseKey = (edgeId: string) => taskKey("rev", edgeId);
export const itemCheckKey = (itemId: string) => taskKey("chk", "item", itemId);
export const assembleMockKey = (mockId: string) => taskKey("mock", mockId);
export const holdoutKey = (mockId: string) => taskKey("ho", mockId);
export const procedureKey = (sheetSourceId: string) => taskKey("proc", sheetSourceId);
/** [2026-10-19] A Hörsaal memo: one per page of the deck (a run is one deck and generation). */
export const hallMemoKey = (page: number) => taskKey("hall", "memo", page);
/** [2026-11-29] A lecture brief's direction: one per brief row (a run is one brief and design generation). */
export const briefDesignKey = (briefId: string) => taskKey("brief", briefId);
/** The one targeted retry of a partial parse ("<key>:r1"; a ":r1" never spawns ":r2"). */
export const narrowKey = (key: string) => (/:r1$/.test(key) ? null : `${key}:r1`);
/** [P9h3, R1] A Reader part's one re-read, `<key>:r1` (the Reader never narrows); a re-read gets none. */
export const rereadKey = (part: string) => narrowKey(part);

// §2 Classes and priorities
/* ── classes and priorities ───────────────────────────────────────────────────────────── */

/** The claim class a run kind's tasks default to (and the run row's own class). */
export const RUN_CLASS: Record<RunKind, number> = {
  upload: PRIORITY_CLASS.uploadFirst, import: PRIORITY_CLASS.backfill, sheet: PRIORITY_CLASS.upload,
  grade: PRIORITY_CLASS.interactive, mock: PRIORITY_CLASS.interactive, appeal: PRIORITY_CLASS.interactive,
  merge: PRIORITY_CLASS.upload, night: PRIORITY_CLASS.night, week: PRIORITY_CLASS.week, reverify: PRIORITY_CLASS.upload,
  hall: PRIORITY_CLASS.uploadFirst, attach: PRIORITY_CLASS.uploadFirst, brief: PRIORITY_CLASS.uploadFirst,
};

/** Priorities inside the upload classes (higher first): the reader, then builders by chunk
 *  order (Kern chunks first), each verify just above its builder so chunk 1 is verified before
 *  chunk 3 is built, repairs, first-question authors by chunk, their checks just below, gap
 *  builds and their verifies, the linker, the first depth items. */
export const UPLOAD_PRIORITY = {
  reader: 100, builder: 90, verifyAbove: 5, repair: 88, quick: 80, checkBelow: 10,
  gapBuild: 60, gapVerify: 65, link: 50, depthFirst: 40, barrier: 0,
} as const;

/** An import's tasks run oldest exam first: −(days to the module's next exam); no exam last. */
export function importPriority(examInDays: number | null | undefined): number {
  return typeof examInDays === "number" && Number.isFinite(examInDays) ? -Math.round(examInDays) : -10_000;
}

// §3 Start templates
/* ── start templates ──────────────────────────────────────────────────────────────────── */

/** A reader reads at most this many pages of one source per call. */
export const READER_PAGES = 30;

/**
 * The page ranges ([first, last], 1-based) one source is read in: one part per started 30
 * pages, consecutive parts sharing one page so no argument breaks at a seam (31–60 pages →
 * 2 parts). An empty source gets no part.
 */
export function readerParts(pageCount: number, maxPages: number = READER_PAGES): [number, number][] {
  const n = Math.max(0, Math.floor(pageCount));
  if (n === 0) return [];
  const parts = Math.ceil(n / Math.max(1, maxPages));
  const size = Math.ceil((n + parts - 1) / parts);
  const out: [number, number][] = [];
  for (let i = 0; i < parts; i++) {
    const first = 1 + i * (size - 1);
    out.push([first, Math.min(n, first + size - 1)]);
  }
  return out;
}

export interface UploadStartInput {
  uploadId: string;
  /** The upload's sources in upload order (ConceptSource rows written in the request). */
  sources: readonly { sourceId: string; pageCount: number }[];
}
/**
 * An upload run's start: one `reader` per part of every source (group read, class 1, the
 * upload's critical path) and the first barrier `c1`, which waits for the read and build groups —
 * the read group keeps it shut until the reader join has enqueued the builds. [P9b] No verify
 * runs before the tier settle (`SETTLE_KEY`, after the gap builds): c2 waits for the verify group.
 * The run's creator adds the transcribers (`concept-transcribe.ts › planTranscribeTasks`).
 */
export function uploadStart(input: UploadStartInput): NewTask[] {
  const readers: NewTask[] = [];
  for (const source of input.sources) {
    const parts = readerParts(source.pageCount);
    parts.forEach((pages, part) => {
      readers.push({
        key: readerKey(readers.length), role: "reader", groupKey: GROUP.read,
        priorityClass: PRIORITY_CLASS.uploadFirst, priority: UPLOAD_PRIORITY.reader,
        input: { uploadId: input.uploadId, sourceId: source.sourceId, pages, part, parts: parts.length, mode: "new" },
      });
    });
  }
  const c1: NewTask = {
    key: C1_KEY, role: "barrier", deps: [groupDep(GROUP.read), groupDep(GROUP.build)],
    onDepFail: "run", priorityClass: PRIORITY_CLASS.upload, priority: UPLOAD_PRIORITY.barrier,
    input: { uploadId: input.uploadId, stage: C1_KEY },
  };
  return [...readers, c1];
}

export interface ImportStartInput { lectureId: string; uploadId: string; examInDays?: number | null }
/**
 * Nachbauen of a ladder lecture (class 5, oldest exam first): the code `intake` downloads the
 * archived files and enqueues the backfill reader; `c1` also waits for the intake itself, since
 * the read group is still empty when the run starts.
 */
export function importStart(input: ImportStartInput): NewTask[] {
  const priority = importPriority(input.examInDays);
  return [
    { key: INTAKE_KEY, role: "intake", priorityClass: PRIORITY_CLASS.backfill, priority, input: { mode: "import", lectureId: input.lectureId, uploadId: input.uploadId } },
    {
      key: C1_KEY, role: "barrier", deps: [INTAKE_KEY, groupDep(GROUP.read), groupDep(GROUP.build)],
      onDepFail: "run", priorityClass: PRIORITY_CLASS.backfill, priority,
      input: { uploadId: input.uploadId, lectureId: input.lectureId, stage: C1_KEY },
    },
  ];
}

export interface SheetStartInput { sheetSourceId: string; solutionSourceId: string; moduleCode: string; procedureIds?: readonly string[]; limit?: number }
/** An Übungsblatt with its Musterlösung: the code `intake` (sheet mode) extracts both, then
 *  ONE `author_procedure` call per sheet pair. */
export function sheetStart(input: SheetStartInput): NewTask[] {
  return [
    { key: INTAKE_KEY, role: "intake", priorityClass: PRIORITY_CLASS.upload, input: { mode: "sheet", sheetSourceId: input.sheetSourceId, solutionSourceId: input.solutionSourceId } },
    {
      key: procedureKey(input.sheetSourceId), role: "author_procedure", deps: [INTAKE_KEY], priorityClass: PRIORITY_CLASS.upload,
      input: { sheetSourceId: input.sheetSourceId, solutionSourceId: input.solutionSourceId, moduleCode: input.moduleCode, procedureIds: [...(input.procedureIds ?? [])], limit: input.limit ?? null },
    },
  ];
}

/** [2026-10-19] A Hörsaal deck's memos (docs/concepts-hall.md › "Step 2: Zum Merken"): ONE `hall_memo` call per page, no
 *  dependencies, page 1 first (a higher priority is claimed first), so the slides the lecture reaches first are ready first. */
export function hallStart(input: { deckId: string; pages: number }): NewTask[] {
  return Array.from({ length: Math.max(0, Math.floor(input.pages)) }, (_, i): NewTask => ({
    key: hallMemoKey(i + 1), role: "hall_memo", priorityClass: PRIORITY_CLASS.uploadFirst, priority: -(i + 1),
    input: { deckId: input.deckId, page: i + 1 },
  }));
}

/** [2026-11-29] A lecture brief's run (docs/concepts-brief.md): its ONE `brief_design` call, no dependency
 *  and no follow-up — the reducer writes the direction onto the brief's row, the NotebookLM sweep does the rest. */
export function briefStart(input: { briefId: string }): NewTask[] {
  return [{ key: briefDesignKey(input.briefId), role: "brief_design", priorityClass: PRIORITY_CLASS.uploadFirst, priority: 0, input: { briefId: input.briefId } }];
}

/** One submitted LLM-graded answer (class 0; priority from `gradingPriority`). */
export interface GradeTarget { attemptId: string; role: "grader_micro" | "grader_deep"; priority: number; type?: string }
export function gradeTask(target: GradeTarget): NewTask {
  return {
    key: gradeKey(target.attemptId), role: target.role, groupKey: GROUP.grade, priorityClass: PRIORITY_CLASS.interactive,
    priority: target.priority, input: target.type ? { attemptId: target.attemptId, type: target.type } : { attemptId: target.attemptId },
  };
}
/** His one-tap regrade of an `ungraded` answer: the n-th regrade gets its own key (`regradeKey`). */
export function regradeTask(target: GradeTarget, n: number): NewTask {
  return { ...gradeTask(target), key: regradeKey(target.attemptId, Math.max(1, Math.floor(n))) };
}
/** A chain is graded ONCE after its last step, all steps in one call (D19). */
export function chainGradeTask(lastStep: { attemptId: string; stepAttemptIds: readonly string[]; priority: number }): NewTask {
  return {
    key: gradeKey(lastStep.attemptId), role: "grader_deep", groupKey: GROUP.grade, priorityClass: PRIORITY_CLASS.interactive,
    priority: lastStep.priority, input: { attemptId: lastStep.attemptId, chain: [...lastStep.stepAttemptIds] },
  };
}
/**
 * The second grading of a sampled deep answer (class 2; a mock audits every answer). The grade
 * reducer enqueues it after the primary grade, so it needs no dep; enqueued together with its
 * primary (a mock's submit) it waits for that key, and a primary that ends ungraded skips it.
 */
export function auditTask(attemptId: string, priority = 0, afterKey?: string): NewTask {
  return {
    key: auditKey(attemptId), role: "grader_audit", groupKey: GROUP.audit, priorityClass: PRIORITY_CLASS.upload, priority,
    ...(afterKey ? { deps: [afterKey] } : {}), input: { attemptId },
  };
}

/** His Einspruch (class 0): the appeal call; a verified patch follows as `verify:patch` →
 *  `resolve`, enqueued by the appeal reducer. */
export function appealStart(attemptId: string): NewTask[] {
  return [{ key: appealKey(attemptId), role: "appeal", groupKey: GROUP.grade, priorityClass: PRIORITY_CLASS.interactive, input: { attemptId } }];
}

/** His tap on a merge proposal: the reviser, then the code `resolve` writes revision n+1. */
export function mergeStart(edgeId: string): NewTask[] {
  return [
    { key: reviseKey(edgeId), role: "reviser", priorityClass: PRIORITY_CLASS.upload, input: { edgeId } },
    { key: resolveKey(edgeId), role: "resolve", deps: [reviseKey(edgeId)], priorityClass: PRIORITY_CLASS.upload, input: { mode: "merge", edgeId } },
  ];
}

/** A night run (class 3): the code `plan_night` reads the study day's plan and enqueues the
 *  authoring it needs; it starts at the night's 02:00. */
export function nightStart(studyDay: string, startsAt: Date): NewTask[] {
  return [{ key: PLAN_NIGHT_KEY, role: "plan_night", priorityClass: PRIORITY_CLASS.night, notBefore: startsAt, input: { studyDay } }];
}

/** A week run (class 4): the code `plan_week` picks the ≤ 2 modules with integration minutes. */
export function weekStart(isoWeek: string): NewTask[] {
  return [{ key: PLAN_WEEK_KEY, role: "plan_week", priorityClass: PRIORITY_CLASS.week, input: { week: isoWeek } }];
}

export interface ReverifyStartInput { itemId: string; factIds: readonly string[]; reason: string; priorityClass?: number }
/**
 * „Frage melden“, „Folie sagt etwas anderes“ or a stale item: the item check (solve mode) and a
 * pro re-check of its facts (one claim per fact under a call-local key C1…, the verifier's key
 * shape — its parser drops a fact id), then the code `resolve` decides (void/keep, a fix
 * revision). A `slide_differs` report runs at class 1, the rest at the caller's class (default 2).
 */
export function reverifyStart(input: ReverifyStartInput): NewTask[] {
  const cls = input.priorityClass ?? (input.reason === "slide_differs" ? PRIORITY_CLASS.uploadFirst : PRIORITY_CLASS.upload);
  const check = itemCheckKey(input.itemId);
  const recheck = recheckVerifyKey(input.itemId);
  const tasks: NewTask[] = [
    { key: check, role: "item_check", priorityClass: cls, input: { mode: "solve", itemIds: [input.itemId], purpose: "report" } },
  ];
  if (input.factIds.length) {
    tasks.push({
      key: recheck, role: "verifier", tier: "pro", priorityClass: cls,
      input: { tier: "pro", rerun: true, mode: "recheck", claims: [...new Set(input.factIds)].map((factId, i) => ({ key: `C${i + 1}`, factId })) },
    });
  }
  tasks.push({
    key: resolveKey(input.itemId), role: "resolve", deps: tasks.map((t) => t.key), onDepFail: "run", priorityClass: cls,
    input: { mode: "reverify", itemId: input.itemId, reason: input.reason },
  });
  return tasks;
}

/** A mock (class 3): the code `assemble_mock` builds the blueprint at mock day − 9 and enqueues
 *  the ONE holdout author into the night run. */
export function mockStart(mockId: string, assembleAt: Date | null = null): NewTask[] {
  return [{
    key: assembleMockKey(mockId), role: "assemble_mock", priorityClass: PRIORITY_CLASS.night,
    ...(assembleAt ? { notBefore: assembleAt } : {}), input: { mockId },
  }];
}

/**
 * A mock's submit (into its run): every LLM-graded answer gets its grade (class 0,
 * `gradingPriority` with role "mock"), and every open answer (`grader_deep`) its audit at 100 %,
 * each audit after its own primary grade (§5.3.7 (e)); a micro-graded answer has no audit (the
 * audit re-runs the deep grading).
 */
export function mockSubmitTasks(answers: readonly GradeTarget[]): NewTask[] {
  return answers.flatMap((a) => {
    const grade = gradeTask(a);
    return a.role === "grader_deep" ? [grade, auditTask(a.attemptId, a.priority, grade.key)] : [grade];
  });
}

// §4 Group closure
/* ── group closure ────────────────────────────────────────────────────────────────────── */

/**
 * The order the queue creates a batch in: every task after its key deps and after every member
 * of a group it waits on (Kahn, stable), so a recount running between two creates never sees a
 * barrier before its group is complete. Tasks on a cycle keep their order at the end (the
 * recount skips them).
 */
export function enqueueOrder<T extends { key: string; groupKey?: string | null; deps?: readonly string[] }>(tasks: readonly T[]): T[] {
  const keys = new Set(tasks.map((t) => t.key));
  const preds = new Map<string, string[]>();
  for (const t of tasks) {
    const p: string[] = [];
    for (const d of t.deps ?? []) {
      const g = depGroup(d);
      if (g === null) { if (keys.has(d) && d !== t.key) p.push(d); }
      else for (const m of tasks) if (m.groupKey === g && m.key !== t.key) p.push(m.key);
    }
    preds.set(t.key, p);
  }
  const placed = new Set<string>();
  const out: T[] = [];
  for (let progress = true; out.length < tasks.length && progress;) {
    progress = false;
    for (const t of tasks) {
      if (placed.has(t.key) || !(preds.get(t.key) ?? []).every((k) => placed.has(k))) continue;
      placed.add(t.key);
      out.push(t);
      progress = true;
    }
  }
  return [...out, ...tasks.filter((t) => !placed.has(t.key))];
}

/** A task of an expanded DAG: its key, group, deps and the task whose reducer enqueued it
 *  (null or absent = enqueued with the run's start). */
export interface DagNode { key: string; groupKey?: string | null; deps?: readonly string[]; createdBy?: string | null }

/**
 * The group-closure violations of an expanded DAG (empty = closed). For every barrier B (a
 * task with a group dep) and every task T in one of B's dep groups, T must exist before B can
 * open: T is enqueued with the run's start, or by a task that is guaranteed to have enqueued
 * its follow-ups before B can open — B's creator (the same batch; the queue creates a batch
 * deps-first, groups before their barriers), B's key deps, the members of B's dep groups that
 * are themselves closed, and everything before those (fixpoint). Unknown key deps are
 * violations too.
 */
export function groupClosureViolations(nodes: readonly DagNode[]): string[] {
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const members = new Map<string, DagNode[]>();
  for (const n of nodes) if (n.groupKey) members.set(n.groupKey, [...(members.get(n.groupKey) ?? []), n]);
  const violations: string[] = [];
  for (const n of nodes) {
    for (const d of n.deps ?? []) if (depGroup(d) === null && !byKey.has(d)) violations.push(`${n.key}: unknown dep ${d}`);
    if (n.createdBy && !byKey.has(n.createdBy)) violations.push(`${n.key}: unknown creator ${n.createdBy}`);
  }

  // before(N): the tasks that have enqueued all their follow-ups before N can open.
  const before = new Map<string, Set<string>>(nodes.map((n) => [n.key, new Set<string>()]));
  const absorb = (into: Set<string>, key: string): boolean => {
    const size = into.size;
    into.add(key);
    for (const k of before.get(key) ?? []) into.add(k);
    return into.size !== size;
  };
  let changed = true;
  for (let pass = 0; changed && pass <= nodes.length + 1; pass++) {
    changed = false;
    for (const n of nodes) {
      const set = before.get(n.key) as Set<string>;
      if (n.createdBy && byKey.has(n.createdBy)) changed = absorb(set, n.createdBy) || changed;
      for (const d of n.deps ?? []) {
        const g = depGroup(d);
        if (g === null) {
          if (byKey.has(d)) changed = absorb(set, d) || changed;
          continue;
        }
        for (const m of members.get(g) ?? []) {
          if (m.key !== n.key && (!m.createdBy || set.has(m.createdBy))) changed = absorb(set, m.key) || changed;
        }
      }
    }
  }

  for (const n of nodes) {
    const set = before.get(n.key) as Set<string>;
    if (set.has(n.key)) violations.push(`${n.key}: waits on itself`);
    for (const d of n.deps ?? []) {
      const g = depGroup(d);
      if (g === null) continue;
      for (const m of members.get(g) ?? []) {
        if (m.key === n.key) violations.push(`${n.key}: is a member of its own dep group ${g}`);
        else if (m.createdBy && !set.has(m.createdBy)) violations.push(`${n.key}: group ${g} grows through ${m.key}, created by ${m.createdBy} after the barrier may open`);
      }
    }
  }
  return violations;
}

/** Throws when the DAG breaks group closure (the suites run it on every template shape). */
export function assertGroupClosure(nodes: readonly DagNode[]): void {
  const violations = groupClosureViolations(nodes);
  if (violations.length) throw new Error(`group closure broken:\n${violations.join("\n")}`);
}
