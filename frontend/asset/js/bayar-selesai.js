// Halaman setelah pembayaran Xendit. Dipindah dari script di dalam HTML supaya kebijakan keamanan (CSP) bisa melarang script inline.
// Halaman ini dibuka Xendit (di tab pembayaran) setelah pengguna selesai/gagal membayar.
// 1) beri sinyal ke tab SiGura supaya langsung mengecek status, 2) coba tutup tab ini.
const p = new URLSearchParams(location.search);
// Alamat: /bayar-selesai/<id>  (alamat lama ?id= tetap dibaca)
const id = ((location.pathname.match(/\/(\d+)\/?$/) || [])[1] || p.get("id") || "").replace(/\D/g, "");
const gagal = p.has("gagal");
const ikonOk = '<svg viewBox="0 0 24 24" width="36" height="36" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const ikonGagal = '<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M7 7l10 10M17 7L7 17"/></svg>';

document.getElementById("ikon").innerHTML = gagal ? ikonGagal : ikonOk;
if (gagal) {
  document.getElementById("kartu").classList.add("gagal");
  document.getElementById("judul").textContent = "Pembayaran belum berhasil";
  document.getElementById("teks").textContent = "Pembayaran dibatalkan atau kedaluwarsa. Silakan kembali ke SiGura untuk mencoba lagi.";
}
if (id) document.getElementById("kembali").href = "/hasil/" + id;

try { localStorage.setItem("sigurame:bayar-selesai", id + ":" + Date.now()); } catch {}

// Tab yang dibuka oleh SiGura boleh ditutup lewat script. Kalau tidak bisa, tombol tetap tersedia.
setTimeout(() => {
  window.close();
  setTimeout(() => { document.getElementById("info-tutup").textContent = "Anda dapat menutup tab ini."; }, 300);
}, 2500);
