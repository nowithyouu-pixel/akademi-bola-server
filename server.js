// Akademi Bola — SATU server publik (cara Doritra):
// halaman game https + WebSocket wss domain yang sama + konektor TikTok
// dalam satu proses Node. Link source LIVE Studio = https://<domain>/ saja.
// Komentar/gift/follow -> broadcast ke game lewat /ws (same-origin).
//
// Env:
//   PORT              diisi platform (Railway/Render/Koyeb). Lokal: 21214
//   TIKTOK_USERNAME   default bikelifewithyou
//   MODE=sim          mode simulasi (event contoh, tanpa TikTok)
//   ADMIN_TOKEN       kalau diisi, POST /simulate wajib header x-admin-token.
//                     Tanpa token, /simulate hanya jalan di MODE=sim.
//   EULER_API_KEY     opsional, hanya lewat env. Jangan tulis key di file/chat.
//
// Fail-closed (tutor Doritra): konektor TikTok hanya nyala saat ada klien
// game terhubung (Link source kebuka) dan mati sendiri 60 detik setelah
// klien terakhir putus. Hemat kuota gratis + tidak nyambung diam-diam.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const SIM = process.argv.includes('--sim') || process.env.MODE === 'sim';
const PORT = Number(process.env.PORT || 21214);
const USERNAME = (process.env.TIKTOK_USERNAME || 'bikelifewithyou').replace(/^@/, '');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';

const clients = new Set(); // {send, alive}
const seen = new Map();
const state = { tiktok: 'mati', roomId: null, lastEventAt: null, startedAt: Date.now() };

function clean(s, max = 120) {
  return String(s ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}
function broadcast(ev) {
  const key = `${ev.type}|${ev.username}|${ev.text || ev.giftName}|${ev.ts}`;
  if (seen.has(key)) return;
  seen.set(key, Date.now());
  if (seen.size > 500) seen.delete(seen.keys().next().value);
  state.lastEventAt = Date.now();
  const msg = JSON.stringify(ev);
  console.log('[event]', msg);
  for (const c of clients) { try { c.send(msg); } catch { clients.delete(c); } }
}
function emitComment(username, text) {
  const t = clean(text, 160);
  if (!username || t.length < 3) return;
  broadcast({ type: 'comment', username: clean(username, 40), text: t, ts: Date.now() });
}
function emitGift(username, giftName, coins, count = 1) {
  if (!username) return;
  broadcast({ type: 'gift', username: clean(username, 40), giftName: clean(giftName || 'Gift', 60),
    coins: Math.max(0, Number(coins) || 0), count: Math.max(1, Number(count) || 1), ts: Date.now() });
}
const followSeen = new Map();
function emitFollow(username) {
  if (!username) return;
  const u = clean(username, 40);
  const now = Date.now();
  if (now - (followSeen.get(u) || 0) < 60000) return;
  followSeen.set(u, now);
  if (followSeen.size > 500) followSeen.delete(followSeen.keys().next().value);
  // Follow hanya sambutan nama: tidak masuk antrean, tidak mengubah
  // verdict, tidak meminta gift. Gift tidak membeli lolos.
  broadcast({ type: 'follow', username: u, ts: now });
}

// --- WebSocket minimal RFC6455 (kirim teks, terima ping/close) ---
function wsAccept(key) {
  return crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
}
function wsFrame(opcode, payload) {
  const p = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  let h;
  if (p.length < 126) { h = Buffer.from([0x80 | opcode, p.length]); }
  else if (p.length < 65536) { h = Buffer.alloc(4); h[0] = 0x80 | opcode; h[1] = 126; h.writeUInt16BE(p.length, 2); }
  else { h = Buffer.alloc(10); h[0] = 0x80 | opcode; h[1] = 127; h.writeBigUInt64BE(BigInt(p.length), 2); }
  return Buffer.concat([h, p]);
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png', '.mp3': 'audio/mpeg', '.css': 'text/css; charset=utf-8' };

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ ok: true, mode: SIM ? 'simulasi' : 'live', username: USERNAME,
      clients: clients.size, tiktok: state.tiktok, roomId: state.roomId,
      lastEventAt: state.lastEventAt, uptimeSec: Math.floor((Date.now() - state.startedAt) / 1000) }));
  }
  if (urlPath === '/simulate' && req.method === 'POST') {
    const allowed = SIM || (ADMIN_TOKEN && req.headers['x-admin-token'] === ADMIN_TOKEN);
    if (!allowed) { res.writeHead(403, { 'Content-Type': 'application/json' }); return res.end('{"ok":false}'); }
    let body = '';
    req.on('data', c => { body += c; if (body.length > 10000) req.destroy(); });
    req.on('end', () => {
      try {
        const d = JSON.parse(body || '{}');
        if (d.type === 'gift') emitGift(d.username || 'penonton', d.giftName || 'Rose', d.coins ?? 1, d.count ?? 1);
        else if (d.type === 'follow') emitFollow(d.username || 'penonton_baru');
        else emitComment(d.username || 'penonton', d.text || 'aku mau masuk MU karena setia');
        res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}');
      } catch { res.writeHead(400); res.end('{"ok":false}'); }
    });
    return;
  }
  // Game di root (Link source = https://domain/) + /game + /assets/*
  const assetMatch = urlPath.match(/^\/(?:game\/)?assets\/([A-Za-z0-9._-]+)$/);
  if (urlPath === '/' || urlPath === '/game' || urlPath === '/game/' || assetMatch) {
    const file = assetMatch ? path.join(PUBLIC, 'assets', assetMatch[1]) : path.join(PUBLIC, 'index.html');
    try {
      let body = fs.readFileSync(file);
      const headers = { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': assetMatch ? 'public, max-age=31536000, immutable' : 'no-cache' };
      if (/\.(html|js|css)$/.test(file) && /gzip/.test(req.headers['accept-encoding'] || '')) {
        body = zlib.gzipSync(body, { level: 9 });
        headers['Content-Encoding'] = 'gzip';
      }
      res.writeHead(200, headers);
      return res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('File tidak ketemu: ' + urlPath);
    }
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Tidak ada: ' + urlPath);
});

server.on('upgrade', (req, socket) => {
  const urlPath = (req.url || '/').split('?')[0];
  const key = req.headers['sec-websocket-key'];
  if (!key || (urlPath !== '/ws' && urlPath !== '/')) return socket.destroy();
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${wsAccept(key)}\r\n\r\n`);
  const client = { alive: true, send: msg => socket.write(wsFrame(0x1, msg)) };
  clients.add(client);
  client.send(JSON.stringify({ type: 'status', mode: SIM ? 'simulasi' : 'live', username: USERNAME, ts: Date.now() }));
  onClientChange();
  socket.on('data', buf => {
    client.alive = true;
    const op = buf[0] & 0x0f;
    if (op === 0x8) socket.end();                       // close
    else if (op === 0x9) socket.write(wsFrame(0xA, buf.subarray(2, 2 + (buf[1] & 0x7f)))); // ping->pong (kasar, cukup)
    // pesan teks (heartbeat ping dari game) diabaikan selain tanda hidup
  });
  const drop = () => { if (clients.delete(client)) onClientChange(); };
  socket.on('close', drop);
  socket.on('error', drop);
});

// Heartbeat server: putuskan klien mati diam-diam (tutor: WS mati tanpa
// heartbeat membunuh live).
setInterval(() => {
  for (const c of clients) {
    if (!c.alive) { clients.delete(c); onClientChange(); continue; }
    c.alive = false;
    try { c.send(JSON.stringify({ type: 'ping', ts: Date.now() })); } catch { clients.delete(c); }
  }
}, 30000);

// --- Konektor TikTok: nyala hanya saat ada klien game (fail-closed) ---
let conn = null, connecting = false, stopTimer = null, retryTimer = null, wantLive = false;

function onClientChange() {
  if (SIM) return;
  if (clients.size > 0) {
    clearTimeout(stopTimer); stopTimer = null;
    wantLive = true;
    startTikTok();
  } else if (wantLive && !stopTimer) {
    stopTimer = setTimeout(stopTikTok, 60000);
  }
}
async function startTikTok() {
  if (conn || connecting) return;
  connecting = true;
  let lib;
  try { lib = await import('tiktok-live-connector'); }
  catch {
    connecting = false;
    state.tiktok = 'library-belum-terpasang';
    console.error('Library belum terpasang. Jalankan dulu: npm install');
    return;
  }
  const { TikTokLiveConnection, WebcastEvent } = lib;
  const opts = { enableExtendedGiftInfo: true };
  if (process.env.EULER_API_KEY) opts.apiKey = process.env.EULER_API_KEY;
  conn = new TikTokLiveConnection(USERNAME, opts);
  conn.on(WebcastEvent.CHAT, d => emitComment(d?.user?.uniqueId || d?.uniqueId, d?.comment));
  if (WebcastEvent.FOLLOW) conn.on(WebcastEvent.FOLLOW, d => emitFollow(d?.user?.uniqueId || d?.uniqueId));
  conn.on(WebcastEvent.GIFT, d => {
    if (d?.giftType === 1 && !d?.repeatEnd) return; // streak: hitung saat selesai saja
    const count = d?.repeatCount || 1;
    const per = d?.giftDetails?.diamondCount ?? d?.extendedGiftInfo?.diamond_count ?? d?.diamondCount ?? 0;
    emitGift(d?.user?.uniqueId || d?.uniqueId, d?.giftDetails?.giftName || d?.giftName || `Gift ${d?.giftId ?? ''}`,
      per * count, count);
  });
  conn.on(WebcastEvent.DISCONNECTED, () => {
    state.tiktok = 'terputus'; state.roomId = null;
    console.log('Terputus dari live.');
    scheduleRetry();
  });
  connecting = false;
  connectTikTok();
}
function connectTikTok() {
  if (!conn || !wantLive) return;
  state.tiktok = 'menyambung';
  conn.connect()
    .then(s => { state.tiktok = 'nyambung'; state.roomId = s.roomId;
      console.log(`Nyambung ke live @${USERNAME}, roomId ${s.roomId}`); })
    .catch(e => { state.tiktok = 'belum-live';
      console.error('Belum bisa nyambung (sudah live belum?):', e?.message || e);
      scheduleRetry(); });
}
function scheduleRetry() {
  if (!wantLive || retryTimer) return;
  retryTimer = setTimeout(() => { retryTimer = null; connectTikTok(); }, 15000);
}
function stopTikTok() {
  wantLive = false; stopTimer = null;
  clearTimeout(retryTimer); retryTimer = null;
  state.tiktok = 'mati'; state.roomId = null;
  if (conn) { try { conn.disconnect(); } catch {} conn = null; }
  console.log('Konektor TikTok dimatikan (tidak ada klien game).');
}

function startSim() {
  const contoh = [
    () => emitComment('budi_setia', 'aku mau masuk MU karena dari kecil fans MU'),
    () => emitComment('rina', 'pilih aku, tendanganku keras kayak roket'),
    () => emitGift('sari', 'Rose', 1),
    () => emitComment('dimas', 'aku mau masuk MU biar bisa selebrasi di Old Trafford'),
    () => emitGift('agus_sultan', 'Donut', 30),
    () => emitFollow('follower_baru_' + Math.floor(Math.random() * 900 + 100)),
  ];
  let i = 0;
  setTimeout(() => contoh[i++ % contoh.length](), 800);
  setInterval(() => contoh[i++ % contoh.length](), 6000);
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Akademi Bola server jalan port ${PORT} mode=${SIM ? 'SIMULASI' : 'LIVE @' + USERNAME}`);
  console.log('Link source LIVE Studio: https://<domain-deploy>/  (game + wss domain sama, /ws)');
  if (SIM) startSim();
});
