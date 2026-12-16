#!/usr/bin/env bash
set -euo pipefail

# NEXORA AI — Safe VPS Environment & Dependency Check/Installer (Ubuntu LTS)
APP_DIR="${APP_DIR:-/opt/nexora-ai}"
APP_USER="${APP_USER:-nexora}"

echo "=== NEXORA AI Install Check ==="
if [ -f /etc/os-release ]; then
  . /etc/os-release
  echo "OS: ${PRETTY_NAME:-unknown}"
fi

# Check RAM & Disk
echo "--- System Resources ---"
free -h || true
df -h / || true

# Create non-root user if missing
if ! id "$APP_USER" >/dev/null 2>&1; then
  echo "Membuat user non-root: $APP_USER"
  useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
else
  echo "User $APP_USER sudah ada, dilewati."
fi

# Create directories with safe permissions
mkdir -p "$APP_DIR" "$APP_DIR/data" /var/backups/nexora-ai
chown -R "$APP_USER:$APP_USER" "$APP_DIR" /var/backups/nexora-ai
chmod 750 "$APP_DIR/data"

# Detect Node.js 22+
if command -v node >/dev/null 2>&1; then
  echo "Node.js terdeteksi: $(node -v)"
else
  echo "Node.js belum terpasang. Memasang Node.js 22 LTS..."
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

# Detect Nginx (do not reinstall if present)
if command -v nginx >/dev/null 2>&1; then
  echo "Nginx sudah terpasang: $(nginx -v 2>&1)"
else
  echo "Nginx belum terpasang. Gunakan: apt-get install -y nginx"
fi

# Detect Docker (optional)
if command -v docker >/dev/null 2>&1; then
  echo "Docker terdeteksi: $(docker --version)"
else
  echo "Docker tidak terpasang (opsional untuk mode Native systemd)."
fi

# Detect PostgreSQL (optional)
if command -v psql >/dev/null 2>&1; then
  echo "PostgreSQL client terdeteksi: $(psql --version)"
fi

echo "Install check selesai. Pastikan .env sudah diisi sebelum menjalankan deploy.sh."
