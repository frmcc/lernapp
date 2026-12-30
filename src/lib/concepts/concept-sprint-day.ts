/**
 * The running „Klausur-Sprints“ as the section on „Heute“ shows them (owner, 2026-12-29; docs/concepts-sprint.md, GET
 * /api/concepts/sprints): each module's next Runde — or the ones he left open —, what he did today, and how much of what
 * carries the exam he has begun. The plan is `concept-plan-queries.ts › planOf` on the module alone; the account-wide
 * reads of the full day view (debt, taps, forecasts) are left out, so a sprint adds one plan load and one read to the page.
 *
 * Reads only. A Runde starts through POST /api/concepts/runde by its key, as any other.
 */
import { prisma } from "@/lib/db";
import type { AuthoringNeed } from "@/lib/concepts/concept-item-select";
import { studyDayNumber } from "@/lib/concepts/concept-days";
import { lastPassedDepth } from "@/lib/concepts/concept-depth";
import { tierClassOf } from "@/lib/concepts/concept-memory";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { isForegroundRow, tierOf } from "@/lib/concepts/concept-memory-events";
import { planInputFor } from "@/lib/concepts/concept-plan-candidates";
import { loadPlanData, type PlanData } from "@/lib/concepts/concept-plan-load";
import { minutesOf, planOf, rundenOf } from "@/lib/concepts/concept-plan-queries";
import { readProjectModules, readSprintModules, sprintOf } from "@/lib/concepts/concept-project-scope";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { planSprint, sprintPace } from "@/lib/concepts/concept-sprint";
import { withoutResting } from "@/lib/concepts/concept-t1-only";
import { parseJson } from "@/lib/concepts/concept-team-queue";
import type { SprintDayView, SprintsResponse } from "@/lib/concepts/study-views";

/** What carries the exam, begun and in all: the Kern cores that can be asked, T1 facts and calculations, and what his
 *  Kontrollfragen name — every row of the module, whatever day it is due (the plan holds only the near ones). */
async function pointsOf(D: PlanData, m: { semester: number; subjectMain: string }): Promise<SprintDayView["points"]> {
  const read = await prisma.conceptMemory.findMany({
    where: { userId: D.userId, semester: m.semester, subjectMain: m.subjectMain, muted: false },
    select: { conceptId: true, lectureId: true, semester: true, subjectMain: true, unitKind: true, unitId: true, tier: true, phase: true, focus: true, sweepOnly: true },
  });
  const rows = withoutResting(read, D.t1Only).filter((r) => {
    if (r.focus === "bg") return false;
    if (r.unitKind === "core") { const k = D.kern.get(r.unitId); return !!k && !k.off && !k.legacy && !k.coreless; }
    return isForegroundRow(r) || r.unitKind === "procedure" || tierClassOf(r.unitKind as MemoryUnitKind, tierOf(r.tier)) === "high";
  });
  return { begun: rows.filter((r) => r.phase !== "new").length, total: rows.length };
}

type DeepNeed = Extract<AuthoringNeed, { kind: "deep" }>;
/**
 * [owner, 2026-12-30] The deep questions the team writes for a running sprint between two sittings (docs/concepts-sprint.md ›
 * "Between two sittings"), in the order he will need them: none while every question of the next step is there, else those
 * the next `sprint.supplyMinutes` of today lack. Deep ones only — a fact has its question from the upload, and what tomorrow
 * needs is the night's. Read by the refill, which writes them, and by the card, which says how many are on their way.
 */
export function sprintLack(D: PlanData): DeepNeed[] {
  const { stepMinutes, supplyMinutes } = CONCEPT_POLICY.sprint, { input, slots } = planInputFor(D, D.today, null, true);
  const lack = (minutes: number): DeepNeed[] => planSprint({ today: D.today, candidates: input.candidates, minutes, pending: true }).planned
    .flatMap((i) => { const s = slots.get(i.key); return s && s.itemId === null && s.need?.kind === "deep" ? [s.need] : []; });
  return lack(stepMinutes).length ? lack(supplyMinutes) : [];
}

/** The module keys a refill works for right now; one that waits for his quota (`parked`) is not writing. */
async function refilling(userId: string): Promise<Set<string>> {
  const runs = await prisma.conceptRun.findMany({ where: { userId, kind: "sprint", status: { in: ["queued", "running"] } }, select: { input: true } });
  return new Set(runs.map((r) => (parseJson<{ key?: string }>(r.input, {}).key ?? "")));
}

async function sprintDay(userId: string, key: string, now: Date, busy: boolean): Promise<SprintDayView | null> {
  const D = await loadPlanData(userId, now, studyDayNumber(now), key), m = sprintOf(D.scope);
  if (!m) return null;
  const { build, plan, rounds } = planOf(D, D.today);
  const { runden, writing } = rundenOf(D, build, rounds), open = runden.filter((r) => r.state === "active");
  const points = await pointsOf(D, m), kern = [...D.kern.values()].filter((k) => k.moduleKey === key && !k.off);
  // a chain step waits pending without a grade task for its chain's last one: no grade in work
  const grading = new Set(D.attempts.filter((a) => a.studyDay === D.today && a.status === "pending" && !(a.stepId && !a.gradeTaskId)).map((a) => a.itemId)).size;
  const passed = (depth: number) => kern.filter((k) => lastPassedDepth(k.s, k.target) >= depth).length;
  return {
    key, runden: open.length ? open : runden.filter((r) => r.state === "planned").slice(0, 1), doneRunden: runden.filter((r) => r.state === "done").length,
    doneMin: Math.round(minutesOf(D.attempts.filter((a) => a.studyDay === D.today))), grading,
    writing: busy ? sprintLack(D).length : 0, later: writing.length + plan.dropped.filter((d) => d.reason === "no_item").length,
    points, kern: { explained: passed(1), contrasted: passed(2), applied: passed(3), total: kern.length }, newPerDay: sprintPace(points.total - points.begun, m.examDay, D.today),
  };
}

/** GET /api/concepts/sprints: his running sprints' days, the soonest exam first. One that fails to plan is logged and left
 *  out: the section still names it (the day view's `sprints`) without its Runde. */
export async function fetchSprintDays(userId: string, now: Date = new Date()): Promise<SprintsResponse> {
  const [projects, all, busy] = await Promise.all([readProjectModules(userId), readSprintModules(userId, now), refilling(userId)]);
  const running = [...all.values()].filter((s) => s.runs && !projects.has(s.key)).sort((a, b) => (a.examDay ?? Infinity) - (b.examDay ?? Infinity));
  const sprints: SprintDayView[] = [];
  for (const s of running) {
    const day = await sprintDay(userId, s.key, now, busy.has(s.key)).catch((err: unknown) => {
      console.error(`[concept-sprint] the day of sprint „${s.key}“ failed (listed without its Runde):`, err);
      return null;
    });
    if (day) sprints.push(day);
  }
  return { sprints };
}
