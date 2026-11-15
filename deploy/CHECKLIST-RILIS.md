# Checklist rilis SiGura

Jalankan dari atas ke bawah sebelum web dibuka untuk umum. Centang setiap baris.

## 1. Server dan domain
- [ ] Domain mengarah ke server, HTTPS aktif (Certbot / Let's Encrypt), `http://` dialihkan ke `https://`.
- [ ] `deploy/nginx-sigura.conf` terpasang dan `client_max_body_size` minimal 6M (bawaan 8M).
- [ ] Service `deploy/sigura.service` aktif: `sudo systemctl enable --now sigura`.
- [ ] Jam server benar (`timedatectl`), karena batas 24 jam dan kedaluwarsa tagihan memakai jam server.

## 2. Pengaturan `backend/.env`
- [ ] `SIGURA_ENV=production`
- [ ] `SIGURA_URL=https://domain-anda` (dipakai untuk tautan di email, halaman kembali dari pembayaran,
      pratinjau tautan saat dibagikan di WhatsApp, `sitemap.xml`, dan `robots.txt`)
- [ ] Akun admin & validator **tidak** memakai sandi bawaan `admin123` / `validator123`.
      Ganti dengan `python kelola.py reset-sandi <email>` (sandi acak ditampilkan sekali).
      Server menolak jalan di produksi selama akun memakai sandi bawaan.
- [ ] `XENDIT_SECRET_KEY` memakai kunci **live** (bukan `xnd_development_…`) saat sudah siap menerima uang sungguhan.
- [ ] `XENDIT_WEBHOOK_TOKEN` diisi token "Callback verification token" dari dashboard Xendit.
- [ ] Kunci Xendit lama yang pernah ditempel di chat/dokumen sudah di-**rotate** (buat baru, hapus yang lama).
- [ ] File `.env` tidak ikut ke Git (`git status` tidak menampilkannya).

Periksa semuanya sekaligus:

```bash
cd backend && python kelola.py cek-produksi
```

## 3. Pembayaran
- [ ] Di dashboard Xendit, URL webhook invoice diarahkan ke `https://domain-anda/api/xendit/notifikasi`.
- [ ] Uji satu pembayaran sungguhan bernominal kecil, pastikan status di Riwayat berubah menjadi "Sedang diperiksa penyuluh"
      dan transaksi tampil **Lunas** di Panel admin.
- [ ] Siapkan cara pengembalian dana (rekening/akun) dan siapa yang bertugas. Refund ditandai di Panel admin → Transaksi.

## 4. Email
- [ ] **Pengirim memakai domain sendiri** (misalnya `SiGura <noreply@sigura.id>`), bukan alamat @gmail/@outlook.
      Di pengaturan DNS domain, tambahkan catatan **SPF**, **DKIM**, dan **DMARC** sesuai petunjuk penyedia SMTP
      (Brevo: Senders, Domains & Dedicated IPs → Domains → Authenticate). Tanpa ini email mudah masuk spam.
- [ ] Pengaturan SMTP diisi di `backend/.env` (`SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`), lalu jalankan `python kelola.py tes-email alamat@anda.com`.
      Contoh isi (Gmail memakai "App password", bukan sandi biasa):
      ```json
      {"aktif": true, "host": "smtp.gmail.com", "port": 587, "tls": true,
       "user": "sigura.app@gmail.com", "password": "app-password-16-huruf",
       "pengirim": "SiGura <sigura.app@gmail.com>", "url_web": "https://domain-anda"}
      ```
- [ ] Email lupa sandi dan "jawaban ahli sudah tersedia" masuk ke inbox, bukan spam (uji ke Gmail dan Yahoo).
- [ ] WhatsApp: belum ada. Jika diperlukan, butuh penyedia (misalnya Fonnte, Wablas, atau WhatsApp Business API).

## 5. Model
- [ ] Folder model berisi ketiga file `.keras`. `GET /api/health` mengembalikan `"scan_siap": true`.
- [ ] Ambang keyakinan sudah dicek dengan foto nyata. Saat ini banyak scan berkeyakinan ≥ 99,9% (model terlalu yakin):
      minta tim ML menentukan `SIGURA_SUHU` dari data validasi (temperature scaling), lalu isi di `.env`.

## 6. Pemantauan dan cadangan
- [ ] Pemantau uptime (misalnya UptimeRobot, gratis) mengecek `https://domain-anda/api/health` tiap 5 menit
      dan mengirim notifikasi ke email/Telegram tim. Status selain 200 berarti ada masalah.
- [ ] Cadangan harian terpasang di cron:
      `0 2 * * * /opt/sigura/deploy/backup.sh >> /var/log/sigura-backup.log 2>&1`
- [ ] Uji pulihkan sekali di server uji: `deploy/pulihkan.sh 2026-11-15_0215` (isi dengan tanggal backup yang ada di folder `backups/`).
- [ ] Log aplikasi ada di `backend/logs/sigura.log`.

## 7. Hukum dan privasi
- [ ] Halaman `/privasi` dan `/ketentuan` sudah **ditinjau** oleh pihak yang memahami UU No. 27/2022 (Pelindungan Data Pribadi).
      Isi saat ini adalah rancangan yang mengikuti cara kerja aplikasi.
- [ ] Ahli yang namanya tampil di situs sudah menyetujui secara tertulis.
- [ ] Kontak bantuan (email/WhatsApp) diisi di Konten web → Harga & layanan; tampil di halaman privasi dan lupa sandi.

## 8. Akun dan peran
- [ ] Minimal **2 super admin** (cadangan jika satu akun bermasalah).
- [ ] Minimal 1 validator aktif. Panel admin menampilkan peringatan jika belum ada.
- [ ] Admin tahu cara **menutup sementara Tanya ahli** bila ahli berhalangan: Konten web → Harga & layanan →
      "Tutup sementara Tanya ahli" (isi alasan; kosongkan untuk membuka kembali).
- [ ] Akun contoh (`@contoh.sigurame`) dihapus dari database produksi.

## 9. Uji akhir
- [ ] Tes otomatis lulus: `cd backend && python -m unittest discover -s tests -v` (memakai database sementara, aman dijalankan).
- [ ] Bagikan tautan situs di WhatsApp: muncul gambar dan judul SiGura. Cek juga `https://domain-anda/sitemap.xml`.
- [ ] Jalankan rencana uji QA (dokumen test case) di domain produksi dengan HP sungguhan dan sinyal lemah.
- [ ] Coba buka alamat asal-asalan (misalnya `/abc`), harus muncul halaman "Halaman tidak ditemukan".
