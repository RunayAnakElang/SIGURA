// =========================================================
// Data penyakit + helper
// 3 kelas yang bisa dideteksi model (sesuai dokumen SRS):
//   sehat, jamur, parasit  <- key HARUS sama dengan CLASSES di backend/app.py
// Penyakit lain (bisaScan: false) hanya untuk ensiklopedia & diagnosis validator.
// foto: nama file contoh di asset/image/ (tanpa .jpg)
// =========================================================

// Data bawaan, hanya dipakai kalau data dari backend (api/penyakit.js) tidak termuat.
// Data yang dipakai sebenarnya dikelola admin di database.
const PENYAKIT_BAWAAN = {
  "sehat": {
    "nama": "Sehat",
    "latin": "",
    "bisaScan": true,
    "ringkasan": "Tidak ditemukan tanda infeksi jamur maupun serangan parasit. Warna tubuh, sirip, dan kulit ikan terlihat normal.",
    "gejala": [],
    "penyebab": [],
    "pencegahan": [],
    "penanganan": [
      "Cek air setiap pagi: tidak berbau busuk, tidak terlalu keruh, dan suhunya sekitar 25–30 °C.",
      "Ganti 10–20% air seminggu sekali. Jangan menguras habis sekaligus agar ikan tidak stres.",
      "Beri pakan 2–3 kali sehari secukupnya, habis dalam ±5 menit. Buang sisa pakan yang mengendap.",
      "Selingi pelet dengan daun sente atau daun talas, pakan alami kesukaan gurame.",
      "Karantina ikan baru 1–2 minggu di wadah terpisah sebelum digabung ke kolam.",
      "Amati nafsu makan, cara berenang, dan warna kulit setiap hari. Scan ulang bila muncul luka atau perubahan."
    ]
  },
  "jamur": {
    "kategori": "Jamur",
    "nama": "Infeksi jamur",
    "latin": "Saprolegniasis (Saprolegnia sp.)",
    "bisaScan": true,
    "ringkasan": "Jamur air tumbuh sebagai lapisan putih atau keabu-abuan seperti kapas, biasanya pada bagian tubuh yang sudah terluka.",
    "jenis": [
      {
        "nama": "Saprolegniasis",
        "latin": "Saprolegnia sp.",
        "ciri": "Lapisan putih atau abu-abu seperti kapas di kulit, sirip, atau telur, biasanya di bagian yang luka."
      },
      {
        "nama": "Borok merah (EUS)",
        "latin": "Epizootic Ulcerative Syndrome (Aphanomyces invadans)",
        "ciri": "Awalnya bercak merah, lalu menjadi borok atau luka dalam yang makin melebar. Sering muncul saat suhu air turun."
      },
      {
        "nama": "Busuk insang jamur",
        "latin": "Branchiomycosis (Branchiomyces sp.)",
        "ciri": "Insang pucat dan berbercak, ikan megap-megap di permukaan. Terkait air kotor dan suhu tinggi."
      }
    ],
    "gejala": [
      "Lapisan putih seperti kapas di kulit atau sirip",
      "Luka yang tidak kunjung sembuh atau melebar jadi borok",
      "Insang pucat, ikan megap-megap",
      "Ikan berenang lambat"
    ],
    "penyebab": [
      "Jamur air Saprolegnia, Aphanomyces, atau Branchiomyces",
      "Luka akibat penanganan atau gesekan",
      "Suhu air rendah"
    ],
    "pencegahan": [
      "Hindari ikan terluka saat panen atau pemindahan",
      "Jaga suhu dan kebersihan air",
      "Buang telur atau ikan mati secepatnya"
    ],
    "penanganan": [
      "Pisahkan ikan yang terinfeksi.",
      "Rendam dengan larutan garam ikan atau obat anti jamur sesuai dosis di kemasan.",
      "Perbaiki kualitas air dan buang kotoran di dasar kolam."
    ]
  },
  "parasit": {
    "kategori": "Parasit",
    "nama": "Serangan parasit",
    "latin": "Ektoparasit (Ichthyophthirius, Argulus, Trichodina, Dactylogyrus, dll.)",
    "bisaScan": true,
    "foto": "white_spot",
    "ringkasan": "Parasit yang menempel di kulit, sirip, atau insang ikan. Ditandai bintik putih, parasit yang terlihat menempel, titik merah bekas gigitan, atau ikan sering menggesekkan badan.",
    "jenis": [
      {
        "nama": "White spot (bintik putih)",
        "latin": "Ichthyophthiriasis (Ichthyophthirius multifiliis)",
        "ciri": "Bintik putih kecil seperti taburan garam di tubuh, sirip, dan insang. Menyebar cepat di kolam padat."
      },
      {
        "nama": "Kutu ikan",
        "latin": "Argulosis (Argulus sp.)",
        "ciri": "Parasit pipih terlihat menempel di kulit, meninggalkan titik merah bekas gigitan."
      },
      {
        "nama": "Trichodiniasis",
        "latin": "Trichodina sp.",
        "ciri": "Lendir berlebih, kulit tampak kusam keabuan, sirip menguncup, ikan menggesekkan badan."
      },
      {
        "nama": "Cacing insang",
        "latin": "Dactylogyrosis (Dactylogyrus sp.)",
        "ciri": "Insang pucat dan bengkak, tutup insang terbuka, ikan megap-megap di permukaan."
      }
    ],
    "gejala": [
      "Bintik putih kecil di tubuh atau sirip",
      "Parasit terlihat menempel di kulit",
      "Titik merah bekas gigitan",
      "Ikan sering menggesekkan badan ke dinding kolam",
      "Lendir berlebih, kulit kusam",
      "Napas cepat, insang pucat"
    ],
    "penyebab": [
      "Parasit seperti Ichthyophthirius, Argulus, Trichodina, atau Dactylogyrus",
      "Perubahan suhu air mendadak",
      "Ikan baru yang tidak dikarantina",
      "Air kolam jarang dikuras, padat tebar tinggi"
    ],
    "pencegahan": [
      "Karantina ikan baru sebelum dicampur",
      "Jaga suhu air tetap stabil",
      "Saring air masuk dan keringkan kolam secara berkala",
      "Hindari padat tebar tinggi"
    ],
    "penanganan": [
      "Pisahkan ikan yang terserang ke wadah karantina.",
      "Rendam dengan larutan garam ikan atau obat anti parasit sesuai dosis di kemasan.",
      "Cabut parasit yang terlihat (misalnya kutu ikan) dengan pinset secara hati-hati.",
      "Kuras dan keringkan kolam untuk memutus siklus hidup parasit."
    ]
  },
  "bakteri": {
    "kategori": "Bakteri",
    "nama": "Infeksi bakteri",
    "latin": "Aeromoniasis / Motile Aeromonas Septicemia (Aeromonas hydrophila)",
    "bisaScan": false,
    "foto": "bercak_merah",
    "ringkasan": "Infeksi bakteri, terutama Aeromonas, yang ditandai bercak atau luka kemerahan di tubuh dan sirip. Pada kasus berat perut bisa membengkak. Mudah menular saat kualitas air buruk. Belum bisa dideteksi lewat scan; gunakan Tanya ahli agar ahli dapat memastikannya.",
    "jenis": [
      {
        "nama": "Bercak merah",
        "latin": "Motile Aeromonas Septicemia (Aeromonas hydrophila)",
        "ciri": "Bercak atau luka merah di kulit dan pangkal sirip, sisik lepas, sirip geripis. Paling sering menyerang gurame."
      },
      {
        "nama": "Perut kembung (dropsy)",
        "latin": "Umumnya akibat Aeromonas",
        "ciri": "Perut membesar berisi cairan, sisik berdiri seperti sisik nanas, mata menonjol, ikan diam di dasar."
      },
      {
        "nama": "Busuk sirip dan insang (columnaris)",
        "latin": "Flavobacterium columnare",
        "ciri": "Tepi sirip rusak dan memutih, bercak putih keabuan di punggung atau mulut, insang membusuk."
      }
    ],
    "gejala": [
      "Bercak atau luka merah di kulit",
      "Sirip geripis, tepinya memutih atau kemerahan",
      "Sisik lepas di sekitar luka",
      "Perut membesar tidak wajar",
      "Sisik berdiri seperti sisik nanas",
      "Ikan lemas, nafsu makan turun"
    ],
    "penyebab": [
      "Bakteri Aeromonas hydrophila",
      "Kualitas air buruk dan bahan organik tinggi",
      "Ikan stres, terluka, atau padat tebar berlebihan"
    ],
    "pencegahan": [
      "Jaga kualitas air dan kebersihan kolam",
      "Hindari padat tebar berlebihan",
      "Tangani ikan dengan hati-hati agar tidak luka",
      "Gunakan pakan berkualitas"
    ],
    "penanganan": [
      "Segera pisahkan ikan yang sakit ke wadah karantina.",
      "Ganti sebagian air kolam dan kurangi pemberian pakan sementara.",
      "Rendam ikan dengan larutan garam ikan sesuai dosis anjuran.",
      "Konsultasikan ke ahli kesehatan ikan sebelum memakai antibiotik."
    ]
  },
  "white_spot": {
    "kategori": "Parasit",
    "nama": "White spot",
    "latin": "Ichthyophthiriasis (Ichthyophthirius multifiliis)",
    "bisaScan": false,
    "ringkasan": "Penyakit parasit yang memunculkan bintik putih kecil tersebar di tubuh, sirip, dan insang. Menyebar cepat di kolam padat.",
    "gejala": [
      "Bintik putih kecil seperti taburan garam",
      "Ikan sering menggesekkan badan",
      "Napas cepat, sering naik ke permukaan"
    ],
    "penyebab": [
      "Parasit Ichthyophthirius multifiliis",
      "Perubahan suhu air mendadak",
      "Ikan baru yang tidak dikarantina"
    ],
    "pencegahan": [
      "Karantina ikan baru sebelum dicampur",
      "Jaga suhu air tetap stabil",
      "Hindari padat tebar tinggi"
    ],
    "penanganan": [
      "Pisahkan ikan yang menunjukkan bintik putih.",
      "Rendam dengan larutan garam ikan atau obat anti parasit sesuai dosis di kemasan.",
      "Ulangi perawatan sesuai petunjuk karena parasit punya beberapa tahap hidup."
    ]
  },
  "kutu_ikan": {
    "kategori": "Parasit",
    "nama": "Kutu ikan",
    "latin": "Argulosis (Argulus sp.)",
    "bisaScan": false,
    "ringkasan": "Parasit berbentuk pipih yang menempel di kulit dan mengisap cairan tubuh ikan, sering meninggalkan luka kemerahan.",
    "gejala": [
      "Parasit pipih terlihat menempel di kulit",
      "Titik merah bekas gigitan",
      "Ikan sering menggesekkan badan"
    ],
    "penyebab": [
      "Parasit Argulus sp.",
      "Air kolam jarang dikuras",
      "Masuknya ikan atau air dari sumber terinfeksi"
    ],
    "pencegahan": [
      "Keringkan dan bersihkan kolam secara berkala",
      "Saring air masuk",
      "Karantina ikan baru"
    ],
    "penanganan": [
      "Cabut kutu yang terlihat dengan pinset secara hati-hati.",
      "Rendam ikan dengan larutan garam ikan sesuai dosis anjuran.",
      "Kuras dan keringkan kolam untuk memutus siklus parasit."
    ]
  }
};

const PENYAKIT = (window.PENYAKIT_DB && Object.keys(window.PENYAKIT_DB).length)
  ? window.PENYAKIT_DB
  : PENYAKIT_BAWAAN;

// Alamat foto contoh penyakit: upload admin (uploads/...) atau file di asset/image/
function fotoPenyakit(key) {
  const f = (PENYAKIT[key] && PENYAKIT[key].foto) || key;
  if (/^(https?:)?\/\//.test(f) || f.startsWith("/")) return f;
  return f.includes("/") ? "/" + f : `/asset/image/${f}.jpg`;
}

// Kelas yang bisa dideteksi model
const KELAS_SCAN = Object.keys(PENYAKIT).filter(k => PENYAKIT[k].bisaScan);

// ---------- Helper umum ----------
// Riwayat scan & konsultasi sekarang disimpan di backend (lihat api.js).
function formatTanggal(iso) {
  return new Date(iso).toLocaleString("id-ID", {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit"
  });
}

// ---------- Konsultasi lanjutan ----------
// Bentuk data dari backend (satu hasil scan):
// { id, tanggal, label, confidence, demo, image, pengguna,
//   konsultasi: null | {
//     id, status: "menunggu_bayar" | "menunggu" | "selesai",
//     catatanUser, dikirim, pengguna: { nama, lokasi },   <- dari pembudidaya
//     diagnosis, keparahan, pesan, validator, divalidasi, <- dari validator
//     dibaca                                              <- sudah dilihat pembudidaya
//   },
//   pembayaran: null | { kode, jumlah, metode, status: "menunggu" | "gagal" | "lunas", dibuat, dibayar } }

const KEPARAHAN = { ringan: "Ringan", sedang: "Sedang", berat: "Berat" };

const STATUS_BAYAR = { menunggu: "Menunggu pembayaran", gagal: "Gagal", lunas: "Lunas" };

function rupiah(n) {
  return "Rp" + Number(n || 0).toLocaleString("id-ID");
}

function namaDiagnosis(key) {
  if (key === "lainnya") return "Penyakit lain";
  return PENYAKIT[key] ? PENYAKIT[key].nama : key;
}

// Cegah teks dari pengguna dieksekusi sebagai HTML
function escapeHTML(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}
