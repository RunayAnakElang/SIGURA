"""
Perintah pengelolaan SiGura di server (dijalankan dari folder backend).

  python kelola.py buat-admin [email] [nama]   Buat super admin dengan kata sandi acak (ditampilkan sekali)
  python kelola.py reset-sandi <email>         Atur ulang kata sandi akun dengan kata sandi acak; semua sesinya dicabut
  python kelola.py tes-email <alamat>          Kirim email uji untuk memastikan pengaturan email benar
  python kelola.py cek-produksi                Periksa pengaturan penting sebelum rilis
  python kelola.py siapkan-produksi <tujuan.db> Buat database bersih untuk server dari SALINAN database ini:
                                               data penyakit, konten, akun admin & ahli dipertahankan;
                                               akun uji, scan, konsultasi, transaksi, dan log dihapus

Memakai database yang sama dengan server (SIGURA_DB bila diatur).
"""
import os
import secrets
import sqlite3
import sys
import time

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault("SIGURA_TANPA_MODEL", "1")   # perintah ini tidak perlu memuat model AI
os.environ.setdefault("SIGURA_JOB", "0")
sys.path.insert(0, BASE_DIR)


def sandi_acak():
    return secrets.token_urlsafe(12)


def main():
    if len(sys.argv) < 2 or sys.argv[1] in ("-h", "--help", "bantuan"):
        print(__doc__)
        return
    perintah = sys.argv[1]

    if perintah == "cek-produksi":
        cek_produksi()
        return
    if perintah == "siapkan-produksi":
        if len(sys.argv) < 3:
            print("Gunakan: python kelola.py siapkan-produksi <tujuan.db>")
            return
        siapkan_produksi(sys.argv[2])
        return

    import app as A
    from werkzeug.security import generate_password_hash
    conn = sqlite3.connect(A.DB_PATH)
    conn.row_factory = sqlite3.Row

    if perintah == "buat-admin":
        email = (sys.argv[2] if len(sys.argv) > 2 else "admin@sigurame.id").strip().lower()
        nama = sys.argv[3] if len(sys.argv) > 3 else "Admin SiGura"
        pw = sandi_acak()
        if conn.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
            conn.execute("UPDATE users SET role='admin', password_hash=?, token_versi=token_versi+1, email_verifikasi=1 "
                         "WHERE email=?", (generate_password_hash(pw), email))
            print(f"Akun {email} dijadikan super admin dengan kata sandi baru.")
        else:
            conn.execute("""INSERT INTO users (nama,email,password_hash,role,created_at,email_verifikasi)
                            VALUES (?,?,?,'admin',?,1)""", (nama, email, generate_password_hash(pw), A.now()))
            print(f"Super admin {email} dibuat.")
        conn.commit()
        print(f"\n  Kata sandi: {pw}\n  Simpan sekarang; kata sandi ini tidak ditampilkan lagi. Ganti setelah masuk.\n")

    elif perintah == "reset-sandi":
        if len(sys.argv) < 3:
            sys.exit("Gunakan: python kelola.py reset-sandi <email>")
        email = sys.argv[2].strip().lower()
        if not conn.execute("SELECT 1 FROM users WHERE email=?", (email,)).fetchone():
            sys.exit(f"Akun {email} tidak ditemukan.")
        pw = sandi_acak()
        conn.execute("UPDATE users SET password_hash=?, token_versi=token_versi+1 WHERE email=?",
                     (generate_password_hash(pw), email))
        conn.commit()
        print(f"\n  Kata sandi baru {email}: {pw}\n  Semua sesi lama akun ini sudah dicabut.\n")

    elif perintah == "tes-email":
        if len(sys.argv) < 3:
            sys.exit("Gunakan: python kelola.py tes-email <alamat>")
        cfg = A.email_cfg()
        if not cfg.get("aktif"):
            sys.exit("Email belum aktif. Buat backend/pengaturan_email.json dengan \"aktif\": true (lihat app.py bagian Email).")
        with A.app.app_context():
            A.kirim_email(sys.argv[2], "Email uji SiGura", ["Jika Anda menerima email ini, pengaturan email SiGura sudah benar."])
        time.sleep(15)
        r = conn.execute("SELECT status, galat FROM email_log WHERE ke=? ORDER BY id DESC LIMIT 1", (sys.argv[2],)).fetchone()
        print("Status:", dict(r) if r else "belum tercatat (cek backend/logs/sigura.log)")
    else:
        sys.exit(f"Perintah tidak dikenal: {perintah}\n{__doc__}")


def baca_env(path):
    """Isi os.environ dari file .env (tidak menimpa yang sudah ada)."""
    try:
        with open(path, encoding="utf-8") as f:
            for baris in f:
                baris = baris.strip()
                if baris and not baris.startswith("#") and "=" in baris:
                    k, v = baris.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    except OSError:
        pass


def cek_produksi():
    """Daftar periksa rilis. Membaca deploy/.env dan backend/.env seperti server."""
    baca_env(os.path.join(BASE_DIR, "..", "deploy", ".env"))
    baca_env(os.path.join(BASE_DIR, ".env"))
    hasil = []
    env = os.environ
    hasil.append(("SIGURA_ENV=production", env.get("SIGURA_ENV") == "production"))
    hasil.append(("JWT_SECRET diisi (>= 32 karakter)", len(env.get("JWT_SECRET", "")) >= 32))
    xkey = env.get("XENDIT_SECRET_KEY", "")
    hasil.append(("Kunci Xendit mode LIVE (xnd_production_)", xkey.startswith("xnd_production_")))
    hasil.append(("XENDIT_WEBHOOK_TOKEN diisi", bool(env.get("XENDIT_WEBHOOK_TOKEN"))))
    hasil.append(("SIGURA_URL memakai https://", env.get("SIGURA_URL", "").startswith("https://")))
    json_email = os.path.join(BASE_DIR, "pengaturan_email.json")
    hasil.append(("Pengaturan email aktif (SMTP_USER & SMTP_PASSWORD)",
                  bool(env.get("SMTP_USER") and env.get("SMTP_PASSWORD")) or
                  (os.path.exists(json_email) and '"aktif": true' in open(json_email).read())))
    # Akun admin/ahli tidak boleh memakai sandi bawaan
    db_path = env.get("SIGURA_DB") or os.path.join(BASE_DIR, "sigurame.db")
    bawaan = []
    if os.path.exists(db_path):
        from werkzeug.security import check_password_hash
        con = sqlite3.connect(db_path)
        for email, h in con.execute("SELECT email, password_hash FROM users WHERE role IN ('admin','validator')"):
            if check_password_hash(h, "admin123") or check_password_hash(h, "validator123"):
                bawaan.append(email)
        con.close()
    hasil.append(("Tidak ada akun admin/ahli bersandi bawaan" + (f" (masih: {', '.join(bawaan)})" if bawaan else ""), not bawaan))
    hasil.append(("Ada minimal 1 super admin", os.path.exists(db_path) and bool(
        sqlite3.connect(db_path).execute("SELECT 1 FROM users WHERE role='admin'").fetchone())))
    hasil.append(("File model lengkap", all(os.path.exists(os.path.join(BASE_DIR, "model", f)) for f in
                  ("final_mobilenetv2.keras", "final_resnet50.keras", "final_efficientnetb0.keras"))))
    print()
    for nama, ok in hasil:
        print(("  [OK]   " if ok else "  [BELUM] ") + nama)
    print()


def siapkan_produksi(tujuan):
    """Salin database ke `tujuan` lalu bersihkan data uji. Database asal tidak diubah."""
    sumber = os.environ.get("SIGURA_DB") or os.path.join(BASE_DIR, "sigurame.db")
    tujuan = os.path.abspath(tujuan)
    if os.path.exists(tujuan):
        print(f"[!] {tujuan} sudah ada. Hapus dulu atau pilih nama lain (tidak ditimpa).")
        return
    if os.path.abspath(sumber) == tujuan:
        print("[!] Tujuan tidak boleh sama dengan database asal.")
        return
    asal = sqlite3.connect(f"file:{sumber}?mode=ro", uri=True)
    baru = sqlite3.connect(tujuan)
    asal.backup(baru)   # salinan utuh & konsisten
    asal.close()
    c = baru.cursor()
    ada = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    for tabel in ("konsultasi_revisi", "konsultasi", "pembayaran", "tagihan", "scans",
                  "aktivitas", "token_sekali", "email_log"):
        if tabel in ada:
            c.execute(f"DELETE FROM {tabel}")
    c.execute("DELETE FROM users WHERE role NOT IN ('admin','validator')")
    c.execute("UPDATE users SET token_versi = token_versi + 1")   # semua sesi lama tidak berlaku di server
    baru.commit()
    baru.execute("VACUUM")
    ringkas = {t: baru.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0] for t in ("users", "penyakit", "konten", "scans")}
    akun = baru.execute("SELECT email, role FROM users ORDER BY role").fetchall()
    baru.close()
    print(f"[OK] Database produksi dibuat: {tujuan}")
    print(f"     {ringkas['users']} akun, {ringkas['penyakit']} penyakit, {ringkas['konten']} konten tersimpan, {ringkas['scans']} scan")
    for email, role in akun:
        print(f"     - {email} ({role})")
    print("     Jangan lupa ganti sandi bawaan: python kelola.py reset-sandi <email> (dengan SIGURA_DB menunjuk ke file ini).")


if __name__ == "__main__":
    main()
