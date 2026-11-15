// =========================================================
// Script umum untuk semua halaman
// =========================================================

// ---------- Menu navbar di layar kecil (laci dari kanan) ----------
// Hiasan laci menu HP: ikon, logo, panduan, kartu akun. Dipanggil lagi oleh halaman
// yang membangun ulang menunya (mis. profil.js). Aman dipanggil berkali-kali.
function hiasLaci() {
  const links = document.querySelector(".nav-links");
  if (!links) return;
  links.querySelectorAll(".nav-laci-kepala, .nav-laci-akun, .nav-laci-panduan, .nav-laci-keluar-wrap").forEach(el => el.remove());
  // Ikon kecil di tiap menu (tampil di laci HP)
  links.querySelectorAll("a:not(.btn)").forEach(a => {
    if (a.querySelector(".nav-ikon")) return;
    const isi = IKON_NAV[a.getAttribute("href")];
    if (isi) a.insertAdjacentHTML("afterbegin",
      `<svg class="nav-ikon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${isi}</svg>`);
  });
  // Kepala laci (logo) + kartu akun di bagian bawah (seperti sidebar dasbor)
  links.insertAdjacentHTML("afterbegin",
    `<li class="nav-laci-kepala"><img src="/asset/image/icon.png" alt=""><b>Si<span>Gura</span></b></li>`);
  if (typeof Auth !== "undefined" && Auth.isLoggedIn() && !links.querySelector(".nav-laci-akun")) {
    const u = Auth.user();
    const li = document.createElement("li");
    li.className = "nav-laci-akun";
    li.innerHTML = `
      <a href="/profil" class="nav-laci-saya">
        <span class="avatar-lingkar role-${u.role}"></span>
        <span><strong></strong><small>Lihat profil</small></span>
        <svg class="nav-laci-panah" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
      </a>`;
    // Tombol Keluar berdiri sendiri (terpisah dari kartu profil)
    const liKeluar = document.createElement("li");
    liKeluar.className = "nav-laci-keluar-wrap";
    liKeluar.innerHTML = `<button type="button" class="nav-laci-keluar">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/></svg>
        Keluar
      </button>`;
    li.querySelector(".avatar-lingkar").textContent = inisial(u.nama);
    li.querySelector("strong").textContent = namaPendek(u.nama);
    liKeluar.querySelector(".nav-laci-keluar").addEventListener("click", () => keluarAkun());
    // Panduan penggunaan (sebelumnya hanya ada di menu avatar, yang di HP disembunyikan)
    if (u.role === "pembudidaya") {
      const pd = document.createElement("li");
      pd.className = "nav-laci-panduan";
      pd.innerHTML = `<button type="button"><svg class="nav-ikon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.01"/></svg>Panduan penggunaan</button>`;
      pd.querySelector("button").addEventListener("click", () => {
        links.classList.remove("open"); document.body.classList.remove("nav-terbuka");
        document.querySelector(".nav-latar")?.classList.remove("show");
        if (typeof Panduan !== "undefined" && Panduan.ada()) Panduan.mulai();
        else location.href = "/?panduan=1";
      });
      links.appendChild(pd);
    }
    links.appendChild(li);
    links.appendChild(liKeluar);
  }

}


const toggle = document.querySelector(".nav-toggle");
const links = document.querySelector(".nav-links");

const IKON_NAV = {
  "/": '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  "/scan": '<path d="M8 6l1.5-2h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/>',
  "/penyakit": '<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h6M8 11h6"/>',
  "/riwayat": '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  "/tentang": '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>'
};

if (toggle && links && !toggle.closest(".dash")) {
  toggle.innerHTML = '<span class="burger" aria-hidden="true"><i></i><i></i><i></i></span>';
  links.id = links.id || "nav-links";
  toggle.setAttribute("aria-controls", links.id);

  hiasLaci();

  const latar = document.createElement("div");
  latar.className = "nav-latar";
  document.body.appendChild(latar);

  const aturMenu = buka => {
    links.classList.toggle("open", buka);
    toggle.classList.toggle("is-open", buka);
    toggle.setAttribute("aria-expanded", buka);
    toggle.setAttribute("aria-label", buka ? "Tutup menu" : "Buka menu");
    latar.classList.toggle("show", buka);
    document.body.classList.toggle("nav-terbuka", buka);
  };
  toggle.addEventListener("click", () => aturMenu(!links.classList.contains("open")));
  latar.addEventListener("click", () => aturMenu(false));
  links.addEventListener("click", e => { if (e.target.closest("a")) aturMenu(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && links.classList.contains("open")) { aturMenu(false); toggle.focus(); } });
  matchMedia("(min-width: 881px)").addEventListener("change", e => { if (e.matches) aturMenu(false); });
}

// Bayangan navbar saat halaman digulir
const navbar = document.querySelector(".navbar");
if (navbar) {
  const cekGulir = () => navbar.classList.toggle("tergulir", scrollY > 8);
  addEventListener("scroll", cekGulir, { passive: true });
  cekGulir();
}

// ---------- Slider demo di beranda ----------
const track = document.getElementById("slider-track");

if (track) {
  const slides = track.querySelectorAll("img");
  const chip = document.getElementById("demo-chip");
  const dot = document.getElementById("demo-dot");
  const label = document.getElementById("demo-label");
  const conf = document.getElementById("demo-conf");
  const bar = document.getElementById("demo-bar");       // opsional
  const dotsWrap = document.getElementById("slider-dots"); // opsional
  let current = 0;
  let timer = null;

  // Buat tombol indikator sesuai jumlah foto
  const dots = [];
  if (dotsWrap) {
    slides.forEach((img, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", `Contoh ${i + 1}: ${img.dataset.label}`);
      b.addEventListener("click", () => { show(i); restart(); });
      dotsWrap.appendChild(b);
      dots.push(b);
    });
  }

  function show(n) {
    current = (n + slides.length) % slides.length;
    track.style.transform = `translateX(-${current * 100}%)`;

    const s = slides[current].dataset;
    const sakit = s.status === "sakit";
    chip.classList.toggle("sick", sakit);
    dot.textContent = sakit ? "!" : "✓";
    label.textContent = s.label;
    conf.textContent = `Keyakinan model ${s.conf}%`;
    if (bar) bar.style.width = s.conf + "%";
    dots.forEach((d, i) => d.setAttribute("aria-current", i === current));
  }

  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function restart() {
    if (reduce) return;
    clearInterval(timer);
    timer = setInterval(() => show(current + 1), 4000);
  }

  show(0);
  restart();
}

// =========================================================
// Notifikasi (toast) + dialog konfirmasi
//   Notif.sukses("Judul", "pesan")   Notif.info / Notif.peringatan / Notif.error
//   Notif.nanti({...})               tampil di halaman berikutnya (setelah pindah halaman)
//   await Notif.konfirmasi({ judul, pesan, ya: "Hapus", bahaya: true })  -> true / false
// =========================================================
const Notif = (() => {
  const IKON = {
    sukses: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    info: '<circle cx="12" cy="12" r="0.6"/><path d="M12 11v6M12 7.5v.01"/>',
    peringatan: '<path d="M12 8v5M12 16.5v.01"/><path d="M10.3 3.9L2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    error: '<path d="M7 7l10 10M17 7L7 17"/>'
  };
  const KUNCI = "sigurame:notif";
  let wadah = null;

  function ambilWadah() {
    if (!wadah) {
      wadah = document.createElement("div");
      wadah.className = "notif-stack";
      wadah.setAttribute("aria-live", "polite");
      document.body.appendChild(wadah);
    }
    return wadah;
  }

  function svg(isi, cls) {
    return `<svg class="${cls}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${isi}</svg>`;
  }

  // opsi: { jenis, judul, pesan, durasi (ms, 0 = tidak hilang sendiri), aksi: { teks, href } , id }
  const terakhir = {};   // judul -> waktu tampil, untuk mencegah notifikasi kembar
  function tampil(opsi) {
    const o = Object.assign({ jenis: "info", durasi: 4500 }, opsi);
    if (window.sesiBerakhir) return { tutup() {} };   // sedang pindah ke halaman login
    const kunciKembar = o.jenis + "|" + o.judul;
    if (!o.id && Date.now() - (terakhir[kunciKembar] || 0) < 4000) return { tutup() {} };
    terakhir[kunciKembar] = Date.now();
    if (o.jenis === "error" && opsi.durasi === undefined) o.durasi = 7000;
    const box = ambilWadah();
    if (o.id) { const lama = box.querySelector(`[data-id="${o.id}"]`); if (lama) lama.remove(); }

    const el = document.createElement("div");
    el.className = "notif notif-" + o.jenis;
    el.setAttribute("role", o.jenis === "error" ? "alert" : "status");
    if (o.id) el.dataset.id = o.id;
    el.innerHTML = `
      <span class="notif-ikon">${svg(IKON[o.jenis] || IKON.info, "")}</span>
      <div class="notif-isi"><strong></strong><p></p></div>
      <button type="button" class="notif-tutup" aria-label="Tutup notifikasi">${svg('<path d="M7 7l10 10M17 7L7 17"/>', "")}</button>
      ${o.durasi ? `<span class="notif-waktu" style="animation-duration:${o.durasi}ms"></span>` : ""}`;
    el.querySelector("strong").textContent = o.judul || "";
    const p = el.querySelector("p");
    if (o.pesan) p.textContent = o.pesan; else p.remove();
    if (o.aksi) {
      const a = document.createElement("a");
      a.className = "notif-aksi";
      a.href = o.aksi.href;
      a.textContent = o.aksi.teks;
      el.querySelector(".notif-isi").appendChild(a);
    }

    let sisa = o.durasi, mulai = Date.now(), timer = null;
    const tutup = () => {
      clearTimeout(timer);
      el.classList.add("keluar");
      setTimeout(() => el.remove(), 220);
      if (o.saatTutup) o.saatTutup();
    };
    const jalan = () => { if (sisa > 0) { mulai = Date.now(); timer = setTimeout(tutup, sisa); } };
    // Berhenti sebentar saat kursor di atas notifikasi
    el.addEventListener("mouseenter", () => { clearTimeout(timer); sisa -= Date.now() - mulai; el.classList.add("jeda"); });
    el.addEventListener("mouseleave", () => { el.classList.remove("jeda"); jalan(); });
    el.querySelector(".notif-tutup").addEventListener("click", tutup);
    // Geser ke samping untuk menutup (layar sentuh)
    let x0 = null;
    el.addEventListener("pointerdown", e => { if (e.pointerType !== "mouse" && !e.target.closest("a, button")) { x0 = e.clientX; el.classList.add("digeser"); } });
    el.addEventListener("pointermove", e => { if (x0 !== null) { const dx = e.clientX - x0; el.style.transform = `translateX(${dx}px)`; el.style.opacity = String(1 - Math.min(1, Math.abs(dx) / 220)); } });
    const lepas = e => {
      if (x0 === null) return;
      const dx = e.clientX - x0; x0 = null; el.classList.remove("digeser");
      if (Math.abs(dx) > 90) tutup(); else { el.style.transform = ""; el.style.opacity = ""; }
    };
    el.addEventListener("pointerup", lepas);
    el.addEventListener("pointercancel", lepas);

    box.appendChild(el);
    while (box.children.length > 4) box.firstElementChild.remove();
    jalan();
    return { tutup };
  }

  const pintasan = jenis => (judul, pesan, lain) => tampil(Object.assign({ jenis, judul, pesan }, lain));

  // Simpan notifikasi untuk ditampilkan setelah pindah halaman (misalnya setelah login)
  function nanti(opsi) {
    try {
      const daftar = JSON.parse(sessionStorage.getItem(KUNCI) || "[]");
      if (daftar.some(d => d.judul === opsi.judul)) return;   // sudah antre (misalnya beberapa request 401 sekaligus)
      daftar.push(opsi);
      sessionStorage.setItem(KUNCI, JSON.stringify(daftar.slice(-3)));
    } catch {}
  }

  function tampilkanTertunda() {
    let daftar = [];
    try {
      daftar = JSON.parse(sessionStorage.getItem(KUNCI) || "[]");
      sessionStorage.removeItem(KUNCI);
    } catch {}
    daftar.forEach((o, i) => setTimeout(() => tampil(o), 150 + i * 200));
  }

  // Dialog konfirmasi pengganti confirm() bawaan browser
  function konfirmasi(opsi) {
    const o = Object.assign({ judul: "Yakin?", pesan: "", ya: "Ya, lanjutkan", tidak: "Batal", bahaya: false }, opsi);
    return new Promise(selesai => {
      const d = document.createElement("dialog");
      d.className = "konfirm";
      d.innerHTML = `
        <form method="dialog">
          <span class="konfirm-ikon ${o.bahaya ? "bahaya" : ""}">${svg(o.bahaya ? IKON.peringatan : IKON.info, "")}</span>
          <h2></h2>
          <p></p>
          <div class="konfirm-aksi">
            <button type="submit" value="tidak" class="btn btn-ghost">${""}</button>
            <button type="submit" value="ya" class="btn ${o.bahaya ? "btn-bahaya" : "btn-primary"}"></button>
          </div>
        </form>`;
      d.querySelector("h2").textContent = o.judul;
      const p = d.querySelector("p");
      if (o.pesan) p.textContent = o.pesan; else p.remove();
      const [btnTidak, btnYa] = d.querySelectorAll("button");
      btnTidak.textContent = o.tidak;
      btnYa.textContent = o.ya;
      d.addEventListener("click", e => { if (e.target === d) d.close("tidak"); });   // klik di luar kotak
      d.addEventListener("close", () => { selesai(d.returnValue === "ya"); d.remove(); });
      document.body.appendChild(d);
      d.showModal();
      (o.bahaya ? btnTidak : btnYa).focus();
    });
  }

  return {
    tampil, nanti, konfirmasi, tampilkanTertunda,
    sukses: pintasan("sukses"), info: pintasan("info"),
    peringatan: pintasan("peringatan"), error: pintasan("error")
  };
})();

// ---------- Navbar: ikon profil (menu akun) ----------
const NAMA_ROLE_UI = { pembudidaya: "Pembudidaya", validator: "Validator", admin: "Super admin" };

function inisial(nama) {
  if (typeof inisialNama === "function") return inisialNama(nama);
  const bersih = String(nama || "?").split(",")[0].replace(/^(Pak|Bu|Mas|Mbak|Kak)\s+/i, "").trim();
  const kata = bersih.split(/\s+/).filter(Boolean);
  return ((kata[0] || "?")[0] + (kata.length > 1 ? kata[kata.length - 1][0] : "")).toUpperCase();
}

function keluarAkun() {
  Notif.konfirmasi({ judul: "Keluar dari akun?", pesan: "Anda perlu masuk kembali untuk mengakses riwayat dan jawaban ahli.", ya: "Keluar" })
    .then(ya => { if (ya) Auth.logout(); });
}

function pasangMenuAkun() {
  if (typeof Auth === "undefined") return;
  const nav = document.querySelector(".navbar .container");
  if (!nav) return;
  const lama = nav.querySelector(".nav-akun");
  if (lama) lama.remove();

  // Tombol "Masuk" di navbar publik: tampil hanya kalau belum login
  const masuk = nav.querySelector('.nav-links a[href="/masuk"]');
  if (!Auth.isLoggedIn()) { if (masuk) masuk.parentElement.hidden = false; return; }
  if (masuk) masuk.parentElement.hidden = true;

  const u = Auth.user();
  const halaman = namaHalaman();
  const link = [];   // menu akun cukup: Profil saya, (Panduan), Keluar
  const ikonProfil = '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/>';
  const ikonLain = '<path d="M9 6l6 6-6 6"/>';
  const ikonBantuan = '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17v.01"/>';
  const ikonKeluar = '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>';
  const ikon = isi => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${isi}</svg>`;

  const wrap = document.createElement("div");
  wrap.className = "nav-akun";
  wrap.innerHTML = `
    <button type="button" class="avatar-btn" aria-haspopup="menu" aria-expanded="false">
      <span class="avatar-lingkar role-${u.role}"></span>
    </button>
    <div class="akun-menu" role="menu" hidden>
      <div class="akun-head">
        <span class="avatar-lingkar besar role-${u.role}"></span>
        <div><strong></strong><small></small><span class="akun-role"></span></div>
      </div>
      <a role="menuitem" href="/profil" class="${halaman === "profil.html" ? "aktif" : ""}">${ikon(ikonProfil)}Profil saya</a>
      ${link.map(([href, teks]) => `<a role="menuitem" href="${href}" class="${halaman === href ? "aktif" : ""}">${ikon(ikonLain)}${teks}</a>`).join("")}
      ${u.role === "pembudidaya" ? `<button type="button" role="menuitem" class="akun-panduan">${ikon(ikonBantuan)}Panduan penggunaan</button>` : ""}
      <button type="button" role="menuitem" class="akun-keluar">${ikon(ikonKeluar)}Keluar</button>
    </div>`;
  const btn = wrap.querySelector(".avatar-btn");
  const menu = wrap.querySelector(".akun-menu");
  wrap.querySelectorAll(".avatar-lingkar").forEach(el => (el.textContent = inisial(u.nama)));
  wrap.querySelector(".akun-head strong").textContent = namaPendek(u.nama);
  wrap.querySelector(".akun-head small").textContent = u.email;
  wrap.querySelector(".akun-role").textContent = NAMA_ROLE_UI[u.role] || u.role;
  btn.setAttribute("aria-label", "Menu akun " + u.nama);
  btn.title = u.nama;

  const buka = (b, lewatKeyboard) => {
    menu.hidden = !b;
    btn.setAttribute("aria-expanded", b);
    if (b && lewatKeyboard) menu.querySelector("a, button").focus();
  };
  // e.detail === 0 artinya dibuka dengan keyboard (Enter/Spasi): fokus langsung ke item pertama
  btn.addEventListener("click", e => { e.stopPropagation(); buka(menu.hidden, e.detail === 0); });
  document.addEventListener("click", e => { if (!wrap.contains(e.target)) buka(false); });
  wrap.addEventListener("keydown", e => {
    if (e.key === "Escape") { buka(false); btn.focus(); }
    if (["ArrowDown", "ArrowUp"].includes(e.key) && !menu.hidden) {
      e.preventDefault();
      const item = [...menu.querySelectorAll("[role=menuitem]")];
      const i = item.indexOf(document.activeElement);
      item[(i + (e.key === "ArrowDown" ? 1 : -1) + item.length) % item.length].focus();
    }
  });
  wrap.querySelector(".akun-keluar").addEventListener("click", () => { buka(false); keluarAkun(); });
  const btnPanduan = wrap.querySelector(".akun-panduan");
  if (btnPanduan) btnPanduan.addEventListener("click", () => {
    buka(false);
    // Halaman ini punya tur? Jalankan. Kalau tidak, buka tur Beranda.
    if (typeof Panduan !== "undefined" && Panduan.ada()) Panduan.mulai();
    else location.href = (u.role === "validator" ? "/validator" : "/") + "?panduan=1";
  });

  nav.appendChild(wrap);
}

pasangMenuAkun();
Notif.tampilkanTertunda();

// ---------- Notifikasi balasan validator (sisi pengguna) ----------
// Badge angka di menu Riwayat + toast di pojok layar.
// Dicek ke backend saat halaman dibuka dan tiap 30 detik.

// Jumlah yang perlu dibuka pengguna: jawaban ahli baru + pertanyaan ahli yang belum dibalas
async function countBalasanBaru() {
  if (typeof api === "undefined" || !Auth.isLoggedIn() || Auth.user().role !== "pembudidaya") return { n: 0, info: 0 };
  try {
    const d = await api("/api/notifikasi");
    return { n: (d.balasan_baru || 0) + (d.info_diminta || 0), info: d.info_diminta || 0 };
  } catch {
    return { n: 0, info: 0 };
  }
}

async function refreshNotif() {
  if (document.body.dataset.role === "validator") return;
  const { n, info } = await countBalasanBaru();

  // Badge di menu Riwayat
  const link = document.querySelector('.nav-links a[href="/riwayat"]');
  if (link) {
    let badge = link.querySelector(".nav-badge");
    if (n > 0) {
      if (!badge) {
        badge = document.createElement("span");
        badge.className = "nav-badge";
        link.appendChild(badge);
      }
      badge.textContent = n;
      badge.title = `${n} kabar baru dari ahli`;
    } else if (badge) {
      badge.remove();
    }
  }

  // Notifikasi (tidak ditampilkan di halaman Riwayat & Hasil karena info sudah terlihat di sana)
  const page = namaHalaman();
  const skip = ["riwayat.html", "hasil.html"].includes(page);
  const ditutup = Number(sessionStorage.getItem("sigurame:toast-tutup") || 0);
  if (n > 0 && !skip && n !== ditutup && n !== refreshNotif.terakhir) {
    refreshNotif.terakhir = n;
    Notif.tampil({
      id: "balasan", jenis: "info", durasi: 0,
      judul: info ? "Ahli membutuhkan info tambahan" : "Jawaban ahli tersedia",
      pesan: info ? "Balas pertanyaan ahli agar hasil pemeriksaan bisa segera dikirim."
        : `${n} pertanyaan Anda sudah dijawab ahli.`,
      aksi: { teks: info ? "Balas sekarang" : "Lihat jawaban", href: "/riwayat" },
      saatTutup: () => sessionStorage.setItem("sigurame:toast-tutup", n)
    });
  }
}

refreshNotif();
setInterval(refreshNotif, 30000);

// ---------- Foto ----------
// Perkecil foto sebelum diunggah (sinyal lemah di kolam): sisi terpanjang maks 1280 px, JPEG 85%.
// Model hanya memakai 224 px, jadi kualitas deteksi tidak berkurang.
async function kompres(file) {
  try {
    const bmp = await createImageBitmap(file);
    const skala = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    if (skala === 1 && file.size < 1.5 * 1024 * 1024) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * skala);
    c.height = Math.round(bmp.height * skala);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], "foto.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;   // browser lama: kirim apa adanya
  }
}

