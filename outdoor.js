// outdoor.js - zona outdoor 3D BEBAS (seperti interior toko: jalan ke segala arah, kamera diputar, TPV/FPV).
// Isi: fasad toko + pintu, plaza, rumah "Corner Poster Store" (+ interior, papan kaca STIKER ZONE, cermin), tembok grafiti 24 m,
// lapangan berpagar besi + gawang + kiper robot + bola bebas + mode penalti (kamera belakang bola, geser = arah/kekuatan).
// Scene TERPISAH dari toko. Antarmuka: createExt(ctx) -> {active, enter, leave, update, interact, render, resize, decorateStore, tryOn}
// ctx: {THREE, renderer, camera, cv, toast, setPrompt, setPaused, getPM, getPl, getCam, isFP, beep, animHuman, wallApi, tryOn, exitToStore, openPainter, openSticker}
//
// Koordinat dunia luar (meter): toko di selatan (z +7), pemain muncul di (0, 5.4) menghadap utara (-z).
//   rumah poster: x -28..-16, z -20..-10 (pintu di sisi selatan x=-22) | tembok grafiti: z=-33.4, x -12..12 (menghadap selatan)
//   lapangan: x 16..46, z -13..7 (pagar besi, pintu masuk di sisi barat), gawang di x=46, titik penalti x=36.5
//   interior rumah: x 200..212, z -5..4 (zona terpisah di scene yang sama)
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const F = { x0: 16, x1: 46, z0: -13, z1: 7, gz: -3, goalHalf: 1.8, pen: 36.5 };     // lapangan
export const HX = 200;                                                                       // x awal interior rumah
export const BOUNDS = { out: [-44, -32.6, 50, 7.8], house: [HX + .7, -4.3, HX + 11.3, 3.6] };
// --- fungsi murni (diuji di Node) ---
// bola 3D: x,z,y,vx,vz,vy; pantul di pagar lapangan; mengembalikan true saat GOL (melewati garis gawang dalam mulut gawang, di bawah mistar)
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
  const st = { zone: 'out', camPos: null, ball: { x: 26, z: -3, y: .18, vx: 0, vz: 0, vy: 0 }, ks: 0, score: { g: 0, s: 0, m: 0 }, scored: 0 };
  const pen = { active: false, state: 'aim', aim: 0, power: 0, drag: null, t: 0, res: '', side: 0, to: null, from: null, dive: 0 };
  const OUT_BG = 0x9fb4c8, IN_BG = 0x2a2522;
  scene.background = new T.Color(OUT_BG); scene.fog = new T.Fog(OUT_BG, 60, 140);
  scene.add(new T.AmbientLight(0xffffff, .78)); scene.add(new T.HemisphereLight(0xdfeaff, 0x55524c, .55));
  const sun = new T.DirectionalLight(0xfff2dd, .8); sun.position.set(20, 40, 25); scene.add(sun);
  const outG = new T.Group(), homeG = new T.Group(); scene.add(outG); scene.add(homeG); homeG.visible = false;
  const mat = (col, o = {}) => new T.MeshLambertMaterial(Object.assign({ color: col }, o));
  const box = (w, h, d, col, x, y, z, p = outG) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat(col)); m.position.set(x, y, z); p.add(m); return m; };
  const tex = (w, h, fn) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; fn(cv.getContext('2d'), w, h); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t; };
  const sign = (text, w, h, x, y, z, fg = '#e8ff3a', bg = '#111', p = outG, ry = 0) => {
    const t = tex(512, Math.max(64, Math.round(512 * h / w)), (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = fg; g.font = '900 ' + Math.round(H * .56) + 'px Impact,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, W / 2, H / 2 + 3); });
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t })); m.position.set(x, y, z); m.rotation.y = ry; p.add(m); return m; };
  const solids = [], solidBox = (a, b, cc, d) => solids.push([a, b, cc, d]);
  // ---------- tanah ----------
  box(150, .2, 110, 0x72757a, 0, -.1, -20); box(40, .12, 6, 0x9b9c9e, 0, 0, 4.2);                // jalan beton + trotoar depan toko
  { const t = tex(1024, 683, (g, W, H) => { for (let i = 0; i < 10; i++) { g.fillStyle = i % 2 ? '#2f8f3a' : '#37a044'; g.fillRect(i * W / 10, 0, W / 10, H); } g.strokeStyle = '#fff'; g.lineWidth = 5;
      const mx = W / 30, mz = H / 20; g.strokeRect(mx, mz, W - 2 * mx, H - 2 * mz); g.beginPath(); g.moveTo(W / 2, mz); g.lineTo(W / 2, H - mz); g.stroke(); g.beginPath(); g.arc(W / 2, H / 2, 3 * mx, 0, 7); g.stroke();
      g.strokeRect(W - mx - 5 * mx, H / 2 - 4.5 * mz, 5 * mx, 9 * mz); g.strokeRect(mx, H / 2 - 4.5 * mz, 5 * mx, 9 * mz); g.strokeRect(W - mx - 2 * mx, H / 2 - 2 * mz, 2 * mx, 4 * mz);
      g.fillStyle = '#fff'; g.beginPath(); g.arc(W - mx - (F.x1 - F.pen) * mx, H / 2, 5, 0, 7); g.fill(); });
    const m = new T.Mesh(new T.PlaneGeometry(F.x1 - F.x0, F.z1 - F.z0), new T.MeshBasicMaterial({ map: t })); m.rotation.x = -Math.PI / 2; m.position.set((F.x0 + F.x1) / 2, .03, (F.z0 + F.z1) / 2); outG.add(m); }
  // latar kota jauh (kotak abu) agar tidak terlihat kosong
  [[-60, -20, 14, 14, 30], [-52, -48, 22, 10, 22], [0, -60, 40, 10, 26], [60, -40, 18, 18, 24], [70, 0, 14, 14, 18], [-60, 10, 16, 12, 16]].forEach(([x, z, w, d, h], i) => box(w, h, d, [0x55585e, 0x4a4d52, 0x61646a][i % 3], x, h / 2, z));
  // ---------- fasad toko (selatan) + pintu baja ----------
  box(18, 6, .8, 0x2a2a2e, 0, 3, 7.4); box(2.2, 3.2, .12, 0x777b80, 0, 1.6, 6.95); box(5.4, .7, .14, 0x111111, 0, 4.7, 6.95); sign('FVCK THE RULES', 5.2, .6, 0, 4.7, 6.87, '#e8ff3a', '#111', outG, Math.PI);
  box(18, .4, 1.4, 0x1a1a1c, 0, 6.1, 6.8); solidBox(-9, 6.5, 9, 8);
  // ---------- rumah poster (gaya toko tua Manchester): bata, atap, jendela poster, pintu ----------
  const hx0 = -28, hx1 = -16, hz0 = -20, hz1 = -10, hcx = (hx0 + hx1) / 2;
  box(12, 5.5, 10, 0x6e3a2a, hcx, 2.75, (hz0 + hz1) / 2); box(12.6, .5, 10.6, 0x2a2a2a, hcx, 5.7, (hz0 + hz1) / 2); solidBox(hx0, hz0, hx1, hz1);
  box(12, 1.1, .2, 0x141414, hcx, 4.45, hz1 + .08); sign('CORNER POSTER STORE', 9, .9, hcx, 4.45, hz1 + .2, '#f2e9c9', '#141414', outG, 0);
  box(1.5, 2.8, .2, 0x111111, hcx, 1.4, hz1 + .08); box(1.2, 2.5, .12, 0x2a4a3a, hcx, 1.3, hz1 + .17);                                      // pintu
  [-4, 4].forEach(dx => { box(2.6, 1.9, .16, 0x111111, hcx + dx, 1.9, hz1 + .08); box(2.3, 1.6, .1, 0xe9e4d8, hcx + dx, 1.9, hz1 + .15); });  // jendela poster (isi poster nanti)
  // ---------- tembok grafiti 24 m (2 tile 2048x768, masing-masing 12 m x 4,5 m), menghadap selatan ----------
  const WZ = -33.4; box(24.8, 5.2, .8, 0x4a4a4e, 0, 2.6, WZ - .45); box(25, .25, 1.0, 0x2e2e32, 0, 5.3, WZ - .4); solidBox(-12.4, WZ - .9, 12.4, WZ);
  const tiles = [0, 1].map(i => { const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 768; const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
    const m = new T.Mesh(new T.PlaneGeometry(12, 4.5), new T.MeshBasicMaterial({ map: tx })); m.position.set(-6 + i * 12, 2.25, WZ); outG.add(m); return { cv, tx, ctx: cv.getContext('2d'), x0: i * 2048 }; });
  const wall = c.wallApi ? c.wallApi('outdoor') : null; let dirty = true, lastPaint = 0;
  function paintTiles() {
    tiles.forEach(t => { const g = t.ctx; g.fillStyle = '#6b3b2a'; g.fillRect(0, 0, 2048, 768); g.fillStyle = '#ffffff10'; for (let y = 0; y < 768; y += 32) for (let x = (y / 32 % 2) * 64; x < 2048; x += 128) g.fillRect(x, y, 124, 28);
      if (wall) wall.drawInto(g, t.x0, 0, 2048, 768, 2048, 768); t.tx.needsUpdate = true; });
  }
  if (wall) wall.onChange(() => { dirty = true; });
  // tiang lampu + tong sampah di plaza
  [[-14, -27], [14, -27], [-6, 1], [8, -8]].forEach(([x, z]) => { box(.12, 4.4, .12, 0x2b2b2b, x, 2.2, z); box(.9, .12, .12, 0x2b2b2b, x + .35, 4.4, z); box(.3, .1, .3, 0xfff3c4, x + .75, 4.32, z); solidBox(x - .15, z - .15, x + .15, z + .15); });
  [[-10, -30], [10, -30]].forEach(([x, z]) => { box(.7, 1, .7, 0x3d6b4a, x, .5, z); solidBox(x - .35, z - .35, x + .35, z + .35); });
  // ---------- lapangan: pagar besi (batang vertikal + rangka), gawang, kiper robot ----------
  const bars = [], seg = (x0, z0, x1, z1, skip) => { const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / .22); for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * i / n; if (!skip || !skip(x, z)) bars.push([x, z]); } };
  const gate = (x, z) => x < F.x0 + .1 && z > F.gz - 2 && z < F.gz + 2;
  seg(F.x0, F.z0, F.x1, F.z0); seg(F.x0, F.z1, F.x1, F.z1); seg(F.x1, F.z0, F.x1, F.z1); seg(F.x0, F.z0, F.x0, F.z1, gate);
  const barM = new T.InstancedMesh(new T.BoxGeometry(.05, 3, .05), mat(0x1f4a2a), bars.length), d = new T.Object3D(); bars.forEach(([x, z], i) => { d.position.set(x, 1.5, z); d.updateMatrix(); barM.setMatrixAt(i, d.matrix); }); outG.add(barM);
  const rail = (x0, z0, x1, z1) => { const w = Math.abs(x1 - x0) || .08, dd = Math.abs(z1 - z0) || .08; [3, .5].forEach(y => box(w, .08, dd, 0x1f4a2a, (x0 + x1) / 2, y, (z0 + z1) / 2)); solidBox(Math.min(x0, x1) - .15, Math.min(z0, z1) - .15, Math.max(x0, x1) + .15, Math.max(z0, z1) + .15); };
  rail(F.x0, F.z0, F.x1, F.z0); rail(F.x0, F.z1, F.x1, F.z1); rail(F.x1, F.z0, F.x1, F.z1); rail(F.x0, F.z0, F.x0, F.gz - 2); rail(F.x0, F.gz + 2, F.x0, F.z1);
  box(.2, 3.6, .2, 0x1f4a2a, F.x0, 1.8, F.gz - 2); box(.2, 3.6, .2, 0x1f4a2a, F.x0, 1.8, F.gz + 2); sign('FVCK PITCH', 4, .5, F.x0 - .2, 3.5, F.gz, '#e8ff3a', '#111', outG, -Math.PI / 2);
  const gx = F.x1 - .5; [-1, 1].forEach(s => box(.12, 2.3, .12, 0xffffff, gx, 1.15, F.gz + s * F.goalHalf)); box(.12, .12, F.goalHalf * 2 + .12, 0xffffff, gx, 2.3, F.gz);
  { const net = box(.8, 2.3, F.goalHalf * 2, 0xdddddd, gx + .4, 1.15, F.gz); net.material.transparent = true; net.material.opacity = .22; }
  const keeper = new T.Group(); box(.5, 1.0, .3, 0x1f4fd8, 0, 1.0, 0, keeper); box(.34, .34, .3, 0xe8c9a0, 0, 1.75, 0, keeper); box(.22, .22, .22, 0x111111, 0, 1.0, -.45, keeper); box(.22, .22, .22, 0x111111, 0, 1.0, .45, keeper); box(.4, .8, .26, 0x1f4fd8, 0, .4, 0, keeper); box(.1, .04, F.goalHalf * 2 + .4, 0x333333, 0, .02, 0);
  keeper.position.set(gx - .5, 0, F.gz); outG.add(keeper);
  const ballM = new T.Mesh(new T.SphereGeometry(.18, 16, 12), mat(0xff6a1a)); outG.add(ballM);
  const mark = new T.Mesh(new T.PlaneGeometry(.5, .5), new T.MeshBasicMaterial({ color: 0xe8ff3a })); mark.rotation.y = -Math.PI / 2; mark.visible = false; outG.add(mark);        // penanda bidikan penalti
  // ---------- interior rumah poster (zona 'house'): poster kiri, papan kaca STIKER ZONE tengah, cermin kanan, pintu keluar kiri-depan ----------
  const RZ = [-5, 4];
  box(12.4, .2, 9.4, 0x8a6a4a, HX + 6, -.1, -.5, homeG); box(12.4, .15, 9.4, 0x3a332e, HX + 6, 3.7, -.5, homeG);
  box(12.4, 3.7, .3, 0xd9d2c3, HX + 6, 1.85, RZ[0] - .15, homeG); box(12.4, 3.7, .3, 0xd9d2c3, HX + 6, 1.85, RZ[1] + .15, homeG); box(.3, 3.7, 9.4, 0xd9d2c3, HX - .15, 1.85, -.5, homeG); box(.3, 3.7, 9.4, 0xd9d2c3, HX + 12.15, 1.85, -.5, homeG);
  for (let i = 0; i < 3; i++) { box(1.2, 1.7, .06, 0x111111, HX + 2.2 + i * 1.5, 1.9, RZ[0] + .06, homeG); box(1.0, 1.5, .07, 0xe9e4d8, HX + 2.2 + i * 1.5, 1.9, RZ[0] + .1, homeG); }   // bingkai poster kosong (isi nanti)
  box(1.3, 2.4, .1, 0x111111, HX + 1.2, 1.2, RZ[1] - .05, homeG); sign('KELUAR', 1.1, .3, HX + 1.2, 2.6, RZ[1] - .08, '#fff', '#222', homeG, Math.PI);
  box(1.75, 2.55, .08, 0x222222, HX + 6.5, 1.55, RZ[0] + .06, homeG);
  const gcv = document.createElement('canvas'); gcv.width = 1024; gcv.height = 1536; const gtx = new T.CanvasTexture(gcv); gtx.colorSpace = T.SRGBColorSpace; gtx.anisotropy = 4;
  const glass = new T.Mesh(new T.PlaneGeometry(1.6, 2.4), new T.MeshBasicMaterial({ map: gtx, transparent: true })); glass.position.set(HX + 6.5, 1.55, RZ[0] + .12); homeG.add(glass);
  { const stx = tex(256, 768, (g) => { g.fillStyle = '#111'; g.fillRect(0, 0, 256, 768); g.translate(128, 384); g.rotate(-Math.PI / 2); g.fillStyle = '#ffd51e'; g.font = '800 120px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('STIKER ZONE', 0, 0); });
    const m = new T.Mesh(new T.PlaneGeometry(.55, 1.65), new T.MeshBasicMaterial({ map: stx })); m.position.set(HX + 8.1, 1.55, RZ[0] + .12); homeG.add(m); }   // tulisan di SAMPING kaca
  box(1.2, 2.2, .08, 0x222222, HX + 10.4, 1.4, RZ[0] + .06, homeG); box(1.0, 2.0, .04, 0x9fc6d9, HX + 10.4, 1.4, RZ[0] + .1, homeG);                            // cermin kecil
  const sWall = c.wallApi ? c.wallApi('sticker') : null; let dirtyS = true, lastS = 0;
  function paintGlass() { const g = gcv.getContext('2d'); g.clearRect(0, 0, 1024, 1536); g.fillStyle = 'rgba(190,225,235,.5)'; g.fillRect(0, 0, 1024, 1536); if (sWall) sWall.drawInto(g, 0, 0, 1024, 1536, 1024, 1536); gtx.needsUpdate = true; }
  if (sWall) sWall.onChange(() => { dirtyS = true; });
  // ---------- peralihan (fade hitam) + HUD penalti ----------
  let fadeEl = null;
  const mkFade = () => { if (fadeEl || typeof document === 'undefined' || !document.body || !document.body.appendChild) return; try { fadeEl = document.createElement('div'); fadeEl.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;pointer-events:none;transition:opacity .25s;z-index:60'; document.body.appendChild(fadeEl); } catch { fadeEl = null; } };
  const fadeIn = () => { mkFade(); if (!fadeEl) return; fadeEl.style.transition = 'none'; fadeEl.style.opacity = '1'; void fadeEl.offsetWidth; fadeEl.style.transition = 'opacity .25s'; fadeEl.style.opacity = '0'; };   // hitam -> terang
  const fadeThen = fn => { mkFade(); if (!fadeEl) { fn(); return; } fadeEl.style.opacity = '1'; setTimeout(() => { fn(); fadeEl.style.opacity = '0'; }, 260); };
  let hud = null, hudTxt = null;
  const mkHud = () => { if (hud || typeof document === 'undefined' || !document.body || !document.body.appendChild) return; try {
    hud = document.createElement('div'); hud.style.cssText = 'position:fixed;left:0;right:0;bottom:14px;text-align:center;z-index:50;font:700 14px monospace;color:#e8ff3a;text-shadow:0 1px 3px #000;pointer-events:none;display:none';
    hudTxt = document.createElement('div'); const b = document.createElement('button'); b.textContent = 'KELUAR PENALTI'; b.style.cssText = 'margin-top:8px;pointer-events:auto;background:#111;color:#fff;border:2px solid #e8ff3a;border-radius:8px;padding:8px 14px;font:700 13px monospace';
    b.addEventListener('click', () => endPen()); hud.append(hudTxt, b); document.body.appendChild(hud); } catch { hud = null; } };
  const hudSet = t => { if (hudTxt) hudTxt.textContent = t; };
  // ---------- zona ----------
  function setZone(z, x, zz, ry) {
    const PM = c.getPM(), pl = c.getPl(), cm = c.getCam && c.getCam(); st.zone = z; const home = z === 'house';
    outG.visible = !home; homeG.visible = home; scene.background = new T.Color(home ? IN_BG : OUT_BG); scene.fog = home ? null : new T.Fog(OUT_BG, 60, 140);
    if (home) { if (wall) wall.stop(); if (sWall) sWall.start(); dirtyS = true; } else { if (sWall) sWall.stop(); if (wall) wall.start(); dirty = true; }
    pl.x = x; pl.z = zz; pl.ry = ry; pl.moving = false; PM.g.position.set(x, 0, zz); PM.g.rotation.y = ry; if (cm) { cm.yaw = ry - Math.PI; cm.pitch = .12; } st.camPos = null;
  }
  const goZone = (z, x, zz, ry) => { c.beep && c.beep('door'); fadeThen(() => setZone(z, x, zz, ry)); };
  // ---------- spot interaksi (x,z,lim = radius; atau box:[x0,z0,x1,z1]) ----------
  const SPOTS = [
    { x: 0, z: 6.0, lim: 1.8, t: 'PRESS E · MASUK TOKO', go: () => c.exitToStore() },
    { x: hcx, z: hz1 + 1.1, lim: 1.6, t: 'PRESS E · MASUK RUMAH POSTER', go: () => goZone('house', HX + 1.2, 2.6, Math.PI) },
    { box: [-13, WZ + .6, 13, WZ + 6], t: 'PRESS E · GRAFITI', go: () => { const pl = c.getPl(); c.openPainter ? c.openPainter({ wall, focusX: (pl.x + 12) * 4096 / 24 }) : c.toast('Editor grafiti: segera'); } },
    { x: () => st.ball.x, z: () => st.ball.z, lim: 1.5, t: 'PRESS E · TENDANG BOLA', go: () => { const pl = c.getPl(), b = st.ball; b.vx = Math.sin(pl.ry) * 10; b.vz = Math.cos(pl.ry) * 10; b.vy = 3.5; c.beep && c.beep('step'); } },
    { x: F.pen - 1, z: F.gz, lim: 1.4, t: 'PRESS E · PENALTI', go: () => startPen() },
    { zn: 'house', x: HX + 1.2, z: 3.0, lim: 1.4, t: 'PRESS E · KELUAR', go: () => goZone('out', hcx, hz1 + 1.4, 0) },
    { zn: 'house', x: HX + 6.5, z: RZ[0] + 1.6, lim: 2.2, t: 'PRESS E · TEMPEL STIKER', go: () => c.openSticker ? c.openSticker({ wall: sWall }) : c.toast('Editor stiker: segera') },
    { zn: 'house', x: HX + 10.4, z: RZ[0] + 1.6, lim: 1.4, t: 'PRESS E · COBA KAOS', go: () => { const PM = c.getPM(), pl = c.getPl(); pl.x = HX + 10.4; pl.z = -2.3; pl.ry = Math.PI; pl.moving = false; PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; if (c.tryOn) c.tryOn.open(); else c.toast('Coba kaos belum siap'); } }];
  const pv = (v) => typeof v === 'function' ? v() : v;
  const near = () => { const pl = c.getPl(); let b = null, bd = 1e9; SPOTS.forEach(s => { if ((s.zn || 'out') !== st.zone) return; let d;
    if (s.box) { const [a, b2, cc, dd] = s.box; if (pl.x < a || pl.x > cc || pl.z < b2 || pl.z > dd) return; d = 5; } else { d = Math.hypot(pv(s.x) - pl.x, pv(s.z) - pl.z); if (d >= s.lim) return; }
    if (d < bd) { b = s; bd = d; } }); return b; };
  // ---------- mode penalti ----------
  function startPen() {
    mkHud(); const PM = c.getPM(); pen.active = true; pen.state = 'aim'; pen.aim = 0; pen.power = 0; pen.drag = null; pen.dive = 0; st.ball.x = F.pen; st.ball.z = F.gz; st.ball.y = .18; st.ball.vx = st.ball.vz = st.ball.vy = 0;
    PM.g.visible = false; mark.visible = true; mark.position.set(F.x1 - .55, 1.1, F.gz); if (hud) hud.style.display = 'block'; c.setPrompt(null); penHud();
  }
  function endPen() { if (!pen.active) return; pen.active = false; mark.visible = false; if (hud) hud.style.display = 'none'; const PM = c.getPM(), pl = c.getPl(); PM.g.visible = true; pl.x = F.pen - 2; pl.z = F.gz; pl.ry = Math.PI / 2; PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; st.camPos = null; const cm = c.getCam && c.getCam(); if (cm) cm.yaw = Math.PI / 2; }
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
  ext.wall = wall; ext.near = near; ext.state = st; ext.pen = pen; ext.solids = solids; ext.keeperSide = pickKeeperSide;
  ext.enter = function () { ext.active = true; fadeIn(); setZone('out', 0, 5.4, Math.PI); st.ball.x = 26; st.ball.z = -3; st.ball.vx = st.ball.vz = 0; ext.resize(); };
  ext.leave = function () { ext.active = false; if (pen.active) endPen(); if (wall) wall.stop(); if (sWall) sWall.stop(); c.setPrompt(null); fadeIn(); const PM = c.getPM(); PM.g.visible = true; };
  ext.update = function (dt, inp) {
    const pl = c.getPl(), PM = c.getPM(), cm = c.getCam ? c.getCam() : { yaw: 0, pitch: 0 }, k = inp.keys || {};
    if (pen.active) { penUpdate(dt); ballM.position.set(st.ball.x, st.ball.y, st.ball.z); return; }
    if (inp.paused) { pl.moving = false; return; }
    if (k.arrowleft) cm.yaw -= dt * 2; if (k.arrowright) cm.yaw += dt * 2;
    const ix = (k.d ? 1 : 0) - (k.a ? 1 : 0) + (inp.jx || 0), iz = (k.w || k.arrowup ? 1 : 0) - (k.s || k.arrowdown ? 1 : 0) - (inp.jy || 0);
    const fx = Math.sin(cm.yaw), fz = -Math.cos(cm.yaw), rx = Math.cos(cm.yaw), rz = Math.sin(cm.yaw);
    let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix; const m = Math.hypot(dx, dz); if (m > 1) { dx /= m; dz /= m; }
    pl.moving = m > .15;
    if (pl.moving) { pl.x += dx * 3.6 * dt; pl.z += dz * 3.6 * dt; let da = Math.atan2(dx, dz) - pl.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); pl.ry += da * Math.min(1, dt * 12);
      const w0 = pl.walk; pl.walk += dt * 8; if (c.beep && Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) c.beep('step'); }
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
  ext.interact = () => { if (pen.active) return; const s = near(); if (s) s.go(); };
  ext.render = function (dt = .016) {
    const PM = c.getPM(), pl = c.getPl(), cm = c.getCam ? c.getCam() : { yaw: 0, pitch: 0 }, fpv = c.isFP ? c.isFP() : false;
    if (c.tryOn && c.tryOn.active) { PM.g.visible = true; c.tryOn.update(); c.renderer.clear(); c.renderer.render(scene, cam); return; }
    if (pen.active) { cam.position.set(st.ball.x - 3.2, 1.15, st.ball.z); cam.lookAt(F.x1, 1.1, F.gz); c.renderer.clear(); c.renderer.render(scene, cam); return; }
    PM.g.visible = !fpv; if (c.animHuman) c.animHuman(PM, pl.walk, pl.moving);
    const lim = fpv ? 1.25 : .8, lo = fpv ? -1.25 : -.4; cm.pitch = clamp(cm.pitch, lo, lim);
    const p = cm.pitch, cp = Math.cos(p), sp = Math.sin(p), sy = Math.sin(cm.yaw), cy = Math.cos(cm.yaw), dir = [sy * cp, sp, -cy * cp], rgt = [cy, 0, sy], px = pl.x, pz = pl.z;
    if (fpv) { cam.position.set(px + sy * .08, 1.62, pz - cy * .08); cam.lookAt(cam.position.x + dir[0], 1.62 + dir[1], cam.position.z + dir[2]); st.camPos = null; }
    else {
      const home = st.zone === 'house', inside = (x, y, z) => y > .3 && y < (home ? 3.4 : 30) && (!home || (x > HX + .3 && x < HX + 11.7 && z > -4.7 && z < 3.8)) && (home || z > -33 && z < 12);
      let d = 3.4, cx = 0, cyy = 0, cz = 0; for (; d > .5; d -= .1) { cx = px - dir[0] * d + rgt[0] * .38; cyy = 1.5 - dir[1] * d; cz = pz - dir[2] * d + rgt[2] * .38; if (inside(cx, cyy, cz)) break; }
      if (!st.camPos) st.camPos = { x: cx, y: cyy, z: cz }; else { const a = 1 - Math.exp(-dt * 14); st.camPos.x += (cx - st.camPos.x) * a; st.camPos.y += (cyy - st.camPos.y) * a; st.camPos.z += (cz - st.camPos.z) * a; }
      cam.position.set(st.camPos.x, st.camPos.y, st.camPos.z); cam.lookAt(px + rgt[0] * .38, 1.5, pz + rgt[2] * .38);
    }
    c.renderer.clear(); c.renderer.render(scene, cam);
  };
  ext.resize = function () { cam.aspect = c.cv.clientWidth / Math.max(1, c.cv.clientHeight); cam.fov = clamp(2 * Math.atan(Math.tan(75 * Math.PI / 360) / cam.aspect) * 180 / Math.PI, 62, 95); cam.updateProjectionMatrix(); };
  ext.decorateStore = () => {};
  ext.setZone = setZone; ext.endPen = endPen;
  return ext;
}
