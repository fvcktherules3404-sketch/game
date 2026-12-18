// city-chat.js / chat.js - chat bersama Game Store + City (Worker Cloudflare "fvck-chat"). Berkas ini SAMA PERSIS di repo game (chat.js) dan city (city-chat.js).
// createChat({ el, src:'game'|'city', getName?, badge?, api? }) -> { open(on), setName(n) }
//  el    : wadah di panel musik & chat     badge : tombol yang diberi titik jumlah pesan belum dibaca
//  Nama disimpan di localStorage 'ftr.chat.name'. Tanpa koneksi WebSocket -> cadangan HTTP /hist tiap 20 dtk saat panel terbuka.
export const CHAT_API = (typeof window !== 'undefined' && window.FTTR_CHAT_API) || 'https://fvck-chat.bolasepak.workers.dev';
const CSS = `.ch{margin-top:10px;border-top:1.5px solid rgba(14,17,22,.16);padding-top:8px;font-family:Inter,system-ui,sans-serif;color:#111}
.ch-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}.ch-head b{font-size:14px}.ch-on{font-size:11px;color:#3b3a37}.ch-on i{display:inline-block;width:7px;height:7px;border-radius:50%;background:#9aa;margin-right:5px;vertical-align:1px}.ch-on.ok i{background:#2f8f3a}
.ch-list{height:min(210px,32vh);overflow:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y;display:flex;flex-direction:column;gap:6px;padding:2px 2px 4px;overscroll-behavior:contain}
.ch-m{font-size:13px;line-height:1.35;word-wrap:break-word;overflow-wrap:anywhere}.ch-m b{font-weight:700}.ch-m small{font-size:10px;color:#7a766f;margin-left:4px}
.ch-m .ch-s{display:inline-block;font-size:9px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;border:1.5px solid #111;border-radius:999px;padding:0 6px;margin-right:5px;vertical-align:1px;background:#fff}
.ch-m .ch-s.city{background:#c3effd}.ch-m .ch-s.game{background:#ffca1f}.ch-m.me b{text-decoration:underline;text-underline-offset:3px}
.ch-empty{font-size:12px;color:#7a766f;text-align:center;margin:auto}
.ch-form{display:flex;gap:6px;margin-top:6px;align-items:center}
.ch-form input{flex:1;min-width:0;height:40px;border:1.5px solid #111;border-radius:999px;padding:0 14px;font:500 14px Inter,system-ui,sans-serif;background:#fff;color:#111;outline:none}
.ch .ch-send{min-height:40px!important;height:40px;padding:0 14px!important;font-size:13px!important;background:#111!important;color:#fffdf3!important}
.ch .ch-who{min-height:28px!important;height:28px;padding:0 10px!important;font-size:11px!important;border-radius:999px}
.ch-note{font-size:11px;color:#b3261e;min-height:14px;margin-top:4px}
.ch-dot{position:absolute;top:-6px;right:-6px;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;border-radius:999px;background:#e5252a;color:#fff;border:1.5px solid #111;font:700 10px/15px Inter,system-ui,sans-serif;text-align:center;pointer-events:none}`;
const esc = s => String(s == null ? '' : s);
const hhmm = t => { const d = new Date(t); return String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0'); };
const okName = v => { const s = String(v || '').normalize('NFKC').replace(/[^\p{L}\p{N} ._\-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 24); return s.length >= 2 ? s : ''; };

export function createChat(o) {
  const api = (o.api || CHAT_API).replace(/\/$/, ''), src = o.src === 'city' ? 'city' : 'game';
  if (!document.getElementById('ch-css')) { const st = document.createElement('style'); st.id = 'ch-css'; st.textContent = CSS; document.head.appendChild(st); }
  const root = document.createElement('div'); root.className = 'ch';
  root.innerHTML = `<div class="ch-head"><b>chat</b><span class="ch-on"><i></i><span>menyambung…</span></span></div>
    <div class="ch-list" aria-live="polite"><div class="ch-empty">Belum ada pesan. Sapa pemain lain di game &amp; city.</div></div>
    <div class="ch-form"><button type="button" class="ch-who" aria-label="Ganti nama"></button></div>
    <form class="ch-form"><input class="ch-in" maxlength="200" placeholder="tulis pesan…" autocomplete="off" enterkeyhint="send"><button class="ch-send" type="submit">kirim</button></form>
    <div class="ch-note"></div>`;
  o.el.appendChild(root);
  const list = root.querySelector('.ch-list'), on = root.querySelector('.ch-on'), inp = root.querySelector('.ch-in'), who = root.querySelector('.ch-who'), note = root.querySelector('.ch-note');
  let name = ''; try { name = okName(localStorage.getItem('ftr.chat.name')); } catch (e) { }
  if (!name && o.getName) name = okName(o.getName());
  const showWho = () => { who.textContent = name ? 'nama: ' + name + ' ✎' : 'atur nama dulu ✎'; };
  const setName = n => { name = okName(n); try { localStorage.setItem('ftr.chat.name', name); } catch (e) { } showWho(); return !!name; };
  showWho();
  who.onclick = () => { const n = prompt('Nama di chat (2-24 huruf/angka):', name || ''); if (n != null && !setName(n)) say('Nama minimal 2 huruf/angka.'); };
  let open = false, unread = 0, dot = null, ws = null, retry = 2000, fails = 0, okOnce = false, seen = new Set(), mine = new Set(), pollT = 0, sentAt = 0;
  const say = t => { note.textContent = t || ''; if (t) setTimeout(() => { if (note.textContent === t) note.textContent = ''; }, 4000); };
  const setBadge = () => { if (!o.badge) return; if (!dot) { dot = document.createElement('b'); dot.className = 'ch-dot'; o.badge.style.position = o.badge.style.position || 'relative'; o.badge.appendChild(dot); } dot.hidden = !unread || open; dot.textContent = unread > 9 ? '9+' : String(unread); };
  const status = (ok, txt) => { on.classList.toggle('ok', ok); on.lastElementChild.textContent = txt; };
  function add(m, fromHist) {
    if (!m || !m.id || seen.has(m.id)) return; seen.add(m.id);
    const e = list.querySelector('.ch-empty'); if (e) e.remove();
    const row = document.createElement('div'); row.className = 'ch-m' + (mine.has(m.x + '|' + m.n) ? ' me' : ''); row.dataset.id = m.id;
    const s = document.createElement('span'); s.className = 'ch-s ' + (m.s === 'city' ? 'city' : 'game'); s.textContent = m.s === 'city' ? 'city' : 'game';
    const b = document.createElement('b'); b.textContent = esc(m.n); const t = document.createElement('small'); t.textContent = hhmm(m.at);
    row.append(s, b, document.createTextNode(': ' + esc(m.x)), t);
    const atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 40; list.appendChild(row);
    while (list.children.length > 120) list.firstChild.remove();
    if (atEnd || fromHist || row.classList.contains('me')) list.scrollTop = list.scrollHeight;
    if (!fromHist && !open && !row.classList.contains('me')) { unread++; setBadge(); }
  }
  function connect() {
    if (typeof WebSocket === 'undefined') return poll();
    try { ws = new WebSocket(api.replace(/^http/, 'ws') + '/ws?src=' + src); } catch (e) { ws = null; return later(); }
    status(false, 'menyambung…');
    ws.onopen = () => { retry = 2000; fails = 0; okOnce = true; };
    ws.onmessage = ev => { if (ev.data === 'pong') return; let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'hist') { (m.list || []).forEach(x => add(x, true)); status(true, (m.online || 1) + ' online'); }
      else if (m.t === 'msg') add(m, false);
      else if (m.t === 'on') status(true, Math.max(1, m.online) + ' online');
      else if (m.t === 'err') say(m.e);
      else if (m.t === 'del') { const r = list.querySelector('[data-id="' + m.id + '"]'); if (r) r.remove(); }
      else if (m.t === 'clear') { list.textContent = ''; seen.clear(); } };
    ws.onclose = () => { ws = null; fails++; status(false, okOnce || fails < 3 ? 'terputus, menyambung ulang…' : 'chat segera hadir'); later(); };
    ws.onerror = () => { try { ws && ws.close(); } catch (e) { } };
  }
  function later() { setTimeout(connect, retry); retry = Math.min(30000, retry * 1.7); }
  async function poll() { if (!open) return; try { const r = await fetch(api + '/hist', { cache: 'no-store' }); const j = await r.json(); (j.list || []).forEach(x => add(x, true)); status(true, (j.online || 0) + ' online'); } catch (e) { status(false, 'chat segera hadir'); } }
  setInterval(() => { if (ws && ws.readyState === 1) { try { ws.send('ping'); } catch (e) { } } else if (open && !ws) poll(); }, 25000);
  root.querySelector('form').onsubmit = e => {
    e.preventDefault(); const x = inp.value.replace(/\s+/g, ' ').trim(); if (!x) return;
    if (!name) { const n = prompt('Nama di chat (2-24 huruf/angka):', ''); if (n == null || !setName(n)) { say('Isi nama dulu.'); return; } }
    if (!ws || ws.readyState !== 1) { say('Chat belum tersambung. Coba lagi sebentar.'); return; }
    if (Date.now() - sentAt < 1500) { say('Pelan-pelan, tunggu sebentar.'); return; }
    sentAt = Date.now(); mine.add(x.slice(0, 200) + '|' + name); ws.send(JSON.stringify({ t: 'msg', n: name, x })); inp.value = ''; try { window.ftrEvent && window.ftrEvent('chat', src); } catch (er) { }
  };
  inp.addEventListener('keydown', e => e.stopPropagation()); inp.addEventListener('keyup', e => e.stopPropagation());   // ketik pesan tidak menggerakkan karakter (WASD/E)
  connect();
  return { open(v) { open = !!v; if (open) { unread = 0; list.scrollTop = list.scrollHeight; if (!ws) poll(); } setBadge(); }, setName };
}
