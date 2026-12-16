#!/usr/bin/env bash
# Installs Norn's pull deploy on the VPS (design §13.5). Run it once, after setup.sh, from your
# Mac in the repo folder (it asks for the root password once):
#
#   ssh root@2.25.244.112 'bash -s' < deploy/server/install.sh
#
# It:
#   1. creates /opt/norn/.env (root-only) with a random database password and invite code,
#      unless it already exists. The invite code is printed once: save it in 1Password.
#   2. installs the deploy script and a timer that runs it every minute
#   3. runs the first deploy right away and shows how it went
#
# Running it again is safe: it keeps the existing .env and just refreshes the deploy script and timer.

set -euo pipefail

readonly DIR=/opt/norn
readonly RAW=https://raw.githubusercontent.com/MechamJonathan/norn/main

main() {
  step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

  if [[ $EUID -ne 0 ]]; then echo "Run this as root." >&2; exit 1; fi
  if ! command -v docker >/dev/null; then echo "Docker is missing: run deploy/server/setup.sh first." >&2; exit 1; fi

  install -d -m 700 "$DIR" "$DIR/bin"

  # ── 1. Secrets ──────────────────────────────────────────────────────────
  local invite=""
  if [[ -f "$DIR/.env" ]]; then
    step "Keeping the existing $DIR/.env"
  else
    step "Creating $DIR/.env with fresh secrets"
    invite=$(openssl rand -hex 10)
    umask 077
    cat > "$DIR/.env" <<EOF
# Norn production settings (root-only; never commit, design §8.7).
NORN_HOST=nornboard.tech
POSTGRES_PASSWORD=$(openssl rand -hex 32)
NORN_INVITE_CODE=$invite
# Set by the deploy script: the commit SHA that's running.
NORN_VERSION=
EOF
    chmod 600 "$DIR/.env"
  fi

  # ── 2. Deploy script + timer ────────────────────────────────────────────
  step "Installing the deploy script and its every-minute timer"
  curl -fsSL "$RAW/deploy/server/deploy.sh" -o "$DIR/bin/norn-deploy"
  chmod 700 "$DIR/bin/norn-deploy"

  cat > /etc/systemd/system/norn-deploy.service <<'EOF'
[Unit]
Description=Deploy the newest Norn build
After=docker.service network-online.target
Wants=network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/opt/norn/bin/norn-deploy
TimeoutStartSec=15min
EOF

  cat > /etc/systemd/system/norn-deploy.timer <<'EOF'
[Unit]
Description=Check for a new Norn build every minute

[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
EOF

  systemctl daemon-reload
  systemctl enable norn-deploy.timer

  # ── 3. First deploy ─────────────────────────────────────────────────────
  step "Running the first deploy (pulls images, starts the database, gets the HTTPS certificate)"
  if systemctl start norn-deploy.service; then
    echo "First deploy finished."
  else
    echo "The first deploy reported a problem. Its log is below."
  fi
  journalctl -u norn-deploy.service -n 25 --no-pager -o cat || true
  systemctl start norn-deploy.timer

  step "Done"
  echo "Norn:      https://nornboard.tech"
  echo "Deploys:   automatic, within a minute of CI finishing on main"
  echo "Logs:      journalctl -u norn-deploy"
  if [[ -n "$invite" ]]; then
    echo
    printf '\033[1;33mInvite code (shown once, save it in 1Password as "Norn invite code"):  %s\033[0m\n' "$invite"
    echo "You'll type it when you create your Norn account. To see it again later: grep INVITE $DIR/.env"
  fi
}

main "$@"
