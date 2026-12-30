#!/usr/bin/env bash
# ops · fetch tonight's chapter from /api/library/today (optionally push it to a Boox)
# Fetch tonight's chapter and (optionally) push it to a Boox over adb.
#
#   ./scripts/fetch-tonights-chapter.sh                  # download to ./chapter.epub
#   ./scripts/fetch-tonights-chapter.sh --push           # …and open it on the device
#   ./scripts/fetch-tonights-chapter.sh --meta           # just say what tonight holds
#
# Reference client for GET /api/library/today. It exists because the obvious
# shell version of this — list the GCS bucket, take the last file, push it — is
# wrong in ways that fail SILENTLY, and a silent failure here means reading
# yesterday's chapter without noticing:
#
#   * `gsutil ls | sort | tail -1` sorts object names as STRINGS, and the names
#     carry a chapter ordinal: "…-9-….epub" sorts after "…-18-….epub", so on any
#     day with a re-run it picks the wrong file.
#   * the bucket holds a prefix per user; hardcoding one is a guess.
#   * a stale chapter is indistinguishable from a fresh one once downloaded.
#
# The endpoint removes all three: it resolves the owner and the date server-side
# and answers in status codes. This script's only real job is to FAIL LOUDLY.
set -euo pipefail

BASE="${SRS_BASE_URL:-}"
[ -n "$BASE" ] || { echo "FATAL: SRS_BASE_URL is not set (the address you open the app under, https://…)." >&2; exit 2; }
TOKEN="${DAILY_READING_READ_TOKEN:-}"
# The chapter is an EPUB for an EPUB book and a page-sliced PDF for a PDF one
# (handbooks). The extension is decided after the download, from the bytes.
OUT_BASE="${CHAPTER_OUT:-./chapter}"
OUT_BASE="${OUT_BASE%.epub}"; OUT_BASE="${OUT_BASE%.pdf}"
ETAG_FILE="${OUT_BASE}.etag"
PUSH=0; META=0
for a in "$@"; do case "$a" in --push) PUSH=1 ;; --meta) META=1 ;; esac; done

if [ -z "$TOKEN" ] && [ -f .env ]; then
  TOKEN="$(grep -E '^DAILY_READING_READ_TOKEN=' .env | cut -d= -f2- | tr -d '"'"'"'' || true)"
fi
[ -n "$TOKEN" ] || { echo "FATAL: DAILY_READING_READ_TOKEN is not set." >&2; exit 2; }

# ── What does tonight hold? ──
BODY=$(mktemp); trap 'rm -f "$BODY"' EXIT
CODE=$(curl -sS -o "$BODY" -w "%{http_code}" -H "Authorization: Bearer $TOKEN" "$BASE/api/library/today?meta=1")

case "$CODE" in
  200) : ;;
  425) echo "NOT YET — chosen, but it unlocks at 20:00."; cat "$BODY"; exit 3 ;;
  404) echo "NOTHING TONIGHT — $(cat "$BODY")"; exit 4 ;;
  401) echo "FATAL: unauthorized. Is DAILY_READING_READ_TOKEN current?" >&2; exit 2 ;;
  *)   echo "FATAL: the endpoint returned $CODE — $(cat "$BODY")" >&2; exit 5 ;;
esac

DATE=$(sed -n 's/.*"date":"\([^"]*\)".*/\1/p' "$BODY")
ETAG=$(sed -n 's/.*"etag":"\\"\([^\\]*\)\\"".*/\1/p' "$BODY")
[ "$META" -eq 1 ] && { cat "$BODY"; echo; exit 0; }

# ── THE FRESHNESS ASSERTION. Loud, never silent. ──
# The endpoint already resolves "today" in Europe/Berlin, so a mismatch here
# means the server and this machine disagree about the date — worth stopping
# for rather than reading a chapter chosen for another day.
TODAY=$(TZ=Europe/Berlin date +%F)
if [ "$DATE" != "$TODAY" ]; then
  echo "FATAL: the server offered a chapter dated $DATE, but today is $TODAY." >&2
  exit 6
fi

# ── Already have this exact chapter? Then do nothing at all. ──
# Re-pushing would relaunch the reader and throw away the owner's page position
# mid-chapter, which is worse than doing nothing.
if [ -f "$ETAG_FILE" ] && [ "$(cat "$ETAG_FILE")" = "$ETAG" ] && { [ -f "$OUT_BASE.epub" ] || [ -f "$OUT_BASE.pdf" ]; }; then
  echo "Already current ($DATE) — nothing to do."
  exit 0
fi

PART="$OUT_BASE.part"
CODE=$(curl -sS -o "$PART" -w "%{http_code}" -H "Authorization: Bearer $TOKEN" "$BASE/api/library/today")
[ "$CODE" = "200" ] || { echo "FATAL: download returned $CODE" >&2; rm -f "$PART"; exit 5; }
# Decide the type from the BYTES, never from a header: an EPUB is a zip ("PK"),
# a PDF starts "%PDF". Anything else — an error page, a captive-portal
# redirect — is refused, so it can never be pushed to the device AS a chapter.
MAGIC=$(head -c4 "$PART")
case "$MAGIC" in
  PK*)    EXT=epub; MIME="application/epub+zip" ;;
  %PDF*)  EXT=pdf;  MIME="application/pdf" ;;
  *)      echo "FATAL: what came back is neither an EPUB nor a PDF." >&2; rm -f "$PART"; exit 5 ;;
esac
OUT="$OUT_BASE.$EXT"
rm -f "$OUT_BASE.epub" "$OUT_BASE.pdf"
mv "$PART" "$OUT"; printf '%s' "$ETAG" > "$ETAG_FILE"
echo "Downloaded tonight's chapter ($DATE, $EXT) → $OUT"

if [ "$PUSH" -eq 1 ]; then
  command -v adb >/dev/null || { echo "FATAL: adb not found." >&2; exit 2; }
  REMOTE="/sdcard/Books/tonight.$EXT"
  adb push "$OUT" "$REMOTE" >/dev/null
  # IMPLICIT view intent, not an explicit component: the explicit form pins a
  # Boox activity name that an OTA is free to rename, and this resolves
  # unambiguously to the reader anyway.
  adb shell am start -a android.intent.action.VIEW \
    -d "file://$REMOTE" -t "$MIME" >/dev/null
  echo "Pushed and opened on the device."
fi
