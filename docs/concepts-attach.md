# Konzept-Lernen — Kontrollfragen, Seminare and a module's seminars (engine `team`)

What a student attaches beside his lectures: the lecturer's Kontrollfragen or a seminar's slides at one team lecture
(owner, 2026-10-27), a seminar uploaded for the whole module (owner, 2026-11-05), and the module's strict switches „Nur
Kontrollfragen“ and „Nur Folien-Hinweise“ (owner, 2026-11-11) with a lecture's own check questions read again (2026-11-17). None of them becomes a lecture,
a concept or a „VL n“; their two Flash passes map the file, and code's focus puts what it asks in front. Moved from
`docs/concepts-team-upload.md` along the size cap; the planner's reading of the focus: `docs/concepts-schedule.md ›
"Focus"`; date writers: `docs/concepts-team.md › "Date writers"`.

## Kontrollfragen und Seminare

Kontrollfragen or seminar slides attached to a finished team upload (owner, 2026-10-27): an attachment, never an upload —
no ConceptLecture, Concept or ConceptSource, no „VL n“, no merge input, not counted by
`src/lib/quiz/concept-team-intake.ts › uploadCapsFor`. Its pages stay on its row (`ConceptAttachment.pages`, server only):
PDF or Word, ≤ 40 pages, ≤ 25 MB, ≤ 4 files an upload (`src/lib/concepts/concept-attach.ts › ATTACH_PAGES_MAX`,
`› ATTACH_FILE_MAX_BYTES`, `› ATTACH_PER_UPLOAD_MAX`).

- **Request** — `src/lib/quiz/concept-team-attach.ts › prepareAttach` (no credits): every refusal before a write, a
  sentence of `src/lib/concepts/concept-attach-view.ts › ATTACH_TEXT` (409 while ANY topic lecture of the upload builds;
  404 a portal file gone, 502 an empty one); the file stays in memory (the intake reads only a file without base64 from its
  path); then `src/lib/concepts/concept-attach-store.ts › createAttachment`: the row, then its run. The cap is a count
  before the insert: two files posted at once can make a fifth (accepted, L8).
- **The run** — kind `attach`, periodKey `attach:<id>:<gen>`, TWO tasks, its passes (owner B1; `concept-attach.ts ›
  attachStart`: `attach:map`, `attach:map:b`, the same input but `pass`; role `attach_reader`, flash, class uploadFirst,
  no deps, no follow-up), cap `src/lib/concepts/concept-team-contract.ts › TEAM_RUN_CAPS` `attach` 4 (a retry or
  reminder each); „Nochmal versuchen“ resumes it once under 6. Never a call per question, concept or page.
- **The call** — `src/lib/quiz/team-attach-io.ts › composeAttach` (pairs concept_attach + concept_grounding): MODULE,
  KIND, TOPICS; the UNITS (U handles: the upload's unmerged concepts, its merged ones' survivors, the unmerged concepts of
  up to 2 later team uploads); the file's pages, then those uploads' slides (D handles, numbered by code), up to
  one command line (`src/lib/quiz/team-prompts.ts › argvBudget`), the file first; pass 2 lists the UNITS in reverse (the prompt unchanged). The reply
  (`› parseAttachReply`): QUESTION with its PART blocks, STATEMENT, EXTRA (seminar only), SUMMARY — a mapping.
- **The check** — `src/lib/team/team-attach-reducer.ts › attachReducer`, per pass: a reply of an older generation or a
  removed file writes nothing. `concept-attach.ts › verifyAttach` drops, never repairs: questions and part labels
  verbatim in the file, handles from the keyMap only, never a slide repeating the question (it holds another of the
  file's questions or < `› ATTACH_REPEAT_REST_CHARS` besides), a solution page ±1 (stored, never shown); a part under
  the kept question printed last before its label (a printed OF agreeing), else its OF's. Practice only by a cue in a
  marker's place (`src/lib/concepts/concept-practice-cues.ts › practiceMark`, as for goals) or its MARKER right below it or
  naming its lead-in's cue; a remark's direction `› remarkWeight` (`› NEG_RE`, `› POS_RE`; a negation or „aber“ never
  raises). Both passes unioned (`concept-attach-union.ts › unionMappings`: two quotes of one printed question one question where the shorter stands once on its page;
  practice and repeating slides read again over the union's questions; `concept-attach-store.ts › recordAttachPass` by compare-and-set on the generation); the focus is
  written once no pass is open (`concept-attach.ts › mappingComplete`; until then the plan takes its foreground only,
  the view says „mapping“); a failed pass leaves the other's mapping, two nothing.
- **The focus** (`src/lib/concepts/concept-focus-plan.ts › focusPlan`, while on, mapped and the upload has a lecture) —
  foreground: the survivors of the units and slide concepts its non-practice questions, parts and `plus` remarks name
  (also in an older lecture or a later upload). Background, only in its target lectures, unmerged, never Kern, never a
  T1 concept (`Concept.tier`, owner B3): a Kontrollfragen file's every other concept while the guard holds (one of their
  concepts is foreground; else the guard line), and what `minus` remarks name. Foreground wins across files; its
  DEPENDS_ON targets (one hop) are never background, nor a concept whose name (≥ 4 letters, word edges after
  `normalizeDe`) stands in a non-practice question or part of an active Kontrollfragen file (B2, the safety net).
- **The rows** (`› focusWrite`, `› focusData`; fact and set rows; `ConceptMemory.focus`, `focusAt` = its last role
  change by the focus): `fg` a spaced row, only marked; `bg` an eligible spaced row (unmuted, a ladder day, not
  learning, not Kern, not a T1 row) made sweep-only as `concept-memory-store.ts › markSweepOnly` does (its window
  fields kept, as there); `up` a born-sweep row (unmuted, no ladder day) lifted, both dates T2's intake day
  (`concept-memory.ts › focusIntakeDay`: by its place among the pass's lifts and adds, before an exam covering the
  lecture no later than its last study day ≤ E − 2, never before tomorrow's); `add` a foreground concept's teachable T3
  card fact without a row (a Kern's sole core fact its core row carries is none), created spaced the same way
  (`concept-fact-store.ts › syncUnitRows`, `focusAdd`). A chronic sweep row is never lifted. Back (off, remove, a wish
  gone): `bg` restored (`concept-dial-schedule.ts › derivedDay`, a nulled ladder through `concept-memory-replay.ts ›
  replayUnit`); unanswered an `up` row returns to its born state, an `add` row is deleted; answered
  (`concept-merge-units.ts › answeredSince`: an attempt since `focusAt` on its fact's merge family, one on another
  member ever, or one still being graded — in doubt, answered) either stays spaced as it is, only its marker cleared,
  no date written (R0: his answers stay; on again it is marked `fg`). A merge that turns a born-sweep survivor spaced
  for a lifted copy hands it `up` (`› standSurvivor`), never turns a chronic one for an unanswered lift. With no study
  between, the rows are byte-identical but `version`, `updatedAt`, `focus`, `focusAt` (and `examId` after a placed
  sweep; an arrived sweep is placed anew from tomorrow, so on E − 11 it is missed).
- **Writer** — `src/lib/concepts/concept-focus-store.ts › applyFocus` (idempotent, then `recomputeUserWindows`) on a
  complete mapping, focus on/off and remove; `› reconcileFocus` in the night after the merges (an orphaned file is deleted). Zero
  calls. `docs/concepts-team.md › "Date writers"`.
- **Readers** — `concept-memory-events.ts › isForegroundRow` (`fg`, `up`, `add`, spaced; by the flag, never the tier):
  Kern's planner band, no chronic demotion (`docs/concepts-schedule.md › "Minutenplaner"`), a window refresh at any R(E),
  a mock's T1; a `bg` row is T3 there and out of readiness (`docs/concepts-exam.md`), sweeps in [E−21, E−11] like
  chronic debt, rests („ruht“) in the library and is no debt in the day view. A spaced T3 row's fact (only the focus makes
  one: an `add` row, also one released answered; keyed on the row, never its marker) is written like a T2 one in the
  night's quick chunks (`concept-rounds.ts › authoringDemand` `focusIds`, `team-night-authoring.ts › quickWorkFor`),
  never a call of its own, its cue booked on that row (`team-item-drafts.ts › factDraft`), never the core.
- **View** — `src/lib/concepts/concept-attach-queries.ts › attachView` (never pages, the raw mapping, a solution page,
  a hash, a run summary or an archive URL): the focus per upload (`lifted`: its foreground concepts with an `up`/`add`
  row), ≤ 2 Kern suggestions named by ≥ 2 questions or parts, per card `othersOn` (another file of the module acts:
  „Fokus dieser Datei aus …“), the sweep days [max(E−20, tomorrow), E−11] of the next exam covering the lecture (a night
  places from E−21 on; from its first study day; no study day left or the exam today: `late`, said so, no capacity line), their capacity and the rows still waiting
  (`placeSweeps`' rule: this exam's, not swept in [E−21, E), no arrived day); actions `concept-attach-store.ts › setAttachFocus`, `› remapAttach` (the old
  mapping acts until the new one lands), `› retryAttach`, `› detachAttach` (a throw leaves the file off; only his next
  „Entfernen“ deletes it). UI `ConceptAttach.tsx` under „Überblick“ (a split upload's `topics` named; a 404: why nothing attaches
  here), cards `ConceptAttachList.tsx`, state `src/hooks/useConceptAttach.ts` (polls on `pollMs`; reloads balance, lecture
  and deck when a mapping ends and a poll later, across remounts; the POST waits `ATTACH_SEND_TIMEOUT_MS`, any refusal but
  the engine's re-reads; the cards' requests queue; a write outranks reads sent before its answer; a portal pick
  preselects the kind until he picks one; remove arms twice); `concept-attach-view.ts › attachRefusalText` words what is
  no sentence.
- **Uni-Portal** — `concept-attach-queries.ts › uniOptionsFor`: the module's PDF and Word files, question lists first,
  then seminars, then exercises, then the rest, each in shelf order, then ≤ 12 (so ≥ 12 lectures cut no seminar). A
  Kontroll-, Lern-, Verständnis- or Wiederholungsfrage(n) title (whole words) is an exercise
  (`src/lib/uni/uni-material-kinds.ts › titleKindOf`): it opens as a file, never in the Hörsaal.
- **Nicht in diesem Bau** — „Kontrollfragen üben“ (its inputs are stored); the deck's own Lernziele as a focus source
  outside „Nur Folien-Hinweise“ (below); un-sweeping chronic rows; a per-concept override, automatic Kern swaps or re-mapping; „SE nn“, „Mit Lösung“;
  more sweep capacity; the owner's Abo measurement of the mapping.

## Nur Kontrollfragen

**Off in this copy** (`src/lib/concepts/concept-policy.ts › CONCEPT_POLICY`, `examCues.on`): the switch is not offered and the route
refuses its body. Kontrollfragen he attaches by hand (above) work as described there.

The module's strict switch (owner, 2026-11-11, Allgemeine Psychologie: „bei der Klausur kommen wirklich nur die
Kontrollfragen … will wirklich nur alles was dafür relevant lernen, der Rest soll wegfallen“). It reverses B3 and the Kern
exception for the modules he switches it on in, nowhere else; off (the default) every plan and row is as above.

- **Switch** — „Nur Kontrollfragen lernen“ below „Nur T1 lernen“ in the module card's „Prüfung & Profil“
  (`src/components/concepts/ConceptModuleCard.tsx`, chip „Nur Kontrollfragen“; `src/hooks/useConceptProfiles.ts`), POST
  `/api/concepts/scope` with `focusOnly`. Stored in the module's entry of `AppConfig.conceptT1Only` beside „Nur T1“
  (`src/lib/concepts/concept-t1-only.ts › setFocusOnly`: `focusOnly`, `focusOnlyAt`; no migration, a map without it
  byte-identical). The route then runs `src/lib/concepts/concept-focus-store.ts › applyFocus` and re-plans the windows.
- **Plan** — `src/lib/concepts/concept-focus-plan.ts › focusPlan` with `FocusInputs.strict`: a Kontrollfragen file's
  background takes its target lectures' Kern and T1 concepts too. Unchanged: the foreground, its DEPENDS_ON targets, a
  concept a question names (B2), the guard (no question hits the lecture: nothing rests), a pass still mapping, a seminar
  (foreground only). A lecture without an active Kontrollfragen file has no background and is planned as always — he
  attaches the file after the lecture, and only then its rest goes.
- **Rows** — `› focusWrite` with `strict`: an eligible T2 row is swept as always (`bg`); every other row of a background
  concept — T1, a Kern's facts and its core, a procedure, a row still learning, a chronic or born sweep-only one — gets
  the marker `rest` and `focusAt`, nothing else (no date, no `sweepOnly`: root rule 4 holds trivially). A `rest` row is
  swept once eligible and woken (marker cleared, `focusAt` stamped) when the wish or the switch goes; the night's
  `› reconcileFocus` marks rows made later and wakes stale ones.
- **Rule** — `src/lib/concepts/concept-t1-only.ts › restsUnderFocusOnly` inside `› restsUnderT1Only`: while the switch is
  on, a `bg` or `rest` row of the module rests for every reader of „Nur T1“ (`docs/concepts-schedule.md › "Nur T1"`): no
  candidate, window, recognition sweep, Teil pull, debt line or exam-row unit, never demoted; a Kern whose core rests is
  no Kern of the exam row (`src/lib/concepts/concept-plan-queries.ts`), and a mock assembled from then on asks none
  (`src/lib/concepts/concept-mock-blueprint.ts`). Read-time: off brings every row back at once, as it stands; a woken row
  counts its chronic overdue days from `focusAt`, a stale marker from the switch (`› t1OnlyShieldSince`).
- **View** — `AttachFocusView.strict`: the section reads „Ruht (n)“ with no exam or capacity line
  (`src/components/concepts/ConceptAttachList.tsx`), the form's Kontrollfragen hint says the strict rule.
- **Risk he accepted** — what the two mapping passes miss rests silently, T1 and Kern included; the card lists every
  resting concept, and „Fokus aus“ or the switch brings them back. Started Runden, retries and existing mocks stay.
- **Tests** — `conceptt1only` part 4 (`tests/test-concept-t1-only-4.ts`).

### Nur Folien-Hinweise

**Off in this copy** (`src/lib/concepts/concept-policy.ts › CONCEPT_POLICY`, `examCues.on`): this switch and „Prüffragen der Folien nachlesen“ are not offered.

The third switch (owner, 2026-11-11: Entwicklungs- und Biopsychologie, Forschungsmethodik, Statistik — „die sind wie die
Kontrollfragen, bloß schon in der Vorlesung“; „vielleicht kann eine KI einfach die Dinge raussuchen“): the lecturer's own
Lernziele and Prüffragen, which the goal reader copies at every upload and the Reader maps to units
(`docs/concepts-team-upload.md › "Lernziele"`), act as each lecture's Kontrollfragen. Zero calls.

- **Switch** — „Nur Lernziele & Prüffragen der Folien lernen“, chip „Nur Folien-Hinweise“, body `goalsOnly`, entry
  field `goalsOnly` (`concept-t1-only.ts › setGoalsOnly`). Either strict switch makes the module strict (`› strictOn`:
  the rule above, an attached file's background taking Kern and T1); only this one reads the slides (`› deckOn`).
- **Signals** — `concept-focus-plan.ts › deckSignalsOf` over `ConceptLecture.goals` of the module's team lectures
  (`concept-focus-store.ts`, read only while on): a check question's units are `asked`, an objective's `stated`; a lecture
  whose goals name no unit has none.
- **Plan** — `› focusPlan`: `asked` survivors are foreground (marked, their T3 card facts lifted or added, as a file's);
  `stated` survivors are kept — never background, no marker, planned as they were (an objective is a scope, not a
  question); every other unmerged concept of the lecture is background while its guard holds (one of its concepts is
  among its own signals' survivors). B2 reads a goal's text and printed answer. A question about an earlier lecture
  reaches that lecture's concept once the night merged the copy. A lecture without signals is planned as always.
- **Night** — `concept-focus-store.ts › reconcileFocus` reaches such a module by the switch alone
  (`concept-t1-only.ts › deckModulesOf`): a lecture uploaded today rests its remainder before tomorrow's first Runde.
- **View** — the lecture's section without any file: `AttachFocusView.deck`, „Im Fokus“, „Durch Lernziele gedeckt“
  (`kept`), „Ruht“; which concept serves which goal: „Lernziele des Dozenten“ in the lecture detail.
- **Goal reader** [2026-11-11] — its prompt takes „Lernkontroll-“, „Reflexions-“, „Vertiefungsfragen“ and „Pub Quiz“ as
  check questions and judges a question by what it asks, not its heading (a question slide whose answer the next slide
  prints, too); only prompts without an answer in the material stay out. Stored goals of older uploads keep what the
  old prompt found.
- **Not yet** — summary slides („Zusammenfassung“) and pages marked as repetition of earlier sessions („Wiederholung“) as
  signals (the goal reader does not copy them); a per-lecture off; an older upload's objectives read again (its check
  questions: below).
- **Risk** — an objective is broad and the Reader's mapping decides what stays; he sees it per goal and per lecture.
- **Tests** — `conceptt1only` part 5 (`tests/test-concept-t1-only-5.ts`).

### Prüffragen der Folien nachlesen

Off in this copy, like the switch above.

For a lecture uploaded before the goal reader took Reflexions- and Lernkontrollfragen, or to read with another model
(owner, 2026-11-17: „we need … so we post improve these uploads“): the upload's own check questions read again and
mapped like an attached Kontrollfragen file — the lecture is not rebuilt, his rows stay.

- **Tap** — „Prüffragen der Folien nachlesen“ in the lecture's „Kontrollfragen & Seminar“ (`src/components/concepts/ConceptAttach.tsx`,
  `src/hooks/useConceptAttach.ts › readDeck`), offered while the upload has no deck row (`AttachView.deckOffered`); POST
  `/api/concepts/attach` with `deck=1`, no file (`src/lib/quiz/concept-team-attach.ts › startDeckAttach`: the lecture's
  refusals as a file's, 409 once read). For the whole module: the same button under the card's switches
  (`src/hooks/useConceptProfiles.ts › readDecks`), POST `/api/concepts/seminar` with `deck=1`
  (`src/lib/quiz/concept-team-seminar.ts › startDeckAttachModule`): one row and run per ready upload, those read
  already or full skipped, the answer `{started, skipped}`.
- **Row and run** — `src/lib/concepts/concept-attach-deck.ts › createDeckAttachment`: a `ConceptAttachment` of kind
  kontrollfragen, `format` "deck", sha256 `deck:<uploadId>`, no page yet; its run (kind attach, the usual cap) starts with
  ONE `goal_reader` task over the upload's stored pages (`concept-goals.ts › planGoalsTask`, `GoalsTaskInput.attach`).
- **Read, then map** — `src/lib/team/team-goals-reducer.ts` verifies as at an upload, then `› deckQuestionsRead`: the
  verified check questions become the row's one page (numbered, verbatim) and the two `attach_reader` passes follow
  (`concept-attach.ts › attachStart`); without a question the row takes an empty mapping of its generation (the guard's
  line) and no pass runs. Three calls a lecture, a retry within the cap — never a call per question.
- **From there** — a Kontrollfragen file like any other: mapping, focus (strict in a strict module), „Fokus aus“,
  „Entfernen“; „Neu zuordnen“ maps the stored page again without reading, „Nochmal versuchen“ revives a failed read. The
  models are his picks for „Lernziel-Leser“ and „Kontrollfragen / Seminar zuordnen“ (`src/lib/team/team-role-picks.ts`).
- **Not read again** — objectives (`ConceptLecture.goals` keeps the upload's).
- **Tests** — `conceptattachdb` part 12 (`tests/test-concept-attach-db-12.ts`).

## Seminare eines Moduls

A seminar of the whole module (owner, 2026-11-05: „in seminars we don't just practice things from a specific lecture …
also give example questions that show how we should know things … not drastically because in seminars we don't go over
everything but it is a good signal on what is important“). Step 1 of 3: the module-wide mapping and its foreground; steps
2 (its example questions to the item authors) and 3 (a depth bump) are not built. One `ConceptAttachment` row of
`scope` "module" (migration 20261105120000_concept_attachment_scope, additive), kind always seminar, `uploadId`
`src/lib/concepts/concept-attach.ts › moduleAttachKey` (the unique index refuses the same seminar twice per module; it
never matches an upload). Every reader branches on `scope`, never on the key.

- **Where** — the upload menu's „Vorlesung | Seminar“ tag under the module (`src/components/upload/UploadSeminar.tsx ›
  UploadKindSwitch`, only with Konzept-Lernen; the module is the menu's preset in the current semester) and the Bibliothek's
  module card, „Seminare“ (`src/components/concepts/ConceptSeminarRow.tsx`, once the module has a team lecture; shut, it
  reads nothing). Both render `src/components/concepts/ConceptAttach.tsx › ConceptModuleSeminars`
  (`src/hooks/useConceptAttach.ts` with `module`; the cards: ConceptAttachList `scope` "module").
- **Request** — `src/lib/quiz/concept-team-seminar.ts › startSeminar` (POST `/api/concepts/seminar`, no credits): 400 the
  form → 409 no team lecture in the module → 409 every one still builds → 409 `› ATTACH_PER_MODULE_MAX` (16) → the file
  half a lecture's file shares (`src/lib/quiz/concept-team-attach.ts › readAttachFile`) → 422 a lecture file of the module
  → 409 the same seminar again. The run: `concept-attach.ts › attachStart`, two `attach_reader` passes, cap 4 — whatever
  the number of lectures (root rule 7).
- **The call** — `src/lib/concepts/concept-attach-module.ts › seminarComposeInput` (by scope: `› attachComposeInputFor`),
  composed by `src/lib/quiz/team-attach-io.ts › composeAttach` with the pair `concept_attach_module` (the role's keys
  `concept_attach{scope}` + concept_grounding): MODULE, KIND, LECTURES (`VL n · <Titel>` per ready team lecture: lane team,
  kind lecture, not building); the UNITS of all of them (`U<n> · <Name> · VL n`; at most `› ATTACH_MODULE_UNITS_MAX` and
  `› ATTACH_MODULE_UNITS_BYTES`, `concept-attach-module.ts › capUnits`: a T3 concept gives way first); the file's pages
  (a page past the command line is left out and warned, as for a lecture's file: 40 full pages fit beside 600 units);
  then, while room is left, ONE index block of slide titles (`D<n> · VL n · S. p · <Titel>`, a run of equal titles once,
  `› fairIndex`: every lecture the same share). Never slide text: a module's slides (150–300 KB) never fit one command
  line. The reply grammar is the lecture file's (`› parseAttachReply`).
- **The check** — `concept-attach-module.ts › seminarVerifyInput` (`› attachVerifyInputFor` in the reducer):
  `concept-attach.ts › verifyAttach` with `scope` "module" keeps every upload of a lecture the call listed (the keyMap's
  `L<n>` entries, never sent; a lecture without a unit too — every concept merged into an older one) in
  `mapping.uploads`, so „Neu zuordnen“ comes only for a lecture ready later; the union and its passes as for a lecture's
  file.
- **The focus** — `src/lib/concepts/concept-focus-plan.ts`: active while on, mapped and the module has a team lecture
  (`FocusInputs.moduleLectures`, read only with a module seminar); foreground only — its items name their units, their
  slides' concepts only without a unit (`› namedBy`: the call saw titles, never text); never a background, its lowering
  remarks neither. Rows, lifts, adds, release and „Nur T1“ as for a lecture's file (each row's own lecture's exam). The night
  (`concept-focus-store.ts › reconcileFocus`) deletes it once its module has no team lecture left.
- **View** — `src/lib/concepts/concept-seminar-queries.ts › seminarView` (GET `/api/concepts/seminar`): the module's ready
  and building lecture counts, the cards (`concept-attach-queries.ts › attachItemsOf`, shared with a lecture's section), the
  foreground with `lifted`, the portal's files seminars first; „Neu zuordnen“ offered when a ready team upload is missing
  from a mapping. Actions: PATCH / DELETE `/api/concepts/seminar/<id>` (`› attachScopeOf`: each [id] route acts only on its
  own scope). A lecture's section never lists a module seminar; its `othersOn` counts it.
- **Not in step 1** — the seminar's example questions as models for the item authors; a depth bump for a concept a
  seminar asks at a higher operator; an automatic re-map; the owner's Abo measurement.
