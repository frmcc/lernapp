# Glossary — German UI words, their meaning, their domain

The UI is German; code and docs are English. Each term: meaning · domain · anchor.

- **Abo / Gemini-Abo** — also `gemini-cli`, `agy`, Antigravity CLI and "subscription
  provider": five names, one thing — the owner's Google AI Pro subscription, driven
  through the Antigravity CLI. Personal (root rule 2). llm ·
  `src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_MODELS`.
- **ChatGPT-Abo** — also `codex`, Codex CLI: the owner's ChatGPT subscription as the app's AI. Personal (root rule 2).
  llm · `src/lib/llm/codex-models.ts › CODEX_MODELS`.
- **Beide Abos** — the Google and the ChatGPT subscription in turn, by what is left of each. llm · `src/lib/llm/subscription-pair.ts`.
- **Bibliothek** — the tab listing modules and their lectures. library (components only) ·
  `src/components/shell/MobileBars.tsx › "Bibliothek"`.
- **Modul** — a course, `subjectMain`, grouping its lectures (v1's generated unit of the same name left
  on 2026-11-29). concepts · `prisma/schema.prisma › ConceptLecture`. In Konzept-Lernen a module
  can be **pausiert** (nothing of it in the daily Runden, nothing lost), on **Aufholen** (facts the night **geparkt**
  hat — took out of the daily Runden unasked, until the sweep days before the exam — are back, and no more are parked)
  and **umbenannt** (every row follows). concepts · `docs/concepts-exam.md › "Module: pausieren, umbenennen"`.
- **Klausur-Sprint** — a module's switch: it rests until 30 days before its exam, then he learns it as much a day as he
  likes, in a section of its own on Heute, what carries the exam first. concepts ·
  `src/lib/concepts/concept-sprint.ts › planSprint`; `docs/concepts-sprint.md`.
- **Fachtutor / Haupttutor** — the models that read his own words at night: one per module (role `tutor`), and the one that
  sees all modules, writes „Notiz vom Team“ and picks what the team comes back to (role `lead`). A **Nachfassen** question
  quotes his sentence and asks on from it. concepts · `src/lib/concepts/concept-tutor.ts › pictureOfReply`;
  `docs/concepts-tutors.md`.
- **Referat** — a presentation or project he prepares in a section of its own: sources, a task, its own minutes and
  Runden, never part of Heute. A **Quelle** is a file added to it, built like a lecture. concepts ·
  `src/lib/concepts/concept-project.ts › projectSubjectOf`; `docs/concepts-project.md`.
- **Vorlesung** — one lecture: one `ConceptLecture` row (v1's were `SRSItem` rows, still stored). concepts.
- **Tag 1/3/7/21/60/180/365** — v1's review ladder, seven rungs; old ReviewLog rows still carry
  its labels. reviews · `prisma/schema.prisma › ReviewLog`.
- **fällig** — due today or earlier; Konzept-Lernen counts study days from 04:00 Berlin. concepts ·
  `src/lib/concepts/concept-days.ts › studyTomorrow`.
- **Wiederholung** — one review of an item, logged per attempt. reviews ·
  `prisma/schema.prisma › ReviewLog`.
- **Nachziehen** — the ladder result card's offer to re-retrieve any question graded below 60 %
  mastery (there is no pass check). grading ·
  `src/lib/grading/feedback-parse.ts › RETRIEVAL_MASTERY_MAX`.
- **Klausur** — an exam date that re-plans Konzept-Lernen's study days. reviews · `prisma/schema.prisma › Exam`.
- **Uni-Portal · TraiNex · HMU** — the mirror tab · the campus system it scrapes · the
  university. uni · `src/lib/uni/trainex.ts › "HMU"`.
- **Stundenplan · Materialien · Mitteilungen · Aktuelles** — timetable, course files,
  TraiNex mails, notices. uni · `prisma/schema.prisma › UniEvent`,
  `prisma/schema.prisma › UniMaterial`, `prisma/schema.prisma › UniMessage`,
  `prisma/schema.prisma › UniNotice`.
- **Mit Google anmelden · Prüfen · Abmelden** — the owner's actions on Abo logins (Settings › „KI“). llm ·
  `src/components/settings/AboLoginPanel.tsx › "Mit Google anmelden"`.
- **Google-Abo · Bezahlte API** — the two sources the app can run on, one at a time. llm ·
  `src/lib/llm/ai-source.ts › AiSource`.
- **Konzept · Rang A/B/C · Stufe 1–5** — Konzept-Lernen's ladder engine: the concept is the scheduled
  card, a question only renders it; Rang A is scheduled, B/C ride along inside A questions
  until promoted. concepts · `src/lib/concepts/concept-ladder.ts › applyRankCap`.
- **Merkbild** — a concept's visual mnemonic generated via headless `agy` (`image-generator` / Nano Banana)
  strictly on the personal Gemini-Abo; revealed alongside slide citations after answering in a Runde and inside
  concept cards under the due veil. concepts · `src/lib/concepts/concept-image-store.ts › armUploadImages`;
  `docs/concepts-merkbild.md`.
- **Team-Engine** — Konzept-Lernen's queued agent team (engine `team`). team ·
  `src/lib/team/team-drain.ts › runDrainSlice`.
- **Eigene Modelle** — grant `selfModels`: the account picks its models (the owner has it). access ·
  `src/lib/access/access.ts › EffectiveAccess`.
- **Muse · Contributor** — Meta's Muse Spark model on the Meta Model API; Contributor is
  the discounted tier on which Meta may train on the data. Not offered in this copy. llm ·
  `src/lib/llm/muse-models.ts › MUSE_MODELS`.
- **Warteschlange** — the task queue of running jobs. jobs ·
  `src/components/jobs/TaskQueuePanel.tsx › "Warteschlange"`.
- **Scribble** — handwriting canvas for Konzept-Lernen's answers, behind a grant. quiz ·
  `src/components/quiz/ScribbleCanvas.tsx`, `src/lib/access/scribble-access.ts`.
- **psych · studyProfile** — a column nothing in the app sets; "psych" adds the ladder grader's psych addendum. prompts
  · `prisma/schema.prisma › AppConfig`, `src/lib/prompts/psych-prompts.ts`.
- **VIP** — retired; survives only as a parameter name. llm ·
  `src/lib/llm/model-resolution.ts › "isVip"`.
- **`pipeline-*`** — `src/lib/jobs/pipeline-cancel.ts` stops a job (jobs); v1's explainer files of
  that name left on 2026-11-29.
- **Paper & Ember** — the design system (colours, motion). ui ·
  `src/app/globals.css › "Paper & Ember"`.
- **v1 · altes Quiz** — the first engine, one quiz per lecture (Blueprint, Co-/Chef-Prüfer, PASS/REPEAT,
  Verständnis-Check, Vergleichsmodus); removed 2026-11-29. Its terms: the original project's archive.
