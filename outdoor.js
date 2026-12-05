// outdoor.js v5 - zona outdoor 3D BEBAS (jalan ke segala arah, kamera diputar, TPV/FPV) + rumah poster + lapangan.
// PERBAIKAN v5 (dari laporan HP pemilik):
//  1. KARAKTER TIDAK TAMPIL: PM.g tidak pernah dipindah ke scene outdoor -> sekarang scene.add(PM.g) saat masuk + bayangan bulat.
//  2. FASAD TOKO hanya papan tipis -> sekarang BANGUNAN utuh (toko + 2 toko samping + blok apartemen), sisi bata, atap, jendela.
//  3. Sisi utara fasad tampak HITAM (tidak kena matahari) -> fasad/papan pakai bahan tanpa pencahayaan + cahaya diatur ulang.
//  4. Kamera TPV tembus tembok/gedung -> tabrakan kamera dengan semua bangunan tinggi.
//  5. Far-plane 90 memotong kota -> far 300, near 0,12 (cegah kedip permukaan).
//  6. Peralihan fade-hitam -> CROSS-DISSOLVE (potret frame terakhir memudar + zoom halus) + jalan otomatis lewat pintu
//     (pintu geser), jadi tanpa layar hitam. Dipakai: toko<->outdoor, outdoor<->rumah, penalti, cermin.
//  7. Gerak berinersia (percepatan/perlambatan), FOV "settle" saat masuk zona, FOV melebar sedikit saat lari.
//  8. Tanah berpola ubin (sebelumnya polos sehingga gerak terasa kaku), langit gradasi, pohon, bangku, kerb.
// Antarmuka: createExt(ctx) -> {active, enter, leave, update, interact, render, afterRender, cross, resize, decorateStore, tryOn}
// ctx: {THREE, renderer, camera, cv, toast, setPrompt, setPaused, getPM, getPl, getCam, isFP, beep, animHuman, wallApi, tryOn, exitToStore, openPainter, openSticker}
//
// Koordinat dunia luar (meter): toko di selatan (depan toko z=+7), pemain keluar dari pintu (0.5, 6.9) menuju utara (-z).
//   rumah poster: x -28..-16, z -20..-10 (pintu di sisi selatan x=-22) | tembok grafiti: z=-33.4, x -12..12 (menghadap selatan)
//   lapangan: x 16..46, z -13..7 (pagar besi, pintu masuk di sisi barat), gawang di x=46, titik penalti x=36.5
//   interior rumah: x 200..212, z -5..4 (zona terpisah di scene yang sama)
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const F = { x0: 16, x1: 46, z0: -13, z1: 7, gz: -3, goalHalf: 1.8, pen: 36.5 };     // lapangan
export const HX = 200;                                                                       // x awal interior rumah
export const DOOR_X = .5;                                                                    // sumbu pintu toko (sama dengan pintu di dalam toko)
export const BOUNDS = { out: [-44, -32.6, 50, 7.8], house: [HX + .7, -4.3, HX + 11.3, 3.6] };
// --- fungsi murni (diuji di Node) ---
export const approach = (cur, target, k, dt) => cur + (target - cur) * (1 - Math.exp(-k * dt));      // pendekatan halus (tak bergantung fps)
export const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export function inBox(boxes, x, z, m = 0) { for (const [a, b, c, d] of boxes) if (x > a - m && x < c + m && z > b - m && z < d + m) return true; return false; }
export function stepBall(b, dt) {
  b.vy -= 9.8 * dt; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
  if (b.y < .18) { b.y = .18; if (Math.abs(b.vy) > 1) b.vy = -b.vy * .55; else b.vy = 0; }
  const f = Math.pow(b.y <= .19 ? .3 : .85, dt); b.vx *= f; b.vz *= f;
  let goal = false; const inMouth = Math.abs(b.z - F.gz) < F.goalHalf && b.y < 2.3;
  if (b.x > F.x1 - .6) { if (inMouth) goal = true; if (b.x > F.x1 - .2) { b.x = F.x1 - .2; b.vx = -Math.abs(b.vx) * .25; } }
  if (b.x < F.x0 + .2 && Math.abs(b.z - F.gz) > 2.1) { b.x = F.x0 + .2; b.vx = Math.abs(b.vx) * .5; }   // sisi barat berpagar kecuali pintu masuk
  if (b.x < F.x0 - 6) { b.x = F.x0 - 6; b.vx = Math.abs(b.vx) * .5; }
  if (b.z < F.z0 + .3) { b.z = F.z0 + .3; b.vz = Math.abs(b.vz) * .5; } if (b.z > F.z1 - .3) { b.z = F.z1 - .3; b.vz = -Math.abs(b.vz) * .5; }
  return goal;
}
export function penaltyResult(aimX, power, keeperSide, rnd = Math.random) {   // aimX -1..1 (lebar gawang), power 0..1; keeperSide -1/0/1
  if (power < .15) return 'LEMAH'; if (Math.abs(aimX) > .92 || power > .98 && rnd() < .3) return 'MELEBAR';
  const side = aimX < -.3 ? -1 : aimX > .3 ? 1 : 0, saved = side === keeperSide && (Math.abs(aimX) < .75 || rnd() < .4) && power < .9 + rnd() * .1;
  return saved ? 'DITEPIS' : 'GOL';
}
export function pickKeeperSide(rnd = Math.random) { const r = rnd(); return r < .4 ? -1 : r < .8 ? 1 : 0; }
// geser layar (piksel) -> {aim:-1..1, power:0..1}; naik = tenaga
export function swipeAim(dx, dy, W = 160, H = 220) { return { aim: clamp(dx / W, -1, 1), power: clamp(-dy / H, 0, 1) }; }
// dorong keluar dari kotak padat [x0,z0,x1,z1] (lingkaran radius r)
export function pushOut(p, solids, r = .35) {
  for (const [a, b, c, d] of solids) { const nx = clamp(p.x, a, c), nz = clamp(p.z, b, d), dx = p.x - nx, dz = p.z - nz, dist = Math.hypot(dx, dz);
    if (dist < r) { if (dist > 1e-4) { p.x = nx + dx / dist * r; p.z = nz + dz / dist * r; } else { p.x = a - r; } } }
}

export function createExt(c) {
  const T = c.THREE, ext = { active: false, tryOn: c.tryOn }, scene = new T.Scene(), cam = c.camera;
  const st = { zone: 'out', camPos: null, ball: { x: 26, z: -3, y: .18, vx: 0, vz: 0, vy: 0 }, ks: 0, score: { g: 0, s: 0, m: 0 }, scored: 0, vx: 0, vz: 0, fovKick: 0, baseFov: 75, doorOpen: 0 };
  const pen = { active: false, state: 'aim', aim: 0, power: 0, drag: null, t: 0, res: '', side: 0, to: null, from: null, dive: 0 };
  const OUT_BG = 0xc9d9e8, IN_BG = 0x2a2522;
  scene.background = new T.Color(OUT_BG); scene.fog = new T.Fog(OUT_BG, 80, 230);
  // cahaya: ambient kuat + dua sinar dari arah berlawanan agar sisi utara DAN selatan bangunan sama-sama terang (tidak ada sisi hitam)
  scene.add(new T.AmbientLight(0xffffff, 1.05)); scene.add(new T.HemisphereLight(0xe6f0ff, 0x6b665e, .6));
  const sun = new T.DirectionalLight(0xfff2dd, .6); sun.position.set(-30, 50, -35); scene.add(sun);
  const fill = new T.DirectionalLight(0xdfe8ff, .4); fill.position.set(30, 25, 40); scene.add(fill);
  const outG = new T.Group(), homeG = new T.Group(); scene.add(outG); scene.add(homeG); homeG.visible = false;
  const mat = (col, o = {}) => new T.MeshLambertMaterial(Object.assign({ color: col }, o));
  const basic = (o = {}) => new T.MeshBasicMaterial(o);
  const box = (w, h, d, col, x, y, z, p = outG) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(col)); m.position.set(x, y, z); p.add(m); return m; };
  // ---------- kanvas / tekstur prosedural ----------
  let seed = 20261205; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const mkCv = (w, h) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; return cv; };
  const paint = (w, h, fn) => { const cv = mkCv(w, h); fn(cv.getContext('2d'), w, h); return cv; };
  const toTex = (cv, rx = 1, ry = 1) => { const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; if (rx !== 1 || ry !== 1) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rx, ry); } return t; };
  const tex = (w, h, fn) => toTex(paint(w, h, fn));
  const sign = (text, w, h, x, y, z, fg = '#e8ff3a', bg = '#111', p = outG, ry = 0) => {
    const t = tex(512, Math.max(64, Math.round(512 * h / w)), (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = fg; g.font = '900 ' + Math.round(H * .56) + 'px Impact,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2 + 3); });
    const m = new T.Mesh(new T.PlaneGeometry(w, h), basic({ map: t })); m.position.set(x, y, z); m.rotation.y = ry; p.add(m); return m; };
  const solids = [], tall = [];                                     // solids = tabrakan pemain; tall = bangunan tinggi (tabrakan KAMERA juga)
  const solidBox = (a, b, cc, d, isTall = false) => { solids.push([a, b, cc, d]); if (isTall) tall.push([a, b, cc, d]); };
  // pola dasar
  const pavingCv = paint(256, 256, (g, W) => { for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const l = 150 + (rnd() * 14 | 0); g.fillStyle = `rgb(${l},${l + 2},${l + 6})`; g.fillRect(i * 128, j * 128, 128, 128); }
    for (let n = 0; n < 900; n++) { const l = rnd() < .5 ? 80 : 170; g.fillStyle = `rgba(${l},${l},${l},${rnd() * .12})`; g.fillRect(rnd() * W, rnd() * W, 1 + rnd() * 3, 1 + rnd() * 3); }
    g.strokeStyle = 'rgba(48,50,56,.75)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, W - 3, W - 3); g.beginPath(); g.moveTo(128, 0); g.lineTo(128, W); g.moveTo(0, 128); g.lineTo(W, 128); g.stroke(); });
  const walkCv = paint(128, 128, (g, W) => { g.fillStyle = '#b9b6ae'; g.fillRect(0, 0, W, W); for (let n = 0; n < 300; n++) { g.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},${rnd() * .07})`; g.fillRect(rnd() * W, rnd() * W, 2, 2); } g.strokeStyle = 'rgba(80,78,72,.8)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, W - 3, W - 3); });
  const brickCv = paint(256, 256, (g, W) => { g.fillStyle = '#b7aa9b'; g.fillRect(0, 0, W, W); for (let r = 0; r < 8; r++) for (let x = -64; x < W + 64; x += 64) { g.fillStyle = `hsl(${10 + rnd() * 8},${40 + rnd() * 14}%,${40 + rnd() * 12}%)`; g.fillRect(x + (r % 2) * 32 + 2, r * 32 + 2, 60, 28); } });
  const winCv = (lit) => paint(512, 512, (g, W) => { g.fillStyle = '#6a7078'; g.fillRect(0, 0, W, W); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const on = rnd() < lit, x = i * 128 + 22, y = j * 128 + 24;
      const gr = g.createLinearGradient(0, y, 0, y + 80); gr.addColorStop(0, on ? '#ffe9b0' : '#a9c1d6'); gr.addColorStop(1, on ? '#e0b070' : '#5d7790'); g.fillStyle = gr; g.fillRect(x, y, 84, 80); g.fillStyle = '#23272c'; g.fillRect(x + 40, y, 4, 80); g.fillRect(x, y + 38, 84, 4); } });
  const wallBrick = (w, h) => mat(0xffffff, { map: toTex(brickCv, Math.max(1, w / 2), Math.max(1, h / 2)) });
  const wallWin = (cv) => (w, h) => mat(0xffffff, { map: toTex(cv, Math.max(1, w / 16), Math.max(1, h / 16)) });
  // gedung utuh (6 sisi). faceZ: 5 = muka menghadap utara (-z), 4 = muka menghadap selatan (+z)
  function building(x0, x1, z0, z1, h, o = {}) {
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, mk = o.wall || wallBrick, wx = mk(d, h), wz = mk(w, h), roof = mat(o.roof == null ? 0x303034 : o.roof);
    const front = o.front ? basic({ map: o.front }) : wz, mats = [wx, wx, roof, roof, wz, wz]; mats[o.faceZ || 5] = front;
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mats); m.position.set(cx, h / 2, cz); outG.add(m);
    box(w + .3, .3, d + .3, o.cap == null ? 0x1f1f22 : o.cap, cx, h + .15, cz);
    solidBox(x0, z0, x1, z1, true); return m;
  }
  // etalase toko (kaca + kaos tergantung) untuk tekstur fasad
  const tee = (g, x, y, s, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x - .22 * s, y); g.lineTo(x - .5 * s, y + .18 * s); g.lineTo(x - .38 * s, y + .38 * s); g.lineTo(x - .26 * s, y + .3 * s); g.lineTo(x - .26 * s, y + s); g.lineTo(x + .26 * s, y + s);
    g.lineTo(x + .26 * s, y + .3 * s); g.lineTo(x + .38 * s, y + .38 * s); g.lineTo(x + .5 * s, y + .18 * s); g.lineTo(x + .22 * s, y); g.quadraticCurveTo(x, y + .12 * s, x - .22 * s, y); g.closePath(); g.fill(); };
  const glassPane = (g, x, y, w, h, shirts, warm = ['#ffe6b8', '#a87a48']) => {
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, warm[0]); gr.addColorStop(1, warm[1]); g.fillStyle = gr; g.fillRect(x, y, w, h);
    if (shirts) { const cols = ['#f4f4f0', '#141414', '#6b7a3a', '#c9302c', '#f4f4f0', '#1f4fd8', '#141414']; g.fillStyle = '#3a3a3a'; g.fillRect(x + 8, y + h * .2, w - 16, 5); const n = Math.max(3, Math.floor(w / 78));
      for (let i = 0; i < n; i++) tee(g, x + (i + .5) * w / n, y + h * .2 + 6, 62, cols[i % cols.length]); }
    g.fillStyle = 'rgba(20,30,45,.22)'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(255,255,255,.12)'; g.beginPath(); g.moveTo(x + w * .15, y); g.lineTo(x + w * .45, y); g.lineTo(x + w * .2, y + h); g.lineTo(x, y + h); g.closePath(); g.fill();
    g.strokeStyle = '#0c0c0e'; g.lineWidth = 8; g.strokeRect(x, y, w, h); };
  const txt = (g, s, x, y, px, col, font = 'Impact,Arial Black,system-ui,sans-serif') => { g.font = '900 ' + px + 'px ' + font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };
  // ---------- tanah ----------
  { const gm = new T.Mesh(new T.PlaneGeometry(260, 220), mat(0xffffff, { map: toTex(pavingCv, 260 / 4, 220 / 4) })); gm.rotation.x = -Math.PI / 2; gm.position.set(0, 0, -30); outG.add(gm); }
  { const sm = new T.Mesh(new T.PlaneGeometry(40, 6), mat(0xffffff, { map: toTex(walkCv, 40, 6), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); sm.rotation.x = -Math.PI / 2; sm.position.set(0, .02, 4.2); outG.add(sm);
    box(40, .09, .3, 0x8d8b86, 0, .045, 1.05); }                                                                  // kerb trotoar depan toko
  { const t = tex(1024, 683, (g, W, H) => { for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#2f8f3a' : '#37a044'; g.fillRect(i * W / 10, 0, W / 10, H); } g.strokeStyle = '#fff'; g.lineWidth = 5;
      const mx = W / 30, mz = H / 20; g.strokeRect(mx, mz, W - 2 * mx, H - 2 * mz); g.beginPath(); g.moveTo(W / 2, mz); g.lineTo(W / 2, H - mz); g.stroke(); g.beginPath(); g.arc(W / 2, H / 2, 3 * mx, 0, 7); g.stroke();
      g.strokeRect(W - mx - 5 * mx, H / 2 - 4.5 * mz, 5 * mx, 9 * mz); g.strokeRect(mx, H / 2 - 4.5 * mz, 5 * mx, 9 * mz); g.strokeRect(W - mx - 2 * mx, H / 2 - 2 * mz, 2 * mx, 4 * mz);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(W - mx - (F.x1 - F.pen) * mx, H / 2, 5, 0, 7); g.fill(); });
    const m = new T.Mesh(new T.PlaneGeometry(F.x1 - F.x0, F.z1 - F.z0), basic({ map: t, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.rotation.x = -Math.PI / 2; m.position.set((F.x0 + F.x1) / 2, .03, (F.z0 + F.z1) / 2); outG.add(m); }
  const gy = (x, z) => (x > F.x0 && x < F.x1 && z > F.z0 && z < F.z1) ? .03 : (Math.abs(x) < 20 && z > 1.2 && z < 7.2) ? .02 : 0;
  // ---------- langit (kubah gradasi, mengikuti kamera) ----------
  const skyT = tex(8, 256, (g, W, H) => { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#5f93cc'); gr.addColorStop(.45, '#9cc0e4'); gr.addColorStop(.5, '#dbe8f3'); gr.addColorStop(1, '#dbe8f3'); g.fillStyle = gr; g.fillRect(0, 0, W, H); });
  const sky = new T.Mesh(new T.SphereGeometry(260, 16, 12), basic({ map: skyT, side: T.BackSide, fog: false, depthWrite: false })); sky.renderOrder = -10; outG.add(sky);
  // ---------- bangunan: toko (utama) + dua toko samping + blok apartemen ----------
  // TOKO UTAMA: x -8..8, z 7..20 (muka menghadap utara). Lebar 16 m, tinggi 6,6 m.
  const storeFront = tex(1600, 660, (g, W, H) => {
    g.fillStyle = '#26262b'; g.fillRect(0, 0, W, H); g.fillStyle = '#111114'; g.fillRect(0, 0, W, 150); g.fillStyle = '#e8ff3a'; g.fillRect(0, 150, W, 6);
    txt(g, 'FVCKTHERULES', W / 2, 62, 104, '#e8ff3a'); txt(g, 'SOCCER CULTURE  ·  STREET ATTITUDE  ·  BORN TO DISOBEY', W / 2, 122, 26, '#f4f4f0', 'system-ui,sans-serif');
    g.fillStyle = '#34343a'; g.fillRect(0, 560, W, 100); g.fillStyle = '#e8ff3a'; g.fillRect(0, 556, W, 6);
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#2d2d33' : '#303037'; g.fillRect(i * 100, 562, 98, 96); }
    glassPane(g, 70, 236, 540, 324, true); glassPane(g, 890, 236, 640, 324, true);
    g.fillStyle = '#0c0c0e'; g.fillRect(640, 360, 220, 300); });   // ceruk pintu. Muka utara dilihat dari utara: kiri tekstur = x +8, jadi pintu x=.5 jatuh di px (8-.5)*100 = 750
  building(-8, 8, 7, 20, 6.6, { front: storeFront, roof: 0x2a2a2e, cap: 0x151517, wall: wallBrick });
  // TOKO KIRI "CETAK KAOS": x -17..-8, z 7..18
  const leftFront = tex(900, 540, (g, W, H) => {
    g.fillStyle = '#1f3d3a'; g.fillRect(0, 0, W, H); g.fillStyle = '#f2c230'; g.fillRect(0, 0, W, 120); txt(g, 'CETAK KAOS', W / 2, 62, 92, '#141414');
    for (let i = 0; i < 18; i++) { g.fillStyle = i % 2 ? '#f4f4f0' : '#c9302c'; g.fillRect(i * 50, 130, 50, 56); }
    glassPane(g, 50, 220, 480, 260, true, ['#e8f1e8', '#7f9a88']); g.fillStyle = '#10201e'; g.fillRect(600, 230, 210, 310); txt(g, 'TUTUP', 705, 330, 40, '#e8ff3a', 'system-ui,sans-serif'); txt(g, 'SABLON · DTF', 290, 500, 28, '#f4f4f0', 'system-ui,sans-serif'); });
  building(-17, -8, 7, 18, 5.4, { front: leftFront, roof: 0x2d2d31 });
  // TOKO KANAN "WARUNG KOPI": x 8..15.5, z 7..17
  const rightFront = tex(750, 480, (g, W, H) => {
    g.fillStyle = '#efe3c9'; g.fillRect(0, 0, W, H); g.fillStyle = '#4a2c1c'; g.fillRect(0, 0, W, 110); txt(g, 'WARUNG KOPI', W / 2, 58, 82, '#f2e9c9');
    for (let i = 0; i < 15; i++) { g.fillStyle = i % 2 ? '#f4efe2' : '#6b3b2a'; g.fillRect(i * 50, 118, 50, 50); }
    glassPane(g, 40, 200, 400, 230, false, ['#ffe9c2', '#c28a52']); for (let i = 0; i < 4; i++) { g.fillStyle = '#f4f4f0'; g.fillRect(90 + i * 88, 330, 38, 46); g.fillStyle = '#6b3b2a'; g.fillRect(96 + i * 88, 336, 26, 10); }
    g.fillStyle = '#3a2418'; g.fillRect(500, 210, 190, 270); txt(g, 'TUTUP', 595, 310, 36, '#f2e9c9', 'system-ui,sans-serif'); });
  building(8, 15.5, 7, 17, 4.8, { front: rightFront, roof: 0x3a2a20 });
  // blok apartemen di kiri dan di belakang pagar lapangan (menutup sisi selatan agar tak ada ruang kosong)
  building(-44, -17, 7.6, 24, 11, { wall: wallWin(winCv(.35)), roof: 0x3a3d42 });
  building(15.5, 52, 8.4, 26, 10, { wall: wallWin(winCv(.3)), roof: 0x3a3d42 });
  // pintu geser baja di muka toko (membuka otomatis saat didekati / saat jalan keluar-masuk)
  const doorMat = mat(0x4a5058), dL = new T.Mesh(new T.BoxGeometry(1.1, 3, .12), doorMat), dR = new T.Mesh(new T.BoxGeometry(1.1, 3, .12), doorMat);
  dL.position.set(DOOR_X - .55, 1.5, 6.93); dR.position.set(DOOR_X + .55, 1.5, 6.93); outG.add(dL); outG.add(dR);
  box(2.6, .3, .5, 0x111111, DOOR_X, 3.25, 6.8);                                                                   // kanopi pintu
  // ---------- latar kota jauh (kotak berjendela) ----------
  [[-70, -20, 14, 14, 30], [-62, -52, 22, 10, 22], [0, -66, 40, 10, 26], [66, -44, 18, 18, 24], [78, 0, 14, 14, 18], [-76, 10, 16, 12, 16], [40, -62, 20, 12, 20]].forEach(([x, z, w, d, h], i) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(0xffffff, { map: toTex(winCv(.25 + (i % 3) * .08), Math.max(1, w / 16), Math.max(1, h / 16)) })); m.position.set(x, h / 2, z); outG.add(m); });
  // ---------- rumah poster (gaya toko tua Manchester): bata utuh 4 sisi, jendela poster, pintu ----------
  const hx0 = -28, hx1 = -16, hz0 = -20, hz1 = -10, hcx = (hx0 + hx1) / 2;
  const houseFront = tex(1200, 550, (g, W, H) => {
    g.fillStyle = '#6e3a2a'; g.fillRect(0, 0, W, H); for (let r = 0; r < 18; r++) for (let x = -60; x < W + 60; x += 60) { g.fillStyle = `hsl(${10 + rnd() * 8},${38 + rnd() * 12}%,${28 + rnd() * 10}%)`; g.fillRect(x + (r % 2) * 30 + 2, r * 30 + 2, 56, 26); }
    g.fillStyle = '#141414'; g.fillRect(0, 100, W, 110); txt(g, 'CORNER POSTER STORE', W / 2, 156, 78, '#f2e9c9');
    [140, 860].forEach(x => { g.fillStyle = '#111'; g.fillRect(x - 12, 258, 224, 190); g.fillStyle = '#e9e4d8'; g.fillRect(x, 270, 200, 166); g.fillStyle = '#cfc8b8'; g.fillRect(x + 20, 290, 70, 100); g.fillRect(x + 110, 290, 70, 60); });
    g.fillStyle = '#141414'; g.fillRect(520, 250, 160, 300); g.fillStyle = '#2a4a3a'; g.fillRect(534, 262, 132, 288); g.fillStyle = '#e8ff3a'; g.fillRect(640, 400, 10, 30); });
  building(hx0, hx1, hz0, hz1, 5.5, { front: houseFront, faceZ: 4, roof: 0x2f2f33 });
  // ---------- tembok grafiti 24 m (2 tile 2048x768, masing-masing 12 m x 4,5 m), menghadap selatan ----------
  const WZ = -33.4; box(24.8, 5.2, .8, 0x4a4a4e, 0, 2.6, WZ - .45); box(25, .25, 1.0, 0x2e2e32, 0, 5.3, WZ - .4); solidBox(-12.4, WZ - .9, 12.4, WZ);
  let tiles = null;                                                                                       // kanvas besar dibuat saat pertama masuk (hemat memori HP)
  const mkTiles = () => { if (tiles) return; tiles = [0, 1].map(i => { const cv = mkCv(2048, 768), tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
    const m = new T.Mesh(new T.PlaneGeometry(12, 4.5), basic({ map: tx })); m.position.set(-6 + i * 12, 2.25, WZ); outG.add(m); return { cv, tx, ctx: cv.getContext('2d'), x0: i * 2048 }; }); };
  const wall = c.wallApi ? c.wallApi('outdoor') : null; let dirty = true, lastPaint = 0;
  function paintTiles() {
    mkTiles(); tiles.forEach(t => { const g = t.ctx; g.fillStyle = '#6b3b2a'; g.fillRect(0, 0, 2048, 768); g.fillStyle = '#ffffff10'; for (let y = 0; y < 768; y += 32) for (let x = (y / 32 % 2) * 64; x < 2048; x += 128) g.fillRect(x, y, 124, 28);
      if (wall) wall.drawInto(g, t.x0, 0, 2048, 768, 2048, 768); t.tx.needsUpdate = true; });
  }
  if (wall) wall.onChange(() => { dirty = true; });
  // ---------- perabot jalan: tiang lampu, tong, bangku, pohon, bolar ----------
  [[-14, -27], [14, -27], [-6, 1], [8, -8]].forEach(([x, z]) => { box(.12, 4.4, .12, 0x2b2b2b, x, 2.2, z); box(.9, .12, .12, 0x2b2b2b, x + .35, 4.4, z); box(.3, .1, .3, 0xfff3c4, x + .75, 4.32, z); solidBox(x - .15, z - .15, x + .15, z + .15); });
  [[-10, -30], [10, -30]].forEach(([x, z]) => { box(.7, 1, .7, 0x3d6b4a, x, .5, z); solidBox(x - .35, z - .35, x + .35, z + .35); });
  [[-5, -4, 0], [6, -14, Math.PI / 2], [-12, -20, 0]].forEach(([x, z, r]) => { const g = new T.Group(); box(1.8, .1, .5, 0x8a5a34, 0, .5, 0, g); box(1.8, .5, .08, 0x8a5a34, 0, .82, -.22, g); box(.1, .5, .5, 0x2b2b2b, -.8, .25, 0, g); box(.1, .5, .5, 0x2b2b2b, .8, .25, 0, g); g.position.set(x, 0, z); g.rotation.y = r; outG.add(g);
    solidBox(x - (r ? .3 : 1), z - (r ? 1 : .3), x + (r ? .3 : 1), z + (r ? 1 : .3)); });
  [[-3, 3], [4, 3], [-20, 3], [20, 3], [-14, -4], [14, -18], [-34, -8], [38, -22]].forEach(([x, z]) => { const g = new T.Group(); const tr = new T.Mesh(new T.CylinderGeometry(.12, .17, 2.4, 7), mat(0x5a3d26)); tr.position.y = 1.2; g.add(tr);
    [[0, 3.1, 0, 1.25], [.5, 2.5, .3, .9], [-.4, 2.6, -.3, .85]].forEach(([a, b, d2, r]) => { const f = new T.Mesh(new T.IcosahedronGeometry(r, 0), mat(0x3f7d3a)); f.position.set(a, b, d2); g.add(f); });
    box(.9, .35, .9, 0x6b6b70, 0, .17, 0, g); g.position.set(x, 0, z); outG.add(g); solidBox(x - .45, z - .45, x + .45, z + .45); });
  [-6, -3, 3, 6].forEach(x => { box(.22, .8, .22, 0xe8ff3a, x, .4, 1.4); solidBox(x - .15, 1.25, x + .15, 1.55); });          // bolar kuning di tepi trotoar
  // ---------- lapangan: pagar besi (batang vertikal + rangka), gawang, kiper robot ----------
  const bars = [], seg = (x0, z0, x1, z1, skip) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / .22); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (!skip || !skip(x, z)) bars.push([x, z]); } };
  const gate = (x, z) => x < F.x0 + .1 && z > F.gz - 2 && z < F.gz + 2;
  seg(F.x0, F.z0, F.x1, F.z0); seg(F.x0, F.z1, F.x1, F.z1); seg(F.x1, F.z0, F.x1, F.z1); seg(F.x0, F.z0, F.x0, F.z1, gate);
  const barM = new T.InstancedMesh(new T.BoxGeometry(.05, 3, .05), mat(0x1f4a2a), bars.length), dm = new T.Object3D(); bars.forEach(([x, z], i) => { dm.position.set(x, 1.5, z); dm.updateMatrix(); barM.setMatrixAt(i, dm.matrix); }); outG.add(barM);
  const rail = (x0, z0, x1, z1) => { const w = Math.abs(x1 - x0) || .08, dd = Math.abs(z1 - z0) || .08; [3, .5].forEach(y => box(w, .08, dd, 0x1f4a2a, (x0 + x1) / 2, y, (z0 + z1) / 2)); solidBox(Math.min(x0, x1) - .15, Math.min(z0, z1) - .15, Math.max(x0, x1) + .15, Math.max(z0, z1) + .15); };
  rail(F.x0, F.z0, F.x1, F.z0); rail(F.x0, F.z1, F.x1, F.z1); rail(F.x1, F.z0, F.x1, F.z1); rail(F.x0, F.z0, F.x0, F.gz - 2); rail(F.x0, F.gz + 2, F.x0, F.z1);
  box(.2, 3.6, .2, 0x1f4a2a, F.x0, 1.8, F.gz - 2); box(.2, 3.6, .2, 0x1f4a2a, F.x0, 1.8, F.gz + 2); sign('FVCK PITCH', 4, .5, F.x0 - .2, 3.5, F.gz, '#e8ff3a', '#111', outG, -Math.PI / 2);
  const gx = F.x1 - .5; [-1, 1].forEach(s => box(.12, 2.3, .12, 0xffffff, gx, 1.15, F.gz + s * F.goalHalf)); box(.12, .12, F.goalHalf * 2 + .12, 0xffffff, gx, 2.3, F.gz);
  { const net = box(.8, 2.3, F.goalHalf * 2, 0xdddddd, gx + .4, 1.15, F.gz); net.material.transparent = true; net.material.opacity = .22; }
  const keeper = new T.Group(); box(.5, 1.0, .3, 0x1f4fd8, 0, 1.0, 0, keeper); box(.34, .34, .3, 0xe8c9a0, 0, 1.75, 0, keeper); box(.22, .22, .22, 0x111111, 0, 1.0, -.45, keeper); box(.22, .22, .22, 0x111111, 0, 1.0, .45, keeper); box(.4, .8, .26, 0x1f4fd8, 0, .4, 0, keeper); box(.1, .04, F.goalHalf * 2 + .4, 0x333333, 0, .02, 0);
  keeper.position.set(gx - .5, 0, F.gz); outG.add(keeper);
  const ballM = new T.Mesh(new T.SphereGeometry(.18, 16, 12), mat(0xff6a1a)); outG.add(ballM);
  const mark = new T.Mesh(new T.PlaneGeometry(.5, .5), basic({ color: 0xe8ff3a })); mark.rotation.y = -Math.PI / 2; mark.visible = false; outG.add(mark);        // penanda bidikan penalti
  // ---------- interior rumah poster (zona 'house'): poster kiri, papan kaca STIKER ZONE tengah, cermin kanan, pintu keluar kiri-depan ----------
  const RZ = [-5, 4];
  const woodT = tex(512, 512, (g, W) => { for (let i = 0; i < 8; i++) { const l = 62 + (rnd() * 12 | 0); g.fillStyle = `rgb(${l + 80},${l + 52},${l + 24})`; g.fillRect(0, i * 64, W, 62); g.fillStyle = 'rgba(40,24,10,.5)'; g.fillRect(0, i * 64 + 62, W, 2); for (let k = 0; k < 10; k++) { g.fillStyle = 'rgba(60,36,14,.18)'; g.fillRect(rnd() * W, i * 64 + rnd() * 60, 30 + rnd() * 90, 1.5); } } });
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
  if (sWall) sWall.onChange(() => { dirtyS = true; });
  // bayangan bulat di bawah karakter (karakter outdoor sebelumnya tak punya bayangan)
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
  let hud = null, hudTxt = null;
  const mkHud = () => { if (hud || typeof document === 'undefined' || !document.body || !document.body.appendChild) return; try {
    hud = document.createElement('div'); hud.style.cssText = 'position:fixed;left:0;right:0;bottom:14px;text-align:center;z-index:50;font:700 14px monospace;color:#e8ff3a;text-shadow:0 1px 3px #000;pointer-events:none;display:none';
    hudTxt = document.createElement('div'); const b = document.createElement('button'); b.textContent = 'KELUAR PENALTI'; b.style.cssText = 'margin-top:8px;pointer-events:auto;background:#111;color:#fff;border:2px solid #e8ff3a;border-radius:8px;padding:8px 14px;font:700 13px monospace';
    b.addEventListener('click', () => endPen()); hud.append(hudTxt, b); document.body.appendChild(hud); } catch { hud = null; } };
  const hudSet = t => { if (hudTxt) hudTxt.textContent = t; };
  // ---------- jalan otomatis lewat pintu ----------
  let auto = null;                                  // {t,T,tx,dz,then,fired}: berjalan lurus (dz=+1 selatan / -1 utara) sambil merapat ke sumbu pintu tx
  function autoStep(dt) {
    const a = auto, pl = c.getPl(), PM = c.getPM(); a.t += dt;
    if (a.tx != null) pl.x = approach(pl.x, a.tx, 6, dt);
    pl.z += a.dz * 2.5 * dt; let da = (a.dz < 0 ? Math.PI : 0) - pl.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); pl.ry += da * Math.min(1, dt * 12);
    pl.moving = true; const w0 = pl.walk; pl.walk += dt * 8; if (c.beep && Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) c.beep('step');
    PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; st.vx = 0; st.vz = a.dz * 2.5;
    if (a.t >= a.T) { if (a.then) { if (!a.fired) { a.fired = true; a.then(); } if (a.t > a.T + 1.2) { auto = null; pl.moving = false; } } else { auto = null; pl.moving = false; st.vz = 0; } }
  }
  // ---------- zona ----------
  function setZone(z, x, zz, ry, walk) {
    const PM = c.getPM(), pl = c.getPl(), cm = c.getCam && c.getCam(); st.zone = z; const home = z === 'house';
    outG.visible = !home; homeG.visible = home; scene.background = new T.Color(home ? IN_BG : OUT_BG); scene.fog = home ? null : new T.Fog(OUT_BG, 80, 230);
    if (home) { if (wall) wall.stop(); if (sWall) sWall.start(); dirtyS = true; } else { if (sWall) sWall.stop(); if (wall) wall.start(); dirty = true; }
    if (PM.g.parent !== scene) scene.add(PM.g);                                      // <- PERBAIKAN UTAMA: karakter harus ada di scene yang dirender
    pl.x = x; pl.z = zz; pl.ry = ry; PM.g.position.set(x, 0, zz); PM.g.rotation.y = ry; PM.g.visible = true;
    st.vx = st.vz = 0; st.camPos = null; st.fovKick = 9; st.doorOpen = walk && walk.door ? 1 : 0;
    if (cm) { cm.yaw = ry - Math.PI; cm.pitch = .12; }
    auto = walk ? { t: 0, T: walk.T, tx: walk.tx, dz: walk.dz } : null; pl.moving = !!walk;
  }
  const goHouseOut = () => { if (auto) return; c.beep && c.beep('door'); auto = { t: 0, T: .42, tx: hcx, dz: -1, then: () => ext.cross(() => setZone('house', HX + 1.2, 3.55, Math.PI, { T: .6, tx: HX + 1.2, dz: -1 }), { dur: 900 }) }; c.setPrompt(null); };
  const goHouseIn = () => { if (auto) return; c.beep && c.beep('door'); auto = { t: 0, T: .42, tx: HX + 1.2, dz: 1, then: () => ext.cross(() => setZone('out', hcx, hz1 + .5, 0, { T: .7, tx: hcx, dz: 1 }), { dur: 900 }) }; c.setPrompt(null); };
  const goStore = () => { if (auto) return; c.beep && c.beep('door'); st.doorOpen = 1; auto = { t: 0, T: .5, tx: DOOR_X, dz: 1, then: () => ext.cross(() => { auto = null; c.exitToStore(); }, { dur: 850 }) }; c.setPrompt(null); };
  // ---------- spot interaksi (x,z,lim = radius; atau box:[x0,z0,x1,z1]) ----------
  const SPOTS = [
    { x: DOOR_X, z: 6.0, lim: 1.8, t: 'PRESS E · MASUK TOKO', go: goStore },
    { x: hcx, z: hz1 + 1.1, lim: 1.6, t: 'PRESS E · MASUK RUMAH POSTER', go: goHouseOut },
    { box: [-13, WZ + .6, 13, WZ + 6], t: 'PRESS E · GRAFITI', go: () => { const pl = c.getPl(); c.openPainter ? c.openPainter({ wall, focusX: (pl.x + 12) * 4096 / 24 }) : c.toast('Editor grafiti: segera'); } },
    { x: () => st.ball.x, z: () => st.ball.z, lim: 1.5, t: 'PRESS E · TENDANG BOLA', go: () => { const pl = c.getPl(), b = st.ball; b.vx = Math.sin(pl.ry) * 10; b.vz = Math.cos(pl.ry) * 10; b.vy = 3.5; c.beep && c.beep('step'); } },
    { x: F.pen - 1, z: F.gz, lim: 1.4, t: 'PRESS E · PENALTI', go: () => startPen() },
    { zn: 'house', x: HX + 1.2, z: 3.0, lim: 1.4, t: 'PRESS E · KELUAR', go: goHouseIn },
    { zn: 'house', x: HX + 6.5, z: RZ[0] + 1.6, lim: 2.2, t: 'PRESS E · TEMPEL STIKER', go: () => c.openSticker ? c.openSticker({ wall: sWall }) : c.toast('Editor stiker: segera') },
    { zn: 'house', x: HX + 10.4, z: RZ[0] + 1.6, lim: 1.4, t: 'PRESS E · COBA KAOS', go: () => { const PM = c.getPM(), pl = c.getPl(); const run = () => { pl.x = HX + 10.4; pl.z = -2.3; pl.ry = Math.PI; pl.moving = false; PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; if (c.tryOn) c.tryOn.open(); else c.toast('Coba kaos belum siap'); }; ext.cross(run, { dur: 700, zoom: .03 }); } }];
  const pv = (v) => typeof v === 'function' ? v() : v;
  const near = () => { const pl = c.getPl(); let b = null, bd = 1e9; SPOTS.forEach(s => { if ((s.zn || 'out') !== st.zone) return; let d;
    if (s.box) { const [a, b2, cc, dd] = s.box; if (pl.x < a || pl.x > cc || pl.z < b2 || pl.z > dd) return; d = 5; } else { d = Math.hypot(pv(s.x) - pl.x, pv(s.z) - pl.z); if (d >= s.lim) return; }
    if (d < bd) { b = s; bd = d; } }); return b; };
  // ---------- mode penalti ----------
  function startPen() {
    if (pen.active || auto) return; mkHud(); c.setPrompt(null);
    ext.cross(() => {
      const PM = c.getPM(); pen.active = true; pen.state = 'aim'; pen.aim = 0; pen.power = 0; pen.drag = null; pen.dive = 0; st.ball.x = F.pen; st.ball.z = F.gz; st.ball.y = .18; st.ball.vx = st.ball.vz = st.ball.vy = 0;
      PM.g.visible = false; mark.visible = true; mark.position.set(F.x1 - .55, 1.1, F.gz); if (hud) hud.style.display = 'block'; st.fovKick = 6; penHud();
    }, { dur: 700, zoom: .04 });
  }
  function endPen() {
    if (!pen.active) return;
    ext.cross(() => { pen.active = false; mark.visible = false; if (hud) hud.style.display = 'none'; const PM = c.getPM(), pl = c.getPl(); PM.g.visible = true; pl.x = F.pen - 2; pl.z = F.gz; pl.ry = Math.PI / 2; PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; st.camPos = null; st.vx = st.vz = 0; st.fovKick = 6; const cm = c.getCam && c.getCam(); if (cm) cm.yaw = Math.PI / 2; }, { dur: 700, zoom: .03 });
  }
  const penHud = () => hudSet('PENALTI · geser ke arah gawang, makin jauh ke atas makin kuat · GOL ' + st.score.g + ' · TEPIS ' + st.score.s + ' · MELEBAR ' + st.score.m);
  function shoot() {
    const side = pickKeeperSide(); pen.side = side; pen.res = penaltyResult(pen.aim, pen.power, side);
    if (pen.res === 'LEMAH') { c.toast('TENAGA KURANG, GESER LEBIH JAUH'); pen.state = 'aim'; return; }
    const tz = F.gz + pen.aim * (F.goalHalf + (pen.res === 'MELEBAR' ? .8 : 0)), ty = pen.res === 'MELEBAR' && pen.power > .95 ? 3 : .35 + pen.power * 1.5;
    pen.from = { x: st.ball.x, z: st.ball.z, y: .18 }; pen.to = { x: F.x1 - .6, z: pen.res === 'DITEPIS' ? F.gz + side * 1.3 : tz, y: ty }; pen.t = 0; pen.state = 'fly'; c.beep && c.beep('step');
  }
  function penUpdate(dt) {
    keeper.position.z = F.gz + pen.dive;
    if (pen.state === 'aim') { st.ks += dt; pen.dive = Math.sin(st.ks * 1.2) * .5; return; }
    if (pen.state === 'fly') { pen.t += dt / .75; const u = Math.min(1, pen.t), b = st.ball; b.x = pen.from.x + (pen.to.x - pen.from.x) * u; b.z = pen.from.z + (pen.to.z - pen.from.z) * u; b.y = pen.from.y + (pen.to.y - pen.from.y) * u + Math.sin(Math.PI * u) * .35 * pen.power;
      pen.dive += ((pen.res === 'DITEPIS' ? pen.side * 1.3 : pen.side * 1.4) - pen.dive) * Math.min(1, dt * 7);
      if (u >= 1) { pen.state = 'done'; pen.t = 0;
        if (pen.res === 'GOL') { st.score.g++; c.toast('GOL!'); } else if (pen.res === 'DITEPIS') { st.score.s++; c.toast('DITEPIS KIPER!'); b.vx = -4; b.vy = 2; } else { st.score.m++; c.toast('MELEBAR!'); }
        penHud(); } return; }
    if (pen.state === 'done') { pen.t += dt; if (pen.res === 'DITEPIS') stepBall(st.ball, dt); if (pen.t > 1.6) { pen.state = 'aim'; pen.dive = 0; st.ball.x = F.pen; st.ball.z = F.gz; st.ball.y = .18; st.ball.vx = st.ball.vz = st.ball.vy = 0; } }
  }
  if (c.cv && c.cv.addEventListener) {
    c.cv.addEventListener('pointerdown', e => { if (pen.active && pen.state === 'aim') pen.drag = { x: e.clientX, y: e.clientY }; });
    c.cv.addEventListener('pointermove', e => { if (!pen.active || pen.state !== 'aim' || !pen.drag) return; const s = swipeAim(e.clientX - pen.drag.x, e.clientY - pen.drag.y); pen.aim = s.aim; pen.power = s.power; mark.position.set(F.x1 - .55, .35 + s.power * 1.5, F.gz + s.aim * F.goalHalf); });
    const up = () => { if (pen.active && pen.state === 'aim' && pen.drag) { pen.drag = null; shoot(); } };
    c.cv.addEventListener('pointerup', up); c.cv.addEventListener('pointercancel', up);
  }
  // ---------- antarmuka ke game.js ----------
  ext.wall = wall; ext.near = near; ext.state = st; ext.pen = pen; ext.solids = solids; ext.tall = tall; ext.keeperSide = pickKeeperSide;
  ext.isAuto = () => !!auto;
  let saved = null;                                                                   // near/far kamera toko, dipulihkan saat keluar
  // masuk dari toko: dissolve + pemain melangkah keluar dari pintu geser. onSwitch dipanggil tepat saat adegan berganti.
  ext.enter = function (onSwitch) {
    ext.cross(() => {
      if (typeof onSwitch === 'function') onSwitch();
      if (!saved) saved = { near: cam.near, far: cam.far }; cam.near = .12; cam.far = 300;
      ext.active = true; setZone('out', DOOR_X, 6.9, Math.PI, { T: .85, tx: DOOR_X, dz: -1, door: true }); st.ball.x = 26; st.ball.z = -3; st.ball.vx = st.ball.vz = 0; ext.resize();
    }, { dur: 950, zoom: .05 });
  };
  ext.leave = function () {
    ext.active = false; if (pen.active) { pen.active = false; mark.visible = false; if (hud) hud.style.display = 'none'; } auto = null; if (wall) wall.stop(); if (sWall) sWall.stop(); c.setPrompt(null);
    if (saved) { cam.near = saved.near; cam.far = saved.far; saved = null; if (cam.updateProjectionMatrix) cam.updateProjectionMatrix(); } const PM = c.getPM(); PM.g.visible = true;
  };
  const animDoors = dt => {
    if (st.zone !== 'out') return; const pl = c.getPl(), want = (auto && auto.tx === DOOR_X) || (Math.abs(pl.x - DOOR_X) < 2.4 && pl.z > 4.6 && pl.z < 8.5) ? 1 : 0;
    st.doorOpen = approach(st.doorOpen, want, 7, dt); const o = st.doorOpen * 1.05; dL.position.x = DOOR_X - .55 - o; dR.position.x = DOOR_X + .55 + o;
  };
  ext.update = function (dt, inp) {
    const pl = c.getPl(), PM = c.getPM(), cm = c.getCam ? c.getCam() : { yaw: 0, pitch: 0 }, k = inp.keys || {};
    animDoors(dt);
    if (pen.active) { penUpdate(dt); ballM.position.set(st.ball.x, st.ball.y, st.ball.z); return; }
    if (auto) { autoStep(dt); return; }
    if (inp.paused) { pl.moving = false; st.vx = approach(st.vx, 0, 12, dt); st.vz = approach(st.vz, 0, 12, dt); return; }
    if (k.arrowleft) cm.yaw -= dt * 2; if (k.arrowright) cm.yaw += dt * 2;
    const ix = (k.d ? 1 : 0) - (k.a ? 1 : 0) + (inp.jx || 0), iz = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0) - (inp.jy || 0);
    const fx = Math.sin(cm.yaw), fz = -Math.cos(cm.yaw), rx = Math.cos(cm.yaw), rz = Math.sin(cm.yaw);
    let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix; const m = Math.hypot(dx, dz); if (m > 1) { dx /= m; dz /= m; }
    // inersia: percepatan lembut, perlambatan lebih cepat (terasa seperti game konsol, bukan geser kaku)
    st.vx = approach(st.vx, dx * 3.6, m > .08 ? 9 : 13, dt); st.vz = approach(st.vz, dz * 3.6, m > .08 ? 9 : 13, dt);
    const sp = Math.hypot(st.vx, st.vz); pl.moving = sp > .4;
    if (sp > .02) { pl.x += st.vx * dt; pl.z += st.vz * dt; }
    if (sp > .5) { let da = Math.atan2(st.vx, st.vz) - pl.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); pl.ry += da * Math.min(1, dt * 11); }
    if (pl.moving) { const w0 = pl.walk; pl.walk += dt * 2.2 * sp; if (c.beep && Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) c.beep('step'); }
    if (st.zone === 'out') pushOut(pl, solids); const bd = BOUNDS[st.zone]; pl.x = clamp(pl.x, bd[0], bd[2]); pl.z = clamp(pl.z, bd[1], bd[3]);
    PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry;
    if (st.zone === 'out') {                                          // bola bebas: terdorong pemain, fisika 3D
      const b = st.ball, bx = b.x - pl.x, bz = b.z - pl.z, db = Math.hypot(bx, bz); if (db < .6 && pl.moving && db > 1e-3) { b.vx += bx / db * 40 * dt; b.vz += bz / db * 40 * dt; }
      if (stepBall(b, dt) && !st.scored) { st.scored = 1; st.score.g++; c.toast('GOL! ' + st.score.g); setTimeout(() => { b.x = F.x0 + 10; b.z = F.gz; b.vx = b.vz = b.vy = 0; st.scored = 0; }, 1500); }
      st.ks += dt; keeper.position.z = F.gz + Math.sin(st.ks * .9) * 1.3; ballM.position.set(b.x, b.y, b.z);
    }
    const s = near(); c.setPrompt(s ? s.t : null);
    const now = performance.now();
    if (st.zone === 'out' && dirty && now - lastPaint > 500) { paintTiles(); dirty = false; lastPaint = now; }
    if (st.zone === 'house' && dirtyS && now - lastS > 500) { paintGlass(); dirtyS = false; lastS = now; }
  };
  ext.interact = () => { if (pen.active || auto) return; const s = near(); if (s) s.go(); };
  function renderInner(dt) {
    const PM = c.getPM(), pl = c.getPl(), cm = c.getCam ? c.getCam() : { yaw: 0, pitch: 0 }, fpv = c.isFP ? c.isFP() : false;
    if (PM.g.parent !== scene) scene.add(PM.g);                                       // jaga-jaga: karakter harus selalu ada di scene ini
    st.fovKick = approach(st.fovKick, 0, 2.2, dt); const sp = Math.hypot(st.vx, st.vz), tf = st.baseFov + st.fovKick + clamp(sp - 2.5, 0, 1.1) * 2.2;
    if (Math.abs(cam.fov - tf) > .02) { cam.fov = tf; cam.updateProjectionMatrix(); }
    if (st.zone === 'out') sky.position.copy(cam.position);
    if (c.tryOn && c.tryOn.active) { PM.g.visible = true; blob.visible = false; c.tryOn.update(); c.renderer.clear(); c.renderer.render(scene, cam); return; }
    if (pen.active) { blob.visible = false; cam.position.set(st.ball.x - 3.2, 1.15, st.ball.z); cam.lookAt(F.x1, 1.1, F.gz); c.renderer.clear(); c.renderer.render(scene, cam); return; }
    PM.g.visible = !fpv; if (c.animHuman) c.animHuman(PM, pl.walk, pl.moving);
    blob.visible = !fpv; blob.position.set(pl.x, gy(pl.x, pl.z) + .02, pl.z);
    const lim = fpv ? 1.25 : .8, lo = fpv ? -1.25 : -.4; cm.pitch = clamp(cm.pitch, lo, lim);
    const p = cm.pitch, cp = Math.cos(p), sp2 = Math.sin(p), sy = Math.sin(cm.yaw), cy = Math.cos(cm.yaw), dir = [sy * cp, sp2, -cy * cp], rgt = [cy, 0, sy], px = pl.x, pz = pl.z;
    if (fpv) { const bob = pl.moving ? Math.sin(pl.walk * 2) * .03 : 0; cam.position.set(px + sy * .08, 1.62 + bob, pz - cy * .08); cam.lookAt(cam.position.x + dir[0], cam.position.y + dir[1], cam.position.z + dir[2]); st.camPos = null; }
    else {
      const home = st.zone === 'house';
      const free = (x, y, z) => y > .3 && (home ? (y < 3.4 && x > HX + .3 && x < HX + 11.7 && z > -4.7 && z < 3.8) : (y < 40 && z > -33 && z < 40 && !inBox(tall, x, z, .2)));   // kamera tidak boleh masuk gedung / tembok
      let cx = px - dir[0] * .15, cyy = 1.5 - dir[1] * .15, cz = pz - dir[2] * .15;                // cadangan: tepat di belakang kepala bila semua jarak terhalang
      for (let d = 3.6; d >= .3; d -= .1) { const ox = px - dir[0] * d + rgt[0] * .38, oy = 1.5 - dir[1] * d, oz = pz - dir[2] * d + rgt[2] * .38; if (free(ox, oy, oz)) { cx = ox; cyy = oy; cz = oz; break; } }
      if (!st.camPos) st.camPos = { x: cx, y: cyy, z: cz }; else { const a = 1 - Math.exp(-dt * 12); st.camPos.x += (cx - st.camPos.x) * a; st.camPos.y += (cyy - st.camPos.y) * a; st.camPos.z += (cz - st.camPos.z) * a; }
      cam.position.set(st.camPos.x, st.camPos.y, st.camPos.z); cam.lookAt(px + rgt[0] * .38, 1.5, pz + rgt[2] * .38);
    }
    c.renderer.clear(); c.renderer.render(scene, cam);
  }
  ext.render = function (dt = .016) { renderInner(dt); ext.afterRender(); };
  ext.resize = function () { cam.aspect = c.cv.clientWidth / Math.max(1, c.cv.clientHeight); st.baseFov = clamp(2 * Math.atan(Math.tan(75 * Math.PI / 360) / cam.aspect) * 180 / Math.PI, 62, 95); cam.fov = st.baseFov + st.fovKick; cam.updateProjectionMatrix(); };
  ext.decorateStore = () => {};
  ext.setZone = setZone; ext.endPen = endPen; ext.scene = scene;
  return ext;
}
