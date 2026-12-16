#!/usr/bin/env bash
set -euo pipefail

# NEXORA AI — Safe Restore with Explicit Confirmation
APP_DIR="${APP_DIR:-/opt/nexora-ai}"
BACKUP_TARGET="${1:-}"

if [ -z "$BACKUP_TARGET" ] || [ ! -d "$BACKUP_TARGET" ]; then
  echo "Penggunaan: bash deployment/scripts/restore.sh /var/backups/nexora-ai/nexora_backup_YYYYMMDD_HHMMSS"
  exit 1
fi

if [ ! -f "$BACKUP_TARGET/data.tar.gz" ]; then
  echo "ERROR: File data.tar.gz tidak ditemukan di $BACKUP_TARGET"
  exit 1
fi

echo "PERINGATAN: Restore akan menimpa folder $APP_DIR/data dari $BACKUP_TARGET"
read -r -p "Ketik 'RESTORE' untuk melanjutkan: " CONFIRM
if [ "$CONFIRM" != "RESTORE" ]; then
  echo "Restore dibatalkan."
  exit 0
fi

# Safety copy current data before overwriting
if [ -d "$APP_DIR/data" ]; then
  SAFETY="${APP_DIR}/data.before_restore_$(date +%Y%m%d_%H%M%S)"
  cp -a "$APP_DIR/data" "$SAFETY"
  echo "Salinan keamanan disimpan di: $SAFETY"
fi

tar -xzf "$BACKUP_TARGET/data.tar.gz" -C "$APP_DIR"
chmod 750 "$APP_DIR/data"

if systemctl is-active --quiet nexora 2>/dev/null; then
  systemctl restart nexora
fi

echo "Restore selesai. Periksa aplikasi dengan: bash deployment/scripts/health-check.sh"
