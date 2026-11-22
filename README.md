# ripiw.id

Platform dynamic redirect NFC/QR untuk ulasan Google Maps (PRD v1.0). Seluruh server di Cloudflare.

## Struktur
- `apps/worker` — Hono di Workers: halaman pelanggan (`/{slug}`), API, dan penyaji PWA (host `app.*`)
- `apps/merchant` — PWA merchant (Vite + React + vite-plugin-pwa)
- `packages/db` — skema Drizzle (D1) + migrasi
- `packages/shared` — skema Zod, validasi slug, helper URL/WA

## Memulai
```bash
pnpm install
pnpm --filter @ripiw/merchant build          # wrangler butuh apps/merchant/dist
pnpm db:migrate:local
pnpm --filter @ripiw/worker exec wrangler d1 execute ripiw-db --local --file=seed.dev.sql
pnpm dev:worker                              # http://localhost:8787/kopi-senja
```
Salin `apps/worker/.dev.vars.example` ke `.dev.vars` untuk rahasia lokal.

### Login lokal
- Tanpa Google: dengan `DEV_LOGIN=1` di `.dev.vars`, buka `http://localhost:5173/api/auth/dev-login?email=anda@example.test`.
- Dasbor merchant: `pnpm dev:merchant` (http://localhost:5173, `/api` di-proxy ke Worker di :8787).
- Google OAuth: buat OAuth client (Web) di Google Cloud Console, isi `GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI` di `.dev.vars`.
  Redirect URI lokal `http://localhost:5173/api/auth/google/callback`; produksi `https://app.ripiw.id/api/auth/google/callback`.

## Aturan penting
- Fungsi data milik merchant di `apps/worker/src/data` **wajib** memfilter `userId` (pengganti RLS).
- `DEV_LOGIN` tidak boleh diset di produksi.
- Slug maks 32 karakter agar URL NFC muat di NTAG213.

## Deploy (Cloudflare)
Sudah dibuat di akun: D1 `ripiw-db`, R2 `ripiw-logos`, Worker `ripiw` → https://ripiw.kodepagi.workers.dev (dasbor di `/app/`).
```bash
pnpm run deploy        # build PWA (base /app/) lalu wrangler deploy. Pakai `run`: `pnpm deploy` adalah perintah bawaan pnpm.
pnpm --filter @ripiw/worker db:migrate:remote   # setelah ada migrasi baru
```
Rahasia (sekali saja, jalankan sendiri di terminal): `wrangler secret put IP_SALT | GOOGLE_CLIENT_ID | GOOGLE_CLIENT_SECRET`.

### Saat nanti punya domain
1. Pasang custom domain `ripiw.id` dan `app.ripiw.id` ke Worker; set `GOOGLE_REDIRECT_URI` ke `https://app.ripiw.id/api/auth/google/callback` (+ tambahkan di Google Cloud Console).
2. Build PWA dengan `VITE_PUBLIC_ORIGIN=https://ripiw.id` agar QR/NFC memakai domain publik.
3. Ganti QR dan tulis ulang kartu NFC (URL lama di `workers.dev` tidak ikut pindah).
