import { useState } from "react";
import { SLUG_MAX_LENGTH, type UnitDto } from "@ripiw/shared";
import { ApiError, api } from "./api";

const toSlug = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, SLUG_MAX_LENGTH);

export function NewUnit({ onCreated }: { onCreated: (u: UnitDto) => void }) {
  const [v, setV] = useState({ name: "", slug: "", googleReview: "", waNumber: "" });
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof v, val: string) =>
    setV((p) => ({ ...p, [k]: val, ...(k === "name" && !slugTouched ? { slug: toSlug(val) } : {}) }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      onCreated(await api.createUnit(v));
    } catch (err) {
      setErrors(err instanceof ApiError ? err.errors : { form: "Terjadi kesalahan" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Unit baru</h2>
      <label htmlFor="name">Nama toko / cabang</label>
      <input id="name" value={v.name} onChange={(e) => set("name", e.target.value)} maxLength={80} required />
      {errors.name && <p className="err">{errors.name}</p>}

      <label htmlFor="slug">Alamat halaman</label>
      <div className="row">
        <span className="mut">ripiw.id/</span>
        <input id="slug" className="grow" value={v.slug} maxLength={SLUG_MAX_LENGTH} required
          onChange={(e) => { setSlugTouched(true); setV((p) => ({ ...p, slug: toSlug(e.target.value) })); }} />
      </div>
      <p className="mut">Huruf kecil, angka, dan tanda hubung (maks {SLUG_MAX_LENGTH}). Tidak bisa diubah setelah kartu NFC dicetak.</p>
      {errors.slug && <p className="err">{errors.slug}</p>}

      <label htmlFor="gr">Tautan ulasan Google (opsional)</label>
      <input id="gr" value={v.googleReview} onChange={(e) => set("googleReview", e.target.value)} placeholder="https://g.page/r/…/review atau Place ID" />
      {errors.googleReview && <p className="err">{errors.googleReview}</p>}

      <label htmlFor="wa">WhatsApp penerima keluhan (opsional)</label>
      <input id="wa" type="tel" value={v.waNumber} onChange={(e) => set("waNumber", e.target.value)} placeholder="0812…" />
      {errors.waNumber && <p className="err">{errors.waNumber}</p>}

      {errors.form && <p className="err">{errors.form}</p>}
      <div className="actions">
        <button type="submit" disabled={busy}>{busy ? "Menyimpan…" : "Buat unit"}</button>
        <a href="#/"><button type="button" className="sec">Batal</button></a>
      </div>
    </form>
  );
}
