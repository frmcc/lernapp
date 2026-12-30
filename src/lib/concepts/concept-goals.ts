/**
 * The lecturer's own learning objectives and check questions of a Konzept-Lernen team upload — „Lernziele“ and
 * „Prüffragen“ (owner, 2026-10-15; docs/concepts-team-upload.md › "Lernziele"): the `goal_reader` task the upload
 * starts with and the readers wait for (`planGoalsTask`, `afterGoals`), the code check that keeps only what stands
 * verbatim on the slides (`verifyGoals`; the practice cues it shares with the attach check: `concept-practice-cues.ts ›
 * practiceMark`), what the Reader join makes of the verified goals (`applyGoals`, `goalSkips`)
 * and how a topic lecture stores and shows them (`goalsOfTopic`, `goalViewsOf`; a merged unit's survivor: `survivorOf`).
 *
 * A model finds them — lecturers word and place them too differently for code (a title, a closing slide, one block per
 * section) —; code only checks: a copied text not found on the slides is dropped, never repaired.
 *
 * Pure: no I/O, no prompt text, no model call. The store: `concept-goal-store.ts`; the IO: `src/lib/quiz/team-goals-io.ts`.
 */
import type { Tier } from "@/lib/concepts/concept-facts";
import { normalizeDe } from "@/lib/concepts/concept-normalize";
import { markPageOf, practiceMark, type MarkPage } from "@/lib/concepts/concept-practice-cues";
import { unquote } from "@/lib/concepts/concept-blocks";
import { upperKey, type KnowledgePage, type PageRef } from "@/lib/concepts/concept-knowledge";
import { findQuote, type PageSkip } from "@/lib/concepts/concept-reader-upload";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { GROUP, UPLOAD_PRIORITY } from "@/lib/concepts/concept-team-dag";
import type { NewTask } from "@/lib/concepts/concept-team-types";
import type { LecturerGoalView } from "@/lib/concepts/library-views";

// SECTIONS (grep "^// §"):
//   §1 Goals and the task · §2 The check · §3 The Reader join · §4 Topic lectures and the view

// §1 Goals and the task

export type GoalKind = "objective" | "question";
/** One verified goal: an objective's sentence, or a check question with its printed answer — verbatim, where code found it.
 *  `key` is code's, in reading order: O1… the objectives, Q1… the questions. */
export interface LecturerGoal {
  key: string; kind: GoalKind; text: string; answer: string | null;
  sourceId: string; page: number; answerPage: number | null;
}
/** The `goal_reader` task's input: the upload's files in upload order (`name` labels the pages of a call over several).
 *  `attach`: the deck row whose run reads the slides again (`concept-attach-deck.ts`; absent at an upload). */
export type GoalsTaskInput = {
  uploadId: string; sources: { sourceId: string; pageCount: number; name?: string }[]; attach?: { attachmentId: string; gen: number };
};
/** The goal reader's reply as parsed (`src/lib/quiz/team-goals-io.ts › parseGoalsReply`): texts as written, pages as cited. */
export interface GoalsReply {
  objectives: { page: number | null; text: string }[];
  questions: { page: number | null; question: string; answer: string; answerPage: number | null }[];
}

/** The one goal reader task of an upload run. */
export const GOALS_KEY = "goals";
/** It runs before every reader of its class (the readers wait for it anyway). */
export const GOALS_PRIORITY = UPLOAD_PRIORITY.reader + 10;
/** A goal keeps at most this many of each kind (reading order); the rest is dropped with a warning. */
export const GOALS_MAX = { objective: 30, question: 40 } as const;
/** A text of fewer words is no goal (a stray heading, „Lernziele“ alone). */
export const GOAL_MIN_WORDS = 3;

/** The goal reader task of an upload over these files (none without a page): group read, the reader's class, first. */
export function planGoalsTask(uploadId: string, sources: readonly { sourceId: string; pageCount: number; name?: string }[]): NewTask<GoalsTaskInput> | null {
  const withPages = sources.filter((s) => s.pageCount > 0);
  if (!withPages.length) return null;
  return {
    key: GOALS_KEY, role: "goal_reader", groupKey: GROUP.read, priorityClass: PRIORITY_CLASS.uploadFirst, priority: GOALS_PRIORITY,
    input: { uploadId, sources: withPages.map((s) => ({ sourceId: s.sourceId, pageCount: s.pageCount, ...(s.name ? { name: s.name } : {}) })) },
  };
}

/** An upload's start tasks with the goal reader first and every reader waiting for it — for any end of it (`onDepFail`
 *  "run": a failed goal reader leaves the readers without LECTURER_GOALS, as before). */
export function afterGoals(tasks: readonly NewTask[], goals: NewTask | null): NewTask[] {
  if (!goals) return [...tasks];
  return [goals, ...tasks.map((t) => (t.role === "reader" ? { ...t, deps: [...(t.deps ?? []), goals.key], onDepFail: "run" as const } : t))];
}

// §2 The check

/** A goal's text as code compares it: quotes, a leading list number or bullet off, whitespace collapsed. */
export function goalText(raw: string): string {
  return unquote(raw).replace(/^\s*(?:\(?\d{1,2}[.)]|[a-z][.)]|[-–•▪◦●*])\s+/i, "").replace(/\s+/g, " ").trim();
}
const wordCount = (s: string): number => normalizeDe(s).split(" ").filter(Boolean).length;

const NO_PAGE = markPageOf("");

/** Where a text stands verbatim (`concept-reader-upload.ts › findQuote`: the cited page ±1 of the first file holding that
 *  page, then any page of the upload), and how far into that page — the reading order. */
function locate(text: string, cited: number | null, pages: readonly KnowledgePage[]): (PageRef & { at: number }) | null {
  const near = cited === null ? null : pages.find((p) => p.page === cited) ?? null;
  const hit = findQuote(text, pages, near ? { sourceId: near.sourceId, page: near.page } : null);
  if (!hit) return null;
  const page = pages.find((p) => p.sourceId === hit.sourceId && p.page === hit.page);
  return { ...hit, at: page ? normalizeDe(`${page.text}\n${page.tableText}`).indexOf(normalizeDe(text)) : 0 };
}

/**
 * The goals code keeps of a reply: each objective and question found verbatim on the upload's pages (a text of fewer than
 * `GOAL_MIN_WORDS` words, or one found nowhere, is dropped and warned); a question's answer only where it stands — on its
 * cited page ±1, else beside the question — or none; one goal per text (a question asked twice keeps the copy with an
 * answer); a question the file marks as practice („Nur Übung“, „(freiwillig)“ in a marker's place, `practiceMark`; its
 * lead-in starts past the previous question's line and printed answer) is dropped and warned — never an objective. Sorted
 * into reading order (file, page, place on the page) and keyed O1…/Q1…, at most `GOALS_MAX` of a kind.
 */
export function verifyGoals(reply: GoalsReply, pages: readonly KnowledgePage[]): { goals: LecturerGoal[]; warnings: string[] } {
  const warnings: string[] = [];
  const order = new Map<string, number>();
  for (const p of pages) if (!order.has(p.sourceId)) order.set(p.sourceId, order.size);
  type Draft = Omit<LecturerGoal, "key"> & { at: number; norm: string };
  const drafts: Draft[] = [];
  const keep = (kind: GoalKind, raw: string, cited: number | null): Draft | null => {
    const text = goalText(raw);
    if (wordCount(text) < GOAL_MIN_WORDS) { if (text) warnings.push(`${kind} „${text.slice(0, 60)}“: under ${GOAL_MIN_WORDS} words — dropped`); return null; }
    const at = locate(text, cited, pages);
    if (!at) { warnings.push(`${kind} „${text.slice(0, 60)}“: not on the slides — dropped`); return null; }
    const norm = normalizeDe(text);
    const twin = drafts.find((d) => d.kind === kind && d.norm === norm);
    if (twin) return twin;
    const d: Draft = { kind, text, answer: null, sourceId: at.sourceId, page: at.page, answerPage: null, at: at.at, norm };
    drafts.push(d);
    return d;
  };
  for (const o of reply.objectives) keep("objective", o.text, o.page);
  for (const q of reply.questions) {
    const d = keep("question", q.question, q.page);
    const answer = goalText(q.answer);
    if (!d || d.answer || !answer || answer === "-") continue;
    const sameFile = pages.filter((p) => p.sourceId === d.sourceId);
    const at = findQuote(answer, sameFile.filter((p) => Math.abs(p.page - (q.answerPage ?? d.page)) <= 1 || Math.abs(p.page - d.page) <= 1),
      { sourceId: d.sourceId, page: q.answerPage ?? d.page });
    if (at) Object.assign(d, { answer, answerPage: at.page });
    else warnings.push(`question „${d.text.slice(0, 60)}“: answer „${answer.slice(0, 40)}“ not beside it — kept without`);
  }
  drafts.sort((a, b) => (order.get(a.sourceId) ?? 0) - (order.get(b.sourceId) ?? 0) || a.page - b.page || a.at - b.at);
  const floor = new Map<string, number>(), practice = new Set<Draft>(), texts = new Map<string, MarkPage>();
  const asked = drafts.filter((d) => d.kind === "question");
  asked.forEach((d, i) => {
    const at = `${d.sourceId}|${d.page}`, p = pages.find((x) => x.sourceId === d.sourceId && x.page === d.page);
    if (p && !texts.has(at)) texts.set(at, markPageOf(`${p.text}\n${p.tableText}`));
    const page = texts.get(at), after = asked[i + 1], placed = !!page && d.at >= 0;
    const next = after && `${after.sourceId}|${after.page}` === at ? after.at : Infinity;
    const mark = practiceMark(page ?? NO_PAGE, placed ? d.at : -1, d.norm, floor.get(at) ?? 0, next);
    // the next lead-in starts past this question's line, and past its answer printed after it on the same page: an answer
    // line with other words never marks (`cueLead`), but a bare cue as the answer („Freiwillig“) reads as a cue line
    const answer = placed && d.answer && d.answerPage === d.page ? normalizeDe(d.answer) : "";
    const from = page && answer ? page.text.indexOf(answer, mark.end) : -1;
    if (placed) floor.set(at, Math.max(floor.get(at) ?? 0, mark.end, from < 0 ? 0 : from + answer.length));
    if (!mark.practice) return;
    practice.add(d);
    warnings.push(`question „${d.text.slice(0, 60)}“: marked as practice — dropped`);
  });
  const goals: LecturerGoal[] = [];
  for (const kind of ["objective", "question"] as const) {
    const mine = drafts.filter((d) => d.kind === kind && !practice.has(d));
    if (mine.length > GOALS_MAX[kind]) warnings.push(`${mine.length} ${kind}s — the first ${GOALS_MAX[kind]} kept`);
    mine.slice(0, GOALS_MAX[kind]).forEach((d, i) => goals.push({
      key: `${kind === "objective" ? "O" : "Q"}${i + 1}`, kind, text: d.text, answer: d.answer, sourceId: d.sourceId, page: d.page, answerPage: d.answerPage,
    }));
  }
  return { goals, warnings };
}

/** A stored goal list (run summary, lecture row) read back: well-formed entries only, `[]` for anything else. */
export function goalsOf(v: unknown): LecturerGoal[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((g: Partial<LecturerGoal> | null) => (g && typeof g.key === "string" && (g.kind === "objective" || g.kind === "question")
    && typeof g.text === "string" && typeof g.sourceId === "string" && typeof g.page === "number"
    ? [{ key: g.key, kind: g.kind, text: g.text, answer: typeof g.answer === "string" ? g.answer : null, sourceId: g.sourceId, page: g.page,
      answerPage: typeof g.answerPage === "number" ? g.answerPage : null }]
    : []));
}

// §3 The Reader join

/** Emphasis a unit gains from a verified goal it names: an objective's, a question's — each at most once, the score ≤ 5. */
export const GOAL_EMPHASIS = { objective: 2, question: 1 } as const;
/** A page whose words are at least this share objective text is the objectives slide: skipped for facts, weighed by GOALS. */
export const OBJECTIVE_PAGE_SHARE = 0.6;

/**
 * The join's goal pass over its draft units, in place: a unit keeps only the GOALS keys of verified goals (`goals`); a unit
 * that names one is T1 — the lecturer weighs it himself — and gains `GOAL_EMPHASIS` (`emphasis`, by unit index). The T1
 * fact cap still holds: a goal unit is a Reader-T1 unit, whose first studied row the settle places before any unit's second
 * (`concept-settle-rank.ts › candidateOrder`, 2.).
 */
export function applyGoals(units: { goals: string[]; tier: Tier }[], emphasis: number[], goals: readonly LecturerGoal[] = []): void {
  const kinds = new Map(goals.map((g) => [g.key, g.kind]));
  units.forEach((u, i) => {
    u.goals = [...new Set(u.goals.map(upperKey))].filter((k) => kinds.has(k));
    if (!u.goals.length) return;
    u.tier = "T1";
    const has = (kind: GoalKind) => u.goals.some((k) => kinds.get(k) === kind);
    emphasis[i] = Math.min(5, emphasis[i] + (has("objective") ? GOAL_EMPHASIS.objective : 0) + (has("question") ? GOAL_EMPHASIS.question : 0));
  });
}

/**
 * The join's skips with the goals' pages settled: a page that prints a verified question's answer is never skipped (it is
 * content — a unit or a gap build reads it), and a page that is mostly objectives (`OBJECTIVE_PAGE_SHARE` of its words) is
 * skipped as „Lernziele“ even past `SKIP_MAX_WORDS` (no gap build writes facts of a goal list).
 */
export function goalSkips(skips: readonly PageSkip[], goals: readonly LecturerGoal[] = [], pages: readonly KnowledgePage[] = []): PageSkip[] {
  if (!goals.length) return [...skips];
  const answered = new Set(goals.flatMap((g) => (g.answerPage !== null ? [`${g.sourceId}|${g.answerPage}`] : [])));
  const out = skips.filter((s) => !answered.has(`${s.sourceId}|${s.page}`));
  for (const p of pages) {
    const mine = goals.filter((g) => g.kind === "objective" && g.sourceId === p.sourceId && g.page === p.page);
    const words = wordCount(`${p.text}\n${p.tableText}`);
    if (!mine.length || !words || out.some((s) => s.sourceId === p.sourceId && s.page === p.page)) continue;
    if (mine.reduce((n, g) => n + wordCount(g.text), 0) >= OBJECTIVE_PAGE_SHARE * words) out.push({ sourceId: p.sourceId, page: p.page, reason: "Lernziele" });
  }
  return out;
}

// §4 Topic lectures and the view

/** A goal as a topic lecture stores it (`ConceptLecture.goals`): with the ids of ITS units that name it. */
export interface StoredGoal extends LecturerGoal { units: string[] }

/** The goals of one topic lecture at K1: each naming one of its units (with those units' ids), and each naming no unit of
 *  the upload at all — on every topic lecture, as a hint without units is. */
export function goalsOfTopic(
  goals: readonly LecturerGoal[], units: readonly { handle: string; topicRef: string; goals?: string[] }[], topicRef: string, idOf: (handle: string) => string | undefined,
): StoredGoal[] {
  return goals.flatMap((g) => {
    const named = units.filter((u) => (u.goals ?? []).includes(g.key));
    const mine = named.filter((u) => u.topicRef === topicRef);
    if (named.length && !mine.length) return [];
    return [{ ...g, units: mine.flatMap((u) => idOf(u.handle) ?? []) }];
  });
}

/** The lecture view's goals from a stored `ConceptLecture.goals`: objectives first, the names of the concepts each names
 *  (a concept gone since left out). Never an answer: a check question may become his own item. */
export function goalViewsOf(stored: string, names: ReadonlyMap<string, string>): LecturerGoalView[] {
  let raw: unknown;
  try { raw = JSON.parse(stored || "[]"); } catch { return []; }
  const units = new Map((Array.isArray(raw) ? raw : []).map((g: { key?: unknown; units?: unknown }) => [g?.key, Array.isArray(g?.units) ? g.units : []]));
  return goalsOf(raw).sort((a, b) => Number(a.kind === "question") - Number(b.kind === "question")).map((g) => ({
    key: g.key, kind: g.kind, text: g.text, page: g.page, sourceId: g.sourceId,
    concepts: (units.get(g.key) ?? []).flatMap((id: unknown) => (typeof id === "string" && names.has(id) ? [names.get(id) as string] : [])),
  }));
}

/** A merge chain is followed at most this many hops (the night merges several a night: no fixed length). */
export const MERGE_HOPS_MAX = 10;

/** A unit's survivor: `mergedIntoId` followed until it is null; null on a cycle, past MERGE_HOPS_MAX hops or at an id
 *  never read (another account's, or gone). */
export function survivorOf<U extends { id: string; mergedIntoId: string | null }>(units: ReadonlyMap<string, U>, id: string): string | null {
  const seen = new Set<string>();
  let cur = units.get(id);
  for (let hops = 0; cur; hops++) {
    if (seen.has(cur.id)) return null;
    seen.add(cur.id);
    if (cur.mergedIntoId === null) return cur.id;
    if (hops >= MERGE_HOPS_MAX) return null;
    cur = units.get(cur.mergedIntoId);
  }
  return null;
}
