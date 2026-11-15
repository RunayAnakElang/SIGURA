// =========================================================
// Editor daftar: tiap item punya kotak isian sendiri + tombol tambah / hapus / geser.
// Dipakai di halaman Konten web (FAQ, tim, langkah, ...) dan Panel admin (gejala, penanganan, ...).
//
//   const ed = new DaftarEditor(elemen, {
//     kolom: [{ label: "Pertanyaan" }, { label: "Jawaban", panjang: true }],
//     tambah: "Tambah pertanyaan",
//     saatUbah: () => { ... }
//   });
//   ed.isi([["Apa itu?", "Itu ..."], ...]);   ed.ambil()  -> [["Apa itu?", "Itu ..."], ...]
// =========================================================
class DaftarEditor {
  constructor(el, opsi) {
    this.el = el;
    this.kolom = opsi.kolom;
    this.saatUbah = opsi.saatUbah || (() => {});
    this.saatFokus = opsi.saatFokus || (() => {});
    el.classList.add("de");
    if (this.kolom.length === 1) el.classList.add("de-satu");
    el.innerHTML = `
      <ol class="de-list"></ol>
      <p class="de-kosong" hidden>Belum ada item.</p>
      <button type="button" class="de-tambah">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
        <span></span>
      </button>`;
    el.querySelector(".de-tambah span").textContent = opsi.tambah || "Tambah item";
    this.list = el.querySelector(".de-list");

    el.querySelector(".de-tambah").addEventListener("click", () => {
      const li = this.baris(this.kolom.map(() => ""));
      this.list.appendChild(li);
      this.segarkan();
      li.querySelector("input, textarea").focus();
      this.saatUbah();
    });
    el.addEventListener("input", e => {
      if (e.target.tagName === "TEXTAREA") this.tinggiOtomatis(e.target);
      this.saatUbah();
    });
    el.addEventListener("focusin", () => this.saatFokus());
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-aksi]");
      if (!b) return;
      const li = b.closest("li");
      if (b.dataset.aksi === "hapus") li.remove();
      if (b.dataset.aksi === "naik" && li.previousElementSibling) li.previousElementSibling.before(li);
      if (b.dataset.aksi === "turun" && li.nextElementSibling) li.nextElementSibling.after(li);
      this.segarkan();
      this.saatUbah();
      if (b.dataset.aksi !== "hapus" && document.body.contains(b)) b.focus();
    });
  }

  baris(nilai) {
    const li = document.createElement("li");
    li.className = "de-item";
    const ikon = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    li.innerHTML = `
      <span class="de-no" aria-hidden="true"></span>
      <div class="de-isi"></div>
      <div class="de-aksi">
        <button type="button" data-aksi="naik" title="Geser ke atas" aria-label="Geser ke atas">${ikon('<path d="M6 15l6-6 6 6"/>')}</button>
        <button type="button" data-aksi="turun" title="Geser ke bawah" aria-label="Geser ke bawah">${ikon('<path d="M6 9l6 6 6-6"/>')}</button>
        <button type="button" data-aksi="hapus" class="de-hapus" title="Hapus" aria-label="Hapus item">${ikon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>')}</button>
      </div>`;
    const isi = li.querySelector(".de-isi");
    this.kolom.forEach((k, i) => {
      const lab = document.createElement("label");
      const sp = document.createElement("span");
      sp.textContent = k.label;
      const inp = document.createElement(k.panjang ? "textarea" : "input");
      if (k.panjang) inp.rows = 2;
      if (k.placeholder) inp.placeholder = k.placeholder;
      inp.value = nilai[i] || "";
      lab.append(sp, inp);
      if (this.kolom.length === 1) sp.className = "visually-hidden";
      isi.appendChild(lab);
    });
    return li;
  }

  tinggiOtomatis(t) {
    if (!t.offsetParent) return;   // belum terlihat: tinggi belum bisa diukur
    t.style.height = "auto";
    t.style.height = t.scrollHeight + 2 + "px";
  }

  segarkan() {
    const items = [...this.list.children];
    items.forEach((li, i) => {
      li.querySelector(".de-no").textContent = i + 1;
      li.querySelector('[data-aksi="naik"]').disabled = i === 0;
      li.querySelector('[data-aksi="turun"]').disabled = i === items.length - 1;
    });
    this.el.querySelector(".de-kosong").hidden = items.length > 0;
  }

  isi(baris) {
    this.list.replaceChildren(...(baris || []).map(b => this.baris(b)));
    this.segarkan();
    requestAnimationFrame(() => this.ukurUlang());
  }

  // Panggil setelah editor terlihat (misalnya setelah dialog / bagian dibuka)
  ukurUlang() {
    this.list.querySelectorAll("textarea").forEach(t => this.tinggiOtomatis(t));
  }

  // Item kosong dibuang. Baris baru di dalam isian diganti spasi.
  ambil() {
    return [...this.list.children]
      .map(li => [...li.querySelectorAll("input, textarea")].map(x => x.value.replace(/\s*\n\s*/g, " ").trim()))
      .filter(b => b.some(Boolean));
  }
}
