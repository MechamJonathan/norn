#!/usr/bin/env bash
# Nightly backup (design §13.6, QR-BACKUP-01). Runs at 10:00 UTC (3 am in Denver) from
# norn-backup.timer, installed by deploy/server/install-backup.sh.
#
#   1. pg_dump the production database (custom format) to /opt/norn/backups/norn.dump
#   2. check the dump is readable (pg_restore --list), so a broken dump is never kept as "the backup"
#   3. restic encrypts it on the server and uploads it to the off-site bucket
#   4. retention: keep 14 daily + 8 weekly backups, delete the rest
#   5. on Sundays, restic checks a sample of the stored data
#
# The newest dump also stays on the server for quick restores. Logs: journalctl -u norn-backup
# Run it by hand any time:  systemctl start norn-backup && journalctl -u norn-backup -n 20

set -euo pipefail

readonly DIR=/opt/norn
readonly RESTIC_IMAGE=restic/restic:0.18.0

main() {
  exec 9>/run/norn-backup.lock
  flock -n 9 || { echo "A backup is already running."; exit 0; }
  cd "$DIR"
  install -d -m 700 "$DIR/backups"

  echo "Dumping the database"
  docker compose exec -T postgres pg_dump -U norn -d norn -Fc > "$DIR/backups/norn.dump.new"
  chmod 600 "$DIR/backups/norn.dump.new"
  docker compose exec -T postgres pg_restore --list < "$DIR/backups/norn.dump.new" > /dev/null
  mv "$DIR/backups/norn.dump.new" "$DIR/backups/norn.dump"
  echo "Dump OK: $(du -h "$DIR/backups/norn.dump" | cut -f1)"

  echo "Uploading (encrypted) with restic"
  # Streamed in, so restic needs no access to the server's folders.
  restic backup --tag nightly --host norn --stdin --stdin-filename norn.dump < "$DIR/backups/norn.dump"

  echo "Applying retention: 14 daily, 8 weekly"
  restic forget --tag nightly --host norn --keep-daily 14 --keep-weekly 8 --prune

  if [[ $(date -u +%u) == 7 ]]; then
    echo "Sunday: checking 5% of the stored data"
    restic check --read-data-subset=5%
  fi

  date -u +%Y-%m-%dT%H:%M:%SZ > "$DIR/backups/last-success"
  echo "Backup finished."
}

# restic runs from its official image, so the server needs nothing beyond Docker. Its settings
# (bucket, keys, repository password) are in /opt/norn/backup.env, root-only.
restic() {
  docker run --rm -i \
    --env-file "$DIR/backup.env" \
    -v "$DIR/restic-cache:/root/.cache/restic" \
    "$RESTIC_IMAGE" "$@"
}

main "$@"
