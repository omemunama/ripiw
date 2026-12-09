# ripiw.id

Kartu ulasan NFC/QR untuk Google Maps. Seluruh server di Cloudflare (Workers + D1 + R2).

## Konsep: kartu dicetak lebih dulu, diaktifkan belakangan
1. **Admin** membuat batch kartu: tiap kartu punya **kode acak** (URL `r.ripiw.id/k7x9q2`) dan **PIN** pasangannya. QR dan NFC dicetak dengan URL itu. PIN hanya tampil sekali (CSV).
2. **Scan pertama** → halaman aktivasi. Merchant menempel **tautan Google Maps** tempatnya + PIN. Place ID diambil otomatis dari tautan (tautan pendek `maps.app.goo.gl` diikuti server dengan allowlist host; Place ID diturunkan dari ID fitur Maps bila perlu). URL yang sama lalu menjadi halaman ulasan.
3. **Merchant tanpa akun**: masuk dasbor dengan **kode + PIN** (Beranda, Masukan, Analitik, ganti tempat, logo, QR). Ganti tempat butuh PIN; riwayat tempat dan datanya disimpan.
4. **Admin** (login Google, email di `ADMIN_EMAILS`): daftar semua kartu + statistik, buat batch, tandai lunas (6/12 bulan), buat PIN baru, reset aktivasi, nonaktifkan, analitik global.

PIN disimpan sebagai HMAC(`PIN_PEPPER`, kode+PIN). Kunci bergulir dua lapis (kegagalan dicatat di `pin_failures` per kartu dan IP yang di-hash): 5 PIN salah dalam 30 menit hanya mengunci **IP itu** pada kartu tersebut, jadi orang yang tahu kode kartu tidak bisa menggembok pemilik yang mengakses dari tempat lain; 20 kegagalan dari semua IP dalam 1 jam mengunci **seluruh kartu** 30 menit (batas terhadap tebakan dari banyak IP). Saat kartu terkunci, merchant dikabari lewat Telegram (paling sering sekali per jam, `units.pin_alert_at`). PIN baru dari admin atau hasil ganti PIN membuka semua kunci; PIN yang benar menghapus catatan gagal IP itu. Catatan lebih dari sehari dihapus cron. Pembayaran Plus manual (admin menandai lunas).

Sesi dasbor berlaku 30 hari (cookie bertanda tangan, tanpa tabel sesi). Tanda tangannya memuat versi PIN (potongan hash PIN + `units.pin_changed_at`), jadi **mengganti PIN atau membuat PIN baru langsung mencabut semua sesi lama**; perangkat yang mengganti PIN tetap masuk, perangkat lain harus login ulang. Menonaktifkan kartu (`active`) hanya mematikan halaman pelanggan, bukan dasbor merchant.

## Permintaan fitur

Merchant: Pengaturan → Ajukan fitur (`#/requests`) untuk menulis kebutuhan dan membaca balasan. Admin: Pengaturan → Kotak masuk permintaan (`#/admin/requests`) untuk membalas dan mengatur status (baru, dipertimbangkan, direncanakan, selesai, tidak dilanjutkan). Batas anti-spam: 3 permintaan baru dan 20 pesan per hari per kartu. Balasan admin dan perubahan status dikirim ke Telegram merchant bila terhubung; untuk pemberitahuan ke admin, isi secret opsional `ADMIN_TELEGRAM_CHAT_ID` (chat_id Telegram admin).

## Penanganan masukan

Status penanganan: **Baru → Ditangani → Selesai**. "Sudah dibaca" dicatat terpisah (`feedback.read_at`, terisi saat merchant membuka masukan) dan tidak mengubah status. Tombol WhatsApp di detail membuka pesan dengan teks awal sopan (`contactMessage` di `packages/shared`, tanpa isi masukan dan tanpa menyinggung ulasan) dan mencatat "Sudah dihubungi" di riwayat. Hasil penanganan sekali ketuk (`feedback.outcome`: dihubungi, diperbaiki, tidak perlu tindakan, dicatat) menggantikan keharusan menulis catatan; catatan tetap opsional.

Daftar masukan dibagi per halaman (`FEEDBACK_PAGE_SIZE` = 10) dan disaring di server (status, jenis, kategori, prioritas, periode); angka di chip status dihitung dari seluruh data yang cocok dengan filter lain, bukan dari halaman yang sedang tampil. Di Beranda, "Perlu perhatian" adalah antrean saat ini (belum dibaca, ditangani), sedangkan "Ringkasan bisnis" adalah 7 hari terakhir: kunjungan, masukan, dan klik berasal dari statistik harian; sentimen dan penyelesaian dari masukan yang terlihat (di Basic hanya 7 hari terakhir, dan labelnya menyebut itu).

## Paket Basic dan Plus

Nama internal sama dengan nama tampilan: `units.plan` bernilai `basic` atau `plus` (kolom `plus_until`); "Pro" dicadangkan untuk tingkat di atas Plus. Migrasi 0010 mengganti nama dengan `ALTER` (bukan bangun ulang tabel): `DROP TABLE units` di D1 memicu `ON DELETE CASCADE` dan menghapus data tabel anak, jadi migrasi yang membangun ulang `units` harus ditulis ulang secara manual.

Kartu dijual Rp50.000 (sekali bayar); aktivasi pertama otomatis memberi **Plus gratis 1 bulan** (`units.trial`). Plus Rp10.000/bulan, dibayar lewat Lynk.id (`PLUS_RENEW_URL`, kode kartu di catatan pesanan) lalu ditandai lunas oleh admin (1/3/6/12 bulan). Batas ada di `PLAN_LIMITS` (`packages/shared`):

| | Basic | Plus |
|---|---|---|
| Riwayat masukan | 7 hari | tanpa batas |
| Analisis AI per masukan (jenis, prioritas, ringkasan, saran) | tidak (0) | 300/bulan |
| Laporan harian + rangkuman AI | tidak | ya |
| Telegram | setiap masukan baru, apa adanya (tanpa dipilah) | setiap masukan, atau hanya yang diprioritaskan AI; plus laporan |

Halaman pelanggan (scan, tombol Google, form masukan) tidak pernah dibatasi oleh paket. Basic tidak memakai AI sama sekali; masukan tetap tersimpan dan dikabari lewat Telegram. Masukan Plus di atas kuota AI atau saat AI gagal tetap dikabari dengan catatan belum dianalisis (aturan di `shouldNotifyFeedback`). Kolom preferensi di `units`: `notify_all` (setiap masukan), `notify_severe` (Plus: hanya keluhan berat), `notify_daily` (laporan harian Plus); `notify_monthly` tidak dipakai lagi dan belum dihapus.

Masukan yang masuk saat paket Basic langsung ditandai `report_id = 0` dan tidak ikut laporan harian; hanya masukan yang diterima saat Plus yang dihitung (kartu yang kembali ke Plus tidak menerima laporan berisi masukan lama). Pemakaian AI dicatat di tabel `ai_usage` dan tampil di admin, Pengaturan.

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

**Pengingat masa Plus**: cron yang sama mengirim pengingat Telegram ke kartu Plus (uji coba maupun berbayar) yang tersambung: H-7, H-3, H-1, dan satu pesan saat berakhir (`nextRenewalReminder` di `packages/shared`, `src/renewal.ts`). `units.renewal_stage` mencatat jumlah pengingat yang sudah terkirim dan diulang dari 0 saat admin menandai lunas; tahap yang terlewat dilompati (hanya yang paling mendesak, sekali) dan pesan "berakhir" tidak dikirim bila masa Plus sudah lewat lebih dari 2 hari. Pesan memuat tautan produk perpanjangan di Lynk dan kode kartu; secret opsional `ADMIN_CONTACT` (mis. "WhatsApp 0812-3456-7890") ditambahkan sebagai kontak untuk pertanyaan.

**Telegram diputus hanya bila chat tak terjangkau** (status 403, atau 400 dengan "chat not found"/"user is deactivated"); kesalahan 400 lain, mis. pesan terlalu panjang atau format salah, hanya dicatat di log dan koneksi merchant dipertahankan.
**`PIN_PEPPER` jangan diganti setelah kartu dicetak** (semua PIN dan sesi kartu jadi tidak valid).

### Domain (terpasang)
- `r.ripiw.id` (halaman scan pelanggan, alamat pada QR/NFC) dan `app.ripiw.id` (dasbor + callback Google) dipasang ke Worker lewat `routes` (`custom_domain`) di `wrangler.jsonc`. `ripiw.id` untuk landing page terpisah. Alamat `workers.dev` dimatikan (otomatis, karena `workers_dev` tidak diset).
- `pnpm run deploy` membangun dasbor dengan `VITE_PUBLIC_ORIGIN=https://r.ripiw.id` (skrip `build:prod`; URL pada QR/CSV memakai host pelanggan). `build:app` (basis `/app/`) hanya untuk workers.dev dan sudah tidak dipakai.
- Setelah ganti domain: daftarkan ulang webhook Telegram dari dasbor admin, dan pastikan redirect URI di Google Cloud Console sama dengan `GOOGLE_REDIRECT_URI`.
- Isi `PRIVACY_URL` di `vars` setelah halaman kebijakan privasi di landing ada.
- **Cetak batch pertama hanya setelah semuanya diuji.** URL pada kartu yang dicetak tidak bisa dipindahkan.

## Aturan penting
- Akses merchant hanya lewat sesi kartu (cookie bertanda tangan); data admin hanya lewat `requireAdmin`.
- `DEV_LOGIN` tidak boleh diset di produksi.
- Semua respons Worker (halaman pelanggan, API, aset dasbor) diberi header keamanan lewat `src/security.ts`: `nosniff`, referrer policy, larangan iframe (`X-Frame-Options` dan CSP `frame-ancestors`), `Permissions-Policy`, dan HSTS di HTTPS. Belum ada CSP penuh karena halaman pelanggan memakai gaya dan skrip inline.
- Form pelanggan memuat kalimat privasi singkat di bawah kolom nama dan WhatsApp. Tautan "Kebijakan privasi" muncul bila variabel `PRIVACY_URL` (https) diisi di `wrangler.jsonc` (`vars`), mis. `https://ripiw.id/privasi` setelah halamannya ada. Isi kebijakan sebaiknya menyebut: data dikirim ke pengelola toko (termasuk lewat Telegram mereka), pesan pada toko Plus diringkas AI (Cloudflare Workers AI), dan lama penyimpanan.
- D1 membatasi 100 parameter per query (batch insert 8 baris per statement).
- Migrasi `0001` dibuat tangan (dengan cadangan tabel anak) karena `DROP TABLE units` men-cascade; jangan generate ulang tanpa memeriksanya.
