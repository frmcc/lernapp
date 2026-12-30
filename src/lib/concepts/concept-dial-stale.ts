/**
 * What the exam layer's date writer reads before it writes (book §5.4.7, §5.4.9; docs/concepts-exam.md): lecture days,
 * the exam a unit's window and sweep are planned for, the stale scan that names the modules to re-plan, the Teil I → II
 * pulls that are due or must go, and a unit's window minutes.
 *
 * Reads only: no date, column or row is written here (the writer is `concept-dial-schedule.ts`, the mock placement
 * `concept-mock-placement.ts`). A module is (semester, subjectMain) through `concept-memory-events.ts › dialPlanningFor ›
 * module` — the attempt writer's view (SK12-10): its own profiles' Exam rows, and an Exam row no profile links as the whole
 * module. Lecture days come from ONE ConceptLecture read (id → `studyDayNumber(createdAt)`, the attempt writer's rule),
 * never one query per lecture. The stale scan is aggregates only — one groupBy of the stored exam ids against the planned
 * ones, three of open windows, sweep days and Teil pulls the exams no longer fit, and one read of his conflicted facts,
 * whose rows it leaves out as the re-plan does — so a deck read with nothing near or stale reads no memory row. [owner,
 * 2026-11-01] The rows a „Nur T1“ module rests are left out the same way (`concept-t1-only.ts › restsUnderT1Only`, on the
 * groups' unit kind, tier and focus): the re-plan skips them, so counted they would re-plan their module on every deck read.
 */
// SECTIONS (grep "^// §"): §1 reads · §2 the planned exam and a unit's day · §3 the stale scan · §4 Teil I → II
import { prisma } from "@/lib/db";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber, studyDayStart } from "@/lib/concepts/concept-days";
import { isTeachable, type AnchorLevel, type FactStatus, type FactType, type Tier } from "@/lib/concepts/concept-facts";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { tierClassOf } from "@/lib/concepts/concept-memory";
import { covers, tierOf, type DialModule, type DialPlanning, type UnitDay } from "@/lib/concepts/concept-memory-events";
import { estimateMinutes, minutesKeyOf } from "@/lib/concepts/concept-minutes";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { readT1OnlySafely, restsUnderT1Only, type T1OnlyMap, type T1OnlyRow } from "@/lib/concepts/concept-t1-only";
import { examPhase, targetFor, unitExamFor, type ModuleExam, type WindowExam } from "@/lib/concepts/concept-window";

const P = CONCEPT_POLICY;
const HOUR_MS = 3_600_000;
/** `ConceptMemory.pullReason` of a Teil I → II prerequisite pull. */
export const TEIL_PULL = "teil_prereq";
/** Edges the planner reads as standing (`concept-plan-load.ts › loadPlanData`'s USES_METHOD read). */
export const STANDING_EDGE = ["active", "accepted", "applied"];

// §1 reads

/** A module's key, "<semester>|<subjectMain>" (the format of `concept-plan-load.ts › moduleKeyOf`). */
export const moduleKey = (m: { semester: number; subjectMain: string }): string => `${m.semester}|${m.subjectMain}`;
/** The module a key names (the semester holds no "|"). */
export function moduleOfKey(key: string): { semester: number; subjectMain: string } {
  const i = key.indexOf("|");
  return { semester: Number(key.slice(0, i)), subjectMain: key.slice(i + 1) };
}

/** A lecture as the exam layer reads it: its study day (the attempt writer's lecture day), its creation instant (sweep order,
 *  older first), its module and its authoritative module code. */
export interface LectureLite { id: string; day: number; at: number; semester: number; subjectMain: string; moduleCode: string }
export interface ExamLite { id: string; semester: number; subjectMain: string; day: number }
export interface ProfileLite {
  id: string; semester: number; subjectMain: string; moduleCode: string; teil: 0 | 1 | 2; examId: string | null; durationMin: number | null;
  /** "<examId>#<E>": the exam and day its windows were last planned for (`windowStamp`). */
  windowPlannedFor: string | null;
}
/** One call's reads: his exams (day = the stored date's Berlin day, as `dialPlanningFor` reads it), profiles and lectures. An
 *  adopted core he muted needs no list (`concept-plan-load.ts › PlanKern.off`): its core row is muted, and every memory read
 *  that plans or scans a window, sweep, pull or mock skips a muted row — so no memory row is read for it (P13 review r2
 *  RR2-RT-02). */
export interface DialReads {
  today: number; exams: ExamLite[]; examDay: Map<string, number>; profiles: ProfileLite[]; lectures: Map<string, LectureLite>;
  /** [owner, 2026-11-01] His „Nur T1“ modules: their resting rows are neither scanned nor re-planned. */
  t1Only: T1OnlyMap;
}

const teilOf = (n: number): 0 | 1 | 2 => (n === 1 || n === 2 ? n : 0);

/** All of his lectures in ONE read. */
export async function readLectures(userId: string): Promise<Map<string, LectureLite>> {
  const rows = await prisma.conceptLecture.findMany({ where: { userId }, select: { id: true, createdAt: true, semester: true, subjectMain: true, moduleCode: true } });
  return new Map(rows.map((l) => [l.id, { id: l.id, day: studyDayNumber(l.createdAt), at: l.createdAt.getTime(), semester: l.semester, subjectMain: l.subjectMain, moduleCode: l.moduleCode }]));
}

export async function readExams(userId: string): Promise<ExamLite[]> {
  const rows = await prisma.exam.findMany({ where: { userId }, select: { id: true, semester: true, subjectMain: true, date: true } });
  return rows.map((e) => ({ id: e.id, semester: e.semester, subjectMain: e.subjectMain, day: berlinDayNumber(e.date) }));
}

export async function readProfiles(userId: string): Promise<ProfileLite[]> {
  const rows = await prisma.conceptModuleProfile.findMany({
    where: { userId }, select: { id: true, semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, durationMin: true, windowPlannedFor: true },
  });
  return rows.map((p) => ({ ...p, teil: teilOf(p.teil) }));
}

/**
 * His adopted Kern cores (lane "ladder", `dialsAdoptedAt`) without a teachable, unmuted fact (the ROW CONTRACT,
 * `concept-plan-load.ts › PlanKern.legacy`): they hold no mock unit; their windows stay, asked deep. Concept and fact rows
 * only — never a memory row.
 */
export async function legacyCores(userId: string): Promise<Set<string>> {
  const rows = await prisma.concept.findMany({ where: { userId, kern: true, lane: "ladder", dialsAdoptedAt: { not: null } }, select: { id: true } });
  if (!rows.length) return new Set();
  const facts = await prisma.conceptFact.findMany({
    where: { userId, conceptId: { in: rows.map((c) => c.id) }, muted: false }, select: { conceptId: true, status: true, type: true, match: true, framed: true, risk: true },
  });
  const taught = new Set(facts.filter((f) => isTeachable({ status: f.status as FactStatus, type: f.type as FactType, match: f.match as AnchorLevel, framed: f.framed, risk: f.risk }))
    .map((f) => f.conceptId));
  return new Set(rows.filter((c) => !taught.has(c.id)).map((c) => c.id));
}

export async function readDialReads(userId: string, today: number): Promise<DialReads> {
  const [exams, profiles, lectures, t1Only] = await Promise.all([readExams(userId), readProfiles(userId), readLectures(userId), readT1OnlySafely(userId, today)]);
  return { today, exams, examDay: new Map(exams.map((e) => [e.id, e.day])), profiles, lectures, t1Only };
}

/** A Kern concept's depth and whether the team engine adopted it from the ladder (the window minutes read both). */
export interface CoreInfo { depth: number; adopted: boolean }
export async function coreInfo(userId: string, ids: readonly string[]): Promise<Map<string, CoreInfo>> {
  if (!ids.length) return new Map();
  const rows = await prisma.concept.findMany({ where: { userId, id: { in: [...new Set(ids)] } }, select: { id: true, depth: true, lane: true, dialsAdoptedAt: true } });
  return new Map(rows.map((c) => [c.id, { depth: c.depth, adopted: c.lane === "ladder" && c.dialsAdoptedAt !== null }]));
}

/**
 * A unit's window minutes (the refresh `placeWindowReviews` places): a fact's forward cue, a set's list, a core's deep item at
 * its depth (1–4) once adopted or climbing — an adopted core is always asked deep, never a quick core recall — else its cold
 * recall, a procedure's stage. Priors only (`concept-minutes.ts › estimateMinutes` without measured medians), so every module
 * plans with the same numbers.
 */
export function windowMinutes(unit: { unitKind: string; tier: string; stage: number }, core?: CoreInfo): number {
  const kind = unit.unitKind as MemoryUnitKind;
  const deep = kind === "core" && core !== undefined && (core.adopted || core.depth >= 1);
  const form = kind === "fact" ? "forward" : kind === "set" ? "set" : kind === "core" ? (deep ? "deep" : "cold") : "stage_item";
  const key = minutesKeyOf({ kind: "window", form, tier: tierOf(unit.tier), unitKind: kind, depth: deep && core ? Math.max(1, Math.min(4, core.depth)) : null, stage: unit.stage || 1 });
  return estimateMinutes(key ?? "forward", {}, P.minutesPrior);
}

// §2 the planned exam and a unit's day

/** The exam a unit's window and sweep are planned for: its next covering exam (`concept-window.ts › unitExamFor`) while that
 *  lies within the sweep horizon (≤ today + t3SweepFrom), else none — a farther exam gets them once it comes near. */
export function plannedExam(lectureDay: number, mod: DialModule, today: number): WindowExam | null {
  const e = unitExamFor(lectureDay, mod.exams, today);
  return e && e.day <= today + P.window.t3SweepFrom ? e : null;
}

/** An exam 2–21 days ahead: a window refresh or a sweep may still be placed for it. */
export const isNear = (e: WindowExam, today: number): boolean => e.day - today >= P.window.to && e.day - today <= P.window.t3SweepFrom;

/**
 * A unit's exam, phase and recall target on `day` over the lecture-day map: the rule of `concept-memory-events.ts › unitDay`
 * (`covers`, `examPhase`, `unitExamFor`, `targetFor`, `DialModule.successorOf`) without its per-lecture read.
 */
export function unitDayAt(mod: DialModule, lectureDay: number, kind: MemoryUnitKind, tier: Tier, day: number): UnitDay {
  const covering = mod.exams.filter((e) => covers(e, lectureDay, mod.exams));
  const phase = examPhase({ examDays: covering.map((e) => e.day) }, day);
  const exam = unitExamFor(lectureDay, mod.exams, day);
  const ref = exam ?? covering.filter((e) => e.day < day).sort((a, b) => b.day - a.day)[0] ?? null;
  return { exam, phase, target: targetFor(tierClassOf(kind, tier), phase, ref ? mod.successorOf(ref.examId) : false, P.memory) };
}

/** `ConceptModuleProfile.windowPlannedFor` of an exam: "<examId>#<E>" (E its day number). */
export const windowStamp = (e: WindowExam): string => `${e.examId}#${e.day}`;
/** The exam day a stamp records for `examId` (`concept-window.ts › alignWindow`'s plannedExamDay), else null. */
export function stampedDay(stamp: string | null | undefined, examId: string): number | null {
  if (!stamp) return null;
  const i = stamp.lastIndexOf("#");
  const day = Number(stamp.slice(i + 1));
  return i > 0 && stamp.slice(0, i) === examId && Number.isInteger(day) ? day : null;
}

// §3 the stale scan

export interface StaleScan {
  /** Modules with an exam 2–21 days ahead, and those exams. */
  near: Set<string>; nearExams: { module: string; exam: ModuleExam }[];
  /** Modules whose stored exam fields no longer fit: an exam id that is not the planned one (null-safe), an open window or
   *  a sweep day outside its exam's range or of a deleted exam, a near exam whose linked profile was stamped for another
   *  exam or day (moved, or never planned). */
  stale: Set<string>;
  /** Modules holding an open Teil I → II pull whose module code has no Teil II exam ahead any more. */
  release: Set<string>;
}

/** The instant study day `day` begins (04:00 Berlin): a review before it lies on an earlier study day. */
const studyStartOf = (day: number): Date => studyDayStart(new Date(berlinDateOfDay(day).getTime() + 12 * HOUR_MS));

export async function staleScan(userId: string, reads: DialReads, planning: DialPlanning): Promise<StaleScan> {
  const { today } = reads;
  const out: StaleScan = { near: new Set(), nearExams: [], stale: new Set(), release: new Set() };
  const examModules = new Map<string, { semester: number; subjectMain: string }>();
  for (const x of [...reads.exams, ...reads.profiles]) examModules.set(moduleKey(x), { semester: x.semester, subjectMain: x.subjectMain });
  for (const [key, m] of examModules) {
    for (const e of (await planning.module(m.semester, m.subjectMain)).exams) {
      if (!isNear(e, today)) continue;
      out.near.add(key);
      out.nearExams.push({ module: key, exam: e });
      const linked = reads.profiles.find((p) => p.examId === e.examId);
      if (linked && linked.windowPlannedFor !== windowStamp(e)) out.stale.add(key);
    }
  }
  // [P15 review r2 review COR-04, DS-06, RQ-03] a conflicted fact's row is left out as `concept-dial-schedule.ts ›
  // replanModules` leaves it out (its dates wait for his pick): counted here, its module would be re-planned on every deck
  // read and never settle. His conflicted facts are few (a pick settles each).
  const conflicted = (await prisma.conceptFact.findMany({ where: { userId, status: "conflicted" }, select: { id: true } })).map((f) => f.id);
  const settled = conflicted.length ? { NOT: { unitKind: "fact", unitId: { in: conflicted } } } : {};
  // per (module, lecture, stored exam): the exam the group is planned for now
  const rule = ["unitKind", "tier", "focus", "sweepOnly"] as const; // what `restsUnderT1Only` reads beside the module
  const groups = await prisma.conceptMemory.groupBy({ by: ["semester", "subjectMain", "lectureId", "examId", ...rule], where: { userId, muted: false, ...settled } });
  const resting = (g: T1OnlyRow) => restsUnderT1Only(g, reads.t1Only);
  for (const g of groups) {
    if (resting(g)) continue;
    const planned = plannedExam(reads.lectures.get(g.lectureId)?.day ?? today, await planning.module(g.semester, g.subjectMain), today);
    if ((g.examId ?? null) !== (planned?.examId ?? null)) out.stale.add(moduleKey(g));
  }
  // days a moved or deleted exam no longer fits; a swept row's attempt-derived day is no sweep day (reviewed in the range)
  const ids = reads.exams.map((e) => e.id);
  const gone = { examId: { not: null, ...(ids.length ? { notIn: ids } : {}) } };
  const tomorrow = berlinDateOfDay(today + 1);
  const outside = (field: "windowDay" | "nextReviewDate", from: number, to: number) => ({ OR: [{ [field]: { lt: berlinDateOfDay(from) } }, { [field]: { gt: berlinDateOfDay(to) } }] });
  const [windows, sweeps, pulls] = await Promise.all([
    prisma.conceptMemory.groupBy({
      by: ["semester", "subjectMain", ...rule],
      where: { userId, muted: false, windowDoneAt: null, windowDay: { gte: tomorrow }, ...settled,
        OR: [{ examId: null }, gone, ...reads.exams.map((e) => ({ examId: e.id, ...outside("windowDay", e.day - P.window.from, e.day - P.window.to) }))] },
    }),
    prisma.conceptMemory.groupBy({
      by: ["semester", "subjectMain", ...rule],
      where: { userId, muted: false, sweepOnly: true, nextReviewDate: { gte: tomorrow }, ...settled,
        OR: [gone, ...reads.exams.map((e) => ({ examId: e.id, AND: [outside("nextReviewDate", e.day - P.window.t3SweepFrom, e.day - P.window.t3SweepTo),
          { OR: [{ lastReviewAt: null }, { lastReviewAt: { lt: studyStartOf(e.day - P.window.t3SweepFrom) } }] }] }))] },
    }),
    prisma.conceptMemory.groupBy({ by: ["semester", "subjectMain"], where: { userId, muted: false, pullReason: TEIL_PULL, pullDoneAt: null, pullDay: { not: null } } }),
  ]);
  for (const g of [...windows, ...sweeps]) if (!resting(g)) out.stale.add(moduleKey(g));
  for (const g of pulls) if (!teilTwoAhead(reads, codeOfModule(reads, g))) out.release.add(moduleKey(g));
  return out;
}

// §4 Teil I → II

const upper = (s: string): string => s.trim().toUpperCase();

/** The module code a module's Teil pulls belong to: its Teil I profile's, else any profile's of the module; none without one. */
function codeOfModule(reads: DialReads, m: { semester: number; subjectMain: string }): string | null {
  const own = reads.profiles.filter((p) => p.semester === m.semester && p.subjectMain === m.subjectMain);
  return (own.find((p) => p.teil === 1) ?? own[0])?.moduleCode ?? null;
}

/** Does module code `code` have a Teil II profile whose Exam row lies ahead? */
function teilTwoAhead(reads: DialReads, code: string | null): boolean {
  return code !== null && reads.profiles.some((p) => p.teil === 2 && upper(p.moduleCode) === upper(code) && p.examId !== null && (reads.examDay.get(p.examId) ?? -Infinity) > reads.today);
}

/** Study days in (from, to]: how many study days old a lecture of day `from` is on `to` (counted up to `cap` + 1). */
function studyDaysSince(from: number, to: number, isStudy: (day: number) => boolean, cap: number): number {
  let n = 0;
  for (let d = from + 1; d <= to && n <= cap; d++) if (isStudy(d)) n++;
  return n;
}

export interface TeilCandidate {
  /** The Teil I module and its passed exam, whose high units the pulls refresh. */
  teil1: { semester: number; subjectMain: string; examId: string; examDay: number };
  /** The first Teil II lecture on or after the Teil I exam day: its DEPENDS_ON targets narrow the pulls. */
  lectureId: string;
  /** `planTeilPrereqPulls`' startDay: the lecture's day, or yesterday once it is older, so the pulls start from today. */
  startDay: number;
}

/**
 * Module codes due their one Teil I → II pull plan (book §5.4.7): a Teil I profile whose exam passed, a Teil II profile of
 * the same code whose exam lies ahead, the Teil II subject's first lecture on or after the Teil I exam day at most
 * `teilPullDays` study days old, and no `teil_prereq` row in the Teil I module yet (the pulls are planned once; a release
 * clears them). Lectures and profiles come from `reads`; one groupBy checks the earlier plans.
 */
export async function teilPullCandidates(userId: string, reads: DialReads, isStudy: (day: number) => boolean): Promise<TeilCandidate[]> {
  const { today } = reads;
  const examOf = (p: ProfileLite): number | null => (p.examId ? reads.examDay.get(p.examId) ?? null : null);
  const out: TeilCandidate[] = [];
  for (const t1 of reads.profiles) {
    const E1 = examOf(t1);
    if (t1.teil !== 1 || E1 === null || E1 >= today || !t1.examId) continue;
    const t2 = reads.profiles.find((p) => p.teil === 2 && upper(p.moduleCode) === upper(t1.moduleCode) && (examOf(p) ?? -Infinity) > today);
    if (!t2) continue;
    const first = [...reads.lectures.values()].filter((l) => l.semester === t2.semester && l.subjectMain === t2.subjectMain && l.day >= E1)
      .sort((a, b) => a.day - b.day || a.at - b.at || (a.id < b.id ? -1 : 1))[0];
    if (!first || studyDaysSince(first.day, today, isStudy, P.window.teilPullDays) > P.window.teilPullDays) continue;
    out.push({ teil1: { semester: t1.semester, subjectMain: t1.subjectMain, examId: t1.examId, examDay: E1 }, lectureId: first.id, startDay: Math.max(first.day, today - 1) });
  }
  if (!out.length) return out;
  const planned = new Set((await prisma.conceptMemory.groupBy({ by: ["semester", "subjectMain"], where: { userId, pullReason: TEIL_PULL } })).map(moduleKey));
  return out.filter((c) => !planned.has(moduleKey(c.teil1)));
}

/** The concepts the lecture's concepts depend on (standing DEPENDS_ON edges); null while it has none (`planTeilPrereqPulls`). */
export async function dependsOnTargets(userId: string, lectureId: string): Promise<Set<string> | null> {
  const edges = await prisma.conceptEdge.findMany({ where: { userId, type: "DEPENDS_ON", status: { in: STANDING_EDGE }, from: { lectureId } }, select: { toId: true } });
  return edges.length ? new Set(edges.map((e) => e.toId)) : null;
}
