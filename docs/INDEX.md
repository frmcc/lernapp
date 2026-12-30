# docs/INDEX.md — domains, placement, one home per fact

## Domains

The closed vocabulary (`tests/guards/domains.json`). One word per product area, shared by
`src/lib/<domain>/`, `src/components/<domain>/`, the docs and the notes.

| domain | meaning (UI word) | lib | components | API segments (URLs frozen) | suites | note |
|---|---|---|---|---|---|---|
| access | per-user grants (Freigaben), plans, admin allowlist | ✓ | — | admin/models | access | `src/lib/access/AGENTS.md` |
| billing | Credits, pricing, checkout, metering | ✓ | ✓ | checkout, webhook/stripe | — | — |
| chem | chemistry/maths notation input and rendering | ✓ | ✓ | — | chem | — |
| concepts | Konzept-Lernen (the only engine since v1 left, 2026-11-29): lectures → concepts, facts, cards, due questions, Runden, exams | ✓ | ✓ | concepts/*, tv/status | conceptparse, conceptgrade, conceptflow, conceptstore | `src/lib/concepts/AGENTS.md` |
| explainer | the Konzept-Lernen flow map (pinned, not yet drawn; v1's Settings explainer left 2026-11-29) | ✓ | — | — | conceptflow | — |
| grading | Bewertung: the ladder's grader, the team's graders, the result card | ✓ | ✓ | concepts/grade, grade/shortcut (410 stub) | conceptgrade, conceptbatch, teamgrading | `src/lib/grading/AGENTS.md` |
| jobs | BackgroundJob stop/heartbeat, NDJSON streams, task tray, Warteschlange | ✓ | ✓ | jobs/cancel, debug/llm-calls | cancel, heartbeat | — |
| llm | LLM dispatch, Gemini-Abo (agy) and Muse (Meta API) providers, logins, models | ✓ | ✓ | admin/cli-logins | cli, cliserial, catalogue, clilogins, cliflow, muse | `src/lib/llm/AGENTS.md` |
| notebooklm | NotebookLM wrapper, videos, its re-login | ✓ | ✓ | notebooklm/status, admin/notebooklm | nlmopts, nlmrelogin | — |
| platform | GCS blobs, web push sending, secret sealing | ✓ | — | push/subscribe | — | — |
| prompts | all server prompt text | ✓ | — | — | parity, prompts, snapshot | `src/lib/prompts/AGENTS.md` |
| quiz | Konzept-Lernen's generation (ladder upload and writer, team roles), the answer card | ✓ | ✓ | quiz, quiz/submit (410 stubs) | conceptparse, teamupload | `src/lib/quiz/AGENTS.md` |
| reading | Abendkapitel, book library (EPUB/PDF) | ✓ | ✓ | library/* | epub, pdf, library, reading | `src/lib/reading/AGENTS.md` |
| reviews | Statistik, exam rows, calendar feeds, the ladder's interval labels | ✓ | ✓ | exams, stats, calendar, calendar/done, push/due | statsfilter | `src/lib/reviews/AGENTS.md` |
| settings | Einstellungen modal | — | ✓ | settings | — | — |
| shell | app frame: orchestrator, sidebar, mobile bars, providers | — | ✓ | auth/[...nextauth] | — | — |
| team | Konzept-Lernen agent team: task drainer, lanes, role registry, reducers | ✓ | — | concepts/team/* | teamqueue, teamdrain, teampolicy, teamlanes | `src/lib/team/AGENTS.md` |
| ui | design primitives, motion, appearance, formats, browser media | ✓ | ✓ | — | — | — |
| uni | Uni-Portal (TraiNex mirror) | ✓ | ✓ | uni/* | uni, unischedule | `src/lib/uni/AGENTS.md` |
| upload | Material hochladen tab (its server side is `concepts/upload`) | — | ✓ | — | — | — |

Notes (`AGENTS.md` + `CLAUDE.md`): the note column above plus every folder in
`tests/guards/domains.json`'s `notes` list.

## Placement

First match wins.

| you are adding… | it goes to |
|---|---|
| a page (URL) | `src/app/<segment>/page.tsx` |
| an API endpoint | `src/app/api/<segment>/route.ts` (never beside a `page.tsx`); copy an auth kind from `src/app/api/AGENTS.md` |
| a component used by exactly one non-dashboard route | `src/app/<segment>/_components/Name.tsx` |
| data or functions without React, imported only from one `src/components/<domain>/` folder | that folder, `kebab-name.ts`; it moves to `src/lib/<domain>/` the moment a hook, lib module, route or test imports it |
| any other React component | `src/components/<domain>/Name.tsx` — props only, no new key listener (ST-keys), no context |
| a React hook | `src/hooks/use<Name>.ts`, header `// <domain> · …`, one calling file (`src/hooks/AGENTS.md`) |
| other non-React code (server, browser helper, contract) | `src/lib/<domain>/kebab-name.ts`; client-imported → `tests/guards/client-safe.json` |
| prompt text | `src/lib/prompts/<quiz\|grade>-<key>.prompt.ts` + assembler key (`src/lib/prompts/AGENTS.md`) |
| an offline test | `tests/test-<what-it-tests>.ts`, line 1 `// @suite <alias>`, then `npm run fix:generated` (recipe R13) |
| a script | `scripts/<verb-noun>.ts\|.sh` with its header tag (`scripts/AGENTS.md`) |
| a schema change | `prisma/schema.prisma` + a new migration (`prisma/AGENTS.md`) |
| CSS | `src/app/globals.css`; hand-written classes top-level (root rule 10) |
| a static asset | `public/` (its URL is a contract) |
| knowledge | the fact's home below; a new doc → `docs/<kebab>.md` + a doc-map row; history → `docs/archive/` |
| a new product area | `tests/guards/domains.json` + the Domains table + `docs/glossary.md` |

Which domain? The one that owns the concept in `docs/glossary.md`; server code belongs to
the feature it serves; if none owns it, `ui` (components) or `platform` (lib). A lib
domain cycle is fixed by moving the shared code into the domain the others import.

## One home per fact

| fact | home | elsewhere only a link |
|---|---|---|
| the server, the clock, deploying, database, files, backups | `docs/flat-rate-server.md` (the former Cloud Run setup: `docs/infrastructure.md`) | root intro, `src/lib/uni/AGENTS.md` |
| the first install | `SETUP.md` | README, root intro |
| Uni-Portal invariants (region trap, sync fallback, crypto) | `src/lib/uni/AGENTS.md` | infrastructure |
| relay tier (inert) | `docs/llm-providers.md` §3 | `docs/infrastructure.md`, `scripts/AGENTS.md` |
| LLM provider mechanism, Abo login pool, `subscriptionOnly`, floating models | `docs/llm-providers.md` | `src/lib/llm/AGENTS.md` |
| metering trap | root rule 2 | `src/lib/llm/AGENTS.md` |
| grants resolution and drift | `src/lib/access/AGENTS.md` | — |
| date invariant | root rule 4 | `src/lib/reviews/AGENTS.md` (writer list) |
| `.env` secrecy, half-done changes, test content | root rules 1, 11, 12 | infrastructure |
| Tailwind layer traps | root rule 10 | `src/app/globals.css` comments |
| env variables | `.env.example` (what to fill in) + `docs/map/tooling.md` (generated) + `deploy-gcp.sh › "ENV_NAMES="` | llm-providers keeps the env-leak trap |
| the clock: cron lines (live) · Scheduler create commands (the original's record) | `scripts/vps-crontab` · `docs/infrastructure.md` | `docs/daily-reading.md` |
| test list and pins | `tests/suites.json` | `tests/AGENTS.md` |
| multi-file change checklists | `docs/recipes.md` | notes (pointers only) |
| removed or forbidden designs, follow-ups | `docs/decisions.md` | — |
| Konzept-Lernen: owner decisions, call budgets, build status | hub `docs/concepts.md`; budgets `docs/concepts-team.md` (ladder › Leiter-Engine, team › Run caps) | root rule 7 and the 2026-09-24/25 `docs/decisions.md` entries restate the budgets: change together |
| German terms | `docs/glossary.md` | — |

## Doc map

| doc | read when … |
|---|---|
| `SETUP.md` | setting up a new server from nothing |
| `docs/traps.md` | before touching a Prisma query, a date helper the planner reaches, `src/app/globals.css`, a team-run fixture or the upload stream |
| `docs/flat-rate-server.md`, `docs/infrastructure.md`, `docs/notebooklm-wrapper.md` | the server: commands, database, files, backups; the original's former Cloud Run setup, not used here; the NotebookLM wrapper, not set up here |
| `docs/llm-providers.md` | dispatch, models, the Abo, logins, metering |
| `docs/daily-reading.md` | the Abendkapitel, the book library |
| `docs/recipes.md` | a multi-file change: grant, route, model, prompt key, suite, split |
| `docs/decisions.md` | before proposing a design — it may already be rejected |
| `docs/concepts.md` | Konzept-Lernen hub: status, engines, rules, which concepts-*.md to read |
| `docs/concepts-team{,-models,-queue,-upload,-findings}.md` | team engine, ladder budget; models per role; queue, drainer; upload; findings |
| `docs/concepts-{team,knowledge,items,schedule}-suites.md` | suite pins |
| `docs/concepts-{knowledge,settle,schedule,depth,transition,exam,format,algorithm}.md` | binding: pages, anchors, slots; settle; dials, planner; depth; Umstieg; exams, mocks, a module's pause and rename; ticked practice by exam format; how to change the algorithm |
| `docs/concepts-{items,runde,sheet,attach,graph,desk,widget,obsidian,hall,item-authors,item-checks,grading,notebooklm,video-files,brief,lead,tutors,merkbild}.md` | items; Runde; sheets; seminars; graph; desk, exam UI; phone widget; Obsidian export; Hörsaal; authors; checks; grading; NotebookLM; its stored videos; a lecture's short brief; the team lead and its notes; the tutors who read his answers; Merkbilder (a picture per concept) |
| `docs/concepts-project.md` | Referat projects: a module of its own with its own section, sources, minutes and Runden; the plan's scope that keeps it out of his days; what is built and what is not |
| `docs/concepts-sprint.md` | „Klausur-Sprint“: a module learned only in the last month before its exam; its phases, its plan, the simulator's numbers |
| `docs/glossary.md` | a German UI word, or which domain owns a concept |
| `docs/map/app.md` | route table: URL, methods, auth kind, file |
| `docs/map/lib.md` | lib files per domain with purpose and suites |
| `docs/map/components-hooks.md` | components per domain, hooks and their wiring |
| `docs/map/tooling.md` | suites, scripts by tag, environment variables |
| `docs/archive/` | history, one file per topic |
