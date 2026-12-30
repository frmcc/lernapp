/**
 * The stub `agy` of suite clilogins (tests/test-cli-logins.ts, tests/test-cli-logins-quota.ts), moved out of
 * test-cli-logins.ts verbatim (R17) at its size cap: a bash script each scenario writes first on its PATH. No LLM call.
 */

/** Stub agy. Logs `who|active account|model|prompt|start ms|end ms|head` per
 *  generation — prompt is the prompt's LAST line (the test's own text), head
 *  its first (the no-shell note); `models` is answered but not logged.
 *  AGY_STUB_FAIL (comma list of token names) fails those logins the way a
 *  stale token does,
 *  AGY_STUB_TIMEOUT fails one with the backstop's phrase,
 *  AGY_STUB_OLD_CATALOGUE lists no 3.7 Flash for one, AGY_STUB_SLEEP (seconds)
 *  makes a session take that long — what the overlap checks measure.
 *  [P9i2] Comma lists, each answering with one of the 2026-10-03 probe's texts:
 *  AGY_STUB_QUOTA the weekly quota („Resets in 4d2h3m18s.“), AGY_STUB_WINDOW the
 *  5-hour window („Resets in 2h3m18s.“), AGY_STUB_CREDITS the empty overage (no
 *  reset), AGY_STUB_RATE a rate limit (429). Logged like a served call. */
export const STUB = String.raw`#!/bin/bash
WHO=$(grep -o '"token":"[^"]*"' "$HOME/.gemini/antigravity-cli/antigravity-oauth-token" 2>/dev/null | tail -1 | cut -d'"' -f4)
[ -z "$WHO" ] && WHO=none
ACTIVE=$(grep -o '"active":"[^"]*"' "$HOME/.gemini/google_accounts.json" 2>/dev/null | cut -d'"' -f4)
fails() { case ",$AGY_STUB_FAIL," in *",$WHO,"*) return 0;; esac; return 1; }
listed() { case ",$1," in *",$WHO,"*) return 0;; esac; return 1; }
QUOTA_TEXT="Individual quota reached. Please upgrade your subscription to increase your limits."
if [ "$1" = "models" ]; then
  if fails; then echo "Fetching available models..." >&2; echo "Error: authentication required. Run 'agy' to log in, then retry." >&2; exit 1; fi
  if [ "$WHO" != "$AGY_STUB_OLD_CATALOGUE" ]; then printf 'gemini-3.7-flash-high\tGemini 3.7 Flash (High)\n'; fi
  printf 'gemini-3.6-flash-high\tGemini 3.6 Flash (High)\ngemini-3.1-pro-high\tGemini 3.1 Pro (High)\n'
  exit 0
fi
PROMPT=""; MODEL=""; prev=""
for a in "$@"; do
  [ "$prev" = "-p" ] && PROMPT="$a"
  [ "$prev" = "--model" ] && MODEL="$a"
  prev="$a"
done
HEAD=$(printf '%s\n' "$PROMPT" | head -n 1)
PROMPT=$(printf '%s\n' "$PROMPT" | tail -n 1)
now() { node -e 'console.log(Date.now())'; }
START=$(now)
[ -n "$AGY_STUB_SLEEP" ] && sleep "$AGY_STUB_SLEEP"
echo "$WHO|$ACTIVE|$MODEL|$PROMPT|$START|$(now)|$HEAD" >> "$AGY_STUB_LOG"
if fails; then echo '{"status":"ERROR","error":"authentication failed or timed out"}'; exit 1; fi
if [ "$WHO" = "$AGY_STUB_TIMEOUT" ]; then echo '{"status":"ERROR","error":"timed out after 30 min"}'; exit 1; fi
if listed "$AGY_STUB_QUOTA"; then echo "{\"status\":\"ERROR\",\"error\":\"$QUOTA_TEXT Resets in 4d2h3m18s.\"}"; exit 1; fi
if listed "$AGY_STUB_WINDOW"; then echo "{\"status\":\"ERROR\",\"error\":\"$QUOTA_TEXT Resets in 2h3m18s.\"}"; exit 1; fi
if listed "$AGY_STUB_CREDITS"; then echo '{"status":"ERROR","error":"Your AI credits balance is too low to continue."}'; exit 1; fi
if listed "$AGY_STUB_RATE"; then echo '{"status":"ERROR","error":"429 Too Many Requests: rate limit exceeded"}'; exit 1; fi
echo "{\"status\":\"SUCCESS\",\"response\":\"reply from $WHO\",\"usage\":{\"input_tokens\":10,\"output_tokens\":5}}"
`;
