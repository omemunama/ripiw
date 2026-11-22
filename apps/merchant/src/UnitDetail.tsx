import { useState } from "react";
import type { UnitDto } from "@ripiw/shared";
import { ApiError, api } from "./api";
import { processLogo, PUBLIC_ORIGIN } from "./lib";
import { CardPanel } from "./CardPanel";

export function UnitDetail({ unit, onChange }: { unit: UnitDto; onChange: (u: UnitDto) => void }) {
  const [v, setV] = useState({
    name: unit.name,
    googleReview: unit.googleReviewUrl ?? "",
    waNumber: unit.waNumber ? "0" + unit.waNumber.replace(/^62/, "") : "",
    active: unit.active,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const pageUrl = `${PUBLIC_ORIGIN}/${unit.slug}`;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErrors({}); setSaved(false);
    try {
      onChange(await api.updateUnit(unit.id, v));
      setSaved(true);
    } catch (err) {
      setErrors(err instanceof ApiError ? err.errors : { form: "Terjadi kesalahan" });
    } finally { setBusy(false); }
  }

  async function pickLogo(file: File | undefined) {
    if (!file) return;
    setBusy(true); setErrors({});
    try {
      onChange(await api.uploadLogo(unit.id, await processLogo(file)));
    } catch (err) {
      setErrors({ logo: err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Gagal mengunggah" });
    } finally { setBusy(false); }
  }

  async function removeLogo() {
    setBusy(true);
    try { onChange(await api.deleteLogo(unit.id)); } finally { setBusy(false); }
  }

  return (
    <>
      <a href="#/" className="mut">← Semua unit</a>
      <div className="row" style={{ margin: "8px 0 12px" }}>
        <h2 className="grow" style={{ margin: 0 }}>{unit.name}</h2>
        <span className={unit.plan === "pro" ? "badge pro" : "badge"}>{unit.plan === "pro" ? "Pro" : "Free"}</span>
      </div>

      <form className="card" onSubmit={save}>
        <h2>Pengaturan</h2>
        <label htmlFor="name">Nama toko / cabang</label>
        <input id="name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} maxLength={80} required />
        {errors.name && <p className="err">{errors.name}</p>}

        <label htmlFor="gr">Tautan ulasan Google</label>
        <input id="gr" value={v.googleReview} onChange={(e) => setV({ ...v, googleReview: e.target.value })} placeholder="https://g.page/r/…/review atau Place ID" />
        {errors.googleReview && <p className="err">{errors.googleReview}</p>}
        <p className="mut">Perubahan langsung berlaku, tanpa menulis ulang NFC atau mencetak ulang QR.</p>

        <label htmlFor="wa">WhatsApp penerima keluhan</label>
        <input id="wa" type="tel" value={v.waNumber} onChange={(e) => setV({ ...v, waNumber: e.target.value })} placeholder="0812…" />
        {errors.waNumber && <p className="err">{errors.waNumber}</p>}

        <label className="row" style={{ fontWeight: 500 }}>
          <input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} />
          Halaman aktif
        </label>

        {errors.form && <p className="err">{errors.form}</p>}
        <div className="actions">
          <button type="submit" disabled={busy}>{busy ? "Menyimpan…" : "Simpan"}</button>
          <a href={pageUrl} target="_blank" rel="noopener"><button type="button" className="sec">Buka halaman</button></a>
        </div>
        {saved && <p className="ok">Tersimpan.</p>}
      </form>

      <div className="card">
        <h2>Logo toko</h2>
        <div className="row">
          {unit.hasLogo ? (
            <img className="thumb" src={`/${unit.slug}/logo?v=${unit.logoVersion}`} alt="Logo" />
          ) : (
            <div className="thumb">{unit.name.slice(0, 1).toUpperCase()}</div>
          )}
          <div className="grow mut">PNG, JPG, atau WebP, maks 2 MB. Otomatis dipotong persegi 256×256.</div>
        </div>
        <div className="actions">
          <label className="sec" style={{ display: "inline-block", margin: 0, padding: "10px 14px", borderRadius: 12, background: "#eff6ff", color: "#2563eb", cursor: "pointer" }}>
            {unit.hasLogo ? "Ganti logo" : "Unggah logo"}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy}
              onChange={(e) => { void pickLogo(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          {unit.hasLogo && <button type="button" className="danger" onClick={removeLogo} disabled={busy}>Hapus</button>}
        </div>
        {errors.logo && <p className="err">{errors.logo}</p>}
      </div>

      <CardPanel slug={unit.slug} />
    </>
  );
}
