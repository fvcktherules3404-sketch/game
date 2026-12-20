// motion.js — GERAK HP: menoleh dengan memutar HP, jalan dengan melangkah sungguhan.
// Cara 1 (utama): WebXR immersive-ar (ARCore, Chrome Android): posisi & arah HP dilacak di ruang nyata (6DoF).
//   Sesi AR hanya dipakai sebagai SENSOR: game tetap menentukan kamera; saat menggambar, rig kamera XR dikoreksi
//   (rig = kamera game x invers pose HP) sehingga yang tampil = kamera game persis (latar game menutup kamera HP).
// Cara 2 (cadangan, HP tanpa AR / iPhone): deviceorientation (menoleh) + deteksi langkah dari devicemotion (maju).
// Hasil per frame: read() -> { dyaw, pitch, fwd, right } (radian & meter, relatif arah hadap saat ini).
// Konvensi yaw sama dengan game: maju = (sin yaw, -cos yaw), kanan = (cos yaw, sin yaw).
export const MOVES = {
  analog: { title: 'Analog', sub: 'Joystick di layar untuk jalan, geser layar untuk menoleh.' },
  hp: { title: 'Gerak HP', sub: 'Putar HP untuk menoleh, melangkah sungguhan untuk maju, mundur, dan ke samping (mirip VR).' } };
const KEY = 'fvck.move';
export const savedMove = () => { try { return localStorage.getItem(KEY) === 'hp' ? 'hp' : 'analog'; } catch { return 'analog'; } };
export const saveMove = m => { try { localStorage.setItem(KEY, m === 'hp' ? 'hp' : 'analog'); } catch { } };
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createMotion({ THREE, renderer, canvas, toast = () => { } }) {
  const M = { kind: null, running: false, starting: false };
  let yaw0 = null, last = null, pitch = 0, acc = { dyaw: 0, fwd: 0, right: 0 }, onEnd = null;
  // ---------- AR ----------
  let session = null, proxy = null, rig = null, Pinv = null, origRender = null;
  const wrapRender = () => {
    if (origRender || !THREE) return; origRender = renderer.render.bind(renderer);
    proxy = new THREE.PerspectiveCamera(); rig = new THREE.Object3D(); rig.matrixAutoUpdate = false; rig.add(proxy); Pinv = new THREE.Matrix4();
    const P = new THREE.Matrix4();
    renderer.render = (scene, camera) => {
      const xr = renderer.xr;
      if (!session || !xr.isPresenting || !camera || !camera.isPerspectiveCamera || camera === proxy) return origRender(scene, camera);
      const fr = xr.getFrame && xr.getFrame(), ref = xr.getReferenceSpace && xr.getReferenceSpace(), pose = fr && ref && fr.getViewerPose(ref);
      if (!pose || !pose.views || !pose.views.length) return origRender(scene, camera);
      camera.updateMatrixWorld(); P.fromArray(pose.views[0].transform.matrix); Pinv.copy(P).invert();
      rig.matrix.multiplyMatrices(camera.matrixWorld, Pinv); rig.matrixWorld.copy(rig.matrix);
      proxy.near = camera.near; proxy.far = camera.far; return origRender(scene, proxy);
    };
  };
  const arPose = xrFrame => {
    const ref = renderer.xr.getReferenceSpace && renderer.xr.getReferenceSpace(), pose = xrFrame && ref && xrFrame.getViewerPose(ref); if (!pose) return;
    const m = pose.transform.matrix, f = [-m[8], -m[9], -m[10]], p = [m[12], m[13], m[14]], y = Math.atan2(f[0], -f[2]);
    pitch = Math.asin(Math.max(-1, Math.min(1, f[1])));
    if (last) { const dx = p[0] - last[0], dz = p[2] - last[2]; acc.dyaw += wrapA(y - last[3]); acc.fwd += dx * Math.sin(y) - dz * Math.cos(y); acc.right += dx * Math.cos(y) + dz * Math.sin(y); }
    last = [p[0], p[1], p[2], y];
  };
  async function startAR() {
    const xr = navigator.xr; if (!xr || !xr.isSessionSupported || !renderer.xr) return false;
    let ok = false; try { ok = await xr.isSessionSupported('immersive-ar'); } catch { ok = false; } if (!ok) return false;
    let s = null;
    for (const init of [{ optionalFeatures: ['dom-overlay', 'local-floor'], domOverlay: { root: document.body } }, { optionalFeatures: ['local-floor'] }]) {
      try { s = await xr.requestSession('immersive-ar', init); break; } catch { s = null; }
    }
    if (!s) return false;
    try { wrapRender(); renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local'); await renderer.xr.setSession(s); }
    catch (e) { try { await s.end(); } catch { } renderer.xr.enabled = false; return false; }
    session = s; last = null; if (canvas) canvas.style.visibility = 'hidden'; document.body.classList.add('xr-on');
    s.addEventListener('end', () => { const was = session; session = null; renderer.xr.enabled = false; if (canvas) canvas.style.visibility = ''; document.body.classList.remove('xr-on');
      if (was && M.running && M.kind === 'ar') { M.running = false; M.kind = null; onEnd && onEnd(); } });
    return true;
  }
  // ---------- sensor ----------
  let devYaw = null, stepT = 0, stepLast = 0, stepHi = false, stepQ = 0, gBase = 9.81;
  const onOri = e => {
    if (e.alpha == null || e.beta == null) return; const d = Math.PI / 180, a = e.alpha * d, b = e.beta * d, g = (e.gamma || 0) * d;
    const sA = Math.sin(a), cA = Math.cos(a), sB = Math.sin(b), cB = Math.cos(b), sG = Math.sin(g), cG = Math.cos(g);
    const x = -(cG * sA * sB + cA * sG), y = -(sA * sG - cA * cG * sB), z = -cB * cG;     // arah kamera belakang HP (timur, utara, atas)
    const h = Math.atan2(x, y); pitch = Math.asin(Math.max(-1, Math.min(1, z)));
    if (devYaw != null) acc.dyaw += wrapA(h - devYaw); devYaw = h;
  };
  const onMot = e => {
    const a = e.accelerationIncludingGravity; if (!a || a.x == null) return; const m = Math.hypot(a.x, a.y, a.z), now = performance.now();
    gBase += (m - gBase) * .02; const v = m - gBase;
    if (!stepHi && v > 1.6 && now - stepLast > 300) { stepHi = true; stepLast = now; stepQ += .62; }    // satu langkah ~62 cm
    else if (stepHi && v < .4) stepHi = false;
  };
  async function startSensor() {
    const DOE = window.DeviceOrientationEvent, DME = window.DeviceMotionEvent;
    try { if (DOE && DOE.requestPermission && (await DOE.requestPermission()) !== 'granted') return false; } catch { return false; }
    try { if (DME && DME.requestPermission) await DME.requestPermission(); } catch { }
    if (!DOE) return false;
    devYaw = null; stepQ = 0; addEventListener('deviceorientation', onOri); addEventListener('devicemotion', onMot); return true;
  }
  const stopSensor = () => { removeEventListener('deviceorientation', onOri); removeEventListener('devicemotion', onMot); };

  // ---------- publik ----------
  M.start = async (cb) => {        // panggil dari klik (izin sensor / sesi AR butuh gestur)
    if (M.running || M.starting) return M.running; M.starting = true; onEnd = cb || null; acc = { dyaw: 0, fwd: 0, right: 0 }; last = null;
    try {
      if (await startAR()) { M.kind = 'ar'; M.running = true; return true; }
      if (await startSensor()) { M.kind = 'sensor'; M.running = true; toast('AR tidak tersedia di HP ini: putar HP untuk menoleh, melangkah untuk maju.'); return true; }
      toast('Sensor gerak HP tidak tersedia.'); return false;
    } finally { M.starting = false; }
  };
  M.stop = async () => { const k = M.kind; M.running = false; M.kind = null; stopSensor(); if (k === 'ar' && session) { const s = session; session = null; try { await s.end(); } catch { } } };
  M.frame = xrFrame => { if (M.running && M.kind === 'ar' && session) arPose(xrFrame); };   // panggil tiap frame dari setAnimationLoop
  M.read = () => {                 // ambil & kosongkan akumulasi sejak frame lalu
    const r = { dyaw: acc.dyaw, pitch, fwd: acc.fwd, right: acc.right };
    if (M.kind === 'sensor' && stepQ > 0) { const s = Math.min(stepQ, .05); r.fwd += s; stepQ -= s; }   // langkah dialirkan halus (~0,4 dtk)
    acc = { dyaw: 0, fwd: 0, right: 0 }; return r;
  };
  M.presenting = () => !!(session && renderer.xr && renderer.xr.isPresenting);
  return M;
}
