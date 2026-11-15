// =========================================================
// Panduan interaktif untuk pengguna (pembudidaya)
//   - Kartu sambutan saat pertama kali masuk
//   - Tur sorotan per halaman (Beranda, Scan, Hasil, Riwayat), otomatis sekali saja
//   - Bisa diulang lewat tombol "?" di pojok kanan bawah atau menu profil
// Dipasang setelah main.js di halaman pengguna dan halaman validator.
// =========================================================
const Panduan = (() => {
  const halaman = namaHalaman();
  const user = typeof Auth !== "undefined" ? Auth.user() : null;
  const kunci = `sigurame:panduan:${user ? user.id : "tamu"}:${halaman}`;

  const IKON = {
    halo: '<path d="M7 11v-1a5 5 0 0 1 10 0v1"/><path d="M5 11h14v3a7 7 0 0 1-14 0z"/><path d="M12 18v3"/>',
    kamera: '<path d="M8 6l1.5-2h5L16 6h3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="3.5"/>',
    buku: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5M9 7h6"/>',
    jam: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    orang: '<circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
    cek: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
    grafik: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 8 8h-8z"/>',
    filter: '<path d="M4 5h16l-6 8v5l-4 2v-7z"/>',
    lampu: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
    tab: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 9h18M8 5v4"/>',
    daftar: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
    cari: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    foto: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="M21 16l-5-5-8 8"/>',
    pena: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    kirim: '<path d="M4 12l16-8-6 16-3-7z"/>'
  };

  // Siapa yang mendapat tur di halaman mana
  const ROLE_HALAMAN = {
    "index.html": "pembudidaya", "scan.html": "pembudidaya", "hasil.html": "pembudidaya",
    "riwayat.html": "pembudidaya", "validator.html": "validator"
  };
  const SAMBUTAN = {
    pembudidaya: {
      teks: "SiGura membantu Anda mengenali penyakit gurame melalui foto. Berikut cara menggunakannya:",
      alur: [["kamera", "Foto ikannya", "Dari samping, di tempat terang"],
             ["grafik", "Lihat hasilnya", "Sehat, jamur, atau parasit"],
             ["chat", "Tanya ahli", "Kalau perlu kepastian"]]
    },
    validator: {
      teks: "Pembudidaya mengirimkan foto gurame dan membayar layanan untuk mendapatkan jawaban dari ahli. Tugas Anda:",
      alur: [["daftar", "Pilih konsultasi", "Dari antrian, mulai yang mendesak"],
             ["foto", "Periksa foto & catatan", "Bandingkan dengan hasil model"],
             ["kirim", "Kirim jawaban", "Benar/koreksi, keparahan, saran"]]
    }
  };
  // Buka konsultasi pertama supaya form jawaban terlihat saat tur
  const bukaContoh = () => {
    if (typeof aturTampilan === "function" && location.hash !== "#antrean") { history.replaceState(null, "", "#antrean"); aturTampilan(); }
    if (typeof bukaDetail !== "function" || typeof data === "undefined" || dipilih) return;
    const r = data.find(x => x.konsultasi.status === "menunggu") || data[0];
    if (r) bukaDetail(r.id);
  };

  // ---------- Isi tur per halaman ----------
  // el: elemen yang disorot (kosong = kartu di tengah). cadangan: dipakai kalau el tidak terlihat (misalnya di HP).
  const TUR = {
    "index.html": [
      { sambutan: true },
      { el: ".home-hero .hero-actions .btn-primary", ikon: "kamera", judul: "Mulai dengan scan foto",
        teks: "Foto gurame dari samping atau unggah dari galeri. Dalam hitungan detik, Anda akan mengetahui apakah ikan sehat, terinfeksi jamur, atau terserang parasit." },
      { el: ".home-hero .hero-actions .btn-light", ikon: "buku", judul: "Kenali penyakit gurame",
        teks: "Buka ensiklopedia untuk melihat gejala, penyebab, dan cara penanganan setiap penyakit, dilengkapi fitur pencocok gejala." },
      { el: '.nav-links a[href="/riwayat"]', cadangan: ".nav-toggle", ikon: "jam", judul: "Seluruh hasil tersimpan di Riwayat",
        teks: "Hasil scan dan jawaban ahli tersimpan secara otomatis. Angka merah pada menu Riwayat menandakan adanya jawaban baru.",
        tekscadangan: "Buka menu ☰, lalu pilih Riwayat. Seluruh hasil scan dan jawaban ahli tersimpan di sana." },
      { el: ".home-konsul", ikon: "chat", judul: "Tanya ahli", posisi: "atas",
        teks: "Ragu dengan hasil scan? Pilih Tanya ahli di halaman hasil. Ahli kesehatan ikan memeriksa foto Anda dan menjawab maksimal 24 jam (berbayar)." },
      { el: ".nav-akun .avatar-btn", ikon: "orang", judul: "Profil dan panduan",
        teks: "Ubah nama, lokasi kolam, dan kata sandi di sini. Panduan ini juga dapat dibuka kembali kapan saja melalui menu ini." }
    ],
    "scan.html": [
      { el: ".mode-switch", ikon: "kamera", judul: "Pilih cara pengambilan foto",
        teks: "Unggah foto dari galeri atau gunakan kamera secara langsung. Di ponsel, mode Kamera akan membuka kamera belakang." },
      { el: "#stage", ikon: "lampu", judul: "Letakkan foto di sini",
        teks: "Klik kotak ini, seret foto ke sini, atau tempel dengan Ctrl/Cmd + V. Gunakan satu foto untuk satu ikan." },
      { el: ".scan-aside", cadangan: "#stage", ikon: "cek", judul: "Agar hasil akurat",
        teks: "Ambil foto di tempat terang dengan ikan menyamping dan utuh dari kepala hingga ekor. Kualitas foto diperiksa otomatis sebelum scan." },
      { el: "#scan-steps", ikon: "grafik", judul: "Tiga langkah mudah",
        teks: "Pilih foto, klik Mulai scan, lalu hasil akan langsung ditampilkan beserta rekomendasi penanganan." }
    ],
    "hasil.html": [
      { el: "#status .result-hero-text", cadangan: "#status", ikon: "grafik", judul: "Hasil scan Anda",
        teks: "Kondisi ikan menurut model beserta penjelasan singkat. Hasil ini merupakan deteksi awal, bukan diagnosis pasti." },
      { el: "#gauge", ikon: "grafik", judul: "Tingkat keyakinan model",
        teks: "\"Yakin\" berarti model cukup pasti. Jika tertulis \"Ragu-ragu\", ambil foto ulang yang lebih jelas atau pilih Tanya ahli." },
      { el: "#result-tabs", ikon: "tab", judul: "Detail hasil",
        teks: "Langkah penanganan ada di tab pertama. Tab lain berisi gejala yang umum muncul, kemungkinan jenis penyakit, dan informasi lainnya." },
      { el: "#penanganan", sebelum: () => typeof bukaTab === "function" && bukaTab("penanganan"), ikon: "cek",
        judul: "Tandai langkah yang sudah dilakukan",
        teks: "Daftar periksa ini membantu Anda memantau penanganan. Tanda centang tersimpan di akun Anda." },
      { el: "#konsul", ikon: "chat", judul: "Tanya ahli",
        teks: "Jelaskan kondisi kolam, lalu bayar. Ahli menjawab maksimal 24 jam, dan jawabannya muncul di bagian paling atas halaman ini." }
    ],
    "riwayat.html": [
      { el: "#hist-stats", ikon: "grafik", judul: "Ringkasan kolam Anda",
        teks: "Jumlah scan, ikan sehat, ikan yang terindikasi penyakit, dan pertanyaan yang masih menunggu jawaban ahli." },
      { el: "#filter", ikon: "filter", judul: "Filter riwayat",
        teks: "Tampilkan hasil yang sehat, terindikasi penyakit, memiliki konsultasi, atau jawaban baru dari ahli." },
      { el: ".h-item", ikon: "jam", judul: "Buka hasil sebelumnya",
        teks: "Klik Lihat untuk membuka hasil lengkap. Ikon tempat sampah menghapus riwayat (masih dapat dibatalkan dalam beberapa detik)." }
    ]
  };

  const keAntrean = () => {
    if (location.hash !== "#antrean") history.replaceState(null, "", "#antrean");
    if (typeof aturTampilan === "function") aturTampilan();
  };
  TUR["validator.html"] = [
    { sambutan: true },
    { el: "#val-stats", ikon: "grafik", judul: "Ringkasan pekerjaan",
      teks: "Jumlah pasien yang perlu dijawab, yang mendesak, dan yang sudah Anda jawab. Di bawahnya ada daftar pasien yang paling perlu segera ditangani." },
    { el: ".val-queue", sebelum: keAntrean, ikon: "daftar", judul: "Antrean pasien",
      teks: "Konsultasi yang sudah dibayar muncul di sini; yang mendesak (garis merah) di paling atas. Label \"Ditangani …\" berarti sedang dikerjakan validator lain. Tab Dikerjakan berisi pasien yang sedang Anda tangani." },
    { el: ".val-search", sebelum: keAntrean, ikon: "cari", judul: "Pencarian",
      teks: "Cari berdasarkan nama pembudidaya, lokasi kolam, atau isi catatan." },
    { el: ".vd-grid", sebelum: bukaContoh, ikon: "foto", judul: "Periksa foto dan catatan",
      teks: "Klik foto untuk memperbesar. Perhatikan juga hasil model dan catatan kondisi kolam dari pembudidaya." },
    { el: "#step-benar", sebelum: bukaContoh, ikon: "cek", judul: "1. Apakah hasil model benar?",
      teks: "Klik \"Ya, sudah benar\" jika setuju, atau \"Bukan, saya koreksi\" lalu pilih diagnosis yang benar. Saat Anda mulai mengisi, konsultasi ini otomatis menjadi tugas Anda agar tidak dijawab validator lain." },
    { el: "#keparahan-field", sebelum: bukaContoh, ikon: "grafik", judul: "2. Seberapa parah?",
      teks: "Pilih Ringan, Sedang, atau Berat. Bagian ini tidak ditampilkan jika ikan sehat." },
    { el: "#step-saran", sebelum: bukaContoh, ikon: "pena", judul: "3. Saran penanganan",
      teks: "Saran standar terisi otomatis setelah diagnosis dipilih. Sesuaikan dengan kondisi pada catatan pembudidaya." },
    { el: ".vd-kirim", sebelum: bukaContoh, ikon: "kirim", judul: "Kirim jawaban",
      teks: "Jawaban Anda dikirim kepada pembudidaya melalui email dan menu Riwayat, lalu konsultasi berikutnya terbuka secara otomatis." }
  ];

  const roleTur = ROLE_HALAMAN[halaman];
  const langkahHalaman = TUR[halaman];
  let langkah = [], i = 0, layer = null, sorot = null, kartu = null, aktif = false;

  const svg = (d, ukuran = 22) => `<svg viewBox="0 0 24 24" width="${ukuran}" height="${ukuran}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const terlihat = el => { if (!el) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const cari = sel => sel ? [...document.querySelectorAll(sel)].find(terlihat) || null : null;

  function bangun() {
    layer = document.createElement("div");
    layer.className = "pd-layer";
    layer.innerHTML = `<div class="pd-sorot"></div><div class="pd-kartu" role="dialog" aria-modal="true" aria-labelledby="pd-judul"></div>`;
    sorot = layer.querySelector(".pd-sorot");
    kartu = layer.querySelector(".pd-kartu");
    document.body.appendChild(layer);
    layer.addEventListener("click", e => {
      const b = e.target.closest("[data-pd]");
      if (!b) return;
      if (b.dataset.pd === "lanjut") ke(i + 1);
      if (b.dataset.pd === "kembali") ke(i - 1);
      if (b.dataset.pd === "tutup") selesai();
    });
  }

  function titik() {
    const n = langkah.filter(l => !l.sambutan).length;
    const ke_ = langkah.slice(0, i + 1).filter(l => !l.sambutan).length;
    return `<div class="pd-titik" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<span class="${k < ke_ ? "isi" : ""}"></span>`).join("")}</div>
            <span class="pd-hitung">${ke_} dari ${n}</span>`;
  }

  function isiKartu(l, target) {
    const akhir = i === langkah.length - 1;
    if (l.sambutan) {
      const nama = user ? String(user.nama).split(",")[0] : "";
      kartu.className = "pd-kartu pd-sambutan";
      kartu.innerHTML = `
        <div class="pd-sambutan-atas">
          <img src="/asset/image/icon.png" alt="">
          <h2 id="pd-judul">Selamat datang<span class="pd-nama"></span>!</h2>
          <p>${SAMBUTAN[roleTur].teks}</p>
        </div>
        <ol class="pd-alur">
          ${SAMBUTAN[roleTur].alur.map(([ik, j, t]) => `<li><span class="pd-alur-ikon">${svg(IKON[ik])}</span><strong>${j}</strong><small>${t}</small></li>`).join("")}
        </ol>
        <div class="pd-aksi pd-aksi-tengah">
          <button type="button" class="btn btn-ghost" data-pd="tutup">Lewati</button>
          <button type="button" class="btn btn-primary" data-pd="lanjut">Mulai tur singkat →</button>
        </div>`;
      kartu.querySelector(".pd-nama").textContent = nama ? ", " + nama : "";
      return;
    }
    kartu.className = "pd-kartu" + (target ? "" : " pd-tengah");
    kartu.innerHTML = `
      <div class="pd-atas">${titik()}<button type="button" class="pd-x" data-pd="tutup" aria-label="Tutup panduan">${svg('<path d="M7 7l10 10M17 7L7 17"/>', 18)}</button></div>
      <div class="pd-isi">
        <span class="pd-ikon">${svg(IKON[l.ikon] || IKON.lampu)}</span>
        <div><h3 id="pd-judul"></h3><p></p></div>
      </div>
      <div class="pd-aksi">
        <button type="button" class="pd-lewati" data-pd="tutup">${akhir ? "" : "Lewati tur"}</button>
        ${i > 0 && !langkah[i - 1].sambutan ? `<button type="button" class="btn btn-ghost btn-sm" data-pd="kembali">Kembali</button>` : ""}
        <button type="button" class="btn btn-primary btn-sm" data-pd="lanjut">${akhir ? "Selesai" : "Lanjut"}</button>
      </div>`;
    kartu.querySelector("h3").textContent = l.judul;
    kartu.querySelector("p").textContent = l.pakaiCadangan && l.tekscadangan ? l.tekscadangan : l.teks;
  }

  function posisikan() {
    const l = langkah[i];
    const target = l && l._target;
    const hp = innerWidth <= 640;
    if (!target) {
      sorot.style.cssText = "opacity:0; top:50%; left:50%; width:0; height:0";
      layer.classList.add("tanpa-sorot");
      kartu.style.cssText = "";
      return;
    }
    layer.classList.remove("tanpa-sorot");
    const r = target.getBoundingClientRect();
    const pad = 8;
    sorot.style.cssText = `opacity:1; top:${r.top - pad}px; left:${r.left - pad}px; width:${r.width + pad * 2}px; height:${r.height + pad * 2}px`;
    if (hp) { kartu.style.cssText = ""; return; }   // di HP kartu menempel di bawah layar (lihat CSS)
    const kw = kartu.offsetWidth, kh = kartu.offsetHeight, jarak = 18;
    const muatBawah = r.bottom + pad + jarak + kh < innerHeight;
    const keAtas = l.posisi === "atas" ? r.top - pad - jarak - kh > 0 : !muatBawah && r.top - pad - jarak - kh > 0;
    let top = keAtas ? r.top - pad - jarak - kh : r.bottom + pad + jarak;
    if (!keAtas && !muatBawah) top = Math.max(16, innerHeight - kh - 16);   // target besar: kartu di bawah layar
    const left = Math.min(Math.max(16, r.left + r.width / 2 - kw / 2), innerWidth - kw - 16);
    kartu.style.cssText = `top:${top}px; left:${left}px`;
  }

  function ke(n, arah = n >= i ? 1 : -1) {
    if (n < 0) return ke(0, 1);
    if (n >= langkah.length) return selesai(true);
    i = n;
    const l = langkah[i];
    if (l.sebelum) { try { l.sebelum(); } catch {} }
    l.pakaiCadangan = false;
    let target = l.sambutan ? null : cari(l.el);
    if (!target && l.cadangan) { target = cari(l.cadangan); l.pakaiCadangan = !!target; }
    if (!target && !l.sambutan) {   // elemen tidak ada di halaman ini (misalnya riwayat kosong): lewati
      return ke(n + arah, arah);
    }
    l._target = target;
    layer.classList.toggle("mode-sambutan", !!l.sambutan);
    isiKartu(l, target);
    if (target) {
      const r = target.getBoundingClientRect();
      if (r.top < 80 || r.bottom > innerHeight - 40) {
        target.scrollIntoView({ block: r.height > innerHeight * .6 ? "start" : "center", behavior: "instant" });
        scrollBy({ top: r.height > innerHeight * .6 ? -90 : 0, behavior: "instant" });
      }
    }
    posisikan();
    requestAnimationFrame(posisikan);
    kartu.querySelector('[data-pd="lanjut"]').focus({ preventScroll: true });
  }

  function mulai() {
    if (!langkahHalaman || aktif) return;
    langkah = langkahHalaman.filter(l => !l.sambutan || user);
    if (!langkah.length) return;
    aktif = true;
    if (!layer) bangun();
    layer.hidden = false;
    document.body.classList.add("pd-buka");
    ke(0);
  }

  function selesai(tamat) {
    if (!aktif) return;
    aktif = false;
    try { localStorage.setItem(kunci, "1"); } catch {}
    layer.classList.add("keluar");
    setTimeout(() => { layer.hidden = true; layer.classList.remove("keluar"); }, 200);
    document.body.classList.remove("pd-buka");
    if (tamat && typeof Notif !== "undefined") {
      Notif.sukses("Tur selesai", "Panduan dapat dibuka kembali melalui tombol ? di pojok kanan bawah.");
    }
  }

  addEventListener("resize", () => aktif && posisikan());
  addEventListener("scroll", () => aktif && posisikan(), { passive: true });
  addEventListener("keydown", e => {
    if (!aktif) return;
    if (e.key === "Escape") selesai();
    if (e.key === "ArrowRight") ke(i + 1);
    if (e.key === "ArrowLeft" && i > 0 && !langkah[i - 1].sambutan) ke(i - 1);
  });

  // ---------- Tombol bantuan melayang ----------
  function pasangTombol() {
    if (!langkahHalaman || document.querySelector(".pd-bantuan")) return;
    const b = document.createElement("button");
    b.type = "button";
    b.className = "pd-bantuan";
    b.setAttribute("aria-label", "Buka panduan halaman ini");
    b.innerHTML = `<span aria-hidden="true">?</span><em>Panduan</em>`;
    b.addEventListener("click", mulai);
    document.body.appendChild(b);
  }

  // ---------- Mulai otomatis (sekali per halaman) ----------
  function sudahPernah() { try { return localStorage.getItem(kunci) === "1"; } catch { return true; } }

  function tungguLaluMulai() {
    // Tunggu elemen pertama siap (halaman Hasil & Riwayat memuat data dulu)
    const pertama = (langkahHalaman || []).find(l => !l.sambutan);
    let coba = 0;
    const cek = setInterval(() => {
      coba++;
      if ((pertama && cari(pertama.el)) || coba > 25) { clearInterval(cek); setTimeout(mulai, 400); }
    }, 200);
  }

  if (langkahHalaman && (user ? user.role === roleTur : roleTur === "pembudidaya")) {
    pasangTombol();
    const paksa = new URLSearchParams(location.search).has("panduan");
    // Pembudidaya: tur otomatis hanya di Beranda; halaman lain cukup tombol "?".
    // Validator & admin tetap mendapat tur otomatis di halaman kerjanya.
    const otomatis = roleTur !== "pembudidaya" || halaman === "index.html";
    if (paksa || (user && otomatis && !sudahPernah())) tungguLaluMulai();
  }

  return { mulai, ada: () => !!langkahHalaman };
})();
