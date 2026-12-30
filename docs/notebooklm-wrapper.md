# The NotebookLM wrapper

Moved here whole from `docs/infrastructure.md` on 2026-11-26, when that doc reached its
size cap. The service is the one piece of the app that lives outside the owner's main
Google project; it is reached the same way from the rented server and from Cloud Run.

Cloud Run `notebooklm-api` in its own project `your-nlm-project-0000`, region
`europe-west3` — the only copy:

```
https://notebooklm-api-000000000001.europe-west3.run.app
```

It makes Konzept-Lernen's Kern videos and the Bibliothek's notebooks (`docs/concepts-notebooklm.md`)
and the Uni-Portal notebooks (`src/lib/uni/uni-notebook.ts`); v1's lecture podcasts and
video prompts left with v1 on 2026-11-29. Its
source is not in this repo. The app reaches it through `NOTEBOOKLM_API_URL` and
`NOTEBOOKLM_API_KEY`, both in `deploy-gcp.sh`'s allowlist; a user who has put
their own wrapper URL into Settings gets theirs instead, with their own key and
nothing from the environment (`src/lib/notebooklm/notebooklm-endpoint.ts`).

```bash
gcloud run services describe notebooklm-api --project your-nlm-project-0000 \
  --region europe-west3 --format="value(status.url)"
```

**An expired Google login** ("Anmeldung abgelaufen" in Settings › Erweitert) means
the wrapper cannot build a signed-in client: Google rejected its master token (the
cookies re-mint from it by themselves), or — notebooklm-py ≤ 0.8.4 — Google's
signed-out landing page (below: update first). The owner renews the login in that
panel: sign in at Google's EmbeddedSetup
page, paste the single-use `oauth_token` cookie, and the wrapper exchanges it,
proves the session by listing notebooks, and writes `NOTEBOOKLM_MASTER_TOKEN_JSON` /
`NOTEBOOKLM_STORAGE_STATE_JSON` into its own service (Cloud Run Admin API, as its
runtime account `000000000001-compute@…`, which holds Editor on the project), which
rolls a revision. The wrapper learns that endpoint once from
`scripts/patch-nlm-wrapper.sh` (`--check` tests it offline first), followed by a
source redeploy — **never with `--env-vars-file`**, which would replace every live
variable:

```bash
bash scripts/patch-nlm-wrapper.sh --check && bash scripts/patch-nlm-wrapper.sh
cd ~/notebooklm-rest-api && gcloud run deploy notebooklm-api --source . \
  --project=your-nlm-project-0000 --region=europe-west3
```

`--check` runs on the fork's own venv, which stays on notebooklm-py 0.8.0 (only the
deploy installs the pin); `NLM_CHECK_PYTHON=<a 0.8.5 venv>/bin/python` checks against
the pinned one. After the update, „Anmeldung abgelaufen“ means a dead master token:
renew it in the card — a rollback does not help. The script's printed rollback
(`update-traffic --to-revisions=<previous>=100`) **pins** traffic: until
`gcloud run services update-traffic notebooklm-api --to-latest --project=your-nlm-project-0000 --region=europe-west3`
no redeploy is served, nor the revision a re-login rolls (on the newest image) — the
card then says the login was not kept.

The terminal path still works without it: the fork's own
`~/notebooklm-rest-api/venv/bin/notebooklm login --master-token --account <owner>` (the
global `notebooklm` is an older notebooklm-py without `--master-token`), then the
panel's push command.

**Since early October 2026 every call answered 500** „Failed to initialize NotebookLM
client: CSRF token not found in HTML … the page structure has changed“: Google now
serves signed-out visitors a 200 landing page instead of a sign-in redirect, which
notebooklm-py ≤ 0.8.4 misreads, and the fork's pinned 0.8.0 never retried a cold start
from the stored master token (0.8.1 does). The app reads that text as an expired login
(`src/lib/notebooklm/nlm-relogin.ts › looksSignedOut`). The same patch script pins
`scripts/patch-nlm-wrapper.sh › NLM_PY_VERSION` (0.8.5; the app's
`src/lib/notebooklm/nlm-relogin.ts › NLM_LIBRARY_LATEST` must match), and teaches
`/v1/auth/status` to report `library` and `switch` and `/v1/auth/bootstrap` to take
`replace` — the same run-then-source-redeploy as above.

**The account card** (Settings › Erweitert › NotebookLM; admins on the operator's
service only) names the wrapper's Google account and its notebooklm-py version (outdated
→ the update command), and renews the login — or, with the new address, switches it to
another account — at any time. One account at a time: notebooks and videos made before
stay in the old account. A successful re-login wakes the Konzept rows a sign-in failure
paused (`src/lib/concepts/concept-notebook-store.ts › wakeAuthPaused`). Each renewal can trip Google's suspicious-activity check and be revoked within seconds
(2026-11-01): renew only on „Anmeldung abgelaufen“ (`src/lib/notebooklm/nlm-relogin.ts › NLM_PROBE_TIMEOUT_MS`).

**Why Google signs it out — two readings, neither proven.** The owner (2026-11-26): now and then, since he once queued
about 50 videos at once (`docs/flat-rate-server.md`). The previous agent's reading of the wrapper's request log for
25–30 November (2026-11-30): three sign-ins in five days, the first dead within two hours of 121 file uploads into one
notebook, the second dead while nothing ran; by then the wrapper ran on a separate Google account, no longer his main
one. Its conclusion: the sign-in itself — an Android-device login redeemed from a data centre — is the main suspect,
pacing secondary. The details and the options he was offered:
the original project's handoff notes.

**Its dedicated commands and what the app uses** (the fork's `app.py`, upstream `gnh1201/notebooklm-rest-api` unchanged
since 2026-03-02): `POST …/artifacts/generate` (audio, video and the library's other artifact types), `GET
…/artifacts/tasks/{task}` (the poll) and `GET …/artifacts/download` (the finished file). Konzept-Lernen uses all three
for its videos and never the chat (`src/lib/notebooklm/nlm-notebook-ops.ts › startVideo`, `› pollArtifactOnce`,
`› openVideoDownload`). Cloud Run refuses any wrapper answer over 32 MiB (its log: „Response size was too large“, a 500
to the app), so a video is asked for in byte ranges below that. A download is written to the wrapper's `/tmp` and never
removed there (memory on Cloud Run until the instance stops; 4 GiB): the one-line fix for the owner's wrapper is in
`docs/concepts-video-files.md`, „Open, his call“.

## The fork: three patches exist only on the owner's Mac

Moved here from the original project's handoff notes on 2026-12-03. The wrapper is the owner's patched copy of the open-source
`gnh1201/notebooklm-rest-api`, kept at `~/notebooklm-rest-api` on his Mac. Read on 2026-12-02: that folder is a plain
clone of upstream with its edits **uncommitted** (`git status`: `app.py` and `requirements.txt` modified, `Procfile` and
`.gcloudignore` untracked, its `origin` is upstream). So the only copies of the fork's code are that working tree and
the source archives Cloud Build kept from his deploys. Nothing in this repo can rebuild it.

`scripts/patch-nlm-wrapper.sh` adds only the re-login, the account switch and the notebooklm-py pin
(`scripts/patch-nlm-wrapper.sh › NLM_PY_VERSION`). It refuses to run on an `app.py` that lacks the API-key middleware
and the master-token bootstrap, because those come from three earlier hand patches that are in the fork only:

1. **Startup writes both login files** (mode 0600) from the environment: `master_token.json` from
   `NOTEBOOKLM_MASTER_TOKEN_JSON` and `storage_state.json` from `NOTEBOOKLM_STORAGE_STATE_JSON` (added 2026-09-13).
2. **The API key is enforced on every `/v1` route** from `NOTEBOOKLM_REST_API_KEY`. Upstream defines that check but
   wires it to no route. The app sends the same key.
3. **`coerce_artifact_options`** turns `audio_format`, `audio_length`, `video_format` and `video_style` from the enum
   member NAME (case and separator do not matter) or the integer code into notebooklm-py's real enums; anything else is
   a 400 that lists the accepted values. Without it no format, length or style can be asked for (the wire vocabulary:
   the original project's handoff notes).

Confirmed on 2026-12-02 by reading the fork's `app.py`: `coerce_artifact_options`, `_bootstrap_master_token` and
`_enforce_api_key` are there, and its `requirements.txt` pins notebooklm-py 0.8.5. The deploy is a buildpack build
(`Procfile` + `requirements.txt`, no Dockerfile); `.gcloudignore` keeps the venv out of the upload, and the patch
script's `*.bak` backups are not uploaded either (note of 2026-09-23).

Upstream has not changed since 2026-03-02, so „update the wrapper from upstream“ is never a fix.

## How its login works (measured 2026-09-13)

Moved here from the original project's handoff notes on 2026-12-03.

- notebooklm-py builds its client from `storage_state.json` (the cookies). The master token is only the *recovery*
  path: when the cookies go stale it mints new ones. It cannot start the service alone: with only `master_token.json`
  the first call dies `500 Storage file not found` (tested locally both ways). Hence patch 1 writes both files.
- **Never set `NOTEBOOKLM_AUTH_JSON`** on the wrapper. That variable outranks the profile file inside notebooklm-py
  (its `_auth/cookies.py`, function `_load_storage_state`), so it shadows every session the master token mints: the
  self-healing stops silently and the service runs on cookies that expire. The deployment before the move to
  Frankfurt (2026-09-13) ran exactly like that. The fork's `app.py` carries the same warning in a comment.
- **A redeploy can expose a dead login without causing it.** Each new revision writes `storage_state.json` from the
  environment snapshot; cookies the library refreshed later lived only on the old instance's disk. If those snapshot
  cookies are stale AND the master token was revoked, the new revision starts signed out.
- **A cold start costs 6.4–8.4 s** on the first call (already in `src/lib/notebooklm/nlm-relogin.ts ›
  NLM_PROBE_TIMEOUT_MS`'s comment). The wrapper scales to zero, so the first call after a quiet spell is always one.
- The environment on 2026-09-13 held five variables, among them the two login JSONs, the REST key and
  `NOTEBOOKLM_HL=de`. A source redeploy (`gcloud run deploy notebooklm-api --source .`, no env file) inherits them all.
