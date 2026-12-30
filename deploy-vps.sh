#!/bin/bash
set -e

# Always run from the repo root this script lives in (deploy-gcp.sh does the same):
# .env, migrate-turso.mjs, deploy-gcp.sh's allowlist and the source are relative to it.
cd "$(dirname "$0")" || exit 1

# ── What this is ────────────────────────────────────────────────────────────
# The deploy onto your own server (SETUP.md, docs/flat-rate-server.md): one rented
# Linux box that runs the app, its database, its files and its clock.
#
# The image is built ON the server, from the worktree as it stands — committed or not.
# Your computer only needs bash, Node, git, ssh, tar and perl.
#
# Where it goes: VPS_HOST and PUBLIC_ORIGIN have no default, and without them nothing
# runs. Write them once into .env.server beside this script (git ignores it), or put
# them on the command line, which wins:
#
#   VPS_HOST=<address>            the server's IP address
#   PUBLIC_ORIGIN=https://<name>  the address people use: NEXTAUTH_URL and Caddy's site.
#                                 Without a domain of your own: https://<the IP with
#                                 dashes>.sslip.io (203.0.113.7 → 203-0-113-7.sslip.io)
#   VPS_USER=<login>              default root
#   VPS_KEY=<private key file>    default ~/.ssh/srs_server_ed25519
#   DRY_RUN=1                     print target and env names (never a value), then stop
#   VPS_CHAINED=1                 skip typecheck and tests: only when both just passed on
#                                 exactly this worktree
#
# These names do NOT work in .env: it is read later, and a line there that reuses one of
# them aborts the run.
#
# One-step modes — each does only that step and skips preflight and deploy:
#   VPS_BOOTSTRAP=1               run scripts/vps-bootstrap.sh on the server (once)
#   VPS_DB=first                  a new server: create its database, start it, and write its
#                                 address and token into .env (once; harmless again)
#   VPS_DB=check                  prove the database answers and refuses strangers
#   VPS_CLOCK=on|off              start or stop the server's clock (scripts/vps-crontab)
#   ROLLBACK=1                    put the previous image back
#   VPS_PROBE=1                   ask TraiNex from the server: the scraper's first
#                                 request, three times, status and cf-mitigated
#   VPS_DB=setup|move             only for someone who already runs this app on Turso: setup
#                                 starts an empty database beside it, move copies Turso into
#                                 it, points .env at it and restarts the app there
#
# A new server, in this order: VPS_BOOTSTRAP=1, VPS_DB=first, a plain ./deploy-vps.sh,
# VPS_CLOCK=on.
#
# Knobs and settings are fixed (readonly) BEFORE .env is sourced: a .env line reusing one
# of these names aborts the run.

# A knob's value: the command line's (also an empty one), else .env.server's, else the default.
knob() {
  local line=""
  if [ -n "${!1+x}" ]; then printf '%s' "${!1}"; return; fi
  if [ -f ./.env.server ]; then
    line="$(sed -n "s/^$1=//p" ./.env.server | head -n 1 | tr -d '\r' | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/")"
  fi
  printf '%s' "${line:-$2}"
}
HOST="$(knob VPS_HOST "")"
LOGIN="$(knob VPS_USER root)"
LOGIN="${LOGIN:-root}"
KEY="$(knob VPS_KEY "$HOME/.ssh/srs_server_ed25519")"
KEY="${KEY/#\~/$HOME}"
TARGET_ORIGIN="$(knob PUBLIC_ORIGIN "")"
DRY="${DRY_RUN:-}"
CHAINED="${VPS_CHAINED:-}"
PROBE="${VPS_PROBE:-}"
BOOTSTRAP="${VPS_BOOTSTRAP:-}"
CLOCK="${VPS_CLOCK:-}"
BACK="${ROLLBACK:-}"
DBMODE="${VPS_DB:-}"
APP_DIR="/opt/srs"

if [ -z "$HOST" ]; then
  echo "ABBRUCH: VPS_HOST ist leer — es wird nichts deployt. Die Adresse deines Servers gehört in .env.server (Vorlage: .env.server.example), nicht in .env." >&2
  exit 1
fi
case "$HOST" in
  *[!A-Za-z0-9.:-]*) echo "ABBRUCH: ungültiger VPS_HOST — es wird nichts deployt." >&2; exit 1 ;;
esac
case "$LOGIN" in
  ''|*[!a-z0-9_-]*) echo "ABBRUCH: ungültiger VPS_USER — es wird nichts deployt." >&2; exit 1 ;;
esac
case "$CLOCK" in
  ''|on|off) ;;
  *) echo "ABBRUCH: VPS_CLOCK ist weder on noch off." >&2; exit 1 ;;
esac
case "$DBMODE" in
  ''|first|setup|check|move) ;;
  *) echo "ABBRUCH: VPS_DB ist weder first noch check noch setup noch move." >&2; exit 1 ;;
esac
ONE_STEP="${PROBE}${BOOTSTRAP}${CLOCK}${BACK}${DBMODE}"
if [ -z "$ONE_STEP" ] || [ -n "$DBMODE" ]; then
  # Only a deploy and the database (its name is db.<the address's host>) need the public address.
  case "$TARGET_ORIGIN" in
    https://*) ;;
    *) echo "ABBRUCH: PUBLIC_ORIGIN muss mit https:// beginnen — es wird nichts deployt. Sie gehört in .env.server (Vorlage: .env.server.example), nicht in .env." >&2; exit 1 ;;
  esac
  case "${TARGET_ORIGIN#https://}" in
    ''|*[!A-Za-z0-9.-]*) echo "ABBRUCH: PUBLIC_ORIGIN ist kein reiner Hostname (https://name, ohne Pfad und Port) — es wird nichts deployt." >&2; exit 1 ;;
  esac
fi
DOMAIN="${TARGET_ORIGIN#https://}"
# The database on the server: its public name (your computer) and its name inside
# the compose network (the app next to it). .env names it by the public one.
DB_PUBLIC_URL="https://db.$DOMAIN"
DB_INTERNAL_URL="http://db:8080"
readonly HOST LOGIN KEY TARGET_ORIGIN DRY CHAINED PROBE BOOTSTRAP CLOCK BACK DBMODE APP_DIR ONE_STEP DOMAIN DB_PUBLIC_URL DB_INTERNAL_URL

# One SSH connection is reused for a minute, so the many short steps below do not
# each pay a handshake. BatchMode: a missing key fails at once instead of asking.
SSH_OPTS=(-i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new
  -o ConnectTimeout=15 -o ServerAliveInterval=30 -o ServerAliveCountMax=6
  -o ControlMaster=auto -o "ControlPath=$HOME/.ssh/srs-vps-%C" -o ControlPersist=60)
remote() { ssh "${SSH_OPTS[@]}" "$LOGIN@$HOST" "$@"; }
# Compose on the server, always with the same two files.
COMPOSE="docker compose -f $APP_DIR/compose.yml --env-file $APP_DIR/compose.env"
# The database's profile is on only when its public key is a real PEM public key: the
# database never starts without one, so it never starts open (scripts/vps-compose.yml › db).
# A remote shell runs this first and then says \$COMPOSE \$DBP …
DB_PROFILE="DBP=''; if [ -f $APP_DIR/db/jwt.pub ] && grep -q '^-----BEGIN PUBLIC KEY-----\$' $APP_DIR/db/jwt.pub; then DBP='--profile db'; fi"
# What Docker can start at all is missing: the server was never set up.
NOT_SET_UP="ABBRUCH: $HOST ist nicht eingerichtet (kein $APP_DIR oder kein Docker Compose) — zuerst: VPS_BOOTSTRAP=1 ./deploy-vps.sh"
readonly COMPOSE DB_PROFILE NOT_SET_UP

# Whether a database address is the server's own (its public name, as .env holds it).
db_is_server() {
  case "$1" in
    "$DB_PUBLIC_URL"|"$DB_PUBLIC_URL/") return 0 ;;
    *) return 1 ;;
  esac
}

# The files the server's clock, its database jobs and Compose read; every deploy sends them again.
ship_server_files() {
  remote "cat > $APP_DIR/compose.yml" < scripts/vps-compose.yml
  remote "cat > $APP_DIR/Caddyfile" < scripts/vps-Caddyfile
  remote "cat > $APP_DIR/vps-cron.sh && chmod 755 $APP_DIR/vps-cron.sh" < scripts/vps-cron.sh
  remote "cat > $APP_DIR/vps-db.sh && chmod 755 $APP_DIR/vps-db.sh" < scripts/vps-db.sh
  remote "cat > $APP_DIR/vps-db.mjs && chmod 644 $APP_DIR/vps-db.mjs" < scripts/vps-db.mjs
  remote 'S=""; [ "$(id -u)" -eq 0 ] || S=sudo; $S tee /etc/cron.d/srs >/dev/null && $S chmod 644 /etc/cron.d/srs' < scripts/vps-crontab
  remote 'S=""; [ "$(id -u)" -eq 0 ] || S=sudo; $S tee /etc/cron.d/srs-db >/dev/null && $S chmod 644 /etc/cron.d/srs-db' < scripts/vps-db-crontab
  printf 'SRS_DOMAIN=%s\n' "$DOMAIN" | remote "cat > $APP_DIR/compose.env"
  # The uploaded files (scripts/vps-compose.yml › STORAGE_DIR). The app runs as uid 1001 (Dockerfile › nextjs):
  # a folder Docker creates by itself would belong to root, and every upload would fail.
  remote 'S=""; [ "$(id -u)" -eq 0 ] || S=sudo; $S install -d -o 1001 -g 1001 -m 0750 /opt/srs/files'
}

# From outside, through Caddy: the database's public name answers /health (no token needed for that one).
# Returns 1 when it does not; the caller decides whether that stops it.
db_public_health() {
  local code=""
  for attempt in 1 2 3 4 5 6; do
    code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$DB_PUBLIC_URL/health" 2>/dev/null || true)"
    if [ "$code" = "200" ]; then break; fi
    sleep 10
  done
  if [ "$code" = "200" ]; then
    echo "Von außen erreichbar: $DB_PUBLIC_URL"
  else
    echo "HINWEIS: $DB_PUBLIC_URL antwortet von außen nicht mit 200 (${code:-keine Antwort}) — zeigt db.$DOMAIN auf $HOST, hat Caddy das Zertifikat?"
    return 1
  fi
}

# ── One-step modes ──────────────────────────────────────────────────────────
if [ -n "$PROBE" ]; then
  # The scraper's own address and browser name, read from its source so the probe
  # cannot drift from what the app sends (src/lib/uni/trainex.ts).
  PORTAL="$(sed -n 's/^export const TRAINEX_BASE = "\(.*\)";$/\1/p' src/lib/uni/trainex.ts | head -n 1)"
  AGENT="$(sed -n 's/^ *"User-Agent": "\(.*\)",$/\1/p' src/lib/uni/trainex.ts | head -n 1)"
  case "$PORTAL" in
    https://*) ;;
    *) echo "ABBRUCH: TRAINEX_BASE nicht in src/lib/uni/trainex.ts gefunden." >&2; exit 1 ;;
  esac
  case "$PORTAL$AGENT" in
    *"'"*) echo "ABBRUCH: Adresse oder Browsername enthalten ein Hochkomma." >&2; exit 1 ;;
  esac
  if [ -z "$AGENT" ]; then
    echo "ABBRUCH: User-Agent nicht in src/lib/uni/trainex.ts gefunden." >&2
    exit 1
  fi
  echo "TraiNex von $HOST aus (200 = Loginseite, 403 mit cf-mitigated = abgewiesen):"
  PASSED=0
  for attempt in 1 2 3; do
    HEAD="$(remote "curl -sS -o /dev/null -D - --max-time 30 -A '$AGENT' -H 'Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' -H 'Accept-Language: de-DE,de;q=0.9,en;q=0.6' '$PORTAL/navigation/student_layout.cfm'" 2>&1 || true)"
    STATUS="$(printf '%s\n' "$HEAD" | sed -n '1s/^HTTP[^ ]* \([0-9][0-9][0-9]\).*/\1/p')"
    MITIGATED="$(printf '%s\n' "$HEAD" | tr -d '\r' | sed -n 's/^[Cc][Ff]-[Mm]itigated: *//p' | head -n 1)"
    echo "  Versuch $attempt: ${STATUS:-keine Antwort}${MITIGATED:+ (cf-mitigated: $MITIGATED)}"
    if [ "$STATUS" = "200" ] && [ -z "$MITIGATED" ]; then PASSED=$((PASSED + 1)); fi
  done
  if [ "$PASSED" = "3" ]; then
    echo "TraiNex lässt diesen Server durch (3 von 3)."
    exit 0
  fi
  echo "TraiNex weist diesen Server ab ($PASSED von 3) — der Uni-Bereich bekommt von hier keine Daten (docs/flat-rate-server.md)." >&2
  exit 1
fi

if [ -n "$BOOTSTRAP" ]; then
  echo "Einmalige Einrichtung von $HOST ..."
  # Copied first, then run: a script read from stdin loses its rest to the first
  # command inside it that reads stdin too.
  remote 'cat > "$HOME/srs-bootstrap.sh"' < scripts/vps-bootstrap.sh
  remote 'bash "$HOME/srs-bootstrap.sh" </dev/null; code=$?; rm -f "$HOME/srs-bootstrap.sh"; exit $code'
  exit 0
fi

if [ -n "$CLOCK" ]; then
  if [ "$CLOCK" = "on" ]; then
    remote "touch $APP_DIR/clock-on"
    echo "Die Uhr des Servers läuft (scripts/vps-crontab): Nachtarbeit und Erinnerungen starten jetzt von selbst."
  else
    remote "rm -f $APP_DIR/clock-on"
    echo "Die Uhr des Servers steht: nichts startet mehr von selbst, bis VPS_CLOCK=on."
  fi
  exit 0
fi

if [ -n "$BACK" ]; then
  echo "Vorheriges Image zurück auf $HOST ..."
  remote "set -e
docker image inspect srs-app:prev >/dev/null 2>&1 || { echo 'ABBRUCH: kein vorheriges Image (srs-app:prev) auf dem Server.' >&2; exit 1; }
docker tag srs-app:live srs-app:undone
docker tag srs-app:prev srs-app:live
docker tag srs-app:undone srs-app:prev
docker rmi srs-app:undone >/dev/null
$COMPOSE up -d app </dev/null"
  echo "Zurückgestellt. Noch einmal ROLLBACK=1 stellt den neueren Stand wieder her. Das Datenbankschema bleibt, wie es ist."
  exit 0
fi

if [ "$DBMODE" = "first" ]; then
  # A new server without Turso: the database starts here, empty, before the app's first
  # build. Harmless again: a key, a token or data that exist are kept, so a run that
  # stopped half-way is simply repeated, and a lost .env gets address and token back.
  if [ ! -f ./.env ]; then
    echo "ABBRUCH: .env fehlt — zuerst: cp .env.example .env und ausfüllen (SETUP.md)." >&2
    exit 1
  fi
  set -a
  source ./.env
  set +a
  if [ -n "${TURSO_DATABASE_URL:-}" ] && ! db_is_server "$TURSO_DATABASE_URL"; then
    echo "ABBRUCH: .env nennt schon eine andere Datenbank (TURSO_DATABASE_URL) — es wird nichts angelegt. Für eine neue Datenbank müssen TURSO_DATABASE_URL und TURSO_AUTH_TOKEN leer sein." >&2
    exit 1
  fi
  echo "Neue Datenbank auf $HOST ($DB_PUBLIC_URL) ..."
  if ! remote "test -d $APP_DIR && docker compose version >/dev/null 2>&1 || exit 10"; then
    echo "$NOT_SET_UP" >&2
    exit 1
  fi
  ship_server_files
  # Compose reads the app's env file even when it starts only the database.
  remote "umask 077; test -e $APP_DIR/app.env || : > $APP_DIR/app.env"
  remote "$APP_DIR/vps-db.sh keys"
  # --no-deps: Caddy depends on the app, whose image does not exist yet.
  remote "set -e
$DB_PROFILE
if [ -z \"\$DBP\" ]; then echo 'ABBRUCH: $APP_DIR/db/jwt.pub ist kein öffentlicher Schlüssel — die Datenbank startet nicht.' >&2; exit 1; fi
$COMPOSE \$DBP up -d --no-deps db caddy </dev/null
$COMPOSE exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile </dev/null >/dev/null 2>&1 || true"
  echo "Prüfen ..."
  if ! remote "$APP_DIR/vps-db.sh check"; then
    echo "ABBRUCH: die Prüfung schlägt fehl (oben). Die Datenbank wird gestoppt; .env ist unverändert." >&2
    remote "$DB_PROFILE; $COMPOSE \$DBP stop db </dev/null" || true
    exit 1
  fi
  # The deploy creates the tables from this computer, through this address: without it the next step fails.
  if ! db_public_health; then
    echo "ABBRUCH: ohne diese Adresse kann der Deploy keine Tabellen anlegen. .env ist unverändert; nach der Ursache einfach noch einmal: VPS_DB=first ./deploy-vps.sh" >&2
    exit 1
  fi
  DB_TOKEN="$(remote "cat $APP_DIR/db/token")"
  case "$DB_TOKEN" in
    *[!A-Za-z0-9._-]*|'') echo "ABBRUCH: das Token des Servers hat nicht die Form eines JWT." >&2; exit 1 ;;
  esac
  COPY_TO_URL="$DB_PUBLIC_URL" COPY_TO_TOKEN="$DB_TOKEN" node scripts/vps-db-copy.mjs --env-only .env
  unset DB_TOKEN
  remote "touch $APP_DIR/db/live"
  echo "Bereit: die Datenbank läuft, .env nennt sie. Weiter mit: ./deploy-vps.sh"
  exit 0
fi

if [ "$DBMODE" = "setup" ]; then
  # Once, and harmless again: an existing key, token or data folder is kept. The app is
  # not touched — it stays on Turso until VPS_DB=move.
  echo "Datenbank auf $HOST einrichten (leer; die App bleibt auf Turso) ..."
  if ! remote "test -d $APP_DIR && docker compose version >/dev/null 2>&1 && docker image inspect srs-app:live >/dev/null 2>&1"; then
    echo "ABBRUCH: $HOST ist nicht eingerichtet (kein $APP_DIR, kein Docker Compose oder noch kein App-Image) — zuerst ein normaler Deploy." >&2
    exit 1
  fi
  ship_server_files
  remote "$APP_DIR/vps-db.sh keys"
  remote "set -e
$DB_PROFILE
if [ -z \"\$DBP\" ]; then echo 'ABBRUCH: $APP_DIR/db/jwt.pub ist kein öffentlicher Schlüssel — die Datenbank startet nicht.' >&2; exit 1; fi
$COMPOSE \$DBP up -d db </dev/null
$COMPOSE exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile </dev/null >/dev/null 2>&1 || true"
  echo "Prüfen ..."
  if ! remote "$APP_DIR/vps-db.sh check"; then
    echo "ABBRUCH: die Prüfung schlägt fehl (oben). Die Datenbank wird gestoppt; die App läuft unverändert auf Turso." >&2
    remote "$DB_PROFILE; $COMPOSE \$DBP stop db </dev/null" || true
    exit 1
  fi
  db_public_health || true
  echo "Bereit. Der Umzug, wenn du willst (die App steht dabei ein paar Minuten): VPS_DB=move ./deploy-vps.sh"
  exit 0
fi

if [ "$DBMODE" = "check" ]; then
  # Read-only: proves the database answers, refuses a request without its token and one
  # signed with another key, takes its own token, and dumps completely.
  remote "$APP_DIR/vps-db.sh check"
  db_public_health || true
  exit 0
fi

# ── Preflight ───────────────────────────────────────────────────────────────
# Two offline gates: a broken tree would otherwise only show as a failed build on the
# server a quarter of an hour later.
if [ -n "$DRY" ]; then
  echo "Preflight übersprungen (Probelauf)."
elif [ "$CHAINED" = "1" ]; then
  echo "Preflight übersprungen (VPS_CHAINED=1: lief gerade auf diesem Arbeitsverzeichnis)."
elif [ "$DBMODE" = "move" ]; then
  echo "Preflight übersprungen (der Umzug baut nichts: das laufende Image bekommt nur die neue Datenbank)."
else
  echo "Preflight: Typecheck und Testsuite ..."
  if ! npm run typecheck; then
    echo "ABBRUCH: Der Typecheck schlägt fehl — es wird nichts deployt." >&2
    exit 1
  fi
  if ! npm test; then
    echo "ABBRUCH: Die Testsuite schlägt fehl — es wird nichts deployt." >&2
    exit 1
  fi
  echo "Preflight OK."
fi

# Warnings only, never an abort (deploy-gcp.sh): this worktree is regularly the
# only place a given state exists.
if [ -n "$(git status --porcelain 2>/dev/null)" ]; then
  echo "WARNUNG: nicht committete Änderungen im Arbeitsverzeichnis — dieser Stand liegt nur hier."
fi
UNPUSHED=$(git rev-list --count origin/main..HEAD 2>/dev/null || echo 0)
if [ "${UNPUSHED:-0}" != "0" ]; then
  echo "WARNUNG: $UNPUSHED Commit(s) sind nicht auf origin/main — sie existieren nur auf diesem Rechner."
fi

# ── The move (VPS_DB=move) ──────────────────────────────────────────────────
# Turso → the server's database, once. Every step before the copy only reads; a copy
# that fails restarts the app on Turso with .env unchanged. After it, .env names the
# server's database and the rest of this run writes the app's env file from it and
# restarts the app — no build (docs/flat-rate-server.md › "The database").
if [ "$DBMODE" = "move" ]; then
  if [ ! -f ./.env ]; then
    echo "ABBRUCH: .env fehlt — es wird nichts umgezogen." >&2
    exit 1
  fi
  set -a
  source ./.env
  set +a
  if db_is_server "${TURSO_DATABASE_URL:-}"; then
    echo "ABBRUCH: .env nennt schon die Datenbank des Servers ($DB_PUBLIC_URL) — der Umzug ist gemacht." >&2
    exit 1
  fi
  if [ -z "${TURSO_DATABASE_URL:-}" ] || [ -z "${TURSO_AUTH_TOKEN:-}" ]; then
    echo "ABBRUCH: TURSO_DATABASE_URL oder TURSO_AUTH_TOKEN ist leer — es gibt nichts umzuziehen." >&2
    exit 1
  fi
  DB_STATE=0
  remote "test -f $APP_DIR/db/jwt.pub && test -s $APP_DIR/db/token || exit 20; test ! -f $APP_DIR/db/live || exit 21" || DB_STATE=$?
  case "$DB_STATE" in
    0) ;;
    20) echo "ABBRUCH: auf $HOST ist noch keine Datenbank eingerichtet — zuerst: VPS_DB=setup ./deploy-vps.sh" >&2; exit 1 ;;
    21) echo "ABBRUCH: die Datenbank auf $HOST hält schon die Daten (db/live) — ein zweiter Umzug würde sie überschreiben." >&2; exit 1 ;;
    *) echo "ABBRUCH: $HOST antwortet nicht ($DB_STATE)." >&2; exit 1 ;;
  esac
  if ! remote "$APP_DIR/vps-db.sh check"; then
    echo "ABBRUCH: die Datenbank auf dem Server besteht ihre Prüfung nicht (oben) — nichts angehalten, nichts kopiert." >&2
    exit 1
  fi
  echo "Zuerst eine Sicherung von Turso auf diesen Computer (npm run backup) ..."
  if ! npm run backup; then
    echo "ABBRUCH: die Sicherung schlägt fehl — nichts angehalten, nichts kopiert." >&2
    exit 1
  fi
  DB_TOKEN="$(remote "cat $APP_DIR/db/token")"
  case "$DB_TOKEN" in
    *[!A-Za-z0-9._-]*|'') echo "ABBRUCH: das Token des Servers hat nicht die Form eines JWT." >&2; exit 1 ;;
  esac
  echo "Die App auf dem Server hält an (die Kopie braucht einen ruhenden Bestand) ..."
  remote "$COMPOSE stop app </dev/null"
  if ! COPY_FROM_URL="$TURSO_DATABASE_URL" COPY_FROM_TOKEN="$TURSO_AUTH_TOKEN" COPY_TO_URL="$DB_PUBLIC_URL" COPY_TO_TOKEN="$DB_TOKEN" \
      node scripts/vps-db-copy.mjs --switch-env .env; then
    echo "ABBRUCH: die Kopie ist nicht vollständig (oben). Die App startet wieder auf Turso; .env ist unverändert. Ein zweiter Versuch fängt die Kopie von vorn an." >&2
    remote "$COMPOSE start app </dev/null" || true
    exit 1
  fi
  unset DB_TOKEN
  if ! remote "touch $APP_DIR/db/live"; then
    echo "ABBRUCH: Kopie und .env sind fertig, nur die Markierung fehlt — die App auf dem Server steht. Zu Ende bringen: ssh -i $KEY $LOGIN@$HOST touch $APP_DIR/db/live — dann ./deploy-vps.sh" >&2
    exit 1
  fi
  echo "Kopiert und geprüft; .env nennt jetzt die Datenbank des Servers."
fi

# ── Environment ─────────────────────────────────────────────────────────────
if [ ! -f ./.env ]; then
  echo "ABBRUCH: .env fehlt — es wird nichts deployt." >&2
  exit 1
fi
set -a
source ./.env
set +a
if [ -z "${TURSO_DATABASE_URL:-}" ]; then
  # Without it the app would keep its data in a file inside the container, gone with the next deploy.
  echo "ABBRUCH: TURSO_DATABASE_URL ist leer — zuerst die Datenbank anlegen: VPS_DB=first ./deploy-vps.sh" >&2
  exit 1
fi
for required in TURSO_AUTH_TOKEN NEXTAUTH_SECRET GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET ADMIN_EMAILS CONCEPT_TEAM_SECRET; do
  if [ -z "${!required}" ]; then
    echo "ABBRUCH: $required ist leer — es wird nichts deployt (.env.example sagt, was hineingehört)." >&2
    exit 1
  fi
done
if [ -z "${GEMINI_SUBSCRIPTION_EMAILS:-}" ] && [ -z "${GEMINI_API_KEY:-}" ]; then
  echo "ABBRUCH: GEMINI_SUBSCRIPTION_EMAILS und GEMINI_API_KEY sind beide leer — ohne eines von beiden kann die App nichts lesen und nichts bewerten." >&2
  exit 1
fi

# The allowlist is deploy-gcp.sh's, read from that file: the one list of what the app
# gets. A variable that is deliberately absent there — ALLOW_LOCAL_FILE_URLS,
# GEMINI_CLI_LOCAL_LOGIN, CONCEPT_TEAM_FAKE_FILE — stays absent here.
ENV_NAMES="$(sed -n 's/^ENV_NAMES="\(.*\)"$/\1/p' deploy-gcp.sh | head -n 1)"
if [ -z "$ENV_NAMES" ]; then
  echo "ABBRUCH: ENV_NAMES nicht in deploy-gcp.sh gefunden — es wird nichts deployt." >&2
  exit 1
fi

# The same computed values as deploy-gcp.sh. META_MODEL_API_KEY keeps its
# "b64:" form although no delimiter needs it here: the app decodes the prefix
# either way (src/lib/llm/muse-api.ts › museApiKey), and one form is one less
# difference between the two targets.
META_KEY_FOR_TARGET="${META_MODEL_API_KEY:+b64:$(printf '%s' "$META_MODEL_API_KEY" | base64 | tr -d '\n')}"
# The app next to the database reaches it inside the compose network: no TLS, no
# round trip through Caddy. Your computer keeps the public name from .env.
if db_is_server "${TURSO_DATABASE_URL:-}"; then
  DB_ON_SERVER=1
  DB_URL_FOR_TARGET="$DB_INTERNAL_URL"
else
  DB_ON_SERVER=0
  DB_URL_FOR_TARGET="${TURSO_DATABASE_URL:-}"
fi

# /opt/srs/app.env: one NAME=value line each, taken literally by Compose
# (scripts/vps-compose.yml › "format: raw"). A line break inside a value would
# end it early and turn its rest into a second line — refuse instead.
NL=$'\n'
CR=$'\r'
ENV_BODY=""
ENV_COUNT=0
ENV_REPORT=""
add_env() {
  case "$2" in
    *"$NL"*|*"$CR"*) echo "ABBRUCH: $1 enthält einen Zeilenumbruch — es wird nichts deployt." >&2; exit 1 ;;
  esac
  ENV_BODY="${ENV_BODY}$1=$2${NL}"
  ENV_COUNT=$((ENV_COUNT + 1))
  if [ -n "$2" ]; then ENV_REPORT="${ENV_REPORT}  $1=<set>${NL}"; else ENV_REPORT="${ENV_REPORT}  $1=<empty>${NL}"; fi
}
for name in $ENV_NAMES; do
  case "$name" in
    NEXTAUTH_URL) value="$TARGET_ORIGIN" ;;
    TURSO_DATABASE_URL) value="$DB_URL_FOR_TARGET" ;;
    META_MODEL_API_KEY) value="$META_KEY_FOR_TARGET" ;;
    *) value="${!name}" ;;
  esac
  add_env "$name" "$value"
done
# One name Cloud Run never gets. There, dictation signs in as the service's own
# account; a rented box has none, so the route signs in as the storage service
# account when this names its project (src/app/api/transcribe/route.ts ›
# speechSignIn). The project is the one in that account's address.
SA_HOME="${GOOGLE_SERVICE_ACCOUNT_EMAIL#*@}"
case "$SA_HOME" in
  ?*.iam.gserviceaccount.com) add_env SPEECH_PROJECT_ID "${SA_HOME%.iam.gserviceaccount.com}" ;;
  *) add_env SPEECH_PROJECT_ID "" ;;
esac

if [ -n "$DRY" ]; then
  echo "── Probelauf: es wird nichts migriert, übertragen oder gestartet ──"
  echo "Target:  $LOGIN@$HOST ($APP_DIR)"
  echo "Build:   Dockerfile, auf dem Server, aus diesem Arbeitsverzeichnis (preflight + node migrate-turso.mjs)"
  echo "NEXTAUTH_URL=$TARGET_ORIGIN"
  if [ "$DB_ON_SERVER" = "1" ]; then
    echo "Datenbank: auf dem Server ($DB_PUBLIC_URL; die App dort: TURSO_DATABASE_URL=$DB_INTERNAL_URL)"
  else
    echo "Datenbank: nicht auf dem Server (TURSO_DATABASE_URL aus .env, unverändert)"
  fi
  echo "Env allowlist ($ENV_COUNT names):"
  printf '%s' "$ENV_REPORT"
  echo "Env file sha256: $(printf '%s' "$ENV_BODY" | shasum -a 256 | cut -d' ' -f1)"
  exit 0
fi

# ── Deploy ──────────────────────────────────────────────────────────────────
echo "Deploying to $LOGIN@$HOST ($TARGET_ORIGIN) ..."
# 0 = set up, data on Turso; 11 = set up, data on the server (db/live, VPS_DB=move).
# Either way .env has to say the same: a deploy must never put the app back on data
# it left, or on an empty database before the move.
SERVER_STATE=0
remote "test -d $APP_DIR && docker compose version >/dev/null 2>&1 || exit 10; test ! -f $APP_DIR/db/live || exit 11" || SERVER_STATE=$?
case "$SERVER_STATE" in
  0) if [ "$DB_ON_SERVER" = "1" ]; then
       echo "ABBRUCH: .env nennt die Datenbank des Servers, aber sie ist dort noch nicht fertig (kein db/live) — ein neuer Server: VPS_DB=first ./deploy-vps.sh; ein Umzug von Turso: VPS_DB=move ./deploy-vps.sh" >&2
       exit 1
     fi ;;
  11) if [ "$DB_ON_SERVER" != "1" ]; then
       echo "ABBRUCH: die Daten liegen auf dem Server, aber .env nennt eine andere Datenbank — dieser Deploy setzte die App auf den alten Stand zurück. .env: TURSO_DATABASE_URL=$DB_PUBLIC_URL (docs/flat-rate-server.md › \"The database\")." >&2
       exit 1
     fi ;;
  *) echo "$NOT_SET_UP" >&2
     exit 1 ;;
esac

if [ "$DBMODE" = "move" ]; then
  # The move: no build, no migration (the copy carried _srs_migrations). The running
  # image gets the env file that names the server's database, and a fresh container.
  echo "Server-Dateien und Env-Datei ..."
  ship_server_files
  printf '%s' "$ENV_BODY" | remote "umask 077; cat > $APP_DIR/app.env.new && mv -f $APP_DIR/app.env.new $APP_DIR/app.env"
  remote "set -e
$DB_PROFILE
$COMPOSE \$DBP up -d --force-recreate app </dev/null
ok=''
for i in \$(seq 1 60); do
  if $COMPOSE exec -T app curl -fsS -o /dev/null http://127.0.0.1:3000/manifest.json </dev/null 2>/dev/null; then ok=1; break; fi
  sleep 2
done
if [ -z \"\$ok\" ]; then
  echo 'ABBRUCH: die App antwortet auf der neuen Datenbank nicht — ihre letzten Zeilen:' >&2
  $COMPOSE logs --tail 40 app </dev/null >&2 || true
  echo 'Die Daten sind umgezogen und .env nennt den Server: nach der Ursache ist ./deploy-vps.sh der nächste Schritt.' >&2
  exit 1
fi"
  echo "Umgezogen: die App auf $HOST liest und schreibt jetzt die Datenbank des Servers."
  echo "Was jetzt noch in Turso schreibt, geht verloren: ab hier läuft nur noch dieser Server."
  exit 0
fi

echo "Tabellen anlegen oder aktualisieren (migrate-turso.mjs) ..."
node migrate-turso.mjs

# The worktree as it stands: tracked files plus new ones git does not ignore.
# .env is ignored and never travels this way; .claude/ holds other worktrees.
# --no-xattrs: macOS stamps every file with com.apple.provenance, and the server's
# tar answers each one with a warning line (1,539 of them on the first deploy).
echo "Quelltext auf den Server ..."
if ! git rev-parse --git-dir >/dev/null 2>&1; then
  echo "ABBRUCH: das hier ist kein git-Checkout (ein ZIP-Download?) — die Dateiliste kommt aus git. Bitte mit git clone holen." >&2
  exit 1
fi
git ls-files -z -co --exclude-standard -- . ':(exclude).claude' \
  | perl -0 -ne 'chomp; print "$_\0" if -f $_ || -l $_' \
  | COPYFILE_DISABLE=1 tar --no-xattrs --null -T - -czf - \
  | remote "set -e; rm -rf $APP_DIR/src.new; mkdir -p $APP_DIR/src.new; tar -xzf - -C $APP_DIR/src.new; rm -rf $APP_DIR/src; mv $APP_DIR/src.new $APP_DIR/src"

echo "Server-Dateien ..."
ship_server_files
# The secrets travel on SSH's stdin and land in a file only its owner can read.
printf '%s' "$ENV_BODY" | remote "umask 077; cat > $APP_DIR/app.env.new && mv -f $APP_DIR/app.env.new $APP_DIR/app.env"

# Build, then switch. The old container serves until the new image exists; the
# switch itself is a few seconds. Unlike a Cloud Run revision, it cuts a request
# that is streaming at that moment. A team run whose writer is killed that way
# heals at the next slice (src/lib/concepts/concept-team-stranded.ts › healStranded).
echo "Image bauen und umschalten (der erste Bau dauert am längsten) ..."
remote "set -e
cd $APP_DIR
docker build -t srs-app:new src </dev/null
if docker image inspect srs-app:live >/dev/null 2>&1; then docker tag srs-app:live srs-app:prev; fi
docker tag srs-app:new srs-app:live
docker rmi srs-app:new >/dev/null
$DB_PROFILE
$COMPOSE \$DBP up -d --remove-orphans </dev/null
ok=''
for i in \$(seq 1 60); do
  if $COMPOSE exec -T app curl -fsS -o /dev/null http://127.0.0.1:3000/manifest.json </dev/null 2>/dev/null; then ok=1; break; fi
  sleep 2
done
if [ -z \"\$ok\" ]; then
  echo 'ABBRUCH: der neue Container antwortet nicht — seine letzten Zeilen:' >&2
  $COMPOSE logs --tail 40 app </dev/null >&2 || true
  echo 'Zurück zum vorherigen Stand: ROLLBACK=1 ./deploy-vps.sh' >&2
  exit 1
fi
$COMPOSE exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile </dev/null >/dev/null 2>&1 || true
docker image prune -f >/dev/null
docker builder prune -f --filter until=168h >/dev/null"

# From outside, through Caddy. The first certificate takes a moment, and a name
# that does not point at the box yet never answers — a note, not an abort: the
# container itself answered above.
PUBLIC_CODE=""
for attempt in 1 2 3 4 5 6; do
  PUBLIC_CODE="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 "$TARGET_ORIGIN/manifest.json" 2>/dev/null || true)"
  if [ "$PUBLIC_CODE" = "200" ]; then break; fi
  sleep 10
done
if [ "$PUBLIC_CODE" = "200" ]; then
  echo "Deployment complete ($TARGET_ORIGIN)."
else
  echo "HINWEIS: Der Container läuft, aber $TARGET_ORIGIN antwortet von außen nicht mit 200 (${PUBLIC_CODE:-keine Antwort}) — zeigt der Name auf $HOST, sind 80 und 443 offen?"
fi
