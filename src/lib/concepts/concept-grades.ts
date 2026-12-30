/**
 * Konzept-Lernen grading on the database, part 1 (docs/concepts.md §5, §6; design §3.3–3.8,
 * §4.3): the claim before the grader call and the grading date writer `applyCycleOutcome`,
 * which commit A (`src/lib/concepts/concept-commit.ts › commitGrades`) and reconcile
 * (`src/lib/concepts/concept-sweeps.ts › reconcileStuckCycles`) share.
 *
 * Root rules 4 and 5: `applyCycleOutcome` writes ladderDueDate (the decided gap,
 * load-levelled) and nextReviewDate (the exam layer) together, by one compare-and-set per
 * concept on version with at most two re-read retries, never inside `$transaction`. It is
 * idempotent: it applies only while concept.cycle === the question's cycle; a lost CAS whose
 * fresh row moved on returns the outcome read back from the row. A cycle is decided only when
 * every slot's latest rev is graded, so a void question (the grader's PROBLEM) never counts
 * and never costs a lapse. Every query is scoped by userId. No prompt text, no model call.
 */
import { prisma } from "@/lib/db";
import { parseCard, type ConceptCard, type Stufe } from "@/lib/concepts/concept-card";
import { MAX_BATCH_QUESTIONS, type ConceptOutcome, type ConceptQuestionKind } from "@/lib/concepts/concept-contract";
import { berlinDateOfDay, berlinDayNumber, studyTomorrow } from "@/lib/concepts/concept-days";
import { consumeExamPulls, examDayFor } from "@/lib/concepts/concept-exam";
import { balanceDay, decideOutcome, type ConceptPhase, type LadderOutcome, type OutcomeDecision, type Rank } from "@/lib/concepts/concept-ladder";
import { CAS_ATTEMPTS, EXAM_SELECT, examFieldsOf, movePulls, placementColumns, planningFor, type Planning } from "@/lib/concepts/concept-schedule";
import { currentCycleRows, cycleComplete, slotStates } from "@/lib/concepts/concept-slots";

const stufe = (n: number): Stufe => Math.min(5, Math.max(1, Math.round(n))) as Stufe;
/** JSON string array (alsoTests, expected); anything else reads as empty. */
export function stringList(json: string): string[] {
  try {
    const raw = JSON.parse(json) as unknown;
    return Array.isArray(raw) ? raw.map(String).filter(Boolean) : [];
  } catch {
    return json.trim() ? [json.trim()] : [];
  }
}

/* ── Claim ────────────────────────────────────────────────────────────────────────────────── */

export interface ClaimedLecture {
  id: string;
  title: string;
  summary: string;
  notation: string;
  /** The material's (and the card's) language. */
  language: string;
  subjectMain: string;
  semester: number;
}

export interface ClaimedConcept {
  id: string;
  handle: string;
  name: string;
  rank: Rank;
  level: Stufe;
  phase: ConceptPhase;
  maintenance: number;
  lapseCount: number;
  cycle: number;
  cycleSize: number;
  card: ConceptCard;
  lectureId: string;
  subjectMain: string;
  semester: number;
}

/** One claimed question with everything the grader needs (EXPECTED included: server only). */
export interface ClaimedQuestion {
  id: string;
  conceptId: string;
  lectureId: string;
  cycle: number;
  slot: number;
  rev: number;
  level: Stufe;
  kind: ConceptQuestionKind;
  operation: string | null;
  angle: string | null;
  text: string;
  expected: string[];
  concept: ClaimedConcept;
  /** The ride-along (ALSO) concepts the writer put into the question, as short cards. */
  also: { id: string; handle: string; name: string; card: ConceptCard }[];
}

export interface ClaimResult {
  /** In the order of the request (the grader's Q1…Qn). */
  questions: ClaimedQuestion[];
  /** One per lecture of the claimed questions, in first-use order. */
  lectures: ClaimedLecture[];
}

const KINDS: readonly ConceptQuestionKind[] = ["first", "normal", "relearn", "maintenance"];

/**
 * Step 1 of a graded batch: keeps only the user's OPEN questions of the concept's CURRENT
 * cycle whose concept is tracked and due (nextReviewDate before Berlin tomorrow) — a
 * pre-written next-cycle question is never claimable — and claims them in one updateMany
 * (status grading, claimJobId = batchId, claimedAt, batchId). Re-reads the claimed set and
 * records it on the batch row (questionIds in request order, questionCount). A question
 * whose card cannot be read is released again. Nothing is spent here.
 */
export async function claimQuestions(userId: string, batchId: string, questionIds: readonly string[], now: Date = new Date()): Promise<ClaimResult> {
  const ids = [...new Set(questionIds)].slice(0, MAX_BATCH_QUESTIONS);
  if (!ids.length) return { questions: [], lectures: [] };
  const candidates = await prisma.conceptQuestion.findMany({
    where: { id: { in: ids }, userId, status: "open", concept: { userId, tracked: true, nextReviewDate: { lt: studyTomorrow(now) } } },
    select: { id: true, cycle: true, concept: { select: { cycle: true } } },
  });
  const kept = candidates.filter((q) => q.cycle === q.concept.cycle).map((q) => q.id);
  if (!kept.length) return { questions: [], lectures: [] };
  await prisma.conceptQuestion.updateMany({
    where: { id: { in: kept }, userId, status: "open" },
    data: { status: "grading", claimJobId: batchId, claimedAt: now, batchId },
  });
  const rows = await prisma.conceptQuestion.findMany({
    where: { id: { in: kept }, userId, status: "grading", claimJobId: batchId },
    select: {
      id: true, conceptId: true, lectureId: true, cycle: true, slot: true, rev: true, level: true, kind: true,
      operation: true, angle: true, text: true, expected: true, alsoTests: true,
      concept: {
        select: {
          id: true, handle: true, name: true, rank: true, level: true, phase: true, maintenance: true, lapseCount: true,
          cycle: true, cycleSize: true, card: true, lectureId: true, subjectMain: true, semester: true,
          lecture: { select: { id: true, title: true, summary: true, notation: true, language: true, subjectMain: true, semester: true } },
        },
      },
    },
  });
  const alsoIds = [...new Set(rows.flatMap((r) => stringList(r.alsoTests)))];
  const riders = new Map((alsoIds.length ? await prisma.concept.findMany({
    where: { userId, id: { in: alsoIds } }, select: { id: true, handle: true, name: true, card: true },
  }) : []).map((r) => [r.id, r]));
  const questions: ClaimedQuestion[] = [];
  const unreadable: string[] = [];
  for (const r of rows) {
    let card: ConceptCard;
    try { card = parseCard(r.concept.card); } catch { unreadable.push(r.id); continue; }
    const c = r.concept;
    questions.push({
      id: r.id, conceptId: r.conceptId, lectureId: r.lectureId, cycle: r.cycle, slot: r.slot, rev: r.rev, level: stufe(r.level),
      kind: KINDS.includes(r.kind as ConceptQuestionKind) ? (r.kind as ConceptQuestionKind) : "normal",
      operation: r.operation, angle: r.angle, text: r.text, expected: stringList(r.expected),
      concept: {
        id: c.id, handle: c.handle, name: c.name, rank: (c.rank === "A" || c.rank === "B" ? c.rank : "C") as Rank, level: stufe(c.level),
        phase: c.phase === "relearn" ? "relearn" : "review", maintenance: c.maintenance, lapseCount: c.lapseCount, cycle: c.cycle,
        cycleSize: c.cycleSize, card, lectureId: c.lectureId, subjectMain: c.subjectMain, semester: c.semester,
      },
      also: stringList(r.alsoTests).flatMap((id) => {
        const a = riders.get(id);
        if (!a) return [];
        try { return [{ id: a.id, handle: a.handle, name: a.name, card: parseCard(a.card) }]; } catch { return []; }
      }),
    });
  }
  if (unreadable.length) await releaseClaims(batchId, unreadable);
  questions.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const lectures: ClaimedLecture[] = [];
  for (const r of rows) {
    const l = r.concept.lecture;
    if (questions.some((q) => q.id === r.id) && !lectures.some((x) => x.id === l.id)) lectures.push({ ...l });
  }
  lectures.sort((a, b) => questions.findIndex((q) => q.lectureId === a.id) - questions.findIndex((q) => q.lectureId === b.id));
  await prisma.conceptBatch.updateMany({
    where: { id: batchId, userId },
    data: { questionIds: JSON.stringify(questions.map((q) => q.id)), questionCount: questions.length },
  });
  return { questions, lectures };
}

/** Back to open (a stop, an error before commit A, or a question the grader left unjudged). */
export async function releaseClaims(batchId: string, questionIds?: readonly string[]): Promise<number> {
  const res = await prisma.conceptQuestion.updateMany({
    where: { claimJobId: batchId, status: "grading", ...(questionIds ? { id: { in: [...questionIds] } } : {}) },
    data: { status: "open", claimJobId: null, claimedAt: null, batchId: null },
  });
  return res.count;
}

/* ── The grading date writer ──────────────────────────────────────────────────────────────── */

export interface StateView {
  level: Stufe;
  phase: ConceptPhase;
  maintenance: number;
}

export interface CycleOutcome {
  /** applied = this call's CAS decided the cycle; waiting = a slot is unanswered or void (or
   *  the concept is no longer tracked); readBack = decided elsewhere, read back from the row. */
  status: "applied" | "waiting" | "readBack" | "gone";
  outcome: ConceptOutcome | null;
  mastery: number | null;
  before: StateView;
  after: StateView | null;
  nextDate: Date | null;
  examPulled: boolean;
  lapseCount: number;
  decision: OutcomeDecision | null;
}

const STATE_SELECT = {
  id: true, rank: true, level: true, phase: true, maintenance: true, lapseCount: true, lapseStreak: true, lastOutcome: true,
  lastMastery: true, cycle: true, cycleSize: true, tracked: true, version: true, semester: true, subjectMain: true,
  ladderDueDate: true, nextReviewDate: true, ...EXAM_SELECT,
} as const;

export function stateView(row: { level: number; phase: string; maintenance: number }): StateView {
  return { level: stufe(row.level), phase: row.phase === "relearn" ? "relearn" : "review", maintenance: row.maintenance };
}

/**
 * Applies the outcome of `cycle` to one concept (design §3.8 "grading"), for commit A and for
 * reconcile. Decides only when every slot's latest rev of that cycle is graded; then
 * decideOutcome, the ladder day (g + gap, levelled by balanceDay for gaps ≥ 7 from the user's
 * due load), consumeExamPulls on g and examDayFor for the next date, the next cycle (cycle + 1,
 * its size) and lastMastery, lastOutcome, lastGradedAt, lastGapNote (the cycle's core-gap
 * note) and nextFocus — all in one CAS on version, re-read and retried at most twice.
 */
export async function applyCycleOutcome(
  userId: string,
  conceptId: string,
  cycle: number,
  now: Date = new Date(),
  opts: { nextFocus?: string | null; planning?: Planning; before?: StateView } = {},
): Promise<CycleOutcome> {
  const planning = opts.planning ?? planningFor(userId, now);
  const g = planning.today;
  let first: StateView | null = opts.before ?? null;
  const idle = (status: CycleOutcome["status"], before: StateView, lapseCount: number): CycleOutcome =>
    ({ status, outcome: null, mastery: null, before, after: null, nextDate: null, examPulled: false, lapseCount, decision: null });
  let last: { level: number; phase: string; maintenance: number; lapseCount: number; cycle: number; lastOutcome: string | null; lastMastery: number | null; nextReviewDate: Date | null; ladderDueDate: Date | null } | null = null;
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const row = await prisma.concept.findFirst({ where: { id: conceptId, userId }, select: STATE_SELECT });
    if (!row) return idle("gone", first ?? { level: 1, phase: "review", maintenance: 0 }, 0);
    last = row;
    if (row.cycle !== cycle) break;
    first ??= stateView(row);
    if (!row.tracked) return idle("waiting", first, row.lapseCount);
    const states = slotStates(row.cycleSize, (await currentCycleRows(userId, [{ id: row.id, cycle }])).get(row.id) ?? []);
    if (!cycleComplete(states)) return idle("waiting", first, row.lapseCount);
    const graded = states.flatMap((s) => (s.latest ? [s.latest] : []));
    const dec = decideOutcome({
      rank: (row.rank === "A" || row.rank === "B" ? row.rank : "C") as Rank, level: stufe(row.level),
      phase: row.phase === "relearn" ? "relearn" : "review", maintenance: row.maintenance, lapseCount: row.lapseCount,
      lapseStreak: row.lapseStreak, lastOutcome: (row.lastOutcome as LadderOutcome | null) ?? null,
    }, graded.map((q) => ({ mastery: q.mastery ?? 0, coreGap: !!q.coreGap })));
    const [{ exam, load }, due] = await Promise.all([planning.module(row.semester, row.subjectMain), planning.due()]);
    const ladderDay = balanceDay(g + dec.gapDays, dec.gapDays, due.at);
    const before = examFieldsOf(row);
    const f = consumeExamPulls(before, g, exam);
    const p = examDayFor({ id: row.id, level: dec.next.level, maintenance: dec.next.maintenance, ladderDay, lastReviewDay: g, lastMastery: dec.mean, ...f }, exam, g, load.at);
    const ladderDueDate = berlinDateOfDay(ladderDay);
    const cols = placementColumns(p, ladderDueDate, ladderDay);
    const cas = await prisma.concept.updateMany({
      where: { id: row.id, userId, version: row.version, cycle, tracked: true },
      data: {
        level: dec.next.level, phase: dec.next.phase, maintenance: dec.next.maintenance, lapseCount: dec.next.lapseCount,
        lapseStreak: dec.next.lapseStreak, lastOutcome: dec.outcome, cycle: cycle + 1, cycleSize: dec.nextCycleSize,
        ladderDueDate, ...cols, lastMastery: dec.mean, lastGradedAt: now,
        lastGapNote: graded.map((q) => q.coreGapNote?.trim() ?? "").find(Boolean) || null,
        nextFocus: opts.nextFocus?.trim() || null, version: { increment: 1 },
      },
    });
    if (cas.count) {
      movePulls(load, before, p);
      due.add(row.nextReviewDate ? berlinDayNumber(row.nextReviewDate) : null, -1);
      due.add(p.nextDay, 1);
      return {
        status: "applied", outcome: dec.outcome, mastery: dec.mean, before: first, after: stateView(dec.next),
        nextDate: cols.nextReviewDate, examPulled: p.examPulled, lapseCount: dec.next.lapseCount, decision: dec,
      };
    }
  }
  if (!last) return idle("gone", first ?? { level: 1, phase: "review", maintenance: 0 }, 0);
  if (last.cycle <= cycle) return idle("waiting", first ?? stateView(last), last.lapseCount);
  // decided elsewhere (a sibling run or reconcile): the outcome as the row now carries it
  const after = stateView(last);
  return {
    status: "readBack", outcome: (last.lastOutcome as ConceptOutcome | null) ?? null, mastery: last.lastMastery, before: first ?? after, after,
    nextDate: last.nextReviewDate, examPulled: !!(last.nextReviewDate && last.ladderDueDate && last.nextReviewDate < last.ladderDueDate),
    lapseCount: last.lapseCount, decision: null,
  };
}
