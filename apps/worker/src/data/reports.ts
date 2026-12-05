// Laporan AI mingguan/bulanan per kartu: dibuat otomatis oleh cron, atau sesuai permintaan merchant.
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import { isProActive, type AiReportDto } from "@ripiw/shared";
import { generateReportContent, type ReportContent } from "../ai";
import type { Bindings, Unit } from "../env";
import { listFeedback } from "./inbox";
import { meterFor } from "./usage";

const { aiReports, units, feedback } = schema;

export const wibDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
export const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** Awal hari WIB (epoch detik). */
export const dayStart = (day: string) => Math.floor(Date.parse(`${day}T00:00:00+07:00`) / 1000);

export type Period = "weekly" | "monthly";
export type Window = { start: string; end: string }; // inklusif, YYYY-MM-DD

/**
 * cron  : mingguan = 7 hari penuh sampai kemarin; bulanan = bulan kalender sebelumnya.
 * manual: merchant meminta sekarang = 7 / 30 hari terakhir termasuk hari ini.
 */
export function windowFor(period: Period, mode: "cron" | "manual", today = wibDay()): Window {
  if (mode === "manual") return { start: addDays(today, period === "weekly" ? -6 : -29), end: today };
  if (period === "weekly") return { start: addDays(today, -7), end: addDays(today, -1) };
  const first = `${today.slice(0, 8)}01`;
  const end = addDays(first, -1);
  return { start: `${end.slice(0, 8)}01`, end };
}

const toDto = (r: typeof aiReports.$inferSelect): AiReportDto => {
  let c: Partial<ReportContent> = {};
  try { c = JSON.parse(r.content); } catch { /* abaikan */ }
  return {
    id: r.id, period: r.period, periodStart: r.periodStart, periodEnd: r.periodEnd, feedbackCount: r.feedbackCount, createdAt: r.createdAt,
    summary: c.summary ?? "", strengths: c.strengths ?? [], problems: c.problems ?? [], recommendations: c.recommendations ?? [],
  };
};

export async function latestReport(db: Db, unitId: string, period: Period): Promise<AiReportDto | null> {
  const r = await db.select().from(aiReports).where(and(eq(aiReports.unitId, unitId), eq(aiReports.period, period))).orderBy(desc(aiReports.periodEnd), desc(aiReports.id)).limit(1).get();
  return r ? toDto(r) : null;
}

export async function generateReport(
  env: Bindings, db: Db, unit: Unit, period: Period, mode: "cron" | "manual",
): Promise<{ ok: true; report: AiReportDto; created: boolean } | { ok: false; error: string }> {
  if (!isProActive(unit)) return { ok: false, error: "Laporan AI khusus paket Pro." };
  const w = windowFor(period, mode);
  const existing = await db.select().from(aiReports)
    .where(and(eq(aiReports.unitId, unit.id), eq(aiReports.period, period), eq(aiReports.periodStart, w.start))).get();
  if (existing) return { ok: true, report: toDto(existing), created: false };

  const items = await listFeedback(db, { unitId: unit.id, since: dayStart(w.start), until: dayStart(addDays(w.end, 1)), limit: 60 });
  if (items.length === 0) return { ok: false, error: "Belum ada masukan pada periode ini." };
  const label = `${w.start} s/d ${w.end}`;
  const content = await generateReportContent(env, items.map((i) => ({
    message: i.message, kind: i.kind, sentiment: i.sentiment, category: i.category, status: i.status,
  })), label, meterFor(db, unit.id, "report"));
  if (!content) return { ok: false, error: "Laporan AI belum bisa dibuat saat ini. Coba lagi nanti." };
  await db.insert(aiReports).values({
    unitId: unit.id, period, periodStart: w.start, periodEnd: w.end, feedbackCount: items.length, content: JSON.stringify(content),
  }).onConflictDoNothing();
  const row = await db.select().from(aiReports)
    .where(and(eq(aiReports.unitId, unit.id), eq(aiReports.period, period), eq(aiReports.periodStart, w.start))).get();
  return { ok: true, report: toDto(row!), created: true };
}

/** Kartu aktif yang punya masukan di jendela cron tetapi belum punya laporannya. */
export async function pendingForCron(db: Db, period: Period, limit: number): Promise<Unit[]> {
  const w = windowFor(period, "cron");
  const from = dayStart(w.start);
  const to = dayStart(addDays(w.end, 1));
  return db.select().from(units)
    .where(and(
      eq(units.status, "active"), eq(units.active, true), eq(units.plan, "pro"), gte(units.proUntil, Math.floor(Date.now() / 1000)),
      sql`exists (select 1 from ${feedback} where ${feedback.unitId} = ${units.id} and ${feedback.createdAt} >= ${from} and ${feedback.createdAt} < ${to})`,
      sql`not exists (select 1 from ${aiReports} where ${aiReports.unitId} = ${units.id} and ${aiReports.period} = ${period} and ${aiReports.periodStart} = ${w.start})`,
    ))
    .limit(limit).all();
}
