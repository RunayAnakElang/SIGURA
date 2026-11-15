// Halaman Kebijakan privasi & Syarat dan ketentuan: isi kontak bantuan dari pengaturan Layanan (admin)
(function () {
  const daftar = document.getElementById("legal-kontak");
  if (!daftar || typeof api === "undefined") return;
  const esc = t => String(t || "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  api("/api/tarif").then(l => {
    const k = (l && l.kontak) || {};
    const isi = [];
    if (k.email) isi.push(`<li>Email: <a href="mailto:${esc(k.email)}">${esc(k.email)}</a></li>`);
    if (k.wa) isi.push(`<li>WhatsApp: <a href="https://wa.me/${esc(k.wa.replace(/\D/g, "").replace(/^0/, "62"))}" rel="noopener">${esc(k.wa)}</a></li>`);
    if (isi.length) daftar.innerHTML = isi.join("");
  }).catch(() => {});
})();
