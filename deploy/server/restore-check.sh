#!/usr/bin/env bash
# Restore drill (design §13.6): "a backup you've never restored is just a hope."
# Downloads the newest off-site backup, restores it into a throwaway PostgreSQL container
# (never the real database), and prints what's inside. Production isn't touched.
#
# On the server:  /opt/norn/bin/norn-restore-check
# Run it after setting up backups, then once a month (the runbook's drill log records each run).

set -euo pipefail

readonly DIR=/opt/norn
readonly RESTIC_IMAGE=restic/restic:0.18.0
readonly SCRATCH=/opt/norn/restore-check
readonly CONTAINER=norn-restore-check

main() {
  trap cleanup EXIT
  install -d -m 700 "$SCRATCH"

  echo "Newest off-site backup:"
  restic snapshots --tag nightly --latest 1

  echo "Downloading and decrypting it"
  local dump="$SCRATCH/norn.dump"
  restic dump --tag nightly latest /norn.dump > "$dump"
  [[ -s "$dump" ]] || { echo "The backup has no norn.dump in it." >&2; exit 1; }

  echo "Restoring into a throwaway database"
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  docker run -d --name "$CONTAINER" --network none \
    -e POSTGRES_PASSWORD=throwaway -e POSTGRES_DB=norn postgres:17 >/dev/null
  for _ in $(seq 1 30); do
    docker exec "$CONTAINER" pg_isready -U postgres -d norn >/dev/null 2>&1 && break
    sleep 1
  done
  docker exec -i "$CONTAINER" pg_restore -U postgres -d norn --no-owner --no-acl --exit-on-error < "$dump"

  echo
  echo "Rows per table in the restored copy:"
  local tables table
  tables=$(psql_restored "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by 1")
  for table in $tables; do
    printf '  %-32s %s\n' "$table" "$(psql_restored "select count(*) from \"$table\"")"
  done
  echo
  echo "Newest Quest change in the restored copy: $(psql_restored "select coalesce(max(updated_at)::text, 'no Quests yet') from quests")"
  echo
  echo "Restore check PASSED: the backup downloads, decrypts, and restores."
}

psql_restored() {
  docker exec "$CONTAINER" psql -U postgres -d norn -At -c "$1"
}

restic() {
  docker run --rm -i \
    --env-file "$DIR/backup.env" \
    -v "$DIR/restic-cache:/root/.cache/restic" \
    "$RESTIC_IMAGE" "$@"
}

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$SCRATCH"
}

main "$@"
