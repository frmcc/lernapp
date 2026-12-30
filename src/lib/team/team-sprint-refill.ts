// The code role `plan_sprint`: what the team writes for a running „Klausur-Sprint“ between two sittings. Suite: conceptsprint.
import { prisma } from "@/lib/db";
import { isIsoDay, isoOfDay } from "@/lib/concepts/concept-calendar";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { loadPlanData } from "@/lib/concepts/concept-plan-load";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { readProjectModules, readSprintModules } from "@/lib/concepts/concept-project-scope";
import { sprintLack } from "@/lib/concepts/concept-sprint-day";
import { PRIORITY_CLASS } from "@/lib/concepts/concept-team-contract";
import { sprintPeriodKey } from "@/lib/concepts/concept-team-periods";
import type { CodeTaskModule, NewTask, ReduceContext, ReduceOutcome, TaskRecord } from "@/lib/concepts/concept-team-types";
import { NIGHT_CALLS, NightBudget, authoringTasks } from "@/lib/team/team-night-authoring";

/**
 * [owner, 2026-12-30] „finish a session, let the orchestrators do stuff and then start again when they are finished“
 * (docs/concepts-sprint.md › "Between two sittings"). An upload writes a question for every fact, but no deep one: those were
 * the night's alone, so a sprint day ran dry of what a pass needs most — on the day it is switched on it had none at all.
 *
 * Code decides, never a model. One run per finished sprint Runde (`concept-runde-store.ts › closeRunde`) and one when the
 * switch goes on: the deep questions the module's next hour lacks (`concept-sprint-day.ts › sprintLack`) become the night's own
 * author calls (`team-night-authoring.ts › authoringTasks`: none for what is being written already), at class 2 — every grade
 * goes first, and with one Abo login long calls wait until he pauses (`concept-team-policy.ts › laneAccepts`). Everything
 * else stays the night's: tomorrow, quick and closed questions, relearn. It writes no date and moves no row.
 *
 * Bounded twice: ≤ `sprint.refillCalls` calls planned per run, and none once the day's refills of all sprints took
 * `sprint.refillCallsPerDay` — what is planned counts, not only what ran. A run that waited past its study day, or whose
 * sprint was paused, switched off or is over by now, plans nothing and is done.
 */
export interface SprintRefillInput { key: string; studyDay: string }

/** The calls the study day's refills took: what they made, or what they planned while that is still more. */
async function callsToday(userId: string, studyDay: string): Promise<number> {
  const runs = await prisma.conceptRun.findMany({
    where: { userId, kind: "sprint", periodKey: { startsWith: sprintPeriodKey(studyDay, "") } },
    select: { callCount: true, _count: { select: { tasks: { where: { role: "author_depth" } } } } },
  });
  return runs.reduce((n, r) => n + Math.max(r.callCount, r._count.tasks * NIGHT_CALLS.depth), 0);
}

async function runPlanSprint(ctx: ReduceContext, task: TaskRecord<SprintRefillInput>): Promise<ReduceOutcome> {
  const { key, studyDay } = task.input ?? {};
  if (typeof key !== "string" || !key || !isIsoDay(studyDay)) throw new Error(`plan_sprint: no module key and study day in ${JSON.stringify(task.input)}`);
  const { userId, now } = ctx, today = studyDayNumber(now), { refillCalls, refillCallsPerDay } = CONCEPT_POLICY.sprint;
  const done = (commits: Record<string, number>, followUps: NewTask[] = []): ReduceOutcome => ({ status: "done", followUps, warnings: [], commits: { depth: 0, ...commits } });
  if (studyDay !== isoOfDay(today)) return done({ late: 1 });
  const [sprints, projects] = await Promise.all([readSprintModules(userId, now), readProjectModules(userId)]);
  if (!sprints.get(key)?.runs || projects.has(key)) return done({ notRunning: 1 });
  const lack = sprintLack(await loadPlanData(userId, now, today, key));
  if (!lack.length) return done({ lacking: 0 });
  const budget = new NightBudget(Math.max(0, Math.min(refillCalls, refillCallsPerDay - (await callsToday(userId, studyDay)))));
  const { depth, waiting } = await authoringTasks(userId, {
    deep: lack.map((n) => ({ conceptId: n.conceptId, depth: n.depth, form: n.form ?? null, partnerId: n.partnerId ?? null, examFormat: !!n.examFormat })),
    closed: [], quick: { factIds: [], setIds: [], coreIds: [] }, discrimination: [],
  }, budget);
  return done({ lacking: lack.length, depth: depth.length, callsWaiting: waiting, callsLeft: budget.left }, depth.map((t) => ({ ...t, priorityClass: PRIORITY_CLASS.upload })));
}

/** The code role `plan_sprint` (a sprint refill's start). */
export const planSprintModule: CodeTaskModule<SprintRefillInput> = { role: "plan_sprint", run: runPlanSprint };
