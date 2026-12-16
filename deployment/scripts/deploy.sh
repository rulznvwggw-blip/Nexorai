#!/usr/bin/env bash
set -euo pipefail

# NEXORA AI — First-time Production Deploy (Native systemd OR Docker)
APP_DIR="${APP_DIR:-/opt/nexora-ai}"
MODE="${1:-native}" # native | docker
PORT="${PORT:-3000}"

cd "$APP_DIR"

if [ ! -f .env ]; then
  echo "ERROR: File .env belum ada. Salin deployment/.env.production.example ke .env dan isi nilainya."
  exit 1
fi
chmod 600 .env

# Validate required env variables without printing secret values
for var in NODE_ENV APP_URL API_KEY_PEPPER VPS_CREDENTIALS_SECRET; do
  if ! grep -q "^${var}=.\+" .env; then
    echo "WARNING: Variable ${var} kosong atau belum diisi di .env"
  fi
done

if [ "$MODE" = "docker" ]; then
  echo "=== Deploy mode: DOCKER ==="
  docker compose -f deployment/docker/docker-compose.yml up -d --build
else
  echo "=== Deploy mode: NATIVE SYSTEMD ==="
  npm ci
  npm run build
  cp deployment/systemd/nexora.service /etc/systemd/system/nexora.service
  systemctl daemon-reload
  systemctl enable nexora
  systemctl restart nexora
fi

sleep 3
echo "=== Verifikasi Health Check ==="
curl -fsS "http://127.0.0.1:${PORT}/api/health" && echo ""
echo "Deploy selesai. Pastikan Nginx & SSL sudah diarahkan ke port ${PORT}."
