// =========================================================
// Halaman Penyakit: pencarian, filter, pencocok gejala, detail
// Foto contoh: asset/image/<foto atau key>.jpg (misalnya bercak_merah.jpg)
// =========================================================

const $ = id => document.getElementById(id);
const daftar = Object.entries(PENYAKIT).filter(([key]) => key !== "sehat");
const kategoriList = ["Semua", ...new Set(daftar.map(([, p]) => p.kategori).filter(Boolean))];
const semuaGejala = [...new Set(daftar.flatMap(([, p]) => p.gejala))];

let kategoriAktif = "Semua";
let gejalaDipilih = new Set();

// ---------- Filter kategori ----------
$("cat-filter").innerHTML = kategoriList.map(k => `
  <button type="button" role="radio" aria-checked="${k === "Semua"}" data-cat="${escapeHTML(k)}" class="${k === "Semua" ? "active" : ""}">
    ${escapeHTML(k)}${k !== "Semua" ? ` <span>${daftar.filter(([, p]) => p.kategori === k).length}</span>` : ""}
  </button>`).join("");

$("cat-filter").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  kategoriAktif = btn.dataset.cat;
  $("cat-filter").querySelectorAll("button").forEach(b => {
    b.classList.toggle("active", b === btn);
    b.setAttribute("aria-checked", b === btn);
  });
  render();
});

// ---------- Ilustrasi hero: kaca pembesar menyusuri gejala di tubuh ikan ----------
// x/y = posisi gejala (% dari gambar). Penyakit yang tidak ada di data dilewati.
function pemeriksaGejala() {
  const TITIK = [
    { key: "white_spot", x: 48, y: 44, gejala: "Bintik putih kecil di tubuh" },
    { key: "jamur", x: 65, y: 58, gejala: "Lapisan putih seperti kapas" },
    { key: "bakteri", x: 38, y: 67, gejala: "Bercak kemerahan di kulit" },
    { key: "kutu_ikan", x: 66, y: 37, gejala: "Parasit pipih menempel di kulit" }
  ].filter(t => PENYAKIT[t.key]);
  const lab = document.querySelector(".pk-lab");
  if (!lab || !TITIK.length) { if (lab) lab.hidden = true; return; }

  $("lab-titik").innerHTML = TITIK.map(() => "<i></i>").join("");
  const diam = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let i = 0;
  function tampil() {
    const t = TITIK[i], p = PENYAKIT[t.key];
    lab.style.setProperty("--x", t.x + "%");
    lab.style.setProperty("--y", t.y + "%");
    lab.querySelectorAll(".gejala").forEach(g => g.classList.toggle("aktif", g.classList.contains("g-" + t.key)));
    lab.querySelectorAll(".pk-lab-titik i").forEach((d, j) => d.classList.toggle("aktif", j === i));
    const hasil = $("lab-hasil");
    hasil.classList.remove("ganti"); void hasil.offsetWidth; hasil.classList.add("ganti");
    hasil.className = "pk-lab-hasil ganti " + kelasKat(p.kategori);
    hasil.href = "/penyakit/" + t.key;
    $("lab-gejala").textContent = t.gejala;
    $("lab-kat").textContent = p.kategori || "Lainnya";
    $("lab-nama").textContent = p.nama;
  }
  tampil();
  if (!diam && TITIK.length > 1) setInterval(() => {
    if (document.hidden || $("ency-list").hidden) return;
    i = (i + 1) % TITIK.length;
    tampil();
  }, 3000);
}

// ---------- Pencocok gejala ----------
// Gejala dikelompokkan per bagian tubuh supaya mudah dipindai
const GRUP_GEJALA = {
  "Kulit dan luka": ["bercak", "luka", "lapisan putih", "bintik", "titik merah", "parasit"],
  "Sirip dan sisik": ["sirip", "sisik"],
  "Bentuk tubuh": ["perut", "mata"],
  "Perilaku": ["lemas", "berenang", "menggesek", "napas", "diam"]
};

function grupDari(gejala) {
  const g = gejala.toLowerCase();
  // cek "Kulit dan luka" terakhir supaya "sisik lepas di sekitar luka" masuk ke sisik
  const urutan = ["Sirip dan sisik", "Bentuk tubuh", "Perilaku", "Kulit dan luka"];
  // Sirip/sisik & bentuk tubuh: harus di awal kalimat; lainnya boleh di tengah
  const awalSaja = ["Sirip dan sisik", "Bentuk tubuh"];
  const ketemu = urutan.find(nama => GRUP_GEJALA[nama].some(kata =>
    g.startsWith(kata) || (!awalSaja.includes(nama) && g.includes(" " + kata))
  ));
  return ketemu || "Lainnya";
}

const grup = {};
semuaGejala.forEach((g, i) => {
  const nama = grupDari(g);
  (grup[nama] = grup[nama] || []).push({ g, i });
});

$("symptom-chips").innerHTML = Object.keys(GRUP_GEJALA).concat("Lainnya")
  .filter(nama => grup[nama])
  .map(nama => `
    <fieldset class="symptom-group">
      <legend>${nama}</legend>
      ${grup[nama].map(({ g, i }) =>
        `<button type="button" aria-pressed="false" data-i="${i}">${escapeHTML(g)}</button>`
      ).join("")}
    </fieldset>`).join("");

function updateMatcherInfo() {
  const n = gejalaDipilih.size;
  $("matcher-badge").textContent = n;
  $("matcher-badge").classList.toggle("hidden", n === 0);
  $("matcher-sub").textContent = n
    ? `${n} gejala dipilih`
    : "Pilih gejala yang Anda temukan; penyakit yang paling sesuai akan ditampilkan di urutan teratas.";
}

function toggleMatcher(buka) {
  const t = $("matcher-toggle");
  const open = buka ?? t.getAttribute("aria-expanded") !== "true";
  t.setAttribute("aria-expanded", open);
  $("matcher-panel").hidden = !open;
  $("matcher").classList.toggle("open", open);
}

$("matcher-toggle").addEventListener("click", () => toggleMatcher());

$("symptom-chips").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const g = semuaGejala[btn.dataset.i];
  gejalaDipilih.has(g) ? gejalaDipilih.delete(g) : gejalaDipilih.add(g);
  btn.setAttribute("aria-pressed", gejalaDipilih.has(g));
  updateMatcherInfo();
  render();
});

$("btn-clear-gejala").addEventListener("click", () => {
  gejalaDipilih.clear();
  $("symptom-chips").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", "false"));
  updateMatcherInfo();
  render();
});

$("btn-apply").addEventListener("click", () => {
  toggleMatcher(false);
  $("ency-count").scrollIntoView({ behavior: "smooth", block: "start" });
});

// ---------- Kartu ----------
const WARNA_KAT = { Jamur: "jamur", Parasit: "parasit", Bakteri: "bakteri", Virus: "virus" };
const kelasKat = k => "kat-" + (WARNA_KAT[k] || "lain");

function render() {
  const q = $("search").value.trim().toLowerCase();

  let hasil = daftar
    .map(([key, p]) => ({ key, p, cocok: p.gejala.filter(g => gejalaDipilih.has(g)).length }))
    .filter(({ p }) => kategoriAktif === "Semua" || p.kategori === kategoriAktif)
    .filter(({ p }) => {
      if (!q) return true;
      const teks = [p.nama, p.latin, p.ringkasan, ...p.gejala, ...p.penyebab,
        ...(p.jenis || []).map(j => j.nama + " " + j.latin)].join(" ").toLowerCase();
      return teks.includes(q);
    });

  if (gejalaDipilih.size) hasil = hasil.filter(h => h.cocok > 0).sort((a, b) => b.cocok - a.cocok);

  $("btn-clear-gejala").classList.toggle("hidden", gejalaDipilih.size === 0);
  $("no-match").classList.toggle("hidden", hasil.length > 0);
  $("ency-count").textContent = gejalaDipilih.size
    ? `${hasil.length} penyakit cocok dengan ${gejalaDipilih.size} gejala yang dipilih`
    : `${hasil.length} penyakit`;

  $("disease-grid").innerHTML = hasil.map(({ key, p, cocok }, i) => `
    <a class="pk-kartu ${kelasKat(p.kategori)} ${gejalaDipilih.size && i === 0 ? "top-match" : ""}" style="--i:${i}" href="/penyakit/${escapeHTML(key)}">
      <span class="pk-kartu-tag">
        <span class="pk-kat">${escapeHTML(p.kategori || "Lainnya")}</span>
        ${p.bisaScan ? `<span class="pk-scan">Bisa discan</span>` : ""}
        ${gejalaDipilih.size ? `<span class="match">${cocok}/${p.gejala.length} gejala cocok</span>` : ""}
      </span>
      <strong>${escapeHTML(p.nama)}</strong>
      <em>${escapeHTML(p.latin)}</em>
      <span class="pk-kartu-ringkas">${escapeHTML(p.ringkasan)}</span>
      <span class="pk-kartu-bawah">
        <span>${p.gejala.length} gejala · ${(p.penanganan || []).length} langkah penanganan</span>
        <span class="pk-kartu-buka">Lihat detail
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span>
      </span>
    </a>`).join("");
}

$("search").addEventListener("input", render);
$("btn-reset-filter").addEventListener("click", () => {
  $("search").value = "";
  $("cat-filter").querySelector('[data-cat="Semua"]').click();
  if (gejalaDipilih.size) $("btn-clear-gejala").click();
});

// ---------- Detail (halaman penuh) ----------
const BAGIAN = [
  ["jenis", "Jenis", '<path d="M4 6h16M4 12h16M4 18h10"/>'],
  ["gejala", "Gejala", '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'],
  ["penyebab", "Penyebab", '<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.01"/>'],
  ["pencegahan", "Pencegahan", '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/>'],
  ["penanganan", "Penanganan", '<path d="M5 12.5l4.5 4.5L19 7.5"/>']
];
const ikonSvg = isi => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${isi}</svg>`;

function bukaDetail(key) {
  const p = PENYAKIT[key];
  if (!p || key === "sehat") return tutupDetail();

  $("ency-list").hidden = true;
  $("detail").hidden = false;
  $("detail").className = "pk-detail " + kelasKat(p.kategori);
  document.title = `${p.nama} | SiGura`;

  $("d-tags").innerHTML =
    (p.kategori ? `<span class="pill pill-cat">${escapeHTML(p.kategori)}</span>` : "") +
    (p.bisaScan ? `<span class="pill pill-healthy">Bisa dideteksi scan</span>` : `<span class="pill">Belum bisa dideteksi scan</span>`);
  $("d-nama").textContent = p.nama;
  $("d-latin").textContent = p.latin;
  $("d-ringkasan").textContent = p.ringkasan;
  $("d-catatan").classList.toggle("hidden", !!p.bisaScan);
  $("d-catatan").textContent = "Penyakit ini belum dapat dikenali lewat scan. Jika gejalanya mirip, pilih Tanya ahli setelah scan agar ahli memeriksa fotonya.";
  const ada = BAGIAN.filter(([k]) => (p[k] || []).length);
  $("d-angka").innerHTML = ada.filter(([k]) => k !== "jenis").map(([k, label, ik]) =>
    `<a href="#bagian-${k}" data-ke="${k}"><span class="pk-angka-ikon">${ikonSvg(ik)}</span><b>${p[k].length}</b><small>${label}</small></a>`).join("");
  $("d-nav").innerHTML = ada.map(([k, label, ik], i) =>
    `<a href="#bagian-${k}" data-ke="${k}" class="${i === 0 ? "aktif" : ""}">${ikonSvg(ik)}${label}<span>${p[k].length}</span></a>`).join("");

  $("d-isi").innerHTML = ada.map(([k, label, ik]) => {
    let isi;
    if (k === "jenis") {
      isi = `<div class="pk-jenis">${p.jenis.map(j => `
        <div class="pk-jenis-item"><strong>${escapeHTML(j.nama)}</strong><em>${escapeHTML(j.latin)}</em><p>${escapeHTML(j.ciri)}</p></div>`).join("")}</div>`;
    } else if (k === "penanganan") {
      isi = `<ol class="pk-langkah">${p[k].map(t => `<li>${escapeHTML(t)}</li>`).join("")}</ol>`;
    } else {
      isi = `<ul class="pk-poin ${k}">${p[k].map(t => `<li class="${k === "gejala" && gejalaDipilih.has(t) ? "is-match" : ""}">${escapeHTML(t)}</li>`).join("")}</ul>`;
    }
    return `<section class="pk-bagian" id="bagian-${k}" data-bagian="${k}">
      <h2><span class="pk-bagian-ikon">${ikonSvg(ik)}</span>${label}</h2>${isi}</section>`;
  }).join("");

  // Penyakit lain (2-3 kartu kecil)
  $("d-lain").innerHTML = daftar.filter(([k2]) => k2 !== key).slice(0, 3).map(([k2, p2]) => `
    <a href="/penyakit/${escapeHTML(k2)}" class="pk-lain-item ${kelasKat(p2.kategori)}">
      <span class="pill pill-cat">${escapeHTML(p2.kategori || "Lainnya")}</span>
      <strong>${escapeHTML(p2.nama)}</strong>
      <small>${escapeHTML(p2.latin)}</small>
    </a>`).join("");

  scrollTo(0, 0);
  amatiBagian();
}

function tutupDetail() {
  $("detail").hidden = true;
  $("ency-list").hidden = false;
  document.title = "Ensiklopedia Penyakit | SiGura";
}

// Navigasi bagian: klik -> gulir, gulir -> sorot menu yang sesuai
function keBagian(e) {
  const a = e.target.closest("[data-ke]");
  if (!a) return;
  e.preventDefault();
  const el = $("bagian-" + a.dataset.ke);
  const offset = innerWidth < 881 ? 140 : 96;
  scrollTo({ top: el.getBoundingClientRect().top + scrollY - offset, behavior: "smooth" });
}
$("d-nav").addEventListener("click", keBagian);
$("d-angka").addEventListener("click", keBagian);
let pengamat = null;
function amatiBagian() {
  if (pengamat) pengamat.disconnect();
  if (!("IntersectionObserver" in window)) return;
  pengamat = new IntersectionObserver(entri => {
    entri.forEach(en => {
      if (!en.isIntersecting) return;
      $("d-nav").querySelectorAll("a").forEach(a => a.classList.toggle("aktif", a.dataset.ke === en.target.dataset.bagian));
    });
  }, { rootMargin: "-40% 0px -55% 0px" });
  document.querySelectorAll(".pk-bagian").forEach(el => pengamat.observe(el));
}

$("btn-kembali").addEventListener("click", e => {
  e.preventDefault();
  history.pushState(null, "", "/penyakit");
  tutupDetail();
});

// Buka detail tanpa memuat ulang halaman: /penyakit/<key>
document.addEventListener("click", e => {
  const a = e.target.closest('a[href^="/penyakit/"]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
  const k = decodeURIComponent(a.getAttribute("href").split("/")[2] || "");
  if (!PENYAKIT[k] || k === "sehat") return;
  e.preventDefault();
  history.pushState(null, "", "/penyakit/" + encodeURIComponent(k));
  bukaDetail(k);
});

// ---------- Mulai ----------
render();
pemeriksaGejala();
// Alamat: /penyakit (daftar) atau /penyakit/<key> (detail). Alamat lama /penyakit#key diarahkan ke bentuk baru.
function dariAlamat() {
  const lama = decodeURIComponent(location.hash.slice(1)).split("/")[0];
  if (lama && PENYAKIT[lama]) history.replaceState(null, "", "/penyakit/" + encodeURIComponent(lama));
  const k = decodeURIComponent(location.pathname.split("/")[2] || "");
  if (PENYAKIT[k] && k !== "sehat") bukaDetail(k); else tutupDetail();
}
dariAlamat();
window.addEventListener("popstate", dariAlamat);
