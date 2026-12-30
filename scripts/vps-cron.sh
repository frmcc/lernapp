#!/bin/bash
# ops · one clock job on the flat-rate server: POSTs a machine endpoint with its Bearer secret; called by /etc/cron.d/srs (scripts/vps-crontab)
set -u

# usage: vps-cron.sh <job>
#
# Runs ON the server. Each job is one Cloud Scheduler job under the same name
# (docs/infrastructure.md › "Cloud Scheduler"): same URL path, same body, the
# Scheduler's attempt deadline as curl's --max-time.
#
# The secret is read from the app's own env file and reaches curl on stdin only —
# never on a command line, where `ps` would show it. An empty secret skips the
# job: the route is fail-closed and would answer 401 anyway.
#
# Off until /opt/srs/clock-on exists (VPS_CLOCK=on ./deploy-vps.sh).

DIR="${SRS_DIR:-/opt/srs}"
ENV_FILE="$DIR/app.env"
JOB="${1:-}"

say() {
  if command -v logger >/dev/null 2>&1; then logger -t srs-cron -- "$JOB: $1"; else echo "srs-cron $JOB: $1"; fi
}
# The env file is raw NAME=value lines (scripts/vps-compose.yml): read literally, never sourced.
val() { sed -n "s/^$1=//p" "$ENV_FILE" | head -n 1; }

RETRY=()
case "$JOB" in
  uni-portal-sync)      ROUTE=/api/uni/worker;          SECRET_NAME=UNI_SYNC_SECRET;      BODY='';                   MAX=600 ;;
  daily-reading-run)    ROUTE=/api/library/daily;       SECRET_NAME=DAILY_READING_SECRET; BODY='{"phase":"run"}';    MAX=300
                        # the Scheduler job's --max-retry-attempts 3 --min-backoff 10m (docs/daily-reading.md §5.2)
                        RETRY=(--retry 3 --retry-delay 600 --retry-connrefused) ;;
  daily-reading-notify) ROUTE=/api/library/daily;       SECRET_NAME=DAILY_READING_SECRET; BODY='{"phase":"notify"}'; MAX=60 ;;
  concept-team-tick)    ROUTE=/api/concepts/team/drain; SECRET_NAME=CONCEPT_TEAM_SECRET;  BODY='{"phase":"tick"}';   MAX=60 ;;
  *) echo "usage: vps-cron.sh uni-portal-sync|daily-reading-run|daily-reading-notify|concept-team-tick" >&2; exit 2 ;;
esac

[ -f "$DIR/clock-on" ] || exit 0
if [ ! -r "$ENV_FILE" ]; then say "skipped: $ENV_FILE is not readable"; exit 1; fi

ORIGIN="$(val NEXTAUTH_URL)"
TOKEN="$(val "$SECRET_NAME")"
case "$ORIGIN" in
  https://*) ;;
  *) say "skipped: NEXTAUTH_URL is not an https address"; exit 1 ;;
esac
if [ -z "$TOKEN" ]; then say "skipped: $SECRET_NAME is empty (the endpoint is off)"; exit 0; fi
case "$TOKEN" in
  *[\"\\]*) say "skipped: $SECRET_NAME holds a quote or a backslash"; exit 1 ;;
esac

CODE="$(printf 'header = "Authorization: Bearer %s"\n' "$TOKEN" \
  | curl -sS -o /dev/null -w '%{http_code}' --config - -X POST \
      -H 'Content-Type: application/json' --data "$BODY" --max-time "$MAX" ${RETRY[@]+"${RETRY[@]}"} \
      "$ORIGIN$ROUTE" 2>/dev/null)" || CODE="${CODE:-000}"

case "$CODE" in
  2??) say "$CODE" ;;
  *) say "FAILED $CODE"; exit 1 ;;
esac
