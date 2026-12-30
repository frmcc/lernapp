# Konzept-Lernen — the team upload, step by step (engine `team`)

An upload under the team engine from the request to c2, the lecturer's own goals (attached Kontrollfragen and seminar
slides: `docs/concepts-attach.md`), its preview and measure.txt, and a lecture delete. Split from `docs/concepts-team.md`
(P9h5); queue, drainer, lanes, roles and run caps: `docs/concepts-team.md`;
source binding: `docs/concepts-knowledge.md`; the settle: `docs/concepts-settle.md`.

## Upload-Ablauf

The team branch of `src/app/api/concepts/upload/route.ts`; preview `scripts/concept-team-preview.ts`
(`--stage verify --cloud-login --email <the token's Google account>`: the Abo through prod's `.env`
token instead of the Mac's keychain, `scripts/concept-preview-login.ts › cloudLoginOn`; after a
`kill -9` remove the printed `tmp` folder; [P9i] `--abo-width N`: N agy sessions, so N Abo lanes, per
login, `› aboWidthArg`; `--pace N`: N background calls an hour per login for its drain, `› paceArg`;
both refuse `--api`, and the model line prints both). On the keychain login a preview is the only
process using the Mac's home while it runs (no second preview, no `scripts/dev-local.sh` or
`scripts/personal-local.sh`): the settings.json lock is per process (`docs/llm-providers.md` §5,
trap 4), so the item preview starts after the knowledge run. [P9h3, R5] measure.txt ends with each run's calls: failed
attempts by class (quota, cut_off, [P9h6] denied, content block, transient …), parks with reason and notBefore ([P9h3 review FID-1] a claim
keeps the last park's reason, `src/lib/concepts/concept-team-queue.ts › claimData`; a park that ran again prints the row's last
notBefore), the quota pause, Abo calls in flight per phase and idle lane-minutes (`scripts/concept-team-calls.ts ›
callLines`); [P9h4, SYS-18] then every failed attempt by task, an earlier attempt's window rebuilt from the row's summed
call time (`› CallRow.ms`, saved since), its last window and the retry's notBefore less the policy delay („(time not
kept)“ beside a park or without `ms`; `› attemptsOf`), which the calls in flight count too (`› inFlightOf`); served models
book a failed attempt's call as „(asked, none served)“ (`› servedModelsOf`); the transcriber line's page buckets
(`scripts/concept-team-pages.ts › pageBuckets`: planned = transcript read + rejected + read, nothing beyond the text layer;
a Reader skip dropped and NOT READ when any; skips and textless pages marked). preview.json and items.json carry the rows, and `scripts/concept-team-measure.ts --db <a COPY of items.db>`
reads them for a run saved before. [P9h5, SYS10-7 (3)] Under the transcriber lines a silent block (`scripts/concept-team-silent.ts › silentOf`, `› silentLines`) names the sparse pages no transcriber task asked (at most
`› SPARSE_UNPLANNED_WORDS` body words, counted without running lines; split by a kept fact; textless, figure-heavy and
Reader-figure pages marked), the read pages in no unit and no skip (`src/lib/concepts/concept-silent-content.ts ›
unassignedPages`: given to a gap build, holding a kept fact, or silent with its words, its dropped facts and a stored
transcript) and the units without a kept fact with why their facts went (`scripts/concept-team-silent.ts › dropReason`,
moved there; Kern and gap-build units marked, units whose kept facts all wait for his tap apart): run 10's p9, p11–p15,
p22, the silent p7, p16, p29 and 8 of 25 units. [P9h5 part B, X4 (b), SYS10-8] Two build lines close it
(`scripts/concept-team-build-lines.ts › buildLines`, read from preview.json): each Theory unit's kept facts under
`classification` (the typology a gap or build call filed there, never core) and every ordered set whose kept members do not
hold every position up to its highest (run 10's Forschungsprozess „positions 1–7, 9, 10 of 10“, run 11's Konversionsmodell
„1–4 of 5“); every other line stays byte-identical on runs 7–11. [P9h6, run-13 S3] The silent block adds one line when the run
has open lines (`docs/concepts-knowledge.md`): „open lines on pages with kept facts N [p… n] = given to a gap build a +
unplanned b“ (`scripts/concept-team-silent.ts › silentLines`: run 13's 9 = 2 + 7).

- **Request** — `src/lib/quiz/concept-team-intake.ts › teamUploadIntake` (415 unless PDF or
  Word) and `› uploadCapsFor` (the run's `src/lib/quiz/team-knowledge-io.ts › UploadRunCaps`:
  Kern cap, non-core T1 cap, depth-4 slots, T2 role, [P9b] the intake's content pages, which the
  T1 and T2 caps are split by; [P11] his set price, `src/lib/concepts/concept-set-price.ts › setRowSlotsFor`,
  which every settle of the run reads back, `› setRowSlotsOf`); `src/lib/quiz/concept-team-upload.ts › runTeamUpload` ([P9h5 part B, X15 c] its run's call cap
  from the larger of its text and content pages, `src/lib/concepts/concept-team-runs.ts › runCapPages`, + 1 for the goal
  reader, which the readers wait for: „Lernziele“ below).
- **Reader join, K1** — `src/lib/team/team-knowledge-reducers.ts › readerReducer` (a failed part
  joins without a reply, its range uncovered); `src/lib/concepts/concept-knowledge-store.ts ›
  createTeamLectures`; [P9h] the bench, each part's Kern proposals as unit ids in reply order, kept in
  `ConceptRun.summary.kernBench` (`src/lib/team/team-knowledge-kern.ts › saveKernBench`, a compare-and-set;
  unsaved: a warning, no hand-over); [P9h2, K4] a unit whose pages lie outside the part leaves its bench
  (`src/lib/concepts/concept-reader-join.ts › reduceReader`: run 7's reader:1 benched AB0-System from p25). [P9h3, R1] A
  part that read no page — its Abo count under `src/lib/concepts/concept-reader-reread.ts › readerUnreadFloor` (19,500 +
  400 per page; [P9h3 review COR-1] alone only from 10 pages and for a PDF, under 10 beside anchors none of which stands on a
  body line), or more than half of ≥ 3 checkable anchors on no page of its range (`› anchorsOffPart`) — is read ONCE
  more before the join (`› planRereads`, the task `src/lib/concepts/concept-team-dag.ts › rereadKey`, group read) and
  joins on that reply; read no page twice, or the re-read failed: on its first reply, warned. Run 8's reader:2
  (19,311 tokens, 17 of 18 anchors off) is planned, no part of runs 1, 2, 4, 5 or 7 is.
- **Facts, cards, units** — `src/lib/concepts/concept-fact-store.ts › commitFacts`,
  `› commitCardRevision` (T2 spaced when the upload's run says `t2Spaced`; [P9b] a procedure row
  only with a taught when/steps/formula fact; [P9c] ONE row per list he recalls by name, its bare
  members none, `src/lib/concepts/concept-fact-rows.ts › memoryUnitsOf`);
  `src/lib/concepts/concept-memory-store.ts › introduceUnits`.
- **Picture-body pages** [P9b, decision (b)] — one transcriber call per file beside the Reader ([P9h6, run-13 S7] a lone
  call over more than `src/lib/concepts/concept-transcribe.ts › FIRST_READ_PAGES_PER_CALL` (6) pages splits into calls of ≤ 6,
  `› planTranscribeTasks`: Statistik I's 12 pages read as 6 + 6; Hämatologie's and Psychosomatik's plans unchanged), [P9h5, SYS10-7] its
  large-figure pages read too (`src/lib/concepts/concept-page-model.ts › transcriberPagesOf`; from stats
  `src/lib/concepts/concept-knowledge-store.ts › sourceTranscriberPages`; no picture bodies, `docs/concepts-knowledge.md`;
  `src/lib/concepts/concept-transcribe.ts › planTranscribeTasks`, IO
  `src/lib/quiz/team-transcribe-io.ts › transcriberIO`, reducer
  `src/lib/team/team-transcribe-reducer.ts › transcriberReducer`); their builders wait for the transcriber tasks
  reading their pages ([P9h4, SYS-11] `src/lib/concepts/concept-transcript-deps.ts › waitForOwnTranscripts`; c1 still
  waits for the whole read group) — [P9h5 review, call 8] or a content block of a re-read of them (`› pagesBlocked`); the transcript is the page's text „aus Bild gelesen“ (anchorKind "image", risk, the team's
  verifier with the page image); a failed transcriber leaves the page on the figure path. [P9d]
  Only pages the guard accepts are written, their table rows into `tableText` too; a rejected or
  content-blocked part is read once more in groups of 3–4 pages; [P9e] a page still failing is read
  alone (a one-page slice, ≤ 6 per upload; [P9g] a content-blocked one listed rejected, never reworded), a skipped picture page keeps a transcript that says
  something and loses its skip (`docs/concepts-knowledge.md › "Quellenbindung (Code-Prüfungen)"`,
  Transcripts; measure.txt's run accounting: `scripts/concept-team-accounting.ts`). His
  first-use tap: `src/lib/concepts/concept-image-facts.ts › imageChecksOf`, `› confirmImageFact`
  (`image_ok` / `image_wrong`); off: `CONCEPT_POLICY.pictureTaps`.
- **Order** [P9b Must 1] — builders store and hold (`src/lib/team/team-knowledge-reducers.ts ›
  builderReducer`; a displaced copy: `src/lib/team/team-knowledge-settle.ts › displaceCopies`; [P9h5, SYS10-7 (4)] a
  units reply with no fact for any of its units, each answered EMPTY, is asked once more as `<key>:e1`, same input and group,
  `src/lib/concepts/concept-silent-content.ts › emptyReplyRetry`, warned; [owner, 2026-10-19] a units chunk of ≥ 2 units that
  times out fails at once and is built again one task per pending unit, `<key>:u<n>` on the unit's own pages and room with two
  attempts, `src/lib/concepts/concept-team-dag.ts › splitsOnTimeout`, `› unitBuildKey`, so one call that thinks past the deadline
  costs its unit, not the chunk) →
  `c1` (coverage, gap builds over the uncovered pages in page order, [P9h6] then one over the open lines while a call is left; `src/lib/team/team-code-roles.ts › barrierModule`) → the settle
  (`src/lib/team/team-knowledge-settle.ts › withSettle`, `docs/concepts-settle.md ›
  "Stufenabgleich"`; [P9h] first the Kern hand-over, `src/lib/team/team-knowledge-kern.ts › kernHandovers`:
  the plan in `ConceptRun.summary.kernSwaps` by compare-and-set before any row — an empty plan too, a retry
  only re-applies it —, then each swap's two `Concept` rows by a conditional `updateMany`, a warning each;
  never in `src/lib/team/team-knowledge-settle.ts › settleLateBuild` or the refill) → coalesced verifies ([owner, 2026-10-19]
  a batch of ≥ 2 claims that times out fails at once and is verified again in halves, `<key>:h0` the first ⌈n/2⌉ claims in
  page order and `:h1` the rest, each with a batch's canaries for its size, the batch's tier, group, class and priority and
  two attempts inside the run's call cap, a half of ≥ 2 once more, a half's half never (it fails at its first timeout, a
  one-claim half after its second), `src/lib/concepts/concept-team-dag.ts › splitsOnTimeout`, `› verifyHalfKey`,
  `src/lib/team/team-knowledge-verifies.ts › verifyHalves`: a claim whose every call times out meets three deadlines, as
  the batch's three attempts did, and its siblings no longer wait them out unverified; [P9g] beside
  one repair build per Kern left without an askable core, [P9h] and without a successor,
  `src/lib/team/team-knowledge-kern.ts › kernRepairs`, warned; [P9h5, SYS10-6 (a)] its input naming the missing core
  facets, none when every build of the Kern called them EMPTY, `docs/concepts-settle.md`; a unit none names
  gets its card at once) → `c2` ([P9f, Should 1] first the refill of the T1/T2 slots verification
  freed, `src/lib/team/team-knowledge-settle.ts › refillFreedSlots` in `› withSettle`, no call; then
  the other cards, first questions; [P9g] a warning per Kern still without one, `› kernWarningsAtC2`, [P9h] a
  `KERN_CORE` line naming every other Kern's core) → linker (`src/lib/team/team-linker-reducer.ts ›
  linkerReducer`; off since 2026-11-05, c2 settles: `CONCEPT_POLICY.linker`). No verify before the settle; a Kern
  repair after it settles into the room left (`› settleLateBuild`). Studied coverage per topic:
  `src/lib/concepts/concept-team-studied.ts › studiedViews`.
- **Failure, stop** — `src/lib/concepts/concept-upload-store.ts › failUploadBeforeK1`.
- **Stream** — `src/lib/quiz/concept-team-upload.ts › streamTeamUpload`.

## Lernziele

**Off in this copy** (`src/lib/concepts/concept-policy.ts › CONCEPT_POLICY`, `examCues.on`): no upload starts the goal reader, nothing looks for the
lecturer's check questions, and no switch or button offers them. What follows is the engine behind the switch.

The lecturer's own goals (owner, 2026-10-15): most lecturers print what a session should teach („Lernziele dieser
Sitzung“, „Sie können … anwenden“) and how they check it („Überprüfung des Wissens“: questions with printed answers) —
the strongest exam signal a deck carries, so an upload reads them first. A model finds them (lecturers place and word
them too differently for code); code only checks.

- **Goal reader** — `src/lib/concepts/concept-goals.ts › planGoalsTask`: one task `goals` (role `goal_reader`, flash,
  group read, above the readers) per upload with pages; its call comes on top of the run's cap
  (`src/lib/concepts/concept-team-runs.ts › CreateRunInput`, `extraCalls`), and every reader part waits for it with
  `onDepFail` "run" (`› afterGoals`). The call (`src/lib/quiz/team-goals-io.ts › goalsIO`, pairs concept_goals +
  concept_grounding): MODULE and every page with text while one command line holds it; it copies each objective and each check
  question with its page, an answer only as printed. Check questions stand under „Überprüfung des Wissens“, „Kontroll-“,
  „Lernkontroll-“, „Verständnis-“, „Reflexionsfragen“, „Pub Quiz“ or none: what a question asks counts [2026-11-11]. Outlines,
  prompts without an answer in the material, summaries and exercises are no goals.
- **The check** — `src/lib/team/team-goals-reducer.ts › goalsReducer` through `concept-goals.ts › verifyGoals`: a text
  found nowhere on the upload's pages (normalised: line breaks, bullets and list numbers aside) is dropped and warned;
  an answer is kept only on its cited page ±1 or beside its question; one goal per text; a question the file marks as
  practice (`concept-practice-cues.ts › practiceMark`, a cue in a marker's place, never its content: the rest of its line only when cues own it,
  its lead-in only on its own line as a label or cue lines above it, „Bonusaufgabe“ too — never an answer, a negation or a bare „Übungsaufgaben“) is dropped and
  warned, an objective never; reading order, keys O1…/Q1…, at most `GOALS_MAX` a kind. Recorded once into
  `ConceptRun.summary.goals` (`src/lib/concepts/concept-goal-store.ts › recordRunGoals`; „none“ is a record too). A goal reader that fails leaves the readers without them, and the run
  settles degraded as with any failed task.
- **The readers** — every part gets `<<<LECTURER_GOALS>>>` (`team-goals-io.ts › goalLines`: „O1 · S. 3 · …“, „Q1 · S. 19
  · … → Reifung (S. 20)“), its pages outside the part too, and marks per UNIT the goals it serves (GOALS, pair
  concept_read_goals).
- **The join** — `concept-goals.ts › applyGoals`: a unit naming a verified goal is T1 and gains `GOAL_EMPHASIS`
  (objective 2, question 1); unknown keys go. The T1 caps hold: a goal unit is a Reader-T1 unit, whose first studied row
  the settle places before any unit's second. `› goalSkips`: a page printing a verified answer is never skipped (its
  units or a gap build read it); a page that is mostly objectives (`OBJECTIVE_PAGE_SHARE`) is skipped „Lernziele“.
- **K1 and the view** — `concept-goal-store.ts › storeLectureGoals`: each topic lecture stores its share in
  `ConceptLecture.goals` (`concept-goals.ts › goalsOfTopic`: the goals its units name, with their ids, and every goal
  no unit names); the lecture detail shows „Lernziele des Dozenten“ (`› goalViewsOf`, `docs/concepts-desk.md`).
- **Not yet** — Nachbauen's backfill readers run without goals; a check question is no item of his; the deck's own
  set a focus only under „Nur Folien-Hinweise“ (`docs/concepts-attach.md`); an objective's verb („anwenden“, „erläutern“) sets
  no depth target.

## Kontrollfragen und Seminare

Moved to `docs/concepts-attach.md` (2026-11-05, along the size cap): Kontrollfragen or seminar slides attached to a team
lecture, and a seminar of the whole module.

## Nachbauen (Import)

[P11] One ladder upload rebuilt (book §4.6 „import“, §5.6, D59, D73) — per upload, never per topic: its 1–3 topic
lectures share its `uploadId`, handles and archived file. `src/lib/concepts/concept-backfill.ts › startBackfill`
(after the route's adoption, `docs/concepts-transition.md › "Umstieg und Rückweg"`) creates the BackgroundJob
(`TEAM_IMPORT_JOB_TYPE`) and one run of kind import under its id, period key `import:<anchor>` (the upload's oldest
topic lecture), and names the run as every topic lecture's `buildRunId`. Its upload id is the OLD
`ConceptLecture.uploadId`, not the run's: the schema comment on `ConceptSource.uploadId` (= the run id) does not hold
for an import, so the source route, the item, depth and resolve contexts and the appeal find its pages unchanged, and
every reader keyed on the run reads `buildRunId`. The order:

- **Intake** (`src/lib/team/team-intake.ts`, import mode) — the anchor (deleted since: the upload's oldest remaining
  ladder lecture), its archived originals downloaded and read like an upload's; the topic lectures claimed
  (`importing`, the run's `buildRunId`), the sources saved under the old upload id at the ladder's archive URLs (no
  lecture of the upload left by then: the rows it just saved go again, the run stops), the import day's caps and call
  cap into the run; then the backfill Readers and transcribers in class 5.
- **Backfill Reader** — its EXISTING block is every topic lecture's concepts (over the run's upload: a deleted anchor's
  siblings stay listed); the join
  (`src/lib/team/team-backfill-join.ts › joinBackfill`, `src/lib/concepts/concept-backfill-store.ts ›
  commitBackfillUnits`) maps each unit to the concept its EXISTING names (else an unmapped one of the same name,
  warned), writes only team columns on it (`src/lib/concepts/concept-backfill-store.ts › enterBuild`: KIND — an adopted
  concept's never Procedure —, tier, emphasis, pages, an empty module code, `buildState`, `runId`) and creates every
  other unit lane "team", untracked and never Kern, on its topic's lecture with handles numbered over the whole upload; a
  concept no unit names stays outside the build — the builders' ALL_UNITS leave it out, and a gap build's NEW_UNIT of
  its name brings it in (`src/lib/concepts/concept-new-units.ts › placeNewUnits`; a merged concept never). [P11 review
  r2] A topic lecture he deleted is not rebuilt onto a sibling: once the upload lost one (a lecture in the run's
  `lectureIds` is gone, or a gap in its ladder handles), a topic that maps no concept left and matches no lecture title
  left loses its new units and its pages (K1 skips `lost_topic`, never content); a NEW_UNIT of a deleted lecture is not
  placed, and c1 of a run missing a lecture it started with plans no gap build.
- **As an upload through c2**: builders, c1, the settle, verifies, cards (rev 1,
  reason backfill; `Concept.card` untouched), T1 facts introduced on their intake day, T2 sweep-only; both lectures
  `ready` (or `degraded`).

Never written: a ladder column (rank, tracking, Stufe, both dates, card, `version`, the question cycle) or an archive
object; `src/lib/concepts/concept-upload-store.ts › removeUpload` keeps everything while a ladder lecture holds the
upload id. A no-PDF original fails the run with „Für Nachbauen bitte als PDF neu hochladen“
(`src/lib/team/team-intake.ts › IMPORT_NEEDS_PDF`; stored as the run's `error`, a column that also holds internal
failure text: it reaches a view — the team-runs view, the upload stream, the library's failed Nachbauen — only through
`src/lib/concepts/concept-team-policy.ts › taskErrorText`, known texts in his language, anything else as
`src/lib/concepts/concept-error-text.ts › RUN_ERROR_GENERIC`, SEC-03), lectures untouched. A run
that fails later leaves its lectures `importing` with its `buildRunId`, so `startBackfill` never starts the upload
twice; „Nochmal bauen“ retries it — when its join committed nothing and it cannot join on its own (no units, or every
part read before a stop) the parts that read come back for a fresh read, failed or stopped parts are revived as in any
run, failed at its intake the originals are checked again (`src/lib/concepts/concept-backfill.ts › rearmImportRead`,
called by the queue's resume and retry).
