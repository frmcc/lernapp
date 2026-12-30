/**
 * The knowledge store of the Konzept-Lernen team engine (docs/concepts-team.md, book §5.2.5, §5.5):
 * an upload's sources and pages, the K1 commit of topics and units (`createTeamLectures`), the
 * pages a grader cites (`citedPageText`) and the module codes of ladder rows. One store split in
 * three along the size cap: a builder's facts, the verdicts and the typed card revisions are
 * `concept-fact-store.ts`'s (that third introduces memory units, so the other two stay free of
 * the memory store the ladder's `concept-store.ts` would otherwise reach), the upload's reads,
 * coverage, counts, failure, stop and lecture delete are `concept-upload-store.ts`'s.
 *
 * Every write is row by row, P2002 = already there (D43), never inside `$transaction` (root rule 5),
 * and scoped to the user; a unit that vanished mid-run (lecture deleted) is skipped, never an error.
 * Library code only enqueues and never kicks a drain (D41). Team units are born `lane "team"` and
 * stay `tracked=false` (D4): nothing here writes a ladder column or a date.
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import { CARD_VERSION, type ConceptCard } from "@/lib/concepts/concept-card";
import { moduleCodeOf } from "@/lib/concepts/concept-facts";
import { nextHandles, topicsMatch } from "@/lib/concepts/concept-knowledge";
import { unitNameKey, type JoinedFigure, type JoinedUnit, type ReaderJoin } from "@/lib/concepts/concept-reader-join";
import { EXTRACTOR_VERSION, type SourceExtract } from "@/lib/concepts/concept-page-model";
import { dropSkippedTranscripts, pagesIn, patchSourceStats } from "@/lib/concepts/concept-transcript-store";
import { commitEdges, type EdgeWrite } from "@/lib/concepts/concept-graph-store";

// SECTIONS (grep "^// §"):
//   §1 Shared · §2 Sources · §3 K1 · §4 Cited pages and module codes

// §1 Shared

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

/** A module's code: his profile's (the editable one, D37), else `moduleCodeOf(subjectMain)`. */
export async function moduleCodeFor(userId: string, semester: number, subjectMain: string): Promise<string> {
  const profile = await prisma.conceptModuleProfile.findFirst({ where: { userId, semester, subjectMain }, orderBy: { teil: "asc" }, select: { moduleCode: true } });
  return profile?.moduleCode || moduleCodeOf(subjectMain);
}

/** The K1 record a team lecture keeps under `coverage.k1`: its topic, the Reader's trusted skips,
 *  unread ranges and figures, and per unit handle what the Concept row has no column for. */
export interface K1Record {
  topicRef: string;
  skips: { sourceId: string; page: number; reason: string }[];
  uncovered: { sourceId: string; from: number; to: number }[];
  figures: JoinedFigure[];
  units: Record<string, { sourceId: string; precision: boolean; pagesUnverified: boolean; alsoPages?: { from: number; to: number }[] }>;
}
export const k1Of = (coverage: string): K1Record =>
  ({ topicRef: "", skips: [], uncovered: [], figures: [], units: {}, ...json<{ k1?: Partial<K1Record> }>(coverage, {}).k1 });

/**
 * Read-modify-write of a lecture's `coverage` JSON with `updatedAt` as the compare-and-set, so
 * the K1 record and the coverage numbers (two writers) never erase each other. False when the
 * lecture is gone or the CAS kept losing.
 */
export async function patchCoverage(userId: string, lectureId: string, patch: (cov: Record<string, unknown>) => Record<string, unknown>): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: { coverage: true, updatedAt: true } });
    if (!row) return false;
    const next = JSON.stringify(patch(json<Record<string, unknown>>(row.coverage, {})));
    const res = await prisma.conceptLecture.updateMany({ where: { id: lectureId, userId, updatedAt: row.updatedAt }, data: { coverage: next } });
    if (res.count) return true;
  }
  return false;
}

// §2 Sources

export interface SourceFile {
  name: string; mimeType: string; extract: SourceExtract;
  /** `concept-pages.ts › sourceFingerprint(…).sha256`. */
  sha256: string; archiveUrl: string | null;
  kind?: "lecture" | "sheet" | "solution"; examLiterature?: boolean;
}
export interface SavedSource { sourceId: string; ordinal: number; name: string; pageCount: number; textPages: number; created: boolean }

/**
 * [P9b] The page flags a `ConceptSourcePage` row has no column for, kept in its source's `stats`
 * JSON beside the extraction's counts (no migration): the body-sparse and picture-body pages
 * (`concept-page-model.ts › SourcePageDraft`), the pages whose transcript stands in their text
 * (`concept-anchor.ts › applyTranscripts`, written by `saveTranscripts`) and [P9d] those whose last
 * transcript the guard rejected (`transcriptRejected`: they stay on the figure path); [P9h5] the large figures.
 */
export interface SourcePageFlags {
  bodySparse: ReadonlySet<number>; pictureBody: ReadonlySet<number>; transcribed: ReadonlySet<number>; transcriptRejected: ReadonlySet<number>;
  largeFigure: ReadonlySet<number>;
}
const sortedPages = (pages: Iterable<number>): number[] => [...new Set(pages)].sort((a, b) => a - b);
/** A source's page flags from its stored `stats` (a source stored before P9b: none). */
export function sourcePageFlags(stats: string | null | undefined): SourcePageFlags {
  const s = json<Record<string, unknown>>(stats, {});
  return {
    bodySparse: new Set(pagesIn(s.bodySparsePages)), pictureBody: new Set(pagesIn(s.pictureBodyPages)), transcribed: new Set(pagesIn(s.transcribedPages)),
    transcriptRejected: new Set(pagesIn(s.transcriptRejectedPages)), largeFigure: new Set(pagesIn(s.largeFigurePages)),
  };
}
/** [P9h5] A source's pages a transcriber reads (`concept-page-model.ts › transcriberPagesOf`), from its `stats`. */
export function sourceTranscriberPages(stats: string | null | undefined): number[] {
  const f = sourcePageFlags(stats);
  return sortedPages([...f.pictureBody, ...f.largeFigure]);
}
/** The `stats` JSON a source is stored with: the extraction's counts and its page flags. */
const statsOf = (x: SourceExtract): string => JSON.stringify({
  ...x.stats, bodySparsePages: x.pages.filter((p) => p.bodySparse).map((p) => p.page), pictureBodyPages: x.pages.filter((p) => p.pictureBody).map((p) => p.page),
  ...(x.pages.some((p) => p.largeFigure) ? { largeFigurePages: x.pages.filter((p) => p.largeFigure).map((p) => p.page) } : {}),
});

/**
 * An upload's files as ConceptSource rows (ordinal 1… in upload order) with their pages, one
 * `createMany` per fresh source (D43: its pages cannot exist yet); a page write that fails takes
 * its source with it; the page flags without a column go into `stats` (`sourcePageFlags`).
 * Idempotent: a source already stored for (upload, ordinal) is returned as is.
 */
export async function saveSources(userId: string, upload: { uploadId: string; semester: number; subjectMain: string }, files: readonly SourceFile[]): Promise<SavedSource[]> {
  const existing = await prisma.conceptSource.findMany({ where: { userId, uploadId: upload.uploadId }, select: { id: true, ordinal: true, name: true, pageCount: true, textPages: true } });
  const out: SavedSource[] = [];
  for (const [i, f] of files.entries()) {
    const ordinal = i + 1;
    const had = existing.find((s) => s.ordinal === ordinal);
    if (had) { out.push({ sourceId: had.id, ordinal, name: had.name, pageCount: had.pageCount, textPages: had.textPages, created: false }); continue; }
    const x = f.extract;
    const row = await prisma.conceptSource.create({
      data: {
        userId, uploadId: upload.uploadId, ordinal, kind: f.kind ?? "lecture", name: f.name, mimeType: f.mimeType, format: x.format, layout: x.layout,
        pageCount: x.pageCount, textPages: x.stats.textPages, semester: upload.semester, subjectMain: upload.subjectMain,
        archiveUrl: f.archiveUrl, sha256: f.sha256, extractor: EXTRACTOR_VERSION, stats: statsOf(x), examLiterature: f.examLiterature ?? false,
      },
      select: { id: true },
    });
    try {
      await prisma.conceptSourcePage.createMany({
        data: x.pages.map((p) => ({
          sourceId: row.id, userId, page: p.page, label: p.label, title: p.title, text: p.text, tableText: p.tableText,
          words: p.words, hasTable: p.hasTable, figureHeavy: p.figureHeavy, textless: p.textless,
        })),
      });
    } catch (err) {
      await prisma.conceptSource.deleteMany({ where: { id: row.id, userId } }).catch(() => {});
      throw err;
    }
    out.push({ sourceId: row.id, ordinal, name: f.name, pageCount: x.pageCount, textPages: x.stats.textPages, created: true });
  }
  return out;
}

/**
 * [P9b decision (b)] A transcriber's ACCEPTED pages into their rows: each page's new text (its own
 * text, IMAGE_TEXT_MARK, the transcript — `concept-anchor.ts › applyTranscripts`, so a repeat
 * replaces the earlier transcript), then its source's stats: the pages added to `transcribedPages`
 * and [P9d] the guard's verdicts (`concept-transcribe.ts › checkTranscripts`) in
 * `transcriptRejectedPages` — a rejected page added, an accepted one taken out (a re-read group that
 * passes). A rejected transcript is never written. [P9d Must 6] A page's `tableText` is written
 * with it when given (its own rows, then the transcript's rows after the mark), so a builder's cell
 * anchor into a transcribed table is located. Flags and word counts stay the extraction's. Returns
 * the pages written. [P9g, Could 1] No pages and a failed check: a single read the content filter
 * blocked (`team-transcribe-reducer.ts › transcriberFailed`) — the page is listed rejected, so the
 * measure names it.
 */
export async function saveTranscripts(
  userId: string, sourceId: string, pages: readonly { page: number; text: string; tableText?: string }[], checks: readonly { page: number; accepted: boolean }[] = [],
): Promise<number> {
  let written = 0;
  for (const p of pages) {
    const data = p.tableText === undefined ? { text: p.text } : { text: p.text, tableText: p.tableText };
    const res = await prisma.conceptSourcePage.updateMany({ where: { userId, sourceId, page: p.page }, data });
    written += res.count;
  }
  if (!pages.length && !checks.length) return written;
  const passed = new Set([...pages.map((p) => p.page), ...checks.filter((c) => c.accepted).map((c) => c.page)]);
  await patchSourceStats(userId, sourceId, ({ transcriptRejectedPages: before, ...stats }) => {
    const rejected = sortedPages([...pagesIn(before), ...checks.filter((c) => !c.accepted).map((c) => c.page)].filter((p) => !passed.has(p)));
    const transcribedPages = sortedPages([...pagesIn(stats.transcribedPages), ...pages.map((p) => p.page)]);
    return { ...stats, transcribedPages, ...(rejected.length ? { transcriptRejectedPages: rejected } : {}) };
  });
  return written;
}

/** [P9d] The Reader's trusted skips of an upload (its lectures' K1 records), distinct; none before its join
 *  (`concept-transcript-store.ts › dropSkippedTranscripts` drops their transcripts). */
export async function uploadSkips(userId: string, uploadId: string): Promise<{ sourceId: string; page: number }[]> {
  const lectures = await prisma.conceptLecture.findMany({ where: { userId, uploadId }, select: { coverage: true } });
  const out = new Map<string, { sourceId: string; page: number }>();
  for (const l of lectures) for (const s of k1Of(l.coverage).skips) out.set(`${s.sourceId}|${s.page}`, { sourceId: s.sourceId, page: s.page });
  return [...out.values()];
}

/** The ladder's material JSON (`{fileUrl, files[], filesExpected}`) from an upload's sources, so
 *  today's source route opens a team lecture's file too (K-U6). */
async function materialJson(userId: string, uploadId: string): Promise<string | null> {
  const rows = await prisma.conceptSource.findMany({ where: { userId, uploadId }, orderBy: { ordinal: "asc" }, select: { name: true, mimeType: true, archiveUrl: true } });
  const files = rows.filter((r) => r.archiveUrl).map((r) => ({ url: r.archiveUrl as string, mimeType: r.mimeType, name: r.name }));
  return rows.length ? JSON.stringify({ fileUrl: files[0]?.url ?? "", files, filesExpected: rows.length }) : null;
}

// §3 K1

export interface TeamLectureInput {
  userId: string;
  /** The upload's run id (= job id = `ConceptLecture.uploadId`). */
  runId: string;
  semester: number; subjectMain: string;
  /** The run's language: the material's when the Reader did not say. */
  language: "german" | "english";
  join: ReaderJoin;
  /** The upload form's title, for a topic the Reader left untitled. */
  lectureTitle?: string;
  /** Default: built from the upload's sources (`materialJson`). */
  sourceMaterialContent?: string | null;
}
export interface TeamLectures {
  /** False: every unit of the join was already stored (a reducer re-run), no row written. */
  created: boolean;
  /** Every topic lecture of the upload. */
  lectures: { id: string; topicRef: string; title: string; created: boolean }[];
  /** Join handle → its row (stored earlier or created now). */
  units: Map<string, { id: string; lectureId: string }>;
  /** The units this call created, in the join's order: what the builder planner still has to plan. */
  newUnitIds: string[];
  edges: { created: number; existing: number };
}
type StoredUnit = { id: string; handle: string; name: string; lectureId: string; kern: boolean; depthFull: boolean };

const materialLanguage = (said: string, fallback: "german" | "english"): "german" | "english" =>
  /^\s*(en|engl)/i.test(said) ? "english" : /^\s*(de|deutsch|german)/i.test(said) ? "german" : fallback;
/** A placeholder v1 card until the typed card lands (definition "", plans „-“), with the partner handles. */
export const placeholderCard = (partners: readonly string[]): string => {
  const card: ConceptCard & { partners?: string[] } = { v: CARD_VERSION, definition: "", keyPoints: [], evidence: [], workedExample: "", examRelevance: "", plans: ["-", "-", "-", "-", "-"], avoid: "" };
  if (partners.length) card.partners = [...partners];
  return JSON.stringify(card);
};

/**
 * K1 (book §5.2.5 „Reader“ 8): one ConceptLecture per topic that holds units — `lane team`,
 * `status ready` from its first write (the building sweep never deletes a slow build),
 * `buildState building`, module code, argument, discipline, exam hints, material JSON and the K1
 * record — and its units as Concept rows: `lane team`, `tracked` false whatever the rank (D4,
 * K-D11), KIND, tier, emphasis, located pages, Kern, `depthFull`, `buildState pending`, the cycle
 * size and a placeholder v1 card with the partner handles; then the Reader's DEPENDS_ON /
 * CONFUSED_WITH edges and the likely repeats' proposed SAME_AS.
 *
 * Additive and idempotent, row by row: a unit whose name (`unitNameKey`) the upload already
 * stores keeps its row, so a reducer re-run writes nothing and a later join (the `rest` part)
 * adds only its new units — never more Kern or `depthFull` than the join itself grants — and
 * refreshes every lecture's K1 record (skips, unread ranges, figures). A failure deletes what
 * this call created, mirroring `concept-store.ts › createLectureWithConcepts`.
 */
export async function createTeamLectures(t: TeamLectureInput): Promise<TeamLectures> {
  const { userId, runId, join } = t;
  if (!join.ok || !join.units.length) throw new Error(`createTeamLectures: the Reader join has no units (${join.failure ?? "empty"})`);
  const prior = await prisma.conceptLecture.findMany({
    where: { userId, uploadId: runId, lane: "team", kind: "lecture" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, title: true, coverage: true, concepts: { select: { id: true, handle: true, name: true, lectureId: true, kern: true, depthFull: true } } },
  });
  const stored: StoredUnit[] = prior.flatMap((l) => l.concepts);
  const byName = new Map<string, StoredUnit>();
  for (const c of stored) if (!byName.has(unitNameKey(c.name))) byName.set(unitNameKey(c.name), c);
  const units = new Map<string, { id: string; lectureId: string }>();
  const fresh: JoinedUnit[] = [];
  for (const u of join.units) {
    const hit = byName.get(unitNameKey(u.name));
    if (hit) units.set(u.handle, { id: hit.id, lectureId: hit.lectureId }); else fresh.push(u);
  }
  const titleOf = (ref: string) => join.topics.find((tp) => tp.ref === ref)?.title.trim() || t.lectureTitle?.trim() || t.subjectMain;
  const lectures = prior.map((l) => ({ id: l.id, topicRef: k1Of(l.coverage).topicRef, title: l.title, created: false }));
  const lectureFor = (ref: string) => lectures.find((l) => l.topicRef === ref)
    ?? lectures.find((l) => !l.topicRef && (l.title === titleOf(ref) || topicsMatch(l.title, titleOf(ref))));

  const createdLectures: string[] = [];
  const createdUnits: string[] = [];
  try {
    if (fresh.length) {
      const [moduleCode, material] = await Promise.all([
        moduleCodeFor(userId, t.semester, t.subjectMain),
        t.sourceMaterialContent !== undefined ? Promise.resolve(t.sourceMaterialContent) : materialJson(userId, runId),
      ]);
      const language = materialLanguage(join.language, t.language);
      for (const ref of [...new Set(fresh.map((u) => u.topicRef))]) {
        const known = lectureFor(ref);
        if (known) { known.topicRef ||= ref; continue; }
        const tp = join.topics.find((x) => x.ref === ref);
        const row = await prisma.conceptLecture.create({
          data: {
            userId, uploadId: runId, semester: t.semester, subjectMain: t.subjectMain, title: titleOf(ref), summary: tp?.summary ?? "", notation: join.notation,
            language, status: "ready", sourceMaterialContent: material, lane: "team", kind: "lecture", moduleCode,
            argument: JSON.stringify(tp?.argument ?? []), discipline: join.discipline, examHints: JSON.stringify(tp?.examHints ?? []),
            buildState: "building", buildRunId: runId, coverage: "{}",
          },
          select: { id: true },
        });
        createdLectures.push(row.id);
        lectures.push({ id: row.id, topicRef: ref, title: titleOf(ref), created: true });
      }
      // Never more Kern or depthFull than the join grants, counting what is stored (a later join
      // re-ranks every unit; the stored ones keep their flags).
      let kernLeft = Math.max(0, join.units.filter((u) => u.kern).length - stored.filter((c) => c.kern).length);
      let fullLeft = Math.max(0, join.units.filter((u) => u.depthFull).length - stored.filter((c) => c.depthFull).length);
      const taken = new Set(stored.map((c) => c.handle));
      for (const u of fresh) {
        const lecture = lectureFor(u.topicRef) as { id: string };
        const kern = u.kern && kernLeft > 0;
        const depthFull = kern && u.depthFull && fullLeft > 0;
        if (kern) kernLeft--;
        if (depthFull) fullLeft--;
        let handle = taken.has(u.handle) ? nextHandles(taken, "K", 1)[0] : u.handle;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const row = await prisma.concept.create({
              data: {
                userId, lectureId: lecture.id, semester: t.semester, subjectMain: t.subjectMain, handle, name: u.name, rank: kern ? "A" : u.rank === "A" ? "B" : u.rank,
                kind: u.kind, tricky: kern && u.tricky, card: placeholderCard([...new Set([...u.confusableWith, ...u.dependsOn])]), tracked: false,
                cycleSize: kern ? u.cycleSize : 1, lane: "team", cardKind: u.kind, moduleCode, tier: u.tier, emphasis: u.emphasis, kern, depthFull,
                pageFrom: u.pageFrom, pageTo: u.pageTo, buildState: "pending", runId,
              },
              select: { id: true, lectureId: true },
            });
            taken.add(handle);
            createdUnits.push(row.id);
            units.set(u.handle, row);
            break;
          } catch (err) {
            if (!isUniqueViolation(err)) throw err;
            // (lecture, handle) taken meanwhile: the same unit (a concurrent K1) maps, another takes the next handle.
            const other = await prisma.concept.findFirst({ where: { userId, lectureId: lecture.id, handle }, select: { id: true, name: true, lectureId: true } });
            if (other && unitNameKey(other.name) === unitNameKey(u.name)) { units.set(u.handle, { id: other.id, lectureId: other.lectureId }); break; }
            taken.add(handle);
            handle = nextHandles(taken, "K", 1)[0];
          }
        }
      }
    }
    // Every lecture's K1 record: this join's skips, unread ranges and figures, its units' extras.
    const handles = new Map((await prisma.concept.findMany({ where: { userId, id: { in: [...units.values()].map((u) => u.id) } }, select: { id: true, handle: true } })).map((c) => [c.id, c.handle]));
    for (const lecture of lectures) {
      const mine = join.units.filter((u) => units.get(u.handle)?.lectureId === lecture.id);
      const own = new Set(mine.map((u) => u.handle));
      await patchCoverage(userId, lecture.id, (cov) => {
        const old = k1Of(JSON.stringify(cov));
        const extras = Object.fromEntries(mine.map((u) => [handles.get(units.get(u.handle)?.id ?? "") ?? u.handle, { sourceId: u.sourceId, precision: u.precision, pagesUnverified: u.pagesUnverified, ...(u.alsoPages ? { alsoPages: u.alsoPages } : {}) }]));
        const k1: K1Record = {
          topicRef: old.topicRef || lecture.topicRef, skips: join.skips, uncovered: join.uncovered,
          figures: join.figures.filter((f) => !f.handles.length || f.handles.some((h) => own.has(h))), units: { ...extras, ...old.units },
        };
        return { ...cov, k1 };
      });
    }
    // [P9d] A page the Reader skipped keeps no transcript (the transcriber read it beside the Reader).
    await dropSkippedTranscripts(userId, runId, join.skips);
    const edges: EdgeWrite[] = [];
    for (const e of join.edges) {
      const from = units.get(e.fromHandle);
      const toId = e.toHandle ? units.get(e.toHandle)?.id : e.toConceptId;
      if (from && toId) edges.push({ fromId: from.id, toId, type: e.type, basis: e.basis, origin: e.origin, status: e.status, sourceLectureId: from.lectureId });
    }
    const committed = await commitEdges(userId, edges);
    return {
      created: createdLectures.length + createdUnits.length > 0, lectures, units, newUnitIds: createdUnits,
      edges: { created: committed.created, existing: committed.existing + committed.updated },
    };
  } catch (err) {
    await prisma.concept.deleteMany({ where: { userId, id: { in: createdUnits } } }).catch((e) => console.error("[concept-knowledge-store] K1 cleanup (units) failed:", e));
    await prisma.conceptLecture.deleteMany({ where: { userId, id: { in: createdLectures } } }).catch((e) => console.error("[concept-knowledge-store] K1 cleanup (lectures) failed:", e));
    throw err;
  }
}

// §4 Cited pages and module codes

/** A grader's PAGES block: ≤ CITED_PAGES_MAX pages, each ≤ CITED_PAGE_CHARS, trimmed to
 *  ±CITED_ANCHOR_WINDOW characters around the cited facts' anchors (book §5.3.7). */
export const CITED_PAGES_MAX = 4;
export const CITED_PAGE_CHARS = 2_500;
export const CITED_ANCHOR_WINDOW = 1_200;
export interface CitedPage { sourceId: string; page: number; label: string | null; title: string; text: string; factIds: string[] }

/** Where an anchor stands in a page text: its words in order across any whitespace, case-blind;
 *  failing that its first five words. */
function anchorSpan(text: string, anchor: string): [number, number] | null {
  const words = anchor.replace(/[„“”"«»]/g, " ").trim().split(/\s+/).filter(Boolean);
  for (const n of [words.length, Math.min(5, words.length)]) {
    if (!n) return null;
    const re = new RegExp(words.slice(0, n).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+"), "i");
    const m = re.exec(text);
    if (m) return [m.index, m.index + m[0].length];
  }
  return null;
}

/** A page's text cut to windows around its anchors (merged, joined „ … “); the head without any. */
export function trimAroundAnchors(text: string, anchors: readonly string[]): string {
  if (text.length <= CITED_PAGE_CHARS) return text;
  const spans = anchors.map((a) => anchorSpan(text, a)).filter((s): s is [number, number] => s !== null)
    .map(([a, b]): [number, number] => [Math.max(0, a - CITED_ANCHOR_WINDOW), Math.min(text.length, b + CITED_ANCHOR_WINDOW)])
    .sort((x, y) => x[0] - y[0]);
  if (!spans.length) return text.slice(0, CITED_PAGE_CHARS);
  const merged: [number, number][] = [];
  for (const s of spans) { const last = merged[merged.length - 1]; if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1]); else merged.push([...s]); }
  return merged.map(([a, b]) => `${a > 0 ? "… " : ""}${text.slice(a, b).trim()}${b < text.length ? " …" : ""}`).join("\n").slice(0, CITED_PAGE_CHARS);
}

/** The pages the given facts cite (first-cited first), text and table rows trimmed around their
 *  anchors; a fact without a source or of another user is skipped. */
export async function citedPageText(userId: string, factIds: readonly string[]): Promise<CitedPage[]> {
  if (!factIds.length) return [];
  const rows = await prisma.conceptFact.findMany({ where: { userId, id: { in: [...new Set(factIds)] } }, select: { id: true, sourceId: true, page: true, anchor: true } });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const groups = new Map<string, { sourceId: string; page: number; factIds: string[]; anchors: string[] }>();
  for (const id of factIds) {
    const f = byId.get(id);
    if (!f?.sourceId) continue;
    const key = `${f.sourceId}|${f.page}`;
    const g = groups.get(key) ?? (groups.size < CITED_PAGES_MAX ? { sourceId: f.sourceId, page: f.page, factIds: [], anchors: [] } : undefined);
    if (!g) continue;
    groups.set(key, g);
    if (!g.factIds.includes(f.id)) { g.factIds.push(f.id); g.anchors.push(f.anchor); }
  }
  if (!groups.size) return [];
  const pages = await prisma.conceptSourcePage.findMany({
    where: { userId, OR: [...groups.values()].map((g) => ({ sourceId: g.sourceId, page: g.page })) },
    select: { sourceId: true, page: true, label: true, title: true, text: true, tableText: true },
  });
  const out: CitedPage[] = [];
  for (const g of groups.values()) {
    const p = pages.find((x) => x.sourceId === g.sourceId && x.page === g.page);
    if (!p) continue;
    const full = p.tableText ? `${p.text}\n${p.tableText}` : p.text;
    out.push({ sourceId: g.sourceId, page: g.page, label: p.label, title: p.title, text: trimAroundAnchors(full, g.anchors), factIds: g.factIds });
  }
  return out;
}

/**
 * Fills `moduleCode` on his ladder lectures and concepts that have none (D37): one `updateMany`
 * per table and (semester, module), with the profile's code else `moduleCodeOf`. Returns the
 * rows filled.
 */
export async function ensureModuleCodes(userId: string): Promise<number> {
  const [lectures, concepts] = await Promise.all([
    prisma.conceptLecture.groupBy({ by: ["semester", "subjectMain"], where: { userId, moduleCode: "" } }),
    prisma.concept.groupBy({ by: ["semester", "subjectMain"], where: { userId, moduleCode: "" } }),
  ]);
  const keys = new Map([...lectures, ...concepts].map((g) => [`${g.semester}|${g.subjectMain}`, g]));
  let filled = 0;
  for (const { semester, subjectMain } of keys.values()) {
    const moduleCode = await moduleCodeFor(userId, semester, subjectMain);
    const where = { userId, semester, subjectMain, moduleCode: "" };
    filled += (await prisma.conceptLecture.updateMany({ where, data: { moduleCode } })).count;
    filled += (await prisma.concept.updateMany({ where, data: { moduleCode } })).count;
  }
  return filled;
}
