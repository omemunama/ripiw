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
