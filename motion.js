// motion.js — GERAK HP: menoleh dengan memutar HP, jalan dengan melangkah sungguhan.
// v69: Cara utama 'hp' = SENSOR (tanpa kamera): giroskop/orientasi untuk menoleh + deteksi langkah DENGAN ARAH
//   (percepatan HP diubah ke arah dunia, dijumlahkan sepanjang langkah -> maju / mundur / geser kiri / kanan).
// Cara 'ar' (pilihan, HP Android dengan ARCore): WebXR immersive-ar: posisi & arah HP dilacak di ruang nyata (6DoF).
//   Sesi AR hanya dipakai sebagai SENSOR: game tetap menentukan kamera; saat menggambar, rig kamera XR dikoreksi
//   (rig = kamera game x invers pose HP) sehingga yang tampil = kamera game persis (latar game menutup kamera HP).
// Hasil per frame: read() -> { dyaw, pitch, fwd, right } (radian & meter, relatif arah hadap saat ini).
// Konvensi yaw sama dengan game: maju = (sin yaw, -cos yaw), kanan = (cos yaw, sin yaw).
export const MOVES = {
  analog: { title: 'Analog', sub: 'Joystick di layar untuk jalan, geser layar untuk menoleh.' },
  hp: { title: 'Gerak HP', sub: 'Putar HP untuk menoleh & membidik (giroskop). Maju, mundur, kiri, kanan pakai analog seperti biasa. Tanpa kamera, semua HP.' },
  ar: { title: 'Gerak HP Presisi (AR)', sub: 'Pakai kamera (ARCore): menoleh & jalan sungguhan dilacak persis, analog tetap bisa. Hanya HP Android yang mendukung.' } };
export const isHP = k => k === 'hp' || k === 'ar';
const KEY = 'fvck.move';
export const savedMove = () => { try { const v = localStorage.getItem(KEY); return isHP(v) ? v : 'analog'; } catch { return 'analog'; } };
export const saveMove = m => { try { localStorage.setItem(KEY, isHP(m) ? m : 'analog'); } catch { } };
// v70: pengali jarak langkah. Dunia game = meter asli tapi luas, jadi 1 m jalan sungguhan = GAIN m di game (AR maupun sensor). Bawaan 3x.
export const GAINS = [1, 2, 3, 4];
let gainV = (() => { try { const g = +localStorage.getItem('fvck.moveGain'); return GAINS.includes(g) ? g : 3; } catch { return 3; } })();
export const savedGain = () => gainV;
export const saveGain = g => { if (!GAINS.includes(g)) return; gainV = g; try { localStorage.setItem('fvck.moveGain', String(g)); } catch { } };
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));

export function createMotion({ THREE, renderer, canvas, toast = () => { } }) {
  const M = { kind: null, running: false, starting: false, steps: false };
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
  // R = matriks orientasi HP (perangkat -> dunia: timur, utara, atas), h = arah hadap kamera belakang HP.
  let devYaw = null, head = 0, R = null, stepLast = 0, gBase = 9.81, grav = null, vE = 0, vN = 0, tMot = 0;
  let pHist = [], pend = null, walkUntil = 0;   // v71: riwayat kemiringan (tolak 'langkah' saat HP dimiringkan) + konfirmasi jalan
  let stepQ = { f: 0, r: 0 };                                     // sisa langkah (meter, relatif arah hadap) yang dialirkan halus
  const onOri = e => {
    if (e.alpha == null || e.beta == null) return; const d = Math.PI / 180, a = e.alpha * d, b = e.beta * d, g = (e.gamma || 0) * d;
    const sA = Math.sin(a), cA = Math.cos(a), sB = Math.sin(b), cB = Math.cos(b), sG = Math.sin(g), cG = Math.cos(g);
    R = [cA * cG - sA * sB * sG, -cB * sA, cG * sA * sB + cA * sG, cG * sA + cA * sB * sG, cA * cB, sA * sG - cA * cG * sB, -cB * sG, sB, cB * cG];
    const x = -R[2], y = -R[5], z = -R[8];                                               // arah kamera belakang HP (timur, utara, atas)
    const h = Math.atan2(x, y); pitch = Math.asin(Math.max(-1, Math.min(1, z))); head = h;
    const tn = performance.now(); pHist.push([tn, pitch]); while (pHist.length && tn - pHist[0][0] > 400) pHist.shift();
    if (devYaw != null) acc.dyaw += wrapA(h - devYaw); devYaw = h;
  };
  /* v70 LANGKAH (lebih presisi):
     1. Hanya guncangan VERTIKAL dunia (percepatan diputar dengan orientasi HP) yang dihitung: memutar / menggoyang HP saat menoleh
        tidak lagi terbaca sebagai langkah. Sinyal dihaluskan (~40 ms), langkah = puncak lalu turun (ambang menyesuaikan kekuatan langkah).
     2. Panjang langkah ikut irama: langkah cepat = lebih panjang (~0,5-0,78 m), dan pergerakan dialirkan sesuai irama jalan
        sehingga terasa jalan terus, bukan meloncat-loncat.
     3. Arah (maju/mundur/geser) dari percepatan mendatar dibanding arah hadap; arah baru dipakai bila jelas sekali atau 2 langkah
        berturut-turut sama (tidak bolak-balik). Ragu-ragu = arah sebelumnya (awalnya maju). */
  let vf = 0, phase = 0, peak = 0, ampAvg = 2.2, stepIv = .55, dirHold = 'f', lastVote = 'f', flow = 1.4;
  const onMot = e => {
    const ag = e.accelerationIncludingGravity; if (!ag || ag.x == null) return; const now = performance.now();
    const dt = tMot ? Math.min(.1, (now - tMot) / 1000) : .016; tMot = now;
    let la = e.acceleration && e.acceleration.x != null ? [e.acceleration.x, e.acceleration.y || 0, e.acceleration.z || 0] : null;
    if (!la) { grav = grav ? grav.map((g, i) => g + ([ag.x, ag.y, ag.z][i] - g) * .08) : [ag.x, ag.y, ag.z]; la = [ag.x - grav[0], ag.y - grav[1], ag.z - grav[2]]; }
    if (R) { const wE = R[0] * la[0] + R[1] * la[1] + R[2] * la[2], wN = R[3] * la[0] + R[4] * la[1] + R[5] * la[2], k = Math.exp(-dt / .5);
      vE = (vE + wE * dt) * k; vN = (vN + wN * dt) * k; }
    const up = R ? R[6] * ag.x + R[7] * ag.y + R[8] * ag.z : Math.hypot(ag.x, ag.y, ag.z);   // komponen vertikal dunia (atau besar total bila orientasi belum ada)
    gBase += (up - gBase) * .01; const vert = up - gBase;
    vf += (vert - vf) * (1 - Math.exp(-dt / .04));
    const thr = Math.max(.9, ampAvg * .45);
    if (phase === 0) { if (vf > thr) { phase = 1; peak = vf; } }
    else if (phase === 1) { peak = Math.max(peak, vf); if (vf < peak * .5) { phase = 2; if (now - stepLast > 250) step(now); } }
    else if (vf < 0) phase = 0;
  };
  /* v71: gerakan tangan (mengangkat / menurunkan / memiringkan HP saat membidik grafiti) juga menghasilkan guncangan vertikal.
     (1) ditolak bila kemiringan HP berubah > ~8 derajat dalam 0,35 dtk terakhir; (2) jalan baru dihitung setelah 2 langkah berirama
     (jeda 0,25-1,3 dtk): langkah pertama ditahan dulu, ikut dijalankan begitu langkah kedua datang; satu guncangan saja = tidak maju. */
  function step(now) {
    let pMin = 9, pMax = -9; for (const [t, p] of pHist) if (now - t < 350) { if (p < pMin) pMin = p; if (p > pMax) pMax = p; }
    if (pMax - pMin > .14) { pend = null; walkUntil = 0; stepLast = now; vE *= .3; vN *= .3; return; }
    const d = stepCore(now);
    if (now < walkUntil) { stepQ.f += d.f; stepQ.r += d.r; walkUntil = now + 1300; return; }
    if (pend && now - pend.t > 250 && now - pend.t < 1300) { stepQ.f += pend.d.f + d.f; stepQ.r += pend.d.r + d.r; pend = null; walkUntil = now + 1300; return; }
    pend = { t: now, d };
  }
  function stepCore(now) {
    const iv = (now - stepLast) / 1000; stepLast = now; if (iv < 2) stepIv += (Math.min(1.2, Math.max(.28, iv)) - stepIv) * .35;
    ampAvg += (Math.min(6, peak) - ampAvg) * .2;
    const len = Math.max(.5, Math.min(.78, .4 + .13 / stepIv)); flow = Math.max(.8, Math.min(2.2, len / stepIv * 1.15));
    const fE = Math.sin(head), fN = Math.cos(head), lf = vE * fE + vN * fN, lr = vE * fN - vN * fE, T = .1;
    let vote = 'f', mag = 0;
    if (Math.abs(lr) > T && Math.abs(lr) > Math.abs(lf) * 1.4) { vote = lr > 0 ? 'r' : 'l'; mag = Math.abs(lr); }
    else if (lf < -T) { vote = 'b'; mag = -lf; }
    else if (lf > T) { vote = 'f'; mag = lf; }
    else vote = dirHold;                                                         // ragu-ragu: arah sebelumnya
    if (vote !== dirHold && (mag > 2 * T || vote === lastVote)) dirHold = vote; lastVote = vote;
    vE *= .3; vN *= .3;
    return dirHold === 'f' ? { f: len, r: 0 } : dirHold === 'b' ? { f: -len * .8, r: 0 } : { f: 0, r: (dirHold === 'r' ? 1 : -1) * len * .7 };
  }
  async function startSensor() {
    const DOE = window.DeviceOrientationEvent, DME = window.DeviceMotionEvent;
    try { if (DOE && DOE.requestPermission && (await DOE.requestPermission()) !== 'granted') return false; } catch { return false; }
    try { if (DME && DME.requestPermission) await DME.requestPermission(); } catch { }
    if (!DOE) return false;
    /* v72: mode 'hp' = giroskop untuk menoleh saja; maju/mundur/geser pakai analog. Deteksi langkah (M.steps) dimatikan bawaan. */
    devYaw = null; R = null; grav = null; vE = vN = 0; tMot = 0; stepQ = { f: 0, r: 0 }; pHist = []; pend = null; walkUntil = 0; vf = 0; phase = 0; dirHold = lastVote = 'f'; gBase = 9.81; addEventListener('deviceorientation', onOri); if (M.steps) addEventListener('devicemotion', onMot); return true;
  }
  const stopSensor = () => { removeEventListener('deviceorientation', onOri); removeEventListener('devicemotion', onMot); };

  // ---------- publik ----------
  M.start = async (cb, want = 'sensor') => {        // panggil dari klik (izin sensor / sesi AR butuh gestur). want: 'sensor' | 'ar'
    if (M.running || M.starting) return M.running; M.starting = true; onEnd = cb || null; acc = { dyaw: 0, fwd: 0, right: 0 }; last = null;
    try {
      if (want === 'ar') { if (await startAR()) { M.kind = 'ar'; M.running = true; return true; } toast('AR tidak tersedia di HP ini: dipakai Gerak HP (giroskop + langkah).'); }
      if (await startSensor()) { M.kind = 'sensor'; M.running = true; return true; }
      toast('Sensor gerak HP tidak tersedia.'); return false;
    } finally { M.starting = false; }
  };
  M.stop = async () => { const k = M.kind; M.running = false; M.kind = null; stopSensor(); if (k === 'ar' && session) { const s = session; session = null; try { await s.end(); } catch { } } };
  M.frame = xrFrame => { if (M.running && M.kind === 'ar' && session) arPose(xrFrame); };   // panggil tiap frame dari setAnimationLoop
  M.read = () => {                 // ambil & kosongkan akumulasi sejak frame lalu
    const r = { dyaw: acc.dyaw, pitch, fwd: acc.fwd, right: acc.right };
    const now = performance.now(), dtR = Math.min(.1, (now - (M.tRead || now)) / 1000); M.tRead = now;
    if (M.kind === 'sensor') { const q = Math.hypot(stepQ.f, stepQ.r); if (q > 1e-4) { const k = Math.min(1, flow * dtR / q); r.fwd += stepQ.f * k; r.right += stepQ.r * k; stepQ.f -= stepQ.f * k; stepQ.r -= stepQ.r * k; } }   // langkah dialirkan sesuai irama jalan (tidak bergantung FPS)
    r.fwd *= gainV; r.right *= gainV; acc = { dyaw: 0, fwd: 0, right: 0 }; return r;
  };
  M.presenting = () => !!(session && renderer.xr && renderer.xr.isPresenting);
  return M;
}
