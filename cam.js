// cam.js - aplikasi Kamera di HP: viewfinder = sebagian kanvas game, joystick tetap aktif, potret/lanskap, selfie, simpan/hapus.
const CSS = `.pc{position:fixed;inset:0;z-index:40;pointer-events:none;font:600 12px Inter,system-ui,sans-serif}
.pc-vf{position:absolute;box-sizing:content-box;margin:-9px 0 0 -9px;border:9px solid #16161a;outline:1px solid #55555f;border-radius:30px;pointer-events:auto;touch-action:none}
.pc-bar{position:absolute;right:12px;bottom:calc(26px + env(safe-area-inset-bottom,0px));display:flex;align-items:center;gap:10px;pointer-events:auto}
.pc-bar button{width:50px;height:50px;border-radius:50%;border:1px solid rgba(255,255,255,.25);background:rgba(30,30,34,.9);color:#fff;font:600 11px Inter,system-ui,sans-serif;padding:0}
.pc-bar .pc-shot{width:70px;height:70px;background:#fff;border:5px solid #8a8a92}
.pc-prev{position:fixed;inset:0;z-index:60;background:#0b0b0d;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:16px;pointer-events:auto}
.pc-prev img{max-width:100%;max-height:76%;border-radius:14px}.pc-prev div{display:flex;gap:12px}
.pc-prev button{border:1px solid rgba(255,255,255,.3);border-radius:999px;padding:12px 28px;background:none;color:#fff;font:600 14px Inter,system-ui,sans-serif}.pc-prev .ok{background:#faf9f7;color:#111}
@media (orientation:landscape){.pc-bar{flex-direction:column;bottom:auto;top:50%;transform:translateY(-50%)}}
body.incam .hud-top,body.incam #prompt,body.incam #bAct{display:none!important}
body.incam #joy{transform:scale(.6);transform-origin:left bottom;z-index:45}`;
export function createPhoneCam(c) {
  const C = { active: false }; let root, vf, prev, wide = false, selfie = false, shot = false, drag = null, rect = null, W = 0, H = 0;
  const el = (tag, cls, txt, f) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; if (f) e.onclick = f; return e; };
  function layout() {
    W = innerWidth; H = innerHeight; let x, y, w, h;
    if (W < H) {                                     // HP asli tegak
      if (wide) { w = W - 24; h = w / 1.6; x = 12; y = Math.max(20, (H - 130 - h) / 2); }
      else { h = H - 165; w = Math.min(W * .78, h * .6); x = (W - w) / 2; y = 20; }
    } else {                                         // HP asli mendatar
      h = H - 32; w = wide ? Math.min(W - 200, h * 1.8) : h * .6; if (wide) h = w / 1.8; x = (W - w) / 2 + 10; y = (H - h) / 2;
    }
    rect = { x, y, w, h }; Object.assign(vf.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  }
  C.open = () => {
    if (C.active) return; C.active = true; shot = false;
    if (!document.getElementById('pc-css')) { const s = el('style'); s.id = 'pc-css'; s.textContent = CSS; document.head.appendChild(s); }
    root = el('div', 'pc'); vf = el('div', 'pc-vf'); const bar = el('div', 'pc-bar');
    const mode = el('button', '', wide ? 'Potret' : 'Lebar', () => { wide = !wide; mode.textContent = wide ? 'Potret' : 'Lebar'; layout(); });
    const flip = el('button', '', 'Selfie', () => { selfie = !selfie; flip.textContent = selfie ? 'Depan' : 'Selfie'; });
    flip.textContent = selfie ? 'Depan' : 'Selfie';
    const snap = el('button', 'pc-shot', '', () => { shot = true; }); snap.setAttribute('aria-label', 'Jepret');
    bar.append(el('button', '', '✕', C.close), mode, flip, snap);
    vf.onpointerdown = e => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; vf.setPointerCapture(e.pointerId); };
    vf.onpointermove = e => { if (!drag || e.pointerId !== drag.id) return; const cm = c.getCam(); cm.yaw += (e.clientX - drag.x) * .006; cm.pitch = Math.max(-1, Math.min(1, cm.pitch - (e.clientY - drag.y) * .004)); drag.x = e.clientX; drag.y = e.clientY; };
    vf.onpointerup = vf.onpointercancel = () => { drag = null; };
    root.append(vf, bar); document.body.appendChild(root); document.body.classList.add('incam'); c.getCam().pitch = 0; addEventListener('resize', layout); layout();
  };
  C.close = () => {
    if (!C.active) return; C.active = false; root.remove(); if (prev) { prev.remove(); prev = null; }
    document.body.classList.remove('incam'); removeEventListener('resize', layout); c.restore();
  };
  function preview(cv) {
    cv.toBlob(blob => {
      if (!blob || !C.active) return; const url = URL.createObjectURL(blob); try { window.ftrEvent && window.ftrEvent('foto_ambil', ''); } catch (e) { }
      prev = el('div', 'pc-prev'); const img = el('img'); img.src = url; const row = el('div');
      const done = () => { prev.remove(); prev = null; setTimeout(() => URL.revokeObjectURL(url), 4000); };
      row.append(el('button', '', 'Hapus', done), el('button', 'ok', 'Simpan', () => { const a = el('a'); a.href = url; a.download = 'fvcktherules-' + Date.now() + '.jpg'; document.body.appendChild(a); a.click(); a.remove(); done(); c.toast('Foto disimpan ke perangkat'); }));
      prev.append(img, row); document.body.appendChild(prev);
    }, 'image/jpeg', .92);
  }
  C.render = () => {
    const R = c.renderer, cam = c.camera, pl = c.getPl(), PM = c.getPM(), cm = c.getCam(), scene = c.getScene();
    const cp = Math.cos(cm.pitch), f = [Math.sin(cm.yaw) * cp, Math.sin(cm.pitch), -Math.cos(cm.yaw) * cp];
    pl.ry = Math.atan2(Math.sin(cm.yaw), -Math.cos(cm.yaw)); PM.g.position.set(pl.x, 0, pl.z); PM.g.rotation.y = pl.ry; PM.g.visible = selfie; c.animHuman(PM, pl.walk, pl.moving);
    if (selfie) { cam.position.set(pl.x + f[0] * 1.15, 1.55 + f[1] * 1.15, pl.z + f[2] * 1.15); cam.lookAt(pl.x, 1.45, pl.z); }
    else { const x = pl.x + f[0] * .15, z = pl.z + f[2] * .15; cam.position.set(x, 1.6, z); cam.lookAt(x + f[0], 1.6 + f[1], z + f[2]); }
    cam.aspect = rect.w / rect.h; cam.fov = wide ? 64 : selfie ? 60 : 70; cam.updateProjectionMatrix(); c.before();
    const y = H - rect.y - rect.h, old = R.getClearColor(c.color()).getHex(), a = R.getClearAlpha();
    R.setClearColor(0x0b0b0d, 1); R.clear(); R.setViewport(rect.x, y, rect.w, rect.h); R.setScissor(rect.x, y, rect.w, rect.h); R.setScissorTest(true); R.render(scene, cam);
    if (shot && !prev) { shot = false; const src = R.domElement, k = src.width / W, out = document.createElement('canvas'); out.width = Math.round(rect.w * k); out.height = Math.round(rect.h * k); out.getContext('2d').drawImage(src, rect.x * k, rect.y * k, rect.w * k, rect.h * k, 0, 0, out.width, out.height); preview(out); }
    R.setScissorTest(false); R.setViewport(0, 0, W, H); R.setClearColor(old, a);
  };
  return C;
}
