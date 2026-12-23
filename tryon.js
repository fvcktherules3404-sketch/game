// tryon.js v5 - coba kaos di cermin. UI elegan: SEMUA ikon di bilah atas (menggantikan tombol HUD atas), foto kaos di bawah bilah,
// panah kiri/kanan di sisi layar, kamera otomatis TAMPAK DEPAN karakter.
// Dipasang dari game.js: ext.tryOn = createTryOn({THREE, camera, getPM, getPl, S, colorOf, AR, rp, esc, openProduct, setPaused, toast})
import { GX_CSS } from './spray.js?v=66';
export const TABS = [['all', 'Semua'], ['pre', 'Pre Order'], ['ready', 'Ready'], ['sold', 'Sold']];
const TRY_W = .23, TRY_MAXH = .33;                                // cetakan di kaos karakter GLB: lebar 23 cm, maks tinggi 33 cm (proporsi sama dengan kaos di rak)
const COLLAR = .35, PRINT_TOP = -.15;                               // setengah tinggi badan kapsul (.17 + .36/2); jarak cetakan dari kerah
export const filterProducts = (list, tab) => (list || []).filter(p => tab === 'all' || (p.badge || '').toLowerCase() === tab);
export const step = (i, n, d) => n ? (i + d + n) % n : 0;            // putar: kiri/kanan
export function decalSize(img, PRINT_W = .28, MAXH = .40) {          // lebar cetak 0,28 m, tinggi ikut rasio (maks 0,40)
  const r = img && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1; let w = PRINT_W, h = w * r;
  if (h > MAXH) { h = MAXH; w = h / r; } return { w, h };
}
const TCSS = `.tx-strip{position:absolute;left:8px;right:8px;top:calc(env(safe-area-inset-top,0px) + 62px);display:flex;gap:8px;overflow-x:auto;padding:8px;background:rgba(18,18,20,.72);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border:1px solid rgba(255,255,255,.1);border-radius:16px;pointer-events:auto}
.tx-th{flex:0 0 58px;height:58px;border-radius:12px;background:#111 center/cover no-repeat;border:2px solid transparent;font-size:9px;overflow:hidden;color:#fff}.tx-th.on{border-color:#f3efe6}
.tx-tabs{flex:1;min-width:0;display:flex;gap:4px;overflow-x:auto;white-space:nowrap}.tx-tabs .gx-b{height:36px;min-width:0;padding:0 10px;font-size:11px}
.tx-info{position:absolute;left:0;right:0;top:calc(env(safe-area-inset-top,0px) + 142px);text-align:center;font:700 14px system-ui;text-shadow:0 1px 6px #000;pointer-events:none}
.tx-arrow{position:absolute;top:50%;width:46px;height:64px;margin-top:-20px;border:0;border-radius:16px;background:rgba(18,18,20,.6);color:#fff;font-size:22px;pointer-events:auto;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}`;
const IC = d => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export function createTryOn(c) {
  const T = { active: false }, THREE = c.THREE; let allow = null, list = [], tab = 'all', idx = 0, decal = null, saved = null, root = null;
  const el = (t, cls, html, f) => { const e = document.createElement(t); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (f) e.onclick = f; return e; };
  function css() { if (!(document.getElementById && document.getElementById('gx-css'))) { const st = document.createElement('style'); st.id = 'gx-css'; st.textContent = GX_CSS; ((document.head || document.body).appendChild(st)); }
    if (!(document.getElementById && document.getElementById('tx-css'))) { const st = document.createElement('style'); st.id = 'tx-css'; st.textContent = TCSS; ((document.head || document.body).appendChild(st)); } }
  function clearDecal() { const body = c.getPM().g.children[0]; if (decal) { body.remove(decal); decal.geometry.dispose(); decal.material.dispose(); decal = null; } }
  const own = {};                                                // cache gambar desain milik coba kaos
  function loadDesign(url, then) {
    if (own[url] === undefined) { own[url] = null; const im = new Image(); im.crossOrigin = 'anonymous'; im.onload = () => { own[url] = im; if (c.AR[url] === undefined || c.AR[url] === null) c.AR[url] = im; then(); }; im.onerror = () => { own[url] = false; };
      im.src = url.includes('/upload/') ? url.replace('/upload/', '/upload/w_700,c_limit/') : url; }
  }
  function wear(p) {
    const PM = c.getPM(), body = PM.g.children[0]; clearDecal(); if (!p) return;
    body.material.color.set(c.colorOf(p));
    const url = p.design; if (!url) return;                       // hanya desain cetak (foto produk berlatar tidak ditempel)
    const im = c.AR[url] || own[url]; if (!im) { loadDesign(url, () => { if (T.active ? list[idx] === p : worn === p) wear(p); }); return; }
    const { w, h } = decalSize(im, TRY_W, TRY_MAXH), R = body.userData.chestR || .1765, th = w / R, tex = new THREE.Texture(im); tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace;
    decal = new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 16, 1, true, -th / 2, th), new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: .02, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.FrontSide }));
    decal.position.y = (body.userData.printTopY !== undefined ? body.userData.printTopY : COLLAR + PRINT_TOP) - h / 2; body.add(decal);   // pusat badan + 0,35 = kerah; PRINT_TOP sama dengan PRINT_TOP di game.js (-0,15)
  }
  let worn = null, base = null;                                  // kaos yang dipakai tetap (disimpan di perangkat)
  const KEY = 'fvckgame.kaos', bodyOf = () => c.getPM().g.children[0];
  // Dibagi dengan kota lewat cookie ftr_kaos di .fucktherules.my.id (localStorage tidak terbaca antar sub-domain); '-' = sengaja dilepas. Pasangannya: city-tryon.js di repo city.
  const putCookie = id => { try { const dom = /(^|\.)fucktherules\.my\.id$/.test(location.hostname) ? '; domain=.fucktherules.my.id' : ''; document.cookie = 'ftr_kaos=' + encodeURIComponent(id == null ? '-' : id) + dom + '; path=/; max-age=31536000; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch { } };
  const store = id => { try { id == null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, String(id)); } catch { } putCookie(id); };
  const savedKaos = () => {
    try { const m = document.cookie.match(/(?:^|; )ftr_kaos=([^;]*)/); if (m) { const v = decodeURIComponent(m[1]); return v === '-' ? null : v; } } catch { }
    let id = null; try { id = localStorage.getItem(KEY); } catch { } if (id) putCookie(id); return id;   // pilihan lama sebelum ada cookie
  };
  const dress = () => { if (base) bodyOf().material.color.copy(base); clearDecal(); if (worn) wear(worn); };
  if (typeof window !== 'undefined') { let n = 0; const t = setInterval(() => {   // pulihkan setelah katalog & karakter siap
    const id = savedKaos();
    if (!id || worn || T.active || ++n > 120) return clearInterval(t);
    const p = (c.S.products || []).find(q => String(q.id) === id), body = c.getPM() && bodyOf();
    if (p && body && (body.userData.chestR || n > 40)) { clearInterval(t); base = body.material.color.clone(); worn = p; dress(); }
  }, 500); }
  function draw() {
    list = filterProducts(c.S.products, tab).filter(p => !allow || allow.includes(p.badge)); if (idx >= list.length) idx = 0;
    root.tabs.innerHTML = ''; TABS.filter(([k]) => !allow || k === 'all' || allow.includes(k)).forEach(([k, n]) => root.tabs.append(el('button', 'gx-b' + (tab === k ? ' on' : ''), n, () => { tab = k; idx = 0; draw(); })));
    root.strip.innerHTML = ''; list.forEach((p, i) => { const b = el('div', 'tx-th' + (i === idx ? ' on' : ''), p.thumb ? '' : p.name); if (p.thumb) b.style.backgroundImage = `url("${p.thumb}")`; b.onclick = () => { idx = i; draw(); }; root.strip.append(b); });
    root.strip.style.display = list.length ? 'flex' : 'none';
    wear(list[idx]); root.info.textContent = list[idx] ? `${list[idx].name} · ${c.rp ? c.rp(list[idx].priceN) : list[idx].priceN}` : 'Tidak ada kaos di tab ini';
  }
  function frontCam() {                                         // kamera tampak depan: di depan arah hadap pemain
    const pl = c.getPl(), f = [Math.sin(pl.ry), Math.cos(pl.ry)];   // ASUMSI: depan = (sin ry, cos ry); balik tanda bila membelakangi
    c.camera.position.set(pl.x + f[0] * 2.4, 1.15, pl.z + f[1] * 2.4); c.camera.lookAt(pl.x, 1.0, pl.z);
  }
  T.open = function (only) {
    try { window.ftrEvent && window.ftrEvent('coba_kaos', only ? 'pop-up store' : ''); } catch (e) { }
    if (T.active) return; allow = only || null; tab = 'all'; idx = 0; T.active = true; css(); (document.body.classList && document.body.classList.add('tryon', 'gxon')); c.setPaused(true); const pl = c.getPl(); if (!base) base = bodyOf().material.color.clone(); saved = { ry: pl.ry };
    root = el('div', 'gx');
    const bar = el('div', 'gx-top'); root.tabs = el('div', 'tx-tabs');
    bar.append(el('button', 'gx-b', IC('<path d="M6 6l12 12M18 6L6 18"/>'), () => T.close()), root.tabs,
      el('button', 'gx-b', IC('<path d="M4 12a8 8 0 108-8M4 4v5h5"/>'), () => { worn = null; store(null); dress(); c.toast && c.toast('Kaos dilepas'); }),
      el('button', 'gx-b', '<span>PAKAI</span>', () => { const p = list[idx]; if (p) { worn = p; store(p.id); T.close(); c.toast && c.toast('Kaos dipakai'); } }),
      el('button', 'gx-b ok', IC('<path d="M5 12.5l4.5 4.5L19 7.5"/>') + '<span>BELI</span>', () => { const p = list[idx]; if (p) { T.close(true); c.openProduct(p.id); } }));
    bar.children[2].title = 'Lepas kaos'; root.strip = el('div', 'tx-strip'); root.info = el('div', 'tx-info');
    const arrow = (t, d, side) => { const b = el('button', 'tx-arrow', t, () => { idx = step(idx, list.length, d); draw(); }); b.style[side] = '8px'; return b; };
    root.append(bar, root.strip, root.info, arrow('◀', -1, 'left'), arrow('▶', 1, 'right'));
    document.body.append(root); frontCam(); draw();
  };
  T.update = () => { if (T.active) frontCam(); };
  T.close = function (now) {                                    // now=true: tutup seketika (mis. menuju halaman produk); selain itu cross-dissolve halus kembali ke kamera biasa
    if (!T.active || T.closing) return; T.closing = true; root.remove();
    const fin = () => { T.active = false; T.closing = false; (document.body.classList && document.body.classList.remove('tryon', 'gxon')); dress(); c.setPaused(false); };
    if (!now && c.cross) c.cross(fin, { dur: 650, zoom: .03 }); else fin();
  };
  return T;
}
