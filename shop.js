// shop.js — katalog, tas, checkout, kasir. Memakai firebase.js milik website utama (saveOrder, listenProduk, voucher, auth).
// TIDAK ada katalog/harga/ID order buatan sendiri: semua dari Firestore project fvcktherules-store.
import { mulaiBayar, isPaying, payApi, tampilLoadingBayar, sembunyiLoadingBayar, statusNorm, waitText } from './pay.js?v=20261051';
export const MAIN_ORIGIN = 'https://gloriam.id';
const FB_URL = MAIN_ORIGIN + '/firebase.js?v=20261228';          // modul yang sama dengan website utama (satu sumber kebenaran; versi disamakan dgn script.js utama)
const GAS_ORDER_BACKUP = 'https://script.google.com/macros/s/AKfycbypW_Y9MnUwXrC0kePXDn-IkSmYW23a5--sMcjzLBahNcXsq9XXsmP3MSPYYnKBd3x56g/exec';
const GAS_BITESHIP = 'https://script.google.com/macros/s/AKfycbyDTEPvP5yndja35U02nkC4lsYRy3vQqVe2s4NTx-MxBE8MCSB9co2ztG5ZDMtJzuAO/exec';
const WILAYAH = 'https://www.emsifa.com/api-wilayah-indonesia/v2';
const SIZES = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const T = (k, d, o) => { try { window.ftrEvent && window.ftrEvent(k, d, o); } catch (e) {} };   // pelacak aktivitas (ftr-track.js), aman kalau belum termuat
const AKS = '-';                       // varian tunggal aksesoris (tanpa warna/ukuran); sama dengan stokIdAks() di firebase.js
const CART_KEY = 'fvckgame.cart.v1', LAST_KEY = 'fvckgame.lastReceipt.v1';

export const S = { products: [], acc: [], status: 'loading', fb: null, user: null, cart: [], listeners: new Set() };
let stokMap = {}, stokPids = {};      // stok per varian (warna+ukuran) dari koleksi "stok" toko utama
let view = '';                        // tampilan panel saat ini ('product' = detail produk)
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const rp = n => 'Rp' + Math.round(Number(n) || 0).toLocaleString('id-ID');
// Keterangan produk dari admin berisi HTML sederhana (<b>, <br>, dst). Tampilkan sebagai format, tapi buang tag/atribut berbahaya.
const RICH_OK = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'BR', 'P', 'UL', 'OL', 'LI', 'SPAN', 'SMALL', 'DIV', 'A']);
const RICH_DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'SVG', 'MATH']);
export function rich(src) {
  const html = String(src ?? '').replace(/\\n|\n/g, '<br>');
  const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
  (function walk(node) {
    [...node.childNodes].forEach(ch => {
      if (ch.nodeType === 3) return;
      if (ch.nodeType !== 1) { ch.remove(); return; }
      if (RICH_DROP.has(ch.tagName.toUpperCase())) { ch.remove(); return; }
      walk(ch);
      if (!RICH_OK.has(ch.tagName)) { ch.replaceWith(...ch.childNodes); return; }
      const href = ch.tagName === 'A' ? ch.getAttribute('href') : null;
      [...ch.attributes].forEach(a => ch.removeAttribute(a.name));
      if (href && /^https?:\/\//i.test(href)) { ch.setAttribute('href', href); ch.setAttribute('target', '_blank'); ch.setAttribute('rel', 'noopener noreferrer'); }
    });
  })(doc.body);
  return doc.body.innerHTML;
}
const digits = v => Number(String(v ?? '').replace(/\D/g, '')) || 0;
const $ = (s, r = document) => r.querySelector(s);

/* ---------- UI panel ---------- */
let ui = { onChange: () => {}, onCart: () => {}, toast: () => {}, beep: () => {} };
export function bindUI(x) { ui = { ...ui, ...x }; }
const P = { el: $('#panel'), sheet: $('#panel .sheet'), body: $('#pBody'), title: $('#pTitle'), back: $('#pBack'), bag: $('#pBag'), steps: $('#pSteps'), backFn: null };
// o.web  : halaman bertema toko ('t-katalog', 't-detail', dst; warna latarnya di style.css, bagian TEMA TOKO). Tanpa o.web = lembaran biasa (cara main, profil).
// o.step : 2 = alamat, 3 = ringkasan (sama dengan langkah di web)
function show(title, html, backFn, o = {}) {
  P.el.hidden = false; P.title.textContent = title; P.body.innerHTML = html; P.body.scrollTop = 0;
  P.sheet.className = 'sheet' + (o.web ? ' web ' + o.web : ''); tutupMdl();
  P.steps.hidden = !o.step; P.steps.innerHTML = o.step ? ['pilih', 'alamat', 'ringkasan'].map((n, i) => `<span class="${i + 1 === o.step ? 'on' : ''}">${i + 1}<b>${n}</b></span>`).join('<i></i>') : '';
  P.bag.hidden = !o.bag; lencanaTas();
  P.backFn = backFn || null; P.back.hidden = !backFn; view = ''; ui.onChange(true);
}
function lencanaTas() { const n = cartCount(), b = $('#pBagN'); b.textContent = n; b.hidden = !n; P.bag.setAttribute('aria-label', n ? `Keranjang, ${n} barang` : 'Keranjang'); }
// kotak kecil di atas halaman: tabel ukuran, voucher, konfirmasi
function mdl(html, cls = '') { tutupMdl(); const m = document.createElement('div'); m.className = 'mdl modal-overlay'; m.innerHTML = `<div class="mdl-in modal-card ${cls}" role="dialog" aria-modal="true">${html}</div>`; m.addEventListener('pointerdown', e => { if (e.target === m) tutupMdl(); }); P.sheet.append(m); }
const tutupMdl = () => { const m = $('.mdl', P.sheet); m && m.remove(); };
export function closePanel() { P.el.hidden = true; ui.onChange(false); }
export const panelOpen = () => !P.el.hidden;
$('#pClose').onclick = closePanel; $('#pBack').onclick = () => P.backFn && P.backFn();
P.el.addEventListener('pointerdown', e => { if (e.target === P.el) closePanel(); });

/* ---------- Firebase + katalog (live) ---------- */
const diGame = p => p.tampilGame !== 'no' && !(p.early?.aktif && p.badge === 'pre' && !p.poClosed && Date.now() < Date.parse(p.early.sampai));   // pilihan "Tampilkan di game?" di admin (belum diisi = tampil); early pre-order hanya di web toko
export async function initShop(onUpdate) {
  loadCart();
  try {
    S.fb = await import(FB_URL);
    S.fb.listenProduk(list => {
      S.products = list.filter(diGame).map(p => ({
        id: p.id, name: p.nama || '', price: p.harga, priceN: digits(p.harga), badge: (p.badge || '').toLowerCase(),
        status: p.status || '', colors: p.warna ? p.warna.split('/').map(c => c.trim()).filter(Boolean) : [],
        stock: p.stok ? p.stok.split('/').map(s => s.trim()) : [], thumb: p.thumbnail || '', design: p.desain || '', kaosCoba: p.kaosCoba, details: p.details || [],
        specs: p.specs || '', addons: Array.isArray(p.tambahan) ? p.tambahan.filter(a => a && a.nama).map(a => ({ nama: String(a.nama), harga: Number(a.harga) || 0 })) : [], dpAllowed: p.dpAllowed || 'yes', dpMode: p.dpMode || '', dpValue: Number(p.dpValue) || 0, kodePrefix: p.kodePrefix || '', poClosed: !!p.poClosed, order: p.order || 0
      })).filter(p => ['pre', 'ready', 'sold'].includes(p.badge)).sort((a, b) => b.order - a.order);
      S.status = 'ok'; notify(onUpdate);
    }, err => { console.error(err); S.status = 'error'; notify(onUpdate); });
    // Aksesoris: koleksi terpisah, tanpa warna/ukuran. Dinormalisasi ke bentuk produk (varian tunggal '-') supaya
    // keranjang, stok, checkout & struk memakai kode yang sama dengan kaos.
    if (S.fb.listenAksesoris) S.fb.listenAksesoris(list => {
      S.acc = list.filter(diGame).map(p => ({
        id: p.id, acc: true, name: p.nama || '', price: p.harga, priceN: digits(p.harga), badge: (p.badge || '').toLowerCase(),
        status: p.status || '', colors: [AKS], stock: [AKS], thumb: p.thumbnail || '', design: p.desain || '', details: p.details || [],
        specs: p.specs || '', addons: [], dpAllowed: p.dpAllowed || 'yes', dpMode: p.dpMode || '', dpValue: Number(p.dpValue) || 0, kodePrefix: p.kodePrefix || '', poClosed: !!p.poClosed, order: p.order || 0, big: !!p.besar   // big = tampil besar menempel di tembok (game 3D), tanpa bingkai
      })).filter(p => ['pre', 'ready', 'sold'].includes(p.badge)).sort((a, b) => b.order - a.order);
      notify(onUpdate); if (view === 'product' && !P.el.hidden && sel.pid) openProduct(sel.pid, prodBack);
    }, err => { console.error('aksesoris', err); S.acc = []; notify(onUpdate); });
    if (S.fb.listenStok) S.fb.listenStok(docs => {
      stokMap = {}; stokPids = {};
      docs.forEach(d => { stokMap[d.id] = Number(d.qty) || 0; if (d.pid) stokPids[d.pid] = true; });
      notify(onUpdate);
      if (view === 'product' && !P.el.hidden && sel.pid) openProduct(sel.pid, prodBack);
    });
    if (S.fb.listenTabelUkuran) S.fb.listenTabelUkuran(baris => { UKURAN = baris.map(b => [b.u, b.l, b.p]); document.dispatchEvent(new Event('tabel-ukuran')); });
    S.fb.onAuthStateChanged(S.fb.auth, u => { S.user = u; });
  } catch (e) { console.error('Gagal memuat firebase.js utama', e); S.status = 'error'; notify(onUpdate); }
}
function notify(cb) { cb && cb(S.status); S.listeners.forEach(f => f()); }
const byId = id => S.products.find(p => p.id === id) || S.acc.find(p => p.id === id);
const stokTracked = p => !!(p && stokPids[p.id]);
const stokQty = (p, color, size) => Number(stokMap[S.fb.stokId(p.id, color, size)]) || 0;
const stokTotal = (p, color) => p.acc ? stokQty(p, AKS, AKS) : SIZES.reduce((n, sz) => n + (color ? stokQty(p, color, sz) : p.colors.reduce((a, c) => a + stokQty(p, c, sz), 0)), 0);
const sizeOk = (p, color, size) => !stokTracked(p) ? p.stock.includes(size) : (color ? stokQty(p, color, size) > 0 : p.colors.some(c => stokQty(p, c, size) > 0));
const warnaOk = (p, color) => p.acc ? (!stokTracked(p) || stokQty(p, AKS, AKS) > 0) : !stokTracked(p) || SIZES.some(sz => stokQty(p, color, sz) > 0);
// tambahan opsional (lengan panjang, bundling, dst): pilihan disimpan sebagai daftar nama
const addonsOf = (p, names) => (names || []).map(n => (p.addons || []).find(a => a.nama === n)).filter(Boolean);
const unitPrice = (p, names) => p.priceN + addonsOf(p, names).reduce((n, a) => n + a.harga, 0);
const addonText = (p, names) => addonsOf(p, names).map(a => a.nama).join(', ');
// teks varian: kaos "Hitam|M", aksesoris tidak punya varian
const varTxt = (color, size) => (color === AKS && size === AKS) ? '' : ` (${color}|${size})`;
const addonKey = names => [...(names || [])].sort().join('|');
export const orderable = p => !!p && (p.badge === 'pre' || p.badge === 'ready') && !p.poClosed && p.colors.length > 0 && p.stock.length > 0 && !(stokTracked(p) && stokTotal(p) <= 0);
const stateMsg = () => S.status === 'loading' ? '<div class="msg">Memuat katalog dari toko utama…</div>'
  : S.status === 'error' ? `<div class="msg err">Gagal memuat katalog (koneksi / Firebase). Coba muat ulang, atau buka <a href="${MAIN_ORIGIN}" style="color:inherit">toko utama</a>.</div>`
  : !S.products.length && !S.acc.length ? '<div class="msg">Belum ada produk di katalog.</div>' : '';

/* ---------- Keranjang ---------- */
function loadCart() { try { const c = JSON.parse(localStorage.getItem(CART_KEY) || '[]'); S.cart = Array.isArray(c) ? c.filter(i => i && i.pid && i.color && i.size && i.qty > 0).map(i => ({ ...i, addons: Array.isArray(i.addons) ? i.addons : [] })).slice(0, 50) : []; } catch { S.cart = []; } }
function saveCart() { try { localStorage.setItem(CART_KEY, JSON.stringify(S.cart)); } catch {} ui.onCart(cartCount()); lencanaTas(); }
export const cartCount = () => S.cart.reduce((n, i) => n + i.qty, 0);
// Validasi tiap baris terhadap data katalog TERBARU (harga selalu dari Firestore, bukan dari localStorage)
function lines(src = S.cart) {
  return src.map(i => {
    const p = byId(i.pid); let err = '';
    if (S.status !== 'ok') err = 'Katalog belum dimuat';
    else if (!p) err = 'Produk sudah tidak ada';
    else if (!orderable(p)) err = p.poClosed ? 'Pre Order ditutup' : 'Tidak tersedia';
    else if (!p.colors.includes(i.color)) err = 'Warna tidak tersedia';
    else if (!sizeOk(p, i.color, i.size) || (stokTracked(p) && stokQty(p, i.color, i.size) <= 0)) err = 'Ukuran habis';
    else if (stokTracked(p) && i.qty > stokQty(p, i.color, i.size)) err = `Stok tinggal ${stokQty(p, i.color, i.size)}`;
    const unit = p ? unitPrice(p, i.addons) : 0;
    return { ...i, p, err, unit, sub: p && !err ? unit * i.qty : 0 };
  });
}
const isiPesan = () => lines(co.item ? [co.item] : S.cart);      // yang sedang di-checkout: satu barang (beli sekarang) atau seluruh keranjang
const subtotal = L => L.reduce((n, l) => n + l.sub, 0);
const satuan = L => L.flatMap((l, i) => Array.from({ length: l.qty }, () => ({ ...l, i })));      // tampil satu baris per potong, sama dengan web
const varian = l => l.p?.acc ? 'Aksesoris' : `${l.color} | ${l.size}${l.p && addonText(l.p, l.addons) ? ' + ' + addonText(l.p, l.addons) : ''}`;
export function addToCart(pid, color, size, qty, addons = []) {
  const p = byId(pid);
  if (!orderable(p) || !p.colors.includes(color) || !sizeOk(p, color, size)) return false;
  const ak = addonKey(addons);
  const ex = S.cart.find(i => i.pid === pid && i.color === color && i.size === size && addonKey(i.addons) === ak);
  const sudah = S.cart.filter(i => i.pid === pid && i.color === color && i.size === size).reduce((n, i) => n + i.qty, 0);
  if (stokTracked(p) && sudah + qty > stokQty(p, color, size)) return 'stok';
  if (ex) ex.qty = Math.min(20, ex.qty + qty); else S.cart.push({ pid, color, size, qty, addons: addonsOf(p, addons).map(a => a.nama) });
  saveCart(); return true;
}

/* ---------- Katalog & produk ---------- */
// "katalog" = yang bisa dipesan, yang habis ada di arsip (sama dengan web)
const FILTERS = {
  all: ['Katalog', p => p.badge !== 'sold', 'Semua produk yang bisa kamu pesan sekarang, ready stock dan pre order.'],
  pre: ['Pre Order', p => p.badge === 'pre', 'Produk yang sedang dibuka untuk pre order.'],
  ready: ['Ready Stock', p => p.badge === 'ready', 'Produk yang siap kirim.'],
  sold: ['Arsip', p => p.badge === 'sold', 'Koleksi yang sudah habis terjual.'],
  acc: ['Aksesoris', p => !!p.acc, 'Pelengkap kaosmu.']
};
// label kartu: status dari admin; kalau isinya kosong atau hanya spasi, pakai nama jenisnya (dulu muncul lencana kuning tanpa tulisan)
const lencana = p => String(p.status || '').replace(/[\s\u200b-\u200d\u2060\ufeff]+/g, ' ').trim() || ({ pre: 'PRE ORDER', ready: 'READY STOCK', sold: 'SOLD' })[p.badge];
let rak = 'all';
export function openCatalog(f = rak) {
  if (!FILTERS[f]) f = 'all';
  rak = f; T('katalog', FILTERS[f][0]);
  const list = S.products.concat(S.acc).filter(FILTERS[f][1]);
  const tabs = Object.entries(FILTERS).map(([k, v]) => `<button data-act="cat" data-v="${k}" ${k === f ? 'aria-current="page"' : ''}>${v[0]}</button>`).join('');
  const grid = list.map(p => `<div class="kt" data-act="prod" data-v="${esc(p.id)}"><span class="lc ${p.badge}">${esc(lencana(p))}</span>
    <img src="${esc(p.thumb)}" alt="${esc(p.name)}" loading="lazy"><h3>${esc(p.name)}</h3><p>${esc(rp(p.priceN))}</p><button>${p.badge === 'sold' ? 'lihat' : 'select'}</button></div>`).join('');
  show('gloriam', `<nav class="tabs-web">${tabs}</nav><div class="hal"><h2>${FILTERS[f][0]}</h2><p class="sub">${FILTERS[f][2]}</p>
    ${stateMsg() || (list.length ? `<div class="kt-grid">${grid}</div>` : `<div class="kosong-web"><p>${f === 'acc' ? 'Belum ada aksesoris.' : 'Belum ada produk di sini.'}</p></div>`)}</div>`, null, { web: 't-katalog r-' + f, bag: true });
  const on = $('.tabs-web [aria-current]'); if (on) on.parentNode.scrollLeft = on.offsetLeft - (on.parentNode.clientWidth - on.offsetWidth) / 2;
}
let sel = { pid: '', color: '', size: '', addons: [] };
function stokInfoText(p) {
  if (!stokTracked(p)) return '';
  const q = (sel.color && sel.size) ? stokQty(p, sel.color, sel.size) : stokTotal(p, sel.color);
  const lb = (sel.color && sel.size) ? 'Stok' : (sel.color ? `Stok ${sel.color}` : 'Total stok');
  return `<div class="stokinfo ${q <= 0 ? 'habis' : q <= 5 ? 'tipis' : ''}">${esc(q <= 0 ? `${lb}: habis` : `${lb}: ${q}${q <= 5 ? ' · tinggal sedikit!' : ''}`)}</div>`;
}
// bulatan contoh warna, daftarnya sama dengan web; nama yang tidak dikenal tampil tanpa bulatan
const WARNA = { black: '#111', hitam: '#111', white: '#fff', putih: '#fff', red: '#d92b2b', merah: '#d92b2b', blue: '#2563c9', biru: '#2563c9', navy: '#1c2a4a', green: '#2e8b57', hijau: '#2e8b57', yellow: '#ffd21f', kuning: '#ffd21f', grey: '#8d8d8d', gray: '#8d8d8d', abu: '#8d8d8d', cream: '#f3e9d2', krem: '#f3e9d2', brown: '#6b4423', cokelat: '#6b4423', coklat: '#6b4423', maroon: '#6d1a2a', pink: '#f39ac0' };
const contohWarna = nama => { const w = String(nama).toLowerCase().split(/[\s-]+/).map(k => WARNA[k]).filter(Boolean); return w.length ? `<i class="cw" style="background:${w[1] ? `linear-gradient(135deg,${w[0]} 50%,${w[1]} 50%)` : w[0]}"></i>` : ''; };
let prodBack = () => openCatalog();                                 // tujuan tombol kembali di halaman produk (katalog atau toko 3D)
export function openProduct(pid, back = () => openCatalog()) {
  const p = byId(pid); if (!p) return openCatalog();
  const lanjut = view === 'product' && sel.pid === pid;           // render ulang (pilih opsi / stok berubah): jangan lompat ke atas
  const keep = lanjut ? P.body.scrollTop : 0, geser = lanjut ? $('.ft')?.scrollLeft || 0 : 0;
  if (!lanjut) T('produk', p.name);
  prodBack = back || prodBack;
  if (sel.pid !== pid) sel = { pid, color: p.colors.length === 1 ? p.colors[0] : '', size: p.acc ? AKS : '', addons: [] };
  if (sel.color && !warnaOk(p, sel.color)) sel.color = '';
  if (sel.size && !sizeOk(p, sel.color, sel.size)) sel.size = '';
  if (p.acc) { sel.color = AKS; sel.size = AKS; }                 // aksesoris: varian tunggal, tidak ada pilihan warna/ukuran
  sel.addons = sel.addons.filter(n => (p.addons || []).some(a => a.nama === n));
  const ok = orderable(p), foto = p.details.length ? p.details : [p.thumb];
  const imgs = foto.map(u => `<img src="${esc(u)}" alt="${esc(p.name)}" loading="lazy">`).join('');
  const op = (akt, a, act, v, isi) => `<button class="op ${akt && a ? 'on' : ''}" aria-pressed="${!!(akt && a)}" ${a ? '' : 'disabled'} data-act="${act}" data-v="${esc(v)}">${isi}</button>`;
  const colors = p.colors.map(c => op(sel.color === c, warnaOk(p, c), 'color', c, contohWarna(c) + esc(c))).join('');
  const sizes = SIZES.map(s => op(sel.size === s, sizeOk(p, sel.color, s), 'size', s, s)).join('');
  const adds = (p.addons || []).map((a, i) => `<button class="op tb ${sel.addons.includes(a.nama) ? 'on' : ''}" role="checkbox" aria-checked="${sel.addons.includes(a.nama)}" data-act="addon" data-v="${i}"><span>${esc(a.nama)}</span><b>+${esc(rp(a.harga))}</b></button>`).join('');
  const habis = p.badge === 'sold' || p.poClosed || (stokTracked(p) && stokTotal(p) <= 0);
  const why = ok ? '' : `<div class="stokinfo habis">${p.badge === 'sold' ? 'Produk ini sudah habis (arsip).' : p.poClosed ? 'Pre order sudah ditutup.' : habis ? 'Stok habis.' : 'Varian belum tersedia.'}</div>`;
  const wa = 'https://wa.me/6285725706337?text=' + encodeURIComponent(`Halo, saya mau tanya soal ${p.name}.`);
  show(p.name, `<div class="hal"><div class="ft-w"><div class="ft">${imgs}</div><span class="ft-n" ${foto.length < 2 ? 'hidden' : ''}>1/${foto.length}</span>${bisaDicoba(p) ? `<button class="btn-coba" data-act="coba">${IKON_KAMERA}Coba di badanmu</button>` : ''}</div>
    <h2 class="nm">${esc(p.name)}</h2><div class="hrg">${esc(rp(unitPrice(p, sel.addons)))}</div><p class="dp-web" id="detDp" hidden></p>${why}
    ${ok && !p.acc ? `<div class="pil" id="aW"><div class="sl"><span>PILIH WARNA</span></div><div class="ops">${colors}</div></div>
    <div class="pil" id="aU"><div class="sl"><span>PILIH UKURAN</span><button class="lk" data-act="guide">Tabel ukuran</button></div><div class="ops">${sizes}</div></div>` : ''}${ok ? stokInfoText(p) : ''}
    ${ok && adds ? `<div class="sl"><span>TAMBAHAN (OPSIONAL)</span></div><div class="ops satu">${adds}</div>` : ''}
    ${ok && !p.acc && sel.color && sel.size ? `<div class="pilihan"><span>${esc([sel.color, sel.size, ...sel.addons].join(' · '))}</span><b>${rp(unitPrice(p, sel.addons))}</b></div>` : ''}
    <div class="beli"><button class="tas" data-act="add" aria-label="Masukkan keranjang" ${ok ? '' : 'disabled'}>${IKON_TAS}</button><button class="hitam" data-act="beli" ${ok ? '' : 'disabled'}>${ok ? 'BELI SEKARANG' : habis ? 'SUDAH HABIS' : 'BELUM TERSEDIA'}</button></div>
    <ul class="info-web"><li>Ongkir J&amp;T dihitung dari alamatmu</li><li><a href="${esc(wa)}" target="_blank" rel="noopener">Tanya via WhatsApp</a></li></ul>
    <div class="spek"><div class="sl"><span>Spesifikasi produk</span></div><div class="specs-t">${p.specs ? rich(p.specs) : 'Spesifikasi belum tersedia.'}</div></div></div>`, prodBack, { web: 't-detail', bag: true });
  P.body.dataset.pid = pid; view = 'product'; P.body.scrollTop = keep;
  const ft = $('.ft'); ft.scrollLeft = geser;
  ft.addEventListener('scroll', () => { const f = [...ft.children], t = ft.scrollLeft + ft.clientWidth / 2; let i = f.findIndex(x => x.offsetLeft - ft.offsetLeft + x.offsetWidth > t); if (i < 0) i = f.length - 1; $('.ft-n').textContent = `${i + 1}/${f.length}`; }, { passive: true });
  if (ok) muatBayar().then(() => { const el = $('#detDp'); if (!el || view !== 'product' || sel.pid !== pid || !payS || !S.fb.hitungMinDP || p.dpAllowed === 'no') return;
    const total = unitPrice(p, sel.addons), min = minDP(total, [{ p, unit: total, qty: 1 }]); el.hidden = !(min < total); el.textContent = `Bisa DP mulai ${rp(min)}`; });
}
const IKON_KAMERA = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.2"/></svg>';
const IKON_TAS = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>';
const IKON_HAPUS = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5"/></svg>';
function kurangPilihan() {                                         // pilihan yang masih kosong ditandai merah lalu digulirkan ke layar
  if (sel.color && sel.size) return false;
  $('#aW')?.classList.toggle('kurang', !sel.color); $('#aU')?.classList.toggle('kurang', !sel.size);
  $(sel.color ? '#aU' : '#aW')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  ui.toast(sel.color ? 'PILIH UKURAN DULU!' : sel.size ? 'PILIH WARNA DULU!' : 'PILIH WARNA & UKURAN!'); return true;
}
function masukTas() {
  if (kurangPilihan()) return;
  const p = byId(sel.pid), r = addToCart(sel.pid, sel.color, sel.size, 1, sel.addons);
  if (r === true) { T('tas', p?.name); ui.beep('add'); ui.toast('masuk keranjang', ['lihat', () => openCart()]); }
  else ui.toast(r === 'stok' ? `STOK TINGGAL ${stokQty(p, sel.color, sel.size)}, SUDAH DI KERANJANG!` : 'STOK VARIAN INI HABIS!');
}
function beliSekarang() {                                          // langsung ke alamat dengan satu barang ini; isi keranjang tidak disentuh
  if (kurangPilihan()) return;
  const p = byId(sel.pid); if (!orderable(p) || (stokTracked(p) && stokQty(p, sel.color, sel.size) <= 0)) return ui.toast('STOK VARIAN INI HABIS!');
  mulaiCheckout({ pid: sel.pid, color: sel.color, size: sel.size, qty: 1, addons: [...sel.addons] });
}
let UKURAN = [['S', 47, 65], ['M', 49, 69], ['L', 51, 71], ['XL', 54, 74], ['XXL', 56, 76], ['XXXL', 58, 78]];      // bawaan; diganti isi admin (settings/tabelUkuran) kalau terbaca, sama dengan web
const cm = n => String(n).replace('.', ',');
function openSizeGuide() {
  mdl(`<h3 class="modal-title">Panduan Ukuran</h3>
    <div class="ukuran-tab" role="tablist"><button role="tab" data-act="tab" data-v="tabel">Tabel</button><button role="tab" data-act="tab" data-v="cari">Cari ukuran</button></div>
    <div class="ukuran-panel"><div role="tabpanel" data-panel="tabel" aria-label="Tabel ukuran"><p>Ukur kaos yang biasa kamu pakai, lalu cari angka yang paling dekat.</p>
    <table><tr><th>Ukuran</th><th>Lebar (cm)</th><th>Panjang (cm)</th></tr>${UKURAN.map(u => `<tr class="${u[0] === sel.size ? 'on' : ''}"><td><b>${esc(u[0])}</b></td><td>${cm(u[1])}</td><td>${cm(u[2])}</td></tr>`).join('')}</table></div></div>
    <div class="mdl-b"><button data-act="mtutup">TUTUP</button></div>`);
  $('.ukuran-panel').append(cariEl); tabUkuran('tabel');
}

/* ---------- Cari ukuran & Coba di badanmu: kode dan tampilannya milik web utama (ukuran.js, coba-foto/), dimuat saat dibuka ---------- */
const cariEl = document.createElement('div'); cariEl.dataset.panel = 'cari'; cariEl.setAttribute('role', 'tabpanel'); cariEl.setAttribute('aria-label', 'Cari ukuran');
const KUNCI_BADAN = 'ftr_badan';      // tinggi & berat, hanya di HP pembeli
async function tabUkuran(tab) {
  P.sheet.querySelectorAll('.ukuran-tab button').forEach(b => b.setAttribute('aria-selected', b.dataset.v === tab));
  P.sheet.querySelectorAll('.ukuran-panel > div').forEach(d => d.classList.toggle('buka', d.dataset.panel === tab));
  const p = byId(sel.pid); if (tab !== 'cari' || !p) return;
  try {
    const { cariUkuran } = await import(MAIN_ORIGIN + '/ukuran.js?v=2');
    let badan = null; try { badan = JSON.parse(localStorage.getItem(KUNCI_BADAN)); } catch {}
    await cariUkuran(cariEl, {
      badan, simpan: b => { try { localStorage.setItem(KUNCI_BADAN, JSON.stringify(b)); } catch {} },
      tabel: () => SIZES.map(s => UKURAN.find(u => u[0] === s)).filter(Boolean).map(([u, l, p]) => ({ u, l, p })),
      warna: () => sel.color, ada: u => sizeOk(p, sel.color, u),
      pakai: u => { sel.size = u; T('ukuran', u); openProduct(p.id, prodBack); },
      tanya: () => window.open('https://wa.me/6285725706337?text=' + encodeURIComponent(`Halo, saya mau tanya ukuran ${p.name}.`), '_blank', 'noopener')
    });
  } catch (e) { console.warn('cari ukuran:', e); tabUkuran('tabel'); ui.toast('BELUM BISA DIBUKA. PERIKSA INTERNETMU.'); }
}
const bisaDicoba = p => !p.acc && orderable(p) && [...p.details, p.thumb].some(u => /^https:\/\/res\.cloudinary\.com\//.test(u));
async function cobaBadan() {
  const p = byId(sel.pid); if (!p || !bisaDicoba(p)) return;
  T('coba', p.name);
  if (!sel.color) { sel.color = p.colors.find(c => warnaOk(p, c)) || p.colors[0]; openProduct(p.id, prodBack); }
  try {
    const { bukaCobaFoto } = await import(MAIN_ORIGIN + '/coba-foto/coba-foto.js?v=14');
    await bukaCobaFoto({
      server: 'https://fvck-coba-foto.gooletok.workers.dev', teksBeli: 'Beli sekarang',
      keadaan: () => ({
        nama: p.name, harga: rp(unitPrice(p, sel.addons)), foto: p.thumb, fotoProduk: p.details.length ? p.details : [p.thumb], desain: p.design, kaosCoba: p.kaosCoba,
        warna: p.colors.map(c => ({ nama: c, aktif: sel.color === c, ada: warnaOk(p, c), contoh: contohWarna(c) })),
        ukuran: SIZES.filter(s => sizeOk(p, sel.color, s)).map(s => ({ nama: s, aktif: sel.size === s, ada: true }))
      }),
      pilih: (jenis, v) => { sel[jenis === 'warna' ? 'color' : 'size'] = v; openProduct(p.id, prodBack); },
      beli: beliSekarang, catat: x => T(x === 'jadi' ? 'coba_jadi' : 'coba_gagal', x)
    });
  } catch (e) { console.warn('coba:', e); ui.toast('BELUM BISA DIBUKA. PERIKSA INTERNETMU.'); }
}

/* ---------- Tas ---------- */
export function openCart() {
  T('keranjang');
  const L = lines(), bad = L.some(l => l.err), kembali = view === 'product' ? () => openProduct(sel.pid, prodBack) : view === 'cart' ? P.backFn : () => openCatalog();
  show('Keranjang', `<div class="hal"><h2>Keranjang</h2>${!L.length ? `<div class="kosong-web">${IKON_TAS}<b>Keranjang kosong</b><p>Pilih kaosnya dulu, nanti muncul di sini.</p><button class="hitam" data-act="cat" data-v="all">LIHAT KATALOG</button></div>`
    : `${satuan(L).map(l => `<div class="it"><img src="${esc(l.p?.thumb || '')}" alt=""><div><b>${esc(l.p?.name || 'Produk dihapus')}</b><small>${esc(varian(l))}</small>${l.err ? `<strong class="merah">${esc(l.err)}</strong>` : `<strong>${rp(l.unit)}</strong>`}</div><button data-act="cdel" data-i="${l.i}" aria-label="Hapus">${IKON_HAPUS}</button></div>`).join('')}
    <div class="it-tot"><span>TOTAL</span><b>${rp(subtotal(L))}</b></div>${bad ? '<p class="cat-web merah">Hapus dulu barang yang bertanda merah.</p>' : ''}
    <button class="hitam penuh" data-act="checkout" ${bad || S.status !== 'ok' ? 'disabled' : ''}>CHECKOUT</button>
    <p class="cat-web">Ongkir dihitung di langkah berikutnya.<br><button class="lk" data-act="cat" data-v="all">Tambah produk lain</button></p>`}</div>`, kembali, { web: 't-keranjang' });
  view = 'cart';
}

/* ---------- Checkout ---------- */
const coBaru = () => ({ item: null, f: {}, ongkir: 0, berat: 0, areaId: '', voucher: null, busy: false, tok: 0 });      // item = barang "beli sekarang", null = seluruh keranjang
let co = coBaru();
function calc() {
  const sub = subtotal(isiPesan()); let d = 0; const v = co.voucher;
  if (v) d = v.tipe === 'nominal' ? Number(v.nilai) : v.tipe === 'persen' ? Math.round(sub * Number(v.nilai) / 100) : v.tipe === 'free_ongkir' ? co.ongkir : 0;
  d = Math.max(0, Math.min(d, sub + co.ongkir));
  return { sub, ongkir: co.ongkir, d, total: sub + co.ongkir - d };
}
const opt = (arr, ph) => `<option value="">${ph}</option>` + arr.map(([v, c, x]) => `<option value="${esc(v)}" data-c="${esc(c || '')}" data-z="${esc(x || '')}">${esc(v)}</option>`).join('');
const tc = s => s.toLowerCase().split(' ').map(w => ['DKI', 'DIY', 'NAD', 'NTB', 'NTT'].includes(w.toUpperCase()) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const wc = {};
async function wil(path) { if (wc[path]) return wc[path]; let r; try { r = await fetch(WILAYAH + path); if (!r.ok) throw 0; } catch { await new Promise(x => setTimeout(x, 700)); r = await fetch(WILAYAH + path); } const j = await r.json(); return (wc[path] = j.data || j); }

const jmlPcs = () => isiPesan().reduce((n, l) => n + l.qty, 0);
const berat = () => jmlPcs() * 250;                               // sama dengan toko utama: 250 g per barang
export function openCheckout() { if (!S.cart.length) return openCart(); mulaiCheckout(null); }
function mulaiCheckout(item) { co.item = item; co.voucher = null; resetPay(); T('checkout'); alamat(); }

/* Langkah 2: alamat. Kolom, urutan, dan pesannya sama dengan halaman "Kirim ke mana?" di web. */
const kolom = (id, label, isi) => `<div class="ig" data-k="${id}"><label for="i_${id}">${label}</label>${isi}</div>`;
function alamat() {
  const f = co.f, L = isiPesan(); if (!L.length) return openCart();
  if (S.user && !f.email) f.email = S.user.email || '';
  const pilih = (id, label, ph) => kolom(id, label, `<select id="i_${id}" disabled><option value="">${ph}</option></select>`);
  show('Kirim ke mana?', `<div class="hal"><h2>Kirim ke mana?</h2>${satuan(L).map(l => `<div class="rk"><img src="${esc(l.p?.thumb || '')}" alt=""><p><b>${esc(l.p?.name || '')}</b><span>${esc(varian(l))}</span></p><strong>${rp(l.unit)}</strong></div>`).join('')}
    <div class="fb">Data penerima</div>
    ${kolom('nama', 'Nama lengkap', `<input id="i_nama" data-f="nama" value="${esc(f.nama)}" autocomplete="name" placeholder="Nama penerima">`)}
    ${kolom('wa', 'Nomor WhatsApp', `<input id="i_wa" data-f="wa" type="tel" value="${esc(f.wa)}" inputmode="tel" autocomplete="tel" placeholder="081234567890">`)}
    ${kolom('email', 'Email <span>(opsional)</span>', `<input id="i_email" data-f="email" type="email" value="${esc(f.email)}" autocomplete="email" placeholder="email@example.com">`)}
    <div class="fb">Alamat</div>
    ${pilih('prov', 'Provinsi', 'Memuat...')}${pilih('kota', 'Kota / Kab', 'Pilih provinsi dulu')}${pilih('kec', 'Kecamatan', 'Pilih kota dulu')}${pilih('kel', 'Kelurahan', 'Pilih kecamatan dulu')}
    <p class="kp" id="kodePos" hidden></p>
    ${kolom('alamat', 'Alamat detail', `<textarea id="i_alamat" data-f="alamat" rows="3" autocomplete="street-address" placeholder="Nama jalan, nomor rumah, RT/RW, patokan">${esc(f.alamat)}</textarea>`)}
    <div class="ok-web" id="ongkirTxt"></div>
    <button class="hitam penuh" data-act="toRingkas">LANJUT</button></div>`, () => co.item ? openProduct(co.item.pid, prodBack) : openCart(), { web: 't-alamat', step: 2 });
  view = 'alamat'; tulisOngkir(); initWilayah(); isiProfil();
}
// akun yang sedang masuk: kolom yang masih kosong diisi dari profil toko (sama dengan web)
async function isiProfil() {
  if (!S.user || !S.fb.getCustomerProfile) return;
  try { const p = await S.fb.getCustomerProfile(S.user.uid), f = co.f; if (!p || view !== 'alamat') return;
    [['nama', p.nama], ['wa', p.noHp], ['alamat', p.alamat]].forEach(([k, v]) => { const el = $('#i_' + k); if (v && el && !el.value) { el.value = v; f[k] = v; } });
    if (!f.prov && p.provinsi && p.kelurahan) { Object.assign(f, { prov: p.provinsi, kota: p.kota || '', kec: p.kecamatan || '', kel: p.kelurahan }); initWilayah(); }
  } catch (e) { console.warn('profil', e); }
}
function tulisOngkir(pesan, gagal) {
  const el = $('#ongkirTxt'); if (!el) return; el.className = 'ok-web' + (gagal ? ' gagal' : co.ongkir ? ' siap' : '');
  if (gagal) { const barang = isiPesan().map(l => (l.p?.name || '') + (l.p?.acc ? '' : ` ukuran ${l.size}`)).join(', ');
    el.innerHTML = `<p>${esc(pesan)}</p><button data-act="ulangOngkir">COBA LAGI</button><a href="https://wa.me/6285725706337?text=${encodeURIComponent(`Halo, saya mau tanya ongkir untuk ${barang}.`)}" target="_blank" rel="noopener">Tanya ongkir via WhatsApp</a>`; }
  else if (co.ongkir) el.innerHTML = `<span>Ongkir J&amp;T</span><b>${rp(co.ongkir)}</b><span>Total</span><b>${rp(calc().total)}</b>`;
  else el.textContent = pesan || 'Ongkir J&T muncul setelah kelurahan dipilih.';
}
const tulisPos = () => { const el = $('#kodePos'); if (el) { el.hidden = !co.f.zip; el.innerHTML = `Kode pos <b>${esc(co.f.zip)}</b>`; } };
let wilTok = 0;
async function initWilayah() {
  const tok = ++wilTok, f = co.f, D = [['prov', 'Pilih provinsi...', 'provinsi'], ['kota', 'Pilih kota...', 'kota'], ['kec', 'Pilih kecamatan...', 'kecamatan'], ['kel', 'Pilih kelurahan...', '']];
  const el = D.map(d => $('#i_' + d[0])), code = s => s.selectedOptions[0]?.dataset.c, basi = () => tok !== wilTok || !el[0].isConnected;
  const url = i => i ? [, `/regencies/${code(el[0])}.json`, `/districts/${code(el[1])}.json`, `/villages/${code(el[2])}.json`][i] : '/provinces.json';
  const kosongkan = i => { for (let k = i; k < 4; k++) { f[D[k][0]] = ''; el[k].innerHTML = `<option value="">Pilih ${D[k - 1][2]} dulu</option>`; el[k].disabled = true; } f.zip = ''; f.kode = ''; tulisPos(); co.tok++; co.ongkir = 0; co.areaId = ''; tulisOngkir(); };
  const muat = async i => {
    el[i].innerHTML = '<option value="">Memuat...</option>'; el[i].disabled = true;
    try { const r = await wil(url(i)); if (basi()) return false; el[i].innerHTML = opt(r.map(x => [tc(x.name), x.id, x.postal_code || x.postalCode || x.kodepos || '']), D[i][1]); el[i].disabled = false; return true; }
    catch { if (!basi()) el[i].innerHTML = '<option value="">Gagal memuat, buka ulang halaman ini</option>'; return false; }
  };
  const kelDipilih = () => { f.zip = el[3].selectedOptions[0]?.dataset.z || ''; f.kode = code(el[2]) || ''; tulisPos(); };
  [0, 1, 2].forEach(i => el[i].onchange = async () => { kosongkan(i + 1); f[D[i][0]] = el[i].value; salah(D[i][0], ''); if (el[i].value) await muat(i + 1); });
  el[3].onchange = () => { f.kel = el[3].value; salah('kel', ''); kelDipilih(); hitungOngkir(); };
  // kembali ke halaman ini (atau dari profil): pilihan lama dipasang lagi berurutan
  for (let i = 0; i < 4; i++) {
    if (!await muat(i)) return;
    const mau = f[D[i][0]]; if (!mau) return;
    const o = [...el[i].options].find(o => o.value.toLowerCase() === mau.toLowerCase()); if (!o) { if (i < 3) kosongkan(i + 1); f[D[i][0]] = ''; return; }
    el[i].value = o.value; f[D[i][0]] = o.value;
  }
  kelDipilih(); if (!co.ongkir || co.berat !== berat()) hitungOngkir(); else tulisOngkir();
}
async function gas(q, tries = 2) {
  for (let i = 0; i < tries; i++) { const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
    try { const r = await fetch(`${GAS_BITESHIP}?${q}`, { signal: c.signal }); const j = await r.json(); clearTimeout(t); return j; } catch { clearTimeout(t); } }
  return null;
}
async function hitungOngkir() {
  const f = co.f, tok = ++co.tok, b = berat(); co.ongkir = 0; co.areaId = ''; co.berat = b;
  if (!f.kel) return tulisOngkir();
  tulisOngkir('Mencari ongkir ke alamatmu...');
  const jadi = (area, harga) => { co.areaId = area; co.ongkir = harga; tulisOngkir(); };
  // jalur utama sama dengan web: server pembayaran toko, per kode kecamatan. Kalau gagal, jalur lama (cari area Biteship) di bawah.
  if (f.kode) { try { const h = Number((await payApi('/ongkir', { kode: f.kode, berat: b })).harga) || 0; if (tok !== co.tok) return; if (h > 0) return jadi('kec-' + f.kode, h); } catch (e) { console.warn('ongkir', e); } }
  if (tok !== co.tok) return;
  const ps = [f.zip ? gas('endpoint=search&input=' + encodeURIComponent(f.zip)) : null, gas('endpoint=search&input=' + encodeURIComponent(`${f.kel} ${f.kec}`)), gas('endpoint=search&input=' + encodeURIComponent(f.kel))];
  const [x, y, z] = await Promise.all(ps); if (tok !== co.tok) return;
  const areas = (x?.areas?.length ? x.areas : y?.areas?.length ? y.areas : z?.areas) || [];
  if (!areas.length) return tulisOngkir('Ongkir ke alamat ini belum bisa dimuat.', true);
  const has = (a, s) => (a.label || '').toUpperCase().includes(s.toUpperCase());
  const m = areas.find(a => has(a, f.kel) && has(a, f.kec)) || areas.find(a => has(a, f.kel)) || areas[0];
  tulisOngkir('Menghitung ongkir...');
  const r = await gas(`endpoint=rates&dest=${m.id}&weight=${b}`); if (tok !== co.tok) return;
  const h = Number(r?.pricing?.[0]?.price) || 0;
  h ? jadi(m.id, h) : tulisOngkir('Ongkir ke alamat ini belum bisa dimuat.', true);
}
// tanda merah di bawah kolom yang salah
function salah(k, pesan) { const g = $(`.ig[data-k="${k}"]`); if (!g) return; g.classList.toggle('salah', !!pesan); let p = $('.hint', g); if (!pesan) return p && p.remove(); if (!p) { p = document.createElement('p'); p.className = 'hint'; g.append(p); } p.textContent = pesan; }
const WAJIB = { nama: 'Isi nama penerima.', wa: 'Isi nomor WhatsApp.', prov: 'Pilih provinsi.', kota: 'Pilih kota atau kabupaten.', kec: 'Pilih kecamatan.', kel: 'Pilih kelurahan.', alamat: 'Isi alamat lengkap.' };
const waValid = t => { const d = String(t || '').replace(/[\s().-]/g, '').replace(/^\+(?=62)/, '').replace(/^8/, '08'); return /^(08|628)\d+$/.test(d) && d.length >= 10 && d.length <= 14 ? d : ''; };
function cekAlamat() {
  const f = co.f, ke = k => $(`.ig[data-k="${k}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const kosong = Object.keys(WAJIB).filter(k => { const x = !String(f[k] || '').trim(); salah(k, x ? WAJIB[k] : ''); return x; });
  if (kosong.length) { ke(kosong[0]); ui.toast(`ADA ${kosong.length} KOLOM YANG BELUM DIISI`); return false; }
  const wa = waValid(f.wa); if (!wa) { salah('wa', 'Tulis nomor WhatsApp yang aktif, contoh 081234567890.'); ke('wa'); ui.toast('CEK LAGI NOMOR WHATSAPP!'); return false; }
  f.wa = wa; $('#i_wa').value = wa;
  if (!co.areaId || !co.ongkir) { $('#ongkirTxt').scrollIntoView({ block: 'center' }); ui.toast($('#ongkirTxt.gagal') ? 'ONGKIR GAGAL DIMUAT, TAP COBA LAGI!' : 'TUNGGU ONGKIR MUNCUL DULU!'); return false; }
  return true;
}
const jmlKaos = () => isiPesan().reduce((n, l) => n + (l.p?.acc ? 0 : l.qty), 0);
function openVoucher() {
  mdl(`<h3>Kode Voucher</h3><p>Masukkan kode voucher atau promo yang kamu miliki untuk mendapatkan diskon.</p><div class="vr"><input id="vIn" placeholder="Ketik kode di sini..." autocomplete="off"><button class="hitam" data-act="voucher">PAKAI</button></div><div class="vm" id="vMsg"></div><div class="mdl-b"><button data-act="mtutup">KEMBALI</button></div>`);
}
async function applyVoucher() {
  const k = $('#vIn').value.trim().toUpperCase(), M = $('#vMsg'), msg = (t, ok) => { if (M.isConnected) { M.textContent = t; M.className = 'vm' + (ok ? ' ok' : ''); } };
  if (!k) return msg('Masukkan kode promo terlebih dahulu!');
  msg('Mengecek voucher...', true);
  try { const v = await S.fb.getVoucherByKode(k, jmlKaos()); if (!M.isConnected) return;
    if (!v) return msg('Kode voucher tidak ditemukan / salah!');
    if (Number(v.kuota) <= 0) return msg('Yahh.. Kuota voucher ini sudah habis :(');
    if (jmlKaos() < (Number(v.minQty) || 0)) return msg(`Voucher ini berlaku untuk minimal ${v.minQty} pcs.`);
    co.voucher = v; ringkas(true); ui.toast('Voucher Berhasil Dipakai!');
  } catch (e) { msg(e?.pesan || 'Terjadi masalah saat mengecek voucher.'); }
}
function validate() {                                              // pemeriksaan terakhir sebelum pesanan disimpan
  const f = co.f;
  if (Object.keys(WAJIB).some(k => !String(f[k] || '').trim()) || !waValid(f.wa)) return 'Data pengiriman belum lengkap. Tekan Ubah untuk melengkapi.';
  if (!co.areaId || !co.ongkir || co.berat !== berat()) return 'Ongkir belum dihitung. Tekan Ubah lalu tunggu ongkir muncul.';
  const L = isiPesan(); if (!L.length) return 'Tidak ada barang untuk dipesan.';
  if (L.some(l => l.err)) return co.item ? 'Barang ini baru saja habis. Pilih varian lain.' : 'Ada barang di keranjang yang tidak tersedia.';
  return '';
}

/* ---------- Pembayaran (Midtrans Snap, sama dengan toko utama) ---------- */
// Alur: alamat -> ringkasan (voucher, LUNAS / DP) -> konfirmasi -> order disimpan (status pending) -> popup Midtrans (QRIS, e-wallet, VA bank, dll).
// Status LUNAS / DP diubah OLEH SERVER (webhook Midtrans); game hanya membuat order 'pending', tidak pernah menulis status bayar.
let payS = null;                                    // pengaturan minimal DP (settings/payment), dibaca ulang setiap ringkasan dibuka
const pay = { mode: 'lunas', dp: 0 };
const resetPay = () => { pay.mode = 'lunas'; pay.dp = 0; };
const dpOwn = i => !!(i && (i.dpMode === 'percent' || i.dpMode === 'nominal') && Number(i.dpValue) > 0);
const dpBoleh = () => !isiPesan().some(l => l.p && l.p.dpAllowed === 'no');             // satu item "tanpa DP" => seluruh tas wajib lunas
// Minimal DP: rumus sama dengan minDPType() di script.js toko utama dan hitungMinDPItems() di payment-worker/worker.js (ubah bersamaan).
function minDP(total, L = isiPesan()) {
  const hm = S.fb.hitungMinDP, arr = L.flatMap(l => Array.from({ length: l.qty }, () => ({ harga: l.unit, dpMode: l.p.dpMode, dpValue: l.p.dpValue })));
  const own = arr.filter(dpOwn), def = arr.filter(i => !dpOwn(i));
  if (!own.length) return hm(total, payS);
  let min = own.reduce((a, i) => a + hm(i.harga, { dpMode: i.dpMode, dpValue: i.dpValue }), 0);
  if (def.length) min += hm(def.reduce((a, i) => a + i.harga, 0), payS);
  return min;
}
const dpBisa = total => !!(payS && S.fb.hitungMinDP && dpBoleh() && minDP(total) < total);
const infoBayar = total => (pay.mode === 'dp' ? { mode: 'dp', nominal: Math.round(pay.dp) } : { mode: 'lunas', nominal: total });
function validasiPay() {
  const total = calc().total;
  if (!(total > 0)) return 'Total pesanan tidak valid.';
  if (pay.mode === 'dp') {
    if (!dpBisa(total)) return 'Pesanan ini tidak bisa DP. Pilih lunas.';
    const min = minDP(total);
    if (!pay.dp) return 'Tulis nominal DP dulu.';
    if (pay.dp < min) return `DP minimal ${rp(min)}.`;
    if (pay.dp >= total) return 'DP harus kurang dari total.';
  }
  return '';
}
const muatBayar = async (baru) => { if (payS && !baru) return; try { if (S.fb.getPaymentSettings && S.fb.hitungMinDP) payS = await S.fb.getPaymentSettings(); } catch (e) { console.warn('pengaturan bayar', e); } };
let payTok = 0;
/* Langkah 3: ringkasan "Cek pesananmu". Voucher, alamat, dan pilihan LUNAS / DP di satu halaman, sama dengan web. */
async function ringkas(tetap) {
  const y = tetap ? P.body.scrollTop : 0, f = co.f, L = isiPesan(), c = calc(), v = co.voucher, satu = co.item && L[0];
  const brs = (a, b, k = '') => `<div class="br ${k}"><span>${a}</span><b>${b}</b></div>`;
  show('Cek pesananmu', `<div class="hal"><h2>Cek pesananmu</h2><div class="kb">
    ${satu ? `<div class="s1"><img src="${esc(satu.p.thumb)}" alt=""><div><h3>${esc(satu.p.name)}</h3><span>${esc(varian(satu))}</span></div></div>${brs('Harga', rp(satu.unit))}`
    : satuan(L).map(l => `<div class="sn"><div><b>${esc(l.p?.name)}</b><span>${esc(varian(l))}</span></div><b>${rp(l.unit)}</b></div>`).join('')}
    ${brs('Ongkos Kirim (J&amp;T)', rp(c.ongkir))}${v ? brs('Diskon Voucher', '- ' + rp(c.d), 'merah') : ''}
    <div class="tt"><span>TOTAL</span><b>${rp(c.total)}</b></div>
    <div class="vb">${v ? `<div class="va"><div><b>${esc(v.kode)}</b><small>${esc(voucherDesc())}</small></div><button data-act="vlepas" aria-label="Lepas voucher">✕</button></div>` : '<button data-act="vbuka">Gunakan voucher promo</button>'}</div>
    <div class="cp"><span>Dikirim ke</span><button class="lk" data-act="ubah">Ubah</button></div>
    <p class="ka"><strong>${esc(f.nama)}</strong><br>${esc(f.wa)}<br>${esc(alamatTeks())}</p></div>
    <div class="kb" id="payBox"><div class="cp"><span>Pembayaran</span></div><p class="cat-web">Memuat pilihan pembayaran...</p></div>
    <p class="legal">Setelah menekan tombol di bawah, kamu akan diarahkan<br>ke halaman pembayaran aman Midtrans.</p><div class="err-t" id="pErr"></div>
    <button class="hitam penuh" id="bSubmit" data-act="konfirm" disabled>LANJUT BAYAR</button></div>`, () => alamat(), { web: 't-ringkas', step: 3 });
  view = 'pay'; P.body.scrollTop = y;
  const tok = ++payTok; if (!tetap) { T('bayar_buka', 'F'); payS = null; }
  await muatBayar(!tetap); if (tok === payTok && view === 'pay') { renderPay(); $('#bSubmit').disabled = co.busy; P.body.scrollTop = y; }
}
function renderPay() {
  const total = calc().total, bisaDP = dpBisa(total), min = bisaDP ? minDP(total) : 0, box = $('#payBox'); if (!box) return;
  if (!bisaDP) resetPay();
  const cat = '<p class="pay-note">Metode pembayaran (QRIS, e-wallet, virtual account bank, dll) dipilih di langkah berikutnya.</p>';
  box.innerHTML = !bisaDP ? `<div class="cp"><span>Pembayaran</span></div><div class="br"><span>Bayar penuh (lunas)</span><b>${rp(total)}</b></div>${cat}`
    : `<div class="cp"><span>Pilihan pembayaran</span></div><div class="pay-opts">
      <button class="pay-opt ${pay.mode === 'lunas' ? 'on' : ''}" data-act="pmode" data-v="lunas"><b>LUNAS</b><small>${rp(total)}</small></button>
      <button class="pay-opt ${pay.mode === 'dp' ? 'on' : ''}" data-act="pmode" data-v="dp"><b>DP</b><small>Min. ${rp(min)}</small></button></div>
    ${pay.mode === 'dp' ? `<div class="ig" data-k="dp"><label for="payDp">Nominal DP</label><input id="payDp" type="text" inputmode="numeric" autocomplete="off" placeholder="Tulis nominal DP, mis. ${min.toLocaleString('id-ID')}" value="${pay.dp ? pay.dp.toLocaleString('id-ID') : ''}"><div class="pay-hint" id="payHint"></div></div>` : ''}${cat}`;
  if (pay.mode === 'dp') updateDpHint();
}
function konfirmasi() {
  if (co.busy) return;
  const e = validate() || validasiPay(); $('#pErr').textContent = e; if (e) return ui.toast(e);
  mdl(`<h3>Konfirmasi Pesanan</h3><p>Apakah data diri, rincian pesanan, dan pilihan pembayaran sudah benar? Setelah ini kamu akan masuk ke halaman pembayaran.</p><div class="mdl-b"><button data-act="mtutup">BATAL</button><button class="hitam" data-act="submit">YA, LANJUT</button></div>`, 'tengah');
}
const alamatTeks = () => { const f = co.f; return `${f.alamat.trim()}, ${f.kel}, Kec. ${f.kec}, ${f.kota}, ${f.prov} ${f.zip || ''}`.trim(); };
function updateDpHint() {
  const el = $('#payHint'); if (!el) return;
  const total = calc().total, min = minDP(total); let t, err = false;
  if (!pay.dp) t = `DP minimal ${rp(min)}. Sisanya dilunasi nanti di menu Cek Pesanan.`;
  else if (pay.dp < min) { t = `Kurang dari DP minimal ${rp(min)}.`; err = true; }
  else if (pay.dp >= total) { t = 'DP harus kurang dari total. Mau bayar penuh? Pilih LUNAS.'; err = true; }
  else t = `Bayar sekarang ${rp(pay.dp)} · sisa ${rp(total - pay.dp)} dilunasi di menu Cek Pesanan.`;
  el.textContent = t; el.className = 'pay-hint' + (err ? ' err' : '');
}
function onDpInput(el) { const n = Number(String(el.value).replace(/\D/g, '')) || 0; pay.dp = n; el.value = n ? n.toLocaleString('id-ID') : ''; $('#pErr').textContent = ''; updateDpHint(); }

async function submit() {
  if (co.busy) return; tutupMdl();                        // cegah klik ganda -> order ganda
  const pe = $('#pErr'), err = validate() || validasiPay(); if (err) { pe.textContent = err; return; }
  co.busy = true; const btn = $('#bSubmit'); btn.disabled = true; btn.textContent = 'MENYIMPAN…'; pe.textContent = '';
  tampilLoadingBayar('Menyimpan pesanan…');
  const lepas = msg => { sembunyiLoadingBayar(); co.busy = false; btn.disabled = false; btn.textContent = 'LANJUT BAYAR'; pe.textContent = msg; };
  let rec;
  try {
    const f = co.f, L = isiPesan(), c = calc(), by = infoBayar(c.total);
    const flat = L.flatMap(l => Array.from({ length: l.qty }, () => ({ nama: l.p.name, warna: l.color, size: l.size, harga: l.unit, tambahan: addonText(l.p, l.addons), ...(l.p.acc ? { jenis: 'aksesoris' } : {}) })));   // format sama: 1 entri per pcs
    const pre = L.filter(l => l.p.badge === 'pre');
    const orderData = {
      nama: f.nama.trim(), wa: f.wa.trim(), email: (f.email || '').trim(), customerUid: S.user?.uid || null,
      alamat: alamatTeks(),
      produk: flat, produkText: flat.map(i => i.jenis === 'aksesoris' ? i.nama : `${i.nama} (${i.warna}|${i.size}${i.tambahan ? ' + ' + i.tambahan : ''})`).join(', '),
      hargaKaos: c.sub, ongkir: c.ongkir, voucherKode: co.voucher?.kode || '', voucherDeskripsi: voucherDesc(), totalAkhir: c.total,
      tipeBayar: 'Midtrans', dp: '', buktiURL: '', payMode: by.mode, payAmount: by.nominal,      // sama dengan order dari toko utama; nominal & harga dicek ulang oleh API pembayaran
      dpEligible: dpBoleh(),
      kodePrefix: (pre.find(l => l.p.kodePrefix) || L.find(l => l.p.kodePrefix) || { p: {} }).p.kodePrefix || '',
      isPO: pre.length > 0, poIds: [...new Set(pre.map(l => l.p.id))], poNames: [...new Set(pre.map(l => l.p.name))],
      sumber: 'game'                                      // penanda tambahan; tidak dipakai logika toko utama
    };
    // Potong stok varian (atomik) sebelum order disimpan, sama seperti toko utama
    const dilacak = L.filter(l => stokTracked(l.p));
    if (dilacak.length && S.fb.kurangiStok) {
      try { orderData.stokItems = await S.fb.kurangiStok(dilacak.flatMap(l => Array.from({ length: l.qty }, () => ({ pid: l.p.id, warna: l.color, size: l.size })))); }
      catch (e) {
        if (e && e.code === 'STOK_HABIS') { const h = e.habis[0], nm = h.warna === AKS && h.size === AKS ? 'Aksesoris ini' : `${h.warna} ${h.size}`;
          return lepas(h.sisa > 0 ? `Stok ${nm} tinggal ${h.sisa}. Kurangi isi keranjang dulu.` : `${nm} baru saja habis. ${co.item ? 'Pilih varian lain.' : 'Hapus dari keranjang dulu.'}`); }
        throw e;
      }
    }
    const id = await S.fb.saveOrder(orderData);           // fungsi asli toko utama: ID FVCK-XXXXXX, lacak, indeks
    if (!id) throw new Error('saveOrder null');
    if (co.voucher) { try { await S.fb.updateVoucherKuota(co.voucher.id, co.voucher.kuota - 1); } catch {} }
    // email pembeli lewat server (Resend); Apps Script mencatat, dan baru mengirim ke pembeli kalau server gagal
    payApi('/invoice', { kode: orderData.kodePelunasan }).then(r => r.ok).catch(() => false).then(ok => fetch(GAS_ORDER_BACKUP, { method: 'POST', mode: 'no-cors', cache: 'no-cache', keepalive: true, headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(ok ? { ...orderData, email: '', emailPembeli: orderData.email } : orderData) })).catch(() => {});
    rec = { kode: orderData.kodePelunasan, via: 'midtrans', mode: by.mode, payAmount: by.nominal, status: 'pending', total: c.total, sub: c.sub, ongkir: c.ongkir, d: c.d, items: flat, nama: orderData.nama, at: new Date().toISOString() };
  } catch (e) { console.error(e); return lepas('Gagal menyimpan pesanan. Periksa koneksi lalu coba lagi (pesananmu belum terkirim).'); }
  T('pesan'); putRec(rec); if (!co.item) { S.cart = []; saveCart(); } co = coBaru(); resetPay();
  ui.beep('ding'); openReceipt(rec, { auto: true });      // struk jadi "papan status" di belakang popup Midtrans
  bayar(rec, 'F');
}
const voucherDesc = () => { const v = co.voucher; return !v ? '' : v.tipe === 'nominal' ? `Diskon Belanja Rp${Number(v.nilai).toLocaleString('id-ID')}` : v.tipe === 'persen' ? `Diskon Belanja ${v.nilai}%` : 'Gratis Ongkos Kirim'; };

/* ---------- Struk & status pembayaran ---------- */
const readRec = () => { try { return JSON.parse(localStorage.getItem(LAST_KEY) || 'null'); } catch { return null; } };
const putRec = r => { try { localStorage.setItem(LAST_KEY, JSON.stringify(r)); } catch {} };
const updRec = r => { const c = readRec(); if (c && c.kode === r.kode) putRec(r); };      // jangan menimpa struk pesanan yang lebih baru
let curRec = null;
const ST = { pending: 'MENUNGGU PEMBAYARAN', dp: 'DP DITERIMA', lunas: 'LUNAS', ditolak: 'DIBATALKAN' };
function setMsg(type, text) { const m = $('#rMsg'); if (!m) return; m.hidden = !text; m.className = 'pm ' + (type || ''); m.textContent = text || ''; }
function paintReceipt(r) {
  if (!r || view !== 'receipt' || !curRec || curRec.kode !== r.kode) return;
  const st = statusNorm(r.status), mid = r.via === 'midtrans';
  const dpNom = Number(r.dpNominal) || Number(r.payAmount) || 0, sisa = Number(r.sisa) > 0 ? Number(r.sisa) : Math.max(0, r.total - dpNom);
  let rows = '', note;
  if (st === 'pending' && mid && r.mode === 'dp') rows = `<div class="row"><span>Bayar sekarang (DP)</span><span>${rp(r.payAmount)}</span></div><div class="row"><span>Sisa dilunasi nanti</span><span>${rp(r.total - r.payAmount)}</span></div>`;
  if (st === 'dp') rows = `<div class="row"><span>DP dibayar</span><span>${rp(dpNom)}</span></div><div class="row"><span>Sisa pelunasan</span><span>${rp(sisa)}</span></div>`;
  if (st === 'pending') note = mid ? 'Selesaikan pembayaran sebelum batas waktu, kalau tidak pesanan <b>dibatalkan otomatis</b> dan stok dikembalikan. Sudah bayar lewat aplikasi bank / e-wallet? Tekan <b>CEK STATUS</b>.'
    : 'Admin akan mengecek bukti bayarmu. Lacak pesanan dengan ID di atas lewat aplikasi <b>Lacak</b> di HP atau menu <b>Cek Pesanan</b> di toko utama.';
  else if (st === 'dp') note = `DP sudah diterima. Lunasi sisa <b>${rp(sisa)}</b> lewat aplikasi <b>Pelunasan</b> di HP (📱) atau menu Pelunasan di toko utama, pakai ID pesanan di atas.`;
  else if (st === 'lunas') note = 'Pembayaran lunas, terima kasih! Pantau pesananmu dengan ID di atas lewat aplikasi <b>Lacak</b> di HP (📱) atau menu <b>Cek Pesanan</b> di toko utama.';
  else note = 'Pembayaran tidak selesai atau sudah kedaluwarsa, jadi pesanan dibatalkan dan stok dikembalikan. Silakan pesan ulang.';
  const el = id => $('#' + id);
  el('rInfo').innerHTML = rows; el('rNote').innerHTML = note;
  const s = el('rStat'); s.textContent = !mid && st === 'pending' ? 'MENUNGGU VERIFIKASI ADMIN' : ST[st] || st.toUpperCase(); s.className = 'st-' + st;
  el('rPay').hidden = el('rChk').hidden = !(mid && st === 'pending');
}
async function refreshRec(r) {                           // status terbaru dari dokumen lacak (publik, bisa dibaca tanpa login)
  if (!S.fb || !S.fb.cariLacak || !r || !r.kode) return;
  try {
    const d = ((await S.fb.cariLacak({ kode: r.kode })) || [])[0];
    if (d) { r.status = d.pay || 'pending'; if (d.sisa != null) r.sisa = Number(d.sisa) || 0; if (d.dpNominal != null) r.dpNominal = Number(d.dpNominal) || 0; updRec(r); }
  } catch (e) { console.warn('refresh struk', e); }
  paintReceipt(r);
}
function statusMsg(r, cek) {
  const st = statusNorm(r.status);
  return st === 'lunas' ? ['ok', 'PEMBAYARAN BERHASIL!']
    : st === 'dp' ? ['ok', 'DP BERHASIL DIBAYAR!']
    : st === 'ditolak' ? ['err', 'PESANAN DIBATALKAN.']
    : ['wait', cek ? 'Belum ada pembayaran masuk. Kalau sudah bayar, tunggu sebentar lalu tekan CEK STATUS lagi.' : 'MENUNGGU PEMBAYARAN.'];
}
function bayar(r, tahap = 'F') {
  if (!r || isPaying()) return;
  setMsg('', '');
  mulaiBayar(r.kode, tahap, { onDone: res => hasilBayar(r, res) });
}
async function hasilBayar(r, res) {
  if (res.status) r.status = res.status;
  if (res.type === 'success' || res.type === 'pending') {
    if (statusNorm(r.status) === 'pending') await refreshRec(r);      // sync gagal / webhook belum masuk: baca dokumen lacak
    const [t, m] = statusMsg(r); setMsg(t, m);
    if (t === 'ok') { ui.beep('ding'); ui.toast(statusNorm(r.status) === 'lunas' ? '✓ Pembayaran berhasil' : '✓ DP berhasil dibayar'); } else ui.toast('Menunggu pembayaran…');
  } else if (res.type === 'close') setMsg('wait', waitText('F'));
  else setMsg('err', res.message || 'Gagal memulai pembayaran.');
  updRec(r); paintReceipt(r);
}
async function cekStatus() {
  const r = curRec; if (!r || isPaying()) return;
  setMsg('wait', 'Memeriksa status pembayaran…');
  try { const s = await payApi('/sync', { kode: r.kode, tahap: 'F' }); if (s && s.status) r.status = statusNorm(s.status); } catch (e) { console.warn('sync', e); }
  await refreshRec(r);
  const [t, m] = statusMsg(r, true); setMsg(t, m); if (t === 'ok') T('bayar_ok', 'F', { once: true });
}
export function openReceipt(r = readRec(), opt = {}) {
  if (!r) { ui.toast('Belum ada struk.'); return; }
  curRec = r;
  show('Struk pesanan', `<div class="hal"><h2>Pesananmu</h2><div class="receipt"><h3>GLORIAM</h3><div style="text-align:center;font-size:11px">MAKE STAND WITH PRIDE</div><div class="id" id="rid">${esc(r.kode)}</div>
    <div style="text-align:center;font-size:11px">ID PESANAN — simpan untuk Pantau Pesanan</div><hr>
    ${r.items.map(i => `<div class="row"><span>${esc(i.nama)}${i.jenis === 'aksesoris' ? '' : ` (${esc(i.warna)}|${esc(i.size)}${i.tambahan ? esc(' + ' + i.tambahan) : ''})`}</span><span>${esc(String(i.harga).startsWith('Rp') ? i.harga : rp(digits(i.harga)))}</span></div>`).join('')}<hr>
    <div class="row"><span>Subtotal</span><span>${rp(r.sub)}</span></div><div class="row"><span>Ongkir</span><span>${rp(r.ongkir)}</span></div>${r.d ? `<div class="row"><span>Voucher</span><span>− ${rp(r.d)}</span></div>` : ''}
    <div class="row tot"><span>TOTAL PESANAN</span><span>${rp(r.total)}</span></div><div id="rInfo"></div>
    <div class="row"><span>STATUS</span><b id="rStat"></b></div></div>
    <div class="pm" id="rMsg" hidden></div>
    <div class="note" id="rNote" style="margin-top:14px"></div>
    <div class="rbtns"><button data-act="copy" data-v="${esc(r.kode)}">SALIN ID PESANAN</button><button id="rChk" data-act="cek" hidden>CEK STATUS</button><a class="btn full" href="${MAIN_ORIGIN}/">BUKA TOKO UTAMA (CEK PESANAN)</a></div>
    <div class="foot"><button class="accent" id="rPay" data-act="rpay" hidden>LANJUT BAYAR</button><button data-act="close">KEMBALI KE TOKO</button></div></div>`, null, { web: 't-ringkas' });
  view = 'receipt'; paintReceipt(r);
  if (!opt.auto) refreshRec(r);                           // buka ulang struk lama: ambil status terbaru
}
export const hasReceipt = () => { try { return !!localStorage.getItem(LAST_KEY); } catch { return false; } };

/* ---------- Event delegation ---------- */
P.sheet.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]'); if (!t) return; const a = t.dataset.act, v = t.dataset.v, i = Number(t.dataset.i);
  if (t.disabled) return;
  if (a === 'cat') openCatalog(v);
  else if (a === 'prod') openProduct(v);
  else if (a === 'color') { sel.color = v; T('warna', v); openProduct(sel.pid, prodBack); }
  else if (a === 'addon') { const ad = byId(sel.pid)?.addons[Number(v)]; if (ad) { const k = sel.addons.indexOf(ad.nama); if (k >= 0) sel.addons.splice(k, 1); else sel.addons.push(ad.nama); openProduct(sel.pid, prodBack); } }
  else if (a === 'guide') openSizeGuide();
  else if (a === 'tab') tabUkuran(v);
  else if (a === 'coba') cobaBadan();
  else if (a === 'size') { sel.size = v; T('ukuran', v); openProduct(sel.pid, prodBack); }
  else if (a === 'add') masukTas();
  else if (a === 'beli') beliSekarang();
  else if (a === 'mtutup') tutupMdl();
  else if (a === 'cart') openCart();
  else if (a === 'cdel') { const it = S.cart[i]; if (it) { if (it.qty > 1) it.qty--; else S.cart.splice(i, 1); saveCart(); openCart(); } }
  else if (a === 'checkout') openCheckout();
  else if (a === 'ulangOngkir') hitungOngkir();
  else if (a === 'toRingkas') { if (cekAlamat()) ringkas(); }
  else if (a === 'ubah') alamat();
  else if (a === 'vbuka') openVoucher();
  else if (a === 'voucher') applyVoucher();
  else if (a === 'vlepas') { co.voucher = null; ringkas(true); }
  else if (a === 'konfirm') konfirmasi();
  else if (a === 'pmode') { pay.mode = v === 'dp' ? 'dp' : 'lunas'; renderPay(); }
  else if (a === 'submit') submit();
  else if (a === 'rpay') bayar(curRec, 'F');
  else if (a === 'cek') cekStatus();
  else if (a === 'copy') { try { await navigator.clipboard.writeText(v); ui.toast('Tersalin: ' + v); } catch { ui.toast('Tahan & salin manual: ' + v); } }
  else if (a === 'close') closePanel();
});
P.sheet.addEventListener('input', e => { const k = e.target.dataset.f; if (k) { co.f[k] = e.target.value; if (e.target.value.trim()) salah(k, ''); } else if (e.target.id === 'payDp') onDpInput(e.target); });
export const openProductFrom = openProduct;
// logout akun toko (sama dengan web utama: keluar dari akun toko + akun jurnal)
export async function logout() {
  try { if (S.fb && S.fb.customerSignOut) await S.fb.customerSignOut(); else if (S.fb && S.fb.auth) await S.fb.auth.signOut(); } catch (e) { console.warn('logout gagal', e); return false; }
  S.user = null; return true;
}

export const showRaw = show;
export function getBannerText() { return new Promise(res => { try { S.fb.listenBannerText(d => res(d)); setTimeout(() => res(null), 4000); } catch { res(null); } }); }
