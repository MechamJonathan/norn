#!/usr/bin/env bash
# Sets up nightly off-site backups (design §13.6, QR-BACKUP-01). It asks questions, so run it
# *on* the server, not piped over ssh:
#
#   ssh root@2.25.244.112
#   curl -fsSL https://raw.githubusercontent.com/MechamJonathan/norn/main/deploy/server/install-backup.sh -o install-backup.sh
#   bash install-backup.sh
#
# You'll need, from your S3-compatible storage (e.g. a private Backblaze B2 bucket):
#   the endpoint (e.g. s3.us-west-004.backblazeb2.com), the bucket name, and an application key
#   (key ID + key) that can only access that bucket.
#
# It then:
#   1. saves those settings in /opt/norn/backup.env (root-only), with a new random restic password
#   2. creates the encrypted restic repository in the bucket
#   3. installs the backup + restore-check scripts and the nightly timer (10:00 UTC = 3 am Denver)
#   4. runs the first backup and a restore check right away
#   5. prints the restic password ONCE: save it in 1Password. Without it nobody, including you,
#      can read the backups, and a backup you can't read is no backup.
#
# Running it again is safe: it keeps backup.env and refreshes the scripts and timer.

set -euo pipefail

readonly DIR=/opt/norn
readonly RAW=https://raw.githubusercontent.com/MechamJonathan/norn/main
readonly RESTIC_IMAGE=restic/restic:0.18.0

main() {
  step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

  if [[ $EUID -ne 0 ]]; then echo "Run this as root." >&2; exit 1; fi
  [[ -f "$DIR/.env" ]] || { echo "Norn isn't installed yet: run deploy/server/install.sh first." >&2; exit 1; }

  # ── 1. Settings ─────────────────────────────────────────────────────────
  local password="" endpoint bucket key_id key
  if [[ -f "$DIR/backup.env" ]]; then
    step "Keeping the existing $DIR/backup.env"
  else
    step "Storage settings (from your bucket's details page)"
    read -r -p "S3 endpoint (e.g. s3.us-west-004.backblazeb2.com): " endpoint
    read -r -p "Bucket name: " bucket
    read -r -p "Application key ID: " key_id
    read -r -s -p "Application key (hidden while you paste): " key
    echo
    endpoint=${endpoint#https://}
    endpoint=${endpoint%/}
    [[ -n "$endpoint" && -n "$bucket" && -n "$key_id" && -n "$key" ]] || { echo "All four are needed." >&2; exit 1; }

    password=$(openssl rand -hex 32)
    umask 077
    cat > "$DIR/backup.env" <<EOF
RESTIC_REPOSITORY=s3:https://$endpoint/$bucket
AWS_ACCESS_KEY_ID=$key_id
AWS_SECRET_ACCESS_KEY=$key
RESTIC_PASSWORD=$password
EOF
    chmod 600 "$DIR/backup.env"
  fi

  # ── 2. Repository ───────────────────────────────────────────────────────
  step "Connecting to the bucket"
  if restic cat config >/dev/null 2>&1; then
    echo "The restic repository already exists."
  else
    restic init
  fi

  # ── 3. Scripts + timer ──────────────────────────────────────────────────
  step "Installing the backup scripts and the nightly timer"
  install -d -m 700 "$DIR/bin"
  curl -fsSL "$RAW/deploy/server/backup.sh" -o "$DIR/bin/norn-backup"
  curl -fsSL "$RAW/deploy/server/restore-check.sh" -o "$DIR/bin/norn-restore-check"
  chmod 700 "$DIR/bin/norn-backup" "$DIR/bin/norn-restore-check"

  cat > /etc/systemd/system/norn-backup.service <<'EOF'
[Unit]
Description=Back up Norn's database off-site
After=docker.service network-online.target
Wants=network-online.target
Requires=docker.service

[Service]
Type=oneshot
ExecStart=/opt/norn/bin/norn-backup
TimeoutStartSec=1h
EOF

  cat > /etc/systemd/system/norn-backup.timer <<'EOF'
[Unit]
Description=Nightly Norn backup (3 am Denver)

[Timer]
OnCalendar=*-*-* 10:00:00 UTC
RandomizedDelaySec=10min
# If the server was off at 10:00, back up as soon as it's on again.
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now norn-backup.timer

  # ── 4. First backup + restore check ─────────────────────────────────────
  step "Running the first backup"
  if systemctl start norn-backup.service; then
    journalctl -u norn-backup.service -n 12 --no-pager -o cat
  else
    journalctl -u norn-backup.service -n 25 --no-pager -o cat
    echo "The first backup failed (log above). Fix it, then run: systemctl start norn-backup" >&2
    exit 1
  fi

  step "Restore check: restoring that backup into a throwaway database"
  "$DIR/bin/norn-restore-check"

  step "Done"
  echo "Next backup: $(systemctl show norn-backup.timer -p NextElapseUSecRealtime --value)"
  echo "Logs:        journalctl -u norn-backup"
  if [[ -n "$password" ]]; then
    echo
    printf '\033[1;33mRestic password (shown once):  %s\033[0m\n' "$password"
    echo "Save it in 1Password as \"Norn backups\", together with the endpoint, bucket name, and key ID + key."
    echo "Without it the backups can't be decrypted, even by you. To see it again: grep RESTIC_PASSWORD $DIR/backup.env"
  fi
}

restic() {
  docker run --rm -i --env-file "$DIR/backup.env" -v "$DIR/restic-cache:/root/.cache/restic" "$RESTIC_IMAGE" "$@"
}

main "$@"
