import { z } from "zod";

/** Slug maks 32 karakter agar URL NFC (`https://ripiw.id/{slug}?src=nfc`) muat di NTAG213. */
export const SLUG_REGEX = /^[a-z0-9-]+$/;
export const SLUG_MAX_LENGTH = 32;

export const RESERVED_SLUGS = new Set([
  "api", "app", "dashboard", "admin", "login", "logout", "register", "static",
  "assets", "favicon.ico", "robots.txt", "sitemap.xml", "manifest.webmanifest",
  "sw.js", "health", "www", "help", "privacy", "terms",
]);

export const slugSchema = z
  .string()
  .min(3)
  .max(SLUG_MAX_LENGTH)
  .regex(SLUG_REGEX, "Hanya huruf kecil, angka, dan tanda hubung")
  .refine((s) => !RESERVED_SLUGS.has(s), "Slug ini tidak dapat digunakan");

export const sourceSchema = z.enum(["nfc", "qr", "direct"]);
export type Source = z.infer<typeof sourceSchema>;

export function parseSource(value: string | null | undefined): Source {
  const r = sourceSchema.safeParse(value);
  return r.success ? r.data : "direct";
}

export const FEEDBACK_CATEGORIES = ["Pelayanan", "Produk/Menu", "Kebersihan", "Lainnya"] as const;

export const feedbackInputSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES).optional(),
  message: z.string().trim().min(10, "Minimal 10 karakter").max(1000, "Maksimal 1.000 karakter"),
  customerName: z.string().trim().max(100).optional(),
  customerWa: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{8,15}$/, "Nomor WhatsApp tidak valid")
    .optional(),
});
export type FeedbackInput = z.infer<typeof feedbackInputSchema>;

/** Terima tautan pendek GBP atau Place ID; kembalikan URL tujuan ulasan, atau null jika tidak valid. */
export function resolveGoogleReviewUrl(input: string): string | null {
  const v = input.trim();
  if (/^https:\/\/g\.page\/r\/[A-Za-z0-9_-]+\/review\/?$/.test(v)) return v;
  if (/^[A-Za-z0-9_-]{20,}$/.test(v)) {
    return `https://search.google.com/local/writereview?placeid=${encodeURIComponent(v)}`;
  }
  return null;
}

/** Normalisasi nomor Indonesia ke format internasional tanpa plus (untuk wa.me). */
export function normalizeWa(input: string): string | null {
  const d = input.replace(/[\s-]/g, "");
  if (/^\+?62[0-9]{8,13}$/.test(d)) return d.replace(/^\+/, "");
  if (/^0[0-9]{8,13}$/.test(d)) return "62" + d.slice(1);
  return null;
}

export const nfcUrl = (origin: string, slug: string) => `${origin}/${slug}?src=nfc`;
export const qrUrl = (origin: string, slug: string) => `${origin}/${slug}?src=qr`;

// ---- Unit (QR+NFC) ----
export const MAX_FREE_UNITS = 1;
export const MAX_LOGO_BYTES = 512 * 1024; // hasil resize klien 256x256 jauh di bawah ini

export const unitCreateSchema = z.object({
  name: z.string().trim().min(2, "Minimal 2 karakter").max(80),
  slug: slugSchema,
  googleReview: z.string().trim().max(300).optional().default(""),
  waNumber: z.string().trim().max(20).optional().default(""),
});
export const unitUpdateSchema = z.object({
  name: z.string().trim().min(2, "Minimal 2 karakter").max(80),
  googleReview: z.string().trim().max(300).optional().default(""),
  waNumber: z.string().trim().max(20).optional().default(""),
  active: z.boolean().optional(),
});
export type UnitCreateInput = z.infer<typeof unitCreateSchema>;
export type UnitUpdateInput = z.infer<typeof unitUpdateSchema>;

/** Bentuk unit yang dikirim API ke PWA. */
export type UnitDto = {
  id: string;
  slug: string;
  name: string;
  hasLogo: boolean;
  logoVersion: number;
  googleReviewUrl: string | null;
  waNumber: string | null;
  plan: "free" | "pro";
  proUntil: number | null;
  active: boolean;
  createdAt: number;
};

/** Deteksi tipe gambar dari magic bytes (jangan percaya header Content-Type). */
export function detectImageType(b: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (
    b.length >= 12 &&
    String.fromCharCode(b[0]!, b[1]!, b[2]!, b[3]!) === "RIFF" &&
    String.fromCharCode(b[8]!, b[9]!, b[10]!, b[11]!) === "WEBP"
  ) return "image/webp";
  return null;
}

// ---- Masukan & analitik ----
export const FEEDBACK_STATUSES = ["baru", "diproses", "selesai"] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];
export const feedbackStatusSchema = z.object({ status: z.enum(FEEDBACK_STATUSES) });

/** Riwayat masukan paket Free dibatasi 7 hari (FR-10). */
export const FREE_FEEDBACK_DAYS = 7;

export type FeedbackDto = {
  id: string;
  unitId: string;
  unitName: string;
  category: string | null;
  message: string;
  customerName: string | null;
  customerWa: string | null;
  status: FeedbackStatus;
  createdAt: number;
};

export const ANALYTICS_RANGES = ["7d", "30d", "all"] as const;
export type AnalyticsRange = (typeof ANALYTICS_RANGES)[number];

export type AnalyticsDto = {
  range: AnalyticsRange;
  totals: {
    visits: number;
    visitsNfc: number;
    visitsQr: number;
    visitsDirect: number;
    reviewClicks: number;
    feedbacks: number;
    /** reviewClicks / visits, 0..1; null bila belum ada kunjungan */
    ctr: number | null;
  };
  /** Satu entri per hari (WIB); untuk 7d/30d hari kosong diisi 0. */
  series: { day: string; visits: number; reviewClicks: number; feedbacks: number }[];
};
