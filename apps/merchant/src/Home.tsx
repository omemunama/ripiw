import { useEffect, useState } from "react";
import type { AiReportDto, AnalyticsDto, FeedbackDto, InsightStatsDto } from "@ripiw/shared";
import { api, type AdminHomeData, type CardFull, type HomeData } from "./api";
import { FeedbackCard } from "./Feedback";
import { pageUrl } from "./lib";
import { AdminCards } from "./Admin";
import { Icon, fmtDuration, pct } from "./ui";

const nf = new Intl.NumberFormat("id-ID");

function Attention({ stats, href, pro }: { stats: InsightStatsDto; href: string; pro: boolean }) {
  const hi = stats.highPriorityNew;
  return (
    <section className="sec" aria-labelledby="attn">
      <div className="sechead">
        <h2 id="attn">Perlu perhatian</h2>
        {pro && hi > 0 && <span className="badge b-err"><Icon n="alert" size={14} />{hi} Prioritas Tinggi</span>}
      </div>
      <div className="card">
        <div className="grid2">
          <a href={href} className="stat err">
            <span className="l">Belum dibaca <Icon n="bell" size={18} /></span>
            <span className="n tnum">{stats.byStatus.baru}</span>
            <span className="s">{!pro ? "Buka dan baca satu per satu" : hi > 0 ? `${hi} butuh respons cepat` : "Belum ada yang mendesak"}</span>
          </a>
          <a href={href} className="stat warn">
            <span className="l">Sudah dibaca <Icon n="clock" size={18} /></span>
            <span className="n tnum">{stats.byStatus.diproses}</span>
            <span className="s">Belum ditandai selesai</span>
          </a>
        </div>
        <div className="row divider" style={{ justifyContent: "space-between" }}>
          <span className="mut sm">{pro ? "Keluhan prioritas tinggi muncul paling atas." : "Masukan terbaru muncul paling atas."}</span>
          <a className="btn" href={href} style={{ background: "var(--primary)", color: "#fff", padding: "8px 12px", flex: "none" }}>Tangani <Icon n="chevron" size={16} /></a>
        </div>
      </div>
    </section>
  );
}

function Summary({ stats, an, pro }: { stats: InsightStatsDto; an: AnalyticsDto; pro: boolean }) {
  const t = an.totals;
  const share = t.visits > 0 ? t.feedbacks / t.visits : null;
  const rate = stats.complaints.total > 0 ? stats.complaints.resolved / stats.complaints.total : null;
  // Free tanpa AI: ukuran yang tidak bergantung pada analisis (status penanganan), bukan sentimen/keluhan.
  const doneShare = stats.total > 0 ? stats.byStatus.selesai / stats.total : null;
  return (
    <section className="sec" aria-labelledby="sum">
      <div className="sechead"><h2 id="sum">Ringkasan bisnis</h2><span className="mut sm" style={{ fontWeight: 600 }}>7 hari terakhir</span></div>
      <div className="grid2">
        {pro
          ? <div className="stat"><span className="l">Sentimen positif <span className="t-ok"><Icon n="thumb" size={18} /></span></span><span className="n tnum">{pct(stats.positiveShare)}</span><span className="s t-ok">dari {stats.total - stats.unanalyzed} masukan</span></div>
          : <div className="stat"><span className="l">Masukan diterima <span style={{ color: "var(--primary)" }}><Icon n="chat" size={18} /></span></span><span className="n tnum">{nf.format(stats.total)}</span><span className="s">{stats.byStatus.baru} belum dibaca</span></div>}
        <div className="stat"><span className="l">Total kunjungan <span style={{ color: "var(--primary)" }}><Icon n="qr" size={18} /></span></span><span className="n tnum">{nf.format(t.visits)}</span><span className="s tnum">{t.visitsQr} QR • {t.visitsNfc} NFC • {t.visitsDirect} Langsung</span></div>
        <div className="stat"><span className="l">Total masukan <span style={{ color: "var(--primary)" }}><Icon n="chat" size={18} /></span></span><span className="n tnum">{nf.format(t.feedbacks)}</span><span className="s">{share === null ? "Belum ada kunjungan" : `${pct(share, 1)} dari kunjungan`}</span></div>
        {pro
          ? <div className="stat"><span className="l">Keluhan selesai <span className="t-ok"><Icon n="done" size={18} /></span></span><span className="n tnum">{pct(rate)}</span><span className="s">{rate === null ? "Belum ada keluhan" : `Rata-rata ${fmtDuration(stats.complaints.avgResolveSeconds)}`}</span></div>
          : <div className="stat"><span className="l">Sudah selesai <span className="t-ok"><Icon n="done" size={18} /></span></span><span className="n tnum">{pct(doneShare)}</span><span className="s">{doneShare === null ? "Belum ada masukan" : `${stats.byStatus.selesai} dari ${stats.total} masukan`}</span></div>}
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

function InsightCard({ r, pro }: { r: AiReportDto | null; pro: boolean }) {
  if (!pro) {
    return (
      <section className="sec" aria-labelledby="ins">
        <div className="sechead"><div className="row" style={{ gap: 4 }}><span style={{ color: "var(--primary)" }}><Icon n="spark" /></span><h2 id="ins">AI Insight</h2></div><span className="badge b-sec">Pro</span></div>
        <div className="card"><span className="mut">Laporan harian dan rangkuman masukan dari AI tersedia di paket Pro.</span><a href="#/settings" className="btn">Lihat paket</a></div>
      </section>
    );
  }
  return (
    <section className="sec" aria-labelledby="ins">
      <div className="sechead">
        <div className="row" style={{ gap: 4 }}><span style={{ color: "var(--primary)" }}><Icon n="spark" /></span><h2 id="ins">Rangkuman AI terbaru</h2></div>
        {r && <span className="mut sm tnum">{r.periodStart.slice(8)}/{r.periodStart.slice(5, 7)}–{r.periodEnd.slice(8)}/{r.periodEnd.slice(5, 7)}</span>}
      </div>
      <div className="card">
        {r?.ai ? (
          <>
            <p style={{ margin: 0 }}>{r.ai.summary}</p>
            <div className="callout" style={{ background: "var(--low)", color: "var(--ink)", gap: 8 }}>
              {r.ai.strengths[0] && <div className="row" style={{ alignItems: "flex-start" }}><span className="t-ok"><Icon n="thumb" size={18} /></span><span className="sm"><b>Kelebihan:</b> {r.ai.strengths.slice(0, 2).join(", ")}</span></div>}
              {r.ai.recommendations[0] && <div className="row" style={{ alignItems: "flex-start" }}><span className="t-warn"><Icon n="bulb" size={18} /></span><span className="sm"><b>Saran:</b> {r.ai.recommendations[0]}</span></div>}
            </div>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <span className="mut sm tnum">Dari {r.feedbackCount} masukan dirangkum</span>
              <a href="#/analytics" style={{ color: "var(--primary)", fontWeight: 600, fontSize: 12 }}>Riwayat laporan ›</a>
            </div>
          </>
        ) : (
          <>
            <span className="mut">Belum ada rangkuman. Laporan harian dibuat otomatis tiap pagi pukul 08:00 WIB, dan rangkuman AI muncul setelah 5 masukan baru terkumpul.</span>
            <a className="btn" href="#/analytics">Lihat laporan harian</a>
          </>
        )}
      </div>
    </section>
  );
}

/** Pengingat singkat: uji coba Pro segera berakhir, atau Pro sudah berakhir. */
function PlanNotice({ card }: { card: CardFull }) {
  const now = Date.now() / 1000;
  const left = card.proUntil ? Math.ceil((card.proUntil - now) / 86400) : null;
  let text = "";
  if (card.effectivePlan === "pro" && card.trial && left !== null && left <= 7) text = `Bulan gratis Pro berakhir ${left <= 0 ? "hari ini" : `${left} hari lagi`}.`;
  else if (card.effectivePlan === "free" && card.plan === "pro") text = "Masa Pro sudah berakhir; akun kembali ke paket Gratis.";
  else if (card.effectivePlan === "pro" && card.ai.limit > 0 && card.ai.used >= card.ai.limit) text = "Ringkasan otomatis bulan ini sudah habis. Masukan tetap masuk seperti biasa.";
  if (!text) return null;
  return <div className="callout"><span className="sm">{text}</span><a href="#/settings" className="btn">Lihat paket</a></div>;
}

function RequestPromo({ unread }: { unread: number }) {
  return (
    <a href="#/requests" className="promo">
      <span className="pi"><Icon n="bulb" size={24} /></span>
      <span className="pt"><b>{unread > 0 ? "Ada balasan untuk usulan Anda" : "Butuh fitur lain?"}</b><span>{unread > 0 ? "Pengembang sudah menanggapi permintaan fitur Anda." : "Ajukan kebutuhan toko Anda, kami baca dan balas."}</span></span>
      {unread > 0 ? <span className="pn">{unread}</span> : <Icon n="chevron" size={20} />}
    </a>
  );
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
      <PlanNotice card={card} />
      {!d && !error && <p className="mut">Memuat…</p>}
      {d && (
        <>
          <Attention stats={d.stats} href="#/feedback" pro={card.effectivePlan === "pro"} />
          <Summary stats={d.stats} an={d.analytics} pro={card.effectivePlan === "pro"} />
          <InsightCard r={d.report} pro={card.effectivePlan === "pro"} />
          <RequestPromo unread={requestsUnread} />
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
              <div className="tile"><div className="n tnum">{nf.format(d.summary.pro)}</div><div className="l">Pro</div></div>
            </div>
          </section>
          <Attention stats={d.stats} href="#/admin/feedback" pro />
          <Summary stats={d.stats} an={d.analytics} pro />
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
