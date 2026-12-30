# Konzept-Lernen — the team engine (engine `team`)

The second engine of Konzept-Lernen (grant `concepts`): a queued team of agents reads each
lecture page by page, builds facts anchored on the slides, checks them against the slides,
writes the items and grades the answers. Built in phases P1–P16 on branch
`v2/concepts`, dark until the owner flipped his own account (2026-10-15; since then „Konzept-Lernen“ on means this
engine). Hub and
status: `docs/concepts.md`; the ladder engine's model and call budget: „Leiter-Engine“ below; queue,
drainer, kicks and stop: `docs/concepts-team-queue.md`. Governance: root rule 7 and the 2026-09-25
entry in `docs/decisions.md`.

## Überblick

- **One switch** (owner, 2026-10-15). The admin only: /admin › a row › „Konzept-Lernen (v2)“: on =
  this engine, off = nothing to study (v1, one quiz per lecture, left on 2026-11-29). On writes the grant AND
  `AppConfig.conceptEngine = "team"` in one upsert (`src/lib/access/admin-grants.ts ›
  grantFlagWrite`). Only `src/lib/access/access.ts › accessForUser` resolves the engine: `"team"`
  needs the grant AND the column; everything else, a missing row and the fail-closed path give
  `"ladder"` („Leiter-Engine“ below) — no longer offered, only a legacy account's value; its row
  offers „Auf Team umstellen“ (action `set_concept_engine` in `src/app/api/admin/models/route.ts`).
  The type is `src/lib/concepts/concept-contract.ts › ConceptEngine`, a setting of the grant that
  never joins the grant flags. On dev-local: `npx tsx scripts/seed-dev-local.ts --engine team`.
- **Dark per phase.** With `"ladder"` every account behaves as before the build, the
  ladder's prompts, desk and routes byte-identical. Team code never writes the ladder's
  columns on `Concept` (level, phase, cycle, both dates, exam columns, tracked), so a legacy
  ladder account resumes from them (until 2026-11-29 a rollback was the switch off, back to v1).
- **Birth lane.** `Concept.lane` and `ConceptLecture.lane` say which engine created a row
  (`"ladder"` | `"team"`); both default to `"ladder"`, so every existing row is a ladder row.
- **Data.** One additive migration,
  `prisma/migrations/20260926120000_concept_team/migration.sql`: 23 columns on `Concept`, 10
  on `ConceptLecture`, 3 on `AppConfig` (`conceptEngine`, `conceptCalendar`, `conceptKernCap`)
  and 18 new tables under the §13 banner of `prisma/schema.prisma` (the queue: `ConceptRun`,
  `ConceptTask`, `ConceptDrainer`). All of it in `scripts/backup-turso.ts › TABLES`. `conceptKernCap` and
  `conceptCalendar` are null until he chooses (Kern cap via
  `src/lib/concepts/concept-policy.ts › kernCapOf`), so no policy default is stored.
- **Contracts.** Every shared type lives in `src/lib/concepts/` (the run contract
  `src/lib/concepts/concept-team-contract.ts`, facts, items, profile, calendar, the views).
  Every tunable number lives in ONE object, `src/lib/concepts/concept-policy.ts ›
  CONCEPT_POLICY`; modules import it or take a slice, never a copy. The library
  answer by engine is `src/lib/concepts/concept-contract.ts › ConceptLibraryResponse`;
  `ConceptLibraryData` stays the ladder's shape.

## Budget und Run caps

The owner lifted the fixed call budget for this engine only (2026-09-25); what bounds
it instead:

- **Code expands the work, never an LLM.** Every run is a DAG of tasks whose shape code
  derives from the material (pages per reader part, units per builder chunk, claims per
  verifier call); no model output decides how many calls follow.
- **Run caps.** Each run carries a call cap fixed at creation (`ConceptRun.callCap`, counted
  in `callCount` before each call; values `src/lib/concepts/concept-team-contract.ts ›
  TEAM_RUN_CAPS`, `› teamRunCap`). A call past the cap is not made: its task fails
  „Aufrufgrenze erreicht“ and the run ends degraded. „Fortsetzen“ raises a stopped run's cap
  once by 50 %. [P9h5 part B, X15 c] An upload's cap is 40 per started 30 pages of the larger of its text and content pages (+ 1 for its goal reader, `docs/concepts-team-upload.md › "Lernziele"`),
  at most 120 (`src/lib/concepts/concept-team-runs.ts › runCapPages`, the content pages from the intake): a deck of 30 text
  pages and 21 picture-only ones gets 80, not 40; the run summary keeps its text pages only. [P9h6, run-13 S7] An attempt that
  ended without a reply (`src/lib/concepts/concept-team-policy.ts › NO_REPLY_CLASSES`) after such an attempt of the same task
  gives its lead call back (`› refundsNoReply`, never below 0): three denials count 1 (run 13 in prod's shape 36 → 34 of 40).
  [credits-run review] So does a failed sign-in (`› isSignInFailure`): waiting for the renewal spends no cap.
- **Brief** [2026-11-29]. A lecture brief's run is its one `brief_design` call (`TEAM_RUN_CAPS.brief` = 3: the call and its
  two retries; `docs/concepts-brief.md`).
- **Nachbauen** [P11]. An import run starts at `TEAM_RUN_CAPS.import`; its intake raises the cap to an upload's for
  the pages it read (the rule above) and writes the import day's caps into the run input
  (`src/lib/team/team-intake.ts › storeImportCaps`). Every import-run task, a night retry too, runs in class 5
  (`PRIORITY_CLASS.backfill`: `src/lib/concepts/concept-team-queue.ts › enqueueTasks`,
  `src/lib/team/team-night-upkeep.ts › knowledgeRetries`), behind all his other work; no throttle beyond that class
  and the queue's „Stoppen“. Its route asks for one module's credits (402), as an upload's.
- **Probeklausur** [P12]. A mock's one run starts at `TEAM_RUN_CAPS.mock`; its assembly (its holdout calls, their
  retries and checks) and its submit (its grades, a deep answer's 100 % audit) raise the cap to at least the calls made
  so far + those they plan + 4, never lower it (`src/lib/concepts/concept-mock-blueprint.ts › raiseMockRunCap`; a
  180-minute case mock grades ≈ 60 calls). Its holdout calls wait for the next night's 02:00 in that run, never in the
  night run (`docs/concepts-exam.md`).
- **Übungsblatt** [P14]. A sheet's run starts at `TEAM_RUN_CAPS.sheet`: its intake and ONE `author_procedure` call
  with its retries (`src/lib/concepts/concept-team-dag.ts › sheetStart`); its route asks for one module's credits (402).
- **Hörsaal** [2026-10-19]. A `hall` run per deck: ONE `hall_memo` call per page, ≤ 120 (`› hallStart`); cap 2 × its
  pages (`src/lib/concepts/concept-team-contract.ts › hallRunCap`). `docs/concepts-hall.md › "Step 2: Zum Merken"`.
- **Anhang** [2026-10-27]. An `attach` run per mapping of attached Kontrollfragen or seminar slides (a module's seminar
  too, 2026-11-05): TWO `attach_reader` calls, its passes (owner B1; `src/lib/concepts/concept-attach.ts › attachStart`),
  cap 4 (`TEAM_RUN_CAPS.attach`: each a retry or format reminder; „Nochmal versuchen“ once to 6), no module credits.
  `docs/concepts-attach.md`.
- **NotebookLM** [2026-10-28]. Outside every cap: a video or a lecture port is no run and no task, counts in no
  `callCap`, writes no `TokenUsageLog`, takes no Abo lane and no credits. `settleRun` only arms rows
  (`src/lib/concepts/concept-notebook-store.ts › armUploadVideos`); the sweep works them against the NotebookLM account's
  own budget (`› NOTEBOOK_POLICY`). `docs/concepts-notebooklm.md`.
- **Items and links** [P16, SYS-13 ≡ X15 c]. An upload or import run grants its first questions, their checks and its
  linkers their own allowance, `src/lib/concepts/concept-team-contract.ts › itemLinkAllowance`: max(24, 10 × its topics)
  (`› TEAM_ITEM_LINK_CALLS_MIN`, `› TEAM_ITEM_LINK_CALLS_PER_TOPIC`; run 10: 7 a topic, 2 topics, 12 item + 2 link calls;
  run 11: 17 item attempts, 3 linkers; run 13: 14, 3 failed, 2 linkers).
  `src/lib/concepts/concept-team-allowance.ts › grantItemLinkAllowance` raises the cap to at least the calls made so far +
  that allowance (CAS on the cap, ≤ 2 re-read retries; never lower, no other run kind) at two points only: the
  run's first item plan (`src/lib/team/team-code-roles.ts › quickFollowUps`, topics = the lectures of the upload's units)
  and its c2 barrier after its quick and link planning (`› runC2`, topics = its lectures; metric `allowance`). Knowledge
  that spent its page-sized cap no longer starves the items; a replay re-applies the max, never compounds, so a
  runaway item loop still stops. `› teamRunCap` and „Fortsetzen“ are unchanged.
- **Coalescing.** Up to `CONCEPT_POLICY.team.microCoalesce` (8) micro gradings share one flash call, counted once.
  [owner, 2026-10-23] A practice grade waits `CONCEPT_POLICY.team.microHoldMs` (30 s) for siblings
  (`src/lib/concepts/concept-grade-hold.ts`): lifted when a move leaves nothing servable, at 8 held, at the Runde's end,
  before background work takes his lone Abo lane (`› heldGradesFirst`); a mock, regrade or deep grade never waits.
  Grade run cap: `TEAM_RUN_CAPS.grade` (80).
- **Token warning, never a stop.** Every run view carries the tokens its calls reported, per
  role, tier and in total (`src/lib/concepts/concept-team-tokens.ts › runTokensOf`). A
  build (upload, import) above its budget (`› tokenBudgetOf`: the larger of
  `CONCEPT_POLICY.team.lectureOutputTokenBudget` and `outputTokensPerTextPage` × the text pages
  `src/lib/concepts/concept-team-runs.ts › createRun` records) is flagged `overBudget`, and its
  progress, waiting and done lines and the settle push say so; [P9g] a preview's measure.txt prints
  it under its headline, over or within (`scripts/concept-team-budget.ts › outputBudgetOf`). A task sums the tokens, time, calls and credits of
  all its calls, a failed call's too (`src/lib/concepts/concept-team-queue.ts › saveTaskOutput`,
  `› saveCallCost`).
- **Pacing on the Abo.** At most `CONCEPT_POLICY.team.maxAboLanes` (3) logins work at once, each
  on `src/lib/llm/gemini-cli-runtime.ts › sessionsPerLogin` lanes (P9i, default 1): logins × width
  calls. The budget is the login's: after `loginBackgroundCallsPerHour` (40) background calls in
  the last hour (all its slots, any account) it takes only interactive work (graders, appeals,
  equivalence checks); a preview's `--pace N` gives its own drain N instead
  (`scripts/concept-preview-login.ts › pacedTeam`, as `DrainOptions.team`). With one login of
  width 1, while he studies (active within `sittingMs`) the interactive tasks own it, so no reader
  or builder starts under him — unless nothing interactive is queued or running and his last
  attempt is older than `sittingQuietMs`, or the oldest ready background task waited over
  `backgroundMaxWaitMs`. Wider, lane 0 (the first login's slot 0) stays his while he studies,
  the other slots take background work; [P9i2, O2] with ≥ 2 live logins lane 0 takes long roles
  too while he is away. [owner, 2026-11-04] „Studies“ means a Runde: lane 0 also counts him away
  while he only watches the desk (`src/lib/concepts/concept-team-policy.ts › quietAtDesk`: nothing
  interactive open, no Runde or mock open within `sittingMs` of its start or his last answer, no
  answer within `sittingQuietMs`). The desk polls every minute while lectures build, and each poll
  marked him sitting, so his uploads built one after another on login 2; now two logins build two
  at once while he watches. The price: a Runde he starts then may wait for one call already
  running on lane 0 (never preempted). The single lane's exception (a) is unchanged. [K3] A benched login's lanes do not
  count: a lone live login follows the single-login rule. A started call is never preempted.
- **The ladder is untouched.** It keeps its budget
  (`src/lib/concepts/concept-contract.ts › CONCEPT_CALL_BUDGET`).

## Modelle je Rolle

A role's model and thinking level, the all-flash override, the per-role exception, how the owner picks: `docs/concepts-team-models.md › "Modelle je Rolle"` (split off, size cap, 2026-11-19).

## Queue

Runs, tasks, readiness, endings, settling and the run views: `docs/concepts-team-queue.md › "Queue"` (split off, size cap, P16).

## Drainer

One drainer per user, takeover, slices, lanes, one task, failure classes, roles: `docs/concepts-team-queue.md › "Drainer"` (split off, size cap, P16).

## Abo-Lanes

What the team passes into `src/lib/llm/` (the ladder passes none; suite `teamlanes`):
`src/lib/llm/gemini-cli-logins.ts › withGeminiCliLogin` pins a call to the lane's login without
moving the rotation cursor (pool, bench, failover and the agy gate still apply;
`› geminiCliLoginBenched` pauses every lane of the login); `src/lib/llm/gemini-retry.ts ›
generateContentWithRetry` takes `onServed`, `timeoutMin`, `avoidLogin`, `noTimeoutRetry`, [P9f]
`flashFloor` (`src/lib/team/team-exec.ts` passes `› TEAM_ABO_FLASH_FLOOR` on every call; its failure
leads with agy's reason, so a quota stays a quota wait, `src/lib/llm/gemini-cli-catalogue.ts ›
floorFailure`; suites `catalogue`, `teamlanes`);
`src/lib/llm/gemini-cli-process.ts › runAgy` takes `timeoutMin` for `--print-timeout` (without
it the argv is byte-identical).

## Kicks

The drainer's wake-ups — who kicks, the drain route, the exit handshake: `docs/concepts-team-queue.md › "Kicks"` (split off, size cap, P16).

## Stop

A run's stop, „Fortsetzen“ and the desk's controls: `docs/concepts-team-queue.md › "Stop"` (split off, size cap, P16).

## Quellenbindung (Code-Prüfungen)

`docs/concepts-knowledge.md`: pages, one spelling, anchors, slots, reducers, card and graph; the tier
settle („Stufenabgleich“): `docs/concepts-settle.md`.

## Upload-Ablauf

`docs/concepts-team-upload.md` (split off, size cap, P9h5): the request, the Reader join, facts and cards, picture
pages, the order to the linker, the preview and measure.txt.

## Befunde aus den Abo-Läufen

`docs/concepts-team-findings.md` (split off, size cap, P9h4).

## Date writers

Root rule 4: a memory unit's `ladderDueDate` is the memory rule's pristine plan, `nextReviewDate` the
day derived from it (study-day mask, exam window, pull, exam snap). Only these files write them, each
keeping both on every write, a row update a compare-and-set on `version` (≤ 2 re-read retries),
never a `$transaction` around rows (root rule 5):

- `src/lib/concepts/concept-memory-store.ts` — new units (`introduceUnits`: both dates the intake
  day), graded attempts (`applyAttemptSignal`), the debt demotion (`markSweepOnly`: `nextReviewDate`
  cleared, the plan kept).
- `src/lib/concepts/concept-memory-replay.ts` — a changed attempt (audit, appeal, report, override,
  refutation) replays its units from their attempt history.
- `src/lib/concepts/concept-adopt.ts` — an adopted ladder core's row, created once with the
  Concept's two instants (a unique clash, `src/lib/db.ts › isUniqueViolation`, = there); „Einplanen“ goes through `introduceUnits`.
- `src/lib/concepts/concept-dial-schedule.ts` — windows, sweeps, Teil pulls, the study-day mask:
  `nextReviewDate`, `examId`, `windowDay`, `windowDoneAt`, `pullDay`, `pullReason`.
- `src/lib/concepts/concept-focus-store.ts` — the attachment focus (`docs/concepts-attach.md`):
  `sweepOnly`, `focus`, `focusAt` and the derived `nextReviewDate` (cleared as `markSweepOnly` clears it, re-derived on a
  restore by `src/lib/concepts/concept-dial-schedule.ts › derivedDay`, a ladderless row through `replayUnit`); `ladderDueDate`
  only with `nextReviewDate`, on a lift (a born-sweep row of a foreground concept, both dates T2's intake day, by E − 2
  of a near exam: `src/lib/concepts/concept-memory.ts › focusIntakeDay`) and on an unanswered `up` release (both null,
  its born state again — the only ladder → null write). An `add` row comes from
  `src/lib/concepts/concept-fact-store.ts › syncUnitRows` (`focusAdd`, through `introduceUnits`, both dates its intake);
  released unanswered it is deleted. A release he answered (`concept-merge-units.ts › answeredSince`) writes no date:
  the row stays spaced as it is, only `focus` and `focusAt` change.
- `src/lib/concepts/concept-catch-up.ts` — „Aufholen“ (`docs/concepts-exam.md`): `restoreParked` is the inverse of the debt
  demotion for a row he never answered — `sweepOnly` off and `nextReviewDate` re-derived by `derivedDay`, `ladderDueDate`
  untouched; one `updateMany` per due day whose `where` repeats the parked state (a row another writer changed is left).

Window and mask writes never touch `ladderDueDate` (deleting an exam restores `nextReviewDate`
byte-identically). P14 adds none: an Übungsblatt's procedure units are introduced through
`src/lib/concepts/concept-memory-store.ts › introduceUnits`. P15 adds none: a merge moves rows (onto the target, or onto
the fact or core that stands, `src/lib/concepts/concept-merge-units.ts`) without a date — a sweep-only row it turns spaced
drops both, and its sweep exam, for its replay (turned by a focus lift, it takes the marker `up` along; a chronic one an
unanswered lift never turns) —; a refine, a duplicate's two rows, a procedure fold and the target's core
replay through `src/lib/concepts/concept-memory-replay.ts › replayUnit` (a fact over every answer it stands for, a core
from its seed, `› coreSeedOf`; a spaced row without a ladder day is never „unchanged“).

P16 adds none either: a lecture delete re-homes before it deletes — `docs/concepts-transition.md › "Lecture delete"`.
Referat projects (2026-11-30) add none: a project's rows are written by the writers above, and its scope only reads
(`docs/concepts-project.md`).

## Suites

Every team suite and what it pins, by build phase: `docs/concepts-team-suites.md` (split off,
size cap, P9f), the knowledge side's in `docs/concepts-knowledge-suites.md` (P9h5 part B), the item suites in
`docs/concepts-items-suites.md`. Run one with `node tests/run.mjs conceptcontracts`.

## Begriffe

- **Team-Engine** — Konzept-Lernen's queued agent team (engine `team`).
- **Konzept-Engine** — `AppConfig.conceptEngine`, set by the one switch „Konzept-Lernen (v2)“ in
  /admin (on = „Team“, this engine); „Leiter“ (the review ladder below) is a legacy account's value.
- **Team-Lauf** — one run of the team (an upload, a Runde's grading, a night): its tasks and
  its call cap.
- **Nachtlauf** — the nightly run (from 02:00 Berlin, or when today's budget is done): code
  plans tomorrow's needs, the authors write the items, the item check tests them.
- **Haupttutor** [2026-11-28 as „Teamleitung“; 2026-12-30] — role `lead`: the one model that sees the whole picture. The
  night counts a brief („Lagebild“) and plans its ONE call only when his inputs changed; it writes „Notiz vom Team“ onto the
  Heute desk and a logbook and picks the answers the team comes back to. No date, no setting: `docs/concepts-lead.md`.
- **Fachtutor**, **Nachfassen** [2026-12-30] — roles `tutor` (reads his answers in one module) and `author_follow` (a question
  that quotes his own sentence). Their calls are the night's own, beside the authors': `docs/concepts-tutors.md`.
- **Wochenlauf** — the Saturday run: cross-module links and connection items for at most two
  modules a week; [2026-10-20] off (`CONCEPT_POLICY.connections`, `docs/concepts-graph.md`).
- **Im Bau** — the lectures still being built, or stopped mid-build
  (`src/lib/concepts/concept-team-runs.ts › buildingLectureIds`; a ladder lecture only through the
  Nachbauen run its `buildRunId` names), each a badge on the desk with „Stoppen“, „Fortsetzen“ or
  „Nochmal bauen“.
- **Nachbauen** — one ladder upload rebuilt under this engine: its facts, cards and new units from the
  archived original, the ladder's own rows untouched (`docs/concepts-team-upload.md › "Nachbauen (Import)"`).

## Leiter-Engine

Engine `ladder` only (the default; `AppConfig.conceptEngine`), moved verbatim from `docs/concepts.md` in P16; hub: `docs/concepts.md`.

### 3. The model

- **Lecture** (planned table ConceptLecture): one per topic of an upload (1–3), never an
  SRSItem, so no v1 reader ever sees it. Holds title, summary, notation, material language
  and the archived material (same JSON shape as v1's `sourceMaterialContent`).
- **Concept** (Concept): the scheduled card. Rank A/B/C, kind, the card JSON (the
  mini-blueprint), Stufe 1–5, phase review|relearn, maintenance laps, lapse counters, cycle,
  `ladderDueDate` (pristine plan) and `nextReviewDate` (derived), exam-pull fields, last
  mastery and outcome, the grader's gap note and next focus, ride-along scores, a version
  column for per-row compare-and-set.
- **Question** (ConceptQuestion): a disposable rendering of a concept at a Stufe. Cycle,
  slot (1–2) and rev (unique together), kind first|normal|relearn|maintenance, operation,
  ride-along concepts, text, hidden EXPECTED, status open|grading|graded|void, claim, answer,
  mastery, core gap, feedback. History is kept.
- **Batch** (ConceptBatch): one graded batch = one grader call; its id is the background
  job id, so the task tray and the stop button work unchanged.
- **Existing tables:** Exam is read by its (userId, semester, subjectMain) key; ReviewLog
  gets one row per touched lecture per batch plus a nullable `source` column ("concepts");
  BackgroundJob gets the types concept_upload, concept_grade, concept_questions; AppConfig
  gets the grant column and the two caps.
- **Rules:** foreign keys only to User and inside the new section, all cascading; nothing
  references SRSItem. Every date writer keeps both dates (root rule 4) with per-row
  compare-and-set and at most two re-read retries, never inside `$transaction` (root rule 5).

**The card** (one per concept, written once from the PDF): KEY, TOPIC, NAME, RANK, KIND,
TRICKY, SAME_AS, DEPENDS_ON, CONFUSED_WITH, DEFINITION, KEY_POINTS, EVIDENCE (paraphrased,
with slide refs; never a verbatim grading key), WORKED_EXAMPLE (mandatory for method and
quantitative A concepts), EXAM_RELEVANCE, PLAN_1…PLAN_5 (how to question it at each Stufe),
AVOID. B/C cards are compact but still carry the five plan lines and one evidence line.

### 4. Call budget, prompts, dispatch

| run | calls | what each call gets | PDF |
|---|---|---|---|
| upload | 2 | inventory: the material + the module's known concept names → topics, concepts, cards · first questions: cards + plan line | 1st only |
| graded batch | 2 (1 when no slot is needed) | grader: cards, questions, answers, images · writer: next slots | no |
| refill | 1 | every question debt outside write backoff, up to 30 slots; single-flight (a live concept_questions or concept_grade job of the user answers busy before any spend) | no |
| Einspruch (step 7) | 1 | one question re-graded with its PDF, on the student's request | yes |
| v1 lecture import (step 8) | 2 | as upload, from the v1 lecture's archived material | 1st only |

A run never fans out into a call per concept or per question; the student's Einspruch is the
only single-question call. Failure-path retries only: one format-reminder retry for an
unparseable inventory or grader reply.

**Writer validation (code).** Text 40–900 characters; no multiple-choice or cloze patterns;
not a near-duplicate of the concept's last 6 questions (word-trigram Jaccard ≥ 0.6, relaxed to
≥ 0.8 after 2 failed writes); unknown ITEMs dropped; Stufe and kind come from the item, never
from the output. A rejected slot stays question debt with no retry inside the call. After 2
consecutive failures the concept backs off for 24 h (refill and repair skip it) and the
library flags "Frage konnte nicht erstellt werden". Repair and refill also skip concepts
claimed by another live run or a running upload; repair skips every concept while a refill
or another batch of the user is live.

**Prompt keys** (new pair files in `src/lib/prompts/`, wired into the existing assemblers; not
one v1 prompt byte changes, and the snapshot diff must be additions only):

| key | inherits from | returns |
|---|---|---|
| concept_inventory | the blueprint prompt (persona, scope, concept fields, priorities, the spiral turned per concept) + topic_scan's "self-contained topic" criterion | LECTURE, TOPIC × 1–3, CONCEPT × ≤ 20 |
| concept_questions | the single-question rules of the quiz_tag prompts; the absolute multiple-choice, true/false, matching, checkbox and cloze ban; notation; the vignette rule; the rescoping idea of v1's five-author prompt (removed 2026-11-29, legacy/v1/README.md). New: length caps; difficulty from the operation and cue removal, never from length; never rebuild a slide table, diagram or list; never compound multi-part questions (at most one "und warum"); never ask for slide wording; differ from the concept's previous questions in scenario, wording and operation; two slots = different operations and angles | QUESTION × slots |
| concept_level_1 … 5 | the pedagogy layer of quiz_tag_1/3/7/21/60 (aim, thinking steps, preferred forms, cue rule); the mix text of `src/lib/quiz/quiz-level-specs.ts › QUIZ_LEVEL_SPECS` copied read-only; Stufe 5 adds the mastery_quiz rules | — |
| concept_relearn | retry_quiz_fail: triage the last result, attack exactly that error, one rung lower | — |
| concept_chem, concept_psych | the v1 generation addenda without sheet, ledger and AQU references | — |
| concept_language | v1's inline language instruction without the "Aufgabe N" pin | — |
| concept_grade | co_pruefer (reconstruct the expectation, now from the card; criteria; answer forms; core gap) + chef_pruefer's batch summary. New: "not on the card ≠ wrong", never reward length, MASTERY and CORE_GAP judge the primary concept only | ASSESSMENT × answers, BATCH_SUMMARY |

**Composition.** Inventory = concept_inventory + concept_language. Writer = concept_questions
+ the concept_level blocks for the Stufen present (ascending) + concept_relearn if a relearn
item is present + chem or psych addendum + `src/lib/prompts/quiz-prompts.ts ›
studentContextFor` + concept_language. Grader = concept_grade + the v1 notation grading
addendum (+ psych didactics) + concept_language.

**Dispatch.** Only `src/lib/llm/gemini-retry.ts › generateContentWithRetry`, always with the
userId (Abo gate, `subscriptionOnly`, Muse, metering) and a cancel check; each run wrapped
once in `src/lib/llm/gemini-cli-logins.ts › withGeminiCliModuleRotation`. Models through
`src/lib/llm/model-resolution.ts › resolveStepModels` and `src/lib/llm/step-models.ts ›
modelForStep` with EXISTING keys: inventory → blueprint, every question writer → next_quiz,
grader → copruefer. `src/lib/llm/step-models.ts › PIPELINE_STEPS` stays untouched (v1's explainer
check beside it left on 2026-11-29). Meter
labels: concept_inventory, concept_questions, concept_grade, concept_appeal.

**Markers.** Text only; no JSON mode exists (the Abo drops it, Muse re-routes to billed Pro).
Repeated ===X_START=== / ===X_END=== blocks matched by a key field (KEY:, ITEM:, Q:), never by
position; single sections by the same reader (v1's `extractSection` left on 2026-11-29). Machine labels are
English in both halves; a parse miss never falls back to raw text.

**Language.** Cards, questions, feedback and the ReviewLog text follow the request language
(`src/lib/quiz/quiz-generator.ts › ALLOWED_LANGUAGES`, default German); technical terms stay
as the material uses them, with the original term in parentheses when the material's
language differs (concept_language). The inventory records the material's language.
