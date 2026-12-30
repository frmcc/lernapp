# Konzept-Lernen — dials, planner (engine `team`)

How the team engine decides WHEN something is asked and HOW MUCH fits a day: the memory dial,
the depth dial, the study calendar, the minute planner, the Runden. Every module here is pure
(no database, no clock, no model call) and takes its numbers as a slice of
`src/lib/concepts/concept-policy.ts › CONCEPT_POLICY`, so `scripts/concept-semester-sim.ts`
runs these exact rules under varied policies. The database side lands with the phases that
store it (P6, P8); the exam layer and the mocks, their database side included:
`docs/concepts-exam.md` (P12); the depth dial: `docs/concepts-depth.md` (P16). Queue and roles:
`docs/concepts-team.md`; hub: `docs/concepts.md`; the ladder engine's scheduler: „Leiter-Engine“ below.

## Überblick

- **Study days.** Every function counts integer day numbers (days since 1970-01-01, the
  numbering of `src/lib/concepts/concept-days.ts › berlinDayNumber`); a study day starts 04:00
  Berlin (`› studyDayNumber`). `src/lib/concepts/concept-calendar.ts` converts ISO dates with
  pure UTC arithmetic and never imports `concept-days.ts`, so client code may use it.
- **Both dates** (root rule 4). The dials return a raw gap; the caller levels it into the
  pristine ladder day (`src/lib/concepts/concept-memory.ts › levelLadderDay` = `ladderDueDate`)
  and derives the due day (`› deriveNextDay` = `nextReviewDate`) from the study-day mask and the
  exam layer's window and pull days. A mask change, an exam or a window re-plan writes only the
  derived day; deleting the exam restores next = the masked ladder day exactly. A sweep-only
  unit waiting for its exam carries a floor (`› sweepFloorDay`, `MemoryDecision.floorDay`):
  neither levelling nor the mask moves it back to the exam day or before. Every derive of a
  stored row passes `› derivedFloorDay` (that floor, else the exam snap).
- **Deferral is view-only.** The planner never writes a date: what does not fit today is listed
  as dropped and stays due. A unit leaves spaced recall only as chronic debt
  (`src/lib/concepts/concept-minutes.ts › chronicDebt`, run by the night).
- **One constants object.** Every default below is a `CONCEPT_POLICY` value (the decision
  values are pinned in `conceptcontracts`); the few inline constants a module keeps are named
  in its section. The keys marked [P3b] there (Kern cap, fact caps and roles, depth levers,
  targets, exam snap, projection, planner levers) and [P3c] (the adaptive Kern cap, the T1
  budget with the core facts on top, the core's intake criterion, the projection's
  calibration) were set from the semester simulation; its variant `O20` restores decision
  20's values. [P3d] marks the retune for the owner's budget: the calendar, the Kern-3 step,
  the T1 range, the T2 role and depth-4 slots by the minutes per upload (`› factRoleOf`,
  `› fullSlotsOf`; each upload's run carries both,
  `src/lib/quiz/team-knowledge-io.ts › UploadRunCaps`), intake, lanes and Saturday
  integration; variant `C·P3c` restores every P3c value. [P9b] marks the Hämatologie fixes:
  the T1 budget split by content pages up to a ceiling per upload (`facts.t1PageShare`,
  `t1UploadCeiling`, `src/lib/concepts/concept-policy.ts › pagesPerWeekOf`; variant `C·evenT1`
  restores the even split), T3 per content page, figure taps per picture-body page; [P9b review]
  the T2 facts split by the same pages (`facts.t2PageShare`, `t2CapRange`; `C·evenT2` restores
  the flat T2, `C·evenT1` both even splits).
- **Engine switch.** These rules serve engine `team` only (`AppConfig.conceptEngine`, see
  `docs/concepts-team.md` › Überblick); the ladder keeps its own scheduler („Leiter-Engine“ below). How his existing
  ladder concepts cross over and back: `docs/concepts-transition.md › "Umstieg und Rückweg"`.

## Gedächtnis (memory dial)

`src/lib/concepts/concept-memory.ts`, slice `CONCEPT_POLICY.memory`. One memory state per unit
(a fact, a set, a Kern concept's core, a procedure).

- **Stability S** in days (recall 90 % after S days). `› decideMemory`: a success multiplies S
  by the confidence (sicher 2.5, unsicher 1.6, geraten 1.2; single choice at most 1.3) on the
  elapsed time clamped to [S/2, 2S]; S never shrinks on a success. A miss keeps a quarter,
  counts a lapse and relearns the next study day; ≥ 4 lapses make a leech, whose next form is
  a discrimination item when a confusion was recorded. No demotion.
- **Gap** = `› intervalFor`: the interval at which predicted recall (`› predictedRecall`,
  0.9^(elapsed/S)) falls to the day's target, capped at 120 days. Targets
  (`src/lib/concepts/concept-window.ts › targetFor`): `memory.termTarget` in term and
  `memory.examTarget` from the run-up, each for high units (T1, sets, cores, procedures), T2
  and T3; dormant `dormantTarget`, or `successorTarget` for high units of a module with a
  successor. Read on the decision day, never bulk-rewritten.
- **Exam snap** (`› examSnapDay`, `memory.examSnapDays`): a high unit whose ladder day falls
  in the last days before E (the eve serves only relearn) is due from E + 1 while R(E) stays
  within `examSnapMargin` of the target. A floor of the derived day only: the ladder day never
  moves, so deleting or moving the exam restores the plan.
- **Roles** (`src/lib/concepts/concept-policy.ts › factRoleOf`, `facts.t2Role` / `.t3Role`): T1
  spaced recall; T2 spaced while the upload's minutes per upload (its 7 days' minutes ÷ uploads
  a week) reach `t2SpacedMinutesPerUpload`, else recognition sweeps (t2Role "adaptive" [P3d];
  `UploadRunCaps.t2Spaced` → `concept-memory-store.ts › NewUnit.t2Spaced`); T3 the card and
  library only, [P9e, FID-7] no upload total, at most `t3PerPageMax` (12) from one page. T1 per upload: `› t1CapOf` from the next 7 days' minutes,
  [P9b] split by the upload's content pages (`UploadRunCaps.contentPages`) over his pages a week
  (`› pagesPerWeekOf`, the same weeks as `› uploadsPerWeekOf`) up to `facts.t1UploadCeiling`
  — without a page count evenly by uploads a week —, smaller for a late upload; [P9b review] T2 per
  upload `› t2CapOf`, the week's T2 facts split by the same pages in `facts.t2CapRange`
  (`UploadRunCaps.t2Cap`). His figure taps
  an upload: `figureFactsPerLecture` + `figureFactsPerPictureBodyPage` per picture-body page
  (`src/lib/concepts/concept-knowledge.ts › factCapsOf`). [P9b] Nothing is demoted: a builder
  holds what exceeds its call's rooms, and the upload's one settle
  (`src/lib/concepts/concept-settle.ts › settleTiers`; its order:
  `docs/concepts-settle.md › "Stufenabgleich (settle)"`) ranks every fact once and drops only
  there (`cap:<tier>`); the same facts in any builder order get the same tiers. [P9c, FID-5] Every
  memory row an upload introduces counts inside its tier's cap: only the Kern core row (with a core
  to ask: `src/lib/concepts/concept-fact-rows.ts › hasCoreToAsk`, P9d review) and a Kern
  unit's first core fact of each core facet (`src/lib/concepts/concept-facts.ts › isCoreFactOf`:
  never an example, a step, a set member — [P9g] but a definition line — or [P9d] an overview line) stay on top of T1, within the
  unit's room (`facts.perKernUnit`) — [P9d, FID-6] a set-like Kern's list row instead, [P9e] on top
  too —; [P9f, call 3] a Kern's only askable core fact has no row, its core row carries it; further core facts rank inside. A list he recalls
  by name is ONE set row at the run's price in slots of its tier (`src/lib/concepts/concept-set-price.ts › setRowSlotsOf`:
  `facts.setRowSlots` until he has `planner.measuredMinSamples` set answers, `› setRowSlotsFor`) and one slot of its unit ([P9d] its
  claim members rank apart, a slot each); its bare
  members get no row of their own (`src/lib/concepts/concept-fact-rows.ts › setRowPlan`), only a
  member stating a claim of its own does (`src/lib/concepts/concept-facts.ts › isRowMember`), and
  one the list recall never asks (P9c review, `src/lib/concepts/concept-fact-rows.ts ›
  memberRowsOf`); any other set's members are plain facts. `src/lib/concepts/concept-memory-store.ts › retireMemberRows` mutes the P9b engine's rows
  by the same rule (P11, once per user before the first plan; muted only, both dates and a set
  row's tier kept); every card commit reconciles a unit's set and member rows both ways by it
  (`src/lib/concepts/concept-row-reconcile.ts › reconcileSetRows`: muted only; a member's cue
  follows its row).
- **First weeks** [P16, owner's hand-over 2026-10-14]. Before his first completed upload week `› uploadsPerWeekOf`
  and `› pagesPerWeekOf` (both unchanged) fall back to max(modules with an exam ahead, his active modules) uploads a
  week, × `facts.referencePagesPerUpload` (42) pages: `src/lib/quiz/concept-team-intake.ts › activeModulesOf` counts
  the distinct modules of his `ConceptModuleProfile` and `ConceptLecture` rows of `AppConfig.currentSemester` plus the
  upload's own, at least 1, and `› uploadCapsFor` passes the larger number; a completed upload week still wins. One
  module = as before; with three, a 16-page deck at 780 minutes a week gets 13 T1 instead of the ceiling 40. The
  minutes per upload follow, and with them `fullSlots`, `t2Spaced` and `t2Cap`, exactly as when he enters exams for
  those modules — which is why the go-live checklist asks for the Klausur dates first.
- **Intake.** A new unit enters review after `intakeCriterion` correct production answers in
  one Runde (T1 2, else 1; a Kern core `intakeCriterionCore` 2 on its quick intake item, 1 on
  a deep item; `› intakeCriterionFor`); an intake miss is no lapse. `› intakeDayFor`: T1 the study day after
  the upload, spaced T2 staggered 2–5 days, sweep-only units none. The planner decides when
  intake really happens (at most `planner.intakeCap` units a day).
- **What moves memory.** Only the first graded spaced attempt of a study day (`same_day`
  otherwise), a window refresh too; requeues inside a Runde feed the criterion only
  (`in_session`); „Ich meinte das“ is a weak event (no growth, no lapse, due the next study
  day) that replaces the day's lapse. A mock never grows stability: a success is a weak event
  (the next interval at the unchanged S), a miss a lapse („kommen ab morgen in deine Runden“).
  An answer graded after a review of a later study day (a regrade, a resumed run) moves nothing
  (`stale`, `src/lib/concepts/concept-memory-store.ts › reviewUnit`); the replay leaves it out too
  (`src/lib/concepts/concept-memory-events.ts › attemptHistory`).
  `› climbContextOf` names the context, `› effectiveConfidence` the confidence (a deep item's
  tap, a quick item's „geraten“ flag; answer time is never an input).
- **Form.** `› pickForm` is deterministic per unit and day: production (reverse or forward cue,
  set, stage item, core) until the first production success; then single choice on the closed
  share, „Stimmt das?“ statements on their share of eligible facts, else forward ↔ reverse.
- **Replay.** `› foldMemory` replays events for appeals, reports and overrides, seeded by
  `› newState` or, for adopted ladder concepts, `› seedCoreFromLadder`.

## Tiefe (depth dial)

`src/lib/concepts/concept-depth.ts` — targets, climb, depth 1 by the core, dueness, routes, the run-up, procedures: `docs/concepts-depth.md` (split along the size cap, P16).

## Lernkalender (study calendar)

`src/lib/concepts/concept-calendar.ts` (contract types + functions), stored as JSON in
`AppConfig.conceptCalendar` (`› serializeCalendar`, `› parseCalendar` tolerant, never throws).

- **Base week** `CONCEPT_POLICY.calendar.weekdayMinutes` (the owner's budget, P3d): 120 Mon–Sat,
  60 on Sunday (a light review day).
- **Periods**, derived from the term (`› TERM_WS2026`) and this term's exam days on every read,
  so a moved exam moves them: `xmas` (≤ `xmasMinutes` a day, off days `› DEFAULT_OFF_DAYS`) and
  exam time at `examMinutes` every day: `exams` from the day after lectures to the last Klausur,
  and `examprep` for lecture-free days (the break) ≤ `examLeadDays` before a Klausur. The one-tap
  proposals are gone; a stored `january`/`runup` period or accepted id is ignored. The stored
  JSON keeps only his choices (weekdays, his own periods, off days, sick range).
- **Budget** (`› budgetFor`): 0 on exam days, off days and the sick range; else the
  latest-starting covering period; else the base week. A study day has minutes > 0
  (`› isStudyDay`).
- **Mask** (`› maskBefore`, `› maskBeforeBy`): a due day on an off day moves to the study day
  before it, never before the day after the last review, else to the next study day.
  `› nextStudyDay`, `› addStudyDays`, `› studyDaysBetween` count study days.
- **Dueness** [P16, P14 visual OPEN]. The planner compares study days: a unit is due when the Berlin day of its stored
  `nextReviewDate` (`src/lib/concepts/concept-days.ts › berlinDayNumber`) is on or before today's study day
  (`› studyDayNumber`, from 04:00 Berlin; `src/lib/concepts/concept-plan-candidates.ts › planCandidates`). A date
  written for tomorrow is not due at 00:30 or 03:59 and is due from 04:00, across DST too. A unit answered today whose
  in-session criterion is still open stays in today's plan (`src/lib/concepts/concept-plan-load.ts › loadPlanData`,
  `open`) — by design: the P14 visual check's „planned again at 00:56“ was this reopen, not a calendar-day compare.
  OPEN for the owner: a confident error's „kommt morgen zuerst“ beside that same-day reopen.
- **Edits** (`› applyBudgetPatch`): weekdays clamped 0–240, `offToday` toggles today (the route takes only
  `false` since „Heute frei nehmen“ went, 2026-11-03).
  The Kern cap is not a calendar field
  (`src/lib/concepts/concept-policy.ts › kernCapOf`; with `kern.adaptive` it follows the
  upload week's weekday budget, `› weekdayBudgetOf`, stepping at `kern.adaptiveSteps`).

## Minutenplaner (minute planner)

`src/lib/concepts/concept-minutes.ts › planStudyDay`, slice `CONCEPT_POLICY.planner`. Input:
today's candidates (dueness, minutes, recall, slack — built by the planner queries in P8);
output: planned items, dropped items with a reason, lane use, module floors, intake and debt.

1. **Minutes left** B = budget − minutes done. Mandatory whatever B: today's mock, window items
   of a module whose exam is ≤ 3 days away, relearn items, a Kern's core intake
   (`planner.kernIntakeFirst`); the excess shows as „{o} Min über
   Budget (Pflicht)“. On a module's eve only its relearn items, ≤ 30 minutes. A day with no
   minutes plans nothing but today's mock (an accepted weekend mock proposal may fall on a day off).
2. **Module floors near exams**: every module with an exam within 21 days reserves 10 % of the
   rest for its own items (together ≤ 80 %); in the last 7 days before the soonest exam its
   module takes ≤ 50 % (K-L4), lifted only when nothing else is left to plan.
3. **Lanes** by `planner.laneShares`, unused minutes flow to lanes with demand; depth keeps
   ≥ `planner.depthFloor` of the rest. Breadth: relearn and confident errors → T1 reviews → T1
   intake (modules round-robin) → T2 reviews → T2 intake; T3 only inside its sweep window.
   Depth: routes → exam-near modules → Kern by `src/lib/concepts/concept-depth.ts ›
   depthOrderKey` (`depth.laneOrder`) → recent first deep items → maintenance (exam-near only
   with `planner.examNearMaintenance`). Format: single choice and statements, procedure stages, the weekly long answer,
   integration items on Saturday ([2026-10-20] none while `connections` is off; ≤ `planner.integrationSatMinutes`; with
   `planner.integrationFirst` [P3d] placed right after the module floors, before the lanes).
4. **Intake cap** `planner.intakeCap` units a day (a set or procedure counts 2); the rest is intake debt per
   module. A Kern whose first deep item does not fit drops as `deep_start` („Tiefe startet,
   sobald Platz ist“).
5. **First Runde** (`firstRunde`): an item still being written never lands in a module's first
   Runde; without a later Runde and a live item it drops as `no_item`, feeding the authoring
   demand.
6. **Conservation** (pinned): every candidate is planned or dropped exactly once. Drop order
   under load: T3 sweeps → T2 reviews → surplus breadth, never depth below its floor.

- **Priority** (`› planPriority`): relearn → exam-near → weak (below target − 0.1, or leech) →
  Kern → other → demoted (a dormant module while another exam is ≤ 21 days away).
- **Minutes** (`› estimateMinutes`, `› expectedMinutes`): the prior of
  `CONCEPT_POLICY.minutesPrior`, replaced by the median of the last 30 attempts of the form once
  there are 10 (clamped to 0.5–3 ×, `MEASURED_CLAMP`); reviews cost more at lower recall, deep
  items add a retry's 0.75 minutes on the fail share.
- **Chronic debt** (`› chronicDebt`): a T2 unit dropped on ≥ 7 study days, or waiting for
  intake ≥ 7 study days, becomes sweep-only (recognition before the exam, no spaced recall); a
  T1 fact too once it waits for intake `planner.t1IntakeDebtStudyDays`.
- **Focus** [2026-10-27] (`docs/concepts-attach.md`): an item of a spaced fact or set
  row his attached Kontrollfragen or seminar (or a module's seminar, 2026-11-05) put in front (`src/lib/concepts/concept-memory-events.ts › isForegroundRow`:
  `fg`, `up`, `add`; a spaced T3 row too, read by the flag, never its tier) carries `PlanItem.focus`: Kern's band in
  `› planPriority` (3) and the high breadth slots in `› laneOrder` (its reviews with T1 reviews, its intake with T1
  intake). Such a row is never chronic-demoted, and a row the focus changed (`focusAt`: a restore or release) counts its
  overdue days only from then (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`), so a detach never demotes the
  backlog the focus caused. A `bg` row is no debt in the day view (list and recent count); an answered `up` or `add`
  release stays spaced, a plain row. Without a focus every key and plan is today's (`conceptattach` pins them).
- **Modul pausieren** [2026-11-24]: the entry's switch resting every row: `docs/concepts-exam.md`.
- **Aufholen** [2026-11-28]: the entry's switch that rests nothing — every „on“ brings back what the night parked
  before he ever answered it, and while on the night parks nothing of the module: `docs/concepts-exam.md`.
- **Nur T1** [owner, 2026-11-01] (`src/lib/concepts/concept-t1-only.ts`): his switch under „Lernumfang“ in a module card's
  „Prüfung & Profil“ (`/api/concepts/scope`), stored per module key in `AppConfig.conceptT1Only` (null = as always). While
  on, a row of the module that is neither a core, tier T1 nor a focus row of his Kontrollfragen or seminar
  (`src/lib/concepts/concept-memory-events.ts › isForegroundRow`) rests: no candidate
  (`src/lib/concepts/concept-plan-load.ts › loadPlanData`), window, sweep or Teil pull
  (`src/lib/concepts/concept-dial-schedule.ts`), no debt line or exam-row unit, never demoted. Mocks, retries, started
  Runden stay. No memory row is written: off plans every row again, and the kept entry's `at` restarts the chronic-debt
  clock (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`). „Nur Kontrollfragen“ (2026-11-11) shares entry and
  rule: `docs/concepts-attach.md › "Nur Kontrollfragen"`.
- **Dropped view** (`› droppedWhatOf`): each drop maps to one line of the day view's „Heute
  nicht eingeplant“ (`src/lib/concepts/study-views.ts › DroppedWhat`); a dropped sweep reads
  „Klausur-Wiederholungen“, never T2 reviews; the mock is never dropped.

## Runden, Prognose, Bedarf

`src/lib/concepts/concept-rounds.ts`.

- **Runden** (`› groupIntoRounds`): one module per Runde, about 11 minutes each, relearn first,
  ≤ 2 deep items, confusable pairs together (`› pairKeyOf`), lectures interleaved by
  `src/lib/concepts/concept-plan.ts › orderRound`. Key
  `"<semester>|<subjectMain>#<n>@<yyyy-mm-dd>"`, stable for the day; the keys of Runden already
  started today are skipped, so a re-plan never hands one out twice. Today's mock is its own
  Runde (`mock:<id>`), never inside a study Runde. Filled in priority order, a module's Runden
  often hold the same lecture mix on purpose: [owner, 2026-10-24] the desk tells them apart by
  one card per module and „Runde 1…n“ (`docs/concepts-desk.md › "Tagesansicht"`), never by
  changing this split; a key's #n is no number he sees. [owner, 2026-11-29] „Kurzstart“ (`shortFirst`, his desk switch):
  while no Runde was started today the day's first Runde is a short one (`› SHORT_FIRST`: at least 5 cards and about
  3 minutes, at most 12 cards and 6 minutes) — blocks of short cards only (live; a fact's or a Kern core's cue, a list, a
  tick, a statement — never a deep item, a calculation, a Verknüpfungsfrage or a long answer; pairs whole; relearn first,
  then priority; a block that would take it past 6 minutes waits) of the module whose short cards hold the day's best
  priority, and only where at least 3 cards of that module stay for later; a module that cannot fill the floor gives
  none. It takes the module's first key and ranks before every other Runde, the module's other blocks fall into Runden
  as always. The same planned items in all (`planStudyDay` is untouched); once any Runde was
  started the split is the usual one. Measured on the app's own path: five new T1 facts are ten answers (each asked
  twice, four cards apart; ≈ 4.5 min by the prior), five reviews five answers (≈ 1.3 min); three new facts would repeat
  after two cards, hence the floor. Off: the split exactly as before.
- **Prognose** (`› projectModuleRecall`): per module the recall on exam day of T1 facts, T2
  facts and Kern cores, R(E) = 0.9^((E − L)/S), with a scheduled review before E counted
  (S × 2 from that day). With `memory.projectNewAsZero` a unit not yet learned counts 0, so the
  day view never assumes the intake backlog gets done (the simulation reports the gap to the
  simulated recall). `› calibrationFactor` scales it per module by his observed ÷ predicted
  recall on graded spaced reviews, shrunk toward 1 by `memory.calibrationPriorReviews` and
  clamped to `calibrationRange`; below that many reviews the row reads „Schätzung“.
- **Bedarf** (`› authoringDemand`): what tomorrow's plan still needs written — deep slots,
  discrimination pairs, closed items, quick cues per lecture, and the fresh slots of mock
  blueprints (holdout is authored only there).
- **Budget hints**: `› budgetProposal` proposes „+15 min/Tag“ when due minutes exceed the budget
  × 1.2 on ≥ 5 of the next 7 study days (never applies itself); `› uploadLoadForecast` gives the
  upload's „≈ +N Min/Tag für zwei Wochen“. Both constants live in the module
  (`LOAD_PROPOSAL`, `EXPECTED_14D_MINUTES`).

## Klausur-Schicht und Probeklausuren

The exam layer (phases, profiles, window refreshes, sweeps, Teil I → II pulls) and the mocks, with their database side,
the profile store, the budget editor and their routes: `docs/concepts-exam.md` (split along the size cap, P12).

## Simulation und Suites

The semester simulation (`scripts/concept-semester-sim.ts`) and what each scheduler suite pins:
`docs/concepts-schedule-suites.md` (split along the size cap, P11).

## Begriffe

- **Tagesbudget** — his minutes for a study day (base week, periods, off days).
- **Lerntag-Maske** — the study-day mask: a due day on an off day moves to the study day before.
- **Gedächtnis-Stabilität** — S, the days after which recall of a unit falls to 90 %.
- **Fakten-Aufnahme** — a new fact's first Runde, until it is right `intakeCriterion` times.
- **Tiefe** — how far a Kern concept has climbed: 1 Erklären, 2 Abgrenzen, 3 Fall, 4 Transfer.
- **Kern** — the concepts of an upload that get deep items (cap per upload, `kern.capDefault`,
  raised with his minutes by `kern.adaptive`).
- Exam-layer terms (Fenster-Wiederholung, Klausurauffrischung, Klausur-Wiederholung, Modulprofil,
  Probeklausur): `docs/concepts-exam.md › "Begriffe"`.

## Leiter-Engine

Engine `ladder` only (the default; `AppConfig.conceptEngine`), moved verbatim from `docs/concepts.md` in P16; hub: `docs/concepts.md`.

### 5. Scheduler

Pure functions over integer Berlin day numbers; only `src/lib/concepts/concept-days.ts`
converts dates. A study day begins at 04:00 Berlin, as in Anki
(`src/lib/concepts/concept-contract.ts › STUDY_DAY_START_HOUR`): "today" of an instant (now, an
answer) is its study day, a stored date stays its calendar day, so a question dated D is due
from 04:00 on D and an upload at 00:30 gets its first questions that morning.

| Stufe | thinking step (from) | cue | answer | min |
|---|---|---|---|---|
| 1 Anker | recall + significance, first distinction (tag_1) | concept named | 2–3 sentences | 1.0 |
| 2 Verstehen | explain why/how, compare with the confusion partner, own example (tag_3) | concept + partner | 3–4 | 1.2 |
| 3 Unterscheiden | short vignette: assign, justify, rule out the partner (tag_7) | may be hinted | 3–5 | 1.5 |
| 4 Transfer | new case, the student recognises which concept applies (tag_21) | none | 4–6 | 1.8 |
| 5 Synthese | cold recall, synthesis, limits (tag_60 + mastery rules) | none | 4–6 | 2.0 |
| relearn | one rung lower, aimed at the exact error (retry_quiz_fail) | concept named | 2–3 | 1.0 |

Harder means a harder thinking step and fewer cues, never a longer answer. A question is at
most 60 words (vignettes 80); calculations at most 3 small-number steps.

- **Gaps into a Stufe:** 1 → 1 day, 2 → 3, 3 → 7, 4 → 21, 5 → 60; maintenance 180, then 365.
- **Pass** = cycle mean ≥ 80 % and no core gap (the floor v1's grading had, so Statistik stays
  comparable across the old rows; `src/lib/concepts/concept-ladder.ts › PASS_FRACTION`).
- **Outcomes:** up (next Stufe, lapse streak reset) · skip, only 2 → 4, when every question
  ≥ 90 %, the lapse streak is 0 and the last outcome was neither lapse nor relearned ·
  maintain at Stufe 5 (maintenance + 1; gap 180, then 365) · lapse → relearn phase, same
  Stufe, lapse count and streak + 1, maintenance back to 0, back in 1 day (< 50 % or core
  gap), 2 (< 65 %) or 3 (at least 2 for a leech); a failed relearn stays in relearn with a new
  angle · relearned → review phase, still the same Stufe; a re-test after
  max(1, round(gap into that Stufe / 3)) days (Stufe 1–5: 1, 1, 2, 7, 20) must pass before it
  climbs.
- **Questions per cycle:** 1; 2 from different angles for a tricky A at upload (≤ 3 per
  upload) and for the re-test of a weak A; 1 for a leech. A concept is decided only when
  every slot of its cycle is graded; an unanswered sibling stays due and is never scored.
  Slot state is the latest rev per (cycle, slot): a slot is question debt when it has no row
  or its latest rev is void. Every writer creates latest rev + 1 (0 when none), so a
  unique-key clash (`src/lib/db.ts › isUniqueViolation`: P2002 locally, Turso's raw constraint error in prod) means
  another writer already filled the slot. A void question
  (the grader's PROBLEM: yes) is left out of the cycle mean, replaced by the next rev in the
  same slot, and never costs a lapse or changes the concept.
- **Credit:** only the primary concept earns level credit; ride-along scores feed promotion.
- **B/C:** untracked, no dates. For every question at Stufe ≥ 2, code offers up to 3
  untracked, unmuted B/C candidates of the same upload (dependency and confusion partners
  first, then never-scored, then least recently ridden, B before C); the writer uses 0–2
  where they fit. Promotion when 2 of the last 3 ride scores are below 60, the concept is
  neither muted nor a SAME_AS repeat, and the upload has had fewer than 2 auto-promotions and
  has fewer than A-cap + 2 tracked concepts: tracked at Stufe 1, due tomorrow, its first
  question in the same batch's writer call. When only the caps block it, the library shows
  "Kandidat" with a manual "Einplanen". Ride scores (last 6) are cleared on every tracking
  change. "Nicht mehr abfragen" (muted) is sticky: never a candidate, never promoted.
  Untracking and "Einplanen" keep both dates and the open question, with no LLM call.
- **SAME_AS:** the inventory gets the module's known concept names (≤ 80), and mapping runs
  before the A-cap. A repeat of a tracked concept is stored as B, untracked, with a pointer
  and its original rank, and rides along instead of being scheduled twice. It never promotes
  itself: when its rides meet the promotion rule, the tracked target's ladder is shortened to
  min(ladder, today + the lapse gap of the ride mean), both dates rewritten by
  compare-and-set, and the repeat's ride scores cleared. Deleting the original's lecture
  re-tracks every repeat whose original rank was A (Stufe 1, due tomorrow, as question debt).
- **Dueness:** server-side: tracked and next date before the next study day's date.
- **Daily plan:** budget = cap − questions graded today; cycles are atomic; priority:
  half-decided and relearn cycles → exam pulls within 3 days (never deferred) → rank A →
  promoted → user-tracked → lower Stufe → more overdue → older lecture. Deferral is
  view-only (no date written). Rounds of about 10 per module, lectures interleaved, the two
  questions of one concept never adjacent.
- **Load levelling:** gaps ≥ 7 days land on the least-loaded day within ±10 % (at most ±5).

**Exam planner.** v1's exam rule (removed 2026-11-29) re-applied its one-third
cap after every review, so every module was due daily in the last days before a Klausur; v2
never reused it. E is the module's next exam strictly after today. Per exam a tracked
concept gets at most two pulls, and only while its ladder date is on or after E (a concept
whose ladder date falls before E gets none): one final refresh on the earliest free day in
[E − 7, E − 1] (extending back to E − 14 when full, never before tomorrow), and at most one
consolidation, only when its last review also lies more than 14 days before E (target: the
midpoint of the last review and E − 7, nearest free day within ±3; placed after every refresh
of the run, skipped without a slot). One planner places every exam-driven date, at most 12
pulls per module per day, weakest and lowest Stufe first; concepts without a free day are
listed, never crammed. Minimum distance from a review by Stufe: 1, 2, 3, 4, 5 days. A
concept decided on a day in [E − 7, E) with no refresh planned counts as refreshed. A pull
whose day has arrived is due and is never moved later; after a consumed refresh only the
plain ladder applies. An exam date corrected by ≤ 3 days keeps consumed pulls. The planner
never writes `ladderDueDate`; deleting the exam restores both dates. After an exam passes,
the next deck read re-plans its module.

**Workload.** At about 11 uploads a week and 75 % pass, steady-state demand ≈ 9 × A-cap
questions a day (6 → ~54, cap 60; 8 → ~72, cap 80). A free A slot goes to the B concept that
at least two A concepts build on (`src/lib/concepts/concept-ladder.ts › PREREQUISITE_MIN`).
The tracked count per upload is the lever; a 7-day load-vs-cap meter suggests lowering the A-cap after deferrals on 5 of the last
7 days, never automatically.
