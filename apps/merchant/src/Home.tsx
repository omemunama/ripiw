import { useEffect, useState } from "react";
import { BASIC_FEEDBACK_DAYS, type AnalyticsDto, type FeedbackDto, type InsightStatsDto } from "@ripiw/shared";
import { api, type AdminHomeData, type CardFull, type HomeData } from "./api";
import { FeedbackCard } from "./Feedback";
import { pageUrl } from "./lib";
import { AdminCards } from "./Admin";
import { Icon, RequestPromo, fmtDuration, pct } from "./ui";

const nf = new Intl.NumberFormat("id-ID");

/** Antrean saat ini (bukan jendela waktu): semua masukan yang bisa dilihat paket ini. */
function Attention({ stats, href, plus, admin }: { stats: InsightStatsDto; href: string; plus: boolean; admin?: boolean }) {
  const hi = stats.highPriorityNew;
  // Admin tidak menandai dibaca; angkanya sama dengan lencana tab Masukan: yang masih berstatus Baru.
  const first = admin ? { label: "Baru", n: stats.byStatus.baru, sub: "Belum ditangani siapa pun" }
    : { label: "Belum dibaca", n: stats.unread, sub: !plus ? "Buka dan baca satu per satu" : hi > 0 ? `${hi} butuh respons cepat` : "Belum ada yang mendesak" };
  return (
    <section className="sec" aria-labelledby="attn">
      <div className="sechead">
        <h2 id="attn">Perlu perhatian</h2>
        {plus && hi > 0 && <span className="badge b-err"><Icon n="alert" size={14} />{hi} Prioritas Tinggi</span>}
      </div>
      <div className="card">
        <div className="grid2">
          <a href={href} className="stat err">
            <span className="l">{first.label} <Icon n="bell" size={18} /></span>
            <span className="n tnum">{first.n}</span>
            <span className="s">{first.sub}</span>
          </a>
          <a href={href} className="stat warn">
            <span className="l">Ditangani <Icon n="clock" size={18} /></span>
            <span className="n tnum">{stats.byStatus.diproses}</span>
            <span className="s">Belum ditandai selesai</span>
          </a>
        </div>
        <div className="row divider" style={{ justifyContent: "space-between" }}>
          <span className="mut sm">{plus ? "Keluhan prioritas tinggi muncul paling atas." : "Masukan terbaru muncul paling atas."}</span>
          <a className="btn" href={href} style={{ background: "var(--primary)", color: "#fff", padding: "8px 12px", flex: "none" }}>Tangani <Icon n="chevron" size={16} /></a>
        </div>
      </div>
    </section>
  );
}

/**
 * Ringkasan 7 hari. Kunjungan, klik, dan "Total masukan" dihitung dari statistik harian (semua masukan, termasuk yang
 * tak lagi terlihat di paket Basic). Sentimen dan penyelesaian dihitung dari masukan yang terlihat; di paket Basic
 * itu hanya BASIC_FEEDBACK_DAYS hari terakhir, dan labelnya menyebut itu.
 */
function Summary({ stats, an, plus }: { stats: InsightStatsDto; an: AnalyticsDto; plus: boolean }) {
  const t = an.totals;
  // Masukan bisa lebih banyak dari kunjungan tercatat (mis. kunjungan tak terhitung); jangan tampilkan persentase di atas 100%.
  const overflow = t.visits > 0 && t.feedbacks > t.visits;
  const share = t.visits > 0 && !overflow ? t.feedbacks / t.visits : null;
  const rate = stats.complaints.total > 0 ? stats.complaints.resolved / stats.complaints.total : null;
  const doneShare = stats.total > 0 ? stats.done / stats.total : null;
  const visits = <div className="stat"><span className="l">Total kunjungan <span style={{ color: "var(--primary)" }}><Icon n="qr" size={18} /></span></span><span className="n tnum">{nf.format(t.visits)}</span><span className="s tnum">{t.visitsQr} QR • {t.visitsNfc} NFC • {t.visitsDirect} Langsung</span></div>;
  const feedbacks = <div className="stat"><span className="l">Total masukan <span style={{ color: "var(--primary)" }}><Icon n="chat" size={18} /></span></span><span className="n tnum">{nf.format(t.feedbacks)}</span><span className="s">{share === null ? (overflow ? "Melebihi kunjungan tercatat" : "Belum ada kunjungan") : `${pct(share, 1)} dari kunjungan`}</span></div>;
  return (
    <section className="sec" aria-labelledby="sum">
      <div className="sechead"><h2 id="sum">Ringkasan bisnis</h2><span className="mut sm" style={{ fontWeight: 600 }}>7 hari terakhir</span></div>
      <div className="grid2">
        {plus ? (
          <>
            <div className="stat"><span className="l">Sentimen positif <span className="t-ok"><Icon n="thumb" size={18} /></span></span><span className="n tnum">{pct(stats.positiveShare)}</span><span className="s t-ok">{stats.total - stats.unanalyzed > 0 ? `dari ${stats.total - stats.unanalyzed} masukan dianalisis` : "Belum ada masukan dianalisis"}</span></div>
            {visits}
            {feedbacks}
            <div className="stat"><span className="l">Keluhan selesai <span className="t-ok"><Icon n="done" size={18} /></span></span><span className="n tnum">{pct(rate)}</span><span className="s">{rate === null ? "Belum ada keluhan" : `${stats.complaints.resolved} dari ${stats.complaints.total} keluhan • rata-rata ${fmtDuration(stats.complaints.avgResolveSeconds)}`}</span></div>
          </>
        ) : (
          <>
            {visits}
            {feedbacks}
            <div className="stat"><span className="l">Klik ke ulasan Google <span style={{ color: "var(--primary)" }}><Icon n="external" size={18} /></span></span><span className="n tnum">{nf.format(t.reviewClicks)}</span><span className="s">{t.ctr === null ? "Belum ada kunjungan" : `${pct(t.ctr, 1)} dari kunjungan`}</span></div>
            <div className="stat"><span className="l">Masukan selesai <span className="t-ok"><Icon n="done" size={18} /></span></span><span className="n tnum">{pct(doneShare)}</span><span className="s">{doneShare === null ? `Belum ada masukan ${BASIC_FEEDBACK_DAYS} hari terakhir` : `${stats.done} dari ${stats.total} masukan ${BASIC_FEEDBACK_DAYS} hari terakhir`}</span></div>
          </>
        )}
      </div>
    </section>
  );
}

function Recent({ items, base, showUnit }: { items: FeedbackDto[]; base: string; showUnit?: boolean }) {
  return (
    <section className="sec" aria-labelledby="rec">
      <div className="sechead"><h2 id="rec">Masukan terbaru</h2><a href={base} style={{ color: "var(--primary)", fontWeight: 600, fontSize: 12 }}>Lihat semua</a></div>
      {items.length === 0 ? <div className="card"><b>Belum ada masukan.</b><span className="mut">Masukan pelanggan akan muncul di sini.</span></div>
        : <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{items.map((f) => <FeedbackCard key={f.id} f={f} base={base} showUnit={showUnit} />)}</div>}
    </section>
  );
}

/** Pengingat singkat: uji coba Plus segera berakhir, atau Plus sudah berakhir. */
function PlanNotice({ card }: { card: CardFull }) {
  const now = Date.now() / 1000;
  const left = card.plusUntil ? Math.ceil((card.plusUntil - now) / 86400) : null;
  let text = "";
  if (card.effectivePlan === "plus" && card.trial && left !== null && left <= 7) text = `Bulan gratis Plus berakhir ${left <= 0 ? "hari ini" : `${left} hari lagi`}.`;
  else if (card.effectivePlan === "basic" && card.plan === "plus") text = "Masa Plus sudah berakhir; akun kembali ke paket Basic.";
  else if (card.effectivePlan === "plus" && card.ai.limit > 0 && card.ai.used >= card.ai.limit) text = "Ringkasan otomatis bulan ini sudah habis. Masukan tetap masuk seperti biasa.";
  if (!text) return null;
  return <div className="callout"><span className="sm">{text}</span><a href="#/settings" className="btn">Lihat paket</a></div>;
}

export function CardHomePage({ card, requestsUnread = 0 }: { card: CardFull; requestsUnread?: number }) {
  const [d, setD] = useState<HomeData | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => { api.cardHome().then(setD, () => setError("Gagal memuat beranda.")); }, []);
  const url = pageUrl(card.code);

  return (
    <>
      {error && <p className="err">{error}</p>}
      <a href={url} target="_blank" rel="noopener" style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6, margin: "-4px 0 -12px", fontSize: 14, fontWeight: 600, color: "var(--primary)", textDecoration: "none" }}><Icon n="external" size={16} />Buka halaman ulasan</a>
      <PlanNotice card={card} />
      {!d && !error && <p className="mut">Memuat…</p>}
      {d && (
        <>
          <Attention stats={d.stats} href="#/feedback" plus={card.effectivePlan === "plus"} />
          <Summary stats={d.stats} an={d.analytics} plus={card.effectivePlan === "plus"} />
          <Recent items={d.recent} base="#/feedback" />
        </>
      )}
      <section className="sec" aria-labelledby="qa">
        <h2 id="qa">Akses cepat pelanggan</h2>
        <div className="card">
          <div className="row url" style={{ justifyContent: "space-between" }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{url.replace(/^https?:\/\//, "")}</span>
            <button className="ghost" style={{ color: "var(--primary)", fontSize: 12, flex: "none" }} onClick={() => { void navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
              <Icon n="copy" size={16} />{copied ? "Tersalin!" : "Salin URL"}
            </button>
          </div>
          <a className="btn" href={url} target="_blank" rel="noopener"><Icon n="external" size={18} />Buka halaman ulasan</a>
        </div>
      </section>
      <RequestPromo unread={requestsUnread} />
    </>
  );
}

export function AdminHomePage() {
  const [d, setD] = useState<AdminHomeData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { api.adminHome().then(setD, () => setError("Gagal memuat beranda.")); }, []);
  return (
    <>
      {error && <p className="err">{error}</p>}
      {!d && !error && <p className="mut">Memuat…</p>}
      {d && (
        <>
          <section className="sec">
            <h2>Kartu</h2>
            <div className="tiles">
              <div className="tile"><div className="n tnum">{nf.format(d.summary.total)}</div><div className="l">Total kartu</div></div>
              <div className="tile"><div className="n tnum">{nf.format(d.summary.active)}</div><div className="l">Aktif</div></div>
              <div className="tile"><div className="n tnum">{nf.format(d.summary.unclaimed)}</div><div className="l">Belum diaktivasi</div></div>
              <div className="tile"><div className="n tnum">{nf.format(d.summary.plus)}</div><div className="l">Plus</div></div>
            </div>
          </section>
          <Attention stats={d.stats} href="#/admin/feedback" plus admin />
          <Summary stats={d.stats} an={d.analytics} plus />
          <Recent items={d.recent} base="#/admin/feedback" showUnit />
        </>
      )}
      <section className="sec">
        <h2>Daftar kartu</h2>
        <AdminCards />
      </section>
    </>
  );
}
