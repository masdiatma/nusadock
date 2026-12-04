/* NusaDock — antar muka dock */
const el = (id) => document.getElementById(id);
const root = el('root');
const panel = el('panel');
const panelJudul = el('panel-judul');
const panelIsi = el('panel-isi');

let S = null;          // setelan
let D = null;          // data (tugas, agenda, catatan)
let cuacaData = null;
let stats = { cpu: 0, memPct: 0 };
let panelAktif = null;
let bulanKal = new Date();
let filterApp = '';
let daftarApp = [];    // semua aplikasi (untuk panel pencarian)
let pin = [];          // aplikasi yang tampil di dock
let tabTugas = 'tugas';
let PLATFORM = 'win32';  // diisi dari state: proses utama (win32/linux/darwin)

/* --------------------------------------------------------------- utilitas */

const angka2 = (n) => String(n).padStart(2, '0');
const jamTeks = (d) => `${angka2(d.getHours())}:${angka2(d.getMinutes())}`;
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const BULAN_PDK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const escape = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hurufAwal = (nama) => (nama || '?').trim().charAt(0).toUpperCase();

/* ---------------------------------------------------------------- ukuran */

let ukuranTerakhir = { w: 0, h: 0 };
let LAYAR = { w: 1280, h: 800 };

/* Kurangi isi dock bertahap kalau layar tidak cukup lebar. */
function aturKepadatan() {
  const tersedia = (LAYAR.w || 1280) - 40;
  for (let tingkat = 0; tingkat <= 3; tingkat++) {
    root.classList.remove('padat1', 'padat2', 'padat3');
    if (tingkat >= 1) root.classList.add('padat1');
    if (tingkat >= 2) root.classList.add('padat2');
    if (tingkat >= 3) root.classList.add('padat3');
    if (el('dock').getBoundingClientRect().width <= tersedia) return;
  }
}

function sesuaikan() {
  aturKepadatan();
  // Mode tombol melayang: jendela SELALU 56 px (ditentukan main). Jangan ukur isi —
  // #root memakai 100vw/100vh sehingga mengukur di sini membuat ukuran jendela
  // memberi umpan balik ke dirinya sendiri dan tombol tampak membesar saat digeser.
  if (document.body.dataset.tampil === 'fab') return;
  const r = root.getBoundingClientRect();
  const w = Math.ceil(r.width) + 2;
  const h = Math.ceil(r.height) + 2;
  if (w === ukuranTerakhir.w && h === ukuranTerakhir.h) return;
  ukuranTerakhir = { w, h };
  window.dock.resize(w, h);
}
new ResizeObserver(sesuaikan).observe(root);
window.addEventListener('resize', sesuaikan);

/* ------------------------------------------------------------- tema */

function temaTerpilih() {
  const t = (S && S.tema) || 'auto';
  if (t === 'auto') {
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches) ? 'terang' : 'gelap';
  }
  return t;
}

function terapkanTema() {
  document.body.dataset.tema = temaTerpilih();
}
if (window.matchMedia) {
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  const ubah = () => { if (!S || S.tema === 'auto') terapkanTema(); };
  if (mq.addEventListener) mq.addEventListener('change', ubah);
}

/* --------------------------------------------------------------- jam/tanggal */

function jam() {
  const d = new Date();
  el('jam-teks').textContent = jamTeks(d);
  el('jam-tanggal').textContent = `${HARI[d.getDay()].slice(0, 3)}, ${d.getDate()} ${BULAN_PDK[d.getMonth()]}`;
}

/* ------------------------------------------------------------------- cuaca */

async function muatCuaca() {
  const r = await window.dock.cuaca();
  if (!r.ok) {
    el('cuaca-kota').textContent = 'cuaca offline';
    el('cuaca-ikon').textContent = '🌡️';
    return;
  }
  cuacaData = r.data;
  el('cuaca-ikon').textContent = cuacaData.ikon;
  el('cuaca-suhu').textContent = cuacaData.suhu + '°';
  el('cuaca-kota').textContent = cuacaData.kota.split(',')[0];
  if (panelAktif === 'cuaca') renderCuaca();
}

/* -------------------------------------------------------------- data widget */

function agendaBerikut() {
  const now = new Date();
  return (D.agenda || [])
    .filter((a) => !a.selesai && a.waktu)
    .map((a) => ({ ...a, t: new Date(a.waktu) }))
    .filter((a) => a.t > now)
    .sort((a, b) => a.t - b.t)[0] || null;
}

function segarkanRingkasan() {
  const a = agendaBerikut();
  if (a) {
    el('agenda-judul').textContent = a.judul;
    el('agenda-waktu').textContent = `${HARI[a.t.getDay()].slice(0, 3)} ${jamTeks(a.t)}`;
  } else {
    el('agenda-judul').textContent = 'Kosong';
    el('agenda-waktu').textContent = 'Tidak ada agenda';
  }
  const sisa = (D.tugas || []).filter((t) => !t.selesai).length;
  el('tugas-sisa').textContent = String(sisa);
}

async function simpanData(bagian) {
  await window.dock.simpanData(bagian, D[bagian]);
}

/* ------------------------------------------------------------------ panel */

function tutupPanel() {
  hentikanAyat();
  panelAktif = null;
  panel.hidden = true;
  panelIsi.innerHTML = '';
  sesuaikan();
}

const JUDUL = { semua: 'Semua aplikasi', tambah: 'Tambah aplikasi ke dock', kalender: 'Kalender', tugas: 'Tugas & catatan', cuaca: 'Cuaca', ai: 'Kuota AI', pomodoro: 'Pomodoro', musik: 'Musik — radio & pemutar', murajaah: 'Murajaah Al-Qur\'an', tiker: 'Running text — dzikir & jadwal shalat', pengaturan: 'Pengaturan' };

async function bukaPanel(nama) {
  if (panelAktif === nama) { tutupPanel(); return; }
  panelAktif = nama;
  panel.hidden = false;
  panelJudul.textContent = JUDUL[nama] || nama;
  panelIsi.scrollTop = 0;
  await gambarPanel();
  sesuaikan();
}

async function gambarPanel() {
  if (!panelAktif) return;
  if (panelAktif === 'semua') return renderAplikasi();
  if (panelAktif === 'tambah') return renderTambah();
  if (panelAktif === 'kalender') return renderKalender();
  if (panelAktif === 'tugas') return renderTugas();
  if (panelAktif === 'cuaca') return renderCuaca();
  if (panelAktif === 'ai') return renderKuota();
  if (panelAktif === 'pomodoro') return renderPomodoro();
  if (panelAktif === 'musik') return renderMusik();
  if (panelAktif === 'murajaah') return renderMurajaah();
  if (panelAktif === 'tiker') return renderTiker();
  if (panelAktif === 'pengaturan') return renderPengaturan();
}

/* ---------------------------------------------------------- pintasan aplikasi */

async function gambarPintasan() {
  const wadah = el('pintasan');
  pin = await window.dock.pintasan();
  wadah.innerHTML = '';
  pin.forEach((a) => {
    const b = document.createElement('button');
    b.className = 'ubin';
    b.title = `${a.name} — klik untuk buka · klik kanan untuk melepas dari dock`;
    b.innerHTML = a.icon ? `<img src="${a.icon}" alt="">` : `<span class="huruf">${escape(hurufAwal(a.name))}</span>`;
    b.addEventListener('click', () => window.dock.bukaAplikasi(a.path));
    b.addEventListener('contextmenu', async (e) => {
      e.preventDefault();
      await window.dock.hapusPintasan(a.path);
      await gambarPintasan();
      if (panelAktif === 'pengaturan') renderPengaturan();
    });
    wadah.appendChild(b);
  });
  if (pin.length < 8) {
    const b = document.createElement('button');
    b.className = 'ubin';
    b.title = 'Tambah aplikasi ke dock';
    b.innerHTML = `<span class="huruf plus">+</span>`;
    b.addEventListener('click', () => bukaPanel('tambah'));
    wadah.appendChild(b);
  }
  sesuaikan();
}

async function tambahAplikasi() {
  const a = await window.dock.pilihAplikasi();
  if (!a) return;
  await window.dock.tambahPintasan({ name: a.name, path: a.path });
  await gambarPintasan();
  if (panelAktif === 'pengaturan') renderPengaturan();
}

/* ------------------------------------------------------------- panel: apps */

async function renderAplikasi() {
  panelIsi.innerHTML = `
    <input class="cari" id="cari-app" placeholder="Cari aplikasi…" value="${escape(filterApp)}" autocomplete="off">
    <div class="kisi-app" id="kisi-app"><div class="kosong">memuat…</div></div>
    <div class="set-kaki">Klik untuk membuka · klik kanan untuk menyematkan atau melepas dari dock.</div>`;
  const input = el('cari-app');
  input.focus();
  input.addEventListener('input', () => { filterApp = input.value; isiKisiApp(); });
  if (!daftarApp.length) {
    el('kisi-app').innerHTML = `<div class="kosong">membaca aplikasi…</div>`;
    daftarApp = await window.dock.semuaAplikasi();
    if (panelAktif !== 'semua') return;
  }
  isiKisiApp();
}

function isiKisiApp() {
  const kisi = el('kisi-app');
  if (!kisi) return;
  const q = filterApp.toLowerCase().trim();
  const hasil = daftarApp.filter((a) => !q || a.name.toLowerCase().includes(q)).slice(0, 60);
  if (!hasil.length) {
    kisi.innerHTML = `<div class="kosong">Tidak ada aplikasi yang cocok.</div>`;
    return;
  }
  const terpasang = new Set(pin.map((p) => p.path));
  kisi.innerHTML = hasil.map((a) => `
    <button class="app-kartu" data-path="${escape(a.path)}" data-nama="${escape(a.name)}" title="${a.name}">
      ${a.icon ? `<img src="${a.icon}" alt="">` : `<span class="huruf">${escape(hurufAwal(a.name))}</span>`}
      <span>${escape(a.name)}</span>
      ${terpasang.has(a.path) ? '<span class="tanda-semat">● di dock</span>' : ''}
    </button>`).join('');
  kisi.querySelectorAll('.app-kartu').forEach((b) => {
    b.addEventListener('click', () => window.dock.bukaAplikasi(b.dataset.path));
    b.addEventListener('contextmenu', async (e) => {
      e.preventDefault();
      const sudah = pin.some((p) => p.path === b.dataset.path);
      if (sudah) await window.dock.hapusPintasan(b.dataset.path);
      else await window.dock.tambahPintasan({ name: b.dataset.nama, path: b.dataset.path });
      await gambarPintasan();
      isiKisiApp();
    });
  });
}

/* ------------------------------------------------- panel: tambah aplikasi */

async function renderTambah() {
  panelIsi.innerHTML = `
    <input class="cari" id="cari-tambah" placeholder="Ketik nama aplikasi, misal Outlook atau Edge…" autocomplete="off">
    <div class="kisi-app" id="kisi-tambah"><div class="kosong">membaca daftar aplikasi…</div></div>
    <div class="set-baris" style="border:0;margin-top:6px">
      <div class="ket">Aplikasi tidak ada di daftar? Pilih berkasnya langsung (mis. dari folder Program Files).</div>
      <button class="tombol-kecil" id="pilih-berkas">Pilih berkas .exe…</button>
    </div>`;

  if (!daftarApp.length) daftarApp = await window.dock.semuaAplikasi();
  if (panelAktif !== 'tambah') return;

  const input = el('cari-tambah');
  input.focus();
  const gambar = () => {
    const kisi = el('kisi-tambah');
    if (!kisi) return;
    const q = (input.value || '').toLowerCase().trim();
    const hasil = daftarApp.filter((a) => !q || a.name.toLowerCase().includes(q)).slice(0, 80);
    if (!hasil.length) {
      kisi.innerHTML = `<div class="kosong">Tidak ada aplikasi yang cocok.<br>Pakai tombol “Pilih berkas .exe…” di bawah.</div>`;
      return;
    }
    kisi.innerHTML = hasil.map((a) => {
      const sudah = pin.some((p2) => p2.path === a.path);
      return `<button class="app-kartu" data-path="${escape(a.path)}" data-nama="${escape(a.name)}" ${sudah ? 'disabled style="opacity:.45;cursor:default"' : ''}>
        ${a.icon ? `<img src="${a.icon}" alt="">` : `<span class="huruf">${escape(hurufAwal(a.name))}</span>`}
        <span>${escape(a.name)}</span>
        ${sudah ? '<span class="tanda-semat">✓ di dock</span>' : ''}
      </button>`;
    }).join('');
    kisi.querySelectorAll('.app-kartu:not([disabled])').forEach((b) => {
      b.addEventListener('click', async () => {
        await window.dock.tambahPintasan({ name: b.dataset.nama, path: b.dataset.path });
        await gambarPintasan();
        gambar();
      });
    });
  };
  input.addEventListener('input', gambar);
  gambar();

  el('pilih-berkas').onclick = async () => {
    const a = await window.dock.pilihAplikasi();
    if (!a) return;
    await window.dock.tambahPintasan({ name: a.name, path: a.path });
    await gambarPintasan();
    daftarApp = [];
    renderTambah();
  };
}

/* --------------------------------------------------------- panel: kalender */

function renderKalender() {
  const th = bulanKal.getFullYear();
  const bl = bulanKal.getMonth();
  const pertama = new Date(th, bl, 1);
  const mulai = (pertama.getDay() + 6) % 7; // Senin = 0
  const jml = new Date(th, bl + 1, 0).getDate();
  const sebelum = new Date(th, bl, 0).getDate();
  const now = new Date();
  const tglAgenda = new Set((D.agenda || []).filter((a) => !a.selesai).map((a) => (a.waktu || '').slice(0, 10)));

  let sel = '';
  for (let i = 0; i < mulai; i++) sel += `<div class="kal-sel luar">${sebelum - mulai + 1 + i}</div>`;
  for (let d = 1; d <= jml; d++) {
    const kunci = `${th}-${angka2(bl + 1)}-${angka2(d)}`;
    const ini = d === now.getDate() && bl === now.getMonth() && th === now.getFullYear();
    sel += `<div class="kal-sel ${ini ? 'ini' : ''} ${tglAgenda.has(kunci) ? 'ada-agenda' : ''}">${d}</div>`;
  }
  const sisa = (7 - ((mulai + jml) % 7)) % 7;
  for (let i = 1; i <= sisa; i++) sel += `<div class="kal-sel luar">${i}</div>`;

  const agenda = (D.agenda || [])
    .filter((a) => !a.selesai)
    .map((a) => ({ ...a, t: new Date(a.waktu) }))
    .filter((a) => a.t.getMonth() === bl && a.t.getFullYear() === th)
    .sort((a, b) => a.t - b.t)
    .slice(0, 5);

  panelIsi.innerHTML = `
    <div class="kal-kepala">
      <b>${BULAN[bl]} ${th}</b>
      <div class="kal-nav">
        <button id="kal-mundur">‹</button>
        <button id="kal-maju">›</button>
      </div>
    </div>
    <div class="kal-kisi">
      ${['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((h) => `<div class="hari">${h}</div>`).join('')}
      ${sel}
    </div>
    <div class="kal-daftar">
      <div class="set-kecil" style="margin-bottom:6px">Agenda bulan ini</div>
      ${agenda.length ? agenda.map((a) => `
        <div class="baris"><span>${escape(a.judul)}</span>
          <small style="margin-left:auto;color:var(--teks-2)">${a.t.getDate()} ${BULAN_PDK[a.t.getMonth()]} · ${jamTeks(a.t)}</small>
        </div>`).join('') : `<div class="kosong">Belum ada agenda.</div>`}
      <div class="tambah">
        <input type="text" id="agenda-baru" placeholder="Nama agenda…">
        <input type="date" id="agenda-tanggal" style="max-width:132px">
        <input type="time" id="agenda-jam" style="max-width:96px">
        <button id="agenda-simpan">Tambah</button>
      </div>
    </div>`;

  el('kal-mundur').onclick = () => { bulanKal = new Date(th, bl - 1, 1); renderKalender(); };
  el('kal-maju').onclick = () => { bulanKal = new Date(th, bl + 1, 1); renderKalender(); };
  const hariIni = `${new Date().getFullYear()}-${angka2(new Date().getMonth() + 1)}-${angka2(new Date().getDate())}`;
  const isiTgl = el('agenda-tanggal');
  if (!isiTgl.value) isiTgl.value = hariIni;
  const isiJam = el('agenda-jam');
  if (!isiJam.value) isiJam.value = '09:00';

  el('agenda-simpan').onclick = async () => {
    const judul = el('agenda-baru').value.trim();
    if (!judul) { el('agenda-baru').focus(); return; }
    const tanggal = el('agenda-tanggal').value || hariIni;
    const jam = el('agenda-jam').value || '09:00';
    D.agenda.push({ id: uid(), judul, waktu: `${tanggal}T${jam}`, selesai: false });
    await simpanData('agenda');
    segarkanRingkasan();
    renderKalender();
  };
}

/* ---------------------------------------------------- panel: tugas & catatan */

function renderTugas() {
  const tugas = D.tugas || [];
  panelIsi.innerHTML = `
    <div class="pilihan" style="margin-bottom:10px">
      <button class="${tabTugas === 'tugas' ? 'aktif' : ''}" data-tab="tugas">Tugas</button>
      <button class="${tabTugas === 'catatan' ? 'aktif' : ''}" data-tab="catatan">Catatan cepat</button>
    </div>
    <div id="isi-tugas"></div>`;

  panelIsi.querySelectorAll('[data-tab]').forEach((b) => {
    b.onclick = () => { tabTugas = b.dataset.tab; renderTugas(); };
  });

  const wadah = el('isi-tugas');
  if (tabTugas === 'tugas') {
    wadah.innerHTML = (tugas.length ? tugas.map((t) => `
      <div class="baris ${t.selesai ? 'teks-selesai' : ''}" data-id="${t.id}">
        <div class="cek ${t.selesai ? 'selesai' : ''}" data-cek="${t.id}">${t.selesai ? '✓' : ''}</div>
        <span>${escape(t.teks)}</span>
        <button class="hapus" data-hapus="${t.id}" title="Hapus">✕</button>
      </div>`).join('') : `<div class="kosong">Belum ada tugas. Tambah di bawah.</div>`)
      + `<div class="tambah"><input type="text" id="tugas-baru" placeholder="Tugas baru…"><button id="tugas-simpan">Tambah</button></div>`;

    el('tugas-simpan').onclick = tambahTugas;
    el('tugas-baru').onkeydown = (e) => { if (e.key === 'Enter') tambahTugas(); };
    wadah.querySelectorAll('[data-cek]').forEach((c) => {
      c.onclick = async () => {
        const t = D.tugas.find((x) => x.id === c.dataset.cek);
        if (!t) return;
        t.selesai = !t.selesai;
        await simpanData('tugas');
        segarkanRingkasan();
        renderTugas();
      };
    });
    wadah.querySelectorAll('[data-hapus]').forEach((h) => {
      h.onclick = async () => {
        D.tugas = D.tugas.filter((x) => x.id !== h.dataset.hapus);
        await simpanData('tugas');
        segarkanRingkasan();
        renderTugas();
      };
    });
  } else {
    wadah.innerHTML = `<textarea id="catatan" style="width:100%;height:230px;border-radius:12px;border:1px solid var(--input-garis);background:var(--input-bg);color:var(--teks);padding:10px;font:inherit;font-size:12.5px;resize:none" placeholder="Tulis apa saja… tersimpan otomatis.">${escape(D.catatan || '')}</textarea>
      <div class="set-kaki">Tersimpan otomatis di komputer ini.</div>`;
    const ta = el('catatan');
    let tmr = null;
    ta.oninput = () => {
      clearTimeout(tmr);
      tmr = setTimeout(async () => {
        D.catatan = ta.value;
        await simpanData('catatan');
      }, 500);
    };
  }
}

async function tambahTugas() {
  const i = el('tugas-baru');
  const teks = (i.value || '').trim();
  if (!teks) return;
  D.tugas.push({ id: uid(), teks, selesai: false });
  await simpanData('tugas');
  segarkanRingkasan();
  renderTugas();
  const n = el('tugas-baru');
  if (n) n.focus();
}

/* ------------------------------------------------------------- panel: cuaca */

function renderCuaca() {
  if (!cuacaData) {
    panelIsi.innerHTML = `<div class="kosong">Memuat cuaca…</div>`;
    muatCuaca();
    return;
  }
  const c = cuacaData;
  panelIsi.innerHTML = `
    <div class="cuaca-atas">
      <div style="font-size:46px">${c.ikon}</div>
      <div>
        <div class="cuaca-besar">${c.suhu}°C</div>
        <div class="cuaca-ket"><small>${escape(c.kondisi)} · terasa ${c.terasa}°C<br>${escape(c.kota)} · lembap ${c.kelembapan}% · angin ${c.angin} km/j</small></div>
      </div>
    </div>
    <div class="cuaca-hari">
      ${(c.prakiraan || []).map((p) => `<div>${p.hari}<b>${p.ikon}</b>${p.maks}°<span>${p.min}° · ${p.hujan}%</span></div>`).join('')}
    </div>
    <div class="set-kaki">Sumber: Open-Meteo · diperbarui tiap 10 menit · kota diatur di Pengaturan.</div>`;
}

/* -------------------------------------------------------- panel: pengaturan */

async function renderPengaturan() {
  pin = await window.dock.pintasan();
  const barisSaklar = (kunci, label, ket, aktif) => `
    <div class="set-baris">
      <div><div class="label">${label}</div>${ket ? `<div class="ket">${ket}</div>` : ''}</div>
      <button class="saklar ${aktif ? 'on' : ''}" data-saklar="${kunci}"></button>
    </div>`;

  const temaAktif = S.tema || 'auto';
  const daftarPin = pin.length ? pin.map((a) => `
      <div class="app-baris" data-app="${escape(a.path)}">
        ${a.icon ? `<img src="${a.icon}" alt="">` : `<span class="huruf">${escape(hurufAwal(a.name))}</span>`}
        <span class="nama">${escape(a.name)}</span>
        <button class="buang" data-buang="${escape(a.path)}" title="Lepas dari dock">✕</button>
      </div>`).join('') : `<div class="kosong" style="padding:10px 0">Belum ada aplikasi di dock.</div>`;

  panelIsi.innerHTML = `
    <div class="set-baris">
      <div><div class="label">Tema tampilan</div><div class="ket">Ikuti Windows, atau pilih sendiri.</div></div>
      <div class="pilihan">
        <button data-tema="auto" class="${temaAktif === 'auto' ? 'aktif' : ''}">Otomatis</button>
        <button data-tema="terang" class="${temaAktif === 'terang' ? 'aktif' : ''}">Terang</button>
        <button data-tema="gelap" class="${temaAktif === 'gelap' ? 'aktif' : ''}">Gelap</button>
      </div>
    </div>
    <div class="set-baris" style="align-items:flex-start">
      <div style="flex:1">
        <div class="label">Aplikasi di dock</div>
        <div class="ket">Klik ✕ untuk melepas. Klik kanan ikon di dock juga bisa melepas.</div>
        <div class="daftar-app">${daftarPin}</div>
      </div>
      <div style="display:flex;flex-direction:column;gap:6px">
        <button class="tombol-kecil" id="pilih-app">Tambah…</button>
        ${pin.length ? '<button class="tombol-kecil" id="kosong-app">Kosongkan</button>' : ''}
      </div>
    </div>

    <div class="set-baris">
      <div><div class="label">Tampilan</div><div class="ket">Tombol melayang: hanya satu tombol kecil yang tidak menutupi layar — dock muncul saat diklik, dan bisa digeser ke mana saja.</div></div>
      <div class="pilihan">
        <button data-mode="tombol" class="${S.mode !== 'dock' ? 'aktif' : ''}">Tombol melayang</button>
        <button data-mode="dock" class="${S.mode === 'dock' ? 'aktif' : ''}">Dock di tepi</button>
      </div>
    </div>

    ${barisSaklar('autoSembunyi', 'Sembunyi otomatis', 'Dock menghilang saat kursor menjauh, dan muncul lagi saat kursor ke tepi layar.', S.autoSembunyi)}
    ${barisSaklar('selaluDiAtas', 'Selalu di atas aplikasi lain', 'Matikan bila dock tidak boleh menutupi jendela kerja.', S.selaluDiAtas)}
    <div class="set-baris">
      <div><div class="label">Posisi dock</div><div class="ket">Di bawah atau di atas layar.</div></div>
      <div class="pilihan">
        <button data-pos="bawah" class="${S.posisi === 'bawah' ? 'aktif' : ''}">Bawah</button>
        <button data-pos="atas" class="${S.posisi === 'atas' ? 'aktif' : ''}">Atas</button>
      </div>
    </div>
    <div class="set-baris">
      <div><div class="label">Ukuran ikon</div><div class="ket">${S.ukuranIkon} piksel</div></div>
      <input type="range" min="22" max="46" step="2" value="${S.ukuranIkon}" id="rng-ikon" style="width:130px">
    </div>
    <div class="set-baris">
      <div><div class="label">Kepekatan kaca</div><div class="ket">${Math.round((S.opacity || .86) * 100)}%</div></div>
      <input type="range" min="45" max="100" step="1" value="${Math.round((S.opacity || .86) * 100)}" id="rng-opak" style="width:130px">
    </div>

    ${barisSaklar('aplikasi', 'Tampilkan pintasan aplikasi', 'Sembunyikan seluruh deretan ikon aplikasi.', S.widgets.aplikasi)}
    ${barisSaklar('jam', 'Jam & tanggal', '', S.widgets.jam)}
    ${barisSaklar('cuaca', 'Cuaca', 'Butuh internet. Kota diatur di bawah.', S.widgets.cuaca)}
    ${barisSaklar('sistem', 'CPU & RAM', 'Angka langsung dari komputer.', S.widgets.sistem)}
    ${barisSaklar('baterai', 'Baterai', 'Hanya muncul di laptop.', S.widgets.baterai)}
    ${barisSaklar('agenda', 'Agenda', 'Pengingat & jadwal.', S.widgets.agenda)}
    ${barisSaklar('tugas', 'Tugas', 'Daftar tugas harian.', S.widgets.tugas)}
    ${barisSaklar('folder', 'Berkas cepat', 'Unduhan, Dokumen, Recycle Bin.', S.widgets.folder)}
    ${barisSaklar('ai', 'Kuota AI', 'ChatGPT, Claude, Gemini, Cursor, Grok — diisi sendiri.', S.widgets.ai)}
    ${barisSaklar('pomodoro', 'Pomodoro', 'Timer fokus + istirahat, dengan notifikasi Windows.', S.widgets.pomodoro)}
    ${barisSaklar('musik', 'Musik (radio & pemutar)', 'Radio sunnah dari Radio Garden, berkas musik di komputer, dan kendali Winamp.', S.widgets.musik)}
    ${barisSaklar('tiker', 'Running text dzikir & shalat', 'Teks berjalan di atas dock: hitungan waktu shalat berikutnya dan dzikir ringkas.', S.widgets.tiker)}

    <div class="set-baris">
      <div><div class="label">Kota cuaca</div><div class="ket">Contoh: Jakarta, Bandung, Surabaya.</div></div>
      <div class="set-kecil">
        <input id="input-kota" class="kotak-input" value="${escape(S.kota || 'Jakarta')}" style="width:130px">
        <button id="simpan-kota" class="tombol-kecil">Simpan</button>
      </div>
    </div>
    ${barisSaklar('autostart', 'Mulai saat Windows menyala', 'Dock langsung ada setelah login.', S.autostart)}
    ${barisSaklar('taskbar', 'Taskbar Windows: auto-hide', 'Taskbar disembunyikan, tapi muncul lagi saat kursor menyentuh tepi layar — itu memang perilaku Windows. Perlu Explorer dimulai ulang.', S.taskbarAutoHide)}
    ${barisSaklar('taskbarTotal', 'Taskbar Windows: sembunyikan total (eksperimental)', 'Menghapus taskbar dari layar, termasuk tombol Start. Kembalikan lewat menu baki “Tampilkan taskbar Windows lagi”. Otomatis dikembalikan saat NusaDock ditutup.', S.taskbarSembunyiTotal)}

    <div class="set-baris">
      <div><div class="label">Sembunyikan dock sekarang</div><div class="ket">Munculkan lagi dengan Ctrl+Alt+D, atau arahkan kursor ke tepi layar.</div></div>
      <button id="btn-sembunyi" class="tombol-kecil">Sembunyikan</button>
    </div>
    <div class="set-kaki">NusaDock ${escape(S.versi || '')} · dibuat oleh AZZAM Indonesia Digital<br>Semua data (tugas, catatan, agenda) tersimpan di komputer ini, tidak dikirim ke mana pun.</div>`;

  panelIsi.querySelectorAll('[data-tema]').forEach((b) => {
    b.onclick = async () => {
      S = await window.dock.simpanSetelan({ tema: b.dataset.tema });
      terapkanTema();
      renderPengaturan();
    };
  });
  panelIsi.querySelectorAll('[data-mode]').forEach((b) => {
    b.onclick = async () => {
      S = await window.dock.simpanSetelan({ mode: b.dataset.mode });
      document.body.dataset.tampil = (S.mode === 'dock') ? 'dock' : 'fab';
      terapkanSetelan();
      renderPengaturan();
    };
  });
  panelIsi.querySelectorAll('[data-pos]').forEach((b) => {
    b.onclick = async () => {
      S = await window.dock.simpanSetelan({ posisi: b.dataset.pos });
      terapkanSetelan();
      renderPengaturan();
    };
  });
  panelIsi.querySelectorAll('[data-saklar]').forEach((b) => {
    b.onclick = async () => {
      const k = b.dataset.saklar;
      if (k === 'autostart') {
        S = await window.dock.simpanSetelan({ autostart: !S.autostart });
      } else if (k === 'taskbar') {
        const on = !S.taskbarAutoHide;
        await window.dock.taskbarAutoHide(on);
        S = await window.dock.simpanSetelan({ taskbarAutoHide: on });
      } else if (k === 'taskbarTotal') {
        const on = !S.taskbarSembunyiTotal;
        await window.dock.taskbarSembunyiTotal(on);
        S = await window.dock.simpanSetelan({ taskbarSembunyiTotal: on });
      } else if (k === 'autoSembunyi' || k === 'selaluDiAtas') {
        S = await window.dock.simpanSetelan({ [k]: !S[k] });
      } else {
        const w = { ...S.widgets, [k]: !S.widgets[k] };
        S = await window.dock.simpanSetelan({ widgets: w });
      }
      terapkanSetelan();
      renderPengaturan();
    };
  });
  panelIsi.querySelectorAll('[data-buang]').forEach((b) => {
    b.onclick = async () => {
      await window.dock.hapusPintasan(b.dataset.buang);
      await gambarPintasan();
      renderPengaturan();
    };
  });
  el('rng-ikon').oninput = (e) => {
    S.ukuranIkon = Number(e.target.value);
    document.documentElement.style.setProperty('--ikon', S.ukuranIkon + 'px');
    sesuaikan();
  };
  el('rng-ikon').onchange = () => window.dock.simpanSetelan({ ukuranIkon: S.ukuranIkon });
  el('rng-opak').oninput = (e) => {
    S.opacity = Number(e.target.value) / 100;
    document.documentElement.style.setProperty('--kaca-alpha', S.opacity);
  };
  el('rng-opak').onchange = () => window.dock.simpanSetelan({ opacity: S.opacity });
  el('simpan-kota').onclick = async () => {
    const kota = el('input-kota').value.trim() || 'Jakarta';
    S = await window.dock.simpanSetelan({ kota });
    el('cuaca-kota').textContent = 'memuat…';
    await muatCuaca();
  };
  el('pilih-app').onclick = () => bukaPanel('tambah');
  if (el('kosong-app')) {
    el('kosong-app').onclick = async () => {
      await window.dock.kosongkanPintasan();
      await gambarPintasan();
      renderPengaturan();
    };
  }
  el('btn-sembunyi').onclick = () => window.dock.sembunyikan();
}

/* ------------------------------------------------------------- terapkan UI */

function terapkanSetelan() {
  document.documentElement.style.setProperty('--ikon', (S.ukuranIkon || 30) + 'px');
  document.documentElement.style.setProperty('--kaca-alpha', S.opacity || 0.86);
  terapkanTema();
  if (!document.body.dataset.tampil) document.body.dataset.tampil = (S.mode === 'dock') ? 'dock' : 'fab';
  el('btn-ke-fab').style.display = (document.body.dataset.tampil === 'dock') ? '' : 'none';

  const atas = S.posisi === 'atas';
  root.classList.toggle('atas', atas);
  root.classList.toggle('bawah', !atas);
  document.body.classList.toggle('atas', atas);

  const w = S.widgets || {};
  el('pintasan').style.display = w.aplikasi ? '' : 'none';
  el('w-cuaca').style.display = w.cuaca ? '' : 'none';
  el('w-sistem').style.display = w.sistem ? '' : 'none';
  el('w-baterai').style.display = w.baterai ? '' : 'none';
  el('w-agenda').style.display = w.agenda ? '' : 'none';
  el('w-tugas').style.display = w.tugas ? '' : 'none';
  el('w-folder').style.display = w.folder ? '' : 'none';
  el('w-ai').style.display = w.ai ? '' : 'none';
  el('w-pomo').style.display = w.pomodoro ? '' : 'none';
  el('w-musik').style.display = w.musik ? '' : 'none';
  el('tiker').hidden = !w.tiker;
  el('jam').style.display = w.jam ? '' : 'none';
  sesuaikan();
}

/* ------------------------------------------------------------------ sistem */

function pasangSistem() {
  window.dock.pada('sys:stats', (s) => {
    stats = s;
    el('bar-cpu').style.width = s.cpu + '%';
    el('bar-ram').style.width = s.memPct + '%';
    el('sistem-label').textContent = `CPU ${s.cpu}%`;
    el('w-sistem').title = `CPU ${s.cpu}% · RAM ${s.memUsedGB}/${s.memTotalGB} GB`;
  });
}

async function pasangBaterai() {
  if (!navigator.getBattery) { el('w-baterai').style.display = 'none'; return; }
  try {
    const b = await navigator.getBattery();
    const gambar = () => {
      const pct = Math.round(b.level * 100);
      el('bt-isi').setAttribute('width', String(Math.max(0.5, 24.8 * b.level)));
      el('bt-isi').style.fill = pct <= 20 ? '#f87171' : pct <= 45 ? '#fbbf24' : '#34d399';
      el('baterai-label').textContent = b.charging ? `${pct}% ⚡` : `${pct}%`;
    };
    gambar();
    b.addEventListener('levelchange', gambar);
    b.addEventListener('chargingchange', gambar);
  } catch {
    el('w-baterai').style.display = 'none';
  }
}

/* ------------------------------------------------------------------- mulai */

async function mulai() {
  const st = await window.dock.state();
  S = st.settings;
  D = st.data;
  S.versi = st.version;
  if (st.platform) PLATFORM = st.platform;
  if (st.layar && st.layar.w) LAYAR = st.layar;

  terapkanSetelan();
  jam(); setInterval(jam, 1000);
  segarkanRingkasan();
  pasangSistem();
  pasangBaterai();
  muatCuaca(); setInterval(muatCuaca, 10 * 60 * 1000);
  await gambarPintasan();

  // kuota AI & pomodoro
  rapikanKuota();
  gambarRingkasanAI();
  const pd = D.pomodoro || {};
  pomo.mode = pd.mode === 'istirahat' ? 'istirahat' : 'fokus';
  if (pd.jalan && pd.akhir && pd.akhir > Date.now()) {
    pomo.jalan = true;
    pomo.akhir = pd.akhir;
    pomo.sisa = Math.max(0, Math.round((pd.akhir - Date.now()) / 1000));
  } else {
    pomo.jalan = false;
    pomo.sisa = pomoDurasi(pomo.mode);
  }
  gambarPomo();
  if (pomoTimer) clearInterval(pomoTimer);
  pomoTimer = setInterval(pomoTick, 1000);
  setInterval(() => { rapikanKuota(); gambarRingkasanAI(); }, 60 * 1000);

  el('tutup-panel').onclick = tutupPanel;
  el('btn-semua').onclick = () => bukaPanel('semua');
  el('btn-setelan').onclick = () => bukaPanel('pengaturan');
  el('btn-ke-fab').onclick = () => window.dock.fabTutup();
  el('w-cuaca').onclick = () => bukaPanel('cuaca');
  el('w-sistem').onclick = () => bukaPanel('pengaturan');
  el('w-baterai').onclick = () => bukaPanel('pengaturan');
  el('w-agenda').onclick = () => bukaPanel('kalender');
  el('w-tugas').onclick = () => bukaPanel('tugas');
  el('w-ai').onclick = () => bukaPanel('ai');
  el('w-pomo').onclick = () => {
    if (pomo.jalan) jedaPomo(); else mulaiPomo();
    bukaPanel('pomodoro');
  };
  el('btn-musik-buka').onclick = () => bukaPanel('musik');
  const wm = el('w-murajaah');
  if (wm) wm.onclick = () => bukaPanel('murajaah');
  el('btn-musik-jeda').onclick = (e) => { e.stopPropagation(); musikJedaPutar(); };
  siapkanPemutar();
  el('tiker-jendela').onclick = () => bukaPanel('tiker');
  siapkanTiker();
  el('jam').onclick = () => bukaPanel('kalender');
  document.querySelectorAll('.folder-btn').forEach((b) => {
    b.onclick = () => window.dock.bukaFolder(b.dataset.folder);
  });

  window.dock.pada('dock:blur', () => { if (panelAktif) tutupPanel(); });
  window.dock.pada('panel:buka', (nama) => bukaPanel(nama || 'pengaturan'));
  window.dock.pada('state:settings', (s) => {
    S = s;
    terapkanSetelan();
  });
  window.dock.pada('tema:ubah', () => { terapkanTema(); });
  window.dock.pada('mode:ubah', (mode) => {
    document.body.dataset.tampil = (mode === 'dock') ? 'dock' : 'fab';
    el('btn-ke-fab').style.display = (mode === 'dock') ? '' : 'none';
    el('btn-ke-fab').title = (S.mode === 'dock') ? 'Sembunyikan dock' : 'Kecilkan jadi tombol melayang';
    setTimeout(sesuaikan, 30);
    setTimeout(sesuaikan, 220);
  });
  document.body.dataset.tampil = (S.mode === 'dock') ? 'dock' : 'fab';

  /* tombol melayang: klik = buka, tahan & geser = pindah */
  (function pasangFab() {
    const fab = el('fab');
    let aktif = false, geser = false, mulaiX = 0, mulaiY = 0, akhirX = 0, akhirY = 0;
    fab.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      aktif = true; geser = false;
      mulaiX = akhirX = e.screenX;
      mulaiY = akhirY = e.screenY;
      try { fab.setPointerCapture(e.pointerId); } catch {}
    });
    fab.addEventListener('pointermove', (e) => {
      if (!aktif) return;
      if (!geser && (Math.abs(e.screenX - mulaiX) > 3 || Math.abs(e.screenY - mulaiY) > 3)) {
        geser = true;
        fab.classList.add('seret');
      }
      if (!geser) return;
      const dx = e.screenX - akhirX;
      const dy = e.screenY - akhirY;
      if (dx || dy) { window.dock.fabGeser(dx, dy); akhirX = e.screenX; akhirY = e.screenY; }
    });
    const lepas = async (e) => {
      if (!aktif) return;
      aktif = false;
      fab.classList.remove('seret');
      try { fab.releasePointerCapture(e.pointerId); } catch {}
      if (geser) { window.dock.fabSimpan(); return; }
      await window.dock.fabBuka();
    };
    fab.addEventListener('pointerup', lepas);
    fab.addEventListener('pointercancel', () => { aktif = false; fab.classList.remove('seret'); });
    fab.addEventListener('contextmenu', (e) => { e.preventDefault(); window.dock.menuDock(); });
  })();

  // klik kanan pada latar dock: menu Sembunyikan / Pengaturan / Keluar
  el('dock').addEventListener('contextmenu', (e) => {
    if (e.target.closest('.ubin, .widget, .jam, .folder-btn')) return;
    e.preventDefault();
    window.dock.menuDock();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (panelAktif) { tutupPanel(); return; }
    if (S.mode !== 'dock' && document.body.dataset.tampil === 'dock') window.dock.fabTutup();
  });

  setTimeout(sesuaikan, 60);
  setTimeout(sesuaikan, 400);
  window.__siap = true;
}

mulai().catch((e) => {
  const pre = document.createElement('pre');
  pre.style.cssText = 'color:#ff9b9b;font-size:11px;padding:8px;margin:0;white-space:pre-wrap;max-width:800px';
  pre.textContent = 'GAGAL MEMUAT\n' + (e && e.stack ? e.stack : e);
  document.body.appendChild(pre);
  console.error('GAGAL', e && e.stack);
});

/* ==================================================================== */
/* Kuota AI + Pomodoro (ditambahkan 0.4.0)                              */
/* ==================================================================== */

const PERIODE_HARI = { harian: 1, mingguan: 7, bulanan: 30 };
let pomo = { mode: 'fokus', sisa: 25 * 60, jalan: false, akhir: null };
let pomoTimer = null;
let kuotaEdit = null;

function waktuSisa(iso) {
  if (!iso) return 'tanpa jadwal';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return 'tanpa jadwal';
  const sisa = t - Date.now();
  if (sisa <= 0) return 'siap reset';
  const menit = Math.round(sisa / 60000);
  if (menit < 60) return `reset ${menit} mnt`;
  const jam = Math.round(menit / 60);
  if (jam < 24) return `reset ${jam} jam`;
  return `reset ${Math.round(jam / 24)} hari`;
}

function kelasBar(p) {
  if (p >= 85) return 'bahaya';
  if (p >= 60) return 'waspada';
  return '';
}

function kuotaTerpakai() {
  return (D.kuota || []).slice().sort((a, b) => b.dipakai - a.dipakai);
}

// Kuota AI tidak punya API resmi: angka diisi sendiri, tetapi waktu reset dan
// warna peringatan dihitung otomatis supaya kartu tetap jujur.
function rapikanKuota() {
  let berubah = false;
  const now = Date.now();
  (D.kuota || []).forEach((k) => {
    if (!k.reset) return;
    let t = new Date(k.reset).getTime();
    const langkah = (PERIODE_HARI[k.periode] || 0) * 86400000;
    if (Number.isNaN(t) || !langkah) return;
    while (t <= now) {
      k.dipakai = 0;
      t += langkah;
      k.reset = new Date(t).toISOString();
      berubah = true;
    }
  });
  if (berubah) simpanData('kuota');
}

function gambarRingkasanAI() {
  const ring = el('ai-ring');
  if (!ring) return;
  const pct = el('ai-pct');

  const list = kuotaTerpakai();
  if (!list.length) {
    ring.style.setProperty('--p', 0);
    ring.classList.remove('hampir');
    pct.textContent = '–';
    el('ai-nama').textContent = 'Kuota AI';
    el('ai-ket').textContent = 'klik untuk mengisi';
    return;
  }
  const utama = list[0];
  const p = Math.max(0, Math.min(100, Math.round(utama.dipakai || 0)));
  ring.style.setProperty('--p', p);
  ring.classList.toggle('hampir', p >= 85);
  pct.textContent = p + '%';
  el('ai-nama').textContent = utama.nama;
  el('ai-ket').textContent = list.length > 1 ? `${list.length} akun · ${waktuSisa(utama.reset)}` : waktuSisa(utama.reset);
}

async function renderKuota() {
  rapikanKuota();
  const list = kuotaTerpakai();
  panelIsi.innerHTML = `
    <div class="kredit-kepala" style="margin-top:0">Kuota akun AI</div>
    <div class="kuota-kepala">ChatGPT, Claude, Gemini, Cursor, dan Grok tidak membuka kuota akun lewat API.
    Perbarui angkanya saat Anda melihat batas pemakaian; waktu reset dan warna peringatan dihitung otomatis.</div>
    <div id="daftar-kuota">
      ${list.length ? list.map((k) => `
        <div class="kuota-baris">
          <div class="kuota-nama">${escape(k.nama)}</div>
          <div class="kuota-bar"><i class="${kelasBar(k.dipakai)}" style="width:${Math.max(2, Math.min(100, k.dipakai || 0))}%"></i></div>
          <div class="kuota-angka">${Math.round(k.dipakai || 0)}%</div>
          <div class="kuota-reset">${escape(waktuSisa(k.reset))}</div>
          <div class="kuota-aksi">
            <button data-edit="${k.id}" title="Ubah">✎</button>
            <button data-hapus="${k.id}" title="Hapus">✕</button>
          </div>
        </div>`).join('') : `<div class="kosong">Belum ada kuota yang dipantau.</div>`}
    </div>
    <div class="form-kuota">
      <div>
        <span class="lbl">Nama akun</span>
        <input type="text" id="k-nama" placeholder="mis. ChatGPT Plus">
      </div>
      <div>
        <span class="lbl">Dipakai (%)</span>
        <input type="number" id="k-pakai" min="0" max="100" step="1" placeholder="0–100">
      </div>
      <div class="baris2">
        <div class="set-kecil" style="gap:8px">
          <div style="flex:1">
            <span class="lbl">Reset berikutnya</span>
            <input type="datetime-local" id="k-reset">
          </div>
          <div style="width:110px">
            <span class="lbl">Periode</span>
            <select id="k-periode" class="kotak-input">
              <option value="harian">Harian</option>
              <option value="mingguan" selected>Mingguan</option>
              <option value="bulanan">Bulanan</option>
            </select>
          </div>
        </div>
        <button id="k-simpan" class="tombol-utama" style="height:34px;border-radius:10px">${kuotaEdit ? 'Perbarui' : 'Tambah'}</button>
      </div>
    </div>
    <div class="set-kaki">Warna bar: hijau di bawah 60%, kuning 60–84%, merah 85% ke atas. Kolom “Reset berikutnya” boleh dikosongkan bila tidak ada jadwal.</div>`;

  el('k-simpan').onclick = async () => {
    const nama = el('k-nama').value.trim();
    if (!nama) { el('k-nama').focus(); return; }
    const dipakai = Math.max(0, Math.min(100, Number(el('k-pakai').value) || 0));
    const resetISO = el('k-reset').value ? new Date(el('k-reset').value).toISOString() : null;
    const periode = el('k-periode').value;
    if (kuotaEdit) {
      const item = (D.kuota || []).find((k) => k.id === kuotaEdit);
      if (item) Object.assign(item, { nama, dipakai, reset: resetISO, periode });
      kuotaEdit = null;
    } else {
      D.kuota = D.kuota || [];
      D.kuota.push({ id: uid(), nama, dipakai, reset: resetISO, periode });
    }
    await simpanData('kuota');
    gambarRingkasanAI();
    renderKuota();
  };

  panelIsi.querySelectorAll('[data-hapus]').forEach((b) => {
    b.onclick = async () => {
      D.kuota = (D.kuota || []).filter((k) => k.id !== b.dataset.hapus);
      await simpanData('kuota');
      gambarRingkasanAI();
      renderKuota();
    };
  });

  panelIsi.querySelectorAll('[data-edit]').forEach((b) => {
    b.onclick = () => {
      const item = (D.kuota || []).find((k) => k.id === b.dataset.edit);
      if (!item) return;
      kuotaEdit = item.id;
      renderKuota();
      const n = el('k-nama'); if (n) n.value = item.nama;
      const p = el('k-pakai'); if (p) p.value = Math.round(item.dipakai || 0);
      const r = el('k-reset'); if (r && item.reset) r.value = new Date(item.reset).toISOString().slice(0, 16);
      const pe = el('k-periode'); if (pe) pe.value = item.periode || 'mingguan';
    };
  });
}

/* ------------------------------------------------------------- pomodoro */

function pomoDetikDariData() {
  const p = D.pomodoro || {};
  return {
    fokus: Math.max(1, Number(p.fokus) || 25) * 60,
    istirahat: Math.max(1, Number(p.istirahat) || 5) * 60
  };
}

function pomoDurasi(mode) {
  const d = pomoDetikDariData();
  return mode === 'istirahat' ? d.istirahat : d.fokus;
}

function pomoTeks(detik) {
  const m = Math.floor(Math.max(0, detik) / 60);
  const s = Math.max(0, detik) % 60;
  return `${angka2(m)}:${angka2(s)}`;
}

function simpanPomo() {
  D.pomodoro = {
    ...(D.pomodoro || {}),
    mode: pomo.mode,
    jalan: pomo.jalan,
    akhir: pomo.jalan ? pomo.akhir : null
  };
  simpanData('pomodoro');
}

function gambarPomo() {
  const sisa = el('pomo-sisa');
  if (!sisa) return;
  sisa.textContent = pomoTeks(pomo.sisa);
  el('pomo-mode').textContent = pomo.mode === 'istirahat' ? 'Istirahat' : 'Fokus';
  el('w-pomo').classList.toggle('jalan', !!pomo.jalan);
  el('pomo-ikon').textContent = pomo.mode === 'istirahat' ? '☕' : '🍅';
}

function beep(panjang) {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = beep.ctx || (beep.ctx = new AC());
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (panjang || 0.18));
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + (panjang || 0.18) + 0.02);
  } catch (e) { /* audio diblokir: diamkan */ }
}

function pomoTick() {
  if (!pomo.jalan) return;
  const sisa = Math.round((pomo.akhir - Date.now()) / 1000);
  pomo.sisa = Math.max(0, sisa);
  gambarPomo();
  if (panelAktif === 'pomodoro') gambarPanelPomo();
  if (sisa <= 0) pomoSelesai();
}

function mulaiPomo() {
  if (pomo.jalan) return;
  if (pomo.sisa <= 0) pomo.sisa = pomoDurasi(pomo.mode);
  pomo.akhir = Date.now() + pomo.sisa * 1000;
  pomo.jalan = true;
  simpanPomo();
  gambarPomo();
  if (panelAktif === 'pomodoro') gambarPanelPomo();
}

function jedaPomo() {
  if (!pomo.jalan) return;
  pomo.jalan = false;
  pomo.sisa = Math.max(0, Math.round((pomo.akhir - Date.now()) / 1000));
  pomo.akhir = null;
  simpanPomo();
  gambarPomo();
  if (panelAktif === 'pomodoro') gambarPanelPomo();
}

function resetPomo(mode) {
  pomo.jalan = false;
  pomo.akhir = null;
  pomo.mode = mode || pomo.mode;
  pomo.sisa = pomoDurasi(pomo.mode);
  simpanPomo();
  gambarPomo();
  if (panelAktif === 'pomodoro') renderPomodoro();
}

function pomoSelesai() {
  const selesaiFokus = pomo.mode === 'fokus';
  const d = D.pomodoro || {};
  const hariIni = new Date().toISOString().slice(0, 10);
  const total = (d.tanggal === hariIni ? (d.selesai || 0) : 0) + (selesaiFokus ? 1 : 0);
  D.pomodoro = { ...d, tanggal: hariIni, selesai: total };
  pomo.jalan = false;
  pomo.akhir = null;
  pomo.mode = selesaiFokus ? 'istirahat' : 'fokus';
  pomo.sisa = pomoDurasi(pomo.mode);
  simpanPomo();
  gambarPomo();
  beep(0.35);
  try {
    window.dock.notif(
      selesaiFokus ? 'Sesi fokus selesai 🍅' : 'Istirahat selesai ☕',
      selesaiFokus ? `Waktunya istirahat. Sesi fokus hari ini: ${total}.` : 'Waktunya fokus lagi.'
    );
  } catch (e) { /* abaikan */ }
  if (panelAktif === 'pomodoro') renderPomodoro();
}

function gambarPanelPomo() {
  const w = el('pomo-waktu-besar');
  if (w) w.textContent = pomoTeks(pomo.sisa);
  const l = el('pomo-label-besar');
  if (l) l.textContent = pomo.mode === 'istirahat' ? 'Istirahat' : 'Fokus';
  const b = el('pomo-utama');
  if (b) b.textContent = pomo.jalan ? 'Jeda' : 'Mulai';
}

function renderPomodoro() {
  const d = D.pomodoro || {};
  const hariIni = new Date().toISOString().slice(0, 10);
  const selesai = d.tanggal === hariIni ? (d.selesai || 0) : 0;
  panelIsi.innerHTML = `
    <div class="pomo-atas">
      <div class="pomo-label" id="pomo-label-besar">${pomo.mode === 'istirahat' ? 'Istirahat' : 'Fokus'}</div>
      <div class="pomo-waktu" id="pomo-waktu-besar">${pomoTeks(pomo.sisa)}</div>
      <div class="pomo-tombol">
        <button class="utama" id="pomo-utama">${pomo.jalan ? 'Jeda' : 'Mulai'}</button>
        <button id="pomo-reset">Reset</button>
        <button id="pomo-lewati">${pomo.mode === 'fokus' ? 'Ke istirahat' : 'Ke fokus'}</button>
      </div>
    </div>
    <div class="pomo-info">
      <span>Selesai hari ini: <b>${selesai}</b> sesi</span>
      <span>Fokus ${Math.round(pomoDurasi('fokus') / 60)} mnt · Istirahat ${Math.round(pomoDurasi('istirahat') / 60)} mnt</span>
    </div>
    <div class="pomo-durasi">
      <div>
        <span class="lbl">Fokus (menit)</span>
        <input type="number" id="p-fokus" min="1" max="180" value="${Math.round(pomoDurasi('fokus') / 60)}">
      </div>
      <div>
        <span class="lbl">Istirahat (menit)</span>
        <input type="number" id="p-istirahat" min="1" max="60" value="${Math.round(pomoDurasi('istirahat') / 60)}">
      </div>
      <button id="p-simpan" class="tombol-kecil" style="height:34px">Simpan</button>
    </div>
    <div class="set-kaki">Notifikasi Windows muncul saat sesi selesai. Klik kartu di bar bawah untuk mulai atau jeda.</div>`;

  el('pomo-utama').onclick = () => { if (pomo.jalan) jedaPomo(); else mulaiPomo(); };
  el('pomo-reset').onclick = () => resetPomo();
  el('pomo-lewati').onclick = () => resetPomo(pomo.mode === 'fokus' ? 'istirahat' : 'fokus');
  el('p-simpan').onclick = async () => {
    const fokus = Math.max(1, Math.min(180, Number(el('p-fokus').value) || 25));
    const istirahat = Math.max(1, Math.min(60, Number(el('p-istirahat').value) || 5));
    D.pomodoro = { ...(D.pomodoro || {}), fokus, istirahat };
    await simpanData('pomodoro');
    if (!pomo.jalan) { pomo.sisa = pomoDurasi(pomo.mode); gambarPomo(); }
    renderPomodoro();
  };
}

/* ==================================================================== musik */
/* Satu <audio> untuk semua: radio (Radio Garden) dan berkas di komputer.
   Winamp dikendalikan lewat jendela Windows-nya (lihat main.js), bukan jaringan. */

const pemutar = el('pemutar');
const MUS = {
  tab: 'sunnah',
  stasiun: [],
  hasil: [],
  kueri: '',
  daftarAktif: [],
  indeks: -1,
  sedang: null,
  pesan: '',
  memuat: false,
  winamp: null,
  winampMemuat: false,
  memuatWinamp: false
};

function radioData() {
  if (!D.radio) D.radio = {};
  const r = D.radio;
  if (!Array.isArray(r.favorit)) r.favorit = [];
  if (!Array.isArray(r.playlist)) r.playlist = [];
  if (r.volume == null) r.volume = 0.8;
  return r;
}

let simpanMusikTimer = null;
function simpanMusik() {
  if (simpanMusikTimer) clearTimeout(simpanMusikTimer);
  simpanMusikTimer = setTimeout(() => { simpanData('radio').catch(() => {}); }, 600);
}

const waktuTeks = (detik) => {
  const d = Math.max(0, Math.round(detik || 0));
  return `${Math.floor(d / 60)}:${angka2(d % 60)}`;
};

/* ------------------------------------------------------------ mesin pemutar */

function siapkanPemutar() {
  const r = radioData();
  pemutar.volume = Math.min(1, Math.max(0, Number(r.volume) || 0.8));
  pemutar.addEventListener('play', perbaruiMusik);
  pemutar.addEventListener('pause', perbaruiMusik);
  pemutar.addEventListener('playing', () => { MUS.pesan = ''; perbaruiMusik(); });
  pemutar.addEventListener('waiting', () => { MUS.memuat = true; perbaruiMusik(); });
  pemutar.addEventListener('timeupdate', () => { if (panelAktif === 'musik') segarkanMaju(); });
  pemutar.addEventListener('loadedmetadata', () => segarkanMaju());
  pemutar.addEventListener('ended', () => {
    if (MUS.sedang && MUS.sedang.jenis === 'berkas') musikLanjut(1);
    else perbaruiMusik();
  });
  pemutar.addEventListener('error', () => {
    // kode 4 = sumber tidak didukung/mati. Radio internet kadang putus; beri tahu tanpa menghentikan UI.
    const kode = pemutar.error ? pemutar.error.code : 0;
    MUS.memuat = false;
    MUS.pesan = kode === 4 ? 'Siaran tidak bisa dibuka (stasiun mungkin sedang mati).' : 'Ada gangguan saat memutar. Coba lagi.';
    perbaruiMusik();
  });
  if (r.terakhir && r.terakhir.nama) MUS.sedang = null; // hanya ditampilkan, tidak diputar otomatis
  perbaruiMusik();
  setInterval(denyutMusik, 5000);
  muatStasiun();
}

async function muatStasiun() {
  if (MUS.stasiun.length) return MUS.stasiun;
  try {
    const j = await window.dock.radioStasiun();
    MUS.stasiun = (j && j.stasiun) || [];
  } catch (e) { MUS.stasiun = []; }
  return MUS.stasiun;
}

function normalStasiun(s) {
  return { nama: s.nama, kota: s.kota || s.negara || '', url: s.url, jenis: 'radio', id: s.id || s.url };
}

async function musikPutar(item, daftar, indeks) {
  if (!item || !item.url) return;
  const lagu = item.jenis ? item : { ...item, jenis: 'radio' };
  if (Array.isArray(daftar)) {
    MUS.daftarAktif = daftar.map((d) => (d.jenis ? d : { ...d, jenis: 'radio' }));
    MUS.indeks = typeof indeks === 'number' ? indeks : MUS.daftarAktif.findIndex((d) => d.url === item.url);
  }
  MUS.sedang = { nama: lagu.nama, sub: lagu.kota || (lagu.jenis === 'berkas' ? 'Berkas di komputer' : 'Radio internet'), url: lagu.url, jenis: lagu.jenis };
  MUS.pesan = '';
  MUS.memuat = true;
  try {
    pemutar.pause();
    pemutar.removeAttribute('src');
    pemutar.load();
    pemutar.src = lagu.url;
    await pemutar.play();
  } catch (e) {
    MUS.pesan = 'Tidak bisa memutar: ' + (e && e.message ? e.message : 'sumber ditolak');
  }
  MUS.memuat = false;
  const r = radioData();
  r.terakhir = MUS.sedang;
  simpanMusik();
  perbaruiMusik();
  if (panelAktif === 'musik') renderMusik();
}

async function musikJedaPutar() {
  if (!pemutar.currentSrc && !pemutar.src) {
    const r = radioData();
    if (r.playlist.length) return musikPutar(r.playlist[0], r.playlist, 0);
    const st = await muatStasiun();
    const pilih = (r.terakhir && r.terakhir.url) ? r.terakhir : (st[0] ? normalStasiun(st[0]) : null);
    if (pilih) return musikPutar(pilih, st.map(normalStasiun), 0);
    return;
  }
  if (pemutar.paused) {
    try { await pemutar.play(); } catch (e) { MUS.pesan = 'Tidak bisa melanjutkan pemutaran.'; }
  } else {
    pemutar.pause();
  }
  perbaruiMusik();
}

function musikLanjut(arah) {
  const d = MUS.daftarAktif || [];
  if (!d.length) { MUS.pesan = 'Pilih stasiun dulu, atau tambahkan berkas musik.'; perbaruiMusik(); return; }
  let i = (MUS.indeks >= 0 ? MUS.indeks : 0) + arah;
  if (i < 0) i = d.length - 1;
  if (i >= d.length) i = 0;
  musikPutar(d[i], d, i);
}

function musikBerhenti() {
  pemutar.pause();
  try { pemutar.currentTime = 0; } catch (e) { /* radio: tidak selalu bisa */ }
  MUS.sedang = null;
  MUS.pesan = '';
  perbaruiMusik();
  if (panelAktif === 'musik') renderMusik();
}

/* -------------------------------------------------------------- kartu & widget */

function perbaruiMusik() {
  const r = radioData();
  const s = MUS.sedang || r.terakhir;
  const judul = el('musik-judul');
  const ket = el('musik-ket');
  const ikon = el('musik-ikon');
  const tombol = el('btn-musik-jeda');
  if (!judul) return;
  if (s) {
    judul.textContent = s.nama;
    ikon.textContent = s.jenis === 'berkas' ? '🎧' : '📻';
  } else {
    judul.textContent = 'Musik';
    ikon.textContent = '🎵';
  }
  const bunyi = MUS.sedang && !pemutar.paused;
  if (MUS.pesan) ket.textContent = MUS.pesan;
  else if (MUS.memuat && MUS.sedang) ket.textContent = 'menyambung…';
  else if (bunyi) ket.textContent = (s && s.sub ? s.sub + ' · ' : '') + 'sedang bunyi';
  else if (MUS.sedang) ket.textContent = 'jeda — ketuk ▶';
  else if (s) ket.textContent = 'terakhir: ' + (s.sub || '—');
  else ket.textContent = 'ketuk untuk memutar';
  tombol.textContent = bunyi ? '⏸' : '▶';
  tombol.classList.toggle('on', !!bunyi);
  el('w-musik').classList.toggle('live', !!bunyi);
  el('w-musik').title = s ? `${s.nama}${bunyi ? ' — sedang bunyi' : ''}\nKlik untuk membuka pemutar` : 'Musik — radio sunnah & pemutar berkas';
  segarkanKartu();
  sesuaikan();
}

function segarkanKartu() {
  const kartu = el('mus-kini-judul');
  if (!kartu) return;
  const s = MUS.sedang;
  el('mus-kini-judul').textContent = s ? s.nama : 'Belum ada yang diputar';
  el('mus-kini-sub').textContent = s ? (s.sub || '') : 'Pilih radio di bawah, atau tambahkan berkas musik.';
  el('mus-kini-ikon').textContent = s ? (s.jenis === 'berkas' ? '🎧' : '📻') : '🎵';
  const besar = el('mus-btn-jeda');
  if (besar) besar.textContent = (s && !pemutar.paused) ? '⏸' : '▶';
  const status = el('mus-status');
  if (status) status.textContent = MUS.pesan || (MUS.memuat ? 'Menyambung…' : '');
  document.querySelectorAll('.mus-stasiun').forEach((row) => {
    row.classList.toggle('aktif', !!(s && row.dataset.url === s.url));
  });
  segarkanMaju();
  const live = el('mus-live');
  if (live) live.style.display = (s && s.jenis === 'radio') ? '' : 'none';
  const maju = el('mus-maju');
  if (maju) maju.style.display = (s && s.jenis === 'berkas') ? '' : 'none';
}

function segarkanMaju() {
  const isi = el('mus-maju-isi');
  if (!isi) return;
  const total = isFinite(pemutar.duration) ? pemutar.duration : 0;
  isi.max = total || 0;
  isi.value = pemutar.currentTime || 0;
  const teks = el('mus-maju-teks');
  if (teks) teks.textContent = `${waktuTeks(pemutar.currentTime)} / ${total ? waktuTeks(total) : '—'}`;
}

/* ------------------------------------------------------------------ panel */

function barisStasiun(s, aktif) {
  const fav = radioData().favorit.some((f) => f.url === s.url);
  return `
    <div class="mus-stasiun ${aktif ? 'aktif' : ''}" data-url="${escape(s.url)}" data-nama="${escape(s.nama)}" data-kota="${escape(s.kota || '')}" data-jenis="${s.jenis || 'radio'}">
      <span class="ikon">${s.jenis === 'berkas' ? '🎧' : '📻'}</span>
      <span class="teks">
        <span class="nama">${escape(s.nama)}</span>
        <span class="kota">${escape(s.kota || (s.jenis === 'berkas' ? 'berkas di komputer' : 'radio internet'))}</span>
      </span>
      ${s.jenis === 'berkas'
        ? `<button class="mus-bintang" data-hapus="${escape(s.url)}" title="Keluarkan dari daftar">✕</button>`
        : `<button class="mus-bintang ${fav ? 'on' : ''}" data-fav="${escape(s.url)}" title="${fav ? 'Hapus dari favorit' : 'Simpan ke favorit'}">${fav ? '★' : '☆'}</button>`}
    </div>`;
}

async function renderMusik() {
  await muatStasiun();
  const r = radioData();
  const tab = MUS.tab;
  const aktif = MUS.sedang ? MUS.sedang.url : '';

  const tabBtn = (k, label) => `<button data-mus-tab="${k}" class="${tab === k ? 'aktif' : ''}">${label}</button>`;
  let isi = '';

  if (tab === 'sunnah') {
    const favorit = r.favorit.map((f) => ({ ...f, jenis: 'radio' }));
    const kelompok = [
      ['sunnah', 'Radio sunnah & kajian'],
      ['quran', 'Murottal & Quran']
    ];
    const blok = kelompok.map(([kunci, judul]) => {
      const daftar = MUS.stasiun.filter((s) => (s.kelompok || 'sunnah') === kunci).map(normalStasiun);
      if (!daftar.length) return '';
      return `<div class="mus-sub">${judul}</div>` + daftar.map((s) => barisStasiun(s, s.url === aktif)).join('');
    }).join('');
    isi = `
      ${favorit.length ? `<div class="mus-sub">Favorit saya</div>` + favorit.map((s) => barisStasiun(s, s.url === aktif)).join('') : ''}
      ${blok || '<div class="mus-kosong">Daftar stasiun bawaan tidak terbaca.</div>'}
      <div class="mus-info">Daftar ini diambil dari Radio Garden (diuji 28-Nov-2026). Kalau ada yang mati, pakai tab <b>Cari</b> — pencarian langsung ke Radio Garden, hasilnya bisa kamu simpan dengan tanda ☆.</div>`;
  }

  if (tab === 'cari') {
    isi = `
      <div class="mus-cari">
        <input id="mus-q" type="text" placeholder="mis. rodja, mta, quran, radio muslim" value="${escape(MUS.kueri)}" />
        <button id="mus-cari-btn">Cari</button>
      </div>
      ${MUS.hasil.length
        ? MUS.hasil.map((s) => barisStasiun({ ...s, jenis: 'radio' }, s.url === aktif)).join('')
        : `<div class="mus-kosong">${MUS.kueri ? 'Tidak ada stasiun yang cocok.' : 'Ketik nama stasiun atau kota, lalu tekan Cari.'}</div>`}`;
  }

  if (tab === 'berkas') {
    isi = `
      <div class="mus-aksi">
        <button class="tombol-kecil tombol-utama" id="mus-tambah">＋ Pilih berkas musik…</button>
        ${r.playlist.length ? `<button class="tombol-kecil" id="mus-bersih">Kosongkan daftar</button>` : ''}
      </div>
      <div style="height:8px"></div>
      ${r.playlist.length
        ? r.playlist.map((s, i) => barisStasiun({ ...s, jenis: 'berkas' }, s.url === aktif)).join('')
        : '<div class="mus-kosong">Belum ada berkas. Tekan “Pilih berkas musik…” — bisa pilih banyak sekaligus (mp3, m4a, flac, wav, ogg).</div>'}
      <div class="mus-info">Berkas tidak disalin: dock hanya mengingat lokasinya. Kalau berkas dipindah atau dihapus, barisnya perlu ditambahkan lagi.</div>`;
  }

  if (tab === 'winamp') {
    isi = `<div id="mus-winamp">${kartuWinamp()}</div>`;
  }

  panelIsi.innerHTML = `
    <div class="mus-tab">
      ${tabBtn('sunnah', 'Radio Sunnah')}
      ${tabBtn('cari', 'Cari')}
      ${tabBtn('berkas', 'Berkas')}
      ${tabBtn('winamp', 'Winamp')}
    </div>

    <div class="mus-kini">
      <span class="ikon" id="mus-kini-ikon">🎵</span>
      <span class="teks">
        <span class="judul"><span id="mus-kini-judul">Belum ada yang diputar</span><span class="mus-live" id="mus-live">LIVE</span></span>
        <span class="sub" id="mus-kini-sub"></span>
      </span>
      <span class="mus-kendali">
        <button id="mus-btn-sebelum" title="Sebelumnya">⏮</button>
        <button class="besar" id="mus-btn-jeda" title="Putar / jeda">▶</button>
        <button id="mus-btn-lanjut" title="Berikutnya">⏭</button>
        <button id="mus-btn-stop" title="Berhenti">⏹</button>
      </span>
    </div>

    <div class="mus-maju" id="mus-maju">
      <input type="range" id="mus-maju-isi" min="0" max="0" step="1" value="0" />
      <span id="mus-maju-teks">0:00 / —</span>
    </div>

    <div class="mus-isi">${isi}</div>
    <div class="mus-status" id="mus-status"></div>
    <div class="mus-aksi">
      <span style="font-size:10.5px;color:var(--teks-2);align-self:center">Volume</span>
      <input type="range" id="mus-vol" min="0" max="100" step="1" value="${Math.round((r.volume || 0.8) * 100)}" style="flex:1;accent-color:var(--aksen)" />
    </div>`;

  // tab
  panelIsi.querySelectorAll('[data-mus-tab]').forEach((b) => {
    b.onclick = () => { MUS.tab = b.dataset.musTab; renderMusik(); };
  });

  // kendali utama
  el('mus-btn-jeda').onclick = () => musikJedaPutar();
  el('mus-btn-lanjut').onclick = () => musikLanjut(1);
  el('mus-btn-sebelum').onclick = () => musikLanjut(-1);
  el('mus-btn-stop').onclick = () => musikBerhenti();

  const vol = el('mus-vol');
  if (vol) {
    vol.oninput = () => {
      pemutar.volume = Math.min(1, Math.max(0, Number(vol.value) / 100));
      radioData().volume = pemutar.volume;
      simpanMusik();
    };
  }

  const maju = el('mus-maju-isi');
  if (maju) {
    maju.oninput = () => {
      if (MUS.sedang && MUS.sedang.jenis === 'berkas' && isFinite(pemutar.duration)) {
        pemutar.currentTime = Number(maju.value) || 0;
      }
    };
  }

  // daftar stasiun / berkas
  panelIsi.querySelectorAll('.mus-stasiun').forEach((row) => {
    row.onclick = (e) => {
      if (e.target.closest('.mus-bintang')) return;
      const item = { nama: row.dataset.nama, kota: row.dataset.kota, url: row.dataset.url, jenis: row.dataset.jenis === 'berkas' ? 'berkas' : 'radio' };
      const daftar = MUS.tab === 'berkas' ? radioData().playlist : (MUS.tab === 'cari' ? MUS.hasil : MUS.stasiun.map(normalStasiun));
      musikPutar(item, daftar, daftar.findIndex((d) => d.url === item.url));
    };
  });

  panelIsi.querySelectorAll('[data-fav]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const url = b.dataset.fav;
      const r2 = radioData();
      const ada = r2.favorit.findIndex((f) => f.url === url);
      if (ada >= 0) r2.favorit.splice(ada, 1);
      else {
        const semua = [...r2.favorit, ...MUS.stasiun.map(normalStasiun), ...MUS.hasil];
        const s = semua.find((x) => x.url === url);
        if (s) r2.favorit.push({ nama: s.nama, kota: s.kota || '', url: s.url, kelompok: 'favorit' });
      }
      simpanMusik();
      renderMusik();
    };
  });

  panelIsi.querySelectorAll('[data-hapus]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      const r2 = radioData();
      r2.playlist = r2.playlist.filter((p) => p.url !== b.dataset.hapus);
      simpanMusik();
      renderMusik();
    };
  });

  // pencarian Radio Garden
  const q = el('mus-q');
  const cari = el('mus-cari-btn');
  const jalankanCari = async () => {
    MUS.kueri = (q && q.value || '').trim();
    if (!MUS.kueri) return;
    MUS.hasil = [];
    MUS.pesan = 'Mencari di Radio Garden…';
    segarkanKartu();
    try {
      const j = await window.dock.radioCari(MUS.kueri);
      if (j && j.ok) { MUS.hasil = j.hasil || []; MUS.pesan = MUS.hasil.length ? '' : 'Tidak ada stasiun yang cocok.'; }
      else MUS.pesan = (j && j.pesan) || 'Pencarian gagal.';
    } catch (e) { MUS.pesan = 'Pencarian gagal: ' + e.message; }
    if (panelAktif === 'musik') renderMusik();
  };
  if (cari) cari.onclick = jalankanCari;
  if (q) q.onkeydown = (e) => { if (e.key === 'Enter') jalankanCari(); };

  // berkas
  const tambah = el('mus-tambah');
  if (tambah) {
    tambah.onclick = async () => {
      const pilih = await window.dock.pilihMusik();
      if (!pilih || !pilih.length) return;
      const r2 = radioData();
      const ada = new Set(r2.playlist.map((p) => p.url));
      pilih.forEach((p) => { if (!ada.has(p.url)) r2.playlist.push(p); });
      simpanMusik();
      renderMusik();
    };
  }
  const bersih = el('mus-bersih');
  if (bersih) {
    bersih.onclick = () => { radioData().playlist = []; simpanMusik(); renderMusik(); };
  }

  if (tab === 'winamp') { pasangWinamp(); if (!MUS.winamp) muatWinamp(); }
  segarkanKartu();
  sesuaikan();
}

/* ------------------------------------------------------------------ winamp */

function kartuWinamp() {
  const w = MUS.winamp;
  if (MUS.winampMemuat) return '<div class="mus-kosong">Memeriksa Winamp…</div>';
  if (!w) return '<div class="mus-kosong">Belum diperiksa.</div>';
  if (!w.winamp) {
    return `
      <div class="mus-info" style="margin-top:0">
        <b>Winamp tidak terdeteksi.</b><br>
        ${escape(w.pesan || 'Buka Winamp dulu, lalu tekan Segarkan.')}
      </div>
      <div class="mus-aksi">
        ${PLATFORM === 'win32' ? '<button class="tombol-kecil tombol-utama" data-win="buka">Buka Winamp</button>' : ''}
        <button class="tombol-kecil" data-win="status">Segarkan</button>
      </div>`;
  }
  return `
    <div class="mus-info" style="margin-top:0">
      <b>Winamp terdeteksi${w.kelas === 'modern-skin' ? ' (skin modern)' : ''}.</b><br>
      ${w.judul ? 'Sedang diputar: ' + escape(w.judul) : 'Belum ada lagu yang diputar di Winamp.'}
    </div>
    <div class="mus-aksi">
      <button class="tombol-kecil" data-win="sebelum">⏮ Sebelumnya</button>
      <button class="tombol-kecil" data-win="putar">▶ Putar</button>
      <button class="tombol-kecil" data-win="jeda">⏸ Jeda</button>
      <button class="tombol-kecil" data-win="berikut">⏭ Berikutnya</button>
      <button class="tombol-kecil" data-win="stop">⏹ Stop</button>
      <button class="tombol-kecil" data-win="status">Segarkan</button>
    </div>
    <div class="mus-info">
      Winamp tidak “menyambung” lewat jaringan — dock membaca jendela Winamp yang sedang berjalan di Windows ini,
      lalu mengirim perintah putar/jeda/berikutnya ke dalamnya. Jadi cukup: buka Winamp, putar satu lagu,
      lalu kendalikan dari sini. Kalau Winamp baru dibuka setelah dock, tekan Segarkan.
    </div>`;
}

function gambarWinamp() {
  const wadah = el('mus-winamp');
  if (!wadah) return;
  wadah.innerHTML = kartuWinamp();
  pasangWinamp();
}

function pasangWinamp() {
  const wadah = el('mus-winamp');
  if (!wadah) return;
  wadah.querySelectorAll('[data-win]').forEach((b) => {
    b.onclick = async () => {
      const aksi = b.dataset.win;
      if (aksi === 'status') return muatWinamp(true);
      MUS.winampMemuat = true;
      gambarWinamp();
      try { MUS.winamp = await window.dock.winampKontrol(aksi); }
      catch (e) { MUS.winamp = { ok: false, winamp: false, pesan: e.message }; }
      MUS.winampMemuat = false;
      gambarWinamp();
    };
  });
}

async function muatWinamp(paksa) {
  if (MUS.winampMemuat) return;
  MUS.winampMemuat = true;
  gambarWinamp();
  try { MUS.winamp = await window.dock.winampStatus(!!paksa); }
  catch (e) { MUS.winamp = { ok: false, winamp: false, pesan: e.message }; }
  MUS.winampMemuat = false;
  gambarWinamp();
}

function denyutMusik() {
  if (panelAktif !== 'musik' || MUS.tab !== 'winamp' || MUS.winampMemuat) return;
  muatWinamp();
}

/* ======================================== running text: dzikir & jadwal shalat */

const TIK = {
  jadwal: null,
  dzikir: [],
  galat: '',
  teks: '',
  muat: false,
  muatDzikir: false,
  hasilKota: [],
  kueriKota: ''
};

const WAJIB = ['subuh', 'dzuhur', 'ashar', 'maghrib', 'isya'];

function jamKeMenit(waktu) {
  const [h, m] = String(waktu || '0:0').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function berikutShalat() {
  const jadwal = (TIK.jadwal && TIK.jadwal.jadwal) || [];
  const wajib = jadwal.filter((x) => WAJIB.includes(x.kunci))
    .slice()
    .sort((a, b) => jamKeMenit(a.waktu) - jamKeMenit(b.waktu));
  if (!wajib.length) return null;
  const d = new Date();
  const sekarang = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
  const nanti = wajib.find((x) => jamKeMenit(x.waktu) > sekarang);
  if (nanti) return { ...nanti, sisaMenit: Math.round(jamKeMenit(nanti.waktu) - sekarang) };
  // semua sudah lewat → subuh besok
  return { ...wajib[0], besok: true, sisaMenit: Math.round(24 * 60 - sekarang + jamKeMenit(wajib[0].waktu)) };
}

function susunTeksTiker() {
  const t = S.tiker || {};
  const bagian = [];
  if (t.shalat !== false) {
    const j = TIK.jadwal;
    if (j && j.ok) {
      const wajib = j.jadwal.filter((x) => WAJIB.includes(x.kunci));
      bagian.push(`🕌 ${j.kota} — ${wajib.map((x) => `${x.nama} ${x.waktu}`).join(' · ')}`);
    } else if (TIK.galat) {
      bagian.push('🕌 ' + TIK.galat);
    }
  }
  if (t.dzikir !== false) {
    TIK.dzikir.forEach((d) => bagian.push('📿 ' + d.teks));
  }
  if (!bagian.length) bagian.push('Running text belum diatur — klik untuk mengatur.');
  return bagian.join('     •     ') + '     •     ';
}

function pasangJalan() {
  const jalan = el('tiker-jalan');
  const isi = el('tiker-isi');
  if (!jalan || !isi) return;
  const lebar = isi.offsetWidth || 900;
  const cepat = Math.max(0.4, Math.min(3, Number((S.tiker || {}).kecepatan) || 1));
  const durasi = Math.max(12, lebar / (70 * cepat));
  jalan.style.animation = 'none';
  void jalan.offsetWidth;   // paksa reflow supaya animasi mulai dari awal
  jalan.style.animation = `jalanTiker ${durasi.toFixed(1)}s linear infinite`;
}

// Lebar running text HARUS sama dengan lebar dock: teks marquee panjang, kalau
// dibiarkan menentukannya sendiri jendela ikut melebar ribuan piksel.
function samakanLebarTiker() {
  const kotak = el('tiker');
  const dock = el('dock');
  if (!kotak || !dock) return;
  const lebar = Math.round(dock.getBoundingClientRect().width);
  if (lebar > 100 && kotak.style.width !== lebar + 'px') kotak.style.width = lebar + 'px';
}

function perbaruiChip() {
  const chip = el('tiker-chip');
  if (!chip) return;
  const b = berikutShalat();
  if (!b) {
    chip.textContent = TIK.galat ? 'Jadwal —' : 'Jadwal …';
    chip.classList.remove('dekat');
    chip.title = TIK.galat || 'Memuat jadwal shalat';
    return;
  }
  const sisa = Math.max(0, Math.round(b.sisaMenit));
  const lama = sisa >= 60 ? `${Math.floor(sisa / 60)}j ${sisa % 60}m` : `${sisa} mnt`;
  chip.textContent = `${b.nama} ${b.waktu} · ${sisa <= 0 ? 'sekarang' : lama}`;
  chip.classList.toggle('dekat', sisa <= 15);
  chip.title = `Menuju ${b.nama} ${b.waktu}${b.besok ? ' (besok)' : ''} — ${sisa} menit lagi`;
}

function gambarTiker() {
  const aktif = !(S.widgets && S.widgets.tiker === false);
  const kotak = el('tiker');
  if (!kotak) return;
  kotak.hidden = !aktif;
  if (!aktif) { sesuaikan(); return; }
  samakanLebarTiker();
  const teks = susunTeksTiker();
  if (teks !== TIK.teks) {
    TIK.teks = teks;
    el('tiker-isi').textContent = teks;
    el('tiker-salin').textContent = teks;
    requestAnimationFrame(() => { samakanLebarTiker(); pasangJalan(); });
  }
  perbaruiChip();
  sesuaikan();
}

async function muatDzikir() {
  if (TIK.muatDzikir || TIK.dzikir.length) return;
  TIK.muatDzikir = true;
  try {
    const d = await window.dock.dzikir();
    TIK.dzikir = Array.isArray(d) ? d : [];
  } catch (e) { TIK.dzikir = []; }
  TIK.muatDzikir = false;
  gambarTiker();
}

async function muatShalat(paksa) {
  if (TIK.muat) return;
  TIK.muat = true;
  perbaruiChip();
  try {
    const j = await window.dock.shalatJadwal(!!paksa);
    TIK.jadwal = j;
    TIK.galat = (j && j.ok) ? '' : ((j && j.pesan) || 'Jadwal shalat gagal diambil.');
  } catch (e) {
    TIK.galat = 'Jadwal shalat gagal diambil: ' + (e.message || 'tidak diketahui');
  }
  TIK.muat = false;
  TIK.teks = '';            // paksa teks disusun ulang
  gambarTiker();
  if (panelAktif === 'tiker') renderTiker();
}

function siapkanTiker() {
  muatDzikir();
  muatShalat();
  setInterval(() => { perbaruiChip(); }, 30000);
  setInterval(() => { muatShalat(); }, 60 * 60 * 1000);
  window.addEventListener('resize', () => { requestAnimationFrame(() => { samakanLebarTiker(); pasangJalan(); }); });
  // lebar dock berubah saat kepadatan berubah / aplikasi ditambah-lepas
  try { new ResizeObserver(() => samakanLebarTiker()).observe(el('dock')); } catch (e) { /* diabaikan */ }
}

/* ------------------------------------------------------------ panel running text */

function barisTiker(kunci, label, ket, aktif) {
  return `
    <div class="set-baris">
      <div><div class="label">${label}</div>${ket ? `<div class="ket">${ket}</div>` : ''}</div>
      <button class="saklar ${aktif ? 'on' : ''}" data-tik="${kunci}"></button>
    </div>`;
}

function kartuJadwal() {
  const j = TIK.jadwal;
  if (TIK.muat && !j) return '<div class="mus-kosong">Memuat jadwal shalat…</div>';
  if (!j || !j.ok) {
    return `<div class="mus-info">${escape(TIK.galat || 'Jadwal shalat belum termuat.')}</div>
      <div class="mus-aksi"><button class="tombol-kecil tombol-utama" id="tik-muat">Coba lagi</button></div>`;
  }
  const b = berikutShalat();
  const baris = j.jadwal.map((x) => {
    const ini = b && !b.besok && x.kunci === b.kunci;
    return `<div class="baris ${ini ? 'tik-ini' : ''}" style="padding:3px 6px;font-size:12px">
      <span style="flex:1">${escape(x.nama)}</span>
      <b style="font-variant-numeric:tabular-nums">${escape(x.waktu)}</b>
      ${ini ? '<span class="tik-tanda">berikutnya</span>' : ''}
    </div>`;
  }).join('');
  return `
    <div class="tik-kepala">
      <b>${escape(j.kota || '')}</b>
      <div class="ket">${[j.daerah, j.tanggal].filter(Boolean).map(escape).join(' · ')}</div>
      <div class="ket">Sumber: ${escape(j.sumber || '—')}</div>
    </div>
    ${baris}
    ${b ? `<div class="ket" style="margin-top:6px">${b.nama} ${b.waktu} ${b.besok ? '(besok)' : `— ${Math.max(0, Math.round(b.sisaMenit))} menit lagi`}</div>` : ''}`;
}


/* --------------------------------------------------------- panel: murajaah */

const MQ_FONT = '"Scheherazade New", "Amiri", "Traditional Arabic", "Segoe UI", serif';
let murajaah = { daftar: null, surah: null, audio: null, main: 0 };

function mqData() {
  if (!D.murajaah) D.murajaah = { hafal: {}, terakhir: null, target: 5, modeHafalan: true };
  if (!D.murajaah.hafal || typeof D.murajaah.hafal !== 'object') D.murajaah.hafal = {};
  return D.murajaah;
}

function mqHafal(nomor) {
  const h = mqData().hafal[nomor];
  return Array.isArray(h) ? h : [];
}

async function renderMurajaah() {
  const d = mqData();
  if (!murajaah.daftar) {
    panelIsi.innerHTML = '<div class="kosong">memuat daftar surah…</div>';
    try { murajaah.daftar = await window.dock.quranSurat(); }
    catch (e) { panelIsi.innerHTML = `<div class="kosong">${escape(e.message || 'Gagal memuat daftar surah')}</div>`; return; }
  }
  const daftar = murajaah.daftar || [];
  const awal = d.terakhir || 1;
  panelIsi.innerHTML = `
    <div class="mq-bar">
      <select class="mq-pilih" id="mq-surah">
        ${daftar.map((s) => `<option value="${s.nomor}" ${s.nomor === awal ? 'selected' : ''}>${s.nomor}. ${escape(s.namaLatin)} · ${s.jumlahAyat} ayat</option>`).join('')}
      </select>
      <button class="mq-tombol ${d.modeHafalan ? 'aktif' : ''}" id="mq-mode" title="Teks disembunyikan sampai diketuk">Mode hafalan</button>
    </div>
    <div class="mq-ringkas" id="mq-ringkas"></div>
    <div class="mq-daftar ${d.modeHafalan ? 'hafalan' : ''}" id="mq-daftar"><div class="kosong">memuat ayat…</div></div>
    <div class="set-kaki">Klik ayat untuk menampilkan teks · tombol ✓ menandai sudah hafal · audio butuh internet sekali, sesudah itu tersimpan.</div>`;
  el('mq-surah').onchange = (e) => bukaSurah(Number(e.target.value));
  el('mq-mode').onclick = async () => {
    d.modeHafalan = !d.modeHafalan;
    await simpanData('murajaah');
    renderMurajaah();
  };
  await bukaSurah(awal);
}

async function bukaSurah(nomor) {
  const d = mqData();
  murajaah.surah = null;
  el('mq-daftar').innerHTML = '<div class="kosong">memuat ayat…</div>';
  let s;
  try { s = await window.dock.quranAyat(nomor); }
  catch (e) { el('mq-daftar').innerHTML = `<div class="kosong">${escape(e.message || 'Gagal memuat surah')}</div>`; return; }
  murajaah.surah = s;
  d.terakhir = nomor;
  await simpanData('murajaah');
  gambarSurah();
  labelMurajaah();
}

function gambarSurah() {
  const s = murajaah.surah;
  if (!s) return;
  const d = mqData();
  const hafal = mqHafal(s.nomor);
  const total = s.ayat.length || s.jumlahAyat || 0;
  const pct = total ? Math.round((hafal.length / total) * 100) : 0;
  el('mq-ringkas').innerHTML = `
    <div class="mq-judul">
      <b>${escape(s.namaLatin)}</b>
      <span class="mq-arab-kecil" dir="rtl">${escape(s.nama || '')}</span>
    </div>
    <div class="mq-meta">${escape(s.arti || '')} · ${total} ayat · ${escape(s.tempatTurun || '')}</div>
    <div class="mq-laras"><div class="mq-laras-isi" style="width:${pct}%"></div></div>
    <div class="mq-meta">Hafal ${hafal.length} dari ${total} ayat (${pct}%)</div>`;
  const wadah = el('mq-daftar');
  wadah.innerHTML = s.ayat.map((a) => {
    const sudah = hafal.includes(a.nomor);
    return `<div class="mq-ayat ${sudah ? 'sudah' : ''}" data-n="${a.nomor}">
      <div class="mq-no">${a.nomor}</div>
      <div class="mq-isi">
        <div class="mq-arab" dir="rtl">${escape(a.arab || '')}</div>
        <div class="mq-latin">${escape(a.latin || '')}</div>
        <div class="mq-arti">${escape(a.arti || '')}</div>
        <div class="mq-petunjuk">ketuk untuk menampilkan</div>
      </div>
      <div class="mq-aksi">
        ${a.audio ? `<button class="mq-putar" data-audio="${escape(a.audio)}" title="Putar audio ayat ${a.nomor}">▶</button>` : ''}
        <button class="mq-centang ${sudah ? 'aktif' : ''}" data-hafal="${a.nomor}" title="${sudah ? 'Tandai belum hafal' : 'Tandai sudah hafal'}">✓</button>
      </div>
    </div>`;
  }).join('');
  wadah.querySelectorAll('.mq-ayat').forEach((kartu) => {
    kartu.addEventListener('click', (e) => {
      if (e.target.closest('.mq-aksi')) return;
      kartu.classList.toggle('buka');
    });
  });
  wadah.querySelectorAll('.mq-centang').forEach((b) => {
    b.addEventListener('click', async () => {
      const n = Number(b.dataset.hafal);
      const daftar = mqHafal(s.nomor).slice();
      const i = daftar.indexOf(n);
      if (i >= 0) daftar.splice(i, 1); else daftar.push(n);
      daftar.sort((x, y) => x - y);
      mqData().hafal[s.nomor] = daftar;
      await simpanData('murajaah');
      gambarSurah();
      labelMurajaah();
    });
  });
  wadah.querySelectorAll('.mq-putar').forEach((b) => {
    b.addEventListener('click', () => putarAyat(b));
  });
}

function hentikanAyat() {
  if (murajaah.audio) { murajaah.audio.pause(); murajaah.audio = null; }
  document.querySelectorAll('.mq-putar.main').forEach((x) => { x.classList.remove('main'); x.textContent = '▶'; });
}

function putarAyat(tombol) {
  const url = tombol.dataset.audio;
  if (murajaah.audio && murajaah.main === tombol) {
    const jalan = !murajaah.audio.paused;
    if (jalan) { murajaah.audio.pause(); tombol.textContent = '▶'; tombol.classList.remove('main'); }
    else { murajaah.audio.play(); tombol.textContent = '❚❚'; tombol.classList.add('main'); }
    return;
  }
  hentikanAyat();
  const audio = new Audio(url);
  murajaah.audio = audio;
  murajaah.main = tombol;
  tombol.classList.add('main');
  tombol.textContent = '❚❚';
  audio.addEventListener('ended', () => { tombol.textContent = '▶'; tombol.classList.remove('main'); });
  audio.addEventListener('error', () => { tombol.textContent = '▶'; tombol.classList.remove('main'); });
  audio.play().catch(() => { tombol.textContent = '▶'; tombol.classList.remove('main'); });
}

function labelMurajaah() {
  const s = murajaah.surah;
  if (!s) return;
  const hafal = mqHafal(s.nomor).length;
  const b = el('murajaah-surah');
  const k = el('murajaah-ket');
  if (b) b.textContent = s.namaLatin;
  if (k) k.textContent = `${hafal}/${s.ayat.length} hafal`;
}

async function renderTiker() {
  const t = S.tiker || {};
  const kotaSekarang = settingsKota();
  panelIsi.innerHTML = `
    <div class="tik-kartu">${kartuJadwal()}</div>

    ${barisTiker('aktif', 'Running text tampil di dock', 'Teks berjalan di atas deretan ikon.', !(S.widgets && S.widgets.tiker === false))}
    ${barisTiker('dzikir', 'Tampilkan dzikir', 'Dzikir ringkas: tasbih, tahmid, takbir, istighfar, shalawat.', t.dzikir !== false)}
    ${barisTiker('shalat', 'Tampilkan jadwal shalat', 'Waktu shalat hari ini untuk wilayah pilihan.', t.shalat !== false)}

    <div class="set-baris">
      <div><div class="label">Kecepatan teks</div><div class="ket">Geser ke kanan untuk lebih cepat.</div></div>
      <input type="range" id="tik-cepat" min="40" max="250" step="10" value="${Math.round((Number(t.kecepatan) || 1) * 100)}" style="width:120px;accent-color:var(--aksen)" />
    </div>

    <div class="set-baris" style="align-items:flex-start">
      <div style="flex:1">
        <div class="label">Wilayah jadwal shalat</div>
        <div class="ket">Sekarang: <b>${escape(kotaSekarang)}</b> — angka dari Kemenag RI.</div>
        <div class="mus-cari" style="margin-top:8px">
          <input id="tik-kota" type="text" placeholder="mis. bogor, bandung, jakarta selatan" value="${escape(TIK.kueriKota)}" />
          <button id="tik-cari">Cari</button>
        </div>
        ${TIK.hasilKota.length ? TIK.hasilKota.map((k) => `
          <div class="mus-stasiun" data-kota-id="${escape(k.id)}" data-kota-nama="${escape(k.nama)}">
            <span class="ikon">🕌</span>
            <span class="teks"><span class="nama">${escape(k.nama)}</span><span class="kota">Klik untuk memakai wilayah ini</span></span>
          </div>`).join('') : ''}
      </div>
    </div>

    <div class="mus-sub">Dzikir yang berjalan</div>
    ${TIK.dzikir.length ? TIK.dzikir.map((d) => `
      <div class="baris" style="align-items:flex-start;padding:6px">
        <span style="flex:1">
          <span style="display:block">${escape(d.teks)}</span>
          <span class="ket">${escape(d.arti || '')}${d.sumber ? ' · ' + escape(d.sumber) : ''}</span>
        </span>
      </div>`).join('') : '<div class="mus-kosong">Daftar dzikir tidak terbaca.</div>'}

    <div class="mus-info">Jadwal shalat memakai <b>MyQuran (data Kemenag RI)</b>. Kalau layanan itu tidak menjawab,
      dock beralih ke Aladhan metode Kemenag dan menuliskannya di kartu jadwal — selisih biasanya beberapa menit.
      Dzikir di atas ringkas dan masyhur; sumbernya ditulis apa adanya, tanpa nomor hadits.</div>`;

  panelIsi.querySelectorAll('[data-tik]').forEach((b) => {
    b.onclick = async () => {
      const k = b.dataset.tik;
      if (k === 'aktif') {
        S = await window.dock.simpanSetelan({ widgets: { ...S.widgets, tiker: !(S.widgets.tiker !== false) } });
        gambarTiker();
      } else {
        const baru = { ...(S.tiker || {}), [k]: !((S.tiker || {})[k] !== false) };
        S = await window.dock.simpanSetelan({ tiker: baru });
        TIK.teks = '';
        gambarTiker();
      }
      renderTiker();
    };
  });

  const cepat = el('tik-cepat');
  if (cepat) {
    cepat.onchange = async () => {
      const nilai = Math.max(0.4, Math.min(2.5, Number(cepat.value) / 100));
      S = await window.dock.simpanSetelan({ tiker: { ...(S.tiker || {}), kecepatan: nilai } });
      pasangJalan();
    };
  }

  const q = el('tik-kota');
  const cari = el('tik-cari');
  const jalankanCari = async () => {
    TIK.kueriKota = (q && q.value || '').trim();
    if (!TIK.kueriKota) return;
    const j = await window.dock.shalatCariKota(TIK.kueriKota);
    TIK.hasilKota = (j && j.hasil) || [];
    if (!TIK.hasilKota.length) TIK.galat = (j && j.pesan) || `Wilayah "${TIK.kueriKota}" tidak ditemukan.`;
    renderTiker();
  };
  if (cari) cari.onclick = jalankanCari;
  if (q) q.onkeydown = (e) => { if (e.key === 'Enter') jalankanCari(); };

  panelIsi.querySelectorAll('[data-kota-id]').forEach((row) => {
    row.onclick = async () => {
      await window.dock.shalatPilihKota({ id: row.dataset.kotaId, nama: row.dataset.kotaNama });
      TIK.hasilKota = [];
      TIK.kueriKota = '';
      S = await window.dock.state().then((s) => s.settings);
      await muatShalat(true);
      renderTiker();
    };
  });

  const muat = el('tik-muat');
  if (muat) muat.onclick = () => muatShalat(true);

  sesuaikan();
}

function settingsKota() {
  return (S && (S.shalatNama || S.kotaShalat || S.kota)) || 'Jakarta';
}
