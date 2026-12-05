// Pesan notifikasi Telegram: masukan baru dan laporan AI.
import type { Db } from "@ripiw/db";
import type { AiReportDto, FeedbackDto } from "@ripiw/shared";
import { notifyUnit, tgEscape as e } from "./telegram";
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

export async function notifyNewFeedback(env: Bindings, db: Db, unit: Unit, f: FeedbackDto) {
  const lines = [`🔔 <b>Masukan baru</b> — ${e(unit.name ?? unit.slug)}`];
  const meta = [f.priority && `Prioritas: ${PRIO[f.priority]}`, f.category && `Kategori: ${e(f.category)}`].filter(Boolean);
  if (meta.length) lines.push(meta.join(" • "));
  lines.push("", e(f.message.slice(0, 400)));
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
  const lines = [
    `📊 <b>Laporan ${r.period === "weekly" ? "mingguan" : "bulanan"}</b> — ${e(unit.name ?? unit.slug)}`,
    `${r.periodStart} s/d ${r.periodEnd} • ${r.feedbackCount} masukan`,
    "", e(r.summary),
    ...list("Kelebihan", r.strengths), ...list("Masalah utama", r.problems), ...list("Rekomendasi", r.recommendations),
  ];
  const base = dashboardBase(env);
  if (base) lines.push("", `<a href="${base}#/analytics">Lihat di dasbor</a>`);
  return notifyUnit(env, db, unit, lines.join("\n"));
}
