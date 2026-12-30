// concepts · a lecture's short NotebookLM brief (owner, 2026-11-29: „it should spark my novelty … how important this is …
// but short“; docs/concepts-brief.md): the ConceptNotebook rows of kind brief_video | brief_audio — armed by
// his press (`armLectureBrief`), directed by ONE team call (`ensureBriefDesigns` queues it, `briefSourceOf` is what it
// reads, `recordBriefDesign` what it leaves), then made by the NotebookLM sweep like a concept's video
// (`src/lib/quiz/concept-nlm-sweep.ts`). No network and no model call here; no transaction (root rule 5); every query
// scoped by userId; IN lists flat.
/*
 * A brief row waits `pending` with `instructions` NULL until the brief director's call is through: no sweep claims it
 * before (`concept-notebook-store.ts › directed`), so NotebookLM never makes a brief without its direction. The call's
 * final failure ends the row in a retryable error (`failBriefDesign`), and so does a direction nobody writes any more —
 * its run cancelled, or never made (`healBriefDesigns`): „nochmal“ queues a new call. A direction once stored is kept:
 * a later NotebookLM failure and its retry reuse it, no second model call.
 */
import { isForeignKeyViolation, isUniqueViolation, prisma } from "@/lib/db";
import { goalsOf } from "@/lib/concepts/concept-goals";
import { argumentOf } from "@/lib/concepts/concept-lecture-detail";
import {
  BRIEF_KINDS, briefFormatOf, briefKindOf, type BriefFormat, type ConceptNotebookActionResult,
} from "@/lib/concepts/concept-notebook-contract";
import { TEAM_RUN_CAPS, TERMINAL_TASK_STATUSES } from "@/lib/concepts/concept-team-contract";
import { briefDesignKey, briefStart } from "@/lib/concepts/concept-team-dag";
import { createRun } from "@/lib/concepts/concept-team-runs";

// SECTIONS (grep "^// §"): §1 The direction · §2 What the director reads · §3 Arming · §4 The direction's run

/** His UI language (AppConfig.language; German unless English). */
async function languageOf(userId: string): Promise<"german" | "english"> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { language: true } });
  return cfg?.language === "english" ? "english" : "german";
}

// §1 The direction

/** The brief director's five fields (`src/lib/quiz/team-brief-design-io.ts › parseBriefDesignReply`). */
export interface BriefDesign { hook: string; why: string; arc: string; close: string; tone: string }

/** Characters per field (and of the lecture's title and module in the frame), the words the prompt allows in all
 *  (`{MAX_WORDS}`), and the most the whole instruction NotebookLM gets can then be (the capped values in code's frame;
 *  the suite pins it): a first model's text becomes a second model's instruction, so code bounds it. */
export const BRIEF_DESIGN = { hook: 260, why: 220, arc: 380, close: 180, tone: 180, title: 140, module: 60, words: 120, instructionsMax: 2000 } as const;
const FIELDS = ["hook", "why", "arc", "close", "tone"] as const;

/** `s` on one line, cut at a word to at most `max` characters (with „…“). */
export function oneLineCut(s: string | null | undefined, max: number): string {
  const line = (s ?? "").replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s;,.:–-]+$/, "")}…`;
}

/** A reply held to its caps: every field on one line and cut at a word (`cut` names the fields that were). */
export function checkDesign(d: BriefDesign): { design: BriefDesign; cut: string[] } {
  const cut: string[] = [];
  const design = { ...d };
  for (const f of FIELDS) {
    design[f] = oneLineCut(d[f], BRIEF_DESIGN[f]);
    if (design[f] !== (d[f] ?? "").replace(/\s+/g, " ").trim()) cut.push(f);
  }
  return { design, cut };
}

// §2 What the director reads

/** One lecture as the brief director reads it: what the Bibliothek's „Überblick“ stores, nothing from the file. */
export interface BriefSource {
  briefId: string; format: BriefFormat; lectureId: string; module: string; lecture: string;
  /** The Reader's line of argument, one sentence per step in its order. */
  argument: string[];
  /** The lecture's summary when it has no line of argument. */
  summary: string;
  /** The Kern concepts' names (K2 before K10). */
  kern: string[];
  /** The lecturer's own objectives, then his check questions. */
  goals: string[];
}
const SOURCE_MAX = { steps: 12, kern: 12, goals: 12, line: 300, summary: 900 } as const;
const handleNumber = (handle: string): number => { const m = /\d+/.exec(handle); return m ? Number(m[0]) : Number.MAX_SAFE_INTEGER; };
type LectureOverview = { id: string; title: string; moduleCode: string; subjectMain: string; argument: string; summary: string; goals: string };
const OVERVIEW_SELECT = { id: true, title: true, moduleCode: true, subjectMain: true, argument: true, summary: true, goals: true } as const;

async function sourceOf(userId: string, l: LectureOverview): Promise<Omit<BriefSource, "briefId" | "format">> {
  const kern = await prisma.concept.findMany({ where: { userId, lectureId: l.id, kern: true, mergedIntoId: null }, select: { name: true, handle: true } });
  const argument = argumentOf(l.argument).slice(0, SOURCE_MAX.steps).map((a) => oneLineCut(a.text, SOURCE_MAX.line));
  let stored: unknown = [];
  try { stored = JSON.parse(l.goals || "[]"); } catch { stored = []; }
  const goals = goalsOf(stored);
  return {
    lectureId: l.id, module: (l.moduleCode || l.subjectMain).trim(), lecture: l.title.trim(), argument,
    summary: argument.length ? "" : oneLineCut(l.summary, SOURCE_MAX.summary),
    kern: [...new Set(kern.sort((a, b) => handleNumber(a.handle) - handleNumber(b.handle) || a.name.localeCompare(b.name, "de")).map((c) => c.name.trim()).filter(Boolean))]
      .slice(0, SOURCE_MAX.kern),
    goals: [...goals.filter((g) => g.kind === "objective"), ...goals.filter((g) => g.kind === "question")]
      .slice(0, SOURCE_MAX.goals).map((g) => oneLineCut(g.text, SOURCE_MAX.line)).filter(Boolean),
  };
}

/** A lecture has something to direct a brief from: a line of argument, a summary or a Kern concept. */
const hasOverview = (s: { argument: string[]; summary: string; kern: string[] }): boolean => s.argument.length > 0 || !!s.summary || s.kern.length > 0;

/** The source of one brief row of his; null when the row or its lecture is gone. */
export async function briefSourceOf(userId: string, briefId: string): Promise<BriefSource | null> {
  const row = await prisma.conceptNotebook.findFirst({ where: { id: briefId, userId, kind: { in: BRIEF_KINDS } }, select: { kind: true, lectureId: true } });
  const format = row ? briefFormatOf(row.kind) : null;
  if (!row || !format) return null;
  const lecture = await prisma.conceptLecture.findFirst({ where: { id: row.lectureId, userId }, select: OVERVIEW_SELECT });
  return lecture ? { briefId, format, ...(await sourceOf(userId, lecture)) } : null;
}

// §3 Arming

const STOPPED: string[] = ["error", "cancelled"];
const TITLE_MAX = 100;
/** The notebook's title: unique per lecture and format (two parallel creates with one title fail in NotebookLM). */
const titleOf = (format: BriefFormat, lecture: string): string => {
  const title = `Brief (${format === "audio" ? "Audio" : "Video"}) — ${lecture}`;
  return title.length > TITLE_MAX ? `${title.slice(0, TITLE_MAX - 1)}…` : title;
};

/**
 * „Brief erstellen“ on a lecture (his press): one brief of his ready lecture in this format. A row there already: ready →
 * up_to_date; pending or rendering → in_progress; error or cancelled → pending again with a fresh count and age (its
 * notebook, step and stored direction kept: the sweep resumes, and only a row without a direction gets a new call).
 * None: a lecture with nothing stored to direct it from → no_overview; else a pending row without a direction. The
 * caller then queues the direction (`ensureBriefDesigns`) and kicks the drain.
 */
export async function armLectureBrief(userId: string, lectureId: string, format: BriefFormat, now: Date = new Date()): Promise<ConceptNotebookActionResult> {
  const lecture = await prisma.conceptLecture.findFirst({ where: { id: lectureId, userId, status: "ready" }, select: OVERVIEW_SELECT });
  if (!lecture) return { armed: 0, reason: "not_found" };
  const kind = briefKindOf(format);
  const row = await prisma.conceptNotebook.findFirst({ where: { userId, lectureId, kind, conceptId: "" }, select: { id: true, status: true, step: true } });
  if (row) {
    if (row.status === "ready") return { armed: 0, reason: "up_to_date" };
    if (!STOPPED.includes(row.status)) return { armed: 0, reason: "in_progress" };
    const res = await prisma.conceptNotebook.updateMany({
      where: { id: row.id, userId, status: { in: STOPPED }, step: row.step },
      data: {
        status: "pending", manual: true, attempts: 0, misses: 0, error: null, notBefore: null, createdAt: now,
        ...(row.step === "uploaded" ? { taskId: null, startedAt: null } : {}),
      },
    });
    return res.count ? { armed: 1 } : { armed: 0, reason: "in_progress" };
  }
  if (!hasOverview(await sourceOf(userId, lecture))) return { armed: 0, reason: "no_overview" };
  try {
    await prisma.conceptNotebook.create({
      data: { userId, lectureId, kind, conceptId: "", conceptKey: "", title: titleOf(format, lecture.title.trim()), status: "pending", manual: true, createdAt: now },
    });
  } catch (err) {
    if (isUniqueViolation(err)) return { armed: 0, reason: "in_progress" };
    if (isForeignKeyViolation(err)) return { armed: 0, reason: "not_found" };
    throw err;
  }
  return { armed: 1 };
}

// §4 The direction's run

/** A direction's run is given this long to appear before a row without one counts as abandoned (`healBriefDesigns`). */
export const BRIEF_DESIGN_GRACE_MS = 2 * 60_000;
const OPEN_TASK = { notIn: [...TERMINAL_TASK_STATUSES] as string[] };

/** His pending brief rows still without a direction, with whether a `brief_design` task of theirs is still open. */
async function undirected(userId: string): Promise<{ id: string; lectureId: string; kind: string; createdAt: Date; updatedAt: Date; open: boolean }[]> {
  const rows = await prisma.conceptNotebook.findMany({
    where: { userId, kind: { in: BRIEF_KINDS }, status: "pending", instructions: null }, select: { id: true, lectureId: true, kind: true, createdAt: true, updatedAt: true },
  });
  if (!rows.length) return [];
  const open = new Set((await prisma.conceptTask.findMany({
    where: { userId, role: "brief_design", key: { in: rows.map((r) => briefDesignKey(r.id)) }, status: OPEN_TASK }, select: { key: true },
  })).map((t) => t.key));
  return rows.map((r) => ({ ...r, open: open.has(briefDesignKey(r.id)) }));
}

/**
 * Queues the brief director for every pending brief row of his without a direction and without an open call: one run of
 * kind "brief" each, its ONE `brief_design` task (`concept-team-dag.ts › briefStart`), cap `TEAM_RUN_CAPS.brief`. Called
 * after his press armed or re-armed a row; the caller kicks the drain when this returns > 0. Idempotent: a row whose
 * call is open gets no second one, and the run is keyed on the row's last arm (`createdAt`, which every re-arm resets), so
 * two presses racing each other — „Video“, then „Audio“ at once — make one run for a row, not two (`createRun` returns the
 * existing run of a period key).
 */
export async function ensureBriefDesigns(userId: string, now: Date = new Date()): Promise<number> {
  const rows = (await undirected(userId)).filter((r) => !r.open);
  if (!rows.length) return 0;
  const language = await languageOf(userId);
  const lectures = new Map((await prisma.conceptLecture.findMany({
    where: { userId, id: { in: [...new Set(rows.map((r) => r.lectureId))] } }, select: { id: true, title: true, subjectMain: true },
  })).map((l) => [l.id, l]));
  let started = 0;
  for (const r of rows) {
    const lecture = lectures.get(r.lectureId);
    if (!lecture) continue; // deleted: its rows cascade
    await createRun({
      userId, kind: "brief", periodKey: `brief:${r.id}:${r.createdAt.getTime()}`, label: `Brief · ${lecture.title.trim()}`, subjectMain: lecture.subjectMain || null,
      language, input: { briefId: r.id, lectureId: r.lectureId }, callCap: TEAM_RUN_CAPS.brief,
    }, briefStart({ briefId: r.id }), now);
    started++;
  }
  return started;
}

/** The director's reducer: the instruction onto its row — only while the row still waits for one (pending, none stored).
 *  False when it does not (cancelled meanwhile, deleted, or a second reply): nothing written. */
export async function recordBriefDesign(userId: string, briefId: string, instructions: string): Promise<boolean> {
  const res = await prisma.conceptNotebook.updateMany({
    where: { id: briefId, userId, kind: { in: BRIEF_KINDS }, status: "pending", instructions: null }, data: { instructions },
  });
  return res.count === 1;
}

/** The director's final failure: its row ends in an error „nochmal“ queues again (`error` in his language). False when
 *  the row no longer waits for a direction. */
export async function failBriefDesign(userId: string, briefId: string, error: string): Promise<boolean> {
  const res = await prisma.conceptNotebook.updateMany({
    where: { id: briefId, userId, kind: { in: BRIEF_KINDS }, status: "pending", instructions: null }, data: { status: "error", error, notBefore: null },
  });
  return res.count === 1;
}

/**
 * A row nobody directs any more: pending without a direction, no `brief_design` task of its own open, and untouched for
 * BRIEF_DESIGN_GRACE_MS (a press's run appears within seconds) — its run was cancelled, or never made. It ends in the same
 * retryable error as a failed call, so it never reads as „entsteht …“ for good. `text`: the error per language. Returns
 * how many rows ended. One read of the rows, one of their tasks, one write per row.
 */
export async function healBriefDesigns(userId: string, text: { de: string; en: string }, now: Date = new Date()): Promise<number> {
  const stale = (await undirected(userId)).filter((r) => !r.open && now.getTime() - r.updatedAt.getTime() >= BRIEF_DESIGN_GRACE_MS);
  if (!stale.length) return 0;
  const error = (await languageOf(userId)) === "english" ? text.en : text.de;
  let ended = 0;
  for (const r of stale) if (await failBriefDesign(userId, r.id, error)) ended++;
  return ended;
}
