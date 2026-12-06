// Tugas terjadwal (Cron Trigger): laporan harian Pro, 08:00 WIB untuk hari kemarin.
// Dijalankan tiap 10 menit selama satu jam; tiap putaran memproses sejumlah kecil kartu (batas subrequest
// paket Free) dan melewati yang laporannya sudah ada, jadi aman diulang.
import { createDb } from "@ripiw/db";
import { generateDailyReport, pendingForCron, reportDay } from "./data/reports";
import type { Bindings } from "./env";
import { notifyReport } from "./notify";

export const CRON_DAILY = "*/10 1 * * *";
const PER_RUN = 5;

export async function runScheduled(_cron: string, env: Bindings) {
  const db = createDb(env.DB);
  const day = reportDay();
  const pending = await pendingForCron(db, day, PER_RUN);
  for (const unit of pending) {
    try {
      const { daily, summary } = await generateDailyReport(env, db, unit, day);
      if (!unit.tgChatId || !unit.notifyWeekly) continue; // kolom notify_weekly kini berarti "laporan harian"
      if (daily) await notifyReport(env, db, unit, daily);
      if (summary) await notifyReport(env, db, unit, summary);
    } catch (err) {
      console.error("laporan harian gagal", unit.slug, err);
    }
  }
}
