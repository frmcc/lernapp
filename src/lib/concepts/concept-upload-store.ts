/**
 * The upload store of the Konzept-Lernen team engine (docs/concepts-team.md, book §5.2.5, §5.5,
 * §3.5): an upload's pages and units as the reducers read them, its slide coverage and counts,
 * the cleanup after an upload failed before K1 or was stopped, and the lecture delete's
 * additions. The third of the knowledge store split along the size cap (the other two:
 * `concept-knowledge-store.ts`, `concept-fact-store.ts`); it never reaches the memory store, so
 * the ladder's `concept-store.ts › deleteLecture` may import it.
 *
 * Row by row or one `updateMany`/`deleteMany` per statement, never inside `$transaction` (root
 * rule 5); every query scoped to the user. Library code only enqueues and never kicks a drain
 * (D41); nothing here writes a ladder column or a date.
 */
import { prisma } from "@/lib/db";
import { deleteFile } from "@/lib/platform/blob-storage";
import { sendPushNotification } from "@/lib/platform/push";
import { isTeachable, type AnchorLevel, type CardKind, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import { conceptRunErrorMessage } from "@/lib/concepts/concept-run-errors";
import { cancelWaitingTasks } from "@/lib/concepts/concept-team-queue";
import { settleRun } from "@/lib/concepts/concept-team-runs";
import { TEAM_TASK_ERRORS } from "@/lib/concepts/concept-team-policy";
import { GROUP } from "@/lib/concepts/concept-team-dag";
import { computeCoverage, pageKey, type KnowledgePage } from "@/lib/concepts/concept-knowledge";
import { studiedCoverage, type Coverage, type StudiedCoverage } from "@/lib/concepts/concept-settle-coverage";
import { errText } from "@/lib/concepts/concept-page-model";
import { k1Of, patchCoverage, sourcePageFlags } from "@/lib/concepts/concept-knowledge-store";
import { unitSpansOf } from "@/lib/concepts/concept-silent-content";
import { LOST_TOPIC_SKIP } from "@/lib/concepts/concept-transcript-store";

// SECTIONS (grep "^// §"):
//   §1 Upload reads · §2 Coverage and counts · §3 Failure and stop · §4 Lecture delete

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};
const asTier = (t: string | null | undefined): Tier => (t === "T1" || t === "T3" ? t : "T2");
const handleNo = (h: string) => Number(/\d+/.exec(h)?.[0] ?? 0);
const TERMINAL_RUN = ["done", "degraded", "failed", "cancelled"];
/** [P11] The concepts inside a build: every team concept, and a ladder concept once a Nachbauen mapped it (its
 *  `buildState` set) — a ladder concept no import mapped stays outside every build (the reads, the coverage, the counts,
 *  the builders' ALL_UNITS: `team-knowledge-reads.ts › DB_KNOWLEDGE_READS`). */
export const IN_BUILD = { OR: [{ lane: "team" }, { buildState: { not: "" } }] };

/** Every archived object a material JSON names (`fileUrl`, `files[].url`). */
export function archiveUrlsOf(content: unknown): string[] {
  const parsed = typeof content === "string" ? json<{ fileUrl?: unknown; files?: { url?: unknown }[] }>(content, {}) : {};
  const urls = [parsed.fileUrl, ...(Array.isArray(parsed.files) ? parsed.files.map((f) => f?.url) : [])];
  return urls.filter((u): u is string => typeof u === "string" && u.length > 0);
}

// §1 Upload reads

/** Every page of an upload as the checks read them, in source then page order; [P9b] with the
 *  body-sparse and picture-body flags its source keeps (`concept-knowledge-store.ts ›
 *  sourcePageFlags`; [P9h5] the large-figure flag too) and, in its text, a transcript that was read (`› saveTranscripts`). */
export async function uploadPages(userId: string, uploadId: string): Promise<KnowledgePage[]> {
  const sources = await prisma.conceptSource.findMany({ where: { userId, uploadId }, orderBy: { ordinal: "asc" }, select: { id: true, stats: true } });
  if (!sources.length) return [];
  const order = new Map(sources.map((s, i) => [s.id, i]));
  const flags = new Map(sources.map((s) => [s.id, sourcePageFlags(s.stats)]));
  const rows = await prisma.conceptSourcePage.findMany({
    where: { userId, sourceId: { in: sources.map((s) => s.id) } },
    select: { sourceId: true, page: true, title: true, text: true, tableText: true, words: true, figureHeavy: true, textless: true },
  });
  return rows.sort((a, b) => (order.get(a.sourceId) ?? 0) - (order.get(b.sourceId) ?? 0) || a.page - b.page).map((r) => {
    const f = flags.get(r.sourceId);
    return { ...r, bodySparse: f?.bodySparse.has(r.page) ?? false, pictureBody: f?.pictureBody.has(r.page) ?? false, largeFigure: f?.largeFigure.has(r.page) ?? false };
  });
}

/** A unit of an upload with what its Concept row has no column for (from the K1 record). */
export interface UploadUnit {
  id: string; handle: string; name: string; kind: CardKind; kern: boolean; tier: Tier; emphasis: number; rank: string;
  lectureId: string; moduleCode: string; sourceId: string; pageFrom: number; pageTo: number;
  precision: boolean; pagesUnverified: boolean; buildState: string; cardRev: number;
  /** [P9h5 review, FID-3] A twin's far ranges (the K1 record's, `concept-reader-join.ts › JoinedUnit.alsoPages`). */
  alsoPages?: { from: number; to: number }[];
}

/**
 * The upload's units (every lecture of the run, merged units left out; [P11] `IN_BUILD` only) as the builder planner,
 * the builder reducer and the barriers read them. A unit without a K1 entry (a gap build's
 * NEW_UNIT) takes the source of its first fact, else the upload's first source.
 */
export async function uploadUnits(userId: string, runId: string): Promise<UploadUnit[]> {
  const [lectures, sources] = await Promise.all([
    prisma.conceptLecture.findMany({ where: { userId, uploadId: runId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], select: { id: true, coverage: true } }),
    prisma.conceptSource.findMany({ where: { userId, uploadId: runId }, orderBy: { ordinal: "asc" }, select: { id: true } }),
  ]);
  if (!lectures.length) return [];
  const rows = await prisma.concept.findMany({
    where: { userId, lectureId: { in: lectures.map((l) => l.id) }, mergedIntoId: null, ...IN_BUILD },
    select: {
      id: true, handle: true, name: true, cardKind: true, kern: true, tier: true, emphasis: true, rank: true, lectureId: true, moduleCode: true,
      pageFrom: true, pageTo: true, buildState: true, cardRev: true, facts: { take: 1, orderBy: { createdAt: "asc" }, select: { sourceId: true } },
    },
  });
  const k1 = new Map(lectures.map((l) => [l.id, k1Of(l.coverage).units]));
  return rows.sort((a, b) => handleNo(a.handle) - handleNo(b.handle)).map((c) => {
    const rec = k1.get(c.lectureId)?.[c.handle];
    const from = c.pageFrom ?? 1;
    return {
      id: c.id, handle: c.handle, name: c.name, kind: (c.cardKind ?? "Definition") as CardKind, kern: c.kern, tier: asTier(c.tier), emphasis: c.emphasis, rank: c.rank,
      lectureId: c.lectureId, moduleCode: c.moduleCode, sourceId: rec?.sourceId ?? c.facts[0]?.sourceId ?? sources[0]?.id ?? "",
      pageFrom: from, pageTo: Math.max(from, c.pageTo ?? from), precision: rec?.precision ?? false, pagesUnverified: rec?.pagesUnverified ?? false,
      buildState: c.buildState, cardRev: c.cardRev, ...(rec?.alsoPages?.length ? { alsoPages: rec.alsoPages } : {}),
    };
  });
}

// §2 Coverage and counts

/** The coverage stored on an upload's lectures: `computeCoverage`'s numbers without the gap plan ([P9h6] and without its open
 *  lines: the stored record stays as it was, the measure recomputes them), and [P9b Should 9] what he studies per topic
 *  (`concept-settle-coverage.ts › studiedCoverage`; [P9c] with the memory rows and set rows of the studied tiers). */
export type StoredCoverage = Omit<Coverage, "gapCalls" | "openLines"> & { studied: StudiedCoverage };

/**
 * The upload's slide coverage (`concept-knowledge.ts › computeCoverage`) over its pages, the facts
 * of its units (a held or cap-dropped fact covers its page for the gap plan: its note goes along),
 * their build states and [P9h5] ranges and the Reader's trusted skips ([P9h6, run-13 S3] each fact's anchor and anchorKind mark
 * the printed lines it covers: `concept-open-lines.ts › openLinesIn`), stored on each of its lectures beside the K1
 * record with the studied coverage (`StoredCoverage`); returned with `gapCalls` (empty once the run
 * had its gap builds). `pending` [P9b]: before the tier settle's verifies (c1 plans the gap builds
 * then) an anchored fact awaiting its verdict counts as taught for the gap plan — a gap build would
 * only repeat it. [P11] Every lecture of the upload (a Nachbauen's are ladder lectures), its `IN_BUILD` units only;
 * `setRowSlots`: the run's set price (`concept-set-price.ts › setRowSlotsOf`; default `facts.setRowSlots`).
 * Null when the upload has no lecture any more.
 */
export async function computeAndStoreCoverage(
  userId: string, uploadId: string, opts: { gapDone?: boolean; pending?: boolean; setRowSlots?: number } = {},
): Promise<Coverage | null> {
  const lectures = await prisma.conceptLecture.findMany({ where: { userId, uploadId }, select: { id: true, coverage: true } });
  if (!lectures.length) return null;
  const [read, units, gapTasks] = await Promise.all([
    uploadPages(userId, uploadId),
    prisma.concept.findMany({
      where: { userId, lectureId: { in: lectures.map((l) => l.id) }, mergedIntoId: null, ...IN_BUILD }, orderBy: { handle: "asc" },
      select: { id: true, name: true, lectureId: true, buildState: true, tier: true, handle: true, pageFrom: true, pageTo: true },
    }),
    opts.gapDone === undefined ? prisma.conceptTask.count({ where: { runId: uploadId, userId, groupKey: GROUP.gap } }) : Promise.resolve(opts.gapDone ? 1 : 0),
  ]);
  const [rawFacts, memory] = await Promise.all([
    prisma.conceptFact.findMany({
      where: { userId, conceptId: { in: units.map((u) => u.id) } },
      select: { conceptId: true, sourceId: true, page: true, lectureId: true, tier: true, status: true, type: true, match: true, framed: true, risk: true, muted: true, anchor: true, anchorKind: true, note: true, setId: true },
    }),
    prisma.conceptMemory.findMany({ where: { userId, conceptId: { in: units.map((u) => u.id) }, muted: false }, select: { conceptId: true, unitKind: true, unitId: true, tier: true } }),
  ]);
  const facts = rawFacts.map((f) => ({ ...f, teachable: !f.muted && isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk }) }));
  const k1 = new Map(lectures.map((l) => [l.id, k1Of(l.coverage)]));
  const skips = [...k1.values()].flatMap((r) => r.skips);
  // [P11 review r2 SEC-01] a deleted topic's pages are no content of the upload
  const lost = new Set(skips.filter((s) => s.reason === LOST_TOPIC_SKIP).map(pageKey)), pages = read.filter((p) => !lost.has(pageKey(p)));
  // [P9h5, SYS10-7] Each unit's range (K1's source, else its first fact's, as `uploadUnits` reads it) and the pages no Reader
  // part read: a read page in no unit and no skip is content (`concept-silent-content.ts › unassignedPages`).
  // [P9h5 review, FID-3] a twin's far range is the unit's too (`unitSpansOf`)
  const spans = units.flatMap((u) => unitSpansOf(u, [k1.get(u.lectureId)?.units[u.handle]?.sourceId, rawFacts.find((f) => f.conceptId === u.id && f.sourceId)?.sourceId, pages[0]?.sourceId], k1.get(u.lectureId)?.units[u.handle]?.alsoPages));
  const unread = [...k1.values()].flatMap((r) => r.uncovered).flatMap((r) => Array.from({ length: Math.max(0, r.to - r.from + 1) }, (_, i) => ({ sourceId: r.sourceId, page: r.from + i })));
  const coverage = computeCoverage(
    pages,
    facts.filter((f) => f.sourceId).map((f) => ({
      sourceId: f.sourceId as string, page: f.page, lectureId: f.lectureId, status: f.status as FactStatus,
      teachable: f.teachable || (opts.pending === true && f.status === "anchored" && !f.muted),
      figure: f.anchorKind === "figure" || f.match === "figure", note: f.note, anchor: f.anchor, anchorKind: f.anchorKind,
    })),
    units.map((u) => ({ lectureId: u.lectureId, buildState: u.buildState })),
    skips, { gapDone: gapTasks > 0, spans, unread },
  );
  // The gap plan is the barrier's, not the library's: everything else is stored beside the K1 record.
  const stored: Partial<Coverage> & Pick<StoredCoverage, "studied"> = {
    ...coverage,
    studied: studiedCoverage(
      units.sort((a, b) => handleNo(a.handle) - handleNo(b.handle)).map((u) => ({ id: u.id, name: u.name, lectureId: u.lectureId, tier: asTier(u.tier) })),
      facts.map((f) => ({ unitId: f.conceptId, tier: asTier(f.tier), teachable: f.teachable, setId: f.setId })),
      memory.map((m) => ({ ...m, tier: asTier(m.tier) })),
      opts.setRowSlots === undefined ? undefined : { setRowSlots: opts.setRowSlots },
    ),
  };
  delete stored.gapCalls;
  delete stored.openLines;
  for (const l of lectures) await patchCoverage(userId, l.id, (cov) => ({ ...stored, k1: cov.k1 }));
  return coverage;
}

export interface KnowledgeCounts {
  sources: number; pages: number; textPages: number; figurePages: number; textlessPages: number;
  lectures: number; units: number; kern: number; kernNames: string[]; unitsByState: Record<string, number>;
  unitsWithFacts: number; cards: number; facts: Record<string, number>; teachable: number;
  sets: number; procedures: number; edges: Record<string, number>; mergeProposals: number; memoryUnits: number;
}

/** What a run built so far (its upload's or its Nachbauen lectures, `IN_BUILD` units), for the run view, the preview
 *  report and the debug log; [P11] the sources under its input's `uploadId` (a Nachbauen's: the old upload's), else its
 *  own id. Null for an unknown run. */
export async function knowledgeCounts(runId: string): Promise<KnowledgeCounts | null> {
  const run = await prisma.conceptRun.findUnique({ where: { id: runId }, select: { userId: true, input: true } });
  if (!run) return null;
  const { userId } = run;
  const named = json<{ uploadId?: unknown }>(run.input, {}).uploadId;
  const [sources, lectures] = await Promise.all([
    prisma.conceptSource.findMany({ where: { userId, uploadId: typeof named === "string" && named ? named : runId }, select: { stats: true, pageCount: true } }),
    prisma.conceptLecture.findMany({ where: { userId, OR: [{ uploadId: runId }, { buildRunId: runId }] }, select: { id: true } }),
  ]);
  const units = await prisma.concept.findMany({
    where: { userId, lectureId: { in: lectures.map((l) => l.id) }, mergedIntoId: null, ...IN_BUILD },
    select: { id: true, handle: true, name: true, kern: true, buildState: true, cardRev: true },
  });
  const ids = units.map((u) => u.id);
  const [facts, sets, procedures, edges, memoryUnits] = await Promise.all([
    prisma.conceptFact.findMany({ where: { userId, conceptId: { in: ids } }, select: { conceptId: true, status: true, type: true, match: true, framed: true, risk: true } }),
    prisma.conceptFactSet.count({ where: { userId, conceptId: { in: ids }, status: { not: "dropped" } } }),
    prisma.conceptProcedure.count({ where: { userId, conceptId: { in: ids } } }),
    prisma.conceptEdge.findMany({ where: { userId, OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] }, select: { type: true, status: true } }),
    prisma.conceptMemory.count({ where: { userId, conceptId: { in: ids } } }),
  ]);
  const tally = (keys: string[]) => keys.reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {});
  const stat = (k: "textPages" | "figurePages" | "textlessPages") => sources.reduce((s, x) => s + (Number(json<Record<string, unknown>>(x.stats, {})[k]) || 0), 0);
  const kern = units.filter((u) => u.kern).sort((a, b) => handleNo(a.handle) - handleNo(b.handle));
  return {
    sources: sources.length, pages: sources.reduce((s, x) => s + x.pageCount, 0),
    textPages: stat("textPages"), figurePages: stat("figurePages"), textlessPages: stat("textlessPages"),
    lectures: lectures.length, units: units.length, kern: kern.length, kernNames: kern.map((u) => u.name),
    unitsByState: tally(units.map((u) => u.buildState || "pending")),
    unitsWithFacts: new Set(facts.filter((f) => f.status !== "dropped" && f.status !== "duplicate").map((f) => f.conceptId)).size,
    cards: units.filter((u) => u.cardRev > 0).length, facts: tally(facts.map((f) => f.status)),
    teachable: facts.filter((f) => isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk })).length,
    sets, procedures, edges: tally(edges.map((e) => `${e.type}:${e.status}`)),
    mergeProposals: edges.filter((e) => (e.type === "SAME_AS" || e.type === "EXTENDS") && e.status === "proposed").length, memoryUnits,
  };
}

// §3 Failure and stop

export interface UploadRemoval { removed: boolean; lectures: number; sources: number; archived: string[] }
export interface UploadCleanupOptions {
  /** The failure (its class picks the student's sentence); default: the run's error. */
  error?: unknown;
  /** Seams for suites: the archive delete and the push. */
  removeFile?: (url: string) => Promise<void>;
  push?: typeof sendPushNotification;
}
const KEPT: UploadRemoval = { removed: false, lectures: 0, sources: 0, archived: [] };

/** Verified facts decide whether an upload is kept: its run's or its lectures'. */
const verifiedOf = (userId: string, uploadId: string) =>
  prisma.conceptFact.count({ where: { userId, status: "verified", OR: [{ runId: uploadId }, { concept: { lecture: { uploadId } } }] } });

/** The upload's team lectures (their units, facts, cards, edges, memory and items cascade), its
 *  sources with their pages, and every archived object its sources, lectures or run name. [P11, SK-20] Nothing while a
 *  ladder lecture has that upload id: a Nachbauen's sources point at his originals, which stay. */
export async function removeUpload(userId: string, uploadId: string, removeFile: (url: string) => Promise<void>): Promise<UploadRemoval> {
  if (await prisma.conceptLecture.count({ where: { userId, uploadId, lane: "ladder" } })) return KEPT;
  const [lectures, sources, run] = await Promise.all([
    prisma.conceptLecture.findMany({ where: { userId, uploadId, lane: "team" }, select: { id: true, sourceMaterialContent: true } }),
    prisma.conceptSource.findMany({ where: { userId, uploadId }, select: { archiveUrl: true } }),
    prisma.conceptRun.findFirst({ where: { id: uploadId, userId }, select: { input: true } }),
  ]);
  const urls = [...new Set([
    ...sources.map((s) => s.archiveUrl).filter((u): u is string => !!u),
    ...lectures.flatMap((l) => archiveUrlsOf(l.sourceMaterialContent)),
    ...archiveUrlsOf(json<{ sourceMaterialContent?: unknown }>(run?.input, {}).sourceMaterialContent),
  ])];
  const gone = await prisma.conceptLecture.deleteMany({ where: { userId, id: { in: lectures.map((l) => l.id) } } });
  const dropped = await prisma.conceptSource.deleteMany({ where: { userId, uploadId } });
  const results = await Promise.allSettled(urls.map((url) => removeFile(url)));
  results.forEach((r, i) => { if (r.status === "rejected") console.error(`[concept-upload-store] archive delete failed for ${urls[i]}:`, r.reason); });
  return { removed: true, lectures: gone.count, sources: dropped.count, archived: urls };
}

/**
 * An upload that failed before K1 (book §5.2.5 failure matrix; the Reader failed on every attempt,
 * found no unit, or the request failed after storing its sources): unless a fact of it is already
 * verified, its run fails (`TEAM_TASK_ERRORS.runFailed` or the error) with its waiting tasks
 * cancelled, its lectures, sources and archived files go, its job ends `error` (or `cancelled`),
 * and — when a run existed, so the upload's stream may be gone — the push „Konzept-Upload
 * fehlgeschlagen“ says why (`conceptRunErrorMessage`); without a run the request answers itself.
 */
export async function failUploadBeforeK1(userId: string, uploadId: string, outcome: "error" | "cancelled", now: Date = new Date(), opts: UploadCleanupOptions = {}): Promise<UploadRemoval & { pushed: boolean }> {
  if (await verifiedOf(userId, uploadId)) return { ...KEPT, pushed: false };
  const run = await prisma.conceptRun.findFirst({ where: { id: uploadId, userId }, select: { status: true, error: true, language: true, subjectMain: true, label: true, callCount: true } });
  const message = opts.error !== undefined ? errText(opts.error) : run?.error ?? TEAM_TASK_ERRORS.runFailed;
  if (run) {
    await prisma.conceptRun.updateMany({
      where: { id: uploadId, userId, status: { notIn: TERMINAL_RUN } },
      data: outcome === "error" ? { status: "failed", error: message } : { status: "cancelled" },
    });
    const waiting = await prisma.conceptTask.findMany({ where: { runId: uploadId, userId, status: { in: ["queued", "parked"] } }, select: { id: true } });
    await cancelWaitingTasks(waiting.map((w) => w.id), now);
    await settleRun(uploadId, now);
  }
  const removal = await removeUpload(userId, uploadId, opts.removeFile ?? deleteFile);
  await prisma.backgroundJob.updateMany({
    where: { id: uploadId, userId, status: { in: ["pending", "processing"] } },
    data: { status: outcome, error: outcome === "error" ? message : null, completedAt: now },
  });
  if (!run || outcome !== "error") return { ...removal, pushed: false };
  const en = run.language === "english";
  const text = conceptRunErrorMessage("upload", run.language, opts.error ?? new Error(message), run.callCount === 0 ? "none" : "unknown");
  await (opts.push ?? sendPushNotification)({
    title: en ? "❌ Concept upload failed" : "❌ Konzept-Upload fehlgeschlagen",
    body: `${run.subjectMain || run.label}: ${text}`, tag: `concept-upload-error-${uploadId}`, userId,
  }).catch((e) => console.error("[concept-upload-store] push failed:", e));
  return { ...removal, pushed: true };
}

/**
 * The tray's stop of an upload (book §4.7 „Stop“): while no fact of it is verified, whatever it
 * stored goes (lectures, sources, archived files) and its still-waiting tasks are cancelled;
 * afterwards the committed stages stay (`removed` false). The caller stops the run and the job.
 */
export async function cancelUploadKnowledge(userId: string, uploadId: string, now: Date = new Date(), opts: Pick<UploadCleanupOptions, "removeFile"> = {}): Promise<UploadRemoval> {
  if (await verifiedOf(userId, uploadId)) return KEPT;
  const waiting = await prisma.conceptTask.findMany({ where: { runId: uploadId, userId, status: { in: ["queued", "parked"] } }, select: { id: true } });
  await cancelWaitingTasks(waiting.map((w) => w.id), now);
  return removeUpload(userId, uploadId, opts.removeFile ?? deleteFile);
}

// §4 Lecture delete

/** What a lecture's cascade takes, read before its row goes (`deleteLectureKnowledge` needs it). */
export interface LectureKnowledge { lectureId: string; uploadId: string; conceptIds: string[]; factIds: string[]; setIds: string[]; procedureIds: string[] }

export async function lectureKnowledgeRefs(userId: string, lectureId: string): Promise<LectureKnowledge | null> {
  const lecture = await prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: { uploadId: true, concepts: { select: { id: true } } } });
  if (!lecture) return null;
  const conceptIds = lecture.concepts.map((c) => c.id);
  const [facts, sets, procedures] = conceptIds.length ? await Promise.all([
    prisma.conceptFact.findMany({ where: { userId, conceptId: { in: conceptIds } }, select: { id: true } }),
    prisma.conceptFactSet.findMany({ where: { userId, conceptId: { in: conceptIds } }, select: { id: true } }),
    prisma.conceptProcedure.findMany({ where: { userId, conceptId: { in: conceptIds } }, select: { id: true } }),
  ]) : [[], [], []];
  return { lectureId, uploadId: lecture.uploadId, conceptIds, factIds: facts.map((f) => f.id), setIds: sets.map((s) => s.id), procedureIds: procedures.map((p) => p.id) };
}

export interface LectureKnowledgeCleanup { movedFacts: number; movedSets: number; memory: number; itemsStale: number; sources: number; archived: string[] }

/**
 * The lecture delete's additions (book §3.5), after the cascade took the lecture's concepts with
 * their revisions, facts, sets, procedures, edges and memory and its items with their attempts:
 * every other item that names a unit of the lecture (primary concept, facts, sets, cores,
 * procedures — an integration item too) turns `stale`; then facts and sets whose soft `lectureId`
 * is the lecture but that a merge moved onto another lecture's concept go with their memory rows
 * (facts last: a retry re-derives them from that `lectureId` alone); with the upload's last
 * lecture its ConceptSource rows go, and any archived file of them the material JSON does not
 * name (the route deletes those it names).
 */
export async function deleteLectureKnowledge(userId: string, refs: LectureKnowledge, opts: { lastOfUpload: boolean; sourceMaterialContent: string | null; removeFile?: (url: string) => Promise<void> }): Promise<LectureKnowledgeCleanup> {
  const [movedFacts, movedSets] = await Promise.all([
    prisma.conceptFact.findMany({ where: { userId, lectureId: refs.lectureId }, select: { id: true } }),
    prisma.conceptFactSet.findMany({ where: { userId, lectureId: refs.lectureId }, select: { id: true } }),
  ]);
  const factIds = movedFacts.map((f) => f.id);
  const setIds = movedSets.map((s) => s.id);
  const gone = {
    facts: new Set([...refs.factIds, ...factIds]), sets: new Set([...refs.setIds, ...setIds]),
    cores: new Set(refs.conceptIds), procedures: new Set(refs.procedureIds),
  };
  let itemsStale = 0;
  if (gone.facts.size + gone.sets.size + gone.cores.size + gone.procedures.size) {
    const items = await prisma.conceptItem.findMany({ where: { userId, status: { notIn: ["stale", "retired"] } }, select: { id: true, conceptId: true, targets: true } });
    const hit = items.filter((i) => {
      const t = json<Partial<Record<"facts" | "sets" | "cores" | "procedures", string[]>>>(i.targets, {});
      const any = (list: unknown, set: Set<string>) => Array.isArray(list) && list.some((id) => set.has(String(id)));
      return (i.conceptId !== null && gone.cores.has(i.conceptId)) || any(t.facts, gone.facts) || any(t.sets, gone.sets) || any(t.cores, gone.cores) || any(t.procedures, gone.procedures);
    });
    if (hit.length) {
      itemsStale = (await prisma.conceptItem.updateMany({
        where: { userId, id: { in: hit.map((i) => i.id) }, status: { notIn: ["stale", "retired"] } }, data: { status: "stale", version: { increment: 1 } },
      })).count;
    }
  }
  const memory = factIds.length + setIds.length ? (await prisma.conceptMemory.deleteMany({
    where: { userId, OR: [{ unitKind: "fact", unitId: { in: factIds } }, { unitKind: "set", unitId: { in: setIds } }] },
  })).count : 0;
  if (setIds.length) await prisma.conceptFactSet.deleteMany({ where: { userId, id: { in: setIds } } });
  if (factIds.length) await prisma.conceptFact.deleteMany({ where: { userId, id: { in: factIds } } });

  let sources = 0;
  let archived: string[] = [];
  if (opts.lastOfUpload) {
    const rows = await prisma.conceptSource.findMany({ where: { userId, uploadId: refs.uploadId }, select: { archiveUrl: true } });
    const named = new Set(archiveUrlsOf(opts.sourceMaterialContent));
    archived = [...new Set(rows.map((r) => r.archiveUrl).filter((u): u is string => !!u && !named.has(u)))];
    sources = (await prisma.conceptSource.deleteMany({ where: { userId, uploadId: refs.uploadId } })).count;
    const results = await Promise.allSettled(archived.map((url) => (opts.removeFile ?? deleteFile)(url)));
    results.forEach((r, i) => { if (r.status === "rejected") console.error(`[concept-upload-store] archive delete failed for ${archived[i]}:`, r.reason); });
  }
  return { movedFacts: factIds.length, movedSets: setIds.length, memory, itemsStale, sources, archived };
}
