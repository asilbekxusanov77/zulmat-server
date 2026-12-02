// SADO va ZULMAT xona serveri: 6 kishigacha, matn va ovoz (binary) xabarlarini uzatadi, o'yin fayllarini beradi.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';

const PORT = process.env.PORT || 8799, MAX = 6, rooms = new Map(), AB = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PAGES = { '/': ['sado.html', '../dist/sado.html'], '/sado': ['sado.html', '../dist/sado.html'], '/sado.html': ['sado.html', '../dist/sado.html'], '/zulmat': ['zulmat.html'], '/zulmat.html': ['zulmat.html'] };
const http = createServer(async (q, s) => {
  const p = q.url.split('?')[0];
  if (p === '/health') { s.end('ok'); return; }
  if (p === '/favicon.ico') { s.writeHead(204); s.end(); return; }
  for (const f of PAGES[p] || []) try { const b = await readFile(new URL(f, import.meta.url)); s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }); s.end(b); return; } catch { /* keyingisi */ }
  s.writeHead(404); s.end();
});
const wss = new WebSocketServer({ server: http, maxPayload: 32 * 1024, perMessageDeflate: false });
const tx = (w, o) => { if (w.readyState === 1 && w.bufferedAmount < 512 * 1024) w.send(typeof o === 'string' || Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
const all = (r, o, ex) => { const s = Buffer.isBuffer(o) ? o : JSON.stringify(o); for (const w of r.m.values()) if (w !== ex) tx(w, s); };
const name = s => String(s || '').replace(/[\u0000-\u001f<>&"]/g, '').trim().slice(0, 14) || "O'yinchi";
const code = () => { let c; do c = Array.from({ length: 5 }, () => AB[(Math.random() * AB.length) | 0]).join(''); while (rooms.has(c)); return c; };
const newHost = (r, not) => { const id = [...r.m.keys()].find(k => k !== not); if (id && id !== r.host) { r.host = id; all(r, { t: 'host', id }); } };

wss.on('connection', w => {
  w.alive = true; w.on('pong', () => { w.alive = true; }); w.on('error', () => {});
  let room = null, id = 0, n = 0, t0 = Date.now();
  w.on('message', (raw, bin) => {
    const now = Date.now(); if (now - t0 > 1000) { t0 = now; n = 0; } if (++n > 200) return;
    if (bin) { if (room && raw.length < 2048) all(room, Buffer.concat([Buffer.from([id & 255]), raw]), w); return; } // ovoz
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!room) {
      const g = m.game === 'sado' ? 'S' : 'Z';
      if (m.t === 'create') { if (rooms.size > 500) return tx(w, { t: 'err', m: "Server to'la" }); room = { code: code(), g, m: new Map(), next: 1, host: 1 }; rooms.set(room.code, room); }
      else if (m.t === 'join') { const r = rooms.get(String(m.code || '').toUpperCase().trim()); if (!r || r.g !== g) return tx(w, { t: 'err', m: 'Bunday xona topilmadi' }); if (r.m.size >= MAX) return tx(w, { t: 'err', m: "Xona to'la (6 kishi)" }); room = r; }
      else return;
      id = room.next++; w.nm = name(m.name); room.m.set(id, w);
      tx(w, { t: 'room', id, code: room.code, host: room.host, players: [...room.m].map(([k, v]) => ({ id: k, name: v.nm })) }); all(room, { t: 'join', id, name: w.nm }, w); return;
    }
    if (m.t === 'm') { const o = { t: 'm', f: id, d: m.d }; if (m.to) { const q = room.m.get(m.to); if (q) tx(q, o); } else all(room, o, w); }
    else if (m.t === 'yield' && room.host === id) newHost(room, id);
  });
  w.on('close', () => { if (!room) return; room.m.delete(id); if (!room.m.size) { rooms.delete(room.code); return; } all(room, { t: 'leave', id }); if (room.host === id) newHost(room, id); });
});
setInterval(() => { for (const w of wss.clients) { if (!w.alive) { w.terminate(); continue; } w.alive = false; w.ping(); } }, 20000);
http.listen(PORT, () => console.log('SADO server:', PORT));
