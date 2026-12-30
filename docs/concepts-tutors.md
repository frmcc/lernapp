# Konzept-Lernen — the tutors (engine `team`)

A team of models that read what he actually wrote, and one of them, the head tutor, who decides what comes back to him.
Owner, 2026-12-30: „a Mastermind Tutor that Plans verything … so He knows me so Well and what i wrote and how i write“,
„a Team of tutors with different Levels … working together through These calls“ — and, before it, „no cornyness“. Hub:
`docs/concepts.md`; the head tutor's brief, notes and logbook: `docs/concepts-lead.md`; roles and run caps:
`docs/concepts-team.md`; the decision: `docs/decisions.md` (2026-12-30).

## Why it exists

Until then every model that wrote him a question saw the lecture and at most a grade; the lead saw counts, never a
sentence of his. Nobody read across his answers, so nothing in the app could notice that he names the step and leaves out
the reason, in one module or in three.

## Who does what

| level | role | reads | gives |
|---|---|---|---|
| module tutor („Fachtutor“) | `tutor` | his answers in ONE module, with question, expected answer and grade | the module's picture: how he thinks and writes there, each statement with his own words |
| head tutor („Haupttutor“) | `lead` | the counted brief, every module's picture, what became of the last follow-ups, his replies to notes | notes on the desk, and which answers the team comes back to |
| follow-up author | `author_follow` | the picked answers, the concept's facts | one question per pick that quotes his sentence and asks on from it |
| the authors | `author_depth`, `relearn_author` | as before, and the module's firm patterns (a LEARNER part) | tomorrow's questions, asked so that his pattern shows |
| blind check | `item_check` | the follow-up like every other question | live or rejected |

Models and thinking levels: /admin › „Modelle“ › „Je Rolle“; defaults in `src/lib/team/team-role-picks.ts` (Neon: tutors and
head tutor high, follow-up author medium).

## One night

1. `src/lib/team/team-tutor-reducers.ts › planTutors` (code, 0 calls), from `plan_night`: follow-ups he has not met yet move
   to the new study day (at most `followKeepDays`, then they are retired); then one `tutor` task per module with at least
   `freshMin` new answers since its last picture, most new answers first, at most `modulesPerNight`. No new answers → no
   call. A past, paused or waiting module is not read.
2. **The module tutors** (`src/lib/quiz/team-tutor-io.ts › tutorIO`): his answers of the last `windowDays`, new ones first, at
   most `answersMax` (`src/lib/concepts/concept-tutor.ts › rankAnswers`). Ticked answers are left out: they hold no words of his.
3. **Proof** (code, `› pictureOfReply`): every quote is searched in the answer it names; one that is not there is dropped, and
   what has no quote left goes with it.
4. **The head tutor**, once the tutors are done (a failed one does not hold it up): notes as in `docs/concepts-lead.md`, and
   at most `followPerNight` FOLLOW picks from the answers the tutors offered.
5. **The follow-up author** (`› followIO`), ONE call for all picks. Code (`concept-tutor.ts › followProblem`) refuses a
   question that does not quote him, quotes words he never wrote, or gives its answer away; then the blind check.
6. **The next day** his Runde opens with it, labelled „Nachfassen“ (`src/lib/concepts/concept-runde-store.ts ›
   waitingRetries`): „Du hast geschrieben: ‚…‘. Was ginge schief, wenn …?“

Calls: the night's cap grew by the tutors' own (`src/lib/team/team-night.ts › TUTOR_CALLS`), so the authors keep exactly the
budget they had. Off: `CONCEPT_POLICY.tutor.on` — no call, no row, and every author's call as before.

## The three rules (all enforced by code)

- **Proof.** Nothing is said about him without his own words. A pattern is `firm` from `firmQuestions` different questions on
  (an answer and its follow-up count as one). Only firm patterns reach an author; a single answer is a hint, shown to the
  head tutor as one.
- **No loop.** A picture is read from his answers alone, every time from the start. No tutor ever sees an earlier picture, so
  a wrong reading cannot feed itself, and what he stopped doing disappears by itself after `windowDays`. One row per module,
  rewritten whole (`ConceptLeadNote`, kind `picture`).
- **No verdict.** The picture never reaches a grader, the planner, a date or a dial. What he knows is measured by his answers
  alone.

## The follow-up question

An item of family `retry`, key `follow:<attemptId>`: one per answer, ever. Only on an answer of the last `followDays` days
whose result he knows (`src/lib/concepts/concept-tutor-store.ts › followSources`: a quick answer's verdict stands under it at
once, a deep one counts once he opened it), and never on an answer to a follow-up. It books on no unit and moves no date: his
plan is the same with it or without it, but for the minute it takes. It is graded like every other answer. What he wrote
to it reaches the head tutor's next call (FOLLOW_UPS), and the module tutor as part of his answers.

## Answering a note

„Antworten“ on a note (`src/components/concepts/ConceptLeadNotes.tsx`, `POST /api/concepts/notes {id, reply}`, at most
`replyChars`) takes the note off the desk and makes the next night's head tutor call due; it reads his words as HE_REPLIED.
Nothing answers at once: it is a note to the team, not a chat.

A note that puts a sentence in his mouth he never wrote is dropped (`concept-tutor.ts › inventedQuote`).

## What is not known yet

- No real model has run any of these prompts; whether Neon's patterns are the ones a good teacher would name is open.
  The first thing to read after the first nights: the `picture` rows and the warnings of `tutor` tasks (dropped quotes).
- Every number in `CONCEPT_POLICY.tutor` is a judgement, no measurement; no simulator models a tutor.
- Whether the LEARNER part makes the authors' questions better or only different.

## Not to be added without the owner

A chat with the tutor, a greeting or praise, a screen that shows him his „profile“, the picture in the grader's hands, a
date or a dial moved by it.

## Suites

`teamtutor`: `tests/test-team-tutor.ts` (pure) — which answers a call reads, the proof of every statement, firm and hint, what
the authors and the head tutor see, the follow-up's refusals, both parsers. `tests/test-team-tutor-db.ts` (DB) — a whole
scripted night: tutors, picture, head tutor, follow-up, blind check, his next Runde opening with it; carrying and retiring;
which answers are open for one. `teamlead`, `teamnight`, `teamdepthio` hold the parts that existed before. Seen in the browser
on 2026-12-30 (phone and desktop width, seeded rows): the note with „Antworten“, a failed send that keeps his words, the
Runde that opens with „Nachfassen“.
