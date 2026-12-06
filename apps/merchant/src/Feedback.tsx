import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  FEEDBACK_CATEGORIES, FEEDBACK_KINDS, FEEDBACK_OUTCOMES, FEEDBACK_STATUSES, FREE_FEEDBACK_DAYS, OUTCOME_LABEL, PRIORITIES, contactMessage, normalizeWa, whatsappUrl,
  type FeedbackDetailDto, type FeedbackDto, type FeedbackOutcome, type FeedbackStatus, type FeedbackUpdate,
} from "@ripiw/shared";
import { ApiError, type Period } from "./api";
import { fmtDateTime } from "./lib";
import {
  Icon, KIND_LABEL, PRIORITY_LABEL, SENTIMENT_CLASS, SENTIMENT_LABEL, SRC_LABEL, STATUS_LABEL, kindClass, relTime, statusClass,
} from "./ui";

export type FeedbackOps = {
  /** Awalan hash, mis. "#/feedback" atau "#/admin/feedback". */
  base: string;
  list: (period: Period) => Promise<FeedbackDto[]>;
  get: (id: string) => Promise<FeedbackDetailDto>;
  update: (id: string, upd: FeedbackUpdate) => Promise<FeedbackDetailDto>;
  /** Sesi merchant: membuka detail menandai masukan sudah dibaca, dan tombol WhatsApp dicatat sebagai "sudah dihubungi". */
  autoRead?: boolean;
};

const who = (f: FeedbackDto) => `${f.customerName || "Anonim"}${f.src ? ` • ${SRC_LABEL[f.src]}` : ""}`;

/** Aksi cepat di kartu: baru -> ditangani; ditangani (keluhan/belum diklasifikasi) -> selesai. Dibaca dicatat otomatis saat dibuka. */
export function quickAction(f: Pick<FeedbackDto, "status" | "kind">): { label: string; next: FeedbackStatus } | null {
  if (f.status === "baru") return { label: "Tandai ditangani", next: "diproses" };
  if (f.status === "diproses" && f.kind !== "saran" && f.kind !== "apresiasi") return { label: "Selesai", next: "selesai" };
  return null;
}

export function FeedbackCard({ f, base, showUnit, onAction }: { f: FeedbackDto; base: string; showUnit?: boolean; onAction?: (f: FeedbackDto, next: FeedbackStatus) => void }) {
  const st = `${STATUS_LABEL[f.status]}${f.status !== "selesai" && f.priority ? ` • ${PRIORITY_LABEL[f.priority]}` : f.kind ? ` • ${KIND_LABEL[f.kind]}` : ""}`;
  const act = onAction ? quickAction(f) : null;
  const urgent = f.status === "baru" && f.kind === "keluhan" && f.priority === "tinggi";
  return (
    <div className={`fb ${f.readAt === null && f.status !== "selesai" ? "unread" : f.status === "selesai" ? "done" : ""}`}>
      <a href={`${base}/${f.id}`} className="fbm">
        <div className="top">
          <div className="tags">
            <span className={`badge ${statusClass(f)}`}>{st}</span>
            {f.category && <span className="badge">{f.category}</span>}
            {f.outcome && <span className="badge b-ok">{OUTCOME_LABEL[f.outcome]}</span>}
          </div>
          <span className="mut sm tnum" style={{ flex: "none" }}>{relTime(f.createdAt)}</span>
        </div>
        <div className="who">
          <span>{showUnit ? `${f.unitName} · ` : ""}{who(f)}</span>
          {f.sentiment && <b className={SENTIMENT_CLASS[f.sentiment]}>Sentimen: {SENTIMENT_LABEL[f.sentiment]}</b>}
        </div>
        <p className="clamp">{f.message}</p>
        {f.status === "selesai" && f.handledNote ? (
          <div className="foot plain"><span className="row"><Icon n="done" size={16} />{f.handledNote}</span></div>
        ) : f.aiSummary || f.aiTags.length ? (
          <div className="foot">
            <span className="ai"><Icon n="spark" size={16} /><span>AI: {f.aiSummary ?? f.aiTags.map((t) => t.replace(/_/g, " ")).join(" & ")}</span></span>
            <Icon n="chevron" size={18} />
          </div>
        ) : null}
      </a>
      {act && (
        <div className="qa">
          <button className={urgent || act.next === "selesai" ? "" : "sec"} onClick={() => onAction!(f, act.next)}>
            <Icon n="done" size={16} />{act.label}
          </button>
        </div>
      )}
    </div>
  );
}

export function Inbox({ title = "Masukan & Keluhan", ops, showUnit, periodToggle, freeNote, initialStatus, footer }: {
  title?: string; ops: FeedbackOps; showUnit?: boolean; periodToggle?: boolean; freeNote?: boolean; initialStatus?: FeedbackStatus | ""; footer?: ReactNode;
}) {
  const [all, setAll] = useState<FeedbackDto[] | null>(null);
  const [status, setStatus] = useState<FeedbackStatus | "">(initialStatus ?? "");
  const [kind, setKind] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [period, setPeriod] = useState<Period>("current");
  const [error, setError] = useState("");
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [toast, setToast] = useState<{ id: string; prev: FeedbackStatus; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    setError("");
    ops.list(period).then((d) => live && setAll(d), () => live && setError("Gagal memuat masukan."));
    return () => { live = false; };
  }, [ops, period]);

  const counts = useMemo(() => {
    const c = { baru: 0, diproses: 0, selesai: 0 };
    for (const f of all ?? []) c[f.status]++;
    return c;
  }, [all]);
  const shown = (all ?? []).filter((f) =>
    pinned.has(f.id) || (!status || f.status === status) && (!kind || f.kind === kind) && (!category || f.category === category) && (!priority || f.priority === priority));

  useEffect(() => { setPinned(new Set()); }, [status, kind, category, priority, period]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  const setLocal = (id: string, s: FeedbackStatus) => setAll((cur) => cur && cur.map((x) => (x.id === id ? { ...x, status: s, readAt: x.readAt ?? Math.floor(Date.now() / 1000) } : x)));
  async function act(f: FeedbackDto, next: FeedbackStatus) {
    const prev = f.status;
    setPinned((p) => new Set(p).add(f.id));
    setLocal(f.id, next);
    setToast({ id: f.id, prev, text: next === "selesai" ? "Ditandai selesai" : "Ditandai ditangani" });
    try { await ops.update(f.id, { status: next }); }
    catch { setLocal(f.id, prev); setToast(null); setError("Gagal mengubah status. Coba lagi."); }
  }
  async function undo() {
    if (!toast) return;
    const { id, prev } = toast;
    setToast(null);
    setLocal(id, prev);
    try { await ops.update(id, { status: prev }); } catch { setError("Gagal membatalkan. Muat ulang halaman."); }
  }

  return (
    <>
      <div className="col-gap" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="sechead">
          <h1 className="pg">{title}</h1>
          <span className="mut sm tnum">{all?.length ?? 0} total</span>
        </div>
        {periodToggle && (
          <select value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Periode">
            <option value="current">Tempat saat ini</option>
            <option value="all">Semua tempat</option>
          </select>
        )}
        <div className="chips" role="tablist" aria-label="Filter status penanganan">
          <button className={status === "" ? "chip on" : "chip"} aria-pressed={status === ""} onClick={() => setStatus("")}>Semua</button>
          {FEEDBACK_STATUSES.map((s) => (
            <button key={s} className={status === s ? "chip on" : "chip"} aria-pressed={status === s} onClick={() => setStatus(s)}>{STATUS_LABEL[s]} ({counts[s]})</button>
          ))}
        </div>
        <div className="grid3">
          <select aria-label="Filter jenis" value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">Semua jenis</option>
            {FEEDBACK_KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </select>
          <select aria-label="Filter kategori" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">Kategori</option>
            {FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select aria-label="Filter prioritas" value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="">Prioritas</option>
            {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </select>
        </div>
      </div>
      {error && <p className="err">{error}</p>}
      {all === null && !error && <p className="mut">Memuat…</p>}
      {all && shown.length === 0 && (
        <div className="card"><b>{all.length === 0 ? "Belum ada masukan." : "Tidak ada masukan yang cocok."}</b>
          <span className="mut">{all.length === 0 ? "Masukan dari pelanggan akan muncul di sini." : "Coba ubah filter."}</span></div>
      )}
      <section aria-label="Daftar masukan pelanggan" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {shown.map((f) => <FeedbackCard key={f.id} f={f} base={ops.base} showUnit={showUnit} onAction={(x, n) => void act(x, n)} />)}
      </section>
      {toast && <div className="toast" role="status"><span>{toast.text}</span><button className="ghost" onClick={() => void undo()}>Urungkan</button></div>}
      {freeNote && <p className="mut sm">Paket Gratis menampilkan masukan {FREE_FEEDBACK_DAYS} hari terakhir. Yang lebih lama tersimpan dan terlihat lagi saat Pro aktif.</p>}
      {footer}
    </>
  );
}

export function FeedbackDetail({ id, ops, backHref }: { id: string; ops: FeedbackOps; backHref: string }) {
  const [f, setF] = useState<FeedbackDetailDto | null>(null);
  const [status, setStatus] = useState<FeedbackStatus>("baru");
  const [outcome, setOutcome] = useState<FeedbackOutcome | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState("");

  const sync = useCallback((d: FeedbackDetailDto) => { setF(d); setStatus(d.status); setOutcome(d.outcome); }, []);
  useEffect(() => {
    ops.get(id).then((d) => {
      sync(d);
      // Merchant membuka masukan = sudah dibaca (status penanganan tidak berubah).
      if (ops.autoRead && d.readAt === null) ops.update(id, { read: true }).then(sync, () => {});
    }, () => setError("Masukan tidak ditemukan."));
  }, [ops, id, sync]);

  async function run(fn: () => Promise<FeedbackDetailDto>, ok: string) {
    setBusy(true); setFieldErr({}); setSaved(""); setError("");
    try { sync(await fn()); setSaved(ok); return true; }
    catch (e) { if (e instanceof ApiError) { setFieldErr(e.errors); setError(e.errors.form ?? ""); } else setError("Terjadi kesalahan"); return false; }
    finally { setBusy(false); }
  }

  if (error && !f) return <><a href={backHref} className="mut">← Kembali</a><p className="err">{error}</p></>;
  if (!f) return <p className="mut">Memuat…</p>;
  const wa = f.customerWa && f.contactConsent ? normalizeWa(f.customerWa) : null;

  return (
    <>
      <div className="sechead">
        <a href={backHref} className="iconbtn sm" aria-label="Kembali ke daftar masukan"><Icon n="back" /></a>
        {f.outcome && <span className="badge b-ok">{OUTCOME_LABEL[f.outcome]}</span>}
        {f.priority && f.status !== "selesai" && <span className={`badge ${f.priority === "tinggi" ? "b-err" : f.priority === "sedang" ? "b-warn" : "b-ok"}`}>Prioritas {PRIORITY_LABEL[f.priority]}</span>}
      </div>

      <section className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div className="row" style={{ gap: 4 }}>
            {f.kind && <span className={`badge ${kindClass(f.kind)}`}>{KIND_LABEL[f.kind]}</span>}
            {f.category && <span className="badge">{f.category}</span>}
          </div>
          <span className="mut sm tnum">{fmtDateTime(f.createdAt)}</span>
        </div>
        <p className="big-q">“{f.message}”</p>
        <div className="row wrapx divider mut sm" style={{ gap: 12 }}>
          <span className="row" style={{ gap: 4 }}><Icon n="person" size={16} />{f.customerName || "Anonim"}</span>
          {f.src && <span className="row" style={{ gap: 4 }}><Icon n="qr" size={16} />Sumber: {SRC_LABEL[f.src]}</span>}
          {f.contactConsent && <span className="row t-ok" style={{ gap: 4 }}><Icon n="done" size={16} />Izinkan dihubungi</span>}
        </div>
        {wa && (
          <a className="btn good" target="_blank" rel="noopener"
            href={whatsappUrl(wa, contactMessage({ customerName: f.customerName, unitName: f.unitName, category: f.category }))}
            onClick={() => { if (ops.autoRead) void ops.update(id, { contacted: true }).then(sync, () => {}); }}>
            <Icon n="chat" size={18} />Hubungi pelanggan via WhatsApp
          </a>
        )}
        {wa && <p className="hint" style={{ margin: 0 }}>Teks sapaan sudah disiapkan dan bisa Anda ubah sebelum dikirim. Menekan tombol ini dicatat sebagai “sudah dihubungi”.</p>}
        {f.customerWa && !f.contactConsent && <p className="hint">Pelanggan mengisi nomor WhatsApp tetapi tidak mengizinkan dihubungi.</p>}
      </section>

      <section className="sec">
        <div className="sechead">
          <div className="row" style={{ gap: 4 }}><span className="t-ok" style={{ color: "var(--primary)" }}><Icon n="spark" /></span><h2>Ringkasan otomatis</h2></div>
          {f.sentiment && <span className="sm t-ok" style={{ fontWeight: 600 }}>Selesai dianalisis</span>}
        </div>
        {f.sentiment ? (
          <div className="card">
            <div className="grid2" style={{ gap: 8 }}>
              <div className="mini" style={{ textAlign: "left" }}><span className="mut sm">Sentimen</span><b className={SENTIMENT_CLASS[f.sentiment]} style={{ fontSize: 14 }}>{SENTIMENT_LABEL[f.sentiment]}</b></div>
              <div className="mini" style={{ textAlign: "left" }}><span className="mut sm">Jenis masukan</span><b style={{ fontSize: 14 }}>{f.kind ? KIND_LABEL[f.kind] : "–"}</b></div>
            </div>
            {f.aiSummary && <div><span className="mut sm" style={{ fontWeight: 600 }}>Ringkasan</span><p style={{ margin: "4px 0 0" }}>{f.aiSummary}</p></div>}
            {f.aiAction && <div className="callout"><b>Saran tindakan AI</b><span>{f.aiAction}</span></div>}
            {f.aiTags.length > 0 && <div className="row wrapx" style={{ gap: 4 }}>{f.aiTags.map((t) => <span key={t} className="tag">#{t}</span>)}</div>}
            <div className="grid2 divider" style={{ gap: 8 }}>
              <label className="fld"><span className="mut sm" style={{ fontWeight: 600 }}>Kategori (koreksi)</span>
                <select value={f.category ?? ""} disabled={busy} onChange={(e) => e.target.value && void run(() => ops.update(id, { category: e.target.value as FeedbackUpdate["category"] }), "Kategori diperbarui.")}>
                  {!f.category && <option value="">Pilih</option>}
                  {FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select></label>
              <label className="fld"><span className="mut sm" style={{ fontWeight: 600 }}>Prioritas (koreksi)</span>
                <select value={f.priority ?? ""} disabled={busy} onChange={(e) => e.target.value && void run(() => ops.update(id, { priority: e.target.value as FeedbackUpdate["priority"] }), "Prioritas diperbarui.")}>
                  {!f.priority && <option value="">Pilih</option>}
                  {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
                </select></label>
            </div>
          </div>
        ) : (
          <div className="card"><span className="mut">Belum dianalisis AI. Anda tetap bisa menangani masukan ini secara manual.</span>
            <div className="grid2" style={{ gap: 8 }}>
              <label className="fld"><span className="mut sm" style={{ fontWeight: 600 }}>Kategori</span>
                <select value={f.category ?? ""} disabled={busy} onChange={(e) => e.target.value && void run(() => ops.update(id, { category: e.target.value as FeedbackUpdate["category"] }), "Kategori diperbarui.")}>
                  {!f.category && <option value="">Pilih</option>}
                  {FEEDBACK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select></label>
              <label className="fld"><span className="mut sm" style={{ fontWeight: 600 }}>Prioritas</span>
                <select value={f.priority ?? ""} disabled={busy} onChange={(e) => e.target.value && void run(() => ops.update(id, { priority: e.target.value as FeedbackUpdate["priority"] }), "Prioritas diperbarui.")}>
                  {!f.priority && <option value="">Pilih</option>}
                  {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
                </select></label>
            </div>
          </div>
        )}
      </section>

      <section className="sec">
        <h2>Penanganan keluhan</h2>
        <form className="card" onSubmit={(e) => { e.preventDefault(); void run(() => ops.update(id, { status, outcome: outcome && outcome !== f.outcome ? outcome : undefined, note: note.trim() || undefined }), "Penanganan disimpan.").then((ok) => ok && setNote("")); }}>
          <div className="stack" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontWeight: 600 }}>Ubah status</span>
            <div className="wf">
              {FEEDBACK_STATUSES.map((s) => <button type="button" key={s} className={status === s ? "on" : ""} onClick={() => setStatus(s)}>{STATUS_LABEL[s]}</button>)}
            </div>
          </div>
          <div className="stack" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <span style={{ fontWeight: 600 }}>Hasil <span className="mut" style={{ fontWeight: 400 }}>(opsional)</span></span>
            <div className="chips" style={{ flexWrap: "wrap", overflowX: "visible" }}>
              {FEEDBACK_OUTCOMES.map((o) => (
                <button type="button" key={o} className={outcome === o ? "chip on" : "chip"} aria-pressed={outcome === o}
                  onClick={() => { setOutcome(outcome === o ? null : o); if (outcome !== o && status === "baru") setStatus("diproses"); }}>{OUTCOME_LABEL[o]}</button>
              ))}
            </div>
          </div>
          <label className="fld"><span style={{ fontWeight: 600 }}>Catatan penanganan <span className="mut" style={{ fontWeight: 400 }}>(opsional)</span></span>
            <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} placeholder="Boleh dikosongkan. Tulis tindakan yang dilakukan jika ingin dicatat…" /></label>
          {fieldErr.note && <p className="err" style={{ margin: 0 }}>{fieldErr.note}</p>}
          {error && !fieldErr.note && <p className="err" style={{ margin: 0 }}>{error}</p>}
          {saved && <p className="ok" style={{ margin: 0 }}>{saved}</p>}
          <button type="submit" className="block" disabled={busy}>Simpan penanganan</button>
        </form>
      </section>

      <section className="sec">
        <h2>Riwayat status</h2>
        <div className="card tl">
          {f.history.map((h, i) => (
            <div className="it" key={i}>
              <span className="dotx" />
              <div><b>{h.status === "baru" && h.actor === "system" ? "Keluhan diterima (Baru)" : `Status: ${STATUS_LABEL[h.status]}`}</b>
                <span className="mut sm tnum">{fmtDateTime(h.createdAt)} • {h.actor === "system" ? "Sistem" : h.actor === "admin" ? "Admin" : "Pemilik"}</span>
                {h.note && <div style={{ marginTop: 2 }}>{h.note}</div>}</div>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
