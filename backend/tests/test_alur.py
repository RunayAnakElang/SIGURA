"""
Tes otomatis alur utama SiGura.

Jalankan dari folder backend:
    python -m unittest discover -s tests -v

Tes memakai database, folder upload, dan log SEMENTARA (bukan data asli),
pembayaran mode simulasi, email mati, dan model AI mode demo. Aman dijalankan kapan saja.
"""
import io
import os
import shutil
import sys
import tempfile
import unittest

# ---- Lingkungan uji: harus diatur SEBELUM app diimpor ----
SEMENTARA = tempfile.mkdtemp(prefix="sigura-uji-")
os.environ.update({
    "SIGURA_DB": os.path.join(SEMENTARA, "uji.db"),
    "SIGURA_UPLOADS": os.path.join(SEMENTARA, "uploads"),
    "SIGURA_LOGS": os.path.join(SEMENTARA, "logs"),
    "SIGURA_ENV": "dev",
    "SIGURA_TANPA_MODEL": "1",     # model AI mode demo
    "SIGURA_JOB": "0",             # tanpa job latar
    "JWT_SECRET": "rahasia-uji",
    # Kosongkan gateway & email supaya isi backend/.env tidak terpakai saat uji
    "XENDIT_SECRET_KEY": "", "MIDTRANS_SERVER_KEY": "", "MIDTRANS_CLIENT_KEY": "",
    "SMTP_USER": "", "SMTP_PASSWORD": "",
    "VALIDATOR_PASSWORD": "validator123", "ADMIN_PASSWORD": "admin123",
})
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as A  # noqa: E402
from PIL import Image  # noqa: E402

EMAIL_AHLI = "stevanikale@gmail.com"


def tearDownModule():
    shutil.rmtree(SEMENTARA, ignore_errors=True)


def foto_jpeg(lebar=640, tinggi=480):
    b = io.BytesIO()
    Image.new("RGB", (lebar, tinggi), (120, 140, 160)).save(b, "JPEG")
    b.seek(0)
    return b


class DasarUji(unittest.TestCase):
    hitung = 0

    def setUp(self):
        self.c = A.app.test_client()
        A._percobaan.clear()   # batas percobaan (rate limit) direset tiap tes

    def daftar_dan_masuk(self, sandi="gurame123"):
        DasarUji.hitung += 1
        email = f"petani{DasarUji.hitung}@uji.id"
        r = self.c.post("/api/register", json={"nama": "Pak Uji", "email": email, "password": sandi})
        self.assertEqual(r.status_code, 201, r.get_json())
        return self.masuk(email, sandi)

    def masuk(self, email, sandi):
        r = self.c.post("/api/login", json={"email": email, "password": sandi})
        self.assertEqual(r.status_code, 200, r.get_json())
        return {"Authorization": "Bearer " + r.get_json()["token"]}

    def scan(self, h, foto=None):
        r = self.c.post("/predict", headers=h, content_type="multipart/form-data",
                        data={"file": (foto or foto_jpeg(), "ikan.jpg", "image/jpeg")})
        self.assertEqual(r.status_code, 200, r.get_json())
        return r.get_json()["scan_id"]


class TesAkun(DasarUji):
    def test_sandi_sederhana_diterima(self):
        self.daftar_dan_masuk("gurame123")

    def test_sandi_pendek_atau_umum_ditolak(self):
        for sandi, pesan in (("1234567", "minimal 8"), ("12345678", "mudah ditebak"), ("aaaaaaaa", "mudah ditebak")):
            r = self.c.post("/api/register", json={"nama": "X", "email": f"{sandi}@uji.id", "password": sandi})
            self.assertEqual(r.status_code, 400)
            self.assertIn(pesan, r.get_json()["error"])

    def test_email_ganda_ditolak(self):
        self.c.post("/api/register", json={"nama": "A", "email": "ganda@uji.id", "password": "gurame123"})
        r = self.c.post("/api/register", json={"nama": "B", "email": "ganda@uji.id", "password": "gurame123"})
        self.assertEqual(r.status_code, 409)

    def test_sandi_salah(self):
        self.daftar_dan_masuk()
        r = self.c.post("/api/login", json={"email": f"petani{DasarUji.hitung}@uji.id", "password": "salah1234"})
        self.assertEqual(r.status_code, 401)

    def test_ubah_sandi_cek_dulu(self):
        h = self.daftar_dan_masuk("gurame123")
        r = self.c.put("/api/me/password", headers=h, json={"lama": "salah1234", "baru": "kolam2026", "cek_saja": True})
        self.assertEqual(r.status_code, 400)
        self.assertIn("lama salah", r.get_json()["error"])
        r = self.c.put("/api/me/password", headers=h, json={"lama": "gurame123", "baru": "kolam2026", "cek_saja": True})
        self.assertEqual(r.status_code, 200)
        # cek_saja tidak mengubah sandi: sandi lama masih berlaku
        email = f"petani{DasarUji.hitung}@uji.id"
        self.assertEqual(self.c.post("/api/login", json={"email": email, "password": "gurame123"}).status_code, 200)

    def test_halaman_akun_wajib_login(self):
        self.assertEqual(self.c.get("/api/me").status_code, 401)


class TesScan(DasarUji):
    def test_scan_tersimpan_di_riwayat(self):
        h = self.daftar_dan_masuk()
        sid = self.scan(h)
        r = self.c.get(f"/api/scans/{sid}", headers=h)
        self.assertEqual(r.status_code, 200)
        self.assertIn(r.get_json()["label"], A.CLASSES)

    def test_foto_tegak_disimpan_mendatar(self):
        h = self.daftar_dan_masuk()
        sid = self.scan(h, foto_jpeg(480, 640))
        with A.app.app_context():
            nama = A.db().execute("SELECT image_path FROM scans WHERE id=?", (sid,)).fetchone()[0]
        with Image.open(os.path.join(A.UPLOAD_DIR, nama)) as im:
            self.assertGreater(im.width, im.height)

    def test_bukan_gambar_ditolak(self):
        h = self.daftar_dan_masuk()
        r = self.c.post("/predict", headers=h, content_type="multipart/form-data",
                        data={"file": (io.BytesIO(b"bukan gambar"), "x.jpg", "image/jpeg")})
        self.assertEqual(r.status_code, 400)

    def test_tidak_bisa_melihat_scan_orang_lain(self):
        sid = self.scan(self.daftar_dan_masuk())
        orang_lain = self.daftar_dan_masuk()
        self.assertEqual(self.c.get(f"/api/scans/{sid}", headers=orang_lain).status_code, 404)


class TesTanyaAhli(DasarUji):
    def test_alur_lengkap_bayar_lalu_dijawab_ahli(self):
        h = self.daftar_dan_masuk()
        sid = self.scan(h)
        # 1. Ajukan (tanpa verifikasi email)
        r = self.c.post(f"/api/scans/{sid}/konsultasi", json={"catatan": "ikan lemas"}, headers=h)
        self.assertEqual(r.status_code, 201, r.get_json())
        # 2. Pilih metode lalu bayar (simulasi)
        self.assertEqual(self.c.post(f"/api/scans/{sid}/transaksi", json={"metode": "qris"}, headers=h).status_code, 200)
        r = self.c.post(f"/api/scans/{sid}/bayar", json={"hasil": "berhasil"}, headers=h)
        self.assertEqual(r.status_code, 200, r.get_json())
        self.assertEqual(self.c.get(f"/api/scans/{sid}", headers=h).get_json()["konsultasi"]["status"], "menunggu")
        # 3. Ahli menjawab
        ha = self.masuk(EMAIL_AHLI, "validator123")
        r = self.c.put(f"/api/scans/{sid}/validasi", headers=ha,
                       json={"diagnosis": "parasit", "keparahan": "sedang", "pesan": "1. Karantina ikan."})
        self.assertEqual(r.status_code, 200, r.get_json())
        k = self.c.get(f"/api/scans/{sid}", headers=h).get_json()["konsultasi"]
        self.assertEqual((k["status"], k["diagnosis"]), ("selesai", "parasit"))

    def test_diagnosis_di_luar_tiga_label_ditolak(self):
        h = self.daftar_dan_masuk()
        sid = self.scan(h)
        self.c.post(f"/api/scans/{sid}/konsultasi", json={}, headers=h)
        self.c.post(f"/api/scans/{sid}/transaksi", json={"metode": "qris"}, headers=h)
        self.c.post(f"/api/scans/{sid}/bayar", json={"hasil": "berhasil"}, headers=h)
        ha = self.masuk(EMAIL_AHLI, "validator123")
        r = self.c.put(f"/api/scans/{sid}/validasi", headers=ha,
                       json={"diagnosis": "bakteri", "keparahan": "sedang", "pesan": "x"})
        self.assertEqual(r.status_code, 400)

    def test_pembudidaya_tidak_bisa_menjawab(self):
        h = self.daftar_dan_masuk()
        sid = self.scan(h)
        r = self.c.put(f"/api/scans/{sid}/validasi", headers=h, json={"diagnosis": "sehat", "pesan": "x"})
        self.assertEqual(r.status_code, 403)


class TesTutupSementara(DasarUji):
    def test_tanya_ahli_bisa_ditutup_admin(self):
        h = self.daftar_dan_masuk()
        sid = self.scan(h)
        hadm = self.masuk("admin@sigurame.id", "admin123")
        self.assertEqual(self.c.put("/api/admin/konten", headers=hadm,
                                    json={"layanan.tutup_pesan": "Ahli cuti sampai 20 Desember."}).status_code, 200)
        self.assertEqual(self.c.get("/api/tarif").get_json()["tutup"], "Ahli cuti sampai 20 Desember.")
        r = self.c.post(f"/api/scans/{sid}/konsultasi", json={}, headers=h)
        self.assertEqual(r.status_code, 503)
        self.assertIn("cuti", r.get_json()["error"])
        # Dibuka kembali
        self.c.put("/api/admin/konten", headers=hadm, json={"layanan.tutup_pesan": ""})
        self.assertEqual(self.c.post(f"/api/scans/{sid}/konsultasi", json={}, headers=h).status_code, 201)


class TesAlamatRapi(DasarUji):
    def test_halaman_rapi(self):
        for alamat in ("/", "/scan", "/riwayat", "/penyakit", "/penyakit/parasit", "/hasil/1", "/masuk", "/daftar",
                       "/lupa-sandi", "/tentang", "/privasi", "/ketentuan"):
            self.assertEqual(self.c.get(alamat).status_code, 200, alamat)

    def test_alamat_lama_dialihkan(self):
        for lama, baru in (("/hasil.html?id=7", "/hasil/7"), ("/login.html?daftar=1", "/daftar"),
                           ("/akun.html?lupa=1", "/lupa-sandi"), ("/index.html", "/")):
            r = self.c.get(lama)
            self.assertEqual((r.status_code, r.headers["Location"]), (301, baru), lama)

    def test_alamat_tidak_ada(self):
        self.assertEqual(self.c.get("/tidak-ada").status_code, 404)

    def test_seo_dan_pwa(self):
        r = self.c.get("/robots.txt")
        self.assertIn("Disallow: /admin", r.get_data(as_text=True))
        self.assertIn("/penyakit/parasit", self.c.get("/sitemap.xml").get_data(as_text=True))
        self.assertEqual(self.c.get("/manifest.webmanifest").mimetype, "application/manifest+json")
        beranda = self.c.get("/").get_data(as_text=True)
        self.assertNotIn("%%", beranda)                               # placeholder terisi
        self.assertIn('og:image" content="http', beranda)             # alamat gambar lengkap

    def test_header_keamanan(self):
        r = self.c.get("/")
        self.assertIn("default-src 'self'", r.headers.get("Content-Security-Policy", ""))
        self.assertEqual(r.headers.get("X-Frame-Options"), "SAMEORIGIN")


if __name__ == "__main__":
    unittest.main()
