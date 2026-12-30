/**
 * A Probeklausur's submit, result and late settling (book §5.4.8 „Scoring“, §6.1 runde/[id] submit,
 * §6.5 mock mode, D25; P12): `submitMock` closes the sitting and grades what he answered — code
 * grades signal now, the rest go to the mock's run as grades with 100 % audits of the open answers
 * (`concept-team-dag.ts › mockSubmitTasks`) — `mockResultView` scores it (provisional while answers are
 * still being graded, then settled once), `settleMocks` (the deck's heal) submits a sitting left open
 * past its study day and its countdown and brings every submitted mock's stragglers, signals and score
 * up to date.
 *
 * Mock answers are sealed and never signalled while the Runde is open (`concept-attempts.ts ›
 * recordAttempt`), and a landed LLM grade is not signalled for a mock (`› landGrade` signals practice
 * only): this file signals them, once (`concept-attempt-grade.ts › emitSignal` claims `signalSentAt`);
 * the dials read `climbContext` "mock" — the window consumed, success never grows, a miss lapses,
 * depth unchanged. Per item his latest non-void answer counts; earlier ones are void. Library code
 * only enqueues (D41: the route kicks); CAS on `version` or status, never a `$transaction`; every
 * query scoped by userId; no date writes (the dials own both dates).
 */
// SECTIONS (grep "^// §"): §1 the counted answers · §2 grading what he answered · §3 submit · §4 the result · §5 settling
import type { ConceptAttempt, ConceptMock, ConceptRunde } from "@prisma/client";
import { prisma, readOrParts } from "@/lib/db";
import { berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { emitSignal, languageOf, microType, refuse, voidAttempt, type Refused } from "@/lib/concepts/concept-attempt-grade";
import { targetsOf } from "@/lib/concepts/concept-memory-events";
import { raiseMockRunCap } from "@/lib/concepts/concept-mock-blueprint";
import { mockKey, mockRunLabel, parseBlueprint } from "@/lib/concepts/concept-mocks";
import { EXAM_FORMATS, type ExamFormat } from "@/lib/concepts/concept-profile";
import { TERMINAL_TASK_STATUSES } from "@/lib/concepts/concept-team-contract";
import { gradeKey, mockSubmitTasks, type GradeTarget } from "@/lib/concepts/concept-team-dag";
import { gradingPriority } from "@/lib/concepts/concept-team-periods";
import { enqueueTasks } from "@/lib/concepts/concept-team-queue";
import { ensureRun } from "@/lib/concepts/concept-team-runs";
import { entriesOf, findRunde, updateRunde } from "@/lib/concepts/concept-runde-queue";
import { rundeView } from "@/lib/concepts/concept-runde-store";
import type { ReportPlan } from "@/lib/concepts/concept-session";
import type { MockResultView, RundeView } from "@/lib/concepts/study-views";

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? ((JSON.parse(text) as T) ?? fallback) : fallback; } catch { return fallback; }
};
/** Families whose open answers the deep grader takes (the rest go to the micro-grader); a chain never sits in a mock. */
const DEEP_GRADED: ReadonlySet<string> = new Set(["deep", "integration"]);
const FORMATS: ReadonlySet<string> = new Set<string>(EXAM_FORMATS);
const OPEN = ["pending", "ungraded"];
/** The flags of a report (`concept-session.ts › reportPlan`): „Danke — die Frage zählt nicht und wird geprüft.“ */
const REPORT_FLAGS: ReportPlan["flagKind"][] = ["report", "slide_differs"];

// §1 the counted answers

type Answer = Pick<ConceptAttempt, "id" | "itemId" | "status" | "signalSentAt" | "gradeTaskId" | "gradedAt" | "verdict" | "mastery" | "confidence" | "submittedAt">;
const ANSWER_SELECT = { id: true, itemId: true, status: true, signalSentAt: true, gradeTaskId: true, gradedAt: true, verdict: true, mastery: true, confidence: true, submittedAt: true } as const;

/** His answers of a sitting, oldest first: per item the latest non-void one counts, every earlier
 *  non-void one is superseded; `dropped` = the items whose every answer is void — a report, the deep grader's PROBLEM, a
 *  refuted key, a wrong fact: the question does not count (a superseded answer always leaves a counted one). */
async function answersOf(userId: string, rundeId: string): Promise<{ counted: Map<string, Answer>; superseded: Answer[]; dropped: Set<string> }> {
  const rows = await prisma.conceptAttempt.findMany({ where: { userId, rundeId }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }], select: ANSWER_SELECT });
  const counted = new Map<string, Answer>();
  for (const a of rows) if (a.status !== "void") counted.set(a.itemId, a);
  return { counted, superseded: rows.filter((a) => a.status !== "void" && counted.get(a.itemId)?.id !== a.id), dropped: new Set(rows.filter((a) => !counted.has(a.itemId)).map((a) => a.itemId)) };
}

// §2 grading what he answered

/**
 * The open answers (`pending` without a grade task) → their grades in the mock's run: deep and
 * integration answers `grader_deep` (with their 100 % audit), the rest `grader_micro` typed by family
 * (`concept-attempt-grade.ts › microType`, as in practice: a list `list`, a calculation `calc`);
 * priority `gradingPriority` with role "mock" (days to the mock's exam, a weak unit, Kern, „sicher“).
 * The run: kind "mock", period `mockKey(id)` — `<mockKey>:submit` when that one was stopped or failed
 * (a task enqueued there would land cancelled) — its language, subject and label (SK12-11); its call
 * cap raised to ≥ callCount + 2 × deep + micro + 4 BEFORE the tasks exist (SK12-14); then each answer
 * carries its run, grade task and priority, as `concept-attempt-grade.ts › enqueueGrade` stamps them.
 * Returns the grade tasks enqueued.
 */
async function enqueueMockGrades(userId: string, mock: ConceptMock, open: readonly Answer[], now: Date): Promise<number> {
  if (!open.length) return 0;
  const today = studyDayNumber(now);
  const [items, exam] = await Promise.all([
    prisma.conceptItem.findMany({ where: { userId, id: { in: open.map((a) => a.itemId) } }, select: { id: true, family: true, form: true, conceptId: true, targets: true } }),
    prisma.exam.findFirst({ where: { id: mock.examId, userId }, select: { date: true } }),
  ]);
  const E = exam ? berlinDayNumber(exam.date) : null;
  const examInDays = E !== null && E >= today ? E - today : null;
  const primaries = items.flatMap((i) => { const p = targetsOf(i.targets).primary; return p ? [{ itemId: i.id, ...p }] : []; });
  const [memories, kern] = await Promise.all([
    readOrParts(primaries.map((p) => ({ unitKind: p.kind, unitId: p.id })),
      (OR) => prisma.conceptMemory.findMany({ where: { userId, OR }, select: { unitKind: true, unitId: true, lapses: true, lastCorrect: true } })),
    prisma.concept.findMany({ where: { userId, kern: true, id: { in: items.flatMap((i) => (i.conceptId ? [i.conceptId] : [])) } }, select: { id: true } }),
  ]);
  const kernIds = new Set(kern.map((k) => k.id));
  const targets: GradeTarget[] = [];
  for (const a of open) {
    const item = items.find((i) => i.id === a.itemId);
    if (!item || item.family === "chain") continue;
    const p = primaries.find((x) => x.itemId === item.id);
    const mem = p ? memories.find((m) => m.unitKind === p.kind && m.unitId === p.id) : undefined;
    const priority = gradingPriority({ examInDays, weak: (mem?.lapses ?? 0) >= 2 || mem?.lastCorrect === false, kern: !!item.conceptId && kernIds.has(item.conceptId), confidence: a.confidence, role: "mock" });
    targets.push(DEEP_GRADED.has(item.family) ? { attemptId: a.id, role: "grader_deep", priority } : { attemptId: a.id, role: "grader_micro", priority, type: microType(item) });
  }
  if (!targets.length) return 0;
  const language = await languageOf(userId);
  const key = mockKey(mock.id);
  const own = await prisma.conceptRun.findFirst({ where: { userId, kind: "mock", periodKey: key }, select: { status: true } });
  const periodKey = own?.status === "cancelled" || own?.status === "failed" ? `${key}:submit` : key;
  const { run } = await ensureRun({ userId, kind: "mock", periodKey, subjectMain: mock.subjectMain, language, label: mockRunLabel(mock.subjectMain, language) }, [], now);
  const deep = targets.filter((x) => x.role === "grader_deep").length;
  await raiseMockRunCap(run.id, 2 * deep + (targets.length - deep));
  await enqueueTasks(run, mockSubmitTasks(targets), now);
  for (const x of targets) {
    const task = await prisma.conceptTask.findUnique({ where: { runId_key: { runId: run.id, key: gradeKey(x.attemptId) } }, select: { id: true } });
    await prisma.conceptAttempt.updateMany({ where: { userId, id: x.attemptId }, data: { runId: run.id, gradeTaskId: task?.id ?? null, priority: x.priority } });
  }
  return targets.length;
}

/**
 * The idempotent steps of a submitted sitting (SK12-08), safe to run again and again: superseded
 * answers void (`voidAttempt`: a signalled one revised, a waiting grade cancelled), counted graded
 * answers not yet signalled → `emitSignal`, counted pending answers without a grade task → their
 * grades (`enqueueMockGrades`), then the mock running → submitted (`submittedAt`, CAS on its status).
 */
async function sittingSteps(userId: string, runde: ConceptRunde, mock: ConceptMock, now: Date): Promise<{ voided: number; signalled: number; enqueued: number }> {
  const { counted, superseded } = await answersOf(userId, runde.id);
  for (const a of superseded) await voidAttempt(userId, a, now);
  let signalled = 0;
  for (const a of counted.values()) if (a.status === "graded" && !a.signalSentAt && (await emitSignal(userId, a.id))?.applied) signalled++;
  const enqueued = await enqueueMockGrades(userId, mock, [...counted.values()].filter((a) => a.status === "pending" && !a.gradeTaskId), now);
  await prisma.conceptMock.updateMany({ where: { id: mock.id, userId, status: "running" }, data: { status: "submitted", submittedAt: now, version: { increment: 1 } } });
  return { voided: superseded.length, signalled, enqueued };
}

// §3 submit

export interface SubmitResult { ok: true; view: RundeView; enqueued: boolean }
type Steps = Awaited<ReturnType<typeof sittingSteps>>;

/** The sitting closed (open → submitted by CAS, FIRST) and its steps run; the refusals of `submitMock`. */
async function submitSitting(userId: string, rundeId: string, now: Date): Promise<{ ok: true; runde: ConceptRunde; steps: Steps } | Refused> {
  const found = await findRunde(userId, rundeId);
  if (!found) return refuse(404, "runde");
  if (found.mode !== "mock") return refuse(409, "mode");
  if (found.status !== "open" && found.status !== "submitted") return refuse(409, "state");
  const mock = found.mockId ? await prisma.conceptMock.findFirst({ where: { id: found.mockId, userId } }) : null;
  if (!mock) return refuse(404, "runde");
  const runde = found.status === "open" ? await updateRunde(userId, rundeId, (r) => (r.status === "open" ? { status: "submitted", endedAt: now } : null)) : found;
  if (!runde || runde.status !== "submitted") return refuse(409, "state");
  return { ok: true, runde, steps: await sittingSteps(userId, runde, mock, now) };
}

/**
 * POST /api/concepts/runde/[id] {action:"submit"} („Abgeben“, book §6.1): the sitting's Runde open →
 * `submitted` FIRST (`concept-runde-queue.ts › updateRunde`; `recordAttempt` refuses every later
 * answer, and the answers unseal), then the idempotent steps (`sittingSteps`). A submit of a submitted
 * sitting runs the steps again. → the Runde as he now sees it, with its result (`mockResultView`:
 * provisional while grades are open, settled once none is), and whether a grade was enqueued (the
 * route kicks the drain then). 404 "runde" (foreign, unknown, its mock gone), 409 "mode" (a study
 * Runde), 409 "state" (done or abandoned).
 */
export async function submitMock(userId: string, rundeId: string, now: Date = new Date()): Promise<SubmitResult | Refused> {
  const res = await submitSitting(userId, rundeId, now);
  if (!res.ok) return res;
  const view = await rundeView(userId, res.runde, now);
  return { ok: true, view: { ...view, mockResult: await mockResultView(userId, rundeId, now) }, enqueued: res.steps.enqueued > 0 };
}

// §4 the result

/** One scored slot of a sitting: its format, points, item and unit. */
type ScoredSlot = { format: ExamFormat; points: number; itemId: string; unitKind: string; unitId: string };

/** The slots a sitting is scored by: the blueprint it was sat with (each slot's item, else the
 *  item at its place in `itemIds`); without a readable one, the Runde's items at equal points, each
 *  in its item's exam format (a single choice when it has none). */
async function scoredSlots(userId: string, mock: ConceptMock, runde: ConceptRunde): Promise<ScoredSlot[]> {
  const bp = parseBlueprint(mock.blueprint);
  const ids = json<unknown[]>(mock.itemIds, []);
  if (bp?.slots.length) {
    return bp.slots.flatMap((s, i) => { const itemId = s.itemId ?? (typeof ids[i] === "string" ? ids[i] as string : null); return itemId ? [{ format: s.format, points: s.points, itemId, unitKind: s.unitKind, unitId: s.unitId }] : []; });
  }
  const entries = entriesOf(runde);
  const formats = new Map((await prisma.conceptItem.findMany({ where: { userId, id: { in: entries.map((e) => e.itemId) } }, select: { id: true, examFormat: true } }))
    .map((i) => [i.id, i.examFormat && FORMATS.has(i.examFormat) ? i.examFormat as ExamFormat : "sc" as ExamFormat]));
  return entries.map((e) => ({ format: formats.get(e.itemId) ?? "sc", points: 100 / Math.max(1, entries.length), itemId: e.itemId, unitKind: e.unitKind ?? "", unitId: e.unitId ?? "" }));
}

/** The share of a slot's points a graded answer earns: a single choice 1 or 0; a statement, a cue, a
 *  list, a procedure 1 when correct, ½ when partial; a deep answer its mastery / 100 (without one:
 *  pass 1, fail 0). */
export function mockCredit(family: string, a: Pick<ConceptAttempt, "verdict" | "mastery">): number {
  if (family === "single_choice") return a.verdict === "correct" ? 1 : 0;
  if (DEEP_GRADED.has(family) || family === "chain") return typeof a.mastery === "number" ? Math.min(1, Math.max(0, a.mastery / 100)) : a.verdict === "pass" ? 1 : 0;
  return a.verdict === "correct" ? 1 : a.verdict === "partial" ? 0.5 : 0;
}

interface Scored { view: MockResultView; lastGradedAt: Date | null }

/**
 * The sitting's result (SK12-15): each slot's counted answer — unanswered 0, graded its credit
 * (`mockCredit`), pending or ungraded open (`openPending`, provisional while > 0, counted 0 meanwhile);
 * score = round(Σ points × credit) of 100; per format the share of its points earned (null while one
 * of its answers is open); weak = the concepts of the decided slots below half credit, weakest first;
 * his forecast as he gave it. A slot whose question does not count — its answers all void (`answersOf ›
 * dropped`) or reported during the sitting („Melden & überspringen“) — is left out of all three, the
 * score renormalised over the rest.
 */
async function scoreSitting(userId: string, mock: ConceptMock, runde: ConceptRunde): Promise<Scored> {
  const slots = await scoredSlots(userId, mock, runde);
  const [{ counted, dropped }, items, units, flags] = await Promise.all([
    answersOf(userId, runde.id),
    prisma.conceptItem.findMany({ where: { userId, id: { in: slots.map((s) => s.itemId) } }, select: { id: true, family: true, conceptId: true } }),
    readOrParts(slots.filter((s) => s.unitId).map((s) => ({ unitKind: s.unitKind, unitId: s.unitId })),   // one term per slot: a long sitting passes Turso's depth
      (OR) => prisma.conceptMemory.findMany({ where: { userId, OR }, select: { unitKind: true, unitId: true, conceptId: true } })),
    prisma.conceptItemFlag.findMany({ where: { userId, itemId: { in: slots.map((s) => s.itemId) }, kind: { in: REPORT_FLAGS },
      createdAt: { gte: runde.startedAt, ...(runde.endedAt ? { lte: runde.endedAt } : {}) } }, select: { itemId: true } }),
  ]);
  const family = new Map(items.map((i) => [i.id, i.family]));
  const reported = new Set(flags.map((f) => f.itemId));
  let earned = 0, openPending = 0, total = 0, uncounted = 0;
  let lastGradedAt: Date | null = null;
  const perFormat = new Map<ExamFormat, { total: number; earned: number; open: boolean }>();
  const weak: { conceptId: string; credit: number; order: number }[] = [];
  for (const [order, s] of slots.entries()) {
    total += s.points;
    if (dropped.has(s.itemId) || reported.has(s.itemId)) { uncounted += s.points; continue; }
    const a = counted.get(s.itemId);
    const open = !!a && OPEN.includes(a.status);
    const credit = a?.status === "graded" ? mockCredit(family.get(s.itemId) ?? "", a) : 0;
    if (open) openPending++;
    if (a?.status === "graded" && a.gradedAt && (!lastGradedAt || a.gradedAt > lastGradedAt)) lastGradedAt = a.gradedAt;
    earned += s.points * credit;
    const f = perFormat.get(s.format) ?? { total: 0, earned: 0, open: false };
    perFormat.set(s.format, { total: f.total + s.points, earned: f.earned + s.points * credit, open: f.open || open });
    const conceptId = units.find((u) => u.unitKind === s.unitKind && u.unitId === s.unitId)?.conceptId ?? items.find((i) => i.id === s.itemId)?.conceptId ?? null;
    if (!open && credit < 0.5 && conceptId) weak.push({ conceptId, credit, order });
  }
  weak.sort((x, y) => x.credit - y.credit || x.order - y.order);
  const weakIds = [...new Set(weak.map((w) => w.conceptId))];
  const names = new Map((await prisma.concept.findMany({ where: { userId, id: { in: weakIds } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]));
  return {
    lastGradedAt,
    view: {
      provisional: openPending > 0, openPending, score: Math.round(uncounted > 0 ? (total > uncounted ? (earned * total) / (total - uncounted) : 0) : earned), predicted: mock.predictedScore ?? runde.predicted ?? 0,
      byFormat: EXAM_FORMATS.filter((f) => perFormat.has(f)).map((f) => {
        const x = perFormat.get(f) as { total: number; earned: number; open: boolean };
        return { format: f, pct: x.open || x.total <= 0 ? null : Math.round((100 * x.earned) / x.total) };
      }),
      weak: weakIds.flatMap((id) => (names.has(id) ? [{ conceptId: id, name: names.get(id) as string }] : [])),
    },
  };
}

/**
 * Settles a scored sitting by CAS (SK12-15): with no answer open, a submitted mock → `graded` with its
 * score; a graded one is re-scored when an answer it counts was graded after it (a regrade, a late
 * straggler) or its score no longer matches (an appeal moved a grade). True when it wrote.
 */
async function settleScore(userId: string, mock: ConceptMock, s: Scored, now: Date): Promise<boolean> {
  if (s.view.openPending > 0) return false;
  if (mock.status === "submitted") {
    const cas = await prisma.conceptMock.updateMany({ where: { id: mock.id, userId, status: "submitted" }, data: { status: "graded", score: s.view.score, gradedAt: now, version: { increment: 1 } } });
    return cas.count > 0;
  }
  const later = !!s.lastGradedAt && (!mock.gradedAt || s.lastGradedAt > mock.gradedAt);
  if (mock.status !== "graded" || (!later && mock.score === s.view.score)) return false;
  const cas = await prisma.conceptMock.updateMany({ where: { id: mock.id, userId, status: "graded", version: mock.version }, data: { score: s.view.score, gradedAt: now, version: { increment: 1 } } });
  return cas.count > 0;
}

/**
 * GET /api/concepts/runde/[id] (a mock sitting) and the submit: the sitting's `MockResultView`, settled
 * as it is read (`settleScore`). Null before the submit, and for a study Runde or one not his.
 */
export async function mockResultView(userId: string, rundeId: string, now: Date = new Date()): Promise<MockResultView | null> {
  const runde = await prisma.conceptRunde.findFirst({ where: { id: rundeId, userId, mode: "mock" } });
  if (!runde || runde.status !== "submitted" || !runde.mockId) return null;
  const mock = await prisma.conceptMock.findFirst({ where: { id: runde.mockId, userId } });
  if (!mock) return null;
  const scored = await scoreSitting(userId, mock, runde);
  await settleScore(userId, mock, scored, now);
  return scored.view;
}

// §5 settling

export interface SettleResult { submitted: number; voided: number; signalled: number; enqueued: number; settled: number }
/** How long past its countdown (`endsAt`) a sitting of an earlier study day stays open: the timer never force-submits
 *  (book §6.5), so one started before 04:00 is still his to finish after the study day turns (P12-COR-03). */
export const SETTLE_GRACE_MS = 60 * 60_000;

/**
 * A counted answer `pending` with a grade task that ended and no other open (`gr:<attemptId>`, its regrades and retries, as
 * `concept-attempt-finish.ts › gradeOrphaned` counts them): the tap of „erneut bewerten“ that flipped it failed before its
 * enqueue (`concept-attempts.ts › regradeAttempt`), and a re-tap on a mock's answer enqueues nothing. Nothing would ever grade
 * it, no button shows for `pending`, and the result stays „vorläufig“: back to `ungraded`, the button returns on the next load.
 * Nothing regrades on its own (bug sweep #41). A regrade racing this sweep costs at most one wasted call and leaves the button.
 */
async function ungradeStranded(userId: string, counted: ReadonlyMap<string, Answer>): Promise<void> {
  const waiting = [...counted.values()].filter((a) => a.status === "pending" && a.gradeTaskId);
  if (!waiting.length) return;
  const open = await prisma.conceptTask.findMany({ where: { userId, key: { startsWith: "gr:" }, status: { notIn: [...TERMINAL_TASK_STATUSES] } }, select: { key: true } });
  const stranded = waiting.filter((a) => !open.some((t) => t.key.startsWith(gradeKey(a.id)))).map((a) => a.id);
  if (stranded.length) await prisma.conceptAttempt.updateMany({ where: { userId, id: { in: stranded }, status: "pending" }, data: { status: "ungraded" } });
}

/**
 * The deck's heal (engine "team", before the day plan): a sitting still open from an earlier study day
 * and past its countdown by `SETTLE_GRACE_MS` (or without one) is submitted (he left it; what he
 * answered counts); every submitted sitting gets its stragglers —
 * a counted answer pending without a grade task (one recorded while the submit read) enqueued, a
 * superseded one void — its landed grades signalled (SK12-02: `landGrade` signals practice only), its
 * mock out of `running`, its stranded regrades `ungraded` again (`ungradeStranded`), and its score settled or re-scored.
 * Reads one row set when nothing waits. Counts: sittings submitted, answers voided, signalled and sent to grading, mocks settled.
 */
export async function settleMocks(userId: string, now: Date = new Date()): Promise<SettleResult> {
  const out: SettleResult = { submitted: 0, voided: 0, signalled: 0, enqueued: 0, settled: 0 };
  const add = (x: Steps) => { out.voided += x.voided; out.signalled += x.signalled; out.enqueued += x.enqueued; };
  const runden = await prisma.conceptRunde.findMany({
    where: { userId, mode: "mock", OR: [{ status: "open", studyDay: { lt: studyDayNumber(now) }, OR: [{ endsAt: null }, { endsAt: { lt: new Date(now.getTime() - SETTLE_GRACE_MS) } }] },
      { status: "submitted" }] }, orderBy: [{ startedAt: "asc" }, { id: "asc" }],
  });
  for (const r of runden) {
    let waits = r.status === "open";
    if (waits) {
      const res = await submitSitting(userId, r.id, now);
      if (!res.ok) continue;
      out.submitted++;
      add(res.steps);
    }
    const before = r.mockId ? await prisma.conceptMock.findFirst({ where: { id: r.mockId, userId } }) : null;
    if (!before) continue;
    const { counted, superseded } = await answersOf(userId, r.id);
    await ungradeStranded(userId, counted);
    if (!waits && (before.status === "running" || superseded.length > 0
      || [...counted.values()].some((a) => (a.status === "graded" && !a.signalSentAt) || (a.status === "pending" && !a.gradeTaskId)))) {
      waits = true;
      add(await sittingSteps(userId, r, before, now));
    }
    const mock = waits ? await prisma.conceptMock.findFirst({ where: { id: before.id, userId } }) : before;
    if (!mock || [...counted.values()].some((a) => OPEN.includes(a.status))) continue;
    const gradedAt = mock.gradedAt;
    const later = [...counted.values()].some((a) => a.status === "graded" && !!a.gradedAt && (!gradedAt || a.gradedAt > gradedAt));
    if (mock.status === "submitted" || (mock.status === "graded" && (later || waits))) {
      if (await settleScore(userId, mock, await scoreSitting(userId, mock, r), now)) out.settled++;
    }
  }
  return out;
}
