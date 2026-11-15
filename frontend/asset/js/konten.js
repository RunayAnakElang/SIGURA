// =========================================================
// Konten halaman yang bisa diubah super admin (halaman konten.html)
//
// Cara menandai teks di HTML:
//   <section data-konten-bagian="Bagian atas">                       <- nama bagian di editor
//     <h1 data-konten="beranda.hero.judul" data-label="Judul utama">Teks bawaan</h1>
//
// Daftar (FAQ, tim, langkah, dll.):
//   <ul data-konten="tentang.faq" data-konten-tipe="daftar" data-label="FAQ">
//     <li data-format="Pertanyaan | Jawaban">                            <- nama kolom di editor
//       <b data-bagian="0">Pertanyaan</b><p data-bagian="1">Jawaban</p></li>   <- item pertama = cetakan
//   </ul>
//   Disimpan sebagai teks: satu baris = satu item, bagian dipisah " | ".
//   data-nomor   -> diisi nomor urut (1, 2, 3, ...)
//   data-inisial -> diisi huruf pertama bagian 0 (misalnya avatar tim)
//
// Teks "{tarif}" diganti tarif validasi (diatur di tab Layanan).
// Teks bawaan tetap di HTML. Database hanya menyimpan teks yang sudah diubah.
// Semua teks dipasang dengan textContent, jadi aman dari HTML/script sisipan.
// =========================================================

const Konten = {
  TARIF_BAWAAN: 25000,

  rapikan(s) {
    return String(s || "").replace(/\s+/g, " ").trim();
  },

  // Bagian-bagian satu item daftar, urut sesuai data-bagian
  bagian(item) {
    const el = [...item.querySelectorAll("[data-bagian]")]
      .sort((a, b) => a.dataset.bagian - b.dataset.bagian);
    return el.length ? el : [item];
  },

  // Baca teks bawaan dari HTML (dipakai editor)
  bacaBawaan(root) {
    return [...root.querySelectorAll("[data-konten]")].map(el => {
      const daftar = el.dataset.kontenTipe === "daftar";
      const bagianEl = el.closest("[data-konten-bagian]");
      const contoh = daftar && el.firstElementChild;
      const kolom = daftar
        ? (contoh && contoh.dataset.format ? contoh.dataset.format.split("|").map(x => x.trim()) : ["Isi"])
        : null;
      return {
        key: el.dataset.konten,
        label: el.dataset.label || el.dataset.konten,
        bagian: bagianEl ? bagianEl.dataset.kontenBagian : "Lainnya",
        tipe: daftar ? "daftar" : "teks",
        kolom,
        panjang: !daftar && Konten.rapikan(el.textContent).length > 90,
        bawaan: daftar
          ? [...el.children].map(c => Konten.bagian(c).map(b => Konten.rapikan(b.textContent)).join(" | ")).join("\n")
          : Konten.rapikan(el.textContent)
      };
    });
  },

  formatTarif(data) {
    return "Rp" + Number((data && data["layanan.tarif"]) || Konten.TARIF_BAWAAN).toLocaleString("id-ID");
  },

  // Pasang teks ke satu elemen
  terapkanEl(el, data) {
    const nilai = data[el.dataset.konten];
    const tarif = Konten.formatTarif(data);
    const isi = s => String(s).replace(/\{tarif\}/g, tarif);
    if (el.dataset.kontenTipe === "daftar") {
      if (nilai == null || !el.firstElementChild) return;
      const cetakan = el.firstElementChild.cloneNode(true);
      const baris = String(nilai).split("\n").map(b => b.trim()).filter(Boolean);
      el.replaceChildren(...baris.map((b, i) => {
        const item = cetakan.cloneNode(true);
        const potong = b.split("|").map(x => x.trim());
        const slot = Konten.bagian(item);
        slot.forEach((s, n) => {
          // bagian terakhir menampung sisa teks (kalau isinya juga mengandung "|")
          s.textContent = isi(n === slot.length - 1 ? potong.slice(n).join(" | ") : (potong[n] || ""));
        });
        item.querySelectorAll("[data-nomor]").forEach(x => (x.textContent = i + 1));
        item.querySelectorAll("[data-inisial]").forEach(x =>
          (x.textContent = (potong[0] || "?").replace(/^\[/, "").charAt(0).toUpperCase()));
        return item;
      }));
    } else {
      el.textContent = isi(nilai != null ? nilai : el.textContent);
    }
  },

  // Pasang teks dari database ke halaman
  terapkan(root, data) {
    data = data || {};
    root.querySelectorAll("[data-konten]").forEach(el => Konten.terapkanEl(el, data));
  },

  // ---------- Mode pratinjau (halaman dibuka di dalam editor konten.html) ----------
  pratinjau() {
    // Simpan salinan asli setiap elemen sebelum diubah, supaya bisa dipasang ulang berkali-kali
    const asli = new Map();
    document.querySelectorAll("[data-konten]").forEach(el => {
      if (!asli.has(el.dataset.konten)) asli.set(el.dataset.konten, el.cloneNode(true));
    });
    const gaya = document.createElement("style");
    gaya.textContent = `
      .konten-sorot { outline: 3px solid #f2a93b !important; outline-offset: 4px; border-radius: 6px;
                      box-shadow: 0 0 0 9999px rgba(15,51,82,.0); transition: outline-color .2s; }
      [data-konten-bagian].bagian-aktif { box-shadow: inset 0 0 0 4px rgba(242,169,59,.9); }
      .navbar, .notif-stack { pointer-events: none; }`;
    document.head.appendChild(gaya);

    // Link di pratinjau tidak boleh membuka halaman lain
    document.addEventListener("click", e => { if (e.target.closest("a, button")) e.preventDefault(); }, true);

    window.addEventListener("message", e => {
      if (e.origin !== location.origin || !e.data || !e.data.sigura) return;
      const d = e.data;
      if (d.tipe === "konten") {
        asli.forEach((salinan, key) => {
          document.querySelectorAll(`[data-konten="${CSS.escape(key)}"]`).forEach(el => {
            const baru = salinan.cloneNode(true);
            el.replaceWith(baru);
            Konten.terapkanEl(baru, d.data);
          });
        });
        if (Konten.sorotKey) Konten.sorot(Konten.sorotKey, false);
      }
      if (d.tipe === "gulir") {
        document.querySelectorAll(".bagian-aktif").forEach(x => x.classList.remove("bagian-aktif"));
        const b = [...document.querySelectorAll("[data-konten-bagian]")].find(x => x.dataset.kontenBagian === d.bagian);
        if (b) {
          b.classList.add("bagian-aktif");
          const y = b.getBoundingClientRect().top + scrollY - 70;
          scrollTo({ top: Math.max(0, y), behavior: d.halus ? "smooth" : "instant" });
        }
      }
      if (d.tipe === "sorot") Konten.sorot(d.key, true);
    });
    parent.postMessage({ sigura: true, tipe: "siap" }, location.origin);
  },

  sorotKey: null,
  sorot(key, gulir) {
    Konten.sorotKey = key;
    document.querySelectorAll(".konten-sorot").forEach(x => x.classList.remove("konten-sorot"));
    if (!key) return;
    const el = document.querySelector(`[data-konten="${CSS.escape(key)}"]`);
    if (!el) return;
    el.classList.add("konten-sorot");
    if (gulir) {
      const r = el.getBoundingClientRect();
      if (r.top < 70 || r.bottom > innerHeight) scrollTo({ top: Math.max(0, r.top + scrollY - 120), behavior: "smooth" });
    }
  }
};

// Halaman publik: langsung terapkan (window.KONTEN_DB dari /api/konten.js)
if (!document.body.dataset.kontenEditor) {
  const modePratinjau = window.parent !== window && new URLSearchParams(location.search).has("pratinjau");
  if (modePratinjau) Konten.pratinjau();   // harus sebelum terapkan: menyimpan salinan asli
  Konten.terapkan(document, window.KONTEN_DB);
}
