import { useCallback, useEffect, useMemo, useState } from "react";
import type { AdminCardDto, AiUsageDto, AnalyticsRange } from "@ripiw/shared";
import { ApiError, api, type Batch, type TelegramStatus } from "./api";
import { download, downloadDesign, fmtDate, pageUrl, qrSvg } from "./lib";
import { Analytics } from "./Analytics";
import { Inbox, type FeedbackOps } from "./Feedback";
import { CardPanel } from "./CardPanel";
import { Icon } from "./ui";

const nf = new Intl.NumberFormat("id-ID");

// ---------------- Daftar kartu ----------------
export function AdminCards() {
  const [status, setStatus] = useState<"" | "active" | "unclaimed">("");
  const [q, setQ] = useState("");
  const [data, setData] = useState<{ total: number; items: AdminCardDto[] } | null>(null);
  const [error, setError] = useState("");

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
      <div className="chips">
        {([["", "Semua"], ["active", "Aktif"], ["unclaimed", "Belum aktif"]] as const).map(([v, l]) => (
          <button key={v} className={status === v ? "chip on" : "chip"} onClick={() => setStatus(v)}>{l}</button>
        ))}
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cari kode, nama login, tempat, atau pemilik" style={{ marginBottom: 12 }} />
      {error && <p className="err">{error}</p>}
      {data?.items.length === 0 && <div className="card"><b>Tidak ada kartu.</b><span className="mut">Buat batch di Pengaturan.</span></div>}
      {data?.items.map((c) => (
        <a key={c.code} href={`#/admin/card/${c.code}`} className="card unit">
          <div className="grow">
            <b>{c.name ?? <span className="mut">Belum diaktivasi</span>}</b>
            <div className="mut">{c.code}{c.alias ? ` · ${c.alias}` : ""}{c.merchantName ? ` · ${c.merchantName}` : ""}</div>
            {c.status === "active" && <div className="mut">{nf.format(c.visits)} kunjungan · {nf.format(c.reviewClicks)} klik ulasan · {nf.format(c.feedbacks)} masukan</div>}
          </div>
          {!c.active && <span className="badge off">Nonaktif</span>}
          {c.lockedUntil && c.lockedUntil > Date.now() / 1000 && <span className="badge off">Terkunci</span>}
          <span className={c.effectivePlan === "plus" ? "badge plus" : "badge"}>{c.effectivePlan === "plus" ? (c.trial ? "Plus (uji)" : "Plus") : "Basic"}</span>
        </a>
      ))}
      {data && <p className="mut sm">{data.items.length} dari {data.total} kartu</p>}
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

  async function design(code: string) {
    setError("");
    try { await downloadDesign(code); } catch { setError(`Gagal membuat desain untuk ${code}.`); }
  }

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
            <thead><tr><th>Kode</th><th>PIN</th><th>Desain QR</th></tr></thead>
            <tbody>{batch.cards.map((c) => (
              <tr key={c.code}>
                <td>{c.code}</td>
                <td>{c.pin}</td>
                <td><button className="sec" onClick={() => void design(c.code)}>Unduh desain</button></td>
              </tr>
            ))}</tbody>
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

  const ops = useMemo<FeedbackOps>(() => ({
    base: "#/admin/feedback",
    list: (q) => api.adminFeedback(q, code),
    get: api.adminFeedbackOne,
    update: api.updateAdminFeedback,
  }), [code]);
  const loadAn = useCallback((range: AnalyticsRange) => api.adminAnalytics(range, code), [code]);
  const loadStats = useCallback((range: AnalyticsRange) => api.adminStats(range, code), [code]);

  if (error) return <p className="err">{error} <a href="#/admin">Kembali</a></p>;
  if (!info) return <p className="mut">Memuat…</p>;
  const c = info.card;
  const plusActive = c.effectivePlan === "plus";

  async function act(fn: () => Promise<unknown>, ok: string) {
    setMsg(""); setError("");
    try { await fn(); await reload(); setMsg(ok); } catch (e) { setError(e instanceof ApiError ? e.message : "Gagal"); }
  }

  return (
    <>
      <a href="#/admin" className="mut">← Beranda</a>
      <div className="card">
        <div className="row">
          <div className="grow">
            <b>{c.name ?? "Belum diaktivasi"}</b>
            <div className="mut">{pageUrl(c.code)}</div>
          </div>
          <span className={plusActive ? "badge plus" : "badge"}>{plusActive ? (c.trial ? "Plus (uji coba)" : "Plus") : "Basic"}</span>
        </div>
        <table className="tbl kv">
          <tbody>
            <tr><td>Status</td><td>{c.status === "active" ? "Aktif" : "Belum diaktivasi"}{!c.active ? " (dinonaktifkan)" : ""}</td></tr>
            <tr><td>Nama login</td><td>{c.alias ?? "-"}</td></tr>
            <tr><td>Pemilik</td><td>{c.merchantName ?? "-"}</td></tr>
            <tr><td>WhatsApp</td><td>{c.waNumber ?? "-"}</td></tr>
            <tr><td>Place ID</td><td style={{ wordBreak: "break-all" }}>{c.placeId ?? "-"}</td></tr>
            <tr><td>Diaktivasi</td><td>{c.activatedAt ? fmtDate(c.activatedAt) : "-"}</td></tr>
            <tr><td>Plus sampai</td><td>{c.plusUntil ? fmtDate(c.plusUntil) : "-"}</td></tr>
            <tr><td>Analisis AI bulan ini</td><td>{c.ai.used} / {c.ai.limit}</td></tr>
            <tr><td>Batch</td><td>{c.batchId ?? "-"}</td></tr>
            <tr><td>Telegram</td><td>{c.tgConnected ? "Terhubung" : "Belum"}</td></tr>
            <tr><td>PIN</td><td>{c.hasPin ? "Ada" : "Belum ada"}{c.lockedUntil && c.lockedUntil > Date.now() / 1000 ? " (terkunci)" : ""}</td></tr>
          </tbody>
        </table>
      </div>

      <div className="card">
        <h2>Tindakan</h2>
        <label htmlFor="mo">Tandai lunas</label>
        <div className="row">
          <select id="mo" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
            <option value={1}>1 bulan</option><option value={3}>3 bulan</option><option value={6}>6 bulan</option><option value={12}>12 bulan</option>
          </select>
          <button onClick={() => void act(() => api.adminPaid(c.code, months), `Plus diperpanjang ${months} bulan.`)}>Tandai lunas</button>
        </div>
        <div className="actions">
          <button className="sec" onClick={() => void act(async () => setNewPin((await api.adminNewPin(c.code)).pin), "PIN baru dibuat.")}>Buat PIN baru</button>
          <button className="sec" onClick={() => void act(() => api.adminSetActive(c.code, !c.active), c.active ? "Kartu dinonaktifkan." : "Kartu diaktifkan.")}>{c.active ? "Nonaktifkan" : "Aktifkan"}</button>
          {c.status === "active" && (
            <button className="danger" onClick={() => { if (confirm("Reset aktivasi?\n\n• Merchant langsung keluar dan kartu kembali ke halaman aktivasi.\n• Plus uji coba dihapus (kembali Basic); Plus berbayar tetap.\n• Masukan, statistik, riwayat tempat, PIN, nama login, dan Telegram tetap tersimpan.")) void act(() => api.adminReset(c.code), "Kartu direset."); }}>Reset aktivasi</button>
          )}
          <button className="danger" onClick={() => {
            if (!confirm("Serahkan kartu ke toko lain?\n\n• Kartu kembali ke halaman aktivasi; merchant lama langsung keluar.\n• Telegram diputus, nama login dihapus, PIN baru dibuat (tampil sekali).\n• Masukan, statistik, laporan, dan permintaan lama disembunyikan dari pemilik baru. Anda tetap bisa melihatnya sebagai admin.\n• Plus uji coba dihapus.")) return;
            const keepPlus = c.plan === "plus" && !c.trial && confirm("Plus berbayar dipertahankan untuk pemilik baru?\n\nOK = tetap Plus. Batal = kembali Basic.");
            void act(async () => setNewPin((await api.adminHandover(c.code, keepPlus)).pin), "Kartu diserahkan. Catat PIN baru di bawah, lalu berikan ke pemilik baru.");
          }}>Serahkan ke toko lain</button>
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
            <div key={i} className="mut" style={{ padding: "6px 0" }}>
              <b style={{ color: "var(--ink)" }}>{p.placeName}</b> · {fmtDate(p.startedAt)}{p.endedAt ? ` – ${fmtDate(p.endedAt)}` : " – sekarang"}
              {i === info.places.length - 1 ? " · aktivasi awal" : ""}
              {p.placeId && <div className="sm" style={{ wordBreak: "break-all" }}>Place ID: <code>{p.placeId}</code>{p.reviewUrl && <> · <a href={p.reviewUrl} target="_blank" rel="noopener">Tautan ulasan</a></>}</div>}
            </div>
          ))}
        </div>
      )}

      <Analytics title="Analitik kartu" loadAnalytics={loadAn} loadStats={loadStats} />
      <Inbox title="Masukan kartu" ops={ops} />
      <CardPanel slug={c.code} />
    </>
  );
}

// ---------------- Pengaturan admin ----------------
const nfi = new Intl.NumberFormat("id-ID");

function AiUsagePanel() {
  const [u, setU] = useState<AiUsageDto | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { api.adminAiUsage().then(setU, () => setErr(true)); }, []);
  return (
    <section className="sec">
      <h2>Pemakaian AI{u ? ` (${u.month})` : ""}</h2>
      <div className="card">
        {err && <p className="err" style={{ margin: 0 }}>Gagal memuat pemakaian AI.</p>}
        {!u && !err && <span className="mut">Memuat…</span>}
        {u && (
          <>
            <table className="tbl kv"><tbody>
              <tr><td>Panggilan AI</td><td className="tnum">{nfi.format(u.totals.calls)} <span className="mut">(analisis {nfi.format(u.byKind.feedback)}, laporan {nfi.format(u.byKind.report)})</span></td></tr>
              <tr><td>Gagal / tidak valid</td><td className="tnum">{nfi.format(u.totals.fails)}</td></tr>
              <tr><td>Token masuk / keluar</td><td className="tnum">{nfi.format(u.totals.tokensIn)} / {nfi.format(u.totals.tokensOut)}</td></tr>
              <tr><td>Kartu memakai AI</td><td className="tnum">{nfi.format(u.totals.units)}</td></tr>
            </tbody></table>
            {u.top.length > 0 && (
              <table className="tbl"><thead><tr><th>Kartu</th><th>Paket</th><th>Panggilan</th><th>Token</th></tr></thead><tbody>
                {u.top.map((t) => (
                  <tr key={t.code}><td><a href={`#/admin/card/${t.code}`}>{t.name ?? t.code}</a></td><td>{t.plan === "plus" ? "Plus" : "Basic"}</td><td className="tnum">{nfi.format(t.calls)}{t.fails ? ` (${t.fails} gagal)` : ""}</td><td className="tnum">{nfi.format(t.tokensIn + t.tokensOut)}</td></tr>
                ))}
              </tbody></table>
            )}
            <span className="hint" style={{ margin: 0 }}>Batas gratis Workers AI dihitung Cloudflare dalam &ldquo;neuron&rdquo; per hari; angka resminya ada di dasbor Cloudflare (Workers AI). Token di sini hanya perkiraan beban.</span>
          </>
        )}
      </div>
    </section>
  );
}

export function AdminSettings({ email, onLogout }: { email: string; onLogout: () => void }) {
  const [tg, setTg] = useState<TelegramStatus | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.adminTelegram().then(setTg, () => setTg(null)), []);
  useEffect(() => { void load(); }, [load]);

  async function setup() {
    setBusy(true); setMsg(null);
    try { await api.adminTelegramSetup(); setMsg({ ok: true, text: "Webhook Telegram terdaftar." }); await load(); }
    catch (e) { setMsg({ ok: false, text: e instanceof ApiError ? e.message : "Gagal mendaftarkan webhook" }); }
    finally { setBusy(false); }
  }

  return (
    <>
      <h1 className="pg">Pengaturan</h1>
      <section className="sec">
        <h2>Layanan</h2>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>Analisis AI (Workers AI)</span>
            {tg && <span className={`badge ${tg.aiBound ? "b-ok" : "b-err"}`}>{tg.aiBound ? "Aktif" : "Tidak terpasang"}</span>}
          </div>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span>Bot Telegram{tg?.bot ? ` (@${tg.bot})` : ""}</span>
            {tg && <span className={`badge ${tg.configured ? "b-ok" : "b-warn"}`}>{tg.configured ? "Rahasia terpasang" : "Belum diatur"}</span>}
          </div>
          {tg?.configured ? (
            <>
              <span className="mut sm">Webhook: {tg.webhook?.url ? tg.webhook.url : "belum terdaftar"}{tg.webhook?.lastError ? ` · galat terakhir: ${tg.webhook.lastError}` : ""}</span>
              <button className="sec" onClick={() => void setup()} disabled={busy}>{tg.webhook?.url ? "Daftarkan ulang webhook" : "Daftarkan webhook"}</button>
            </>
          ) : (
            <ol className="mut">
              <li>Di Telegram, buka <b>@BotFather</b>, kirim <b>/newbot</b>, dan ikuti petunjuknya. Simpan token dan username bot.</li>
              <li>Atur tiga rahasia: <b>TELEGRAM_BOT_TOKEN</b>, <b>TELEGRAM_BOT_USERNAME</b> (tanpa @), dan <b>TELEGRAM_WEBHOOK_SECRET</b> (teks acak), dengan <b>wrangler secret put</b>.</li>
              <li>Muat ulang halaman ini lalu tekan <b>Daftarkan webhook</b>.</li>
            </ol>
          )}
          {msg && <p className={msg.ok ? "ok" : "err"} style={{ margin: 0 }}>{msg.text}</p>}
        </div>
      </section>
      <section className="sec">
        <h2>Permintaan fitur</h2>
        <a href="#/admin/requests" className="card" style={{ textDecoration: "none", color: "inherit", flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <span><b style={{ display: "block" }}>Kotak masuk permintaan</b><span className="mut sm">Baca, balas, dan atur status permintaan fitur dari merchant.</span></span>
          <Icon n="chevron" size={18} />
        </a>
      </section>
      <AiUsagePanel />
      <section className="sec">
        <h2>Batch kartu</h2>
        <AdminBatch />
      </section>
      <section className="sec">
        <h2>Akun admin</h2>
        <div className="card">
          <span className="mut">{email}</span>
          <button className="danger block" onClick={onLogout}>Keluar</button>
        </div>
      </section>
    </>
  );
}
