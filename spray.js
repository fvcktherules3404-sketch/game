// spray.js - melukis LANGSUNG di tembok 3D (gaya VR): jari di layar = sinar ke tembok = semprotan pilox.
// Dipakai outdoor.js. Tidak bergantung THREE. Bagian murni (geometri sinar, partikel, kotak) diuji di Node.
// Skala piksel tembok = skala server: PPM piksel per meter (24 m = 4096 px). Goresan disimpan sebagai titik berseed
// (deterministik), jadi tampilan layar, undo, dan PNG yang dikirim ke server selalu identik.
import { splitBox } from './wall.js?v=1';
export const PPM = 4096 / 24;
export const BRUSH = { Skinny: { r: 5, hard: 0, n: 6 }, Medium: { r: 12, hard: 0, n: 12 }, Fat: { r: 26, hard: 0, n: 22 }, Outline: { r: 6, hard: 1, n: 9 } };   // r = jari-jari semprot (px tembok)
export const COLORS = { Hitam: '#111', Putih: '#fff', Merah: '#e0201b', Oranye: '#ff7a00', Kuning: '#ffd400', 'Hijau neon': '#39ff14', 'Hijau tua': '#0b6b3a', Tosca: '#14c8b4', 'Biru langit': '#4fb6ff', Kobalt: '#1f4fd8', Ungu: '#7a2fd0', Magenta: '#e8159a', Coklat: '#7a4a21', Abu: '#888' };
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = r => { let s = 0; for (let i = 0; i < 4; i++) s += r(); return (s - 2) / 0.58; };
// satu titik semprot -> array datar [x,y,q, x,y,q, ...] (urutan pemakaian rng harus tetap agar deterministik)
export function dabParticles(s, p, r) {
  const k = BRUSH[s.cap], out = [];
  for (let j = 0; j < p[2]; j++) { const rr = k.hard ? Math.sqrt(r()) * k.r * 0.5 : Math.abs(gauss(r)) * k.r * 0.5, an = r() * 6.283, q = k.hard ? 1.6 : 1 + r() * 1.6; out.push(p[0] + Math.cos(an) * rr, p[1] + Math.sin(an) * rr, q); }
  return out;
}
export const alphaOf = s => s.a * (BRUSH[s.cap].hard ? 1 : 0.55);
export function fillParticles(c, s, arr) { c.fillStyle = s.color; c.globalAlpha = alphaOf(s); for (let i = 0; i < arr.length; i += 3) { c.beginPath(); c.arc(arr[i], arr[i + 1], arr[i + 2], 0, 6.283); c.fill(); } c.globalAlpha = 1; }
export function replayStroke(c, s) { const r = rng(s.seed); s.pts.forEach(p => fillParticles(c, s, dabParticles(s, p, r))); }
// ---- sinar kamera -> bidang tembok ----
export function camDir(yaw, pitch) { const cp = Math.cos(pitch); return [Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp]; }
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
// kotak pembatas semua goresan (px tembok), dipotong ke ukuran tembok; null bila kosong
export function strokeBox(strokes, W, H) {
  let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
  strokes.forEach(s => { const r = BRUSH[s.cap].r * 1.8 + 3; s.pts.forEach(p => { a = Math.min(a, p[0] - r); b = Math.min(b, p[1] - r); c = Math.max(c, p[0] + r); d = Math.max(d, p[1] + r); }); });
  if (a > c) return null; a = Math.max(0, Math.floor(a)); b = Math.max(0, Math.floor(b)); c = Math.min(W, Math.ceil(c)); d = Math.min(H, Math.ceil(d));
  return c - a >= 2 && d - b >= 2 ? { x: a, y: b, w: c - a, h: d - b } : null;
}
async function toBlob(strokes, box) {                   // render ulang goresan ke PNG (turunkan resolusi bila lebih dari 340 KB)
  let sc = 1;
  for (let i = 0; i < 6; i++) {
    const cv = document.createElement('canvas'); cv.width = Math.max(2, Math.round(box.w * sc)); cv.height = Math.max(2, Math.round(box.h * sc)); const g = cv.getContext('2d');
    g.setTransform(sc, 0, 0, sc, -box.x * sc, -box.y * sc); strokes.forEach(s => replayStroke(g, s));
    const b = await new Promise(r => cv.toBlob(r, 'image/png')); if (b && b.size <= 340000) return b; sc *= .72;
  }
  throw new Error('Gambar terlalu besar, kurangi goresan.');
}
// ---- pengendali goresan untuk satu tembok. sink = {dab(arr, stroke), reset()} menggambar ke lapisan draf 3D ----
export function createSpray(o) {
  const S = { cap: 'Medium', color: '#e0201b', alpha: 1, strokes: [], redo: [], cur: null, drip: 0, busy: false }, W = o.W, H = o.H;
  const add = (p) => { const arr = dabParticles(S.cur, p, S.cur.r); S.cur.pts.push(p); o.sink.dab(arr, S.cur); };
  S.begin = (px, py) => { S.cur = { cap: S.cap, color: S.color, a: S.alpha, seed: Math.random() * 4e9 | 0, pts: [] }; S.cur.r = rng(S.cur.seed); S.strokes.push(S.cur); S.redo = []; add([px, py, BRUSH[S.cap].n]); clearInterval(S.drip); S.drip = setInterval(() => { if (!S.cur) return; const l = S.cur.pts[S.cur.pts.length - 1]; add([l[0], l[1] + 1.4, 2]); }, 90); };   // tahan jari = menetes
  S.move = (px, py) => {
    if (!S.cur) return; const l = S.cur.pts[S.cur.pts.length - 1], k = BRUSH[S.cur.cap], st = k.r * .35, dd = Math.hypot(px - l[0], py - l[1]), steps = Math.max(1, Math.floor(dd / st));
    for (let i = 1; i <= steps; i++) add([l[0] + (px - l[0]) * i / steps, l[1] + (py - l[1]) * i / steps, Math.max(2, Math.round(k.n * Math.min(1.5, st / Math.max(.5, dd / steps) * .8)))]);
  };
  S.end = () => { clearInterval(S.drip); S.drip = 0; if (S.cur) { delete S.cur.r; } S.cur = null; };
  const rebuild = () => { o.sink.reset(); S.strokes.forEach(s => { const r = rng(s.seed); s.pts.forEach(p => o.sink.dab(dabParticles(s, p, r), s)); }); };
  S.undo = () => { S.end(); const s = S.strokes.pop(); if (s) { S.redo.push(s); rebuild(); } return !!s; };
  S.redoIt = () => { const s = S.redo.pop(); if (s) { S.strokes.push(s); rebuild(); } return !!s; };
  S.discard = () => { S.end(); S.strokes = []; S.redo = []; o.sink.reset(); };
  S.dirty = () => S.strokes.length > 0;
  S.paste = async () => {                               // kirim ke server (maks 3 potong lebar), lalu kosongkan draf
    S.end(); const b = strokeBox(S.strokes, W, H); if (!b) return 'Belum ada gambar.'; const parts = splitBox(b); if (!parts) return 'Terlalu lebar (maks 3 potong).';
    S.busy = true;
    try { for (const p of parts) await o.wall.submit('graffiti', p, await toBlob(S.strokes, p)); await o.wall.sync();
      const t0 = Date.now(); while (Date.now() - t0 < 3000 && (o.wall.pieces || []).some(q => !(o.wall.imgs && o.wall.imgs.get(q.id)))) await new Promise(r => setTimeout(r, 120));   // tunggu gambar baru termuat agar tak berkedip
      await new Promise(r => setTimeout(r, o.settleMs == null ? 650 : o.settleMs)); S.strokes = []; S.redo = []; o.sink.reset(); return 'Tertempel ✔'; }
    catch (e) { return e.message + (e.retryMs ? ` (${Math.ceil(e.retryMs / 1000)} dtk)` : ''); } finally { S.busy = false; }
  };
  return S;
}
// ---- bilah alat (DOM) ----
export function sprayBar(S, o) {                         // o: {say?, onPaste, onClose, onChange}
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;right:0;bottom:208px;z-index:55;pointer-events:none;font:13px system-ui;color:#fff';
  const msg = document.createElement('div'); msg.style.cssText = 'margin:0 8px 6px;display:inline-block;background:#000b;padding:4px 8px;border-radius:6px;pointer-events:none';
  const row1 = document.createElement('div'), row2 = document.createElement('div'); [row1, row2].forEach(r => { r.style.cssText = 'pointer-events:auto;overflow-x:auto;white-space:nowrap;padding:3px 6px;background:#1c1c1ccc'; });
  el.append(msg, row1, row2);
  const say = t => { msg.textContent = t; msg.style.display = t ? 'inline-block' : 'none'; };
  const btn = (t, f, on) => { const b = document.createElement('button'); b.textContent = t; b.style.cssText = 'background:' + (on ? '#555' : '#333') + ';color:#fff;border:1px solid ' + (on ? '#fff' : '#555') + ';border-radius:8px;padding:8px 10px;margin:2px;font:inherit'; b.onclick = () => { f(); draw(); }; return b; };
  function draw() {
    row1.textContent = ''; row2.textContent = '';
    Object.keys(BRUSH).forEach(k => row1.append(btn(k, () => { S.cap = k; }, S.cap === k)));
    row1.append(btn('↶', () => { if (!S.undo()) say('Tidak ada yang di-undo.'); }), btn('↷', () => S.redoIt()), btn('Opasitas ' + Math.round(S.alpha * 100) + '%', () => { S.alpha = S.alpha > .5 ? .4 : 1; }));
    row1.append(btn(S.busy ? '…' : 'TEMPEL', async () => { if (S.busy) return; say('Mengirim…'); say(await S.paste()); draw(); if (o.onPaste) o.onPaste(); }), btn(S.dirty() && o.closeArmed ? 'BUANG & KELUAR' : 'SELESAI', () => o.onClose()));
    Object.entries(COLORS).forEach(([n, h]) => { const d = document.createElement('span'); d.title = n; d.style.cssText = 'display:inline-block;width:28px;height:28px;border-radius:50%;margin:3px;vertical-align:middle;background:' + h + ';border:2px solid ' + (S.color === h ? '#fff' : '#666'); d.onclick = () => { S.color = h; draw(); }; row2.append(d); });
    if (o.onChange) o.onChange();
  }
  draw(); document.body.appendChild(el);
  return { el, say, redraw: draw, destroy: () => el.remove(), contains: t => el.contains(t) };
}
