# Konzept-Lernen — the Runde (engine `team`)

The study session's server and screens (book §6.4): start, answer, grades, results, the Runde's views, focus and keys,
and its routes. Split from `docs/concepts-items.md` along the size cap (P16); families, selection and the session rules:
`docs/concepts-items.md`; the day view, library and exam screens: `docs/concepts-desk.md`; grading:
`docs/concepts-grading.md`; the item suites: `docs/concepts-items-suites.md`.

## Runde

The study session's server (book §6.4). Items: `src/lib/concepts/concept-items-store.ts` (drafts,
status CAS, exposure, RETRY and why-wrong items, `› unitBanks` for the selector),
`src/lib/concepts/concept-module-lexicon.ts › moduleLexicon` (cached per request),
`src/lib/concepts/concept-item-views.ts › serveItemView` (no secrets, stable option order, K-U7).

- **Start** `src/lib/concepts/concept-runde-store.ts › startRunde`, key
  `"<semester>|<subjectMain>#<n>@<yyyy-mm-dd>"`: idempotent on any device; else
  `concept-plan-queries.ts › planRoundItems` freezes the round behind the day's seen RETRYs; the
  day's first Runde holds live items only (K-U3).
- **Answer** `src/lib/concepts/concept-attempts.ts › recordAttempt`: one row per `clientAttemptId`,
  409 when the item left the queue or [review 2026-10-24] its answer is still being graded (a second device's answer). [owner, 2026-10-23] A tap (a single choice, a ticked case, a statement without a reason), a blank and
  „Weiß ich nicht“ are graded, stored and signalled at once (`concept-attempt-grade.ts › gradeAnswer`); every typed answer
  is `pending` with exactly ONE task in the Runde's grade run (`› enqueueGrade`; a chain after its last step), a quick one
  held `CONCEPT_POLICY.team.microHoldMs` so his next answers share its flash call (`src/lib/concepts/concept-grade-hold.ts ›
  enqueueAnswerGrade`, `docs/concepts-team.md` „Coalescing“): lifted when a move leaves nothing servable
  (`src/lib/concepts/concept-runde-queue.ts › applyRundeMove`), at `microCoalesce` held grades and at the end. A slot's gap
  counts servable items only (`src/lib/concepts/concept-session.ts › insertAt`); an answer whose grade lands cancelled or
  fails comes back as a counted requeue (`concept-attempt-grade.ts › moveFor`), never for ever. Only routes kick.
  A repeat of the same id finishes what a request that failed after the row left undone (the task, the move:
  `src/lib/concepts/concept-attempt-finish.ts › finishAnswer`); a re-tap does so for a regrade or an Einspruch
  (`› gradeOrphaned`, `› appealOrphaned`). When no repeat comes (a reload sends it under a new id: 409, the first still
  counts as with the grader, so the summary waited for good), the Runde's load finishes it once past `› ORPHAN_GRACE_MS`,
  its end and its abandonment at once (`› finishOrphans`).
  Bodies and caps (400/413; a tap's action by own name only): `src/lib/concepts/concept-attempt-requests.ts`.
- **Taps:** `› recordStudy` („Erst ansehen“), `› overrideAttempt` (a weak event and
  `chk:eq:<attemptId>`; never on a correct answer), `› regradeAttempt` (`ungraded` → `gr:<attemptId>:g<n>` by
  `concept-team-dag.ts › regradeTask`, its own run after a stop), `› requestAppeal`,
  `› reportItem` (voids his answers in the Runde, a `reverify` run; [owner, 2026-11-24] a ticked case is retired by code
  instead, no run: `src/lib/concepts/concept-case-report.ts › reportItemOrTwin`, the route's entry), `› markSeen` (the RETRY).
  A tap answers `src/lib/concepts/study-views.ts › TapResponse` (`queue` null without an open Runde).
- **Graders** land through `› landGrade` (idempotent: signal once, the confident-error gate, the
  Runde's requeue), `concept-items-store.ts › createRetryItem`, `concept-attempt-grade.ts › setConfidentError`.
  A quick landing (or its re-run) that leaves his Runde with nothing queued and no quick answer still graded names it
  `drained`; the reducer closes it (`src/lib/team/team-grade-reducers.ts › landAndClose`, backend sweep C3).
- **End** `src/lib/concepts/concept-runde-store.ts › endRunde` = `› closeRunde` (lifts his held grades,
  `concept-runde-queue.ts › flushHeldGrades`, and enqueues the next study day's night run once the day's budget is reached,
  K-U3) plus the summary's next Runde from the day plan; a drained Runde gets `closeRunde` alone, the day plan never read in
  a drain slice; `› rundeView` carries `gradingDelayed` (K-U4: a grade ready to run, never one inside its hold) and the summary. Plan reads:
  `src/lib/concepts/concept-plan-queries.ts` (the day view's sweep-only lines per tier and the
  units demoted in the last 7 study days).
- **Calibration:** a spaced review keeps the dial's predicted recall in `answerPayload.predicted`
  (`concept-attempt-grade.ts › keepPredicted`), the reviews `concept-rounds.ts › calibrationFactor`
  counts; the day view's exam rows scale their projection by it
  (`src/lib/concepts/concept-plan-queries.ts › examRows`, `docs/concepts-desk.md › "Tagesansicht"`).

| route | POST actions (GET) |
|---|---|
| `src/app/api/concepts/runde/route.ts` | `start` |
| `src/app/api/concepts/runde/[id]/route.ts` | `attempt`, `study`, `end`, [P12] a mock's `submit` (GET: the Runde) |
| `src/app/api/concepts/attempts/route.ts` | (GET `?ids=`, ≤ 40) |
| `src/app/api/concepts/attempts/[id]/route.ts` | `override`, `appeal`, `regrade`, `seen` |
| `src/app/api/concepts/items/[id]/route.ts` | `report` |

401 · 403 without the grant · 409 `{error:"engine"}` unless `team` · 404 for a foreign id. A GET
kicks a stale queue; an answer, tap or report kicks when it enqueued work, `end` always. On
dev-local (`scripts/dev-local.sh`) a fresh upload's first Runde exists from the next study day;
`#1` is a module's first Runde of the day.

```sh
npx tsx scripts/seed-dev-local.ts --engine team   # COOKIE=…; then upload a statistics PDF
C="Cookie: next-auth.session-token=…"; U=http://localhost:3002/api/concepts; J='Content-Type: application/json'
curl -s -H "$C" -H "$J" $U/runde -d '{"action":"start","key":"3|Statistik II#1@2026-11-10"}'
curl -s -H "$C" -H "$J" $U/runde/RID -d '{"action":"attempt","itemId":"IID","clientAttemptId":"a1","text":"Varianz","confidence":null,"guessed":false,"dontKnow":false,"answerMs":4000}'
curl -s -H "$C" "$U/attempts?ids=AID"; curl -s -H "$C" -H "$J" $U/attempts/AID -d '{"action":"override"}'
curl -s -H "$C" -H "$J" $U/items/IID -d '{"action":"report","reason":"unclear"}'
```

**On screen** (P10; book §6.4, §6.5, §6.9). Pure and client-safe (D53): `src/lib/concepts/runde-state.ts`
(the state), `src/lib/concepts/runde-keys.ts` (the root's keys), `src/lib/concepts/runde-sync.ts` (what the
hooks decide) and `src/lib/concepts/runde-results.ts` (what the views read).

- **State:** `runde-state.ts › rundeReducer` renders the server's views as sent and predicts nothing:
  `loaded` → the queue's first servable item (a summary or an empty queue → the summary), `submit` →
  checking (fields go readOnly, never disabled), `answered` → the verdict (graded, or pending
  with the PDF's words shown — both wait for „Weiter“ —, a deep result) or `sent` (a pro send), a chain step →
  its next step (`› chainStepOf`); `next` → the queue's head or the summary. Polls, landings, taps,
  reports and the end merge views by id (`› viewOf`); another Runde's views never touch the one on
  screen, nor does a tap's queue unless `TapResponse.rundeId` names this Runde (two open Runden: a
  paused one resumed after starting another) or a report's queue whose ids are all this Runde's. A
  pause keeps the views and leaves the server's Runde open („Fortsetzen“ on the day). The header's
  „+{k} nochmal“ counts real requeues only (`runde-results.ts › progressOf`: an answer still being
  graded holds a tentative slot, no requeue).
- **Names** (P11 visual check): a module code `concept-facts.ts › moduleCodeOf` derived („S:…“) never
  shows — every view names a module through `src/lib/concepts/concept-labels.ts › moduleTag` /
  `› moduleLabel`, its name standing in; a deep item reads its form (`› FORM_LABEL`,
  `RundeItemView.depthForm`) before its depth — a twin's only where its ladder question named an
  operation (`src/lib/concepts/concept-item-views.ts › labelFormOf`).
- **Keys and focus:** the root of `src/components/concepts/ConceptRunde.tsx › ConceptRunde` is a
  `<section role="region" tabIndex={-1}>` whose `onKeyDown` asks `runde-keys.ts › keyAction` and
  prevents every key it takes — no document or window listener; an unclaimed plain Enter is
  swallowed (born so v1's dashboard Enter never started a review there; it left with v1 on 2026-11-29,
  and `runde-keys.ts › OWNS_ENTER_SELECTOR` keeps its list); Enter moves on from a verdict
  and from „sent“. An open report or appeal form (`› TRUST_FORM_SELECTOR`) keeps its own keys.
  `› LEVEL_OF`, `› VERDICT_OF`, `› dontKnowAnswer` and `› deepAnswer` say what a key sends. Focus
  follows `runde-state.ts › focusTarget` on every phase or cursor change and when a form closes: the
  item's field, „Weiter“, else the root. A focus left where a keyboard user is lost (and where v1's Enter once started a review) — the page
  body, `<main>`, a press on the desk's blank space or rail, a control removed under it — returns to
  the root (`ConceptRunde.tsx › refocusRundeSoon`, called from ConceptDesk's mouse-down and
  focus-out; the rescue on every render: `runde-state.ts › rescueOf`); only a focus inside an open
  form stays there; a locked field is no text field for the keys (Enter there moves on); the
  summary's „Runde fertig“ takes the focus (while it waits „Wird noch bewertet …“, and a status then says „Runde fertig“). Leaving a Runde goes to its own row
  (`src/components/concepts/ConceptDesk.tsx › leftRundeTarget`, VIS14-4: the row's `data-runde-key`, which the desk
  asks of `ConceptDayPlan` by `keyRows` — „Fortsetzen“ after a pause; a day not read anew yet shows „Runde starten“ in
  the same element), else the first row's button, else the heading; a control removed under the focus on the day goes
  by `› deskFocusTarget`: the lead action (one button per Runde row, keyed by its key, so a refetched day keeps it),
  the row's button, the row now in its place, else the heading, which swallows a plain Enter (a decided merge line's
  once its tap list is gone: the heading, VIS15-2, `docs/concepts-graph.md`). Escape
  (`src/hooks/useConceptDesk.ts › conceptEscape`): an open form closes, then in a study Runde an armed „Weiß ich
  nicht“ disarms (VIS14-3; the Runde stays), else the Runde pauses (while checking the press is swallowed; a mock
  never).
- **Action bar:** `src/components/concepts/ConceptRundeBar.tsx › ConceptRundeBar` — „Prüfen“, „Weiß
  ich nicht“ (Enter in an empty term or sentence field arms it, a second Enter within `ARM_CONFIRM_MS`
  sends it); no end button [owner, 2026-12-01: a study Runde ends when every question is answered, until then he
  pauses; only a mock sitting's bar has one, „Abgeben“] — publishes
  `--concept-bar-h` only while it floats, as `ConceptGradeBar` does; on a phone with the keyboard up it
  sits in the flow under the field. Between items (a verdict, „sent“) it rests in place, invisible and
  inert, so the tray above it never jumps. ConceptVerdict owns „Weiter“.
- **Answers:** `src/hooks/useConceptRunde.ts › useConceptRunde` posts `runde-state.ts › attemptBody`
  with one `clientAttemptId` per Runde, item and chain step (`runde-sync.ts › clientIdKey`), reused
  until the server has it and only for the same answer (`› sendClientId`: an edited one is a new
  answer), dropped after a 409 or 404 and on a pause (`› keepsClientId`; `› newClientAttemptId`),
  a reply whose queue names an item the Runde has no view of reads it anew (`› queueGaps`), a 409 on
  an appeal reads the answer back, `answerMs` = the
  time the item was visible — the clock stops while the page is hidden or another tab is up
  (`› visibleMsOf`); every request and poll gives up after
  `› RUNDE_REQUEST_TIMEOUT_MS` as a lost one (`› requestTimeout`). Quick drafts live in the hook by
  item id (a pause keeps them, an accepted answer clears them, yet its text stays above its verdict —
  never after „Weiß ich nicht“: `› shownDrafts`); a report's or appeal's text stays until its POST
  answered; a
  sheet's text comes from `src/lib/concepts/answer-compose.ts › composeAnswer` (moved verbatim from
  `useConceptGrading`). A refused answer keeps its draft (`› refusalOf`: 413 „Zu lang — kürze deine
  Antwort.“, 400 „Diese Antwort ließ sich nicht senden — prüfe sie.“), 409 reloads the Runde, 404
  `{error:"runde"}` goes back to the day.
- **Moving on:** a pro send advances after `SENT_ADVANCE_MS` (`runde-sync.ts › advanceAfterOf`: never
  under a form on the item on screen; a report form left open in the header closes with a pro send, a
  filed appeal's editor with its tap); every reveal waits for „Weiter“ ([owner, 2026-10-23], K-U1
  replaced: it shows the PDF). End is posted once: when `› shouldEnd` holds (the summary is
  up and no quick answer that could re-slot its item is pending — `landGrade` requeues only while the
  Runde is open), or on the summary's „Zur Übersicht“ and „Nächste Runde“. [owner, 2026-11-01] Until then the summary waits
  (`› summaryWaits`, the quick answers still graded): „Wird noch bewertet …“ and how many, no stats or micro rows, no
  „Nächste Runde“, and „Zur Übersicht“ pauses (no end), so a miss that lands still comes back into this Runde; once the last
  of them lands with nothing to come back, the server closes the Runde itself (`landGrade`'s `drained`, above), so the desk,
  TV and widget stop counting it open — before, it stayed open until the next study day's start abandoned it.
- **Polls:** `src/hooks/useConceptPending.ts › useConceptPending` — the open Runde while
  `› awaited` (a grade, an appeal's ruling) at `› pendingPollMs`, paused while the page is hidden; [owner, 2026-10-23] its
  GET kicks a passed hold no slice holds (`src/lib/team/team-kick.ts › kickIfStale`), so a held grade never waits on a tick;
  an ended Runde's summary and the day's `pendingIds` through GET `?ids=` every `POLL_RESULTS_MS`
  (`runde-sync.ts › pollIdsOf`; a day id is compared as `› beforeOf` has it: an appeal still out never
  lands). The epoch rule: every POST bumps a mutation epoch and counts as in flight; no poll goes out
  beside one, and a reply applies only when nothing was sent since it went out (`› acceptPoll`). A
  landing (`› landedOf`; a chain lands once, with its last step) refreshes the balance; off the
  dashboard a result toasts „Ergebnis da: …“ (`src/lib/concepts/concept-labels.ts › resultToastText`,
  never for an answer left ungraded), on it the desk's live region says it (`› landingNotes`,
  `runde-results.ts › landedLine`; a repeated line again, `runde-sync.ts › liveTextAfter`). The Runde's own status
  says „sent“; a filed report or appeal speaks in a status mounted with its trigger.
- **Feedback:** `src/components/concepts/ConceptVerdict.tsx › ConceptVerdict` under the item, locked
  — [owner, 2026-10-23] the verdict word (`src/lib/concepts/concept-labels.ts › verdictWordOf`) or, before
  a grade, „So steht es auf der Folie:“ (a small label, „Wird bewertet …“ beside it where the verdict will stand, so
  nothing moves when the grade lands), then only the PDF's words, the text of the result: every bound fact's quote
  (`src/components/concepts/ConceptSourceLine.tsx › ConceptSources`; a calculation's Musterlösung), the source line (`runde-results.ts › sourceHref`: „Folie öffnen“
  opens the anchor's file through `?source=<ConceptSource.id>#page=<n>`; an image anchor reads „aus
  Bild gelesen · S. n“) and the trust controls (`src/components/concepts/ConceptTrust.tsx`: each
  trigger stays mounted with a live `aria-expanded`). A deep result:
  `src/components/concepts/ConceptDeepResult.tsx › ConceptDeepResult` — its verdict and its element
  facts' quotes; collapsible, one toggle keeps the focus (the row closed, its
  chevron above the card open; on the day „Ansehen“ is that toggle); the summary:
  `src/components/concepts/ConceptRundeSummary.tsx › ConceptRundeSummary` — its quick answers sorted
  (`runde-results.ts › recapOf`, 2026-12-30): „Zum Nachlesen“, each one that was no hit with its word („Nicht gewusst“
  after „Weiß ich nicht“), its slide's sentence and its trust row (`ConceptTrust.tsx › ConceptVerdictTrust`: a held
  grade mostly lands after „Weiter“; a quick result opened from its toast shows the same in the day view,
  `ConceptDeepResult`'s quick branch), and „Richtig“, the others by name, an appealed one with its ruling (`› microRows`:
  an item's latest answer once graded — [owner, 2026-11-01] a newer one still graded hides the grade it replaces), and the two weakest results it shows open count as seen
  once the Runde ended (`› summarySeenIds`, `runde-sync.ts › seenNowIds`), so their RETRYs lead his
  next Runde; a RETRY's parent result stays a closed row above its prompt (he writes from memory);
  „Erst ansehen“ counts its item as passed in „{i} von {n}“; „seen“ puts a RETRY
  into its answer's own open Runde, else his newest
  (`src/lib/concepts/concept-runde-queue.ts › openStudyRunde`); one that failed goes once more
  `runde-sync.ts › SEEN_RETRY_MS` later while its result stays open (`› seenRetries`,
  `› seenStillOpen`), never two at once. The desktop rail:
  `src/components/concepts/ConceptRundeRail.tsx › ConceptRundeRail`, what he answered and is on, then the open items
  one row per kind („Kurzfrage × 8“). A chain's earlier steps never
  show as results, rows or toasts.
- **A new lecture's brief before its first question** [owner, 2026-11-29: „wenn ich Runde starten drücke … das Video …
  ich es aber auch skippen kann“] — also when the widget opens a Runde. An open study Runde's view carries `intros`
  (`src/lib/concepts/concept-day-overview.ts › rundeIntros`) for each lecture one of its intake entries starts, of which
  he has never answered a question — in this Runde or any other: a lecture is new once, though its new facts are spread
  over sibling Runden and days — AND which has a short NotebookLM brief made and stored in the app
  (`docs/concepts-brief.md`): the lecture's title, those questions' ids and the brief. No switch rules it (a brief exists
  because he pressed for it), and the lecture's overview text is not shown: the first version (the same day) showed it
  under a switch „Überblick zuerst“ (removed since), and he found it „good for the backend but not for visible“ — it is the brief director's
  input. No read once every first question was answered, one read for an account without a stored brief; never a mock,
  never an ended Runde. `runde-results.ts › introFor` picks the one for the item on screen while he is about to answer,
  and `ConceptRunde` shows `src/components/concepts/ConceptRundeIntro.tsx › ConceptRundeIntro` IN THE ITEM'S PLACE: the
  question, its chips, „Erst ansehen“, the report menu, the picture tap and the action bar are not rendered. The brief
  (a video or an audio with the native controls, from the app's own address) never starts by itself and nothing waits
  for it. „Los geht's“ (in a bar of its own at the action bar's sticky place) or a plain Enter goes on — that is the
  skip: the root's `onKeyDown` takes the key before `keyAction`, but never from a control that owns Enter („Pause“
  pauses, the button goes on by its own click), and on the brief's player a plain Enter is swallowed; no listener; the
  button holds the focus. It is no item: the reducer, the queue, the progress and the criterion never see it;
  `src/hooks/useConceptRunde.ts` (`intro`, `dismissIntro`) keeps the lectures he went on from for this Runde and
  restarts the answer clock, so the time he watched is never the item's `answerMs`. A Runde that starts two lectures
  with a brief each shows two intros, each once; a reload before his first answer shows it again. Suite
  `conceptrundeintro`.
- **Picture tap** (decision (b)): an item's `imageCheck` asks „Aus einem Bild gelesen — stimmt das
  mit Folie {p}?“ (`src/components/concepts/ConceptImageTap.tsx › ConceptImageTap`, once per fact in a Runde) while
  `RundeControls.confirmImage` is set: under engine `team` it posts `image_ok` / `image_wrong` to the tracking route
  through `src/hooks/useConceptLibrary.ts › track` (`docs/concepts-desk.md › "Bibliothek"`); null under `ladder`.
