// =========================================================
// Halaman Konten web (khusus super admin)
//   1. Pilih halaman   2. Buka satu bagian   3. Lihat pratinjau langsung, lalu Simpan bagian itu
// Teks bawaan dibaca langsung dari file HTML halaman (atribut data-konten), jadi menambah teks
// yang bisa diedit cukup dengan menandai elemennya di HTML.
// =========================================================

const akun = wajibLogin("admin");
const $ = id => document.getElementById(id);

const HALAMAN = { index: "/", tentang: "/tentang" };
// Penjelasan singkat tiap bagian supaya admin tahu letaknya
const INFO_BAGIAN = {
  "Bagian atas (hero)": "Judul besar, tombol, dan keunggulan singkat yang pertama kali dilihat pengunjung.",
  "Cara pakai": "Langkah-langkah memakai SiGura.",
  "Kondisi yang dikenali": "Kartu penyakit yang bisa dideteksi lewat scan.",
  "Konsultasi": "Penjelasan layanan konsultasi ke ahli.",
  "Tips dan ajakan": "Tips foto dan ajakan untuk mulai scan, di bagian bawah halaman.",
  "Umum (semua halaman)": "Teks yang muncul di semua halaman, misalnya footer.",
  "Latar belakang": "Alasan SiGura dibuat dan kartu manfaatnya.",
  "Cara kerja": "Judul bagian alur cara kerja.",
  "Ajakan penutup": "Ajakan untuk mulai scan di bagian bawah halaman Tentang.",
  "Siapa yang memakai": "Peran pembudidaya dan ahli.",
  "Pertanyaan umum (FAQ)": "Daftar tanya jawab.",
  "Biaya konsultasi": "Tarif, estimasi waktu, dan ketentuan layanan validasi."
};

let tersimpan = {};        // dari database: key -> nilai
let fields = [];           // semua isian (semua halaman)
let halamanAktif = "index";
let frameSiap = false;
let layar = "laptop";

// ---------- Nilai isian ----------
// Isian daftar disimpan sebagai teks: satu baris per item, kolom dipisah " | "
function keTeks(f) {
  if (f.tipe !== "daftar") return f.input.value.replace(/\r\n/g, "\n").trim();
  return f.editor.ambil().map(b => b.map((x, i) => (i < b.length - 1 ? x.replace(/\|/g, "/") : x)).join(" | ")).join("\n");
}
function isiDari(f, teks) {
  if (f.tipe !== "daftar") { f.input.value = teks; return; }
  const n = f.kolom.length;
  f.editor.isi(String(teks || "").split("\n").filter(x => x.trim()).map(baris => {
    const p = baris.split("|").map(x => x.trim());
    return n === 1 ? [p.join(" | ")] : [...p.slice(0, n - 1), p.slice(n - 1).join(" | ")];
  }));
}
const nilaiKirim = f => { const v = keTeks(f); return !v || v === f.bawaan ? null : v; };   // null = pakai bawaan
// Nilai tersimpan yang sama persis dengan bawaan dianggap "bawaan" (tidak ditandai diubah)
const nilaiDb = f => { const v = f.key in tersimpan ? tersimpan[f.key] : null; return v == null || v === f.bawaan ? null : v; };
const berubah = f => nilaiKirim(f) !== nilaiDb(f);

// ---------- Ambil teks bawaan dari HTML ----------
async function bacaHalaman(file) {
  const res = await fetch(file, { cache: "no-store" });
  if (!res.ok) throw new Error(`Gagal membaca ${file}.`);
  return Konten.bacaBawaan(new DOMParser().parseFromString(await res.text(), "text/html"));
}

// ---------- Render bagian ----------
const ikonPanah = '<svg class="kt-panah" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

function renderBagian() {
  const box = $("kt-bagian");
  const list = fields.filter(f => f.halaman === halamanAktif);
  const grup = [];
  list.forEach(f => {
    let g = grup.find(x => x.nama === f.bagian);
    if (!g) grup.push(g = { nama: f.bagian, items: [] });
    g.items.push(f);
  });
  box.replaceChildren();
  grup.forEach((g, i) => {
    const d = document.createElement("details");
    d.className = "kt-sec";
    d.dataset.bagian = g.nama;
    d.innerHTML = `
      <summary>
        <span class="kt-no">${i + 1}</span>
        <span class="kt-sec-judul"><strong></strong><small></small></span>
        <span class="kt-chip ubah" hidden>Sudah diubah</span>
        <span class="kt-chip draf" hidden>Belum disimpan</span>
        ${ikonPanah}
      </summary>
      <div class="kt-sec-isi"></div>
      <div class="kt-sec-kaki">
        <button type="button" class="btn btn-ghost btn-sm" data-batal>Batalkan perubahan</button>
        <button type="button" class="btn btn-primary btn-sm" data-simpan>Simpan bagian ini</button>
      </div>`;
    d.querySelector("strong").textContent = g.nama;
    d.querySelector("small").textContent = INFO_BAGIAN[g.nama] || `${g.items.length} isian`;
    const isi = d.querySelector(".kt-sec-isi");
    g.items.forEach(f => isi.appendChild(f.wadah));
    d.addEventListener("toggle", () => {
      if (!d.open) return;
      g.items.forEach(f => f.editor && f.editor.ukurUlang());
      box.querySelectorAll("details[open]").forEach(x => { if (x !== d) x.open = false; });
      kirimPratinjau({ tipe: "gulir", bagian: g.nama, halus: true });
    });
    d.querySelector("[data-simpan]").addEventListener("click", () => simpan(g.items, g.nama, d.querySelector("[data-simpan]")));
    d.querySelector("[data-batal]").addEventListener("click", () => {
      g.items.forEach(f => isiDari(f, nilaiDb(f) ?? f.bawaan ?? ""));
      perbarui();
    });
    box.appendChild(d);
  });
  perbarui();
}

// Buat elemen isian untuk satu field (sekali saja; dipindah antar render)
function buatIsian(f) {
  const w = document.createElement("div");
  w.className = "kt-field";
  const id = "k-" + f.key.replace(/\./g, "-");
  w.innerHTML = `
    <div class="kt-field-top">
      <label for="${id}"></label>
      <button type="button" class="link-btn kt-reset" hidden>Kembalikan teks asli</button>
    </div>
    <p class="kt-hint" hidden></p>`;
  w.querySelector("label").textContent = f.label.replace(/\s*\(\{tarif\}.*\)$/, "");
  const top = w.querySelector(".kt-field-top");
  if (f.tipe === "daftar") {
    const el = document.createElement("div");
    el.id = id;
    top.after(el);
    const panjangTerakhir = f.kolom.length > 1 || /paragraf|jawaban|penjelasan/i.test(f.kolom[0]) ||
      String(f.bawaan || "").split("\n").some(x => x.length > 80);
    f.editor = new DaftarEditor(el, {
      kolom: f.kolom.map((label, i) => ({ label, panjang: panjangTerakhir && i === f.kolom.length - 1 })),
      tambah: "Tambah " + (f.kolom[0] || "item").toLowerCase(),
      saatUbah: () => perbarui(true),
      saatFokus: () => kirimPratinjau({ tipe: "sorot", key: f.key })
    });
  } else {
    const el = document.createElement(f.panjang ? "textarea" : "input");
    el.id = id;
    if (f.panjang) el.rows = 3;
    if (f.inputmode) el.inputMode = f.inputmode;
    if (f.placeholder) el.placeholder = f.placeholder;
    if (f.awalan) {
      const g = document.createElement("div");
      g.className = "kt-awalan";
      const s = document.createElement("span");
      s.textContent = f.awalan;
      g.append(s, el);
      top.after(g);
    } else {
      top.after(el);
    }
    f.input = el;
    el.addEventListener("input", () => perbarui(true));
    el.addEventListener("focus", () => kirimPratinjau({ tipe: "sorot", key: f.key }));
  }
  const hint = f.hint || (/\{tarif\}/.test(f.bawaan || "") ? "Tulis {tarif} untuk menampilkan tarif validasi secara otomatis." : "");
  if (hint) { const h = w.querySelector(".kt-hint"); h.textContent = hint; h.hidden = false; }
  w.querySelector(".kt-reset").addEventListener("click", () => { isiDari(f, f.bawaan); perbarui(true); });
  f.wadah = w;
  isiDari(f, nilaiDb(f) ?? f.bawaan ?? "");
}

// ---------- Status (chip, tombol, pratinjau) ----------
let jedaPratinjau = null;
function perbarui(dariKetikan) {
  fields.forEach(f => {
    f.wadah.classList.toggle("is-dirty", berubah(f));
    f.wadah.querySelector(".kt-reset").hidden = f.bawaan == null || keTeks(f) === f.bawaan || !keTeks(f) && !nilaiDb(f);
  });
  document.querySelectorAll(".kt-sec").forEach(d => {
    const items = fields.filter(f => f.halaman === halamanAktif && f.bagian === d.dataset.bagian);
    const draf = items.some(berubah);
    d.classList.toggle("is-draf", draf);
    d.querySelector(".kt-chip.draf").hidden = !draf;
    d.querySelector(".kt-chip.ubah").hidden = draf || !items.some(f => nilaiDb(f) != null);
    d.querySelector("[data-simpan]").disabled = !draf;
    d.querySelector("[data-batal]").disabled = !draf;
  });
  Object.keys({ ...HALAMAN, layanan: 1 }).forEach(h => {
    const n = fields.filter(f => f.halaman === h && berubah(f)).length;
    const tag = document.querySelector(`[data-tag-halaman="${h}"]`);
    tag.hidden = !n;
    tag.textContent = `${n} belum disimpan`;
  });
  clearTimeout(jedaPratinjau);
  jedaPratinjau = setTimeout(kirimKonten, dariKetikan ? 150 : 0);
}

// ---------- Pratinjau ----------
function dataPratinjau() {
  const data = { ...tersimpan };
  fields.forEach(f => {
    const v = nilaiKirim(f);
    if (v == null) delete data[f.key]; else data[f.key] = v;
  });
  return data;
}

function kirimPratinjau(pesan) {
  const w = $("kt-frame").contentWindow;
  if (frameSiap && w) w.postMessage({ sigura: true, ...pesan }, location.origin);
}

function kirimKonten() {
  const data = dataPratinjau();
  kirimPratinjau({ tipe: "konten", data });
  if (halamanAktif === "layanan") {
    $("pv-tarif").textContent = Konten.formatTarif(data);
    $("pv-estimasi").textContent = data["layanan.estimasi"] || bawaanLayanan["layanan.estimasi"];
    const k = (data["layanan.ketentuan"] || bawaanLayanan["layanan.ketentuan"]).split("\n").filter(Boolean);
    $("pv-ketentuan").replaceChildren(...k.map(t => { const li = document.createElement("li"); li.textContent = t; return li; }));
  }
}

window.addEventListener("message", e => {
  if (e.origin !== location.origin || !e.data || !e.data.sigura || e.data.tipe !== "siap") return;
  frameSiap = true;
  kirimKonten();
  const buka = document.querySelector(".kt-sec[open]");
  if (buka) kirimPratinjau({ tipe: "gulir", bagian: buka.dataset.bagian });
});

function ukurLayar() {
  const box = $("kt-layar"), fr = $("kt-frame");
  const lebar = layar === "hp" ? 390 : 1280;
  const skala = Math.min(1, box.clientWidth / lebar);
  fr.style.width = lebar + "px";
  fr.style.height = box.clientHeight / skala + "px";
  fr.style.transform = `scale(${skala})`;
  fr.style.left = Math.max(0, (box.clientWidth - lebar * skala) / 2) + "px";
}
new ResizeObserver(ukurLayar).observe($("kt-layar"));

document.querySelectorAll("[data-layar]").forEach(b => b.addEventListener("click", () => {
  layar = b.dataset.layar;
  document.querySelectorAll("[data-layar]").forEach(x => x.setAttribute("aria-pressed", x === b));
  ukurLayar();
}));

function bukaFrame() {
  const file = HALAMAN[halamanAktif];
  const pakaiFrame = !!file;
  $("kt-layar").hidden = !pakaiFrame;
  $("kt-pv-alat").hidden = !pakaiFrame;
  $("kt-pv-catatan").hidden = !pakaiFrame;
  $("kt-pv-layanan").hidden = pakaiFrame;
  if (!pakaiFrame) { kirimKonten(); return; }
  frameSiap = false;
  $("kt-frame").src = file + "?pratinjau=1";
  $("kt-buka").href = file;
  ukurLayar();
}

// ---------- Pilih halaman ----------
$("kt-halaman").addEventListener("click", e => {
  const b = e.target.closest("[data-halaman]");
  if (!b || b.dataset.halaman === halamanAktif) return;
  halamanAktif = b.dataset.halaman;
  $("kt-halaman").querySelectorAll("[data-halaman]").forEach(x => x.setAttribute("aria-selected", x === b));
  renderBagian();
  bukaFrame();
  const pertama = document.querySelector(".kt-sec");
  if (pertama) pertama.open = true;
});

// ---------- Simpan per bagian ----------
async function simpan(items, nama, btn) {
  const ubah = items.filter(berubah);
  if (!ubah.length) return;
  const body = Object.fromEntries(ubah.map(f => [f.key, nilaiKirim(f)]));
  btn.disabled = true;
  btn.textContent = "Menyimpan…";
  try {
    await api("/api/admin/konten", { method: "PUT", body });
    ubah.forEach(f => {
      const v = nilaiKirim(f);
      if (v == null) delete tersimpan[f.key];
      else tersimpan[f.key] = f.key === "layanan.tarif" ? v.replace(/\./g, "") : v;
    });
    Notif.sukses(`Bagian "${nama}" disimpan`, "Perubahan sudah tampil untuk semua pengunjung.");
  } catch (err) {
    Notif.error("Gagal menyimpan", err.message);
  } finally {
    btn.textContent = "Simpan bagian ini";
    perbarui();
  }
}

window.addEventListener("beforeunload", e => {
  if (fields.some(berubah)) { e.preventDefault(); e.returnValue = ""; }
});

// ---------- Mulai ----------
let bawaanLayanan = {};
async function muat() {
  const [db, ...per] = await Promise.all([api("/api/admin/konten"), ...Object.values(HALAMAN).map(bacaHalaman)]);
  tersimpan = Object.fromEntries(Object.entries(db.konten).map(([k, v]) => [k, v.nilai]));
  bawaanLayanan = db.bawaan;
  const sudah = new Set();
  Object.keys(HALAMAN).forEach((h, i) => {
    per[i].forEach(f => {
      if (sudah.has(f.key)) return;   // teks umum (footer) cukup muncul sekali
      sudah.add(f.key);
      fields.push({ ...f, halaman: h });
    });
  });
  fields.push(
    { key: "layanan.tarif", label: "Tarif validasi", bagian: "Biaya Tanya ahli", halaman: "layanan", tipe: "teks",
      awalan: "Rp", inputmode: "numeric", bawaan: db.bawaan["layanan.tarif"],
      hint: "Angka saja, misalnya 25000. Berlaku untuk pengajuan baru; transaksi yang sudah dibuat tidak berubah." },
    { key: "layanan.estimasi", label: "Estimasi waktu validasi", bagian: "Biaya Tanya ahli", halaman: "layanan", tipe: "teks",
      bawaan: db.bawaan["layanan.estimasi"] },
    { key: "layanan.ketentuan", label: "Ketentuan layanan", bagian: "Biaya Tanya ahli", halaman: "layanan", tipe: "daftar",
      kolom: ["Ketentuan"], bawaan: db.bawaan["layanan.ketentuan"] },
    { key: "layanan.kontak_email", label: "Email bantuan", bagian: "Kontak bantuan", halaman: "layanan", tipe: "teks",
      bawaan: "", hint: "Ditampilkan di halaman Lupa kata sandi. Misalnya: bantuan@sigura.id" },
    { key: "layanan.kontak_wa", label: "Nomor WhatsApp bantuan", bagian: "Kontak bantuan", halaman: "layanan", tipe: "teks",
      inputmode: "tel", bawaan: "", hint: "Angka saja, misalnya 0812 3456 7890. Kosongkan jika tidak ada." },
    { key: "layanan.tutup_pesan", label: "Tutup sementara Tanya ahli", bagian: "Ketersediaan ahli", halaman: "layanan", tipe: "teks",
      bawaan: "", hint: "Isi alasannya bila ahli berhalangan, misalnya: Ahli sedang cuti sampai 20 Desember. Selama terisi, pengguna tidak bisa mengajukan atau membayar Tanya ahli. Kosongkan untuk membuka kembali." }
  );
  fields.forEach(buatIsian);
  renderBagian();
  bukaFrame();
  const pertama = document.querySelector(".kt-sec");
  if (pertama) pertama.open = true;
  // Tautan langsung, misalnya konten.html#layanan dari peringatan di Panel admin
  const tab = document.querySelector(`[data-halaman="${location.hash.slice(1)}"]`);
  if (tab) tab.click();
}

// ---------- Riwayat perubahan ----------
const NAMA_HALAMAN = { index: "Beranda", tentang: "Tentang", layanan: "Harga & layanan" };
$("kt-btn-versi").addEventListener("click", async () => {
  const dlg = $("kt-versi");
  $("kv-isi").innerHTML = `<p class="muted">Memuat…</p>`;
  dlg.showModal();
  try {
    const rows = await api("/api/admin/versi-konten");
    $("kv-isi").innerHTML = rows.length ? rows.map(v => {
      const f = fields.find(x => x.key === v.kunci);
      const nama = f ? `${NAMA_HALAMAN[f.halaman] || f.halaman} · ${f.bagian} · ${f.label}` : v.kunci;
      const isi = v.data == null ? "(teks bawaan)" : v.data.length > 90 ? v.data.slice(0, 90) + "…" : v.data;
      return `<div class="versi-item"><span><strong>${escapeHTML(nama)}</strong>
          <small class="muted" style="display:block">Sebelum diubah ${new Date(v.waktu).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} oleh ${escapeHTML(v.oleh || "-")}</small>
          <small style="display:block">${escapeHTML(isi)}</small></span>
        <button type="button" class="btn btn-ghost btn-sm" data-pulihkan="${v.id}">Pulihkan</button></div>`;
    }).join("") : `<p class="muted">Belum ada perubahan konten yang tersimpan.</p>`;
  } catch (err) {
    $("kv-isi").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
  }
});
$("kv-x").addEventListener("click", () => $("kt-versi").close());
$("kv-isi").addEventListener("click", async e => {
  const b = e.target.closest("[data-pulihkan]");
  if (!b) return;
  if (fields.some(berubah)) return Notif.peringatan("Ada perubahan belum disimpan", "Simpan atau batalkan perubahan dulu sebelum memulihkan versi lama.");
  const ya = await Notif.konfirmasi({ judul: "Pulihkan teks ini?", ya: "Pulihkan",
    pesan: "Teks saat ini diganti dengan versi yang dipilih dan langsung tampil ke pengunjung. Teks saat ini tetap tersimpan di riwayat." });
  if (!ya) return;
  try {
    await api(`/api/admin/versi/${b.dataset.pulihkan}/pulihkan`, { method: "POST" });
    Notif.sukses("Versi dipulihkan", "Halaman dimuat ulang untuk menampilkan teks terbaru.");
    setTimeout(() => location.reload(), 900);
  } catch (err) { Notif.error("Gagal memulihkan", err.message); }
});

muat().catch(err => {
  $("kt-bagian").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
});
