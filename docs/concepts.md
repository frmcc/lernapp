# Konzept-Lernen — hub: status, engines, invariants, doc map

Konzept-Lernen replaced v1's lecture-sized quizzes with per-concept spaced repetition. It was
built beside v1 in the same app, same deploy, same database, and is switched on per user by the
admin grant `concepts`; since 2026-11-29 it is the only engine — v1 is removed (`docs/decisions.md`)
and an account without the grant sees „Konzept-Lernen ist noch nicht freigeschaltet“. The outer
shell (sidebar, settings, credits, Uni-Portal, Abendkapitel, admin) is shared. Two engines serve the grant: the agent team
(`team`, built in sixteen phases) — since the owner's one switch of 2026-10-15, turning Konzept-Lernen on puts an
account on it — and the review ladder (`ladder`, live since srs-saas-00022-9mx), now only the legacy value of an
account granted before that switch, no longer offered („Engines and the switch“). This page is the hub: the build status, the switch,
the invariants both engines keep, which concepts-*.md to read, where the ladder's former
§3–§7 live, the walkthrough and the go-live steps. Governance: root rule 7 and the
2026-09-24 and 2026-09-25 entries in `docs/decisions.md`.

The original design documents (the ladder's, the team's build book) are not part of this
copy; where a comment cites one, these docs hold what still counts.

## 1. Build status — small steps, each one testable by the owner

The owner tests after every step and decides the next one. Work happens on branch
`v2/concepts` in the worktree .claude/worktrees/concepts-v2, never in the main checkout (root
rule 11). A step merges to `main` as one fast-forward, rebased first, complete, grant-gated.

Done per step = root "Commands and done", plus: `npx prisma generate` after a schema change;
the prompt snapshot shows no changed hash for a key the step did not mean to change; the
reading and prompts suites pass without an edit to them; for a step that edits the
orchestrator, a dev-local walkthrough (also as an ungranted user, who sees the „nicht
freigeschaltet“ notice) and the owner's UI-oracle run, `docs/recipes.md` R17 step 4. (Until
2026-11-29 the list also held v1's byte-identity and its suites.) A step that edits `src/components/shell/DashboardClient.tsx` merges only once the
main checkout holds no uncommitted edit to it or to the generated map (a peer's pending work;
never stash or commit a peer's files) and re-measures the file against its size allowlist.

| step | the owner tests | contents | status |
|---|---|---|---|
| 0 | — | rule 7, the decisions entry, this page, doc-map rows | done 2026-09-24 |
| 1 | the prompts on real lectures: topics, concepts, ranks, cards, first questions | domain `concepts` registered (`docs/recipes.md` R18); the pair files concept_inventory, concept_questions, concept_level_1, concept_language (R3 steps 1–3 and 7 only: v1's explainer map stayed untouched); the pure marker and card parsers with suite conceptparse; `scripts/concept-preview.ts` runs a PDF through both upload calls (`src/lib/quiz/concept-upload.ts › draftConceptUpload`) and writes a readable report. No database, no UI, no grant | built 2026-09-24; three runs on a real lecture (EoAI26-02): run 2 fixed two-questions-in-one, list recall and grader points beyond the question; run 3 the ranking of prerequisites |
| 2 | grading: his answers to those questions, graded against the cards | concept_grade + `src/lib/grading/concept-grader.ts` (suite conceptgrade); the preview's grade mode (`scripts/concept-preview.ts` with --grade, reports in `scripts/concept-report.ts`) | built 2026-09-24; calibration run pending |
| 3 | upload + library in the app on dev-local | the grant (R1 steps 1–7, 9, 10 + step 8's library half); four tables + 3 AppConfig columns + ReviewLog `source` in one migration + `scripts/backup-turso.ts › TABLES`; the upload route (two commit points); the library; the `src/hooks/useUploadPipeline.ts` and `src/components/upload/UploadTab.tsx` edits; concept-contract into `tests/guards/client-safe.json`; the in-app v2 flow map + its suite. No exam layer yet: a new concept's next date is its ladder date (tomorrow). Built: `src/lib/concepts/concept-store.ts`, `src/lib/concepts/concept-queries.ts`, `src/lib/concepts/concept-days.ts`, `src/lib/quiz/concept-upload.ts › runConceptUpload`, routes under `src/app/api/concepts/`, `src/hooks/useConceptDesk.ts`, `src/hooks/useConceptLibrary.ts`, `src/components/concepts/ConceptLibrary.tsx`, `src/lib/explainer/concept-flow-map.ts`; migration 20260924120000_concepts; suites conceptstore, conceptflow | built 2026-09-24; dev-local walkthrough done (EoAI26-02 via the real route: 3 topic lectures, 13 concepts, 6 A, 9 first questions; the failure-before-commit-1 path stored nothing); live since srs-saas-00022-9mx |
| 4 | the daily loop | scheduler and exam planner (pure, suite concepts) with the second exams recompute in `src/app/api/exams/route.ts` (own try/catch), due list, Bewerten, assessment, the writer with concept_level_2…5 and concept_relearn, repair and refill; afterwards the grant goes on in prod | live since srs-saas-00022-9mx (2026-09-24; suites concepts, conceptbatch, conceptstore); study day from 04:00 since 2026-09-25 |
| 5 | Statistik, push, calendar (next) | ReviewLog-fed surfaces checked, push and ICS day events, the exam toast, the in-app flow panel | planned |
| 6 | his controls | daily cap and A-cap settings, load meter, Einplanen / Nicht mehr abfragen | planned |
| 7 | fairness | credits per upload and batch measured; grading with vs without PDF on ≥ 20 batches; Einspruch (closes decision 2) | planned |
| 8 | cut-over (later) | per-lecture import of v1 lectures, per-account dispatch behind `src/app/api/quiz/submit/route.ts` (`src/app/api/grade/shortcut/route.ts` stays v1), v1 internals removed | later |

**Team engine** (`AppConfig.conceptEngine` "team"; book and phases outside the repo, above):
built phase by phase on `v2/concepts`, each phase gated offline (typecheck, `npm run test:strict`
0 FAIL and 0 WARN, `npm run lint:new` silent), the ladder and v1 byte-identical after every one.
Dark until he flipped it on 2026-10-15 („Live schalten“ below).

| phase | the owner can look at | contents | commit |
|---|---|---|---|
| P1 | /admin: the „Leiter · Team“ pills | contracts, schema in one migration, engine switch | f262944 |
| P2 | `GET /api/concepts/team/runs?live=1` (empty) | queue, a drainer per user, Abo lanes, drain and runs routes | 85d550a |
| P3 | the semester simulation's lever table | planner, pure: memory, depth, calendar, minutes, exam layer, mocks; P3b–P3d retunes | 873c948, 56d3660, 514c2f7, a689ff8 |
| P4 | — | source binding, pure: pages, anchor and slot checks, typed card, reducers | 7db68b3 |
| P5 | the flow panel's team nodes | knowledge prompts (DE + EN), composer, role IO | f741497 |
| P6 | a team upload on dev-local | the knowledge pipeline live: upload to cards and memory | 7a14205, 2167bf1 |
| P7 | — | items and keyed grading, pure | cd77864 |
| P8 | a Runde through the routes | item bank and the Runde server | 6359d69, 08361a9 |
| P9 | the grade preview | LLM grading, depth and relearn authors, night run; P9b–P9h6a fixes from the Abo runs, P9i/P9i2 Abo width and a second login | dddadcc … 9399c6b |
| P10 | the desk under engine team | day view in minutes, the Runde card by card, streamed results, queue | 1df3ad8 |
| P11 | a flip: his old concepts due on the same days | his v2 data under team: adoption, twins, Nachbauen, rollback | 5c668df |
| P12 | profiles, budget and mocks through the routes | exam layer server: module profiles, windows, budget, mocks with holdout items | 47e765c |
| P13 | library, profile, exam panel, a mock | library, profile, exam panel, mock screens, calibration, budget, day taps | 684c227 |
| P14 | an Übungsblatt + Musterlösung | procedures: worked, faded and full calculation items graded by code | eb93f14 |
| P15 | a merge tap; the graph | module graph, merges with a new card revision, weekly integration items | 3fa98d5 |
| P16 | this page; the walkthrough; „Live schalten“ | hub docs, flow-map completeness, walkthrough, owner steps, go-live preconditions | the last phase |

**After P16** (owner, 2026-10-15): the lecturer's own goals — a goal reader copies the slides' Lernziele and Prüffragen
before the readers, code keeps the verbatim ones, units naming them are T1, the lecture view shows them
(`docs/concepts-team-upload.md › "Lernziele"`; one migration, 20261015120000_concept_lecture_goals).

**Hörsaal-Modus** (owner, 2026-10-16; switched off for now since 2026-12-30, `docs/concepts-hall.md › "Switched off"`): a reader tab (`/hoersaal/<deckId>`) for following a
lecture live, opened from the Uni-Portal's Materialien since 2026-11-24 (its back link returns there) — a
Vorlesung's or Seminar's slide small, the AI area beside it, „!“/„?“ marks, and a handover into
the SRS pipeline. Step 1 is built, no model call, one migration (20261016120000_concept_hall).
A first AI area (a story per slide) was built and removed again (2026-10-19); step 2 is now
„Zum Merken“, one Abo call per slide as a team run of kind `hall`, no migration:
`docs/concepts-hall.md`.

**NotebookLM** (owner, 2026-10-28; narrowed 2026-11-25): when a team upload run closes and his switch is
on, each Kern concept gets a notebook with the lecture PDF and one explainer Video Overview of that
concept only, one video at a time, minutes apart; „Video erstellen“ picks any concept; the
Bibliothek ports a lecture or a whole module, one notebook per lecture titled like it. Gate: the
`notebookLm` grant, `concepts`, engine `team`; his switch rules only the automatic videos. No model
call (`docs/concepts-notebooklm.md`).

**Referat projects** (owner, 2026-11-30): a section of its own for a Referat or project prepared over months — pick the
module, type the task, add sources. A project is a module of its own that rests in every plan of his days and is planned
alone on its own minutes; its sources run through the team upload, its Runden through the Runde routes, and the night
writes for it. Step 1 of three is built, one migration (20261130120000_concept_project), no new prompt or role; the task
is stored but no agent reads it yet (`docs/concepts-project.md`).

**Merkbilder** (owner, 2026-12-11): visual mnemonics generated through headless `agy` (`image-generator` / Nano Banana)
strictly on the personal Gemini-Abo (zero paid API fallback). One Merkbild per Kern concept is armed when a team upload
closes, plus manual create/regenerate in the Bibliothek; revealed under slide citations after answering in a Runde and
inside concept cards under the due veil (`docs/concepts-merkbild.md`; migration `20261211160000_concept_images`).

**Owner-only steps.** The worktree's .env symlink (agents are blocked from creating it; never
copy .env) — needed from step 1 for real model calls. The UI oracle with the grant off on
every step that edits the orchestrator. The deploy and the backup.

**Migration (step 3).** One additive folder, 20260924120000_concepts, applied to prod with
srs-saas-00022-9mx (2026-09-24); `npm run backup` covers the four tables.

**Migration (team).** One additive folder, 20260926120000_concept_team (18 tables, the queue's
among them), applied by the owner's deploy at go-live („Live schalten“ step 4); `npm run backup`
covers its tables (`scripts/backup-turso.ts › TABLES`).

## 2. Owner decisions (2026-09-24, all approved)

1. **Workload defaults.** At most 6 A concepts per upload (hard maximum 10, every topic at
   least one A) and a daily cap of 60 questions (≈ 75 min), derived together as cap = 10 × A.
   Auto-promotions of B/C: at most 2 per upload. Exam pulls: at most 12 per subject per day.
   Both caps become adjustable in step 6.
2. **Grader without the PDF.** The grader works from the concept card plus the lecture's
   summary and notation. Provisional until step 7 measures card-only against card+PDF on at
   least 20 real batches; Einspruch re-grades one question with the PDF.
3. **Hidden expected points.** Each question stores 2–4 hidden points (EXPECTED) the grader
   uses as guidance the card overrides. This relaxes v1's "no model solutions" rule for v2
   only. No route ever returns `expected`, and no route returns an open question's text
   before its concept is due; after grading the student sees the grader's own "Was eine gute
   Antwort zeigen müsste", as in v1.
4. **Chronic misses.** Leech handling only (from 4 lapses: 1 question per cycle, relearn gap
   ≥ 2 days, a changed representation, a library flag, "Nicht mehr abfragen"). No demotion
   and no "hold" outcome; revisit after 4 weeks of real outcomes.
5. **v1 lectures and Shortcuts.** A v2 account keeps its v1 lectures on a legacy lane and in
   the classic library; no automatic migration (a per-lecture import, 2 calls, can come in
   step 8). The two Shortcut routes stay v1 as listed in step 8.
6. **Approvals.** One grant beyond the grant list's agreed ceiling
   (then beside v1's comparison-mode gate, gone since 2026-11-29); the decisions text. Fallback
   only: if a step takes the orchestrator over its size cap, the step goes on and takes the
   room with one command (`scripts/size-ratchet.ts`; until 2026-11-30 it stopped there and
   waited for the owner to hand-raise the entry).

## Engines and the switch

- **One switch** (owner, 2026-10-15). The admin only: /admin › Konten › a row ›
  „Lernen“ › the pill „Konzept-Lernen (v2)“: on = the team engine, off = nothing to study (v1, the
  old one quiz per lecture, left on 2026-11-29).
  On writes the grant AND `AppConfig.conceptEngine = "team"` in one upsert (action `set_user_flag`
  in `src/app/api/admin/models/route.ts`, data from `src/lib/access/admin-grants.ts ›
  grantFlagWrite`); off writes only the grant. On dev-local: `npx tsx scripts/seed-dev-local.ts --engine team`
  for `guest@local.test`.
- **The resolver.** Only `src/lib/access/access.ts › accessForUser` resolves the engine: `"team"`
  needs the `concepts` grant AND the column; a missing row, any other value and the fail-closed
  path give `"ladder"`. Without the grant the account sees the „nicht freigeschaltet“ notice, whatever
  the column says.
- **Leiter = legacy.** The ladder is no longer offered: it is only the resolver's value for an
  account granted before the switch whose column is not `"team"`. Its row says „Läuft noch auf
  der alten Leiter-Engine.“ with „Auf Team umstellen“ (action `set_concept_engine`, which the API
  still takes with `"ladder"`, no UI).
- **Rollback** of a team problem is no longer the switch (off leaves nothing to study since v1 left):
  every concept row stays stored, and a deploy of an earlier commit is the way back.
  Team code never writes the ladder's `Concept` columns
  (`docs/concepts-transition.md › "Umstieg und Rückweg"`).
- **Budgets.** The ladder's are fixed — upload 2 calls, graded batch 2, refill 1, Einspruch 1,
  never a call per concept or question (`docs/concepts-team.md › "Leiter-Engine"`). The team is a
  queue of tasks whose DAG code expands, each run under a call cap
  (`docs/concepts-team.md › "Run caps"`, with its item and link allowance).
  NotebookLM's videos and lecture ports make no model call and sit outside every budget
  (`docs/concepts-notebooklm.md`).

| | ladder (`ladder`) | team (`team`) |
|---|---|---|
| a lecture becomes | concepts with cards, rank A/B/C, a Stufe 1–5 ladder | facts anchored on the slides, tiers T1/T2/T3, Kern concepts with typed cards |
| he studies | due questions in graded batches | Runden in minutes: quick items, deep items, lists, calculations, mocks |
| grading | one grader call per batch | [owner, 2026-10-23] an LLM's lenient verdict on every typed answer (quick ones up to 8 a flash call after a 30 s hold, deep ones a call each), its quotes code-checked; a tap code compares |
| docs | „Leiter-Engine“ in `docs/concepts-team.md`, `docs/concepts-schedule.md`, `docs/concepts-items.md` | the doc map below |

## Invariants

- **v1 is gone** (root rule 7, 2026-11-29): an ungranted account sees the „nicht freigeschaltet“
  notice; v1's tables stay, unread.
- **Ladder byte-identical.** With engine `"ladder"` every account behaves exactly as before the
  team build: its prompts, desk and routes; its library and lecture deletes too (the re-home of
  what a team merge joined, a failed cleanup's second attempt and a cut delete's finish run under `"team"` only,
  `docs/concepts-team.md › "Date writers"`; one delete per account at a time, and items staled before the units they
  name go, change only the order of the same writes).
- **Team only through the switch** (dark until he flipped his account, 2026-10-15). No default path reaches it: the admin's
  „Konzept-Lernen“ on (or „Auf Team umstellen“) writes `conceptEngine = "team"`; the drain route answers 401
  without `CONCEPT_TEAM_SECRET` (fail-closed).
- **Both dates** (root rule 4): `ladderDueDate` is the pristine plan, `nextReviewDate` derived;
  every writer keeps both, reversibly (the team's writers: `docs/concepts-team.md › "Date writers"`).
- **No many-row `$transaction`** (root rule 5): per-row compare-and-set on `version`, at most
  two re-read retries.
- **Team never writes the ladder's `Concept` columns** (level, phase, cycle, both dates, exam
  columns, tracked), so a rollback is a flip.
- **Code owns keys, dates and caps**, the DAG and the batching; [owner, 2026-10-23] the AI's verdict grades every typed
  answer (a tap is code's); an LLM never expands a task DAG, never sets a key, and no grader sees his confidence.
- **Prompts DE + EN, byte-pinned:** after an intended edit `npm run test:snapshot -- --update`,
  additions only; no other key's hash may change.
- **Tests:** offline and LLM-free (scripted fakes stand in), statistics or maths content only
  (root rule 12).

## Doc map

| doc | read when … |
|---|---|
| `docs/concepts-team.md` | the team engine: switch, run caps and the item allowance, Abo lanes, date writers; the ladder's model and call budget („Leiter-Engine“) |
| `docs/concepts-team-models.md` | which model and thinking level a team role runs on, the all-flash override, how the owner picks |
| `docs/concepts-team-queue.md` | the queue, the drainer, kicks and the drain route, stop and „Fortsetzen“ |
| `docs/concepts-team-upload.md` | a team upload step by step, the lecturer's goals („Lernziele“), its preview and measure.txt, Nachbauen |
| `docs/concepts-attach.md` | Kontrollfragen or seminar slides at a lecture, a seminar of the whole module, the focus they give |
| `docs/concepts-team-findings.md` | what the Abo runs found |
| `docs/concepts-team-suites.md` | what the queue, drainer, policy and lane suites pin |
| `docs/concepts-knowledge.md` | source binding: pages, anchors, slots, reducers, card and graph |
| `docs/concepts-settle.md` | the tier settle, the Kern hand-over, the refill at c2 |
| `docs/concepts-knowledge-suites.md` | what the knowledge side's suites pin |
| `docs/concepts-schedule.md` | memory dial, first-week caps, study calendar and dueness, minute planner, Runden, forecast; the ladder's scheduler („Leiter-Engine“) |
| `docs/concepts-depth.md` | the depth dial: how a Kern concept climbs |
| `docs/concepts-exam.md` | the exam layer, mocks, profiles and budget on the server |
| `docs/concepts-format.md` | the exam format's weight on the practice: ticked shares by profile and days to the exam, depth-4 slots, „Fall zum Ankreuzen“ (a Kern's deep refresh as a ticked case) |
| `docs/concepts-algorithm.md` | READ BEFORE changing what, when or how much he studies: his facts, the levers, the simulator check at 10 uploads a week |
| `docs/concepts-transition.md` | his ladder rows under engine `team` and back; a lecture delete's re-home of merges |
| `docs/concepts-schedule-suites.md` | the semester simulation; what the scheduler suites pin |
| `docs/concepts-items.md` | item families, selection, mutations, session rules, calibration, tiers; the ladder's run lifecycle and shell couplings („Leiter-Engine“) |
| `docs/concepts-runde.md` | the Runde: start, answers, grades, results, views, keys, routes |
| `docs/concepts-item-authors.md` | the item authors, the blind check, re-asks |
| `docs/concepts-item-checks.md` | what code checks in an author's draft |
| `docs/concepts-grading.md` | the LLM graders' verdicts and quotes, code's reading as their hint |
| `docs/concepts-sheet.md` | Rechenaufgaben from an Übungsblatt |
| `docs/concepts-graph.md` | the module graph, merges, weekly integration items |
| `docs/concepts-desk.md` | the day view, library and exam screens |
| `docs/concepts-widget.md` | the phone's „Heute“ widget: its feed, the links it opens, pairing |
| `docs/concepts-obsidian.md` | the Obsidian export: the vault's notes, which stored links show (and why the question engine's partners stayed), the sync script on his Mac |
| `docs/concepts-hall.md` | the Hörsaal-Modus: slides opened from the Uni-Portal's Materialien, decks, read state, the slide keys, „!“/„?“ marks, the pipeline handover, the planned steps |
| `docs/concepts-notebooklm.md` | NotebookLM: a notebook and an explainer video per T1 concept of a team upload, the Bibliothek's port of a lecture or module, their row queue, limits and risks |
| `docs/concepts-tutors.md` | the tutors: who reads his own words and says how he thinks, the proof every statement needs, the follow-up question that quotes him, „Antworten“ on a note; what is unmeasured |
| `docs/concepts-lead.md` | the head tutor (the team lead): the nightly brief code counts, the one call that reads it, its notes on the Heute desk, what keeps years of nights from piling up |
| `docs/concepts-video-files.md` | the stored videos: a finished NotebookLM video downloaded into the app's storage, „Video ansehen“ and the player in the Bibliothek, why the bucket and not his Drive |
| `docs/concepts-project.md` | Referat projects: a project is a module of its own — its section, its sources through the team upload, its own minutes and Runden, the plan's scope that keeps it out of Heute, the night's needs for it; what is built (step 1) and what is not (the Rahmen, presenting) |
| `docs/concepts-sprint.md` | „Klausur-Sprint“ per module: nothing until 30 days before its exam, then planned alone with no minute limit, what carries the exam first; the simulator's numbers |
| `docs/concepts-brief.md` | a lecture's short NotebookLM brief (video or audio): one team call writes its direction, NotebookLM makes it, played in the Bibliothek and in the Runde's intro; what is built and what is not |
| `docs/concepts-merkbild.md` | Merkbilder (visual mnemonics via Nano Banana on the personal Gemini-Abo): upload arming, Abo-only sweep, private serving, Runde reveal and Bibliothek card view |
| `docs/concepts-items-suites.md` | what the item suites pin |

## §3–§7 moved

The ladder's detail moved verbatim in P16 (book D71); §1 and §2 stay here. A code comment
citing `docs/concepts.md §N "Label"` reads the label in §N's new home:

| § | now in | labels and rows code cites |
|---|---|---|
| §3 The model | `docs/concepts-team.md › "Leiter-Engine"` › 3. | the card |
| §4 Call budget, prompts, dispatch | `docs/concepts-team.md › "Leiter-Engine"` › 4. | the budget table (refill), Writer validation, Prompt keys, Composition, Dispatch, Markers |
| §5 Scheduler | `docs/concepts-schedule.md › "Leiter-Engine"` › 5. | the Stufe table, Questions per cycle, SAME_AS, Dueness, Daily plan, Exam planner |
| §6 Run lifecycle | `docs/concepts-items.md › "Leiter-Engine"` › 6. | Upload, Batch, Refill, Refund rule, Errors, Stale claims, Abo |
| §7 Shell couplings | `docs/concepts-items.md › "Leiter-Engine"` › 7. | the surface rows (exams, push, …), Placement |

## Walkthrough

`scripts/concept-team-walkthrough.ts` ([2026-10-20] its fixtures week turns the switched-off graph on, `docs/concepts-graph.md`) runs one statistics week in-process through the real
route handlers on its own new SQLite file — no dev server, no listening port: the Klausur and
the module profile first, then upload → knowledge → items → a Runde whose typed answers (his key, a wrong term, a
sentence) the AI grades in ONE call once their hold passed, „Weiß ich nicht“, an Einspruch → an Übungsblatt +
Musterlösung, a worked and a faded procedure item, each graded once its Runde ends → a mock (predict → sit → result) → a merge accepted (card revision n + 1, memory rows
moved with both dates) → `plan_week` on a Saturday → an integration item in the day plan, then
the dark checks (ladder 409, ungranted 403, drain 401). Its replies come from
`tests/fixtures/concept-team-replies.json` (keys `<role>:<case>`, statistics only, through
`src/lib/team/team-fake.ts › scriptedGenerate`; its templates name lines of the walkthrough's own
decks, so another PDF's calls fail „not in the request“); suite `teamwalk` runs it in under
60 s. An answer goes on as the app's client does (`goOn`: its slice runs on while it only waits for held grades), and a
step ends with every slice left behind settled (`scripts/concept-team-walk-world.ts › openWalkWorld`). `--real --pdf <statistics PDF>` is the owner's: real Abo calls on the Mac's agy login as
`scripts/dev-local.sh` sets it, still in-process on its own SQLite (the first path 45 min, each
later step 20 min), never run by an agent. `--db <new .db file>` (a plain path: no `?`, `#` or `%`) keeps
the database, `--keep` the scratch folder. It refuses to start in a process whose app database client is already open
(the walk would write there) and checks that the client sits on its own file
(`scripts/concept-team-walk-world.ts › assertOnWalkFile`).

## Live schalten

The owner's steps, in this order (book §9.5); stop at the first that fails.

1. **Role deadlines.** Time one heavy Abo call; re-base the team's role deadlines only if it is
   still ≈ 2.5× slow (agy since 2026-10-06), as its own Mirrors commit after P16's. Done
   2026-10-15 (95 tok/s): transcriber 10, verifier 11, item check 7, quick author 9 min.
2. **Main.** Fast-forward `main` to `v2/concepts` in a clean main checkout, then push.
3. **Secret.** Append `CONCEPT_TEAM_SECRET` to the main `.env` as hex (`openssl rand -hex 32`:
   no `|`, the delimiter of `deploy-gcp.sh`, no `,`, which would split the Scheduler's header
   list); never print the value. `CONCEPT_TEAM_BASE_URL` is optional: unset, the drainer's
   re-kick uses the stored request origin, then `NEXTAUTH_URL`.
4. **Deploy.** `bash <root>/deploy-gcp.sh` — it applies the migration
   20260926120000_concept_team and sends both names (`deploy-gcp.sh › ENV_NAMES`).
5. **Health check #3**, plus the value-free non-empty check for `CONCEPT_TEAM_SECRET` on the
   serving revision (`docs/infrastructure.md › "concept-team-tick"` and its go-live notes): the
   route is fail-closed.
6. **Tick job.** Create `concept-team-tick` with the command in `docs/infrastructure.md`, then
   move its row from „NOT YET CREATED“ to Live — in the same edit `TICK_ROW_AT` in
   `tests/test-team-owner-steps.ts` becomes "live" and the Pieces counts follow. The engine also
   works without it (uploads, answers and deck reads kick). Since 2026-11-26 that job is paused:
   the rented server's cron ticks the drain route (`docs/flat-rate-server.md`).
7. **Walkthrough.** `npx tsx scripts/concept-team-walkthrough.ts` (the fixtures, offline), then
   `--real --pdf <statistics PDF>` on the Mac's Abo (above): in-process on its own SQLite, no dev
   server, never `scripts/personal-local.sh`.
8. **Klausur dates.** Enter the Klausur date of every module (it works under „Leiter“ too):
   the team's first-week caps and the exam layer read them
   (`docs/concepts-schedule.md › "Gedächtnis (memory dial)"`, First weeks).
9. **Flip.** /admin › his row › „Konzept-Lernen“ on = Team (an account still on the ladder:
   „Auf Team umstellen“). Rollback, since v1 left on 2026-11-29 (owner), is a deploy of an earlier
   commit; „Konzept-Lernen“ off leaves only the „nicht freigeschaltet“ notice („Engines and the switch“).
10. **Profiles, then upload.** Fill the module profile of every module (the profile form answers
    only under „Team“, 409 otherwise), then upload the first lecture.
