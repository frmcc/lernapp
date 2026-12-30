#!/usr/bin/env bash
# relay · set up an always-on Gemini-Abo relay box (inert tier, docs/llm-providers.md §3)
# Einrichtung einer Always-on-Relay-Box (Raspberry Pi 4/5 mit 64-bit Raspberry
# Pi OS **with Desktop**, oder ein Mini-PC mit Debian/Ubuntu Desktop) für das
# Gemini-Abo-Relay (scripts/gemini-abo-relay.ts).
#
# WARUM DESKTOP-EDITION: agys Login speichert sich im Secret-Service-Keyring
# einer echten Login-Session — genau das Setup, das funktioniert (das kaputte
# Szenario ist headless OHNE Session, upstream #479). Auto-Login aktivieren
# (raspi-config → Boot → Desktop Autologin), dann ist der Keyring nach jedem
# Stromausfall automatisch wieder entsperrt.
#
# Ablauf auf der Box (per SSH oder Terminal):
#   1. Dieses Repo klonen und:  bash scripts/relay-box-setup.sh
#   2. Die zwei INTERAKTIVEN Schritte machen, die das Script am Ende nennt
#      (agy-Login im Desktop, tailscale-Login + Funnel).
#   3. GEMINI_CLI_RELAY_SECRET aus der Mac-.env in die Box-.env übertragen.
# Danach: Funnel-URL als GEMINI_CLI_RELAY_URL in die Mac-.env + deployen.
set -euo pipefail
cd "$(dirname "$0")/.."
REPO_DIR="$PWD"

echo "== [1/6] System-Pakete =="
sudo apt-get update -qq
sudo apt-get install -y -qq curl git ca-certificates gnome-keyring

echo "== [2/6] Node.js 22 (NodeSource) =="
if ! command -v node >/dev/null || [ "$(node -e 'console.log(parseInt(process.versions.node))')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y -qq nodejs
fi
node --version

echo "== [3/6] npm-Abhängigkeiten (nur was das Relay braucht: volle Install) =="
npm ci

echo "== [4/6] Antigravity CLI =="
if ! command -v "$HOME/.local/bin/agy" >/dev/null 2>&1; then
  curl -fsSL https://antigravity.google/cli/install.sh | bash
fi
"$HOME/.local/bin/agy" --version

echo "== [5/6] Tailscale =="
if ! command -v tailscale >/dev/null; then
  curl -fsSL https://tailscale.com/install.sh | sh
fi

echo "== [6/6] Relay als systemd-Dienst =="
# Minimal-.env der Box: NUR das Relay-Secret (vom Mac übertragen) + ein
# Dummy-DATABASE_URL, damit der Prisma-Import im lib-Code nicht stolpert.
# NIEMALS die komplette Prod-.env hierher kopieren — Minimalprinzip.
if [ ! -f .env ]; then
  printf 'DATABASE_URL=file:./relay-dummy.db\n# Vom Mac uebertragen (eine Zeile aus dessen .env):\n# GEMINI_CLI_RELAY_SECRET=...\n' > .env
  chmod 600 .env
fi
sed -e "s|__USER__|$USER|g" -e "s|__REPO__|$REPO_DIR|g" scripts/gemini-abo-relay.service | sudo tee /etc/systemd/system/gemini-abo-relay.service >/dev/null
sudo loginctl enable-linger "$USER"
sudo systemctl daemon-reload
sudo systemctl enable gemini-abo-relay

cat <<EOF

============================================================
Grundinstallation fertig. Jetzt die zwei interaktiven Schritte:

A) agy einloggen (EINMALIG, braucht die Desktop-Session der Box):
   Im Desktop der Box ein Terminal öffnen und \`agy\` starten — dem
   Google-Login im Browser folgen (mit dem Google-Konto, das das Abo hat).
   Test danach:  agy -p "reply with OK" --output-format json
   → {"status":"SUCCESS",...} = Login sitzt im Keyring.

B) Tailscale + Funnel (stabile HTTPS-URL für Cloud Run):
   sudo tailscale up          # Login-Link folgen
   sudo tailscale funnel --bg 3005
   → Die ausgegebene https://….ts.net-URL ist GEMINI_CLI_RELAY_URL.

C) Secret übertragen (vom Mac, eine Zeile):
   Auf dem Mac:  grep '^GEMINI_CLI_RELAY_SECRET=' .env
   → Zeile in die .env HIER eintragen, dann:
   sudo systemctl restart gemini-abo-relay
   curl -s http://127.0.0.1:3005/healthz   # {"ok":true}

D) Auf dem Mac: GEMINI_CLI_RELAY_URL=<Funnel-URL> in die .env,
   ./deploy-gcp.sh — fertig: Handy/iPad laufen übers Abo,
   24/7, ~3 Watt.
============================================================
EOF
