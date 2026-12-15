#!/usr/bin/env bash
# Revive sazon-hr-dgraph if it exited (OOM/crash). Safe to run from cron every 2m.
# Install on oracle-a1:
#   sudo cp /opt/hr-assist/deploy/watchdog-hr-dgraph.sh /usr/local/bin/
#   sudo chmod +x /usr/local/bin/watchdog-hr-dgraph.sh
#   echo '*/2 * * * * root /usr/local/bin/watchdog-hr-dgraph.sh >>/var/log/hr-dgraph-watchdog.log 2>&1' | sudo tee /etc/cron.d/hr-dgraph-watchdog
set -euo pipefail

COMPOSE_DIR="${COMPOSE_DIR:-/opt/hr-assist}"
NAME="${DGRAPH_CONTAINER:-sazon-hr-dgraph}"
LOG_TAG="hr-dgraph-watchdog"

status="$(docker inspect -f '{{.State.Status}}' "$NAME" 2>/dev/null || echo missing)"
if [[ "$status" == "running" ]]; then
  # Optional: confirm HTTP health from the web container network
  if docker exec Sazon-HR node -e 'fetch("http://dgraph:8080/health").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' 2>/dev/null; then
    exit 0
  fi
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) [$LOG_TAG] container up but health failed — restarting"
else
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) [$LOG_TAG] status=$status — starting"
fi

cd "$COMPOSE_DIR"
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d dgraph dgraph-zero
# Wait briefly for Alpha
for _ in 1 2 3 4 5 6 7 8 9 10; do
  if docker exec Sazon-HR node -e 'fetch("http://dgraph:8080/health").then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))' 2>/dev/null; then
    echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) [$LOG_TAG] healthy"
    exit 0
  fi
  sleep 3
done
echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) [$LOG_TAG] still unhealthy after start" >&2
exit 1
