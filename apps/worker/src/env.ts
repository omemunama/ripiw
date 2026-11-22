export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  LOGOS: R2Bucket;
  /** Host khusus dasbor (mis. app.ripiw.id). Di host ini PWA disajikan di root. */
  APP_HOST: string;
  /** Jalur dasbor di host lain (mis. workers.dev): "/app/". Lokal: "/". */
  APP_BASE_PATH?: string;
  IP_SALT?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /** Contoh: https://app.ripiw.id/api/auth/google/callback */
  GOOGLE_REDIRECT_URI?: string;
  /** "1" hanya di .dev.vars lokal: mengaktifkan /api/auth/dev-login. JANGAN diset di produksi. */
  DEV_LOGIN?: string;
};
export type SessionUser = { id: string; email: string; name: string | null };
export type AppEnv = { Bindings: Bindings; Variables: { user: SessionUser } };
