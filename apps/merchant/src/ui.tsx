import type { FeedbackDto, FeedbackKind, FeedbackStatus, Priority, Sentiment } from "@ripiw/shared";
import { fmtDate } from "./lib";

const P = {
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  inbox: "M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  person: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6",
  back: "M15 5l-7 7 7 7",
  chevron: "M9 6l6 6-6 6",
  copy: "M9 9h11v11H9zM5 15V4h11",
  external: "M14 4h6v6M20 4L10 14M18 14v6H4V6h6",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v6h-4M14 18h2v2",
  spark: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
  bell: "M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2",
  done: "M12 21a9 9 0 100-18 9 9 0 000 18zM8 12l3 3 5-6",
  chat: "M4 5h16v11H9l-5 4z",
  thumb: "M7 11v9H4v-9zM7 11l4-8c2 0 3 1 3 3l-1 4h6l-1 8H7",
  bulb: "M9 18h6M10 21h4M12 3a6 6 0 00-4 10c1 1 1 2 1 3h6c0-1 0-2 1-3a6 6 0 00-4-10z",
  alert: "M12 4v10M12 18v2",
  logout: "M10 4H4v16h6M16 8l4 4-4 4M20 12H9",
  send: "M21 3L3 11l7 3 3 7zM10 14l11-11",
  check: "M5 12l5 5 9-10",
  user: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-6 8-6s8 2 8 6",
  cards: "M3 6h18v12H3zM3 10h18",
} as const;
export type IconName = keyof typeof P;

export const Icon = ({ n, size = 20, fill }: { n: IconName; size?: number; fill?: boolean }) => (
  <svg className="ico" width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={P[n]} />
  </svg>
);

export const STATUS_LABEL: Record<FeedbackStatus, string> = { baru: "Baru", diproses: "Ditangani", selesai: "Selesai" };
export const KIND_LABEL: Record<FeedbackKind, string> = { keluhan: "Keluhan", saran: "Saran", apresiasi: "Apresiasi" };
export const PRIORITY_LABEL: Record<Priority, string> = { tinggi: "Tinggi", sedang: "Sedang", rendah: "Rendah" };
export const SENTIMENT_LABEL: Record<Sentiment, string> = { positif: "Positif", campuran: "Campuran", netral: "Netral", negatif: "Negatif" };
export const SENTIMENT_CLASS: Record<Sentiment, string> = { positif: "t-ok", campuran: "t-warn", netral: "t-mut", negatif: "t-err" };

/** Warna lencana status+prioritas pada kartu masukan. */
export function statusClass(f: Pick<FeedbackDto, "status" | "priority" | "kind">) {
  if (f.status === "selesai") return "b-ok";
  if (f.status === "diproses") return "b-warn";
  return f.priority === "tinggi" ? "b-err" : f.priority === "sedang" ? "b-warn" : "b-sec";
}
export const kindClass = (k: FeedbackKind | null) => (k === "keluhan" ? "b-err" : k === "apresiasi" ? "b-ok" : "b-sec");

export function relTime(sec: number) {
  const d = Math.floor(Date.now() / 1000) - sec;
  if (d < 60) return "baru saja";
  if (d < 3600) return `${Math.floor(d / 60)} mnt lalu`;
  if (d < 86400) return `${Math.floor(d / 3600)} jam lalu`;
  if (d < 2 * 86400) return "Kemarin";
  if (d < 7 * 86400) return `${Math.floor(d / 86400)} hari lalu`;
  return fmtDate(sec);
}

export function fmtDuration(sec: number | null) {
  if (sec === null) return "–";
  if (sec < 3600) return `${Math.max(1, Math.round(sec / 60))} mnt`;
  const h = sec / 3600;
  return h < 48 ? `${h.toFixed(1).replace(".", ",")} jam` : `${Math.round(h / 24)} hari`;
}

export const pct = (v: number | null, digits = 0) => (v === null ? "–" : `${(v * 100).toFixed(digits).replace(".", ",")}%`);
export const SRC_LABEL = { nfc: "NFC", qr: "QR", direct: "Langsung" } as const;

/** Kartu ajakan mengajukan fitur/penyesuaian; ditempatkan di bagian bawah halaman merchant. */
export function RequestPromo({ unread = 0 }: { unread?: number }) {
  return (
    <a href="#/requests" className="promo">
      <span className="pi"><Icon n="bulb" size={24} /></span>
      <span className="pt"><b>{unread > 0 ? "Ada balasan untuk usulan Anda" : "Butuh fitur lain atau penyesuaian?"}</b><span>{unread > 0 ? "Pengembang sudah menanggapi permintaan fitur Anda." : "Ajukan kebutuhan Anda, kami akan siapkan."}</span></span>
      {unread > 0 ? <span className="pn">{unread}</span> : <Icon n="chevron" size={20} />}
    </a>
  );
}
