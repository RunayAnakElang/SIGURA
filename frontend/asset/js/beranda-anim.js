// =========================================================
// Animasi Beranda
//  - Hero: teks muncul berurutan, mockup HP meluncur masuk lalu melayang, gelembung air naik
//  - Bagian lain muncul saat di-scroll (berurutan), garis langkah tergambar, kartu jawaban ahli terisi bertahap
// Mati otomatis kalau pengguna memilih "kurangi gerakan" atau halaman dibuka di editor Konten web (?pratinjau).
// =========================================================
(function () {
  const pratinjau = new URLSearchParams(location.search).has("pratinjau");
  if (pratinjau || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.body.classList.add("beranda-hidup");

  // ---------- Hero ----------
  const hero = document.querySelector(".home-hero");
  if (hero) {
    const urut = [...hero.querySelectorAll(".home-hero-text > *"), hero.querySelector(".phone-wrap")].filter(Boolean);
    urut.forEach((el, i) => { el.classList.add("hero-masuk"); el.style.setProperty("--jeda", i * 110 + "ms"); });
    // Gelembung air
    const lapis = document.createElement("div");
    lapis.className = "gelembung-lapis";
    lapis.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 14; i++) {
      const g = document.createElement("i");
      const ukuran = 6 + Math.random() * 18;
      g.style.cssText = `left:${Math.random() * 100}%;width:${ukuran}px;height:${ukuran}px;` +
        `animation-duration:${9 + Math.random() * 10}s;animation-delay:${-Math.random() * 18}s;--geser:${(Math.random() - .5) * 60}px`;
      lapis.appendChild(g);
    }
    hero.prepend(lapis);
  }

  // ---------- Muncul saat di-scroll ----------
  const GRUP = [
    [".home-section .home-head, .home-tips .home-head", "naik"],
    [".home-steps > li", "naik"],
    [".home-diseases > li", "kanan"],
    [".konsul-mock", "zoom"],
    [".ahli-blok", "naik"],
    [".tips-kartu > li", "naik"],
    [".cta-banner", "zoom"]
  ];
  const semua = [];
  GRUP.forEach(([sel, gaya]) => document.querySelectorAll(sel).forEach(el => {
    const i = el.parentElement ? [...el.parentElement.children].indexOf(el) : 0;
    el.style.setProperty("--jeda", Math.min(i, 5) * 110 + "ms");
    el.classList.add("siap-muncul", "muncul-" + gaya);
    semua.push(el);
  }));
  // Elemen yang memicu animasi bagian (garis langkah, isi kartu ahli)
  const pemicu = [".home-steps", ".konsul-mock"].map(s => document.querySelector(s)).filter(Boolean);

  if (!("IntersectionObserver" in window)) { semua.concat(pemicu).forEach(el => el.classList.add("muncul")); return; }
  const io = new IntersectionObserver(entri => entri.forEach(x => {
    if (x.isIntersecting) { x.target.classList.add("muncul"); io.unobserve(x.target); }
  }), { threshold: .15, rootMargin: "0px 0px -40px 0px" });
  semua.concat(pemicu).forEach(el => io.observe(el));

  // Pengaman: jangan ada isi yang tetap tersembunyi (misalnya halaman dibuka di tengah)
  const cek = () => document.querySelectorAll(".siap-muncul:not(.muncul)").forEach(el => {
    if (el.getBoundingClientRect().top < innerHeight) el.classList.add("muncul");
  });
  addEventListener("load", cek);
  setTimeout(cek, 1800);
})();
