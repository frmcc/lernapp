/**
 * „Klausur-Sprint“ per module (owner, 2026-12-29: „the student decides to only learn 1 month before the exams and tries to
 * progress understanding as much as he wants in a day … the most load bearing crucial things just need to stick to at least
 * pass the test“) — docs/concepts-sprint.md. A switch of the module (`concept-t1-only.ts`, the entry's `sprint`), and from
 * his exam date one of three phases, derived on every read, nothing stored:
 *
 *   waits   the exam is more than `CONCEPT_POLICY.sprint.days` away: every row of the module rests (the one rest rule), its
 *           uploads are built as always, the night parks nothing of it
 *   runs    from E−days up to and with the exam day — or at once while the module has no exam date at all: the module leaves
 *           his normal day and is planned alone (`concept-project-scope.ts`), with no minute limit
 *   none    every exam of it is behind him, or its semester is past: the past rule holds (`concept-past.ts`)
 *
 * `planSprint` is its day's plan in place of `concept-minutes.ts › planStudyDay`: no budget, no intake cap, no lanes of the
 * week — one step of `stepMinutes` at a time, the load-bearing things first (`sprintBand`). The dials that grade him are the
 * same as ever (memory and depth); only what is offered, and in which order, differs.
 *
 * Pure: study-day numbers, no Date, no I/O; the semester simulation runs this exact code.
 */
// SECTIONS (grep "^// §"): §1 the phase · §2 the depth dial in a sprint · §3 the plan
import { isoOfDay } from "@/lib/concepts/concept-calendar";
import { depthComplete, type DepthState } from "@/lib/concepts/concept-depth";
import { passesNeeded, type Depth } from "@/lib/concepts/concept-item-contract";
import { tierClassOf } from "@/lib/concepts/concept-memory";
import { LANES, droppedWhatOf, type DroppedEntry, type MinutePlan, type PlanItem } from "@/lib/concepts/concept-minutes";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import type { SprintRow, SprintState } from "@/lib/concepts/study-views";

// §1 the phase

/** One module on „Klausur-Sprint“ as the planner sees it. `startDay`: the first day it runs (null without an exam date). */
export interface SprintModule { sprint: true; key: string; semester: number; subjectMain: string; examDay: number | null; startDay: number | null; runs: boolean }
export type SprintModules = ReadonlyMap<string, SprintModule>;

/** The module keys on „Klausur-Sprint“ in the stored switches (`AppConfig.conceptT1Only`), a paused module left out: the
 *  pause wins. Lenient as `concept-t1-only.ts › parseT1Only`, which imports the scope this feeds (so it is read here). */
export function sprintKeysOf(raw: string | null | undefined): string[] {
  if (!raw || !raw.includes('"sprint":true')) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return [];
    return Object.entries(parsed as Record<string, { sprint?: unknown; paused?: unknown } | null>)
      .filter(([key, e]) => /^\d{1,3}\|.*\S/.test(key) && e?.sprint === true && e.paused !== true).map(([key]) => key);
  } catch {
    return [];
  }
}

/** His sprint modules on study day `today` (see the file header): each key's next exam decides; a module whose exams are all
 *  behind him, or — without any exam row — of an earlier semester, is none. */
export function sprintModulesOf(x: { today: number; currentSemester: number | null; keys: readonly string[]; exams: readonly { semester: number; subjectMain: string; day: number }[] },
  p: ConceptPolicy["sprint"] = CONCEPT_POLICY.sprint): Map<string, SprintModule> {
  const out = new Map<string, SprintModule>();
  for (const key of x.keys) {
    const cut = key.indexOf("|"), semester = Number(key.slice(0, cut)), subjectMain = key.slice(cut + 1);
    const days = x.exams.filter((e) => e.semester === semester && e.subjectMain === subjectMain).map((e) => e.day);
    const ahead = days.filter((d) => d >= x.today).sort((a, b) => a - b)[0] ?? null;
    if (ahead === null && (days.length > 0 || (x.currentSemester !== null && semester < x.currentSemester))) continue;
    const startDay = ahead === null ? null : ahead - p.days;
    out.set(key, { sprint: true, key, semester, subjectMain, examDay: ahead, startDay, runs: startDay === null || x.today >= startDay });
  }
  return out;
}

/** The phase as his screens show it; null (the switch is on, no sprint comes of it): a pause beside it, or no exam ahead. */
export const sprintStateOf = (m: SprintModule | null, today: number): SprintState => (!m ? { phase: "none", examIso: null, startIso: null, daysLeft: null }
  : { phase: m.runs ? "runs" : "waits", examIso: m.examDay === null ? null : isoOfDay(m.examDay), startIso: m.startDay === null ? null : isoOfDay(m.startDay), daysLeft: m.examDay === null ? null : m.examDay - today });
/** The day view's list: running ones first, the soonest exam first, a module without an exam date last. */
export const sprintRowsOf = (sprints: SprintModules, today: number): SprintRow[] => [...sprints.values()]
  .sort((a, b) => Number(b.runs) - Number(a.runs) || (a.examDay ?? Infinity) - (b.examDay ?? Infinity) || (a.key < b.key ? -1 : 1))
  .map((m) => ({ key: m.key, semester: m.semester, subjectMain: m.subjectMain, ...sprintStateOf(m, today) }));
/** About how many new points a day reach all that carry the exam, from today to its eve; null without a date, on the exam
 *  day or with nothing left. */
export const sprintPace = (left: number, examDay: number | null, today: number): number | null => (left <= 0 || examDay === null || examDay <= today ? null : Math.ceil(left / (examDay - today)));

// §2 the depth dial in a sprint

/** The depth policy a sprint plans with: the next depth the next day. Grading keeps the app's own. */
export const sprintDepthPolicy = (P: Pick<ConceptPolicy, "depth" | "sprint"> = CONCEPT_POLICY): ConceptPolicy["depth"] => ({ ...P.depth, minGapStudyDays: P.sprint.minGapStudyDays });
/** A Kern's target in a sprint: applying, never transfer. */
export const sprintTarget = (target: number, P: Pick<ConceptPolicy, "sprint"> = CONCEPT_POLICY): number => Math.min(target, P.sprint.depthCap);
/** A Kern already past the sprint's depth is through for the plan: complete at the cap, no route open. A view for planning
 *  only — what is stored, and what an answer does to it, stays as it is. */
export function sprintDepthState(s: DepthState, target: number, P: Pick<ConceptPolicy, "depth" | "sprint"> = CONCEPT_POLICY): DepthState {
  const cap = sprintTarget(target, P);
  if (cap < 1 || s.depth <= cap) return s;
  const at: DepthState = { ...s, depth: cap, passes: passesNeeded(cap as Depth, cap, P.depth), route: null, routePartnerId: null, routeDay: null };
  return depthComplete(at, cap, P.depth) ? at : s;
}

// §3 the plan

const high = (i: PlanItem): boolean => (i.unitKind ? tierClassOf(i.unitKind, i.tier) === "high" : i.tier === "T1");
/** Not due yet, offered early once nothing else is left (`sprint.aheadDays`). New material never waits for its day. */
const isAhead = (i: PlanItem, today: number): boolean => i.kind !== "intake" && i.kind !== "relearn" && i.dueDay > today;

/**
 * What comes first in a sprint (smaller first): 0 what he just got wrong (relearn, a confident error) · 1 what must not slip —
 * a due core, T1 fact, procedure or a fact his Kontrollfragen name · 2 a new Kern core · 3 new T1 facts, procedures and
 * Kontrollfragen facts · 4 due T2 · 5 new T2 · 6 recognition sweeps and the rest · 7 early repeats.
 */
export function sprintBand(i: PlanItem, today: number): number {
  if (i.kind === "relearn" || i.kind === "route" || i.highConfidenceError) return 0;
  if (isAhead(i, today)) return 7;
  if (i.kind === "sweep" || i.kind === "integration" || i.kind === "long_answer") return 6;
  const front = high(i) || i.focus === true || i.unitKind === "procedure";
  if (i.kind === "intake") return i.unitKind === "core" ? 2 : front ? 3 : 5;
  return front ? 1 : 4;
}

function compare(a: readonly number[], b: readonly number[]): number {
  for (let j = 0; j < Math.max(a.length, b.length); j++) { const d = (a[j] ?? 0) - (b[j] ?? 0); if (d !== 0) return d; }
  return 0;
}

/**
 * One step of a sprint day, from the module's candidates (`concept-plan-candidates.ts`): `minutes` of work in the order of
 * `sprintBand`, a `depthShare` of it deep questions while there are any (routes, then the lowest depth first — every Kern explained
 * and told apart before one is applied to a case —, within it the climb nearest to done, the older lecture; maintenance last); minutes one side cannot use go to the other, early repeats only once both are
 * through. New T1 facts of the Kern concepts come before the others, one lecture after the other in turn, so no lecture is
 * missing when he stops. A slot whose question is not written yet is left out as `no_item` — with `pending` (the night, which
 * writes them) it is planned like any other. Today's mock sits its own Runde and is no part of a step. Every other candidate
 * is planned or dropped, exactly once; nothing here writes a date.
 */
export function planSprint(input: { today: number; candidates: readonly PlanItem[]; minutes: number; pending?: boolean }, p: ConceptPolicy["sprint"] = CONCEPT_POLICY.sprint): MinutePlan {
  const { today } = input;
  const list = input.candidates.filter((i) => i.kind !== "mock");
  const usable = list.filter((i) => input.pending === true || i.hasItem);
  // new facts in turn over the lectures: the n-th of its lecture, Kern concepts' first
  const turn = new Map<string, number>(), seen = new Map<string, number>();
  for (const i of [...usable].filter((x) => x.kind === "intake").sort((a, b) => Number(!!b.ofKern) - Number(!!a.ofKern) || (a.key < b.key ? -1 : 1))) {
    const k = `${sprintBand(i, today)}|${i.ofKern ? 1 : 0}|${i.lectureId}`, n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    turn.set(i.key, n);
  }
  const orderOf = (i: PlanItem): number[] => {
    if (i.lane === "depth") return i.kind === "route" ? [0, 0, i.lectureOrder] : i.kind === "maintenance" ? [2, i.predictedRecall, i.lectureOrder] : [1, i.depth ?? 1, i.slack ?? 0, i.lectureOrder];
    const band = sprintBand(i, today);
    return i.kind === "intake" ? [band, i.ofKern || i.unitKind === "core" ? 0 : 1, turn.get(i.key) ?? 0, i.lectureOrder] : [band, i.predictedRecall, i.lectureOrder];
  };
  const byOrder = (a: PlanItem, b: PlanItem) => compare(orderOf(a), orderOf(b)) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  const depth = usable.filter((i) => i.lane === "depth").sort(byOrder);
  const quick = usable.filter((i) => i.lane !== "depth" && sprintBand(i, today) < 7).sort(byOrder), ahead = usable.filter((i) => i.lane !== "depth" && sprintBand(i, today) === 7).sort(byOrder);

  const taken = new Set<PlanItem>();
  const used = { breadth: 0, depth: 0, format: 0 };
  let total = 0;
  const fill = (from: readonly PlanItem[], room: number): void => {
    let left = Math.min(room, input.minutes - total);
    for (const i of from) {
      if (taken.has(i) || i.minutes > left + 1e-9) continue;
      taken.add(i);
      left -= i.minutes;
      total += i.minutes;
      used[i.lane] += i.minutes;
    }
  };
  fill(depth, input.minutes * p.depthShare);
  fill(quick, Infinity);
  fill(depth, Infinity);
  fill(ahead, Infinity);

  const planned = [...taken].sort((a, b) => sprintBand(a, today) - sprintBand(b, today) || byOrder(a, b));
  const dropped = list.filter((i) => !taken.has(i)).map((i): DroppedEntry => {
    const reason: DroppedEntry["reason"] = input.pending === true || i.hasItem ? "budget" : "no_item";
    return { key: i.key, moduleCode: i.moduleCode, subjectMain: i.subjectMain, semester: i.semester, kind: i.kind, lane: i.lane, minutes: i.minutes, reason, what: droppedWhatOf(i, reason) };
  });
  const introduced = planned.filter((i) => i.kind === "intake").length;
  return {
    day: today, budget: input.minutes, minutesDone: 0, overBudget: 0, planned, dropped,
    lanes: Object.fromEntries(LANES.map((l) => [l, { budget: used[l], used: used[l] }])) as MinutePlan["lanes"], floors: [],
    intake: { introduced, cap: introduced, debtByModule: new Map() },
  };
}
