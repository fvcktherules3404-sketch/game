// spray.js v3 (tipe semprot + ukuran ikut kecepatan + undo instan) | v2 - editor grafiti gaya ibisPaint, melukis LANGSUNG di tembok 3D: jari di layar = sinar ke tembok.
// Dipakai outdoor.js. Tidak bergantung THREE. Bagian murni (geometri sinar, goresan, kotak) diuji di Node.
// Skala piksel tembok = skala server: PPM piksel per meter (24 m = 4096 px).
// Goresan disimpan sebagai titik; tampilan layar, undo, dan PNG yang dikirim ke server dibuat dari titik yang sama.
// Alat: Pilox (semprot lembut, menetes bila ditahan), Kuas, Pena, Penghapus. Ada pemilih warna (palet, roda, kode hex),
// ukuran, opasitas, dan STABILIZER (penghalus goresan seperti ibisPaint).
import { splitBox } from './wall.js?v=3';
export const PPM = 4096 / 24;
const MAXPX = 80 * PPM / 100;   // semua ukuran maksimal 80 cm
export const TOOLS = {
  pilox: { name: 'Pilox', kind: 'spray', min: 4, max: 200, def: 40 },
  kuas: { name: 'Kuas', kind: 'path', min: 3, max: MAXPX, def: 54 },
  pena: { name: 'Pena', kind: 'path', min: 2, max: MAXPX, def: 42 },
  hapus: { name: 'Penghapus', kind: 'erase', min: 6, max: MAXPX, def: 102 }
};
// KATALOG CAP pilox (ujung kaleng). Lebar = lebar cat nyata dalam cm (dari tabel Montana, tabel cap umum, dan cap Jepang "female");
// geser slider = jarak semprot (dekat = tipis, jauh = lebar) dalam rentang cap itu. Tembok = 0,586 cm/piksel, jadi garis < 1 cm digambar ~1 cm.
// hard = kekerasan tepi (1 = tajam, 0 = tepi lembut lebar), gap = jarak stempel (x diameter), sw = penyusutan lebar saat jari kencang,
// drip = ms menahan sebelum menetes. Tanpa bintik/percikan: cat selalu padat dengan tepi halus seperti pilox asli.
export const VARS = {
  kuas: { normal: 'Normal', datar: 'Samping tipis · bawah lebar', tegak: 'Bawah tipis · samping lebar' },
  pena: { bulat: 'Spidol bulat', datar: 'Tag: samping tipis', tegak: 'Tag: bawah tipis', cepat: 'Tag: ikut kecepatan', kapur: 'Kapur', mop: 'Mop (luber & netes)' } };
const CM = PPM / 100, TIER = {
  lapis: { hard: .2, core: 1, gap: .25, sw: .35, drip: Infinity, layer: 1 }, titik: { hard: 1, core: 1, gap: .35, sw: .4, drip: Infinity, dots: 1 },
  hair: { hard: .92, core: 1, gap: .07, sw: .2, drip: 2200 }, thin: { hard: .85, core: 1, gap: .08, sw: .3, drip: 1500 }, mid: { hard: .72, core: 1, gap: .08, sw: .35, drip: 950 },
  fat: { hard: .5, core: .95, gap: .08, sw: .35, drip: 600 }, soft: { hard: .28, core: .9, gap: .08, sw: .35, drip: 600 }, smooth: { hard: .38, core: .95, gap: .07, sw: .3, drip: 700 },
  vortex: { hard: 0, core: .55, gap: .06, sw: .75, drip: 500, fd: 0, near: 1 }, fan: { hard: 0, core: .6, gap: .06, sw: .6, drip: 600, fd: 0, near: 1 }, haze: { hard: 0, core: .4, gap: .05, sw: .75, drip: 450, fd: 0, near: 1 },
  /* v62: gaya semprot baru (fx = cara stempel digambar, lihat fxStamp) */
  cipr: { hard: .55, core: 1, gap: .08, sw: .35, drip: 800, fx: 'cipr', box: 1.15 },
  pipihD: { hard: .7, core: 1, gap: .05, sw: .3, drip: 900, fx: 'flat', ang: 0, ratio: .28 }, pipihT: { hard: .7, core: 1, gap: .05, sw: .3, drip: 900, fx: 'flat', ang: Math.PI / 2, ratio: .28 },
  pipihM: { hard: .7, core: 1, gap: .05, sw: .3, drip: 900, fx: 'flat', ang: -Math.PI / 4, ratio: .28 },
  neon: { hard: .85, core: 1, gap: .07, sw: .3, drip: Infinity, fx: 'neon', box: 1.3 },
  pasir: { hard: 1, core: 1, gap: .3, sw: .4, drip: Infinity, fx: 'grain' }, sekarat: { hard: .6, core: 1, gap: .22, sw: .4, drip: 1200, fx: 'sput', box: 1.15 },
  banjir: { hard: .55, core: 1, gap: .08, sw: .35, drip: 260, dr: 1.9, dsp: 1.6 },
  marker: { hard: 1, core: 1, gap: .05, sw: .25, drip: 1800 }, kilau: { hard: 1, core: 1, gap: 1.3, sw: 0, drip: Infinity, fx: 'star' },
  pelangi: { hard: .6, core: 1, gap: .07, sw: .35, drip: 900, fx: 'rain', hs: 2.5 } };
const cap = (grp, name, lo, hi, tier, est) => { hi = Math.min(80, Math.round(hi * 30) / 10); const min = Math.max(1.6, lo * CM), max = Math.max(min + .2, hi * CM); return Object.assign({ grp, name, lo, hi, est: !!est, min, max, def: Math.round((min + (max - min) * .4) * 10) / 10 }, TIER[tier]); };
export const NOZ = {
  g_ultra: cap('Cap umum', 'Ultra Thin', .8, 1, 'hair'), g_thin: cap('Cap umum', 'Thin', 1.3, 3.8, 'thin'), g_medium: cap('Cap umum', 'Medium', 3.8, 7.6, 'mid'),
  g_fat: cap('Cap umum', 'Fat', 10, 12.7, 'fat'), g_xfat: cap('Cap umum', 'Extra Fat', 17.8, 20.3, 'fat'),
  c1: cap('Cipratan (overspray)', 'Cipratan Halus', 3, 10, 'cipr', 1), c2: cap('Cipratan (overspray)', 'Cipratan', 6, 20, 'cipr', 1), c3: cap('Cipratan (overspray)', 'Cipratan Kasar', 10, 35, 'cipr', 1),
  p1: cap('Cap pipih (kaligrafi)', 'Pipih Datar', 3, 14, 'pipihD', 1), p2: cap('Cap pipih (kaligrafi)', 'Pipih Tegak', 3, 14, 'pipihT', 1), p3: cap('Cap pipih (kaligrafi)', 'Pipih Miring', 3, 14, 'pipihM', 1),
  n1: cap('Neon (cahaya)', 'Neon Tipis', 1, 5, 'neon', 1), n2: cap('Neon (cahaya)', 'Neon', 3, 12, 'neon', 1), n3: cap('Neon (cahaya)', 'Neon Tebal', 8, 25, 'neon', 1),
  k1: cap('Tekstur', 'Pasir Halus', 3, 12, 'pasir', 1), k2: cap('Tekstur', 'Pasir Kasar', 8, 30, 'pasir', 1), k3: cap('Tekstur', 'Kaleng Sekarat', 4, 14, 'sekarat', 1), k4: cap('Tekstur', 'Sekarat Parah', 8, 25, 'sekarat', 1),
  d1: cap('Lelehan', 'Banjir', 4, 15, 'banjir', 1), d2: cap('Lelehan', 'Banjir Tebal', 10, 30, 'banjir', 1),
  x1: cap('Khusus', 'Marker Tajam', 1.5, 12, 'marker', 1), x2: cap('Khusus', 'Kilau Bintang', 4, 20, 'kilau', 1), x3: cap('Khusus', 'Pelangi', 3, 15, 'pelangi', 1), x4: cap('Khusus', 'Pelangi Tebal', 10, 30, 'pelangi', 1),
  m1: cap('Montana Level', 'L1 Ultra Skinny', .4, 1.5, 'hair'), m2: cap('Montana Level', 'L2 Fine Skinny', .6, 2.5, 'hair'), m3: cap('Montana Level', 'L3 Skinny', 1, 4, 'thin'),
  m4: cap('Montana Level', 'L4 Soft Fat', 3, 10, 'soft'), m5: cap('Montana Level', 'L5 Wide Fat', 4, 15, 'fat'), m6: cap('Montana Level', 'L6 Ultra Fat', 5, 25, 'fat'),
  j1: cap('Japan / Female caps', 'Super Skinny', .5, 2, 'hair', 1), j2: cap('Japan / Female caps', 'Skinny', 1, 4, 'thin', 1), j3: cap('Japan / Female caps', 'Smooth Fat', 3, 10, 'smooth', 1),
  j4: cap('Japan / Female caps', 'Fat', 4, 12, 'fat', 1), j5: cap('Japan / Female caps', 'Slow Line Smooth Fat', 2, 8, 'smooth', 1),
  v1: cap('Nyebar (Vortex)', 'Vortex Small', 5, 15, 'vortex', 1), v2: cap('Nyebar (Vortex)', 'Vortex', 10, 30, 'vortex', 1), v3: cap('Nyebar (Vortex)', 'Vortex Wide', 20, 45, 'haze', 1),
  v4: cap('Nyebar (Vortex)', 'Soft Fan', 4, 14, 'fan', 1), v5: cap('Nyebar (Vortex)', 'Airbrush Haze', 12, 35, 'haze', 1),
  l1: cap('Tipis berlapis (ulang = tebal)', 'Lapis Kecil', 1.5, 5, 'lapis', 1), l2: cap('Tipis berlapis (ulang = tebal)', 'Lapis', 6, 12, 'lapis', 1), l3: cap('Tipis berlapis (ulang = tebal)', 'Lapis Nyebar', 12, 30, 'lapis', 1),
  t1: cap('Spray pointilism', 'Titik Kecil', 3, 8, 'titik', 1), t2: cap('Spray pointilism', 'Titik', 8, 18, 'titik', 1), t3: cap('Spray pointilism', 'Titik Nyebar', 15, 40, 'titik', 1)
};
export const NOZ_KEYS = Object.keys(NOZ);
export const DEF_NOZ = 'g_medium';
const THIN = .25, THIN_FAST = .78, TICK = 40, HOLD = 140, STAB_PX = 2.2, STAB_LAG = 1.6;   /* v62: kecepatan hanya sedikit menipiskan; LEBAR ditentukan JARAK ke tembok (seperti grafiti VR) */
/* MODE TAJAM (tombol di samping Stabilizer): 'jarak' = dekat tembok tajam/tipis, jauh lebar (gaya VR); 'cepat' = gerak jari kencang tipis, pelan tebal (mudah di HP) */
export const WMODES = { jarak: { name: 'Dekat', title: 'Dekat tembok', sub: 'Jauh = semprotan lebar & tipis. Pelan = otomatis lebar & tebal. Kencang = garis tajam. Dinamis, seperti grafiti VR.' }, cepat: { name: 'Cepat', title: 'Gerak cepat', sub: 'Gerak kencang = garis tipis & tajam. Pelan = tebal. Jarak tidak berpengaruh, mudah di HP.' } };
export const distK = t => { t = t || 1.5; const k = t <= 1.5 ? t / 1.5 : t <= 2.4 ? 1 + (t - 1.5) * .85 : 1.765 + (t - 2.4) * .75; return Math.max(.28, Math.min(2.8, k)); };   // jarak kaleng-tembok (m) -> faktor lebar: dekat = tipis tajam; 1,5-2,4 m sedikit lebih tebal (masih pekat); lebih jauh = melebar
/* v63: makin JAUH dari tembok, cat makin TIPIS (bening): cat yang sama tersebar di bidang lebih luas (seperti grafiti VR). Faktor kepekatan per stempel. */
export const distA = dk => dk <= 1.77 ? 1 : Math.max(.1, Math.pow(dk / 1.77, -3.6));   // pekat sampai ~2,4 m; 3 m ~90%; 3,6 m ~70%; lebih jauh makin pudar (sekali sapu)
/* v63: KAMERA saat melukis. 'ikuti' = seperti kepala di VR: kaleng/jari di tepi layar -> kamera ikut berputar ke arah itu, cat keluar hanya bila
   sinar kena tembok. 'tetap' = kamera diam menghadap arah semula walau kaleng di ujung layar. */
export const CMODES = { tetap: { name: 'Tetap', title: 'Tetap', sub: 'Kamera diam menghadap arah semula, walau kaleng di ujung layar.' },
  hp: { name: 'HP', title: 'Gerak HP', sub: 'Putar HP untuk membidik (titik tengah layar), analog untuk mendekat atau menjauh. Tahan tombol Semprot.' } };
export function followRate(nx, ny) {   // posisi jari di layar (-1..1, kanan/atas = +) -> laju putar kamera [yaw, pitch] rad/dtk; hanya titik tengah = diam
  const f = (v, dz, max) => { const a = Math.abs(v); if (a <= dz) return 0; const t = Math.min(1, (a - dz) / (1 - dz)); return Math.sign(v) * Math.pow(t, 1.35) * max; };   // v63: mulai berputar halus begitu kaleng keluar dari tengah (bukan hanya di tepi), makin ke tepi makin cepat
  return [f(nx, .16, 1.7), f(ny, .24, 1)];
}
/* kamera ikuti tidak berputar lebih dari ~63 derajat dari arah menghadap tembok (melambat mulai ~40 derajat): tembok tetap terlihat, tak berputar-putar */
export function followLimit(rate, yaw, face, lim = 1.1) {
  const d = Math.atan2(Math.sin(yaw - face), Math.cos(yaw - face)); if (d * rate <= 0) return rate;
  const a = Math.abs(d); return a <= lim - .4 ? rate : rate * Math.max(0, (lim - a) / .4);
}
export const BRUSH = TOOLS;                                     // nama lama, tetap diekspor
export const PALETTE = ['#111111', '#ffffff', '#8a8a8a', '#c9c9c9', '#e0201b', '#ff5a1f', '#ff7a00', '#ffb000', '#ffd400', '#e8ff3a', '#9be21a', '#39ff14',
  '#0b6b3a', '#14a85a', '#14c8b4', '#00e5ff', '#4fb6ff', '#1f7be0', '#1f4fd8', '#16208f', '#7a2fd0', '#b14cff', '#e8159a', '#ff5fa8',
  '#7a4a21', '#a8703a', '#d9b08c', '#f5e6c8', '#5a1020', '#2b3a2e', '#334455', '#ffe0b0'];
export const hexOk = s => /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(String(s || '').trim());
export function normHex(s) { s = String(s || '').trim().replace('#', '').toLowerCase(); if (s.length === 3) s = s.split('').map(c => c + c).join(''); return /^[0-9a-f]{6}$/.test(s) ? '#' + s : null; }
export function hex2rgb(h) { const n = normHex(h) || '#000000'; return [parseInt(n.slice(1, 3), 16), parseInt(n.slice(3, 5), 16), parseInt(n.slice(5, 7), 16)]; }
export const rgb2hex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
export function hsv2rgb(h, s, v) { h = ((h % 360) + 360) % 360; const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x]; else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]; }
export function rgb2hsv(r, g, b) { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0;
  if (d) { if (mx === r) h = 60 * (((g - b) / d) % 6); else if (mx === g) h = 60 * ((b - r) / d + 2); else h = 60 * ((r - g) / d + 4); } return [(h + 360) % 360, mx ? d / mx : 0, mx]; }
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function hash(seed, i, k = 0) { let h = (seed ^ Math.imul(i + 1, 0x9E3779B1) ^ Math.imul(k + 7, 0x85EBCA6B)) >>> 0; h = Math.imul(h ^ h >>> 16, 0x45d9f3b) >>> 0; h = Math.imul(h ^ h >>> 16, 0x45d9f3b) >>> 0; h ^= h >>> 16; return (h >>> 0) / 4294967296; }
// ---- menggambar goresan ke ctx (koordinat = piksel tembok; transform sudah diatur pemanggil) ----
const spr = new Map();
const qr = r => { r = Math.max(2, r); return r < 8 ? Math.round(r) : Math.round(Math.pow(2, Math.round(Math.log2(r) * 4) / 4)); };
function sprite(color, r, hard = .5) {                           // stempel bulat (inti pekat, tepi memudar sesuai kekerasan), di-cache; jari-jari dikuantisasi agar cache tidak meledak
  r = qr(r); hard = Math.max(0, Math.min(1, +hard || 0));   // v71: dulu bisa < 0 (cap tipis + semprotan melebar) -> addColorStop error, sisa goresan tak tergambar (cat bolong, cat lama tembus)
  const key = color + '|' + r + '|' + hard; let c = spr.get(key); if (c) return c;
  if (typeof document === 'undefined') return null; c = document.createElement('canvas'); c.width = c.height = r * 2; const g = c.getContext && c.getContext('2d'); if (!g || !g.createRadialGradient) return null;
  const [R, G, B] = hex2rgb(color), gr = g.createRadialGradient(r, r, 0, r, r, r); if (!gr || !gr.addColorStop) return null;
  gr.addColorStop(0, `rgba(${R},${G},${B},1)`); gr.addColorStop(.15 + .75 * hard, `rgba(${R},${G},${B},.85)`); gr.addColorStop(1, `rgba(${R},${G},${B},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, r * 2, r * 2); if (spr.size > 320) spr.clear(); spr.set(key, c); return c;
}
const NIB = { datar: [1, 0], tegak: [0, 1] };
function drawPath(g, s) {
  const pts = s.pts.filter(p => !p[2]), R = s.size / 2, dot = (x, y, r) => { g.beginPath(); g.arc(x, y, r, 0, 6.283); g.fill(); };
  const line = (x, y, x2, y2, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke(); };
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i]; if (!i && pts.length > 1) continue;
    const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy);
    if (s.v === 'kapur') {                                  // butiran kapur, tepi kasar
      const n = Math.max(1, Math.ceil(d / Math.max(1, R * .4)));
      for (let j = 0; j < n; j++) for (let k = 0; k < 14; k++) { const q = hash(s.seed, i * 64 + j, k) * 6.283, r = Math.sqrt(hash(s.seed, i * 64 + j, k + 40)) * R; dot(a[0] + dx * j / n + Math.cos(q) * r, a[1] + dy * j / n + Math.sin(q) * r, Math.max(.6, s.size * .06)); }
    } else if (s.tool === 'kuas' || NIB[s.v]) {             // helai bulu (kuas) / ujung pipih (spidol tag)
      const kuas = s.tool === 'kuas', N = 9, nib = NIB[s.v] || (d ? [-dy / d, dx / d] : [1, 0]), lw = s.size / N * (kuas ? 1.35 : 1.7);
      for (let k = 0; k < N; k++) { const o = (k / (N - 1) - .5) * (s.size - lw), j = kuas ? (hash(s.seed, k) - .5) * lw * .8 : 0, ox = nib[0] * (o + j), oy = nib[1] * (o + j);
        line(a[0] + ox, a[1] + oy, b[0] + ox + .01, b[1] + oy, kuas ? lw * (.75 + hash(s.seed, k, 3) * .4) : lw); }
    } else line(a[0], a[1], b[0] + .01, b[1], s.size * (s.v === 'mop' ? 1.7 : b[3] == null ? 1 : b[3]));   // ikut kecepatan
  }
  s.pts.forEach(p => { if (p[2]) dot(p[0], p[1], p[3]); });
}
const lighten = (c, k) => { const [r, g, b] = hex2rgb(c); return rgb2hex(r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k); };
function star(g, x, y, R, rot) { g.beginPath(); for (let k = 0; k < 8; k++) { const a = rot + k * Math.PI / 4, d = k % 2 ? R * .22 : R; g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d); } g.closePath(); g.fill(); }
const dotAt = (g, x, y, z) => { g.beginPath(); g.arc(x, y, z, 0, 6.283); g.fill(); };
/* v62: gaya semprot tambahan. true = stempel sudah digambar; false = pakai stempel biasa (mis. tanpa kanvas di Node) */
function fxStamp(g, s, N, p, i, r, A, fa) {
  const H = k => hash(s.seed, i, k), base = Math.min(1, A * N.core * .6 * fa);
  switch (N.fx) {
    case 'flat': { const sp = sprite(s.color, r, N.hard); if (!sp) return false; g.save(); g.globalAlpha = base; g.translate(p[0], p[1]); g.rotate(N.ang); g.scale(1, N.ratio); g.drawImage(sp, -r, -r, r * 2, r * 2); g.restore(); return true; }   // ujung pipih: tebal-tipis ikut arah
    case 'neon': { const h = sprite(s.color, r * 2.2, 0), m = sprite(s.color, r, .75), c = sprite(lighten(s.color, .65), r * .45, .9); if (!h || !m || !c) return false;   // pendar lebar + warna + inti terang
      g.globalAlpha = Math.min(1, A * .03 * fa); g.drawImage(h, p[0] - r * 2.2, p[1] - r * 2.2, r * 4.4, r * 4.4); g.globalAlpha = Math.min(1, A * .6 * fa); g.drawImage(m, p[0] - r, p[1] - r, r * 2, r * 2);
      g.globalAlpha = Math.min(1, A * fa); g.drawImage(c, p[0] - r * .45, p[1] - r * .45, r * .9, r * .9); return true; }
    case 'grain': { g.fillStyle = s.color; const n = 10 + Math.min(40, r * 1.2 | 0); for (let k = 0; k < n; k++) { const q = H(k) * 6.283, d = Math.sqrt(H(k + 60)) * r; g.globalAlpha = A * fa * (.35 + H(k + 180) * .65); dotAt(g, p[0] + Math.cos(q) * d, p[1] + Math.sin(q) * d, .45 + H(k + 120) * Math.max(.5, r * .045)); } return true; }   // butiran pasir
    case 'cipr': { const sp = sprite(s.color, r, N.hard); if (!sp) return false; g.globalAlpha = base; g.drawImage(sp, p[0] - r, p[1] - r, r * 2, r * 2); g.fillStyle = s.color;   // inti + cipratan halus di luar garis
      for (let k = 0; k < 3; k++) { if (H(k) > .45) continue; const q = H(k + 10) * 6.283, d = r * (1.05 + H(k + 20) * 1.1); g.globalAlpha = A * fa * (.5 + H(k + 40) * .5); dotAt(g, p[0] + Math.cos(q) * d, p[1] + Math.sin(q) * d, Math.max(.5, r * (.03 + H(k + 30) * .07))); } return true; }
    case 'sput': { const v = H(1); if (v < .22) return true; const big = v > .94, rr = r * (big ? 1.35 : .55 + H(2) * .6), sp = sprite(s.color, rr, big ? .9 : N.hard); if (!sp) return false;   // kaleng hampir habis: tersendat, gumpal, putus-putus
      g.globalAlpha = Math.min(1, A * fa * (big ? 1 : .7)); g.drawImage(sp, p[0] - rr + (H(3) - .5) * r * .4, p[1] - rr + (H(4) - .5) * r * .4, rr * 2, rr * 2); g.fillStyle = s.color; g.globalAlpha = A * fa;
      for (let k = 0; k < 4; k++) { if (H(k + 5) > .5) continue; const q = H(k + 10) * 6.283, d = r * (.9 + H(k + 20) * 1.2); dotAt(g, p[0] + Math.cos(q) * d, p[1] + Math.sin(q) * d, Math.max(.5, r * (.04 + H(k + 30) * .1))); } return true; }
    case 'star': { const R2 = r * (.7 + H(1) * .6), rot = H(2) * .8 - .4; g.globalAlpha = Math.min(1, A * fa); g.fillStyle = s.color; star(g, p[0], p[1], R2, rot); g.fillStyle = lighten(s.color, .75); star(g, p[0], p[1], R2 * .5, rot);   // kilau bintang 4 sudut
      const gl = sprite('#ffffff', R2 * .35, .2); if (gl) { g.globalAlpha = .8 * fa; g.drawImage(gl, p[0] - R2 * .35, p[1] - R2 * .35, R2 * .7, R2 * .7); } return true; }
    case 'rain': { const hue = Math.round((((s.seed % 360) + i * N.hs) % 360) / 10) * 10, sp = sprite(rgb2hex(...hsv2rgb(hue, .9, 1)), r, N.hard); if (!sp) return false; g.globalAlpha = base; g.drawImage(sp, p[0] - r, p[1] - r, r * 2, r * 2); return true; }   // warna pelangi berputar sepanjang goresan
  }
  return false;
}
export function drawStroke(g, s, from = 0) {
  const T = TOOLS[s.tool]; if (!T || !s.pts.length) return;
  if (T.kind === 'spray') {
    // titik = [x, y, tetes(0/1), faktorLebar, faktorKepekatan]. Cat padat, tepi halus (tanpa bintik). Kencang = sedikit lebih tipis & ringan.
    const N = NOZ[s.noz] || NOZ[DEF_NOZ], R = s.size / 2, A = Math.min(1, s.a);
    for (let i = from; i < s.pts.length; i++) {
      const p = s.pts[i], w = p[3] == null ? 1 : p[3], fa = p[4] == null ? 1 : p[4];
      if (p[2]) { g.globalAlpha = A; g.fillStyle = s.color; g.beginPath(); g.arc(p[0], p[1], w, 0, 6.283); g.fill(); continue; }   // tetesan
      if (N.fx && fxStamp(g, s, N, p, i, Math.max(.8, R * w), A, fa)) continue;
      if (N.dots) { g.globalAlpha = A * fa; g.fillStyle = s.color; g.beginPath(); for (let k = 0; k < 9; k++) { const q = hash(s.seed, i, k) * 6.283, d = Math.sqrt(hash(s.seed, i, k + 20)) * R * w, x = p[0] + Math.cos(q) * d, y = p[1] + Math.sin(q) * d, z = .6 + hash(s.seed, i, k + 50) * Math.min(3, s.size * .03); g.moveTo(x + z, y); g.arc(x, y, z, 0, 6.283); } g.fill(); continue; }
      const r = Math.max(.8, R * w), sp = sprite(s.color, r, N.near ? Math.round(Math.min(.85, N.hard + (1 - w) * .9) * 10) / 10 : Math.round(Math.max(0, Math.min(1, w < 1 ? N.hard + (1 - N.hard) * (1 - w) * .75 : N.hard / Math.sqrt(w))) * 10) / 10);   // cap nyebar: dekat (tipis) = tepi lebih tajam, jauh (lebar) = menyebar lembut
       g.globalAlpha = N.layer ? (1 - Math.pow(1 - A * .32, 1 / 3)) * fa : Math.min(1, A * N.core * .6 * fa);   // lapis: ~1/3 pekat per sapuan
      if (sp) g.drawImage(sp, p[0] - r, p[1] - r, r * 2, r * 2); else { g.fillStyle = s.color; g.beginPath(); g.arc(p[0], p[1], r * .85, 0, 6.283); g.fill(); }
    }
    g.globalAlpha = 1; return;
  }
  const pts = s.pts; g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = s.size;
  if (T.kind === 'erase') { g.globalCompositeOperation = s.mask ? 'source-over' : 'destination-out'; g.strokeStyle = g.fillStyle = '#000'; g.globalAlpha = 1; } else { g.strokeStyle = g.fillStyle = s.color; g.globalAlpha = s.a; }
  if (s.v && s.v !== 'bulat' || s.pts.some(p => p[2])) drawPath(g, s);
  else if (pts.length === 1) { g.beginPath(); g.arc(pts[0][0], pts[0][1], s.size / 2, 0, 6.283); g.fill(); }
  else { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); const l = pts[pts.length - 1]; g.lineTo(l[0], l[1]); g.stroke(); }
  g.restore();
}
// goresan contoh untuk preview kartu tipe semprot: kiri pelan (tebal) -> kanan kencang (tipis). Murni, diuji di Node.
export function demoStroke(key, size, W, H) {
  const N = NOZ[key] || NOZ[DEF_NOZ], pts = [], x0 = W * .1, x1 = W * .9; let x = x0, t = 0;
  while (x < x1) { t = (x - x0) / (x1 - x0); const w = 1 - THIN * t, a = 1 - (N.fd == null ? .12 : N.fd) * t * .8; pts.push([x, H / 2 + Math.sin(t * 6.283) * H * .22, 0, w, a]); x += Math.max(.6, size * w * N.gap); }
  return { tool: 'pilox', noz: key, color: '#f2f2ea', a: 1, size, seed: 7, pts };
}
export function demoVar(tool, v) {
  const pts = [], loop = v === 'datar' || v === 'tegak', size = v === 'kapur' ? 11 : v === 'mop' ? 6 : tool === 'kuas' || loop ? 13 : 8;
  for (let i = 0; i <= 44; i++) { const t = i / 44, a = t * 6.283; pts.push(loop ? [60 - Math.cos(a) * 42, 24 - Math.sin(a) * 15, 0] : [12 + t * 96, (v === 'mop' ? 15 : 24) - Math.sin(a) * (v === 'mop' ? 6 : 12), 0, v === 'cepat' ? 1.5 - t * 1.25 : 1]); }
  if (v === 'mop') [[30, 24], [52, 13], [78, 20], [96, 10]].forEach(([x, len], i) => { const y = pts[Math.round((x - 12) / 96 * 44)][1] + 3; for (let d = 0; d < len; d++) pts.push([x, y + d, 1, 1.3]); pts.push([x, y + len, 1, 2.2]); });
  return { tool, v, color: '#f2f2ea', a: 1, size, seed: 7, pts };
}
export const replayStroke = (c, s) => drawStroke(c, s, 0);
/* v71: CAT MENUTUP PENUH. Kanvas 2D menyimpan kepekatan 8-bit: titik semprot tipis (mis. 4%) yang ditumpuk berhenti bertambah
   di ~95% (tambahan < 1/255 dibulatkan nol), jadi cat lama di belakang tetap tembus walau disemprot berulang. Setelah goresan selesai
   (dan saat disimpan), piksel yang sudah >= 98% pekat dibuat 100% (lompatan <= 2%, tak terlihat). Tumpukan lembut tetap halus; aman diulang. */
export function solidify(g, x = 0, y = 0, w = g.canvas.width, h = g.canvas.height) {
  x = Math.max(0, Math.floor(x)); y = Math.max(0, Math.floor(y)); w = Math.min(g.canvas.width - x, Math.ceil(w)); h = Math.min(g.canvas.height - y, Math.ceil(h)); if (w < 1 || h < 1) return;
  let d; try { d = g.getImageData(x, y, w, h); } catch { return; } const a = d.data; let ch = false;
  for (let i = 3; i < a.length; i += 4) if (a[i] >= 250 && a[i] < 255) { a[i] = 255; ch = true; }   // v73: ambang 98% (dulu 90% = tumpukan semprot lembut mendadak pekat bertepi keras)
  if (ch) g.putImageData(d, x, y);
}
// ---- sinar kamera -> bidang tembok ----
export function camDir(yaw, pitch) { const cp = Math.cos(pitch); return [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp]; }
// kebalikan rayDir: titik dunia -> posisi layar [nx, ny] (-1..1); null bila di belakang kamera. Dipakai agar kuas tetap di titik tembok saat kamera berputar.
export function projDir(yaw, pitch, fovDeg, aspect, pos, pt) {
  const f = camDir(yaw, pitch), sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), up = [-sy * sp, cp, cy * sp];
  const d = [pt.x - pos.x, pt.y - pos.y, pt.z - pos.z], z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2]; if (z <= 1e-4) return null;
  const th = Math.tan(fovDeg * Math.PI / 360), tw = th * aspect;
  return [(d[0] * cy + d[2] * sy) / (z * tw), (d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / (z * th)];
}
// nx,ny dalam -1..1 (kanan, atas positif). fov = derajat vertikal. Sama dengan kamera THREE.lookAt (kanan = [cos yaw, 0, sin yaw]).
export function rayDir(yaw, pitch, fovDeg, aspect, nx, ny) {
  const f = camDir(yaw, pitch), sy = Math.sin(yaw), cy = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch), right = [cy, 0, sy], up = [-sy * sp, cp, cy * sp];
  const th = Math.tan(fovDeg * Math.PI / 360), tw = th * aspect, d = [f[0] + right[0] * nx * tw + up[0] * ny * th, f[1] + up[1] * ny * th, f[2] + right[2] * nx * tw + up[2] * ny * th], m = Math.hypot(d[0], d[1], d[2]);
  return [d[0] / m, d[1] / m, d[2] / m];
}
// sf = {ox,oz (ujung kiri), ux,uz (arah ke kanan), nx,nz (normal ke arah penonton), len, h}
export function hitSurf(sf, pos, dir) {
  const den = dir[0] * sf.nx + dir[2] * sf.nz; if (den > -1e-6) return null;
  const t = ((sf.ox - pos.x) * sf.nx + (sf.oz - pos.z) * sf.nz) / den; if (t <= 0) return null;
  const x = pos.x + dir[0] * t, y = pos.y + dir[1] * t, z = pos.z + dir[2] * t, s = (x - sf.ox) * sf.ux + (z - sf.oz) * sf.uz;
  if (s < 0 || s > sf.len || y < 0 || y > sf.h) return null;
  return { s, y, t, x, z, px: s * PPM, py: (sf.h - y) * PPM };
}
// kotak pembatas semua goresan (px tembok), dipotong ke ukuran tembok; null bila kosong. Penghapus tidak menambah kotak.
/* v80: efek suara alat lewat elemen <audio> (jalur media biasa, seperti musik/video: bunyi juga di browser bawaan Instagram/WebView).
   Bunyi dirender sekali (OfflineAudioContext) jadi WAV di memori. pilox = desis, kuas = sapuan, pena = gores, penghapus = gosok + cit-cit, kocok kaleng (2 rekaman sfx/kocok*.mp3, acak) tiap 2-5 semprot */
const SFX = (() => {
  const W = typeof window !== 'undefined' ? window : null; let shake = null, on = true, ready = null, url = {}, loops = {}, pool = [], cur = null, lx = null, ly = null, lt = 0, acc = 0, vol = 0, tgt = 0, fadeT = 0, pc = 0, pn = 2 + Math.floor(Math.random() * 4), shT = 0, primed = false;
  try { on = localStorage.getItem('fvck.sfx') !== '0'; } catch (e) { }
  const SR = 22050, LV = { pilox: .85, kuas: .9, pena: .75, hapus: .55 };
  function wav(f32) { const n = f32.length, b = new ArrayBuffer(44 + n * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    let pk = 0; for (let i = 0; i < n; i++) pk = Math.max(pk, Math.abs(f32[i])); const k = pk > 0 ? .92 / pk : 1; for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f32[i] * k)) * 32767, true);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); }
  async function render(sec, build) { const O = W.OfflineAudioContext || W.webkitOfflineAudioContext, ac = new O(1, Math.round(SR * sec), SR);
    const nb = ac.createBuffer(1, SR * 2, SR), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = () => { const s = ac.createBufferSource(); s.buffer = nb; s.loop = true; return s; }, filt = (t, f, q) => { const x = ac.createBiquadFilter(); x.type = t; x.frequency.value = f; x.Q.value = q; return x; };
    build(ac, noise, filt); const r = await ac.startRendering(); return r.getChannelData(0); }
  const cut = (a, s) => a.subarray(Math.round(SR * s));   // buang awal (filter belum stabil) agar loop mulus
  function build() {
    if (ready) return ready; if (!W || !(W.OfflineAudioContext || W.webkitOfflineAudioContext) || !W.Audio) return ready = Promise.resolve(false);
    ready = (async () => {
      url.pilox = wav(cut(await render(12.2, (ac, noise, filt) => { const n = noise(), hp = filt('highpass', 1800, .7), bp = filt('bandpass', 6500, .6), l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 7.5; lg.gain.value = 600; l.connect(lg); lg.connect(bp.frequency); n.connect(hp); hp.connect(bp); bp.connect(ac.destination); n.start(); l.start(); }), .2));
      url.kuas = wav(cut(await render(12.2, (ac, noise, filt) => { const n = noise(), lp = filt('lowpass', 1100, .8), bp = filt('bandpass', 700, .5); n.connect(lp); lp.connect(bp); bp.connect(ac.destination); n.start(); }), .2));
      url.pena = wav(cut(await render(12.2, (ac, noise, filt) => { const n = noise(), bp = filt('bandpass', 3800, 2.5), hp = filt('highpass', 1500, .7), g = ac.createGain(); n.connect(bp); bp.connect(hp); hp.connect(g); g.connect(ac.destination);
        for (let t = 0; t < 12.2; t += .025) g.gain.setValueAtTime(.4 + Math.random() * .6, t); n.start(); }), .2));   // gores tak rata
      url.hapus = wav(cut(await render(12.2, (ac, noise, filt) => { const n = noise(), bp = filt('bandpass', 900, .9); n.connect(bp); bp.connect(ac.destination); n.start(); }), .2));
      url.cit = []; for (let k = 0; k < 4; k++) url.cit.push(wav(await render(.16, ac => { const o = ac.createOscillator(), g = ac.createGain(), f = 1700 + k * 230; o.type = 'triangle';
        o.frequency.setValueAtTime(f, 0); o.frequency.linearRampToValueAtTime(f * 1.18, .06); o.frequency.linearRampToValueAtTime(f * .95, .1); g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(1, .012); g.gain.exponentialRampToValueAtTime(.001, .12); o.connect(g); g.connect(ac.destination); o.start(0); })));
      ['pilox', 'kuas', 'pena', 'hapus'].forEach(k => { const a = new Audio(url[k]); a.loop = true; a.preload = 'auto'; a.volume = 0; loops[k] = a; });
      for (let i = 0; i < 4; i++) { const a = new Audio(url.cit[0]); a.preload = 'auto'; pool.push(a); }
      try { shake = ['kocok.mp3', 'kocok2.mp3'].map(n => { const a = new Audio(new URL('./sfx/' + n, import.meta.url).href); a.preload = 'auto'; return a; }); } catch (e) { shake = null; }   // v81: 2 rekaman kocok kaleng asli, dipilih acak
      return true; })().catch(e => { console.warn('sfx', e); return false; });
    return ready; }
  function prime() {                                   // dipanggil di sentuhan/klik (izin browser): putar diam sekali tiap elemen agar nanti boleh diputar
    if (!on || primed) return; build().then(ok => { if (!ok || primed) return; primed = true; [...Object.values(loops), ...pool, ...(shake || [])].forEach(a => { try { a.muted = true; const p = a.play(); if (p && p.then) p.then(() => { a.pause(); a.muted = false; }, () => { a.muted = false; primed = false; }); else { a.pause(); a.muted = false; } } catch (e) { } }); }); }
  if (W && W.addEventListener) { ['touchend', 'pointerup', 'click', 'keydown'].forEach(n => W.addEventListener(n, prime, { capture: true, passive: true })); setTimeout(build, 1500); }
  const setV = v => { if (!cur) return; try { cur.a.volume = Math.max(0, Math.min(1, v * LV[cur.tool])); } catch (e) { } };
  function stop() { if (!cur) return; const c = cur; cur = null; clearInterval(fadeT); let v = c.a.volume; fadeT = setInterval(() => { v *= .45; try { c.a.volume = v; } catch (e) { } if (v < .02) { clearInterval(fadeT); try { c.a.pause(); } catch (e) { } } }, 25);
    if (c.tool === 'pilox' && ++pc >= pn) { pc = 0; pn = 2 + Math.floor(Math.random() * 4); clearTimeout(shT); shT = setTimeout(() => { if (!cur) kocok(); }, 260 + Math.random() * 200); } }   /* kocok kaleng tiap 2-5 semprotan acak, saat jeda */
  function oneShot(u, v) { if (!on || !u) return; const a = pool.find(x => x.paused || x.ended) || pool[0]; if (!a) return; try { a.src !== u && (a.src = u); a.currentTime = 0; a.volume = v; const p = a.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
  const kocok = () => { if (!on || !shake || !shake.length) return; const a = shake[Math.floor(Math.random() * shake.length)]; try { a.currentTime = 0; a.volume = .9; a.playbackRate = .95 + Math.random() * .1; const p = a.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { } };
  function start(tool) { stop(); clearTimeout(shT); clearInterval(fadeT); if (!on) return; build(); const a = loops[tool]; if (!a) return;
    cur = { tool, a }; lx = ly = null; lt = performance.now(); acc = 0; try { a.currentTime = Math.random() * 3; } catch (e) { } /* v82: loop 12 dtk (dulu 2 dtk: di Android ada celah tiap ulang = suara putus-putus) */ setV(tool === 'pilox' ? .8 : 0); try { const p = a.play(); if (p && p.catch) p.catch(() => { }); } catch (e) { } }
  function move(sx, sy) { if (!cur || sx == null) return; const now = performance.now(), dt = Math.max(8, now - lt) / 1000; lt = now; const d = lx == null ? 0 : Math.hypot(sx - lx, sy - ly); lx = sx; ly = sy; const v = Math.min(1, d / dt / 1400);
    if (cur.tool === 'pilox') { setV(.75 + v * .25); return; } setV(v > .02 ? .35 + v * .65 : 0); if (cur.tool === 'hapus') { acc += d; if (acc > 46 && v > .05) { acc = 0; oneShot(url.cit && url.cit[Math.floor(Math.random() * 4)], .7); } } }
  return { get dbg() { return { primed, ready: !!url.pilox, tool: cur && cur.tool, playing: !!(cur && !cur.a.paused), t: cur ? +cur.a.currentTime.toFixed(2) : null, vol: cur ? +cur.a.volume.toFixed(2) : null, shake: shake ? shake.map(a => ({ ok: a.readyState, played: a.played.length, err: a.error && a.error.code })) : null }; }, test() { prime(); setTimeout(kocok, 120); return primed ? 'running' : (ready ? 'siap' : 'memuat'); }, get state() { return primed ? 'running' : 'none'; }, start, move, stop, set: v => { on = !!v; try { localStorage.setItem('fvck.sfx', on ? '1' : '0'); } catch (e) { } if (!on) stop(); }, get on() { return on; } };
})();
export { SFX };
export function strokeBox(strokes, W, H) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  strokes.forEach(s => { if (s.tool === 'hapus') return; const r0 = (s.size || 10) * (NOZ[s.noz] && (NOZ[s.noz].box || (NOZ[s.noz].near ? 1.1 : .85)) || .85) + 3; s.pts.forEach(p => { const r = s.tool === 'pilox' && !p[2] && p[3] > 1 ? r0 * p[3] : r0; a = Math.min(a, p[0] - r); b = Math.min(b, p[1] - r); c = Math.max(c, p[0] + r); d = Math.max(d, p[1] + r); }); });
  if (a > c) return null; a = Math.max(0, Math.floor(a)); b = Math.max(0, Math.floor(b)); c = Math.min(W, Math.ceil(c)); d = Math.min(H, Math.ceil(d));
  return c - a >= 2 && d - b >= 2 ? { x: a, y: b, w: c - a, h: d - b } : null;
}
async function encPNG(cv) {                            // toDataURL langsung (canvas.toBlob di Chrome menunggu idle; saat 3D jalan tiap frame bisa ~1 dtk)
  try { const u = cv.toDataURL('image/png'), bin = atob(u.slice(u.indexOf(',') + 1)), a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: 'image/png' }); }
  catch (e) { return new Promise(r => cv.toBlob(r, 'image/png')); }
}
async function toBlob(strokes, box) {                   // render goresan ke PNG; bila > 340 KB, skala dihitung dari ukuran hasil (biasanya 1-2 kali encode saja)
  let sc = 1;
  for (let i = 0; i < 5; i++) { const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(box.w * sc)); cv.height = Math.max(2, Math.round(box.h * sc)); const g = cv.getContext('2d');
    g.setTransform(sc, 0, 0, sc, -box.x * sc, -box.y * sc); strokes.forEach(s => drawStroke(g, s, 0)); solidify(g);
    const b = await encPNG(cv); if (b && b.size <= 340000) return b;
    sc *= b ? Math.max(.3, Math.min(.85, Math.sqrt(340000 / b.size) * .9)) : .72; }
  throw new Error('Gambar terlalu besar, kurangi goresan.');
}
// ---- pengendali goresan untuk satu tembok. sink = {reset(), begin(stk), seg(stk, dariIndeks), full(stk)} menggambar ke lapisan draf 3D ----
const trk = (k, d, o) => { try { typeof window !== 'undefined' && window.ftrEvent && window.ftrEvent(k, d, o); } catch (e) { } };
// rentang x (piksel dinding) yang tersentuh goresan; null bila kosong
export function xRange(list) { let a = 1e9, b = -1e9; list.forEach(s => { const m = (s.size || 0) * 3 + 10; s.pts.forEach(p => { if (p[0] - m < a) a = p[0] - m; if (p[0] + m > b) b = p[0] + m; }); }); return b > a ? [a, b] : null; }
export function createSpray(o) {
  const S = { mode: 'pen', tool: 'pilox', noz: DEF_NOZ, speed: 1, color: '#111111', alpha: 1, stab: 0, dk: 1, wmode: 'jarak', cmode: 'tetap', sizes: {}, variant: { kuas: 'normal', pena: 'bulat' }, recent: [], strokes: [], redo: [], cur: null, drip: 0, busy: false, onStroke: null, v: 0, vs: 0, w: 1, fa: 1, nb: 0, nd: 0, t: 0 };
  let W = o.W, H = o.H;
  const sk = () => S.tool === 'pilox' ? 'pilox:' + S.noz : S.tool, range = () => S.tool === 'pilox' ? NOZ[S.noz] : TOOLS[S.tool];
  Object.keys(TOOLS).forEach(k => { S.sizes[k] = TOOLS[k].def; }); NOZ_KEYS.forEach(k => { S.sizes['pilox:' + k] = NOZ[k].def; });
  try { const sv = JSON.parse((typeof localStorage !== 'undefined' && localStorage.getItem('fvck.gx3')) || 'null'); if (sv) {
    if (TOOLS[sv.tool]) S.tool = sv.tool; if (NOZ[sv.noz]) S.noz = sv.noz; Object.keys(VARS).forEach(k => { const v = sv.variant && sv.variant[k]; if (VARS[k][v]) S.variant[k] = v; }); if (sv.ver >= 2 && normHex(sv.color)) S.color = normHex(sv.color); if (sv.alpha >= .05 && sv.alpha <= 1) S.alpha = sv.alpha; if (WMODES[sv.wmode]) S.wmode = sv.wmode; /* v68: mode kamera grafiti tidak disimpan: mengikuti mode gerak di luar (Analog = Tetap, Gerak HP = Gerak HP) */ if (sv.stab >= 0 && sv.stab <= 10) S.stab = sv.ver < 5 ? 0 : sv.stab;   /* v62: bawaan stabilizer mati (cat langsung di ujung kaleng seperti VR) */ if (sv.ver >= 2 && sv.speed >= 0 && sv.speed <= 1) S.speed = sv.speed;
    Object.keys(S.sizes).forEach(k => { const v = sv.ver >= 3 && sv.sizes && sv.sizes[k], R = k.indexOf('pilox:') === 0 ? NOZ[k.slice(6)] : TOOLS[k]; if (v >= R.min && v <= R.max) S.sizes[k] = v; }); if (Array.isArray(sv.recent)) S.recent = sv.recent.map(normHex).filter(Boolean).slice(0, 10); } } catch (e) { }
  S.size = S.sizes[sk()]; S.range = range;
  S.save = () => { try { localStorage.setItem('fvck.gx3', JSON.stringify({ ver: 6, wmode: S.wmode, cmode: S.cmode, tool: S.tool, noz: S.noz, variant: S.variant, color: S.color, alpha: S.alpha, stab: S.stab, speed: S.speed, sizes: S.sizes, recent: S.recent })); } catch (e) { } };
  S.setTool = t => { if (!TOOLS[t]) return; S.tool = t; S.size = S.sizes[sk()]; S.save(); };
  S.setNoz = n => { if (!NOZ[n]) return; S.noz = n; S.tool = 'pilox'; S.size = S.sizes[sk()]; S.save(); };
  S.retarget = sf => { SN = []; o.wall = sf.wall; o.W = W = sf.W; o.H = H = sf.H; o.wall.preview = g => S.strokes.forEach(s => { if (s.tool === 'hapus') drawStroke(g, s, 0); }); o.wall.previewRange = () => xRange(S.strokes.filter(s => s.tool === 'hapus')); };
  S.setVariant = v => { if (VARS[S.tool] && VARS[S.tool][v]) { S.variant[S.tool] = v; S.save(); } };
  let tm = 0;                                             // penghapus: segarkan lukisan lama di tembok (dibatasi ~12x/dtk)
  const refresh = () => { if (!tm && o.wall.touch) tm = setTimeout(() => { tm = 0; o.wall.touch(); }, 80); };
  o.wall.preview = g => S.strokes.forEach(s => { if (s.tool === 'hapus') drawStroke(g, s, 0); }); o.wall.previewRange = () => xRange(S.strokes.filter(s => s.tool === 'hapus'));
  S.setSize = v => { const T = range(); S.size = Math.max(T.min, Math.min(T.max, Math.round(v * 10) / 10)); S.sizes[sk()] = S.size; S.save(); };
  S.setAlpha = v => { S.alpha = Math.max(.05, Math.min(1, v)); S.save(); };
  // v76: pengaturan jarak (TIDAK disimpan: buka/refresh halaman = kembali default). Sensitivitas: makin kecil = jauh tetap tebal, baru tipis bila jauh sekali. Kunci = semprot selalu seperti di jarak itu.
  S.dmode = 'def'; S.dsens = .3; S.dlock = false; S.dlockT = 1.5; S.lastT = null;
  S.effT = t => { if (t == null) return t; if (S.dlock) return S.dlockT; if (S.dmode === 'sens' && t > 1.5) return 1.5 + (t - 1.5) * S.dsens; return t; };
  S.dK = t => distK(S.effT(t));
  S.setWmode = k => { if (WMODES[k]) { S.wmode = k; S.dk = S.dk0 = 1; S.save(); } };
  S.setCmode = async k => { if (!CMODES[k]) return false; if (S.onCmode && !(await S.onCmode(k))) return false; S.cmode = k; return true; };   // hanya di dalam grafiti; mode luar tidak berubah
  S.setStab = v => { S.stab = Math.max(0, Math.min(10, Math.round(v))); S.save(); };
  S.setSpeed = v => { S.speed = Math.max(0, Math.min(1, v)); S.save(); };
  S.setColor = h => { const n = normHex(h); if (!n) return false; S.color = n; if (S.tool === 'hapus') { S.tool = 'pilox'; S.size = S.sizes[sk()]; } S.recent = [n, ...S.recent.filter(x => x !== n)].slice(0, 10); S.save(); return true; };
  const lineTo = (x, y) => {
    const c = S.cur, l = c.pts[c.pts.length - 1], d = Math.hypot(x - l[0], y - l[1]), from = c.pts.length;
    if (c.tool === 'pilox') {
      const N = NOZ[c.noz] || NOZ[DEF_NOZ], vs = S.vs * S.speed;                                   // pelan: lebar penuh + pekat; kencang: tipis + bening + stempel merenggang
      const w0 = S.w, a0 = S.fa, dk0 = S.dk0 == null ? S.dk : S.dk0; S.dk0 = S.dk;                                                                  // sedang ~2/3 lebar, kencang banget ~1/4 lebar
      const sl = Math.max(0, Math.min(1, 1 - (S.v || 0) / 260)) * S.speed; S.sl = sl * sl; S.w += ((1 + (S.wmode === 'jarak' ? .7 : .38) * S.sl) * (1 - (S.wmode === 'cepat' ? THIN_FAST : THIN * Math.max(0, Math.min(1, (1.77 - S.dk) / .77))) * vs) - S.w) * .3;   /* mode Dekat: jauh (>= ~2,4 m) tetap lebar walau kencang; menyempit karena kencang hanya saat dekat */   // v67: pelan = melebar & menebal (s.d. +38%), kencang = menipis; berubah mulus S.fa += ((1 - (N.fd == null ? .25 : N.fd) * vs) - S.fa) * .45;
      let px = l[0], py = l[1], rest = d;
      for (;;) {
        const t = d ? 1 - rest / d : 1, dkt = dk0 + (S.dk - dk0) * t, w = (w0 + (S.w - w0) * t) * dkt, st = Math.max(.5, c.size * w * N.gap);
        if (rest < st) break;
        px += (x - px) / rest * st; py += (y - py) / rest * st; rest -= st;
        const da = distA(dkt); c.pts.push([px, py, 0, +w.toFixed(3), +((a0 + (S.fa - a0) * t) * (da + (1 - da) * (S.sl || 0) * .6)).toFixed(3)]);   // v67: pelan dari jauh = tetap cukup pekat (tebal)   // v63: jauh = tipis
      }
    } else if (d >= 1.5) { if (c.v === 'cepat') { S.w += ((1 - .75 * S.vs * S.speed) - S.w) * .3; c.pts.push([x, y, 0, +S.w.toFixed(3)]); } else if (c.v === 'kapur') { const n = Math.ceil(d / Math.max(2, c.size * .6)); for (let i = 1; i <= n; i++) c.pts.push([l[0] + (x - l[0]) * i / n, l[1] + (y - l[1]) * i / n, 0]); } else c.pts.push([x, y, 0]); }
    if (c.v === 'mop') { S.gap -= d; while (S.gap <= 0) { const t = d ? Math.max(0, 1 + S.gap / d) : 1, z = c.size; S.gap += z * (.5 + Math.random() * 1.4);
      S.runs.push({ x: l[0] + (x - l[0]) * t + (Math.random() - .5) * z, y: l[1] + (y - l[1]) * t + z * .5, left: z * (1 + Math.random() * Math.random() * 8), r: Math.max(1, z * (.08 + Math.random() * .09)) }); } }
    if (c.tool === 'hapus') refresh();
    if (c.pts.length > from) o.sink.seg(c, from);
  };
  S.begin = (px, py, dist) => {
    S.end(); try { SFX.start(S.tool); } catch (e) { }   // v80: SETELAH S.end() (dulu langsung dimatikan lagi = tanpa suara)
    const seed = Math.random() * 4e9 | 0;
    if (dist != null) S.lastT = dist; S.dk = S.dk0 = S.wmode === 'jarak' ? S.dK(dist) : 1; S.cur = { tool: S.tool, color: S.color, a: S.alpha, size: S.size, seed, pts: [[px, py, 0, S.tool === 'pilox' ? +S.dk.toFixed(3) : 1, S.tool === 'pilox' ? +distA(S.dk).toFixed(3) : 1]] }; if (S.tool === 'pilox') S.cur.noz = S.noz; if (VARS[S.tool]) S.cur.v = S.variant[S.tool]; if (S.tool === 'hapus') refresh();
    snapPush(S.cur); S.strokes.push(S.cur); S.redo = []; S.f = [px, py]; S.raw = [px, py]; S.path = [[px, py, 0]]; S.pa = S.path[0]; S.p0 = 0; S.pl = 0; S.sf = 0; S.pi = 0; S.t = S.lastMove = Date.now(); S.nb = 0; S.v = 0; S.vs = 0; S.w = 1; S.fa = 1;
    o.sink.begin(S.cur); o.sink.seg(S.cur, 0);
    if (S.onStroke) S.onStroke();                                          // tombol Undo langsung aktif begitu mulai menyemprot
    S.a = null; S.drips = null; S.sp = null; S.runs = []; S.gap = 0;
    if (S.cur.tool !== 'hapus' && S.cur.v !== 'kapur') S.drip = setInterval(tick, TICK);
    S.ct = performance.now(); if (!S.raf && typeof requestAnimationFrame === 'function') S.raf = requestAnimationFrame(loop);
  };
  // ujung tetesan: ekor meruncing (makin ke bawah makin kecil), tanpa bulatan
  const taper = () => {
    const c = S.cur; if (!c || !S.drips) return; const from = c.pts.length;
    S.drips.forEach(p => { if (p.done || p.len <= 0) return; const n = 16, step = Math.max(.5, p.r * .45);
      for (let i = 1; i <= n; i++) c.pts.push([p.x, Math.min(H, p.y + step * i), 1, +Math.max(.35, p.r * (1 - .9 * i / n)).toFixed(2)]); });
    S.drips = null; if (c.pts.length > from) o.sink.seg(c, from);
  };
  // tahan jari: cat menumpuk, lalu meleleh ke bawah; makin ke bawah makin kecil, terus sampai lantai selama masih ditahan
  const flow = (all) => {                                   // alirkan tetesan mop; all = selesaikan sekaligus (jari diangkat)
    const c = S.cur; if (!c || !S.runs.length) return; const from = c.pts.length;
    S.runs = S.runs.filter(p => {
      do { const st = Math.min(p.left, Math.max(.8, p.r * .8)); p.y = Math.min(H, p.y + st); p.left -= st; const end = p.left <= 0 || p.y >= H; c.pts.push([p.x, p.y, 1, +(end ? p.r * 1.5 : p.r).toFixed(2)]); if (end) return false; } while (all);
      return true;
    });
    if (c.pts.length > from) o.sink.seg(c, from);
  };
  const tick = () => {
    flow(false);
    const c = S.cur; if (!c) return; const hold = Date.now() - S.lastMove, spray = c.tool === 'pilox', N = spray ? NOZ[c.noz] || NOZ[DEF_NOZ] : { drip: c.v === 'mop' ? 400 : 700 }, from = c.pts.length; if (hold < HOLD) return;
    if (S.stab && !S.drips && S.pl - S.sf > 1) return;      // stabilizer: tunggu cat sampai di jari dulu, baru menumpuk / menetes
    const [x, y] = S.raw, R = c.size / 2;
    if (N.drip === Infinity) return;
    if (hold < N.drip) { if (spray && S.nb < 14) { S.nb++; c.pts.push([x, y, 0, Math.min(1.25, 1 + S.nb * .018) * S.dk, +(.85 * distA(S.dk)).toFixed(3)]); o.sink.seg(c, from); } return; }
    if (!S.drips) S.drips = [[0, 0, 1], [-.5, 900, .7], [.55, 2000, .55]].map(([dx, wait, k]) => {   // 1 aliran utama + 2 susulan yang lebih kecil
      const py = y + R * .5; return { x: x + dx * R, y: py, y0: py, len: 0, wait: N.drip + wait, k, r: Math.max(1.2, Math.min(9 * (N.dr || 1), c.size * .18 * (N.dr || 1))) * k, r0: Math.max(1.2, Math.min(9 * (N.dr || 1), c.size * .18 * (N.dr || 1))) * k, done: false };
    });
    S.drips.forEach(p => {
      if (p.done || hold < p.wait) return;
      let step = (28 + 50 * Math.exp(-p.len / 120)) * (.5 + p.k * .5) * (N.dsp || 1) * TICK / 1000;             // deras di awal, lalu merayap
      while (step > 0 && !p.done) {
        const s = Math.min(step, Math.max(.6, p.r * .7)); step -= s; p.y = Math.min(H, p.y + s); p.len += s;
        p.r = Math.max(.9, p.r0 * (1 - .65 * Math.min(1, p.len / Math.max(1, H - p.y0))));
        c.pts.push([p.x, p.y, 1, +p.r.toFixed(2)]);
        if (p.y >= H) { p.done = true; [-2, -1, 0, 1, 2].forEach(i => c.pts.push([p.x + i * p.r * 1.5, H - p.r, 1, +(p.r * (2 - Math.abs(i) * .4)).toFixed(2)])); }   // genangan kecil di lantai
      }
    });
    if (c.pts.length > from) o.sink.seg(c, from);
  };
  // titik penstabil berjalan di sepanjang jejak jari yang sudah direkam, maju `adv` unit; tiap sudut jejak dilewati dulu supaya belokan tajam tidak terpotong / tidak ada ekor
  const follow = adv => {
    const P = S.path; if (!P || !S.cur) return; S.sf = Math.min(S.pl, S.sf + Math.max(0, adv));
    while (S.pi < P.length - 1 && P[S.pi + 1][2] <= S.sf) { S.pi++; lineTo(P[S.pi][0], P[S.pi][1]); }
    const a = P[S.pi], b = P[Math.min(P.length - 1, S.pi + 1)], seg = b[2] - a[2], t = seg > 0 ? (S.sf - a[2]) / seg : 0;
    if (t > 0) lineTo(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t);
    if (S.pi > 64) { P.splice(0, S.pi - 1); S.pi = 1; }
  };
  /* v62: stabilizer berbasis WAKTU, bukan per gerakan jari: ujung goresan mengejar jari dengan konstanta waktu stab x 8 ms
     (frame rate & laju sentuh layar tidak berpengaruh) dan TERUS menyusul tiap frame walau jari diam/melambat (dulu tertahan
     di belakang sampai jari bergerak lagi -> terasa delay). */
  /* v90: stabilizer benar-benar MENGHALUSKAN. Dulu cat hanya menyusul di jejak jari yang sama, jadi garis goyang tetap goyang.
     Sekarang titik cat = rata-rata berbobot (Gauss) jejak jari di sekitarnya; makin tinggi level makin lebar rata-ratanya.
     Selama jari bergerak, cat menjaga jarak STAB_LAG x lebar itu di belakang jari supaya jejak di depannya sudah diketahui.
     Jari diam / diangkat: cat menyusul sampai tepat di ujung jari. Belokan yang dijeda sebentar tetap tajam. */
  const sigma = () => S.stab * STAB_PX * Math.max(.6, Math.min(1.8, (S.lastT || 2) / 2));   // lebar penghalus (piksel tembok); ikut jarak ke tembok supaya terasa sama di layar
  const at = s => {                                       // titik jejak jari pada jarak tempuh s; di luar kedua ujung = dicerminkan, supaya awal & akhir garis tetap di tempatnya
    const P = S.path, e = P[P.length - 1];
    if (s < S.p0) { const m = at(Math.min(S.pl, 2 * S.p0 - s)); return [2 * S.pa[0] - m[0], 2 * S.pa[1] - m[1]]; }
    if (s > S.pl) { const m = at(Math.max(S.p0, 2 * S.pl - s)); return [2 * e[0] - m[0], 2 * e[1] - m[1]]; }
    let lo = 0, hi = P.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m][2] <= s) lo = m; else hi = m; }
    const a = P[lo], b = P[hi], d = b[2] - a[2], t = d > 0 ? Math.max(0, Math.min(1, (s - a[2]) / d)) : 0; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const smoothTo = to => {                                // majukan cat sampai jarak tempuh `to` di jejak yang sudah dihaluskan
    const sg = Math.min(sigma(), (S.pl - S.p0) / 4), st = Math.max(3, sg / 3);   // coretan pendek: penghalus mengecil supaya bentuk huruf kecil tidak hilang
    while (S.sf < to) {
      S.sf = Math.min(to, S.sf + st); let x = 0, y = 0, w = 0;
      for (let i = -12; i <= 12; i++) { const u = i / 4, k = Math.exp(-u * u / 2), q = at(S.sf + u * sg); x += q[0] * k; y += q[1] * k; w += k; }
      lineTo(x / w, y / w);
    }
    const P = S.path; let n = 0; while (n < P.length - 2 && P[n + 1][2] < S.sf - 200) n++; if (n > 64) P.splice(0, n);   // buang jejak lama yang tidak terjangkau penghalus lagi
  };
  const chase = () => {
    if (!S.cur || !S.path) return; const now = performance.now(), dt = Math.min(64, now - (S.ct || now)); S.ct = now;
    if (!S.stab) { const rem = S.pl - S.sf; if (rem > .05) follow(rem); return; }
    const rest = Date.now() - S.lastMove >= HOLD, rem = S.pl - (rest ? 0 : sigma() * STAB_LAG) - S.sf; if (rem <= .05) return;
    if (rest && rem < 1) { smoothTo(S.pl); const e = S.path[S.path.length - 1]; S.path = [e]; S.pa = e; S.p0 = S.pl; return; }   // sudah sampai di jari yang diam: jejak berikutnya mulai dari sini
    smoothTo(S.sf + rem * (1 - Math.exp(-dt / (S.stab * 8))));
  };
  const loop = () => { if (!S.cur) { S.raf = 0; return; } chase(); S.raf = requestAnimationFrame(loop); };
  S.move = (px, py, sx, sy, dist) => { try { SFX.move(sx, sy); } catch (e) { }
    if (S.wmode !== 'jarak') S.dk = 1; else if (dist != null) { S.lastT = dist; S.dk += (S.dK(dist) - S.dk) * .35; }     // v62: lebar semprot mengikuti jarak ke tembok (dihaluskan)                        // sx, sy = posisi jari di LAYAR (opsional): kecepatan tidak tergantung zoom / jarak ke tembok
    if (!S.cur) return; const now = Date.now(), dt = Math.max(8, now - S.t), scr = sx != null;
    const q = scr ? [sx, sy] : [px, py], prev = S.sp || (scr ? q : S.raw);
    if (!S.a) S.a = prev;
    if (S.cur.tool === 'pilox' && now - S.lastMove >= 220 && Math.hypot(q[0] - S.a[0], q[1] - S.a[1]) < (scr ? 18 : 6)) { S.t = now; return; }   // sedang ditahan: getaran / geseran kecil diabaikan
    if (Math.hypot(q[0] - S.a[0], q[1] - S.a[1]) >= (scr ? 4 : 1.2)) { taper(); S.a = q; S.lastMove = now; S.nb = 0; }   // getaran kecil jari tetap dianggap ditahan
    S.raw = [px, py]; S.sp = q;
    { const P = S.path, e = P[P.length - 1], d = Math.hypot(px - e[0], py - e[1]); if (d > .01) { S.pl += d; P.push([px, py, S.pl]); } }
    chase();                                               // stabilizer: cat menyusul di jejak jari yang dihaluskan
    S.v = S.v * .6 + Math.hypot(q[0] - prev[0], q[1] - prev[1]) / dt * 1000 * .4; S.vs = Math.max(0, Math.min(1, (S.v - 80) / 1020)); S.t = now;
  };
  S.end = () => { try { SFX.stop(); } catch (e) { } clearInterval(S.drip); S.drip = 0; if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; } flow(true); taper(); if (S.cur && S.path) { if (S.stab) smoothTo(S.pl); else follow(Infinity); } if (S.cur && o.sink.done) o.sink.done(S.cur); S.cur = null; };   // v71: padatkan cat goresan ini    // ujung goresan menyusul ke posisi jari
  const rebuild = () => { SN = []; o.sink.reset(); S.strokes.forEach(s => o.sink.full(s)); if (o.sink.doneAll) o.sink.doneAll(); refresh(); };   // v73: undo/redo: padatkan sekali di akhir (dulu per goresan = baca piksel GPU berulang = lag)
  /* v73: UNDO INSTAN. Sebelum tiap goresan, salinan lapisan draf disimpan (3 goresan terakhir). Undo goresan itu = kembalikan salinan,
     tanpa menggambar ulang semua goresan (dulu ~0,3-0,5 dtk dengan banyak goresan = lag). Lebih jauh dari itu: gambar ulang seperti dulu. */
  let SN = [];
  function snapPush(s) { if (!o.sink.snap) return; const h = o.sink.snap(); if (!h) { SN = []; return; } SN.push({ s, h }); if (SN.length > 3) SN.shift(); }
  S.undo = () => { S.end(); const s = S.strokes.pop(); if (s) { S.redo.push(s); const e = SN.length && SN[SN.length - 1].s === s ? SN.pop() : null; if (e && o.sink.restore) { o.sink.restore(e.h); refresh(); } else { SN = []; rebuild(); } } return !!s; };
  S.redoIt = () => { const s = S.redo.pop(); if (s) { snapPush(s); S.strokes.push(s); o.sink.full(s); if (o.sink.done) o.sink.done(s); refresh(); } return !!s; };   // v73: redo = gambar 1 goresan saja
  S.discard = () => { S.end(); S.strokes = []; S.redo = []; SN = []; o.sink.reset(); refresh(); };
  S.dirty = () => S.strokes.length > 0;
  S.paste = async () => {                               // kirim ke server (maks 3 potong lebar); lukisan langsung tampil lokal, lalu draf dikosongkan
    S.end(); const mask = S.strokes.filter(s => s.tool === 'hapus').map(s => ({ ...s, mask: true })), jobs = [];
    const eb = strokeBox(mask.map(s => ({ ...s, tool: 'kuas' })), W, H), b = strokeBox(S.strokes, W, H); if (!b && !eb) return 'Belum ada gambar.';
    for (const [kind, box, list] of [['erase', eb, mask], ['graffiti', b, S.strokes]]) { if (!box) continue; const parts = splitBox(box); if (!parts) return 'Terlalu lebar (maks 3 potong).'; parts.forEach(p => jobs.push([kind, p, list])); }
    S.busy = true; let pending = false; const mine = [];
    try {
      const blobs = []; for (const [, p, list] of jobs) blobs.push(await toBlob(list, p));   // v74: render dulu semua, lalu kirim paralel per jenis (hapus dulu, baru grafiti)
      for (const kind of ['erase', 'graffiti']) await Promise.all(jobs.map((jb, i) => jb[0] !== kind ? null : o.wall.submit(kind, jb[1], blobs[i]).then(async j => { const p = jb[1];
        if (j && j.status === 'pending') pending = true; else if (j && j.id) { mine.push(j.id); if (o.wall.addLocal) await o.wall.addLocal({ id: j.id, seq: j.seq, kind, x: p.x, y: p.y, w: p.w, h: p.h, rot: 0 }, blobs[i]); } })));
      if (o.wall.sync) { const sy = o.wall.sync(true); if (o.wall.addLocal) sy.catch(() => {}); else await sy; }   // gambar sendiri sudah tampil lokal: sinkron server jalan di latar
      const t0 = Date.now(); while (Date.now() - t0 < 2500 && mine.some(id => !(o.wall.imgs && o.wall.imgs.get(id)))) await new Promise(r => setTimeout(r, 50));   // tunggu gambar baru termuat agar tak berkedip
      if (o.sink.flush) o.sink.flush();                 // gambar ulang lapisan tersimpan sekarang juga, lalu draf boleh langsung dikosongkan
      await new Promise(r => setTimeout(r, o.settleMs != null ? o.settleMs : o.sink.flush ? 0 : 650)); S.strokes = []; S.redo = []; SN = []; o.sink.reset(); refresh(); trk('grafiti_tempel', pending ? 'menunggu admin' : 'tertempel'); return pending ? 'Terkirim · menunggu persetujuan admin' : 'Tertempel ✔ — lanjut menggambar atau tekan ✕';
    } catch (e) { return e.message + (e.retryMs ? ` (${Math.ceil(e.retryMs / 1000)} dtk)` : ''); } finally { S.busy = false; }
  };
  return S;
}
// ---- UI gaya ibisPaint: bilah ikon di atas, pencet alat/warna -> panel turun ----
const ICON = {
  menu: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  pic: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M4 18l6-6 4 4 3-3 3 3"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>', undo: '<path d="M9 7L4 12l5 5"/><path d="M4 12h10a5 5 0 010 10h-3" transform="translate(0 -3)"/>',
  redo: '<path d="M15 7l5 5-5 5"/><path d="M20 12H10a5 5 0 000 10h3" transform="translate(0 -3)"/>', ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  pilox: '<rect x="8" y="9" width="8" height="12" rx="2"/><path d="M10 9V6h4v3M12 3v3"/><path d="M17 4l2-1M18 7h3M17 10l2 1"/>', kuas: '<path d="M18 3l3 3-9 9-3-3z"/><path d="M9 12c-3 0-4 2-4 4s-1 3-2 4c3 1 7 0 8-3 1-2 0-4-2-5z"/>',
  pena: '<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>', hapus: '<path d="M4 16l9-9 6 6-6 6H8z"/><path d="M13 19h8"/>', hand: '<path d="M8 13V6.5a1.5 1.5 0 013 0V11M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6.5a1.5 1.5 0 013 0V13M17 10a1.5 1.5 0 013 0v5a6 6 0 01-6 6h-1a6 6 0 01-4.7-2.3L4.5 14.5a1.6 1.6 0 012.4-2.1L8 13.6"/>', stab: '<path d="M3 12c3-6 5-6 7 0s4 6 7 0 2-3 4-3"/>', near: '<path d="M19 3v18"/><path d="M4 12h10"/><path d="M10 8l4 4-4 4"/>', fast: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>', follow: '<path d="M4.5 9.5A8 8 0 0118 6"/><path d="M18.5 2.5V6.5H14.5"/><rect x="6" y="11" width="12" height="8" rx="2"/><circle cx="12" cy="15" r="2"/>',
  lock: '<rect x="4" y="8" width="16" height="11" rx="2.5"/><circle cx="12" cy="13.5" r="2.6"/><path d="M9 8l1.2-2.5h3.6L15 8"/>'
};
const svg = (n, w = 22) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[n] || ''}</svg>`;
export const GX_CSS = `body.gxon .hud-top{display:none!important}
.gx-noz{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}
.gx-nz{display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 4px 7px;border:0;border-radius:14px;background:rgba(255,255,255,.07);color:inherit;font:600 11px system-ui}
.gx-nz.on{background:rgba(243,239,230,.16);box-shadow:inset 0 0 0 1.5px #f3efe6;color:#f3efe6}.gx-nz small{font:500 9px system-ui;opacity:.6}.gx-nz canvas{width:100%;height:40px;border-radius:8px;background:#0b0b0d}
.gx-note{margin:-4px 2px 6px;font-size:11px;opacity:.55}
.gx{position:fixed;inset:0;z-index:55;pointer-events:none;font:13px/1.2 system-ui,-apple-system,sans-serif;color:#f4f4ee;-webkit-user-select:none;user-select:none}
.gx *{box-sizing:border-box}
.gx-top .gx-b{min-width:32px;padding:0 5px}.gx-top .gx-b.ok{padding:0 11px}.gx-top{overflow-x:auto;scrollbar-width:none}.gx-top::-webkit-scrollbar{display:none}
.gx-top{position:absolute;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 8px);display:flex;align-items:center;gap:4px;padding:6px;background:rgba(18,18,20,.82);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.1);border-radius:18px;pointer-events:auto;box-shadow:0 6px 22px rgba(0,0,0,.35)}
.gx-b{display:flex;align-items:center;justify-content:center;gap:6px;min-width:38px;height:40px;padding:0 8px;border:0;border-radius:12px;background:rgba(255,255,255,.08);color:inherit;font:600 12px system-ui;cursor:pointer}
.gx-b:active{background:rgba(255,255,255,.2)}.gx-b[disabled]{opacity:.3}.gx-b.on{background:rgba(243,239,230,.18);box-shadow:inset 0 0 0 1.5px #f3efe6}
.gx-b.ok{background:#f3efe6;color:#111;padding:0 14px;font-weight:800;letter-spacing:.3px}.gx-b.warn{background:#e0201b}
.gx-tile[disabled]{opacity:.3}.gx-sp{flex:1}.gx-sw{width:24px;height:24px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #0008}
.gx-msg{position:absolute;left:50%;transform:translateX(-50%);top:calc(env(safe-area-inset-top,0px) + 66px);max-width:92%;padding:6px 12px;border-radius:999px;background:rgba(0,0,0,.72);font-size:12px;pointer-events:none;text-align:center}
.gx-panel{position:absolute;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 62px);max-height:62vh;overflow:auto;padding:12px;background:rgba(24,24,27,.92);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.1);border-radius:18px;pointer-events:auto;box-shadow:0 10px 30px rgba(0,0,0,.45)}
.gx-tools{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:12px}
.gx-tile{display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 4px;border:0;border-radius:14px;background:rgba(255,255,255,.07);color:inherit;font:600 11px system-ui}
.gx-tile.on{background:rgba(243,239,230,.16);box-shadow:inset 0 0 0 1.5px #f3efe6;color:#f3efe6}
.gx-row{display:flex;align-items:center;gap:10px;margin:10px 2px}.gx-row label{width:84px;font-size:12px;opacity:.85;display:flex;align-items:center;gap:6px}.gx-row output{width:62px;text-align:right;font-size:12px;opacity:.9;font-variant-numeric:tabular-nums}
.gx-row input[type=range]{flex:1;accent-color:#f3efe6;height:28px}
.gx-tabs{display:flex;gap:6px;margin-bottom:10px}.gx-tabs .gx-b{flex:1;height:34px}
.gx-pal{display:grid;grid-template-columns:repeat(8,1fr);gap:6px}.gx-pal i{aspect-ratio:1;border-radius:9px;border:2px solid transparent;box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)}.gx-pal i.on{border-color:#fff}
.gx-wm{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 8px;padding:10px 12px;border:0;border-radius:14px;background:rgba(255,255,255,.07);color:inherit;text-align:left;font:13px system-ui}.gx-wm.on{background:rgba(243,239,230,.16);box-shadow:inset 0 0 0 1.5px #f3efe6}.gx-wm b{display:block;font-size:14px;margin-bottom:2px}.gx-wm small{display:block;opacity:.65;font-size:11px;line-height:1.3}
.gx-h{margin:10px 2px 6px;font-size:11px;opacity:.6;letter-spacing:.5px;text-transform:uppercase}
.gx-wheel{display:block;margin:0 auto 8px;width:220px;height:220px;touch-action:none}
.gx-hex{display:flex;align-items:center;gap:8px;margin-top:4px}.gx-hex input[type=text]{flex:1;height:38px;padding:0 12px;border-radius:12px;border:1px solid rgba(255,255,255,.2);background:rgba(0,0,0,.35);color:#fff;font:600 15px ui-monospace,monospace;letter-spacing:1px;text-transform:uppercase}
/* v62: tampilan elegan */
@keyframes gxIn{from{opacity:0;transform:translateY(-6px) scale(.985)}to{opacity:1;transform:none}}
.gx{color:#f4f1ea}
.gx-top{left:10px;right:10px;padding:5px;gap:2px;background:rgba(14,14,16,.7);backdrop-filter:blur(18px) saturate(1.5);-webkit-backdrop-filter:blur(18px) saturate(1.5);border:1px solid rgba(255,255,255,.08);border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.32),inset 0 1px 0 rgba(255,255,255,.05)}
.gx-b{background:transparent;color:rgba(244,241,234,.9);border-radius:11px;transition:background .15s,color .15s,box-shadow .15s}
.gx-top .gx-b{min-width:34px;height:38px;padding:0 6px}
.gx-b:active{background:rgba(255,255,255,.12)}
.gx-b.on{background:rgba(244,241,234,.14);color:#fff;box-shadow:inset 0 0 0 1px rgba(244,241,234,.38)}
.gx-top .gx-b.cap{flex-direction:column;gap:2px;min-width:42px;padding:0 4px}.gx-b.cap small{font-size:8.5px;font-weight:600;line-height:1;letter-spacing:.2px;opacity:.72;white-space:nowrap}
.gx-b.ok,.gx-top .gx-b.ok{background:#f4f1ea;color:#141414;padding:0 12px;font-weight:700;font-size:12.5px;letter-spacing:.1px;box-shadow:0 2px 12px rgba(0,0,0,.25)}
.gx-b.warn{background:#d9342b;color:#fff}
.gx-dv{flex:none;width:1px;height:20px;margin:0 2px;background:rgba(255,255,255,.12)}
.gx-msg{top:calc(env(safe-area-inset-top,0px) + 62px);padding:7px 14px;background:rgba(14,14,16,.78);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.08);font-weight:500;letter-spacing:.1px}
.gx-panel{left:10px;right:10px;top:calc(env(safe-area-inset-top,0px) + 60px);padding:14px;background:rgba(18,18,20,.84);backdrop-filter:blur(20px) saturate(1.4);-webkit-backdrop-filter:blur(20px) saturate(1.4);border:1px solid rgba(255,255,255,.08);border-radius:20px;box-shadow:0 18px 44px rgba(0,0,0,.45);animation:gxIn .18s ease-out}
.gx-h{margin:2px 2px 10px;font-size:10.5px;font-weight:600;letter-spacing:1.1px;opacity:.5}
.gx-note{margin:6px 2px 0;font-size:11.5px;line-height:1.4;opacity:.55}
.gx-tile,.gx-nz{background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(255,255,255,.06);transition:background .15s}
.gx-tile.on,.gx-nz.on{background:rgba(244,241,234,.12);box-shadow:inset 0 0 0 1.5px #f4f1ea;color:#fff}
.gx-row input[type=range]{-webkit-appearance:none;appearance:none;background:transparent}
.gx-row input[type=range]::-webkit-slider-runnable-track{height:4px;border-radius:4px;background:rgba(255,255,255,.18)}
.gx-row input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:20px;height:20px;margin-top:-8px;border-radius:50%;background:#f4f1ea;box-shadow:0 2px 8px rgba(0,0,0,.4)}
.gx-row input[type=range]::-moz-range-track{height:4px;border-radius:4px;background:rgba(255,255,255,.18)}
.gx-row input[type=range]::-moz-range-thumb{width:20px;height:20px;border:0;border-radius:50%;background:#f4f1ea}
.gx-row output{width:auto;min-width:46px;padding:4px 8px;border-radius:999px;background:rgba(255,255,255,.08);text-align:center}
.gx-wms{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.gx-wm{position:relative;flex-direction:column;align-items:flex-start;gap:8px;margin:0;padding:12px;border-radius:16px;background:rgba(255,255,255,.05);box-shadow:inset 0 0 0 1px rgba(255,255,255,.06);transition:background .15s,box-shadow .15s}
.gx-wm i{display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.08)}
.gx-wm b{font-size:13.5px;font-weight:650;margin:0}
.gx-wm small{font-size:11px;line-height:1.38;opacity:.6}
.gx-wm.on{background:rgba(244,241,234,.12);box-shadow:inset 0 0 0 1.5px #f4f1ea}.gx-wm.on i{background:#f4f1ea;color:#141414}
.gx-wm.on::after{content:"";position:absolute;top:13px;right:13px;width:8px;height:8px;border-radius:50%;background:#f4f1ea}
.gx-h.gx-h2{margin-top:16px}
.gx-spr{position:absolute;right:12px;top:calc(env(safe-area-inset-top,0px) + 74px);width:84px;height:84px;border-radius:50%;border:2px solid rgba(255,255,255,.9);background:#e5252a;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font:800 12px/1 system-ui,sans-serif;letter-spacing:.06em;box-shadow:0 8px 24px rgba(0,0,0,.35);pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent}
.gx .gx-spr{background:#e5252a!important;color:#fff!important;text-transform:uppercase!important;border:2px solid rgba(255,255,255,.9)!important;padding:0!important;min-height:0!important}.gx .gx-spr.on{background:#b5161b!important}
.gx .gx-row input[type=range]::-webkit-slider-runnable-track{height:6px;border-radius:6px;background:linear-gradient(90deg,#f3efe6 var(--p,50%),rgba(255,255,255,.16) var(--p,50%))}.gx .gx-row input[type=range]::-webkit-slider-thumb{width:24px;height:24px;margin-top:-9px;border:3px solid #1d2230;box-shadow:0 0 0 2px #f3efe6,0 3px 10px rgba(0,0,0,.45)}.gx .gx-row input[type=range]::-moz-range-progress{height:6px;border-radius:6px;background:#f3efe6}.gx .gx-row input[type=range]::-moz-range-track{height:6px}
.gx .gx-lock{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:12px 14px!important;margin:4px 0 6px;border-radius:16px;border:1px solid rgba(255,255,255,.14)!important;background:rgba(255,255,255,.05)!important;color:#fff!important;text-align:left;min-height:0!important}.gx .gx-lock.on{border-color:#e5252a!important;background:rgba(229,37,42,.14)!important}
.gx-lk-t{display:flex;flex-direction:column;gap:3px}.gx-lk-t b{font-size:15px}.gx-lk-t small{font-size:11px;opacity:.7;letter-spacing:.03em}.gx-lock.on .gx-lk-t small{opacity:1;color:#ff8f8f}
.gx-tg{position:relative;flex:none;width:74px;height:36px;border-radius:999px;background:rgba(255,255,255,.18);transition:background .2s}.gx-tg i{position:absolute;top:3px;left:3px;width:30px;height:30px;border-radius:50%;background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.4);transition:left .2s}.gx-tg em{position:absolute;top:0;right:10px;line-height:36px;font:800 12px/36px system-ui,sans-serif;font-style:normal;opacity:.85}
.gx-lock.on .gx-tg{background:#e5252a}.gx-lock.on .gx-tg i{left:41px}.gx-lock.on .gx-tg em{right:auto;left:10px;opacity:1}
.gx-ht{position:absolute;right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 28px);display:flex;flex-direction:column;gap:8px;pointer-events:auto}.gx-ht[hidden]{display:none}.gx .gx-hb{width:50px;height:50px;border-radius:50%;border:1px solid rgba(255,255,255,.25)!important;background:rgba(27,32,44,.78)!important;color:#fff!important;display:flex;align-items:center;justify-content:center;padding:0!important;min-height:0!important;box-shadow:0 6px 18px rgba(0,0,0,.3);touch-action:none;-webkit-user-select:none;user-select:none;backdrop-filter:blur(8px)}.gx .gx-hb.rs{width:42px;height:42px;align-self:center;background:rgba(243,239,230,.92)!important;color:#111!important}.gx .gx-hb.on{background:#e5252a!important;transform:scale(.93)}
.gx-spr small{text-transform:none;font-weight:600;font-size:10px;opacity:.8;letter-spacing:0}.gx-spr.on{background:#b5161b;transform:scale(.93)}.gx-spr[hidden],.gx-aim[hidden]{display:none}
.gx-aim{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px 0 0 -10px;border:2px solid #fff;border-radius:50%;box-shadow:0 0 0 1.5px rgba(0,0,0,.55);pointer-events:none}.gx-aim:after{content:'';position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px 0 0 -2px;border-radius:50%;background:#fff}`;
export function sprayBar(S, o) {                         // o: {onPaste, onClose, onChange, closeArmed}
  if (!(document.getElementById && document.getElementById('gx-css'))) { const st = document.createElement('style'); st.id = 'gx-css'; st.textContent = GX_CSS; ((document.head || document.body).appendChild(st)); }
  if (document.body.classList) document.body.classList.add('gxon', 'spraying');
  const el = document.createElement('div'); el.className = 'gx'; const top = document.createElement('div'), msg = document.createElement('div'), panel = document.createElement('div');
  top.className = 'gx-top'; msg.className = 'gx-msg'; panel.className = 'gx-panel'; panel.hidden = true; msg.style.display = 'none';
  const spr = document.createElement('button'), aim = document.createElement('div'); spr.className = 'gx-spr'; spr.innerHTML = '<b>SEMPROT</b><small>tahan</small>'; aim.className = 'gx-aim'; spr.hidden = aim.hidden = true;   // v68: Gerak HP: bidik titik tengah, tahan untuk menyemprot
  const sprOn = v => { spr.classList.toggle('on', v); if (o.onSpray) o.onSpray(v); };
  spr.addEventListener('pointerdown', e => { e.preventDefault(); try { spr.setPointerCapture(e.pointerId); } catch { } sprOn(true); }); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => spr.addEventListener(n, () => { if (spr.classList.contains('on')) sprOn(false); }));
  const ht = document.createElement('div'); ht.className = 'gx-ht'; ht.hidden = !o.onHeight;   // v75: naik/turun kamera saja (karakter tetap di tanah), tahan untuk bergerak; ⟲ = kembali ke tinggi mata
  [['up', '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>', 1], ['rs', '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>', 'reset'], ['dn', '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>', -1]].forEach(([k, ic, v]) => {
    const b = document.createElement('button'); b.className = 'gx-hb ' + k; b.innerHTML = ic; b.title = v === 'reset' ? 'Kamera kembali normal' : v > 0 ? 'Kamera naik' : 'Kamera turun';
    if (v === 'reset') b.addEventListener('click', e => { e.preventDefault(); if (o.onHeight) o.onHeight('reset'); });
    else { b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { } b.classList.add('on'); if (o.onHeight) o.onHeight(v); });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(n => b.addEventListener(n, () => { if (b.classList.contains('on')) { b.classList.remove('on'); if (o.onHeight) o.onHeight(0); } })); }
    ht.append(b); });
  el.append(top, msg, panel, aim, spr, ht);
  let shown = false, open = null, tab = 'palet', hsv = rgb2hsv(...hex2rgb(S.color)), msgT = 0, syncUR = () => { };
  const say = t => { msg.textContent = t; msg.style.display = t ? 'block' : 'none'; clearTimeout(msgT); if (t) msgT = setTimeout(() => { msg.style.display = 'none'; }, 3800); };
  const mk = (tag, cls, html, f) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (f) e.onclick = f; return e; };
  function drawTop() {
    top.textContent = '';
    const close = mk('button', 'gx-b' + (o.closeArmed ? ' warn' : ''), svg('x'), () => o.onClose && o.onClose()); close.title = o.closeArmed ? 'Buang & keluar' : 'Selesai';
    const hand = mk('button', 'gx-b' + (S.mode === 'hand' ? ' on' : ''), svg('hand'), () => { S.end(); S.mode = S.mode === 'hand' ? 'pen' : 'hand'; say(S.mode === 'hand' ? 'Mode tangan: geser jari untuk menoleh & naik-turun' : 'Mode gambar: geser jari untuk melukis'); drawTop(); }); hand.title = 'Tangan: geser kamera';
    const undoB = mk('button', 'gx-b', svg('undo'), () => { if (!S.undo()) say('Tidak ada yang di-undo.'); build(); drawTop(); }); undoB.title = 'Undo'; undoB.disabled = !S.strokes.length;
    const redoB = mk('button', 'gx-b', svg('redo'), () => { S.redoIt(); build(); drawTop(); }); redoB.title = 'Redo'; redoB.disabled = !S.redo.length;
    syncUR = () => { undoB.disabled = !S.strokes.length; redoB.disabled = !S.redo.length; };
    const menu = mk('button', 'gx-b' + (open && open !== 'stab' && open !== 'wmode' ? ' on' : ''), svg('menu'), () => toggle('menu')); menu.title = 'Menu';
    const stb = mk('button', 'gx-b cap' + (open === 'stab' ? ' on' : ''), svg('stab', 20) + '<small>' + (S.stab ? 'Stabil ' + S.stab : 'Stabil') + '</small>', () => toggle('stab')); stb.title = 'Stabilizer';
    const wmb = mk('button', 'gx-b cap' + (open === 'wmode' ? ' on' : ''), svg(S.wmode === 'cepat' ? 'fast' : 'near', 20) + '<small>' + WMODES[S.wmode].name + '</small>', () => toggle('wmode')); wmb.title = 'Mode tajam: ' + WMODES[S.wmode].title + ' · Kamera: ' + CMODES[S.cmode].title;
    shown = S.dirty();
    const ok = mk('button', 'gx-b ok', S.busy ? '…' : svg('ok', 18) + '<span>' + (S.dirty() ? 'Simpan' : 'Selesai') + '</span>', async () => { if (S.busy) return; if (!S.dirty()) { if (o.onClose) o.onClose(); return; } say('Mengirim…'); drawTop(); say(await S.paste()); drawTop(); if (o.onPaste) o.onPaste(); });
    top.append(close, mk('i', 'gx-dv'), undoB, redoB, mk('i', 'gx-dv'), menu, stb, wmb, hand, mk('span', 'gx-sp'), ok);
    spr.hidden = aim.hidden = S.cmode !== 'hp';
    if (o.onChange) o.onChange();
  }
  function toggle(n) { open = open === n ? null : n; build(); drawTop(); }
  function slider(label, icon, min, max, step, val, fmt, set) {
    const r = mk('div', 'gx-row'), lb = mk('label', '', (icon ? svg(icon, 16) : '') + label), inp = document.createElement('input'), out = mk('output', '', fmt(val));
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = val; const fill = () => inp.style.setProperty('--p', ((Number(inp.value) - min) / ((max - min) || 1) * 100).toFixed(1) + '%'); fill(); inp.oninput = () => { const v = Number(inp.value); set(v); out.textContent = fmt(v); fill(); }; r.append(lb, inp, out); return r;
  }
  function build() {
    panel.textContent = ''; panel.hidden = !open; if (!open) return;
    if (open === 'stab') { panel.append(mk('div', 'gx-h', 'Stabilizer'), slider('Kekuatan', '', 0, 10, 1, S.stab, v => v ? String(v) : 'Mati', v => { S.setStab(v); drawTop(); }), mk('div', 'gx-note', 'Mati = cat keluar tepat di ujung kaleng. Makin besar = garis makin halus, ujung goresan sedikit menyusul jari.')); return; }
    if (open === 'wmode') {                                              // pilih cara membuat garis tajam
      const g = mk('div', 'gx-wms'), gc = mk('div', 'gx-wms'); panel.append(mk('div', 'gx-h', 'Mode tajam'), g, mk('div', 'gx-h gx-h2', 'Kamera'), gc);
      Object.keys(WMODES).forEach(k => { const m = WMODES[k]; g.append(mk('button', 'gx-wm' + (S.wmode === k ? ' on' : ''), '<i>' + svg(k === 'cepat' ? 'fast' : 'near', 20) + '</i><b>' + m.title + '</b><small>' + m.sub + '</small>', () => { S.setWmode(k); say('Mode tajam: ' + m.title); build(); drawTop(); })); });
      Object.keys(CMODES).forEach(k => { const m = CMODES[k]; gc.append(mk('button', 'gx-wm' + (S.cmode === k ? ' on' : ''), '<i>' + svg(k === 'hp' ? 'phone' : 'lock', 20) + '</i><b>' + m.title + '</b><small>' + m.sub + '</small>', async () => { const ok = await S.setCmode(k); say(ok ? 'Kamera: ' + m.title : 'Gerak HP tidak tersedia di HP ini.'); build(); drawTop(); })); });
      return;
    }
    if (open === 'dist') {                                               // v76: atur jarak semprot
      const g = mk('div', 'gx-wms'); panel.append(mk('div', 'gx-h', 'Jarak semprot'), g);
      [['def', 'Default', 'Seperti biasa: dekat = tipis tajam, jauh = lebar & makin pudar.'], ['sens', 'Sensitivitas jarak', 'Jauh tetap tebal, baru tipis kalau jauh sekali. Atur seberapa peka di bawah.']].forEach(([k, n, sub]) =>
        g.append(mk('button', 'gx-wm' + (S.dmode === k ? ' on' : ''), '<i>' + svg('near', 20) + '</i><b>' + n + '</b><small>' + sub + '</small>', () => { S.dmode = k; say('Jarak: ' + n); build(); })));
      if (S.dmode === 'sens') panel.append(slider('Sensitivitas', '', 0, 100, 5, Math.round(S.dsens * 100), v => v + '%', v => { S.dsens = v / 100; }), mk('div', 'gx-note', '100% = sama dengan default. Makin kecil = dari jauh semprotan tetap kecil & tebal (0% = jarak tak berpengaruh).'));
      const lk = mk('button', 'gx-lock' + (S.dlock ? ' on' : ''), '<span class="gx-lk-t"><b>Kunci jarak</b><small>' + (S.dlock ? 'AKTIF · dikunci ' + S.dlockT.toFixed(1) + ' m' : 'MATI · ketuk untuk menyalakan') + '</small></span><span class="gx-tg"><i></i><em>' + (S.dlock ? 'ON' : 'OFF') + '</em></span>', () => { S.dlock = !S.dlock; if (S.dlock && S.lastT) S.dlockT = Math.round(Math.max(.3, Math.min(5, S.lastT)) * 10) / 10; say(S.dlock ? 'Jarak dikunci ' + S.dlockT.toFixed(1) + ' m' : 'Kunci jarak mati'); build(); drawTop(); });
      panel.append(mk('div', 'gx-h gx-h2', 'Kunci jarak'), lk);
      if (S.dlock) panel.append(slider('Dikunci di', '', .3, 5, .1, S.dlockT, v => Number(v).toFixed(1) + ' m', v => { S.dlockT = v; const t = lk.querySelector('small'); if (t) t.textContent = 'AKTIF · dikunci ' + Number(v).toFixed(1) + ' m'; }));
      panel.append(mk('div', 'gx-note', 'Kunci ON = semprotan selalu seperti dari jarak itu, mau maju atau mundur. Berlaku di mode Dekat. Refresh halaman = kembali default.'));
      return;
    }
    if (open === 'menu') {
      const g = mk('div', 'gx-tools'), tile = (icon, name, f, off) => { const b = mk('button', 'gx-tile', icon + '<span>' + name + '</span>', f); b.disabled = !!off; g.append(b); };
      tile(svg(S.tool, 26), 'Alat', () => toggle('tool'));
      tile('<span class="gx-sw" style="background:' + S.color + '"></span>', 'Warna', () => toggle('color'));
      tile(svg('near', 26), S.dlock ? 'Jarak 🔒' : 'Jarak', () => toggle('dist'));
      tile('<span style="font-size:24px;line-height:26px">' + (SFX.on ? '🔊' : '🔇') + '</span>', SFX.on ? 'Suara on' : 'Suara off', () => { SFX.set(!SFX.on); if (SFX.on) { const st = SFX.test(); say('Efek suara nyala · tes bunyi kocok (audio: ' + (st === 'running' ? 'aktif' : st) + ')'); } else say('Efek suara mati'); build(); });
      const G = o.guide;
      if (G) { tile(svg('pic', 26), 'Panduan', () => G.press()); if (G.has()) tile(svg('eye', 26), G.seen() ? 'Sembunyikan' : 'Tampilkan', () => { G.eye(); build(); }); }
      panel.append(g); return;
    }
    if (open === 'tool') {
      const g = mk('div', 'gx-tools'); Object.keys(TOOLS).forEach(k => g.append(mk('button', 'gx-tile' + (S.tool === k ? ' on' : ''), svg(k, 26) + '<span>' + TOOLS[k].name + '</span>', () => { S.setTool(k); build(); drawTop(); })));
      panel.append(g);
      if (S.tool === 'pilox') {                                           // pilihan tipe semprot, tiap kartu = preview goresan pelan -> kencang
        const lum = (c => c[0] * .3 + c[1] * .59 + c[2] * .11)(hex2rgb(S.color)); let grp = '', nz = null;
        NOZ_KEYS.forEach(k => { const N = NOZ[k]; if (N.grp !== grp) { grp = N.grp; panel.append(mk('div', 'gx-h', 'Cap · ' + grp)); nz = mk('div', 'gx-noz'); panel.append(nz); }
          const b = mk('button', 'gx-nz' + (S.noz === k ? ' on' : ''), '<canvas width="120" height="48"></canvas><span>' + N.name + '</span><small>' + N.lo + '–' + N.hi + ' cm' + (N.est ? ' *' : '') + '</small>', () => { S.setNoz(k); build(); drawTop(); }); const cv = b.firstChild, cg = cv && cv.getContext && cv.getContext('2d');
          if (cg) { const st = demoStroke(k, Math.max(1.6, Math.min(22, N.def / PPM * 100 * .9)), 120, 48); st.color = lum > 70 ? S.color : '#f2f2ea'; drawStroke(cg, st, 0); } nz.append(b); });
        panel.append(mk('div', 'gx-note', '* lebar perkiraan (tidak tertulis di gambar sumber)'));
      }
      if (VARS[S.tool]) { const vg = mk('div', 'gx-noz'); Object.entries(VARS[S.tool]).forEach(([k, n]) => { const b = mk('button', 'gx-nz' + (S.variant[S.tool] === k ? ' on' : ''), '<canvas width="120" height="48"></canvas><span>' + n + '</span>', () => { S.setVariant(k); build(); }), cv = b.firstChild, cg = cv && cv.getContext && cv.getContext('2d');
          if (cg) { const st = demoVar(S.tool, k), c = hex2rgb(S.color); if (c[0] * .3 + c[1] * .59 + c[2] * .11 > 70) st.color = S.color; drawStroke(cg, st, 0); } vg.append(b); }); panel.append(vg); }
      const T = S.range(); panel.append(
        slider('Ukuran / jarak', '', T.min, T.max, S.tool === 'pilox' ? .1 : 1, S.size, v => (v / PPM * 100).toFixed(1) + ' cm', v => { S.setSize(v); }),
        slider('Opasitas', '', 5, 100, 1, Math.round(S.alpha * 100), v => v + '%', v => S.setAlpha(v / 100)));
      if (S.tool === 'pilox') panel.append(slider('Kecepatan', '', 0, 100, 1, Math.round(S.speed * 100), v => v ? v + '%' : 'mati', v => S.setSpeed(v / 100)), mk('div', 'gx-note', 'Pelan = selebar cap · makin kencang makin tipis. Tahan = cat menumpuk lalu meleleh sampai lantai.'));
      return;
    }
    const tabs = mk('div', 'gx-tabs'); [['palet', 'Palet'], ['roda', 'Roda warna']].forEach(([k, n]) => tabs.append(mk('button', 'gx-b' + (tab === k ? ' on' : ''), n, () => { tab = k; build(); }))); panel.append(tabs);
    const hexIn = document.createElement('input'), sw = mk('span', 'gx-sw'); sw.style.background = S.color;
    const apply = h => { if (S.setColor(h)) { hsv = rgb2hsv(...hex2rgb(S.color)); sw.style.background = S.color; hexIn.value = S.color.toUpperCase(); const dot = top.querySelector && top.querySelector('.gx-sw'); if (dot) dot.style.background = S.color; } };
    if (tab === 'palet') {
      const pal = mk('div', 'gx-pal'); PALETTE.forEach(h => { const i = mk('i', S.color === h ? 'on' : '', '', () => { apply(h); build(); }); i.style.background = h; pal.append(i); }); panel.append(pal);
      if (S.recent.length) { panel.append(mk('div', 'gx-h', 'Terakhir dipakai')); const rc = mk('div', 'gx-pal'); S.recent.forEach(h => { const i = mk('i', S.color === h ? 'on' : '', '', () => { apply(h); build(); }); i.style.background = h; rc.append(i); }); panel.append(rc); }
    } else {
      const cv = document.createElement('canvas'); cv.className = 'gx-wheel'; cv.width = cv.height = 440; panel.append(cv); makeWheel(cv, () => hsv, v => { hsv = v; apply(rgb2hex(...hsv2rgb(v[0], v[1], v[2]))); hsv = v; }).draw();
    }
    const hx = mk('div', 'gx-hex'); hexIn.type = 'text'; hexIn.maxLength = 7; hexIn.value = S.color.toUpperCase(); hexIn.placeholder = '#RRGGBB'; hexIn.setAttribute('autocapitalize', 'characters'); hexIn.setAttribute('autocomplete', 'off');
    hexIn.oninput = () => { if (hexOk(hexIn.value)) { apply(normHex(hexIn.value)); } };
    hexIn.onchange = () => { if (hexOk(hexIn.value) && tab === 'roda') build(); };
    hx.append(sw, hexIn); panel.append(mk('div', 'gx-h', 'Kode warna (hex)'), hx);
  }
  // roda warna: cincin hue + kotak saturasi/kecerahan
  function makeWheel(cv, get, set) {
    const W = cv.width, c = W / 2, R = c - 6, r = R - W * .115, q = r * .68;
    function draw() {
      const g = cv.getContext('2d'), [h, s, v] = get(); g.clearRect(0, 0, W, W); g.lineWidth = R - r + 1;
      for (let a = 0; a < 360; a++) { g.beginPath(); g.strokeStyle = `hsl(${a},100%,50%)`; g.arc(c, c, (R + r) / 2, (a - 1) * Math.PI / 180, (a + 1) * Math.PI / 180); g.stroke(); }
      g.fillStyle = `hsl(${h},100%,50%)`; g.fillRect(c - q, c - q, q * 2, q * 2);
      let gr = g.createLinearGradient(c - q, 0, c + q, 0); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(c - q, c - q, q * 2, q * 2);
      gr = g.createLinearGradient(0, c - q, 0, c + q); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(c - q, c - q, q * 2, q * 2);
      const ha = h * Math.PI / 180, hx = c + Math.cos(ha) * (R + r) / 2, hy = c + Math.sin(ha) * (R + r) / 2, sx = c - q + s * q * 2, sy = c - q + (1 - v) * q * 2;
      [[hx, hy, 15], [sx, sy, 13]].forEach(([x, y, rad]) => { g.beginPath(); g.arc(x, y, rad, 0, 6.283); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke(); g.lineWidth = 2; g.strokeStyle = '#0009'; g.stroke(); });
    }
    let mode = null;
    const at = e => { const b = cv.getBoundingClientRect(), k = W / Math.max(1, b.width); return [(e.clientX - b.left) * k - c, (e.clientY - b.top) * k - c]; };
    const upd = e => { const [x, y] = at(e), cur = get(); let n = cur;
      if (mode === 'h') n = [(Math.atan2(y, x) * 180 / Math.PI + 360) % 360, cur[1], cur[2]];
      else if (mode === 'sv') n = [cur[0], Math.max(0, Math.min(1, (x + q) / (2 * q))), Math.max(0, Math.min(1, 1 - (y + q) / (2 * q)))];
      set(n); draw(); };
    cv.addEventListener('pointerdown', e => { const [x, y] = at(e), d = Math.hypot(x, y); mode = d >= r - 4 ? 'h' : (Math.abs(x) <= q + 6 && Math.abs(y) <= q + 6 ? 'sv' : null); if (!mode) return; if (cv.setPointerCapture) cv.setPointerCapture(e.pointerId); upd(e); });
    cv.addEventListener('pointermove', e => { if (mode) upd(e); }); const end = () => { mode = null; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    return { draw };
  }
  S.onStroke = () => { if (!shown) drawTop(); else syncUR(); };   // Undo aktif seketika saat goresan dimulai; Redo mati karena goresan baru menghapus daftar redo
  drawTop(); document.body.appendChild(el);
  return { el, say, redraw: drawTop, closePanel: () => { if (open) { open = null; build(); drawTop(); } }, destroy: () => { S.onStroke = null; el.remove(); if (document.body.classList) document.body.classList.remove('spraying'); if (document.body.classList) document.body.classList.remove('gxon'); clearTimeout(msgT); }, contains: t => el.contains(t) };
}
