<p align="center">
  <img src="frontend/asset/image/icon-512.png" width="150" alt="Logo SiGura">
</p>

<h1 align="center">SiGura — Sistem Informasi Gurame</h1>

<p align="center">
  Aplikasi web untuk memeriksa kesehatan ikan gurame lewat foto,<br>
  lengkap dengan panduan penanganan awal dan layanan tanya ahli.
</p>

<p align="center">
  <a href="https://sigura.my.id/"><b>sigura.my.id</b></a>
</p>

<br>

## Tentang SiGura

Penyakit pada gurame sering baru ketahuan setelah menular ke banyak ikan dalam satu kolam. SiGura dibuat agar pembudidaya bisa memeriksa kondisi ikan lebih awal hanya dengan kamera ponsel. Foto ikan dianalisis oleh model machine learning, lalu hasilnya ditampilkan bersama gejala, penyebab, dan langkah penanganan awal yang bisa langsung dikerjakan di kolam.

Pengguna utamanya adalah pembudidaya gurame. Kalau hasil scan masih meragukan, pembudidaya dapat mengirim foto dan catatan kondisi ikan ke ahli kesehatan ikan melalui fitur Tanya Ahli. Ahli akan memberikan diagnosis, tingkat keparahan, dan saran penanganan yang sesuai.

> [!NOTE]
> Hasil scan SiGura adalah deteksi awal, bukan diagnosis pasti. Untuk memastikan kondisi ikan, tetap konsultasikan dengan dokter hewan atau ahli kesehatan ikan.

## Tampilan Aplikasi

<p align="center">
  <img src="docs/screenshots/tampilan-sigura.jpg" width="100%" alt="Tampilan SiGura di desktop dan ponsel">
</p>

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/desktop-hasil.jpg" alt="Halaman hasil deteksi"></td>
    <td width="50%"><img src="docs/screenshots/desktop-penyakit.jpg" alt="Halaman ensiklopedia penyakit"></td>
  </tr>
  <tr>
    <td align="center">Hasil deteksi</td>
    <td align="center">Ensiklopedia penyakit</td>
  </tr>
</table>

<table>
  <tr>
    <td width="33%"><img src="docs/screenshots/mobile-beranda.jpg" alt="Beranda di ponsel"></td>
    <td width="33%"><img src="docs/screenshots/mobile-scan.jpg" alt="Halaman scan di ponsel"></td>
    <td width="33%"><img src="docs/screenshots/mobile-hasil.jpg" alt="Hasil deteksi di ponsel"></td>
  </tr>
  <tr>
    <td align="center">Beranda</td>
    <td align="center">Scan foto</td>
    <td align="center">Hasil deteksi</td>
  </tr>
</table>

## Fitur Utama

- **Deteksi kesehatan ikan lewat foto.** Foto bisa diambil langsung dari kamera atau diunggah dari galeri. Sebelum dianalisis, foto dicek dulu pencahayaan, ketajaman, dan resolusinya, lalu sistem memastikan foto tersebut memang foto ikan.
- **Rekomendasi penanganan awal.** Setiap hasil scan dilengkapi daftar langkah penanganan yang bisa dicentang satu per satu.
- **Tanya Ahli.** Pembudidaya dapat berkonsultasi dengan ahli kesehatan ikan. Ahli menjawab paling lambat 24 jam. Jika melewati batas waktu, biaya konsultasi dikembalikan penuh.
- **Riwayat pemeriksaan.** Semua hasil scan dan jawaban ahli tersimpan di akun pengguna dan bisa difilter berdasarkan statusnya.
- **Ensiklopedia penyakit.** Berisi gejala, penyebab, pencegahan, dan penanganan lima penyakit gurame, dilengkapi pencarian dan fitur cocokkan gejala.
- **Panel ahli dan admin.** Ahli menjawab konsultasi dari panel tersendiri, sedangkan admin mengelola pengguna, konten, tarif layanan, dan transaksi.

## Kondisi yang Dapat Dideteksi

| Kondisi | Ciri yang dikenali |
|---|---|
| Sehat | Tidak ada tanda infeksi. Warna tubuh, sirip, dan kulit terlihat normal. |
| Infeksi jamur | Misalnya saprolegniasis, yang ditandai lapisan putih seperti kapas. |
| Serangan parasit | Misalnya white spot, kutu ikan, trichodina, dan cacing insang. |

Penyakit di luar tiga kondisi di atas, seperti infeksi bakteri, belum bisa dideteksi lewat scan. Informasinya tetap tersedia di ensiklopedia dan bisa ditanyakan ke ahli.

## Teknologi yang Digunakan

| Bagian | Teknologi |
|---|---|
| Frontend | HTML, CSS, JavaScript |
| Backend | Python, Flask |
| Database | SQLite |
| Machine learning | TensorFlow dan Keras. Klasifikasi memakai gabungan tiga model, yaitu MobileNetV2, ResNet50, dan EfficientNetB0. MobileNetV2 (ImageNet) juga dipakai untuk menyaring foto yang bukan ikan. |
| Pembayaran | Xendit |

## Menjalankan Aplikasi Secara Lokal

### Prasyarat

- Python 3.10 sampai 3.13 (disarankan 3.11 atau 3.12), sesuai versi yang didukung TensorFlow 2.21
- Git
- Koneksi internet untuk mengunduh dependencies
- Akses ke repository ini
- File model `.keras` dari tim (lihat langkah 5)

### 1. Clone repository

```bash
git clone https://github.com/RunayAnakElang/SIGURA.git
cd SIGURA/backend
```

Semua perintah berikutnya dijalankan dari folder `backend`.

### 2. Buat dan aktifkan virtual environment

macOS:

```bash
python3 -m venv venv
source venv/bin/activate
```

Windows:

```bat
py -m venv venv
venv\Scripts\activate
```

Jika perintah `py` tidak dikenali di Windows, ganti dengan `python`. Virtual environment sudah aktif jika muncul tulisan `(venv)` di awal baris terminal.

### 3. Instal dependencies

```bash
pip install --upgrade pip
pip install -r requirements.txt
```

Proses ini cukup lama karena TensorFlow berukuran besar.

### 4. Atur environment variables

Salin file contoh menjadi `.env`.

macOS:

```bash
cp .env.contoh .env
```

Windows:

```bat
copy .env.contoh .env
```

Untuk percobaan lokal, isian di `.env` boleh dibiarkan kosong:

- Jika kunci Xendit kosong, pembayaran Tanya Ahli berjalan dalam mode simulasi.
- Jika pengaturan SMTP kosong, email tidak dikirim. Isinya ditampilkan di terminal, dan tautan reset kata sandi muncul langsung di layar.

File `.env` tidak ikut ter-commit ke GitHub. Jangan membagikan isinya.

### 5. Siapkan database dan model

Database tidak perlu dibuat manual. Saat aplikasi pertama kali dijalankan, file SQLite `backend/sigurame.db` dibuat otomatis beserta data penyakit awal, satu akun admin, dan satu akun ahli. Agar akun bawaan tidak memakai kata sandi standar, tambahkan baris berikut ke `.env` sebelum menjalankan aplikasi untuk pertama kali:

```env
ADMIN_PASSWORD=isi-sandi-anda
VALIDATOR_PASSWORD=isi-sandi-anda
```

Model tidak disimpan di repository karena ukurannya besar. Minta ketiga file berikut ke tim, lalu letakkan di folder `backend/model/` (buat foldernya jika belum ada):

```
backend/model/
├── final_mobilenetv2.keras
├── final_resnet50.keras
└── final_efficientnetb0.keras
```

Tanpa file model, aplikasi tetap bisa dijalankan dalam mode demo, tetapi hasil scan hanya acak dan tidak boleh dijadikan acuan.

Saat pertama dijalankan, aplikasi juga mengunduh bobot MobileNetV2 ImageNet (sekitar 14 MB) untuk penyaring foto. Jika ingin melewati langkah ini, tambahkan `SIGURA_CEK_IKAN=0` ke `.env`.

### 6. Jalankan aplikasi

```bash
python app.py
```

Frontend sudah disajikan langsung oleh backend, jadi tidak perlu menjalankan server terpisah. Buka alamat berikut di browser:

```
http://localhost:8000
```

Untuk menghentikan aplikasi, tekan `Ctrl + C` di terminal. Saat ingin menjalankannya lagi, cukup masuk ke folder `backend`, aktifkan virtual environment (langkah 2), lalu jalankan `python app.py`.

## Tim Pengembang

| Nama | Peran |
|---|---|
| Renata Vania Yuniastita | Project Manager |
| Arini Rahmatya Putri | System Analyst |
| Runay Anak Elang | UI dan Frontend Developer |
| Cinta Izmy Fadilla | Backend Developer |
| Hawa Andini Hadi | QA / Tester |

Capstone Project Sistem Informasi, Universitas Negeri Surabaya, 2026.
