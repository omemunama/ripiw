// Tugas terjadwal (Cron Trigger): laporan harian Plus, 08:00 WIB untuk hari kemarin, dan pengingat masa Plus berakhir.
// Dijalankan tiap 10 menit selama satu jam; tiap putaran memproses sejumlah kecil kartu (batas subrequest
// paket Basic) dan melewati yang laporannya sudah ada, jadi aman diulang.
import { lt } from "drizzle-orm";
import { createDb, schema } from "@ripiw/db";
import { generateDailyReport, pendingForCron, reportDay } from "./data/reports";
import type { Bindings } from "./env";
import { notifyReport } from "./notify";
import { sendRenewalReminders } from "./renewal";

export const CRON_DAILY = "*/10 1 * * *";
const PER_RUN = 5;

export async function runScheduled(_cron: string, env: Bindings) {
  const db = createDb(env.DB);
  const day = reportDay();
  const pending = await pendingForCron(db, day, PER_RUN);
  for (const unit of pending) {
    try {
      const { daily, summary } = await generateDailyReport(env, db, unit, day);
      if (!unit.tgChatId || !unit.notifyDaily) continue;
      if (daily) await notifyReport(env, db, unit, daily);
      if (summary) await notifyReport(env, db, unit, summary);
    } catch (err) {
      console.error("laporan harian gagal", unit.slug, err);
    }
  }
  try {
    // Catatan kegagalan PIN hanya berguna selama jendela kunci (maks 1 jam); simpan sehari lalu hapus.
    await db.delete(schema.pinFailures).where(lt(schema.pinFailures.createdAt, Math.floor(Date.now() / 1000) - 86400));
  } catch (err) {
    console.error("pembersihan pin_failures gagal", err);
  }
  try {
    await sendRenewalReminders(env, db);
  } catch (err) {
    console.error("pengingat masa Plus gagal", err);
  }
}
