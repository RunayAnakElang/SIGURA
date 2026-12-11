<p align="center">
  <img src="frontend/asset/image/icon-192.png" width="96" alt="Logo SiGura">
</p>

<h1 align="center">SiGura</h1>

<p align="center">
  <b>Deteksi penyakit ikan gurame dari foto — cukup pakai HP.</b><br>
  Scan, lihat hasilnya, lalu konsultasikan ke penyuluh/ahli kalau perlu.
</p>

<p align="center">
  <a href="https://sigura.my.id"><b>sigura.my.id</b></a>
</p>

<p align="center">
  <img alt="Python" src="https://img.shields.io/badge/Python-Flask-3776AB?logo=python&logoColor=white">
  <img alt="TensorFlow" src="https://img.shields.io/badge/TensorFlow-2.21-FF6F00?logo=tensorflow&logoColor=white">
  <img alt="Keras" src="https://img.shields.io/badge/Keras-3.13-D00000?logo=keras&logoColor=white">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-003B57?logo=sqlite&logoColor=white">
  <img alt="PWA" src="https://img.shields.io/badge/PWA-ready-5A0FC8?logo=pwa&logoColor=white">
</p>

---

## Tentang

Pembudidaya gurame sering telat tahu ikannya sakit. SiGura membantu deteksi awal: foto ikan diunggah dari HP, model AI menebak kondisinya (**sehat**, **infeksi jamur**, atau **serangan parasit**), lalu pembudidaya dapat penjelasan gejala, penyebab, pencegahan, dan penanganannya. Kalau butuh kepastian, hasil scan bisa dikirim ke **ahli/penyuluh** lewat fitur konsultasi berbayar.

## Fitur

**Pembudidaya**
- Scan foto ikan (kamera atau galeri) dan hasil deteksi beserta tingkat keyakinan
- Penyaring "ini ikan atau bukan?" sebelum foto diproses
- Riwayat scan, notifikasi, dan profil akun
- Ensiklopedia penyakit gurame: jamur, parasit, bakteri (*Aeromonas*), white spot, dan kutu ikan
- **Tanya ahli**: konsultasi berbayar ke penyuluh, bayar lewat Xendit
- Bisa dipasang di layar utama HP (PWA)

**Validator / penyuluh**
- Antrean konsultasi: klaim kasus, minta info tambahan, beri jawaban dan checklist penanganan
- Pembudidaya dapat notifikasi (dan email) saat jawaban ahli tersedia

**Super admin**
- Kelola pengguna, peran, dan reset sandi
- Kelola konten web: artikel, tarif layanan, kontak bantuan, buka/tutup sementara Tanya ahli
- Pantau transaksi dan tandai refund

## Cara kerja deteksi

```
Foto ──► Penyaring ikan (MobileNetV2 ImageNet) ──► Ensemble 3 model ──► Hasil
                                                   ├─ MobileNetV2
                                                   ├─ ResNet50        rata-rata probabilitas
                                                   └─ EfficientNetB0  (bobot sama)
```

- Input 224 × 224 piksel; kelas keluaran: `sehat`, `jamur`, `parasit`.
- Ketiga model dilatih oleh tim ML. File `.keras` **tidak ikut di repo** karena ukurannya besar.
- Keyakinan bisa dikalibrasi dengan *temperature scaling* lewat `SIGURA_SUHU`.

## Teknologi

| Bagian | Yang dipakai |
|---|---|
| Backend | Python, Flask, Flask-JWT-Extended, Flask-CORS, Gunicorn |
| Model | TensorFlow 2.21, Keras 3.13, NumPy, Pillow |
| Database | SQLite |
| Frontend | HTML, CSS, JavaScript murni (tanpa framework) |
| Pembayaran | Xendit Invoice + webhook (ada mode simulasi untuk lokal) |
| Email | SMTP (lupa sandi, verifikasi, notifikasi jawaban ahli) |
| Server | Nginx + systemd di VM Linux, HTTPS Let's Encrypt |

## Struktur folder

```
SIGURA/
├── backend/
│   ├── app.py               # API Flask + penyaji frontend
│   ├── buat_db.py           # bikin database produksi yang bersih
│   ├── kelola.py            # perintah admin (lihat di bawah)
│   ├── cek_model.py         # cocokkan hasil model web dengan notebook
│   ├── penyakit_awal.json   # data awal ensiklopedia penyakit
│   ├── requirements.txt
│   ├── .env.contoh
│   ├── model/               # taruh 3 file .keras di sini (tidak di-commit)
│   └── tests/
├── frontend/
│   ├── index.html, scan.html, hasil.html, riwayat.html, penyakit.html, ...
│   ├── validator.html, admin.html
│   └── asset/ (css, js, image)
└── deploy/
    ├── nginx-sigura.conf
    ├── sigura.service
    ├── backup.sh, pulihkan.sh
    ├── .env.contoh
    └── CHECKLIST-RILIS.md
```

## Menjalankan di lokal

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt

cp .env.contoh .env             # isi seperlunya
# taruh final_mobilenetv2.keras, final_resnet50.keras, final_efficientnetb0.keras di backend/model/

python app.py
```

Buka **http://localhost:8000**.

- Akun super admin dan validator bawaan dibuat otomatis saat pertama jalan (lihat docstring di `app.py`). Segera ganti sandinya dengan `python kelola.py reset-sandi <email>`.
- Kalau `XENDIT_SECRET_KEY` kosong, pembayaran jalan dalam **mode simulasi**.
- Cek model siap: `GET /api/health` harus mengembalikan `"scan_siap": true`.

## Konfigurasi penting (`backend/.env`)

| Variabel | Fungsi |
|---|---|
| `SIGURA_ENV` | `production` untuk server |
| `SIGURA_URL` | domain publik (tautan email, kembali dari pembayaran, sitemap) |
| `JWT_SECRET` | wajib diisi di production |
| `CORS_ORIGINS` | origin yang diizinkan |
| `XENDIT_SECRET_KEY`, `XENDIT_WEBHOOK_TOKEN` | pembayaran Tanya ahli |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | pengiriman email |
| `SIGURA_SUHU` | temperature scaling keyakinan model |
| `SIGURA_CEK_IKAN`, `SIGURA_BATAS_IKAN` | penyaring "ikan atau bukan" (`0` untuk mematikan) |
| `SIGURA_DB`, `SIGURA_UPLOADS`, `SIGURA_LOGS` | lokasi database, unggahan, dan log |

> File `.env`, database, unggahan, dan model sudah masuk `.gitignore`. Jangan commit kunci API.

## Perintah admin

```bash
cd backend
python kelola.py buat-admin [email] [nama]      # buat super admin
python kelola.py reset-sandi <email>            # sandi acak baru, tampil sekali
python kelola.py tes-email <alamat>             # uji pengaturan SMTP
python kelola.py cek-produksi                   # periksa pengaturan sebelum rilis
python kelola.py siapkan-produksi <tujuan.db>   # siapkan database produksi
python cek_model.py foto1.jpg foto2.jpg         # bandingkan hasil model dengan notebook
```

## Tes

```bash
cd backend
python -m unittest discover -s tests -v
```

Tes memakai database sementara, jadi aman dijalankan kapan saja.

## Deploy

Ringkasnya: Gunicorn (1 worker, karena 3 model Keras dimuat per worker dan butuh RAM besar) di belakang Nginx, dijalankan sebagai service systemd, HTTPS lewat Let's Encrypt, dan backup harian lewat cron.

```bash
gunicorn -w 1 --threads 4 -b 0.0.0.0:5000 app:app
```

Langkah lengkap sebelum rilis ada di **[deploy/CHECKLIST-RILIS.md](deploy/CHECKLIST-RILIS.md)**: domain, `.env`, Xendit, email, model, pemantauan, privasi, akun, dan uji akhir.

## Peran

| Peran | Akses |
|---|---|
| Pembudidaya | scan, riwayat, ensiklopedia, Tanya ahli |
| Validator / penyuluh | panel validator, menjawab konsultasi |
| Super admin | panel admin: pengguna, konten, tarif, transaksi |

---

<p align="center">Dibuat untuk pembudidaya gurame Indonesia 🐟</p>
