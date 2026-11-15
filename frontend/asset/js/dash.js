// =========================================================
// Kerangka dasbor (sidebar + topbar) untuk Super admin & Ahli.
// Dipasang sebelum main.js. Halaman menandai dirinya dengan:
//   <body data-dash="admin:beranda">      (role:menu aktif)
//   <body data-dash="auto:profil">        (role diambil dari akun; pembudidaya tidak memakai dasbor)
// Isi <main> halaman dipindah ke dalam kerangka ini.
// =========================================================
const Dash = (() => {
  const ik = isi => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${isi}</svg>`;
  const IKON = {
    beranda: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    pengguna: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M21.5 20c0-2.8-1.6-4.9-4-5.7"/>',
    pemeriksaan: '<path d="M8 6l1.5-2h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/>',
    transaksi: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>',
    penyakit: '<path d="M4 5a2 2 0 0 1 2-2h12v18H6a2 2 0 0 1-2-2z"/><path d="M8 7h6M8 11h6"/>',
    aktivitas: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    konten: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    situs: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>',
    profil: '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/>',
    antrean: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    riwayat: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    keluar: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4"/>'
  };
  const MENU = {
    admin: {
      tag: "Super admin", rumah: "/admin",
      grup: [
        ["Utama", [["beranda", "Beranda", "/admin#beranda"], ["pengguna", "Pengguna", "/admin#pengguna"],
          ["pemeriksaan", "Pemeriksaan", "/admin#pemeriksaan"], ["transaksi", "Transaksi", "/admin#transaksi"]]],
        ["Data", [["penyakit", "Data penyakit", "/admin#penyakit"], ["aktivitas", "Log aktivitas", "/admin#aktivitas"]]],
        ["Situs", [["konten", "Konten web", "/konten"], ["situs", "Lihat situs", "/", true]]]
      ]
    },
    validator: {
      tag: "Ahli", rumah: "/validator",
      grup: [
        ["Utama", [["dashboard", "Dashboard", "/validator#dashboard", false, "beranda"],
          ["antrean", "Antrean pasien", "/validator#antrean"], ["riwayat", "Riwayat konsultasi", "/validator#riwayat"]]]
      ]
    }
  };
  const JUDUL = {
    beranda: "Beranda", pengguna: "Pengguna", pemeriksaan: "Pemeriksaan", transaksi: "Transaksi",
    penyakit: "Data penyakit", aktivitas: "Log aktivitas", konten: "Konten web", profil: "Profil saya",
    dashboard: "Dashboard", antrean: "Antrean pasien", riwayat: "Riwayat konsultasi"
  };

  let aktifSekarang = "";

  function pasang() {
    const tanda = document.body.dataset.dash;
    if (!tanda || typeof Auth === "undefined" || !Auth.isLoggedIn()) return false;
    let [role, aktif] = tanda.split(":");
    if (role === "auto") role = Auth.user().role;
    const m = MENU[role];
    if (!m) return false;

    document.body.classList.add("pakai-dash");
    document.body.dataset.role = "validator";   // notifikasi pembudidaya tidak dipakai di dasbor
    const navbarLama = document.querySelector("header.navbar");
    if (navbarLama) navbarLama.remove();
    const main = document.querySelector("main");
    const u = Auth.user();

    const wadah = document.createElement("div");
    wadah.className = "dash role-" + role;
    wadah.innerHTML = `
      <aside class="dash-side" id="dash-side" aria-label="Menu dasbor">
        <a href="${m.rumah}" class="dash-brand"><img src="/asset/image/icon.png" alt=""><b>Si<span>Gura</span></b><small>${m.tag}</small></a>
        <nav class="dash-nav">
          ${m.grup.map(([judul, item]) => `
            <p class="dash-grup">${judul}</p>
            ${item.map(([k, label, href, luar, ikon]) => `
              <a href="${href}" data-dash-menu="${k}" ${luar ? 'target="_blank" rel="noopener"' : ""}>
                ${ik(IKON[ikon || k] || IKON.beranda)}<span>${label}</span>${luar ? '<em aria-hidden="true">↗</em>' : ""}
                <b class="dash-badge" data-dash-badge="${k}" hidden></b>
              </a>`).join("")}`).join("")}
        </nav>
        <div class="dash-side-kaki">
          <a href="/profil" class="dash-profil-kartu">
            <span class="avatar-lingkar role-${role}"></span>
            <span class="dash-saya"><strong></strong><small>Lihat profil</small></span>
            <svg class="dash-panah" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
          </a>
          <button type="button" class="dash-keluar">${ik(IKON.keluar)}Keluar</button>
        </div>
      </aside>
      <div class="dash-latar" hidden></div>
      <div class="dash-utama">
        <header class="dash-top navbar">
          <div class="container">
            <button type="button" class="dash-burger" aria-label="Buka menu" aria-controls="dash-side" aria-expanded="false"><span class="burger"><i></i><i></i><i></i></span></button>
            <div class="dash-judul-wrap"><p class="dash-remah">${m.tag}</p><h1 class="dash-judul"></h1></div>
          </div>
        </header>
        <div class="dash-isi"></div>
      </div>`;
    document.body.prepend(wadah);
    if (main) wadah.querySelector(".dash-isi").appendChild(main);

    const nama = namaPendek(u.nama);
    wadah.querySelector(".dash-saya strong").textContent = nama;
    wadah.querySelector(".dash-side-kaki .avatar-lingkar").textContent = inisialNama(u.nama);
    wadah.querySelector(".dash-keluar").addEventListener("click", () => {
      if (typeof keluarAkun === "function") keluarAkun(); else Auth.logout();
    });

    // Sidebar di layar kecil
    const side = wadah.querySelector(".dash-side"), latar = wadah.querySelector(".dash-latar"), burger = wadah.querySelector(".dash-burger");
    const buka = b => {
      side.classList.toggle("open", b); latar.hidden = !b; burger.setAttribute("aria-expanded", b);
      burger.classList.toggle("is-open", b); document.body.classList.toggle("nav-terbuka", b);
    };
    burger.addEventListener("click", () => buka(!side.classList.contains("open")));
    latar.addEventListener("click", () => buka(false));
    side.addEventListener("click", e => { if (e.target.closest("a")) buka(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape") buka(false); });

    setAktif(aktif);
    return true;
  }

  function setAktif(k) {
    aktifSekarang = k;
    document.querySelectorAll("[data-dash-menu]").forEach(a => {
      const ya = a.dataset.dashMenu === k;
      a.classList.toggle("aktif", ya);
      if (ya) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    const j = document.querySelector(".dash-judul");
    if (j) j.textContent = JUDUL[k] || "";
  }

  function badge(k, n) {
    const b = document.querySelector(`[data-dash-badge="${k}"]`);
    if (!b) return;
    b.hidden = !n;
    b.textContent = n > 99 ? "99+" : n;
  }

  const aktif = pasang();
  return { aktif, setAktif, badge, get menu() { return aktifSekarang; } };
})();
