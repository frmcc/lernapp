# Konzept-Lernen — „Klausur-Sprint“ (engine `team`)

A switch per module: he learns it only in the last month before its exam, as much a day as he likes, and what carries the
exam comes first. Owner, 2026-12-29: „a mode where for one module or … as many modules as you like have a high intensity
learning sprint. where it still will get all the learning material but the student decides to only learn 1 month before the
exams and tries to progress understandings as much as he wants in a day … there is literally no real time to schedule things
far apart anymore and the most load bearing crucial things just need to stick to at least pass the test“. Hub:
`docs/concepts.md`. A lever of the study algorithm: `docs/concepts-algorithm.md` (row `sprint`). Suite: conceptsprint.

## What he sees

- **Bibliothek › a module's „Prüfung & Profil“ › „Klausur-Sprint“** (`src/components/concepts/ConceptScopeSwitch.tsx`), on
  any number of modules, off by default. Its line says when the sprint starts, that it runs, or why nothing comes of it.
- **„Heute“**, above the day's own Runden (`src/components/concepts/ConceptSprints.tsx`): per running sprint a card with the
  days to the exam, the next Runde, today's minutes, how much of the essentials was asked at least once with the pace that
  reaches all of it, and how many Kern he explained, told apart and applied to a case. After a Runde the next one stands there, until nothing is left that day. While
  the team works for it, one sentence says at what (`› sprintTeamLine`: his answers it still grades, the questions it
  writes), and the page looks again every minute (`src/hooks/useConceptSprints.ts`). Per waiting sprint one line with its start.

## The phases

Nothing but the switch is stored (`AppConfig.conceptT1Only`, the entry's `sprint` and `sprintAt`; no column, no migration).
The phase comes from his exam rows on every read (`src/lib/concepts/concept-sprint.ts › sprintModulesOf`):

| phase | when | what happens |
|---|---|---|
| waits | more than `CONCEPT_POLICY.sprint.days` (30) days before the module's next exam | every row of the module rests, through the one rest rule (the derived `sprintWaits`, `src/lib/concepts/concept-t1-only.ts › withSprints`). Uploads are read, checked and built as always |
| runs | from 30 days before up to and with the exam day; at once in a module of the current semester without any exam row | the module leaves his normal day and is planned alone |
| none | every exam of it is behind him, or its semester is past without an exam row | the ordinary rules, the past rule too (`src/lib/concepts/concept-past.ts`) |

A second exam entered later (a Nachprüfung) makes it wait again. „Modul pausieren“ beside it wins. A Referat project has no
sprint.

In both live phases the night parks nothing of the module (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`): it is
overdue on purpose. Switching it on brings back what was parked before he was ever asked, as „Aufholen“ does
(`src/app/api/concepts/scope/route.ts › POST`). Switched off, the clock of the parking rule starts anew
(`src/lib/concepts/concept-t1-only.ts › t1OnlyShieldSince`). A late upload keeps its T1 facts: the cut for uploads close to
an exam exists because a normal term has no days left for them (`src/lib/quiz/concept-team-intake.ts › uploadCapsFor`).

## How a running sprint is planned

`src/lib/concepts/concept-project-scope.ts` plans it as a scope of its own, as a Referat project
(`docs/concepts-project.md`): `› planScopeOf` with the module's key, `› planScopeOfRunde` from a Runde's key on the server.
His normal day reads none of its rows, Runden, answers or minutes, so neither can push the other out. Unlike a project the
module does not rest for the other readers: the Bibliothek, the exam strip and the window refreshes keep it. Its mocks are
shown on the exam strip and sat from there; a step never holds one.

`src/lib/concepts/concept-sprint.ts › planSprint` replaces `src/lib/concepts/concept-minutes.ts › planStudyDay`:

- **No day's budget, no intake cap, no study days off.** One step of `stepMinutes` (33) is planned at a time; ending a Runde
  plans the next. A unit answered today does not come a second time that day (inside its Runde a miss is repeated as ever).
- **Order** (`› sprintBand`): what he just got wrong · due Kern cores, T1 facts, calculations and what his Kontrollfragen
  name · new Kern cores · new T1 facts, those of Kern concepts first, one lecture after the other in turn · due T2 · new T2 ·
  recognition sweeps · repeats due within `aheadDays` (7) days, taken early.
- **Deep questions** get `depthShare` (35 %) of a step first, the lowest depth before any higher one. In the plan a Kern climbs a depth a day (`minGapStudyDays` 1
  instead of 3) up to applying (`depthCap` 3); transfer (depth 4) is not asked for. This is a view for planning only
  (`› sprintDepthPolicy`, `› sprintDepthState`): an answer is graded and stored by the app's own dials, so switching off
  leaves nothing to undo. While a Kern's deep question is not written yet, its core is asked when due.
- **The memory rule is the app's own.** It already spaces short near an exam (`src/lib/concepts/concept-memory.ts`); the
  sprint changes what is offered and in which order, not the gaps.

## Between two sittings

Owner, 2026-12-30: „finish a session, let the orchestrators do stuff and then start again when they are finished“. An upload
writes a question for every fact but no deep one; those were the night's alone, so on the day the switch went on the sprint
had none at all, and past about two hours a day it ran out of them. Now the team writes them the same day:

1. **When.** A sprint Runde ends (`src/lib/concepts/concept-runde-store.ts › closeRunde`) or the switch goes on
   (`src/app/api/concepts/scope/route.ts › POST`): one run of kind `sprint` each
   (`src/lib/concepts/concept-team-runs.ts › ensureSprintRun`; the same Runde ended twice is one run). A Runde of his normal
   day makes none.
2. **What.** Code decides (`src/lib/team/team-sprint-refill.ts › planSprintModule`): nothing while every question of the next
   step is there; else the deep questions that the next `supplyMinutes` (66, two steps) of today lack, in plan order
   (`src/lib/concepts/concept-sprint-day.ts › sprintLack`). A due Kern without its deep question counts as lacking one, though
   the plan asks its core meanwhile. What is being written already is not asked for twice. Tomorrow stays the night's, and so
   do quick and closed questions.
3. **Who goes first.** His grades (class 0), then these (class 2), then the night's work. With one Abo login a long call waits
   until he pauses, as ever (`src/lib/concepts/concept-team-policy.ts › laneAccepts`). Merkbilder wait for both
   (`src/lib/quiz/concept-image-sweep.ts › sweepConceptImages`).
4. **How much.** At most `refillCalls` (4) calls planned a time, two author calls of up to 8 questions with their blind checks,
   and none any more once the day's refills, all sprints together, took `refillCallsPerDay` (24). The run's cap is 16, so that
   a rewrite and its check fit; what the caps leave over is the night's, and the card says so.

A run that waited past its study day, or whose sprint was switched off, paused or is over by then, plans nothing and is done.
The tutors (`docs/concepts-tutors.md`) read a running sprint like any module, and a follow-up on an answer given there opens
the sprint's next Runde, not his day's; a waiting sprint they leave alone.

**The night** (`src/lib/team/team-night.ts › planNightModule`) plans each running sprint for tomorrow with `nightMinutes`
(120) and writes its missing questions BEFORE his normal day's, within the night's one cap. The cap is not what runs short:
38 calls less 12 in reserve (8 of them the tutors') are 13 author tasks of 2 calls, 8 deep questions or 6 facts each, and two hours of sprint ask for
about 10 deep ones. What does run short is the plan itself: past about two hours a day the deep questions written for that day
are used up, and the refill above writes the next (facts have theirs from the upload).

## What the simulator found (24 seeds, 2026-12-29)

One module (M8, 96 Kern, about 615 T1 rows) of the ten-uploads term on a sprint, nothing before 30 days before its exam;
„late“ is the normal planner with the same days and minutes. The numbers are that module's.

| variant | T1 recall on exam day | T1 never asked | Kern recall | Kern told apart (depth 2) | Kern applied to a case (depth 3) |
|---|---|---|---|---|---|
| C·u10 (studied all term, for scale) | 90.8 % | 5.1 % | 95.3 % | 99.7 % | 76 % |
| C·u10·sprint60 (60 minutes a day) | 88.3 % | 4.9 % | 90.1 % | 99.9 % | 1 % |
| C·u10·late60 | 79.7 % | 13.2 % | 93.6 % | 97.3 % | 41 % |
| C·u10·sprint120 (120 minutes a day) | 97.0 % | 0 % | 96.5 % | 100 % | 80 % |
| C·u10·late120 | 94.2 % | 0 % | 95.1 % | 99.9 % | 85 % |

- At 60 minutes the sprint keeps 9 more points of T1 than starting as late without it. The price: 3 points of Kern recall, and
  hardly a Kern gets to case questions. With 90 minutes half of them do (T1 96.4 %, none never asked), with 120 four in five.
- Minutes decide more than the plan. At 45 a day: 65 % T1, 30 % never asked. At 30: 40 %. A module of this size needs about 90
  minutes a day, 60 at the least.
- The other modules gain: 89.8 % → 94.8 % T1, because the term's minutes are theirs.
- **Lowest depth first.** Ordered by „nearest to done“ instead (the first version), 60 minutes brought 39 % of the Kern to a
  case and left 48 % never told apart from their neighbours, the late lectures nearly all; at 45 minutes Kern recall was 69 %
  instead of 80 %. T1 is the same either way, and from 120 minutes on so is all the rest. A pass needs every Kern a little.
- `depthShare`: 0.2 at 60 minutes gives 93.7 % T1 but 70 % of the Kern told apart; 0.5 gives 67 % T1. At 90, 0.5 costs no T1
  and brings 83 % of the Kern to a case. 0.35 is the one value that holds at both ends.
- New Kern cores before due repeats instead of after them changes no number by more than a point (45, 60 and 90 minutes).
- `aheadDays`: 3 instead of 7 changes nothing at 60 minutes and costs 2 points of T1 at 120.
- **Exam-day recall is all this measures.** Learning crammed into a month fades faster after the exam than learning spread
  over a term; the model's student says nothing of a tired one, and every question is taken as written.

## Not built, not measured

- No sprint has run on his data; the night's supply of deep questions for two or more sprints at once is untested.
- The refill has run on scripted replies only: how long he waits for real ones, and how much of the Abo a long sprint day
  takes, is unmeasured. The simulator takes every question as written, so its numbers do not show the refill's gain.
- The phone widget and the TV status read his normal day (`src/lib/concepts/tv-status.ts`): a sprint's Runden and minutes
  are in neither. A day whose only modules are on a sprint has no Runde of its own and counts as done.
- No choice of the start (30 days) per module, and no minutes per module: he stops when he wants.
