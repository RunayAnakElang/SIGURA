// =========================================================
// Halaman Tentang: daftar kondisi dari data.js + FAQ
// =========================================================

// Daftar kondisi yang dikenali, otomatis sesuai data.js
const classList = document.getElementById("class-list");
if (classList) {
  classList.innerHTML = Object.entries(PENYAKIT).filter(([, p]) => p.bisaScan).map(([key, p]) => {
    const sehat = key === "sehat";
    const href = sehat ? "/scan" : `/penyakit/${key}`;
    return `<li><a href="${href}" class="pill ${sehat ? "pill-healthy" : "pill-sick"}">${escapeHTML(p.nama)}</a></li>`;
  }).join("");
}

// FAQ: hanya satu jawaban terbuka dalam satu waktu
// FAQ: buka-tutup dengan animasi halus, hanya satu jawaban terbuka dalam satu waktu.
// Memakai event delegation supaya tetap jalan kalau isi FAQ diganti (misalnya di pratinjau Konten web).
const FAQ_DURASI = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 380;
const FAQ_EASING = "cubic-bezier(.25, .8, .25, 1)";

function animasiFaq(d, buka) {
  const summary = d.querySelector("summary");
  const isi = d.querySelector(":scope > :not(summary)");
  if (d._anim) { const lama = d._anim; d._anim = null; lama.cancel(); }
  d.classList.toggle("terbuka", buka);
  if (!FAQ_DURASI) { d.open = buka; return; }

  const tinggiAwal = d.offsetHeight;
  if (buka) d.open = true;
  const tinggiTutup = summary.offsetHeight + (d.offsetHeight - d.clientHeight);   // + border
  const tinggiAkhir = buka ? d.scrollHeight + (d.offsetHeight - d.clientHeight) : tinggiTutup;

  d.style.overflow = "hidden";
  d._anim = d.animate({ height: [tinggiAwal + "px", tinggiAkhir + "px"] }, { duration: FAQ_DURASI, easing: FAQ_EASING });
  if (isi) {
    isi.animate(buka
      ? { opacity: [0, 1], transform: ["translateY(-6px)", "translateY(0)"] }
      : { opacity: [1, 0], transform: ["translateY(0)", "translateY(-4px)"] },
      { duration: buka ? FAQ_DURASI : FAQ_DURASI * .6, easing: FAQ_EASING, fill: "both" });
  }
  // Rapikan keadaan akhir. Dipanggil saat animasi selesai, atau oleh timer cadangan
  // (misalnya kalau browser menunda animasi di tab yang tidak aktif).
  const anim = d._anim;
  const selesai = () => {
    if (d._anim !== anim) return;   // sudah diganti animasi yang lebih baru
    d._anim = null;
    if (!buka) d.open = false;
    d.style.overflow = "";
    anim.cancel();
    if (isi) isi.getAnimations().forEach(a => a.cancel());
  };
  anim.onfinish = selesai;
  setTimeout(selesai, FAQ_DURASI + 120);
}

document.addEventListener("click", e => {
  const summary = e.target.closest(".faq summary");
  if (!summary) return;
  e.preventDefault();   // ambil alih buka-tutup bawaan browser
  const d = summary.parentElement;
  const buka = !d.classList.contains("terbuka");
  if (buka) document.querySelectorAll(".faq details.terbuka").forEach(o => { if (o !== d) animasiFaq(o, false); });
  animasiFaq(d, buka);
});

// ---------- Cara kerja: langkah interaktif ----------
const LANGKAH = [
  {
    judul: "Foto ikan",
    teks: "Pengguna memotret gurame langsung dengan kamera atau mengunggah foto dari galeri. Ikan sebaiknya terlihat utuh dari samping, di tempat yang terang.",
    ikon: '<path d="M17 10l-3 5H9a4 4 0 0 0-4 4v17a4 4 0 0 0 4 4h30a4 4 0 0 0 4-4V19a4 4 0 0 0-4-4h-5l-3-5z"/><circle cx="24" cy="27" r="7.5"/>'
  },
  {
    judul: "Cek kualitas",
    teks: "Sebelum dianalisis, browser mengecek pencahayaan, ketajaman, dan resolusi foto. Jika kualitasnya kurang, pengguna akan mendapat peringatan untuk mengambil foto ulang.",
    ikon: '<circle cx="24" cy="24" r="16"/><path d="M16 24.5l5.5 5.5L32 19"/>'
  },
  {
    judul: "Analisis model",
    teks: "Foto dikirim ke model deep learning yang membaca pola warna dan tekstur pada tubuh ikan, lalu memberi label kondisi beserta tingkat keyakinannya.",
    ikon: '<rect x="12" y="12" width="24" height="24" rx="4"/><path d="M19 5v7M29 5v7M19 36v7M29 36v7M5 19h7M5 29h7M36 19h7M36 29h7"/><rect x="19" y="19" width="10" height="10" rx="2"/>'
  },
  {
    judul: "Hasil dan saran",
    teks: "Pengguna melihat status ikan, tingkat keyakinan model, gejala yang biasa muncul, dan checklist langkah penanganan awal yang dapat langsung dilakukan.",
    ikon: '<rect x="10" y="6" width="28" height="36" rx="4"/><path d="M17 17h14M17 24h14M17 31h8"/>'
  },
  {
    judul: "Tanya ahli",
    teks: "Jika membutuhkan kepastian, pengguna memilih Tanya ahli. Ahli kesehatan ikan memeriksa foto, mengonfirmasi atau mengoreksi hasil, lalu mengirim saran penanganan maksimal 24 jam.",
    ikon: '<circle cx="20" cy="16" r="7"/><path d="M6 40c0-7.7 6.3-12 14-12 3 0 5.7.6 8 1.8"/><path d="M29 36l4 4 9-9"/>'
  }
];

const howto = document.getElementById("howto");
if (howto) {
  const tabs = howto.querySelectorAll(".howto-steps button");
  const durasi = 6000;
  let aktif = 0;
  let timer = null;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function tampil(i) {
    aktif = i;
    const l = LANGKAH[i];
    tabs.forEach((t, n) => {
      t.setAttribute("aria-selected", n === i);
      t.classList.toggle("done", n < i);
    });
    // Di HP: geser daftar langkah agar tombol aktif terlihat (tanpa menggulir halaman)
    const list = howto.querySelector(".howto-steps");
    if (list.scrollWidth > list.clientWidth) {
      const btn = tabs[i].parentElement;
      list.scrollTo({ left: btn.offsetLeft - 16, behavior: reduce ? "auto" : "smooth" });
    }

    document.getElementById("howto-icon").innerHTML =
      `<svg viewBox="0 0 48 48" width="48" height="48">${l.ikon}</svg>`;
    document.getElementById("howto-count").textContent = `Langkah ${i + 1} dari ${LANGKAH.length}`;
    document.getElementById("howto-title").textContent = l.judul;
    document.getElementById("howto-text").textContent = l.teks;

    const panel = howto.querySelector(".howto-panel");
    panel.classList.remove("swap");
    void panel.offsetWidth; // ulang animasi
    panel.classList.add("swap");

    const bar = document.getElementById("howto-bar");
    bar.style.transition = "none";
    bar.style.width = "0";
    if (timer && !reduce) {
      requestAnimationFrame(() => {
        bar.style.transition = `width ${durasi}ms linear`;
        bar.style.width = "100%";
      });
    }
  }

  function jalan() {
    if (reduce) return;
    timer = setInterval(() => tampil((aktif + 1) % LANGKAH.length), durasi);
  }

  tabs.forEach(t => t.addEventListener("click", () => {
    clearInterval(timer);
    timer = null; // berhenti otomatis setelah user memilih sendiri
    tampil(Number(t.dataset.step));
  }));

  jalan();
  tampil(0);
}

// =========================================================
// Interaksi tambahan halaman Tentang
// =========================================================
const kurangiGerak = matchMedia("(prefers-reduced-motion: reduce)").matches;
const diPratinjau = new URLSearchParams(location.search).has("pratinjau");   // dibuka di editor Konten web

// ---------- 1. Angka menghitung naik saat terlihat ----------
(function hitungNaik() {
  const el = [...document.querySelectorAll("[data-hitung]")];
  if (!el.length) return;
  const jalan = span => {
    const target = Number(span.dataset.hitung);
    if (kurangiGerak || !target) { span.textContent = target; return; }
    const mulai = performance.now(), durasi = 1100;
    (function tick(t) {
      const p = Math.min(1, (t - mulai) / durasi);
      span.textContent = Math.round(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(tick);
    })(mulai);
  };
  if (!("IntersectionObserver" in window) || diPratinjau) { el.forEach(s => (s.textContent = s.dataset.hitung)); return; }
  const io = new IntersectionObserver(entri => entri.forEach(x => {
    if (x.isIntersecting) { jalan(x.target); io.unobserve(x.target); }
  }), { threshold: .6 });
  el.forEach(s => io.observe(s));
})();

// ---------- 2. Pencarian FAQ ----------
(function cariFaq() {
  const input = document.getElementById("faq-q");
  if (!input) return;
  const normal = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  input.addEventListener("input", () => {
    const q = normal(input.value.trim());
    const semua = [...document.querySelectorAll(".faq details")];
    const cocok = semua.filter(d => !q || normal(d.textContent).includes(q));
    semua.forEach(d => {
      d.hidden = !cocok.includes(d);
      if (q) {   // satu hasil: langsung tampilkan jawabannya
        const buka = cocok.length === 1 && cocok[0] === d;
        if (buka !== d.classList.contains("terbuka")) animasiFaq(d, buka);
      }
    });
    document.getElementById("faq-kosong").hidden = cocok.length > 0;
  });
})();

// ---------- 3. Animasi muncul saat di-scroll ----------
(function munculSaatScroll() {
  if (kurangiGerak || diPratinjau || !("IntersectionObserver" in window)) return;
  const grup = [".about-section .home-head", ".about-prose", ".about-manfaat > li", ".howto",
                ".actors > article", ".faq-wrap", ".team > li", ".about-angka > div", ".about-cta-isi"];
  const el = document.querySelectorAll(grup.join(","));
  el.forEach(x => {
    // jeda kecil berurutan untuk elemen yang bersebelahan (kartu, anggota tim)
    const urutan = x.parentElement ? [...x.parentElement.children].indexOf(x) : 0;
    x.style.setProperty("--jeda", Math.min(urutan, 5) * 80 + "ms");
    x.classList.add("siap-muncul");
  });
  const io = new IntersectionObserver(entri => entri.forEach(x => {
    if (x.isIntersecting) { x.target.classList.add("muncul"); io.unobserve(x.target); }
  }), { threshold: .12, rootMargin: "0px 0px -40px 0px" });
  el.forEach(x => io.observe(x));

  // Pengaman: konten tidak boleh tetap tersembunyi (misalnya setelah lompat ke tautan #faq)
  let tunggu = false;
  const cek = () => {
    tunggu = false;
    document.querySelectorAll(".siap-muncul:not(.muncul)").forEach(x => {
      if (x.getBoundingClientRect().top < innerHeight) x.classList.add("muncul");
    });
  };
  addEventListener("scroll", () => { if (!tunggu) { tunggu = true; requestAnimationFrame(cek); } }, { passive: true });
  addEventListener("load", cek);
  setTimeout(cek, 1500);
})();
