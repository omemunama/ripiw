// Lapisan akses data kartu. Aturan: akses merchant selalu lewat sesi kartu (unit ditentukan dari
// cookie yang ditandatangani), akses admin lewat requireAdmin. Fungsi publik hanya untuk halaman pelanggan.
import { and, count, desc, eq, getTableColumns, gt, like, or, sql } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import {
  MAX_PIN_ATTEMPTS, PIN_ALERT_GAP_SECONDS, PIN_LOCK_SECONDS, PLAN_LIMITS, TRIAL_MONTHS, UNIT_PIN_MAX_FAILS, UNIT_PIN_WINDOW_SECONDS, generateCode, generatePin, lockedUntilByFailures, planOf, type AdminCardDto, type CardDto, type Source,
} from "@ripiw/shared";
import { aiUsedThisMonth } from "./usage";
import { hashPin, makeHmac, pepper, randomBytes, timingSafeEqual } from "../crypto";
import type { Bindings, Unit } from "../env";

const { units, events, dailyStats, feedback, cardPlaces, pinFailures, featureRequests } = schema;
export type PublicUnit = Unit;

const nowSec = () => Math.floor(Date.now() / 1000);
const addMonths = (sec: number, months: number) => {
  const d = new Date(sec * 1000);
  d.setUTCMonth(d.getUTCMonth() + months);
  return Math.floor(d.getTime() / 1000);
};

export const toCardDto = (u: Unit, aiUsed = 0): CardDto => ({
  code: u.slug, alias: u.alias, status: u.status, name: u.name, placeId: u.placeId, merchantName: u.merchantName,
  waNumber: u.waNumber, hasLogo: !!u.logoKey, logoVersion: u.updatedAt, plan: u.plan, plusUntil: u.plusUntil,
  trial: u.trial, effectivePlan: planOf(u), ai: { used: aiUsed, limit: PLAN_LIMITS[planOf(u)].aiPerMonth },
  active: u.active, activatedAt: u.activatedAt, tgConnected: !!u.tgChatId,
  notify: { severe: u.notifySevere, all: u.notifyAll, daily: u.notifyDaily },
});

/** CardDto lengkap dengan pemakaian AI bulan ini. */
export async function cardDto(db: Db, u: Unit): Promise<CardDto> {
  return toCardDto(u, await aiUsedThisMonth(db, u.id));
}

// ---- Publik ----
/** Kartu menurut kode (status apa pun). Null bila tidak ada. */
export async function getUnitBySlug(db: Db, slug: string): Promise<Unit | null> {
  return (await db.select().from(units).where(eq(units.slug, slug)).get()) ?? null;
}

/** Cari kartu dari kode ATAU nama login. Alias tidak boleh berbentuk kode, jadi tidak ambigu. */
export async function getUnitByLogin(db: Db, ident: string): Promise<Unit | null> {
  return (await db.select().from(units).where(or(eq(units.slug, ident), eq(units.alias, ident))).limit(1).get()) ?? null;
}

/** Nama login sudah dipakai kartu lain (sebagai alias) atau sama dengan kode kartu mana pun? */
export async function aliasTaken(db: Db, alias: string, exceptId: string): Promise<boolean> {
  const r = await db
    .select({ id: units.id })
    .from(units)
    .where(and(or(eq(units.alias, alias), eq(units.slug, alias)), sql`${units.id} != ${exceptId}`))
    .limit(1)
    .get();
  return !!r;
}

// ---- PIN ----
export type PinCheck = "ok" | "bad" | "locked" | "nopin";

/**
 * Konteks request untuk pemeriksaan PIN: `ipHash` memisahkan kunci per IP, `alert` dipanggil (paling sering sekali per jam
 * per kartu) saat kartu terkunci agar merchant diberi tahu.
 */
export type PinContext = { ipHash: string; alert: (unit: Unit) => void };

/**
 * Cek PIN dengan dua lapis kunci bergulir:
 * - per IP: MAX_PIN_ATTEMPTS kegagalan dalam PIN_LOCK_SECONDS mengunci IP itu saja pada kartu ini, jadi orang iseng
 *   tidak bisa mengunci pemilik yang mengakses dari tempat lain;
 * - per kartu: UNIT_PIN_MAX_FAILS kegagalan dari semua IP dalam UNIT_PIN_WINDOW_SECONDS mengunci seluruh kartu
 *   PIN_LOCK_SECONDS (batas terhadap tebakan dari banyak IP).
 */
export async function verifyPin(
  db: Db, env: Bindings, unit: Unit, pin: string, ctx: PinContext,
): Promise<{ result: PinCheck; remaining?: number; lockedUntil?: number }> {
  const now = nowSec();
  if (unit.lockedUntil && unit.lockedUntil > now) return { result: "locked", lockedUntil: unit.lockedUntil };
  if (!unit.pinHash) return { result: "nopin" };

  const mine = (await db.select({ at: pinFailures.createdAt }).from(pinFailures)
    .where(and(eq(pinFailures.unitId, unit.id), eq(pinFailures.ipHash, ctx.ipHash), gt(pinFailures.createdAt, now - PIN_LOCK_SECONDS)))
    .orderBy(desc(pinFailures.createdAt)).limit(MAX_PIN_ATTEMPTS).all()).map((r) => r.at);
  const ipLock = lockedUntilByFailures(mine, now, MAX_PIN_ATTEMPTS, PIN_LOCK_SECONDS);
  if (ipLock) return { result: "locked", lockedUntil: ipLock };

  if (timingSafeEqual(await hashPin(env, unit.slug, pin), unit.pinHash)) {
    if (mine.length) await db.delete(pinFailures).where(and(eq(pinFailures.unitId, unit.id), eq(pinFailures.ipHash, ctx.ipHash)));
    if (unit.lockedUntil) await db.update(units).set({ lockedUntil: null }).where(eq(units.id, unit.id));
    return { result: "ok" };
  }

  await db.insert(pinFailures).values({ unitId: unit.id, ipHash: ctx.ipHash, createdAt: now });
  const myTimes = [now, ...mine];
  const ipLocked = lockedUntilByFailures(myTimes, now, MAX_PIN_ATTEMPTS, PIN_LOCK_SECONDS);
  const unitTimes = (await db.select({ at: pinFailures.createdAt }).from(pinFailures)
    .where(and(eq(pinFailures.unitId, unit.id), gt(pinFailures.createdAt, now - UNIT_PIN_WINDOW_SECONDS)))
    .orderBy(desc(pinFailures.createdAt)).limit(UNIT_PIN_MAX_FAILS).all()).map((r) => r.at);
  const unitLocked = lockedUntilByFailures(unitTimes, now, UNIT_PIN_MAX_FAILS, UNIT_PIN_WINDOW_SECONDS) ? now + PIN_LOCK_SECONDS : null;
  if (unitLocked) await db.update(units).set({ lockedUntil: unitLocked }).where(eq(units.id, unit.id));

  const lockedUntil = Math.max(ipLocked ?? 0, unitLocked ?? 0);
  if (!lockedUntil) return { result: "bad", remaining: MAX_PIN_ATTEMPTS - myTimes.length };

  // Kartu baru terkunci: kabari merchant, paling sering sekali per jam (diklaim atomik agar tidak ganda).
  const claimed = await db.update(units).set({ pinAlertAt: now })
    .where(and(eq(units.id, unit.id), or(sql`${units.pinAlertAt} is null`, sql`${units.pinAlertAt} <= ${now - PIN_ALERT_GAP_SECONDS}`)))
    .returning({ id: units.id });
  if (claimed.length) ctx.alert(unit);
  return { result: "locked", lockedUntil };
}

// ---- Aktivasi & ganti tempat (riwayat dicatat, data lama tidak dihapus) ----
type Place = { placeId: string | null; name: string | null; reviewUrl: string };

export async function applyPlace(
  db: Db, unit: Unit, place: Place,
  extra: { merchantName?: string | null; waNumber?: string | null } = {},
) {
  const now = nowSec();
  // Jangan memakai ulang nama tempat lama bila tempat baru tidak diketahui namanya.
  const name = place.name ?? extra.merchantName ?? unit.merchantName ?? unit.slug;
  await db.batch([
    db.update(cardPlaces).set({ endedAt: now }).where(and(eq(cardPlaces.unitId, unit.id), sql`${cardPlaces.endedAt} is null`)),
    db.insert(cardPlaces).values({ unitId: unit.id, placeId: place.placeId, placeName: name, reviewUrl: place.reviewUrl, startedAt: now }),
    db.update(units).set({
      status: "active", name, placeId: place.placeId, googleReviewUrl: place.reviewUrl,
      activatedAt: unit.activatedAt ?? now, updatedAt: now,
      // Aktivasi pertama: Plus gratis selama masa uji coba (tidak diberikan lagi saat ganti tempat).
      ...(unit.activatedAt ? {} : { plan: "plus" as const, trial: true, plusUntil: addMonths(now, TRIAL_MONTHS), renewalStage: 0 }),
      ...(extra.merchantName ? { merchantName: extra.merchantName } : {}),
      ...(extra.waNumber ? { waNumber: extra.waNumber } : {}),
    }).where(eq(units.id, unit.id)),
  ]);
}

/** `alias`: undefined = tidak diubah, null = hapus. */
export async function updateSettings(
  db: Db, unitId: string, v: { merchantName: string | null; waNumber: string | null; alias?: string | null },
) {
  await db.update(units).set({ ...v, updatedAt: nowSec() }).where(eq(units.id, unitId));
}

/** Preferensi notifikasi Telegram. Sengaja tidak mengubah updated_at (dipakai sebagai versi logo). */
export async function setNotify(db: Db, unitId: string, p: { severe?: boolean; all?: boolean; daily?: boolean }) {
  const set: Partial<typeof units.$inferInsert> = {};
  if (p.severe !== undefined) set.notifySevere = p.severe;
  if (p.all !== undefined) set.notifyAll = p.all;
  if (p.daily !== undefined) set.notifyDaily = p.daily;
  if (Object.keys(set).length) await db.update(units).set(set).where(eq(units.id, unitId));
}

export async function disconnectTelegram(db: Db, unitId: string) {
  await db.update(units).set({ tgChatId: null }).where(eq(units.id, unitId));
}

/** Ganti PIN (pemanggil sudah memverifikasi PIN lama). */
export async function changePin(db: Db, env: Bindings, unit: Unit, newPin: string) {
  await db.update(units).set({ pinHash: await hashPin(env, unit.slug, newPin), pinChangedAt: nowSec(), failedAttempts: 0, lockedUntil: null, updatedAt: nowSec() }).where(eq(units.id, unit.id));
  await db.delete(pinFailures).where(eq(pinFailures.unitId, unit.id));
}

export async function setAlias(db: Db, unitId: string, alias: string | null) {
  await db.update(units).set({ alias, updatedAt: nowSec() }).where(eq(units.id, unitId));
}

export async function setLogoKey(db: Db, unitId: string, logoKey: string | null) {
  await db.update(units).set({ logoKey, updatedAt: nowSec() }).where(eq(units.id, unitId));
}

/** Awal periode tempat saat ini (epoch detik), atau null bila belum ada riwayat. */
export async function currentPeriodStart(db: Db, unitId: string): Promise<number | null> {
  const r = await db
    .select({ s: cardPlaces.startedAt })
    .from(cardPlaces)
    .where(and(eq(cardPlaces.unitId, unitId), sql`${cardPlaces.endedAt} is null`))
    .orderBy(desc(cardPlaces.startedAt))
    .get();
  return r?.s ?? null;
}

export const listPlaceHistory = (db: Db, unitId: string) =>
  db.select().from(cardPlaces).where(eq(cardPlaces.unitId, unitId)).orderBy(desc(cardPlaces.startedAt)).all();

// ---- Admin ----
/** Buat batch kartu: kode unik + PIN. PIN asli hanya dikembalikan di sini (tidak disimpan mentah). */
export async function createBatch(db: Db, env: Bindings, countWanted: number) {
  const hmac = await makeHmac(pepper(env));
  const batchId = `b${Date.now().toString(36)}`;
  const out: { code: string; pin: string }[] = [];
  const seen = new Set<string>();
  while (out.length < countWanted) {
    const need = countWanted - out.length;
    const candidates = new Set<string>();
    while (candidates.size < need) {
      const c = generateCode(randomBytes);
      if (!seen.has(c)) candidates.add(c);
    }
    const list = [...candidates];
    const taken = new Set<string>();
    for (let i = 0; i < list.length; i += 50) {
      const rows = await db.select({ slug: units.slug }).from(units).where(or(...list.slice(i, i + 50).map((c) => eq(units.slug, c))));
      rows.forEach((r) => taken.add(r.slug));
    }
    for (const c of list) {
      seen.add(c);
      if (!taken.has(c)) out.push({ code: c, pin: generatePin(randomBytes) });
    }
  }
  const rows = await Promise.all(
    out.map(async ({ code, pin }) => ({
      id: crypto.randomUUID(), slug: code, pinHash: await hmac(`pin:${code}:${pin}`), batchId,
    })),
  );
  const stmts = [];
  // D1 membatasi 100 parameter per query; tiap baris memakai ~10 parameter, jadi 8 baris per INSERT.
  for (let i = 0; i < rows.length; i += 8) stmts.push(db.insert(units).values(rows.slice(i, i + 8)));
  await db.batch(stmts as [(typeof stmts)[number], ...(typeof stmts)[number][]]);
  return { batchId, cards: out };
}

const statsSub = (db: Db) =>
  db
    .select({
      unitId: dailyStats.unitId,
      visits: sql<number>`sum(${dailyStats.visits})`.as("visits"),
      reviewClicks: sql<number>`sum(${dailyStats.reviewClicks})`.as("review_clicks"),
      feedbacks: sql<number>`sum(${dailyStats.feedbacks})`.as("feedbacks"),
    })
    .from(dailyStats)
    .groupBy(dailyStats.unitId)
    .as("s");

export async function listCardsAdmin(
  db: Db, opts: { status?: "unclaimed" | "active"; q?: string; batchId?: string; limit?: number; offset?: number },
): Promise<{ total: number; items: AdminCardDto[] }> {
  const s = statsSub(db);
  const q = opts.q?.trim().toLowerCase();
  const where = and(
    opts.status ? eq(units.status, opts.status) : undefined,
    opts.batchId ? eq(units.batchId, opts.batchId) : undefined,
    q ? or(like(units.slug, `%${q}%`), like(units.alias, `%${q}%`), like(sql`lower(${units.name})`, `%${q}%`), like(sql`lower(${units.merchantName})`, `%${q}%`)) : undefined,
  );
  const rows = await db
    .select({
      ...getTableColumns(units),
      visits: sql<number>`coalesce(${s.visits}, 0)`,
      reviewClicks: sql<number>`coalesce(${s.reviewClicks}, 0)`,
      feedbacks: sql<number>`coalesce(${s.feedbacks}, 0)`,
    })
    .from(units)
    .leftJoin(s, eq(s.unitId, units.id))
    .where(where)
    .orderBy(desc(units.createdAt), units.slug)
    .limit(opts.limit ?? 100)
    .offset(opts.offset ?? 0)
    .all();
  const t = await db.select({ n: count() }).from(units).where(where).get();
  return {
    total: t?.n ?? 0,
    items: rows.map((r) => ({
      ...toCardDto(r), createdAt: r.createdAt, batchId: r.batchId, hasPin: !!r.pinHash, lockedUntil: r.lockedUntil,
      visits: r.visits, reviewClicks: r.reviewClicks, feedbacks: r.feedbacks,
    })),
  };
}

export async function adminSummary(db: Db) {
  const rows = await db
    .select({ status: units.status, plan: units.plan, n: count() })
    .from(units)
    .groupBy(units.status, units.plan)
    .all();
  const sum = { total: 0, unclaimed: 0, active: 0, plus: 0 };
  for (const r of rows) {
    sum.total += r.n;
    if (r.status === "unclaimed") sum.unclaimed += r.n; else sum.active += r.n;
    if (r.plan === "plus") sum.plus += r.n;
  }
  return sum;
}

/** Tandai lunas: Plus selama `months` bulan, dihitung dari sekarang (atau dari sisa masa aktif bila perpanjangan). */
export async function markPaid(db: Db, unit: Unit, months: number) {
  const now = nowSec();
  const base = unit.plan === "plus" && (unit.plusUntil ?? 0) > now ? unit.plusUntil! : now;
  const plusUntil = addMonths(base, months);
  // renewalStage 0: pengingat masa Plus dimulai lagi untuk periode yang baru.
  await db.update(units).set({ plan: "plus", plusUntil, trial: false, renewalStage: 0, updatedAt: now }).where(eq(units.id, unit.id));
  return plusUntil;
}

export async function regeneratePin(db: Db, env: Bindings, unit: Unit) {
  const pin = generatePin(randomBytes);
  await db.update(units).set({ pinHash: await hashPin(env, unit.slug, pin), pinChangedAt: nowSec(), failedAttempts: 0, lockedUntil: null, updatedAt: nowSec() }).where(eq(units.id, unit.id));
  await db.delete(pinFailures).where(eq(pinFailures.unitId, unit.id)); // PIN baru membuka kunci semua IP
  return pin;
}

/**
 * Kembalikan kartu ke "belum diaktivasi" (data historis tetap tersimpan).
 * Plus uji coba dihapus (kartu kembali Basic; uji coba baru dimulai saat diaktivasi lagi).
 * Plus berbayar tetap melekat ke kartu.
 */
export async function resetCard(db: Db, unit: Unit) {
  const now = nowSec();
  const dropTrial = unit.trial ? { plan: "basic" as const, trial: false, plusUntil: null, renewalStage: 0 } : {};
  await db.batch([
    db.update(cardPlaces).set({ endedAt: now }).where(and(eq(cardPlaces.unitId, unit.id), sql`${cardPlaces.endedAt} is null`)),
    db.update(units).set({
      status: "unclaimed", name: null, placeId: null, googleReviewUrl: null, merchantName: null, waNumber: null,
      logoKey: null, activatedAt: null, ...dropTrial, updatedAt: now,
    }).where(eq(units.id, unit.id)),
  ]);
}

/**
 * Serahkan kartu ke toko lain: reset aktivasi + putus Telegram, hapus nama login, PIN baru, dan sembunyikan
 * semua data lama dari dasbor pemilik baru (`data_from`; admin tetap bisa melihatnya). Plus berbayar dipertahankan
 * hanya bila `keepPlus`. Mengembalikan PIN baru (hanya tampil sekali).
 */
export async function handoverCard(db: Db, env: Bindings, unit: Unit, keepPlus: boolean) {
  await resetCard(db, unit); // tempat, profil, logo, status; Plus uji coba dihapus
  const now = nowSec();
  const dropPlus = keepPlus && !unit.trial ? {} : { plan: "basic" as const, trial: false, plusUntil: null, renewalStage: 0 };
  await db.update(units).set({
    alias: null, tgChatId: null, notifySevere: true, notifyAll: false, notifyDaily: true, pinAlertAt: null,
    dataFrom: now, ...dropPlus, updatedAt: now,
  }).where(eq(units.id, unit.id));
  await db.update(featureRequests).set({ unreadMerchant: false }).where(eq(featureRequests.unitId, unit.id)); // balasan lama tidak jadi lencana di dasbor pemilik baru
  return regeneratePin(db, env, unit);
}

export async function setActive(db: Db, unitId: string, active: boolean) {
  await db.update(units).set({ active, updatedAt: nowSec() }).where(eq(units.id, unitId));
}

export const getUnitById = async (db: Db, id: string) =>
  (await db.select().from(units).where(eq(units.id, id)).get()) ?? null;

// ---- Analitik (pencatatan) ----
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

// ---- Masukan (pencatatan) ----
export async function countRecentFeedbackByIp(db: Db, ipHash: string, windowSec: number) {
  const r = await db
    .select({ n: sql<number>`count(*)` })
    .from(feedback)
    .where(and(eq(feedback.ipHash, ipHash), gt(feedback.createdAt, nowSec() - windowSec)))
    .get();
  return r?.n ?? 0;
}

export async function insertFeedback(
  db: Db,
  v: {
    unitId: string; category?: string; message: string; customerName?: string; customerWa?: string; ipHash: string;
    src: Source; contactConsent: boolean;
    /** 0 = masuk saat paket Basic: tidak ikut laporan harian (hanya masukan masa Plus yang dihitung). */
    reportId?: number | null;
  },
) {
  const id = crypto.randomUUID();
  await db.batch([
    db.insert(feedback).values({ id, ...v }),
    db.insert(schema.feedbackHistory).values({ feedbackId: id, status: "baru", actor: "system" }),
  ]);
  return id;
}
