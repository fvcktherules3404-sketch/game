// music.js — musik latar dari YouTube. Admin menyimpan settings/musik: { videoId, playing, volume }.
// v5: pemutar ini juga jadi layar DJ SET (lihat `screen`): satu video untuk suara + gambar, bukan dua pemutar sekaligus.
// v4: setOverride() = lagu DJ SET area VIP (diputar sekali, posisi dari jam mulai server); null = kembali ke musik admin.
// Game memantau dokumen itu (onSnapshot) dan mengganti lagu seketika tanpa reload. Pemutar tampil di popup tombol suara.
const FB = 'https://www.gstatic.com/firebasejs/12.13.0/';
const CFG = { apiKey: 'AIzaSyCVL_C4opQiKC6fNG_Rw4l-519rQZICH58', authDomain: 'fvcktherules-store.firebaseapp.com', projectId: 'fvcktherules-store', appId: '1:382347904485:web:6715a7b395d44ad07a5b0c' };
const ERR = { 2: 'Link video tidak valid.', 5: 'Video tidak bisa diputar di browser ini.', 100: 'Video tidak ditemukan atau dibuat privat.', 101: 'Pemilik video melarang diputar di luar YouTube.', 150: 'Pemilik video melarang diputar di luar YouTube.' };

export function createMusic({ $, isMuted, setMuted }) {
  const pop = $('#snd'), info = $('#sndInfo'), vol = $('#sndVol'), muteBtn = $('#sndMute');
  let skew = 0, synced = false, doc = null, player = null, ready = false, unlocked = false, cur = '', err = '', ov = null, cb = {}, playT = 0, cleanT = 0, localVol = Number(localStorage.getItem('fvckgame.vol') ?? 100);
  vol.value = localVol;

  const say = t => { info.textContent = t; };

  // SINKRON: semua orang mendengar menit yang sama. Posisi lagu = jam server mod durasi video (lagu berputar terus seperti radio).
  async function clock() {
    try { const t0 = Date.now(), r = await fetch(location.pathname, { method: 'HEAD', cache: 'no-store' }), t1 = Date.now(), h = r.headers.get('date');
      if (h) skew = new Date(h).getTime() + 500 - (t0 + t1) / 2; } catch (e) { }                 // selisih jam HP vs server (Date header resolusi 1 dtk)
  }
  const vid = () => ov ? ov.v : (doc && doc.videoId) || '';
  const target = () => { const d = player && player.getDuration ? player.getDuration() : 0; if (ov) return Math.max(.01, (Date.now() + (ov.skew || 0) - ov.at) / 1000); return d > 5 ? ((Date.now() + skew) / 1000) % d : 0; };
  const jump = t => { cleanT = Date.now(); player.seekTo(t, true); };                          // sesudah lompat, YouTube memunculkan tombolnya beberapa detik
  const seekSync = () => { try { const t = target(), d = player.getDuration ? player.getDuration() : 0;
    if (ov && d > 5) { if (cb.dur) cb.dur(ov, d); if (t >= d - 1) { player.pauseVideo(); if (cb.ended) cb.ended(ov); return; } }
    if (t > 0) jump(t); } catch (e) { } };
  setInterval(() => { try { if (!ready || !player || player.getPlayerState() !== 1) return; const t = target(); if (t > 0 && Math.abs(player.getCurrentTime() - t) > 2.5) jump(t); } catch (e) { } }, 15000);   // koreksi melenceng
  function sync() {
    muteBtn.textContent = isMuted() ? '🔇' : '🔊'; muteBtn.setAttribute('aria-label', isMuted() ? 'Nyalakan suara' : 'Matikan suara');
    if (ov) { if (err) return say('DJ SET: ' + err); if (!unlocked) return say('Musik mulai setelah kamu menekan PLAY.'); return say(isMuted() ? 'Musik berhenti karena suara dimatikan.' : 'DJ SET VIP: ' + (ov.title || 'lagu pembeli')); }
    if (!doc || !doc.videoId) return say('Belum ada musik yang dipilih admin.');
    if (err) return say(err);
    if (!unlocked) return say('Musik mulai setelah kamu menekan PLAY.');
    if (!doc.playing) return say('Musik dijeda oleh admin.');
    say(isMuted() ? 'Musik berhenti karena suara dimatikan.' : 'Musik sedang diputar.');
  }
  function apply() {
    sync();
    if (!ready || (!doc && !ov)) return;
    const id = vid(); if (id && cur !== id) err = '';
    const want = unlocked && (ov || doc.playing !== false) && !isMuted() && !!id && !err;
    const v = Math.round((Number((doc && doc.volume) ?? 60) || 0) * localVol / 100);
    try {
      player.setVolume(Math.max(0, Math.min(100, v)));
      if (id && cur !== id) { cur = id; synced = false; want ? player.loadVideoById(cur) : player.cueVideoById(cur); return; }
      if (want) { if (player.getPlayerState() !== 1) player.playVideo(); } else if (player.getPlayerState() === 1) { player.pauseVideo(); synced = false; }
    } catch (e) { console.warn('musik', e); }
  }
  function boot() {
    if (player || !vid()) return;
    const make = () => { player = new YT.Player('ytP', { width: '100%', height: '100%', playerVars: { playsinline: 1, controls: 0, rel: 0, modestbranding: 1, loop: 1, disablekb: 1 }, events: {
      onReady: () => { ready = true; apply(); },
      onStateChange: e => { if (e.data === 1) { if (!playT) playT = cleanT = Date.now(); } else if (e.data !== 3) playT = 0;
        if (e.data === 0) { synced = false; if (ov) { if (cb.ended) cb.ended(ov); return; } try { player.playVideo(); } catch { } } else if (e.data === 1 && !synced) { synced = true; seekSync(); } },   // ulang terus; mulai main = loncat ke menit bersama
      onAutoplayBlocked: () => say('Browser menahan suara. Ketuk layar sekali lagi.'),
      onError: e => { err = ERR[e.data] || 'Video tidak bisa diputar.'; if (ov && cb.err) cb.err(ov); apply(); } } }); };
    if (window.YT && YT.Player) return make();
    window.onYouTubeIframeAPIReady = make;
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api'; s.async = true; document.head.appendChild(s);
  }
  async function listen() {
    try {
      const { initializeApp, getApps } = await import(FB + 'firebase-app.js');
      const { getFirestore, doc: d, onSnapshot } = await import(FB + 'firebase-firestore.js');
      const app = getApps().find(a => a.name === 'fvckMusic') || initializeApp(CFG, 'fvckMusic');
      onSnapshot(d(getFirestore(app), 'settings', 'musik'), s => { doc = s.exists() ? s.data() : null; if (doc && doc.videoId && doc.videoId !== cur) err = ''; boot(); apply(); }, e => { console.warn('musik', e); say('Musik tidak bisa dimuat.'); });
    } catch (e) { console.warn('musik', e); }
  }

  /* letak pemutar: 'pop' = menempel di slot popup, 'scr' = layar DJ (matriks dari djscreen.js), '' = di luar layar */
  const home = $('#ytHome'), box = $('#ytBox'), slot = $('#ytSlot'); let mode = '';
  const place = m => { if (m === mode) return; mode = m; home.className = m; box.style.cssText = ''; };
  const popped = () => !pop.classList.contains('off');
  function follow() {
    if (!popped()) { if (mode === 'pop') { cleanT = Math.max(cleanT, Date.now()); place(''); } return; }
    const r = slot.getBoundingClientRect(), p = pop.getBoundingClientRect();
    if (!r.width) place(''); else { place('pop'); const a = Math.max(0, p.top + 2 - r.top), b = Math.max(0, r.bottom - p.bottom + 2); box.style.cssText = `width:${r.width}px;height:${r.height}px;transform:translate(${r.left}px,${r.top}px);clip-path:inset(${a}px 0 ${b}px 0 round 10px)`; }
    requestAnimationFrame(follow);
  }
  const open = o => { const was = popped(); if (o && !was) requestAnimationFrame(follow); pop.classList.toggle('off', !o); $('#bMute').setAttribute('aria-expanded', o ? 'true' : 'false'); };
  $('#bMute').onclick = e => { e.stopPropagation(); open(pop.classList.contains('off')); };
  $('#sndX').onclick = () => open(false);
  document.addEventListener('pointerdown', e => { if (!pop.classList.contains('off') && !pop.contains(e.target) && !e.target.closest('#bMute')) open(false); });
  muteBtn.onclick = () => setMuted(!isMuted());
  vol.oninput = () => { localVol = Number(vol.value); localStorage.setItem('fvckgame.vol', localVol); apply(); };

  clock().then(() => { if (synced) seekSync(); }); listen();
  return {
    start() { unlocked = true; apply(); },     // dipanggil dari tombol PLAY (sentuhan pertama = izin suara dari browser)
    apply,
    setOverride(o) { const k = o ? o.id + o.v : '', was = ov ? ov.id + ov.v : ''; if (k === was) { if (o) ov.skew = o.skew; return; }
      ov = o ? { ...o } : null; synced = false; if (!player) boot(); apply(); },
    on(o) { cb = o || {}; },
    screen: {                                            // dipakai djscreen.js; k = id + v lagu DJ
      box, get popped() { return popped(); },
      will: k => !!(ov && ov.id + ov.v === k && unlocked && !err && !isMuted()),
      playing: () => !!playT && !popped(),
      clean: ms => !!playT && !popped() && Date.now() - cleanT > ms,
      show(b) { if (popped()) return; place(b ? 'scr' : ''); },
    },
  };
}
