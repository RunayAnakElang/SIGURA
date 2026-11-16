// =========================================================
// Halaman Login/Daftar (terhubung ke backend)
// =========================================================

const tabs = document.querySelectorAll(".tabs button");
const forms = { login: document.getElementById("form-login"), register: document.getElementById("form-register") };
const msg = document.getElementById("auth-msg");
const params = new URLSearchParams(location.search);

function showMsg(text, type = "error") {
  msg.innerHTML = text ? `<div class="alert alert-${type}">${text}</div>` : "";
}

function setLoading(form, loading, label) {
  const btn = form.querySelector('button[type="submit"]');
  if (!btn.dataset.label) btn.dataset.label = btn.textContent;
  btn.disabled = loading;
  btn.textContent = loading ? label : btn.dataset.label;
}

// Ke mana setelah login: halaman asal (?next=) atau sesuai role
// Hanya alamat di situs ini (mis. "/hasil/34"), bukan alamat luar seperti "//contoh.com"
function tujuan(user) {
  const next = params.get("next") || "";
  const aman = /^\/(?!\/)[\w\/-]*(\?[\w=&%-]*)?$/.test(next) && !/^\/(masuk|daftar)\b/.test(next);
  if (user.role === "admin") return "/admin";
  if (user.role === "validator") return next.startsWith("/validator") ? next : "/validator";
  return aman && !/^\/(validator|admin|konten)\b/.test(next) ? next : "/";
}

async function masuk(email, password, baru = false) {
  selesaiMasuk(await api("/api/login", { method: "POST", body: { email, password } }), baru);
}

function selesaiMasuk(d, baru = false) {
  Auth.save(d.token, d.user);
  const nama = d.user.nama.split(",")[0];
  const peran = { validator: "Antrian konsultasi siap ditinjau.", admin: "Anda masuk sebagai super admin." }[d.user.role];
  Notif.nanti(baru
    ? { jenis: "sukses", judul: "Akun berhasil dibuat", pesan: `Selamat datang di SiGura, ${nama}. Silakan mulai scan gurame pertama Anda.` }
    : { jenis: "sukses", judul: `Selamat datang kembali, ${nama}!`, pesan: peran || "Anda berhasil masuk." });
  location.href = tujuan(d.user);
}

function bukaTab(nama) {
  tabs.forEach(b => {
    b.classList.toggle("active", b.dataset.tab === nama);
    b.setAttribute("aria-selected", b.dataset.tab === nama);
  });
  Object.entries(forms).forEach(([k, f]) => f.classList.toggle("hidden", k !== nama));
  document.querySelector(".auth-tabs").dataset.aktif = nama;
  const daftar = nama === "register";
  const judul = document.getElementById("auth-judul");
  judul.textContent = daftar ? "Buat akun gratis!" : "Selamat datang kembali!";
  judul.classList.remove("judul-ganti"); void judul.offsetWidth; judul.classList.add("judul-ganti");
  document.getElementById("auth-sub").textContent = daftar
    ? "Hasil scan Anda tersimpan otomatis di akun."
    : "Masuk untuk melihat riwayat scan dan jawaban ahli.";
  document.getElementById("ap-ganti").innerHTML = daftar
    ? 'Sudah punya akun? <button type="button" class="link-btn" data-ke="login">Masuk</button>'
    : 'Belum punya akun? <button type="button" class="link-btn" data-ke="register">Daftar sekarang</button>';
  document.title = (daftar ? "Daftar" : "Masuk") + " | SiGura";
  // Alamat ikut tab: /masuk atau /daftar (parameter seperti ?next= tetap dibawa)
  const q = new URLSearchParams(location.search); q.delete("daftar");
  const alamat = (daftar ? "/daftar" : "/masuk") + (q.toString() ? "?" + q : "");
  if (location.pathname + location.search !== alamat) history.replaceState(null, "", alamat);
  showMsg("");
}
tabs.forEach(btn => btn.addEventListener("click", () => bukaTab(btn.dataset.tab)));
document.addEventListener("click", e => {
  const b = e.target.closest("[data-ke]");
  if (!b) return;
  bukaTab(b.dataset.ke);
  forms[b.dataset.ke].querySelector("input").focus();
});

// Pengunjung baru yang menekan Scan diarahkan ke sini: buka tab Daftar dulu
const dariScan = /^\/scan\b/.test(params.get("next") || "");
if (location.pathname.startsWith("/daftar") || params.has("daftar") || dariScan) {
  bukaTab("register");
}

// Sudah login? langsung arahkan
if (Auth.isLoggedIn()) {
  location.replace(tujuan(Auth.user()));
}
// Pesan "sesi habis" / "masuk dulu" tampil sebagai notifikasi (lihat api.js)

forms.login.addEventListener("submit", async e => {
  e.preventDefault();
  const email = document.getElementById("login-email").value.trim();
  const pass = document.getElementById("login-pass").value;
  if (!email || !pass) return showMsg("Isi email dan kata sandi untuk masuk.");
  if (!forms.login.checkValidity()) return showMsg("Format email tidak valid.");

  setLoading(forms.login, true, "Memeriksa…");
  try {
    await masuk(email, pass);
  } catch (err) {
    showMsg(err.message);
    setLoading(forms.login, false);
  }
});

forms.register.addEventListener("submit", async e => {
  e.preventDefault();
  const nama = document.getElementById("reg-name").value.trim();
  const email = document.getElementById("reg-email").value.trim();
  const pass = document.getElementById("reg-pass").value;
  const pass2 = document.getElementById("reg-pass2").value;
  if (!nama || !email || !pass) return showMsg("Lengkapi nama, email, dan kata sandi.");
  if (!document.getElementById("reg-email").checkValidity()) return showMsg("Format email tidak valid.");
  const lemah = Sandi.cek(pass);
  if (lemah) { document.getElementById("reg-pass").focus(); return showMsg(lemah); }
  if (pass !== pass2) {
    document.getElementById("reg-pass2").focus();
    return showMsg("Konfirmasi kata sandi tidak sama. Ketik ulang kata sandi yang sama.");
  }

  setLoading(forms.register, true, "Membuat akun…");
  try {
    await api("/api/register", { method: "POST", body: { nama, email, password: pass } });
    await masuk(email, pass, true); // langsung masuk setelah daftar
  } catch (err) {
    showMsg(err.message);
    setLoading(forms.register, false);
  }
});
