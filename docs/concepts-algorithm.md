# Konzept-Lernen — changing the study algorithm (engine `team`)

Read this before you change WHAT, WHEN or HOW MUCH he studies: a switch that rests rows, a cap, a share, a memory or
planner number, a rule for past or paused modules. The owner (2026-11-24): „when I make adjustments with AI on this there is
an AI instruction that really makes sure the algorithm fits with changes“. The parts are one system — a change to one
lever moves the load every other lever was tuned on. Guard: suite conceptsim (`tests/test-concept-algorithm.ts`).
Hub: `docs/concepts.md`.

## His facts (tune for these, not for a lighter student)

- At most 10 uploads a week (the simulator's „C·u10“; C is 6, „C·high“ 9). 120 minutes a day in term, 60 on Sunday,
  240 in exam time (`CONCEPT_POLICY.calendar`).
- The current semester counts. Of a past module only Kern comes back (`src/lib/concepts/concept-past.ts`).
- Many of his exams are ticked. The format shares of „Prüfung & Profil“ decide how much he ticks (`docs/concepts-format.md`).
- Each thing is set in ONE place. A new behaviour reads an existing fact (a profile share, an exam date) before it gets a
  switch of its own.

## The levers

| lever | what it is | the one rule | simulator variants |
|---|---|---|---|
| `uploads` | uploads a week; the caps per upload follow his minutes | `src/lib/quiz/concept-team-intake.ts › uploadCapsFor` | C·u10, C·high |
| `examFormat` | the exam profile's format shares | `src/lib/concepts/concept-profile.ts › practiceShares`, `› openDepthShare` | C·sc50, C·sc100, C·u10·sc100 |
| `on` | „Nur T1“: a module's T2 rows rest | `src/lib/concepts/concept-t1-only.ts › restsUnderT1Only` | C·u10·t1only |
| `focusOnly` | „Nur Kontrollfragen“ | the same rule (`› restsUnderFocusOnly`) | none: the named share is his data; C·u10·t1only bounds it |
| `goalsOnly` | „Nur Folien-Hinweise“ | the same rule | none, as `focusOnly` |
| `paused` | „Modul pausieren“ | the same rule | none: fewer uploads, which C covers |
| `past` | a past module keeps only Kern | the same rule, fed by `src/lib/concepts/concept-past.ts › pastModulesOf` | C·u10·past3, C·u10·past3all |
| `caseTicks` | „Fall zum Ankreuzen“: a Kern's non-promoting deep turn ticked on the practice closed share (`docs/concepts-format.md`) | `src/lib/concepts/concept-plan-candidates.ts › planInputFor`, `src/lib/concepts/concept-case-twin.ts › caseTwinOf` | C·u10·sc100·case (the upper bound: EVERY Kern has a twin; how many really do is his data, the night's `caseTwins` commit counts them) |
| `project` | a Referat or project: its module rests in every plan of his days and is planned alone on its own minutes (`docs/concepts-project.md`) | the same rule (the derived `project`, `src/lib/concepts/concept-project-scope.ts`), and `src/lib/concepts/concept-plan-load.ts › loadPlanData` filters today's Runden and answers by the scope | none: it takes no minute of the day's budget and none of an upload's caps, so the term is C·u10 with or without one; its own load is bounded by its minutes a day. A project's caps and minutes were reasoned, never simulated |
| `sprint` | „Klausur-Sprint“: the module rests until 30 days before its exam, then it leaves his normal day and is planned alone in steps with no minute limit, what carries the exam first; after each of its Runden the team writes the deep questions the next hour lacks (`supplyMinutes`, `refillCalls`, `refillCallsPerDay`; `docs/concepts-sprint.md`) | the same rule while it waits (the derived `sprintWaits`); running, `src/lib/concepts/concept-sprint.ts › planSprint` in the scope of `src/lib/concepts/concept-project-scope.ts`; never parked (`src/lib/concepts/concept-t1-only.ts › sprintOn`) | C·u10·sprint60, C·u10·late60, C·u10·sprint120, C·u10·late120 (one module at 60 or 120 minutes a day; „late“ is the normal planner started as late) |
| `catchUp` | „Aufholen“: what the night parked before he was ever asked it returns, and nothing of the module is parked while on. It rests no row | `src/lib/concepts/concept-catch-up.ts › restoreParked`, `src/lib/team/team-night-upkeep.ts › demoteChronicDebt` (`src/lib/concepts/concept-t1-only.ts › catchUpOn`) | C·u10·idle, C·u10·idle·aufholen, C·u10·idle·aufholen·t1only (his own term: nine weeks of uploads without a Runde, then daily from 2026-12-07) |

The registry the guard reads: `scripts/concept-semester-sim-variants.ts › LEVERS`.

## What follows a rest rule by itself, and what does not

Every planner and view reads ONE map (`src/lib/concepts/concept-t1-only.ts › readT1OnlySafely`: his switches with the past
modules merged in) through `› restsUnderT1Only` / `› withoutResting`. A resting row is no plan candidate, so the day's
minutes flow to the rows that are left, no question is written for it (the night authors from the plan's needs), it gets
no window, sweep, Teil pull or debt line and is never demoted. Nothing is written: switching back returns every row as it
stands.

Not following by itself, so check it when you add a rule: the caps of an upload (they read minutes and uploads a week,
never the scope), the simulator (it models only what `LEVERS` names), and a NEW reader of `ConceptMemory` that plans or
counts (it must filter with `withoutResting`; the readers are listed in the header of `concept-t1-only.ts`). A NEW reader
of today's Runden, attempts or minutes must also say whose day it reads — his, or a project's or running sprint's
(`src/lib/concepts/concept-project-scope.ts › inScope`): the rest rule covers memory rows only.

## Before you change a lever, or add one

1. Find its row above. A new lever gets a row here and in `LEVERS`; a new rule that rests rows goes INTO
   `restsUnderT1Only` — never a filter in one reader — and its name into `SCOPE_RULES`.
2. Model it in the simulator: a variant on the „C·u10“ timetable (a `Variant` flag read where the app's rule acts), or a
   `why` in `LEVERS` that says what stands in for one.
3. Run it beside the base, at his load: `npx tsx scripts/concept-semester-sim.ts --seeds 24 --only "C·u10,<your variants>"`.
   Read T1 recall on exam day, T1 overdue at the exam, Kern at target and T1 kept per upload. A lever may cost at most the
   tolerance `tests/test-concept-algorithm.ts › TOLERANCE` gives it; raise a tolerance only with the owner's word.
4. Write the numbers into the lever's own doc and, when a default changed, why the old value lost.
5. `node tests/run.mjs conceptsim conceptt1only conceptcontracts conceptwindow conceptplandb`.

## What the simulator found (24 seeds, 2026-11-24)

| variant | T1 recall on exam day | T1 overdue at the exam | T1 kept per upload | Kern at target |
|---|---|---|---|---|
| C (6 uploads a week) | 95 % | 2 % | 22.5 | 92 % of 282 |
| C·u10 (his 10 a week) | 90 % | 7 % | 16.0 | 91 % of 468 |
| C·u10·sc100 (every exam ticked) | 89 % | 8 % | 15.9 | 91 % of 468 |
| C·u10·sc100·case (…and a ticked case for EVERY Kern, the upper bound) | 91 % | 8 % | 16.2 | 93 % of 468 |
| C·u10·t1only | 92 % | 7 % | 16.3 | 91 % of 468 |
| C·u10·past3 (three past semesters, only Kern back) | 88 % | 10 % | 15.3 | 90 % of 468 |
| C·u10·past3all (every past row back, before the rule) | 94 % | 3 % | 9.7 | 88 % of 318 |

- Ten uploads a week cost 5 points of T1 recall against six: the term is at capacity, so a lever that adds reviews shows
  here first. `format.examShareTerm` 0.5 (more ticks in term) cost 4 more points and doubled the overdue T1; at 0.3 — the
  term cap, the exam's own share only from two weeks before the exam — it costs 1.
- Every past row returning took 40 of his 111 minutes a day after three semesters: the caps then kept 9.7 T1 facts an upload
  instead of 16 and a third fewer Kern. With only Kern back it is 4 minutes (`› pastMinutesOf`, a prior: one review per
  `memory.maxIntervalDays`, a miss two more).
- „Fall zum Ankreuzen“ at its upper bound helps at his load: the typed deep refreshes the exam weeks dropped for lack of
  minutes (268 a term in „C·u10·sc100“) are ticked in half a minute instead (23 dropped), so Kern recall on exam day rises
  94 % → 95 %, Kern at target 91 % → 93 % and T1 recall 89 % → 91 %, with 13 % fewer deep items. His real share of Kern with
  a twin lies below 1, so the effect is between the two rows.
- A tick is one question (`src/lib/concepts/concept-session.ts › criterionStatus`): the app asked a correctly ticked unit a
  second time the same day, typed and mandatory, until 2026-11-24 — the simulator never did, so its rows above describe the
  app only since that fix (`docs/concepts-format.md`).
- Open: at 10 uploads a week the overdue T1 (7 %) is over the 5 % the six-upload tuning held. No lever was moved for it.

## „Aufholen“ in his own term (24 seeds, 2026-11-28)

He uploaded from week 1 and opened no Runde for nine weeks; the variants start daily study on 2026-12-07.

| variant | T1 recall on exam day | T1 overdue at the exam | T1 kept per upload | Kern at target |
|---|---|---|---|---|
| C·u10 (a Runde every day, for scale) | 90 % | 7 % | 16.0 | 91 % of 468 |
| C·u10·idle (nothing restored: the app before the switch) | 44 % | 61 % | 7.9 | 53 % |
| C·u10·idle·aufholen („Aufholen“ in every module) | 73 % | 43 % | 13.1 | 47 % |
| C·u10·idle·aufholen·t1only (…and „Nur T1“) | 76 % | 40 % | 13.6 | 49 % |

- Without the switch the nights park his T1 facts while he is away, and the sweep days return at most
  `window.t3PerModuleDay` a module and day, asked once: 61 % of the T1 facts are still open at the exam.
- „Aufholen“ buys 29 points of T1 recall on exam day and costs 6 points of Kern at target: the returned facts take
  breadth minutes, and the late Kern lose deep turns (week 12–16 Kern at depth ≥ 3: 77 % → 55 %). „Nur T1“ beside it gives
  2 of those points back and 3 more of recall.
- It does not undo the weeks: 43 % of the T1 facts are still open at the exam, because the backlog is larger than the days
  left (in January the planner leaves about 850 minutes of intake a study day unplanned). The intake cap and his minutes
  hold — nothing is forced into a day.
- The day view's projection reads 14 points under the simulated recall in these variants (59 % against 73 %): it counts a
  unit not yet learned as zero. Not corrected.
- Off — the default — nothing changes: „C·u10“ is the app without the switch. The guard pins the pair
  (`tests/test-concept-algorithm.ts › CATCH_UP`: at least 15 points of T1 recall, at most 10 of Kern).

## „Klausur-Sprint“ (24 seeds, 2026-12-29)

One module started 30 days before its exam: with 60 minutes a day the sprint reaches 88.3 % T1 recall on exam day, the
normal planner on the same days and minutes 79.7 % (but 41 % of the Kern at a case, the sprint 1 %); with 120 minutes 97.0 %
against 94.2 %. The table, the other minutes and
the two dials: `docs/concepts-sprint.md › "What the simulator found (24 seeds, 2026-12-29)"`. Off — the default — „C·u10“
is the app without the switch. The guard pins the 60-minute pair (`tests/test-concept-algorithm.ts › SPRINT`).
