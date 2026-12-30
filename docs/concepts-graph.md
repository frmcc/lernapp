# Konzept-Lernen — Zusammenhänge: module graph, merges, weekly integration (engine `team`)

**[owner, 2026-10-20] Off** (`CONCEPT_POLICY.connections`, his decision): no week run, section, merge line or card
partner list, route 409; the night merges certain repeats (`concept-merge-auto.ts`); [2026-11-05] the upload Linker is off
(`CONCEPT_POLICY.linker`). Below: when on.

[P15] A module's graph under engine `team` (book §5.2.5, §5.5, §6.1, §6.7, §7.6, §7.14; D49, D66, D72): merge proposals, an
accepted merge, „Getrennt lassen“, the „Zusammenhänge“ section and the day's merge line, the week's „Verknüpfungsfragen“.
Items: `docs/concepts-items.md`; queue, date writers: `docs/concepts-team.md`; desk: `docs/concepts-desk.md`.

## Überblick

- **Dark under `ladder`:** `GET`/`POST /api/concepts/graph` answer 409 `{error:"engine"}`; merge runs, `plan_week` and the
  merge taps exist only under engine `team`; an ungranted account gets 403. The ladder stays byte-identical.
- **No model decides:** the reviser only reports where code's decision is not enough; code decides new vs repeat over all
  of the target's facts, moves the rows and writes the revision. The integration author drafts; code checks every draft,
  the blind item check sees it before he does.
- **Both dates kept** (root rule 4): a merge moves memory rows without touching a date; where it replays a unit it goes
  through `src/lib/concepts/concept-memory-replay.ts › replayUnit`. It never writes a ladder `Concept` column.
- **Models:** reviser, cross linker and integration author run on the team's ≥ 3.8 Flash Abo route like every role
  (`src/lib/team/team-models.ts › teamModelFor`, `› TEAM_ALL_FLASH`; owner override 2), never pro; `src/lib/concepts/
  concept-team-contract.ts › ROLE_STATIC`'s tiers unused.

## Vorschläge

A merge proposal is a proposed `SAME_AS` or `EXTENDS` edge of his. Three sources write them: the Reader's likely repeats
(`src/lib/concepts/concept-knowledge-store.ts › createTeamLectures`), the Linker (`src/lib/concepts/concept-graph.ts ›
validateEdges` stores both types proposed, never active) and the Umstieg's old repeats
(`src/lib/concepts/concept-adopt.ts › proposeLegacySameAs`, `sameAsId`, origin `legacy`).

- **Offerable** (`src/lib/concepts/concept-merge-store.ts › mergeWaitingOf`, null): both ends distinct, unmerged, typed and
  settled (`cardRev` ≥ 1, `buildState` built or empty) and neither end's lecture building (`building`, `facts`,
  `importing`). Else it waits — `"build"` (an end not built yet; a never-rebuilt ladder concept waits for its Nachbauen, so no
  merge writes a revision onto it or hides its v1 card) or `"merge"` (an end merged, or the end of another accepted
  `SAME_AS`/`EXTENDS` edge).
- **Target and source** (`› orderEnds`): the older end — lecture `createdAt`, then concept `createdAt`, then id — is the
  target that survives; the other is the source.
- **The badge counts every proposal** (`src/lib/concepts/concept-graph-store.ts › proposedMergeCount`), waiting ones
  included; the graph lists the same set with its waiting flag, the day view only the offerable ones.

## Zusammenführen

1. **His tap** (`› acceptMerge`): foreign or missing → 404; accepted or applied → „already“ (no run); not proposed or not
   offerable → 409 „state“; else a CAS proposed → accepted (`decidedAt`). Another accepted `SAME_AS`/`EXTENDS` on an end
   after the CAS is a concurrent tap (the offerable check refused any older one): this one goes back to proposed (409
   „state“) — two taps on proposals sharing an end may both yield, never both run; he taps again. Then `› startMergeRun`
   creates run `merge:<edgeId>:<n>` (kind `merge`; n = 1 + the highest n still stored, so a run housekeeping deleted
   never makes a new one collide) with the snapshot and enqueues its tasks; the route kicks the drain.
2. **The snapshot** (`› MergeRunInput` in `ConceptRun.input`, written once): the target's teachable facts the card shows
   (`targetFactIds`), the source's teachable facts, both in (page, ordinal, id) order. `› planMergeParts`: no incoming fact →
   no reviser; ≤ `› MERGE_FACTS_MAX` (60) facts together → one part; more → at most two halves of ≤ `› MERGE_SLICE_MAX`
   (30) new facts, the rest `uncovered` (code's decision). A part's TARGET block shows code's duplicates' old facts first.
3. **The reviser** (`src/lib/quiz/team-graph-io.ts › reviserIO`, prompt `concept_revise`; one call per part): REFINE,
   CONFLICT, DISTINCT and SUMMARY blocks (`src/lib/quiz/team-graph-parse.ts › parseReviserReply`, linear, its own reply cap).
   Its reducer (`src/lib/team/team-graph-reducers.ts › reviserReducer`) only records the reply.
4. **Resolve** (role `resolve`, mode merge: `› resolveMerge` → `src/lib/concepts/concept-merge-apply.ts › applyMerge`,
   idempotent and resumable), in steps: 0 the edge and both ends re-read (ends no longer offerable → proposed again);
   1 every decision before any write (`src/lib/concepts/concept-graph.ts › mergeDecisions` over ALL target facts per part;
   silence keeps code's decision; code checks a REFINE — it stands only between two facts of the same TYPE and FACET, as
   code's duplicates; a CONFLICT is not gated, he sees both sides); 2 `source.mergedIntoId` — the first write and the resume
   marker; 3 the facts: added and refined ones move to the target (next free handle, `revFrom` = the new revision), a
   refined old fact retires, a conflict marks both sides `conflicted` (both rows keep their dates; the planner skips a
   conflicted fact's row until he picks, `src/lib/concepts/concept-plan-load.ts › loadPlanData`, and so do the exam
   layer's window and sweep plan, `src/lib/concepts/concept-dial-schedule.ts › recomputeUserWindows`, its load and its stale
   scan, `src/lib/concepts/concept-dial-stale.ts › staleScan`), a duplicate stays on the
   source; every fact keeps its own `lectureId`; 4 sets; 5 a procedure folds into the target's active one as
   `src/lib/concepts/concept-fact-store.ts › commitFacts` merges a second one (else it moves); 6 memory rows of moved units
   re-point (`conceptId` only, both dates and the window untouched; a sweep-only row keeps its `updatedAt`, the day view's
   demotion time); the fact a duplicate or a REFINE leaves standing takes the stronger tier of the two and, without a row
   of its own, the other's row (dates kept) — where it has none by rule (muted, not teachable, or the Kern's sole core
   fact, which its core row carries) parked there muted, so his „Wieder abfragen“, „Aus dem Kern nehmen“ or a figure's
   „Stimmt“ brings that studied row back; with a weaker row of its own (a lower tier, or sweep-only against spaced) it takes
   the other row's tier and sweep flag, a row turned spaced dropping its sweep placement (both dates, its exam) —
   `src/lib/concepts/concept-merge-units.ts › moveMemoryRows`; a copy he muted lends nothing (no tier, no row, no history);
   rows of duplicate or retired facts are muted; the fact that stands replays (a REFINE always, a duplicate while the other
   row stood beside its own) when the other fact stands for an answer — its own, or one its duplicates or the fact it
   refined hold, so a fold an earlier merge left on it goes on down a chain — or its row stands spaced without a plan —
   over every answer it stands for: its own (muted or not), its duplicates' from any merge, the fact's it refined
   (`› familyEvents`), in the order he gave them (day, then instant: a day's first answer decides, whichever copy; a
   Runde's recalls counted across the copies), so a second merge onto it keeps the first one's fold — never a fact he
   muted nor what that one stands for, at any merge; 7 a Kern source hands its Kern to a non-Kern target without a core row, and its
   core row moves there when the target has no ladder seed of its own (`› carryKern`); else it is muted and step 11
   replays the target's core over both histories — from the target's own seed, or, without one, from an adopted ladder
   Kern source's (`src/lib/concepts/concept-memory-replay.ts › coreSeedOf`: the first such concept the merges brought in,
   by its merge revision, down a chain of merges too — a later merge never displaces a seed); 8 items re-point (`conceptId`, `targets`, and `lectureId` when the item stood on the source's
   lecture: the relation cascades, so deleting that lecture never takes the target's items and his attempts; a sheet's
   sources belong to his module, no lecture) — a twin of a ladder question keeps its concept (the deck heal retires it,
   a graded answer migrates its question) while its targets and lecture follow, so the target's core reads his twin
   answers —, live items citing a duplicate, retired or conflicted fact go stale, a running or submitted mock's items stay
   untouched; the v1 ReviewLog rows of the days an answer moved lecture are recomputed for both lectures, so it counts once
   (`src/lib/concepts/concept-merge-rows.ts › relogMovedDays`: every day the source lecture logged with answers now on the
   target's, a twin's down a chain of merges too; the target's row first, so a cut between the two resumes); 9 pair keys; 10 the source's other edges; 11 one card revision, reason `merge`, noted `merged_from:<source
   id>` (`› mergedFromNote`; a revision a cut run already wrote gets its rows finished), the replays it needs and a team
   target's Kern core rule (`src/lib/concepts/concept-tracking-rows.ts › coreRule`: the sole core fact's own row muted
   beside the core row); 12 the edge `applied`.
5. **One revision per merge:** a resumed or repeated apply finds that revision by its note and writes no second one. The
   lecture detail shows it as „VL m“ of the source's lecture (`src/lib/concepts/concept-lecture-detail.ts ›
   fetchLectureDetail`).

## Getrennt lassen · Kein Zusammenhang

„Getrennt lassen“ (`› rejectMerge`): a proposed edge, waiting or not, becomes `rejected` for good — for the pair: every
other `SAME_AS`/`EXTENDS` between its two concepts, either direction, stands rejected too (a proposed one by CAS, a missing
one as a rejected row, origin `code`), so no later linker run — a rebuild, the week's cross linker, P11's legacy repeats —
offers the pair again.
„Kein Zusammenhang“ (`› removeEdge`) removes an active or proposed edge of another type (`removed`); a `SAME_AS`/`EXTENDS`
edge is never removed that way (409). Neither writes a revision.

## Ausfall und Nachtlauf

A reviser part that finally fails is `degraded` (`reviserReducer.onFailed`); the queue skips the merge's resolve, nothing
moves, the edge stays accepted. `plan_night` then calls `› retryMerges` (≤ `› MERGE_RETRIES_PER_NIGHT` edges, oldest decision
first): an open run → nothing; the source already merged into the target (a cut apply) → a resolve-only run („resumed“);
ends that stopped being offerable (an end building, or in another merge) → proposed again without a run (as `applyMerge`
step 0 does); fewer than `› MERGE_RUNS_PER_DECISION` (2) runs since his decision → a fresh run; else the edge is proposed
again (`decidedAt` null) and his day view offers it anew. A resumed apply finishes what the cut run started: a folded
procedure's mute, a written revision's rows, the stale items of the duplicates the rows name.

## Bibliothek und Tagesansicht

- **Library:** a team module card's section „Zusammenhänge“ with the badge „{n} offen“ (`src/components/concepts/ConceptGraph.tsx
  › ConceptGraph`, state in `src/hooks/useConceptGraph.ts › useConceptGraph`, its one caller): the proposals oldest first
  („„{a}“ (VL {n}) und „{b}“ (VL {m}) scheinen dasselbe Konzept.“ or „„{b}“ (VL {m}) baut „{a}“ (VL {n}) aus.“, „+{k} neue
  Fakten aus VL {m}“), a waiting one with its reason and only „Getrennt lassen“; then the edges by group (Verwechslungsgefahr, Rivalisierende Theorien, Belege, Erklärt,
  Methodenblick, Baut auf, Dasselbe / erweitert), a proposed one with the chip „unbestätigt“, a merging one without
  „Kein Zusammenhang“. A row reads „{from} → {to}“ in its meaning's direction (the linker's FROM → TO: „Standardabweichung →
  Varianz“ under „Baut auf“), „{from} ↔ {to}“ for the symmetric types only (`src/components/concepts/ConceptGraph.tsx ›
  SYMMETRIC_TYPES` = `src/lib/concepts/concept-graph.ts › SYMMETRIC_EDGE_TYPES`), in words for a screen reader
  (`src/components/concepts/ConceptGraph.tsx › edgeWords`; VIS15-3). The read:
  `src/lib/concepts/concept-graph-view.ts › fetchModuleGraph` (≤ `› GRAPH_EDGES_MAX` edges).
- **Day view:** `src/lib/concepts/concept-library-taps.ts › dayTaps` adds ≤ `› MERGE_TAPS_MAX` (3) merge lines
  (`src/lib/concepts/concept-graph-view.ts › mergeTapViews`, offerable only, oldest first) and `mergesMore` for the rest:
  „Zusammenführen? „{a}“ und „{b}“ (VL {n}/{m})“ with „Zusammenführen“ · „Getrennt lassen“, then „+{k} weitere in der
  Bibliothek“, which opens the „Zusammenhänge“ of the module those others share (`mergesMoreKey`) — across modules the
  first of them in the library's card order (semester, then subject), so it lands before the library was ever read; a day
  without the key opens the library itself (`src/lib/concepts/library-sync.ts › tapRoute`). The desk posts the line's taps itself
  (`src/hooks/useConceptDesk.ts › useConceptDesk`, D72 adapted) and reloads deck and library.
- **Conflicts after a merge:** a tap or conflict line names the slide in the fact's own lecture (its „VL n“) and lists it
  under the lecture whose detail shows it; a group a merge spans stays whole (`› uploadConflicts`; a side's `slideLectureId`
  where its slide's lecture is not its unit's). A lecture detail names every fact of another lecture (VIS15-4): the conflict
  box „VL 3 · S. 2: „…““, a facet line's or list member's page chip „VL 3 · S. 2“ (`src/components/concepts/ConceptCardView.tsx ›
  ConceptPageChip` `lectureNo`), a figure's question „Folie 9 (VL 3)“; its own facts keep „S. n“.
- **Focus:** record-and-home (`src/lib/concepts/library-sync.ts › graphFocusHomes`); a decided day merge line hands the focus
  to the next merge line shown before the tap, else the one before it, else the tap list itself, which swallows a plain
  Enter like the desk's heading (born when v1's dashboard Enter started a review) — never a line the tap's own
  result put there, such as its conflict (`src/components/concepts/ConceptDayTaps.tsx › mergeLineHomes`); it homes from the
  body, `<main>` or the list itself (where WebKit leaves a pressed button's focus); with the list gone the desk's heading
  (`src/components/concepts/ConceptDesk.tsx › deskFocusTarget`, VIS15-2). A merge line's „+{k} weitere“ lands the keyboard
  focus on the „Zusammenhänge“ row of the module the day names (`› landingTap`, `src/components/concepts/ConceptModuleCard.tsx
  › ConceptModuleCard`; a day without the key: the first card with an open proposal of a summary read, `› mergeLandingKey`); refusals in his words
  (`› graphRefusalText`: „Schon entschieden — neu geladen.“, „Nicht mehr da — neu geladen.“, „Nicht gespeichert — nochmal
  versuchen“).

## Verknüpfungsfragen

The week run (`week:<yyyy-Www>`, Saturday from 02:00, `src/lib/concepts/concept-team-runs.ts › ensurePeriodicRuns`) starts
with `plan_week` (`src/lib/team/team-week.ts › planWeekModule`, code):

- **Expiry first:** his unanswered, never-holdout integration items whose `expiresDay` lies before this Saturday are retired
  („integration_expired“). An item is kept for its own Saturday and, once, the next one
  (`src/lib/concepts/concept-integration.ts › integrationExpiry`; its own Saturday only when the next falls in the module's
  last 7 days); the planner skips it after `expiresDay` already (`src/lib/concepts/concept-plan-candidates.ts ›
  planCandidates`). The semester sim retires an item not done on its Saturday at once
  (`scripts/concept-semester-sim.ts`) — a lower bound.
- **Modules** (a study-day Saturday only; `› weekModules`): ≤ `CONCEPT_POLICY.weekly.modulesPerWeek` (2) modules with ≥ 2
  built, unmerged concepts and a usable pair edge, in turn (never authored first, then the longest wait), one per module
  code, none in its last 7 days before an exam (`› INTEGRATION_LAST_DAYS`), none whose exams all lie behind it.
- **Per module:** a cross linker `link:cross:<code>` (the linker's IO in mode `cross`, its pool other modules' built,
  unmerged concepts only; its reduce settles no lecture: `src/lib/team/team-week.ts › withCrossLinker`), then `author_integration:<code>` (`src/lib/quiz/team-integrator-io.ts › integratorIO`, prompt
  `concept_integrator`) for `weekly.itemsPerModule` (2) items, then the blind item check in solve mode.
- **Pairs** (`› pickIntegrationPairs`, `› isUsablePair`): `› INTEGRATION_PAIR_TYPES` (never `SAME_AS` or `EXTENDS`), both
  ends built and unmerged, an end in the module; every active edge before a proposed reasoning edge (`EXPLAINS`,
  `EVIDENCE_*`). Forms (`› integrationForms`): duel (a `RIVAL_OF` pair only — the prompt says the same), study_chain,
  methods_lens, study_design, synthesis, case, a long answer only with the module's open format. A module with a single
  built concept is never picked, even with a pair edge into another module.
- **Drafts** (`src/lib/team/team-integrator-reducer.ts › integratorReducer`, `› checkIntegrationDraft`): family and lane
  `integration`, never holdout (K-I1), no concept or lecture, cores = the Kern nodes, the pair edge, `expiresDay`.
- **Serving:** `planner.integrationFirst` plans them on a Saturday right after the module floors (a long answer any day up to
  its `expiresDay`); one queued in an open Runde of today (a paused one too) holds its item id and is not planned again
  that day (`src/lib/concepts/concept-plan-load.ts › loadPlanData`, `heldItems`; VIS16-1); a mock blueprint never takes one. An answer moves the Kern core rows it names and never the per-concept
  depth dial (`src/lib/concepts/concept-memory-store.ts › reviewUnit`, `src/lib/concepts/concept-memory-replay.ts ›
  reviseAttemptSignal`).
- **On screen** (VIS15-1, VIS15-5): a Runde counts them as „{v} Verknüpfungsfragen“ / "connection items", never as deep
  questions (`src/components/concepts/ConceptDayRunden.tsx › countsText`); „Runde fertig“ names the kinds on both sides —
  „1 Tiefenfrage und 1 Verknüpfungsfrage bewertet · 1 Verknüpfungsfrage in Arbeit“, nothing graded yet „1 Tiefenfrage und
  1 Verknüpfungsfrage in Arbeit“ (`src/components/concepts/ConceptRundeSummary.tsx › gradedLine`, from
  `RundeSummaryView`'s `integrationGraded` / `integrationPending`, set only when either is > 0; without them Appendix A's
  „{g} Tiefenfragen bewertet · {p} in Arbeit“). A result shows no card revision (an item
  without a concept belongs to no card: `DeepGradeView.cardRev` null), only „bewertet von {model}“; its appeal checks the
  answer and the pages.

## Route

`src/app/api/concepts/graph/route.ts`: `GET ?module=<code>` (trimmed, 1–64 characters) → `ModuleGraphView`; `POST`
`{action:"merge"|"separate", proposalId}` → the target's module graph, `{action:"remove_edge", edgeId}` → the edge's
`fromModule` graph (`src/lib/concepts/library-views.ts › GraphRequest`). Order: 401 → 403 → 409 `{error:"engine"}` → 400
`{error: GRAPH_SHAPE}` or `{error:"module"}` → 404 `{error:"edge"|"module"}` → 409 `{error:"state"}`; `Cache-Control:
private, no-store`. No credit gate (the executor parks a queued task on credits). A merge that enqueued its run kicks the
drain in `after()` (reason `tap`).

## Suites

| suite | pins |
|---|---|
| `conceptgraphdb` (`tests/test-concept-graph-db.ts` DB, `tests/test-concept-connections-off.ts` DB (switch off), `-2` DB, `-3`, `-4` DB, `-5` DB, `-6` DB, `-7` DB, `-8` DB, `-9` DB of its own, `-10` DB, `-11` DB, `-12` DB, `-13` DB, `-14` DB, `-15` DB, `-16` DB of its own, `-17` DB, `-18` DB of its own, `-19` DB of its own, `tests/test-concept-graph-resolve.ts` DB, `tests/test-concept-graph-ui.ts`, `-ui-2`, `-ui-3`, `-ui-4`, `tests/test-concept-graph-e2e.ts` DB, `-e2e-2` DB, `-e2e-3` DB; P15) | the offerable rule, parts and tasks, the request shape, the four taps, the reviser's inputs, the night retry, resume, a never-rebuilt ladder end; the graph, proposals, day lines, conflicts and revisions after a merge, the route's text; the reviser's parser and composer, its reducer and resolve, a failed part; the integrator's parser, composer, reducer and `plan_week`; the pure integration rules, the dial guards, the plan's expiry, the mock pool; `applyMerge` step by step; the library sync, the section, the card, the day taps, the hook and the desk; end to end: the gate and a ladder account, a merge from his tap to revision 2 and the conflict tap, a reviser that never answers and the night, the week from `plan_week` to his Saturdays; the review fixes (P15 review): a proposal never removed, „Getrennt lassen“ for the pair, the cross linker's reduce, run numbers, „+{k} weitere“'s module, a one-concept module, the duel (`-7`); the tier and row of what stands, a REFINE checked by code, a conflict skipped by the planner, a source lecture deleted, Kern routes, an adopted core row, a REFINE across facets (`-8`); a cut after every write resumed, two taps at once (`-9`); a ladder source merged and the flip back byte-identical, the twins' core (`-e2e-3`); review round 2: a duplicate's two rows, no row onto a fact without one by rule, the Kern core rule, the core's seed (both Kern, unreviewed, a team source, a chain), twin answers, the exam layer's conflicted rows (`-10`); „+{k} weitere“'s landing (`-ui-2`); the visual check: integration items counted apart and without a card revision (`-11`, `-ui-3`), a decided merge line's focus, a row's direction and words, another lecture's fact named (`-ui-3`); the review of both: a copy he muted, three lectures' fold, a sweep row turned spaced, parked rows, the row rule's guards, old demotions (`-12`), the first seed, a moved answer in the ReviewLog, a conflicted row in the stale scan and the load (`-13`), „+{k} weitere“ across modules (`-7`, `-ui-2`), the summary's kinds, the tap list's Enter and WebKit focus, no chip, an unnumbered lecture (`-ui-4`); the recheck: a muted copy at a later merge, a chain (`-12`), a cut between a day's two rows, a twin down a chain, the windows and sweeps scans (`-13`), the ReviewLog in every cut (`-9`); the last review: a chain whose middle fact never answered, a REFINE of a fold, a day's first answer across copies, one Runde across copies, a fact he muted that stands (`-14`); P16, the re-home on a lecture delete (OPEN 1, 2): the target's lecture, two merges into one target (the earliest merge's source lecture), the source's lecture through real merges (`-15`), a cut after every write resumed, a second call writing nothing, no merge touching the lecture → no write and the delete as before (`-16`); the review: a chain deleted lecture by lecture, a target waiting for its source, the module rule, „Leiter“ moves nothing, a failed engine lookup stops the delete, a sweep-only row's time and module copies, the stronger tier, the unmuted copy, the core rule, a never-adopted ladder Kern (`-17`); visual-check review: ungranted or without AppConfig nothing moves (`-17`), no engine read without a merge, a cut after the cascade finished by the retry (`-16`), two deletes at once (`-18`); the recheck: a second cleanup attempt, a throw only while facts are left (the file, a failed finish, the source's lecture) (`-16`), a failed delete releasing the next, a third waiting (`-18`); final review: items naming a moved unit after any one cleanup failure, a throw and its resumed finish, a failed ghost count, a set alone, each material object (`-19`) |

## OPEN

1. [P16, closed] A lecture delete re-homes what merges joined (`src/lib/concepts/concept-merge-rehome.ts ›
   rehomeMergesBeforeDelete`; `docs/concepts-team.md › "Date writers"`).
2. [P16, closed] The source's lecture deleted: a target fact a leaving fact refined is verified again, one it conflicted
   with drops that partner (verified when none is left), a staying copy of a leaving duplicate stands in on the target,
   a set link to a leaving set is cleared; then `› rerenderAfterDelete` commits each survivor's card revision n + 1
   (caught, logged). What stays lost: the target's own facts, sets and edges on the deleted lecture (with their rows,
   unless one is handed back); items naming only leaving units (stale); procedures as they are (variants citing a gone
   fact, worked-example pages); the deleted lecture's v1 ReviewLog rows as written (a later recompute of such a day on
   the new lecture counts the moved answers there too); a moved item's semester and subject copies; the new lecture's K1
   record of the re-homed handle; a re-homed Kern one above `conceptKernCap`; a merge still applying during the delete
   (`src/lib/concepts/concept-team-runs.ts › cancelRunsForLecture` cancels its waiting tasks, not a running resolve).
   The cleanup stales the items naming a leaving unit before deleting one (facts last); a failed one with a survivor
   runs once more; only the lecture's facts or sets left then answer 500 (its material file removed first unless a
   sibling uses it), and his retry, reachable until the library reloads, finishes cleanup and re-render
   (`› finishLectureDelete`, team only, merge or not; a failed finish answers 500 again and resumes, though a cut at its
   fact delete leaves a sets-only holder unrevised), not what needs the gone lecture's own units or upload (both
   attempts cut before their stale step: an item naming only those stays live; the upload's sources and page texts
   stay, their material files gone); never retried, the facts stay on the survivor (a later revision gives them
   rows). A failed re-render (logged, 200) leaves a card unrevised until the next. One delete
   per account runs at a time per process; two instances could still cascade a re-homed target. And, as in P15,
   an item a running or submitted mock held during the merge keeps the source's concept and lecture (step 8 leaves it).
   Under „Leiter“ (a rollback): `docs/concepts-team.md › "Date writers"`.
3. The book's weekly confirm tap for proposed reasoning edges is not built: they serve integration after every active edge;
   „Kein Zusammenhang“ removes one.
4. The card's „Präzisierung“ box is not built; merge conflicts surface as „Welche Angabe gilt?“.
5. A muted target takes moved rows unmuted (P13 OPEN 7); a team target's Kern core row comes back with them when its
   moved facts give it a core to ask (`coreRule`, as after his taps).
6. Both ends Kern: the target's dial stands; a carried Kern may leave the target's upload one above its Kern cap.
7. A fact that stands holds its duplicates' and refined facts' answers as the merge replayed them (every merge replays
   them all but a muted one's, down a chain too, `› familyEvents`); a later replay of it outside a merge (an appeal, an audit) reads its own items' answers,
   the others drop out again (step 8 re-points no fact target); equal sets may stand twice; the source's worked-example
   pages stay with the source.
8. An item a night author writes for the source during its merge keeps the source's concept (fact targets still serve; a
   core target is unscheduled).
9. A resolve-only rerun decides the remaining facts by code against the target's pre-merge facts.
10. „Kein Zusammenhang“ writes no revision.
11. The scoped module-code rename (`code_shared`) stays OPEN with P14 OPEN (13); P16 closed P14 OPEN (8) and (11)
    (`docs/concepts-sheet.md › "OPEN"`). Why not in P15 or P16: the
    graph is keyed by module code by design (book §5.5: edges carry `fromModule`/`toModule` codes; the route takes
    `?module=<code>`), so neither the route nor a merge needs a (semester, subject) scope, and neither phase adds a
    surface that creates a shared code. Meanwhile two subjects sharing a derived code (the same subject in two semesters) read as one:
    both cards show the union graph and the same „{n} offen“ (`src/lib/concepts/concept-graph-view.ts › fetchModuleGraph`,
    `src/lib/concepts/concept-graph-store.ts › proposedMergeCount`), the linker's same-module rule may propose a merge
    across the two, and `plan_week` authors for one of them only (`src/lib/concepts/concept-integration.ts › weekModules`:
    the higher semester, then the subject A→Z) — the other gets no Verknüpfungsfragen.
12. The integration author's WANT forms are not enforced by its reducer: any integration form that passes
    `src/lib/concepts/concept-integration.ts › checkIntegrationDraft` is kept (WANT only asks).
13. `› retryMerges` counts a decision's runs by `ConceptRun.createdAt` (the database's clock) against `decidedAt` (the
    caller's `now`): one clock in prod; a skewed one would restart a merge every night or reopen it early
    (`src/lib/concepts/concept-team-runs.ts › createRun` takes no `createdAt` from its `now`).

## Begriffe

- **Zusammenhänge** — a module's graph in the library: merge proposals and edges.
- **Zusammenführen** — his tap that merges two cards into the older one: one card in a new revision.
- **Getrennt lassen** — his tap that rejects a merge proposal for good.
- **Kein Zusammenhang** — his tap that removes an edge of another type.
- **Verknüpfungsfrage** — a weekly integration item over two connected concepts (family `integration`).
