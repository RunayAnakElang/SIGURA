// =========================================================
// Halaman Riwayat: ringkasan, filter, grup per tanggal,
// status konsultasi, hapus dengan urungkan
// =========================================================

wajibLogin();

const $ = id => document.getElementById(id);
let semua = [];           // data dari backend
let filterAktif = "all";
let terhapus = null;      // { entry, index } menunggu dihapus (bisa diurungkan)
let undoTimer = null;

const isBaru = r => r.konsultasi && r.konsultasi.status === "selesai" && !r.konsultasi.dibaca;
const isSehat = r => r.label === "sehat";
const belumBayar = r => r.konsultasi && r.konsultasi.status === "menunggu_bayar";
const ditanya = r => !!(r.konsultasi && r.konsultasi.status === "menunggu" && r.konsultasi.info && r.konsultasi.info.status === "diminta");

const FILTER = [
  { key: "all", label: "Semua", fn: () => true },
  { key: "sehat", label: "Sehat", fn: isSehat },
  { key: "sakit", label: "Terindikasi", fn: r => !isSehat(r) },
  { key: "konsul", label: "Tanya ahli", fn: r => !!r.konsultasi },
  { key: "baru", label: "Jawaban baru", fn: isBaru }
];

// ---------- Ringkasan ----------
function renderStats(all) {
  const set = (id, n) => ($(id).textContent = n);
  set("st-total", all.length);
  set("st-sehat", all.filter(isSehat).length);
  set("st-sakit", all.filter(r => !isSehat(r)).length);
  set("st-tunggu", all.filter(r => r.konsultasi && r.konsultasi.status === "menunggu").length);
}

// ---------- Filter ----------
function renderFilter(all) {
  $("filter").innerHTML = FILTER.map(f => {
    const n = all.filter(f.fn).length;
    if (f.key === "baru" && n === 0 && filterAktif !== "baru") return "";
    return `
      <button type="button" role="radio" data-f="${f.key}"
        aria-checked="${f.key === filterAktif}" class="${f.key === filterAktif ? "active" : ""} ${f.key === "baru" ? "is-alert" : ""}">
        ${f.label}<span>${n}</span>
      </button>`;
  }).join("");
}

$("filter").addEventListener("click", e => {
  const btn = e.target.closest("button");
  if (!btn) return;
  filterAktif = btn.dataset.f;
  render();
});

// ---------- Grup per tanggal ----------
function labelTanggal(iso) {
  const d = new Date(iso);
  const hari = new Date(); hari.setHours(0, 0, 0, 0);
  const tgl = new Date(d); tgl.setHours(0, 0, 0, 0);
  const selisih = Math.round((hari - tgl) / 86400000);
  if (selisih === 0) return "Hari ini";
  if (selisih === 1) return "Kemarin";
  return d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

function jam(iso) {
  return new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
}

// Status konsultasi dalam bentuk label berwarna
function statusKonsul(r) {
  const k = r.konsultasi;
  if (!k) return "";
  if (k.status === "menunggu_bayar") {
    const gagal = r.pembayaran && r.pembayaran.status === "gagal";
    return gagal
      ? `<span class="h-status gagal">Pembayaran gagal</span>`
      : `<span class="h-status bayar">Menunggu pembayaran</span>`;
  }
  if (ditanya(r)) return `<span class="h-status bayar">Ahli butuh info dari Anda</span>`;
  if (k.status === "menunggu") return `<span class="h-status proses"><span class="pulse"></span>Sedang diperiksa ahli</span>`;
  if (k.status === "refund") return `<span class="h-status bayar">Pengembalian dana diproses</span>`;
  if (k.status === "dibatalkan") return `<span class="h-status gagal">Dibatalkan, dana dikembalikan</span>`;
  return `<span class="h-status selesai">Hasil ahli: ${escapeHTML(namaDiagnosis(k.diagnosis))}</span>
    ${isBaru(r) ? `<span class="new-tag">Baru</span>` : ""}`;
}

function tombolUtama(r) {
  if (isBaru(r)) return ["btn-primary", "Baca jawaban"];
  if (ditanya(r)) return ["btn-primary", "Balas ahli"];
  if (belumBayar(r)) return ["btn-primary", r.pembayaran && r.pembayaran.status === "gagal" ? "Coba bayar lagi" : "Lanjutkan pembayaran"];
  return ["btn-outline", "Lihat detail"];
}

// Judul mengikuti diagnosis ahli kalau sudah dijawab
function judulItem(r) {
  const k = r.konsultasi;
  const label = k && k.status === "selesai" && k.diagnosis ? k.diagnosis : r.label;
  return label === "sehat" ? "Ikan sehat" : namaDiagnosis(label);
}

function itemHTML(r) {
  const sehat = isSehat(r);
  const yakin = (r.keyakinan && r.keyakinan.teks) || `${Math.round(r.confidence * 100)}%`;
  const dilindungi = r.konsultasi && ["menunggu", "refund"].includes(r.konsultasi.status);
  const [kelas, teks] = tombolUtama(r);
  return `
    <article class="h-item ${isBaru(r) ? "is-new" : ""} ${belumBayar(r) ? "is-bayar" : ""}" data-id="${r.id}">
      <a href="/hasil/${r.id}" class="h-thumb" tabindex="-1" aria-hidden="true">
        <img src="${r.image}" alt="" loading="lazy">
        <span class="h-thumb-tanda ${sehat ? "ok" : "sakit"}">${sehat ? "✓" : "!"}</span>
      </a>
      <div class="h-main">
        <div class="h-judul">
          <h3><a href="/hasil/${r.id}">${escapeHTML(judulItem(r))}</a></h3>
          ${r.demo ? `<span class="h-demo" title="Hasil dari mode demo, bukan model AI">demo</span>` : ""}
        </div>
        <p class="h-meta">Discan pukul ${jam(r.tanggal)} · Keyakinan model <strong class="${sehat ? "ok" : "sakit"}">${yakin}</strong></p>
        <div class="h-status-baris">${statusKonsul(r)}</div>
      </div>
      <div class="h-actions">
        <a href="/hasil/${r.id}" class="btn ${kelas} btn-sm">${teks}</a>
        ${dilindungi
          ? `<span class="icon-btn h-kunci" title="Tidak bisa dihapus selama konsultasi berbayar diproses" aria-label="Tidak bisa dihapus selama konsultasi diproses"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span>`
          : `<button type="button" class="icon-btn" data-del="${r.id}" aria-label="Hapus riwayat ini" title="Hapus">
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </button>`}
      </div>
    </article>`;
}

// Kotak "Perlu tindakan": jawaban ahli baru & pembayaran yang belum selesai
function renderTindakan(all) {
  const baru = all.filter(isBaru);
  const bayar = all.filter(belumBayar);
  const tanya = all.filter(ditanya);
  const box = $("hist-tindakan");
  const baris = [];
  if (tanya.length) baris.push(`
    <a class="hist-tindakan-item bayar" href="/hasil/${tanya[0].id}">
      <span class="hist-tindakan-ikon" aria-hidden="true">?</span>
      <span><strong>Ahli butuh info tambahan</strong><small>Balas pertanyaannya agar pemeriksaan bisa dilanjutkan.</small></span>
      <span class="hist-tindakan-aksi">Balas →</span>
    </a>`);
  if (baru.length) baris.push(`
    <a class="hist-tindakan-item baru" href="/hasil/${baru[0].id}">
      <span class="hist-tindakan-ikon" aria-hidden="true">✉</span>
      <span><strong>${baru.length} jawaban ahli baru</strong><small>Rekomendasi penanganan sudah tersedia.</small></span>
      <span class="hist-tindakan-aksi">Baca sekarang →</span>
    </a>`);
  if (bayar.length) baris.push(`
    <a class="hist-tindakan-item bayar" href="/hasil/${bayar[0].id}">
      <span class="hist-tindakan-ikon" aria-hidden="true">Rp</span>
      <span><strong>${bayar.length} pertanyaan ke ahli belum dibayar</strong><small>Selesaikan pembayaran agar ahli dapat memeriksa.</small></span>
      <span class="hist-tindakan-aksi">Lanjutkan →</span>
    </a>`);
  box.innerHTML = baris.join("");
  box.hidden = !baris.length;
}

// ---------- Render ----------
function render() {
  const all = semua;
  const ada = all.length > 0;

  renderStats(all);
  renderTindakan(all);
  $("toolbar").classList.toggle("hidden", !ada);
  $("empty").classList.toggle("hidden", ada);
  $("history-list").classList.toggle("hidden", !ada);
  if (!ada) { $("filter-empty").classList.add("hidden"); return; }

  if (!FILTER.some(f => f.key === filterAktif)) filterAktif = "all";
  renderFilter(all);

  const fn = FILTER.find(f => f.key === filterAktif).fn;
  let list = all.filter(fn).sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
  if ($("sort").value === "lama") list.reverse();

  $("filter-empty").classList.toggle("hidden", list.length > 0);

  // Kelompokkan per tanggal
  const grup = [];
  list.forEach(r => {
    const label = labelTanggal(r.tanggal);
    const last = grup[grup.length - 1];
    if (last && last.label === label) last.items.push(r);
    else grup.push({ label, items: [r] });
  });

  $("history-list").innerHTML = grup.map(g => `
    <section class="h-group">
      <h2>${g.label} <span>${g.items.length} scan</span></h2>
      <div class="h-items">${g.items.map(itemHTML).join("")}</div>
    </section>`).join("");
}

// ---------- Ambil data dari backend ----------
async function muat() {
  try {
    semua = await api("/api/scans");
    if (terhapus) semua = semua.filter(r => r.id !== terhapus.entry.id);
    render();
  } catch (err) {
    $("history-list").classList.remove("hidden");
    $("history-list").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
  }
}

// ---------- Hapus + urungkan ----------
// Item langsung hilang dari layar, tapi baru dihapus di server
// setelah 6 detik, supaya tombol "Urungkan" masih bisa dipakai.
function hapus(id) {
  if (terhapus) komitHapus();
  const index = semua.findIndex(r => String(r.id) === String(id));
  if (index === -1) return;

  const el = document.querySelector(`.h-item[data-id="${id}"]`);
  const lanjut = () => {
    terhapus = { entry: semua[index], index };
    semua.splice(index, 1);
    render();
    tampilUndo();
  };

  if (el && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.classList.add("removing");
    setTimeout(lanjut, 250);
  } else {
    lanjut();
  }
}

async function komitHapus(keepalive = false) {
  if (!terhapus) return;
  const { entry } = terhapus;
  terhapus = null;
  clearTimeout(undoTimer);
  $("undo-toast").classList.add("hidden");
  try {
    await api(`/api/scans/${entry.id}`, { method: "DELETE", keepalive });
    refreshNotif();
  } catch (err) {
    if (!keepalive) { Notif.error("Gagal menghapus", err.message); muat(); }
  }
}

function tampilUndo() {
  const t = $("undo-toast");
  t.classList.remove("hidden");
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => komitHapus(), 6000);
}

$("btn-undo").addEventListener("click", () => {
  if (!terhapus) return;
  clearTimeout(undoTimer);
  semua.splice(terhapus.index, 0, terhapus.entry);
  terhapus = null;
  $("undo-toast").classList.add("hidden");
  render();
});

// Kalau halaman ditutup sebelum 6 detik, tetap hapus
window.addEventListener("pagehide", () => komitHapus(true));

$("history-list").addEventListener("click", e => {
  const btn = e.target.closest("[data-del]");
  if (btn) hapus(btn.dataset.del);
});

$("btn-clear").addEventListener("click", async () => {
  const ya = await Notif.konfirmasi({ judul: "Hapus semua riwayat?", bahaya: true, ya: "Hapus semua",
    pesan: "Seluruh hasil scan dan jawaban ahli akan terhapus. Konsultasi berbayar yang sedang diproses tetap disimpan. Tindakan ini tidak dapat dibatalkan." });
  if (!ya) return;
  terhapus = null;
  clearTimeout(undoTimer);
  $("undo-toast").classList.add("hidden");
  try {
    const res = await api("/api/scans", { method: "DELETE" });
    if (res && res.dilewati) {
      Notif.info("Sebagian riwayat disimpan", res.message);
      muat();
    } else {
      semua = [];
      render();
      Notif.sukses("Riwayat dikosongkan", "Semua hasil scan sudah dihapus.");
    }
    refreshNotif();
  } catch (err) {
    Notif.error("Gagal menghapus", err.message);
  }
});

$("sort").addEventListener("change", render);

// Cek balasan ahli & status pembayaran tiap 30 detik, dan langsung saat kembali ke tab ini
setInterval(muat, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) muat(); });
window.addEventListener("storage", e => { if (e.key === "sigurame:bayar-selesai") muat(); });

$("history-list").innerHTML = `<p class="muted">Memuat riwayat…</p>`;
muat();
