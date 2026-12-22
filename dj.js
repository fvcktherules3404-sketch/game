// dj.js — DJ SET area VIP. Antrean lagu bersama di Worker fvck-city (/dj). Hanya pembeli (pesanan dp/lunas) yang bisa menambah lagu.
// Tiap lagu diputar SEKALI. Selama ada lagu DJ, musik di area VIP = lagu itu (posisi sama untuk semua orang); antrean kosong = ikut musik biasa.
export const DJ_API = 'https://fvck-city.bolasepak.workers.dev';
export const VIP_MSG = 'Area interaksi khusus pembeli. Login menggunakan email yang dipakai saat membeli.';
export const VIP_VISIT = 'Anda hanya bisa mengunjungi. Silakan keluar dari area VIP jika mau grafiti.';

export function createDJ({ api = DJ_API, music, profile, show, closePanel, esc, toast, trk = () => { }, openProfile }) {
  let st = null, skew = 0, inVip = false, near = false, timer = 0, busy = false, open = false, msg = '', msgErr = false;
  const subs = new Set();
  const post = (path, body, tok) => fetch(api + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: JSON.stringify(body) })
    .then(async r => { let j = {}; try { j = await r.json(); } catch { } if (!r.ok) throw new Error(j.error || 'Gagal (' + r.status + ')'); return j; });
  function set(j, t0, t1) {
    if (!j || typeof j !== 'object' || !('q' in j)) return;
    if (t0 && j.now) skew = j.now - (t0 + t1) / 2;
    st = j; apply(); subs.forEach(f => { try { f(st); } catch (e) { } }); if (open) render();
  }
  async function poll() { try { const t0 = Date.now(), r = await fetch(api + '/dj', { cache: 'no-store' }), j = await r.json(); set(j, t0, Date.now()); } catch (e) { } }
  function apply() { if (!music || !music.setOverride) return; const c = inVip && st && st.cur; try { music.setOverride(c ? { id: c.id, v: c.v, at: c.at, title: c.title, skew } : null); } catch (e) { console.warn('dj', e); } }   // dipanggil dari loop gambar: gangguan pemutar tidak boleh menghentikan game
  function loop() { clearTimeout(timer); if (!inVip && !open && !near) return; timer = setTimeout(() => { (document.hidden ? Promise.resolve() : poll()).finally(loop); }, inVip || open ? 5000 : 10000); }   /* near = layar DJ terlihat dari luar VIP: cukup tahu lagunya */
  if (music && music.on) music.on({
    dur: (o, d) => { if (st && st.cur && st.cur.id === o.id && !st.cur.dur) { st.cur.dur = d; post('/dj/dur', { id: o.id, dur: Math.round(d) }).then(j => set(j)).catch(() => { }); } },
    ended: () => setTimeout(poll, 1500),
    err: o => post('/dj/skip', { id: o.id }).then(j => set(j)).catch(() => { }),
  });

  /* ---------- panel ---------- */
  const isBuyer = async force => { try { return !!(profile && profile.user && await profile.isBuyer(force)); } catch { return false; } };
  const qItem = (x, i) => `<li style="display:flex;gap:10px;align-items:baseline;padding:8px 0;border-bottom:1px solid rgba(127,127,127,.2)"><b style="min-width:22px">${i}</b><span style="flex:1">${esc(x.title)}<br><small style="opacity:.65">oleh ${esc(x.by)}</small></span></li>`;
  async function render() {
    const box = document.getElementById('djBox'); if (!box) { open = false; return; }
    const cur = st && st.cur, q = (st && st.q) || [], u = profile && profile.user, buyer = await isBuyer(false);
    if (!document.getElementById('djBox')) { open = false; return; }
    box.innerHTML = `<div style="background:#0d0d0f;color:#f3efe6;border-radius:16px;padding:14px 16px;margin-bottom:12px;border:1px solid #d4b062">
        <div style="font:600 13px Georgia,serif;letter-spacing:.2em;color:#d4b062">SEDANG DIPUTAR DI VIP</div>
        ${cur ? `<div style="font:800 18px system-ui,sans-serif;margin:6px 0 2px">${esc(cur.title)}</div><div style="opacity:.7;font-size:13px">oleh ${esc(cur.by)} · diputar sekali</div>`
              : `<div style="font:700 16px system-ui,sans-serif;margin:6px 0 2px">Belum ada lagu DJ</div><div style="opacity:.7;font-size:13px">Area VIP mengikuti musik utama.</div>`}
      </div>
      <div style="font-weight:800;margin:4px 0">ANTREAN (${q.length})</div>
      ${q.length ? `<ol style="list-style:none;margin:0 0 12px;padding:0">${q.map((x, i) => qItem(x, i + 1)).join('')}</ol>` : '<p style="opacity:.7;margin:0 0 12px">Antrean kosong.</p>'}
      ${buyer ? `<label for="djUrl" style="font-weight:800;display:block;margin-bottom:6px">TAMBAH LAGU (link YouTube)</label>
          <input id="djUrl" inputmode="url" autocomplete="off" placeholder="https://youtu.be/…" maxlength="200">
          <button class="btn" id="djAdd" ${busy ? 'disabled' : ''}>${busy ? 'MENAMBAHKAN…' : 'TAMBAH KE ANTREAN'}</button>
          <p style="opacity:.7;font-size:13px;margin:8px 0 0">Tiap lagu diputar sekali untuk semua orang di area VIP. Maksimal 3 lagu per pembeli di antrean.</p>`
        : `<div style="border:1.5px solid #d4b062;border-radius:14px;padding:12px 14px;background:rgba(212,176,98,.1)">
          <b>🔒 ${esc(VIP_MSG)}</b><p style="margin:6px 0 0">${esc(VIP_VISIT)}</p></div>
          ${u ? '' : '<button class="btn" id="djLogin" style="margin-top:10px">LOGIN / PROFIL</button>'}`}
      ${msg ? `<p role="status" style="margin:10px 0 0;font-weight:700;color:${msgErr ? '#c9302c' : 'inherit'}">${esc(msg)}</p>` : ''}`;
    const add = document.getElementById('djAdd'), inp = document.getElementById('djUrl'), lg = document.getElementById('djLogin');
    if (add) add.onclick = () => addSong(inp.value);
    if (inp) inp.onkeydown = e => { if (e.key === 'Enter') addSong(inp.value); e.stopPropagation(); };
    if (lg) lg.onclick = () => { open = false; openProfile && openProfile(); };
  }
  async function addSong(url) {
    if (busy) return; url = String(url || '').trim(); if (!url) { msg = 'Tempel link YouTube dulu.'; msgErr = true; return render(); }
    busy = true; msg = ''; render();
    try { const tok = await profile.token(); if (!tok) throw new Error('Login dulu di PROFIL.');
      const u = profile.user || {}, j = await post('/dj/add', { url, name: u.displayName || 'Pembeli' }, tok);
      trk('dj', 'tambah lagu'); msg = 'Lagu masuk antrean!'; msgErr = false; if (j.state) set(j.state); else poll();
    } catch (e) { msg = e.message || 'Gagal menambah lagu.'; msgErr = true; }
    busy = false; render();
  }
  const api_ = {
    get state() { return st; }, get skew() { return skew; },
    onState(f) { subs.add(f); if (st) f(st); return () => subs.delete(f); },
    setVip(b) { b = !!b; if (b === inVip) return; inVip = b; if (b) { trk('vip', 'masuk'); poll(); } apply(); loop(); },
    setNear(b) { b = !!b; if (b === near) return; near = b; if (b && !inVip) poll(); loop(); },
    open() { open = true; msg = ''; show('DJ SET · VIP', '<div id="djBox"><p>Memuat antrean…</p></div>'); render(); poll(); loop(); if (profile && profile.user) isBuyer(true).then(() => open && render()); },
    notice(kind) {                                     // pesan untuk non-pembeli yang mencoba melukis / memutar lagu di area VIP
      const u = profile && profile.user;
      show('AREA VIP', `<div style="border:1.5px solid #d4b062;border-radius:14px;padding:14px 16px;background:rgba(212,176,98,.1)"><b>🔒 ${esc(VIP_MSG)}</b><p style="margin:8px 0 0">${esc(VIP_VISIT)}</p></div>
        <div class="foot">${u ? '' : '<button class="btn" id="vipLogin">LOGIN / PROFIL</button>'}<button class="btn" id="vipOk">OKE</button></div>`);
      const l = document.getElementById('vipLogin'), k = document.getElementById('vipOk');
      if (l) l.onclick = () => openProfile && openProfile(); if (k) k.onclick = () => closePanel && closePanel();
      trk('vip', 'pesan khusus pembeli' + (kind ? ' · ' + kind : ''));
    },
    poll,
  };
  return api_;
}
