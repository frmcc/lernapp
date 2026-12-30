# Konzept-Lernen — desk, library, exam screens (engine `team`)

What he sees under the team engine besides the Runde: the day view with its tap lines, exam strip and budget (P10,
P13), the library of modules, lectures, typed cards and facts (P13), and the exam layer's screens — profile, exam panel,
a Probeklausur's forecast, sitting and result, calibration (P13; their server is P12's). The Runde: `docs/concepts-runde.md`; exams and mocks on the
server: `docs/concepts-exam.md`; queue, runs and Nachbauen: `docs/concepts-team.md`; hub: `docs/concepts.md`.

## Tagesansicht

The desk under engine `team` (P10; book §6.6, §6.9).
`src/lib/concepts/concept-queries.ts › fetchConceptDeck` reads the account's engine
(`src/lib/access/access.ts › accessForUser`, unless the caller passes it, as
`src/app/api/concepts/deck/route.ts` does): `"ladder"` answers today's deck unchanged; `"team"` runs
none of the ladder's heals or queries and answers the day view
(`src/lib/concepts/concept-plan-queries.ts › fetchDayPlan`) as `ConceptDeckData.day` with `engine`
`"team"` and the ladder fields empty. [2026-12-01] `src/app/page.tsx` begins that read last — after its own reads: the
client runs one query at a time, a read begun beside the plan queues behind it — and no longer waits for it: the
page goes out with its shell, the deck follows in the same response as a promise prop, and
`src/hooks/useConceptDesk.ts › useConceptDesk` takes it as it lands (`laterConceptDeck`; „Einen Moment…“ until then, in
the frame of the engine the server names, `conceptEngine`; one that failed is fetched at once, one that never lands — a
response cut short, which the browser does not report — after `src/hooks/useConceptDesk.ts › LATER_DECK_WAIT_MS`). The
deck is the one place his day is planned for a visit: the library's summary and the profiles read carry no exam rows of
their own (below). Why, and what was measured: `docs/decisions.md` 2026-12-01.

- **The desk:** `src/components/concepts/ConceptDesk.tsx › ConceptDesk` branches on the bundle's
  `engine` (`src/hooks/useConceptDesk.ts › useConceptDesk`: `"team"` only with the grant; the team
  hooks are always called and stay inert otherwise). The header gives the minutes and the Runden
  left, a day off by its reason, or „Für heute geschafft“ once every Runde is done; then
  `src/components/concepts/ConceptDayPlan.tsx › ConceptDayPlan`: the minutes meter, the Runden ([owner, 2026-10-24] one card per
  module, `src/components/concepts/ConceptDayRunden.tsx › rundenByModule`, in the order of its first Runde; with two or more,
  its name, lectures and shared chips once, then „Runde 1…n“ (started ones in start order, `RundeSummary.started`, then planned); one
  primary action: the active one, else the first planned; counts `› countsText` „{q} Karten · {d} Tiefenfragen · {v}
  Verknüpfungsfragen · {s} Aufzählungen · {p} Rechenaufgaben · {r} Nachfassen“ (EN „… {v} connection items …“) —
  Appendix A's row (calculations VIS14-1: a procedure unit's every slot, relearn too; integration items VIS15-1),
  `concept-plan-queries.ts › dayView`), „Neue Ergebnisse“ (the day's unseen deep
  results through the Runde's views, the opened one kept), „{n} Bewertungen in Arbeit“, „{k} nicht
  bewertet — erneut bewerten“ (regrades `ungradedIds`), „Im Bau“, „Heute nach Modul“ (a fold);
  what found no place today is not listed: with no Runde at all the empty state reads „Für heute ist nichts geplant“; `lectureCount` tells „Noch keine Vorlesung“ from „Heute ist nichts fällig“.
  During a Runde it shows `ConceptRunde` and, from xl, its rail; else its own rail
  (`src/components/concepts/ConceptDeskRail.tsx › TeamDeskRail`, „Rail“ below); v1's due lectures, folded here until
  2026-11-29, left with v1.
- **The day view's lists** (`src/lib/concepts/concept-plan-queries.ts › dayView`): `pendingIds`, his
  practice answers waiting for a grade (a chain step waiting for its chain's last step, pending
  without a grade task, excepted, as in `pendingGrades`) or for an appeal's ruling, newest first, at
  most `POLL_IDS_MAX`; `ungradedIds` / `ungradedCount` each answer once, a chain's steps once per
  Runde (`src/lib/concepts/concept-runde-queue.ts › ungradedAnswers`); `lectureCount` (his lane-`team`
  lectures); `building`.
- **„Im Bau“:** `src/lib/concepts/concept-team-runs.ts › buildingLectureIds`, his lane-`team`
  lectures in `building`, `facts` or `importing`, or whose build, upload or import run is still open
  (the deep stage runs on after the link settled the lecture) or was stopped and is the newest
  („gestoppt“ with „Fortsetzen“, book §4.7), oldest first, each as
  `src/lib/concepts/concept-team-view.ts › lectureBuildView`. The day shows at most three
  `src/components/concepts/ConceptQueueBadge.tsx › ConceptQueueBadge`s, then „+{k} weitere in der
  Bibliothek“: the progress line, six stage dots, „Stoppen“ / „Fortsetzen“ / „Nochmal bauen“ (no
  delete: the library row's, P13; „Stoppen“ arms first — „Stoppen?“ with its cost, a second press
  within `ARM_CONFIRM_MS` sends, `src/lib/concepts/runde-sync.ts › stopArms`), and „Was du lernst“
  once the queue brings `studied`
  (`src/lib/concepts/concept-team-studied.ts › studiedViews`: per topic the studied T1/T2 facts, units
  and lists, the Reader-T1 units without a studied fact, the memory rows per tier).
- **Queue:** the desk's queue read and controls: `docs/concepts-team-queue.md › "The desk's queue"`.
- **Polls** (constants in `src/lib/concepts/study-views.ts`): the deck every `POLL_DAY_MS` while a
  build moves or a grade is out; the day's `pendingIds` every `POLL_RESULTS_MS` („Runde“, Polls);
  the queue every `POLL_QUEUE_MS`, `POLL_QUEUE_IDLE_MS` after `POLL_QUEUE_IDLE_AFTER_MS` unchanged.
- **Exam days:** `src/lib/concepts/concept-plan-queries.ts › examRows` scales
  `concept-rounds.ts › projectModuleRecall` by his calibration (`› calibrationFactor` over his graded
  spaced practice reviews of the module that kept a predicted recall; single choice apart); in the
  run-up the strip row (else the details) shows „{module} am Prüfungstag: {pct} % Kernfakten (Ziel {t} %)“,
  „Schätzung“ until enough reviews count (`ExamReadinessRow.projection.estimate`); without T1 facts,
  sets or procedures it projects the Kern cores („… Kernkonzepte …“, an adopted ladder module),
  without those either nothing (`projection.units`: an empty class reads 1). Chronic debt names
  T1 and T2 („{n} T1-Fakten aus VL {k} nur noch vor der Klausur“), and the footer calls a demotion of
  the last 7 days the planned valve.
- **Tap lines** (P13; book §6.6 item 5, D72): `src/lib/concepts/concept-library-taps.ts › dayTaps` fills
  `ConceptDayView.taps` — while `CONCEPT_POLICY.pictureTaps.on` (off since 2026-11-01: he trusts the model) figure
  facts waiting for his „Stimmt“ (`› figureTapViews`) and picture facts he answered unconfirmed (`› imageTapViews`:
  `anchorKind` "image", text ""), per lane-`team` lecture the Kern built yesterday (`› kernTapViews`: rev-1 "build"
  revisions on study day today − 1, names in handle order) and the number conflicts with two or more sides
  (`› conflictTapViews`); nothing of a unit still being built; `merges` (P15): `docs/concepts-graph.md`.
  `src/components/concepts/ConceptDayTaps.tsx › ConceptDayTaps` shows one line per kind, each hidden while empty: the
  figure and picture lines, „Kern gestern: A, B, C — tippen zum Tauschen“, „Zwei Folien widersprechen sich: {subject} —
  welche Angabe gilt?“ with each side (page, verbatim anchor) as a button. A tap goes through `src/hooks/useConceptDesk.ts › onTap` and
  `src/lib/concepts/library-sync.ts › tapRoute`: a figure or picture line opens its lecture's „Abbildungen“, a Kern line
  its „Konzepte“, a conflict line its „Überblick“ (in its module's „Vorlesungen“, on the library tab); a conflict side
  goes out as the tracking action `conflict_keep` („Bibliothek“) — one side at a time: the others send nothing until
  the answer is in.
- **„Nächste Klausuren“** (`src/components/concepts/ConceptExamStrip.tsx › ConceptExamStrip`): per upcoming exam its
  module (`src/lib/concepts/concept-labels.ts › moduleTag`), Teil and day, at the right the days left as a large
  figure („13 Tage“, „morgen“, „heute“), „Prognose {pct} %“ from
  `› FORECAST_MIN_REVIEWS` reviews (said once), „Profil fehlt“ or its mock („Probeklausur
  {dd.mm.}“, a proposal „Probeklausur-Vorschlag {dd.mm.} — übernehmen?“, on its day „Probeklausur starten“; a mock whose
  day passed reads „geplant für {dd.mm.}“ and still starts through the row's ids; an open sitting „Probeklausur
  fortsetzen“), the phase chip; E−21…E−1 the exam-day line, „{n} Klausur-Wiederholungen nicht geschafft“
  (P12's `sweepsMissed`). The next two, near ones, live mocks show; others fold („{n} weitere
  Klausuren“). A row opens „Prüfung & Profil“ (`src/hooks/useConceptDesk.ts › openModule`).
- **Proposal and budget:** the day's first proposal he did not set aside this session reads „Vorschlag: ab {date} +{m}
  Min an Lerntagen“ with its projection; „Anpassen“ opens the editor with every study day raised
  (`library-sync.ts › raisedWeekdays`) and never saves, „Nicht jetzt“ hides it (one-tap proposals stay void, P3d).
  „Lernzeit“ (`src/components/concepts/ConceptBudget.tsx › ConceptBudget`, beside his desk switches; drafts in
  `src/hooks/useConceptBudget.ts › useConceptBudget`): two steppers, „Montag bis Samstag“ (all six
  at once) and „Sonntag“, each day of its own behind „Einzelne Tage anders einstellen“, in `› BUDGET_STEP_MIN`-minute steps up to
  `CONCEPT_POLICY.calendar.maxDayMinutes` (0 = „frei“); on a day off (a holiday) „Heute doch lernen“ gives it back —
  „Heute frei nehmen“ is gone [owner, 2026-11-03], today's study earns tomorrow's TV time (`src/lib/concepts/tv-status.ts`), and
  the route refuses `offToday: true`; a break or the exam period
  that plans another number for today is named in one sentence (`› todayNote`); no table, no periods, no Kern cap (the route still
  takes `kernCap`). „Speichern“ posts
  `/api/concepts/budget` („Lernzeit gespeichert.“). A stepper at its bound and the buttons while a request is out are
  `aria-disabled`, never `disabled`: a focused button that turned disabled would drop the focus to the body, where Enter
  starts a review.
- **Überblick zuerst — removed** [owner, 2026-11-29, the day it was built]. A switch that showed, in a module's card on
  Heute (and for a few hours inside the Runde), the stored overview of each lecture whose first questions the day's Runden
  hold: its line of argument, else its summary, and its Kern names. He found the text „good for the backend but not for
  visible“ and had it removed: no switch, no block, no day-view field. Do not rebuild it. The overview is the brief
  director's input (`docs/concepts-brief.md`), and a new lecture's intro inside a Runde is its short NotebookLM brief alone
  (`docs/concepts-runde.md › "On screen"`). `AppConfig.conceptOverviewFirst` stays in the schema, unread (a column prod
  has is never dropped); the route's body refuses its old name. Suite `conceptoverview` guards that it stays out.
- **Kurzstart** [owner, 2026-11-29: „Yes, build it“ — starting is the costly part] — the day's first Runde as a short
  one. The desk's own switch (`ConceptDayOverview.tsx › ShortStartSwitch`, the hook's `shortStart`; on a phone it
  wraps under the budget) posts `{name: "shortStart", on}` to POST /api/concepts/desk-switch (`AppConfig.conceptShortStart`,
  off by default). It is read once per plan (`src/lib/concepts/concept-desk-switches.ts › readDeskSwitches` in
  `src/lib/concepts/concept-plan-queries.ts › fetchDayPlan`; an unmigrated database reads every switch as off), so the
  desk, a Runde's start, the widget and the summary's next Runde see one split
  (`docs/concepts-schedule.md › "Runden, Prognose, Bedarf"`). While on the day view carries `shortStart`; the Runde's row
  says what it holds („5 Karten · ≈ 5 Min“ for five new facts), nothing else marks it. The plan's planned and dropped items are byte-equal
  on and off. Not measured: whether a short first Runde makes him start more often — it lowers the cost of starting and
  reminds of nothing. Suite `conceptshortstart`.
- **A Probeklausur on the desk** (`src/hooks/useConceptMock.ts › useConceptMock`): `ConceptDesk` shows
  `src/components/concepts/ConceptMock.tsx › ConceptMockPredict` while the Runde is in `predict` and
  `› ConceptMockResult` once it is `submitted`, each in the Runde's place with the desk rail beside it; a sitting (mode
  „mock“: answering, checking, the confirm) is `ConceptRunde` with the desk's sheet and the mock's
  frame, its xl rail's rows jumping to their items („Profil und Prüfung“).
- **Rail:** `ConceptDeskRail.tsx › TeamDeskRail` holds today's reading and `src/components/concepts/ConceptCalibration.tsx ›
  ConceptCalibrationMini` („Bei „sicher“ {pct} % richtig · 7 Tage“ over `ConceptDayView.calibration7d`; nothing while
  the server sends null, below its minimum); with neither card the column collapses (`empty:hidden`). [owner, 2026-11-26]
  No „Material hinzufügen“ card (upload is the sidebar's „Material hochladen“) and no 30-day pass rate; the ladder desk
  keeps both in `› DeskRail`, byte-pinned (`tests/test-concept-ui-hooks-2.ts` §9).

## Bibliothek

The library tab under engine `team` (P13; book §6.7, D72). `src/components/concepts/ConceptLibrary.tsx › ConceptLibrary`
renders the ladder's library byte for byte under `ladder` (its `de` = `language === "german"` kept); under `team` — the
summary is the team's, or none is read yet while the desk is (its builds known) — `› TeamLibrary`: the header's subline
„Vorlesungen, Karten und Fakten — mit Folienbeleg und deinem Stand.“ ([2026-10-20] „Zusammenhänge“ off: `docs/concepts-graph.md`), no kicker, „Klassische Bibliothek“ a quiet
link, the reading panel one folded line, „Lädt…“, „Noch nichts hier“, then per semester one
`src/components/concepts/ConceptModuleCard.tsx › ConceptModuleCard` (a lone semester's rule hides where the sidebar names it). State: `src/hooks/useConceptLibrary.ts ›
useConceptLibrary`, bundled with the queue's and the mock's controls (`src/hooks/useConceptDesk.ts ›
ConceptLibraryBundle`); `› syncDesk` hands it the desk's engine and live builds (a finished build re-reads the summary,
a moved `commitRev` the open detail).

- **Summary:** GET `src/app/api/concepts/library/route.ts` → `src/lib/concepts/concept-library-queries.ts ›
  fetchLibrarySummary` (reads only: no sweep, no heal; under `ladder` today's answer byte for byte): modules per
  (semester, subject) with the profile state, open merge proposals, `dormant`,
  the Teil I predecessor, `backfillable` (uploads a Nachbauen would start, `concept-backfill.ts › startBackfill`'s rules)
  and the catch-up plan; lectures newest first in his order with counts (Kern, concepts, teachable facts, lists, open figures),
  `generation`, the build and `rebuildError`. [2026-12-01] No day plan: a module's exam rows (`exams`, sent empty) are
  the day view's, put on the cards from the deck the desk holds (`src/lib/concepts/library-sync.ts › withDayExams`) —
  the summary planned his whole day a second time for them (measured on 100 lectures: 197 queries and 13.6 MB read,
  26 and 1.6 MB without), and so did the profiles read (`ProfilesData.readiness`, empty since).
- **Module card:** chips („Teil I“, „Klausur in {d} T.“, „ruht“), the Teil II line, the missing-profile banner (said
  once) with „Profil ausfüllen“ (opens „Prüfung & Profil“ with a new profile's form, `ConceptProfileForm.tsx ›
  newProfileDraft`), „Alle nachbauen ({n})“ (POST `/api/concepts/backfill` `{semester, subjectMain}`: this card's own
  uploads, never another semester's or subject's of the same code) with „Nachhol-Plan: fertig bis {date}“, the
  sections „Prüfung & Profil“ (the profiles read as it opens) and „Vorlesungen“ (open by default,
  `library-sync.ts › sectionOpen`). Folded on arrival (`useLibraryFold.ts`); a day tap or the exam strip unfolds and
  focuses its module (`› focusedModuleKey`) for that visit, scrolled into view; leaving folds all, drops focus.
- **Übungsblatt** [P14]: a card with `procedures` > 0 shows „Übungsblatt hinzufügen“ — `docs/concepts-sheet.md`.
- **Lecture row** (`ConceptLectureRow.tsx › ConceptTeamLectureRow`): „VL {n} {title}“ (his order: `useLectureOrder.ts`), counts,
  the build badge (the desk's live builds win over the summary's), „Original-PDF öffnen“, the armed delete (a mouse: on
  hover/focus); a ladder lecture without a build a quiet „Fakten fehlen — nachbauen“ (one tap rebuilds its whole upload) where a Nachbauen would start
  it (`ConceptLectureSummary.rebuildable`), else „Fakten fehlen — ohne gespeichertes Original nicht nachbaubar.“; a
  Nachbauen that started nothing says so; a failed one shows `rebuildError.text`, with „Nochmal bauen“ (the queue's retry) only where another try can help. Opening it reads the
  detail once.
- **Detail:** GET `src/app/api/concepts/lectures/[id]/route.ts` (beside DELETE; 404 `{error:"lecture"}` for a foreign
  or deleted one) → `src/lib/concepts/concept-lecture-detail.ts › fetchLectureDetail`, on screen
  `ConceptLectureDetail.tsx › ConceptLectureDetail`: „Überblick“ (after the Kern line „Lernziele
  des Dozenten“ — the slides' own objectives verbatim with page chips and the concepts that serve each, an objective none
  serves „Dazu fand das Team keinen Stoff auf diesen Folien.“, the check questions folded, never an answer:
  `docs/concepts-team-upload.md › "Lernziele"` —; the line of argument with page
  chips `?source=…#page=`, „Klausurhinweise“, coverage „{v} Fakten geprüft · {d} verworfen · {t} Seiten ohne Text“, „Was
  du lernst“ — `src/lib/concepts/concept-team-studied.ts › studiedViews` of its build run, an import run's lectures by
  `buildRunId` —, the Kern line, the upload's conflicts, a lone side too), „Konzepte“ (Kern first:
  `src/components/concepts/ConceptCardView.tsx › ConceptCardView` — KIND, facets in `KIND_FACETS` order with page
  chips, partners, history, memory, the depth dial `ConceptLevelStepper.tsx › ConceptDepthDial`, the taps), „Fakten“
  (`src/components/concepts/ConceptFactList.tsx › ConceptFactList`: tier chip, memory dot, source line, „aus Bild
  gelesen“, mute taps, lists as numbered members), „Abbildungen“ (figure facts and unconfirmed picture facts, „Stimmt“ /
  „Stimmt nicht“). A unit still being built shows no facets, facts or lists; never an item's text or key.
- **Memory dots, the veil:** `› memoryStateView` — no row, muted or sweep-only → „ruht“; „neu“; „lernt“; relearn or
  a miss last → „zuletzt falsch“; review → „sitzt“ at its class's target, else „lernt“ (`concept-labels.ts ›
  MEMORY_STATE_LABEL`); a list member without its own row shows its list's, the Kern's sole core fact the core's.
  `› dueOn`: an unmuted row due by today's study day veils the concept's facets (`ConceptCardView.tsx ›
  ConceptVeilNote`: „Heute fällig — erst abrufen, dann nachsehen.“ + „Trotzdem zeigen“, client-only, for the session).
- **Taps:** POST `src/app/api/concepts/tracking/route.ts` (`TrackingRequest`, a pair of another shape 400) →
  `src/lib/concepts/concept-tracking.ts › applyTracking` → `{ok:true}` or `{ok:true, capBlocked}`; refusals 404
  „not_found“, 400 „not_image“, 409 „state“ | „busy“; it kicks („tap“) only after a write. Per request: ownership → a
  unit still being built 409 „state“ (a fix commit would preempt its build commit) → the Kern cap → the writes. Each
  write writes only what differs and the row steps run on every tap, so the same tap again writes nothing — or finishes
  a cut one (a Kern or figure revision the latest card does not show yet, `› finishTap`; the rows; a core row). The rows
  and flags: `src/lib/concepts/concept-tracking-rows.ts` (one CAS per row, ≤ 2 re-reads, then „busy“; never a
  `$transaction`; a sweep-only row keeps its `updatedAt`, `› withSweepTimes`). No tap moves a date (both of every row
  stay; a new unit's row is introduced as a card commit introduces it), and none writes a lane-`ladder` concept's ladder
  columns — tracking, Stufe, both dates, exam columns, ride scores, `version`: a flip back resumes from them (book §3.2,
  D5). Muted or not: `› conceptMuted` — a team concept when its taught facts all are (none: its core row), a ladder one
  when none of its taught facts is live and — a Kern — its core row is muted or — not Kern — it has a taught fact (one
  without any is not muted; its tracking columns never count).
  - **Mute** (`› muteUnits`): a fact's row, then its flag; a set's; a concept: every fact its card lists (a figure,
    picture or conflict side that turns teachable later stays muted with it), every non-dropped list, its procedure rows
    and — lane `ladder` — its core row (unmute: all of them, the core while Kern; a tracked ladder concept is adopted
    first); then `src/lib/concepts/concept-fact-store.ts › syncUnitRows` (a list the tap broke or re-formed gets its
    rows) and, lane `team`, the Kern core rule (`› coreRule`): the core row is live while the unit is Kern and
    `concept-row-reconcile.ts › kernCoreReady` over its unmuted teachable facts, and its sole core fact's own row is
    muted meanwhile. The Kern readers count an adopted core whose row he muted nowhere
    (`src/lib/concepts/concept-plan-load.ts › PlanKern.off`).
  - **Kern** („Einplanen“ / „Aus dem Kern nehmen“): within `concept-policy.ts › kernCapOf` over his next 7 days'
    budget, counted per upload (D73); at the cap `capBlocked` and nothing written („Schon {k} Kernkonzepte in dieser
    Vorlesung — nimm erst eins heraus.“); else `kern` + `kernLocked`, `commitCardRevision` „kern_plan“ / „kern_unplan“,
    the core rule. A lane-`ladder` concept stays outside the cap, without a card revision: adopted, a CAS on its two Kern
    flags and its core row (a plan brings the core back first, an unplan takes the Kern first, so a cut tap never looks
    muted); tracked, not adopted: `concept-adopt.ts › adoptLegacyConcepts` first; untracked: a plan joins the depth dial
    on the team side (`› adoptOnPlan`: Kern, its dial KIND, the module code, `dialsAdoptedAt`, a core row as a new unit
    on its intake day). A muted concept refuses both.
  - **Figures** (`› confirmFigureFact`; off: the night's `› trustFigureFacts`): „Stimmt“ verifies a `figure_pending`
    fact by him and introduces it; „Stimmt nicht“ retires it and its items (`concept-image-facts.ts › retireImageFact` „figure_wrong“). **Pictures**
    (`image_ok` / `image_wrong`): `› applyImageTracking` — also the Runde's first-use tap
    (`src/components/concepts/ConceptImageTap.tsx › ConceptImageTap`, once per fact in a Runde, `› imageTapFor`); after
    a „Stimmt nicht“ there the Runde is read anew (`src/hooks/useConceptDesk.ts › useConceptDesk`), so he moves past the
    items it retired. **Conflicts** (`› keepConflictFact`): the side is claimed first (verified with „conflict_kept“
    and the tap's instant, its entries kept); each direct partner is judged inside its own CAS on the fresh row — a
    conflicted one, or a claim behind this one, retires („conflict_lost“); a claim ahead (a later tap; on the same
    instant the smaller id) wins and this call answers 409 „busy“; a settled side is never undone (this side retires
    instead) —; then its card is revised and it settles by him. However two taps interleave, exactly one side ends kept.
    An unsettled claim stays an open side on the day view and in the library
    (`src/lib/concepts/concept-fact-conflicts.ts › claimedSide`): the same tap again finishes a cut one, a tap on the
    other side decides against it (his last choice). A chain's far side stays.
  - **On screen:** shown at once (`library-sync.ts › trackedDetail`, `› shownDetails`: a refused tap leaves the list,
    so its rollback never undoes another); no reply or a 5xx „Nicht gespeichert — nochmal versuchen“, a refusal re-reads
    the detail and the deck quietly (a conflict another tap decided leaves the day's line); the summary is read anew only
    when counts change (`› countsChange`), the deck after every tap. A figure or picture he answered stays in
    „Abbildungen“ for the session with „Bestätigt“ / „Verworfen“ (`› answeredFigure`, `› withAnswered`), so the segment of
    its last open item never vanishes under him. **Focus** (P13 visual check): when a render takes away the control that
    held the focus — or the one just pressed, where a press does not focus its button — the focus goes to the first home
    in the detail that takes it (`› detailFocusHomes` over the markup's `data-tap` keys), so he keeps his place — on the
    page body his next Tab would start at the top of the page, a screen reader at its start: the answer's outcome line,
    and once a failed answer is taken back the very button he pressed; a refused „Einplanen“'s cap line, else the Kern
    or mute toggle that now says the outcome; the heading „Trotzdem zeigen“ revealed; else the open segment's tab —
    where a conflict's choice leaves it, its box going with the tap (a failed choice brings the box back, the focus
    stays on the tab) —; last the lecture row's title. A focus he moved out of the detail stays where he put it.
- **Run errors (SEC-03):** a stored `ConceptRun.error` reaches no client: the library's `rebuildError`, the team-runs
  view and the upload stream read it through `src/lib/concepts/concept-team-policy.ts › taskErrorText` — a team task
  error, the needs-PDF text or a refusal in his language (`src/lib/concepts/concept-error-text.ts › runErrorText`),
  anything else `› RUN_ERROR_GENERIC`.

## Profil und Prüfung

The exam layer's screens (P13; book §6.5, §6.8; the server: `docs/concepts-exam.md`). State:
`src/hooks/useConceptProfiles.ts › useConceptProfiles` (GET/POST `/api/concepts/profiles`, exam dates through POST
`/api/exams` itself, D50; a refusal in its own words, `library-sync.ts › profileRefusalText`) and
`src/hooks/useConceptMock.ts › useConceptMock` (POST `/api/concepts/mock`, the Runde's `submit`; `› mockRefusalText`).

- **Exam panel** („Prüfung & Profil“, `src/components/concepts/ConceptExamPanel.tsx › ConceptExamPanel`): his exam
  dates through `src/components/reviews/ModuleExams.tsx › ModuleExams` (one path, both recomputes server-side; with
  `stack`, here and in the profile form only: below sm a date's title takes its own line above its unbroken date and
  countdown, the add/edit form's label field its own above the date and both buttons — v1's library keeps its one-line
  pill and form); per
  upcoming exam its head („{Wochentag}, {dd.mm.yyyy} · in {d} Tagen“), the timeline (E−21 Klausurformat, the mock,
  E−10 bis E−2 Auffrischfenster, E−7 keine neuen Tiefen, E, „danach · ruht“ at 75 %, 85 % before a successor; today
  marked; each step its name over its date, never „E−…“; vertical on a phone), the forecast with „Schätzung“, coverage, refreshes that found no day, the mock card
  („geplant für …“, „Vorschlag: … — Übernehmen · Tag wählen“, „Jetzt schon starten“ with the
  early-start note, on its day „Probeklausur starten“, „Probeklausur fortsetzen“, a graded one's result, a grading one's
  „Ergebnis ansehen“; no start, accept or move on the exam day), „Altklausur auf Papier eintragen“
  (`ConceptCalibration.tsx › ConceptPaperMockForm`), the resting module with „Nachprüfung eintragen“, Teil I kept for
  Teil II; then „Modulprofil“ and the calibration.
- **Profile** (`src/components/concepts/ConceptProfileForm.tsx › ConceptProfileForm`, one per Teil,
  `› ConceptProfileList`; book §6.8, O16, O23, D37): the fields of book §6.8 with the nine 5 %-steppers and „Summe {s} % —
  noch {r} % offen“, „Format noch unbekannt“ with the default's sentence, a derived „S:“ code as an empty field;
  „Speichern“ / „Profil bestätigen“ → „Profil gespeichert — Übungsformat ab {dd.mm.} angepasst.“; Escape closes an open
  form, its draft kept.
- **Forecast** (`ConceptMock.tsx › ConceptMockPredict`): „Bevor du startest: Wie viel Prozent der Punkte erwartest
  du?“, 0–100 in steps of 5 with no default, „Los geht's“ only once he chose; before the planned day „früher als geplant
  — die Prognose ist weniger aussagekräftig“; „Zurück“ (and Escape) is the Runde's pause.
- **Sitting** (`src/components/concepts/ConceptMockSitting.tsx › ConceptMockSitting`, `› ConceptMockConfirm`): the
  soft timer „{mm}:{ss} übrig“ from `endsAt` against the server's clock (`library-sync.ts › mockRemainingMs`), at zero
  „Zeit um — abgeben?“ — it never submits by itself (`concept-mock-submit.ts › settleMocks` closes one left open);
  „Übersicht“ jumps; answers are saved sealed, a written one by „Antwort speichern“ without a confidence; two
  „Abgeben“ (the row's and the bar's) ask „{n} unbeantwortet — trotzdem abgeben?“ first — after saving the item on screen
  when it holds an answer not yet saved, exactly as „Speichern“ / Enter would (`runde-state.ts › shownAnswer`; never an
  unchanged one again — after a reload a chain answered in the sitting counts as saved as its restored text stands, so
  its step-1 text never goes out as step 2's answer (a step typed there before the reload goes in by „Speichern“, open
  till then); a restored written answer is sent once more, it may be an edit (the latest counts; OPEN: a scribble saved with
  it is not restored, so that answer goes without it, P14 final review FINAL-06); a failed save keeps the
  sitting with the save's own refusal and submits nothing; VIS14-2, VISREV-01, recheck RC-04,
  `src/hooks/useConceptMock.ts › useConceptMock`); Escape never leaves it. The
  header's „Pause“ does (book §6.4: the Runde's pause, the server keeps the sitting): its timer runs on, and „Probeklausur
  fortsetzen“ (exam strip, exam panel) brings it back.
- **Result** (`› ConceptMockResult`): „Ergebnis {p} %“ („vorläufig — {n} Antworten in Bewertung“ while grades are out,
  polled), „Deine Prognose: … · Ergebnis: …“, the gap only once settled (`› forecastGap`: „Punktgenau.“ within 3
  points), per format, „Schwache Stellen — kommen ab morgen in deine Runden“, the written answers, „Zur Übersicht“.
- **Calibration** (`src/components/concepts/ConceptCalibration.tsx › ConceptCalibration`): 7 or 28 days per module —
  sicher, unsicher, geraten against their ideal, quick items „geraten“ vs. not, the verdict („Gut kalibriert“, „Etwas zu
  sicher“, „Unterschätzt dich“, „Noch zu wenige Antworten ({n}) für eine Aussage.“), „Sicher und falsch diese Woche“,
  four weeks of the „sicher“ rate, the forecasts beside their results (app mocks and Altklausuren).

## Begriffe

- **Modulkarte** — one module in the library: its exams, profile, Nachbauen and lectures.
- **Abbildungs-Fakt** — a fact read off a figure (`figure_pending`): taught after his „Stimmt“ (off: the night's).
- **Aus Bild gelesen** — a fact a model read from a picture (`anchorKind` "image"): taught; its first use asks him once (switch on).
- **Zahlenkonflikt** — slides that give different numbers for one subject („Welche Angabe gilt?“): withheld until he
  keeps one side.
- **Fälligkeits-Schleier** — a concept due today veils its card until he recalled it („Trotzdem zeigen“).
- **Gedächtnispunkt** — a fact's or list's memory state as a dot: neu · lernt · sitzt · zuletzt falsch · ruht.
