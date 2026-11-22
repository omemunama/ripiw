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

/** 1 unit = 1 slot QR+NFC (satuan langganan Rp50.000/tahun). */
export const units = sqliteTable(
  "units",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    logoKey: text("logo_key"), // kunci objek di R2
    googleReviewUrl: text("google_review_url"),
    waNumber: text("wa_number"), // format 62xxx tanpa plus
    plan: text("plan", { enum: ["free", "pro"] }).notNull().default("free"),
    proUntil: integer("pro_until"), // epoch detik
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: integer("created_at").notNull().default(now),
    updatedAt: integer("updated_at").notNull().default(now),
  },
  (t) => [index("units_user_idx").on(t.userId)],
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
