/**
 * What he reads about his answers (book §6.4; split from `concept-attempts.ts` along the size cap):
 * an attempt's view — the verdict and a pro grade with the PDF's words (both
 * `concept-attempt-verdicts.ts`; D6, [owner, 2026-10-23]: nothing a model wrote), whether a micro
 * grade was right, the appeal, the RETRY and why-wrong follow-ups, a chain's next step with the
 * anchors of the facts the step cites, the grade's place in the queue — the Runde's item views, and
 * the responses his answers and taps get. Anchors appear only in a recorded attempt's view; a sealed
 * mock answer shows none (book §5.3 invariants).
 */
// SECTIONS (grep "^// §"): §1 view data · §2 attempts and items · §3 responses
import type { ConceptAttempt, ConceptRunde } from "@prisma/client";
import { prisma } from "@/lib/db";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import type { Depth, ItemFamily } from "@/lib/concepts/concept-item-contract";
import { appealAllowed } from "@/lib/concepts/concept-verdicts";
import { ITEM_SELECT, secretOf, type ItemRow } from "@/lib/concepts/concept-items-store";
import { factSources, labelFormOf, lectureInfo, serveItemView } from "@/lib/concepts/concept-item-views";
import { DEEPISH, languageOf } from "@/lib/concepts/concept-attempt-grade";
import { boundFactIds, deepView, verdictView, type ViewData } from "@/lib/concepts/concept-attempt-verdicts";
import { entriesOf, findRunde, queueOf } from "@/lib/concepts/concept-runde-queue";
import { imageChecksOf } from "@/lib/concepts/concept-image-facts";
import { readyImagesByConcept } from "@/lib/concepts/concept-image-store";
import { pendingItems, skipPending } from "@/lib/concepts/concept-session";
import type { AttemptResponse, AttemptView, RundeItemView, SourceRef, TapResponse } from "@/lib/concepts/study-views";

const json = <T,>(text: string | null | undefined, fallback: T): T => {
  try { return text ? (JSON.parse(text) as T) : fallback; } catch { return fallback; }
};

// §1 view data

/** The queue as he sees it: pending items at its head skipped forward (`concept-session.ts › pendingItems`). */
export const displayQueue = (queue: readonly string[], attempts: Parameters<typeof pendingItems>[0]): string[] => skipPending(queue, pendingItems(attempts)).queue;

async function loadViews(userId: string, rows: readonly ConceptAttempt[], now: Date): Promise<ViewData> {
  const items = new Map((await prisma.conceptItem.findMany({ where: { userId, id: { in: [...new Set(rows.map((a) => a.itemId))] } }, select: ITEM_SELECT })).map((i) => [i.id, i]));
  // every fact an item is bound to: its result quotes their anchors (D6)
  const factIds = new Set([...items.values()].flatMap((i) => boundFactIds(secretOf(i), i)));
  const conceptIds = [...new Set([...items.values()].map((i) => i.conceptId ?? "").filter(Boolean))];
  const [sources, concepts, images, follow, runden, tasks] = await Promise.all([
    factSources(userId, [...factIds]),
    prisma.concept.findMany({ where: { userId, id: { in: conceptIds } }, select: { id: true, name: true } }),
    readyImagesByConcept(userId, conceptIds),
    prisma.conceptItem.findMany({ where: { userId, dedupeKey: { in: rows.flatMap((a) => [`retry:${a.id}`, `why:${a.id}`]) } }, select: { id: true, dedupeKey: true, text: true, status: true } }),
    prisma.conceptRunde.findMany({ where: { userId, id: { in: [...new Set(rows.map((a) => a.rundeId ?? ""))] } } }),
    prisma.conceptTask.findMany({
      where: { userId, OR: [{ status: { in: ["queued", "parked", "running", "reducing"] }, key: { startsWith: "gr:" } }, { key: { in: rows.map((a) => `ap:${a.id}`) } }] },
      orderBy: [{ priorityClass: "asc" }, { priority: "desc" }, { createdAt: "asc" }], select: { key: true, status: true, input: true },
    }),
  ]);
  return {
    language: await languageOf(userId), today: studyDayNumber(now), items, sources, concepts: new Map(concepts.map((c) => [c.id, c])), images,
    follow: new Map(follow.filter((f) => f.status === "live" || f.status === "retired").map((f) => [f.dedupeKey, { id: f.id, text: f.text }])),
    runden: new Map(runden.map((r) => [r.id, r])), tasks,
  };
}

// §2 attempts and items

/** The page an appeal's ruling rests on (D6): the result's own quote on the page its verified page support cites — a
 *  bound fact's anchor, a calculation's Musterlösung line — as the PDF prints it, never the appeal model's quote of it
 *  (`concept-verdicts.ts › acceptAppeal` checks that one with edits allowed); else the fact a card patch corrected. */
function appealSource(note: { factId?: string; pageSupport?: { page?: number } | null } | null, quoted: readonly SourceRef[], d: ViewData): SourceRef | null {
  const page = note?.pageSupport?.page;
  return (typeof page === "number" ? quoted.find((x) => x.page === page) : undefined) ?? (note?.factId ? d.sources.get(note.factId) ?? null : null);
}

/** A sealed answer's grader by its family alone (SEC12-01: never by what grading did, nor when or by whom): [owner, 2026-10-23]
 *  the AI's for every typed one, code's for a tapped option. */
const sealedBy = (f: string): AttemptView["gradedBy"] => (DEEPISH.has(f) ? "deep" : f === "single_choice" ? "code" : "micro");

function attemptView(a: ConceptAttempt, d: ViewData): AttemptView {
  const item = d.items.get(a.itemId) as ItemRow;
  const s = secretOf(item);
  const family = item.family as ItemFamily;
  const r = a.rundeId ? d.runden.get(a.rundeId) : undefined;
  const sealed = a.mode === "mock" && r?.status !== "submitted";
  const state: AttemptView["state"] = sealed ? "sealed" : (a.status as AttemptView["state"]);
  const counts: AttemptView["countsAs"] = sealed ? "none" : a.status === "void" ? "void" : a.status === "pending" ? "pending" : a.status === "ungraded" ? "none"
    : a.grader === "override" ? "weak" : a.verdict === "correct" || a.verdict === "pass" ? "correct" : "miss";
  const own = (k: string) => (t: { key: string; input: string }) => t.key === k || t.key.startsWith(`${k}:`) || json<{ chain?: string[] }>(t.input, {}).chain?.includes(a.id);
  const open = d.tasks.filter((t) => t.status !== "failed" && t.status !== "cancelled");
  const pos = open.findIndex(own(`gr:${a.id}`));
  const appealNote = json<{ cardPatched?: boolean; factId?: string; pageSupport?: { page?: number } | null } | null>(a.appealNote, null);
  const appealFailed = a.appeal === "pending" && d.tasks.some((t) => t.key === `ap:${a.id}` && (t.status === "failed" || t.status === "cancelled"));
  let next: AttemptView["next"] = null;
  if (s?.family === "chain" && a.stepId) {
    const k = s.steps.findIndex((st) => st.id === a.stepId);
    const step = s.steps[k];
    if (step && s.steps[k + 1]) {
      // [owner, 2026-10-23] the reference is what the slides print: the anchors of the facts the step's
      // elements cite (a figure's names no text; one read off a picture says so), never a fact's rendering nor the model's element wording
      const cited = [...new Set(step.elements.flatMap((e) => e.factIds))].map((f) => d.sources.get(f)).filter((x): x is SourceRef => !!x);
      const pages = [...new Set(cited.map((c) => c.page).filter((p): p is number => p !== null))].sort((x, y) => x - y);
      const de = d.language !== "english";
      const quotes = [...new Set(cited.flatMap((c) => {
        const t = c.anchor?.trim(), q = de ? `„${t}“` : `"${t}"`;
        return c.anchorKind === "figure" || !t ? [] : [c.anchorKind === "image" ? `${q} (${de ? "aus Bild gelesen" : "read from an image"})` : q];
      }))];
      const where = pages.length ? `${de ? "S." : "p."} ${pages.join(", ")}` : "";
      // a step citing nothing (a legacy chain's) has none: empty, never a bare „Referenz:“ (`ConceptDeepItem` shows no block)
      const ref = quotes.length ? `${quotes.join(" · ")}${where ? ` (${where})` : ""}` : where;
      next = { stepId: s.steps[k + 1].id, text: s.steps[k + 1].text, reference: ref ? `${de ? "Referenz" : "Reference"}: ${ref}` : "" };
    }
  }
  const graded = !sealed && a.status === "graded";
  const follow = (k: string) => { const f = d.follow.get(k); return f ? { itemId: f.id, text: f.text } : null; };
  const verdict = sealed ? null : verdictView(a, item, s, d), deep = sealed ? null : deepView(a, item, s, d);
  return {
    id: a.id, itemId: a.itemId, rundeId: a.rundeId, state, regradable: !sealed && a.status === "ungraded", gradedBy: sealed ? sealedBy(family) : a.grader as AttemptView["gradedBy"],
    confidence: a.confidence as AttemptView["confidence"], guessed: a.guessFlag, dontKnow: a.gaveUp, countsAs: counts,
    verdict, micro: !sealed && graded && a.grader === "micro" && !DEEPISH.has(family) ? { ok: a.verdict === "correct" } : null, deep,
    appeal: sealed || a.appeal === "none" ? null : {
      state: appealFailed ? "error" : (a.appeal as "pending" | "kept" | "raised" | "lowered"), source: appealSource(appealNote, verdict?.sources ?? deep?.sources ?? [], d), cardPatched: !!appealNote?.cardPatched,
    },
    appealAllowed: !sealed && appealAllowed({
      family, gradedBy: a.grader as AttemptView["gradedBy"], status: a.status as "pending" | "graded" | "ungraded" | "void", appeal: a.appeal,
      gradedDay: a.gradedAt ? studyDayNumber(a.gradedAt) : null, today: d.today,
    }),
    retry: follow(`retry:${a.id}`), followUp: follow(`why:${a.id}`),
    next, confidentError: a.confidentError as AttemptView["confidentError"], queuePos: a.status === "pending" && pos >= 0 ? pos + 1 : null,
    // the module's name, a deep item's depth and form: the head names the answer as its item was named (VIS11-1/2)
    label: { moduleCode: item.moduleCode, moduleName: item.subjectMain, family, concept: graded && item.conceptId ? d.concepts.get(item.conceptId)?.name ?? null : null,
      depth: (item.depth ?? null) as Depth | null, depthForm: labelFormOf(item) },
    gradedAt: !sealed && a.gradedAt ? a.gradedAt.toISOString() : null, seen: a.seen,
  };
}

/**
 * GET /api/concepts/attempts?ids= and every response: his attempts as he reads them, in the order
 * asked (foreign and unknown ids left out). A sealed mock answer shows no verdict; keys, anchors and
 * element meanings only in a recorded attempt's view (book §5.3 invariants).
 */
export async function readAttemptViews(userId: string, ids: readonly string[], now: Date = new Date()): Promise<AttemptView[]> {
  const rows = await prisma.conceptAttempt.findMany({ where: { userId, id: { in: [...new Set(ids)] } } });
  if (!rows.length) return [];
  const d = await loadViews(userId, rows, now);
  const byId = new Map(rows.filter((a) => d.items.has(a.itemId)).map((a) => [a.id, a]));
  return ids.flatMap((id) => { const a = byId.get(id); return a ? [attemptView(a, d)] : []; });
}

/**
 * Item views of a Runde's entries (`serveItemView`): lecture header, the concept's name where the
 * header rule allows it, the frozen exposure, intake, relearn and criterion chips (need > 1: correct
 * recalls so far in this Runde), a chain's current step, a RETRY's parent result, the first-use tap
 * of a fact read from a picture (`concept-image-facts.ts › imageChecksOf`, over the whole Runde).
 */
export async function entryViews(userId: string, runde: ConceptRunde, itemIds?: readonly string[] | null, now: Date = new Date()): Promise<RundeItemView[]> {
  const entries = entriesOf(runde).filter((e) => !itemIds || itemIds.includes(e.itemId));
  const items = new Map((await prisma.conceptItem.findMany({ where: { userId, id: { in: entries.map((e) => e.itemId) } }, select: ITEM_SELECT })).map((i) => [i.id, i]));
  const [lectures, concepts, language, attempts, imageChecks] = await Promise.all([
    lectureInfo(userId, [...items.values()].map((i) => i.lectureId ?? "")),
    prisma.concept.findMany({ where: { userId, id: { in: [...items.values()].map((i) => i.conceptId ?? "") } }, select: { id: true, name: true } }),
    languageOf(userId),
    prisma.conceptAttempt.findMany({ where: { userId, rundeId: runde.id }, select: { itemId: true, status: true, stepId: true, verdict: true, gaveUp: true, climbContext: true } }),
    imageChecksOf(userId, runde),
  ]);
  const parents = [...items.values()].filter((i) => i.family === "retry" && i.parentAttemptId).map((i) => i.parentAttemptId as string);
  const parentViews = new Map((parents.length ? await readAttemptViews(userId, parents, now) : []).map((v) => [v.id, v]));
  const names = new Map(concepts.map((c) => [c.id, c.name]));
  return entries.flatMap((e) => {
    const item = items.get(e.itemId);
    if (!item) return [];
    const mine = attempts.filter((a) => a.itemId === item.id && a.status !== "void");
    const have = mine.filter((a) => a.verdict === "correct" && !a.gaveUp && a.climbContext !== "override").length;
    const parent = item.parentAttemptId ? parentViews.get(item.parentAttemptId) : undefined;
    return [serveItemView(item, {
      language, mode: runde.mode === "mock" ? "mock" : "study", lecture: item.lectureId ? lectures.get(item.lectureId) ?? null : null,
      conceptName: item.conceptId ? names.get(item.conceptId) ?? null : null, exposures: e.exp, intake: e.planKind === "intake", relearn: e.planKind === "relearn",
      criterion: e.criterion > 1 ? { need: e.criterion, have } : null, examFormat: e.examFormat, refresh: e.nonPromoting, estSeconds: Math.max(5, Math.round(e.minutes * 60)),
      chainStep: mine.filter((a) => a.stepId).length, ...(item.family === "retry" ? { retryOf: parent?.deep ? { attemptId: parent.id, result: parent.deep } : null } : {}),
      imageCheck: imageChecks.get(item.id) ?? null,
    })];
  });
}

// §3 responses

/** The Runde's queue as he sees it now (pending items at its head skipped forward); a mock sitting's as frozen (SEC12-01). */
export async function seenQueue(userId: string, runde: ConceptRunde): Promise<string[]> {
  if (runde.mode === "mock") return queueOf(runde);
  const rows = await prisma.conceptAttempt.findMany({ where: { userId, rundeId: runde.id }, select: { itemId: true, status: true, submittedAt: true, stepId: true } });
  return displayQueue(queueOf(runde), rows);
}

/** The AttemptResponse to an answer: his attempt's view, its Runde's queue as he sees it, the
 *  items code appended (a why-wrong follow-up). */
export async function responseFor(userId: string, attemptId: string, appendedIds: readonly string[], now: Date): Promise<AttemptResponse> {
  const [attempt] = await readAttemptViews(userId, [attemptId], now);
  const runde = attempt?.rundeId ? await findRunde(userId, attempt.rundeId) : null;
  if (!runde) return { attempt, queue: [], appended: [] };
  return { attempt, queue: await seenQueue(userId, runde), appended: appendedIds.length ? await entryViews(userId, runde, appendedIds, now) : [] };
}

/** What a tap on a recorded answer returns: the route's `TapResponse` (`POST
 *  /api/concepts/attempts/[id]`: the answer as it stands, the queue of `rundeId` — his open Runde
 *  the tap moved, named; null without one —, the items it appended there, a RETRY), and whether it
 *  enqueued work the route kicks for. */
export interface TapResult extends TapResponse { ok: true; enqueued: boolean }
export async function tapResult(userId: string, attemptId: string, enqueued: boolean, now: Date, appended: readonly string[] = [], rundeId?: string | null): Promise<TapResult> {
  const [attempt] = await readAttemptViews(userId, [attemptId], now);
  const runde = rundeId ? await findRunde(userId, rundeId) : null;
  return {
    ok: true, attempt, queue: runde ? await seenQueue(userId, runde) : null,
    appended: runde && appended.length ? await entryViews(userId, runde, appended, now) : [], rundeId: runde?.id ?? null, enqueued,
  };
}
