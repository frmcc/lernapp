#!/bin/bash
# prov · one-time setup of the flat-rate server (Docker, swap, firewall, Berlin time); VPS_BOOTSTRAP=1 ./deploy-vps.sh copies it over and runs it
set -euo pipefail

# Runs ON the server. It reads nothing from the repo and holds no secret, and every
# step checks what is already there, so a second run changes nothing.
#
# Why each step (docs/flat-rate-server.md):
#  - Docker + Compose: the app runs as the image the Dockerfile builds, the same
#    one Cloud Run ran, with Caddy beside it for HTTPS (scripts/vps-compose.yml).
#  - swap: the image is BUILT here. The build's TypeScript pass gets a 4 GB heap
#    (package.json › "build"), more than a 4 GB box has free next to the running app.
#  - Europe/Berlin: /etc/cron.d/srs fires at the server's local time, the hours the
#    Scheduler jobs carried (scripts/vps-crontab).
#  - firewall: SSH, 80 and 443 only. The app's port 3000 is never published.
#  - SSH by key only: the deploy needs nothing else, and a password login is the
#    one door a rented box is knocked on all day.

SWAP_GB=4
APP_DIR=/opt/srs
COMPOSE_MIN_MINOR=30   # `env_file: format: raw` (values taken literally) needs Compose 2.30

SUDO=""
[ "$(id -u)" -eq 0 ] || SUDO="sudo"
LOGIN_USER="$(id -un)"
# Through `env`, not `export`: sudo drops the caller's variables. Without them an
# upgrade can stop at a "which services should be restarted?" dialog nobody sees.
APT_GET="$SUDO env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get"

if ! command -v apt-get >/dev/null 2>&1; then
  echo "ABBRUCH: kein apt-get — dieses Skript erwartet Ubuntu oder Debian." >&2
  exit 1
fi
. /etc/os-release
case "${ID:-}" in
  ubuntu|debian) ;;
  *) echo "ABBRUCH: '${ID:-?}' ist weder Ubuntu noch Debian." >&2; exit 1 ;;
esac

echo "── Pakete ──"
$APT_GET update -qq
# rsync: the weekly copy of the uploaded files (docs/flat-rate-server.md › "Backups").
$APT_GET install -y -qq ca-certificates curl cron rsync ufw unattended-upgrades >/dev/null

echo "── Docker ──"
if ! command -v docker >/dev/null 2>&1; then
  # Docker's own apt repository, signed with Docker's key (docs.docker.com/engine/install).
  $SUDO install -m 0755 -d /etc/apt/keyrings
  $SUDO curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
  $SUDO chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" \
    | $SUDO tee /etc/apt/sources.list.d/docker.list >/dev/null
  $APT_GET update -qq
  $APT_GET install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
fi
$SUDO systemctl enable --now docker >/dev/null 2>&1
# The deploy runs docker as the login user. The group counts from the next SSH session on.
if [ -n "$SUDO" ] && ! id -nG "$LOGIN_USER" | tr ' ' '\n' | grep -qx docker; then
  $SUDO usermod -aG docker "$LOGIN_USER"
fi
COMPOSE_VERSION="$($SUDO docker compose version --short 2>/dev/null || true)"
COMPOSE_VERSION="${COMPOSE_VERSION#v}"
COMPOSE_MAJOR="${COMPOSE_VERSION%%.*}"
COMPOSE_REST="${COMPOSE_VERSION#*.}"
COMPOSE_MINOR="${COMPOSE_REST%%.*}"
case "$COMPOSE_MAJOR$COMPOSE_MINOR" in
  ''|*[!0-9]*) echo "ABBRUCH: Docker Compose fehlt oder meldet keine Version ('$COMPOSE_VERSION')." >&2; exit 1 ;;
esac
if [ "$COMPOSE_MAJOR" -lt 2 ] || { [ "$COMPOSE_MAJOR" -eq 2 ] && [ "$COMPOSE_MINOR" -lt "$COMPOSE_MIN_MINOR" ]; }; then
  echo "ABBRUCH: Docker Compose $COMPOSE_VERSION ist älter als 2.$COMPOSE_MIN_MINOR — die Umgebungsdatei würde dort umgedeutet." >&2
  exit 1
fi

echo "── Swap ──"
if [ -z "$(swapon --show --noheadings 2>/dev/null)" ]; then
  $SUDO fallocate -l "${SWAP_GB}G" /swapfile
  $SUDO chmod 600 /swapfile
  $SUDO mkswap /swapfile >/dev/null
  $SUDO swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab >/dev/null
fi
# Swap is for the build's peak, not for the running app.
echo 'vm.swappiness=10' | $SUDO tee /etc/sysctl.d/60-srs.conf >/dev/null
$SUDO sysctl -q --system

echo "── Zeit ──"
$SUDO timedatectl set-timezone Europe/Berlin
$SUDO systemctl enable --now cron >/dev/null 2>&1
$SUDO systemctl restart cron   # cron reads the timezone once, at its start

echo "── Firewall ──"
$SUDO ufw allow OpenSSH >/dev/null
$SUDO ufw allow 80/tcp >/dev/null
$SUDO ufw allow 443/tcp >/dev/null
$SUDO ufw allow 443/udp >/dev/null
$SUDO ufw --force enable >/dev/null

echo "── SSH nur mit Schlüssel ──"
# Only when a key is installed for this login — otherwise this would lock the box.
# The file sorts first on purpose: sshd keeps the FIRST value it reads, and the
# image's own 50-cloud-init.conf may say the opposite.
if [ -s "$HOME/.ssh/authorized_keys" ]; then
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\n' | $SUDO tee /etc/ssh/sshd_config.d/00-srs.conf >/dev/null
  if $SUDO sshd -t; then
    $SUDO systemctl reload ssh 2>/dev/null || $SUDO systemctl reload sshd 2>/dev/null || true
  else
    $SUDO rm -f /etc/ssh/sshd_config.d/00-srs.conf
    echo "HINWEIS: sshd lehnt die Einstellung ab — Passwort-Login bleibt, wie er war."
  fi
else
  echo "HINWEIS: kein SSH-Schlüssel für $LOGIN_USER hinterlegt — Passwort-Login bleibt, wie er war."
fi

echo "── Sicherheitsupdates ──"
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' | $SUDO tee /etc/apt/apt.conf.d/20auto-upgrades >/dev/null

echo "── Ordner ──"
$SUDO install -d -o "$LOGIN_USER" -g "$LOGIN_USER" -m 0750 "$APP_DIR"

echo
echo "Fertig. Docker $($SUDO docker version --format '{{.Server.Version}}'), Compose $COMPOSE_VERSION, Swap $(swapon --show --noheadings --bytes | awk '{s+=$3} END {printf "%.0f GB", s/1073741824}'), Zeit $(date +%Z)."
