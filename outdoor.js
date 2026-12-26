// outdoor.js v6 - ROMBAK TOTAL mengikuti DENAH pemilik (gambar "Pemandangan gedung kota kota").
// Semua ukuran dibaca dari piksel denah (PX/PZ di bawah, 1 piksel = 2,24 cm), jadi mudah dicocokkan lagi ke gambar.
//   utara (atas)  : TEMBOK keliling (tembok grafiti = sisi utara, menghadap selatan)
//   kiri-atas     : area kopi (gerobak kopi, meja, meja panjang) berdinding, pintu masuk di dinding kanan-bawah
//   kiri-bawah    : lapangan sepakbola (futsal mini, 2 gawang), sisi kanannya = dinding barat toko
//   tengah-bawah  : toko (indoor). Dinding UTARA toko = "tampak tembok dari belakang" + pintu baja (sama dgn pintu di dalam toko)
//   kanan toko    : halaman timur, dinding TIMUR toko terlihat ("tampak samping toko"); rumah poster ditaruh di sini
//   sekeliling    : gedung-gedung kota tinggi di luar tembok ("pemandangan gedung kota")
// Peralihan v5 dipertahankan: cross-dissolve (tanpa layar hitam), jalan otomatis lewat pintu, kamera tak tembus bangunan,
// karakter dimasukkan ke scene outdoor, gerak berinersia.
// Antarmuka: createExt(ctx) -> {active, enter, leave, update, interact, render, afterRender, cross, resize, decorateStore, tryOn}
// ctx: {THREE, renderer, camera, cv, toast, setPrompt, setPaused, getPM, getPl, getCam, isFP, beep, animHuman, wallApi, tryOn, exitToStore, openPainter, openSticker}
import { PPM, TOOLS, drawStroke, camDir, rayDir, hitSurf, createSpray, sprayBar, distK, solidify, strokeBox } from './spray.js?v=66';
import { createGuide } from './guide.js?v=6';
import { createBaker } from './wallbake.js?v=1';
import { createDJScreen } from './djscreen.js?v=3';
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// ---- denah: piksel gambar -> meter (sumbu x = timur, z = selatan; utara = -z; pusat = tengah toko) ----
export const PXM = .0224, PX = x => (x - 882) * PXM, PZ = y => (y - 1024) * PXM;
export const WORLD = { L: PX(158), R: PX(1770), N: PZ(213), S: PZ(1349) };                           // tembok keliling (sisi dalam)
export const STORE = { x0: PX(525), x1: PX(1240), z0: PZ(680), z1: PZ(1349), h: 4.4 };               // bangunan toko (tampak luar)
export const COFFEE = { xR: PX(497), zStep: PZ(428), xCol: PX(315), zColB: PZ(628) };               // dinding area kopi
export const HOUSE = { x0: WORLD.R - 6.7, x1: WORLD.R, z0: -2.2, z1: 4.8, h: 5, doorZ: 1.3 };                   // rumah poster (tidak ada di denah; ditaruh di halaman timur)
export const F = { x0: WORLD.L + .25, x1: STORE.x0 - .25, z0: COFFEE.zColB + .1, z1: WORLD.S - .25,   // lapangan (bola dikurung di sini)
  cx: PX(341), half: 1.7, mouthS: PZ(1258), backS: PZ(1335), mouthN: PZ(730), backN: PZ(648), pen: PZ(1258) - 4.2 };   // gawang selatan = penalti
// ---- TEMBOK YANG BISA DILUKIS (semua tembok luar kecuali lapangan, rumah poster, kafe). id = id dinding di Worker (huruf kecil saja).
// ox,oz = ujung KIRI tembok dilihat dari depan; ux,uz = arah ke kanan; nx,nz = normal ke arah penonton; W,H = piksel di server (170,67 px/m).
const NX0 = COFFEE.xR + .125;
/* v84: AREA VIP (outdoor, terbuka) di belakang pojok AREA KOPI (barat laut), bentuk L: utara & barat tembok keliling.
   Tembok bata area kopi yang tidak bisa dilukis (utara & barat di pojok kopi) diganti PAGAR BESI (sama dengan pagar dekat pop-up),
   dengan CELAH KOSONG di sisi barat untuk masuk. Semua orang boleh masuk; melukis tembok VIP & memutar lagu di DJ SET khusus pembeli
   (pesanan dp/lunas). Tembok VIP memakai id "k-gstudio-vip-*" (Worker fvck-wall sudah mewajibkan token pembeli untuk awalan k-gstudio). */
export const VIP = { x0: WORLD.L - 14, x1: 4.8, z0: WORLD.N - 20, zb: -3, gz: [-16.4, -14.4], cw: WORLD.S - 2739 / PPM };   // gz = celah masuk di garis tembok barat; cw = ujung utara tembok lapangan barat (bisa dilukis)
export const DJ = { x: VIP.x0 + 6, z: VIP.z0 + 8.6 };                                   // titik berdiri di depan panggung DJ
/* PANGGUNG DJ: lantai setinggi .36 m; naik lewat tangga di samping kanan (timur). Yang bisa dipijak: tangga + jalur di belakang meja DJ */
export const STAGE = { x: DJ.x, z: DJ.z - 5.3, h: .36, st: [DJ.z - 6.35, DJ.z - 4.7] };          // st = rentang z tangga
export const floorY = (x, z) => { const dx = x - STAGE.x, dz = z - STAGE.z; if (dz < -2.2 || dz > .7) return 0; if (Math.abs(dx) <= 4) return STAGE.h; return dx > 4 && dx < 4.68 && z > STAGE.st[0] && z < STAGE.st[1] ? (dx < 4.34 ? .24 : .12) : 0; };
const VS = VIP.x1 - VIP.x0, VE = VIP.zb - VIP.z0, VW = WORLD.L - .5;
export const SURF = [
  { id: 'outdoor', name: 'TEMBOK UTARA', ox: NX0, oz: WORLD.N, ux: 1, uz: 0, nx: 0, nz: 1, W: 4845, H: 785, h: 4.6 },
  { id: 'east', name: 'TEMBOK TIMUR', ox: WORLD.R, oz: WORLD.N, ux: 0, uz: 1, nx: -1, nz: 0, W: 4342, H: 785, h: 4.6 },
  { id: 'south', name: 'TEMBOK SELATAN', ox: WORLD.R, oz: WORLD.S, ux: -1, uz: 0, nx: 0, nz: -1, W: 2026, H: 785, h: 4.6 },
  { id: 'back', name: 'TEMBOK BELAKANG TOKO', ox: STORE.x1, oz: STORE.z0, ux: -1, uz: 0, nx: 0, nz: -1, W: 2733, H: 751, h: STORE.h },
  { id: 'side', name: 'TEMBOK SAMPING TOKO', ox: STORE.x1, oz: STORE.z1, ux: 0, uz: -1, nx: 1, nz: 0, W: 2557, H: 751, h: STORE.h },
  // tembok yang mengelilingi LAPANGAN (muncul tombol 'grafiti' di samping 'pinalti'; ukuran harus sama dengan backend core.js)
  { id: 'fieldw', name: 'TEMBOK LAPANGAN BARAT', field: 1, ox: WORLD.L, oz: WORLD.S, ux: 0, uz: -1, nx: 1, nz: 0, W: 2739, H: 785, h: 4.6 },
  { id: 'fields', name: 'TEMBOK LAPANGAN SELATAN', field: 1, ox: STORE.x0, oz: WORLD.S, ux: -1, uz: 0, nx: 0, nz: -1, W: 1403, H: 785, h: 4.6 },
  { id: 'fielde', name: 'TEMBOK LAPANGAN TIMUR', field: 1, ox: STORE.x0, oz: STORE.z0, ux: 0, uz: 1, nx: -1, nz: 0, W: 2558, H: 751, h: STORE.h },
  // AREA VIP (khusus pembeli untuk melukis): tiap tembok <= 24 m
  ...[['k-gstudio-vip-n1', 'VIP · TEMBOK UTARA 1', VIP.x0, VIP.z0, 1, 0, 0, 1, VS / 2], ['k-gstudio-vip-n2', 'VIP · TEMBOK UTARA 2', VIP.x0 + VS / 2, VIP.z0, 1, 0, 0, 1, VS / 2],
    ['k-gstudio-vip-e', 'VIP · TEMBOK TIMUR', VIP.x1, VIP.z0, 0, 1, -1, 0, WORLD.N - .5 - VIP.z0],
    ['k-gstudio-vip-w1', 'VIP · TEMBOK BARAT 1', VIP.x0, VIP.zb, 0, -1, 1, 0, VE / 2], ['k-gstudio-vip-w2', 'VIP · TEMBOK BARAT 2', VIP.x0, VIP.zb - VE / 2, 0, -1, 1, 0, VE / 2],
    ['k-gstudio-vip-s', 'VIP · BALIK TEMBOK UTARA', VIP.x1, WORLD.N - .5, -1, 0, 0, -1, VIP.x1 - NX0],
    ['k-gstudio-vip-b', 'VIP · BALIK TEMBOK BARAT', VW, VIP.cw, 0, 1, -1, 0, VIP.zb - VIP.cw],
    ['k-gstudio-vip-bs', 'VIP · TEMBOK SELATAN', VW, VIP.zb, -1, 0, 0, -1, VW - VIP.x0]]
    .map(([id, name, ox, oz, ux, uz, nx, nz, len]) => ({ id, name, studio: 1, vip: 1, ox, oz, ux, uz, nx, nz, W: Math.floor(len * PPM), H: 785, h: 4.6 }))].map(w => ({ ...w, len: w.W / PPM }));
// area stiker (papan berdiri 1,2 x 1,8 m; 1024 x 1536 satuan, sama dengan papan kaca rumah poster). face: 's' = menghadap selatan, 'n' = utara
export const BOARDS = [{ id: 'stikera', x: -6, z: -12, face: 's' }, { id: 'stikerb', x: 12.2, z: -10.5, face: 's' }, { id: 'stikerc', x: 14.2, z: -3.6, face: 'n' },
  { id: 'k-gstudio-vip-s1', x: -14.5, z: -30, face: 's', vip: 1 }, { id: 'k-gstudio-vip-s2', x: -5.5, z: -23.5, face: 'n', vip: 1 },
  { id: 'k-gstudio-vip-s3', x: .4, z: -32.5, face: 's', vip: 1 }, { id: 'k-gstudio-vip-s4', x: -23.5, z: -9, face: 'n', vip: 1 }];   // VIP: khusus pembeli (awalan k-gstudio)
export const HX = 200;
const trk = (k, d, o) => { try { window.ftrEvent && window.ftrEvent(k, d, o); } catch (e) { } };   // pelacak aktivitas (ftr-track.js), aman kalau belum termuat
export const FENCE = { z: .6, gap: [10.6, 14.6] };                                           // pagar kawat pemisah area pop-up & area grafiti (celah 4 m)
export const STALL = { x0: 14.4, z0: 2, x1: WORLD.R, z1: WORLD.S };                          // pop-up di pojok tenggara
const inPop = p => p.x > STORE.x1 && p.z > FENCE.z;                                                                       // x awal interior rumah poster
export const DOOR_X = STORE.x1, DOOR_Z = 5.4;                                                                    // sumbu pintu toko (sama dengan pintu di dalam toko)
export const BOUNDS = { out: [WORLD.L + .4, WORLD.N + .4, WORLD.R - .4, WORLD.S - .4], house: [HX + .7, -4.3, HX + 11.3, 3.6] };
// --- fungsi murni (diuji di Node) ---
export const approach = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));      // pendekatan halus (tak bergantung fps)
/* kamera halus: arah pandang mengejar jari dengan pelan (tanpa lompatan titik sentuh), jarak dicari teliti lalu diperhalus (tidak bertingkat 10 cm) */
export function eyeTurn(e, yaw, pitch, dt, snap) { const d = yaw - e.y; if (snap || e.y === undefined || Math.abs(d) > 1.2) { e.y = e.y1 = yaw; e.p = e.p1 = pitch; } else { const a = 1 - Math.exp(-dt * 32); e.y1 += (yaw - e.y1) * a; e.p1 += (pitch - e.p1) * a; e.y += (e.y1 - e.y) * a; e.p += (e.p1 - e.p) * a; } return e; }
export function eyeDist(e, max, free, dt, snap) { let d = max; for (; d >= .3; d -= .1) if (free(d)) break; if (d < .3) d = .15; else if (d < max) { let a = d, b = d + .1; for (let i = 0; i < 6; i++) { const m = (a + b) / 2; if (free(m)) a = m; else b = m; } d = a; }
  e.d = snap || e.d === undefined ? d : e.d + (d - e.d) * (1 - Math.exp(-dt * (d < e.d ? 18 : 5))); return e.d; }
export const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const RECTS = m => [[WORLD.L + m, WORLD.N + m, WORLD.R - m, WORLD.S - m], [VIP.x0 + m, VIP.z0 + m, VIP.x1 - m, WORLD.N + .45], [VIP.x0 + m, WORLD.N - 1, WORLD.L + .45, VIP.zb - m]];
const RECT_P = RECTS(.4), RECT_C = RECTS(.25);
export const inRects = (R, x, z) => R.some(r => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3]);
export function clampOut(p) {                                                                  // batas gerak luar: halaman utama + area VIP (tembok & gerbang = tabrakan biasa)
  if (inRects(RECT_P, p.x, p.z)) return p; let bx = p.x, bz = p.z, bd = 1e9;
  for (const r of RECT_P) { const x = clamp(p.x, r[0], r[2]), z = clamp(p.z, r[1], r[3]), d = Math.hypot(x - p.x, z - p.z); if (d < bd) { bd = d; bx = x; bz = z; } }
  p.x = bx; p.z = bz; return p; }
export const inVip = p => (p.z < WORLD.N - .5 && p.z > VIP.z0 && p.x > VIP.x0 && p.x < VIP.x1) || (p.x < VW && p.x > VIP.x0 && p.z < VIP.zb && p.z > VIP.z0);
export function inBox(boxes, x, z, m = 0) { for (const [a, b, c, d] of boxes) if (x > a - m && x < c + m && z > b - m && z < d + m) return true; return false; }
export function inBoxH(boxes, x, y, z, m = 0) { for (const [a, b, c, d, h] of boxes) if (y < h + .25 && x > a - m && x < c + m && z > b - m && z < d + m) return true; return false; }   // kotak bertinggi h: kamera boleh lewat di atasnya
export function stepBall(b, dt) {
  b.vy -= 9.8 * dt; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
  if (b.y < .18) { b.y = .18; if (Math.abs(b.vy) > 1) b.vy = -b.vy * .55; else b.vy = 0; }
  const f = Math.pow(b.y <= .19 ? .3 : .85, dt); b.vx *= f; b.vz *= f;
  const inMouth = Math.abs(b.x - F.cx) < F.half && b.y < 2; let goal = false;
  if (inMouth && (b.z > F.mouthS - .1 || b.z < F.mouthN + .1)) goal = true;
  if (inMouth) { if (b.z > F.backS - .2) { b.z = F.backS - .2; b.vz = -Math.abs(b.vz) * .25; } if (b.z < F.backN + .2) { b.z = F.backN + .2; b.vz = Math.abs(b.vz) * .25; } }
  else { if (b.z > F.mouthS) { b.z = F.mouthS; b.vz = -Math.abs(b.vz) * .5; } if (b.z < F.mouthN) { b.z = F.mouthN; b.vz = Math.abs(b.vz) * .5; } }   // di luar mulut gawang: garis gawang jadi dinding
  if (b.x < F.x0) { b.x = F.x0; b.vx = Math.abs(b.vx) * .5; } if (b.x > F.x1) { b.x = F.x1; b.vx = -Math.abs(b.vx) * .5; }
  if (b.z < F.z0) { b.z = F.z0; b.vz = Math.abs(b.vz) * .5; } if (b.z > F.z1) { b.z = F.z1; b.vz = -Math.abs(b.vz) * .5; }
  return goal;
}
export function penaltyResult(aimX, power, keeperSide, rnd = Math.random) {   // aimX -1..1 (lebar gawang), power 0..1; keeperSide -1/0/1
  if (power < .15) return 'LEMAH'; if (Math.abs(aimX) > .92 || power > .98 && rnd() < .3) return 'MELEBAR';
  const side = aimX < -.3 ? -1 : aimX > .3 ? 1 : 0, saved = side === keeperSide && !(Math.abs(aimX) > .7 && power > .8 && rnd() < .35);   // level HARD: hanya tembakan pojok & kencang yang bisa lolos
  return saved ? 'DITEPIS' : 'GOL';
}
export function pickKeeperSide(aimX = 0, rnd = Math.random) { const side = aimX < -.3 ? -1 : aimX > .3 ? 1 : 0; return rnd() < .9 ? side : [-1, 0, 1].filter(v => v !== side)[rnd() < .5 ? 0 : 1]; }   // tebakan benar 90%
export const swipeSpeed = (dx, dy, ms) => clamp(Math.hypot(dx, dy) / Math.max(30, ms) / 2.2, 0, 1);   // px/ms -> 0..1
// geser layar (piksel) -> {aim:-1..1, power:0..1}; naik = tenaga
export function swipeAim(dx, dy, W = 160, H = 220) { return { aim: clamp(dx / W, -1, 1), power: clamp(-dy / H, 0, 1) }; }
// dorong keluar dari kotak padat [x0,z0,x1,z1] (lingkaran radius r)
export function pushOut(p, solids, r = .35) {
  for (const [a, b, c, d] of solids) { const nx = clamp(p.x, a, c), nz = clamp(p.z, b, d), dx = p.x - nx, dz = p.z - nz, dist = Math.hypot(dx, dz);
    if (dist < r) { if (dist > 1e-4) { p.x = nx + dx / dist * r; p.z = nz + dz / dist * r; } else { p.x = a - r; } } }
}

export function createExt(c) {
  const SURFS = SURF.map(w => ({ ...w })), T = c.THREE, ext = { active: false, tryOn: c.tryOn }, scene = new T.Scene(), cam = c.camera, W = WORLD;
  const st = { zone: 'out', camPos: null, ball: { x: F.cx + 1.2, z: -2.5, y: .18, vx: 0, vz: 0, vy: 0 }, ks: 0, score: { g: 0, s: 0, m: 0 }, scored: 0, vx: 0, vz: 0, fy: 0, fovKick: 0, baseFov: 75, doorOpen: 0, reveal: 0, revealTo: 0 };
  const pen = { active: false, state: 'aim', aim: 0, power: 0, drag: null, t: 0, res: '', side: 0, to: null, from: null, dive: 0 };
  const OUT_BG = 0xc9d9e8, IN_BG = 0x2a2522;
  scene.background = new T.Color(OUT_BG); scene.fog = new T.Fog(OUT_BG, 35, 190);
  // cahaya: ambient kuat + dua sinar berlawanan agar semua sisi bangunan terang (tidak ada sisi hitam)
  scene.add(new T.AmbientLight(0xffffff, 1.05)); scene.add(new T.HemisphereLight(0xe6f0ff, 0x6b665e, .6));
  const sun = new T.DirectionalLight(0xfff2dd, .6); sun.position.set(-30, 50, -35); scene.add(sun);
  const fill = new T.DirectionalLight(0xdfe8ff, .4); fill.position.set(30, 25, 40); scene.add(fill);
  const outG = new T.Group(), homeG = new T.Group(); scene.add(outG); scene.add(homeG); homeG.visible = false;
  const mat = (col, o = {}) => new T.MeshLambertMaterial(Object.assign({ color: col }, o));
  const basic = (o = {}) => new T.MeshBasicMaterial(o);
  const box = (w, h, d, col, x, y, z, p = outG) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(col)); m.position.set(x, y, z); p.add(m); return m; };
  const cyl = (rt, rb, h, col, x, y, z, p = outG, seg = 10) => { const m = new T.Mesh(new T.CylinderGeometry(rt, rb, h, seg), mat(col)); m.position.set(x, y, z); p.add(m); return m; };
  /* v87: objek statis digabung per bahan (tekstur sama = 1 mesh), yang polos jadi 1 mesh berwarna-verteks, garis jadi 1 LineSegments. Hanya untuk benda yang tidak pernah bergerak */
  function mergeStatic(list) {
    const L = { P: [], C: [] }, by = new Map(), v = new T.Vector3(), drop = [];
    list.forEach(o => { const m = o.material; if (!m || Array.isArray(m) || o.isInstancedMesh || o.children.length || o.renderOrder || o.userData.keep) return;
      if (o.isLine && !o.isLineSegments) { o.updateMatrix(); const a = o.geometry.attributes.position; for (let i = 0; i + 1 < a.count; i++) for (const k of [i, i + 1]) { v.fromBufferAttribute(a, k).applyMatrix4(o.matrix); L.P.push(v.x, v.y, v.z); L.C.push(m.color.r, m.color.g, m.color.b); } drop.push(o); return; }
      if (!o.isMesh || m.transparent || m.blending !== T.NormalBlending || !(m.isMeshLambertMaterial || m.isMeshBasicMaterial)) return;
      const plain = !m.map && !m.polygonOffset && !m.vertexColors, key = plain ? (m.isMeshLambertMaterial ? 'L' : 'B') : m.uuid; let e = by.get(key); if (!e) by.set(key, e = { m, plain, P: [], N: [], U: [], C: [], n: 0, objs: [] }); e.objs.push(o); });
    by.forEach(e => { if (e.objs.length < 2) return;
      e.objs.forEach(o => { o.updateMatrix(); const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.applyMatrix4(o.matrix); const a = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = o.material.color;
        for (let i = 0; i < a.count; i++) { e.P.push(a.getX(i), a.getY(i), a.getZ(i)); e.N.push(n.getX(i), n.getY(i), n.getZ(i)); if (e.plain) e.C.push(c.r, c.g, c.b); else e.U.push(u.getX(i), u.getY(i)); } g.dispose(); drop.push(o); });
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(e.P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(e.N, 3)); g.setAttribute(e.plain ? 'color' : 'uv', new T.Float32BufferAttribute(e.plain ? e.C : e.U, e.plain ? 3 : 2));
      const mm = new T.Mesh(g, e.plain ? (e.m.isMeshLambertMaterial ? mat(0xffffff, { vertexColors: true }) : basic({ vertexColors: true })) : e.m); mm.matrixAutoUpdate = false; outG.add(mm); });
    drop.forEach(o => { outG.remove(o); o.geometry.dispose(); });
    if (L.P.length) { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(L.P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(L.C, 3)); outG.add(new T.LineSegments(g, new T.LineBasicMaterial({ vertexColors: true }))); }
  }
  // ---------- kanvas / tekstur prosedural ----------
  let seed = 20261205; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const mkCv = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; };
  const paint = (w, h, fn) => { const cv = mkCv(w, h); fn(cv.getContext('2d'), w, h); return cv; };
  const toTex = (cv, rx = 1, ry = 1, rep = false) => { const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; if (rep || rx !== 1 || ry !== 1) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); } return t; };
  const tex = (w, h, fn) => toTex(paint(w, h, fn));
  const sign = (text, w, h, x, y, z, fg = '#f3efe6', bg = '#111', p = outG, ry = 0) => {
    const t = tex(512, Math.max(64, Math.round(512 * h / w)), (g, W2, H2) => { g.fillStyle = bg; g.fillRect(0, 0, W2, H2); g.fillStyle = fg; g.font = '900 ' + Math.round(H2 * .56) + 'px Impact,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W2 / 2, H2 / 2 + 3); });
    const m = new T.Mesh(new T.PlaneGeometry(w, h), basic({ map: t })); m.position.set(x, y, z); m.rotation.y = ry; p.add(m); return m; };
  const txt = (g, s, x, y, px, col, font = 'Impact,Arial Black,system-ui,sans-serif') => { g.font = '900 ' + px + 'px ' + font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };
  const solids = [], tall = [];                                     // solids = tabrakan pemain [x0,z0,x1,z1]; tall = juga tabrakan KAMERA [x0,z0,x1,z1,tinggi]
  const solidBox = (a, b, cc, d, h = 0) => { solids.push([a, b, cc, d]); if (h > 0) tall.push([a, b, cc, d, h]); };
  // kotak dengan UV dalam satuan "ubin meter" (satu bahan/tekstur bersama dipakai semua dinding, tanpa klon tekstur)
  const tbox = (w, h, d, tile, keep = []) => { const g = new T.BoxGeometry(w, h, d), uv = g.attributes && g.attributes.uv;                // keep = indeks sisi yang UV-nya dibiarkan 0..1 (sisi bertekstur khusus)
    if (uv && uv.setXY) { const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) if (!keep.includes(f)) for (let i = 0; i < 4; i++) { const k = f * 4 + i; uv.setXY(k, uv.getX(k) * dims[f][0] / tile, uv.getY(k) * dims[f][1] / tile); } uv.needsUpdate = true; } return g; };
  // ---------- tekstur dasar ----------
  const pavingCv = paint(256, 256, (g, W2) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const l = 150 + (rnd() * 14 | 0); g.fillStyle = `rgb(${l},${l + 2},${l + 6})`; g.fillRect(i * 128, j * 128, 128, 128); }
    for (let n = 0; n < 900; n++) { const l = rnd() < .5 ? 90 : 190; g.fillStyle = `rgba(${l},${l},${l},${rnd() * .12})`; g.fillRect(rnd() * W2, rnd() * W2, 1 + rnd() * 3, 1 + rnd() * 3); }
    g.strokeStyle = 'rgba(60,62,68,.7)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, W2 - 3, W2 - 3); g.beginPath(); g.moveTo(128, 0); g.lineTo(128, W2); g.moveTo(0, 128); g.lineTo(W2, 128); g.stroke(); });
  const paverCv = paint(128, 128, (g, W2) => { for (let r = 0; r < 4; r++) for (let q = 0; q < 4; q++) { g.fillStyle = `hsl(${12 + rnd() * 8},${34 + rnd() * 10}%,${38 + rnd() * 10}%)`; g.fillRect(q * 32 + (r % 2) * 16 - 16, r * 32 + 1, 30, 30); g.fillRect(q * 32 + (r % 2) * 16 + 112, r * 32 + 1, 30, 30); } });
  const brickCv = paint(256, 256, (g, W2) => { g.fillStyle = '#b7aa9b'; g.fillRect(0, 0, W2, W2); for (let r = 0; r < 8; r++) for (let x = -64; x < W2 + 64; x += 64) { g.fillStyle = `hsl(${10 + rnd() * 8},${40 + rnd() * 14}%,${40 + rnd() * 12}%)`; g.fillRect(x + (r % 2) * 32 + 2, r * 32 + 2, 60, 28); } });
  const plasterCv = paint(256, 256, (g, W2) => { g.fillStyle = '#e2ded6'; g.fillRect(0, 0, W2, W2); for (let n = 0; n < 500; n++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},${rnd() * .05})`; g.fillRect(rnd() * W2, rnd() * W2, 2, 2); } g.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < W2; y += 64) g.fillRect(0, y, W2, 2); });
  const winCv = (lit) => paint(512, 512, (g, W2) => { g.fillStyle = '#6a7078'; g.fillRect(0, 0, W2, W2); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const on = rnd() < lit, x = i * 128 + 22, y = j * 128 + 24;
      const gr = g.createLinearGradient(0, y, 0, y + 80); gr.addColorStop(0, on ? '#ffe9b0' : '#a9c1d6'); gr.addColorStop(1, on ? '#e0b070' : '#5d7790'); g.fillStyle = gr; g.fillRect(x, y, 84, 80); g.fillStyle = '#23272c'; g.fillRect(x + 40, y, 4, 80); g.fillRect(x, y + 38, 84, 4); } });
  const brickM = mat(0xffffff, { map: toTex(brickCv, 1, 1, true) }), plasterM = mat(0xffffff, { map: toTex(plasterCv, 1, 1, true) }), roofM = mat(0x2e2e32), capCol = 0x1f1f22;
  // tembok / gedung: kotak bertekstur bersama + tabrakan pemain + tabrakan kamera (tinggi h)
  function wall(x0, z0, x1, z1, h, m = brickM, cap = true) {
    const w = x1 - x0, d = z1 - z0, mesh = new T.Mesh(tbox(w, h, d, 2), m); mesh.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2); outG.add(mesh);
    if (cap) box(w + .1, .12, d + .1, capCol, (x0 + x1) / 2, h + .06, (z0 + z1) / 2); solidBox(x0, z0, x1, z1, h); return mesh; }
  function block(x0, z0, x1, z1, h, mats, keep) {                     // mats = [timur, barat, atap, atap, selatan, utara]; keep = sisi bertekstur khusus
    const w = x1 - x0, d = z1 - z0, m = new T.Mesh(tbox(w, h, d, 2, keep), mats); m.position.set((x0 + x1) / 2, h / 2, (z0 + z1) / 2); outG.add(m);
    box(w + .3, .3, d + .3, capCol, (x0 + x1) / 2, h + .15, (z0 + z1) / 2); solidBox(x0, z0, x1, z1, h); return m; }
  // etalase toko (kaca + kaos tergantung)
  const tee = (g, x, y, s, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - .22 * s, y); g.lineTo(x - .5 * s, y + .18 * s); g.lineTo(x - .38 * s, y + .38 * s); g.lineTo(x - .26 * s, y + .3 * s); g.lineTo(x - .26 * s, y + s); g.lineTo(x + .26 * s, y + s);
    g.lineTo(x + .26 * s, y + .3 * s); g.lineTo(x + .38 * s, y + .38 * s); g.lineTo(x + .5 * s, y + .18 * s); g.lineTo(x + .22 * s, y); g.quadraticCurveTo(x, y + .12 * s, x - .22 * s, y); g.closePath(); g.fill(); };
  const glassPane = (g, x, y, w, h, shirts, warm = ['#ffe6b8', '#a87a48']) => {
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, warm[0]); gr.addColorStop(1, warm[1]); g.fillStyle = gr; g.fillRect(x, y, w, h);
    if (shirts) { const cols = ['#f4f4f0', '#141414', '#6b7a3a', '#c9302c', '#f4f4f0', '#1f4fd8', '#141414']; g.fillStyle = '#3a3a3a'; g.fillRect(x + 8, y + h * .2, w - 16, 5); const n = Math.max(3, Math.floor(w / 78));
      for (let i = 0; i < n; i++) tee(g, x + (i + .5) * w / n, y + h * .2 + 6, 62, cols[i % cols.length]); }
    g.fillStyle = 'rgba(20,30,45,.22)'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(x + w * .15, y); g.lineTo(x + w * .45, y); g.lineTo(x + w * .2, y + h); g.lineTo(x, y + h); g.closePath(); g.fill();
    g.strokeStyle = '#0c0c0e'; g.lineWidth = 8; g.strokeRect(x, y, w, h); };
  // ---------- tanah ----------
  const plane = (w, d, x, y, z, m) => { const p = new T.Mesh(new T.PlaneGeometry(w, d), m); p.rotation.x = -Math.PI / 2; p.position.set(x, y, z); outG.add(p); return p; };
  plane(260, 220, 0, 0, -5, mat(0xffffff, { map: toTex(pavingCv, 260 / 4, 220 / 4) }));
  { const pv = (x0, z0, x1, z1) => plane(x1 - x0, z1 - z0, (x0 + x1) / 2, .02, (z0 + z1) / 2, mat(0xffffff, { map: toTex(paverCv, (x1 - x0) / 2, (z1 - z0) / 2), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    pv(W.L, W.N, COFFEE.xR, COFFEE.zStep); pv(W.L, COFFEE.zStep, COFFEE.xCol, COFFEE.zColB); }                      // lantai area kopi (bentuk L)
  // lapangan: karet hijau + garis (sumbu panjang = utara-selatan), 62 px per meter
  { const CW = W.S - COFFEE.zColB, CWx = STORE.x0 - W.L, k = 62;
    const t = tex(Math.round(CWx * k), Math.round(CW * k), (g, W2, H2) => { for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#2f8f3a' : '#37a044'; g.fillRect(0, i * H2 / 12, W2, H2 / 12 + 1); } g.strokeStyle = '#fff'; g.lineWidth = 5; const m = .2 * k;
      const X = x => (x - W.L) * k, Z = z => (z - COFFEE.zColB) * k; g.strokeRect(m, m, W2 - 2 * m, H2 - 2 * m); g.beginPath(); g.moveTo(m, Z(-.8)); g.lineTo(W2 - m, Z(-.8)); g.stroke(); g.beginPath(); g.arc(X(F.cx), Z(-.8), 1.5 * k, 0, 7); g.stroke();
      [[F.mouthS, -1], [F.mouthN, 1]].forEach(([mz, s]) => { g.strokeRect(X(F.cx - 2.7), Z(mz) + (s < 0 ? -3.2 * k : 0), 5.4 * k, 3.2 * k); g.strokeRect(X(F.cx - F.half), Z(mz) + (s < 0 ? -.6 * k : -.0), 2 * F.half * k, .6 * k); });
      g.fillStyle = '#fff'; g.beginPath(); g.arc(X(F.cx), Z(F.pen), 6, 0, 7); g.fill(); });
    plane(CWx, CW, (W.L + STORE.x0) / 2, .03, (COFFEE.zColB + W.S) / 2, basic({ map: t, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); }
  const gy = (x, z) => (x > W.L && x < STORE.x0 && z > COFFEE.zColB && z < W.S) ? .03 : (x < COFFEE.xR && z < COFFEE.zColB && (z < COFFEE.zStep || x < COFFEE.xCol)) ? .02 : 0;
  // ---------- langit ----------
  const skyT = tex(8, 256, (g, W2, H2) => { const gr = g.createLinearGradient(0, 0, 0, H2); gr.addColorStop(0, '#5f93cc'); gr.addColorStop(.45, '#9cc0e4'); gr.addColorStop(.5, '#dbe8f3'); gr.addColorStop(1, '#dbe8f3'); g.fillStyle = gr; g.fillRect(0, 0, W2, H2); });
  const sky = new T.Mesh(new T.SphereGeometry(260, 16, 12), basic({ map: skyT, side: T.BackSide, fog: false, depthWrite: false })); sky.renderOrder = -10; outG.add(sky);
  // ---------- pemandangan gedung kota di luar tembok ----------
  { const mats = [.3, .45, .2].map(l => mat(0xffffff, { map: toTex(winCv(l), 1, 1, true) })); let n = 0;
    const add = (cx, cz, w, d, h) => { const m = new T.Mesh(tbox(w, h, d, 16), mats[n++ % 3]); m.position.set(cx, h / 2, cz); outG.add(m); };
    for (const north of [true, false]) { let x = W.L - 34; while (x < W.R + 34) { const w = 9 + rnd() * 12, d = 9 + rnd() * 8, h = 14 + rnd() * 34, z = north ? (x + w > VIP.x0 - 2 && x < VIP.x1 + 2 ? VIP.z0 - 4 : W.N - 8) - d / 2 - rnd() * 6 : W.S + 8 + d / 2 + rnd() * 6; add(x + w / 2, z, w, d, h); x += w + 1 + rnd() * 3; } }
    for (const west of [true, false]) { let z = west ? VIP.z0 - 2 : W.N - 6; while (z < W.S + 6) { const w = 9 + rnd() * 8, d = 9 + rnd() * 12, h = 14 + rnd() * 34, x = west ? (z < VIP.zb + 1 ? VIP.x0 - 4 : W.L - 8) - w / 2 - rnd() * 6 : W.R + 8 + w / 2 + rnd() * 6; add(x, z + d / 2, w, d, h); z += d + 1 + rnd() * 3; } } }
  // ---------- tembok keliling 4,6 m ----------
  const PH = 4.6;
  wall(W.L - .5, W.S, W.R + .5, W.S + .5, PH);
  // layar DJ (judul lagu yang sedang diputar + antrean), digambar ulang tiap status DJ berubah
  let djCv = null, djTx = null;
  const fitT = (g, t, max) => { t = String(t || ''); if (g.measureText(t).width <= max) return t; while (t.length > 2 && g.measureText(t + '…').width > max) t = t.slice(0, -1); return t + '…'; };
  let djS = null, djScr = null, djSig = '';                            // kanvas = info lagu; video YouTube tampil di atasnya lewat djscreen.js, judul tetap di strip bawah
  const GOLD = '#d4b062', CREAM = '#f3efe6', serif = 'Georgia,"Times New Roman",serif';
  const spaced = (g, t, x, y, sp) => { let w = -sp; for (const ch of t) w += g.measureText(ch).width + sp; let cx = x - w / 2; const al = g.textAlign; g.textAlign = 'left'; for (const ch of t) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + sp; } g.textAlign = al; };
  function drawDJ(s) { if (!djCv) return; djS = s; const g = djCv.getContext('2d'), W2 = djCv.width, H2 = djCv.height, cur = s && s.cur, mid = W2 / 2;
    if (djScr) djScr.setSong(cur, c.dj && c.dj.skew);
    const sig = JSON.stringify([cur && cur.title, cur && cur.by, !!(djScr && djScr.live), s && s.q && s.q.length, s && s.q && s.q[0] && s.q[0].title]); if (sig === djSig) return; djSig = sig;   // server ditanya tiap 5 dtk; isi sama = jangan gambar & unggah tekstur lagi
    const ink = '#1a1917', soft = 'rgba(26,25,23,.68)'; g.fillStyle = '#ece6da'; g.fillRect(0, 0, W2, H2); g.textBaseline = 'middle';
    if (cur && djScr && djScr.live) { const y = H2 - 38; g.textAlign = 'left'; g.fillStyle = soft; g.font = 'italic 27px ' + serif; g.fillText('Now playing', 30, y); const nx = 30 + g.measureText('Now playing').width + 22; g.fillRect(nx, y - 13, 1.5, 26);
      g.fillStyle = ink; g.font = '28px ' + serif; g.fillText(fitT(g, cur.title, W2 - nx - 50), nx + 22, y); djTx.needsUpdate = true; return; }
    g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(22, 22, W2 - 44, H2 - 44); g.textAlign = 'center';
    g.fillStyle = ink; g.font = '34px ' + serif; spaced(g, 'DJ SET', mid, 100, 14); g.fillRect(mid - 90, 134, 180, 1.5);
    if (cur) { g.font = 'italic 34px ' + serif; g.fillText('Now playing', mid, 210); g.font = '62px ' + serif; g.fillText(fitT(g, cur.title, W2 - 150), mid, 300);
      g.fillStyle = soft; g.font = '34px ' + serif; g.fillText(fitT(g, 'dipilih oleh ' + cur.by, W2 - 160), mid, 385);
      g.font = 'italic 31px ' + serif; g.fillText(fitT(g, s.q && s.q.length ? `Berikutnya: ${s.q[0].title}${s.q.length > 1 ? ` (+${s.q.length - 1})` : ''}` : 'Antrean kosong, pembeli bisa menambah lagu', W2 - 140), mid, 520); }
    else { g.font = '64px ' + serif; g.fillText('Belum ada lagu DJ', mid, 290); g.fillStyle = soft; g.font = '36px ' + serif;
      g.fillText('Area VIP mengikuti musik utama', mid, 380); g.font = 'italic 32px ' + serif; g.fillText('Pembeli bisa memilih lagu di meja DJ (tekan E)', mid, 520); }
    djTx.needsUpdate = true; }
  // ---------- AREA VIP (belakang pojok kopi, barat laut): pagar besi + celah masuk, rambu elegan, DJ SET ----------
  { const FZ = W.N - .25, FX = W.L - .25, [g0, g1] = VIP.gz;
    wall(COFFEE.xR, W.N - .5, W.R + .5, W.N, PH); wall(W.R, W.N, W.R + .5, W.S + .5, PH); wall(W.L - .5, VIP.cw, W.L, W.S, PH);   // tembok bata keliling (yang bisa dilukis tetap)
    /* v88: VIP memakai gaya ruang toko: tembok blok krem terang, lantai ubin abu-abu, perabot hitam */
    const vbM = mat(0xffffff, { map: toTex(paint(512, 512, (g, W2) => { g.fillStyle = '#f0e6d3'; g.fillRect(0, 0, W2, W2); for (let r = 0; r < 4; r++) for (let x = -1; x < 2; x++) { const l = rnd() * 7 - 3, ox = x * 256 + (r % 2) * 128; g.fillStyle = `rgb(${240 + l | 0},${230 + l | 0},${211 + l | 0})`; g.fillRect(ox, r * 128, 256, 128); }
        for (let n = 0; n < 900; n++) { g.fillStyle = `rgba(${rnd() < .5 ? '90,80,65' : '255,250,240'},${rnd() * .08})`; g.fillRect(rnd() * W2, rnd() * W2, 2, 2); }
        g.fillStyle = 'rgba(120,110,95,.55)'; for (let r = 0; r < 4; r++) { g.fillRect(0, r * 128, W2, 2); for (let x = 0; x < 2; x++) g.fillRect(x * 256 + (r % 2) * 128, r * 128, 2, 128); } }), 1, 1, true) });
    [[VIP.x0 - .5, VIP.z0 - .5, VIP.x1 + .5, VIP.z0], [VIP.x1, VIP.z0, VIP.x1 + .5, W.N - .5], [VIP.x0 - .5, VIP.z0, VIP.x0, VIP.zb + .5], [VIP.x0, VIP.zb, VW, VIP.zb + .5]].forEach(([a, b2, c2, d]) => { wall(a, b2, c2, d, PH, vbM, false);
      box(c2 - a + .1, .14, d - b2 + .1, 0x8f887b, (a + c2) / 2, PH + .07, (b2 + d) / 2); });
    const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const rambuT = tex(512, 400, (g, W2, H2) => { g.clearRect(0, 0, W2, H2); g.fillStyle = '#0d0d0f'; rr(g, 0, 0, W2, H2, 34); g.fill();
      g.strokeStyle = GOLD; g.lineWidth = 8; rr(g, 16, 16, W2 - 32, H2 - 32, 24); g.stroke(); g.lineWidth = 2; rr(g, 30, 30, W2 - 60, H2 - 60, 16); g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = GOLD; g.font = '600 140px ' + serif; g.fillText('V I P', W2 / 2, 140);
      g.fillRect(W2 / 2 - 120, 228, 240, 3); g.beginPath(); g.moveTo(W2 / 2, 220); g.lineTo(W2 / 2 + 9, 229.5); g.lineTo(W2 / 2, 239); g.lineTo(W2 / 2 - 9, 229.5); g.fill();
      g.fillStyle = '#f3efe6'; g.font = '700 40px ' + serif; g.fillText('KHUSUS PEMBELI', W2 / 2, 282);
      g.fillStyle = 'rgba(243,239,230,.72)'; g.font = 'italic 25px ' + serif; g.fillText('pengunjung dipersilakan masuk', W2 / 2, 330); });
    // pagar besi (kawat) seperti pagar pemisah pop-up, menggantikan tembok area kopi; celah kosong di sisi barat = jalan masuk
    const lnk = tex(256, 256, (g, W2, H2) => { g.clearRect(0, 0, W2, H2); g.strokeStyle = '#26282b'; g.lineWidth = 3; for (let x = -H2; x < W2 + H2; x += 22) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + H2, H2); g.moveTo(x, H2); g.lineTo(x + H2, 0); g.stroke(); } });
    lnk.wrapS = lnk.wrapT = T.RepeatWrapping;
    const fence = (x0, z0, x1, z1) => { const len = Math.hypot(x1 - x0, z1 - z0), h = 2.3, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ry = Math.atan2(-(z1 - z0), x1 - x0), t = lnk.clone(); t.needsUpdate = true; t.repeat.set(len / .9, h / .9);
      const m = new T.Mesh(new T.PlaneGeometry(len, h), basic({ map: t, transparent: true, alphaTest: .2, side: T.DoubleSide })); m.position.set(cx, h / 2 + .05, cz); m.rotation.y = ry; outG.add(m);
      const rail = box(len, .05, .05, 0x2b2d30, cx, h + .05, cz); rail.rotation.y = ry; const n = Math.ceil(len / 2.6);
      for (let i = 0; i <= n; i++) box(.1, h + .2, .1, 0x2b2d30, x0 + (x1 - x0) * i / n, (h + .2) / 2, z0 + (z1 - z0) * i / n);
      solidBox(Math.min(x0, x1) - .08, Math.min(z0, z1) - .08, Math.max(x0, x1) + .08, Math.max(z0, z1) + .08); };
    fence(FX, FZ, COFFEE.xR, FZ); fence(FX, FZ, FX, g0); fence(FX, g1, FX, VIP.cw);
    box(.16, 2.6, .16, 0x2b2d30, FX, 1.3, FZ); [g0, g1].forEach(z => box(.14, 2.6, .14, 0x2b2d30, FX, 1.3, z));   // tiang pojok & tiang celah masuk
    { const pm = new T.Mesh(new T.PlaneGeometry(.92, .72), basic({ map: rambuT, transparent: true })); pm.position.set(FX + .08, 1.65, g1 + .75); pm.rotation.y = Math.PI / 2; outG.add(pm);   // rambu elegan di pagar, samping celah masuk
      const bk = box(.95, .75, .03, 0x0d0d0f, FX + .05, 1.65, g1 + .75); bk.rotation.y = Math.PI / 2; }
    // lantai VIP (beton gelap berbintik) + lampu gantung
    const vflCv = paint(512, 512, (g, W2) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const l = 104 + (rnd() * 12 | 0); g.fillStyle = `rgb(${l},${l - 2},${l + 6})`; g.fillRect(i * 256, j * 256, 256, 256); }
      for (let n = 0; n < 1500; n++) { g.fillStyle = `rgba(${rnd() < .5 ? '40,40,46' : '190,188,196'},${rnd() * .16})`; g.fillRect(rnd() * W2, rnd() * W2, 1 + rnd() * 2, 1 + rnd() * 2); }
      g.fillStyle = '#48464d'; [0, 256].forEach(p => { g.fillRect(0, p, W2, 9); g.fillRect(p, 0, 9, W2); }); });
    const vf = (x0, z0, x1, z1) => plane(x1 - x0, z1 - z0, (x0 + x1) / 2, .012, (z0 + z1) / 2, mat(0xffffff, { map: toTex(vflCv, (x1 - x0) / 2.4, (z1 - z0) / 2.4), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    vf(VIP.x0, VIP.z0, VIP.x1, W.N - .5); vf(VIP.x0, W.N - .5, VW, VIP.zb);
    { const bulbs = []; [VIP.z0 + 4, VIP.z0 + 9, VIP.z0 + 14].forEach(z => { const pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, x = VIP.x0 + .1 + t * (VS - .2), y = 4.3 - Math.sin(Math.PI * t) * 1.1; pts.push(new T.Vector3(x, y, z)); if (i % 2) bulbs.push([x, y - .08, z]); }
        outG.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0x151515 }))); });
      [VIP.x0 + 3, VIP.x0 + 7, VIP.x0 + 11].forEach(x => { const pts = []; for (let i = 0; i <= 30; i++) { const t = i / 30, z = W.N - 2 + t * (VIP.zb - W.N + 1.9), y = 4.3 - Math.sin(Math.PI * t) * .8; pts.push(new T.Vector3(x, y, z)); if (i % 2) bulbs.push([x, y - .08, z]); }
        outG.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: 0x151515 }))); });
      const im = new T.InstancedMesh(new T.SphereGeometry(.07, 8, 6), basic({ color: 0xffd98a }), bulbs.length), o = new T.Object3D();
      bulbs.forEach(([x, y, z], i) => { o.position.set(x, y, z); o.updateMatrix(); im.setMatrixAt(i, o.matrix); }); im.instanceMatrix.needsUpdate = true; outG.add(im); }
    BOARDS.forEach(b => { if (!b.vip) return; const q = b.face === 'n' ? 1 : -1; [-.55, .55].forEach(dx => box(.07, .6, .07, 0x2b2b2b, b.x + dx, .3, b.z + q * .03)); box(1.36, 1.96, .08, 0x1b1b1e, b.x, 1.55, b.z + q * .03); });   // rangka papan stiker VIP (kotak polos, tanpa tulisan)
    // meja tinggi lounge
    [[-8, -27], [-3, -31.5], [1.5, -26], [-12, -33]].forEach(([x, z]) => { cyl(.42, .42, .05, 0xece6da, x, 1.08, z, outG, 24); cyl(.04, .04, 1.05, 0x151515, x, .54, z, outG, 8); cyl(.25, .25, .03, 0x111114, x, .015, z, outG, 16); solidBox(x - .3, z - .3, x + .3, z + .3); });
    // ---------- DJ SET (pojok barat laut) ----------
    const bx = DJ.x, bz = DJ.z - 5.3, sz = 4.4, s0 = bz + sz / 2;
    const INK = 0x151515, KREM = 0xe4dccd;
    box(8, .35, sz, 0xb9b0a1, bx, .175, bz); box(8.04, .05, sz + .04, KREM, bx, .335, bz); 
    box(8.6, .17, .6, 0xa59c8e, bx, .085, s0 + .3); box(8.64, .03, .62, KREM, bx, .16, s0 + .31);      // undakan depan
    solidBox(bx - 4.3, bz + .7, bx + 4.3, s0 + .6); solidBox(bx - 4.1, bz - 2.2, bx - 3.95, bz + .7); solidBox(bx + 3.95, bz - 2.2, bx + 4.1, STAGE.st[0]); solidBox(bx - 4, bz - 2.2, bx + 4, bz - 1.42);   // meja + speaker, tepi kiri/kanan, belakang layar
    tall.push([bx - 2.65, VIP.z0, bx + 2.65, bz - 1.35, 4.7]); [-1, 1].forEach(q => tall.push([bx + q * 3.3 - .43, bz + .55, bx + q * 3.3 + .43, bz + 1.25, 2.65]));   // kamera tidak boleh ke balik layar / masuk speaker
    // tangga samping kanan + pegangan
    { const [t0, t1] = STAGE.st, zc = (t0 + t1) / 2, tw = t1 - t0; [[4.17, .24], [4.51, .12]].forEach(([dx, h]) => { box(.34, h - .03, tw, 0xa59c8e, bx + dx, (h - .03) / 2, zc); box(.36, .03, tw + .02, KREM, bx + dx, h - .015, zc); box(.03, .032, tw + .02, INK, bx + dx + .167, h - .015, zc); });
      [t0, t1].forEach(z => { box(.04, .9, .04, INK, bx + 4.02, .81, z); box(.04, .9, .04, INK, bx + 4.64, .45, z); box(.74, .04, .04, INK, bx + 4.33, 1.08, z).rotation.z = -.526; solidBox(bx + 3.95, z - .04, bx + 4.68, z + .04); }); }
    // meja DJ krem: bilah hitam tegak + papan nama
    box(3.1, 1, .8, KREM, bx, .86, bz + 1.2); box(3.24, .06, .94, INK, bx, 1.38, bz + 1.2); box(3.14, .06, .84, INK, bx, .39, bz + 1.2);
    for (let i = 0; i < 6; i++) [-1, 1].forEach(sx => box(.03, .9, .02, INK, bx + sx * (1.49 - i * .085), .87, bz + 1.605));
    /* papan nama meja: logo FUCK THE RULES (burung + huruf grafiti asli) */
    const ledCv = mkCv(1024, 420), ledT = toTex(ledCv), drawLed = (bird, word) => { const g = ledCv.getContext('2d'); g.fillStyle = '#f3efe6'; g.fillRect(0, 0, 1024, 420); g.strokeStyle = '#151515'; g.lineWidth = 12; g.strokeRect(6, 6, 1012, 408);
      if (bird) g.drawImage(bird, 46, 0, 228, 320, 34, 34, 251, 352); if (word) { g.drawImage(word, 0, 0, 746, 202, 306, 42, 682, 185); g.drawImage(word, 756, 0, 524, 202, 402, 224, 418, 161); } ledT.needsUpdate = true; };
    drawLed(); { const im = {}, ld = k => { const i = new Image(); i.onload = () => { im[k] = k === 'mural' ? paint(i.width, i.height, (g, W2, H2) => { g.drawImage(i, 0, 0); const d = g.getImageData(0, 0, W2, H2), p = d.data; for (let n = 0; n < p.length; n += 4) { const t = clamp((p[n] - 25) / 50, 0, 1); p[n] = 255 * t; p[n + 1] = 226 * t; p[n + 2] = 20 * t; } g.putImageData(d, 0, 0); }) : i; drawLed(im.logo, im.mural); }; i.src = 'assets/' + k + '.png'; }; if (typeof Image === 'function') { ld('logo'); ld('mural'); } }   // isi huruf dibuat kuning seperti burungnya supaya terbaca dari jauh
    const led = new T.Mesh(new T.PlaneGeometry(1.9, .78), basic({ map: ledT })); led.position.set(bx, .87, bz + 1.615); outG.add(led);
    [-1, 1].forEach(sx => { cyl(.23, .23, .03, 0x9a958c, bx + sx * .8, 1.42, bz + 1.2, outG, 28); cyl(.21, .21, .03, 0x1b1b1d, bx + sx * .8, 1.435, bz + 1.2, outG, 28); cyl(.07, .07, .012, 0xe9e4d8, bx + sx * .8, 1.455, bz + 1.2, outG, 16); });
    box(.55, .07, .45, 0x3a3a3e, bx, 1.44, bz + 1.2); [[-.15, 0], [0, 0], [.15, 0]].forEach(([dx]) => box(.03, .03, .2, 0xe9e4d8, bx + dx, 1.49, bz + 1.2));
    // speaker hitam ramping (kontras di depan tembok krem)
    [-1, 1].forEach(sx => { const x = bx + sx * 3.3; box(.86, 2.3, .7, 0x1f1f22, x, 1.5, bz + .9);
      [[.98, .29], [1.68, .29], [2.24, .15]].forEach(([y, r]) => { const f = (rad, col, d) => { cyl(rad, rad, .03, col, x, y, bz + 1.25 + d, outG, 28).rotation.x = Math.PI / 2; }; f(r + .025, 0x8d8982, .005); f(r, 0x303035, .012); f(r * .34, 0x6b6963, .02); }); });
    // rangka hitam seperti rak kaos + lampu garis putih hangat seperti di plafon toko
    [-1, 1].forEach(sx => box(.1, 4.7, .1, INK, bx + sx * 3.95, 2.5, bz - 1.2)); box(8, .1, .1, INK, bx, 4.85, bz - 1.2);
    [-3.3, 3.3].forEach(dx => { box(.1, .06, 1.5, INK, bx + dx, 4.82, bz - .5); box(.07, .04, 1.5, 0xfff6e8, bx + dx, 4.77, bz - .5).material = basic({ color: 0xfff6e8 }); });
    // cemara pot putih di kiri-kanan panggung
    [-5, 5].forEach(dx => { const x = bx + dx, z = bz + 1.3; if (x < VIP.x0 + .5) return; box(.6, .6, .6, 0xefeae0, x, .3, z); box(.5, .02, .5, 0x4a3a2c, x, .605, z); [[.42, 1.1, 1.05], [.34, .95, 1.6], [.24, .8, 2.1]].forEach(([r, h, y]) => cyl(.02, r, h, 0x4f8a55, x, y, z, outG, 12)); solidBox(x - .35, z - .35, x + .35, z + .35); });
    djCv = mkCv(1000, 620); djTx = new T.CanvasTexture(djCv); djTx.colorSpace = T.SRGBColorSpace;
    box(5.16, 3.26, .12, 0x0b0b0d, bx, 2.95, bz - 1.5);  const scr = new T.Mesh(new T.PlaneGeometry(5, 3.1), basic({ map: djTx })); scr.position.set(bx, 2.95, bz - 1.43); outG.add(scr);
    /* lubang video 16:9 (alpha 0): iframe YouTube di belakang kanvas terlihat lewat sini */
    { const vw = 4.72, vh = vw * 9 / 16, hole = new T.Mesh(new T.PlaneGeometry(vw, vh), basic({ color: 0, opacity: 0, blending: T.NoBlending, fog: false })); hole.position.set(bx, 2.95 + 1.55 - .06 - vh / 2, bz - 1.415); outG.add(hole);
      djScr = createDJScreen({ T, cv: c.cv, mesh: hole, w: vw, h: vh, main: () => (c.music && c.music.screen) || null, onLive: () => drawDJ(djS) }); ext.djScr = djScr; }
    drawDJ(null); if (c.dj && c.dj.onState) c.dj.onState(drawDJ); mergeStatic(outG.children.slice()); }   // semua benda sampai titik ini (tanah, tembok, gedung, VIP) diam
  // ---------- TOKO (tampak luar): utara = tembok belakang + pintu, timur = tampak samping, barat = dinding lapangan ----------
  const SW = STORE.x1 - STORE.x0, SD = STORE.z1 - STORE.z0, DZ = STORE.z0, FPM = 100;
  const northFace = tex(Math.round(SW * FPM), Math.round(STORE.h * FPM), (g, W2, H2) => {                      // dilihat dari utara: kiri gambar = x timur
    g.fillStyle = '#e2ded6'; g.fillRect(0, 0, W2, H2); g.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < H2; y += 110) g.fillRect(0, y, W2, 2);
    for (let n = 0; n < 700; n++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},${rnd() * .05})`; g.fillRect(rnd() * W2, rnd() * H2, 3, 3); }
    [250, 1300].forEach(x => { g.fillStyle = '#9a9a9a'; g.fillRect(x, 0, 14, H2); g.fillStyle = '#7a7a7a'; g.fillRect(x - 4, 150, 22, 6); g.fillRect(x - 4, 300, 22, 6); });   // pipa air
    g.fillStyle = '#c8c4bc'; g.fillRect(470, 120, 150, 90); g.fillStyle = '#6a6a6a'; for (let i = 0; i < 6; i++) g.fillRect(480, 130 + i * 13, 130, 6); g.fillStyle = '#c8c4bc'; g.fillRect(1000, 120, 150, 90); g.fillStyle = '#6a6a6a'; for (let i = 0; i < 6; i++) g.fillRect(1010, 130 + i * 13, 130, 6); });
  const eastFace = tex(Math.round(SD * FPM), Math.round(STORE.h * FPM), (g, W2, H2) => {                         // dilihat dari timur: kiri gambar = selatan
    g.fillStyle = '#e2ded6'; g.fillRect(0, 0, W2, H2); g.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < H2; y += 110) g.fillRect(0, y, W2, 2);
    g.fillStyle = '#111114'; g.fillRect(0, 0, W2, 120); g.fillStyle = '#f3efe6'; g.fillRect(0, 120, W2, 5); txt(g, 'FVCKTHERULES', W2 / 2, 56, 84, '#f3efe6');
    g.fillStyle = '#c8c4bc'; g.fillRect(690, 200, 130, 80); g.fillStyle = '#6a6a6a'; for (let i = 0; i < 5; i++) g.fillRect(698, 208 + i * 13, 114, 6);
    g.fillStyle = '#34343a'; g.fillRect(0, H2 - 36, W2, 36); g.fillStyle = '#17171a'; g.fillRect((STORE.z1 - DOOR_Z) * FPM - 100, H2 - 280, 200, 280); });
  const westFace = tex(Math.round(SD * FPM), Math.round(STORE.h * FPM), (g, W2, H2) => {                          // dilihat dari barat: kiri gambar = utara. Dinding pantul lapangan
    for (let r = 0; r < 15; r++) for (let x = -60; x < W2 + 60; x += 60) { g.fillStyle = `hsl(${10 + rnd() * 8},${40 + rnd() * 12}%,${40 + rnd() * 10}%)`; g.fillRect(x + (r % 2) * 30 + 2, r * 30 + 2, 56, 26); }
    g.fillStyle = '#17171a'; g.fillRect(0, H2 - 110, W2, 110); g.fillStyle = '#f3efe6'; g.fillRect(0, H2 - 116, W2, 6);
    for (let i = 0; i < 25; i++) { g.fillStyle = 'rgba(255,255,255,.07)'; g.fillRect(i * 60, H2 - 110, 3, 110); } });
  block(STORE.x0, STORE.z0, STORE.x1, STORE.z1, STORE.h, [basic({ map: eastFace }), basic({ map: westFace }), roofM, roofM, plasterM, basic({ map: northFace })], [0, 1, 5]);
  // pintu geser baja di dinding utara toko (membuka otomatis saat didekati / saat jalan keluar-masuk)
  // pintu toko tampak luar: dibuat seperti pintu asli di fasad toko (kusen logam, dua daun berkaca, palang tengah, gagang tegak); kedua daun menggeser buka otomatis
  const eg = new T.Group(); eg.position.set(DOOR_X, 0, DOOR_Z); eg.rotation.y = -Math.PI / 2; outG.add(eg);
  const metalC = 0x2b2b2e, leaf = sx => {
    const g = new T.Group(); box(.9, 2.7, .1, 0x30343a, 0, 0, 0, g); box(.9, .28, .13, 0x1a1a1c, 0, -1.2, -.01, g);                                  // daun baja + pelat kaki
    const gl = box(.62, 1.6, .02, 0xa9c4e0, 0, .25, -.06, g); gl.material.transparent = true; gl.material.opacity = .45; gl.material.depthWrite = false;      // kaca
    [[0, 1.08], [0, -.58]].forEach(([x, y]) => box(.7, .05, .06, metalC, x, y, -.07, g)); box(.05, 1.64, .06, metalC, -.33, .25, -.07, g); box(.05, 1.64, .06, metalC, .33, .25, -.07, g);   // bingkai kaca
    cyl(.016, .016, .75, 0xc9ccd0, -sx * .36, -.05, -.12, g, 8);                                                                                  // gagang tegak di sisi tengah
    g.position.set(sx * .45, 1.4, -.07); eg.add(g); return g; };
  const dL = leaf(-1), dR = leaf(1);
  box(.12, 2.9, .22, metalC, -1, 1.45, -.11, eg); box(.12, 2.9, .22, metalC, 1, 1.45, -.11, eg);                                // kusen kiri-kanan
  box(2.4, .25, .5, 0x111111, 0, 3.0, -.25, eg); box(2.12, .05, .5, 0x8a8d92, 0, .025, -.25, eg);                                         // kusen atas + ambang pintu
  // ---------- AREA KOPI (kiri atas): TANPA tembok pembatas; area dibatasi lantai paving saja ----------
  { const cx = (PX(185) + PX(297)) / 2, cz = (PZ(235) + PZ(305)) / 2, g = new T.Group();                       // gerobak kopi 2,5 x 1,6 m
    box(2.5, .8, 1.5, 0x2f6b66, 0, .7, 0, g); box(2.62, .08, 1.62, 0xcaa77a, 0, 1.14, 0, g); [-1.05, 1.05].forEach(x => { const w = cyl(.3, .3, .1, 0x222222, x, .3, .78, g, 14); w.rotation.x = Math.PI / 2; const w2 = cyl(.3, .3, .1, 0x222222, x, .3, -.78, g, 14); w2.rotation.x = Math.PI / 2; });
    [[-1.2, .65], [1.2, .65], [-1.2, -.65], [1.2, -.65]].forEach(([x, z]) => cyl(.04, .04, 1.3, 0x3a3a3a, x, 1.8, z, g, 6)); const aw = box(2.8, .08, 1.9, 0xc9302c, 0, 2.5, 0, g); aw.rotation.x = .12;
    for (let i = 0; i < 5; i++) box(.5, .09, 1.9, 0xf4efe2, -1.1 + i * .55, 2.52, 0, g).rotation.x = .12; sign('KOPI', 1.4, .4, 0, 2.15, .98, '#f2e9c9', '#4a2c1c', g);
    [-.6, 0, .6].forEach(x => cyl(.07, .06, .14, 0xf4f4f0, x, 1.25, .3, g, 8)); box(.5, .4, .4, 0x888888, .85, 1.38, -.3, g); g.position.set(cx, 0, cz); outG.add(g); solidBox(cx - 1.3, cz - .85, cx + 1.3, cz + .85); }
  const stool = (x, z, col = 0x6b3b2a) => cyl(.2, .17, .46, col, x, .23, z, outG, 10);
  { const x0 = PX(380), x1 = PX(455), z0 = PZ(252), z1 = PZ(385), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;          // meja 1,7 x 3 m
    box(x1 - x0, .08, z1 - z0, 0x8a5a34, cx, .76, cz); [[x0 + .1, z0 + .1], [x1 - .1, z0 + .1], [x0 + .1, z1 - .1], [x1 - .1, z1 - .1]].forEach(([x, z]) => box(.08, .72, .08, 0x2b2b2b, x, .36, z)); solidBox(x0, z0, x1, z1);
    [cz - .8, cz + .8].forEach(z => { stool(x0 - .3, z); stool(x1 + .3, z); }); }
  { const x0 = PX(197), x1 = PX(262), z0 = PZ(372), z1 = PZ(605), cx = (x0 + x1) / 2;                             // meja panjang 1,45 x 5,2 m ("kopi area outdoor juga")
    box(x1 - x0, .08, z1 - z0, 0x8a5a34, cx, .76, (z0 + z1) / 2); for (let i = 0; i < 4; i++) { const z = z0 + .3 + i * (z1 - z0 - .6) / 3; box(.08, .72, .08, 0x2b2b2b, x0 + .1, .36, z); box(.08, .72, .08, 0x2b2b2b, x1 - .1, .36, z); }
    solidBox(x0, z0, x1, z1); for (let i = 0; i < 4; i++) stool(x1 + .35, z0 + .6 + i * (z1 - z0 - 1.2) / 3); }
  // ---------- LAPANGAN: gawang 2 sisi, kiper robot di gawang selatan (penalti), gerbang masuk di sisi utara ----------
  const goal = (mouthZ, backZ) => { const h = 2, dd = Math.abs(backZ - mouthZ), mz = (mouthZ + backZ) / 2, ghost = o => { o.material.transparent = true; o.material.opacity = .22; o.material.depthWrite = false; o.renderOrder = 6; };   // jaring: tidak menulis kedalaman & digambar SETELAH lapisan grafiti (renderOrder 3-4), supaya grafiti di belakang jaring tetap terlihat
    [-1, 1].forEach(s => { box(.1, h, .1, 0xffffff, F.cx + s * F.half, h / 2, mouthZ); box(.08, h, .08, 0xdddddd, F.cx + s * F.half, h / 2, backZ); box(.06, .06, dd, 0xdddddd, F.cx + s * F.half, h, mz); ghost(box(.04, h, dd, 0xdddddd, F.cx + s * F.half, h / 2, mz)); });
    box(F.half * 2 + .1, .1, .1, 0xffffff, F.cx, h, mouthZ); ghost(box(F.half * 2, h, .04, 0xdddddd, F.cx, h / 2, backZ)); ghost(box(F.half * 2, .04, dd, 0xdddddd, F.cx, h, mz)); };
  goal(F.mouthS, F.backS); goal(F.mouthN, F.backN);
  const keeper = new T.Group(); box(.5, 1.0, .3, 0x1f4fd8, 0, 1.0, 0, keeper); box(.34, .34, .3, 0xe8c9a0, 0, 1.75, 0, keeper); box(.22, .22, .22, 0x111111, 0, 1.0, -.45, keeper); box(.22, .22, .22, 0x111111, 0, 1.0, .45, keeper); box(.4, .8, .26, 0x1f4fd8, 0, .4, 0, keeper);
  keeper.rotation.y = Math.PI / 2; const lean = new T.Group(); lean.position.set(F.cx, 0, F.mouthS + .35); lean.add(keeper); outG.add(lean);   // kiper tetap di tengah, hanya miring                    // lengan menghadap sisi (sumbu x)
  const ballTex = (() => { const cv = mkCv(128, 64), g = cv.getContext('2d'); g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#111'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(10 + i * 22, 14 + (i % 2) * 30, 9, 0, 7); g.fill(); } const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; return t; })();   // sama persis dengan bola indoor (game.js sBall)
  const ballM = new T.Mesh(new T.SphereGeometry(.18, 18, 14), mat(0xffffff, { map: ballTex })); outG.add(ballM);
  const mark = new T.Mesh(new T.PlaneGeometry(.5, .5), basic({ color: 0xf3efe6 })); mark.rotation.y = Math.PI; mark.visible = false; outG.add(mark);        // penanda bidikan penalti (menghadap utara = kamera)
  // ---------- SEMUA TEMBOK LUAR BISA DILUKIS (kecuali lapangan, rumah poster, kafe): lapisan lukisan tersimpan + draf semprot ----------
  const D_BASE = 128, D_DRAFT = 96;                                                                           // piksel per meter tekstur layar (tembok asli 170,7)
  let wallWarned = false; const warnWall = (m, id) => { if (wallWarned) return; wallWarned = true; c.toast(/404/.test(m) ? 'Server dinding belum punya "' + id + '" - deploy ulang Worker fvck-wall' : 'Server dinding tak terjangkau - grafiti & stiker belum terlihat pemain lain'); };
  SURFS.forEach(sf => { sf.wall = c.wallApi ? c.wallApi(sf.id) : null; sf.base = null; sf.dirty = true; sf.last = 0; if (sf.wall) { sf.wall.onChange(() => { sf.dirty = true; }); if (sf.wall.onError) sf.wall.onError(m => warnWall(m, sf.id)); } });
  function surfTiles(sf, layer) {                       // potongan <=12 m berupa bidang transparan di depan tembok (layer 0 = lukisan tersimpan, 1 = draf)
    const D = layer ? D_DRAFT : D_BASE, list = [], th = Math.atan2(sf.nx, sf.nz);
    for (let s0 = 0; s0 < sf.len - .01; s0 += 12) {
      const seg = Math.min(12, sf.len - s0), cw = Math.max(2, Math.round(seg * D)), ch = Math.max(2, Math.round(sf.h * D)), cv = mkCv(cw, ch), tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
      const m = new T.Mesh(new T.PlaneGeometry(seg, sf.h), basic({ map: tx, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 - layer * 4, polygonOffsetUnits: -2 - layer * 4 })), sc = s0 + seg / 2, off = layer ? .03 : .015; m.renderOrder = 3 + layer;
      m.rotation.y = th; m.position.set(sf.ox + sf.ux * sc + sf.nx * off, sf.h / 2, sf.oz + sf.uz * sc + sf.nz * off); outG.add(m);
      list.push({ cv, ctx: cv.getContext('2d'), tx, mesh: m, s0, seg, wx0: s0 * PPM, ww: seg * PPM, cw, ch, dirty: false });
    }
    return list;
  }
  const freeTiles = list => (list || []).forEach(t => { if (outG.remove) outG.remove(t.mesh); if (t.mesh.geometry && t.mesh.geometry.dispose) t.mesh.geometry.dispose(); if (t.mesh.material && t.mesh.material.dispose) t.mesh.material.dispose(); if (t.tx.dispose) t.tx.dispose(); t.cv.width = t.cv.height = 1; });
  // v87: tiap lapisan digambar sekali lalu dilepas (wallbake.js); dulu semua lapisan digambar ulang setiap satu gambar selesai dimuat = lag + kedip
  const baker = createBaker({ mkCv, makeTiles: sf => surfTiles(sf, 0), PPM }); SURFS.forEach(sf => { if (sf.wall) sf.wall.bake = true; });
  // ---------- AREA STIKER: papan berdiri di tempat terbuka; stiker ditempel dengan editor stiker ----------
  const boardObjs = BOARDS.map(b => {
    const g = new T.Group(), o = { b, wall: c.wallApi ? c.wallApi(b.id) : null, dirty: true, last: 0, cv: null, tx: null };
    if (!b.vip) { [-.55, .55].forEach(dx => cyl(.04, .04, 2.7, 0x2b2b2b, dx, 1.35, -.08, g, 8)); box(1.36, 1.96, .08, 0x1b1b1e, 0, 1.55, 0, g); }   /* papan VIP: rangkanya sudah ikut digabung di blok VIP */
    o.panel = new T.Mesh(new T.PlaneGeometry(1.2, 1.8), basic({ color: 0xc9ced3 })); o.panel.position.set(0, 1.55, .05); g.add(o.panel); if (!b.vip) sign('STIKER AREA', 1.36, .3, 0, 2.7, .02, '#111', '#f3efe6', g);
    g.position.set(b.x, 0, b.z); g.rotation.y = b.face === 'n' ? Math.PI : 0; outG.add(g); solidBox(b.x - .72, b.z - .25, b.x + .72, b.z + .25); if (o.wall) { o.wall.onChange(() => { o.dirty = true; }); if (o.wall.onError) o.wall.onError(m => warnWall(m, b.id)); } return o; });
  function paintBoard(o) {
    const n = o.wall && o.wall.pieces ? o.wall.pieces.length : 0; if (!n && !o.cv) return;
    if (!o.cv) { o.cv = mkCv(512, 768); o.tx = new T.CanvasTexture(o.cv); o.tx.colorSpace = T.SRGBColorSpace; o.panel.material = basic({ map: o.tx }); }
    const g = o.cv.getContext('2d'); g.fillStyle = '#c9ced3'; g.fillRect(0, 0, 512, 768); if (n) o.wall.drawInto(g, 0, 0, 1024, 1536, 512, 768); o.tx.needsUpdate = true;
  }
  const allWalls = () => SURFS.map(w => w.wall).concat(boardObjs.map(o => o.wall)).filter(Boolean);
  /* v85: 8 tembok VIP baru dipantau (unduh + lukis) saat pemain di area kopi / VIP, bukan sejak masuk outdoor */
  let vipLive = false; const vipWall = w => SURFS.some(sf => sf.vip && sf.wall === w) || boardObjs.some(o => o.b.vip && o.wall === w);
  const vipNear = pl => { const on = vipLive ? pl.x < COFFEE.xR + 7 : pl.x < COFFEE.xR + 3; if (on === vipLive) return; vipLive = on; SURFS.forEach(sf => { if (sf.vip && sf.wall) { if (on) { sf.wall.start(); sf.dirty = true; } else { sf.wall.stop(); baker.release(sf); } } }); boardObjs.forEach(o => { if (o.b.vip && o.wall) { if (on) { o.wall.start(); o.dirty = true; } else o.wall.stop(); } }); ordT = 0; };
  /* satu langkah kecil per frame: tembok terdekat dulu; saat jari sedang menyemprot, pemuatan tembok ditunda supaya goresan tetap mulus */
  let order = SURFS, ordT = 0, paintT = 0; const surfD = (sf, p) => { const s = clamp((p.x - sf.ox) * sf.ux + (p.z - sf.oz) * sf.uz, 0, sf.len); return Math.hypot(p.x - sf.ox - sf.ux * s, p.z - sf.oz - sf.uz * s); };
  function paintSome() {
    if (st.zone !== 'out') return; const now = performance.now(), drag = sp && sp.pid != null;
    if (now - ordT > 700) { ordT = now; const p = c.getPl(); order = SURFS.filter(sf => sf.wall && (!sf.vip || vipLive)).sort((a, b) => surfD(a, p) - surfD(b, p)); }
    for (const sf of order) if (sf.dirty && now - sf.last > 100) { sf.dirty = false; sf.last = now; baker.plan(sf); baker.overlay(sf); }
    if (!drag) { let n = now - paintT > 40 ? 4 : 2; paintT = now; for (const sf of order) { n -= baker.step(sf, n); if (n <= 0) break; } }
    if (baker.upload(drag ? [sp.sf] : order)) return;
    for (const o of boardObjs) if (o.dirty && now - o.last > 500 && (!o.wall || !o.wall.loading() || now - o.last > 5000)) { o.dirty = false; o.last = now; paintBoard(o); return; }
  }
  ext.floorY = (x, z) => floorY(x, z); Object.defineProperty(ext, 'video', { get: () => !!(djScr && djScr.live) });
  Object.defineProperty(ext, 'loading', { get: () => st.zone === 'out' && order.some(sf => baker.busy(sf)) });
  const surfPos = (sf, s, d) => [sf.ox + sf.ux * s + sf.nx * d, sf.oz + sf.uz * s + sf.nz * d];
  // ---------- LUKIS GAYA VR: kamera menghadap tembok, jari di layar = sinar ke tembok = semprotan; joystick = geser/maju-mundur ----------
  let sp = null, mistTex = null;
  function mkMist() {                                   // bidang kecil bertekstur awan bulat; warnanya = warna cat
    if (!mistTex) { const cv = mkCv(64, 64), g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(.45, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); mistTex = new T.CanvasTexture(cv); }
    const m = new T.Mesh(new T.PlaneGeometry(1, 1), basic({ map: mistTex, transparent: true, depthWrite: false, opacity: .3 })); m.visible = false; m.renderOrder = 19; return m;
  }
  function startSpray(sf) {
    if (sp || auto || pen.active) return; c.setPrompt(null); dockHide(); trk('grafiti', (sf && (sf.name || sf.id) || '').toString().slice(0, 40));
    ext.cross(() => {
      if (sp) return; const pl = c.getPl(), PM = c.getPM(), cm = c.getCam && c.getCam(), dx = pl.x - sf.ox, dz = pl.z - sf.oz;
      const s = clamp(dx * sf.ux + dz * sf.uz, .6, sf.len - .6), d = clamp(dx * sf.nx + dz * sf.nz, 1.3, 3), k = D_DRAFT / PPM; let draft = surfTiles(sf, 1);
      const snaps = [], tileDraw = (t, fn) => { const g = t.ctx; g.save(); g.setTransform(k, 0, 0, k, -t.wx0 * k, 0); fn(g); g.restore(); t.dirty = true; t.inked = true; };
      const sink = {
        flush() { const s2 = sp ? sp.sf : sf; s2.dirty = false; baker.flush(s2); },   // v74: lukis ulang lapisan tersimpan seketika (tanpa jeda 650 ms)
        reset() { draft.forEach(t => { t.ctx.setTransform(1, 0, 0, 1, 0, 0); t.ctx.clearRect(0, 0, t.cw, t.ch); t.dirty = true; t.inked = false; }); },
        doneAll() { draft.forEach(t => { if (t.inked) solidify(t.ctx); }); },
        snap() { return draft.map(t => { if (!t.inked) return null; const cv2 = mkCv(t.cw, t.ch); cv2.getContext('2d').drawImage(t.cv, 0, 0); return cv2; }); },   // v73: undo instan
        restore(h) { draft.forEach((t, i) => { const g = t.ctx; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, t.cw, t.ch); if (h[i]) g.drawImage(h[i], 0, 0); t.inked = !!h[i]; t.dirty = true; }); },
        begin(stk) { if (TOOLS[stk.tool].kind !== 'spray') draft.forEach((t, i) => { const b = snaps[i] && snaps[i].width === t.cw ? snaps[i] : (snaps[i] = mkCv(t.cw, t.ch)), g = b.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, t.cw, t.ch); g.drawImage(t.cv, 0, 0); }); },   // salinan draf sebelum goresan (alat jalur digambar ulang utuh tiap gerak = opasitas rata)
        seg(stk, from) {
          const spray = TOOLS[stk.tool].kind === 'spray', m = stk.size * 3 + 4; let a = 1e9, b = -1e9; const lo = spray ? from : 0; for (let i = lo; i < stk.pts.length; i++) { const x = stk.pts[i][0]; if (x < a) a = x; if (x > b) b = x; }
          draft.forEach((t, i) => { if (b < t.wx0 - m || a > t.wx0 + t.ww + m) return;
            if (spray) tileDraw(t, g => drawStroke(g, stk, from));
            else { const g = t.ctx; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, t.cw, t.ch); if (snaps[i]) g.drawImage(snaps[i], 0, 0); tileDraw(t, g2 => drawStroke(g2, stk, 0)); } });
        },
        full(stk) { draft.forEach(t => tileDraw(t, g => drawStroke(g, stk, 0))); },
        done(stk) { if (stk.tool === 'hapus') return; const bx = strokeBox([stk], sf.W, sf.H); if (!bx) return;   // v71: cat menutup penuh (lihat solidify)
          draft.forEach(t => { if (bx.x + bx.w < t.wx0 || bx.x > t.wx0 + t.ww) return; solidify(t.ctx, (bx.x - t.wx0) * k - 1, bx.y * k - 1, bx.w * k + 2, bx.h * k + 2); t.dirty = true; }); } };
      const opt = { W: sf.W, H: sf.H, wall: sf.wall, sink }, ctl = createSpray(opt), uiOpt = { closeArmed: false, onClose: () => sprayClose(), onSpray: v => sprayBtn(v), onHeight: v => { if (!sp) return; if (v === 'reset') { sp.hdir = 0; sp.camH = 1.6; } else sp.hdir = v; } };
      ctl.cmode = c.moveMode && /^(hp|ar)$/.test(c.moveMode()) ? 'hp' : 'tetap'; ctl.onCmode = async k => k !== 'hp' || !c.motionOn || await c.motionOn();   // v68: mode grafiti mengikuti mode gerak di luar; ganti di dalam grafiti tidak mengubah mode luar
      const ui = sprayBar(ctl, uiOpt);
      const ring = new T.Mesh(new T.RingGeometry(.85, 1, 28), basic({ color: 0xffffff, transparent: true, opacity: .85, depthTest: false })); ring.visible = false; ring.renderOrder = 20; outG.add(ring);
      const mist = mkMist(); outG.add(mist);   // v62: kabut semprot di ujung kaleng saat menyemprot (seperti grafiti VR)
      const can = new T.Group(); cyl(.035, .035, .17, 0xd8282b, 0, 0, 0, can, 12).rotation.x = Math.PI / 2; cyl(.03, .03, .045, 0x2b2b2b, 0, 0, .1, can, 12).rotation.x = Math.PI / 2; box(.02, .02, .03, 0xdddddd, 0, 0, .13, can); can.visible = false; outG.add(can);
      const paint = [], held = () => { const g = new T.Group(); g.visible = false; outG.add(g); return g; }, rod = (g, r, len, col, z) => { const m = cyl(r, r, len, col, 0, 0, z, g, 10); m.rotation.x = Math.PI / 2; return m; };
      const tools = { kuas: held(), pena: held(), hapus: held() };
      rod(tools.kuas, .016, .15, 0xb07a3f, -.1); box(.1, .028, .035, 0xc9ced3, 0, 0, -.01, tools.kuas); paint.push(box(.095, .024, .06, 0x111111, 0, 0, .037, tools.kuas));
      paint.push(rod(tools.pena, .028, .15, 0x111111, -.06)); rod(tools.pena, .031, .035, 0xf2f2ea, .03); paint.push(box(.03, .018, .045, 0x111111, 0, 0, .07, tools.pena));
      box(.15, .11, .035, 0xe9e4d8, 0, 0, 0, tools.hapus); box(.09, .075, .05, 0xd6cdb8, .025, -.012, -.01, tools.hapus).rotation.z = .5; box(.05, .05, .045, 0xf5f1e6, -.06, .045, -.005, tools.hapus).rotation.z = -.4;
      PM.g.visible = false; sp = { paint, tools, sf, s, d, ctl, ui, uiOpt, draft, ring, can, mist, cpos: null, pid: null, yaw: Math.atan2(-sf.nx, sf.nz), pitch: .2, acc: 0, hit: null, closing: false, yaw0: Math.atan2(-sf.nx, sf.nz), look: null };
      sp.retarget = on => { ctl.discard(); if (opt.wall) opt.wall.preview = null; freeTiles(draft); snaps.length = 0; draft = surfTiles(on, 1); sp.draft = draft; sp.sf = on; ctl.retarget(on); };
      pl.ry = Math.atan2(-sf.nx, -sf.nz); if (cm) { cm.yaw = sp.yaw; cm.pitch = sp.pitch; } st.camPos = null; st.fovKick = 6; st.vx = st.vz = 0; pl.moving = false;
      sp.guide = createGuide({ T, group: outG, surfs: SURFS.filter(w => w.id !== 'south'), el: ui.el, hit: sprayHit, say: t => ui.say(t),
        centre: () => { const r = c.cv.getBoundingClientRect(), h = sprayHit({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }); return { sf: sp.sf, s: h ? h.s : sp.s, y: h ? h.y : (sp.camY || 1.6) }; },
        onEdit: () => { ctl.end(); sp.pid = null; sp.hit = null; sp.look = null; ui.closePanel(); },
        look: e => { sp.look = e ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null; } });
      uiOpt.guide = sp.guide;
      const bar = ui.el.querySelector && ui.el.querySelector('.gx-top'); if (bar) bar.addEventListener('click', () => sp && sp.guide.setEdit(false), true);   // pakai alat lain = selesai edit panduan
      ui.say('Geser di tembok = melukis · geser di luar tembok = menoleh · joystick = jalan'); c.setPrompt(null);
    }, { dur: 700, zoom: .04 });
  }
  function sprayDestroy() {
    const x = sp; if (!x) return; sp = null; if (c.motionRestore) c.motionRestore(); x.ctl.discard(); if (x.guide) x.guide.destroy(); x.ui.destroy(); freeTiles(x.draft); if (outG.remove) { outG.remove(x.ring); outG.remove(x.can); if (x.mist) { outG.remove(x.mist); x.mist.geometry.dispose(); x.mist.material.dispose(); } Object.values(x.tools).forEach(g => outG.remove(g)); }
    const pl = c.getPl(), PM = c.getPM(), cm = c.getCam && c.getCam(), px = pl.x, pz = pl.z; PM.g.visible = true; PM.g.position.set(px, 0, pz); PM.g.rotation.y = pl.ry; pl.moving = false;
    st.camPos = null; st.fovKick = 5; st.vx = st.vz = 0; if (cm) { cm.yaw = x.yaw; cm.pitch = .12; } c.setPrompt(null);
  }
  function sprayClose() {
    if (!sp || sp.closing) return; if (sp.ctl.busy) { sp.ui.say('Tunggu pengiriman selesai…'); return; }
    if (sp.ctl.dirty() && !sp.uiOpt.closeArmed) { sp.uiOpt.closeArmed = true; sp.ui.say('Belum ditempel! Tekan lagi untuk membuang.'); sp.ui.redraw(); return; }
    sp.closing = true; ext.cross(sprayDestroy, { dur: 650, zoom: .03 });
  }
  function sprayMove(dt, inp) {
    const k = inp.keys || {}, ix = (k.d ? 1 : 0) - (k.a ? 1 : 0) + (inp.jx || 0), iz = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0) - (inp.jy || 0), bd = BOUNDS.out, pl = c.getPl();
    if (k.arrowleft) sp.yaw -= dt * 2; if (k.arrowright) sp.yaw += dt * 2;
    const mv = inp.mv && sp.ctl.cmode === 'hp' ? inp.mv : null; if (mv) { sp.yaw += mv.dyaw; sp.pitch = clamp(mv.pitch, -.9, .9); }   // v68: putar HP = membidik
    const fx = Math.sin(sp.yaw), fz = -Math.cos(sp.yaw), rx = Math.cos(sp.yaw), rz = Math.sin(sp.yaw);
    if (mv && sp.pid == null) { pl.x += fx * mv.fwd + rx * mv.right; pl.z += fz * mv.fwd + rz * mv.right; }   // melangkah sungguhan = mendekat / menjauh dari tembok; v71: saat menyemprot posisi dikunci (hanya membidik)
    let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix; const m = Math.hypot(dx, dz); if (m > 1) { dx /= m; dz /= m; }
    st.vx = approach(st.vx, dx * 3.6, m > .08 ? 9 : 13, dt); st.vz = approach(st.vz, dz * 3.6, m > .08 ? 9 : 13, dt);
    const spd = Math.hypot(st.vx, st.vz); if (spd > .02) { pl.x += st.vx * dt; pl.z += st.vz * dt; }
    if (spd > .4) { const w0 = pl.walk || 0; pl.walk = w0 + dt * 2.2 * spd; if (c.beep && Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) c.beep('step'); }
    pushOut(pl, solids); clampOut(pl); c.getPM().g.position.set(pl.x, 0, pl.z);
    if ((spd > .1 || mv) && sp.pid != null && sp.ev) { if (sp.pid === 'btn') sprayTrack(sp.ev = centerEv()); else if (sp.ty != null && ikuti()) dirTrack(); else sprayTrack(sp.ev); }   // jalan sambil menyemprot
  }
  /* v63: jari menyemprot -> sinar ke tembok. Kena tembok = cat keluar; lepas dari tembok = kaleng berhenti (garis tidak menyambung saat kembali). */
  const sprayTrack = e => {
    const h = sprayHit(e); if (!h) { if (sp.hit) { sp.ctl.end(); sp.hit = null; sp.off = true; } return; }
    if (sp.off) { sp.off = false; sp.hit = h; sp.ctl.begin(h.px, h.py, h.t); return; }
    sp.hit = h; const r = c.cv.getBoundingClientRect ? c.cv.getBoundingClientRect() : { width: c.cv.clientWidth, height: c.cv.clientHeight }, th = Math.tan(cam.fov * Math.PI / 360);
    // v65: putaran kamera dihitung sebagai gerakan jari (px layar) -> saat kamera ikut berputar kaleng tidak dianggap "ditahan" (dulu: cat menumpuk/menetes, garis bergerigi)
    sp.ctl.move(h.px, h.py, e.clientX + (sp.yaw - (sp.y0 || 0)) * r.width / 2 / (th * cam.aspect), e.clientY - (sp.pitch - (sp.p0 || 0)) * r.height / 2 / th, h.t);
  };
  /* v64: kuas selalu tepat di bawah jari. Kamera Ikuti hanya berputar SELAMA jari bergerak (jari diam = kamera berhenti halus),
     jadi kuas tidak lari dari titik yang sedang ditebalkan. */
  /* v67: KAMERA IKUTI = tengah kamera selalu di kuas (seperti kaleng VR mengikuti kepala). Arah kuas (sp.ty, sp.tp) digeser jari 1:1
     (1 px jari = 1 px di tembok di tengah layar); kamera mengejar arah itu dengan halus, sinar kuas selalu dari tengah arah tsb. */
  const ikuti = () => sp && sp.ctl.cmode === 'ikuti' && sp.ctl.mode !== 'hand';
  const dirTrack = () => {
    const d = camDir(sp.ty, sp.tp), h0 = hitSurf(sp.sf, { x: cam.position.x, y: cam.position.y, z: cam.position.z }, d), h = h0 && h0.t < 7 ? h0 : null, f = sp.fp || { x: 0, y: 0 };
    if (!h) { if (sp.hit) { sp.ctl.end(); sp.hit = null; sp.off = true; } return; }
    if (sp.off) { sp.off = false; sp.hit = h; sp.ctl.begin(h.px, h.py, h.t); return; }
    sp.hit = h; sp.ctl.move(h.px, h.py, f.x, f.y, h.t);
  };
  /* v68: GERAK HP di grafiti: bidik dengan titik tengah layar, tahan tombol SEMPROT. Kena tembok = cat keluar, lepas tembok = berhenti. */
  const centerEv = () => { const r = c.cv.getBoundingClientRect ? c.cv.getBoundingClientRect() : { left: 0, top: 0, width: c.cv.clientWidth, height: c.cv.clientHeight }; return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
  function sprayBtn(on) {
    if (!sp) return;
    if (on) { if (sp.pid != null || sp.ctl.mode === 'hand') return; sp.pid = 'btn'; sp.ev = centerEv(); sp.fp = { x: sp.ev.clientX, y: sp.ev.clientY }; const h = sprayHit(sp.ev); if (h) { sp.hit = h; sp.off = false; sp.ctl.begin(h.px, h.py, h.t); } else { sp.hit = null; sp.off = true; } return; }
    if (sp.pid === 'btn') { sp.pid = null; sp.hit = null; sp.off = false; sp.ctl.end(); }
  }
  const sprayHit = (e, sf = sp && sp.sf) => { if (!sp) return null; const r = c.cv.getBoundingClientRect ? c.cv.getBoundingClientRect() : { left: 0, top: 0, width: c.cv.clientWidth, height: c.cv.clientHeight };
    const nx = (e.clientX - r.left) / Math.max(1, r.width) * 2 - 1, ny = 1 - (e.clientY - r.top) / Math.max(1, r.height) * 2;
    const h = hitSurf(sf, { x: cam.position.x, y: cam.position.y, z: cam.position.z }, rayDir(sp.yaw, sp.pitch, cam.fov, cam.aspect, nx, ny)); return h && h.t < 7 ? h : null; };
  // pindah tembok tanpa keluar mode grafiti (hanya bila tidak ada goresan yang belum ditempel)
  const sprayAim = e => { let best = null, on = null; SURFS.forEach(sf => { if (sf.id === 'south' || !sf.studio !== !sp.sf.studio) return; const h = sprayHit(e, sf); if (h && (!best || h.t < best.t)) { best = h; on = sf; } });
    if (!best || on === sp.sf) return best;
    if (sp.ctl.dirty() || sp.ctl.busy) { sp.ui.say('Tempel dulu sebelum pindah tembok.'); return null; }
    sp.retarget(on); return best; };
  // ---------- perabot jalan: lampu, bangku, tong, pohon ----------
  const lamp = (x, z) => { box(.12, 4.4, .12, 0x2b2b2b, x, 2.2, z); box(.9, .12, .12, 0x2b2b2b, x + .35, 4.4, z); box(.3, .1, .3, 0xfff3c4, x + .75, 4.32, z); solidBox(x - .15, z - .15, x + .15, z + .15); };
  [[-3, -12.5], [9, -12.5], [15.5, -12.5], ].forEach(([x, z]) => lamp(x, z));
  const SEATS = [];                                                                                          // titik duduk bangku: {x, z, ry} (ry = arah hadap pemain saat duduk)
  const BENCHES = [[-4.5, -9.6, 0], [3.5, -13.2, 0], [6.8, -14.4, Math.PI]];                               // [x, z, putaran]; bangku ke-3 menghadap TEMBOK UTARA (grafiti)
  BENCHES.forEach(([x, z, r]) => { const g = new T.Group(); box(1.8, .1, .5, 0x8a5a34, 0, .5, 0, g); box(1.8, .5, .08, 0x8a5a34, 0, .82, -.22, g); box(.1, .5, .5, 0x2b2b2b, -.8, .25, 0, g); box(.1, .5, .5, 0x2b2b2b, .8, .25, 0, g); g.position.set(x, 0, z); g.rotation.y = r; outG.add(g);
    const bs = Math.sin(r), bc = Math.cos(r), side = Math.abs(bs) > .5;
    solidBox(x - (side ? .3 : 1), z - (side ? 1 : .3), x + (side ? .3 : 1), z + (side ? 1 : .3));
    [-.45, .45].forEach(sx => SEATS.push({ x: x + sx * bc - .04 * bs, z: z - sx * bs - .04 * bc, ry: r })); });      // dua tempat duduk per bangku
  [[-7.3, -17.5], [18.9, -17.5], [-9.3, -10.5]].forEach(([x, z]) => { box(.7, 1, .7, 0x3d6b4a, x, .5, z); solidBox(x - .35, z - .35, x + .35, z + .35); });
  [[10.5, -4.2], [18.6, -5], [-7.5, -15.4], [18.8, -15.4]].forEach(([x, z]) => { const g = new T.Group(); const tr = new T.Mesh(new T.CylinderGeometry(.12, .17, 2.4, 7), mat(0x5a3d26)); tr.position.y = 1.2; g.add(tr);
    [[0, 3.1, 0, 1.25], [.5, 2.5, .3, .9], [-.4, 2.6, -.3, .85]].forEach(([a, b, d2, r]) => { const f = new T.Mesh(new T.IcosahedronGeometry(r, 0), mat(0x3f7d3a)); f.position.set(a, b, d2); g.add(f); });
    box(.9, .35, .9, 0x6b6b70, 0, .17, 0, g); g.position.set(x, 0, z); outG.add(g); solidBox(x - .45, z - .45, x + .45, z + .45); });
  // ---------- POP-UP STORE (pojok tenggara): kaos pre order & ready + cermin ----------
  const { x0: SX, z0: SZ, x1: EX, z1: EZ } = STALL, white = 0xf6f4ee, gold = 0xc99a52, ink = 0x151515;
  { const cx = (SX + EX) / 2, cz = (SZ + EZ) / 2, w = EX - SX, d = EZ - SZ;
    box(w, .03, d, white, cx, .015, cz); box(w, .04, .08, 0xffb547, cx, .025, SZ); box(.08, .04, d, 0xffb547, SX, .025, cz);        // alas + garis lampu
    box(.16, 3.1, d, white, EX - .08, 1.55, cz); box(w, 3.1, .16, white, cx, 1.55, EZ - .08);                                        // dinding belakang
    solidBox(EX - .25, SZ, EX, EZ, 3.1); solidBox(SX, EZ - .25, EX, EZ, 3.1);
    [[SX + .1, SZ + .1], [SX + .1, EZ - .3], [EX - .3, SZ + .1]].forEach(([x, z]) => { box(.14, 3.1, .14, gold, x, 1.55, z); solidBox(x - .08, z - .08, x + .08, z + .08); });
    box(.22, .55, d, white, SX + .1, 3.3, cz); box(w, .55, .22, white, cx, 3.3, SZ + .1); box(w, .06, d, white, cx, 3.6, cz);        // kanopi
    sign('FVCKTHERULES', 3.6, .42, SX - .02, 3.3, cz, '#151515', '#f6f4ee', outG, -Math.PI / 2); sign('POP-UP STORE', 3.2, .42, cx, 3.3, SZ - .02, '#151515', '#f6f4ee', outG, Math.PI);
    box(1.15, 2.15, .06, ink, 18.6, 1.15, EZ - .2); const mir = box(1, 2, .02, 0xaebfd0, 18.6, 1.15, EZ - .24);                     // cermin
    mir.material = basic({ color: 0x9fb4c8 }); sign('CERMIN', .9, .24, 18.6, 2.45, EZ - .18, '#f6f4ee', '#151515', outG, Math.PI); }
  // rak gantung PRE ORDER (dinding selatan) & READY STOCK (dinding timur): hanger + kaos + rel PERSIS seperti indoor (dibangun game.js lewat c.setRack),
  // jarak antar hanger sama dengan indoor (.8 m). Di sini hanya posisi/arah & papan nama.
  const SPX = .8, KIT = { pre: { label: 'PRE ORDER', n: 4, x: 16.3, z: EZ - .7, dx: 1, dz: 0, ry: Math.PI }, ready: { label: 'READY STOCK', n: 5, x: EX - .7, z: 4.5, dx: 0, dz: 1, ry: -Math.PI / 2 } };
  const outPg = new T.Group(); outG.add(outPg); let outHangers = [];
  Object.values(KIT).forEach(k => {
    const len = (k.n - 1) * SPX + .95, hx = k.dx ? len / 2 : .42, hz = k.dz ? len / 2 : .42; solidBox(k.x - hx, k.z - hz, k.x + hx, k.z + hz);
    const g = new T.Group(); g.position.set(k.x, 0, k.z); g.rotation.y = k.ry; outG.add(g); sign(k.label, 1.5, .26, 0, 2.45, -.1, '#151515', '#f6f4ee', g); });
  let rackSig = '';
  function fillRacks() {
    const all = (c.getProducts && c.getProducts()) || [], sig = all.map(p => [p.id, p.badge, p.name, (p.colors || [])[0], p.priceN, p.thumb, p.design, p.status].join('|')).join(';'); if (sig === rackSig) return; rackSig = sig;
    const hs = [], rs = [];
    Object.entries(KIT).forEach(([badge, k]) => {
      const part = all.filter(p => p.badge === badge).slice(0, k.n); if (!part.length) return;
      const span = (part.length - 1) * SPX, len = span + .95, ox = k.x - k.dx * span / 2, oz = k.z - k.dz * span / 2;
      part.forEach((p, i) => hs.push({ p, x: ox + k.dx * i * SPX, z: oz + k.dz * i * SPX, ry: k.ry, ph: i * 1.7, out: true }));
      rs.push({ cx: k.x, cz: k.z, sx: k.dx ? len : .05, sz: k.dz ? len : .05, out: true, ends: [[k.x - k.dx * len / 2, k.z - k.dz * len / 2], [k.x + k.dx * len / 2, k.z + k.dz * len / 2]] });
    });
    outHangers = hs; if (c.setRack) c.setRack(outPg, hs, rs);
  }
  const tryStall = () => { trk('cermin', 'pop-up store'); const run = () => { const pl = c.getPl(); pl.x = 17.6; pl.z = 5.4; pl.ry = Math.PI * 1.25; c.getPM().g.position.set(pl.x, 0, pl.z); c.getPM().g.rotation.y = pl.ry; if (c.tryOn) c.tryOn.open(['pre', 'ready']); }; ext.cross(run, { dur: 700, zoom: .03 }); };
  // ---------- PAGAR KAWAT ----------
  [[STORE.x1, FENCE.gap[0]], [FENCE.gap[1], W.R]].forEach(([a, b]) => { const len = b - a, h = 2.3;
    const t = tex(Math.round(len * 100), h * 100, (g, W2, H2) => { g.clearRect(0, 0, W2, H2); g.strokeStyle = '#26282b'; g.lineWidth = 2.5; for (let x = -H2; x < W2 + H2; x += 18) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + H2, H2); g.moveTo(x, H2); g.lineTo(x + H2, 0); g.stroke(); } });
    const m = new T.Mesh(new T.PlaneGeometry(len, h), basic({ map: t, transparent: true, alphaTest: .2, side: T.DoubleSide })); m.position.set((a + b) / 2, h / 2 + .05, FENCE.z); outG.add(m);
    box(len, .05, .05, 0x2b2d30, (a + b) / 2, h + .05, FENCE.z); const n = Math.ceil(len / 2.6); for (let i = 0; i <= n; i++) box(.1, h + .2, .1, 0x2b2d30, a + len * i / n, (h + .2) / 2, FENCE.z);
    solidBox(a, FENCE.z - .08, b, FENCE.z + .08); });
  // ---------- interior rumah poster (zona 'house'): poster kiri, papan kaca STIKER ZONE tengah, cermin kanan, pintu keluar kiri-depan ----------
  const RZ = [-5, 4];
  const woodT = tex(512, 512, (g, W2) => { for (let i = 0; i < 8; i++) { const l = 62 + (rnd() * 12 | 0); g.fillStyle = `rgb(${l + 80},${l + 52},${l + 24})`; g.fillRect(0, i * 64, W2, 62); g.fillStyle = 'rgba(40,24,10,.5)'; g.fillRect(0, i * 64 + 62, W2, 2); for (let k = 0; k < 10; k++) { g.fillStyle = 'rgba(60,36,14,.18)'; g.fillRect(rnd() * W2, i * 64 + rnd() * 60, 30 + rnd() * 90, 1.5); } } });
  woodT.wrapS = woodT.wrapT = T.RepeatWrapping; woodT.repeat.set(3, 3);
  { const f = new T.Mesh(new T.BoxGeometry(12.4, .2, 9.4), mat(0xffffff, { map: woodT })); f.position.set(HX + 6, -.1, -.5); homeG.add(f); }
  box(12.4, .15, 9.4, 0xe9e2d2, HX + 6, 3.7, -.5, homeG);
  box(12.4, 3.7, .3, 0xd9d2c3, HX + 6, 1.85, RZ[0] - .15, homeG); box(12.4, 3.7, .3, 0xd9d2c3, HX + 6, 1.85, RZ[1] + .15, homeG); box(.3, 3.7, 9.4, 0xd9d2c3, HX - .15, 1.85, -.5, homeG); box(.3, 3.7, 9.4, 0xd9d2c3, HX + 12.15, 1.85, -.5, homeG);
  box(12.4, .14, .06, 0x5a4636, HX + 6, .07, RZ[0] + .03, homeG);
  for (let i = 0; i < 3; i++) { box(1.2, 1.7, .06, 0x111111, HX + 2.2 + i * 1.5, 1.9, RZ[0] + .06, homeG); box(1.0, 1.5, .07, 0xe9e4d8, HX + 2.2 + i * 1.5, 1.9, RZ[0] + .1, homeG); }   // bingkai poster kosong (isi nanti)
  box(1.3, 2.4, .1, 0x111111, HX + 1.2, 1.2, RZ[1] - .05, homeG); sign('KELUAR', 1.1, .3, HX + 1.2, 2.6, RZ[1] - .08, '#fff', '#222', homeG, Math.PI);
  box(1.75, 2.55, .08, 0x222222, HX + 6.5, 1.55, RZ[0] + .06, homeG);
  let gcv = null, gtx = null;                                                                           // kanvas kaca stiker dibuat saat pertama masuk rumah
  const glass = new T.Mesh(new T.PlaneGeometry(1.6, 2.4), basic({ color: 0xbfe0ea, transparent: true, opacity: .5 })); glass.position.set(HX + 6.5, 1.55, RZ[0] + .12); homeG.add(glass);
  { const stx = tex(256, 768, (g) => { g.fillStyle = '#111'; g.fillRect(0, 0, 256, 768); g.translate(128, 384); g.rotate(-Math.PI / 2); g.fillStyle = '#ffd51e'; g.font = '800 120px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STIKER ZONE', 0, 0); });
    const m = new T.Mesh(new T.PlaneGeometry(.55, 1.65), basic({ map: stx })); m.position.set(HX + 8.1, 1.55, RZ[0] + .12); homeG.add(m); }   // tulisan di SAMPING kaca
  box(1.2, 2.2, .08, 0x222222, HX + 10.4, 1.4, RZ[0] + .06, homeG); box(1.0, 2.0, .04, 0x9fc6d9, HX + 10.4, 1.4, RZ[0] + .1, homeG);                            // cermin kecil
  const sWall = c.wallApi ? c.wallApi('sticker') : null; let dirtyS = true, lastS = 0;
  function paintGlass() {
    if (!gcv) { gcv = mkCv(1024, 1536); gtx = new T.CanvasTexture(gcv); gtx.colorSpace = T.SRGBColorSpace; gtx.anisotropy = 4; glass.material = basic({ map: gtx, transparent: true }); }
    const g = gcv.getContext('2d'); g.clearRect(0, 0, 1024, 1536); g.fillStyle = 'rgba(190,225,235,.5)'; g.fillRect(0, 0, 1024, 1536); if (sWall) sWall.drawInto(g, 0, 0, 1024, 1536, 1024, 1536); gtx.needsUpdate = true; }
  if (sWall) { sWall.onChange(() => { dirtyS = true; }); if (sWall.onError) sWall.onError(m => warnWall(m, 'sticker')); }
  // bayangan bulat di bawah karakter
  const blob = new T.Mesh(new T.CircleGeometry(.5, 20), basic({ color: 0x000000, transparent: true, opacity: .3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); blob.rotation.x = -Math.PI / 2; scene.add(blob);
  // ---------- peralihan: CROSS-DISSOLVE (tanpa layar hitam) ----------
  // cross(fn): minta potret frame yang sedang tampil, jalankan fn (ganti zona/kamera), lalu potret memudar sambil zoom halus.
  // Potret diambil di afterRender() (frame yang sama dengan render, sehingga isi kanvas WebGL masih valid tanpa preserveDrawingBuffer).
  let ov = null, ovCtx = null, ovAnim = null, snapReq = null;
  const mkOv = () => { if (ov || typeof document === 'undefined' || !document.body || !document.body.appendChild) return; try {
    ov = document.createElement('canvas'); ov.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;z-index:5;pointer-events:none;display:none;transform-origin:50% 58%;will-change:opacity,transform';
    ovCtx = ov.getContext('2d'); document.body.appendChild(ov); } catch { ov = null; ovCtx = null; } };
  ext.cross = function (fn, o = {}) {
    mkOv(); if (!ov || !ovCtx || snapReq) { fn(); return; }
    const req = { fn, dur: o.dur || 850, zoom: o.zoom == null ? .05 : o.zoom, ran: false };
    req.run = () => { if (!req.ran) { req.ran = true; fn(); } };
    req.to = setTimeout(() => { if (snapReq === req) { snapReq = null; req.run(); } }, 600);        // cadangan bila tab tersembunyi / render ditunda
    snapReq = req;
  };
  ext.afterRender = function () {
    if (!snapReq) return; const r = snapReq; snapReq = null; clearTimeout(r.to);
    let shot = false;
    try {
      if (ovAnim) { try { ovAnim.cancel(); } catch { } ovAnim = null; }
      const w = c.cv.width, h = c.cv.height; if (w > 0 && h > 0) { if (ov.width !== w) ov.width = w; if (ov.height !== h) ov.height = h; ovCtx.drawImage(c.cv, 0, 0); shot = true; }
    } catch { shot = false; }
    if (shot) { ov.style.display = 'block'; ov.style.opacity = '1'; ov.style.transform = 'none'; }
    r.run();
    if (!shot) return;
    try {
      if (ov.animate) { ovAnim = ov.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(' + (1 + r.zoom) + ')' }], { duration: r.dur, easing: 'cubic-bezier(.3,0,.2,1)', fill: 'forwards' });
        ovAnim.onfinish = () => { try { ovAnim.cancel(); } catch { } ov.style.display = 'none'; ov.width = ov.height = 1; }; }
      else { ov.style.transition = 'opacity ' + r.dur + 'ms ease'; requestAnimationFrame(() => { ov.style.opacity = '0'; }); setTimeout(() => { ov.style.display = 'none'; ov.style.transition = 'none'; ov.width = ov.height = 1; }, r.dur + 50); }
    } catch { ov.style.display = 'none'; }
  };
  let hud = null, hint = null;
  const mkHud = () => { if (hud || typeof document === 'undefined' || !document.body || !document.body.appendChild) return; try {
    hud = document.createElement('button'); hud.textContent = '✕'; hud.setAttribute('aria-label', 'Keluar dari mode pinalti');
    hud.style.cssText = 'position:fixed;left:calc(12px + env(safe-area-inset-left,0px));top:calc(64px + env(safe-area-inset-top,0px));width:44px;height:44px;padding:0;border-radius:50%;background:#e5252a;color:#111;border:2px solid #111;box-shadow:0 2px 0 #111;font:700 20px/40px system-ui,sans-serif;text-align:center;text-transform:none;z-index:50;display:none;cursor:pointer';
    hud.addEventListener('click', () => endPen()); document.body.appendChild(hud);
    hint = document.createElement('div'); hint.textContent = 'swipe untuk menendang';
    hint.style.cssText = 'position:fixed;left:0;right:0;bottom:calc(5px + env(safe-area-inset-bottom,0px));text-align:center;z-index:50;font:500 11px/1 system-ui,sans-serif;color:#f3efe6;opacity:.85;text-shadow:0 1px 2px #000;pointer-events:none;display:none';
    document.body.appendChild(hint); } catch { hud = null; } };
  const hudOn = on => { if (hud) hud.style.display = on ? 'block' : 'none'; if (hint) hint.style.display = on ? 'block' : 'none'; };
  const hudSet = () => { };                          // mode pinalti bersih: tidak ada tulisan di layar
  // tombol aksi lapangan: 'pinalti' (dan 'grafiti' bila dekat tembok lapangan), sejajar di tengah bawah
  let dock = null, dockKey = '', dockSurf = null, dockHold = 0;
  const mkDock = () => { if (dock || typeof document === 'undefined' || !document.body || !document.body.appendChild) return; try {
    dock = document.createElement('div'); dock.id = 'fieldDock'; dock.style.cssText = 'position:fixed;left:50%;bottom:150px;transform:translateX(-50%);display:none;gap:10px;z-index:12;pointer-events:none';
    const mk = (txt, fn) => { const b = document.createElement('button'); b.textContent = txt; b.style.cssText = 'pointer-events:auto;min-width:104px;padding:10px 20px;border-radius:999px;border:2px solid #111;background:#fffdf3;color:#111;font:600 14px system-ui,sans-serif;text-transform:none;box-shadow:0 3px 0 #111;cursor:pointer'; b.addEventListener('click', e => { e.stopPropagation(); fn(); }); return b; };
    dock.pen = mk('pinalti', () => startPen()); dock.gra = mk('grafiti', () => { if (dockSurf) startSpray(dockSurf); });
    dock.append(dock.pen, dock.gra); (document.querySelector('#hud') || document.body).appendChild(dock); } catch { dock = null; } };
  const fieldWall = () => { if (st.zone !== 'out' || !inField()) return null; const pl = c.getPl(); let r = null, rd = 3.2;
    SURFS.forEach(sf => { if (!sf.field) return; const dx = pl.x - sf.ox, dz = pl.z - sf.oz, dd = dx * sf.nx + dz * sf.nz, ss = dx * sf.ux + dz * sf.uz; if (dd > 0 && dd < rd && ss > -.3 && ss < sf.len + .3) { r = sf; rd = dd; } }); return r; };
  const dockHide = () => { if (dock && dockKey) { dock.style.display = 'none'; dockKey = ''; } };
  const fieldKey = () => { const off = sp || auto || pen.active || performance.now() < dockHold || st.zone !== 'out' || !inField(), w = off ? null : fieldWall(); return { w, key: off ? '' : w ? 'pg' : 'p' }; };
  ext.fieldAct = () => fieldKey().key; ext.startPen = () => startPen();           // 'p' = hanya pinalti, 'pg' = pinalti + grafiti, '' = tidak ada
  const dockUpdate = () => { mkDock(); if (!dock) return; const { w, key } = fieldKey();
    dockSurf = w; if (key === dockKey) return; dockKey = key; dock.style.display = key ? 'flex' : 'none'; dock.gra.style.display = w ? '' : 'none'; };
  // ---------- jalan otomatis lewat pintu ----------
  // ---------- DUDUK DI BANGKU ----------
  // go (melangkah ke kursi) -> settle (tunggu animasi jalan reda, simpan pose kaki) -> seated (kaki ditekuk) -> up (bangun)
  let sitS = null, _sit = null;
  const SIT_ANG = 80 * Math.PI / 180, SIT_BONES = ['LeftUpperLeg', 'LeftLowerLeg', 'RightUpperLeg', 'RightLowerLeg'];
  const sitTmp = () => _sit || (_sit = { inv: new T.Matrix4(), vp: new T.Vector3(), vs: new T.Vector3(), qp: new T.Quaternion(), qw: new T.Quaternion(), qr: new T.Quaternion(), ax: new T.Vector3(1, 0, 0) });
  function sitCapture(H) {
    if (!sitS) return; sitS.base = null; sitS.basePM = H;
    if (H && H.glb && H.root) { const b = SIT_BONES.map(n => H.root.getObjectByName(n)); if (b.every(Boolean)) { sitS.bones = b; sitS.base = b.map(x => x.quaternion.clone()); } }
  }
  function sitRestore() { const s = sitS; if (s && s.base && s.bones) s.bones.forEach((b, i) => b.quaternion.copy(s.base[i])); }
  function sitPose(H) {                                                              // dipanggil tiap frame SESUDAH animHuman
    const s = sitS; if (!s || s.phase === 'go' || s.phase === 'settle') return;
    if (s.basePM !== H) sitCapture(H);
    const k = s.k;
    if (H.glb && s.base) {
      const t = sitTmp(), g = H.g; g.updateMatrixWorld(true);
      const rot = (b, base, ang) => {                                                // putar tulang di ruang karakter (sumbu x = kiri-kanan), tanpa menumpuk
        t.inv.copy(g.matrixWorld).invert().multiply(b.parent.matrixWorld); t.inv.decompose(t.vp, t.qp, t.vs);
        t.qr.setFromAxisAngle(t.ax, ang); t.qw.copy(t.qp).multiply(base).premultiply(t.qr); b.quaternion.copy(t.qp.invert()).multiply(t.qw); b.updateMatrixWorld(true); };
      const B = s.bones, Q0 = s.base;
      rot(B[0], Q0[0], -SIT_ANG * k); rot(B[2], Q0[2], -SIT_ANG * k);                // paha ke depan
      rot(B[1], Q0[1], SIT_ANG * k); rot(B[3], Q0[3], SIT_ANG * k);                  // betis kembali tegak
      H.g.position.y = -.22 * k;
    } else if (!H.glb && H.L && H.R) { H.L.rotation.x = H.R.rotation.x = -Math.PI / 2 * k; H.g.position.y = -.3 * k; }   // tubuh balok: kaki lurus ke depan
  }
  function sitDown(seat) {
    if (sitS || auto || sp || pen.active) return; const pl = c.getPl();
    c.beep && c.beep('step'); trk('duduk', 'bangku'); c.setPrompt(null);
    sitS = { seat, phase: 'go', t: 0, k: 0, x0: pl.x, z0: pl.z, base: null, bones: null, basePM: null }; st.vx = st.vz = 0;
  }
  function standUp() { if (!sitS || sitS.phase !== 'seated' || sitS.t < .3) return; sitS.phase = 'up'; c.beep && c.beep('step'); c.setPrompt(null); }
  function sitFinish() {
    const s = sitS, pl = c.getPl(), PM = c.getPM(); sitRestore(); PM.g.position.y = 0; sitS = null;
    pl.x = s.seat.x + Math.sin(s.seat.ry) * 1; pl.z = s.seat.z + Math.cos(s.seat.ry) * 1; pushOut(pl, solids); pl.moving = false; st.vx = st.vz = 0; PM.g.position.set(pl.x, 0, pl.z); c.setPrompt(null);
  }
  function sitUpdate(dt, inp) {
    const s = sitS, pl = c.getPl(), PM = c.getPM(), k = inp.keys || {}, se = s.seat; s.t += dt;
    const turn = () => { let da = se.ry - pl.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); pl.ry += da * Math.min(1, dt * 10); };
    if (s.phase === 'go') {
      const u = Math.min(1, s.t / .45), e = u * u * (3 - 2 * u); pl.x = s.x0 + (se.x - s.x0) * e; pl.z = s.z0 + (se.z - s.z0) * e; turn();
      pl.moving = true; const w0 = pl.walk || 0; pl.walk = w0 + dt * 8; if (c.beep && Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) c.beep('step');
      if (u >= 1) { s.phase = 'settle'; s.t = 0; }
    } else if (s.phase === 'settle') {
      pl.moving = false; pl.x = se.x; pl.z = se.z; turn();
      if (s.t > .8 || !PM.glb || PM.blend < .03) { pl.ry = se.ry; sitCapture(PM); s.phase = 'seated'; s.t = 0; }
    } else if (s.phase === 'seated') {
      s.k = approach(s.k, 1, 7, dt); pl.x = se.x; pl.z = se.z; pl.ry = se.ry; pl.moving = false; c.setPrompt('PRESS E · BANGUN');
      const mv = Math.hypot((k.d ? 1 : 0) - (k.a ? 1 : 0) + (inp.jx || 0), (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0) - (inp.jy || 0)); if (mv > .5) standUp();
    } else if (s.phase === 'up') {
      s.k = approach(s.k, 0, 9, dt); if (s.k < .03) { sitFinish(); return; }
    }
    PM.g.position.set(pl.x, PM.g.position.y, pl.z); PM.g.rotation.y = pl.ry;
  }
  let auto = null;                                  // {t,T,dx,dz,tx,tz,door,then,fired}: berjalan lurus ke arah (dx,dz) sambil merapat ke sumbu pintu (tx atau tz)
  function autoStep(dt) {
    const a = auto, pl = c.getPl(), PM = c.getPM(); a.t += dt; const dx = a.dx || 0, dz = a.dz || 0;
    if (a.tx != null) pl.x = approach(pl.x, a.tx, 6, dt); if (a.tz != null) pl.z = approach(pl.z, a.tz, 6, dt);
    pl.x += dx * 2.5 * dt; pl.z += dz * 2.5 * dt; let da = Math.atan2(dx, dz) - pl.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); pl.ry += da * Math.min(1, dt * 12);
    pl.moving = true; const w0 = pl.walk; pl.walk += dt * 8; if (c.beep && Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) c.beep('step');
    PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; st.vx = dx * 2.5; st.vz = dz * 2.5;
    if (a.t >= a.T) { if (a.then) { if (!a.fired) { a.fired = true; a.then(); } if (a.t > a.T + 1.2) { auto = null; pl.moving = false; } } else { auto = null; pl.moving = false; st.vx = st.vz = 0; } }
  }
  // ---------- zona ----------
  function setZone(z, x, zz, ry, walk) {
    const PM = c.getPM(), pl = c.getPl(), cm = c.getCam && c.getCam(); st.zone = z; const home = z === 'house'; if (home) trk('rumah', 'masuk rumah poster');
    outG.visible = !home; homeG.visible = home; scene.background = new T.Color(home ? IN_BG : OUT_BG); scene.fog = home ? null : new T.Fog(OUT_BG, 35, 190);
    if (home) { allWalls().forEach(w => w.stop()); if (sWall) sWall.start(); dirtyS = true; } else { if (sWall) sWall.stop(); vipLive = false; allWalls().forEach(w => { if (!vipWall(w)) w.start(); }); SURFS.forEach(w => { w.dirty = true; }); boardObjs.forEach(o => { o.dirty = true; }); }
    if (PM.g.parent !== scene) scene.add(PM.g);                                      // karakter harus ada di scene yang dirender
    pl.x = x; pl.z = zz; pl.ry = ry; PM.g.position.set(x, 0, zz); PM.g.rotation.y = ry; PM.g.visible = true;
    st.vx = st.vz = 0; st.camPos = null; st.fovKick = 9; st.doorOpen = walk && walk.door ? 1 : 0;
    st.revealTo = Math.PI - ry; st.reveal = walk && walk.yaw != null ? 1 : 0;       // yaw kamera yang menghadap searah pemain = PI - ry
    if (cm) { cm.yaw = walk && walk.yaw != null ? walk.yaw : st.revealTo; cm.pitch = .12; }
    auto = walk ? { t: 0, T: walk.T, tx: walk.tx, tz: walk.tz, dx: walk.dx || 0, dz: walk.dz || 0, door: !!walk.door } : null; pl.moving = !!walk;
  }
  const hDoorX = HOUSE.x0, hDoorZ = HOUSE.doorZ;
  const goHouseOut = () => { if (auto) return; c.beep && c.beep('door'); auto = { t: 0, T: .42, tz: hDoorZ, dx: 1, then: () => ext.cross(() => setZone('house', HX + 1.2, 3.55, Math.PI, { T: .6, tx: HX + 1.2, dz: -1 }), { dur: 900 }) }; c.setPrompt(null); };
  const goHouseIn = () => { if (auto) return; c.beep && c.beep('door'); auto = { t: 0, T: .42, tx: HX + 1.2, dz: 1, then: () => ext.cross(() => setZone('out', hDoorX - .55, hDoorZ, -Math.PI / 2, { T: .7, tz: hDoorZ, dx: -1 }), { dur: 900 }) }; c.setPrompt(null); };
  const goStore = () => { if (auto) return; c.beep && c.beep('door'); st.doorOpen = 1; auto = { t: 0, T: .5, tz: DOOR_Z, dx: -1, door: true, then: () => ext.cross(() => { auto = null; c.exitToStore(); }, { dur: 850 }) }; c.setPrompt(null); };
  // ---------- spot interaksi (x,z,lim = radius; atau box:[x0,z0,x1,z1]) ----------
  const SPOTS = [
    { x: DOOR_X + 1, z: DOOR_Z, lim: 1.7, t: 'PRESS E · MASUK TOKO', go: goStore },
    ...SEATS.map(q => ({ x: q.x, z: q.z, lim: 1.25, t: 'PRESS E · DUDUK', go: () => sitDown(q) })),
    { x: 18.6, z: EZ - 1.1, lim: 1.3, t: 'PRESS E · CERMIN · COBA KAOS', go: tryStall },
    { x: 16.2, z: EZ - 1.3, lim: 1.6, t: 'PRESS E · KAOS PRE ORDER', go: tryStall },
    { x: EX - 1.3, z: 4, lim: 1.6, t: 'PRESS E · KAOS READY STOCK', go: tryStall },
    ...BOARDS.map((b, i) => ({ x: b.x, z: b.z + (b.face === 's' ? 1.6 : -1.6), lim: 1.5, t: () => 'PRESS E · TEMPEL STIKER' + (b.vip && !buyerOk ? ' 🔒' : ''), go: () => b.vip ? vipOnly('stiker', () => c.openSticker && c.openSticker({ wall: boardObjs[i].wall })) : c.openSticker ? c.openSticker({ wall: boardObjs[i].wall }) : c.toast('Editor stiker: segera') })),
    { zn: 'house', x: HX + 1.2, z: 3.0, lim: 1.4, t: 'PRESS E · KELUAR', go: goHouseIn },
    { zn: 'house', x: HX + 6.5, z: RZ[0] + 1.6, lim: 2.2, t: 'PRESS E · TEMPEL STIKER', go: () => c.openSticker ? c.openSticker({ wall: sWall }) : c.toast('Editor stiker: segera') },
    { zn: 'house', x: HX + 10.4, z: RZ[0] + 1.6, lim: 1.4, t: 'PRESS E · COBA KAOS', go: () => { trk('cermin', 'rumah poster'); const PM = c.getPM(), pl = c.getPl(); const run = () => { pl.x = HX + 10.4; pl.z = -2.3; pl.ry = Math.PI; pl.moving = false; PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; if (c.tryOn) c.tryOn.open(); else c.toast('Coba kaos belum siap'); }; ext.cross(run, { dur: 700, zoom: .03 }); } }];
  const pv = (v) => typeof v === 'function' ? v() : v;
  /* area VIP: semua boleh masuk & melihat; melukis tembok VIP dan memutar lagu DJ hanya akun toko yang punya pesanan dp/lunas */
  let buyerOk = false, buyerBusy = false;
  if (c.profile && c.profile.onAuth) c.profile.onAuth(u => { buyerOk = false; if (u) c.profile.isBuyer().then(v => { buyerOk = v; }); });
  const vipNotice = k => c.vipNotice ? c.vipNotice(k) : c.toast('Area interaksi khusus pembeli. Login menggunakan email yang dipakai saat membeli.');
  async function vipOnly(kind, go) {
    const pr = c.profile; if (buyerBusy) return;
    if (pr && pr.user && !buyerOk) { buyerBusy = true; c.toast('Mengecek pesananmu…'); try { buyerOk = await pr.isBuyer(true); } finally { buyerBusy = false; } }
    if (!buyerOk) { trk('vip', pr && pr.user ? 'bukan pembeli' : 'perlu login'); vipNotice(kind); return; }
    trk('vip', kind === 'grafiti' ? 'melukis' : kind); go(); }
  const vipSpray = sf => vipOnly('grafiti', () => startSpray(sf));
  /* video layar DJ juga menyala dari luar VIP (pojok kopi & sekitarnya) saat cukup dekat; dari luar menunggu grafiti selesai dimuat dulu supaya tidak berebut */
  let djOn = false, djT = 0;
  const djNear = (pl, iv) => { const n = iv || Math.hypot(pl.x - DJ.x, pl.z - DJ.z + 6.7) < (djT ? 41 : 36), now = performance.now(); if (!n) djT = 0; else if (!djT) djT = now;
    djOn = n && (iv || djOn || !ext.loading && now - djT > 1500 || now - djT > 12000); if (c.dj && c.dj.setNear) c.dj.setNear(n); if (djScr) djScr.setOn(djOn); };
  const openDJ = () => { trk('vip', 'dj set'); if (c.dj) c.dj.open(); else c.toast('DJ SET belum siap'); };
  const near = () => { const pl = c.getPl(); let b = null, bd = 1e9; SPOTS.forEach(s => { if ((s.zn || 'out') !== st.zone) return; let d;
    if (s.box) { const [a, b2, cc, dd] = s.box; if (pl.x < a || pl.x > cc || pl.z < b2 || pl.z > dd) return; d = 5; } else { d = Math.hypot(pv(s.x) - pl.x, pv(s.z) - pl.z); if (d >= s.lim) return; }
    if (d < bd) { b = typeof s.t === 'function' ? { ...s, t: s.t() } : s; bd = d; } });
    if (st.zone === 'out') outHangers.forEach(h => { const d = Math.hypot(h.x - pl.x, h.z - pl.z); if (d < 1.5 && d < bd) { b = { t: 'PRESS E · ' + String(h.p.name).toUpperCase() + ' · ' + (c.rp ? c.rp(h.p.priceN) : ''), go: () => c.openProduct && c.openProduct(h.p.id) }; bd = d; } });
    if (st.zone === 'out' && !sp) { const d = Math.min(Math.hypot(DJ.x - pl.x, DJ.z - pl.z), Math.hypot(STAGE.x - pl.x, STAGE.z + .2 - pl.z) + .8); if (d < 2.6 && d < bd) { b = { t: 'PRESS E · DJ SET' + (buyerOk ? '' : ' 🔒'), go: openDJ }; bd = d; } }
    if (st.zone === 'out' && !sp && !inPop(pl)) !floorY(pl.x, pl.z) && SURFS.forEach(sf => { if (sf.field) return; const dx = pl.x - sf.ox, dz = pl.z - sf.oz, dd = dx * sf.nx + dz * sf.nz, ss = dx * sf.ux + dz * sf.uz;                 // di depan tembok (maks 3,2 m): boleh melukis
      if (4 < bd && dd > 0 && dd < 3.2 && ss > -.3 && ss < sf.len + .3) { b = { t: 'PRESS E · LUKIS ' + sf.name + (sf.studio && !buyerOk ? ' 🔒' : ''), go: () => sf.studio ? vipSpray(sf) : startSpray(sf) }; bd = 4; } });
    return b; };
  // ---------- mode penalti (gawang selatan; kamera di belakang bola menghadap selatan, kanan layar = -x) ----------
  const bodyCls = (n, on) => { const l = typeof document !== 'undefined' && document.body && document.body.classList; if (l) l[on ? 'add' : 'remove'](n); };
  const inField = () => { const p = c.getPl(); return st.zone === 'out' && p.x >= F.x0 && p.x <= F.x1 && p.z >= F.z0 && p.z <= F.z1; };
  ext.kick = () => { if (pen.active || sp || auto || !inField()) return false; const pl = c.getPl(), b = st.ball; if (Math.hypot(pl.x - b.x, pl.z - b.z) > 1.5) { c.toast('Dekati bola dulu'); return true; }
    b.vx = Math.sin(pl.ry) * 10; b.vz = Math.cos(pl.ry) * 10; b.vy = 3.5; c.beep && c.beep('step'); return true; };
  function startPen() {
    if (pen.active || auto) return; trk('pinalti', 'mulai'); mkHud(); c.setPrompt(null); dockHold = performance.now() + 1600; if (dock) { dock.style.display = 'none'; dockKey = ''; }
    ext.cross(() => {
      const PM = c.getPM(); pen.active = true; pen.state = 'aim'; pen.aim = 0; pen.power = 0; pen.drag = null; pen.dive = 0; st.ball.x = F.cx; st.ball.z = F.pen; st.ball.y = .18; st.ball.vx = st.ball.vz = st.ball.vy = 0;
      PM.g.visible = false; bodyCls('infield', false); bodyCls('inpen', true); lean.rotation.z = 0; hudOn(true); c.setPrompt(null); st.fovKick = 6;
    }, { dur: 700, zoom: .04 });
  }
  function endPen() {
    if (!pen.active) return;
    ext.cross(() => { bodyCls('inpen', false); pen.active = false; mark.visible = false; hudOn(false); const PM = c.getPM(), pl = c.getPl(); PM.g.visible = true; pl.x = F.cx; pl.z = F.pen - 1.6; pl.ry = 0; PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; st.camPos = null; st.vx = st.vz = 0; st.fovKick = 6; const cm = c.getCam && c.getCam(); if (cm) cm.yaw = Math.PI; lean.rotation.z = 0; }, { dur: 700, zoom: .03 });
  }
  const penHud = () => { };
  function shoot() {
    if (pen.power < .15 || pen.speed < .15) { c.toast('SWIPE LEBIH CEPAT KE ARAH GAWANG'); pen.state = 'aim'; return; }
    const side = pickKeeperSide(pen.aim), power = Math.min(.97, pen.speed); pen.side = side; pen.res = penaltyResult(pen.aim, power, side);
    const tx = F.cx - pen.aim * (F.half + (pen.res === 'MELEBAR' ? .8 : 0)), ty = .2 + pen.power * 1.6;
    pen.from = { x: st.ball.x, z: st.ball.z, y: .18 }; pen.to = { x: tx, z: pen.res === 'DITEPIS' ? F.mouthS + .15 : F.mouthS + .5, y: ty }; pen.t = 0; pen.dur = 1 - .72 * pen.speed; pen.state = 'fly';
    pen.ang = pen.res === 'DITEPIS' ? clamp(Math.atan2(Math.abs(tx - F.cx), Math.max(.4, ty)), .25, 1.35) : 1; c.beep && c.beep('step');
  }
  function penUpdate(dt) {
    lean.rotation.z = pen.dive;
    if (pen.state === 'aim') { pen.dive = 0; return; }
    if (pen.state === 'fly') { pen.t += dt / pen.dur; const u = Math.min(1, pen.t), b = st.ball; b.x = pen.from.x + (pen.to.x - pen.from.x) * u; b.z = pen.from.z + (pen.to.z - pen.from.z) * u; b.y = pen.from.y + (pen.to.y - pen.from.y) * u + Math.sin(Math.PI * u) * .3 * pen.power;
      pen.dive += (pen.side * pen.ang - pen.dive) * Math.min(1, dt * 12);
      if (u >= 1) { pen.state = 'done'; pen.t = 0;
        { const n = st.score.g + st.score.s + st.score.m + 1; trk('tendang', pen.res + ' ke-' + n); } if (pen.res === 'GOL') { st.score.g++; c.toast('GOL!'); } else if (pen.res === 'DITEPIS') { st.score.s++; c.toast('DITEPIS KIPER!'); b.vz = -4; b.vy = 2; } else { st.score.m++; c.toast('MELEBAR!'); }
        penHud(); } return; }
    if (pen.state === 'done') { pen.t += dt; if (pen.res === 'DITEPIS') stepBall(st.ball, dt); if (pen.t > 1.6) { pen.state = 'aim'; pen.dive = 0; st.ball.x = F.cx; st.ball.z = F.pen; st.ball.y = .18; st.ball.vx = st.ball.vz = st.ball.vy = 0; } }
  }
  if (c.cv && c.cv.addEventListener) {
    c.cv.addEventListener('pointerdown', e => { if (sp && !sp.closing && sp.guide && sp.guide.down(e)) return;
      if (sp && !sp.closing) { const P = sp.ptrs || (sp.ptrs = new Map()); P.set(e.pointerId, { x: e.clientX, y: e.clientY });   // v76: 2 jari = mode tangan (geser kamera)
        if (P.size >= 2) { if (sp.pid != null && sp.pid !== 'btn') { sp.ctl.end(); if (performance.now() - (sp.t0d || 0) < 450 && sp.ctl.strokes.length > (sp.n0d || 0)) sp.ctl.undo(); sp.pid = null; sp.hit = null; sp.ty = sp.tp = null; sp.off = false; } sp.look = null; sp.two = true; return; }
        if (sp.two) return; }
      if (sp && sp.pid == null && !sp.closing) { if (sp.ui.closePanel) sp.ui.closePanel(); const h = sp.ctl.mode === 'hand' ? null : sprayAim(e); if (h) { sp.pid = e.pointerId; sp.hit = h; sp.ev = { clientX: e.clientX, clientY: e.clientY }; sp.fp = { x: e.clientX, y: e.clientY }; sp.spd = 0; sp.mt = 0; sp.y0 = sp.yaw; sp.p0 = sp.pitch; sp.t0d = performance.now(); sp.n0d = sp.ctl.strokes.length; if (ikuti()) { const d = [h.x - cam.position.x, h.y - cam.position.y, h.z - cam.position.z], m = Math.hypot(d[0], d[1], d[2]) || 1; sp.ty = sp.yaw + Math.atan2(Math.sin(Math.atan2(d[0], -d[2]) - sp.yaw), Math.cos(Math.atan2(d[0], -d[2]) - sp.yaw)); sp.tp = Math.asin(d[1] / m); } sp.ctl.begin(h.px, h.py, h.t); } else sp.look = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; } if (pen.active && pen.state === 'aim') pen.drag = { x: e.clientX, y: e.clientY, t: performance.now(), dx: 0, dy: 0 }; });
    c.cv.addEventListener('pointermove', e => { if (sp && sp.guide && sp.guide.move(e)) return; if (sp) { const pp = sp.ptrs && sp.ptrs.get(e.pointerId);
      if (sp.two && pp) { const n = Math.max(1, sp.ptrs.size); sp.yaw += (e.clientX - pp.x) * .006 / n; sp.pitch = clamp(sp.pitch - (e.clientY - pp.y) * .004 / n, -.9, .9); pp.x = e.clientX; pp.y = e.clientY; return; } if (pp) { pp.x = e.clientX; pp.y = e.clientY; } if (sp.look && e.pointerId === sp.look.id) { sp.yaw += (e.clientX - sp.look.x) * .006; sp.pitch = clamp(sp.pitch - (e.clientY - sp.look.y) * .004, -.9, .9); sp.look.x = e.clientX; sp.look.y = e.clientY; return; } if (e.pointerId === sp.pid) { const f = sp.fp || { x: e.clientX, y: e.clientY }, now = performance.now(), dtm = Math.max(8, now - (sp.mt || now - 16)), v = Math.hypot(e.clientX - f.x, e.clientY - f.y) / dtm * 1000; sp.spd = (sp.spd || 0) * .6 + v * .4; sp.mt = now; sp.fp = { x: e.clientX, y: e.clientY }; sp.ev = { clientX: e.clientX, clientY: e.clientY }; if (ikuti() && sp.ty != null) { const r = c.cv.getBoundingClientRect ? c.cv.getBoundingClientRect() : { width: c.cv.clientWidth, height: c.cv.clientHeight }, th = Math.tan(cam.fov * Math.PI / 360), face = Math.atan2(-sp.sf.nx, sp.sf.nz); sp.ty += (e.clientX - f.x) * 2 * th * cam.aspect / Math.max(1, r.width); sp.tp = clamp(sp.tp - (e.clientY - f.y) * 2 * th / Math.max(1, r.height), -.9, .9); sp.ty = face + clamp(Math.atan2(Math.sin(sp.ty - face), Math.cos(sp.ty - face)), -1.25, 1.25); dirTrack(); } else sprayTrack(sp.ev); } return; } if (!pen.active || pen.state !== 'aim' || !pen.drag) return; const d = pen.drag; d.dx = e.clientX - d.x; d.dy = e.clientY - d.y; if (Math.hypot(d.dx, d.dy) < 10) d.t = performance.now(); const s = swipeAim(d.dx, d.dy); pen.aim = s.aim; pen.power = s.power; });
    const up = e => { if (sp && sp.guide && e) sp.guide.up(e); if (sp) { if (sp.ptrs && e) sp.ptrs.delete(e.pointerId); if (sp.two) { if (!sp.ptrs || !sp.ptrs.size) sp.two = false; return; } if (sp.look && e && e.pointerId === sp.look.id) sp.look = null; if (e && e.pointerId === sp.pid) { sp.ty = sp.tp = null; sp.pid = null; sp.hit = null; sp.off = false; sp.ctl.end(); sp.uiOpt.closeArmed = false; } return; } if (pen.active && pen.state === 'aim' && pen.drag) { const d = pen.drag; pen.drag = null; pen.speed = swipeSpeed(d.dx, d.dy, performance.now() - d.t); shoot(); } };
    c.cv.addEventListener('pointerup', up); c.cv.addEventListener('pointercancel', up);
  }
  // ---------- antarmuka ke game.js ----------
  ext.wall = SURFS[0].wall; ext.surfs = SURFS; ext.boards = boardObjs; ext.spray = () => sp; ext.startSpray = startSpray; ext.near = near; ext.state = st; ext.pen = pen; ext.solids = solids; ext.tall = tall; ext.keeperSide = pickKeeperSide;
  ext.isAuto = () => !!auto;
  let saved = null;                                                                   // near/far kamera toko, dipulihkan saat keluar
  // masuk dari toko: dissolve + pemain melangkah keluar dari pintu utara; kamera mulai dari depan (melihat dinding toko) lalu berputar ke belakang pemain.
  ext.enter = function (onSwitch) {
    trk('outdoor', 'keluar toko');
    ext.cross(() => {
      if (typeof onSwitch === 'function') onSwitch();
      if (!saved) saved = { near: cam.near, far: cam.far }; cam.near = .12; cam.far = 300;
      ext.active = true; setZone('out', DOOR_X + .2, DOOR_Z, Math.PI / 2, { T: 1.3, tz: DOOR_Z, dx: 1, door: true, yaw: Math.PI * 1.36 }); st.ball.x = F.cx + 1.2; st.ball.z = -2.5; st.ball.vx = st.ball.vz = 0; ext.resize();
    }, { dur: 950, zoom: .05 });
  };
  ext.leave = function () {
    if (ext.active) trk('outdoor', 'kembali ke toko');
    if (dock) { dock.style.display = 'none'; dockKey = ''; }
    ext.active = false; djOff(); bodyCls('infield', false); bodyCls('inpen', false); if (pen.active) { pen.active = false; mark.visible = false; hudOn(false); } auto = null; if (sitS) { sitRestore(); c.getPM().g.position.y = 0; sitS = null; } if (sp) sprayDestroy(); allWalls().forEach(w => w.stop()); if (sWall) sWall.stop(); c.setPrompt(null);
    if (saved) { cam.near = saved.near; cam.far = saved.far; saved = null; if (cam.updateProjectionMatrix) cam.updateProjectionMatrix(); } const PM = c.getPM(); PM.g.visible = true;
  };
  const animDoors = dt => {
    if (st.zone !== 'out') return; const pl = c.getPl(), want = (auto && auto.door) || (Math.abs(pl.z - DOOR_Z) < 2.4 && pl.x > DOOR_X - .5 && pl.x < DOOR_X + 4.2) ? 1 : 0;
    st.doorOpen = approach(st.doorOpen, want, 7, dt); const o = st.doorOpen * .95; dL.position.x = -.45 - o; dR.position.x = .45 + o;
  };
  ext.update = function (dt, inp) {
    const pl = c.getPl(), PM = c.getPM(), cm = c.getCam ? c.getCam() : { yaw: 0, pitch: 0 }, k = inp.keys || {};
    animDoors(dt); paintSome();
    if (pen.active) { dockHide(); penUpdate(dt); ballM.position.set(st.ball.x, st.ball.y, st.ball.z); return; }
    if (auto) { dockHide(); autoStep(dt); return; }
    if (inp.paused) { dockHide(); pl.moving = false; st.vx = approach(st.vx, 0, 12, dt); st.vz = approach(st.vz, 0, 12, dt); return; }
    if (sitS) { dockHide(); sitUpdate(dt, inp); return; }
    if (sp) { dockHide(); sprayMove(dt, inp); return; }
    if (k.arrowleft) cm.yaw -= dt * 2; if (k.arrowright) cm.yaw += dt * 2;
    const mv = inp.mv; let mvd = 0; if (mv) { cm.yaw += mv.dyaw; cm.pitch = mv.pitch; const sy = Math.sin(cm.yaw), cy = Math.cos(cm.yaw); pl.x += sy * mv.fwd + cy * mv.right; pl.z += -cy * mv.fwd + sy * mv.right; mvd = Math.hypot(mv.fwd, mv.right) / Math.max(dt, 1e-3); }   // v68: Gerak HP: menoleh & melangkah sungguhan
    const ix = (k.d ? 1 : 0) - (k.a ? 1 : 0) + (inp.jx || 0), iz = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0) - (inp.jy || 0);
    const fx = Math.sin(cm.yaw), fz = -Math.cos(cm.yaw), rx = Math.cos(cm.yaw), rz = Math.sin(cm.yaw);
    let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix; const m = Math.hypot(dx, dz); if (m > 1) { dx /= m; dz /= m; }
    // inersia: percepatan lembut, perlambatan lebih cepat (terasa seperti game konsol, bukan geser kaku)
    st.vx = approach(st.vx, dx * 3.6, m > .08 ? 9 : 13, dt); st.vz = approach(st.vz, dz * 3.6, m > .08 ? 9 : 13, dt);
    const spd = Math.hypot(st.vx, st.vz); pl.moving = spd > .4 || mvd > .35; if (mv) pl.ry = Math.atan2(Math.sin(cm.yaw), -Math.cos(cm.yaw));
    if (spd > .02) { pl.x += st.vx * dt; pl.z += st.vz * dt; }
    if (spd > .5) { let da = Math.atan2(st.vx, st.vz) - pl.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); pl.ry += da * Math.min(1, dt * 11); }
    if (pl.moving) { const w0 = pl.walk; pl.walk += dt * 2.2 * spd; if (c.beep && Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) c.beep('step'); }
    if (st.zone === 'out') { pushOut(pl, solids); clampOut(pl); vipNear(pl); const iv = inVip(pl); if (c.dj) c.dj.setVip(iv); djNear(pl, iv); } else { const bd = BOUNDS[st.zone]; pl.x = clamp(pl.x, bd[0], bd[2]); pl.z = clamp(pl.z, bd[1], bd[3]); }
    st.fy = approach(st.fy, st.zone === 'out' ? floorY(pl.x, pl.z) : 0, 14, dt);
    PM.g.position.set(pl.x, st.fy, pl.z); PM.g.rotation.y = pl.ry;
    if (st.zone === 'out') {                                          // bola bebas: terdorong pemain, fisika 3D, dikurung di lapangan
      const b = st.ball, bx = b.x - pl.x, bz = b.z - pl.z, db = Math.hypot(bx, bz); if (db < .6 && pl.moving && db > 1e-3) { b.vx += bx / db * 40 * dt; b.vz += bz / db * 40 * dt; }
      if (stepBall(b, dt) && !st.scored) { st.scored = 1; st.score.g++; c.toast('GOL! ' + st.score.g); setTimeout(() => { b.x = F.cx + 1.2; b.z = -2.5; b.vx = b.vz = b.vy = 0; st.scored = 0; }, 1500); }
      st.ks += dt; lean.rotation.z = Math.sin(st.ks * 1.4) * .18; ballM.position.set(b.x, b.y, b.z); ballM.rotation.z -= b.vx * dt / .18; ballM.rotation.x += b.vz * dt / .18;
    }
    { const fi = inField(); if (fi && !st.wasField) trk('lapangan', 'masuk'); st.wasField = fi; } bodyCls('infield', inField()); fillRacks(); const s = near(); c.setPrompt(s ? s.t : null); dockUpdate();
    const now = performance.now();
    if (st.zone === 'house' && dirtyS && now - lastS > 500 && (!sWall || !sWall.loading() || now - lastS > 5000)) { paintGlass(); dirtyS = false; lastS = now; }
  };
  ext.interact = () => { if (sitS) { standUp(); return; } if (sp) { sprayClose(); return; } if (pen.active || auto) return; const s = near(); if (s) s.go(); };
  function renderInner(dt) {
    const PM = c.getPM(), pl = c.getPl(), cm = c.getCam ? c.getCam() : { yaw: 0, pitch: 0 }, fpv = c.isFP ? c.isFP() : false;
    if (PM.g.parent !== scene) scene.add(PM.g);                                       // jaga-jaga: karakter harus selalu ada di scene ini
    st.fovKick = approach(st.fovKick, 0, 2.2, dt); const spd = Math.hypot(st.vx, st.vz), tf = st.baseFov + st.fovKick + clamp(spd - 2.5, 0, 1.1) * 2.2;
    if (Math.abs(cam.fov - tf) > .02) { cam.fov = tf; cam.updateProjectionMatrix(); }
    if (st.zone === 'out') sky.position.copy(cam.position);
    if (c.tryOn && c.tryOn.active) { PM.g.visible = true; blob.visible = false; c.tryOn.update(); c.renderer.clear(); c.renderer.render(scene, cam); return; }
    if (pen.active) { blob.visible = false; PM.g.visible = false; cam.position.set(F.cx, 1.6, F.pen - 1.1); cam.lookAt(F.cx, .8, F.mouthS + .5);   /* orang pertama */ c.renderer.clear(); c.renderer.render(scene, cam); return; }
    if (sp) {                                                                         // mode lukis: kamera mata-orang-pertama tegak lurus tembok
      /* v63: KAMERA IKUTI (VR): saat menyemprot, kaleng/jari di tepi layar -> kamera ikut berputar ke arah itu (tengah layar = diam); mode Tetap = diam */
      // v67: Ikuti = kamera mengejar arah kuas (tengah kamera selalu di kuas); jari diangkat = kamera diam
      if (sp.pid != null && sp.ty != null && ikuti()) { sp.yaw = approach(sp.yaw, sp.ty, 14, dt); sp.pitch = approach(sp.pitch, sp.tp, 14, dt); }
      const sf = sp.sf, pc = c.getPl(), tx = pc.x, tz = pc.z, f = camDir(sp.yaw, sp.pitch);
      if (!sp.cpos) sp.cpos = { x: tx, z: tz }; else { sp.cpos.x = approach(sp.cpos.x, tx, 10, dt); sp.cpos.z = approach(sp.cpos.z, tz, 10, dt); }
      if (sp.camH == null) sp.camH = sp.camY = 1.6; if (sp.hdir) sp.camH = clamp(sp.camH + sp.hdir * 1.3 * dt, .25, Math.max(1.6, sf.h)); sp.camY = approach(sp.camY, sp.camH, 10, dt);   // v75: tinggi kamera (karakter tetap di tanah)
      cm.yaw = sp.yaw; cm.pitch = sp.pitch; PM.g.visible = false; blob.visible = false; cam.position.set(sp.cpos.x, sp.camY, sp.cpos.z); cam.lookAt(sp.cpos.x + f[0], sp.camY + f[1], sp.cpos.z + f[2]);
      sp.draft.forEach(t => { if (t.dirty) { t.dirty = false; t.tx.needsUpdate = true; } });     // v62: unggah draf tiap frame (hanya potongan yang berubah; dulu maks ~30x/dtk = terasa telat)
      { const cm0 = sp.can.children[0] && sp.can.children[0].material, col = sp.ctl.tool === 'hapus' ? '#ffffff' : sp.ctl.color; if (cm0 && cm0.color && cm0.color.set && sp.canCol !== col) { cm0.color.set(col); sp.canCol = col; } }   // badan kaleng = warna cat yang dipilih
      const h = sp.hit; sp.ring.visible = !!h; const tl = sp.ctl.tool; sp.can.visible = !!h && tl === 'pilox'; Object.entries(sp.tools).forEach(([k, g]) => { g.visible = !!h && tl === k; });
      if (sp.mist) sp.mist.visible = false;
      if (h) { const dk = tl !== 'pilox' ? 1 : sp.pid != null ? (sp.ctl.dk || 1) : sp.ctl.wmode === 'cepat' ? 1 : (sp.ctl.dK ? sp.ctl.dK(h.t) : distK(h.t)), r = Math.max(.02, sp.ctl.size / 2 / PPM * dk), rg = [Math.cos(sp.yaw), 0, Math.sin(sp.yaw)], reach = clamp(h.t - .3, .22, .6); sp.ring.scale.set(r, r, 1); sp.ring.rotation.y = Math.atan2(sf.nx, sf.nz); sp.ring.position.set(h.x + sf.nx * .05, h.y, h.z + sf.nz * .05);
        sp.can.position.set(cam.position.x + f[0] * reach + rg[0] * .1, cam.position.y + f[1] * reach - .12 * reach / .6, cam.position.z + f[2] * reach + rg[2] * .1); if (sp.can.lookAt) sp.can.lookAt(h.x, h.y, h.z); if (sp.can.scale && sp.can.scale.setScalar) { sp.can.scale.setScalar(reach / .6); Object.values(sp.tools).forEach(g => g.scale && g.scale.setScalar && g.scale.setScalar(reach / .6)); }   // kaleng sejauh jangkauan tangan (tak menembus tembok), ukuran di layar tetap
        if (sp.mist && sp.pid != null && tl === 'pilox') { const m = sp.mist, j = .85 + Math.random() * .4; m.visible = true; m.material.color.set(sp.ctl.color); m.material.opacity = .18 + Math.random() * .14; m.position.set(h.x + sf.nx * .07, h.y, h.z + sf.nz * .07); m.scale.set(r * 2.6 * j, r * 2.6 * j, 1); if (m.lookAt) m.lookAt(cam.position.x, cam.position.y, cam.position.z); }
        const g = sp.tools[tl]; if (g) { const t = Date.now(), rub = tl === 'hapus' ? Math.cos(t * .018) * .045 : 0, up = tl === 'hapus' ? Math.sin(t * .018) * .03 : 0;   // lap menggosok melingkar
          g.position.copy(sp.can.position); g.position.x += rg[0] * rub; g.position.y += up + .015; g.position.z += rg[2] * rub; if (g.lookAt) g.lookAt(h.x, h.y, h.z); if (g.rotateX) g.rotateX(tl === 'hapus' ? -.25 : -.75);
          if (sp.paintCol !== sp.ctl.color) { sp.paintCol = sp.ctl.color; sp.paint.forEach(m => m.material && m.material.color && m.material.color.set && m.material.color.set(sp.ctl.color)); } } }
      c.renderer.clear(); c.renderer.render(scene, cam); return;
    }
    if (st.reveal) { cm.yaw = approach(cm.yaw, st.revealTo, 3.2, dt); if (!auto) { cm.yaw = st.revealTo; st.reveal = 0; } }   // kamera berputar dari depan (lihat toko) ke belakang pemain
    PM.g.visible = !fpv; if (c.animHuman) c.animHuman(PM, pl.walk, pl.moving); if (st.fy && !PM.glb && !sitS) PM.g.position.y += st.fy; if (sitS) sitPose(PM);
    blob.visible = !fpv; blob.position.set(pl.x, gy(pl.x, pl.z) + st.fy + .02, pl.z);
    const lim = fpv ? 1.25 : .8, lo = fpv ? -1.25 : -.4; cm.pitch = clamp(cm.pitch, lo, lim);
    const eye = eyeTurn(st.eye || (st.eye = {}), cm.yaw, cm.pitch, dt, !st.camPos && !fpv || !!(c.isHP && c.isHP())), p = eye.p, cp = Math.cos(p), sp2 = Math.sin(p), sy = Math.sin(eye.y), cy = Math.cos(eye.y), dir = [sy * cp, sp2, -cy * cp], rgt = [cy, 0, sy], px = pl.x, pz = pl.z;
    if (fpv) { const bob = pl.moving ? Math.sin(pl.walk * 2) * .03 : 0; cam.position.set(px + sy * .08, 1.62 + st.fy + bob, pz - cy * .08); cam.lookAt(cam.position.x + dir[0], cam.position.y + dir[1], cam.position.z + dir[2]); st.camPos = null; }
    else {
      const home = st.zone === 'house', hyT = 1.5 + st.fy - (sitS ? sitS.k * .25 : 0), hy = st.camPos ? st.camPos.hy + (hyT - st.camPos.hy) * (1 - Math.exp(-dt * 12)) : hyT;
      const free = (x, y, z) => y > .3 && (home ? (y < 3.4 && x > HX + .3 && x < HX + 11.7 && z > -4.7 && z < 3.8) : (y < 40 && inRects(RECT_C, x, z) && !inBoxH(tall, x, y, z, .2)));   // kamera tidak boleh masuk bangunan / tembok / keluar tembok keliling
      const d = eyeDist(eye, 3.6, d => free(px - dir[0] * d + rgt[0] * .38, hy - dir[1] * d, pz - dir[2] * d + rgt[2] * .38), dt, !st.camPos), sh = .38 * Math.min(1, d / .6);   // posisi kamera menempel pemain: karakter tidak bergoyang saat kamera diputar
      st.camPos = { x: px - dir[0] * d + rgt[0] * sh, y: hy - dir[1] * d, z: pz - dir[2] * d + rgt[2] * sh, hy };
      cam.position.set(st.camPos.x, st.camPos.y, st.camPos.z); cam.lookAt(px + rgt[0] * sh, hy, pz + rgt[2] * sh);
    }
    c.renderer.clear(); c.renderer.render(scene, cam);
  }
  ext.render = function (dt = .016) { renderInner(dt); if (djScr) djScr.frame(cam); ext.afterRender(); };
  ext.resize = function () { cam.aspect = c.cv.clientWidth / Math.max(1, c.cv.clientHeight); st.baseFov = clamp(2 * Math.atan(Math.tan(75 * Math.PI / 360) / cam.aspect) * 180 / Math.PI, 62, 95); cam.fov = st.baseFov + st.fovKick; cam.updateProjectionMatrix(); };
  ext.decorateStore = () => {};
  ext.beforePhoto = () => { sky.position.copy(cam.position); blob.visible = false; };
  const djOff = () => { djOn = false; djT = 0; if (c.dj) { c.dj.setVip(false); if (c.dj.setNear) c.dj.setNear(false); } if (djScr) djScr.setOn(false); };
  ext.setZone = setZone; ext.drawDJ = drawDJ;
  /* pemanasan: tekstur & shader adegan luar dikirim ke GPU sedikit demi sedikit saat browser senggang (selagi pemain di dalam toko),
     supaya saat masuk outdoor tidak ada satu frame berat (sebelumnya semua tekstur + shader diunggah sekaligus di frame pertama). */
  const idle = f => (typeof requestIdleCallback === 'function' ? requestIdleCallback(f, { timeout: 2000 }) : setTimeout(f, 80));
  ext.prewarm = () => { if (ext.warmed !== undefined || !c.renderer) return; ext.warmed = false; const texs = new Set();
    outG.traverse(o => { const m = o.material; (Array.isArray(m) ? m : m ? [m] : []).forEach(mm => { if (mm && mm.map) texs.add(mm.map); }); });
    if (sky && sky.material && sky.material.map) texs.add(sky.material.map); const list = [...texs];
    const step = () => { if (ext.active) { ext.warmed = true; return; } const t0 = performance.now();
      while (list.length && performance.now() - t0 < 6) { try { c.renderer.initTexture(list.pop()); } catch (e) { } }
      if (list.length) return idle(step);
      try { const p = c.renderer.compileAsync ? c.renderer.compileAsync(scene, cam) : (c.renderer.compile(scene, cam), null); if (p && p.then) p.then(() => { ext.warmed = true; }, () => { ext.warmed = true; }); else ext.warmed = true; } catch (e) { ext.warmed = true; } };
    idle(step); }; ext.endPen = endPen; ext.scene = scene;
  return ext;
}
