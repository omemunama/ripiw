// Penghitung pemakaian AI per kartu per bulan (WIB) dan kuota paket.
import { and, desc, eq, sql } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import { PLAN_LIMITS, planOf, type AiUsageDto } from "@ripiw/shared";
import type { Meter } from "../ai";
import type { Unit } from "../env";

const { aiUsage, units } = schema;

export const wibMonth = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(d).slice(0, 7);

/** Tambah hitungan satu panggilan AI (upsert atomik). */
export const meterFor = (db: Db, unitId: string, kind: "feedback" | "report"): Meter => async (u) => {
  await db.insert(aiUsage).values({
    unitId, month: wibMonth(), kind, calls: 1, fails: u.ok ? 0 : 1, tokensIn: u.inTok, tokensOut: u.outTok,
  }).onConflictDoUpdate({
    target: [aiUsage.unitId, aiUsage.month, aiUsage.kind],
    set: {
      calls: sql`${aiUsage.calls} + 1`, fails: sql`${aiUsage.fails} + ${u.ok ? 0 : 1}`,
      tokensIn: sql`${aiUsage.tokensIn} + ${u.inTok}`, tokensOut: sql`${aiUsage.tokensOut} + ${u.outTok}`,
    },
  });
};

/** Jumlah analisis masukan yang BERHASIL bulan ini (terhitung ke kuota). Panggilan gagal tidak mengurangi kuota merchant. */
export async function aiUsedThisMonth(db: Db, unitId: string): Promise<number> {
  const r = await db.select({ n: sql<number>`${aiUsage.calls} - ${aiUsage.fails}` }).from(aiUsage)
    .where(and(eq(aiUsage.unitId, unitId), eq(aiUsage.month, wibMonth()), eq(aiUsage.kind, "feedback"))).get();
  return Math.max(0, r?.n ?? 0);
}

export const aiLimitFor = (unit: Pick<Unit, "plan" | "plusUntil">) => PLAN_LIMITS[planOf(unit)].aiPerMonth;

/** Masih boleh menganalisis satu masukan lagi bulan ini? */
export async function aiAllowed(db: Db, unit: Unit): Promise<boolean> {
  const limit = aiLimitFor(unit);
  if (limit <= 0) return false; // paket tanpa AI (Basic): lewati tanpa menyentuh DB
  return (await aiUsedThisMonth(db, unit.id)) < limit;
}

export type AiUsageSummary = AiUsageDto;

export async function adminAiUsage(db: Db, month = wibMonth()): Promise<AiUsageSummary> {
  const rows = await db.select({
    code: units.slug, name: units.name, plan: units.plan, plusUntil: units.plusUntil, kind: aiUsage.kind,
    calls: aiUsage.calls, fails: aiUsage.fails, tin: aiUsage.tokensIn, tout: aiUsage.tokensOut,
  }).from(aiUsage).innerJoin(units, eq(units.id, aiUsage.unitId)).where(eq(aiUsage.month, month)).orderBy(desc(aiUsage.calls)).all();
  const totals = { calls: 0, fails: 0, tokensIn: 0, tokensOut: 0, units: 0 };
  const byKind = { feedback: 0, report: 0 };
  const per = new Map<string, AiUsageSummary["top"][number]>();
  for (const r of rows) {
    totals.calls += r.calls; totals.fails += r.fails; totals.tokensIn += r.tin; totals.tokensOut += r.tout;
    byKind[r.kind] += r.calls;
    const cur = per.get(r.code) ?? { code: r.code, name: r.name, plan: planOf({ plan: r.plan, plusUntil: r.plusUntil }), calls: 0, fails: 0, tokensIn: 0, tokensOut: 0 };
    cur.calls += r.calls; cur.fails += r.fails; cur.tokensIn += r.tin; cur.tokensOut += r.tout;
    per.set(r.code, cur);
  }
  totals.units = per.size;
  return { month, totals, byKind, top: [...per.values()].sort((a, b) => b.calls - a.calls).slice(0, 10) };
}
