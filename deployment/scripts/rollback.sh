#!/usr/bin/env bash
set -euo pipefail

# NEXORA AI — Application Rollback (does NOT force-downgrade database/data)
APP_DIR="${APP_DIR:-/opt/nexora-ai}"
cd "$APP_DIR"

if [ ! -d dist.prev ]; then
  echo "ERROR: Snapshot build sebelumnya (dist.prev) tidak ditemukan."
  exit 1
fi

echo "PERINGATAN: Rollback ini hanya mengembalikan build aplikasi (dist.prev)."
echo "Data & database tidak akan dihapus atau diturunkan versinya secara paksa."
read -r -p "Ketik 'ROLLBACK' untuk melanjutkan: " CONFIRM
if [ "$CONFIRM" != "ROLLBACK" ]; then
  echo "Rollback dibatalkan."
  exit 0
fi

rm -rf dist.failed
mv dist dist.failed
mv dist.prev dist

if systemctl is-active --quiet nexora 2>/dev/null; then
  systemctl restart nexora
fi

sleep 2
bash deployment/scripts/health-check.sh
echo "Rollback aplikasi selesai."
