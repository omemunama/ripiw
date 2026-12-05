// Tugas terjadwal (Cron Trigger): laporan AI mingguan (Senin) dan bulanan (tanggal 1), 08:00 WIB.
// Dijalankan tiap 10 menit selama satu jam; tiap putaran memproses sejumlah kecil kartu (batas subrequest
// paket Free) dan melewati yang laporannya sudah ada, jadi aman diulang.
import { createDb } from "@ripiw/db";
import { generateReport, pendingForCron, type Period } from "./data/reports";
import type { Bindings } from "./env";
import { notifyReport } from "./notify";

export const CRON_WEEKLY = "*/10 1 * * 1";
export const CRON_MONTHLY = "*/10 1 1 * *";
const PER_RUN = 8;

export async function runScheduled(cron: string, env: Bindings) {
  const period: Period = cron === CRON_MONTHLY ? "monthly" : "weekly";
  const db = createDb(env.DB);
  const pending = await pendingForCron(db, period, PER_RUN);
  for (const unit of pending) {
    try {
      const r = await generateReport(env, db, unit, period, "cron");
      const wants = period === "weekly" ? unit.notifyWeekly : unit.notifyMonthly;
      if (r.ok && r.created && wants && unit.tgChatId) await notifyReport(env, db, unit, r.report);
    } catch (err) {
      console.error("laporan terjadwal gagal", unit.slug, err);
    }
  }
}
