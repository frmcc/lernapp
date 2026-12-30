# Konzept-Lernen — the scheduler's simulation and suites (engine `team`)

The semester simulation and what each scheduler suite pins, split from `docs/concepts-schedule.md` along the size cap (P11);
the dials and the planner: `docs/concepts-schedule.md`, the depth dial: `docs/concepts-depth.md`; the exam layer and the mocks: `docs/concepts-exam.md`; „Umstieg und
Rückweg“: `docs/concepts-transition.md`.

## Semester-Simulation

`npx tsx scripts/concept-semester-sim.ts --seeds 200 --out <dir>` (about 15 minutes; `--only`,
`--first-seed`, `--jobs`; the variants: `scripts/concept-semester-sim-variants.ts › VARIANTS`). It runs the modules above on one psychology term (six modules, one
upload per module and week, Klausuren in February) against the live ladder (policy A): the
defaults (policy C), the P3c defaults (`C·P3c`: 60/45 and no exam time), decision 20's dials
(`O20`) and variants (each half of the P3b tuning,
Kern 2/3/4 × deep gap 3/4, the adaptive Kern cap's grid (75·K3, 90·K3, 90·K4), the core's
intake criterion, lane order, fact levers (P3b's T1 budget with the core facts on top), the
projection, the recall targets, the exam snap and the late climb (each moves a threshold's own
yardstick: T1 overdue is read against the target and the due day, week 12–16 depth on the exam
day), P3c at 75/90 minutes, Saturdays off, a sick week, 9 uploads a week; P3d at the owner's
budget: Mon–Sat 60 to 180, one 90-minute week, the P3c levers at this budget (`C·P3dOff`) and
each P3d lever taken back alone, the integration items, Kern-3 and Kern-4 steps, and a fourth
Kern instead of depth 4 (`C·Kern4`)). [P9c] Each Kern brings the first core fact of each core
facet on top of the T1 cap, each deck its set rows inside the caps at `facts.setRowSlots` slots
(`scripts/concept-semester-sim-sets.ts › SET_UNIT_LOAD`; `C·setsAll`, `C·sets2x`, `C·w1.5` to
`C·w3·sizeMin·stress`, `C·sizeMin`, `C·strict`), their members recalled one by one; `C·P9b`
restores the P9b load (`scripts/concept-semester-sim-sets.ts › MEASURED_LOAD`), `C·capsOnly` has
no sets; [P9d] every third Kern of an upload is set-like, its list row [P9e] on top of T1
(`scripts/concept-semester-sim-sets.ts › KERN_SET_LOAD`, `› coreRowsOf`), [P9f] the second of every three a one-fact core (`› KERN_SOLE_LOAD`); a T1 fact the intake-debt rule moved to sweeps still counts as T1
overdue. The week's
integration items cost their minutes on lecture-term Saturdays and credit nothing. The student's memory grows by decision 20's dial
whatever the scheduler uses (`STUDENT_MEMORY`). It writes `report.md` and `summary.json`: the
lever table (minutes per day due vs. budget, Kern at target depth by E−7, T1 recall on exam day
simulated and projected, the thresholds), the P3b and P3d targets (`TARGETS`, `TARGETS_P3D`: T1
and T2 kept, Kern per upload and the depth-4 share too), [P9b] T1 kept per upload by deck band
(content pages ≤ 30 · 31–50 · > 50; `C·evenT1`, the stress variants, the ceiling grid), [P9c] the
set rows and a T1 set's planned minutes against a T1 fact's, and the drops per period.
A report for the owner, never a gate. `conceptsim` pins that it is deterministic per seed, that
`O20` restores decision 20's values and `C·P3c` P3c's, the intake wiring, the core facts on top
and the set rows inside the caps (`C·P9b` overloads), the adaptive Kern cap, the T2 role, depth-4
slots and integration items.

## Suites

| suite | pins |
|---|---|
| `conceptmemory` (`tests/test-concept-memory.ts`) | `decideMemory` (worked example, override, context rules), `pickForm`, levelled ladder + `deriveNextDay` (both dates; the exam snap on delete and move), `seedCoreFromLadder`, `intakeDayFor`; the calendar: periods and exam time, budget, mask, patches; [P9c] `setHitsNeeded` |
| `conceptdepth` (`tests/test-concept-depth.ts`) | `passesNeeded` 1/1/2/2, climb only when spaced, audited ≥ 90 counts twice, disputed voids, routes, nominal pace, window serving, `decideStage` under decision 20's rules; the P3b levers (credit and its revocation, lane order, lens, step down, late climb) |
| `conceptminutes` (`tests/test-concept-minutes.ts`) | conservation, breadth order, intake cap, depth floor, module floors near exams, chronic debt, first Runde live-only, drop order (on P3c's planner numbers); the P3d defaults (intake, lanes, Saturday integration first); Runden, projection and its calibration, demand, proposals |
| `conceptwindow` (`tests/test-concept-window.ts`) | exam phases, practice closed share (the base and the exam's own weight, `docs/concepts-format.md`), window placement never writes the ladder, sweeps, Teil I → II pulls, the mock worked example and the weekend proposal, blueprints |
| `conceptsim` (`tests/test-concept-sim.ts`, `tests/test-concept-sim-sets.ts`) | the simulation is deterministic per seed, never touches `CONCEPT_POLICY`; `O20` = decision 20, `C·P3c` = P3c; the core facts on top of the cap, the adaptive Kern cap, the T2 role, depth-4 slots, integration items; [P9b] deck sizes per seed, module and day, the T1 page share by deck band, `C·evenT1`, the stress variants and the ceiling grid; [P9c] set rows inside the caps at their price, the set model's edges, `C·P9b` overloads, the P9c variants, set minutes in the report; [P9d] a set-like Kern's row, [P9e] on top of T1, [P9f] a one-fact core |
| `conceptexamdb` (`tests/test-concept-exam-db.ts`, `-2` … `-6`) | [P12] the dial schedule on a database: windows never write `ladderDueDate`, an exam create, move (≤ 3 days keeps a consumption) and delete (the masked ladder instant restored byte-identically), `staleOnly` reads nothing while nothing is stale, the daily re-plan, sweeps and Teil pulls placed and released, masks, the exams-route twin (0 for a ladder account); the profile store: Teile and `examId`, every refusal, the Teil pairing, `renameModuleCode` on every listed table and a rename cut short, `confirmedAt`, paper mocks, the budget, `fetchProfiles`; the profiles and budget routes (text, a renaming save re-planning windows and re-placing the mock, a weekday change re-deriving a masked row); the review fixes (`-6`): an off adopted core leaves the re-plan idempotent, exam time's weekday off re-derived on an exam delete and create, the deck heal's daily mask and `realignInFull`, a sweep row never masked, compare-and-set misses (window, budget, a row muted or demoted meanwhile), a debt row's and a retired or stale item's `updatedAt` kept, an arrived sweep day (E−11 included) not missed before the exam day, the earlier of two exams deleted; round 2 (`tests/test-concept-exam-db.ts` §6): a failed twin makes the next read full, the route's catch pinned |
| `conceptmock` (`tests/test-concept-mock.ts`, `-2` … `-10`) | [P12] the blueprint's assembly (pool, twins, fresh slots, lead days) and `assemble_mock`; the holdout parser, composer, keys and reducer (bank echo, one `:r1`, no re-author); start any day, move, accept, the Runde route's submit; submit, score, settle; placement incl. proposals and pins; a mock end to end through the drainer (`-3`, `tests/concept-mock-harness.ts`): placement, assembly, the holdout night, checks, the mandatory mock day, sealed answers, grades and 100 % audits, signals, the heals' order, a ladder account, the mock route; the review fixes (`-8`, `-9`): an early start's 409 then the holdout call planned once due, a re-assembly after a skip asking only unheld slots, the exam-day skip final, passed exams skipped, a pool item served meanwhile, procedures only at their full stage, placement losing to his move; sealed views and taps alike for right and wrong answers, a sitting begun before 04:00 kept, the echo against every practice item, the 0.5 boundary, a one-member list skipped; round 2 (`-10`): no sitting from the exam day on without a placement, the exam-day skip, a call that never asked holding no slot, no assembly for a slot with nothing to write from |

Run one with `node tests/run.mjs conceptminutes`.
