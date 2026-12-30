/**
 * The exam layer of the Konzept-Lernen team engine (docs/concepts-exam.md): exam phases,
 * recall targets per phase, the practice format per phase, window refresh reviews in
 * [E−10, E−2], recognition sweeps for sweep-only units in [E−21, E−11], and the Teil I → II
 * prerequisite pulls.
 *
 * The layer never changes a ladder day (root rule 4): it returns window, sweep and pull days
 * only; the store derives `nextReviewDate` from them (`concept-memory.ts › deriveNextDay`), so
 * deleting the exam restores next = the masked ladder day. A placement is UNCONSUMED while its
 * day is set and its done day is null; consumption only sets the done day.
 *
 * Pure: integer study-day numbers, no Date object, no I/O. The DB side is P12's
 * `concept-dial-schedule.ts › recomputeUserWindows`; every number comes from `CONCEPT_POLICY`.
 */
import type { Tier } from "@/lib/concepts/concept-facts";
import { EXAM_MOVE_TOLERANCE } from "@/lib/concepts/concept-exam";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { predictedRecall, stableFraction, tierClassOf, type MemoryState, type TierClass } from "@/lib/concepts/concept-memory";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { examShareWeight, openShare, practiceShares, type ModuleProfile } from "@/lib/concepts/concept-profile";
import type { ExamPhase } from "@/lib/concepts/study-views";

/* ── phases, targets, practice format ─────────────────────────────────────────────────── */

/** The exam days of one profile (module × Teil): its Exam row, plus a resit's once added. */
export interface ExamPhaseContext { examDays: readonly number[] }

/**
 * The phase of a module × Teil on `day`, k = E − day for its next exam E ≥ day:
 * k > examNearDays (21) or no exam → term · 11–21 runup · 8–10 window (k ≤ window.from) ·
 * 2–7 freeze (k ≤ depth.freezeDays) · 1 eve · 0 examDay (budget 0). No exam ahead but one
 * behind → dormant; a new Exam row (a resit) makes the module active again.
 */
export function examPhase(ctx: ExamPhaseContext, day: number, p: Pick<ConceptPolicy, "planner" | "window" | "depth"> = CONCEPT_POLICY): ExamPhase {
  let next: number | null = null;
  let past = false;
  for (const e of ctx.examDays) {
    if (e >= day) next = next === null ? e : Math.min(next, e);
    else past = true;
  }
  if (next === null) return past ? "dormant" : "term";
  const k = next - day;
  if (k === 0) return "examDay";
  if (k === 1) return "eve";
  if (k <= p.depth.freezeDays) return "freeze";
  if (k <= p.window.from) return "window";
  if (k <= p.planner.examNearDays) return "runup";
  return "term";
}

/**
 * The recall target a unit's next interval is computed for, read on the decision day: term →
 * termTarget; runup, window, freeze, eve and exam day → examTarget; dormant → successorTarget
 * (0.85) for high units of a module with a successor, else dormantTarget (0.75). Stored ladders
 * are never bulk-rewritten when the phase changes.
 */
export function targetFor(tierClass: TierClass, phase: ExamPhase, successor: boolean, p: ConceptPolicy["memory"]): number {
  if (phase === "term") return p.termTarget[tierClass === "high" ? "high" : tierClass];
  if (phase === "dormant") return successor && tierClass === "high" ? p.successorTarget : p.dormantTarget;
  return p.examTarget[tierClass === "high" ? "high" : tierClass];
}

type SuccessorProfile = Pick<ModuleProfile, "moduleCode" | "semester"> & { teil?: 0 | 1 | 2 };

/** A module has a successor when its profile names one, a later semester has a profile with the
 *  same module code, or — for Teil I — a Teil II profile of that code exists (M1/M24): dormant
 *  high units then keep 0.85 instead of 0.75. */
export function hasSuccessor(profile: SuccessorProfile & Pick<ModuleProfile, "successorCode">, all: readonly SuccessorProfile[]): boolean {
  if (profile.successorCode) return true;
  const code = profile.moduleCode.toUpperCase();
  return all.some((o) => o.moduleCode.toUpperCase() === code &&
    (o.semester > profile.semester || (profile.teil === 1 && o.teil === 2 && o.semester >= profile.semester)));
}

export interface FormMix {
  /** Share of quick reviews served as single choice (0–1). */
  closedShare: number;
  /** What the phase cap alone gives (`concept-profile.ts › practiceShares`): a draw below it is the
   *  format lane's, one from it up to `closedShare` a breadth review in the exam's format. */
  baseClosedShare: number;
  /** True while the share is the labelled default „Standard, bis du das Klausurformat eingetragen hast“. */
  labelledDefault: boolean;
  /** Share of eligible facts served as statements, outside the closed share. */
  statementShare: number;
  /** `statementShare` without the exam's weight (`format.statementShare`). */
  baseStatementShare: number;
  /** Deep items are written in the exam's format („ab heute im Klausurformat“). */
  examFormatDeep: boolean;
  /** One long answer a week (open-format module, confirmed profile). */
  longAnswerWeekly: boolean;
}

/**
 * The practice format of a module in `phase` (O16): the shares of `concept-profile.ts ›
 * practiceShares` — the closed share of `practiceClosedShare` (a confirmed profile's
 * sc+mc+kprim, 0 stays 0; else the labelled 20 % default) under termClosedMax in term and
 * dormancy and runupClosedMax from the run-up on, and [owner, 2026-11-24] for a confirmed
 * profile `examShareWeight` × its own share where that is more (from about two weeks before
 * the exam, all of it from one week before; never after the module's last exam); statements at
 * statementShare, rising with the share the exam judges statement by statement; deep items in
 * exam format once the exam is ≤ examFormatDeepDays away; the weekly long answer when a
 * confirmed profile's open share ≥ longAnswerOpenShare.
 */
export function formMix(profile: ModuleProfile | null, phase: ExamPhase, daysToExam: number | null, policy: ConceptPolicy["format"]): FormMix {
  const cap = phase === "term" || phase === "dormant" ? policy.termClosedMax : policy.runupClosedMax;
  const active = phase !== "dormant" && phase !== "examDay";
  const s = practiceShares(profile, { cap, weight: phase === "dormant" ? 0 : examShareWeight(daysToExam, policy) }, policy);
  const confirmed = !s.labelledDefault && profile !== null;
  return {
    closedShare: s.closed, baseClosedShare: s.baseClosed,
    labelledDefault: s.labelledDefault,
    statementShare: s.statement, baseStatementShare: s.baseStatement,
    examFormatDeep: active && daysToExam !== null && daysToExam >= 0 && daysToExam <= policy.examFormatDeepDays,
    longAnswerWeekly: active && confirmed && openShare(profile.formatMix) >= policy.longAnswerOpenShare,
  };
}

/**
 * True when today's closed or statement form of a unit comes from the exam's weight — the draw
 * `concept-memory.ts › pickForm` made lies at or above the base share (its salts: none for
 * single choice, "st" for a statement). Such a review is the unit's own breadth review asked in
 * the exam's format: it keeps the breadth lane's place and priority, so a mostly-closed exam
 * never crowds its reviews into the format lane's small share.
 */
export function examShareDraw(form: string, unitId: string, day: number, mix: Pick<FormMix, "baseClosedShare" | "baseStatementShare">): boolean {
  if (form === "closed") return stableFraction(unitId, day) >= mix.baseClosedShare;
  if (form === "statement") return stableFraction(unitId, day, "st") >= mix.baseStatementShare;
  return false;
}

/* ── which exam a unit belongs to ─────────────────────────────────────────────────────── */

export interface WindowExam { examId: string; day: number }
/** One exam of a module code, from its profile (teil 0 whole module, 1, 2). */
export interface ModuleExam extends WindowExam { teil: 0 | 1 | 2; teilScope: "own" | "cumulative" }

/**
 * The exam a unit of a lecture held on `lectureDay` prepares for: the module's next exam on or
 * after `today` that covers it. A whole-module exam covers every lecture; Teil I covers
 * lectures before its date; Teil II covers lectures from the Teil I exam day on, or all of
 * them when its scope is cumulative (M1/M24). Null when no exam ahead covers the unit.
 */
export function unitExamFor(lectureDay: number, exams: readonly ModuleExam[], today: number): WindowExam | null {
  const ahead = exams.filter((e) => e.day >= today).sort((a, b) => a.day - b.day || (a.examId < b.examId ? -1 : 1));
  for (const e of ahead) {
    if (e.teil === 0) return { examId: e.examId, day: e.day };
    if (e.teil === 1) {
      if (lectureDay < e.day) return { examId: e.examId, day: e.day };
      continue;
    }
    const teil1 = exams.filter((x) => x.teil === 1 && x.day < e.day).reduce<number | null>((m, x) => (m === null ? x.day : Math.max(m, x.day)), null);
    if (e.teilScope === "cumulative" || teil1 === null || lectureDay >= teil1) return { examId: e.examId, day: e.day };
  }
  return null;
}

/* ── window reviews ───────────────────────────────────────────────────────────────────── */

/** A unit's stored window fields as day numbers (ConceptMemory.examId / windowDay / windowDoneAt). */
export interface WindowFields { examId: string | null; windowDay: number | null; windowDoneDay: number | null }

/** True when a graded review on `reviewDay` consumes the window of an exam on `examDay`. */
export function windowConsumedBy(reviewDay: number, examDay: number, p: ConceptPolicy["window"]): boolean {
  return reviewDay >= examDay - p.from && reviewDay <= examDay - p.to;
}

/**
 * Brings stored window fields to `exam` (mirrors `concept-exam.ts › alignToExam`): no exam →
 * everything released; another exam → reset to it; the same exam → compared with
 * `plannedExamDay`, the exam day the fields were planned for (P12 reads it from
 * `ConceptModuleProfile.windowPlannedFor` "<examId>#<studyDay>"): a correction by ≤
 * EXAM_MOVE_TOLERANCE (3) days keeps the consumption and the planned day while they lie before
 * the new E; a larger move resets both. Without `plannedExamDay` (never stamped) a consumption
 * stays only inside the new exam's own window [E − from, E − to], where a review of an unmoved
 * exam lies; a planned day stays while it lies before E.
 */
export function alignWindow(f: WindowFields, exam: WindowExam | null, p: ConceptPolicy["window"], plannedExamDay: number | null = null): WindowFields {
  const reset = (examId: string | null): WindowFields => ({ examId, windowDay: null, windowDoneDay: null });
  if (!exam) return reset(null);
  if (f.examId !== exam.examId) return reset(exam.examId);
  const E = exam.day;
  if (plannedExamDay !== null && Math.abs(plannedExamDay - E) > EXAM_MOVE_TOLERANCE) return reset(exam.examId);
  const before = (d: number | null) => (d !== null && d < E ? d : null);
  const done = plannedExamDay !== null ? before(f.windowDoneDay)
    : f.windowDoneDay !== null && windowConsumedBy(f.windowDoneDay, E, p) ? f.windowDoneDay : null;
  return { examId: exam.examId, windowDay: before(f.windowDay), windowDoneDay: done };
}

export interface WindowUnit extends WindowFields {
  /** "<unitKind>:<unitId>". */
  key: string; unitKind: MemoryUnitKind; tier: Tier; sweepOnly: boolean;
  /** The memory state: R(E) reads its stability and last review. */
  state: MemoryState;
  /** The derived next day WITHOUT any window placement (deriveNextDay with windowDay null). */
  baseNextDay: number;
  /** Window minutes: a fact's production form, a core's deep item at its last passed depth or
   *  cold recall, a procedure's stage estimate. */
  minutes: number;
  /** The unit's next exam (`unitExamFor`), null without one. */
  exam: WindowExam | null;
  /** The exam day its window fields were planned for (alignWindow); null or absent = unknown. */
  plannedExamDay?: number | null;
  /** A spaced row in the foreground of his attached Kontrollfragen or seminar (`concept-memory-events.ts › isForegroundRow`):
   *  eligible at any R(E), a spaced T3 one too, ranked with the cores. Absent = today's rule. */
  focus?: boolean;
}
export interface WindowPlacement extends WindowFields {
  key: string;
  /** kept = an arrived placement, due · placed = a new day · unplaced = eligible, no day fits ·
   *  done = consumed · none = not eligible (no placement). */
  status: "kept" | "placed" | "unplaced" | "done" | "none";
}
export interface WindowCapacity {
  /** The calendar's minutes of a day (`concept-calendar.ts › budgetFor`; 0 = no study day). */
  budgetOf: (day: number) => number;
  /** Minutes of the mock planned on that day (0 without). */
  mockMinutes?: (day: number) => number;
  /** Window minutes already placed on that day outside this call. */
  load?: (day: number) => number;
}

const windowRank = (u: WindowUnit): number => (u.unitKind === "core" ? 0 : u.unitKind === "procedure" ? 2 : u.tier === "T1" ? 1 : 3);

/**
 * Window refresh reviews, user-wide. Per unit: `alignWindow` (with its `plannedExamDay`); a
 * consumed window stays done; an arrived (≤ today) unconsumed placement stays due; a future one
 * is released and re-placed.
 * Eligible for a new day: a high or T2 unit (not sweep-only, reviewed at least once) with an
 * exam E where today ≤ E − to, whose base next day lies after E − to (a next day inside the
 * window is a natural window review; one before it waits until after that review) and whose
 * R(E) is below its exam target; a `focus` unit (a spaced T3 one too) whatever its R(E). Order:
 * exam date, then core and `focus`, T1, procedure, T2, then lowest R(E). Day: among study days in [max(E − from, today + 1, last review + 2), E − to] with
 * remaining capacity ≥ the unit's minutes, capacity = share × budget − the mock's minutes −
 * window minutes already placed (all modules); the most remaining capacity wins, ties the later
 * day. None → unplaced (listed, never crammed). Returns one placement per unit, in input order.
 */
export function placeWindowReviews(units: readonly WindowUnit[], today: number, cap: WindowCapacity, p: Pick<ConceptPolicy, "window" | "memory">): { placements: WindowPlacement[]; unplaced: string[] } {
  const w = p.window;
  const placed = new Map<number, number>();
  const room = (d: number): number => w.share * cap.budgetOf(d) - (cap.mockMinutes?.(d) ?? 0) - (cap.load?.(d) ?? 0) - (placed.get(d) ?? 0);
  const out: WindowPlacement[] = [];
  const eligible: { u: WindowUnit; slot: number; r: number }[] = [];
  units.forEach((u, slot) => {
    const f = alignWindow(u, u.exam, w, u.plannedExamDay ?? null);
    if (!u.exam) { out.push({ key: u.key, ...f, status: "none" }); return; }
    if (f.windowDoneDay !== null) { out.push({ key: u.key, ...f, status: "done" }); return; }
    if (f.windowDay !== null && f.windowDay <= today) { out.push({ key: u.key, ...f, status: "kept" }); return; }
    const free = { key: u.key, ...f, windowDay: null };
    out.push({ ...free, status: "none" });
    const E = u.exam.day;
    const cls = tierClassOf(u.unitKind, u.tier);
    if (u.sweepOnly || (cls === "T3" && !u.focus) || u.state.lastReviewDay === null) return;
    if (today > E - w.to || u.baseNextDay <= E - w.to) return;
    const r = predictedRecall(u.state, E);
    if (!u.focus && r >= p.memory.examTarget[cls]) return;
    eligible.push({ u, slot, r });
  });
  const rank = (u: WindowUnit) => (u.focus ? 0 : windowRank(u));
  eligible.sort((a, b) => a.u.exam!.day - b.u.exam!.day || rank(a.u) - rank(b.u) || a.r - b.r || (a.u.key < b.u.key ? -1 : a.u.key > b.u.key ? 1 : 0));
  const unplaced: string[] = [];
  for (const { u, slot } of eligible) {
    const E = u.exam!.day;
    const lo = Math.max(E - w.from, today + 1, (u.state.lastReviewDay ?? -Infinity) + 2);
    let best: number | null = null;
    let bestRoom = -Infinity;
    for (let d = E - w.to; d >= lo; d--) {
      if (cap.budgetOf(d) <= 0) continue;
      const left = room(d);
      if (left + 1e-9 >= u.minutes && left > bestRoom + 1e-9) { best = d; bestRoom = left; }
    }
    if (best === null) {
      out[slot] = { ...out[slot], status: "unplaced" };
      unplaced.push(u.key);
      continue;
    }
    placed.set(best, (placed.get(best) ?? 0) + u.minutes);
    out[slot] = { ...out[slot], windowDay: best, status: "placed" };
  }
  return { placements: out, unplaced };
}

/* ── sweeps ───────────────────────────────────────────────────────────────────────────── */

export interface SweepUnit {
  key: string; moduleCode: string; sweepOnly: boolean;
  /** Older lecture first (then key): the order units are spread over the sweep days. */
  order: number;
  lastReviewDay: number | null;
  /** The stored next day (nextReviewDate), null for a T3 unit never placed. */
  nextDay: number | null;
  exam: WindowExam | null;
}
export interface SweepPlacement {
  key: string; day: number | null;
  /** kept = an arrived sweep day, due · placed · done = swept in this window · missed = no day
   *  left („T3 nicht geschafft“) · none = not sweep-only, or no exam ahead. */
  status: "kept" | "placed" | "done" | "missed" | "none";
}

/**
 * Recognition sweeps (reverse cue or closed, criterion 1) for sweep-only units — T3, chronic
 * T2 debt, backfilled T2 — spread evenly over the study days of [E − t3SweepFrom, E −
 * t3SweepTo] from tomorrow on, ≤ t3PerModuleDay per module and day. A unit reviewed inside the
 * current sweep range is done; an arrived sweep day stays due; the rest of a module that no day
 * can take is missed. One placement per unit, in input order.
 */
export function placeSweeps(units: readonly SweepUnit[], today: number, isStudy: (day: number) => boolean, p: ConceptPolicy["window"]): { placements: SweepPlacement[]; missed: string[] } {
  const out: SweepPlacement[] = units.map((u) => ({ key: u.key, day: null, status: "none" }));
  const groups = new Map<string, number[]>();
  units.forEach((u, i) => {
    if (!u.sweepOnly || !u.exam || u.exam.day <= today) return;
    const E = u.exam.day, lo = E - p.t3SweepFrom, hi = E - p.t3SweepTo;
    if (u.lastReviewDay !== null && u.lastReviewDay >= lo && u.lastReviewDay < E) { out[i] = { key: u.key, day: null, status: "done" }; return; }
    if (u.nextDay !== null && u.nextDay <= today && u.nextDay >= lo && u.nextDay <= hi) { out[i] = { key: u.key, day: u.nextDay, status: "kept" }; return; }
    const g = `${u.moduleCode}|${u.exam.examId}|${E}`;
    groups.set(g, [...(groups.get(g) ?? []), i]);
  });
  const missed: string[] = [];
  for (const idxs of groups.values()) {
    const E = units[idxs[0]].exam!.day;
    const days: number[] = [];
    for (let d = Math.max(E - p.t3SweepFrom, today + 1); d <= E - p.t3SweepTo; d++) if (isStudy(d)) days.push(d);
    const order = [...idxs].sort((a, b) => units[a].order - units[b].order || (units[a].key < units[b].key ? -1 : units[a].key > units[b].key ? 1 : 0));
    const fit = Math.min(order.length, days.length * Math.max(0, p.t3PerModuleDay));
    order.forEach((i, j) => {
      if (j < fit) out[i] = { key: units[i].key, day: days[Math.floor((j * days.length) / fit)], status: "placed" };
      else { out[i] = { key: units[i].key, day: null, status: "missed" }; missed.push(units[i].key); }
    });
  }
  return { placements: out, missed };
}

/* ── Teil I → II ──────────────────────────────────────────────────────────────────────── */

export interface TeilUnit {
  key: string; unitKind: MemoryUnitKind; conceptId: string; tier: Tier; state: MemoryState; minutes: number;
  pullDay: number | null; pullDoneDay: number | null;
}

/**
 * When the first Teil II lecture of a module code commits (on `startDay`): Teil I high units
 * with R(startDay) < successorTarget (0.85) — with DEPENDS_ON edges only the targets of the new
 * lecture (`dependsOn` = their concept ids; null = no edges yet) — get a pull day, weakest first,
 * spread over the next teilPullDays study days at ≤ teilPullMinutes a day (the day with the
 * fewest pull minutes, ties earlier). A unit with an unconsumed pull keeps it. `pullReason` is
 * "teil_prereq"; units no day can take come back in `unplaced`.
 */
export function planTeilPrereqPulls(units: readonly TeilUnit[], startDay: number, isStudy: (day: number) => boolean, p: Pick<ConceptPolicy, "window" | "memory">,
  dependsOn: ReadonlySet<string> | null = null): { pulls: { key: string; pullDay: number; pullReason: "teil_prereq" }[]; unplaced: string[] } {
  const w = p.window;
  const days: number[] = [];
  for (let d = startDay + 1; days.length < w.teilPullDays && d <= startDay + 366; d++) if (isStudy(d)) days.push(d);
  const used = new Map<number, number>(days.map((d) => [d, 0]));
  const want = units
    .filter((u) => tierClassOf(u.unitKind, u.tier) === "high" && u.state.lastReviewDay !== null && !(u.pullDay !== null && u.pullDoneDay === null))
    .filter((u) => dependsOn === null || dependsOn.has(u.conceptId))
    .map((u) => ({ u, r: predictedRecall(u.state, startDay) }))
    .filter((x) => x.r < p.memory.successorTarget)
    .sort((a, b) => a.r - b.r || (a.u.key < b.u.key ? -1 : a.u.key > b.u.key ? 1 : 0));
  const pulls: { key: string; pullDay: number; pullReason: "teil_prereq" }[] = [];
  const unplaced: string[] = [];
  for (const { u } of want) {
    let best: number | null = null;
    for (const d of days) {
      const m = used.get(d) ?? 0;
      if (m + u.minutes > w.teilPullMinutes + 1e-9) continue;
      if (best === null || m < (used.get(best) ?? 0)) best = d;
    }
    if (best === null) { unplaced.push(u.key); continue; }
    used.set(best, (used.get(best) ?? 0) + u.minutes);
    pulls.push({ key: u.key, pullDay: best, pullReason: "teil_prereq" });
  }
  return { pulls, unplaced };
}
