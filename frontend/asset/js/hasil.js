// =========================================================
// Halaman Hasil: hasil scan, checklist penanganan, konsultasi
// URL: /hasil/<id scan>  (data diambil dari backend)
// =========================================================

wajibLogin();

const params = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
let entry = null;

// ---------- Hasil model ----------
// Kalau ahli sudah menjawab, judul & penanganan mengikuti diagnosis ahli
function labelAkhir(data) {
  const k = data.konsultasi;
  return k && k.status === "selesai" && PENYAKIT[k.diagnosis] ? k.diagnosis : data.label;
}

function renderHasil(data) {
  const label = labelAkhir(data);
  const dariAhli = label !== data.label || (data.konsultasi && data.konsultasi.status === "selesai");
  const dikoreksi = label !== data.label;
  const info = PENYAKIT[label];
  const sehat = label === "sehat";
  const pct = Math.round(data.confidence * 100);

  $("result").classList.remove("hidden");
  $("result-img").src = data.image;
  $("result-date").textContent = "Discan " + formatTanggal(data.tanggal);
  $("demo-badge").classList.toggle("hidden", !data.demo);

  $("status").classList.toggle("is-healthy", sehat);
  $("status").classList.toggle("is-sick", !sehat);
  $("status-title").textContent = dariAhli
    ? (sehat ? "Menurut ahli: ikan sehat" : "Menurut ahli: " + info.nama.toLowerCase())
    : (sehat ? "Ikan sehat" : "Terindikasi " + info.nama.toLowerCase());
  $("summary").textContent = info.ringkasan;
  $("model-awal").classList.toggle("hidden", !dikoreksi);
  if (dikoreksi) $("model-awal").innerHTML = `Hasil scan awal: <s>${escapeHTML(namaDiagnosis(data.label))}</s>, sudah dikoreksi ahli.`;
  $("gauge").closest(".gauge-row").classList.toggle("hidden", dikoreksi);

  // Gauge keyakinan (animasi dari 0)
  const keliling = 2 * Math.PI * 52;
  const fg = $("gauge-fg");
  fg.style.strokeDasharray = keliling;
  fg.style.strokeDashoffset = keliling;
  requestAnimationFrame(() => setTimeout(() => {
    fg.style.strokeDashoffset = keliling * (1 - data.confidence);
  }, 150));
  // Pembudidaya melihat label (bukan persen mentah) supaya tidak terkesan pasti 100%
  const yakin = data.keyakinan || { kode: pct >= 90 ? "yakin" : pct >= 70 ? "cukup" : "ragu", teks: "" };
  $("conf-text").textContent = yakin.teks || (yakin.kode === "yakin" ? "Yakin" : yakin.kode === "cukup" ? "Cukup yakin" : "Ragu");
  $("conf-text").classList.add("label-yakin");
  $("gauge").setAttribute("aria-label", `Keyakinan model: ${$("conf-text").textContent}`);
  $("conf-desc").textContent = {
    yakin: "Model yakin dengan hasil ini. Tetap bandingkan dengan gejala yang terlihat di kolam.",
    cukup: "Model cukup yakin. Bandingkan dengan gejala di kolam; pilih Tanya ahli bila ragu.",
    ragu: "Model ragu dengan hasil ini. Ambil foto ulang yang lebih jelas, atau pilih Tanya ahli agar ahli memastikan."
  }[yakin.kode];

  $("block-gejala").classList.toggle("hidden", sehat);
  $("tab-penanganan").textContent = sehat ? "Tips perawatan" : "Penanganan";
  $("saran-title").textContent = sehat ? "Tips menjaga ikan tetap sehat"
    : dariAhli ? "Langkah penanganan umum" : "Langkah penanganan awal";
  $("detail-link").textContent = sehat ? "Kenali penyakit gurame" : "Detail penyakit";
  $("detail-link").href = sehat ? "/penyakit" : "/penyakit/" + label;
  if (!sehat) $("gejala").innerHTML = (info.gejala || []).map(g => `<li>${escapeHTML(g)}</li>`).join("");

  renderJenis(info);
  // Centang tersimpan berlaku untuk daftar langkah hasil awal; kalau dikoreksi daftarnya berganti
  renderTodo(data.id, info.penanganan || [], dikoreksi ? [] : data.checklist);
}

// ---------- Jenis penyakit dalam kelas ----------
// Model hanya membedakan 3 kelas (sehat, jamur, parasit). Di sini ditampilkan
// jenis-jenis penyakit yang termasuk kelas tersebut agar pengguna bisa mencocokkan.
function renderJenis(info) {
  const ada = !!(info.jenis && info.jenis.length);
  $("jenis-chips").classList.toggle("hidden", !ada);
  $("tab-jenis").classList.toggle("hidden", !ada);
  if (!ada) return;
  $("jenis-chips").classList.remove("hidden");
  $("jenis-chips").innerHTML = `<span>Termasuk:</span>` +
    info.jenis.map((j, i) => `<button type="button" data-jenis="${i}">${escapeHTML(j.nama)}</button>`).join("");
  $("jenis-intro").textContent =
    `Model mendeteksi kelompok ${info.nama.toLowerCase()}, tapi belum bisa membedakan jenisnya. ` +
    `Bandingkan ciri berikut dengan kondisi ikan Anda, atau pilih Tanya ahli agar ahli dapat memastikannya.`;
  $("jenis-list").innerHTML = info.jenis.map((j, i) => `
    <article class="jenis-item" id="jenis-${i}">
      <h3>${escapeHTML(j.nama)}</h3>
      <p class="latin">${escapeHTML(j.latin)}</p>
      <p>${escapeHTML(j.ciri)}</p>
    </article>`).join("");
  // Tab pertama tetap "Penanganan" (paling dicari); jenis penyakit ada di tab ketiga
  $("jenis-chips").onclick = e => {
    const b = e.target.closest("[data-jenis]");
    if (!b) return;
    bukaTab("jenis");
    const el = $("jenis-" + b.dataset.jenis);
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.animate([{ boxShadow: "0 0 0 3px var(--teal)" }, { boxShadow: "0 0 0 0 transparent" }], 1400);
  };
}

function animasiAngka(el, target) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) { el.textContent = target + "%"; return; }
  const mulai = performance.now();
  const durasi = 900;
  (function tick(now) {
    const t = Math.min(1, (now - mulai) / durasi);
    el.textContent = Math.round(target * (1 - Math.pow(1 - t, 3))) + "%";
    if (t < 1) requestAnimationFrame(tick);
  })(mulai);
}

// ---------- Checklist penanganan ----------
// Centang disimpan di browser saja (catatan pribadi pengguna)
function renderTodo(id, langkah, tersimpan) {
  // Centang disimpan di server, jadi tetap ada saat pindah perangkat
  const cek = Array.isArray(tersimpan) ? tersimpan : [];

  const ul = $("penanganan");
  ul.innerHTML = langkah.map((t, i) => `
    <li>
      <label>
        <input type="checkbox" data-i="${i}" ${cek.includes(i) ? "checked" : ""}>
        <span class="box" aria-hidden="true"></span>
        <span class="txt">${escapeHTML(t)}</span>
      </label>
    </li>`).join("");

  function updateProgress() {
    const done = ul.querySelectorAll("input:checked").length;
    $("todo-bar").style.width = (done / langkah.length) * 100 + "%";
    $("todo-text").textContent = done === langkah.length
      ? "Semua langkah sudah dilakukan"
      : `${done} dari ${langkah.length} langkah selesai`;
  }

  ul.onchange = () => {
    const now = [...ul.querySelectorAll("input:checked")].map(el => Number(el.dataset.i));
    updateProgress();
    api(`/api/scans/${id}/checklist`, { method: "PUT", body: { langkah: now } })
      .catch(() => Notif.peringatan("Centang belum tersimpan", "Periksa koneksi internet Anda, lalu coba lagi."));
  };
  updateProgress();
}

// ---------- Tab ----------
function bukaTab(nama) {
  document.querySelectorAll("#result-tabs button").forEach(b => {
    b.classList.toggle("active", b.dataset.tab === nama);
    b.setAttribute("aria-selected", b.dataset.tab === nama);
  });
  document.querySelectorAll(".tab-panel").forEach(p =>
    p.classList.toggle("hidden", p.dataset.panel !== nama)
  );
}
document.querySelectorAll("#result-tabs button").forEach(btn =>
  btn.addEventListener("click", () => bukaTab(btn.dataset.tab))
);

// ---------- Konsultasi lanjutan + pembayaran ----------
// Alur sesuai Flowmap Pengajuan Validasi dan Pembayaran (SRS):
// ajukan validasi (info layanan + konfirmasi) -> pilih metode -> sistem buat transaksi
// -> payment gateway -> berhasil? (gagal: coba lagi) -> menunggu validasi -> hasil validasi
function infoBayar(p) {
  return p && p.status === "lunas"
    ? `Pembayaran lunas: ${rupiah(p.jumlah)} via ${p.metode} (${p.kode})`
    : "";
}

// Gateway aktif dari backend: "xendit" | "midtrans" | "simulasi"
const gateway = () => tarif.gateway || "simulasi";
const pakaiGateway = () => gateway() !== "simulasi";
const NAMA_GATEWAY = { xendit: "Xendit", midtrans: "Midtrans" };
let gantiMetode = false;   // pengguna klik "Ganti metode" saat tagihan masih menunggu

function renderBayar(data) {
  const p = data.pembayaran;
  // Transaksi dari gateway lain (misalnya simulasi lama) tidak dipakai lagi
  const cocok = p && (p.gateway || "simulasi") === gateway();
  const diGateway = cocok && p.status === "menunggu" && !gantiMetode;
  const nama = NAMA_GATEWAY[gateway()];
  $("pay-simulasi").classList.toggle("hidden", pakaiGateway());
  $("btn-snap").textContent = gateway() === "xendit" ? "Buka halaman pembayaran" : "Lanjutkan pembayaran";
  $("pay-midtrans").classList.toggle("hidden", !pakaiGateway());
  $("pay-gw-label").textContent = pakaiGateway() ? nama + (tarif.sandbox ? " (mode uji)" : "") : "simulasi";
  $("pay-note").textContent = !pakaiGateway()
    ? "Mode simulasi: belum terhubung ke payment gateway, tidak ada dana yang ditarik."
    : tarif.sandbox
      ? `Mode uji coba ${nama}: tidak ada uang sungguhan yang ditarik.`
      : `Pembayaran diproses aman oleh ${nama}.`;
  document.querySelectorAll(".pay-total").forEach(el => (el.textContent = rupiah(p ? p.jumlah : tarif.jumlah)));
  $("pay-pilih").classList.toggle("hidden", diGateway);
  $("pay-gateway").classList.toggle("hidden", !diGateway);
  $("pay-gagal").classList.toggle("hidden", !(p && p.status === "gagal"));
  if (p && p.status === "gagal") {
    $("pay-gagal").textContent = `Pembayaran gagal (${p.kode}). Silakan pilih metode dan coba lagi.`;
  }
  if (diGateway) {
    $("pay-kode").textContent = p.kode;
    $("pay-metode").textContent = p.metode;
  }
}

function sisaWaktu(iso) {
  const ms = new Date(iso) - Date.now();
  if (!isFinite(ms)) return "kurang dari 24 jam";
  const menit = Math.max(0, Math.ceil(ms / 60000));
  const j = Math.floor(menit / 60), m = menit % 60;
  return j ? `${j} jam${m ? " " + m + " menit" : ""}` : `${m} menit`;
}

// Hitung mundur batas jawaban berjalan tiap 30 detik
function teksBatas(k) {
  if (!k.batas || isNaN(new Date(k.batas))) return `<span aria-hidden="true">⏱</span><span>Ahli menjawab paling lambat <strong>24 jam</strong> setelah pembayaran.</span>`;
  return `<span aria-hidden="true">⏱</span><span>Paling lambat dijawab <strong>${formatTanggal(k.batas)}</strong> · sisa <strong class="batas-sisa">${sisaWaktu(k.batas)}</strong></span>`;
}
setInterval(() => {
  const k = entry && entry.konsultasi;
  if (!k || k.status !== "menunggu" || !k.batas || (k.info && k.info.status === "diminta")) return;
  if (new Date(k.batas) <= Date.now()) { k.lewatBatas = true; renderKonsul(entry); return; }
  const el = document.querySelector("#batas-jawab .batas-sisa");
  if (el) el.textContent = sisaWaktu(k.batas);
}, 30000);

async function kirimInfo(e) {
  e.preventDefault();
  const jawab = $("info-jawab").value.trim();
  if (!jawab) {
    tandaiPerlu($("info-jawab"), $("info-msg"), "Tulis dulu jawaban untuk ahli.");
    return $("info-jawab").focus();
  }
  const form = new FormData();
  form.append("jawaban", jawab);
  const f = $("info-foto").files[0];
  if (f) form.append("file", typeof kompres === "function" ? await kompres(f) : f);
  const btn = $("btn-info-kirim");
  btn.disabled = true;
  btn.textContent = "Mengirim…";
  try {
    entry = await api(`/api/scans/${entry.id}/info`, { method: "POST", form, timeout: 45000 });
    $("info-msg").innerHTML = "";
    $("info-jawab").value = "";
    $("info-foto").value = "";
    tampilkan();
    refreshNotif();
    Notif.sukses("Jawaban terkirim", "Ahli akan melanjutkan pemeriksaan. Batas waktu 24 jam berjalan lagi.");
  } catch (err) {
    $("info-msg").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Kirim jawaban ke ahli";
  }
}

// Gambar ulang seluruh halaman dari data terbaru
function tampilkan() {
  renderHasil(entry);
  renderKonsul(entry);
}

function renderKonsul(data) {
  const k = data.konsultasi;
  const status = k ? k.status : "belum";
  $("konsul-belum").classList.toggle("hidden", status !== "belum");
  $("konsul-bayar").classList.toggle("hidden", status !== "menunggu_bayar");
  $("konsul-menunggu").classList.toggle("hidden", status !== "menunggu");
  $("konsul-selesai").classList.toggle("hidden", status !== "selesai");
  $("konsul-refund").classList.toggle("hidden", status !== "refund");
  $("konsul-batal").classList.toggle("hidden", status !== "dibatalkan");
  $("konsul").classList.toggle("is-done", status === "selesai");

  // Pertanyaan ahli (butuh balasan pengguna) dipindah ke paling atas supaya langsung terlihat.
  // Jawaban ahli tetap di kolom kanan, bersebelahan dengan kartu Penanganan.
  const diAtas = status === "menunggu" && k.info && k.info.status === "diminta";
  const kartu = $("konsul");
  if (diAtas && kartu.parentElement !== $("sorot")) $("sorot").appendChild(kartu);
  if (!diAtas && kartu.parentElement === $("sorot")) document.querySelector(".result-side").appendChild(kartu);
  $("result-body").classList.toggle("satu", diAtas);

  if (!k) return;

  if (status === "menunggu_bayar") {
    renderBayar(data);
    return;
  }

  if (status === "menunggu") {
    const tanya = k.info && k.info.status === "diminta";
    $("menunggu-pill").textContent = tanya ? "Ahli menunggu jawaban Anda" : "Menunggu jawaban ahli";
    $("menunggu-judul").textContent = tanya ? "Ahli butuh info tambahan" : "Pembayaran berhasil";
    $("menunggu-teks").classList.toggle("hidden", tanya);
    $("batas-jawab").innerHTML = tanya
      ? `<span aria-hidden="true">⏸</span><span>Batas 24 jam <strong>dijeda</strong> sampai Anda membalas.</span>`
      : k.lewatBatas
        ? `<span aria-hidden="true">⏱</span><span>Batas jawaban <strong>${formatTanggal(k.batas)}</strong> sudah lewat.</span>`
        : teksBatas(k);
    $("info-form").classList.toggle("hidden", !tanya);
    if (tanya) {
      $("info-pertanyaan").textContent = k.info.tanya;
      $("info-oleh").textContent = `Dari ${k.info.oleh || "ahli"} · ${formatTanggal(k.info.tanyaWaktu)}`;
    }
    const sudah = k.info && k.info.status === "dijawab";
    $("info-terkirim").classList.toggle("hidden", !sudah);
    if (sudah) $("info-terkirim").innerHTML = `<strong>Jawaban Anda sudah terkirim ke ahli.</strong><br>${escapeHTML(k.info.jawab)}`;
    $("konsul-sent").textContent = "";
    $("konsul-lunas").textContent = infoBayar(data.pembayaran);
    $("konsul-refund-ajak").classList.toggle("hidden", !k.lewatBatas);
    return;
  }
  if (status === "refund") {
    $("refund-info").textContent = data.pembayaran ? `Kode transaksi ${data.pembayaran.kode} · ${rupiah(data.pembayaran.jumlah)}` : "";
    return;
  }
  if (status === "dibatalkan") return;

  $("v-bayar").textContent = infoBayar(data.pembayaran);

  const sehat = k.diagnosis === "sehat";
  $("v-diagnosis").textContent = namaDiagnosis(k.diagnosis);
  $("v-diagnosis").className = sehat ? "text-healthy" : "text-sick";
  $("v-keparahan").textContent = KEPARAHAN[k.keparahan] || "-";
  $("v-keparahan").dataset.tingkat = k.keparahan || "";
  $("v-keparahan-box").classList.toggle("hidden", sehat);
  const nama = namaPendek(k.validator || "Ahli SiGura");
  $("v-nama").textContent = nama;
  $("v-av").textContent = (typeof inisial === "function" ? inisial(nama) : nama.charAt(0)).slice(0, 2);
  $("v-spesialisasi").textContent = k.validatorSpesialisasi || "Ahli kesehatan ikan";
  // Saran ahli ditulis per baris ("1. ...") -> tampil sebagai langkah bernomor
  const baris = String(k.pesan || "").split(/\n+/).map(t => t.replace(/^\s*(\d+[.)]|[-•*])\s*/, "").trim()).filter(Boolean);
  const berlangkah = baris.length > 1;
  $("v-langkah").innerHTML = berlangkah ? baris.map(t => `<li>${escapeHTML(t)}</li>`).join("") : "";
  $("v-langkah").classList.toggle("hidden", !berlangkah);
  $("v-pesan").classList.toggle("hidden", berlangkah);
  $("v-pesan").textContent = k.pesan;
  $("v-tanggal").textContent = "Dijawab " + formatTanggal(k.divalidasi) +
    (k.diperbarui ? ` · diperbarui ${formatTanggal(k.diperbarui)}` : "");

  const dikoreksi = k.diagnosis !== data.label;
  $("v-koreksi").classList.toggle("hidden", !dikoreksi);
  if (dikoreksi) {
    $("v-koreksi").textContent =
      `Hasil scan awal "${namaDiagnosis(data.label)}" dikoreksi ahli menjadi "${namaDiagnosis(k.diagnosis)}". Ikuti saran di bawah ini.`;
  }

  // Tandai balasan sudah dibaca
  if (!k.dibaca) {
    k.dibaca = true;
    api(`/api/scans/${data.id}/dibaca`, { method: "PATCH" })
      .then(() => refreshNotif())
      .catch(() => {});
  }
}

// Beri tahu pengguna kalau status pembayaran berubah
function beritahuBayar(sebelum, sesudah) {
  const st = e => (e && e.pembayaran ? e.pembayaran.status : null);
  if (st(sebelum) === st(sesudah)) return;
  if (st(sesudah) === "lunas") {
    Notif.sukses("Pembayaran berhasil", "Ahli akan menjawab maksimal 24 jam lagi. Kami mengirim email saat jawaban tersedia.", { durasi: 7000 });
  } else if (st(sesudah) === "gagal") {
    Notif.error("Pembayaran gagal", "Transaksi dibatalkan atau kedaluwarsa. Silakan pilih metode dan coba lagi.");
  }
}

// Info layanan dari backend (harga, estimasi waktu, ketentuan)
let tarif = { jumlah: 25000 };
async function muatTarif() {
  try {
    tarif = await api("/api/tarif");
    $("tarif-text").textContent = rupiah(tarif.jumlah);
    $("estimasi-text").textContent = tarif.estimasi;
    $("ketentuan-list").innerHTML = tarif.ketentuan.map(t => `<li>${escapeHTML(t)}</li>`).join("");
    $("btn-konsul").textContent = `Tanya ahli · ${rupiah(tarif.jumlah)}`;
    // Ahli berhalangan: tombol disembunyikan, tampilkan pesan dari admin
    if (tarif.tutup) {
      $("btn-konsul").classList.add("hidden");
      $("konsul-form").classList.add("hidden");
      const info = document.createElement("p");
      info.className = "konsul-tutup";
      info.textContent = "Tanya ahli sedang ditutup sementara. " + tarif.tutup;
      $("btn-konsul").after(info);
      const btnBayar = $("btn-lanjut-bayar");
      if (btnBayar) btnBayar.disabled = true;
    }
  } catch {}
}

// Tandai isian yang belum diisi: kotak isian disorot + pesan kecil (bukan kotak merah besar di atas tombol)
function tandaiPerlu(el, wadahPesan, teks) {
  el.classList.remove("perlu"); void el.offsetWidth; el.classList.add("perlu");
  wadahPesan.innerHTML = `<p class="setuju-pesan">${teks}</p>`;
  const bersih = () => { el.classList.remove("perlu"); if (wadahPesan.querySelector(".setuju-pesan")) wadahPesan.innerHTML = ""; };
  el.addEventListener("input", bersih, { once: true });
  el.addEventListener("change", bersih, { once: true });
}

// Persetujuan dicentang: hapus tanda peringatan
$("konsul-setuju").addEventListener("change", e => {
  if (!e.target.checked) return;
  e.target.closest(".setuju").classList.remove("perlu");
  if ($("konsul-msg").querySelector(".setuju-pesan")) $("konsul-msg").innerHTML = "";
});

// Langkah 1: konfirmasi pengajuan validasi
async function kirimKonsul(e) {
  e.preventDefault();
  if (!$("konsul-setuju").checked) {
    // Tandai langsung di kotak persetujuan (bukan kotak merah besar di atas tombol)
    const baris = $("konsul-setuju").closest(".setuju");
    baris.classList.remove("perlu"); void baris.offsetWidth; baris.classList.add("perlu");
    $("konsul-msg").innerHTML = `<p class="setuju-pesan">Centang dulu persetujuan di atas untuk melanjutkan.</p>`;
    $("konsul-setuju").focus();
    return;
  }
  const btn = $("konsul-form").querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = "Memproses…";
  try {
    entry = await api(`/api/scans/${entry.id}/konsultasi`, {
      method: "POST", body: { catatan: $("konsul-note").value.trim() }
    });
    renderKonsul(entry);
    Notif.sukses("Pertanyaan disiapkan", "Langkah terakhir: pilih metode pembayaran.");
  } catch (err) {
    $("konsul-msg").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
  } finally {
    btn.disabled = false;
    btn.textContent = "Lanjut ke pembayaran";
  }
}

// Langkah 2: pilih metode -> sistem membuat transaksi
// ---------- Midtrans Snap ----------
function muatSnap() {
  if (window.snap) return Promise.resolve();
  if (muatSnap.p) return muatSnap.p;
  muatSnap.p = new Promise((ok, gagal) => {
    const sc = document.createElement("script");
    sc.src = tarif.midtrans.snapJs;
    sc.dataset.clientKey = tarif.midtrans.clientKey;
    sc.onload = ok;
    sc.onerror = () => { muatSnap.p = null; gagal(new Error("Gagal memuat halaman pembayaran Midtrans. Periksa koneksi internet.")); };
    document.head.appendChild(sc);
  });
  return muatSnap.p;
}

function menungguGateway() {
  const p = entry && entry.pembayaran;
  return pakaiGateway() && entry.konsultasi && entry.konsultasi.status === "menunggu_bayar"
    && p && p.gateway === gateway() && p.status === "menunggu";
}

// Buka halaman/popup pembayaran sesuai gateway
// Pesan di kotak status pembayaran (satu tempat, tidak menumpuk)
function pesanBayar(html, gagal = false, judul) {
  $("pay-mt-msg").innerHTML = html;
  $("pay-tunggu").classList.toggle("gagal", gagal);
  $("pay-tunggu-judul").textContent = judul || (gagal ? "Terjadi kendala" : "Menunggu pembayaran Anda");
}

// Xendit: halaman bayar dibuka di TAB BARU supaya halaman SiGura tetap terbuka.
// Tab disiapkan langsung saat tombol diklik (kalau dibuka setelah menunggu server, browser memblokirnya).
let tabBayar = null;
function siapkanTabBayar() {
  try {
    tabBayar = window.open("", "sigura-bayar");
    if (tabBayar) {
      tabBayar.document.write(`<title>Membuka pembayaran…</title><p style="font:16px system-ui;padding:2rem;color:#15395d">Membuka halaman pembayaran…</p>`);
      tabBayar.opener = null;   // halaman pihak luar tidak boleh mengendalikan tab SiGura
    }
  } catch { tabBayar = null; }
}

function bukaTabXendit(url) {
  if (!url) return;
  if (tabBayar && !tabBayar.closed) { tabBayar.location.href = url; tabBayar.focus(); }
  else {
    tabBayar = window.open(url, "sigura-bayar");
    if (!tabBayar) {   // popup diblokir: tampilkan tautan biasa
      pesanBayar(`Browser memblokir tab baru. <a href="${escapeHTML(url)}" target="_blank" rel="noopener">Buka halaman pembayaran</a>.`);
      return;
    }
  }
  pesanBayar("Halaman pembayaran terbuka di tab baru. Selesaikan pembayaran di sana; halaman ini diperbarui otomatis.");
}

async function bukaPembayaran() {
  const p = entry.pembayaran || {};
  if (gateway() === "xendit") { bukaTabXendit(p.urlBayar); return; }
  const token = p.snapToken;
  if (!token) return;
  pesanBayar("Status diperbarui secara otomatis.");
  try {
    await muatSnap();
  } catch (err) {
    pesanBayar(escapeHTML(err.message), true);
    return;
  }
  // Apa pun hasilnya di popup, status asli selalu dicek ke server (bukan dipercaya dari browser)
  const selesai = () => cekBayar(true);
  window.snap.pay(token, { onSuccess: selesai, onPending: selesai, onError: selesai, onClose: selesai });
}

async function cekBayar(diam = false) {
  const btn = $("btn-cek-bayar");
  btn.disabled = true;
  try {
    const baru = await api(`/api/scans/${entry.id}/cek-bayar`, { method: "POST" });
    beritahuBayar(entry, baru);
    entry = baru;
    renderKonsul(entry);
    const p = entry.pembayaran;
    if (!diam && p && p.status === "menunggu" && entry.konsultasi.status === "menunggu_bayar") {
      pesanBayar("Pembayaran belum diterima. Selesaikan pembayaran, lalu periksa kembali.", false, "Belum ada pembayaran masuk");
    }
  } catch (err) {
    pesanBayar(escapeHTML(err.message), true);
  } finally {
    btn.disabled = false;
  }
}

async function lanjutBayar() {
  const pilih = document.querySelector('input[name="metode"]:checked');
  if (!pilih) {
    const pilihan = document.querySelector(".pay-methods");
    tandaiPerlu(pilihan, $("pay-msg"), "Pilih salah satu metode pembayaran di atas.");
    pilihan.scrollIntoView({ behavior: "smooth", block: "center" });
    return;
  }
  $("pay-msg").innerHTML = "";
  const btn = $("btn-lanjut-bayar");
  btn.disabled = true;
  if (gateway() === "xendit") siapkanTabBayar();
  try {
    entry = await api(`/api/scans/${entry.id}/transaksi`, { method: "POST", body: { metode: pilih.value } });
    gantiMetode = false;
    renderKonsul(entry);
    if (pakaiGateway() && entry.konsultasi.status === "menunggu_bayar") bukaPembayaran();
  } catch (err) {
    if (tabBayar && !tabBayar.closed) tabBayar.close();
    $("pay-msg").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
  } finally {
    btn.disabled = false;
  }
}

// Langkah 3: payment gateway (simulasi) -> berhasil / gagal
async function prosesBayar(hasil) {
  const ok = $("btn-bayar-ok"), gagal = $("btn-bayar-gagal");
  ok.disabled = gagal.disabled = true;
  ok.textContent = "Memproses pembayaran…";
  try {
    const [res] = await Promise.all([
      api(`/api/scans/${entry.id}/bayar`, { method: "POST", body: { hasil } }),
      new Promise(r => setTimeout(r, 1200)) // jeda supaya terasa seperti proses di gateway
    ]);
    beritahuBayar(entry, res);
    entry = res;
    renderKonsul(entry);
  } catch (err) {
    Notif.error("Pembayaran gagal diproses", err.message);
  } finally {
    ok.disabled = gagal.disabled = false;
    ok.textContent = "Bayar";
  }
}

async function ajukanRefund() {
  const ya = await Notif.konfirmasi({ judul: "Ajukan pengembalian dana?", ya: "Ajukan pengembalian dana",
    pesan: "Pertanyaan ini ditarik dari antrian ahli dan admin akan mengembalikan dana Anda secara penuh." });
  if (!ya) return;
  try {
    entry = await api(`/api/scans/${entry.id}/refund`, { method: "POST", body: {} });
    renderKonsul(entry);
    Notif.sukses("Pengajuan terkirim", "Admin akan memproses pengembalian dana dan mengabari Anda lewat email.");
  } catch (err) { Notif.error("Pengajuan gagal", err.message); }
}

function pasangEvent() {
  $("btn-refund").addEventListener("click", ajukanRefund);
  $("info-form").addEventListener("submit", kirimInfo);
  $("btn-snap").addEventListener("click", bukaPembayaran);
  $("btn-cek-bayar").addEventListener("click", () => cekBayar());
  $("btn-ganti-metode").addEventListener("click", () => { gantiMetode = true; renderKonsul(entry); });
  $("btn-konsul").addEventListener("click", () => {
    $("btn-konsul").classList.add("hidden");
    $("konsul-form").classList.remove("hidden");
    $("konsul-note").focus();
  });
  $("btn-konsul-batal").addEventListener("click", () => {
    $("konsul-form").classList.add("hidden");
    $("btn-konsul").classList.remove("hidden");
    $("konsul-msg").innerHTML = "";
  });
  $("konsul-setuju").addEventListener("change", () => ($("konsul-msg").innerHTML = ""));
  $("konsul-form").addEventListener("submit", kirimKonsul);
  $("btn-lanjut-bayar").addEventListener("click", lanjutBayar);
  $("btn-bayar-ok").addEventListener("click", () => prosesBayar("berhasil"));
  $("btn-bayar-gagal").addEventListener("click", () => prosesBayar("gagal"));
  document.querySelectorAll('input[name="metode"]').forEach(r =>
    r.addEventListener("change", () => ($("pay-msg").innerHTML = ""))
  );

  // Hitung karakter catatan
  $("konsul-note").addEventListener("input", e => {
    $("note-count").textContent = `${e.target.value.length}/500`;
  });

  // Tag cepat: klik untuk menambahkan ke catatan
  $("quick-tags").addEventListener("click", e => {
    const btn = e.target.closest("button");
    if (!btn) return;
    const note = $("konsul-note");
    const teks = btn.textContent;
    if (!note.value.includes(teks)) {
      note.value = (note.value.trim() ? note.value.trim() + ". " : "") + teks;
      btn.classList.add("used");
      note.dispatchEvent(new Event("input"));
    }
  });

  // Selama tagihan menunggu, cek status tiap 5 detik
  setInterval(() => {
    if (menungguGateway()) cekBayar(true);
  }, 5000);
  // Langsung cek saat pengguna kembali ke tab ini
  document.addEventListener("visibilitychange", () => { if (!document.hidden && menungguGateway()) cekBayar(true); });
  // Tab Xendit selesai (halaman bayar-selesai.html memberi sinyal lewat localStorage)
  window.addEventListener("storage", e => {
    if (e.key === "sigurame:bayar-selesai" && menungguGateway()) cekBayar(true);
  });

  // Selama menunggu validator, cek balasan tiap 30 detik
  setInterval(async () => {
    if (!entry.konsultasi || entry.konsultasi.status !== "menunggu") return;
    try {
      const baru = await api("/api/scans/" + entry.id);
      const berubah = JSON.stringify(baru.konsultasi) !== JSON.stringify(entry.konsultasi);
      entry = baru;
      if (berubah) {
        tampilkan();
        if (entry.konsultasi.status === "selesai") {
          Notif.sukses("Ahli sudah menjawab", "Jawabannya ada di bagian paling atas halaman ini.");
          scrollTo({ top: 0, behavior: "smooth" });
        }
      }
    } catch {}
  }, 30000);
}

// ---------- Mulai ----------
(async function mulai() {
  const id = idDariAlamat();
  try {
    entry = id ? await api("/api/scans/" + encodeURIComponent(id)) : null;
  } catch (err) {
    entry = null;
    $("no-result").querySelector("p").textContent = err.message;
  }

  if (!entry || !PENYAKIT[entry.label]) {
    $("no-result").classList.remove("hidden");
    return;
  }
  await muatTarif();   // perlu tahu dulu: Xendit, Midtrans, atau simulasi
  tampilkan();
  pasangEvent();
  if (menungguGateway()) cekBayar(true);   // misalnya baru kembali dari halaman bayar Xendit
})();
