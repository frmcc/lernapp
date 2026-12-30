/**
 * His Referat projects in the database (owner, 2026-11-30; docs/concepts-project.md): create, edit, close, delete, and the
 * Referat section's read. Contract: `concept-project.ts`; the plan's scope: `concept-project-scope.ts`.
 *
 * A project row owns nothing by foreign key: its sources are `ConceptLecture` rows of the project's module, built by the
 * team upload (`src/lib/quiz/concept-team-upload.ts › runTeamUpload` with `project`), and everything below them is the
 * engine's as for any lecture. So a project with sources is never deleted here — its row is what keeps its module out of
 * his normal days (`concept-project-scope.ts`); he deletes its sources first (the lecture delete, „Löschen“ on a source's
 * row), or marks it done.
 * The module key is written once: an edited title changes the label only.
 * No date of a memory row is written here (root rule 4); every write is one row (root rule 5).
 */
import { isUniqueViolation, prisma } from "@/lib/db";
import { dayOfIso, isoOfDay } from "@/lib/concepts/concept-calendar";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import type { CardKind } from "@/lib/concepts/concept-facts";
import { depthTargetFor } from "@/lib/concepts/concept-item-contract";
import { fetchDayPlan } from "@/lib/concepts/concept-plan-queries";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import {
  PROJECT_LIMITS, projectSubjectOf, type ProjectDayView, type ProjectDraft, type ProjectSourceView, type ProjectStatus, type ProjectView, type ProjectsResponse,
} from "@/lib/concepts/concept-project";
import { isMissingTable } from "@/lib/concepts/concept-project-scope";
import { moduleKeyOf } from "@/lib/concepts/library-sync";

export type ProjectWrite = { ok: true; id: string } | { ok: false; status: 404 | 409; error: "not_found" | "exists" | "max" | "has_sources" };

type Row = { id: string; semester: number; subjectMain: string; parentSubject: string; title: string; task: string; dueDate: Date | null; minutes: number; status: string; createdAt: Date };

const dueOf = (iso: string | null | undefined): Date | null | undefined => (iso === undefined ? undefined : iso === null ? null : berlinDateOfDay(dayOfIso(iso)));

/** A new project: its module key is `<AppConfig.currentSemester>|Referat · <title>`, refused (409) when a project or a
 *  module of his already has that key, or he keeps `PROJECT_LIMITS.max` projects. */
export async function createProject(userId: string, draft: Partial<ProjectDraft> & { title: string }): Promise<ProjectWrite> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { currentSemester: true } });
  const semester = cfg?.currentSemester ?? 1, subjectMain = projectSubjectOf(draft.title);
  const [count, taken] = await Promise.all([
    prisma.conceptProject.count({ where: { userId } }),
    prisma.conceptLecture.findFirst({ where: { userId, semester, subjectMain }, select: { id: true } }),
  ]);
  if (count >= PROJECT_LIMITS.max) return { ok: false, status: 409, error: "max" };
  if (taken) return { ok: false, status: 409, error: "exists" };
  try {
    const row = await prisma.conceptProject.create({
      data: {
        userId, semester, subjectMain, title: draft.title, task: draft.task ?? "", parentSubject: draft.parentSubject ?? "",
        dueDate: dueOf(draft.dueDate) ?? null, minutes: draft.minutes ?? PROJECT_LIMITS.minutesDefault,
      },
      select: { id: true },
    });
    return { ok: true, id: row.id };
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    return { ok: false, status: 409, error: "exists" };
  }
}

/** An edit of his own project: any of title (the label; the module key stays), task, module label, day, minutes, status. */
export async function updateProject(userId: string, id: string, patch: Partial<ProjectDraft> & { status?: ProjectStatus }): Promise<ProjectWrite> {
  const due = dueOf(patch.dueDate);
  const done = await prisma.conceptProject.updateMany({
    where: { id, userId },
    data: {
      ...(patch.title !== undefined ? { title: patch.title } : {}), ...(patch.task !== undefined ? { task: patch.task } : {}),
      ...(patch.parentSubject !== undefined ? { parentSubject: patch.parentSubject } : {}), ...(due !== undefined ? { dueDate: due } : {}),
      ...(patch.minutes !== undefined ? { minutes: patch.minutes } : {}), ...(patch.status !== undefined ? { status: patch.status } : {}),
      version: { increment: 1 },
    },
  });
  return done.count ? { ok: true, id } : { ok: false, status: 404, error: "not_found" };
}

/** Deletes a project that has no source (409 `has_sources` otherwise: its row keeps its module out of his days). */
export async function deleteProject(userId: string, id: string): Promise<ProjectWrite> {
  const row = await prisma.conceptProject.findFirst({ where: { id, userId }, select: { semester: true, subjectMain: true } });
  if (!row) return { ok: false, status: 404, error: "not_found" };
  if (await prisma.conceptLecture.findFirst({ where: { userId, semester: row.semester, subjectMain: row.subjectMain }, select: { id: true } })) {
    return { ok: false, status: 409, error: "has_sources" };
  }
  await prisma.conceptProject.deleteMany({ where: { id, userId } });
  return { ok: true, id };
}

/** The sources of the given projects: their topic lectures with Kern, units and what he has learned of them. */
async function sourcesOf(userId: string, rows: readonly Row[]): Promise<Map<string, ProjectSourceView[]>> {
  const out = new Map<string, ProjectSourceView[]>(rows.map((r) => [moduleKeyOf(r), []]));
  const lectures = await prisma.conceptLecture.findMany({
    where: { userId, OR: rows.map((r) => ({ semester: r.semester, subjectMain: r.subjectMain })) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, uploadId: true, semester: true, subjectMain: true, title: true, buildState: true },
  });
  if (!lectures.length) return out;
  const ids = lectures.map((l) => l.id);
  const [kern, units] = await Promise.all([
    prisma.concept.findMany({ where: { userId, lectureId: { in: ids }, kern: true, mergedIntoId: null }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, lectureId: true, name: true, depth: true, depthFull: true, cardKind: true } }),
    prisma.conceptMemory.groupBy({ by: ["lectureId", "tier", "phase"], where: { userId, lectureId: { in: ids }, muted: false, unitKind: { not: "core" } }, _count: { _all: true } }),
  ]);
  for (const l of lectures) {
    const mine = units.filter((u) => u.lectureId === l.id), n = (f: (u: (typeof mine)[number]) => boolean) => mine.filter(f).reduce((s, u) => s + u._count._all, 0);
    out.get(moduleKeyOf(l))?.push({
      lectureId: l.id, uploadId: l.uploadId, title: l.title, buildState: l.buildState,
      kern: kern.filter((k) => k.lectureId === l.id).map((k) => ({ id: k.id, name: k.name, depth: k.depth, target: depthTargetFor((k.cardKind ?? "Definition") as CardKind, k.depthFull, CONCEPT_POLICY.depth) })),
      facts: { t1: n((u) => u.tier === "T1"), t2: n((u) => u.tier === "T2") }, units: n(() => true), learned: n((u) => u.phase !== "new"),
    });
  }
  return out;
}

/** A project's own day (`concept-plan-queries.ts › fetchDayPlan` in its scope): minutes, Runden, what is still written. */
async function dayOf(userId: string, key: string, now: Date): Promise<ProjectDayView | null> {
  const view = (await fetchDayPlan(userId, now, { project: key })).view;
  if (!view) return null;
  return {
    budgetMin: view.budgetMin, doneMin: view.doneMin, plannedMin: view.plannedMin, runden: view.runden,
    writing: view.dropped.filter((d) => d.what === "no_item").reduce((s, d) => s + d.count, 0),
    waiting: view.intake.debt.reduce((s, d) => s + d.count, 0),
  };
}

/** His modules for the form's picker: the presets he set and the modules of his lectures this semester, no project's. */
async function moduleNames(userId: string, projectKeys: ReadonlySet<string>): Promise<string[]> {
  const cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { currentSemester: true, modulePresets: true } });
  let presets: unknown = [];
  try { presets = JSON.parse(cfg?.modulePresets ?? "[]"); } catch { /* unreadable presets: none */ }
  const semester = cfg?.currentSemester ?? 1;
  const lectures = await prisma.conceptLecture.findMany({ where: { userId, semester }, distinct: ["subjectMain"], select: { subjectMain: true } });
  const names = [...(Array.isArray(presets) ? presets.filter((p): p is string => typeof p === "string") : []), ...lectures.map((l) => l.subjectMain)];
  return [...new Set(names.map((n) => n.trim()).filter((n) => n && !projectKeys.has(`${semester}|${n}`)))];
}

/** GET /api/concepts/projects: his projects, active first then newest, each with its sources and — while active — its
 *  own day. An unmigrated database (the table missing) reads as none. A project's day that fails to plan is logged and
 *  left null: the section still lists the project. */
export async function fetchProjects(userId: string, now: Date = new Date()): Promise<ProjectsResponse> {
  let rows: Row[];
  try {
    rows = await prisma.conceptProject.findMany({
      where: { userId }, orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      select: { id: true, semester: true, subjectMain: true, parentSubject: true, title: true, task: true, dueDate: true, minutes: true, status: true, createdAt: true },
    });
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    rows = [];
  }
  const modules = await moduleNames(userId, new Set(rows.map(moduleKeyOf)));
  if (!rows.length) return { projects: [], modules };
  const sources = await sourcesOf(userId, rows), today = studyDayNumber(now);
  const projects: ProjectView[] = [];
  for (const r of rows) {
    const key = moduleKeyOf(r), status: ProjectStatus = r.status === "done" ? "done" : "active";
    const dueDay = r.dueDate ? berlinDayNumber(r.dueDate) : null;
    const day = status === "active" ? await dayOf(userId, key, now).catch((err: unknown) => {
      console.error(`[concept-project] the day of project ${r.id} failed (listed without its Runden):`, err);
      return null;
    }) : null;
    projects.push({
      id: r.id, title: r.title, task: r.task, parentSubject: r.parentSubject, semester: r.semester, subjectMain: r.subjectMain,
      dueDate: dueDay === null ? null : isoOfDay(dueDay), daysLeft: dueDay === null ? null : dueDay - today,
      minutes: r.minutes, status, createdAt: r.createdAt.toISOString(), sources: sources.get(key) ?? [], day,
    });
  }
  return { projects, modules };
}
