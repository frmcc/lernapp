/**
 * Konzept-Lernen reads (docs/concepts.md §5, §6, §7): the library the Bibliothek tab shows with
 * the grant on, the module's known concept names the upload's inventory call gets for its
 * SAME_AS mapping, the daily deck (due questions in sittings under the daily cap) and a graded
 * batch's assessment.
 *
 * Two promises every read here keeps (owner decision 3): a question's hidden EXPECTED
 * points are never selected, and the text of an OPEN question never leaves the server
 * before its concept is due — the library only counts open questions and its history holds
 * graded questions alone; the deck holds only the current cycle of due concepts; the
 * assessment shows next dates, never a next question. Every query is scoped by userId. The
 * only writes are the self-healing sweeps that run before the library and the deck.
 *
 * Under engine "team" the deck is the day view instead (`docs/concepts-items.md › "Tagesansicht"`):
 * the transition heals run first (P11, `docs/concepts-transition.md › "Umstieg und Rückweg"`: his
 * tracked ladder concepts adopted with both dates copied, twins of his open ladder questions, his old
 * SAME_AS repeats proposed as merges), then the exam layer's (P12, `docs/concepts-exam.md`: windows,
 * sweeps and Teil pulls re-planned, mocks placed, mock sittings settled); none of the ladder's heals
 * or queries run, and the ladder fields read empty. A lane-"ladder" lecture's library lists its
 * lane-"ladder" concepts only (D4, D56): the units a Nachbauen adds to it are team rows.
 */
import { prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { rememberWidgetDay } from "@/lib/concepts/widget-cache";
import { adoptLegacyConcepts, ensureLegacyTwins, proposeLegacySameAs, transitionMemberRows } from "@/lib/concepts/concept-adopt";
import { parseCard, type Stufe } from "@/lib/concepts/concept-card";
import {
  DAILY_CAP_DEFAULT,
  type ConceptBatchQuestionView, type ConceptBatchView, type ConceptDeckData, type ConceptDeckQuestion, type ConceptEngine, type ConceptLectureView,
  type ConceptLibraryData, type ConceptOutcomeView, type ConceptQuestionKind, type ConceptView,
} from "@/lib/concepts/concept-contract";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber, studyDayStart, studyTomorrow } from "@/lib/concepts/concept-days";
import { dueByExamPull, isoOfDay } from "@/lib/concepts/concept-exam";
import { conceptMinutes, groupIntoSittings, planDay, type PlanCycle } from "@/lib/concepts/concept-plan";
import { realignDials } from "@/lib/concepts/concept-dial-schedule";
import { settleMocks } from "@/lib/concepts/concept-mock-submit";
import { fetchDayPlan } from "@/lib/concepts/concept-plan-queries";
import { EXAM_SELECT, examFieldsOf, realignPassedExams, unplacedByModule } from "@/lib/concepts/concept-schedule";
import { currentCycleRows, inWriteBackoff, liveJobsOfUser, slotStates, type CycleRow } from "@/lib/concepts/concept-slots";
import { sweepBuildingLectures } from "@/lib/concepts/concept-store";
import { reconcileStuckCycles, releaseStaleClaims, sweepStaleBatches } from "@/lib/concepts/concept-sweeps";

/** How many known concept names the inventory call gets (docs/concepts.md §5 SAME_AS). */
export const KNOWN_CONCEPTS_MAX = 80;
/** Graded questions the library shows per concept (newest first). */
export const HISTORY_PER_CONCEPT = 10;

const RANK_ORDER: Record<string, number> = { A: 0, B: 1, C: 2 };
const handleNumber = (h: string) => parseInt(h.replace(/^\D+/, ""), 10) || 0;
const stufe = (n: number): Stufe => Math.min(5, Math.max(1, Math.round(n))) as Stufe;

/** A → B → C, then handle order (K2 before K10). */
function compareConcepts(a: { rank: string; handle: string }, b: { rank: string; handle: string }): number {
  return (RANK_ORDER[a.rank] ?? 3) - (RANK_ORDER[b.rank] ?? 3) || handleNumber(a.handle) - handleNumber(b.handle) || a.handle.localeCompare(b.handle);
}

/** v1's rule (src/lib/reviews/review-query.ts): the archive can be opened when it names a fileUrl. */
function hasDownloadableSource(content: string | null): boolean {
  if (!content) return false;
  try {
    return !!JSON.parse(content).fileUrl;
  } catch {
    return false;
  }
}

/**
 * GET /api/concepts/library: the user's lectures newest first, each with its concepts
 * (A → B → C, then handle order), the number of open questions per concept (never their
 * text) and its last HISTORY_PER_CONCEPT graded questions, newest first. Sweeps dead
 * uploads first. A lane-"ladder" lecture lists its lane-"ladder" concepts only (D4, D56;
 * inert without team rows): the units a Nachbauen adds to it are lane "team".
 */
export async function fetchConceptLibrary(userId: string, now: Date = new Date()): Promise<ConceptLibraryData> {
  await sweepBuildingLectures(userId, now);
  const [lectures, open, graded] = await Promise.all([
    prisma.conceptLecture.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      select: {
        id: true, uploadId: true, semester: true, subjectMain: true, title: true, summary: true,
        status: true, createdAt: true, sourceMaterialContent: true, lane: true,
        concepts: {
          select: {
            id: true, handle: true, name: true, rank: true, kind: true, tracked: true, trackedReason: true,
            level: true, phase: true, maintenance: true, nextReviewDate: true, lastMastery: true,
            lapseCount: true, card: true, lane: true,
          },
        },
      },
    }),
    prisma.conceptQuestion.groupBy({ by: ["conceptId"], where: { userId, status: "open" }, _count: { _all: true } }),
    prisma.conceptQuestion.findMany({
      where: { userId, status: "graded" },
      orderBy: [{ gradedAt: "desc" }, { createdAt: "desc" }],
      select: { conceptId: true, level: true, text: true, mastery: true, gradedAt: true, createdAt: true },
    }),
  ]);
  const openCount = new Map(open.map((g) => [g.conceptId, g._count._all]));
  const history = new Map<string, ConceptView["history"]>();
  for (const q of graded) {
    const list = history.get(q.conceptId) ?? [];
    if (list.length >= HISTORY_PER_CONCEPT) continue;
    list.push({ level: stufe(q.level), text: q.text, mastery: q.mastery, gradedAt: (q.gradedAt ?? q.createdAt).toISOString() });
    history.set(q.conceptId, list);
  }
  return {
    lectures: lectures.map((l): ConceptLectureView => ({
      id: l.id,
      uploadId: l.uploadId,
      semester: l.semester,
      subjectMain: l.subjectMain,
      title: l.title,
      summary: l.summary,
      status: l.status === "ready" ? "ready" : "building",
      createdAt: l.createdAt.toISOString(),
      hasSource: hasDownloadableSource(l.sourceMaterialContent),
      concepts: l.concepts.filter((c) => l.lane !== "ladder" || c.lane === "ladder").sort(compareConcepts).map((c): ConceptView => ({
        id: c.id,
        handle: c.handle,
        name: c.name,
        rank: c.rank === "A" || c.rank === "B" ? c.rank : "C",
        kind: c.kind,
        tracked: c.tracked,
        trackedReason: c.trackedReason,
        level: stufe(c.level),
        phase: c.phase === "relearn" ? "relearn" : "review",
        maintenance: c.maintenance,
        nextReviewDate: c.nextReviewDate ? c.nextReviewDate.toISOString() : null,
        lastMastery: c.lastMastery,
        lapseCount: c.lapseCount,
        card: parseCard(c.card),
        openQuestions: openCount.get(c.id) ?? 0,
        history: history.get(c.id) ?? [],
      })),
    })),
  };
}

/**
 * The module's known concepts for the inventory call's SAME_AS mapping: the tracked
 * originals (never a repeat, never a muted concept) of this semester's module, newest
 * first, at most KNOWN_CONCEPTS_MAX. Names are unique case-insensitively (the newest wins).
 * Ladder-born concepts only (D4): a team concept is never a ladder repeat's original.
 */
export async function fetchKnownConcepts(userId: string, semester: number, subjectMain: string): Promise<{ id: string; name: string }[]> {
  const rows = await prisma.concept.findMany({
    where: { userId, semester, subjectMain, lane: "ladder", tracked: true, sameAsId: null },
    orderBy: [{ createdAt: "desc" }, { handle: "asc" }],
    select: { id: true, name: true },
    take: KNOWN_CONCEPTS_MAX * 2,
  });
  const seen = new Set<string>();
  const out: { id: string; name: string }[] = [];
  for (const r of rows) {
    const key = r.name.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length === KNOWN_CONCEPTS_MAX) break;
  }
  return out;
}

/* ── The daily deck (step 4) ─────────────────────────────────────────────────────────────── */

/** Days the empty desk looks ahead ("the next questions come on …"). */
export const UPCOMING_DAYS = 7;

const KINDS: readonly ConceptQuestionKind[] = ["first", "normal", "relearn", "maintenance"];
const kindOf = (k: string): ConceptQuestionKind => (KINDS.includes(k as ConceptQuestionKind) ? (k as ConceptQuestionKind) : "normal");
const rankOf = (r: string): "A" | "B" | "C" => (r === "A" || r === "B" ? r : "C");

/** One self-healing step before a read: a failure is logged and never fails the read. */
async function heal(label: string, step: () => Promise<unknown>): Promise<void> {
  try {
    await step();
  } catch (err) {
    console.error(`[concept-queries] ${label} failed (the next read retries):`, err);
  }
}

const DUE_SELECT = {
  id: true, name: true, rank: true, trackedReason: true, level: true, phase: true, maintenance: true, cycle: true, cycleSize: true,
  semester: true, subjectMain: true, lectureId: true, nextReviewDate: true, ladderDueDate: true, writeFailCount: true,
  lastWriteFailAt: true, ...EXAM_SELECT, lecture: { select: { title: true, createdAt: true } },
} as const;

/**
 * GET /api/concepts/deck. First the self-healing steps (stale claims, stale batches, dead
 * uploads, stuck cycles, modules whose exam passed), then: due = tracked and nextReviewDate before Berlin tomorrow; per
 * due concept the latest rev of each slot of its current cycle, open or claimed ("grading",
 * rendered locked); today's plan under the daily cap (AppConfig.conceptDailyCap, budget = cap
 * − answers graded today in the Berlin day; deferral is view-only) in sittings of about 10;
 * the question debt of due concepts outside write backoff; modules whose exam refreshes did
 * not all fit; live grading and refill runs; the tracked concepts due on each of the next 7
 * days. EXPECTED is never selected.
 *
 * `engine` is the account's (`accessForUser` when the caller has not read it): "ladder" is all of
 * the above, its result without `engine` and `day`; "team" is `teamDeck` (its transition heals first).
 */
export async function fetchConceptDeck(userId: string, now: Date = new Date(), engine?: ConceptEngine): Promise<ConceptDeckData> {
  if ((engine ?? (await accessForUser(userId)).conceptEngine) === "team") return teamDeck(userId, now);
  await heal("releaseStaleClaims", () => releaseStaleClaims(userId, now));
  await heal("sweepStaleBatches", () => sweepStaleBatches(userId, now));
  await heal("sweepBuildingLectures", () => sweepBuildingLectures(userId, now));
  await heal("reconcileStuckCycles", () => reconcileStuckCycles(userId, now));
  await heal("realignPassedExams", () => realignPassedExams(userId, now));
  const today = studyDayNumber(now);
  const tomorrow = studyTomorrow(now);
  const [cfg, due, gradedToday, exams, jobs, ahead] = await Promise.all([
    prisma.appConfig.findUnique({ where: { userId }, select: { conceptDailyCap: true } }),
    prisma.concept.findMany({ where: { userId, tracked: true, nextReviewDate: { lt: tomorrow } }, select: DUE_SELECT }),
    prisma.conceptQuestion.count({ where: { userId, status: { in: ["graded", "void"] }, gradedAt: { gte: studyDayStart(now) } } }),
    prisma.exam.findMany({ where: { userId, date: { gte: tomorrow } }, select: { semester: true, subjectMain: true, date: true } }),
    liveJobsOfUser(userId, ["concept_grade", "concept_questions"], now),
    prisma.concept.findMany({
      where: { userId, tracked: true, nextReviewDate: { gte: tomorrow, lt: berlinDateOfDay(today + UPCOMING_DAYS + 1) } },
      select: { nextReviewDate: true },
    }),
  ]);
  const cap = cfg?.conceptDailyCap ?? DAILY_CAP_DEFAULT;
  const examDay = new Map<string, number>();
  for (const e of exams) {
    const d = berlinDayNumber(e.date);
    const key = `${e.semester}|${e.subjectMain}`;
    if (d > today && (examDay.get(key) ?? Infinity) > d) examDay.set(key, d);
  }

  const rows = await currentCycleRows(userId, due);
  let debt = 0;
  let backoff = 0;
  const cycles: PlanCycle<ConceptDeckQuestion>[] = [];
  for (const c of due) {
    const states = slotStates(c.cycleSize, rows.get(c.id) ?? []);
    const missing = states.filter((s) => s.debt).length;
    if (missing) {
      if (inWriteBackoff(c, now)) backoff++;
      else debt += missing;
    }
    const ladderDay = c.ladderDueDate ? berlinDayNumber(c.ladderDueDate) : today;
    const examPull = dueByExamPull({ ...examFieldsOf(c), ladderDay }, today);
    const open = states.flatMap((s) => (s.latest && (s.latest.status === "open" || s.latest.status === "grading") ? [s.latest] : []));
    const exam = examDay.get(`${c.semester}|${c.subjectMain}`);
    cycles.push({
      conceptId: c.id, lectureId: c.lectureId, subjectMain: c.subjectMain, semester: c.semester,
      lectureOrder: c.lecture.createdAt.getTime(), rank: rankOf(c.rank), trackedReason: c.trackedReason, level: stufe(c.level),
      phase: c.phase === "relearn" ? "relearn" : "review",
      halfDecided: open.length > 0 && states.some((s) => s.latest?.status === "graded"),
      examPull, examInDays: exam === undefined ? null : exam - today,
      overdueDays: c.nextReviewDate ? Math.max(0, today - berlinDayNumber(c.nextReviewDate)) : 0,
      questions: open.map((q) => deckQuestion(c, q, examPull)),
    });
  }
  const plan = planDay(cycles, { cap, gradedToday });
  const minutes = plan.planned.reduce((s, c) => s + c.questions.reduce((m, q) => m + q.minutes, 0), 0);
  let unplacedExam: ConceptDeckData["unplacedExam"] = [];
  await heal("unplacedByModule", async () => {
    unplacedExam = (await unplacedByModule(userId, now)).map((u) => ({ subjectMain: u.subjectMain, semester: u.semester, count: u.count, examDate: isoOfDay(u.examDay) }));
  });
  const counts = new Map<number, number>();
  for (const a of ahead) if (a.nextReviewDate) counts.set(berlinDayNumber(a.nextReviewDate), (counts.get(berlinDayNumber(a.nextReviewDate)) ?? 0) + 1);
  return {
    today: isoOfDay(today),
    dailyCap: cap,
    gradedToday,
    rounds: groupIntoSittings(plan.planned),
    deferred: plan.deferredQuestions,
    minutes: Math.round(minutes * 10) / 10,
    debt,
    backoff,
    unplacedExam,
    runningBatches: jobs.filter((j) => j.type === "concept_grade").map((j) => j.id),
    refillRunning: jobs.some((j) => j.type === "concept_questions"),
    upcoming: Array.from({ length: UPCOMING_DAYS }, (_, i) => ({ date: isoOfDay(today + 1 + i), count: counts.get(today + 1 + i) ?? 0 })),
  };
}

/**
 * Engine "team": first the transition heals of his existing ladder rows (P11, book §5.6, D5;
 * `concept-adopt.ts`; each idempotent, each through `heal`, so a failure never fails the read): the
 * P9b engine's member rows retired once, his tracked ladder concepts adopted (both dates copied),
 * twins of his open ladder questions, his old SAME_AS repeats proposed. Then the exam layer's heals
 * (P12, book §5.4.9), after the adoption so its rows are planned too: `concept-dial-schedule.ts ›
 * realignDials` (the windows, sweeps and Teil pulls of stale modules, all near ones on his study
 * day's first read, then the mocks placed and a due assembly enqueued) and `concept-mock-submit.ts ›
 * settleMocks` (a sitting left open past its study day submitted, landed mock grades signalled,
 * scores settled), each through `heal` as well. Then the deck is today's day view (`fetchDayPlan`;
 * minutes, Runden, results, exams, the mock of the day), which plans the adopted cores and their
 * twins. No ladder heal or ladder query runs; the ladder fields read empty, `minutes` is the day's
 * planned minutes and `today` its study day.
 */
async function teamDeck(userId: string, now: Date): Promise<ConceptDeckData> {
  await heal("transitionMemberRows", () => transitionMemberRows(userId));
  await heal("adoptLegacyConcepts", () => adoptLegacyConcepts(userId, now));
  await heal("ensureLegacyTwins", () => ensureLegacyTwins(userId, now));
  await heal("proposeLegacySameAs", () => proposeLegacySameAs(userId));
  await heal("realignDials", () => realignDials(userId, now));
  await heal("settleMocks", () => settleMocks(userId, now));
  const day = (await fetchDayPlan(userId, now)).view;
  if (!day) throw new Error("concept deck: today's plan came without its day view");
  rememberWidgetDay(userId, day, now); // the phone widget answers from the latest day (widget-cache.ts)
  return {
    today: day.day, dailyCap: DAILY_CAP_DEFAULT, gradedToday: 0, rounds: [], deferred: 0, minutes: day.plannedMin, debt: 0, backoff: 0,
    unplacedExam: [], runningBatches: [], refillRunning: false, upcoming: [], engine: "team", day,
  };
}

function deckQuestion(
  c: { id: string; name: string; rank: string; lectureId: string; subjectMain: string; semester: number; cycleSize: number; lecture: { title: string } },
  q: CycleRow,
  examPulled: boolean,
): ConceptDeckQuestion {
  const level = stufe(q.level);
  const kind = kindOf(q.kind);
  const grading = q.status === "grading";
  return {
    id: q.id, conceptId: c.id, conceptName: c.name, rank: rankOf(c.rank), lectureId: c.lectureId, lectureTitle: c.lecture.title,
    subjectMain: c.subjectMain, semester: c.semester, level, kind, slot: q.slot, cycleSize: c.cycleSize, text: q.text,
    status: grading ? "grading" : "open", batchId: grading ? q.claimJobId : null, minutes: conceptMinutes(level, kind), examPulled,
  };
}

/* ── A graded batch's assessment ─────────────────────────────────────────────────────────── */

type StoredSketch = { label?: unknown; data?: unknown; mimeType?: unknown; dropped?: unknown };

function sketchesOf(json: string | null): Record<string, StoredSketch[]> {
  if (!json) return {};
  try {
    const raw = JSON.parse(json) as unknown;
    return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, StoredSketch[]>) : {};
  } catch {
    return {};
  }
}

function outcomesOf(json: string): ConceptOutcomeView[] {
  try {
    const raw = JSON.parse(json) as unknown;
    return Array.isArray(raw) ? raw.filter((o): o is ConceptOutcomeView => !!o && typeof o === "object" && typeof (o as ConceptOutcomeView).conceptId === "string") : [];
  } catch {
    return [];
  }
}

const BATCH_STATUSES: readonly ConceptBatchView["status"][] = ["grading", "graded", "done", "error", "cancelled"];

/**
 * GET /api/concepts/batches/[id]: the batch's questions in grading order with their grades,
 * answers, feedback and retained images, and the per-concept outcomes (next DATES only).
 * A question this batch released shows as "open", its text only while its concept is due.
 * Null for an id that is not the user's (the route's 404). EXPECTED is never selected.
 */
export async function fetchBatchAssessment(userId: string, batchId: string, now: Date = new Date()): Promise<ConceptBatchView | null> {
  const b = await prisma.conceptBatch.findFirst({
    where: { id: batchId, userId },
    select: {
      id: true, status: true, createdAt: true, completedAt: true, questionIds: true, questionCount: true,
      gradedCount: true, summary: true, missing: true, outcomes: true, sketches: true,
    },
  });
  if (!b) return null;
  let ids: string[] = [];
  try {
    const raw = JSON.parse(b.questionIds) as unknown;
    ids = Array.isArray(raw) ? raw.map(String) : [];
  } catch { /* none */ }
  const rows = ids.length ? await prisma.conceptQuestion.findMany({
    where: { userId, id: { in: ids } },
    select: {
      id: true, conceptId: true, level: true, kind: true, text: true, answerText: true, status: true, batchId: true,
      mastery: true, coreGap: true, feedback: true,
      concept: { select: { name: true, tracked: true, nextReviewDate: true, lecture: { select: { title: true } } } },
    },
  }) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  const tomorrow = studyTomorrow(now);
  const images = sketchesOf(b.sketches);
  const questions = ids.flatMap((id): ConceptBatchQuestionView[] => {
    const q = byId.get(id);
    if (!q) return [];
    const status = q.batchId === b.id && (q.status === "graded" || q.status === "void") ? q.status : "open";
    const due = q.concept.tracked && !!q.concept.nextReviewDate && q.concept.nextReviewDate < tomorrow;
    const imgs = Array.isArray(images[id]) ? images[id] : [];
    return [{
      id, conceptId: q.conceptId, conceptName: q.concept.name, lectureTitle: q.concept.lecture.title, level: stufe(q.level),
      kind: kindOf(q.kind), text: status === "open" && !due ? "" : q.text, answerText: status === "open" ? "" : q.answerText ?? "",
      status, mastery: status === "graded" ? q.mastery : null, coreGap: status === "graded" && !!q.coreGap,
      feedback: status === "open" ? "" : q.feedback ?? "",
      sketches: imgs.flatMap((i) => (typeof i.data === "string" && i.data && !i.dropped ? [{ label: String(i.label ?? ""), data: i.data, mimeType: String(i.mimeType ?? "") }] : [])),
      sketchDropped: imgs.some((i) => !!i.dropped || typeof i.data !== "string" || !i.data),
    }];
  });
  return {
    id: b.id,
    status: BATCH_STATUSES.includes(b.status as ConceptBatchView["status"]) ? (b.status as ConceptBatchView["status"]) : "error",
    createdAt: b.createdAt.toISOString(),
    completedAt: b.completedAt ? b.completedAt.toISOString() : null,
    questionCount: b.questionCount,
    gradedCount: b.gradedCount,
    summary: b.summary,
    missing: b.missing,
    questions,
    outcomes: outcomesOf(b.outcomes),
  };
}
