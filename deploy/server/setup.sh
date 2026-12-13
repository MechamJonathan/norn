#!/usr/bin/env bash
# Prepares a fresh Hostinger VPS (Ubuntu 24.04 LTS) to run Norn (design §13.3).
#
# Run it from your Mac, in the repo folder. It asks for the root password once:
#
#   ssh root@2.25.244.112 'bash -s' < deploy/server/setup.sh
#
# Safe to run again: every step checks what's already there. It sets up:
#   1. system updates, plus automatic security updates (with a nightly reboot if one is needed)
#   2. a 2 GB swap file, so a memory spike slows things down instead of crashing them
#   3. Docker Engine + the Compose plugin, from Docker's official repository
#   4. Docker log rotation, so logs can't fill the disk
#   5. the firewall: only SSH (22), HTTP (80) and HTTPS (443) are open
#   6. fail2ban: blocks addresses that keep guessing the SSH password
#   7. SSH limits: fewer password tries per connection, shorter login window
#   8. /opt/norn, where the app's compose file and secrets will live
#
# Norn's server uses a strong root password rather than SSH keys (decision log, 2026-12-13).
# Nothing secret is in this file; the repository is public.

set -euo pipefail

main() {
  export DEBIAN_FRONTEND=noninteractive
  local apt_opts=(-y -q -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold)

  step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

  # ── Checks ──────────────────────────────────────────────────────────────
  if [[ $EUID -ne 0 ]]; then
    echo "Run this as root." >&2
    exit 1
  fi
  # shellcheck source=/dev/null
  . /etc/os-release
  if [[ "${ID:-}" != "ubuntu" || "${VERSION_ID:-}" != "24.04" ]]; then
    echo "This script is for Ubuntu 24.04; this server runs ${PRETTY_NAME:-something else}." >&2
    exit 1
  fi

  # ── 1. Updates ──────────────────────────────────────────────────────────
  step "Updating the system (this can take a few minutes)"
  apt-get update -q
  apt-get "${apt_opts[@]}" upgrade
  apt-get "${apt_opts[@]}" install ca-certificates curl gnupg ufw fail2ban python3-systemd unattended-upgrades

  step "Turning on automatic security updates"
  cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
  # Reboot only when an update needs it, at 09:00 UTC (2–3 am in Denver). Containers come back on their own.
  cat > /etc/apt/apt.conf.d/52norn-unattended-upgrades <<'EOF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "09:00";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
EOF

  # ── 2. Swap ─────────────────────────────────────────────────────────────
  step "Adding a 2 GB swap file"
  if swapon --show --noheadings | grep -q .; then
    echo "Swap already exists; leaving it alone."
  else
    fallocate -l 2G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
    swapon /swapfile
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
  # Prefer RAM; use swap only under pressure.
  echo 'vm.swappiness=10' > /etc/sysctl.d/90-norn-swap.conf
  sysctl -q -p /etc/sysctl.d/90-norn-swap.conf

  # ── 3. Docker ───────────────────────────────────────────────────────────
  step "Installing Docker from Docker's official repository"
  install -m 0755 -d /etc/apt/keyrings
  if [[ ! -f /etc/apt/keyrings/docker.asc ]]; then
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
  fi
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get "${apt_opts[@]}" install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin

  # ── 4. Docker logs ──────────────────────────────────────────────────────
  step "Capping Docker logs (3 files × 10 MB per container)"
  mkdir -p /etc/docker
  cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "3" },
  "live-restore": true
}
EOF
  systemctl enable --now docker
  systemctl restart docker

  # ── 5. Firewall ─────────────────────────────────────────────────────────
  step "Firewall: allowing only SSH, HTTP and HTTPS"
  # SSH is allowed *before* the firewall turns on, so this session isn't cut off.
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp      # HTTP/3, which Caddy speaks
  ufw --force enable
  # Note: Docker publishes container ports around ufw. That's why only Caddy publishes ports
  # (80/443) in compose.yaml, and PostgreSQL never does (design §13.3).

  # ── 6. fail2ban ─────────────────────────────────────────────────────────
  step "fail2ban: blocking repeated SSH password guesses"
  cat > /etc/fail2ban/jail.d/norn.local <<'EOF'
[DEFAULT]
# Ubuntu 24.04 logs SSH to the systemd journal.
backend = systemd
# 5 wrong tries within 10 minutes = banned for 1 hour; repeat offenders get longer bans (up to a week).
maxretry = 5
findtime = 10m
bantime = 1h
bantime.increment = true
bantime.maxtime = 1w

[sshd]
enabled = true
EOF
  systemctl enable fail2ban
  systemctl restart fail2ban

  # ── 7. SSH limits ───────────────────────────────────────────────────────
  step "SSH: fewer tries per connection, shorter login window"
  # Files in sshd_config.d are read in name order and the first value wins, so 10- beats cloud-init's 50-.
  cat > /etc/ssh/sshd_config.d/10-norn.conf <<'EOF'
# Norn: root logs in with a strong password (no keys), so keep guessing slow.
PermitRootLogin yes
PasswordAuthentication yes
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
EOF
  mkdir -p /run/sshd            # sshd -t needs it; with socket activation it may not exist yet
  sshd -t                       # refuse to reload a broken config
  # Ubuntu 24.04 starts SSH through a socket; this reloads it if running. Open sessions stay connected.
  systemctl try-reload-or-restart ssh

  # ── 8. App folder ───────────────────────────────────────────────────────
  step "Creating /opt/norn (root-only)"
  install -d -m 700 /opt/norn

  # ── Summary ─────────────────────────────────────────────────────────────
  step "Done"
  echo "Docker:    $(docker --version)"
  echo "Compose:   $(docker compose version)"
  echo "Firewall:  $(ufw status | head -1)"
  echo "fail2ban:  $(systemctl is-active fail2ban)"
  echo "Swap:      $(free -h | awk '/^Swap:/ {print $2}')"
  if [[ -f /var/run/reboot-required ]]; then
    echo
    echo "An update needs a restart. Run:  reboot   (then wait a minute before logging in again)"
  fi
}

# Everything runs from main, called on the last line, so when this script is piped in over ssh
# bash has read all of it before anything runs (and no command can swallow the rest of the script).
main "$@"
