#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-3000}"

echo "=== NEXORA AI Health Check ==="
curl -fsS "http://127.0.0.1:${PORT}/api/health" && echo ""

echo "--- Resource Usage ---"
free -h || true
df -h / || true
uptime || true

if systemctl is-active --quiet nexora 2>/dev/null; then
  echo "--- Systemd Service ---"
  systemctl status nexora --no-pager -n 10 || true
fi

if command -v docker >/dev/null 2>&1 && docker ps --format '{{.Names}}' | grep -q '^nexora-ai$'; then
  echo "--- Docker Container ---"
  docker ps --filter name=nexora-ai
fi
