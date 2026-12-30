/**
 * What the team's memory and depth dials read (book §5.4.9; split from `concept-memory-store.ts`
 * along the size cap): one request's planning context (calendar, exams, profiles, the memory
 * minute load), a graded attempt as the memory and depth events it makes, a unit's final-attempt
 * history, and a stored memory row as the dial's state. Reads only: the date writers are
 * `concept-memory-store.ts` (live signals) and `concept-memory-replay.ts` (revisions).
 */
// SECTIONS (grep "^// §"): §1 planning · §2 attempts as events · §3 histories · §4 the stored row
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { TERM_WS2026, isStudyDay, parseCalendar, type StudyCalendar } from "@/lib/concepts/concept-calendar";
import { berlinDateOfDay, berlinDayNumber, studyDayNumber } from "@/lib/concepts/concept-days";
import { coreEventFromDeep, type DeepResult, type DepthState } from "@/lib/concepts/concept-depth";
import type { Tier } from "@/lib/concepts/concept-facts";
import type { ClimbContext, Confidence, DepthForm, DepthRoute, ErrorRoute, ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { AttemptSignal, ItemTargets, MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { effectiveConfidence, tierClassOf, type ItemForm, type MemoryState, type ReviewEvent, type ReviewSource } from "@/lib/concepts/concept-memory";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import { examPhase, hasSuccessor, targetFor, unitExamFor, type ModuleExam, type WindowExam } from "@/lib/concepts/concept-window";
import type { ExamPhase } from "@/lib/concepts/study-views";

const P = CONCEPT_POLICY;
export const dayOf = (d: Date | null | undefined): number | null => (d ? berlinDayNumber(d) : null);
export const dateOf = (n: number | null): Date | null => (n === null ? null : berlinDateOfDay(n));
/** Minutes a due unit weighs in load levelling: its production form's prior. */
const UNIT_MINUTES: Record<MemoryUnitKind, number> = { fact: P.minutesPrior.forward, set: P.minutesPrior.set, core: P.minutesPrior.core, procedure: P.minutesPrior.stage_2 };
/** Deep families: the core event comes from RECALL and the depth dial reads the grade. */
export const DEEP_FAMILIES: ReadonlySet<ItemFamily> = new Set<ItemFamily>(["deep", "chain"]);
const ITEM_FORMS: ReadonlySet<string> = new Set<ItemForm>(["reverse", "forward", "set", "closed", "statement", "discrimination", "core", "cold", "stage_item", "deep"]);
const FAMILY_FORM: Partial<Record<ItemFamily, ItemForm>> = {
  reverse_cue: "reverse", forward_cue: "forward", set_recall: "set", single_choice: "closed", statement: "statement", deep: "deep", chain: "deep",
  integration: "deep", procedure: "stage_item", case_choice: "closed",
};

export interface UnitRef { kind: MemoryUnitKind; id: string }

// §1 planning

/** The memory minute load per day (one groupBy on nextReviewDate × unitKind), kept current. */
export interface MinuteLoad { at(day: number): number; move(from: number | null, to: number | null, kind: MemoryUnitKind): void }
/** A module's exams (profiles' Exam rows; an Exam row no profile links is the whole module). */
export interface DialModule { exams: ModuleExam[]; successorOf(examId: string): boolean }
/** One request's planning context (mirrors `concept-schedule.ts › planningFor`): read once, cached. */
export interface DialPlanning {
  today: number;
  study(): Promise<{ calendar: StudyCalendar; examDays: ReadonlySet<number>; isStudy: (day: number) => boolean }>;
  module(semester: number, subjectMain: string): Promise<DialModule>;
  lectureDay(lectureId: string): Promise<number | null>;
  load(): Promise<MinuteLoad>;
}

export function dialPlanningFor(userId: string, now: Date): DialPlanning {
  const today = studyDayNumber(now);
  const base = Promise.all([
    prisma.exam.findMany({ where: { userId }, select: { id: true, semester: true, subjectMain: true, date: true } }),
    prisma.conceptModuleProfile.findMany({ where: { userId }, select: { semester: true, subjectMain: true, moduleCode: true, teil: true, examId: true, teilScope: true, successorCode: true } }),
    prisma.appConfig.findUnique({ where: { userId }, select: { conceptCalendar: true } }),
  ]);
  let study: ReturnType<DialPlanning["study"]> | null = null;
  let load: Promise<MinuteLoad> | null = null;
  const modules = new Map<string, Promise<DialModule>>();
  const lectures = new Map<string, Promise<number | null>>();
  return {
    today,
    study: () => (study ??= base.then(([exams, , cfg]) => {
      const examDays = new Set(exams.map((e) => berlinDayNumber(e.date)));
      const calendar = parseCalendar(cfg?.conceptCalendar ?? null, TERM_WS2026, [...examDays], { ...P.calendar, intakeCap: P.planner.intakeCap });
      const memo = new Map<number, boolean>();
      const isStudy = (d: number) => { let v = memo.get(d); if (v === undefined) memo.set(d, (v = isStudyDay(d, calendar, examDays))); return v; };
      return { calendar, examDays, isStudy };
    })),
    module: (semester, subjectMain) => {
      const key = `${semester}|${subjectMain}`;
      let hit = modules.get(key);
      if (!hit) modules.set(key, (hit = base.then(([exams, profiles]) => moduleOf(semester, subjectMain, exams, profiles))));
      return hit;
    },
    lectureDay: (lectureId) => {
      let hit = lectures.get(lectureId);
      if (!hit) {
        hit = prisma.conceptLecture.findFirst({ where: { id: lectureId, userId }, select: { createdAt: true } }).then((l) => (l ? studyDayNumber(l.createdAt) : null));
        lectures.set(lectureId, hit);
      }
      return hit;
    },
    load: () => (load ??= prisma.conceptMemory.groupBy({
      by: ["nextReviewDate", "unitKind"], where: { userId, muted: false, nextReviewDate: { gte: berlinDateOfDay(today) } }, _count: { _all: true },
    }).then((rows) => {
      const map = new Map<number, number>();
      const add = (day: number | null, minutes: number) => { if (day !== null) map.set(day, Math.max(0, (map.get(day) ?? 0) + minutes)); };
      for (const g of rows) add(dayOf(g.nextReviewDate), g._count._all * UNIT_MINUTES[g.unitKind as MemoryUnitKind]);
      return { at: (d: number) => map.get(d) ?? 0, move: (from, to, kind) => { add(from, -UNIT_MINUTES[kind]); add(to, UNIT_MINUTES[kind]); } };
    })),
  };
}

type ExamRowLite = { id: string; semester: number; subjectMain: string; date: Date };
type ProfileRowLite = { semester: number; subjectMain: string; moduleCode: string; teil: number; examId: string | null; teilScope: string; successorCode: string | null };
const teilOf = (n: number): 0 | 1 | 2 => (n === 1 || n === 2 ? n : 0);

function moduleOf(semester: number, subjectMain: string, exams: ExamRowLite[], profiles: ProfileRowLite[]): DialModule {
  const byId = new Map(exams.map((e) => [e.id, e]));
  const linked = new Set(profiles.map((p) => p.examId).filter((x): x is string => !!x));
  const own = profiles.filter((p) => p.semester === semester && p.subjectMain === subjectMain);
  const out: ModuleExam[] = [];
  for (const p of own) {
    const e = p.examId ? byId.get(p.examId) : undefined;
    if (e) out.push({ examId: e.id, day: berlinDayNumber(e.date), teil: teilOf(p.teil), teilScope: p.teilScope === "cumulative" ? "cumulative" : "own" });
  }
  for (const e of exams) {
    if (e.semester === semester && e.subjectMain === subjectMain && !linked.has(e.id)) out.push({ examId: e.id, day: berlinDayNumber(e.date), teil: 0, teilScope: "own" });
  }
  const all = profiles.map((p) => ({ moduleCode: p.moduleCode, semester: p.semester, teil: teilOf(p.teil) }));
  return {
    exams: out,
    successorOf: (examId) => own.some((p) => p.examId === examId && hasSuccessor({ ...p, teil: teilOf(p.teil) }, all)),
  };
}

/** Does exam `e` cover a lecture held on `lectureDay`? (the rule of `concept-window.ts › unitExamFor`, past exams too) */
export function covers(e: ModuleExam, lectureDay: number, exams: readonly ModuleExam[]): boolean {
  if (e.teil === 0) return true;
  if (e.teil === 1) return lectureDay < e.day;
  const teil1 = exams.filter((x) => x.teil === 1 && x.day < e.day).reduce<number | null>((m, x) => (m === null ? x.day : Math.max(m, x.day)), null);
  return e.teilScope === "cumulative" || teil1 === null || lectureDay >= teil1;
}

export interface UnitDay { exam: WindowExam | null; phase: ExamPhase; target: number }

/** A unit's exam, phase and recall target on `day` (targets are read on the decision day). */
function unitDayOf(mod: DialModule, lectureDay: number, kind: MemoryUnitKind, tier: Tier, day: number): UnitDay {
  const covering = mod.exams.filter((e) => covers(e, lectureDay, mod.exams));
  const phase = examPhase({ examDays: covering.map((e) => e.day) }, day);
  const exam = unitExamFor(lectureDay, mod.exams, day);
  const ref = exam ?? covering.filter((e) => e.day < day).sort((a, b) => b.day - a.day)[0] ?? null;
  return { exam, phase, target: targetFor(tierClassOf(kind, tier), phase, ref ? mod.successorOf(ref.examId) : false, P.memory) };
}

// §2 attempts as events

/** One final attempt, normalised from a signal or a stored row. */
export interface AttemptFacts {
  attemptId: string; day: number; at: Date | null; rundeId: string | null; family: ItemFamily; form: string | null; depth: number | null;
  outcome: "correct" | "partial" | "wrong" | null; pass: boolean | null; recall: 0 | 1 | 2 | null; masteryShown: number | null;
  confidence: Confidence | null; guessFlag: boolean; gaveUp: boolean; context: ClimbContext; mock: boolean;
  grader: "code" | "micro" | "deep" | "override"; closed: boolean; sessionCorrect: number;
  audit: AttemptSignal["audit"]; void: boolean; errorRoute: ErrorRoute | null; partnerId: string | null;
}

const validDate = (s: string | null | undefined): Date | null => { const d = s ? new Date(s) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };
const deepish = (f: ItemFamily) => DEEP_FAMILIES.has(f) || f === "integration";

export function factsOfSignal(s: AttemptSignal): AttemptFacts {
  return {
    attemptId: s.attemptId, day: s.studyDay, at: validDate(s.at), rundeId: null, family: s.family, form: s.form || null, depth: s.depth,
    outcome: s.outcome, pass: s.pass, recall: s.recall, masteryShown: s.masteryShown, confidence: s.confidence, guessFlag: s.guessFlag, gaveUp: s.gaveUp,
    context: s.climbContext, mock: s.climbContext === "mock" || s.mockId !== null,
    grader: s.climbContext === "override" ? "override" : s.codeGraded ? "code" : deepish(s.family) ? "deep" : "micro",
    closed: s.closed, sessionCorrect: s.sessionCorrect, audit: s.audit, void: s.void || s.audit === "disputed",
    errorRoute: s.errorRoute, partnerId: s.confusedWithConceptId,
  };
}

/** The attempt's route: a route form, or the concept's open route when the item was served on it. */
function routeOf(s: DepthState, form: string | null, itemDepth: number): DepthRoute | null {
  if (form === "worked_contrast" || form === "methods_lens") return form;
  if (s.route === "contrast_pair" && form === "contrast") return "contrast_pair";
  if (s.route === "stepdown" && itemDepth < s.depth) return "stepdown";
  return null;
}

/** A deep signal as the depth dial reads it, against the concept's current depth state. */
export function deepResultOf(signal: AttemptSignal): (s: DepthState) => DeepResult {
  return deepResultOfFacts(factsOfSignal(signal));
}

export function deepResultOfFacts(f: AttemptFacts): (s: DepthState) => DeepResult {
  return (s) => {
    const itemDepth = f.depth ?? Math.max(1, s.depth);
    return {
      itemDepth, form: (f.form ?? "explain") as DepthForm, route: routeOf(s, f.form, itemDepth), nonPromoting: f.context === "refresh",
      context: f.context, pass: f.pass === true, recall: f.recall ?? 0, masteryShown: f.masteryShown ?? 0, confidence: f.confidence ?? "unsure",
      audit: f.audit === "pending" ? "none" : f.audit, void: f.void, errorRoute: f.errorRoute, partnerId: f.partnerId,
    };
  };
}

export const EMPTY_DEPTH: DepthState = { depth: 0, passes: 0, lastPassDay: null, lastDeepDay: null, route: null, routePartnerId: null, routeDay: null, lastForm: null };

function sourceOf(f: AttemptFacts): ReviewSource {
  if (f.mock) return "mock";
  if (f.grader === "code" || f.grader === "override") return f.closed ? "code_closed" : "code_recall";
  return f.grader;
}

/** The families of a fact's quick cards (a reverse or forward cue, a study brief, a core recall). */
const CUE_FAMILIES: ReadonlySet<string> = new Set(["reverse_cue", "forward_cue"]);
/**
 * [P9h2, call 1] The Kern cores a fact's card stands in for: the `targets.cores` of a reverse or forward cue that is no
 * core recall (form ≠ core) — only core items carried cores before (`team-item-drafts.ts › unitDraft`).
 * `src/lib/team/team-item-standin.ts › bookCoreStandIn` adds a Kern there when its core item died and the card, live
 * and unanswered, asks one of its core facts: run 7's ART core cues both retired (R23, R31) while L41, a forward on
 * „Antiretrovirale Therapie ist immer Kombinationen“, was live. Such a card serves the core row (`concept-items-store.ts ›
 * unitKeysOf`, the selector's `stand_in`), and every answer to it moves the core row beside its own (`unitRefsOf`).
 */
export function standInCoresOf(item: { family: string; form: string | null; targets: ItemTargets | string | null }): string[] {
  if (!CUE_FAMILIES.has(item.family) || item.form === "core") return [];
  return [...new Set((typeof item.targets === "object" && item.targets ? item.targets : targetsOf(item.targets)).cores)];
}

/** Does an item of this family ask ONE member of the set it books on [P9c]? A cue or closed item of
 *  a member without a memory row of its own targets its set (`team-items-reads.ts › bookingOf`: a
 *  weak member's reverse cue); only a list recall asks the set itself. */
export const asksMemberOf = (family: string, kind: MemoryUnitKind | null | undefined): boolean => kind === "set" && family !== "set_recall";

/** The memory event of one attempt on one unit (a deep attempt: exactly one core event). A member's
 *  item on its set's row (`asksMemberOf`) is an in-Runde exposure [P9c]: `in_session`, counting no
 *  intake answer — it never introduces, grows or lapses the set (one member is not the list). [P9h2, call 1] A cue's
 *  answer on a core row (a core recall, or a card standing in for it, `standInCoresOf`: run 7's L41 for ART) is a core
 *  review: form `core`, so the depth dial's `coreDueQuickLast` reads it as the core's quick turn. */
export function memoryEvent(f: AttemptFacts, kind: MemoryUnitKind, examDay: number | null): ReviewEvent {
  if (deepish(f.family) && kind === "core") return { ...coreEventFromDeep(deepResultOfFacts(f)(EMPTY_DEPTH), f.day), examDay };
  const correct = f.family === "procedure" ? f.outcome === "correct" || f.pass === true
    : DEEP_FAMILIES.has(f.family) ? (f.recall ?? 0) >= 1 : f.outcome === "correct" && !f.gaveUp;
  const tapped = deepish(f.family) || (f.family === "procedure" && f.confidence !== null);
  const form = kind === "core" && CUE_FAMILIES.has(f.family) ? "core" : f.form && ITEM_FORMS.has(f.form) ? (f.form as ItemForm) : FAMILY_FORM[f.family] ?? null;
  const member = asksMemberOf(f.family, kind);
  return {
    day: f.day, correct, confidence: effectiveConfidence({ deep: tapped, tapped: f.confidence, guessFlag: f.guessFlag, recall: f.recall ?? undefined }),
    source: sourceOf(f), closed: f.closed, sessionCorrect: member ? 0 : f.sessionCorrect, context: member ? "in_session" : f.context, recall: f.recall ?? undefined, form, examDay,
  };
}

/** The item's targets JSON, tolerant (a broken value targets nothing). */
export function targetsOf(json: string | null | undefined): ItemTargets {
  let raw: Record<string, unknown> = {};
  try { const v = json ? JSON.parse(json) : null; if (v && typeof v === "object" && !Array.isArray(v)) raw = v as Record<string, unknown>; } catch { /* nothing targeted */ }
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string" && s.length > 0) : []);
  const p = raw.primary as { kind?: unknown; id?: unknown } | null | undefined;
  const primary = p && typeof p.id === "string" && ["fact", "set", "core", "procedure"].includes(String(p.kind)) ? { kind: p.kind as MemoryUnitKind, id: p.id } : null;
  return { facts: ids(raw.facts), sets: ids(raw.sets), cores: ids(raw.cores), procedures: ids(raw.procedures), edges: ids(raw.edges), primary };
}

/** The memory units an attempt on an item schedules (AttemptSignal.unitRefs): the primary unit (a
 *  rowless member's cue or closed item its set's row, where `memoryEvent` books it as an in-Runde
 *  exposure, P9c); an integration item one core event per linked Kern; a deep item without a
 *  primary its core. [P9h2, call 1] A cue whose primary is no core also schedules the cores it stands in for
 *  (`standInCoresOf`), after its primary: the readers of `[0]` and of the primary still see its fact, and one answer
 *  moves both rows (run 7's L41: F1's fact row and ART's core row). */
export function unitRefsOf(family: ItemFamily, t: ItemTargets): UnitRef[] {
  if (family === "integration") return [...new Set(t.cores)].map((id) => ({ kind: "core", id }));
  if (t.primary && t.primary.kind !== "core" && CUE_FAMILIES.has(family)) return [t.primary, ...[...new Set(t.cores)].map((id): UnitRef => ({ kind: "core", id }))];
  if (t.primary) return [t.primary];
  if (DEEP_FAMILIES.has(family) && t.cores.length) return [{ kind: "core", id: t.cores[0] }];
  if (family === "procedure" && t.procedures.length) return [{ kind: "procedure", id: t.procedures[0] }];
  return [];
}

// §3 histories

/**
 * A unit's final attempts in order, as the live signals saw them: every signalled, graded
 * attempt of an item that schedules the unit (`unitRefsOf`), disputed audits left out, the
 * `revised` attempt replaced by its new version (dropped when void). sessionCorrect is
 * recounted per Runde, so a voided first recall no longer counts toward an intake; a member's item
 * on its set's row never counts toward the set's (`asksMemberOf`, P9c review). An answer signalled
 * after one of a later study day had moved the row is left out: live it was `stale`
 * (`concept-memory-store.ts › reviewUnit`), so a replay never lapses on it either.
 */
export async function attemptHistory(userId: string, ref: UnitRef, revised: AttemptFacts | null): Promise<AttemptFacts[]> {
  const items = (await prisma.conceptItem.findMany({ where: { userId, targets: { contains: ref.id } }, select: { id: true, family: true, form: true, depth: true, targets: true } }))
    .filter((i) => unitRefsOf(i.family as ItemFamily, targetsOf(i.targets)).some((u) => u.kind === ref.kind && u.id === ref.id));
  if (!items.length) return [];
  const byId = new Map(items.map((i) => [i.id, i]));
  const rows = await prisma.conceptAttempt.findMany({
    where: { userId, itemId: { in: [...byId.keys()] }, OR: [{ status: "graded", signalSentAt: { not: null } }, ...(revised ? [{ id: revised.attemptId }] : [])] },
    orderBy: [{ submittedAt: "asc" }, { id: "asc" }],
  });
  const out: AttemptFacts[] = [];
  const counts = new Map<string, number>();
  const sentAt = new Map<string, number>();
  for (const a of rows) {
    const it = byId.get(a.itemId);
    if (!it) continue;
    let f: AttemptFacts;
    if (revised && a.id === revised.attemptId) f = { ...revised, rundeId: a.rundeId, at: a.submittedAt };
    else {
      if (a.audit === "disputed") continue;
      const verdict = a.verdict;
      const conf = (["guess", "unsure", "sure"] as const).find((x) => x === a.confidence) ?? null;
      const family = it.family as ItemFamily;
      f = {
        attemptId: a.id, day: a.studyDay, at: a.submittedAt, rundeId: a.rundeId, family, form: it.form, depth: it.depth,
        outcome: verdict === "correct" || verdict === "partial" || verdict === "wrong" ? verdict : null, pass: verdict === "pass" ? true : verdict === "fail" ? false : null,
        recall: a.recall === 0 || a.recall === 1 || a.recall === 2 ? a.recall : null, masteryShown: a.mastery, confidence: conf, guessFlag: a.guessFlag,
        gaveUp: a.gaveUp, context: a.climbContext as ClimbContext, mock: a.mode === "mock" || a.climbContext === "mock",
        grader: (["code", "micro", "deep", "override"] as const).find((g) => g === a.grader) ?? "code", closed: isClosedFamily(family),
        sessionCorrect: 0, audit: a.audit as AttemptSignal["audit"], void: false, errorRoute: (a.errorRoute as ErrorRoute | null) ?? null, partnerId: a.confusedWith,
      };
    }
    if (f.void) continue;
    sentAt.set(f.attemptId, a.signalSentAt?.getTime() ?? Infinity);
    const key = f.rundeId ?? f.attemptId;
    const recall = f.outcome === "correct" && !f.gaveUp && !f.closed && !asksMemberOf(f.family, ref.kind);   // a member's cue: no recall of its set (P9c review)
    const n = (counts.get(key) ?? 0) + (recall ? 1 : 0);
    counts.set(key, n);
    out.push(deepish(f.family) ? f : { ...f, sessionCorrect: n });
  }
  // an in-Runde exposure (`in_session`, a member's cue) never moves a reviewed row, so it makes no answer stale
  const moving = out.filter((g) => g.context !== "in_session" && !asksMemberOf(g.family, ref.kind));
  const sent = (x: AttemptFacts) => sentAt.get(x.attemptId) ?? Infinity;
  return out.filter((f) => !moving.some((g) => g.day > f.day && sent(g) < sent(f)));
}

/** Families answered by choosing, not producing (ReviewEvent.closed; AttemptSignal.closed must agree): a single choice on a
 *  fact, and [owner, 2026-11-24] a ticked case on a Kern's core (`case_choice`: one closed event of the core, growth capped at
 *  `memory.closedCap`, its form `closed`, so the next turn is a typed core recall again). */
export function isClosedFamily(family: ItemFamily): boolean {
  return family === "single_choice" || family === "case_choice";
}

/** The memory events of a unit's history (the replay's input). */
export async function unitEvents(userId: string, ref: UnitRef, revised: AttemptSignal | null = null): Promise<ReviewEvent[]> {
  return (await attemptHistory(userId, ref, revised ? factsOfSignal(revised) : null)).map((f) => memoryEvent(f, ref.kind, null));
}

// §4 the stored row

const MEMORY_SELECT = {
  id: true, conceptId: true, lectureId: true, semester: true, subjectMain: true, unitKind: true, unitId: true, tier: true, phase: true,
  stability: true, reps: true, lapses: true, stage: true, sweepOnly: true, lastReviewAt: true, lastConfidence: true, lastForm: true,
  lastCorrect: true, ladderDueDate: true, nextReviewDate: true, examId: true, windowDay: true, windowDoneAt: true, pullDay: true,
  pullDoneAt: true, ruleVersion: true, pairKey: true, version: true,
} as const;
export type MemoryRow = Prisma.ConceptMemoryGetPayload<{ select: typeof MEMORY_SELECT }>;

export const findUnit = (userId: string, ref: UnitRef) => prisma.conceptMemory.findFirst({ where: { userId, unitKind: ref.kind, unitId: ref.id }, select: MEMORY_SELECT });
export const tierOf = (t: string): Tier => (t === "T1" || t === "T3" ? t : "T2");
/** The focus markers plan-time readers treat alike (`ConceptMemory.focus`, `concept-focus-plan.ts › FocusMarker`): `fg` marked a
 *  spaced row, `up` lifted a born-sweep one, `add` created one — a spaced T3 row is read by this flag, never by its tier. */
export const FOREGROUND_MARKERS = ["fg", "up", "add"] as const;
/** A spaced fact or set row in the foreground of his attached Kontrollfragen or seminar: the plan's `focus` flag, the exam
 *  window's eligibility and rank, a mock's T1, the chronic-debt shield. */
export const isForegroundRow = (r: { unitKind: string; focus: string; sweepOnly: boolean }): boolean =>
  !r.sweepOnly && (r.unitKind === "fact" || r.unitKind === "set") && (FOREGROUND_MARKERS as readonly string[]).includes(r.focus);

export function stateOf(r: MemoryRow): MemoryState {
  const phase = (["new", "learning", "review", "relearn"] as const).find((x) => x === r.phase) ?? "new";
  const conf = (["guess", "unsure", "sure"] as const).find((x) => x === r.lastConfidence) ?? null;
  return {
    kind: r.unitKind as MemoryUnitKind, tier: tierOf(r.tier), phase, stability: r.stability, reps: r.reps, lapses: r.lapses,
    lastReviewDay: r.lastReviewAt ? studyDayNumber(r.lastReviewAt) : null, lastConfidence: conf,
    lastForm: r.lastForm && ITEM_FORMS.has(r.lastForm) ? (r.lastForm as ItemForm) : null, lastCorrect: r.lastCorrect,
    ladderDay: dayOf(r.ladderDueDate), sweepOnly: r.sweepOnly, ruleVersion: r.ruleVersion,
  };
}

export async function unitDay(planning: DialPlanning, r: MemoryRow, day: number): Promise<UnitDay & { mod: DialModule }> {
  const mod = await planning.module(r.semester, r.subjectMain);
  return { mod, ...unitDayOf(mod, (await planning.lectureDay(r.lectureId)) ?? day, r.unitKind as MemoryUnitKind, tierOf(r.tier), day) };
}
