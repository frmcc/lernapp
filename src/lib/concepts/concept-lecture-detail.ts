/**
 * One lecture of the Konzept-Lernen library under the team engine (book §6.7, §6.1 „lectures“; P13): what GET
 * /api/concepts/lectures/[id] answers — its line of argument, exam hints and slide coverage, what he studies of its
 * upload, its concepts as typed cards (Kern first) with their partners, history, memory and depth dial, its facts and
 * lists with their slide sources and memory dots, the figure and picture facts awaiting his „Stimmt“ and its upload's
 * open number conflicts (`library-views.ts › LectureDetailView`); and the rules of the memory dots and the due veil
 * (`memoryStateView`, `dueOn`, pure).
 *
 * Reads only, every query scoped to the user. A unit still being built shows no facets, facts or lists; a conflicted
 * fact appears only as a side of its conflict (`concept-library-taps.ts › uploadConflicts`); never an item's text or key.
 * [owner, 2026-11-01] A row his „Nur T1“ module rests reads „ruht“ (`concept-t1-only.ts › restingRow`); its veil keeps the
 * row's own due day, so an item of a Runde already started is never shown unveiled.
 */
import type { ConceptMemory, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { adoptedDialKind, legacyDialKind } from "@/lib/concepts/concept-adopt";
import { isoOfDay } from "@/lib/concepts/concept-calendar";
import { parseCard, type ConceptCard } from "@/lib/concepts/concept-card";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import {
  CARD_KINDS, KIND_FACETS, isCoreFactOf, isTeachable, pictureRead, type AnchorLevel, type CardKind, type FactStatus, type FactType, type TypedCard,
} from "@/lib/concepts/concept-facts";
import { IMAGE_ANCHOR } from "@/lib/concepts/concept-image-facts";
import { depthTargetFor, passesNeeded, type Depth } from "@/lib/concepts/concept-item-contract";
import { factSources, lectureInfo } from "@/lib/concepts/concept-item-views";
import { IMAGE_TAP_OPEN, UNIT_BUILDING_STATES, handleNumber, uploadConflicts } from "@/lib/concepts/concept-library-taps";
import { predictedRecall, tierClassOf } from "@/lib/concepts/concept-memory";
import { dayOf, stateOf, type MemoryRow } from "@/lib/concepts/concept-memory-events";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { TeamStudiedView } from "@/lib/concepts/concept-team-contract";
import { studiedViews } from "@/lib/concepts/concept-team-studied";
import { readT1OnlySafely, restingRow } from "@/lib/concepts/concept-t1-only";
import { conceptMuted } from "@/lib/concepts/concept-tracking-rows";
import { parseTypedCard } from "@/lib/concepts/concept-typed-card";
import { examPhase } from "@/lib/concepts/concept-window";
import { goalViewsOf } from "@/lib/concepts/concept-goals";
import type { ConceptDetailView, DepthStateView, FactSetView, FactView, FacetView, LectureDetailView, MemoryStateView } from "@/lib/concepts/library-views";

// SECTIONS (grep "^// §"): §1 memory dots and the due veil · §2 the lecture's records · §3 cards · §4 the detail

const P = CONCEPT_POLICY;
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return (text ? (JSON.parse(text) as T) : fallback) ?? fallback; } catch { return fallback; }
};

// §1 memory dots and the due veil

/** A memory row as the library reads it: `concept-memory-events.ts › MemoryRow` and its mute. */
export type MemoryViewRow = MemoryRow & { muted: boolean };

/**
 * A memory unit's dot (book §6.7): no row, a muted or a sweep-only one → dormant („ruht“); then by phase — new, learning;
 * relearn or a last answer wrong → lapsed („zuletzt falsch“); review → secure („sitzt“) while its predicted recall on
 * study day `today` reaches its class's term target, else learning. `recallNow` (the card's four dots) only in review
 * and relearn; `nextDue` the study day its next review is planned for (none while muted: it is not asked); `lastReviewed`
 * the study day of its last answer.
 */
export function memoryStateView(row: MemoryViewRow | null | undefined, today: number): MemoryStateView {
  if (!row) return { state: "dormant", nextDue: null, recallNow: null, lastReviewed: null, lapses: 0 };
  const s = stateOf(row);
  const recall = s.phase === "review" || s.phase === "relearn" ? predictedRecall(s, today) : null;
  const next = row.muted ? null : dayOf(row.nextReviewDate);
  const state: MemoryStateView["state"] = row.muted || row.sweepOnly ? "dormant" : s.phase === "new" ? "new" : s.phase === "learning" ? "learning"
    : s.phase === "relearn" || row.lastCorrect === false ? "lapsed"
      : (recall ?? 0) >= P.memory.termTarget[tierClassOf(s.kind, s.tier)] ? "secure" : "learning";
  return {
    state, nextDue: next === null ? null : isoOfDay(next), recallNow: recall === null ? null : Math.round(recall * 100) / 100,
    lastReviewed: s.lastReviewDay === null ? null : isoOfDay(s.lastReviewDay), lapses: row.lapses,
  };
}

/** Is the row due by study day `today` (`dueToday`, the library's veil)? A muted row never is. */
export function dueOn(row: { muted: boolean; nextReviewDate: Date | null } | null | undefined, today: number): boolean {
  const day = row && !row.muted ? dayOf(row.nextReviewDate) : null;
  return day !== null && day <= today;
}

// §2 the lecture's records

type ArgumentStep = LectureDetailView["argument"][number]["step"];
const ARGUMENT_STEPS: readonly string[] = ["phenomenon", "theory", "study", "method", "application", "question", "position", "argument", "objection", "conclusion"];
/** German words a Reader may write for a step its prompt names in English
 *  (`src/lib/prompts/quiz-concept-read.prompt.ts › CONCEPT_READ` rule 4). */
const STEP_DE: Readonly<Record<string, ArgumentStep>> = {
  "phänomen": "phenomenon", theorie: "theory", studie: "study", methode: "method", anwendung: "application",
  frage: "question", einwand: "objection", schluss: "conclusion", schlussfolgerung: "conclusion", fazit: "conclusion",
};
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);
const pagesOf = (v: unknown): number[] => (Array.isArray(v) ? v.map(Number).filter((p) => Number.isInteger(p) && p > 0) : []);
const records = (stored: string): Record<string, unknown>[] => {
  const v = json<unknown>(stored, []);
  return Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === "object") : [];
};

/** His lecture's line of argument as the Reader stored it (`concept-reader-join.ts › ArgumentStep`): a step in another
 *  word is read as its English one (`STEP_DE`); an unknown step or an empty sentence is left out. */
export function argumentOf(stored: string): LectureDetailView["argument"] {
  return records(stored).flatMap((a) => {
    const word = String(a.step ?? "").normalize("NFC").trim().toLowerCase();
    const step = ARGUMENT_STEPS.includes(word) ? (word as ArgumentStep) : STEP_DE[word];
    const text = String(a.text ?? "").trim();
    return step && text ? [{ step, text, pages: pagesOf(a.pages) }] : [];
  });
}

/** „Klausurhinweise“: the located quotes the lecture stores as `{sourceId, page, quote}` (`concept-reader-join.ts ›
 *  JoinedTopic.examHints`); one without a quote is left out. */
export function examHintsOf(stored: string): LectureDetailView["examHints"] {
  return records(stored).flatMap((h) => {
    const quote = String(h.quote ?? "").trim();
    return quote ? [{ quote, page: count(h.page), sourceId: typeof h.sourceId === "string" && h.sourceId ? h.sourceId : null }] : [];
  });
}

/** The slide coverage its upload stored (`concept-upload-store.ts › computeAndStoreCoverage`): verified and dropped facts
 *  of this topic (`lectureShare`; the upload's when it has no share), the pages upload-wide; anything missing reads 0. */
export function coverageOf(stored: string, lectureId: string): LectureDetailView["coverage"] {
  const c = json<Record<string, unknown>>(stored, {});
  const shares = c.lectureShare && typeof c.lectureShare === "object" ? (c.lectureShare as Record<string, Record<string, unknown> | undefined>) : {};
  const share = shares[lectureId];
  return {
    verifiedFacts: count(share ? share.verified : c.factsVerified), droppedFacts: count(share ? share.dropped : c.factsDropped),
    textlessPages: count(c.textlessPages), contentPages: count(c.contentPages), coveredPages: count(c.coveredPages), figurePages: count(c.figurePages),
  };
}

// §3 cards

const CONCEPT_SELECT = {
  id: true, handle: true, name: true, kind: true, card: true, cardKind: true, cardRev: true, buildState: true, lane: true, kern: true,
  level: true, depth: true, depthPasses: true, depthFull: true, depthRoute: true, dialsAdoptedAt: true,
} as const;
type ConceptRow = Prisma.ConceptGetPayload<{ select: typeof CONCEPT_SELECT }>;
const FACT_SELECT = {
  id: true, conceptId: true, lectureId: true, text: true, page: true, ordinal: true, tier: true, status: true, type: true, facet: true,
  match: true, framed: true, risk: true, muted: true, setId: true, setPos: true, anchorKind: true, verifiedBy: true,
} as const;
type FactRow = Prisma.ConceptFactGetPayload<{ select: typeof FACT_SELECT }>;
type Revision = { conceptId: string; rev: number; reason: string; sourceId: string | null; note: string; createdAt: Date; card: TypedCard | null };
type Reason = ConceptDetailView["revisions"][number]["reason"];

/** Fact states the fact list shows: taught, waiting for a verdict, or waiting for his figure tap. */
const LISTED: ReadonlySet<string> = new Set(["verified", "anchored", "unverified", "figure_pending"]);
const REASONS: ReadonlySet<string> = new Set<Reason>(["build", "repair", "merge", "appeal", "fix", "backfill"]);
const tierNo = (t: string | null): 1 | 2 | 3 => (t === "T1" ? 1 : t === "T3" ? 3 : 2);
const asKind = (k: string | null): CardKind | null => ((CARD_KINDS as readonly string[]).includes(k ?? "") ? (k as CardKind) : null);
const taught = (f: FactRow): boolean => isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk });
const clampDepth = (d: number): DepthStateView["current"] => Math.max(0, Math.min(4, Math.round(d))) as DepthStateView["current"];
/** A ladder concept never adopted (no dial yet, P11): its Stufe stands in for the depth. */
const neverAdopted = (c: ConceptRow): boolean => c.lane === "ladder" && c.dialsAdoptedAt === null;

/** The v1 card of a ladder concept; an unreadable one is none (`concept-card.ts › parseCard` throws). */
function legacyCardOf(card: string): ConceptCard | null {
  try { return parseCard(card); } catch { return null; }
}
/** A stored typed card; an unreadable one is logged and shows as none. */
function typedCardOf(card: string, conceptId: string, rev: number): TypedCard | null {
  try { return parseTypedCard(card); } catch (err) {
    console.error(`[concept-lecture-detail] card rev ${rev} of ${conceptId} unreadable:`, err);
    return null;
  }
}

/** The facets of a card in `KIND_FACETS` order (one outside it after them), a line per fact still taught; a facet in its
 *  `empty` list has no line („nicht auf den Folien“); one with only facts waiting (a figure, a verdict) is left out. */
function facetsOf(card: TypedCard, facts: ReadonlyMap<string, FactRow>): FacetView[] {
  const rows = new Map(card.facets.map((r) => [r.facet, r.factIds]));
  const empty = new Set(card.empty);
  const own = KIND_FACETS[card.kind];
  return [...own, ...card.facets.map((r) => r.facet).filter((k) => !own.includes(k))].flatMap((key) => {
    const ids = rows.get(key);
    if (!ids) return empty.has(key) ? [{ key, lines: [] }] : [];
    const lines = ids.flatMap((id) => { const f = facts.get(id); return f && taught(f) ? [{ text: f.text, pages: f.page > 0 ? [f.page] : [], factIds: [id] }] : []; });
    return lines.length ? [{ key, lines }] : [];
  });
}

/** The note entry a merge revision names the unit it took in by (`concept-merge-apply.ts › mergedFromNote`, P15). */
const MERGED_FROM = "merged_from:";
/** The concept a merge revision took in (its note's `merged_from:<concept id>`), or null for any other revision. */
function mergedFromOf(r: { reason: string; note: string }): string | null {
  if (r.reason !== "merge") return null;
  const part = r.note.split(",").map((p) => p.trim()).find((p) => p.startsWith(MERGED_FROM));
  return part?.slice(MERGED_FROM.length) || null;
}

/** A concept's revisions newest first, each with the facts its card lists that the one before did not; „VL n“ from
 *  `lectureNoOf` (a merge revision's: the merged unit's lecture). */
function revisionViews(revs: readonly Revision[], lectureNoOf: (r: Revision) => number | null): ConceptDetailView["revisions"] {
  let before = new Set<string>();
  return revs.map((r) => {
    const ids = new Set(r.card ? [...r.card.facets.flatMap((x) => x.factIds), ...r.card.sets.flatMap((s) => s.memberIds)] : []);
    const newFacts = [...ids].filter((id) => !before.has(id)).length;
    before = ids;
    return { rev: r.rev, at: r.createdAt.toISOString(), reason: REASONS.has(r.reason) ? (r.reason as Reason) : "fix", lectureNo: lectureNoOf(r), newFacts, conflict: null };
  }).reverse();
}

/** The depth dial: a never-adopted ladder concept shows its Stufe (≤ 4); waiting = a Kern not on the dial yet. */
function depthOf(c: ConceptRow, kind: CardKind, frozen: boolean): DepthStateView {
  const current = clampDepth(neverAdopted(c) ? Math.min(c.level, 4) : c.depth);
  const target = depthTargetFor(kind, c.depthFull, P.depth);
  return {
    current, target, passes: Math.max(0, c.depthPasses), need: passesNeeded(Math.max(1, current) as Depth, target, P.depth),
    frozen, waiting: c.kern && current === 0, route: c.depthRoute,
  };
}

/** The first lecture of each revision source's upload, by source id (its „VL n“). */
async function sourceLectures(userId: string, sourceIds: readonly string[]): Promise<Map<string, string>> {
  const sources = sourceIds.length ? await prisma.conceptSource.findMany({ where: { userId, id: { in: [...new Set(sourceIds)] } }, select: { id: true, uploadId: true } }) : [];
  if (!sources.length) return new Map();
  const lectures = await prisma.conceptLecture.findMany({
    where: { userId, uploadId: { in: [...new Set(sources.map((s) => s.uploadId))] } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, uploadId: true },
  });
  return new Map(sources.flatMap((s) => { const l = lectures.find((x) => x.uploadId === s.uploadId); return l ? [[s.id, l.id] as const] : []; }));
}

// §4 the detail

/**
 * GET /api/concepts/lectures/[id] (book §6.7): the lecture of his with this id, or null (not his, gone).
 * - argument, `examHints` ({quote, page, sourceId}), `coverage` from its stored records (§2); `goals` = the lecturer's
 *   objectives and check questions it stores, with the names of its concepts that serve each (`concept-goals.ts ›
 *   goalViewsOf`, never an answer); `sourceId` = its upload's
 *   first file; `studied` = what he studies of its upload (its build run's `concept-team-studied.ts › studiedViews`).
 * - concepts: Kern first, then by handle. Facets from the latest card revision (§3); partners = his CONFUSED_WITH edges
 *   not rejected or removed; revisions newest first, „VL n“ of their source's upload (a merge revision: of the unit it
 *   took in, `merged_from:`); `memory` = the core row; the depth dial frozen in the module's freeze, eve and exam day
 *   (`concept-window.ts › examPhase` over his Exam rows); `muted`: `concept-tracking-rows.ts › conceptMuted` over its
 *   taught facts and core row (never a ladder column); `dueToday`: any unmuted row of it due; `legacyCard`: a ladder
 *   concept's v1 card before its typed one; `building`: pending or unbuilt.
 * - facts of built units (taught, waiting for a verdict or for his figure tap) with their sources; a fact carried by
 *   another row shows that row: a list element its list's, the Kern's sole core fact the core's. Lists with their
 *   members by position; `figures` = figure facts and picture facts awaiting his „Stimmt“; `conflicts` = its upload's
 *   open number conflicts, a lone side included — a group a merge spans with a side here too.
 */
export async function fetchLectureDetail(userId: string, lectureId: string, now: Date = new Date()): Promise<LectureDetailView | null> {
  const lecture = await prisma.conceptLecture.findFirst({
    where: { id: lectureId, userId },
    select: { id: true, uploadId: true, buildRunId: true, semester: true, subjectMain: true, argument: true, examHints: true, goals: true, coverage: true },
  });
  if (!lecture) return null;
  const today = studyDayNumber(now);
  const [concepts, source, exams, run, conflicts] = await Promise.all([
    prisma.concept.findMany({ where: { userId, lectureId, mergedIntoId: null }, select: CONCEPT_SELECT }),
    prisma.conceptSource.findFirst({ where: { userId, uploadId: lecture.uploadId }, orderBy: { ordinal: "asc" }, select: { id: true } }),
    prisma.exam.findMany({ where: { userId, semester: lecture.semester, subjectMain: lecture.subjectMain }, select: { date: true } }),
    prisma.conceptRun.findFirst({ where: { userId, id: lecture.buildRunId ?? lecture.uploadId }, select: { id: true, jobId: true, kind: true } }),
    uploadConflicts(userId, lecture.uploadId, 1),
  ]);
  concepts.sort((a, b) => Number(b.kern) - Number(a.kern) || handleNumber(a.handle) - handleNumber(b.handle) || cmp(a.handle, b.handle) || cmp(a.id, b.id));
  const ids = concepts.map((c) => c.id);
  const [facts, sets, rows, storedRevisions, edges, studied, t1] = await Promise.all([
    prisma.conceptFact.findMany({ where: { userId, conceptId: { in: ids } }, select: FACT_SELECT }),
    prisma.conceptFactSet.findMany({ where: { userId, conceptId: { in: ids }, status: { not: "dropped" } }, select: { id: true, conceptId: true, handle: true, name: true, ordered: true, tier: true, muted: true } }),
    prisma.conceptMemory.findMany({ where: { userId, conceptId: { in: ids } } }),
    prisma.conceptCardRevision.findMany({ where: { userId, conceptId: { in: ids } }, orderBy: { rev: "asc" }, select: { conceptId: true, rev: true, card: true, reason: true, sourceId: true, note: true, createdAt: true } }),
    // [owner, 2026-10-20] no „Verwechslungsgefahr“ list on a card while the graph is off (`CONCEPT_POLICY.connections`)
    CONCEPT_POLICY.connections.on ? prisma.conceptEdge.findMany({
      where: { userId, type: "CONFUSED_WITH", status: { notIn: ["rejected", "removed"] }, OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] },
      orderBy: { createdAt: "asc" }, select: { fromId: true, toId: true, feature: true },
    }) : Promise.resolve([] as { fromId: string; toId: string; feature: string }[]),
    run ? studiedViews([run]) : Promise.resolve(new Map<string, TeamStudiedView>()),
    readT1OnlySafely(userId, now),
  ]);
  /** A row's dot: „ruht“ while his „Nur T1“ module rests it; the veil (`dueOn`) reads the row itself. */
  const dot = (r: ConceptMemory | null) => memoryStateView(r && restingRow(r, t1), today);
  const revisions: Revision[] = storedRevisions.map((r) => ({ ...r, card: typedCardOf(r.card, r.conceptId, r.rev) }));
  const revisionsOf = new Map<string, Revision[]>();
  for (const r of revisions) revisionsOf.set(r.conceptId, [...(revisionsOf.get(r.conceptId) ?? []), r]);
  const latest = (id: string): TypedCard | null => revisionsOf.get(id)?.at(-1)?.card ?? null;

  // a card may list a fact of another unit (a reference facet shows its owner's); partners and revision sources
  const factById = new Map(facts.map((f) => [f.id, f]));
  const elsewhere = [...new Set(ids.flatMap((id) => latest(id)?.facets.flatMap((r) => r.factIds) ?? []))].filter((id) => !factById.has(id));
  const partnerIds = [...new Set(edges.flatMap((e) => [e.fromId, e.toId]))];   // a partner may stand in this lecture too
  const mergedIds = [...new Set(revisions.flatMap((r) => mergedFromOf(r) ?? []))];
  const [cardFacts, partners, revisionLecture, mergedUnits] = await Promise.all([
    elsewhere.length ? prisma.conceptFact.findMany({ where: { userId, id: { in: elsewhere } }, select: FACT_SELECT }) : Promise.resolve([] as FactRow[]),
    partnerIds.length ? prisma.concept.findMany({ where: { userId, id: { in: partnerIds }, mergedIntoId: null }, select: { id: true, name: true, moduleCode: true, lectureId: true, subjectMain: true } }) : Promise.resolve([]),
    sourceLectures(userId, revisions.flatMap((r) => (r.sourceId ? [r.sourceId] : []))),
    mergedIds.length ? prisma.concept.findMany({ where: { userId, id: { in: mergedIds } }, select: { id: true, lectureId: true } }) : Promise.resolve([]),
  ]);
  const mergedLecture = new Map(mergedUnits.map((c) => [c.id, c.lectureId]));
  for (const f of cardFacts) factById.set(f.id, f);

  const conceptIndex = new Map(ids.map((id, i) => [id, i]));
  const built = new Set(concepts.filter((c) => !UNIT_BUILDING_STATES.includes(c.buildState)).map((c) => c.id));
  const listed = facts.filter((f) => built.has(f.conceptId) && LISTED.has(f.status))
    .sort((a, b) => (conceptIndex.get(a.conceptId) ?? 0) - (conceptIndex.get(b.conceptId) ?? 0) || a.page - b.page || a.ordinal - b.ordinal || cmp(a.id, b.id));
  const info = await lectureInfo(userId, [lecture.id, ...listed.map((f) => f.lectureId), ...partners.map((p) => p.lectureId), ...revisionLecture.values(), ...mergedLecture.values()]);
  const sources = await factSources(userId, listed.map((f) => f.id), info);

  const factRow = new Map<string, ConceptMemory>(), setRow = new Map<string, ConceptMemory>(), coreRow = new Map<string, ConceptMemory>();
  for (const r of rows) (r.unitKind === "fact" ? factRow : r.unitKind === "set" ? setRow : r.unitKind === "core" ? coreRow : null)?.set(r.unitId, r);
  const kernKind = new Map(concepts.flatMap((c) => { const k = c.kern ? latest(c.id)?.kind ?? asKind(c.cardKind) : null; return k ? [[c.id, k] as const] : []; }));
  /** The row a fact is studied through: its own live one; else, for a fact he did not mute and that is taught, the row
   *  that carries it — a list element its list's (a rowless member), the Kern's sole core fact the live core row: a core
   *  fact of its KIND (`concept-facts.ts › isCoreFactOf`) without a live row of its own is that fact
   *  (`concept-fact-rows.ts › memoryUnitsOf`). Any other fact without one has none to show (a T3 fact is library-only). */
  const carrierOf = (f: FactRow): ConceptMemory | null => {
    const own = factRow.get(f.id) ?? null;
    if ((own && !own.muted) || f.muted || !taught(f)) return own;
    if (f.setId) return setRow.get(f.setId) ?? own;
    const kind = kernKind.get(f.conceptId);
    const core = kind && isCoreFactOf(kind, { facet: f.facet, type: f.type, setMember: false, pictureRead: pictureRead(f.anchorKind) }) ? coreRow.get(f.conceptId) : undefined;
    return core && !core.muted ? core : own;
  };
  const exam = examPhase({ examDays: exams.map((e) => dayOf(e.date) as number) }, today);
  const frozen = exam === "freeze" || exam === "eve" || exam === "examDay";
  /** A merge revision names the unit it took in (its lecture's „VL m“, merged ones included); any other its source's upload. */
  const lectureNoOf = (r: Revision) => {
    const merged = mergedFromOf(r);
    const l = (merged ? mergedLecture.get(merged) : undefined) ?? (r.sourceId ? revisionLecture.get(r.sourceId) : undefined);
    return l ? info.get(l)?.no ?? null : null;
  };
  const partnerById = new Map(partners.map((p) => [p.id, p]));

  const conceptViews = concepts.map((c): ConceptDetailView => {
    const building = !built.has(c.id);
    const card = building ? null : latest(c.id);
    const v1 = c.lane === "ladder" ? legacyCardOf(c.card) : null;
    const stored = asKind(c.cardKind);
    const dialKind = neverAdopted(c) ? (stored ? adoptedDialKind(stored) : legacyDialKind(c.kind, v1?.workedExample ?? "")) : stored ?? "Definition";
    const mine = facts.filter((f) => f.conceptId === c.id && taught(f));
    const core = coreRow.get(c.id) ?? null;
    const seen = new Set<string>();
    return {
      id: c.id, name: c.name, kind: card?.kind ?? stored ?? dialKind, isKern: c.kern,
      muted: conceptMuted(c, mine, core),
      dueToday: rows.some((r) => r.conceptId === c.id && dueOn(r, today)), building,
      facets: card ? facetsOf(card, factById) : [],
      partners: edges.flatMap((e) => {
        const p = partnerById.get(e.fromId === c.id ? e.toId : e.toId === c.id ? e.fromId : "");
        if (!p || p.id === c.id || seen.has(p.id)) return [];
        seen.add(p.id);
        const l = info.get(p.lectureId);
        return [{ conceptId: p.id, name: p.name, moduleCode: p.moduleCode || l?.moduleCode || "", moduleName: p.subjectMain, lectureNo: l?.no ?? 0, feature: e.feature }];
      }),
      revisions: revisionViews(revisionsOf.get(c.id) ?? [], lectureNoOf),
      cardRev: c.cardRev, memory: core ? dot(core) : null, depth: depthOf(c, dialKind, frozen),
      legacyCard: c.cardRev === 0 ? v1 : null,
    };
  });

  const factViews = listed.flatMap((f): FactView[] => {
    const source = sources.get(f.id);
    if (!source) return [];
    const row = carrierOf(f);
    return [{
      id: f.id, conceptId: f.conceptId, text: f.text, tier: tierNo(f.tier), source,
      verified: taught(f) ? "verified" : f.status === "figure_pending" ? "figure_pending" : "unverified",
      muted: f.muted, dueToday: dueOn(row, today), memory: dot(row),
    }];
  });
  const setViews = sets.filter((s) => built.has(s.conceptId))
    .sort((a, b) => (conceptIndex.get(a.conceptId) ?? 0) - (conceptIndex.get(b.conceptId) ?? 0) || handleNumber(a.handle) - handleNumber(b.handle) || cmp(a.id, b.id))
    .flatMap((s): FactSetView[] => {
      const members = listed.filter((f) => f.setId === s.id)
        .sort((a, b) => (a.setPos ?? Number.MAX_SAFE_INTEGER) - (b.setPos ?? Number.MAX_SAFE_INTEGER) || cmp(a.id, b.id))
        .flatMap((f) => { const src = sources.get(f.id); return src ? [{ text: f.text, source: src }] : []; });
      if (!members.length) return [];
      const row = setRow.get(s.id) ?? null;
      return [{ id: s.id, conceptId: s.conceptId, name: s.name, ordered: s.ordered, tier: tierNo(s.tier), members, muted: s.muted, dueToday: dueOn(row, today), memory: dot(row) }];
    });
  const figures = listed
    .filter((f) => f.status === "figure_pending" || (f.anchorKind === IMAGE_ANCHOR && IMAGE_TAP_OPEN.includes(f.status) && f.verifiedBy !== "student" && !f.muted))
    .sort((a, b) => a.page - b.page || cmp(a.id, b.id))
    .map((f) => ({ factId: f.id, page: f.page, text: f.text, confirmed: null, anchorKind: f.status === "figure_pending" ? "figure" as const : "image" as const }));

  return {
    id: lecture.id, sourceId: source?.id ?? null, argument: argumentOf(lecture.argument), examHints: examHintsOf(lecture.examHints),
    goals: goalViewsOf(lecture.goals, new Map(concepts.map((c) => [c.id, c.name]))),
    coverage: coverageOf(lecture.coverage, lecture.id), studied: run ? studied.get(run.id) ?? null : null,
    concepts: conceptViews, facts: factViews, sets: setViews, figures, conflicts,
  };
}
