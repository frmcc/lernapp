/**
 * The item contract of the Konzept-Lernen team engine (docs/concepts-team.md): item families
 * and lanes, the per-concept depth dial's forms and operations, attempts and their states,
 * and the three depth rules every stage shares (target, passes needed, form allowed).
 *
 * Per-concept depth is 1–4: Erklären → Abgrenzen → Fall → Transfer. Depth-5 thinking
 * (synthesis, limits, study design) exists only as the weekly integration forms. Pure: the
 * policy numbers come from `src/lib/concepts/concept-policy.ts › CONCEPT_POLICY`.
 */
import type { CardKind } from "@/lib/concepts/concept-facts";
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";

/** `case_choice` [owner, 2026-11-24]: „Fall zum Ankreuzen“ — a Kern's vignette with the concept's name among its confusion partners,
 *  derived and graded by code (`concept-case-twin.ts`). Never a `single_choice`: that one hangs on ONE fact. */
export type ItemFamily = "reverse_cue" | "forward_cue" | "set_recall" | "statement" | "single_choice" | "case_choice"
  | "deep" | "chain" | "procedure" | "integration" | "retry" | "why_wrong";
export type ItemLane = "breadth" | "depth" | "procedure" | "integration";
export type ItemStatus = "verifying" | "live" | "holdout" | "reported" | "suspended" | "stale" | "retired";
/** Per-concept depth is 1–4. Depth-5 thinking exists only as weekly IntegrationForms. */
export type Depth = 1 | 2 | 3 | 4;
export type DepthForm = "explain" | "contrast" | "own_example" | "operationalise" | "vignette" | "design_logic" | "transfer"
  | "interpret_finding" | "critique" | "worked_contrast" | "methods_lens" | "chain";
export type DepthRoute = "worked_contrast" | "contrast_pair" | "methods_lens" | "stepdown";
/** Weekly integration forms; synthesis, limits and study_design carry what was per-concept depth 5. */
export type IntegrationForm = "duel" | "methods_lens" | "case" | "study_chain" | "study_design" | "synthesis" | "long_answer";
/** core = quick core recall of a Kern concept (and its cold recall in the exam window). */
export type ForwardForm = "forward" | "study_brief" | "core";
/** Three stages (D60): worked example studied → completion (faded) → full problem. */
export type ProcedureStage = "worked" | "faded" | "full";
export type Confidence = "guess" | "unsure" | "sure";
export type AttemptVerdict = "correct" | "partial" | "wrong" | "pass" | "fail";
/** ungraded = stored but never counted (a stop, a failed grade): one tap re-queues it. */
export type AttemptStatus = "pending" | "graded" | "ungraded" | "void";
/** How an attempt may move the dials. "spaced" and a first-of-day "refresh" grow memory; "mock" never
 *  grows it (a miss lapses) and never moves depth; only "spaced" counts for a climb (book §5.3.9). */
export type ClimbContext = "spaced" | "in_session" | "override" | "mock" | "refresh";
export type ReportReason = "leak" | "ambiguous" | "wrong_key" | "not_in_lecture" | "slide_differs" | "unclear" | "other";
/** Why „Ich meinte das“ is refused (a real typo is accepted; Rinde/Mark never is). */
export type OverrideRefusal = "minimal_pair" | "closer_term" | "hedge" | "number" | "gave_up" | "not_keyed" | "far";
export type ErrorRoute = "memory" | "confusion" | "application" | "method";
export type GradedBy = "code" | "micro" | "deep" | "override";

/** The cognitive operations a deep item may ask for at each depth: ids of
 *  `src/lib/quiz/quiz-level-specs.ts › COGNITIVE_OPS` (kept as strings, so this file never
 *  imports the quiz domain; tests/test-concept-contracts.ts pins that each id exists). */
export const DEPTH_OPERATIONS: Record<Depth, readonly string[]> = {
  1: ["recall", "explanation", "differentiation"],
  2: ["explanation", "comparison", "differentiation", "application"],
  3: ["vignette", "differentiation", "application", "integration"],
  4: ["transfer", "application", "critique", "integration"],
};

/** Forms per KIND and depth. Route forms (worked_contrast, methods_lens) are allowed at any
 *  depth and are never listed here. Procedure has no depth dial (stage dial, target 0). Every
 *  listed form is reachable through `formAllowed` (the KIND's facets plus the fact types):
 *  operationalise needs a measured_by fact, a Construct facet, so Method (no such facet; how
 *  a method is set up is its design_logic) does not list it. */
export const KIND_DEPTH_FORMS: Record<CardKind, Partial<Record<Depth, readonly DepthForm[]>>> = {
  Study: { 1: ["explain"], 2: ["contrast", "design_logic"], 3: ["design_logic", "chain", "interpret_finding"], 4: ["critique", "chain", "interpret_finding"] },
  Theory: { 1: ["explain"], 2: ["contrast"], 3: ["vignette"], 4: ["transfer"] },
  Method: { 1: ["explain"], 2: ["contrast", "design_logic"], 3: ["design_logic", "vignette"], 4: ["critique", "interpret_finding"] },
  Construct: { 1: ["explain"], 2: ["contrast", "operationalise", "own_example"], 3: ["vignette"], 4: ["transfer"] },
  Clinical: { 1: ["explain"], 2: ["contrast"], 3: ["vignette"], 4: ["transfer"] },
  Structure: { 1: ["explain"], 2: ["contrast"], 3: ["vignette"], 4: ["transfer"] },
  Definition: { 1: ["explain"], 2: ["contrast", "own_example"], 3: ["vignette"], 4: ["transfer"] },
  Procedure: {},
};

/** The remedial route forms: served when a route asks for them, never picked as a form. */
export const ROUTE_FORMS: ReadonlySet<DepthForm> = new Set<DepthForm>(["worked_contrast", "methods_lens"]);

/** The depth from which climbing into it, and completing at it, needs two counted passes. */
const TWO_PASS_DEPTH = 4;

/**
 * A concept's target depth: Procedure → 0 (its stage dial replaces depth); a Kern concept of
 * rank "full" (one of the first `concept-policy.ts › fullSlotsOf` Study/Theory/Method Kern units
 * of its upload — the run's `fullSlots` [P3d] — in the Reader's order) → `policy.targetFull`
 * (4); every other → `policy.targetDefault` (3). A KIND outside `policy.fullKinds` never
 * targets 4, whatever the caller passed. A concept with a depth dial targets 3 or 4, so a
 * varied policy value is read as "4 or more" vs "less".
 */
export function depthTargetFor(kind: CardKind, fullRank: boolean, policy: ConceptPolicy["depth"]): 0 | 3 | 4 {
  if (kind === "Procedure") return 0;
  const target = fullRank && policy.fullKinds.includes(kind) ? policy.targetFull : policy.targetDefault;
  return target >= TWO_PASS_DEPTH ? 4 : 3;
}

/**
 * Counted passes a deep item at `depth` needs (O20): climbing INTO depth ≥ 4, or completing
 * AT depth ≥ 4, needs `policy.passesAtFour` (2) passes on 2 study days; everything below needs
 * `policy.passesBelowFour` (1). Target 3: 1→2 (1), 2→3 (1), complete at 3 (1). Target 4: 1→2
 * (1), 2→3 (1), 3→4 (2), complete at 4 (2). An audited pass ≥ `fastPassPercent` counts as both
 * (the depth dial's rule, not this one's). A varied policy value is read as "2 or more" vs
 * "fewer" (`Concept.depthPasses` counts to 2).
 */
export function passesNeeded(depth: Depth, target: number, policy: ConceptPolicy["depth"] = CONCEPT_POLICY.depth): 1 | 2 {
  const at = depth < target ? depth + 1 : depth;   // climbing into the next depth, or completing at this one
  const passes = at >= TWO_PASS_DEPTH ? policy.passesAtFour : policy.passesBelowFour;
  return passes >= 2 ? 2 : 1;
}

/**
 * May an item of `form` be written for a concept of `kind`? `facets` holds the facet keys and
 * fact types of the concept's teachable facts. Route forms only when a route asks for them
 * (`opts.route`), for every KIND with a depth dial. operationalise needs a Construct with a
 * measured_by fact; design_logic Study|Method with a design fact; interpret_finding
 * Study|Method|Procedure; every other form must be one of the KIND's forms (KIND_DEPTH_FORMS).
 */
export function formAllowed(form: DepthForm, kind: CardKind, facets: ReadonlySet<string>, opts: { route?: boolean } = {}): boolean {
  if (ROUTE_FORMS.has(form)) return opts.route === true && kind !== "Procedure";
  switch (form) {
    case "operationalise": return kind === "Construct" && facets.has("measured_by");
    case "design_logic": return (kind === "Study" || kind === "Method") && facets.has("design");
    case "interpret_finding": return kind === "Study" || kind === "Method" || kind === "Procedure";
    default: return Object.values(KIND_DEPTH_FORMS[kind]).some((forms) => forms?.includes(form));
  }
}
