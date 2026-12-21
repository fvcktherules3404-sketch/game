// guide.js - gambar panduan grafiti (contekan untuk menjiplak). Hanya bidang tampilan di depan tembok:
// TIDAK masuk goresan / draf / PNG kiriman, jadi tidak pernah ikut tersimpan. Hilang saat keluar mode grafiti.
// Satu gambar saja; unggah lagi = gambar lama diganti.
const CSS = `.gd-box[hidden]{display:none}
.gd-box{position:absolute;left:8px;right:60px;top:calc(env(safe-area-inset-top,0px) + 104px);padding:8px 10px;background:rgba(24,24,27,.9);border-radius:16px;pointer-events:auto}
.gd-box .gx-row{margin:2px}.gd-box .gx-row label{width:58px}.gd-box .gx-row output{width:52px}
.gd-note{font-size:11px;opacity:.7;margin:2px 2px 6px}.gd-act{display:flex;gap:6px;margin-top:4px}.gd-act .gx-b{flex:1;height:34px}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// o = {T, group, surfs, el (akar UI grafiti), hit(e, surf), centre(), say(teks), onEdit(), look(e)}
export function createGuide(o) {
  const T = o.T, P = new Map();
  let mesh = null, sf = null, s = 0, y = 1.6, w = 1.5, ar = 1, alpha = .35, seen = true, edit = false, drag = null, pinch = null, dead = false, sizeIn = null, sizeOut = null;
  if (!(document.getElementById && document.getElementById('gd-css'))) { const st = document.createElement('style'); st.id = 'gd-css'; st.textContent = CSS; (document.head || document.body).appendChild(st); }
  const mk = (tag, cls, html, f) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; if (f) e.onclick = f; return e; };
  const file = mk('input'); file.type = 'file'; file.accept = 'image/*';
  const box = mk('div', 'gd-box');
  o.el.append(box);

  function draw() {
    box.hidden = !edit;
    if (mesh) mesh.visible = seen;
  }
  function place() {
    if (!mesh) return;
    s = clamp(s, 0, sf.len); y = clamp(y, 0, sf.h);
    mesh.position.set(sf.ox + sf.ux * s + sf.nx * .006, y, sf.oz + sf.uz * s + sf.nz * .006);   // v77: hampir rata tembok (dulu 6 cm = bergeser bila dilihat dari samping)
    mesh.rotation.y = Math.atan2(sf.nx, sf.nz); mesh.scale.set(w, w * ar, 1);
  }
  function resize(v) { w = clamp(v, .2, 100); place(); if (sizeIn) { if (w * 100 > +sizeIn.max) sizeIn.max = Math.ceil(w * 100); sizeIn.value = Math.round(w * 100); sizeOut.textContent = w >= 10 ? w.toFixed(1) + ' m' : Math.round(w * 100) + ' cm'; } }
  function row(label, min, max, val, fmt, set) {
    const r = mk('div', 'gx-row'), inp = mk('input'), out = mk('output', '', fmt(val));
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = 1; inp.value = val; inp.oninput = () => { set(+inp.value); out.textContent = fmt(+inp.value); };
    r.append(mk('label', '', label), inp, out); box.append(r); return [inp, out];
  }
  function build() {
    box.textContent = '';
    box.append(mk('div', 'gd-note', '*gambar hanya untuk panduan, tidak ikut tersimpan'));
    row('Opasitas', 1, 50, Math.round(alpha * 100), v => v + '%', v => { alpha = v / 100; if (mesh) mesh.material.opacity = alpha; });
    [sizeIn, sizeOut] = row('Ukuran', 20, Math.max(3000, Math.ceil(w * 100)), Math.round(w * 100), v => v >= 1000 ? (v / 100).toFixed(1) + ' m' : v + ' cm', v => { w = v / 100; place(); });   // v72: panduan boleh lebih besar dari tembok (dulu maks 6 m)
    const act = mk('div', 'gd-act'); act.append(mk('button', 'gx-b', 'Ganti gambar', () => file.click()), mk('button', 'gx-b', 'Selesai', () => setEdit(false))); box.append(act);
  }
  function setEdit(on) {
    on = !!(on && mesh); if (on === edit) return; edit = on; drag = pinch = null; P.clear();
    if (on) { seen = true; o.onEdit(); build(); o.say('Geser gambar untuk memindah · dua jari untuk memperbesar'); }
    draw();
  }
  function drop() { if (!mesh) return; o.group.remove(mesh); mesh.material.map.dispose(); mesh.material.dispose(); mesh.geometry.dispose(); mesh = null; }
  function setImage(img) {
    const k = Math.min(1, 1024 / Math.max(img.width, img.height)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k)); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const tx = new T.CanvasTexture(cv); tx.colorSpace = T.SRGBColorSpace;
    drop(); ar = cv.height / cv.width; w = Math.min(1.5, 1.6 / ar);
    const c = o.centre(); sf = c.sf; s = c.s; y = c.y;
    mesh = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: tx, transparent: true, opacity: alpha, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    mesh.renderOrder = 3.5; o.group.add(mesh); place();   // v76: di atas cat lama (3), di bawah cat baru (4)   // v73: panduan digambar DULUAN (tanpa tulis kedalaman) -> cat menimpa panduan, tetap pekat (dulu 15 = panduan di atas cat, cat tampak pudar)
    edit = false; setEdit(true);
  }
  file.onchange = () => {
    const f = file.files && file.files[0]; file.value = ''; if (!f) return;
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); if (!dead) setImage(img); };
    img.onerror = () => { URL.revokeObjectURL(url); o.say('Gambar tidak bisa dibuka.'); };
    img.src = url;
  };
  const span = () => { const [a, b] = [...P.values()]; return Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])); };
  draw();
  return {
    setEdit, editing: () => edit, has: () => !!mesh, seen: () => seen,
    press() { if (!mesh) file.click(); else setEdit(!edit); },        // tombol Panduan di menu
    eye() { seen = !seen; if (!seen) setEdit(false); draw(); },
    down(e) {                                   // true = sentuhan dipakai panduan (tidak melukis)
      if (!edit) return false;
      P.set(e.pointerId, [e.clientX, e.clientY]);
      if (P.size === 2) { drag = null; o.look(null); pinch = { d: span(), w }; return true; }
      if (P.size > 2) return true;
      let best = null, on = null;
      o.surfs.forEach(f => { const h = o.hit(e, f); if (h && (!best || h.t < best.t)) { best = h; on = f; } });
      const gh = o.hit(e, sf);
      if (gh && Math.abs(gh.s - s) <= w / 2 && Math.abs(gh.y - y) <= w * ar / 2 && (!best || gh.t <= best.t + .01)) drag = { id: e.pointerId, ds: s - gh.s, dy: y - gh.y };
      else o.look(e);                           // di luar gambar = menoleh
      return true;
    },
    move(e) {
      if (!edit || !P.has(e.pointerId)) return false;
      P.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch) { if (P.size >= 2) resize(pinch.w * span() / pinch.d); return true; }
      if (!drag || drag.id !== e.pointerId) return false;
      let best = null, on = null;
      o.surfs.forEach(f => { const h = o.hit(e, f); if (h && (!best || h.t < best.t)) { best = h; on = f; } });
      if (best) { sf = on; s = best.s + drag.ds; y = best.y + drag.dy; place(); }
      return true;
    },
    up(e) {
      if (!P.delete(e.pointerId)) return false;
      if (P.size < 2) pinch = null;
      if (drag && drag.id === e.pointerId) drag = null;
      return false;
    },
    destroy() { dead = true; drop(); box.remove(); }
  };
}
