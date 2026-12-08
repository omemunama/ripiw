// Pengingat Telegram menjelang masa Plus berakhir (H-7, H-3, H-1, lalu saat berakhir), dikirim oleh cron harian.
// `units.renewal_stage` menyimpan jumlah pengingat yang sudah terkirim pada masa Plus ini; direset saat diperpanjang.
import { and, asc, eq, gte, isNotNull, lt, lte } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import { RENEWAL_GRACE_DAYS, RENEWAL_REMINDER_DAYS, nextRenewalReminder } from "@ripiw/shared";
import type { Bindings } from "./env";
import { notifyRenewal } from "./notify";

const { units } = schema;
const STAGES = RENEWAL_REMINDER_DAYS.length;

/** Kirim pengingat yang jatuh tempo (paling banyak `limit` kartu per putaran). Mengembalikan jumlah yang terkirim. */
export async function sendRenewalReminders(env: Bindings, db: Db, limit = 10, now = Math.floor(Date.now() / 1000)): Promise<number> {
  const horizon = now + RENEWAL_REMINDER_DAYS[0] * 86400;
  const rows = await db.select().from(units)
    .where(and(
      eq(units.status, "active"), eq(units.active, true), eq(units.plan, "plus"), isNotNull(units.tgChatId),
      lte(units.plusUntil, horizon), gte(units.plusUntil, now - RENEWAL_GRACE_DAYS * 86400), lt(units.renewalStage, STAGES),
    ))
    .orderBy(asc(units.plusUntil)).limit(limit).all();

  let sent = 0;
  for (const unit of rows) {
    const r = nextRenewalReminder(unit, unit.renewalStage, now);
    if (!r) continue;
    // Klaim tahap lebih dulu agar putaran cron yang tumpang tindih tidak mengirim ganda.
    const claimed = await db.update(units).set({ renewalStage: r.stage + 1 })
      .where(and(eq(units.id, unit.id), eq(units.renewalStage, unit.renewalStage))).returning({ id: units.id });
    if (claimed.length === 0) continue;
    let ok = false;
    try { ok = await notifyRenewal(env, db, unit, r); } catch (err) { console.error("pengingat Plus gagal", unit.slug, err); }
    if (ok) { sent++; continue; }
    // Gagal terkirim (jaringan, bot diblokir): kembalikan agar dicoba lagi pada putaran/hari berikutnya.
    await db.update(units).set({ renewalStage: unit.renewalStage }).where(and(eq(units.id, unit.id), eq(units.renewalStage, r.stage + 1)));
  }
  return sent;
}
