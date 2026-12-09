import { useState } from "react";
import { ALIAS_MAX, PIN_LENGTH, type CardDto } from "@ripiw/shared";
import { ApiError, api } from "./api";

export function Login({ onCard, notAdmin }: { onCard: (c: CardDto) => void; notAdmin?: boolean }) {
  // Dari halaman "Kartu aktif": ?kode=<kode kartu> mengisi kolom kode, pemilik cukup mengetik PIN.
  const prefill = new URLSearchParams(location.search).get("kode")?.trim().toLowerCase().slice(0, ALIAS_MAX) ?? "";
  const [code, setCode] = useState(/^[a-z0-9-]+$/.test(prefill) ? prefill : "");
  const [pin, setPin] = useState("");
  const [error, setError] = useState(notAdmin ? "Akun Google ini bukan admin." : "");
  const [busy, setBusy] = useState(false);
  // Pintu admin tidak ditawarkan ke publik: muncul hanya bila dibuka lewat alamat /#/admin (atau setelah akun non-admin ditolak).
  const showAdmin = notAdmin || location.hash.startsWith("#/admin");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      onCard(await api.cardLogin(code.trim().toLowerCase(), pin.trim()));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Gagal masuk. Coba lagi.");
    } finally { setBusy(false); }
  }

  return (
    <div className="login">
      <h1 style={{ margin: 0 }}><img src={`${import.meta.env.BASE_URL}brand/logo.png`} alt="ripiw.id" style={{ height: 40, width: "auto", display: "block" }} /></h1>
      <p className="mut" style={{ maxWidth: 300, margin: 0 }}>Masuk untuk melihat masukan dan analitik kartu ulasan Anda.</p>
      <form onSubmit={submit} style={{ width: "100%", maxWidth: 320, textAlign: "left" }}>
        <label htmlFor="code">Nama login atau kode kartu</label>
        <input id="code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={ALIAS_MAX} autoCapitalize="none" autoComplete="username" required placeholder="mis. candy-kosmetik atau k7x9q2" />
        <label htmlFor="pin">PIN</label>
        <input id="pin" value={pin} onChange={(e) => setPin(e.target.value)} maxLength={PIN_LENGTH} inputMode="numeric" autoComplete="off" required placeholder={`${PIN_LENGTH} angka`} type="password" autoFocus={code !== ""} />
        {error && <p className="err">{error}</p>}
        <button type="submit" disabled={busy} style={{ width: "100%", marginTop: 16 }}>{busy ? "Masuk…" : "Masuk"}</button>
      </form>
      <p className="mut" style={{ fontSize: 12, margin: 0 }}>Kode ada di kartu Anda (alamat setelah r.ripiw.id/); setelah masuk Anda bisa membuat nama login sendiri. PIN diberikan oleh ripiw.id.</p>
      {showAdmin && <a className="mut" style={{ fontSize: 12 }} href="/api/auth/google">Masuk sebagai admin</a>}
    </div>
  );
}
