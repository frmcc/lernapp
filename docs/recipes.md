# docs/recipes.md — changes that span several files

Each recipe is the checklist git history says the change needs: the files as
`path › symbol`, the invariants, the suites, the docs to update. Anchors name the
symbol where it lives now; when code moves, the anchor moves with it (DC-anchors
checks every one). Notes carry pointers here, never copies — the one exception is the
prompt checklist in `src/lib/prompts/AGENTS.md`.

Before any recipe: `node tests/run.mjs --affected <path>` for every file you will touch,
and read the notes it prints. Done = root `AGENTS.md › "Commands and done"`.

## R1 · Add an admin grant end to end

Per-user toggle on `/admin`, default off.

1. `prisma/migrations/<YYYYMMDDhhmmss>_<name>/migration.sql`:
   `ALTER TABLE "AppConfig" ADD COLUMN "<x>Override" BOOLEAN NOT NULL DEFAULT false`
   (plus an optional `UPDATE` that pre-enables one account).
2. `prisma/schema.prisma › AppConfig` — the field, next to `uniPortalOverride`.
3. `src/lib/access/access.ts › EffectiveAccess`, `src/lib/access/access.ts › CfgBits`,
   `src/lib/access/access.ts › accessFor`, `src/lib/access/access.ts › FAIL_CLOSED`
   (false) and the `select` of `src/lib/access/access.ts › readAccess` (the read behind `accessForUser`).
4. `src/lib/access/plans.ts › USER_GRANTS` — key union, flag union, entry (de/en
   label + hint).
5. `src/app/admin/_components/AdminModelsPanel.tsx › GrantFlag` and
   `src/app/admin/_components/AdminModelsPanel.tsx › UserRow`.
6. `src/app/admin/page.tsx › AdminPage` — the `appConfig.findMany` select and the row
   mapping.
7. `src/app/api/admin/models/route.ts › FLAGS`.
8. Only with a user-facing half: `src/app/page.tsx › Page` — extend the `AppConfig`
   select (`src/app/page.tsx › "uniPortalOverride: true"`) and pass `xGranted={access.x}`;
   in `src/components/shell/DashboardClient.tsx › DashboardClient` prop default and
   type (§1), passed as `xGranted={xGranted}` to the views that show it (like
   `uniPortalGranted` into `src/components/shell/AppSidebar.tsx › AppSidebar`; a tab: R15).
9. `tests/test-access.ts` — absent column → off, grant → on, the admin e-mail, fail-closed.
10. `scripts/seed-dev-local.ts › main` — optionally switch it on for `guest@local.test`.

Invariants: the resolver fails closed; a column missing from the `accessForUser`
`select` is silently off everywhere, one missing from the `src/app/page.tsx` `select`
only in the UI — which matters only for a grant with a user-facing half (step 8); the
three flag lists are one Mirrors row (`src/lib/access/AGENTS.md`)
and `GrantFlag` is not type-checked — edit all three. The long one-line unions and
selects are where merges conflict. Suites: `npm run test:access`, `npm run typecheck`.
Docs: `src/lib/access/AGENTS.md` (grant ≠ file name), the domain's note,
`docs/glossary.md` for a new UI word.

## R2 · Add an optional pipeline shape (retired)

v1's call-adding grants left with v1 on 2026-11-29; the recipe: the original project's archive. Konzept-Lernen's
call budgets: root rule 7.

## R3 · Add a new prompt key

Changing an existing prompt is `src/lib/prompts/AGENTS.md › "Change a prompt"`, not
this.

1. `src/lib/prompts/<quiz|grade>-<key>.prompt.ts` — two header lines and one `{ de, en }`
   export; copy `src/lib/prompts/quiz-concept-relearn.prompt.ts` (or
   `src/lib/prompts/grade-concept-appeal.prompt.ts`). Header line 2 names the assembler that
   ships the key — `QUIZ_PROMPTS_DE` or `GRADE_PROMPTS_DE`.
2. Its assembler key: `src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_DE` and
   `src/lib/prompts/quiz-prompts.ts › QUIZ_PROMPTS_EN`, or
   `src/lib/prompts/grade-prompts.ts › GRADE_PROMPTS_DE` and
   `src/lib/prompts/grade-prompts.ts › GRADE_PROMPTS_EN`.
3. The consumer reads it through `src/lib/prompts/quiz-prompts.ts › quizPromptsFor` or
   `src/lib/prompts/grade-prompts.ts › gradePromptsFor`.
4. A `concept_*` key needs its flow node (`src/lib/explainer/concept-flow-map.ts ›
   CONCEPT_FLOW_NODES` or the team's in `src/lib/explainer/concept-team-flow.ts`; suite
   `conceptflow`); a new step key `src/lib/llm/step-models.ts › PIPELINE_STEPS`.
5. `npm run test:parity` (fails on a pair file no assembler ships, and on a missing
   English half), `npm run test:prompts`, then `npm run test:snapshot -- --update` and
   commit the snapshot.

Invariants: every prompt exists in DE and EN; prompts are never client-reachable
(root rule 8); composition order per step is in the prompts note. Docs: the prompts
note's census when text lives outside `src/lib/prompts/`.

## R4 · Add or float a model

Usually no code: both pickers float (API: Google's `-latest` aliases; Abo: per dispatch,
`src/lib/llm/gemini-cli-catalogue.ts › resolveGeminiCliSpec`), and a new Abo family or vendor
is switched on in /admin (`src/lib/llm/gemini-cli-exact.ts`). Adding or renaming a built-in one:

1. `src/lib/llm/gemini-models.ts › GEMINI_MODELS`,
   `src/lib/llm/gemini-models.ts › LEGACY_GEMINI_MODEL_IDS` (retired API ids stay
   pinned: their price is what would change),
   `src/lib/llm/gemini-models.ts › SUBSCRIPTION_MODELS`,
   `src/lib/llm/gemini-models.ts › SUBSCRIPTION_MODEL_UPGRADES` (retired Abo ids → alias),
   `src/lib/llm/gemini-models.ts › SELECTABLE_GEMINI_MODEL_IDS`, `src/lib/llm/muse-models.ts › MUSE_MODELS`.
2. `src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_MODELS` — the twin of
   `SUBSCRIPTION_MODELS`; a module-load assert throws when they differ.
3. `src/lib/billing/metering.ts › MODEL_PRICING` — anything selectable, or it bills at
   the fallback rate.
4. `src/lib/llm/model-resolution.ts › DEFAULT_MODEL` when the default changes.
5. Validators: `src/app/api/settings/route.ts › POST` (`update_aimodel`,
   `update_step_models`), `src/app/api/admin/models/route.ts › ALLOWED_MODELS`.
6. Pickers: `src/lib/llm/picker-models.ts › pickerModels` (order, groups, hidden),
   `src/components/settings/model-options.ts › modelOptionsFor`.

Invariants: Abo effort is `src/lib/llm/gemini-cli-models.ts › GEMINI_CLI_EFFORT`, never
read off an id; an unreadable catalogue falls back to a pinned base, never to the paid
API. Suites: `npm run test:catalogue`, `npm run test:cli`, `npm run test:cliserial`.
Docs: `docs/llm-providers.md › "Both pickers FLOAT"`, `src/lib/llm/AGENTS.md`.

## R5 · Change the Gemini-Abo provider or its logins

1. `src/lib/llm/gemini-cli-agent.ts › geminiCliGenerate` (spawn, session gate
   `src/lib/llm/gemini-cli-runtime.ts › withAgySessionGate`, catalogue) and, almost
   always, `src/lib/llm/gemini-retry.ts › generateContentWithRetry` (dispatch, fallback,
   the `subscriptionOnly` refusals).
2. Logins: `src/lib/llm/gemini-cli-logins.ts › withGeminiCliModuleRotation`,
   `src/lib/llm/gemini-cli-logins.ts › LOGIN_BENCH_MS`,
   `src/lib/llm/gemini-cli-login-flow.ts › runGeminiCliLoginFlow`,
   `src/app/admin/_components/AdminCliLoginsPanel.tsx › AdminCliLoginsPanel`,
   `src/app/api/admin/cli-logins/route.ts`, `src/app/admin/page.tsx › AdminPage`.
3. New table: schema + migration (R6) and `scripts/backup-turso.ts › TABLES`.
4. Encryption is shared with the Uni-Portal: `src/lib/platform/uni-crypto.ts`.
5. Queue UI: `src/lib/llm/progress-tags.ts › queuedMessage` and the task queue in
   `src/components/jobs/TaskQueuePanel.tsx › TaskQueuePanel`.
6. `Dockerfile` when the agy install changes.

Invariants: the Abo is personal (root rule 2); never put an API key into the agy env;
token logins are Linux-only; the bench length `LOGIN_BENCH_MS` is a Mirrors row
(`src/lib/llm/AGENTS.md`) — do not confuse it with its twin
`src/lib/llm/gemini-cli-agent.ts › FAILOVER_MAX_RUN_MS`, the separate fails-fast
threshold (an attempt that ran at least this long does not fail over). Suites:
`npm run test:cli`, `npm run test:cliserial`, `npm run test:catalogue`,
`npm run test:clilogins`, `npm run test:cliflow`. Docs:
`docs/llm-providers.md` (§2.1 logins, §5 sessions), `src/lib/llm/AGENTS.md`.

## R6 · Schema change or new table

1. `prisma/schema.prisma` — the model inside its domain group; never reorder models.
2. `prisma/migrations/<YYYYMMDDhhmmss>_<snake_name>/migration.sql` — immutable once
   merged; `migrate-turso.mjs` applies it to prod during the owner's deploy.
3. A new model: `scripts/backup-turso.ts › TABLES` (the backup aborts on a table it
   does not list).
4. A grant column: R1. A user setting: R7. Optionally `scripts/seed-dev-local.ts › main`.

Invariants: `prisma/schema.prisma` is the only schema truth; never drop or rename a
column prod still has; never wrap a many-row write loop in `$transaction` (root rule 5);
date writers keep both dates (root rule 4). Suites: `npm run typecheck`, `npm test`.
Docs: `prisma/AGENTS.md`; the domain note when an invariant changes.

## R7 · Add a user setting

1. Schema + migration (R6): an `AppConfig` column.
2. `src/app/api/settings/route.ts › POST` — an `update_<name>` action;
   `src/app/api/settings/route.ts › GET` returns the value.
3. `src/app/page.tsx › Page` — the `AppConfig` select and the prop (first paint).
4. `src/components/shell/DashboardClient.tsx › DashboardClient` — the prop (§1).
   State, setter and handler live in the owning hook (like
   `src/hooks/useAppearancePrefs.ts › updateLogo`); revalidation is one line in the
   §3 bootstrap effect (`src/components/shell/DashboardClient.tsx › "fetch('/api/settings')"`).
   The control goes into a settings panel (like
   `src/components/settings/AppearanceSettings.tsx › AppearanceSettings`) that gets
   value and handler as `name={name}` props inside the orchestrator's `SettingsModal`.
5. When it interacts with a grant: `src/lib/access/access.ts › CfgBits` and
   `src/lib/access/access.ts › accessFor` (example `chemMode`).

Invariants: the value must also be in `src/lib/access/access.ts › accessForUser`'s
select when a pipeline reads it (`d04f38b`). Suites: `npm run typecheck`,
`npm run test:access` when access changes. Docs: `docs/glossary.md` for a new term.

## R8 · Add an API route

1. `src/app/api/<segment>/route.ts` — never beside a `page.tsx`; copy the auth kind from
   `src/app/api/AGENTS.md`.
2. Logic in `src/lib/<domain>/<kebab-name>.ts`, not in the handler.
3. The caller: a component or a hook; client code imports only lib files listed in
   `tests/guards/client-safe.json`.
4. `npm run fix:generated` (route table `docs/map/app.md`); `tests/guards/contracts.json`
   needs no edit for a new URL.
5. An offline suite when the route holds logic (R13). A run-starting route: R12.

Invariants: URLs never change (external callers); `public/sw.js` never caches `/api/`;
`maxDuration` has no effect under standalone (`docs/infrastructure.md › "Timeout chain"`).
Suites: `npm run test:structure`, `npm run typecheck`. Docs: `src/app/api/AGENTS.md`
when the route introduces a new auth kind or external caller.

## R9 · Uni-Portal change

1. Server: `src/lib/uni/trainex.ts › TrainexClient`, `src/lib/uni/uni-sync.ts › runUniSync`,
   `src/lib/uni/uni-material-fetch.ts`,
   `src/lib/uni/uni-schedule.ts`, `src/lib/uni/uni-notebook.ts`,
   `src/lib/uni/uni-gate.ts › uniGate`, `src/lib/platform/uni-crypto.ts`.
2. Routes: `src/app/api/uni/{credentials,data,file,notebook,sync,worker}/route.ts`;
   a portal file goes to the upload tab through `src/hooks/useUniHandover.ts` and from there
   into Konzept-Lernen's upload (`src/app/api/quiz/route.ts` answers 410 since v1 left, 2026-11-29).
3. UI: `src/components/uni/UniPortalPanel.tsx › UniPortalPanel` (its state, sync and
   live timers: `src/hooks/useUniPortalData.ts › useUniPortalData`; row types and
   intervals: `src/lib/uni/uni-portal-rows.ts`; Materialien:
   `src/components/uni/UniMaterialsView.tsx`; notebook button, empty state, credentials
   form: `src/components/uni/UniPortalParts.tsx`), `src/components/uni/UniSchedule.tsx`,
   `src/components/uni/UniEventDialog.tsx`, `src/components/uni/UniMaterialPicker.tsx`; the
   week grid's `uni-cal-*` classes in `src/app/globals.css`; the tab in
   `src/components/shell/DashboardClient.tsx › DashboardClient` (R15).
4. Schema: `prisma/schema.prisma › UniPortalAccount` … `prisma/schema.prisma › UniNotebook`.
5. Local tools: `scripts/{uni-sync-local,uni-connect-local,uni-sync-agent}.ts`.

Invariants: `src/lib/uni/AGENTS.md` (region trap, reconcile-delete,
no LLM calls); `src/lib/uni/uni-material-types.ts › QUIZABLE_MATERIAL_TYPES` mirrors the
upload types (`src/components/AGENTS.md`). Suites: `npm run test:uni`, `npm run test:unischedule`.
Docs: `src/lib/uni/AGENTS.md`, `docs/infrastructure.md` for worker or Scheduler changes.

## R10 · Abendkapitel or book-library change

1. `src/lib/reading/daily-reading.ts › runDailyReadingGuarded` (nightly entry),
   `src/lib/reading/epub.ts › buildChapterEpub`, `src/lib/reading/pdf-book.ts › buildChapterPdf`,
   `src/lib/reading/library.ts`, `src/lib/reading/library-ingest.ts › ingestBook`,
   `src/lib/platform/blob-storage.ts`.
2. Routes: `src/app/api/library/{books,daily,sync,today}/route.ts` and
   `src/app/api/library/reading/[id]/route.ts`; the due push `src/app/api/push/due/route.ts`.
3. UI: `src/components/reading/DailyReadingCard.tsx › DailyReadingCard`,
   `src/components/reading/ReadingLibraryPanel.tsx`; card data in `src/app/page.tsx › Page`.
4. Schema: `prisma/schema.prisma › LibraryBook`, `prisma/schema.prisma › LibraryChapter`,
   `prisma/schema.prisma › DailyReading`.
5. Scripts: `scripts/{index-library,probe-epub,extract-chapter,run-daily-reading,make-test-pdf-book}.ts`,
   `scripts/fetch-tonights-chapter.sh`.

Invariants: `src/lib/reading/AGENTS.md` (English-only prompts, the timezone Mirrors row,
`test:reading` text pins in `src/app/page.tsx` and `src/app/api/library/daily/route.ts`).
Suites: `npm run test:epub`, `npm run test:pdf`, `npm run test:library`,
`npm run test:reading`. Docs: `docs/daily-reading.md` (changed in 11 of 13 commits).

## R11 · Tutor change (retired)

The Live-Tutor left with v1 on 2026-11-29; its recipe: the original project's archive.

## R12 · Run lifecycle across the run-starting routes

Stop, heartbeat, credits, timeouts.

1. The streaming routes: `src/app/api/concepts/upload/route.ts`, `src/app/api/concepts/grade/route.ts`,
   `src/app/api/concepts/sheet/route.ts`; the team's runs go through its queue
   (`src/lib/team/team-exec.ts`).
2. `src/lib/jobs/pipeline-cancel.ts › makeCancelChecker`, `src/lib/jobs/job-heartbeat.ts › startJobHeartbeat`,
   `src/lib/billing/module-credits.ts › assertCanAffordModule`, `src/lib/billing/metering.ts › assertCredits`,
   `src/app/api/jobs/cancel/route.ts`.
3. UI: `src/components/jobs/BgTaskTray.tsx › BgTaskTray` (stop button) and
   `src/lib/jobs/ndjson-stream.ts › STREAM_TIMEOUT_MS`.
4. Schema: `prisma/schema.prisma › BackgroundJob`.

Invariants: a stop reads as a stop, never as a failure; `refreshBalance` after every metered run;
Konzept-Lernen's commit points (`src/lib/concepts/AGENTS.md`). Suites: `npm run test:cancel`,
`npm run test:heartbeat`. Docs: `docs/infrastructure.md › "Timeout chain"`. v1's version of this
recipe: the original project's archive.

## R13 · Add a test file or a suite

1. `tests/test-<what-it-tests>.ts`: line 1 `// @suite <alias>` (an existing suite, or a new
   word), line 2 a purpose comment. Name the file for what it tests, not with a number: the
   `-2` … `-19` families date from the 28,000 B cap. LLM-free, no dotenv, statistics or
   maths content (root rule 12).
2. `npm run fix:generated`. It reads that line and writes the rest: the suite's `files` in
   `tests/suites.json` (a new alias gets an entry), the `test:<alias>` chain in `package.json`,
   the suite table in `docs/map/tooling.md` (`scripts/sync-suites.ts`).
3. By hand in `tests/suites.json`, only when the suite needs it: `textPins` (files it reads
   as text), `needs`, `group`, and `timing: true` for wall-clock assertions (one retry, then
   `FLAKY`).

Invariants: prefer importing a symbol over regex-reading a file; an unlisted suite still
runs, and WARNs (ST-manifest). Suites: `node tests/run.mjs <alias>`,
`npm run test:structure`. Docs: `tests/AGENTS.md` only for a new kind of guard.

## R14 · Deploy, region or env var change

The owner deploys, or an agent on their explicit word in that chat (one go, one deploy); otherwise
agents prepare the change and the command.

1. A new env var: its reader in code, `deploy-gcp.sh › ENV_NAMES` (a name missing there
   does not exist in prod — `deploy-vps.sh` reads the same list for the rented
   server), the owner's `.env`; `npm run map` lists it in
   `docs/map/tooling.md`. A prod-only var that would derail local dispatch is cleared in
   `scripts/dev-local.sh` and `scripts/personal-local.sh`.
2. A setting the owner fills in by hand also gets a line in `.env.example`.
3. Image and build: `Dockerfile`, `.dockerignore`, `.gcloudignore`.
4. Check with `DRY_RUN=1 ./deploy-vps.sh`, deploy with `./deploy-vps.sh`
   (`docs/flat-rate-server.md › "Commands"`).
5. A new clock job is a line in `scripts/vps-crontab` plus a case in
   `scripts/vps-cron.sh`.

Invariants: never print or commit a `.env` value (root rule 1). Docs: `docs/flat-rate-server.md`.

## R15 · Add a dashboard tab or nav item

1. `src/hooks/useAppShell.ts › activeTab` — the tab id;
   `src/hooks/useAppShell.ts › activeTabRef` follows it.
2. Sidebar: the buttons in `src/components/shell/AppSidebar.tsx › AppSidebar`;
   mobile: the list in `src/components/shell/MobileBars.tsx › "app-tabbar"`.
3. The tab's mount block in the orchestrator's §5 (`activeTab === "<tab>"`: a keyed
   `motion.div` in `<AnimatePresence mode="wait">`, which stays there) and its view
   in `src/components/<domain>/`.
4. A granted tab: R1 step 8.

Invariants: sidebar and bottom-bar labels differ on purpose; copy is inline DE/EN.
Suites: `npm run typecheck`, `npm run test:structure`. Docs: `docs/glossary.md`.

## R16 · Add an overlay or modal

1. Open state in the owning hook (like `src/hooks/useCalendarFeed.ts › showCalendarModal`),
   never in the view.
2. One line in `src/hooks/useEscapeCascade.ts › closeTopmostOverlay`, at its
   place in the Escape order.
3. The wrapper (`AnimatePresence`, backdrop) stays in the orchestrator's §5; the
   dialog body is a view in `src/components/<domain>/` built on
   `src/components/ui/ModalDialog.tsx › ModalDialog`.
4. Inside `print:hidden`.

Invariants: a new modal adds no key listener, it joins the cascade (ST-keys; older
exceptions: `src/components/AGENTS.md`).
Suites: `npm run test:structure`, `npm run typecheck`. Docs: `src/components/AGENTS.md`.

## R17 · Split a file that crossed the size cap

1. `npm run locate-range` → `npm run find-free-ids` → `npm run cut-range` — never retype.
2. Write a move manifest; `npm run verify-move -- <manifest> --coverage [--wiring]`.
3. `npm run move-files` (split form) for the importers, then `npm run compare-exports`.
4. `npm run test:strict`, `npm run lint:new`, a `scripts/dev-local.sh` smoke test; for UI
   files look at every changed screen in the browser, before and after.
5. `npm run fix:generated`.

Invariants: basenames never change; the remainder keeps the original name. A deferred
split: `npm run size:ratchet -- --add --why "<reason>"` plus `SECTIONS` banners; a file that
outgrew its entry: `npm run size:ratchet -- --raise <path>`. Splitting is never forced: a cap
asks the question, it does not answer it (`scripts/size-ratchet.ts`). Docs:
anchors of moved symbols (DC-anchors names each one).

## R18 · Add a lib module or a new domain

1. Placement: `docs/INDEX.md › Placement`; the domain owning the concept per
   `docs/glossary.md`.
2. `src/lib/<domain>/<kebab-name>.ts`, with a
   purpose header.
3. Imported by client code: add it to `tests/guards/client-safe.json`.
4. A new domain word: `tests/guards/domains.json › vocabulary`, the Domains table in
   `docs/INDEX.md`, `docs/glossary.md`.
5. `npm run fix:generated`.

Invariants: the lib domain graph stays acyclic — fix a cycle by moving code, never the
rule; no barrels, re-exports, `server-only` or context (root rule 9). Suites:
`npm run test:structure`, `npm run test:strict`.

## Anti-recipe · Removing a provider or feature

Every removal so far needed a second sweep: `d05cfcb` (wrapper, 19 files), `7508186`
(Claude, 14), `1b1c828` (ensemble, 22), `850eb2d` (leftovers); v1 itself left on 2026-11-29
(the original project's archive). After the removal, grep
the symbol, its env vars, its grant, its prompt ids and every side of its Mirrors rows;
record the removal in `docs/decisions.md`.
