# Konzept-Lernen: a lecture's short NotebookLM brief

Owner, 2026-11-29: a short way into a NEW lecture, right before its first questions — „it should
spark my novelty … how important this is … but short, make it NotebookLM brief type short“. Gemini
designs the creative direction, NotebookLM makes the short video or audio from the slides. He wants
both formats as options. Hub: `docs/concepts.md`; the NotebookLM queue it rides on:
`docs/concepts-notebooklm.md`; the stored files and their player: `docs/concepts-video-files.md`.

## Status

| step | what | state |
|---|---|---|
| 1 | One press on one lecture in the Bibliothek („Brief:“ → „Video“ / „Audio“), the brief stored in the app, played in the lecture row and before the lecture's first question in a Runde (he may skip it) | **built 2026-11-29** (this page) |
| 2 | A setting in Settings › NotebookLM („Brief vor neuen Vorlesungen“: off / Video / Audio) | not built |
| 3 | Made by itself at night for lectures starting tomorrow, capped per night | not built — only after he judged a real brief |

Never watched on a real NotebookLM account: whether the video „BRIEF“ format comes out short,
whether the audio file passes the MP4 check, and whether a brief makes him want to start.

## What happens on a press

1. `POST /api/concepts/notebooks {action:"brief", lectureId, format}` →
   `src/lib/concepts/concept-lecture-brief.ts › armLectureBrief`: one `ConceptNotebook` row of kind
   `brief_video` or `brief_audio` (at most one per lecture and format), `pending`, `manual`,
   `instructions` NULL. A lecture that is not his or not built: `not_found`; one with no line of
   argument, summary or Kern stored: `no_overview`, no row. The button shows only on a built team
   lecture with a file and a Kern.
2. `› ensureBriefDesigns` queues ONE call: a run of kind `brief` (cap `TEAM_RUN_CAPS.brief` = 3: the
   call and its two retries) with one task of the role `brief_design`
   (`src/lib/concepts/concept-team-dag.ts › briefStart`); the route kicks the drain.
3. The brief director (flash; `src/lib/quiz/team-brief-design-io.ts › briefDesignIO`, prompt
   `concept_brief_design`) reads only what the Bibliothek stores for the lecture
   (`concept-lecture-brief.ts › briefSourceOf`: FORMAT, module, title, the line of argument, the Kern
   names, the lecturer's objectives and check questions — no file) and answers one `BRIEF` block:
   HOOK, WHY, ARC, CLOSE, TONE.
4. The reducer (`src/lib/team/team-brief-design-reducer.ts`) cuts each field to its cap
   (`› BRIEF_DESIGN`, `› checkDesign`), sets them into code's frame (`nlm_lecture_brief`,
   `team-brief-design-io.ts › lectureBriefFor`, every value capped, so the whole stays under 2000 characters) and writes that
   onto the row (`› recordBriefDesign`). A model's text becomes another model's instruction only
   inside this frame.
5. Only now may the NotebookLM sweep claim the row (`src/lib/concepts/concept-notebook-store.ts ›
   directed`): its own notebook, the lecture's file(s), then ONE generate in NotebookLM's own short
   format (`src/lib/notebooklm/nlm-artifact-options.ts › briefOptionsFor`: video `BRIEF` in a style
   from the pool, audio `BRIEF` at `SHORT`) with the stored instruction
   (`src/lib/notebooklm/nlm-notebook-ops.ts › startBrief`). Then it is polled, downloaded by its
   type and stored like a concept's video; the audio file is an MP4 too and is served as `audio/mp4`.

## Rules

- **Never a brief without a direction.** No sweep claims a row whose `instructions` is NULL. A
  direction that fails for good ends the row in a retryable error (`› failBriefDesign`), and so does
  one nobody writes any more — its run cancelled or never made — two minutes after the row was last
  touched (`› healBriefDesigns`, run by the Bibliothek's read). „nochmal“ queues a new call.
- **A stored direction is kept.** A NotebookLM failure and its retry reuse it: no second model call.
- **Never an explainer in a brief's place.** `startBrief` posts once and never retries without the
  format options (a concept's `startVideo` does); a refused format (400) ends the row with „NotebookLM
  hat das Kurzformat abgelehnt“.
- **One generate at a time.** A brief — video or audio — counts as a video for the account's spacing
  (`src/lib/concepts/concept-notebook-auto.ts › videoSlotFree`, five minutes apart), its quota stop
  and the one-at-a-time download (`concept-notebook-contract.ts › MEDIA_KINDS`).
- **His press only** (step 1): every brief row is `manual`, so his „NotebookLM automatisch“ switch
  does not hold it back.
- A brief needs a notebook of its own (`notebookId` is unique): each one counts against the
  account's notebook limit (`docs/concepts-notebooklm.md › "NotebookLM limits and risks"`).

## Where he sees it

- **Bibliothek**, the quiet line under a lecture's header: „Brief:“ with „Video“ and „Audio“; then
  per format „Regie entsteht…“, „in Warteschlange“ / „ab HH:MM“, „entsteht…“, „Video ansehen“ /
  „Audio anhören“ (the player opens under the line, from the app's own address), „nochmal“
  (`src/components/concepts/ConceptLectureBrief.tsx`). The read carries `briefs` only for an account
  that has one.
- **Before the Runde's first question of that lecture** (`docs/concepts-runde.md`): when a Runde starts a new lecture
  whose brief is made and stored, the brief shows in the question's place — the newest finished one where both formats
  exist (`src/lib/concepts/concept-day-overview.ts › rundeIntros`, `RundeIntroView.brief`). Only the brief: no overview
  text, and no switch („Überblick zuerst“, which showed that text, is removed). It never starts by itself and nothing waits for
  it; „Los geht's“ and Enter skip it at any time. On his Pixel's Via only the video path is a tested exception
  (`docs/concepts-video-files.md`); an audio brief there is untested.

## The director's model

[owner, 2026-11-29: „the creative structure for the brief should be made by neon medium thinking“] While the account has
set nothing for the role, the brief director runs on Gemini 4 Neon at „medium“
(`src/lib/team/team-role-picks.ts › TEAM_ROLE_DEFAULTS`, `src/lib/team/team-models.ts › teamModelFor`) — only on an
account whose team runs on the Gemini-Abo. /admin › „Modelle“ › „Je Rolle“ › „Brief-Regie (NotebookLM)“ stays the one
place: it shows „Standard (Gemini 4 Neon)“ / „Standard (mittel)“, and a model or a level picked there wins. Neon is a
catalogue pick: if the Abo stops listing it, the call fails as a model failure and the brief shows its retryable error
until another model is picked there.

## Code and suite

`src/lib/concepts/concept-lecture-brief.ts` (rows, the director's source, the direction's run) ·
`src/lib/quiz/team-brief-design-io.ts` · `src/lib/team/team-brief-design-reducer.ts` ·
`src/lib/prompts/quiz-concept-brief-design.prompt.ts` · `src/lib/prompts/quiz-nlm-lecture-brief.prompt.ts` ·
`src/lib/quiz/concept-nlm-sweep.ts` (the brief's kickoff) · `src/components/concepts/ConceptLectureBrief.tsx` ·
`src/components/concepts/ConceptRundeIntro.tsx`. Column `ConceptNotebook.instructions`
(migration `20261129150000_concept_notebook_instructions`). Suite `conceptbrief`
(`tests/test-concept-brief.ts`): the direction through the real drain with a stand-in model, the
sweep against the fake wrapper.
