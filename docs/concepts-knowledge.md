# Konzept-Lernen — source binding (engine `team`)

How the team engine holds its builders to the slides: the code checks on pages, anchors and slots,
and the reducers. Split from `docs/concepts-team.md` along the size cap (P9c); roles, the upload's
order and every suite: `docs/concepts-team.md`; the queue: `docs/concepts-team-queue.md`; which fact he studies, the upload's one tier
settle: `docs/concepts-settle.md` (split along the same cap, P9h4); memory rows and caps:
`docs/concepts-schedule.md`.

## Quellenbindung (Code-Prüfungen)

Code holds the model to the slides before anything is stored; a verdict of the same model is no
proof. All pure (P4); the roles calling it land in P5–P6.

- **Pages** — `src/lib/concepts/concept-pages.ts › extractSourcePages`: 1-based file pages with
  title, label, text, table rows, figure flags; repeats noticed (`› duplicateOf`);
  `› buildPagesPdf` is the ONE cutter (also `src/lib/team/team-exec.ts › createSourceReader`).
  [P9b] A deck or section header recurring above the slides' titles is told from the title
  (`src/lib/concepts/concept-slide-text.ts › headersOf`: `header` on its own line, then the real
  title; [P9d] a slide that prints no title under its header takes the header's last segment);
  `bodyWords` leave the header and source lines out, `bodySparse` / `pictureBody` mark a
  slide whose body is a picture (transcribed once, `docs/concepts-team-upload.md › "Upload-Ablauf"`);
  figure-heavy is a fragment-dominated page only, [P9d] short list lines under a label no fragments
  (`src/lib/concepts/concept-slide-lists.ts › labelledLists`); `src/lib/concepts/concept-pages.ts ›
  contentPagesOf` counts what the T1 split reads. [P9h5, SYS10-7, SYS10-11; `EXTRACTOR_VERSION` slides-5] A PDF line printed
  on ≥ 3 pages in a row (a letter in it, never a bulleted line: `› BULLET`, any glyph — [P9h5 review, GEN-07] Statistik I's „§“
  items built up slide by slide ran) leaves the body count
  (`src/lib/concepts/concept-page-model.ts › runningLinesOf`, `› dropRunningLines`: run 10's sub-heading „Beispiel:
  Brustkrebs-Screening bei Frauen“ kept the screenshots p9, p11–p15 over `BODY_SPARSE_WORDS`); a non-template image covering
  ≥ 30 % of the page plans it for the transcriber whatever its caption (`largeFigure`; `src/lib/concepts/concept-pages.ts ›
  flagPages`, `› PICTURE_SHARE`, `› shareOf`; `concept-page-model.ts › transcriberPagesOf`), its builders wait for that read —
  [P9h5 review, COR-1, GEN-01] and it is no picture body: run 10's skipped title, literature and section slides (p1, p6, p20)
  keep their trusted skip, buy no figure allowance, attach to no builder, and their anchors count in the unread check; a Wingdings
  arrow reads as its arrow (`› withSymbolArrows`, `› WINGDINGS_ARROWS`: „à“ → „→“, so „diskret → können gezählt werden“
  passes the slot check; a text font's „à“ stays, and so does the grader's lone „à“ for lectures stored before).
  Word files: `src/lib/concepts/concept-docx-pages.ts › docxPages`; refused before any spend:
  `src/lib/concepts/concept-page-model.ts › SourceRefusal`.
- **One spelling** — page text and model strings pass
  `src/lib/concepts/concept-normalize.ts › normalizeDe` once; comparison signs stay tokens
  („≠“ is no „=“), x̄ stays `xquer`; the word lists are in its output (the ONE contrast list:
  `src/lib/concepts/concept-lexicon.ts › CONTRAST_PAIRS`).
- **Anchor** — `src/lib/concepts/concept-anchor.ts › locateAnchor`: the verbatim ANCHOR on the
  cited page, its neighbours, then the whole upload; code stores the page it found; [P9h5, SYS10-4] the cited page first and
  whole — its own text and table rows at every level, then its transcript (a hit there `fromImage`) —, then ±1 and the rest,
  own texts before transcripts; a 1–3-word anchor whose cited page holds it, in its text or transcript, never leaves that page
  (`src/lib/concepts/concept-anchor-locate.ts › locateOrdered`, `› searchOrder`: run 10's „Datenanalyse“ of p23's transcript
  had landed on p7's outline line, run 9's „4 Blutgruppen“ on p25); [P9h5 part B, Must 5] past the cited page and its
  neighbours the nearest page comes first (its source's pages by distance, ties in page order: run 11's „Anteil somatischer und
  psychischer Faktoren“, cited 30–32, anchored group I's label on p32, not on p8, the first in page order); below exact
  a match stands on word edges with the anchor's numbers, signs and operators; a long anchor is
  rejected, never cut; a fuzzy hit is never code-teachable. An anchor quoting table cells
  („A | B“) is a `table_row` hit when each segment stands verbatim in a cell of its own of one
  logical row — a row continues the one above only as a wrap, never two data rows
  (`src/lib/concepts/concept-anchor-cells.ts › continuesRow`) — in any column order, a first-row
  cell heading a later column; a segment starts its cell or is a ≥ 4-word phrase that cuts no
  qualifier off, and a 2–3-word anchor is whole cells (`› cellRowHit`); its slots read that
  logical row and its own table's header (`› regionHeader`). [P9b] A 1–3-word anchor stands as
  1–3 whole lines of its page, unique there (the first may be entered after „ - “, „:“ or „;“);
  a miss says why (`src/lib/concepts/concept-anchor.ts › locateAnchorOrMiss`: too_short,
  not_line_aligned, not_found, too_long — the drop note `anchor:<reason>`; the search:
  `src/lib/concepts/concept-anchor-locate.ts › locateIn`); a transcript follows the page's own
  text after `src/lib/concepts/concept-anchor.ts › IMAGE_TEXT_MARK` (`› applyTranscripts`) and a
  hit only there is `fromImage`; [P9d] its „a | b“ rows also follow the own `tableText` after a
  mark row, so a transcribed table anchors cell-wise (`fromImage`), a figure's free labels between
  its rows never splitting it (`src/lib/concepts/concept-anchor-cells.ts › tableRegions`). [P9e] A
  table whose header row names its columns from the first cell on („Gruppe 1 | Gruppe 2 | …“, one
  kind of cell) lets that first cell head its column too (`› noStub`); an escaped line break a model
  wrote in any field, ANCHOR and QUOTE included, reads as a break, a TeX command stays
  (`src/lib/concepts/concept-fact-content.ts › unescapeBreaks`, used by the parse and `› slotText`);
  a quote may carry a comma or semicolon where the page breaks its line
  (`src/lib/concepts/concept-anchor-locate.ts › phraseAcrossLines`). [P9f, Could 1] A table whose
  every first cell holds a row label and a measured value („Globuline 2,0 - 2,5 | 38“) is read split
  too, after its own cells (`src/lib/concepts/concept-anchor-cells.ts › labelSplit`), and a column
  header the intake left on the text lines right above the table heads the column it stands over,
  by position: the last header the last column, a „[…]“ line joined to the one above (`› textHeads`,
  `› headColumn`; fewer headers than data columns head none).
- **Slots** — `› checkSlots`: the slots say only what the anchor says (words, numbers by value,
  comparisons, the direction neither added nor dropped, negation, qualifiers, no cause read into
  a correlation or arrow, whole author groups `› nameLexicon`, no minimal-pair swap
  `› contrastClash`, one table row — [P9d] a SUBJECT's number may stand in the header; [P9g] none for prose beside
  a table its text prints row by row, `src/lib/concepts/concept-anchor-cells.ts › inProse`). Qualifiers
  and hedges count in their own clause only, an approximator („ca.“) for its number [P9b], a
  negation too [P9d]; a threshold „> n“ / „< n“ in the slots states a rise or fall. Only SUBJECT may come from the page title or a heading line above the anchor
  (`› nearestHeading`, [P9b] a walk up, `src/lib/concepts/concept-page-lines.ts › headingWalk`:
  the definition bullet over the anchor's run of like lines, a lead-in's subject after its colon,
  a label over text that names no subject of its own, the chain of lead-ins „…:“ — never a
  wrapped continuation line nor a line hanging under a bullet; [P9d] a lower-case lead after a
  complete item is a label, a line at the anchor's list level never a heading; [P9e, Must 4] the line
  right above a run of items that holds a clause of its own, and a „Label: Term“ topic line over the
  lines below, `› topicShape`; a first body line ending „:“ is the page title before any header
  segment, `src/lib/concepts/concept-slide-text.ts › colonTitle`, extractor `slides-4`; [P9f, Must 4] a
  short line whose only extra is a closing parenthetical over its run, past the 80-character skip and
  over an item closing nothing, each such line up the run nearest first, over a value line („> 2,0“)
  closing the walk as a lead-in does
  (`src/lib/concepts/concept-page-lines.ts › parenLabel`), on a transcript a label over a label, never
  a line of numbers alone; an anchor read from the picture may take its SUBJECT from a label line of
  its transcript, `› imageLines`; [P9g] the quoted label over a bare „=:“ lead-in, `› headingWalk`; [P9h5 part B, X7] from a
  bullet anchor or its wrapped rest a climb over its same-marker siblings and their rests, past the 8-line walk, to the first
  other line that is a lead-in ending „:“, an inline Roman section line, or a heading or parenthetical label no wrapped rest
  can be — a run-on line no longer hides a capitalised label „X:“ below it (`headingWalk`'s `capLead`), a short bracket-free
  sibling lead-in never joins the chain (`siblingLead`), the nearest section line („III.“ with its name, „II. Name“) comes
  last (`sectionAt`; the line shapes split to `src/lib/concepts/concept-line-shapes.ts`): run 11's p25 ICD-10 and DSM-5 lines,
  p35 and p47's Herzneurose criteria pass as `subject_from_heading`, p29's SUBJECT found only on a sibling bullet still drops);
  [2026-10-19] the parent of a bullet whose levels the intake flattened (every level „- “, no indent kept), after every other
  head — it adds a line, never reorders or hides one (`src/lib/concepts/concept-line-shapes.ts › bulletParent`): the bullet over
  an arrow line „→ …“ in a block that pairs bullets and arrows, and over a run of bulleted statements (> 6 words, no lead-in, no
  capitalised lead, no subject of their own) the bulleted noun phrase right above it — capitalised with no article second, or an
  adjective before its noun; no negation first, not opening as the statement below it —, under no bulleted label (a list of
  names) — the Entwicklungspsychologie preview's p8, p9 and p13 facts pass as `subject_from_heading`; „gesteigert*“,
  „verkuerz*“, [P9g] „selten*“, „weniger“, „mehr“, „haeufiger*“ and [P9h4] „vermehrt*“ (run 9's p36 Atopie line dropped
  `direction_mismatch:up≠none`) are direction words — never in a bound before a
  number or [review] a spelled count („mehr als zwei“, „weniger als die Hälfte“), „nicht mehr“ or „mehr oder weniger“ (`src/lib/concepts/concept-lexicon.ts › NO_DIRECTION`) —, an example dropping one only in a clause its slots touch
  (`src/lib/concepts/concept-cover.ts › directionsInScope`); a heading-given subject
  is soft (`subject_from_heading`, the verifier confirms it); [2026-11-06, owner] so is any slot word the anchor lacks
  (`slot_word_missing`) — except on the figure path and under a flat table read, which the night trusts by code — and no
  canary comes from such a fact: blind judges found none of its 66 drops in nine live uploads wrong; a short word also in its plural
  there (`src/lib/concepts/concept-cover.ts › coveredAsLabel`);
  `› framedAnchor` marks the fact high-risk. Every reason rejects except `› SOFT_SLOT_REASONS`:
  that fact is stored `risk`, and `src/lib/concepts/concept-facts.ts › isTeachable` waits for the
  verifier. The word rules: `src/lib/concepts/concept-cover.ts`.
- **Transcripts** [P9d, live-run Must 1] — `src/lib/concepts/concept-transcribe.ts › checkTranscripts`:
  a page's transcript must carry at least half its text layer's content words (or of its header and
  title, which the transcriber always copies first — so „TEXT: -“ on a page whose header and title
  hold three content words fails too, `empty_unread`); two failing pages reject the whole reply
  (`› replyRejected`), and only accepted pages reach `src/lib/concepts/concept-anchor.ts ›
  applyTranscripts` and the page row (`src/lib/concepts/concept-knowledge-store.ts › saveTranscripts`,
  text and table rows). A rejected or content-blocked part is read once more in groups of 3–4 pages
  (`src/lib/concepts/concept-transcribe.ts › planRetranscribeTasks`; a block fails the part on its first
  attempt, `src/lib/concepts/concept-team-policy.ts › failureAction`); coverage counts an
  accepted transcript's words (`src/lib/concepts/concept-transcribe.ts › transcriptWordsOf`,
  `Coverage.transcriptPages`). [P9e, third-run Must 5] A page still without an accepted transcript
  after its group, or rejected alone in a part's reply, is read once more alone — a one-page PDF slice,
  at most 6 per upload (`src/lib/concepts/concept-transcribe.ts › planSinglePageTasks`; [P9g, fifth-run
  Could 1] one the content filter blocked lists its page in `transcriptRejectedPages`, nothing written,
  never read again with other words — `src/lib/team/team-transcribe-reducer.ts › transcriberFailed`,
  so the measure names it, as run 5's p46 was not); an Abo call
  under `› TRANSCRIPT_UNREAD`'s floor with no page that carried its own layer words read no
  attachment (`› callUnread`) and is rejected whole. A skipped picture page keeps a transcript of ≥ 12
  content words and its skip is lifted, so the gap plan sees an ordinary page (`› keepsSkippedTranscript`,
  `src/lib/concepts/concept-transcript-store.ts › dropSkippedTranscripts`); any other skipped page's
  transcript is dropped. The transcriber's deadline is 20 min (owner, 2026-10-19; 10 from the 2026-10-15 re-base, 5 before) and a timeout fails it at once
  (`src/lib/concepts/concept-team-policy.ts › TRANSCRIBER_DEADLINE_MS`).
- **What a fact says** [P9d] — a fact on a section-overview line „<Kategorie>: X“
  (`src/lib/concepts/concept-fact-content.ts › isOutlineFact`, live-run Must 3) is never core, not in
  the reduce (no repair: the Kern waits) nor in the settle, [P9h3, R4b] nor a fact only rating its SUBJECT's weight
  (`› importanceRemark`: run 8's p18 „… am wichtigsten“), [P9h4, SYS-2] nor a count heading, a definition or claim whose
  VALUE only counts a list (`› noCoreClaim`, `src/lib/concepts/concept-fact-headings.ts › countHeading`: run 9's p25
  „AB0-System: 4 Blutgruppen“, AB0's sole core; the reduce never forces it to T1 nor repairs it); `› noContent` drops a definition on such
  a line, a VALUE of pronouns only and a list member whose label its anchor prints after the name;
  dedupe (`src/lib/concepts/concept-fact-dedupe.ts › dedupeFacts`) keeps ONE fact per overview line
  and name it classifies across units and pages (`concept-fact-content.ts › outlineNamesOf`: a list's
  members stay), and one of two facts reading one anchor from both ends (the same page,
  anchor and content words); after the settle's writes two facts of one subject in one relation
  (`concept-fact-conflicts.ts › sameSubject`, `› relationWords`: no shared head alone, no two grades)
  whose thresholds differ across pages are both `conflicted`, each naming the other, until his tap
  (`› numberConflicts`, written by
  `src/lib/team/team-knowledge-settle.ts › markConflicts`; Should 9); [P9e, Orchestrator call 7] a
  QUALIFIER of thresholds only beside a subject naming the condition they bound is that condition's
  threshold (`src/lib/concepts/concept-fact-conflicts.ts › definesCondition`; against a stated one only
  on the other side of a number; [review P9E-COR-7] one subject's condition bound and stated bound of the
  other sign that can both hold are its band, no conflict), and the slide's bracketed terms link two
  subjects (`› termLink`: a bracketed name equal to the
  other's head, or a bracket listing both; two lone brackets alike link nothing; [P9f, Must 4b] a
  SUBJECT's own brackets and those of its heading line — the page line printing the SUBJECT and then a
  bracket, read from the page text or the anchors standing there, `› headingTerms` — name it too).
- **Reducers** — `src/lib/concepts/concept-reader-join.ts › reduceReader` ([P9b] a unit's ranges
  of two parts join ≤ `› READER_JOIN_GAP` pages apart, else the stronger proposal keeps its place;
  `src/lib/concepts/concept-reader-topics.ts › capTopics` merges the smallest topic into the nearer
  neighbour by median page; `src/lib/concepts/concept-reader-upload.ts › kernRanks` ranks Kern by
  the Readers' ranks over the upload, each part's first candidate first, ties by emphasis;
  `› repeatSkips`; [P9e] `› emphasisOf`: a unit's name as whole words, never in the running header nor
  on a skipped page; [2026-10-15] the lecturer's verified goals (`src/lib/concepts/concept-goals.ts › applyGoals`: a unit
  naming one T1 with its emphasis; `› goalSkips`: an answer page never skipped, an objectives slide always;
  `docs/concepts-team-upload.md › "Lernziele"`); `› sameReaderUnit`, FID-1: a name with and without alias-like brackets (an
  abbreviation or one word, no discriminator) or a dashed lead-in on touching pages is one unit, in one
  part too, never a variant of a name with two bracketed variants, `› crowdedNames`; [P9h5 part B, X5] two parts' units of one
  concept are one — a name that is a form of the other's term (an alias list's part, a numeral as its word, one inflection per
  word, a CODE-Head name as its CODE: `src/lib/concepts/concept-twin-names.ts › sameTermNames`) or an anchor on the same quote —,
  the Kern's name and place kept, both ranges, warned (`src/lib/concepts/concept-reader-upload.ts › termTwinOf`, `› twinContext`;
  never a shared stem or bare containment: Konversionsmodell and „… nach Thure von Uexküll“, Holy Seven and Holy 7 nach Alexander,
  Ausschlussdiagnostik and Ausschlussverfahren stay apart): run 11 joins „DSM-5“ to „DSM-5-System“ and „Anteil somatischer und
  psychischer Faktoren“ to „Störungsspektrum der Psychosomatik“ (36 → 34 units), runs 7–10 unchanged; [P9h5 review, FID-3] a twin
  joined far away keeps its range as the unit's `alsoPages` (`concept-reader-join.ts › JoinedUnit`, the K1 record's; read by
  `concept-knowledge.ts › unitPages` for its builders and `src/lib/concepts/concept-silent-content.ts › unitSpansOf` for the coverage
  and the measure): run 11's p8 is „Anteil …“'s beside 30–32, no gap content (part B left it in no unit, its list re-written by a gap
  call); [P9h6, run-12 S5] every far join keeps the other range too, a name join included (warned „kept a–b, c–d too“: run
  12's Thrombozytose 14 with p60's „> 450.000/μl“, Leukozyten 26–27 with p9); `findQuote` (with [review] `argumentStep`, `emphasisQuotes`) moved to
  that file along the size cap); `src/lib/concepts/concept-knowledge.ts ›
  planBuilderTasks` (each call told its room; [P9e, Must 6] a gap call a room per gap page,
  `src/lib/concepts/concept-settle.ts › gapRoomOf`), `src/lib/concepts/concept-knowledge.ts ›
  computeCoverage` (a held or cap-dropped fact covers its page; [P9e] so does a transcript restating
  a covered slide, `src/lib/concepts/concept-settle-coverage.ts › restatedPages`; a picture page whose
  transcript is kept is content at any word count; [P9h5, SYS10-7 (4)] so is a read page in no unit's range and no trusted
  skip from `src/lib/concepts/concept-silent-content.ts › LOOSE_MIN_WORDS` words, its transcript counted — [P9h5 part B, X6; call 1]
  1, any word: whatever its word count such a page is gap-built or named (part A's floor of 5 left run 11's p7, p40 and run 10's
  p29 silent) —, given the units' ranges and K1's unread pages (`› unassignedPages`, passed by `src/lib/concepts/concept-upload-store.ts ›
  computeAndStoreCoverage`: run 10's p16 and p29); the gap plan takes the uncovered pages in page order,
  ≤ 2 calls × ≤ 8 pages, once — [P9g revert, run 6] P9g's rank by open content lines is gone: on run 6 it
  spent the room on half-built pages that wrote repeats and left the uncovered p8, p42, p50 and p64 out); [P9h6, run-13 S3]
  a content page with a kept text-anchored fact may hold open lines — printed runs of ≥
  `src/lib/concepts/concept-open-lines.ts › OPEN_LINE_WORDS` content words its kept anchors leave unwritten, the title, running,
  source and page-number lines and a heading over covered items aside (`› openLinesIn`, `Coverage.openLines`, never stored;
  [P9h6 review FID-1] citation lines too, `› citationLine`, and a whole quotation attributed below is a motto: Psychosomatik's p5
  motto and attributions, p42's references) —, and while a call is left after the uncovered pages (not first, as the scope said: a deviation
  kept for the orchestrator, OPEN in „Errata from P9h6 part A“'s review fix round) ONE more gap call asks them (`› gapPlanOf`, ≤ 8 pages, each with its
  lines; the builder reads them as UNWRITTEN under GAP_PAGES, ≤ 200 characters each, `src/lib/quiz/team-knowledge-lines.ts ›
  unwrittenLines`): run 13's gap:1 p17, p25, p26, p28 beside gap:0's eight uncovered pages; runs 10 and 12 gain it too, runs
  7–9 and 11 already plan two uncovered calls, so none; the measure names the open lines (`scripts/concept-team-silent.ts › silentOf`);
  `src/lib/concepts/concept-build-reduce.ts › reduceBuild` (checks; the figure path only for figure
  anchors, textless or body-sparse pages — [P9d] a miss there keeps `anchor:<reason>` — and a figure's labels —
  `src/lib/concepts/concept-anchor.ts › fragmentAnchor`, never prose, a list line, ≥ 4 words, a
  digit, a sign or a parenthesis; dedupe `src/lib/concepts/concept-fact-dedupe.ts › dedupeFacts` ([P9h5 part B, X4 (a)]
  order-free across units: a stored set member is fixed only in its own unit, then the facet's owner, then the higher-ranked
  unit, `› unitRank` — Kern, T1, T2, T3 — before the better kind, `› preferCopy`, so a Kern keeps its copy of a list another
  unit stored first, the losing set moving whole: run 11's I–IV under „Anteil …“ in every reduce order; a Kern's copy now also
  beats a home unit's better-kind copy),
  [P9e] a copy that differs only in RELATION on one anchor too (`› relationOnly`); a fact saying
  nothing beyond its SUBJECT has no content (`src/lib/concepts/concept-fact-content.ts › saysNothing`);
  over its call's room a fact is held, `cap_held` ([P9g] `src/lib/concepts/concept-build-rooms.ts ›
  holdOverRooms`); [P9e, Must 6] in a gap call also over its page's
  room (`BuildContext.gapRoom` from the task's `room.perPage`, `src/lib/team/team-knowledge-reducers.ts ›
  reduceBuilderTask`; a set one place on its first member's page, a page outside the plan none):
  `cap_held:<tier>:page`, the prompt naming the room ({FACTS_PER_GAP_PAGE}) and keeping a cause or
  type list with its parent's unit (rule 11; [P9f, Could 1] lines under one heading that define a term
  only together are one SET, never one of them alone — no askable set; [P9g, Must 3; call 1] for the core
  rule its lines are plain facts, `src/lib/concepts/concept-fact-rows.ts › definitionLinesOf`, `› listMember`:
  a Kern's lines are core facts, in a unit that is no Kern they rank one slot each); repairs first (`src/lib/concepts/concept-build-repairs.ts ›
  valueFromForms`: an empty VALUE takes the ALSO_CALLED form its anchor prints; `› parentheticalOf`:
  „X = Y (Z)“ gives the member Z as QUALIFIER and the whole line, kept only if the slots pass; [P9f,
  Could 1] a category Y whose members Z lists, there or in QUALIFIER under an anchor „Y: Z“, gives Z as
  VALUE and Y as SUBJECT, or as QUALIFIER when the anchor prints the SUBJECT, `› membersAsValue`;
  never Y's own names, an acronym beside its expansion, `› aliasesOf`; [P9h5, SYS10-10] never for a fact defining its
  line's label — TYPE or FACET definition, or its SUBJECT that label as printed or inflected (`› definesLabel`): run 10's p26
  „kategorial: … (Geschlecht, …)“ keeps its definition as VALUE, the examples as QUALIFIER; [P9g, Must 6] a trailing emphasis
  aside „(häufigste Ursache!)“ goes to QUALIFIER, `› emphasisAside`);
  [P9c] every set takes one slot of its unit, its
  members none; sets before dedupe; [P9f review] an ordered set whose POS order its page's line order
  contradicts leaves its order, its members plain (`src/lib/concepts/concept-set-name.ts ›
  orderedMisfits`; [P9h5 part B, SYS10-8] members sharing a POS stay as alternatives of one position, its line the first any of
  them starts on, the bound max(SIZE, distinct positions); the set's cap and status count distinct positions, a missing one
  partial, `› overPositionCap`, `› setStatusOf`; [integrator] a member at a shared POS whose anchor prints another step number
  is misnumbered, no fork, and leaves, `› printedStep`); [P9h5 part B, X4 (b), X8] a Theory's TYPE-classification fact files
  under its never-core facet `classification` (`src/lib/concepts/concept-facts.ts › KIND_FACETS`, set by
  `src/lib/concepts/concept-build-reduce.ts › reduceBuild` whatever FACET the builder wrote: run 11's gap:0 lost the Kern's six I–IV
  facts at `facet:definition`), Clinical gains `example` and Method `criteria` and [P9h6, run-13 S2] `steps` (TYPE step or sequence: a printed process, model
  or chain as ONE ordered SET, after `logic`; run 13's construct:0 had no Method line to file p23's Forschungsprozess under),
  none of them core (`› CORE_FACETS` unchanged); rule 14 of
  `src/lib/prompts/quiz-concept-build.prompt.ts › CONCEPT_BUILD` lists every KIND's facets for a gap call, the family blocks the
  new ones (DE and EN); [P9d] a set is named as its page prints it,
  `› printedSetName` ([P9h5, SYS10-5] matched without its own parenthetical and kept whole where the page prints it so,
  `› printedWhole`: run 10's „… im Forschungsprozess (bei Experimenten)“; a parenthetical naming a member is dropped; [P9h5 review,
  FID-6] never a running title — one ≥ 4 slides carry, `› runningTitles` — while the heading or the unit's name is none: run 11's I–IV
  typology was „Psychosomatik“, the deck's name), and a builder NOTE doubting a transcript
  is a run warning); the tier settle („Stufenabgleich“ below);
  `src/lib/concepts/concept-verify.ts › planBatchVerifyTasks`, `› reduceVerify` (SUPPORTED needs
  its quote on the page — [P9d] a bullet marker at a line join read as the join,
  `src/lib/concepts/concept-anchor.ts › quoteOnPage` — and the slots covered, [P9d] on the fact's
  anchor with its heading when a widened quote holds the anchor and fails, [P9g] or a quote cut from
  it names the claim, `src/lib/concepts/concept-verify.ts › slotCheck`; an example's claim is its plain
  text, `› claimTextOf` — [P9g revert, run 6] the „z. B.“ mark cost p18 —; a canary
  called SUPPORTED voids the call's SUPPORTED; a dropped core fact earns its Kern one repair build, [P9h3, R4a] only while
  the Kern keeps no verified askable core: run 8's p18 remark cost 2 calls), `src/lib/concepts/concept-verify-canaries.ts ›
  makeCanaries` ([P9d, live-run Must 2] never a claim that stands on its page, a qualifier dropped
  only when restrictive — [P9e, Should 2] never a threshold restating its subject's condition,
  `concept-fact-conflicts.ts › definesCondition`; the rerun leaves out the tripped canary's type and
  source fact).
- **Card, graph** — `src/lib/concepts/concept-typed-card.ts › renderTypedCard` (teachable facts
  only; `› legacyCardOf` for `Concept.card`); `src/lib/concepts/concept-graph.ts ›
  validateEdges`, `› mergeDecisions`.

## Stufenabgleich (settle)

`docs/concepts-settle.md` (split along the size cap, P9h4).
