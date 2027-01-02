# The flat-rate server — it runs the clock

One rented Linux box runs everything: the app, its database, the uploaded files and the
clock that starts the night's work. First setup, step by step: [`SETUP.md`](../SETUP.md).
This page is for afterwards: what is where, the commands, backups, what to do when
something is wrong.

**What is proven and what is not (2026-12-31).** The original project has run the app,
Caddy, the image build and the clock this way on a Contabo „Cloud VPS 4“ (4 vCPU, 8 GB,
Ubuntu 24.04) since 2026-11-25, and the database container there since 2026-12-30. The first
install of this copy was rehearsed on 2026-12-31 against an empty Ubuntu 24.04 test machine, over
SSH, with the real images: `VPS_DB=first`, the migrations through the public HTTPS name, the image build,
the switch, `VPS_CLOCK=on`, the tick, the nightly backup, files written to the server's disk by the app's user,
the owner's first page load, and agy's sign-in up to Google's answer to a false code. **Not rehearsed:**
`VPS_BOOTSTRAP=1` on a fresh server (the test machine had no systemd), a Let's Encrypt certificate for
a new name (it used Caddy's own), and both Google sign-ins with a real account. Read those steps'
output before the next one, and when the first real server is through, write the date here.

---

## The pieces

| piece | where |
|---|---|
| the app | container `app`, image `srs-app:live`, built **on the server** from `Dockerfile` (`scripts/vps-compose.yml`) |
| HTTPS | container `caddy` (`scripts/vps-Caddyfile`): fetches its certificates itself, for the app's name and for `db.<name>` |
| the database | container `db`: libsql-server, reached by the app inside the compose network, from outside only with its token |
| the uploaded files | `/opt/srs/files` on the server, seen by the app as `/data/files` („The files“) |
| the settings | `/opt/srs/app.env`, written by every deploy from `.env`: the names in `deploy-gcp.sh › ENV_NAMES` plus `SPEECH_PROJECT_ID`. A name missing there does not exist in the app |
| the clock | `/etc/cron.d/srs` (`scripts/vps-crontab`) calling `scripts/vps-cron.sh`: four jobs, off until `VPS_CLOCK=on`; a job whose secret is empty skips itself |
| the nightly backup | `/etc/cron.d/srs-db` (`scripts/vps-db-crontab`), 03:30 |

On your computer: this repository, `.env` (secrets and settings) and `.env.server` (which
server, which name). Git ignores both.

---

## Commands

The owner runs them, or an agent on the owner's explicit word in that chat — one go, one
deploy. Which server is meant comes from `.env.server` (template: `.env.server.example`); a
value on the command line wins; without either nothing runs.

```bash
VPS_BOOTSTRAP=1 ./deploy-vps.sh    # once: Docker, swap, firewall, Berlin time, SSH by key only
VPS_DB=first ./deploy-vps.sh       # once: create the database, write its address and token into .env
DRY_RUN=1 ./deploy-vps.sh          # target and setting names, nothing sent
./deploy-vps.sh                    # the deploy
VPS_CLOCK=on ./deploy-vps.sh       # or off
VPS_DB=check ./deploy-vps.sh       # the database answers, refuses strangers, dumps whole (reads only)
ROLLBACK=1 ./deploy-vps.sh         # the image before; the database stays as it is
VPS_PROBE=1 ./deploy-vps.sh        # does the TraiNex campus portal let this server through?
```

What `./deploy-vps.sh` does, in order: `npm run typecheck` and the full `npm test` (about 13
minutes on the original's Mac); `migrate-turso.mjs` against the database `.env` names (the
name is history: it speaks to this server's database just as well); then it ships the working
folder as it stands, committed or not, builds on the server, and switches. The switch cuts
requests for a few seconds; a team run it interrupts heals by itself. `VPS_CHAINED=1` skips the
two checks: only when both just passed on exactly this state.

`./deploy-gcp.sh` belongs to the original's Google Cloud Run setup
([`infrastructure.md`](./infrastructure.md)). Never run it here; the file stays because the list
of setting names lives in it and suites read it.

Logs, on the server (`ssh -i ~/.ssh/srs_server_ed25519 root@<address>`):

```bash
docker ps                                     # app, caddy, db: all up?
docker logs --since 1h srs-app-1              # the app
docker logs --since 1h srs-caddy-1            # HTTPS, certificates
journalctl -t srs-cron --since -1h            # did the clock fire?
journalctl -t srs-db                          # the nightly backup
```

---

## The database

**What runs.** Turso's own open-source server, `libsql-server` („sqld“), pinned to `v0.24.32`
and its digest (`scripts/vps-compose.yml › db`). It speaks the protocol Turso speaks, hence the
names `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`; no Turso account is involved. Its last
release is from February 2025 and it prints a BETA banner: acceptable for a handful of users
with nightly dumps, and the reason to keep a copy off the box.

| piece | where |
|---|---|
| the data | Docker volume `srs_db_data`. `docker compose down -v`, `docker volume prune` and `docker system prune --volumes` on the server **delete it** |
| key and token | `/opt/srs/db/` (root only): `jwt.key` never leaves it; `token` is an Ed25519-signed JWT, full access, no expiry (`scripts/vps-db.mjs › mintToken`) |
| the public address | `https://db.<name>` (Caddy). `.env` holds this one: `migrate-turso.mjs` and `npm run backup` use it from your computer |
| the app on the server | `http://db:8080` (`deploy-vps.sh › DB_INTERNAL_URL`) |
| the marker | `/opt/srs/db/live`: the database is ready and holds the data. A deploy whose `.env` disagrees with it aborts |

**It fails closed.** The container starts only when `/opt/srs/db/jwt.pub` is a real public key
(`deploy-vps.sh › DB_PROFILE`), so it never runs open. `VPS_DB=first` and `VPS_DB=check` prove
that a request without the token and one signed with another key are both refused.

**`VPS_DB=first` stopped half-way:** run it again. It keeps a key, a token and data that
exist, and writes `.env` only after every check passed. The two usual reasons: the name
`db.<name>` does not point to the server yet, or the certificate is still being fetched
(`docker logs srs-caddy-1`).

**`.env` got lost.** The database address and token come back with `VPS_DB=first` (empty the
two `TURSO_…` lines first). `NEXTAUTH_SECRET` cannot be regenerated: read it on the server from
`/opt/srs/app.env`. With a new one, everyone signs in again and the stored Gemini logins have
to be added again.

**A new token** (the old one was seen by someone): on the server delete `/opt/srs/db/token` and
`/opt/srs/db/jwt.key`, run `VPS_DB=first`, restart the database there (`docker compose -f
/opt/srs/compose.yml --env-file /opt/srs/compose.env --profile db restart db` — it reads its key
at start), then `./deploy-vps.sh`.

**Coming from Turso** instead of starting empty: `VPS_DB=setup`, then `VPS_DB=move` (backs up,
stops the app, copies, compares, switches `.env`; `scripts/vps-db-copy.mjs`). Not for a new
server.

---

## The files

Uploaded lectures, videos and generated files lie in `/opt/srs/files`, owned by the app's own
user (uid 1001). `scripts/vps-compose.yml` mounts the folder and sets `STORAGE_DIR`;
`src/lib/platform/blob-storage.ts › diskRoot` reads it. A deploy never touches the folder. The
app hands a file only to a signed-in account through its own routes; nothing serves the folder
to the web, and the app reads no `file://` path outside it. It is not part of the nightly
database backup: see below.

---

## Backups

Every night at 03:30 the server dumps the database, gzipped, into `/opt/srs/db/backups/` and
keeps 14 nights. That protects against a mistake, **not against losing the server**. So once a
week, on your computer:

```bash
npm run backup                                # the database → ~/srs-backups/<timestamp>/
```

It stops when the code knows a table the database does not have yet: after pulling in a change
with a new migration, deploy first, then back up.

```bash
rsync -a -e "ssh -i ~/.ssh/srs_server_ed25519" root@<address>:/opt/srs/files/ ~/srs-files/
```

Also keep a copy of `.env` in a password manager. A dump holds sign-in tokens in cleartext:
never into a cloud folder, a chat or a repository.

Optional second place, automatic: a **private** Google Cloud Storage bucket. With all three of
`GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` and `GCS_BUCKET_NAME` in `.env`, the same
nightly job uploads the dump and keeps 30 there; it refuses a bucket a stranger can read. With
only some of them set, the night logs a failure.

**Restore** a nightly dump: `gunzip -c srs-<day>.sql.gz | sqlite3 restored.db`, then copy that
file into an EMPTY database: `COPY_FROM_URL=file:restored.db COPY_TO_URL=https://db.<name>
COPY_TO_TOKEN=… node scripts/vps-db-copy.mjs`. A dump from `npm run backup`: `npm run restore`
(a dry run until `--yes`; [`infrastructure.md`](./infrastructure.md) › "Backups").

---

## What differs from Cloud Run

Comments in the code compare with the original's earlier home, Google Cloud Run:

* **The image is built on the server.** The build's TypeScript pass gets a 4 GB heap
  (`package.json › "build"`), so `scripts/vps-bootstrap.sh` adds 4 GB of swap. Measured on the
  original's 8 GB box: 11 minutes, without touching the swap.
* **A deploy cuts a request that is streaming at that moment.** A team run stranded that way
  heals at the next slice (`src/lib/concepts/concept-team-stranded.ts › healStranded`), and so
  does a team upload cut before its run existed (`› healStrandedJobs`: closed with a push).
* **One process, never two:** the per-process agy gate covers every spawn.
* **No gate and no worker.** The tick reaches the drain route every 10 minutes and costs nothing
  here.
* **agy's home is on disk.** `/tmp` in the container is a folder; it empties when a deploy
  replaces the container. The Gemini logins survive: they are encrypted rows in the database, and so is the ChatGPT one.

---

## The campus portal (TraiNex)

The Uni-Portal tab mirrors one particular university's TraiNex
(`src/lib/uni/trainex.ts › TRAINEX_BASE`). Leave it off unless you study there. Its Cloudflare
refused the original's Contabo server, 3 of 3 (2026-11-25); `VPS_PROBE=1` asks from yours. The
original sends the portal's requests through a small service in Google's Frankfurt data centre,
which this copy does not set up.
