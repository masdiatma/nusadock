/* Diagnosa cepat widget musik lewat CDP: node tools/cek-widget.mjs <port> */
const port = process.argv[2] || '9223';
const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const t = list.find((x) => x.type === 'page');
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => { ws.onopen = r; });
let id = 0; const tunggu = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (tunggu.has(m.id)) { tunggu.get(m.id)(m); tunggu.delete(m.id); } };
const ev = (expr) => new Promise((res) => {
  const n = ++id; tunggu.set(n, (m) => res(m.result && m.result.result ? m.result.result.value : null));
  ws.send(JSON.stringify({ id: n, method: 'Runtime.evaluate', params: { expression: expr, awaitPromise: true, returnByValue: true } }));
});
console.log(await ev(`JSON.stringify({
  rootKelas: document.getElementById('root').className,
  judul: document.getElementById('musik-judul').textContent,
  ket: document.getElementById('musik-ket').textContent,
  teksDisplay: getComputedStyle(document.querySelector('.widget-musik .w-teks')).display,
  widgetW: Math.round(document.getElementById('w-musik').getBoundingClientRect().width),
  widgetH: Math.round(document.getElementById('w-musik').getBoundingClientRect().height),
  b: document.getElementById('btn-musik-jeda').textContent,
  layar: JSON.stringify(LAYAR),
  dockW: Math.round(document.getElementById('dock').getBoundingClientRect().width)
}, null, 1)`));
ws.close();
