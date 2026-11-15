"""
Membuat database SiGura baru yang bersih untuk deploy.

Pakai:
  python buat_db.py                          -> membuat sigurame_produksi.db, password dibuat acak
  python buat_db.py nama_file.db             -> nama file lain
  ADMIN_PASSWORD=... VALIDATOR_PASSWORD=... python buat_db.py   -> password ditentukan sendiri

Isi database baru:
  - semua tabel (users, scans, konsultasi, pembayaran, penyakit, konten)
  - data penyakit awal dari penyakit_awal.json
  - 1 akun super admin  : admin@sigurame.id
  - 1 akun validator    : stevanikale@gmail.com
  - TANPA data contoh / riwayat scan / transaksi

File yang sudah ada TIDAK ditimpa.
Setelah jadi, upload ke server lalu ganti namanya menjadi sigurame.db
(atau arahkan lewat env SIGURA_DB=/path/ke/file.db).
"""

import os
import secrets
import sqlite3
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def main():
    nama = sys.argv[1] if len(sys.argv) > 1 else "sigurame_produksi.db"
    path = os.path.abspath(os.path.join(BASE_DIR, nama))
    if os.path.exists(path):
        sys.exit(f"[x] {path} sudah ada. Hapus dulu atau pakai nama lain.")

    pw_admin = os.environ.get("ADMIN_PASSWORD") or secrets.token_urlsafe(12)
    pw_validator = os.environ.get("VALIDATOR_PASSWORD") or secrets.token_urlsafe(12)
    for label, pw in (("ADMIN_PASSWORD", pw_admin), ("VALIDATOR_PASSWORD", pw_validator)):
        if len(pw) < 8:
            sys.exit(f"[x] {label} minimal 8 karakter.")

    # app.py membuat tabel + data awal + akun bawaan saat di-import (init_db)
    os.environ.update({
        "SIGURA_DB": path,
        "SIGURA_TANPA_MODEL": "1",
        "ADMIN_PASSWORD": pw_admin,
        "VALIDATOR_PASSWORD": pw_validator,
    })
    sys.path.insert(0, BASE_DIR)
    import app  # noqa: F401

    conn = sqlite3.connect(path)
    akun = conn.execute("SELECT email, role FROM users ORDER BY id").fetchall()
    penyakit = [r[0] for r in conn.execute("SELECT key FROM penyakit ORDER BY urutan")]
    conn.close()

    print(f"\n[OK] Database dibuat: {path}")
    print(f"     Data penyakit : {', '.join(penyakit)}")
    print(f"     Akun          : {len(akun)} ({', '.join(f'{e} [{r}]' for e, r in akun)})")
    print("\n  Simpan password ini di tempat aman (tidak ditampilkan lagi):")
    print(f"     Super admin : admin@sigurame.id     / {pw_admin}")
    print(f"     Validator   : stevanikale@gmail.com / {pw_validator}")
    print("\n  Nama dan email akun bisa diubah setelah login di halaman Profil.")


if __name__ == "__main__":
    main()
