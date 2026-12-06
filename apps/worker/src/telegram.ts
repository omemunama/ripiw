// Notifikasi Telegram untuk merchant. Gratis, tanpa penyedia pihak ketiga selain Telegram Bot API.
// Alur hubung: dasbor membuat tautan t.me/<bot>?start=<token bertanda tangan>; merchant menekan Start;
// Telegram mengirim update ke webhook kita; kita simpan chat_id pada kartu yang cocok dengan token.
import { eq } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import { signTgLink, verifyTgLink } from "./crypto";
import type { Bindings } from "./env";

const { units } = schema;

export const telegramReady = (env: Bindings) =>
  !!(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_BOT_USERNAME && env.TELEGRAM_WEBHOOK_SECRET);

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
export { esc as tgEscape };

/**
 * Balasan Telegram yang berarti chat tidak terjangkau lagi (bot diblokir, akun dihapus, chat hilang).
 * Kesalahan lain dengan status 400 (mis. format pesan salah) TIDAK boleh memutus koneksi merchant.
 */
export function isUnreachable(status: number, description: string | undefined): boolean {
  if (status === 403) return true;
  return status === 400 && /chat not found|user is deactivated|bot was blocked|bot was kicked/i.test(description ?? "");
}

/** Kirim pesan HTML. Mengembalikan "ok" | "blocked" (bot diblokir/chat hilang) | "error". */
export async function sendTelegram(env: Bindings, chatId: string, html: string): Promise<"ok" | "blocked" | "error"> {
  if (!env.TELEGRAM_BOT_TOKEN) return "error";
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text: html.slice(0, 3900), parse_mode: "HTML", disable_web_page_preview: true }),
    });
    if (res.ok) return "ok";
    const body = (await res.json().catch(() => ({}))) as { description?: string };
    const blocked = isUnreachable(res.status, body.description);
    console.warn("Telegram menolak pesan", res.status, body.description ?? "", blocked ? "(diputus)" : "");
    return blocked ? "blocked" : "error";
  } catch {
    return "error";
  }
}

/** Kirim ke merchant; bila bot diblokir, putuskan sambungan agar tidak mencoba terus. */
export async function notifyUnit(env: Bindings, db: Db, unit: { id: string; tgChatId: string | null }, html: string) {
  if (!unit.tgChatId) return false;
  const r = await sendTelegram(env, unit.tgChatId, html);
  if (r === "blocked") await db.update(units).set({ tgChatId: null }).where(eq(units.id, unit.id));
  return r === "ok";
}

export async function telegramLink(env: Bindings, code: string) {
  return `https://t.me/${env.TELEGRAM_BOT_USERNAME}?start=${await signTgLink(env, code)}`;
}

type Update = { message?: { text?: string; chat?: { id: number; type?: string } } };

/** Tangani update dari Telegram. Hanya chat pribadi yang diterima. */
export async function handleTelegramUpdate(env: Bindings, db: Db, update: Update) {
  const msg = update.message;
  const text = msg?.text?.trim();
  if (!msg?.chat || !text || msg.chat.type !== "private") return;
  const chatId = String(msg.chat.id);
  const [cmd, arg] = text.split(/\s+/, 2) as [string, string | undefined];

  if (cmd === "/start" && arg) {
    const code = await verifyTgLink(env, arg);
    const unit = code ? await db.select().from(units).where(eq(units.slug, code)).get() : null;
    if (!unit) {
      await sendTelegram(env, chatId, "Tautan sudah kedaluwarsa. Buka dasbor ripiw.id lalu tekan <b>Hubungkan Telegram</b> lagi.");
      return;
    }
    // Satu chat hanya untuk satu kartu: lepaskan dari kartu lain.
    await db.update(units).set({ tgChatId: null }).where(eq(units.tgChatId, chatId));
    await db.update(units).set({ tgChatId: chatId }).where(eq(units.id, unit.id));
    await sendTelegram(env, chatId, `✅ Terhubung ke <b>${esc(unit.name ?? unit.slug)}</b>.\nAnda akan menerima notifikasi sesuai pengaturan di dasbor. Kirim /stop untuk berhenti.`);
    return;
  }
  if (cmd === "/stop") {
    await db.update(units).set({ tgChatId: null }).where(eq(units.tgChatId, chatId));
    await sendTelegram(env, chatId, "Notifikasi dihentikan. Hubungkan lagi dari dasbor kapan saja.");
    return;
  }
  await sendTelegram(env, chatId, "Halo! Bot ini mengirim notifikasi ripiw.id. Untuk menghubungkan, buka dasbor lalu tekan <b>Hubungkan Telegram</b>.");
}

/** Daftarkan webhook ke Telegram (dipanggil admin). */
export async function setTelegramWebhook(env: Bindings, origin: string) {
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url: `${origin}/api/telegram/webhook`, secret_token: env.TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message"] }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; description?: string };
  return { ok: !!data.ok, description: data.description ?? null };
}

export async function telegramWebhookInfo(env: Bindings) {
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/getWebhookInfo`);
  const data = (await res.json().catch(() => ({}))) as { result?: { url?: string; last_error_message?: string } };
  return { url: data.result?.url ?? "", lastError: data.result?.last_error_message ?? null };
}
