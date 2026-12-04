const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('dock', {
  state: () => ipcRenderer.invoke('state:get'),
  resize: (w, h) => ipcRenderer.send('dock:resize', { w, h }),
  simpanSetelan: (patch) => ipcRenderer.invoke('settings:set', patch),
  simpanData: (bagian, isi) => ipcRenderer.invoke('data:simpan', bagian, isi),

  pintasan: () => ipcRenderer.invoke('apps:pintasan'),
  semuaAplikasi: () => ipcRenderer.invoke('apps:semua'),
  bukaAplikasi: (p) => ipcRenderer.invoke('apps:buka', p),
  tambahPintasan: (a) => ipcRenderer.invoke('apps:tambah', a),
  hapusPintasan: (p) => ipcRenderer.invoke('apps:hapus', p),
  kosongkanPintasan: () => ipcRenderer.invoke('apps:kosongkan'),
  pilihAplikasi: () => ipcRenderer.invoke('apps:pilih'),

  bukaFolder: (j) => ipcRenderer.invoke('folder:buka', j),
  cuaca: () => ipcRenderer.invoke('cuaca:get'),
  radioStasiun: () => ipcRenderer.invoke('radio:stasiun'),
  radioCari: (q) => ipcRenderer.invoke('radio:cari', q),
  pilihMusik: () => ipcRenderer.invoke('musik:pilih'),
  shalatJadwal: (paksa) => ipcRenderer.invoke('shalat:jadwal', paksa),
  shalatCariKota: (q) => ipcRenderer.invoke('shalat:cari', q),
  shalatPilihKota: (d) => ipcRenderer.invoke('shalat:pilih', d),
  dzikir: () => ipcRenderer.invoke('dzikir:daftar'),
  quranSurat: () => ipcRenderer.invoke('quran:surat'),
  quranAyat: (n) => ipcRenderer.invoke('quran:ayat', n),
  winampStatus: (paksa) => ipcRenderer.invoke('winamp:status', paksa),
  winampKontrol: (aksi) => ipcRenderer.invoke('winamp:kontrol', aksi),
  taskbarAutoHide: (on) => ipcRenderer.invoke('taskbar:autohide', on),
  taskbarSembunyiTotal: (on) => ipcRenderer.invoke('taskbar:sembunyi-total', on),
  notif: (judul, isi) => ipcRenderer.invoke('notif:kirim', judul, isi),
  menuDock: () => ipcRenderer.invoke('menu:dock'),

  sembunyikan: () => ipcRenderer.invoke('jendela:sembunyi'),
  tampilkan: () => ipcRenderer.invoke('jendela:tampil'),
  muatUlang: () => ipcRenderer.invoke('jendela:muatulang'),
  keluar: () => ipcRenderer.invoke('app:keluar'),
  info: () => ipcRenderer.invoke('app:info'),

  fabBuka: () => ipcRenderer.invoke('fab:buka'),
  fabTutup: () => ipcRenderer.invoke('fab:tutup'),
  fabGeser: (dx, dy) => ipcRenderer.send('fab:geser', { dx, dy }),
  fabSimpan: () => ipcRenderer.send('fab:simpan'),

  pada: (kanal, cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on(kanal, handler);
    return () => ipcRenderer.removeListener(kanal, handler);
  }
});
