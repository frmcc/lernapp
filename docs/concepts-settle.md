# Konzept-Lernen — the tier settle (engine `team`)

Which fact he studies: the upload's one tier settle, the Kern hand-over and repair around it, the
refill at c2. Split from `docs/concepts-knowledge.md` along the size cap (P9h4); pages, anchors,
slots and reducers: `docs/concepts-knowledge.md`; memory rows and caps: `docs/concepts-schedule.md`.

## Stufenabgleich (settle)

`src/lib/concepts/concept-settle.ts › settleTiers` [P9b Must 1; FID-5, P9c; FID-6, P9d], pure: the
upload's ONE tier settle after the last builder, repair and gap reduce. It drops only here
(`cap:<builder tier>`, `cap_figure:`), and the same facts in any builder order get the same tiers.
The stage `src/lib/team/team-knowledge-settle.ts › withSettle` writes it row by row
(`› writeSettlement`: the facts, then each placed set's `ConceptFactSet.tier`, "dropped" for a set
without a place or without a live member); a Kern repair after it settles into the room left
(`› settleLateBuild`). [P9f, Should 1] At c2 the code refills what verification freed (`› refillFreedSlots`).
[P9g, fifth-run Must 4; call 2] A Kern the settle leaves without an askable core among its anchored and
verified facts (`src/lib/concepts/concept-kern-repair.ts › kernCoreGaps`: `concept-fact-rows.ts ›
hasCoreToAsk`, no T1 set row standing in) gets the same one repair build in group verify inside the run's call cap
(`src/lib/concepts/concept-kern-repair.ts › kernRepairPlan`, `src/lib/team/team-knowledge-kern.ts › kernRepairs`), [P9h5,
SYS10-6 (a)] its input naming each core facet it asks for (a record with an empty `factId` and its `facet`,
`src/lib/concepts/concept-kern-repair.ts › missingFacetRecords`; shown as KEY / UNIT / FACET / NOTE by
`src/lib/quiz/team-knowledge-io.ts › composeBuilder`, the NOTE the token `core_facet_missing` whose ask [P9h5 review, RULES-1]
the build prompt's REPAIR legend and rule 13 state, DE and EN), never one every build answering for the unit called EMPTY with no
fact of it filed there, and no repair when that holds for every core facet (`src/lib/concepts/concept-kern-repair.ts ›
statusReportsOf`, `› coreFacetsOf`: its pages hold no line for it — run 10's Forschungsprozess, whose uninformed repair
rewrote the same boxes), the GAP still named at the settle and c2 —
none when its core waits for his tap (a figure-pending or conflicted core fact; its pages and those
without a transcript named), after its repair, or past the cap; the settle stage warns for each such
Kern and c2 again for one still without a core (`› kernWarningsAtC2`: no core row, it misses the Kern
bar). Every warning opens with `src/lib/concepts/concept-kern-repair.ts › KERN_CORE_GAP`; measure.txt lists them
(`scripts/concept-team-accounting.ts › kernGapWarnings`). `CORE_FACETS` is unchanged.
[P9h, decision 1] First, before it ranks anything, the settle stage hands the place of a Kern without an askable
core among its kept facts (`src/lib/concepts/concept-kern-handover.ts › kernReady`: a core fact, else a set of ≥ 2
members he recalls by name filling a core facet) to the next ready candidate of its Reader part — the KERN: ja
proposals in reply order, `src/lib/concepts/concept-reader-join.ts › ReaderJoin` `kernBench` —, [P9h2, K4] by bench
place, a unit on the first part's bench only, none whose pages lie outside the part; once every Kern had its own part's
turn, the best ready one of any part (a fact core before a set row only on a tie): replayed on run 7, Rh ready would
have cost the allergy Kern; never to a Kern, a likely repeat, a unit he locked or one with a
committed card (`› kernHandover`, 0 calls; the stage: `docs/concepts-team-upload.md › "Upload-Ablauf"`). The repair above
is left to a Kern without a successor; [P9h review] a set stands in only as its set row there and in c2's line
(`› coreSetOf`). Each hand-over warns (`› KERN_HANDOVER`), c2 names every other Kern's core
(`› KERN_CORE`); measure.txt lists both and the Kern bar (`scripts/concept-team-accounting.ts › kernBar`; [P9h4] a live
core item asking only count headings is „on paper“, `concept-fact-headings.ts › countsOnly`). [P9h4, SYS-2] A count heading
is no core (`concept-fact-content.ts › noCoreClaim`): replayed, run 9's AB0, its sole core the p25 „4 Blutgruppen“, hands
its place to Thrombozyten (its p13 function, own part) at 0 calls. [P9h,
decision 2] A fact read from a picture (`src/lib/concepts/concept-facts.ts › pictureRead`: anchorKind image or figure)
is core only as a definition, an assumption or a formula (`› PICTURE_CORE_TYPES` in `› isCoreFactOf`, so in every core
reader, the builder reduce's core flag and `fillsCore` too): runs 5 and 6 put a p52 lab cell on top as Anämien's core.
[P9h review] The reduce knows a picture read before its anchor kind (an illegible mark, a figure anchor, stitched labels),
so such a cell's drop asks no repair; an appeal's correction keeps it (`src/lib/team/team-resolve-appeal.ts › patchAnchorKind`).
[P9h5 part B, X4 (c); call 4] A set-like Kern's own named set is its core whatever its layer: ≥ 3 members he recalls by name
(`src/lib/concepts/concept-set-recall.ts › namedMembersOf`: askable, on no outline line, no example; an ordered set's by
distinct position, [P9h5 review, FID-7] with every POS by its recall (`› setRecall`: positions 1, 3, 5 name none), the reads
passing `setPos` — `src/lib/team/team-code-roles.ts › FACT_SELECT`, `src/lib/team/team-knowledge-settle.ts › settleFactOf`) fill a
core-less Kern's core in the settle, the hand-over and c2's line (`src/lib/concepts/concept-settle-rank.ts › fillsCore`'s `named`, `src/lib/concepts/concept-kern-handover.ts › coreSetOf`): run 10's Forschungsprozess (10 transcript
steps) is ready, no repair and no GAP; run 11's I–IV typology keeps „Anteil …“ as Kern in its all-transcript replay; run 9's
AB0-System is ready through „4 Blutgruppen“ (no hand-over to Thrombozyten; its count line and Thrombozyten's function fact drop
to T3) — a Kern core change to watch. P9h decision 2 stays for single boxes and for fewer than 3 named members.
[P9h6, run-12 S1] An acronym's name — a definition without a QUALIFIER whose VALUE only spells out its SUBJECT's acronym, or
the reverse (`src/lib/concepts/concept-fact-headings.ts › acronymName`: initials, leading runs, a seed twin in the other
language) — is no core on any side (`concept-fact-content.ts › noCoreClaim`: the reduce's core flag, the rows, the core cues,
the settle's `placeFixed` from the fact's own slots); the Kern bar prints a live core item asking only such names „on paper“
(`concept-fact-headings.ts › paperKind` „name“), and a set named like another unit and not like its own is no core set
(`src/lib/concepts/concept-kern-handover.ts › misnamedSet`; [P9h6 review COR-5] a compound part of its own unit's name is its own:
„Hypothesen“ on „Hypothesenarten“; [COR-8] the verify's repair check reads every unit for it too, `concept-verify.ts ›
reduceVerify`): replayed, run 12's HIV-Infektion (sole core p63 „HIV: Human Immundeficiency Virus“) hands its place to Leukämien
(p55 definition), not to Erythrozytenindizes by the figure header „Anämien“. [P9h6, run-13 S1] A Kern its own bench leaves without a successor takes its own Reader part's best ready unit off
the bench before another part's bench is read (`› kernPools`: the units over the part's pages; emphasis, tier, join order;
never a twin of another seated Kern, `› handoverTwins` — [P9h6 review COR-3] on its own bench and across benches too —; the
swap's `pool`): run 13's „Absolutes und relatives Risiko“ → Hypothese, no GAP and no repair. [P9h6, run-12 S6] A set's id rides a fact candidate only while that set is askable
(`concept-settle-passes.ts › candidatesOf`): run 12's two-line p49 „Definition“ set hid the Anämie definition (E21); replayed
it studies on T1 and the p52 box goes to T3, runs 9–11 unmoved.
[P9h5 part B, X3; call 7] The passes moved along the size cap to `src/lib/concepts/concept-settle-passes.ts` (`› settleState`,
`› placeFixed`, `› candidatesOf`, `› runPasses`; the same settle-time state on runs 7–11, a replay, no checked move). Built behind
the replay gate on runs 9–11: R-form — a fact code asks no cue form of is library only (`src/lib/concepts/concept-cue-forms.ts ›
asksAnyForm`: a VALUE key left empty beside a RELATION; no such fact in runs 9–11). LEFT, failing the gate: R-cap (a per-TYPE cap
of about half a T2 tier pushed a topic's only studied row out on runs 9 and 11), R-slice (no k-of-n list slice on T1/T2: run 9's
„Mangel an Eisen“ and run 11's p33 definition left, the Freud chain's „Triebwunsch“ entered T1) and [P9h5 review, FID-1] R-pair (a
„vs.“ unit's two halves placed together: alone on run 10 it moved „diskret“ T1 → T2 and „kontinuierlich“ T2 → T3 — the split
SYS10-9 named — to study the relative half; with X4 (c) it moved nothing); corefacet is not built.

- **Inside the caps** — every memory row the upload introduces counts inside its tier's cap
  (`docs/concepts-schedule.md › "Gedächtnis (memory dial)"`, Roles). Fixed first: locked facts
  and set rows (a later settle; a set counts ONCE, at its price) and a Kern unit's first core fact
  of each core facet, T1 on top within `facts.perKernUnit` — never a fact on an overview line
  (`SettleFact.outline`, `src/lib/concepts/concept-fact-content.ts › isOutlineFact`: a Kern with no
  real definition waits) —; [P9d] a set-like Kern (no core fact of its own, a list filling a core
  facet, `src/lib/concepts/concept-settle-rank.ts › fillsCore`) has that list's set row as its core
  instead (`coreSets`), first on T1 — [P9e, FID-4a] on top of the cap like every Kern core (the
  simulation's C·stress then misses T1 overdue, 7.55 %: the orchestrator's call). Extra core facts
  are candidates. [P9f, call 3] A Kern's only askable core fact has no fact row: its core row carries
  it (`src/lib/concepts/concept-fact-rows.ts › soleCoreFactOf`, `› memoryUnitsOf`), and the core item asks it;
  [P9h2, K5] a Theory onset never counts (run 7's AB0 rule kept a fact row beside its core row, REG-1).
  [P9g, Must 3; call 1] A Kern's definition lines (rule 11's set) are core facts: [review] the one with the most
  content words on top (`› lineOrder`; a one-word gloss never by its letters), the others library only and outside the page bound, since the core item asks them together
  (`src/lib/concepts/concept-settle-members.ts › readersOf`: `coreLines`, `carried`; run 5's Anämien core
  was a lab criterion, its gloss „Blutarmut“ held a T1 slot). The item side reads the same rule: the core
  cue asks the lines together (`src/lib/quiz/team-items-reads.ts › coreFactsOf`), the first-question planner
  and the verifier count them core (`src/lib/team/team-code-roles.ts › isCoreFact`, `› definitionSetsOf`):
  a Kern whose core is its lines gets its core item, a dropped line its one repair.
- **Who studies what** — [P9e, Must 2] a unit named after a member of another unit's askable list on
  a page it spans or touches (`src/lib/concepts/concept-settle-members.ts › memberUnitsOf`, split out of
  the rank file in P9g; [P9h5, SYS10-1] a unit „X-e H“ after the member „X“ when H is a head noun of the list's unit name,
  `src/lib/concepts/concept-head-names.ts › headTwin`: run 10's „Kategoriale Variable“; [P9f, Must 5] and each such sibling unit of the
  contiguous run after the list, starting at most a page past the run so far — the fourth run's list on
  p37, Typ I–IV on p38–41 —, a gap page or another unit's slides ending the run) buys no breadth: its facts rank as that list's
  claims in the list's unit (its slot, its pair), one that only restates the member stays in the
  library outside the page bound (`› restatesMember`); two readings of one statement on one page
  (`› nestedTwinsOf`: nested anchors, the shorter's words inside the longer's, [P9h5, SYS10-1] SUBJECTs „X“ and „X-e H“ one
  word — run 10's p28 AV twin had taken a T2 slot —, [P9g, Could 1] a QUALIFIER's
  words too — run 5's p53 chart bar read by a study's unit and a condition's unit) take one studied slot, [P9h6, run-12 S4]
  as do two label-twin units' facts of one SUBJECT (`› unitTwinsOf`: run 12's „Blutgruppe 0“ rows of p20 and p25 — p25's
  stays T1, p20's goes T3 and its „Blutgruppe A“ takes the slot) — [P9h6 review COR-4] only when they restate one reading: both
  list members, or one TYPE and facet with a VALUE word in common; a property or an example of the SUBJECT keeps its own slot,
  a Kern's core first, the other unit studied through it; library only: a fact saying nothing beyond
  its SUBJECT, a fact on an overview page (`src/lib/concepts/concept-fact-content.ts ›
  outlinePagesOf`: the Reader's skip without a kept transcript, else a block repeated on two other
  pages) and a set row of such members; [call 4] an example buys a Reader-T1 unit's first row only
  as its last resort; [call 5] a Reader-T3 unit's candidate reaches T2 at most; [P9f, call 2] an acronym
  expansion („HIV: Human Immundeficiency Virus“, `src/lib/concepts/concept-fact-headings.ts › spellsAcronym`: VALUE only the words its initials
  spell, no QUALIFIER — the QUALIFIER carve-out is the settle slot's, OPEN) is a name at `› NAME_RANK`,
  never a unit's defining fact, unless it is its unit's only studyable fact; [P9g, Should 1] so is a bare
  chart number (`src/lib/concepts/concept-settle-rank.ts › bareNumber`: „11“, „7,7 %“; at most its own kind,
  `› namesOf`; [review] only read from a picture, `SettleFact.picture` or the figure path — a text slide's „15 %“ keeps its kind).
- **Sets** — [P9d] divisible (`› setPartsOf`): an askable set's row (≥ 2 live members he recalls by
  name, `src/lib/team/team-knowledge-settle.ts › settleSetsOf` over
  `src/lib/quiz/team-items-reads.ts › askableMembers`) costs the run's set price in tier slots ([P11]
  `src/lib/concepts/concept-set-price.ts › setRowSlotsOf` over the run input; `facts.setRowSlots` without one), one T3
  slot on T3, and carries the members without a row of their own (`noRow`); each member with a row
  of its own (`src/lib/concepts/concept-fact-rows.ts › memberRowsOf`: a claim,
  `concept-facts.ts › isRowMember`, or a member the list recall never asks; a VALUE every member
  shares is no claim) ranks as a plain fact at one slot, with or without the row. A row without a
  place drops its rowless members (`droppedSets`); its claim members keep their own places. A
  course of statements or a set of claims has no set row. The parts of any set share ONE slot of
  their unit (as in the builders' rooms).
- **Order** — three passes, T1 → T2 → T3; a candidate takes its builder's tier or a lower one —
  a band fact, and what buys a Reader-T1 unit its first studied row, T1 —, an overview-line fact
  only T3. Each pick is the first by `src/lib/concepts/concept-settle-rank.ts › candidateOrder`:
  (1) the Reader-T1 band (`› bandOf`): a unit's defining fact while its slide has no studied fact,
  in FID-3's order (a TYPE definition, then one filed under definition, then a criterion; never a
  set member's), and ONE boundary fact — its contrast fact (distinction, differential), else its
  best rule (`› isRuleFact`: a negation or a condition), a rule always first; (2) [P9d] a Reader-T1
  unit's first studied row (its defining fact, its set row or its best claim member — never an
  example, a step or a tap-pending fact, `› buysBreadth`) before any unit's second; (3) any other
  unit's first row; (4) a Reader-T1 list's claim pair (`› PAIR`: two claims studied against each
  other); (5) slide breadth: a page without a studied fact, or a unit's first row by its own
  defining fact — [P9g, Should 1] never a name (run 5's AIDS acronym on an unstudied page took a T1
  slot); [P9e] a Reader-T3 unit's candidate after the others on the same key; (6) kind
  (`› factKindRank`, a rule 3 like a mechanism; [P9g, Should 1; call 3] the claim members of ONE set on
  one page take their kinds in line order, `› lineKinds` — run 5's p33: IgD's TYPE label had taken
  IgM's slot; on T1 the kind still leads otherwise); (7) emphasis — [P9f, call 2] on T1 and T2 it only breaks
  ties within a kind, on T3 (the page bound) it stays before the kind; (8) FID-3's order ([P9g, Must 2] in a
  unit of any Reader tier: run 5's Reader-T2 „Thrombozytose“ studied the slide's sign error „< 500.000/μl“
  by a text tie over its definition; [review] only between two candidates of one unit), [P9e] then a stated
  restriction (`› RULE_CUES`); (9) topic, then page spread; (10) builder tier, unit tier, facts per
  slot, page, [P9f, Should 3] the line the anchor starts on (`concept-settle-types.ts › SettleFact.line`,
  a set row its first member's: p33's „IgG, IgM, IgA, IgD, IgE“ in that order), text.
- **Refill** — [P9f, Should 1] the registry's c2 barrier (`› withSettle`, before
  `src/lib/team/team-code-roles.ts › runC2`'s cards and first-question calls) runs `› refillFreedSlots`, no call: the slots a verify drop, an anchored fact
  that teaches nothing or a set row without live members freed go to the library's verified facts by
  the same order (`src/lib/concepts/concept-settle.ts › refillTiers`, every other fact locked, only
  rises kept); each risen fact's committed unit gets a card revision (`fix`, note „refill“) that
  introduces its row; a slot no verified fact may take is warned. A second pass writes nothing. [P9h4, SYS-9] An open fact
  rises as far as its builder's tier, which its verdict keeps in its note (`src/lib/concepts/concept-verify.ts ›
  reduceVerify` keeps `settled:<tier>`, `concept-settle.ts › settledToken`; before, every verified fact read T3): replayed
  on run 9, p19's „Agglutinogene = A und B; Kombination möglich“ takes the T2 slot its verify freed.
  [P9f review] A rise is marked „refill“ in its note: the units still owed a revision come from the
  marks, so a retry after a failure between the writes and the revisions revises them, and a unit an
  earlier c2 task revised is left alone.
- **Cards** — [owner preview, 2026-10-19] a studied place needs its unit's card: the memory rows come only with it
  (`src/lib/concepts/concept-fact-store.ts › commitCardRevision`), and only a `pending` unit is committed
  (`src/lib/team/team-code-roles.ts › completeUnits`). A build that failed with nothing stored leaves its units `unbuilt`
  (`src/lib/team/team-builder-failed.ts › builderFailed`), yet a gap build may file their facts after it: the
  Entwicklungspsychologie preview's Heritabilität (its one-unit build failed twice, gap:1 filed its p17 definition, the settle
  gave it the 3rd of 8 T1 slots by the Reader-T1 band, the verifier confirmed it) got no card and no memory row — its slot
  studied nothing until a night retry, and measure.txt still counted the unit studied (by tier). c2's refill sets every
  `unbuilt` unit with a fact holding a T1 or T2 place after the verdicts — a gap build's, a rise's, a late repair's — `pending`
  again (`src/lib/concepts/concept-settle.ts › studiedUnitsOf`, `src/lib/team/team-knowledge-settle.ts › refillFreedSlots`,
  commit `revived`), and c2 commits its card and rows. Not at the settle: a verdict may still drop the fact, and the empty card
  it would commit ends the night retry. A unit whose fact the verifier dropped, or with library facts only, stays `unbuilt` for
  the night retry. [credits-run review] A revived build that fails again past the settle ends its units by the same rule, since
  c2 may be over: a studied unit gets its card, the rest is `unbuilt` (`src/lib/team/team-builder-failed.ts › builderFailed`); a failed gap build leaves `unbuilt` only what a retry reaches, a unit whose own build replied ends as its reduce would, and a stop's cancelled verifier or repair keeps its unit `pending` for „Fortsetzen“. A repair holds no unit whose own build is dead. The ranking and the caps are unchanged: replayed on the preview's database the settle places the same 8 T1
  facts, „blondes Haar ist Rezessiv“ (p14, a table row of the Kern dominant-rezessive Vererbung) the last, after every
  Reader-T1 unit's first row. Suite teamupload (`tests/test-team-upload-split.ts`, its §4).
- **Library** — [P9d] T3 checks no unit's room; [P9e, FID-7] no upload total, at most `caps.t3PerPage`
  (`facts.t3PerPageMax`, 12) text facts from a page; a tap-pending fact is bounded by his taps.
  Tap-pending facts count against every cap.
- **Reports** — `src/lib/concepts/concept-settle-coverage.ts › studiedCoverage` (per topic its set rows and
  their studied members; per studied tier the memory rows by kind and their slots), the stage's
  counts (`sets`, `setsDropped`, [P9d] `coreSets`, `conflicts`, [P9e] `memberUnits`, `slotsT1`, `slotsT2`), `scripts/concept-team-measure.ts`.
