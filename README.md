# NusaDock

Dock pintar untuk Windows — peluncur aplikasi dan widget langsung di layar, tanpa menutupi
jendela kerja. Ditulis dengan Electron, ringan (~300 KB kode, tanpa framework UI), semua data
disimpan lokal di komputer pengguna.

*A smart dock for Windows: app launcher plus widgets — clock, weather, calendar, tasks, pomodoro,
radio, prayer times and Qur'an review — built with Electron. Indonesian-first UI.*

![Tampilan NusaDock](docs/tangkapan-dock.png)

## Fitur

- **Peluncur aplikasi** — ambil ikon asli dari Start Menu, tambah/lepas lewat panel ber-pencarian.
- **Tombol melayang (FAB)** — dock bisa dikecilkan jadi satu tombol 56 px yang bisa digeser.
- **Jam, tanggal, cuaca** (Open-Meteo) dan **CPU/RAM/baterai** langsung di dock.
- **Agenda & kalender bulanan**, daftar tugas, catatan cepat.
- **Pomodoro** yang tetap berjalan saat panel ditutup atau aplikasi dibuka ulang.
- **Kuota AI** — pantau batas pemakaian ChatGPT, Claude, Gemini, Cursor, Grok (diisi manual,
  karena provider tidak membuka kuota akun lewat API).
- **Musik** — radio (Radio Garden), berkas musik lokal, dan kendali Winamp.
- **Running text** dzikir + hitungan waktu shalat (data Kemenag via MyQuran, cadangan Aladhan).
- **Murajaah Al-Qur'an** — teks per ayat, audio, mode hafalan, progres tersimpan.
- Tema terang/gelap/otomatis, sembunyi otomatis, hotkey, menu baki, autostart.
- Opsi taskbar Windows: auto-hide atau sembunyikan total (eksperimental).

## Unduh

Rilis siap pakai ada di halaman [Releases](../../releases) (`NusaDock-<versi>-win64.zip`).
Ekstrak ke folder mana pun, lalu jalankan `NusaDock.exe`. Panduan lengkap: [README-PAKAI.md](README-PAKAI.md).

Windows bisa menampilkan peringatan "Windows protected your PC" karena aplikasi ini belum
ditandatangani sertifikat penandatangan kode — pilih **More info → Run anyway**.

## Jalankan dari sumber

```bash
npm install
npm start
```

## Membuat paket Windows

Dari Windows:

```bash
npm install
npm run pack
```

Hasilnya di `dist/NusaDock-win32-x64/`. Untuk rilis, buang folder `locales` selain
`en-US.pak` dan `id.pak` (menghemat ±40 MB), lalu zip foldernya. CI di
`.github/workflows/rilis.yml` melakukan ini otomatis saat tag `v*` didorong.

## Struktur

```
main.js            proses utama: jendela, IPC, cuaca, shalat, radio, taskbar
preload.js         jembatan contextBridge (tanpa nodeIntegration)
renderer/          index.html · style.css · app.js — seluruh UI dan widget
assets/            ikon, daftar radio, dzikir
tools/             uji otomatis lewat Chrome DevTools Protocol (tanpa pustaka tambahan)
```

Data pengguna ada di `%APPDATA%\NusaDock` (`settings.json`, `data.json`, `icons.json`).

## Uji

Uji memakai Electron headless (xvfb) dan CDP lewat `WebSocket` bawaan Node 22:

```bash
xvfb-run -a npx electron . --no-sandbox --remote-debugging-port=9222 &
node tools/cek-widget.mjs 9222      # keadaan widget musik
node tools/uji-musik.mjs 9222       # panel musik
node tools/uji-tiker.mjs 9222       # running text dzikir & jadwal shalat
bash tools/uji-aplikasi.sh 9224     # daftar aplikasi (14 pemeriksaan)
```

Hapus `~/.config/NusaDock` sebelum tiap rangkaian uji supaya keadaan bersih.

## Kontribusi

Issue dan pull request diterima. Untuk perubahan besar, buka issue dulu supaya arahnya
disepakati. Gaya kode: JavaScript biasa (tanpa build step), komentar berbahasa Indonesia,
tanpa dependensi runtime tambahan bila bisa.

## Lisensi

MIT — lihat [LICENSE](LICENSE). Dibuat oleh AZZAM Indonesia Digital.
