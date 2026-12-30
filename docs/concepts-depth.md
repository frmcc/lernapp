# Konzept-Lernen — the depth dial (engine `team`)

How a Kern concept climbs Erklären → Abgrenzen → Fall (→ Transfer): targets, passes, the core's credit, dueness,
routes, the run-up to the exam, procedures. Split from `docs/concepts-schedule.md` along the size cap (P16); the memory
dial, the study calendar and the minute planner: `docs/concepts-schedule.md`; the deep items: `docs/concepts-items.md`;
the pins: `docs/concepts-schedule-suites.md` (conceptdepth).

## Tiefe (depth dial)

`src/lib/concepts/concept-depth.ts`, slice `CONCEPT_POLICY.depth`. A Kern concept climbs
Erklären → Abgrenzen → Fall (→ Transfer).

- **Targets** (`src/lib/concepts/concept-item-contract.ts › depthTargetFor`): depth 3; depth 4
  for at most `› fullSlotsOf` Study/Theory/Method Kern of an upload (`depth.fullAdaptive` [P3d]:
  by the minutes per upload, none ≤ `fullLateDays` before the exam; the run carries it as
  `UploadRunCaps.fullSlots`, which `src/lib/concepts/concept-reader-join.ts › reduceReader`
  reads; [owner, 2026-11-24] × what a confirmed exam profile leaves open, none for an exam that is ticked:
  `docs/concepts-format.md`); 0 for a procedure. Depth 5 is the weekly integration items' job. A target never
  demotes a depth already reached.
- **Climb** (`› decideDeep`, `src/lib/concepts/concept-item-contract.ts › passesNeeded`): one
  counted pass below depth 4; climbing into and completing at depth 4 needs two on two study
  days; a pass audited ≥ 90 counts as both. Counted = spaced, at the current depth, not void,
  not disputed, not remedial, outside freeze, eve and dormancy. A fail resets the passes.
  Confidence never gates a climb. Nominal pace at a gap of 3 study days: target 3 complete on
  s+6, target 4 on s+15 (s = the first study day after the upload).
- **Depth 1 by the core** (`› creditCoreRecall`, `depth.creditDepthOneByCore`,
  `.creditAtIntake`): the core's intake Runde (else its first grown spaced recall) passes
  Erklären, so the first deep item asks depth 2 after the gap; target 3 still completes on
  s+6, with two deep items. Voiding that attempt revokes the credit (`› revokeCoreCredit`)
  unless a pass counted since.
- **Due** (`› deepDue`): at least `minGapStudyDays` (3) study days after the last deep item, a
  route after 1; not while the core relearns. The minimum spacing only: the depth lane's minutes
  set the real pace. With the credit the core's intake is a mandatory intake item
  (`planner.kernIntakeFirst`) and no deep item comes before it; without it the first deep item
  doubles as the core's intake.
- **Routes** after a fail (`errorRoute`): memory → the core is recalled first; confusion → a
  contrast pair with the partner (and a discrimination item for the breadth lane); method → the
  methods lens (a worked contrast without a methods edge); application → a worked contrast. A
  passed methods lens counts like a worked contrast (`depth.methodsLensCounts`); a failed worked
  contrast steps down only with `depth.stepdownOnWorkedFail`, else the route clears and waits
  for the gap. A route not yet due holds back the other deep items.
- **Core event.** Every deep attempt is exactly one memory event of the core
  (`› coreEventFromDeep`: correct = RECALL ≥ 1); a void or disputed attempt emits none.
- **Near the exam.** Window reviews are served at the last passed depth, or as cold recall
  (`› windowServe`; `WINDOW_COLD_RECENT_DAYS` 7 is a module constant); from E−7 no climbs, deep
  items in exam format; at target a deep refresh alternates with core recall — [owner, 2026-11-24] and where the
  module's confirmed exam is ticked, a share of those refreshes (and of the window reviews served at a depth) is the
  concept's ticked case twin instead: a closed event of the core, never a pass, never the cadence clock
  (`docs/concepts-format.md › "Fall zum Ankreuzen"`); dormant = core
  recall only; with `depth.lateClimbToThree` a Kern below depth 3 may still climb to 3 in
  E−7 … E−2.
- **Revision** after an appeal or audit: `› reviseDepth` adds or removes the pass it changed.
- **Procedures** (`› decideStage`): worked example → completion → full problem, +1 on success,
  −1 on failure, never below stage 2 once reached (`CONCEPT_POLICY.procedure`).
- **Adoption**: `› seedDepthFromStufe` seeds a ladder concept's depth from its Stufe.
