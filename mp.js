// mp.js - multiplayer: karakter pemain lain + goresan grafiti live.
import { drawStroke, xRange } from './spray.js?v=66';
const URL_WS = 'wss://multiplayer.bolasepak.workers.dev/ws';

export function createMP(o) {
  let ws = null, live = true, retry = 2000, lastPos = 0, lastSend = '', lastStroke = 0, busyAt = 0;
  const peers = new Map(), remote = new Map(), sent = new Map();   // remote: "id:seed" -> {id, w, st}
  const send = m => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); };
  const surf = id => { const e = o.getExt(); return e && e.surfs && e.surfs.find(s => s.id === id); };

  function repaint(id) {
    const sf = surf(id); if (!sf || !sf.wall) return;
    const list = [...remote.values()].filter(r => r.w === id);
    sf.wall.live = list.length ? g => list.forEach(r => { try { drawStroke(g, r.st, 0); } catch (e) { } }) : null;
    sf.wall.liveRange = list.length ? xRange(list.map(r => r.st)) || [0, 0] : null; sf.wall.touch();
  }
  function drop(key) { const r = remote.get(key); if (r) { remote.delete(key); repaint(r.w); } }
  function leave(id) {
    const p = peers.get(id); if (p) { if (p.h && p.h.g.parent) p.h.g.parent.remove(p.h.g); peers.delete(id); }
    for (const [k, r] of remote) if (r.id === id) drop(k);
  }

  function peer(id) {
    let p = peers.get(id); if (p) return p;
    if (peers.size >= 12) return null;                         // batasi karakter demi HP kentang
    p = { h: o.makeBlock(), x: 0, z: 0, ry: 0, tx: 0, tz: 0, try_: 0, zone: 0, moving: false, walk: 0, seen: 0, fresh: true };
    peers.set(id, p);
    o.loadModel().then(h => { if (peers.get(id) !== p) return; if (p.h.g.parent) p.h.g.parent.remove(p.h.g); p.h = h; }).catch(() => { });
    return p;
  }

  function onMsg(e) {
    let m; try { m = JSON.parse(e.data); } catch (x) { return; }
    if (m.t === 'halo' || m.t === 'live') { live = m.t === 'halo' ? m.live : m.on; lastSend = ''; if (!live) for (const k of [...remote.keys()]) drop(k); }
    else if (m.t === 'keluar') leave(m.id);
    else if (m.t === 'p') {
      if (![m.x, m.z, m.r].every(Number.isFinite)) return;
      const p = peer(m.id); if (!p) return;
      p.tx = m.x; p.tz = m.z; p.try_ = m.r; p.zone = m.a ? 1 : 0; p.moving = !!m.m; p.seen = performance.now();
      if (p.fresh) { p.x = m.x; p.z = m.z; p.ry = m.r; p.fresh = false; }
    } else if (m.t === 's') {
      const key = m.id + ':' + m.k;
      if (m.del) { setTimeout(() => drop(key), m.keep ? 12000 : 0); return; }   // keep: baru disimpan, tunggu dinding memuatnya
      let r = remote.get(key);
      if (!r) { if (!m.st || !surf(m.w) || remote.size >= 200) return; r = { id: m.id, w: m.w, st: { ...m.st, pts: [] } }; remote.set(key, r); }
      if (Array.isArray(m.pts) && r.st.pts.length < 6000) { r.st.pts.push(...m.pts); repaint(r.w); }
    }
  }

  function connect() {
    if (document.hidden) return;
    ws = new WebSocket(URL_WS);
    ws.onopen = () => { retry = 2000; lastSend = ''; };
    ws.onmessage = onMsg;
    ws.onclose = () => { ws = null; for (const id of [...peers.keys()]) leave(id); for (const k of [...remote.keys()]) drop(k); sent.clear(); setTimeout(() => { if (!ws) connect(); }, retry); retry = Math.min(60000, retry * 2); };
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { if (ws) ws.close(); } else if (!ws) connect(); });
  connect();

  function sendStrokes() {
    const e = o.getExt(), sp = e && e.spray && e.spray(), now = performance.now();
    if (sp && sp.ctl.busy) busyAt = now;
    const list = sp && live ? sp.ctl.strokes.filter(s => s.tool !== 'hapus') : [], alive = new Set(list.map(s => s.seed));
    for (const s of list) {
      let q = sent.get(s.seed); if (!q) { q = { n: 0 }; sent.set(s.seed, q); }
      if (q.n >= s.pts.length) continue;
      const pts = s.pts.slice(q.n, q.n + 150).map(p => p.map((v, i) => i < 2 ? Math.round(v) : +(+v).toFixed(2)));
      q.n += pts.length;
      send({ t: 's', k: s.seed, w: sp.sf.id, st: { tool: s.tool, noz: s.noz, v: s.v, color: s.color, a: s.a, size: s.size, seed: s.seed }, pts });
      break;                                                   // satu pesan per putaran agar hemat jatah
    }
    for (const k of [...sent.keys()]) if (!alive.has(k)) { sent.delete(k); send({ t: 's', k, del: 1, keep: now - busyAt < 3000 ? 1 : 0 }); }
  }

  return {
    tick(dt) {
      const now = performance.now(), s = o.getState();
      if (s.started && now - lastPos > 200) {                 // maks 5x/dtk; diam = cukup tiap 4 dtk
        const m = { t: 'p', x: +s.x.toFixed(2), z: +s.z.toFixed(2), r: +s.ry.toFixed(2), a: s.zone, m: s.moving ? 1 : 0 }, str = JSON.stringify(m);
        if (str !== lastSend || now - lastPos > 4000) { send(m); lastSend = str; lastPos = now; }
      }
      if (now - lastStroke > 150) { lastStroke = now; sendStrokes(); }
      const k = Math.min(1, dt * 10);
      for (const [id, p] of peers) {
        if (now - p.seen > 12000) { leave(id); continue; }
        p.x += (p.tx - p.x) * k; p.z += (p.tz - p.z) * k;
        p.ry += Math.atan2(Math.sin(p.try_ - p.ry), Math.cos(p.try_ - p.ry)) * k;
        if (p.moving) p.walk += dt * 9;
        const sc = o.getScene(p.zone); if (sc && p.h.g.parent !== sc) sc.add(p.h.g);
        p.h.g.visible = !!sc; o.anim(p.h, p.walk, p.moving);
        p.h.g.position.x = p.x; p.h.g.position.z = p.z;
        { const f = p.zone && o.floorY ? o.floorY(p.x, p.z) : 0; p.fy = (p.fy || 0) + (f - (p.fy || 0)) * k; p.h.g.position.y = p.h.glb ? p.fy : p.h.g.position.y + p.fy; }   /* panggung DJ */ p.h.g.rotation.y = p.ry;
      }
    }
  };
}
