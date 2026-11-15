// =========================================================
// Koneksi ke backend Flask + data login
// Dipasang di SEMUA halaman, sebelum main.js
// =========================================================

// Alamat backend.
// - Dibuka dari backend (http://localhost:8000 atau domain hasil deploy): pakai alamat yang sama.
// - Dibuka lewat Live Server / file:// saat pengembangan: arahkan ke backend lokal.
const API_BASE = (location.protocol.startsWith("http") && !["5500", "5501"].includes(location.port))
  ? ""
  : "http://127.0.0.1:8000";

const TOKEN_KEY = "sigurame:token";
const USER_KEY = "sigurame:user";

const Auth = {
  token() {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  user() {
    try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch { return null; }
  },
  isLoggedIn() {
    return !!(this.token() && this.user());
  },
  save(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  },
  logout() {
    const nama = (this.user() || {}).nama || "";
    this.clear();
    beritahuNanti({ jenis: "info", judul: "Anda telah keluar", pesan: "Terima kasih telah menggunakan SiGura." });
    location.href = "/";
  }
};

// Notifikasi untuk halaman berikutnya (Notif ada di main.js; dipanggil saat runtime)
function beritahuNanti(opsi) {
  if (typeof Notif !== "undefined") Notif.nanti(opsi);
}

// ---------- Alamat rapi ----------
// Server memakai alamat tanpa .html: /, /scan, /riwayat, /hasil/34, /penyakit/parasit, /masuk, ...
// namaHalaman() mengembalikan nama file halaman ini ("hasil.html", dst.) sebagai pengenal di kode.
const RUTE_HALAMAN = {
  "": "index.html", scan: "scan.html", riwayat: "riwayat.html", penyakit: "penyakit.html", tentang: "tentang.html",
  masuk: "login.html", daftar: "login.html", profil: "profil.html", akun: "akun.html", "lupa-sandi": "akun.html",
  validator: "validator.html", admin: "admin.html", konten: "konten.html", hasil: "hasil.html", "bayar-selesai": "bayar-selesai.html",
  privasi: "privasi.html", ketentuan: "ketentuan.html"
};
function namaHalaman() {
  const seg = location.pathname.split("/").filter(Boolean);
  if (seg.length && /\.html$/.test(seg[seg.length - 1])) return seg[seg.length - 1];   // alamat lama
  return RUTE_HALAMAN[seg[0] || ""] || "404.html";
}
// Angka di ujung alamat, mis. /hasil/34 -> "34" (alamat lama ?id=34 tetap dibaca)
function idDariAlamat() {
  const m = location.pathname.match(/\/(\d+)\/?$/);
  return m ? m[1] : new URLSearchParams(location.search).get("id");
}

// Halaman saat ini untuk kembali setelah login, misalnya "/hasil/3"
function halamanIni() {
  return location.pathname + location.search;
}

// Taruh di baris paling atas script halaman yang wajib login.
// role: "validator" untuk halaman khusus validator.
function wajibLogin(role) {
  const user = Auth.user();
  if (!Auth.isLoggedIn()) {
    // Dari Scan, halaman login langsung membuka tab Daftar dengan penjelasan sendiri
    if (namaHalaman() !== "scan.html")
      beritahuNanti({ jenis: "info", judul: "Silakan masuk terlebih dahulu", pesan: "Halaman ini memerlukan akun SiGura agar hasil Anda tersimpan." });
    location.replace("/masuk?next=" + encodeURIComponent(halamanIni()));
    throw new Error("Belum login, diarahkan ke halaman masuk.");
  }
  if (role && user.role !== role) {
    beritahuNanti({ jenis: "peringatan", judul: "Akses tidak tersedia",
      pesan: `Halaman tersebut hanya dapat diakses oleh ${{ validator: "validator", admin: "super admin" }[role] || role}.` });
    location.replace({ validator: "/validator", admin: "/admin" }[user.role] || "/");
    throw new Error("Role tidak sesuai.");
  }
  return user;
}

// Nama tampilan: "Budi, Ahli Kesehatan Ikan" -> "Budi", tetapi gelar di belakang koma tetap ada
// ("Dr. drh. Nusdianto Triakoso, M.P." tidak dipotong).
function namaPendek(nama) {
  const n = String(nama || "").trim();
  const i = n.indexOf(",");
  if (i < 0) return n;
  const sisa = n.slice(i + 1).trim();
  return /^([A-Z][A-Za-z]{0,4}\.){1,4}([A-Z][A-Za-z]{0,4}\.?)?(,|$)/.test(sisa) ? n : n.slice(0, i).trim();
}
// Inisial tanpa sapaan/gelar: "Dr. drh. Nusdianto Triakoso, M.P." -> "NT"
function inisialNama(nama) {
  const kata = String(nama || "?").split(",")[0].replace(/^((Pak|Bu|Mas|Mbak|Kak|Prof|Dr|drh|Ir)\.?\s+)+/i, "").trim().split(/\s+/).filter(Boolean);
  return ((kata[0] || "?")[0] + (kata.length > 1 ? kata[kata.length - 1][0] : "")).toUpperCase();
}

// Waktu dari server berformat ISO dengan 6 digit mikrodetik (2026-11-15T08:00:00.123456+00:00).
// Safari tidak bisa membacanya (hasilnya "Invalid Date"), jadi dipangkas menjadi 3 digit.
const POLA_ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{4,}/;
function bacaJSON(teks) {
  return teks ? JSON.parse(teks, (k, v) => (typeof v === "string" && POLA_ISO.test(v) ? v.replace(/(\.\d{3})\d+/, "$1") : v)) : {};
}

// Panggil API. Contoh:
//   const data = await api("/api/scans");
//   await api("/api/login", { method: "POST", body: { email, password } });
//   await api("/predict", { method: "POST", form: formData });
async function api(path, { method = "GET", body, form, timeout = 20000, keepalive = false } = {}) {
  const headers = {};
  const token = Auth.token();
  if (token) headers.Authorization = "Bearer " + token;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let res;
  try {
    res = await fetch(API_BASE + path, {
      method,
      headers,
      body: form || (body !== undefined ? JSON.stringify(body) : undefined),
      signal: controller.signal,
      keepalive
    });
  } catch {
    throw new Error("Tidak dapat terhubung ke server. Periksa koneksi internet Anda, lalu coba lagi.");
  } finally {
    clearTimeout(timer);
  }

  const data = await res.text().then(bacaJSON).catch(() => ({}));

  // Token kedaluwarsa atau rusak: minta login ulang
  if ((res.status === 401 || res.status === 422) && token) {
    Auth.clear();
    window.sesiBerakhir = true;   // halaman ini sedang dialihkan: notifikasi error lain tidak perlu tampil
    beritahuNanti({ jenis: "peringatan", judul: "Sesi Anda telah berakhir", pesan: "Silakan masuk kembali untuk melanjutkan." });
    location.href = "/masuk?expired=1&next=" + encodeURIComponent(halamanIni());
    throw new Error("Sesi berakhir. Silakan masuk kembali.");
  }
  if (!res.ok) throw new Error(data.error || data.msg || `Terjadi kesalahan (${res.status}).`);
  return data;
}
