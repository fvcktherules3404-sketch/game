// pay.js — pembayaran Midtrans Snap untuk game. Alurnya sama dengan blok "PEMBAYARAN (MIDTRANS)" di script.js web utama:
// browser hanya bicara ke API pembayaran (Cloudflare Worker "fvck-pay") yang memegang Server Key. Key Midtrans TIDAK ada di repo game.
// Alamat Worker dibaca dari payment-config.js milik web utama (satu sumber kebenaran, seperti firebase.js).
// Status LUNAS / DP diubah oleh SERVER (webhook Midtrans). Game tidak pernah menulis status bayar.
const CFG_URL = 'https://fucktherules.my.id/payment-config.js?v=1';
const SNAP_OK = /^https:\/\/app(\.sandbox)?\.midtrans\.com\/snap\/snap\.js$/;     // hanya host Snap resmi yang boleh dimuat
const TIMEOUT = 25000;

let cfgMod = null, payCfg = null, snapLoading = null, busy = false, snapWatch = 0, payRun = 0;
let hooks = { onSnap: () => { } };
export function bindPay(x) { hooks = { ...hooks, ...x }; }          // onSnap(aktif): game berhenti menggambar 3D selama popup bayar terbuka

export const PAY_LABEL = { pending: 'Pending', dp: 'DP', lunas: 'Lunas', ditolak: 'Ditolak' };
export const statusNorm = s => (s === 'rejected' ? 'ditolak' : s || 'pending');      // status order di server -> istilah dokumen lacak
export const isPaying = () => busy;
export const waitText = tahap => tahap === 'P'
  ? 'Pelunasan belum selesai. Kamu bisa lanjut sekarang atau nanti lewat aplikasi Pelunasan.'
  : 'Pembayaran belum selesai. Pesananmu sudah tersimpan, lanjutkan lewat tombol bayar.';

export async function payApi(path, body) {
  if (!cfgMod) cfgMod = await import(CFG_URL).catch(() => null);
  const base = String((cfgMod && cfgMod.PAYMENT_API) || '').replace(/\/+$/, '');
  if (!base || /GANTI/.test(base)) throw new Error('Pembayaran online belum diaktifkan. Hubungi admin.');
  const c = new AbortController(), t = setTimeout(() => c.abort(), TIMEOUT);
  try {
    const r = await fetch(base + path, { ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}), signal: c.signal });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Server pembayaran sedang bermasalah.');
    return d;
  } catch (e) {
    if (e && e.name === 'AbortError') throw new Error('Server pembayaran tidak merespons. Periksa koneksi lalu coba lagi.');
    if (e instanceof TypeError) throw new Error('Tidak bisa terhubung ke server pembayaran. Periksa koneksi lalu coba lagi.');
    throw e;
  } finally { clearTimeout(t); }
}

function muatSnap(cfg) {
  if (window.snap) return Promise.resolve();
  if (!SNAP_OK.test(String(cfg.snapJs || ''))) return Promise.reject(new Error('Alamat halaman pembayaran tidak dikenali. Hubungi admin.'));
  if (!snapLoading) snapLoading = new Promise((res, rej) => {
    const sc = document.createElement('script'), gagal = msg => { clearTimeout(t); snapLoading = null; sc.remove(); rej(new Error(msg)); };
    const t = setTimeout(() => gagal('Halaman pembayaran Midtrans terlalu lama dimuat. Coba lagi.'), 20000);
    sc.src = cfg.snapJs; sc.setAttribute('data-client-key', cfg.clientKey);
    sc.onload = () => { clearTimeout(t); res(); };
    sc.onerror = () => gagal('Gagal memuat halaman pembayaran Midtrans.');
    document.head.appendChild(sc);
  });
  return snapLoading;
}

/* Loading khusus pembayaran (di atas panel & HP game) */
export function tampilLoadingBayar(teks) {
  let el = document.getElementById('payLoader');
  if (!el) {
    el = document.createElement('div'); el.id = 'payLoader'; el.className = 'pay-loader';
    el.innerHTML = '<div class="pay-loader-box"><div class="pay-spin"></div><div class="pay-loader-t" id="payLoaderT"></div><div class="pay-loader-s">Jangan tutup halaman ini</div><div id="payLoaderFb" style="display:none;margin-top:12px;text-align:center"></div></div>';
    document.body.appendChild(el);
  }
  document.getElementById('payLoaderT').textContent = teks || 'Menyiapkan pembayaran…';
  el.classList.add('show');
}
export function sembunyiLoadingBayar() { resetCadangan(); const el = document.getElementById('payLoader'); if (el) el.classList.remove('show'); }

/* Selama popup Midtrans terbuka: game berhenti menggambar 3D, dan <html>/<body> (touch-action:none milik game) dilonggarkan supaya popup
   (iframe lintas-origin) bisa di-scroll di HP. Dilepas saat: popup ditutup (onClose/onError), iframe Midtrans yang tadinya ada sudah hilang,
   atau pemain mengetuk halaman game (popup menutup seluruh layar, jadi ketukan di halaman = popup sudah tertutup). */
function snapOff() { snapMode(false); }
function snapMode(on) {
  document.documentElement.classList.toggle('snap-open', on);
  clearInterval(snapWatch); document.removeEventListener('pointerdown', snapOff, true);
  if (on) {
    let seen = false, gone = 0;
    snapWatch = setInterval(() => {
      if (document.querySelector('iframe[src*="midtrans.com"]')) { seen = true; gone = 0; }
      else if (seen && ++gone >= 3) snapMode(false);
    }, 700);
    document.addEventListener('pointerdown', snapOff, true);
  }
  try { hooks.onSnap(on); } catch (e) { console.warn(e); }
}

/* ---- Cadangan bila halaman pembayaran Midtrans tidak terbuka ----
   Link "klik di sini" muncul bila loading terlalu lama (PAY_T.linkMs) atau bila popup Midtrans tidak selesai dimuat (PAY_T.popupMs).
   Alamat halaman Midtrans datang dari server pembayaran (redirectUrl) dan hanya diterima bila hostnya Midtrans resmi. */
const PAY_T = { linkMs: 7000, popupMs: 12000 };
const MID_HALAMAN = /^https:\/\/app(\.sandbox)?\.midtrans\.com\//;
let payFb = { url: '', coba: null, tutup: null, tampil: false }, payFbTimer = 0, popupWatch = 0, popupOnLoad = null, popupLoaded = false;

function urlHalamanMidtrans(d) { const u = String((d && d.redirectUrl) || ''); return MID_HALAMAN.test(u) ? u : ''; }
function jadwalCadangan(ms) { clearTimeout(payFbTimer); payFb.tampil = false; payFbTimer = setTimeout(() => { payFb.tampil = true; isiCadangan(); }, ms); }
function resetCadangan() {
    clearTimeout(payFbTimer); payFb.tampil = false;
    const fb = document.getElementById('payLoaderFb'); if (fb) { fb.style.display = 'none'; fb.textContent = ''; }
}
function isiCadangan() {
    const fb = document.getElementById('payLoaderFb'); if (!fb) return;
    fb.textContent = '';
    const baris = el => { el.style.cssText += ';display:block;margin:8px auto 0'; fb.appendChild(el); };
    if (payFb.url) {
        const a = document.createElement('a');
        a.href = payFb.url; a.rel = 'noopener'; a.textContent = 'Halaman pembayaran tidak terbuka? Klik di sini';
        a.style.cssText = 'font-weight:700;font-size:13px;text-decoration:underline;color:inherit';
        baris(a);
    }
    const tombol = (teks, fn) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = teks; b.onclick = fn;
        b.style.cssText = 'background:none;border:0;padding:4px 0;font:inherit;font-size:13px;text-decoration:underline;color:inherit;cursor:pointer';
        baris(b);
    };
    if (payFb.coba) tombol(payFb.url ? 'Coba muat ulang' : 'Terlalu lama? Coba lagi', payFb.coba);
    if (payFb.tutup) tombol('Batal', payFb.tutup);
    fb.style.display = 'block';
}
function tampilBarCadangan(url) {      // dipakai saat popup Midtrans macet: loader sudah ditutup, jadi link tampil melayang di atas popup
    if (!url || document.getElementById('payFbBar')) return;
    const b = document.createElement('div'); b.id = 'payFbBar';
    b.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:2147483647;background:#111;color:#fff;border-radius:12px;padding:12px 14px;font:600 13px/1.4 system-ui,sans-serif;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.4)';
    const a = document.createElement('a'); a.href = url; a.rel = 'noopener'; a.textContent = 'Halaman pembayaran tidak terbuka? Klik di sini';
    a.style.cssText = 'color:#fff;text-decoration:underline';
    b.appendChild(a); document.body.appendChild(b);
}
function hapusBarCadangan() { const b = document.getElementById('payFbBar'); if (b) b.remove(); }
function stopAwasiPopup() { clearInterval(popupWatch); popupWatch = 0; if (popupOnLoad) { document.removeEventListener('load', popupOnLoad, true); popupOnLoad = null; } }
/* Awasi popup Snap: bila iframe Midtrans tidak selesai dimuat dalam PAY_T.popupMs, tampilkan link cadangan. aktif() = masih menunggu hasil bayar. */
function awasiPopup(url, aktif) {
    stopAwasiPopup(); hapusBarCadangan(); popupLoaded = false;
    popupOnLoad = e => { const t = e && e.target; if (t && t.tagName === 'IFRAME' && /midtrans\.com/.test(String(t.src || ''))) { popupLoaded = true; hapusBarCadangan(); } };
    document.addEventListener('load', popupOnLoad, true);
    const mulai = Date.now();
    popupWatch = setInterval(() => {
        if (!aktif() || popupLoaded || Date.now() - mulai > 120000) { stopAwasiPopup(); return; }
        if (Date.now() - mulai > PAY_T.popupMs) tampilBarCadangan(url);
    }, 500);
}

/* tahap 'F' = pembayaran awal (lunas / DP), 'P' = pelunasan sisa DP.
   cb.onDone({ kode, tahap, type, status?, trx?, message? }) dipanggil SEKALI saat urusan bayar selesai:
   type = 'success' | 'pending' (status = status order terbaru dari server) | 'close' (popup ditutup / dibatalkan) | 'error' | 'fail' (gagal mulai, ada message) */
const trk = (k, d, o) => { try { window.ftrEvent && window.ftrEvent(k, d, o); } catch (e) { } };   // pelacak aktivitas (ftr-track.js)
export async function mulaiBayar(kode, tahap, cb = {}) {
  tahap = tahap === 'P' ? 'P' : 'F';
  if (busy) return;
  trk('bayar_buka', tahap);                       // sama dengan web utama: F = pembayaran awal, P = pelunasan
  busy = true;
  const run = ++payRun, batal = () => run !== payRun;       // "Coba lagi" / "Batal" membatalkan proses lama supaya tidak muncul dua popup
  let selesai = false;
  const done = res => { if (res && (res.type === 'success' || res.type === 'pending')) trk(res.type === 'success' ? 'bayar_ok' : 'bayar_tunggu', tahap); busy = false; stopAwasiPopup(); hapusBarCadangan(); try { cb.onDone && cb.onDone({ kode, tahap, ...res }); } catch (e) { console.error(e); } };
  const hasil = async type => {                    // webhook tetap jalan; /sync supaya status langsung terbarui di layar
    selesai = true;
    let sync = null; try { sync = await payApi('/sync', { kode, tahap }); } catch (e) { console.warn('sync:', e); }
    done({ type, status: sync && sync.status ? statusNorm(sync.status) : null, trx: sync ? sync.trx : null });
  };
  payFb = {
    url: '', tampil: false,
    coba: () => { payRun++; busy = false; sembunyiLoadingBayar(); snapMode(false); mulaiBayar(kode, tahap, cb); },
    tutup: () => { payRun++; sembunyiLoadingBayar(); snapMode(false); done({ type: 'close' }); }
  };
  tampilLoadingBayar('Menyiapkan pembayaran…');
  jadwalCadangan(PAY_T.linkMs);
  try {
    if (!payCfg) payCfg = await payApi('/config');
    if (batal()) return;
    const d = await payApi('/snap', { kode, tahap });             // token lebih dulu: tidak bergantung pada file snap.js
    if (batal()) return;
    payFb.url = urlHalamanMidtrans(d);
    if (payFb.tampil) isiCadangan();                               // link sudah bisa dipakai
    await muatSnap(payCfg);
    if (batal()) return;
    sembunyiLoadingBayar();
    snapMode(true);
    window.snap.pay(d.token, {
      onSuccess: () => hasil('success'),
      onPending: () => hasil('pending'),
      onError: () => { selesai = true; snapMode(false); done({ type: 'error', message: 'Pembayaran gagal diproses. Coba lagi atau pilih metode lain.' }); },
      onClose: () => { if (selesai) return; snapMode(false); done({ type: 'close' }); }
    });
    awasiPopup(payFb.url, () => !selesai && !batal());
  } catch (e) {
    console.error(e);
    if (batal()) return;
    if (payFb.url) {                // token sudah ada tetapi popup tidak bisa dimuat: loader tetap tampil beserta link ke halaman Midtrans
      tampilLoadingBayar('Halaman pembayaran belum bisa dibuka.');
      payFb.tampil = true; isiCadangan();
    } else {
      sembunyiLoadingBayar(); snapMode(false);
      done({ type: 'fail', message: (e && e.message) || 'Gagal memulai pembayaran.' });
    }
  }
}
