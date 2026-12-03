#!/usr/bin/env bash
# ZeroRelay — Gemini Web UI <-> AGY CLI Launcher
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RELAY_PORT="${RELAY_PORT:-8765}"
RELAY_HOST="${RELAY_HOST:-127.0.0.1}"

echo "=========================================================="
echo " Starting ZeroRelay: Gemini Web UI <-> AGY CLI Bridge"
echo " Relay Host: ${RELAY_HOST}:${RELAY_PORT}"
echo "=========================================================="

# Check if relay is already running on the port
if nc -z -w 1 "${RELAY_HOST}" "${RELAY_PORT}" 2>/dev/null; then
  echo "[+] Existing relay detected on ${RELAY_HOST}:${RELAY_PORT}. Reusing active relay."
  RELAY_PID=""
else
  echo "[+] Starting local relay server on ${RELAY_HOST}:${RELAY_PORT}..."
  python3 "${SCRIPT_DIR}/relay-server.py" --host "${RELAY_HOST}" --port "${RELAY_PORT}" &
  RELAY_PID=$!
  sleep 1
fi

cleanup() {
  if [ -n "${RELAY_PID:-}" ]; then
    echo -e "\n[*] Stopping local relay server (PID: ${RELAY_PID})..."
    kill "${RELAY_PID}" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

# Start AGY Bridge Node wrapper
echo "[+] Launching AGY CLI Bridge..."
WS_URL="ws://${RELAY_HOST}:${RELAY_PORT}" node "${SCRIPT_DIR}/agy-bridge.mjs" "$@"
