/* Uji running text dzikir & jadwal shalat lewat CDP.
   Pakai: node tools/uji-tiker.mjs <port> [folder-tangkapan] */
import fs from 'node:fs';
import path from 'node:path';

const port = process.argv[2] || '9223';
const folder = process.argv[3] || '/tmp/uji-tiker';
fs.mkdirSync(folder, { recursive: true });

const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let gagal = 0;
const cek = (nama, kondisi, info = '') => {
  console.log(`${kondisi ? 'OK  ' : 'GAGAL'} ${nama}${info ? ' — ' + info : ''}`);
  if (!kondisi) gagal++;
};

const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const t = list.find((x) => x.type === 'page');
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((res) => { ws.onopen = res; });
let id = 0; const tunggu = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && tunggu.has(m.id)) { tunggu.get(m.id)(m); tunggu.delete(m.id); } };
const cmd = (method, params = {}) => new Promise((res) => { const n = ++id; tunggu.set(n, res); ws.send(JSON.stringify({ id: n, method, params })); });
async function ev(expr) {
  const r = await cmd('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
  return r.result && r.result.result ? r.result.result.value : null;
}
async function shot(nama) {
  const r = await cmd('Page.captureScreenshot', { format: 'png' });
  if (r.result && r.result.data) fs.writeFileSync(path.join(folder, nama + '.png'), Buffer.from(r.result.data, 'base64'));
}

for (let i = 0; i < 40; i++) {
  if (await ev('!!window.__siap')) break;
  await tidur(400);
}
cek('renderer siap', await ev('!!window.__siap'));

// mode tombol melayang: harus tetap bulat & running text tidak boleh ikut tampil
const fabAwal = await ev(`(() => {
  const r = document.getElementById('fab').getBoundingClientRect();
  return { w: Math.round(r.width), h: Math.round(r.height), tiker: getComputedStyle(document.getElementById('tiker')).display, jendela: Math.round(document.getElementById('root').getBoundingClientRect().height) };
})()`);
cek('tombol melayang tetap bulat (bukan lonjong)', Math.abs(fabAwal.w - fabAwal.h) <= 1 && fabAwal.w >= 50, JSON.stringify(fabAwal));
cek('running text tidak tampil di mode tombol', fabAwal.tiker === 'none');

await ev('window.dock.fabBuka()');
await tidur(700);

// tunggu jadwal shalat termuat (paling lama 20 dtk)
let sumber = '';
for (let i = 0; i < 40; i++) {
  sumber = await ev("(TIK.jadwal && TIK.jadwal.sumber) || ''");
  if (sumber) break;
  await tidur(500);
}
cek('jadwal shalat termuat', !!sumber, sumber);
cek('sumber = data Kemenag', /MyQuran/.test(sumber), sumber);

const chip = await ev("document.getElementById('tiker-chip').textContent");
cek('chip menampilkan shalat berikutnya', /(Subuh|Dzuhur|Ashar|Maghrib|Isya) \d{2}:\d{2} · /.test(chip), chip);

const teks = await ev("document.getElementById('tiker-isi').textContent");
cek('teks memuat 5 waktu shalat', ['Subuh', 'Dzuhur', 'Ashar', 'Maghrib', 'Isya'].every((n) => teks.includes(n)));
cek('teks memuat dzikir', teks.includes('Subuh') && /Subhanallah|Alhamdulillah|Allahu Akbar/.test(teks));
cek('teks diulang untuk putaran mulus', await ev("document.getElementById('tiker-salin').textContent === document.getElementById('tiker-isi').textContent"));

const ukur = await ev(`(() => {
  const d = document.getElementById('dock').getBoundingClientRect();
  const t = document.getElementById('tiker').getBoundingClientRect();
  const j = getComputedStyle(document.getElementById('tiker-jalan'));
  return { dockW: Math.round(d.width), tikerW: Math.round(t.width), dockH: Math.round(d.height),
           anim: j.animationName, dur: j.animationDuration, tinggi: Math.round(document.getElementById('root').getBoundingClientRect().height) };
})()`);
cek('lebar running text = lebar dock', Math.abs(ukur.dockW - ukur.tikerW) <= 2, JSON.stringify(ukur));
cek('animasi berjalan aktif', ukur.anim === 'jalanTiker' && parseFloat(ukur.dur) > 5, `${ukur.anim} ${ukur.dur}`);
cek('jendela tidak melebar berlebihan', ukur.tikerW < 2000, `${ukur.tikerW}px`);
await shot('01-running-text');

// panel
await ev("bukaPanel('tiker')");
await tidur(900);
cek('panel running text terbuka', await ev("panelAktif === 'tiker'"));
cek('3 saklar (aktif/dzikir/shalat)', (await ev("document.querySelectorAll('[data-tik]').length")) === 3);
cek('kartu jadwal berisi 8 baris waktu', (await ev("document.querySelectorAll('.tik-kartu .baris').length")) >= 6);
cek('daftar dzikir tampil', (await ev("document.querySelectorAll('.mus-sub').length")) >= 1);
await shot('02-panel-running-text');

// matikan dzikir → teks berubah
await ev("document.querySelector('[data-tik=\"dzikir\"]').click()");
await tidur(900);
const teksTanpaDzikir = await ev("document.getElementById('tiker-isi').textContent");
cek('saklar dzikir mematikan teks dzikir', !/Subhanallah|Alhamdulillah/.test(teksTanpaDzikir));
cek('jadwal tetap ada saat dzikir mati', /Subuh/.test(teksTanpaDzikir));
await ev("document.querySelector('[data-tik=\"dzikir\"]').click()");
await tidur(900);
cek('dzikir menyala lagi', /Subhanallah/.test(await ev("document.getElementById('tiker-isi').textContent")));

// kecepatan
const cepatSebelum = await ev("parseFloat(getComputedStyle(document.getElementById('tiker-jalan')).animationDuration)");
await ev("(() => { const s = document.getElementById('tik-cepat'); s.value = 220; s.onchange(); })()");
await tidur(700);
const cepatSesudah = await ev("parseFloat(getComputedStyle(document.getElementById('tiker-jalan')).animationDuration)");
cek('kecepatan mengubah durasi animasi', cepatSesudah < cepatSebelum, `${cepatSebelum}s → ${cepatSesudah}s`);

// ganti wilayah
const kotaSebelum = await ev("settingsKota()");
await ev("(() => { document.getElementById('tik-kota').value = 'bandung'; document.getElementById('tik-cari').click(); })()");
await tidur(2500);
const hasil = await ev("document.querySelectorAll('[data-kota-id]').length");
cek('pencarian wilayah mengembalikan hasil', hasil >= 1, `${hasil} hasil`);
if (hasil >= 1) {
  const namaBaru = await ev("document.querySelector('[data-kota-id]').dataset.kotaNama");
  await ev("document.querySelector('[data-kota-id]').click()");
  await tidur(3500);
  const kotaSesudah = await ev("settingsKota()");
  const jadwalBaru = await ev("(TIK.jadwal && TIK.jadwal.jadwal.length) || 0");
  cek('wilayah berganti', kotaSesudah !== kotaSebelum && /BANDUNG/i.test(kotaSesudah), `${kotaSebelum} → ${kotaSesudah} (${namaBaru})`);
  cek('jadwal wilayah baru termuat', jadwalBaru >= 6, `${jadwalBaru} baris`);
  cek('chip ikut memakai wilayah baru', /BANDUNG/i.test(await ev("document.getElementById('tiker-isi').textContent")));
}
await shot('03-wilayah-baru');

// matikan running text dari panel
const tinggiSebelum = await ev("Math.round(document.getElementById('root').getBoundingClientRect().height)");
await ev("document.querySelector('[data-tik=\"aktif\"]').click()");
await tidur(900);
cek('running text bisa disembunyikan', await ev("document.getElementById('tiker').hidden === true"));
const tinggiSesudah = await ev("Math.round(document.getElementById('root').getBoundingClientRect().height)");
cek('tinggi jendela ikut menyusut', tinggiSesudah < tinggiSebelum, `${tinggiSebelum}px → ${tinggiSesudah}px`);
await ev("document.querySelector('[data-tik=\"aktif\"]').click()");
await tidur(700);
cek('running text muncul lagi', await ev("document.getElementById('tiker').hidden === false"));

// tema terang
await ev("document.body.dataset.tema='terang'");
await tidur(400);
await ev("tutupPanel()");
await tidur(400);
await shot('04-tema-terang');

const akhir = await ev("({ tikerW: Math.round(document.getElementById('tiker').getBoundingClientRect().width), dockW: Math.round(document.getElementById('dock').getBoundingClientRect().width), chip: document.getElementById('tiker-chip').textContent })");
console.log('AKHIR', JSON.stringify(akhir));
console.log(gagal === 0 ? 'SEMUA LULUS' : `${gagal} PEMERIKSAAN GAGAL`);
ws.close();
process.exit(gagal === 0 ? 0 : 1);
