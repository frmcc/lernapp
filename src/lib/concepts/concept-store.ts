/**
 * Konzept-Lernen writes (docs/concepts.md §3, §6): the upload's two commit points, the
 * lecture delete and the sweep of lectures a crashed upload left half-built.
 *
 * Root rules 4 and 5 hold for every writer here: a tracked concept always gets BOTH dates
 * (ladderDueDate = the pristine plan, nextReviewDate = the one the exam layer derives via
 * `src/lib/concepts/concept-schedule.ts`), and every many-row write is one statement or a
 * per-row compare-and-set loop, never a loop inside `$transaction` (the adapters hold one
 * global lock for a transaction). Every query is scoped by userId, so a foreign id reads as
 * absent. No prompt text, no model call. The tracking writers of the daily loop live here
 * too: `trackConcept` (promotion, "Einplanen") and `shortenSameAsTarget` (design §3.4, §3.8).
 *
 * Commit 1 (`createLectureWithConcepts`) is the point after which an upload is never lost:
 * its lectures are created "building", filled, and only then flipped to "ready"; a failure
 * in between deletes what it created, and a crash leaves "building" rows the next library
 * read sweeps (`sweepBuildingLectures`). Commit 2 (`saveFirstQuestions`) is idempotent per
 * slot: the unique (conceptId, cycle, slot, rev) key turns a repeated save into a no-op.
 */
import type { Prisma } from "@prisma/client";
import { isForeignKeyViolation, isUniqueViolation, prisma } from "@/lib/db";
import { deleteFile } from "@/lib/platform/blob-storage";
import { serializeCard, type ConceptCard } from "@/lib/concepts/concept-card";
import { berlinDateOfDay, studyDayNumber, studyTomorrow } from "@/lib/concepts/concept-days";
import { examDayFor, placeExamPulls } from "@/lib/concepts/concept-exam";
import { sameAsShortenDay } from "@/lib/concepts/concept-ladder";
import { archiveUrlsOf, deleteLectureKnowledge, lectureKnowledgeRefs, type LectureKnowledge } from "@/lib/concepts/concept-upload-store";
import { cancelRunsForLecture } from "@/lib/concepts/concept-team-runs";
import { finishLectureDelete, rehomeMergesBeforeDelete, rerenderAfterDelete } from "@/lib/concepts/concept-merge-rehome";
import {
  CAS_ATTEMPTS, PLANNER_SELECT, examConceptOf, examFieldsOf, moduleExam, modulePullLoad, movePulls, placementColumns, planningFor,
  type ExamColumns, type Planning,
} from "@/lib/concepts/concept-schedule";

/** A lecture still "building" this long after its creation belongs to a dead upload. */
export const BUILDING_STALE_MS = 15 * 60 * 1000;

type Rank = "A" | "B" | "C";

/** One topic of the upload: it becomes one ConceptLecture. */
export interface NewTopic {
  key: string;
  title: string;
  summary: string;
}

/** One concept as the upload's code decided it (after SAME_AS, the A cap and TWO_Q_CAP). */
export interface NewConcept {
  topic: string;
  handle: string;
  name: string;
  rank: Rank;
  rankBeforeSameAs: Rank | null;
  kind: string;
  /** True only for a kept TRICKY A concept (two first questions, ≤ 3 per upload). */
  tricky: boolean;
  tracked: boolean;
  cycleSize: 1 | 2;
  card: ConceptCard;
  /** The module's earlier concept this one repeats (SAME_AS), or null. */
  sameAsId: string | null;
  /** Handles (of this upload) of its CONFUSED_WITH, then DEPENDS_ON partners: stored in the
   *  card JSON as `partners` (parseCard ignores it) for the writer's PARTNERS and the
   *  ride-along order (`src/lib/concepts/concept-slots.ts › partnerHandlesOf`). */
  partners?: string[];
}

/** The stored card JSON: the v1 card, plus the partner handles when there are any. */
function cardJson(card: ConceptCard, partners: readonly string[] | undefined): string {
  return partners?.length ? JSON.stringify({ ...card, partners: [...partners] }) : serializeCard(card);
}

export interface NewUpload {
  userId: string;
  /** The concept_upload job id; every lecture of the upload shares it. */
  uploadId: string;
  semester: number;
  subjectMain: string;
  notation: string;
  /** The material's language (cards follow it). */
  language: string;
  /** The archive JSON, the same shape v1 writes; null when nothing was archived. */
  sourceMaterialContent: string | null;
  topics: NewTopic[];
  concepts: NewConcept[];
  now?: Date;
}

export interface CommittedUpload {
  lectures: { id: string; topic: string; title: string }[];
  /** handle → the stored concept. */
  concepts: Map<string, { id: string; lectureId: string }>;
  /** The tracked concepts' first date (both dates): the start of tomorrow in Berlin. */
  dueDate: Date;
}

/**
 * Commit point 1: one ConceptLecture per topic that has concepts, each lecture's concepts
 * in one createMany, then every lecture flipped to "ready". A concepts are tracked at Stufe
 * 1, cycle 1, with their cycle size, the ladder on Berlin tomorrow and the next date from
 * the exam layer (tomorrow lies before any future exam, so next = ladder; the placement
 * records the exam key); B/C concepts stay untracked with no dates. On any failure the
 * lectures created so far are deleted (their concepts cascade) and the error is rethrown,
 * so the upload persists nothing.
 */
export async function createLectureWithConcepts(u: NewUpload): Promise<CommittedUpload> {
  const now = u.now ?? new Date();
  const today = studyDayNumber(now);
  const dueDate = studyTomorrow(now);
  const topics = u.topics.filter((t) => u.concepts.some((c) => c.topic === t.key));
  if (!topics.length) throw new Error("createLectureWithConcepts: no topic holds a concept");
  const placed = await uploadPlacements(u, today, dueDate);
  const created: { id: string; topic: string; title: string }[] = [];
  try {
    for (const t of topics) {
      const row = await prisma.conceptLecture.create({
        data: {
          userId: u.userId,
          uploadId: u.uploadId,
          semester: u.semester,
          subjectMain: u.subjectMain,
          title: t.title,
          summary: t.summary,
          notation: u.notation,
          language: u.language,
          status: "building",
          sourceMaterialContent: u.sourceMaterialContent,
        },
        select: { id: true },
      });
      created.push({ id: row.id, topic: t.key, title: t.title });
    }
    const lectureOf = (topic: string) => (created.find((l) => l.topic === topic) ?? created[0]).id;
    for (const lecture of created) {
      const rows = u.concepts.filter((c) => lectureOf(c.topic) === lecture.id).map((c) => {
        const tracked = c.tracked && c.rank === "A";
        const exam = tracked ? placed.get(c.handle) : undefined;
        return {
          userId: u.userId,
          lectureId: lecture.id,
          semester: u.semester,
          subjectMain: u.subjectMain,
          handle: c.handle,
          name: c.name,
          rank: c.rank,
          rankBeforeSameAs: c.rankBeforeSameAs,
          kind: c.kind,
          tricky: tracked && c.tricky,
          card: cardJson(c.card, c.partners),
          sameAsId: c.sameAsId,
          tracked,
          trackedReason: tracked ? "rank" : null,
          level: 1,
          phase: "review",
          cycle: 1,
          cycleSize: tracked ? c.cycleSize : 1,
          ladderDueDate: tracked ? dueDate : null,
          nextReviewDate: tracked ? exam?.nextReviewDate ?? dueDate : null,
          examKey: exam?.examKey ?? null,
          examConsolidateDay: exam?.examConsolidateDay ?? null,
          examRefreshDay: exam?.examRefreshDay ?? null,
        };
      });
      if (rows.length) await prisma.concept.createMany({ data: rows });
    }
    const ids = created.map((l) => l.id);
    const stored = await prisma.concept.findMany({
      where: { userId: u.userId, lectureId: { in: ids } },
      select: { id: true, handle: true, lectureId: true },
    });
    await prisma.conceptLecture.updateMany({ where: { userId: u.userId, id: { in: ids } }, data: { status: "ready" } });
    return { lectures: created, concepts: new Map(stored.map((c) => [c.handle, { id: c.id, lectureId: c.lectureId }])), dueDate };
  } catch (err) {
    if (created.length) {
      await prisma.conceptLecture
        .deleteMany({ where: { userId: u.userId, id: { in: created.map((l) => l.id) } } })
        .catch((e) => console.error("[concept-store] cleanup after a failed commit 1 failed:", e));
    }
    throw err;
  }
}

/**
 * The exam layer's placement of the upload's tracked concepts (design §3.8, upload writer),
 * by handle. A failed exam lookup falls back to next = ladder (the next exam write or
 * grade re-plans), so it can never fail commit 1.
 */
async function uploadPlacements(u: NewUpload, today: number, dueDate: Date): Promise<Map<string, ExamColumns & { nextReviewDate: Date }>> {
  const out = new Map<string, ExamColumns & { nextReviewDate: Date }>();
  const tracked = u.concepts.filter((c) => c.tracked && c.rank === "A");
  if (!tracked.length) return out;
  try {
    const ladderDay = today + 1;
    const [exam, load] = await Promise.all([moduleExam(u.userId, u.semester, u.subjectMain, today), modulePullLoad(u.userId, u.semester, u.subjectMain)]);
    const plan = placeExamPulls(tracked.map((c) => ({
      id: c.handle, level: 1, maintenance: 0, ladderDay, lastReviewDay: null, lastMastery: null,
      examKey: null, consolidateDay: null, refreshDay: null, consolidatedDay: null, refreshedDay: null,
    })), exam, today, load.at);
    plan.placements.forEach((p, i) => out.set(tracked[i].handle, placementColumns(p, dueDate, ladderDay)));
  } catch (err) {
    console.warn("[concept-store] exam placement at upload failed — next = ladder:", err);
  }
  return out;
}

/** One first question, as the writer returned it and code validated it. */
export interface FirstQuestion {
  conceptId: string;
  slot: 1 | 2;
  text: string;
  /** The hidden EXPECTED points (stored as JSON, never sent to a client). */
  expected: string[];
  operation: string | null;
  angle: string;
}

export interface SavedQuestions {
  saved: number;
  /** The slot was already filled (P2002): another writer got there first. */
  duplicate: number;
  /** The concept is gone (its lecture was deleted, P2003) or not the user's. */
  gone: number;
  /** Any other write failure: the slot stays question debt. */
  failed: number;
}

/**
 * Commit point 2: one open ConceptQuestion per written slot at cycle 1, rev 0, kind
 * "first", Stufe 1. Never throws: a row that cannot be written leaves its slot as question
 * debt, which repair heals later (docs/concepts.md §6).
 */
export async function saveFirstQuestions(userId: string, questions: readonly FirstQuestion[]): Promise<SavedQuestions> {
  const out: SavedQuestions = { saved: 0, duplicate: 0, gone: 0, failed: 0 };
  if (!questions.length) return out;
  let owned: Map<string, string>;
  try {
    const rows = await prisma.concept.findMany({
      where: { userId, id: { in: [...new Set(questions.map((q) => q.conceptId))] } },
      select: { id: true, lectureId: true },
    });
    owned = new Map(rows.map((r) => [r.id, r.lectureId]));
  } catch (err) {
    console.error("[concept-store] saveFirstQuestions: concept lookup failed:", err);
    out.failed = questions.length;
    return out;
  }
  for (const q of questions) {
    const lectureId = owned.get(q.conceptId);
    if (!lectureId) { out.gone++; continue; }
    try {
      await prisma.conceptQuestion.create({
        data: {
          userId,
          conceptId: q.conceptId,
          lectureId,
          cycle: 1,
          slot: q.slot,
          rev: 0,
          level: 1,
          kind: "first",
          angle: q.angle || null,
          operation: q.operation,
          text: q.text,
          expected: JSON.stringify(q.expected),
          status: "open",
        },
      });
      out.saved++;
    } catch (err) {
      if (isUniqueViolation(err)) out.duplicate++;
      else if (isForeignKeyViolation(err)) out.gone++;
      else {
        out.failed++;
        console.error(`[concept-store] first question for ${q.conceptId} slot ${q.slot} not saved:`, err);
      }
    }
  }
  return out;
}

export interface DeletedLecture {
  uploadId: string;
  sourceMaterialContent: string | null;
  /** True while another lecture of the same upload still uses the archived material. */
  archiveStillUsed: boolean;
  /** Repeats (SAME_AS) of the deleted concepts that were re-tracked as A. */
  retracked: number;
}

export interface DeleteLectureOptions {
  /** The store's archive deletes: the upload's other source files, the material file when a delete stays unfinished,
   *  the lecture's stored Konzept videos (default `blob-storage.ts › deleteFile`). */
  removeFile?: (url: string) => Promise<void>;
}

/** The account's lecture delete running in this process, the next one chained after it (`› deleteLecture`). */
const deletesOf = new Map<string, Promise<DeletedLecture | null>>();

/**
 * Deletes one lecture of the user (its concepts and questions cascade) and reports whether
 * the upload's archive is still used by a sibling lecture, so the route deletes the blob
 * only for the last one. Every repeat of a deleted concept whose own rank before the SAME_AS
 * mapping was A is re-tracked (Stufe 1, both dates on Berlin tomorrow, as question debt);
 * a muted repeat stays muted, a tracked one keeps its ladder. Null when the lecture is not
 * the user's (the route's 404).
 *
 * Team engine (book §3.5): the cascade also takes the concepts' revisions, facts, sets,
 * procedures, edges and memory rows and the lecture's items with their attempts. Before the
 * row goes, the runs building it stop (`cancelRunsForLecture` reads the row), what a merge joined
 * is re-homed (P16, `concept-merge-rehome.ts › rehomeMergesBeforeDelete`: a merge target moves
 * onto a surviving source's lecture, an adopted ladder Kern source onto its target's, and a
 * survivor keeps what the lecture's facts stood for; engine "team" only and data-gated, no write
 * without a merge or under the ladder; not caught — a throw deletes nothing) and its units are
 * listed; afterwards `concept-upload-store.ts › deleteLectureKnowledge` removes what the cascade
 * cannot reach: facts
 * and sets a merge moved onto another lecture's concept with their memory rows, every other item
 * naming a unit of the lecture (→ stale), and with the upload's last lecture its sources (the
 * archive objects `sourceMaterialContent` names stay the route's); then each survivor's card is
 * re-rendered (`› rerenderAfterDelete`). A re-homed concept is never re-tracked as a repeat. A
 * failing re-render is logged, and so is a failing cleanup without a survivor: the lecture is gone
 * either way. [P16 review PRIORMUT-1, recheck] With a survivor a failed cleanup runs once more
 * (`› cleanUpAfterDelete`); the delete throws only while a fact or set of the lecture is still
 * left, which a re-render would give a row: the route's 500 (the material file goes first, as the
 * route would remove it), his row comes back, and a retry that finds no lecture finishes cleanup
 * and re-render (`› finishLectureDelete`: team only, data-gated; a failed finish throws too, the
 * next retry resumes). Otherwise the re-render runs over what the cleanup did. [SEC16R2V-1] One delete
 * per account at a time in this process (`deletesOf`): two overlapping ones read their merge gates
 * before each other's re-home, so the second's cascade could take a target the first moved onto
 * its lecture; a failed one releases the next. `opts.removeFile`: a seam for suites.
 */
export async function deleteLecture(userId: string, id: string, now: Date = new Date(), opts: DeleteLectureOptions = {}): Promise<DeletedLecture | null> {
  const prev = deletesOf.get(userId);
  const run = (prev ?? Promise.resolve()).then(() => undefined, () => undefined).then(() => deleteOneLecture(userId, id, now, opts));
  deletesOf.set(userId, run);
  try {
    return await run;
  } finally {
    if (deletesOf.get(userId) === run) deletesOf.delete(userId);
  }
}

async function deleteOneLecture(userId: string, id: string, now: Date, opts: DeleteLectureOptions): Promise<DeletedLecture | null> {
  const lecture = await prisma.conceptLecture.findFirst({
    where: { id, userId },
    select: { uploadId: true, sourceMaterialContent: true, concepts: { select: { id: true } } },
  });
  if (!lecture) {
    await finishLectureDelete(userId, id, now);   // a failed finish throws: the route's 500, his row comes back for the next retry
    return null;
  }
  await cancelRunsForLecture(userId, id, now).catch((e) => console.error(`[concept-store] stopping the runs of lecture ${id} failed:`, e));
  const rehome = await rehomeMergesBeforeDelete(userId, id, now);
  const knowledge = await lectureKnowledgeRefs(userId, id);
  // Its NotebookLM rows and Merkbilder cascade with it: their stored files are listed first and removed
  // once it is gone — a failure there is logged, never the delete's (the notebooks themselves stay in NotebookLM).
  const videoFiles = (await prisma.conceptNotebook.findMany({ where: { userId, lectureId: id, videoFile: { not: null } }, select: { videoFile: true } })
    .catch(() => [])).flatMap((r) => (r.videoFile ? [r.videoFile] : []));
  const imageFiles = (await prisma.conceptImage.findMany({ where: { userId, lectureId: id, imageFile: { not: null } }, select: { imageFile: true } })
    .catch(() => [])).flatMap((r) => (r.imageFile ? [r.imageFile] : []));
  const gone = await prisma.conceptLecture.deleteMany({ where: { id, userId } });
  if (!gone.count) return null;
  for (const r of await Promise.allSettled([...videoFiles, ...imageFiles].map((url) => (opts.removeFile ?? deleteFile)(url)))) {
    if (r.status === "rejected") console.error(`[concept-store] removing a stored media file of lecture ${id} failed:`, r.reason);
  }
  const siblings = await prisma.conceptLecture.count({ where: { userId, uploadId: lecture.uploadId } });
  const retracked = await retrackRepeats(userId, lecture.concepts.map((c) => c.id).filter((c) => !rehome.rehomed.includes(c)), now);
  const deleted: DeletedLecture = { uploadId: lecture.uploadId, sourceMaterialContent: lecture.sourceMaterialContent, archiveStillUsed: siblings > 0, retracked };
  if (knowledge) await cleanUpAfterDelete(userId, knowledge, deleted, rehome.survivors.length > 0, opts);
  await rerenderAfterDelete(userId, id, rehome.survivors, now).catch((e) => console.error(`[concept-store] re-rendering the cards after lecture ${id} failed:`, e));
  return deleted;
}

/**
 * `concept-upload-store.ts › deleteLectureKnowledge` after the cascade; a failure is logged. [P16 recheck] With a re-home
 * survivor a failed cleanup runs once more (it re-derives what is left from the rows: the first staled every item naming
 * a unit before it deleted one, facts last), and when a fact or set whose soft `lectureId` is the lecture is still left
 * after that (a failed count counts as left) it throws before the re-render, which would give one a row. The material
 * file goes first, as the route removes it: only with the upload's last lecture (the upload's ConceptSource rows, which
 * name the same objects, stay: the finish knows no upload; docs/concepts-graph.md OPEN 2). Without a survivor one
 * attempt, as at P15 (nothing to re-render).
 */
async function cleanUpAfterDelete(userId: string, refs: LectureKnowledge, deleted: DeletedLecture, survivor: boolean, opts: DeleteLectureOptions): Promise<void> {
  const id = refs.lectureId;
  let cause: unknown = null;
  const attempt = () => deleteLectureKnowledge(userId, refs, { lastOfUpload: !deleted.archiveStillUsed, sourceMaterialContent: deleted.sourceMaterialContent, removeFile: opts.removeFile })
    .then(() => true, (e: unknown) => { console.error(`[concept-store] cleaning up after lecture ${id} failed:`, e); cause = e; return false; });
  if ((await attempt()) || !survivor || (await attempt())) return;
  const where = { userId, lectureId: id };
  const left = await Promise.all([prisma.conceptFact.count({ where }), prisma.conceptFactSet.count({ where })]).then(([f, s]) => f + s > 0, () => true);
  if (!left) return;
  if (!deleted.archiveStillUsed) {
    const urls = [...new Set(archiveUrlsOf(deleted.sourceMaterialContent))];
    const results = await Promise.allSettled(urls.map((url) => (opts.removeFile ?? deleteFile)(url)));
    results.forEach((r, i) => { if (r.status === "rejected") console.error(`[concept-store] archive delete failed for ${urls[i]}:`, r.reason); });
  }
  throw new Error(`[concept-store] lecture ${id} is gone, but what its merges left on other concepts is not cleaned up — deleting it again finishes`, { cause });
}

/** Re-tracks the A repeats of deleted concepts, per row with a compare-and-set on version. */
async function retrackRepeats(userId: string, deletedIds: string[], now: Date): Promise<number> {
  if (!deletedIds.length) return 0;
  const repeatWhere: Prisma.ConceptWhereInput = {
    userId,
    // A team concept stays untracked forever (D4): only ladder-born repeats are re-tracked.
    lane: "ladder",
    sameAsId: { in: deletedIds },
    rankBeforeSameAs: "A",
    // Only an untracked repeat is re-tracked: one already on a ladder (step 6's
    // "Einplanen") keeps its Stufe and dates instead of restarting at Stufe 1.
    tracked: false,
    OR: [{ trackedReason: null }, { trackedReason: { not: "muted" } }],
  };
  const repeats = await prisma.concept.findMany({ where: repeatWhere, select: { id: true } });
  const due = studyTomorrow(now);
  let count = 0;
  for (const { id } of repeats) {
    for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
      const row = await prisma.concept.findFirst({ where: { ...repeatWhere, id }, select: { version: true } });
      if (!row) break;
      const cas = await prisma.concept.updateMany({
        where: { id, userId, version: row.version },
        data: {
          rank: "A", rankBeforeSameAs: null, sameAsId: null,
          tracked: true, trackedReason: "rank",
          level: 1, phase: "review", cycleSize: 1, rideScores: "[]",
          ladderDueDate: due, nextReviewDate: due,
          version: { increment: 1 },
        },
      });
      if (cas.count) { count++; break; }
    }
  }
  return count;
}

/**
 * Deletes the user's lectures still "building" BUILDING_STALE_MS after creation: an upload
 * that died inside commit 1. Runs before every library (and, from step 4, deck) read.
 */
export async function sweepBuildingLectures(userId: string, now: Date = new Date()): Promise<number> {
  const res = await prisma.conceptLecture.deleteMany({
    where: { userId, status: "building", createdAt: { lt: new Date(now.getTime() - BUILDING_STALE_MS) } },
  });
  return res.count;
}

/* ── Tracking writers of the daily loop (design §3.4, §3.8) ─────────────────────────────── */

export interface TrackResult {
  id: string;
  name: string;
  nextReviewDate: Date;
  /** The next date is an exam pull (earlier than the ladder). */
  examPulled: boolean;
}

/**
 * Tracks an untracked concept by compare-and-set on version (at most two re-read retries).
 * - "promoted" (ride-along scores, commit A): never a muted concept; a fresh start at Stufe
 *   1, phase review, cycle size 1, no last outcome (so its question is kind "first"), the
 *   ladder on Berlin tomorrow and the next date from the exam layer, with no question yet
 *   (question debt: the batch's writer call writes it). The
 *   cycle moves past any cycle that already holds questions, so an old open question never
 *   becomes due again by accident.
 * - "user" ("Einplanen", step 6): a concept that had dates gets them back unchanged with its
 *   open question (exactly reversible); a never-tracked one starts fresh as above.
 * Ride scores are cleared on every tracking change. Null when the concept is not the user's,
 * already tracked, muted (for "promoted"), born in a team upload (D4: `lane` "team" stays
 * untracked, its dials live in ConceptMemory) or the CAS kept losing.
 */
export async function trackConcept(userId: string, conceptId: string, reason: "promoted" | "user", now: Date = new Date(), planning?: Planning): Promise<TrackResult | null> {
  const plan = planning ?? planningFor(userId, now);
  const today = plan.today;
  const where: Prisma.ConceptWhereInput = {
    id: conceptId, userId, lane: "ladder", tracked: false,
    ...(reason === "promoted" ? { OR: [{ trackedReason: null }, { trackedReason: { not: "muted" } }] } : {}),
  };
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const row = await prisma.concept.findFirst({
      where,
      select: { ...PLANNER_SELECT, name: true, cycle: true, version: true, semester: true, subjectMain: true, nextReviewDate: true },
    });
    if (!row) return null;
    if (reason === "user" && row.ladderDueDate && row.nextReviewDate) {
      const cas = await prisma.concept.updateMany({
        where: { id: row.id, userId, version: row.version, tracked: false },
        data: { tracked: true, trackedReason: "user", rideScores: "[]", version: { increment: 1 } },
      });
      if (cas.count) return { id: row.id, name: row.name, nextReviewDate: row.nextReviewDate, examPulled: row.nextReviewDate < row.ladderDueDate };
      continue;
    }
    const maxQ = await prisma.conceptQuestion.aggregate({ where: { conceptId: row.id }, _max: { cycle: true } });
    const topCycle = maxQ._max.cycle;
    const cycle = topCycle !== null && topCycle >= row.cycle ? topCycle + 1 : row.cycle;
    const ladderDay = today + 1;
    const ladderDueDate = berlinDateOfDay(ladderDay);
    const { exam, load } = await plan.module(row.semester, row.subjectMain);
    const before = examFieldsOf(row);
    const p = examDayFor({ id: row.id, level: 1, maintenance: 0, ladderDay, lastReviewDay: null, lastMastery: null, ...before }, exam, today, load.at);
    const cols = placementColumns(p, ladderDueDate, ladderDay);
    const cas = await prisma.concept.updateMany({
      where: { id: row.id, userId, version: row.version, tracked: false },
      data: {
        tracked: true, trackedReason: reason, level: 1, phase: "review", maintenance: 0, lapseStreak: 0, lastOutcome: null,
        cycle, cycleSize: 1, rideScores: "[]", ladderDueDate, ...cols, version: { increment: 1 },
      },
    });
    if (cas.count) {
      movePulls(load, before, p);
      return { id: row.id, name: row.name, nextReviewDate: cols.nextReviewDate, examPulled: p.examPulled };
    }
  }
  return null;
}

/**
 * SAME_AS target shortening (design §3.4): when a repeat's rides meet the promotion rule, the
 * tracked target's ladder becomes min(ladder, today + the lapse gap of the ride mean), both
 * dates rewritten by compare-and-set (the next date re-planned by the exam layer). Returns
 * whether the target is tracked (the caller then clears the repeat's ride scores) and
 * whether its dates changed.
 */
export async function shortenSameAsTarget(userId: string, targetId: string, rideMeanValue: number, now: Date = new Date(), planning?: Planning): Promise<{ tracked: boolean; changed: boolean }> {
  const plan = planning ?? planningFor(userId, now);
  const today = plan.today;
  for (let attempt = 0; attempt < CAS_ATTEMPTS; attempt++) {
    const row = await prisma.concept.findFirst({
      where: { id: targetId, userId, tracked: true },
      select: { ...PLANNER_SELECT, version: true, semester: true, subjectMain: true },
    });
    const c = row ? examConceptOf(row) : null;
    if (!row || !c) return { tracked: false, changed: false };
    const ladderDay = sameAsShortenDay(c.ladderDay, today, rideMeanValue);
    if (ladderDay >= c.ladderDay) return { tracked: true, changed: false };
    const ladderDueDate = berlinDateOfDay(ladderDay);
    const { exam, load } = await plan.module(row.semester, row.subjectMain);
    const p = examDayFor({ ...c, ladderDay }, exam, today, load.at);
    const cas = await prisma.concept.updateMany({
      where: { id: row.id, userId, version: row.version, tracked: true },
      data: { ladderDueDate, ...placementColumns(p, ladderDueDate, ladderDay), version: { increment: 1 } },
    });
    if (cas.count) {
      movePulls(load, c, p);
      return { tracked: true, changed: true };
    }
  }
  return { tracked: true, changed: false };
}
