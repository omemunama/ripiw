import { useEffect, useState } from "react";
import type { AnalyticsDto, AnalyticsRange } from "@ripiw/shared";
import type { Period } from "./api";

const RANGES: { id: AnalyticsRange; label: string }[] = [
  { id: "7d", label: "7 hari" },
  { id: "30d", label: "30 hari" },
  { id: "all", label: "Semua waktu" },
];
const nf = new Intl.NumberFormat("id-ID");
const shortDay = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

type Props = {
  title?: string;
  load: (range: AnalyticsRange, period: Period) => Promise<AnalyticsDto>;
  /** Tampilkan pilihan "tempat saat ini / semua tempat". */
  periodToggle?: boolean;
};

export function Analytics({ title = "Analitik", load, periodToggle }: Props) {
  const [range, setRange] = useState<AnalyticsRange>("7d");
  const [period, setPeriod] = useState<Period>("current");
  const [data, setData] = useState<AnalyticsDto | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    setError("");
    load(range, period).then(
      (d) => live && setData(d),
      () => live && setError("Gagal memuat analitik."),
    );
    return () => { live = false; };
  }, [load, range, period]);

  const t = data?.totals;
  const max = Math.max(1, ...(data?.series.map((s) => s.visits) ?? [1]));

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 className="grow" style={{ margin: 0 }}>{title}</h2>
        {periodToggle && (
          <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Periode">
            <option value="current">Tempat saat ini</option>
            <option value="all">Semua tempat</option>
          </select>
        )}
      </div>
      <div className="chips">
        {RANGES.map((r) => (
          <button key={r.id} className={range === r.id ? "chip on" : "chip"} onClick={() => setRange(r.id)}>{r.label}</button>
        ))}
      </div>
      {error && <p className="err">{error}</p>}
      {!data && !error && <p className="mut">Memuat…</p>}
      {t && data && (
        <>
          <div className="tiles">
            <div className="tile"><div className="n">{nf.format(t.visits)}</div><div className="l">Total tap/scan</div></div>
            <div className="tile"><div className="n">{nf.format(t.reviewClicks)}</div><div className="l">Estimasi ulasan terkumpul</div></div>
            <div className="tile"><div className="n">{t.ctr === null ? "–" : `${(t.ctr * 100).toFixed(1).replace(".", ",")}%`}</div><div className="l">Klik ulasan (CTR)</div></div>
            <div className="tile"><div className="n">{nf.format(t.feedbacks)}</div><div className="l">Masukan internal</div></div>
          </div>
          <div className="card">
            <h2>Sumber kunjungan</h2>
            <div className="row" style={{ gap: 20 }}>
              <div><b>{nf.format(t.visitsNfc)}</b> <span className="mut">NFC</span></div>
              <div><b>{nf.format(t.visitsQr)}</b> <span className="mut">QR</span></div>
              {t.visitsDirect > 0 && <div><b>{nf.format(t.visitsDirect)}</b> <span className="mut">Langsung</span></div>}
            </div>
          </div>
          <div className="card">
            <h2>Kunjungan per hari</h2>
            {data.series.length === 0 ? (
              <p className="mut">Belum ada data.</p>
            ) : (
              <>
                <div className="chart" role="img" aria-label="Grafik kunjungan per hari">
                  {data.series.map((s) => (
                    <div key={s.day} className="col" title={`${s.day}: ${s.visits} kunjungan, ${s.reviewClicks} klik ulasan`}>
                      <div className="bar" style={{ height: `${(s.visits / max) * 100}%` }}>
                        <div className="bar k" style={{ height: s.visits ? `${(s.reviewClicks / s.visits) * 100}%` : 0 }} />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="axis"><span>{shortDay(data.series[0]!.day)}</span><span>{shortDay(data.series[data.series.length - 1]!.day)}</span></div>
                <p className="mut"><span style={{ color: "#2563eb" }}>■</span> klik ulasan &nbsp;<span style={{ color: "#93c5fd" }}>■</span> kunjungan</p>
              </>
            )}
          </div>
          <p className="mut">Jumlah ulasan dihitung dari klik tombol “Beri Ulasan di Google Maps”, bukan dari data Google.</p>
        </>
      )}
    </>
  );
}
