# Akademi Bola — satu server publik (cara Doritra)

Game + konektor TikTok dalam SATU proses Node, satu domain:
`https://<domain>/` = game, `wss://<domain>/ws` = komentar/gift/follow.
Tidak ada lagi Netlify statis + konektor lokal PC (https tidak bisa
nyambung ke ws://127.0.0.1 — itu sebab hitam/"something error").

Username live: **bikelifewithyou** (env `TIKTOK_USERNAME`).
Konektor hanya nyala saat ada klien game terhubung (Link source kebuka),
mati sendiri 60 detik setelah klien terakhir putus (fail-closed + hemat
kuota gratis). Gift tidak membeli lolos; follow hanya sambutan nama.

## Opsi deploy gratis tanpa kartu (dicek 2026-12-28)

| Platform | Gratis tanpa kartu | Batas yang kerasa | Tidur |
|---|---|---|---|
| **Railway** (rekomendasi 1) | Free $0, kredit $5/bulan, tanpa kartu | 1 project, maks 1 vCPU/0,5 GB per service; kredit habis = berhenti sampai bulan depan; akun trial belum terverifikasi = outbound dibatasi, jadi login/verifikasi pakai GitHub | Tidur 5–10 menit tanpa trafik keluar; bangun saat request masuk |
| **Render** (rekomendasi 2) | Free web service, tanpa kartu untuk mulai | 0,1 CPU/512 MB, 750 jam/bulan, bandwidth 5 GB/bulan (tanpa kartu: lewat batas = disuspend, bukan ditagih) | Spin-down 15 menit tanpa trafik masuk (pesan WebSocket game dihitung, heartbeat game 20 detik menjaga tetap bangun selama live); bangun ±1 menit |
| **Koyeb** (cadangan) | 1 instance free, tanpa kartu | 0,1 vCPU/512 MB, region free hanya Frankfurt/Washington DC (jauh, latensi lebih besar) | Scale-to-zero ±1 jam idle |
| Fly.io | **Jangan** | Tanpa kartu hanya kredit $1/7 hari dan Machine dihentikan tiap 5 menit jalan; $5/bulan wajib kartu | — |

Semua butuh repo Git (GitHub) untuk deploy. Belum ada akun/repo yang
dibuatkan — itu langkah pemilik, tidak ada pembayaran di jalur ini.
Kalau platform tiba-tiba minta kartu: **berhenti**, jangan masukkan.

## Persiapan sekali: repo GitHub

1. github.com → New repository → nama `akademi-bola-server`, Private boleh.
2. Upload semua isi folder ini (server.js, package.json, public/, dst)
   lewat tombol "uploading an existing file". Jangan upload node_modules.
3. Commit.

## Deploy Railway (rekomendasi)

1. railway.com → Login with GitHub (sekalian verifikasi akun, penting
   supaya outbound ke TikTok tidak dibatasi trial).
2. New Project → Deploy from GitHub repo → pilih `akademi-bola-server`.
3. Service → Variables → tambah `TIKTOK_USERNAME` = `bikelifewithyou`.
   (Opsional `ADMIN_TOKEN` = kata sandi acak buatan sendiri kalau mau
   bisa tes event lewat POST /simulate; tanpa token endpoint itu mati.)
4. Settings → Networking → Generate Domain. Port biar otomatis (PORT
   dari Railway sudah dibaca server).
5. Tunggu deploy hijau → buka `https://<domain>.up.railway.app/health`
   → harus `{"ok":true,...,"username":"bikelifewithyou"}`.
6. Buka `https://<domain>.up.railway.app/` → game tampil.

## Deploy Render (alternatif)

1. render.com → sign up (GitHub) → New → Web Service → connect repo.
2. Runtime Node, Build Command `npm install`, Start Command `npm start`,
   Instance Type **Free**. (Atau New → Blueprint, render.yaml sudah ada.)
3. Environment: `TIKTOK_USERNAME` = `bikelifewithyou`.
4. Create Web Service → tunggu Live → cek `/health` lalu `/` seperti di atas.
   Domain bentuknya `https://akademi-bola-xxxx.onrender.com`.

## Deploy Koyeb (cadangan)

1. app.koyeb.com → sign up GitHub → Create App → GitHub → pilih repo.
2. Builder Buildpack (atau Dockerfile, sudah disediakan), Instance **Free**,
   region Frankfurt atau Washington DC.
3. Environment: `TIKTOK_USERNAME=bikelifewithyou` dan `PORT=8000`;
   Exposed port 8000 HTTP.
4. Deploy → cek `/health` lalu `/`.

## Ritual sebelum live (wajib, ini obat muat-lama)

1. ±2 menit sebelum live: buka domain game di browser (bangunkan server
   gratis yang tidur; Render bisa ±1 menit). Pastikan game tampil dan
   `/health` menunjukkan `clients` naik saat game kebuka.
2. LIVE Studio: hapus sumber Tautan lama → Tambah sumber → **Tautan** →
   tempel `https://<domain>/` persis (URL segar tiap habis deploy ulang,
   tambah `?v=2`, `?v=3`… biar cache lama tidak kepakai).
3. **Sebelum pasin kotak:** Lebar **1080**, Tinggi **1920**, simpan.
   Suara ON, Always keep active, FPS 30. Baru pasang kotak penuh layar.
4. Game tampil di Link source = konektor TikTok mulai nyoba nyambung
   (retry tiap 15 detik). Baru klik Go Live.
5. Cek `/health`: `tiktok:"nyambung"` + `roomId` terisi = komentar/gift/
   follow asli masuk. Tes terawasi 15–30 menit: komentar masuk antrean,
   follow tampil nama, suara keluar, tidak burem, tidak freeze.
6. Selesai live: tutup Link source / end live; konektor mati sendiri
   60 detik setelah klien putus. Verifikasi di `/health` (`tiktok:"mati"`).

## Yang masih CEK (belum terbukti sampai deploy + live nyata)

- Konektor TikTok dari IP datacenter (Railway/Render/Koyeb) diterima
  TikTok atau tidak. Di PC user sudah terbukti nyambung; dari server
  publik belum. Kalau ditolak: opsi Euler API key lewat env
  `EULER_API_KEY` (jangan tempel key di chat/file) — keputusan pemilik.
- Cold start platform gratis saat Link source pertama dimuat.
- Suara autoplay di browser LIVE Studio (no-click): game tidak boleh
  menunggu klik; kalau audio ditolak, antrean tetap jalan.

## Tes lokal

```
npm install
npm test          # mode simulasi: root, /health, WS /ws, event masuk
npm run sim       # buka http://127.0.0.1:21214/
npm start         # mode live @bikelifewithyou (konektor nyala saat game kebuka)
```
