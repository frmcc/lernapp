/**
 * A Referat or project he prepares (owner, 2026-11-30: „an extra section where I can select a module and dump things like
 * sources and also give it the Referat task … an isolated project tree where I can start Runden“) — the contract the route,
 * the store, the hook and the view share (docs/concepts-project.md). Pure: no database, no React, so client code may
 * import it (`tests/guards/client-safe.json`).
 *
 * A project is a module of its OWN: its key is `<semester>|<subjectMain>` with `subjectMain` = `projectSubjectOf(title)`,
 * fixed when it is created. Every source he adds is uploaded as a lecture of that module, so the agent team, the item
 * bank, the Runden, the depth dial and the night run serve it as they serve a lecture module — and the plan's scope
 * (`concept-project-scope.ts`) keeps it out of his normal days.
 */
import { isIsoDay } from "@/lib/concepts/concept-calendar";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { RundeSummary } from "@/lib/concepts/study-views";

/** Bounds of what he types; the project's own minutes a day (outside the day's budget) and how many projects an account
 *  keeps (done ones included: the plan reads them all on every load) are `CONCEPT_POLICY.project`'s. */
export const PROJECT_LIMITS = {
  titleMax: 80, taskMax: 12_000, parentMax: 200, minutesMin: CONCEPT_POLICY.project.minutesRange[0], minutesMax: CONCEPT_POLICY.project.minutesRange[1],
  minutesDefault: CONCEPT_POLICY.project.minutesDefault, max: CONCEPT_POLICY.project.max,
} as const;

/** What a project's module name starts with — never a module he studies has it. */
export const PROJECT_PREFIX = "Referat · ";

/** One line: trimmed, inner whitespace collapsed. */
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** The module name of a project titled `title` (its key's `subjectMain`, written once at creation). */
export function projectSubjectOf(title: string): string {
  return `${PROJECT_PREFIX}${oneLine(title)}`;
}

/** Is this module name a project's (by its prefix)? A hint for views only — the planner reads the rows. */
export const isProjectSubject = (subjectMain: string): boolean => subjectMain.startsWith(PROJECT_PREFIX);

export type ProjectStatus = "active" | "done";

/** One source of a project: a topic lecture the team built (or is building) from a file he added. */
export interface ProjectSourceView {
  lectureId: string; uploadId: string; title: string;
  /** `ConceptLecture.buildState`: building | facts | ready | degraded. */
  buildState: string;
  /** Its Kern concepts, by name, with the depth each has reached and its target. */
  kern: { id: string; name: string; depth: number; target: number }[];
  /** Verified facts by tier; `learned` = units he has answered at least once. */
  facts: { t1: number; t2: number }; units: number; learned: number;
}

/** A project's day in its own scope: its minutes, its Runden, what is still being written. */
export interface ProjectDayView {
  budgetMin: number; doneMin: number; plannedMin: number; runden: RundeSummary[];
  /** Planned slots whose question is still being written (the night, or the upload's first items). */
  writing: number;
  /** Units waiting for their first Runde beyond today's (the intake the minutes did not fit). */
  waiting: number;
}

export interface ProjectView {
  id: string; title: string; task: string; parentSubject: string; semester: number; subjectMain: string;
  /** The presentation day (yyyy-mm-dd) and the days left to it from today's study day; null = no date. */
  dueDate: string | null; daysLeft: number | null;
  minutes: number; status: ProjectStatus; createdAt: string;
  sources: ProjectSourceView[];
  /** Null for a done project (nothing is planned). */
  day: ProjectDayView | null;
}

export interface ProjectsResponse { projects: ProjectView[]; modules: string[] }

export interface ProjectDraft { title: string; task: string; parentSubject: string; dueDate: string | null; minutes: number }

const clampMinutes = (n: number) => Math.max(PROJECT_LIMITS.minutesMin, Math.min(PROJECT_LIMITS.minutesMax, Math.round(n)));

/** The fields a create or an edit carries, each checked: `title` required for a create (`partial` false). Null = 400. */
export function parseProjectFields(body: unknown, partial: boolean): Partial<ProjectDraft> | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>, out: Partial<ProjectDraft> = {};
  if (b.title !== undefined) {
    if (typeof b.title !== "string") return null;
    const title = oneLine(b.title);
    if (!title || title.length > PROJECT_LIMITS.titleMax) return null;
    out.title = title;
  } else if (!partial) return null;
  if (b.task !== undefined) {
    if (typeof b.task !== "string" || b.task.length > PROJECT_LIMITS.taskMax) return null;
    out.task = b.task.trim();
  }
  if (b.parentSubject !== undefined) {
    if (typeof b.parentSubject !== "string" || b.parentSubject.length > PROJECT_LIMITS.parentMax) return null;
    out.parentSubject = oneLine(b.parentSubject);
  }
  if (b.dueDate !== undefined) {
    if (b.dueDate !== null && !isIsoDay(b.dueDate)) return null;
    out.dueDate = b.dueDate as string | null;
  }
  if (b.minutes !== undefined) {
    if (typeof b.minutes !== "number" || !Number.isFinite(b.minutes)) return null;
    out.minutes = clampMinutes(b.minutes);
  }
  return out;
}

/** „in 142 Tagen“ / „heute“ / „vor 3 Tagen“ for the presentation day. */
export function daysLeftLabel(daysLeft: number, german: boolean): string {
  if (daysLeft === 0) return german ? "heute" : "today";
  if (daysLeft > 0) return german ? `in ${daysLeft} ${daysLeft === 1 ? "Tag" : "Tagen"}` : `in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`;
  const n = -daysLeft;
  return german ? `vor ${n} ${n === 1 ? "Tag" : "Tagen"}` : `${n} ${n === 1 ? "day" : "days"} ago`;
}
