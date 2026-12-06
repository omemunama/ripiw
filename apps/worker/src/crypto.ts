import type { Bindings } from "./env";

const enc = new TextEncoder();
const toHex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");

/** Rahasia server untuk HMAC (hash PIN, sesi kartu). Lokal boleh fallback; produksi wajib diset. */
export function pepper(env: Bindings): string {
  if (env.PIN_PEPPER) return env.PIN_PEPPER;
  if (env.DEV_LOGIN === "1") return "dev-pepper-lokal";
  throw new Error("PIN_PEPPER belum diatur");
}

/** Buat fungsi HMAC-SHA256 (hex) dengan kunci yang diimpor sekali. */
export async function makeHmac(secret: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return async (msg: string) => toHex(await crypto.subtle.sign("HMAC", key, enc.encode(msg)));
}

export function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export const randomBytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** PIN disimpan sebagai HMAC(pepper, "kode:pin"). Pepper di luar DB, jadi dump DB saja tidak cukup untuk menebak PIN. */
export async function hashPin(env: Bindings, code: string, pin: string) {
  return (await makeHmac(pepper(env)))(`pin:${code}:${pin}`);
}

// ---- Sesi kartu (stateless): "kode.exp.sig" ----
export const CARD_COOKIE = "ripiw_card";
export const CARD_SESSION_SEC = 30 * 24 * 3600;

/**
 * Versi sesi: potongan hash PIN dan waktu terakhir PIN diganti. Mengganti atau mengatur ulang PIN mencabut semua
 * sesi lama, termasuk bila PIN dikembalikan ke nilai sebelumnya (waktunya tetap berubah).
 */
export const cardSessionVersion = (u: { pinHash: string; pinChangedAt: number }) => `${u.pinHash.slice(0, 16)}.${u.pinChangedAt}`;

export async function signCardSession(env: Bindings, code: string, version: string) {
  const exp = Math.floor(Date.now() / 1000) + CARD_SESSION_SEC;
  const sig = await (await makeHmac(pepper(env)))(`card-session:${code}:${exp}:${version}`);
  return `${code}.${exp}.${sig}`;
}

/** Urai token sesi dan periksa masa berlakunya (tanda tangan diperiksa terpisah, butuh data kartu). */
export function parseCardSession(token: string | undefined): { code: string; exp: number; sig: string } | null {
  if (!token) return null;
  const [code, expStr, sig] = token.split(".");
  if (!code || !expStr || !sig) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  return { code, exp, sig };
}

/** Tanda tangan sesi cocok dengan versi PIN kartu saat ini? */
export async function cardSessionValid(env: Bindings, s: { code: string; exp: number; sig: string }, version: string): Promise<boolean> {
  const expected = await (await makeHmac(pepper(env)))(`card-session:${s.code}:${s.exp}:${version}`);
  return timingSafeEqual(s.sig, expected);
}

// ---- Tautan hubung Telegram (stateless): "kode_exp_sig" (hanya a-z0-9_ agar valid sebagai parameter /start) ----
const TG_LINK_TTL_SEC = 15 * 60;

export async function signTgLink(env: Bindings, code: string) {
  const exp = (Math.floor(Date.now() / 1000) + TG_LINK_TTL_SEC).toString(36);
  const sig = (await (await makeHmac(pepper(env)))(`tg-link:${code}:${exp}`)).slice(0, 24);
  return `${code}_${exp}_${sig}`;
}

/** Kembalikan kode kartu bila tanda tangan valid dan belum kedaluwarsa. */
export async function verifyTgLink(env: Bindings, token: string): Promise<string | null> {
  const [code, exp, sig] = token.split("_");
  if (!code || !exp || !sig) return null;
  if (parseInt(exp, 36) < Math.floor(Date.now() / 1000)) return null;
  const expected = (await (await makeHmac(pepper(env)))(`tg-link:${code}:${exp}`)).slice(0, 24);
  return timingSafeEqual(sig, expected) ? code : null;
}

/** Hash IP (garam dari IP_SALT) untuk batas laju dan catatan kegagalan PIN; IP mentah tidak disimpan. */
export async function hashIp(ip: string, salt: string) {
  const buf = await crypto.subtle.digest("SHA-256", enc.encode(`${salt}:${ip}`));
  return toHex(buf);
}
