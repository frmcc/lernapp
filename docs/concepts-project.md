# Konzept-Lernen — Referat projects (engine `team`)

A Referat or project he prepares over weeks or months: its own section, its own sources, its own Runden, apart from his
study days. Owner, 2026-11-30: „an extra section where I can select a module and dump things like sources and also give
it the Referat task … then I have extra every day an isolated project tree where I can start Runden … so I am maximally
prepared for the presentation, that no matter how our PowerPoint will look I can explain everything freely“. Hub:
`docs/concepts.md`; the freeze lifted for it: `docs/decisions.md` (2026-11-30). Suite: conceptproject.

## The idea: a project is a module of its own

A project is not a second engine. It is a module — a key `<semester>|<subjectMain>` like any lecture module — that the
plan keeps out of his normal days and plans alone:

- **The row** `ConceptProject` (`prisma/schema.prisma`, migration 20261130120000_concept_project): title, the task and its
  frame as he typed them, the uni module it belongs to (`parentSubject`, a label only), the presentation day, its own
  minutes a day, `status` active | done. Its module key is written once, at creation: `semester` is
  `AppConfig.currentSemester` of that day and `subjectMain` is `src/lib/concepts/concept-project.ts › projectSubjectOf`
  („Referat · <title>“). An edited title changes the label, never the key.
- **Sources** are lectures of that module. „Quelle hinzufügen“ posts each picked file to `/api/concepts/upload` with
  `projectId`, ONE request a file (`src/hooks/useConceptProjects.ts`: several files in one request would be one lecture
  upload sharing one cap set). The server takes module name and semester from the project's row, never from the form
  (`src/app/api/concepts/upload/route.ts › POST`; a module name with the project prefix is refused without `projectId`),
  and runs the ordinary team upload (`src/lib/quiz/concept-team-upload.ts › runTeamUpload` with `project`). Readers,
  builders, verifiers, the Kern settle, the first questions, the item checks: all as for a lecture
  (`docs/concepts-team-upload.md`). PDF and Word only, as every team upload. A built source is deleted with the lecture
  delete („Löschen“ on its row).
- **Runden, grading, depth** are the engine's: a project's Runde has the usual key
  (`<semester>|<subjectMain>#<n>@<yyyy-mm-dd>`), is started through `/api/concepts/runde`, graded by the same graders, and
  its Kern concepts climb the depth dial (`docs/concepts-depth.md`) — Erklären, Abgrenzen, Fall, Transfer.

Nothing below the project row has a foreign key to it. The row is what makes the module a project, so a project with a
source is never deleted (`src/lib/concepts/concept-project-store.ts › deleteProject` answers 409 `has_sources`): without the
row its module would return to his days as an ordinary module. He deletes its sources first, or marks it done; done plans
nothing and keeps every row. For the same reason its key is never renamed, nor a module renamed onto it
(`src/lib/concepts/concept-module-rename.ts › renameModule` refuses both).

## The scope: what keeps it apart

`src/lib/concepts/concept-project-scope.ts`. Two scopes exist — his normal day (every module but the projects'), and one
project alone.

- **One rest rule for every reader** (`docs/concepts-algorithm.md`). `src/lib/concepts/concept-t1-only.ts ›
  readT1OnlySafely` merges his projects into the module-scope map as the derived `project` (`› withProjects`, never
  stored, like `past`), and `› restsUnderT1Only` rests every row of such a module, a core and a T1 row too. So every
  reader of that map leaves a project alone without knowing of it: no plan candidate, window, sweep or Teil pull, no debt
  line, and the night never demotes its rows (`src/lib/team/team-night-upkeep.ts › demoteChronicDebt`).
- **The day plan filters its reads.** The rest rule covers memory rows. Today's Runden and answers need more: a project's
  open Runde would count as his day's started Runde, its minutes as his minutes done. `src/lib/concepts/concept-plan-load.ts
  › loadPlanData` therefore filters every row it reads with `src/lib/concepts/concept-project-scope.ts › inScope` (Kern,
  Runden, attempts by their item's module, profiles, mocks, lectures, memory rows). With no project the test is null and
  the arrays are the same objects: every plan is byte-identical to the app without this feature.
- **Its own minutes.** In a project's scope the budget is the project's `minutes` on every day, whatever his calendar says
  of the day (`src/lib/concepts/concept-plan-candidates.ts › planInputFor`); „Kurzstart“ is the Heute desk's switch and
  does not split a project's Runden.
- **The scope comes from the server.** A Runde's start and end read the scope from the Runde key
  (`src/lib/concepts/concept-project-scope.ts › planScopeOfRunde`), never from a client's word. A project's waiting retries
  go into that project's next Runde only (`src/lib/concepts/concept-runde-store.ts › startRunde`).
- **His day never ends by a project.** The night's early start („today's budget is done“) reads his minutes without any
  project's (`src/lib/concepts/concept-attempts.ts › minutesDoneToday`), and a project's Runde never asks for it
  (`src/lib/concepts/concept-runde-store.ts › closeRunde`).
- **Never past.** In its own scope the project's entry is left out of the map whole, so a later semester does not turn it
  into a past module that keeps only Kern (`src/lib/concepts/concept-past.ts`).

What a project does NOT touch, each pinned in suite conceptproject: Heute's candidates, minutes, first Runde and Runde
keys; the Bibliothek's lectures (`src/lib/concepts/concept-library-queries.ts › fetchLibrarySummary` lists none of a
project's); an upload's caps; another module's Klausur (it never makes the project dormant). The phone widget reads Heute's day view, so it
follows — that is read from the code, not pinned by a check of its own. The TV status reads the same day view, and for
WHEN the day ended only the Runden of his normal day (`src/lib/concepts/tv-status.ts › lastWorkOf`, suite tvstatus): until
2026-12-30 a project's or a running sprint's Runde ended after 23:00 turned a day he had finished into a missed one.

What still follows his calendar: a project's due dates are masked by his study days like any row's (an answer on a
Saturday is next due on a study day), though its minutes are there on every day.

## Caps of a source

`src/lib/quiz/concept-team-intake.ts › projectCapsFor`, numbers in `CONCEPT_POLICY.project`. The same pure rules as an
upload's caps, on the project's own minutes: 7 days at `minutes` a day and ONE source a week (no page split — a project's
sources come at once, not week by week). At the default 20 minutes: 19 T1 facts a source, 10 T2. Kern and depth have
their own numbers: 3 Kern a source, depth 4 open to 2 of them. A presentation asks no ticked answer and what he must
explain freely is the Kern. T2 is always spaced, at any minutes: a sweep-only fact is asked only in the sweep days before
an exam, and a project has none.

A project's source is no upload of his week: `› uploadCapsFor` skips runs whose input names a project, and `›
activeModulesOf` counts no project module — a project never moves a lecture's caps.

## The night

`src/lib/team/team-night.ts › planNightModule`: after his day's plan, each active project is planned alone and its needs
join his day's (`src/lib/team/team-night-authoring.ts › joinNeeds`, his day's first, so the night's calls go to his day
first). No run kind and no cap of its own: a project's questions ride the night's
cap (`docs/concepts-team.md › "Run caps"`). The relearn author, the key re-check and the stale-item pass read his answers account-wide, a project's too.
NotebookLM makes no video for a project's source by itself (`src/lib/concepts/concept-notebook-store.ts ›
armUploadVideos`, suite conceptnlm; until 2026-12-30 it did: the store built its module key in a form of its own, so no
project was ever recognised). The head tutor's brief names an active project as one, with its day and its minutes, never as
a module without an exam date; a done one is left out (`src/lib/team/team-lead-brief.ts › buildLeadBrief`).

## The section

Sidebar „Referat“ (tab `referat`; on a phone in the menu, not in the tab bar). `src/hooks/useConceptProjects.ts`,
`src/components/concepts/ConceptProjects.tsx`, route `src/app/api/concepts/projects/route.ts` (session, the `concepts`
grant, engine `team`).

- „Neues Referat“: topic, module, date, minutes a day, the task and its frame.
- A card per project: the date and the days left, today's minutes, its Runden („Runde starten“ opens the desk's Runde
  view; the summary's next Runde is the project's next), the task, its sources with what the team kept and each Kern
  concept's depth, „Quelle hinzufügen“, „Löschen“ on a built source (two presses), „Abschließen“.
- The read is `src/lib/concepts/concept-project-store.ts › fetchProjects`: each active project's own day comes from
  `src/lib/concepts/concept-plan-queries.ts › fetchDayPlan` with `project`. That day view is read for its Runden, minutes
  and intake only — its account-wide lines (debt, pending grades) are the whole account's there too.

## What is built, what is not (2026-11-30)

Step 1 of three, the owner tests each:

1. **Built**: everything above. No new prompt, no new role, no new run kind.
2. **Not built — the Rahmen.** The team does not read the task yet: `task` is stored and shown, nothing else. Planned:
   one call that reads the task against the Kern concepts and facts the sources gave and writes the frame — guiding
   question, outline, key statements, what the sources do not cover — and marks what the task names as foreground. To
   copy: the lecture brief's single-call run (`docs/concepts-brief.md`).
3. **Not built — presenting.** „Erkläre frei“ items over a whole section of the outline, audience questions, a run-up
   to the date (the date is a label today: no window, no sweep, no mock reads it), a lead for the project.

Unmeasured, said plainly: no real source has been uploaded into a project (build chats make no Abo call), so how well the
readers handle a paper or a book chapter instead of slides is unknown; the caps above are reasoned, not simulated — no
simulator variant models a project (`scripts/concept-semester-sim-variants.ts › LEVERS`, lever `project`, says why his term
is the same with or without one); and a project's night needs share the Abo's hourly pace with his lectures' builds.

Known leaks, left on purpose: a source still building shows among Heute's „Im Bau“ — the desk's queue is account-wide
(`src/lib/concepts/concept-queue-queries.ts › fetchQueueStatus`), and that is where „Stoppen“ and „Fortsetzen“ live; the
section itself shows only „wird gelesen“. A project's deep answers show among Heute's new results and its pending grades
count in the desk's „wird noch bewertet“ (his feedback, wherever he is); its reviews are rows of Statistik like any
module's; the Obsidian export lists its module. While a project's Runde is open, the page's heading is still Heute's.

Not verified: the missing-table fallback (`src/lib/concepts/concept-project-scope.ts › isMissingTable`) is pinned on
better-sqlite3 only; the error Turso sends for a missing table was not seen.
