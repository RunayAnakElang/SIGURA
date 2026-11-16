"""
SiGura - Backend Flask API
Jalankan (lokal):  python app.py   lalu buka  http://localhost:8000

Akun bawaan (dibuat otomatis saat pertama jalan, HANYA kalau email belum ada):
  Validator   : stevanikale@gmail.com / validator123   (atau env VALIDATOR_PASSWORD)
  Super admin : admin@sigurame.id     / admin123       (atau env ADMIN_PASSWORD)

Deploy (server):
  export SIGURA_ENV=production
  export JWT_SECRET="string-acak-panjang"        # wajib di production
  export ADMIN_PASSWORD="..." VALIDATOR_PASSWORD="..."
  gunicorn -w 1 --threads 4 -b 0.0.0.0:5000 app:app
  (1 worker saja: 3 model Keras dimuat per worker dan butuh RAM besar)
"""

import base64
import hashlib
import hmac
import html as htmllib
import re
import json
import logging
import logging.handlers
import os
import random
import secrets
import smtplib
import sqlite3
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from email.message import EmailMessage
from datetime import datetime, timedelta, timezone
from functools import wraps
from io import BytesIO

import numpy as np
from collections import defaultdict, deque
from flask import Flask, g, has_request_context, jsonify, redirect, request, send_from_directory
from flask_cors import CORS
from flask_jwt_extended import (
    JWTManager, create_access_token, get_jwt_identity,
    jwt_required, verify_jwt_in_request,
)
from PIL import Image, ImageDraw, ImageOps, UnidentifiedImageError
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

# =========================================================
# Konfigurasi
# =========================================================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def baca_env_file(path):
    """Isi os.environ dari file .env (KEY=nilai per baris). Env yang sudah ada tidak ditimpa."""
    try:
        with open(path, encoding="utf-8") as f:
            for baris in f:
                baris = baris.strip()
                if baris and not baris.startswith("#") and "=" in baris:
                    k, v = baris.split("=", 1)
                    os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))
    except OSError:
        pass


baca_env_file(os.path.join(BASE_DIR, ".env"))   # untuk lokal: backend/.env (lihat .env.contoh)

# Bisa dipindah lewat env (misalnya ke disk/volume permanen di server)
DB_PATH = os.environ.get("SIGURA_DB") or os.path.join(BASE_DIR, "sigurame.db")
UPLOAD_DIR = os.environ.get("SIGURA_UPLOADS") or os.path.join(BASE_DIR, "uploads")
MODEL_DIR = os.path.join(BASE_DIR, "model")   # taruh 3 file .keras hasil training tim di sini

IMG_SIZE = (224, 224)          # HARUS sama dengan ukuran input saat training
MAX_SIZE = 5 * 1024 * 1024     # 5 MB
ALLOWED_MIME = {"image/jpeg", "image/png"}

# Kelas yang bisa dideteksi model.
# Urutan HARUS sama dengan output model: index 0 = sehat, 1 = jamur, 2 = parasit (BUKAN urut abjad).
# Nama = key di frontend/asset/js/data.js
CLASSES = ["sehat", "jamur", "parasit"]

# Data penyakit (ensiklopedia) disimpan di tabel `penyakit` dan dikelola admin.
# Isi awal diambil dari file penyakit_awal.json saat database pertama dibuat.
PENYAKIT_AWAL_PATH = os.path.join(BASE_DIR, "penyakit_awal.json")
FIELD_LIST = ("gejala", "penyebab", "pencegahan", "penanganan")
TIPS_SEHAT_LAMA = ["Pertahankan kualitas air: ganti sebagian air secara rutin dan buang sisa pakan.",
                   "Beri pakan sesuai kebutuhan, jangan berlebihan.",
                   "Pantau ikan secara berkala dan scan ulang bila muncul perubahan warna atau luka."]

# Layanan validasi berbayar (BR-03).
# Gateway pembayaran dipilih otomatis dari key yang diisi di .env:
#   XENDIT_SECRET_KEY -> Xendit Invoice, MIDTRANS_SERVER_KEY -> Midtrans Snap, kosong semua -> simulasi.
TARIF_VALIDASI = 25000
MIDTRANS_SERVER_KEY = os.environ.get("MIDTRANS_SERVER_KEY", "").strip()
MIDTRANS_CLIENT_KEY = os.environ.get("MIDTRANS_CLIENT_KEY", "").strip()
MIDTRANS_PRODUCTION = os.environ.get("MIDTRANS_PRODUCTION", "0").lower() in ("1", "true", "ya")
MIDTRANS_AKTIF = bool(MIDTRANS_SERVER_KEY and MIDTRANS_CLIENT_KEY)
MIDTRANS_API = "https://api.midtrans.com" if MIDTRANS_PRODUCTION else "https://api.sandbox.midtrans.com"
MIDTRANS_SNAP = "https://app.midtrans.com" if MIDTRANS_PRODUCTION else "https://app.sandbox.midtrans.com"
# Pilihan metode di SiGura -> kanal pembayaran yang ditampilkan di popup Midtrans
MIDTRANS_KANAL = {
    "qris": ["other_qris", "gopay"],
    "transfer": ["bca_va", "bni_va", "bri_va", "permata_va", "echannel", "cimb_va", "other_va"],
    "ewallet": ["gopay", "shopeepay"],
}
XENDIT_SECRET_KEY = os.environ.get("XENDIT_SECRET_KEY", "").strip()
XENDIT_WEBHOOK_TOKEN = os.environ.get("XENDIT_WEBHOOK_TOKEN", "").strip()
XENDIT_API = "https://api.xendit.co"
# Pilihan metode di SiGura -> metode yang ditampilkan di halaman tagihan Xendit
XENDIT_KANAL = {
    "qris": ["QRIS"],
    "transfer": ["BCA", "BNI", "BRI", "MANDIRI", "PERMATA", "BSI", "BJB", "CIMB"],
    "ewallet": ["OVO", "DANA", "SHOPEEPAY", "LINKAJA", "ASTRAPAY"],
}
GATEWAY = "xendit" if XENDIT_SECRET_KEY else "midtrans" if MIDTRANS_AKTIF else "simulasi"
METODE_BAYAR = {"qris": "QRIS", "transfer": "Transfer bank", "ewallet": "E-wallet"}
ESTIMASI_VALIDASI = "Maksimal 1×24 jam pada hari kerja"
# Klaim konsultasi: validator yang sedang mengerjakan "mengunci" konsultasi supaya tidak dijawab dua orang.
# Klaim lepas sendiri kalau tidak diperbarui selama KLAIM_MENIT (misalnya validator menutup browser).
KLAIM_MENIT = 30

# Batas waktu jawaban ahli (janji layanan). Admin diperingatkan di jam ke-PERINGATAN_JAM.
BATAS_JAWAB_JAM = 24
PERINGATAN_JAM = 20

KETENTUAN_VALIDASI = [
    "Validasi dilakukan oleh ahli kesehatan ikan berdasarkan foto dan catatan yang Anda kirimkan.",
    "Hasil validasi berupa diagnosis, tingkat keparahan, dan rekomendasi penanganan khusus.",
    f"Jika ahli belum menjawab dalam {BATAS_JAWAB_JAM} jam setelah pembayaran, Anda dapat mengajukan pengembalian dana penuh.",
    "Biaya tidak dapat dikembalikan setelah validasi selesai.",
    "Untuk kasus berat, ahli dapat menyarankan pemeriksaan langsung di kolam.",
]

# Pengaturan email ada di file pengaturan_email.json (lihat bagian Email)
EMAIL_CFG_PATH = os.path.join(BASE_DIR, "pengaturan_email.json")

ROLES = ("pembudidaya", "validator", "admin")   # admin = super admin
DUMMY_DOMAIN = "@contoh.sigurame"   # akun pembudidaya untuk data contoh

# SIGURA_ENV=production saat deploy: debug mati, data contoh mati, JWT_SECRET wajib
PRODUCTION = os.environ.get("SIGURA_ENV", "dev").lower() == "production"

os.makedirs(UPLOAD_DIR, exist_ok=True)


def jwt_secret():
    """Rahasia untuk menandatangani token login. Kalau bocor, siapa pun bisa memalsukan token admin."""
    s = os.environ.get("JWT_SECRET")
    if s:
        return s
    if PRODUCTION:
        raise RuntimeError("SIGURA_ENV=production tapi JWT_SECRET belum diisi. "
                           "Isi dengan string acak panjang, misalnya: python -c \"import secrets;print(secrets.token_hex(32))\"")
    # Lokal: buat sekali lalu simpan di file (tidak ikut ke Git)
    path = os.path.join(BASE_DIR, ".jwt_secret")
    try:
        with open(path) as f:
            return f.read().strip()
    except OSError:
        s = secrets.token_hex(32)
        with open(path, "w") as f:
            f.write(s)
        return s


app = Flask(__name__)
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)   # di belakang nginx / hosting (https)
app.config["MAX_CONTENT_LENGTH"] = MAX_SIZE + 1024 * 1024
app.json.sort_keys = False   # pertahankan urutan data (misalnya urutan penyakit)
app.config["JWT_SECRET_KEY"] = jwt_secret()
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(days=7)
# Frontend dilayani dari server yang sama, jadi CORS hanya perlu untuk pengembangan (Live Server)
# Produksi: frontend & API satu domain, jadi CORS tidak dibuka kecuali CORS_ORIGINS diisi.
# Lokal: dibuka untuk Live Server (port 5500).
_cors = os.environ.get("CORS_ORIGINS", "").strip()
if _cors or not PRODUCTION:
    CORS(app, origins=(_cors or "*").split(","))
jwt = JWTManager(app)

# ---------- Log error ke file (berputar, maks 5 x 2 MB) ----------
LOG_DIR = os.environ.get("SIGURA_LOGS") or os.path.join(BASE_DIR, "logs")
os.makedirs(LOG_DIR, exist_ok=True)
_log_file = logging.handlers.RotatingFileHandler(os.path.join(LOG_DIR, "sigura.log"), maxBytes=2_000_000,
                                                 backupCount=5, encoding="utf-8")
_log_file.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
log = logging.getLogger("sigura")
log.setLevel(logging.INFO)
log.addHandler(_log_file)


def base_url():
    """Alamat publik aplikasi (untuk tautan email & foto). Bisa dipakai di luar request (job latar)."""
    url = os.environ.get("SIGURA_URL") or email_cfg().get("url_web")
    if not url and has_request_context():
        url = request.host_url
    return (url or "http://localhost:8000").rstrip("/")


def tanda_foto(nama, exp):
    return hmac.new(app.config["JWT_SECRET_KEY"].encode(), f"{nama}:{exp}".encode(), hashlib.sha256).hexdigest()[:32]


def url_foto(nama):
    """URL foto bertanda tangan, berlaku 7 hari (dibulatkan per hari supaya bisa di-cache browser)."""
    exp = (int(time.time()) // 86400 + 8) * 86400
    return f"{base_url()}/uploads/{nama}?e={exp}&t={tanda_foto(nama, exp)}"


# =========================================================
# Database (SQLite, file sigurame.db dibuat otomatis)
# =========================================================
SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'pembudidaya',   -- pembudidaya | validator | admin
  lokasi TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS scans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  image_path TEXT NOT NULL,
  label TEXT NOT NULL,
  confidence REAL NOT NULL,
  demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS konsultasi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER UNIQUE NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  catatan_user TEXT,
  status TEXT NOT NULL DEFAULT 'menunggu_bayar', -- menunggu_bayar | menunggu | selesai
  diagnosis TEXT,
  keparahan TEXT,                             -- ringan | sedang | berat
  pesan TEXT,
  validator_id INTEGER REFERENCES users(id),
  validator_nama TEXT,
  dikirim TEXT NOT NULL,
  divalidasi TEXT,
  dibaca INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS penyakit (
  key TEXT PRIMARY KEY,                       -- sama dengan label model (sehat, jamur, parasit, ...)
  urutan INTEGER NOT NULL DEFAULT 0,
  bisa_scan INTEGER NOT NULL DEFAULT 0,       -- 1 = termasuk kelas model
  data TEXT NOT NULL,                         -- JSON: nama, kategori, latin, ringkasan, gejala, ...
  diubah TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS pembayaran (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER UNIQUE NOT NULL REFERENCES scans(id) ON DELETE CASCADE,
  kode TEXT UNIQUE NOT NULL,                  -- ID transaksi
  jumlah INTEGER NOT NULL,
  metode TEXT,
  status TEXT NOT NULL DEFAULT 'menunggu',    -- menunggu | gagal | lunas
  dibuat TEXT NOT NULL,
  dibayar TEXT
);
CREATE TABLE IF NOT EXISTS konten (
  key TEXT PRIMARY KEY,                       -- misalnya "beranda.hero.judul" (lihat atribut data-konten di HTML)
  nilai TEXT NOT NULL,
  diubah TEXT NOT NULL,
  diubah_oleh TEXT
);
-- Semua tagihan (termasuk yang dibatalkan saat ganti metode). Sengaja TIDAK terhubung ke scans/users
-- dengan cascade: catatan keuangan tetap ada walaupun riwayat scan atau akun dihapus (data pribadi dikosongkan).
CREATE TABLE IF NOT EXISTS tagihan (
  kode TEXT PRIMARY KEY,
  scan_id INTEGER,
  user_id INTEGER,
  nama TEXT,
  email TEXT,
  jumlah INTEGER NOT NULL,
  metode TEXT,
  gateway TEXT,
  ref_gateway TEXT,
  status TEXT NOT NULL DEFAULT 'menunggu',    -- menunggu | lunas | gagal | dibatalkan | perlu_refund | refund_diminta | dikembalikan
  dibuat TEXT NOT NULL,
  dibayar TEXT,
  diperbarui TEXT,
  catatan TEXT
);
CREATE INDEX IF NOT EXISTS tagihan_ref ON tagihan(ref_gateway);
CREATE INDEX IF NOT EXISTS tagihan_scan ON tagihan(scan_id);
-- Log aktivitas: aksi admin, jejak transaksi & konsultasi (dibuat, dibayar, diklaim, dijawab, dibaca, refund)
CREATE TABLE IF NOT EXISTS aktivitas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  waktu TEXT NOT NULL,
  aktor_id INTEGER,
  aktor_nama TEXT,
  jenis TEXT NOT NULL,
  target TEXT,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS aktivitas_target ON aktivitas(target);
-- Versi lama jawaban validator (saat jawaban diperbarui)
CREATE TABLE IF NOT EXISTS konsultasi_revisi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  scan_id INTEGER NOT NULL,
  diagnosis TEXT, keparahan TEXT, pesan TEXT, validator_nama TEXT,
  waktu TEXT NOT NULL
);
-- Token sekali pakai: reset kata sandi & verifikasi email (yang disimpan hanya hash-nya)
CREATE TABLE IF NOT EXISTS token_sekali (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  jenis TEXT NOT NULL,                        -- reset | verifikasi
  kedaluwarsa TEXT NOT NULL,
  dipakai INTEGER NOT NULL DEFAULT 0
);
-- Riwayat versi data penyakit & konten web (untuk "kembalikan versi sebelumnya")
CREATE TABLE IF NOT EXISTS riwayat_versi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jenis TEXT NOT NULL,                        -- penyakit | konten
  kunci TEXT NOT NULL,
  data TEXT,                                  -- isi SEBELUM diubah (NULL = belum ada / bawaan)
  waktu TEXT NOT NULL,
  oleh TEXT
);
-- Status pengiriman email
CREATE TABLE IF NOT EXISTS email_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ke TEXT, subjek TEXT, status TEXT, percobaan INTEGER, galat TEXT, waktu TEXT
);
"""


def db():
    if "db" not in g:
        g.db = sqlite3.connect(DB_PATH)
        g.db.row_factory = sqlite3.Row
        g.db.execute("PRAGMA foreign_keys = ON")
    return g.db


@app.teardown_appcontext
def close_db(_):
    conn = g.pop("db", None)
    if conn:
        conn.close()


def now(offset_hours=0):
    return (datetime.now(timezone.utc) - timedelta(hours=offset_hours)).isoformat()


def batas_jawab(dikirim):
    """Waktu paling lambat ahli menjawab (ISO)."""
    if not dikirim:
        return None
    return (datetime.fromisoformat(dikirim) + timedelta(hours=BATAS_JAWAB_JAM)).isoformat()


def kode_transaksi():
    return "TRX-" + datetime.now().strftime("%Y%m%d") + "-" + uuid.uuid4().hex[:6].upper()


def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.executescript(SCHEMA)
    # --- Penyesuaian database versi lama ---
    for tabel, kolom in [("konsultasi", "validator_nama TEXT"), ("pembayaran", "gateway TEXT"),
                         ("pembayaran", "snap_token TEXT"), ("pembayaran", "snap_url TEXT"),
                         ("pembayaran", "ref_gateway TEXT"),
                         ("konsultasi", "klaim_oleh INTEGER REFERENCES users(id)"), ("konsultasi", "klaim_waktu TEXT"),
                         ("konsultasi", "diperbarui TEXT"), ("konsultasi", "peringatan_terkirim INTEGER NOT NULL DEFAULT 0"),
                         ("konsultasi", "refund_alasan TEXT"),
                         # Minta info tambahan: batas 24 jam dijeda selama menunggu jawaban pembudidaya
                         ("konsultasi", "info_status TEXT"),          # NULL | diminta | dijawab
                         ("konsultasi", "info_tanya TEXT"), ("konsultasi", "info_tanya_waktu TEXT"),
                         ("konsultasi", "info_tanya_oleh TEXT"),
                         ("konsultasi", "info_jawab TEXT"), ("konsultasi", "info_foto TEXT"),
                         ("konsultasi", "info_jawab_waktu TEXT"),
                         ("users", "token_versi INTEGER NOT NULL DEFAULT 0"),
                         ("users", "email_verifikasi INTEGER NOT NULL DEFAULT 0"),
                         # Profil ahli (validator) yang tampil ke pembudidaya
                         ("users", "spesialisasi TEXT"), ("users", "bio TEXT"),
                         ("scans", "checklist TEXT")]:
        try:
            conn.execute(f"ALTER TABLE {tabel} ADD COLUMN {kolom}")
        except sqlite3.OperationalError:
            pass   # kolom sudah ada
    # Istilah layanan diseragamkan menjadi "Tanya ahli" (hanya mengganti kalimat bawaan yang persis sama)
    conn.execute("""UPDATE penyakit SET data = REPLACE(data, ?, ?) WHERE data LIKE ?""",
                 ("penyuluh dapat memilih diagnosis ini saat validasi.",
                  "gunakan Tanya ahli agar ahli dapat memastikannya.",
                  "%penyuluh dapat memilih diagnosis ini saat validasi.%"))
    # Tips perawatan ikan sehat diperbarui (hanya kalau isinya masih bawaan lama)
    r = conn.execute("SELECT data FROM penyakit WHERE key='sehat'").fetchone()
    if r:
        d = json.loads(r[0])
        if d.get("penanganan") == TIPS_SEHAT_LAMA:
            d["penanganan"] = json.load(open(PENYAKIT_AWAL_PATH, encoding="utf-8"))["sehat"]["penanganan"]
            conn.execute("UPDATE penyakit SET data=? WHERE key='sehat'", (json.dumps(d, ensure_ascii=False),))
    # Istilah "penyuluh" diganti "ahli" (dokter hewan / ahli kesehatan ikan)
    for tabel, kolom in (("penyakit", "data"), ("konten", "nilai")):
        conn.execute(f"UPDATE {tabel} SET {kolom} = REPLACE(REPLACE(REPLACE({kolom}, 'penyuluh perikanan', 'ahli kesehatan ikan'), "
                     f"'penyuluh', 'ahli'), 'Penyuluh', 'Ahli') WHERE {kolom} LIKE '%enyuluh%'")
    conn.commit()
    # Akun yang sudah ada sebelum fitur verifikasi email dianggap terverifikasi
    if not conn.execute("SELECT 1 FROM aktivitas WHERE jenis='migrasi_verifikasi'").fetchone():
        conn.execute("UPDATE users SET email_verifikasi=1")
        conn.execute("INSERT INTO aktivitas (waktu,jenis,detail) VALUES (?,?,?)", (now(), "migrasi_verifikasi", "akun lama ditandai terverifikasi"))
    # Pembayaran lama dicatat juga di tabel tagihan
    conn.execute("""INSERT OR IGNORE INTO tagihan (kode,scan_id,user_id,nama,email,jumlah,metode,gateway,ref_gateway,status,dibuat,dibayar)
                    SELECT p.kode, p.scan_id, s.user_id, u.nama, u.email, p.jumlah, p.metode, COALESCE(p.gateway,'simulasi'),
                           p.ref_gateway, p.status, p.dibuat, p.dibayar
                    FROM pembayaran p JOIN scans s ON s.id = p.scan_id JOIN users u ON u.id = s.user_id""")
    # Label lama (6 kelas) -> 3 kelas
    for lama, baru in [("bercak_merah", "bakteri"), ("perut_kembung", "bakteri")]:
        conn.execute("UPDATE scans SET label=? WHERE label=?", (baru, lama))
        conn.execute("UPDATE konsultasi SET diagnosis=? WHERE diagnosis=?", (baru, lama))
    # Konsultasi lama dianggap sudah dibayar
    for (sid,) in conn.execute("""SELECT k.scan_id FROM konsultasi k
                                  LEFT JOIN pembayaran p ON p.scan_id = k.scan_id
                                  WHERE p.id IS NULL AND k.status != 'menunggu_bayar'""").fetchall():
        conn.execute("INSERT INTO pembayaran (scan_id,kode,jumlah,metode,status,dibuat,dibayar) VALUES (?,?,?,?,?,?,?)",
                     (sid, kode_transaksi(), TARIF_VALIDASI, "qris", "lunas", now(), now()))
    # --- Data penyakit awal ---
    if not conn.execute("SELECT 1 FROM penyakit LIMIT 1").fetchone():
        try:
            with open(PENYAKIT_AWAL_PATH, encoding="utf-8") as f:
                awal = json.load(f)
        except (OSError, ValueError):
            awal = {}
        for i, (key, d) in enumerate(awal.items()):
            bisa = 1 if key in CLASSES else 0
            d = {k: v for k, v in d.items() if k != "bisaScan"}
            conn.execute("INSERT INTO penyakit (key,urutan,bisa_scan,data,diubah) VALUES (?,?,?,?,?)",
                         (key, i, bisa, json.dumps(d, ensure_ascii=False), now()))
    # --- Kelas model baru (misalnya parasit) ditambahkan ke data penyakit yang sudah ada ---
    try:
        with open(PENYAKIT_AWAL_PATH, encoding="utf-8") as f:
            awal = json.load(f)
    except (OSError, ValueError):
        awal = {}
    for key in CLASSES:
        if key in awal and not conn.execute("SELECT 1 FROM penyakit WHERE key=?", (key,)).fetchone():
            d = {k: v for k, v in awal[key].items() if k != "bisaScan"}
            conn.execute("INSERT INTO penyakit (key,urutan,bisa_scan,data,diubah) VALUES (?,?,1,?,?)",
                         (key, CLASSES.index(key), json.dumps(d, ensure_ascii=False), now()))
    # Tandai ulang mana yang termasuk kelas model (bakteri sekarang bukan kelas model)
    conn.execute("UPDATE penyakit SET bisa_scan=0")
    for i, key in enumerate(CLASSES):
        conn.execute("UPDATE penyakit SET bisa_scan=1, urutan=? WHERE key=?", (i, key))
    # --- Akun bawaan ---
    # Lokal: dibuat dengan sandi bawaan supaya mudah dicoba.
    # Produksi: TIDAK dibuat otomatis; buat admin pertama dengan `python kelola.py buat-admin` (sandi acak).
    akun = [("Dr. drh. Nusdianto Triakoso, M.P.", "stevanikale@gmail.com", os.environ.get("VALIDATOR_PASSWORD"),
             "validator123", "validator", "Surabaya"),
            ("Admin SiGura", "admin@sigurame.id", os.environ.get("ADMIN_PASSWORD"), "admin123", "admin", None)]
    for nama, email, pw_env, pw_bawaan, role, lokasi in akun:
        u = conn.execute("SELECT password_hash FROM users WHERE email=?", (email,)).fetchone()
        if not u and (pw_env or not PRODUCTION):
            conn.execute("""INSERT INTO users (nama,email,password_hash,role,lokasi,created_at,email_verifikasi)
                            VALUES (?,?,?,?,?,?,1)""",
                         (nama, email, generate_password_hash(pw_env or pw_bawaan), role, lokasi, now()))
    # Tolak server jalan di produksi kalau masih ada akun dengan sandi bawaan
    for email, h in conn.execute("SELECT email, password_hash FROM users WHERE role IN ('admin','validator')").fetchall():
        if check_password_hash(h, "admin123") or check_password_hash(h, "validator123"):
            if PRODUCTION:
                conn.close()
                raise RuntimeError(f"Akun {email} masih memakai kata sandi bawaan. Ganti dulu dengan: "
                                   f"python kelola.py reset-sandi {email}")
            print(f"[!] PERINGATAN: akun {email} masih memakai kata sandi bawaan. Ganti sebelum deploy!")
    if PRODUCTION and not conn.execute("SELECT 1 FROM users WHERE role='admin'").fetchone():
        print("[!] Belum ada super admin. Buat dengan: python kelola.py buat-admin")
    conn.commit()
    conn.close()


# =========================================================
# Model: ensemble 3 model Keras (soft voting), dibuat oleh Renata.
# Taruh ketiga file di folder backend/model/:
#   final_mobilenetv2.keras, final_resnet50.keras, final_efficientnetb0.keras
# Kalau file belum lengkap atau TensorFlow belum terpasang, backend jalan di mode demo (hasil acak).
# =========================================================
MODEL_FILES = {
    "mobilenetv2": ("final_mobilenetv2.keras", "mobilenet_v2"),
    "resnet50": ("final_resnet50.keras", "resnet50"),
    "efficientnetb0": ("final_efficientnetb0.keras", "efficientnet"),
}

models = {}          # nama -> (model, fungsi preprocess)
model_jenis = "demo"
model_lock = threading.Lock()   # satu prediksi dalam satu waktu (aman untuk gunicorn --threads)


def muat_model():
    global model_jenis
    if os.environ.get("SIGURA_TANPA_MODEL"):   # dipakai buat_db.py (tidak perlu memuat model)
        return
    hilang = [f for f, _ in MODEL_FILES.values() if not os.path.exists(os.path.join(MODEL_DIR, f))]
    if hilang:
        print("[!] File model belum ada di backend/model/: " + ", ".join(hilang))
        print("[!] Mode demo aktif (hasil acak).")
        return
    try:
        import tensorflow as tf
        from tensorflow.keras import applications as apps
    except ImportError:
        print("[!] TensorFlow belum terpasang: pip install tensorflow==2.21.0  (mode demo aktif)")
        return
    for nama, (file, modul) in MODEL_FILES.items():
        path = os.path.join(MODEL_DIR, file)
        m = tf.keras.models.load_model(path, compile=False)   # dimuat SEKALI saat server start
        models[nama] = (m, getattr(apps, modul).preprocess_input)
        print(f"[OK] Model dimuat: {file}")
    model_jenis = "ensemble"


muat_model()


# ---------- Penyaring: foto ini ikan atau bukan? ----------
# Model penyakit hanya mengenal 3 kelas, jadi gambar apa pun (kertas, wajah, logo) tetap dipaksa
# jadi sehat/jamur/parasit. Sebelum itu, foto dicek dulu dengan MobileNetV2 ImageNet (1000 objek,
# 16 di antaranya jenis ikan). Bobot (~14 MB) diunduh otomatis sekali ke ~/.keras/models.
# Matikan dengan env SIGURA_CEK_IKAN=0.
KELAS_IKAN_IMAGENET = [0, 1, 2, 3, 4, 5, 6, 389, 390, 391, 392, 393, 394, 395, 396, 397]
BATAS_SKOR_IKAN = float(os.environ.get("SIGURA_BATAS_IKAN", 0.05))
penyaring = None


def muat_penyaring():
    global penyaring
    if os.environ.get("SIGURA_TANPA_MODEL") or os.environ.get("SIGURA_CEK_IKAN") == "0":
        return
    try:
        from tensorflow.keras.applications import mobilenet_v2
        penyaring = (mobilenet_v2.MobileNetV2(weights="imagenet"), mobilenet_v2.preprocess_input)
        print("[OK] Penyaring 'ikan / bukan ikan' dimuat")
    except Exception as e:   # TensorFlow belum terpasang / tidak ada internet saat unduh bobot
        print(f"[!] Penyaring ikan tidak aktif ({e.__class__.__name__}). Semua foto langsung diproses model.")


def cek_ikan(img):
    """True kalau foto kemungkinan berisi ikan. Sengaja longgar supaya foto gurame asli tidak ditolak."""
    if not penyaring:
        return True
    m, prep = penyaring
    x = np.asarray(img.convert("RGB").resize(IMG_SIZE), dtype=np.float32)[None, ...]
    with model_lock:
        p = m.predict(prep(x), verbose=0)[0]
    skor = float(p[KELAS_IKAN_IMAGENET].sum())
    peringkat = int((p > p[KELAS_IKAN_IMAGENET].max()).sum()) + 1   # peringkat kelas ikan tertinggi
    print(f"[penyaring] skor ikan {skor:.3f}, peringkat {peringkat}")
    return skor >= BATAS_SKOR_IKAN or peringkat <= 10


muat_penyaring()


def siapkan_gambar(img):
    """RGB, 224x224 NEAREST (sama dengan keras load_img saat training), float32 0-255, bentuk (1,224,224,3)."""
    img = img.convert("RGB").resize(IMG_SIZE, Image.NEAREST)
    return np.asarray(img, dtype=np.float32)[None, ...]


def prediksi_ensemble(img):
    """Rata-rata probabilitas 3 model (bobot sama). Return (probs_rata2, {nama_model: probs})."""
    x = siapkan_gambar(img)
    per_model = {}
    for nama, (m, prep) in models.items():
        # preprocess tiap model BERBEDA, jadi selalu pakai salinan array
        per_model[nama] = np.asarray(m.predict(prep(x.copy()), verbose=0)[0], dtype=np.float64)
    return np.mean(list(per_model.values()), axis=0), per_model


def run_model(img):
    if not models:
        return random.choice(CLASSES), round(random.uniform(0.7, 0.98), 4), True
    with model_lock:
        p, per_model = prediksi_ensemble(img)
    # Tampilkan hasil tiap model di Terminal (untuk dicocokkan dengan notebook)
    for nama, q in per_model.items():
        print(f"[model] {nama:15s} " + ", ".join(f"{c} {v:.1%}" for c, v in zip(CLASSES, q)))
    print("[model] ENSEMBLE        " + ", ".join(f"{c} {v:.1%}" for c, v in zip(CLASSES, p)))
    p = kalibrasi(p)
    i = int(p.argmax())
    return CLASSES[i], round(float(p[i]), 4), False


# Kalibrasi sederhana (temperature scaling). Nilai SIGURA_SUHU sebaiknya ditentukan tim ML dari data validasi;
# 1 = tanpa perubahan, > 1 = keyakinan dibuat lebih "rendah hati".
SUHU = max(0.1, float(os.environ.get("SIGURA_SUHU", 1)))


def kalibrasi(p):
    if SUHU == 1:
        return p
    q = np.power(np.clip(p, 1e-9, 1), 1 / SUHU)
    return q / q.sum()


def foto_landscape(img):
    """Foto ikan untuk disimpan: arah diluruskan sesuai EXIF HP, lalu foto tegak (portrait) diputar jadi mendatar,
    supaya tampil rapi di kartu hasil. Hanya salinan yang disimpan; prediksi model memakai foto asli."""
    im = ImageOps.exif_transpose(img).convert("RGB")
    if im.height > im.width:
        im = im.rotate(90, expand=True)
    im.thumbnail((1200, 1200))
    return im


def label_keyakinan(c):
    """Label yang ditampilkan ke pembudidaya, sebagai ganti persen mentah."""
    if c >= 0.9:
        return {"kode": "yakin", "teks": "Yakin"}
    if c >= 0.7:
        return {"kode": "cukup", "teks": "Cukup yakin"}
    return {"kode": "ragu", "teks": "Ragu"}


# =========================================================
# Helper
# =========================================================
def err(msg, code=400):
    return jsonify({"error": msg}), code


def catat(jenis, target=None, detail=None, aktor_id=None, aktor_nama=None, commit=True):
    """Simpan jejak aktivitas (aksi admin, kejadian transaksi/konsultasi). Tidak pernah membuat request gagal."""
    try:
        if aktor_id is None and has_request_context():
            try:
                verify_jwt_in_request(optional=True)
                if get_jwt_identity():
                    aktor_id = int(get_jwt_identity())
            except Exception:
                pass
        if aktor_id and not aktor_nama:
            r = db().execute("SELECT nama FROM users WHERE id=?", (aktor_id,)).fetchone()
            aktor_nama = r["nama"] if r else None
        db().execute("INSERT INTO aktivitas (waktu,aktor_id,aktor_nama,jenis,target,detail) VALUES (?,?,?,?,?,?)",
                     (now(), aktor_id, aktor_nama, jenis, target, detail))
        if commit:
            db().commit()
    except Exception as e:   # log aktivitas tidak boleh menggagalkan proses utama
        log.warning("gagal mencatat aktivitas %s: %s", jenis, e)


def role_required(*roles):
    """Role dicek ke database (bukan dari token), supaya perubahan role / akun yang dihapus langsung berlaku."""
    def deco(fn):
        @wraps(fn)
        @jwt_required()
        def wrapper(*a, **kw):
            if my_role() not in roles:
                return err("Halaman ini hanya dapat diakses oleh " + " / ".join(roles) + ".", 403)
            return fn(*a, **kw)
        return wrapper
    return deco


def uid():
    return int(get_jwt_identity())


def my_role():
    if "role" not in g:
        r = db().execute("SELECT role FROM users WHERE id=?", (uid(),)).fetchone()
        g.role = r["role"] if r else None
    return g.role


@jwt.user_lookup_loader
def _cari_user(_header, data):
    """Token ditolak kalau akunnya sudah dihapus atau versinya lama
    (setelah ganti/reset kata sandi atau "Keluar dari semua perangkat")."""
    u = db().execute("SELECT id, token_versi FROM users WHERE id=?", (int(data["sub"]),)).fetchone()
    if not u or int(data.get("v", 0)) != u["token_versi"]:
        return None
    return u


def buat_token(u):
    return create_access_token(identity=str(u["id"]), additional_claims={"role": u["role"], "v": u["token_versi"]})


@jwt.user_lookup_error_loader
def _user_hilang(_header, _data):
    # Akun sudah dihapus: token dianggap tidak berlaku -> frontend diminta login ulang
    return err("Akun tidak ditemukan. Silakan masuk kembali.", 401)


def user_json(u):
    k = u.keys()
    return {"id": u["id"], "nama": u["nama"], "email": u["email"], "role": u["role"], "lokasi": u["lokasi"],
            "spesialisasi": (u["spesialisasi"] if "spesialisasi" in k else None) or "",
            "bio": (u["bio"] if "bio" in k else None) or "",
            "emailTerverifikasi": bool(u["email_verifikasi"])}


# Satu "entry" = satu hasil scan + konsultasi + pembayarannya.
# Bentuknya sama dengan yang dipakai frontend (hasil.js, riwayat.js, validator.js, admin.js).
ENTRY_SQL = """
SELECT s.id, s.user_id, s.image_path, s.label, s.confidence, s.demo, s.created_at, s.checklist,
       k.id AS k_id, k.status, k.catatan_user, k.dikirim, k.diagnosis, k.keparahan,
       k.pesan, k.divalidasi, k.dibaca, k.validator_nama, k.validator_id,
       k.diperbarui AS k_diperbarui, k.refund_alasan,
       k.info_status, k.info_tanya, k.info_tanya_waktu, k.info_tanya_oleh, k.info_jawab, k.info_foto, k.info_jawab_waktu,
       k.klaim_oleh, k.klaim_waktu, c.nama AS c_nama,
       v.nama AS v_nama, v.spesialisasi AS v_spesialisasi, u.nama AS u_nama, u.lokasi AS u_lokasi, u.email AS u_email,
       p.kode AS p_kode, p.jumlah AS p_jumlah, p.metode AS p_metode, p.status AS p_status,
       p.dibuat AS p_dibuat, p.dibayar AS p_dibayar, p.gateway AS p_gateway, p.snap_token AS p_snap,
       p.snap_url AS p_url
FROM scans s
JOIN users u ON u.id = s.user_id
LEFT JOIN konsultasi k ON k.scan_id = s.id
LEFT JOIN users v ON v.id = k.validator_id
LEFT JOIN users c ON c.id = k.klaim_oleh
LEFT JOIN pembayaran p ON p.scan_id = s.id
"""


def entry_json(r):
    e = {
        "id": r["id"],
        "tanggal": r["created_at"],
        "label": r["label"],
        "confidence": r["confidence"],
        "demo": bool(r["demo"]),
        "keyakinan": label_keyakinan(r["confidence"]),
        "checklist": json.loads(r["checklist"]) if r["checklist"] else [],
        "image": url_foto(r["image_path"]),
        "pengguna": {"nama": r["u_nama"], "email": r["u_email"], "lokasi": r["u_lokasi"] or ""},
        "konsultasi": None,
        "pembayaran": None,
    }
    if r["k_id"]:
        e["konsultasi"] = {
            "id": r["k_id"],
            "status": r["status"],
            "catatanUser": r["catatan_user"] or "",
            "dikirim": r["dikirim"],
            "diagnosis": r["diagnosis"],
            "keparahan": r["keparahan"],
            "pesan": r["pesan"],
            "validator": r["validator_nama"] or r["v_nama"],
            "validatorId": r["validator_id"],
            "validatorSpesialisasi": r["v_spesialisasi"] or "",
            # Siapa yang sedang mengerjakan (kalau klaim masih berlaku)
            "klaim": ({"id": r["klaim_oleh"], "nama": r["c_nama"], "sejak": r["klaim_waktu"]}
                      if klaim_aktif(r) else None),
            "divalidasi": r["divalidasi"],
            "diperbarui": r["k_diperbarui"],
            # Janji layanan: dijawab maksimal BATAS_JAWAB_JAM setelah dibayar.
            # Selama ahli menunggu info tambahan, waktu dijeda (dikirim digeser saat pembudidaya menjawab).
            "lewatBatas": r["status"] == "menunggu" and r["info_status"] != "diminta"
                          and (r["dikirim"] or "") <= now(BATAS_JAWAB_JAM),
            "batas": batas_jawab(r["dikirim"]) if r["status"] == "menunggu" else None,
            "dijeda": r["status"] == "menunggu" and r["info_status"] == "diminta",
            "info": ({"status": r["info_status"], "tanya": r["info_tanya"], "tanyaWaktu": r["info_tanya_waktu"],
                      "oleh": r["info_tanya_oleh"], "jawab": r["info_jawab"], "jawabWaktu": r["info_jawab_waktu"],
                      "foto": url_foto(r["info_foto"]) if r["info_foto"] else None}
                     if r["info_status"] else None),
            "umurJam": round((datetime.now(timezone.utc) - datetime.fromisoformat(r["dikirim"])).total_seconds() / 3600, 1)
                       if r["dikirim"] else None,
            "refundAlasan": r["refund_alasan"],
            "dibaca": bool(r["dibaca"]),
            "pengguna": {"nama": r["u_nama"], "lokasi": r["u_lokasi"] or ""},
        }
    if r["p_kode"]:
        e["pembayaran"] = {
            "kode": r["p_kode"],
            "jumlah": r["p_jumlah"],
            "metode": METODE_BAYAR.get(r["p_metode"], r["p_metode"]),
            "status": r["p_status"],
            "dibuat": r["p_dibuat"],
            "dibayar": r["p_dibayar"],
            "gateway": r["p_gateway"] or "simulasi",
            # token popup Midtrans, hanya selama belum dibayar (untuk melanjutkan pembayaran)
            "snapToken": r["p_snap"] if r["p_status"] == "menunggu" else None,
            # halaman bayar (Xendit invoice / Midtrans), hanya selama belum dibayar
            "urlBayar": r["p_url"] if r["p_status"] == "menunggu" else None,
        }
    return e


def get_entry_row(sid):
    return db().execute(ENTRY_SQL + " WHERE s.id=?", (sid,)).fetchone()


def batas_klaim():
    """Klaim yang dibuat sebelum waktu ini sudah kedaluwarsa."""
    return now(KLAIM_MENIT / 60)


def klaim_aktif(r):
    return bool(r["klaim_oleh"] and r["status"] == "menunggu" and (r["klaim_waktu"] or "") > batas_klaim())


def own_entry(sid):
    """Entry milik user yang login. Validator & admin boleh melihat semua."""
    r = get_entry_row(sid)
    if not r or (r["user_id"] != uid() and my_role() not in ("validator", "admin")):
        return None
    return r


def hapus_file(names):
    for n in names:
        try:
            os.remove(os.path.join(UPLOAD_DIR, n))
        except OSError:
            pass


# =========================================================
# Data penyakit
# =========================================================
def semua_penyakit():
    """Dict key -> data penyakit (urut), termasuk field bisaScan."""
    out = {}
    for r in db().execute("SELECT * FROM penyakit ORDER BY bisa_scan DESC, urutan, key"):
        d = json.loads(r["data"])
        d["bisaScan"] = bool(r["bisa_scan"])
        out[r["key"]] = d
    return out


def diagnosis_valid():
    """Diagnosis ahli dibatasi pada label model (sehat, jamur, parasit). Penyakit lain hanya untuk ensiklopedia."""
    return set(CLASSES)


def nama_label(key):
    if key == "lainnya":
        return "Penyakit lain"
    r = db().execute("SELECT data FROM penyakit WHERE key=?", (key,)).fetchone()
    return json.loads(r["data"]).get("nama", key) if r else key


def bersihkan_penyakit(b):
    """Validasi dan rapikan isian form penyakit dari admin. Kembalikan (data, error)."""
    nama = (b.get("nama") or "").strip()
    if not nama:
        return None, "Nama penyakit wajib diisi."
    d = {
        "nama": nama[:80],
        "kategori": (b.get("kategori") or "").strip()[:40],
        "latin": (b.get("latin") or "").strip()[:160],
        "ringkasan": (b.get("ringkasan") or "").strip()[:800],
    }
    for f in FIELD_LIST:
        v = b.get(f) or []
        if isinstance(v, str):
            v = v.split("\n")
        d[f] = [x.strip()[:300] for x in v if x and x.strip()][:15]
    jenis = []
    for j in (b.get("jenis") or [])[:10]:
        if isinstance(j, dict) and (j.get("nama") or "").strip():
            jenis.append({"nama": j["nama"].strip()[:80], "latin": (j.get("latin") or "").strip()[:160],
                          "ciri": (j.get("ciri") or "").strip()[:400]})
    if jenis:
        d["jenis"] = jenis
    if not d["penanganan"]:
        return None, "Isi minimal satu langkah penanganan."
    return d, None


# =========================================================
# Konten halaman web (dikelola super admin di halaman konten.html)
# Teks bawaan ada di HTML (atribut data-konten). Yang disimpan di sini hanya teks yang sudah diubah admin.
# =========================================================
KONTEN_KEY_RE = re.compile(r"^[a-z0-9_]+(\.[a-z0-9_]+){1,4}$")
KONTEN_MAX = 5000


def semua_konten():
    return {r["key"]: r["nilai"] for r in db().execute("SELECT key, nilai FROM konten")}


def layanan():
    """Tarif, estimasi, dan ketentuan layanan validasi (bisa diubah super admin)."""
    k = semua_konten()
    try:
        jumlah = int(k.get("layanan.tarif") or TARIF_VALIDASI)
    except ValueError:
        jumlah = TARIF_VALIDASI
    ketentuan = [x.strip() for x in (k.get("layanan.ketentuan") or "").split("\n") if x.strip()]
    return {"jumlah": jumlah,
            "estimasi": k.get("layanan.estimasi") or ESTIMASI_VALIDASI,
            "ketentuan": ketentuan or KETENTUAN_VALIDASI,
            # Kontak bantuan (diisi super admin di Konten web > Harga & layanan)
            "kontak": {"email": k.get("layanan.kontak_email") or "", "wa": k.get("layanan.kontak_wa") or ""},
            # Diisi admin bila ahli berhalangan (cuti/sakit): Tanya ahli ditutup sementara dengan pesan ini
            "tutup": (k.get("layanan.tutup_pesan") or "").strip(),
            "batasJam": BATAS_JAWAB_JAM}


def tanya_ahli_tutup():
    """Pesan error kalau Tanya ahli sedang ditutup sementara, None kalau buka."""
    t = layanan()["tutup"]
    return f"Tanya ahli sedang ditutup sementara. {t}" if t else None


# =========================================================
# Email
# Diatur lewat file backend/pengaturan_email.json, contoh:
#   {"aktif": true, "host": "smtp.gmail.com", "port": 587,
#    "user": "emailkamu@gmail.com", "password": "app password 16 huruf",
#    "pengirim": "SiGura <emailkamu@gmail.com>", "url_web": "http://localhost:8000"}
# Kalau file tidak ada atau "aktif": false, email hanya ditampilkan di Terminal.
# =========================================================
def email_cfg():
    """Pengaturan SMTP. Urutan: variabel .env (SMTP_USER, SMTP_PASSWORD, ...) lalu pengaturan_email.json."""
    try:
        with open(EMAIL_CFG_PATH, encoding="utf-8") as f:
            cfg = json.load(f)
    except (OSError, ValueError):
        cfg = {}
    user = os.environ.get("SMTP_USER", "").strip()
    sandi = os.environ.get("SMTP_PASSWORD", "").replace(" ", "").strip()
    if user and sandi:
        cfg = {**cfg, "aktif": True, "user": user, "password": sandi,
               "host": os.environ.get("SMTP_HOST", "").strip() or cfg.get("host") or "smtp.gmail.com",
               "port": int(os.environ.get("SMTP_PORT", "") or cfg.get("port") or 587),
               "pengirim": os.environ.get("SMTP_FROM", "").strip() or cfg.get("pengirim") or f"SiGura <{user}>"}
    return cfg


def mode_uji_email():
    """Lokal tanpa SMTP: tautan reset/verifikasi dikembalikan ke browser supaya alurnya tetap bisa dicoba."""
    return not PRODUCTION and not email_cfg().get("aktif")


def url_web(path=""):
    return base_url() + "/" + path.lstrip("/")


def email_html(judul, baris, tombol=None):
    isi = "".join(f'<p style="margin:0 0 12px">{b}</p>' for b in baris)
    btn = (f'<p style="margin:20px 0 0"><a href="{tombol[1]}" style="background:#1a8580;color:#fff;'
           f'padding:12px 22px;border-radius:99px;text-decoration:none;font-weight:bold">{tombol[0]}</a></p>'
           if tombol else "")
    return f"""<div style="font-family:Arial,sans-serif;background:#f5f9fa;padding:24px">
  <div style="max-width:520px;margin:auto;background:#fff;border-radius:16px;padding:28px;color:#15395d">
    <p style="margin:0 0 4px;color:#1a8580;font-weight:bold">SiGura</p>
    <h2 style="margin:0 0 16px;font-size:20px">{judul}</h2>{isi}{btn}
    <p style="margin:24px 0 0;font-size:12px;color:#6b84a6">Email ini dikirim otomatis oleh SiGura. Mohon tidak membalas email ini.</p>
  </div></div>"""


def kirim_email(ke, subjek, baris, tombol=None):
    """Kirim email di latar belakang. Tidak pernah membuat request gagal."""
    if not ke or ke.endswith(DUMMY_DOMAIN):
        return
    teks = "\n\n".join(htmllib.unescape(re.sub(r"<[^>]+>", "", b.replace("<br>", "\n"))) for b in baris)
    if tombol:
        teks += f"\n\n{tombol[0]}: {tombol[1]}"
    cfg = email_cfg()
    if not cfg.get("aktif"):
        print(f"\n[email - belum aktif, hanya ditampilkan]\nKe: {ke}\nSubjek: {subjek}\n{teks}\n")
        return
    html = email_html(subjek, baris, tombol)

    def _catat_email(status, percobaan, galat=None):
        try:
            c = sqlite3.connect(DB_PATH)
            c.execute("INSERT INTO email_log (ke,subjek,status,percobaan,galat,waktu) VALUES (?,?,?,?,?,?)",
                      (ke, subjek, status, percobaan, (galat or "")[:300], now()))
            c.commit()
            c.close()
        except Exception:
            pass

    def _kirim():
        for percobaan in range(1, 4):   # kirim ulang sampai 3 kali (jeda 1 lalu 5 menit)
            try:
                msg = EmailMessage()
                msg["Subject"] = subjek
                msg["From"] = cfg.get("pengirim") or cfg["user"]
                msg["To"] = ke
                msg.set_content(teks)
                msg.add_alternative(html, subtype="html")
                with smtplib.SMTP(cfg.get("host", "smtp.gmail.com"), int(cfg.get("port", 587)), timeout=20) as smtp:
                    if cfg.get("tls", True):
                        smtp.starttls()
                    if cfg.get("user"):
                        smtp.login(cfg["user"], cfg["password"])
                    smtp.send_message(msg)
                log.info("Email terkirim ke %s: %s", ke, subjek)
                _catat_email("terkirim", percobaan)
                return
            except Exception as e:
                log.warning("Email GAGAL ke %s (percobaan %d): %s", ke, percobaan, e)
                if percobaan == 3:
                    _catat_email("gagal", percobaan, str(e))
                    return
                time.sleep(60 if percobaan == 1 else 300)

    threading.Thread(target=_kirim, daemon=True).start()


def tgl_id(iso):
    bulan = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
             "September", "Oktober", "November", "Desember"]
    d = datetime.fromisoformat(iso).astimezone(timezone(timedelta(hours=7)))
    return f"{d.day} {bulan[d.month - 1]} {d.year} pukul {d:%H.%M} WIB"


def rupiah(n):
    return "Rp" + f"{int(n):,}".replace(",", ".")


# =========================================================
# Auth
# =========================================================
# Sandi yang terlalu umum (ditebak pertama kali oleh penyerang). Daftar yang sama ada di frontend/asset/js/sandi.js.
SANDI_UMUM = {
    "12345678", "123456789", "1234567890", "0123456789", "87654321", "12341234", "11223344", "12121212",
    "password", "password1", "password123", "passw0rd", "qwerty123", "qwertyuiop", "qwertyui", "asdfghjk",
    "asdf1234", "abcd1234", "abc12345", "abcdefgh", "iloveyou", "sayang123", "sayangku", "bismillah",
    "indonesia", "rahasia123", "katasandi", "admin123", "admin1234", "sigura123", "validator123",
}


def cek_sandi(pw):
    """Aturan sandi (dibuat ringan untuk petani): minimal 8 karakter, bukan sandi yang terlalu umum,
    dan bukan satu karakter yang diulang. None = boleh dipakai."""
    pw = pw or ""
    if len(pw) < 8:
        return "Kata sandi minimal 8 karakter."
    if pw.lower() in SANDI_UMUM or len(set(pw)) == 1:
        return "Kata sandi ini terlalu mudah ditebak. Coba gabungkan kata dan angka, misalnya nama kolam dan tahun."
    return None


def buat_user(nama, email, pw, lokasi=None, role="pembudidaya"):
    """Kembalikan (user_id, pesan_error)."""
    nama, email = (nama or "").strip(), (email or "").strip().lower()
    lokasi = (lokasi or "").strip() or None
    if not nama or not email or not pw:
        return None, "Lengkapi nama, email, dan kata sandi."
    if "@" not in email:
        return None, "Format email tidak valid."
    if cek_sandi(pw):
        return None, cek_sandi(pw)
    if role not in ROLES:
        return None, "Role tidak dikenal."
    try:
        cur = db().execute(
            "INSERT INTO users (nama,email,password_hash,role,lokasi,created_at) VALUES (?,?,?,?,?,?)",
            (nama, email, generate_password_hash(pw), role, lokasi, now()),
        )
        db().commit()
        return cur.lastrowid, None
    except sqlite3.IntegrityError:
        return None, "Email sudah terdaftar."


# ---------- Batas percobaan (login, lupa sandi, scan) ----------
_percobaan = defaultdict(deque)
_percobaan_lock = threading.Lock()


def batas_lewat(kunci, maks, detik):
    """True kalau `kunci` sudah mencapai `maks` kejadian dalam `detik` terakhir. Disimpan di memori server."""
    t = time.time()
    with _percobaan_lock:
        q = _percobaan[kunci]
        while q and q[0] < t - detik:
            q.popleft()
        return len(q) >= maks


def tambah_percobaan(kunci):
    with _percobaan_lock:
        _percobaan[kunci].append(time.time())


def sisa_menit(kunci, detik):
    with _percobaan_lock:
        q = _percobaan[kunci]
        return max(1, round((q[0] + detik - time.time()) / 60)) if q else 1


LOGIN_MAKS, LOGIN_DETIK = 5, 15 * 60


@app.post("/api/register")
def register():
    b = request.get_json(silent=True) or {}
    ip = request.remote_addr or "-"
    if batas_lewat(f"daftar:{ip}", 10, 3600):
        return err("Terlalu banyak pendaftaran dari jaringan ini. Coba lagi dalam satu jam.", 429)
    new_id, e = buat_user(b.get("nama"), b.get("email"), b.get("password") or "", b.get("lokasi"))
    if e:
        return err(e + (" Silakan masuk." if "terdaftar" in e else ""), 409 if "terdaftar" in e else 400)
    tambah_percobaan(f"daftar:{ip}")
    return jsonify({"message": "Akun dibuat."}), 201


@app.post("/api/login")
def login():
    b = request.get_json(silent=True) or {}
    email = (b.get("email") or "").strip().lower()
    pw = b.get("password") or ""
    ip = request.remote_addr or "-"
    for kunci, maks in ((f"login:{email}", LOGIN_MAKS), (f"login-ip:{ip}", LOGIN_MAKS * 4)):
        if batas_lewat(kunci, maks, LOGIN_DETIK):
            return err(f"Terlalu banyak percobaan masuk. Coba lagi dalam {sisa_menit(kunci, LOGIN_DETIK)} menit, "
                       "atau gunakan Lupa kata sandi.", 429)
    u = db().execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    if not u or not check_password_hash(u["password_hash"], pw):
        tambah_percobaan(f"login:{email}")
        tambah_percobaan(f"login-ip:{ip}")
        log.info("Login gagal untuk %s dari %s", email, ip)
        return err("Email atau kata sandi salah.", 401)
    with _percobaan_lock:
        _percobaan.pop(f"login:{email}", None)
    return jsonify({"token": buat_token(u), "user": user_json(u)})


# ---------- Token sekali pakai: reset kata sandi ----------
# (Verifikasi email tidak dipakai lagi; /api/verifikasi-email tetap ada supaya tautan lama di email tidak error.)
def buat_token_sekali(user_id, jenis, jam):
    t = secrets.token_urlsafe(32)
    db().execute("INSERT INTO token_sekali (token_hash,user_id,jenis,kedaluwarsa) VALUES (?,?,?,?)",
                 (hashlib.sha256(t.encode()).hexdigest(), user_id, jenis, now(-jam)))
    db().commit()
    return t


def pakai_token_sekali(t, jenis):
    """Kembalikan user_id kalau token sah, lalu tandai terpakai. None kalau tidak sah/kedaluwarsa."""
    h = hashlib.sha256((t or "").encode()).hexdigest()
    r = db().execute("SELECT user_id FROM token_sekali WHERE token_hash=? AND jenis=? AND dipakai=0 AND kedaluwarsa > ?",
                     (h, jenis, now())).fetchone()
    if not r:
        return None
    db().execute("UPDATE token_sekali SET dipakai=1 WHERE token_hash=?", (h,))
    return r["user_id"]


@app.post("/api/lupa-sandi")
def lupa_sandi():
    email = ((request.get_json(silent=True) or {}).get("email") or "").strip().lower()
    ip = request.remote_addr or "-"
    if batas_lewat(f"lupa:{email}", 3, 3600) or batas_lewat(f"lupa-ip:{ip}", 10, 3600):
        return err("Permintaan terlalu sering. Coba lagi dalam satu jam.", 429)
    tambah_percobaan(f"lupa:{email}")
    tambah_percobaan(f"lupa-ip:{ip}")
    if "@" not in email:
        return err("Masukkan alamat email yang valid.")
    u = db().execute("SELECT id, nama, email FROM users WHERE email=?", (email,)).fetchone()
    tautan = None
    if u:
        t = buat_token_sekali(u["id"], "reset", 1)
        tautan = url_web(f"akun?reset={t}")
        kirim_email(u["email"], "Atur ulang kata sandi SiGura", [
            f"Yth. {htmllib.escape(u['nama'])},",
            "Kami menerima permintaan untuk mengatur ulang kata sandi akun Anda. Tautan berlaku 1 jam.",
            "Abaikan email ini jika Anda tidak memintanya."], ("Atur ulang kata sandi", tautan))
        catat("lupa_sandi", f"user:{u['id']}", aktor_id=u["id"])
    # Jawaban selalu sama supaya orang lain tidak bisa mengecek email mana yang terdaftar
    hasil = {"message": "Jika email terdaftar, tautan untuk mengatur ulang kata sandi telah dikirim. Periksa kotak masuk (dan folder spam) Anda."}
    if mode_uji_email():
        hasil["mode_uji"] = True
        hasil["tautan_uji"] = tautan   # None kalau email tidak terdaftar
    return jsonify(hasil)


@app.post("/api/reset-sandi")
def reset_sandi():
    b = request.get_json(silent=True) or {}
    baru = b.get("baru") or ""
    if cek_sandi(baru):
        return err(cek_sandi(baru))
    user_id = pakai_token_sekali(b.get("token"), "reset")
    if not user_id:
        return err("Tautan tidak berlaku atau sudah kedaluwarsa. Silakan minta tautan baru.", 400)
    # Ganti sandi + cabut semua sesi lama
    db().execute("UPDATE users SET password_hash=?, token_versi=token_versi+1, email_verifikasi=1 WHERE id=?",
                 (generate_password_hash(baru), user_id))
    db().commit()
    catat("reset_sandi", f"user:{user_id}", aktor_id=user_id)
    return jsonify({"message": "Kata sandi berhasil diatur ulang. Silakan masuk dengan kata sandi baru."})


@app.post("/api/verifikasi-email")
def verifikasi_email():
    user_id = pakai_token_sekali((request.get_json(silent=True) or {}).get("token"), "verifikasi")
    if not user_id:
        return err("Tautan verifikasi tidak berlaku atau sudah kedaluwarsa. Kirim ulang dari halaman Profil.", 400)
    db().execute("UPDATE users SET email_verifikasi=1 WHERE id=?", (user_id,))
    db().commit()
    return jsonify({"message": "Email berhasil diverifikasi."})


@app.post("/api/me/keluar-semua")
@jwt_required()
def keluar_semua():
    db().execute("UPDATE users SET token_versi=token_versi+1 WHERE id=?", (uid(),))
    db().commit()
    catat("keluar_semua_perangkat", f"user:{uid()}")
    return jsonify({"message": "Anda telah keluar dari semua perangkat."})


@app.delete("/api/me")
@jwt_required()
def hapus_akun_sendiri():
    """Hak menghapus data pribadi (UU PDP). Catatan transaksi tetap disimpan tanpa data pribadi."""
    pw = (request.get_json(silent=True) or {}).get("password") or ""
    u = db().execute("SELECT * FROM users WHERE id=?", (uid(),)).fetchone()
    if not u or not check_password_hash(u["password_hash"], pw):
        return err("Kata sandi salah.", 400)
    if u["role"] == "admin" and admin_terakhir(u["id"]):
        return err("Anda satu-satunya super admin. Tambahkan super admin lain sebelum menghapus akun ini.")
    if db().execute("""SELECT 1 FROM konsultasi k JOIN scans s ON s.id=k.scan_id
                       WHERE s.user_id=? AND k.status IN (?,?)""", (uid(), *STATUS_DILINDUNGI)).fetchone():
        return err("Masih ada konsultasi berbayar yang sedang diproses ahli. Akun dapat dihapus setelah "
                   "konsultasi tersebut dijawab atau dananya dikembalikan.", 409)
    catat("hapus_akun_sendiri", f"user:{u['id']}", commit=False)
    files = hapus_data_akun(u["id"])
    hapus_file(files)
    return jsonify({"message": "Akun dan data Anda telah dihapus."})


@app.get("/api/ahli")
def daftar_ahli():
    """Daftar ahli (akun validator) yang menjawab Tanya ahli. Publik: hanya nama & keahlian, tanpa email."""
    rows = db().execute("""SELECT u.id, u.nama, u.spesialisasi, u.bio, u.lokasi,
                                  (SELECT COUNT(*) FROM konsultasi k WHERE k.validator_id=u.id AND k.status='selesai') AS dijawab
                           FROM users u WHERE u.role='validator' ORDER BY dijawab DESC, u.nama""").fetchall()
    return jsonify([{"id": r["id"], "nama": r["nama"], "spesialisasi": r["spesialisasi"] or "Ahli kesehatan ikan",
                     "bio": r["bio"] or "", "wilayah": r["lokasi"] or "", "dijawab": r["dijawab"]} for r in rows])


@app.get("/api/me")
@jwt_required()
def me():
    """Profil akun yang login + statistik singkat sesuai role."""
    u = db().execute("SELECT * FROM users WHERE id=?", (uid(),)).fetchone()
    if not u:
        return err("Akun tidak ditemukan.", 404)
    one = lambda q: db().execute(q, (uid(),)).fetchone()[0]  # noqa: E731
    if u["role"] == "validator":
        stat = {
            "validasi": one("SELECT COUNT(*) FROM konsultasi WHERE validator_id=? AND status='selesai'"),
            "sesuai": one("""SELECT COUNT(*) FROM konsultasi k JOIN scans s ON s.id=k.scan_id
                             WHERE k.validator_id=? AND k.status='selesai' AND k.diagnosis=s.label"""),
            "bulan_ini": one("""SELECT COUNT(*) FROM konsultasi WHERE validator_id=? AND status='selesai'
                                AND substr(divalidasi,1,7)=strftime('%Y-%m','now')"""),
        }
        stat["dikoreksi"] = stat["validasi"] - stat["sesuai"]
    else:
        stat = {
            "scan": one("SELECT COUNT(*) FROM scans WHERE user_id=?"),
            "konsultasi": one("SELECT COUNT(*) FROM konsultasi k JOIN scans s ON s.id=k.scan_id WHERE s.user_id=?"),
            "divalidasi": one("""SELECT COUNT(*) FROM konsultasi k JOIN scans s ON s.id=k.scan_id
                                 WHERE s.user_id=? AND k.status='selesai'"""),
        }
    return jsonify({**user_json(u), "created_at": u["created_at"], "statistik": stat})


@app.put("/api/me")
@jwt_required()
def ubah_profil():
    b = request.get_json(silent=True) or {}
    nama = (b.get("nama") or "").strip()[:80]
    email = (b.get("email") or "").strip().lower()[:120]
    lokasi = (b.get("lokasi") or "").strip()[:80] or None
    spesialisasi = (b.get("spesialisasi") or "").strip()[:100] or None
    bio = (b.get("bio") or "").strip()[:400] or None
    if not nama or not email:
        return err("Nama dan email wajib diisi.")
    if "@" not in email or "." not in email.split("@")[-1]:
        return err("Format email tidak valid.")
    try:
        db().execute("UPDATE users SET nama=?, email=?, lokasi=? WHERE id=?", (nama, email, lokasi, uid()))
        if "spesialisasi" in b or "bio" in b:
            db().execute("UPDATE users SET spesialisasi=?, bio=? WHERE id=?", (spesialisasi, bio, uid()))
        db().commit()
    except sqlite3.IntegrityError:
        return err("Email sudah digunakan oleh akun lain.", 409)
    u = db().execute("SELECT * FROM users WHERE id=?", (uid(),)).fetchone()
    return jsonify(user_json(u))


@app.put("/api/me/password")
@jwt_required()
def ubah_password():
    b = request.get_json(silent=True) or {}
    lama, baru = b.get("lama") or "", b.get("baru") or ""
    kunci = f"ganti-sandi:{uid()}"
    if batas_lewat(kunci, 10, 900):   # cegah menebak sandi lama berulang-ulang
        return err(f"Terlalu banyak percobaan. Coba lagi dalam {sisa_menit(kunci, 900)} menit.", 429)
    u = db().execute("SELECT password_hash FROM users WHERE id=?", (uid(),)).fetchone()
    if not u or not check_password_hash(u["password_hash"], lama):
        tambah_percobaan(kunci)
        return err("Kata sandi lama salah.")
    if cek_sandi(baru):
        return err(cek_sandi(baru))
    if baru == lama:
        return err("Kata sandi baru harus berbeda dari yang lama.")
    if b.get("cek_saja"):   # dipakai halaman Profil: periksa dulu sebelum menampilkan konfirmasi
        return jsonify({"message": "Kata sandi lama benar."})
    db().execute("UPDATE users SET password_hash=?, token_versi=token_versi+1 WHERE id=?", (generate_password_hash(baru), uid()))
    db().commit()
    catat("ganti_sandi", f"user:{uid()}")
    u = db().execute("SELECT * FROM users WHERE id=?", (uid(),)).fetchone()
    # Sesi di perangkat lain otomatis keluar; perangkat ini mendapat token baru
    return jsonify({"message": "Kata sandi diperbarui.", "token": buat_token(u)})


# =========================================================
# Prediksi
# =========================================================
@app.post("/predict")
@jwt_required()   # wajib login: hasil disimpan ke riwayat dan mencegah server dipakai sembarang orang
def predict():
    # Produksi: jangan pernah memberi hasil acak (mode demo) kalau model gagal dimuat
    if PRODUCTION and not models:
        log.error("Scan ditolak: model belum dimuat")
        return err("Layanan scan sedang tidak tersedia. Silakan coba lagi beberapa saat lagi.", 503)
    kunci = f"scan:{uid()}"
    if batas_lewat(kunci, 10, 60):
        return err("Terlalu banyak scan dalam satu menit. Tunggu sebentar lalu coba lagi.", 429)
    tambah_percobaan(kunci)
    f = request.files.get("file")
    if not f:
        return err("Foto belum dipilih.")
    if f.mimetype not in ALLOWED_MIME:
        return err("Format file tidak didukung. Gunakan JPG atau PNG.")
    data = f.read()
    if len(data) > MAX_SIZE:
        return err("Ukuran foto melebihi 5 MB.")
    try:
        img = Image.open(BytesIO(data))
        img.load()
    except (UnidentifiedImageError, OSError):
        return err("File bukan gambar yang valid.")
    if img.format not in ("JPEG", "PNG"):   # periksa isi berkas, bukan nama/tipe yang dikirim browser
        return err("Format file tidak didukung. Gunakan JPG atau PNG.")

    if not cek_ikan(img):
        return err("Foto tidak terdeteksi sebagai ikan. Unggah foto gurame dari samping dengan "
                   "tubuh ikan terlihat utuh dan jelas di tempat yang terang.")

    mulai = time.time()
    label, conf, demo = run_model(img)
    log.info("Prediksi %s (%.0f%%) dalam %.2f detik", label, conf * 100, time.time() - mulai)

    # Disimpan ke riwayat akun yang login
    name = f"{uuid.uuid4().hex}.jpg"
    im = foto_landscape(img)
    im.save(os.path.join(UPLOAD_DIR, name), "JPEG", quality=85)
    cur = db().execute(
        "INSERT INTO scans (user_id,image_path,label,confidence,demo,created_at) VALUES (?,?,?,?,?,?)",
        (uid(), name, label, conf, int(demo), now()),
    )
    db().commit()
    scan_id = cur.lastrowid

    return jsonify({"label": label, "confidence": conf, "demo": demo, "scan_id": scan_id})


@app.get("/uploads/<path:name>")
def uploads(name):
    """Foto scan hanya bisa dibuka lewat URL bertanda tangan (dibuat server untuk pemilik/validator/admin).
    Foto contoh penyakit (penyakit-*) bersifat publik karena tampil di ensiklopedia."""
    if not name.startswith("penyakit-"):
        exp, t = request.args.get("e", ""), request.args.get("t", "")
        if not exp.isdigit() or int(exp) < time.time() or not hmac.compare_digest(t, tanda_foto(name, int(exp))):
            return err("Foto tidak ditemukan atau tautannya sudah kedaluwarsa.", 404)
    resp = send_from_directory(UPLOAD_DIR, name)
    resp.headers["Cache-Control"] = "private, max-age=86400"
    return resp


# =========================================================
# Riwayat scan (milik user yang login)
# =========================================================
@app.get("/api/scans")
@jwt_required()
def list_scans():
    # Pembayaran yang masih menunggu dicek dulu ke payment gateway, supaya Riwayat langsung
    # menampilkan "lunas" walaupun pengguna belum membuka halaman hasilnya (dan webhook belum terpasang).
    if GATEWAY != "simulasi":
        menunggu = db().execute("""SELECT p.scan_id FROM pembayaran p JOIN scans s ON s.id = p.scan_id
                                   WHERE s.user_id=? AND p.status='menunggu' AND p.gateway=?
                                   ORDER BY p.dibuat DESC LIMIT 5""", (uid(), GATEWAY)).fetchall()
        for r in menunggu:
            sinkron_gateway(r["scan_id"])
    rows = db().execute(ENTRY_SQL + " WHERE s.user_id=? ORDER BY s.created_at DESC", (uid(),)).fetchall()
    return jsonify([entry_json(r) for r in rows])


@app.get("/api/scans/<int:sid>")
@jwt_required()
def get_scan(sid):
    r = own_entry(sid)
    return jsonify(entry_json(r)) if r else err("Hasil scan tidak ditemukan.", 404)


# Konsultasi yang sudah dibayar dan masih diproses tidak boleh dihapus (uang sudah masuk, ahli sedang bekerja)
STATUS_DILINDUNGI = ("menunggu", "refund")
PESAN_DILINDUNGI = ("Konsultasi yang sudah dibayar dan sedang diproses ahli tidak dapat dihapus. "
                    "Anda dapat menghapusnya setelah jawaban ahli tersedia.")


def hapus_scan_milik(sid):
    """Hapus satu scan milik user yang login. Tagihan tetap tersimpan di tabel tagihan untuk pembukuan."""
    s = db().execute("SELECT image_path FROM scans WHERE id=? AND user_id=?", (sid, uid())).fetchone()
    if not s:
        return None
    t = db().execute("SELECT kode, status, gateway, ref_gateway FROM pembayaran WHERE scan_id=?", (sid,)).fetchone()
    if t and t["status"] == "menunggu":
        batalkan_tagihan_gateway(t)   # tagihan yang masih terbuka dibatalkan dulu
        db().execute("UPDATE tagihan SET status='dibatalkan', diperbarui=? WHERE kode=? AND status='menunggu'", (now(), t["kode"]))
    info = db().execute("SELECT info_foto FROM konsultasi WHERE scan_id=?", (sid,)).fetchone()
    if info and info["info_foto"]:
        hapus_file([info["info_foto"]])
    db().execute("DELETE FROM scans WHERE id=?", (sid,))
    return s["image_path"]


@app.delete("/api/scans/<int:sid>")
@jwt_required()
def delete_scan(sid):
    k = db().execute("""SELECT k.status FROM konsultasi k JOIN scans s ON s.id=k.scan_id
                        WHERE k.scan_id=? AND s.user_id=?""", (sid, uid())).fetchone()
    if k and k["status"] in STATUS_DILINDUNGI:
        return err(PESAN_DILINDUNGI, 409)
    foto = hapus_scan_milik(sid)
    if foto is None:
        return err("Riwayat tidak ditemukan.", 404)
    db().commit()
    hapus_file([foto])
    return jsonify({"message": "Dihapus"})


@app.delete("/api/scans")
@jwt_required()
def delete_all_scans():
    ids = [r["id"] for r in db().execute("""SELECT s.id FROM scans s LEFT JOIN konsultasi k ON k.scan_id = s.id
                                            WHERE s.user_id=? AND (k.status IS NULL OR k.status NOT IN (?,?))""",
                                         (uid(), *STATUS_DILINDUNGI))]
    dilewati = db().execute("""SELECT COUNT(*) FROM scans s JOIN konsultasi k ON k.scan_id = s.id
                               WHERE s.user_id=? AND k.status IN (?,?)""", (uid(), *STATUS_DILINDUNGI)).fetchone()[0]
    files = [f for f in (hapus_scan_milik(i) for i in ids) if f]
    db().commit()
    hapus_file(files)
    pesan = "Semua riwayat dihapus."
    if dilewati:
        pesan = f"Riwayat dihapus, kecuali {dilewati} konsultasi yang sudah dibayar dan sedang diproses ahli."
    return jsonify({"message": pesan, "dilewati": dilewati})


# =========================================================
# Konsultasi + pembayaran (sisi pembudidaya)
# Alur (sesuai SRS): ajukan validasi -> bayar -> diteruskan ke validator
# =========================================================
@app.get("/api/tarif")
def tarif():
    return jsonify({**layanan(), "metode": METODE_BAYAR,
                    "gateway": GATEWAY,
                    "sandbox": (not XENDIT_SECRET_KEY.startswith("xnd_production")) if GATEWAY == "xendit"
                    else (not MIDTRANS_PRODUCTION) if GATEWAY == "midtrans" else True,
                    "midtrans": {"clientKey": MIDTRANS_CLIENT_KEY, "snapJs": MIDTRANS_SNAP + "/snap/snap.js",
                                 "sandbox": not MIDTRANS_PRODUCTION} if GATEWAY == "midtrans" else None})


@app.post("/api/scans/<int:sid>/konsultasi")
@jwt_required()
def ajukan_konsultasi(sid):
    s = db().execute("SELECT id FROM scans WHERE id=? AND user_id=?", (sid, uid())).fetchone()
    if not s:
        return err("Hasil scan tidak ditemukan.", 404)
    if tanya_ahli_tutup():
        return err(tanya_ahli_tutup(), 503)
    catatan = ((request.get_json(silent=True) or {}).get("catatan") or "").strip()[:500]
    try:
        db().execute("INSERT INTO konsultasi (scan_id,catatan_user,status,dikirim) VALUES (?,?,'menunggu_bayar',?)",
                     (sid, catatan, now()))
        db().commit()
    except sqlite3.IntegrityError:
        return err("Konsultasi untuk hasil ini sudah diajukan.", 409)
    return jsonify(entry_json(get_entry_row(sid))), 201


# ---------- Midtrans ----------
def midtrans(method, url, body=None):
    """Panggil API Midtrans. Kembalikan (kode_http, data_json). Kode 0 = tidak bisa terhubung."""
    auth = base64.b64encode((MIDTRANS_SERVER_KEY + ":").encode()).decode()
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Accept": "application/json", "Content-Type": "application/json",
                                          "Authorization": "Basic " + auth})
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return res.status, json.loads(res.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {}
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        return 0, {"error_messages": [str(e)]}


def buat_snap(sid, kode, jumlah, metode, r):
    """Buat transaksi Snap. Kembalikan (token, url, pesan_error)."""
    body = {
        "transaction_details": {"order_id": kode, "gross_amount": int(jumlah)},
        "item_details": [{"id": "validasi", "price": int(jumlah), "quantity": 1,
                          "name": "Validasi hasil scan oleh ahli"}],
        "customer_details": {"first_name": r["u_nama"][:50], "email": r["u_email"]},
        "enabled_payments": MIDTRANS_KANAL.get(metode),
        "expiry": {"unit": "hours", "duration": 24},
        "callbacks": {"finish": url_web(f"hasil/{sid}")},
    }
    code, d = midtrans("POST", MIDTRANS_SNAP + "/snap/v1/transactions", body)
    if code not in (200, 201):
        # Kanal yang dipilih belum aktif di akun Midtrans -> tampilkan semua kanal yang aktif
        body.pop("enabled_payments")
        code, d = midtrans("POST", MIDTRANS_SNAP + "/snap/v1/transactions", body)
    if code in (200, 201) and d.get("token"):
        return d["token"], d.get("redirect_url"), None
    print(f"[midtrans] gagal membuat transaksi ({code}): {d}")
    if code in (401, 403):
        return None, None, "Konfigurasi pembayaran tidak valid. Silakan hubungi administrator."
    return None, None, "Layanan pembayaran sedang tidak dapat dihubungi. Silakan coba beberapa saat lagi."


def selesaikan_pembayaran(sid):
    """Tandai lunas, teruskan ke validator, kirim email. Aman dipanggil berkali-kali (hanya jalan sekali):
    UPDATE bersyarat dijalankan satu per satu oleh SQLite, jadi webhook ganda / terlambat tidak memproses dua kali."""
    cur = db().execute("UPDATE pembayaran SET status='lunas', dibayar=? WHERE scan_id=? AND status!='lunas'",
                       (now(), sid))
    if not cur.rowcount:
        return
    db().execute("UPDATE konsultasi SET status='menunggu', dikirim=? WHERE scan_id=? AND status='menunggu_bayar'",
                 (now(), sid))
    kode = db().execute("SELECT kode FROM pembayaran WHERE scan_id=?", (sid,)).fetchone()["kode"]
    db().execute("UPDATE tagihan SET status='lunas', dibayar=?, diperbarui=? WHERE kode=?", (now(), now(), kode))
    catat("dibayar", kode, f"scan {sid}", commit=False)
    db().commit()
    r = get_entry_row(sid)
    e = entry_json(r)

    # Email bukti pembayaran ke pengguna
    esc = htmllib.escape
    kirim_email(r["u_email"], "Pembayaran berhasil, konsultasi diteruskan ke ahli", [
        f"Yth. {esc(r['u_nama'])},",
        f"Pembayaran layanan validasi sebesar <b>{rupiah(r['p_jumlah'])}</b> via {e['pembayaran']['metode']} "
        f"berhasil (kode transaksi <b>{r['p_kode']}</b>).",
        f"Hasil scan Anda telah diteruskan ke ahli kesehatan ikan. Estimasi waktu: {layanan()['estimasi'].lower()}. "
        "Kami akan mengirimkan email kembali setelah hasil validasi tersedia.",
    ], ("Lihat status", url_web(f"hasil/{sid}")))

    # Notifikasi ke semua validator: ada pemeriksaan baru
    for v in db().execute("SELECT email, nama FROM users WHERE role='validator'").fetchall():
        kirim_email(v["email"], "Konsultasi baru menunggu validasi", [
            f"Yth. {esc(v['nama'].split(',')[0])},",
            f"Terdapat konsultasi baru dari <b>{esc(r['u_nama'])}</b>{' (' + esc(r['u_lokasi']) + ')' if r['u_lokasi'] else ''}. "
            f"Hasil model: {nama_label(r['label'])} ({round(r['confidence'] * 100)}%).",
            f"Catatan pembudidaya: {esc(r['catatan_user'] or '-')}",
        ], ("Buka antrian konsultasi", url_web("validator")))


def email_admin(subjek, baris, tombol=None):
    for a in db().execute("SELECT email, nama FROM users WHERE role='admin'").fetchall():
        kirim_email(a["email"], subjek, [f"Yth. {htmllib.escape(a['nama'])},"] + baris, tombol)


def status_gateway(t):
    """Status satu tagihan langsung dari payment gateway: 'lunas' | 'gagal' | 'selisih' (nominal beda) | None (belum)."""
    if t["gateway"] == "xendit" and t["ref_gateway"] and XENDIT_SECRET_KEY:
        code, d = xendit("GET", f"/v2/invoices/{t['ref_gateway']}")
        st = d.get("status") if code == 200 else None
        if st in ("PAID", "SETTLED"):
            return "lunas" if int(d.get("amount", 0)) == int(t["jumlah"]) else "selisih"
        return "gagal" if st == "EXPIRED" else None
    if t["gateway"] == "midtrans" and MIDTRANS_AKTIF:
        code, d = midtrans("GET", f"{MIDTRANS_API}/v2/{t['kode']}/status")
        ts = d.get("transaction_status") if code == 200 else None
        if ts == "settlement" or (ts == "capture" and d.get("fraud_status", "accept") == "accept"):
            try:
                cocok = int(float(d.get("gross_amount", 0))) == int(t["jumlah"])
            except ValueError:
                cocok = False
            return "lunas" if cocok else "selisih"
        return "gagal" if ts in ("deny", "cancel", "expire", "failure") else None
    return None


def sinkron_gateway(sid):
    """Tanyakan status tagihan aktif sebuah scan ke payment gateway lalu perbarui database."""
    p = db().execute("SELECT kode, jumlah, status, gateway, ref_gateway FROM pembayaran WHERE scan_id=?", (sid,)).fetchone()
    if not p or p["status"] != "menunggu" or p["gateway"] not in ("xendit", "midtrans"):
        return
    st = status_gateway(p)
    if st == "lunas":
        selesaikan_pembayaran(sid)
    elif st == "gagal":
        db().execute("UPDATE pembayaran SET status='gagal' WHERE scan_id=? AND status='menunggu'", (sid,))
        db().execute("UPDATE tagihan SET status='gagal', diperbarui=? WHERE kode=? AND status='menunggu'", (now(), p["kode"]))
        catat("tagihan_kedaluwarsa", p["kode"], f"scan {sid}", commit=False)
        db().commit()
    elif st == "selisih":
        log.warning("Nominal pembayaran %s tidak sama dengan tagihan", p["kode"])
        catat("nominal_selisih", p["kode"], "nominal dari gateway tidak sama dengan tagihan")


# Nama lama tetap ada supaya kode lain tidak rusak
sinkron_xendit = sinkron_midtrans = sinkron_gateway


def proses_tagihan(kode):
    """Dipakai webhook & job berkala. Tagihan aktif -> sinkron biasa.
    Tagihan lama (sudah diganti metode) yang ternyata dibayar -> dipakai kalau konsultasi belum lunas,
    selain itu ditandai 'perlu_refund' supaya admin mengembalikan dana."""
    t = db().execute("SELECT * FROM tagihan WHERE kode=?", (kode,)).fetchone()
    if not t or t["scan_id"] is None:
        return
    p = db().execute("SELECT kode, status FROM pembayaran WHERE scan_id=?", (t["scan_id"],)).fetchone()
    if p and p["kode"] == kode:
        sinkron_gateway(t["scan_id"])
        return
    if t["status"] not in ("menunggu", "dibatalkan"):
        return
    st = status_gateway(t)
    if st == "gagal":
        db().execute("UPDATE tagihan SET status='dibatalkan', diperbarui=? WHERE kode=? AND status='menunggu'", (now(), kode))
        db().commit()
        return
    if st != "lunas":
        return
    k = db().execute("SELECT status FROM konsultasi WHERE scan_id=?", (t["scan_id"],)).fetchone()
    if p and p["status"] != "lunas" and k and k["status"] == "menunggu_bayar":
        # Pengguna membayar tagihan lama: jadikan tagihan itu yang berlaku
        db().execute("""UPDATE pembayaran SET kode=?, jumlah=?, metode=?, gateway=?, ref_gateway=?, status='menunggu'
                        WHERE scan_id=?""", (t["kode"], t["jumlah"], t["metode"], t["gateway"], t["ref_gateway"], t["scan_id"]))
        if p["kode"]:
            db().execute("UPDATE tagihan SET status='dibatalkan', diperbarui=? WHERE kode=? AND status='menunggu'", (now(), p["kode"]))
        db().commit()
        selesaikan_pembayaran(t["scan_id"])
        return
    cur = db().execute("UPDATE tagihan SET status='perlu_refund', dibayar=?, diperbarui=? WHERE kode=? AND status IN ('menunggu','dibatalkan')",
                       (now(), now(), kode))
    db().commit()
    if cur.rowcount:
        catat("pembayaran_ganda", kode, f"scan {t['scan_id']}: tagihan lama ikut dibayar, perlu dikembalikan")
        email_admin("Pembayaran ganda perlu dikembalikan", [
            f"Tagihan <b>{kode}</b> ({rupiah(t['jumlah'])}) dibayar padahal konsultasi untuk hasil scan ini sudah dibayar "
            "dengan tagihan lain. Kembalikan dana kepada pembudidaya, lalu tandai di Panel admin › Transaksi."],
            ("Buka Panel admin", url_web("admin#transaksi")))


# ---------- Xendit ----------
def xendit(method, path, body=None):
    """Panggil API Xendit. Kembalikan (kode_http, data_json). Kode 0 = tidak bisa terhubung."""
    auth = base64.b64encode((XENDIT_SECRET_KEY + ":").encode()).decode()
    req = urllib.request.Request(XENDIT_API + path, method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", "Authorization": "Basic " + auth})
    try:
        with urllib.request.urlopen(req, timeout=20) as res:
            return res.status, json.loads(res.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {}
    except (urllib.error.URLError, TimeoutError, OSError) as e:
        return 0, {"message": str(e)}


def buat_invoice_xendit(sid, kode, jumlah, metode, r):
    """Buat tagihan Xendit. Kembalikan (id_invoice, url_bayar, pesan_error)."""
    # Halaman bayar dibuka di tab baru; setelah selesai Xendit membuka halaman kecil
    # yang memberi tahu tab SiGura lalu menutup dirinya sendiri.
    kembali = url_web(f"bayar-selesai/{sid}")
    body = {
        "external_id": kode,
        "amount": int(jumlah),
        "currency": "IDR",
        "description": "Validasi hasil scan SiGura oleh ahli",
        "invoice_duration": 24 * 3600,
        "payer_email": r["u_email"],
        "customer": {"given_names": r["u_nama"][:50], "email": r["u_email"]},
        "items": [{"name": "Validasi hasil scan oleh ahli", "quantity": 1, "price": int(jumlah)}],
        "payment_methods": XENDIT_KANAL.get(metode),
        "success_redirect_url": kembali,
        "failure_redirect_url": kembali + "?gagal=1",
    }
    code, d = xendit("POST", "/v2/invoices", body)
    if code not in (200, 201):
        # Metode yang dipilih belum aktif di akun Xendit -> tampilkan semua metode yang aktif
        print(f"[xendit] gagal dengan metode {metode} ({code}): {d.get('error_code')} {d.get('message')}. Coba tanpa batasan metode.")
        body.pop("payment_methods")
        code, d = xendit("POST", "/v2/invoices", body)
    if code in (200, 201) and d.get("invoice_url"):
        return d["id"], d["invoice_url"], None
    print(f"[xendit] gagal membuat tagihan ({code}): {d}")
    if code == 401:
        return None, None, "Konfigurasi pembayaran tidak valid. Silakan hubungi administrator."
    if code == 403:
        return None, None, "Konfigurasi pembayaran belum lengkap. Silakan hubungi administrator."
    return None, None, "Layanan pembayaran sedang tidak dapat dihubungi. Silakan coba beberapa saat lagi."


@app.post("/api/xendit/notifikasi")
def xendit_notifikasi():
    """Webhook dari Xendit. Pasang di dashboard Xendit: Settings > Webhooks > Invoices > Invoice paid
    URL = https://domainkamu/api/xendit/notifikasi  (token verifikasi -> XENDIT_WEBHOOK_TOKEN)"""
    if GATEWAY != "xendit" or not XENDIT_WEBHOOK_TOKEN:
        return err("Webhook Xendit tidak aktif.", 404)
    if not hmac.compare_digest(request.headers.get("x-callback-token", ""), XENDIT_WEBHOOK_TOKEN):
        return err("Token webhook tidak valid.", 403)
    b = request.get_json(silent=True) or {}
    t = db().execute("SELECT kode FROM tagihan WHERE ref_gateway=? OR kode=?",
                     (str(b.get("id", "")), str(b.get("external_id", "")))).fetchone()
    if t:
        proses_tagihan(t["kode"])   # status selalu dicek ulang langsung ke API Xendit
    else:
        log.info("Notifikasi Xendit untuk tagihan tidak dikenal: %s (diabaikan)", b.get("external_id"))
    return jsonify({"message": "OK"})


@app.post("/api/scans/<int:sid>/transaksi")
@jwt_required()
def buat_transaksi(sid):
    """Langkah 'Pilih metode pembayaran' -> sistem membuat transaksi (kode baru tiap percobaan)."""
    metode = (request.get_json(silent=True) or {}).get("metode")
    if metode not in METODE_BAYAR:
        return err("Pilih metode pembayaran.")
    if tanya_ahli_tutup():   # jangan terima pembayaran baru kalau ahli sedang berhalangan
        return err(tanya_ahli_tutup(), 503)
    k = db().execute("""SELECT k.status FROM konsultasi k JOIN scans s ON s.id = k.scan_id
                        WHERE k.scan_id=? AND s.user_id=?""", (sid, uid())).fetchone()
    if not k:
        return err("Ajukan validasi terlebih dahulu sebelum melakukan pembayaran.", 404)
    if k["status"] != "menunggu_bayar":
        return err("Validasi ini sudah dibayar.", 409)

    lama = db().execute("SELECT kode, status, gateway, ref_gateway FROM pembayaran WHERE scan_id=?", (sid,)).fetchone()
    if lama and lama["status"] == "menunggu" and lama["gateway"] in ("midtrans", "xendit"):
        # Jangan sampai transaksi lama sudah dibayar lalu tertimpa transaksi baru
        sinkron_gateway(sid)
        if db().execute("SELECT status FROM pembayaran WHERE scan_id=?", (sid,)).fetchone()["status"] == "lunas":
            return jsonify(entry_json(get_entry_row(sid)))
        # batalkan tagihan lama supaya tidak bisa dibayar lagi
        batalkan_tagihan_gateway(lama)

    kode, jumlah = kode_transaksi(), layanan()["jumlah"]
    token = url = ref = None
    if GATEWAY == "xendit":
        ref, url, e = buat_invoice_xendit(sid, kode, jumlah, metode, get_entry_row(sid))
    elif GATEWAY == "midtrans":
        token, url, e = buat_snap(sid, kode, jumlah, metode, get_entry_row(sid))
    else:
        e = None
    if e:
        return err(e, 502)
    if lama:
        db().execute("UPDATE tagihan SET status='dibatalkan', diperbarui=? WHERE kode=? AND status='menunggu'", (now(), lama["kode"]))
        db().execute("""UPDATE pembayaran SET kode=?, jumlah=?, metode=?, status='menunggu', dibuat=?, dibayar=NULL,
                        gateway=?, snap_token=?, snap_url=?, ref_gateway=? WHERE scan_id=?""",
                     (kode, jumlah, metode, now(), GATEWAY, token, url, ref, sid))
    else:
        db().execute("""INSERT INTO pembayaran (scan_id,kode,jumlah,metode,status,dibuat,gateway,snap_token,snap_url,
                        ref_gateway) VALUES (?,?,?,?,'menunggu',?,?,?,?,?)""",
                     (sid, kode, jumlah, metode, now(), GATEWAY, token, url, ref))
    u = db().execute("SELECT id, nama, email FROM users WHERE id=?", (uid(),)).fetchone()
    db().execute("""INSERT INTO tagihan (kode,scan_id,user_id,nama,email,jumlah,metode,gateway,ref_gateway,status,dibuat)
                    VALUES (?,?,?,?,?,?,?,?,?,'menunggu',?)""",
                 (kode, sid, u["id"], u["nama"], u["email"], jumlah, metode, GATEWAY, ref, now()))
    catat("tagihan_dibuat", kode, f"scan {sid}, {METODE_BAYAR[metode]}, {rupiah(jumlah)}", commit=False)
    db().commit()
    return jsonify(entry_json(get_entry_row(sid)))


def batalkan_tagihan_gateway(t):
    """Minta payment gateway membatalkan tagihan yang belum dibayar (supaya tidak terbayar dua kali)."""
    if t["gateway"] == "xendit" and t["ref_gateway"] and XENDIT_SECRET_KEY:
        xendit("POST", f"/invoices/{t['ref_gateway']}/expire!")
    elif t["gateway"] == "midtrans" and MIDTRANS_AKTIF:
        midtrans("POST", f"{MIDTRANS_API}/v2/{t['kode']}/cancel")


@app.post("/api/scans/<int:sid>/refund")
@jwt_required()
def ajukan_refund(sid):
    """Pembudidaya dapat meminta dana kembali kalau ahli belum menjawab dalam BATAS_JAWAB_JAM jam."""
    k = db().execute("""SELECT k.status, k.dikirim, k.info_status FROM konsultasi k JOIN scans s ON s.id = k.scan_id
                        WHERE k.scan_id=? AND s.user_id=?""", (sid, uid())).fetchone()
    if not k:
        return err("Konsultasi tidak ditemukan.", 404)
    if k["status"] != "menunggu":
        return err("Pengembalian dana hanya dapat diajukan untuk konsultasi yang belum dijawab.", 409)
    if k["info_status"] == "diminta":
        return err("Ahli sedang menunggu info tambahan dari Anda. Batas waktu dijeda sampai Anda menjawab.", 409)
    if (k["dikirim"] or "") > now(BATAS_JAWAB_JAM):
        return err(f"Pengembalian dana dapat diajukan jika ahli belum menjawab dalam {BATAS_JAWAB_JAM} jam.", 409)
    alasan = ((request.get_json(silent=True) or {}).get("alasan") or "").strip()[:300] or "Belum dijawab melewati batas waktu"
    cur = db().execute("UPDATE konsultasi SET status='refund', refund_alasan=?, klaim_oleh=NULL, klaim_waktu=NULL "
                       "WHERE scan_id=? AND status='menunggu'", (alasan, sid))
    if not cur.rowcount:
        return err("Konsultasi baru saja dijawab ahli. Silakan muat ulang halaman.", 409)
    kode = db().execute("SELECT kode FROM pembayaran WHERE scan_id=?", (sid,)).fetchone()["kode"]
    db().execute("UPDATE tagihan SET status='refund_diminta', diperbarui=? WHERE kode=?", (now(), kode))
    catat("refund_diajukan", kode, alasan, commit=False)
    db().commit()
    email_admin("Pengajuan pengembalian dana", [
        f"Transaksi <b>{kode}</b> mengajukan pengembalian dana karena belum dijawab melewati {BATAS_JAWAB_JAM} jam.",
        f"Alasan: {htmllib.escape(alasan)}"], ("Proses di Panel admin", url_web("admin#transaksi")))
    return jsonify(entry_json(get_entry_row(sid)))


@app.put("/api/scans/<int:sid>/checklist")
@jwt_required()
def simpan_checklist(sid):
    """Centang langkah penanganan disimpan di server supaya tetap ada saat ganti perangkat."""
    langkah = (request.get_json(silent=True) or {}).get("langkah")
    if not isinstance(langkah, list) or not all(isinstance(x, int) and 0 <= x < 50 for x in langkah):
        return err("Data checklist tidak valid.")
    cur = db().execute("UPDATE scans SET checklist=? WHERE id=? AND user_id=?", (json.dumps(sorted(set(langkah))), sid, uid()))
    db().commit()
    return jsonify({"message": "OK"}) if cur.rowcount else err("Hasil scan tidak ditemukan.", 404)


@app.post("/api/scans/<int:sid>/cek-bayar")
@jwt_required()
def cek_bayar(sid):
    """Dipanggil frontend setelah popup Midtrans ditutup / berkala: cek status ke Midtrans."""
    if not db().execute("SELECT 1 FROM scans WHERE id=? AND user_id=?", (sid, uid())).fetchone():
        return err("Hasil scan tidak ditemukan.", 404)
    sinkron_gateway(sid)
    return jsonify(entry_json(get_entry_row(sid)))


@app.post("/api/midtrans/notifikasi")
def midtrans_notifikasi():
    """Webhook dari Midtrans. Pasang URL ini di dashboard Midtrans:
    Settings > Payment > Notification URL = https://domainkamu/api/midtrans/notifikasi"""
    if GATEWAY != "midtrans":
        return err("Midtrans tidak aktif.", 404)
    b = request.get_json(silent=True) or {}
    order_id = str(b.get("order_id", ""))
    tanda = hashlib.sha512((order_id + str(b.get("status_code", "")) + str(b.get("gross_amount", ""))
                            + MIDTRANS_SERVER_KEY).encode()).hexdigest()
    if not hmac.compare_digest(tanda, str(b.get("signature_key", ""))):
        return err("Tanda tangan tidak valid.", 403)
    if db().execute("SELECT 1 FROM tagihan WHERE kode=?", (order_id,)).fetchone():
        proses_tagihan(order_id)   # status dicek ulang langsung ke API Midtrans
    else:
        log.info("Notifikasi Midtrans untuk transaksi tidak dikenal: %s (diabaikan)", order_id)
    return jsonify({"message": "OK"})


@app.post("/api/scans/<int:sid>/bayar")
@jwt_required()
def bayar(sid):
    """Pembayaran SIMULASI (hanya kalau belum ada payment gateway). hasil = "berhasil" atau "gagal"."""
    if GATEWAY != "simulasi":
        return err("Pembayaran diproses melalui payment gateway.", 403)
    hasil = (request.get_json(silent=True) or {}).get("hasil", "berhasil")
    p = db().execute("""SELECT p.status FROM pembayaran p JOIN scans s ON s.id = p.scan_id
                        WHERE p.scan_id=? AND s.user_id=?""", (sid, uid())).fetchone()
    if not p:
        return err("Transaksi tidak ditemukan. Pilih metode pembayaran terlebih dahulu.", 404)
    if p["status"] == "lunas":
        return err("Transaksi ini sudah dibayar.", 409)
    if p["status"] == "gagal":
        return err("Transaksi ini gagal. Silakan coba lagi.", 409)

    if hasil == "gagal":
        db().execute("UPDATE pembayaran SET status='gagal' WHERE scan_id=?", (sid,))
        db().execute("UPDATE tagihan SET status='gagal', diperbarui=? WHERE kode=(SELECT kode FROM pembayaran WHERE scan_id=?)",
                     (now(), sid))
        db().commit()
    else:
        selesaikan_pembayaran(sid)
    return jsonify(entry_json(get_entry_row(sid)))


@app.get("/api/validator/riwayat")
@role_required("validator")
def riwayat_validasi():
    """Riwayat validasi yang sudah dilakukan validator yang login."""
    rows = db().execute(ENTRY_SQL + " WHERE k.validator_id=? AND k.status='selesai' ORDER BY k.divalidasi DESC",
                        (uid(),)).fetchall()
    return jsonify([entry_json(r) for r in rows])


@app.get("/api/validator/notifikasi")
@role_required("validator")
def notifikasi_validator():
    n = db().execute("SELECT COUNT(*) FROM konsultasi WHERE status='menunggu'").fetchone()[0]
    return jsonify({"menunggu": n})


@app.patch("/api/scans/<int:sid>/dibaca")
@jwt_required()
def tandai_dibaca(sid):
    cur = db().execute("""
        UPDATE konsultasi SET dibaca=1
        WHERE scan_id=? AND dibaca=0 AND status='selesai' AND scan_id IN (SELECT id FROM scans WHERE user_id=?)
    """, (sid, uid()))
    db().commit()
    if cur.rowcount:
        catat("dibaca", f"scan:{sid}")
    return jsonify({"message": "OK"})


@app.get("/api/notifikasi")
@jwt_required()
def notifikasi():
    n = db().execute("""
        SELECT COUNT(*) FROM konsultasi k JOIN scans s ON s.id = k.scan_id
        WHERE s.user_id=? AND k.status='selesai' AND k.dibaca=0
    """, (uid(),)).fetchone()[0]
    info = db().execute("""SELECT COUNT(*) FROM konsultasi k JOIN scans s ON s.id = k.scan_id
                           WHERE s.user_id=? AND k.status='menunggu' AND k.info_status='diminta'""", (uid(),)).fetchone()[0]
    return jsonify({"balasan_baru": n, "info_diminta": info})


# =========================================================
# Validator (hanya konsultasi yang sudah dibayar - BR-04)
# =========================================================
@app.get("/api/konsultasi")
@role_required("validator", "admin")
def semua_konsultasi():
    rows = db().execute(ENTRY_SQL + " WHERE k.status IN ('menunggu','selesai') ORDER BY k.dikirim").fetchall()
    return jsonify([entry_json(r) for r in rows])


def alasan_terkunci(sid):
    """Pesan kenapa validator yang login tidak bisa menjawab konsultasi ini (None = boleh)."""
    r = get_entry_row(sid)
    if not r or not r["k_id"] or r["status"] not in ("menunggu", "selesai"):
        return "Konsultasi tidak ditemukan atau belum dibayar.", 404
    if r["status"] == "selesai" and r["validator_id"] != uid():
        nama = (r["validator_nama"] or r["v_nama"] or "validator lain").split(",")[0]
        return f"Konsultasi ini sudah dijawab oleh {nama}. Hanya {nama} yang dapat mengubah jawabannya.", 409
    if r["status"] == "menunggu" and klaim_aktif(r) and r["klaim_oleh"] != uid():
        return f"Konsultasi ini sedang ditangani {(r['c_nama'] or 'validator lain').split(',')[0]}. Pilih konsultasi lain.", 409
    return None


@app.post("/api/scans/<int:sid>/klaim")
@role_required("validator")
def klaim(sid):
    """Ambil (atau perpanjang) klaim. Dipanggil saat validator mulai mengisi jawaban."""
    sebelum = db().execute("SELECT klaim_oleh FROM konsultasi WHERE scan_id=?", (sid,)).fetchone()
    cur = db().execute("""
        UPDATE konsultasi SET klaim_oleh=?, klaim_waktu=?
        WHERE scan_id=? AND status='menunggu'
          AND (klaim_oleh IS NULL OR klaim_oleh=? OR klaim_waktu IS NULL OR klaim_waktu <= ?)
    """, (uid(), now(), sid, uid(), batas_klaim()))
    db().commit()
    if not cur.rowcount:
        alasan = alasan_terkunci(sid) or ("Konsultasi ini sudah dijawab.", 409)
        return err(*alasan)
    if not sebelum or sebelum["klaim_oleh"] != uid():
        catat("diklaim", f"scan:{sid}")
    return jsonify(entry_json(get_entry_row(sid)))


@app.delete("/api/scans/<int:sid>/klaim")
@role_required("validator")
def lepas_klaim(sid):
    db().execute("UPDATE konsultasi SET klaim_oleh=NULL, klaim_waktu=NULL WHERE scan_id=? AND klaim_oleh=?",
                 (sid, uid()))
    db().commit()
    r = get_entry_row(sid)
    return jsonify(entry_json(r)) if r else err("Konsultasi tidak ditemukan.", 404)


@app.post("/api/scans/<int:sid>/minta-info")
@role_required("validator")
def minta_info(sid):
    """Ahli meminta info tambahan (foto lain, kondisi air, ...). Batas 24 jam dijeda sampai pembudidaya menjawab."""
    tanya = ((request.get_json(silent=True) or {}).get("pertanyaan") or "").strip()[:500]
    if len(tanya) < 5:
        return err("Tulis pertanyaan untuk pembudidaya.")
    alasan = alasan_terkunci(sid)
    if alasan:
        return err(*alasan)
    nama = db().execute("SELECT nama FROM users WHERE id=?", (uid(),)).fetchone()["nama"]
    cur = db().execute("""UPDATE konsultasi SET info_status='diminta', info_tanya=?, info_tanya_waktu=?, info_tanya_oleh=?,
                                 info_jawab=NULL, info_foto=NULL, info_jawab_waktu=NULL, klaim_oleh=?, klaim_waktu=?
                          WHERE scan_id=? AND status='menunggu' AND COALESCE(info_status,'') != 'diminta'""",
                       (tanya, now(), nama, uid(), now(), sid))
    if not cur.rowcount:
        return err("Pertanyaan sebelumnya belum dijawab pembudidaya.", 409)
    catat("info_diminta", f"scan:{sid}", tanya[:200], commit=False)
    db().commit()
    r = get_entry_row(sid)
    kirim_email(r["u_email"], "Ahli membutuhkan info tambahan", [
        f"Yth. {htmllib.escape(r['u_nama'])},",
        "Ahli yang memeriksa hasil scan Anda membutuhkan info tambahan sebelum memberi jawaban:",
        f"<i>{htmllib.escape(tanya)}</i>",
        f"Batas waktu jawaban ahli dijeda sampai Anda membalas."],
        ("Balas sekarang", url_web(f"hasil/{sid}")))
    return jsonify(entry_json(r))


@app.post("/api/scans/<int:sid>/info")
@jwt_required()
def jawab_info(sid):
    """Pembudidaya membalas permintaan info: teks wajib, foto opsional (multipart: jawaban, file)."""
    k = db().execute("""SELECT k.info_status, k.info_tanya_waktu, k.dikirim FROM konsultasi k JOIN scans s ON s.id=k.scan_id
                        WHERE k.scan_id=? AND s.user_id=? AND k.status='menunggu'""", (sid, uid())).fetchone()
    if not k or k["info_status"] != "diminta":
        return err("Tidak ada pertanyaan dari ahli yang perlu dijawab.", 409)
    jawab = (request.form.get("jawaban") or "").strip()[:1000]
    if not jawab:
        return err("Tulis jawaban untuk ahli.")
    nama_foto = None
    f = request.files.get("file")
    if f and f.filename:
        data = f.read()
        if len(data) > MAX_SIZE:
            return err("Ukuran foto melebihi 5 MB.")
        try:
            img = Image.open(BytesIO(data))
            img.load()
        except (UnidentifiedImageError, OSError):
            return err("File bukan gambar yang valid.")
        if img.format not in ("JPEG", "PNG"):
            return err("Format foto tidak didukung. Gunakan JPG atau PNG.")
        nama_foto = f"info-{uuid.uuid4().hex}.jpg"
        im = foto_landscape(img)
        im.save(os.path.join(UPLOAD_DIR, nama_foto), "JPEG", quality=85)
    # Geser batas waktu sebanyak lamanya jeda (saat ahli menunggu jawaban)
    jeda = datetime.now(timezone.utc) - datetime.fromisoformat(k["info_tanya_waktu"])
    dikirim_baru = (datetime.fromisoformat(k["dikirim"]) + jeda).isoformat()
    cur = db().execute("""UPDATE konsultasi SET info_status='dijawab', info_jawab=?, info_foto=?, info_jawab_waktu=?,
                                 dikirim=?, peringatan_terkirim=0
                          WHERE scan_id=? AND info_status='diminta'""", (jawab, nama_foto, now(), dikirim_baru, sid))
    if not cur.rowcount:
        if nama_foto:
            hapus_file([nama_foto])
        return err("Jawaban sudah terkirim.", 409)
    catat("info_dijawab", f"scan:{sid}", f"jeda {round(jeda.total_seconds() / 3600, 1)} jam", commit=False)
    db().commit()
    return jsonify(entry_json(get_entry_row(sid)))


@app.put("/api/scans/<int:sid>/validasi")
@role_required("validator")
def validasi(sid):
    b = request.get_json(silent=True) or {}
    diagnosis = b.get("diagnosis")
    keparahan = b.get("keparahan")
    pesan = (b.get("pesan") or "").strip()
    # Nama penjawab selalu diambil dari akun validator (bukan dari isian browser) supaya tidak bisa dipalsukan
    nama = db().execute("SELECT nama FROM users WHERE id=?", (uid(),)).fetchone()["nama"]
    lama = db().execute("SELECT status, diagnosis, keparahan, pesan, validator_nama FROM konsultasi WHERE scan_id=?",
                        (sid,)).fetchone()

    kurang = []
    if diagnosis not in diagnosis_valid():
        kurang.append("diagnosis")
    if diagnosis != "sehat" and keparahan not in ("ringan", "sedang", "berat"):
        kurang.append("tingkat keparahan")
    if not pesan:
        kurang.append("rekomendasi penanganan")
    if kurang:
        return err("Mohon lengkapi: " + ", ".join(kurang) + ".")

    # Satu perintah UPDATE dengan syarat, jadi kalau dua validator menekan "Kirim" bersamaan
    # hanya satu yang berhasil (SQLite menjalankan penulisan satu per satu).
    #  - konsultasi baru: boleh kalau tidak diklaim orang lain (atau klaimnya sudah kedaluwarsa)
    #  - jawaban yang sudah ada: hanya boleh diubah oleh validator yang menjawab
    kep_simpan = None if diagnosis == "sehat" else keparahan
    cur = db().execute("""
        UPDATE konsultasi SET status='selesai', diagnosis=?, keparahan=?, pesan=?,
               validator_id=?, validator_nama=?, divalidasi=COALESCE(divalidasi, ?), dibaca=0,
               klaim_oleh=NULL, klaim_waktu=NULL,
               info_status=CASE WHEN info_status='diminta' THEN NULL ELSE info_status END,
               diperbarui=CASE WHEN status='selesai' THEN ? ELSE diperbarui END
        WHERE scan_id=? AND (
              (status='menunggu' AND (klaim_oleh IS NULL OR klaim_oleh=? OR klaim_waktu IS NULL OR klaim_waktu <= ?))
           OR (status='selesai' AND validator_id=?))
    """, (diagnosis, kep_simpan, pesan, uid(), nama, now(), now(), sid, uid(), batas_klaim(), uid()))
    if not cur.rowcount:
        db().rollback()
        return err(*(alasan_terkunci(sid) or ("Konsultasi ini sudah dijawab validator lain.", 409)))
    revisi = lama is not None and lama["status"] == "selesai"
    if revisi:   # simpan versi lama supaya perubahan bisa ditelusuri
        db().execute("""INSERT INTO konsultasi_revisi (scan_id,diagnosis,keparahan,pesan,validator_nama,waktu)
                        VALUES (?,?,?,?,?,?)""", (sid, lama["diagnosis"], lama["keparahan"], lama["pesan"], lama["validator_nama"], now()))
    catat("jawaban_diperbarui" if revisi else "dijawab", f"scan:{sid}", f"diagnosis {diagnosis}", commit=False)
    db().commit()
    r = get_entry_row(sid)

    # Email hasil validasi ke pengguna
    esc = htmllib.escape
    kep = f" (keparahan {r['keparahan']})" if r["keparahan"] else ""
    baris = [
        f"Yth. {esc(r['u_nama'])},",
        (f"Ahli memperbarui jawaban untuk hasil scan Anda tertanggal {tgl_id(r['created_at'])}."
         if revisi else f"Ahli telah memeriksa hasil scan Anda tertanggal {tgl_id(r['created_at'])}."),
        f"Diagnosis: <b>{nama_label(diagnosis)}</b>{kep}",
    ]
    if diagnosis != r["label"]:
        baris.append(f"Catatan: ahli mengoreksi hasil model dari {nama_label(r['label'])} "
                     f"menjadi {nama_label(diagnosis)}.")
    baris.append("Rekomendasi penanganan khusus:<br>" + esc(pesan).replace("\n", "<br>"))
    baris.append(f"Divalidasi oleh {esc(nama)}.")
    kirim_email(r["u_email"], "Jawaban ahli diperbarui" if revisi else "Hasil validasi SiGura sudah keluar", baris,
                ("Lihat hasil lengkap", url_web(f"hasil/{sid}")))
    return jsonify(entry_json(r))


# ---------- Data contoh untuk halaman validator ----------
def gambar_dummy(jenis):
    """Ilustrasi ikan sederhana supaya data contoh punya foto."""
    im = Image.new("RGB", (480, 320), "#e7f1f4")
    d = ImageDraw.Draw(im)
    d.rectangle([0, 268, 480, 320], fill="#d3e6ec")
    d.polygon([(85, 160), (24, 100), (40, 160), (24, 220)], fill="#6f7f92")        # ekor
    d.polygon([(190, 95), (240, 45), (320, 60), (345, 120)], fill="#6f7f92")      # sirip atas
    d.polygon([(195, 225), (235, 272), (300, 265), (325, 215)], fill="#6f7f92")   # sirip bawah
    d.ellipse([70, 65, 420, 260] if jenis == "kembung" else [70, 88, 420, 236], fill="#8c9bab")
    rnd = random.Random(jenis)
    if jenis == "bakteri":
        for x, y, rx, ry in [(220, 150, 30, 18), (285, 185, 18, 12), (165, 185, 14, 9), (330, 130, 12, 8)]:
            d.ellipse([x - rx, y - ry, x + rx, y + ry], fill="#c4473d")
    elif jenis == "white_spot":
        for _ in range(45):
            x, y, r = rnd.randint(110, 370), rnd.randint(110, 215), rnd.randint(2, 4)
            d.ellipse([x - r, y - r, x + r, y + r], fill="white")
    elif jenis == "jamur":
        for cx, cy in [(140, 110), (260, 190)]:
            for _ in range(7):
                x, y, r = cx + rnd.randint(-18, 18), cy + rnd.randint(-12, 12), rnd.randint(8, 14)
                d.ellipse([x - r, y - r, x + r, y + r], fill="#f4f7f8")
    elif jenis == "kutu_ikan":
        for x, y in [(190, 140), (290, 175), (240, 120)]:
            d.ellipse([x - 9, y - 6, x + 9, y + 6], fill="#7a6a3a")
        for x, y in [(210, 180), (265, 145), (170, 170)]:
            d.ellipse([x - 3, y - 3, x + 3, y + 3], fill="#c4473d")
    d.ellipse([366, 140, 386, 160], fill="white")
    d.ellipse([372, 144, 384, 156], fill="#1c2b3a")
    name = f"contoh-{uuid.uuid4().hex[:10]}.jpg"
    im.save(os.path.join(UPLOAD_DIR, name), "JPEG", quality=90)
    return name


CONTOH = [
    {"nama": "Pak Slamet", "lokasi": "Tulungagung", "label": "jamur", "conf": 0.68, "jam": 2, "foto": "bakteri",
     "catatan": "Ada 6 ikan dengan luka merah di badan, 2 ikan sudah mati kemarin. Air kolam agak keruh."},
    {"nama": "Bu Rini", "lokasi": "Blitar", "label": "parasit", "conf": 0.86, "jam": 5, "foto": "white_spot",
     "catatan": "Bintik putih makin banyak sejak cuaca dingin. Ikan sering menggesekkan badan ke dinding kolam."},
    {"nama": "Mas Dodi", "lokasi": "Sidoarjo", "label": "jamur", "conf": 0.84, "jam": 26,
     "catatan": "Muncul lapisan putih di sirip setelah sortir panen minggu lalu."},
    {"nama": "Pak Hadi", "lokasi": "Kediri", "label": "jamur", "conf": 0.58, "jam": 50, "foto": "kembung",
     "catatan": "Perut ikan membesar, sisik berdiri, ikan diam di dasar kolam.",
     "validasi": ("bakteri", "berat",
                  "Gejala mengarah ke infeksi bakteri (dropsy).\n1. Segera pisahkan ikan yang perutnya membesar.\n2. Ganti sepertiga air kolam dan hentikan pakan 1 hari.\n3. Hubungi saya untuk pemeriksaan langsung minggu ini.")},
    {"nama": "Bu Wati", "lokasi": "Lamongan", "label": "parasit", "conf": 0.81, "jam": 74, "foto": "kutu_ikan",
     "catatan": "Ada titik merah kecil di kulit, ikan gelisah dan sering loncat.",
     "validasi": ("kutu_ikan", "sedang",
                  "Dari foto terlihat kutu ikan (Argulus).\n1. Cabut kutu yang terlihat dengan pinset.\n2. Rendam ikan dengan larutan garam ikan sesuai dosis anjuran.\n3. Kuras dan keringkan kolam setelah panen.")},
]


@app.post("/api/dev/seed")
@role_required("validator", "admin")
def seed():
    if PRODUCTION:
        return err("Data contoh dinonaktifkan di server produksi.", 403)
    c = db()
    lama = c.execute("""SELECT s.image_path FROM scans s JOIN users u ON u.id=s.user_id
                        WHERE u.email LIKE ?""", ("%" + DUMMY_DOMAIN,)).fetchall()
    c.execute("DELETE FROM users WHERE email LIKE ?", ("%" + DUMMY_DOMAIN,))
    hapus_file([r["image_path"] for r in lama])

    validator = c.execute("SELECT id FROM users WHERE role='validator' ORDER BY id LIMIT 1").fetchone()
    pw = generate_password_hash(uuid.uuid4().hex)
    for i, x in enumerate(CONTOH):
        u = c.execute("INSERT INTO users (nama,email,password_hash,lokasi,created_at) VALUES (?,?,?,?,?)",
                      (x["nama"], f"contoh{i}{DUMMY_DOMAIN}", pw, x["lokasi"], now(200)))
        s = c.execute("INSERT INTO scans (user_id,image_path,label,confidence,demo,created_at) VALUES (?,?,?,?,?,?)",
                      (u.lastrowid, gambar_dummy(x.get("foto", x["label"])), x["label"], x["conf"], 0, now(x["jam"] + 0.2)))
        sid = s.lastrowid
        c.execute("INSERT INTO pembayaran (scan_id,kode,jumlah,metode,status,dibuat,dibayar) VALUES (?,?,?,?,?,?,?)",
                  (sid, kode_transaksi(), layanan()["jumlah"], random.choice(list(METODE_BAYAR)), "lunas",
                   now(x["jam"] + 0.1), now(x["jam"])))
        if "validasi" in x:
            diag, kep, pesan = x["validasi"]
            c.execute("""INSERT INTO konsultasi (scan_id,catatan_user,status,diagnosis,keparahan,pesan,
                         validator_id,validator_nama,dikirim,divalidasi,dibaca)
                         VALUES (?,?,'selesai',?,?,?,?,?,?,?,1)""",
                      (sid, x["catatan"], diag, kep, pesan, validator["id"] if validator else None,
                       "Budi, Ahli Kesehatan Ikan", now(x["jam"]), now(x["jam"] - 3)))
        else:
            c.execute("INSERT INTO konsultasi (scan_id,catatan_user,status,dikirim) VALUES (?,?,'menunggu',?)",
                      (sid, x["catatan"], now(x["jam"])))
    c.commit()
    return jsonify({"message": "Data contoh dimuat."})


# =========================================================
# Admin / pengelola
# =========================================================
@app.get("/api/admin/ringkasan")
@role_required("admin")
def admin_ringkasan():
    c = db()
    one = lambda q, *a: c.execute(q, a).fetchone()[0]  # noqa: E731
    return jsonify({
        "pembudidaya": one("SELECT COUNT(*) FROM users WHERE role='pembudidaya' AND email NOT LIKE ?", "%" + DUMMY_DOMAIN),
        "validator": one("SELECT COUNT(*) FROM users WHERE role='validator'"),
        "admin": one("SELECT COUNT(*) FROM users WHERE role='admin'"),
        "pemeriksaan": one("SELECT COUNT(*) FROM scans"),
        "hasil": {r["label"]: r["n"] for r in c.execute("SELECT label, COUNT(*) n FROM scans GROUP BY label")},
        "konsultasi_menunggu": one("SELECT COUNT(*) FROM konsultasi WHERE status='menunggu'"),
        "konsultasi_selesai": one("SELECT COUNT(*) FROM konsultasi WHERE status='selesai'"),
        "transaksi_lunas": one("SELECT COUNT(*) FROM tagihan WHERE status='lunas'"),
        "transaksi_menunggu": one("SELECT COUNT(*) FROM tagihan WHERE status='menunggu'"),
        "pendapatan": one("SELECT COALESCE(SUM(jumlah),0) FROM tagihan WHERE status IN ('lunas','refund_diminta')"),
        "perlu_refund": one("SELECT COUNT(*) FROM tagihan WHERE status IN ('perlu_refund','refund_diminta')"),
        "konsultasi_terlambat": one("SELECT COUNT(*) FROM konsultasi WHERE status='menunggu' AND dikirim <= ? "
                                    "AND COALESCE(info_status,'') != 'diminta'", now(BATAS_JAWAB_JAM)),
        "email_aktif": bool(email_cfg().get("aktif")),
        "kontak_diisi": bool(layanan()["kontak"]["email"] or layanan()["kontak"]["wa"]),
        "tanya_tutup": layanan()["tutup"],
        "model": model_jenis,
        # Grafik dasbor: 14 hari terakhir (tanggal WIB)
        "harian": harian_admin(c),
        "pengguna_baru_7h": one("SELECT COUNT(*) FROM users WHERE role='pembudidaya' AND created_at >= ? AND email NOT LIKE ?",
                                now(24 * 7), "%" + DUMMY_DOMAIN),
        "scan_7h": one("SELECT COUNT(*) FROM scans WHERE created_at >= ?", now(24 * 7)),
    })


def harian_admin(c):
    wib = timezone(timedelta(hours=7))
    hari = [(datetime.now(wib) - timedelta(days=i)).date() for i in range(13, -1, -1)]
    data = {d.isoformat(): {"tanggal": d.isoformat(), "scan": 0, "pendapatan": 0, "konsultasi": 0} for d in hari}
    batas = now(24 * 15)
    for r in c.execute("SELECT created_at FROM scans WHERE created_at >= ?", (batas,)):
        k = datetime.fromisoformat(r[0]).astimezone(wib).date().isoformat()
        if k in data:
            data[k]["scan"] += 1
    for r in c.execute("SELECT dibayar, jumlah FROM tagihan WHERE dibayar >= ? AND status IN ('lunas','refund_diminta')", (batas,)):
        k = datetime.fromisoformat(r[0]).astimezone(wib).date().isoformat()
        if k in data:
            data[k]["pendapatan"] += r[1] or 0
            data[k]["konsultasi"] += 1
    return list(data.values())


@app.get("/api/admin/users")
@role_required("admin")
def admin_users():
    rows = db().execute("""
        SELECT u.*, (SELECT COUNT(*) FROM scans s WHERE s.user_id=u.id) AS jumlah_scan,
               (SELECT COUNT(*) FROM konsultasi k WHERE k.validator_id=u.id) AS jumlah_validasi
        FROM users u ORDER BY CASE u.role WHEN 'admin' THEN 0 WHEN 'validator' THEN 1 ELSE 2 END, u.created_at DESC
    """).fetchall()
    return jsonify([{**user_json(r), "created_at": r["created_at"], "jumlah_scan": r["jumlah_scan"],
                     "jumlah_validasi": r["jumlah_validasi"], "contoh": r["email"].endswith(DUMMY_DOMAIN)}
                    for r in rows])


@app.post("/api/admin/users")
@role_required("admin")
def admin_tambah_user():
    b = request.get_json(silent=True) or {}
    new_id, e = buat_user(b.get("nama"), b.get("email"), b.get("password") or "", b.get("lokasi"),
                          b.get("role") or "validator")
    if e:
        return err(e, 409 if "terdaftar" in e else 400)
    db().execute("UPDATE users SET email_verifikasi=1, spesialisasi=?, bio=? WHERE id=?",   # dibuat admin: dianggap terverifikasi
                 ((b.get("spesialisasi") or "").strip()[:100] or None, (b.get("bio") or "").strip()[:400] or None, new_id))
    catat("admin_tambah_akun", f"user:{new_id}", f"{b.get('nama')} sebagai {b.get('role') or 'validator'}")
    return jsonify({"message": "Akun dibuat.", "id": new_id}), 201


def admin_terakhir(user_id):
    """True kalau user_id adalah satu-satunya super admin."""
    r = db().execute("SELECT role FROM users WHERE id=?", (user_id,)).fetchone()
    return bool(r and r["role"] == "admin"
                and db().execute("SELECT COUNT(*) FROM users WHERE role='admin'").fetchone()[0] <= 1)


@app.patch("/api/admin/users/<int:user_id>")
@role_required("admin")
def admin_ubah_user(user_id):
    b = request.get_json(silent=True) or {}
    if user_id == uid():
        return err("Tidak dapat mengubah role akun sendiri.")
    role = b.get("role")
    if role not in ROLES:
        return err("Role tidak dikenal.")
    if role != "admin" and admin_terakhir(user_id):
        return err("Minimal harus ada satu super admin.")
    cur = db().execute("UPDATE users SET role=? WHERE id=?", (role, user_id))
    if role != "validator":   # klaim yang sedang dipegang dilepas supaya konsultasi tidak terkunci
        db().execute("UPDATE konsultasi SET klaim_oleh=NULL, klaim_waktu=NULL WHERE klaim_oleh=?", (user_id,))
    db().commit()
    if cur.rowcount:
        catat("admin_ubah_role", f"user:{user_id}", f"role baru: {role}")
    return jsonify({"message": "Role diperbarui."}) if cur.rowcount else err("Akun tidak ditemukan.", 404)


@app.post("/api/admin/users/<int:user_id>/tautan-reset")
@role_required("admin")
def admin_tautan_reset(user_id):
    """Untuk pengguna yang tidak bisa menerima email: admin membuat tautan reset (berlaku 24 jam) lalu mengirimkannya."""
    u = db().execute("SELECT id, nama, email FROM users WHERE id=?", (user_id,)).fetchone()
    if not u:
        return err("Akun tidak ditemukan.", 404)
    t = buat_token_sekali(u["id"], "reset", 24)
    tautan = url_web(f"akun?reset={t}")
    # Langsung dikirim ke email pengguna; tautan juga dikembalikan ke admin sebagai cadangan (mis. lewat WhatsApp)
    kirim_email(u["email"], "Atur ulang kata sandi SiGura", [
        f"Yth. {htmllib.escape(u['nama'])},",
        "Admin SiGura membuatkan tautan untuk mengatur ulang kata sandi akun Anda. Tautan berlaku 24 jam "
        "dan hanya dapat dipakai sekali.",
        "Abaikan email ini jika Anda tidak memintanya."], ("Atur ulang kata sandi", tautan))
    catat("admin_kirim_tautan_reset", f"user:{user_id}", u["nama"])
    return jsonify({"tautan": tautan, "berlaku": "24 jam", "email": u["email"], "email_aktif": bool(email_cfg().get("aktif"))})


@app.delete("/api/admin/users/<int:user_id>")
@role_required("admin")
def admin_hapus_user(user_id):
    if user_id == uid():
        return err("Tidak dapat menghapus akun sendiri.")
    if admin_terakhir(user_id):
        return err("Minimal harus ada satu super admin.")
    target = db().execute("SELECT nama, email FROM users WHERE id=?", (user_id,)).fetchone()
    if not target:
        return err("Akun tidak ditemukan.", 404)
    files = hapus_data_akun(user_id)
    catat("admin_hapus_akun", f"user:{user_id}", f"{target['nama']} <{target['email']}>")
    hapus_file(files)
    return jsonify({"message": "Akun dihapus."})


def hapus_data_akun(user_id):
    """Hapus akun beserta scan & fotonya. Catatan transaksi tetap disimpan tanpa data pribadi."""
    files = [r["image_path"] for r in db().execute("SELECT image_path FROM scans WHERE user_id=?", (user_id,))]
    files += [r["info_foto"] for r in db().execute("""SELECT k.info_foto FROM konsultasi k JOIN scans s ON s.id=k.scan_id
                                                       WHERE s.user_id=? AND k.info_foto IS NOT NULL""", (user_id,))]
    for t in db().execute("SELECT kode, status, gateway, ref_gateway FROM pembayaran WHERE status='menunggu' "
                          "AND scan_id IN (SELECT id FROM scans WHERE user_id=?)", (user_id,)).fetchall():
        batalkan_tagihan_gateway(t)
        db().execute("UPDATE tagihan SET status='dibatalkan', diperbarui=? WHERE kode=? AND status='menunggu'", (now(), t["kode"]))
    db().execute("UPDATE tagihan SET user_id=NULL, nama=NULL, email=NULL WHERE user_id=?", (user_id,))
    db().execute("UPDATE konsultasi SET validator_id=NULL WHERE validator_id=?", (user_id,))
    db().execute("UPDATE konsultasi SET klaim_oleh=NULL, klaim_waktu=NULL WHERE klaim_oleh=?", (user_id,))
    db().execute("DELETE FROM users WHERE id=?", (user_id,))
    db().commit()
    return files


@app.get("/api/admin/pemeriksaan")
@role_required("admin")
def admin_pemeriksaan():
    rows = db().execute(ENTRY_SQL + " ORDER BY s.created_at DESC LIMIT 300").fetchall()
    return jsonify([entry_json(r) for r in rows])


@app.get("/api/admin/transaksi")
@role_required("admin")
def admin_transaksi():
    rows = db().execute("""SELECT t.*, k.status AS konsul_status, (s.id IS NOT NULL) AS scan_ada
                           FROM tagihan t LEFT JOIN konsultasi k ON k.scan_id = t.scan_id
                           LEFT JOIN scans s ON s.id = t.scan_id
                           ORDER BY t.dibuat DESC LIMIT 500""").fetchall()
    return jsonify([{
        "kode": r["kode"], "scanId": r["scan_id"] if r["scan_ada"] else None, "nama": r["nama"], "email": r["email"],
        "jumlah": r["jumlah"], "metode": METODE_BAYAR.get(r["metode"], r["metode"]), "gateway": r["gateway"],
        "status": r["status"], "dibuat": r["dibuat"], "dibayar": r["dibayar"], "catatan": r["catatan"],
        "konsultasi": r["konsul_status"],
    } for r in rows])


@app.get("/api/admin/transaksi/<kode>/jejak")
@role_required("admin")
def admin_jejak_transaksi(kode):
    """Kronologi satu transaksi: dibuat, dibayar, diklaim, dijawab, dibaca, refund (untuk sengketa)."""
    t = db().execute("SELECT scan_id FROM tagihan WHERE kode=?", (kode,)).fetchone()
    if not t:
        return err("Transaksi tidak ditemukan.", 404)
    rows = db().execute("""SELECT waktu, aktor_nama, jenis, target, detail FROM aktivitas
                           WHERE target=? OR target=? ORDER BY waktu""", (kode, f"scan:{t['scan_id']}")).fetchall()
    return jsonify([dict(r) for r in rows])


@app.post("/api/admin/transaksi/<kode>/refund")
@role_required("admin")
def admin_refund(kode):
    """aksi: 'kembalikan' (dana sudah dikembalikan manual) atau 'tolak' (pengajuan refund ditolak)."""
    b = request.get_json(silent=True) or {}
    aksi, catatan = b.get("aksi"), (b.get("catatan") or "").strip()[:300]
    t = db().execute("SELECT * FROM tagihan WHERE kode=?", (kode,)).fetchone()
    if not t:
        return err("Transaksi tidak ditemukan.", 404)
    if aksi == "kembalikan":
        if t["status"] not in ("lunas", "perlu_refund", "refund_diminta"):
            return err("Hanya transaksi yang sudah dibayar yang dapat dikembalikan.")
        if not catatan:
            return err("Isi catatan pengembalian, misalnya bank dan nomor referensi transfer.")
        db().execute("UPDATE tagihan SET status='dikembalikan', catatan=?, diperbarui=? WHERE kode=?", (catatan, now(), kode))
        aktif = db().execute("SELECT 1 FROM pembayaran WHERE kode=?", (kode,)).fetchone()
        if aktif:   # tagihan yang berlaku untuk konsultasi -> konsultasi dibatalkan
            db().execute("UPDATE konsultasi SET status='dibatalkan', klaim_oleh=NULL, klaim_waktu=NULL "
                         "WHERE scan_id=? AND status IN ('menunggu','refund')", (t["scan_id"],))
        catat("refund_dikembalikan", kode, catatan, commit=False)
        db().commit()
        if t["email"]:
            kirim_email(t["email"], "Dana konsultasi telah dikembalikan", [
                f"Yth. {htmllib.escape(t['nama'] or 'Pelanggan SiGura')},",
                f"Dana sebesar <b>{rupiah(t['jumlah'])}</b> untuk transaksi <b>{kode}</b> telah dikembalikan.",
                f"Keterangan: {htmllib.escape(catatan)}"])
        return jsonify({"message": "Transaksi ditandai sudah dikembalikan."})
    if aksi == "tolak":
        if t["status"] != "refund_diminta":
            return err("Tidak ada pengajuan pengembalian dana untuk transaksi ini.")
        db().execute("UPDATE tagihan SET status='lunas', catatan=?, diperbarui=? WHERE kode=?", (catatan, now(), kode))
        db().execute("UPDATE konsultasi SET status='menunggu' WHERE scan_id=? AND status='refund'", (t["scan_id"],))
        catat("refund_ditolak", kode, catatan, commit=False)
        db().commit()
        if t["email"]:
            kirim_email(t["email"], "Pengajuan pengembalian dana tidak disetujui", [
                f"Yth. {htmllib.escape(t['nama'] or 'Pelanggan SiGura')},",
                "Konsultasi Anda dikembalikan ke antrian ahli dan akan segera dijawab.",
                f"Keterangan: {htmllib.escape(catatan or '-')}"], ("Lihat status", url_web(f"hasil/{t['scan_id']}")))
        return jsonify({"message": "Pengajuan ditolak; konsultasi kembali ke antrian."})
    return err("Aksi tidak dikenal.")


@app.get("/api/admin/aktivitas")
@role_required("admin")
def admin_aktivitas():
    rows = db().execute("SELECT waktu, aktor_nama, jenis, target, detail FROM aktivitas "
                        "WHERE jenis NOT LIKE 'migrasi%' ORDER BY id DESC LIMIT 300").fetchall()
    return jsonify([dict(r) for r in rows])


@app.get("/api/admin/ekspor-koreksi")
@role_required("admin")
def admin_ekspor_koreksi():
    """CSV pasangan foto + hasil model + diagnosis ahli, untuk melatih ulang model."""
    import csv, io as _io
    buf = _io.StringIO()
    w = csv.writer(buf)
    w.writerow(["scan_id", "foto", "hasil_model", "keyakinan_model", "diagnosis_ahli", "keparahan", "divalidasi"])
    for r in db().execute("""SELECT s.id, s.image_path, s.label, s.confidence, k.diagnosis, k.keparahan, k.divalidasi
                             FROM scans s JOIN konsultasi k ON k.scan_id = s.id
                             WHERE k.status='selesai' AND s.demo=0 ORDER BY k.divalidasi"""):
        w.writerow([r["id"], r["image_path"], r["label"], r["confidence"], r["diagnosis"], r["keparahan"], r["divalidasi"]])
    return app.response_class(buf.getvalue(), mimetype="text/csv",
                              headers={"Content-Disposition": "attachment; filename=koreksi-ahli.csv"})


@app.get("/api/penyakit")
def daftar_penyakit():
    return jsonify(semua_penyakit())


@app.get("/api/penyakit.js")
def penyakit_js():
    """Dimuat halaman web sebelum data.js, supaya ensiklopedia memakai data dari database."""
    body = "window.PENYAKIT_DB = " + json.dumps(semua_penyakit(), ensure_ascii=False) + ";"
    return app.response_class(body, mimetype="application/javascript", headers={"Cache-Control": "no-store"})


@app.post("/api/admin/penyakit")
@role_required("admin")
def admin_tambah_penyakit():
    b = request.get_json(silent=True) or {}
    key = re.sub(r"[^a-z0-9]+", "_", (b.get("key") or b.get("nama") or "").strip().lower()).strip("_")[:40]
    if not key:
        return err("Kode penyakit tidak valid.")
    if key == "lainnya" or db().execute("SELECT 1 FROM penyakit WHERE key=?", (key,)).fetchone():
        return err(f"Kode '{key}' sudah digunakan. Gunakan nama atau kode lain.", 409)
    d, e = bersihkan_penyakit(b)
    if e:
        return err(e)
    urutan = db().execute("SELECT COALESCE(MAX(urutan),0)+1 FROM penyakit").fetchone()[0]
    # Penyakit baru tidak bisa dideteksi model (model hanya mengenal CLASSES)
    db().execute("INSERT INTO penyakit (key,urutan,bisa_scan,data,diubah) VALUES (?,?,0,?,?)",
                 (key, urutan, json.dumps(d, ensure_ascii=False), now()))
    catat("admin_tambah_penyakit", f"penyakit:{key}", d["nama"], commit=False)
    db().commit()
    return jsonify({"message": "Penyakit ditambahkan.", "key": key}), 201


@app.put("/api/admin/penyakit/<key>")
@role_required("admin")
def admin_ubah_penyakit(key):
    r = db().execute("SELECT data FROM penyakit WHERE key=?", (key,)).fetchone()
    if not r:
        return err("Penyakit tidak ditemukan.", 404)
    d, e = bersihkan_penyakit(request.get_json(silent=True) or {})
    if e:
        return err(e)
    foto = json.loads(r["data"]).get("foto")
    if foto:
        d["foto"] = foto
    simpan_versi("penyakit", key, r["data"])
    db().execute("UPDATE penyakit SET data=?, diubah=? WHERE key=?", (json.dumps(d, ensure_ascii=False), now(), key))
    catat("admin_ubah_penyakit", f"penyakit:{key}", d["nama"], commit=False)
    db().commit()
    return jsonify({"message": "Penyakit diperbarui."})


def simpan_versi(jenis, kunci, data_lama):
    oleh = db().execute("SELECT nama FROM users WHERE id=?", (uid(),)).fetchone()["nama"]
    db().execute("INSERT INTO riwayat_versi (jenis,kunci,data,waktu,oleh) VALUES (?,?,?,?,?)",
                 (jenis, kunci, data_lama, now(), oleh))


@app.get("/api/admin/versi/<jenis>/<kunci>")
@role_required("admin")
def admin_daftar_versi(jenis, kunci):
    rows = db().execute("SELECT id, data, waktu, oleh FROM riwayat_versi WHERE jenis=? AND kunci=? ORDER BY id DESC LIMIT 30",
                        (jenis, kunci)).fetchall()
    return jsonify([dict(r) for r in rows])


@app.post("/api/admin/versi/<int:vid>/pulihkan")
@role_required("admin")
def admin_pulihkan_versi(vid):
    v = db().execute("SELECT * FROM riwayat_versi WHERE id=?", (vid,)).fetchone()
    if not v:
        return err("Versi tidak ditemukan.", 404)
    if v["jenis"] == "penyakit":
        r = db().execute("SELECT data FROM penyakit WHERE key=?", (v["kunci"],)).fetchone()
        if not r or not v["data"]:
            return err("Data penyakit ini sudah tidak ada.", 404)
        simpan_versi("penyakit", v["kunci"], r["data"])
        db().execute("UPDATE penyakit SET data=?, diubah=? WHERE key=?", (v["data"], now(), v["kunci"]))
    elif v["jenis"] == "konten":
        r = db().execute("SELECT nilai FROM konten WHERE key=?", (v["kunci"],)).fetchone()
        simpan_versi("konten", v["kunci"], r["nilai"] if r else None)
        if v["data"] is None:
            db().execute("DELETE FROM konten WHERE key=?", (v["kunci"],))
        else:
            db().execute("""INSERT INTO konten (key,nilai,diubah,diubah_oleh) VALUES (?,?,?,?)
                            ON CONFLICT(key) DO UPDATE SET nilai=excluded.nilai, diubah=excluded.diubah,
                            diubah_oleh=excluded.diubah_oleh""", (v["kunci"], v["data"], now(), "pemulihan versi"))
    catat("admin_pulihkan_versi", f"{v['jenis']}:{v['kunci']}", f"versi {v['waktu']}", commit=False)
    db().commit()
    return jsonify({"message": "Versi sebelumnya dipulihkan."})


@app.post("/api/admin/penyakit/<key>/foto")
@role_required("admin")
def admin_foto_penyakit(key):
    r = db().execute("SELECT data FROM penyakit WHERE key=?", (key,)).fetchone()
    if not r:
        return err("Penyakit tidak ditemukan.", 404)
    f = request.files.get("file")
    if not f or f.mimetype not in ALLOWED_MIME:
        return err("Pilih foto JPG atau PNG.")
    try:
        img = Image.open(BytesIO(f.read()))
        img.load()
    except (UnidentifiedImageError, OSError):
        return err("File bukan gambar yang valid.")
    d = json.loads(r["data"])
    lama = d.get("foto", "")
    name = f"penyakit-{key}-{uuid.uuid4().hex[:6]}.jpg"
    im = img.convert("RGB")
    im.thumbnail((1000, 1000))
    im.save(os.path.join(UPLOAD_DIR, name), "JPEG", quality=85)
    d["foto"] = "uploads/" + name
    db().execute("UPDATE penyakit SET data=?, diubah=? WHERE key=?", (json.dumps(d, ensure_ascii=False), now(), key))
    db().commit()
    if lama.startswith("uploads/"):
        hapus_file([lama.split("/", 1)[1]])
    return jsonify({"message": "Foto diperbarui.", "foto": d["foto"]})


@app.delete("/api/admin/penyakit/<key>")
@role_required("admin")
def admin_hapus_penyakit(key):
    if key in CLASSES:
        return err("Kelas yang dideteksi model (sehat, jamur, parasit) tidak dapat dihapus.")
    r = db().execute("SELECT data FROM penyakit WHERE key=?", (key,)).fetchone()
    if not r:
        return err("Penyakit tidak ditemukan.", 404)
    dipakai = db().execute("SELECT COUNT(*) FROM konsultasi WHERE diagnosis=?", (key,)).fetchone()[0]
    if dipakai:
        return err(f"Penyakit ini dipakai di {dipakai} jawaban ahli, sehingga tidak dapat dihapus. "
                   "Ubah isinya bila perlu.", 409)
    simpan_versi("penyakit", key, r["data"])
    db().execute("DELETE FROM penyakit WHERE key=?", (key,))
    catat("admin_hapus_penyakit", f"penyakit:{key}", json.loads(r["data"]).get("nama"), commit=False)
    db().commit()
    foto = json.loads(r["data"]).get("foto", "")
    if foto.startswith("uploads/"):
        hapus_file([foto.split("/", 1)[1]])
    return jsonify({"message": "Penyakit dihapus."})


# ---------- Konten halaman web ----------
@app.get("/api/konten.js")
def konten_js():
    """Dimuat halaman publik sebelum asset/js/konten.js, yang mengganti teks bawaan dengan teks dari admin."""
    body = "window.KONTEN_DB = " + json.dumps(semua_konten(), ensure_ascii=False) + ";"
    return app.response_class(body, mimetype="application/javascript", headers={"Cache-Control": "no-store"})


@app.get("/api/admin/konten")
@role_required("admin")
def admin_konten():
    rows = db().execute("SELECT key, nilai, diubah, diubah_oleh FROM konten ORDER BY key").fetchall()
    return jsonify({
        "konten": {r["key"]: {"nilai": r["nilai"], "diubah": r["diubah"], "oleh": r["diubah_oleh"]} for r in rows},
        # nilai bawaan layanan (dipakai tombol "Kembalikan ke asli" di editor)
        "bawaan": {"layanan.tarif": str(TARIF_VALIDASI), "layanan.estimasi": ESTIMASI_VALIDASI,
                   "layanan.ketentuan": "\n".join(KETENTUAN_VALIDASI),
                   "layanan.kontak_email": "", "layanan.kontak_wa": ""},
    })


@app.put("/api/admin/konten")
@role_required("admin")
def admin_simpan_konten():
    """Body: {"key": "teks baru" | null}. null / string kosong = kembali ke teks bawaan."""
    b = request.get_json(silent=True)
    if not isinstance(b, dict) or not b:
        return err("Tidak ada perubahan.")
    if len(b) > 300:
        return err("Terlalu banyak perubahan sekaligus.")
    for key, nilai in b.items():
        if not KONTEN_KEY_RE.match(key):
            return err(f"Kode konten '{key}' tidak valid.")
        if nilai is not None and not isinstance(nilai, str):
            return err(f"Isi '{key}' harus berupa teks.")
        if nilai and len(nilai) > KONTEN_MAX:
            return err(f"Isi '{key}' terlalu panjang (maksimal {KONTEN_MAX} karakter).")
    if "layanan.tarif" in b and (b["layanan.tarif"] or "").strip():
        t = b["layanan.tarif"].strip().replace(".", "")
        if not t.isdigit() or not 1000 <= int(t) <= 10_000_000:
            return err("Tarif validasi harus angka antara 1.000 dan 10.000.000.")
        b["layanan.tarif"] = t
    if (b.get("layanan.kontak_email") or "").strip() and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", b["layanan.kontak_email"].strip()):
        return err("Email bantuan tidak valid.")
    if (b.get("layanan.kontak_wa") or "").strip() and not re.match(r"^\+?[0-9 \-]{8,20}$", b["layanan.kontak_wa"].strip()):
        return err("Nomor WhatsApp bantuan hanya boleh berisi angka, spasi, atau tanda +.")
    oleh = db().execute("SELECT nama FROM users WHERE id=?", (uid(),)).fetchone()["nama"]
    bawaan_layanan = {"layanan.tarif": str(TARIF_VALIDASI), "layanan.estimasi": ESTIMASI_VALIDASI,
                      "layanan.ketentuan": "\n".join(KETENTUAN_VALIDASI)}
    for key, nilai in b.items():
        nilai = (nilai or "").replace("\r\n", "\n").strip()
        if nilai == bawaan_layanan.get(key):
            nilai = ""   # sama dengan bawaan -> tidak perlu disimpan
        lama = db().execute("SELECT nilai FROM konten WHERE key=?", (key,)).fetchone()
        if (lama["nilai"] if lama else "") != nilai:
            simpan_versi("konten", key, lama["nilai"] if lama else None)
        if nilai:
            db().execute("""INSERT INTO konten (key,nilai,diubah,diubah_oleh) VALUES (?,?,?,?)
                            ON CONFLICT(key) DO UPDATE SET nilai=excluded.nilai, diubah=excluded.diubah,
                            diubah_oleh=excluded.diubah_oleh""", (key, nilai, now(), oleh))
        else:
            db().execute("DELETE FROM konten WHERE key=?", (key,))
    catat("admin_ubah_konten", "konten", ", ".join(b.keys())[:300], commit=False)
    db().commit()
    return jsonify({"message": "Konten disimpan.", "jumlah": len(b)})


@app.get("/api/admin/versi-konten")
@role_required("admin")
def admin_versi_konten():
    rows = db().execute("""SELECT id, kunci, data, waktu, oleh FROM riwayat_versi WHERE jenis='konten'
                           ORDER BY id DESC LIMIT 100""").fetchall()
    return jsonify([dict(r) for r in rows])


# =========================================================
@app.errorhandler(413)
def too_large(_):
    return err("Ukuran foto melebihi 5 MB.", 413)


def _minta_api():
    return request.path.startswith(("/api/", "/predict", "/uploads/"))


@app.errorhandler(404)
def tidak_ditemukan(_):
    if _minta_api():
        return err("Alamat tidak ditemukan.", 404)
    return send_from_directory(FRONTEND_DIR, "404.html"), 404


@app.errorhandler(405)
def metode_salah(_):
    return err("Permintaan tidak didukung untuk alamat ini.", 405)


@app.errorhandler(429)
def terlalu_banyak(e):
    return err(getattr(e, "description", None) or "Terlalu banyak permintaan. Coba lagi beberapa saat lagi.", 429)


@app.errorhandler(Exception)
def galat_server(e):
    from werkzeug.exceptions import HTTPException
    if isinstance(e, HTTPException):
        return err(e.description or "Permintaan tidak dapat diproses.", e.code)
    log.exception("Galat tak terduga di %s %s", request.method, request.path)   # detail hanya di log server
    return err("Terjadi kesalahan di server. Silakan coba lagi beberapa saat lagi.", 500)


MIDTRANS_DOMAIN = "https://*.midtrans.com https://*.veritrans.co.id"
CSP = "; ".join([
    "default-src 'self'",
    f"script-src 'self' {MIDTRANS_DOMAIN}",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    f"img-src 'self' data: blob: {MIDTRANS_DOMAIN}",
    f"connect-src 'self' {MIDTRANS_DOMAIN}",
    f"frame-src 'self' {MIDTRANS_DOMAIN}",
    "frame-ancestors 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
])


@app.after_request
def header_keamanan(resp):
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "SAMEORIGIN")          # pratinjau Konten web memakai iframe di domain sendiri
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    resp.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(), geolocation=()")
    # Kebijakan sumber konten: script hanya dari situs sendiri (+ Midtrans Snap bila dipakai), tanpa script inline.
    # Membatasi dampak bila suatu saat ada celah penyisipan script (XSS).
    resp.headers.setdefault("Content-Security-Policy", CSP)
    if request.is_secure:
        resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000")
    return resp


@app.get("/api/health")
def health():
    """Dipakai pemantau uptime. HTTP 503 kalau database tidak bisa dibaca atau (di produksi) model belum dimuat."""
    try:
        db().execute("SELECT 1").fetchone()
        db_ok = True
    except Exception:
        db_ok = False
    siap = db_ok and (bool(models) or not PRODUCTION)
    return jsonify({"status": "ok" if siap else "bermasalah", "database": db_ok, "model": model_jenis,
                    "scan_siap": bool(models) or not PRODUCTION, "classes": CLASSES, "dev": not PRODUCTION,
                    "pembayaran": GATEWAY}), (200 if siap else 503)


# =========================================================
# Frontend: web dibuka langsung dari backend (tanpa Live Server)
# Buka di browser: http://localhost:8000  (port 5000 di Mac dipakai AirPlay)
# =========================================================
FRONTEND_DIR = os.path.abspath(os.path.join(BASE_DIR, "..", "frontend"))


# ---------- Alamat rapi (tanpa .html / ?id=) ----------
# /scan, /riwayat, /hasil/34, /penyakit/parasit, /masuk, ... Alamat lama (*.html) dialihkan otomatis (301)
# supaya tautan di email lama tetap jalan.
HALAMAN = {
    "": "index.html", "scan": "scan.html", "riwayat": "riwayat.html", "penyakit": "penyakit.html",
    "tentang": "tentang.html", "masuk": "login.html", "daftar": "login.html", "profil": "profil.html",
    "akun": "akun.html", "lupa-sandi": "akun.html", "validator": "validator.html", "admin": "admin.html",
    "konten": "konten.html", "hasil": "hasil.html", "bayar-selesai": "bayar-selesai.html",
    "privasi": "privasi.html", "ketentuan": "ketentuan.html",
}
FILE_KE_ALAMAT = {"index.html": "/", "login.html": "/masuk"} | {
    f: "/" + k for k, f in HALAMAN.items() if k and f not in ("index.html", "login.html", "akun.html")} | {"akun.html": "/akun"}


def halaman(nama_file):
    """Kirim halaman HTML. %%SITUS%% / %%ALAMAT%% diisi alamat lengkap (untuk pratinjau tautan WhatsApp/Facebook)."""
    with open(os.path.join(FRONTEND_DIR, nama_file), encoding="utf-8") as f:
        isi = f.read()
    if "%%" in isi:
        isi = isi.replace("%%SITUS%%", htmllib.escape(base_url())).replace("%%ALAMAT%%", htmllib.escape(request.path))
    resp = app.response_class(isi, mimetype="text/html")
    resp.headers["Cache-Control"] = "no-cache"   # HTML selalu dicek ulang (aset tetap di-cache)
    return resp


# ---------- Untuk mesin pencari ----------
@app.get("/manifest.webmanifest")
def manifest():
    resp = send_from_directory(FRONTEND_DIR, "manifest.webmanifest", mimetype="application/manifest+json")
    resp.headers["Cache-Control"] = "public, max-age=86400"
    return resp


@app.get("/robots.txt")
def robots():
    tertutup = ["/admin", "/validator", "/konten", "/profil", "/riwayat", "/hasil/", "/bayar-selesai/",
                "/akun", "/masuk", "/daftar", "/lupa-sandi", "/api/", "/uploads/"]
    teks = "User-agent: *\n" + "".join(f"Disallow: {a}\n" for a in tertutup) + f"\nSitemap: {base_url()}/sitemap.xml\n"
    return app.response_class(teks, mimetype="text/plain")


@app.get("/sitemap.xml")
def sitemap():
    alamat = ["/", "/scan", "/penyakit", "/tentang", "/privasi", "/ketentuan"]
    alamat += [f"/penyakit/{k}" for k in semua_penyakit() if k != "sehat"]
    isi = "".join(f"<url><loc>{htmllib.escape(base_url() + a)}</loc></url>" for a in alamat)
    xml = f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{isi}</urlset>'
    return app.response_class(xml, mimetype="application/xml")


def alamat_rapi(nama_file, args):
    """Alamat baru untuk alamat lama, mis. hasil.html?id=34 -> /hasil/34."""
    q = dict(args)
    sid = (q.get("id") or "").strip()
    if nama_file in ("hasil.html", "bayar-selesai.html") and sid.isdigit():
        q.pop("id")
        dasar = f"{FILE_KE_ALAMAT[nama_file]}/{sid}"
    elif nama_file == "login.html" and "daftar" in q:
        q.pop("daftar"); dasar = "/daftar"
    elif nama_file == "akun.html" and "lupa" in q:
        q.pop("lupa"); dasar = "/lupa-sandi"
    else:
        dasar = FILE_KE_ALAMAT[nama_file]
    return dasar + ("?" + urllib.parse.urlencode(q) if q else "")


@app.get("/")
def halaman_utama():
    return halaman("index.html")


@app.get("/<slug>")
def halaman_rapi(slug):
    if slug in HALAMAN and slug not in ("hasil", "bayar-selesai"):
        return halaman(HALAMAN[slug])
    if slug.endswith(".html") and slug in FILE_KE_ALAMAT:   # alamat lama -> alamat rapi
        return redirect(alamat_rapi(slug, request.args), 301)
    return send_from_directory(FRONTEND_DIR, slug)          # file lain di folder frontend (mis. 404.html)


@app.get("/hasil/<int:sid>")
def halaman_hasil(sid):
    return halaman("hasil.html")


@app.get("/bayar-selesai/<int:sid>")
def halaman_bayar_selesai(sid):
    return halaman("bayar-selesai.html")


@app.get("/penyakit/<key>")
def halaman_penyakit(key):
    return halaman("penyakit.html")


@app.get("/<path:path>")
def file_frontend(path):
    return send_from_directory(FRONTEND_DIR, path)


init_db()  # dipanggil juga saat pakai `flask run` / gunicorn


# =========================================================
# Job berkala (jalan di latar belakang, tiap JOB_MENIT menit)
#  - cek ke payment gateway semua tagihan menunggu < 48 jam (kalau webhook gagal / server sempat mati)
#  - peringatkan admin untuk konsultasi yang belum dijawab di jam ke-PERINGATAN_JAM
#  - bersihkan token sekali pakai yang kedaluwarsa
# Gunicorn harus 1 worker (lihat atas); kalaupun job jalan dua kali, semua prosesnya idempoten.
# =========================================================
JOB_MENIT = float(os.environ.get("SIGURA_JOB_MENIT", 5))


def job_sekali():
    with app.app_context():
        if GATEWAY in ("xendit", "midtrans"):
            for (kode,) in db().execute("""SELECT kode FROM tagihan WHERE status IN ('menunggu','dibatalkan')
                                           AND gateway=? AND dibuat >= ?""", (GATEWAY, now(48))).fetchall():
                try:
                    proses_tagihan(kode)
                except Exception:
                    log.exception("Job: gagal memproses tagihan %s", kode)
        for r in db().execute("""SELECT k.scan_id, k.dikirim, u.nama FROM konsultasi k JOIN scans s ON s.id=k.scan_id
                                 JOIN users u ON u.id=s.user_id
                                 WHERE k.status='menunggu' AND k.peringatan_terkirim=0 AND k.dikirim <= ?
                                   AND COALESCE(k.info_status,'') != 'diminta'""",
                              (now(PERINGATAN_JAM),)).fetchall():
            db().execute("UPDATE konsultasi SET peringatan_terkirim=1 WHERE scan_id=?", (r["scan_id"],))
            catat("peringatan_batas_waktu", f"scan:{r['scan_id']}", f"belum dijawab {PERINGATAN_JAM} jam", commit=False)
            db().commit()
            email_admin("Konsultasi hampir melewati batas waktu", [
                f"Konsultasi dari <b>{htmllib.escape(r['nama'])}</b> belum dijawab selama {PERINGATAN_JAM} jam. "
                f"Batas layanan {BATAS_JAWAB_JAM} jam; setelah itu pembudidaya dapat meminta pengembalian dana."],
                ("Buka antrian validator", url_web("validator")))
        db().execute("DELETE FROM token_sekali WHERE kedaluwarsa < ?", (now(),))
        db().commit()


def _jalankan_job():
    time.sleep(60)
    while True:
        try:
            job_sekali()
        except Exception:
            log.exception("Job berkala gagal")
        time.sleep(JOB_MENIT * 60)


if not os.environ.get("SIGURA_TANPA_MODEL") and os.environ.get("SIGURA_JOB", "1") != "0":
    threading.Thread(target=_jalankan_job, daemon=True, name="sigura-job").start()

if __name__ == "__main__":
    # use_reloader=False: model besar cukup dimuat sekali (tidak dimuat ulang tiap file berubah)
    # debug HANYA untuk lokal: debugger Werkzeug memungkinkan menjalankan kode dari browser.
    port = int(os.environ.get("PORT", 8000))
    print(f"\n  SiGura jalan. Buka di browser:  http://localhost:{port}")
    print(f"  Pembayaran: {GATEWAY}" + ("  (isi XENDIT_SECRET_KEY di backend/.env untuk Xendit)" if GATEWAY == "simulasi" else "") + "\n")
    app.run(debug=not PRODUCTION, host=os.environ.get("HOST", "127.0.0.1"),
            port=port, use_reloader=False)
