"""
Perintah pengelolaan SiGura di server (dijalankan dari folder backend).

  python kelola.py buat-admin [email] [nama]   Buat super admin dengan kata sandi acak (ditampilkan sekali)
  python kelola.py reset-sandi <email>         Atur ulang kata sandi akun dengan kata sandi acak; semua sesinya dicabut
  python kelola.py tes-email <alamat>          Kirim email uji untuk memastikan pengaturan email benar
  python kelola.py cek-produksi                Periksa pengaturan penting sebelum rilis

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


def cek_produksi():
    """Daftar periksa rilis. Jalankan dengan variabel lingkungan produksi yang sama dengan server."""
    hasil = []
    env = os.environ
    hasil.append(("SIGURA_ENV=production", env.get("SIGURA_ENV") == "production"))
    hasil.append(("JWT_SECRET diisi (>= 32 karakter)", len(env.get("JWT_SECRET", "")) >= 32))
    xkey = env.get("XENDIT_SECRET_KEY", "")
    hasil.append(("Kunci Xendit mode LIVE (xnd_production_)", xkey.startswith("xnd_production_")))
    hasil.append(("XENDIT_WEBHOOK_TOKEN diisi", bool(env.get("XENDIT_WEBHOOK_TOKEN"))))
    hasil.append(("SIGURA_URL memakai https://", env.get("SIGURA_URL", "").startswith("https://")))
    hasil.append(("Pengaturan email aktif", '"aktif": true' in open(os.path.join(BASE_DIR, "pengaturan_email.json")).read()
                  if os.path.exists(os.path.join(BASE_DIR, "pengaturan_email.json")) else False))
    hasil.append(("File model lengkap", all(os.path.exists(os.path.join(BASE_DIR, "model", f)) for f in
                  ("final_mobilenetv2.keras", "final_resnet50.keras", "final_efficientnetb0.keras"))))
    print()
    for nama, ok in hasil:
        print(("  [OK]   " if ok else "  [BELUM] ") + nama)
    print()


if __name__ == "__main__":
    main()
