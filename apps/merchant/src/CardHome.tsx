import { useState } from "react";
import type { CardDto } from "@ripiw/shared";
import { ApiError, api, type CardFull } from "./api";
import { fmtDate, pageUrl, processLogo } from "./lib";
import { CardPanel } from "./CardPanel";

export function CardHome({ card, onChange }: { card: CardFull; onChange: () => Promise<void> }) {
  const [settings, setSettings] = useState({
    merchantName: card.merchantName ?? "",
    waNumber: card.waNumber ? "0" + card.waNumber.replace(/^62/, "") : "",
    alias: card.alias ?? "",
  });
  const [place, setPlace] = useState({ mapsUrl: "", pin: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async (fn: () => Promise<CardDto | void>, ok: string) => {
    setBusy(true); setErrors({}); setMsg("");
    try { await fn(); await onChange(); setMsg(ok); }
    catch (e) { setErrors(e instanceof ApiError ? e.errors : { form: e instanceof Error ? e.message : "Terjadi kesalahan" }); }
    finally { setBusy(false); }
  };

  const proActive = card.plan === "pro" && (card.proUntil ?? 0) > Date.now() / 1000;

  return (
    <>
      <div className="card">
        <div className="row">
          {card.hasLogo ? <img className="thumb" src={`/${card.code}/logo?v=${card.logoVersion}`} alt="" /> : <div className="thumb">{(card.name ?? "?").slice(0, 1).toUpperCase()}</div>}
          <div className="grow">
            <b>{card.name}</b>
            <div className="mut">ripiw.id/{card.code}</div>
          </div>
          <span className={proActive ? "badge pro" : "badge"}>{proActive ? "Pro" : "Free"}</span>
        </div>
        {proActive && <p className="mut" style={{ marginBottom: 0 }}>Aktif sampai {fmtDate(card.proUntil!)}</p>}
        <div className="actions">
          <a href={pageUrl(card.code)} target="_blank" rel="noopener"><button className="sec">Buka halaman ulasan</button></a>
        </div>
        {!card.active && <p className="err">Kartu ini dinonaktifkan oleh admin.</p>}
      </div>

      <form className="card" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api.saveSettings(settings); }, "Tersimpan."); }}>
        <h2>Pengaturan</h2>
        <label htmlFor="mn">Nama pemilik</label>
        <input id="mn" value={settings.merchantName} onChange={(e) => setSettings({ ...settings, merchantName: e.target.value })} maxLength={100} />
        <label htmlFor="al">Nama login</label>
        <input id="al" value={settings.alias} onChange={(e) => setSettings({ ...settings, alias: e.target.value })} maxLength={32} autoCapitalize="none" placeholder="mis. candy-kosmetik" />
        <p className="mut" style={{ margin: "4px 0 0" }}>Pengganti kode saat masuk (kode {card.code} tetap bisa dipakai). Huruf kecil, angka, tanda hubung.</p>
        {errors.alias && <p className="err">{errors.alias}</p>}
        <label htmlFor="wa">WhatsApp penerima keluhan</label>
        <input id="wa" type="tel" value={settings.waNumber} onChange={(e) => setSettings({ ...settings, waNumber: e.target.value })} placeholder="0812…" />
        {errors.waNumber && <p className="err">{errors.waNumber}</p>}
        <div className="actions"><button type="submit" disabled={busy}>Simpan</button></div>
        {msg && <p className="ok">{msg}</p>}
      </form>

      <div className="card">
        <h2>Logo toko</h2>
        <p className="mut" style={{ marginTop: 0 }}>PNG, JPG, atau WebP, maks 2 MB. Otomatis dipotong persegi 256×256.</p>
        <div className="actions">
          <label className="sec" style={{ display: "inline-block", margin: 0, padding: "10px 14px", borderRadius: 12, background: "#eff6ff", color: "#2563eb", cursor: "pointer" }}>
            {card.hasLogo ? "Ganti logo" : "Unggah logo"}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy}
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run(async () => { await api.uploadLogo(await processLogo(f)); }, "Logo diperbarui."); }} />
          </label>
          {card.hasLogo && <button type="button" className="danger" disabled={busy} onClick={() => void run(async () => { await api.deleteLogo(); }, "Logo dihapus.")}>Hapus</button>}
        </div>
        {errors.logo && <p className="err">{errors.logo}</p>}
        {errors.form && <p className="err">{errors.form}</p>}
      </div>

      <form className="card" onSubmit={(e) => { e.preventDefault(); void run(async () => { await api.changePlace(place.mapsUrl, place.pin); setPlace({ mapsUrl: "", pin: "" }); }, "Tempat diganti. Riwayat lama tetap tersimpan."); }}>
        <h2>Ganti tempat</h2>
        <p className="mut" style={{ marginTop: 0 }}>Kartu yang sama akan mengarah ke tempat baru. Data tempat sebelumnya tetap tersimpan sebagai riwayat.</p>
        <label htmlFor="mu">Tautan Google Maps tempat baru</label>
        <input id="mu" value={place.mapsUrl} onChange={(e) => setPlace({ ...place, mapsUrl: e.target.value })} placeholder="https://maps.app.goo.gl/…" required />
        {errors.mapsUrl && <p className="err">{errors.mapsUrl}</p>}
        <label htmlFor="pn">PIN</label>
        <input id="pn" type="password" inputMode="numeric" maxLength={6} value={place.pin} onChange={(e) => setPlace({ ...place, pin: e.target.value })} required />
        {errors.pin && <p className="err">{errors.pin}</p>}
        <div className="actions"><button type="submit" disabled={busy}>Ganti tempat</button></div>
      </form>

      <CardPanel slug={card.code} />

      {card.places.length > 1 && (
        <div className="card">
          <h2>Riwayat tempat</h2>
          {card.places.map((p, i) => (
            <div key={i} className="mut" style={{ padding: "4px 0" }}>
              <b style={{ color: "var(--ink)" }}>{p.placeName}</b> · {fmtDate(p.startedAt)}{p.endedAt ? ` – ${fmtDate(p.endedAt)}` : " – sekarang"}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
