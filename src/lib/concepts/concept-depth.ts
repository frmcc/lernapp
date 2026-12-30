/**
 * The depth dial of the Konzept-Lernen team engine (docs/concepts-schedule.md, book §5.4.2–5.4.3):
 * a Kern concept climbs Erklären → Abgrenzen → Fall (→ Transfer) by counted deep passes, and a
 * procedure moves through its three stages (worked → faded → full).
 *
 * Targets: depth 3, depth 4 for the upload's ≤ `concept-policy.ts › fullSlotsOf` "full"
 * Study/Theory/Method Kern (by the minutes per upload [P3d]; `fullPerLecture` 0 without them
 * [P3b]), 0 for a procedure (`concept-item-contract.ts › depthTargetFor`); a target
 * never demotes a depth already reached. With `creditDepthOneByCore` [P3b] the core's intake
 * (or first spaced recall) passes depth 1 (`creditCoreRecall`; voiding that attempt revokes it,
 * `revokeCoreCredit`) and the first deep item asks depth 2. One counted pass climbs below depth 4; climbing into and completing at
 * depth 4 needs two, on two study days (`passesNeeded`); an audited pass ≥ 90 counts as both.
 * Only a spaced attempt at the current depth, outside freeze, eve and dormancy, in a
 * non-remedial form and not disputed counts. A failure routes the next deep item (worked
 * contrast, contrast pair, methods lens, step down); confidence is never an input.
 *
 * Every deep attempt is also exactly one memory event of the concept's core
 * (coreEventFromDeep → `concept-memory.ts › decideMemory`). Pure: integer day numbers, the
 * policy slice `CONCEPT_POLICY.depth` (`.procedure` for stages) passed in.
 */
import type { CardKind } from "@/lib/concepts/concept-facts";
import {
  KIND_DEPTH_FORMS, passesNeeded, type ClimbContext, type Confidence, type Depth, type DepthForm, type DepthRoute, type ErrorRoute,
} from "@/lib/concepts/concept-item-contract";
import type { ReviewEvent } from "@/lib/concepts/concept-memory";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import type { ExamPhase } from "@/lib/concepts/study-views";

/** Forms that remedy and never count for a climb: the step down and the methods lens (a
 *  contrast pair also, above depth 2 — see isRemedial). */
export const REMEDIAL_FORMS: ReadonlySet<string> = new Set<string>(["stepdown", "methods_lens"]);
/** A window review of a core is a cold recall when its last deep item is at most this many
 *  days old (book §5.4.2). */
export const WINDOW_COLD_RECENT_DAYS = 7;

/** The Concept depth columns as day numbers. depth 0 = on the dial, first deep item pending
 *  (read as depth 1). */
export interface DepthState {
  depth: number; passes: number; lastPassDay: number | null; lastDeepDay: number | null;
  route: DepthRoute | null; routePartnerId: string | null; routeDay: number | null; lastForm: DepthForm | null;
}
/** A graded deep attempt as the depth dial reads it. */
export interface DeepResult {
  itemDepth: number; form: DepthForm; route: DepthRoute | null; nonPromoting: boolean; context: ClimbContext; pass: boolean;
  recall: 0 | 1 | 2; masteryShown: number; confidence: Confidence; audit: "confirmed" | "none" | "disputed"; void: boolean;
  errorRoute: ErrorRoute | null; partnerId: string | null;
}
/** The deep item a concept needs today: its depth, the forms to ask in (the last one last), a
 *  contrast partner, and whether it can count. kind "cold" = a cold core recall (no forms). */
export interface DeepDue {
  depth: number; forms: readonly DepthForm[]; partnerId: string | null; nonPromoting: boolean; examFormat: boolean;
  kind: "deep" | "route" | "maintenance" | "cold";
}
export interface DeepDecision { next: DepthState; outcome: "climb" | "pass" | "complete" | "fail" | "not_counted"; discrimination: { partnerId: string } | null }
export type DepthPhase = "term" | "runup" | "window" | "freeze" | "eve" | "dormant";
export interface DeepDueContext {
  coreInRelearn: boolean; today: number; phase: DepthPhase;
  /** Study days in (day, today] (`concept-calendar.ts › studyDaysBetween`). */
  studyDaysSince: (day: number) => number;
  /** The core unit is due today and was last asked as a quick core recall. */
  coreDueQuickLast: boolean;
  kind: CardKind;
  /** The core's exam-window review ([E−10, E−2]) is due today. */
  windowReview?: boolean;
  /** The concept has a USES_METHOD edge (default true). Without one a methods-lens route is
   *  served as a worked contrast (book §5.4.2). */
  methodEdge?: boolean;
}

/** The exam layer's phase as the depth dial reads it: the exam day itself is like the eve. */
export function depthPhaseOf(phase: ExamPhase): DepthPhase {
  return phase === "examDay" ? "eve" : phase;
}

/** Is a deep item in this form (on this route) remedial? A contrast pair counts at depth ≤ 2,
 *  where contrast is the depth's own form; with `methodsLensCounts` the methods lens counts too. */
export function isRemedial(form: DepthForm, route: DepthRoute | null, depth: number, p?: Pick<ConceptPolicy["depth"], "methodsLensCounts">): boolean {
  const rem = (x: string) => REMEDIAL_FORMS.has(x) && !(p?.methodsLensCounts && x === "methods_lens");
  return rem(form) || (route !== null && rem(route)) || (route === "contrast_pair" && depth > 2);
}

function asDepth(n: number): Depth {
  return Math.min(4, Math.max(1, Math.round(n))) as Depth;
}

/** The dial's target: never below a depth already reached, at most 4. */
function targetOf(s: DepthState, target: number): number {
  return Math.min(4, Math.max(target, asDepth(s.depth)));
}

/** Climbs are frozen from E−freezeDays (freeze), on the eve and while dormant; the late-climb
 *  lever lets a Kern below depth 3 still climb to 3 in the freeze. */
function climbAllowed(phase: DepthPhase, depth: number, p: ConceptPolicy["depth"]): boolean {
  if (phase === "eve" || phase === "dormant") return false;
  if (phase === "freeze") return p.lateClimbToThree && depth < 3;
  return true;
}

/** The KIND's forms at a depth, the last asked form moved to the end. */
function formsAt(kind: CardKind, depth: number, lastForm: DepthForm | null): DepthForm[] {
  const forms = KIND_DEPTH_FORMS[kind][asDepth(depth)] ?? [];
  return [...forms.filter((f) => f !== lastForm), ...forms.filter((f) => f === lastForm)];
}

function routeForms(route: DepthRoute, depth: number, kind: CardKind, lastForm: DepthForm | null): DepthForm[] {
  switch (route) {
    case "worked_contrast": return ["worked_contrast"];
    case "methods_lens": return ["methods_lens"];
    case "contrast_pair": return ["contrast"];
    case "stepdown": return formsAt(kind, depth, lastForm);
  }
}

/** Complete: at (or above) the target with the passes it needs there. */
export function depthComplete(s: DepthState, target: number, p: ConceptPolicy["depth"] = CONCEPT_POLICY.depth): boolean {
  if (target < 1) return false;
  const depth = asDepth(s.depth);
  const t = targetOf(s, target);
  return s.depth >= 1 && depth >= t && s.passes >= passesNeeded(depth, t, p);
}

/** The deepest depth shown: the current depth once complete, else the one below it (0 = none). */
export function lastPassedDepth(s: DepthState, target: number, p: ConceptPolicy["depth"] = CONCEPT_POLICY.depth): number {
  if (s.depth < 1) return 0;
  return depthComplete(s, target, p) ? s.depth : s.depth - 1;
}

/** Counted passes a Kern still needs from its current depth to complete at its target. */
export function remainingPasses(s: DepthState, target: number, p: ConceptPolicy["depth"] = CONCEPT_POLICY.depth): number {
  let n = 0;
  for (let depth = Math.max(1, s.depth); depth <= Math.min(4, target); depth++) n += passesNeeded(depth as Depth, Math.min(4, target), p);
  return Math.max(0, n - s.passes);
}

/**
 * The depth lane's order key of a Kern deep item (PlanItem.slack, smaller first) by
 * `depth.laneOrder`: "slack" = study days left to its deadline − minGapStudyDays × remaining
 * passes (least slack first), "fifo" = the lecture's age (older first), "finish" = fewest
 * remaining passes, then the older lecture (finish what is started before starting more).
 */
export function depthOrderKey(x: { studyDaysLeft: number; remainingPasses: number; age: number }, p: ConceptPolicy["depth"]): number {
  if (p.laneOrder === "fifo") return x.age;
  if (p.laneOrder === "finish") return x.remainingPasses * 1e6 + x.age;
  return x.studyDaysLeft - p.minGapStudyDays * x.remainingPasses;
}

/** Not started on the dial: no deep item and no pass yet, at depth 0 (pending) or 1. */
const notStarted = (s: DepthState): boolean => s.lastDeepDay === null && s.passes === 0 && s.depth <= 1;

/**
 * Depth 1 credited by the core (`depth.creditDepthOneByCore`): the first correct spaced recall
 * of an introduced core (a grown memory event, context spaced) passes Erklären, so the Kern's
 * first deep item asks depth 2 after `minGapStudyDays`; the cadence clock starts that day.
 * With `creditAtIntake` the intake Runde's success (`intro`, criterion met in-session) credits
 * already. A Kern already started on the dial (a deep item or a pass), any other event, or the
 * lever off → unchanged; depth 0 and an unasked depth 1 both count as not started.
 */
export function creditCoreRecall(s: DepthState, target: number, ev: { day: number; grew: boolean; context: ClimbContext; intro?: boolean }, p: ConceptPolicy["depth"]): DepthState {
  const credits = (ev.grew && ev.context === "spaced") || (p.creditAtIntake && ev.intro === true);
  if (!p.creditDepthOneByCore || target < 1 || !notStarted(s) || !credits) return s;
  const need = passesNeeded(1, Math.min(4, target), p);
  const top = target > 1 ? { depth: 2, passes: 0 } : { depth: 1, passes: need };
  return { ...s, ...top, lastPassDay: ev.day, lastDeepDay: ev.day };
}

/**
 * Undoes the depth-1 credit when the attempt that earned it is voided (orchestrator decision F3;
 * P6's `reviseAttemptSignal`): while the Kern still stands exactly where `creditCoreRecall` put
 * it on `creditDay` (the pass day unchanged, no counted pass since), it is not started again —
 * depth 0, no pass day, and the cadence clock cleared unless a deep item came after the credit (a
 * failed depth-2 item keeps its day and route, so the next deep item asks depth 1). A Kern that
 * counted a pass after the credit keeps its depth: that pass is newer evidence (no demotion, as
 * in `reviseDepth`). The caller replays the core's remaining events afterwards; its next intake
 * success or grown spaced recall credits again.
 */
export function revokeCoreCredit(s: DepthState, target: number, creditDay: number, p: ConceptPolicy["depth"]): DepthState {
  if (!p.creditDepthOneByCore || target < 1 || s.lastPassDay !== creditDay) return s;
  const need = passesNeeded(1, Math.min(4, target), p);
  const credited = target > 1 ? s.depth === 2 && s.passes === 0 : s.depth === 1 && s.passes === need;
  if (!credited) return s;
  return { ...s, depth: 0, passes: 0, lastPassDay: null, lastDeepDay: s.lastDeepDay === creditDay ? null : s.lastDeepDay };
}

/**
 * How a core's exam-window review is served (always non-promoting): at the last passed depth,
 * or as a cold recall when nothing is passed yet or the last deep item is ≤ 7 days old.
 */
export function windowServe(s: DepthState, target: number, today: number, kind: CardKind, p: ConceptPolicy["depth"] = CONCEPT_POLICY.depth): DeepDue {
  const depth = lastPassedDepth(s, target, p);
  const recent = s.lastDeepDay !== null && today - s.lastDeepDay <= WINDOW_COLD_RECENT_DAYS;
  const forms = depth >= 1 && !recent ? formsAt(kind, depth, s.lastForm) : [];
  return { depth, forms, partnerId: null, nonPromoting: true, examFormat: false, kind: forms.length > 0 ? "maintenance" : "cold" };
}

/**
 * The deep item a Kern concept needs today, or null (book §5.4.2). None for a procedure, while
 * dormant, on the eve and while the core relearns (a memory failure waits for the core's
 * recall). In order: a route due `routeGapStudyDays` after it was set (a methods lens without a
 * USES_METHOD edge is served as a worked contrast); the exam-window review (windowServe); a
 * route that is not due yet holds back every other deep item; below the target, the next item
 * at the current depth once `minGapStudyDays` study days passed since the last one (the first
 * at once; with the depth-1 credit none before it); complete at the target, a non-climbing deep
 * item at the target when the core is due and was last asked quick. Items in the freeze are
 * flagged exam format and cannot climb (unless the late-climb lever).
 */
export function deepDue(s: DepthState, target: number, ctx: DeepDueContext, p: ConceptPolicy["depth"]): DeepDue | null {
  if (ctx.kind === "Procedure" || target < 1) return null;
  if (ctx.phase === "dormant" || ctx.phase === "eve" || ctx.coreInRelearn) return null;
  const depth = asDepth(s.depth);
  const examFormat = ctx.phase === "freeze";
  const promoting = climbAllowed(ctx.phase, depth, p);
  if (s.route !== null && (s.routeDay === null || ctx.studyDaysSince(s.routeDay) >= p.routeGapStudyDays)) {
    const served: DepthRoute = s.route === "methods_lens" && ctx.methodEdge === false ? "worked_contrast" : s.route;
    const routeDepth = served === "stepdown" ? Math.max(1, depth - 1) : depth;
    const forms = routeForms(served, routeDepth, ctx.kind, s.lastForm);
    if (forms.length > 0) {
      const remedial = isRemedial(forms[0], served, routeDepth, p);
      return { depth: routeDepth, forms, partnerId: served === "contrast_pair" ? s.routePartnerId : null, nonPromoting: remedial || !promoting, examFormat, kind: "route" };
    }
  }
  if (ctx.windowReview) return { ...windowServe(s, target, ctx.today, ctx.kind, p), examFormat };
  if (s.route !== null || (p.creditDepthOneByCore && notStarted(s))) return null;
  const forms = formsAt(ctx.kind, depth, s.lastForm);
  if (forms.length === 0) return null;
  if (!depthComplete(s, target, p)) {
    if (s.lastDeepDay !== null && ctx.studyDaysSince(s.lastDeepDay) < p.minGapStudyDays) return null;
    return { depth, forms, partnerId: null, nonPromoting: !promoting, examFormat, kind: "deep" };
  }
  return ctx.coreDueQuickLast ? { depth, forms, partnerId: null, nonPromoting: true, examFormat, kind: "maintenance" } : null;
}

/**
 * One graded deep attempt → the next depth state (O20, book §5.4.2). A void, disputed, mock,
 * override or in-session attempt changes nothing. Any other sets the cadence clock.
 * - Pass: it counts when spaced, at the current depth, not non-promoting, not remedial and
 *   climbs are allowed; +1 (+2 when audited `confirmed` with masteryShown ≥ fastPassPercent,
 *   never on a worked contrast), nothing for a second pass on the same study day; enough
 *   passes → climb (passes 0) or complete. A pass at the current depth clears the route; a
 *   passed step down leads to the worked contrast again.
 * - Fail at the current depth (or on a route): passes 0 and the route by error — memory → none
 *   (the core relearns first); confusion with a verified partner → contrast pair (+ a breadth
 *   discrimination demand); method, or an application error of a Study/Method concept →
 *   methods lens; application → worked contrast; a failed worked contrast (a methods lens too
 *   with `methodsLensCounts`) → step down (depth − 1) where there is one with
 *   `stepdownOnWorkedFail`, else no route. A failed lower-depth refresh leaves the dial as it is.
 */
export function decideDeep(s: DepthState, target: number, r: DeepResult, day: number, phase: DepthPhase, kind: CardKind, p: ConceptPolicy["depth"]): DeepDecision {
  const none: DeepDecision = { next: s, outcome: "not_counted", discrimination: null };
  if (r.void || r.audit === "disputed" || r.context === "mock" || r.context === "override" || r.context === "in_session") return none;
  if (kind === "Procedure" || target < 1) return none;
  const depth = asDepth(s.depth);
  const t = targetOf(s, target);
  const base: DepthState = { ...s, depth, lastDeepDay: day, lastForm: r.form };
  const atDepth = r.itemDepth === depth;
  const lens = p.methodsLensCounts && (r.form === "methods_lens" || r.route === "methods_lens");
  const worked = r.form === "worked_contrast" || r.route === "worked_contrast" || lens;
  const partner = r.errorRoute === "confusion" && r.partnerId ? r.partnerId : null;

  if (r.pass) {
    if (r.route === "stepdown") return { next: { ...base, route: "worked_contrast", routePartnerId: null, routeDay: day }, outcome: "not_counted", discrimination: null };
    const cleared: DepthState = atDepth ? { ...base, route: null, routePartnerId: null, routeDay: null } : base;
    const counts = r.context === "spaced" && atDepth && !r.nonPromoting && !isRemedial(r.form, r.route, r.itemDepth, p) && climbAllowed(phase, depth, p);
    if (!counts || s.lastPassDay === day) return { next: cleared, outcome: "not_counted", discrimination: null };
    const fast = !worked && r.audit === "confirmed" && r.masteryShown >= p.fastPassPercent;
    const need = passesNeeded(depth, t, p);
    const passes = Math.min(2, s.passes + (fast ? 2 : 1));
    if (passes < need) return { next: { ...cleared, passes, lastPassDay: day }, outcome: "pass", discrimination: null };
    if (depth < t) return { next: { ...cleared, depth: depth + 1, passes: 0, lastPassDay: day }, outcome: "climb", discrimination: null };
    return { next: { ...cleared, passes: need, lastPassDay: day }, outcome: "complete", discrimination: null };
  }

  if (!atDepth && r.route === null) return { next: base, outcome: "fail", discrimination: partner ? { partnerId: partner } : null };
  let route: DepthRoute | null = null;
  if (r.route === "stepdown" || worked) route = depth > 1 && p.stepdownOnWorkedFail ? "stepdown" : null;
  else if (partner) route = "contrast_pair";
  else if (r.errorRoute === "method" || (r.errorRoute !== "memory" && r.errorRoute !== null && (kind === "Study" || kind === "Method"))) route = "methods_lens";
  else if (r.errorRoute === "application" || r.errorRoute === "confusion") route = "worked_contrast";
  const next: DepthState = {
    ...base, passes: atDepth ? 0 : s.passes, route, routePartnerId: route === "contrast_pair" ? partner : null, routeDay: route ? day : null,
  };
  return { next, outcome: "fail", discrimination: route === "contrast_pair" && partner ? { partnerId: partner } : null };
}

/**
 * The one core memory event of a deep attempt: correct = RECALL ≥ 1; RECALL 1 caps the
 * confidence at unsure; source "deep" ("mock" for a mock's open item); criterion 1 met on a
 * recall. A void or disputed attempt emits none: the caller skips it (this throws, loudly).
 */
export function coreEventFromDeep(r: DeepResult, day: number): ReviewEvent {
  if (r.void || r.audit === "disputed") throw new RangeError("concept depth: a void or disputed deep attempt emits no core event");
  const correct = r.recall >= 1;
  return {
    day, correct, confidence: r.recall === 1 && r.confidence === "sure" ? "unsure" : r.confidence, source: r.context === "mock" ? "mock" : "deep",
    closed: false, sessionCorrect: correct ? 1 : 0, context: r.context, recall: r.recall, form: "deep",
  };
}

/** An appeal or audit that changed a graded deep attempt after the fact. */
export interface DepthRevision {
  change: "raised" | "lowered" | "voided";
  /** The attempt was at the concept's current depth. */
  atCurrentDepth: boolean;
  /** A counted deep attempt came after it. */
  laterCounted: boolean;
  /** It had counted as a pass. */
  hadCounted: boolean;
  day: number;
}

/**
 * The depth revision (book §5.4.2, applied by `concept-memory-replay.ts › reviseDepthForAttempt`
 * under CAS): raised, at the current depth and nothing counted after it → +1 pass (may climb
 * or complete; the route it set is cleared); lowered or voided after it had counted → one pass
 * less (never below 0, no demotion). Anything else leaves the dial.
 */
export function reviseDepth(s: DepthState, target: number, rev: DepthRevision, p: ConceptPolicy["depth"]): DepthState {
  if (target < 1) return s;
  if (rev.change === "raised") {
    if (!rev.atCurrentDepth || rev.laterCounted) return s;
    const depth = asDepth(s.depth);
    const t = targetOf(s, target);
    const passes = Math.min(2, s.passes + 1);
    const lastPassDay = Math.max(s.lastPassDay ?? rev.day, rev.day);
    const next: DepthState = { ...s, depth, passes, lastPassDay, route: null, routePartnerId: null, routeDay: null };
    if (passes < passesNeeded(depth, t, p)) return next;
    return depth < t ? { ...next, depth: depth + 1, passes: 0 } : { ...next, passes: passesNeeded(depth, t, p) };
  }
  return rev.hadCounted ? { ...s, passes: Math.max(0, s.passes - 1) } : s;
}

/**
 * The procedure stage dial (D60): 1 worked example studied → 2 completion (faded) → 3 full
 * problem; a success +1 (at most `procedure.stages`), a failure −1, never below
 * `procedure.floorStage` once it was reached (a stage below 1 reads as 1).
 */
export function decideStage(stage: number, success: boolean, p: ConceptPolicy["procedure"]): number {
  const top = Math.max(1, Math.round(p.stages));
  const current = Math.min(top, Math.max(1, Math.round(stage) || 1));
  if (success) return Math.min(top, current + 1);
  return Math.max(current >= p.floorStage ? p.floorStage : 1, current - 1);
}

/**
 * The depth of an adopted ladder concept (Phase 11): depth = clamp(Stufe, 1, target); a Stufe
 * above the target or maintenance passes → the passes the depth needs (complete), else 0;
 * the cadence clock is its last graded day, a pass day only when it passed (review). A
 * procedure (target 0) stays off the dial.
 */
export function seedDepthFromStufe(level: number, phase: "review" | "relearn", maintenance: number, target: number, lastDeepDay: number | null): DepthState {
  const off: DepthState = { depth: 0, passes: 0, lastPassDay: null, lastDeepDay, route: null, routePartnerId: null, routeDay: null, lastForm: null };
  if (target < 1) return off;
  const t = Math.min(4, Math.max(1, Math.round(target)));
  const depth = Math.min(t, Math.max(1, Math.round(level))) as Depth;
  const passes = level > t || maintenance > 0 ? passesNeeded(depth, t) : 0;
  return { ...off, depth, passes, lastPassDay: passes > 0 && phase === "review" ? lastDeepDay : null };
}
