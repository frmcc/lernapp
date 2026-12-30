# Database and code traps

The traps in the database client, prod-only database errors, CPU-bound requests, CSS builds, half-finished team runs and
cut uploads that cost earlier sessions a debugging cycle, as far as the repo did not record them yet. Read it before you
touch a Prisma query, a date helper the planner reaches, `src/app/globals.css`, a team-run test fixture or the upload
stream. Written on 2026-12-02 from the previous agent's private notes (dated 2026-07 to 2026-12-01), each fact checked
against main `3000b4c`; what the repo already says is only pointed to at the end.

## The database client runs one query at a time

The rule for writes is root rule 5, the reason for reads is in `docs/decisions.md` (2026-12-01). What neither says:

- **Why, in the adapter's own code** (read in the installed package on 2026-12-02): `@prisma/adapter-libsql` (Turso,
  prod) keeps one mutex per client; every plain query (`performIO`) takes it, awaits the network round trip and releases
  it, and `startTransaction` takes it and frees it only on commit or rollback. `src/lib/db.ts` builds one client per
  process, so an open interactive `$transaction` stops every other query of the app, and two reads started with
  `Promise.all` still go out one after the other.
- **The local adapter behaves differently.** `@prisma/adapter-better-sqlite3` (dev and the suites) locks only
  transactions; a plain query answers synchronously. Locally the event loop therefore never turns during a read: nothing
  of a streamed response leaves the server before the last query of the request is done. Local timing says nothing
  about prod streaming, in either direction.
- **How to measure latency without fooling yourself.** On 2026-12-01 a bench showed a plan loader reading four chunks
  side by side as „twice as fast“, and the owner was told so; it was taken back the same day. The simulated wait sat in a
  Prisma `$allOperations` extension, above the adapter's lock, so the fake round trips overlapped. A latency bench must
  put the wait and the query through one queue, in order. What a request costs on prod is the number of its queries.
- **A read begun beside a big one queues behind it** (first in, first out). That is why `src/app/page.tsx` begins the
  deck read after its own reads.
- **Where idempotent multi-row writes go instead of a transaction:** individual compare-and-set writes (`updateMany`
  whose `where` repeats the values you read, so a concurrent writer makes yours skip instead of clobbering). The old note
  pointed at a v1 file that is gone; today's examples are `src/lib/concepts/concept-catch-up.ts › restoreParked` and
  `src/lib/concepts/concept-dial-schedule.ts › recomputeUserWindows` (a CAS on `version` per row). Keep `$transaction`
  for a small, bounded set of statements. The old note's reason (reasoned, not an incident): over Turso each write in a
  transaction is a network round trip, so an N-row transaction holds the lock for N round trips, and another request's
  own small transaction would wait past Prisma's default `maxWait` (2 s) and throw after its model calls were spent.

## Errors only prod raises (Turso vs local SQLite)

Local SQLite (better-sqlite3) and prod Turso (libSQL over HTTP) differ in three ways no suite sees by default:

1. **A unique-index clash is not P2002 on prod.** Turso's constraint error reaches Prisma as a raw `DriverAdapterError`
   („SQLITE_CONSTRAINT … UNIQUE constraint failed“, `extendedCode` 1) with no Prisma code; better-sqlite3 maps the same
   clash to P2002. So any „row already there“ logic calls `src/lib/db.ts › isUniqueViolation`, a foreign-key miss
   `src/lib/db.ts › isForeignKeyViolation` (P2003 locally, raw text on prod) — never `code === "P2002"` or `"P2003"`.
   History: from the team engine's go-live (2026-10-15) every 10-minute team tick and every deck-read kick for the owner
   failed with „UNIQUE constraint failed: ConceptTask.runId, ConceptTask.key“ until the helper (aa5f2c9, live on Cloud
   Run 2026-10-16); the other ~70 checks were converted in 6b3c519 and P2003 in fffdf51 (on main since 2026-10-20, live
   on Cloud Run with the deploy of 2d42103). Checked 2026-12-02: no
   `code === "P2002"` / `"P2003"` comparison is left in `src/`. Several docs wrote „P2002 = there“ as shorthand; they
   name `src/lib/db.ts › isUniqueViolation` since 2026-12-03.
2. **Expression depth 100.** Recorded in `prisma/AGENTS.md` and at `src/lib/db.ts › readOrParts` (pointer below). The
   incident behind it: 2026-10-20 14:00 to 2026-10-21 every day-view read failed on prod (desk „Fragen konnten nicht
   geladen werden.“, `/api/concepts/profiles` 500, the library's exam rows empty) because about 100 unconfirmed picture
   facts were ORed in one statement. The failure grows with the owner's uploads, so it appears on prod one day without
   any code change. The fix (768d00e) was live on Cloud Run on 2026-10-21. Suite: `tests/test-concept-or-depth.ts`
   counts OR terms per logged statement and fails on the old code.
3. **999 bound parameters per statement** (Prisma with provider sqlite; error P2029). Prod would hit the same limit. From
   the 2026-11-24 note: on a synthetic world, more than about 6 items per concept made the attempts read in
   `src/lib/concepts/concept-items-store.ts › unitBanks` (one `in:` list over every item of up to 150 units' concepts,
   `src/lib/concepts/concept-plan-load.ts › BANK_CHUNK`) exceed it; the owner's real data stayed under it then. Keep a
   benchmark world under that ratio, and treat a P2029 on prod as this limit.

## A request that holds the CPU

The mechanism (Turso closes an idle kept-alive socket while a long synchronous pass holds the event loop; the next
query fails with „fetch failed ← other side closed“) and the two fixes are recorded (pointers below). What the notes add:

- **Profile the CPU before you suspect the database.** On 2026-11-24 deck reads took 10–27 s and „Prüfungsprofile
  konnten nicht geladen werden“ showed; it was about 8 s of pure CPU in the day planner, not a slow query. Run the slow
  path under `node --cpu-prof` (through `NODE_OPTIONS`) and sum self and inclusive time per function.
- **Never build an `Intl.*` object per call in a helper the planner reaches.** The cause that day:
  `src/lib/reading/daily-reading.ts` built a new `Intl.DateTimeFormat` on every date conversion, and the planner
  converts the same stored dates hundreds of thousands of times per request. The formatters are now built once per zone,
  and `src/lib/concepts/concept-days.ts › studyDayNumber` remembers results per instant (bounded maps); output stayed
  byte-identical, the planner's own CPU fell from about 8 s to about 0.3 s (commit 095f19f, 2026-11-24, on main; its
  deploy date is not in the note). It grew with the owner's data, not with that day's commits.
- **A benchmark world of the owner's size** (not scripted; build it on a scratch SQLite file with `prisma db push` to a
  `file:` URL): about 100 lectures × 22 concepts × 4 facts, one memory row per fact, about 10,000 items and 4,000
  attempts, 3 past and 5 current modules (keep items per concept ≤ about 6, see the bind limit above). Then time
  `src/lib/concepts/concept-plan-load.ts › loadPlanData`, `src/lib/concepts/concept-plan-queries.ts › fetchDayPlan` and
  the profiles read at a fixed „now“. The 2026-12-01 measurements used a world of 100 lectures and 9,000 facts with
  30 ms of waiting per query (`docs/decisions.md` 2026-12-01).
- The old note said `fetchProfiles` „survives a failed day plan“. Since 2026-12-01 the profiles read runs no day plan at
  all (`docs/decisions.md` 2026-12-01); that sentence is void.

## CSS: classes that vanish and a dev server that serves old CSS

Root rule 10 and `src/app/AGENTS.md` carry the two rules. How the traps show and how to prove them:

- **The drop is silent and per class.** 2026-08-17: `.answer-well` was in `src/app/globals.css` inside
  `@layer utilities`, the element carried the class, and the served CSS chunk simply lacked the rule (the box painted
  transparent, radius 0); other classes in the same layer were emitted. Restarting and clearing `.next` did not help;
  moving the class to the top level did.
- **The served chunk can be stale with no build at all** (2026-09-13: 146 new top-level lines never reached a running
  dev server, while TSX edits hot-loaded). The repo's remedy is `rm -rf .next/dev` and a restart (the note's older
  form cleared only `.next/dev/cache`). Running `npm run build` while the dev server is up also clobbers `.next`, and
  the dev server then serves the old CSS: the page looks like a CSS regression while all markup is current.
- **Prove it instead of trusting a screenshot:** fetch the page, take the `/_next/static/chunks/…css` URL from it, fetch
  that file and count your class in it. To prove the rules compile at all without a dev server, run `src/app/globals.css`
  through `postcss` with `@tailwindcss/postcss` in a one-off Node module.

## Team runs a killed process left half-done

The healing itself is recorded (pointer below). Two rules for whoever writes or changes tests:

- **A run whose tasks have all ended must be closed in a test fixture** — settle it or set its `completedAt`. Otherwise
  `src/lib/concepts/concept-team-stranded.ts › strandedRuns` counts it as stranded,
  `src/lib/team/team-kick.ts › hasRecoverableWork` reports work to recover, and a kick fires where the test expects none (the `tickgate` fixture
  needed exactly this, 19b6600, 2026-11-03).
- **The 48-hour window reads task `createdAt`, `claimedAt`, `finishedAt` and the run's `updatedAt` — never a task's
  `updatedAt`,** because housekeeping's output clear moves that column on old tasks.
- `scripts/concept-team-stranded-runs.ts` lists stranded runs by age, read only. The previous agent ran it from the
  main checkout to list prod's runs (from a worktree it needed the main checkout's `.env` named by
  `DOTENV_CONFIG_PATH`); a prod read is the owner's call.
- Status: the heal shipped with main 19b6600 and was live on Cloud Run from 2026-11-03; prod listed no stranded run
  before or after that deploy.

## Uploads cut on an iPad or phone („Load failed“)

- **What the owner sees and why.** 2026-10-26 and 2026-10-28: his iPad upload said „Dein Modul wurde nicht erstellt.
  Load failed“ while the team run built fine on the server. iOS suspends Safari when the iPad locks or he switches app or
  tab; that kills the open `/api/concepts/upload` progress stream (it stays open up to 15 minutes, per the comments in
  `src/lib/quiz/concept-team-upload.ts`), and Safari reports any such network death as `TypeError: Load failed`. The
  client fix (main 3f08e64, live on Cloud Run 2026-10-28) is described where it lives:
  `src/hooks/useUploadPipeline.ts › "const loseStream"` — after the stream's job event a cut reads as „still building on
  the server“ with no failure banner and no restored form (a retry would build the lecture twice); before it, an honest
  „may have arrived“ error with the form restored. The UI wording has changed since the note (it now points to „Im Bau“
  on the dashboard).
- **Telling the cut from a failure in logs.** A burst of GETs within one second (`/api/auth/session` plus exams,
  settings and modules) is the tab becoming visible again (NextAuth refetches on `visibilitychange`); that is the moment
  the dead stream throws on the client. A team run's first role call logged right after the POST proves the run started.
  The ids are cuids: characters 2–9 (after the leading „c“) are a base-36 millisecond timestamp — decode one before you
  claim a lecture is „today's“.
- **Cloud Run's log timing** (the old side): a request's log line is written only when the request ENDS, and its
  timestamp is its START, so a 15-minute stream is invisible for 15 minutes; a missing POST is not proof it never
  arrived. Whether the rented server's logs (`docker logs`, `docs/flat-rate-server.md`) behave the same is unverified
  (memory note, 2026-10-28).
- **A deploy during a team build** cost time, not the lecture, on Cloud Run (2026-10-28: the old instance was shut
  12 s after the switch, the next 10-minute tick recovered the stale leases, a builder task has 3 attempts). On the
  rented server a deploy cuts the streaming request and the stranded-run heal picks the run up (pointer below).
- The note's „flaky preflight“ (`teamimport` failing when the grade's 10 % audit draw hit) is fixed: 0e80adb
  (2026-11-17) gives the scripted reply a verdict, so a drawn audit confirms. The note was older.

## Open

- **The 999-parameter limit in `unitBanks`** is not guarded (one `in:` list over all items of a chunk). Harmless for the
  owner's data on 2026-11-24; next step if his modules grow: chunk the attempts read the way `readOrParts` chunks ORs.
- **The benchmark world is not a script.** Next step if planner speed work resumes: a script under `scripts/` that builds
  it, so the 2026-11-24 and 2026-12-01 numbers can be re-measured.

## Already in the repo

- Both dates, every writer keeps both — root rule 4; the writers today: `docs/concepts-team.md › "Date writers"`. The old
  note (2026-07-19) listed v1 writers and v1-only rules (snooze, legacy NULL backfill, the SRSItem exam layer) that left
  with v1 on 2026-11-29.
- No `$transaction` around many-row writes — root rule 5; reads side by side save nothing —
  `docs/decisions.md › "2026-12-01 — the page no longer waits for the day plan"`.
- Turso's expression depth and `readOrParts` — `prisma/AGENTS.md` and `src/lib/db.ts › OR_TERMS_MAX`.
- The unique and foreign-key helpers and why — `src/lib/db.ts › isUniqueViolation`,
  `src/lib/db.ts › isForeignKeyViolation`; the incident — `docs/concepts-hall.md` (end of its build record).
- A held event loop, `turnFirstFetch`, `paced`, „profile the CPU first“ — `docs/concepts-team-queue.md` („A held event
  loop“), `src/lib/db.ts › turnFirstFetch`; the formatter cache's reason — the comment above `formatOf` in
  `src/lib/reading/daily-reading.ts`.
- Hand-written classes top-level, never in `@layer utilities` — root rule 10 and the comments in `src/app/globals.css`;
  the stale CSS chunk — `src/app/AGENTS.md`.
- Stranded runs and jobs: what, the 2-minute grace, the 48-hour window, the heal at slice start —
  `docs/concepts-team-queue.md` („Stranded runs“), `src/lib/concepts/concept-team-stranded.ts › STRANDED_WINDOW_MS`; a
  deploy on the server cuts a stream and the heal covers it — `docs/flat-rate-server.md › "What differs from Cloud Run"`.
