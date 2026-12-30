# Konzept-Lernen — item authors (engine `team`)

Who writes the items and how code holds the drafts to the facts: IO, drafts, the blind check, the
rejection loop, re-asks, list plumbing, the item preview. Moved from `docs/concepts-items.md` along
the size cap (P10); families, selection and the Runde: `docs/concepts-items.md`; the draft checks:
`docs/concepts-item-checks.md`; grading: `docs/concepts-grading.md`.

## Autorenrollen

IO `src/lib/quiz/team-items-io.ts` (`› quickIO` author_quick, flash; `› closedIO` author_closed,
pro; `› itemCheckIO` item_check, flash, pro on escalation) over `src/lib/quiz/team-items-reads.ts`
and `src/lib/quiz/team-items-parse.ts`; reducers `src/lib/team/team-item-reducers.ts`, drafts
`src/lib/team/team-item-drafts.ts` (closed: `src/lib/team/team-item-closed.ts`), check verdicts and the rejection loop
`src/lib/team/team-item-acceptance.ts`. The model writes wording; code picks forms, key,
ACCEPT, elements, candidates and option letters. The quick input's CORE block is a Kern's core
intake item. A single choice with < 2 candidates or a statement without a basis is never asked.

- **Drafts** `q:<form>:<ref>:<taskId>` and `c:<format>:<factId>:<taskId>` (`› quickDedupe`,
  `› closedDedupe`) are written `verifying`; one the authoring checks reject retires at once.
- **Blind check** `chk:<authorKey>:<mode>[:<lens>]:<n>` (`concept-item-dag.ts › planCheckTasks`):
  a reverse cue goes live only when FITS is exactly the key — every candidate line shows its
  concept's definition, the key's too — and a rejection names what else fits
  (`› judgeCandidates`; P9b: a line `gradeTerm` takes as the key's spelling is the key; on a cue's
  check a hypernym beside the key retires nothing when the grader refuses it); a forward cue's solve CONTEXT holds
  its unit's other facts of its page, dropped over a cap too (`team-items-context.ts › contextFacts`);
  solve fails on any flag or a missed fact (`› judgeSolve`); a single choice
  needs both lenses, the world lens alone against the key adds „Laut Vorlesung:“
  (`› judgeOptions`). The outcome stays on the item (`team-item-reducers.ts › CheckNote`); a night
  check spanning modules reads each item's own module lexicon.
- **Rejection loop** (K-R8, `› planRejections`): a form's first rejection brings ONE re-author
  with the reason (`qa:redo:<origin>` per lecture, `cl:redo:<origin>`); the second marks the form
  unsuitable (`concept-items-store.ts › markUnsuitable`). [P9d, live-run Should 1] The quick redos
  plan once per lecture, after its first chunks and every blind check of them
  (`team-item-loop.ts › familyLoop`); a redo round plans no redo; [P9f, Should 4] once the run's item
  work is done, the redo round included, every unmuted T1/T2 row (a spaced T3 one too, which only the focus makes) no live item serves is named in the
  warnings (`src/lib/concepts/concept-item-rows.ts › rowsWithoutLiveItem`; a set or core item serves the
  facts it asks); [P9h2, call 1] a Kern core the loop does not redo (`deadCores`), or one that died before a card on its
  core facts was live or whose check degraded (swept before the rows are named), is served by such a card at 0 calls,
  and a first-round core redo with none asks A1's forward (`docs/concepts-item-checks.md`, „Core stand-in“); a key-bound or code reason
  (homonym, `key_not_term`, element sense) marks the form unsuitable at once
  (`team-item-acceptance.ts › redoFixes`); [P9h4, SYS-1, call 2] a set-like Kern's set row (its unit a Kern with no core
  fact of its own) whose one redo dies at code gets code's names cue for the redo's blind check, 0 calls: „Nenne die {n}
  {Liste} mit ihren Namen.“ / "Name the {n} {list} by their names." („in der richtigen Reihenfolge“ when ordered, no count
  when the list is incomplete; `team-item-drafts.ts › namesCueDraft`, `› namesCueText`), its own dedupe key `…:names`, the
  redo's KEY_ALTs, a `KERN_CORE` line saying what code wrote or that its cue fails code too (run 9's „4 Arten von Allergien“:
  „Nenne die vier Arten von Allergien mit ihren Namen.“, 4 members); [P9h6, run-12 S2] a list its VALUEs name within a
  numbered frame whose author's cue asks no names gets that cue at draft time, 0 calls, its dedupe key and KEY_ALTs kept, a
  `CUE <key> set:` warning naming it (`src/lib/team/team-item-set-draft.ts › framedNamesCue`, `› asksNames`; the author's cue
  stays when the title names a member or code's cue fails code): run 12's L21 „Nenne die vier Arten von Allergien.“ graded
  the slide's „Typ I–IV“ 0 of 4 — [P9h6 review COR-2] never again on a redo whose retired cue was that names cue: the
  author's rephrasing stays and `namesCueDraft` writes none (`team-item-set-draft.ts › retiredSet`, `› sameCue`); [P9h5, SYS10-15] a title that is no plural noun phrase
  is quoted after „Schritte von“ (ordered) or „Elemente von“ (`src/lib/concepts/concept-head-names.ts › pluralTitle`), and a
  title naming one of its members gets no cue, only the `KERN_CORE` line (`› titleNamesMember`: run 10's „Unabhängige und
  abhängige Variable“); [P9h5 part B, X11] plain only for a counted title or a head with an unambiguous plural ending (a closed
  list, `› pluralTitle`'s `counted`; a plain title drops its plural article), an adjective with its noun, a sentence or a
  singular-shaped noun quoted („Nenne die zwei Elemente von „deskriptive Kennwerte“ mit ihren Namen.“; run 11's 9 titles, run
  10's two), English as before, and `src/lib/concepts/concept-item-cues.ts › answerLeaks` exempts no title word naming a
  member's word — [P9h5 review, COR-2] a word every member holds is the list's class, no name („Nenne die vier Blutgruppen …“); [FID-8]
  a title names a member only with its label or number too („4 Blutgruppen“ names no „Blutgruppe A“); [COR-5] an article before the
  count goes with it (`team-item-set-draft.ts › listTitleOf`: „Die drei Hauptgütekriterien“); the count is the recall's (below); a cue written in a form nobody asked brings no `:r1`. A
  draft a re-author already carries (quick or closed, `› unplanned`) is never planned again, and a
  later wave of the lecture (a chunk the settle adds) gets its own key, `<origin>:w<n>`
  (`› waveOrigin`, review P9D-COR-4).
- **Re-asks:** no IO `narrow`; the reducers decide the `:r1` from the saved keyMap
  (`team-items-parse.ts › reaskTask`: answered = a draft came from the key). A flash call that
  finally fails re-runs once on pro (`› proRerunTask`: `<key>:pro`, a failed `:r1` as
  `<base>:pro:r1`; [P9f] under `src/lib/team/team-models.ts › TEAM_ALL_FLASH` the pro tier runs the
  team's flash too); a failed pro call leaves its drafts `verifying`, never served. [owner, 2026-10-19] A first-question
  chunk holds ≤ 6 facts (`src/lib/concepts/concept-item-dag.ts › QUICK_FACTS_PER_CALL`, was 30: ≈ 7–8k thinking tokens
  a fact, a topic's 13 facts timed out six times); one of ≥ 2 refs that times out fails at once and is written again in
  two halves (`src/lib/concepts/concept-team-dag.ts › halfKey`, a half halved again), never re-run on pro — but one fact
  with its own concept's set, brief or core cannot split and gets the pro re-run (bug sweep #46).
- **Other purposes:** `equivalence` joins ACCEPT only when FITS is exactly the key after
  `concept-mutations.ts › screenAcceptForms` (another concept → the attempt's `confusedWith`);
  `key_recheck` suspends a failed live item; `report` keeps the note; P9's `resolve` settles them.
- **P8b plumbing:** a list member is labelled by the side that names it
  (`src/lib/concepts/concept-item-terms.ts › memberLabelOf`): its SUBJECT for a subject key, an
  `example` member or a feature member; nothing for a claim member (assumption, critique,
  interpretation, prediction with a VALUE) or a pronoun SUBJECT; else its key side; P9b: never a
  printed position, and a course member whose SUBJECT only marks its step („Folge“) by a name-like
  VALUE, else none. A value key never accepts its SUBJECT's ALSO_CALLED names, the unit's inflected
  name is a key form (`team-item-keys.ts › reverseKey`). [P9h5, SYS10-1] „X“ and „X-e H“, H a head noun of the list's or the
  unit's name, are one name (`src/lib/concepts/concept-head-names.ts › headTwin`): the unit „Unabhängige Variable“ owns the
  member „unabhängig“ and its fact (`src/lib/team/team-item-keys.ts › unitTermOwners`, `› keyOwnersOnPage`), the twin names
  are key forms, never pending (`src/lib/team/team-item-page-forms.ts › pageAliases`, `concept-head-names.ts › twinNamesOf`), a candidate line „X-e H“ is the
  key's own (`src/lib/team/team-item-acceptance.ts › judgeCandidates`: run 10's R7, R8), and a list member holds the page
  forms its reverse key would (`src/lib/team/team-item-drafts.ts › setDraft`, `src/lib/team/team-item-set-draft.ts ›
  inheritedForms`, split along the size cap in P9h5: R11/R16's right
  „Unabhängige Variable | Abhängige Variable“ graded 0/2, now 2/2; „Störvariable | AV“ partial, a miss). [P9h6, run-12 S3]
  A name the deck prints beside the key as its equal („X = Y“, „X=Y“, „X (= Y)“, the quoted „X („Y“)“) is an accepted form on
  the key's pages, pending on its source's others and as an unquoted „X (Y)“ (`src/lib/team/team-item-printed-pairs.ts ›
  printedSynonyms`, split from `team-item-page-forms.ts` along the size cap in the review round; `team-item-page-forms.ts ›
  slideForms` and `› pageAliases` moved there from `team-item-keys.ts`; every slide of the key's unit is read for a stem title,
  one another unit covers too: run 12's L40 „Hämatopoese“ pending); [P9h6 review] a side runs to a boundary that closes it —
  a formula or a list beside „=“ hands no operand over („Spannweite = Maximum – Minimum“ graded „Maximum“ right, COR-1) —, an
  equal naming a class or a description is pending (`› namesKey`: one word naming no class, or two words around a part of the
  key's name; FID-2: Psychosomatik's „Alexithymie = psychosomatische Persönlichkeitsstruktur“, run 11's L30 live again), a
  bracket's lead word drops („früher …“), and a printed equal never leaks word by word, one a cue names whole pending for that
  item (`› cueKey` in `team-item-drafts.ts › factDraft`, GEN-1); a cue's ALT the key accepted from its page joins the fact's
  ACCEPT (`src/lib/team/team-item-keys.ts › persistedAlts`, written by `src/lib/team/team-item-reducers.ts › reduceQuick`, CAS:
  run 12's „Serum“ for L69). [P9h6, run-12 S4] A label-twin unit's members and its facts named as the key are the key's own
  (`team-item-keys.ts › twinOwners` over `ModuleLexicon.units`: R1/R12's homonym „Blutgruppe 0“ gone); a short numbered key
  takes the frame and VALUE names of the ONE list member it is the numbered short form of, in its unit or a label twin
  (`team-item-keys.ts › inheritedFrame`: „Typ I“ grades „Sofort-Typ“ right, „Typ-II-Allergie“ wrong); the
  candidates check reads a numbered short form both ways (`src/lib/team/team-item-short-forms.ts › isNumberedShortForm`:
  „Typ-I-Allergie“ for „Typ I“, R3/R26 live) and excuses a rival the production grade sends pending unless it names a closer
  term (`team-item-acceptance.ts › judgeCandidates`: run 11's R21 stays retired). [P9h2, K5] Members whose SUBJECTs differ only by a number,
  each VALUE a name („Typ-I-Allergie: Sofort-Typ“), are a numbered frame labelled by their VALUEs
  (`concept-item-terms.ts › memberNamesOf`, `src/lib/concepts/concept-numbered-frame.ts`): the SUBJECT stays as the
  member's `frame` (the list draft's secret; the rows and the settle read it), the VALUE's other names are page forms
  (run 7's L30 passed with „Typ I…IV“ while the slide's names failed); [P9h3, R2] its recall asks those names, never the
  numbers: code fails a set cue asking the numbering (`src/lib/concepts/concept-item-drafts.ts › numberedCueIssues`:
  a numbering word as „Typbezeichnung“, or two of the frame's numbers without a names word; `set_values`, first round or
  redo; run 8's L51), and `› asksMemberNames` is the measure's test of such a recall. `concept-item-terms.ts › memberAcceptOf`
  keeps only forms naming the label (a value key's ALSO_CALLED page forms, never the VALUE); the
  module lexicon reads both. `src/lib/quiz/team-items-reads.ts › askableMembers` (labelled, each
  label once) feeds MEMBERS and the list draft alike, and the check's CONTEXT names a member's list
  (`team-items-context.ts › contextFacts`). A KEY_ALT reaches the TermKey (or a list member, one name
  per MEMBERS entry) only when material and request languages differ, it is no paraphrase (≤ 4
  content words) and it survives the module-wide screen; a discipline seed passes only as the key's
  own twin in `concept-lexicon.ts › SEED_TRANSLATIONS`
  (`src/lib/team/team-item-keys.ts › translationOf`). A forward card may stand in for an asked
  reverse one whose key is no term (quick author rule 2, `team-items-reads.ts › cueFormTaken`),
  and only when code agrees (`team-item-drafts.ts › factDraft`). [P9h5 part B, SYS10-8] A list draft and its SET block are one
  recall (`src/lib/concepts/concept-set-recall.ts › setRecall`, read by `src/lib/team/team-item-set-draft.ts › listParts` and
  `src/lib/quiz/team-items-io.ts › composeQuick`): members sharing a POS are one recall member accepting each alternative's
  names; an ordered list with a position gap asks its longest run of consecutive positions (≥ 2; never complete, COUNT „-“, the
  run's warning: run 10's Forschungsprozess as stored recalls 1–7, not „1–7, 9, 10 in der richtigen Reihenfolge“ as R12/R17
  did); without a run of two there is no SET block and no draft, and [integrator] the planner plans no such list
  (`› hasRecall` in `src/lib/team/team-code-roles.ts › quickFollowUps`: alone in its task, compose would throw „keine Karte
  mehr zu schreiben“); the settle, the card commit and the hand-over still count 2 askable members (latent: none in runs 7–11).
  [X3, R-form] The forms code may ask of a fact are one rule with the settle's (`src/lib/concepts/concept-cue-forms.ts ›
  baseCueForms`, `› asksAnyForm`, read by `team-items-reads.ts › cueFormsFor`; `docs/concepts-settle.md`).
- **Preview:** `npx tsx scripts/concept-item-preview.ts --facts <preview folder> [--fake replies.json | --cloud-login] [--abo-width 1-8] [--pace 1-1000]`
  on a `scripts/concept-team-preview.ts --stage verify` folder (its database copied): items.json
  and items.html with every cue, its status, the key code set and why a draft was rejected, per
  fact the author was sent (`› sentFacts`). Both previews call the Abo on the Mac's keychain login;
  `--cloud-login` (a box without one) uses prod's `.env` token in a throwaway HOME per call instead,
  `--email` the token's Google account (`scripts/concept-preview-login.ts › isolatePreviewEnv`).
  Those homes sit in the run's private folder printed as `tmp` (`› cloudLoginTmp`), removed on any
  exit; after a `kill -9` run `rm -rf` on that folder. `--abo-width` and `--pace` as in the knowledge
  preview (`docs/concepts-team-upload.md › "Upload-Ablauf"`); the copied database brings the knowledge run's
  last hour of calls into the pacing. [P9h3, R5] items.json also carries the item run's call rows and the quota pause
  (`scripts/concept-team-calls.ts › readCallExtras`) for the measure.

## Holdout-Autor (Probeklausur)

[P12] `author_holdout` (pro; book §7.12, K-E2) writes the items for a mock blueprint's fresh slots only, never for
practice: IO `src/lib/quiz/team-exam-io.ts › holdoutIO` over `src/lib/quiz/team-exam-reads.ts › holdoutScope` and
`src/lib/quiz/team-exam-parse.ts › parseHoldoutReply`, reducer `src/lib/team/team-exam-reducers.ts › holdoutReducer`;
the exam layer around it: `docs/concepts-exam.md`.

- **Input** (`concept-item-dag.ts › planHoldoutTasks`: ≤ 8 slots and ≤ 15 facts a call, keys `ho:<mockId>`,
  `ho:<mockId>:<n>`, in the mock's run from the next night; only slots no call of the run holds — one waiting or done,
  or one that asked the model —, numbered past every earlier call — `concept-mock-blueprint.ts › heldHoldout`): the mock
  id, its slot ids, their facts. The call shows ONE MOCK block (MODULE by `concept-labels.ts › moduleLabel`, REGISTER
  „Sie“ / formal — no profile field yet — COUNTS per family), a LECTURE block per lecture, a SLOT block per slot with its
  family's fields and PREFERRED_FACTS last (a deep slot's teachable T1/T2 facts no practice item of its lecture cites),
  and the lectures' 30 newest practice stems as BANK (`team-exam-reads.ts › HOLDOUT_BANK_MAX`).
- **Families** (code's, `concept-mocks.ts › MOCK_FORMAT_FAMILIES`): a single choice with ≥ 2 code candidates; mc, kprim
  and statement as one statement with an allowed basis; a short answer as a list's names (a list slot), a reverse cue
  where the fact's cue forms allow one, else a forward cue; a closed slot on a list asks its first qualifying member not
  asked elsewhere in the mock; case and long answer as a deep item at depth 3 or 4 (KIND forms, no chain, no route). A slot
  no family can ask is skipped with a warning.
- **Keys** (SK12-13): one key space over the whole task input — quick facts F1…Fn and lists S# as the quick author numbers
  them, closed targets C# with candidates K#, deep slots D#, then facts, partners and lectures by first use — so a targeted
  `:r1` shows its slots under the same keys.
- **Checks:** the family authors' draft builders and checks; code's family wins; every draft is retagged
  `ho:<mockId>:<slotId>`, holdout, `author_holdout`, the slot's exam format, and sent to the blind check
  (`planCheckTasks`), whose pass makes it `holdout`. A draft echoing any item of its lecture that is not retired — all
  of them (`team-exam-reads.ts › DB_HOLDOUT_READS` `echoBank`), not only the BANK's 30 — outside this mock's own drafts
  (trigrams ≥ `› HOLDOUT_ECHO` 0.5, `› bankEcho`, SK12-12, P12-SPEC-01) retires.
- **No loop** (K-E2): one `:r1` for the slots a reply left out (`› reaskHoldout`), never for a rejected draft; no
  re-author, no unsuitable mark, no escalation — a rejected slot stays empty and drops at the start.

## Verfahrens-Autor (Übungsblatt)

[P14] `author_procedure` (book §4.4, §7.13; D35, D60) turns an Übungsblatt with its Musterlösung into sub-tasks, ONE call per
sheet pair, on the team's ≥ 3.8 Flash like every role (owner override 2, `src/lib/team/team-models.ts › TEAM_ALL_FLASH`):
prompt `src/lib/prompts/quiz-concept-procedure-author.prompt.ts › CONCEPT_PROCEDURE_AUTHOR`, IO
`src/lib/quiz/team-procedure-io.ts › procedureIO` and `src/lib/quiz/team-procedure-parse.ts › parseProcedureReply`, code
`src/lib/concepts/concept-procedure.ts › checkProcedureTask`, reducer `src/lib/team/team-procedure-reducers.ts ›
procedureReducer`. The items and his screen: `docs/concepts-sheet.md`.

- **Request** (`src/app/api/concepts/sheet/route.ts`, multipart `semester`, `subjectMain`, `language`, `sheet`,
  `solution`): 401 · 403 · 409 `{error:"engine"}` · 402 (one module's credits), then every refusal before any spend, a
  sentence in the request's language (`src/lib/quiz/concept-team-sheet.ts › prepareSheet`): the form (400; 413 above
  25 MB; 415 neither PDF nor Word), 404 no lecture of his in the module, 409 no known procedure, 422 one file twice, 409
  the same sheet (sha256) while its run builds or once it built an item, each file's page intake on its own (415/422: a
  Musterlösung reprinting its tasks is no duplicate, SK-02), 413 more than `procedure.sheetPages` (30) pages together.
- **Run** (`› runTeamSheet`): the sheet's stale copies go, both files are archived and stored as two ConceptSource rows
  (kinds `sheet`, `solution`; uploadId = job id = run id), the run of kind `sheet` (`TEAM_RUN_CAPS.sheet`) starts the
  intake's sheet mode (`src/lib/team/team-intake.ts`: a re-check of both stored sources) and the author
  (`src/lib/concepts/concept-team-dag.ts › sheetStart`), the route kicks (reason `sheet`). The NDJSON (`›
  streamTeamSheet`): job; steps 1 read, 2 writing, 3 found, 4 built; done „Übungsblatt gespeichert: {k} von {t} Aufgaben
  · {i} Rechenaufgaben“ with a clause per skip reason, `continued` after 15 minutes; „Stoppen“ cancels the run (what was
  built stays; without an item its sources go). An author failing every attempt (its onFailed writes `summary.sheet.failed`) ends „Das Übungsblatt ließ
  sich nicht auswerten — nichts gespeichert.“, its sources and archive removed (SK-06); a sheet that built nothing too.
- **Input:** SHEET pages `[P<n>]`, SOLUTION pages `[Q<n>]` (text, then table text), PROCEDURES — his known procedures,
  „P<n>: <name> (VL n)“ with ≤ 3 verified when, formula and variant facts (the keyMap P<n> → concept) —, MODULE and
  LIMIT (`procedure.sheetTasks`, 20).
- **Template:** one TASK block per sub-task of the Musterlösung, in sheet order: TASK, LABEL, PROCEDURE, VARIANT with its
  ANCHOR, STATEMENT (the shared scenario and the question, verbatim), STATEMENT_ANCHOR [P], TABLE, STEP_1 … STEP_12
  („text | RESULT: … | ANCHOR: „…“ [Q<n>]“), FINAL, INTERPRETATION, SELF_EXPLAIN; none with a printed number → a NONE
  block. Copy, never compute, round or convert; a comparison or decision is an INTERPRETATION, no RESULT; a sub-task
  using an earlier result copies that one's steps first; the copied fields stay in the material's language, only
  SELF_EXPLAIN is in his (SK-12). The parser splits on the labelled ` | RESULT:` / ` | ANCHOR:` only (a table cell's
  „ | “ stays), strips every quote style, drops STEP_13 on (`concept-procedure.ts › PROCEDURE_STEPS_MAX`, the prompt's
  „höchstens STEP_12“) and keeps the first of a repeated TASK; it reads a reply's first `PROCEDURE_REPLY_MAX` (400,000)
  characters, first folds — in linear time — runs of spaces (a thin or no-break space inside a digit group, „12 340“,
  stays), of blank lines and of „=“ (to three), splits the blocks in linear time (`concept-blocks.ts › splitMarkedBlocks`,
  every role's) and keeps a field's first `PROCEDURE_FIELD_MAX` characters, so a flooded reply cannot stall the drain
  (SEC14-03; r2 SEC-R2-02, COR-04, COR-05); a page mark is looked for in a field's last 200 characters (a planted
  400,000-character flood of page marks cost ≈ 5 s, now ≈ 50 ms; P14 visual-check review SEC-VR2-05).
- **Checks** (in order; the first failure skips the task, `SheetSkipReason`): the STATEMENT_ANCHOR on its [P] page,
  every number of statement and table on the sheet and their words the sheet's (`statement`); every RESULT and FINAL
  readable — the value after a segment's last „=“, or before a comparison, an arrow, a sentence's or a label's end or a
  joining word inside its chain („t = 2,35 > t_krit = 2,05“, „t = 2,35 bei df = 28“ → 2,35; „SE = 0,85 → t = 3,06“, „SE =
  0,85. Prüfgröße: t = 3,06“ → 0,85; stars, „!“ after decimals, „…“ or „%“ keep it the value, „t = 3,06** > t_krit = 2,09“
  → 3,06; a stop after a formula — an operator (a star before a digit, „(“ or „√“ too: „2 * (1 − 0,975)“), a power, a glued
  bracket, a „± …“ tail, an integer's „!“ („5! → 120“) — opens a statement of its own: „SE = s/√n ⇒ SE = 1,66/√20 = 0,37“
  → 0,37, labelled without its leading words, never one in capitals („Somit SE“, „Damit gilt s²“ → SE, s²; „OR für Raucher“
  stays; a name of its own too, „⇒ s/√n = 0,85“ → s/√n; none — digits and signs only, „⇒ 1,66/√20 = 0,37“, after the prose
  leading into them and without functions' names, „eingesetzt 3,82/√20“, „in Zahlen (24,6 − 22)/0,85“, „Wurzel aus 0,7225“,
  „2 · (1 − pt(3,06; 19))“ —: the formula's; a label whose own digits state its key gives way to it, else „Ergebnis“); a
  nameless step before another nameless one or the formula's own name hands on to the chain's last value („x̄ = Σx/n ⇒ 24 +
  26 + 23 + 25 = 98 ⇒ 98/4 = 24,5“ → x̄ = 24,5; before another name it stays, „… = 3,06 > t_krit = 2,09“ → t); a „:“ glued to
  a number before a space stops the chain („mit QS = 90: 90/9 = 10“ → QS = 90); degrees of freedom are integers only
  („t(28)“, „F(2, 57)“ → t, F; „t(19; 0,975)“, „Φ(1,5)“, „t(19,5)“ stay whole); a line over 400 characters is refused before
  any pattern, chains read in a loop, star runs, df brackets and trailing marks in linear time (P14 last review);
  `concept-procedure-numbers.ts › printedNumbers`, its labels `concept-procedure-labels.ts › labelOf`; a sign apart from its
  number, „d = – 0,41“, is its sign, a dash opening a bare value none), an exponent, fraction, split, „d.ddd“, a word
  right after a number inside a chain, a word of three letters or more after one („(gerundet) t“; function names, „Wurzel aus“, Greek letters, all-caps
  symbols and a name before „(“ are computation) or any other sign after one but an operator (an equation editor's ⋅ ∙ ∗ ∕
  too; „∗“ and „*“ only before a number, „(“ or „√“, else stars), a closing bracket, a closing „|“, a glued „(“ holding a digit
  or an operator („(ca.)“, „(KI)“ are remarks), a power or „%“, an integer's „!“ at a line's or a segment's end
  („Anzahl = 5!“, „n = 4!.“, „5! > 100“; before a sentence's end it is a formula, „5! Somit ist P = …“ → P, and no ANCHOR
  assigns its base), an interval — a label naming one (KI, CI, …intervall, Grenzen, „±“; „KI-Breite“, „untere Grenze“ are
  values) or a second bound after „;“ or a „≤ … ≤“ pair; „M = 24,6 ± 3,82“ stays M — refused (`number`, P14 review r2 COR-01;
  visual-check review COR-01, COR-02; recheck RC-01, RC-02, RC-05, RECHK-01, RECHK-03; final review COR-01–COR-04, SEC-01,
  SEC-02; last review COR-FIN-01–04, LAST-COR-01–04, SEC-FIN-01, -02); each value the one its ANCHOR assigns as
  printed — its decimals too: a rounding, a truncation or a padding is `number` (P14 review COR-01) —, never an operand
  (`number`), the ANCHOR on its cited [Q] page (`anchor`); a step without a number dropped, and one restating an earlier
  step's labelled value; no numeric step and no FINAL (`steps`; ≤ 12 steps, ≤ 40 keys). `last_digit` only with printed
  decimals, `exact` for an integer. A step text that is not the sheet's or the Musterlösung's words shows its anchor;
  VARIANT and INTERPRETATION only when located; no stage whose statement or table prints a number it asks as printed (an
  output read off: its statement only; more decimals that round to it count, a data cell one unit off does not), nor a
  faded one whose shown steps' results state it (`concept-procedure-keys.ts › statesKey`: within the last-digit tolerance
  only under the asked key's label; SEC14-01, r2 COR-03). A task without a known procedure is `no_procedure`, one past
  LIMIT `limit`.
- **Self-explanation** (SK-14): the Musterlösung's located justification with the author's „Warum …?“ (≤ 200 characters,
  naming no number) — never one without the other (COR-06: the micro grade checks his sentence against it) —; else the
  procedure's „when“ fact (verified first) with „Warum passt hier {Verfahren}? Ein Satz.“; else none — the worked item still
  asks its default line, and a non-empty sentence counts by code. Only the worked item's secret holds it (r2 DS14R2-02):
  a „when“ fact dropped or retired later takes the line, never the calculation (`concept-procedure-items.ts ›
  dropWorkedWhy`); the verdict then says „Notiert — die Musterlösung hat dazu keinen Satz.“ after „Weiß ich nicht“.
- **Summary** (`ConceptRun.summary.sheet`, `src/lib/concepts/concept-team-types.ts › SheetRunSummary`): tasks, taken,
  items (this run's, a retried reduce too), kept (an earlier run's), units, the first due day, the skipped with their
  reasons, NONE's reason; `failed` only from onFailed while none exists.
