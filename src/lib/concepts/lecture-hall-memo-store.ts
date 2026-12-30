// Hörsaal-Modus step 2 (docs/concepts-hall.md › "Step 2: Zum Merken"): the server half of the slide memos — a deck's team
// run of kind "hall" started, resumed or replaced, the one-page PDF each call sends, the write of a reply and the view the
// hall polls. The removed story's columns hold them (no migration). Library code only enqueues: the routes kick the drain.
// No $transaction (root rule 5).

import { isUniqueViolation, prisma } from "@/lib/db";
import { downloadFile } from "@/lib/platform/blob-storage";
import { buildPagesPdf } from "@/lib/concepts/concept-pages";
import { TERMINAL_TASK_STATUSES, hallMemoPages, hallRunCap } from "@/lib/concepts/concept-team-contract";
import { hallStart } from "@/lib/concepts/concept-team-dag";
import { cancelRunTasks, createRun, readRun, resumeRun } from "@/lib/concepts/concept-team-runs";
import type { RunRecord } from "@/lib/concepts/concept-team-types";
import { NO_MEMOS, type HallMemo, type HallMemoAction, type HallMemoView, type HallSlideMemo } from "@/lib/concepts/lecture-hall-memo";

const OPEN_RUN = ["queued", "running", "parked"];
/** A run „Nochmal versuchen“ resumes: it ended short of every slide. */
const RETRYABLE = ["degraded", "failed", "cancelled"];
/** One run per deck and generation (`ConceptRun` is unique per user, kind and periodKey). */
export const hallPeriodKey = (deckId: string, gen: number) => `hall:${deckId}:${gen}`;
/** The page a `hall_memo` task explains, read back from its key (`concept-team-dag.ts › hallMemoKey`). */
const pageOfTaskKey = (key: string): number | null => {
  const m = /^hall:memo:(\d{1,4})$/.exec(key);
  return m ? Number(m[1]) : null;
};

/** The deck's current memo run: a run of kind "hall" with `hall_memo` tasks. A story run (removed 2026-10-19) a deck may
 *  still name until migration 20261019120000_concept_hall_story_removed ran counts as none, so it is never resumed. */
async function memoRunOf(runId: string | null): Promise<RunRecord | null> {
  if (!runId) return null;
  const run = await readRun(runId);
  if (!run || run.kind !== "hall") return null;
  return (await prisma.conceptTask.count({ where: { runId, role: "hall_memo" } })) ? run : null;
}

/* ── start, retry, rewrite ── */

export type MemoOutcome = { ok: true; started: boolean } | { ok: false; status: 404; error: string };

async function languageOf(userId: string): Promise<"german" | "english"> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
  return cfg?.language === "english" ? "english" : "german";
}

/** One slide row per page the run asks (1 … `pages`), made once; rows a deck has already are kept as they are — a row
 *  shows a memo only when the deck's current run wrote it. */
async function ensureSlideRows(deckId: string, pages: number): Promise<void> {
  const have = new Set((await prisma.conceptHallSlide.findMany({ where: { deckId }, select: { page: true } })).map((r) => r.page));
  const data = Array.from({ length: pages }, (_, i) => i + 1).filter((p) => !have.has(p)).map((page) => ({ deckId, page }));
  if (!data.length) return;
  try {
    await prisma.conceptHallSlide.createMany({ data });
  } catch (err) {
    // a second tab made the same rows meanwhile: they are there either way
    if (!isUniqueViolation(err)) throw err;
  }
}

/**
 * „start“ begins memos for a deck that has none (or whose run housekeeping removed, or a story run removed on 2026-10-19
 * left behind); a deck that has a run is left as it is. „retry“ resumes a run that ended short (`resumeRun`: its failed,
 * skipped and cancelled tasks again, the cap +50 % once). „rewrite“ stops the current run's waiting tasks and starts the
 * next generation; a reply of the old run that still lands is refused (`recordHallMemo`). A new generation's run is made
 * first and then named on the deck by compare-and-set on `storyGen`, so two tabs starting at once share one run. The
 * caller kicks the drain when `started`.
 */
export async function startMemos(userId: string, deckId: string, action: HallMemoAction, now: Date = new Date()): Promise<MemoOutcome> {
  const deck = await prisma.conceptHallDeck.findFirst({
    where: { id: deckId, userId }, select: { id: true, title: true, module: true, pageCount: true, storyRunId: true, storyGen: true },
  });
  if (!deck) return { ok: false, status: 404, error: "Not found" };
  const current = await memoRunOf(deck.storyRunId);
  if (action === "retry") {
    if (!current || !RETRYABLE.includes(current.status)) return { ok: true, started: false };
    return { ok: true, started: ((await resumeRun(current.id, now))?.revived ?? 0) > 0 };
  }
  if (action === "start" && current) return { ok: true, started: false };
  if (action === "rewrite" && current && OPEN_RUN.includes(current.status)) await cancelRunTasks(current.id, now);

  const gen = deck.storyGen + 1;
  const pages = hallMemoPages(deck.pageCount);
  await ensureSlideRows(deck.id, pages);
  const { run } = await createRun({
    userId, kind: "hall", periodKey: hallPeriodKey(deck.id, gen), label: deck.title, subjectMain: deck.module || null,
    language: await languageOf(userId), input: { deckId: deck.id }, callCap: hallRunCap(deck.pageCount),
  }, hallStart({ deckId: deck.id, pages }), now);
  const named = await prisma.conceptHallDeck.updateMany({ where: { id: deck.id, storyGen: deck.storyGen }, data: { storyGen: gen, storyRunId: run.id } });
  if (named.count) return { ok: true, started: true };
  // Another tab named a generation meanwhile: the same run when it raced for this one, else this run is not the deck's.
  const named2 = await prisma.conceptHallDeck.findUnique({ where: { id: deck.id }, select: { storyRunId: true } });
  if (named2?.storyRunId !== run.id) await cancelRunTasks(run.id, now);
  return { ok: true, started: false };
}

/* ── what the role reads ── */

/** The deck as the role composes it: its title, module, pages and archived PDF, and the run it currently names. */
export async function hallMemoDeckOf(userId: string, deckId: string): Promise<{ title: string; module: string; pageCount: number; archiveUrl: string; storyRunId: string | null } | null> {
  return prisma.conceptHallDeck.findFirst({
    where: { id: deckId, userId }, select: { title: true, module: true, pageCount: true, archiveUrl: true, storyRunId: true },
  });
}

/** How many archived decks one instance keeps in memory: a run asks one page after the other of the same deck. */
const PDF_CACHE_FILES = 2;
const pdfCache = new Map<string, Promise<Uint8Array>>();

/** Page `page` of an archived deck as a one-page PDF (`concept-pages.ts › buildPagesPdf`, the page intake's one cutter).
 *  The archive is downloaded once per instance and kept (the last `PDF_CACHE_FILES`); a failed download is not kept. */
export async function hallSlidePdf(archiveUrl: string, page: number): Promise<Buffer> {
  let load = pdfCache.get(archiveUrl);
  if (!load) {
    load = downloadFile(archiveUrl).then((b) => new Uint8Array(b));
    load.catch(() => pdfCache.delete(archiveUrl));
    pdfCache.set(archiveUrl, load);
    while (pdfCache.size > PDF_CACHE_FILES) pdfCache.delete(pdfCache.keys().next().value as string);
  }
  const slide = await buildPagesPdf(await load, [page]);
  return Buffer.from(slide);
}

/* ── what the role writes ── */

/** A checked memo onto its slide — only while `runId` is the deck's current run (compare-and-set on `storyRunId`), so a
 *  replaced generation's late reply changes nothing. False when refused or the slide has no row. */
export async function recordHallMemo(userId: string, deckId: string, runId: string, page: number, memo: HallMemo): Promise<boolean> {
  const deck = await prisma.conceptHallDeck.findFirst({ where: { id: deckId, userId, storyRunId: runId }, select: { id: true } });
  if (!deck) return false;
  const res = await prisma.conceptHallSlide.updateMany({ where: { deckId, page }, data: { story: memo.text, plain: memo.plain, skip: memo.skip, runId } });
  return res.count > 0;
}

/* ── the view ── */

/**
 * What the hall shows (`HallMemoView`): none without a run (or when its run is gone); preparing while it is open (waiting
 * while it is parked: the Abo's quota, credits); then ready, partial or failed by the slides its replies answered. Per slide:
 * done or skip once the current run wrote it, failed once its task ended without a write, else pending — only rows the
 * current run wrote are shown, so a replaced generation never shows through. `engine`: the account is not on the team
 * engine, which the run needs. Null for another account's or an unknown deck.
 */
export async function readMemos(userId: string, deckId: string, engine: string): Promise<HallMemoView | null> {
  const deck = await prisma.conceptHallDeck.findFirst({ where: { id: deckId, userId }, select: { id: true, storyRunId: true } });
  if (!deck) return null;
  if (engine !== "team") return { ...NO_MEMOS, state: "engine" };
  const run = await memoRunOf(deck.storyRunId);
  if (!run) return NO_MEMOS;
  const [tasks, rows] = await Promise.all([
    prisma.conceptTask.findMany({ where: { runId: run.id, role: "hall_memo" }, select: { key: true, status: true } }),
    prisma.conceptHallSlide.findMany({ where: { deckId: deck.id, runId: run.id }, select: { page: true, story: true, plain: true, skip: true } }),
  ]);
  const written = new Map(rows.filter((r) => r.skip || r.story).map((r) => [r.page, r]));
  const slides = tasks.flatMap((t): HallSlideMemo[] => {
    const page = pageOfTaskKey(t.key);
    if (page === null) return [];
    const row = written.get(page);
    if (row) return [{ page, status: row.skip ? "skip" : "done", text: row.skip ? "" : row.story, plain: row.skip ? "" : row.plain }];
    const ended = (TERMINAL_TASK_STATUSES as readonly string[]).includes(t.status);
    return [{ page, status: ended ? "failed" : "pending", text: "", plain: "" }];
  }).sort((a, b) => a.page - b.page);
  const done = slides.filter((s) => s.status === "done" || s.status === "skip").length;
  const open = OPEN_RUN.includes(run.status);
  const state = open ? "preparing" : done === 0 ? "failed" : done >= slides.length ? "ready" : "partial";
  return { state, progress: { done, total: slides.length }, waiting: run.status === "parked", slides };
}
