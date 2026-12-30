# Konzept-Lernen — his ladder rows under engine `team`

How his existing ladder concepts, questions and uploads cross over to engine `team` and back (P11; book §5.6, §3.4,
D5, D59), split from `docs/concepts-schedule.md` along the size cap (P11 review). The dials and the planner they meet:
`docs/concepts-schedule.md`; the import run step by step: `docs/concepts-team-upload.md › "Nachbauen (Import)"`; the
pins: `docs/concepts-team-suites.md` (conceptadopt, teamimport). A lecture delete's re-home of what merges joined, and
its behaviour under „Leiter“: „Lecture delete“ (moved from `docs/concepts-team-upload.md`, size cap).

## Umstieg und Rückweg

[P11] Only `team` reaches this code: the heals of `src/lib/concepts/concept-queries.ts › teamDeck` (all before the
plan, each through its own error guard, so a failing heal never fails the read) and
`src/app/api/concepts/backfill/route.ts` (409 under the ladder). No ladder column (Stufe, phase, cycle, both dates, exam
fields, tracking, rank, card, `version`) is written; a ladder question moves only open → migrated. [P13] His taps on
a lane-"ladder" concept under `team` write its team columns and rows only — a mute its core row and units, „Einplanen“
of one he never tracked `src/lib/concepts/concept-adopt.ts › adoptOnPlan` (`docs/concepts-desk.md › "Bibliothek"`).

- **Adoption** — `src/lib/concepts/concept-adopt.ts › adoptLegacyConcepts`, once per concept (`dialsAdoptedAt`): each
  tracked, unmuted, unmerged lane-"ladder" concept gets a T1 core row seeded as a replay re-seeds it
  (`src/lib/concepts/concept-memory.ts › seedCoreFromLadder`), `ladderDueDate` and `nextReviewDate` the concept's SAME
  instants (null stays null); then one guarded `updateMany` without a `version` bump: Kern, the dial KIND
  (`› legacyDialKind`; `› adoptedDialKind`: a Procedure becomes Method, which has depth forms — also a stored
  Procedure a Nachbauen mapped or built, whatever card revision built it: a Procedure core would never be planned; a
  revision built as Procedure keeps that KIND line on its typed card, and the depth author is asked a Method form of
  it), the module code where empty, `depthFull` for the first `depth.fullPerLecture` of an upload, the depth from
  `src/lib/concepts/concept-depth.ts › seedDepthFromStufe`. A concept whose lecture went meanwhile is skipped. The copied
  instants stay until a team write (`version` 0): the exam layer's daily mask and an exam edit's wide stretch leave them; a
  near exam's re-plan, an exam edit's band around the day, a budget change or his first answer re-derive them
  (`src/lib/concepts/concept-dial-schedule.ts › recomputeMaskedDates`, P12).
- **Twins** — `› ensureLegacyTwins`: each open latest rev of an adopted concept's current cycle
  (`src/lib/concepts/concept-slots.ts › slotStates`) becomes a live legacy deep item `legacy:<questionId>`: its Stufe
  (depth 4 at most), a form by operation (`› twinFormOf`; relearn → worked_contrast, „Wiederholung“), its EXPECTED
  lines as core elements, never holdout; served, it is labelled by that form (by its Stufe where its question named no
  operation: the form is the default then, `src/lib/concepts/concept-item-views.ts › labelFormOf`) and keeps its
  ladder card's title — the concept's name at Stufe 1–2 and relearn, else its lecture's title without „· Stufe n“
  (`src/lib/concepts/concept-item-views.ts › serveItemView`, P11 visual check). One being graded waits; one without
  EXPECTED is skipped. A twin whose question left its slot's open latest rev, or whose concept is untracked, muted,
  merged or gone, is retired without a reason (a reason counts as a rejected deep draft). Once its question is owed again — he tracks or unmutes the concept, a
  ladder batch lets go of it — the next heal revives that twin (no reason, no answer of his that spends it:
  `src/lib/concepts/concept-items-store.ts › TWIN_SPENDING`, the bank's rule); one retired with a reason stays.
- **Serving** — `src/lib/concepts/concept-plan-candidates.ts › planCandidates`: an adopted core without a teachable,
  unmuted fact (`src/lib/concepts/concept-plan-load.ts › PlanKern` `legacy`: never rebuilt, rebuilt empty, or its facts
  dropped since — the night's rule too) is planned only on its copied due day (or reopened), as ONE deep item: its open
  twin (`src/lib/concepts/concept-item-select.ts › openTwinOf`, no rest rule), else a non-promoting deep item at its
  depth; never relearn or intake, nothing in a dormant or eve phase, nothing while he muted it (`PlanKern` `off`: its core
  row muted — under engine "team" his mute lives in the team rows, never in a ladder column, P13 review DS-01).
  A rebuilt core (a teachable fact) is served its open twin on its due day the same way; otherwise it follows the team
  dial (`deepDue`'s cadence, its quick core recall) — but one whose facts give its core item nothing to ask
  (`PlanKern` `coreless`: an example, a step, a Definition's claim, read with the pages they stand on:
  `src/lib/concepts/concept-fact-rows.ts › askableCoreIds`) gets that due-day deep item where the dial would ask a
  quick core recall, which neither the quick author nor the stand-in could write. An answered twin leaves the bank;
  `lectureCount` counts a ladder lecture with an adopted concept. Legacy depth calls read the v1 card, its KIND and
  the slides its EVIDENCE names (`src/lib/concepts/concept-legacy-card.ts › legacyCardView`), LAST_RESULT the ladder's
  gap note until his first graded deep answer (`src/lib/quiz/team-depth-reads.ts › legacyLastOf`). A twin keeps his
  ladder draft (`src/lib/concepts/runde-sync.ts › draftKeysOf`).
- **Migrated → debt** — a graded practice answer to a twin migrates its question (`› migrateTwinQuestion` from
  `src/lib/team/team-grade-reducers.ts › deepGrader`, only under `team`; the next heal catches up one graded
  meanwhile; pending, ungraded or void never); the ladder's refill then writes rev + 1. Depth writes on a lane-"ladder"
  concept compare its depth columns instead of `version` (`src/lib/concepts/concept-memory-store.ts › writeDepth`).
- **Merges** — `› proposeLegacySameAs`: each unmerged repeat of an unmerged concept of his → a proposed SAME_AS edge
  (origin legacy) for his tap; a pair stored either way, his decision too, is skipped.
- **Member rows** — `› transitionMemberRows`: `src/lib/concepts/concept-memory-store.ts › retireMemberRows` before the
  first plan; not without a fact set, not while a task of his runs or reduces, not again once a call muted nothing.
- **Nachbauen** — per upload (D73): the route adopts first, then `src/lib/concepts/concept-backfill.ts › startBackfill`
  enqueues one import run per ladder upload, oldest exam first, never twice. Sources stay under the OLD upload id (the
  intake removes the ones it just saved when the upload's last lecture went meanwhile); EXISTING lists the concepts of
  every topic lecture of the run's upload (a deleted anchor's siblings too). A mapped concept enters the build with team
  columns only (`src/lib/concepts/concept-backfill-store.ts › enterBuild`; an adopted one keeps a KIND with depth forms)
  and gets a card (reason backfill) and facts — T1 with an intake day, T2 sweep-only (D59) — its ladder columns
  untouched; a gap build's NEW_UNIT named like a ladder concept no unit mapped brings that concept in
  (`src/lib/concepts/concept-new-units.ts › placeNewUnits`; a unit in the build first, a merged concept never), and the
  builders' ALL_UNITS list units in the build only; new units are lane "team", hidden by the ladder's guards
  (`src/lib/concepts/concept-slots.ts › buildPlan`, `src/lib/concepts/concept-queries.ts › fetchConceptLibrary`). A
  topic lecture he deleted is never rebuilt onto a sibling: once the upload lost one — a lecture the run started with is
  gone, or its ladder handles (K1…Kn across the upload) have a gap — a Reader topic that maps no concept left and whose
  title matches no lecture left loses its new units, and its pages become K1 skips the coverage and the gap plan never
  read (`src/lib/concepts/concept-backfill-store.ts › commitBackfillUnits`); a NEW_UNIT naming a deleted lecture is not
  placed; a run missing a lecture it started with plans no gap build. Not caught: the lecture holding the upload's last
  handles, deleted before the run started (no trace is left). A failed or stopped run leaves its lectures `importing`;
  „Nochmal bauen“ or „Fortsetzen“ on one whose join committed nothing and that cannot join on its own (its claim set,
  or every Reader part done) reads the upload again (or, failed at its intake, checks the originals again):
  `src/lib/concepts/concept-backfill.ts › rearmImportRead`.
- **Rückweg** — the ladder resumes from its frozen columns (a past date is due today): grades under `team` moved no
  Stufe, migrated questions stay answered, open twins leave theirs open, team-built lectures stay unstudied. Every team
  row stays, so a re-flip resumes as it was. A flip back stops no Nachbauen run: the guards hide its team rows.

## Lecture delete

P16 adds none either: a lecture delete first re-homes what a merge joined (P15 OPEN 1, 2;
`src/lib/concepts/concept-merge-rehome.ts › rehomeMergesBeforeDelete`, called by
`src/lib/concepts/concept-store.ts › deleteLecture` after `src/lib/concepts/concept-team-runs.ts › cancelRunsForLecture`;
engine `team` only, data-gated: no write unless a merge touches the lecture, none under „Leiter“). A merge target on the
lecture moves onto its earliest surviving source's lecture (in rounds, after a source that moves too), a merged adopted
ladder Kern onto its end's, both still merged; a survivor keeps what the lecture's facts stood for
(`src/lib/concepts/concept-merge-survivor.ts › settleSurvivor`). It writes a Concept's `lectureId`, `handle`, and within
its module `semester`, `subjectMain` (its located pages cleared); a fact's `status`, `revTo`, `dupOfId`, `note`, `tier`, `conceptId`, `handle`, `revFrom`, `setId`, `setPos`; an
item's `lectureId`; a memory row's unit, concept, lecture and module copies and `muted` — never a date (a sweep-only row
keeps its `updatedAt`) and no ladder `Concept` column. A merge is not reversible (its replays rewrote rows over both
histories, procedures folded, ReviewLog days were recomputed, a Kern was carried), so a delete re-homes, never un-merges;
a throw (a failed engine lookup too) answers the route's 500 before anything is deleted (idempotent, resumable). The
cleanup (`src/lib/concepts/concept-upload-store.ts › deleteLectureKnowledge`) stales the items naming a leaving unit
before it deletes one, facts last; a failed one with a survivor runs once more and, only while the lecture's facts or
sets are still left (a re-render would give one a row), answers 500 (its material file removed first, unless a sibling
of the upload uses it); otherwise `› rerenderAfterDelete` re-renders the survivors' cards (caught, logged). His retry,
finding no lecture, then finishes cleanup and re-render (`› finishLectureDelete`: every fact or set still naming the gone
lecture, merge or not; a failed finish answers 500 again and resumes), reachable until the library reloads.
One delete per account runs at a time in a process; a failed one releases the next. A re-homed concept is never re-tracked as a repeat.
Under „Leiter“ (a rollback) a delete is as in P15: a target goes with its moved facts, its sources stay merged into a
gone concept (hidden for good), an adopted ladder Kern merged away goes with its lecture (its end's core seed too). After
a delete under „Team“ and a rollback, a re-homed tracked ladder concept shows in the ladder deck under its new lecture,
its open ladder questions keeping the deleted lecture's soft `lectureId`. What stays lost: `docs/concepts-graph.md › "OPEN"`.
