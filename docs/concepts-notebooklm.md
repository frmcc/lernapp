# Konzept-Lernen — NotebookLM (Kern videos, Bibliothek port)

Two features for engine `team` on the NotebookLM wrapper of the Uni-Portal notebooks (and, until 2026-11-29, v1's podcasts): **(A) the
videos** (one notebook and one Explainer Video Overview per concept: each Kern concept when a team upload closes and his
switch is on, or one he picks) and **(B) the Bibliothek port** (one notebook per lecture). What each does: below.
A finished video's file is then brought into the app and plays in its card („Video ansehen“): `docs/concepts-video-files.md`.
Hub: `docs/concepts.md`. The UI around them: `docs/concepts-desk.md › "Bibliothek"`.

## What the owner asked (2026-11-25)

His first request (2026-10-28: a notebook and a video for EVERY T1 concept of an upload) is in
the original project's archive. Narrowed after the account was flagged: „too many signals to the account
and I get shut down because of suspicious activity“.
- Automatically only the **Kern** concepts of each lecture get a video (1–6 per lecture, `kernCapOf`, against 4–28 T1
  concepts), and with „a slight delay in between them“: videos start one at a time, `VIDEO_GAP_MS` (5 min) apart.
- The automatic videos are „a disable-able option“: his switch rules them alone. „The one where I choose to create a
  video about a Konzept I can still do“: every press works with the grant alone, „Video erstellen“ on any concept's card.

A lecture's short brief (video or audio, [2026-11-29]) rides on this queue as two more row kinds: `docs/concepts-brief.md`.

## Gate

- **Server:** `src/lib/concepts/concept-notebook-store.ts › notebookAccess` = the grants (`access.notebookLmGranted &&
  access.concepts && access.conceptEngine === "team"`, `src/lib/access/access.ts › accessForUser`; false on any error):
  his presses, the sweep, the tick gate. `› notebookGate` (the upload's arming) = `src/lib/concepts/concept-notebook-auto.ts
  › autoVideosOn` (the same with `access.notebookLm`: the admin grant `notebookLmOverride` AND his switch
  `notebookLmMode`, on by default) AND `› notebookService` (an endpoint: `src/lib/notebooklm/notebooklm-endpoint.ts › nlmEndpointForUser`,
  his own wrapper from Settings, else the operator's `NOTEBOOKLM_API_URL`). Arming at an upload's close checks both
  (no service: nothing queued). The route checks the grants (`src/app/api/concepts/notebooks/route.ts › gate`: 401
  without a session, 403 `{error:"concepts"}`, 409 `{error:"engine"}` off team, 403 `{error:"notebooklm"}` without the
  NotebookLM grant; his switch is never asked: every POST is his press), its POST
  then, after the body's 400, the service: none → 409 `{armed: 0, reason: "no_service"}`, every action but a cancel. The sweep
  checks the grants; with no service it calls nothing and defers the due rows 1 h with „NotebookLM ist hier nicht
  eingerichtet“.
- **Client:** the grant (`notebookLmGranted` of `src/app/page.tsx`, never the switch) goes from
  `src/components/shell/DashboardClient.tsx › DashboardClient` as `nlmEnabled` into `src/hooks/useConceptDesk.ts ›
  useConceptDesk` (the Uni-Portal's panel too), which
  calls `src/hooks/useConceptNotebooks.ts › useConceptNotebooks` with `active && nlmEnabled` and `deskBuilds`. Null
  while inactive (no request, no timer) AND until its first read answered (no control shows an unread state).
- **The switch rules only what runs by itself** (owner 2026-11-25; „Automatisch an/aus“, section „NotebookLM“ of
  `src/components/settings/AdvancedSettings.tsx › AdvancedSettings`): off, an upload arms no video, and an automatic row
  (`manual` false) waits — never claimed (`concept-notebook-auto.ts › mayRun` in `› claimDue`, `› needsSweep` and
  `src/lib/team/team-tick-gate.ts › sweepDueAway`, so it never wakes the app). A row he pressed for (`manual`) and every
  lecture notebook run with the grant alone.

## (A) The videos

**Armed** in `src/lib/concepts/concept-team-runs.ts › settleRun`: when the run closes `done` or `degraded` with its
BackgroundJob still open (the gate of the „Konzepte gespeichert“ push), it awaits
`src/lib/concepts/concept-notebook-store.ts › armUploadVideos` BEFORE `pushRunSaved` (no second chance: a push that
rejects must not skip the arming). Only `run.kind` "upload" arms (imports, sheets, hall and attach runs do not); it
never throws.

Tiers are final after the settle barrier; the close is the latest point (after the linker and the items). „Fortsetzen“
(`src/lib/concepts/concept-team-runs.ts › resumeRun`) and „Nochmal bauen“
(`src/lib/concepts/concept-queue-queries.ts › controlQueue`) reopen and close the job again; that second arm is harmless
(`@@unique([lectureId, kind, conceptId])`; `src/lib/db.ts › isUniqueViolation` swallows the race).

**Selection and order** (`src/lib/concepts/concept-notebook-store.ts › armVideos`): the lectures with `uploadId` = the run
id, their `Concept` rows with `kern: true` (any tier) and `mergedIntoId: null`, by `emphasis`, then the handle by
number (K2 before K10); `manual` false; rows created one by one in that order, `createdAt` 1 ms apart, so the sweep (oldest first)
starts the most important and a quota cut hits the least important. Per concept:
- a row for it already → skipped;
- a row of the same lecture whose name key (`src/lib/concepts/concept-reader-join.ts › unitNameKey`) matches and whose
  concept is gone or merged (a rebuild) → its `conceptId` is re-pointed, keeping notebook and video;
- a video row of ANOTHER lecture of the module (same semester and `subjectMain`) with that key → skipped: a repeat the
  night merge will join, which that video covers (flat IN lists, never a row-sized OR);
- else a pending row titled „{concept} — {lecture}“, cut to 100 characters with „…“. Titles must be unique per create:
  on a transport failure notebooklm-py looks the new notebook up by title, and two fresh ones with one title fail
  „ambiguous“ (a 502).

**„Kern-Videos erstellen“** arms a team lecture's Kern videos by hand where it has none (the switch was off, or it is from
before the feature; `POST {action:"videos"}`, `src/lib/concepts/concept-notebook-store.ts › armLectureVideos`, `manual`;
reasons `no_kern`, `up_to_date`, `not_found`). **„Video erstellen“** on a card without a video
(`src/components/concepts/ConceptNotebookParts.tsx › ConceptMakeVideoChip`, busy key `video:<conceptId>`) arms that one
concept, any tier (`POST {action:"video", conceptId}`, `› armConceptVideo`, `manual`; a row or a module repeat already
→ `up_to_date`; not his, merged away or its lecture not ready → `not_found`). It shows
only where a press would arm a video now: the read (`› readNotebooks`) dry-runs `armVideos` (no write, each lecture
alone, only a create counts) over his `status: "ready"` lectures without a video row and answers them as `makeVideos`
(`src/lib/concepts/concept-notebook-contract.ts › ConceptNotebooksResponse`).

**Files** (`src/lib/quiz/concept-nlm-brief.ts › lectureFilesFor`): the upload's `ConceptSource` rows of kind "lecture"
that have an archive, by ordinal. A concept whose K1 unit names a `sourceId` among them gets only that file
(`src/lib/concepts/concept-knowledge-store.ts › k1Of`). A lecture without sources falls back to its archived
`sourceMaterialContent`. Every name keeps a real extension (.pdf, .docx): the wrapper keeps only the extension.

**The brief** (`src/lib/quiz/concept-nlm-brief.ts › videoBriefFor`): the prompt pair `nlm_concept_video`
(`src/lib/prompts/quiz-nlm-concept-video.prompt.ts › NLM_CONCEPT_VIDEO`, assembled in
`src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE` and `› QUIZ_PROMPTS_EN`; not a `concept_*` key, that prefix demands a
flow node), filled by code, never by a model, and byte-pinned like every key (`npm run test:snapshot -- --update`).
- Placeholders: `{{CONCEPT}}`, `{{LECTURE}}`, `{{MODULE}}` (`moduleCode`, else `subjectMain`), `{{PAGES}}` („12“ or
  „12–15“ from `pageFrom`/`pageTo`, `› pageSpan`), `{{GIST}}` (the legacy card's `definition`, ≤ 280 characters,
  `› cardGist`). A line whose placeholder stays empty is dropped; an inline „({{MODULE}})“ is cut instead.
- The style line names the style actually requested (`src/lib/notebooklm/nlm-artifact-options.ts › alignStyleLine`):
  random per video (`› pickVideoStyle`, never anime or kawaii); the format is always EXPLAINER (`› videoOptionsFor`).

## (B) The Bibliothek port

- `src/components/concepts/ConceptNotebookParts.tsx › ModuleNotebookRow` (in
  `src/components/concepts/ConceptModuleCard.tsx › ConceptModuleCard`) reads, over the card's lectures with an original,
  „NotebookLM · {r} von {m} Vorlesungen · {n} entsteht/entstehen · {k} wartet/warten bis HH:MM · {e} Fehler · {c}
  abgebrochen“. Its
  button: „Modul übertragen“ while none is in, „Rest übertragen“ once some are, none once all are in or on their way.
  It sends the ids still missing (no row, an error or a cancelled row), at most 60. Beside it „Warteschlange abbrechen
  (n)“ (pending, not `started`) and „Abgebrochene neu starten (c)“.
- `› LectureNotebookButton` and `› LectureVideoLine` share the quiet line under a team lecture row's header
  (`src/components/concepts/ConceptLectureRow.tsx › ConceptTeamLectureRow`): the button first, only with
  `lecture.hasSource`. Never in the header, whose row a phone's title and „Wirklich löschen?“ need (checked at 375 px).
  The button, like `src/components/uni/UniPortalParts.tsx › NotebookButton`: „NotebookLM“, „NotebookLM entsteht…“ (or
  „ab HH:MM“ while it waits), „NotebookLM ↗“, or „NotebookLM: nochmal“ with the error (or „Abgebrochen“) as a tip.
- The line: „Videos: {r} fertig · {n} entsteht/entstehen · {k} wartet/warten bis HH:MM · {e} Fehler · {c} abgebrochen“
  (EN „Videos: {r} ready · {n} in progress · {k} waiting until HH:MM · {e} failed · {c} cancelled“). In both rows (`› underWay`) „entsteht“ counts
  rows being made now (rendering, or pending undeferred), „bis“ the earliest `deferredUntil` (Berlin clock); zero parts
  after the first are left out; a spinner while one is made. With no video row: „Kern-Videos erstellen“ if the hook's
  `canMake` holds it (the server's `makeVideos`, less a lecture building or whose build left < 5 s before the read).
- `› ConceptVideoChip` (or, without a row, `› ConceptMakeVideoChip`) in a concept card's header line (`src/components/concepts/ConceptCardView.tsx › ConceptCardView`):
  „Video ↗“, „Video in Warteschlange“ or „Video ab HH:MM“, „Video entsteht…“, or „Video: nochmal“; while that retry is
  out (key `retry:<id>`) it spins, is `aria-busy`, and a second press sends nothing.
- **Focus.** A control and what replaces it share one `data-tap` key: `src/lib/concepts/library-sync.ts ›
  moduleCardFocusHomes`, `› detailFocusHomes` (the homes as of 2026-11-24: the original project's archive).
- **Toasts** for a 409's (a retry's 404) `reason`: `src/hooks/useConceptNotebooks.ts › REASONS` (DE, EN, error or success);
  the table as of 2026-11-24: the original project's archive.
- `src/lib/concepts/concept-notebook-store.ts › armLectureNotebooks` (his own lectures, in order): ready → `up_to_date`;
  pending or rendering → `in_progress`; error → pending, fresh count and age (`createdAt`: the queue's back),
  `notebookId` and `step` kept for the resume; no row → a kind "lecture" row, `conceptId` "", the title cut only beyond
  100 characters. Nothing armed → the most specific reason (in_progress > up_to_date > not_found). A lecture notebook
  gets ALL the lecture's files and no video; if only some load, it is ready with „{n} von {m} Dateien konnten nicht
  geladen werden“.
- The ladder's `ConceptRow` and branch are untouched (sha256-pinned).

## Data model: `ConceptNotebook`

`prisma/schema.prisma › ConceptNotebook`, migration 20261028180000_concept_notebooks (additive: one table, a unique index
on `notebookId`; in `scripts/backup-turso.ts › TABLES`). The rows ARE the work queue (no ConceptRun or task).

| field | meaning |
|---|---|
| `kind` | "video" (one concept) or "lecture" (the port) |
| `manual` | his press (a port, a lecture's or a picked video, „nochmal“, a restart) or false: armed by an upload's close; the last column (migration 20261125160000_concept_notebook_manual; the rows before it count as automatic) |
| `conceptId`, `conceptKey` | the concept (soft, re-pointed after a rebuild) and its `unitNameKey`; "" for a lecture |
| `title` | the notebook's title in NotebookLM |
| `status` | pending · rendering · ready · error · cancelled |
| `step` | "" · creating · created · uploaded: where a resumed kickoff picks up ("creating": a create went out, no answer written) |
| `notebookId`, `notebookUrl` | set right after the create; the id unique (two rows never share a notebook); the url shown while rendering too |
| `taskId`, `style` | the video's artifact task (= its artifact id) and its VideoStyle member name |
| `sourceCount` | files in the notebook |
| `attempts` | failed kickoffs and quota-killed renders (the third is final) |
| `misses` | consecutive `not_found` polls |
| `error` | user-facing text only, in his language at the time |
| `notBefore` | deferred (quota, sign-in, the limit, no service, a retry) until |
| `leaseUntil` | a sweep owns the row until (Lease, below) |
| `createdAt` | its last arm (create, „nochmal“, re-port): the queue's order, the 3-day give-up's start |
| `checkedAt`, `startedAt`, `completedAt` | the last poll; the first create attempt (kept by „nochmal“ and re-ports: the adoption window), then the generate; the end |

Rows cascade with the user and the lecture; a deleted lecture's notebooks stay in NotebookLM. The Bibliothek's view
(`src/lib/concepts/concept-notebook-contract.ts › ConceptNotebookView`, client-safe) never carries `leaseUntil`, `step`
or `taskId`.

## The state machine

```
pending ──claim (lease)──▶ "" ─▶ "creating" ─create─▶ "created" ─upload─▶ "uploaded"
   ▲                                                                          │
   │ notBefore (quota 5 h · sign-in, limit, no service 1 h · retry 15 min)    ├─ lecture ──▶ ready
   │                                                                          └─ video: ready-wait, renew, generate ──▶ rendering
   └──────────── quota-killed render (≤ 3 times, same notebook) ◀── poll ─────────┤
                                                                                  ├─ completed ──▶ ready
                                                                                  └─ failed · given up ──▶ error ──„nochmal“──▶ pending
```

- **Lease.** `src/lib/concepts/concept-notebook-store.ts › claimDue` (pending, due, lease free, oldest first; one `kind`,
  or with or without a notebook, when given) and `› claimChecks` (rendering, unpolled for `pollEveryMs`) set `leaseUntil`
  = now + 20 min by a per-row compare-and-set; every later write is one on that exact Date (`› writeClaimed`).
  `› renewClaim` moves it before each upload and right before the adopt-listing and the generate (a failed renewal skips
  the step). A sweep past its lease writes nothing; no row is worked twice or gets a second video.
- **Resume.** The kickoff picks up at its step, so a crash or a deferral never makes a second notebook:
  - a notebook the account no longer lists (he deleted it, or an empty-shell delete's write was lost) is forgotten
    (`notebookId`, `notebookUrl`, `step`, `taskId`, `sourceCount`, `startedAt` cleared; the row starts over);
    `src/lib/notebooklm/nlm-notebook-ops.ts › notebookListed` is false only when a listing with notebooks lacks the id;
  - at step "creating" (a create with no written answer: a timeout, a crash, a lost lease) it first adopts
    (`› listNotebooks`) a notebook with the row's exact title, owned, sourceless, dated from `startedAt` (the first create
    attempt) − 10 min to 150 s before this kickoff (`src/lib/quiz/concept-nlm-sweep.ts › ORPHAN_MIN_AGE_MS`: a younger
    one may be another row's create awaiting its answer), held by no row (checked by id); never an undated one. An
    adopt write losing
    the unique `notebookId` race (`isUniqueViolation`) creates its own. None → a create (its "creating" marker writes
    `startedAt` on the first attempt only); a failed listing → `fail()`, never a blind create. A lease lost right after
    the create logs the untracked id; the marker lets the next claim adopt it;
  - a resumed notebook listing sources gets no upload again (the wrapper renames files; only their count tells a part):
    fewer sources than files → „{n} von {m} Dateien konnten nicht geladen werden“; a failed source listing → `fail()`,
    never read as empty;
  - a row claimed at "uploaded" first adopts a video already in its notebook;
  - a notebook no file got into is deleted only when it lists no source; the row goes back to step "".
- **Deferrals.** `notBefore` holds a row back; no wait (quota, sign-in, the limit, no service) counts an attempt. A STOP
  (sign-in, a lecture row's quota) halts the pool and defers the rows not yet started with the same time and text, so
  the next sweep spends no create and upload per row on the same refusal. Narrower: a VIDEO row's quota stops only the
  videos (the port asks for none: `claimDue(…, "lecture")` goes on, then due videos are deferred); the limit only rows
  without a notebook, which alone need a create (`claimDue(…, "with")` goes on, then the `"without"` ones are deferred).
- **Give-up.** Three failed kickoffs, or three quota-killed renders → error. No end within 3 h → „Kein Abschluss
  gemeldet — bitte im Notebook nachsehen“, the link kept; after a failed poll only if one account listing per sweep
  (`› wrapperUp`) answers, else it stays rendering (a sign-in failure there is the sign-in STOP). A due row with an
  error, a counted failure (`attempts > 0`) and its last arm (`createdAt`) over 3 days ago → „Nach 3 Tagen ohne Erfolg
  abgebrochen“; waits alone never end a row; „nochmal“ or a re-port resets `createdAt`.
- **„nochmal“** (`src/lib/concepts/concept-notebook-store.ts › retryNotebook`, `POST {action:"retry"}`): an error or
  cancelled row → pending, counters cleared, `createdAt` now (behind every waiting row); a video at step "uploaded" also
  forgets its task, to be generated again in the same notebook. A ready video is never regenerated.
- **Abbrechen** (owner 2026-11-01; `› cancelWaiting`, `› resumeCancelled`, actions cancel/resume): pending rows with a
  free lease → `cancelled`; a kickoff and a render finish; no sweep or upload re-arms one; „nochmal“, a re-port or
  „Abgebrochene neu starten“ queue it again.

Failure classes (`src/lib/notebooklm/nlm-notebook-ops.ts › isQuotaError`, `› isAuthError`, `› isNotebookLimitError`; the
first four are waits, `attempts` unchanged):

| class | this row | the batch |
|---|---|---|
| quota (429, „rate limit“, „quota“, USER_DISPLAYABLE_ERROR) | pending + 5 h, „NotebookLM-Kontingent erschöpft — neuer Versuch ab HH:MM“ | STOP; a video row's stops the videos only |
| sign-in (401/403, „Failed to initialize NotebookLM client“) | pending + 1 h (a re-login: at once), „NotebookLM-Anmeldung abgelaufen — ein Admin erneuert sie unter Einstellungen › Erweitert“ | STOP |
| notebook limit (also a create's bare 500 at the cap, `› asLimitError`) | pending + 1 h, „NotebookLM-Notebook-Limit erreicht — alte Notebooks löschen“ | rows without a notebook wait; the rest goes on |
| no service (`nlmEndpointForUser` null) | pending + 1 h, „NotebookLM ist hier nicht eingerichtet“ | every due row, before any call |
| permanent (concept gone, no file) | error | goes on |
| anything else | attempts + 1: pending + 15 min „Fehlgeschlagen — neuer Versuch ab HH:MM“, the third → error | goes on |

Completion polls (`› pollArtifactOnce`, `?wait=false`, at most once a minute per row):

| poll | then |
|---|---|
| completed | ready |
| failed | quota text → back to pending at step "uploaded" after 5 h (≤ 3 times); else error „Video fehlgeschlagen: …“ |
| not_found | misses + 1; the fifth → as a quota failure (NotebookLM drops a video silently after a quota refusal) |
| pending, or the poll fails | stays rendering; after 3 h → error (Give-up, above) |

All numbers: `src/lib/concepts/concept-notebook-store.ts › NOTEBOOK_POLICY`. All texts, DE and EN:
`src/lib/quiz/concept-nlm-text.ts › TEXT`.

## Where it runs

`src/lib/quiz/concept-nlm-sweep.ts › sweepConceptNotebooks` is the only code calling NotebookLM for these rows; it never
throws.
1. **Polls first.** Up to 12 rendering rows, 3 at a time. Then one finished video's file
   (`src/lib/quiz/concept-nlm-fetch.ts › fetchVideos`, `docs/concepts-video-files.md`); its sign-in failure is a STOP.
2. **Kickoffs.** First `concept-notebook-auto.ts › retireNonKernAuto` cancels his automatic video rows never started
   (pending, step "", no notebook, lease free) whose concept is no Kern (the old rule's queue; „nochmal“ or a restart
   brings one back as his). Then 3 workers each claim ONE due row at a time (≤ 40 per sweep), a VIDEO only while
   `› videoSlotFree` (none of his in flight, his last `startedAt` ≥ `VIDEO_GAP_MS` ago; a lecture notebook never waits),
   while the user has under 3 kickoffs in
   flight in ANY process (`src/lib/concepts/concept-notebook-store.ts › kickoffsInFlight`: his pending rows under a live
   lease). A kickoff takes minutes (uploads, a ready-wait ≤ 180 s, the generate): a batch claimed up front would outlive
   its 20-min lease. Rows of one lecture claimed close together share downloads
   (`src/lib/platform/blob-storage.ts › downloadFile`, an LRU of 6 URLs, `src/lib/quiz/concept-nlm-sweep.ts › FILE_CACHE`,
   2 × concurrency; a failure never kept), sent to `src/lib/notebooklm/notebooklm.ts › uploadFile` as a Buffer (no
   base64) and fetched BEFORE the create: an unreadable archive leaves no empty notebook.

`› kicking` keeps one account's kickoffs to one sweep per instance (the fast path); a second sweep there only polls.
Across instances: the database count above, and the leases.

| caller | when |
|---|---|
| `src/app/api/concepts/team/drain/route.ts › kick` | after each kicked account's slice, in its `after()` (drainer lease released), so the `concept-team-tick` job (every 10 min, server cron) resumes and polls with no browser open |
| `src/app/api/concepts/upload/route.ts › teamUpload` | its `after()`, once the stream and `drains[]` are settled |
| `src/app/api/concepts/notebooks/route.ts › GET` | in `after()` when `src/lib/concepts/concept-notebook-store.ts › needsSweep` sees a due row |
| `src/app/api/concepts/notebooks/route.ts › POST` | in `after()` when it armed something (202 `{armed}`; else 409 `{armed: 0, reason}`, a retry of no error row 404) |

The client's reads and their cadence: the header of `src/hooks/useConceptNotebooks.ts › useConceptNotebooks` (the full
paragraph as of 2026-11-24: the original project's archive).

## Outside the LLM budget

Neither feature is a model call (no run or task, no `callCount`, no `TokenUsageLog` row, Abo lane or credits; nothing goes
through `src/lib/llm`), so v1's ONE call, the team's run caps (`docs/concepts-team.md › "Budget und Run caps"`) and the
2026-09-24 rule stand. The bounds: `NOTEBOOK_POLICY` and the operator's Google budget (shared with the Uni-Portal
notebooks; v1's podcasts shared it until they left on 2026-11-29).

## NotebookLM limits and risks

- **Notebook cap.** Google lists 100 notebooks per user on Free, 200 on Plus, 500 on Pro and Ultra (undated, „subject to
  change“). Previews found 4–28 T1 concepts per upload (all of them got a video until 2026-11-25; now its 1–6 Kern);
  5 modules × 12 lectures × 8 = 480 would have filled Pro in about a semester,
  before (B)'s notebooks and the Uni-Portal's in the same account (and those v1's podcasts left there before
  2026-11-29); nothing here deletes one. Ways out (his
  decision): delete a concept notebook once its video is ready (or after N days), or one per lecture with N steered
  videos.
- **The limit arrives as a bare 500.** notebooklm-py's `NotebookLimitError` is no RPCError, so the wrapper lets FastAPI
  answer a plain 500 without its text (unreadable for `› isNotebookLimitError`). Stopgap
  `src/lib/notebooklm/nlm-notebook-ops.ts › asLimitError`: only a create's bare-500 text („Failed to create notebook:
  Internal Server Error“) triggers one GET /v1/notebooks; an owned count at a listed cap or one below (99–100, 199–200,
  499–500) becomes the limit wait, anything else (or a failed listing) an ordinary failure. A guess (the real limit is
  not exposed): a misread costs an hour, never the row.
  **Owner follow-up, not applied** (his wrapper, he deploys): in `scripts/patch-nlm-wrapper.sh`, add to `app.py`
  `from notebooklm.exceptions import NotebookLimitError` plus either `@app.exception_handler(NotebookLimitError)`
  returning `JSONResponse({"detail": str(exc)}, status_code=409)`, or
  `except NotebookLimitError as e: raise HTTPException(409, str(e))` before `except RPCError` in `create_notebook`; its
  message („NotebookLM notebook limit“) then matches `isNotebookLimitError` with no app change.
- **Usage is compute-based:** a budget refreshing every 5 h up to a weekly limit (2× Plus, 4× Pro), no authoritative
  daily video count, video the heaviest Studio output: hence `quotaDeferMs` 5 h and the most important first.
- **Renders take long** (Google: sometimes over 30 min). A poll (every artifact of the notebook plus a token fetch) runs
  at most once a minute and gives up after 3 h.
- **A timed-out generate may still run.** The library retries a 429 internally, so a generate can outlast the app's
  120 s fetch timeout and still start; on status 0 (`› NlmHttpError`) it is not re-triggered: the sweep adopts a
  non-failed video created at most 10 min before the kickoff (`src/lib/quiz/concept-nlm-sweep.ts › ADOPT_SLACK_MS`).
- **The generate retries only where no video can have started.** `src/lib/notebooklm/nlm-notebook-ops.ts › startVideo`
  retries once without `video_format`/`video_style` (a wrapper from before the enum coercion) on a 400 or a 500 answered
  within 25 s (`› PRE_RPC_500_MS`; notebooklm-py's RPC times out at 30 s). A 500 may also be the library's uncaught
  timeout after the RPC: on any 500 it first lists the videos and adopts one started since the kickoff (a failed listing
  rethrows); a slow 500 with none listed is rethrown, never posted again, and the row's retry resumes at "uploaded" and
  adopts the late video. Never on a 502 (the RPC was sent), 503/504, 401/403/429, a quota text or status 0: a second
  video would spend the budget twice. v1's `src/lib/notebooklm/notebooklm.ts › generateArtifact` (blind retries) has
  no caller since v1 left on 2026-11-29 (checked 2026-12-02).
- **`?type=` is broken:** the wrapper's `GET …/artifacts?type=video` passes a keyword the library lacks and 500s, so
  `› listVideoArtifacts` lists every artifact and keeps `_artifact_type` 3.
- **Source titles become `nb_<hex>.pdf`:** the wrapper writes `/tmp/nb_<uuid><ext>` (only the extension kept) and no
  endpoint renames a source; the notebook's title is the only name he sees.
- **Uploads return before processing:** `› waitForSources` polls the sources every 4 s for up to 180 s (status 2 ready, 3
  error). All in error → „NotebookLM konnte die PDF nicht verarbeiten“ (retried); a timeout goes on (the video covers
  what is ready).
- **Error mapping by substring:** the wrapper maps „auth“ to 401 and „rate“ or „429“ to 429, so a quota refusal labelled
  „Unauthenticated“ arrives as 401, deferred as a sign-in for 1 h.

## dev-local

No NotebookLM service there unless `DEV_LOCAL_REAL_NOTEBOOKLM=1` (the why: the comment in `scripts/dev-local.sh`; this
doc's paragraph as of 2026-11-24: the original project's archive). Agents never set it.

## Code

| file | holds |
|---|---|
| `src/lib/concepts/concept-notebook-contract.ts` | the client's half: view, response, actions, reasons, both poll cadences (client-safe) |
| `src/lib/concepts/concept-notebook-store.ts` | the gate, arming, his actions, the re-login wake, the read, leases, the in-flight count; no network |
| `src/lib/concepts/concept-notebook-auto.ts` | what runs by itself: the switch (`autoVideosOn`, `mayRun`), Kern only (`retireNonKernAuto`), the spacing (`videoSlotFree`) |
| `src/lib/quiz/concept-nlm-sweep.ts`, `src/lib/quiz/concept-nlm-text.ts` | the sweep (polls, kickoffs, resumes, adoption, failure classes); its texts, DE and EN |
| `src/lib/quiz/concept-nlm-brief.ts` | the brief and the lecture's files (in quiz: only quiz may read `src/lib/prompts`) |
| `src/lib/notebooklm/nlm-notebook-ops.ts` | typed HTTP errors, notebooks, sources, the video's start and poll, error classes, the limit stopgap; the wrapper's shapes (header) |
| `src/app/api/concepts/notebooks/route.ts` | GET the view, POST lectures · videos · retry · cancel · resume |
| `src/hooks/useConceptNotebooks.ts`, `src/components/concepts/ConceptNotebookParts.tsx` | the library's hook and its four views |
| `src/lib/quiz/concept-nlm-fetch.ts`, `src/lib/concepts/concept-video-file.ts` and the player | the stored videos: `docs/concepts-video-files.md` |

## Suites

`conceptnlm` (`npm run test:conceptnlm`) fakes `fetch` against an explicit endpoint; no dotenv, Turso, wrapper or model
call. `tests/test-concept-nlm.ts`: the store (gate, arming, ports, retry, the read, leases); `-2`: the sweep against
`tests/concept-nlm-harness.ts › fakeFetch` (kickoffs, polls, every STOP class, adoption, resumes, the empty shell, the
give-up); `-3`: the brief, the files, the migration, settleRun's arming; `-4`, `-6`: the reviews' fixes (leases, stops,
waits, the limit, no double post); `-5`: the views and the hook; `-7`: cancel and restart; `-8`: what runs by itself (the switch, Kern only, the retired
queue, the spacing, „Video erstellen“); `-9`: the stored videos (`docs/concepts-video-files.md`).
