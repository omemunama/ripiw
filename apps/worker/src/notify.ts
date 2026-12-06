// Pesan notifikasi Telegram: masukan baru dan laporan AI.
import type { Db } from "@ripiw/db";
import { ROLLUP_EVERY, type AiReportDto, type FeedbackDto } from "@ripiw/shared";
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

/** Ke merchant: balasan admin atau perubahan status. */
export async function notifyMerchantRequest(env: Bindings, db: Db, unit: Unit, requestId: string, title: string, what: { reply?: string; status?: string }) {
  const base = dashboardBase(env);
  const lines = [`💬 <b>Tanggapan atas permintaan fitur Anda</b>`, `<b>${e(title)}</b>`];
  if (what.status) lines.push(`Status: ${e(REQ_STATUS[what.status] ?? what.status)}`);
  if (what.reply) lines.push("", e(what.reply.slice(0, 500)));
  if (base) lines.push("", `<a href="${base}#/requests/${requestId}">Buka percakapan</a>`);
  return notifyUnit(env, db, unit, lines.join("\n"));
}
