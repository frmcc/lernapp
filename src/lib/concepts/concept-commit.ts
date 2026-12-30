/**
 * Konzept-Lernen commit A (docs/concepts.md §6 "Batch", §7; design §4.3 step 4): after the
 * grader call the grades become final — per question a compare-and-set on its claim — then
 * per concept whose cycle is now fully graded the outcome (`src/lib/concepts/concept-grades.ts
 * › applyCycleOutcome`), ride-along scores, promotions, SAME_AS shortening, one ReviewLog row
 * per touched lecture, the batch's images with their retention, and the batch row (graded,
 * outcomes, gradedCount, summary). The assessment renders from what this writes.
 *
 * Root rules 4 and 5: per-row writes only, never a `$transaction`; every date write goes
 * through applyCycleOutcome or the tracking writers of `src/lib/concepts/concept-store.ts`.
 * Only concepts THIS call's compare-and-set decided are returned as decided (the writer
 * stage writes their next questions); a void question leaves its slot as question debt.
 * Every query is scoped by userId. No prompt text, no model call.
 */
import { prisma } from "@/lib/db";
import type { ConceptOutcome, ConceptOutcomeView } from "@/lib/concepts/concept-contract";
import { A_CAP_DEFAULT, PASS_FRACTION, isLeech, pushRideScore, rideMean, rideTriggered, shouldPromote } from "@/lib/concepts/concept-ladder";
import { applyCycleOutcome, stateView, stringList, type CycleOutcome } from "@/lib/concepts/concept-grades";
import { CAS_ATTEMPTS, planningFor, type Planning } from "@/lib/concepts/concept-schedule";
import { rideScoresOf } from "@/lib/concepts/concept-slots";
import { shortenSameAsTarget, trackConcept } from "@/lib/concepts/concept-store";

/** ReviewLog.feedback is code-built and at most this long (docs/concepts.md §7). */
export const REVIEW_FEEDBACK_MAX = 1500;
/** Base64 characters of images one batch keeps (ConceptBatch.sketches). */
export const SKETCH_BUDGET = 2_500_000;
/** Batches per user that keep their images; older ones keep the labels only. */
export const SKETCH_KEEP = 20;

const PASS_PERCENT = Math.round(PASS_FRACTION * 100);
const clampScore = (n: number) => Math.min(100, Math.max(0, Math.round(Number.isFinite(n) ? n : 0)));

/* ── Types and texts ─────────────────────────────────────────────────────────────────────────────── */

/** One judged answer (the grader's ASSESSMENT for a claimed question). */
export interface GradeEntry {
  questionId: string;
  /** The answer as graded: typed + scribble note. */
  answerText: string;
  mastery: number;
  coreGap: boolean;
  coreGapNote: string;
  /** PROBLEM: yes → the question is void (replaced, never scored). */
  problem: boolean;
  /** ALSO scores keyed by the ride-along concept's handle (K2 …). */
  also: Record<string, number>;
  nextFocus: string;
  feedback: string;
}

export interface BatchSketch {
  label: string;
  /** A data URL or bare base64. */
  data: string;
  mimeType: string;
}

export interface CommitGradesInput {
  userId: string;
  batchId: string;
  graded: readonly GradeEntry[];
  /** Question ids the grader left unjudged (back to open; every other unlanded claim too). */
  released: readonly string[];
  summary: string;
  model: string | null;
  /** The UI language of the ReviewLog text ("english" → English, else German). */
  language: string;
  /** questionId → its images, kept on the batch row within SKETCH_BUDGET. */
  sketches?: Record<string, readonly BatchSketch[]>;
  now?: Date;
}

export interface CommitGradesResult {
  /** Questions graded (scored) / voided / released back to open by this call. */
  graded: number;
  voided: number;
  released: number;
  /** Concepts whose cycle THIS call's compare-and-set decided: the writer stage writes them. */
  decidedConceptIds: string[];
  /** B/C concepts promoted into tracking (their first question is question debt). */
  promotedConceptIds: string[];
  /** Voided slots (the writer replaces each with the next rev). */
  voidSlots: { conceptId: string; cycle: number; slot: number }[];
  outcomes: ConceptOutcomeView[];
  tally: Record<ConceptOutcome | "waiting", number>;
  reviewLogs: number;
  /** The batch row went grading → graded. */
  batchUpdated: boolean;
}

/** The ReviewLog level of a pre-grading state: Stufe − 1; Stufe 5 with maintenance → 5/6. */
export function reviewLevel(s: { level: number; maintenance: number }): number {
  const L = Math.min(5, Math.max(1, Math.round(s.level)));
  return L < 5 ? L - 1 : 4 + Math.min(2, Math.max(0, s.maintenance));
}

const OUTCOME_TEXT = {
  de: { up: "aufgestiegen", skip: "aufgestiegen (Stufe übersprungen)", maintain: "gefestigt", relearned: "nachgearbeitet — Wiederholung folgt", lapse: "wiederholen", waiting: "wartet auf die zweite Frage" },
  en: { up: "moved up", skip: "moved up (a level skipped)", maintain: "maintained", relearned: "relearned — a re-test follows", lapse: "repeat", waiting: "waits for its second question" },
} as const;

/** The code-built ReviewLog text (≤ REVIEW_FEEDBACK_MAX): one line per concept, then the
 *  batch summary. */
export function reviewFeedback(language: string, lines: readonly ConceptOutcomeView[], summary: string): string {
  const en = language === "english";
  const words = en ? OUTCOME_TEXT.en : OUTCOME_TEXT.de;
  const body = lines.map((o) => {
    const arrow = o.after && o.after.level !== o.before.level ? `${o.before.level}→${o.after.level}` : `${o.before.level}`;
    return `• ${o.conceptName} (${en ? "Level" : "Stufe"} ${arrow}): ${o.mastery ?? "–"} % — ${words[o.outcome ?? "waiting"]}`;
  }).join("\n");
  const text = summary.trim() ? `${body}\n\n${summary.trim()}` : body;
  return text.length > REVIEW_FEEDBACK_MAX ? `${text.slice(0, REVIEW_FEEDBACK_MAX - 1)}…` : text;
}

/** The push body "N Fragen bewertet — X aufgestiegen, Y wiederholen" (title and emoji are the run's). */
export function gradePushBody(language: string, r: Pick<CommitGradesResult, "graded" | "tally">): string {
  const up = r.tally.up + r.tally.skip + r.tally.maintain;
  if (language === "english") return `${r.graded} ${r.graded === 1 ? "question" : "questions"} graded — ${up} moved up, ${r.tally.lapse} to repeat`;
  return `${r.graded} ${r.graded === 1 ? "Frage" : "Fragen"} bewertet — ${up} aufgestiegen, ${r.tally.lapse} wiederholen`;
}

/** The kept images as stored JSON: over the budget an image is kept as its label only. */
function sketchesJson(s: CommitGradesInput["sketches"]): string | null {
  if (!s) return null;
  let used = 0;
  const out: Record<string, ({ label: string; data: string; mimeType: string } | { label: string; mimeType: string; dropped: true })[]> = {};
  for (const [qid, list] of Object.entries(s)) {
    for (const img of list) {
      const keep = used + img.data.length <= SKETCH_BUDGET;
      if (keep) used += img.data.length;
      (out[qid] ??= []).push(keep ? { label: img.label, data: img.data, mimeType: img.mimeType } : { label: img.label, mimeType: img.mimeType, dropped: true });
    }
  }
  return Object.keys(out).length ? JSON.stringify(out) : null;
}

/** Sketch retention (design §2.2): batches beyond the newest SKETCH_KEEP keep labels only. */
async function pruneSketches(userId: string): Promise<void> {
  const old = await prisma.conceptBatch.findMany({
    where: { userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: SKETCH_KEEP,
    select: { id: true, sketches: true },
  });
  for (const b of old) {
    if (!b.sketches || !b.sketches.includes('"data":')) continue;
    let stripped: string | null = null;
    try {
      const raw = JSON.parse(b.sketches) as Record<string, { label?: string; mimeType?: string }[]>;
      stripped = JSON.stringify(Object.fromEntries(Object.entries(raw).map(([q, list]) => [q, list.map((i) => ({ label: String(i.label ?? ""), mimeType: String(i.mimeType ?? ""), dropped: true }))])));
    } catch { /* unreadable: drop it whole */ }
    await prisma.conceptBatch.updateMany({ where: { id: b.id, userId }, data: { sketches: stripped } });
  }
}

/* ── Ride-along scores, promotions, SAME_AS ───────────────────────────────────────────────── */

interface RideEntry {
  score: number;
  questionId: string;
  /** The question's primary concept (the outcome line a promotion is shown on). */
  primary: string;
}

/**
 * Pushes this batch's ALSO scores onto each untracked ride concept (last RIDE_KEEP) by
 * compare-and-set, then: a SAME_AS repeat whose rides meet the trigger shortens its tracked
 * target (`src/lib/concepts/concept-store.ts › shortenSameAsTarget`) and has its scores
 * cleared; any other concept is promoted when `shouldPromote` says so
 * (`src/lib/concepts/concept-store.ts › trackConcept`, which clears the scores). Muted
 * concepts only collect scores. Returns the promotions.
 */
async function applyRides(userId: string, rides: Map<string, RideEntry[]>, now: Date, planning: Planning): Promise<{ id: string; name: string; primary: string }[]> {
  if (!rides.size) return [];
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { conceptACap: true } });
  const aCap = cfg?.conceptACap ?? A_CAP_DEFAULT;
  const out: { id: string; name: string; primary: string }[] = [];
  for (const [id, entries] of rides) {
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const row = await prisma.concept.findFirst({
        where: { id, userId },
        select: { id: true, name: true, tracked: true, trackedReason: true, sameAsId: true, rideScores: true, version: true, lecture: { select: { uploadId: true } } },
      });
      if (!row || row.tracked) break;
      let scores = rideScoresOf(row.rideScores);
      for (const e of entries) scores = pushRideScore(scores, { at: planning.today, score: e.score, questionId: e.questionId });
      const muted = row.trackedReason === "muted";
      if (!muted && rideTriggered(scores)) {
        if (row.sameAsId) {
          const target = await shortenSameAsTarget(userId, row.sameAsId, rideMean(scores) ?? 0, now, planning);
          if (target.tracked) scores = [];
        } else {
          const upload = row.lecture.uploadId;
          const [promoted, tracked] = await Promise.all([
            prisma.concept.count({ where: { userId, trackedReason: "promoted", lecture: { uploadId: upload } } }),
            prisma.concept.count({ where: { userId, tracked: true, lecture: { uploadId: upload } } }),
          ]);
          const verdict = shouldPromote({ rideScores: scores, muted, sameAsId: null, tracked: false, uploadAutoPromotions: promoted, uploadTrackedCount: tracked, aCap });
          if (verdict === "promote") {
            const done = await trackConcept(userId, id, "promoted", now, planning);
            if (done) { out.push({ id, name: row.name, primary: entries[entries.length - 1].primary }); break; }
            continue;
          }
        }
      }
      const cas = await prisma.concept.updateMany({
        where: { id, userId, version: row.version, tracked: false },
        data: { rideScores: JSON.stringify(scores), version: { increment: 1 } },
      });
      if (cas.count) break;
    }
  }
  return out;
}

/* ── Commit A ─────────────────────────────────────────────────────────────────────────────── */

/**
 * Commit A of a graded batch (design §4.3 step 4). Per judged answer one updateMany where
 * {id, claimJobId: batchId, status: "grading"} → graded (or void for PROBLEM: yes; void keeps
 * the answer and feedback but no score), keeping claimJobId for reconcile's liveness check;
 * every other claim of the batch goes back to open. Then per touched concept
 * `applyCycleOutcome` (a concept whose sibling slot is unanswered or void waits), ride
 * scores and promotions, one ReviewLog row per lecture with scored answers (source
 * "concepts"; level = the lowest pre-grading Stufe − 1, maintenance → 5/6; passed = the
 * lecture's mean mastery ≥ 80 and no core gap), the images and their retention, and the
 * batch row grading → graded with its outcomes JSON (ConceptOutcomeView[]).
 */
export async function commitGrades(input: CommitGradesInput): Promise<CommitGradesResult> {
  const { userId, batchId } = input;
  const now = input.now ?? new Date();
  const planning = planningFor(userId, now);
  const claimed = await prisma.conceptQuestion.findMany({
    where: { userId, claimJobId: batchId, status: "grading" },
    select: { id: true, conceptId: true, lectureId: true, cycle: true, slot: true, alsoTests: true },
  });
  const byId = new Map(claimed.map((q) => [q.id, q]));
  const snapshot = new Map((await prisma.concept.findMany({
    where: { userId, id: { in: [...new Set(claimed.map((q) => q.conceptId))] } },
    select: { id: true, name: true, level: true, phase: true, maintenance: true, subjectMain: true, lecture: { select: { id: true, title: true, subjectMain: true } } },
  })).map((c) => [c.id, c]));
  const alsoOf = new Map(claimed.map((q) => [q.id, stringList(q.alsoTests)]));
  const riderIds = [...new Set([...alsoOf.values()].flat())];
  const handleOf = new Map((riderIds.length ? await prisma.concept.findMany({ where: { userId, id: { in: riderIds } }, select: { id: true, handle: true } }) : [])
    .map((r) => [r.id, r.handle.trim().toUpperCase()]));

  // 1. grades: per question, only while this batch still holds the claim
  const landed: { q: (typeof claimed)[number]; e: GradeEntry; isVoid: boolean; also: Record<string, number> }[] = [];
  for (const e of input.graded) {
    const q = byId.get(e.questionId);
    if (!q || landed.some((l) => l.q.id === q.id)) continue;
    const isVoid = !!e.problem;
    const also: Record<string, number> = {};
    if (!isVoid) {
      const scores = new Map(Object.entries(e.also ?? {}).map(([k, v]) => [k.trim().toUpperCase(), v]));
      for (const rid of alsoOf.get(q.id) ?? []) {
        const v = scores.get(handleOf.get(rid) ?? "");
        if (typeof v === "number" && Number.isFinite(v)) also[rid] = clampScore(v);
      }
    }
    const res = await prisma.conceptQuestion.updateMany({
      where: { id: q.id, userId, claimJobId: batchId, status: "grading" },
      data: {
        status: isVoid ? "void" : "graded", answerText: e.answerText, mastery: isVoid ? null : clampScore(e.mastery),
        coreGap: isVoid ? null : !!e.coreGap, coreGapNote: isVoid ? null : e.coreGapNote?.trim() || null,
        alsoScores: isVoid ? null : JSON.stringify(also), feedback: e.feedback ?? "", model: input.model, gradedAt: now, batchId,
      },
    });
    if (res.count) landed.push({ q, e, isVoid, also });
  }
  const landedIds = new Set(landed.map((l) => l.q.id));
  const rest = claimed.filter((q) => !landedIds.has(q.id)).map((q) => q.id);
  const released = rest.length
    ? (await prisma.conceptQuestion.updateMany({
      where: { id: { in: rest }, userId, claimJobId: batchId, status: "grading" },
      data: { status: "open", claimJobId: null, claimedAt: null, batchId: null },
    })).count
    : 0;

  // 2. outcomes of every touched concept
  const outcomes: ConceptOutcomeView[] = [];
  const results = new Map<string, CycleOutcome>();
  const decidedConceptIds: string[] = [];
  const tally: CommitGradesResult["tally"] = { up: 0, skip: 0, maintain: 0, relearned: 0, lapse: 0, waiting: 0 };
  for (const conceptId of [...new Set(landed.map((l) => l.q.conceptId))]) {
    const snap = snapshot.get(conceptId);
    if (!snap) continue;
    const mine = landed.filter((l) => l.q.conceptId === conceptId);
    const scored = mine.filter((l) => !l.isVoid);
    const r = await applyCycleOutcome(userId, conceptId, mine[0].q.cycle, now, {
      nextFocus: scored.map((l) => l.e.nextFocus?.trim() ?? "").filter(Boolean).pop() ?? null, planning, before: stateView(snap),
    });
    results.set(conceptId, r);
    if (r.status === "applied") decidedConceptIds.push(conceptId);
    tally[r.outcome ?? "waiting"]++;
    const own = scored.length ? Math.round(scored.reduce((s, l) => s + clampScore(l.e.mastery), 0) / scored.length) : null;
    outcomes.push({
      conceptId, conceptName: snap.name, lectureTitle: snap.lecture.title, subjectMain: snap.subjectMain,
      outcome: r.outcome, mastery: r.outcome ? r.mastery : own, before: r.before, after: r.outcome ? r.after : null,
      nextDate: r.outcome && r.nextDate ? r.nextDate.toISOString() : null, examPulled: !!r.outcome && r.examPulled,
      promoted: [], leech: isLeech(r.lapseCount),
    });
  }

  // 3. ride-along scores → promotions and SAME_AS shortening
  const rides = new Map<string, RideEntry[]>();
  for (const l of landed) {
    for (const [rid, score] of Object.entries(l.also)) {
      rides.set(rid, [...(rides.get(rid) ?? []), { score, questionId: l.q.id, primary: l.q.conceptId }]);
    }
  }
  const promotions = await applyRides(userId, rides, now, planning);
  for (const p of promotions) outcomes.find((o) => o.conceptId === p.primary)?.promoted.push({ conceptId: p.id, name: p.name });

  // 4. one ReviewLog row per lecture with scored answers
  let reviewLogs = 0;
  const lectures = new Map<string, typeof landed>();
  for (const l of landed) {
    const lectureId = snapshot.get(l.q.conceptId)?.lecture.id;
    if (!l.isVoid && lectureId) lectures.set(lectureId, [...(lectures.get(lectureId) ?? []), l]);
  }
  for (const [lectureId, list] of lectures) {
    const lecture = snapshot.get(list[0].q.conceptId)?.lecture;
    if (!lecture) continue;
    const mean = Math.round(list.reduce((s, l) => s + clampScore(l.e.mastery), 0) / list.length);
    const conceptIds = [...new Set(list.map((l) => l.q.conceptId))];
    try {
      await prisma.reviewLog.create({
        data: {
          userId, subjectMain: lecture.subjectMain, subjectSub: lecture.title,
          level: Math.min(...conceptIds.map((id) => { const s = snapshot.get(id); return s ? reviewLevel(s) : 4; })),
          passed: mean >= PASS_PERCENT && !list.some((l) => l.e.coreGap),
          feedback: reviewFeedback(input.language, outcomes.filter((o) => conceptIds.includes(o.conceptId)), input.summary),
          itemId: lectureId, source: "concepts", completedAt: now,
        },
      });
      reviewLogs++;
    } catch (err) {
      console.error(`[concept-commit] ReviewLog for lecture ${lectureId} not written:`, err);
    }
  }

  // 5. the batch row, then image retention
  const graded = landed.filter((l) => !l.isVoid).length;
  const batch = await prisma.conceptBatch.updateMany({
    where: { id: batchId, userId, status: "grading" },
    data: {
      status: "graded", outcomes: JSON.stringify(outcomes), gradedCount: landed.length,
      summary: input.summary.trim() || null, sketches: sketchesJson(input.sketches),
    },
  });
  await pruneSketches(userId).catch((err) => console.error("[concept-commit] sketch retention failed:", err));
  return {
    graded, voided: landed.length - graded, released, decidedConceptIds,
    promotedConceptIds: promotions.map((p) => p.id),
    voidSlots: landed.filter((l) => l.isVoid).map((l) => ({ conceptId: l.q.conceptId, cycle: l.q.cycle, slot: l.q.slot })),
    outcomes, tally, reviewLogs, batchUpdated: batch.count > 0,
  };
}
