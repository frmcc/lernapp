#!/bin/bash
# ops · one database job on the flat-rate server (keys, check or backup) in a throwaway srs-app:live container
set -u

# usage: vps-db.sh keys|check|backup — called by deploy-vps.sh (VPS_DB=…) and by
# /etc/cron.d/srs-db (scripts/vps-db-crontab).
#
# Runs ON the server, as root. The job itself is scripts/vps-db.mjs (Node built-ins
# only), run by the app image's own node: nothing is installed on the box, and the
# database image has no tools of its own. On a new server that image does not exist
# yet (VPS_DB=first comes before the first build), so there it is the image the
# Dockerfile starts from. /opt/srs/db is mounted as /db.
#
#   keys    no network at all
#   check   the compose network only (the database as http://db:8080)
#   backup  the compose network and, for the bucket, the app's env file
#           (GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, GCS_BUCKET_NAME)
#
# backup does nothing before VPS_DB=first or move has finished (no /opt/srs/db/live):
# there is nothing here yet.

DIR="${SRS_DIR:-/opt/srs}"
JOB="${1:-}"
NETWORK="srs_default"

say() {
  if command -v logger >/dev/null 2>&1; then logger -t srs-db -- "$JOB: $1"; fi
}

case "$JOB" in
  keys)   NET=(--network none) ;;
  check)  NET=(--network "$NETWORK") ;;
  backup) NET=(--network "$NETWORK" --env-file "$DIR/app.env")
          [ -f "$DIR/db/live" ] || exit 0 ;;
  *) echo "usage: vps-db.sh keys|check|backup" >&2; exit 2 ;;
esac

mkdir -p "$DIR/db"
chmod 700 "$DIR/db"
IMAGE=srs-app:live
docker image inspect "$IMAGE" >/dev/null 2>&1 || IMAGE=node:20-slim
OUT="$(docker run --rm -i --user 0:0 "${NET[@]}" \
  -v "$DIR/db:/db" -v "$DIR/vps-db.mjs:/srs/vps-db.mjs:ro" \
  "$IMAGE" node /srs/vps-db.mjs "$JOB" </dev/null 2>&1)"
CODE=$?
printf '%s\n' "$OUT"
LAST="$(printf '%s\n' "$OUT" | tail -n 1)"
if [ "$CODE" -eq 0 ]; then say "${LAST:-ok}"; else say "FAILED ($CODE): $LAST"; fi
exit "$CODE"
