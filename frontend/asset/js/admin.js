// =========================================================
// Halaman Admin: kelola pengguna, lihat pemeriksaan & transaksi
// =========================================================

const akun = wajibLogin("admin");

const $ = id => document.getElementById(id);
let users = [];
let scans = [];
let transaksi = [];

const tgl = iso => iso ? new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-";
const jamTgl = iso => iso ? new Date(iso).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
const kosong = (kolom, teks) => `<tr><td colspan="${kolom}" class="adm-empty">${teks}</td></tr>`;
const NAMA_ROLE = { pembudidaya: "Pembudidaya", validator: "Validator", admin: "Super admin" };

const toast = (judul, pesan) => Notif.sukses(judul, pesan);
const gagal = err => Notif.error("Gagal", err.message);

$("adm-greet").textContent = "Selamat datang, " + akun.nama.split(",")[0];

// ---------- Tab (dipilih dari sidebar lewat alamat #pengguna, #transaksi, ...) ----------
$("adm-tabs").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  $("adm-tabs").querySelectorAll("button").forEach(b => b.classList.toggle("active", b === btn));
  document.querySelectorAll("[data-panel]").forEach(p => p.classList.toggle("hidden", p.dataset.panel !== btn.dataset.tab));
  if (typeof Dash !== "undefined") Dash.setAktif(btn.dataset.tab);
  if (location.hash.slice(1) !== btn.dataset.tab) history.replaceState(null, "", "#" + btn.dataset.tab);
  scrollTo(0, 0);
});
addEventListener("hashchange", () => {
  const b = $("adm-tabs").querySelector(`[data-tab="${location.hash.slice(1)}"]`);
  if (b) b.click();
});
$("btn-db-ahli").addEventListener("click", () => {
  $("adm-tabs").querySelector('[data-tab="pengguna"]').click();
  $("form-tambah").classList.remove("hidden");
  $("u-role").value = "validator";
  $("u-role").dispatchEvent(new Event("change"));
  $("u-nama").focus();
});
$("u-role").addEventListener("change", () => $("u-spes-wrap").classList.toggle("hidden", $("u-role").value !== "validator"));
$("adm-peringatan").addEventListener("click", e => {
  const b = e.target.closest("[data-ke-tab]");
  if (!b) return;
  if (b.dataset.keTab === "konten") { location.href = "/konten#layanan"; return; }
  $("adm-tabs").querySelector(`[data-tab="${b.dataset.keTab}"]`).click();
  if (b.dataset.keTab === "transaksi") { filterTrx = "perlu"; renderTransaksi(); }
});
// Buka tab dari alamat, misalnya /admin#penyakit
const tabAwal = $("adm-tabs").querySelector(`[data-tab="${location.hash.slice(1)}"]`);
(tabAwal || $("adm-tabs").querySelector('[data-tab="beranda"]')).click();

// ---------- Beranda: grafik & daftar ringkas ----------
let ringkasan = null;
let seriGrafik = "scan";
function renderGrafik() {
  if (!ringkasan || !ringkasan.harian) return;
  const data = ringkasan.harian;
  const nilai = data.map(d => d[seriGrafik] || 0);
  const maks = Math.max(1, ...nilai);
  const total = nilai.reduce((a, b) => a + b, 0);
  const fmt = n => (seriGrafik === "pendapatan" ? rupiah(n) : n + " scan");
  const hari = iso => new Date(iso + "T00:00:00").toLocaleDateString("id-ID", { day: "numeric", month: "short" });
  $("db-grafik").innerHTML = `
    <p class="db-total"><strong>${fmt(total)}</strong> <span>dalam 14 hari</span></p>
    <div class="db-batang">
      ${data.map((d, i) => `
        <div class="db-kolom" title="${hari(d.tanggal)}: ${fmt(nilai[i])}">
          <span class="db-nilai">${nilai[i] ? (seriGrafik === "pendapatan" ? Math.round(nilai[i] / 1000) + "rb" : nilai[i]) : ""}</span>
          <span class="db-bar" style="--h:${Math.max(nilai[i] ? 6 : 2, (nilai[i] / maks) * 100)}%"></span>
          <span class="db-tgl">${i % 2 === data.length % 2 ? "" : hari(d.tanggal)}</span>
        </div>`).join("")}
    </div>`;
  $("db-grafik").setAttribute("aria-label", `Grafik ${seriGrafik} 14 hari terakhir, total ${fmt(total)}`);
}
$("db-seg").addEventListener("click", e => {
  const b = e.target.closest("[data-seri]");
  if (!b) return;
  seriGrafik = b.dataset.seri;
  $("db-seg").querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", x === b));
  renderGrafik();
});
function renderHasilScan() {
  const h = (ringkasan && ringkasan.hasil) || {};
  const total = Object.values(h).reduce((a, b) => a + b, 0) || 1;
  const warna = { sehat: "var(--teal)", jamur: "#d08a1e", parasit: "var(--sick)" };
  $("db-hasil").innerHTML = KELAS_SCAN.map(k => {
    const n = h[k] || 0, pct = Math.round((n / total) * 100);
    return `<div class="db-hasil-baris"><span>${escapeHTML(namaDiagnosis(k))}</span><strong>${n}</strong>
      <span class="db-hasil-bar"><i style="width:${pct}%;background:${warna[k] || "var(--water)"}"></i></span><small>${pct}%</small></div>`;
  }).join("");
}
function renderBerandaDaftar() {
  $("db-trx").innerHTML = transaksi.slice(0, 5).map(t => `
    <a href="#transaksi" class="db-baris"><span class="trx-av" aria-hidden="true">${escapeHTML((t.nama || "?").charAt(0).toUpperCase())}</span>
      <span class="db-baris-teks"><strong>${escapeHTML(t.nama || "Akun dihapus")}</strong><small>${jamTgl(t.dibuat)}</small></span>
      <span class="db-baris-kanan"><strong>${rupiah(t.jumlah)}</strong><span class="pay-tag ${escapeHTML(t.status)}">${LABEL_TRX[t.status] || escapeHTML(t.status)}</span></span></a>`).join("")
    || `<p class="adm-empty">Belum ada transaksi.</p>`;
  $("db-user").innerHTML = users.filter(u => !u.contoh).slice().sort((a, b) => (b.created_at > a.created_at ? 1 : -1)).slice(0, 5).map(u => `
    <a href="#pengguna" class="db-baris"><span class="avatar-lingkar role-${u.role}" aria-hidden="true">${escapeHTML(inisial(u.nama))}</span>
      <span class="db-baris-teks"><strong>${escapeHTML(namaPendek(u.nama))}</strong><small>${escapeHTML(u.email)}</small></span>
      <span class="db-baris-kanan"><span class="role-tag ${u.role}">${NAMA_ROLE[u.role]}</span><small>${tgl(u.created_at)}</small></span></a>`).join("")
    || `<p class="adm-empty">Belum ada pengguna.</p>`;
}

// ---------- Ringkasan ----------
async function muatRingkasan() {
  const r = await api("/api/admin/ringkasan");
  $("st-pembudidaya").textContent = r.pembudidaya;
  $("st-menunggu").textContent = r.konsultasi_menunggu;
  $("st-pemeriksaan").textContent = r.pemeriksaan;
  $("st-pendapatan").textContent = rupiah(r.pendapatan);
  $("kpi-user").textContent = `+${r.pengguna_baru_7h || 0} dalam 7 hari`;
  $("kpi-scan").textContent = `+${r.scan_7h || 0} dalam 7 hari`;
  $("kpi-konsul").textContent = `${r.konsultasi_selesai || 0} sudah dijawab · ${r.validator} ahli aktif`;
  $("kpi-uang").textContent = `${r.transaksi_lunas || 0} transaksi lunas`;
  ringkasan = r;
  renderGrafik();
  renderHasilScan();
  if (typeof Dash !== "undefined") {
    Dash.badge("transaksi", r.perlu_refund);
    Dash.badge("pemeriksaan", r.konsultasi_menunggu);
  }
  const p = [];
  if (r.perlu_refund) p.push(["bahaya", "transaksi", `<b>${r.perlu_refund} transaksi</b> perlu pengembalian dana`, "Tinjau"]);
  if (r.konsultasi_terlambat) p.push(["bahaya", "pemeriksaan", `<b>${r.konsultasi_terlambat} konsultasi</b> belum dijawab lebih dari 24 jam`, "Lihat"]);
  if (r.konsultasi_menunggu && !r.validator) p.push(["", "pengguna", `Ada konsultasi menunggu, tetapi <b>belum ada akun validator</b>`, "Tambah validator"]);
  if (!r.email_aktif) p.push(["", "pengguna", `<b>Email belum aktif.</b> Lupa kata sandi dan pemberitahuan jawaban ahli tidak terkirim. Isi <code>SMTP_USER</code> dan <code>SMTP_PASSWORD</code> di <code>backend/.env</code>, lalu jalankan ulang server.`, "Lihat pengguna"]);
  if (r.tanya_tutup) p.push(["", "konten", `<b>Tanya ahli sedang ditutup sementara.</b> Pengguna tidak bisa mengajukan konsultasi baru.`, "Buka kembali"]);
  if (!r.kontak_diisi) p.push(["", "konten", `<b>Kontak bantuan belum diisi.</b> Pengguna yang lupa kata sandi tidak tahu harus menghubungi siapa.`, "Isi kontak"]);
  if (r.admin === 1) p.push(["", "pengguna", `Hanya ada <b>1 super admin</b>. Tambahkan cadangan agar panel tetap bisa diakses jika akun ini bermasalah.`, "Tambah akun"]);
  $("adm-peringatan").innerHTML = p.map(([kelas, tab, teks, aksi]) =>
    `<button type="button" class="${kelas}" data-ke-tab="${tab}"><span>${teks}</span><span>${aksi} →</span></button>`).join("");
  $("adm-model").textContent = r.model === "demo"
    ? "Model: mode demo (belum dipasang)"
    : "Model aktif: ensemble Keras (3 model)";
}

// ---------- Pengguna ----------
function renderUsers() {
  const q = $("q-user").value.trim().toLowerCase();
  const role = $("f-role").value;
  const list = users
    .filter(u => !role || u.role === role)
    .filter(u => !q || (u.nama + " " + u.email).toLowerCase().includes(q));
  $("c-pengguna").textContent = users.filter(u => !u.contoh).length;

  $("tb-pengguna").innerHTML = list.length ? list.map(u => {
    const diriSendiri = u.id === akun.id;
    return `
      <tr>
        <td><strong>${escapeHTML(u.nama)}</strong>${u.contoh ? ` <span class="h-demo">contoh</span>` : ""}
          ${u.lokasi ? `<div class="muted">${escapeHTML(u.lokasi)}</div>` : ""}</td>
        <td class="muted">${escapeHTML(u.email)}</td>
        <td><span class="role-badge role-${u.role}">${NAMA_ROLE[u.role] || u.role}</span>${diriSendiri ? ` <small class="muted">(Anda)</small>` : ""}</td>
        <td>${u.jumlah_scan}</td>
        <td>${u.role === "validator" ? u.jumlah_validasi : "-"}</td>
        <td class="muted">${tgl(u.created_at)}</td>
        <td class="adm-aksi-sel">${diriSendiri ? "" : `<button type="button" class="adm-titik" data-menu-user="${u.id}" aria-haspopup="menu" aria-label="Tindakan untuk ${escapeHTML(u.nama)}" title="Tindakan">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>`}</td>
      </tr>`;
  }).join("") : kosong(7, "Tidak ada akun yang cocok.");
}

async function muatUsers() {
  users = await api("/api/admin/users");
  renderUsers();
  renderBerandaDaftar();
}

$("q-user").addEventListener("input", renderUsers);
$("f-role").addEventListener("change", renderUsers);

// ---------- Menu tindakan per akun (⋯) ----------
const IKON_MENU = {
  role: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
  reset: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/>',
  hapus: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'
};
const ikonMenu = k => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IKON_MENU[k]}</svg>`;
let menuUser = null;
function tutupMenuUser() { if (menuUser) { menuUser.remove(); menuUser = null; } }

function bukaMenuUser(tombol, u) {
  tutupMenuUser();
  const lain = Object.entries(NAMA_ROLE).filter(([r]) => r !== u.role);
  menuUser = document.createElement("div");
  menuUser.className = "adm-menu";
  menuUser.setAttribute("role", "menu");
  menuUser.innerHTML = `
    <p class="adm-menu-judul">Ubah role <span>sekarang: ${NAMA_ROLE[u.role]}</span></p>
    ${lain.map(([r, label]) => `<button type="button" role="menuitem" data-jadi="${r}">${ikonMenu("role")}<span>Jadikan ${label}</span></button>`).join("")}
    <hr>
    <button type="button" role="menuitem" data-aksi="reset">${ikonMenu("reset")}<span>Kirim tautan reset sandi<small>Tautan atur ulang kata sandi langsung dikirim ke email pengguna (berlaku 24 jam).</small></span></button>
    <hr>
    <button type="button" role="menuitem" class="bahaya" data-aksi="hapus">${ikonMenu("hapus")}<span>Hapus akun</span></button>`;
  document.body.appendChild(menuUser);
  const r = tombol.getBoundingClientRect(), lebar = menuUser.offsetWidth, tinggi = menuUser.offsetHeight;
  const atas = r.bottom + 6 + tinggi > innerHeight ? r.top - tinggi - 6 : r.bottom + 6;
  menuUser.style.top = Math.max(8, atas + scrollY) + "px";
  menuUser.style.left = Math.max(8, r.right - lebar + scrollX) + "px";
  menuUser.querySelector("button").focus();
  menuUser.addEventListener("click", async e => {
    const b = e.target.closest("button");
    if (!b) return;
    tutupMenuUser();
    if (b.dataset.jadi) return ubahRole(u, b.dataset.jadi);
    if (b.dataset.aksi === "reset") return buatTautanReset(u);
    if (b.dataset.aksi === "hapus") return hapusUser(u);
  });
}
document.addEventListener("click", e => { if (menuUser && !menuUser.contains(e.target) && !e.target.closest("[data-menu-user]")) tutupMenuUser(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") tutupMenuUser(); });
addEventListener("scroll", tutupMenuUser, { passive: true });

$("tb-pengguna").addEventListener("click", e => {
  const t = e.target.closest("[data-menu-user]");
  if (!t) return;
  const u = users.find(x => x.id === Number(t.dataset.menuUser));
  if (menuUser) return tutupMenuUser();
  bukaMenuUser(t, u);
});

async function ubahRole(u, role) {
  const ya = await Notif.konfirmasi({ judul: `Jadikan ${u.nama} ${NAMA_ROLE[role]}?`, ya: "Ubah role",
    bahaya: role === "admin",
    pesan: role === "admin" ? "Super admin dapat mengelola semua akun, transaksi, dan konten." :
      role === "validator" ? "Akun ini akan dapat menjawab konsultasi Tanya ahli." : "Akun ini akan menjadi pengguna biasa." });
  if (!ya) return;
  try {
    await api(`/api/admin/users/${u.id}`, { method: "PATCH", body: { role } });
    u.role = role;
    renderUsers();
    toast("Role diperbarui", `${u.nama} sekarang ${NAMA_ROLE[role]}.`);
    muatRingkasan();
  } catch (err) { gagal(err); }
}

async function hapusUser(u) {
  const ya = await Notif.konfirmasi({ judul: `Hapus akun ${u.nama}?`, bahaya: true, ya: "Hapus akun",
    pesan: "Semua hasil scan dan konsultasi milik akun ini ikut terhapus. Tindakan ini tidak dapat dibatalkan." });
  if (!ya) return;
  try {
    await api(`/api/admin/users/${u.id}`, { method: "DELETE" });
    toast("Akun dihapus", `${u.nama} sudah dihapus.`);
    muatSemua();
  } catch (err) { gagal(err); }
}

// Kirim tautan atur ulang kata sandi ke email pengguna. Tautan juga ditampilkan sebagai cadangan
// (untuk dikirim manual lewat WhatsApp bila email tidak masuk).
async function buatTautanReset(u) {
  const ya = await Notif.konfirmasi({ judul: `Kirim tautan reset ke ${u.nama}?`, ya: "Kirim ke email",
    pesan: `Tautan atur ulang kata sandi dikirim ke ${u.email}. Berlaku 24 jam dan hanya bisa dipakai sekali.` });
  if (!ya) return;
  try {
    const r = await api(`/api/admin/users/${u.id}/tautan-reset`, { method: "POST" });
    bukaInfo(r.email_aktif ? "Tautan reset terkirim" : "Email belum aktif",
      r.email_aktif ? `Dikirim ke ${r.email} · berlaku ${r.berlaku}` : `Kirim tautan ini manual ke ${u.nama} · berlaku ${r.berlaku}`, `
      <p class="muted" style="margin-bottom:.8rem">${r.email_aktif
        ? "Jika email tidak masuk (cek juga folder spam), salin tautan di bawah lalu kirim lewat WhatsApp setelah memastikan identitas pemilik akun."
        : "Server belum diatur untuk mengirim email, jadi tautan tidak terkirim. Salin dan kirim manual ke pemilik akun."}</p>
      <div class="field"><label for="di-tautan">Tautan cadangan</label><input id="di-tautan" readonly value="${escapeHTML(r.tautan)}"></div>
      <button type="button" class="btn btn-ghost btn-sm" id="di-salin">Salin tautan</button>`);
    $("di-salin").addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(r.tautan); } catch { $("di-tautan").select(); document.execCommand("copy"); }
      Notif.sukses("Tautan disalin", "Kirimkan hanya ke pemilik akun.");
    });
    if (r.email_aktif) toast("Tautan reset terkirim", `Email dikirim ke ${r.email}.`);
  } catch (err) { gagal(err); }
}

// Tambah akun (validator / admin / pembudidaya)
$("btn-tambah").addEventListener("click", () => {
  $("form-tambah").classList.toggle("hidden");
  $("u-nama").focus();
});
$("btn-batal").addEventListener("click", () => {
  $("form-tambah").reset();
  $("form-tambah").classList.add("hidden");
  $("form-msg").innerHTML = "";
});
$("form-tambah").addEventListener("submit", async e => {
  e.preventDefault();
  const body = {
    nama: $("u-nama").value.trim(),
    email: $("u-email").value.trim(),
    password: $("u-pass").value,
    role: $("u-role").value,
    lokasi: $("u-lokasi").value.trim(),
    spesialisasi: $("u-role").value === "validator" ? $("u-spes").value.trim() : ""
  };
  if (!body.nama || !body.email || !body.password) {
    $("form-msg").innerHTML = `<div class="alert alert-error">Lengkapi nama, email, dan kata sandi.</div>`;
    return;
  }
  if (typeof Sandi !== "undefined" && Sandi.cek(body.password)) {
    $("form-msg").innerHTML = `<div class="alert alert-error">${Sandi.cek(body.password)}</div>`;
    return;
  }
  try {
    await api("/api/admin/users", { method: "POST", body });
    toast("Akun dibuat", `${body.nama} terdaftar sebagai ${NAMA_ROLE[body.role]}.`);
    $("form-tambah").reset();
    $("form-tambah").classList.add("hidden");
    $("form-msg").innerHTML = "";
    muatSemua();
  } catch (err) {
    $("form-msg").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
  }
});

// ---------- Pemeriksaan ----------
// Filter waktu (dipakai Pemeriksaan & Transaksi)
function dalamWaktu(iso, p) {
  if (!p) return true;
  if (!iso) return false;
  const d = new Date(iso), kini = new Date();
  if (p === "hari") return d.toDateString() === kini.toDateString();
  if (p === "bulan") return d.getMonth() === kini.getMonth() && d.getFullYear() === kini.getFullYear();
  return kini - d <= Number(p) * 864e5;
}
let filterLabel = "";   // "" = semua hasil
const cocokKonsul = (s, f) => {
  const k = s.konsultasi;
  if (!f) return true;
  if (f === "tanpa") return !k;
  if (!k) return false;
  if (f === "koreksi") return k.status === "selesai" && k.diagnosis && k.diagnosis !== s.label;
  if (f === "refund") return ["refund", "dibatalkan"].includes(k.status);
  return k.status === f;
};

function statusKonsul(s) {
  if (!s.konsultasi) return `<span class="muted">-</span>`;
  const k = s.konsultasi.status;
  if (k === "menunggu_bayar") return `<span class="pay-tag menunggu">Belum bayar</span>`;
  if (k === "menunggu") return `<span class="pay-tag menunggu">Menunggu validator</span>`;
  if (k === "refund") return `<span class="pay-tag refund_diminta">Minta refund</span>`;
  if (k === "dibatalkan") return `<span class="pay-tag dibatalkan">Dibatalkan</span>`;
  return `<span class="pay-tag lunas">Selesai</span>`;
}

function renderScans() {
  const q = $("q-scan").value.trim().toLowerCase();
  const fk = $("f-konsul").value, fw = $("f-waktu-scan").value;
  // Chip hasil: hitungan mengikuti filter lain (cari, konsultasi, waktu)
  const dasar = scans
    .filter(s => !q || (s.pengguna.nama + " " + (s.pengguna.email || "")).toLowerCase().includes(q))
    .filter(s => cocokKonsul(s, fk))
    .filter(s => dalamWaktu(s.tanggal, fw));
  const list = dasar.filter(s => !filterLabel || s.label === filterLabel);
  $("c-pemeriksaan").textContent = scans.length;
  $("scan-chips").innerHTML = [["", "Semua"], ...KELAS_SCAN.map(k => [k, namaDiagnosis(k)])].map(([k, label]) =>
    `<button type="button" role="radio" data-label="${k}" aria-checked="${k === filterLabel}">${escapeHTML(label)}<span>${dasar.filter(s => !k || s.label === k).length}</span></button>`).join("");
  $("scan-info").textContent = `Menampilkan ${list.length} dari ${scans.length}`;

  $("tb-pemeriksaan").innerHTML = list.length ? list.map(s => `
    <tr>
      <td><a href="${s.image}" target="_blank" rel="noopener"><img src="${s.image}" alt="Foto scan"></a></td>
      <td><strong>${escapeHTML(s.pengguna.nama)}</strong><div class="muted">${escapeHTML(s.pengguna.email || "")}</div></td>
      <td><span class="pill ${s.label === "sehat" ? "pill-healthy" : "pill-sick"}">${escapeHTML(namaDiagnosis(s.label))}</span>
        ${s.demo ? ` <span class="h-demo">demo</span>` : ""}</td>
      <td>${Math.round(s.confidence * 100)}%</td>
      <td class="muted">${jamTgl(s.tanggal)}</td>
      <td>${statusKonsul(s)}</td>
      <td>${s.konsultasi && s.konsultasi.diagnosis
        ? `${escapeHTML(namaDiagnosis(s.konsultasi.diagnosis))}${s.konsultasi.diagnosis !== s.label ? ` <span class="muted">(dikoreksi)</span>` : ""}`
        : `<span class="muted">-</span>`}</td>
    </tr>`).join("") : kosong(7, scans.length ? "Tidak ada pemeriksaan yang cocok dengan filter." : "Belum ada pemeriksaan.");
}

async function muatScans() {
  scans = await api("/api/admin/pemeriksaan");
  renderScans();
}

$("q-scan").addEventListener("input", renderScans);
$("btn-ekspor").addEventListener("click", async () => {
  try {
    const res = await fetch(API_BASE + "/api/admin/ekspor-koreksi", { headers: { Authorization: "Bearer " + Auth.token() } });
    if (!res.ok) throw new Error("Data koreksi tidak dapat diunduh. Muat ulang halaman lalu coba lagi.");
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await res.blob()), download: "koreksi-ahli.csv" });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } catch (err) { gagal(err); }
});
$("f-konsul").addEventListener("change", renderScans);
$("f-waktu-scan").addEventListener("change", renderScans);
$("scan-chips").addEventListener("click", e => {
  const b = e.target.closest("[data-label]");
  if (!b) return;
  filterLabel = b.dataset.label;
  renderScans();
});

// ---------- Transaksi ----------
const LABEL_TRX = {
  menunggu: "Menunggu pembayaran", lunas: "Lunas", gagal: "Gagal", dibatalkan: "Dibatalkan",
  perlu_refund: "Perlu dikembalikan", refund_diminta: "Pengguna minta refund", dikembalikan: "Dana dikembalikan"
};
const PERLU_REFUND = ["perlu_refund", "refund_diminta"];

const FILTER_TRX = [
  ["perlu", "Perlu tindakan", t => PERLU_REFUND.includes(t.status)],
  ["semua", "Semua", () => true],
  ["lunas", "Lunas", t => t.status === "lunas"],
  ["menunggu", "Belum dibayar", t => t.status === "menunggu"],
  ["dikembalikan", "Dikembalikan", t => t.status === "dikembalikan"],
  ["gagal", "Gagal / batal", t => ["gagal", "dibatalkan"].includes(t.status)]
];
let filterTrx = null;     // dipilih otomatis: "perlu" kalau ada, selain itu "semua"
let batasTrx = 20;
const PER_HALAMAN = 20;
const pendapatan = list => list.filter(t => ["lunas", "refund_diminta"].includes(t.status)).reduce((a, t) => a + t.jumlah, 0);
const hariIni = d => new Date(d).toDateString() === new Date().toDateString();

function labelTanggal(iso) {
  const d = new Date(iso), k = new Date(); k.setDate(k.getDate() - 1);
  if (hariIni(iso)) return "Hari ini";
  if (d.toDateString() === k.toDateString()) return "Kemarin";
  return d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}
const jam = iso => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });

function renderTransaksi() {
  $("c-transaksi").textContent = transaksi.length;
  const nPerlu = transaksi.filter(FILTER_TRX[0][2]).length;
  if (!filterTrx) filterTrx = nPerlu ? "perlu" : "semua";

  // Ringkasan
  const bulanIni = transaksi.filter(t => t.dibayar && new Date(t.dibayar).getMonth() === new Date().getMonth()
    && new Date(t.dibayar).getFullYear() === new Date().getFullYear());
  $("trx-ringkas").innerHTML = `
    <div><dt>Pendapatan hari ini</dt><dd>${rupiah(pendapatan(transaksi.filter(t => t.dibayar && hariIni(t.dibayar))))}</dd></div>
    <div><dt>Pendapatan bulan ini</dt><dd>${rupiah(pendapatan(bulanIni))}</dd></div>
    <div><dt>Total pendapatan</dt><dd>${rupiah(pendapatan(transaksi))}</dd></div>
    <div class="${nPerlu ? "perhatian" : ""}"><dt>Perlu dikembalikan</dt><dd>${nPerlu}</dd></div>`;

  // Chip filter
  $("trx-chips").innerHTML = FILTER_TRX.map(([k, label, f]) => {
    const n = transaksi.filter(f).length;
    if (k === "perlu" && !n) return "";
    return `<button type="button" role="radio" data-f="${k}" aria-checked="${k === filterTrx}" class="${k === "perlu" ? "penting" : ""}">${label}<span>${n}</span></button>`;
  }).join("");

  // Daftar
  const q = $("q-trx").value.trim().toLowerCase();
  const f = (FILTER_TRX.find(x => x[0] === filterTrx) || FILTER_TRX[1])[2];
  // Pilihan metode diambil dari data yang ada
  const sel = $("f-metode"), dipilih = sel.value;
  const metode = [...new Set(transaksi.map(t => t.metode).filter(Boolean))].sort();
  sel.innerHTML = `<option value="">Semua metode</option>` + metode.map(m => `<option ${m === dipilih ? "selected" : ""}>${escapeHTML(m)}</option>`).join("");
  const fm = sel.value, fw = $("f-waktu-trx").value;
  const list = transaksi.filter(f)
    .filter(t => !q || [t.kode, t.nama, t.email].join(" ").toLowerCase().includes(q))
    .filter(t => !fm || t.metode === fm)
    .filter(t => dalamWaktu(t.dibuat, fw));
  const tampil = list.slice(0, batasTrx);

  let tglTerakhir = "";
  $("trx-list").innerHTML = tampil.length ? tampil.map(t => {
    const tgl = labelTanggal(t.dibuat);
    const kepala = tgl !== tglTerakhir ? `<p class="trx-tgl">${tgl}</p>` : "";
    tglTerakhir = tgl;
    const nama = t.nama || "Akun dihapus";
    return `${kepala}
      <button type="button" class="trx-item ${PERLU_REFUND.includes(t.status) ? "perlu" : ""}" data-trx="${escapeHTML(t.kode)}">
        <span class="trx-av" aria-hidden="true">${escapeHTML(nama.charAt(0).toUpperCase())}</span>
        <span class="trx-siapa"><strong>${escapeHTML(nama)}</strong>
          <small>${jam(t.dibuat)} · ${t.metode ? escapeHTML(t.metode) : "metode belum dipilih"}${t.email && t.email !== nama ? " · " + escapeHTML(t.email) : ""}</small></span>
        <span class="pay-tag ${escapeHTML(t.status)}">${LABEL_TRX[t.status] || escapeHTML(t.status)}</span>
        <span class="trx-uang">${rupiah(t.jumlah)}</span>
        <span class="trx-panah" aria-hidden="true">›</span>
      </button>`;
  }).join("") : `<p class="adm-empty">${!transaksi.length ? "Belum ada transaksi."
      : (q || $("f-metode").value || $("f-waktu-trx").value) ? "Tidak ada transaksi yang cocok dengan filter."
      : filterTrx === "perlu" ? "Tidak ada yang perlu ditindaklanjuti." : "Tidak ada transaksi dengan status ini."}</p>`;

  $("trx-lagi").hidden = list.length <= PER_HALAMAN;
  $("trx-info").textContent = `Menampilkan ${tampil.length} dari ${list.length} transaksi`;
  $("btn-trx-lagi").hidden = tampil.length >= list.length;
}

async function muatTransaksi() {
  transaksi = await api("/api/admin/transaksi");
  renderTransaksi();
  renderBerandaDaftar();
}

$("q-trx").addEventListener("input", () => { batasTrx = PER_HALAMAN; renderTransaksi(); });
["f-metode", "f-waktu-trx"].forEach(id => $(id).addEventListener("change", () => { batasTrx = PER_HALAMAN; renderTransaksi(); }));
$("trx-chips").addEventListener("click", e => {
  const b = e.target.closest("[data-f]");
  if (!b) return;
  filterTrx = b.dataset.f;
  batasTrx = PER_HALAMAN;
  renderTransaksi();
});
$("btn-trx-lagi").addEventListener("click", () => { batasTrx += PER_HALAMAN; renderTransaksi(); });

// Dialog info umum (jejak, versi, tautan reset)
function bukaInfo(judul, sub, html) {
  $("di-judul").textContent = judul;
  $("di-sub").textContent = sub;
  $("di-isi").innerHTML = html;
  if (!$("dlg-info").open) $("dlg-info").showModal();
}
$("di-x").addEventListener("click", () => $("dlg-info").close());
$("dlg-info").addEventListener("click", e => { if (e.target === $("dlg-info")) $("dlg-info").close(); });

const LABEL_AKTIVITAS = {
  tagihan_dibuat: "Tagihan dibuat", dibayar: "Pembayaran diterima", tagihan_kedaluwarsa: "Tagihan kedaluwarsa",
  pembayaran_ganda: "Pembayaran ganda", nominal_selisih: "Nominal pembayaran tidak sesuai",
  diklaim: "Diambil validator", dijawab: "Dijawab validator", jawaban_diperbarui: "Jawaban diperbarui", dibaca: "Dibaca pembudidaya",
  refund_diajukan: "Pengguna minta refund", refund_dikembalikan: "Dana dikembalikan", refund_ditolak: "Refund ditolak",
  peringatan_batas_waktu: "Peringatan 24 jam terkirim", ganti_sandi: "Ganti kata sandi", lupa_sandi: "Minta reset kata sandi",
  reset_sandi: "Reset kata sandi", keluar_semua_perangkat: "Keluar dari semua perangkat", hapus_akun_sendiri: "Hapus akun sendiri",
  admin_hapus_akun: "Admin menghapus akun", admin_ubah_role: "Admin mengubah role", admin_tambah_akun: "Admin menambah akun",
  admin_buat_tautan_reset: "Admin membuat tautan reset", admin_pulihkan_versi: "Versi dipulihkan",
  admin_ubah_penyakit: "Data penyakit diubah", admin_tambah_penyakit: "Penyakit ditambah",
  admin_hapus_penyakit: "Penyakit dihapus", admin_ubah_konten: "Konten web diubah"
};
const labelAktivitas = j => LABEL_AKTIVITAS[j] || j.replace(/_/g, " ").replace(/^./, c => c.toUpperCase());

const LABEL_KONSUL = { menunggu_bayar: "Menunggu pembayaran", menunggu: "Menunggu jawaban ahli",
  selesai: "Sudah dijawab ahli", refund: "Pengguna minta refund", dibatalkan: "Dibatalkan" };

// Detail transaksi: info lengkap, tombol tindakan, dan riwayat (jejak)
async function bukaDetailTrx(kode) {
  const t = transaksi.find(x => x.kode === kode);
  if (!t) return;
  const bisaKembali = ["lunas", ...PERLU_REFUND].includes(t.status);
  const saran = {
    perlu_refund: "Pengguna membayar lebih dari sekali untuk konsultasi yang sama. Kembalikan dana pembayaran ini.",
    refund_diminta: "Pengguna meminta pengembalian dana karena ahli belum menjawab lebih dari 24 jam. Kembalikan dana, atau tolak jika jawaban sudah dikirim."
  }[t.status];
  const isi = `
    ${saran ? `<div class="trx-aksi"><p>${saran}</p>
      <button type="button" class="btn btn-primary btn-sm" data-aksi="kembalikan">Kembalikan dana</button>
      ${t.status === "refund_diminta" ? `<button type="button" class="btn btn-outline btn-sm" data-aksi="tolak">Tolak pengajuan</button>` : ""}</div>` : ""}
    <dl class="trx-dl">
      <dt>Status</dt><dd><span class="pay-tag ${escapeHTML(t.status)}">${LABEL_TRX[t.status] || escapeHTML(t.status)}</span></dd>
      <dt>Pengguna</dt><dd>${escapeHTML(t.nama || "Akun dihapus")}${t.email ? `<br><span class="muted">${escapeHTML(t.email)}</span>` : ""}</dd>
      <dt>Jumlah</dt><dd><strong>${rupiah(t.jumlah)}</strong></dd>
      <dt>Metode</dt><dd>${escapeHTML(t.metode || "-")}${t.gateway ? ` <span class="muted">(${escapeHTML(t.gateway)})</span>` : ""}</dd>
      <dt>Dibuat</dt><dd>${jamTgl(t.dibuat)}</dd>
      <dt>Dibayar</dt><dd>${jamTgl(t.dibayar)}</dd>
      ${t.konsultasi ? `<dt>Konsultasi</dt><dd>${LABEL_KONSUL[t.konsultasi] || escapeHTML(t.konsultasi)}</dd>` : ""}
      ${t.catatan ? `<dt>Catatan</dt><dd>${escapeHTML(t.catatan)}</dd>` : ""}
      <dt>Kode</dt><dd class="muted">${escapeHTML(t.kode)}</dd>
    </dl>
    <h3 class="trx-sub">Riwayat</h3>
    <div id="trx-jejak"><p class="muted">Memuat…</p></div>
    ${bisaKembali && !saran ? `<p class="muted" style="font-size:.85rem;margin-top:1rem">Perlu mengembalikan dana di luar pengajuan?
      <button type="button" class="link-btn danger" data-aksi="kembalikan">Tandai dana dikembalikan</button></p>` : ""}`;
  bukaInfo("Detail transaksi", `${t.nama || "Akun dihapus"} · ${rupiah(t.jumlah)}`, isi);
  $("di-isi").onclick = e => {
    const b = e.target.closest("[data-aksi]");
    if (!b) return;
    $("dlg-info").close();
    bukaRefund(kode, b.dataset.aksi);
  };
  try {
    const rows = await api(`/api/admin/transaksi/${encodeURIComponent(kode)}/jejak`);
    if (!$("trx-jejak")) return;
    $("trx-jejak").innerHTML = rows.length
      ? `<ol class="jejak">${rows.map(r => `<li><time>${jamTgl(r.waktu)}</time><span><strong>${escapeHTML(labelAktivitas(r.jenis))}</strong>
          <small>${escapeHTML([r.aktor_nama, r.detail].filter(Boolean).join(" · "))}</small></span></li>`).join("")}</ol>`
      : `<p class="muted">Belum ada catatan untuk transaksi ini.</p>`;
  } catch (err) {
    if ($("trx-jejak")) $("trx-jejak").innerHTML = `<p class="muted">${escapeHTML(err.message)}</p>`;
  }
}

$("trx-list").addEventListener("click", e => {
  const b = e.target.closest("[data-trx]");
  if (b) bukaDetailTrx(b.dataset.trx);
});

let refundAktif = null;
function bukaRefund(kode, aksi) {
  const t = transaksi.find(x => x.kode === kode);
  refundAktif = { kode, aksi };
  const kembali = aksi === "kembalikan";
  $("dr-judul").textContent = kembali ? "Tandai dana dikembalikan" : "Tolak pengajuan refund";
  $("dr-sub").textContent = `${t.kode} · ${t.nama || "Akun dihapus"} · ${rupiah(t.jumlah)}`;
  $("dr-label").textContent = kembali ? "Keterangan pengembalian *" : "Alasan penolakan (opsional)";
  $("dr-catatan").placeholder = kembali ? "Misalnya: Transfer BCA 1234567890, ref. TRX-88231, 15 Nov 2026" : "Misalnya: Jawaban sudah dikirim sebelum pengajuan refund";
  $("dr-info").textContent = kembali
    ? "Pastikan dana sudah benar-benar dikirim. Keterangan ini dikirim ke email pengguna sebagai bukti, dan konsultasi yang belum dijawab akan dibatalkan."
    : "Konsultasi kembali masuk antrian validator.";
  $("dr-simpan").textContent = kembali ? "Tandai dikembalikan" : "Tolak refund";
  $("dr-simpan").className = "btn btn-sm " + (kembali ? "btn-primary" : "btn-outline");
  $("dr-catatan").value = "";
  $("dr-msg").innerHTML = "";
  $("dlg-refund").showModal();
  $("dr-catatan").focus();
}
$("dr-batal").addEventListener("click", () => $("dlg-refund").close());
$("form-refund").addEventListener("submit", async e => {
  e.preventDefault();
  const catatan = $("dr-catatan").value.trim();
  if (refundAktif.aksi === "kembalikan" && !catatan) {
    $("dr-msg").innerHTML = `<div class="alert alert-error">Isi keterangan pengembalian.</div>`;
    return $("dr-catatan").focus();
  }
  $("dr-simpan").disabled = true;
  try {
    const r = await api(`/api/admin/transaksi/${encodeURIComponent(refundAktif.kode)}/refund`, { method: "POST", body: { aksi: refundAktif.aksi, catatan } });
    $("dlg-refund").close();
    toast("Tersimpan", r.message);
    Promise.all([muatTransaksi(), muatRingkasan(), muatScans()]).catch(() => {});
  } catch (err) {
    $("dr-msg").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
  } finally {
    $("dr-simpan").disabled = false;
  }
});

// ---------- Aktivitas ----------
let aktivitas = [];
function renderAktivitas() {
  const q = $("q-akt").value.trim().toLowerCase();
  const list = aktivitas.filter(a => !q || [a.aktor_nama, a.jenis, labelAktivitas(a.jenis), a.target, a.detail].join(" ").toLowerCase().includes(q));
  $("tb-aktivitas").innerHTML = list.length ? list.map(a => `
    <tr>
      <td class="muted" style="white-space:nowrap">${jamTgl(a.waktu)}</td>
      <td>${escapeHTML(a.aktor_nama || "Sistem")}</td>
      <td><strong>${escapeHTML(labelAktivitas(a.jenis))}</strong>${a.target ? `<div class="muted">${escapeHTML(a.target)}</div>` : ""}</td>
      <td class="muted">${escapeHTML(a.detail || "")}</td>
    </tr>`).join("") : kosong(4, aktivitas.length ? "Tidak ada aktivitas yang cocok." : "Belum ada aktivitas tercatat.");
}
async function muatAktivitas() {
  aktivitas = await api("/api/admin/aktivitas");
  renderAktivitas();
}
$("q-akt").addEventListener("input", renderAktivitas);
$("adm-tabs").addEventListener("click", e => {
  const b = e.target.closest('[data-tab="aktivitas"]');
  if (b) muatAktivitas().catch(gagal);
});

// ---------- Data penyakit ----------
let penyakit = {};
let editKey = null;   // null = tambah baru

// Editor daftar untuk isian berulang (lihat editor-daftar.js)
const EDITOR = {};
const tandaiUbah = () => (formBerubah = true);
let formBerubah = false;
[
  ["gejala", "Gejala", "Tambah gejala", "Misalnya: Bintik putih di sirip"],
  ["penyebab", "Penyebab", "Tambah penyebab", "Misalnya: Kualitas air buruk"],
  ["pencegahan", "Pencegahan", "Tambah pencegahan", "Misalnya: Karantina ikan baru"],
  ["penanganan", "Langkah", "Tambah langkah", "Misalnya: Pisahkan ikan yang sakit"]
].forEach(([f, label, tambah, placeholder]) => {
  EDITOR[f] = new DaftarEditor($("fp-" + f), { kolom: [{ label, placeholder, panjang: f === "penanganan" }], tambah, saatUbah: tandaiUbah });
});
EDITOR.jenis = new DaftarEditor($("fp-jenis"), {
  kolom: [{ label: "Nama jenis", placeholder: "Saprolegniasis" },
          { label: "Nama ilmiah", placeholder: "Saprolegnia sp." },
          { label: "Ciri-ciri", panjang: true, placeholder: "Lapisan putih seperti kapas di kulit atau sirip" }],
  tambah: "Tambah jenis penyakit", saatUbah: tandaiUbah
});

function renderPenyakit() {
  const entri = Object.entries(penyakit);
  $("c-penyakit").textContent = entri.length;
  $("tb-penyakit").innerHTML = entri.length ? entri.map(([key, p]) => `
      <tr>
        <td><strong>${escapeHTML(p.nama)}</strong><div class="muted">${escapeHTML(p.latin || "")}</div></td>
        <td>${escapeHTML(p.kategori || "-")}</td>
        <td>${p.bisaScan ? `<span class="scan-tag ya">Ya</span>` : `<span class="scan-tag tidak">Tidak</span>`}</td>
        <td class="muted">${(p.gejala || []).length} gejala · ${(p.penanganan || []).length} langkah penanganan${p.jenis ? ` · ${p.jenis.length} jenis` : ""}</td>
        <td class="adm-aksi">
          <button type="button" class="btn btn-ghost btn-sm" data-ubah="${escapeHTML(key)}">Ubah</button>
          ${p.bisaScan ? "" : `<button type="button" class="link-btn danger" data-hapus-p="${escapeHTML(key)}">Hapus</button>`}
        </td>
      </tr>`).join("") : kosong(5, "Belum ada data penyakit.");
}

async function muatPenyakit() {
  penyakit = await api("/api/penyakit");
  renderPenyakit();
}

function bukaFormPenyakit(key) {
  editKey = key;
  const p = key ? penyakit[key] : {};
  $("fp-judul").textContent = key ? `Ubah: ${p.nama}` : "Tambah penyakit";
  $("fp-sub").textContent = key && p.bisaScan
    ? "Kondisi ini dideteksi model scan. Isinya tampil di halaman hasil scan pengguna."
    : "Isi yang bertanda * wajib diisi.";
  $("fp-nama").value = p.nama || "";
  $("fp-kategori").value = p.kategori || "";
  $("fp-latin").value = p.latin || "";
  $("fp-ringkasan").value = p.ringkasan || "";
  ["gejala", "penyebab", "pencegahan", "penanganan"].forEach(f => EDITOR[f].isi((p[f] || []).map(x => [x])));
  EDITOR.jenis.isi((p.jenis || []).map(j => [j.nama, j.latin, j.ciri]));
  if (!key) EDITOR.penanganan.isi([[""]]);   // minimal satu baris untuk diisi
  $("fp-msg").innerHTML = "";
  $("fp-versi").hidden = !key;
  formBerubah = false;
  $("dlg-penyakit").showModal();
  Object.values(EDITOR).forEach(ed => ed.ukurUlang());
  $("dlg-penyakit").querySelector(".adm-dialog-body").scrollTop = 0;
  $("fp-nama").focus();
}

async function tutupFormPenyakit() {
  if (formBerubah && !(await Notif.konfirmasi({ judul: "Buang perubahan?", pesan: "Isian yang belum disimpan akan hilang.", ya: "Buang", bahaya: true }))) return;
  formBerubah = false;
  $("dlg-penyakit").close();
  editKey = null;
}

$("btn-tambah-penyakit").addEventListener("click", () => bukaFormPenyakit(null));

// Riwayat versi: kembalikan isi penyakit sebelum perubahan tertentu
$("fp-versi").addEventListener("click", async () => {
  const key = editKey;
  try {
    const rows = (await api(`/api/admin/versi/penyakit/${encodeURIComponent(key)}`)).filter(v => v.data);
    bukaInfo("Riwayat versi", `${penyakit[key].nama} · isi sebelum setiap perubahan`, rows.length
      ? rows.map(v => `<div class="versi-item"><span>${jamTgl(v.waktu)}<small class="muted" style="display:block">diubah oleh ${escapeHTML(v.oleh || "-")}</small></span>
          <button type="button" class="btn btn-ghost btn-sm" data-pulihkan="${v.id}">Pulihkan</button></div>`).join("")
      : `<p class="muted">Belum ada perubahan tersimpan untuk penyakit ini.</p>`);
    $("di-isi").onclick = async e => {
      const b = e.target.closest("[data-pulihkan]");
      if (!b) return;
      const ya = await Notif.konfirmasi({ judul: "Pulihkan versi ini?", ya: "Pulihkan",
        pesan: "Isi saat ini akan diganti dengan versi yang dipilih. Isi saat ini tetap tersimpan di riwayat versi." });
      if (!ya) return;
      try {
        await api(`/api/admin/versi/${b.dataset.pulihkan}/pulihkan`, { method: "POST" });
        $("dlg-info").close();
        formBerubah = false;
        $("dlg-penyakit").close();
        editKey = null;
        await muatPenyakit();
        toast("Versi dipulihkan", "Data penyakit kembali ke versi yang dipilih.");
      } catch (err) { gagal(err); }
    };
  } catch (err) { gagal(err); }
});
$("fp-batal").addEventListener("click", tutupFormPenyakit);
$("fp-x").addEventListener("click", tutupFormPenyakit);
$("dlg-penyakit").addEventListener("cancel", e => { e.preventDefault(); tutupFormPenyakit(); });   // tombol Esc
$("form-penyakit").addEventListener("input", tandaiUbah);

$("tb-penyakit").addEventListener("click", async e => {
  const ubah = e.target.closest("[data-ubah]");
  if (ubah) return bukaFormPenyakit(ubah.dataset.ubah);
  const hapus = e.target.closest("[data-hapus-p]");
  if (!hapus) return;
  const p = penyakit[hapus.dataset.hapusP];
  const ya = await Notif.konfirmasi({ judul: `Hapus "${p.nama}"?`, bahaya: true, ya: "Hapus",
    pesan: "Data ini hilang dari halaman Penyakit dan pilihan diagnosis validator." });
  if (!ya) return;
  try {
    await api(`/api/admin/penyakit/${encodeURIComponent(hapus.dataset.hapusP)}`, { method: "DELETE" });
    toast("Data penyakit dihapus", `${p.nama} sudah dihapus.`);
    muatPenyakit();
  } catch (err) {
    gagal(err);
  }
});

$("form-penyakit").addEventListener("submit", async e => {
  e.preventDefault();
  const daftar = f => EDITOR[f].ambil().map(b => b[0]);
  const body = {
    nama: $("fp-nama").value.trim(),
    kategori: $("fp-kategori").value.trim(),
    latin: $("fp-latin").value.trim(),
    ringkasan: $("fp-ringkasan").value.trim(),
    gejala: daftar("gejala"),
    penyebab: daftar("penyebab"),
    pencegahan: daftar("pencegahan"),
    penanganan: daftar("penanganan"),
    jenis: EDITOR.jenis.ambil().map(([nama, latin, ciri]) => ({ nama, latin, ciri })).filter(j => j.nama)
  };
  const msg = $("fp-msg");
  if (!body.nama) { msg.innerHTML = `<div class="alert alert-error">Nama penyakit wajib diisi.</div>`; $("fp-nama").focus(); return; }
  if (!body.penanganan.length) { msg.innerHTML = `<div class="alert alert-error">Isi minimal satu langkah penanganan.</div>`; return; }
  const btn = $("fp-simpan");
  btn.disabled = true;
  btn.textContent = "Menyimpan…";
  try {
    if (editKey) await api(`/api/admin/penyakit/${encodeURIComponent(editKey)}`, { method: "PUT", body });
    else await api("/api/admin/penyakit", { method: "POST", body });
    toast(editKey ? "Data penyakit diperbarui" : "Penyakit ditambahkan", `${body.nama} sudah tampil di halaman Penyakit.`);
    formBerubah = false;
    $("dlg-penyakit").close();
    editKey = null;
    muatPenyakit();
  } catch (err) {
    msg.innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Simpan";
  }
});

// ---------- Mulai ----------
async function muatSemua() {
  try {
    await Promise.all([muatRingkasan(), muatUsers(), muatScans(), muatTransaksi(), muatPenyakit(), muatAktivitas()]);
  } catch (err) {
    gagal(err);
  }
}

muatSemua();
setInterval(() => Promise.all([muatRingkasan(), muatScans(), muatTransaksi()]).catch(() => {}), 60000);
