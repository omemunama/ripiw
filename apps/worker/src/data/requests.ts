// Permintaan fitur dari merchant dan percakapannya dengan admin.
import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import {
  REQUEST_LIMITS, type FeatureMessageDto, type FeatureRequestDetailDto, type FeatureRequestDto, type RequestStatus,
} from "@ripiw/shared";

const { featureRequests: fr, featureMessages: fm, units } = schema;
const nowSec = () => Math.floor(Date.now() / 1000);
type Viewer = "merchant" | "admin";

const lastMsg = (col: "sender" | "body") =>
  sql<string>`(select ${sql.raw(col === "sender" ? "sender" : "body")} from feature_messages m where m.request_id = ${fr.id} order by m.id desc limit 1)`;

const COLS = {
  id: fr.id, title: fr.title, status: fr.status, createdAt: fr.createdAt, updatedAt: fr.updatedAt,
  unreadAdmin: fr.unreadAdmin, unreadMerchant: fr.unreadMerchant,
  lastFrom: lastMsg("sender"), snippet: lastMsg("body"),
  unitCode: units.slug, unitName: units.name,
};

type Row = { id: string; title: string; status: RequestStatus; createdAt: number; updatedAt: number; unreadAdmin: boolean; unreadMerchant: boolean; lastFrom: string; snippet: string; unitCode: string; unitName: string | null };

const toDto = (r: Row, v: Viewer): FeatureRequestDto => ({
  id: r.id, title: r.title, status: r.status, createdAt: r.createdAt, updatedAt: r.updatedAt,
  unread: v === "admin" ? r.unreadAdmin : r.unreadMerchant,
  lastFrom: r.lastFrom === "admin" ? "admin" : "merchant",
  snippet: (r.snippet ?? "").replace(/\s+/g, " ").slice(0, 120),
  ...(v === "admin" ? { unitCode: r.unitCode, unitName: r.unitName } : {}),
});

export async function listRequests(db: Db, v: Viewer, opts: { unitId?: string; status?: RequestStatus; limit?: number } = {}): Promise<FeatureRequestDto[]> {
  const rows = await db.select(COLS).from(fr).innerJoin(units, eq(units.id, fr.unitId))
    .where(and(opts.unitId ? eq(fr.unitId, opts.unitId) : undefined, opts.status ? eq(fr.status, opts.status) : undefined))
    .orderBy(desc(fr.updatedAt)).limit(opts.limit ?? 100).all();
  return (rows as Row[]).map((r) => toDto(r, v));
}

/** Jumlah permintaan yang belum dibaca oleh `v`. */
export async function unreadRequests(db: Db, v: Viewer, unitId?: string): Promise<number> {
  const r = await db.select({ n: count() }).from(fr)
    .where(and(v === "admin" ? eq(fr.unreadAdmin, true) : eq(fr.unreadMerchant, true), unitId ? eq(fr.unitId, unitId) : undefined)).get();
  return r?.n ?? 0;
}

/** Detail + pesan. `markRead` menandai sudah dibaca oleh pihak yang membuka. unitId membatasi akses merchant. */
export async function getRequest(db: Db, id: string, v: Viewer, unitId?: string, markRead = true): Promise<FeatureRequestDetailDto | null> {
  const row = await db.select(COLS).from(fr).innerJoin(units, eq(units.id, fr.unitId))
    .where(and(eq(fr.id, id), unitId ? eq(fr.unitId, unitId) : undefined)).get();
  if (!row) return null;
  const msgs = await db.select().from(fm).where(eq(fm.requestId, id)).orderBy(fm.id).all();
  if (markRead) {
    await db.update(fr).set(v === "admin" ? { unreadAdmin: false } : { unreadMerchant: false }).where(eq(fr.id, id));
  }
  const dto = toDto(row as Row, v);
  return {
    ...dto, unread: false,
    messages: msgs.map((m): FeatureMessageDto => ({ id: m.id, from: m.sender, body: m.body, createdAt: m.createdAt })),
  };
}

export type CreateResult = { ok: true; id: string } | { ok: false; error: string };

export async function createRequest(db: Db, unitId: string, v: { title: string; body: string }): Promise<CreateResult> {
  const since = nowSec() - 86400;
  const n = (await db.select({ n: count() }).from(fr).where(and(eq(fr.unitId, unitId), gte(fr.createdAt, since))).get())?.n ?? 0;
  if (n >= REQUEST_LIMITS.newPerDay) return { ok: false, error: `Maksimal ${REQUEST_LIMITS.newPerDay} permintaan baru per hari. Coba lagi besok atau lanjutkan di percakapan yang sudah ada.` };
  const id = crypto.randomUUID();
  await db.batch([
    db.insert(fr).values({ id, unitId, title: v.title, status: "baru", unreadAdmin: true, unreadMerchant: false }),
    db.insert(fm).values({ requestId: id, sender: "merchant", body: v.body }),
  ]);
  return { ok: true, id };
}

/** Tambah pesan. Merchant dibatasi per hari/per percakapan; admin tidak. */
export async function addMessage(db: Db, id: string, from: Viewer, body: string, unitId?: string): Promise<CreateResult> {
  const req = await db.select().from(fr).where(and(eq(fr.id, id), unitId ? eq(fr.unitId, unitId) : undefined)).get();
  if (!req) return { ok: false, error: "not_found" };
  if (from === "merchant") {
    const thread = (await db.select({ n: count() }).from(fm).where(eq(fm.requestId, id)).get())?.n ?? 0;
    if (thread >= REQUEST_LIMITS.messagesPerThread) return { ok: false, error: "Percakapan ini sudah terlalu panjang. Buat permintaan baru." };
    const day = (await db.select({ n: count() }).from(fm).innerJoin(fr, eq(fr.id, fm.requestId))
      .where(and(eq(fr.unitId, req.unitId), eq(fm.sender, "merchant"), gte(fm.createdAt, nowSec() - 86400))).get())?.n ?? 0;
    if (day >= REQUEST_LIMITS.messagesPerDay) return { ok: false, error: "Terlalu banyak pesan hari ini. Coba lagi besok." };
  }
  const now = nowSec();
  await db.batch([
    db.insert(fm).values({ requestId: id, sender: from, body }),
    db.update(fr).set(from === "admin" ? { unreadMerchant: true, updatedAt: now } : { unreadAdmin: true, updatedAt: now }).where(eq(fr.id, id)),
  ]);
  return { ok: true, id };
}

export async function setRequestStatus(db: Db, id: string, status: RequestStatus): Promise<{ unitId: string; title: string; changed: boolean } | null> {
  const req = await db.select().from(fr).where(eq(fr.id, id)).get();
  if (!req) return null;
  if (req.status === status) return { unitId: req.unitId, title: req.title, changed: false };
  await db.update(fr).set({ status, unreadMerchant: true, updatedAt: nowSec() }).where(eq(fr.id, id));
  return { unitId: req.unitId, title: req.title, changed: true };
}

export async function requestUnit(db: Db, id: string) {
  const r = await db.select({ unit: units }).from(fr).innerJoin(units, eq(units.id, fr.unitId)).where(eq(fr.id, id)).get();
  return r?.unit ?? null;
}
