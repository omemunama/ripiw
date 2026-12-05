// Permintaan fitur: merchant menulis kebutuhan, admin membalas dan mengatur statusnya.
import { useCallback, useEffect, useState } from "react";
import { REQUEST_LIMITS, REQUEST_STATUSES, type FeatureRequestDetailDto, type FeatureRequestDto, type RequestStatus } from "@ripiw/shared";
import { ApiError } from "./api";
import { Icon, relTime } from "./ui";

export type RequestOps = {
  base: string; // mis. "#/requests" atau "#/admin/requests"
  admin: boolean;
  list: () => Promise<{ items: FeatureRequestDto[]; unread: number }>;
  get: (id: string) => Promise<FeatureRequestDetailDto>;
  send: (id: string, body: string) => Promise<FeatureRequestDetailDto>;
  create?: (v: { title: string; body: string }) => Promise<FeatureRequestDetailDto>;
  setStatus?: (id: string, status: RequestStatus) => Promise<FeatureRequestDetailDto>;
};

export const REQ_STATUS_LABEL: Record<RequestStatus, string> = {
  baru: "Terkirim", dipertimbangkan: "Dipertimbangkan", direncanakan: "Direncanakan", selesai: "Selesai", ditolak: "Tidak dilanjutkan",
};
const ADMIN_STATUS_LABEL: Record<RequestStatus, string> = { ...REQ_STATUS_LABEL, baru: "Baru" };
const statusBadge = (s: RequestStatus) => (s === "selesai" ? "b-ok" : s === "ditolak" ? "b-err" : s === "direncanakan" ? "b-sec" : s === "dipertimbangkan" ? "b-warn" : "");
const errText = (e: unknown) => (e instanceof ApiError ? e.message : "Terjadi kesalahan");

function Item({ r, ops }: { r: FeatureRequestDto; ops: RequestOps }) {
  return (
    <a href={`${ops.base}/${r.id}`} className="fb">
      <div className="top">
        <div className="tags">
          <span className={`badge ${statusBadge(r.status)}`}>{(ops.admin ? ADMIN_STATUS_LABEL : REQ_STATUS_LABEL)[r.status]}</span>
          {r.unread && <span className="badge b-err">{ops.admin ? "Pesan baru" : "Ada balasan"}</span>}
        </div>
        <span className="mut sm tnum" style={{ flex: "none" }}>{relTime(r.updatedAt)}</span>
      </div>
      {ops.admin && <div className="who"><span>{r.unitName ?? r.unitCode}</span></div>}
      <b>{r.title}</b>
      <p className="clamp mut">{r.lastFrom === "admin" ? "Admin: " : ops.admin ? "Merchant: " : "Anda: "}{r.snippet}</p>
    </a>
  );
}

function NewRequest({ ops, onDone }: { ops: RequestOps; onDone: (id: string) => void }) {
  const [t, setT] = useState("");
  const [b, setB] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try { const r = await ops.create!({ title: t, body: b }); onDone(r.id); }
    catch (x) { setErr(x instanceof ApiError ? Object.values(x.errors)[0] ?? "Gagal mengirim" : "Gagal mengirim"); }
    finally { setBusy(false); }
  }
  return (
    <form className="card" onSubmit={(e) => void submit(e)}>
      <label className="fld"><span style={{ fontWeight: 600 }}>Judul kebutuhan</span>
        <input value={t} onChange={(e) => setT(e.target.value)} maxLength={100} placeholder="mis. Sistem booking meja" /></label>
      <label className="fld"><span style={{ fontWeight: 600 }}>Ceritakan kebutuhannya</span>
        <textarea value={b} onChange={(e) => setB(e.target.value)} maxLength={1500} rows={5} placeholder="Apa yang ingin dicapai, siapa yang memakai, dan seberapa sering?" />
        <span className="hint">Admin akan membalas di sini. Belum tentu semua permintaan dikerjakan; kami akan memberi kabar statusnya.</span></label>
      {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
      <button type="submit" className="block" disabled={busy}><Icon n="send" size={18} />{busy ? "Mengirim…" : "Kirim permintaan"}</button>
    </form>
  );
}

export function RequestList({ ops, backHref }: { ops: RequestOps; backHref: string }) {
  const [items, setItems] = useState<FeatureRequestDto[] | null>(null);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<RequestStatus | "">("");
  useEffect(() => { ops.list().then((r) => setItems(r.items), () => setError("Gagal memuat permintaan.")); }, [ops]);
  const shown = items?.filter((i) => !filter || i.status === filter) ?? [];
  return (
    <>
      <div className="sechead"><a href={backHref} className="iconbtn sm" aria-label="Kembali"><Icon n="back" /></a><h1 className="pg grow" style={{ marginLeft: 8 }}>{ops.admin ? "Permintaan fitur" : "Ajukan fitur"}</h1></div>
      {!ops.admin && (
        <>
          <p className="mut">Butuh fitur yang belum ada? Tulis kebutuhan toko Anda. Pengembang membaca semuanya dan membalas langsung di sini.</p>
          {open ? <NewRequest ops={ops} onDone={(id) => { location.hash = `${ops.base.slice(1)}/${id}`; }} /> : <button className="block" onClick={() => setOpen(true)}><Icon n="bulb" size={18} />Tulis permintaan baru</button>}
          <span className="hint" style={{ margin: 0 }}>Batas {REQUEST_LIMITS.newPerDay} permintaan baru per hari.</span>
        </>
      )}
      {ops.admin && (
        <div className="chips">
          <button className={filter === "" ? "chip on" : "chip"} onClick={() => setFilter("")}>Semua</button>
          {REQUEST_STATUSES.map((s) => <button key={s} className={filter === s ? "chip on" : "chip"} onClick={() => setFilter(s)}>{ADMIN_STATUS_LABEL[s]}</button>)}
        </div>
      )}
      {error && <p className="err">{error}</p>}
      {!items && !error && <p className="mut">Memuat…</p>}
      {items && shown.length === 0 && <p className="mut">{ops.admin ? "Belum ada permintaan." : "Belum ada permintaan. Tulis yang pertama di atas."}</p>}
      <section aria-label="Daftar permintaan" style={{ display: "flex", flexDirection: "column", gap: 12 }}>{shown.map((r) => <Item key={r.id} r={r} ops={ops} />)}</section>
    </>
  );
}

export function RequestThread({ id, ops, backHref }: { id: string; ops: RequestOps; backHref: string }) {
  const [d, setD] = useState<FeatureRequestDetailDto | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = useCallback(() => ops.get(id).then(setD, () => setError("Permintaan tidak ditemukan.")), [ops, id]);
  useEffect(() => { void load(); }, [load]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true); setErr("");
    try { setD(await ops.send(id, text)); setText(""); } catch (x) { setErr(errText(x)); } finally { setBusy(false); }
  }
  async function status(s: RequestStatus) {
    setErr("");
    try { setD(await ops.setStatus!(id, s)); } catch (x) { setErr(errText(x)); }
  }

  if (error) return <p className="err">{error} <a href={backHref}>Kembali</a></p>;
  if (!d) return <p className="mut">Memuat…</p>;
  const mine = ops.admin ? "admin" : "merchant";
  return (
    <>
      <div className="sechead"><a href={backHref} className="iconbtn sm" aria-label="Kembali"><Icon n="back" /></a><h1 className="pg grow" style={{ marginLeft: 8, fontSize: 18 }}>{d.title}</h1></div>
      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <span className="mut sm">{ops.admin ? `${d.unitName ?? d.unitCode} · ` : ""}Diajukan {relTime(d.createdAt)}</span>
        {ops.admin && ops.setStatus
          ? <select value={d.status} onChange={(e) => void status(e.target.value as RequestStatus)} aria-label="Status" style={{ width: "auto" }}>
              {REQUEST_STATUSES.map((s) => <option key={s} value={s}>{ADMIN_STATUS_LABEL[s]}</option>)}
            </select>
          : <span className={`badge ${statusBadge(d.status)}`}>{REQ_STATUS_LABEL[d.status]}</span>}
      </div>
      <div className="thread">
        {d.messages.map((m) => (
          <div key={m.id} className={`msg ${m.from === mine ? "me" : "them"}`}>
            <span className="who">{m.from === "admin" ? "Admin ripiw.id" : ops.admin ? (d.unitName ?? d.unitCode ?? "Merchant") : "Anda"} · {relTime(m.createdAt)}</span>
            <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{m.body}</p>
          </div>
        ))}
      </div>
      <form className="card" onSubmit={(e) => void send(e)}>
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1500} rows={3} placeholder={ops.admin ? "Tulis balasan untuk merchant…" : "Tulis pesan atau jawaban…"} aria-label="Pesan" />
        {err && <p className="err" style={{ margin: 0 }}>{err}</p>}
        <button type="submit" className="block" disabled={busy || !text.trim()}><Icon n="send" size={18} />{busy ? "Mengirim…" : ops.admin ? "Kirim balasan" : "Kirim"}</button>
      </form>
    </>
  );
}
