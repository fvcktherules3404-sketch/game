// wallbake.js - lapisan grafiti "dipanggang": tiap lapisan diunduh + dibuka di luar thread utama (createImageBitmap), digambar SEKALI ke kanvas
// tembok sesuai urutan, lalu langsung dilepas dari memori. Dulu setiap gambar selesai dimuat, seluruh lapisan tembok digambar ulang dari nol
// (O(n^2), >500 MB gambar terbuka di HP) = lag + kedip. Tembok baru ditampilkan setelah utuh; pembangunan ulang memakai kanvas belakang.
import { WALL_API, visibleBox } from './wall.js?v=7';
const NET = 14, DEC = 5, AHEAD = 16, AHEAD_DEC = 4, FIRST_SHOW = 8000;   // unduhan bersamaan (file kecil); gambar TERBUKA bersamaan (besar di memori); antrean ke depan per tembok; batas tunggu tampilan pertama (ms)

export function createBaker({ mkCv, makeTiles, PPM, api = WALL_API }) {
  const pend = new Map();                                 // id -> {sf, st, blob, im, n}; st 0 mengunduh, 1 terunduh, 2 membuka, 3 siap digambar, 4 gagal
  const count = f => { let n = 0; pend.forEach(e => { if (f(e)) n++; }); return n; };
  const free = e => { if (e.im && e.im.close && !e.own) e.im.close(); e.im = e.blob = null; };
  const fail = e => { e.st = 4; e.next = Date.now() + 1500 * e.n; };
  const open = b => typeof createImageBitmap === 'function' ? createImageBitmap(b)
    : new Promise((ok, no) => { const im = new Image(), u = URL.createObjectURL(b); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = no; im.src = u; });
  function get(e, id) { e.st = 0; e.n++; fetch(api + '/v1/img/' + id).then(r => { if (!r.ok) throw new Error('img ' + r.status); return r.blob(); }).then(b => { if (pend.get(id) === e) { e.blob = b; e.st = 1; } }).catch(() => fail(e)); }
  function dec(e, id) { e.st = 2; open(e.blob).then(im => { if (pend.get(id) !== e) { if (im.close) im.close(); return; } e.im = im; e.blob = null; e.st = 3; }, () => fail(e)); }
  function want(sf, p, near) {                            // near = sebentar lagi digambar: boleh dibuka
    let e = pend.get(p.id);
    if (!e) { const own = sf.wall.imgs.get(p.id); if (own && own !== true) { pend.set(p.id, { sf, im: own, own: true, st: 3, n: 0 }); return; }      // lukisan sendiri yang baru ditempel: sudah ada di memori
      if (count(x => x.st === 0) >= NET) return; e = { sf, n: 0 }; pend.set(p.id, e); get(e, p.id); return; }
    if (e.st === 4 && e.n < 3 && Date.now() > e.next) get(e, p.id);
    else if (e.st === 1 && near && count(x => !x.own && (x.st === 2 || x.st === 3)) < DEC) dec(e, p.id);
  }
  const prefix = (done, ps) => { if (done.length > ps.length) return false; for (let i = 0; i < done.length; i++) if (done[i] !== ps[i].id) return false; return true; };
  const wipe = cs => cs.forEach(c => { c.ctx.setTransform(1, 0, 0, 1, 0, 0); c.ctx.clearRect(0, 0, c.cv.width, c.cv.height); });
  const state = sf => sf.bk || (sf.bk = { done: [], back: null, shown: false, t0: 0, idle: true });

  function plan(sf) {                                     // daftar lapisan berubah: cukup tambah di atas, atau bangun ulang di kanvas belakang
    const b = state(sf), ps = sf.wall ? sf.wall.pieces : [];
    if (!sf.base) { if (!ps.length && !(sf.wall && sf.wall.live)) return; sf.base = makeTiles(sf); sf.base.forEach(t => { t.mesh.visible = false; }); b.t0 = Date.now(); }
    const live = new Set(ps.map(p => p.id)); pend.forEach((e, id) => { if (e.sf === sf && !live.has(id)) { free(e); pend.delete(id); } });
    if (prefix(b.done, ps)) b.back = null;
    else if (!b.shown) { wipe(sf.base); b.done = []; }
    else if (!b.back || !prefix(b.back.done, ps)) b.back = { done: [], cvs: sf.base.map(t => { const cv = mkCv(t.cw, t.ch); return { cv, ctx: cv.getContext('2d') }; }) };
    b.idle = false;
  }
  function draw(sf, cvs, p, im) {
    sf.base.forEach((t, i) => { if (!visibleBox(p, t.wx0, 0, t.ww, sf.h * PPM)) return; const g = cvs ? cvs[i].ctx : t.ctx, k = t.cw / t.ww, ky = t.ch / (sf.h * PPM);
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); if (p.kind === 'erase') g.globalCompositeOperation = 'destination-out'; g.translate((p.x + p.w / 2 - t.wx0) * k, (p.y + p.h / 2) * ky); if (p.rot) g.rotate(p.rot * Math.PI / 180);
      g.drawImage(im, -p.w * k / 2, -p.h * ky / 2, p.w * k, p.h * ky); g.restore(); if (!cvs) t.up = true; });
  }
  const show = (sf, b) => { b.shown = true; sf.base.forEach(t => { t.up = true; t.reveal = true; }); };
  function finish(sf, b) {
    if (b.back) { sf.base.forEach((t, i) => { const o = t.cv; t.cv = b.back.cvs[i].cv; t.ctx = b.back.cvs[i].ctx; if (!t.over) t.tx.image = t.cv; o.width = o.height = 1; t.up = true; }); b.done = b.back.done; b.back = null; }
    b.now = null;
    if (!b.shown) show(sf, b); b.idle = true;
  }
  function step(sf, max) {                                // gambar maks `max` lapisan yang sudah siap; hasil: jumlah yang digambar
    const b = state(sf); if (b.idle || !sf.base) return 0; const ps = sf.wall.pieces; let n = 0;
    for (;;) {
      const tgt = b.back || b, i = tgt.done.length; if (i >= ps.length) { finish(sf, b); break; }
      for (let k = i; k < Math.min(ps.length, i + AHEAD); k++) want(sf, ps[k], k < i + AHEAD_DEC);
      const p = ps[i], e = pend.get(p.id); if (!e || e.st < 3 || (e.st === 4 && e.n < 3)) break;
      if (e.st === 3 && n >= max) break;
      if (e.st === 3) { draw(sf, b.back && b.back.cvs, p, e.im); n++; free(e); } pend.delete(p.id); tgt.done.push(p.id);
      sf.wall.imgs.set(p.id, true);                       // sudah tergambar (tidak perlu disimpan di memori)
    }
    if (!b.shown && b.done.length && Date.now() - b.t0 > FIRST_SHOW) show(sf, b);     // jaringan lambat: tampilkan yang sudah ada
    return n;
  }
  const hit = (r, t) => r && r[1] > t.wx0 && r[0] < t.wx0 + t.ww;
  function overlay(sf) {                                  // goresan langsung pemain lain + pratinjau penghapus: di kanvas terpisah, hanya potongan yang kena
    const w = sf.wall; if (!sf.base || !w) return; const lr = w.live ? (w.liveRange || [-1e9, 1e9]) : null, pr = w.preview && w.previewRange ? w.previewRange() : null;
    sf.base.forEach(t => { const on = hit(lr, t) || hit(pr, t); if (on || t.over) { t.ov = on; t.up = true; if (w.live && !state(sf).shown && !w.pieces.length) show(sf, state(sf)); } });
  }
  function push(sf, t) {                                  // kirim 1 potongan ke GPU
    t.up = false; const w = sf.wall;
    if (t.ov) { if (!t.over) { t.over = mkCv(t.cw, t.ch); t.octx = t.over.getContext('2d'); } const g = t.octx, k = t.cw / t.ww, ky = t.ch / (sf.h * PPM);
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, t.cw, t.ch); g.drawImage(t.cv, 0, 0);
      for (const f of [w.live, w.preview]) if (f) { g.save(); g.setTransform(k, 0, 0, ky, -t.wx0 * k, 0); f(g); g.restore(); } t.tx.image = t.over; }
    else { if (t.over) { t.over.width = t.over.height = 1; t.over = t.octx = null; } t.tx.image = t.cv; }
    t.tx.needsUpdate = true; if (t.reveal) { t.reveal = false; t.mesh.visible = true; }
  }
  function upload(list) {                                 // maks 1 potongan per frame, bergiliran; tembok yang masih menerima lapisan menunggu selesai
    for (const sf of list) { const b = sf.bk; if (!sf.base || !b || !b.shown) continue; const t = sf.base.find(x => x.up && (b.idle || b.back || x.ov || x.reveal)); if (t) { push(sf, t); return true; } }
    return false;
  }
  return {
    plan, step, overlay, upload,
    busy: sf => !!(sf.bk && (!sf.bk.idle || (sf.base && sf.base.some(t => t.up)))),
    /* tepat setelah menempel: lapisan sendiri (sudah di memori) langsung tampil di frame ini, walau urutan server masih disusun ulang di belakang */
    flush(sf) {
      plan(sf); const b = state(sf); if (!sf.base) return; step(sf, 99);
      if (!b.idle && !b.back) b.back = { done: b.done.slice(), cvs: sf.base.map(t => { const cv = mkCv(t.cw, t.ch), ctx = cv.getContext('2d'); ctx.drawImage(t.cv, 0, 0); return { cv, ctx }; }) };   // lapisan orang lain di bawahnya belum terunduh
      if (!b.idle) for (const p of sf.wall.pieces) { const im = sf.wall.imgs.get(p.id); if (im && im !== true && !(b.now || (b.now = new Set())).has(p.id)) { b.now.add(p.id); draw(sf, null, p, im); } }
      if (!b.shown) show(sf, b); overlay(sf); sf.base.forEach(t => { if (t.up) push(sf, t); });
    },
    /* tembok ditinggalkan (VIP jauh / keluar outdoor): lepas gambar yang belum terpakai */
    release(sf) { pend.forEach((e, id) => { if (e.sf === sf) { free(e); pend.delete(id); } }); },
  };
}
