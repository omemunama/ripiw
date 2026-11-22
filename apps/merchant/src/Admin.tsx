import { useCallback, useEffect, useState } from "react";
import type { AdminCardDto, FeedbackStatus } from "@ripiw/shared";
import { ApiError, api, type Batch } from "./api";
import { download, fmtDate, pageUrl, qrSvg } from "./lib";
import { Analytics } from "./Analytics";
import { Inbox } from "./Inbox";
import { CardPanel } from "./CardPanel";

const nf = new Intl.NumberFormat("id-ID");

// ---------------- Daftar kartu ----------------
export function AdminCards() {
  const [summary, setSummary] = useState<{ total: number; unclaimed: number; active: number; pro: number } | null>(null);
  const [status, setStatus] = useState<"" | "active" | "unclaimed">("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<{ total: number; items: AdminCardDto[] } | null>(null);
  const [error, setError] = useState("");

  useEffect(() => { api.adminSummary().then(setSummary, () => {}); }, []);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      api.adminCards({ status: status || undefined, q: q || undefined }).then(
        (d) => live && setData(d), () => live && setError("Gagal memuat daftar kartu."));
    }, 200);
    return () => { live = false; clearTimeout(t); };
  }, [status, q]);

  return (
    <>
      {summary && (
        <div className="tiles">
          <div className="tile"><div className="n">{nf.format(summary.total)}</div><div className="l">Total kartu</div></div>
          <div className="tile"><div className="n">{nf.format(summary.active)}</div><div className="l">Aktif</div></div>
          <div className="tile"><div className="n">{nf.format(summary.unclaimed)}</div><div className="l">Belum diaktivasi</div></div>
          <div className="tile"><div className="n">{nf.format(summary.pro)}</div><div className="l">Pro</div></div>
        </div>
      )}
      <div className="chips">
        {([["", "Semua"], ["active", "Aktif"], ["unclaimed", "Belum aktif"]] as const).map(([v, l]) => (
          <button key={v} className={status === v ? "chip on" : "chip"} onClick={() => setStatus(v)}>{l}</button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kode, nama login, tempat, atau pemilik" style={{ marginBottom: 12 }} />
      {error && <p className="err">{error}</p>}
      {data?.items.length === 0 && <div className="card"><b>Tidak ada kartu.</b><p className="mut">Buat batch di tab Batch.</p></div>}
      {data?.items.map((c) => (
        <a key={c.code} href={`#/admin/card/${c.code}`} className="card unit">
          <div className="grow">
            <b>{c.name ?? <span className="mut">Belum diaktivasi</span>}</b>
            <div className="mut">{c.code}{c.alias ? ` · ${c.alias}` : ""}{c.merchantName ? ` · ${c.merchantName}` : ""}</div>
            {c.status === "active" && <div className="mut">{nf.format(c.visits)} kunjungan · {nf.format(c.reviewClicks)} klik ulasan · {nf.format(c.feedbacks)} masukan</div>}
          </div>
          {!c.active && <span className="badge off">Nonaktif</span>}
          {c.lockedUntil && c.lockedUntil > Date.now() / 1000 && <span className="badge off">Terkunci</span>}
          <span className={c.plan === "pro" ? "badge pro" : "badge"}>{c.plan === "pro" ? "Pro" : "Free"}</span>
        </a>
      ))}
      {data && <p className="mut">{data.items.length} dari {data.total} kartu</p>}
    </>
  );
}

// ---------------- Batch ----------------
function csv(batch: Batch) {
  const rows = ["kode,pin,url_qr,url_nfc", ...batch.cards.map((c) => `${c.code},${c.pin},${pageUrl(c.code, "qr")},${pageUrl(c.code, "nfc")}`)];
  return new Blob([rows.join("\n") + "\n"], { type: "text/csv" });
}

/** Lembar QR siap cetak (tanpa PIN; PIN hanya di CSV). */
async function printSheet(batch: Batch) {
  const cells = await Promise.all(batch.cards.map(async (c) => `<div class="c">${await qrSvg(pageUrl(c.code, "qr"))}<div>${c.code}</div></div>`));
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(`<!doctype html><title>QR ${batch.batchId}</title><style>
    body{font-family:system-ui;margin:12mm}.g{display:grid;grid-template-columns:repeat(4,1fr);gap:8mm}
    .c{text-align:center;font:600 11pt monospace;break-inside:avoid}.c svg{width:100%;height:auto}
    @media print{body{margin:6mm}}</style><div class="g">${cells.join("")}</div>`);
  w.document.close();
  w.focus();
}

export function AdminBatch() {
  const [count, setCount] = useState(20);
  const [batch, setBatch] = useState<Batch | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function generate() {
    setBusy(true); setError("");
    try { setBatch(await api.adminBatch(count)); }
    catch (e) { setError(e instanceof ApiError ? e.message : "Gagal membuat batch"); }
    finally { setBusy(false); }
  }

  return (
    <>
      <div className="card">
        <h2>Buat batch kartu</h2>
        <p className="mut" style={{ marginTop: 0 }}>Setiap kartu mendapat kode acak (alamat QR/NFC) dan PIN pasangannya. Maksimal 100 per batch.</p>
        <label htmlFor="cnt">Jumlah kartu</label>
        <input id="cnt" type="number" min={1} max={100} value={count} onChange={(e) => setCount(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} />
        {error && <p className="err">{error}</p>}
        <div className="actions"><button onClick={generate} disabled={busy}>{busy ? "Membuat…" : "Buat batch"}</button></div>
      </div>
      {batch && (
        <div className="card">
          <h2>Batch {batch.batchId} ({batch.cards.length} kartu)</h2>
          <p className="err" style={{ marginTop: 0 }}><b>PIN hanya tampil sekarang.</b> Unduh CSV sebelum meninggalkan halaman ini. PIN tidak bisa dilihat lagi (bisa dibuat ulang per kartu).</p>
          <div className="actions" style={{ marginTop: 0 }}>
            <button onClick={() => download(URL.createObjectURL(csv(batch)), `kartu-${batch.batchId}.csv`)}>Unduh CSV (kode + PIN)</button>
            <button className="sec" onClick={() => void printSheet(batch)}>Cetak lembar QR</button>
          </div>
          <table className="tbl">
            <thead><tr><th>Kode</th><th>PIN</th></tr></thead>
            <tbody>{batch.cards.map((c) => <tr key={c.code}><td>{c.code}</td><td>{c.pin}</td></tr>)}</tbody>
          </table>
        </div>
      )}
    </>
  );
}

// ---------------- Detail kartu ----------------
export function AdminCardDetail({ code }: { code: string }) {
  const [info, setInfo] = useState<Awaited<ReturnType<typeof api.adminCard>> | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [months, setMonths] = useState(12);
  const [newPin, setNewPin] = useState("");
  const [alias, setAlias] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try { setInfo(await api.adminCard(code)); } catch { setError("Kartu tidak ditemukan."); }
  }, [code]);
  useEffect(() => { void reload(); }, [reload]);

  const loadFb = useCallback((status: FeedbackStatus | "") => api.adminFeedback(code, status), [code]);
  const loadAn = useCallback((range: Parameters<typeof api.adminAnalytics>[0]) => api.adminAnalytics(range, code), [code]);

  if (error) return <p className="err">{error} <a href="#/admin">Kembali</a></p>;
  if (!info) return <p className="mut">Memuat…</p>;
  const c = info.card;
  const proActive = c.plan === "pro" && (c.proUntil ?? 0) > Date.now() / 1000;

  async function act(fn: () => Promise<unknown>, ok: string) {
    setMsg(""); setError("");
    try { await fn(); await reload(); setMsg(ok); } catch (e) { setError(e instanceof ApiError ? e.message : "Gagal"); }
  }

  return (
    <>
      <a href="#/admin" className="mut">← Semua kartu</a>
      <div className="card" style={{ marginTop: 8 }}>
        <div className="row">
          <div className="grow">
            <b>{c.name ?? "Belum diaktivasi"}</b>
            <div className="mut">{pageUrl(c.code)}</div>
          </div>
          <span className={proActive ? "badge pro" : "badge"}>{proActive ? "Pro" : "Free"}</span>
        </div>
        <table className="tbl kv">
          <tbody>
            <tr><td>Status</td><td>{c.status === "active" ? "Aktif" : "Belum diaktivasi"}{!c.active ? " (dinonaktifkan)" : ""}</td></tr>
            <tr><td>Nama login</td><td>{c.alias ?? "-"}</td></tr>
            <tr><td>Pemilik</td><td>{c.merchantName ?? "-"}</td></tr>
            <tr><td>WhatsApp</td><td>{c.waNumber ?? "-"}</td></tr>
            <tr><td>Place ID</td><td style={{ wordBreak: "break-all" }}>{c.placeId ?? "-"}</td></tr>
            <tr><td>Diaktivasi</td><td>{c.activatedAt ? fmtDate(c.activatedAt) : "-"}</td></tr>
            <tr><td>Pro sampai</td><td>{c.proUntil ? fmtDate(c.proUntil) : "-"}</td></tr>
            <tr><td>Batch</td><td>{c.batchId ?? "-"}</td></tr>
            <tr><td>PIN</td><td>{c.hasPin ? "Ada" : "Belum ada"}{c.lockedUntil && c.lockedUntil > Date.now() / 1000 ? " (terkunci)" : ""}</td></tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Tindakan</h2>
        <label htmlFor="mo">Tandai lunas</label>
        <div className="row">
          <select id="mo" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
            <option value={6}>6 bulan</option><option value={12}>12 bulan</option>
          </select>
          <button onClick={() => void act(() => api.adminPaid(c.code, months), `Pro diperpanjang ${months} bulan.`)}>Tandai lunas</button>
        </div>
        <div className="actions">
          <button className="sec" onClick={() => void act(async () => setNewPin((await api.adminNewPin(c.code)).pin), "PIN baru dibuat.")}>Buat PIN baru</button>
          <button className="sec" onClick={() => void act(() => api.adminSetActive(c.code, !c.active), c.active ? "Kartu dinonaktifkan." : "Kartu diaktifkan.")}>{c.active ? "Nonaktifkan" : "Aktifkan"}</button>
          {c.status === "active" && (
            <button className="danger" onClick={() => { if (confirm("Kembalikan kartu ke belum diaktivasi? Data historis tetap tersimpan.")) void act(() => api.adminReset(c.code), "Kartu direset."); }}>Reset aktivasi</button>
          )}
        </div>
        <label htmlFor="al2">Nama login</label>
        <div className="row">
          <input id="al2" className="grow" value={alias ?? c.alias ?? ""} onChange={(e) => setAlias(e.target.value)} placeholder="kosong = hapus" autoCapitalize="none" />
          <button onClick={() => void act(async () => { await api.adminSetAlias(c.code, alias ?? c.alias ?? ""); setAlias(null); }, "Nama login disimpan.")}>Simpan</button>
        </div>
        {newPin && <p className="ok">PIN baru: <b style={{ fontSize: 18 }}>{newPin}</b> (hanya tampil sekali)</p>}
        {msg && <p className="ok">{msg}</p>}
      </div>

      {info.places.length > 0 && (
        <div className="card">
          <h2>Riwayat tempat</h2>
          {info.places.map((p, i) => (
            <div key={i} className="mut" style={{ padding: "4px 0" }}>
              <b style={{ color: "var(--ink)" }}>{p.placeName}</b> · {fmtDate(p.startedAt)}{p.endedAt ? ` – ${fmtDate(p.endedAt)}` : " – sekarang"}
            </div>
          ))}
        </div>
      )}

      <Analytics title="Analitik kartu" load={loadAn} />
      <div style={{ height: 12 }} />
      <Inbox title="Masukan kartu" load={loadFb} setStatus={(id, st) => api.adminSetFeedbackStatus(id, st)} />
      <CardPanel slug={c.code} />
    </>
  );
}
