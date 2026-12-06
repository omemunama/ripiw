# ripiw.id

Kartu ulasan NFC/QR untuk Google Maps. Seluruh server di Cloudflare (Workers + D1 + R2).

## Konsep: kartu dicetak lebih dulu, diaktifkan belakangan
1. **Admin** membuat batch kartu: tiap kartu punya **kode acak** (URL `ripiw.id/k7x9q2`) dan **PIN** pasangannya. QR dan NFC dicetak dengan URL itu. PIN hanya tampil sekali (CSV).
2. **Scan pertama** → halaman aktivasi. Merchant menempel **tautan Google Maps** tempatnya + PIN. Place ID diambil otomatis dari tautan (tautan pendek `maps.app.goo.gl` diikuti server dengan allowlist host; Place ID diturunkan dari ID fitur Maps bila perlu). URL yang sama lalu menjadi halaman ulasan.
3. **Merchant tanpa akun**: masuk dasbor dengan **kode + PIN** (Beranda, Masukan, Analitik, ganti tempat, logo, QR). Ganti tempat butuh PIN; riwayat tempat dan datanya disimpan.
4. **Admin** (login Google, email di `ADMIN_EMAILS`): daftar semua kartu + statistik, buat batch, tandai lunas (6/12 bulan), buat PIN baru, reset aktivasi, nonaktifkan, analitik global.

PIN disimpan sebagai HMAC(`PIN_PEPPER`, kode+PIN); 5 kali salah mengunci kartu 30 menit. Pembayaran Pro manual (admin menandai lunas).

## Permintaan fitur

Merchant: Pengaturan → Ajukan fitur (`#/requests`) untuk menulis kebutuhan dan membaca balasan. Admin: Pengaturan → Kotak masuk permintaan (`#/admin/requests`) untuk membalas dan mengatur status (baru, dipertimbangkan, direncanakan, selesai, tidak dilanjutkan). Batas anti-spam: 3 permintaan baru dan 20 pesan per hari per kartu. Balasan admin dan perubahan status dikirim ke Telegram merchant bila terhubung; untuk pemberitahuan ke admin, isi secret opsional `ADMIN_TELEGRAM_CHAT_ID` (chat_id Telegram admin).

## Penanganan masukan

Status penanganan: **Baru → Ditangani → Selesai**. "Sudah dibaca" dicatat terpisah (`feedback.read_at`, terisi saat merchant membuka masukan) dan tidak mengubah status. Tombol WhatsApp di detail membuka pesan dengan teks awal sopan (`contactMessage` di `packages/shared`, tanpa isi masukan dan tanpa menyinggung ulasan) dan mencatat "Sudah dihubungi" di riwayat. Hasil penanganan sekali ketuk (`feedback.outcome`: dihubungi, diperbaiki, tidak perlu tindakan, dicatat) menggantikan keharusan menulis catatan; catatan tetap opsional.

## Paket Free dan Pro

Kartu dijual Rp25.000 (sekali bayar); aktivasi pertama otomatis memberi **Pro gratis 1 bulan** (`units.trial`). Pro Rp15.000/bulan, ditandai lunas oleh admin (1/3/6/12 bulan). Batas ada di `PLAN_LIMITS` (`packages/shared`):

| | Free | Pro |
|---|---|---|
| Riwayat masukan | 3 hari | tanpa batas |
| Analisis AI per masukan (jenis, prioritas, ringkasan, saran) | tidak (0) | 300/bulan |
| Laporan harian + rangkuman AI | tidak | ya |
| Telegram | setiap masukan baru, apa adanya (tanpa dipilah) | setiap masukan, atau hanya yang diprioritaskan AI; plus laporan |

Halaman pelanggan (scan, tombol Google, form masukan) tidak pernah dibatasi oleh paket. Free tidak memakai AI sama sekali; masukan tetap tersimpan dan dikabari lewat Telegram. Masukan Pro di atas kuota AI atau saat AI gagal tetap dikabari dengan catatan belum dianalisis (aturan di `shouldNotifyFeedback`). Pemakaian AI dicatat di tabel `ai_usage` dan tampil di admin, Pengaturan.

## Struktur
- `apps/worker` — Hono di Workers: halaman pelanggan (`/{kode}`), aktivasi, API (`/api/card/*`, `/api/admin/*`), penyaji PWA
- `apps/merchant` — PWA (Vite + React): login kode+PIN, dasbor kartu, halaman admin
- `packages/db` — skema Drizzle (D1) + migrasi
- `packages/shared` — skema Zod, kode/PIN, parser URL Maps, helper

## Memulai (lokal)
```bash
pnpm install
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
pnpm --filter @ripiw/merchant build          # wrangler butuh apps/merchant/dist
pnpm db:migrate:local
pnpm dev:worker                              # http://localhost:8787
pnpm dev:merchant                            # http://localhost:5173 (proxy /api ke :8787)
```
Admin lokal: `http://localhost:5173/api/auth/dev-login?email=admin@example.test` (butuh `DEV_LOGIN=1`, `ADMIN_EMAILS` di `.dev.vars`). Buat batch di tab Batch, buka `http://localhost:8787/{kode}` untuk aktivasi.

## Deploy (Cloudflare)
Akun: D1 `ripiw-db`, R2 `ripiw-logos`, Worker `ripiw` → https://ripiw.kodepagi.workers.dev (dasbor di `/app/`).
```bash
pnpm run deploy        # build PWA (base /app/) lalu wrangler deploy. Pakai `run`: `pnpm deploy` adalah perintah bawaan pnpm.
pnpm --filter @ripiw/worker db:migrate:remote   # sebelum deploy bila ada migrasi baru
```
Rahasia (sekali, jalankan sendiri): `wrangler secret put` untuk `IP_SALT`, `PIN_PEPPER`, `ADMIN_EMAILS` (email admin, pisah koma), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

**Notifikasi Telegram (opsional)**: buat bot lewat @BotFather, lalu `wrangler secret put` untuk `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` (tanpa @), dan `TELEGRAM_WEBHOOK_SECRET` (teks acak). Setelah deploy, buka dasbor admin → Pengaturan → **Daftarkan webhook**. Tanpa rahasia ini fitur Telegram otomatis mati.

**AI**: analisis masukan dan laporan memakai Workers AI (binding `AI` di `wrangler.jsonc`, tanpa kunci tambahan). Laporan harian dijalankan Cron Trigger (`triggers.crons`, 01:00 UTC = 08:00 WIB, untuk hari kemarin): statistik harian bila ada aktivitas, ditambah rangkuman AI bila ada >= 5 masukan yang belum diolah (maks 30 per laporan; yang sudah diolah ditandai `feedback.report_id`). Setiap 7 laporan ber-AI dirangkum lagi menjadi satu ringkasan tren (`period = summary`). Laporan mingguan/bulanan lama tersimpan tetapi tidak lagi dibuat atau ditampilkan.
**`PIN_PEPPER` jangan diganti setelah kartu dicetak** (semua PIN dan sesi kartu jadi tidak valid).

### Saat nanti punya domain
1. Pasang custom domain `ripiw.id` (+ `app.ripiw.id`); set `GOOGLE_REDIRECT_URI` dan `DASHBOARD_URL` (mis. `https://app.ripiw.id/`); tambahkan redirect URI di Google Cloud Console.
2. Build PWA dengan `VITE_PUBLIC_ORIGIN=https://ripiw.id` (URL pada QR/CSV memakai domain publik).
3. **Baru cetak batch pertama.** URL pada kartu yang dicetak sebelum domain final tidak bisa dipindahkan.

## Aturan penting
- Akses merchant hanya lewat sesi kartu (cookie bertanda tangan); data admin hanya lewat `requireAdmin`.
- `DEV_LOGIN` tidak boleh diset di produksi.
- D1 membatasi 100 parameter per query (batch insert 8 baris per statement).
- Migrasi `0001` dibuat tangan (dengan cadangan tabel anak) karena `DROP TABLE units` men-cascade; jangan generate ulang tanpa memeriksanya.
