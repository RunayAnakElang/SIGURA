#!/bin/bash
# Pulihkan SiGura dari backup. Uji sebulan sekali di server uji.
#   ./pulihkan.sh 2026-11-15_0215
set -euo pipefail
[ $# -eq 1 ] || { echo "Gunakan: $0 <tanggal_backup, mis. 2026-11-15_0215>"; ls "$(dirname "$0")/../backups" 2>/dev/null | sed -n 's/sigurame_\(.*\)\.db/  \1/p'; exit 1; }
APP="$(cd "$(dirname "$0")/.." && pwd)"
SUMBER="${SIGURA_BACKUP_DIR:-$APP/backups}"
DB="${SIGURA_DB:-$APP/backend/sigurame.db}"
UP="${SIGURA_UPLOADS:-$APP/backend/uploads}"
[ -f "$SUMBER/sigurame_$1.db" ] || { echo "Backup $1 tidak ditemukan"; exit 1; }
echo "Hentikan server dulu (sudo systemctl stop sigura). Lanjutkan? [y/N]"; read -r ya; [ "$ya" = "y" ] || exit 1
cp "$DB" "$DB.sebelum-pulih.$(date +%s)" 2>/dev/null || true
cp "$SUMBER/sigurame_$1.db" "$DB"
mv "$UP" "$UP.sebelum-pulih.$(date +%s)" 2>/dev/null || true
tar -xzf "$SUMBER/uploads_$1.tar.gz" -C "$(dirname "$UP")"
sqlite3 "$DB" "PRAGMA integrity_check;"
echo "Selesai. Jalankan lagi server: sudo systemctl start sigura"
