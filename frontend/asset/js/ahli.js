// =========================================================
// Daftar ahli (dokter hewan / ahli kesehatan ikan) yang menjawab Tanya ahli.
// Mengisi setiap elemen [data-ahli-list]. Data dari GET /api/ahli (akun validator).
// Atribut opsional: data-ahli-ringkas="1" -> tampilan baris kecil (misalnya di form Tanya ahli)
// =========================================================
(function () {
  const wadah = document.querySelectorAll("[data-ahli-list]");
  if (!wadah.length || typeof api === "undefined") return;

  const esc = t => String(t || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const singkat = n => (typeof namaPendek === "function" ? namaPendek(n) : String(n || "").split(",")[0].trim());
  const inisialAhli = n => {
    if (typeof inisialNama === "function") return inisialNama(n);
    const kata = singkat(n).split(/\s+/).filter(Boolean);
    return ((kata[0] || "?")[0] + (kata.length > 1 ? kata[kata.length - 1][0] : "")).toUpperCase();
  };

  api("/api/ahli").then(daftar => {
    wadah.forEach(el => {
      const ringkas = el.dataset.ahliRingkas === "1";
      if (!daftar.length) {
        el.innerHTML = `<li class="ahli-kosong">Tim ahli sedang disiapkan. Pertanyaan Anda tetap akan dijawab paling lambat 24 jam.</li>`;
        return;
      }
      el.innerHTML = daftar.slice(0, ringkas ? 3 : 4).map(a => `
        <li class="ahli-kartu${ringkas ? " ringkas" : ""}">
          <span class="ahli-av" aria-hidden="true">${esc(inisialAhli(a.nama))}</span>
          <span class="ahli-teks">
            <strong>${esc(singkat(a.nama))}</strong>
            <small>${esc(a.spesialisasi)}</small>
            ${!ringkas && a.bio ? `<span class="ahli-bio">${esc(a.bio)}</span>` : ""}
          </span>
          ${!ringkas && a.dijawab ? `<span class="ahli-angka" title="Konsultasi yang sudah dijawab">${a.dijawab}<small>dijawab</small></span>` : ""}
        </li>`).join("");
    });
  }).catch(() => wadah.forEach(el => (el.closest(".ahli-blok, .konsul-ahli") || el).hidden = true));
})();
