<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# srs-saas — start here

**Asked for the server („Ich will diesen Server haben“, „richte mir das ein“, “set this up with me”, „mach bei der Einrichtung weiter“)? Read `SETUP.md` and follow it, whichever agent you are; `node scripts/setup-status.mjs` names the next step.**

Spaced-repetition study app · Next.js 16 · React 19 · Prisma 7 (better-sqlite3 local, libSQL on the server) · NextAuth v4 · Tailwind v4. The UI is German; every string and prompt exists in German and English. Production is ONE rented server that runs app, database, files and clock (`docs/flat-rate-server.md`); a deploy is `./deploy-vps.sh`. **The owner deploys; an agent only on their explicit word in that chat**, one go per deploy — never on its own a `./deploy-*.sh` or anything against the server's database. The block above is create-next-app's and is about Next.js itself — routing, special files, config, the server/client boundary (`src/app/AGENTS.md`) — not about every line of code.

This repository was split off from another project on 2026-12-30, without its history. In older comments and docs „the owner“, „he“ and the quotes are that project's author; Cloud Run, Turso and Scheduler are its former setup (`docs/infrastructure.md`). What the current owner says wins.

## Layout: layer × domain
| path | holds |
|---|---|
| `src/app/` | routes only: pages, layouts, `route.ts`, route-private `_components/` |
| `src/components/<domain>/` | React views (props only) and data used by that folder only |
| `src/hooks/` | React state hooks, flat, one calling file each |
| `src/lib/<domain>/` | all non-React code; `db.ts`, `auth.ts` at `src/lib/` |
| `src/lib/prompts/` | the quiz and grading prompts, one file per key, DE and EN side by side (its note) |
| `tests/` · `scripts/` · `prisma/` | offline suites + guards · owner/dev tooling · schema + migrations |
| `docs/INDEX.md` | domains, where each fact lives, doc map |

Domains: access billing chem concepts explainer grading jobs llm platform prompts quiz reading reviews settings shell team ui uni upload. Where a new file goes: `docs/INDEX.md › "Placement"`. File index: `docs/map/` (generated).

## Rules that bite in any task
These are traps, owner decisions and the few conventions that keep parallel sessions' code alike: what the code cannot show you, not a way of working. Everything else is your judgment. A size cap or note budget asks you to look; it is never a reason to skip a fix, cut a prompt, leave out a test or scatter logic — making room is cheap (`tests/AGENTS.md`). A rule in the way of the right change: say so and propose changing it. No workaround, no quietly doing less.

1. `.env` holds live credentials: never print, copy or commit a value; the owner extracts secrets.
2. The Gemini-Abo and ChatGPT-Abo subscriptions are personal; only the owner's addresses may use them (`src/lib/access/access.ts › geminiSubscriptionEmail`, server-side gates). `TokenUsageLog` cannot prove which provider ran a step.
3. `scripts/personal-local.sh` (port 3001) runs on the real database `.env` names. Work with `scripts/dev-local.sh` (3002, isolated DB, `guest@local.test` is admin).
4. `ladderDueDate` is the pristine plan, `nextReviewDate` is derived: every date writer keeps both, reversibly.
5. Never wrap a many-row write loop in `$transaction` (the Prisma adapters hold one global lock).
6. Prompts are bilingual and byte-pinned: after an intended prompt edit run `npm run test:snapshot -- --update`.
7. Konzept-Lernen (grant `concepts`) is the only study engine — v1 (one quiz per lecture) was removed 2026-11-29: its prompts sit in `legacy/v1/` (never built or deployed), don't rebuild it (`docs/decisions.md`). Engine `ladder` keeps its fixed budget in `docs/concepts-team.md` (upload 2 calls, graded batch 2, refill 1, Einspruch 1; never a call per concept or question); engine `team` is a queued agent team capped per run (`docs/concepts-team.md`), its task DAG expanded by code, never by an LLM. A new product surface is built when the owner asks for one, never on an agent's own idea (X10, `docs/decisions.md`).
8. Client code imports only `tests/guards/client-safe.json` lib files: never `@/lib/db`, never `src/lib/prompts`.
9. No barrel `index.ts` or re-exports (folders mix client and server files), no `server-only` (the tsx suites import server modules; rule 8's guard gives that guarantee), no React context (props only, until the owner decides otherwise), no `../` imports in `src/` (use `@/`), never rename a basename (greps, pinned paths and other sessions' open branches hold it): `docs/decisions.md` X3, X14–X16.
10. CSS: hand-written classes go top-level, never into `@layer utilities` (Tailwind drops them); never move a class between layers.
11. `./deploy-vps.sh` ships the working folder as it stands, committed or not: never leave a half-done change in it.
12. Test content is statistics or maths, never chemistry or biology.
13. Cite code as `path › symbol`, never `file:line`. When you change a value, update every side of its `Mirrors` row: `test:docs` compares every side's value in `=` rows (code constants) and every side's extension set in `=ext` rows; `~` rows are anchors only.
14. The nested notes (an `AGENTS.md` in a subfolder) are often not loaded for you: Antigravity loads only this root note, Claude Code skips them on shell reads and in subagents. Before planning an edit, run `node tests/run.mjs --affected <path>` and read every note it lists.

## Commands and done
`node tests/run.mjs --affected <path>` (notes to read, suites to run) · `npm run typecheck` · `npm test` (deploy preflight: behaviour suites + contract guards) · `npm run test:*` (one suite) · `npm run fix:generated` after adding or moving files · `npm run move-files -- <map.json>` · `npm run lint:new`. **Done = typecheck clean; `npm run lint:new` prints nothing; 0 FAIL and 0 WARN (`INHERITED` lines are not yours) from the suites `--affected` names while you work, and from every suite once before the work goes to main (`npm run test:strict -- --base main`: after a commit nothing else counts as yours; `tests/AGENTS.md`).**

## Several agents at once
What a session that hands work to other agents cannot see from the code:
- Rule 14 bites hardest there: an agent you start has this note, not the nested ones. Put the paths in its brief and let it run `--affected` on them.
- Agents in one checkout share its generated files: `npm run fix:generated` rewrites `docs/map/` and registers every test file on disk, another agent's half-written one too. Run it once, at the end, in the session that started them — or give each agent a worktree of its own.
- Every suite takes about 12 minutes, and three of them assert wall-clock timings (`tests/run.mjs`): the agents run the suites `--affected` names, the starting session runs every suite once on the final state.
- Rule 11 holds for each of them.

## Read first
| task | note or doc |
|---|---|
| a new server, from nothing | `SETUP.md` |
| database and code traps the code cannot show | `docs/traps.md` |
| LLM dispatch, models, Abo logins, metering | `src/lib/llm/AGENTS.md` → `docs/llm-providers.md` |
| change or add a prompt | `src/lib/prompts/AGENTS.md` |
| Konzept-Lernen's generation: uploads, readers, authors | `src/lib/quiz/AGENTS.md` |
| grading, results | `src/lib/grading/AGENTS.md` |
| Statistik, exam rows, calendar feeds | `src/lib/reviews/AGENTS.md` |
| per-user grants, admin toggles | `src/lib/access/AGENTS.md` · `docs/recipes.md` R1 |
| Uni-Portal server: TraiNex, sync, worker | `src/lib/uni/AGENTS.md` |
| Uni-Portal UI: Stundenplan, Materialien | `src/components/AGENTS.md` · `src/app/globals.css` (`uni-cal-*` classes) |
| any tab, modal, view · state hooks | `src/components/AGENTS.md` · `src/hooks/AGENTS.md` |
| API routes, auth, frozen URLs | `src/app/api/AGENTS.md` |
| schema, migrations · tests · scripts | `prisma/AGENTS.md` · `tests/AGENTS.md` · `scripts/AGENTS.md` |
| deploy, env vars, database, files, backups, clock | `docs/flat-rate-server.md` (the former Cloud Run setup: `docs/infrastructure.md`) |
| any other domain (billing, chem, settings, jobs, upload, explainer, shell, ui, platform) | `docs/INDEX.md › "Domains"` |
| Konzept-Lernen: engines, Runden, agent team, grading | `docs/concepts.md` (hub) |
| the tutors who read his answers, the head tutor: nightly brief, notes on the desk | `docs/concepts-tutors.md` · `docs/concepts-lead.md` |
| change what, when or how much is studied (scope switches, caps, shares, dials, past modules) | `docs/concepts-algorithm.md` |
| a new feature: where each piece goes · its multi-file checklists | `docs/INDEX.md › "Placement"` · `docs/recipes.md` |
| past decisions · German terms | `docs/decisions.md` · `docs/glossary.md` |
