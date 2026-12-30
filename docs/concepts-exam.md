# Konzept-Lernen — exam layer, mocks, profiles, budget (engine `team`)

The exam layer and the Probeklausuren of the team engine: the pure rules (phases, profiles, window refreshes, sweeps,
Teil I → II pulls, mock placement and blueprint), split from `docs/concepts-schedule.md` along the size cap (P12), and
their database side — the dial schedule that writes the derived days, a mock's placement, assembly, holdout items,
sitting and score, the profile store, the budget editor and their routes (P12; the screens: `docs/concepts-desk.md`). The dials and the
planner these rules feed: `docs/concepts-schedule.md`; roles and run caps: `docs/concepts-team.md`; the queue: `docs/concepts-team-queue.md`; the holdout
author: `docs/concepts-item-authors.md › "Holdout-Autor (Probeklausur)"`.

## Klausur-Schicht (exam layer)

`src/lib/concepts/concept-window.ts` and the profile contract
`src/lib/concepts/concept-profile.ts`; slices `CONCEPT_POLICY.window` and `.format`. The layer
returns window, sweep and pull days only and never changes a ladder day.

- **Phases** (`› examPhase`, k = days to the module's next exam): > 21 term · 11–21 run-up ·
  8–10 window · 2–7 freeze · 1 eve · 0 exam day (budget 0) · after the last exam dormant; a resit
  re-activates the module.
- **Modulprofil** (one per module × Teil, linked to its Exam row by `examId`;
  `src/lib/concepts/concept-profile.ts › validateProfile`, `› effectiveMix`). Practice format
  (`› formMix`, `src/lib/concepts/concept-profile.ts › practiceClosedShare`): unconfirmed → 20 %
  single choice, labelled „Standard, bis du das Klausurformat eingetragen hast“; confirmed → the
  profile's closed share, ≤ 0.3 in term and ≤ 0.6 from the run-up (the base; a mostly-closed exam's
  own share on top: `docs/concepts-format.md`); statements from 0.15;
  deep items in exam format from E−14; a weekly long answer when open questions are ≥ 25 %.
- **Fenster-Wiederholung / Klausurauffrischung** (`› placeWindowReviews`, user-wide): every
  high or T2 unit whose recall on exam day would be below target gets one refresh in the
  „Auffrischfenster“ [E−10, E−2], on the study day with the most room (0.6 × the budget minus
  the mock and the refreshes already placed, all modules together). None → listed
  („Klausurauffrischungen ohne freien Tag“), never crammed. A graded review in the window
  consumes it; `› alignWindow` keeps the consumption across an exam moved by ≤ 3 days from
  the exam day it was planned for (`ConceptModuleProfile.windowPlannedFor`) and resets it on a
  larger move. [2026-10-27] A spaced row in the foreground of his attached Kontrollfragen or seminar
  (`src/lib/concepts/concept-memory-events.ts › isForegroundRow`: `fg`, `up`, `add`; a spaced T3 row too) gets its
  refresh whatever its R(E), ranked with the cores; a `bg` row is sweep-only and gets none
  (`docs/concepts-team-upload.md › "Kontrollfragen und Seminare"`).
- **Klausur-Wiederholung** (`› placeSweeps`, the recognition sweep): sweep-only units (T2 by
  role, T3 when swept, chronic debt, backfilled T2, a focus `bg` row) get recognition items spread over
  [E−21, E−11], ≤ 12 per module and day; the rest is listed „T3 nicht geschafft“.
- **Teil I → II** (M1, M24): two profiles of one module code; Teil I stays at 0.85 while Teil II
  is ahead (`› hasSuccessor`), a lecture on the Teil I exam day counts for Teil II
  (`› unitExamFor`); when the first Teil II lecture commits, `› planTeilPrereqPulls` pulls weak
  Teil I high units into the next 5 study days, ≤ 15 minutes a day.

## Probeklausuren (mocks)

`src/lib/concepts/concept-mocks.ts`, slice `CONCEPT_POLICY.mock`.

- **Placement** (`› placeMocks`): one mock per module × Teil exam, in E−10 … E−5 closest to E−7
  (ties the later day), never on an exam day, the day before any Klausur or a day with another
  mock; pinned mocks keep their day. No valid day → the nearest free Saturday or Sunday is
  proposed („Übernehmen“ / „Tag wählen“). The worked example of six exams is pinned in
  `conceptwindow`.
- **Blueprint** (`› buildMockBlueprint`, 9 days before the mock): the exam's minutes (default
  60) split by the profile's format mix into items (`MOCK_ITEM_MINUTES`), lectures stratified,
  facts weighted T1 0.6 · T2 0.3 · T3 0.1 ([2026-10-27] a foreground row of an attachment counts T1, a `bg` row T3:
  `src/lib/concepts/concept-mock-blueprint.ts › mockUnits`), cases from Kern cores, calculations from procedures.
  A slot takes a never-exposed live item (it becomes holdout), else it is fresh for the mock's
  ONE holdout authoring task; 100 points split in tenths. `› mockLeadDays` gives the blueprint
  and authoring deadlines; `› shrinkBlueprint` drops slots still empty the day before.
- A mock on its day is mandatory in the format lane and sits its own Runde.

## Fenster und Wiederholungen in der Datenbank

`src/lib/concepts/concept-dial-schedule.ts` writes, `src/lib/concepts/concept-dial-stale.ts` reads. Root rule 4: the
writer sets `nextReviewDate`, `examId`, `windowDay`, `windowDoneAt`, `pullDay` and `pullReason`, never `ladderDueDate`.
Every due day it derives is `src/lib/concepts/concept-memory.ts › deriveNextDay` over the stored ladder, window and pull
with the floor of `› derivedFloorDay`, so without window and pull the day is the masked ladder day; a day equal to the
ladder day writes the stored `ladderDueDate` instant, so deleting an exam restores `nextReviewDate` byte-identically (an
adopted 14:37 instant too). Root rule 5: one compare-and-set per row on `version`; a miss re-reads and derives again.

- **Module scope** (SK12-10): a module is (semester, subjectMain), as the attempt writer sees it
  (`src/lib/concepts/concept-memory-events.ts › dialPlanningFor`): its own profiles' Exam rows, and an Exam row no profile
  links as the whole module. Subjects sharing a code (Teil I and II) share code, lexicon and the Teil pull only; a
  cumulative Teil II across subjects is not built.
- **Planned exam** (`src/lib/concepts/concept-dial-stale.ts › plannedExam`): a unit's next exam as of today
  (`src/lib/concepts/concept-window.ts › unitExamFor`) once it lies within `t3SweepFrom` (21) days, else none.
- **Re-plan** (`src/lib/concepts/concept-dial-schedule.ts › recomputeUserWindows`): the modules with an exam 2–21 days
  ahead plus the stale ones. Window units are the non-sweep rows with a ladder day (a foreground row as a `focus` unit,
  `› replanModules`) — an adopted core he muted (its core
  row, never a ladder column) is no row of a re-plan, its window waits as it was — their minutes the priors' (a fact's production form, a list, a Kern core deep at its depth or a
  cold recall, a procedure's stage), the capacity a day's budget less that day's planned or ready mocks and the other
  modules' open refreshes (`placeWindowReviews`). Sweep-only rows go to `placeSweeps` in lecture order: placed → its day and
  exam; kept or done stay; missed → no day where it held a future one; one placed for an exam no longer planned and not
  reviewed since → no day, no exam. A near exam's linked profile is stamped `<examId>#<E>`
  (`src/lib/concepts/concept-dial-stale.ts › windowStamp`): the exam day `alignWindow` reads to keep a consumed refresh
  across a move of ≤ 3 days.
- **Staleness** (`› staleScan`, aggregates only): a stored `examId` other than the planned one, an open window or a sweep
  day outside its exam's range or of a deleted exam, a near exam whose profile stamp names another exam or day; a Teil pull
  whose code has no Teil II exam ahead is released (`pullDay`, `pullReason` cleared, the day derived again). A conflicted
  fact's row is left out of the scan as the re-plan leaves it out (P15: its dates wait for his pick; one read of his
  conflicted facts). With nothing near-and-unplanned and nothing stale a deck read reads no memory row and writes nothing.
- **Deck heal** (`› realignDials`, run by `src/lib/concepts/concept-queries.ts › teamDeck` after the transition heals,
  before `settleMocks` and the plan): the stale modules on every read; on this process's first read of his study day the
  mask from tomorrow over the coming year, the range a new budget week masks
  (`src/lib/concepts/concept-profile-store.ts › MASK_DAYS`: an exam edited under engine „ladder“, a failed exams-route
  twin or budget mask, P12-DS-01) and all near modules (SK12-04: a unit reviewed at E−15 whose ladder day lies past the
  exam gets its refresh the next study day); then the mocks. `› realignInFull` (a failed twin) makes this process's next
  read a first one. The mask leaves an adopted core on the instants its adoption copied (`version` 0: no team write since,
  P11's „same due days“) — a near exam's re-plan, an exam edit's band around its day, a budget change and his first
  answer re-derive it (DS2-01).
- **Teil I → II pulls** (book §5.4.7), planned once on a full re-plan: a code with a Teil I profile whose exam passed and a
  Teil II profile whose exam is ahead, the Teil II subject's first lecture on or after the Teil I exam day at most
  `teilPullDays` study days old (`› teilPullCandidates`) → Teil I's covered high units below 0.85 (only that lecture's
  DEPENDS_ON targets once it has edges) get `pullReason` „teil_prereq“ (`planTeilPrereqPulls`).
- **Masks** (`› recomputeMaskedDates`): every unmuted non-sweep row whose ladder or due day lies in a range is derived
  again — the budget editor's range, and an exam edit's (`› recomputeExamDials`: the band from the lowest old or new exam
  day − `examSnapDays` − 1 to the highest + 1, every module, SK12-05; then from the earlier of tomorrow and the band's start
  to the last exam day, old, new or standing, + 1 — exam time and the exam-prep stretch make a weekday off a study day, so
  an edit moves those days too, P12-DS-01 — there without an adopted core on its copied instants, DS2-01), which then
  re-plans the windows and places the mocks; only rows whose day moves are written. A sweep row's placed day is never
  re-derived, and the exam layer keeps a sweep row's `updatedAt` (the day view dates a demotion by it).
- **Exam rows** (`src/lib/concepts/concept-plan-queries.ts › examRows`): an off adopted core leaves readiness,
  projection and Kern coverage; [2026-10-27] a focus `bg` row leaves readiness and projection, a spaced T3 foreground row counts
  there as T2 (not in the readiness percent, which reads high and core), and near the exam a foreground row without its
  refresh counts as unplaced whatever its R(E); `sweepsMissed` counts the sweep-only units not swept in E−21 … E−1 with no sweep day in
  [E−21, E−11] — an arrived one stays due, as `placeSweeps` keeps it (P12-COR-06), until the exam day, when no sweep can
  be done (COR-R2-02; „Klausur-Wiederholungen nicht geschafft“, P13's copy).
- **Exam edits** (`src/app/api/exams/route.ts › safeRecomputeDials`, after v1's and v2's recomputes, its own try/catch,
  engine team only): v1's `rescheduled` and v2's `conceptsRescheduled` stay as they were; `dialsRescheduled` joins the
  response only when > 0; a failure calls `src/lib/concepts/concept-dial-schedule.ts › realignInFull`, so the next deck
  read re-plans in full (P12-COR-05).
- **Module codes** (D37): a code lives on lectures and concepts with copies on facts, memory rows, items, edges (both
  ends), mocks and profiles; a profile save that changes it renames every copy first
  (`src/lib/concepts/concept-profile-store.ts › renameModuleCode`, one `updateMany` per column, profiles last; a sweep
  row, a retired or stale item keep their `updatedAt`, one `updateMany` per stored instant, P12-SPEC-03). A derived
  key („S:…“) is never shown: screens name a module through `src/lib/concepts/concept-labels.ts › moduleTag` and
  `› moduleLabel`, where a profile code is a real code.

## Module: pausieren, umbenennen

On the module's card in the Bibliothek (owner, 2026-11-24); none makes a model call, and only „Aufholen“ writes a date
(a derived one).

- **Vergangene Module** (owner, 2026-11-24: „from past semesters most of the stuff rarely needs to come back … just keep the
  Kern things“; `src/lib/concepts/concept-past.ts › pastModulesOf`, `CONCEPT_POLICY.past`) — no switch: a module is past
  once every exam of it lies behind his study day, or — without an exam ahead — its semester lies before
  `AppConfig.currentSemester`. Only its Kern cores stay in his days; its facts and lists rest through the rule „Nur T1“ uses
  (`src/lib/concepts/concept-t1-only.ts › restsUnderT1Only`: the entry's derived `past`, merged on read by
  `› readT1OnlySafely`, never stored). A module something he still studies builds on — a named successor, the same code in
  a later semester, Teil I before its Teil II, while that one is not past — keeps its T1 rows too. A resit's Exam row
  brings every row back as it stands; `past.keep` "all" plans as before. The card's chip: „Vergangen · nur Kern“ or
  „Vergangen · Kern und T1“. Why, and the simulator's numbers: `docs/concepts-algorithm.md`.

- **Modul pausieren** — the first switch under „Lernumfang“, which closes „Prüfung & Profil“ below the exam, and „Semester pausieren“ / „Semester fortsetzen“ at the
  end of a semester's rule (every module of it in one write; one fact per module, so a single module can be taken out
  again). Stored as `paused`, `pausedAt` in the module's entry of `AppConfig.conceptT1Only`
  (`src/lib/concepts/concept-t1-only.ts › setPaused`, `› setSemesterPaused`; POST `/api/concepts/scope`). While on, EVERY
  row of the module rests through the rule „Nur T1“ uses (`› restsUnderT1Only`) — a core, a T1 row and a focus row too:
  no review, new fact, depth work, window, sweep or debt line, never demoted; the plan takes none of its mocks
  (`src/lib/concepts/concept-plan-load.ts › loadPlanData`). Its exam stays in „Nächste Klausuren“ (his date) without a
  projection. The card shows „Pausiert“, „Heute nicht eingeplant“ names the paused modules in one line
  (`ConceptDayView.paused`). Off brings every row back as it stands; `pausedAt` restarts the chronic-debt clock
  (`› t1OnlyShieldSince`). An upload into a paused module still builds; its new facts wait.
- **Aufholen** (owner, 2026-11-28: weeks of uploads without a Runde, then studying before the exams) — the switch below
  „Modul pausieren“, and „Semester aufholen (n)“ beside „Semester pausieren“ while a module of the semester has parked
  facts („Aufholen beenden“ once every module is on). Stored as `catchUp`, `catchUpAt` in the module's entry
  (`src/lib/concepts/concept-t1-only.ts › setCatchUp`; POST `/api/concepts/scope` with `catchUp`). It rests no row. Every
  „on“ restores what the night parked before he ever answered it (`src/lib/concepts/concept-catch-up.ts › restoreParked`:
  a T1 or T2 fact or set row, sweep-only, never answered, its intake day still on it, not in the focus's hands):
  `sweepOnly` off and the due day re-derived from the pristine intake day — `ladderDueDate` is never written, so the
  night's demotion stays its exact inverse. The module's focus is written at once: a row his attached Kontrollfragen keep
  in the background returns there (`bg`), not to his days; a row another switch rests is restored and keeps resting. While
  on, the night parks nothing of the module (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`); the planner still
  starts at most `planner.intakeCap` new units a day, Kern first, and lists the rest under „Heute nicht eingeplant“. Off
  restarts the chronic-debt clock at `catchUpAt` (`› t1OnlyShieldSince`): what he did not get to is parked again after its
  study days. The card counts what the switch would bring into his days (`› parkedCounts`: less what another switch
  rests), a toast says how many came back (`CatchUpResult.planned`). Off by default: a module he keeps up with behaves
  as before. What it buys and costs in his own term: `docs/concepts-algorithm.md`.
- **Modul umbenennen** — the pencil beside the card's name (`src/hooks/useModuleRename.ts`, POST `/api/concepts/module`).
  A module IS its name: `(semester, subjectMain)` is copied onto every row and into four key strings, so a new preset
  alone would start a second module. `src/lib/concepts/concept-module-rename.ts › renameModule` moves every copy — one
  `updateMany` per column, never a `$transaction` — in the order its header lists, the lectures LAST: a rename cut short
  leaves the module under its old name and the same rename again finishes it. His switches (the entry's key), the upload
  preset and the Statistik's hidden name follow; a code derived from the name („S:…“, or the name's own „M24“) moves to
  the new name's (`renameModuleCode`), a typed one stays. Refused before any write: an empty, too long or unchanged
  name, a name another module of the semester holds, a Runde of it open, a mock being sat, an upload or build in work (its job
  only while it beats: one a deploy killed no longer blocks, 2026-11-26), a derived code another module holds. Suite `conceptrename` finds the tables with a module name from the schema itself:
  a new one fails there until it is moved (or listed as not renamed, as `BackgroundJob` is).

## Probeklausuren: Platz und Bauplan

`src/lib/concepts/concept-mock-placement.ts › placeUserMocks` (the deck heal, a move or an accept, a profile save, a
budget change, an exam edit) and `src/lib/concepts/concept-mock-blueprint.ts › assembleMock`.

- **Placement**: one mock per upcoming exam whose subject holds a covered, unmuted unit (an off or legacy adopted core
  holds none); Teil and code from the profile linking the exam, else 0 and the lecture's code; its minutes the profile's,
  else 60, while unassembled. A not-started mock on today stays (SK12-01: the day plan lists it mandatory in the format
  lane); one whose day passed is placed again; his pin holds while its day stays valid; an unpinned one — a proposal too
  — takes the day the placement finds now; a started mock is never touched.
- **Skip**: no valid day, or its exam gone or passed → `skipped`, its pool items back live, blueprint and item ids reset.
  A skip for want of a day is placed again while its exam lies ahead (SK12-06); from the exam day on it is final for the
  store too (`src/lib/concepts/concept-mock-store.ts › startMock`, `› moveMock`: 409 „state“, P12-SPEC-04), and no
  not-started mock is sat from its exam day on, even before a deck read skipped it (`› startMock`, COR-R2-03).
- **Assembly** (SK12-22): an open, unassembled mock's `assemble_mock` task (`src/lib/concepts/concept-team-dag.ts ›
  mockStart`) goes into its ONE run — kind „mock“, `periodKey` `mock:<id>` (`src/lib/concepts/concept-mocks.ts › mockKey`),
  his language, the subject, the label „Probeklausur · <Fach>“ (`› mockRunLabel`, SK12-11) — for max(today, day −
  `blueprintLeadDays` 9), enqueued once that is at most tomorrow, re-timed when the mock moves, enqueued again as
  `…:a<n>` on a later study day when it ended without a blueprint (never into a stopped or failed run). An assembled mock
  gets it too while holdout work no call of its run holds is left — a start before the assembly stores the blueprint and
  plans no call (P12-COR-01); the role then plans the missing calls.
- **Blueprint** (once, SK12-07): the units its exam covers (facts, lists, Kern cores, procedures) and his never-exposed
  live items as the pool (no twin, follow-up, integration item or chain) → `buildMockBlueprint` seeded by the mock's id,
  stored by CAS while still „{}“ (planned → ready, proposed stays proposed), THEN the pool items move to holdout. It is
  fixed once assembled: a later profile change reaches placement and unassembled mocks only.
- **Holdout** (K-E2): the fresh slots in `HOLDOUT_FORMATS` become one `author_holdout` call per ≤ 8 slots and ≤ 15 facts
  (`src/lib/concepts/concept-item-dag.ts › planHoldoutTasks`) in the mock's run, not before the next night's 02:00
  (`src/lib/concepts/concept-team-periods.ts › nextNightStart`, SK12-19); a draft (`ho:<mockId>:<slotId>`) becomes
  `holdout` after its blind check. A list, cue or statement draft echoing any practice item of its lecture that is not
  retired (all of them, not the prompt's 30; trigrams ≥ 0.5, SK12-20, P12-SPEC-01) retires — the expected drop for
  practised units. A slot is asked once per mock: a blueprint assembled again after a skip asks only the slots no call of
  its run holds — a call holds its slots while it waits, once done and once it asked the model; one that failed, was
  cancelled or skipped without a model call (it came due while the mock was skipped) holds none (COR-R2-04) — numbered
  past every earlier call (`src/lib/concepts/concept-mock-blueprint.ts › heldHoldout`, P12-COR-04).
  [P14] Calc and output slots get no model's item: only an Übungsblatt's never-exposed full item (a worked or faded one
  shows the step results, SEC12-03) whose sub-task group (the sheet's sub-tasks printing a same number) he neither saw nor
  answered in the `procedure.resolveGapDays` (14) study days before the assembly's — the selector's rule: one met on study
  day today − 14 has rested (D60, SK-08; P14 review SPEC14-01, SPEC14-03); such a slot first narrows to the units with one, across lectures
  (`src/lib/concepts/concept-mocks.ts › buildMockBlueprint`), else it drops at the start. One slot per unit stays, and a
  full item fits either format (which unit takes calc is the seed's order): the statistics default's 60 minutes plan 3
  calc and 2 output slots, so five procedure units with a resting full item fill them; with two, three drop (OPEN). While
  the mock is open its items' sub-task groups serve no stage, in any unit (`docs/concepts-sheet.md`, SK-07, SEC14-02). The run's
  cap is raised at the assembly and the submit (`› raiseMockRunCap`, SK12-14).

## Probeklausuren: Ablauf

`src/lib/concepts/concept-mock-store.ts` (the sitting, the day) and `src/lib/concepts/concept-mock-submit.ts` (submit,
score, settle). On screen — the forecast, the sitting, the result, the exam panel's mock card and the day's strip:
`docs/concepts-desk.md › "Profil und Prüfung"`.

- **Start** (`src/lib/concepts/concept-mock-store.ts › startMock`, any day before its exam, O22; the early-start note is
  the forecast screen's): his forecast 0–100; an unassembled mock is assembled at once (pool items only); the filled slots — a pool
  item still holdout, a fresh slot's holdout draft in its format — make its one Runde (key `mock:<id>`, mode „mock“,
  `endsAt` = now + its minutes), the empty ones shrink it (`shrinkBlueprint`); exposures count once. Answers stay sealed
  until the submit (`src/lib/concepts/concept-attempts.ts › recordAttempt`): no view tells a right answer from a wrong one —
  no verdict, concept, grade time or model, the grader by family, nothing pending, the queue as frozen, no summary
  (`src/lib/concepts/concept-attempt-views.ts`, `src/lib/concepts/concept-runde-store.ts › rundeView`, SEC12-01) — and
  every tap on one answers alike: „erneut bewerten“ refuses a sealed answer as it refuses a graded one
  (`src/lib/concepts/concept-runde-queue.ts › sealedAnswer`), „Ich meinte das“ and Einspruch never apply to one, „gesehen“
  answers its sealed view (SEC12-01, round 2).
- **Day** (`› moveMock`, `› acceptProposedMock`): a valid day (from tomorrow, before the exam's eve, a study day, no exam
  day or eve, no running or pinned mock there) pins it; a proposal becomes planned (ready when assembled).
- **Submit** (`src/lib/concepts/concept-mock-submit.ts › submitMock`, SK12-08): the Runde open → submitted FIRST (a later
  answer is refused), then idempotent steps: per item the latest non-void answer counts (earlier ones void), code's grades
  of the taps are signalled, every typed answer goes to the mock's run as a grade typed by family as in practice (SK12-03:
  a key „term“, a list „list“, a statement's reason „reason“, a calculation „calc“; [owner, 2026-10-23] the AI's VERDICT
  decides, never held) with 100 % audits of the deep ones (`mockSubmitTasks`), priority `gradingPriority` with role „mock“; the mock submitted.
- **Score** (`› mockResultView`, `› mockCredit`): a single choice 1 or 0; a statement, cue, list or procedure 1 correct,
  ½ partial; a deep answer mastery / 100; unanswered 0; score = round(Σ points × credit). A question that does not count
  (its answers all void: a report, the deep grader's PROBLEM; or reported during the sitting, „Melden & überspringen“)
  leaves the score, its format line and the weak spots, the score renormalised over the rest (bug sweep #42). Provisional
  while answers are open, settled once by CAS, scored again when a counted grade is newer (SK12-15). An answer left
  ungraded (its grade failed or was stopped) stays open until he regrades it — the result's „{k} nicht bewertet — erneut
  bewerten“ (`src/components/concepts/ConceptMock.tsx › mockUngradedIds`; a written one its own row's), the result reopened
  by the exam panel's „Ergebnis ansehen“; nothing regrades on its own (bug sweep #41).
- **Settle** (`› settleMocks`, the deck heal after `realignDials`): a sitting still open past its study day and an hour
  past its countdown (`› SETTLE_GRACE_MS`: the timer never force-submits, a sitting begun before 04:00 stays his,
  P12-COR-03) is submitted, stragglers are graded, an answer a failed regrade tap stranded `pending` goes back to
  `ungraded` (`› ungradeStranded`), landed grades signalled — `landGrade` signals practice only (SK12-02):
  climbContext „mock“, the window consumed, success never grows, a miss lapses, depth unchanged — scores settled.

## Modulprofil, Altklausur, Budget

`src/lib/concepts/concept-profile-store.ts` writes; `src/lib/concepts/concept-profile-views.ts › fetchProfiles` reads
(profiles, his Exam rows, calibration, mocks; [2026-12-01] no readiness rows and no day plan — the panel takes them
from the day view, `docs/concepts-desk.md › "Bibliothek"`). On screen: the profile form, exam panel and calibration
(`docs/concepts-desk.md › "Profil und Prüfung"`), the budget editor (`docs/concepts-desk.md › "Tagesansicht"`).

- **Save** (`› saveProfile`): `validateProfile`, then refusals before any write — 404 „profile“ (not his, or another
  module's), 400 „exam“ (no Exam row of his for this subject), 409 „exam_linked“ (another profile links it), 400
  „moduleCode“ (a typed derived key not his own), 409 „code_taken“ or „code_shared“ (another subject holds the new code or
  shares the old one; Teil I and II rename together), 409 „exists“ (that Teil has a profile). The current code is read
  first, every copy renamed, then the profile written (SK12-09: a retry completes a rename cut short). `confirmedAt` is the
  server's (SK12-23): kept, `now` with „Profil bestätigen“, never the input's. A subject whose derived key another semester
  shares cannot take a code until a scoped rename exists.
- **Paper mock** (`› recordPaperMock`): an Altklausur he wrote on paper with his forecast and score — the exam's one paper
  mock, a later one replaces it (SK12-24); it feeds the calibration only.
- **Budget** (`› saveBudget`): the week, a day off taken or given back (`applyBudgetPatch`; the route only gives back
  since 2026-11-03), the Kern cap clamped 1–6 (`kernCapOf`);
  it returns the days to mask again: a new week [today, today + 366], a day off [today, today + 31], the Kern cap alone
  none. D24's one-tap periods are void (P3d).

## Routen

Session 401, the `concepts` grant 403, engine „team“ 409 `{error:"engine"}`, tenant-scoped, private no-store; a body of
another shape 400; a store's refusal answers its status with `{error}`; kicks inside `after()`.

| route | does |
|---|---|
| `src/app/api/concepts/profiles/route.ts` | GET → `ProfilesData`; POST `save` (re-plan and placement, a failure logged; kick „tap“), `confirm`, `paper_mock` → `ProfilesData` |
| `src/app/api/concepts/budget/route.ts` | POST `BudgetRequest` → masks for its range, re-plan and placement → today's `ConceptDayView`; kick „tap“ |
| `src/app/api/concepts/mock/route.ts` | POST `start` → `RundeView`; `move`, `accept` → placement, the mock read back → `MockView`; kick „tap“ |
| `src/app/api/concepts/runde/[id]/route.ts` | POST `submit` → `RundeView` with `mockResult` (kick „grade“ when it enqueued); `end` on a mock 409 `{error:"mock"}` |
| `src/app/api/exams/route.ts` | the twin above |

```sh
C="Cookie: next-auth.session-token=…"; U=http://localhost:3002/api/concepts; J='Content-Type: application/json'
curl -s -H "$C" -H "$J" $U/profiles -d '{"action":"save","confirm":true,"profile":{"semester":3,"subjectMain":"Statistik II","moduleCode":"M5","examId":"EID","durationMin":60,"formatMix":{"sc":40,"open_short":30,"case":30}}}'
curl -s -H "$C" -H "$J" $U/budget -d '{"weekdays":[120,120,120,120,120,120,60]}'
curl -s -H "$C" -H "$J" $U/mock -d '{"action":"start","mockId":"MID","predicted":70}'
curl -s -H "$C" -H "$J" $U/runde/RID -d '{"action":"submit"}'
```

## Begriffe

- **Fenster-Wiederholung** — one refresh per unit in E−10 … E−2 („Auffrischfenster“).
- **Klausurauffrischung** — the same window refresh as the day view and exam panel name it
  („Klausurauffrischungen ohne freien Tag“).
- **Klausur-Wiederholung** — recognition sweeps for sweep-only units in E−21 … E−11 (T2 by
  role, demoted facts: „T2-Fakten wandern in die Klausur-Wiederholung“).
- **Modulprofil** — a module's (or Teil's) exam format, duration, aids and chapters.
- **Probeklausur** — one timed mock per module × Teil exam, about a week before it.
- **Probeklausur-Lauf** — a mock's own run: its assembly, its holdout calls and their checks, its grades and audits.
- **Holdout** — an item kept for a mock: a never-exposed live item its blueprint took, or one written for a fresh slot;
  never served in practice.
- **Altklausur (Papier)** — an old exam he wrote on paper; its forecast and score feed the calibration.
- **Modulcode** — the module's key on every row: his HMU code from the profile, else the derived key (never shown).
