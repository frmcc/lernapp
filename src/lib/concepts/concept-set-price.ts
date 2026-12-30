/**
 * The price of a set row (P9c, FID-5): the slots of its tier's cap one named list he recalls by
 * name pays (`CONCEPT_POLICY.facts.setRowSlots`), re-derived from his measured minutes once he has
 * `planner.measuredMinSamples` set answers, and read back from a build run's input.
 *
 * The FID-5 decision re-derives the price as a T1 set's planned minutes over a T1 fact's over the
 * term, in the semester simulation with his medians. The simulation cannot run in the app (a
 * semester of 60 seeds, `scripts/concept-semester-sim.ts`), so `setRowSlotsFor` is a proxy: the
 * simulation's own ratio at the minute priors, moved by how far his medians moved the set forms
 * against the fact forms. An upload's caps carry the price into its run input (`setRowSlots`) and
 * the run's settle and coverage read it back with `setRowSlotsOf`, so a run keeps the price it
 * started with; a run without one settles at `facts.setRowSlots`.
 *
 * Pure: no I/O; every number comes from the policy passed in.
 */
import { CONCEPT_POLICY, type ConceptPolicy } from "@/lib/concepts/concept-policy";
import { estimateMinutes, type MeasuredMinutes } from "@/lib/concepts/concept-minutes";

type MinutesKey = keyof ConceptPolicy["minutesPrior"];

/** A derived price moves in half slots. */
export const SET_PRICE_STEP = 0.5;
/** The envelope P9c simulated, `C·w1.5` … `C·w3·sizeMin·stress`
 *  (`scripts/concept-semester-sim-variants.ts › VARIANTS`): the derivation's own bounds, not
 *  decision values. */
export const SET_PRICE_RANGE = [1.5, 3] as const;
/** The P9c simulation's measure: a T1 set's planned 7.3 minutes over the term ÷ a T1 fact's 3.3, at
 *  the minute priors (60 seeds; `scripts/concept-semester-sim.ts › renderReport`, „Sets (P9c)“). */
export const SET_PRICE_SIM_RATIO = 2.2;

/** The set forms (review, intake) and the fact forms (both cue directions, the T1 intake) the
 *  proxy weighs against each other. */
const SET_FORMS: readonly MinutesKey[] = ["set", "intake_set"];
const FACT_FORMS: readonly MinutesKey[] = ["forward", "reverse", "intake_T1"];

/**
 * A set row's slots from his measured minutes: exactly `facts.setRowSlots` while he has fewer than
 * `planner.measuredMinSamples` set answers; then SET_PRICE_SIM_RATIO × the mean of r over the set
 * forms ÷ the mean of r over the fact forms, r(form) = its minutes (`concept-minutes.ts ›
 * estimateMinutes`: his median once measured, within [0.5 ×, 3 ×] the prior) ÷ its prior, rounded
 * to SET_PRICE_STEP and clamped to SET_PRICE_RANGE. At the priors 2.2 → 2 = `facts.setRowSlots`;
 * at P9c's `C·sizeMin` minutes (set minutes that grow with the members) ≈ 2.9 → 3.
 *
 * A proxy, not the FID-5 measure: that is the simulation's term of planned minutes under his
 * medians, which the app cannot run; the proxy keeps the simulation's ratio and moves it only as
 * far as his own answers moved the forms' minutes.
 */
export function setRowSlotsFor(measured: MeasuredMinutes, p: ConceptPolicy = CONCEPT_POLICY): number {
  if ((measured.set?.n ?? 0) < p.planner.measuredMinSamples) return p.facts.setRowSlots;
  const r = (k: MinutesKey) => estimateMinutes(k, measured, p.minutesPrior, p.planner) / p.minutesPrior[k];
  const mean = (keys: readonly MinutesKey[]) => keys.reduce((s, k) => s + r(k), 0) / keys.length;
  const raw = (SET_PRICE_SIM_RATIO * mean(SET_FORMS)) / mean(FACT_FORMS);
  if (!Number.isFinite(raw)) return p.facts.setRowSlots;   // a policy copy with a zero prior
  const stepped = Math.round(raw / SET_PRICE_STEP) * SET_PRICE_STEP;
  return Math.min(SET_PRICE_RANGE[1], Math.max(SET_PRICE_RANGE[0], stepped));
}

/**
 * The set price a build run settles with: its input's `setRowSlots` when a finite number inside
 * SET_PRICE_RANGE, else `facts.setRowSlots` (a run started before the price was stored, or a value
 * no derivation writes).
 */
export function setRowSlotsOf(input: Readonly<Record<string, unknown>>, f: Pick<ConceptPolicy["facts"], "setRowSlots"> = CONCEPT_POLICY.facts): number {
  const v = input.setRowSlots;
  return typeof v === "number" && Number.isFinite(v) && v >= SET_PRICE_RANGE[0] && v <= SET_PRICE_RANGE[1] ? v : f.setRowSlots;
}
