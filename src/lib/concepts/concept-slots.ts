/**
 * Konzept-Lernen question slots (docs/concepts.md §4 "Writer validation", §5 "Questions per
 * cycle", design §3.3, §4.3 stage 5, §4.4): slot state, which slots the writer fills in a
 * graded batch (decided cycles, promotions, void replacements, up to 10 repairs) and in a
 * refill (every debt), the writer's ITEM inputs, and commit B (saving what it wrote).
 *
 * Slot state is the latest rev per (cycle, slot) of the concept's CURRENT cycle: a slot is
 * question debt when it has no row or its latest rev is void or migrated (P11); every writer creates latest
 * rev + 1 (0 when none), so a unique-key clash (P2002) means another writer filled it.
 * Liveness of a run is its BackgroundJob heartbeat (pending/processing and beaten within
 * 3 × HEARTBEAT_MS + 60 s), never a claim's age. Server-only; no prompt text, no model call:
 * the writer call itself is `src/lib/quiz/concept-questions.ts`.
 */
import { isForeignKeyViolation, isUniqueViolation, prisma, readOrParts } from "@/lib/db";
import { HEARTBEAT_MS } from "@/lib/jobs/job-heartbeat";
import { parseCard, type ConceptCard, type Stufe } from "@/lib/concepts/concept-card";
import { MAX_WRITE_SLOTS, type ConceptQuestionKind } from "@/lib/concepts/concept-contract";
import { isLeech, rideCandidates, type Rank, type RideScore } from "@/lib/concepts/concept-ladder";
import type { WriterLecture, WriterSlot } from "@/lib/quiz/concept-questions";

/** A run whose job has not beaten for this long is dead (the quiz/submit STALE_JOB_MS rule). */
export const STALE_JOB_MS = 3 * HEARTBEAT_MS + 60 * 1000;
/** Concepts with current-cycle debt a graded batch's writer call repairs on the side. */
export const REPAIR_LIMIT = 10;
/** Write backoff: after this many consecutive failed writes … */
export const WRITE_BACKOFF_FAILS = 2;
/** … refill and repair skip the concept for this long. */
export const WRITE_BACKOFF_MS = 24 * 60 * 60 * 1000;
/** Earlier question texts the writer sees per concept (PREVIOUS). */
export const PREVIOUS_MAX = 6;

const stufe = (n: number): Stufe => Math.min(5, Math.max(1, Math.round(n))) as Stufe;

/* ── Liveness ─────────────────────────────────────────────────────────────────────────────── */

/** A job is live while pending/processing with a heartbeat younger than STALE_JOB_MS. */
export function jobIsLive(job: { status: string; updatedAt: Date } | null | undefined, now: Date): boolean {
  return !!job && (job.status === "pending" || job.status === "processing") && now.getTime() - job.updatedAt.getTime() <= STALE_JOB_MS;
}

/** The ids among `ids` whose BackgroundJob is live. */
export async function liveJobIds(ids: Iterable<string | null>, now: Date): Promise<Set<string>> {
  const list = [...new Set([...ids].filter((x): x is string => !!x))];
  if (!list.length) return new Set();
  const jobs = await prisma.backgroundJob.findMany({ where: { id: { in: list } }, select: { id: true, status: true, updatedAt: true } });
  return new Set(jobs.filter((j) => jobIsLive(j, now)).map((j) => j.id));
}

/** The user's live jobs of the given types (concept_grade, concept_questions, …). */
export async function liveJobsOfUser(userId: string, types: readonly string[], now: Date): Promise<{ id: string; type: string }[]> {
  const jobs = await prisma.backgroundJob.findMany({
    where: { userId, type: { in: [...types] }, status: { in: ["pending", "processing"] } },
    select: { id: true, type: true, status: true, updatedAt: true },
  });
  return jobs.filter((j) => jobIsLive(j, now)).map((j) => ({ id: j.id, type: j.type }));
}

/* ── Slot state ───────────────────────────────────────────────────────────────────────────── */

/** One question row of a concept's current cycle, as slot state and the deck read it. Never
 *  carries EXPECTED. */
export interface CycleRow {
  id: string;
  conceptId: string;
  lectureId: string;
  cycle: number;
  slot: number;
  rev: number;
  level: number;
  kind: string;
  text: string;
  status: string;
  claimJobId: string | null;
  mastery: number | null;
  coreGap: boolean | null;
  coreGapNote: string | null;
  gradedAt: Date | null;
}

const CYCLE_ROW_SELECT = {
  id: true, conceptId: true, lectureId: true, cycle: true, slot: true, rev: true, level: true, kind: true, text: true,
  status: true, claimJobId: true, mastery: true, coreGap: true, coreGapNote: true, gradedAt: true,
} as const;

/** The question rows of every given concept at its given cycle (OR queries in parts, `src/lib/db.ts › readOrParts`). */
export async function currentCycleRows(userId: string, concepts: readonly { id: string; cycle: number }[]): Promise<Map<string, CycleRow[]>> {
  const out = new Map<string, CycleRow[]>();
  const rows = await readOrParts(concepts.map((c) => ({ conceptId: c.id, cycle: c.cycle })),
    (OR) => prisma.conceptQuestion.findMany({ where: { userId, OR }, select: CYCLE_ROW_SELECT }));
  for (const r of new Map(rows.map((x) => [x.id, x])).values()) {
    const list = out.get(r.conceptId) ?? [];
    list.push(r);
    out.set(r.conceptId, list);
  }
  return out;
}

export interface SlotState {
  slot: number;
  /** The latest rev of the slot, or null when no row exists. */
  latest: CycleRow | null;
  /** No row, or the latest rev is void or migrated (a twin answered under engine "team" took the
   *  question, P11): the writer owes this slot a question — the refill writes its next rev. */
  debt: boolean;
  /** The rev a writer creates next (latest rev + 1, 0 when none). */
  nextRev: number;
}

/** Slot 1…cycleSize of one concept's current cycle. */
export function slotStates(cycleSize: number, rows: readonly CycleRow[]): SlotState[] {
  const out: SlotState[] = [];
  for (let slot = 1; slot <= Math.max(1, cycleSize); slot++) {
    let latest: CycleRow | null = null;
    for (const r of rows) if (r.slot === slot && (!latest || r.rev > latest.rev)) latest = r;
    out.push({ slot, latest, debt: !latest || latest.status === "void" || latest.status === "migrated", nextRev: latest ? latest.rev + 1 : 0 });
  }
  return out;
}

/** Every slot's latest rev is graded: the cycle can be decided. */
export function cycleComplete(states: readonly SlotState[]): boolean {
  return states.length > 0 && states.every((s) => s.latest?.status === "graded");
}

/** The kind of the concept's current-cycle questions, derived from its state (never stored). */
export function conceptKind(c: { phase: string; level: number; maintenance: number; lastOutcome: string | null }): ConceptQuestionKind {
  if (c.phase === "relearn") return "relearn";
  if (c.lastOutcome === null) return "first";
  return c.level >= 5 && c.maintenance > 0 ? "maintenance" : "normal";
}

/** Write backoff: 2 consecutive failed writes and the last one less than 24 h ago. */
export function inWriteBackoff(c: { writeFailCount: number; lastWriteFailAt: Date | null }, now: Date): boolean {
  return c.writeFailCount >= WRITE_BACKOFF_FAILS && !!c.lastWriteFailAt && now.getTime() - c.lastWriteFailAt.getTime() < WRITE_BACKOFF_MS;
}

/** The partner handles an upload stored in the card JSON (`concept-store.ts › NewConcept`). */
export function partnerHandlesOf(cardJson: string): string[] {
  try {
    const raw = JSON.parse(cardJson) as { partners?: unknown };
    return Array.isArray(raw.partners) ? raw.partners.map(String) : [];
  } catch {
    return [];
  }
}

/** Parsed ride scores; a corrupt column reads as none. */
export function rideScoresOf(json: string): RideScore[] {
  try {
    const raw = JSON.parse(json) as unknown;
    return Array.isArray(raw)
      ? raw.flatMap((r) => (r && typeof r.at === "number" && typeof r.score === "number" ? [{ at: r.at, score: r.score, questionId: String(r.questionId ?? "") }] : []))
      : [];
  } catch {
    return [];
  }
}

function safeCard(json: string): ConceptCard | null {
  try {
    return parseCard(json);
  } catch (err) {
    console.error("[concept-slots] unreadable card skipped:", err instanceof Error ? err.message : err);
    return null;
  }
}

/* ── Writer plan (stage 5 and refill) ─────────────────────────────────────────────────────── */

/** Where one written question lands (the DB coordinates of its slot). */
export interface SlotTarget {
  /** The writer's ITEM id (S1…). */
  item: string;
  conceptId: string;
  lectureId: string;
  cycle: number;
  slot: number;
  rev: number;
  level: Stufe;
  kind: ConceptQuestionKind;
  /** ALSO candidate handle → concept id (the written question's alsoTests). */
  alsoIds: Record<string, string>;
}

export type SlotReason = "decided" | "promoted" | "void" | "repair" | "debt";

export interface WriterPlan {
  lectures: WriterLecture[];
  slots: WriterSlot[];
  /** One per slot, same order, same item ids. */
  targets: SlotTarget[];
  /** Why each concept is in the call. */
  reasons: Record<string, SlotReason>;
  /** Concepts left out: in backoff, claimed by another live run (a grading claim, or an
   *  upload still writing its first questions), over the slot cap, or all repairs while a
   *  refill or another grading batch of the user runs. */
  skipped: { backoff: number; claimed: number; overflow: number; refillLive: boolean; batchLive: boolean };
}

const PLAN_CONCEPT_SELECT = {
  id: true, handle: true, name: true, rank: true, level: true, phase: true, maintenance: true, lapseCount: true,
  lastOutcome: true, lastMastery: true, lastGapNote: true, nextFocus: true, card: true, cycle: true, cycleSize: true,
  writeFailCount: true, lectureId: true, tracked: true,
  lecture: { select: { id: true, title: true, summary: true, notation: true, uploadId: true } },
} as const;

/** The LAST_RESULT line of a concept (mastery, outcome, core-gap note, next focus), or null
 *  before its first decided cycle. Machine labels stay English, as every writer input. */
export function lastResultLine(c: { lastOutcome: string | null; lastMastery: number | null; lastGapNote: string | null; nextFocus: string | null }): string | null {
  if (!c.lastOutcome) return null;
  return `mastery ${c.lastMastery ?? "-"} %; outcome ${c.lastOutcome}; core gap: ${c.lastGapNote?.trim() || "-"}; next focus: ${c.nextFocus?.trim() || "-"}`;
}

/** The upload run's BackgroundJob type (`src/app/api/concepts/upload/route.ts › POST`); every
 *  lecture of the upload stores its id as uploadId. */
const UPLOAD_JOB_TYPE = "concept_upload";

/**
 * Concepts (tracked) with current-cycle debt, oldest next date first, minus backoff, live
 * grading claims and the concepts of an upload whose job is still live: between its commit 1
 * and commit 2 that run's own first-questions call writes them, so a second writer would pay
 * for the same slots and leave the upload's commit 2 with nothing to save.
 */
async function debtCandidates(userId: string, now: Date, exclude: ReadonlySet<string>, limit: number): Promise<{ ids: string[]; backoff: number; claimed: number }> {
  const concepts = await prisma.concept.findMany({
    where: { userId, tracked: true, nextReviewDate: { not: null } },
    orderBy: [{ nextReviewDate: "asc" }, { createdAt: "asc" }],
    select: { id: true, cycle: true, cycleSize: true, writeFailCount: true, lastWriteFailAt: true, lecture: { select: { uploadId: true } } },
  });
  const uploading = new Set((await liveJobsOfUser(userId, [UPLOAD_JOB_TYPE], now)).map((j) => j.id));
  const pool = concepts.filter((c) => !exclude.has(c.id));
  const rows = await currentCycleRows(userId, pool);
  const withDebt = pool.filter((c) => slotStates(c.cycleSize, rows.get(c.id) ?? []).some((s) => s.debt));
  const claims = await prisma.conceptQuestion.findMany({
    where: { userId, status: "grading", conceptId: { in: withDebt.map((c) => c.id) } },
    select: { conceptId: true, claimJobId: true },
  });
  const live = await liveJobIds(claims.map((c) => c.claimJobId), now);
  const claimedIds = new Set(claims.filter((c) => c.claimJobId && live.has(c.claimJobId)).map((c) => c.conceptId));
  let backoff = 0;
  let claimed = 0;
  const ids: string[] = [];
  for (const c of withDebt) {
    if (inWriteBackoff(c, now)) { backoff++; continue; }
    if (claimedIds.has(c.id) || uploading.has(c.lecture.uploadId)) { claimed++; continue; }
    if (ids.length < limit) ids.push(c.id);
  }
  return { ids, backoff, claimed };
}

/**
 * Builds the writer's inputs for the given concepts, in order: per concept every debt slot of
 * its current cycle (a cycle is never split; one that does not fit the slot cap is left for
 * later), with the card, PLAN_FOR_LEVEL (the writer reads it off the card), the partners'
 * short cards, PREVIOUS (the last 6 question texts), LAST_RESULT, ALSO candidates (Stufe ≥ 2,
 * never for relearn), CHANGE_REPRESENTATION for a leech and the relaxed near-duplicate check
 * after 2 failed writes. SLOT/COUNT number the concept's slots inside this call.
 */
async function buildPlan(userId: string, ordered: readonly { id: string; reason: SlotReason }[], maxSlots: number): Promise<WriterPlan> {
  const plan: WriterPlan = { lectures: [], slots: [], targets: [], reasons: {}, skipped: { backoff: 0, claimed: 0, overflow: 0, refillLive: false, batchLive: false } };
  if (!ordered.length) return plan;
  const rowsById = new Map((await prisma.concept.findMany({
    where: { userId, id: { in: ordered.map((o) => o.id) }, tracked: true },
    select: PLAN_CONCEPT_SELECT,
  })).map((r) => [r.id, r]));
  const concepts = ordered.flatMap((o) => { const r = rowsById.get(o.id); return r ? [{ ...r, reason: o.reason }] : []; });
  const cycleRows = await currentCycleRows(userId, concepts);
  const uploads = [...new Set(concepts.map((c) => c.lecture.uploadId))];
  // Lane "ladder" only: a rebuilt lecture's lane-"team" units (Nachbauen, P11) never ride along or resolve as partners.
  const siblings = await prisma.concept.findMany({
    where: { userId, lane: "ladder", lecture: { uploadId: { in: uploads } } },
    select: { id: true, handle: true, name: true, rank: true, tracked: true, trackedReason: true, rideScores: true, card: true, lecture: { select: { uploadId: true } } },
  });
  const lectureIds = new Map<string, string>();
  for (const c of concepts) {
    const debts = slotStates(c.cycleSize, cycleRows.get(c.id) ?? []).filter((s) => s.debt);
    if (!debts.length) continue;
    if (plan.slots.length + debts.length > maxSlots) { plan.skipped.overflow++; continue; }
    const card = safeCard(c.card);
    if (!card) continue;
    const previous = (await prisma.conceptQuestion.findMany({
      where: { userId, conceptId: c.id }, orderBy: [{ createdAt: "desc" }, { rev: "desc" }], take: PREVIOUS_MAX, select: { text: true },
    })).map((q) => q.text);
    const kind = conceptKind(c);
    const level = stufe(c.level);
    const upload = siblings.filter((s) => s.lecture.uploadId === c.lecture.uploadId);
    const byHandle = new Map(upload.map((s) => [s.handle, s]));
    const partnerRows = partnerHandlesOf(c.card).flatMap((h) => { const p = byHandle.get(h); return p && p.id !== c.id ? [p] : []; });
    const partners = partnerRows.slice(0, 3).flatMap((p) => { const pc = safeCard(p.card); return pc ? [{ name: p.name, card: pc }] : []; });
    const pool = upload.map((s) => ({ ...s, rank: s.rank as Rank, muted: s.trackedReason === "muted", rideScores: rideScoresOf(s.rideScores) }));
    const riders = rideCandidates({ id: c.id, level, kind, partnerIds: partnerRows.map((p) => p.id) }, pool, 3)
      .flatMap((r) => { const rc = safeCard(r.card); return rc ? [{ handle: r.handle, name: r.name, card: rc, id: r.id }] : []; });
    if (!lectureIds.has(c.lectureId)) {
      lectureIds.set(c.lectureId, `L${lectureIds.size + 1}`);
      plan.lectures.push({ id: lectureIds.get(c.lectureId) as string, title: c.lecture.title, summary: c.lecture.summary, notation: c.lecture.notation });
    }
    plan.reasons[c.id] = c.reason;
    debts.forEach((s, i) => {
      const item = `S${plan.slots.length + 1}`;
      plan.slots.push({
        item, handle: c.handle, conceptName: c.name, lectureId: lectureIds.get(c.lectureId) as string,
        stufe: level, kind, slot: (i + 1) as 1 | 2, count: debts.length as 1 | 2, card, partners, previous,
        lastResult: lastResultLine(c), alsoCandidates: riders.map(({ handle, name, card: rc }) => ({ handle, name, card: rc })),
        changeRepresentation: isLeech(c.lapseCount), relaxDuplicates: c.writeFailCount >= WRITE_BACKOFF_FAILS,
      });
      plan.targets.push({
        item, conceptId: c.id, lectureId: c.lectureId, cycle: c.cycle, slot: s.slot, rev: s.nextRev, level, kind,
        alsoIds: Object.fromEntries(riders.map((r) => [r.handle, r.id])),
      });
    });
  }
  return plan;
}

export interface CollectWriterOptions {
  /** The calling batch's own job id: its liveness never blocks its repair. */
  batchId?: string | null;
  /** Concepts whose cycle THIS run's compare-and-set decided (commitGrades). */
  decidedConceptIds: readonly string[];
  /** B/C concepts promoted in this batch. */
  promotedConceptIds: readonly string[];
  /** Slots the grader voided in this batch (replaced by the next rev). */
  voidSlots: readonly { conceptId: string }[];
  repairLimit?: number;
  maxSlots?: number;
  now?: Date;
}

/**
 * Stage 5 of a graded batch: decided cycles, then promotions, then void replacements, then up
 * to `repairLimit` other tracked concepts with current-cycle debt (oldest next date first),
 * at most `maxSlots` slots. Repair skips concepts in write backoff, concepts with a question
 * claimed by another live run, the concepts of an upload still writing its first questions,
 * and every concept while a concept_questions job or another concept_grade job of the user is
 * live: that batch writes what it decided, voided or promoted itself (its graded rows no
 * longer show as claims), so repairing them here would pay for the same slot twice.
 */
export async function collectWriterSlots(userId: string, opts: CollectWriterOptions): Promise<WriterPlan> {
  const now = opts.now ?? new Date();
  const ordered: { id: string; reason: SlotReason }[] = [];
  const seen = new Set<string>();
  const push = (id: string, reason: SlotReason) => { if (!seen.has(id)) { seen.add(id); ordered.push({ id, reason }); } };
  for (const id of opts.decidedConceptIds) push(id, "decided");
  for (const id of opts.promotedConceptIds) push(id, "promoted");
  for (const v of opts.voidSlots) push(v.conceptId, "void");
  const live = await liveJobsOfUser(userId, ["concept_questions", "concept_grade"], now);
  const refillLive = live.some((j) => j.type === "concept_questions");
  const batchLive = live.some((j) => j.type === "concept_grade" && j.id !== opts.batchId);
  let backoff = 0;
  let claimed = 0;
  const limit = opts.repairLimit ?? REPAIR_LIMIT;
  if (!refillLive && !batchLive && limit > 0) {
    const repair = await debtCandidates(userId, now, seen, limit);
    for (const id of repair.ids) push(id, "repair");
    backoff = repair.backoff;
    claimed = repair.claimed;
  }
  const plan = await buildPlan(userId, ordered, opts.maxSlots ?? MAX_WRITE_SLOTS);
  plan.skipped = { ...plan.skipped, backoff, claimed, refillLive, batchLive };
  return plan;
}

/**
 * A refill run (design §4.4): every tracked concept with current-cycle debt outside write
 * backoff, not claimed by a live grading run and not of a live upload, oldest next date first (so due concepts
 * come first), at most `maxSlots` slots. The caller is the refill's own single-flight job.
 */
export async function collectDebtSlots(userId: string, opts: { maxSlots?: number; now?: Date } = {}): Promise<WriterPlan> {
  const now = opts.now ?? new Date();
  const maxSlots = opts.maxSlots ?? MAX_WRITE_SLOTS;
  const debt = await debtCandidates(userId, now, new Set(), maxSlots);
  const plan = await buildPlan(userId, debt.ids.map((id) => ({ id, reason: "debt" as const })), maxSlots);
  plan.skipped = { ...plan.skipped, backoff: debt.backoff, claimed: debt.claimed };
  return plan;
}

/* ── Commit B ─────────────────────────────────────────────────────────────────────────────── */

/** One validated question for its slot. `also` = the ALSO handles the writer used. */
export interface SaveQuestion {
  target: SlotTarget;
  text: string;
  expected: string[];
  operation: string | null;
  angle: string;
  also: string[];
}

/** Pairs a writer result (`src/lib/quiz/concept-questions.ts › parseQuestions`) with the plan:
 *  every slot without a valid question is a debt. */
export function matchWritten(plan: WriterPlan, result: { questions: readonly { item: string; text: string; expected: string[]; operation: string | null; angle: string; also: string[] }[] }): { questions: SaveQuestion[]; debts: SlotTarget[] } {
  const byItem = new Map(plan.targets.map((t) => [t.item.toUpperCase(), t]));
  const questions: SaveQuestion[] = [];
  const done = new Set<string>();
  for (const q of result.questions) {
    const target = byItem.get(q.item.toUpperCase());
    if (!target || done.has(target.item)) continue;
    done.add(target.item);
    questions.push({ target, text: q.text, expected: q.expected, operation: q.operation, angle: q.angle, also: q.also });
  }
  return { questions, debts: plan.targets.filter((t) => !done.has(t.item)) };
}

export interface SavedSlots {
  saved: number;
  /** Another writer filled the slot first (P2002): not a failure. */
  duplicate: number;
  /** The concept is gone (its lecture was deleted, P2003) or not the user's. */
  gone: number;
  /** Other write failures: the slot stays debt. */
  failed: number;
  /** Slots still lacking after this save (debts + failed): ConceptBatch.missing. */
  missing: number;
}

/**
 * Commit B (and the refill's save): one create per slot at its rev, never throws. P2002 =
 * another writer filled the slot (ignored), P2003 = the concept cascaded away. A concept with
 * a debt or a failed write gets writeFailCount + 1 and lastWriteFailAt = now; a concept whose
 * every slot saved has its count reset to 0.
 */
export async function saveWrittenQuestions(
  userId: string,
  questions: readonly SaveQuestion[],
  debts: readonly SlotTarget[],
  opts: { batchId?: string | null; model?: string | null; now?: Date } = {},
): Promise<SavedSlots> {
  const now = opts.now ?? new Date();
  const out: SavedSlots = { saved: 0, duplicate: 0, gone: 0, failed: 0, missing: 0 };
  const failedConcepts = new Set(debts.map((d) => d.conceptId));
  const okConcepts = new Set<string>();
  const owned = new Set((await prisma.concept.findMany({
    where: { userId, id: { in: [...new Set(questions.map((q) => q.target.conceptId))] } },
    select: { id: true },
  }).catch(() => [])).map((r) => r.id));
  for (const q of questions) {
    const t = q.target;
    if (!owned.has(t.conceptId)) { out.gone++; continue; }
    try {
      await prisma.conceptQuestion.create({
        data: {
          userId, conceptId: t.conceptId, lectureId: t.lectureId, cycle: t.cycle, slot: t.slot, rev: t.rev,
          level: t.level, kind: t.kind, angle: q.angle || null, operation: q.operation,
          alsoTests: JSON.stringify(q.also.flatMap((h) => (t.alsoIds[h] ? [t.alsoIds[h]] : []))),
          text: q.text, expected: JSON.stringify(q.expected), status: "open",
        },
      });
      out.saved++;
      okConcepts.add(t.conceptId);
    } catch (err) {
      if (isUniqueViolation(err)) out.duplicate++;
      else if (isForeignKeyViolation(err)) out.gone++;
      else {
        out.failed++;
        failedConcepts.add(t.conceptId);
        console.error(`[concept-slots] question for ${t.conceptId} slot ${t.slot} rev ${t.rev} not saved${opts.batchId ? ` (batch ${opts.batchId})` : ""}:`, err);
      }
    }
  }
  out.missing = debts.length + out.failed;
  try {
    if (failedConcepts.size) {
      await prisma.concept.updateMany({ where: { userId, id: { in: [...failedConcepts] } }, data: { writeFailCount: { increment: 1 }, lastWriteFailAt: now } });
    }
    const reset = [...okConcepts].filter((id) => !failedConcepts.has(id));
    if (reset.length) await prisma.concept.updateMany({ where: { userId, id: { in: reset }, writeFailCount: { gt: 0 } }, data: { writeFailCount: 0 } });
  } catch (err) {
    console.error("[concept-slots] writeFailCount bookkeeping failed:", err);
  }
  return out;
}
