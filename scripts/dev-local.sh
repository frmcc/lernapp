#!/usr/bin/env bash
# dev · local-only dev server on port 3002 with an isolated DB, never prod data
# Local-only dev server on port 3002, fully isolated from production:
# Turso vars are stripped so src/lib/db.ts falls back to the better-sqlite3
# adapter on file:./dev-local.db, and NEXTAUTH_URL points at localhost so
# auth cookies/redirects stay on this origin. Used for UI verification with
# seeded data (scripts/seed-dev-local.ts) — never against live user data.
set -euo pipefail
cd "$(dirname "$0")/.."
# Empty strings, not `unset`: next dev re-loads .env and would restore any
# ABSENT var, but it never overrides one that exists — and src/lib/db.ts
# treats "" as unset (falsy), so this reliably forces the local sqlite path.
export TURSO_DATABASE_URL=""
export TURSO_AUTH_TOKEN=""
export DATABASE_URL="file:$PWD/dev-local.db"
export NEXTAUTH_URL="http://localhost:3002"
# The guest account gets every gated surface locally (never in prod): chem
# typing assist / periodic table, and the /admin panel for UI verification.
export CHEM_ALLOWED_EMAILS="guest@local.test"
export ADMIN_EMAILS="guest@local.test"
# Gemini-Abo (the second provider), same idea: keychain login, guest allowlisted.
# The PROD-only vars from .env must not leak in (ephemeral-HOME auth fails on
# macOS; a relay URL would loop the call away) — "" reads as unset.
export GEMINI_SUBSCRIPTION_EMAILS="guest@local.test"
export GEMINI_CLI_LOCAL_LOGIN="1"
export GEMINI_CLI_OAUTH_CREDS=""
export GEMINI_CLI_RELAY_URL=""
# NotebookLM, same idea: .env points at the operator's wrapper = the owner's
# PROD Google account. With the NotebookLM grant on, a local Konzept upload,
# Bibliothek port or library poll would create real notebooks and videos there.
# "" reads as unset (src/lib/notebooklm/notebooklm-endpoint.ts › envEndpoint):
# the sweep returns at once and v1 podcasts fail closed; an own wrapper URL
# saved in that account's Settings still applies. Opt in deliberately with
# DEV_LOCAL_REAL_NOTEBOOKLM=1 (`:-` because of `set -u`).
if [ "${DEV_LOCAL_REAL_NOTEBOOKLM:-}" != "1" ]; then
  export NOTEBOOKLM_API_URL=""
  export NOTEBOOKLM_API_KEY=""
fi
# Abendkapitel trigger route, locally: a fixed secret so `curl` can exercise
# POST /api/library/daily without touching the real one. Local-only harness —
# prod's secret comes from .env via deploy-gcp.sh's allowlist.
export DAILY_READING_SECRET="local-test-secret"
exec npx next dev -p 3002
