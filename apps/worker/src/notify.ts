// Pesan notifikasi Telegram: masukan baru dan laporan AI.
import type { Db } from "@ripiw/db";
import { BASIC_FEEDBACK_DAYS, PIN_LOCK_SECONDS, PLUS_PRICE_IDR, PLUS_RENEW_URL, ROLLUP_EVERY, type AiReportDto, type FeedbackDto } from "@ripiw/shared";
import { notifyUnit, sendTelegram, tgEscape as e } from "./telegram";
import type { Bindings, Unit } from "./env";

/** Alamat dasar dasbor untuk tautan di pesan (tanpa request, mis. dari cron). */
export function dashboardBase(env: Bindings): string {
  if (env.DASHBOARD_URL && /^https?:\/\//.test(env.DASHBOARD_URL)) return env.DASHBOARD_URL;
  try {
    const origin = new URL(env.GOOGLE_REDIRECT_URI ?? "").origin;
    return origin + (env.APP_BASE_PATH ?? "/");
  } catch {
    return "";
  }
}

const PRIO = { tinggi: "🔴 Tinggi", sedang: "🟠 Sedang", rendah: "🟢 Rendah" } as const;

export async function notifyNewFeedback(env: Bindings, db: Db, unit: Unit, f: FeedbackDto, opts: { unanalyzed?: boolean } = {}) {
  const lines = [`🔔 <b>Masukan baru</b> — ${e(unit.name ?? unit.slug)}`];
  const meta = [f.priority && `Prioritas: ${PRIO[f.priority]}`, f.category && `Kategori: ${e(f.category)}`].filter(Boolean);
  if (meta.length) lines.push(meta.join(" • "));
  lines.push("", e(f.message.slice(0, 400)));
  if (opts.unanalyzed && !f.aiSummary) lines.push("", "⚠️ Belum dianalisis AI; mohon periksa sendiri tingkat urgensinya.");
  if (f.aiSummary) lines.push("", `🤖 ${e(f.aiSummary)}`);
  if (f.aiAction) lines.push(`💡 ${e(f.aiAction)}`);
  const who = [f.customerName, f.contactConsent ? f.customerWa : null].filter(Boolean).join(" · ");
  if (who) lines.push("", `👤 ${e(who)}`);
  const base = dashboardBase(env);
  if (base) lines.push("", `<a href="${base}#/feedback/${f.id}">Buka di dasbor</a>`);
  return notifyUnit(env, db, unit, lines.join("\n"));
}

export async function notifyReport(env: Bindings, db: Db, unit: Unit, r: AiReportDto) {
  const list = (t: string, a: string[]) => (a.length ? [``, `<b>${t}</b>`, ...a.map((x) => `• ${e(x)}`)] : []);
  const name = e(unit.name ?? unit.slug);
  const lines: string[] = [];
  if (r.period === "summary") {
    lines.push(`📈 <b>Ringkasan ${ROLLUP_EVERY} laporan masukan</b> — ${name}`, `${r.periodStart} s/d ${r.periodEnd} • ${r.feedbackCount} masukan`);
  } else {
    lines.push(`📊 <b>Laporan harian</b> — ${name}`, r.periodStart);
    if (r.stats) lines.push(`${r.stats.visits} kunjungan • ${r.stats.reviewClicks} klik ulasan • ${r.stats.feedbacks} masukan`);
    if (r.ai) lines.push(`${r.feedbackCount} masukan dirangkum AI`);
  }
  if (r.ai) lines.push("", e(r.ai.summary), ...list("Kelebihan", r.ai.strengths), ...list("Masalah utama", r.ai.problems), ...list("Rekomendasi", r.ai.recommendations));
  const base = dashboardBase(env);
  if (base) lines.push("", `<a href="${base}#/analytics">Lihat di dasbor</a>`);
  return notifyUnit(env, db, unit, lines.join("\n"));
}

const REQ_STATUS: Record<string, string> = { baru: "Baru", dipertimbangkan: "Dipertimbangkan", direncanakan: "Direncanakan", selesai: "Selesai", ditolak: "Tidak dilanjutkan" };

/** Ke admin (opsional, bila ADMIN_TELEGRAM_CHAT_ID diatur): permintaan/pesan baru dari merchant. */
export async function notifyAdminRequest(env: Bindings, unit: Unit, title: string, text: string, isNew: boolean) {
  if (!env.ADMIN_TELEGRAM_CHAT_ID) return;
  const base = dashboardBase(env);
  await sendTelegram(env, env.ADMIN_TELEGRAM_CHAT_ID, [
    `💡 <b>${isNew ? "Permintaan fitur baru" : "Pesan baru"}</b> — ${e(unit.name ?? unit.slug)}`,
    `<b>${e(title)}</b>`, "", e(text.slice(0, 500)),
    ...(base ? ["", `<a href="${base}#/admin/requests">Buka di admin</a>`] : []),
  ].join("\n"));
}

/** Ke admin (opsional): merchant mengganti tempat Google Maps kartunya. Memuat tempat lama dan baru supaya perubahan bisa dicek. */
export async function notifyAdminPlaceChange(
  env: Bindings, unit: Unit,
  before: { name: string | null; placeId: string | null },
  after: { name: string | null; placeId: string | null; reviewUrl: string | null },
) {
  if (!env.ADMIN_TELEGRAM_CHAT_ID) return;
  const base = dashboardBase(env);
  const lines = [
    `📍 <b>Merchant mengganti tempat</b> — kartu <code>${e(unit.slug)}</code>`,
    `Sebelum: <b>${e(before.name ?? "-")}</b>${before.placeId ? ` (<code>${e(before.placeId)}</code>)` : ""}`,
    `Sesudah: <b>${e(after.name ?? "-")}</b>${after.placeId ? ` (<code>${e(after.placeId)}</code>)` : ""}`,
  ];
  if (after.reviewUrl) lines.push(`<a href="${e(after.reviewUrl)}">Tautan ulasan tempat baru</a>`);
  if (base) lines.push("", `<a href="${base}#/admin/card/${e(unit.slug)}">Lihat riwayat di admin</a>`);
  await sendTelegram(env, env.ADMIN_TELEGRAM_CHAT_ID, lines.join("\n"));
}

/** Ke merchant: balasan admin atau perubahan status. */
export async function notifyMerchantRequest(env: Bindings, db: Db, unit: Unit, requestId: string, title: string, what: { reply?: string; status?: string }) {
  const base = dashboardBase(env);
  const lines = [`💬 <b>Tanggapan atas permintaan fitur Anda</b>`, `<b>${e(title)}</b>`];
  if (what.status) lines.push(`Status: ${e(REQ_STATUS[what.status] ?? what.status)}`);
  if (what.reply) lines.push("", e(what.reply.slice(0, 500)));
  if (base) lines.push("", `<a href="${base}#/requests/${requestId}">Buka percakapan</a>`);
  return notifyUnit(env, db, unit, lines.join("\n"));
}

const idDate = (sec: number) => new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" }).format(new Date(sec * 1000));

/** Pengingat masa Plus (uji coba atau berbayar) hampir atau sudah berakhir. Tanpa janji hasil apa pun; hanya apa yang berubah. */
export async function notifyRenewal(env: Bindings, db: Db, unit: Unit, r: { expired: boolean; daysLeft: number }) {
  const name = e(unit.name ?? unit.slug);
  const what = unit.trial ? "Bulan gratis Plus" : "Masa Plus";
  const lines: string[] = [];
  if (r.expired) {
    lines.push(
      `⏳ <b>${what} sudah berakhir</b> — ${name}`,
      `Kartu kini memakai paket Basic. Masukan baru tetap dikabari lewat Telegram, tetapi ringkasan AI, laporan harian, dan riwayat masukan lebih dari ${BASIC_FEEDBACK_DAYS} hari tidak ditampilkan. Data tidak dihapus dan muncul lagi saat Plus aktif.`,
    );
  } else {
    lines.push(
      `⏳ <b>${what} berakhir ${idDate(unit.plusUntil ?? 0)}</b> — ${name}`,
      `Sisa ${r.daysLeft} hari. Setelah itu kartu kembali ke paket Basic: masukan baru tetap dikabari lewat Telegram, tetapi ringkasan AI, laporan harian, dan riwayat masukan lebih dari ${BASIC_FEEDBACK_DAYS} hari tidak ditampilkan.`,
    );
  }
  lines.push(
    "",
    `Perpanjang Plus Rp${PLUS_PRICE_IDR.toLocaleString("id-ID")} per bulan lewat <a href="${PLUS_RENEW_URL}">Lynk.id</a>. Tulis kode kartu <code>${e(unit.slug)}</code> di catatan pesanan; admin mengaktifkan Plus setelah pembayaran diterima.${env.ADMIN_CONTACT ? ` Pertanyaan: ${e(env.ADMIN_CONTACT)}.` : ""}`,
  );
  const base = dashboardBase(env);
  if (base) lines.push(`<a href="${base}#/settings">Lihat paket di dasbor</a>`);
  return notifyUnit(env, db, unit, lines.join("\n"));
}

/** Ke merchant: beberapa kali percobaan masuk dengan PIN salah (kartu dikunci sementara). Dikirim paling sering sekali per jam. */
export async function notifyPinAlert(env: Bindings, db: Db, unit: Unit) {
  const lines = [
    `🔐 <b>Percobaan masuk dengan PIN salah</b> — ${e(unit.name ?? unit.slug)}`,
    `Ada beberapa kali percobaan masuk ke dasbor dengan PIN yang salah, sehingga akses dikunci sementara selama ${PIN_LOCK_SECONDS / 60} menit.`,
    "",
    "Jika itu Anda, tunggu sebentar lalu coba lagi. Jika bukan, ganti PIN di Pengaturan → Keamanan & Akun; perangkat lain otomatis keluar. Lupa PIN? Hubungi admin.",
  ];
  const base = dashboardBase(env);
  if (base) lines.push("", `<a href="${base}#/settings">Buka Pengaturan</a>`);
  return notifyUnit(env, db, unit, lines.join("\n"));
}
