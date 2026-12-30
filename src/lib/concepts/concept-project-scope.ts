/**
 * The plan's scope (owner, 2026-11-30, docs/concepts-project.md): a Referat or project is a module of its own that he
 * studies in its own section, on its own minutes. Two scopes exist:
 *
 *   his normal day  (`only` null)   every module but the projects' — Heute, the widget, the forecast, the night's main plan
 *   one project     (`only` set)    that project's module alone, on `ProjectModule.minutes` instead of the day's budget
 *
 * One rule for every reader, as `docs/concepts-algorithm.md` asks: `concept-t1-only.ts › readT1OnlySafely` merges the
 * projects into the module-scope map as the derived `project` (never stored), so a project's rows REST in every reader of
 * that map — no plan candidate, window, sweep, debt line or demotion outside its own section. The day plan needs more than
 * the rest rule, because a project's Runden and answers of TODAY would otherwise count as his day's started Runden and
 * minutes done: `concept-plan-load.ts › loadPlanData` filters every row it reads with `scopeTest`.
 *
 * With no project the test is null and nothing is filtered or merged: every plan is byte-identical to the app without
 * this file. Reads fail open only for an unmigrated database (the table missing), as the switches' read does.
 *
 * „Klausur-Sprint“ (owner, 2026-12-29, docs/concepts-sprint.md) is the second kind of module planned alone: while a sprint
 * runs (`concept-sprint.ts › sprintModulesOf`) its module leaves his normal day and is a scope of its own (`only`), without a
 * minute limit. Unlike a project its rows do not rest for the other readers (the library, the windows, the exam row count
 * them); before it runs they do (`concept-t1-only.ts › withSprints`). `sprints` is set only while a module is on it.
 */
import { prisma } from "@/lib/db";
import { berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { sprintKeysOf, sprintModulesOf, type SprintModule, type SprintModules } from "@/lib/concepts/concept-sprint";
import { moduleKeyOf } from "@/lib/concepts/library-sync";

/** One project as the planner sees it: its module key and its own minutes a day. */
export interface ProjectModule { id: string; key: string; semester: number; subjectMain: string; minutes: number; active: boolean }
export type ProjectModules = ReadonlyMap<string, ProjectModule>;
/** `projects`: every project of the account by module key (done ones too: they never return to his days). `sprints`: his
 *  modules on „Klausur-Sprint“ by key, waiting ones too (absent: none).
 *  `only`: the project or the running sprint planned alone, null for his normal day. */
export interface PlanScope { projects: ProjectModules; only: ProjectModule | SprintModule | null; sprints?: SprintModules }
type ModuleRef = { semester: number; subjectMain: string };

/** The unmigrated database's refusal: no such table. better-sqlite3 raises Prisma's P2021; Turso over libSQL may send a raw
 *  DriverAdapterError, so its texts are read too (as `isMissingColumn` does). */
export function isMissingTable(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown; cause?: { originalMessage?: unknown; message?: unknown } | null };
  if (e.code === "P2021") return true;
  return [e.message, e.cause?.originalMessage, e.cause?.message].some((t) => typeof t === "string" && /no such table|TableDoesNotExist/i.test(t));
}

/** The unmigrated database's refusal: no such column. better-sqlite3 raises Prisma's P2022; Turso over libSQL may send a raw
 *  DriverAdapterError, so its texts are read too (as `db.ts › isUniqueViolation` does). A fetch blip or a timeout is not it.
 *  Shared with the switches' read (`concept-t1-only.ts`) and the desk switches' (`concept-desk-switches.ts`). */
export function isMissingColumn(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown; cause?: { originalMessage?: unknown; message?: unknown } | null };
  if (e.code === "P2022") return true;
  return [e.message, e.cause?.originalMessage, e.cause?.message].some((t) => typeof t === "string" && /no such column/i.test(t));
}

/** Said once per process: the plan reads the projects on every load. */
let missingTableSaid = false;

/** His projects by module key. Only an unmigrated database (logged once) reads as none; any other failure throws. */
export async function readProjectModules(userId: string): Promise<Map<string, ProjectModule>> {
  try {
    const rows = await prisma.conceptProject.findMany({ where: { userId }, select: { id: true, semester: true, subjectMain: true, minutes: true, status: true } });
    return new Map(rows.map((r) => [moduleKeyOf(r), { id: r.id, key: moduleKeyOf(r), semester: r.semester, subjectMain: r.subjectMain, minutes: r.minutes, active: r.status === "active" }]));
  } catch (err) {
    if (!isMissingTable(err)) throw err;
    if (!missingTableSaid) console.error("[concept-project-scope] the project table is missing (an unmigrated database), planning every module as always:", err instanceof Error ? err.message.split("\n").pop() : err);
    missingTableSaid = true;
    return new Map();
  }
}

/** His modules on „Klausur-Sprint“ on the study day of `at` (an instant, or a study-day number): one read of his settings
 *  row, the exams only while a module is on. A project's module is never one. An unmigrated database (the switches' column
 *  missing) has none — the switches' own read logs it; any other failure throws. */
export async function readSprintModules(userId: string, at: Date | number): Promise<Map<string, SprintModule>> {
  let cfg: { conceptT1Only: string | null; currentSemester: number } | null;
  try {
    cfg = await prisma.appConfig.findUnique({ where: { userId }, select: { conceptT1Only: true, currentSemester: true } });
  } catch (err) {
    if (!isMissingColumn(err)) throw err;
    return new Map();
  }
  const keys = sprintKeysOf(cfg?.conceptT1Only);
  if (!keys.length) return new Map();
  const exams = await prisma.exam.findMany({ where: { userId }, select: { semester: true, subjectMain: true, date: true } });
  return sprintModulesOf({
    today: typeof at === "number" ? at : studyDayNumber(at), currentSemester: cfg?.currentSemester ?? null, keys,
    exams: exams.map((e) => ({ semester: e.semester, subjectMain: e.subjectMain, day: berlinDayNumber(e.date) })),
  });
}
/** Both kinds of module planned alone, as one scope; `pick` names the one planned here. */
async function readScope(userId: string, at: Date | number, pick: (x: { projects: ProjectModules; sprints: SprintModules }) => PlanScope["only"]): Promise<PlanScope> {
  const [projects, read] = await Promise.all([readProjectModules(userId), readSprintModules(userId, at)]);
  const sprints = new Map([...read].filter(([key]) => !projects.has(key)));
  return { projects, only: pick({ projects, sprints }), ...(sprints.size ? { sprints } : {}) };
}
/** The project, else the running sprint, a module key names; null for any other key. */
const aloneOf = (x: { projects: ProjectModules; sprints: SprintModules }, key: string | null): PlanScope["only"] => {
  if (key === null) return null;
  const sprint = x.sprints.get(key);
  return x.projects.get(key) ?? (sprint?.runs ? sprint : null);
};

/** The scope of a plan on the study day of `at`: his normal day, or — with the module key of one of his projects or running
 *  sprints — that module alone. Any other key gives his normal day (`only` null); the caller that asked for one checks `only`. */
export function planScopeOf(userId: string, at: Date | number, moduleKey: string | null = null): Promise<PlanScope> {
  return readScope(userId, at, (x) => aloneOf(x, moduleKey));
}

/** The sprint the scope plans alone, or null (his normal day, a project). */
export const sprintOf = (scope: PlanScope): SprintModule | null => (scope.only && "sprint" in scope.only ? scope.only : null);
/** The modules whose Runden and minutes are no part of his normal day, by key: his projects and his running sprints. */
export function modulesApart(scope: PlanScope): ReadonlyMap<string, unknown> {
  const running = [...(scope.sprints ?? [])].filter(([, s]) => s.runs);
  return running.length ? new Map<string, unknown>([...scope.projects, ...running]) : scope.projects;
}

/** Does a row of this module belong to the scope? Null when the scope filters nothing (his normal day without a project or
 *  a running sprint):
 *  the caller keeps its arrays as they are. */
export function scopeTest(scope: PlanScope): ((m: ModuleRef) => boolean) | null {
  if (scope.only) {
    const key = scope.only.key;
    return (m) => moduleKeyOf(m) === key;
  }
  const apart = modulesApart(scope);
  if (!apart.size) return null;
  return (m) => !apart.has(moduleKeyOf(m));
}

/** `rows` as the scope sees them — the same array while nothing is filtered. */
export function inScope<T extends ModuleRef>(rows: T[], scope: PlanScope): T[] {
  const test = scopeTest(scope);
  return test ? rows.filter(test) : rows;
}

/** The module key a study Runde's key names (`concept-rounds.ts › groupIntoRounds`:
 *  "<semester>|<subjectMain>#<n>@<yyyy-mm-dd>"), null for any other key (a mock's). */
export function moduleKeyOfRunde(key: string): string | null {
  const m = /^(\d{1,3}\|.+)#\d+@\d{4}-\d{2}-\d{2}$/.exec(key);
  return m ? m[1] : null;
}

/** The scope a Runde key belongs to on the study day of `at`: its project's or running sprint's when its module is one, else
 *  his normal day. Derived on the server from the key alone, never from a client's word. */
export function planScopeOfRunde(userId: string, rundeKey: string, at: Date | number): Promise<PlanScope> {
  return readScope(userId, at, (x) => aloneOf(x, moduleKeyOfRunde(rundeKey)));
}
