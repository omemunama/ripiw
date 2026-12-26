import { z } from "zod";

export * from "./design";

/** Slug maks 32 karakter agar URL NFC (`https://r.ripiw.id/{slug}?src=nfc`) muat di NTAG213. */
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

export const FEEDBACK_CATEGORIES = ["Pelayanan", "Produk/Menu", "Kebersihan", "Waktu tunggu", "Lainnya"] as const;

export const feedbackInputSchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES).optional(),
  message: z.string().trim().min(10, "Minimal 10 karakter").max(1000, "Maksimal 1.000 karakter"),
  customerName: z.string().trim().max(100).optional(),
  customerWa: z
    .string()
    .trim()
    .regex(/^\+?[0-9]{8,15}$/, "Nomor WhatsApp tidak valid")
    .optional(),
  /** Pelanggan mengizinkan toko menghubungi lewat WhatsApp. */
  contactConsent: z.boolean().optional().default(false),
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

// ---- Kartu pra-cetak (kode + PIN) ----
export const MAX_LOGO_BYTES = 512 * 1024; // hasil resize klien 256x256 jauh di bawah ini

/** Alfabet kode kartu: tanpa i, l, o, 0, 1 agar tidak ambigu saat diketik dari kartu. */
export const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const CODE_LENGTH = 6;
export const PIN_LENGTH = 6;
export const MAX_PIN_ATTEMPTS = 5;
export const PIN_LOCK_SECONDS = 30 * 60;
/** Batas per kartu dari semua IP: kegagalan PIN dalam jendela ini mengunci seluruh kartu PIN_LOCK_SECONDS. */
export const UNIT_PIN_MAX_FAILS = 20;
export const UNIT_PIN_WINDOW_SECONDS = 60 * 60;
/** Peringatan Telegram soal PIN salah paling sering sekali per jam per kartu. */
export const PIN_ALERT_GAP_SECONDS = 60 * 60;

/**
 * Kunci bergulir berdasarkan waktu kegagalan (epoch detik): terkunci bila ada >= `max` kegagalan dalam `windowSec` terakhir,
 * sampai kegagalan ke-`max` yang terbaru keluar dari jendela. Mengembalikan waktu buka kunci, atau null bila tidak terkunci.
 */
export function lockedUntilByFailures(times: number[], now: number, max: number, windowSec: number): number | null {
  const recent = times.filter((t) => t > now - windowSec).sort((a, b) => b - a);
  if (recent.length < max) return null;
  const until = recent[max - 1]! + windowSec;
  return until > now ? until : null;
}

/** Ambil karakter acak tanpa bias (rejection sampling). `rand(n)` harus mengembalikan n byte acak kriptografis. */
function pick(rand: (n: number) => Uint8Array, count: number, alphabet: string): string {
  const limit = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < count) {
    for (const b of rand(count * 2)) {
      if (b < limit && out.length < count) out += alphabet[b % alphabet.length];
    }
  }
  return out;
}
export const generateCode = (rand: (n: number) => Uint8Array) => pick(rand, CODE_LENGTH, CODE_ALPHABET);
export const generatePin = (rand: (n: number) => Uint8Array) => pick(rand, PIN_LENGTH, "0123456789");

export const codeSchema = z.string().trim().toLowerCase().regex(new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`), "Kode tidak valid");
export const pinSchema = z.string().trim().regex(new RegExp(`^[0-9]{${PIN_LENGTH}}$`), `PIN harus ${PIN_LENGTH} angka`);

export const activationSchema = z.object({
  mapsUrl: z.string().trim().min(5, "Tempel tautan Google Maps tempat Anda").max(2000),
  pin: pinSchema,
  merchantName: z.string().trim().max(100).optional().default(""),
  waNumber: z.string().trim().max(20).optional().default(""),
});
export const ALIAS_MIN = 3;
export const ALIAS_MAX = 32;
/** Nama login: huruf kecil/angka/tanda hubung. Tidak boleh berbentuk kode kartu (6 karakter dari alfabet kode) agar login tidak ambigu. */
export const aliasSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(ALIAS_MIN, `Minimal ${ALIAS_MIN} karakter`)
  .max(ALIAS_MAX, `Maksimal ${ALIAS_MAX} karakter`)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Hanya huruf kecil, angka, dan tanda hubung (tidak di awal/akhir)")
  .refine((a) => !RESERVED_SLUGS.has(a), "Nama ini tidak dapat digunakan")
  .refine((a) => !new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`).test(a), "Nama tidak boleh berupa 6 karakter acak seperti kode kartu");

/** Login: kode kartu ATAU nama login (alias). */
export const loginSchema = z.object({
  login: z.string().trim().toLowerCase().min(3, "Isi kode atau nama login").max(ALIAS_MAX).regex(/^[a-z0-9-]+$/, "Kode atau nama login tidak valid"),
  pin: pinSchema,
});
export const changePlaceSchema = z.object({ mapsUrl: z.string().trim().min(5).max(2000), pin: pinSchema });
export const cardSettingsSchema = z.object({
  merchantName: z.string().trim().max(100).optional().default(""),
  waNumber: z.string().trim().max(20).optional().default(""),
  /** Kosong = hapus nama login. Tidak dikirim = tidak diubah. */
  alias: z.string().trim().max(ALIAS_MAX).optional(),
});
export const changePinSchema = z.object({ currentPin: pinSchema, newPin: pinSchema }).refine((v) => v.currentPin !== v.newPin, {
  message: "PIN baru harus berbeda", path: ["newPin"],
});
export const notifySchema = z.object({
  severe: z.boolean().optional(), all: z.boolean().optional(), daily: z.boolean().optional(),
});
/** severe: hanya keluhan berat (Plus tanpa "semua"); all: setiap masukan baru; daily: laporan harian (Plus). */
export type NotifyPrefs = { severe: boolean; all: boolean; daily: boolean };
export const batchSchema = z.object({ count: z.number().int().min(1).max(100) });
export const paidSchema = z.object({ months: z.number().int().min(1).max(36) });

// ---- Place ID dari URL Google Maps ----
/**
 * Place ID (ChIJ...) = base64url( 0A 12 09 <fid1 little-endian 8B> 11 <fid2 little-endian 8B> ),
 * dengan fid = pasangan hex "0x…:0x…" yang ada di URL Maps (`!1s0x…:0x…` atau `ftid=`).
 * Diverifikasi: hasilnya membuka tempat yang sama di Google Maps.
 */
export function fidToPlaceId(h1: string, h2: string): string {
  const le = (h: string) => {
    let v = BigInt(h);
    const out: number[] = [];
    for (let i = 0; i < 8; i++) { out.push(Number(v & 0xffn)); v >>= 8n; }
    return out;
  };
  const bytes = Uint8Array.from([0x0a, 0x12, 0x09, ...le(h1), 0x11, ...le(h2)]);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const PLACE_ID_RE = /^ChIJ[A-Za-z0-9_-]{20,}$/;

/** Ekstrak Place ID dan nama tempat dari URL Maps panjang (tanpa jaringan). */
export function parseMapsUrl(raw: string): { placeId: string | null; name: string | null } {
  const input = raw.trim();
  if (PLACE_ID_RE.test(input)) return { placeId: input, name: null };

  let text = input;
  try { text = decodeURIComponent(input); } catch { /* biarkan apa adanya */ }

  let placeId: string | null = null;
  const direct = text.match(/!19s(ChIJ[A-Za-z0-9_-]+)/) ?? text.match(/(?:place_?id[:=]|query_place_id=)(ChIJ[A-Za-z0-9_-]+)/i);
  if (direct?.[1]) placeId = direct[1];
  if (!placeId) {
    const fid = text.match(/(0x[0-9a-f]{1,16}):(0x[0-9a-f]{1,16})/i);
    if (fid?.[1] && fid[2]) placeId = fidToPlaceId(fid[1], fid[2]);
  }

  let name: string | null = null;
  const nm = text.match(/\/maps\/place\/([^/@?]+)/);
  if (nm?.[1]) name = nm[1].replace(/\+/g, " ").trim() || null;
  if (!name) {
    // bentuk ?q=<plus code> <NAMA>, <alamat>… (hasil alihan tautan pendek)
    const q = input.match(/[?&]q=([^&]+)/)?.[1];
    if (q) {
      let t = q;
      try { t = decodeURIComponent(q); } catch { /* biarkan */ }
      t = t.replace(/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3}\+/i, "").replace(/\+/g, " ");
      const first = t.split(",")[0]?.trim();
      if (first && !/^-?\d+(\.\d+)?\s*-?\d/.test(first)) name = first;
    }
  }
  return { placeId, name };
}

/** Host yang boleh dibuka server untuk mengikuti tautan pendek (mencegah SSRF). */
export function mapsHostKind(urlStr: string): "short" | "long" | null {
  let u: URL;
  try { u = new URL(urlStr); } catch { return null; }
  if (u.protocol !== "https:") return null;
  const h = u.hostname.toLowerCase();
  if (h === "maps.app.goo.gl" || (h === "goo.gl" && u.pathname.startsWith("/maps"))) return "short";
  if (h === "maps.google.com") return "long"; // tautan pendek mengalihkan ke maps.google.com?q=… (tanpa /maps)
  if (/^(www\.)?google\.(com|co\.id)$/.test(h)) return u.pathname.startsWith("/maps") ? "long" : null;
  return null;
}

/** Bentuk data kartu untuk merchant (tanpa rahasia). */
export type CardDto = {
  code: string;
  alias: string | null;
  status: "unclaimed" | "active";
  name: string | null;
  placeId: string | null;
  merchantName: string | null;
  waNumber: string | null;
  hasLogo: boolean;
  logoVersion: number;
  plan: "basic" | "plus";
  plusUntil: number | null;
  /** Plus berasal dari uji coba gratis (belum pernah dibayar). */
  trial: boolean;
  /** Paket efektif saat ini (Plus yang sudah kedaluwarsa = basic). */
  effectivePlan: PlanKey;
  /** Pemakaian analisis AI bulan ini dan batasnya. */
  ai: { used: number; limit: number };
  active: boolean;
  activatedAt: number | null;
  /** Telegram sudah terhubung (chat_id tersimpan). */
  tgConnected: boolean;
  notify: NotifyPrefs;
};

/** Baris untuk admin: CardDto + info operasional. */
export type AdminCardDto = CardDto & {
  createdAt: number;
  batchId: string | null;
  hasPin: boolean;
  lockedUntil: number | null;
  visits: number;
  reviewClicks: number;
  feedbacks: number;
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
export const FEEDBACK_KINDS = ["keluhan", "saran", "apresiasi"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];
export const SENTIMENTS = ["positif", "campuran", "netral", "negatif"] as const;
export type Sentiment = (typeof SENTIMENTS)[number];
export const PRIORITIES = ["tinggi", "sedang", "rendah"] as const;
export type Priority = (typeof PRIORITIES)[number];

/** Hasil penanganan (sekali ketuk). */
export const FEEDBACK_OUTCOMES = ["dihubungi", "diperbaiki", "tidak_perlu", "dicatat"] as const;
export type FeedbackOutcome = (typeof FEEDBACK_OUTCOMES)[number];
export const OUTCOME_LABEL: Record<FeedbackOutcome, string> = {
  dihubungi: "Sudah dihubungi", diperbaiki: "Sudah diperbaiki", tidak_perlu: "Tidak perlu tindakan", dicatat: "Dicatat untuk perbaikan",
};

/** Teks awal WhatsApp ke pelanggan yang mengizinkan dihubungi. Sopan, tanpa isi masukan, tanpa menyinggung ulasan Google. */
export function contactMessage(o: { customerName: string | null; unitName: string; category: string | null }): string {
  const sapa = o.customerName ? `Halo Kak ${o.customerName}` : "Halo Kak";
  const topik = o.category ? ` tentang ${o.category.toLowerCase()}` : "";
  return `${sapa}, kami dari ${o.unitName}. Terima kasih sudah memberi masukan${topik}. Kami ingin memahami lebih jauh dan membantu menyelesaikannya. Boleh ceritakan lebih detail?`;
}
export const whatsappUrl = (wa: string, text: string) => `https://wa.me/${wa}?text=${encodeURIComponent(text)}`;

export const feedbackStatusSchema = z.object({ status: z.enum(FEEDBACK_STATUSES) });
/** Perubahan penanganan: status (catatan opsional), koreksi kategori/prioritas. */
export const feedbackUpdateSchema = z
  .object({
    status: z.enum(FEEDBACK_STATUSES).optional(),
    note: z.string().trim().max(500, "Maksimal 500 karakter").optional(),
    category: z.enum(FEEDBACK_CATEGORIES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    outcome: z.enum(FEEDBACK_OUTCOMES).optional(),
    /** Merchant membuka masukan: tandai sudah dibaca (tanpa mengubah status). */
    read: z.literal(true).optional(),
    /** Merchant menekan tombol WhatsApp: catat "sudah dihubungi". */
    contacted: z.literal(true).optional(),
  })
  .refine((v) => v.status || v.category || v.priority || v.outcome || v.read || v.contacted, { message: "Tidak ada perubahan", path: ["form"] });
export type FeedbackUpdate = z.infer<typeof feedbackUpdateSchema>;

/** Riwayat masukan paket Basic dibatasi 7 hari (sempat 3 hari; dikembalikan ke 7 supaya sempat dibaca sekali seminggu). */
export const BASIC_FEEDBACK_DAYS = 7;

/** Plus gratis untuk kartu yang baru diaktivasi. */
export const TRIAL_MONTHS = 1;
/** Harga acuan (rupiah) untuk teks di aplikasi; pembayaran lewat Lynk.id, aktivasi tetap manual oleh admin. */
export const PLUS_PRICE_IDR = 10000;
/** Produk perpanjangan Plus di Lynk.id. Pembeli menulis kode kartu di catatan pesanan. */
export const PLUS_RENEW_URL = "https://lynk.id/ripiw/x1rlzyer4gm9";

/** WhatsApp admin ripiw.id (format internasional tanpa "+"), sama dengan yang tampil di ripiw.id. */
export const ADMIN_WA = "6285284555235";

/**
 * Batas per paket. Halaman pelanggan (scan, review, form masukan) TIDAK pernah dibatasi:
 * kartu tercetak harus selalu berfungsi dan tidak boleh menahan pelanggan dari Google.
 * aiPerMonth: jumlah analisis masukan oleh AI per bulan kalender WIB (masukan tetap tersimpan walau tanpa analisis).
 * Basic tidak memakai AI sama sekali (0), tetapi tetap dikabari lewat Telegram untuk setiap masukan; Plus memakai AI
 * untuk memilah, memberi prioritas, dan meringkas.
 */
export const PLAN_LIMITS = {
  basic: { historyDays: BASIC_FEEDBACK_DAYS, aiPerMonth: 0, reports: false, notifyAll: true, rangeDays: null as number | null },
  plus: { historyDays: null as number | null, aiPerMonth: 300, reports: true, notifyAll: true, rangeDays: null as number | null },
} as const;
export type PlanKey = keyof typeof PLAN_LIMITS;

/**
 * Perlu mengabari merchant lewat Telegram untuk masukan baru?
 * - Basic (tanpa AI): setiap masukan, tanpa dipilah; cukup salah satu pilihan notifikasi aktif.
 * - Plus: semua masukan bila "semua" aktif; bila hanya "keluhan berat", kirim saat AI menilai prioritas tinggi
 *   atau saat masukan belum bisa dianalisis (AI gagal/kuota habis), agar tidak ada keluhan yang lolos.
 */
export function shouldNotifyFeedback(o: { plan: PlanKey; notifyAll: boolean; notifySevere: boolean; analyzed: boolean; priority: string | null }): boolean {
  if (o.plan === "basic") return o.notifyAll || o.notifySevere;
  if (o.notifyAll) return true;
  if (!o.notifySevere) return false;
  return !o.analyzed || o.priority === "tinggi";
}

export type AiUsageDto = {
  month: string;
  totals: { calls: number; fails: number; tokensIn: number; tokensOut: number; units: number };
  byKind: { feedback: number; report: number };
  top: { code: string; name: string | null; plan: PlanKey; calls: number; fails: number; tokensIn: number; tokensOut: number }[];
};

/** Plus hanya bila plan "plus" dan belum lewat masa berlakunya. */
export const isPlusActive = (u: { plan: string; plusUntil: number | null }, nowSec = Math.floor(Date.now() / 1000)) =>
  u.plan === "plus" && (u.plusUntil ?? 0) >= nowSec;
export const planOf = (u: { plan: string; plusUntil: number | null }, nowSec?: number): PlanKey => (isPlusActive(u, nowSec) ? "plus" : "basic");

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
  src: Source | null;
  contactConsent: boolean;
  kind: FeedbackKind | null;
  sentiment: Sentiment | null;
  priority: Priority | null;
  aiSummary: string | null;
  aiAction: string | null;
  aiTags: string[];
  handledNote: string | null;
  resolvedAt: number | null;
  /** Kapan merchant pertama kali membuka masukan ini; null = belum dibaca. */
  readAt: number | null;
  outcome: FeedbackOutcome | null;
};

/** Daftar masukan dibagi per halaman; hitungan status mengikuti filter lain tetapi tidak dibatasi halaman. */
export const FEEDBACK_PAGE_SIZE = 10;
export type FeedbackPageDto = {
  items: FeedbackDto[];
  /** Jumlah masukan yang cocok dengan seluruh filter (semua halaman). */
  total: number;
  page: number;
  pageSize: number;
  /** Per status, dengan filter lain (jenis, kategori, prioritas, periode) tetapi tanpa filter status. */
  counts: Record<FeedbackStatus, number>;
};

export type FeedbackHistoryDto = { status: FeedbackStatus; note: string | null; actor: "system" | "merchant" | "admin"; createdAt: number };
export type FeedbackDetailDto = FeedbackDto & { history: FeedbackHistoryDto[] };

/** Statistik masukan untuk beranda dan analitik. Persentase 0..1, null bila belum ada data. */
export type InsightStatsDto = {
  total: number;
  sentiment: Record<Sentiment, number>;
  unanalyzed: number;
  kinds: Record<FeedbackKind, number>;
  positiveShare: number | null;
  /** Pangsa positif periode sebelumnya yang sama panjang (untuk selisih); null bila tak ada. */
  prevPositiveShare: number | null;
  complaints: { total: number; resolved: number; avgResolveSeconds: number | null; byCategory: { category: string; n: number }[] };
  byStatus: Record<FeedbackStatus, number>;
  /** Masukan yang belum pernah dibuka merchant. */
  unread: number;
  /** Masukan berstatus selesai dalam jendela statistik yang sama dengan `total` (bukan seluruh antrean). */
  done: number;
  highPriorityNew: number;
};

/**
 * Laporan Plus. "daily": statistik satu hari (WIB), plus rangkuman AI bila ada cukup masukan yang belum diolah.
 * "summary": rangkuman dari ROLLUP_EVERY laporan harian yang berisi rangkuman AI (rentang tanggalnya ikut volume masukan).
 */
export const REPORT_MIN_FEEDBACK = 5;
export const REPORT_MAX_FEEDBACK = 30;
export const ROLLUP_EVERY = 7;

/** Berapa masukan yang diolah AI dalam satu laporan: 0 bila belum cukup, selebihnya menunggu laporan berikutnya. */
export const reportBatchSize = (pending: number) => (pending >= REPORT_MIN_FEEDBACK ? Math.min(pending, REPORT_MAX_FEEDBACK) : 0);

export type ReportStatsDto = { visits: number; visitsNfc: number; visitsQr: number; visitsDirect: number; reviewClicks: number; feedbacks: number };
export type ReportAiDto = { summary: string; strengths: string[]; problems: string[]; recommendations: string[] };
export type AiReportDto = {
  id: number;
  period: "daily" | "summary";
  periodStart: string;
  periodEnd: string;
  /** Jumlah masukan yang diolah AI dalam laporan ini (0 bila tanpa bagian AI). */
  feedbackCount: number;
  createdAt: number;
  stats: ReportStatsDto | null;
  ai: ReportAiDto | null;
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


// ---- Permintaan fitur (merchant -> admin/pengembang) ----
export const REQUEST_STATUSES = ["baru", "dipertimbangkan", "direncanakan", "selesai", "ditolak"] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];
export const requestCreateSchema = z.object({
  title: z.string().trim().min(5, "Judul minimal 5 karakter").max(100, "Judul maksimal 100 karakter"),
  body: z.string().trim().min(10, "Jelaskan kebutuhan minimal 10 karakter").max(1500, "Maksimal 1.500 karakter"),
});
export const requestMessageSchema = z.object({ body: z.string().trim().min(1, "Pesan tidak boleh kosong").max(1500, "Maksimal 1.500 karakter") });
export const requestStatusSchema = z.object({ status: z.enum(REQUEST_STATUSES) });
/** Batas anti-spam per kartu. */
export const REQUEST_LIMITS = { newPerDay: 3, messagesPerDay: 20, messagesPerThread: 60 } as const;

export type FeatureRequestDto = {
  id: string;
  title: string;
  status: RequestStatus;
  createdAt: number;
  updatedAt: number;
  /** Ada balasan/pesan yang belum dibaca oleh pihak yang melihat. */
  unread: boolean;
  lastFrom: "merchant" | "admin";
  snippet: string;
  /** Hanya untuk admin. */
  unitCode?: string;
  unitName?: string | null;
};
export type FeatureMessageDto = { id: number; from: "merchant" | "admin"; body: string; createdAt: number };
export type FeatureRequestDetailDto = FeatureRequestDto & { messages: FeatureMessageDto[] };

// ---- Pengingat masa Plus berakhir (Telegram) ----
/** Sisa hari saat pengingat dikirim: H-7, H-3, H-1, lalu hari berakhir (0). */
export const RENEWAL_REMINDER_DAYS = [7, 3, 1, 0] as const;
/** Pengingat "sudah berakhir" tidak lagi dikirim bila masa Plus habis lebih dari ini. */
export const RENEWAL_GRACE_DAYS = 2;

/**
 * Pengingat berikutnya untuk satu kartu, atau null. `sent` = jumlah pengingat yang sudah terkirim pada masa Plus ini (0..4).
 * Bila beberapa tahap terlewat (mis. cron mati), hanya tahap paling mendesak yang dikirim, sekali.
 */
export function nextRenewalReminder(
  u: { plan: string; plusUntil: number | null }, sent: number, nowSec = Math.floor(Date.now() / 1000),
): { stage: number; expired: boolean; daysLeft: number } | null {
  if (u.plan !== "plus" || !u.plusUntil) return null;
  if (nowSec - u.plusUntil > RENEWAL_GRACE_DAYS * 86400) return null;
  const daysLeft = Math.ceil((u.plusUntil - nowSec) / 86400);
  let stage = -1;
  RENEWAL_REMINDER_DAYS.forEach((d, i) => { if (daysLeft <= d) stage = i; });
  if (stage < 0 || stage < sent) return null;
  return { stage, expired: u.plusUntil <= nowSec, daysLeft };
}
