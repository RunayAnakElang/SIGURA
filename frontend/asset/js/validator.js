// =========================================================
// Halaman Validator: antrian, detail, validasi + data contoh
// =========================================================

const akun = wajibLogin("validator");

const $ = id => document.getElementById(id);
const NAMA_KEY = "sigurame:nama-validator";
const KATA_MENDESAK = ["mati", "menyebar", "semua ikan", "banyak ikan"];

let tabAktif = "menunggu";
let dipilih = null;
let data = [];            // semua konsultasi dari backend

// ---------------------------------------------------------
// Utilitas
// ---------------------------------------------------------
// Pilihan diagnosis (dipakai kalau validator mengoreksi hasil model).
// Hanya label yang dipakai model: sehat, jamur, parasit. Penyakit lain cukup di ensiklopedia.
$("diag-chips").innerHTML =
  KELAS_SCAN.map(k => `<button type="button" role="radio" aria-checked="false" data-diag="${escapeHTML(k)}">${escapeHTML(namaDiagnosis(k))}</button>`).join("");

// Nama jawaban selalu nama akun (server juga memakai nama akun), diubah lewat halaman Profil
function namaValidator() { return akun.nama || ""; }
function sapa() {
  const n = namaValidator();
  $("val-greet").textContent = n ? `Selamat datang, ${n.split(",")[0]}` : "Selamat datang";
  $("ttd-nama").textContent = n || "-";
}
sapa();

// Mode pengembangan? (tombol "Muat data contoh" hanya muncul di lokal)
let modeDev = false;
fetch(API_BASE + "/api/health").then(r => r.json()).then(h => { modeDev = !!h.dev; renderQueue(); }).catch(() => {});

const pengguna = r => (r.konsultasi && r.konsultasi.pengguna) || { nama: "Pengguna SiGura", lokasi: "" };
// Sudah lebih dari 24 jam sejak dibayar dan belum dijawab (batas layanan)
const isTerlambat = r => !!(r.konsultasi && r.konsultasi.status === "menunggu" && r.konsultasi.lewatBatas);
const isDijeda = r => !!(r.konsultasi && r.konsultasi.status === "menunggu" && r.konsultasi.dijeda);
const sisaMenit = r => r.konsultasi.batas ? Math.round((new Date(r.konsultasi.batas) - Date.now()) / 60000) : null;

// Hitung mundur batas 24 jam: hijau > 6 jam, oranye <= 6 jam, merah <= 2 jam / lewat
function labelSisa(r) {
  if (isDijeda(r)) return `<span class="vq-sisa jeda" title="Menunggu jawaban pembudidaya, batas waktu dijeda">⏸ Dijeda</span>`;
  const m = sisaMenit(r);
  if (m == null) return "";
  if (m <= 0) return `<span class="vq-sisa lewat" title="Pembudidaya berhak meminta pengembalian dana">Lewat batas ${Math.ceil(-m / 60)} jam</span>`;
  const j = Math.floor(m / 60), teks = j ? `${j} j ${m % 60} m` : `${m} m`;
  return `<span class="vq-sisa ${m <= 120 ? "kritis" : m <= 360 ? "dekat" : ""}" title="Sisa waktu sebelum batas 24 jam">Sisa ${teks}</span>`;
}
const isMendesak = r => {
  const note = ((r.konsultasi && r.konsultasi.catatanUser) || "").toLowerCase();
  return r.konsultasi && r.konsultasi.status === "menunggu" && KATA_MENDESAK.some(k => note.includes(k));
};

function semuaKonsul() { return data; }

// ---------- Klaim: siapa yang sedang menangani ----------
// Validator lain tidak bisa menjawab konsultasi yang sedang kamu tangani (dan sebaliknya).
const klaimSaya = r => !!(r && r.konsultasi.klaim && r.konsultasi.klaim.id === akun.id);
const klaimOrangLain = r => !!(r && r.konsultasi.klaim && r.konsultasi.klaim.id !== akun.id);
const jawabanOrangLain = r => !!(r && r.konsultasi.status === "selesai" && r.konsultasi.validatorId !== akun.id);
const namaDepan = n => String(n || "validator lain").split(",")[0];
const entriDipilih = () => data.find(x => String(x.id) === String(dipilih));
let formKotor = false;          // validator sudah mulai mengisi jawaban
let klaimJalan = null;          // permintaan klaim yang sedang berjalan

function gantiEntri(r) { data = data.map(x => (x.id === r.id ? r : x)); }

// Klaim otomatis saat validator mulai mengisi jawaban
async function pastikanKlaim() {
  formKotor = true;
  const r = entriDipilih();
  if (!r || r.konsultasi.status !== "menunggu" || klaimSaya(r)) return true;
  if (klaimJalan) return klaimJalan;
  klaimJalan = api(`/api/scans/${r.id}/klaim`, { method: "POST" })
    .then(baru => { gantiEntri(baru); renderQueue(); terapkanKunci(baru); return true; })
    .catch(async err => {
      Notif.peringatan("Konsultasi tidak dapat diambil", err.message);
      await muat();
      terapkanKunci(entriDipilih());
      return false;
    })
    .finally(() => (klaimJalan = null));
  return klaimJalan;
}

async function lepasKlaim(id, diam = false) {
  try {
    const baru = await api(`/api/scans/${id}/klaim`, { method: "DELETE" });
    gantiEntri(baru);
    renderQueue();
    if (String(id) === String(dipilih)) terapkanKunci(baru);
    if (!diam) Notif.info("Konsultasi dilepaskan", "Validator lain sekarang dapat menjawabnya.");
  } catch {}
}

// Kunci / buka form sesuai status klaim dan tampilkan penjelasannya
function terapkanKunci(r) {
  if (!r) return;
  const k = r.konsultasi;
  const kunci = klaimOrangLain(r) || jawabanOrangLain(r);
  const box = $("d-kunci");
  let teks = "", jenis = "";
  if (klaimOrangLain(r)) {
    jenis = "lain";
    teks = `Sedang ditangani <strong>${escapeHTML(namaDepan(k.klaim.nama))}</strong> sejak ${waktuRelatif(k.klaim.sejak)}. Silakan pilih konsultasi lain. Jika tidak ada aktivitas selama 30 menit, konsultasi ini akan terbuka kembali secara otomatis.`;
  } else if (jawabanOrangLain(r)) {
    jenis = "lain";
    teks = `Sudah dijawab oleh <strong>${escapeHTML(namaDepan(k.validator))}</strong>. Hanya validator tersebut yang dapat mengubahnya.`;
  }
  box.className = "vd-kunci " + jenis + (teks ? "" : " hidden");
  $("d-kunci-teks").innerHTML = teks;
  $("d-klaim-saya").classList.toggle("hidden", !(klaimSaya(r) && k.status === "menunggu"));
  $("validasi-form").classList.toggle("terkunci", kunci);
  $("validasi-form").querySelectorAll("input, textarea, button").forEach(el => {
    if (el.id !== "btn-lepas") el.disabled = kunci;
  });
}

// ---------- Notifikasi konsultasi baru ----------
// Badge angka di menu "Antrian konsultasi" + toast saat ada konsultasi baru yang sudah dibayar.
const LIHAT_KEY = "sigurame:validator-terakhir";
let jumlahSebelum = null;

function notifKonsulBaru() {
  const menunggu = data.filter(r => r.konsultasi.status === "menunggu");
  if (typeof Dash !== "undefined") Dash.badge("antrean", menunggu.length);
  const link = document.querySelector('.nav-links a[href="/validator"]');
  if (link) {
    let badge = link.querySelector(".nav-badge");
    if (menunggu.length) {
      if (!badge) { badge = document.createElement("span"); badge.className = "nav-badge"; link.appendChild(badge); }
      badge.textContent = menunggu.length;
      badge.title = `${menunggu.length} konsultasi menunggu validasi`;
    } else if (badge) badge.remove();
  }

  // Konsultasi yang masuk setelah terakhir kali halaman ini dibuka
  let terakhir = "";
  try { terakhir = localStorage.getItem(LIHAT_KEY) || ""; } catch {}
  const baru = menunggu.filter(r => r.konsultasi.dikirim > terakhir).length;
  if (jumlahSebelum === null ? (terakhir && baru) : menunggu.length > jumlahSebelum) {
    toast(jumlahSebelum === null
      ? `${baru} konsultasi baru masuk sejak kunjungan terakhir Anda.`
      : `${menunggu.length - jumlahSebelum} konsultasi baru masuk.`);
  }
  jumlahSebelum = menunggu.length;
  const paling = data.reduce((m, r) => (r.konsultasi.dikirim > m ? r.konsultasi.dikirim : m), terakhir);
  try { localStorage.setItem(LIHAT_KEY, paling); } catch {}
}

async function muat() {
  try {
    data = await api("/api/konsultasi");
    renderQueue();
    notifKonsulBaru();
    if (dipilih && !$("btn-kirim").textContent.startsWith("Mengirim")) terapkanKunci(entriDipilih());
  } catch (err) {
    $("queue-list").innerHTML = "";
    $("queue-empty").classList.remove("hidden");
    $("queue-empty-text").textContent = err.message;
  }
}

function waktuRelatif(iso) {
  const menit = Math.round((Date.now() - new Date(iso)) / 60000);
  if (menit < 1) return "baru saja";
  if (menit < 60) return `${menit} menit lalu`;
  const jam = Math.round(menit / 60);
  if (jam < 24) return `${jam} jam lalu`;
  return `${Math.round(jam / 24)} hari lalu`;
}

function toast(teks) {
  Notif.info("Konsultasi baru", teks, { id: "konsul-baru" });
}

// ---------------------------------------------------------
// Statistik
// ---------------------------------------------------------
function renderStats(list) {
  const menunggu = list.filter(r => r.konsultasi.status === "menunggu");
  const selesai = list.filter(r => r.konsultasi.status === "selesai");
  const sesuai = selesai.filter(r => r.konsultasi.diagnosis === r.label).length;

  $("st-menunggu").textContent = menunggu.length;
  $("st-mendesak").textContent = menunggu.filter(isMendesak).length;
  $("st-selesai").textContent = selesai.length;
  $("st-akurasi").textContent = selesai.length ? Math.round((sesuai / selesai.length) * 100) + "%" : "–";
  $("st-menunggu-ket").textContent = menunggu.filter(isTerlambat).length
    ? `${menunggu.filter(isTerlambat).length} lewat batas 24 jam` : "dalam antrean";
  renderPrioritas(menunggu);
  $("c-menunggu").textContent = menunggu.length;
  $("c-punyaku").textContent = menunggu.filter(klaimSaya).length;
  $("c-selesai").textContent = selesai.length;
}

// Dashboard: 5 pasien yang paling perlu segera dijawab
function renderPrioritas(menunggu) {
  const urut = menunggu.filter(r => !klaimOrangLain(r) && !isDijeda(r))
    .sort((a, b) => (isMendesak(b) - isMendesak(a)) || ((sisaMenit(a) ?? 1e9) - (sisaMenit(b) ?? 1e9))).slice(0, 5);
  $("val-dash-sub").textContent = menunggu.length
    ? `${menunggu.length} pasien menunggu jawaban. Urut dari yang paling mendesak.`
    : "Tidak ada pasien yang menunggu. Kerja bagus!";
  $("val-prioritas").innerHTML = urut.length ? urut.map(r => {
    const p = pengguna(r), k = r.konsultasi;
    return `<li>
      <button type="button" class="vp-item ${isMendesak(r) ? "urgent" : ""}" data-buka="${r.id}">
        <img src="${k.image || r.image}" alt="">
        <span class="vp-teks">
          <strong>${escapeHTML(p.nama)}</strong>
          <small>${escapeHTML(namaDiagnosis(r.label))} · ${k.catatanUser ? escapeHTML(k.catatanUser) : "tanpa catatan"}</small>
        </span>
        <span class="vp-kanan">${isMendesak(r) ? `<span class="urgent-tag">Mendesak</span>` : ""}${labelSisa(r)}</span>
        <span class="vp-aksi">Jawab</span>
      </button></li>`;
  }).join("") : `<li class="vp-kosong"><strong>Antrean kosong</strong><span>Pasien baru akan muncul di sini setelah pembudidaya membayar Tanya ahli.</span></li>`;
}

// ---------------------------------------------------------
// Tampilan: #dashboard | #antrean | #riwayat (dipilih dari sidebar)
// ---------------------------------------------------------
function aturTampilan() {
  const h = location.hash.slice(1) || "dashboard";
  const tampil = ["dashboard", "antrean", "riwayat"].includes(h) ? h : "dashboard";
  $("val-dash").hidden = tampil !== "dashboard";
  document.querySelector(".val-body").hidden = tampil === "dashboard";
  document.querySelector(".val-tabs").classList.toggle("mode-riwayat", tampil === "riwayat");
  if (typeof Dash !== "undefined") Dash.setAktif(tampil);
  const tabBaru = tampil === "riwayat" ? "selesai" : tampil === "antrean" && tabAktif === "selesai" ? "menunggu" : tabAktif;
  if (tabBaru !== tabAktif) {
    tabAktif = tabBaru;
    document.querySelectorAll(".val-tabs button").forEach(b => b.classList.toggle("active", b.dataset.tab === tabAktif));
    kosongkanDetail();
  }
  renderQueue();
}
addEventListener("hashchange", aturTampilan);
$("val-prioritas").addEventListener("click", e => {
  const b = e.target.closest("[data-buka]");
  if (!b) return;
  history.pushState(null, "", "#antrean");
  aturTampilan();
  bukaDetail(b.dataset.buka);
});

// ---------------------------------------------------------
// Antrian
// ---------------------------------------------------------
function renderQueue() {
  const list = semuaKonsul();
  renderStats(list);

  const q = $("q").value.trim().toLowerCase();
  let tampil = list
    .filter(r => tabAktif === "punyaku" ? r.konsultasi.status === "menunggu" && klaimSaya(r) : r.konsultasi.status === tabAktif)
    .filter(r => {
      if (!q) return true;
      const p = pengguna(r);
      return [p.nama, p.lokasi, r.konsultasi.catatanUser, namaDiagnosis(r.label)].join(" ").toLowerCase().includes(q);
    });

  if (tabAktif !== "selesai") {
    // yang bisa dikerjakan dulu (bukan milik validator lain), lalu mendesak, lalu yang paling lama menunggu
    // bisa dikerjakan dulu, lalu yang dijeda paling bawah, lalu sisa waktu paling sedikit
    tampil.sort((a, b) => (klaimOrangLain(a) - klaimOrangLain(b)) || (isDijeda(a) - isDijeda(b)) ||
      (isMendesak(b) - isMendesak(a)) || ((sisaMenit(a) ?? 1e9) - (sisaMenit(b) ?? 1e9))
    );
  } else {
    tampil.sort((a, b) => new Date(b.konsultasi.divalidasi) - new Date(a.konsultasi.divalidasi));
  }

  $("queue-empty").classList.toggle("hidden", tampil.length > 0);
  $("queue-empty-text").textContent = q
    ? "Tidak ada konsultasi yang cocok dengan pencarian."
    : !list.length ? "Belum ada konsultasi masuk. Konsultasi akan muncul di sini setelah pembudidaya membayar layanan validasi."
    : tabAktif === "menunggu" ? "Semua konsultasi telah dijawab."
    : tabAktif === "punyaku" ? "Belum ada pasien yang sedang Anda kerjakan. Pasien masuk ke sini otomatis saat Anda mulai mengisi jawaban."
    : "Belum ada konsultasi yang dijawab.";
  $("btn-seed").classList.toggle("hidden", !(modeDev && !list.length && !q));

  $("queue-list").innerHTML = tampil.map(r => {
    const k = r.konsultasi;
    const p = pengguna(r);
    const sehat = r.label === "sehat";
    const status = k.status === "selesai"
      ? `<span class="pill ${k.diagnosis === "sehat" ? "pill-healthy" : "pill-sick"}">${escapeHTML(namaDiagnosis(k.diagnosis))}</span>
         ${k.diagnosis !== r.label ? `<span class="vq-fix">dikoreksi</span>` : ""}`
      : `<span class="pill ${sehat ? "pill-healthy" : "pill-sick"}">${escapeHTML(namaDiagnosis(r.label))} ${Math.round(r.confidence * 100)}%</span>`;
    return `
      <li>
        <button type="button" class="vq-item ${String(r.id) === String(dipilih) ? "active" : ""} ${isMendesak(r) ? "urgent" : ""} ${klaimOrangLain(r) ? "terkunci" : ""}" data-id="${r.id}">
          <img src="${k.image || r.image}" alt="">
          <span class="vq-main">
            <span class="vq-top">
              <strong>${escapeHTML(p.nama)}</strong>
              ${k.status === "menunggu" ? labelSisa(r) : `<small>${waktuRelatif(k.divalidasi)}</small>`}
            </span>
            <span class="vq-tags">${status}${k.info && k.info.status === "dijawab" && k.status === "menunggu" ? `<span class="vq-klaim saya">Info sudah dibalas</span>` : ""}${isMendesak(r) ? `<span class="urgent-tag">Mendesak</span>` : ""}
              ${klaimOrangLain(r) ? `<span class="vq-klaim">Ditangani ${escapeHTML(namaDepan(k.klaim.nama))}</span>` : ""}
              ${klaimSaya(r) ? `<span class="vq-klaim saya">Dikerjakan Anda</span>` : ""}
              ${k.status === "selesai" ? `<span class="vq-oleh">oleh ${k.validatorId === akun.id ? "Anda" : escapeHTML(namaDepan(k.validator))}</span>` : ""}</span>
            <small class="vq-note">${k.catatanUser ? escapeHTML(k.catatanUser) : "Tanpa catatan"}</small>
          </span>
        </button>
      </li>`;
  }).join("");
}

// ---------------------------------------------------------
// Detail
// ---------------------------------------------------------
// ---------------------------------------------------------
// Form jawaban: 1) benar / koreksi  2) keparahan  3) saran
// ---------------------------------------------------------
let saranOtomatis = "";   // saran standar terakhir yang diisi otomatis

const saranStandar = d => (PENYAKIT[d] ? PENYAKIT[d].penanganan.map((t, i) => `${i + 1}. ${t}`).join("\n") : "");

function toggleKeparahan() {
  const sehat = $("in-diagnosis").value === "sehat";
  $("keparahan-field").classList.toggle("hidden", sehat);
  $("no-saran").textContent = sehat ? "2" : "3";
}

// Pilih diagnosis. Saran standar diisi otomatis kalau kotak saran masih kosong / belum diubah.
function aturDiagnosis(d, isiSaran = true) {
  $("in-diagnosis").value = d || "";
  $("diag-chips").querySelectorAll("[data-diag]").forEach(b => b.setAttribute("aria-checked", b.dataset.diag === d));
  toggleKeparahan();
  const pesan = $("in-pesan");
  if (isiSaran && d && saranStandar(d) && (!pesan.value.trim() || pesan.value === saranOtomatis)) {
    pesan.value = saranOtomatis = saranStandar(d);
    pesan.classList.remove("kedip"); void pesan.offsetWidth; pesan.classList.add("kedip");
  }
  $("form-msg").innerHTML = "";
}

function pilihBenar(benar) {
  const r = data.find(x => String(x.id) === String(dipilih));
  document.querySelectorAll("[data-benar]").forEach(b =>
    b.setAttribute("aria-pressed", benar !== null && (b.dataset.benar === "ya") === benar));
  $("koreksi-box").classList.toggle("hidden", benar !== false);
  if (benar === true && r) aturDiagnosis(r.label);
  if (benar === false) {
    const d = $("in-diagnosis").value;
    aturDiagnosis(r && d === r.label ? "" : d, false);
  }
}

function bukaDetail(id) {
  const r = data.find(x => String(x.id) === String(id));
  if (!r || !r.konsultasi) return;
  dipilih = r.id;
  const k = r.konsultasi;
  const p = pengguna(r);
  const sehat = r.label === "sehat";
  const pct = Math.round(r.confidence * 100);

  $("detail-empty").classList.add("hidden");
  const body = $("detail-body");
  body.classList.remove("hidden");
  body.classList.remove("swap"); void body.offsetWidth; body.classList.add("swap");
  $("form-msg").innerHTML = "";

  $("d-avatar").textContent = p.nama.replace(/^(Pak|Bu|Mas|Mbak)\s+/i, "").charAt(0).toUpperCase();
  $("d-nama").textContent = p.nama;
  $("d-lokasi").textContent = p.lokasi ? `Kolam di ${p.lokasi}` : "Lokasi tidak dicantumkan";
  $("d-tanggal").innerHTML = k.status === "menunggu" ? labelSisa(r) : "Dijawab " + waktuRelatif(k.divalidasi);
  renderInfo(r);
  $("d-img").src = k.image || r.image;
  $("d-model").textContent = namaDiagnosis(r.label);
  $("d-model").className = sehat ? "text-healthy" : "text-sick";
  $("d-conf").className = "h-conf " + (sehat ? "ok" : "sick");
  $("d-conf-bar").style.width = pct + "%";
  $("d-conf-text").textContent = `${pct}% yakin`;
  $("d-demo").classList.toggle("hidden", !r.demo);
  $("d-urgent").classList.toggle("hidden", !isMendesak(r));
  $("d-note").textContent = k.catatanUser || "Pembudidaya tidak menambahkan catatan.";

  $("opsi-model").textContent = `Model: ${namaDiagnosis(r.label)} (${pct}%)`;
  document.querySelectorAll('input[name="keparahan"]').forEach(el => (el.checked = el.value === k.keparahan));
  $("in-pesan").value = k.pesan || "";
  saranOtomatis = "";
  if (k.diagnosis) {   // sudah pernah dijawab: tampilkan jawaban lama
    pilihBenar(k.diagnosis === r.label);
    aturDiagnosis(k.diagnosis, false);
  } else {
    aturDiagnosis("", false);
    pilihBenar(null);
  }
  $("btn-kirim").textContent = k.status === "selesai" ? "Perbarui jawaban" : "Kirim jawaban";
  formKotor = false;
  terapkanKunci(r);

  renderQueue();
  if (window.innerWidth < 980) document.querySelector(".val-detail").scrollIntoView({ behavior: "smooth" });
  document.querySelector(".val-body").classList.add("ada-detail");
}

// Tanya-jawab info tambahan
function renderInfo(r) {
  const k = r.konsultasi, i = k.info, box = $("d-info");
  box.classList.toggle("hidden", !i);
  if (!i) return;
  box.innerHTML = `
    <p class="vd-label">Pertanyaan ${escapeHTML(namaDepan(i.oleh || "ahli"))}</p>
    <blockquote class="vd-note">${escapeHTML(i.tanya)}</blockquote>
    ${i.status === "diminta"
      ? `<p class="vd-info-tunggu">⏸ Menunggu jawaban pembudidaya. Batas 24 jam dijeda.</p>`
      : `<p class="vd-label">Jawaban pembudidaya · ${waktuRelatif(i.jawabWaktu)}</p>
         <blockquote class="vd-note">${escapeHTML(i.jawab || "")}</blockquote>
         ${i.foto ? `<a href="${i.foto}" target="_blank" rel="noopener" class="vd-info-foto"><img src="${i.foto}" alt="Foto tambahan dari pembudidaya"></a>` : ""}`}`;
}

function kosongkanDetail() {
  dipilih = null;
  const vb = document.querySelector(".val-body");
  if (vb) vb.classList.remove("ada-detail");
  $("detail-body").classList.add("hidden");
  $("detail-empty").classList.remove("hidden");
}

// ---------------------------------------------------------
// Kirim validasi
// ---------------------------------------------------------
async function kirimValidasi(e) {
  e.preventDefault();
  const diagnosis = $("in-diagnosis").value;
  const kep = document.querySelector('input[name="keparahan"]:checked');
  const pesan = $("in-pesan").value.trim();
  const sehat = diagnosis === "sehat";

  const kurang = [];
  if (!diagnosis) kurang.push(document.querySelector('[data-benar][aria-pressed="true"]') ? "pilih diagnosis yang benar" : "jawab apakah hasil model benar");
  if (diagnosis && !sehat && !kep) kurang.push("pilih tingkat keparahan");
  if (!pesan) kurang.push("tulis saran penanganan");
  if (kurang.length) {
    $("form-msg").innerHTML = `<div class="alert alert-error">Belum lengkap: ${kurang.join(", ")}.</div>`;
    return;
  }

  sapa();

  const btn = $("btn-kirim");
  const labelAsli = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Mengirim…";
  let r;
  try {
    r = await api(`/api/scans/${dipilih}/validasi`, {
      method: "PUT",
      body: { diagnosis, keparahan: sehat ? null : kep.value, pesan }
    });
  } catch (err) {
    btn.disabled = false;
    btn.textContent = labelAsli;
    if (/ditangani|dijawab oleh/.test(err.message)) {   // didahului validator lain
      Notif.error("Jawaban tidak terkirim", err.message);
      await muat();
      terapkanKunci(entriDipilih());
    } else {
      $("form-msg").innerHTML = `<div class="alert alert-error">${escapeHTML(err.message)}</div>`;
    }
    return;
  }
  btn.disabled = false;
  formKotor = false;
  data = data.map(x => (x.id === r.id ? r : x));

  Notif.sukses("Jawaban terkirim", `${pengguna(r).nama} akan menerima jawaban Anda melalui email dan menu Riwayat.`);
  notifKonsulBaru();   // perbarui angka di menu

  const berikutnya = semuaKonsul()
    .filter(x => x.konsultasi.status === "menunggu" && !klaimOrangLain(x))
    .sort((a, b) => (isMendesak(b) - isMendesak(a)) || (new Date(a.konsultasi.dikirim) - new Date(b.konsultasi.dikirim)))[0];

  if (tabAktif === "menunggu" && berikutnya) bukaDetail(berikutnya.id);
  else if (tabAktif === "menunggu") { kosongkanDetail(); renderQueue(); }
  else bukaDetail(dipilih);
}

// ---------------------------------------------------------
// Event
// ---------------------------------------------------------
// Meninggalkan konsultasi yang sedang dikerjakan: tanya dulu kalau jawaban belum dikirim,
// lalu lepaskan klaimnya supaya validator lain bisa mengambil.
async function tinggalkan(idBaru) {
  const r = entriDipilih();
  if (!r || String(idBaru) === String(dipilih)) return true;
  if (formKotor && r.konsultasi.status === "menunggu" && klaimSaya(r)) {
    const ya = await Notif.konfirmasi({ judul: "Tinggalkan jawaban yang belum dikirim?",
      pesan: "Isian jawaban yang belum dikirim akan hilang.", ya: "Tinggalkan", bahaya: true });
    if (!ya) return false;
  }
  if (klaimSaya(r) && r.konsultasi.status === "menunggu") lepasKlaim(r.id, true);
  return true;
}

document.querySelectorAll(".val-tabs button").forEach(btn =>
  btn.addEventListener("click", async () => {
    if (!(await tinggalkan(null))) return;
    document.querySelectorAll(".val-tabs button").forEach(b => b.classList.toggle("active", b === btn));
    tabAktif = btn.dataset.tab;
    kosongkanDetail();
    renderQueue();
  })
);

$("queue-list").addEventListener("click", async e => {
  const item = e.target.closest(".vq-item");
  if (item && (await tinggalkan(item.dataset.id))) bukaDetail(item.dataset.id);
});

// Mulai mengisi jawaban = ambil konsultasi (klaim)
$("validasi-form").addEventListener("click", e => {
  if (e.target.closest('[data-benar], [data-diag], input[name="keparahan"], #btn-template')) pastikanKlaim();
});
$("in-pesan").addEventListener("input", pastikanKlaim);
$("btn-lepas").addEventListener("click", () => {
  formKotor = false;
  lepasKlaim(dipilih);
});

// Perpanjang klaim tiap 5 menit selama konsultasi masih dibuka (klaim lepas sendiri setelah 30 menit tanpa aktivitas)
setInterval(() => {
  const r = entriDipilih();
  if (klaimSaya(r) && r.konsultasi.status === "menunggu" && !document.hidden)
    api(`/api/scans/${r.id}/klaim`, { method: "POST" }).then(gantiEntri).catch(() => {});
}, 5 * 60 * 1000);

// Halaman ditutup: lepaskan klaim supaya tidak menunggu 30 menit
window.addEventListener("pagehide", () => {
  const r = entriDipilih();
  if (klaimSaya(r) && r.konsultasi.status === "menunggu")
    api(`/api/scans/${r.id}/klaim`, { method: "DELETE", keepalive: true }).catch(() => {});
});

$("q").addEventListener("input", renderQueue);
$("btn-kembali-antrean").addEventListener("click", async () => {
  if (!(await tinggalkan(null))) return;
  kosongkanDetail();
  renderQueue();
  scrollTo(0, 0);
});
document.querySelectorAll("[data-benar]").forEach(b =>
  b.addEventListener("click", () => pilihBenar(b.dataset.benar === "ya")));
$("diag-chips").addEventListener("click", e => {
  const b = e.target.closest("[data-diag]");
  if (b) aturDiagnosis(b.dataset.diag);
});

$("btn-template").addEventListener("click", async () => {
  const d = $("in-diagnosis").value;
  if (!saranStandar(d)) {
    $("form-msg").innerHTML = `<div class="alert alert-error">Pilih diagnosis terlebih dahulu untuk menggunakan saran standar.</div>`;
    return;
  }
  const pesan = $("in-pesan");
  if (pesan.value.trim() && pesan.value !== saranOtomatis &&
      !(await Notif.konfirmasi({ judul: "Ganti saran yang sudah Anda tulis?", pesan: "Isi kotak saran akan diganti dengan saran standar.", ya: "Ganti" }))) return;
  pesan.value = saranOtomatis = saranStandar(d);
  $("form-msg").innerHTML = "";
});


// Foto ukuran besar
$("btn-foto").addEventListener("click", () => {
  $("dlg-foto-img").src = $("d-img").src;
  $("dlg-foto").showModal();
});
$("dlg-foto-x").addEventListener("click", () => $("dlg-foto").close());
$("dlg-foto").addEventListener("click", e => { if (e.target === $("dlg-foto")) $("dlg-foto").close(); });

$("btn-seed").addEventListener("click", async () => {
  const ya = await Notif.konfirmasi({ judul: "Muat 5 data contoh?", ya: "Muat data contoh",
    pesan: "Data contoh lama akan diganti. Konsultasi asli tidak terhapus." });
  if (!ya) return;
  try {
    await api("/api/dev/seed", { method: "POST" });
    kosongkanDetail();
    await muat();
    Notif.sukses("Data contoh dimuat", "Silakan pilih salah satu konsultasi di antrian.");
  } catch (err) {
    Notif.error("Gagal memuat data contoh", err.message);
  }
});

$("validasi-form").addEventListener("submit", kirimValidasi);

// Cek konsultasi baru & status klaim validator lain tiap 15 detik
setInterval(() => { if (!document.hidden) muat(); }, 15000);

aturTampilan();
muat();
