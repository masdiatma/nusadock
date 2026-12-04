/*
 * NusaDock 0.2.0 — dock pintar untuk Windows
 * Proses utama: jendela dock, baki sistem, data widget, peluncur aplikasi, sembunyi otomatis.
 */
const { app, BrowserWindow, ipcMain, screen, shell, Tray, Menu, nativeImage, dialog, net, globalShortcut, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { pathToFileURL } = require('node:url');
const { execFile, spawn } = require('node:child_process');

const APP_NAME = 'NusaDock';
const isWin = process.platform === 'win32';
// Sebagian layanan (Radio Garden) menolak permintaan yang UA-nya bukan browser.
// Samakan UA dengan Chrome biasa supaya stream radio & pencarian stasiun jalan.
const UA_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

let win = null;
let tray = null;
let quitting = false;
let melayangTerbuka = false;   // mode 'tombol': false = tombol kecil, true = dock terbuka
let fabTampil = false;         // true = jendela sedang berupa tombol kecil (56 px, ukuran tidak boleh diukur)

/* ---------------------------------------------------------------- data store */

const userDir = () => app.getPath('userData');
const fileOf = (name) => path.join(userDir(), name);

const SETTINGS_DEFAULT = {
  mode: 'tombol',           // 'tombol' = satu tombol melayang (klik untuk buka) | 'dock' = dock menempel tepi layar
  fab: null,                // {x,y} posisi tombol melayang terakhir
  fabUkuran: 56,            // piksel
  posisi: 'bawah',          // 'bawah' | 'atas'
  tema: 'auto',             // 'gelap' | 'terang' | 'auto'
  opacity: 0.86,
  ukuranIkon: 30,
  kota: 'Jakarta',
  kotaShalat: '',           // '' = ikut kota cuaca
  shalatId: '',             // id wilayah MyQuran (Kemenag) yang sedang dipakai
  shalatNama: '',           // nama wilayah resmi dari MyQuran, mis. "KOTA BOGOR"
  shalatUntuk: '',          // kota yang sudah dipetakan ke shalatId (untuk deteksi perubahan)
  tiker: { kecepatan: 1, dzikir: true, shalat: true },
  lat: null,
  lon: null,
  autostart: false,
  taskbarAutoHide: false,
  taskbarSembunyiTotal: false,  // eksperimental: sembunyikan jendela taskbar (bukan hanya auto-hide)
  autoSembunyi: true,       // sembunyi saat kursor menjauh, muncul saat kursor ke tepi
  selaluDiAtas: true,
  widgets: { aplikasi: true, jam: true, cuaca: true, sistem: true, baterai: true, agenda: true, tugas: true, folder: true, ai: true, pomodoro: true, musik: true, tiker: true },
  aplikasi: []              // daftar pintasan pilihan pengguna; kosong = hanya tombol "+"
};

function readJSON(name, fallback) {
  try { return JSON.parse(fs.readFileSync(fileOf(name), 'utf8')); } catch { return fallback; }
}

function writeJSON(name, value) {
  try {
    fs.mkdirSync(userDir(), { recursive: true });
    fs.writeFileSync(fileOf(name), JSON.stringify(value, null, 2), 'utf8');
  } catch (err) { console.error('gagal menulis', name, err.message); }
}

let settings = { ...SETTINGS_DEFAULT, ...readJSON('settings.json', {}) };
settings.widgets = { ...SETTINGS_DEFAULT.widgets, ...(settings.widgets || {}) };
if (!Array.isArray(settings.aplikasi)) settings.aplikasi = [];

// Skema setelan. Dulu tiap migrasi memakai perbandingan "!==" sehingga blok lama
// ikut jalan di versi baru — termasuk mengubah [] menjadi "belum diatur" sehingga
// ikon aplikasi yang sudah dilepas pengguna muncul lagi setiap NusaDock dibuka.
// Sekarang semua migrasi memakai perbandingan angka "<", jadi hanya jalan sekali.
const skemaLama = Number(settings.versiSkema) || 0;
let perluCekDaftarOtomatis = false;   // data 0.8.x: mungkin masih berisi 5 pilihan otomatis

if (skemaLama < 2) {
  // 0.1.0 tidak pernah menyimpan daftar aplikasi: mulai kosong, bukan pilih otomatis.
  settings.aplikasi = [];
}
if (skemaLama < 4) {
  // 0.4.0: widget kuota AI & pomodoro menyala untuk pengguna yang sudah punya setelan
  settings.widgets.ai = true;
  settings.widgets.pomodoro = true;
}
if (skemaLama < 5) {
  // 0.7.0: widget musik (radio & pemutar berkas) menyala
  if (settings.widgets.musik === undefined) settings.widgets.musik = true;
}
if (skemaLama < 6) {
  // 0.8.0: running text dzikir & jadwal shalat
  if (settings.widgets.tiker === undefined) settings.widgets.tiker = true;
  perluCekDaftarOtomatis = skemaLama >= 2 && settings.aplikasi.length > 0;
  settings.versiSkema = 6;
  writeJSON('settings.json', settings);
}
settings.tiker = { kecepatan: 1, dzikir: true, shalat: true, ...(settings.tiker || {}) };

let data = {
  tugas: [], agenda: [], catatan: '',
  kuota: [],                       // [{ id, nama, dipakai, reset, periode }]
  pomodoro: { fokus: 25, istirahat: 5, selesai: 0, tanggal: null, mode: 'fokus', akhir: null, jalan: false },
  radio: { favorit: [], playlist: [], volume: 0.8, terakhir: null },
  murajaah: { hafal: {}, terakhir: null, target: 5, modeHafalan: true },
  ...readJSON('data.json', {})
};
data.radio = { favorit: [], playlist: [], volume: 0.8, terakhir: null, ...(data.radio || {}) };
data.murajaah = { hafal: {}, terakhir: null, target: 5, modeHafalan: true, ...(data.murajaah || {}) };
if (typeof data.murajaah.hafal !== 'object' || data.murajaah.hafal === null) data.murajaah.hafal = {};

const saveSettings = () => writeJSON('settings.json', settings);
const saveData = () => writeJSON('data.json', data);

/* ------------------------------------------------------------------- jendela */

function workArea() {
  const cursor = screen.getCursorScreenPoint();
  return screen.getDisplayNearestPoint(cursor).workArea;
}

function placeWindow(w, h) {
  if (!win) return;
  win.setMinimumSize(160, 40);
  const area = workArea();
  const width = Math.min(Math.max(w, 200), area.width - 12);
  const height = Math.min(Math.max(h, 44), area.height - 12);
  const x = Math.round(area.x + (area.width - width) / 2);
  const y = settings.posisi === 'atas'
    ? Math.round(area.y + 6)
    : Math.round(area.y + area.height - height - 6);
  win.setBounds({ x, y, width, height });
}

/* ------------------------------------------- mode "tombol melayang" (FAB) */

const ukuranFab = () => Math.max(40, Math.min(96, Number(settings.fabUkuran) || 56));

function fabBawaan() {
  const a = workArea();
  const s = ukuranFab();
  return { x: a.x + a.width - s - 30, y: a.y + Math.round(a.height * 0.60) };
}

function posisiFab() {
  const a = workArea();
  const s = ukuranFab();
  const f = settings.fab || fabBawaan();
  const x = Math.min(Math.max(Math.round(f.x), a.x + 2), a.x + a.width - s - 2);
  const y = Math.min(Math.max(Math.round(f.y), a.y + 2), a.y + a.height - s - 2);
  return { x, y, s };
}

function tampilkanFab() {
  if (!win || win.isDestroyed()) return;
  melayangTerbuka = false;
  fabTampil = true;
  win.setMinimumSize(40, 40);
  const p = posisiFab();
  win.setBounds({ x: p.x, y: p.y, width: p.s, height: p.s });
  if (!win.isVisible()) win.showInactive();
  send('mode:ubah', 'tombol');
  send('fab:status', { terbuka: false });
}

function bukaDariFab(w, h) {
  if (!win || win.isDestroyed()) return;
  const p = posisiFab();
  const a = workArea();
  const lebar = Math.min(Math.max(Math.round(w) || 760, 320), a.width - 12);
  const tinggi = Math.min(Math.max(Math.round(h) || 120, 80), a.height - 12);
  const diKanan = p.x + p.s / 2 > a.x + a.width / 2;
  const diBawah = p.y + p.s / 2 > a.y + a.height / 2;
  let x = diKanan ? p.x + p.s - lebar : p.x;
  let y = diBawah ? p.y + p.s - tinggi : p.y;
  x = Math.min(Math.max(x, a.x + 2), a.x + a.width - lebar - 2);
  y = Math.min(Math.max(y, a.y + 2), a.y + a.height - tinggi - 2);
  melayangTerbuka = true;
  fabTampil = false;
  win.setBounds({ x, y, width: lebar, height: tinggi });
  win.showInactive();
  win.focus();
}

function tutupKeFab() {
  if (!win || win.isDestroyed()) return;
  melayangTerbuka = false;
  fabTampil = true;
  win.setMinimumSize(40, 40);
  send('mode:ubah', 'tombol');
  send('fab:status', { terbuka: false });
  const p = posisiFab();
  win.setBounds({ x: p.x, y: p.y, width: p.s, height: p.s });
  if (!win.isVisible()) win.showInactive();
}

function geserFab(dx, dy) {
  if (!win || win.isDestroyed() || melayangTerbuka) return;
  const a = workArea();
  const b = win.getBounds();
  // Ukuran HARUS dari setelan, jangan dari b.width: pada Windows dengan penskalaan
  // 125%/150% pembulatan DIP→piksel membuat lebar merambat naik tiap kali digeser,
  // sehingga tombol terlihat makin besar sambil di-drag.
  const s = ukuranFab();
  const x = Math.min(Math.max(b.x + Math.round(dx || 0), a.x + 2), a.x + a.width - s - 2);
  const y = Math.min(Math.max(b.y + Math.round(dy || 0), a.y + 2), a.y + a.height - s - 2);
  win.setBounds({ x, y, width: s, height: s });
}

function simpanPosisiFab() {
  if (!win || win.isDestroyed()) return;
  const b = win.getBounds();
  settings.fab = { x: b.x, y: b.y };
  saveSettings();
}

function temaEfektif() {
  if (settings.tema === 'terang') return 'terang';
  if (settings.tema === 'gelap') return 'gelap';
  return nativeTheme.shouldUseDarkColors ? 'gelap' : 'terang';
}

function terapkanSelaluDiAtas() {
  if (!win) return;
  try {
    if (settings.selaluDiAtas) win.setAlwaysOnTop(true, 'floating');
    else win.setAlwaysOnTop(false);
  } catch (e) { console.warn('alwaysOnTop:', e.message); }
}

function createWindow() {
  const area = workArea();
  const modeFab = settings.mode !== 'dock';
  const pFab = posisiFab();

  win = new BrowserWindow({
    width: modeFab ? pFab.s : 900,
    height: modeFab ? pFab.s : 96,
    x: modeFab ? pFab.x : Math.round(area.x + area.width / 2 - 450),
    y: modeFab ? pFab.y : Math.round(area.y + area.height - 102),
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: true,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    roundedCorners: true,
    show: false,
    title: APP_NAME,
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false
    }
  });

  win.setMinimumSize(modeFab ? 40 : 160, 40);
  // ukuran jendela diatur aplikasi; tarikan sudut oleh pengguna diabaikan
  win.on('will-resize', (e) => e.preventDefault());
  terapkanSelaluDiAtas();

  win.webContents.on('console-message', (e, level, message, line, source) => {
    const msg = (e && e.message !== undefined) ? e.message : message;
    const lv = (e && e.level !== undefined) ? e.level : level;
    const src = (e && e.sourceId) ? `${e.sourceId}:${e.lineNumber}` : (source ? `${source}:${line}` : '');
    console.log('[renderer]', lv, msg, src);
  });
  win.webContents.on('render-process-gone', (_e, d) => console.log('[renderer-gone]', JSON.stringify(d)));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));


  win.once('ready-to-show', () => {
    win.showInactive();
    if (settings.mode === 'dock') placeWindow(win.getBounds().width, win.getBounds().height);
    else tampilkanFab();
    send('state:init', publicState());
  });

  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); sembunyikanDock(); }
  });

  win.on('blur', () => send('dock:blur'));
  win.on('closed', () => { win = null; });
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function publicState() {
  const a = workArea();
  return {
    settings,
    data,
    platform: process.platform,
    release: os.release(),
    name: APP_NAME,
    version: app.getVersion(),
    temaEfektif: temaEfektif(),
    layar: { w: a.width, h: a.height },
    jendela: win && !win.isDestroyed() ? { ...win.getBounds(), terbuka: melayangTerbuka, mode: settings.mode } : null
  };
}

/* --------------------------------------------------- tampil / sembunyi dock */

let autoTimer = null;
let terakhirDekat = 0;
let waktuSembunyi = 0;
let kursorSaatSembunyi = null;

function tampilkanDock() {
  if (!win || win.isDestroyed()) return;
  if (settings.mode !== 'dock' && !melayangTerbuka) { tampilkanFab(); return; }
  win.showInactive();
  terapkanSelaluDiAtas();
  send('dock:tampil');
}

function sembunyikanDock() {
  if (!win || win.isDestroyed()) return;
  kursorSaatSembunyi = { ...screen.getCursorScreenPoint() };
  waktuSembunyi = Date.now();
  win.hide();
}

function periksaKursor() {
  if (!win || win.isDestroyed()) return;
  if (settings.mode !== 'dock') return;   // mode tombol melayang: tidak ada sembunyi otomatis
  const cur = screen.getCursorScreenPoint();
  const b = win.getBounds();
  const dekat = cur.x >= b.x - 8 && cur.x <= b.x + b.width + 8 && cur.y >= b.y - 8 && cur.y <= b.y + b.height + 8;
  const area = workArea();
  const diTepi = settings.posisi === 'atas'
    ? cur.y <= area.y + 4
    : cur.y >= area.y + area.height - 4;
  const now = Date.now();

  if (dekat) {
    terakhirDekat = now;
    if (!win.isVisible()) tampilkanDock();
    return;
  }

  if (!settings.autoSembunyi) return;

  if (!win.isVisible()) {
    const bergerak = kursorSaatSembunyi && (cur.x !== kursorSaatSembunyi.x || cur.y !== kursorSaatSembunyi.y);
    if (diTepi && bergerak && now - waktuSembunyi > 250) tampilkanDock();
    return;
  }

  if (now - terakhirDekat > 1300) sembunyikanDock();
}

function mulaiPemantauKursor() {
  if (autoTimer) clearInterval(autoTimer);
  autoTimer = setInterval(periksaKursor, 200);
}

function toggleDock() {
  if (!win) return;
  if (win.isVisible()) sembunyikanDock();
  else { terakhirDekat = Date.now(); tampilkanDock(); }
}

/* -------------------------------------------------------------------- baki */

function trayIcon() {
  const img = nativeImage.createFromPath(path.join(__dirname, 'assets', 'tray.png'));
  return img.isEmpty() ? nativeImage.createEmpty() : img.resize({ width: 16, height: 16 });
}

function menuBaki() {
  return Menu.buildFromTemplate([
    { label: 'Tampilkan / sembunyikan dock', click: toggleDock },
    { label: 'Sembunyikan sekarang', click: () => sembunyikanDock() },
    { type: 'separator' },
    {
      label: 'Tema',
      submenu: [
        { label: 'Ikuti Windows', type: 'radio', checked: settings.tema === 'auto', click: () => ubahTema('auto') },
        { label: 'Terang', type: 'radio', checked: settings.tema === 'terang', click: () => ubahTema('terang') },
        { label: 'Gelap', type: 'radio', checked: settings.tema === 'gelap', click: () => ubahTema('gelap') }
      ]
    },
    { label: 'Sembunyi otomatis di tepi layar', type: 'checkbox', checked: !!settings.autoSembunyi, click: (i) => setSetting('autoSembunyi', i.checked) },
    {
      label: 'Tampilan',
      submenu: [
        { label: 'Tombol melayang (klik untuk buka)', type: 'radio', checked: settings.mode !== 'dock', click: () => setSetting('mode', 'tombol') },
        { label: 'Dock menempel tepi layar', type: 'radio', checked: settings.mode === 'dock', click: () => setSetting('mode', 'dock') }
      ]
    },
    { label: 'Selalu di atas aplikasi lain', type: 'checkbox', checked: !!settings.selaluDiAtas, click: (i) => setSetting('selaluDiAtas', i.checked) },
    { label: 'Posisi di atas layar', type: 'checkbox', checked: settings.posisi === 'atas', click: (i) => setSetting('posisi', i.checked ? 'atas' : 'bawah') },
    { label: 'Taskbar Windows: auto-hide', type: 'checkbox', checked: !!settings.taskbarAutoHide, click: (i) => setTaskbarAutoHide(i.checked) },
    { label: 'Mulai saat Windows menyala', type: 'checkbox', checked: !!settings.autostart, click: (i) => setAutostart(i.checked) },
    { label: 'Taskbar Windows: sembunyikan total', type: 'checkbox', checked: !!settings.taskbarSembunyiTotal, click: (i) => setTaskbarSembunyiTotal(i.checked) },
    { label: 'Tampilkan taskbar Windows lagi', click: () => { setTaskbarSembunyiTotal(false); setTaskbarAutoHide(false); } },
    { type: 'separator' },
    { label: 'Pengaturan…', click: () => { terakhirDekat = Date.now(); tampilkanDock(); send('panel:buka', 'pengaturan'); } },
    { label: 'Muat ulang', click: () => win && win.reload() },
    { label: 'Keluar', click: () => { quitting = true; app.quit(); } }
  ]);
}

function refreshTrayMenu() {
  if (tray) tray.setContextMenu(menuBaki());
}

function buildTray() {
  try {
    tray = new Tray(trayIcon());
    tray.setToolTip(`${APP_NAME} — klik untuk tampilkan/sembunyikan`);
    refreshTrayMenu();
    tray.on('click', toggleDock);
  } catch (e) {
    console.warn('tray gagal:', e.message);
  }
}

/* ----------------------------------------------------------------- setelan */

function ubahTema(tema) {
  settings.tema = tema;
  saveSettings();
  refreshTrayMenu();
  send('state:settings', settings);
  send('tema:ubah', temaEfektif());
}

function setSetting(key, value) {
  settings[key] = value;
  saveSettings();
  if (key === 'posisi') placeWindow(win.getBounds().width, win.getBounds().height);
  if (key === 'autostart') setAutostart(!!value);
  if (key === 'selaluDiAtas') terapkanSelaluDiAtas();
  send('state:settings', settings);
  refreshTrayMenu();
}

function setAutostart(on) {
  try {
    app.setLoginItemSettings({ openAtLogin: !!on, path: process.execPath, args: [] });
    settings.autostart = !!on;
    saveSettings();
  } catch (e) { console.warn('autostart gagal:', e.message); }
}

/* ------------------------------------------------- taskbar Windows auto-hide */

function setTaskbarAutoHide(on) {
  settings.taskbarAutoHide = !!on;
  saveSettings();
  refreshTrayMenu();
  send('state:settings', settings);
  if (!isWin) return { ok: false, pesan: 'Hanya untuk Windows' };
  const ps = [
    "$p='HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StuckRects3'",
    "$s=(Get-ItemProperty -Path $p -Name Settings).Settings",
    `$s[8]=${on ? 3 : 2}`,
    "Set-ItemProperty -Path $p -Name Settings -Value $s",
    "Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue"
  ].join('; ');
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], (err) => {
    if (err) console.warn('taskbar:', err.message);
  });
  return { ok: true };
}

/* ------------------------------- sembunyikan taskbar sepenuhnya (eksperimental) */

let taskbarDisembunyikan = false;

function psHideTaskbar(sembunyi) {
  // SW_HIDE = 0, SW_SHOW = 5. Berlaku untuk taskbar utama dan taskbar layar kedua.
  const ps = [
    "$kode = @'",
    'using System;',
    'using System.Runtime.InteropServices;',
    'public class Tb {',
    '  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string c, string n);',
    '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);',
    '}',
    "'@",
    'Add-Type -TypeDefinition $kode',
    `$n = ${sembunyi ? 0 : 5}`,
    'foreach ($k in @("Shell_TrayWnd","Shell_SecondaryTrayWnd")) {',
    '  $h = [Tb]::FindWindow($k, $null)',
    '  if ($h -ne [IntPtr]::Zero) { [void][Tb]::ShowWindow($h, $n) }',
    '}'
  ].join('\n');
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], (err, stdout, stderr) => {
    if (err) console.warn('taskbar total:', err.message, stderr && stderr.slice(0, 200));
  });
}

function setTaskbarSembunyiTotal(on) {
  settings.taskbarSembunyiTotal = !!on;
  saveSettings();
  refreshTrayMenu();
  send('state:settings', settings);
  if (!isWin) return { ok: false, pesan: 'Hanya untuk Windows' };
  taskbarDisembunyikan = !!on;
  psHideTaskbar(!!on);
  return { ok: true };
}

/* ------------------------------------------------------------ daftar aplikasi */

const startDirs = () => {
  const env = process.env;
  if (!isWin) {
    // di Linux daftar aplikasi diambil dari folder .desktop (untuk pengujian & pemakaian pribadi)
    return [path.join(os.homedir(), '.local', 'share', 'applications'), '/usr/share/applications']
      .filter((p) => { try { return fs.existsSync(p); } catch { return false; } });
  }
  return [
    path.join(env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs'),
    path.join(env.PUBLIC || 'C:\\Users\\Public', 'Desktop'),
    path.join(env.USERPROFILE || '', 'Desktop')
  ].filter((p) => { try { return !!p && fs.existsSync(p); } catch { return false; } });
};

function walkShortcuts(dir, out, depth = 0) {
  if (depth > 6 || out.length > 700) return;
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkShortcuts(full, out, depth + 1);
    else if (isWin ? /\.lnk$/i.test(e.name) : /\.desktop$/i.test(e.name)) {
      out.push({ name: e.name.replace(isWin ? /\.lnk$/i : /\.desktop$/i, ''), path: full });
    }
  }
}

// Ikon diambil dari TARGET pintasan, bukan dari berkas .lnk. Tanpa ini Windows
// menampilkan ikon dokumen generik yang semuanya sama.
function targetPintasan(p) {
  if (!/\.lnk$/i.test(p) || !isWin) return p;
  try {
    const d = shell.readShortcutLink(p);
    return d.target || p;
  } catch { return p; }
}

let iconCache = readJSON('icons.json', {});

async function iconFor(p) {
  if (!p) return null;
  if (iconCache[p]) return iconCache[p];
  try {
    const img = await app.getFileIcon(p, { size: 'large' });
    const url = img.isEmpty() ? null : img.toDataURL();
    if (url) { iconCache[p] = url; writeJSON('icons.json', iconCache); }
    return url;
  } catch { return null; }
}

async function listApps() {
  const found = [];
  startDirs().forEach((d) => walkShortcuts(d, found));
  const seen = new Set();
  const out = [];
  for (const a of found) {
    const target = targetPintasan(a.path);
    const kunci = String(target).toLowerCase();
    if (seen.has(kunci) || !kunci) continue;
    if (isWin && target !== a.path) {
      try { if (!fs.existsSync(target)) continue; } catch { continue; }
    }
    seen.add(kunci);
    out.push({ name: a.name, path: a.path, target });
  }
  out.sort((x, y) => x.name.localeCompare(y.name, 'id'));
  return out;
}

// Aplikasi yang tampil di dock: hanya yang ditambahkan pengguna sendiri.
// Versi 0.8.x mengisi 5 aplikasi otomatis saat pertama jalan; daftar lama seperti itu
// dikosongkan sekali di sini supaya tidak "menempel" lagi setelah pengguna melepasnya.
async function pintasanAplikasi() {
  if (!Array.isArray(settings.aplikasi)) settings.aplikasi = [];

  if (perluCekDaftarOtomatis) {
    perluCekDaftarOtomatis = false;
    const semua = await listApps();
    const otomatis = [];
    for (const a of semua) {
      if (otomatis.length >= 5) break;
      if (await iconFor(a.target)) otomatis.push({ name: a.name, path: a.path });
    }
    const kunci = (x) => String((x || {}).path || '').toLowerCase();
    const sama = otomatis.length === settings.aplikasi.length &&
      otomatis.map(kunci).sort().join('|') === settings.aplikasi.map(kunci).sort().join('|');
    if (sama) settings.aplikasi = [];
    saveSettings();
  }

  const hasil = [];
  for (const a of settings.aplikasi.slice(0, 14)) {
    hasil.push({ name: a.name, path: a.path, icon: await iconFor(targetPintasan(a.path)) });
  }
  return hasil;
}

function kosongkanPintasan() {
  settings.aplikasi = [];
  saveSettings();
  return settings.aplikasi;
}

function tambahPintasan(aplikasi) {
  if (!Array.isArray(settings.aplikasi)) settings.aplikasi = [];
  if (!settings.aplikasi.some((a) => a.path === aplikasi.path)) {
    settings.aplikasi.push({ name: aplikasi.name, path: aplikasi.path });
    saveSettings();
  }
  return settings.aplikasi;
}

function hapusPintasan(p) {
  if (!Array.isArray(settings.aplikasi)) settings.aplikasi = [];
  settings.aplikasi = settings.aplikasi.filter((a) => a.path !== p);
  saveSettings();
  return settings.aplikasi;
}

async function daftarSemuaDenganIkon(limit = 120) {
  const semua = (await listApps()).slice(0, limit);
  const hasil = [];
  for (const a of semua) hasil.push({ ...a, icon: await iconFor(a.target) });
  return hasil;
}

/* ----------------------------------------------------------------- status CPU */

let prevTimes = null;
function cpuSample() {
  let idle = 0, total = 0;
  for (const c of os.cpus()) {
    for (const k of Object.keys(c.times)) total += c.times[k];
    idle += c.times.idle;
  }
  if (!prevTimes) { prevTimes = { idle, total }; return 0; }
  const dIdle = idle - prevTimes.idle;
  const dTotal = total - prevTimes.total;
  prevTimes = { idle, total };
  if (dTotal <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round(100 * (1 - dIdle / dTotal))));
}

let statsTimer = null;
function startStats() {
  if (statsTimer) clearInterval(statsTimer);
  statsTimer = setInterval(() => {
    const memTotal = os.totalmem();
    const memFree = os.freemem();
    send('sys:stats', {
      cpu: cpuSample(),
      memPct: Math.round(100 * (1 - memFree / memTotal)),
      memUsedGB: +((memTotal - memFree) / 1073741824).toFixed(1),
      memTotalGB: +(memTotal / 1073741824).toFixed(1),
      uptime: os.uptime()
    });
  }, 2000);
}

/* -------------------------------------------------------------------- cuaca */

let weatherCache = { at: 0, data: null };

const WMO = {
  0: ['Cerah', '☀️'], 1: ['Cerah sebagian', '🌤️'], 2: ['Berawan sebagian', '⛅'], 3: ['Mendung', '☁️'],
  45: ['Berkabut', '🌫️'], 48: ['Kabut beku', '🌫️'], 51: ['Gerimis ringan', '🌦️'], 53: ['Gerimis', '🌦️'],
  55: ['Gerimis lebat', '🌦️'], 61: ['Hujan ringan', '🌧️'], 63: ['Hujan', '🌧️'], 65: ['Hujan lebat', '🌧️'],
  66: ['Hujan beku', '🌧️'], 67: ['Hujan beku lebat', '🌧️'], 71: ['Salju ringan', '🌨️'], 73: ['Salju', '🌨️'],
  75: ['Salju lebat', '🌨️'], 77: ['Butir salju', '🌨️'], 80: ['Hujan lokal', '🌦️'], 81: ['Hujan lokal', '🌧️'],
  82: ['Hujan lokal lebat', '⛈️'], 85: ['Salju lokal', '🌨️'], 86: ['Salju lokal lebat', '🌨️'],
  95: ['Badai petir', '⛈️'], 96: ['Badai + hujan es', '⛈️'], 99: ['Badai + hujan es lebat', '⛈️']
};

async function getJSON(url) {
  const res = await net.fetch(url, { headers: { 'User-Agent': 'NusaDock/0.2' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function resolveCity(kota) {
  if (settings.lat != null && settings.lon != null && settings.kotaTerverifikasi === kota) {
    return { lat: settings.lat, lon: settings.lon, nama: kota };
  }
  const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(kota)}&count=1&language=id&format=json`;
  const j = await getJSON(u);
  const hit = j.results && j.results[0];
  if (!hit) throw new Error('Kota tidak ditemukan');
  settings.lat = hit.latitude;
  settings.lon = hit.longitude;
  settings.kotaTerverifikasi = kota;
  saveSettings();
  return { lat: hit.latitude, lon: hit.longitude, nama: [hit.name, hit.admin1].filter(Boolean).join(', ') };
}

async function cuaca() {
  if (weatherCache.data && Date.now() - weatherCache.at < 10 * 60 * 1000) return weatherCache.data;
  const loc = await resolveCity(settings.kota || 'Jakarta');
  const u = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}` +
    '&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m' +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
    '&timezone=auto&forecast_days=5';
  const j = await getJSON(u);
  const cur = j.current || {};
  const daily = j.daily || {};
  const kond = WMO[cur.weather_code] || ['—', '🌡️'];
  const hari = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const prakiraan = (daily.time || []).map((t, i) => {
    const d = new Date(t + 'T00:00:00');
    return {
      hari: i === 0 ? 'Hari ini' : hari[d.getDay()],
      tanggal: t,
      maks: Math.round(daily.temperature_2m_max?.[i]),
      min: Math.round(daily.temperature_2m_min?.[i]),
      hujan: daily.precipitation_probability_max?.[i] ?? 0,
      ikon: (WMO[daily.weather_code?.[i]] || ['', '🌡️'])[1]
    };
  });
  const hasil = {
    kota: loc.nama,
    suhu: Math.round(cur.temperature_2m),
    terasa: Math.round(cur.apparent_temperature),
    kelembapan: cur.relative_humidity_2m,
    angin: Math.round(cur.wind_speed_10m),
    kondisi: kond[0],
    ikon: kond[1],
    prakiraan,
    diperbarui: Date.now()
  };
  weatherCache = { at: Date.now(), data: hasil };
  return hasil;
}

/* ---------------------------------------------------------------------- IPC */

ipcMain.handle('state:get', () => publicState());
ipcMain.handle('app:info', () => publicState());

ipcMain.on('dock:resize', (e, size) => {
  if (!size || !win) return;
  if (fabTampil && !melayangTerbuka) return;   // tombol kecil: ukuran jendela tetap 56 px
  if (settings.mode !== 'dock' || fabTampil) {
    bukaDariFab(size.w, size.h);               // dock dibuka dari tombol: jangkar ke tombol
    return;
  }
  placeWindow(size.w, size.h);
});

ipcMain.on('fab:geser', (e, d) => { if (d) geserFab(d.dx, d.dy); });
ipcMain.on('fab:simpan', () => simpanPosisiFab());
ipcMain.handle('fab:buka', () => { melayangTerbuka = true; send('mode:ubah', 'dock'); return true; });
ipcMain.handle('fab:tutup', () => { tutupKeFab(); return true; });

ipcMain.handle('settings:set', (e, patch) => {
  settings = { ...settings, ...patch };
  if (patch.widgets) settings.widgets = { ...settings.widgets, ...patch.widgets };
  saveSettings();
  refreshTrayMenu();
  if (patch.kota) { settings.lat = null; settings.lon = null; weatherCache = { at: 0, data: null }; }
  if (patch.kotaShalat !== undefined || patch.shalatId) { shalatCache = { kunci: '', at: 0, data: null }; }
  if (patch.tiker) settings.tiker = { ...settings.tiker, ...patch.tiker };
  if (patch.posisi) placeWindow(win.getBounds().width, win.getBounds().height);
  if (patch.mode === 'dock') { melayangTerbuka = false; fabTampil = false; send('mode:ubah', 'dock'); placeWindow(win.getBounds().width, win.getBounds().height); }
  if (patch.mode === 'tombol') tutupKeFab();
  if (patch.fabUkuran) tutupKeFab();
  if (patch.selaluDiAtas !== undefined) terapkanSelaluDiAtas();
  send('state:settings', settings);
  return settings;
});

ipcMain.handle('data:simpan', (e, bagian, isi) => {
  if (bagian in data) { data[bagian] = isi; saveData(); }
  return true;
});

/* ------------------------------------------------------------- Al-Qur'an */
// equran.id: daftar surah + ayat lengkap dengan audio. Disimpan per surah supaya
// bisa dibuka lagi tanpa internet setelah sekali diunduh.
let quranDaftar = null;

ipcMain.handle('quran:surat', async () => {
  if (quranDaftar) return quranDaftar;
  const simpanan = readJSON('quran-surat.json', null);
  try {
    const j = await getJSON('https://equran.id/api/v2/surat');
    const daftar = (j.data || []).map((s) => ({
      nomor: s.nomor, nama: s.nama, namaLatin: s.namaLatin, jumlahAyat: s.jumlahAyat,
      tempatTurun: s.tempatTurun, arti: s.arti
    }));
    if (!daftar.length) throw new Error('daftar kosong');
    writeJSON('quran-surat.json', daftar);
    quranDaftar = daftar;
    return daftar;
  } catch (err) {
    if (simpanan) { quranDaftar = simpanan; return simpanan; }
    throw new Error('Daftar surah gagal diambil dan belum ada simpanan. Sambungkan internet sekali.');
  }
});

ipcMain.handle('quran:ayat', async (e, nomor) => {
  const n = Number(nomor);
  if (!n || n < 1 || n > 114) throw new Error('Nomor surah tidak sah');
  const kunci = `quran-${n}.json`;
  const simpanan = readJSON(kunci, null);
  if (simpanan) return simpanan;
  const j = await getJSON(`https://equran.id/api/v2/surat/${n}`);
  const s = j.data || {};
  const hasil = {
    nomor: s.nomor, nama: s.nama, namaLatin: s.namaLatin, arti: s.arti,
    jumlahAyat: s.jumlahAyat, tempatTurun: s.tempatTurun,
    ayat: (s.ayat || []).map((a) => ({
      nomor: a.nomorAyat, arab: a.teksArab, latin: a.teksLatin, arti: a.teksIndonesia,
      audio: (a.audio && (a.audio['05'] || a.audio['01'] || Object.values(a.audio)[0])) || null
    }))
  };
  writeJSON(kunci, hasil);
  return hasil;
});

ipcMain.handle('apps:pintasan', () => pintasanAplikasi());
ipcMain.handle('apps:semua', () => daftarSemuaDenganIkon(120));
ipcMain.handle('apps:buka', async (e, p) => {
  try {
    const err = await shell.openPath(p);
    return { ok: !err, pesan: err || '' };
  } catch (ex) { return { ok: false, pesan: ex.message }; }
});
ipcMain.handle('apps:tambah', (e, aplikasi) => tambahPintasan(aplikasi));
ipcMain.handle('apps:hapus', (e, p) => hapusPintasan(p));
ipcMain.handle('apps:kosongkan', () => kosongkanPintasan());
ipcMain.handle('apps:pilih', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Pilih aplikasi untuk dock',
    properties: ['openFile'],
    filters: isWin
      ? [{ name: 'Aplikasi & pintasan', extensions: ['exe', 'lnk', 'bat', 'cmd'] }]
      : [{ name: 'Semua berkas', extensions: ['*'] }]
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const p = r.filePaths[0];
  return { name: path.basename(p).replace(/\.[^.]+$/, ''), path: p, icon: await iconFor(targetPintasan(p)) };
});

ipcMain.handle('folder:buka', (e, jenis) => {
  const home = os.homedir();
  const map = { unduhan: path.join(home, 'Downloads'), dokumen: path.join(home, 'Documents'), gambar: path.join(home, 'Pictures') };
  if (jenis === 'sampah') {
    if (isWin) spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true });
    else shell.openPath(home);
    return { ok: true };
  }
  const target = map[jenis];
  if (!target) return { ok: false };
  shell.openPath(target);
  return { ok: true };
});

ipcMain.handle('cuaca:get', async () => {
  try { return { ok: true, data: await cuaca() }; }
  catch (err) { return { ok: false, pesan: err.message }; }
});

ipcMain.handle('menu:dock', () => {
  const m = Menu.buildFromTemplate([
    { label: 'Pengaturan…', click: () => { terakhirDekat = Date.now(); tampilkanDock(); send('panel:buka', 'pengaturan'); } },
    { label: 'Sembunyikan dock', click: () => sembunyikanDock() },
    { type: 'separator' },
    { label: 'Muat ulang', click: () => win && win.reload() },
    { label: 'Keluar dari NusaDock', click: () => { quitting = true; app.quit(); } }
  ]);
  m.popup({ window: win });
  return true;
});

ipcMain.handle('taskbar:autohide', (e, on) => setTaskbarAutoHide(on));
ipcMain.handle('taskbar:sembunyi-total', (e, on) => setTaskbarSembunyiTotal(on));
ipcMain.handle('jendela:sembunyi', () => { sembunyikanDock(); return true; });
ipcMain.handle('jendela:tampil', () => { terakhirDekat = Date.now(); tampilkanDock(); return true; });
ipcMain.handle('jendela:muatulang', () => { if (win) win.reload(); });
ipcMain.handle('app:keluar', () => { quitting = true; app.quit(); });

ipcMain.handle('notif:kirim', (e, judul, isi) => {
  try {
    const { Notification } = require('electron');
    if (Notification.isSupported()) {
      const n = new Notification({ title: String(judul || 'NusaDock'), body: String(isi || ''), silent: false });
      n.on('click', () => { terakhirDekat = Date.now(); tampilkanDock(); });
      n.show();
      return { ok: true };
    }
    return { ok: false, pesan: 'notifikasi tidak didukung' };
  } catch (err) { return { ok: false, pesan: err.message }; }
});

/* --------------------------------------------------- musik: radio & Winamp */

const bacaJSONBerkas = (p, cadangan) => {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return cadangan; }
};

// Daftar stasiun bawaan (hasil uji 28-Nov-2026, lihat assets/radio.json)
function stasiunBawaan() {
  const j = bacaJSONBerkas(path.join(__dirname, 'assets', 'radio.json'), { stasiun: [] });
  return Array.isArray(j.stasiun) ? j.stasiun : [];
}

let cariCache = new Map();
async function cariRadio(kueri) {
  const q = String(kueri || '').trim();
  if (!q) return { ok: false, pesan: 'Kata kunci masih kosong.' };
  const kunci = q.toLowerCase();
  const simpan = cariCache.get(kunci);
  if (simpan && Date.now() - simpan.at < 10 * 60 * 1000) return { ok: true, hasil: simpan.hasil, cache: true };
  const res = await net.fetch(`https://radio.garden/api/search?q=${encodeURIComponent(q)}`, {
    headers: { 'User-Agent': UA_CHROME, Accept: 'application/json', Referer: 'https://radio.garden/' }
  });
  if (!res.ok) throw new Error(`Radio Garden menjawab HTTP ${res.status} — coba lagi beberapa saat.`);
  const j = await res.json();
  const hits = (j && j.hits && j.hits.hits) || [];
  const hasil = hits
    .filter((h) => h && h._source && h._source.page && h._source.page.type === 'channel')
    .map((h) => {
      const p = h._source.page;
      const id = String(p.url || '').split('/').filter(Boolean).pop() || '';
      return {
        id,
        nama: p.title || '(tanpa nama)',
        kota: p.subtitle || '',
        negara: (p.country && p.country.title) || '',
        url: `https://radio.garden/api/ara/content/listen/${id}/channel.mp3`
      };
    })
    .filter((s) => s.id)
    .slice(0, 40);
  cariCache.set(kunci, { at: Date.now(), hasil });
  return { ok: true, hasil };
}

/* ------------------------------------------------------------ jembatan Winamp */
// Winamp tidak punya API jaringan. Yang dipakai: jendela IPC klasiknya
// (kelas "Winamp v1.x") — Winamp 5 tetap membuatnya walau memakai skin modern —
// lalu perintah dikirim sebagai WM_COMMAND (40044 putar … 40048 sebelumnya).
// Kalau jendela IPC tidak ada, pakai handle jendela utama proses winamp.exe.
const SKRIP_WINAMP = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -Namespace NusaDockWin -Name Api -MemberDefinition @"
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern int GetWindowTextW(IntPtr hWnd, System.Text.StringBuilder lpString, int nMaxCount);
[DllImport("user32.dll", CharSet = CharSet.Unicode)]
public static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
"@
$aksi = $env:NDAKSI
function Ambil-Handle {
  $h = [NusaDockWin.Api]::FindWindow('Winamp v1.x', $null)
  if ($h -ne [IntPtr]::Zero) { return @{ h = $h; kelas = 'Winamp v1.x' } }
  $p = Get-Process -Name winamp -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
  if ($p) { return @{ h = $p.MainWindowHandle; kelas = 'modern-skin' } }
  return @{ h = [IntPtr]::Zero; kelas = '' }
}
if ($aksi -eq 'buka') {
  $calon = @('C:\Program Files\Winamp\winamp.exe', 'C:\Program Files (x86)\Winamp\winamp.exe', (Join-Path $env:LOCALAPPDATA 'Programs\Winamp\winamp.exe'))
  $exe = $calon | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $exe) {
    @{ ok = $false; winamp = $false; kelas = ''; judul = ''; pesan = 'winamp.exe tidak ditemukan di folder pemasangan biasa.' } | ConvertTo-Json -Compress
    exit 0
  }
  Start-Process -FilePath $exe | Out-Null
  Start-Sleep -Milliseconds 2500
}
$t = Ambil-Handle
$judul = ''
$kode = 0
if ($t.h -ne [IntPtr]::Zero) {
  $sb = New-Object System.Text.StringBuilder 512
  [void][NusaDockWin.Api]::GetWindowTextW($t.h, $sb, 512)
  $judul = $sb.ToString()
  $judul = $judul -replace '\s*-\s*Winamp\s*$', '' -replace '^\s*\d+\.\s*', ''
  if ($aksi -eq 'putar') { $kode = 40044 }
  elseif ($aksi -eq 'jeda') { $kode = 40045 }
  elseif ($aksi -eq 'stop') { $kode = 40046 }
  elseif ($aksi -eq 'berikut') { $kode = 40047 }
  elseif ($aksi -eq 'sebelum') { $kode = 40048 }
  if ($kode -ne 0) {
    [void][NusaDockWin.Api]::SendMessageW($t.h, 0x0111, [IntPtr]$kode, [IntPtr]::Zero)
    Start-Sleep -Milliseconds 250
  }
}
@{ ok = $true; winamp = ($t.h -ne [IntPtr]::Zero); kelas = $t.kelas; judul = $judul; pesan = '' } | ConvertTo-Json -Compress
`;

let winampCache = { at: 0, hasil: null };

function jalanWinamp(aksi) {
  return new Promise((resolve) => {
    if (!isWin) return resolve({ ok: false, winamp: false, judul: '', pesan: 'Kendali Winamp hanya tersedia di Windows.' });
    const b64 = Buffer.from(SKRIP_WINAMP, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', b64],
      { timeout: 15000, windowsHide: true, env: { ...process.env, NDAKSI: String(aksi || 'status') } },
      (err, stdout, stderr) => {
        if (err) return resolve({ ok: false, winamp: false, judul: '', pesan: (stderr || err.message || '').trim().slice(0, 200) });
        const baris = String(stdout || '').trim().split(/\r?\n/).filter(Boolean).pop() || '{}';
        try {
          const j = JSON.parse(baris);
          resolve({ ok: j.ok !== false, winamp: !!j.winamp, kelas: j.kelas || '', judul: j.judul || '', pesan: j.pesan || '' });
        } catch (e) {
          resolve({ ok: false, winamp: false, judul: '', pesan: 'Balasan PowerShell tidak terbaca.' });
        }
      }
    );
  });
}

async function statusWinamp(paksa) {
  if (!isWin) return { ok: false, winamp: false, judul: '', pesan: 'Kendali Winamp hanya tersedia di Windows.' };
  if (!paksa && winampCache.hasil && Date.now() - winampCache.at < 2500) return winampCache.hasil;
  const hasil = await jalanWinamp('status');
  winampCache = { at: Date.now(), hasil };
  return hasil;
}

/* ------------------------------------------------ jadwal shalat & dzikir */

const tanggalLokal = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const URUT_SHALAT = [
  ['imsak', 'Imsak'], ['subuh', 'Subuh'], ['terbit', 'Terbit'], ['dhuha', 'Dhuha'],
  ['dzuhur', 'Dzuhur'], ['ashar', 'Ashar'], ['maghrib', 'Maghrib'], ['isya', 'Isya']
];

let shalatCache = { kunci: '', at: 0, data: null };

async function cariKotaShalat(kueri) {
  const q = String(kueri || '').trim();
  if (!q) return [];
  const res = await net.fetch(`https://api.myquran.com/v3/sholat/kabkota/cari/${encodeURIComponent(q)}`, {
    headers: { 'User-Agent': UA_CHROME, Accept: 'application/json' }
  });
  if (!res.ok) throw new Error('MyQuran menjawab HTTP ' + res.status);
  const j = await res.json();
  return ((j && j.data) || [])
    .map((x) => ({ id: String(x.id), nama: String(x.lokasi || '') }))
    .filter((x) => x.id && x.nama);
}

async function myquranJadwal(id, hari) {
  const dasar = `https://api.myquran.com/v3/sholat/jadwal/${encodeURIComponent(id)}`;
  let j = null;
  for (const alamat of [`${dasar}/${hari}`, `${dasar}/today`]) {
    const res = await net.fetch(alamat, { headers: { 'User-Agent': UA_CHROME, Accept: 'application/json' } });
    if (!res.ok) continue;
    const badan = await res.json();
    const blok = badan && badan.data && badan.data.jadwal;
    if (!blok) continue;
    const isi = blok[hari] || blok[Object.keys(blok)[0]];
    if (!isi) continue;
    j = { isi, lokasi: badan.data.kabko || '', daerah: badan.data.prov || '' };
    break;
  }
  if (!j) throw new Error('MyQuran tidak mengirim jadwal untuk wilayah ini');
  const jadwal = URUT_SHALAT
    .map(([kunci, nama]) => ({ kunci, nama, waktu: String(j.isi[kunci] || '').slice(0, 5) }))
    .filter((x) => /^\d{2}:\d{2}$/.test(x.waktu));
  if (!jadwal.length) throw new Error('Jadwal dari MyQuran kosong');
  return { lokasi: j.lokasi, daerah: j.daerah, tanggal: String(j.isi.tanggal || ''), jadwal };
}

async function aladhanJadwal(kota) {
  const loc = await resolveCity(kota);
  const ts = Math.floor(new Date(`${tanggalLokal()}T00:00:00+07:00`).getTime() / 1000);
  const res = await net.fetch(
    `https://api.aladhan.com/v1/timings/${ts}?latitude=${loc.lat}&longitude=${loc.lon}&method=20`,
    { headers: { 'User-Agent': UA_CHROME, Accept: 'application/json' } }
  );
  if (!res.ok) throw new Error('Aladhan menjawab HTTP ' + res.status);
  const j = await res.json();
  const t = (j && j.data && j.data.timings) || {};
  const peta = { imsak: 'Imsak', subuh: 'Fajr', terbit: 'Sunrise', dhuha: 'Dhuha', dzuhur: 'Dhuhr', ashar: 'Asr', maghrib: 'Maghrib', isya: 'Isha' };
  const jadwal = URUT_SHALAT
    .map(([kunci, nama]) => ({ kunci, nama, waktu: String(t[peta[kunci]] || '').slice(0, 5) }))
    .filter((x) => /^\d{2}:\d{2}$/.test(x.waktu));
  if (jadwal.length < 5) throw new Error('Jadwal dari Aladhan tidak lengkap');
  return { lokasi: loc.nama || kota, daerah: '', tanggal: (j.data && j.data.date && j.data.date.readable) || '', jadwal };
}

async function jadwalShalat(paksa) {
  const kotaDiminta = String(settings.kotaShalat || settings.kota || 'Jakarta').trim();
  const hari = tanggalLokal();
  const kunci = `${kotaDiminta}|${hari}`;
  if (!paksa && shalatCache.data && shalatCache.kunci === kunci && Date.now() - shalatCache.at < 60 * 60 * 1000) {
    return { ...shalatCache.data, cache: true };
  }
  const galat = [];
  try {
    let id = settings.shalatId;
    let nama = settings.shalatNama;
    if (!id || settings.shalatUntuk !== kotaDiminta) {
      const hasil = await cariKotaShalat(kotaDiminta);
      if (!hasil.length) throw new Error(`wilayah "${kotaDiminta}" tidak ada di daftar Kemenag`);
      // pilih yang paling mirip: "KOTA X" diutamakan bila kueri menyebut kota
      const cocok = hasil.find((x) => x.nama.toLowerCase().includes(kotaDiminta.toLowerCase())) || hasil[0];
      id = cocok.id; nama = cocok.nama;
      settings.shalatId = id;
      settings.shalatNama = nama;
      settings.shalatUntuk = kotaDiminta;
      saveSettings();
      if (settings.shalatNama) send('state:settings', settings);
    }
    const r = await myquranJadwal(id, hari);
    const data = { ok: true, sumber: 'Kemenag RI via MyQuran', kota: r.lokasi || nama || kotaDiminta, daerah: r.daerah, tanggal: r.tanggal, jadwal: r.jadwal };
    shalatCache = { kunci, at: Date.now(), data };
    return data;
  } catch (e) { galat.push(e.message); }
  try {
    const r = await aladhanJadwal(kotaDiminta);
    const data = { ok: true, sumber: 'Aladhan (metode Kemenag) — cadangan', kota: r.lokasi, daerah: '', tanggal: r.tanggal, jadwal: r.jadwal };
    shalatCache = { kunci, at: Date.now(), data };
    return data;
  } catch (e) { galat.push(e.message); }
  return { ok: false, pesan: 'Jadwal shalat gagal diambil — ' + galat.join('; '), jadwal: [], kota: kotaDiminta };
}

function daftarDzikir() {
  const j = bacaJSONBerkas(path.join(__dirname, 'assets', 'dzikir.json'), { daftar: [] });
  return Array.isArray(j.daftar) ? j.daftar : [];
}

ipcMain.handle('shalat:jadwal', (e, paksa) => jadwalShalat(!!paksa));

ipcMain.handle('shalat:cari', async (e, q) => {
  try { return { ok: true, hasil: await cariKotaShalat(q) }; }
  catch (err) { return { ok: false, hasil: [], pesan: err.message }; }
});

ipcMain.handle('shalat:pilih', (e, data) => {
  const id = String((data && data.id) || '');
  const nama = String((data && data.nama) || '');
  if (!id) return { ok: false, pesan: 'Wilayah tidak valid.' };
  settings.shalatId = id;
  settings.shalatNama = nama;
  settings.kotaShalat = nama;
  settings.shalatUntuk = nama;
  saveSettings();
  shalatCache = { kunci: '', at: 0, data: null };
  send('state:settings', settings);
  return { ok: true };
});

ipcMain.handle('dzikir:daftar', () => daftarDzikir());

ipcMain.handle('radio:stasiun', () => ({ ok: true, stasiun: stasiunBawaan() }));
ipcMain.handle('radio:cari', async (e, q) => {
  try { return await cariRadio(q); } catch (err) { return { ok: false, pesan: err.message, hasil: [] }; }
});

ipcMain.handle('musik:pilih', async () => {
  const r = await dialog.showOpenDialog(win, {
    title: 'Pilih berkas musik',
    buttonLabel: 'Tambahkan ke daftar',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Berkas audio', extensions: ['mp3', 'm4a', 'aac', 'flac', 'wav', 'ogg', 'opus', 'webm'] }]
  });
  if (r.canceled) return [];
  return r.filePaths.map((p) => ({
    nama: path.basename(p, path.extname(p)),
    url: pathToFileURL(p).href,
    ext: path.extname(p).slice(1).toLowerCase()
  }));
});

ipcMain.handle('winamp:status', (e, paksa) => statusWinamp(!!paksa));

ipcMain.handle('winamp:kontrol', async (e, aksi) => {
  const izin = ['putar', 'jeda', 'stop', 'berikut', 'sebelum', 'buka'];
  if (!izin.includes(aksi)) return { ok: false, winamp: false, pesan: 'Perintah tidak dikenal.' };
  const hasil = await jalanWinamp(aksi);
  winampCache = { at: Date.now(), hasil };
  return hasil;
});

/* --------------------------------------------------------------------- app */

// format tanggal/jam di input mengikuti Indonesia (dd/mm/yyyy, 24 jam) — harus sebelum app siap
app.commandLine.appendSwitch('lang', 'id');
app.userAgentFallback = UA_CHROME;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => { terakhirDekat = Date.now(); tampilkanDock(); });

  app.whenReady().then(() => {
    app.setAppUserModelId('id.azzam.nusadock');
    createWindow();
    buildTray();
    mulaiPemantauKursor();
    startStats();
    if (settings.autostart) setAutostart(true);
    nativeTheme.on('updated', () => {
      send('state:settings', settings);
      send('tema:ubah', temaEfektif());
    });

    const hotkey = (() => {
      for (const k of ['Control+Alt+D', 'Control+Alt+Shift+D', 'Control+Alt+N']) {
        try { if (globalShortcut.register(k, toggleDock)) return k; } catch {}
      }
      return null;
    })();
    console.log('HOTKEY', hotkey || 'gagal didaftarkan');

    if (process.env.DOCK_SHOT) {
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(process.env.DOCK_SHOT, img.toPNG());
          console.log('SHOT_OK', process.env.DOCK_SHOT, img.getSize());
        } catch (e) { console.error('SHOT_FAIL', e.message); }
        quitting = true; app.quit();
      }, Number(process.env.DOCK_SHOT_DELAY || 6000));
    }
  });

  app.on('window-all-closed', (e) => { e.preventDefault?.(); });
  app.on('before-quit', () => {
    quitting = true;
    if (taskbarDisembunyikan && isWin) {
      // jangan tinggalkan pengguna tanpa taskbar
      settings.taskbarSembunyiTotal = false;
      psHideTaskbar(false);
    }
  });
  app.on('will-quit', () => { globalShortcut.unregisterAll(); });
}
