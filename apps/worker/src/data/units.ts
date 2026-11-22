// Lapisan akses data. Aturan: fungsi yang dipakai merchant WAJIB menerima `userId`
// dan memfilter dengannya (pengganti RLS). Fungsi publik hanya untuk halaman pelanggan.
import { and, eq, gt, sql } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import type { Source } from "@ripiw/shared";

const { units, events, dailyStats, feedback } = schema;

export type PublicUnit = typeof units.$inferSelect;

/** Unit publik untuk halaman pelanggan. Null jika tidak ada atau nonaktif. */
export async function getActiveUnitBySlug(db: Db, slug: string): Promise<PublicUnit | null> {
  const row = await db.select().from(units).where(and(eq(units.slug, slug), eq(units.active, true))).get();
  return row ?? null;
}

/** Pro yang sudah lewat masa aktif diperlakukan sebagai Free (logo kustom tidak ditampilkan). */
export const isPro = (u: PublicUnit, nowSec = Math.floor(Date.now() / 1000)) =>
  u.plan === "pro" && (u.proUntil ?? 0) > nowSec;

// ---- Merchant-scoped ----
export const listUnitsForUser = (db: Db, userId: string) =>
  db.select().from(units).where(eq(units.userId, userId)).all();

export const getUnitForUser = (db: Db, userId: string, unitId: string) =>
  db.select().from(units).where(and(eq(units.id, unitId), eq(units.userId, userId))).get();

// ---- Analitik ----
const wibDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date());

type EventType = "visit" | "click_google_review" | "feedback_open";

export async function recordEvent(db: Db, unitId: string, type: EventType, src: Source) {
  const day = wibDay();
  const inc =
    type === "visit"
      ? { visits: sql`${dailyStats.visits} + 1` }
      : type === "click_google_review"
        ? { reviewClicks: sql`${dailyStats.reviewClicks} + 1` }
        : { feedbacks: sql`${dailyStats.feedbacks} + 1` };
  const initial = {
    unitId, day, src,
    visits: type === "visit" ? 1 : 0,
    reviewClicks: type === "click_google_review" ? 1 : 0,
    feedbacks: type === "feedback_open" ? 1 : 0,
  };
  await db.batch([
    db.insert(events).values({ unitId, type, src }),
    db.insert(dailyStats).values(initial).onConflictDoUpdate({
      target: [dailyStats.unitId, dailyStats.day, dailyStats.src],
      set: inc,
    }),
  ]);
}

// ---- Masukan ----
export async function countRecentFeedbackByIp(db: Db, ipHash: string, windowSec: number) {
  const since = Math.floor(Date.now() / 1000) - windowSec;
  const r = await db
    .select({ n: sql<number>`count(*)` })
    .from(feedback)
    .where(and(eq(feedback.ipHash, ipHash), gt(feedback.createdAt, since)))
    .get();
  return r?.n ?? 0;
}

export async function insertFeedback(
  db: Db,
  v: { unitId: string; category?: string; message: string; customerName?: string; customerWa?: string; ipHash: string },
) {
  const id = crypto.randomUUID();
  await db.insert(feedback).values({ id, ...v });
  return id;
}
