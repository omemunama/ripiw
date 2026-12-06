// Laporan Pro per kartu, dibuat oleh cron harian.
// - "daily": statistik satu hari (WIB). Bila ada >= REPORT_MIN_FEEDBACK masukan yang belum diolah, AI merangkumnya
//   (maks REPORT_MAX_FEEDBACK per laporan) dan masukan itu ditandai (feedback.report_id) agar tidak diolah dua kali.
// - "summary": setiap ROLLUP_EVERY laporan harian yang berisi rangkuman AI dirangkum lagi menjadi tren
//   untuk rentang tanggal laporan-laporan itu.
import { and, asc, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import { REPORT_MIN_FEEDBACK, ROLLUP_EVERY, isProActive, reportBatchSize, type AiReportDto, type ReportAiDto, type ReportStatsDto } from "@ripiw/shared";
import { generateReportContent, generateRollupContent, type ReportContent } from "../ai";
import type { Bindings, Unit } from "../env";
import { meterFor } from "./usage";

const { aiReports, units, feedback, dailyStats } = schema;

export const wibDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
export const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
/** Awal hari WIB (epoch detik). */
export const dayStart = (day: string) => Math.floor(Date.parse(`${day}T00:00:00+07:00`) / 1000);

/** Hari yang dilaporkan oleh cron pagi (08:00 WIB): kemarin, satu hari penuh. */
export const reportDay = (now = new Date()) => addDays(wibDay(now), -1);

type Stored = { stats?: ReportStatsDto; ai?: ReportAiDto };

const toDto = (r: typeof aiReports.$inferSelect): AiReportDto => {
  let c: Stored = {};
  try { c = JSON.parse(r.content) as Stored; } catch { /* abaikan */ }
  return {
    id: r.id, period: r.period === "summary" ? "summary" : "daily", periodStart: r.periodStart, periodEnd: r.periodEnd,
    feedbackCount: r.feedbackCount, createdAt: r.createdAt, stats: c.stats ?? null, ai: c.ai ?? null,
  };
};

const SHOWN = inArray(aiReports.period, ["daily", "summary"]);

/** Riwayat laporan (harian dan rangkuman), terbaru dulu. Laporan mingguan/bulanan lama tidak ditampilkan. */
export async function listReports(db: Db, unitId: string, limit = 30): Promise<AiReportDto[]> {
  const rows = await db.select().from(aiReports).where(and(eq(aiReports.unitId, unitId), SHOWN))
    .orderBy(desc(aiReports.periodEnd), sql`(${aiReports.period} = 'summary') desc`, desc(aiReports.id)).limit(limit).all();
  return rows.map(toDto);
}

/** Laporan terbaru yang berisi rangkuman AI (untuk beranda). */
export async function latestReport(db: Db, unitId: string): Promise<AiReportDto | null> {
  const r = await db.select().from(aiReports)
    .where(and(eq(aiReports.unitId, unitId), SHOWN, sql`${aiReports.feedbackCount} > 0`))
    .orderBy(desc(aiReports.periodEnd), sql`(${aiReports.period} = 'summary') desc`, desc(aiReports.id)).limit(1).get();
  return r ? toDto(r) : null;
}

async function dayStats(db: Db, unitId: string, day: string): Promise<ReportStatsDto> {
  const rows = await db.select({
    src: dailyStats.src, visits: sql<number>`sum(${dailyStats.visits})`, reviewClicks: sql<number>`sum(${dailyStats.reviewClicks})`, feedbacks: sql<number>`sum(${dailyStats.feedbacks})`,
  }).from(dailyStats).where(and(eq(dailyStats.unitId, unitId), eq(dailyStats.day, day))).groupBy(dailyStats.src).all();
  const s: ReportStatsDto = { visits: 0, visitsNfc: 0, visitsQr: 0, visitsDirect: 0, reviewClicks: 0, feedbacks: 0 };
  for (const r of rows) {
    s.visits += r.visits; s.reviewClicks += r.reviewClicks; s.feedbacks += r.feedbacks;
    if (r.src === "nfc") s.visitsNfc += r.visits; else if (r.src === "qr") s.visitsQr += r.visits; else s.visitsDirect += r.visits;
  }
  return s;
}

const unreported = (unitId: string, until: number) => and(eq(feedback.unitId, unitId), isNull(feedback.reportId), lt(feedback.createdAt, until));

async function createDaily(env: Bindings, db: Db, unit: Unit, day: string): Promise<AiReportDto | null> {
  const stats = await dayStats(db, unit.id, day);
  const active = stats.visits + stats.reviewClicks + stats.feedbacks > 0;
  const until = dayStart(addDays(day, 1));
  const pending = (await db.select({ n: sql<number>`count(*)` }).from(feedback).where(unreported(unit.id, until)).get())?.n ?? 0;
  const take = reportBatchSize(pending);

  let ai: ReportContent | null = null;
  let rows: { id: string; message: string; kind: string | null; sentiment: string | null; category: string | null; status: string }[] = [];
  if (take > 0) {
    rows = await db.select({ id: feedback.id, message: feedback.message, kind: feedback.kind, sentiment: feedback.sentiment, category: feedback.category, status: feedback.status })
      .from(feedback).where(unreported(unit.id, until)).orderBy(asc(feedback.createdAt)).limit(take).all();
    ai = await generateReportContent(env, rows, day, meterFor(db, unit.id, "report"));
  }
  // Tanpa aktivitas dan tanpa rangkuman AI: tidak ada laporan kosong. Bila AI gagal, masukan tetap menunggu hari berikutnya.
  if (!active && !ai) return null;

  const content: Stored = { stats, ...(ai ? { ai } : {}) };
  await db.insert(aiReports).values({
    unitId: unit.id, period: "daily", periodStart: day, periodEnd: day, feedbackCount: ai ? rows.length : 0, content: JSON.stringify(content),
  }).onConflictDoNothing();
  const row = await db.select().from(aiReports).where(and(eq(aiReports.unitId, unit.id), eq(aiReports.period, "daily"), eq(aiReports.periodStart, day))).get();
  if (!row) return null;
  if (ai) await db.update(feedback).set({ reportId: row.id }).where(inArray(feedback.id, rows.map((r) => r.id)));
  return toDto(row);
}

/** Bila sudah ada ROLLUP_EVERY laporan harian ber-AI yang belum dirangkum, buat rangkumannya. */
async function maybeRollup(env: Bindings, db: Db, unit: Unit): Promise<AiReportDto | null> {
  const rows = await db.select().from(aiReports)
    .where(and(eq(aiReports.unitId, unit.id), eq(aiReports.period, "daily"), sql`${aiReports.feedbackCount} > 0`, isNull(aiReports.rollupId)))
    .orderBy(asc(aiReports.periodStart)).limit(ROLLUP_EVERY).all();
  if (rows.length < ROLLUP_EVERY) return null;
  const inputs = rows.flatMap((r) => {
    const d = toDto(r);
    return d.ai ? [{ start: r.periodStart, end: r.periodEnd, ...d.ai }] : [];
  });
  if (inputs.length < ROLLUP_EVERY) return null;
  const content = await generateRollupContent(env, inputs, meterFor(db, unit.id, "report"));
  if (!content) return null; // dicoba lagi pada laporan harian berikutnya
  const start = rows[0]!.periodStart;
  await db.insert(aiReports).values({
    unitId: unit.id, period: "summary", periodStart: start, periodEnd: rows[rows.length - 1]!.periodEnd,
    feedbackCount: rows.reduce((n, r) => n + r.feedbackCount, 0), content: JSON.stringify({ ai: content } satisfies Stored),
  }).onConflictDoNothing();
  const row = await db.select().from(aiReports).where(and(eq(aiReports.unitId, unit.id), eq(aiReports.period, "summary"), eq(aiReports.periodStart, start))).get();
  if (!row) return null;
  await db.update(aiReports).set({ rollupId: row.id }).where(inArray(aiReports.id, rows.map((r) => r.id)));
  return toDto(row);
}

export type DailyResult = { daily: AiReportDto | null; summary: AiReportDto | null };

/** Satu laporan harian per kartu per hari (aman diulang). Hanya Pro. */
export async function generateDailyReport(env: Bindings, db: Db, unit: Unit, day: string): Promise<DailyResult> {
  if (!isProActive(unit)) return { daily: null, summary: null };
  const existing = await db.select({ id: aiReports.id }).from(aiReports)
    .where(and(eq(aiReports.unitId, unit.id), eq(aiReports.period, "daily"), eq(aiReports.periodStart, day))).get();
  const daily = existing ? null : await createDaily(env, db, unit, day);
  const summary = await maybeRollup(env, db, unit);
  return { daily, summary };
}

/**
 * Kartu Pro aktif yang belum punya laporan harian untuk `day` dan layak dibuatkan: ada aktivitas hari itu,
 * atau ada cukup masukan yang belum diolah. Kartu tanpa keduanya tidak dipilih, jadi tidak menghabiskan jatah putaran cron.
 */
export async function pendingForCron(db: Db, day: string, limit: number): Promise<Unit[]> {
  const until = dayStart(addDays(day, 1));
  return db.select().from(units)
    .where(and(
      eq(units.status, "active"), eq(units.active, true), eq(units.plan, "pro"), gte(units.proUntil, Math.floor(Date.now() / 1000)),
      sql`not exists (select 1 from ${aiReports} where ${aiReports.unitId} = ${units.id} and ${aiReports.period} = 'daily' and ${aiReports.periodStart} = ${day})`,
      sql`(exists (select 1 from ${dailyStats} where ${dailyStats.unitId} = ${units.id} and ${dailyStats.day} = ${day} and (${dailyStats.visits} + ${dailyStats.reviewClicks} + ${dailyStats.feedbacks}) > 0)
        or (select count(*) from ${feedback} where ${feedback.unitId} = ${units.id} and ${feedback.reportId} is null and ${feedback.createdAt} < ${until}) >= ${REPORT_MIN_FEEDBACK})`,
    ))
    .limit(limit).all();
}
