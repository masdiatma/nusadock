/* Uji panel Musik NusaDock lewat CDP (tanpa pustaka tambahan).
   Pakai: node tools/uji-musik.mjs <port> [folder-tangkapan] */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const port = process.argv[2] || '9223';
const folder = process.argv[3] || '/tmp/uji-musik';
fs.mkdirSync(folder, { recursive: true });

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let gagal = 0;
const cek = (nama, kondisi, info = '') => {
  console.log(`${kondisi ? 'OK  ' : 'GAGAL'} ${nama}${info ? ' — ' + info : ''}`);
  if (!kondisi) gagal++;
};

async function target() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json`);
      const list = await r.json();
      const p = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (p) return p;
    } catch { /* belum siap */ }
    await tidur(500);
  }
  throw new Error('target CDP tidak ditemukan');
}

const t = await target();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws gagal')); });
let id = 0;
const tunggu = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && tunggu.has(m.id)) { tunggu.get(m.id)(m); tunggu.delete(m.id); }
};
function cmd(method, params = {}) {
  const n = ++id;
  ws.send(JSON.stringify({ id: n, method, params }));
  return new Promise((res) => tunggu.set(n, res));
}
async function ev(expr) {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400));
  return r.result && r.result.result ? r.result.result.value : null;
}
async function shot(nama) {
  const r = await cmd('Page.captureScreenshot', { format: 'png' });
  if (!r.result || !r.result.data) return;
  fs.writeFileSync(path.join(folder, nama + '.png'), Buffer.from(r.result.data, 'base64'));
}

// tunggu renderer siap
for (let i = 0; i < 40; i++) {
  if (await ev('!!window.__siap')) break;
  await tidur(400);
}
cek('renderer siap', await ev('!!window.__siap'));

cek('widget musik ada di dock', await ev("!!document.getElementById('w-musik')"));
cek('widget musik tampil', await ev("getComputedStyle(document.getElementById('w-musik')).display !== 'none'"));
cek('elemen audio ada, tanpa autoplay', await ev("!!document.getElementById('pemutar') && document.getElementById('pemutar').paused"));

// buka dock dari mode tombol melayang (seperti klik tombol di layar)
await ev('window.dock.fabBuka()');
await tidur(600);
cek('dock terbuka dari tombol melayang', await ev("document.body.dataset.tampil === 'dock'"));

// buka panel
await ev("bukaPanel('musik')");
await tidur(700);
cek('panel musik terbuka', await ev("panelAktif === 'musik'"));
cek('4 tab tersedia', await ev("document.querySelectorAll('[data-mus-tab]').length === 4"));
const nStasiun = await ev("document.querySelectorAll('.mus-stasiun').length");
cek('stasiun bawaan termuat', nStasiun >= 8, `${nStasiun} stasiun`);
const nama1 = await ev("((document.querySelector('.mus-stasiun .nama')||{}).textContent||'')");
cek('stasiun pertama punya nama', nama1.trim().length > 3, nama1.slice(0, 40));
await shot('01-panel-sunnah');

// berkas musik lokal
const mp3 = '/tmp/uji-musik/contoh.mp3';
await ev(`window.__ujiBerkas = 'file://${mp3}'`);
await ev(`musikPutar({ nama:'Uji Berkas', url:'file://${mp3}', jenis:'berkas' }, [{ nama:'Uji Berkas', url:'file://${mp3}', jenis:'berkas' }], 0)`);
await tidur(2500);
const stBerkas = await ev("({ t: pemutar.currentTime, paused: pemutar.paused, rs: pemutar.readyState, err: pemutar.error ? pemutar.error.code : 0, dur: pemutar.duration })");
cek('berkas lokal berjalan', stBerkas && stBerkas.t > 0.4 && !stBerkas.paused, JSON.stringify(stBerkas));
cek('judul di widget ikut berubah', (await ev("document.getElementById('musik-judul').textContent")) === 'Uji Berkas');
cek('tombol widget jadi ⏸', (await ev("document.getElementById('btn-musik-jeda').textContent")) === '⏸');
await shot('02-berkas-berjalan');

// jeda
await ev('musikJedaPutar()');
await tidur(400);
cek('jeda bekerja', await ev('pemutar.paused'));

// radio internet
await ev(`musikPutar({ nama:'Radio Rodja 756 AM', kota:'Bogor', url:'https://radioislamindonesia.com/rodja.mp3', jenis:'radio' }, [], -1)`);
await tidur(6000);
const stRadio = await ev("({ rs: pemutar.readyState, paused: pemutar.paused, err: pemutar.error ? pemutar.error.code : 0, net: pemutar.networkState })");
cek('stream radio tersambung', stRadio && stRadio.rs >= 2 && stRadio.err === 0, JSON.stringify(stRadio));
cek('tanda LIVE muncul', await ev("getComputedStyle(document.getElementById('mus-live')).display !== 'none'"));
cek('nama stasiun tampil di widget dock', (await ev("document.getElementById('musik-judul').textContent")) === 'Radio Rodja 756 AM');
cek('teks widget tidak disembunyikan', await ev("getComputedStyle(document.querySelector('.widget-musik .w-teks')).display !== 'none'"));
const ukurPanel = await ev("({ p: panel.getBoundingClientRect().height, isi: document.querySelector('.mus-isi').scrollHeight, tampil: document.querySelector('.mus-isi').clientHeight })");
cek('panel tidak melebihi 520 px', ukurPanel.p <= 522, JSON.stringify(ukurPanel));
await shot('03-radio-berjalan');

// pencarian radio garden lewat main process
const cari = await ev("window.dock.radioCari('rodja')");
cek('pencarian Radio Garden jalan', !!(cari && cari.ok && cari.hasil.length), cari ? `${(cari.hasil || []).length} hasil` : 'null');

// tab berkas & winamp
await ev(`(() => { const r = radioData(); r.playlist = [{ nama:'Uji Berkas', url:'file://${mp3}', jenis:'berkas' }]; MUS.tab='berkas'; renderMusik(); })()`);
await tidur(600);
cek('tab berkas menampilkan 1 berkas', (await ev("document.querySelectorAll('.mus-stasiun').length")) === 1);
await shot('04-tab-berkas');
await ev("MUS.tab='winamp'; renderMusik()");
await tidur(1400);
cek('tab winamp memberi pesan jelas', (await ev("document.getElementById('mus-winamp').innerText")).includes('Winamp'));
await shot('05-tab-winamp');

// tema terang
await ev("document.body.dataset.tema='terang'");
await tidur(300);
await ev("MUS.tab='sunnah'; renderMusik()");
await tidur(400);
await shot('06-tema-terang');

const ukuran = await ev("({ w: innerWidth, h: innerHeight, dock: document.getElementById('dock').getBoundingClientRect().width })");
console.log('UKURAN', JSON.stringify(ukuran));
console.log(gagal === 0 ? 'SEMUA LULUS' : `${gagal} PEMERIKSAAN GAGAL`);
ws.close();
process.exit(gagal === 0 ? 0 : 1);
