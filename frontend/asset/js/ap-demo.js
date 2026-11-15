// =========================================================
// Animasi panel kiri halaman Masuk / Daftar / Lupa sandi:
// foto terkirim -> AI menganalisis -> hasil -> ahli mengetik -> jawaban ahli, lalu diulang.
// Tahap ditandai lewat atribut data-tahap pada #ap-demo; tampilan diatur CSS.
// =========================================================
(function () {
  const demo = document.getElementById("ap-demo");
  if (!demo) return;
  // Tahap: 1 foto, 2 analisis, 3 hasil, 4 ahli mengetik, 5 jawaban ahli, 6 ditahan, 0 kosong (mulai ulang)
  const JADWAL = [[0, 500], [1, 1000], [2, 1900], [3, 1400], [4, 1700], [5, 3600], [6, 600]];
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { demo.dataset.tahap = "5"; return; }
  let i = 0;
  function lanjut() {
    const [tahap, lama] = JADWAL[i];
    demo.dataset.tahap = tahap;
    i = (i + 1) % JADWAL.length;
    setTimeout(lanjut, lama);
  }
  lanjut();
})();
