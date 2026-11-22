import { useCallback, useEffect, useState } from "react";
import { FEEDBACK_STATUSES, FREE_FEEDBACK_DAYS, normalizeWa, type FeedbackDto, type FeedbackStatus, type UnitDto } from "@ripiw/shared";
import { api } from "./api";

const LABEL: Record<FeedbackStatus, string> = { baru: "Baru", diproses: "Diproses", selesai: "Selesai" };
const fmt = (sec: number) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(sec * 1000));

export function Inbox({ units }: { units: UnitDto[] }) {
  const [items, setItems] = useState<FeedbackDto[] | null>(null);
  const [unitId, setUnitId] = useState("");
  const [status, setStatus] = useState<FeedbackStatus | "">("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      setItems(await api.listFeedback({ unitId: unitId || undefined, status: status || undefined }));
    } catch {
      setError("Gagal memuat masukan.");
    }
  }, [unitId, status]);
  useEffect(() => { void load(); }, [load]);

  async function setSt(id: string, st: FeedbackStatus) {
    const prev = items;
    setItems((cur) => cur?.map((f) => (f.id === id ? { ...f, status: st } : f)) ?? null);
    try { await api.setFeedbackStatus(id, st); } catch { setItems(prev); setError("Gagal memperbarui status."); }
  }

  const hasFree = units.some((u) => u.plan === "free");

  return (
    <>
      <div className="row" style={{ marginBottom: 12 }}>
        <h2 className="grow" style={{ margin: 0 }}>Masukan &amp; Keluhan</h2>
        {units.length > 1 && (
          <select value={unitId} onChange={(e) => setUnitId(e.target.value)} aria-label="Unit">
            <option value="">Semua unit</option>
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        )}
      </div>
      <div className="chips">
        <button className={status === "" ? "chip on" : "chip"} onClick={() => setStatus("")}>Semua</button>
        {FEEDBACK_STATUSES.map((s) => (
          <button key={s} className={status === s ? "chip on" : "chip"} onClick={() => setStatus(s)}>{LABEL[s]}</button>
        ))}
      </div>
      {error && <p className="err">{error}</p>}
      {items === null && !error && <p className="mut">Memuat…</p>}
      {items?.length === 0 && (
        <div className="card"><b>Belum ada masukan.</b><p className="mut">Masukan dari pelanggan akan muncul di sini.</p></div>
      )}
      {items?.map((f) => {
        const wa = f.customerWa ? normalizeWa(f.customerWa) : null;
        return (
          <div key={f.id} className="card fb">
            <div className="meta">
              <span className={`st ${f.status}`}>{LABEL[f.status]}</span>
              {f.category && <span className="badge">{f.category}</span>}
              <span className="mut">{f.unitName}</span>
              <span className="mut" style={{ marginLeft: "auto" }}>{fmt(f.createdAt)}</span>
            </div>
            <p>{f.message}</p>
            {(f.customerName || f.customerWa) && (
              <div className="mut">{[f.customerName, f.customerWa].filter(Boolean).join(" · ")}</div>
            )}
            <div className="actions">
              {FEEDBACK_STATUSES.filter((s) => s !== f.status).map((s) => (
                <button key={s} className="sec" onClick={() => setSt(f.id, s)}>Tandai {LABEL[s].toLowerCase()}</button>
              ))}
              {wa && (
                <a href={`https://wa.me/${wa}`} target="_blank" rel="noopener"><button className="sec">Hubungi via WA</button></a>
              )}
            </div>
          </div>
        );
      })}
      {hasFree && (
        <p className="mut">Paket Free menampilkan riwayat masukan {FREE_FEEDBACK_DAYS} hari terakhir.</p>
      )}
    </>
  );
}
