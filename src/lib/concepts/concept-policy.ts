/**
 * Every tunable number of the Konzept-Lernen team engine, in ONE object (docs/concepts-team.md).
 * Modules import it or take a slice as a parameter (`policy: ConceptPolicy["memory"]`) and
 * never keep their own copy of a value, so the semester simulation can run the real modules
 * under varied copies and a change of a default is one edit here. `tests/test-concept-contracts.ts` pins the owner's decision
 * values, so a change is always deliberate.
 *
 * Pure: no value imports. Units are in the key (…Ms milliseconds, …Days calendar days,
 * …StudyDays study days, …Minutes minutes, shares 0–1). Values marked [J] are priors that
 * measurements (the semester simulation, the team preview runs on real lectures) replace;
 * [P3b] marks the load and depth levers the semester simulation tuned (60 seeds, 2026-09-26),
 * whose variant "O20" restores decision 20's values for comparison; [P3c] the orchestrator's
 * P3b-review fixes, re-measured the same way; [P3d] the retune for the owner's budget (120 a
 * day, 240 in exam time), whose variant "C·P3c" restores the P3c values; [P9b] the fixes from the
 * Hämatologie run (2026-09-28) and the orchestrator's decisions on it (2026-09-29): T1 split by
 * content pages, T3 per content page, the transcription call — variant "C·evenT1" restores the
 * even T1 split; [P9c] the FID-5 decision (2026-09-30): every memory row inside its tier's cap, a
 * named list one set row — variant "C·P9b" restores the P9b load.
 */
import type { CardKind } from "@/lib/concepts/concept-facts";

// SECTIONS (grep "^// §"): §1 the policy object · §2 its widened type · §3 caps and budgets read from it

// §1 the policy object

export const CONCEPT_POLICY = {
  version: 1,
  /** Kern concepts per upload (AppConfig.conceptKernCap via `kernCapOf`: null = capDefault,
   *  clamped; topics beyond the cap get none). 2 [P3b]: Kern 3 fails week 12–16 at the default budget.
   *  [P3c] With `adaptive` and no stored choice the cap follows his weekday budget: the largest
   *  step whose `weekdayMinutes` the upload's week reaches (`weekdayBudgetOf`), never below
   *  capDefault. [P3d] Kern 3 from 90 minutes (Kern 3 at Mon–Sat 75 overruns January's budget,
   *  114 %); no Kern-4 step: on top of the depth-4 slots Kern 4 fails demand at 120 (115 %) and
   *  T1 overdue at 150 and 180 (5.1 %, 5.0 %). */
  kern: { capDefault: 2, capMin: 1, capMax: 6, adaptive: true, adaptiveSteps: [{ weekdayMinutes: 90, cap: 3 }] },
  /** Fact caps per upload (a "lecture" = one upload): [P9b] a builder holds what exceeds its
   *  call's rooms and the upload's one settle (`concept-settle.ts › settleTiers`) places every fact
   *  against these caps, dropping only there. Roles (`factRoleOf`) [P3b]: T1 spaced recall, T2
   *  recognition sweeps before the exam only ([P3d] spaced by the minutes per upload), T3 on the
   *  card and in the library only. [P9c] Every memory row an upload introduces counts inside its
   *  tier's cap (a set row at setRowSlots); only a Kern unit's core row and the first core fact of
   *  each core facet are T1 on top of it (P3c: every core-facet fact). */
  facts: {
    t1PerLecture: 10, t2PerLecture: 10, t3PerLecture: 15, perKernUnit: 10, perUnit: 5, setMembersMax: 12,
    perBuilderCall: 16, figureFactsPerLecture: 5,
    /** The T1 cap (`t1CapOf`) [P3b]: ⌊the next 7 days' minutes ÷ (uploads a week ×
     *  t1BudgetMinutesPerFact)⌋ in t1CapRange (the rate from the last t1RateWeeks weeks with an
     *  upload, `uploadsPerWeekOf`); an upload ≤ t1LateDays days before its exam keeps
     *  max(t1LateMin, t1LateShare × cap). The demoted rest is T2. [P3c] 7.25 minutes and the late
     *  0.2 × cap ≥ 1 leave room for the core facts on top: 7 non-core at 60/45 and 6 uploads, 5 at
     *  9 uploads, 9 at 75-minute weekdays (P3b's 5.75 and 0.4 × cap ≥ 3: T1 overdue 24 %).
     *  [P3d] The range reaches 25, so the cap follows the owner's budget: 17 non-core at 120/60 and
     *  6 uploads (P3c's upper bound 14 cut it at 14; fewer minutes a fact break T1 overdue at this
     *  budget: 5.75 → 10 %, 4.75 → 23 %). */
    t1Adaptive: true, t1BudgetMinutesPerFact: 7.25, t1CapRange: [4, 25], t1RateWeeks: 4, t1LateDays: 35, t1LateShare: 0.2, t1LateMin: 1,
    /** [P9b] With t1PageShare the week's T1 budget is split over the uploads by their content pages
     *  (`t1CapOf` with the upload's `contentPages` and `pagesPerWeekOf`), in [t1CapRange[0],
     *  t1UploadCeiling]: a 69-page deck keeps more than a 20-page one, the week's total stays.
     *  referencePagesPerUpload stands in for an upload without a page count (a run before P9b, the
     *  rate before his first completed week): the mean of the semester simulation's deck sizes
     *  (20–70 content pages, mode 36). The ceiling 40 is the largest the simulation confirms (60
     *  seeds, 2026-09-29): every ceiling from 20 to 40 keeps C and C·stress at 7/7, 40 still holds
     *  1 % of the > 50-page decks, and from 45 on no simulated upload's share reaches the ceiling
     *  (a 69-page deck at his budget and 6 uploads a week keeps 29; exam-time weeks reach 40). */
    t1PageShare: true, t1UploadCeiling: 40, referencePagesPerUpload: 42,
    /** [P9b] T3 is the library (no study minutes, only batched pro verification): at most
     *  t3PerPageMax candidates of one page go to verification (a sanity bound on a runaway table or
     *  builder, never on a unit's room). [P9e, FID-7] No upload total any more (the library keeps
     *  every verified fact; `concept-knowledge.ts › factCapsOf` leaves T3 unbounded), and 12 a page:
     *  at 8 the third Hämatologie run dropped 8 anchored candidates, 3 of them unique (p27 ×2, p57),
     *  and p33's Ig-class slide offers 13. t3PerLecture is read only by the simulation's T3-sweep
     *  variant (`scripts/concept-semester-sim-variants.ts`, „C·breadthO20“). */
    t3PerPageMax: 12,
    /** [P9b] Figure facts (his taps) each picture-body page of the upload adds to
     *  figureFactsPerLecture (`factCapsOf`): such a slide's facts take the figure path whenever its
     *  transcript fails or is illegible, and 5 slots for a whole deck lost the Hämatologie run's real
     *  figure facts (Should 2). */
    figureFactsPerPictureBodyPage: 1,
    /** [P9b review] With t2PageShare the week's T2 facts (t2PerLecture × uploads a week) are split
     *  over the uploads by their content pages like T1 (`t2CapOf`), in t2CapRange: a 42-page deck
     *  keeps t2PerLecture, the week's total stays. T2 10 for a 66-page deck left exam topics on T3
     *  (the Hämatologie replay: with its 15 the thresholds and a third Ig class reach T2 and the
     *  Leukozyten keep theirs; a defining kind ahead of breadth instead traded one for the other). */
    t2PageShare: true, t2CapRange: [5, 25],
    /** [P9c] A set he can recall by name (≥ 2 askable members, `team-items-reads.ts ›
     *  askableMembers`) is ONE memory row: setRowSlots slots of its tier's cap, plus one per member
     *  that states a claim of its own (`concept-facts.ts › isRowMember`), and one slot of its unit;
     *  its bare members get no row. 2 = a T1 set's planned minutes over a T1 fact's under the
     *  simulation's member-level student (7.3 against 3.3, × 2.2; 60 seeds, T1 overdue 1.9 %; at
     *  1.5 slots 4.1 %, at 2.5 2.1 %; above 2.5 the Hämatologie replay's E19 set drops to T3).
     *  Re-derive it from his medians once he has planner.measuredMinSamples set answers; the minute
     *  priors `set` and `intake_set` stay. */
    setRowSlots: 2,
    /** [P3d] t2Role "adaptive": an upload's T2 facts are spaced recall while its minutes per upload
     *  (the 7 days' minutes ÷ uploads a week, as `t1CapOf` reads them) reach t2SpacedMinutesPerUpload,
     *  else recognition sweeps (`factRoleOf`): spaced at 120/60 and 6 uploads (130 per upload),
     *  sweeps at Mon–Sat 90 (100) or 9 uploads a week (87). */
    t2Role: "adaptive" as "spaced" | "recognition" | "adaptive", t2SpacedMinutesPerUpload: 110, t3Role: "library" as "sweep" | "library",
  },
  /** The depth dial: target 3 (4 for ≤ `fullSlotsOf` Study/Theory/Method Kern of an upload;
   *  fullPerLecture 0 [P3b], by the minutes per upload [P3d]); one counted pass below depth 4,
   *  two on two study days into and at depth 4. */
  depth: {
    targetDefault: 3, targetFull: 4, fullPerLecture: 0, fullKinds: ["Study", "Theory", "Method"] as readonly CardKind[],
    /** [P3d] Depth-4 slots per upload (`fullSlotsOf`): with fullAdaptive the largest fullSteps
     *  `full` whose minutes per upload the upload reaches (never below fullPerLecture); none for
     *  an upload ≤ fullLateDays days before its exam (0 = no such gate). 2 at 120/60 and 6 uploads
     *  (130 per upload), none at Mon–Sat 90 (100); the 49-day gate keeps the Kern margins (without
     *  it Kern at target falls to 83 %, weakest module 76 %). */
    fullAdaptive: true, fullSteps: [{ minutesPerUpload: 110, full: 1 }, { minutesPerUpload: 125, full: 2 }], fullLateDays: 49,
    passesBelowFour: 1, passesAtFour: 2, fastPassPercent: 90, minGapStudyDays: 3, routeGapStudyDays: 1, freezeDays: 7,
    /** A Kern below depth 3 may still climb to 3 in E−7…E−2 [P3b]. */
    lateClimbToThree: true,
    /** [P3b] The depth lane's order key (`depthOrderKey`: "finish" = fewest passes left, then
     *  the older lecture); depth 1 credited by the core (`creditCoreRecall`: the intake Runde's
     *  success with creditAtIntake, else its first grown spaced recall), so the first deep item
     *  asks depth 2; a passed methods lens counts like a worked contrast; a failed worked
     *  contrast steps down only with stepdownOnWorkedFail. */
    laneOrder: "finish" as "slack" | "fifo" | "finish", creditDepthOneByCore: true, creditAtIntake: true, methodsLensCounts: true, stepdownOnWorkedFail: false,
  },
  /** The memory dial: stability growth by confidence, intake criteria, recall targets. */
  memory: {
    mult: { sure: 2.5, unsure: 1.6, guess: 1.2 }, closedCap: 1.3, lapseKeep: 0.25, initialStability: 1, maxStability: 365,
    maxIntervalDays: 120, growthBase: [0.5, 2], intakeCriterion: { T1: 2, T2: 1, T3: 1 },
    /** [P3c] Correct recalls that introduce a Kern core on its quick intake item in one Runde
     *  (successive relearning; decision 20: 1). A deep item introduces a core on one recall. */
    intakeCriterionCore: 2,
    termTarget: { high: 0.85, T2: 0.85, T3: 0.80 }, examTarget: { high: 0.90, T2: 0.90, T3: 0.80 },
    dormantTarget: 0.75, successorTarget: 0.85, intakeOffsets: { T1: [1], T2: [2, 3, 4, 5] },
    seedStabilityByStufe: { 1: 1, 2: 3, 3: 7, 4: 21, 5: 60 }, seedMaintenanceStability: 180, leechLapses: 4,
    /** [P3b] A high unit whose ladder day lies in [E − examSnapDays, E) is due from E + 1 while
     *  R(E) ≥ target − examSnapMargin (0 = off), a derive-time floor only [P3c] (`examSnapDay`:
     *  the ladder day never moves); the day view's projection counts a unit not yet learned
     *  (phase new or learning) as 0, so it never flatters him (`projectModuleRecall`). */
    examSnapDays: 2, examSnapMargin: 0.03, projectNewAsZero: true,
    /** [P3c] The projection's calibration from his results (`concept-rounds.ts ›
     *  calibrationFactor`): observed ÷ predicted recall on graded spaced reviews per module,
     *  shrunk toward 1 by this many reviews and clamped; below that many it reads „Schätzung“. */
    calibrationPriorReviews: 150, calibrationRange: [0.6, 1.1],
    /** [P9c] A set answer is recalled with every member of an ordered set or of one below
     *  setMissAllowedFrom members, one miss allowed from that many unordered members on
     *  (`concept-memory.ts › setHitsNeeded`); a partial answer is a miss. At 5 T1 overdue stays
     *  1.9 % (4.0 % under stress); every member always (variant „C·strict“, 99) gives 3.5 %, a set
     *  then costing × 2.6 a fact's minutes. */
    setMissAllowedFrom: 5,
  },
  /** Practice format: a labelled 20 % single-choice default until the exam profile is
   *  confirmed; statements are always available, outside the closed share. [owner, 2026-11-24]
   *  A confirmed profile's own closed share weighs in on top (`concept-profile.ts ›
   *  practiceShares`): examShareTerm of it in term, rising from examShareRampDays before the
   *  exam to all of it from examShareFullDays; statements rise to statementShareMax with the
   *  share judged statement by statement; a depth-4 slot needs an exam that is not all closed.
   *  examShareTerm 0.3 = the term cap: at his 10 uploads a week 0.5 cost 4 points of T1 recall on
   *  exam day (a tick grows memory by closedCap only, so reviews pile up), 0.3 none
   *  (`docs/concepts-format.md`, sim „C·u10·sc100“). caseTicks: „Fall zum Ankreuzen“ — a Kern's non-promoting deep
   *  turn is ticked on the closed share's draw when code could derive a case twin with caseMinPartners partner
   *  concepts (`concept-case-twin.ts`); off = the candidates as before. */
  format: {
    defaultClosedShare: 0.2, statementShare: 0.15, termClosedMax: 0.3, runupClosedMax: 0.6,
    examFormatDeepDays: 14, longAnswerOpenShare: 0.25,
    examShareTerm: 0.3, examShareRampDays: 21, examShareFullDays: 7, statementShareMax: 0.3,
    caseTicks: true, caseMinPartners: 2,
  },
  /** [owner, 2026-11-24] A past module — every exam behind him, or an earlier semester without an exam ahead — keeps only
   *  its Kern cores in his days ("kern"; "all": planned as before), and its T1 rows too while a module he still studies
   *  builds on it (`concept-past.ts › pastModulesOf`). A read-time rest: nothing is written. */
  past: { keep: "kern" as "kern" | "all", successorKeepsT1: true },
  /** The minute planner: lane shares, intake cap, near-exam floors, chronic debt, Runden.
   *  [P3d] Lanes 40/45/15 with a depth floor of 0.3 and intake 40 a day carry the owner's budget's
   *  larger T1/T2 intake and the depth-4 climbs (P3c: 45/35/20, 0.2, 30). */
  planner: {
    laneShares: { breadth: 0.40, depth: 0.45, format: 0.15 }, depthFloor: 0.3, intakeCap: 40,
    examNearDays: 21, examMandatoryDays: 3, weakMargin: 0.1, eveModuleMinutes: 30,
    moduleFloorShare: 0.10, nextExamCapShare: 0.50, floorsTotalMax: 0.80,
    chronicOverdueStudyDays: 7, intakeDebtStudyDays: 7,
    /** [P3d] A Saturday holds the week's integration items (weekly: 2 modules × 2 × 8 minutes; 15
     *  served one), planned before the lanes with integrationFirst (behind the format lane's other
     *  items they were left out from November on). */
    integrationSatMinutes: 32, integrationFirst: true, measuredWindow: 30, measuredMinSamples: 10, roundMinutes: 11, maxDeepPerRound: 2,
    /** [P3b] A Kern's core intake is mandatory; maintenance deep items rank as exam-near only
     *  with examNearMaintenance; a T1 fact still waiting for intake this many study days goes
     *  sweep-only (0 = never). */
    kernIntakeFirst: true, examNearMaintenance: false, t1IntakeDebtStudyDays: 10,
  },
  /** Daily minutes Mon..Sun, the Christmas break and exam time [P3d: the owner's budget,
   *  2026-09-26, supersedes the 60/45 week and the one-tap proposals]: term Mon–Sat 120, Sunday
   *  60 (a light review day); the break at most xmasMinutes a day; exam time — every day after
   *  the lecture period up to his last Klausur, and a lecture-free day ≤ examLeadDays before a
   *  Klausur — examMinutes every day (0 = the base week); exam days 0. He edits any day. */
  calendar: { weekdayMinutes: [120, 120, 120, 120, 120, 120, 60], xmasMinutes: 120, examMinutes: 240, examLeadDays: 14, maxDayMinutes: 240 },
  /** Exam-window refresh reviews in [E−from, E−to] and the pre-exam T3 sweeps (days before E). */
  window: { from: 10, to: 2, share: 0.6, t3SweepFrom: 21, t3SweepTo: 11, t3PerModuleDay: 12, teilPullDays: 5, teilPullMinutes: 15 },
  /** One mock per module (per Teil exam) in E−windowFrom…E−windowTo, closest to E−targetOffset. */
  mock: { windowFrom: 10, windowTo: 5, targetOffset: 7, perDay: 1, defaultMinutes: 60, blueprintLeadDays: 9, authorLeadDays: 7 },
  /** Inside a Runde: misses come back after 3–5 items; a new T1 fact must be right twice. */
  session: { requeueGap: [3, 5], maxRequeuesPerUnit: 4, criterionNewT1: 2, criterionDefault: 1, retryTries: 2 },
  /** Second grading of deep passes (100 % for fast passes and climbs into depth 4). */
  audit: { baseRate: 0.10, borderlineExtra: 0.10, transcriptPassRate: 0.5 },
  /** Weekly integration items: ≤ 2 modules a week × ≤ 2 items, never banked as holdout. */
  weekly: { modulesPerWeek: 2, itemsPerModule: 2 },
  /** [owner, 2026-10-20] Off: the week run (cross linker, „Verknüpfungsfragen“), „Zusammenhänge“, merge taps, a card's
   *  „Verwechslungsgefahr“ list; the night merges clear repeats (`concept-merge-auto.ts`). The upload Linker stays. */
  connections: { on: false as boolean },
  /** [owner, 2026-11-05] Off („bringt nichts, nur Komplexität“): no upload Linker call — c2 settles every lecture itself
   *  (`team-code-roles.ts › runC2`), the night revives no failed linker (`team-night-upkeep.ts › knowledgeRetries`), the
   *  build shows no „Verknüpfen“ step. Partners are the Reader's and builders' (one upload) and the linker edges already
   *  stored; a gap unit's same-name repeat gets the Reader's code SAME_AS (`concept-new-units.ts › placeNewUnits`). The
   *  week's cross linker stays behind `connections.on`; the graph back on wants this on too. */
  linker: { on: false as boolean },
  /** [owner, 2026-11-01] Off („ich vertraue der KI“): nothing asks for his „Stimmt“ on a figure fact or a fact read from a
   *  picture — no day lines, no first-use tap in the Runde, no „Abbildungen“ in the library; the night confirms figure
   *  facts itself (`concept-tracking.ts › trustFigureFacts`). „Nicht mehr abfragen“ still takes a wrong one out. */
  pictureTaps: { on: false as boolean },
  /** Off in this copy of the app: nothing looks for a lecturer's own check questions and objectives on the slides — an upload
   *  plans no goal reader (`src/lib/quiz/concept-team-upload.ts`), „Prüffragen der Folien nachlesen“ is not offered and the two
   *  strict switches („Nur Kontrollfragen“, „Nur Folien-Hinweise“) are gone: their requests answer 400. What the student
   *  attaches himself (docs/concepts-attach.md) works as before. */
  examCues: { on: false as boolean },
  /** ONE relearn call per study day across modules. */
  relearn: { targetsPerDay: 8 },
  /** The procedure stage dial: worked → faded → full, floor at faded once reached; a re-solve prefers a
   *  sub-task unseen for resolveGapDays. [P14] An Übungsblatt: sheetPages for both files of a sheet
   *  together (book §4.4 „≤ 30 pages“), sheetTasks the author's LIMIT a call. */
  procedure: { stages: 3, floorStage: 2, resolveGapDays: 14, sheetPages: 30, sheetTasks: 20 },
  /** [2026-10-19] The Hörsaal memo (docs/concepts-hall.md › "Step 2: Zum Merken"): the most pages of a deck that get a
   *  call, the words the prompt asks for, the characters code keeps of a runaway TEXT and PLAIN, and how often an open hall
   *  asks for the memos while they are written. [owner, 2026-12-30] `on` false („deactivate … for now“): no control in the
   *  Materialien, /hoersaal goes back to the Uni-Portal, its routes answer 403 and a memo still queued makes no call; decks,
   *  marks and memos stay as they are (docs/concepts-hall.md › "Switched off"). */
  hall: { on: false as boolean, maxPages: 120, memoWords: 80, memoMaxChars: 1_500, plainMaxChars: 400, pollMs: 8_000 },
  /** [owner, 2026-11-28] The team lead (docs/concepts-lead.md), the head tutor: one call a night at most, only when his
   *  inputs changed or after everyDays (0 = never by the calendar). Notes: per night for him and the team, the words the
   *  prompt asks for, days until one expires, open for him at most, days before a read one may reopen; what a call sees
   *  of its own notes (count, days back); days a settled row is kept. `on` false: no brief, no call, no row. */
  lead: {
    on: true as boolean, everyDays: 7, studentPerNight: 2, teamPerNight: 3, noteWords: 60, noteDays: 21, notesOpenMax: 3, reopenDays: 7,
    memoryNotes: 8, memoryDays: 30, keepDays: 180,
  },
  /** [owner, 2026-12-30] The tutors (docs/concepts-tutors.md): a module's tutor reads his answers of the last `windowDays`
   *  (≤ `answersMax`, one answer cut at `answerChars`), at most `modulesPerNight` modules a night and only those he answered
   *  in since (≥ `freshMin` new answers). A pattern counts for the authors from `firmQuestions` different questions on; a picture keeps ≤ `patternsMax`
   *  patterns and `grownMax` changes, an author reads ≤ `authorPatterns`. Follow-up questions: ≤ `followCandidates` a tutor
   *  may offer per module, about answers of the last `followDays` days; the head tutor picks ≤ `followPerNight`; one he has
   *  not met yet waits `followKeepDays` study days for his next Runde. They schedule nothing. `on` false: no call, no row,
   *  and every author's call as before. Unmeasured: set by judgement, no simulator models a tutor. */
  tutor: {
    on: true as boolean, modulesPerNight: 4, freshMin: 3, windowDays: 60, answersMax: 40, answerChars: 900, firmQuestions: 2, patternsMax: 4, grownMax: 2, authorPatterns: 3,
    followCandidates: 3, followPerNight: 2, followDays: 7, followKeepDays: 4, followFactsMax: 14, replyChars: 600,
  },
  /** [owner, 2026-11-30] A Referat or project (docs/concepts-project.md): a module of its own, planned alone on its own
   *  minutes a day (his choice within minutesRange, outside the day's budget; `max` projects an account keeps). A source's
   *  caps come from those minutes as an upload's come from his day's — its 7 days' minutes at ONE source a week, so 20
   *  minutes a day keep ⌊140 ÷ 7.25⌋ = 19 T1 facts a source — but Kern and depth have their own numbers: what he must
   *  explain freely is the Kern, and a presentation asks no ticked answer, so every source keeps `kernCap` Kern and depth 4
   *  is open to `fullSlots` of them whatever the minutes; T2 facts are always spaced (a project has no exam, so no sweep
   *  days would ever ask them). Unmeasured: no simulator variant models a project, and no real
   *  project had run when these were set. */
  project: { minutesDefault: 20, minutesRange: [5, 120], kernCap: 3, fullSlots: 2, max: 24 },
  /** [owner, 2026-12-29] „Klausur-Sprint“ (docs/concepts-sprint.md): a module he studies only in the last `days` before its
   *  exam, as much a day as he likes, to pass it. `stepMinutes`: what one plan offers him at a time (about three Runden; there
   *  is always a next step while something is left). `nightMinutes`: how much of the next day the night writes questions for.
   *  `aheadDays`: once everything due and new is through, units due within these days may come early, weakest first.
   *  `depthShare`: the part of a step that asks for understanding (deep questions). `depthCap`: applying (3) is the goal,
   *  transfer (4) is left out. `minGapStudyDays`: a Kern may take its next depth the next day (`depth.minGapStudyDays` in term).
   *  [owner, 2026-12-30] The writing between two sittings (`src/lib/team/team-sprint-refill.ts`): once the next step of today
   *  lacks a deep question, the team writes those the next `supplyMinutes` (two steps) lack; ≤ `refillCalls` calls planned at a
   *  time, none any more once the day's refills took `refillCallsPerDay` (all sprints together; the night still comes). */
  sprint: {
    days: 30, stepMinutes: 33, nightMinutes: 120, aheadDays: 7, depthShare: 0.35, depthCap: 3, minGapStudyDays: 1,
    supplyMinutes: 66, refillCalls: 4, refillCallsPerDay: 24,
  },
  /** Minutes per item form [J]; the median of measured attempts replaces a prior. */
  minutesPrior: {
    intake_T1: 0.9, intake_T2: 0.5, intake_set: 1.5, reverse: 0.25, forward: 0.5, set: 0.75, closed: 0.5, statement: 0.8,
    core: 0.6, cold: 0.6, deep_1: 1.75, deep_2: 2.0, deep_3: 2.75, deep_4: 3.0, chain: 5.0, route: 2.5,
    stage_1: 2, stage_2: 3, stage_3: 5, integration: 8, long_answer: 10,
  },
  /** The queue and its drainer: coalescing, lanes, slices, leases, kicks, parks. */
  team: {
    microCoalesce: 8, microHoldMs: 30_000, // [owner, 2026-10-23] D4: a practice micro grade's hold, concept-grade-hold.ts
    /** [P9i] Caps the Abo LOGINS a slice uses (own before shared), as when one lane was one login:
     *  each gets `sessionsPerLogin()` lanes (`src/lib/team/team-drain.ts › lanesFor`), so a slice
     *  runs up to maxAboLanes × that width Abo calls at once; pacing stays per login. */
    maxAboLanes: 3, sliceLaunchMs: 45 * 60_000, sliceHardMs: 55 * 60_000, taskLeaseSlackMs: 2 * 60_000,
    drainerLeaseMs: 90_000, drainerBeatMs: 20_000, pollStaleMs: 120_000,
    /** He is "sitting" while his last activity is younger than this: interactive tasks
     *  (micro and deep grades, the Runde's own authoring) own the only Abo login. */
    sittingMs: 15 * 60_000,
    /** Sitting-rule exception (a): a background role may start when no interactive task is
     *  queued or running AND his last attempt is older than this. */
    sittingQuietMs: 3 * 60_000,
    /** Sitting-rule exception (b): a background role may start when the oldest ready
     *  background task has waited longer than this. A started call is never preempted. */
    backgroundMaxWaitMs: 20 * 60_000,
    singleLaneSittingP95Ms: 60_000, loginBackgroundCallsPerHour: 40, retryDelayMs: [60_000, 300_000],
    quotaParkLadderMs: [900_000, 3_600_000], uploadStreamMs: 15 * 60_000, canariesLive: false,
    /** [P6b] Output tokens (thinking included, as the calls report them) a build — an upload or
     *  import run — may spend before its run view and done line WARN
     *  (`concept-team-tokens.ts › tokenBudgetOf`): the larger of this floor and
     *  `outputTokensPerTextPage` × the run's text pages, so an upload of several decks or
     *  lectures scales like its call cap (`teamRunCap`). Never a stop, the call cap stays the
     *  only bound (0 = no warning). The first Abo preview (EoAI26-02, 49 slides, 2026-09-26)
     *  spent ≈ 768k on the knowledge pipeline alone (reader → verifier; the flash-high builders
     *  and verifiers wrote 40–64k a call, 81 % of it), ≈ 15.7k a slide. The floor 1.2M is ≈ 1.5 ×
     *  that one deck: room for the item authors and checks the run adds after P8 (unmeasured) and
     *  for a small deck's fixed cost (reader, linker). Re-measure after P6b's re-run
     *  (flash-medium, P8 authors). */
    lectureOutputTokenBudget: 1_200_000,
    /** [P6b] ≈ 1.5 × the measured ≈ 15.7k output tokens a slide: a build of more than 50 text
     *  pages (two 49-slide decks: 98 → 2.35M) is held to this per text page instead of the floor. */
    outputTokensPerTextPage: 24_000,
    /** [P9b] Picture-body pages (a body pasted as an image, `concept-pages.ts › flagPages`) one
     *  transcriber call reads: an upload's picture-body pages go out as ONE cut PDF, split only
     *  above this many. */
    transcribePagesPerCall: 12,
  },
} as const;

// §2 its widened type

/** The object's shape with every number, flag and list widened (KIND names stay CardKind), so
 *  a varied copy — the sim's Kern cap 3 instead of 4, a deep-item gap of 4 study days — is still
 *  a ConceptPolicy and runs through the real modules. */
type Widened<T> =
  T extends number ? number
  : T extends boolean ? boolean
  : T extends readonly (infer E)[] ? readonly Widened<E>[]
  : T extends object ? { readonly [K in keyof T]: Widened<T[K]> }
  : T;
export type ConceptPolicy = Widened<typeof CONCEPT_POLICY>;

// §3 caps and budgets read from it

/**
 * An account's Kern cap per upload: `AppConfig.conceptKernCap` when he chose one on the budget
 * stepper, else `kern.capDefault` — with `kern.adaptive` raised to the largest `adaptiveSteps`
 * cap whose minutes `weekdayMinutes` (the upload's week, `weekdayBudgetOf`) reaches — rounded
 * and clamped to capMin…capMax. The column is null until he chooses, so a changed default here
 * reaches every account that never did. Every reader (the Reader's {KERN_CAP}, applyRankCap, the
 * Kern swap, the budget view) and the stepper's write go through this one function.
 */
export function kernCapOf(stored: number | null | undefined, kern: ConceptPolicy["kern"] = CONCEPT_POLICY.kern, weekdayMinutes: number | null = null): number {
  const chosen = typeof stored === "number" && Number.isFinite(stored);
  let cap = chosen ? Math.round(stored) : kern.capDefault;
  if (!chosen && kern.adaptive && weekdayMinutes !== null) {
    for (const step of kern.adaptiveSteps) if (weekdayMinutes >= step.weekdayMinutes) cap = Math.max(cap, step.cap);
  }
  return Math.min(kern.capMax, Math.max(kern.capMin, cap));
}

/**
 * His weekday budget for `kernCapOf`: the mean minutes of the Mon–Fri study days (weekday 0–4,
 * minutes > 0) among `days` — the upload's study day and the 6 days after it, as `t1CapOf`
 * reads them (`concept-calendar.ts › budgetFor`, so exam time counts); null without one.
 */
export function weekdayBudgetOf(days: readonly { weekday: number; minutes: number }[]): number | null {
  const work = days.filter((d) => d.weekday >= 0 && d.weekday <= 4 && d.minutes > 0);
  return work.length ? work.reduce((s, d) => s + d.minutes, 0) / work.length : null;
}

/**
 * The T1 slots an upload spends (the upload's tier settle places the rest lower or drops it,
 * `concept-settle.ts › settleTiers` [P9b]; [P9c] every memory row inside — a set row
 * `facts.setRowSlots` —, only a Kern unit's core row and the first core fact of each core facet on
 * top): `facts.t1PerLecture`; with `t1Adaptive` the
 * week's T1 budget (weekly minutes ÷ t1BudgetMinutesPerFact) split over the uploads — [P9b] with
 * `t1PageShare` and both page inputs by the upload's share of the week's content pages,
 * ⌊weekly minutes × contentPages ÷ (pagesPerWeek × t1BudgetMinutesPerFact)⌋ clamped to
 * [t1CapRange[0], `t1UploadCeiling`]; else (no page count, or the flag off) evenly,
 * ⌊weekly minutes ÷ (uploads a week × t1BudgetMinutesPerFact)⌋ clamped to `t1CapRange`. After
 * either, an upload at most `t1LateDays` days before its module's exam keeps max(`t1LateMin`,
 * round(t1LateShare × cap)).
 */
export function t1CapOf(
  x: { weeklyMinutes: number; uploadsPerWeek: number; daysToExam: number | null; contentPages?: number | null; pagesPerWeek?: number | null },
  f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts,
): number {
  let cap = f.t1PerLecture;
  const pages = x.contentPages ?? 0, pagesPerWeek = x.pagesPerWeek ?? 0;
  if (f.t1Adaptive && f.t1PageShare && pages > 0 && pagesPerWeek > 0) {
    cap = Math.min(f.t1UploadCeiling, Math.max(f.t1CapRange[0], Math.floor((x.weeklyMinutes * pages) / (pagesPerWeek * f.t1BudgetMinutesPerFact) + 1e-9)));
  } else if (f.t1Adaptive && x.uploadsPerWeek > 0) {
    cap = Math.min(f.t1CapRange[1], Math.max(f.t1CapRange[0], Math.floor(x.weeklyMinutes / (x.uploadsPerWeek * f.t1BudgetMinutesPerFact) + 1e-9)));
  }
  if (f.t1LateDays > 0 && x.daysToExam !== null && x.daysToExam >= 0 && x.daysToExam <= f.t1LateDays) cap = Math.min(cap, Math.max(f.t1LateMin, Math.round(f.t1LateShare * cap)));
  return cap;
}

/**
 * [P9b review] T2 facts an upload keeps (the settle places the rest on T3 or drops it):
 * `facts.t2PerLecture`; with `t2PageShare` and both page inputs the week's T2 facts
 * (t2PerLecture × uploads a week) split by the upload's share of the week's content pages,
 * ⌊t2PerLecture × uploads a week × contentPages ÷ pagesPerWeek⌋ clamped to `t2CapRange`.
 */
export function t2CapOf(
  x: { uploadsPerWeek: number; contentPages?: number | null; pagesPerWeek?: number | null }, f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts,
): number {
  const pages = x.contentPages ?? 0, pagesPerWeek = x.pagesPerWeek ?? 0;
  if (!f.t2PageShare || pages <= 0 || pagesPerWeek <= 0 || x.uploadsPerWeek <= 0) return f.t2PerLecture;
  return Math.min(f.t2CapRange[1], Math.max(f.t2CapRange[0], Math.floor((f.t2PerLecture * x.uploadsPerWeek * pages) / pagesPerWeek + 1e-9)));
}

/**
 * Uploads a week for `t1CapOf`: the mean count of the last `facts.t1RateWeeks` completed Monday
 * weeks that had an upload (`weekCounts` oldest first; a week without one — the Christmas break —
 * never dilutes it); before the first completed week `fallback` (the modules with an exam ahead), ≥ 1.
 */
export function uploadsPerWeekOf(weekCounts: readonly number[], fallback: number, f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts): number {
  const recent = weekCounts.filter((n) => n > 0).slice(-f.t1RateWeeks);
  return recent.length ? recent.reduce((a, n) => a + n, 0) / recent.length : Math.max(1, fallback);
}

/**
 * [P9b] Content pages a week for `t1CapOf`'s page share, over the same weeks as `uploadsPerWeekOf`:
 * the mean content pages of the last `facts.t1RateWeeks` completed Monday weeks that had an upload
 * (`weekPageCounts` oldest first, an upload without a page count — a run before P9b — counted at
 * `referencePagesPerUpload`; a week without an upload never dilutes it); before the first completed
 * week `fallbackUploadsPerWeek` (≥ 1, the fallback `uploadsPerWeekOf` reads) × referencePagesPerUpload.
 */
export function pagesPerWeekOf(weekPageCounts: readonly number[], fallbackUploadsPerWeek: number, f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts): number {
  const recent = weekPageCounts.filter((n) => n > 0).slice(-f.t1RateWeeks);
  return recent.length ? recent.reduce((a, n) => a + n, 0) / recent.length : Math.max(1, fallbackUploadsPerWeek) * f.referencePagesPerUpload;
}

/** How a fact tier is studied: "spaced" recall, recognition "sweep"s before the exam only, or
 *  "library" (on the card and in the library, never scheduled). T1 is always spaced; T2 under
 *  t2Role "adaptive" [P3d] is spaced while the upload's `minutesPerUpload` (its 7 days' minutes ÷
 *  uploads a week) reaches t2SpacedMinutesPerUpload, else (or unknown) sweeps. */
export function factRoleOf(tier: "T1" | "T2" | "T3", f: ConceptPolicy["facts"] = CONCEPT_POLICY.facts, minutesPerUpload: number | null = null): "spaced" | "sweep" | "library" {
  if (tier === "T1") return "spaced";
  if (tier === "T2") {
    if (f.t2Role === "adaptive") return minutesPerUpload !== null && minutesPerUpload >= f.t2SpacedMinutesPerUpload ? "spaced" : "sweep";
    return f.t2Role === "recognition" ? "sweep" : "spaced";
  }
  return f.t3Role === "library" ? "library" : "sweep";
}

/**
 * Study/Theory/Method Kern of an upload that target depth 4 [P3d]: `depth.fullPerLecture`; with
 * `fullAdaptive` the largest `fullSteps` count whose minutes per upload (the upload's 7 days'
 * minutes ÷ uploads a week) it reaches; 0 for an upload at most `fullLateDays` days before its
 * module's exam (depth 4 needs five passes on spaced days, which a late lecture cannot collect).
 * [owner, 2026-11-24] `openShare` (`concept-profile.ts › openDepthShare`: what a confirmed exam
 * profile leaves open, 1 without one) scales the count, a half rounding down: an exam that is
 * ticked asks for no free transfer answer, so its Kern stop at depth 3.
 */
export function fullSlotsOf(x: { minutesPerUpload: number | null; daysToExam: number | null; openShare?: number }, d: ConceptPolicy["depth"] = CONCEPT_POLICY.depth): number {
  let n = d.fullPerLecture;
  if (d.fullAdaptive && x.minutesPerUpload !== null) for (const step of d.fullSteps) if (x.minutesPerUpload >= step.minutesPerUpload) n = Math.max(n, step.full);
  if (d.fullLateDays > 0 && x.daysToExam !== null && x.daysToExam >= 0 && x.daysToExam <= d.fullLateDays) n = 0;
  if (x.openShare !== undefined && x.openShare < 1) n = Math.max(0, Math.round(n * Math.max(0, x.openShare) - 1e-9));
  return n;
}
