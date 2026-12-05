// tryon.js - coba kaos di cermin. Sesuai sketsa pemilik: panel di ATAS (tab Semua|Pre Order|Ready|Sold + foto kaos),
// tokoh di tengah, kamera otomatis TAMPAK DEPAN karakter, panah kiri/kanan = kaos sebelumnya/berikutnya.
// Dipasang dari game.js: ext.tryOn = createTryOn({THREE, camera, getPM, getPl, S, colorOf, AR, rp, esc, openProduct, setPaused, toast})
const COLLAR = .35, PRINT_TOP = -.15;                               // setengah tinggi badan kapsul (.17 + .36/2); jarak cetakan dari kerah
export const TABS = [['all', 'Semua'], ['pre', 'Pre Order'], ['ready', 'Ready'], ['sold', 'Sold']];
export const filterProducts = (list, tab) => (list || []).filter(p => tab === 'all' || (p.badge || '').toLowerCase() === tab);
export const step = (i, n, d) => n ? (i + d + n) % n : 0;            // putar: kiri/kanan
export function decalSize(img, PRINT_W = .28, MAXH = .40) {          // lebar cetak 0,28 m, tinggi ikut rasio (maks 0,40)
  const r = img && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1; let w = PRINT_W, h = w * r;
  if (h > MAXH) { h = MAXH; w = h / r; } return { w, h };
}
export function createTryOn(c) {
  const T = { active: false }, THREE = c.THREE; let list = [], tab = 'all', idx = 0, decal = null, saved = null, root = null;
  const el = (t, css, txt) => { const e = document.createElement(t); e.style.cssText = css; if (txt) e.textContent = txt; return e; };
  const btn = (t, f, css = '') => { const b = el('button', 'background:#222;color:#fff;border:1px solid #666;border-radius:8px;padding:8px 10px;margin:2px;font:600 12px system-ui;' + css, t); b.onclick = f; return b; };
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
    const im = c.AR[url] || own[url]; if (!im) { loadDesign(url, () => { if (T.active && list[idx] === p) wear(p); }); return; }
    const { w, h } = decalSize(im), R = .1765, th = w / R, tex = new THREE.Texture(im); tex.needsUpdate = true; tex.colorSpace = THREE.SRGBColorSpace;
    decal = new THREE.Mesh(new THREE.CylinderGeometry(R, R, h, 16, 1, true, -th / 2, th), new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: .02, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.FrontSide }));
    decal.position.y = COLLAR + PRINT_TOP - h / 2; body.add(decal);   // pusat badan + 0,35 = kerah; PRINT_TOP sama dengan PRINT_TOP di game.js (-0,15)
  }
  function draw() {
    list = filterProducts(c.S.products, tab); if (idx >= list.length) idx = 0;
    root.tabs.innerHTML = ''; TABS.forEach(([k, n]) => root.tabs.append(btn(n, () => { tab = k; idx = 0; draw(); }, tab === k ? 'border-color:#fff;background:#555' : '')));
    root.strip.innerHTML = ''; list.forEach((p, i) => { const b = el('div', 'flex:0 0 64px;height:64px;border:2px solid ' + (i === idx ? '#fff' : '#555') + ';border-radius:8px;background:#111 center/cover;margin-right:6px;font-size:9px;overflow:hidden'); if (p.thumb) b.style.backgroundImage = `url("${p.thumb}")`; else b.textContent = p.name; b.onclick = () => { idx = i; draw(); }; root.strip.append(b); });
    wear(list[idx]); root.info.textContent = list[idx] ? `${list[idx].name} · ${c.rp ? c.rp(list[idx].priceN) : list[idx].priceN}` : 'Tidak ada kaos di tab ini';
  }
  function frontCam() {                                         // kamera tampak depan: di depan arah hadap pemain
    const PM = c.getPM(), pl = c.getPl(), f = [Math.sin(pl.ry), Math.cos(pl.ry)];   // ASUMSI: depan = (sin ry, cos ry); verifikasi di HP, balik tanda bila membelakangi
    c.camera.position.set(pl.x + f[0] * 2.4, 1.15, pl.z + f[1] * 2.4); c.camera.lookAt(pl.x, 1.0, pl.z);
  }
  T.open = function () {
    if (T.active) return; T.active = true; document.body.classList.add('tryon'); c.setPaused(true); const pl = c.getPl(); saved = { ry: pl.ry, col: c.getPM().g.children[0].material.color.clone() };
    root = el('div', 'position:fixed;inset:0;z-index:60;pointer-events:none;font-family:system-ui;color:#fff');
    const top = el('div', 'pointer-events:auto;background:#000c;padding:6px;border-radius:0 0 12px 12px'); root.tabs = el('div', 'white-space:nowrap;overflow-x:auto'); root.strip = el('div', 'display:flex;overflow-x:auto;padding:4px 0'); top.append(root.tabs, root.strip); root.append(top);
    root.info = el('div', 'text-align:center;margin-top:6px;text-shadow:0 0 4px #000'); root.append(root.info);
    const arrow = (t, d, side) => { const b = btn(t, () => { idx = step(idx, list.length, d); draw(); }, `position:absolute;top:50%;${side}:8px;font-size:28px;pointer-events:auto;padding:10px 16px`); root.append(b); };
    arrow('◀', -1, 'left'); arrow('▶', 1, 'right');
    const bot = el('div', 'position:absolute;bottom:10px;left:0;right:0;text-align:center;pointer-events:auto'); bot.append(btn('LEPAS', () => { clearDecal(); c.getPM().g.children[0].material.color.copy(saved.col); }), btn('BELI INI', () => { const p = list[idx]; if (p) { T.close(true); c.openProduct(p.id); } }), btn('TUTUP', () => T.close())); root.append(bot);
    document.body.append(root); frontCam(); draw();
  };
  T.update = () => { if (T.active) frontCam(); };
  T.close = function (now) {                                    // now=true: tutup seketika (mis. menuju halaman produk); selain itu cross-dissolve halus kembali ke kamera biasa
    if (!T.active || T.closing) return; T.closing = true; root.remove();
    const fin = () => { T.active = false; T.closing = false; document.body.classList.remove('tryon'); clearDecal(); c.getPM().g.children[0].material.color.copy(saved.col); c.setPaused(false); };
    if (!now && c.cross) c.cross(fin, { dur: 650, zoom: .03 }); else fin();
  };
  return T;
}
