// djscreen.js — video YouTube di layar DJ SET (area VIP).
// Iframe YouTube tidak bisa jadi tekstur WebGL, jadi iframe diletakkan DI BELAKANG kanvas 3D dan mesh layar "melubangi" kanvas (alpha 0):
// karakter, speaker & kabel lampu tetap tampil di depan video. Pemutar ini selalu bisu; suara tetap dari pemutar musik utama (music.js).
/* v2: YouTube menampilkan judul + tombol (jeda, bagikan, logo) beberapa detik setiap kali video mulai / dilompati. Selama itu video tetap berjalan tertutup kanvas
   (layar menampilkan kartu lagu) dan baru dibuka setelah tombolnya hilang. Sesudah terbuka, menit disamakan lewat kecepatan putar, bukan lompatan. */
const HOLD = 4500, JUMP = 12;                            // ms bersih sebelum layar dibuka; selisih (dtk) yang terpaksa dilompati
export const VW = 480, VH = 270;                         // ukuran iframe (px CSS); kecil = YouTube memilih resolusi ringan

// matrix3d (urutan kolom): piksel iframe -> bidang mesh (w x h meter) -> kamera -> piksel layar
export function cssMatrix(T, mesh, cam, w, h, W, H) {
  const m = new T.Matrix4().set(W / 2, 0, 0, W / 2, 0, -H / 2, 0, H / 2, 0, 0, 1, 0, 0, 0, 0, 1)
    .multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse).multiply(mesh.matrixWorld)
    .multiply(new T.Matrix4().set(w / VW, 0, 0, -w / 2, 0, -h / VH, 0, h / 2, 0, 0, 1, 0, 0, 0, 0, 1));
  const e = m.elements; e[2] = 0; e[6] = 0; e[10] = 1; e[14] = 0;   // kedalaman tidak dipakai CSS (baris z netral supaya matriks tidak singular)
  return e;
}

export function createDJScreen({ T, cv, mesh, w, h, onLive = () => { } }) {
  let box = null, player = null, ready = false, song = null, skew = 0, on = false, live = false, vid = '', lead = .3, lastSync = 0, timer = 0, making = false, bad = '', playing = false, openAt = 0, jumps = 0, rate = 1;
  const v = new T.Vector3(), fr = new T.Frustum(), pm = new T.Matrix4(); mesh.visible = false; if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  const key = s => s ? s.id + s.v : '';
  const target = () => Math.max(0, (Date.now() + skew - song.at) / 1000);
  const setRate = r => { if (r === rate) return; rate = r; try { player.setPlaybackRate(r); } catch (e) { } };
  const hold = () => { openAt = Date.now() + HOLD; setLive(false); };
  const stop = () => { playing = false; setLive(false); };
  const started = () => { if (playing) return; playing = true; jumps = 0; hold(); drift(); };
  const setLive = b => { if (b === live) return; live = b; mesh.visible = b; onLive(b); };
  function make() {
    if (player || making || !on || !song) return;
    if (!(window.YT && window.YT.Player)) { if (!document.querySelector('script[src*="youtube.com/iframe_api"]')) { const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; document.head.appendChild(s); } return; }
    making = true;
    box = document.createElement('div'); box.id = 'djScreen'; box.setAttribute('aria-hidden', 'true'); box.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;visibility:hidden';
    box.innerHTML = `<div style="position:absolute;left:0;top:0;width:${VW}px;height:${VH}px;transform-origin:0 0;background:#000;will-change:transform"><div></div></div>`;
    cv.parentNode.insertBefore(box, cv); cv.style.background = 'transparent';
    vid = song.v;
    player = new window.YT.Player(box.firstChild.firstChild, { width: VW, height: VH, videoId: vid, playerVars: { autoplay: 1, mute: 1, playsinline: 1, controls: 0, rel: 0, disablekb: 1, fs: 0, iv_load_policy: 3, start: Math.floor(target()) }, events: {
      onReady: () => { ready = true; try { const f = player.getIframe(); f.tabIndex = -1; f.style.border = '0'; f.style.display = 'block'; } catch (e) { } vid === (song && song.v) || (vid = ''); apply(); },
      onStateChange: e => { if (e.data === 1) { if (on && song && vid === song.v) started(); else apply(); } else if (e.data !== 3) stop(); },
      onError: () => { bad = key(song); stop(); } } });
  }
  // samakan menit dengan suara; "lead" belajar dari sisa selisih (jeda memuat sesudah seek)
  function drift() {
    try { if (!playing || Date.now() - lastSync < 2500 || player.getPlayerState() !== 1) return; const t = target(), d = player.getDuration(); if (d > 5 && t >= d - 1) { player.pauseVideo(); stop(); return; }
      const off = t - player.getCurrentTime(), a = Math.abs(off);
      if (a > JUMP || (!live && a > 1.5 && jumps < 2)) { if (a < 3) lead = Math.max(0, Math.min(2.5, lead + off)); jumps++; lastSync = Date.now(); setRate(1); player.seekTo(t + lead, true); hold(); return; }
      setRate(a > .7 || (rate !== 1 && a > .3) ? (off > 0 ? (a > 3 ? 1.5 : 1.25) : (a > 3 ? .5 : .75)) : 1); } catch (e) { }
  }
  function apply() {
    const want = on && song && bad !== key(song);
    if (!player) { if (want) make(); return; } if (!ready) return;
    try {
      if (!want) { stop(); if (player.getPlayerState() !== 2) player.pauseVideo(); return; }
      player.mute();
      if (vid !== song.v) { stop(); setRate(1); vid = song.v; player.loadVideoById(vid, target()); return; }
      const s = player.getPlayerState(), d = player.getDuration(); if (d > 5 && target() >= d - 1) { stop(); return; }
      if (s === 1) { started(); drift(); } else if (s !== 3) { player.seekTo(target() + lead, true); player.playVideo(); }
    } catch (e) { }
  }
  const tick = () => { clearInterval(timer); timer = on ? setInterval(apply, 1500) : 0; };
  return {
    get live() { return live; },
    setSong(s, sk) { skew = sk || 0; const k = key(song); song = s && s.v ? { id: s.id, v: s.v, at: s.at } : null; if (key(song) !== k) { stop(); apply(); } },
    setOn(b) { b = !!b; if (b === on) return; on = b; tick(); apply(); },
    frame(cam) {                                         // dipanggil sesudah render: iframe mengikuti sudut kamera
      if (!box) return; if (!playing) { if (box.style.visibility !== 'hidden') box.style.visibility = 'hidden'; return; }
      if (!live && Date.now() >= openAt) setLive(true);   // tombol YouTube sudah hilang: buka layar
      const front = v.copy(cam.position).applyMatrix4(pm.copy(mesh.matrixWorld).invert()).z > .05, see = front && fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).intersectsObject(mesh);
      const vis = see ? 'visible' : 'hidden'; if (box.style.visibility !== vis) box.style.visibility = vis; if (!see) return;
      box.firstChild.style.transform = 'matrix3d(' + Array.from(cssMatrix(T, mesh, cam, w, h, cv.clientWidth, cv.clientHeight), n => +n.toFixed(7)).join(',') + ')';
    },
  };
}
