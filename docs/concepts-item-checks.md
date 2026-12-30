# Konzept-Lernen — the authoring checks (engine `team`)

What code checks in an author's draft before a blind check sees it, and what the blind check is
given. Split from `docs/concepts-items.md` along the size cap (P9d); families, selection and the
Runde: `docs/concepts-items.md`; author roles: `docs/concepts-item-authors.md`; grading:
`docs/concepts-grading.md`.

## Autorenprüfungen

Checks 1–8, 10, 13, 14 in `src/lib/concepts/concept-item-checks.ts` (check 1's leaks and the core
cues since P9d in `src/lib/concepts/concept-item-cues.ts`), P8b's key terms and element sense in
`src/lib/concepts/concept-item-terms.ts`, P9b's words and QUALIFIER parts in
`src/lib/concepts/concept-item-words.ts`; 9, 11, 12 in
`src/lib/concepts/concept-mutations.ts` (`› screenAcceptForms`); which checks each draft runs in
`src/lib/concepts/concept-item-drafts.ts` (`› checkCueDraft`, `› checkDeepDraft`,
`› checkClosedDraft`, `› checkStatementDraft`). An issue rejects the draft: one re-author with the
reason, then the form is unsuitable for the fact (K-R8). Decisions beyond the book:

- **Check 1:** a key word leaks as itself, inflected, cut, extended or inside a compound; a
  shared stem alone (Standardabweichung/Standardfehler) or a minimal pair (Varianz/Kovarianz)
  does not, or every contrast cue would fail. P9b: a function word never leaks, a generic head
  („Reaktion“, „Typ“) of a multi-word form never alone, and a word the cue may name (SUBJECT, a
  scope, a condition) only a value word it holds whole (`concept-item-cues.ts › valueLeaks`).
  [P9d, live-run Must 5 (b)] A set cue's own title words (set and unit name) never leak a member
  (`› answerLeaks`); VALUE words the SUBJECT or RELATION carries, a condition or place the cue names
  (`› valueFrames`) and the object of a verb RELATION the cue names with its verb
  (`› relationObject`) leak nothing; a QUALIFIER part the cue names is given, no element
  (`team-item-drafts.ts › factDraft`); a reverse cue spelling out the key's acronym leaks
  (`› acronymSpelled`, Should 10). [P9e, Should 1 (b)] A pending ALT form never leaks; a multi-word
  form's head noun leaks only beside a discriminating word of the form (`› answerLeaks`); a cue word
  that only opens a compound VALUE word („Körper“ of „Körperflüssigkeiten“) leaks nothing (`› valueLeaks`).
  [P9h2, K3] A cue word opening a compound with a VALUE word of ≥ 7 letters (the word or its inflection, then ≥ 4
  more letters) leaks it even where the cue may name it — run 7's R23 „Antiretrovirale Kombinationstherapie (ART) –
  …“ beside „immer Kombinationen“ —, never the fact's own SUBJECT or RELATION word or a named condition's, never a
  shared prefix (Standardabweichung/Standardfehler) or a minimal pair (`› valueLeaks`, `› opensCompound`).
  [P9f, fourth run Must 1] A clause VALUE's grammatical subject is the cue's to name while ≥ 2 content
  words of the VALUE stay (`› valueSubjectOf`, R7); a one-noun QUALIFIER or a cell's column leaks
  nothing only as the class asked, right after „welche/welches/which“ with a VALUE word of its own
  left (`› classNamed`, R8) — a core cue naming the column beside every row still leaks (R6, a right
  retirement), so a cell's ask names its column first (`concept-item-core-cues.ts › coreAskOf`).
- **Check 2:** a chain may name its own study (its header shows the module only).
- **Check 4:** element ids are unique within one list; a chain's steps may each start at E1
  (§7.9), so `src/lib/concepts/concept-verdicts.ts › combineChain` names them by step
  (`› chainElementId`, „S2:E1“). A chain has 2–4 steps (`› CHAIN_STEPS`); v2's deep-text rules
  run per step (`› checkChainText`: only step 1 needs 40 chars), near-duplicates on the whole.
- **Check 6:** „laut Vorlesung“ passes in closed and statement drafts only for a system fact or a
  lecture-only variant.
- **Check 10** (`› setCueIssues`): a set cue states the count (whenever the set is complete, never another),
  „Reihenfolge“ exactly when ordered, names no member and asks no member's value (`set_values`, K-B2). [P9h4, SYS-1] A
  value word asks only where it asks (`src/lib/concepts/concept-set-cue-words.ts › valueAsks`): never as a word of the
  list's title or its unit's name, a names word or one a names word follows („beschreibenden Namen“), an attribute
  participle or after a negation or „statt“; an explanation verb only as an instruction („… und beschreibe sie“), never as
  the list's own verb („Welche drei Kennwerte beschreiben …?“, „…, die … beschreiben“); a value noun only as the members'
  own („mit ihren Merkmalen“; [review, FID-2] „sein …“, or a distributive pronoun for the members in its clause: „Nenne für jedes
  der vier Skalenniveaus ein Merkmal.“, never „jedes Merkmal“), added to the names („und das typische Alter“) or heading the ask
  before the count („Welche Merkmale haben die vier …?“), never as the class the count names or a complement („Nenne die vier
  Skalenniveaus von Merkmalen.“). Run 9's redo R27 „… anhand ihrer beschreibenden Namen …“ died here at code; the count and names words
  live in the same file (`› countOf`, `› NAME_WORD_RE`, read by `concept-item-drafts.ts › numberingIn` too).
- **Check 13** (`› cueContradictions`): a cue may omit, never contradict its fact — a comparison
  sign included (`› comparisonContradictions`); at every depth but a vignette's or transfer's
  invented case; a chain step against its own elements' facts. P9b: a dropped negation counts
  only when the cue asserts most words of its scope (`concept-item-words.ts › negatedWords`);
  naming the RELATION word or a yes/no question contradicts nothing. [P9f, R5] „für“ and „gegen“
  contrast only as the same word's prepositions (`src/lib/concepts/concept-normalize.ts ›
  contrastPairs`): „Antikörper für“ meaning 'about' contradicts no „gegen“; [owner, 2026-10-20] a cue naming both words of a
  pair swaps neither (a contrast item: „Was unterscheidet einen homozygoten von einem heterozygoten Zustand?“ died as
  `homozygot/heterozygot` in the owner's depth preview). [P9g, fifth run R7] An absence word
  in the cue („das Ausbleiben von …“, „fehlen“, "lack of"; `› CUE_ABSENCE`) keeps the negation, never one that is
  itself a word of the negated scope („aus fehlenden Werten“ for „nicht fehlenden Werten“); „Fehler“ is none. [P9h6,
  run-13 S4] A reverse cue reads its fact with the key slot a gap („…“; the stored DIRECTION too when the key states one:
  R3 contradicted only its own key „Abhängige Variable“); a page's „Words (ABBR)“ add those words for the contrast pairs
  (`› spelledOut`: „der UV“), never against a word the fact prints; a scope word another slot states un-negated drops no
  negation (`› freeWords`: R5).
- **Checks 11, 12:** a distractor may hold the key inside a compound („Partialkorrelation“ for
  Korrelation), never as a word; the key option and a true statement keep the fact's comparison
  signs („p < .05“ is not carried by „p > .05“ or „p = .05“). Check 1 on a single-choice stem
  covers the key's ACCEPT forms.
- **Check 14** (`› checkModelText`): also refuses a negation outside WHY and CORRECTION unless a
  cited fact is negated; `› modelLine` puts the code line in place of a failing one.
- **Check 9:** a form that is another term's exact form is dropped naming that term.
- **Key terms (P8b, `concept-item-terms.ts › keyTermIssues`, `key_not_term`):** a reverse cue's key
  has ≤ 4 content words, and it or its KEY_ALT (read in the other language) is a term: a unit,
  concept or list name or a fact subject („X (Y)“ counts as X and Y; a dropped head noun or an
  inflection still matches); a lexicon concept, member, seed or subject-side fact key; a number
  (a digit, a comparison, a spelled-out count, a number fact's VALUE); a direction in ≤ 2 words
  (comparatives, a bias, no effect, a curve included); a VALUE its fact's RELATION names or
  contrasts („nicht verwechseln mit …“, „heißt“); a proper noun — an acronym that is the key or its
  head (never a phrase mentioning one), an upload surname with a genitive or possessive folded, an
  eponym statistic („Cohens d“, „Cronbachs α“), a possessive with a term head, in English one
  capital modifying a lower-case head ("the Flynn effect"); or a technical form — a term head
  (`OPTIONAL_HEADS` and a few more) with a modifier, or a 1–2-word key with a technical suffix
  (-ismus, -ität, -ologie, -ik; general nouns listed out). German capitals say nothing. A KEY_ALT
  over the cap is ignored: the issue always names the key. [P9d, Should 10] A reverse cue asking how
  many kinds there are is no term question (`concept-item-cues.ts › countKeyOf`, `› asksCount`);
  a key label loses counts and punctuation (`› cleanKeyLabel`); [P9h2, K7] a VALUE key printed after its own label
  („Lebensdauer: 120 Tage“) loses the lead first, and a rest opening with its one number is a number key
  (`src/lib/team/team-item-keys.ts › valueLead`, `› reverseKey`): run 7's L15 refused „120 Tage“ as a closer term and
  R3 retired for naming „Lebens…“; `team-item-page-forms.ts › pageAliases` never takes the fact's own term for a variant. [P9h3, R3] A key in a
  numbered frame with a peer of its frame (its set's members, the module's terms) takes its short name as a page form
  („Typ I“ for „Typ-I-Allergie“, as the label prints the number; `src/lib/concepts/concept-item-keys.ts › frameShortNames`:
  run 8's L5), and a SUBJECT heading a list of its parts („…bestandteile: A und B“) is no key (`› listHeading`,
  `key_not_term`, no re-author: run 8's L38 graded „Blut“ wrong). [P9g, fifth run R3] An „und“ pair whose every
  part is a term is one (`concept-item-terms.ts › keyTermKind` „pair“), as `concept-match.ts › anyOrder` grades
  its parts in any order („Anti-A und Anti-B“).
- **Homonyms (P9d, live-run Must 5 (a)):** every lexicon term naming the key's own unit — a list
  member of that label included — is the key's own (`src/lib/team/team-item-keys.ts ›
  unitTermOwners`, `› ownIds`), never another node, and so is every term of a count key's class
  („2 Lagemaße“ → a unit „Lagemaße“, `› reverseKey`); a key-bound reason (homonym, `key_not_term`,
  element sense, a key not among the candidates) gets no re-author: the form is unsuitable
  (`src/lib/team/team-item-acceptance.ts › redoFixes`). [P9e, third run Should 1 (c, e)] A unit on
  the key's page named as its SUBJECT owns the key too (`team-item-keys.ts › keyOwnersOnPage`); a
  reverse card that died for its key is asked once more as a forward card in the lecture's one
  re-author when code asks no forward of its own (`team-item-acceptance.ts › keyBoundReverse`,
  `› planRejections`, `team-items-reads.ts › forwardMayStandIn`; REJECTED shows it by its own form).
  [P9f, R1, R15] A list member keyed by its SUBJECT names the unit of that name on any page, and a
  member of the key's own unit labelled as the key is the key's own (`team-item-keys.ts ›
  keyOwnersOnPage`).
- **Rivals of the same answer (P9e, Should 1 (a), Could 1):** the title of the key's own slide, and
  of an uncovered page after its unit that prints the key, is a page form of the key only when it is on
  record as its synonym — a form the fact accepts or the key's bracketed alias on that page
  („Standardabweichung (SD)“ under „SD“) —, else `pending`: never graded right, never a heading word
  alone („Beispiel“, „Übung“; review P9E-COR-2) (`team-item-page-forms.ts › slideForms`,
  `concept-item-keys.ts › slideTitleTerms`); [P9g, fifth run L21] another slide only the key's unit
  covers adds a one-word title the key's fact prints by its stem („Stammbaum der Inferenzstatistik“
  beside „inferenzstatistische Verfahren“, `concept-match-shapes.ts › stemSiblings`), pending too —
  a sub-topic title the fact does not print still names nothing; a cell restated on another slide of the unit is one
  (`› restatesCell`); their lexicon owners are the key's own. The candidates check excuses the key's
  own classes — its unit, the unit of a list naming it — like a hypernym, and a form the key holds
  pending, never on an equivalence check (`team-item-acceptance.ts › keyClassTerms`, `› judgeCandidates`). A single
  noun the fact prints after a lower-case word, no copula's predicate, is a term
  (`concept-item-keys.ts › printedNoun`, Should 1 (d)); [P9f, R13, R29] after any word, an adjective
  and noun too, and on a transcript line as well (`KeyFact.pages`). [P9f, Should 2] An acronym's
  expansion on record on the key's pages is an accepted form, any other synonym or printed variant
  pending (`team-item-page-forms.ts › pageAliases`); the blind check excuses an AMBIGUOUS answer that is the
  key restated or expanded on its own slides (`src/lib/team/team-item-solve.ts › sameAnswerInside`; [P9g, Could 1]
  or a sibling naming a unit the lecture defines with a core word the sibling lacks, the definitions read by the
  check reducer, `src/lib/quiz/team-items-context.ts › unitDefinitions` — the run's R6; R9's second sibling still
  retires), a
  solve whose missed fact the element restates (`src/lib/team/team-item-same-answer.ts › restatesFact`, split from
  `team-item-solve.ts` along the size cap in P9h5) and a list named otherwise
  (`› ambiguityOverForms`; [P9h3, R2] never a list its VALUEs name in a numbered frame when the note's other answer is
  its numbering — run 7's L30, run 8's R4 —, whose check then gives the redo rule 4's `set_values`,
  `src/lib/team/team-item-solve.ts › numberingReason`,
  beside the MEMBERS by name); a forward cue's CONTEXT carries the definition of each unit its fact names
  (`src/lib/quiz/team-items-context.ts › definedUnits`, R2). [P9g, fifth run R5, R10, R12, R3] A candidate
  labelled as the key's numbered short form („Typ I“ for „Typ-I-…“) is the key's own line
  (`team-item-short-forms.ts › numberedShortForms`, `team-item-acceptance.ts › judgeCandidates`); a printed noun may stand alone on a
  transcript's line (a figure's label) or before „und“/„oder“ and a printed noun (`concept-item-keys.ts › printedNoun`).
- **Element sense (P8b, `concept-item-elements.ts › elementSenseIssues`, split from `concept-item-terms.ts` in P9g):** a quick cue's fact element carries ≥ 2 content
  words of its own (hedges, frequency, time-of-speaking and example markers do not count) and an
  example is never core; `concept-item-words.ts › qualifierParts` (P9b) sorts a QUALIFIER: a hedge
  and a scope („aus bayesianischer Sicht“, „Unterschied zu …“) stay in the fact's line; a
  condition or time („bei der nächsten Messung“, „für kurze Zeit“) the card names, else it is a
  non-core element; an example marker anywhere keeps a part non-core; another meaningful part is
  core only when the cue names a count (`› coreCountIssues`, `core_count`). The card may name
  scopes and conditions (quick author rule 3; `valueLeaks` frees their words). [P9g, fifth run Must 5] A line that
  only spells out its SUBJECT's acronym is a name (`concept-item-elements.ts › isExpansion`, call 2 of P9f): every
  QUALIFIER part the card does not name, an example aside, is the core it asks, and the line is core only when
  nothing else is (`team-item-drafts.ts › factDraft`; L56/L57 asked age group and prognosis while the core was the
  unasked „ALL = …“). A forward cue asks every core element: an expansion line is core only when the cue asks
  what the acronym stands for (`› asksExpansion`: „wofür steht“, „der vollständige Name“, „verbirgt sich hinter“;
  [review] „was heißt / bedeutet“ only with the acronym itself asked), and a cue asking that while the line is no
  core is rejected (`› unaskedCoreIssues`, `element_core`, a re-author may fix it).
- **Core cue (P9b; P9d, Should 6):** every core names what it asks (the CORE block's ASKS,
  `concept-item-core-cues.ts › coreAsksOf`, one keyword per core fact it asks; a Theory Kern's onset or
  timing fact is neither asked nor shown, `› onsetFact`); `team-item-drafts.ts › unitDraft` caps the
  elements to what the cue names (`concept-item-core-cues.ts › coreCueFacets`), none or an open „im Kern“
  over several facts → `element_core`. A Kern whose core facts are all gone (an overview line's is
  none) gets no core task (`src/lib/team/team-code-roles.ts › quickFollowUps`). [P9e, Could 3] A
  core asks ONE column of a table (`concept-item-keys.ts › oneColumn`, the column covering the most
  rows); a cell's ask names its column and its element reads „Gruppe A: Antwortformat A“ without the
  column word its VALUE repeats, „Gruppe A – Messzeitpunkt: T1“ when it repeats none (`› cellLabel`). Two joined questions
  (`compound_cue`) and a pasted SUBJECT (`paraphrase`) reject. [P9f, call 3] A Kern's only askable core
  fact (`src/lib/concepts/concept-fact-rows.ts › soleCoreFactOf`) is asked by its core item alone: no
  fact task (`quickFollowUps`), no FACT block in a call that holds the core (`team-items-io.ts ›
  quickIO`), no fact draft (`team-item-drafts.ts › quickDrafts`). [P9h, decision 3] A lone claim whose SUBJECT names
  something other than the unit asks that SUBJECT (`concept-item-core-cues.ts › coreAskOf`; a lone definition or
  function, a SUBJECT that is the unit or a pronoun keep the facet word), and „im Kern“ names a lone fact only while its
  ask is the facet word (`› namesAsk`): run 5's AB0 Kern, its picture cells no core (decision 2), kept one rule whose
  live cue named its SUBJECT; an open „im Kern“ cue for it fails `element_core` (run 2 retired that cue as ambiguous).
  [P9h2, K2] A two-facet core's fact that misfits its facet word — a number or a goal SUBJECT („Ziel“, „…ziel“)
  under criteria (`concept-item-core-cues.ts › misfitsFacet`) — is asked by its SUBJECT, „ ; “ between the asks
  (`› coreAsksOf`: run 7's ART „Definition ; Ziel“, where „Definition und Leitsymptome/-kriterien“ asked a therapy
  for its symptoms, R23); [P9h2 review] per fact, beside a fitting fact's facet word too („Definition ;
  Leitsymptome/-kriterien ; Ziel“), and a core cue keeps only the facts it names, a misfit by its own ask (a one-word
  ask also closing a compound: „Therapieziels“ names „Ziel“), any other by its facet word (`› coreCueFacets`,
  `› namesFacetFact`): „Antiretrovirale Therapie – Definition und Ziel?“ keeps both elements, a cue naming one of
  two misfits only that one; [K3] the CORE block's CONCEPT is that core
  fact's SUBJECT when the unit's name holds a stem of a core VALUE (`› coreBlockName`: „Antiretrovirale Therapie“).
  [P9h2, K5] A lone claim whose RELATION holds a verb of content is asked by SUBJECT + RELATION („Agglutinine werden
  gebildet“) and named only by a cue naming both, the verb as participle, inflected, noun or compound end (`› namesAsk`):
  run 7's open L9 „AB0-System – was gilt für Agglutinine?“ fails `element_core`, „… nach welcher Regel werden sie
  gebildet?“ passes; a copula keeps the SUBJECT alone. Only a fact the core item can ask counts as a Kern's only core
  fact (`src/lib/concepts/concept-fact-rows.ts › soleCoreFactOf`, `› coreAskable`: never a Theory onset): run 7's onset
  claim beside AB0's rule gave the rule a fact row beside the core row (REG-1). [P9h3, R4] Every claim whose SUBJECT names
  something else is asked by SUBJECT + RELATION, lone or not, a copula „werden“ with the participle its VALUE ends in
  (`concept-item-core-cues.ts › askRelation`, `src/lib/concepts/concept-fact-copula.ts › copulaParticiple`: run 8's
  „Agglutinine – werden – … gebildet“ asks „Agglutinine werden gebildet“), a participle the cue may name
  (`concept-item-cues.ts › valueLeaks` carries it like the RELATION); a remark only rating its SUBJECT's weight is no
  askable core (`concept-item-core-cues.ts › coreAskable`, `concept-fact-content.ts › importanceRemark`: run 8's p18
  „… am wichtigsten“ made the rule one of two, ASKS „Agglutinine ; ABO-System und Rhesussystem“). [P9h4, SYS-2] Nor is a
  count heading, a definition or claim whose VALUE only counts a list (`src/lib/concepts/concept-fact-headings.ts ›
  countHeading`; both through `concept-fact-content.ts › noCoreClaim`, the rule of every core side and the builder
  reduce): run 9's p25 „AB0-System: 4 Blutgruppen“ was AB0's sole core and its core item L33 was answered „umfasst 4
  Blutgruppen“ (trivia); a SUBJECT counting by its number („bivariat: 2 Variablen“) or a quantity („12 Wochen“) stays a claim.
- **Core stand-in (P9h2, call 1):** a Kern whose core item dies — a core rejection no redo follows
  (`src/lib/team/team-item-acceptance.ts › planRejections`' `deadCores`: the redo round's, a second one, one no
  re-author fixes), or, at the end of an upload's item work, a core form marked unsuitable before a card on its
  core facts was live, or a core item whose check degraded (`src/lib/team/team-item-standin.ts › sweepStandIns`) —
  is served by a live, unanswered card already written on a core fact, 0 calls: `› standInChoice` takes the CORE
  block's facts in order, on each the forward before the reverse, the earliest first; `› bookCoreStandIn` adds the
  Kern to the card's `targets.cores` by one CAS (a primary without an unmuted row becomes the core). The card serves
  the core row after a core recall (`src/lib/concepts/concept-item-select.ts`, `stand_in`, no need), and one answer
  moves its fact row and the core row (`src/lib/concepts/concept-memory-events.ts › standInCoresOf`, `› unitRefsOf`).
  A1: a core the first loop redoes while no such card exists gets, in the same re-author, a forward of its first
  core fact a forward may ask (`from` core, no REJECTED line; a sole or rowless T3 fact's forward books on the core row,
  `team-item-drafts.ts › quickDrafts`). Each outcome is a `KERN_CORE` line in the deciding task's warnings
  (`src/lib/concepts/concept-kern-handover.ts › kernStandInLine`, `› kernA1Line`). [P9h2 review] A booking stays
  while its card is suspended, stale or reported; once the card retires, the night books the Kern's next live card
  (`› rebookStandIns`, `team-night.ts › runPlanNight`), since the dead core's mark keeps any CORE block from being
  composed again. Run 7's ART: R23 and R31 retired while L41 was live; replayed on a copy, L41 serves ART's core row.

**Blind check** (role `item_check`, P8): no key, ACCEPT list, element or verdict reaches it;
`src/lib/concepts/concept-item-dag.ts › checkModeOf` picks candidates, options (context and
world lens) or solve. [P9d, live-run Must 5 (c)] Its CONTEXT carries one UNIT line per item — unit,
list, slide title, page (`src/lib/quiz/team-items-context.ts › unitLine`, the titles from
`team-items-reads.ts › ItemReads.pageTitles`; a line the items share stands once) — and a plain fact
whose SUBJECT only leads in with its unit's name renders with it (`concept-facts.ts › renderFact`'s
`unitName`); an ambiguity whose rivals all sit inside the single core element retires nothing
(`src/lib/team/team-item-acceptance.ts › ambiguityInside`). Rule 3 COMPOUND of
`src/lib/prompts/quiz-concept-item-check.prompt.ts › CONCEPT_ITEM_CHECK` [P9d] counts as ONE task a
core question listing its core's parts (Should 6) and — beyond the decision, OPEN for the
orchestrator (review P9D-FID-11) — a counted question on the parts of ONE fact („Nenne die zwei
Folgen …“; the live run judged its L19 garbled, so the half may be dropped).

[P9h4, SYS-3] Each CONTEXT fact line shows the slide section its anchor sits under (`src/lib/concepts/concept-page-sections.ts ›
sectionOf`: the heading over it, else the page's title; [P9h5, SYS10-5] on a text page the nearest list head over the
anchor's bullet run — ≤ 3 wrapped lines and 12 words without its asides, a noun phrase or lead-in, never a sentence, a comma,
a claim or a footnote's line (`› listHeadOver`, `› headText`: run 10's p28 „Zwei Möglichkeiten der Rolle von Variablen im
Forschungsprozess (bei Experimenten)“, so R9/R11's „Experiment“ is the slide's word); in a transcript a „:“ line labels only
its next line or the bullet run right below it and a section word heads only a bullet line (p23's flowchart gives F18 and
F22 none); a section word between labels of its run beside another lone section word heads nothing (a list of sections:
„Gliederung ⏎ Definition ⏎ Interpretation ⏎ Berechnung“) — [P9h5 review, COR-2] over its content it keeps heading it
(„Varianz ⏎ Definition ⏎ Mittlere quadrierte Abweichung …“) —, and an anchor right under a bullet it does not continue gets
none; null where the walk cannot tell; attached by `team-items-reads.ts ›
factsWhere`, read through `team-items-context.ts › factSectionOf`): a heading the line does not show stands in front
(„Symptome › …“), and a „SUBJECT: VALUE“ fact of no list carries its facet word — the lead its anchor opens with, or a
heading naming what the VALUE is (`› sectionLine`, `concept-page-sections.ts › anchorLead`, `› facetHeading`), never a word
its SUBJECT or line holds: run 9's p49 line reads „Anämien · Folge: zu geringe Transportkapazität für Sauerstoff“
(`concept-facts.ts › renderFact`'s `facetWord`); [P9h6, run-13 S5] a list member's line shows the lead its anchor opens with
before its SUBJECT unless it is the member's own label (`› sectionLine`'s `memberLead`: „Sonderform: dichotom/binär — nur 2 …“;
R2 had retired OFF_CONTEXT on the slide's own word). Code's solve judgement (`team-item-acceptance.ts › judgeSolve`,
`team-item-solve.ts` §3) excuses a core recall's AMBIGUOUS whose answer's USES cover every element and whose note cites only
facts in other sections than its elements', all known (`› outsideCoreList`: run 9's R25 and R33 retired for p49's „Folge“
line beside the three „Definition“ lines; run 8's R16, rivals in its rule's own section, stays retired; [review, COR-1] so
does a rival on the asked unit or SUBJECT — a definition, or a fact on an element's facet — in another section), [SYS-6] a
COMPOUND of a forward cue joining two asks of one fact, the check's USES that fact alone and its note citing no other
(`› oneFactCue`: R1, R2, R20, R21; [review, FID-1] „Was ist … und wer zeigte es?“ answered from two facts stays) and an
OFF_CONTEXT only about a line its slide breaks off, said with a break-off verb („bricht … ab“, never „unvollständig“ alone;
`› truncatedLineOnly`: R31, run 8's R7; R19's note also names a cue word the CONTEXT lacks); a bracketed
phrase of a note counts as quoted (`› notePhrases`, read by `› ambiguityInside`: R21). The prompt says the same: two
questions ONE fact line answers are one task (rule 3), a line broken off as the slide prints it is its wording (rule 4),
the same fact in other words or more precisely is no second answer (rule 5). [owner, 2026-10-20] own_example and vignette rules: `docs/concepts-items.md › "Autorenprüfungen"`.

[P9h5 part B, X9] One bracket or quote pair right around the key is its word boundary (`src/lib/concepts/concept-item-keys.ts ›
printedNoun`: run 11's p15 „… Bereitstellung (Sympathikusaktivierung)“ retired R2/R3 key_not_term); a from-reverse redo shows
the dead card by its form and reason only, „- reverse: - — <reason>“ (`src/lib/quiz/team-items-io.ts › rejectedLines`: R16 kept
R13's dead frame and retired OFF_CONTEXT for its words); check 8 ignores a copied run inside the card fact's own SUBJECT
(`src/lib/concepts/concept-item-checks.ts › copiedRun`'s `own`, passed by `concept-item-drafts.ts › checkCueDraft` for every cue
form but the study brief: R22/R23 died „paraphrase“). [X13] A bracket opening with „oder“, „or“ or „bzw.“ offers the phrase
before it too (`src/lib/team/team-item-solve.ts › notePhrases`), and `› insideCoreElement` (behind `ambiguityInside`) and
`› sameAnswerInside` read a set member by its own line — SUBJECT, RELATION, VALUE, QUALIFIER — never its „Set · “ head
(`src/lib/team/team-item-same-answer.ts › ownLine`): run 11's L15 and L44 retire on their stored notes, run 9's R21 shape stays
inside. [SYS10-12] A list recall (FAMILY set_recall) or a study brief is one task (`› oneTaskForm`): never its COMPOUND, nor an
AMBIGUOUS between its own parts (`src/lib/team/team-item-solve.ts › ownPartsOnly`: run 10's R16, R13); rule 3 says so (DE and EN).
[X5] One concept under two unit names — a twin by one term's names or by ≥ 3 shared labels ([P9h5 review, GEN-B3] ≥ 80 % of each list,
units of one deck, names sharing a word, a compound head or a number: „t-Test“ / „Varianzanalyse“ listing one set of assumptions are
none) (`src/lib/concepts/concept-twin-names.ts › twinUnitsOf`, `› sameTermNames`) — and an alias-list term naming the key are the key's
classes and own terms
(`› twinClassTerms` into `src/lib/team/team-item-reducers.ts › reduceCheck`, read by `team-item-acceptance.ts › judgeCandidates`;
`src/lib/team/team-item-keys.ts › unitTermOwners`): run 11's R1, R15 (7 shared labels) and R10 go live, R21 stays retired, a rival
sharing two labels still retires. [Integrator, X1] The solve check grades a reverse key with its item's own unit
(`MatchContext.ownUnit`, `docs/concepts-grading.md`).
