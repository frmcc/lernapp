/**
 * What is due on a study day, as the minute planner's candidates (book §5.4.9; split from
 * `concept-plan-queries.ts` along the size cap): `planInputFor` turns what `concept-plan-load.ts ›
 * loadPlanData` read into `concept-minutes.ts › PlanInput`, each slot with the item it is served
 * with (`concept-item-select.ts › selectItemForUnit`) or what must be written. No query and no
 * write: the forecast runs it once per day of its horizon.
 *
 * The rules port the semester simulation's (`scripts/concept-semester-sim.ts › candidates`): a
 * Kern core on the depth dial (`deepDue`: deep, route, maintenance, exam-window or cold recall),
 * sweep-only units in their sweep window, intake and relearn, due reviews and window refreshes,
 * procedure stages, today's mock, live integration items on a Saturday (a long answer any day) up to
 * their `expiresDay` [P15: kept for the next Saturday once, then retired; a forecast's later days too] — [P16 VIS16-1]
 * not on today's plan while one of today's open Runden queues it (`PlanData.heldItems`: it has no unit `held` could
 * name); a forecast's later day still plans it, as for a unit.
 * [P11] An adopted ladder core (`PlanKern.adopted`) is served on its own due day as one deep item: the twin
 * of his open ladder question, else — without a teachable fact (`legacy`) — a non-promoting deep item at its depth;
 * [P11 review r2 COR-02] one whose facts give its core item nothing to ask (`coreless`) gets that item where the team
 * dial would ask a quick core recall. [P14 review r2 SEC-R2-03] One stage of an Übungsblatt sub-task group a day
 * (`heldToday`); a procedure unit whose live items are all held waits.
 * [owner, 2026-11-24] „Fall zum Ankreuzen“: a Kern's NON-promoting deep turn — its maintenance at the target, or an exam-window
 * review served at a depth; never a climb, a route or a cold recall — is planned as its ticked case twin instead on the
 * module's practice closed share (`ticksCase`): a quick item of the core, form `closed`, breadth lane, the `closed` minutes.
 * With `format.caseTicks` off, without a servable twin or with a closed share of 0 the candidates are as before, byte for byte.
 * [owner, 2026-12-29] „Klausur-Sprint“ (`D.scope.only` a sprint, `concept-sprint.ts`): the same candidates of the one module,
 * with the sprint's depth policy (`PlanData.depth`), and beside them what is due within `sprint.aheadDays` as a quick repeat
 * or an early intake; today a Kern whose deep question is still to be written is asked its core instead, when that is due.
 */
// SECTIONS (grep "^// §"): §1 helpers · §2 candidates · §3 the planner's input
import { TERM_WS2026, budgetFor, dayOfIso, weekdayOf } from "@/lib/concepts/concept-calendar";
import { deepDue, depthOrderKey, depthPhaseOf, remainingPasses, type DepthPhase, type DepthState } from "@/lib/concepts/concept-depth";
import { KIND_DEPTH_FORMS, type Depth, type DepthForm, type ItemFamily } from "@/lib/concepts/concept-item-contract";
import type { MemoryUnitKind } from "@/lib/concepts/concept-item-types";
import { caseTwinFor, openTwinOf, selectItemForUnit, type AuthoringNeed, type BankItem, type FormRequest } from "@/lib/concepts/concept-item-select";
import { isMemoryLeech, pickForm, predictedRecall, stableFraction, tierClassOf, type ItemForm, type ReviewSource } from "@/lib/concepts/concept-memory";
import { covers, dayOf, isForegroundRow, stateOf, tierOf, type DialModule } from "@/lib/concepts/concept-memory-events";
import { estimateMinutes, expectedMinutes, minutesKeyOf, type PlanInput, type PlanItem, type PlanItemKind } from "@/lib/concepts/concept-minutes";
import { DEEP_FAMILIES, PROCEDURE_STAGES, formOfItem, moduleKeyOf, planJson, unitKeyOf, type PlanData, type PlanKern } from "@/lib/concepts/concept-plan-load";
import { CONCEPT_POLICY } from "@/lib/concepts/concept-policy";
import type { ExamFormat, ModuleProfile } from "@/lib/concepts/concept-profile";
import { pairKeyOf } from "@/lib/concepts/concept-rounds";
import { sprintOf } from "@/lib/concepts/concept-project-scope";
import { criterionFor } from "@/lib/concepts/concept-session";
import { examPhase, examShareDraw, formMix, targetFor, unitExamFor } from "@/lib/concepts/concept-window";

const P = CONCEPT_POLICY;
const LECTURE_END = dayOfIso(TERM_WS2026.lectureEnd);
/** Sweeps ask these fact types term-first, every other fact as a single choice (the sim's rule). */
const REVERSE_SWEEP: ReadonlySet<string> = new Set(["attribution", "number", "classification", "sequence"]);
const LAST_FAMILY: Partial<Record<ItemForm, ItemFamily>> = { reverse: "reverse_cue", forward: "forward_cue", core: "forward_cue", cold: "forward_cue", set: "set_recall", closed: "single_choice", statement: "statement", deep: "deep" };
/** [P11] Depth phases in which an adopted ladder core is served nothing (`deepDue` serves no deep item there either). */
const NO_LADDER_DAY: ReadonlySet<DepthPhase> = new Set<DepthPhase>(["dormant", "eve"]);
const asDepth = (n: number): Depth => Math.min(4, Math.max(1, Math.round(n))) as Depth;

/** One slot of the day: the candidate, the item it is served with (null while one is written),
 *  what must be written for it, the correct recalls its unit needs in the Runde and — for a
 *  procedure — its stage (1 otherwise). */
export interface PlanSlot { item: PlanItem; itemId: string | null; need: AuthoringNeed | null; criterion: number; stage: number }
/** The planner's input with its slots by PlanItem key; `taken` = keys of today's started Runden. */
export interface PlanBuild { input: PlanInput; slots: Map<string, PlanSlot>; taken: Set<string> }
/** The forecast's memory of earlier simulated days: slots planned (done), a Kern's last deep day. */
export interface PlanSim { done: Set<string>; deep: Map<string, number> }

// §1 helpers

/** Study days in (a, b]. */
export function studyDaysIn(D: PlanData, a: number, b: number): number {
  let n = 0;
  for (let d = a + 1; d <= b; d++) if (D.isStudy(d)) n++;
  return n;
}
function profileOf(D: PlanData, m: { semester: number; subjectMain: string }, examId: string | null): ModuleProfile | null {
  const own = D.profiles.filter((p) => p.semester === m.semester && p.subjectMain === m.subjectMain);
  const p = own.find((x) => x.examId === examId) ?? own.find((x) => x.teil === 0) ?? own[0];
  return p ? { id: null, semester: p.semester, subjectMain: p.subjectMain, moduleCode: p.moduleCode, teil: 0, examId: p.examId, formatMix: planJson<Partial<Record<ExamFormat, number>>>(p.formatMix, {}),
    durationMin: null, aids: [], literature: { slides: true, chapters: [] }, teilScope: "own", software: null, successorCode: null, hasAltklausur: false, source: null, note: "",
    confirmedAt: p.confirmedAt?.toISOString() ?? null } : null;
}

// §2 candidates

/**
 * [P14 review r2 SEC-R2-03] A procedure bank as the day's plan may serve it: a sub-task group (`BankItem.subTask`) another unit's
 * slot took that day (`taken`), or one served today in another unit's item (`groupLastDay`; the unit's own serve today — a
 * relearn — keeps its group), is held like an open mock's group (`heldOpen`): one stage of a group a day, so no full item asks
 * what its worked item showed earlier that day, in the same Runde or an earlier one.
 */
function heldToday(bank: readonly BankItem[], taken: ReadonlySet<string>, day: number): readonly BankItem[] {
  const group = (i: BankItem) => i.subTask ?? i.id;
  const own = new Set(bank.filter((i) => i.lastServedDay === day).map(group));
  const elsewhere = new Set(bank.filter((i) => i.groupLastDay === day && !own.has(group(i))).map(group));
  return bank.map((i) => (i.family === "procedure" && !i.heldOpen && (taken.has(group(i)) || elsewhere.has(group(i))) ? { ...i, heldOpen: true as const } : i));
}

/** A unit's exam, phase and target on `day` (concept-memory-events.ts › unitDay without its query per lecture). */
function unitCtx(mod: DialModule, lectureDay: number, kind: MemoryUnitKind, tier: ReturnType<typeof tierOf>, day: number) {
  const covering = mod.exams.filter((e) => covers(e, lectureDay, mod.exams));
  const phase = examPhase({ examDays: covering.map((e) => e.day) }, day);
  const exam = unitExamFor(lectureDay, mod.exams, day);
  const ref = exam ?? covering.filter((e) => e.day < day).sort((a, b) => b.day - a.day)[0] ?? null;
  return { exam, phase, target: targetFor(tierClassOf(kind, tier), phase, ref ? mod.successorOf(ref.examId) : false, P.memory) };
}

function planCandidates(D: PlanData, day: number, sim: PlanSim | null, writing: boolean): PlanSlot[] {
  const out: PlanSlot[] = [];
  const today = day === D.today, sprint = sprintOf(D.scope) !== null;
  /** The sub-task groups the day's procedure slots took so far (`heldToday`). */
  const groups = new Set<string>();
  const noModule: DialModule = { exams: [], successorOf: () => false };
  for (const r of D.rows) {
    const key = unitKeyOf(r.unitKind, r.unitId);
    if ((today && D.held.has(key)) || sim?.done.has(key)) continue;
    const reopen = today && D.open.has(key);
    const kindU = r.unitKind as MemoryUnitKind, tier = tierOf(r.tier), state = stateOf(r), lec = D.lectures.get(r.lectureId), fact = D.facts.get(r.unitId);
    const ctx = unitCtx(D.modules.get(moduleKeyOf(r)) ?? noModule, lec?.day ?? day, kindU, tier, day);
    const E = ctx.exam?.day ?? null, nextDay = dayOf(r.nextReviewDate), due = nextDay !== null && nextDay <= day;
    const introduced = state.phase === "review" || state.phase === "relearn", pr = predictedRecall(state, day);
    /** A sprint only: not due yet, but within the days it may take early (a parked row keeps to its sweep days). */
    const early = sprint && !due && !r.sweepOnly && nextDay !== null && nextDay <= day + CONCEPT_POLICY.sprint.aheadDays;
    const K = kindU === "core" ? D.kern.get(r.unitId) : undefined;
    // [P11] an adopted core he muted since plans nothing (read-time: unmuted, it is back)
    if (K?.off) continue;
    const push = (kind: PlanItemKind, form: ItemForm | DepthForm, req: FormRequest, x: Partial<PlanItem> = {}) => {
      const ub = D.banks.get(key), bank = kindU === "procedure" ? heldToday(ub?.bank ?? [], groups, day) : ub?.bank ?? [];
      const sel = selectItemForUnit(ub?.unit ?? { kind: kindU, id: r.unitId, conceptId: r.conceptId, lastFamily: state.lastForm ? LAST_FAMILY[state.lastForm] ?? null : null, weakMembers: [],
        hypercorrection: r.highConfError, productionSuccesses: state.reps, unsuitableForms: [], deepRejections: 0 }, req, bank, { today: day, studyDaysSince: (d) => studyDaysIn(D, d, day) });
      const itemId = "itemId" in sel ? sel.itemId : null, served = bank.find((b) => b.id === itemId);
      if (kindU === "procedure") {
        // its group is the day's; nothing unheld while live items wait for a group or a mock to let go → no slot (it waits)
        if (served) groups.add(served.subTask ?? served.id);
        else if (bank.some((b) => b.family === "procedure" && b.status === "live" && !b.holdout)) return;
      }
      const f = served ? formOfItem(served.family, served.form) : form, depth = x.depth ?? null, dueDay = x.dueDay ?? nextDay ?? day;
      const est = estimateMinutes(minutesKeyOf({ kind, form: f, tier, unitKind: kindU, depth, stage: r.stage || 1 }) ?? "forward", D.measured, P.minutesPrior, P.planner);
      const item: PlanItem = {
        key, kind, lane: kind !== "sweep" && (f === "closed" || f === "statement") ? "format" : "breadth", unitKind: kindU, unitId: r.unitId, conceptId: r.conceptId, lectureId: r.lectureId,
        semester: r.semester, subjectMain: r.subjectMain, moduleCode: r.moduleCode || lec?.moduleCode || r.subjectMain, lectureOrder: lec?.no ?? 0, tier, kern: !!K, pairKey: r.pairKey,
        minutes: expectedMinutes(est, kind, pr, pr), dueDay, predictedRecall: pr, target: ctx.target, examInDays: E !== null && E >= day ? E - day : null, dormant: ctx.phase === "dormant",
        leech: isMemoryLeech(state, P.memory), highConfidenceError: r.highConfError, mandatory: false, form: f, depth, nonPromoting: false, examFormat: false, slack: null,
        intakeDay: kind === "intake" ? dueDay : null, overdueStudyDays: dueDay < day ? studyDaysIn(D, dueDay, day) : 0, hasItem: itemId !== null,
        ...(isForegroundRow(r) ? { focus: true } : {}), ...(sprint && !K && r.conceptId && D.kern.has(r.conceptId) ? { ofKern: true as const } : {}), ...x,
      };
      // [owner, 2026-10-23] the AI grades every typed answer, code only a tapped choice
      const source: ReviewSource = DEEP_FAMILIES.has(served?.family ?? "") ? "deep" : served?.family === "single_choice" || served?.family === "case_choice" ? "code_closed" : "micro";
      out.push({ item, itemId, need: "need" in sel ? sel.need ?? null : null, criterion: criterionFor({ kind: kindU, tier, sweepOnly: r.sweepOnly, phase: state.phase }, source), stage: r.stage || 1 });
    };
    const mix = formMix(profileOf(D, r, ctx.exam?.examId ?? null), ctx.phase, E === null ? null : E - day, P.format);
    const quick = (): ItemForm => pickForm(state, {
      day, unitId: r.unitId, factType: fact?.type ?? null, keySlotWords: fact?.words ?? 1, closedShare: mix.closedShare, closedAvailable: kindU === "fact",
      statementEligible: !!fact?.statement, statementShare: mix.statementShare, productionSuccesses: D.banks.get(key)?.unit.productionSuccesses ?? state.reps,
      unsuitable: (D.banks.get(key)?.unit.unsuitableForms ?? []).map((u) => (u === "sc" ? "closed" : u) as ItemForm), leechConfusion: isMemoryLeech(state, P.memory) && !!r.pairKey,
    });
    const asQuick = (f: ItemForm): FormRequest => ({ kind: "quick", form: f === "cold" ? "core" : f === "stage_item" || f === "deep" ? "forward" : f });
    const windowDue = r.windowDay !== null && r.windowDoneAt === null && (dayOf(r.windowDay) as number) <= day;
    /** [owner, 2026-11-24] „Fall zum Ankreuzen“: is this core's non-promoting deep turn ticked today? Only under a confirmed
     *  profile (never the labelled default), on the closed share's draw (its own salt), not twice in a row, and with a twin
     *  the selector will serve (`caseTwinFor`: live, rested, no hypercorrection). */
    const ticksCase = (): boolean => {
      const ub = D.banks.get(key);
      return P.format.caseTicks && !!ub && !mix.labelledDefault && state.lastForm !== "closed" && stableFraction(r.unitId, day, "case") < mix.closedShare
        && caseTwinFor(ub.unit, ub.bank, { today: day, studyDaysSince: (d) => studyDaysIn(D, d, day) }) !== null;
    };
    /** The depth lane's order key of a Kern deep item (`depthOrderKey`). */
    const slackOf = (k: PlanKern, s: DepthState) => depthOrderKey({ studyDaysLeft: studyDaysIn(D, day, Math.min(E === null ? Infinity : E - P.depth.freezeDays, LECTURE_END + 21)),
      remainingPasses: remainingPasses(s, k.target, D.depth), age: lec?.no ?? 0 }, D.depth);
    // [P11] An adopted ladder core is planned on its due day (or reopened) only, as one deep item: the twin of his open
    // ladder question, else — without a teachable fact (`legacy`: never rebuilt or rebuilt empty, so no quick core
    // recall and no depth-dial cadence) — a non-promoting deep item at its depth. Never as relearn or intake, which the
    // planner makes mandatory (P11 SK-10: a backlog of them must not take the day), never on another day (SK-09: its
    // Stufe seeds would make every core due at once), nothing in the dial's dormant or eve phase, once per forecast. A
    // core with a teachable fact that gets no twin takes the team path below — a `coreless` one this item in place of
    // every quick core recall (P11 review r2 COR-02).
    const ladderDay = !!K?.adopted && (due || reopen) && !sim?.deep.has(r.unitId) && !NO_LADDER_DAY.has(depthPhaseOf(ctx.phase));
    const twin = ladderDay ? openTwinOf(D.banks.get(key)?.bank ?? []) : null;
    /** [P11] An adopted core's ladder-day item: its open twin, else a non-promoting deep item at its depth. */
    const ladderItem = (k: PlanKern) => {
      const depth = asDepth(twin?.depth ?? k.s.depth), nonPromoting = !twin;
      const forms: readonly DepthForm[] = twin ? [(twin.form ?? "explain") as DepthForm] : KIND_DEPTH_FORMS[k.kind][depth] ?? [];
      if (!ladderDay || !forms.length) return;
      push("deep", forms[0], { kind: "deep", depth, forms, partnerId: null, nonPromoting, examFormat: false, ...(twin ? { twinId: twin.id } : {}) },
        { lane: "depth", depth, nonPromoting, slack: slackOf(k, k.s), dueDay: nextDay ?? day, intakeDay: null });
    };
    /** A Kern's quick core recall — [P11 review r2 COR-02] for a core its item cannot ask (`coreless`) the ladder-day item. */
    const coreRecall = (kind: PlanItemKind) => {
      if (K?.coreless) ladderItem(K);
      else push(kind, "core", { kind: "quick", form: "core" });
    };

    if (kindU === "procedure") {
      if (due || early || reopen) push(reopen ? "relearn" : "procedure", "stage_item", { kind: "procedure", stage: PROCEDURE_STAGES[Math.min(3, Math.max(1, r.stage || 1)) - 1] }, { lane: "format" });
    } else if (K && (twin || K.legacy)) {
      ladderItem(K);
    } else if (K && !reopen && (introduced || !P.depth.creditDepthOneByCore)) {
      // the forecast's earlier deep item restarts the gap and counts as the core's review: it
      // consumed the window, cleared a route (assumed passed) and leaves no core recall behind
      const lastDeep = sim?.deep.get(r.unitId);
      const s = lastDeep !== undefined ? { ...K.s, lastDeepDay: lastDeep, route: null, routePartnerId: null, routeDay: null } : K.s;
      const dd = deepDue(s, K.target, { coreInRelearn: state.phase === "relearn", today: day, phase: depthPhaseOf(ctx.phase), studyDaysSince: (d) => studyDaysIn(D, d, day),
        coreDueQuickLast: due && state.lastForm === "core" && lastDeep === undefined, kind: K.kind, windowReview: windowDue && lastDeep === undefined, methodEdge: K.methodEdge }, D.depth);
      if (dd?.kind === "cold" && K.coreless) ladderItem(K);
      // he learns by producing (a climb, a route stay typed); what only maintains may be asked in the exam's format
      else if (dd?.kind === "maintenance" && dd.nonPromoting && ticksCase()) {
        push(windowDue ? "window" : "core_recall", "closed", { kind: "quick", form: "case" }, { lane: "breadth", nonPromoting: true, examFormat: true, dueDay: due ? nextDay ?? day : day });
      } else if (dd) {
        const kind: PlanItemKind = windowDue && dd.kind !== "route" ? "window" : dd.kind === "cold" ? "core_recall" : dd.kind;
        const cold = dd.kind === "cold", first = s.lastDeepDay === null, intakeDay = dayOf(r.ladderDueDate), examFormat = dd.examFormat || mix.examFormatDeep;
        const slack = slackOf(K, s);
        push(kind, cold ? "cold" : dd.forms[0] ?? "explain", cold ? { kind: "quick", form: "core" }
          : { kind: "deep", depth: Math.min(4, Math.max(1, dd.depth)) as Depth, forms: dd.forms, partnerId: dd.partnerId, nonPromoting: dd.nonPromoting, examFormat }, {
          lane: cold ? "breadth" : "depth", depth: cold ? null : dd.depth, nonPromoting: dd.nonPromoting, examFormat, slack: kind === "deep" ? slack : null,
          intakeDay: first ? intakeDay : null, dueDay: first ? intakeDay ?? day : due ? nextDay ?? day : day, pairKey: dd.partnerId ? pairKeyOf(r.unitId, dd.partnerId) : r.pairKey,
        });
        // a sprint's core that is due never waits for its deep question to be written: the core is asked instead
        if (sprint && today && !writing && !cold && (due || early) && out.at(-1)?.item.key === key && out.at(-1)?.itemId === null) { out.pop(); coreRecall("core_recall"); }
      } else if ((due || early) && lastDeep === undefined) coreRecall(state.phase === "relearn" ? "relearn" : "core_recall");
    } else if (state.sweepOnly && !reopen && !(introduced && E !== null && day > E)) {
      if (E !== null && due && day <= E - P.window.t3SweepTo) {
        const f: ItemForm = kindU === "set" ? "set" : fact && REVERSE_SWEEP.has(fact.type) ? "reverse" : "closed";
        push("sweep", f, asQuick(f), { nonPromoting: true });
      }
    } else if (reopen || due || early) {
      const f = kindU === "core" ? "core" : quick();
      const kind: PlanItemKind = reopen || state.phase === "relearn" || state.phase === "learning" ? "relearn" : !introduced ? "intake" : windowDue ? "window" : "review";
      if (K?.coreless) ladderItem(K);
      // [owner, 2026-11-24] a closed form the exam's weight drew is this unit's breadth review, never the format lane's
      else push(kind, f, asQuick(f), { nonPromoting: kind === "window", ...(kindU !== "core" && examShareDraw(f, r.unitId, day, mix) ? { lane: "breadth" as const } : {}) });
    }
  }
  const other = (key: string, kind: PlanItemKind, m: { semester: number; subjectMain: string; moduleCode: string }, x: Partial<PlanItem>): PlanItem => {
    const E = (D.modules.get(moduleKeyOf(m))?.exams ?? []).filter((e) => e.day >= day).sort((a, b) => a.day - b.day)[0]?.day ?? null;
    return {
      key, kind, lane: "format", unitKind: null, unitId: null, conceptId: null, lectureId: m.moduleCode, semester: m.semester, subjectMain: m.subjectMain, moduleCode: m.moduleCode, lectureOrder: 0,
      tier: "T1", kern: false, pairKey: null, minutes: estimateMinutes(kind === "long_answer" ? "long_answer" : "integration", D.measured, P.minutesPrior, P.planner), dueDay: day,
      predictedRecall: 1, target: 1, examInDays: E === null ? null : E - day, dormant: false, leech: false, highConfidenceError: false, mandatory: false, form: "transfer", depth: null,
      nonPromoting: false, examFormat: false, slack: null, intakeDay: null, overdueStudyDays: 0, hasItem: true, ...x,
    };
  };
  for (const it of D.integration) {
    const kind: PlanItemKind = it.form === "long_answer" ? "long_answer" : "integration", key = `integration:${it.id}`;
    // [P16 VIS16-1] queued in an open Runde of today (a paused one too): that Runde's, never a second slot of the day
    if ((kind === "integration" && weekdayOf(day) !== 5) || (it.expiresDay !== null && it.expiresDay < day) || (today && D.heldItems.has(it.id)) || sim?.done.has(key)) continue;
    out.push({ item: other(key, kind, { ...it, moduleCode: it.moduleCode || it.subjectMain }, { conceptId: it.conceptId, lectureId: it.lectureId ?? it.moduleCode }), itemId: it.id, need: null, criterion: 1, stage: 1 });
  }
  // today's mock is mandatory in the format lane; its sitting is the mock store's (P12)
  for (const m of D.mocks) {
    if (!m.plannedDay || dayOf(m.plannedDay) !== day || !["planned", "ready"].includes(m.status)) continue;
    out.push({ item: other(`mock:${m.id}`, "mock", m, { minutes: m.durationMin, mandatory: true, examFormat: true, form: "closed" }), itemId: null, need: null, criterion: 1, stage: 1 });
  }
  return out;
}

// §3 the planner's input

/** `concept-minutes.ts › PlanInput` for `day`: today counts its answered minutes plus what open
 *  Runden still queue as done, its first Runde (none started yet: live items only) and the intake
 *  its Runden hold (queued or answered); a later day starts empty. [owner, 2026-11-30] A project's plan
 *  (`D.scope.only`, `concept-project-scope.ts`) has its own minutes on every day, whatever his calendar says of the
 *  day; a done project has none. A running sprint has no budget: its next step whatever he did today, for a later day (the
 *  night, which writes the questions) `sprint.nightMinutes`. `writing`: today as the refill reads it, which writes
 *  questions too (`concept-sprint-day.ts › sprintLack`) — a due Kern keeps its deep slot, no core asked in its place. */
export function planInputFor(D: PlanData, day: number, sim: PlanSim | null = null, writing = false): PlanBuild {
  const list = planCandidates(D, day, sim, writing);
  const started = day === D.today ? D.runden : [];
  const done = day === D.today ? D.attempts.filter((a) => a.studyDay === day).reduce((s, a) => s + Math.max(0, a.answerMs ?? 0), 0) / 60_000 : 0;
  const reserved = started.reduce((s, r) => s + (D.reserved.get(r.id) ?? []).reduce((t, x) => t + x.minutes, 0), 0);
  const examDayByModule = new Map<string, number>();
  for (const s of list) if (s.item.examInDays !== null) examDayByModule.set(s.item.moduleCode, Math.min(examDayByModule.get(s.item.moduleCode) ?? Infinity, day + s.item.examInDays));
  const only = D.scope.only, S = CONCEPT_POLICY.sprint;
  const budget = only ? ("sprint" in only ? (day === D.today ? S.stepMinutes : S.nightMinutes) : only.active ? only.minutes : 0) : budgetFor(day, D.cal, D.examDays);
  return {
    input: {
      today: day, budget, minutesDone: sprintOf(D.scope) ? 0 : done + reserved, firstRunde: day === D.today && started.length === 0, candidates: list.map((s) => s.item),
      examDayByModule, eveModules: new Set([...examDayByModule].filter(([, E]) => E - day === 1).map(([m]) => m)), policy: P.planner, freezeDays: P.depth.freezeDays,
      // intake its Runden hold: queued in an open one or answered (an ended Runde's unanswered intake is due again)
      introducedToday: started.flatMap((r) => r.items).filter((x) => x.planKind === "intake" && x.unitKind && x.unitId && (D.held.has(unitKeyOf(x.unitKind, x.unitId)) || D.open.has(unitKeyOf(x.unitKind, x.unitId))))
        .reduce((s, x) => s + (x.unitKind === "set" || x.unitKind === "procedure" ? 2 : 1), 0),
    },
    slots: new Map(list.map((s) => [s.item.key, s])), taken: new Set(started.map((r) => r.key)),
  };
}
