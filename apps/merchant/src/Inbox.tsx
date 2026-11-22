import { useCallback, useEffect, useState } from "react";
import { FEEDBACK_STATUSES, FREE_FEEDBACK_DAYS, normalizeWa, type FeedbackDto, type FeedbackStatus } from "@ripiw/shared";
import type { Period } from "./api";
import { fmtDateTime } from "./lib";

const LABEL: Record<FeedbackStatus, string> = { baru: "Baru", diproses: "Diproses", selesai: "Selesai" };

type Props = {
  title?: string;
  load: (status: FeedbackStatus | "", period: Period) => Promise<FeedbackDto[]>;
  setStatus: (id: string, status: FeedbackStatus) => Promise<unknown>;
  showUnit?: boolean;
  /** Tampilkan pilihan "tempat saat ini / semua tempat" (merchant yang pernah ganti tempat). */
  periodToggle?: boolean;
  freeNote?: boolean;
};

export function Inbox({ title = "Masukan & Keluhan", load, setStatus, showUnit, periodToggle, freeNote }: Props) {
  const [items, setItems] = useState<FeedbackDto[] | null>(null);
  const [status, setSt] = useState<FeedbackStatus | "">("");
  const [period, setPeriod] = useState<Period>("current");
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setError("");
    try { setItems(await load(status, period)); } catch { setError("Gagal memuat masukan."); }
  }, [load, status, period]);
  useEffect(() => { void reload(); }, [reload]);

  async function change(id: string, st: FeedbackStatus) {
    const prev = items;
    setItems((cur) => cur?.map((f) => (f.id === id ? { ...f, status: st } : f)) ?? null);
    try { await setStatus(id, st); } catch { setItems(prev); setError("Gagal memperbarui status."); }
  }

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
        <button className={status === "" ? "chip on" : "chip"} onClick={() => setSt("")}>Semua</button>
        {FEEDBACK_STATUSES.map((s) => (
          <button key={s} className={status === s ? "chip on" : "chip"} onClick={() => setSt(s)}>{LABEL[s]}</button>
        ))}
      </div>
      {error && <p className="err">{error}</p>}
      {items === null && !error && <p className="mut">Memuat…</p>}
      {items?.length === 0 && <div className="card"><b>Belum ada masukan.</b><p className="mut">Masukan dari pelanggan akan muncul di sini.</p></div>}
      {items?.map((f) => {
        const wa = f.customerWa ? normalizeWa(f.customerWa) : null;
        return (
          <div key={f.id} className="card fb">
            <div className="meta">
              <span className={`st ${f.status}`}>{LABEL[f.status]}</span>
              {f.category && <span className="badge">{f.category}</span>}
              {showUnit && <span className="mut">{f.unitName}</span>}
              <span className="mut" style={{ marginLeft: "auto" }}>{fmtDateTime(f.createdAt)}</span>
            </div>
            <p>{f.message}</p>
            {(f.customerName || f.customerWa) && <div className="mut">{[f.customerName, f.customerWa].filter(Boolean).join(" · ")}</div>}
            <div className="actions">
              {FEEDBACK_STATUSES.filter((s) => s !== f.status).map((s) => (
                <button key={s} className="sec" onClick={() => change(f.id, s)}>Tandai {LABEL[s].toLowerCase()}</button>
              ))}
              {wa && <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener"><button className="sec">Hubungi via WA</button></a>}
            </div>
          </div>
        );
      })}
      {freeNote && <p className="mut">Paket Free menampilkan riwayat masukan {FREE_FEEDBACK_DAYS} hari terakhir.</p>}
    </>
  );
}
