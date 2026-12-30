# Konzept-Lernen — grading an answer (engine `team`)

How code reads a typed answer and how it holds the LLM graders to their quotes. [owner, 2026-10-23] In a Runde every
typed answer is the AI's: code's reading below is its hint and the ground of „Ich meinte das“, the micro-grader's VERDICT
the grade („gut genug“, `src/lib/concepts/concept-attempt-grade.ts › gradeAnswer`); only a tap (a single choice, a
ticked case — `docs/concepts-format.md › "Fall zum Ankreuzen"` —, a statement without a reason) and „Weiß ich nicht“ stay code's. Split from
`docs/concepts-items.md` along the size cap (P9h4); families, selection, the graders' roles and the
Runde: `docs/concepts-items.md`; author roles: `docs/concepts-item-authors.md`; the item suites:
`docs/concepts-items-suites.md`.

## Code-Bewertung

`src/lib/concepts/concept-match.ts › gradeTerm` on the spelling of
`src/lib/concepts/concept-term-forms.ts`: `normalizeDe`, articles off, names folded, ordinals as
digits („Fehler erster Art“ = „Fehler 1. Art“), comparison signs kept (only „=“ is noise),
distances on `phoneticFold`; `FUZZY_EDITS` allow typo-class edits only in 5–8 letters
(Kalium/Kalzium never pass); words copied from the cue are dropped first. An `OPTIONAL_HEADS`
noun may be missing only as its own word or hyphen part („Wilcoxon-Test“, not „Anpassungstest“),
on one side, leaving ≥ 4 letters (K-B4). [P9f] A word in the other number (-e/-en/-n, the shorter
≥ 5 letters: „Varianz“ for „Varianzen“, „Rasch-Modell“ for „Rasch Modelle“; „Rang“ never „Range“)
is one edit; a lexicon term spelled so is the key's own, any other term stays a rival, a negating
prefix behind the fold a minimal pair. A key joined by „und“ or „+“ may come in any order
(„Standardabweichung und Mittelwert“ for „Mittelwert + Standardabweichung“).

- **One refusal per answer**, checked after the exact forms and before any fuzzy accept: hedge →
  minimal pair → number → closer term. „Standardfehler“ for Standardabweichung is a minimal pair
  (`CONFUSABLE_SEED`; the closer term is carried), „Standardfehlr“ a closer term; a closer term
  must lie within a third of its letters or be named, and only the key written exactly shields
  it: „Kovariate“ for Kovarianz is a closer term, never a 2-edit typo.
- **Numbers** by value and sign (−0,5 = -0.5, .91 = 0,91, „1 bis 3“ = „1–3“; „p > .05“ is no
  „p < .05“); a statistic's symbol may stand before a number key („r = .91“, „α = .05“); a unit
  only when the cue asks. **Persons** (K-B6): all required authors correct („Pearson & Filon“), a
  subset partial, a co-author alone wrong, another lexicon person a closer term. The key beside a
  term of another slot type („Median (Spearman)“) is no hedge and no match: „Ich meinte das“.
- **KEY_ALT** (P8b, `TermKey.keyAlt`, a list member's `keyAlt`): the request-language term of a
  foreign-language key is one more key form under every rule above (its seed partner is a minimal
  pair); a result shows „KEY_ALT (KEY)“ (`› keyDisplayLabel`, per member for a list),
  `› keyFormsOf` lists every form a cue or header must not show, and the module lexicon carries
  the KEY_ALT of live and holdout reverse cues and list members as forms of their fact's term
  (`› keyAltsByFact`), so another key's translation is a closer term.
- `› termsInText` finds terms inside a quote (the `assign` element, K-D3).
- [P9f] `› nearMiss`: a `no_match` sharing a content word of ≥ 5 letters with a key form (not
  echoed from the cue, not behind „Non-“) is `pending`; `concept-attempt-grade.ts › gradeAnswer`
  sends it to grader_micro, so code never fails or passes it alone. [P9h6, run-12 S3] So does a one-word answer that is a key
  word's compound head (`› COMPOUND_HEAD_MIN` letters behind a modifier of ≥ 3, never a negation: „Serum“ for „Blutserum“
  pending, „Responder“ for „Non-Responder“ wrong); a set sibling's closer term is final only when his answer would grade correct
  for it (`concept-match-world.ts › codeFinal`: „weiße Blutkörperchen“ for „Leukozyten“ pending, „rote Blutkörperchen“ wrong).
  [owner, 2026-10-19] Every other `no_match` went to grader_micro too (its match kept wrong, so a micro „falsch“ still offers
  „Ich meinte das“ — [owner, 2026-11-01] for a slip of the key only, `concept-keyed-grade.ts › overrideAllowed`): the Entwicklungspsychologie test's „Mukoviszidose“, „reinerbig“, „mischerbig“ were final „falsch“;
  [owner, 2026-10-23] now every key does; [owner, 2026-11-01] code's reading never reaches the model — no closer term or minimal
  pair of code's in CONFUSIONS, only the concept's partners (`src/lib/grading/team-grade-micro.ts › MicroEntry`); a number
  key takes only its value (the prompt's term rule: another value is wrong, never a typo).
- [P9g, fifth run Should 3] `src/lib/concepts/concept-match-shapes.ts` (split off with P9f's
  number fold): a rounding word right before a number is no word („ca. 120 Tage“, `› ROUNDING_WORDS`;
  „ca. 12 Tage“ stays the number refusal, two numbers stay two, „über“, „mindestens“ are bounds); a
  bare number key takes „%“ („11 %“ for „11“). [P9h2, K7] A bound word before a number is its sign on both sides
  (`› withBoundSigns`: „unter 50“ = „< 50“, „über“, „kleiner als“, „unterhalb“; run 7's L42 refused „unter 50
  Kopien/ml“), a unit with „/“ takes „pro“ or „per“, and an arrow key answered in direction words is correct
  (`› statesArrow`: L36 „↓“ took neither „erniedrigt“ nor „sinkt“). [P9h2 review] The comparatives of age, time and
  frequency are signs too („länger als“, „jünger als“); a bound code cannot read („ab 65“, „tiefer als 30“) before the
  key's number is never the number refusal (`› unknownBound`); an arrow answer passes only with nothing beside its
  direction but stop, degree and cue words (an alternative, a no-change or hedge word stays wrong); a number key's
  „lang“ claims nothing. `› nearMiss` also routes a one-word answer of a key
  word's stem (≥ 8 letters shared, each tail ≤ 4: „…hemmer“ for „…hemmung“, `› stemSiblings`) and a
  „none“ answer to a key that says none (its class from the cue: „kein Antigen“; „weder A noch B“;
  `› saysNoneTo`), the key's number behind an unread bound (`› boundUnknownTo`) and an arrow's state („niedrig“ for „↓“)
  or its direction among other words (`› arrowNear`). [P9h3, R3] An arrow term key („Ferritin ↓“) reads by its term when
  the cue states the direction, where a same-noun „X n/↑“ is no closer term (`› arrowTermAnswer`); a numbered frame's member
  („Typ-I-Allergie“) by its number in either spelling with its tail or the cue's class beside it
  (`src/lib/concepts/concept-match-frames.ts › framesKey`; its short name is held headless, so „Typ-I-Fehler“ stays
  wrong; under a compound of its class `near`: pending); a negation before a key word is never dropped as a cue echo
  („nicht Typ I“, `concept-match.ts › gradeTerm`). A title of the key's unit its fact prints by the stem is a pending form
  (`docs/concepts-item-checks.md`).
- [P9h4, SYS-4] A one-letter label is a word of its own (`src/lib/concepts/concept-term-forms.ts › withoutArticle`: only
  the English article „a“ goes, „a priori“ stays): „Blutgruppe B“ for „Blutgruppe A“ is a minimal pair (`› labelSwap`;
  „Hypothese B“ for „Hypothese A“ alike), the key's label alone is correct and another's wrong
  (`src/lib/concepts/concept-match-frames.ts › labelAnswer`; „Typ 1“ = „Typ I“; frames read labels 0–99 and letters,
  `› letterFrameForms`, and a letter-framed list's members their short names, `concept-keyed-grade.ts › numberedForms`),
  and the letter O for a zero is `no_match` — [owner, 2026-10-19] the micro-grader's, his override open — unless a deck-specific ACCEPT form
  allows it ([review, COR-4] an l for an I alike: `› lookalikeLabel`); a swap needs the key form's own one-letter, Roman or
  number label, the answer's two letters only holding it („AB“ for „A“; never „D negativ“ for the lent „Rh negativ“); a
  polarity sign after a word is its word (`› withPolarity`: „Rh-“ = „Rh negativ“, „Rh+“ its contrast); a key lends its own
  lexicon term's forms no other term claims (`concept-match-world.ts › keyWorld`: run 9's L20 „negativ“ takes „Rh-“), [review, COR-3]
  only a term labelled by the key's side (a member's SUBJECT never answers its VALUE key); [review, GEN-1] a lone „à“ is a PDF's arrow
  (`› textTokens`: Statistik I's „à Unabhängige Variable (UV)“); an echoed compound part of the cue goes (`› readingsOf`:
  „Rhesus-negativ“ under „Welcher Rhesus-Status …?“); no closer term amid the cue's words, and without a word of ≥ 3 letters
  only an exact one (`› closerTerm`, `› keyAmidCue`: „Variable-UV“ under „Welche Variable …?“).
- [P9h4, SYS-7] Ranges and numbers in words read as numbers („zwischen 5 und 12 Tagen“ = „5–12 Tage“, an inflected unit;
  `src/lib/concepts/concept-match-natural.ts › withRanges`, `› withNumberWords`, `› unitTwin`); „nach oben/unten“ and
  „runter“ are directions and „vermehrt*“ is up, „von oben nach unten“ none (`concept-lexicon.ts › DIRECTION_UP`,
  `› DIRECTION_DOWN`, `› NO_DIRECTION`); `› nearMiss` also sends a shared root, the key's initials and a number word to the
  micro-grader (`› rootShared`, `› initialsOf`, `› numberWordTo`: „Mittelwert“, „SD“), never an O for a zero nor another
  member's label at its end ([review, FID-3] `concept-match-frames.ts › otherTrailingLabel`: „Gruppe B“ for „Versuchsgruppe A“); a compound
  head beside a cue modifier counts only for a multi-word key, so run 9's „Plättchenhemmung“ and every judged counter-answer
  of runs 7–9 stay wrong. Persons: `src/lib/concepts/concept-match-persons.ts › gradePersons` (split along the size cap).
- [P9h5, SYS10-2] The key's own inflection is read before any closer term (`concept-match.ts › gradeTerm`,
  `src/lib/concepts/concept-match-natural.ts › ownFormOf`, `› ownInflection`, `› wordForm`): a label, KEY_ALT or ACCEPT form
  word for word in his number or inflection (a pending form never), no minimal pair and no other term's own spelling — only
  number endings changed is correct („latente Variablen“), any other inflection takes no closer term and goes at least to the
  micro-grader (a typo accept may still pass it; P9h4's „Alphas“ stays pending); a cue word in another number or case is an
  echo, never a key word's twin (`concept-match-world.ts › readingsOf`, `concept-match-natural.ts › cueWordsOf`: R5's „kategoriale
  Variable“ under „Wie nennt man Variablen …?“; `concept-match-frames.ts › keyAmidCue` alike); no closer term is the key's own
  unit, class or sub-unit (`concept-match-natural.ts › ownTermsFor`: L19's „intraindividuelle Variation“ beside „Inter- vs.
  intra-individuelle Variation“), and the key is as near as its words the cue does not echo (`› withoutCueWords`: L21's
  „abhängig“ is no nearer „unabhängig“); `› nearMiss` shares a hyphen compound as one word. With the keys' „X-e H“ forms
  (`docs/concepts-items.md`) run 10's natural L6, L8, L27, L28 and R5, R7, R8 grade right, L19 pending, every counter wrong („latente Variable“ for
  „manifest“ a closer term) but L21's „abhängige Störvariable“, pending: its old wrong was the key's own adjective as a closer
  term. [P9h5 review, FID-2] A twin form's head noun is no key word (`concept-match-natural.ts › keyWordsOf`,
  `concept-head-names.ts › twinHeadOf`): the cue may still echo it, so on the keys P9h5a drafts „binäre Variable“, „Variable
  dichotom“, „stetige Variable“ and „Skala ordinal“ stay right, as list lines too. [P9h5, SYS10-13] Two edits that change a word's
  first letters (`src/lib/concepts/concept-term-forms.ts › frontSwap`, `› FRONT_LETTERS`) make another word, a minimal pair:
  „quantitativ“ for „qualitativ“ and back wrong, „qualitatv“ right, letters only dropped as before („Intoleranz“); [P9h5 review,
  FID-1, COR-3] counted in two spellings, the fewer edits winning (`› frontEdits`): as normalised and as written, an umlaut one
  letter and „qu“ „kw“ — „Hüpothese“, „Nullhüpothese“, „Stöchprobe“, „kwalitativ“ are typos, and a typo's „oe“ no umlaut —, the
  front cut before the phonetic fold („Imtellegenz“ a typo). Open: the decided
  rule's deck/lexicon half (a word of the deck within two edits is a minimal pair) is not built — a derived word the deck
  prints („signifikant“ for „Signifikanz“, one edit, right today) would close its override; a lexicon term is a closer term already.
- [P9h5 part B, X1, X12; call 5 of the eleventh run] The key's world, his readings and the refusals moved along the size cap to
  `src/lib/concepts/concept-match-world.ts` (`› keyWorld`, `› readingsOf`, `› closerTerm`; [review] the number refusal on to
  `src/lib/concepts/concept-match-numbers.ts › numberRule`, `› numberWords`). A closer
  term is code-final — wrong — only as a set sibling (a lexicon term of the key's own list: `LexiconTerm.setId`, which
  `src/lib/concepts/concept-module-lexicon.ts` now stores, or that sibling's own unit), a minimal pair or another code
  (`TermMatch.closer.final`); `concept-match.ts › nearMiss` sends every other closer term to the micro-grader, its refusal and
  closer kept (run 10's six W items; run 11's L19, L22, L31, L35, 25 of its counters, none of them newly correct), and an answer
  equal to a part of a key name (`concept-match-world.ts › keyPartials`: „Varianz“ of „Varianz (Streuung)“; never without a label
  or number, never half of a joined key; [P9h5 review, FID-5] nor the bare name before a trailing attribution,
  `src/lib/concepts/concept-match-frames.ts › partialsOf`: „Holy 7“ of run 11's „Holy 7 nach Alexander“, „Rho“ of „Rho nach Spearman“
  — never „nach der Intervention“). The item's own unit (`MatchContext.ownUnit`, the reverse item's `conceptId`, passed by
  `src/lib/concepts/concept-attempt-grade.ts › gradeAnswer` and the solve check `src/lib/team/team-item-acceptance.ts › judgeSolve`)
  is no closer term or hedge rival: its name with a theory head swapped, added or dropped is a key form
  (`src/lib/concepts/concept-match-shapes.ts › theoryTwin`: „Stichprobenmodell“ for „Stichprobentheorie“, run 11's L19, L30), any
  other form of it pending; a form the world adds (own unit, „X/ Y“, compound, code) beside other words is pending in `gradeTerm`.
  A label „X (Y)“ whose Y is an abbreviation or a code names X and Y (`src/lib/concepts/concept-code-labels.ts › abbreviatedName`:
  L35's „BSS“, L6's „F45.4“); a genitive is its compound and back (`concept-match-natural.ts › genitiveCompounds`: „Phase der
  Resistenz“ = „Resistenzphase“, „Fixierung des Symptoms“ = „Symptomfixierung“, L1). Codes (`concept-code-labels.ts › codesIn`,
  `› codeKey`): „F 45.4“ = „F45,4“ = „F45.4“, „DSM-V“ = „DSM-5“ (`› romanCode`); a code he writes other than every code of the
  key is a minimal pair („F45.3“, „F45.40“ for „… (F45.4)“) — [P9h5 review, COR-1, GEN-B1] only a code of the key's own system (a key
  code's letters, `concept-match-world.ts › ownSystem`) beside no key name (`concept-match.ts › namesKeyBeside`): „H1“ for „Nullhypothese
  (H0)“ is one, „(ICD-10)“, „SPSS 27“, „G1 und G2“, „Nullhypothese, nicht H1“ are context (pending), and a code-only term of another
  system is no hedge rival (`› hedged`); an Arabic label 1–12 also counts in Roman numerals unless another term
  holds it (`› romanLabelOf`). [Integrator] The Reader's twin test reads the same code contract
  (`src/lib/concepts/concept-twin-names.ts › codeOf`).

`src/lib/concepts/concept-keyed-grade.ts`: `› gradeSet` (each line against the members with the
module lexicon, so a line nearer another term is an intrusion, never a typo: „Likert-Skala“ among
the Skalenniveaus; lines split on newlines, „;“, „,“, inline list numbers, and „und“, arrows or
„/“ where the whole is no member; [P9f] commas inside parentheses never split, a trailing
parenthetical may stand beside a member's name unless it names another, a numbered frame's short
name counts („Typ I“, „Typ 1“ for „Typ-I-…“, `› numberedForms`); [P9h2, K5] a numbered frame's members count by their
VALUE names: a member's number (its `frame`) is a tag — never a hit, never an intrusion, and another member's number blocks
the line —, so „Typ I…IV“ alone is wrong, and a name beside an aside counts (a parenthetical either way, either side of
„:“, „=“, a spaced dash or an arrow; `src/lib/concepts/concept-set-lines.ts › asidesOf`, `› splitSetAnswer`); [P9h3, R3]
members whose names end in one word the cue names count by their heads too („mikrozytär“ for „Mikrozytäre Anämie“,
`› tailHeads`: run 8's L28); [P9h5, SYS10-3] a run of as many comma pieces as a member's comma-bearing label that grades as
that member stays one line (`› splitSetAnswer`'s `whole`: run 10's box „Wundern, Raten, Fragen“ was three misses); order by
longest increasing subsequence; [P9h5 part B, X2; call 6] a head his cue names comes off the members and off a line read
for a member without it (`› cueHeadOf`: „Phasen“ → „Resistenz“), the members' genitive and compound forms count, arrow-joined
members split (`› arrowPieces`), and a lexicon term of the recall's own list (`LexiconTerm.setId`) is neither hit nor intrusion —
a member outside a limited ordered run, an unmerged alternative (SYS10-8): run 11's L33 panels („Alarmreaktion,
Resistenzphase, Erschöpfungsphase“, „Phase der Resistenz …“, arrows, numbered, comma) 3 of 3, a swapped order partial;
[owner, 2026-10-23] a Runde's list goes to the micro-grader whole, ONE TYPE list entry with every member an
element (`src/lib/grading/team-grade-micro.ts › microElements`), its VERDICT the grade and its present marks the member hits
(`src/lib/team/team-grade-reducers.ts`' micro grader rewrites `codeResult`; a member the reply has no line for keeps code's exact hit
on a correct VERDICT); code's near lines (P9h5 FID-4: a stem or compound head shared with one open member) and loose lines
(2026-10-19) left with their folds and claims (the owner's Entwicklungspsychologie test had code's „falsch“ stand on „passive /
evokative / aktive Genotyp-Umwelt-Korrelation“); [P9h5 review, FID-6] a Roman count splits as „1. … 2. …“ does, undotted from „I“ on too (`› splitSetAnswer`), and an
alias-list label's parts are its names (`› tailHeads`, `› aliasPartsOf`: „Streuung“ for „Streuung/ Dispersion“); [P9h5 review,
GEN-B4] an elliptical coordination takes its last word's tail (`› ellipsisTail`: „Inhalts-, Kriteriums- und Konstruktvalidität“),
a head counts in a Latin plural or with 3–4 letters („Stadien“ / „-stadium“, „Maße“ / „-maß“; `concept-match-natural.ts ›
wordForm`, `concept-set-lines.ts › headOf`) and as the labels' compound tail a cue word opens with (`› titleTail`: „Skalenniveaus“
over „-skala“); English „levels of measurement“ names no „scale“ and stays a miss; [P9h6, run-12 S2] a line only numbering
members — a number tag, or a range of the frame's numbers after its head words („Typ I–IV“, „Typen I bis IV“, "Type I through
III"; `src/lib/concepts/concept-numbered-frame.ts › numberRange`, `› numbersOnly`), [P9h6 review GEN-6] or an enumeration of them
(„Typ I und Typ II“, „Typ I, II und III“, "Types I and II"; `› numberList`, one line by `› withNumberLists`) — marks them `labelled`: never a hit, it lifts a
list with no intrusion to partial, never correct (`concept-set-score.ts › scoreSet`); a member's
own frame term is no intruder: run 12's L21 label panels wrong → partial; [P9h6, run-13 S5] a trailing bracket naming a second member credits
it too (`concept-set-lines.ts › bracketPair`: L18's „kategorial (Sonderform: dichotom/binär)“ 4 of 4), never one holding a
hedge, contrast, negation, comparison word or number („(oder dichotom)“, „(im Gegensatz zu metrisch)“ as before) — [P9h6 review
GEN-2] and only where the slide prints the nesting: a hierarchy word in the bracket (Sonderform, davon, inkl.) or a member the list
draft marks `nested` (its lead is not its own label, `src/lib/quiz/team-items-context.ts › nestedMember`), never a gloss („(= …)“,
„(d.h. …)“, „(sog. …)“, „(auch …)“, „(…?)“), never in an ordered recall (two steps merged in one line); [P9c] correct at
`src/lib/concepts/concept-memory.ts › setHitsNeeded` hits — every member of an ordered set or of
one below `memory.setMissAllowedFrom`, else one miss allowed; the blind solver every member;
partial is a miss), `› gradeChoice` (by option index; the serve maps
his letter), `› gradeVerdict` (a tap alone code's; [owner, 2026-10-23] with a reason the micro-grader judges both, TYPE reason),
`› gradeNumber` (`› readNumbers`: the value assigned to the field's label, df and a p-statement aside; two values never count; a more precise answer rounds to
the key's printed precision), `› overrideAllowed` („Ich meinte das“ only after `no_match`, code's or — [owner, 2026-10-19] — the
micro-grader's „falsch“ on it, `concept-attempts.ts › overrideAttempt`; a wrong
order alone never; [owner, 2026-10-23] the Runde reads only `allowed`, no refusal line is shown; [owner, 2026-11-01] only
for a slip of the key or of a member he missed — `src/lib/concepts/concept-override-slip.ts › withinSlip`: a third of its
folded letters, at least 2, a form of ≤ 3 letters exactly, an article off, a lookalike label; a list's slips must let it
pass —, else `far`: a speedrun's „asdf“, „keine Ahnung“, another word keep the AI's „falsch“, Einspruch checks).

## LLM-Bewertung

- `src/lib/concepts/concept-quote.ts › verifyQuote`: windows on word edges; edits fix typos,
  never meaning — numbers, comparison signs, negation, opposed directions, contrast, confusable
  and negated words („insignifikant“) stay; word by word a typo at most („stark“ never verifies
  „schwach“), and only an article or copula may be added or dropped. `› verifyPageQuote` checks
  claims against PAGES. [owner, 2026-10-19] A fragment needs two words in an answer of more than three, except in a term,
  list or calc grade (`concept-verdicts.ts › decideMicro`'s `shortQuotes`), where the key IS one
  word — „die Erbanlagen, also …“ lost its quote „Erbanlagen“ and was „falsch“ (7 of 16 right term answers in the test).
- `src/lib/concepts/concept-verdicts.ts › decideDeep`: code checks every quote and decides the
  `assign` element, RECALL and the clamped MASTERY; [owner, 2026-10-23] the model's VERDICT is the pass (a pass: RECALL ≥ 1,
  OP pass, no RETRY; code's pass rules only without one); PROBLEM → void, no MASTERY → ungraded
  (O4). `› retryFor` covers missed or page-contradicted core elements; an OP-only fail gets no
  RETRY (its route is the remedy). `› decideMicro` (the VERDICT), `› combineChain` (every element id by step),
  `› deriveErrorRoute`. [owner, 2026-10-20] The micro-grader may mark an element partial (part of its meaning, a required part
  missing or too general; never for a term): without a VERDICT a verified partial mark makes the answer partial, never correct
  (`› microVerdict`). The owner's test: half-right answers 9 → 18 of 25 „teilweise“ instead of „falsch“, right answers
  marked down 4 % → 2 % (the list fix too), so the mark costs no right answer; scheduling counts only correct either way.
  [review 2026-10-24] Without a VERDICT a statement's tap decides first (`MicroGradeInput.tap`): a wrong tap wrong, a right
  one correct unless its reason holds a wrong mark — as the prompt's reason rule, which never marks a right tap down for a
  thin reason.
- `src/lib/concepts/concept-feedback-card.ts › renderDeepFeedback` ([owner, 2026-10-23] stored with the grade, never shown:
  „Prüfen“ shows the slides only, `docs/concepts-runde.md`) fails closed: labels in
  feedback-parse's grammar (bullet, bold, heading), lines outside a section, a second mastery line
  or good-answer section and any other mastery percentage dropped; each „Fachliches Feedback“
  bullet or prose line checked with its wrapped lines (`› modelLineKeeper`, the line check the
  graders pass in).
- `src/lib/concepts/concept-verdicts.ts › needsAudit` (deterministic by attempt id, rates from
  `audit`; rule c only for the pass that climbs into or completes depth 4, by `passesSoFar`),
  `› resolveAudit` (disputed = void for memory and depth, K-D7; [review 2026-10-24] two AI verdicts only: an audit reply or a
  primary grade without a readable VERDICT, `answerPayload.grade.verdictMissing`, settles as absent, a plain single pass),
  `› appealAllowed`,
  `› acceptAppeal` ([owner, 2026-10-23] the appeal's VERDICT: raise → correct or pass, lower → wrong or fail, keep;
  PAGE_SUPPORT counts only with his claim quoted and its page quote on a page; a raise keeps a present re-mark code could not
  verify present, as `› decideMicro`). A key's, list's or calculation's appeal reads its grade's micro elements, their facts and
  pages (`src/lib/grading/team-grade-io.ts › appealContext`, each GRADE line with its slide or Musterlösung quote), and
  [review 2026-10-24] its entry's TYPE, a statement's KEY and an ordered list's ORDERED in QUESTION (a choice against the KEY
  is never a raise). A raise withdraws the answer's confident error, a confirmed one's `highConfError` too.
