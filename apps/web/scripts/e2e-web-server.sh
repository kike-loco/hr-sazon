#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."

kill_port() {
  local port="$1"
  local pids
  pids="$(lsof -ti :"$port" 2>/dev/null || true)"
  if [ -n "$pids" ]; then
    kill -9 $pids 2>/dev/null || true
  fi
}

for _ in 1 2 3 4 5; do
  kill_port 18088
  kill_port 3010
  sleep 0.15
  if ! lsof -ti :3010 >/dev/null 2>&1 && ! lsof -ti :18088 >/dev/null 2>&1; then
    break
  fi
done

MOCK_PORT="${E2E_WA_MOCK_PORT:-18088}"
node scripts/e2e-wa-mock.mjs &
MOCK_PID=$!
trap 'kill "$MOCK_PID" 2>/dev/null || true' EXIT

for _ in $(seq 1 50); do
  if curl -sf "http://127.0.0.1:${MOCK_PORT}/health" >/dev/null; then
    break
  fi
  sleep 0.1
done

rm -f data/e2e-store.json
BRIDGE_URL="http://127.0.0.1:${MOCK_PORT}"
export WHATSAPP_BRIDGE_URL="$BRIDGE_URL"
exec env WHATSAPP_BRIDGE_URL="$BRIDGE_URL" npm run start