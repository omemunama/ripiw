// Cakupan: satu kartu (unitId, dari sesi PIN) atau semua kartu (admin, tanpa unitId).
import { and, count, desc, eq, gte, lt, or, sql, type SQL } from "drizzle-orm";
import { schema, type Db } from "@ripiw/db";
import {
  FEEDBACK_PAGE_SIZE, BASIC_FEEDBACK_DAYS, OUTCOME_LABEL, SENTIMENTS, type FeedbackOutcome, type AnalyticsDto, type AnalyticsRange, type FeedbackDetailDto, type FeedbackDto,
  type FeedbackKind, type FeedbackPageDto, type FeedbackStatus, type FeedbackUpdate, type InsightStatsDto, type Priority, type Sentiment,
} from "@ripiw/shared";

const { units, feedback, feedbackHistory, dailyStats } = schema;

const nowSec = () => Math.floor(Date.now() / 1000);

/** Basic: hanya BASIC_FEEDBACK_DAYS hari terakhir. Plus aktif: tanpa batas. */
const visible = () => {
  const n = nowSec();
  return or(and(eq(units.plan, "plus"), gte(units.plusUntil, n)), gte(feedback.createdAt, n - BASIC_FEEDBACK_DAYS * 86400));
};

const COLS = {
  id: feedback.id, unitId: feedback.unitId, unitName: sql<string>`coalesce(${units.name}, ${units.slug})`, category: feedback.category,
  message: feedback.message, customerName: feedback.customerName, customerWa: feedback.customerWa,
  status: feedback.status, createdAt: feedback.createdAt, src: feedback.src, contactConsent: feedback.contactConsent,
  kind: feedback.kind, sentiment: feedback.sentiment, priority: feedback.priority, aiSummary: feedback.aiSummary,
  aiAction: feedback.aiAction, aiTags: feedback.aiTags, handledNote: feedback.handledNote, resolvedAt: feedback.resolvedAt,
  readAt: feedback.readAt, outcome: feedback.outcome,
};

function toDto(r: {
  id: string; unitId: string; unitName: string; category: string | null; message: string; customerName: string | null;
  customerWa: string | null; status: FeedbackStatus; createdAt: number; src: string | null; contactConsent: boolean;
  kind: string | null; sentiment: string | null; priority: string | null; aiSummary: string | null; aiAction: string | null;
  aiTags: string | null; handledNote: string | null; resolvedAt: number | null; readAt: number | null; outcome: string | null;
}): FeedbackDto {
  let tags: string[] = [];
  try { const t = r.aiTags ? JSON.parse(r.aiTags) : []; if (Array.isArray(t)) tags = t.filter((x) => typeof x === "string"); } catch { /* abaikan */ }
  return {
    ...r, src: (r.src as FeedbackDto["src"]) ?? null, kind: r.kind as FeedbackKind | null, sentiment: r.sentiment as Sentiment | null,
    priority: r.priority as Priority | null, aiTags: tags, outcome: r.outcome as FeedbackOutcome | null,
  };
}

export type FeedbackFilter = {
  unitId?: string; status?: FeedbackStatus; category?: string; kind?: string; priority?: string;
  since?: number | null; until?: number | null; limit?: number;
  /** "priority" (bawaan): belum selesai dulu, prioritas tinggi dulu. "recent": terbaru dulu. */
  order?: "priority" | "recent";
};

/** Syarat filter; `withStatus: false` dipakai untuk hitungan per status (chip) yang tidak ikut terfilter status. */
function filterWhere(opts: FeedbackFilter, withStatus = true) {
  return and(
    opts.unitId ? eq(feedback.unitId, opts.unitId) : undefined,
    withStatus && opts.status ? eq(feedback.status, opts.status) : undefined,
    opts.category ? eq(feedback.category, opts.category) : undefined,
    opts.kind ? eq(feedback.kind, opts.kind) : undefined,
    opts.priority ? eq(feedback.priority, opts.priority) : undefined,
    opts.since ? gte(feedback.createdAt, opts.since) : undefined,
    opts.until ? lt(feedback.createdAt, opts.until) : undefined,
    visible(),
  );
}

// Yang belum selesai di atas; di dalamnya prioritas tinggi lebih dulu, lalu terbaru.
// `id` sebagai penentu terakhir agar urutan tetap sama antarhalaman walau waktunya kembar.
const orderOf = (order: FeedbackFilter["order"]) =>
  order === "recent"
    ? [desc(feedback.createdAt), desc(feedback.id)]
    : [
        sql`(${feedback.status} = 'selesai')`,
        sql`case ${feedback.priority} when 'tinggi' then 0 when 'sedang' then 1 else 2 end`,
        desc(feedback.createdAt),
        desc(feedback.id),
      ];

export async function listFeedback(db: Db, opts: FeedbackFilter): Promise<FeedbackDto[]> {
  const rows = await db
    .select(COLS)
    .from(feedback)
    .innerJoin(units, eq(units.id, feedback.unitId))
    .where(filterWhere(opts))
    .orderBy(...orderOf(opts.order))
    .limit(opts.limit ?? 100)
    .all();
  return rows.map(toDto);
}

/** Satu halaman daftar masukan (FEEDBACK_PAGE_SIZE per halaman) beserta hitungan per status untuk chip. */
export async function listFeedbackPage(db: Db, opts: Omit<FeedbackFilter, "limit" | "order">, page: number): Promise<FeedbackPageDto> {
  const countRows = await db
    .select({ status: feedback.status, n: count() })
    .from(feedback)
    .innerJoin(units, eq(units.id, feedback.unitId))
    .where(filterWhere(opts, false))
    .groupBy(feedback.status)
    .all();
  const counts: Record<FeedbackStatus, number> = { baru: 0, diproses: 0, selesai: 0 };
  for (const r of countRows) counts[r.status] = r.n;
  const total = opts.status ? counts[opts.status] : counts.baru + counts.diproses + counts.selesai;
  const pages = Math.max(1, Math.ceil(total / FEEDBACK_PAGE_SIZE));
  const at = Math.min(Math.max(1, Math.floor(page) || 1), pages);
  const rows = total === 0 ? [] : await db
    .select(COLS)
    .from(feedback)
    .innerJoin(units, eq(units.id, feedback.unitId))
    .where(filterWhere(opts))
    .orderBy(...orderOf("priority"))
    .limit(FEEDBACK_PAGE_SIZE)
    .offset((at - 1) * FEEDBACK_PAGE_SIZE)
    .all();
  return { items: rows.map(toDto), total, page: at, pageSize: FEEDBACK_PAGE_SIZE, counts };
}

export async function getFeedbackDetail(db: Db, id: string, unitId?: string): Promise<FeedbackDetailDto | null> {
  const row = await db
    .select(COLS)
    .from(feedback)
    .innerJoin(units, eq(units.id, feedback.unitId))
    .where(and(eq(feedback.id, id), unitId ? eq(feedback.unitId, unitId) : undefined, visible()))
    .get();
  if (!row) return null;
  const history = await db
    .select({ status: feedbackHistory.status, note: feedbackHistory.note, actor: feedbackHistory.actor, createdAt: feedbackHistory.createdAt })
    .from(feedbackHistory)
    .where(eq(feedbackHistory.feedbackId, id))
    .orderBy(feedbackHistory.createdAt, feedbackHistory.id)
    .all();
  return { ...toDto(row), history };
}

/** Ubah penanganan/koreksi. Bila `unitId` diberikan, masukan harus milik kartu itu. Null = tidak ditemukan. */
export async function updateFeedback(
  db: Db, id: string, upd: FeedbackUpdate, actor: "merchant" | "admin", unitId?: string,
): Promise<FeedbackDetailDto | null> {
  const cur = await getFeedbackDetail(db, id, unitId);
  if (!cur) return null;
  const set: Partial<typeof feedback.$inferInsert> = {};
  if (upd.category) set.category = upd.category;
  if (upd.priority) set.priority = upd.priority;
  const stmts = [];
  // Dibaca dicatat terpisah dari status; hanya sesi merchant yang menandai (admin yang melihat tidak dihitung).
  if (actor === "merchant" && cur.readAt === null && (upd.read || upd.status || upd.contacted || upd.outcome)) set.readAt = nowSec();

  // Tombol WhatsApp ditekan: catat "sudah dihubungi"; masukan yang masih baru otomatis menjadi "ditangani".
  if (upd.contacted) {
    const st = upd.status ?? (cur.status === "baru" ? "diproses" : cur.status);
    set.status = st;
    if (st === "selesai" && cur.status !== "selesai") set.resolvedAt = nowSec();
    if (!upd.outcome && !cur.outcome) set.outcome = "dihubungi";
    stmts.push(db.insert(feedbackHistory).values({ feedbackId: id, status: st, note: "Sudah dihubungi via WhatsApp", actor }));
  }
  if (upd.status && !upd.contacted) {
    set.status = upd.status;
    set.resolvedAt = upd.status === "selesai" ? nowSec() : null;
  }
  if (upd.outcome) set.outcome = upd.outcome;
  if (upd.status && upd.note) set.handledNote = upd.note;
  if (!upd.contacted && (upd.status || upd.outcome)) {
    const note = [upd.outcome ? `Hasil: ${OUTCOME_LABEL[upd.outcome]}` : null, upd.note || null].filter(Boolean).join(" — ") || null;
    stmts.push(db.insert(feedbackHistory).values({ feedbackId: id, status: upd.status ?? cur.status, note, actor }));
  }
  if (Object.keys(set).length) stmts.push(db.update(feedback).set(set).where(eq(feedback.id, id)));
  if (stmts.length) await db.batch(stmts as [(typeof stmts)[0], ...typeof stmts]);
  return getFeedbackDetail(db, id, unitId);
}

/** Simpan hasil analisis AI (kategori hanya diisi bila pelanggan tidak memilih). */
export async function saveAnalysis(
  db: Db, id: string, a: { kind: string; sentiment: string; priority: string; category: string | null; summary: string; action: string; tags: string[] },
  hadCategory: boolean,
) {
  await db.update(feedback).set({
    kind: a.kind, sentiment: a.sentiment, priority: a.priority, aiSummary: a.summary, aiAction: a.action || null,
    aiTags: JSON.stringify(a.tags), analyzedAt: nowSec(), ...(!hadCategory && a.category ? { category: a.category } : {}),
  }).where(eq(feedback.id, id));
}

// ---- Statistik masukan ----
const countIf = (cond: SQL) => sql<number>`coalesce(sum(case when ${cond} then 1 else 0 end), 0)`;

async function windowStats(db: Db, unitId: string | undefined, from: number | null, to: number | null) {
  const w = and(
    unitId ? eq(feedback.unitId, unitId) : undefined,
    from ? gte(feedback.createdAt, from) : undefined,
    to ? lt(feedback.createdAt, to) : undefined,
    visible(),
  );
  const r = await db
    .select({
      total: count(),
      positif: countIf(sql`${feedback.sentiment} = 'positif'`),
      campuran: countIf(sql`${feedback.sentiment} = 'campuran'`),
      netral: countIf(sql`${feedback.sentiment} = 'netral'`),
      negatif: countIf(sql`${feedback.sentiment} = 'negatif'`),
      keluhan: countIf(sql`${feedback.kind} = 'keluhan'`),
      saran: countIf(sql`${feedback.kind} = 'saran'`),
      apresiasi: countIf(sql`${feedback.kind} = 'apresiasi'`),
      done: countIf(sql`${feedback.status} = 'selesai'`),
      resolved: countIf(sql`${feedback.kind} = 'keluhan' and ${feedback.status} = 'selesai'`),
      avgResolve: sql<number | null>`avg(case when ${feedback.kind} = 'keluhan' and ${feedback.status} = 'selesai' and ${feedback.resolvedAt} is not null then ${feedback.resolvedAt} - ${feedback.createdAt} end)`,
    })
    .from(feedback)
    .innerJoin(units, eq(units.id, feedback.unitId))
    .where(w)
    .get();
  const cats = await db
    .select({ category: sql<string>`coalesce(${feedback.category}, 'Lainnya')`, n: count() })
    .from(feedback)
    .innerJoin(units, eq(units.id, feedback.unitId))
    .where(and(w, eq(feedback.kind, "keluhan")))
    .groupBy(sql`coalesce(${feedback.category}, 'Lainnya')`)
    .orderBy(desc(count()))
    .all();
  return { r: r!, cats };
}

/** Statistik periode [from, now) dan pembanding periode sebelumnya yang sama panjang. */
export async function feedbackStats(db: Db, opts: { unitId?: string; from: number | null }): Promise<InsightStatsDto> {
  const now = nowSec();
  const { r, cats } = await windowStats(db, opts.unitId, opts.from, null);
  const analyzed = r.positif + r.campuran + r.netral + r.negatif;
  let prev: number | null = null;
  if (opts.from) {
    const p = (await windowStats(db, opts.unitId, opts.from - (now - opts.from), opts.from)).r;
    const pa = p.positif + p.campuran + p.netral + p.negatif;
    prev = pa > 0 ? p.positif / pa : null;
  }
  const vis = visible();
  const wl = await db
    .select({
      baru: countIf(sql`${feedback.status} = 'baru'`),
      diproses: countIf(sql`${feedback.status} = 'diproses'`),
      selesai: countIf(sql`${feedback.status} = 'selesai'`),
      unread: countIf(sql`${feedback.readAt} is null`),
      tinggiBaru: countIf(sql`${feedback.status} = 'baru' and ${feedback.priority} = 'tinggi'`),
    })
    .from(feedback)
    .innerJoin(units, eq(units.id, feedback.unitId))
    .where(and(opts.unitId ? eq(feedback.unitId, opts.unitId) : undefined, vis))
    .get();
  const sentiment = Object.fromEntries(SENTIMENTS.map((s) => [s, r[s]])) as Record<Sentiment, number>;
  return {
    total: r.total, sentiment, unanalyzed: r.total - analyzed,
    kinds: { keluhan: r.keluhan, saran: r.saran, apresiasi: r.apresiasi },
    positiveShare: analyzed > 0 ? r.positif / analyzed : null,
    prevPositiveShare: prev,
    complaints: { total: r.keluhan, resolved: r.resolved, avgResolveSeconds: r.avgResolve === null ? null : Math.round(r.avgResolve), byCategory: cats },
    byStatus: { baru: wl?.baru ?? 0, diproses: wl?.diproses ?? 0, selesai: wl?.selesai ?? 0 },
    unread: wl?.unread ?? 0,
    done: r.done,
    highPriorityNew: wl?.tinggiBaru ?? 0,
  };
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
