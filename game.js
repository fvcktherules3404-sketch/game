import { S, initShop, bindUI, openCatalog, openProduct, openCart, openCheckout, openReceipt, hasReceipt, closePanel, panelOpen, cartCount, showRaw, getBannerText, rp, MAIN_ORIGIN, logout, esc } from './shop.js?v=20261232';
import { initPhone } from './phone.js?v=20261232';
import { createPhoneCam } from './cam.js?v=2';
let pcam = null;
import { bindPay } from './pay.js?v=20261051';
import { createWall, wallAuth } from './wall.js?v=7';
import { createProfile } from './profile.js?v=3';
import { createTryOn } from './tryon.js?v=52';
import { createExt, eyeTurn, eyeDist } from './outdoor.js?v=92';
import * as TATA from './outdoor.js?v=92';
import { openPainter } from './painter.js?v=1';
import { openSticker } from './sticker.js?v=5';
import { createMP } from './mp.js?v=22';
import { createMusic } from './music.js?v=5';
import { createDJ } from './dj.js?v=3';
import { createMotion, MOVES, isHP, savedMove, saveMove, GAINS, savedGain, saveGain } from './motion.js?v=5';
import { createChat } from './chat.js?v=3';
const $ = s => document.querySelector(s);
const cv = $('#game');
let paused = true, started = false, muted = localStorage.getItem('fvckgame.mute') === '1', t = 0;
let rPause = false;                                   // true = jangan menggambar 3D (browser HP / popup bayar Midtrans sedang aktif)
let phone = { isOpen: () => false, close() { }, toggle() { } };   // diganti initPhone() setelah keys/joystick siap
/* ---------- audio (WebAudio, tanpa file) ---------- */
let ac = null;
function beep(type) {
  if (muted) return; try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const seq = { step: [[90, .03, 'square', .02]], add: [[520, .08], [780, .1]], ding: [[880, .12], [1320, .25]], door: [[160, .12, 'sawtooth'], [110, .2, 'sawtooth']], kick: [[200, .06, 'square'], [140, .08, 'square']] }[type] || [];
  let at = ac.currentTime; seq.forEach(([f, d, w = 'sine', v = .06]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = w; o.frequency.value = f; g.gain.setValueAtTime(v, at); g.gain.exponentialRampToValueAtTime(.0001, at + d); o.connect(g).connect(ac.destination); o.start(at); o.stop(at + d); at += d * .9; });
}
const setMute = m => { muted = m; localStorage.setItem('fvckgame.mute', m ? '1' : '0'); $('#bMute').classList.toggle('muted', m); music && music.apply(); };
let music = null;                                    // musik YouTube (music.js), dibuat setelah setMute siap

const setCartN = n => { const e = $('#cartN'); e.textContent = n > 99 ? '99+' : n; e.hidden = !n; $('#bCart').setAttribute('aria-label', 'Tas belanja, ' + (n || 0) + ' barang'); };

/* ---------- toast & dialog ---------- */
let tt; function toast(m, tb) {      // tb = [tulisan, aksi]: pesan putih dengan tombol
  const e = $('#toast'); e.textContent = m; e.classList.toggle('terang', !!tb);
  if (tb) { const b = document.createElement('button'); b.textContent = tb[0]; b.onclick = () => { e.hidden = true; tb[1](); }; e.append(b); }
  e.hidden = false; clearTimeout(tt); tt = setTimeout(() => e.hidden = true, tb ? 3500 : 2600); }
function say(title, text, act) {
  closeSay(); const d = document.createElement('div'); d.className = 'dlg'; d.id = 'say';
  d.innerHTML = `<b>${title}</b><p style="margin:8px 0 0"></p>${act ? '<div style="display:flex;gap:8px;margin-top:10px"></div>' : ''}`; d.querySelector('p').textContent = text;
  if (act) { act.forEach(([label, fn]) => { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { closeSay(); fn && fn(); }; d.lastChild.appendChild(b); }); }
  else d.onclick = closeSay;
  $('#hud').appendChild(d); d.style.pointerEvents = 'auto';
}
const closeSay = () => { const d = $('#say'); if (d) d.remove(); };

/* ================= RENDERER Three.js (CDN, versi dipin) ================= */
const keys = {}; let jx = 0, jy = 0;
const trk = (k, d, o) => { try { window.ftrEvent && window.ftrEvent(k, d, o); } catch (e) { } };   // pelacak aktivitas (ftr-track.js), aman kalau belum termuat
/* v20261270: PROFIL kiri atas (ganti ☰): masuk/daftar/Google, riwayat beli, status pembeli (studio grafiti), ganti kaos. URL firebase.js = sama dgn shop.js */
const prof = createProfile({ fbUrl: MAIN_ORIGIN + '/firebase.js?v=20261228', toast: m => toast(m), trk: (k, d) => trk(k, d), onTryOn: () => { closePanel(); openTryOn(); } });
wallAuth.get = () => prof.token();
prof.onAuth(() => prof.paintBtn($('#bMenu')));
let ext = null, tryOn = null, autoW = null, doorM = null;                         // zona outdoor + coba kaos (outdoor.js, tryon.js)
let THREE = null;
for (const u of ['https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js', 'https://unpkg.com/three@0.160.0/build/three.module.min.js']) {
  try { THREE = await import(u); break; } catch (e) { console.warn('three gagal dimuat dari', u, e); }
}
/* GRAFIS BARU (percobaan, bisa dicabut: KEMBALIKAN-GRAFIS.md) */
let GRF = null, GM = null; try { GM = await import('./grafis.js?v=2'); if (THREE && GM.grafisBaru()) GRF = GM.createGrafis(THREE); } catch (e) { console.warn('grafis baru gagal, memakai tampilan lama', e); GRF = null; }
const MOBILE = matchMedia('(pointer:coarse)').matches, DPR = Math.min(devicePixelRatio || 1, 3);
let renderer = null, scene = null, camera = null, keyLight = null, rackG = null, Q = MOBILE ? 1 : 2, prC = 1;
const lightsQ = [];                                  // [lampu, minimal kualitas]
// Resolusi: default = resolusi ASLI layar (piksel fisik), dibatasi anggaran piksel per kualitas; turun otomatis (resS) hanya kalau FPS rendah.
// (Sebelumnya dibatasi pixel-ratio 1.75 → di HP DPR 2.6+ gambar hanya ~67% resolusi asli = burik; mode 'situs desktop' DPR~1.1 jadi tajam.)
let resS = 1;
const PXB = [1.4e6, 3.4e6, 5.5e6];
const prFor = q => { const a = Math.max(1, innerWidth * innerHeight); return Math.max(.7, Math.min(DPR, Math.sqrt(PXB[q] / a)) * resS); };
const showErr = e => { console.error(e); const l = document.querySelector('#loadState span'); if (l) l.textContent = '3D error: ' + ((e && e.message) || e); };
if (THREE) {
  try {
    prC = prFor(Q);
    renderer = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: DPR < 2.5, powerPreference: 'high-performance' });
    renderer.setClearColor(0x000000, 1);              // alpha hanya untuk lubang video layar DJ (djscreen.js); selain itu kanvas tetap pekat
    renderer.toneMapping = THREE.NoToneMapping; renderer.debug.checkShaderErrors = /shaderdebug/.test(location.search);   // tanpa cek log shader: kompilasi tidak memaksa GPU menunggu (masuk outdoor lebih mulus)
    renderer.shadowMap.enabled = Q > 0; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.autoClear = false;
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(70, 1, .05, 90); scene.add(camera);
    rackG = new THREE.Group(); scene.add(rackG);
    cv.addEventListener('webglcontextlost', e => e.preventDefault());
  } catch (e) { console.error('WebGL tidak tersedia', e); renderer = null; }
}

/* ---------- helper ---------- */
let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const ctex = (w, h, fn, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1; return t; };
const rep = (t, u, v) => { const c = t.clone(); c.repeat.set(u, v); c.needsUpdate = true; return c; };
// Lambert untuk permukaan kasar (jauh lebih murah dari PBR); Standard hanya untuk logam/kaca
const M = o => { if ((o.metalness || 0) > 0 || (o.roughness ?? 1) < .7) return new THREE.MeshStandardMaterial(o); const { roughness, metalness, ...r } = o; return new THREE.MeshLambertMaterial(r); };
const tm = (t, w, h, tile, o = {}) => { const m = rep(t, w / tile, h / tile); return M({ map: m, bumpMap: o.bump ? m : null, bumpScale: o.bump || 1, roughness: o.r ?? .9, metalness: o.m ?? 0, color: o.c ?? 0xffffff }); };
const STAT = [];
const bx = (w, h, d, mat, x, y, z, o = {}) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); if (o.ry) m.rotation.y = o.ry; m.castShadow = !!o.cs; m.receiveShadow = o.rs !== false; (o.p || scene).add(m); if (!o.p) STAT.push(m); return m; };
const cyl = (r1, r2, h, mat, x, y, z, o = {}) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, o.seg || 10), mat); m.position.set(x, y, z); if (o.rx) m.rotation.x = o.rx; if (o.rz) m.rotation.z = o.rz; m.castShadow = !!o.cs; (o.p || scene).add(m); if (!o.p) STAT.push(m); return m; };
const pln = (w, h, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); m.position.set(x, y, z); m.rotation.y = ry; scene.add(m); return m; };
const fabricCache = {};
const fabric = hex => fabricCache[hex] || (fabricCache[hex] = M({ color: hex, roughness: .93, side: THREE.DoubleSide }));

function mergeG(list) {
  const pos = [], nor = [], uv = [], idx = []; let off = 0;
  list.forEach(g => {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i)); uv.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) idx.push(i + off);
    off += p.count;
  });
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); m.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); m.setIndex(idx);
  return m;
}
// gabungkan kotak/silinder statis yang bermaterial sama jadi satu draw call
function bakeStatic() {
  const groups = new Map();
  STAT.forEach(m => { const k = m.material.uuid + (m.castShadow ? 'c' : '-') + (m.receiveShadow ? 'r' : '-'); let g = groups.get(k); if (!g) groups.set(k, g = { mat: m.material, cs: m.castShadow, rs: m.receiveShadow, list: [] }); g.list.push(m); });
  groups.forEach(g => {
    if (g.list.length < 2) return;
    const geos = g.list.map(m => { m.updateMatrixWorld(true); const c = m.geometry.clone(); c.applyMatrix4(m.matrixWorld); return c; });
    const mm = new THREE.Mesh(mergeG(geos), g.mat); mm.castShadow = g.cs; mm.receiveShadow = g.rs; scene.add(mm);
    g.list.forEach(m => { m.removeFromParent(); m.geometry.dispose(); }); geos.forEach(c => c.dispose());
  });
  STAT.length = 0;
}

const RINGS = [[-.72, .255, .075], [-.55, .25, .078], [-.4, .245, .08], [-.25, .25, .085], [-.14, .255, .082], [-.095, .235, .07], [-.06, .17, .062], [-.035, .105, .055], [-.02, .085, .05]];
function shirtParts() {
  const NS = 22, pos = [], idx = [];
  RINGS.forEach(([y, a, b], i) => {
    for (let j = 0; j < NS; j++) {
      const th = j / NS * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const fold = 1 + .022 * Math.sin(3 * th + y * 18) + .014 * Math.sin(5 * th - y * 31 + 1.3) + (i === 0 ? .012 * Math.sin(7 * th) : 0);
      let yy = y; if (i >= 7 && s > 0) yy -= (i === 8 ? .04 : .02) * s; if (i === 0) yy += .012 * Math.sin(4 * th + 1);
      pos.push(a * c * fold, yy, b * s * fold);
    }
  });
  for (let i = 0; i < RINGS.length - 1; i++) for (let j = 0; j < NS; j++) {
    const a = i * NS + j, b = i * NS + (j + 1) % NS, c = (i + 1) * NS + (j + 1) % NS, d = (i + 1) * NS + j;
    idx.push(a, d, b, b, d, c);
  }
  const torso = new THREE.BufferGeometry(); torso.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); torso.setIndex(idx); torso.computeVertexNormals();
  const collar = new THREE.TorusGeometry(.07, .009, 6, 18); collar.rotateX(Math.PI / 2); collar.scale(1.2, 1, .72); collar.translate(0, -.03, 0);
  const sleeves = [1, -1].map(s => {
    const g = new THREE.CylinderGeometry(.074, .09, .23, 14, 3, true), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + .03 * Math.sin(3 * Math.atan2(z, x) + y * 25); p.setXYZ(i, x * k, y, z * k); }
    const m = new THREE.Matrix4().makeTranslation(s * .3016, -.153, 0).multiply(new THREE.Matrix4().makeRotationZ(-s * 115 * Math.PI / 180)).multiply(new THREE.Matrix4().makeScale(1, 1, .8));
    g.applyMatrix4(m); return g;
  });
  return { torso, collar, sleeves };
}
function hangerGeo() {
  const N = new THREE.Vector3(0, 0, 0), A = new THREE.Vector3(-.21, -.1, 0), B = new THREE.Vector3(.21, -.1, 0);
  const path = new THREE.CurvePath(); path.add(new THREE.LineCurve3(A, N)); path.add(new THREE.LineCurve3(N, B)); path.add(new THREE.LineCurve3(B, A));
  const tube = new THREE.TubeGeometry(path, 30, .007, 5, false);
  const stem = new THREE.CylinderGeometry(.007, .007, .17, 5); stem.translate(0, .085, 0);
  const ring = new THREE.TorusGeometry(.03, .007, 5, 14); ring.rotateY(Math.PI / 2); ring.translate(0, .2, 0);
  return mergeG([tube, stem, ring]);
}
const CN = [[/hitam|black/i, '#141414'], [/putih|white/i, '#e9e9e6'], [/abu|grey|gray|ash|charcoal/i, '#7d7d80'], [/biru|blue|navy/i, '#2c4a7a'], [/merah|red|maroon/i, '#8a1d1d'], [/hijau|green|olive/i, '#3c5a3a'], [/coklat|cokelat|brown/i, '#4a1f20'], [/krem|cream|beige|sand/i, '#b9a98b'], [/kuning|yellow/i, '#d6c43a']];
const colorOf = p => { const s = (p.colors && p.colors[0]) || ''; for (const [re, c] of CN) if (re.test(s)) return c; return ['#141414', '#e9e9e6', '#7d7d80'][(p.name || '').length % 3]; };

/* ---------- hanger + kaos: SATU geometri bersama; tekstur (desain asli produk) per hanger, hanya untuk yang dekat ---------- */
// kanvas tekstur 256x512: atas 256x256 = desain kaos asli (foto produk tanpa latar), kiri-bawah 192x192 = tag, kotak kecil = warna kain polos
const SC = 1.3, TW = 256, TH = 512, TAGW = 192;
let hGroups = [], hl = null, hSig = '', HGEO = null, photoBusy = 0, lastHot = null;
let outKit = { pg: null, hangers: [], rails: [] }, outR = null;     // rak POP-UP STORE (outdoor): hanger + kaos + rel yang SAMA dengan indoor, hanya induk (grup) & posisinya berbeda
const PH = {}, plainM = {};                           // PH[url] = { cut, bx, by, bw, bh } | null (gagal)
const FAB_UV = [224 / TW, 1 - 288 / TH];
const PRINT_W = .28, PRINT_TOP = -.15, PRINT_MAXH = .40, AR = {};   // desain cetak baku: lebar 28 cm, tepi atas 13 cm di bawah tepi atas kerah (1 satuan = 1 m); AR[url] = Image artwork
const frontUV = (x, y) => { const s = Math.max(.004, Math.min(.996, (x + .44) / .88)), tt = Math.max(.004, Math.min(.996, (y + .74) / .74)); return [s, 1 - (1 - tt) * .5]; };
function buildHGeo() {
  const P = [], N = [], U = [], C = [], I = []; let off = 0;
  const addIndexed = (g, col, uvf) => {
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(col[0], col[1], col[2]); const t = uvf(p.getX(i), p.getY(i), u ? u.getX(i) : 0, u ? u.getY(i) : 0); U.push(t[0], t[1]); }
    if (g.index) for (let i = 0; i < g.index.count; i++) I.push(g.index.getX(i) + off); else for (let i = 0; i < p.count; i++) I.push(i + off);
    off += p.count;
  };
  const addTris = g => {                              // pecah jadi segitiga lepas: separuh depan (z>0) memakai desain, belakang kain polos
    const p = g.attributes.position, n = g.attributes.normal, ix = g.index, cnt = ix ? ix.count : p.count;
    for (let t = 0; t < cnt; t += 3) {
      const v = [0, 1, 2].map(k => ix ? ix.getX(t + k) : t + k), front = (p.getZ(v[0]) + p.getZ(v[1]) + p.getZ(v[2])) / 3 > 1e-4;
      v.forEach(i => { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(1, 1, 1); const uv = front ? frontUV(p.getX(i), p.getY(i)) : FAB_UV; U.push(uv[0], uv[1]); I.push(off++); });
    }
  };
  addIndexed(hangerGeo(), [.012, .012, .012], () => FAB_UV);
  const sp = shirtParts(); addTris(sp.torso); sp.sleeves.forEach(addTris); addIndexed(sp.collar, [1, 1, 1], () => FAB_UV);
  const tag = new THREE.PlaneGeometry(.15, .15); tag.rotateX(-.05); tag.translate(0, -.6, .105);
  addIndexed(tag, [1, 1, 1], (x, y, pu, pv) => [(2 + pu * (TAGW - 4)) / TW, 1 - (256 + 2 + (1 - pv) * (TAGW - 4)) / TH]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  hl = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(.92, .86, .24)), new THREE.LineBasicMaterial({ color: 0xf3efe6 })); hl.position.set(0, -.56, 0); hl.visible = false;
  return g;
}
function plainMat(hex) {
  return plainM[hex] || (plainM[hex] = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 4; const x = c.getContext('2d'); x.fillStyle = hex; x.fillRect(0, 0, 4, 4);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide, toneMapped: !GRF });
  })());
}
function drawTag(c, p) {
  const W = TAGW; c.fillStyle = '#fffdf3'; c.fillRect(0, 0, W, W); c.fillStyle = '#111'; c.fillRect(0, 0, W, 30);
  c.fillStyle = '#ffca1f'; c.font = 'bold 19px monospace'; c.textAlign = 'center'; c.fillText(String(p.status || p.badge || '').toUpperCase().slice(0, 14), W / 2, 22);
  c.fillStyle = '#111'; c.font = 'bold 27px Arial Narrow, Arial, sans-serif';
  const words = String(p.name || '').toUpperCase().split(/\s+/); const lines = []; let cur = '';
  words.forEach(wd => { if (c.measureText((cur + ' ' + wd).trim()).width > W - 16 && cur) { lines.push(cur); cur = wd; } else cur = (cur + ' ' + wd).trim(); }); if (cur) lines.push(cur);
  lines.slice(0, 3).forEach((l, i) => c.fillText(l, W / 2, 66 + i * 30));
  c.font = 'bold 25px monospace'; c.fillText(rp(p.priceN), W / 2, W - 14);
}
function drawArtwork(c, im) {                          // PNG transparan desain cetak -> dada tengah, rasio asli dipertahankan
  const ar = im.naturalHeight / im.naturalWidth; let w = PRINT_W, h = w * ar; if (h > PRINT_MAXH) { h = PRINT_MAXH; w = h / ar; }
  c.drawImage(im, (.44 - w / 2) / .88 * TW, (1 - (PRINT_TOP + .74) / .74) * 256, w / .88 * TW, h / .74 * 256);
}
function drawFull(o) {
  const c = o.cv.getContext('2d'), p = o.h.p; c.setTransform(o.k, 0, 0, o.k, 0, 0); c.fillStyle = o.hex; c.fillRect(0, 0, TW, TH);
  if (p.design) { const im = AR[p.design]; if (im) drawArtwork(c, im); }                                        // gambar desain dari admin (pas & seragam)
  else { const ph = PH[p.thumb]; if (ph) c.drawImage(ph.cut, ph.bx, ph.by, ph.bw, ph.bh, 0, 0, TW, TW); }       // cadangan: foto produk tanpa latar
  c.save(); c.translate(0, 256); drawTag(c, p); c.restore(); o.full.map.needsUpdate = true;
}
function makeFull(o) {
  o.k = o.h.p.design ? 2 : 1; o.cv = document.createElement('canvas'); o.cv.width = TW * o.k; o.cv.height = TH * o.k;   // desain cetak: kanvas 2x agar tajam
  const t = new THREE.CanvasTexture(o.cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  o.full = new THREE.MeshLambertMaterial({ map: t, vertexColors: true, side: THREE.DoubleSide, toneMapped: !GRF }); o.m.material = o.full; drawFull(o);
}
function dropFull(o) { o.m.material = plainMat(o.hex); o.full.map.dispose(); o.full.dispose(); o.full = null; o.cv = null; }
// buang latar foto produk (flood-fill dari tepi) lalu ambil kotak batas kaos
function makeCut(im) {
  const w = im.naturalWidth, h = im.naturalHeight, whole = { cut: im, bx: 0, by: 0, bw: w, bh: h };
  try {
    const cv3 = document.createElement('canvas'); cv3.width = w; cv3.height = h; const c = cv3.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0);
    const d = c.getImageData(0, 0, w, h), px = d.data, N = w * h; let r = 0, g = 0, b = 0, n = 0;
    const edge = (x, y) => { const i = (y * w + x) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; };
    for (let x = 0; x < w; x++) { edge(x, 0); edge(x, h - 1); } for (let y = 1; y < h - 1; y++) { edge(0, y); edge(w - 1, y); }
    r /= n; g /= n; b /= n;
    const bg = new Uint8Array(N), st = [], isBg = i => { const k = i * 4; return Math.abs(px[k] - r) + Math.abs(px[k + 1] - g) + Math.abs(px[k + 2] - b) < 92; };
    const push = i => { if (!bg[i] && isBg(i)) { bg[i] = 1; st.push(i); } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (st.length) { const i = st.pop(), x = i % w, y = (i / w) | 0; if (x > 0) push(i - 1); if (x < w - 1) push(i + 1); if (y > 0) push(i - w); if (y < h - 1) push(i + w); }
    let x0 = w, y0 = h, x1 = 0, y1 = 0, fg = 0;
    for (let i = 0; i < N; i++) { if (bg[i]) px[i * 4 + 3] = 0; else { fg++; const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    if (fg < N * .12 || x1 - x0 < w * .25 || y1 - y0 < h * .25) return whole;      // deteksi gagal → pakai foto utuh
    c.putImageData(d, 0, 0); return { cut: cv3, bx: x0, by: y0, bw: x1 - x0 + 1, bh: y1 - y0 + 1 };
  } catch (e) { return whole; }                      // CORS / canvas tainted → foto utuh
}
function loadPhoto(o) {
  const p = o.h.p, d = p.design, u = d || p.thumb; if (!u || o.ph) return; o.ph = 1;
  const cache = d ? AR : PH;
  if (cache[u] !== undefined) { if (cache[u]) drawFull(o); return; }
  if (photoBusy >= 2) { o.ph = 0; return; }
  photoBusy++; cache[u] = null; const im = new Image(); im.crossOrigin = 'anonymous';
  im.onload = () => { photoBusy--; cache[u] = d ? im : makeCut(im); hGroups.forEach(q => { if ((q.h.p.design || q.h.p.thumb) === u && q.full) drawFull(q); }); };
  im.onerror = () => { photoBusy--; };
  im.src = u.includes('/upload/') ? u.replace('/upload/', d ? '/upload/w_700,c_limit/' : '/upload/w_256,c_limit,q_auto/') : u;
}
function photoTick() {                                // hanya ~12 hanger terdekat yang punya tekstur desain (hemat memori)
  const list = hGroups.map(o => ({ o, d: Math.hypot(pl.x - o.h.x, pl.z - o.h.z) })).sort((a, b) => a.d - b.d); let made = 0;
  list.forEach(({ o, d }, k) => {
    if (k < 12 && d < 8) { if (!o.full && made < 2) { makeFull(o); made++; o.ph = 0; } if (o.full && !o.ph) loadPhoto(o); }
    else if (o.full && (k > 16 || d > 10)) { dropFull(o); o.ph = 0; }
  });
}

const setOutRack = (pg, hs, rs) => { outKit = { pg, hangers: hs, rails: rs }; try { syncHangers(); } catch (e) { showErr(e); } };
function syncHangers() {
  if (!renderer) return;
  const allH = hangers.concat(outKit.hangers), allR = rails.concat(outKit.rails);
  const sig = allH.map(h => h.p.id + '|' + h.p.name + '|' + ((h.p.colors || [])[0] || '') + '|' + h.p.priceN + '|' + h.p.thumb + '|' + h.p.design + '|' + h.x + ',' + h.z + ',' + h.ry).join(';') + '#' + allR.length;
  if (sig === hSig) return; hSig = sig;
  if (!HGEO) HGEO = buildHGeo();
  hGroups.forEach(o => { if (o.g.parent) o.g.parent.remove(o.g); if (o.full) dropFull(o); }); hGroups = [];
  if (outR) { outR.traverse(o => { if (o.geometry) o.geometry.dispose(); }); outR.clear(); if (outR.parent) outR.parent.remove(outR); outR = null; }
  if (outKit.pg) { outR = new THREE.Group(); outKit.pg.add(outR); }
  if (hl.parent) hl.parent.remove(hl);
  rackG.traverse(o => { if (o.geometry) o.geometry.dispose(); }); rackG.clear();
  const metal = M({ color: 0x151515, metalness: .8, roughness: .35 });
  allR.forEach(r => {
    const RP = r.out ? outR : rackG, horiz = r.sx > r.sz, L = Math.max(r.sx, r.sz);
    cyl(.02, .02, L, metal, r.cx, 1.98, r.cz, horiz ? { rz: Math.PI / 2, p: RP } : { rx: Math.PI / 2, p: RP });
    r.ends.forEach(([x, z]) => { cyl(.026, .026, 2, metal, x, 1, z, { p: RP, cs: true }); bx(horiz ? .05 : .7, .03, horiz ? .7 : .05, metal, x, .015, z, { p: RP, cs: true }); });
  });
  allH.forEach((h, i) => {
    const hex = colorOf(h.p), g = new THREE.Group(); g.position.set(h.x, 1.98, h.z); g.rotation.y = h.ry; g.scale.setScalar(SC);
    const m = new THREE.Mesh(HGEO, plainMat(hex)); m.position.y = -.2; m.castShadow = Q > 1; g.add(m); (h.out ? outKit.pg : scene).add(g);
    hGroups.push({ g, m, h, i, hex, ph: 0, full: null, cv: null, k: 1 });
  });
  lastHot = null;
}

/* ---------- manusia sederhana (pemain & kasir) ---------- */
function makeHuman(o) {
  const g = new THREE.Group(), sk = M({ color: o.skin || 0xd9b08c, roughness: .7 }), top = M({ color: o.top, roughness: .9 }), pan = M({ color: o.pants, roughness: .85 }), sh = M({ color: o.shoes, roughness: .8 });
  const add = (geo, mat, x, y, z, p = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
  add(new THREE.CapsuleGeometry(.17, .36, 4, 10), top, 0, 1.22, 0).scale.set(1.15, 1, .72);
  add(new THREE.CapsuleGeometry(.15, .1, 4, 10), pan, 0, .93, 0).scale.set(1.15, 1, .75);
  add(new THREE.SphereGeometry(.115, 14, 12), sk, 0, 1.72, 0).scale.y = 1.12;
  if (o.mask) { add(new THREE.SphereGeometry(.122, 14, 12), M({ color: 0x0b0b0b, roughness: 1 }), 0, 1.72, 0).scale.y = 1.12; add(new THREE.BoxGeometry(.15, .035, .02), sk, 0, 1.735, .115); }
  else { const ey = M({ color: 0x111111 }); add(new THREE.SphereGeometry(.012, 6, 6), ey, -.04, 1.73, .108); add(new THREE.SphereGeometry(.012, 6, 6), ey, .04, 1.73, .108); }
  if (o.cap) { const cm = M({ color: o.cap, roughness: .8 }); add(new THREE.SphereGeometry(.125, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), cm, 0, 1.745, 0); add(new THREE.BoxGeometry(.2, .018, .14), cm, 0, 1.745, .13); }
  const leg = s => { const p = new THREE.Group(); p.position.set(.085 * s, .92, 0); g.add(p); add(new THREE.CapsuleGeometry(.082, .6, 4, 8), pan, 0, -.4, 0, p); add(new THREE.BoxGeometry(.14, .09, .27), sh, 0, -.87, .05, p); return p; };
  const arm = s => { const p = new THREE.Group(); p.position.set(.25 * s, 1.47, 0); g.add(p); add(new THREE.CapsuleGeometry(.062, .2, 4, 8), top, 0, -.14, 0, p); add(new THREE.CapsuleGeometry(.052, .2, 4, 8), sk, 0, -.4, 0, p); add(new THREE.SphereGeometry(.055, 8, 8), sk, 0, -.55, 0, p); return p; };
  return { g, L: leg(-1), R: leg(1), aL: arm(-1), aR: arm(1) };
}
function animHuman(h, w, moving) {
  if (h.glb) {                                                   // karakter GLB: klip Walk dipindai mengikuti fase langkah (w), Idle berjalan sendiri
    const now = performance.now() / 1000, dt = Math.min(.1, h._t ? now - h._t : 0); h._t = now;
    h.blend += ((moving ? 1 : 0) - h.blend) * Math.min(1, dt * 9); if (!moving && h.blend < .002) h.blend = 0;
    h.walk.time = (((w / (Math.PI * 2)) % 1) + 1) % 1 * h.walkD; h.idle.time = now % h.idleD;
    h.walk.setEffectiveWeight(h.blend); h.idle.setEffectiveWeight(1 - h.blend); h.mixer.update(0);
    if (h.uaL && h.uaR) for (const [b, q] of [[h.uaL, h.qL], [h.uaR, h.qR]]) { if (!b.userData.adj || !b.quaternion.equals(b.userData.adj)) { b.quaternion.premultiply(q); b.userData.adj = b.quaternion.clone(); } }   // mixer hanya menulis tulang saat nilainya berubah -> cek dulu agar rotasi tidak menumpuk tiap frame
    h.g.updateMatrixWorld(true);                                 // jangkar kaos (coba kaos / cetakan desain) mengikuti tulang dada
    h.proxy.matrix.copy(h.g.matrixWorld).invert().multiply(h.chest.matrixWorld).multiply(h.off); h.proxy.updateMatrixWorld(true);
    return;
  }
  const s = moving ? Math.sin(w) * .7 : 0;
  h.L.rotation.x = s; h.R.rotation.x = -s; h.aL.rotation.x = -s * .8; h.aR.rotation.x = s * .8;
  h.g.position.y = moving ? Math.abs(Math.sin(w)) * .03 : 0;
}

/* ---------- KARAKTER GLB (assets/player.glb): rangka tulang + klip "Walk" & "Idle"; kaos bisa diganti lewat tryon.js ---------- */
/* Syarat tryon.js: PM.g.children[0] = jangkar kaos yang bahan-nya SAMA dengan bahan kaos (warna kaos = material.color), anak-anaknya (cetakan desain) ikut tulang dada. */
const PLAYER_GLB = { url: 'assets/player.glb', v: 2, timeout: 15000 };
/* v2: player.glb dioptimasi (4,6 MB -> 0,96 MB): segitiga 66 rb -> 39 rb, verteks terkuantisasi + kompresi meshopt, tekstur WebP
   (normal & roughness 512 px). Satu loader + dekoder meshopt dipakai bersama pemain & pemain lain (multiplayer). */
let glbLoader = null;
const loadGLB = async () => {
  if (!glbLoader) glbLoader = (async () => {
    const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/loaders/GLTFLoader.js'), import('https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/libs/meshopt_decoder.module.js')]);
    const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return l;
  })();
  return (await glbLoader).loadAsync(PLAYER_GLB.url + '?v=' + PLAYER_GLB.v);
};
function wrapGLB(gltf) {
  const root = gltf.scene, g = new THREE.Group(), tee = root.getObjectByName('Tee'), chest = root.getObjectByName('Chest');
  if (!tee || !chest) throw new Error('player.glb: simpul "Tee"/"Chest" tidak ada');
  const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 1;
  root.traverse(o => { if (!o.isMesh) return; o.castShadow = Q > 0; o.frustumCulled = false; const m = o.material; m.metalness = Math.min(m.metalness, .35); ['map', 'normalMap', 'metalnessMap'].forEach(k => { if (m[k]) m[k].anisotropy = aniso; }); });
  const proxy = new THREE.Mesh(new THREE.BufferGeometry(), tee.material); proxy.frustumCulled = false; proxy.matrixAutoUpdate = false;
  proxy.userData.chestR = .1625; proxy.userData.printTopY = .16;          // jari-jari dasar silinder cetakan (x skala di bawah) + tinggi tepi atas cetakan dari pusat jangkar (y = 1,22)
  g.add(proxy); g.add(root); root.updateMatrixWorld(true);
  const off = chest.matrixWorld.clone().invert().multiply(new THREE.Matrix4().compose(new THREE.Vector3(0, 1.22, -.0055), new THREE.Quaternion().setFromEuler(new THREE.Euler(-.024, 0, 0)), new THREE.Vector3(1.114, 1, .775)));
  const walkC = THREE.AnimationClip.findByName(gltf.animations, 'Walk'), idleC = THREE.AnimationClip.findByName(gltf.animations, 'Idle');
  const mixer = new THREE.AnimationMixer(root), walk = mixer.clipAction(walkC), idle = mixer.clipAction(idleC); walk.play(); idle.play();
  const uaL = root.getObjectByName('LeftUpperArm'), uaR = root.getObjectByName('RightUpperArm'), ZA = new THREE.Vector3(0, 0, 1), ARM_IN = 0;   // sudut rapat lengan ke badan (derajat x PI/180); 0 = pose asli model, celah ketiak dibiarkan terbuka
  const qL = new THREE.Quaternion().setFromAxisAngle(ZA, -ARM_IN), qR = new THREE.Quaternion().setFromAxisAngle(ZA, ARM_IN);
  const E = () => new THREE.Group();
  return { g, L: E(), R: E(), aL: E(), aR: E(), glb: true, root, proxy, chest, off, mixer, walk, idle, uaL, uaR, qL, qR, walkD: walkC.duration, idleD: idleC.duration, blend: 0, _t: 0 };
}
async function loadPlayerGLB() {
  const old = PM, show = () => { if (old && old.g) old.g.children.forEach(c => { c.visible = true; }); };
  const t = setTimeout(show, PLAYER_GLB.timeout);                                // kalau lambat/gagal: tampilkan tubuh balok bawaan
  try {
    const H = wrapGLB(await loadGLB()); clearTimeout(t);
    if (PM !== old) return;                                                      // sudah diganti pihak lain
    H.g.position.copy(old.g.position); H.g.rotation.y = old.g.rotation.y; H.g.visible = old.g.visible;
    const par = old.g.parent || scene; par.remove(old.g); par.add(H.g); PM = H;
  } catch (e) { clearTimeout(t); console.warn('assets/player.glb gagal dimuat, pakai tubuh balok bawaan', e); show(); }
}

/* ---------- dunia 3D: toko, fasad kaca, jalan, properti ---------- */
let mirrorG = null, MIRI = 1, accG = null, accSig = '';
const MIR = [[-6, -5.96, 0, -6, -4.7], [-7.96, 4.7, Math.PI / 2, -6.8, 4.9], [7.96, 1.9, -Math.PI / 2, 6.9, 1.9]];   // x, z, rotasi, titik interaksi x, z
function placeMirror(i) { const m = MIR[i]; mirrorG.position.set(m[0], 1.3, m[1]); mirrorG.rotation.y = m[2]; const s = SPOTS.find(q => q.id === 'mirror'); if (s) { s.x = m[3]; s.z = m[4]; } try { localStorage.setItem('fvckgame.mir2', String(i)); } catch { } }
function moveMirror() { MIRI = (MIRI + 1) % MIR.length; placeMirror(MIRI); toast('CERMIN DIPINDAH'); beep('step'); }
let PM = null, CM = null, ballM = null, blob = null, FPH = null, FPI = null, HS = null, scrTex = null, scrCv = null, lastCart = -1;
function buildWorld() {
  const T = {};
  T.brick = ctex(1024, 1024, (c, w) => { c.fillStyle = '#6d5d54'; c.fillRect(0, 0, w, w); for (let r = 0; r < 16; r++) { const off = (r % 2) * 128; for (let x = -256; x < w + 256; x += 256) { c.fillStyle = `hsl(${10 + rnd() * 8},${34 + rnd() * 14}%,${40 + rnd() * 14}%)`; c.fillRect(x + off + 6, r * 64 + 5, 244, 54); } } for (let i = 0; i < 4000; i++) { c.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,230,210'},${rnd() * .08})`; c.fillRect(rnd() * w, rnd() * w, 2 + rnd() * 8, 1 + rnd() * 3); } });
  T.floor = ctex(512, 512, (c, w) => { c.fillStyle = '#26262a'; c.fillRect(0, 0, w, w); const q = [['#52525a', 5, 5], ['#46464d', 261, 5], ['#46464d', 5, 261], ['#52525a', 261, 261]]; q.forEach(([col, x, y]) => { const g = c.createLinearGradient(x, y, x + 246, y + 246); g.addColorStop(0, col); g.addColorStop(1, '#3c3c42'); c.fillStyle = g; c.fillRect(x, y, 246, 246); }); for (let i = 0; i < 700; i++) { c.fillStyle = `rgba(255,255,255,${rnd() * .035})`; c.fillRect(rnd() * w, rnd() * w, 3, 2); } });
  T.wall = ctex(512, 512, (c, w) => { c.fillStyle = '#e2ded6'; c.fillRect(0, 0, w, w); c.fillStyle = 'rgba(0,0,0,.08)'; for (let y = 0; y < w; y += 128) { c.fillRect(0, y, w, 2); for (let x = (y / 128 % 2) * 128; x < w; x += 256) c.fillRect(x, y, 2, 128); } for (let i = 0; i < 1800; i++) { c.fillStyle = `rgba(0,0,0,${rnd() * .035})`; c.fillRect(rnd() * w, rnd() * w, 2, 2); } });
  T.pave = ctex(512, 512, (c, w) => { c.fillStyle = '#9a9da1'; c.fillRect(0, 0, w, w); for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,255,255'},${rnd() * .07})`; c.fillRect(rnd() * w, rnd() * w, 2, 2); } c.fillStyle = '#62656a'; c.fillRect(0, 0, w, 4); c.fillRect(0, 0, 4, w); c.fillRect(0, 254, w, 3); c.fillRect(254, 0, 3, w); });
  T.asph = ctex(256, 256, (c, w) => { c.fillStyle = '#4a4b4f'; c.fillRect(0, 0, w, w); for (let i = 0; i < 2500; i++) { c.fillStyle = `rgba(255,255,255,${rnd() * .09})`; c.fillRect(rnd() * w, rnd() * w, 1.5, 1.5); } });
  T.wood = ctex(256, 256, (c, w) => { c.fillStyle = '#4a3626'; c.fillRect(0, 0, w, w); for (let i = 0; i < 160; i++) { c.fillStyle = `rgba(${rnd() < .5 ? '0,0,0' : '255,200,150'},${rnd() * .08})`; c.fillRect(0, rnd() * w, w, 1 + rnd() * 2); } });
  T.card = ctex(128, 128, (c, w) => { c.fillStyle = '#a98a62'; c.fillRect(0, 0, w, w); for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(0,0,0,${rnd() * .07})`; c.fillRect(rnd() * w, rnd() * w, 3, 1); } c.fillStyle = 'rgba(220,200,160,.85)'; c.fillRect(0, 56, w, 14); });
  const lab = (w, h, f, bg = '#0a0a0a') => ctex(w, h, (c, ww, hh) => { c.fillStyle = bg; c.fillRect(0, 0, ww, hh); c.strokeStyle = bg === '#0a0a0a' ? '#f2f2f2' : '#0a0a0a'; c.lineWidth = 6; c.strokeRect(6, 6, ww - 12, hh - 12); c.fillStyle = bg === '#0a0a0a' ? '#f2f2f2' : '#0a0a0a'; c.textAlign = 'center'; f(c, ww, hh); });
  const glow = t => M({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: .55, roughness: .6 });
  let logoImg = null, grafiti = null;
  const drawFV = (c, w, h) => { c.fillStyle = '#0a0a0a'; c.fillRect(0, 0, w, h); c.strokeStyle = '#f2f2f2'; c.lineWidth = 6; c.strokeRect(6, 6, w - 12, h - 12); c.fillStyle = '#f2f2f2'; c.textAlign = 'center'; c.font = '900 96px Impact, "Arial Black", sans-serif';
    if (logoImg) { c.fillStyle = '#fffdf3'; c.beginPath(); c.arc(112, h / 2, 64, 0, 7); c.fill(); const lh = 112, lw = lh * logoImg.width / logoImg.height; c.drawImage(logoImg, 112 - lw / 2, h / 2 - lh / 2, lw, lh); c.fillStyle = '#f2f2f2'; }
    if (grafiti) c.drawImage(grafiti, w / 2 - 167, 16, 472, 160); else c.fillText('GLORIAM', w / 2, h / 2 + 33); };
  const sFV = ctex(1024, 192, drawFV);
  { const im = new Image(); im.onload = () => { logoImg = im; drawFV(sFV.image.getContext('2d'), 1024, 192); sFV.needsUpdate = true; }; im.src = 'assets/logo.png'; const gr = new Image(); gr.onload = () => { grafiti = gr; drawFV(sFV.image.getContext('2d'), 1024, 192); sFV.needsUpdate = true; }; gr.src = 'assets/mural.png'; }
  const sBorn = lab(512, 112, (c, w, h) => { c.font = '900 72px Impact, sans-serif'; c.fillText('WITH PRIDE', w / 2, h / 2 + 26, 460); });
  const sCult = lab(512, 112, (c, w, h) => { c.font = '900 72px Impact, sans-serif'; c.fillText('MAKE STAND', w / 2, h / 2 + 26, 460); });
  const sDrop = lab(256, 170, (c, w, h) => { c.font = '900 44px Impact, sans-serif'; c.fillText('NEW DROP', w / 2, 70); c.font = '18px monospace'; c.fillText('PRE ORDER · READY', w / 2, 104); c.fillText('SCAN · TAP · BELI', w / 2, 130); });
  const pos1 = lab(256, 360, (c, w, h) => { c.font = '900 80px Impact, sans-serif'; c.fillText('STAND', w / 2, 120); c.fillText('WITH', w / 2, 200); c.fillText('PRIDE', w / 2, 280); }, '#f3efe6');
  const pos2 = lab(256, 360, (c, w, h) => { c.font = '900 120px Impact, sans-serif'; c.fillText('26', w / 2, 200); c.font = '20px monospace'; c.fillText('STREET · SOCCER · SOCIAL', w / 2, 300); }, '#e9e9e6');
  const sBall = ctex(128, 64, (c, w, h) => { c.fillStyle = '#f2f2f2'; c.fillRect(0, 0, w, h); c.fillStyle = '#111'; for (let i = 0; i < 6; i++) { c.beginPath(); c.arc(10 + i * 22, 14 + (i % 2) * 30, 9, 0, 7); c.fill(); } });
  const mirT = ctex(128, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#6b7a8e'); g.addColorStop(.5, '#2b3442'); g.addColorStop(1, '#4a586b'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.09)'; c.beginPath(); c.moveTo(0, 20); c.lineTo(50, 0); c.lineTo(110, 0); c.lineTo(0, 120); c.fill(); });
  const skyT = ctex(4, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#5fb0ee'); g.addColorStop(.6, '#a9d8f7'); g.addColorStop(1, '#e8f6ff'); c.fillStyle = g; c.fillRect(0, 0, w, h); });

  /* langit + kabut + lampu (ruangan terang & hangat) */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(70, 16, 12), new THREE.MeshBasicMaterial({ map: skyT, side: THREE.BackSide, fog: false, depthWrite: false })); scene.add(sky);
  scene.background = new THREE.Color(0xbfe4fb); scene.fog = new THREE.Fog(0xcfe8f7, 24, 75);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xc9c2b4, 1.9));
  keyLight = new THREE.DirectionalLight(0xfff4e6, 1.3); keyLight.position.set(3, 12, 2); scene.add(keyLight, keyLight.target);
  keyLight.castShadow = Q > 0; keyLight.shadow.mapSize.set(Q > 1 ? 2048 : 1024, Q > 1 ? 2048 : 1024);
  const sc = keyLight.shadow.camera; sc.left = -9.5; sc.right = 9.5; sc.top = 7.5; sc.bottom = -7.5; sc.near = 4; sc.far = 24; keyLight.shadow.bias = -.0005; keyLight.shadow.normalBias = .03; sc.updateProjectionMatrix();
  [[-1.5, 0, 1, 24], [5, 3.2, 0, 22], [-4.5, -2, 2, 20], [4.5, -2, 2, 20]].forEach(([x, z, mq, it]) => { const l = new THREE.PointLight(0xfff1e0, it, 13, 2); l.position.set(x, 3.0, z); l.visible = Q >= mq; scene.add(l); lightsQ.push([l, mq]); });

  /* lantai, plafon, dinding */
  const metal = M({ color: 0x151515, metalness: .8, roughness: .35 }), black = M({ color: 0x0c0c0c, roughness: .7 }), white = M({ color: 0xe9e9e6, roughness: .45 });
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), tm(T.floor, 16, 12, 2, { r: .9 })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; scene.add(fl);
  const ce = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), M({ color: 0xefede8, roughness: 1 })); ce.rotation.x = Math.PI / 2; ce.position.y = 3.4; scene.add(ce);
  [-4, 0, 4].forEach(z => bx(16, .3, .22, M({ color: 0xb9b6ae, roughness: .9 }), 0, 3.25, z));
  [-5, -1.7, 1.7, 5].forEach(x => [-3, 1.5, 4.5].forEach(z => bx(.07, .04, 1.5, new THREE.MeshBasicMaterial({ color: 0xfff6e8 }), x, 3.3, z, { rs: false })));
  bx(16.4, 3.6, .2, tm(T.wall, 16.4, 3.6, 2), 0, 1.8, -6.1);
  bx(.2, 3.6, 12.4, tm(T.brick, 12.4, 3.6, 1.6, { bump: 2, r: .95 }), -8.1, 1.8, 0);
  bx(.2, 3.6, 12.4, tm(T.wall, 12.4, 3.6, 2), 8.1, 1.8, 0);
  { const ao = ctex(4, 64, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }, false);
    const am = new THREE.MeshBasicMaterial({ map: ao, transparent: true, depthWrite: false, fog: false });
    [[0, -5.65, 16, 0], [-7.65, 0, 12, Math.PI / 2], [7.65, 0, 12, -Math.PI / 2]].forEach(([x, z, w, ry]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, .7), am); m.rotation.set(-Math.PI / 2, 0, ry); m.rotation.order = 'YXZ'; m.position.set(x, .01, z); scene.add(m); }); }
  /* fasad depan: etalase kaca + pintu */
  const brickM = (w, h) => tm(T.brick, w, h, 1.6, { bump: 2, r: .95 }), glass = M({ color: 0x9fb8d8, transparent: true, opacity: .14, roughness: .05, depthWrite: false });
  [[-8.2, -1.2], [1.2, 8.2]].forEach(([a, b]) => {
    const w = b - a, cx = (a + b) / 2;
    bx(w, .7, .2, brickM(w, .7), cx, .35, 6.1); bx(w, 1.9, .2, brickM(w, 1.9), cx, 3.65, 6.1);
    pln(w, 2, glass, cx, 1.7, 6.1);
    for (let i = 0; i <= 3; i++) bx(.08, 2, .12, metal, a + i * w / 3, 1.7, 6.1);
    bx(w, .06, .12, metal, cx, .7, 6.1); bx(w, .06, .12, metal, cx, 2.7, 6.1); bx(w, .05, .1, metal, cx, 1.7, 6.1);
  });
  bx(2.4, 1.9, .2, brickM(2.4, 1.9), 0, 3.65, 6.1); bx(.1, 2.7, .14, metal, -1.2, 1.35, 6.1); bx(.1, 2.7, .14, metal, 1.2, 1.35, 6.1); bx(2.4, .08, .14, metal, 0, 2.7, 6.1);
  pln(1.1, 2.6, glass, -.57, 1.35, 6.1); pln(1.1, 2.6, glass, .57, 1.35, 6.1); bx(.05, 2.6, .1, metal, 0, 1.35, 6.1);
  [-.12, .12].forEach(x => cyl(.014, .014, .7, metal, x, 1.05, 6.02));
  bx(2, .01, .14, new THREE.MeshBasicMaterial({ color: 0xf3efe6 }), 0, .006, 5.55, { rs: false });
  /* jalan di luar (terlihat lewat kaca) */
  const sw = new THREE.Mesh(new THREE.PlaneGeometry(60, 3), tm(T.pave, 60, 3, 2, { r: .85 })); sw.rotation.x = -Math.PI / 2; sw.position.set(0, 0, 7.6); sw.receiveShadow = true; scene.add(sw);
  const rd = new THREE.Mesh(new THREE.PlaneGeometry(60, 9), tm(T.asph, 60, 9, 2, { r: .95 })); rd.rotation.x = -Math.PI / 2; rd.position.set(0, -.1, 13.6); scene.add(rd);
  bx(60, .14, .2, M({ color: 0x777b80, roughness: .9 }), 0, -.02, 9.15);
  for (let x = -26; x <= 26; x += 4) bx(2.2, .01, .14, new THREE.MeshBasicMaterial({ color: 0xdedede }), x, -.088, 13.6, { rs: false });
  bx(60, 9, 1, brickM(60, 9), 0, 4.5, 19.2);
  const litM = new THREE.MeshBasicMaterial({ color: 0xa9c8e0 }), darkM = new THREE.MeshBasicMaterial({ color: 0x5d7893 });
  for (let i = 0; i < 12; i++) for (let r = 0; r < 2; r++) pln(1.4, 1.6, (i * 7 + r * 3) % 4 === 0 ? darkM : litM, -22 + i * 4, 2.4 + r * 3.4, 18.65, Math.PI);
  [-5.5, 5.5].forEach(x => { cyl(.05, .06, 4.2, metal, x, 2.1, 8.7); bx(.5, .08, .12, metal, x, 4.2, 8.7); bx(.4, .05, .1, new THREE.MeshBasicMaterial({ color: 0xffe2b0 }), x, 4.12, 8.7, { rs: false }); });

  /* papan & tanda */
  [[sBorn, 4, .9, 7.92, 2.7, -1.5, -Math.PI / 2], [sCult, 4, .9, -7.92, 2.7, -1.5, Math.PI / 2], [sDrop, 1.8, 1.2, 5, 1.8, -5.95, 0]].forEach(([t, w, h, x, y, z, ry]) => {
    const side = !!ry; bx(side ? .08 : w, h + .1, side ? w : .08, black, side ? x + Math.sign(x) * .04 : x, y, side ? z : z - .03);
    pln(w, h, glow(t), side ? x - Math.sign(x) * .012 : x, y, side ? z : z + .02, ry);
  });
  pln(3.6, .675, glow(sFV), 0, 3.05, 5.985, Math.PI);          // logo + nama di atas pintu (terlihat dari dalam)
  { const im = new Image(); im.onload = () => {                // mural graffiti "GLORIAM" di dinding belakang
      const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.needsUpdate = true;
      const mw = 5, mh = mw * im.height / im.width, m = new THREE.Mesh(new THREE.PlaneGeometry(mw, mh), M({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.position.set(0, 2.15, -5.99); scene.add(m); }; im.src = 'assets/mural.png'; }
  const posM = t => M({ map: t, roughness: .85 }); pln(.8, 1.15, posM(pos1), 6.9, 1.9, -5.95, 0); pln(.8, 1.15, posM(pos2), -7.9, 1.7, 3.2, Math.PI / 2);
  mirrorG = new THREE.Group(); scene.add(mirrorG); bx(1.4, 2.4, .08, black, 0, 0, 0, { p: mirrorG });
  { const gm = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.2), new THREE.MeshBasicMaterial({ map: mirT })); gm.position.z = .045; mirrorG.add(gm); }
  try { const raw = localStorage.getItem('fvckgame.mir2'); if (raw !== null && +raw >= 0 && +raw < MIR.length) MIRI = +raw; } catch { }

  /* meja tengah + kaos terlipat */
  const woodM = tm(T.wood, 2.6, 1.3, 1.2, { r: .6 });
  bx(2.6, .08, 1.3, woodM, 0, .8, 0, { cs: true }); [[-1.2, -.55], [1.2, -.55], [-1.2, .55], [1.2, .55]].forEach(([x, z]) => bx(.06, .76, .06, metal, x, .38, z, { cs: true }));
  for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) bx(.42, .05, .5, fabric(['#e9e9e6', '#141414', '#7d7d80'][(i + j) % 3]), -1 + i * .5, .865 + j * .052, (i % 2 ? .2 : -.2), { ry: (rnd() - .5) * .15, cs: true });
  /* bangku, kardus */
  bx(1.9, .06, .42, woodM, -4.6, .46, 4.7, { cs: true }); [-.8, .8].forEach(x => bx(.06, .43, .36, metal, -4.6 + x, .215, 4.7, { cs: true }));
  const cardM = M({ map: T.card, roughness: .95 });
  [[7.05, .25, 3.1, .8, .5, .8, 0], [7.05, .7, 3.1, .7, .4, .7, .2], [7.05, 1.05, 3.1, .5, .3, .5, -.1], [-7.35, .25, 3.8, .8, .5, .8, .1], [-7.3, .7, 3.85, .6, .4, .6, .35]].forEach(([x, y, z, w, h, d, ry]) => bx(w, h, d, cardM, x, y, z, { ry, cs: true }));
  /* meja AKSESORIS: dinding kiri, di samping kaca depan (antara papan MAKE STAND dan poster 26) */
  { const sAks = lab(512, 112, (c, w, h) => { c.font = '900 56px Impact, sans-serif'; c.fillText('AKSESORIS', w / 2, h / 2 + 20); });
    const AX = -7.68, AZ = 1.85, AL = 1.3, AD = .6, AH = .8;
    bx(AD, .07, AL, woodM, AX, AH, AZ, { cs: true });                                               // papan meja
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => bx(.05, AH - .04, .05, metal, AX + a * (AD / 2 - .05), (AH - .04) / 2, AZ + b * (AL / 2 - .05), { cs: true }));
    bx(AD - .1, .03, AL - .1, metal, AX, .22, AZ, { cs: true });                                   // rak bawah
    bx(.08, .5, AL + .02, black, AX - AD / 2 + .01, AH + .29, AZ);                                  // papan belakang kecil di atas meja
    const w = 1.4, h = w * 112 / 512, sx = -7.92, sy = 2.3;                                         // papan nama di dinding, tepat di atas meja
    bx(.08, h + .1, w, black, sx + .04 * Math.sign(sx), sy, AZ);
    pln(w, h, glow(sAks), sx - Math.sign(sx) * .012, sy, AZ, Math.PI / 2); }
  accG = new THREE.Group(); scene.add(accG);                                                        // isi meja (foto aksesoris), diisi syncAcc()
  /* kasir */
  bx(3.2, 1.05, .9, black, 5, .525, 3.5, { cs: true }); bx(3.3, .06, 1, white, 5, 1.08, 3.5, { cs: true }); bx(3, .14, .02, new THREE.MeshBasicMaterial({ color: 0xf3efe6 }), 5, .5, 3.96, { rs: false });
  scrCv = document.createElement('canvas'); scrCv.width = 256; scrCv.height = 160; scrTex = new THREE.CanvasTexture(scrCv); scrTex.colorSpace = THREE.SRGBColorSpace;
  bx(.56, .36, .04, black, 4.2, 1.42, 3.45); bx(.06, .2, .06, black, 4.2, 1.2, 3.45); pln(.5, .3, new THREE.MeshBasicMaterial({ map: scrTex }), 4.2, 1.42, 3.472, 0);
  bx(.4, .015, .14, black, 4.2, 1.12, 3.2); bx(.22, .12, .2, black, 5.3, 1.17, 3.7); bx(.02, .02, .02, new THREE.MeshBasicMaterial({ color: 0xf3efe6 }), 5.3, 1.24, 3.8, { rs: false });
  bx(.06, 2.6, .3, metal, 3.4, 1.3, 2.2); bx(.06, 2.6, .3, metal, 6.6, 1.3, 2.2); bx(3.2, 2.6, .04, black, 5, 1.3, 2.06);
  [.5, 1.1, 1.7, 2.3].forEach((y, si) => { bx(3.2, .04, .3, metal, 5, y, 2.2); for (let k = 0; k < 6; k++) bx(.4, .3, .25, fabric(['#141414', '#e9e9e6', '#7d7d80', '#2c4a7a'][(k + si) % 4]), 3.75 + k * .48, y + .17, 2.2, { ry: (rnd() - .5) * .1 }); });
  /* bola */
  ballM = new THREE.Mesh(new THREE.SphereGeometry(.28, 18, 14), M({ map: sBall, roughness: .6 })); ballM.castShadow = true; scene.add(ballM);
  /* karakter */
  PM = makeHuman({ top: 0xe8e8e8, pants: 0x5d7fa6, shoes: 0x2f3fb5, mask: true }); scene.add(PM.g);
  PM.g.children.forEach(c => { c.visible = false; }); loadPlayerGLB();          // tubuh balok disembunyikan sampai karakter GLB siap (atau gagal -> ditampilkan lagi)
  CM = makeHuman({ top: 0x0a0a0a, pants: 0x1a1a1a, shoes: 0x111111, cap: 0x0a0a0a }); CM.g.position.set(5, 0, 2.75); scene.add(CM.g);
  blob = new THREE.Mesh(new THREE.CircleGeometry(.4, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: .35, depthWrite: false })); blob.rotation.x = -Math.PI / 2; scene.add(blob);
  /* tangan first-person (menempel kamera) */
  /* tangan first-person: dirender di scene terpisah setelah depth buffer dibersihkan (tidak menembus dinding, tanpa artefak tumpang-tindih) */
  if (GRF) try { GM.pasangGame(THREE, GRF, { renderer, store: scene, key: keyLight, points: lightsQ.map(a => a[0]), floor: fl, metals: [metal, white, woodM], mobile: MOBILE, q: () => Q, pos: () => pl, tata: TATA }); } catch (e) { console.warn('grafis baru', e); }
  HS = new THREE.Scene(); HS.add(new THREE.HemisphereLight(0xffffff, 0x9a8f80, 1.7)); { const dl = new THREE.DirectionalLight(0xffffff, 1.1); dl.position.set(.2, 1.5, .3); HS.add(dl); }
  FPH = new THREE.Group(); HS.add(FPH); FPI = new THREE.Group(); FPH.add(FPI);
  const hm = c => new THREE.MeshLambertMaterial({ color: c });
  [-1, 1].forEach(s => {
    const a = new THREE.Group(); a.position.set(.2 * s, -.34, -.2); a.rotation.set(-1.22, 0, -.1 * s); FPI.add(a);
    const part = (geo, mat, y, sx = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.y = y; m.scale.set(sx, 1, sz); a.add(m); return m; };
    part(new THREE.CapsuleGeometry(.062, .18, 4, 8), hm(0xcbc8da), .08); part(new THREE.CapsuleGeometry(.05, .14, 4, 8), hm(0xe2b89e), .28);
    part(new THREE.SphereGeometry(.058, 10, 8), hm(0xe2b89e), .42, 1, .8).scale.y = 1.15;
    const th = part(new THREE.CapsuleGeometry(.016, .04, 3, 6), hm(0xe2b89e), .4); th.position.x = -.05 * s; th.rotation.z = .6 * s;
  });
  FPH.visible = false;
  placeMirror(MIRI); bakeStatic();
}
function drawScreen() {
  const n = cartCount(), c = scrCv.getContext('2d'); c.fillStyle = '#050505'; c.fillRect(0, 0, 256, 160);
  c.fillStyle = '#f3efe6'; c.font = '900 26px Impact, sans-serif'; c.textAlign = 'center'; c.fillText('GLORIAM', 128, 46);
  c.fillStyle = '#f2f2f2'; c.font = '16px monospace'; c.fillText(n ? n + ' ITEM DI TAS' : 'TAS KOSONG', 128, 86); c.fillText('[E] CHECKOUT', 128, 118); scrTex.needsUpdate = true;
}

/* ---------- dunia: hanger, rak, kasir ---------- */
const RW = 7.5, RZN = -5.6, RZP = 5.6;
let hangers = [], rails = [], solids = [];
const SP = .8, ROW = 1.9;   // jarak antar hanger & antar baris (kaos diperbesar 1.3x)
const GROUPS = [{ k: 'ready', x: -7.15, z: -4.5, dx: 0, dz: 1, ry: Math.PI / 2, ix: 1, iz: 0, max: 8 }, { k: 'sold', x: 7.15, z: -4.5, dx: 0, dz: 1, ry: -Math.PI / 2, ix: -1, iz: 0, max: 8 }, { k: 'pre', x: -3.4, z: -3.6, dx: 1, dz: 0, ry: 0, ix: 0, iz: 1, max: 10, rg: 1.4 }];
const STATIC_SOLIDS = [[-1.3, -.65, 1.3, .65], [3.4, 2, 6.6, 3.95], [6.6, 2.2, 7.5, 3.95], [-5.6, 4.45, -3.6, 4.95], [-7.75, 3.35, -6.85, 4.25], [-8, 1.2, -7.38, 2.5]];   // yang terakhir: meja AKSESORIS (dinding kiri, di samping kaca)
function rebuild() {
  hangers = []; rails = []; solids = STATIC_SOLIDS.slice();
  GROUPS.forEach(g => {
    const list = S.products.filter(p => p.badge === g.k).slice(0, g.max * 2);
    for (let row = 0; row < 2; row++) {
      const part = list.slice(row * g.max, (row + 1) * g.max); if (!part.length) continue;
      const rg = g.rg || ROW, ox = g.x + g.ix * row * rg, oz = g.z + g.iz * row * rg, span = (part.length - 1) * SP, len = span + .95;
      part.forEach((p, i) => hangers.push({ p, x: ox + g.dx * i * SP, z: oz + g.dz * i * SP, ry: g.ry, ph: i * 1.7 }));
      const cx = ox + g.dx * span / 2, cz = oz + g.dz * span / 2;
      rails.push({ cx, cz, sx: g.dx ? len : .05, sz: g.dz ? len : .05, ends: [[cx - g.dx * len / 2, cz - g.dz * len / 2], [cx + g.dx * len / 2, cz + g.dz * len / 2]] });
      const hx = g.dx ? len / 2 : .42, hz = g.dz ? len / 2 : .42; solids.push([cx - hx, cz - hz, cx + hx, cz + hz]);
    }
  });
  try { syncHangers(); } catch (e) { showErr(e); }
}
S.listeners.add(rebuild); rebuild();
/* ---------- meja AKSESORIS: foto thumbnail tiap aksesoris dipajang berdiri (maks. 8; yang sold out paling belakang & gelap) ---------- */
const accImg = {}; let accShared = null;
function accPhoto(url, mat, w = 320, cb) {              // foto dimuat sekali per URL (Cloudinary w_<w>), dipakai ulang antar-rebuild
  if (!url) return; const u = url.includes('/upload/') ? url.replace('/upload/', `/upload/w_${w},c_limit,q_auto/`) : url;
  let e = accImg[u];
  if (!e) {
    e = accImg[u] = { tex: null, mats: [], cbs: [] };
    const ld = new THREE.TextureLoader(); ld.setCrossOrigin('anonymous');
    ld.load(u, t => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; e.tex = t; e.mats.forEach(m => { m.map = t; m.color.set(m.userData.tint); m.needsUpdate = true; }); e.cbs.forEach(f => f(t)); e.mats = []; e.cbs = []; }, undefined, () => { });
  }
  if (e.tex) { mat.map = e.tex; mat.color.set(mat.userData.tint); mat.needsUpdate = true; if (cb) cb(e.tex); } else { e.mats.push(mat); if (cb) e.cbs.push(cb); }
}
function syncAcc() {
  if (!renderer || !accG) return;
  const urut = l => l.filter(p => p.badge !== 'sold').concat(l.filter(p => p.badge === 'sold'));   // sold out paling belakang
  const list = urut(S.acc.filter(p => !p.big)).slice(0, 8);      // kecil: berdiri di atas meja, berbingkai
  const wall = urut(S.acc.filter(p => p.big)).slice(0, 4);       // besar: menempel di tembok di atas meja (seperti syal), tanpa bingkai
  const sig = list.map(p => p.id + '|' + (p.design || p.thumb) + '|' + p.badge).join(';') + '#' + wall.map(p => p.id + '|' + (p.design || p.thumb) + '|' + p.badge).join(';'); if (sig === accSig) return; accSig = sig;
  if (!accShared) accShared = { plane: new THREE.PlaneGeometry(1, 1), box: new THREE.BoxGeometry(1, 1, 1), dark: M({ color: 0x151515, roughness: .8 }) };
  accG.traverse(o => { if (o.isMesh && o.material !== accShared.dark) o.material.dispose(); }); accG.clear();
  const AX = -7.68, AZ = 1.85, TOP = .835, RISER = .09;
  const riser = new THREE.Mesh(accShared.box, accShared.dark); riser.scale.set(.24, RISER, 1.28); riser.position.set(AX - .16, TOP + RISER / 2, AZ); riser.receiveShadow = true; accG.add(riser);
  const rows = [list.slice(0, 4), list.slice(4, 8)];
  rows.forEach((row, ri) => row.forEach((p, j) => {
    const sz = ri === 0 ? .3 : .22, x = ri === 0 ? AX - .16 : AX + .1, y = ri === 0 ? TOP + RISER : TOP, z = AZ + (j - (row.length - 1) / 2) * (ri === 0 ? .32 : .3);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = Math.PI / 2;
    const t = new THREE.Group(); t.rotation.x = -.16; t.position.y = .015; g.add(t);                // bersandar ke belakang (ke arah dinding)
    const fr = new THREE.Mesh(accShared.box, accShared.dark); fr.scale.set(sz + .03, sz + .03, .014); fr.position.y = sz / 2; fr.castShadow = true; t.add(fr);
    const ph = new THREE.MeshLambertMaterial({ color: 0xcfc8b8, toneMapped: !GRF }); ph.userData.tint = p.badge === 'sold' ? 0x7a7a7a : 0xffffff;
    const pm = new THREE.Mesh(accShared.plane, ph); pm.scale.set(sz, sz, 1); pm.position.set(0, sz / 2, .009); t.add(pm); accPhoto(p.design || p.thumb, ph);
    accG.add(g);
  }));
  /* BESAR: menempel di tembok kiri tepat di atas meja (di bawah papan nama), tanpa bingkai. PNG transparan -> hanya gambarnya yang terlihat.
     Rasio asli dipertahankan, muat di kotak slot (maks. 0,95 m tinggi); diatur kiri->kanan (z mengecil), terpusat di atas meja. */
  const WX = -7.9, WY = 1.62, WH = .95, SPAN = 1.8, slot = Math.min(.72, SPAN / Math.max(1, wall.length));
  wall.forEach((p, j) => {
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, alphaTest: .03, toneMapped: !GRF }); m.userData.tint = p.badge === 'sold' ? 0x7a7a7a : 0xffffff;
    const mesh = new THREE.Mesh(accShared.plane, m); mesh.visible = false;                         // tersembunyi sampai foto selesai dimuat (rasio belum diketahui)
    mesh.rotation.y = Math.PI / 2; mesh.position.set(WX, WY, AZ + ((wall.length - 1) / 2 - j) * slot); mesh.receiveShadow = true; accG.add(mesh);
    accPhoto(p.design || p.thumb, m, 768, t => {
      const iw = (t.image && (t.image.naturalWidth || t.image.width)) || 1, ih = (t.image && (t.image.naturalHeight || t.image.height)) || 1;
      const k = Math.min((slot * .94) / iw, WH / ih); mesh.scale.set(iw * k, ih * k, 1); mesh.visible = true;
    });
  });
}
S.listeners.add(syncAcc);
const SPOTS = [
  { id: 'table', x: 0, z: 0, lim: 2.0, t: 'PRESS E · LIHAT SEMUA PRODUK', go: () => openCatalog('all') },
  { id: 'kasir', x: 5, z: 4.5, lim: 2.0, t: 'PRESS E · KASIR', go: cashier },
  { id: 'board', x: 5.0, z: -4.9, lim: 1.8, t: 'PRESS E · PAPAN DROP', go: board },
  { id: 'door', x: 0, z: 5.1, lim: 1.5, t: 'PRESS E · KELUAR KE KOTA', go: door },
  { id: 'aksesoris', x: -6.7, z: 1.85, lim: 1.5, t: 'PRESS E · MEJA AKSESORIS', go: () => openCatalog('acc') },
  { id: 'ball', x: 0, z: 0, lim: 1.3, t: 'PRESS E · TENDANG BOLA', go: () => (trk('bola', 'tendang di toko'), kick)() },
  { id: 'mirror', x: -6, z: -4.7, lim: 1.4, t: 'PRESS E · CERMIN', go: () => (trk('cermin', 'toko'), say)('CERMIN', 'Outfit check. Rules? Dilanggar.', [['COBA KAOS', openTryOn], ['PINDAH CERMIN', moveMirror], ['TUTUP']]) },
  { id: 'outdoor', x: 6.9, z: 4.7, lim: 1.35, t: 'PRESS E · KE OUTDOOR', go: () => { if (!ext) return toast('Outdoor belum siap'); startDoorWalk(); } }
];
function cashier() {
  beep('ding');
  if (!cartCount()) return say('KASIR', 'Tas kamu masih kosong, bro. Pilih kaos dari hanger dulu — atau tekan KATALOG di atas.', [['BUKA KATALOG', () => openCatalog('all')], hasReceipt() ? ['STRUK TERAKHIR', () => openReceipt()] : ['TUTUP']]);
  say('KASIR', `Oke, ${cartCount()} item. Siapin alamat ya, bayarnya lewat Midtrans (QRIS / e-wallet / VA bank).`, [['CHECKOUT', openCheckout], ['LIHAT TAS', openCart]]);
}
let bannerTxt = null;
async function board() {
  trk('papan_drop', '');
  say('PAPAN DROP', 'Memuat info…'); const b = bannerTxt || (bannerTxt = await getBannerText());
  say('PAPAN DROP', b && (b.topText || b.bottomText) ? [b.topText, b.bottomText].filter(Boolean).join(' · ') : 'Belum ada pengumuman. Pantau terus — next drop segera.');
}
const CITY_URL = 'https://city.gloriam.id/', EMBED = /[?&]embed=1/.test(location.search);
/* keluar toko = kembali ke kota: tertanam (iframe) -> beri tahu kota untuk menutup lapisan toko; berdiri sendiri -> buka kota */
function exitToCity() { if (EMBED && window.parent !== window) window.parent.postMessage({ ftr: 'exit' }, '*'); else location.href = CITY_URL; }
function door() { say('PINTU', 'Keluar dari toko dan kembali ke kota?', [['YA, KELUAR', () => { beep('door'); exitToCity(); }], ['TETAP DI SINI']]); }
const ball = { x: -3, z: 3.5, vx: 0, vz: 0 };
function kick() { beep('kick'); const dx = ball.x - pl.x, dz = ball.z - pl.z, l = Math.hypot(dx, dz) || 1; ball.vx = dx / l * 7; ball.vz = dz / l * 7; toast(['OFFSIDE! (VAR bilang gol sah)', 'Rules are made to be broken.', 'GOOOL! Wasit buta lagi.'][Math.random() * 3 | 0]); }

/* ---------- pemain, kamera, input ---------- */
const pl = { x: -2.6, z: 1.2, ry: Math.PI, walk: 0, moving: false }, cam = { yaw: 0, pitch: .06 };
let fp = localStorage.getItem('fvckgame.fp') === '1';
const setFP = v => { fp = v; localStorage.setItem('fvckgame.fp', v ? '1' : '0'); $('#bView').textContent = v ? 'FPV' : 'TPV'; };
setFP(fp);
$('#bView').addEventListener('click', () => { setFP(!fp); beep('step'); });
addEventListener('keydown', e => { if (!paused && (e.key === 'v' || e.key === 'V')) setFP(!fp); });
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if ($('dialog[open]')) return; if (pcam && pcam.active) pcam.close(); else if (phone.isOpen()) phone.close(); else if ($('#say')) closeSay(); else if (panelOpen()) closePanel(); return; }
  if ((e.key === 'p' || e.key === 'P') && started && !panelOpen() && !$('#say')) { phone.toggle(); return; }
  if (paused) return; const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'e') { eAct(); return; } if (k === 'enter') { interact(); return; } keys[k] = true;
});
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; jx = jy = 0; });
/* v68: CARA GERAK (tombol di samping menu): Analog (joystick) atau Gerak HP (putar HP = menoleh, melangkah sungguhan = jalan; lihat motion.js) */
let moveMode = savedMove(), motion = null;
const hpOn = () => isHP(moveMode) && !!(motion && motion.running);
const getMotion = () => { if (!motion && renderer) motion = createMotion({ THREE, renderer, canvas: cv, toast }); return motion; };
async function motionOn(want) { want = want || (moveMode === 'ar' ? 'ar' : 'sensor'); const m = getMotion(); if (!m) return false;   // v69: want 'sensor' (giroskop + langkah) | 'ar'
  if (m.running && (m.want === want || (want === 'sensor' && m.kind === 'sensor'))) return true; if (m.running) await m.stop();
  m.want = want; return m.start(() => { toast('Gerak HP berhenti.'); if (isHP(moveMode)) setMove('analog'); }, want); }
function motionRestore() { if (!motion || !motion.running) return; if (!isHP(moveMode)) motion.stop(); else motionOn(); }
async function setMove(k) {
  if (isHP(k) && !(await motionOn(k === 'ar' ? 'ar' : 'sensor'))) k = 'analog'; else if (k === 'ar' && motion && motion.kind === 'sensor') k = 'hp';   // AR tak tersedia -> giroskop + langkah
  if (!isHP(k) && motion && motion.running && !(ext && ext.spray && ext.spray())) await motion.stop();
  moveMode = k; saveMove(k); document.body.classList.toggle('move-hp', isHP(k)); drawMovePop();
}
const movePop = document.createElement('div'); movePop.id = 'movePop'; movePop.hidden = true; document.body.appendChild(movePop);
function drawMovePop() {
  movePop.innerHTML = '<div class="mp-h">cara gerak</div>' + Object.keys(MOVES).map(k => `<button class="mp-c${moveMode === k ? ' on' : ''}" data-m="${k}"><b>${MOVES[k].title}</b><small>${MOVES[k].sub}</small></button>`).join('')
    + '<div class="mp-h">jarak per langkah (AR)</div><div class="mp-g">' + GAINS.map(g => `<button class="mp-gb${savedGain() === g ? ' on' : ''}" data-g="${g}">${g}×</button>`).join('') + '</div><small class="mp-n">1× = sama dengan jalan sungguhan. Makin besar = makin jauh tiap langkah.</small>';
  const b = $('#bMove'); if (b) b.classList.toggle('on', isHP(moveMode));
}
movePop.addEventListener('click', async e => { const g = e.target.closest('[data-g]'); if (g) { e.stopPropagation(); saveGain(+g.dataset.g); drawMovePop(); toast('Jarak per langkah: ' + g.dataset.g + '×'); return; } const c = e.target.closest('[data-m]'); if (!c) return; const k = c.dataset.m; await setMove(k); movePop.hidden = true; toast(isHP(k) && !isHP(moveMode) ? 'Gerak HP tidak tersedia di HP ini' : 'Cara gerak: ' + MOVES[moveMode].title); });
$('#bMove').addEventListener('click', e => { e.stopPropagation(); drawMovePop(); movePop.hidden = !movePop.hidden; });
document.addEventListener('pointerdown', e => { if (!movePop.hidden && !movePop.contains(e.target) && e.target.id !== 'bMove' && !e.target.closest('#bMove')) movePop.hidden = true; });
document.body.classList.toggle('move-hp', isHP(moveMode)); drawMovePop();
const joy = $('#joy'), knob = $('#knob'); let jid = null;
function joyMove(e) { const r = joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; let dx = e.clientX - cx, dy = e.clientY - cy; const m = Math.hypot(dx, dy), R = r.width / 2 - 10; if (m > R) { dx *= R / m; dy *= R / m; }
  knob.style.transform = `translate(${dx}px,${dy}px)`; jx = Math.abs(dx) > 12 ? dx / R : 0; jy = Math.abs(dy) > 12 ? dy / R : 0; }
joy.addEventListener('pointerdown', e => { jid = e.pointerId; joy.setPointerCapture(jid); joyMove(e); });
joy.addEventListener('pointermove', e => { if (e.pointerId === jid) joyMove(e); });
const joyEnd = e => { if (e.pointerId === jid) { jid = null; jx = jy = 0; knob.style.transform = ''; } };
joy.addEventListener('pointerup', joyEnd); joy.addEventListener('pointercancel', joyEnd);
let lid = null, lx = 0, ly = 0;                                  // geser layar/mouse = putar kamera
cv.addEventListener('pointerdown', e => { if (paused) return; lid = e.pointerId; lx = e.clientX; ly = e.clientY; cv.setPointerCapture(lid); });
cv.addEventListener('pointermove', e => { if (e.pointerId !== lid) return; cam.yaw += (e.clientX - lx) * .006; cam.pitch = Math.max(fp ? -1.25 : -.4, Math.min(fp ? 1.25 : .8, cam.pitch - (e.clientY - ly) * .004)); lx = e.clientX; ly = e.clientY; });
const lEnd = e => { if (e.pointerId === lid) lid = null; }; cv.addEventListener('pointerup', lEnd); cv.addEventListener('pointercancel', lEnd);
// Tap di tombol aksi/prompt memicu interact() saat pointerdown (panel langsung terbuka). Browser lalu tetap mengirim
// 'click' dari tap yang sama ke elemen yang kini ada di bawah jari (mis. kartu produk / tombol "Masuk tas") = seolah double klik.
// Jadi click susulan dari tap itu dibuang selama 450 ms.
let tapGuard = 0;
document.addEventListener('click', e => { if (performance.now() < tapGuard) { e.stopPropagation(); e.preventDefault(); } }, true);
const tapAct = e => { e.preventDefault(); tapGuard = performance.now() + 450; interact(); };
const eAct = () => { if (ext && ext.active && !paused && !$('#say') && ext.kick()) return; interact(); };   // E di lapangan = tendang
$('#bAct').addEventListener('pointerdown', e => { e.preventDefault(); eAct(); });
if (matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window) document.body.classList.add('is-touch');

let hot = null;
function nearest() {
  let best = null, bs = 1;
  for (const h of hangers) { const d = Math.hypot(pl.x - h.x, pl.z - h.z) / 1.5; if (d < bs) { bs = d; best = { h, t: `PRESS E · ${h.p.name.toUpperCase()} · ${rp(h.p.priceN)}`, go: () => openProduct(h.p.id, () => closePanel()) }; } }
  for (const s of SPOTS) { const sx = s.id === 'ball' ? ball.x : s.x, sz = s.id === 'ball' ? ball.z : s.z; const d = Math.hypot(pl.x - sx, pl.z - sz) / s.lim; if (d < bs) { bs = d; best = s; } }
  return best;
}
function interact() { if (autoW || (pcam && pcam.active)) return; if (paused || $('#say')) return closeSay(); if (ext && ext.active) return ext.interact(); const s = nearest(); if (s) s.go(); }
$('#prompt').addEventListener('pointerdown', tapAct);

const PR = .35;
const hitAt = (x, z) => { for (const [a, b, c, d] of solids) { const qx = Math.max(a, Math.min(x, c)), qz = Math.max(b, Math.min(z, d)); if (Math.hypot(x - qx, z - qz) < PR - 1e-6) return true; } return false; };
function pushOut() { for (const [a, b, c, d] of solids) { const qx = Math.max(a, Math.min(pl.x, c)), qz = Math.max(b, Math.min(pl.z, d)), ddx = pl.x - qx, ddz = pl.z - qz, dist = Math.hypot(ddx, ddz); if (dist < PR - 1e-6) { if (dist > 1e-4) { pl.x = qx + ddx / dist * PR; pl.z = qz + ddz / dist * PR; } else pl.x = a - PR; } } }
function update(dt) {
  const mvAll = motion && motion.running ? motion.read() : null, mv = mvAll && !paused ? mvAll : null;   // dibaca tiap frame (akumulasi tidak menumpuk saat jeda)
  if (ext && ext.active) { ext.update(dt, { keys, jx, jy, paused, mv: mv && (isHP(moveMode) || (ext.spray && ext.spray())) ? mv : null }); return; }
  if (storeAuto(dt)) return;
  if (!paused) {
    if (keys.arrowleft) cam.yaw -= dt * 2; if (keys.arrowright) cam.yaw += dt * 2;
    if (mv && isHP(moveMode)) {                                   // v68: Gerak HP: menoleh = putar HP, jalan = melangkah sungguhan (tetap tertahan benda)
      cam.yaw += mv.dyaw; cam.pitch = mv.pitch; const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), ox = pl.x, oz = pl.z; let nx = ox + sy * mv.fwd + cy * mv.right, nz = oz - cy * mv.fwd + sy * mv.right;
      if (!hitAt(ox, oz) && hitAt(nx, nz)) { if (!hitAt(nx, oz)) nz = oz; else if (!hitAt(ox, nz)) nx = ox; else { nx = ox; nz = oz; } }
      pl.x = nx; pl.z = nz; pl.ry = Math.atan2(sy, -cy);
    }
    const ix = (keys.d ? 1 : 0) - (keys.a ? 1 : 0) + jx, iz = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0) - jy;
    const fx = Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = Math.sin(cam.yaw);
    let dx = fx * iz + rx * ix, dz = fz * iz + rz * ix; const m = Math.hypot(dx, dz); if (m > 1) { dx /= m; dz /= m; }
    pl.moving = m > .15 || !!(mv && isHP(moveMode) && Math.hypot(mv.fwd, mv.right) > dt * .35);
    if (pl.moving) {
      const ox = pl.x, oz = pl.z; let nx = ox + dx * 3.4 * dt, nz = oz + dz * 3.4 * dt;
      if (!hitAt(ox, oz) && hitAt(nx, nz)) { if (!hitAt(nx, oz)) nz = oz; else if (!hitAt(ox, nz)) nx = ox; else { nx = ox; nz = oz; } }   // menyusur benda, bukan menembus lalu didorong balik (penyebab getar)
      pl.x = nx; pl.z = nz;
      let da = Math.atan2(dx, dz) - pl.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); pl.ry += da * Math.min(1, dt * 12);
      const w0 = pl.walk; pl.walk += dt * 8; if (Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) beep('step');
    }
    for (let k = 0; k < 6 && hitAt(pl.x, pl.z); k++) pushOut();      // hanya bila benar-benar terjebak di dalam benda (mis. baru muncul)
    pl.x = Math.max(-RW + .1, Math.min(RW - .1, pl.x)); pl.z = Math.max(RZN + .1, Math.min(RZP, pl.z));
    const n = nearest(), p = $('#prompt'); hot = n && n.h || null;
    if (n) { p.textContent = document.body.classList.contains('is-touch') ? n.t.replace('PRESS E', 'TAP') : n.t; p.hidden = false; } else p.hidden = true;
  } else pl.moving = false;
  const dxb = ball.x - pl.x, dzb = ball.z - pl.z, db = Math.hypot(dxb, dzb); if (db < .6 && pl.moving) { ball.vx += dxb / db * 4 * dt * 10; ball.vz += dzb / db * 4 * dt * 10; }
  ball.x += ball.vx * dt; ball.z += ball.vz * dt; const f = Math.pow(.25, dt); ball.vx *= f; ball.vz *= f;
  if (Math.abs(ball.x) > 7.6) { ball.vx *= -1; ball.x = Math.sign(ball.x) * 7.6; } if (ball.z < -5.5 || ball.z > 5.5) { ball.vz *= -1; ball.z = Math.max(-5.5, Math.min(5.5, ball.z)); }
}

/* ---------- kamera + gambar tiap frame ---------- */
const camPos = THREE ? new THREE.Vector3() : null, camTar = THREE ? new THREE.Vector3() : null; let camInit = false, camD = 2.5, lastFP = false, frameNo = 0, photoT = 0;
const eyeC = {};
function updateCamera(dt) {
  if (tryOn && tryOn.active) { tryOn.update(); return; }
  const act = started, yaw = act ? cam.yaw : t * .15, fpv = (fp || hpOn()) && act;
  const lim = fpv ? 1.25 : .8, lo = fpv ? -1.25 : -.4; if (act) cam.pitch = Math.max(lo, Math.min(lim, cam.pitch));
  if (fpv !== lastFP) { camInit = false; lastFP = fpv; }
  eyeTurn(eyeC, yaw, act ? cam.pitch : .08, dt, !camInit && !fpv || hpOn());
  const p = eyeC.p, cp = Math.cos(p), sp = Math.sin(p), sy = Math.sin(eyeC.y), cyw = Math.cos(eyeC.y);
  const dir = [sy * cp, sp, -cyw * cp], rgt = [cyw, 0, sy], px = act ? pl.x : 0, pz = act ? pl.z : 0;
  const bob = pl.moving ? Math.sin(pl.walk * 2) * .03 : Math.sin(t * 1.6) * .006;
  if (fpv) {
    const ex = px + sy * .08, ey = 1.62 + bob, ez = pz - cyw * .08;
    camera.position.set(ex, ey, ez); camera.lookAt(ex + dir[0], ey + dir[1], ez + dir[2]);
    FPI.position.set(Math.sin(pl.walk) * (pl.moving ? .012 : 0), (pl.moving ? Math.abs(Math.sin(pl.walk)) * .015 : Math.sin(t * 1.1) * .004), 0);
    camera.updateMatrixWorld(); FPH.position.copy(camera.position); FPH.quaternion.copy(camera.quaternion);
  } else {
    const dist0 = act ? 2.5 : 5.4, off = act ? .38 : 0, ty = act ? 1.5 : 1.3;
    const inside = (x, y, z) => x > -7.75 && x < 7.75 && z > -5.8 && z < 5.8 && y > .3 && y < 3.2;
    camD = eyeDist(eyeC, dist0, d => inside(px - dir[0] * d + rgt[0] * off, ty - dir[1] * d, pz - dir[2] * d + rgt[2] * off), dt, !camInit); camInit = true;
    camTar.set(px + rgt[0] * off, ty, pz + rgt[2] * off);
    camPos.set(px - dir[0] * camD + rgt[0] * off, ty - dir[1] * camD, pz - dir[2] * camD + rgt[2] * off);
    camera.position.copy(camPos); camera.lookAt(camTar);
  }
}
let outT = 0;
function render(dt) {
  if (!renderer) return;
  if (pcam && pcam.active) { pcam.render(); return; }
  if (ext && ext.active) {                                           // outdoor: hanger pop-up store ikut bergoyang & teksturnya dimuat seperti indoor
    outT += dt; hGroups.forEach(o => { if (o.h.out) o.g.rotation.x = Math.sin(outT * 1.3 + o.h.ph) * .016; });
    if (outT - photoT > .5) { photoT = outT; photoTick(); }
    ext.render(dt); return;
  }
  const fpv = (fp || hpOn()) && started;
  PM.g.visible = !fpv; PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; animHuman(PM, pl.walk, pl.moving);
  blob.visible = !fpv && Q === 0; blob.position.set(pl.x, .012, pl.z);
  FPH.visible = fpv;
  CM.aL.rotation.x = Math.sin(t * 1.4) * .05; CM.aR.rotation.x = -Math.sin(t * 1.4) * .05; CM.g.rotation.y = Math.sin(t * .4) * .25;
  ballM.position.set(ball.x, .28, ball.z); ballM.rotation.z -= ball.vx * dt / .28; ballM.rotation.x += ball.vz * dt / .28;
  hGroups.forEach(o => { const on = hot === o.h; o.g.rotation.x = Math.sin(t * 1.3 + o.h.ph) * .016 + (on ? Math.sin(t * 6) * .04 : 0); });
  if (t - photoT > .5) { photoT = t; photoTick(); }
  const n = cartCount(); if (n !== lastCart) { lastCart = n; drawScreen(); }
  updateCamera(dt);
  if (Q > 0 && (pl.moving || (frameNo & 3) === 0)) renderer.shadowMap.needsUpdate = true; frameNo++;      // bayangan diperbarui tiap 2 frame
  renderer.clear(); renderer.render(scene, camera);
  if (fpv) { renderer.clearDepth(); renderer.render(HS, camera); }
  if (ext) ext.afterRender();                 // ambil potret frame untuk cross-dissolve (bila ada peralihan menunggu)
}
function resize() {
  if (!renderer || (renderer.xr && renderer.xr.isPresenting)) return;
  prC = prFor(Q); renderer.setPixelRatio(prC);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = Math.max(62, Math.min(95, 2 * Math.atan(Math.tan(75 * Math.PI / 360) / camera.aspect) * 180 / Math.PI));   // HP portrait: sudut pandang horizontal tetap lebar
  camera.updateProjectionMatrix();
  if (ext && ext.active) ext.resize();
}
function setQ(q) {
  Q = q; resS = 1;
  renderer.shadowMap.enabled = q > 0 || !!GRF; if (keyLight) keyLight.castShadow = q > 0;
  lightsQ.forEach(([l, mq]) => l.visible = q >= mq);
  hGroups.forEach(o => o.m.castShadow = q > 1);
  scene.traverse(o => { if (o.isMesh && o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.needsUpdate = true); });
  resize();
}
addEventListener('resize', resize); addEventListener('orientationchange', () => setTimeout(resize, 250));
let lastT = 0, lastR = 0, fAcc = 0, fN = 0;

/* ---------- outdoor + coba kaos (tambahan) ---------- */
function setPrompt(txt) { const p = $('#prompt'); if (txt) { p.textContent = document.body.classList.contains('is-touch') ? txt.replace('PRESS E', 'TAP') : txt; p.hidden = false; } else p.hidden = true; }
function setPausedExt(b) { paused = b; if (b) { for (const k in keys) keys[k] = false; jx = jy = 0; } }
function exitToStore() {                       // dipanggil ext tepat saat cross-dissolve berganti adegan
  ext.leave(); scene.add(PM.g); pl.x = 7.4; pl.z = 4.7; pl.ry = -Math.PI / 2; pl.moving = true; cam.yaw = -Math.PI / 2; cam.pitch = .1; camInit = false; resize();
  autoW = { t: 0, T: .55, dir: 1 }; if (doorM) doorM.scale.y = .03;     // pemain melangkah masuk dari pintu yang masih terbuka, pintu menutup di belakangnya
}
/* jalan otomatis lewat pintu toko: pintu naik, pemain melangkah keluar, lalu cross-dissolve ke outdoor (tanpa layar hitam) */
function startDoorWalk() {
  if (autoW || !ext) return; beep('door'); closeSay(); setPrompt(null);
  autoW = { t: 0, T: Math.max(.3, Math.min(.9, (7.9 - pl.x) / 2.5)), dir: -1, fired: false };      // lama jalan menyesuaikan jarak ke pintu
}
function storeAuto(dt) {
  if (doorM) doorM.scale.y += ((autoW ? .03 : 1) - doorM.scale.y) * Math.min(1, dt * 7);
  if (!autoW) return false;
  const a = autoW; a.t += dt; pl.z += (4.7 - pl.z) * Math.min(1, dt * 8); pl.x -= a.dir * 2.5 * dt;
  let da = -a.dir * Math.PI / 2 - pl.ry; da = Math.atan2(Math.sin(da), Math.cos(da)); pl.ry += da * Math.min(1, dt * 12);
  pl.moving = true; const w0 = pl.walk; pl.walk += dt * 8; if (Math.floor(w0 / Math.PI) !== Math.floor(pl.walk / Math.PI)) beep('step');
  if (a.t >= a.T) { if (a.dir > 0) { autoW = null; pl.moving = false; } else if (!a.fired) { a.fired = true; ext.enter(() => { autoW = null; pl.moving = false; }); } }
  return true;
}
function openTryOn() { if (!tryOn) return toast('Coba kaos belum siap'); if (fp) setFP(false); const go = () => { pl.ry = Math.atan2(-pl.x, -pl.z); tryOn.open(); }; if (ext) ext.cross(go, { dur: 700, zoom: .03 }); else go(); }
function initExt() {
  try {
    const east = new THREE.Group(), dg = new THREE.Group(); east.position.set(7.93, 0, 4.7); east.rotation.y = -Math.PI / 2; dg.position.set(-.5, 0, 5.56); east.add(dg); scene.add(east);   // pintu di tembok timur, depan kasir
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.3), new THREE.MeshBasicMaterial({ color: 0xeaf3ff, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); glow.position.set(.5, 1.15, -5.57); dg.add(glow);   // cahaya siang di balik pintu
    // pintu ke outdoor: sama seperti pintu fasad (dua daun berkaca, kusen logam, palang tengah, gagang tegak); titik putar di tepi atas, menggulung naik saat dibuka
    const mS = new THREE.MeshLambertMaterial({ color: 0x30343a }), mF = new THREE.MeshLambertMaterial({ color: 0x2b2b2e }), mH = new THREE.MeshLambertMaterial({ color: 0xc9ccd0 }), mG = new THREE.MeshLambertMaterial({ color: 0xa9c4e0, transparent: true, opacity: .4, depthWrite: false });
    doorM = new THREE.Group(); doorM.position.set(.5, 2.3, -5.52);
    const dpart = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y - 2.3, z); doorM.add(o); return o; };
    [-1, 1].forEach(sx => { const cx = sx * .375;
      dpart(new THREE.BoxGeometry(.72, 2.3, .06), mS, cx, 1.15, 0); dpart(new THREE.BoxGeometry(.56, 1.5, .02), mG, cx, 1.3, .035);
      dpart(new THREE.BoxGeometry(.6, .04, .05), mF, cx, 2.07, .045); dpart(new THREE.BoxGeometry(.6, .04, .05), mF, cx, .53, .045);
      dpart(new THREE.CylinderGeometry(.014, .014, .7, 8), mH, sx * .1, 1.05, .075); });
    dpart(new THREE.BoxGeometry(.05, 2.3, .09), mF, 0, 1.15, 0); dg.add(doorM);
    [-.78, .78].forEach(x => { const f = new THREE.Mesh(new THREE.BoxGeometry(.1, 2.4, .14), mF); f.position.set(.5 + x, 1.2, -5.55); dg.add(f); }); const lin = new THREE.Mesh(new THREE.BoxGeometry(1.66, .1, .14), mF); lin.position.set(.5, 2.35, -5.55); dg.add(lin);   // kusen tetap
    tryOn = createTryOn({ THREE, camera, getPM: () => PM, getPl: () => pl, S, colorOf, AR, rp, esc, openProduct, setPaused: setPausedExt, toast, cross: (fn, o) => ext ? ext.cross(fn, o) : fn() });
    ext = createExt({ get music() { return music; }, THREE, renderer, camera, cv, toast, setPrompt, setPaused: setPausedExt, getPM: () => PM, getPl: () => pl, getCam: () => cam, isHP: () => hpOn(), getProducts: () => S.products, colorOf, rp, openProduct: id => openProduct(id, () => closePanel()), setRack: setOutRack, isFP: () => fp || hpOn(), moveMode: () => moveMode, motionOn, motionRestore, beep, animHuman, wallApi: createWall, profile: prof, openProfile, dj, vipNotice: k => dj.notice(k), tryOn, exitToStore, openPainter: o => openPainter({ ...o, setPaused: setPausedExt, toast }), openSticker: o => (trk('stiker', ext && ext.active ? 'luar' : 'toko'), openSticker)({ ...o, setPaused: setPausedExt, toast }) });
  } catch (e) { console.warn('outdoor init gagal', e); ext = null; tryOn = null; }
}
let mp = null, mpT = 0;
const peerModel = async () => wrapGLB(await loadGLB());
function mpTick(ts) {
  if (!started) return;
  if (!mp) mp = createMP({ getExt: () => ext, anim: animHuman, loadModel: peerModel, makeBlock: () => makeHuman({ top: 0xe8e8e8, pants: 0x5d7fa6, shoes: 0x2f3fb5, mask: true }),
    getState: () => ({ started, x: pl.x, z: pl.z, ry: pl.ry, moving: pl.moving, zone: ext && ext.active ? 1 : 0 }), getScene: z => (z ? ext && ext.scene : scene), floorY: (x, z) => (ext && ext.floorY ? ext.floorY(x, z) : 0) });
  mp.tick(Math.min(.1, (ts - mpT) / 1000)); mpT = ts;
}
let resZ = false, resT = 0, resUp = -1e9, resHold = 0, resN = 0;
function frame(ts, xrFrame) {                          // v68: dijalankan renderer.setAnimationLoop (juga saat sesi AR Gerak HP)
  try { mpTick(ts); } catch (e) { console.warn('multiplayer', e); }
  const xrOn = !!(motion && motion.presenting()); if (motion) motion.frame(xrFrame);
  if (document.hidden && !xrOn) { lastT = ts; return; }
  if (!xrOn && ts - lastR < 9.5) return;                      // layar 120Hz → render ~60fps (hemat baterai, HP tidak panas)
  lastR = ts;
  const dt = Math.min(.05, (ts - (lastT || ts)) / 1000); lastT = ts; t += dt;
  if (started && !paused && dt > 0) {                  // resolusi adaptif: turunkan resolusi dulu, baru kualitas (SEBELUM render: ganti ukuran mengosongkan kanvas = kedip)
    const zn = !!(ext && ext.active); if (zn !== resZ) { resZ = zn; resT = ts; fAcc = fN = 0; }
    if (ts - resT < 1500 || (zn && ext.loading && ts - resT < 10000)) { fAcc = fN = 0; }      // baru pindah zona / grafiti sedang dimuat: lambat sesaat, jangan ubah resolusi
    else { fAcc += dt; fN++; }
    if (fN >= 60 || fAcc > 2) {
      const fps = fN / fAcc;                             // turun sesuai kebutuhan; naik lagi jarang & maks 2x (dulu naik-turun terus = gambar berkedip)
      if (fps < (zn && ext.video ? 42 : 30)) {   /* video DJ di belakang kanvas menambah beban GPU: resolusi boleh turun lebih awal */  if (ts - resUp < 12000) resN = 9; if (resS > .65) { resS = Math.max(.6, resS * Math.max(.7, Math.min(.9, Math.sqrt(fps / 45)))); resize(); } else if (Q > 0) setQ(Q - 1); resHold = ts + 20000; }
      else if (fps > 56 && resS < 1 && ts > resHold && resN < 2) { resN++; resUp = ts; resHold = ts + 15000; resS = Math.min(1, resS * 1.1); resize(); }
      fAcc = 0; fN = 0;
    }
  }
  update(dt); if (!rPause) render(dt);
}
music = createMusic({ $, isMuted: () => muted, setMuted: setMute });
const dj = createDJ({ music, profile: prof, show: showRaw, closePanel, esc, toast: m => toast(m), trk: (k, d) => trk(k, d), openProfile });   // DJ SET area VIP (outdoor)
if (renderer) {
  try { buildWorld(); syncHangers(); syncAcc(); resize(); initExt(); renderer.setAnimationLoop(frame); } catch (e) { showErr(e); renderer = null; }
}

/* ---------- alur layar ---------- */
const HP = document.body.classList.contains('is-touch');
const howHTML = (HP ? `<div class="note"><b>CARA GERAK</b><br>Joystick kiri bawah = jalan · geser layar = putar kamera · tap tulisan "TAP …" yang muncul = ambil baju, buka pintu, dan lainnya · tombol TPV/FPV = ganti sudut pandang.</div>`
  : `<div class="note"><b>CARA GERAK</b><br>WASD = jalan · geser mouse (tahan klik) / ← → = putar kamera · E = ambil baju / interaksi · V = ganti sudut pandang (orang ketiga/orang pertama) · ESC = tutup panel.</div>`) + `
<div class="note"><b>BELANJA</b><br>1) Dekati hanger, ${HP ? 'tap tulisan yang muncul' : 'tekan E'}, pilih warna & ukuran, lalu ADD TO CART.<br>2) Jalan ke KASIR (atau tekan tombol KASIR ▸ di atas = lompat langsung).<br>3) Isi data kirim, pilih LUNAS atau DP, bayar lewat Midtrans (QRIS, e-wallet, VA bank), langsung dapat struk + ID pesanan.</div>
<div class="note">Cuma mau belanja cepat? Tombol <b>KATALOG</b> membuka semua produk tanpa jalan-jalan. Harga & stok selalu dari toko utama.</div>
<div class="note">Aksesoris ada di <b>meja AKSESORIS</b> (dinding kiri, di samping kaca), atau di KATALOG, pilihan AKSESORIS.</div>
<div class="note">Coba tendang bola di lantai. Cari papan drop di dinding belakang.</div>`;
function play() {
  $('#intro').hidden = true; $('#hud').hidden = false; started = true; paused = false; if (isHP(moveMode)) setMove(moveMode); beep('door'); setMute(muted); music && music.start(); trk('main', 'masuk game'); setTimeout(() => { try { ext && ext.prewarm && ext.prewarm(); } catch (e) { } }, 2500);   // klik PLAY = gestur untuk izin sensor / sesi AR / suara
  if (!localStorage.getItem('fvckgame.seen')) { localStorage.setItem('fvckgame.seen', '1'); say('SELAMAT DATANG', HP ? 'Joystick = jalan, geser layar = putar kamera. Dekati baju, lalu tap tulisan yang muncul. KASIR ▸ = langsung ke kasir.' : 'WASD = jalan, geser mouse = putar kamera, E = ambil baju dari hanger. KASIR ▸ = langsung ke kasir.'); }
}
phone = initPhone({ onOpen: () => { trk('hp', 'buka'); paused = true; for (const k in keys) keys[k] = false; jx = jy = 0; closeSay(); if (panelOpen()) closePanel(); }, onClose: () => { paused = !started; }, onWeb: a => { rPause = a; }, onCamera: () => {
  if (!renderer || !started) return; trk('foto', 'buka kamera');
  pcam = pcam || createPhoneCam({ renderer, camera, getPl: () => pl, getPM: () => PM, getCam: () => cam, getScene: () => (ext && ext.active ? ext.scene : scene), animHuman, toast, color: () => new THREE.Color(),
    before: () => { if (ext && ext.active) ext.beforePhoto(); else { blob.visible = false; FPH.visible = false; ballM.position.set(ball.x, .28, ball.z); } },
    restore: () => { camInit = false; resize(); } });
  pcam.open(); } });
$('#bPhone').onclick = () => { if (started && !panelOpen()) phone.toggle(); };
$('#bPlay').onclick = play; $('#bHow').onclick = () => showRaw('CARA MAIN', howHTML);
$('#bQuick').onclick = () => openCatalog('all');
function openProfile() { trk('menu', 'profil'); showRaw('PROFIL', `<div id="pfBox"></div><div class="foot">${hasReceipt() ? '<button id="mRec">STRUK TERAKHIR</button>' : ''}<button class="btn" id="mHow">CARA MAIN</button><button class="btn" id="mCity">KEMBALI KE KOTA</button><a class="btn" href="${MAIN_ORIGIN}/" target="_blank" rel="noopener">TOKO UTAMA ↗</a></div>`); const b = $('#pfBox'); if (b) prof.mount(b); }
$('#bMenu').onclick = openProfile;
document.addEventListener('click', e => { if (e.target.id === 'mCity') exitToCity(); if (e.target.id === 'mHow') showRaw('CARA MAIN', howHTML, openProfile); });
document.addEventListener('click', async e => { if (e.target.id === 'mRec') openReceipt(); });
$('#bCatalog').onclick = () => openCatalog('all'); $('#bCart').onclick = openCart; $('#bKasir').onclick = () => { trk('kasir', cartCount() ? 'checkout' : 'jalan ke kasir'); cartCount() ? openCheckout() : cashier(); };
// chat bersama Game Store + City (Worker Cloudflare fvck-chat); panel musik & chat = tombol #bMute
{ let chat = null; try { chat = createChat({ el: $('#chatBox'), src: 'game', badge: $('#bMute') }); } catch (e) { console.warn('chat', e); }
  const pop = $('#snd'); if (pop && chat) new MutationObserver(() => chat.open(!pop.classList.contains('off'))).observe(pop, { attributes: true, attributeFilter: ['class'] }); }

bindPay({ onSnap: a => { rPause = a; } });                  // popup Midtrans terbuka: berhenti menggambar 3D (hemat baterai/GPU, popup lebih mulus)
bindUI({
  toast, beep,
  onChange: open => { paused = open || !started; if (open) { for (const k in keys) keys[k] = false; jx = jy = 0; closeSay(); } },
  onCart: n => setCartN(n)
});
const load = $('#loadState');
initShop(st => {
  load.className = 'load ' + (st === 'ok' ? 'ok' : st === 'error' ? 'err' : '');
  load.querySelector('span').textContent = st === 'ok' ? `${S.products.length} produk${S.acc.length ? ' + ' + S.acc.length + ' aksesoris' : ''} siap` : st === 'error' ? 'Katalog gagal dimuat — coba muat ulang. Atau belanja di toko utama.' : 'Memuat katalog…';
}).then(() => setCartN(cartCount()));
setCartN(cartCount());
if (GM && renderer) GM.panelGrafis(GRF);
if (location.search.includes('debug')) window.__g = { pl, cam, ball, get ext() { return ext; } };

if (!renderer) { $('#bPlay').onclick = () => openCatalog('all'); setTimeout(() => { const l = $('#loadState span'); if (l && !/3D error/.test(l.textContent)) l.textContent = 'WebGL/Three.js tidak tersedia — memakai KATALOG CEPAT.'; }, 300); }

/* ===== mode tertanam di kota (?embed=1): lewati layar intro dan langsung masuk toko ===== */
if (/[?&]embed=1/.test(location.search)) {
  document.body.classList.add('embed');
  const go = () => { try { if (renderer) play(); else openCatalog('all'); } catch (e) { console.warn('embed', e); } };
  if (document.readyState === 'complete') setTimeout(go, 300); else addEventListener('load', () => setTimeout(go, 300), { once: true });
}
