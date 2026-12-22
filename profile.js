/* profile.js - PROFIL akun toko di kiri atas (game & city memakai file yang SAMA; di city bernama ftr-profile.js).
   Masuk (email / Google), daftar, keluar, status pembeli, riwayat beli, ganti kaos.
   Pembeli = punya pesanan berstatus 'dp' atau 'lunas' (minimal sudah bayar DP). Riwayat = pesanan dgn customerUid akun ini
   ATAU email akun ini (aturan Firestore toko mengizinkan keduanya). Modul firebase.js diambil dari website utama (URL sama dgn
   toko di game/city, jadi status login ikut sama). */
const FS_URL = 'https://www.gstatic.com/firebasejs/12.13.0/firebase-firestore.js';   // versi harus sama dgn firebase.js utama (satu instance Firestore)
export const PAID = ['dp', 'lunas'];
export const isPaid = o => PAID.includes(String((o && o.status) || '').toLowerCase());
const ST = { pending: ['menunggu bayar', 'w'], menunggu_verifikasi: ['diverifikasi', 'w'], dp: ['dp', 'ok'], lunas: ['lunas', 'ok'], rejected: ['ditolak', 'no'], expire: ['kedaluwarsa', 'no'], cancel: ['batal', 'no'] };
export const ms = v => !v ? 0 : typeof v.toMillis === 'function' ? v.toMillis() : typeof v === 'number' ? v : (Date.parse(v) || 0);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = n => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const tgl = v => { const t = ms(v); return t ? new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };
export const mergeOrders = lists => { const m = new Map(); lists.flat().forEach(x => x && x.id && m.set(x.id, x)); return [...m.values()].sort((a, b) => ms(b.createdAt) - ms(a.createdAt)); };
const ERR = { 'auth/invalid-credential': 'Email atau password salah.', 'auth/wrong-password': 'Email atau password salah.', 'auth/user-not-found': 'Akun belum terdaftar. Pilih DAFTAR.', 'auth/email-already-in-use': 'Email sudah terdaftar. Pilih MASUK.',
  'auth/weak-password': 'Password minimal 6 karakter.', 'auth/invalid-email': 'Format email salah.', 'auth/popup-closed-by-user': 'Login Google dibatalkan.', 'auth/popup-blocked': 'Popup diblokir browser. Izinkan popup lalu coba lagi.',
  'auth/too-many-requests': 'Terlalu banyak percobaan. Coba lagi sebentar.', 'auth/network-request-failed': 'Koneksi bermasalah. Coba lagi.' };
const CSS = `.pf{font:13px/1.4 system-ui,-apple-system,Segoe UI,sans-serif;color:inherit;text-align:left}
.pf-hero{display:flex;align-items:center;gap:12px;padding:12px;border-radius:16px;background:rgba(127,127,127,.12)}
.pf-av{flex:none;width:46px;height:46px;border-radius:50%;display:grid;place-items:center;font:900 20px/1 Impact,system-ui,sans-serif;background:#f3d34a;color:#111;overflow:hidden}
.pf-av img{width:100%;height:100%;object-fit:cover}
.pf-hero b{display:block;font-size:14px;word-break:break-all}.pf-hero small{display:block;opacity:.7;font-size:11.5px}
.pf-hero .pf-out{margin-left:auto;flex:none}
.pf button{font:800 12px/1 system-ui,sans-serif;letter-spacing:.04em;border-radius:12px;border:1px solid rgba(127,127,127,.35);background:rgba(127,127,127,.14);color:inherit;padding:11px 12px;cursor:pointer}
.pf button:disabled{opacity:.5}
.pf .pf-pri{background:#f3d34a;color:#111;border-color:#f3d34a;width:100%}
.pf .pf-g{width:100%;display:flex;align-items:center;justify-content:center;gap:8px;background:#fff;color:#222;border-color:#ddd}
.pf-tabs{display:flex;gap:6px;margin:12px 0 8px}.pf-tabs button{flex:1}.pf-tabs .on{background:rgba(127,127,127,.38)}
.pf input{width:100%;box-sizing:border-box;margin:0 0 8px;padding:11px 12px;border-radius:12px;border:1px solid rgba(127,127,127,.35);background:rgba(127,127,127,.08);color:inherit;font:14px system-ui,sans-serif}
.pf-col{display:flex;flex-direction:column;gap:8px}
.pf-msg{min-height:16px;font-size:12px;opacity:.85;margin-top:6px}.pf-msg.err{color:#ff6b5b;opacity:1}
.pf-badge{display:flex;gap:10px;align-items:center;margin:10px 0;padding:10px 12px;border-radius:14px;font-size:12px}
.pf-badge.ok{background:rgba(70,190,110,.16);border:1px solid rgba(70,190,110,.45)}.pf-badge.no{background:rgba(127,127,127,.1);border:1px dashed rgba(127,127,127,.45)}
.pf-badge i{font-style:normal;font-size:20px}.pf-badge b{display:block;font-size:12.5px}
.pf-h{margin:14px 0 6px;font:900 11px/1 system-ui,sans-serif;letter-spacing:.12em;opacity:.65}
.pf-ord{padding:10px 12px;border-radius:14px;background:rgba(127,127,127,.1);margin-bottom:6px}
.pf-ord .r{display:flex;justify-content:space-between;gap:8px;align-items:center}
.pf-ord code{font:800 12px/1.2 ui-monospace,monospace}.pf-ord small{opacity:.7;font-size:11px}
.pf-ord p{margin:4px 0 0;font-size:12px;opacity:.85;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pf-st{font:900 10px/1 system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:5px 7px;border-radius:8px;white-space:nowrap}
.pf-st.ok{background:#2fae5f;color:#fff}.pf-st.w{background:#f3d34a;color:#111}.pf-st.no{background:rgba(127,127,127,.35)}
.pf-row{display:flex;gap:8px}.pf-row>*{flex:1}`;
const GOOGLE = '<svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
export const PERSON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/></svg>';

/* o: { fbUrl, toast(msg), onTryOn(), trk(k,d) } */
export function createProfile(o = {}) {
  const P = { user: null, orders: null, ready: false, failed: false };
  const subs = new Set(); let fbP = null, ordP = null, box = null, tab = 'in', msg = '', msgErr = false, busy = false;
  const trk = (k, d) => { try { o.trk && o.trk(k, d); } catch (e) { } };
  const emit = () => { subs.forEach(f => { try { f(P.user); } catch (e) { } }); if (box && box.isConnected) render(); };
  const fb = () => fbP || (fbP = import(o.fbUrl).then(m => {
    P.fb = m; m.onAuthStateChanged(m.auth, u => { if ((u && u.uid) !== (P.user && P.user.uid)) { P.orders = null; ordP = null; } P.user = u || null; P.ready = true; emit(); }); return m;
  }).catch(e => { console.warn('profil: firebase gagal', e); P.failed = true; fbP = null; emit(); throw e; }));
  P.load = () => fb().catch(() => null);
  P.onAuth = f => { subs.add(f); if (P.ready) f(P.user); P.load(); return () => subs.delete(f); };
  P.orderList = async (force = false) => {
    const m = await fb(), u = m.auth.currentUser; if (!u) return [];
    if (force) ordP = null;
    return ordP || (ordP = (async () => {
      const fs = await import(FS_URL), col = fs.collection(m.db, 'orders'), qs = [fs.query(col, fs.where('customerUid', '==', u.uid))];
      if (u.email) qs.push(fs.query(col, fs.where('email', '==', u.email)));
      let fails = 0; const res = await Promise.all(qs.map(q => fs.getDocs(q).then(s => s.docs.map(d => ({ id: d.id, ...d.data() }))).catch(e => { fails++; console.warn('profil: riwayat', e); return []; })));
      if (fails === qs.length) throw new Error('riwayat gagal dimuat');
      return (P.orders = mergeOrders(res));
    })().catch(e => { ordP = null; throw e; }));
  };
  P.isBuyer = async (force = false) => { try { return (await P.orderList(force)).some(isPaid); } catch (e) { return false; } };
  P.token = async () => { try { const m = await fb(), u = m.auth.currentUser; return u ? await u.getIdToken() : ''; } catch (e) { return ''; } };
  P.initial = () => { const u = P.user; return u ? (String(u.displayName || u.email || '?').trim()[0] || '?').toUpperCase() : ''; };
  /* tombol kiri atas: inisial akun (login) atau ikon orang (belum) */
  P.paintBtn = btn => { if (!btn) return; const u = P.user; btn.classList.toggle('pf-in', !!u); btn.setAttribute('aria-label', u ? 'Profil ' + (u.email || '') : 'Profil: masuk / daftar');
    btn.innerHTML = u ? (u.photoURL ? `<img class="pf-bimg" src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">` : `<b class="pf-bi">${esc(P.initial())}</b>`) : PERSON; };
  const css = () => { if (typeof document === 'undefined' || document.getElementById('pfCss')) return; const s = document.createElement('style'); s.id = 'pfCss';
    s.textContent = CSS + '.pf-bi{text-transform:uppercase;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#f3d34a;color:#111;font:900 15px/1 Impact,system-ui,sans-serif}.pf-bimg{width:28px;height:28px;border-radius:50%;object-fit:cover;display:block}'; document.head.appendChild(s); };
  css();
  const say = (t, err = false) => { msg = t; msgErr = err; const m = box && box.querySelector('.pf-msg'); if (m) { m.textContent = t; m.classList.toggle('err', err); } };
  function render() {
    if (!box) return; const u = P.user;
    if (!P.ready) { box.innerHTML = `<div class="pf"><div class="pf-hero"><div class="pf-av">…</div><div><b>${P.failed ? 'Akun toko tak terjangkau' : 'Memuat akun…'}</b><small>${P.failed ? 'Periksa koneksi lalu buka profil lagi.' : 'Sebentar ya'}</small></div></div></div>`; return; }
    if (!u) {
      box.innerHTML = `<div class="pf"><div class="pf-hero"><div class="pf-av">${PERSON}</div><div><b>Belum login</b><small>Masuk dengan akun toko fvcktherules untuk lihat riwayat beli &amp; membuka interaksi Area VIP (grafiti &amp; DJ SET) khusus pembeli. Login menggunakan email yang dipakai saat membeli.</small></div></div>
        <div class="pf-tabs"><button data-pf="tab" data-v="in" class="${tab === 'in' ? 'on' : ''}">MASUK</button><button data-pf="tab" data-v="up" class="${tab === 'up' ? 'on' : ''}">DAFTAR</button></div>
        <input id="pfE" type="email" placeholder="Email" autocomplete="email"><input id="pfP" type="password" placeholder="${tab === 'up' ? 'Buat password (min. 6)' : 'Password'}" autocomplete="${tab === 'up' ? 'new-password' : 'current-password'}">
        <div class="pf-col"><button class="pf-pri" data-pf="go">${tab === 'up' ? 'DAFTAR' : 'MASUK'}</button><button class="pf-g" data-pf="google">${GOOGLE}<span>Lanjut dengan Google</span></button></div>
        <div class="pf-msg${msgErr ? ' err' : ''}">${esc(msg)}</div></div>`;
      return;
    }
    const L = P.orders, paid = L ? L.some(isPaid) : null;
    const badge = paid == null ? '<div class="pf-badge no"><i>⏳</i><div><b>Mengecek pesanan…</b></div></div>'
      : paid ? '<div class="pf-badge ok"><i>✓</i><div><b>PEMBELI</b>Kamu bisa melukis tembok, menempel stiker & memutar lagu DJ SET di Area VIP game (masuk lewat celah pagar di area kopi).</div></div>'
      : '<div class="pf-badge no"><i>🔒</i><div><b>Belum ada pesanan yang dibayar</b>Area VIP boleh dikunjungi semua orang; melukis & DJ SET khusus pembeli (minimal DP).</div></div>';
    const list = L == null ? '<div class="pf-ord"><small>Memuat riwayat…</small></div>' : !L.length ? '<div class="pf-ord"><small>Belum ada pesanan di akun ini.</small></div>'
      : L.slice(0, 30).map(x => { const s = ST[String(x.status || '').toLowerCase()] || [x.status || '-', 'no']; return `<div class="pf-ord"><div class="r"><code>${esc(x.kodePelunasan || x.orderNo || x.id.slice(0, 8))}</code><span class="pf-st ${s[1]}">${esc(s[0])}</span></div>
        <div class="r"><small>${esc(tgl(x.createdAt))}</small><small><b>${esc(rp(x.totalAkhir))}</b></small></div><p>${esc(x.produkText || '')}</p></div>`; }).join('');
    box.innerHTML = `<div class="pf"><div class="pf-hero"><div class="pf-av">${u.photoURL ? `<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer">` : esc(P.initial())}</div><div><b>${esc(u.displayName || u.email || 'akun toko')}</b><small>${esc(u.displayName ? u.email || '' : 'akun toko fvcktherules')}</small></div><button class="pf-out" data-pf="out">KELUAR</button></div>
      ${badge}${o.onTryOn ? '<div class="pf-row"><button data-pf="tee">👕 GANTI KAOS</button></div>' : ''}
      <div class="pf-h">RIWAYAT BELI</div>${list}<div class="pf-msg${msgErr ? ' err' : ''}">${esc(msg)}</div></div>`;
    if (L == null) P.orderList().then(() => box && box.isConnected && render(), () => { P.orders = []; say('Riwayat belum bisa dimuat. Coba lagi nanti.', true); if (box && box.isConnected) render(); });
  }
  async function act(a, b) {
    if (busy) return; const m = P.fb;
    if (a === 'tab') { tab = b.dataset.v; msg = ''; msgErr = false; render(); return; }
    if (a === 'tee') { trk('profil', 'ganti kaos'); o.onTryOn && o.onTryOn(); return; }
    if (!m) { say('Akun toko belum termuat.', true); P.load(); return; }
    busy = true; b.disabled = true;
    try {
      if (a === 'go') {
        const e = (box.querySelector('#pfE').value || '').trim(), p = box.querySelector('#pfP').value || '';
        if (!e || !p) { say('Isi email dan password.', true); return; }
        say(tab === 'up' ? 'Membuat akun…' : 'Masuk…');
        if (tab === 'up') await m.customerSignUp(e, p); else await m.customerSignIn(e, p);
        msg = ''; trk('profil', tab === 'up' ? 'daftar' : 'masuk'); o.toast && o.toast(tab === 'up' ? 'Akun dibuat, selamat datang!' : 'Berhasil masuk');
      } else if (a === 'google') {
        say('Membuka Google…'); await m.customerSignInGoogle(); msg = ''; trk('profil', 'masuk google'); o.toast && o.toast('Berhasil masuk');
      } else if (a === 'out') {
        if (m.customerSignOut) await m.customerSignOut(); else await m.auth.signOut(); msg = ''; trk('profil', 'keluar'); o.toast && o.toast('Kamu sudah keluar');
      }
    } catch (er) { say(ERR[er && er.code] || 'Gagal: ' + ((er && (er.code || er.message)) || 'coba lagi'), true); }
    finally { busy = false; if (b.isConnected) b.disabled = false; }
  }
  /* pasang isi profil ke elemen (panel menu game / laci menu city) */
  P.mount = el => { box = el; msg = ''; msgErr = false; if (P.user) P.orders = null, ordP = null; render(); P.load();
    el.onclick = e => { const b = e.target.closest('[data-pf]'); if (b && el.contains(b)) act(b.dataset.pf, b); };
    el.onkeydown = e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('#pfE,#pfP')) { const g = el.querySelector('[data-pf="go"]'); if (g) act('go', g); } }; };
  return P;
}
