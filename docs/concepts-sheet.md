# Konzept-Lernen — Rechenaufgaben from an Übungsblatt (engine `team`)

[P14] Calculation items come only from an Übungsblatt with its Musterlösung (book §5.3.1, §5.4.3, §6.7, §7.13; D35, D60),
under engine `team`, in a module whose lectures hold a Procedure-KIND concept (`ConceptModuleSummary.procedures`). An
exercise slide without a printed key gets no item (run 10's E16: no anchor, nothing code could grade); it becomes
Rechenaufgaben only when he adds that sheet with its Musterlösung. Moved here from `docs/concepts-items.md` along the size cap
in the P14 review; the author's request, refusals, stream and checks: `docs/concepts-item-authors.md ›
"Verfahrens-Autor (Übungsblatt)"`; the items' general rules: `docs/concepts-items.md`; hub: `docs/concepts.md`.

## Rechenaufgaben

- **Upload:** the module card's „Übungsblatt hinzufügen“ (`src/components/concepts/ConceptSheetUpload.tsx ›
  ConceptSheetUpload`, its one hook `src/hooks/useConceptSheetUpload.ts › useConceptSheetUpload`, focus homes
  `src/lib/concepts/library-sync.ts › sheetFocusHomes`) posts both files to `src/app/api/concepts/sheet/route.ts`; PDF or
  Word by the intake's one rule (`src/lib/quiz/concept-team-intake.ts › teamUploadRefusal`).
- **Data:** no sheet lecture (six „VL n“ readers count uploads): two ConceptSource rows (kinds `sheet`, `solution`), a
  run of kind `sheet`. A task maps onto a known procedure — his unmerged Procedure-KIND concept of the module, either
  lane — whose first active ConceptProcedure is the unit (else one is created, its memory row through `introduceUnits`,
  a T3 one too); without one it is skipped. Items carry the concept's lecture. A concept he muted
  (`src/lib/concepts/concept-tracking-rows.ts › conceptMuted`, the library's rule) still takes its tasks, but its new
  row is created muted (`concept-memory-store.ts › NewUnit.muted`): a sheet never brings it back into study, „Wieder
  abfragen“ does (P14 review DS14-01). A row he already has is never written — a live calculation whose facts he muted one
  by one stays in his plan (r2 DS14R2-01).
- **Stages** (D60): a sub-task with ≥ 2 numeric steps builds `worked` (every step, a self-explanation), `faded` with its
  last step blank and, from 3 steps, one with its last two (backward fading), and `full` (statement and FINAL fields);
  fewer steps with a FINAL (an output read off) build one `full`. No stage asks a number its statement or table prints
  as printed (more decimals that round to it count, and fewer that the grader takes for it — „t ≈ 3,06“ for 3,061, „24,6“ for
  24,60; a data cell one unit off does not; a number after a spaced dash counts with both signs), nor a faded one a number a shown
  step's result states (`src/lib/concepts/concept-procedure-keys.ts › statesKey`: the grader's last-digit tolerance only
  under the asked key's label; r2 COR-03). The stages share ONE secret — its self-explanation the worked item's alone
  (r2 DS14R2-02) — and `ProcedurePayload.task` (the sub-task) and go live at once: the Musterlösung is the truth, no model
  check (`src/lib/concepts/concept-procedure.ts › procedureItemDrafts`). A „when“ fact dropped or retired later takes the
  worked item's line, never a calculation (`concept-procedure-items.ts › dropWorkedWhy`) — one a „Folie sagt etwas anderes“
  on another card suspended through that line comes back live without it (P14 visual-check review RT-01; an answer of it
  refuted keeps it out, `keepFacts`' rule).
- **Groups** (P14 review SPEC14-01, SEC14-02; r2 COR-02, SEC-R2-01): a sheet's taken sub-tasks one of which shows
  another's answer — a key of B, or a number in the statement, table, steps, anchors, interpretation or self-explanation
  B's items show (`› shownTextsOf`), states a key of A as printed („Rechnen Sie mit SE = 0,85“, „t = 2,6 / 0,85“, 0,854
  for 0,85, and 0,85 for 0,851, which the grader takes), or the reverse; an integer key links nothing (df = 9 in two tests)
  — share `ProcedurePayload.group` (`src/lib/concepts/concept-procedure.ts › procedureGroups`, keyed by the smallest sub-task
  key; each sub-task's prints indexed once, so a 20-task sheet sharing a data table costs milliseconds). `concept-procedure-keys.ts › subTaskOf` reads the group first, so the re-solve rotation, the mock pool's
  rest and an open mock's hold treat the group as one sub-task — across units too (`BankItem.groupLastDay`, `heldOpen`
  set on the group in every bank: `src/lib/concepts/concept-plan-load.ts › loadPlanData`).
- **Serving** (`src/lib/concepts/concept-item-views.ts › serveItemView`): fields carry their `step` (null: FINAL); a
  worked item always asks its „Warum …?“; faded and full add „Was bedeutet das Ergebnis? Ein Satz.“ when the
  Musterlösung interprets; a faded step text naming an asked number reads „{labels} berechnen“. A stage rotates the
  unit's sub-task groups (`src/lib/concepts/concept-item-select.ts › selectItemForUnit`): one unseen for
  `procedure.resolveGapDays` (14) study days first, so a re-solve is no memory of the numbers; one an open mock holds
  (`BankItem.heldOpen`: planned, proposed, ready, running — a paused sitting too) serves no stage. A bank without a live,
  unheld item at the stage serves its nearest stage (a tie: the easier one) — an output-only unit, a „Zeigen Sie, dass …“
  one, or one whose last full item a mock took is never stuck (SPEC14-02); nothing at any stage → the need. One stage of
  a group a day (r2 SEC-R2-03, `src/lib/concepts/concept-plan-candidates.ts › heldToday`): a group another unit's slot
  took that day, or served today in another unit's item, is held for the units planned after it; a unit whose live
  items are all held — that way or by an open mock — plans nothing and waits (no „Frage wird geschrieben“).
- **Screen** (`src/components/concepts/ConceptQuickItem.tsx`, numeric): steps, each field under its step, the table,
  plain text inputs (no decimal `inputMode`: iOS lacks the minus); a full item's three-level confidence is its submit.
  Enter in a number field (`src/lib/concepts/runde-keys.ts › keyAction`) checks (a full item: to the confidence), arms
  „Weiß ich nicht“ while nothing is filled, and from a filled field moves to an empty one first (`ConceptQuickItem.tsx › numberFieldEnter`).
  `src/components/concepts/ConceptWorkArea.tsx › ConceptWorkArea` under faded and full items (title „Nebenrechnung“ /
  „Scratch work“ — QuizTaskCard's title is one truncated line, VIS14-5 —, placeholder „Dein Rechenweg (wird nicht
  bewertet)“; working, Scribble, R) is never sent, cleared once the answer is accepted.
- **Grading** ([owner, 2026-10-23] `concept-attempt-grade.ts › gradeAnswer`): a typed field or line goes to the
  micro-grader as ONE TYPE calc entry (`src/lib/grading/team-grade-micro.ts › microEntry`): each number key „{label} =
  {expected}“ with its Musterlösung line as evidence, then the interpretation or self-explanation; his answer one „{label} =
  {typed}“ line per key, then his sentence. Its VERDICT is the grade, leniently: the same value in any notation or sensibly
  rounded counts. Code's reading stays its hint (`codeResult`): each field through `concept-procedure-keys.ts ›
  fieldNumberText` (a sign apart from its number — `› joinSpacedSigns`, the Musterlösung's rule too, never a line's bullet —,
  English thousands, plain-space groups of one number joined; for an integer key a lone „d,ddd“ reads as thousands only
  where that fits the key and the German decimal does not: „1,645“ for n = 1645, but „5,000“, „4,998“, „34,375“ German
  answers to 5, 5 and 34 %), then
  `concept-keyed-grade.ts › gradeNumber`: one unit off in the last printed decimal passes, an integer only exactly; all
  fields correct, half partial. A worked item with neither keys nor an explanation keeps that code path. A wrong „sicher“ is
  confirmed at once (the key is printed): `highConfError`, no re-check, no audit — [owner, 2026-10-23] the wrong being the AI's,
  only when code read a key wrong too (none when it read every key right, `concept-attempt-grade.ts › gateConfidentError`); a
  raised Einspruch withdraws it (`src/lib/team/team-grade-reducers.ts`' appeal). The verdict
  (`concept-attempt-verdicts.ts › verdictView`, D6): its word, before a grade „So steht es in der Musterlösung:“, then only
  the Musterlösung's lines of the keys the stage asks and its interpretation or self-explanation quote (`› sheetSources`:
  „Musterlösung S. {p}“, no link) — no field table, no „Gesucht war“, no „Deutung laut Musterlösung“; a slide source line
  only for a worked item whose self-explanation is the procedure's „when“ fact (its headline and report say „Folie“), else
  „Musterlösung sagt etwas anderes“ (`slide_differs`); a worked item with no line to show says „Notiert — die Musterlösung
  hat dazu keinen Satz.“ / "Noted — the model solution has no sentence on this." (r2 COR-06).
- **Stage dial** (`concept-depth.ts › decideStage` via `concept-memory-store.ts › applyAttemptSignal`): worked → faded
  → full on spaced successes, a miss one back, never below faded once reached; in-Runde and mock answers never move it.
  A never-seen full item can fill a mock's calc or output slot (`docs/concepts-exam.md`).
- **Closed in P16** (P14 OPEN 8, 11): a run whose stream ended `continued` pushes „✅ Übungsblatt gespeichert“ when it
  settles done or degraded with an item built or kept and its job still open
  (`src/lib/concepts/concept-team-push.ts › pushRunSaved`; a stream that closed its job sends none); every role's reply
  passes one size cap before its parse, cut and `truncated` with a warning above it
  (`src/lib/team/team-reply-cap.ts › parseCapped`: 500,000 characters, above
  `src/lib/quiz/team-procedure-parse.ts › PROCEDURE_REPLY_MAX`).
- **OPEN:** a sheet's sources outlive a lecture delete, and those of a failed or empty run whose stream ended
  `continued` stay until the same sheet comes again (the sheet has no tray entry); a reload loses a working area, whose
  card still says „Deine Antwort“; groups link one sheet's sub-tasks only (two sheets
  printing one number stay apart); a stage served in place of another is planned at its row's stage minutes; a RESULT that
  joins two statements by a spaced dash alone („SE = 1,21 – t = 2,15“) still reads as a subtraction (P14 review r2: no sign
  tells it from „24,6 – μ“); a German „1,234“ for an integer key 1234 passes as English thousands (a factor-1000 slip the
  grader cannot tell from them); a bare RESULT opening with a spaced dash („– 0,41“) keys nothing (a bullet or a sign);
  after a reload in a sitting, a chain's step typed before it and never saved goes in by „Speichern“ only — „Abgeben“ counts
  it open (`docs/concepts-desk.md`); an interval keys nothing only when its label names one (KI, CI, …intervall, Grenzen,
  „±“) or a second bound follows („; 26,27“, „≤ μ ≤“): „x = 24,6 ± 1,78“ under another name keys the centre (right for
  „M = 24,6 ± 3,82“; P14 last review LAST-COR-03, COR-FIN-05); an integer in a one-letter function's bracket reads as degrees
  of freedom („Γ(5)“, „ŷ(30)“ → Γ, ŷ; a two-letter one too, „choose(10, 3)“), and a glued „F(2,57)“ is a decimal that stays
  in the label; a nameless intermediate before a statement of another name is keyed under the formula's name (OPEN: „x̄ =
  Σx/n ⇒ … = 98 bei n = 4“ → x̄ = 98); the restating-step check reads labels anew per pair (≈ 0.85 s for 20 tasks of 400
  characters and 40 values a step; last review LAST-SEC-03); an ANCHOR's superscript folds into its
  digits (`normalizeDe`'s NFKC: „3,82²“ assigns 3,822), so a RESULT printing „3,822“ passes it (P14 final review FINAL-09).
