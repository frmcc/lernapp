# Konzept-Lernen — the team lead, since 2026-12-30 the head tutor (engine `team`)

A model that sees the whole picture once a night and writes notes: to the student on the Heute desk, and to the team's
logbook. Since 2026-12-30 it also reads the module tutors' pictures of him and picks the answers the team comes back to
(`docs/concepts-tutors.md`). **It changes no date, no setting and no grade.** Owner, 2026-11-28; hub: `docs/concepts.md`; roles and run caps: `docs/concepts-team.md`; the decision: `docs/decisions.md` (2026-11-28).

## Why it exists

Until 2026-11-28 no model saw the whole picture: the workers each see one lecture or one answer, and the planner (code)
sees only its rules. The owner's live data showed what that costs. He uploaded 110 lectures and answered 19 questions:
the 10-study-day rule parked 906 units nobody had asked him, four of six modules had no exam date (so their parked units
had no day to return on), eight Kern concepts had no question while their call failed every night for up to 23 nights —
and every sign of it sat in task warnings nobody reads. His wish, in his words: orchestrators that „have access to all
the data“, are „intelligent and aware“ enough to see „this guys isnt doing anything“ and then not change things, never
„trigger happy“, with „a small notepad … to communicate a message to me“; models that are not „too rigidly confined“,
„a collaborative team“, and „nothing … builds up that would break them or create a weird ai inversion loop“.

## The rule of the design

**The model judges and tells; code calculates.** The planner keeps choosing every question and every date by formula
(`docs/concepts-schedule.md`): thousands of units a night, the same answer every time, tested by suites and the
simulator. The lead reads a brief and says what the fixed rules cannot see. `AGENTS.md` rule 7 holds: no model output
decides how many calls follow — the lead is ONE call a night at most, planned by code.

## One night

1. **Brief** (code, 0 calls): `src/lib/team/team-lead-reducer.ts › planLead`, the last step of `plan_night`, reads
   `src/lib/team/team-lead-brief.ts › buildLeadBrief` — about a dozen counting queries, every number fresh: his answers
   (never their time — he leaves questions open while he pauses), the lectures, each current-semester module with its
   exam date, switches, Kern and T1/T2 rows (waiting, learning, known, parked) and Kern without a question, what the
   planner parked, how the last 7 nights and the last 14 days' uploads ended (failed tasks grouped by role and reason),
   and the queue. The record: `src/lib/concepts/concept-lead-brief.ts › LeadBrief` (fixed size: ≤ 12 modules, ≤ 5
   failure groups). It is stored once per study day (`ConceptLeadNote`, key `brief:<day>`). Its text
   (`› renderBrief`) ends with the planner's own rules in six lines (`› plannerRules`, rendered from `CONCEPT_POLICY`:
   the intake cap, the days until a unit is parked, the sweep days, what each switch does, and „Aufholen“ by its name
   on his screen — `docs/concepts-exam.md`) — without them „parked“ would be a word, with them the lead can say what a
   number means for him and which switch answers it.
2. **Is a call due?** `src/lib/concepts/concept-lead-brief.ts › leadDue`: only on the first brief, when
   `› leadSignature` changed, or `CONCEPT_POLICY.lead.everyDays` after the last call (a heartbeat, so a note that no
   longer holds can be closed); since 2026-12-30 also when a module tutor reads tonight or he answered a note
   (`src/lib/team/team-lead-reducer.ts › planLead`). The signature holds HIS inputs and the world's: answers, lectures, each module's exam
   date and switches, which failures exist, whether the queue is stuck. It leaves out what the planner moves by itself
   (parked and overdue rows) and what drifts with the calendar. **No input → no call → nothing is said and nothing
   changes** — enforced by code, not asked of the model.
3. **The call** (role `lead`, `ROLE_STATIC.lead`; prompts `concept_lead` + `concept_language`): the brief with a
   SINCE_LAST_BRIEF line against the brief of the last call, the tutors' PICTURES and FOLLOW_UPS, then up to `memoryNotes`
   of its own recent notes (with his answer to one, HE_REPLIED). All stand behind the `concept_team_data` line. Composer and parser: `src/lib/quiz/team-lead-io.ts › leadIO`.
4. **The reply**: one STATUS block (STATE quiet | watch | act, SUMMARY), FOLLOW blocks (PICK, AIM), NOTE blocks (TOPIC, FOR
   student | team, TEXT, WHY) and CLOSE blocks (TOPIC). `src/lib/team/team-lead-reducer.ts › leadReducer` writes them to the logbook
   (`src/lib/concepts/concept-lead-notes.ts`) and turns the picks into at most one follow-up call, nothing else.
5. **The desk**: `src/components/concepts/ConceptLeadNotes.tsx` shows his open notes above the day; they come with the day
   view (`ConceptDayView.notes`), so they never push the Runden down after they are on screen. „Warum?“ opens a note's
   numbers, „Gelesen“ takes it off (`POST /api/concepts/notes` `{id, read: true}`), „Antworten“ sends the team a line of
   his (`{id, reply}`).

It runs inside the night run (`team-night.ts › runPlanNight`): its call comes from the run's cap, never from the
authors' planning budget (a night at its cap asks again the next night), its task has the night's lowest priority, so no
author waits for it, and a repeat of the same night plans no second one. A failed brief read or a failed call is a
warning; the night's plan never depends on its lead. Off: `CONCEPT_POLICY.lead.on` (no read, no row, no task).

## Room to think, limits only on actions

The prompt gives no checklist: the lead may use everything in the brief and draw its own conclusions, and what it
would change it writes as a note to the team (`FOR: team`), so its judgement is on record before it is given a lever.
The limits are code's and concern only what it can touch: the count of calls, what a reply may write (notes), how many
notes a night (`studentPerNight`, `teamPerNight`), their length. They are values of `CONCEPT_POLICY.lead`, so a
stronger model is given more by changing a number, not the design. Its model and thinking level are picked like every
role's: /admin › „Modelle“ › „Je Rolle“ › „Haupttutor“ (`src/lib/team/team-role-picks.ts`).

## What keeps years of nights from piling up

- **Facts come fresh.** Every number of a brief is counted that night. Nothing a model wrote is ever stored as a fact.
- **Its own words are marked as its own.** A call sees at most `memoryNotes` of its earlier notes, each with what became
  of it (open, read, closed, expired), and the prompt says they are no facts and may be wrong.
- **One row per topic.** A note lives under `note:<topic>`; the same topic later rewrites that row. Nothing stacks.
- **A ceiling.** Notes expire after `noteDays`; at most `notesOpenMax` are open for him (the older expire); briefs and
  settled notes are deleted after `keepDays`. The brief has a fixed size whatever the history.
- **No nagging.** A note he read stays read for the same wording; a new wording reopens it only `reopenDays` later. Until
  then the new wording is not stored (`src/lib/concepts/concept-lead-notes.ts › applyLeadNotes`, counted as `held`): stored,
  it would stand as words he read, and the same words would stay hidden for good. The lead brings it up again on a later
  night if it still holds.
- **A reply names the writing it answers** (`› replyToNote`: the instant and the note's day). A night may run on the
  evening before the day it plans, so a note's day can lie ahead of the day he answers it on; comparing the two days hid
  the answer to a same-evening reply (fixed 2026-12-30).
- **No role writes another's rules.** The lead cannot change a prompt, a policy number, a grade or a question, and its
  notes are never an instruction to another role: they are read by him and by the next lead call, as material.
- **It cannot grade itself.** What it is judged on later — mock exams, held-back questions — is nothing it can move.
- **The planner never needs it.** Switch it off, or let its call fail every night: he studies exactly as before.

## Later stages (not built)

1. Levers: a short list code implements and bounds, each undoable and expiring, refused by code while no answer
   arrived since the last decision. The hold on parking is HIS switch since 2026-11-28 („Aufholen“, a module's line
   names it as `aufholen`): the lead can recommend it in a note and sees in the next brief that he switched it.
   „Klausur-Sprint“ (`klausur_sprint`, 2026-12-29) is his too: the brief says its overdue units are no backlog.
2. A lead per module that reports to this one: built 2026-12-30 as the module tutors, which read his answers instead of
   counts (`docs/concepts-tutors.md`).

## Suites

`teamlead`: `tests/test-team-lead.ts` (pure) — the signature and the due rule (two nights without input are quiet; an
answer, an upload, an exam date, a switch or a new failure asks for the call; the heartbeat), the deltas and the text of
a brief, the parser (one STATUS, a note without topic or text dropped, a close that is also written dropped), the
role's static facts and the policy as shipped. `tests/test-team-lead-db.ts` (DB) — the brief read from a seeded account,
`planLead` (stored once, quiet nights keep the heartbeat, a failure that went away is a change, no call left, off), the
reducer (one row per topic, read stays read, reopen after the rest, closes, the night's caps, expiry, the open cap, the
prune, nothing but the logbook written), the composer (BRIEF and NOTES behind their data lines), `plan_night` planning
the one task, and the desk's reads. Prompts: `test:snapshot`, `test:parity`. Seen in the browser on 2026-11-28 (desktop
and phone width, seeded notes): the cards above the day, „Warum?“, „Gelesen“. Not done: no real model has answered the
prompt yet — the first night after the deploy is its first reply.
