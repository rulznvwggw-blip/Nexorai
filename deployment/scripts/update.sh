#!/usr/bin/env bash
set -euo pipefail

# NEXORA AI — Safe Update with Backup & Rollback Snapshot
APP_DIR="${APP_DIR:-/opt/nexora-ai}"
MODE="${1:-native}"
cd "$APP_DIR"

echo "1. Membuat backup sebelum update..."
bash deployment/scripts/backup.sh

echo "2. Menyimpan snapshot build sebelumnya..."
if [ -d dist ]; then
  rm -rf dist.prev
  cp -a dist dist.prev
fi

if [ "$MODE" = "docker" ]; then
  echo "3. Rebuild & restart container Docker..."
  docker compose -f deployment/docker/docker-compose.yml up -d --build
else
  echo "3. Memasang dependency & build production..."
  npm ci
  npm run build
  echo "4. Restart service nexora..."
  systemctl restart nexora
fi

echo "5. Menjalankan health check..."
sleep 3
if bash deployment/scripts/health-check.sh; then
  echo "Update BERHASIL dan health check OK."
else
  echo "ERROR: Health check gagal setelah update! Jalankan: bash deployment/scripts/rollback.sh"
  exit 1
fi
