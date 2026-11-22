// Cakupan: satu kartu (unitId, dari sesi PIN) atau semua kartu (admin, tanpa unitId).
import { and, desc, eq, gte, or, sql } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import {
  FREE_FEEDBACK_DAYS, type AnalyticsDto, type AnalyticsRange, type FeedbackDto, type FeedbackStatus,
} from "@ripiw/shared";

const { units, feedback, dailyStats } = schema;

export async function listFeedback(
  db: Db, opts: { unitId?: string; status?: FeedbackStatus; since?: number | null; limit?: number },
): Promise<FeedbackDto[]> {
  const nowSec = Math.floor(Date.now() / 1000);
  const freeSince = nowSec - FREE_FEEDBACK_DAYS * 86400;
  return db
    .select({
      id: feedback.id, unitId: feedback.unitId, unitName: sql<string>`coalesce(${units.name}, ${units.slug})`, category: feedback.category,
      message: feedback.message, customerName: feedback.customerName, customerWa: feedback.customerWa,
      status: feedback.status, createdAt: feedback.createdAt,
    })
    .from(feedback)
    .innerJoin(units, eq(units.id, feedback.unitId))
    .where(
      and(
        opts.unitId ? eq(feedback.unitId, opts.unitId) : undefined,
        opts.status ? eq(feedback.status, opts.status) : undefined,
        opts.since ? gte(feedback.createdAt, opts.since) : undefined,
        // Free: hanya 7 hari terakhir. Pro aktif: tanpa batas.
        or(and(eq(units.plan, "pro"), gte(units.proUntil, nowSec)), gte(feedback.createdAt, freeSince)),
      ),
    )
    .orderBy(desc(feedback.createdAt))
    .limit(opts.limit ?? 100)
    .all();
}

/** Ubah status masukan; bila `unitId` diberikan, masukan harus milik kartu itu. */
export async function updateFeedbackStatus(db: Db, id: string, status: FeedbackStatus, unitId?: string) {
  const owned = await db
    .select({ id: feedback.id })
    .from(feedback)
    .where(and(eq(feedback.id, id), unitId ? eq(feedback.unitId, unitId) : undefined))
    .get();
  if (!owned) return false;
  await db.update(feedback).set({ status }).where(eq(feedback.id, id));
  return true;
}

// ---- Analitik ----
const wibDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d);
const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export async function analytics(
  db: Db, range: AnalyticsRange, opts: { unitId?: string; since?: number | null } = {},
): Promise<AnalyticsDto> {
  const days = range === "7d" ? 7 : range === "30d" ? 30 : null;
  const today = wibDay();
  let start = days ? addDays(today, -(days - 1)) : null;
  // Periode tempat saat ini: jangan hitung data dari tempat sebelumnya.
  if (opts.since) {
    const sinceDay = wibDay(new Date(opts.since * 1000));
    if (!start || sinceDay > start) start = sinceDay;
  }

  const rows = await db
    .select({
      day: dailyStats.day,
      src: dailyStats.src,
      visits: sql<number>`sum(${dailyStats.visits})`,
      reviewClicks: sql<number>`sum(${dailyStats.reviewClicks})`,
      feedbacks: sql<number>`sum(${dailyStats.feedbacks})`,
    })
    .from(dailyStats)
    .where(
      and(
        opts.unitId ? eq(dailyStats.unitId, opts.unitId) : undefined,
        start ? gte(dailyStats.day, start) : undefined,
      ),
    )
    .groupBy(dailyStats.day, dailyStats.src)
    .all();

  const totals = { visits: 0, visitsNfc: 0, visitsQr: 0, visitsDirect: 0, reviewClicks: 0, feedbacks: 0 };
  const byDay = new Map<string, { visits: number; reviewClicks: number; feedbacks: number }>();
  for (const r of rows) {
    totals.visits += r.visits;
    totals.reviewClicks += r.reviewClicks;
    totals.feedbacks += r.feedbacks;
    if (r.src === "nfc") totals.visitsNfc += r.visits;
    else if (r.src === "qr") totals.visitsQr += r.visits;
    else totals.visitsDirect += r.visits;
    const d = byDay.get(r.day) ?? { visits: 0, reviewClicks: 0, feedbacks: 0 };
    d.visits += r.visits; d.reviewClicks += r.reviewClicks; d.feedbacks += r.feedbacks;
    byDay.set(r.day, d);
  }

  let dayList: string[];
  if (days) dayList = Array.from({ length: days }, (_, i) => addDays(addDays(today, -(days - 1)), i));
  else dayList = [...byDay.keys()].sort();

  return {
    range,
    totals: { ...totals, ctr: totals.visits > 0 ? totals.reviewClicks / totals.visits : null },
    series: dayList.map((day) => ({ day, ...(byDay.get(day) ?? { visits: 0, reviewClicks: 0, feedbacks: 0 }) })),
  };
}
