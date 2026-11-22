import { useState } from "react";
import { CODE_LENGTH, PIN_LENGTH, type CardDto } from "@ripiw/shared";
import { ApiError, api } from "./api";

export function Login({ onCard, notAdmin }: { onCard: (c: CardDto) => void; notAdmin?: boolean }) {
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState(notAdmin ? "Akun Google ini bukan admin." : "");
  const [busy, setBusy] = useState(false);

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
      <div className="thumb">r</div>
      <h1 style={{ margin: 0 }}>ripiw.id</h1>
      <p className="mut" style={{ maxWidth: 300, margin: 0 }}>Masuk untuk melihat masukan dan analitik kartu ulasan Anda.</p>
      <form onSubmit={submit} style={{ width: "100%", maxWidth: 320, textAlign: "left" }}>
        <label htmlFor="code">Kode kartu</label>
        <input id="code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={CODE_LENGTH} autoCapitalize="none" autoComplete="off" required placeholder="mis. k7x9q2" />
        <label htmlFor="pin">PIN</label>
        <input id="pin" value={pin} onChange={(e) => setPin(e.target.value)} maxLength={PIN_LENGTH} inputMode="numeric" autoComplete="off" required placeholder={`${PIN_LENGTH} angka`} type="password" />
        {error && <p className="err">{error}</p>}
        <button type="submit" disabled={busy} style={{ width: "100%", marginTop: 16 }}>{busy ? "Masuk…" : "Masuk"}</button>
      </form>
      <p className="mut" style={{ fontSize: 12, margin: 0 }}>Kode ada di kartu Anda (alamat setelah ripiw.id/). PIN diberikan oleh ripiw.id.</p>
      <a className="mut" style={{ fontSize: 12 }} href="/api/auth/google">Masuk sebagai admin</a>
    </div>
  );
}
