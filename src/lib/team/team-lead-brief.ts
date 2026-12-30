// The team lead's nightly brief read from the database (docs/concepts-lead.md): about a dozen counting queries per
// night, every number fresh, nothing a model wrote. The record and its rules: src/lib/concepts/concept-lead-brief.ts.
// Suite: teamlead.
import { prisma } from "@/lib/db";
import { isoOfDay } from "@/lib/concepts/concept-calendar";
import { berlinDateOfDay, berlinDayNumber } from "@/lib/concepts/concept-days";
import { LEAD_FAILURES_MAX, LEAD_MODULES_MAX, type LeadBrief, type LeadFailure, type LeadModule, type LeadRuns } from "@/lib/concepts/concept-lead-brief";
import { targetsOf } from "@/lib/concepts/concept-memory-events";
import { isMissingTable } from "@/lib/concepts/concept-project-scope";
import { readT1OnlySafely } from "@/lib/concepts/concept-t1-only";
import type { TaskStatus } from "@/lib/concepts/concept-team-contract";

const DAY_MS = 86_400_000;
const OPEN: TaskStatus[] = ["queued", "parked", "running", "reducing"];
const CUE_FAMILIES = ["reverse_cue", "forward_cue"];
const keyOf = (semester: number, subjectMain: string) => `${semester}|${subjectMain}`;

/** A failed task's reason as one comparable line: its stored error, and for the catch-all „failed after every attempt“
 *  the first warning without its task key and ids (the same failure reads the same every night). */
function failureText(error: string | null, warnings: string): string {
  let first = "";
  try { const w: unknown = JSON.parse(warnings); if (Array.isArray(w) && typeof w[0] === "string") first = w[0]; } catch { /* no warning to add */ }
  const detail = first.replace(/^\S+ \S+: /, "").replace(/\bc[a-z0-9]{20,}\b/g, "…").replace(/\s+/g, " ").trim();
  return `${error ?? "failed"}${detail ? ` (${detail})` : ""}`.slice(0, 160);
}

/** The runs of a window by how they ended, with their failed tasks grouped by role and reason. */
async function runsOf(userId: string, kinds: string[], since: Date): Promise<LeadRuns> {
  const runs = await prisma.conceptRun.findMany({ where: { userId, kind: { in: kinds }, createdAt: { gte: since } }, select: { id: true, status: true } });
  const count = (status: string) => runs.filter((r) => r.status === status).length;
  const failed = runs.length ? await prisma.conceptTask.findMany({ where: { userId, status: "failed", runId: { in: runs.map((r) => r.id) } }, select: { role: true, error: true, warnings: true } }) : [];
  const groups = new Map<string, LeadFailure>();
  for (const t of failed) {
    const error = failureText(t.error, t.warnings), k = `${t.role}|${error}`;
    groups.set(k, { role: t.role, error, n: (groups.get(k)?.n ?? 0) + 1 });
  }
  const failures = [...groups.values()].sort((a, b) => b.n - a.n || a.role.localeCompare(b.role) || a.error.localeCompare(b.error)).slice(0, LEAD_FAILURES_MAX);
  return { done: count("done"), degraded: count("degraded"), failed: count("failed"), failures };
}

/**
 * The brief of study day `day` (the day the night plans), read at `now`. Counts only: his answers (never their time —
 * he leaves questions open while he pauses), the lectures, each current-semester module with its exam date, switches (as
 * they stand on `day`: a module whose last exam was the day before is past) and rows — his Referat projects as what they
 * are, a done one not at all —, what the planner parked, how the nights and the uploads ended, and the queue.
 */
export async function buildLeadBrief(userId: string, day: number, now: Date): Promise<LeadBrief> {
  const dayStart = berlinDateOfDay(day), ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
  const [config, switches, exams, lectures, last7, last28, rows, overdue, changed7, cores, serving, answersEver, lastAnswer, recent, nights, builds, open, oldest, projects] = await Promise.all([
    prisma.appConfig.findUnique({ where: { userId }, select: { currentSemester: true } }),
    readT1OnlySafely(userId, day),
    prisma.exam.findMany({ where: { userId, date: { gte: dayStart } }, orderBy: { date: "asc" }, select: { semester: true, subjectMain: true, date: true } }),
    prisma.conceptLecture.groupBy({ by: ["semester", "subjectMain"], where: { userId }, _count: { _all: true }, _max: { createdAt: true } }),
    prisma.conceptLecture.count({ where: { userId, createdAt: { gte: ago(7) } } }),
    prisma.conceptLecture.count({ where: { userId, createdAt: { gte: ago(28) } } }),
    prisma.conceptMemory.groupBy({ by: ["semester", "subjectMain", "unitKind", "tier", "phase", "sweepOnly"], where: { userId, muted: false }, _count: { _all: true } }),
    prisma.conceptMemory.groupBy({ by: ["semester", "subjectMain"], where: { userId, muted: false, sweepOnly: false, nextReviewDate: { lt: dayStart } }, _count: { _all: true } }),
    prisma.conceptMemory.count({ where: { userId, muted: false, sweepOnly: true, tier: { in: ["T1", "T2"] }, unitKind: { in: ["fact", "set"] }, updatedAt: { gte: ago(7) } } }),
    prisma.conceptMemory.findMany({ where: { userId, unitKind: "core", muted: false }, select: { unitId: true, semester: true, subjectMain: true } }),
    prisma.conceptItem.findMany({ where: { userId, status: "live", family: { in: CUE_FAMILIES }, targets: { contains: '"cores":["' } }, select: { targets: true } }),
    prisma.conceptAttempt.count({ where: { userId, status: { not: "void" } } }),
    prisma.conceptAttempt.findFirst({ where: { userId, status: { not: "void" } }, orderBy: { submittedAt: "desc" }, select: { studyDay: true } }),
    prisma.conceptAttempt.findMany({ where: { userId, status: "graded", mode: "practice", studyDay: { gte: day - 14 } }, select: { studyDay: true, verdict: true, item: { select: { semester: true, subjectMain: true } } } }),
    runsOf(userId, ["night"], ago(7)),
    runsOf(userId, ["upload", "import"], ago(14)),
    prisma.conceptTask.count({ where: { userId, status: { in: OPEN } } }),
    prisma.conceptTask.findFirst({ where: { userId, status: { in: OPEN } }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    prisma.conceptProject.findMany({ where: { userId }, select: { semester: true, subjectMain: true, dueDate: true, minutes: true, status: true } })
      .catch((err: unknown) => { if (isMissingTable(err)) return []; throw err; }),
  ]);
  const semester = config?.currentSemester ?? 1;
  const served = new Set(serving.flatMap((i) => targetsOf(i.targets).cores));
  const examOf = new Map<string, number>();
  for (const e of exams) { const k = keyOf(e.semester, e.subjectMain); if (!examOf.has(k)) examOf.set(k, berlinDayNumber(e.date)); }

  const projectOf = new Map(projects.map((p) => [keyOf(p.semester, p.subjectMain), p]));
  const modules: LeadModule[] = lectures.filter((l) => l.semester === semester && (projectOf.get(keyOf(l.semester, l.subjectMain))?.status ?? "active") === "active").map((l) => {
    const k = keyOf(l.semester, l.subjectMain), project = projectOf.get(k), entry = switches.get(k), exam = examOf.get(k) ?? null;
    const mine = rows.filter((r) => r.semester === l.semester && r.subjectMain === l.subjectMain);
    const sum = (pick: (r: (typeof mine)[number]) => boolean) => mine.filter(pick).reduce((n, r) => n + r._count._all, 0);
    const tier = (t: string) => (r: (typeof mine)[number]) => r.tier === t && (r.unitKind === "fact" || r.unitKind === "set");
    const t1 = tier("T1"), t2 = tier("T2"), known = (r: (typeof mine)[number]) => r.phase === "review" || r.phase === "relearn";
    const answered = recent.filter((a) => a.item.semester === l.semester && a.item.subjectMain === l.subjectMain);
    return {
      name: l.subjectMain, semester: l.semester, lectures: l._count._all, lastUpload: l._max.createdAt ? isoOfDay(berlinDayNumber(l._max.createdAt)) : null,
      exam: exam === null ? null : isoOfDay(exam), daysToExam: exam === null ? null : exam - day,
      switches: [entry?.paused ? "paused" : "", entry?.catchUp ? "aufholen" : "", entry?.sprint ? "klausur_sprint" : "", entry?.on ? "nur_t1" : "", entry?.focusOnly ? "nur_kontrollfragen" : "", entry?.goalsOnly ? "nur_folienhinweise" : "", entry?.past ? "past" : ""].filter(Boolean),
      kern: {
        rows: sum((r) => r.unitKind === "core"), started: sum((r) => r.unitKind === "core" && r.phase !== "new"),
        withoutCard: cores.filter((c) => c.semester === l.semester && c.subjectMain === l.subjectMain && !served.has(c.unitId)).length,
      },
      t1: { waiting: sum((r) => t1(r) && !r.sweepOnly && r.phase === "new"), learning: sum((r) => t1(r) && !r.sweepOnly && r.phase === "learning"), known: sum((r) => t1(r) && !r.sweepOnly && known(r)), parked: sum((r) => t1(r) && r.sweepOnly) },
      t2: { waiting: sum((r) => t2(r) && !r.sweepOnly && !known(r)), known: sum((r) => t2(r) && !r.sweepOnly && known(r)), parked: sum((r) => t2(r) && r.sweepOnly) },
      overdue: overdue.find((o) => o.semester === l.semester && o.subjectMain === l.subjectMain)?._count._all ?? 0,
      answers14: answered.length, right14: answered.filter((a) => a.verdict === "correct").length,
      ...(project ? { project: { due: project.dueDate ? isoOfDay(berlinDayNumber(project.dueDate)) : null, minutes: project.minutes } } : {}),
    };
  }).sort((a, b) => b.lectures - a.lectures || a.name.localeCompare(b.name));

  const parkedOf = (t: string) => rows.filter((r) => r.sweepOnly && r.tier === t && (r.unitKind === "fact" || r.unitKind === "set")).reduce((n, r) => n + r._count._all, 0);
  const week = recent.filter((a) => a.studyDay >= day - 7);
  const newest = lectures.reduce<Date | null>((d, l) => (l._max.createdAt && (!d || l._max.createdAt > d) ? l._max.createdAt : d), null);
  return {
    v: 1, day: isoOfDay(day), semester,
    activity: {
      lastAnswer: lastAnswer ? isoOfDay(lastAnswer.studyDay) : null, studied14: new Set(recent.map((a) => a.studyDay)).size,
      answers7: week.length, right7: week.filter((a) => a.verdict === "correct").length, answersEver,
    },
    uploads: { lectures: lectures.reduce((n, l) => n + l._count._all, 0), last7, last28, lastUpload: newest ? isoOfDay(berlinDayNumber(newest)) : null },
    modules: modules.slice(0, LEAD_MODULES_MAX), modulesLeftOut: Math.max(0, modules.length - LEAD_MODULES_MAX),
    parked: { t1: parkedOf("T1"), t2: parkedOf("T2"), changed7 },
    nights, builds,
    queue: { open, oldestDays: oldest ? Math.max(0, Math.floor((now.getTime() - oldest.createdAt.getTime()) / DAY_MS)) : 0 },
  };
}
