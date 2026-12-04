// wall.js - klien dinding (API, cache gambar, penggabung lapisan). Tanpa 3D, bisa dipakai editor dan outdoor.js.
export const WALL_API = 'https://fvck-wall.gooletok.workers.dev';
export function deviceId() {
  let d = ''; try { d = localStorage.getItem('fvck.dev') || ''; } catch (e) {}
  if (!/^[A-Za-z0-9-]{8,48}$/.test(d)) {
    d = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
    try { localStorage.setItem('fvck.dev', d); } catch (e) {}
  }
  return d;
}
const ERR = { 400: 'Gambar tidak valid.', 403: 'Perangkat diblokir / asal tidak diizinkan.', 409: 'Dinding penuh.', 413: 'Gambar terlalu besar.', 415: 'Format harus PNG/WEBP.', 423: 'Dinding sedang dikunci admin.', 429: 'Terlalu sering, tunggu sebentar.' };
export function createWall(id, api = WALL_API) {
  const w = { id, W: 0, H: 0, rev: 0, pieces: [], imgs: new Map(), subs: [] };
  w.onChange = fn => w.subs.push(fn);
  const emit = () => w.subs.forEach(f => f());
  let q = [], busy = 0;
  function load(p) {                                   // muat gambar bertahap, maks 6 paralel
    if (w.imgs.has(p.id)) return; w.imgs.set(p.id, null); q.push(p); pump();
  }
  function pump() {
    while (busy < 6 && q.length) {
      const p = q.shift(), im = new Image(); busy++; im.crossOrigin = 'anonymous';
      im.onload = () => { w.imgs.set(p.id, im); busy--; emit(); pump(); };
      im.onerror = () => { w.imgs.delete(p.id); busy--; pump(); };
      im.src = api + '/v1/img/' + p.id;
    }
  }
  w.sync = async function () {
    const r = await fetch(`${api}/v1/walls/${id}/manifest?rev=${w.rev}`); if (!r.ok) throw new Error('manifest ' + r.status);
    const j = await r.json(); if (j.same) return false;
    w.rev = j.rev; w.W = j.W; w.H = j.H;
    w.pieces = j.pieces.map(a => ({ seq: a[0], id: a[1], kind: a[2], x: a[3], y: a[4], w: a[5], h: a[6], rot: a[7], t: a[8] }));
    w.pieces.forEach(load); emit(); return true;
  };
  let timer = 0;
  w.start = (ms = 25000) => { w.stop(); w.sync().catch(() => {}); timer = setInterval(() => w.sync().catch(() => {}), ms); };
  w.stop = () => { clearInterval(timer); timer = 0; };
  // Gambar semua lapisan yang beririsan dengan jendela dinding (wx0,wy0,ww,wh) ke ctx berukuran (cw,ch). Urut seq = bawah ke atas.
  w.drawInto = function (ctx, wx0, wy0, ww, wh, cw, ch) {
    const sx = cw / ww, sy = ch / wh;
    for (const p of w.pieces) {
      if (!visibleBox(p, wx0, wy0, ww, wh)) continue;
      const im = w.imgs.get(p.id); if (!im) continue;
      ctx.save(); ctx.translate((p.x + p.w / 2 - wx0) * sx, (p.y + p.h / 2 - wy0) * sy);
      if (p.rot) ctx.rotate(p.rot * Math.PI / 180);
      ctx.drawImage(im, -p.w * sx / 2, -p.h * sy / 2, p.w * sx, p.h * sy); ctx.restore();
    }
  };
  w.submit = async function (kind, box, blob) {
    const png = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(',')[1]); f.onerror = no; f.readAsDataURL(blob); });
    const r = await fetch(`${api}/v1/walls/${id}/pieces`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Device': deviceId() }, body: JSON.stringify({ kind, x: box.x, y: box.y, w: box.w, h: box.h, rot: box.rot || 0, png }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(ERR[r.status] || j.error || 'Gagal ' + r.status); e.status = r.status; e.retryMs = j.retryMs; throw e; }
    return j;
  };
  return w;
}
// Fungsi murni (mudah diuji): irisan kotak lapisan dengan jendela (abaikan rotasi: pakai lingkaran luar bila rot != 0)
export function visibleBox(p, x0, y0, ww, wh) {
  let { x, y, w, h } = p;
  if (p.rot) { const d = Math.hypot(w, h), cx = x + w / 2, cy = y + h / 2; x = cx - d / 2; y = cy - d / 2; w = h = d; }
  return x < x0 + ww && x + w > x0 && y < y0 + wh && y + h > y0;
}
// Bounding box goresan -> potongan kolom <= maxW (maks 3), satuan dinding
export function splitBox(b, maxW = 2048, maxParts = 3) {
  const n = Math.ceil(b.w / maxW); if (n > maxParts) return null;
  const pw = Math.ceil(b.w / n), out = [];
  for (let i = 0; i < n; i++) out.push({ x: b.x + i * pw, y: b.y, w: Math.min(pw, b.w - i * pw), h: b.h });
  return out;
}
