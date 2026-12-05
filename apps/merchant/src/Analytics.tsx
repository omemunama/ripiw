import { useEffect, useState } from "react";
import type { AiReportDto, AnalyticsDto, AnalyticsRange, InsightStatsDto } from "@ripiw/shared";
import { ApiError, api, type Period } from "./api";
import { Icon, KIND_LABEL, SENTIMENT_LABEL, fmtDuration, pct } from "./ui";

const RANGES: { id: AnalyticsRange; label: string }[] = [
  { id: "7d", label: "7 hari" },
  { id: "30d", label: "30 hari" },
  { id: "all", label: "Semua waktu" },
];
const nf = new Intl.NumberFormat("id-ID");
const shortDay = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const SENT_BOX = { positif: "b-ok", campuran: "b-warn", netral: "", negatif: "b-err" } as const;

type Props = {
  title?: string;
  loadAnalytics: (range: AnalyticsRange, period: Period) => Promise<AnalyticsDto>;
  loadStats: (range: AnalyticsRange, period: Period) => Promise<InsightStatsDto>;
  /** Tampilkan pilihan "tempat saat ini / semua tempat". */
  periodToggle?: boolean;
  /** Tampilkan bagian AI Insight (laporan mingguan/bulanan) — hanya sesi merchant. */
  insight?: boolean;
  /** Paket Pro aktif? false = rentang 30 hari/semua waktu dan laporan AI terkunci. Default true (admin). */
  pro?: boolean;
};

export function Analytics({ title = "Analitik & AI Insight", loadAnalytics, loadStats, periodToggle, insight, pro = true }: Props) {
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const [period, setPeriod] = useState<Period>("current");
  const [data, setData] = useState<AnalyticsDto | null>(null);
  const [stats, setStats] = useState<InsightStatsDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setError("");
    Promise.all([loadAnalytics(range, period), loadStats(range, period)]).then(
      ([a, s]) => { if (live) { setData(a); setStats(s); } },
      () => live && setError("Gagal memuat analitik."),
    );
    return () => { live = false; };
  }, [loadAnalytics, loadStats, range, period]);

  const t = data?.totals;
  const max = Math.max(1, ...(data?.series.map((s) => s.visits) ?? [1]));
  const share = t && t.visits > 0 ? t.feedbacks / t.visits : null;

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 className="pg">{title}</h1>
        {periodToggle && (
          <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Periode">
            <option value="current">Tempat saat ini</option>
            <option value="all">Semua tempat</option>
          </select>
        )}
        <div className="chips">
          {RANGES.map((r) => (
            <button key={r.id} className={range === r.id ? "chip on" : "chip"} aria-pressed={range === r.id} disabled={!pro && r.id !== "7d"} title={!pro && r.id !== "7d" ? "Khusus paket Pro" : undefined} onClick={() => setRange(r.id)}>{r.label}{!pro && r.id !== "7d" ? " 🔒" : ""}</button>
          ))}
        </div>
      </div>
      {error && <p className="err">{error}</p>}
      {!data && !error && <p className="mut">Memuat…</p>}

      {t && data && (
        <section className="sec">
          <h2>Aktivitas pelanggan</h2>
          <div className="grid2">
            <div className="stat"><span className="l">Total kunjungan</span><span className="n tnum">{nf.format(t.visits)}</span></div>
            <div className="stat"><span className="l">Klik Google Review</span><span className="n tnum">{nf.format(t.reviewClicks)}</span></div>
            <div className="stat"><span className="l">Klik ulasan (CTR)</span><span className="n tnum">{pct(t.ctr, 1)}</span></div>
            <div className="stat"><span className="l">Masukan internal</span><span className="n tnum">{nf.format(t.feedbacks)} <span className="mut sm" style={{ fontWeight: 400 }}>{share !== null ? `(${pct(share, 1)})` : ""}</span></span></div>
          </div>
          <div className="card stack">
            <h3>Sumber kunjungan</h3>
            <div className="row tnum" style={{ gap: 20 }}>
              <span><b>{nf.format(t.visitsNfc)}</b> NFC</span>
              <span><b>{nf.format(t.visitsQr)}</b> QR</span>
              <span><b>{nf.format(t.visitsDirect)}</b> Langsung</span>
            </div>
          </div>
          <div className="card">
            <h3>Kunjungan per hari</h3>
            {data.series.length === 0 ? <p className="mut" style={{ margin: 0 }}>Belum ada data.</p> : (
              <>
                <div className="chart" role="img" aria-label="Grafik kunjungan per hari">
                  {data.series.map((s) => (
                    <div key={s.day} className="col" title={`${s.day}: ${s.visits} kunjungan, ${s.reviewClicks} klik ulasan`}>
                      <div className="bar" style={{ height: `${(s.visits / max) * 100}%` }}>
                        <i style={{ height: s.visits ? `${(s.reviewClicks / s.visits) * 100}%` : 0 }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="axis tnum"><span>{shortDay(data.series[0]!.day)}</span><span>{shortDay(data.series[data.series.length - 1]!.day)}</span></div>
                <p className="hint" style={{ margin: 0 }}><span style={{ color: "var(--primary-c)" }}>■</span> klik ulasan &nbsp;<span style={{ color: "var(--high)" }}>■</span> kunjungan</p>
              </>
            )}
          </div>
        </section>
      )}

      {stats && (
        <>
          <section className="sec">
            <h2>Kepuasan pelanggan</h2>
            <div className="card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <span className="n tnum" style={{ fontSize: 28, fontWeight: 700, lineHeight: "34px" }}>{pct(stats.positiveShare)}</span>
                  <span className="mut sm" style={{ display: "block" }}>Sentimen positif dari {stats.total - stats.unanalyzed} masukan</span>
                </div>
                {stats.positiveShare !== null && stats.prevPositiveShare !== null && (() => {
                  const d = Math.round((stats.positiveShare - stats.prevPositiveShare) * 100);
                  return <span className={`badge ${d >= 0 ? "b-ok" : "b-err"}`}>{d >= 0 ? "+" : ""}{d}% vs periode lalu</span>;
                })()}
              </div>
              <div className="divider" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <span className="mut sm" style={{ fontWeight: 600 }}>Distribusi sentimen AI</span>
                <div className="grid2" style={{ gap: 8 }}>
                  {(Object.keys(SENT_BOX) as (keyof typeof SENT_BOX)[]).map((s) => {
                    const analyzed = stats.total - stats.unanalyzed;
                    return <div key={s} className={`pill ${SENT_BOX[s]}`} style={SENT_BOX[s] ? undefined : { background: "var(--low)", color: "var(--mut)" }}>
                      <span>{SENTIMENT_LABEL[s]}</span><span className="tnum">{analyzed > 0 ? pct(stats.sentiment[s] / analyzed) : "–"}</span></div>;
                  })}
                </div>
                {stats.unanalyzed > 0 && <p className="hint" style={{ margin: 0 }}>{stats.unanalyzed} masukan belum dianalisis AI.</p>}
              </div>
              <div className="divider" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span className="mut sm" style={{ fontWeight: 600 }}>Jenis masukan</span>
                <div className="row wrapx tnum" style={{ gap: 4 }}>
                  <span className="badge b-ok">{KIND_LABEL.apresiasi} ({stats.kinds.apresiasi})</span>
                  <span className="badge b-sec">{KIND_LABEL.saran} ({stats.kinds.saran})</span>
                  <span className="badge b-err">{KIND_LABEL.keluhan} ({stats.kinds.keluhan})</span>
                </div>
              </div>
            </div>
          </section>

          <section className="sec">
            <h2>Analitik keluhan</h2>
            <div className="card">
              <div className="grid3 tnum">
                <div className="mini"><b>{stats.complaints.total}</b><span className="mut sm">Total</span></div>
                <div className="mini" style={{ background: "rgba(220,252,231,.5)" }}><b>{stats.complaints.total ? pct(stats.complaints.resolved / stats.complaints.total) : "–"}</b><span className="sm" style={{ color: "var(--on-ok-c)" }}>Selesai</span></div>
                <div className="mini"><b>{fmtDuration(stats.complaints.avgResolveSeconds)}</b><span className="mut sm">Rata-rata</span></div>
              </div>
              <div className="divider" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span className="mut sm" style={{ fontWeight: 600 }}>Kategori keluhan terbanyak</span>
                {stats.complaints.byCategory.length === 0 ? <span className="mut sm">Belum ada keluhan.</span> : (
                  <div className="row wrapx" style={{ gap: 4 }}>{stats.complaints.byCategory.map((c) => <span key={c.category} className="badge" style={{ color: "var(--ink)" }}>{c.category} ({c.n})</span>)}</div>
                )}
              </div>
            </div>
          </section>
        </>
      )}

      {insight && (pro ? <InsightSection /> : <LockedInsight />)}
      {t && <p className="mut sm">Jumlah ulasan dihitung dari klik tombol “Beri Ulasan di Google Maps”, bukan dari data Google.</p>}
    </>
  );
}

function LockedInsight() {
  return (
    <section id="ai-insight" className="sec">
      <div className="sechead"><div className="row" style={{ gap: 4 }}><span style={{ color: "var(--primary)" }}><Icon n="spark" /></span><h2>AI Insight</h2></div><span className="badge b-sec">Pro</span></div>
      <div className="card insight">
        <span className="mut">Laporan AI mingguan dan bulanan (kelebihan, masalah utama, dan rekomendasi) tersedia di paket Pro. Ringkasan AI per masukan tetap berjalan di paket Free sesuai kuota bulanan.</span>
        <a href="#/settings" className="btn">Lihat paket</a>
      </div>
    </section>
  );
}

function InsightSection() {
  const [p, setP] = useState<"weekly" | "monthly">("weekly");
  const [report, setReport] = useState<AiReportDto | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setReport(undefined); setError("");
    api.cardReport(p).then((r) => live && setReport(r), () => live && setReport(null));
    return () => { live = false; };
  }, [p]);

  async function make() {
    setBusy(true); setError("");
    try { setReport(await api.makeCardReport(p)); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Gagal membuat laporan."); }
    finally { setBusy(false); }
  }

  return (
    <section id="ai-insight" className="sec">
      <div className="sechead">
        <div className="row" style={{ gap: 4 }}><span style={{ color: "var(--primary)" }}><Icon n="spark" /></span><h2>AI Insight</h2></div>
        <div className="seg">
          <button className={p === "weekly" ? "on" : ""} onClick={() => setP("weekly")}>Mingguan</button>
          <button className={p === "monthly" ? "on" : ""} onClick={() => setP("monthly")}>Bulanan</button>
        </div>
      </div>
      <div className="card insight">
        {report === undefined && <span className="mut">Memuat…</span>}
        {report === null && (
          <>
            <span className="mut">Belum ada laporan {p === "weekly" ? "mingguan" : "bulanan"}. Laporan dibuat otomatis {p === "weekly" ? "tiap Senin" : "tiap tanggal 1"} pukul 08:00 WIB, atau buat sekarang dari masukan {p === "weekly" ? "7" : "30"} hari terakhir.</span>
            <button onClick={() => void make()} disabled={busy}><Icon n="spark" size={18} />{busy ? "Membuat…" : "Buat laporan sekarang"}</button>
            {error && <p className="err" style={{ margin: 0 }}>{error}</p>}
          </>
        )}
        {report && (
          <>
            <div className="row mut sm tnum" style={{ justifyContent: "space-between" }}>
              <span style={{ fontWeight: 600 }}>{report.periodStart} s/d {report.periodEnd}</span><span>{report.feedbackCount} masukan dianalisis</span>
            </div>
            <p style={{ margin: 0 }}>{report.summary}</p>
            {report.strengths.length > 0 && <div className="blk g"><b>Kelebihan bisnis</b><ul>{report.strengths.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {report.problems.length > 0 && <div className="blk r"><b>Masalah utama</b><ul>{report.problems.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {report.recommendations.length > 0 && <div className="blk b"><b>Rekomendasi perbaikan</b><ul>{report.recommendations.map((x, i) => <li key={i}>{x}</li>)}</ul></div>}
            {report.periodEnd < new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(new Date()) && (
              <button className="sec" onClick={() => void make()} disabled={busy}>{busy ? "Memperbarui…" : "Buat laporan terbaru"}</button>
            )}
            {error && <p className="err" style={{ margin: 0 }}>{error}</p>}
          </>
        )}
      </div>
    </section>
  );
}
