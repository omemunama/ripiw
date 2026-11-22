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

## Aturan penting
- Fungsi data milik merchant di `apps/worker/src/data` **wajib** memfilter `userId` (pengganti RLS).
- Slug maks 32 karakter agar URL NFC muat di NTAG213.
- Untuk produksi: `wrangler d1 create ripiw-db` (isi `database_id`), `wrangler r2 bucket create ripiw-logos`, `wrangler secret put IP_SALT`.
