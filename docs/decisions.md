# Decisions — what was decided, removed or deferred, and why

Read before proposing a design: it may already be rejected here. Dated, newest last.
Up to 2026-12-30 this is the log of the project this copy was split off from: „owner“, „he“ and the quotes are its
author. The current owner may decide otherwise — but should know why it was so.
Ids X1–X26 are the deferred follow-ups; guards and notes cite them.
Entries whose rules live on elsewhere, kept whole: the original project's archive.

## 2026-09 — feature freeze on new surfaces

No new product surfaces until the owner lifts the freeze (X10); lifted for Konzept-Lernen
(v2), 2026-09-24 (the Modul-Space, lifted 2026-10-20, was removed 2026-11-24). Fixes and the listed
follow-ups stay allowed. Owner-only exception: comparison mode (`docs/llm-providers.md` §1.4), gone with v1 on
2026-11-29.

## 2026-09 — restructure: layer × domain

The repo was restructured without behaviour change, proven by oracles against one reference commit, `9a7dcfa`.
What it decided lives where it is enforced: the root note (layout table, rules 9 and 13), the guards
(`tests/AGENTS.md`) and X3, X12, X14–X16, X23, X24 and X26 below. The full record:
the original project's archive.

## Premium design audit — deliberate deviations

Moved whole to the original project's archive (2026-11-29, budget): the 2026-07 audit's fixes
and the deviations not to re-flag. A design-audit id in a comment (IA-, AX-, CC-, EL-, EM-, IS-, LS-, MC-, MO-, MT-, PP-,
TY-) is a decision, not a bug.

## Follow-ups (deferred on purpose — never done inside another change)

| id | item | why deferred |
|---|---|---|
| X1 | grant registry deriving the hand-synced grant lists | touches fail-closed access (`src/lib/access/AGENTS.md` Mirrors) |
| X2 | nav/tab registry (sidebar, bottom bar, keyed wrappers) | logic change |
| X3 | React context, `useLang()`/`t()` for the inline ternaries, overlay registry | owner decision only |
| X4 | de-duplicating helpers (`runNdjsonJob`, `useArmedConfirm`, `useLatestRef`, …) | behaviour-bearing; one at a time, each with an oracle |
| X5 | moving state from the orchestrator into views | lifetime change |
| X6 | JSX de-duplication (modal shells, close buttons, switches) | markup risk; needs a visual oracle |
| X7 | unifying the hand-synced copies (task-heading grammars, Berlin-day helpers, `ARM_CONFIRM_MS`, credit tables, timezones, tutor roles) | logic change; the Mirrors rows guard them meanwhile |
| X8 | prompt fragment composition, per-language prompt files | escaping and byte risk |
| X9 | fanning a v2 run out into a call per concept or per question (v1's half moot since v1 left, 2026-11-29) | v2 budget: 2026-09-24 entry |
| X10 | new product surfaces other than Konzept-Lernen (v2); the Modul-Space (`/modul`, removed 2026-11-24) | feature freeze; owner removed it |
| X11 | route bodies into lib, shared route guards, route groups | status codes differ per copy; text pins |
| X12 | splitting `prisma/schema.prisma` | spans every domain; backup parses one file |
| X13 | splitting the other large files kept whole with section banners | no proof tooling per file yet |
| X14 | `server-only` / `client-only` packages | the tsx suites import server modules |
| X15 | barrel `index.ts` files | Next advises against; folders mix client and server |
| X16 | renames (`gemini-cli-*` → `agy-*`, …) | breaks basename greps and pinned paths |
| X17 | build and deploy surface (trace fix, ignore files, dev DB fallbacks) | deploy risk |
| X18 | deleting relay scripts, unused template assets, historical SQL | owner decision |
| X19 | test-harness unification | test logic change |
| X20 | `.claude/rules`, `.agents/rules`, skills, `GEMINI.md` | tool asymmetry; `AGENTS.md` + `CLAUDE.md` pairs serve both tools |
| X21 | unifying `srs-app` paths | parity ended 2026-07-18 |
| X22 | shared constants for the stop and progress copy | runtime text change |
| X23 | downgrading the prompt snapshot to SOFT | owner choice |
| X24 | promoting SOFT rules to HARD | would block hotfix deploys on hygiene |
| X25 | a similarity rule against notes restating root rules | flaky thresholds; notes cite rule numbers instead |
| X26 | the `TaskTraySlot` view out of the orchestrator (planned as D15a-2, about −2 KB) | not run in the restructure; the file stays size-allowlisted |

## 2026-09-24 — Konzept-Lernen (v2): one-call rule and freeze lifted for v2 only

The owner lifted X9 and X10 for one surface, Konzept-Lernen (grant `concepts`), built beside
v1 to replace it: the concept is the scheduled card, a question only renders it. v1 keeps
ONE quiz-generation call and byte-identical OFF paths. v2's budget is fixed: upload 2 calls
(inventory with the material; first questions), graded batch 2 (one grader; one writer for
the next questions), refill 1, and the student's Einspruch, 1 call for one question on
request. Fanning a run out into a call per concept or per question stays rejected. The grant
list's agreed ceiling (then documented beside v1's comparison-mode gate) admits this one grant. The owner's design decisions that day and the build steps, each tested
by him before the next: `docs/concepts.md`.

## 2026-09-25 — Konzept-Lernen: team engine

The owner lifted the call budget for engine `team`: a durable DB task queue, one drainer per
user, DAGs expanded by code (no LLM orchestrator), per-run caps in `docs/concepts-team.md`.
The ladder keeps its budget; v1 stays ONE call.

## 2026-11-24 — Modul-Space removed; modules pause and rename; the archive read by its own structure

Moved whole to the original project's archive (2026-11-30, budget). Still binding: `/modul`, its
routes, hooks, sidebar list and suites are deleted and must not be rebuilt (X10 holds for it again); `ModuleLink`,
`ModuleTodo` and `ModuleNote` stay in the schema, read by no screen — a module rename still moves their rows
(`src/lib/concepts/concept-module-rename.ts › renameModule`). Pause, rename and the archive's folders: the entry.

## 2026-10-20 — Konzept-Lernen's connection features off

Owner: „mega unnötig … Verschwendung von calls — raus“. Off by one switch (`src/lib/concepts/concept-policy.ts ›
CONCEPT_POLICY`, `connections`): the week run („Verknüpfungsfragen“), „Zusammenhänge“, merge taps, a card's
„Verwechslungsgefahr“ list; the night merges only certain repeats. Code and suites stay dormant
(`docs/concepts-graph.md`). Don't propose graph, merge-tap or week-run features again.

## 2026-10-23 — Konzept-Lernen: die KI bewertet jede Antwort

The owner: the AI grades every Runde, leniently — good enough counts, not 100 % —; „Prüfen“ shows only what the PDF says.
Code keeps keys, dates, caps. Quick answers: ≤ 8 per flash call after a 30 s hold; deep ones a pro call each; a single
choice or bare true/false tap is compared directly; blank or „Weiß ich nicht“: no call (`docs/concepts-grading.md`).

## 2026-11-01 — picture taps off; the Outlook link removed

Owner, about the figure-fact taps: „ich vertraue der KI“. `CONCEPT_POLICY` (`pictureTaps`) is off: nothing asks for his
„Stimmt“ on a figure fact; the night confirms them by code. Don't rebuild a confirmation tap. The same day the Outlook
sidebar link and its grant went („kann raus“); `prisma/schema.prisma › AppConfig` keeps `outlookOverride`, dormant. A
real inbox would need his own Microsoft sign-in app: ask first.

## 2026-11-03 — Zeitkonto; „Heute frei nehmen“ removed

A machine endpoint (`src/lib/concepts/tv-status.ts`, `/api/tv/status`) says whether today's Heute was done by 23:00
Berlin, for a device that grants screen time the next day (X10 lifted for this one). Closed while `TV_STATUS_SECRET` is
empty. A day off can only be given back: the budget route refuses `offToday: true`.

## 2026-11-05 — the upload Linker off

Owner: „pretentious … introduces unneeded complexity“. `CONCEPT_POLICY` (`linker`) is off: no Linker call at upload,
none revived at night; link partners come from the Reader and the builders. Cross-lecture mix-ups are not to come back
through the Linker; the graph back on needs both switches on.

## 2026-11-19 — Abo-Modelle ohne Deploy; die Denkstufe wird einstellbar

Moved whole to the original project's archive (2026-11-30, budget): Abo models switched on in
Settings (once: the admin page) without a deploy, the thinking level per account; its rules live in `docs/llm-providers.md`.

## 2026-11-19 — Modelle und Denkstufen an einem Ort

Moved whole to the original project's archive (2026-11-30, budget): one place for models and
thinking levels, Settings › „KI“ since the admin page left; its rules live in `docs/llm-providers.md › "One place"`.

## 2026-11-19 — the decisions log is consolidated, not squeezed

Owner: „the context of entries a lot of sessions ago isn't that important.“ The practice drawn from it: when this
file is full, an old entry whose rules are enforced elsewhere moves to `docs/archive/` whole and keeps a pointer here —
rather than shortening sentences, or leaving a new decision out for lack of room (which happened that morning).

## 2026-11-26 — Obsidian export; the question engine keeps its partners

Moved whole to the original project's archive (2026-12-30, budget); its rules live in `docs/concepts-obsidian.md`.

## 2026-11-28 — Konzept-Lernen: a team lead above the planner (watch-only)

Owner: orchestrators that see all the data and tell him on a notepad, never „trigger happy“. Role `lead`: at most ONE
call a night, planned by code only when his inputs changed; it reads a brief code counts and writes notes — no plan
row, date or setting (`docs/concepts-lead.md`). 2026-09-25 holds: code expands every DAG and picks every question and
date; a model judges and tells. Levers and module leads come later, each after its notes were read.

## 2026-11-28 — size caps raised to 40,000 B

Owner: the caps held builds back. Code and docs 40,000 B (were 28,000 and 30,000): `scripts/size-ratchet.ts › CAP_CODE`.

## 2026-11-28 — „Aufholen“: his switch against the night's parking

Owner: weeks of uploads without a Runde, then studying before the exams. A fifth module switch, off by default
(`docs/concepts-exam.md`): every „on“ returns what the night parked before he ever answered it, and while on nothing of
the module is parked. It rests no row and forces nothing into a day. Simulated on his term it buys 29 points of T1 recall
and costs 6 of Kern at target (`docs/concepts-algorithm.md`). The lead may recommend it, never switch it.

## 2026-11-29 — R and Klausurmodus removed

Owner: „we aren't even using R in our lectures“ — statistics there is done in JASP (point-and-click; nothing in the app
runs it). Removed: the WebR console (Uni-Portal „Statistik (R)“, the R pill on every answer card in v1 and Konzept-Lernen),
the R plots on result cards, the R grading addendum and markers, and „Klausurmodus“ (v1 header toggle, the desk and
Bewerten-bar switches, the mock sitting's override, the `EXAM_MODE` grader field), whose only job was to lock R. The two
`examMode` columns stay (prod has them, `prisma/AGENTS.md`) and are no longer written. Don't rebuild an in-app R console.

## 2026-11-30 — Referat projects: the freeze lifted for one section

Owner: „another feature that is isolated from the other uni stuff … a project prep or Referat where there is an extra
section where I can select a module and dump things like sources and also give it the Referat task“. X10 is lifted for
this one surface (tab `referat`). Decided with it: a project is a module of its own, never a second engine — the team
upload, the Runden, the depth dial and the night serve it unchanged, and one scope keeps it out of his days
(`docs/concepts-project.md`); its presentation day is a field of the project, never an `Exam` row (an exam day gives his
calendar no minutes and stretches the exam period); its minutes are extra, outside the day's budget. Built in steps he
tests: step 1 has no new prompt, role or run kind; the task-reading „Rahmen“ call and presentation items are not built.

## 2026-12-29 — „Klausur-Sprint“: a module learned only in the last month

Owner: „a mode where for one module or … as many modules as you like have a high intensity learning sprint … it is really
just about making the pupil pass the module“. Built as a module switch and a scope of its own (`docs/concepts-sprint.md`),
not as a second engine: the dials that grade him stay, only what is offered and in which order differs. Decided with it: no
minute limit and no share of his normal day (he studies there as long as he wants); 30 days for every module; the module
leaves Heute's own Runden while it waits and while it runs.

## 2026-11-29 — v1 removed: Konzept-Lernen is the only engine

Owner: „strip out the whole v1 engine — v2 is the way better one … maybe just keep the prompts of it somewhere where
it's clear it's legacy … so it isn't redeployed all the time and on live“. Removed from the app: v1's upload pipeline
(topic split, blueprint, quiz 1, tutor and podcast prompts) and its call-adding grants (ledgerStep, coExaminers5,
generators5, blueprint4), the grading pipeline (co-examiners, chief examiner, Verständnis-Check, follow-up quizzes),
the review ladder's writers, the quiz screen, the v1 dashboard, library and legacy lane, the Live-Tutor and its voice,
the interactive mode, the feedback history and translator, comparison mode, the Settings explainer (it drew v1's
pipeline) with its `pipelinePrompts` grant, v1's NotebookLM podcasts, and every v1 suite. An account without the
`concepts` grant now sees „Konzept-Lernen ist noch nicht freigeschaltet“ — switching Konzept-Lernen off no longer
falls back to anything.

Kept: every table and column (`SRSItem`, the grant columns; Cloud Run and the rented server share the database, and a
rollback is a deploy of the tag), the ReviewLog history Statistik reads, the frozen URLs as stubs (`quiz`, `quiz/submit`,
`grade/shortcut` answer 410 Gone; `/quiz/[id]`, `/tutor/[id]` land on the dashboard; `calendar` is an empty calendar;
`push/due` sends nothing), the shared answer card and the ladder's result card. The whole engine is the git tag
`v1-final` (e12a205); its prompt text, verbatim, in `legacy/v1/` — excluded from tsconfig, eslint, the guards
(`tests/guards/repo-graph.ts › trackedFiles`), `.dockerignore` and `.gcloudignore`. The doc blocks that described only
v1: the original project's archive. Don't rebuild v1 or port its pieces back piecemeal.

## 2026-11-30 — the rules reviewed: a limit is a prompt to look, never a wall

Moved whole to the original project's archive (2026-12-30, budget). It lives on in the root note's rules and in
`tests/AGENTS.md`: a cap or a budget asks you to look; it is never a reason to skip a fix, cut a
prompt or leave out a test. X10 since then: a new surface is built when the owner asks for one, never on an agent's own idea.

## 2026-12-01 — the page no longer waits for the day plan; one plan per visit

Moved whole to the original project's archive (2026-12-30, budget); how the desk and the Bibliothek load lives in
`docs/concepts-desk.md`. Still binding: no awaited deck read in `src/app/page.tsx`, no `fetchDayPlan` in a library or
profile read; a visit costs the NUMBER of its queries, so reads begun side by side save nothing.

## 2026-12-01 — „Runde beenden“ removed; the sticks' question made cheap

Owner: „i dont want lt BE able to Stop a Quiz before i havent [g]otten everything right i can only Pause … Just remove
that beenden Button thats IT“. A study Runde's bar has no end button (`src/components/concepts/ConceptRundeBar.tsx`): the
Runde ends when its last question is answered — the summary posts the end —, until then „Pause“ is the only way out. The
route still takes `{action:"end"}` (the summary needs it); an ended Runde counts as done for the day,
which is why the button went. A mock sitting keeps „Abgeben“. Don't put an early end back into a study Runde.

`src/lib/concepts/tv-status.ts` answers from the latest day view any deck read left (`src/lib/concepts/widget-cache.ts`)
while no study Runde started or ended since: a plan read per question from a device that polls every few minutes was
11–23 s of the server each time.

## 2026-12-30 — Konzept-Lernen: tutors who read what he wrote

Owner: „You have my Trust … a Mastermind Tutor that Plans verything meticlasly … He knows me so Well and what i wrote and how
i write“; „a Team of tutors with different Levels“; „no cornyness“. Built (`docs/concepts-tutors.md`): a tutor per module reads
his answers at night, the lead becomes the head tutor and picks at most two answers to come back to, a follow-up question
quotes his own sentence, the depth and relearn authors get his firm patterns, a note can be answered. This lifts „watch-only“
(2026-11-28) for one thing only: which answers are asked back about. Kept: code expands every DAG and picks every date.

Rejected: a picture that grows from the last picture (a wrong reading would feed itself — his „weird ai inversion loop“); the
picture in the grader's hands (a tutor's opinion would become a grade); a chat; a page that shows him his profile; praise or a
greeting. Not measured: any of it on a real model or on his data.

## 2026-12-30 — the Hörsaal is off for now

Owner: off „for now“. The Hörsaal is behind `CONCEPT_POLICY.hall.on` (false): hidden, its routes closed, no call spent;
nothing deleted (`docs/concepts-hall.md › "Switched off"`). Don't remove its code, and don't switch it on without his word.

## 2026-12-30 — this copy: a server of its own from the first day

This repository was split off as a stand-alone copy. Decided with it: the database runs on the owner's own server from
the first deploy (`VPS_DB=first`, no Turso), uploaded files lie on that server's disk (`STORAGE_DIR`, no Google bucket),
the Gemini subscription alone is enough (no API key needed), nobody is admin unless `ADMIN_EMAILS` names them, and no
address is built into the scripts (`.env.server`). `docs/flat-rate-server.md` describes it, `SETUP.md` sets it up.

## 2026-12-30 — explanations wait behind a „?“

Owner: „so much explaining Text … under so many switches and tabs … That is fine but it needs to be hidden … a question mark,
a small one“; the app has to look simple to someone new. Every explaining paragraph moved behind a small „?“ beside its
label (`src/components/ui/HelpTip.tsx › HelpTip`); the sentences stayed as they were. What stays on screen: `src/components/AGENTS.md ›
"Explanations"`. Don't put a paragraph back under a switch.

Rejected: the hover bubble (`src/components/ui/Tooltip.tsx › Tip`) — it never opens on a phone; an accordion under each
label — it moves the page while he reads; a help page of its own — nobody looks there for one switch.

## 2027-01-02 — ChatGPT as a third source of the AI

Owner: „chatgpt codex api should also be an option not just antigravity cli“. Built: the ChatGPT subscription through OpenAI's
Codex CLI, beside the Google subscription and the paid API (`docs/llm-providers.md` §1.5). It has no paid fallback, and the
CLI version is pinned because its tools have to stay switched off.

Same day, owner: „ich kann chatgpt und antigravity theoretisch gleichzeitig haben sodass die sich abwechseln … und das Kontingent muss
auch gut gelesen werden“. So „Beide Abos“ (§1.6): lanes of both side by side in the queue, each call handed over when one cannot, the
ChatGPT quota in the meter. Work follows what is left, not a strict one-two: strict turns would stop at the smaller quota.

Left out: an OpenAI API key as a source (a provider of its own with prices and metering; not asked for in that word), a
thinking level of one's own on ChatGPT. Pictures were left out as well until the owner said „codex macht auch Fotos“ (same day): they
follow the source now (`docs/concepts-merkbild.md`).
