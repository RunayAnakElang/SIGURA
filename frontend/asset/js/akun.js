// Halaman akun: lupa sandi, atur ulang sandi, verifikasi email (tautan lama). Dipindah dari script di dalam HTML supaya kebijakan keamanan (CSP) bisa melarang script inline.
const $ = id => document.getElementById(id);
const p = new URLSearchParams(location.search);
const pesan = (t, jenis = "error") => ($("auth-msg").innerHTML = t ? `<div class="alert alert-${jenis}">${t}</div>` : "");
function tampilHasil(judul, teks, tombol, href) {
  ["form-lupa", "form-reset"].forEach(id => $(id).classList.add("hidden"));
  $("akun-hasil").classList.remove("hidden");
  $("hasil-judul").textContent = judul;
  $("hasil-teks").textContent = teks;
  $("hasil-tombol").textContent = tombol;
  $("hasil-tombol").href = href;
  $("hasil-ikon").dataset.jenis = /gagal|tidak terdaftar|tidak berlaku/i.test(judul + teks) ? "gagal"
    : /periksa email|mode uji|memverifikasi/i.test(judul) ? "email" : "ok";
  pesan("");
}
const esc = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Kontak admin (diatur super admin di Konten web > Harga & layanan)
api("/api/tarif").then(t => {
  const k = t.kontak || {};
  const wa = (k.wa || "").replace(/[^0-9+]/g, "").replace(/^0/, "62").replace(/^\+/, "");
  const baris = [];
  if (k.email) baris.push(`<li>Email: <strong>${esc(k.email)}</strong></li>`);
  if (k.wa) baris.push(`<li>WhatsApp: <strong>${esc(k.wa)}</strong> · <a href="https://wa.me/${wa}" target="_blank" rel="noopener">buka chat</a></li>`);
  $("kontak-admin").innerHTML = baris.join("") || `<li>Kontak admin belum diatur. Tanyakan kepada ahli atau dinas perikanan yang memperkenalkan SiGura kepada Anda.</li>`;
}).catch(() => ($("kontak-admin").innerHTML = `<li>Kontak admin tidak dapat dimuat. Coba muat ulang halaman.</li>`));

// Token tidak disimpan di riwayat browser setelah dibaca
const tokenReset = p.get("reset"), tokenVerif = p.get("verifikasi");
if (tokenReset || tokenVerif) history.replaceState(null, "", "/akun");

if (tokenVerif) {
  tampilHasil("Memverifikasi email…", "Mohon tunggu sebentar.", "Ke Beranda", "/");
  api("/api/verifikasi-email", { method: "POST", body: { token: tokenVerif } })
    .then(() => {
      tampilHasil("Email terverifikasi", "Terima kasih. Jawaban ahli akan dikirim ke email ini.", "Lanjut ke SiGura", "/");
      const u = Auth.user();
      if (u) { u.emailTerverifikasi = true; Auth.save(Auth.token(), u); }
    })
    .catch(err => tampilHasil("Verifikasi gagal", err.message, "Buka Profil", "/profil"));
} else if (tokenReset) {
  $("form-reset").classList.remove("hidden");
  $("form-reset").addEventListener("submit", async e => {
    e.preventDefault();
    const baru = $("reset-baru").value, ulang = $("reset-ulang").value;
    const lemah = Sandi.cek(baru);
    if (lemah) return pesan(lemah);
    if (baru !== ulang) return pesan("Konfirmasi kata sandi baru tidak sesuai.");
    const btn = e.submitter; btn.disabled = true;
    try {
      const r = await api("/api/reset-sandi", { method: "POST", body: { token: tokenReset, baru } });
      Auth.clear();
      tampilHasil("Kata sandi diperbarui", r.message, "Masuk", "/masuk");
    } catch (err) { pesan(err.message); btn.disabled = false; }
  });
} else {
  $("form-lupa").classList.remove("hidden");
  $("form-lupa").addEventListener("submit", async e => {
    e.preventDefault();
    const email = $("lupa-email").value.trim();
    if (!email || !$("form-lupa").checkValidity()) return pesan("Masukkan alamat email yang valid.");
    const btn = e.submitter; btn.disabled = true;
    try {
      const r = await api("/api/lupa-sandi", { method: "POST", body: { email } });
      if (r.mode_uji) {
        // Lokal tanpa SMTP: tautan ditampilkan langsung supaya alur lupa sandi tetap bisa dipakai
        tampilHasil("Mode uji: email belum aktif",
          r.tautan_uji ? "Server belum diatur untuk mengirim email (SMTP). Untuk sementara, lanjutkan lewat tombol di bawah."
                       : "Email tersebut tidak terdaftar di SiGura. Periksa kembali penulisannya.",
          r.tautan_uji ? "Atur kata sandi baru" : "Coba email lain", r.tautan_uji || "/lupa-sandi");
      } else {
        tampilHasil("Periksa email Anda", r.message, "Kembali ke halaman Masuk", "/masuk");
      }
    } catch (err) { pesan(err.message); btn.disabled = false; }
  });
}
