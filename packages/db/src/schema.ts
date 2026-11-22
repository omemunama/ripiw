import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
 * 1 baris = 1 kartu QR+NFC yang dicetak lebih dulu. `slug` adalah kode acak di URL (ripiw.id/{slug}).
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
    status: text("status", { enum: ["unclaimed", "active"] }).notNull().default("unclaimed"),
    name: text("name"), // nama tempat (dari Google Maps)
    placeId: text("place_id"),
    googleReviewUrl: text("google_review_url"),
    merchantName: text("merchant_name"), // nama pemilik/kontak, opsional
    waNumber: text("wa_number"), // format 62xxx tanpa plus
    logoKey: text("logo_key"), // kunci objek di R2
    plan: text("plan", { enum: ["free", "pro"] }).notNull().default("free"),
    proUntil: integer("pro_until"), // epoch detik; diisi admin saat menandai lunas
    active: integer("active", { mode: "boolean" }).notNull().default(true), // admin dapat menonaktifkan
    failedAttempts: integer("failed_attempts").notNull().default(0),
    lockedUntil: integer("locked_until"),
    batchId: text("batch_id"),
    createdAt: integer("created_at").notNull().default(now),
    activatedAt: integer("activated_at"),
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
    createdAt: integer("created_at").notNull().default(now),
  },
  (t) => [
    index("feedback_unit_created_idx").on(t.unitId, t.createdAt),
    index("feedback_ip_created_idx").on(t.ipHash, t.createdAt),
  ],
);
