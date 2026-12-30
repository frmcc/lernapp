#!/bin/bash
set -e

# Always run from the repo root this script lives in: .env, migrate-turso.mjs
# and the source upload are all relative to it. From any other directory an
# image deploy would otherwise reach gcloud with every secret empty.
cd "$(dirname "$0")" || exit 1

# ── Target ──────────────────────────────────────────────────────────────────
# With no knobs set it deploys srs-saas in europe-west3 (Frankfurt), built from
# this worktree, then the rented server. Since 2026-11-26 the
# server is where the app runs (docs/flat-rate-server.md); srs-saas is the way
# back and the old address, billed per request (see "Flags"). The region is not a
# preference — Cloudflare in front of TraiNex refuses the other datacentres measured.
#
#   DEPLOY_REGION=<region>        overrides the region. A service anywhere else
#                                 is not production, and TraiNex refused every
#                                 other region measured.
#   DEPLOY_IMAGE=<image@sha256:…> deploy an image that already exists instead of
#                                 building — skips the preflight (it tests the
#                                 worktree, not the image) and the Turso
#                                 migrations (that image's schema is applied)
#   PUBLIC_ORIGIN=https://…       the address people use; defaults to the target
#                                 service's own run.app URL. It becomes
#                                 NEXTAUTH_URL, so Google login returns to the
#                                 service being deployed (next-auth reads
#                                 nothing else here). Leave it unset for
#                                 production: Google login only works on the
#                                 canonical URL, not the -ey.a.run.app alias.
#   FORCE_TESTS=1                 run the test suite in the preflight although
#                                 this exact commit already passed it within
#                                 the last day (tests/run.mjs --tested)
#   SKIP_VPS=1                    do not deploy the rented server at the end
#                                 (docs/flat-rate-server.md): it then runs older
#                                 code on the same database until ./deploy-vps.sh
#   DRY_RUN=1                     print target, flags and the env allowlist
#                                 (names only; the two URL values in full) and
#                                 exit before anything is enabled, migrated or
#                                 deployed.
#
# The knobs and the script's own settings are fixed (readonly) BEFORE .env is
# sourced: a .env line reusing one of these names aborts the run instead of
# silently redirecting it.
PROJECT_ID="your-project-0000"
PROJECT_NUMBER="000000000000"
SERVICE_NAME="srs-saas"
REGION="${DEPLOY_REGION:-europe-west3}"
IMAGE="${DEPLOY_IMAGE:-}"
SKIP_SERVER="${SKIP_VPS:-}"
DRY="${DRY_RUN:-}"
case "$REGION" in
  *[!a-z0-9-]*) echo "ABBRUCH: ungültige Region '$REGION' — es wird nichts deployt." >&2; exit 1 ;;
esac
SERVICE_URL="https://${SERVICE_NAME}-${PROJECT_NUMBER}.${REGION}.run.app"
TARGET_ORIGIN="${PUBLIC_ORIGIN:-$SERVICE_URL}"
case "$TARGET_ORIGIN" in
  https://*) ;;
  *) echo "ABBRUCH: PUBLIC_ORIGIN muss mit https:// beginnen — es wird nichts deployt." >&2; exit 1 ;;
esac
case "$TARGET_ORIGIN" in
  *[!A-Za-z0-9.:/-]*) echo "ABBRUCH: ungültige PUBLIC_ORIGIN — es wird nichts deployt." >&2; exit 1 ;;
esac
readonly PROJECT_ID PROJECT_NUMBER SERVICE_NAME REGION IMAGE SKIP_SERVER DRY SERVICE_URL TARGET_ORIGIN

# ── Preflight ───────────────────────────────────────────────────────────────
# Cloud Run builds from source, so a broken tree only becomes a broken revision
# ten minutes later. Both gates are offline — cheaper than any rollback. The
# suite takes about 13 minutes, so a commit that already passed it is not
# tested twice (see below).
if [ -n "$IMAGE" ] || [ -n "$DRY" ]; then
  echo "Preflight übersprungen (${IMAGE:+Image-Deploy}${DRY:+${IMAGE:+, }Probelauf})."
else
  echo "Preflight: Typecheck und Testsuite ..."
  if ! npm run typecheck; then
    echo "ABBRUCH: Der Typecheck schlägt fehl — es wird nichts deployt." >&2
    exit 1
  fi
  # A commit whose full suite already passed is not tested a second time: `npm test` / `npm run test:strict` remember a
  # passed run of every suite on a clean checkout (tests/run.mjs › "the tested stamp": this exact commit, any worktree,
  # at most a day old). FORCE_TESTS=1 runs the suite anyway. The typecheck above always runs.
  if [ -z "${FORCE_TESTS:-}" ] && TESTED="$(node tests/run.mjs --tested 2>/dev/null)"; then
    echo "Testsuite übersprungen, schon bestanden: $TESTED"
  elif ! npm test; then
    echo "ABBRUCH: Die Testsuite schlägt fehl — es wird nichts deployt." >&2
    exit 1
  fi
  echo "Preflight OK."
fi

# Warnings only, never an abort: the owner deploys from his Mac, and this
# worktree is regularly the only place a given state exists. Deploying from an
# unsaved tree is allowed — he should just know he is doing it.
if [ -n "$(git status --porcelain 2>/dev/null)" ]; then
  echo "WARNUNG: nicht committete Änderungen im Arbeitsverzeichnis — dieser Stand liegt nur hier."
fi
UNPUSHED=$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)
if [ "${UNPUSHED:-0}" != "0" ]; then
  echo "WARNUNG: $UNPUSHED Commit(s) sind nicht auf origin/main — sie existieren nur auf diesem Rechner."
fi

# Load environment variables from .env (./ — a bare name would search PATH first)
if [ -f ./.env ]; then
  set -a
  source ./.env
  set +a
fi

# Every secret is .env's; a deploy without them would replace production's env
# with empty strings. Checked before the dry run too, so a probe fails the same way.
if [ ! -f ./.env ]; then
  echo "ABBRUCH: .env fehlt — es wird nichts deployt." >&2
  exit 1
fi
for required in DATABASE_URL TURSO_AUTH_TOKEN NEXTAUTH_SECRET GOOGLE_CLIENT_SECRET; do
  if [ -z "${!required}" ]; then
    echo "ABBRUCH: $required ist leer — es wird nichts deployt." >&2
    exit 1
  fi
done
if [ -n "${NEXTAUTH_URL:-}" ] && [ "$NEXTAUTH_URL" != "$TARGET_ORIGIN" ]; then
  echo "HINWEIS: NEXTAUTH_URL aus .env wird nicht verwendet — gesendet wird $TARGET_ORIGIN (anderes Ziel: PUBLIC_ORIGIN setzen)."
fi

# ── Env allowlist ───────────────────────────────────────────────────────────
# --set-env-vars is an ALLOWLIST and it replaces the whole set: a variable that
# is not named below simply does not exist in prod, and one that is named but
# empty in .env arrives as "".
# VAPID_EMAIL, not VAPID_SUBJECT: `src/lib/platform/push.ts` reads VAPID_EMAIL and falls
# back to a made-up `mailto:srs@example.com` — so until 2026-09-10 every push
# was signed with a placeholder while this line forwarded VAPID_SUBJECT, which
# no code reads and .env does not even define. Dropping it costs nothing: it
# reached the running revision as an empty string.
# Every value except these two and META_MODEL_API_KEY (below) comes from .env
# unchanged, in this fixed order, so the same .env and knobs always yield
# byte-for-byte the same string — the DRY_RUN sha256 is how a change to it shows
# up before anything is deployed.
# NEXTAUTH_SECRET and the VAPID pair must never change between deploys: the
# secret signs sessions and calendar tokens and derives the key for stored
# TraiNex passwords, and the VAPID
# pair is bound into every push subscription.
# The last two drive the Konzept-Lernen team engine. CONCEPT_TEAM_SECRET is the
# Bearer secret of POST /api/concepts/team/drain — the server cron's
# concept-team-tick (scripts/vps-cron.sh; the Scheduler job of that name is
# paused since 2026-11-26) and the drainer's own re-kick. The route is fail-closed:
# unset or "", it answers 401. Make the value hex (`openssl rand -hex 32`): a
# "|" in it would break ENV_ARG's delimiter below. CONCEPT_TEAM_BASE_URL is
# optional — sent empty it counts as unset (D69), and the re-kick then uses the
# stored request origin, else NEXTAUTH_URL. CONCEPT_TEAM_FAKE_FILE (the scripted
# stand-in model for dev-local) never goes to prod, so it is not named here.
ENV_NAMES="DATABASE_URL TURSO_DATABASE_URL TURSO_AUTH_TOKEN NEXTAUTH_SECRET NEXTAUTH_URL GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GEMINI_API_KEY NEXT_PUBLIC_VAPID_PUBLIC_KEY VAPID_PRIVATE_KEY VAPID_EMAIL GOOGLE_SERVICE_ACCOUNT_EMAIL GOOGLE_PRIVATE_KEY GCS_BUCKET_NAME STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET STRIPE_PRICE_ID_TIER1 STRIPE_PRICE_ID_TIER2 STRIPE_PRICE_ID_TIER3 STRIPE_PRICE_ID_TIER4 NOTEBOOKLM_API_URL NOTEBOOKLM_API_KEY NOTEBOOKLM_ALLOWED_EMAILS SIGNUP_CREDIT_GRANTS SCRIBBLE_ALLOWED_EMAILS CHEM_ALLOWED_EMAILS GEMINI_SUBSCRIPTION_EMAILS GEMINI_CLI_OAUTH_CREDS GEMINI_CLI_RELAY_URL GEMINI_CLI_RELAY_SECRET DAILY_READING_SECRET DAILY_READING_READ_TOKEN LIBRARY_DRIVE_FOLDER_ID DAILY_READING_DRIVE_FOLDER_ID UNI_SYNC_SECRET DUE_PUSH_SECRET META_MODEL_API_KEY CONCEPT_TEAM_SECRET CONCEPT_TEAM_BASE_URL TV_STATUS_SECRET TV_STATUS_EMAIL ADMIN_EMAILS"

# META_MODEL_API_KEY travels base64-encoded behind a "b64:" prefix: Meta documents
# keys as LLM|<app id>|<token>, and "|" is the delimiter of the string built below
# (keys issued in 2026-09 used "_" — the encoding covers both). The app decodes the
# prefix (src/lib/llm/muse-api.ts › museApiKey). Single quotes in .env keep a "|"
# from being read as a pipe by `source`.
META_KEY_FOR_TARGET="${META_MODEL_API_KEY:+b64:$(printf '%s' "$META_MODEL_API_KEY" | base64 | tr -d '\n')}"

ENV_ARG="^|^"
ENV_COUNT=0
for name in $ENV_NAMES; do
  case "$name" in
    NEXTAUTH_URL) value="$TARGET_ORIGIN" ;;
    META_MODEL_API_KEY) value="$META_KEY_FOR_TARGET" ;;
    *) value="${!name}" ;;
  esac
  ENV_ARG="${ENV_ARG}${name}=${value}|"
  ENV_COUNT=$((ENV_COUNT + 1))
done
ENV_ARG="${ENV_ARG%|}"

# ── Flags ───────────────────────────────────────────────────────────────────
# --cpu / --cpu-boost / --max-instances pin what the live service runs
# (1000m, boost on, revision cap 2), so a service created from scratch gets the
# same shape. --max-instances is the revision cap; an image deploy also sets the
# service-level cap with --max (20, a ceiling only), which the live service
# carries as well. Sized for its one user (owner, 2026-11-04): memory p99 stayed
# under 1.1 GiB of the former 4, and 8 requests per copy with 20 copies started
# 6–7 billed copies on every cold page load once the tick gate let it sleep.
# --cpu-throttling (since 2026-11-26; it was --no-cpu-throttling): the service is
# billed per request, so it costs nothing while nobody opens the old address. The
# price: its CPU stops after each response, so after() work started here does not
# finish here — the server's tick picks queued team work up. The way back turns
# it off first: gcloud run services update srs-saas --no-cpu-throttling.
FLAGS=(--project "$PROJECT_ID" --region "$REGION" --allow-unauthenticated --timeout=3600 --cpu-throttling --cpu 1000m --cpu-boost --memory 2Gi --concurrency 40 --max-instances 2)
if [ -n "$IMAGE" ]; then
  SOURCE_FLAGS=(--image "$IMAGE" --max 20)
else
  SOURCE_FLAGS=(--source .)
fi

if [ -n "$DRY" ]; then
  echo "── Probelauf: es wird nichts aktiviert, migriert oder deployt ──"
  echo "Target:  $SERVICE_NAME in $REGION (project $PROJECT_ID)"
  echo "URL:     $SERVICE_URL"
  if [ -n "$IMAGE" ]; then
    echo "Build:   existing image $IMAGE (no preflight, no migrations)"
  else
    echo "Build:   source . (preflight + node migrate-turso.mjs)"
  fi
  echo "Flags:   ${FLAGS[*]} ${SOURCE_FLAGS[*]}"
  echo "NEXTAUTH_URL=$TARGET_ORIGIN"
  echo "Env allowlist ($ENV_COUNT names):"
  for name in $ENV_NAMES; do
    case "$name" in
      NEXTAUTH_URL) value="$TARGET_ORIGIN" ;;
      META_MODEL_API_KEY) value="$META_KEY_FOR_TARGET" ;;
      *) value="${!name}" ;;
    esac
    if [ -n "$value" ]; then echo "  $name=<set>"; else echo "  $name=<empty>"; fi
  done
  echo "Env string sha256: $(printf '%s' "$ENV_ARG" | shasum -a 256 | cut -d' ' -f1)"
  exit 0
fi

echo "Deploying $SERVICE_NAME to Google Cloud Run in $REGION..."

# Ensure the required APIs are enabled
echo "Enabling required GCP APIs..."
gcloud services enable run.googleapis.com \
  artifactregistry.googleapis.com \
  cloudbuild.googleapis.com \
  --project $PROJECT_ID

if [ -n "$IMAGE" ]; then
  echo "Image deploy: Turso migrations skipped (the image's schema is already applied)."
else
  echo "Applying Turso schema migrations..."
  node migrate-turso.mjs
fi

if [ -n "$IMAGE" ]; then
  echo "Deploying image $IMAGE to Cloud Run..."
else
  echo "Deploying source to Cloud Run..."
fi
gcloud run deploy "$SERVICE_NAME" "${FLAGS[@]}" "${SOURCE_FLAGS[@]}" --set-env-vars="$ENV_ARG"

# gcloud only WARNS when it cannot make a service public, then exits 0 — the
# app would answer 403 to everyone behind a "Deployment complete".
if ! gcloud run services get-iam-policy "$SERVICE_NAME" --project "$PROJECT_ID" --region "$REGION" --format='value(bindings.members)' | grep -q allUsers; then
  echo "ABBRUCH: $SERVICE_NAME in $REGION ist nicht öffentlich (allUsers fehlt). Nachholen: gcloud run services add-iam-policy-binding $SERVICE_NAME --project $PROJECT_ID --region $REGION --member=allUsers --role=roles/run.invoker" >&2
  exit 1
fi

echo "Deployment complete ($REGION, $SERVICE_URL). Billed per request: its CPU stops after each response, so after() work does not finish here — the rented server runs the app (docs/flat-rate-server.md)."

# ── The rented server follows ───────────────────────────────────────────────
# Since 2026-11-26 the server runs the clock and Cloud Run is the way back; both
# write one database (docs/flat-rate-server.md). So the same worktree goes there
# right after: code on one side and a newer schema on the other is the failure
# this prevents. The preflight above counts for it (VPS_CHAINED); this run's own
# PUBLIC_ORIGIN is Cloud Run's and never reaches it, nor does
# a one-step mode left in the shell (a stray ROLLBACK=1 would put the old image
# back). An image deploy is skipped: the server builds from the worktree, which
# need not be that image.
if [ "$SKIP_SERVER" != "1" ] && [ "$REGION" = "europe-west3" ] && [ -z "$IMAGE" ]; then
  echo "Deploying the same worktree to the rented server (SKIP_VPS=1 skips)..."
  env -u PUBLIC_ORIGIN -u DRY_RUN -u ROLLBACK -u VPS_PROBE -u VPS_BOOTSTRAP -u VPS_CLOCK VPS_CHAINED=1 bash ./deploy-vps.sh || { echo "ABBRUCH nach dem Cloud-Run-Deploy: srs-saas ist live, der gemietete Server nicht — beheben, dann: bash deploy-vps.sh" >&2; exit 1; }
else
  echo "HINWEIS: der gemietete Server nicht mitdeployt — er läuft auf dem älteren Stand, bis: bash deploy-vps.sh"
fi
