/**
 * His existing ladder rows under the Konzept-Lernen team engine (book §5.6, §3.4, D5; P11): the
 * heals of a deck read under engine "team" adopt every tracked ladder concept (a core ConceptMemory
 * row with both instants copied, the depth dial seeded from its Stufe), twin each open current-cycle
 * ladder question as a legacy deep item, migrate a question once its twin's answer is graded,
 * propose the old SAME_AS repeats as merges and mute the P9b engine's member and set rows once;
 * „Einplanen“ on one he never tracked joins it on the team side alone (`adoptOnPlan`, P13).
 *
 * The ladder's columns are frozen: nothing here writes one (no Stufe, phase, cycle, date, exam
 * column, tracking, card or `version`), so flipping back to "ladder" resumes exactly where it
 * stood; a question moves only open → migrated, and only for a graded twin under engine "team".
 * A team date writer (root rule 4): an adopted core row's ladderDueDate and nextReviewDate are the
 * Concept's own instants (a planned one's its intake day). Root rule 5: row by row, P2002 = already there, a compare-and-set by a
 * guarded `updateMany`, never a `$transaction`; every query scoped by userId. Every heal is
 * idempotent, also under concurrent calls.
 */
// SECTIONS (grep "^// §"): §1 adoption · §2 twins · §3 questions · §4 proposals · §5 retirement
import { isForeignKeyViolation, isUniqueViolation, prisma } from "@/lib/db";
import { accessForUser } from "@/lib/access/access";
import { parseCard } from "@/lib/concepts/concept-card";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { seedDepthFromStufe } from "@/lib/concepts/concept-depth";
import { CARD_KINDS, cardKindOfLegacy, type CardKind } from "@/lib/concepts/concept-facts";
import { commitEdges, type EdgeWrite } from "@/lib/concepts/concept-graph-store";
import { depthTargetFor, type DepthForm, type ItemStatus } from "@/lib/concepts/concept-item-contract";
import type { ItemElement, ItemSecret, ItemTargets } from "@/lib/concepts/concept-item-types";
import { TWIN_SPENDING, setItemStatus } from "@/lib/concepts/concept-items-store";
import { ensureModuleCodes, moduleCodeFor } from "@/lib/concepts/concept-knowledge-store";
import { MEMORY_RULE_VERSION, seedCoreFromLadder } from "@/lib/concepts/concept-memory";
import { dateOf, dayOf } from "@/lib/concepts/concept-memory-events";
import { introduceUnits, retireMemberRows } from "@/lib/concepts/concept-memory-store";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { currentCycleRows, slotStates, type CycleRow } from "@/lib/concepts/concept-slots";

/** Ids one IN list names at most (chunked reads, never a `$transaction`). */
const ID_CHUNK = 400;
/** A concept he did not mute („Nicht mehr abfragen“ is sticky); a null reason is no mute. */
const NOT_MUTED = [{ trackedReason: null }, { trackedReason: { not: "muted" } }];

// §1 adoption

/** One call's work: concepts whose compare-and-set it won, core rows it created. */
export interface AdoptResult { adopted: number; cores: number }

/** The KIND an adopted concept keeps on the depth dial: any but Procedure, which has no depth forms
 *  (`concept-item-contract.ts › KIND_DEPTH_FORMS`) and whose deep item the night never writes — it
 *  becomes "Method". Adoption and Nachbauen's join (`concept-backfill-store.ts › enterBuild`) apply it. */
export function adoptedDialKind(kind: CardKind): CardKind {
  return kind === "Procedure" ? "Method" : kind;
}

/** The dial KIND of an adopted ladder concept: `concept-facts.ts › cardKindOfLegacy` through
 *  `adoptedDialKind` (a method with a worked example stays "Method"). */
export function legacyDialKind(kind: string, workedExample: string): CardKind {
  return adoptedDialKind(cardKindOfLegacy(kind, workedExample));
}

const ADOPT_SELECT = {
  id: true, lectureId: true, semester: true, subjectMain: true, handle: true, kind: true, card: true, cardKind: true, moduleCode: true,
  level: true, phase: true, maintenance: true, lapseCount: true, lastGradedAt: true, ladderDueDate: true, nextReviewDate: true,
  lecture: { select: { uploadId: true } },
} as const;

const handleNumber = (handle: string) => { const m = /\d+/.exec(handle); return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER; };
const asCardKind = (k: string | null): CardKind | null => ((CARD_KINDS as readonly string[]).includes(k ?? "") ? (k as CardKind) : null);
/** The v1 card's worked example; an unreadable card has none. */
function workedExampleOf(card: string): string {
  try { return parseCard(card).workedExample; } catch { return ""; }
}

/**
 * Adopts his tracked ladder concepts (book §5.6, D5 (a); every deck read under engine "team"):
 * module codes first (`ensureModuleCodes`), then each lane-"ladder" concept that is tracked, not
 * muted, not merged and not yet adopted, by upload and handle number:
 * (a) its core ConceptMemory row, seeded as `concept-memory-replay.ts › seedOf` re-seeds it
 *     (`seedCoreFromLadder` from the frozen Stufe, phase, maintenance and lapses), tier T1, the
 *     last review = lastGradedAt, ladderDueDate and nextReviewDate the Concept's SAME instants (null
 *     stays null), no exam window — created once (P2002 = it exists, never overwritten);
 * (b) ONE `updateMany` guarded by `dialsAdoptedAt` null (a concurrent call that lost counts
 *     nothing): Kern; the dial KIND (`legacyDialKind`) where cardKind is null — a stored Procedure (a
 *     Nachbauen mapped or built it as „Verfahren“ before he tracked it) becomes its `adoptedDialKind`,
 *     whatever card revision built it —; the module code only where it is empty; `depthFull` for the
 *     first `depth.fullPerLecture` concepts of the upload whose KIND is in `depth.fullKinds` (none by
 *     default, P3b erratum 2); the depth columns from `seedDepthFromStufe` as study-day starts; no
 *     route; `dialsAdoptedAt`. Never a ladder column, never `version`. Untracked B/C concepts get
 *     nothing (their facts come with Nachbauen).
 */
export async function adoptLegacyConcepts(userId: string, now: Date = new Date(), p: ConceptPolicy = CONCEPT_POLICY): Promise<AdoptResult> {
  const out: AdoptResult = { adopted: 0, cores: 0 };
  await ensureModuleCodes(userId);
  const rows = await prisma.concept.findMany({
    where: { userId, lane: "ladder", tracked: true, dialsAdoptedAt: null, mergedIntoId: null, OR: NOT_MUTED },
    select: ADOPT_SELECT,
  });
  if (!rows.length) return out;
  rows.sort((a, b) => (a.lecture.uploadId < b.lecture.uploadId ? -1 : a.lecture.uploadId > b.lecture.uploadId ? 1 : 0)
    || handleNumber(a.handle) - handleNumber(b.handle) || (a.id < b.id ? -1 : 1));
  // depth-4 slots per upload: those an earlier adoption gave out are taken
  const fullLeft = new Map<string, number>();
  if (p.depth.fullPerLecture > 0) {
    const uploads = [...new Set(rows.map((r) => r.lecture.uploadId))];
    const taken = await prisma.concept.findMany({
      where: { userId, lane: "ladder", depthFull: true, dialsAdoptedAt: { not: null }, lecture: { uploadId: { in: uploads } } },
      select: { lecture: { select: { uploadId: true } } },
    });
    for (const u of uploads) fullLeft.set(u, p.depth.fullPerLecture - taken.filter((t) => t.lecture.uploadId === u).length);
  }
  const codes = new Map<string, Promise<string>>();
  const moduleOf = (c: { semester: number; subjectMain: string; moduleCode: string }): Promise<string> => {
    if (c.moduleCode) return Promise.resolve(c.moduleCode);
    const key = `${c.semester}|${c.subjectMain}`;
    let hit = codes.get(key);
    if (!hit) codes.set(key, (hit = moduleCodeFor(userId, c.semester, c.subjectMain)));
    return hit;
  };
  for (const c of rows) {
    const stored = asCardKind(c.cardKind);
    // [P11 review COR-01; r2 DS-01] never Procedure, whatever revision built it: an adopted Procedure core has no depth
    // form and the night writes it no deep item, so it would never be planned (an empty rebuild stays legacy for good)
    const kind = stored === null ? legacyDialKind(c.kind, workedExampleOf(c.card)) : adoptedDialKind(stored);
    const left = fullLeft.get(c.lecture.uploadId) ?? 0;
    const full = left > 0 && p.depth.fullKinds.includes(kind);
    if (full) fullLeft.set(c.lecture.uploadId, left - 1);
    const phase = c.phase === "relearn" ? "relearn" : "review";
    const lastDay = c.lastGradedAt ? studyDayNumber(c.lastGradedAt) : null;
    const s = seedCoreFromLadder(c.level, phase, c.maintenance, c.lapseCount, lastDay, dayOf(c.ladderDueDate), p.memory);
    const moduleCode = await moduleOf(c);
    try {
      await prisma.conceptMemory.create({
        data: {
          userId, conceptId: c.id, lectureId: c.lectureId, semester: c.semester, subjectMain: c.subjectMain, moduleCode, unitKind: "core", unitId: c.id,
          tier: "T1", phase: s.phase, stability: s.stability, reps: s.reps, lapses: s.lapses, sweepOnly: false, lastReviewAt: c.lastGradedAt,
          lastConfidence: s.lastConfidence, lastSource: null, lastForm: s.lastForm, lastCorrect: s.lastCorrect, highConfError: false,
          ladderDueDate: c.ladderDueDate, nextReviewDate: c.nextReviewDate, examId: null, ruleVersion: MEMORY_RULE_VERSION,
        },
      });
      out.cores++;
    } catch (err) {
      if (isForeignKeyViolation(err)) continue;   // the concept went with its lecture meanwhile
      if (!isUniqueViolation(err)) throw err;
    }
    const d = seedDepthFromStufe(c.level, phase, c.maintenance, depthTargetFor(kind, full, p.depth), lastDay);
    const cas = await prisma.concept.updateMany({
      where: { id: c.id, userId, lane: "ladder", tracked: true, dialsAdoptedAt: null },
      data: {
        kern: true, depthFull: full, ...(c.cardKind === null || (stored !== null && kind !== stored) ? { cardKind: kind } : {}), ...(c.moduleCode ? {} : { moduleCode }),
        depth: d.depth, depthPasses: d.passes, depthLastPassAt: dateOf(d.lastPassDay), depthLastDeepAt: dateOf(d.lastDeepDay),
        depthRoute: null, depthRoutePartnerId: null, depthRouteAt: null, depthLastForm: null, dialsAdoptedAt: now,
      },
    });
    out.adopted += cas.count;
  }
  return out;
}

/**
 * [P13 review DS-02] „Einplanen“ under engine "team" on a ladder concept he never tracked: it joins the depth dial on the
 * team side alone — ONE `updateMany` guarded by `tracked` false and `dialsAdoptedAt` null (a concurrent tap that lost
 * writes nothing): Kern, `kernLocked`, the dial KIND where cardKind is null or Procedure (`legacyDialKind` /
 * `adoptedDialKind`), the module code where empty, `dialsAdoptedAt`; its depth stays 0 like a fresh team Kern (it never
 * had a Stufe). Then — on every call, so a repeat finishes one a cut left out — its core row as a new unit
 * (`concept-memory-store.ts › introduceUnits`: phase new, both of its dates its intake day; P2002 = there). Never a ladder
 * column (tracking, Stufe, dates, exam columns, ride scores) or `version`: a flip back finds it untracked as before. True
 * when this call wrote (the adoption or the core row); false also for a concept that is not his, merged, team-lane or
 * tracked (the deck heal adopts those).
 */
export async function adoptOnPlan(userId: string, conceptId: string, now: Date = new Date()): Promise<boolean> {
  const c = await prisma.concept.findFirst({
    where: { id: conceptId, userId, lane: "ladder", tracked: false, mergedIntoId: null },
    select: { id: true, lectureId: true, semester: true, subjectMain: true, kind: true, card: true, cardKind: true, moduleCode: true, dialsAdoptedAt: true },
  });
  if (!c) return false;
  const moduleCode = c.moduleCode || await moduleCodeFor(userId, c.semester, c.subjectMain);
  let adopted = 0;
  if (!c.dialsAdoptedAt) {
    const stored = asCardKind(c.cardKind);
    const kind = stored === null ? legacyDialKind(c.kind, workedExampleOf(c.card)) : adoptedDialKind(stored);
    adopted = (await prisma.concept.updateMany({
      where: { id: c.id, userId, lane: "ladder", tracked: false, dialsAdoptedAt: null },
      data: { kern: true, kernLocked: true, ...(kind === stored ? {} : { cardKind: kind }), ...(c.moduleCode ? {} : { moduleCode }), dialsAdoptedAt: now },
    })).count;
  }
  const core = { unitKind: "core" as const, unitId: c.id, conceptId: c.id, lectureId: c.lectureId, semester: c.semester, subjectMain: c.subjectMain, moduleCode, tier: "T1" as const };
  return adopted + (await introduceUnits(userId, [core], now)).created > 0;
}

// §2 twins

/** A twin's dedupeKey is `legacy:<questionId>` (book §5.6). */
export const LEGACY_TWIN_PREFIX = "legacy:";

/** One call's work: twins created, retired and revived, questions migrated (step 1), and open
 *  questions left without a twin because they carry no EXPECTED line. */
export interface TwinResult { created: number; retired: number; revived: number; migrated: number; skipped: number }

const FORM_OF_OPERATION: ReadonlyMap<string, DepthForm> = new Map<string, DepthForm>([
  ["recall", "explain"], ["explanation", "explain"], ["comparison", "contrast"], ["differentiation", "contrast"], ["vignette", "vignette"],
  ["application", "vignette"], ["transfer", "transfer"], ["synthesis", "transfer"], ["integration", "transfer"], ["critique", "critique"],
]);
/** The statuses a twin is retired from. */
const RETIRABLE: readonly ItemStatus[] = ["live", "verifying"];

/** A twin's depth form (book §5.6): a relearn question → worked_contrast („Wiederholung“), else by
 *  its operation — recall/explanation → explain, comparison/differentiation → contrast,
 *  vignette/application → vignette, transfer/synthesis/integration → transfer, critique →
 *  critique; none or any other → explain. */
export function twinFormOf(q: { kind: string; operation: string | null }): DepthForm {
  if (q.kind === "relearn") return "worked_contrast";
  return FORM_OF_OPERATION.get((q.operation ?? "").trim().toLowerCase()) ?? "explain";
}

/** A twin's elements: one per EXPECTED line (a JSON string array) — E1…, no fact, core, kind
 *  "legacy" (the legacy grading mode reads them as the ladder grader read its points); none for
 *  "", unreadable JSON or no line. */
export function twinElementsOf(expected: string): ItemElement[] {
  let raw: unknown;
  try { raw = JSON.parse(expected); } catch { return []; }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => (typeof x === "string" && x.trim() ? [x.trim()] : []))
    .map((text, i) => ({ id: `E${i + 1}`, text, factIds: [], core: true, kind: "legacy" as const }));
}

type TwinConcept = { id: string; lectureId: string; semester: number; subjectMain: string; moduleCode: string; cardKind: string | null };

/** The twin of one open ladder question (book §5.6, spec §2): a live legacy deep item on the
 *  concept's core, at depth min(Stufe, 4), never a holdout; no card rev, run or exam format. */
function twinData(userId: string, c: TwinConcept, q: CycleRow, operation: string | null, elements: ItemElement[], now: Date) {
  const secret: ItemSecret = { family: "deep", elements, ruleOut: null };
  const targets: ItemTargets = { facts: [], sets: [], cores: [c.id], procedures: [], edges: [], primary: { kind: "core", id: c.id } };
  return {
    userId, dedupeKey: `${LEGACY_TWIN_PREFIX}${q.id}`, legacyQuestionId: q.id, semester: c.semester, subjectMain: c.subjectMain, moduleCode: c.moduleCode,
    lectureId: c.lectureId, conceptId: c.id, runId: null, family: "deep", lane: "depth", depth: Math.min(4, Math.max(1, q.level)),
    form: twinFormOf({ kind: q.kind, operation }), operation, cardKind: c.cardKind, examFormat: null, text: q.text, payload: "{}",
    secret: JSON.stringify(secret), targets: JSON.stringify(targets), cardRev: null, gradingMode: "legacy", status: "live", holdout: false,
    authorRole: "legacy", createdAt: now,
  };
}

/**
 * The twins of his open ladder questions (book §5.6, D5 (b); every deck read under engine "team"),
 * in this order:
 * (1) a twin answered and graded while his engine was "ladder" (the grade hook refused then)
 *     migrates its question if it is still open (`migrateTwinQuestion`);
 * (2) a live twin is retired — with NO reason (a reason marks a rejected deep draft) — when its
 *     question is not open, not its slot's latest rev or outside its concept's current cycle, or
 *     its concept is untracked, muted, merged or gone;
 * (3) each slot's latest rev that is open, of an adopted lane-"ladder" concept with a core row,
 *     gets its twin (`concept-slots.ts › currentCycleRows` + `› slotStates`), created row by row:
 *     P2002 = it exists in any status (never `upsertDrafts`, which rewrites a retired row). A
 *     question being graded waits for its batch; one without an EXPECTED line is skipped.
 *     [P11 review RQ-02] A twin step (2) retired (no reason) whose question is owed again — he
 *     tracked or unmuted its concept, a ladder batch let go of it — comes back `live` by one guarded
 *     `updateMany` (retired and still without a reason; only status and the item's own `version`)
 *     unless an answer of his spent it (`concept-items-store.ts › TWIN_SPENDING`: pending, graded or
 *     ungraded — the bank's rule); one retired WITH a reason (a report, a grader problem) never.
 * `now` is the twins' creation instant.
 */
export async function ensureLegacyTwins(userId: string, now: Date = new Date()): Promise<TwinResult> {
  const out: TwinResult = { created: 0, retired: 0, revived: 0, migrated: await catchUpMigrations(userId), skipped: 0 };
  const [twins, concepts] = await Promise.all([
    prisma.conceptItem.findMany({ where: { userId, legacyQuestionId: { not: null } }, select: { id: true, status: true, legacyQuestionId: true, rejectReason: true } }),
    prisma.concept.findMany({
      where: { userId, lane: "ladder", tracked: true, dialsAdoptedAt: { not: null }, mergedIntoId: null, OR: NOT_MUTED, memories: { some: { unitKind: "core" } } },
      select: { id: true, lectureId: true, semester: true, subjectMain: true, moduleCode: true, cardKind: true, cycle: true, cycleSize: true },
    }),
  ]);
  // the question each slot of his adopted concepts owes a twin for: its current cycle's latest rev, open
  const rows = await currentCycleRows(userId, concepts);
  const owed = new Map<string, { c: TwinConcept; q: CycleRow }>();
  for (const c of concepts) {
    for (const s of slotStates(c.cycleSize, rows.get(c.id) ?? [])) if (s.latest?.status === "open") owed.set(s.latest.id, { c, q: s.latest });
  }
  for (const t of twins) {
    if (!RETIRABLE.includes(t.status as ItemStatus) || (t.legacyQuestionId && owed.has(t.legacyQuestionId))) continue;
    if (await setItemStatus(userId, t.id, "retired", { from: RETIRABLE })) out.retired++;
  }
  const twinOf = new Map(twins.map((t) => [t.legacyQuestionId, t]));
  const asleep = [...owed.keys()].flatMap((id) => { const t = twinOf.get(id); return t?.status === "retired" && t.rejectReason === null ? [t.id] : []; });
  for (let i = 0; i < asleep.length; i += ID_CHUNK) {
    const ids = asleep.slice(i, i + ID_CHUNK);
    const answered = new Set((await prisma.conceptAttempt.findMany({ where: { userId, itemId: { in: ids }, status: { in: TWIN_SPENDING } }, select: { itemId: true } })).map((a) => a.itemId));
    const wake = ids.filter((id) => !answered.has(id));
    if (wake.length) out.revived += (await prisma.conceptItem.updateMany({ where: { userId, id: { in: wake }, status: "retired", rejectReason: null }, data: { status: "live", version: { increment: 1 } } })).count;
  }
  const missing = [...owed.keys()].filter((id) => !twinOf.has(id));
  const expected = new Map<string, { expected: string; operation: string | null }>();
  for (let i = 0; i < missing.length; i += ID_CHUNK) {
    const qs = await prisma.conceptQuestion.findMany({ where: { userId, id: { in: missing.slice(i, i + ID_CHUNK) } }, select: { id: true, expected: true, operation: true } });
    for (const q of qs) expected.set(q.id, q);
  }
  for (const id of missing) {
    const w = owed.get(id), x = expected.get(id);
    const elements = x ? twinElementsOf(x.expected) : [];
    if (!w || !x || !elements.length) { out.skipped++; continue; }
    try {
      await prisma.conceptItem.create({ data: twinData(userId, w.c, w.q, x.operation, elements, now) });
      out.created++;
    } catch (err) {
      if (!isUniqueViolation(err) && !isForeignKeyViolation(err)) throw err;   // there already, or its lecture went meanwhile
    }
  }
  return out;
}

// §3 questions

/**
 * The grade hook (book §5.6, D5 (b); `src/lib/team/team-grade-reducers.ts` after each deep grade
 * lands): his graded practice answer to a twin answered its ladder question, which moves open →
 * migrated by one guarded `updateMany` — every ladder reader filters open/grading/graded/void, so
 * it drops out, and the ladder's refill writes the slot's next rev (`concept-slots.ts ›
 * slotStates`). Only while his engine is "team" (read first): under "ladder" the question stays
 * open until the next heal under "team" (`ensureLegacyTwins` step 1). Never for a pending,
 * ungraded or void answer, a mock or an item that is no twin. True when this call migrated it.
 */
export async function migrateTwinQuestion(userId: string, attemptId: string): Promise<boolean> {
  if ((await accessForUser(userId)).conceptEngine !== "team") return false;
  const a = await prisma.conceptAttempt.findFirst({
    where: { id: attemptId, userId, mode: "practice", status: "graded" }, select: { item: { select: { legacyQuestionId: true } } },
  });
  const questionId = a?.item.legacyQuestionId;
  if (!questionId) return false;
  return (await prisma.conceptQuestion.updateMany({ where: { id: questionId, userId, status: "open" }, data: { status: "migrated" } })).count > 0;
}

/** Step (1) of `ensureLegacyTwins`: his open questions whose twin holds a graded practice answer
 *  (graded while the engine was "ladder"), each migrated through its first such answer. */
async function catchUpMigrations(userId: string): Promise<number> {
  const open = (await prisma.conceptQuestion.findMany({ where: { userId, status: "open" }, select: { id: true } })).map((q) => q.id);
  let migrated = 0;
  for (let i = 0; i < open.length; i += ID_CHUNK) {
    const graded = await prisma.conceptAttempt.findMany({
      where: { userId, mode: "practice", status: "graded", item: { legacyQuestionId: { in: open.slice(i, i + ID_CHUNK) } } },
      select: { id: true, item: { select: { legacyQuestionId: true } } }, orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
    });
    const first = new Map<string, string>();
    for (const a of graded) if (a.item.legacyQuestionId && !first.has(a.item.legacyQuestionId)) first.set(a.item.legacyQuestionId, a.id);
    for (const attemptId of first.values()) if (await migrateTwinQuestion(userId, attemptId)) migrated++;
  }
  return migrated;
}

// §4 proposals

/**
 * His old SAME_AS repeats as merge proposals (book §5.6, D5 (d), O11): each unmerged lane-"ladder"
 * concept whose `sameAsId` names another concept of his that is unmerged gets a proposed SAME_AS
 * edge repeat → original (origin "legacy", basis "name") that waits for his tap. ONE read of his
 * SAME_AS edges on those concepts skips a pair stored either way — an earlier proposal, or his
 * decision (accepted, applied, rejected, removed), which is never touched — so a second call
 * writes nothing. Returns the edges created.
 */
export async function proposeLegacySameAs(userId: string): Promise<number> {
  const repeats = await prisma.concept.findMany({ where: { userId, lane: "ladder", mergedIntoId: null, sameAsId: { not: null } }, select: { id: true, sameAsId: true } });
  const pairs = repeats.flatMap((r) => (r.sameAsId && r.sameAsId !== r.id ? [{ from: r.id, to: r.sameAsId }] : []));
  if (!pairs.length) return 0;
  const originals = new Set((await prisma.concept.findMany({
    where: { userId, mergedIntoId: null, id: { in: [...new Set(pairs.map((x) => x.to))] } }, select: { id: true },
  })).map((c) => c.id));
  const live = pairs.filter((x) => originals.has(x.to));
  if (!live.length) return 0;
  const ids = [...new Set(live.flatMap((x) => [x.from, x.to]))];
  const stored = await prisma.conceptEdge.findMany({
    where: { userId, type: "SAME_AS", OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] }, select: { fromId: true, toId: true },
  });
  const known = new Set(stored.flatMap((e) => [`${e.fromId}|${e.toId}`, `${e.toId}|${e.fromId}`]));
  const edges: EdgeWrite[] = live.filter((x) => !known.has(`${x.from}|${x.to}`))
    .map((x) => ({ fromId: x.from, toId: x.to, type: "SAME_AS", basis: "name", origin: "legacy", status: "proposed" }));
  return edges.length ? (await commitEdges(userId, edges)).created : 0;
}

// §5 retirement

/** The rows one retirement muted. */
export interface RetiredRows { facts: number; sets: number }

/** The users whose retirement this process saw mute nothing: none of their rows is left to mute. */
const RETIRED_USERS = new Set<string>();

/**
 * [P9c → P11] The P9b engine's member and set rows under the FID-5 rule, once per user before the
 * first plan under engine "team" (`concept-memory-store.ts › retireMemberRows`: muted only, both
 * dates and a set row's tier kept, idempotent, id-chunked). Null without a fact set of his (no
 * P9b-era row can exist), while a task of his is running or reducing (a card commit introduces by
 * the same rule mid-write; a later call retires), and once this process saw a call mute nothing.
 */
export async function transitionMemberRows(userId: string): Promise<RetiredRows | null> {
  if (RETIRED_USERS.has(userId)) return null;
  const [sets, busy] = await Promise.all([
    prisma.conceptFactSet.count({ where: { userId } }),
    prisma.conceptTask.count({ where: { userId, status: { in: ["running", "reducing"] } } }),
  ]);
  if (!sets || busy) return null;
  const res = await retireMemberRows(userId);
  if (!res.facts && !res.sets) RETIRED_USERS.add(userId);
  return res;
}
