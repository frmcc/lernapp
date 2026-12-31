# Konzept-Lernen — the exam format's weight on the practice (engine `team`)

How much of a module's practice is ticked, by the format shares of its exam profile and the days to its exam; what an
exam that is ticked leaves of an upload's depth-4 slots; the ticked case that stands in for a Kern's typed deep refresh.
The profile, the phases and the base shares: `docs/concepts-exam.md › "Klausur-Schicht (exam layer)"`; the form picker and
the minute planner: `docs/concepts-schedule.md`; the depth dial: `docs/concepts-depth.md`; hub: `docs/concepts.md`. Pins:
suites conceptcontracts (`tests/test-concept-practice-shares.ts`), conceptwindow, conceptplandb
(`tests/test-concept-exam-format.ts`, `tests/test-concept-case-ticks.ts`), conceptitems (`tests/test-concept-case-twin.ts`,
`tests/test-concept-case-serve.ts`), teamnight (`tests/test-concept-case-night.ts`).

## Klausurformat steuert die Übung

[owner, 2026-11-24] More to tick where the Klausur is multiple choice, „je nachdem, wie viel ich sage“, balanced for
learning. One place sets it: the format shares of „Prüfung & Profil“; no new switch.

- **Weight** (`src/lib/concepts/concept-profile.ts › examShareWeight`, `CONCEPT_POLICY.format`): how much of the exam's own
  closed share practice carries — `examShareTerm` (0.3, the term cap: nothing changes in term) more than 21 days ahead
  (`examShareRampDays`) and without a date, a straight line to all of it at E−7 (`examShareFullDays`), 0 after the module's
  last exam: recall is built by producing, the exam's format takes over as it nears.
- **Shares** (`› practiceShares`): single choice on the larger of the base and weight × (sc+mc+kprim), so no module ticks
  less than before and an exam inside the caps (≤ 60 % closed) practises exactly as before. A 100 % single-choice exam draws
  0.3 in term, 0.6 from E−21, 0.65 at E−14, 1 from E−7. Statements rise from 0.15 to `statementShareMax` (0.3) with weight
  × the share an exam judges statement by statement (statement+kprim+mc, `› practiceJudgeShare`: a Kprim is four judgements).
- **What stays** (`src/lib/concepts/concept-memory.ts › pickForm`, `src/lib/concepts/concept-item-select.ts ›
  selectItemForUnit`): no closed form before a fact's first production success, a single choice never twice in a row — a
  draw share p is p / (1 + p) of a fact's reviews, 23 % in term and a half in the exam week at 100 % —, a tick grows
  memory by at most `memory.closedCap`.
- **A tick is one question** (`src/lib/concepts/concept-session.ts › criterionStatus`, `CriterionStatus.ticked`; read by
  `src/lib/concepts/concept-plan-load.ts › loadPlanData`): a unit whose answers today are all correct ticks — a fact's single
  choice, a Kern's ticked case — is settled for the day. [2026-11-24] Before, a tick never met the day's criterion, so the
  next Runde of the day asked the same unit again as a typed, mandatory relearn: a tick cost more than the recall it stood
  for, and the simulator (one closed event per tick) never modelled that second ask. A missed tick, a right one after a
  miss and an open intake criterion keep the old rule: the unit comes back typed.
- **Lane** (`src/lib/concepts/concept-window.ts › examShareDraw`, `src/lib/concepts/concept-plan-candidates.ts ›
  planInputFor`): a draw below the base is the format lane's as before; one the weight adds is the unit's own breadth
  review in the exam's format (its kind, tier and priority), so a ticked exam never crowds its due reviews into the
  format lane's 15 %.
- **Depth 4** (`› openDepthShare`, `src/lib/concepts/concept-policy.ts › fullSlotsOf`, read at upload by
  `src/lib/quiz/concept-team-intake.ts › uploadCapsFor`): a new upload's depth-4 slots × what the confirmed exam leaves open
  (1 − sc − mc − kprim − statement; the most open of a module's Teil profiles), a half rounding down — a ticked exam asks
  for no free transfer answer, its Kern stop at depth 3. Lectures already uploaded keep their targets.
- **The form says it** (`src/lib/concepts/concept-labels.ts › practiceNote`): behind the „?“ beside the shares, what the mix does.
- **Simulated** (`scripts/concept-semester-sim.ts`, 24 seeds; the table and the rule for changing this:
  `docs/concepts-algorithm.md`): at 6 uploads a week „C·sc100“ holds C's T1 recall on exam day (95 %) and Kern at target
  (92 %) with 28 % fewer deep items and T2 recall 71 % → 87 %; at his 10 a week „C·u10·sc100“ holds 89 % against C·u10's
  90 %. [2026-11-24, the same day] `examShareTerm` was 0.5 for a few hours: more ticks in term cost 4 points of T1 recall
  at 10 uploads a week (a tick grows memory by `memory.closedCap` only, so reviews pile up) — 0.3 costs 1.
- **Not built**: multiple choice and Kprim as practice items of their own (statements stand in).

## Fall zum Ankreuzen

[owner, 2026-11-24] His exams are mostly ticked, yet a Kern at its target depth alternated a short typed core recall with a
typed deep refresh of 2–3 minutes that an LLM grades. A share of those refreshes is now a case he TICKS: the vignette of an
existing deep item, the concept's name among the concepts he could mistake it for, graded by code at once. No model call, no
prompt, no schema change; lever `format.caseTicks` (`docs/concepts-algorithm.md`).

- **The item** (`src/lib/concepts/concept-item-contract.ts › ItemFamily` `case_choice`, form `case`; its secret:
  `src/lib/concepts/concept-item-types.ts › ItemSecret`): a family of its own, never a `single_choice` — that one hangs on
  ONE fact (its key fact, its night re-check, a mock's `sc` slot, „Warum ist … falsch?“); the twin hangs on a concept. Text =
  the source item's, `examFormat` "sc", live at once, `dedupeKey` `case:<sourceItemId>`, in the CORE unit's bank.
- **Derived by code** (`src/lib/concepts/concept-case-twin.ts › caseTwinOf`; the night's step, 0 calls:
  `src/lib/concepts/concept-case-twin-store.ts › refreshCaseTwins`, called by `src/lib/team/team-night.ts › planNightModule`
  after the merges and before its day plan): a live `deep` vignette with an `assign` element, not held out, no ladder twin,
  of an unmerged team Kern, in a module whose CONFIRMED profile has a closed share of its own above 0 (`› caseModuleOpen`:
  never the labelled default) and that is neither paused nor past. The other options (`› caseDistractors`) are concepts, and a
  model never invents one: the vignette's RULE_OUT partner, then the concepts his graded answers were marked as confusing it
  with (`ConceptAttempt.confusedWith`), then its CONFUSED_WITH and RIVAL_OF partners by name — each built, unmerged, of the
  same module. Dropped: one the text names (`› textNames`: „… und warum nicht Y?“ would give it away) and one whose name holds
  the concept's or lies in it (`› namesNest`: a broader or narrower term). A contrast pair the matcher knows stays an option —
  „abhängige / unabhängige Variable“, „Varianz / Kovarianz“ (`src/lib/concepts/concept-normalize.ts › contrastPairs`): it is the
  other concept, the wrong option an exam asks, never a wider one. Fewer than `format.caseMinPartners` (2) → no twin; at most 3; nothing is filled in.
- **Kept in step** (`› caseTwinStands`): a twin whose source is no longer live (or reads differently) or one of whose option
  concepts is gone or merged is retired, and written anew once it can be derived again (the bank's dedupe-key rule,
  `src/lib/concepts/concept-items-store.ts › upsertDrafts`); a sound twin a revised fact left `stale` goes live by code —
  `src/lib/team/team-night-upkeep.ts › staleItems` never sends one to a model.
- **Served** (`src/lib/concepts/concept-plan-candidates.ts › planInputFor`, `src/lib/concepts/concept-item-select.ts ›
  caseTwinFor`): only where the depth dial asks for a NON-promoting deep item — the maintenance turn at the target, or an
  exam-window review served at a depth. Then, under a confirmed profile, on the module's practice closed share
  (`stableFraction(unit, day, "case")` below `FormMix.closedShare`: 0.3 in term, all of it from E−7 for a ticked exam) the twin
  is planned instead: a quick item of the core (kind `core_recall`, or `window`), form `closed`, breadth lane, the `closed`
  minutes. The twin rests `DEEP_REST_STUDY_DAYS` like a deep item and never follows itself (its event's form is `closed`, so
  the core's next turn is the typed core recall). A climb, a route, a cold recall and a below-target deep item in the freeze
  stay typed: he learns by producing, the exam's format maintains. With the lever off, without a twin or under a closed
  share of 0 the candidates are the ones before, byte for byte.
- **Answered** (`src/lib/concepts/concept-attempt-grade.ts › gradeAnswer`, `src/lib/concepts/concept-keyed-grade.ts ›
  gradeChoice`): a tap in the serve order, „Weiß ich nicht“ wrong without a call. ONE closed memory event of the core
  (`src/lib/concepts/concept-memory-events.ts › isClosedFamily`: growth capped at `memory.closedCap`, a miss lapses it) by
  the existing writer, both dates; never a depth pass, a last-deep day, an audit, a confident-error check, a RETRY or a
  why-wrong follow-up; no requeue in the Runde (the same options again would give it away) — a right tick settles the core
  for the day, a missed one brings its typed core recall back as relearn.
- **On screen** (`src/lib/concepts/concept-item-views.ts › serveItemView`, `› CASE_QUESTION`; `src/lib/concepts/concept-attempt-verdicts.ts ›
  verdictView`): a choice; the header names the module only (as a deep item from depth 3); the source text, then code's line
  „Nur ankreuzen, ohne Begründung: Welches Konzept beschreibt das am besten?“ / "Just tick, no reasons needed: which
  concept does this describe best?" (the vignette's own „… und warum?“ stays in the text; code cannot rewrite it). The result shows the verdict, the
  right option (`VerdictView.rightOption`) and the bound facts' slide quotes — the source's assign facts, then its core
  elements' —, nothing a model wrote.
- **„Frage melden“** (`src/lib/concepts/concept-case-report.ts › reportItemOrTwin`, the items route's entry): the twin is
  retired at once and never derived again; no reverify run, no fact is suspended or re-checked, no item is authored in its
  place; his answer to it in the Runde is void. The deep item it came from stays. The thanks say so: „… zählt nicht und kommt
  nicht wieder.“, never „wird geprüft“ (`src/lib/concepts/concept-labels.ts › reportThanks`, the menu's line and the toast).
- **Simulated** („C·u10·sc100·case“, 24 seeds, EVERY Kern with a twin — the upper bound; `docs/concepts-algorithm.md`): against
  „C·u10·sc100“ T1 recall on exam day 89 % → 91 %, Kern at target 91 % → 93 %, 13 % fewer deep items; the deep refreshes the
  exam weeks dropped for lack of minutes are ticked instead. How many Kern really have a vignette and two partners is his
  data: the night's `caseTwins` commit counts them.
- **Open**: the `closed` minutes' measured median now mixes fact single choices and vignette ticks;
  „Folie sagt etwas anderes“ on a twin — the one tap under a missed tick too — retires it and voids the answer like any
  report, and starts no re-check of its facts (on the deep item it came from it does).
