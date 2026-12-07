// painter.js - editor grafiti pilox (overlay layar penuh). openPainter({wall, focusX, setPaused, toast, onClose})
// Dibuat dari paint-test.html; 'wall' = createWall('outdoor') yang sudah berjalan (lihat outdoor.js).
import { splitBox } from './wall.js?v=2';
const CSS = `html,body{margin:0;height:100%;background:#111;color:#fff;font:13px system-ui;overflow:hidden;touch-action:none}
#v{position:absolute;inset:0 0 96px 0;width:100%;height:calc(100% - 96px);touch-action:none}
#bar{position:absolute;left:0;right:0;bottom:0;height:96px;background:#1c1c1c;padding:6px;box-sizing:border-box;overflow-x:auto;white-space:nowrap}
button{background:#333;color:#fff;border:1px solid #555;border-radius:8px;padding:8px 10px;margin:2px}button.on{border-color:#fff;background:#555}
.c{display:inline-block;width:26px;height:26px;border-radius:50%;border:2px solid #666;margin:3px;vertical-align:middle}.c.on{border-color:#fff}
#msg{position:absolute;top:6px;left:6px;background:#000a;padding:4px 8px;border-radius:6px}`.replace(/html,body\{[^}]*\}/, '').replace(/#v\{/, '.pt canvas{').replace(/#bar\{/, '.pt .bar{').replace(/#msg\{/, '.pt .msg{');
export function openPainter(o) {
  if (!o || !o.wall) { if (o && o.toast) o.toast('Dinding belum siap'); return; }
  const ov = document.createElement('div'); ov.className = 'pt'; ov.style.cssText = 'position:fixed;inset:0;z-index:70;background:#111;color:#fff;font:13px system-ui;touch-action:none';
  ov.innerHTML = '<style>' + CSS + '</style><canvas></canvas><div class="msg">memuat…</div><div class="bar"></div>'; document.body.append(ov);
  const v = ov.querySelector('canvas'), msg = ov.querySelector('.msg'), bar = ov.querySelector('.bar');
  if (o.setPaused) o.setPaused(true);
  function close() { alive = false; ov.remove(); if (o.setPaused) o.setPaused(false); if (o.onClose) o.onClose(); }

const wall = o.wall, W = 4096, H = 768, cx = v.getContext('2d');
const draft = document.createElement('canvas'); draft.width = W; draft.height = H; const dx = draft.getContext('2d');
const CAPS = { Skinny: { r: 3, hard: 0, n: 5 }, Medium: { r: 8, hard: 0, n: 10 }, Fat: { r: 16, hard: 0, n: 18 }, Outline: { r: 5, hard: 1, n: 8 } };
const COL = { Hitam:'#111', Putih:'#fff', Merah:'#e0201b', Oranye:'#ff7a00', Kuning:'#ffd400', 'Hijau neon':'#39ff14', 'Hijau tua':'#0b6b3a', Tosca:'#14c8b4', 'Biru langit':'#4fb6ff', Kobalt:'#1f4fd8', Ungu:'#7a2fd0', Magenta:'#e8159a', Coklat:'#7a4a21', Abu:'#888' };
let cap = 'Medium', color = '#e0201b', alpha = 1, mode = 'draw', strokes = [], redo = [], cur = null, V = { x: 0, y: 0, s: 0.25 };
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = r => { let s = 0; for (let i = 0; i < 4; i++) s += r(); return (s - 2) / 0.58; };
function dab(c, s, p, i, r) {                           // satu titik semprot (deterministik dari seed + indeks)
  const k = CAPS[s.cap]; c.fillStyle = s.color; c.globalAlpha = s.a * (k.hard ? 1 : 0.55);
  const n = p[2]; for (let j = 0; j < n; j++) { const rr = k.hard ? Math.sqrt(r()) * k.r * 0.5 : Math.abs(gauss(r)) * k.r * 0.5, an = r() * 6.283, q = k.hard ? 1.6 : 1 + r() * 1.6; c.beginPath(); c.arc(p[0] + Math.cos(an) * rr, p[1] + Math.sin(an) * rr, q, 0, 6.283); c.fill(); }
}
function drawStroke(c, s) { const r = rng(s.seed); s.pts.forEach((p, i) => dab(c, s, p, i, r)); c.globalAlpha = 1; }
function rebuild() { dx.clearRect(0, 0, W, H); strokes.forEach(s => drawStroke(dx, s)); }
function brick() { cx.fillStyle = '#6b3b2a'; cx.fillRect(0, 0, v.width, v.height); cx.strokeStyle = '#00000033'; const b = 40 * V.s * 2; if (b > 6) for (let y = 0; y < v.height; y += b) { cx.beginPath(); cx.moveTo(0, y); cx.lineTo(v.width, y); cx.stroke(); } }
function render() {
  const d = devicePixelRatio || 1; if (v.width != v.clientWidth * d) { v.width = v.clientWidth * d; v.height = v.clientHeight * d; }
  brick(); cx.save(); cx.setTransform(V.s * d, 0, 0, V.s * d, -V.x * V.s * d, -V.y * V.s * d);
  cx.fillStyle = '#6b3b2a'; cx.fillRect(0, 0, W, H); cx.fillStyle = '#ffffff08';
  for (let y = 0; y < H; y += 24) for (let x = (y / 24 % 2) * 40; x < W; x += 80) cx.fillRect(x, y, 78, 22);
  wall.drawInto(cx, 0, 0, W, H, W, H); cx.drawImage(draft, 0, 0); cx.restore();
}
let alive = true; const loop = () => { if (!alive) return; render(); requestAnimationFrame(loop); }; loop();
const toW = (px, py) => [px / V.s + V.x, py / V.s + V.y];
function zoomAt(f, px, py) { const [wx, wy] = toW(px, py); V.s = Math.min(6, Math.max(0.1, V.s * f)); V.x = wx - px / V.s; V.y = wy - py / V.s; }
const P = new Map(); let pinch = null, dwell = 0;
v.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.15 : 0.87, e.offsetX, e.offsetY); }, { passive: false });
v.addEventListener('pointerdown', e => {
  v.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (P.size == 2) { cur = null; const [a, b] = [...P.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; return; }
  if (mode == 'draw' && P.size == 1) { const [x, y] = toW(e.offsetX, e.offsetY); cur = { cap, color, a: alpha, seed: Math.random() * 4e9 | 0, pts: [[x, y, CAPS[cap].n]] }; strokes.push(cur); redo = []; drawStroke(dx, { ...cur, pts: cur.pts }); startDwell(); }
});
v.addEventListener('pointermove', e => {
  const o = P.get(e.pointerId); if (!o) return; P.set(e.pointerId, [e.offsetX, e.offsetY]);
  if (P.size == 2 && pinch) { const [a, b] = [...P.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; zoomAt(d / pinch.d, m[0], m[1]); V.x -= (m[0] - pinch.m[0]) / V.s; V.y -= (m[1] - pinch.m[1]) / V.s; pinch = { d, m }; return; }
  if (mode == 'hand' && P.size == 1) { V.x -= (e.offsetX - o[0]) / V.s; V.y -= (e.offsetY - o[1]) / V.s; return; }
  if (cur) { const [x, y] = toW(e.offsetX, e.offsetY), l = cur.pts[cur.pts.length - 1], k = CAPS[cur.cap], st = k.r * 0.35, dd = Math.hypot(x - l[0], y - l[1]); const steps = Math.max(1, Math.floor(dd / st));
    for (let i = 1; i <= steps; i++) cur.pts.push([l[0] + (x - l[0]) * i / steps, l[1] + (y - l[1]) * i / steps, Math.max(2, Math.round(k.n * Math.min(1.5, st / Math.max(0.5, dd / steps) * 0.8)))]);
    rebuildSoon(); startDwell(); }
});
let rb = 0; const rebuildSoon = () => { if (!rb) rb = requestAnimationFrame(() => { rb = 0; rebuild(); }); };
function startDwell() { clearInterval(dwell); dwell = setInterval(() => { if (!cur) return clearInterval(dwell); const l = cur.pts[cur.pts.length - 1]; cur.pts.push([l[0], l[1] + 1.4, 2]); rebuildSoon(); }, 90); }   // tahan = menetes
const up = e => { P.delete(e.pointerId); if (P.size < 2) pinch = null; if (!P.size) { cur = null; clearInterval(dwell); } };
v.addEventListener('pointerup', up); v.addEventListener('pointercancel', up);
function bbox() { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; strokes.forEach(s => { const r = CAPS[s.cap].r * 1.2; s.pts.forEach(p => { a = Math.min(a, p[0] - r); b = Math.min(b, p[1] - r); c = Math.max(c, p[0] + r); d = Math.max(d, p[1] + r); }); }); a = Math.max(0, Math.floor(a)); b = Math.max(0, Math.floor(b)); c = Math.min(W, Math.ceil(c)); d = Math.min(H, Math.ceil(d)); return c > a && d > b ? { x: a, y: b, w: c - a, h: d - b } : null; }
async function toBlob(box) { let sc = 1; for (let i = 0; i < 6; i++) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(box.w * sc)); c.height = Math.max(1, Math.round(box.h * sc)); c.getContext('2d').drawImage(draft, box.x, box.y, box.w, box.h, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, 'image/png')); if (b.size <= 350000) return b; sc *= 0.75; } throw new Error('Gambar terlalu besar'); }
async function paste() {
  const b = bbox(); if (!b) return say('Belum ada gambar.'); const parts = splitBox(b); if (!parts) return say('Terlalu lebar (maks 3 potong).');
  try { say('Mengirim…'); for (const p of parts) await wall.submit('graffiti', p, await toBlob(p)); strokes = []; redo = []; rebuild(); await wall.sync(); say('Tertempel ✔'); setTimeout(close, 700); }
  catch (e) { say(e.message + (e.retryMs ? ` (${Math.ceil(e.retryMs / 1000)} dtk)` : '')); }
}
const say = t => msg.textContent = t;
function ui() {
  bar.innerHTML = ''; const add = (t, f, on) => { const b = document.createElement('button'); b.textContent = t; if (on) b.className = 'on'; b.onclick = () => { f(); ui(); }; bar.append(b); };
  Object.keys(CAPS).forEach(k => add(k, () => cap = k, cap == k)); add('✋', () => mode = mode == 'hand' ? 'draw' : 'hand', mode == 'hand'); add('+', () => zoomAt(1.3, v.clientWidth / 2, v.clientHeight / 2)); add('−', () => zoomAt(0.77, v.clientWidth / 2, v.clientHeight / 2));
  add('Undo', () => { const s = strokes.pop(); if (s) redo.push(s); rebuild(); }); add('Redo', () => { const s = redo.pop(); if (s) strokes.push(s); rebuild(); }); add('TEMPEL', paste); add('TUTUP', close); add('Opasitas ' + Math.round(alpha * 100) + '%', () => alpha = alpha > 0.5 ? 0.4 : 1); bar.append(document.createElement('br'));
  Object.entries(COL).forEach(([n, h]) => { const d = document.createElement('span'); d.className = 'c' + (color == h ? ' on' : ''); d.style.background = h; d.title = n; d.onclick = () => { color = h; ui(); }; bar.append(d); });
}
ui(); wall.onChange(() => alive && say('Lapisan: ' + wall.pieces.length)); V.s = Math.min(1, v.clientWidth / 1400); V.x = Math.max(0, Math.min(W - v.clientWidth / V.s, (o.focusX || 0) - v.clientWidth / V.s / 2)); V.y = 0; say('Siap. Dua jari = zoom/geser.');


}
