/**
 * The stub `agy` of suite teamlanes (tests/test-team-lanes.ts), moved out of that file verbatim (R17)
 * when it reached its size cap: a bash script each scenario writes first on its PATH. No LLM call.
 */

/** Stub agy: `who|prompt's last line|start ms|end ms|argv` per generation (`models` is
 *  answered, not logged). AGY_STUB_FAIL (comma list of token names) fails those logins
 *  the way a stale token does, AGY_STUB_TIMEOUT fails them with the backstop's phrase,
 *  AGY_STUB_500 with a 500, AGY_STUB_SLEEP (seconds) makes a session take that long. */
export const STUB = String.raw`#!/bin/bash
WHO=$(grep -o '"token":"[^"]*"' "$HOME/.gemini/antigravity-cli/antigravity-oauth-token" 2>/dev/null | tail -1 | cut -d'"' -f4)
[ -z "$WHO" ] && WHO=none
listed() { case ",$1," in *",$WHO,"*) return 0;; esac; return 1; }
if [ "$1" = "models" ]; then printf 'gemini-3.6-flash-high\tGemini 3.6 Flash (High)\n'; exit 0; fi
PROMPT=""; ARGV=""; prev=""
for a in "$@"; do
  if [ "$prev" = "-p" ]; then PROMPT="$a"; ARGV="$ARGV <prompt>"; else ARGV="$ARGV $a"; fi
  prev="$a"
done
PROMPT=$(printf '%s\n' "$PROMPT" | tail -n 1)
now() { node -e 'console.log(Date.now())'; }
START=$(now)
[ -n "$AGY_STUB_SLEEP" ] && sleep "$AGY_STUB_SLEEP"
echo "$WHO|$PROMPT|$START|$(now)|$ARGV" >> "$AGY_STUB_LOG"
if listed "$AGY_STUB_FAIL"; then echo '{"status":"ERROR","error":"authentication failed or timed out"}'; exit 1; fi
if listed "$AGY_STUB_TIMEOUT"; then echo '{"status":"ERROR","error":"timed out after 6 min"}'; exit 1; fi
if listed "$AGY_STUB_500"; then echo '{"status":"ERROR","error":"INTERNAL (code 500)"}'; exit 1; fi
echo "{\"status\":\"SUCCESS\",\"response\":\"reply from $WHO\",\"usage\":{\"input_tokens\":10,\"output_tokens\":5}}"
`;
