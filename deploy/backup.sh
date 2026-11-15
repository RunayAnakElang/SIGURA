#!/bin/bash
# Backup harian SiGura: database (snapshot aman saat server jalan) + folder foto. Disimpan 14 hari.
# Pasang di cron (sebagai user sigura):   crontab -e   lalu tambahkan:
#   15 2 * * *  /home/sigura/sigura-main/deploy/backup.sh >> /home/sigura/backup.log 2>&1
# Salin juga folder backups ke tempat lain (Google Drive / server lain) secara berkala.
set -euo pipefail
APP="$(cd "$(dirname "$0")/.." && pwd)"
DB="${SIGURA_DB:-$APP/backend/sigurame.db}"
UP="${SIGURA_UPLOADS:-$APP/backend/uploads}"
TUJUAN="${SIGURA_BACKUP_DIR:-$APP/backups}"
TGL="$(date +%Y-%m-%d_%H%M)"
mkdir -p "$TUJUAN"
sqlite3 "$DB" ".backup '$TUJUAN/sigurame_$TGL.db'"
tar -czf "$TUJUAN/uploads_$TGL.tar.gz" -C "$(dirname "$UP")" "$(basename "$UP")"
find "$TUJUAN" -name 'sigurame_*.db' -mtime +14 -delete
find "$TUJUAN" -name 'uploads_*.tar.gz' -mtime +14 -delete
echo "[$(date)] backup selesai: $TGL"
