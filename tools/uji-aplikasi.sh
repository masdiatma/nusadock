#!/usr/bin/env bash
# Uji regresi daftar aplikasi dock (NusaDock 0.9.0)
# Kasus: aplikasi yang sudah dilepas TIDAK boleh muncul lagi setelah app dibuka ulang.
# Pakai: bash tools/uji-aplikasi.sh [port]
set -u
DIR=$(cd "$(dirname "$0")/.." && pwd)
CFG="$HOME/.config/NusaDock"
PORT=${1:-9224}
DISP=:78
CAD=$(mktemp -d "/tmp/uji-app-XXXXXX")
LULUS=0; GAGAL=0

APP_PID=""; XVFB_PID=""
bersih() {
  if [ -n "$APP_PID" ]; then kill "$APP_PID" 2>/dev/null; wait "$APP_PID" 2>/dev/null; APP_PID=""; fi
  if [ -n "$XVFB_PID" ]; then kill "$XVFB_PID" 2>/dev/null; wait "$XVFB_PID" 2>/dev/null; XVFB_PID=""; fi
}
trap 'bersih; echo; echo "berkas uji: $CAD"' EXIT

cek() { # nama harap dapat
  if [ "$2" = "$3" ]; then LULUS=$((LULUS+1)); echo "OK    $1 — $3";
  else GAGAL=$((GAGAL+1)); echo "GAGAL $1 — harap $2, dapat $3"; fi
}

# --- cadangkan setelan asli -------------------------------------------------
mkdir -p "$CAD/asli"
[ -f "$CFG/settings.json" ] && cp "$CFG/settings.json" "$CAD/asli/settings.json"
[ -f "$CFG/icons.json" ] && cp "$CFG/icons.json" "$CAD/asli/icons.json"

pulihkan() {
  if [ -f "$CAD/asli/settings.json" ]; then cp "$CAD/asli/settings.json" "$CFG/settings.json";
  else rm -f "$CFG/settings.json"; fi
}

# --- Xvfb layar uji ---------------------------------------------------------
Xvfb "$DISP" -screen 0 1600x900x24 >"$CAD/xvfb.log" 2>&1 &
XVFB_PID=$!
sleep 1.5

mulai() {
  DISPLAY=$DISP "$DIR/node_modules/.bin/electron" "$DIR" --no-sandbox --disable-gpu \
    --remote-debugging-port="$PORT" >>"$CAD/nd.log" 2>&1 &
  APP_PID=$!
  for _ in $(seq 1 60); do
    curl -sf "http://127.0.0.1:$PORT/json" >/dev/null 2>&1 && return 0
    sleep 0.5
  done
  return 1
}
hentikan() {
  [ -n "$APP_PID" ] || return 0
  kill "$APP_PID" 2>/dev/null; wait "$APP_PID" 2>/dev/null; APP_PID=""
  sleep 0.6
}
aksi() { node "$DIR/tools/cek-aplikasi.mjs" "$PORT" "$1" 2>>"$CAD/cek.err"; }
angka() { python3 -c "import json,sys;d=json.load(sys.stdin);print(d.get('$1','?'))"; }
setelan_aplikasi() { python3 -c "
import json
try:
  d=json.load(open('$CFG/settings.json'))
  a=d.get('aplikasi')
  print(len(a) if isinstance(a,list) else 'bukan-array')
except Exception as e:
  print('galat')"; }

# --- Kasus 1: pengguna sudah mengosongkan (versiSkema 5, aplikasi []) -------
echo "== Kasus 1: daftar kosong dari versi lama (penyebab keluhan) =="
cat > "$CFG/settings.json" <<'JSON'
{ "mode": "tombol", "tema": "gelap", "versiSkema": 5, "aplikasi": [], "autoSembunyi": false }
JSON
mulai || { echo "GAGAL aplikasi tidak mau jalan (lihat $CAD/nd.log)"; exit 1; }
cek "ikon di dock saat daftar kosong" "0" "$(aksi baca | angka pin)"
cek "settings.json tetap [] setelah start" "0" "$(setelan_aplikasi)"

# --- Kasus 2: tambah lalu lepas semua, lalu buka ulang --------------------
echo "== Kasus 2: tambah 1 lalu lepas semua, buka ulang =="
cek "tambah satu aplikasi" "1" "$(aksi tambah | angka pin)"
cek "lepas semua aplikasi" "0" "$(aksi hapus-semua | angka pin)"
cek "settings.json [] setelah dilepas" "0" "$(setelan_aplikasi)"
hentikan
mulai || { echo "GAGAL start ulang"; exit 1; }
cek "tetap kosong setelah dibuka ulang" "0" "$(aksi baca | angka pin)"
cek "settings.json masih [] setelah buka ulang" "0" "$(setelan_aplikasi)"

# --- Kasus 3: tombol Kosongkan di panel pengaturan ------------------------
echo "== Kasus 3: tombol Kosongkan =="
aksi tambah >/dev/null
PANEL=$(aksi panel)
cek "tombol Kosongkan muncul saat ada aplikasi" "True" "$(echo "$PANEL" | python3 -c "import json,sys;print(json.load(sys.stdin).get('tombolKosongkan'))")"
cek "kosongkan lewat IPC" "0" "$(aksi kosongkan | angka pin)"
hentikan

# --- Kasus 4: data lama berisi 5 pilihan otomatis -------------------------
echo "== Kasus 4: sisa 5 pilihan otomatis versi 0.8.x dibersihkan sekali =="
cp "$DIR/tools/fixtures/setelan-0.8-autopilih.json" "$CFG/settings.json"
mulai || { echo "GAGAL start (kasus 4)"; exit 1; }
cek "pilihan otomatis lama tidak ditampilkan" "0" "$(aksi baca | angka pin)"
cek "settings.json dikosongkan" "0" "$(setelan_aplikasi)"
hentikan

# --- Kasus 5: daftar pilihan pengguna dipertahankan -----------------------
echo "== Kasus 5: daftar pilihan pengguna tidak diusik =="
cat > "$CFG/settings.json" <<'JSON'
{ "mode": "tombol", "tema": "gelap", "versiSkema": 5,
  "aplikasi": [{ "name": "Pilihan Saya", "path": "/usr/share/applications/htop.desktop" }],
  "autoSembunyi": false }
JSON
mulai || { echo "GAGAL start (kasus 5)"; exit 1; }
cek "aplikasi pilihan pengguna tetap tampil" "1" "$(aksi baca | angka pin)"
cek "settings.json tidak dikosongkan" "1" "$(setelan_aplikasi)"
hentikan

# --- Kasus 6: pemasangan baru tanpa settings.json -------------------------
echo "== Kasus 6: pemasangan baru =="
rm -f "$CFG/settings.json"
mulai || { echo "GAGAL start (kasus 6)"; exit 1; }
cek "pemasangan baru mulai tanpa ikon aplikasi" "0" "$(aksi baca | angka pin)"
hentikan

pulihkan
echo
echo "hasil: $LULUS lulus, $GAGAL gagal"
[ "$GAGAL" -eq 0 ] || exit 1
