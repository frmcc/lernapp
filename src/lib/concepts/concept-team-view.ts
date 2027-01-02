/**
 * The run views of the Konzept-Lernen team engine (docs/concepts-team.md): what the queue badge,
 * the upload stream, the library's „Im Bau“ row and the admin see of a run — phases from its
 * tasks, counts from the facts, items and answers it wrote, and a code-built message in the UI
 * language. Read-only; a view never carries an item's key, `expected` or text.
 *
 * Phases come from a task's group (GROUP_PHASE), an item check from the author it checks, a
 * task without a group from its role (`ROLE_STATIC[role].phase`); the upload barriers are
 * bookkeeping and show nowhere. A phase is `running` while any of its tasks runs, `queued`
 * while tasks wait (with the park note), `error` when a task failed and nothing is left open,
 * else `done`.
 *
 * Tokens (P6b, real-run finding 5): every run view and lecture build view carries what its calls
 * reported (`concept-team-tokens.ts › runTokensOf`); a lecture's build over its budget says so on
 * its progress, waiting and done lines. A warning only: nothing stops or parks on it. A build
 * run's view also carries what he studies per topic (P9b Should 9,
 * `src/lib/concepts/concept-team-studied.ts › studiedViews`).
 */
import { prisma } from "@/lib/db";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { orderTimeOf } from "@/lib/concepts/concept-lecture-order";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import {
  ROLE_STATIC, TEAM_UPLOAD_PHASES,
  type CodeRole, type ParkReason, type RunKind, type RunStatus, type TaskRole, type TaskStatus, type TeamPhaseKey,
  type TeamPhaseView, type TeamRole, type TeamRunTokens, type TeamRunView, type TeamRunsData, type TeamTaskDebugView,
} from "@/lib/concepts/concept-team-contract";
import { runTextPages, runTokensOf, tierOfTask, withTokenWarning } from "@/lib/concepts/concept-team-tokens";
import { BUILD_KINDS, studiedViews } from "@/lib/concepts/concept-team-studied";
import type { LectureBuildView } from "@/lib/concepts/library-views";
import { GROUP, depGroup } from "@/lib/concepts/concept-team-dag";
import { TEAM_TASK_ERRORS, isCodeRole, taskErrorText } from "@/lib/concepts/concept-team-policy";

type Lang = "german" | "english";
const TERMINAL = new Set<string>(["done", "failed", "cancelled", "skipped"]);
const ACTIVE = new Set<string>(["running", "reducing"]);
const OPEN_RUN: RunStatus[] = ["queued", "running", "parked"];

/* ── phases ── */

const GROUP_PHASE: Record<string, TeamPhaseKey> = {
  [GROUP.read]: "read", [GROUP.build]: "facts", [GROUP.gap]: "facts", [GROUP.verify]: "check", [GROUP.gapverify]: "check",
  [GROUP.quick]: "quick", [GROUP.depth]: "depth", [GROUP.closed]: "closed", [GROUP.holdout]: "author", [GROUP.link]: "link",
  [GROUP.grade]: "grade", [GROUP.audit]: "audit",
};
/** Code steps that show as work; the barriers (`c1`, `c2`) do not. */
const CODE_PHASE: Partial<Record<CodeRole, TeamPhaseKey>> = {
  intake: "read", plan_night: "author", plan_sprint: "author", plan_week: "integrate", assemble_mock: "author", resolve: "check",
};
const PHASE_LABEL: Record<TeamPhaseKey, { de: string; en: string }> = {
  ...(Object.fromEntries(TEAM_UPLOAD_PHASES.map((p) => [p.key, { de: p.de, en: p.en }])) as Record<TeamPhaseKey, { de: string; en: string }>),
  closed: { de: "Auswahlfragen", en: "Choice questions" },
  author: { de: "Fragen schreiben", en: "Writing questions" },
  integrate: { de: "Verbinden", en: "Integrating" },
  grade: { de: "Bewerten", en: "Grading" },
  audit: { de: "Zweitbewertung", en: "Second grading" },
  hall: { de: "Folien erklären", en: "Explaining slides" }, tutor: { de: "Deine Antworten lesen", en: "Reading your answers" }, lead: { de: "Haupttutor", en: "Head tutor" },
};
const PHASE_ORDER: TeamPhaseKey[] = ["read", "facts", "check", "quick", "link", "depth", "closed", "author", "integrate", "grade", "audit", "hall", "tutor", "lead"];

const TASK_VIEW_SELECT = {
  id: true, runId: true, key: true, role: true, tier: true, groupKey: true, status: true, deps: true, depsPending: true, notBefore: true,
  parkReason: true, attempts: true, calls: true, loginEmail: true, model: true, servedModel: true, provider: true, ms: true,
  inputTokens: true, outputTokens: true, warnings: true, error: true, createdAt: true,
} as const;
type TaskRow = {
  id: string; runId: string; key: string; role: string; tier: string | null; groupKey: string | null; status: string; deps: string; depsPending: number;
  notBefore: Date | null; parkReason: string | null; attempts: number; calls: number; loginEmail: string | null; model: string | null;
  servedModel: string | null; provider: string | null; ms: number | null; inputTokens: number | null; outputTokens: number | null;
  warnings: string; error: string | null; createdAt: Date;
};

function jsonList(text: string): string[] {
  try {
    const v = JSON.parse(text) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/** The phase a task shows under (null: bookkeeping). An item check shows under the phase of the
 *  author it checks (first quick questions, deep questions). */
export function phaseOfTask(task: { role: string; groupKey: string | null; deps: string }, byKey: ReadonlyMap<string, { role: string; groupKey: string | null }>): TeamPhaseKey | null {
  if (task.groupKey === GROUP.check) {
    const author = jsonList(task.deps).map((d) => (depGroup(d) === null ? byKey.get(d) : undefined)).find((t) => t && t.groupKey !== GROUP.check);
    return author ? phaseOfTask({ ...author, deps: "[]" }, byKey) ?? "check" : "check";
  }
  if (task.groupKey && GROUP_PHASE[task.groupKey]) return GROUP_PHASE[task.groupKey];
  if (isCodeRole(task.role)) return CODE_PHASE[task.role] ?? null;
  return ROLE_STATIC[task.role as TeamRole]?.phase ?? null;
}

const BERLIN_HM = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const BERLIN_DM = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "numeric" });

/** „wartet auf Kontingent (ab 14:30)“ and its siblings (Appendix A, "building"). */
export function waitingText(reason: ParkReason, until: Date | null, language: string): string {
  const en = language === "english";
  const at = until ? BERLIN_HM.format(until) : null;
  if (reason === "long_park") return en ? "waiting for a free account" : "wartet auf freies Konto";
  if (reason === "credits") return en ? `waiting for credits${at ? ` (from ${at})` : ""}` : `Wartet auf Guthaben${at ? ` (ab ${at})` : ""}`;
  return en ? `waiting for quota${at ? ` (from ${at})` : ""}` : `wartet auf Kontingent${at ? ` (ab ${at})` : ""}`;
}

/** The earliest parked task when nothing runs and nothing is ready now: the run waits. */
export function waitingOf(tasks: readonly Pick<TaskRow, "status" | "depsPending" | "notBefore" | "parkReason">[], now: Date): { reason: ParkReason; until: Date | null } | null {
  if (tasks.some((t) => ACTIVE.has(t.status))) return null;
  if (tasks.some((t) => t.status === "queued" && t.depsPending === 0 && (!t.notBefore || t.notBefore <= now))) return null;
  const parked = tasks.filter((t) => t.status === "parked").sort((a, b) => +(a.notBefore ?? 0) - +(b.notBefore ?? 0));
  const first = parked[0];
  return first ? { reason: (first.parkReason ?? "quota") as ParkReason, until: first.notBefore } : null;
}

function phaseViews(kind: RunKind, runOpen: boolean, tasks: readonly TaskRow[], language: Lang, now: Date): TeamPhaseView[] {
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const groups = new Map<TeamPhaseKey, TaskRow[]>();
  // [owner, 2026-11-05] no „Verknüpfen“ phase while the upload linker is off — unless the run has a link task (an older run)
  if (BUILD_KINDS.has(kind)) for (const p of TEAM_UPLOAD_PHASES) if (p.key !== "link" || CONCEPT_POLICY.linker.on) groups.set(p.key, []);
  for (const t of tasks) {
    const phase = phaseOfTask(t, byKey);
    if (phase) groups.set(phase, [...(groups.get(phase) ?? []), t]);
  }
  const keys = [...groups.keys()].sort((a, b) => PHASE_ORDER.indexOf(a) - PHASE_ORDER.indexOf(b));
  return keys.map((key) => {
    const list = groups.get(key) as TaskRow[];
    const done = list.filter((t) => TERMINAL.has(t.status)).length;
    const open = list.filter((t) => !TERMINAL.has(t.status));
    const failed = list.find((t) => t.status === "failed");
    const wait = waitingOf(list, now);
    let status: TeamPhaseView["status"];
    let note: string | null = null;
    if (list.some((t) => ACTIVE.has(t.status))) status = "running";
    else if (open.length) { status = "queued"; if (wait) note = waitingText(wait.reason, wait.until, language); }
    else if (failed) { status = "error"; note = taskErrorText(failed.error, language); }
    else status = list.length || !runOpen ? "done" : "queued";
    return { key, label: language === "english" ? PHASE_LABEL[key].en : PHASE_LABEL[key].de, status, done, total: list.length, note };
  });
}

/* ── counts ── */

export type TeamRunCounts = TeamRunView["counts"];
const ZERO: TeamRunCounts = { factsVerified: 0, factsDropped: 0, itemsLive: 0, itemsRejected: 0, graded: 0, pending: 0, ungraded: 0 };

/** What the runs wrote, by run id: verified and dropped facts, live and rejected items, and
 *  their answers by grading state. Four grouped reads, whatever the number of runs. */
export async function runCounts(runIds: readonly string[]): Promise<Map<string, TeamRunCounts>> {
  const out = new Map(runIds.map((id) => [id, { ...ZERO }]));
  if (!runIds.length) return out;
  const ids = [...runIds];
  const facts = await prisma.conceptFact.groupBy({ by: ["runId", "status"], where: { runId: { in: ids }, status: { in: ["verified", "dropped"] } }, _count: { _all: true } });
  for (const f of facts) {
    const c = out.get(f.runId ?? "");
    if (c) c[f.status === "verified" ? "factsVerified" : "factsDropped"] += f._count._all;
  }
  const live = await prisma.conceptItem.groupBy({ by: ["runId"], where: { runId: { in: ids }, status: "live" }, _count: { _all: true } });
  for (const i of live) { const c = out.get(i.runId ?? ""); if (c) c.itemsLive += i._count._all; }
  const rejected = await prisma.conceptItem.groupBy({ by: ["runId"], where: { runId: { in: ids }, rejectReason: { not: null } }, _count: { _all: true } });
  for (const i of rejected) { const c = out.get(i.runId ?? ""); if (c) c.itemsRejected += i._count._all; }
  const answers = await prisma.conceptAttempt.groupBy({ by: ["runId", "status"], where: { runId: { in: ids }, status: { in: ["graded", "pending", "ungraded"] } }, _count: { _all: true } });
  for (const a of answers) {
    const c = out.get(a.runId ?? "");
    if (c) c[a.status as "graded" | "pending" | "ungraded"] += a._count._all;
  }
  return out;
}

/** „31 Fakten belegt · 1 Frage bereit“ — a build's done line (and the settle push); over its token
 *  budget it ends „· Ausgabe-Tokens über dem Budget: …“. */
export function buildCountsLine(counts: TeamRunCounts, language: string, tokens?: TeamRunTokens | null): string {
  const f = counts.factsVerified, q = counts.itemsLive, x = (n: number, e: string) => (n === 1 ? "" : e);
  const line = language === "english" ? `${f} fact${x(f, "s")} verified · ${q} question${x(q, "s")} ready`
    : `${f} Fakt${x(f, "en")} belegt · ${q} Frage${x(q, "n")} bereit`;
  return withTokenWarning(line, tokens, language);
}

/* ── messages ── */

const KIND_LABEL: Record<RunKind, { de: string; en: string }> = {
  upload: { de: "Vorlesung", en: "Lecture" }, import: { de: "Nachbauen", en: "Rebuild" }, sheet: { de: "Übungsblatt", en: "Exercise sheet" },
  grade: { de: "Bewertung", en: "Grading" }, mock: { de: "Probeklausur", en: "Mock exam" }, appeal: { de: "Einspruch", en: "Appeal" },
  merge: { de: "Zusammenführen", en: "Merge" }, night: { de: "Nachtlauf", en: "Night run" }, week: { de: "Wochenlauf", en: "Weekly run" },
  reverify: { de: "Nachprüfung", en: "Re-check" }, hall: { de: "Hörsaal", en: "Lecture hall" },
  attach: { de: "Anhang zuordnen", en: "Attachment mapping" },
  sprint: { de: "Sprint-Fragen", en: "Sprint questions" },
};
/** A run kind's label; a stored row of a kind this build does not know shows its raw kind instead of breaking the whole
 *  list. */
const kindLabel = (kind: RunKind, language: Lang): string => {
  const label = (KIND_LABEL as Partial<Record<string, { de: string; en: string }>>)[kind];
  return label ? (language === "english" ? label.en : label.de) : kind;
};

function runLabel(run: { kind: RunKind; label: string; periodKey: string | null }, language: Lang): string {
  if (run.label) return run.label;
  const base = kindLabel(run.kind, language);
  const day = run.kind === "night" && run.periodKey ? /^night:(\d{4}-\d{2}-\d{2})$/.exec(run.periodKey)?.[1] : undefined;
  if (day) return `${base} ${BERLIN_DM.format(new Date(`${day}T12:00:00Z`))}`;
  const week = run.kind === "week" && run.periodKey ? /^week:\d{4}-W(\d{2})$/.exec(run.periodKey)?.[1] : undefined;
  return week ? `${base} ${language === "english" ? "week" : "KW"} ${Number(week)}` : base;
}

interface MessageInput {
  kind: RunKind; status: RunStatus; counts: TeamRunCounts; done: number; total: number;
  waiting: { reason: ParkReason; until: Date | null } | null; failedErrors: string[]; depthFailed: boolean;
  /** The run's tokens: over its budget, the progress, waiting and done lines warn. */
  tokens?: TeamRunTokens | null;
}
/** The one line a run shows, built by code in the UI language (Appendix A copy). A stopped or
 *  failed run's line never carries the token warning (its view's `tokens` still does). */
export function teamRunMessage(m: MessageInput, language: string): string {
  const en = language === "english";
  const c = m.counts;
  const build = m.kind === "upload" || m.kind === "import" || m.kind === "sheet";
  const permanent = m.failedErrors.includes(TEAM_TASK_ERRORS.permanent);
  if (m.status === "cancelled") return en ? "stopped" : "gestoppt";
  if (m.status === "failed") {
    if (permanent) return en ? "File too large for the subscription" : "Datei zu groß für das Abo";
    if (build) return en ? "Build failed — nothing saved." : "Bau fehlgeschlagen — nichts gespeichert.";
    const why = taskErrorText(m.failedErrors[0] ?? null, language);
    return en ? `Failed${why ? `: ${why}` : ""}` : `Fehlgeschlagen${why ? `: ${why}` : ""}`;
  }
  if (m.waiting) return withTokenWarning(waitingText(m.waiting.reason, m.waiting.until, language), m.tokens, language);
  const progress = `${m.done}/${m.total}`;
  if (m.status === "queued" || m.status === "running" || m.status === "parked") {
    switch (m.kind) {
      case "upload": case "import": case "sheet": return withTokenWarning(en ? `Building cards … ${progress}` : `Karten werden gebaut … ${progress}`, m.tokens, language);
      case "grade": case "mock": return en ? `${c.graded} of ${c.graded + c.pending} graded` : `${c.graded} von ${c.graded + c.pending} bewertet`;
      case "appeal": return en ? "Checking your appeal…" : "Einspruch wird geprüft…";
      default: return `${kindLabel(m.kind, language === "english" ? "english" : "german")} … ${progress}`;
    }
  }
  const failed = m.failedErrors.length;
  let line: string;
  if (build) line = buildCountsLine(c, language, m.tokens);
  else if (m.kind === "grade" || m.kind === "mock") line = en ? `${c.graded} graded` : `${c.graded} bewertet`;
  else line = `${kindLabel(m.kind, en ? "english" : "german")} ${en ? "done" : "fertig"}`;
  if (c.ungraded) line += en ? ` · ${c.ungraded} not graded — grade again` : ` · ${c.ungraded} nicht bewertet — erneut bewerten`;
  if (m.status !== "degraded" || !failed) return line;
  if (permanent) return `${line} · ${en ? "File too large for the subscription" : "Datei zu groß für das Abo"}`;
  if (build && m.depthFailed) return `${line} · ${en ? "Deep questions still missing — they'll be added" : "Tiefenfragen fehlen noch — werden nachgeholt"}`;
  return `${line} · ${en ? `${failed} step${failed === 1 ? "" : "s"} failed` : `${failed} Schritt${failed === 1 ? "" : "e"} fehlgeschlagen`}`;
}

/* ── run views ── */

type RunRow = { id: string; userId: string; kind: string; status: string; jobId: string | null; periodKey: string | null; label: string; language: string; createdAt: Date; completedAt: Date | null; summary: string };
const RUN_SELECT = { id: true, userId: true, kind: true, status: true, jobId: true, periodKey: true, label: true, language: true, createdAt: true, completedAt: true, summary: true } as const;

export interface TeamViewOptions { userId?: string; admin?: boolean; language?: Lang; now?: Date }

async function buildRunViews(runs: readonly RunRow[], opts: TeamViewOptions): Promise<TeamRunView[]> {
  if (!runs.length) return [];
  const now = opts.now ?? new Date();
  const ids = runs.map((r) => r.id);
  const tasks = await prisma.conceptTask.findMany({ where: { runId: { in: ids } }, orderBy: { createdAt: "asc" }, select: TASK_VIEW_SELECT });
  const [counts, studied] = await Promise.all([runCounts(ids), studiedViews(runs)]);
  const gradeRuns = runs.filter((r) => r.kind === "grade" || r.kind === "mock").map((r) => r.id);
  const graded = gradeRuns.length
    ? await prisma.conceptAttempt.findMany({ where: { runId: { in: gradeRuns }, status: "graded" }, orderBy: { gradedAt: "asc" }, select: { id: true, runId: true } })
    : [];
  return runs.map((run) => {
    const language: Lang = opts.language ?? (run.language === "english" ? "english" : "german");
    const kind = run.kind as RunKind;
    const status = run.status as RunStatus;
    const own = tasks.filter((t) => t.runId === run.id);
    const shown = own.filter((t) => t.role !== "barrier");
    const byKey = new Map(own.map((t) => [t.key, t]));
    const wait = OPEN_RUN.includes(status) ? waitingOf(own, now) : null;
    const failed = own.filter((t) => t.status === "failed");
    const tokens = runTokensOf(own, { kind, textPages: runTextPages(run.summary) });
    const view: TeamRunView = {
      id: run.id, jobId: run.jobId, kind, status, label: runLabel({ kind, label: run.label, periodKey: run.periodKey }, language),
      createdAt: run.createdAt.toISOString(), completedAt: run.completedAt?.toISOString() ?? null,
      phases: phaseViews(kind, OPEN_RUN.includes(status), own, language, now),
      waiting: wait ? { reason: wait.reason, until: wait.until?.toISOString() ?? null } : null,
      counts: counts.get(run.id) ?? { ...ZERO },
      tokens,
      message: teamRunMessage({
        kind, status, counts: counts.get(run.id) ?? ZERO, done: shown.filter((t) => TERMINAL.has(t.status)).length, total: shown.length,
        waiting: wait, failedErrors: failed.map((t) => t.error ?? ""), depthFailed: failed.some((t) => phaseOfTask(t, byKey) === "depth"), tokens,
      }, language),
    };
    if (kind === "grade" || kind === "mock") view.graded = graded.filter((a) => a.runId === run.id).map((a) => a.id);
    const studiedView = studied.get(run.id);
    if (studiedView) view.studied = studiedView;
    if (opts.admin) view.tasks = own.map((t): TeamTaskDebugView => ({
      key: t.key, role: t.role as TaskRole, status: t.status as TaskStatus, attempts: t.attempts, calls: t.calls,
      login: t.loginEmail, model: t.model, servedModel: t.servedModel,
      provider: t.provider === "abo" || t.provider === "codex" || t.provider === "api" || t.provider === "muse" ? t.provider : null,
      tier: tierOfTask(t), inputTokens: t.inputTokens, outputTokens: t.outputTokens,
      ms: t.ms, warnings: jsonList(t.warnings), error: t.error,
    }));
    return view;
  });
}

/** One run as the queue and the admin see it (null: no such run, or not his). */
export async function teamRunView(runId: string, opts: TeamViewOptions = {}): Promise<TeamRunView | null> {
  const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: RUN_SELECT });
  if (!run || (opts.userId && run.userId !== opts.userId)) return null;
  return (await buildRunViews([run], opts))[0] ?? null;
}

/** His runs, newest first. `live`: the open runs, those finished in the last 10 minutes, and
 *  night and week runs that failed in the last 24 hours; otherwise the newest `limit` (30). */
export async function teamRunsData(userId: string, opts: TeamViewOptions & { live?: boolean; limit?: number } = {}): Promise<TeamRunsData> {
  const now = opts.now ?? new Date();
  const where = opts.live
    ? {
      userId, OR: [
        { status: { in: OPEN_RUN } },
        { completedAt: { gte: new Date(now.getTime() - 10 * 60_000) } },
        { kind: { in: ["night", "week"] }, status: "failed", completedAt: { gte: new Date(now.getTime() - 24 * 3_600_000) } },
      ],
    }
    : { userId };
  const runs = await prisma.conceptRun.findMany({ where, orderBy: { createdAt: "desc" }, take: opts.live ? 50 : opts.limit ?? 30, select: RUN_SELECT });
  return { runs: await buildRunViews(runs, { ...opts, now }) };
}

/* ── the lecture's build ── */

const STAGE_OF: Partial<Record<TeamPhaseKey, LectureBuildView["stages"][number]["key"]>> = {
  read: "read", facts: "build", check: "verify", quick: "quick", link: "link", depth: "deep",
};
const STAGES: LectureBuildView["stages"][number]["key"][] = ["read", "build", "verify", "quick", "link", "deep"];

/** „VL n“: the lecture's upload is the n-th upload of its module (semester + subject) in his order — upload order unless he
 *  moved one (`concept-lecture-order.ts › orderTimeOf`: `orderAt`, else `createdAt`). An upload's place is its earliest
 *  lecture's, so a topic a later join adds to it (no `orderAt` of its own yet) shares its siblings' number. */
export async function lectureNumberOf(lecture: { id: string; userId: string; uploadId: string; semester: number; subjectMain: string; createdAt: Date; orderAt: Date | null }): Promise<number> {
  const rows = await prisma.conceptLecture.findMany({
    where: { userId: lecture.userId, semester: lecture.semester, subjectMain: lecture.subjectMain }, select: { uploadId: true, createdAt: true, orderAt: true },
  });
  const first = new Map<string, number>();
  for (const r of [...rows, lecture]) first.set(r.uploadId, Math.min(first.get(r.uploadId) ?? Infinity, orderTimeOf(r)));
  const mine = first.get(lecture.uploadId) as number;
  return 1 + [...first].filter(([uploadId, t]) => uploadId !== lecture.uploadId && t < mine).length;
}

/**
 * A lecture's build as its library row and queue badge show it: the newest run that builds it
 * (its `buildRunId`, the upload run, or its Nachbauen run), mapped onto the six library stages (five while the linker is off).
 * Null when no team run ever built it (a ladder lecture not yet rebuilt).
 */
export async function lectureBuildView(lectureId: string, opts: { userId?: string; language?: Lang; now?: Date } = {}): Promise<LectureBuildView | null> {
  const now = opts.now ?? new Date();
  const lecture = await prisma.conceptLecture.findUnique({
    where: { id: lectureId },
    select: { id: true, userId: true, uploadId: true, buildRunId: true, title: true, moduleCode: true, semester: true, subjectMain: true, createdAt: true, orderAt: true, language: true },
  });
  if (!lecture || (opts.userId && lecture.userId !== opts.userId)) return null;
  const run = await prisma.conceptRun.findFirst({
    where: {
      userId: lecture.userId,
      OR: [{ id: { in: [lecture.buildRunId ?? lecture.uploadId, lecture.uploadId] } }, { kind: "import", periodKey: `import:${lecture.id}` }],
    },
    orderBy: { createdAt: "desc" }, select: RUN_SELECT,
  });
  if (!run) return null;
  const language: Lang = opts.language ?? (lecture.language === "english" ? "english" : "german");
  const tasks = await prisma.conceptTask.findMany({ where: { runId: run.id }, select: TASK_VIEW_SELECT });
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const shown = tasks.filter((t) => t.role !== "barrier");
  const status = run.status as RunStatus;
  const open = OPEN_RUN.includes(status);
  // [owner, 2026-11-05] the „Verknüpfen“ dot only while the linker is on, or for a run that has a link task (an older run)
  const linked = CONCEPT_POLICY.linker.on || shown.some((t) => phaseOfTask(t, byKey) === "link");
  const stages = STAGES.filter((key) => key !== "link" || linked).map((key) => {
    const list = shown.filter((t) => { const p = phaseOfTask(t, byKey); return p !== null && STAGE_OF[p] === key; });
    let state: LectureBuildView["stages"][number]["state"];
    if (list.some((t) => ACTIVE.has(t.status))) state = "running";
    else if (list.some((t) => !TERMINAL.has(t.status))) state = "pending";
    else if (list.some((t) => t.status === "failed")) state = "degraded";
    else if (list.length && list.every((t) => t.status === "done")) state = "done";
    else if (!list.length) state = open ? "pending" : "skipped";
    else state = list.some((t) => t.status === "done") ? "degraded" : "skipped";
    return { key, state };
  });
  const wait = open ? waitingOf(tasks, now) : null;
  const failedErrors = tasks.filter((t) => t.status === "failed").map((t) => t.error ?? "");
  const done = shown.filter((t) => TERMINAL.has(t.status)).length;
  let state: LectureBuildView["state"];
  if (status === "cancelled") state = "stopped";
  else if (status === "failed") state = "error";
  else if (status === "done") state = "done";
  else if (status === "degraded") state = "degraded";
  else if (tasks.some((t) => ACTIVE.has(t.status))) state = "running";
  else if (wait) state = wait.reason === "long_park" ? "waiting_login" : "waiting_quota";
  else state = run.completedAt || done ? "running" : "queued";
  const itemsLive = await prisma.conceptItem.count({ where: { lectureId: lecture.id, status: "live" } });
  const commitRev = await prisma.conceptCardRevision.count({ where: { concept: { lectureId: lecture.id } } });
  const counts = (await runCounts([run.id])).get(run.id) ?? { ...ZERO };
  const tokens = runTokensOf(tasks, { kind: run.kind as RunKind, textPages: runTextPages(run.summary) });
  const message = state === "done" ? null : state === "degraded" || state === "error" || state === "stopped" || state === "waiting_login" || state === "waiting_quota"
    ? teamRunMessage({ kind: run.kind as RunKind, status, counts, done, total: shown.length, waiting: wait, failedErrors, depthFailed: stages.find((s) => s.key === "deep")?.state === "degraded", tokens }, language)
    : withTokenWarning(language === "english" ? `Building cards … ${done}/${shown.length}` : `Karten werden gebaut … ${done}/${shown.length}`, tokens, language);
  return {
    lectureId: lecture.id, lectureTitle: lecture.title, lectureNo: await lectureNumberOf(lecture),
    moduleCode: lecture.moduleCode || moduleCodeOf(lecture.subjectMain), moduleName: lecture.subjectMain, runId: run.id, state, done, total: shown.length, stages,
    notBefore: wait?.until?.toISOString() ?? null, itemsLive, commitRev, message, tokens,
  };
}
