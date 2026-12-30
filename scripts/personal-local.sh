#!/usr/bin/env bash
# ops · the owner's personal local instance on port 3001 — runs on PROD data
# PERSONAL local instance on port 3001 — the owner's quota-serving way to use
# the app on this Mac. The OPPOSITE isolation stance of dev-local.sh:
#
#   dev-local.sh   (3002): isolated sqlite + guest account — UI verification.
#   personal-local (3001): the REAL .env — prod Turso, real Google login, the
#                          owner's real modules and schedule. Same data as the
#                          deployed app; only the compute location differs.
#
# Why it exists: agy (Gemini-Abo, gemini-cli-agent.ts) authenticates HERE via
# the macOS keychain login, which cannot be shipped into a container (only a
# Linux-issued token can — docs/llm-providers.md §2). On this server every
# gemini-cli-* step is served by this Mac's own login: verified 5/5 steps
# "served by gemini-cli-3.6-flash-high (… subscription, not billed)". The
# deployed app serves the subscription in-container from a Linux token.
set -euo pipefail
cd "$(dirname "$0")/.."

# agy must be spawnable from the server process (gemini-cli-agent.ts uses
# spawn("agy")). The installer drops it in ~/.local/bin, which GUI-launched
# processes don't have on PATH — prepend it here instead of relying on the
# node_modules/.bin symlink trick (that one dies on every npm ci).
export PATH="$HOME/.local/bin:$PATH"
command -v agy >/dev/null || { echo "FEHLER: agy nicht gefunden (~/.local/bin/agy) — 'agy' installieren/anmelden."; exit 1; }

# Auth cookies/redirects must stay on this origin. Environment beats .env for
# next dev (it never overrides an existing var). deploy-gcp.sh does not read
# .env's NEXTAUTH_URL: it sends the target service's own URL (PUBLIC_ORIGIN overrides).
export NEXTAUTH_URL="http://localhost:3001"

# .env carries the prod-only GEMINI_CLI_OAUTH_CREDS (the in-container login)
# and GEMINI_CLI_RELAY_URL (the relay tier, inert since 2026-08-25). On this
# machine either one would derail the dispatch (ephemeral-HOME
# auth that macOS agy cannot serve / a call relayed back to ourselves) — empty
# strings neutralise them (the code treats "" as unset), keychain login wins.
export GEMINI_CLI_OAUTH_CREDS=""
export GEMINI_CLI_RELAY_URL=""

# Everything else — Turso, Google OAuth client, GEMINI_API_KEY (fallback),
# GEMINI_CLI_LOCAL_LOGIN=1 and the subscription allowlist — comes from .env.
exec npx next dev -p 3001
