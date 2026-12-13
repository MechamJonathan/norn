#!/usr/bin/env bash
# Pull deploy (design §13.5): runs every minute on the VPS (norn-deploy.timer) and deploys the
# newest Norn build that CI published. Nothing logs in to the server to deploy, and no deploy key exists.
#
# What it does when a new build appears:
#   1. pulls both images for that commit (norn-api and norn-web, tagged with the commit SHA)
#   2. fetches that commit's compose file
#   3. runs database migrations (expand → migrate → contract keeps this safe, design §13.4)
#   4. restarts the containers on the new images
#   5. waits until https://<host>/api/v1/health/ready answers through Caddy
#
# Rollback (design §13.8): put an older commit SHA in /opt/norn/pin. Delete the file to follow main again.
# Logs:  journalctl -u norn-deploy        Installed by deploy/server/install.sh.

set -euo pipefail

readonly DIR=/opt/norn
readonly REGISTRY=ghcr.io/mechamjonathan
readonly RAW=https://raw.githubusercontent.com/MechamJonathan/norn

main() {
  # One deploy at a time: if the previous run is still going, skip this one.
  exec 9>/run/norn-deploy.lock
  flock -n 9 || exit 0

  cd "$DIR"
  local want current failed host
  want=$(wanted_version)
  current=$(env_value NORN_VERSION)
  [[ "$want" == "$current" ]] && exit 0

  # A build that already failed here isn't retried every minute. Push a fix, or delete the file to retry.
  failed=$(cat "$DIR/failed" 2>/dev/null || true)
  [[ "$want" == "$failed" ]] && exit 0

  echo "Deploying ${want:0:7} (running: ${current:0:7})"
  if ! deploy "$want"; then
    echo "$want" > "$DIR/failed"
    echo "Deploy of ${want:0:7} FAILED. Still running ${current:0:7} unless the restart got that far." >&2
    exit 1
  fi
  rm -f "$DIR/failed"

  host=$(env_value NORN_HOST)
  if wait_until_ready "${host:-nornboard.tech}"; then
    echo "Deployed ${want:0:7}: healthy."
  else
    echo "Deployed ${want:0:7}, but it isn't answering /api/v1/health/ready. Check: docker compose -f $DIR/compose.yaml logs" >&2
    exit 1
  fi

  # Keep two weeks of images for rollbacks; clear out older unused ones so the disk doesn't fill.
  docker image prune -af --filter "until=336h" >/dev/null || true
}

# The commit to run: a pin (rollback) wins, otherwise the newest build CI published for main.
wanted_version() {
  local sha
  if [[ -s "$DIR/pin" ]]; then
    sha=$(tr -d '[:space:]' < "$DIR/pin")
  else
    docker pull -q "$REGISTRY/norn-api:main" >/dev/null
    sha=$(docker image inspect -f '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$REGISTRY/norn-api:main")
  fi
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    echo "Not a commit SHA: '$sha'" >&2
    exit 1
  fi
  echo "$sha"
}

deploy() {
  local sha=$1
  docker pull -q "$REGISTRY/norn-api:$sha" >/dev/null
  docker pull -q "$REGISTRY/norn-web:$sha" >/dev/null
  curl -fsSL "$RAW/$sha/deploy/compose.prod.yaml" -o "$DIR/compose.yaml.new"
  mv "$DIR/compose.yaml.new" "$DIR/compose.yaml"

  # The new SHA is handed to compose directly; .env is only updated once the containers restart.
  NORN_VERSION=$sha docker compose up -d --wait postgres
  NORN_VERSION=$sha docker compose run --rm api migrate
  NORN_VERSION=$sha docker compose up -d --remove-orphans
  set_env_value NORN_VERSION "$sha"
}

# Through Caddy, the way a browser would arrive. The first deploy also waits for the HTTPS certificate.
wait_until_ready() {
  local host=$1
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 5 --resolve "$host:443:127.0.0.1" "https://$host/api/v1/health/ready" >/dev/null 2>&1; then
      return 0
    fi
    sleep 3
  done
  return 1
}

env_value() {
  sed -n "s/^$1=//p" "$DIR/.env" | tail -1
}

set_env_value() {
  if grep -q "^$1=" "$DIR/.env"; then
    sed -i "s/^$1=.*/$1=$2/" "$DIR/.env"
  else
    echo "$1=$2" >> "$DIR/.env"
  fi
}

main "$@"
