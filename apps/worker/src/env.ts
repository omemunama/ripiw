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
  IP_SALT?: string;
  /** Rahasia untuk hash PIN dan tanda tangan sesi kartu. WAJIB di produksi. */
  PIN_PEPPER?: string;
  /** Daftar email admin dipisah koma (login Google). Simpan sebagai secret. */
  ADMIN_EMAILS?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  /** "1" hanya di .dev.vars lokal: mengaktifkan /api/auth/dev-login. JANGAN diset di produksi. */
  DEV_LOGIN?: string;
};
export type SessionUser = { id: string; email: string; name: string | null };
export type Unit = typeof schema.units.$inferSelect;
export type AppEnv = { Bindings: Bindings; Variables: { user: SessionUser; card: Unit } };
