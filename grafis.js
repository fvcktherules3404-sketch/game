/* grafis.js - TAMPILAN BARU (percobaan): langit, matahari siang/sore/malam, lampu jalan, kaca memantul, warna lebih hidup.
   Dipakai sama persis oleh Game Store dan City. Tidak menambah objek berat: hampir semuanya hitungan warna di shader.
   Bawaan = LAMA; yang baru lewat tombol ✨ -> BARU atau ?grafis=baru. KEMBALI KE LAMA: tombol ✨ -> LAMA, atau buka alamat dengan ?grafis=lama. Mode lama tidak menyentuh apa pun.
   MENCABUT TOTAL: lihat KEMBALIKAN-GRAFIS.md. */
const KEY = 'ftr.grafis', KEYT = 'ftr.waktu', ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
const q = new URLSearchParams(location.search);
if (/^(lama|baru)$/.test(q.get('grafis') || '')) ls(KEY, q.get('grafis'));
if (/^(auto|siang|sore|malam)$/.test(q.get('waktu') || '')) ls(KEYT, q.get('waktu'));
export const grafisBaru = () => (q.get('grafis') || ls(KEY)) === 'baru';   // bawaan: LAMA. Jadikan BARU untuk semua: ganti menjadi !== 'lama'
const mode = () => ls(KEYT) || 'auto';
export const waktu = () => { const m = mode(); if (m !== 'auto') return m; const h = new Date().getHours() + new Date().getMinutes() / 60; return h >= 6 && h < 16 ? 'siang' : h >= 16 && h < 18.4 || h >= 5.2 && h < 6 ? 'sore' : 'malam'; };

// arah matahari, warna matahari, langit atas, kaki langit, [matahari, langit(hemi), datar(ambient)], warna hemi atas/bawah, exposure, malam 0..1
const W = {
  siang: { dir: [-14, 20, 14], sun: 0xfff0d6, top: 0x2f7fd0, hor: 0xc4dff0, k: [1.75, 1.08, 1.05], hu: 0xf0f3fb, hd: 0xb8ab94, ex: 1, n: 0 },
  sore: { dir: [-21, 10.5, 15], sun: 0xffa55c, top: 0x4a5fa8, hor: 0xffc79a, k: [2.1, .92, .95], hu: 0xe0d2e8, hd: 0xb8917a, ex: 1.02, n: .45 },
  malam: { dir: [-12, 22, 12], sun: 0x9db8ff, top: 0x070d22, hor: 0x28345c, k: [.55, .72, .8], hu: 0x8c9ddb, hd: 0x54506a, ex: 1.12, n: 1 }
};

export function createGrafis(T, o = {}) {
  /* ---------- 1. shader: bekerja di semua bahan Lambert / Standard / Phong ---------- */
  const HP = matchMedia('(pointer:coarse)').matches;   // HP: jalur ringan (hitungan per piksel jauh lebih sedikit)
  const A = new Float32Array(4), B = new Float32Array(4), SKY = new Float32Array(4), L = new Float32Array(32);   // A = malam, basah, jumlah lampu, - · B = gelap di kaki tembok, noda, kaca, hemat
  A[2] = 6;
  const PARS = `
uniform vec4 gA; uniform vec4 gB; uniform vec4 gSky; uniform vec4 gL[8];${HP ? '' : `
float gHash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float gNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(gHash(i), gHash(i + vec2(1., 0.)), f.x), mix(gHash(i + vec2(0., 1.)), gHash(i + vec2(1.)), f.x), f.y); }`}`;
  const BODY = HP ? `
{ vec3 gD = diffuseColor.rgb; float gNy = dot(normal, viewMatrix[1].xyz), gY = cameraPosition.y - dot(vViewPosition, viewMatrix[1].xyz);
#ifdef TONE_MAPPING
  float gWall = step(abs(gNy), .5), gRG = gD.g / max(gD.r, .01), gGB = gD.b / max(gD.g, .01);
  outgoingLight *= 1. - gB.x * gWall * max(0., 1. - max(gY, 0.) * .55);
  outgoingLight = mix(outgoingLight, gSky.rgb, gWall * gB.z * step(1.2, gRG) * step(.7, gGB) * step(gGB, 1.6) * .4);
  outgoingLight += gD * vec3(1., .82, .58) * step(.22, gD.r) * step(.57, gRG) * step(gRG, 1.) * step(gGB, .6) * gWall * gA.x * .95;
  vec3 gLc = vec3(1., .74, .43);
#else
  outgoingLight *= vec3(1.) + gSky.w * vec3(.36, .46, .56);
  vec3 gLc = vec3(1., .94, .86);
#endif
  if (gA.x > .01) { vec3 gW = cameraPosition - vViewPosition * mat3(viewMatrix), a = gL[0].xyz - gW, b = gL[1].xyz - gW, c = gL[2].xyz - gW;
    vec3 r2 = vec3(dot(a, a), dot(b, b), dot(c, c)), nl = max(vec3(dot(normal, mat3(viewMatrix) * a), dot(normal, mat3(viewMatrix) * b), dot(normal, mat3(viewMatrix) * c)) * inversesqrt(r2) * .8 + .2, 0.);
    outgoingLight += gD * gLc * dot(nl, vec3(gL[0].w, gL[1].w, gL[2].w) / (1. + r2 * .075)) * 2.4 * gA.x; }
}
#include <opaque_fragment>` : `
#ifdef TONE_MAPPING
{ mat3 gR = mat3(viewMatrix); vec3 gW = cameraPosition - vViewPosition * gR, gN = normalize(normal * gR), gV = normalize(vViewPosition * gR), gD = diffuseColor.rgb;
  float gUp = smoothstep(.7, .95, gN.y), gWall = 1. - smoothstep(.3, .6, abs(gN.y));
  vec2 gP = mix(vec2(gW.x + gW.z, gW.y), gW.xz, gUp);
  float gn = gB.w > .5 ? .5 : gNoise(gP * .31) * .6 + gNoise(gP * 1.9) * .4;
  outgoingLight *= (1. - gB.x * gWall * exp(-max(gW.y, 0.) * 1.5)) * (1. - gB.y * (gn - .3) * max(gUp, gWall));
  // kaca kebiruan memantulkan langit
  float gGl = gWall * gB.z * smoothstep(1.12, 1.35, gD.g / max(gD.r, .01)) * smoothstep(1.12, 1.35, gD.b / max(gD.r, .01)) * smoothstep(.62, .8, gD.b / max(gD.g, .01)) * (1. - smoothstep(1.45, 1.8, gD.b / max(gD.g, .01)));
  float gFr = .22 + .7 * pow(1. - max(dot(gN, gV), 0.), 3.);
  outgoingLight = mix(outgoingLight, gSky.rgb * (.75 + .5 * smoothstep(.45, .55, fract((gW.x + gW.z) * .11 - gW.y * .16))), gGl * gFr);
  // jendela & papan kuning menyala saat gelap
  float gHot = step(.22, gD.r) * smoothstep(.52, .62, gD.g / max(gD.r, .01)) * (1. - smoothstep(.95, 1.05, gD.g / max(gD.r, .01))) * (1. - smoothstep(.5, .68, gD.b / max(gD.g, .01)));
  outgoingLight += gD * vec3(1., .82, .58) * gHot * gWall * gA.x * .95;
}
#endif
{ mat3 gR = mat3(viewMatrix); vec3 gW = cameraPosition - vViewPosition * gR, gN = normalize(normal * gR), gV = normalize(vViewPosition * gR), gD = diffuseColor.rgb; float gUp = smoothstep(.7, .95, gN.y);
#ifdef TONE_MAPPING
  vec3 gLc = vec3(1., .74, .43);
#else
  vec3 gLc = vec3(1., .94, .86);   // baju: cahaya hampir putih supaya warnanya tetap jujur
#endif
#ifndef TONE_MAPPING
  outgoingLight *= vec3(1.) + gSky.w * vec3(.36, .46, .56);   // baju di rak: samakan dengan warna di tampilan lama
#endif
  // lampu jalan
  if (gA.x > .01) { vec3 sum = vec3(0.); float sp = 0.; vec3 rf = reflect(-gV, gN);
    float pud = gB.w > .5 || gUp < .01 || gA.x < .6 ? 0. : gUp * step(gW.y, .3) * smoothstep(.5, .62, gNoise(gW.xz * .37 + 7.)) * gA.y;
    for (int i = 0; i < 8; i++) { if (float(i) >= gA.z) break; vec3 d = gL[i].xyz - gW; float r2 = dot(d, d); vec3 l = d * inversesqrt(r2); float at = gL[i].w / (1. + r2 * .075);
      sum += max(dot(gN, l) * .8 + .2, 0.) * at; sp += pow(max(dot(rf, l), 0.), mix(18., 70., pud)) * at * gUp * step(gW.y, .3) * (.12 + 1.6 * pud); }
    outgoingLight += (gD * sum * 2.3 + sp * gA.y) * gLc * gA.x;
    outgoingLight = mix(outgoingLight, gSky.rgb * .55, pud * .35 * gA.x); }
}
#include <opaque_fragment>`;
  ['lambert', 'phong', 'standard', 'physical'].forEach(k => { const s = T.ShaderLib[k]; if (!s) return;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + PARS).replace('#include <opaque_fragment>', BODY);
    Object.assign(s.uniforms, { gA: { value: A }, gB: { value: B }, gSky: { value: SKY }, gL: { value: L } }); });
  if (HP) { const C = T.ShaderChunk, ganti = (k, a, b) => { if (C[k].includes(a)) C[k] = C[k].replace(a, b); else console.warn('grafis: potongan shader berubah', k); };
    // bayangan: 1 contoh berhalus (4 titik) menggantikan 17 titik per piksel
    ganti('shadowmap_pars_fragment', '#if defined( SHADOWMAP_TYPE_PCF )', `#if defined( SHADOWMAP_TYPE_PCF ) || defined( SHADOWMAP_TYPE_PCF_SOFT )
			vec2 gT = shadowCoord.xy * shadowMapSize - .5, gF = fract(gT), gO = 1. / shadowMapSize; gT = (floor(gT) + .5) * gO;
			shadow = mix(mix(texture2DCompare(shadowMap, gT, shadowCoord.z), texture2DCompare(shadowMap, gT + vec2(gO.x, 0.), shadowCoord.z), gF.x), mix(texture2DCompare(shadowMap, gT + vec2(0., gO.y), shadowCoord.z), texture2DCompare(shadowMap, gT + gO, shadowCoord.z), gF.x), gF.y);
		#elif defined( SHADOWMAP_TYPE_PCF )`);
    // kilap halus yang nyaris tak terlihat pada bahan kasar dilewati
    ganti('lights_physical_pars_fragment', 'reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );', '');
    ganti('lights_physical_pars_fragment', '#define RE_IndirectSpecular\t\tRE_IndirectSpecular_Physical', ''); }
  // kurva warna: warna tengah tetap seperti aslinya, hanya bagian terlalu terang yang dilembutkan + sedikit kontras; bahan toneMapped=false (baju, layar) tidak tersentuh
  T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 c ) {
  c *= toneMappingExposure; float m = max(c.r, max(c.g, c.b)); if (m > .5) c *= (.5 + .5 * (1. - exp(-(m - .5) / .5))) / m;
  float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, ${o.warna || '1.08'}); c = max(c, 0.); c = mix(c, c * c * (3. - 2. * c), .16);
  return c * mix(vec3(.97, .99, 1.05), vec3(1.02, 1., .97), smoothstep(0., .45, l)); }`);

  /* ---------- 2. langit: gradasi, matahari, awan, bintang ---------- */
  const U = { top: { value: new T.Color() }, hor: { value: new T.Color() }, sunC: { value: new T.Color() }, dir: { value: new T.Vector3() }, n: { value: 0 }, t: { value: 0 } };
  const sky = new T.Mesh(new T.SphereGeometry(1, 24, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: U,
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform vec3 top, hor, sunC, dir; uniform float n, t;
float h(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float N(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1., 0.)), f.x), mix(h(i + vec2(0., 1.)), h(i + vec2(1.)), f.x), f.y); }
void main(){ vec3 v = normalize(d); float y = max(v.y, 0.); vec3 c = mix(hor, top, pow(smoothstep(0., .75, y), .62)); float s = max(dot(v, normalize(dir)), 0.);
 c += sunC * (pow(s, 6.) * .16 + pow(s, 90.) * .3) * (1. - n * .55) + sunC * smoothstep(.9985, .9992, s) * 1.5;
 if (y > .02) { vec2 p = v.xz / (y + .16) * 1.5 + t * .008; float k = N(p) * .52 + N(p * 2.3) * .3 + ${HP ? '.09' : 'N(p * 5.1) * .18'}; k = smoothstep(.5, .78, k) * smoothstep(.02, .22, y); c = mix(c, mix(mix(vec3(1.), sunC, .35), hor * 1.25, n * .8), k * mix(.8, .4, n));
  if (n > .7) { vec2 g = floor(v.xz / (y + .3) * 240.); c += step(.9975, h(g)) * (1. - k) * smoothstep(.1, .4, y) * .7 * h(g + 3.); } }
 gl_FragColor = vec4(c, 1.);
 #include <colorspace_fragment>
}` }));
  sky.frustumCulled = false; sky.renderOrder = 1000; sky.name = 'langit-baru'; sky.raycast = () => {}; sky.userData.noMerge = true;
  const G = { sky, A, B, SKY, lamps: [], w: W.siang, name: '', ver: 0 }, c1 = new T.Color(), v1 = new T.Vector3();

  G.setTime = name => { const w = W[name]; if (!w || G.name === name) return; G.w = w; G.name = name; G.ver++;
    U.top.value.set(w.top); U.hor.value.set(w.hor); U.sunC.value.set(w.sun); U.dir.value.fromArray(w.dir).normalize(); U.n.value = w.n;
    c1.set(w.hor).lerp(new T.Color(w.top), .35); SKY[0] = c1.r; SKY[1] = c1.g; SKY[2] = c1.b; };
  G.setTime(waktu());
  /* ---------- 3. lampu jalan: 8 terdekat dari pemain dikirim ke shader (tanpa lampu sungguhan) ---------- */
  let lt = 0; const pick = [];
  G.tick = (x, z, on = 1) => { const now = performance.now(); U.t.value = now / 1000; A[0] = G.w.n * on;
    if (now - lt < 200) return; lt = now; if (mode() === 'auto') G.setTime(waktu()); if (!A[0]) return;
    pick.length = 0; for (const p of G.lamps) { const d = Math.hypot(p[0] - x, p[2] - z); if (d < 46) pick.push([d, p]); } pick.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < 8; i++) { const p = pick[i]; L.set(p ? [p[1][0], p[1][1], p[1][2], (p[1][3] || 1) * (1 - Math.max(0, (p[0] - 30) / 16))] : [0, -99, 0, 0], i * 4); } };
  /* pantulan untuk logam & lantai mengilap: ruangan sederhana dengan lampu garis, dipanggang sekali (kecil) */
  G.roomEnv = r => { const s = new T.Scene(), b = (w, h, d, c, x, y, z) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: c, side: T.DoubleSide })); m.position.set(x, y, z); s.add(m); return m; };
    b(16, .1, 12, 0x8f8a82, 0, 3.4, 0); b(16, .1, 12, 0x34343a, 0, -1.6, 0); b(.1, 5, 12, 0x7a3c2c, -8, .9, 0); b(.1, 5, 12, 0xa8a196, 8, .9, 0); b(16, 5, .1, 0xa8a196, 0, .9, -6); b(16, 5, .1, 0x88a4bc, 0, .9, 6);
    [-5, -1.7, 1.7, 5].forEach(x => [-3, 1.5, 4.5].forEach(z => b(.22, .05, 1.8, 0xffffff, x, 3.3, z).material.color.multiplyScalar(7)));
    const g = new T.PMREMGenerator(r), t = g.fromScene(s, .02).texture; s.traverse(m => { if (m.isMesh) { m.geometry.dispose(); m.material.dispose(); } }); return t; };
  /* bercak lembut (bayangan kontak / cahaya tembok) */
  let soft = null; G.spot = (w, h, color, op, add) => { if (!soft) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); soft = new T.CanvasTexture(c); }
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: soft, color, transparent: true, opacity: op, depthWrite: false, fog: false, blending: add ? T.AdditiveBlending : T.NormalBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); m.renderOrder = 2; m.raycast = () => {}; m.userData.noMerge = true; return m; };
  return G;
}

/* ---------- 4. tombol percobaan: bandingkan lama/baru dan ganti waktu ---------- */
export function panelGrafis(G) {
  const css = document.createElement('style'); css.textContent = `#grfB{position:fixed;left:calc(10px + env(safe-area-inset-left,0px));top:calc(112px + env(safe-area-inset-top,0px));z-index:30;width:40px;height:40px;min-width:0;min-height:0;box-sizing:border-box;border-radius:50%;border:1.5px solid #111;background:#fffdf3;font-size:18px;line-height:1;cursor:pointer;padding:0}
#grfP{position:fixed;left:calc(58px + env(safe-area-inset-left,0px));top:calc(112px + env(safe-area-inset-top,0px));z-index:30;background:#fffdf3;color:#111;border:1.5px solid #111;border-radius:14px;padding:10px;font:600 12px Inter,system-ui,sans-serif;display:grid;gap:6px;width:216px}#grfP[hidden]{display:none}
#grfP div{display:flex;gap:4px}#grfP button{flex:1;min-height:34px;padding:0 4px;border:1.5px solid #111;border-radius:9px;background:#fff;color:#111;font:inherit;cursor:pointer}#grfP button.on{background:#111;color:#fffdf3}`;
  const b = document.createElement('button'), p = document.createElement('div'); b.id = 'grfB'; b.type = 'button'; b.textContent = '✨'; b.setAttribute('aria-label', 'Atur grafis'); p.id = 'grfP'; p.hidden = true;
  const draw = () => { const n = grafisBaru(), m = mode(), t = (k, v, s, on) => `<button type="button" data-${k}="${v}" class="${on ? 'on' : ''}">${s}</button>`;
    p.innerHTML = `<span>Grafis (percobaan)</span><div>${t('g', 'lama', 'Lama', !n)}${t('g', 'baru', 'Baru', n)}</div>` + (n ? `<span>Waktu</span><div>${[['auto', 'Auto'], ['siang', 'Siang'], ['sore', 'Sore'], ['malam', 'Malam']].map(([v, s]) => t('w', v, s, m === v)).join('')}</div>` : ''); };
  b.onclick = e => { e.stopPropagation(); draw(); p.hidden = !p.hidden; };
  p.onclick = e => { e.stopPropagation(); const d = e.target.dataset || {}; if (d.g && (d.g === 'baru') !== grafisBaru()) { ls(KEY, d.g); const u = new URL(location.href); u.searchParams.delete('grafis'); location.replace(u); } if (d.w) { ls(KEYT, d.w); if (G) G.setTime(waktu()); draw(); } };
  ['pointerdown', 'touchstart'].forEach(t => [b, p].forEach(x => x.addEventListener(t, e => e.stopPropagation())));
  document.head.append(css); document.body.append(b, p);
}

/* ---------- 5a. pasang di CITY ---------- */
export function pasangCity(T, G, c) {                       // c = { renderer, scene, sun, hemi, mobile, inside(), light() }
  c.renderer.toneMapping = T.CustomToneMapping; c.scene.add(G.sky); const asal = [c.sun.color.getHex(), c.sun.intensity, c.hemi.color.getHex(), c.hemi.groundColor.getHex(), c.hemi.intensity]; let sig = '';
  G.B.set([.34, .24, .9, 0]); G.A[1] = 1; const tone = c.renderer.toneMappingExposure; let lamps = 0;
  G.frame = cam => { const inn = c.inside(), w = G.w, low = c.light(); G.A[2] = low ? 2 : c.mobile ? 5 : 8; G.B[3] = low ? 1 : 0;
    if (!inn && !G.lamps.length && lamps++ % 30 === 0) c.scene.traverse(o => { if (o.isInstancedMesh && o.geometry.type === 'SphereGeometry' && o.material.color && o.material.color.getHexString() === 'ffe9a8') { const M = o.userData.nearReg ? o.userData.nearReg.M : o.instanceMatrix.array; for (let i = 0; i + 15 < M.length; i += 16) G.lamps.push([M[i + 12], M[i + 13] + .1, M[i + 14], 1]); o.material.emissive && o.material.emissive.set(0xffd890); G.bulb = o.material; } });
    G.sky.visible = !inn && !!cam.isPerspectiveCamera; const p = c.pos(); G.tick(p.x, p.z, inn ? 0 : 1);
    const s = G.ver + (inn ? 'i' : 'o'); if (s === sig) return; sig = s; window.FTR_SUN = w.dir; if (G.bulb) G.bulb.emissiveIntensity = .15 + w.n * 1.2;
    if (inn) { c.sun.color.set(asal[0]); c.sun.intensity = asal[1] * .74; c.hemi.color.set(asal[2]); c.hemi.groundColor.set(0xb8a890); c.hemi.intensity = asal[4] * .95; c.renderer.toneMappingExposure = 1; }
    else { c.sun.color.set(w.sun); c.sun.intensity = w.k[0] * 1.45; c.hemi.color.set(w.hu); c.hemi.groundColor.set(w.hd); c.hemi.intensity = w.k[1] * 1.85; c.renderer.toneMappingExposure = w.ex;
      c.scene.background = new T.Color(w.hor); if (c.scene.fog) c.scene.fog.color.set(w.hor); } };
}

/* ---------- 5b. pasang di GAME STORE ---------- */
export function pasangGame(T, G, c) {                       // c = { renderer, store, key, points, floor, metals, hands, q(), pos() }
  const r = c.renderer; r.toneMapping = T.CustomToneMapping; r.toneMappingExposure = 1;
  { // dalam toko: lampu lebih terarah, plafon tidak silau, lantai & logam memantul
    const env = c.mobile ? null : G.roomEnv(r), hemi = c.store.children.find(o => o.isHemisphereLight); if (hemi) { hemi.intensity = 1.55; hemi.color.set(0xfffaf2); hemi.groundColor.set(0xb4a48e); }
    c.key.intensity = 1.75; c.key.color.set(0xffeed8); c.points.forEach(l => { l.position.y = 2.35; l.intensity *= .5; l.color.set(0xffecd6); });
    if (env) c.metals.forEach(m => { if (m.isMeshStandardMaterial) { m.envMap = env; m.needsUpdate = true; } });
    if (env) { const f = c.floor.material, n = new T.MeshStandardMaterial({ map: f.map, color: 0xd8d8dc, roughness: .34, metalness: 0, envMap: env, envMapIntensity: .75 }); c.floor.material = n; }
    const add = (m, x, y, z, rx, ry) => { m.position.set(x, y, z); m.rotation.set(rx, ry, 0); c.store.add(m); };
    [[0, 0, 3.6, 2.2], [5, 3.4, 4.4, 2], [5, 2.2, 4.2, 1.2], [-4.6, 4.7, 2.6, 1], [-7.6, 1.85, 1.4, 2], [7.1, 3.1, 1.6, 1.6]].forEach(([x, z, w, d]) => add(G.spot(w, d, 0, .5), x, .008, z, -Math.PI / 2, 0));   // bayangan kontak
    [-5, -1.7, 1.7, 5].forEach(x => add(G.spot(3, 3.6, 0xffd9ae, .24, 1), x, 2.55, -5.97, 0, 0));                                                    // cahaya menyapu tembok belakang
    [-3, 1.5, 4.5].forEach(z => { add(G.spot(3, 3.4, 0xffc27e, .34, 1), -7.97, 2.6, z, 0, Math.PI / 2); add(G.spot(3, 3.4, 0xffcf96, .26, 1), 7.97, 2.6, z, 0, -Math.PI / 2); });
  }
  const SKY = v => { G.SKY[3] = v; }, st = new Set([c.store]), out = { s: null }, r0 = r.render.bind(r); let sig = '', last = '', fr = 0; const day = c.store.fog ? c.store.fog.color.getHex() : 0;
  const luar = s => { if (st.has(s)) return; st.add(s); const am = s.children.find(o => o.isAmbientLight), he = s.children.find(o => o.isHemisphereLight), d = s.children.filter(o => o.isDirectionalLight); if (!am || !he || !d.length) return;
    out.s = s; out.am = am; out.he = he; out.sun = d[0]; out.fill = d[1]; out.asal = [am, he, ...d].map(l => [l, l.intensity, l.color.getHex()]); s.add(G.sky);
    const sun = out.sun, k = sun.shadow.camera; sun.castShadow = true; s.add(sun.target); const m = c.mobile ? 1024 : 2048; sun.shadow.mapSize.set(m, m); { const e = c.mobile ? 24 : 19; k.left = k.bottom = -e; k.right = k.top = e; } k.near = 1; k.far = 130; sun.shadow.bias = -.0006; sun.shadow.normalBias = .05; k.updateProjectionMatrix();
    out.redup = []; const D = c.tata;
    if (D) { const { WORLD: Wd, STORE: S, COFFEE: C, VIP: V, DOOR_X, DOOR_Z, F: Fl } = D, bulb = new T.MeshLambertMaterial({ color: 0xfff0cc, emissive: 0xffe0a0 }), geo = new T.SphereGeometry(.13, 10, 8); G.bulb = bulb;
      [[Fl.x0 + .4, 4.3, -5.5, 1.5], [Fl.x1 - .4, 4.3, -1, 1.5], [Fl.x0 + .4, 4.3, 3.6, 1.5], [DOOR_X + .5, 3.9, DOOR_Z, 1.1], [S.x1 + .5, 4.1, -3, 1.1], [18.4, 2.75, 4.2, .8], [15.8, 2.75, 5, .8], [12.8, 4.2, -2.6, .9], [2, 4.4, S.z0 - .6, 1.1], [-5, 4.4, S.z0 - .6, 1.1],
        [Wd.R - .5, 4.4, -9, 1.2], [13, 4.4, Wd.N + .6, 1.2], [3, 4.4, Wd.N + .6, 1.2], [-6, 4.4, Wd.N + .6, 1.1], [C.xR - 2, 3.6, C.zStep - 1.5, .9], [Wd.L + .6, 3.8, -11, 1], [V.x0 + .6, 4.4, -12, 1.2], [V.x0 + .6, 4.4, -28, 1.2], [-12, 4.4, V.z0 + .6, 1.2], [V.x1 - .6, 4.4, -28, 1.2], [-8, 4.4, Wd.N - 1, 1.1], [-20, 4.4, V.zb - .6, 1.1]
      ].forEach(p => G.lamps.push([p[0], p[1] - .1, p[2], p[3] * .42])); const im = new T.InstancedMesh(geo, bulb, G.lamps.length), mx = new T.Matrix4(); G.lamps.forEach((p, i) => im.setMatrixAt(i, mx.makeTranslation(p[0], p[1] + .1, p[2]))); im.name = 'lampu-baru'; im.frustumCulled = false; im.raycast = () => {}; s.add(im); }
    s.traverse(o => { if (o.name === 'lampu-baru') return; if (o.isMesh && o !== G.sky && o.material && !Array.isArray(o.material)) { const m = o.material; if (o.geometry.type === 'SphereGeometry' && m.side === T.BackSide) { out.old = o; return; } if (m.isMeshBasicMaterial) { const g = o.geometry.parameters || {}; if (m.map && Math.min(g.width || 0, g.height || 0) > 3.5) out.redup.push(m); return; } if (m.transparent) return; o.castShadow = o.geometry.type !== 'PlaneGeometry' && (!c.mobile || !o.matrixAutoUpdate); o.receiveShadow = true; } else if (o.isMesh && Array.isArray(o.material)) { o.castShadow = o.receiveShadow = true; } }); };
  // shader luar disiapkan dengan lampu & bayangan final, supaya tidak ada sentakan saat pertama keluar toko
  const ca = r.compileAsync && r.compileAsync.bind(r); if (ca) r.compileAsync = (s, ...a) => { luar(s); return ca(s, ...a); };
  r.render = (s, cam) => {
    if (s !== out.s) { luar(s); last = ''; }
    SKY(s === c.store ? 1 : 0);
    if (s === out.s) { const home = !s.fog, w = G.w, p = c.pos(), x = G.ver + (home ? 'h' : 'o'); G.B.set([home ? .2 : .36, home ? .1 : .26, home ? 0 : .9, c.q() < 1 ? 1 : 0]); G.A[1] = home ? 0 : 1; G.A[2] = c.q() < 1 ? 2 : c.q() < 2 ? 5 : 8; G.tick(p.x, p.z, home ? 0 : 1);
      if (out.old) out.old.visible = false; G.sky.visible = !home; r.toneMappingExposure = home ? 1 : w.ex;
      if (x !== sig) { sig = x; if (home) out.asal.forEach(([l, i, h]) => { l.intensity = i; l.color.set(h); }); else { out.sun.color.set(w.sun); out.sun.intensity = w.k[0] * 1.5; out.he.color.set(w.hu); out.he.groundColor.set(w.hd); out.he.intensity = w.k[1] * 1.15; out.am.color.set(w.hu); out.am.intensity = w.k[2] * .75; if (out.fill) out.fill.intensity = .35 * (1 - w.n * .7); }
        const g = home ? 1 : 1 - w.n * .38; out.redup.forEach(m => m.color.setRGB(g, g, g + (1 - g) * .25)); if (G.bulb) G.bulb.emissiveIntensity = .1 + w.n; }
      if (!home) { s.fog.color.set(w.hor); s.background.set && s.background.set(w.hor); const st2 = c.mobile ? 10 : .5, sn = v => Math.round(v / st2) * st2, tx = sn(p.x), tz = sn(p.z); out.sun.target.position.set(tx, 0, tz); out.sun.position.set(tx + w.dir[0] * 2, w.dir[1] * 2, tz + w.dir[2] * 2); }
      // HP: bayangan benda diam cukup digambar saat pemain pindah 10 m (atau waktu berganti); desktop: selang-seling
      if (home) { if (last !== 'h') { last = 'h'; r.shadowMap.needsUpdate = true; } } else { const kunci = x + out.sun.target.position.x + ',' + out.sun.target.position.z; if (kunci !== last || (!c.mobile && c.q() > 0 && (fr++ & 1) === 0)) { last = kunci; r.shadowMap.needsUpdate = true; } }
    } else if (s === c.store) { G.B.set([.22, .12, 0, c.q() < 1 ? 1 : 0]); G.tick(0, 0, 0); r.toneMappingExposure = 1; }
    return r0(s, cam);
  };
}
