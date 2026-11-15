// =========================================================
// Kata sandi: aturan (sama dengan backend: minimal 8 karakter, bukan sandi umum), tombol lihat sandi,
// dan daftar syarat yang tercentang saat mengetik.
//   Sandi.cek("abc")  -> pesan kesalahan (mis. "Kata sandi minimal 8 karakter.") atau null kalau boleh dipakai
// =========================================================
const Sandi = (() => {
  // Sama dengan SANDI_UMUM di backend/app.py
  const UMUM = new Set([
    "12345678", "123456789", "1234567890", "0123456789", "87654321", "12341234", "11223344", "12121212",
    "password", "password1", "password123", "passw0rd", "qwerty123", "qwertyuiop", "qwertyui", "asdfghjk",
    "asdf1234", "abcd1234", "abc12345", "abcdefgh", "iloveyou", "sayang123", "sayangku", "bismillah",
    "indonesia", "rahasia123", "katasandi", "admin123", "admin1234", "sigura123", "validator123"
  ]);
  const ATURAN = {
    panjang: [pw => pw.length >= 8, "Kata sandi minimal 8 karakter."],
    umum: [pw => pw.length > 0 && !UMUM.has(pw.toLowerCase()) && new Set(pw).size > 1,
      "Kata sandi ini terlalu mudah ditebak. Coba gabungkan kata dan angka, misalnya nama kolam dan tahun."]
  };

  function cek(pw = "") {
    const gagal = Object.values(ATURAN).find(([uji]) => !uji(pw));
    return gagal ? gagal[1] : null;
  }

  function pasang(root = document) {
    // Tampilkan / sembunyikan sandi
    root.querySelectorAll("[data-lihat]").forEach(btn => {
      if (btn.dataset.siap) return;
      btn.dataset.siap = "1";
      btn.addEventListener("click", () => {
        const input = document.getElementById(btn.dataset.lihat);
        const lihat = input.type === "password";
        input.type = lihat ? "text" : "password";
        btn.classList.toggle("aktif", lihat);
        btn.setAttribute("aria-label", lihat ? "Sembunyikan kata sandi" : "Tampilkan kata sandi");
        input.focus();
      });
    });
    // Daftar syarat yang tercentang
    root.querySelectorAll("[data-syarat-untuk]").forEach(ul => {
      const input = document.getElementById(ul.dataset.syaratUntuk);
      if (!input || ul.dataset.siap) return;
      ul.dataset.siap = "1";
      const perbarui = () => {
        const pw = input.value;
        let lolos = 0;
        ul.querySelectorAll("[data-aturan]").forEach(li => {
          const ok = ATURAN[li.dataset.aturan][0](pw);
          li.classList.toggle("ok", ok);
          if (ok) lolos++;
        });
        ul.dataset.kekuatan = !pw ? "" : lolos < 2 ? "lemah" : "kuat";
      };
      input.addEventListener("input", perbarui);
      perbarui();
    });
  }

  pasang();
  return { cek, pasang };
})();
