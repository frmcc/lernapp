# Infrastructure — what runs where

> **Not how this copy runs.** Everything here runs on one rented server:
> [`flat-rate-server.md`](./flat-rate-server.md). This page is the original project's record
> of its Google Cloud Run setup, kept because the code, `deploy-gcp.sh`
> and four suites still refer to it (the team tick's go-live notes,
> the timeouts, push, backups). „The owner“, dates and project names are that project's;
> `your-project-0000` and the zeros in the addresses are placeholders. Nothing here has to
> be set up, and none of its commands has to be run.

Companion to [`llm-providers.md`](./llm-providers.md), which explains *why* the
subscription tier looks the way it does. This one is the map: hosts, addresses,
the clock, how to reach each piece, how to verify it is alive.

---

## The pieces

| Component | Where | Purpose |
|---|---|---|
| **App** | Cloud Run `srs-saas`, project `your-project-0000`, region **`europe-west3`** (Frankfurt) | the whole Next.js app; since 2026-11-26 the way back and the old address |
| **Uni worker** | Cloud Run `srs-saas-uni-eu`, project `your-project-0000`, **`europe-west3`**, billed per request | the hourly TraiNex sweep, the server's portal forwards, the team tick's gate (out of use) (below) |
| **NotebookLM wrapper** | Cloud Run `notebooklm-api`, project `your-nlm-project-0000`, **`europe-west3`** | Konzept-Lernen's videos and the Uni-Portal notebooks (`notebooklm-wrapper.md`); v1's podcasts left 2026-11-29 |
| **Database** | Turso (libSQL) in prod, `dev-local.db` (better-sqlite3) locally | built 2026-11-29, not switched: `VPS_DB=move` puts it on the rented server (`flat-rate-server.md` › "The database") |
| **Blob storage** | GCS, archives uploaded source material | |
| **Cloud Scheduler** | **five** jobs *hosted* in Scheduler location `us-central1`, all calling **Frankfurt** (two more are written up but not created — below) | the app's clock until 2026-11-26: four are paused since, the rented server's cron took over (`flat-rate-server.md`) |
| **Push** | Web Push / VAPID, straight from Cloud Run | reminders and "it's ready" |
| **Backups** | `npm run backup` → `$BACKUP_DIR` on the owner's Mac | the only copy of Turso that is not Turso; once the database is on the rented server, also a nightly dump there and in the bucket |
| **Relay VM** | GCE `abo-relay`: stopped, inert (the original project's archive) | — |

**App URL:** the rented server's ([`flat-rate-server.md`](./flat-rate-server.md)), where the
app runs since 2026-11-26.
**The old address**, Cloud Run's and the way back:
`https://srs-saas-000000000000.europe-west3.run.app`. Cloud Run also answers on a
`…-ey.a.run.app` alias, but Google login only redirects correctly to that URL — it
must match `NEXTAUTH_URL`, which `deploy-gcp.sh` sets to exactly this address.

**Every Cloud Run service — `srs-saas`, `srs-saas-uni-eu`, `notebooklm-api` —
runs in `europe-west3`, and has to stay there**: TraiNex could only be scraped from
Google's Frankfurt (`src/lib/uni/AGENTS.md`). A service's region says
nothing about where its image is stored: check the registry *host*
(`europe-west3-docker.pkg.dev` today) before deleting any Artifact Registry
repository, or the next cold start has nothing to pull.

---

## Deploying

**Since 2026-12-01 a deploy is the rented server's alone** (the owner: „Cloud run is legacy“):
`./deploy-vps.sh`, and this side stays on the code of its last deploy. The rule, its two
exceptions and the warning before a schema change: [`flat-rate-server.md`](./flat-rate-server.md)
› "Commands". What follows is the Cloud Run side's script, for those exceptions and the way back.

```bash
./deploy-gcp.sh            # preflight, migrate, build + deploy srs-saas into europe-west3, the server
DRY_RUN=1 ./deploy-gcp.sh  # print target, flags, env names (URLs in full) and an env hash; deploys nothing
```
With no knobs set, `deploy-gcp.sh` deploys `srs-saas` in `europe-west3`
(the way back, billed per request since 2026-11-26), then
production: the rented server, through `./deploy-vps.sh`, from this same worktree
(`SKIP_VPS=1` skips; [`flat-rate-server.md`](./flat-rate-server.md) › "Commands").
Its other knobs (an
existing image instead of a build, a different public origin) are documented in the script's header.

**Preflight.** `deploy-gcp.sh` runs `npm run typecheck` and
`npm test` *before* anything else and aborts on either (skipped only for an
image deploy or a dry run). [owner, 2026-11-29] The suite (about 13 minutes) is not run a
second time on a commit that already passed it: a passed run of EVERY suite on a clean
checkout — `npm test` or `npm run test:strict`, in any worktree — is remembered for a day in
the repository's shared git directory (`tests/run.mjs › "the tested stamp"`, asked with
`node tests/run.mjs --tested`); a changed, staged or untracked file means „not this
commit“, and `FORCE_TESTS=1` tests anyway. The typecheck always runs. It then prints —
as warnings, never as an abort — whether the worktree is dirty and how many
commits are missing from `origin/main`. The owner deploys from his Mac and that
worktree is regularly the only place a given commit exists.

After the preflight a build runs `migrate-turso.mjs` against **prod Turso**,
then deploys. Only variables named explicitly in its `--set-env-vars` string reach
prod — a variable missing from that allowlist simply does not exist up there.
`deploy-vps.sh` writes the same names into the server's `/opt/srs/app.env`, plus
`SPEECH_PROJECT_ID`.

Nothing in the repo deploys automatically (root rule 11: Antigravity commits the worktree).

---

## Cloud Scheduler — the app's clock

**Since 2026-11-26 this section is the record of the Cloud Run clock and of the way
back.** The clock is the rented server's cron (`scripts/vps-crontab`,
`scripts/vps-cron.sh`; [`flat-rate-server.md`](./flat-rate-server.md)). Of the five
jobs below, `daily-reading-run`, `daily-reading-notify`, `concept-team-tick` and
`concept-team-backstop` are **PAUSED** — never resume one while the server's clock is
on, every job would start twice — and only `uni-portal-sync` fires. The team tick no
longer passes the gate, and no backstop runs. A new clock job is a cron line plus a
case in `scripts/vps-cron.sh`, never a `gcloud scheduler jobs create` from below; the
re-point command below was the original's way back.

All *hosted* in `us-central1` — a Scheduler location only, unrelated to the URL
they call; the app does not run there. That is why every `gcloud scheduler`
command in this repo carries `--location us-central1`, and it must: jobs cannot
change location, only be recreated (bearer headers and all), so **do not delete
them**. All four target **Frankfurt**. All `Europe/Berlin`, all authenticated
with a bearer secret that reaches prod through `deploy-gcp.sh`'s allowlist. Each
secret is fail-closed in the route: **unset means the endpoint is off, never open.**

**Live — verified 2026-11-03 with `gcloud scheduler jobs list`, which returns
exactly these five and nothing else:**

| Job | When | Calls | Secret |
|---|---|---|---|
| `uni-portal-sync` | hourly at **:07** | `POST /api/uni/worker` **on `srs-saas-uni-eu`** | `UNI_SYNC_SECRET` |
| `daily-reading-run` | 19:00 daily | `POST /api/library/daily` `{"phase":"run"}` | `DAILY_READING_SECRET` |
| `daily-reading-notify` | 20:00 daily | `POST /api/library/daily` `{"phase":"notify"}` | `DAILY_READING_SECRET` |
| `concept-team-tick` | every 10 min (`*/10 * * * *`) | `POST /api/concepts/team/drain` `{"phase":"tick"}`, since 2026-11-03 through the gate on `srs-saas-uni-eu` | `CONCEPT_TEAM_SECRET` |
| `concept-team-backstop` | 02:05 daily | `POST /api/concepts/team/drain` `{"phase":"tick"}`, past the gate | `CONCEPT_TEAM_SECRET` |

**NOT YET CREATED — the routes exist, the jobs do not:**

| Job | When | Calls | Secret | Blocker |
|---|---|---|---|---|
| `due-reminder` | 07:30 daily | `POST /api/push/due` | `DUE_PUSH_SECRET` | the route sends nothing since v1 left (2026-11-29): create it only once Konzept-Lernen has a morning push; the secret is on the serving revision (verified 2026-09-13) |
| `daily-reading-late` | 22:30 daily | `POST /api/library/daily` `{"phase":"late"}` | `DAILY_READING_SECRET` | none; the secret is already up there |

**Free to create:** `daily-reading-late`; `due-reminder` waits (its row). These routes are
fail-closed: a job whose secret is not *on the serving revision* 401s on every
fire — check with health check #3 (for `CONCEPT_TEAM_SECRET` also the non-empty
check, go-live notes below), never just `.env`. Creating them is the **owner's**
one-time step; deliberately not in `deploy-gcp.sh`, which is re-run constantly and
whose `jobs create` would fail on the second run.

Why these shapes:

* **07:30 due reminder** (once created) would be the only push in the app that
  *starts* a conversation instead of echoing something the user just did. It
  stays silent when nothing is due — a daily "0 reviews" buzz is how people turn
  notifications off for good. Until the job exists, `POST /api/push/due` is only
  ever reached by hand — and since v1 left (2026-11-29) it sends nothing
  (`src/app/api/push/due/route.ts › POST`).
* **:07, not :00** — an hour is also the uni worker's freshness bar, and the two
  must not tie. The worker's `BASELINE_MS` is deliberately 50 min: at exactly
  60 the sweep lost the race against its own ~10 s runtime and the mirror
  refreshed every *two* hours.
* **19:00 / 20:00 / 22:30** — choose the chapter, reveal it, and give the
  evening a second chance if the first one had nothing to go on. The `run`
  phase answers 202 and works in `after()` because Scheduler's attempt deadline
  caps at 30 minutes (the cron's call gives up after 300 s); what makes that safe
  is a server that is always on — on Cloud Run it was `--no-cpu-throttling`, off
  since 2026-11-26. The late phase carries its own push, since the 20:00 notify job is
  hours gone by the time it finishes — but it has no job yet, so today an
  evening the 19:00 run skipped stays skipped, and the dashboard card says so.
* **every 10 min, the team tick** — optional, recommended: uploads, attempts
  and deck reads kick the Konzept-Lernen drainer anyway (a deck read also
  ensures the night and weekly runs). The tick is what does that night and
  weekly work for every team account while nobody opens the app. The route
  answers 202 and works in `after()` (a slice stops launching calls after
  45 min, inside the 60-min request cap), so the attempt deadline only
  covers the handshake; a retry or an overlapping tick finds the drainer's
  lease held and only notes the kick. **Through a gate** (switched 2026-11-03, fences
  below): the job calls `POST /api/concepts/team/gate` on `srs-saas-uni-eu`,
  which reads the database (`src/lib/team/team-tick-gate.ts › wakeReasons`) and
  forwards the tick only when it would act — a due night, ready, held or
  recoverable work, a NotebookLM row due (renders at least 30 min apart) — or work on
  `srs-saas` lives on requests (a slice, a beaten job, the Abendkapitel run),
  and 12 min before a Stundenplan event to 20 after. A failed probe forwards; past a failed
  gate `concept-team-backstop` ticks at 02:05 and the alert mails. In between
  `srs-saas` scales to zero. Switched after 12 shadow ticks without `MISS` (all
  forwards: uploads were running); the way back is one command.

The creation commands for the three Abendkapitel jobs are in
[`daily-reading.md`](./daily-reading.md) §5.2. `due-reminder` and
`daily-reading-late`, verbatim — run them once, after the deploy, with the
secrets exported from `.env`:

```bash
gcloud scheduler jobs create http due-reminder \
  --project your-project-0000 --location us-central1 \
  --schedule "30 7 * * *" --time-zone "Europe/Berlin" \
  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/push/due" \
  --http-method POST --headers "Authorization=Bearer $DUE_PUSH_SECRET" \
  --attempt-deadline 300s

gcloud scheduler jobs create http daily-reading-late \
  --project your-project-0000 --location us-central1 \
  --schedule "30 22 * * *" --time-zone "Europe/Berlin" \
  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/library/daily" \
  --http-method POST --headers "Authorization=Bearer $DAILY_READING_SECRET,Content-Type=application/json" \
  --message-body '{"phase":"late"}' --attempt-deadline 300s \
  --max-retry-attempts 3 --min-backoff 10m

# Then confirm — this list is the only thing that decides what this doc may claim:
gcloud scheduler jobs list --project your-project-0000 --location us-central1
```

Retries are safe by construction, not by luck: the reading rows are unique per
(user, day), the due push replaces its own notification through a fixed tag, and
the uni sweep is deduped inside `runUniSync`.

`concept-team-tick` — created 2026-10-15 once health check #3 and the non-empty check
(go-live notes below) passed; `tests/test-team-owner-steps.ts` pins where its row
stands (`TICK_ROW_AT`). The command, for the record
(never again: a job is never deleted):

```bash
gcloud scheduler jobs create http concept-team-tick \
  --project your-project-0000 --location us-central1 \
  --schedule "*/10 * * * *" --time-zone "Europe/Berlin" \
  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/concepts/team/drain" \
  --http-method POST --headers "Authorization=Bearer $CONCEPT_TEAM_SECRET,Content-Type=application/json" \
  --message-body '{"phase":"tick"}' --attempt-deadline 60s
gcloud scheduler jobs list --project your-project-0000 --location us-central1
```

To the gate (owner; header and body stay; `--format` always: `jobs create`/`update`
print the Bearer header). The backstop first, once:

```bash
gcloud scheduler jobs create http concept-team-backstop \
  --project your-project-0000 --location us-central1 \
  --schedule "5 2 * * *" --time-zone "Europe/Berlin" \
  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/concepts/team/drain" \
  --http-method POST --headers "Authorization=Bearer $CONCEPT_TEAM_SECRET,Content-Type=application/json" \
  --message-body '{"phase":"tick"}' --attempt-deadline 60s --format="value(name,state)"
```

The switch:

```bash
gcloud scheduler jobs update http concept-team-tick \
  --project your-project-0000 --location us-central1 \
  --uri "https://srs-saas-uni-eu-000000000000.europe-west3.run.app/api/concepts/team/gate" \
  --attempt-deadline 90s --format="value(httpTarget.uri,attemptDeadline,state)"
```

The way back, at once:

```bash
gcloud scheduler jobs update http concept-team-tick \
  --project your-project-0000 --location us-central1 \
  --uri "https://srs-saas-000000000000.europe-west3.run.app/api/concepts/team/drain" \
  --attempt-deadline 60s --format="value(httpTarget.uri,attemptDeadline,state)"
```

The alert, once (not created yet; Logs Explorer › *Create alert*, e-mail, at most hourly):
`resource.type="cloud_scheduler_job" AND resource.labels.job_id=~"^concept-team-" AND severity>=ERROR`.

---

## The Frankfurt uni worker

The original ran its image a second time as `srs-saas-uni-eu`, because TraiNex let only Google's
Frankfurt through. This copy has no such service: its deploy script, its setting and the forwards
to it were removed on 2026-12-30. The server asks the portal itself (`src/lib/uni/AGENTS.md`); what
is left in the code is the role check that kept night work off that service
(`src/lib/platform/service-role.ts`) and the team tick's gate, which answers 404 everywhere else.

---

## The NotebookLM wrapper

Cloud Run `notebooklm-api` in its own project `your-nlm-project-0000`, `europe-west3`:
its auth model, its patched fork and the re-login live in
[`notebooklm-wrapper.md`](./notebooklm-wrapper.md).

---

## Push (VAPID)

Web Push straight out of the app (the rented server; Cloud Run on the way back) —
no third-party service. A subscription belongs to the address it was made on: after
the move each device allows push again on the new address. `src/lib/platform/push.ts`
configures `web-push` from `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` /
**`VAPID_EMAIL`**; all three travel through the deploy allowlist. Subscriptions
live in `PushSubscription`, one row per device, and **broadcasts are refused in
code** — every send names a `userId`.

Keys are generated once (`npx web-push generate-vapid-keys`). Rotating them
invalidates every existing subscription: each device has to re-subscribe, so it
is not a routine operation.

---

## Backups

Prod Turso is the only copy of everything a semester produced. (Once the database
has moved onto the rented server, it dumps itself every night, onto the box and into
the file bucket: `flat-rate-server.md` › "The database". `npm run backup` works the
same against it: `.env` then names it.)

```bash
npm run backup                                     # → ~/srs-backups/<timestamp>/
BACKUP_DIR=/Volumes/Stick npm run backup           # somewhere that is not this Mac
npm run restore                                    # newest dump, DRY RUN
npx tsx scripts/restore-turso.ts --from <dir> --yes # actually writes
```

Both scripts connect exactly the way the app does (`src/lib/db.ts`): Turso when
`TURSO_DATABASE_URL` is set, the local SQLite file otherwise. So **the target is
whatever env the script ends up with** — `.env` first (`import "dotenv/config"`
is deliberately the first line of both files, because `db.ts` builds its adapter
eagerly at import time), and anything your shell already exported wins, since
dotenv never overwrites a key that is already present. To aim at the local file
instead of prod, use the `dev-local.sh` idiom — `TURSO_DATABASE_URL=""` — not
`unset`. The printed target is derived from that same expression in the same
process, so **the banner and the adapter cannot disagree**.

* The banner says `Turso (libSQL) — PRODUCTION` when it is prod. Read it before
  typing `--yes`; a restore is the one command here that can overwrite prod with
  month-old rows, and it is a dry run until `--yes`.

* One gzipped JSONL file per table plus `manifest.json`, written page by page;
  a table is never held in memory whole and never read inside `$transaction`.
* The table list is checked against `prisma/schema.prisma` on every run and the
  backup **aborts** on a mismatch. A backup that silently skips a model added
  last month is worse than none, because it is believed.
* Restore is an upsert per row, in manifest order (parents first). It never
  deletes, so it repairs a live database rather than replacing it, and running
  it twice is free. A row whose parent is missing is skipped and reported.
* **A dump is a secret and must be treated like one.** The console prints counts
  only, but the *artefact* on disk holds everything: `Account` rows carry OAuth
  refresh and access tokens in cleartext, plus API tokens, push endpoints and
  the AES-encrypted TraiNex credentials. The dump directory is created `0700`
  and every file `0600`. That protects it from another account on the same
  machine and from nothing else: a dump on a USB stick, in iCloud/Dropbox, or in
  a chat attachment is a full credential leak. `$BACKUP_DIR` should be an
  encrypted volume, and old dumps deleted rather than archived.

---

## Health checks, in order of usefulness

```bash
# The rented server first — that is where the app runs:
#   ssh -i ~/.ssh/srs_server_ed25519 root@<your server>
#   docker ps                                          # both containers up?
#   docker logs --since 1h srs-app-1 | grep GeminiCLI  # did a subscription serve the last runs?
#   journalctl -t srs-cron --since -1h                 # did the clock fire?
#   sha256sum /opt/srs/app.env                         # equals the hash DRY_RUN=1 ./deploy-vps.sh prints
# Below: the Cloud Run side — the old address, the worker, the way back.

# 1. Did a subscription serve the last runs?
gcloud logging read 'resource.type=cloud_run_revision AND
  resource.labels.service_name=srs-saas AND textPayload:"GeminiCLI"' \
  --project your-project-0000 --freshness=1h --limit=20 \
  --format="value(timestamp, textPayload)"

# 2. Is the deployed revision the one you think?
gcloud run revisions list --service srs-saas \
  --project your-project-0000 --region europe-west3 --limit 3

# 3. Did the env actually arrive in prod?
gcloud run services describe srs-saas --project your-project-0000 \
  --region europe-west3 \
  --format="value(spec.template.spec.containers[0].env.name)" | tr ';' '\n'
#    (names only, and every ENV_NAMES entry arrives even when empty — the
#    value-free non-empty check for CONCEPT_TEAM_SECRET is in the go-live notes)

# 4. Cloud Scheduler: only uni-portal-sync fires, four jobs are PAUSED on purpose (--location = where the jobs are hosted)
gcloud scheduler jobs list --project your-project-0000 --location us-central1
gcloud scheduler jobs describe uni-portal-sync --project your-project-0000 \
  --location us-central1 --format="value(status, lastAttemptTime)"

# 5. Is the EU worker answering? (the gate, out of use since 2026-11-26: "[tick-gate]")
gcloud logging read 'resource.type=cloud_run_revision AND
  resource.labels.service_name=srs-saas-uni-eu' \
  --project your-project-0000 --freshness=2h --limit=20 \
  --format="value(timestamp, textPayload)"
```

`served by … — subscription, not billed` is the only trustworthy proof that a
step avoided credits. See the metering trap in `llm-providers.md` §1.

---

## Konzept-Lernen team engine — go-live notes

*Since 2026-11-26 the tick is the server cron's: it reads `CONCEPT_TEAM_SECRET` from
`/opt/srs/app.env` and skips itself while that is empty. The check below is the Cloud
Run side's.*

The team engine went live when the owner flipped his account to „Team“ in `/admin`
(2026-10-15; since then „Konzept-Lernen“ on means Team); the whole checklist is
„Live schalten“ in `docs/concepts.md`. Before
`concept-team-tick` exists, check that `CONCEPT_TEAM_SECRET` is non-empty on the
serving revision — health check #3 cannot tell: it prints names only, and every
`ENV_NAMES` entry arrives even when empty. This prints a verdict (`non-empty`,
`EMPTY` or `missing`), never the value:

```bash
gcloud run services describe srs-saas --project your-project-0000 \
  --region europe-west3 --format=json \
  | python3 -c 'import json,sys; env=json.load(sys.stdin)["spec"]["template"]["spec"]["containers"][0].get("env",[]); v=[e.get("value","") for e in env if e["name"]=="CONCEPT_TEAM_SECRET"]; print("CONCEPT_TEAM_SECRET:", "missing" if not v else "non-empty" if len(v[0]) > 0 else "EMPTY")'
```

* **agy in the image.** The Dockerfile installs the newest agy at every build
  (no version pin), so a deploy can change it. The running container cannot
  update itself: agy is installed by root and the server runs as `nextjs`.
  `AGY_CLI_DISABLE_AUTO_UPDATE` only matters on the Mac.
* **Abo speed.** Since 2026-10-06 both accounts serve ≈ 125 tok/s (≈ 375
  before; Google-side, not agy). Time one heavy call before relying on the
  team's role deadlines.
* **One login's window.** Prod runs one agy session per login and
  `CONCEPT_POLICY.team.loginBackgroundCallsPerHour` (40) background calls per
  login per hour, with no trailing-5-hour output guard: one heavy run can use
  up a login's whole window, and the app's other Abo steps on that login with it.
  `GEMINI_CLI_SESSIONS_PER_LOGIN`
  (`src/lib/llm/gemini-cli-runtime.ts › sessionsPerLogin`) stays out of
  `deploy-gcp.sh`'s `ENV_NAMES` until the owner has measured prod's
  in-container path at width N with pacing.

---

## Timeout chain (a long generation crosses all of these)

| Layer | Value | Where |
|---|---|---|
| Client fetch abort | 55 min | `src/lib/jobs/ndjson-stream.ts › STREAM_TIMEOUT_MS` |
| Cloud Run request (the old address; the rented server has no request cap) | **3600 s — platform maximum** | `deploy-gcp.sh --timeout` |
| Route `maxDuration` | declared, **no effect** under the standalone server | 3600: `api/concepts/upload`, `api/concepts/grade`, `api/concepts/questions` · 900: `api/uni/notebook` · 600: `api/uni/worker` · 300: `api/uni/sync`, `api/admin/cli-logins`, `api/admin/abo-models`, `api/admin/notebooklm` · ≤ 120: the rest that declare one (read 2026-12-03; v1's routes left 2026-11-29; `docs/map/app.md`) |
| The clock's deadline | cron: curl `--max-time`, 60–600 s (`scripts/vps-cron.sh`); Scheduler: 30 min ceiling | per job, hence the 202 + `after()` shape |
| Gemini API per call | 180 s | `src/lib/llm/gemini-file-transport.ts › CALL_TIMEOUT_MS` |
| Muse (Meta API) per call, streamed | 15 min, then Gemini | `src/lib/llm/muse-api.ts › MUSE_CALL_TIMEOUT_MS` |

On Cloud Run, raising the timeout is **not** an option — 3600 s is the ceiling; on
the rented server the client's 55-minute abort is the only cap. If a model fits
neither, reduce work per request instead (see `llm-providers.md` §6).

The tutor chat and its voice turns, once outside this chain, left with v1 on 2026-11-29.

---

## Secrets

`.env` is gitignored and holds live credentials. Never commit it, never print a
value, never paste one into a git-tracked file. Extracting a credential (agy
token, Keychain item, relay secret) is the **owner's** job — an assistant should
prepare the exact command and let them run it.

Rotating the agy token when it goes stale: `/admin` › *Gemini-Abo-Logins* ›
*Konto hinzufügen*, signed in with the Server-Login's Google account (the first
`GEMINI_SUBSCRIPTION_EMAILS` entry). Its row then supersedes
`GEMINI_CLI_OAUTH_CREDS` (`src/lib/llm/gemini-cli-logins.ts › supersedesBuiltin`)
— no `.env` edit, no redeploy. From then on the row IS that account, enabled or
paused: pausing it pauses the account, and *Entfernen* on it removes the account
— `src/lib/llm/gemini-cli-logins-store.ts › deleteGeminiCliLogin` sets
`GlobalConfig.builtinLoginRemoved`, so the env token never comes back on its own.
The Server-Login's own *Entfernen* sets the same flag; *Wiederherstellen* in the
panel clears it, with the Server-Login's reservation as it was.
The old way still works: mint a fresh
`~/.gemini/antigravity-cli/antigravity-oauth-token` on a Linux box (the token
must be Linux-issued — `llm-providers.md` §2), base64 it into
`GEMINI_CLI_OAUTH_CREDS`, redeploy — but only while no row carries that address
and the Server-Login is not removed.

The extra Gemini-Abo logins (`llm-providers.md` §2.1) are the one exception to
"secrets live in `.env`": their tokens are database rows
(`GeminiCliLogin.tokenEnc`), AES-encrypted with a key derived from
`NEXTAUTH_SECRET` and never returned by the API. Rotating one is *Token
ersetzen* in `/admin` — no redeploy. Two consequences: a backup dump carries
them (encrypted), and changing `NEXTAUTH_SECRET` makes them — like the stored
TraiNex passwords — undecryptable until they are entered again. An
undecryptable row with the Server-Login's address still keeps the env token
out: sign it in again, or remove it and *Wiederherstellen* the Server-Login.

The Konzept-Lernen team engine has two names in the allowlist.
`CONCEPT_TEAM_SECRET` is the Bearer secret of `POST /api/concepts/team/drain`
(the tick and the drainer's own re-kick); unset or empty, the route answers 401
— fail-closed. Make it hex (`openssl rand -hex 32`): a `|` would break
`deploy-gcp.sh`'s env string and a `,` the job's `--headers`.
`CONCEPT_TEAM_BASE_URL` is optional: sent empty it counts as unset, and the
re-kick then uses the stored request origin, else `NEXTAUTH_URL`
(`src/lib/team/team-kick.ts › rekickBase`).
