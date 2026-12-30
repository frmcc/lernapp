# Konzept-Lernen — the team's queue, drainer, kicks and stop (engine `team`)

The task queue, the drainer that works it, what wakes the drainer, and how a run stops and resumes. Split from
`docs/concepts-team.md` along the size cap (P16); roles, models, run caps, Abo lanes and date writers:
`docs/concepts-team.md`; the upload's order: `docs/concepts-team-upload.md`; what each queue, drainer and lane suite
pins: `docs/concepts-team-suites.md`. Run one with `node tests/run.mjs teamdrain`.

## Queue

Task states: `src/lib/concepts/concept-team-queue.ts`; runs, stop, resume:
`src/lib/concepts/concept-team-runs.ts`; DAG and keys: `src/lib/concepts/concept-team-dag.ts`;
rules: `src/lib/concepts/concept-team-policy.ts` (both pure); numbers: `CONCEPT_POLICY.team`.

- **Run** — one upload, import, sheet, grading, mock, appeal, merge, night, week, re-check, Hörsaal deck (`hall`) or
  attachment mapping (`attach`, `docs/concepts-team-upload.md › "Kontrollfragen und Seminare"`) under one call cap;
  upload, import and sheet runs share their BackgroundJob's id. Nights and weeks are unique per period
  (`src/lib/concepts/concept-team-runs.ts › ensurePeriodicRuns`); [owner, 2026-10-20] no week run while
  `CONCEPT_POLICY.connections.on` is false (`docs/concepts-graph.md`).
- **Task** — `queued → running → reducing → done`, or it ends `failed`, `cancelled`, `skipped`;
  `parked` stays open until its `notBefore`. Keys are deterministic per run and
  `src/lib/concepts/concept-team-queue.ts › enqueueTasks` creates row by row (a unique clash,
  `src/lib/db.ts › isUniqueViolation`, = already there; prod Turso never raises P2002). A grade's targeted retry is `gr:<attemptId>:r1`, his n-th regrade
  `gr:<attemptId>:g<n>` (`src/lib/concepts/concept-team-dag.ts › regradeKey`): never the same key.
- **Readiness** is recounted, never decremented (`src/lib/concepts/concept-team-queue.ts ›
  refreshReadiness` writes only changed rows). A key dep that ended badly skips its waiter
  (`onDepFail:"skip"`) or lets it run (`"run"`); group closure:
  `src/lib/concepts/concept-team-dag.ts › assertGroupClosure`. [P9h4, SYS-11] A read dep scoped to a page
  (`group:read@<sourceId>:<page>`, `src/lib/concepts/concept-transcript-deps.ts › transcriptDep`) is open while a
  transcriber task of the run reading that page is open (`› pagesBeingRead`; an unreadable input keeps every page open);
  [P9h5 review, FID-2; call 8] a re-read of it (a group or a single page) that the content filter blocked lets it go at once
  (`› pagesBlocked`: its builders read the page image, the singles still run for the gap builds; a blocked part lets nothing go).
- **Compare-and-set everywhere**, no `$transaction` (root rule 5). Claim order: class, priority
  (`src/lib/concepts/concept-team-periods.ts › gradingPriority`), age. Each call is counted before
  it is made; at the cap the task fails „Aufrufgrenze erreicht“. Micro grades share one call.
- **Endings** — a grade task that ends without grading leaves its answer `ungraded`; a grader
  that ends failed, cancelled or skipped gets its spent credits back on every path
  (`src/lib/concepts/concept-team-queue.ts › refundTaskCredits`).
- **Settling** after every ending (`src/lib/concepts/concept-team-runs.ts › settleRun`):
  `failed` when the reader failed before any fact was verified, `cancelled` after a run-level
  stop, `degraded` when a task failed, was skipped or cancelled on its own, else `done`. Closing
  completes the job and, when the job was still open and the run done or degraded, pushes ([P16]
  `src/lib/concepts/concept-team-push.ts › pushRunSaved`; a job its stream already closed gets none): an
  upload „Konzepte gespeichert“, an import too once it verified a fact, [P14 OPEN 8] a sheet that built or kept an
  item „✅ Übungsblatt gespeichert“ with its stream's done line, so a sheet whose stream ended `continued` learns of its end.
- **Views** — `src/lib/concepts/concept-team-view.ts › teamRunView` (per-task rows for an admin
  only, never an item's key), served by `GET /api/concepts/team/runs` (`?live=1`) and
  `…/runs/[id]`: grant and engine `team` (else 409), and reading never kicks.

## Drainer

`src/lib/team/team-drain.ts › runDrainSlice` runs one user's work,
`src/lib/team/team-exec.ts › executeTask` one task.

- **One drainer per user** (`src/lib/team/team-lease.ts`): a lease row kept by heartbeats, so one
  process serves him and `src/lib/llm/gemini-cli-runtime.ts › withAgySessionGate` bounds each
  login to `src/lib/llm/gemini-cli-runtime.ts › sessionsPerLogin` sessions (default 1; the width is
  per process; [P9h3, R1] wider, its attachment calls start ≥ 1 s apart, `› ATTACHMENT_START_SPACING_MS`, each wait
  logged: run 8's reader:2 started within 25 ms of four others and read no slide). A lost beat fences the slice: it claims nothing more, and its calls end with
  `src/lib/team/team-lease.ts › DrainerFencedError` — a `PipelineCancelledError`, so the llm
  layer neither benches the login nor wraps it — back in `queued`, attempt refunded.
- **Takeover** — once the lease has run out a kick takes it and recovers the dead slice's tasks
  (`src/lib/concepts/concept-team-queue.ts › recoverStaleTasks`): a saved reply → reduce only;
  none → `queued` on another login; attempts used up → `failed`, and
  `src/lib/team/team-exec.ts › afterRecoveredFailures` runs `onFailed`, the recount and the
  settle. Each beat keeps the leases of the tasks the slice executes ahead of its own, and the
  code lane never takes one of them, so a long call or reduce never runs twice.
- **Stranded runs** [audit 2026-11-03, critic.1] — a writer killed between a task's end, the recount and the settle
  (a deploy mid-slice) leaves a run none of whose tasks runs or waits ready: a dependant that still counts an ended dep
  (`blocked`), every task ended but the run open (`ended`: no job end, no push, no Kern videos), or the run closed and its
  job open (`job`). `src/lib/concepts/concept-team-stranded.ts › strandedRuns` finds them after
  `› STRANDED_GRACE_MS` (2 min) without a change of the run or a task, never a run without tasks, and only runs whose
  last state change (a task's creation, claim or end, or the run row's write) lies within `› STRANDED_WINDOW_MS` (48 h):
  an older one never heals by itself, so it never pushes or arms videos days late — `scripts/concept-team-stranded-runs.ts`
  (read only) lists every one by age for the owner. Slice start heals them under the lease after the stale recovery
  (`› tidyRuns`, `› healStranded`): the recount and the settle again, or the job's close
  (`src/lib/concepts/concept-team-runs.ts › closeRunJob`, the job's CAS: one push).
  A team upload or Übungsblatt killed in its request BEFORE its run existed (bug sweep 2026-11-26: a deploy cuts the
  stream mid-archive) leaves only its open job: `› strandedJobs` finds it once its heartbeat is dead
  (`src/lib/concepts/concept-slots.ts › STALE_JOB_MS`), no run carries it and no lecture has its id, within the same
  window; `› healStrandedJobs` (same slice start, counted by `hasRecoverableWork`) removes its sources and their archived
  files, closes the job `error` by a CAS on the dead heartbeat and pushes „… fehlgeschlagen“ once
  (`src/lib/concepts/concept-team-stranded.ts › failStrandedUpload`). The module rename counts a job only while it beats.
- **A held event loop** [2026-11-26] — a reducer is ordinary code on the app's one event loop, and Turso is reached
  over HTTP on kept-alive sockets it closes when idle. A long synchronous pass therefore fails twice: nothing else runs
  (no other request, no heartbeat), and the next query is written onto a socket nobody saw close — „TypeError: fetch
  failed“, cause `SocketError: other side closed`. Prod, 2026-11-25/26: the quick author's draft pass screens every
  spelling of every reverse key against the whole module lexicon (check 9), 7–11 s in one stretch on his larger modules;
  the same tasks threw on every retry, their pro re-runs too, and four uploads ended degraded with items missing. Two
  rules since: the item reducers run that pass in steps, the loop turning between them
  (`src/lib/team/team-pace.ts › paced`: a cue or an item per step, a turn once the steps took
  `src/lib/team/team-pace.ts › PACE_MS`, and after the last one; one step of `src/lib/team/team-pace.ts › PACE_WARN_MS`
  is said in the log and the task's warnings), and the database client lets the
  loop turn before a query whenever the loop stood for `src/lib/db.ts › LOOP_GAP_MS` (`src/lib/db.ts › turnFirstFetch`:
  a heartbeat tells; for every caller, not only the team, and for the other requests whose answers arrived meanwhile). The reduce's log line names the cause
  (`src/lib/platform/error-cause.ts › causeText`: „fetch failed ← other side closed (UND_ERR_SOCKET)“). A slow reduce or
  that line again: profile the CPU first, as for the day planner (2026-11-24). Suite `teamstall`.
- **Slice** — a call launches only if its deadline ends inside the slice
  (`src/lib/concepts/concept-team-policy.ts › launchAllowed`). The deadline counts from when the
  call acquires its login's gate; a call still queued when it could no longer finish is
  abandoned and never spawns agy.
- **Lanes** (`src/lib/team/team-drain.ts › teamLanes`): one per Abo login (own before shared)
  and session slot, slot-major (P9i: `abo:<login>`, then `abo:<login>:<k>`;
  `src/lib/concepts/concept-team-policy.ts › laneLoginId` reads the login back), API lanes for
  other models, a code lane that also retries reducers; one mutex, one scan. A lane awaits only its
  own call: a session parked in agy holds its lane until agy's own timeout, or the kill 30 s
  later, ends it (the role's deadline rounded up to the minute + 30 s: a builder or verifier 20.5 min, a
  grader 8.5 min; [owner, 2026-10-19] every model role but the graders, the appeal and the
  Hörsaal memo runs up to 20 min, `src/lib/concepts/concept-team-contract.ts › SHORT_DEADLINE_ROLES`); the others go on. Who takes what: `src/lib/concepts/concept-team-policy.ts › laneAccepts` — class 0 always;
  background waits for a quota pause, polite yield (his own pipeline job), pacing (per login), and
  on a single lane for the sitting rule of `docs/concepts-team.md › "Budget und Run caps"` (`src/lib/concepts/concept-team-policy.ts › sittingException`); with more
  lanes, lane 0 (the first login's slot 0) takes only short roles, and only while he is away — [P9i2]
  long ones too with two or more live logins; [owner, 2026-11-04] away includes only watching the desk
  (`src/lib/concepts/concept-team-policy.ts › quietAtDesk`; an open Runde or mock holds lane 0,
  `src/lib/concepts/concept-team-queue.ts › laneSignals`); benched lanes do not count, routing counts all (a bench
  never sends work to the API). [owner, 2026-11-04] A background retry avoiding a login (`avoidLoginId`) waits for a
  busy lane on another login that accepts it, which takes it after its call, while the avoided login's lane builds on
  (`src/lib/team/team-drain.ts › Slice`, `wouldTake`). Before, that lane claimed it and the pinned call waited in the
  busy login's gate while its own login idled. Class 0 keeps the old rule, and so does every task while any call runs in
  another login's gate (`crossed`: its task avoids its lane's login, or its login was benched mid-call by a failover).
- **One task** — credits and cap first; the reply saved by compare-and-set; a total parse miss
  gets ONE format-reminder call; a partial parse may ask one `<key>:r1`; then reduce →
  follow-ups → `done` → recount → settle. A throwing reducer is retried by the next slice, then
  fails with its output kept. [P16, P14 OPEN 11] Every parse, of a live reply and of a recovered task's stored one,
  goes through `src/lib/team/team-reply-cap.ts › parseCapped`: a reply longer than `› TEAM_REPLY_MAX_CHARS` (500,000
  characters, above every role's own cap — `src/lib/quiz/team-procedure-parse.ts › PROCEDURE_REPLY_MAX` 400,000, the
  integrator's and the reviser's below it) is cut to it and parsed, `truncated`, with the warning „reply cut at 500000
  of <n> characters“ — never a silent drop; a parser that throws is a total miss. The stored reply keeps its first
  200,000 characters (`src/lib/concepts/concept-team-queue.ts › TASK_OUTPUT_MAX_CHARS`, unchanged), so a recovered task
  re-parses at most those (`src/lib/team/team-exec.ts › reduceOnly` passes that cap as `storedMax`): a stored reply at
  least that long is `truncated`, its warnings first „stored reply cut at 200000 characters“.
- **Failure classes** (`src/lib/concepts/concept-team-policy.ts › classifyFailure`, then
  `› failureAction`): a stop cancels; credits, quota (two close quota parks pause background; [P9h3, R5] so does one
  failure naming its reset, `src/lib/team/team-quota-pause.ts › watchQuotaResets`) and long park (no provider, an empty login pool) park with the attempt refunded; a timeout
  retries at once on another login, the rest after a delay, up to `maxAttempts`; permanent
  fails at once ([2026-11-28] so does a composer with nothing left to write, `concept-team-types.ts › NothingToWriteError`:
  its booked call is given back, no `:pro` re-run — `docs/concepts-items.md`). [P9h2, K6] A session cut off at the output-token limit (`cut_off`) or [P9h6, run-13 S7] by an auto-denied
  shell tool (`denied`, its own class since P9h6) retries at once like a timeout (run 7's gap:0 sat 300 s idle at the settle
  barrier); a denied attempt's retry ends its request with `src/lib/llm/gemini-cli-agent.ts › NO_SHELL_NOTE`
  (`src/lib/team/team-exec.ts › runModelTask`: run 13's redo was denied three times on one prompt). [owner, 2026-10-19] agy's
  own print timeout is a timeout too, and a builder chunk of ≥ 2 units fails at its FIRST timeout and is built again one
  task per pending unit (`src/lib/concepts/concept-team-dag.ts › splitsOnTimeout`, `docs/concepts-team-upload.md › "Upload-Ablauf"`);
  a first-question chunk of ≥ 2 refs likewise, in halves (`› halfKey`, `docs/concepts-item-authors.md`); so do a verify
  batch of ≥ 2 claims, its halves of ≥ 2 and their halves, verified again in halves, a half once more, a one-claim half
  keeping its second attempt (`src/lib/team/team-knowledge-verifies.ts › verifyHalves`): a claim whose every call times out
  meets three deadlines, as before.
  [P9h2, K8] agy's „credits balance is too low“ (the Abo's empty overage) is quota (run 8's items
  made 35 failed calls on 12 tasks, 34 of them credits messages), and a quota failure naming
  „Resets in …“ parks until that reset + 2 min (`› quotaResetAt`, `src/lib/llm/gemini-cli-quota-text.ts › QUOTA_RESET_SLACK_MS`), not the
  15/60-min ladder; `src/lib/concepts/concept-team-queue.ts › parkTask` takes the policy's time, and
  the quota pause holds until the same time. [P9h3, R5] The pause only moves later (`src/lib/team/team-quota-pause.ts ›
  raiseQuotaPause`: a named reset outlasts later 15-min parks); once it has passed it stays until a call is served:
  one background call probes at a time (`src/lib/concepts/concept-team-quota.ts › quotaHold`), a failed probe sets the
  next `src/lib/llm/gemini-cli-quota-text.ts › QUOTA_REPROBE_MS` (30 min) on (`src/lib/concepts/concept-team-quota.ts ›
  pauseAfterQuotaPark`), a served call ends it and releases his quota parks
  (`src/lib/team/team-quota-pause.ts › endQuotaPause`); past the 15/60-min ladder a reset-less quota park waits 30 min,
  not for the night (`src/lib/concepts/concept-team-policy.ts › parkUntil`). Interactive work is never held.
  A quota park keeps its call on the run's cap (`› refundsNoReply`). [credits-run review] A sign-in failure's gives it back
  (`› isSignInFailure`, `src/lib/team/team-exec.ts › runModelTask`): agy fails before it generates, the pause and the ladder bound
  the probes, and a stale token (a night's wait: about 2 probes an hour) would otherwise spend the run's cap before the renewal.
  [P9i2, K2] A failover's text with two or more login lines (`src/lib/llm/gemini-cli-quota-text.ts › loginLines`) is
  quota only when every line is quota or a sign-in failure, else its first other line's class (a line's „timed out“
  is transient; a one-line „timed out after N min“ stays a timeout); it parks until the soonest reset only when every
  line names one, else the ladder, no pause.
- **Roles** — `src/lib/team/team-registry.ts › TEAM_ROLE_MODULES`; a role whose phase has not
  landed fails „noch nicht gebaut“ before any call. Stand-in model:
  `src/lib/team/team-fake.ts › scriptedGenerate` (suites; dev with `CONCEPT_TEAM_FAKE_FILE`); [P16] a reply's
  `{{FIELD@needle}}` and `{{N:NAME}}` templates resolve against the call's text parts only, never its system instruction
  (`› resolveTemplates`: a block holding an unresolved one is dropped, one outside every block fails the call
  „not in the request“, transient), so the walkthrough's fixture answers call-local keys (`docs/concepts.md`, Walkthrough).

## Kicks

Library code only enqueues; routes kick inside `after()`.

- `src/lib/team/team-kick.ts › startDrainIfIdle`: wakes a live slice of this process; nothing
  ready, nothing to recover (an expired lease, a reducer that threw, a stranded run) and no grade in its hold → nothing ([owner, 2026-10-23] a held micro grade,
  `src/lib/concepts/concept-grade-hold.ts`, starts a slice that lingers to its `notBefore`); a lease held elsewhere →
  `src/lib/team/team-lease.ts › noteKick`. GET polls: `src/lib/team/team-kick.ts › kickIfStale`
  (one read; a kick only on a stale heartbeat with work ready or, nothing ready, work to recover — [2026-11-03] a
  stranded run among it —, or on a passed hold while no slice holds the lease). Kickers so far: the deck read
  (engine `team`) and the drain route; [P11] `POST /api/concepts/backfill`
  (`src/app/api/concepts/backfill/route.ts`, reason `import`, only when it enqueued a run); [P12] reason `tap` after a
  mock's move or accept (`src/app/api/concepts/mock/route.ts`), a profile save (`src/app/api/concepts/profiles/route.ts`)
  and a budget change (`src/app/api/concepts/budget/route.ts`); reason `grade` after a mock's submit that enqueued its
  grades (`src/app/api/concepts/runde/[id]/route.ts`); [P14] `POST /api/concepts/sheet` (`src/app/api/concepts/sheet/route.ts`,
  reason `sheet`) once the sheet's run is enqueued (`onEnqueued`), held past the stream by `after()`; [P15] `POST /api/concepts/graph`
  (`src/app/api/concepts/graph/route.ts`, reason `tap`) only when „Zusammenführen“ enqueued a merge run; [2026-10-19]
  `POST /api/concepts/hall/decks/[id]/memos` (`src/app/api/concepts/hall/decks/[id]/memos/route.ts`, reason `hall`) after
  a started or resumed memo run; [2026-10-27] `POST /api/concepts/attach` (`src/app/api/concepts/attach/route.ts`, reason
  `attach`) after the new mapping run, its remap and retry (`src/app/api/concepts/attach/[id]/route.ts`) after a new or
  resumed one; both GETs poll with `kickIfStale` while their run is open.
- **Drain route** `POST /api/concepts/team/drain` (`src/app/api/concepts/team/drain/route.ts`,
  frozen): Bearer `CONCEPT_TEAM_SECRET`, timing-safe, unset = 401; 202 at once.
  `{"phase":"tick"}` — the clock's `concept-team-tick`, every 10 min: periodic runs and a drain
  for every team account (`› teamUsers`); `{"phase":"continue","userId"}` — a hand-over (409
  when it starts no slice). [2026-11-26] The clock is the rented server's cron, straight to
  this route (`scripts/vps-cron.sh`, `docs/flat-rate-server.md`). The Scheduler job of that
  name, its tick gate on `srs-saas-uni-eu` (`src/app/api/concepts/team/gate/route.ts`,
  `src/lib/team/team-tick-gate.ts › wakeReasons`) and `concept-team-backstop` are paused: they
  belong to the way back only. On the worker
  (`src/lib/platform/service-role.ts › isWorkerService`) the route answers 404 and
  `src/lib/team/team-kick.ts › startDrainIfIdle` starts nothing.
- **Exit handshake** — idle lanes leave the kick list, release, then look: work or a late kick
  with launch time left → continue; work without it → hand over (`› selfRekick`:
  `CONCEPT_TEAM_BASE_URL`, the stored origin — `› kickOrigin`, never `X-Forwarded-Host` —
  or `NEXTAUTH_URL`; else in this process); nothing → stop. A kick counts once: one dated ahead of
  this clock (another server's clock, a walk database on the real clock) otherwise read as late at
  every handshake (2026-11-30: a sqlite dev server froze for the launch time).

## Stop

`src/lib/concepts/concept-team-runs.ts` (O4).

- `› cancelRunTasks` marks the run `cancelled` first (late follow-ups land cancelled), cancels
  its waiting tasks and lets running ones finish. `› cancelUserTasks`: `background` stops the
  class ≥ 1 tasks and runs; `grading` cancels waiting graders one by one (the run degrades).
  `› cancelRunsForLecture` serves the lecture delete; [P11] a run another remaining lecture names (an
  upload's or a Nachbauen's other topic) keeps running, its intake, barrier and readers too.
- A stopped grade task leaves its answer `ungraded` (one tap regrades) and refunds its credits.
- `› resumeRun` („Fortsetzen“) revives cancelled, failed and skipped tasks with fresh attempts,
  reopens run and job and raises the cap once by 50 %; [bug sweep #47] a revived unit build's `unbuilt`
  units turn `pending` (as the night retry's), so its reduces and verifies commit their cards. [credits-run review] A chunk and
  its unit's own `:u<n>` build revived together wait for each other (`src/lib/team/team-builder-failed.ts › builderFailed`): the one
  that replies commits the card, the last to fail marks the unit `unbuilt`; a gap build holds no unit. Past the settle a failed
  build ends its units itself (`docs/concepts-settle.md › "Cards"`), so none stays `pending` with nothing left to commit it. [P11 review] Before it, a Nachbauen whose join
  committed nothing and that cannot join on its own any more (its claim is set, or every Reader part is done)
  gets those parts back — or, failed at its intake, the intake — and its join claim released, so it reads again;
  one stopped mid-read keeps its done parts, and its revived ones join
  (`src/lib/concepts/concept-backfill.ts › rearmImportRead`).

The desk's „Stoppen“ (armed first: a second press sends) / „Fortsetzen“ / „Nochmal bauen“ post to `src/app/api/concepts/queue/route.ts`,
which goes through `src/lib/concepts/concept-queue-queries.ts › controlQueue` (his runs only: the
functions above take no userId). A stop before any fact of an upload was verified also removes the
upload (`src/lib/concepts/concept-upload-store.ts › cancelUploadKnowledge`, book §4.7) and answers
those lectures as `removed`; after one, the committed stages stay and the lecture stays under „Im
Bau“ as „gestoppt“ with „Fortsetzen“ while its stopped run is its newest
(`src/lib/concepts/concept-team-runs.ts › buildingLectureIds`). A
resume or retry by run id refuses a build whose lectures are gone (404 `{error:"lecture"}`). The
desk side: `docs/concepts-items.md › "Tagesansicht"`.

## The desk's queue

Moved whole from `docs/concepts-desk.md` along its size cap (2026-11-26).

- **Queue:** GET `src/app/api/concepts/queue/route.ts` (`?lecture=` for one lecture) →
  `src/lib/concepts/concept-queue-queries.ts › fetchQueueStatus`: the same lectures with `studied`
  (one read for every run listed), the pending and ungraded counts, the background queue. POST
  `{action, runId | lectureId | scope}` → `› controlQueue` answers the full list and `removed`; a
  stop before any fact of the upload was verified also removes the upload
  (`src/lib/concepts/concept-upload-store.ts › cancelUploadKnowledge`, book §4.7): the desk says
  „Gestoppt — nichts gespeichert.“ for those lectures only; resume and retry kick the drain, and a
  `runId` whose lectures are gone answers 404 `{error:"lecture"}`.
  `src/hooks/useConceptQueue.ts › useConceptQueue` polls while the dashboard or the library tab is up
  and a build moves by itself (`src/lib/concepts/runde-sync.ts › buildMoves`), at `› queuePollMs`, and
  at once when those lecture ids change (the library's row badges read it through
  `src/hooks/useConceptLibrary.ts › syncDesk`); a control refetches the deck.

## Reduce again

`src/lib/concepts/concept-team-reduce-again.ts` (owner tool, 2026-11-26; suite `teamstall`).

A reducer that throws `src/lib/concepts/concept-team-policy.ts › REDUCE_MAX_TRIES` times fails its task with the
model's reply kept, and nothing reduces it again by itself: „Fortsetzen“ (`src/lib/concepts/concept-team-runs.ts › resumeRun`) queues every dead task
for a NEW call and raises the cap. When the reduce failed for a reason outside the reply (the dead socket above), the
reply is good and the task only needs its reduce:

- `src/lib/concepts/concept-team-reduce-again.ts › failedReduces` (read only) lists a run's item tasks (`author_quick`,
  `author_closed`, `item_check`) that are `failed` with the reduce failure's error and a kept reply, and says which
  `src/lib/concepts/concept-team-reduce-again.ts › reduceAgain` takes: ONE task per call —
  a failed flash call was re-run on pro (`<key>:pro`), two reduces would write every draft twice, so the pro re-run is
  reduced and the first call left; neither when the other finished or is still open. Never a grader's task (its
  failure ungraded an answer and refunded credits).
- `src/lib/concepts/concept-team-reduce-again.ts › reduceAgain` puts those tasks back to `reducing` with their tries reset and reopens the run as an enqueue does;
  the next tick finds them (`src/lib/team/team-tick-gate.ts`: „recover“) and `src/lib/team/team-exec.ts › reduceOnly`
  reduces them. No call for the reduce; the drafts' blind checks and at most one re-author per lecture follow as
  always, inside the run's unchanged cap. The run's job stays closed: no second push, no second arming of its videos.
  The run closes `degraded` again (the superseded first call stays failed); the lecture's state follows at night
  (`src/lib/team/team-night-upkeep.ts`).
- `scripts/concept-team-reduce-again-runs.ts` is the owner's command: read only without `--apply`, which writes only to runs
  named in full. A kept reply is cleared 30 days after its task ended (`src/lib/concepts/concept-team-runs.ts › housekeepRuns`), and the fix must be live
  first — an undeployed app fails the same reduces again.
