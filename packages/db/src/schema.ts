import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const now = sql`(unixepoch())`;

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name"),
  googleId: text("google_id").unique(),
  createdAt: integer("created_at").notNull().default(now),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(), // hash dari token sesi
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
});

/**
 * 1 baris = 1 kartu QR+NFC yang dicetak lebih dulu. `slug` adalah kode acak di URL (r.ripiw.id/{slug}).
 * Status "unclaimed" = belum diaktivasi (scan menampilkan halaman aktivasi).
 * Merchant tidak punya akun: akses lewat kode + PIN (pin_hash = HMAC(PIN) dengan pepper server).
 */
export const units = sqliteTable(
  "units",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    alias: text("alias").unique(), // nama login pilihan merchant (pengganti kode saat login); NULL = tidak ada
    pinHash: text("pin_hash").notNull().default(""), // kosong = belum ada PIN (admin harus membuat ulang)
    pinChangedAt: integer("pin_changed_at").notNull().default(0), // epoch detik; ikut tanda tangan sesi, jadi ganti PIN mencabut sesi lama
    status: text("status", { enum: ["unclaimed", "active"] }).notNull().default("unclaimed"),
    name: text("name"), // nama tempat (dari Google Maps)
    placeId: text("place_id"),
    googleReviewUrl: text("google_review_url"),
    merchantName: text("merchant_name"), // nama pemilik/kontak, opsional
    waNumber: text("wa_number"), // format 62xxx tanpa plus
    logoKey: text("logo_key"), // kunci objek di R2
    plan: text("plan", { enum: ["basic", "plus"] }).notNull().default("basic"),
    plusUntil: integer("plus_until"), // epoch detik; diisi admin saat menandai lunas
    trial: integer("trial", { mode: "boolean" }).notNull().default(false), // Plus dari uji coba (belum dibayar)
    active: integer("active", { mode: "boolean" }).notNull().default(true), // admin dapat menonaktifkan
    failedAttempts: integer("failed_attempts").notNull().default(0), // tidak dipakai lagi; kegagalan PIN kini dicatat di pin_failures
    lockedUntil: integer("locked_until"), // kunci tingkat kartu (terlalu banyak kegagalan dari banyak IP); kunci per IP dihitung dari pin_failures
    pinAlertAt: integer("pin_alert_at"), // kapan peringatan PIN salah terakhir dikirim ke Telegram (batas sekali per jam)
    batchId: text("batch_id"),
    // Notifikasi Telegram: chat_id terisi setelah merchant menekan Start di bot lewat tautan khusus.
    tgChatId: text("tg_chat_id"),
    notifySevere: integer("notify_severe", { mode: "boolean" }).notNull().default(true), // hanya keluhan berat (Plus tanpa notify_all)
    notifyAll: integer("notify_all", { mode: "boolean" }).notNull().default(false), // semua masukan baru
    notifyDaily: integer("notify_daily", { mode: "boolean" }).notNull().default(true), // laporan harian (Plus)
    notifyMonthly: integer("notify_monthly", { mode: "boolean" }).notNull().default(true), // tidak dipakai lagi (laporan bulanan dihentikan); belum dihapus agar tidak ada data hilang
    // Pengingat masa Plus berakhir yang sudah terkirim: 0 = belum ada, 1..4 = H-7, H-3, H-1, berakhir. Diulang dari 0 saat diperpanjang.
    renewalStage: integer("renewal_stage").notNull().default(0),
    createdAt: integer("created_at").notNull().default(now),
    activatedAt: integer("activated_at"),
    // Batas data yang boleh dilihat merchant (epoch detik): diisi saat kartu diserahkan ke toko lain, sehingga masukan,
    // statistik, laporan, permintaan, dan riwayat tempat sebelum waktu ini tidak tampil di dasbor pemilik baru. Admin tetap melihat semuanya.
    dataFrom: integer("data_from"),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [index("units_status_idx").on(t.status), index("units_batch_idx").on(t.batchId)],
);

/** Riwayat tempat per kartu: dicatat tiap aktivasi dan tiap ganti tempat (data lama tidak dihapus). */
export const cardPlaces = sqliteTable(
  "card_places",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    unitId: text("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    placeId: text("place_id"),
    placeName: text("place_name"),
    reviewUrl: text("review_url"),
    startedAt: integer("started_at").notNull().default(now),
    endedAt: integer("ended_at"),
  },
  (t) => [index("card_places_unit_idx").on(t.unitId, t.startedAt)],
);

/** Event mentah; dihapus berkala (retensi 30–90 hari) setelah diagregasi ke daily_stats. */
export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    unitId: text("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["visit", "click_google_review", "feedback_open"] }).notNull(),
    src: text("src", { enum: ["nfc", "qr", "direct"] }).notNull(),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("events_unit_created_idx").on(t.unitId, t.createdAt)],
);

/** Agregat harian per unit & sumber; tahan lama, dasar dasbor analitik. */
export const dailyStats = sqliteTable(
  "daily_stats",
  {
    unitId: text("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    day: text("day").notNull(), // YYYY-MM-DD (WIB)
    src: text("src", { enum: ["nfc", "qr", "direct"] }).notNull(),
    visits: integer("visits").notNull().default(0),
    reviewClicks: integer("review_clicks").notNull().default(0),
    feedbacks: integer("feedbacks").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.unitId, t.day, t.src] })],
);

export const feedback = sqliteTable(
  "feedback",
  {
    id: text("id").primaryKey(),
    unitId: text("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    category: text("category"),
    message: text("message").notNull(),
    customerName: text("customer_name"),
    customerWa: text("customer_wa"),
    ipHash: text("ip_hash"), // SHA-256(IP + salt), untuk rate limiting; bukan IP mentah
    status: text("status", { enum: ["baru", "diproses", "selesai"] }).notNull().default("baru"),
    src: text("src", { enum: ["nfc", "qr", "direct"] }), // sumber scan saat mengirim masukan
    contactConsent: integer("contact_consent", { mode: "boolean" }).notNull().default(false), // pelanggan mengizinkan dihubungi
    // Hasil analisis AI (nullable: belum dianalisis / gagal). kind: keluhan|saran|apresiasi;
    // sentiment: positif|campuran|netral|negatif; priority: tinggi|sedang|rendah (priority bisa dikoreksi merchant).
    kind: text("kind"),
    sentiment: text("sentiment"),
    priority: text("priority"),
    aiSummary: text("ai_summary"),
    aiAction: text("ai_action"),
    aiTags: text("ai_tags"), // JSON array string
    analyzedAt: integer("analyzed_at"),
    handledNote: text("handled_note"), // catatan penanganan terakhir
    resolvedAt: integer("resolved_at"),
    readAt: integer("read_at"), // pertama kali dibuka merchant; null = belum dibaca
    outcome: text("outcome", { enum: ["dihubungi", "diperbaiki", "tidak_perlu", "dicatat"] }), // hasil penanganan terakhir
    reportId: integer("report_id"), // laporan harian yang sudah mengolah masukan ini; null = belum, 0 = sebelum sistem laporan harian
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [
    index("feedback_report_idx").on(t.unitId, t.reportId),
    index("feedback_unit_created_idx").on(t.unitId, t.createdAt),
    index("feedback_ip_created_idx").on(t.ipHash, t.createdAt),
  ],
);

/** Riwayat perubahan status penanganan masukan. actor: system | merchant | admin. */
export const feedbackHistory = sqliteTable(
  "feedback_history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    feedbackId: text("feedback_id").notNull().references(() => feedback.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["baru", "diproses", "selesai"] }).notNull(),
    note: text("note"),
    actor: text("actor", { enum: ["system", "merchant", "admin"] }).notNull(),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("feedback_history_fb_idx").on(t.feedbackId, t.createdAt)],
);

/** Laporan AI mingguan/bulanan per kartu. periodStart = hari pertama jendela (YYYY-MM-DD, WIB). */
export const aiReports = sqliteTable(
  "ai_reports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    unitId: text("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    period: text("period", { enum: ["daily", "summary", "weekly", "monthly"] }).notNull(), // weekly/monthly = riwayat lama, tidak lagi dibuat
    rollupId: integer("rollup_id"), // laporan harian ber-AI yang sudah dirangkum ke laporan "summary" ini
    periodStart: text("period_start").notNull(),
    periodEnd: text("period_end").notNull(),
    feedbackCount: integer("feedback_count").notNull(),
    content: text("content").notNull(), // daily: { stats, ai? }; summary: { ai }; lama: { summary, strengths[], problems[], recommendations[] }
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [uniqueIndex("ai_reports_unique").on(t.unitId, t.period, t.periodStart)],
);

/** Penghitung pemakaian AI per kartu per bulan (month = YYYY-MM, WIB). kind: analisis masukan atau laporan. */
export const aiUsage = sqliteTable(
  "ai_usage",
  {
    unitId: text("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    month: text("month").notNull(),
    kind: text("kind", { enum: ["feedback", "report"] }).notNull(),
    calls: integer("calls").notNull().default(0),
    fails: integer("fails").notNull().default(0),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.unitId, t.month, t.kind] })],
);

/** Permintaan fitur dari merchant; percakapan dengan admin ada di feature_messages. */
export const featureRequests = sqliteTable(
  "feature_requests",
  {
    id: text("id").primaryKey(),
    unitId: text("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    status: text("status", { enum: ["baru", "dipertimbangkan", "direncanakan", "selesai", "ditolak"] }).notNull().default("baru"),
    unreadAdmin: integer("unread_admin", { mode: "boolean" }).notNull().default(true),
    unreadMerchant: integer("unread_merchant", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [index("feature_requests_unit_idx").on(t.unitId, t.updatedAt), index("feature_requests_updated_idx").on(t.updatedAt)],
);

export const featureMessages = sqliteTable(
  "feature_messages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    requestId: text("request_id").notNull().references(() => featureRequests.id, { onDelete: "cascade" }),
    sender: text("sender", { enum: ["merchant", "admin"] }).notNull(),
    body: text("body").notNull(),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("feature_messages_req_idx").on(t.requestId, t.createdAt)],
);

/** Kegagalan PIN per kartu dan IP (hash). Dasar kunci bergulir per IP dan per kartu; dihapus berkala oleh cron. */
export const pinFailures = sqliteTable(
  "pin_failures",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    unitId: text("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    ipHash: text("ip_hash").notNull(),
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [index("pin_failures_unit_idx").on(t.unitId, t.createdAt), index("pin_failures_ip_idx").on(t.unitId, t.ipHash, t.createdAt)],
);
