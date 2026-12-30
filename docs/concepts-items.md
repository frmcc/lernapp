# Konzept-Lernen — items, grading, feedback (engine `team`)

What the team engine asks and how it grades the answer. The rules are pure modules (no
database, no clock, no model call); the item roles, the item bank and the Runde server sit on
them (P8), the graders and the night run on those (P9), the Runde's screens and the day view on top (P10). The Runde:
`docs/concepts-runde.md`; when and how much is asked: `docs/concepts-schedule.md`; queue and roles:
`docs/concepts-team.md`; the desk, library and exam screens: `docs/concepts-desk.md`; hub: `docs/concepts.md`; the ladder
engine's run lifecycle and shell couplings: „Leiter-Engine“ below. Its „v1 only (sidelined)“ podcasts row stays the
ladder's: under engine `team` NotebookLM is coupled again, a video per Kern concept and the Bibliothek's port
(`docs/concepts-notebooklm.md`, 2026-10-28).

## Überblick

- **The AI decides the verdict of every typed answer, leniently** ([owner, 2026-10-23] „gut genug“: the micro-grader's
  VERDICT, the deep grader's pass; `docs/concepts-grading.md`); a tap is compared by code, a blank or „Weiß ich nicht“ costs
  no call. **Code owns the rest** (charter D, E, G): keys, dates, caps, the DAG and the batching, ACCEPT growth, option order,
  requeue position, error route. Keys come from teachable facts only
  (`src/lib/concepts/concept-facts.ts › isTeachable`); „Prüfen“ shows only the PDF's words (`docs/concepts-runde.md`); any
  other model line he reads passes `checkModelText` or is replaced by code-rendered fact text (D62). Code checks every quote
  a grader gives for what is no verdict (a list's member hits, a confusion); confidence never reaches a grader; no date
  writes here (the dials own both dates).
- **Contracts:** `src/lib/concepts/concept-item-contract.ts` (families, statuses, climb
  contexts, report reasons, override refusals) and the server-only secrets of
  `src/lib/concepts/concept-item-types.ts`. Numbers: `CONCEPT_POLICY` (`session`, `audit`,
  `format`, `relearn`); the few a module keeps are named constants in that module.
- **No quiz import** (D67): `src/lib/concepts/concept-item-checks.ts › checkDeepText` carries
  `src/lib/quiz/concept-questions.ts › rejectQuestion` (Mirrors row in `src/lib/team/AGENTS.md`).

## Familien

| family | graded by | shape |
|---|---|---|
| `reverse_cue` | micro (code's match a hint) | „Wer zeigte …?“ against a `TermKey` (key, page forms, verified equivalents, model forms `pending`, persons, number) |
| `forward_cue` | micro | `forward`, `study_brief` (only with a verified design AND result fact, K-B3) or `core`; elements from the fact tuples |
| `set_recall` | micro, the whole list | member labels only, never their values (K-B2) |
| `statement` | a bare tap code, with a reason micro | one teachable fact, true or code-mutated; mutated only after a production success (K-B9) |
| `single_choice` | code | key + 2–3 code candidates, inside the practice closed share only |
| `case_choice` | code | „Fall zum Ankreuzen“ [owner, 2026-11-24]: a Kern's vignette with the concept's name among 2–3 partner concepts, derived by code from a live deep item (`docs/concepts-format.md › "Fall zum Ankreuzen"`); one closed event of the core |
| `deep` · `chain` | pro | depth 1–4 (`DEPTH_OPERATIONS`); a chain is graded once, after its last step |
| `retry` · `why_wrong` | micro | „Nachfassen“ after a deep result is seen · „Warum ist ‚…‘ falsch?“ |

Procedures (P14): an Übungsblatt's worked, faded and full items, „Rechenaufgaben“, graded by the micro-grader against the
Musterlösung ([owner, 2026-10-23]); integration items (P15): „Verknüpfungsfragen“, below. Mock items (`holdout`, P12): a never-exposed live item a mock's
blueprint took, or one its holdout author wrote for a fresh slot (`docs/concepts-exam.md`); never served in practice.
Discrimination is a form: a leech with a confusion gets a pair or a single choice (K-B8).

## Auswahl

`src/lib/concepts/concept-item-select.ts › selectItemForUnit` maps the dials' form request to a
live, non-holdout item or an `AuthoringNeed` — or both: the fallback is served now and the
missing item is queued („Frage wird geschrieben“ only when nothing is servable). Closed forms
come only after the first production success and fall back to production, never the other
way; sets whole until `SET_WHOLE_UNTIL` successes, then weak members (missed in one of the last
two list answers, `src/lib/concepts/concept-items-store.ts › weakMembersOf`; [P9c] a member
without its own row is asked on its set's row, which it never grows,
`src/lib/quiz/team-items-reads.ts › bookingOf`); deep items rest
`DEEP_REST_STUDY_DAYS`; an exam-format request (`examFormatDeepDays` before the exam) serves an
item with `ConceptItem.examFormat` first, else the practice item plus an exam-format need; from
depth 2 a Study's every third deep review is a chain; a Kern slot rejected
`DEEP_REJECTIONS_TO_CORE` times serves a core recall. [P9h2, call 1] A core unit without a live core recall serves a
fact's card standing in for its dead core item (QuickTarget `stand_in`, after the core recall, no need;
`src/lib/concepts/concept-memory-events.ts › standInCoresOf`, booked by `src/lib/team/team-item-standin.ts ›
bookCoreStandIn`: run 7's L41 for ART); one answer moves its fact row and the core row (`› unitRefsOf`), and a queued
stand-in holds both in the day's plan (`src/lib/concepts/concept-plan-load.ts › loadPlanData`). A deep confident error serves its relearn
statement first: the relearn author must write `ConceptItem.form` = `RELEARN_FORM`. [owner, 2026-11-24] A `case` request
(`› caseTwinFor`) serves a core's ticked case twin — live, rested `DEEP_REST_STUDY_DAYS`, never a hypercorrection's or an
unproduced core's turn — and falls back to the core's production form with no need (code derives twins, no author writes
one); no other request serves a twin. A procedure stage rotates its Übungsblatt's
sub-task groups and falls back to the nearest stage its bank holds („Rechenaufgaben“, `docs/concepts-sheet.md`).

## Autorenprüfungen

Checks 1–14, key terms, element sense, the core cue and the blind check's inputs:
`docs/concepts-item-checks.md` (split along the size cap, P9d).

[owner, 2026-10-20; the depth preview on his Entwicklungspsychologie lecture] The blind check (`src/lib/prompts/quiz-concept-item-check.prompt.ts`)
reads an own example with the feature that makes it fit as one task (rule 3) and its example as his work, no OFF_CONTEXT while
CONTEXT defines the concept well enough to test one — what the question itself claims still counts (rule 4); both own_example
drafts had died there, a form no draft could pass; a vignette whose situation restates the concept's definition is a LEAK (rule 2: six of eight vignettes did, judged
blind). The depth author (`src/lib/prompts/quiz-concept-depth-author.prompt.ts`, its rule 4) is told the same: a vignette shows what
one observes, never the definition reworded; a RULE_OUT partner is one FACTS and PARTNERS set apart, never a broader term the
concept belongs to („Nischenwahl … warum nicht Genotyp-Umwelt-Passung?“ was wrong: Nischenwahl is the active Passung). A blind
check of ≥ 2 drafts that times out is checked again in halves (`src/lib/team/team-item-reducers.ts › itemCheckReducer`).

## Mutationen

`src/lib/concepts/concept-mutations.ts › candidatesFor` builds what code offers as wrong (a
model never invents a distractor), each candidate with its source fact ids and a rendered
`why`. Single choice needs two (`› singleChoiceAllowed`, K-R10); there a direction flip needs
the direction word in the key and an author swap the author as the key, because an option
replaces the key side. A number keeps the key's printed style (.91 → .78). `› basisAllowed`
keeps a concept's statements near half true.

## Autorenaufträge

`src/lib/concepts/concept-item-dag.ts` turns work into tasks with deterministic keys:
`› planQuickChunks` (T1 first, T3 only a spaced row's — the focus makes one —, else library only), `› quickTasks`, `› planCheckTasks`,
`› planDepthTasks`, `› planClosedTasks`, `› planRelearnTask` (ONE a study day),
`› planHoldoutTasks`, and `› keyRecheckTasks`: the night's ONE key re-check — one `item_check`
(`chk:key:<studyDay>`: the reverse cues among the candidates, or on a day without one the single
choices by the context lens) and one fact recheck; a set's or statement's key is its facts' text,
so the fact recheck is its check (`factOnlyItems`).

## Autorenrollen

IO, drafts, the blind check, the rejection loop, re-asks, list plumbing and the item preview:
`docs/concepts-item-authors.md` (moved along the size cap, P10).

## Code-Bewertung, LLM-Bewertung

Code's matcher (`src/lib/concepts/concept-match.ts › gradeTerm`), the keyed grades, the quote check
and the verdicts: `docs/concepts-grading.md` (split along the size cap, P9h4).

## Bewerter, Tiefe, Nachtlauf

Graders: IO `src/lib/grading/team-grade-io.ts`, reducers `src/lib/team/team-grade-reducers.ts`
(module headers). Deviations: a disputed audit keeps the answer `graded` (Einspruch stays; the
signal's `audit` voids memory and depth); a key re-check still unanswered on its last night
(`team-resolve.ts › KEY_RECHECK_NIGHTS`) drops the gate unjudged (`no`), never refutes; EXAM_FORMAT
shows `concept-mocks.ts › MOCK_ITEM_MINUTES` (`team-depth-io.ts › examFormatLine`: a profile's
`durationMin` is the whole exam). Patches: `team-resolve-appeal.ts › stagePatches` (anchor kind by the builder's
rule, [P9h review] `› patchAnchorKind`) → one pro `verify:patch` of fact and correction. Depth: `src/lib/team/team-depth-reducers.ts`, the rejection
loop (the blind check's too) `team-depth-rejections.ts › withDepthLoop`. Night:
`src/lib/team/team-night.ts › planNightModule`, `team-resolve.ts › resolveModule`. Preview:
`npx tsx scripts/concept-grade-preview.ts --demo`.

[2026-11-28] **A Kern no call can serve.** The upload books a dead core's stand-in once, at the end of its item work
(`docs/concepts-item-checks.md`, „stand-in“); a Kern it missed — that work ended early, or no card was live yet — kept a
core need, and every night planned an `author_quick` holding nothing but that core: the composer had nothing to write,
the call failed after its retries and its `:pro` re-run (the owner's account: 8 Kerns, 16 failed tasks a night, up to 23
nights, each night `degraded`). Now, before the day's needs, `src/lib/team/team-item-standin.ts › serveOpenCores` takes
every Kern with an unmuted core row, no live core item, no live booking and a CORE block no call composes („core“ marked
on a core fact, or no core fact left): it books the Kern's live card (0 calls), else
`src/lib/team/team-night-authoring.ts › authoringTasks` plans no core call for it and asks ONE forward of its first core
fact a forward may ask (A1's `redo` from core, first among the quick calls; none while a card of that fact is on its
way, at most `› CORE_FORWARD_NIGHTS` nights per fact), else the Kern gets its `KERN_CORE` line and no call. The night's
commits name them (`standIns`, `coreForwards`, `coresOpen`); a Kern whose core a call can still write keeps its core
call. Suite teamnight (`tests/test-team-night-cores.ts`).

[2026-11-28] **Nothing to write fails once.** A composer that finds nothing left to ask — the quick author, the closed
author, the item check (`src/lib/quiz/team-items-io.ts`) — throws `src/lib/concepts/concept-team-types.ts ›
NothingToWriteError`. `src/lib/concepts/concept-team-policy.ts › classifyFailure` reads it as permanent: the task fails
at its first attempt with „Nichts mehr zu schreiben“ (`› TEAM_TASK_ERRORS`), the call the executor booked before it
composed goes back to the run's cap (`src/lib/team/team-exec.ts › executeTask`), and the item roles plan no `:pro`
re-run for it (`src/lib/team/team-item-reducers.ts`). Before, such a task was tried three times and once more on „pro“,
each attempt on the run's cap. Suite teamdrain (`tests/test-team-exec-nothing.ts`).

## Sitzungsregeln

`src/lib/concepts/concept-session.ts`: `› nextMove` (quick misses come back after
`› requeueGap` items; deep items and mock answers never), `› skipPending` and `› verdictLanded`
for grades still out (an open mock sitting's queue stays frozen, SEC12-01), `› criterionFor` (reads the memory dial's `intakeCriterionFor`, so the
Runde asks exactly as often as the dial needs), `› criterionStatus` (an override settles the
unit for the day, and so does a correct tick: `docs/concepts-format.md`), `› insertAt` (a slot's gap counts servable items only, items still being graded passed over; D5), `› retryPlacement` (no auto-advance: every reveal waits for „Weiter“, [owner, 2026-10-23]),
the confident-error gate (`› isConfidentError`, `› confidentErrorGate`, `› factsToRecheck`,
`› resolveConfidentError`) and `› reportPlan` („Folie sagt etwas anderes“ suspends the facts at
once). An item that leaves `live` mid-Runde — a reported item (any reason), the other items of a fact „Folie sagt etwas
anderes“ suspended, the items a dropped or
appeal-corrected fact made stale — leaves every open study Runde
(`src/lib/concepts/concept-runde-queue.ts › dropFromOpenRunden`), and a grade landing later never requeues it
(`src/lib/concepts/concept-attempt-grade.ts › moveFor`); a pending practice answer keyed on a dropped fact is void, a
Probeklausur's is graded at its submit (bug sweep #34).

## Selbsteinschätzung

`src/lib/concepts/concept-calibration.ts`: `› calibrationBuckets` over 7 and 28 study days of
graded spaced practice — deep answers by tapped level, quick items „geraten“ vs „ohne
geraten“, never „sicher“ (K-M3); `› calibrationVerdict`, `› calibrationMini`,
`› measuredFormMedians` (the planner's form minutes). Response time never sets a confidence.

## Runde

Start, answer, grades, results, the Runde's views and its routes: `docs/concepts-runde.md` (split along the size cap, P16).

## Rechenaufgaben

[P14] An Übungsblatt's calculation items — upload, data, stages, the sub-task groups, serving with its nearest stage, the
screen, grading and the verdict, the stage dial, OPEN — moved to `docs/concepts-sheet.md` along the size cap (P14 review),
beside the author's request and checks (`docs/concepts-item-authors.md › "Verfahrens-Autor (Übungsblatt)"`).

## Zusammenhänge

[P15] The module graph — merge proposals, „Zusammenführen“ and „Getrennt lassen“, the reviser and the merge's revision — and
the weekly integration items („Verknüpfungsfragen“, family `integration`) live in `docs/concepts-graph.md` ([2026-10-20] off: no week run). In short:
`plan_week` authors ≤ 2 items for ≤ 2 modules a Saturday, never holdout; an item not done on its Saturday is kept for the
next Saturday once, then retired (`src/lib/concepts/concept-integration.ts › integrationExpiry`) — the semester sim
(`scripts/concept-semester-sim.ts`) retires it at once; an answer moves the Kern core rows it names, never the per-concept
depth dial.

## Tagesansicht

The desk's day under engine `team` — the day view, its tap lines, the exam strip, the budget and a Probeklausur on the
desk — moved to `docs/concepts-desk.md › "Tagesansicht"` along the size cap (P13), beside the library
(`docs/concepts-desk.md › "Bibliothek"`) and the exam screens (`docs/concepts-desk.md › "Profil und Prüfung"`).

## Suites

The item suites and what each pins: `docs/concepts-items-suites.md` (moved along the size cap in P9h2 and
P9i2). Run one with `node tests/run.mjs conceptmatch`.

## Begriffe

- **Runde** — one sitting of one module; its queue and requeues live on `ConceptRunde`.
- **T1 · T2 · T3** — a fact's tier; the chip's tip comes from `src/lib/concepts/concept-labels.ts › tierLabels`
  (`› TIER_LABEL` = its value under `CONCEPT_POLICY.facts.t3Role`): T1 „Kern der Vorlesung“, T2 „wichtig“, T3 under
  t3Role "library" (the default) „nur in der Bibliothek — wird nicht abgefragt“ / "library only — never asked", under
  "sweep" „nur vor der Klausur“ / "only before the exam" (P16, the owner's hand-over 2026-10-14).
- **Fakt · Liste** — an anchored proposition (`ConceptFact`) · a group of facts asked as a list
  (`ConceptFactSet`).
- **Anker (Folienbeleg)** — the verbatim slide quote a fact stands on (not the ladder's Stufe).
- **Typisierte Karte** — a concept's card rendered from its verified facts by KIND.
- **Nachfassen** — the RETRY item after a deep answer missed a core element.
- **Fall zum Ankreuzen** — a Kern's vignette asked as a ticked choice among the concepts he could mistake it for (family `case_choice`).
- **Frage melden** · **Folie sagt etwas anderes** — his report of an item · of the fact behind it.
- **Ich meinte das** — his override of a „falsch“ on a key code's matcher found no match for, [owner, 2026-11-01] a slip of it only: right for the Runde, a weak memory event.
- **Erst ansehen** — a new unit shown with its anchor before he recalls it: no credit, no miss.
- **geraten · unsicher · sicher** — his confidence; quick items carry only „geraten“.
- **Zweitbewertung** — the audit of a deep grade; a different verdict voids the answer.
- **Einspruch** — his appeal against an LLM grade (a key's, a list's, a calculation's too, [owner, 2026-10-23]).
- **Nicht bewertet** — an answer no grader could grade: kept, never counted, „erneut bewerten“.
- **Selbsteinschätzung** — his calibration: how often he was right at each confidence.
- **Tagesansicht** — the desk's day under engine `team`: minutes, Runden, new results, „Im Bau“ and
  what was left out.
- **Übungsblatt · Musterlösung** — an exercise sheet · its printed solution, the truth every Rechenaufgabe is held to.
- **Teilaufgabe** — one numbered sub-task of a sheet („Aufgabe 2b“); its stages share it.
- **Rechenaufgabe** — a procedure item: vorgerechnet (worked), mit Lücken (faded) or frei (full).
- **Nebenrechnung** — the working area under a calculation; never sent, never graded.
- **Zusammenführen · Getrennt lassen** — his tap on a merge proposal: the two cards become one · never again.
- **Verknüpfungsfrage** — a weekly integration item over two connected concepts (`docs/concepts-graph.md`).

## Leiter-Engine

Engine `ladder` only (the default; `AppConfig.conceptEngine`), moved verbatim from `docs/concepts.md` in P16; hub: `docs/concepts.md`.

### 6. Run lifecycle

Both runs follow `docs/recipes.md` R12 (job row, `src/lib/jobs/pipeline-cancel.ts ›
makeCancelChecker`, `src/lib/jobs/job-heartbeat.ts › startJobHeartbeat`, NDJSON events of
`src/lib/jobs/ndjson-stream.ts › NdjsonEvent` unchanged) with one recorded deviation: two
commit points.

- **Upload:** intake as `src/app/api/quiz/route.ts` (grant 403, `src/lib/billing/module-credits.ts ›
  assertCanAffordModule`, file limits, `src/lib/quiz/upload-contract.ts › isSupportedUpload`,
  `src/lib/uni/uni-material-fetch.ts › fetchUniMaterial`) → inventory call → parse, SAME_AS,
  A-cap → archive → commit 1 (lectures + concepts; A tracked at Stufe 1, due tomorrow) →
  first-questions call → commit 2. A stop, `SubscriptionOnlyError` or failure before commit
  1 saves nothing and is retryable (nothing parses → one format-reminder retry, then an
  error). After commit 1 the run always ends with `done`, never an error: the concepts stay
  and missing questions become question debt ("N Fragen fehlen — erstellen"), so
  `src/hooks/useUploadPipeline.ts › useUploadPipeline` does not restore the form and invite a
  duplicate upload. A lecture still building after 15 minutes is deleted on the next deck or
  library read.
- **Batch:** claim (only open questions of due concepts; nothing spent) → grader call →
  parse (a missing block or "MASTERY: -" releases that question back to due) → commit A
  (grades final, outcomes, ride scores, promotions, one ReviewLog row per lecture; the
  assessment renders now) → writer call (cycles this run's own compare-and-set decided,
  promotions, void replacements, up to 10 repairs; ≤ 30 slots) → commit B. After commit A
  the run always ends with `done`: no credits, a stop or `SubscriptionOnlyError` in the
  writer stage record the unwritten slots as the batch's missing count, and repair heals
  them. At most 20 answers and 20 images per batch. The run:
  `src/lib/grading/concept-batch.ts › runConceptBatch` (its format-reminder retry text lives
  there, outside src/lib/prompts).
- **Refill:** `src/lib/quiz/concept-writer.ts › runQuestionRefill`, admitted before any spend
  by `src/lib/quiz/concept-writer.ts › claimRefillJob`; the batch's writer stage shares its
  one writer call, `src/lib/quiz/concept-writer.ts › writeConceptQuestions`. The design named
  concept-questions.ts as their home; that file stays the pure request/parse module the parse
  suite imports without a database.
- **Refund rule:** refund the metered sum (`src/lib/billing/metering.ts › refundCredits`,
  action concept_grade_refund) only when a grade run ends in an error with zero grades
  persisted: the grader reply is still unparseable after its retry, every claimed lecture was
  deleted mid-run, or a stale grading batch is swept to error. Never on a stop (also before
  commit A, as the tray's stop confirm says), a partial success or a writer-stage failure.
  Uploads are never refunded.
- **Errors** reach the student as `src/lib/concepts/concept-run-errors.ts ›
  conceptRunErrorMessage`, never raw provider text (the job row keeps it).
- **Stale claims** are released by heartbeat (the job is not live or its heartbeat is older
  than 10 minutes), never by claim age; reconcile finishes graded-but-undecided cycles as
  of their last grade and never touches a live run's cycles.
- **Abo:** every spawn holds one of its login's `sessionsPerLogin()` sessions (default 1) at
  `src/lib/llm/gemini-cli-runtime.ts › withAgySessionGate`; prompts never ask the model to run anything
  (`src/lib/llm/gemini-cli-agent.ts › NO_SHELL_NOTE`).

### 7. Shell couplings

| surface | what v2 does |
|---|---|
| upload tab, Uni-Portal handover | reused through `src/hooks/useUploadPipeline.ts › useUploadPipeline`: with the grant only the URL, the done step and the done copy change |
| dashboard, library | the orchestrator (`src/components/shell/DashboardClient.tsx › DashboardClient`) swaps only the children of the existing keyed wrappers; one hook call; ≈ 2.2 of 2.7 KB size headroom |
| answering, assessment | `src/components/quiz/QuizTaskCard.tsx › QuizTaskCard` and `src/components/grading/TaskReviewCard.tsx › TaskReviewCard` reused; the grader writes v1's feedback labels so `src/lib/grading/feedback-parse.ts › goodAnswerBullets` keeps working |
| Abendkapitel, Statistik, calendar done | fed by the v2 ReviewLog rows, one per touched lecture per batch (`src/lib/reading/daily-reading.ts › runDailyReading`, `src/lib/reviews/review-query.ts › fetchPassRate30`): level = lowest pre-grading Stufe − 1 (maintenance → 5/6), so the "Tag N" labels hold; passed = that lecture's mean mastery ≥ 80 and no core gap; feedback = code-built text ≤ 1,500 characters in the UI language; itemId = the lecture id; source "concepts"; no v1 edit |
| push, calendar feed | gone with v1 (2026-11-29, read in the code 2026-12-03): `src/app/api/push/due/route.ts › POST` sends nothing — Konzept-Lernen has no morning push — and `src/app/api/calendar/route.ts › GET` serves an empty calendar, kept for subscribers. Until then: only with concept rows and the grant, the due-daily push added min(due v2 questions, daily cap) and the ICS one all-day event per Berlin day with planned questions in the next 60 days (yyyymmdd from the Berlin day number, never from `src/lib/reviews/ics.ts › formatICSDate`: v2 dates are stored as 22:00/23:00 UTC of the previous day) |
| exams | the ladder's recompute in its own try/catch (v1's recompute and its `rescheduled` count, which it once sat beside, left on 2026-11-29); a concepts count joins the response only when > 0 |
| tutor, podcasts, Verständnis-Check, comparison mode, explainer | v1 only (sidelined); all left with v1 on 2026-11-29; the NotebookLM settings stay reachable |

**Placement.** New domain `concepts`: data, scheduling, queries and the client contract, no
prompt text. Prompt-composing code lives in concept-* files under src/lib/quiz and
src/lib/grading (the prompt-import rule), the flow map under src/lib/explainer. Hooks: one v2
hook called by the orchestrator, sub-hooks called by it only; with the grant off it is inert
(no fetch, effect or listener) and returns null views, so the ternaries pick the v1 children.
One recorded exception to the views' `name={name}` rule (`src/components/AGENTS.md`): the
answer-widget values and refs go into the v2 hook as shorthand params and reach the desk
bundled as its `sheet`, which keeps the orchestrator inside its size headroom. No v2 overlay,
no new key listener. New API URLs under /api/concepts/; v1 URLs are frozen. Every
/api/concepts/ route re-checks the session (401) and the grant (403) on the server and scopes
every query to the user (a foreign id answers 404). No route returns a question's EXPECTED
or the text of an open question whose concept is not due: pre-written next-cycle questions
stay unseen, and the assessment shows next dates, never the next question's text. From step
3 the in-app v2 flow map is pinned by its own suite: every concept prompt key, call count and
meter label must match the map; until then the published map is updated with every step.
