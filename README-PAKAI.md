# NusaDock 0.9.2 — dock pintar untuk Windows

Dock mengambang di bawah (atau atas) layar. Berisi pintasan aplikasi dan widget yang
mengambil data langsung dari komputer Anda: jam, cuaca, CPU/RAM, baterai, agenda, tugas,
pintasan folder, kuota AI, pomodoro, musik/radio, **murajaah Al-Qur'an**, dan
**running text dzikir + jadwal shalat**.

## Baru di 0.9.2 — Murajaah Al-Qur'an

Widget baru **📖 Murajaah** di dock. Klik untuk membuka panel:

- **Pilih surah** dari 114 surah (nama Latin, jumlah ayat, arti, tempat turun).
- **Mode hafalan** — teks Arab, latin, dan terjemahan disembunyikan. Ketuk satu kartu
  untuk menampilkan ayat itu saja, persis seperti dipakai saat menyetor hafalan.
- **Tandai hafal** dengan tombol ✓ per ayat. Progres tampil sebagai bar dan angka
  ("Hafal 3 dari 7 ayat · 43%") dan ikut muncul di widget dock ("Al-Fatihah 3/7 hafal").
- **Audio murottal per ayat** (tombol ▶). Sekali diputar, surah itu tersimpan sehingga
  lain kali bisa dibuka tanpa internet.
- Surah terakhir yang dibuka diingat, jadi besok langsung lanjut di tempat terakhir.

Catatan: daftar surah dan teks ayat diambil sekali dari equran.id lalu disimpan di
`%APPDATA%\NusaDock\`. Audio butuh internet saat pertama diputar.

## Baru di 0.9.0 — ikon aplikasi tidak lagi "menempel" sendiri

Dua hal diperbaiki:

- **Aplikasi yang sudah dilepas tidak muncul lagi.** Di 0.8.x, daftar kosong dianggap
  "belum pernah diatur", sehingga setiap aplikasi dibuka ulang, lima aplikasi pertama
  dari Start Menu dipasang kembali. Sekarang daftar yang Anda kosongkan **tetap kosong**.
- **Tidak ada lagi pemilihan otomatis.** Pemasangan baru mulai dengan dock kosong (hanya
  tombol **+**); Anda sendiri yang menentukan pintasan mana yang tampil.
- **Tombol “Kosongkan”** di Pengaturan → Aplikasi di dock untuk melepas semua sekaligus.
- Kalau di komputer Anda masih tersisa lima aplikasi hasil pilihan otomatis versi lama,
  versi ini membersihkannya sekali secara otomatis. Kalau ternyata masih ada (misalnya
  daftar aplikasi di komputer berubah), pakai tombol **Kosongkan** itu.

## Baru di 0.8.1 — perbaikan tombol melayang

Menambahkan running text sempat membuat tombol melayang menyusut jadi lonjong (teks berjalan
ikut menempati jendela 56 px). Sekarang running text **hanya tampil bersama dock**; di mode
tombol ia disembunyikan dan tombolnya kembali bulat 56 × 56 seperti semula.

## Baru di 0.8.0 — running text dzikir & jadwal shalat

Di atas deretan ikon dock ada **satu baris teks berjalan**. Di kiri ada chip waktu shalat
berikutnya beserta hitungan mundur (mis. `Maghrib 17:58 · 2j 14m`); chip berubah merah dan
berdenyut kalau shalat tinggal ≤15 menit. Teks berjalan menampilkan jadwal shalat hari ini
lalu dzikir ringkas (tasbih, tahmid, takbir, istighfar, shalawat, dan lainnya).

- **Klik teks berjalan** (atau chip-nya) → panel pengaturan: nyalakan/matikan teks, dzikir,
  dan jadwal; atur kecepatan; dan **pilih wilayah** (ketik `bogor`, `bandung`, `jakarta selatan`, …).
- **Sumber angka**: MyQuran — data **Kemenag RI**. Kalau layanan itu tidak menjawab, dock otomatis
  beralih ke Aladhan metode Kemenag dan menuliskan sumbernya di kartu jadwal (selisih biasanya
  beberapa menit).
- **Dzikir** yang ditampilkan ringkas dan masyhur; sumbernya ditulis apa adanya (QS. … dan
  HR. … tanpa nomor hadits), bukan pengganti kajian.
- Running text bisa dimatikan dari panel itu atau dari Pengaturan (saklar “Running text dzikir & shalat”).
  Kalau layar sempit, teks berjalan tetap selebar dock — tidak memperlebar jendela.

## Baru di 0.7.0 — pemutar musik, radio sunnah, kendali Winamp

Widget **Musik** di dock menampilkan apa yang sedang diputar, dengan tombol putar/jeda
langsung di dock. Klik nama lagunya untuk membuka panel dengan empat tab:

- **Radio Sunnah** — 9 stasiun yang sudah diuji (Radio Rodja Bogor/Bandung/Majalengka/Kendari,
  Tarbiyah Sunnah, Radio Muslim Yogyakarta, Suara Muslim Surabaya, Quran FM Kairo,
  Dubai Holy Quran). Klik sekali untuk memutar; tanda ☆ menyimpan ke favorit.
- **Cari** — pencarian langsung ke **Radio Garden** (ribuan stasiun dunia, termasuk radio
  sunnah lain). Hasilnya bisa disimpan ke favorit dengan tanda ☆.
- **Berkas** — pilih lagu dari komputer (bisa banyak sekaligus: mp3, m4a, flac, wav, ogg),
  lalu putar berurutan dengan tombol ⏮ ⏭, geser posisi, dan atur volume.
- **Winamp** — membaca dan mengendalikan **Winamp yang sedang berjalan** di Windows:
  tampil judul lagu yang diputar, tombol ⏮ ▶ ⏸ ⏭ ⏹, plus tombol Buka Winamp.

Catatan penting soal Winamp: Winamp tidak punya sambungan jaringan, jadi tidak ada
"menyambungkan" yang perlu dilakukan. Dock membaca jendela Winamp yang sedang terbuka
di komputer ini, lalu mengirim perintah putar/jeda ke dalamnya. Urutannya:
**buka Winamp → putar satu lagu → buka tab Winamp di dock → tekan Segarkan.**
Kalau Winamp memakai skin modern, dock tetap bisa mengendalikannya lewat jendela utamanya.

Untuk radio, dock butuh internet. Untuk berkas, tidak butuh internet sama sekali.

## Baru di 0.6.0 — tombol melayang

Dock tidak lagi menutupi layar. Sekarang bentuk bawaannya **satu tombol bulat kecil** (± 56 px):

- **Klik tombol** → dock terbuka (template panel muncul di atas/samping tombol).
- **Tahan & geser tombol** → pindahkan ke mana saja; posisinya diingat.
- **Tekan Esc atau klik tombol ▫ di ujung kanan** → kembali jadi tombol kecil.
- Mau kembali ke dock menempel di tepi layar? Pengaturan → **Tampilan → Dock di tepi**
  (atau klik kanan tombol → Tampilan). Di mode itu tidak ada sembunyi otomatis saat kursor lewat,
  jadi tidak lagi menghalangi klik di sekitarnya.

## Cara pakai (2 langkah)

1. Ekstrak berkas ZIP ini ke folder mana pun, misalnya `C:\NusaDock`.
2. Klik dua kali **NusaDock.exe**.

Kalau Windows menampilkan peringatan biru ("Windows protected your PC"):
klik **More info → Run anyway**. Itu peringatan standar untuk aplikasi yang belum
dibeli sertifikat penandatangan.

## Kuota AI

Kartu **Kuota AI** di dock menampilkan akun yang paling penuh. Angkanya **diisi sendiri**:
klik kartu di dock → isi nama (ChatGPT, Claude, Gemini, Cursor, Grok, atau apa pun), persen terpakai,
dan kapan reset. Aplikasi menghitung hitungan mundur ke reset dan mewarnai bar sesuai pemakaian.
Data disimpan di komputer Anda, tidak dikirim ke mana pun.

## Baru di 0.4.0

- **Widget Kuota AI** — pantau batas pemakaian ChatGPT, Claude, Gemini, Cursor, Grok (atau akun lain).
  ChatGPT/Claude dkk tidak membuka kuota akun lewat API, jadi angkanya **diisi sendiri**: klik kartu di dock →
  isi nama, persen terpakai, dan kapan reset. Aplikasi menghitung hitungan mundur ke reset, mewarnai bar
  (hijau <60%, kuning 60–84%, merah ≥85%), dan mengosongkan angka otomatis saat waktu reset lewat
  (harian/mingguan/bulanan).
- **Widget Pomodoro** — timer fokus + istirahat: mulai/jeda/reset/berpindah sesi, durasi bisa diubah
  (bawaan 25/5 menit), jumlah sesi hari ini tercatat, dan **notifikasi Windows + bunyi** saat sesi selesai.
  Timer tetap jalan walaupun panel ditutup, dan dilanjutkan lagi kalau aplikasi sempat ditutup.
- Kedua widget bisa dimatikan dari Pengaturan seperti widget lain.

## Baru di 0.3.0

- **Tambah aplikasi pakai pencarian**, bukan lagi jendela pilih berkas: Pengaturan → Tambah…,
  atau klik tombol **+** di dock, lalu ketik nama aplikasinya (mis. `Outlook`, `Edge`), klik kartunya.
  Aplikasi yang sudah ada diberi tanda "✓ di dock".
- **Taskbar Windows: sembunyikan total (eksperimental)** — menghapus taskbar dari layar, bukan hanya
  auto-hide. Kembalikan lewat menu baki → "Tampilkan taskbar Windows lagi" (otomatis dikembalikan
  saat NusaDock ditutup).

## Baru di 0.2.0

- **Dua tema**: Gelap, Terang, atau ikuti Windows.
- **Dock bisa disembunyikan**: otomatis menghilang saat kursor menjauh dan muncul lagi
  saat kursor diarahkan ke tepi layar (bisa dimatikan). Selain itu ada tombol
  **Sembunyikan** di Pengaturan, menu baki sistem, dan tombol pintas `Ctrl + Alt + D`.
- **Aplikasi bisa diatur**: daftar aplikasi di Pengaturan punya tombol ✕ untuk melepas,
  tombol **Tambah…** untuk memilih aplikasi sendiri, dan klik kanan pada ikon di dock
  juga melepasnya. Ikon diambil dari aplikasi aslinya, bukan ikon dokumen generik.
- **Opsi "Selalu di atas aplikasi lain"** bisa dimatikan kalau dock tidak boleh
  menutupi jendela kerja.

## Yang bisa dilakukan

- **Pintasan aplikasi** — diambil dari Start Menu. Klik untuk membuka.
- **Cuaca** — suhu, kondisi, dan prakiraan 5 hari (sumber Open-Meteo). Kota diatur
  di Pengaturan.
- **CPU & RAM** — angka langsung, diperbarui tiap 2 detik.
- **Baterai** — hanya muncul di laptop.
- **Agenda & kalender** — tambah jadwal; agenda terdekat tampil di dock.
- **Tugas & catatan** — daftar tugas dengan centang, plus catatan cepat.
- **Berkas cepat** — Unduhan, Dokumen, Recycle Bin.
- **Pengaturan** — tema, posisi dock (bawah/atas), ukuran ikon, kepekatan kaca, widget
  mana yang tampil, kota cuaca, mulai otomatis saat Windows menyala.
- **Tombol pintas** `Ctrl + Alt + D` untuk menyembunyikan / menampilkan dock.
- **Baki sistem** (ikon di pojok kanan bawah): tampil/sembunyi, tema, posisi, dan keluar.

## Cara memunculkan dock lagi kalau hilang

1. Arahkan kursor ke tepi layar tempat dock berada (bawah atau atas), atau
2. tekan `Ctrl + Alt + D`, atau
3. klik ikon NusaDock di baki sistem (pojok kanan bawah; mungkin tersembunyi di tanda ^).

## Yang perlu diketahui

- Semua data (tugas, catatan, agenda, setelan) disimpan di komputer sendiri, di
  `%APPDATA%\NusaDock`. Tidak ada data yang dikirim ke server mana pun.
- Hanya cuaca yang memakai internet.
- Opsi **"Taskbar Windows: auto-hide"** mengubah setelan taskbar menjadi auto-hide, lalu memulai
  ulang Explorer. Perlu diketahui: auto-hide berarti taskbar **masih muncul** saat kursor menyentuh
  tepi layar — itu perilaku Windows, bukan kerusakan.
- Opsi **"Taskbar Windows: sembunyikan total"** menghapus taskbar beserta tombol Start dari layar.
  Ini eksperimental. Kalau NusaDock ditutup atau crash sementara taskbar disembunyikan, buka
  Task Manager (Ctrl+Shift+Esc) → File → Run new task → ketik `explorer.exe` → Enter.
- Belum ada di versi ini: notifikasi aplikasi lain dan efek blur wallpaper asli
  (efek kaca sekarang dibuat dengan CSS).
- Menghapus aplikasi: hapus foldernya. Kalau opsi "mulai saat Windows menyala" pernah
  dinyalakan, matikan dulu dari Pengaturan supaya tidak ada sisa entri autostart.

Dibuat oleh AZZAM Indonesia Digital.
