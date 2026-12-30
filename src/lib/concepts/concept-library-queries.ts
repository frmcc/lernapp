/**
 * The library of the Konzept-Lernen team engine (book §6.7, §6.1 „library“, D73;
 * `docs/concepts-desk.md › "Bibliothek"`): what GET /api/concepts/library answers under engine "team" — his
 * modules (semester × subject, both lanes) with their exams, profile state, open merge proposals and the
 * Nachbauen state, and his lectures newest first in his order with their counts, their build and a failed rebuild.
 * Summaries only: a lecture's detail loads lazily (GET /api/concepts/lectures/[id]). [2026-12-01] The day plan is not read
 * here: a module's exam rows are the day view's, which the desk holds already (`ConceptModuleSummary.exams`).
 *
 * Reads only: no heal, no sweep, no write — the ladder library (`concept-queries.ts › fetchConceptLibrary`)
 * keeps its building sweep, the summary touches no row. Every query is scoped by userId. A stored run error
 * reaches the view only as `concept-team-policy.ts › taskErrorText` (SEC-03), never as stored.
 */
import { prisma } from "@/lib/db";
import { languageOf } from "@/lib/concepts/concept-attempt-grade";
import { isoOfDay } from "@/lib/concepts/concept-calendar";
import type { ConceptTeamLibraryData } from "@/lib/concepts/concept-contract";
import { berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { RUN_ERROR_GENERIC, userRunText } from "@/lib/concepts/concept-error-text";
import { isTeachable, moduleCodeOf, type AnchorLevel, type FactStatus, type FactType } from "@/lib/concepts/concept-facts";
import { proposedMergeCount } from "@/lib/concepts/concept-graph-store";
import { IMAGE_ANCHOR } from "@/lib/concepts/concept-image-facts";
import { orderTimeOf } from "@/lib/concepts/concept-lecture-order";
import { IMAGE_TAP_OPEN } from "@/lib/concepts/concept-library-taps";
import { moduleKeyOf } from "@/lib/concepts/concept-plan-load";
import { planScopeOf } from "@/lib/concepts/concept-project-scope";
import { procedureCounts } from "@/lib/concepts/concept-sheet-store";
import { sprintStateOf } from "@/lib/concepts/concept-sprint";
import { parkedCounts } from "@/lib/concepts/concept-catch-up";
import { catchUpOn, deckOn, focusOnlyOn, pastOn, pausedOn, projectOn, readT1OnlySafely, sprintOn, t1OnlyOn, withoutResting } from "@/lib/concepts/concept-t1-only";
import { TEAM_TASK_ERRORS, TEAM_TASK_ERRORS_EN, taskErrorText } from "@/lib/concepts/concept-team-policy";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import { buildingLectureIds } from "@/lib/concepts/concept-team-runs";
import { lectureBuildView } from "@/lib/concepts/concept-team-view";
import type { ConceptLectureSummary, ConceptModuleSummary, LectureBuildView } from "@/lib/concepts/library-views";

type Lecture = {
  id: string; uploadId: string; semester: number; subjectMain: string; moduleCode: string; title: string; status: string; lane: string;
  createdAt: Date; orderAt: Date | null; sourceMaterialContent: string | null; buildRunId: string | null;
};
type ImportRun = { id: string; status: string; error: string | null };

const LECTURE_SELECT = {
  id: true, uploadId: true, semester: true, subjectMain: true, moduleCode: true, title: true, status: true, lane: true, createdAt: true, orderAt: true,
  sourceMaterialContent: true, buildRunId: true,
} as const;
/** The import states after which a ladder lecture's cards come from the team (its Nachbauen ran through). */
const REBUILT = new Set(["done", "degraded"]);
/** Fact states the counts read: teachable ones are verified or anchored; a figure fact waits figure_pending. */
const COUNTED_FACT_STATES: FactStatus[] = ["verified", "anchored", "figure_pending"];
/** Oldest first: createdAt, then id (an upload's anchor is its oldest topic lecture). */
const byAge = (a: Pick<Lecture, "createdAt" | "id">, b: Pick<Lecture, "createdAt" | "id">) =>
  a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** v1's rule (`src/lib/reviews/review-query.ts`, `concept-queries.ts`'s private copy): the archive opens
 *  when its material JSON names a fileUrl. */
function hasDownloadableSource(content: string | null): boolean {
  if (!content) return false;
  try {
    return !!JSON.parse(content).fileUrl;
  } catch {
    return false;
  }
}

/** Does a ladder upload's material JSON name an archived original (a `files[]` URL or its `fileUrl`)? The
 *  rule `concept-backfill.ts › startBackfill` starts a Nachbauen by: an upload without one is never started. */
function namesArchivedFile(content: string | null): boolean {
  const m = parseJson<unknown>(content, null);
  if (!m || typeof m !== "object" || Array.isArray(m)) return false;
  const { files, fileUrl } = m as { files?: unknown; fileUrl?: unknown };
  const isUrl = (v: unknown) => typeof v === "string" && v.trim().length > 0;
  return isUrl(fileUrl) || (Array.isArray(files) && files.some((f) => !!f && typeof f === "object" && isUrl((f as { url?: unknown }).url)));
}

/** Each upload's first time in his order (`concept-lecture-order.ts › orderTimeOf`: `orderAt`, else `createdAt`), by module. */
function uploadTimes(lectures: readonly Lecture[]): Map<string, Map<string, number>> {
  const firstOf = new Map<string, Map<string, number>>();   // module → upload → its first lecture's time
  for (const l of lectures) {
    const uploads = firstOf.get(moduleKeyOf(l)) ?? new Map<string, number>();
    uploads.set(l.uploadId, Math.min(uploads.get(l.uploadId) ?? Infinity, orderTimeOf(l)));
    firstOf.set(moduleKeyOf(l), uploads);
  }
  return firstOf;
}

/** „VL n“ for every lecture at once, by `concept-team-view.ts › lectureNumberOf`'s rule: 1 + the other
 *  uploads of its module (semester + subject) that come before its upload in his order (an upload's topics share it). */
function lectureNumbers(lectures: readonly Lecture[], firstOf: ReadonlyMap<string, ReadonlyMap<string, number>>): Map<string, number> {
  return new Map(lectures.map((l) => {
    const uploads = [...(firstOf.get(moduleKeyOf(l)) ?? [])];
    const mine = firstOf.get(moduleKeyOf(l))?.get(l.uploadId) ?? orderTimeOf(l);
    return [l.id, 1 + uploads.filter(([uploadId, first]) => uploadId !== l.uploadId && first < mine).length];
  }));
}

/** The newest import run (Nachbauen) of each of his ladder uploads, by the upload id its input names. */
function newestImports(runs: readonly (ImportRun & { input: string })[]): Map<string, ImportRun> {
  const out = new Map<string, ImportRun>();
  for (const r of runs) {   // newest first
    const uploadId = parseJson<{ uploadId?: unknown }>(r.input, {}).uploadId;
    if (typeof uploadId === "string" && uploadId && !out.has(uploadId)) out.set(uploadId, { id: r.id, status: r.status, error: r.error });
  }
  return out;
}

/** A failed Nachbauen as he may read it (SEC-03): its stored error through `taskErrorText` (the generic phrase
 *  for none); `retry` false where another try reads the same originals the same way — the needs-PDF text, a
 *  refusal, a file too large for the subscription. */
function rebuildErrorOf(run: ImportRun, language: "german" | "english"): { text: string; retry: boolean } {
  const final = userRunText(run.error, language) !== null || run.error === TEAM_TASK_ERRORS.permanent || run.error === TEAM_TASK_ERRORS_EN.permanent;
  const generic = language === "english" ? RUN_ERROR_GENERIC.en : RUN_ERROR_GENERIC.de;
  return { text: taskErrorText(run.error, language) ?? generic, retry: !final };
}

/**
 * GET /api/concepts/library under engine "team" (`ConceptTeamLibraryData`).
 *
 * Lectures, newest first in his order (its upload's first time, `concept-lecture-order.ts › orderTimeOf`, then createdAt, then
 * id; upload order unless he moved one): his lectures of both lanes, each with its module's code (the
 * lectures' `moduleCode`, else `concept-facts.ts › moduleCodeOf` of the subject), „VL n“, `hasSource` by v1's
 * rule, `status` from its row; `generation` "ladder" for a lane-ladder lecture whose upload's newest import
 * run is not done or degraded — [P13] an import run closed more than 180 days ago is gone
 * (`concept-team-runs.ts › housekeepRuns`): without any, a ladder lecture whose concepts carry a run id was
 * rebuilt —; counts over its unmerged concepts: Kern ones, all, their teachable facts
 * (`concept-facts.ts › isTeachable`), their non-dropped sets, and the figures open (figure_pending facts, and
 * image facts verified or anchored, unmuted, not confirmed by him); `build` = `concept-team-view.ts ›
 * lectureBuildView` for the lectures `concept-team-runs.ts › buildingLectureIds` lists, in his UI language;
 * `rebuildError` = its upload's newest import run when that failed (`rebuildErrorOf`); `rebuildable` (a lane-ladder lecture)
 * = a Nachbauen would start its upload (`backfillable`'s rule below).
 *
 * Modules per (semester, subject) of his lectures, semester then subject ascending, named by the subject:
 * `exams` empty — [2026-12-01] the day view's exam rows reach the cards on the client (`library-sync.ts › withDayExams` over
 * the deck the desk holds): this read planned his whole day a second time for them (about 170 queries beside the
 * summary's 26 on a semester of 100 lectures), and the library waited for it; the profile "missing" without a row, "default" while any row is
 * unconfirmed, else "confirmed"; the merge proposals waiting for him (`concept-graph-store.ts ›
 * proposedMergeCount`); dormant once it has an Exam row and every one has passed; the predecessor = the
 * closest earlier semester's profile naming its code as `successorCode` (case-insensitive), with that module's
 * unmuted non-sweep T1 rows; `lectureCount` = its uploads (D73: a lecture is one upload); `backfillable` = its
 * lane-ladder topic lectures a Nachbauen would start (`concept-backfill.ts › startBackfill`: no import run of
 * the upload, no topic lecture holding a `buildRunId`, an archived original named); `backfill` = the phase-new
 * unmuted non-sweep rows of units an import built (their concept's `runId`) with their latest intake day
 * (`ladderDueDate`, the pristine plan), null while none waits. [P14] `procedures` = its known procedures (his unmerged
 * cardKind "Procedure" concepts, `concept-sheet-store.ts › procedureCounts`), only when > 0 — the card then offers
 * „Übungsblatt hinzufügen“; a module without one carries no key. [owner, 2026-11-01] `t1Only` = his „Nur T1“ switch is on for
 * the module (`concept-t1-only.ts`), only then; a module without it carries no key — `focusOnly` („Nur Kontrollfragen“) and `goalsOnly` („Nur
 * Folien-Hinweise“; owner, 2026-11-11), `paused` („Modul pausieren“; owner, 2026-11-24) and `catchUp` („Aufholen“; owner, 2026-11-28, with
 * `parked`, the units the night parked unasked that it would bring back — `concept-catch-up.ts › parkedCounts`) the same way. `backfill` counts no row any of them rests
 * (`concept-t1-only.ts › withoutResting`): the planner never introduces one while it is on.
 */
export async function fetchLibrarySummary(userId: string, now: Date): Promise<ConceptTeamLibraryData> {
  const today = studyDayNumber(now);
  const scopeRead = planScopeOf(userId, now); // his projects and sprints, read once for the switches and the sprint line
  const [language, allLectures, concepts, facts, sets, runs, profiles, examDates, building, procedures, t1] = await Promise.all([
    languageOf(userId),
    prisma.conceptLecture.findMany({ where: { userId }, orderBy: [{ createdAt: "desc" }, { id: "asc" }], select: LECTURE_SELECT }),
    prisma.concept.findMany({ where: { userId, mergedIntoId: null }, select: { id: true, lectureId: true, kern: true, runId: true } }),
    prisma.conceptFact.findMany({
      where: { userId, status: { in: COUNTED_FACT_STATES } },
      select: { conceptId: true, status: true, type: true, match: true, framed: true, risk: true, anchorKind: true, verifiedBy: true, muted: true },
    }),
    prisma.conceptFactSet.findMany({ where: { userId, status: { not: "dropped" } }, select: { conceptId: true } }),
    prisma.conceptRun.findMany({
      where: { userId, kind: "import" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { id: true, status: true, error: true, input: true },
    }),
    prisma.conceptModuleProfile.findMany({ where: { userId }, select: { semester: true, subjectMain: true, moduleCode: true, teil: true, successorCode: true, confirmedAt: true } }),
    prisma.exam.findMany({ where: { userId }, select: { semester: true, subjectMain: true, date: true } }),
    buildingLectureIds(userId),
    procedureCounts(userId),
    scopeRead.then((s) => readT1OnlySafely(userId, now, s)),
  ]);
  const sprints = (await scopeRead).sprints;
  // [owner, 2026-11-30] a Referat project's sources are listed in its own section, never in the Bibliothek (docs/concepts-project.md)
  const lectures = allLectures.filter((l) => !projectOn(t1, moduleKeyOf(l)));

  // modules: the code his lectures carry (newest first), else the subject's derived key; the predecessor
  const mods = [...new Map(lectures.map((l) => [moduleKeyOf(l), { key: moduleKeyOf(l), semester: l.semester, subjectMain: l.subjectMain }])).values()].map((m) => {
    const code = lectures.find((l) => moduleKeyOf(l) === m.key && l.moduleCode)?.moduleCode || moduleCodeOf(m.subjectMain);
    const pred = profiles.filter((p) => p.semester < m.semester && (p.successorCode ?? "").trim().toUpperCase() === code.toUpperCase())
      .sort((a, b) => b.semester - a.semester || a.subjectMain.localeCompare(b.subjectMain) || a.teil - b.teil)[0] ?? null;
    return { ...m, code, pred };
  });
  const codeOf = new Map(mods.map((m) => [m.key, m.code]));
  const preds = [...new Map(mods.flatMap((m) => (m.pred ? [[moduleKeyOf(m.pred), { semester: m.pred.semester, subjectMain: m.pred.subjectMain }] as const] : []))).values()];
  const imports = newestImports(runs);
  const importIds = runs.map((r) => r.id);
  const [proposals, predRows, pending, builds, parked] = await Promise.all([
    Promise.all(mods.map(async (m) => [m.key, await proposedMergeCount(userId, m.code)] as const)),
    preds.length ? prisma.conceptMemory.groupBy({
      by: ["semester", "subjectMain"], _count: { _all: true }, where: { userId, tier: "T1", muted: false, sweepOnly: false, OR: preds },
    }) : [],
    importIds.length ? prisma.conceptMemory.findMany({
      where: { userId, phase: "new", muted: false, sweepOnly: false, concept: { runId: { in: importIds } } },
      select: { semester: true, subjectMain: true, ladderDueDate: true, unitKind: true, tier: true, focus: true, sweepOnly: true },
    }).then((rows) => withoutResting(rows, t1)) : [],
    Promise.all(building.map((id) => lectureBuildView(id, { userId, now, language }))),
    // [owner, 2026-11-28] what the night parked unasked and „Aufholen“ would bring into his days, per module
    mods.length ? parkedCounts(userId, t1) : new Map<string, number>(),
  ]);
  const buildOf = new Map(builds.filter((v): v is LectureBuildView => !!v).map((v) => [v.lectureId, v]));
  const mergeCount = new Map(proposals);

  // lectures: counts over the unmerged concepts of each
  const conceptsOf = new Map<string, { id: string; kern: boolean; runId: string | null }[]>();
  for (const c of concepts) {
    const list = conceptsOf.get(c.lectureId);
    if (list) list.push(c); else conceptsOf.set(c.lectureId, [c]);
  }
  const lectureOfConcept = new Map(concepts.map((c) => [c.id, c.lectureId]));
  const tally = new Map<string, { facts: number; sets: number; figuresOpen: number }>();
  const tallyOf = (conceptId: string) => {
    const id = lectureOfConcept.get(conceptId);
    if (id === undefined) return null;   // a merged concept's
    let t = tally.get(id);
    if (!t) tally.set(id, (t = { facts: 0, sets: 0, figuresOpen: 0 }));
    return t;
  };
  for (const f of facts) {
    const t = tallyOf(f.conceptId);
    if (!t) continue;
    if (isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk })) t.facts++;
    if (f.status === "figure_pending" || (f.anchorKind === IMAGE_ANCHOR && IMAGE_TAP_OPEN.includes(f.status) && f.verifiedBy !== "student" && !f.muted)) t.figuresOpen++;
  }
  for (const s of sets) {
    const t = tallyOf(s.conceptId);
    if (t) t.sets++;
  }
  const firsts = uploadTimes(lectures), numbers = lectureNumbers(lectures, firsts);
  // a ladder upload a Nachbauen would start: no import run, no topic lecture with a build run, an archived original
  const ladderTopics = new Map<string, Lecture[]>();
  for (const l of [...lectures].sort(byAge)) {
    if (l.lane !== "ladder") continue;
    const list = ladderTopics.get(l.uploadId);
    if (list) list.push(l); else ladderTopics.set(l.uploadId, [l]);
  }
  const startable = new Set([...ladderTopics].filter(([uploadId, topics]) => !imports.has(uploadId) && topics.every((l) => !l.buildRunId)
    && namesArchivedFile(topics[0].sourceMaterialContent)).map(([uploadId]) => uploadId));   // topics[0]: the upload's anchor
  const rebuilt = (l: Lecture) => {
    const run = imports.get(l.uploadId);
    return run ? REBUILT.has(run.status) : (conceptsOf.get(l.id) ?? []).some((c) => c.runId !== null);
  };
  // newest first in his order: its upload's time, an upload's topics newest first (the DB read stays newest-created first)
  const placeOf = (l: Lecture) => firsts.get(moduleKeyOf(l))?.get(l.uploadId) ?? orderTimeOf(l);
  const ordered = [...lectures].sort((a, b) => placeOf(b) - placeOf(a) || b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const summaries = ordered.map((l): ConceptLectureSummary => {
    const own = conceptsOf.get(l.id) ?? [];
    const t = tally.get(l.id);
    const run = l.lane === "ladder" ? imports.get(l.uploadId) : undefined;
    return {
      id: l.id, uploadId: l.uploadId, semester: l.semester, subjectMain: l.subjectMain, moduleCode: codeOf.get(moduleKeyOf(l)) as string,
      lectureNo: numbers.get(l.id) ?? 1, title: l.title, status: l.status === "ready" ? "ready" : "building", createdAt: l.createdAt.toISOString(),
      hasSource: hasDownloadableSource(l.sourceMaterialContent), generation: l.lane === "ladder" && !rebuilt(l) ? "ladder" : "team",
      counts: { kern: own.filter((c) => c.kern).length, concepts: own.length, facts: t?.facts ?? 0, sets: t?.sets ?? 0, figuresOpen: t?.figuresOpen ?? 0 },
      build: buildOf.get(l.id) ?? null,
      rebuildError: run?.status === "failed" ? rebuildErrorOf(run, language) : null,
      ...(l.lane === "ladder" ? { rebuildable: startable.has(l.uploadId) } : {}),
    };
  });

  const modules = mods.map((m): ConceptModuleSummary => {
    const own = lectures.filter((l) => moduleKeyOf(l) === m.key);
    const mine = profiles.filter((p) => moduleKeyOf(p) === m.key);
    const dates = examDates.filter((e) => moduleKeyOf(e) === m.key);
    const waiting = pending.filter((r) => moduleKeyOf(r) === m.key);
    const until = waiting.reduce<number | null>((max, r) => (r.ladderDueDate ? Math.max(max ?? -Infinity, berlinDayNumber(r.ladderDueDate)) : max), null);
    const pred = m.pred;
    const known = procedures.get(m.key) ?? 0;
    return {
      moduleCode: m.code, moduleName: m.subjectMain, semester: m.semester, subjectMain: m.subjectMain, lectureCount: new Set(own.map((l) => l.uploadId)).size,
      exams: [],
      profile: !mine.length ? "missing" : mine.some((p) => !p.confirmedAt) ? "default" : "confirmed",
      openProposals: mergeCount.get(m.key) ?? 0,
      dormant: dates.length > 0 && dates.every((e) => berlinDayNumber(e.date) < today),
      predecessor: pred ? {
        moduleCode: pred.moduleCode, semester: pred.semester,
        activeFacts: predRows.find((g) => g.semester === pred.semester && g.subjectMain === pred.subjectMain)?._count._all ?? 0,
      } : null,
      backfillable: own.filter((l) => l.lane === "ladder" && startable.has(l.uploadId)).length,
      backfill: waiting.length ? { pending: waiting.length, until: until === null ? null : isoOfDay(until) } : null,
      ...(known ? { procedures: known } : {}),
      ...(t1OnlyOn(t1, m.key) ? { t1Only: true as const } : {}),
      ...(focusOnlyOn(t1, m.key) ? { focusOnly: true as const } : {}),
      ...(deckOn(t1, m.key) ? { goalsOnly: true as const } : {}),
      ...(pausedOn(t1, m.key) ? { paused: true as const } : {}),
      ...(catchUpOn(t1, m.key) ? { catchUp: true as const } : {}),
      ...(sprintOn(t1, m.key) ? { sprint: sprintStateOf(sprints?.get(m.key) ?? null, today) } : {}),
      ...(parked.get(m.key) ? { parked: parked.get(m.key) } : {}),
      ...(pastOn(t1, m.key) ? { past: t1.get(m.key)?.pastKeepsT1 ? "t1" as const : "kern" as const } : {}),
    };
  }).sort((a, b) => a.semester - b.semester || a.subjectMain.localeCompare(b.subjectMain));
  return { engine: "team", modules, lectures: summaries };
}
