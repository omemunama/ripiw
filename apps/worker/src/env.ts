import type { schema } from "@ripiw/db";

export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  LOGOS: R2Bucket;
  /** Host khusus dasbor (mis. app.ripiw.id). Di host ini PWA disajikan di root. */
  APP_HOST: string;
  /** Jalur dasbor di host lain (mis. workers.dev): "/app/". Lokal: "/". */
  APP_BASE_PATH?: string;
  /** URL dasbor untuk tautan di halaman publik, mis. "/app/" atau "https://app.ripiw.id/". */
  DASHBOARD_URL?: string;
  /** Alamat halaman kebijakan privasi (https), ditautkan dari form pelanggan. Tanpa ini hanya kalimat singkatnya yang tampil. */
  PRIVACY_URL?: string;
  IP_SALT?: string;
  /** Rahasia untuk hash PIN dan tanda tangan sesi kartu. WAJIB di produksi. */
  PIN_PEPPER?: string;
  /** Daftar email admin dipisah koma (login Google). Simpan sebagai secret. */
  ADMIN_EMAILS?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  /** Workers AI (analisis masukan dan laporan). Tanpa binding ini fitur AI mati dengan tenang. */
  AI?: Ai;
  /** Bot Telegram untuk notifikasi merchant: token dari @BotFather, username tanpa "@", dan rahasia webhook. */
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_BOT_USERNAME?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  /** Opsional: chat_id Telegram admin untuk pemberitahuan permintaan fitur baru. */
  ADMIN_TELEGRAM_CHAT_ID?: string;
  /** Opsional: cara menghubungi admin untuk pertanyaan perpanjangan Plus, ditulis di pengingat Telegram (mis. "WhatsApp 0812-3456-7890"). */
  ADMIN_CONTACT?: string;
  /** "1" hanya di .dev.vars lokal: mengaktifkan /api/auth/dev-login. JANGAN diset di produksi. */
  DEV_LOGIN?: string;
};
export type SessionUser = { id: string; email: string; name: string | null };
export type Unit = typeof schema.units.$inferSelect;
export type AppEnv = { Bindings: Bindings; Variables: { user: SessionUser; card: Unit } };
