// Tes lokal paket satu-server: root game, /health, WS /ws same-origin,
// event comment/gift/follow lewat /simulate (mode sim), /simulate ditolak
// tanpa token di mode live tidak diuji di sini (butuh proses kedua).
import { spawn } from 'node:child_process';

const PORT = 21299;
const srv = spawn(process.execPath, ['server.js', '--sim'], {
  env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'],
});
srv.stdout.on('data', d => process.stdout.write('[srv] ' + d));
srv.stderr.on('data', d => process.stderr.write('[srv] ' + d));
const wait = ms => new Promise(r => setTimeout(r, ms));
await wait(700);

const got = [];
const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
ws.onmessage = e => got.push(JSON.parse(e.data));
await wait(2500); // event contoh pertama masuk
await fetch(`http://127.0.0.1:${PORT}/simulate`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ type: 'gift', username: 'tes_sultan', giftName: 'Galaxy', coins: 1000 }) });
await fetch(`http://127.0.0.1:${PORT}/simulate`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ type: 'follow', username: 'tes_follower' }) });
await wait(500);

const health = await (await fetch(`http://127.0.0.1:${PORT}/health`)).json();
const rootRes = await fetch(`http://127.0.0.1:${PORT}/`);
const rootHtml = await rootRes.text();
const assetRes = await fetch(`http://127.0.0.1:${PORT}/assets/game.js?v=3`);
srv.kill(); ws.close();

const comment = got.find(e => e.type === 'comment');
const gift = got.find(e => e.type === 'gift' && e.username === 'tes_sultan');
const follow = got.find(e => e.type === 'follow' && e.username === 'tes_follower');
console.log('health:', JSON.stringify(health));
console.log('komentar:', JSON.stringify(comment));
console.log('gift:', JSON.stringify(gift));
console.log('follow:', JSON.stringify(follow));
console.log('root /:', rootRes.status, rootHtml.length, 'byte, ws same-origin:', rootHtml.includes("location.host + '/ws'"),
  ', tidak ada 127.0.0.1:', !rootHtml.includes('127.0.0.1'));
if (!health.ok || health.username !== 'bikelifewithyou' || health.clients < 1 || !comment || !gift
  || gift.coins !== 1000 || !follow || rootRes.status !== 200 || assetRes.status !== 200
  || !rootHtml.includes("location.host + '/ws'") || rootHtml.includes('127.0.0.1')) {
  console.error('TES GAGAL'); process.exit(1);
}
console.log('TES SATU-SERVER LULUS');
