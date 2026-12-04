/* Bicara ke NusaDock lewat CDP untuk menguji daftar aplikasi di dock.
   Pakai: node tools/cek-aplikasi.mjs <port> <aksi>
   aksi: baca | tambah | hapus-semua | kosongkan | panel
   Keluaran satu baris JSON: {"pin":n,...} */
import fs from 'node:fs';

const port = process.argv[2] || '9224';
const aksi = process.argv[3] || 'baca';
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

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

for (let i = 0; i < 60; i++) {
  if (await ev('!!window.__siap')) break;
  await tidur(400);
}
if (!(await ev('!!window.__siap'))) { console.log(JSON.stringify({ galat: 'renderer belum siap' })); process.exit(1); }

let hasil = {};
if (aksi === 'baca') {
  hasil = await ev(`window.dock.pintasan().then(a => ({ pin: a.length, nama: a.map(x => x.name) }))`);
} else if (aksi === 'tambah') {
  hasil = await ev(`(async () => {
    const semua = await window.dock.semuaAplikasi();
    const a = semua[0];
    if (!a) return { galat: 'tidak ada aplikasi' };
    await window.dock.tambahPintasan({ name: a.name, path: a.path });
    const pin = await window.dock.pintasan();
    return { pin: pin.length, nama: pin.map(x => x.name), ditambah: a.name };
  })()`);
} else if (aksi === 'hapus-semua') {
  hasil = await ev(`(async () => {
    const awal = await window.dock.pintasan();
    for (const a of awal) await window.dock.hapusPintasan(a.path);
    const akhir = await window.dock.pintasan();
    return { awal: awal.length, pin: akhir.length };
  })()`);
} else if (aksi === 'kosongkan') {
  hasil = await ev(`(async () => {
    await window.dock.kosongkanPintasan();
    const akhir = await window.dock.pintasan();
    return { pin: akhir.length };
  })()`);
} else if (aksi === 'panel') {
  // buka Pengaturan lalu pastikan tombol "Kosongkan" muncul saat ada aplikasi
  hasil = await ev(`(async () => {
    const p = document.getElementById('panel');
    if (p && p.hidden) document.getElementById('btn-setelan').click();
    await new Promise(r => setTimeout(r, 600));
    const b = document.getElementById('kosong-app');
    return { tombolKosongkan: !!b, teks: b ? b.textContent.trim() : '' };
  })()`);
}
console.log(JSON.stringify(hasil));
ws.close();
