/**
 * The server-side types of the Konzept-Lernen team engine (docs/concepts-team.md): a task to
 * enqueue and a task/run as stored, the drainer's clock seam, a model call and its served
 * model, and the two halves of a role — the prompt-shaped IO (compose + parse, in the quiz and
 * grading domains) and the code reducer (in the team domain) — joined per role by the team
 * domain's registry (TEAM_ROLE_MODULES).
 *
 * Types only, and never imported by client code. The shared home of src/lib/concepts (queue,
 * DAG), quiz and grading (role IO) and team (drainer, reducers), so none of them imports another
 * domain for a type. Inputs carry refs only, never prompt text.
 */
import type { CodeRole, ModelTier, RunKind, RunStatus, TaskRole, TaskStatus, TeamRole } from "@/lib/concepts/concept-team-contract";
import type { ConceptMeterLabel } from "@/lib/concepts/concept-contract";

/* ── queue rows ───────────────────────────────────────────────────────────────────────── */

/** A task to enqueue. Re-enqueueing an existing key is a no-op (P2002 = already there). */
export interface NewTask<I = Record<string, unknown>> {
  /** Deterministic inside the run, derived from content, never from a counter. */
  key: string;
  role: TaskRole; tier?: ModelTier; groupKey?: string;
  /** Task keys and "group:<name>". */
  deps?: string[];
  onDepFail?: "skip" | "run"; priorityClass: number; priority?: number;
  /** Refs only, never prompt text. */
  input: I;
  notBefore?: Date; maxAttempts?: number;
}

/** A ConceptTask row as the drainer and the reducers read it. */
export interface TaskRecord<I = Record<string, unknown>> {
  id: string; runId: string; userId: string; key: string; role: TaskRole; tier: ModelTier | null;
  groupKey: string | null; priorityClass: number; priority: number; status: TaskStatus;
  deps: string[]; attempts: number; maxAttempts: number; calls: number; parkCount: number;
  input: I; output: string | null; parsed: unknown | null; reducedAt: Date | null;
  laneId: string | null; avoidLoginId: string | null; servedModel: string | null; notBefore: Date | null; leadTaskId: string | null;
  /** [P9h6, run-13 S7] The error the row keeps (a retry's provider message, `concept-team-queue.ts › requeueTask`), as
   *  the claim read it: the executor's shell note and no-reply refund read it (`src/lib/team/team-exec.ts ›
   *  runModelTask`). Absent where a record is built by hand. */
  error?: string | null;
}

/** A ConceptRun row. The module code is joined through the lecture (D37). */
export interface RunRecord {
  id: string; userId: string; kind: RunKind; status: RunStatus; jobId: string | null; periodKey: string | null;
  language: "german" | "english"; subjectMain: string | null;
  priorityClass: number; callCap: number; callCount: number; input: Record<string, unknown>;
}

/** Every timer of the drainer (lease, heartbeat, park ladders, the slice launch rule) goes
 *  through this seam; suites pass a manual clock and never wait on wall-clock time. */
export interface TeamClock { now(): number; sleep(ms: number): Promise<void>; setInterval(fn: () => void, ms: number): unknown; clearInterval(handle: unknown): void }

/* ── one model call ───────────────────────────────────────────────────────────────────── */

/** What actually served a call (from the dispatcher's onServed): copied to the task, and by
 *  the reducers to items and attempts. */
export interface ServedCall { step: string; requested: string; served: string; provider: "abo" | "api" | "muse"; login?: string; inputTokens?: number; outputTokens?: number }
export type TeamPart = { text: string } | { inlineData: { data: string; mimeType: string } };
export interface TeamRequest { contents: { role: "user"; parts: TeamPart[] }[]; config: { systemInstruction: string } }
/** `keyMap`: the call-local keys the prompt shows (F1…, Q1…) → row ids, saved on the task so
 *  its reducer resolves the reply's keys through it. */
export interface ComposedCall { request: TeamRequest; promptHash: string; keyMap?: Record<string, string> }

/** What a composer may read besides the task: the run, the cut PDFs and page texts. */
export interface ComposeContext {
  userId: string; language: "german" | "english"; now: Date; run: RunRecord;
  /** Cut PDFs via buildPagesPdf. */
  pdf(sourceId: string, pages?: readonly number[]): Promise<Buffer>;
  pageTexts(sourceId: string, pages: readonly number[]): Promise<Map<number, { text: string; tableText: string }>>;
  /** The second call after a total parse miss: append concept_team_retry ("all"). */
  formatReminder: boolean;
  /** A ":r1" targeted retry: append concept_team_retry with these keys. */
  onlyKeys: string[] | null;
  /** grader_micro lead task: the sibling tasks joined into this call. */
  coalesced: TaskRecord[] | null;
}
/** A parse never falls back to raw text: `ok` when ≥ 1 usable block. */
export interface ParseResult<P> { ok: boolean; value: P; missingKeys: string[]; truncated: boolean; warnings: string[] }
/** `pause`: the executor's turn of the event loop for a long pure pass (`src/lib/team/team-pace.ts › paced`); a suite's context has none. */
export interface ReduceContext { userId: string; language: "german" | "english"; now: Date; run: RunRecord; served: ServedCall | null; taskId: string; warn(message: string): void; pause?(): Promise<void> }
/** `commits`: rows written per kind (facts, items, …), for the run view and the debug log. */
export interface ReduceOutcome { status: "done" | "degraded"; followUps: NewTask[]; warnings: string[]; commits?: Record<string, number> }

/* ── the two halves of a role ─────────────────────────────────────────────────────────── */

/** The prompt-shaped half of a role: lives in the quiz domain's team IO files or the grading
 *  domain's team grade IO (only they may read prompts, FE2). */
export interface TeamRoleIO<I = Record<string, unknown>, P = unknown> {
  compose(ctx: ComposeContext, task: TaskRecord<I>): Promise<ComposedCall>;
  /** Pure; never falls back to raw text. */
  parse(raw: string, task: TaskRecord<I>): ParseResult<P>;
  /** One targeted follow-up "<key>:r1" for the missing keys (never ":r2"). */
  narrow?(task: TaskRecord<I>, missingKeys: string[]): NewTask<I> | null;
  /** grader_micro: each sibling's share of the coalesced reply, by task id. */
  splitCoalesced?(parsed: P, lead: TaskRecord<I>, siblings: TaskRecord<I>[]): Map<string, P>;
}
/** The code half: lives in the team domain's reducer files. */
export interface TeamRoleReducer<I = Record<string, unknown>, P = unknown> {
  /** Default task.tier ?? ROLE_STATIC[role].tier. */
  tierFor?(task: TaskRecord<I>): ModelTier;
  /** Idempotent, row by row, no $transaction (D43, root rule 5). */
  reduce(ctx: ReduceContext, task: TaskRecord<I>, parsed: P): Promise<ReduceOutcome>;
  /** onFail "degrade": what a finally failed task leaves behind. */
  onFailed?(ctx: ReduceContext, task: TaskRecord<I>): Promise<ReduceOutcome>;
}
export type TeamRoleModule<I = Record<string, unknown>, P = unknown> = { role: TeamRole } & TeamRoleIO<I, P> & TeamRoleReducer<I, P>;
export interface CodeTaskModule<I = Record<string, unknown>> { role: CodeRole; run(ctx: ReduceContext, task: TaskRecord<I>): Promise<ReduceOutcome> }
/** Joined per role by the team domain's registry (TEAM_ROLE_MODULES). Input and parse types
 *  are erased to `unknown`: the methods are declared as methods, so a module typed with its own
 *  input and parse shapes is assignable, and the drainer hands it a stored task as is. */
export type TeamRoleRegistry = { [R in TeamRole]: TeamRoleModule<unknown, unknown> } & { [C in CodeRole]: CodeTaskModule<unknown> };

/** One model call as the drainer makes it (suites inject a TeamGenerate instead). `flashFloor`:
 *  the lowest Abo flash base it may serve (`src/lib/team/team-models.ts › TEAM_ABO_FLASH_FLOOR`,
 *  the dispatcher's opt-in option of that name). */
export interface TeamCall {
  model: string; request: TeamRequest; stepLabel: ConceptMeterLabel; userId: string; language: string;
  loginId: string | null; timeoutMin: number; avoidLoginId: string | null; flashFloor?: `gemini-${number}-flash` | null;
  throwIfCancelled: () => Promise<void>; onSpend: (credits: number) => void; progress: (message: string) => void;
}
export interface TeamReply { text: string; served: ServedCall | null }
export type TeamGenerate = (call: TeamCall) => Promise<TeamReply>;

/* ── an Übungsblatt run (P14) ─────────────────────────────────────────────────────────── */

/** The `author_procedure` task's input, as `src/lib/concepts/concept-team-dag.ts › sheetStart` enqueues it
 *  (`src/lib/quiz/concept-team-sheet.ts › runTeamSheet`) and `src/lib/quiz/team-procedure-io.ts ›
 *  procedureIO` composes it: the upload's two ConceptSource rows (kind sheet and solution), the module,
 *  the known procedures the author may map tasks onto (the module's unmerged cardKind "Procedure"
 *  concepts, any lane) and its LIMIT (null: `CONCEPT_POLICY.procedure.sheetTasks`). */
export interface ProcedureAuthorInput { sheetSourceId: string; solutionSourceId: string; moduleCode: string; procedureIds: string[]; limit: number | null }
/** Why a TASK of the reply built no item (`src/lib/concepts/concept-procedure.ts › checkProcedureTask`):
 *  no known procedure, no step or final with a number, an anchor not on its cited page, a number not
 *  printed as cited, a statement not the sheet's, past LIMIT. */
export type SheetSkipReason = "no_procedure" | "steps" | "anchor" | "number" | "statement" | "limit";
/** `ConceptRun.summary` key `sheet`: written by the procedure reducer (`src/lib/team/team-procedure-reducers.ts ›
 *  procedureReducer`; `failed` alone by its onFailed when no summary exists), read by the sheet stream
 *  (`src/lib/concepts/concept-sheet-store.ts › sheetSummaryOf`). `tasks` the reply's TASK blocks, `taken` those that built
 *  or kept items, `items` the items created, `kept` those already there (the same sheet again), `units`
 *  the procedure units they serve, `firstDue` the ISO instant of those units' earliest `nextReviewDate`,
 *  `skipped` every other TASK with its reason, `none` the NONE block's REASON. */
export interface SheetRunSummary {
  tasks: number; taken: number; items: number; kept: number; units: number; firstDue: string | null;
  skipped: { task: string; label: string; reason: SheetSkipReason }[]; none: string | null; failed?: true;
}

/* ── a Hörsaal memo (2026-10-19) ──────────────────────────────────────────────────────── */

/** A `hall_memo` task's input (`src/lib/concepts/concept-team-dag.ts › hallStart`): the deck and the one page it explains. */
export interface HallMemoInput { deckId: string; page: number }

/** A `brief_design` task's input (`src/lib/concepts/concept-team-dag.ts › briefStart`): the brief's ConceptNotebook row. */
export interface BriefDesignInput { briefId: string }

/* ── merges and the week (P15) ────────────────────────────────────────────────────────── */

/** [P15] A reviser task (concept-team-dag.ts › mergeStart; a merge over MERGE_FACTS_MAX facts splits NEW into two parts). */
export interface ReviserTaskInput { edgeId: string; part?: 1 | 2; parts?: 1 | 2 }
/** [P15] The week run's start (concept-team-dag.ts › weekStart). */
export interface PlanWeekInput { week: string }
/** [P15] One module's weekly integration author (plan_week enqueues it; never holdout, K-I1). saturday and keepUntil are study day numbers. */
export interface IntegratorTaskInput { moduleCode: string; semester: number; subjectMain: string; week: string; saturday: number; keepUntil: number; want: number; openFormat: boolean }

/* ── nothing to write (2026-11-28) ────────────────────────────────────────────────────── */

/**
 * A composer found nothing left to ask: its facts are gone, or every form it may write is marked unsuitable. No call is
 * made. The executor fails the task at once (`concept-team-policy.ts › classifyFailure`: permanent — asking again would
 * find the same nothing), gives the booked call back to the run's cap, and the item roles run no `:pro` re-run
 * (`src/lib/team/team-item-reducers.ts › onceOnPro`). Before, such a task failed three times and once more on „pro“: the
 * owner's nights ended degraded on 16 of them for weeks (`src/lib/team/team-item-standin.ts › serveOpenCores`).
 */
export class NothingToWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NothingToWriteError";
  }
}
