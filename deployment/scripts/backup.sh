#!/usr/bin/env bash
set -euo pipefail

# NEXORA AI — Timestamped Backup (never overwrites old backups, never exposes .env publicly)
APP_DIR="${APP_DIR:-/opt/nexora-ai}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/nexora-ai}"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
TARGET="${BACKUP_DIR}/nexora_backup_${TIMESTAMP}"

mkdir -p "$TARGET"
chmod 700 "$BACKUP_DIR" "$TARGET"

echo "Membuat backup ke: $TARGET"

# Backup runtime JSON store & encrypted VPS key metadata (protected chmod 600)
if [ -d "$APP_DIR/data" ]; then
  tar -czf "$TARGET/data.tar.gz" -C "$APP_DIR" data
  chmod 600 "$TARGET/data.tar.gz"
  echo " - Data aplikasi di-backup (data.tar.gz)"
fi

# Optional PostgreSQL dump if PGHOST is configured and pg_dump is available
if command -v pg_dump >/dev/null 2>&1 && [ -f "$APP_DIR/.env" ]; then
  if grep -q "^PGDATABASE=.\+" "$APP_DIR/.env" && grep -q "^PGPASSWORD=.\+" "$APP_DIR/.env"; then
    echo " - PostgreSQL terdeteksi; jalankan pg_dump manual atau via PGPASSFILE untuk dump terenkripsi."
  fi
fi

# Save non-secret manifest
cat > "$TARGET/manifest.txt" <<EOF
timestamp=${TIMESTAMP}
app_dir=${APP_DIR}
note=File .env tidak disertakan otomatis demi keamanan. Simpan salinan .env secara terenkripsi terpisah.
EOF

chmod 600 "$TARGET/manifest.txt"
echo "Backup selesai: $TARGET"
