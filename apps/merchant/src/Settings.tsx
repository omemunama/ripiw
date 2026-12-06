import { useEffect, useRef, useState } from "react";
import { PIN_LENGTH, PLAN_LIMITS, PRO_PRICE_IDR, type CardDto, type NotifyPrefs } from "@ripiw/shared";
import { ApiError, api, type CardFull } from "./api";
import { fmtDate, pageUrl, processLogo } from "./lib";
import { CardPanel } from "./CardPanel";
import { Icon } from "./ui";

type Msg = { ok: boolean; text: string } | null;

function useRunner(onChange: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const run = async (fn: () => Promise<CardDto | void | unknown>, ok: string) => {
    setBusy(true); setErrors({}); setMsg("");
    try { await fn(); await onChange(); setMsg(ok); return true; }
    catch (e) { setErrors(e instanceof ApiError ? e.errors : { form: e instanceof Error ? e.message : "Terjadi kesalahan" }); return false; }
    finally { setBusy(false); }
  };
  return { busy, errors, msg, run };
}

export function Settings({ card, onChange, onLogout, requestsUnread = 0 }: { card: CardFull; onChange: () => Promise<void>; onLogout: () => void; requestsUnread?: number }) {
  const proActive = card.effectivePlan === "pro";
  const expired = !proActive && card.plan === "pro" && !!card.proUntil;
  const daysLeft = proActive ? Math.max(0, Math.ceil((card.proUntil! - Date.now() / 1000) / 86400)) : 0;
  const quotaOut = card.ai.limit > 0 && card.ai.used >= card.ai.limit;
  const [manage, setManage] = useState(false);
  return (
    <>
      <div className="sechead"><a href="#/" className="iconbtn sm" aria-label="Kembali ke Beranda"><Icon n="back" /></a><h1 className="pg grow" style={{ marginLeft: 8 }}>Pengaturan</h1><span className="mut sm" style={{ fontWeight: 600 }}>{card.alias ?? card.code}</span></div>

      <section className="sec">
        <h2>Paket langganan</h2>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div>
              <div className="row" style={{ gap: 8 }}>
                <b>Paket {proActive ? "Pro" : "Gratis"}</b>
                <span className={`badge ${proActive ? "b-sec" : ""}`}>{proActive ? (card.trial ? "Bulan gratis" : "Aktif") : expired ? "Berakhir" : "Gratis"}</span>
              </div>
              <span className="mut sm tnum">
                {proActive ? `Berlaku hingga ${fmtDate(card.proUntil!)} (${daysLeft} hari lagi)`
                  : expired ? `Pro berakhir ${fmtDate(card.proUntil!)}` : "Cukup untuk mulai menerima masukan"}
              </span>
            </div>
            <button className="sec" onClick={() => setManage(!manage)}>{proActive && !card.trial ? "Kelola" : "Upgrade"}</button>
          </div>
          {quotaOut && <p className="hint" style={{ margin: 0 }}>Ringkasan otomatis bulan ini sudah habis. Masukan baru tetap masuk dan dikabari lewat Telegram seperti biasa.</p>}
          {proActive && card.trial && daysLeft <= 7 && <p className="hint" style={{ margin: 0 }}>Bulan gratis Pro segera berakhir. Setelah itu akun kembali ke paket Gratis. Data tidak dihapus: masukan lama tersimpan dan terlihat lagi saat Pro aktif.</p>}
          {manage && <p className="hint" style={{ margin: 0 }}><b>Pro Rp{PRO_PRICE_IDR.toLocaleString("id-ID")} per bulan.</b> Hubungi admin ripiw.id untuk tagihan, lalu kirim bukti transfer. Pro aktif setelah pembayaran dikonfirmasi.</p>}
          {!card.active && <p className="err" style={{ margin: 0 }}>Kartu ini dinonaktifkan oleh admin.</p>}
        </div>
      </section>

      {!(proActive && !card.trial) && <PlanCompare />}

      <section className="sec">
        <h2>Usulan fitur</h2>
        <a href="#/requests" className="promo">
          <span className="pi"><Icon n="bulb" size={24} /></span>
          <span className="pt"><b>Ajukan fitur</b><span>Butuh sesuatu yang belum ada? Kirim kebutuhan toko Anda ke pengembang dan baca balasannya.</span></span>
          {requestsUnread > 0 ? <span className="pn">{requestsUnread} balasan</span> : <Icon n="chevron" size={20} />}
        </a>
      </section>

      <Profile card={card} onChange={onChange} />
      <Place card={card} onChange={onChange} />
      <TelegramSection card={card} onChange={onChange} />
      <Security onLogout={onLogout} />
    </>
  );
}

const COMPARE: { what: string; free: string; pro: string; ai?: boolean }[] = [
  { what: "Terima masukan pelanggan", free: "✓ Semua masuk", pro: "✓ Semua masuk" },
  { what: "Dikabari lewat Telegram", free: "✓ Setiap masukan baru", pro: "✓ Setiap masukan baru" },
  { what: "Masukan dipilah & diringkas", free: "–", pro: "✓", ai: true },
  { what: "Laporan harian", free: "–", pro: "✓", ai: true },
  { what: "Riwayat masukan", free: `${PLAN_LIMITS.free.historyDays} hari terakhir`, pro: "Tanpa batas" },
];

function PlanCompare() {
  return (
    <section className="sec">
      <h2>Bandingkan paket</h2>
      <div className="card">
        <table className="tbl cmp">
          <thead><tr><th></th><th>Gratis</th><th className="pro">Pro ✦</th></tr></thead>
          <tbody>{COMPARE.map((r) => <tr key={r.what}><td>{r.what}{r.ai && <span style={{ color: "var(--primary)" }}> ✦</span>}</td><td>{r.free}</td><td className="pro">{r.pro}</td></tr>)}</tbody>
        </table>
        <span className="hint" style={{ margin: 0 }}><b style={{ color: "var(--primary)" }}>✦</b> = dikerjakan otomatis oleh AI.</span>
        <span className="hint" style={{ margin: 0 }}>Pro Rp{PRO_PRICE_IDR.toLocaleString("id-ID")} per bulan. Setiap kartu baru mendapat Pro gratis di bulan pertama.</span>
      </div>
    </section>
  );
}

function Profile({ card, onChange }: { card: CardFull; onChange: () => Promise<void> }) {
  const [s, setS] = useState({ merchantName: card.merchantName ?? "", waNumber: card.waNumber ? "0" + card.waNumber.replace(/^62/, "") : "", alias: card.alias ?? "" });
  const { busy, errors, msg, run } = useRunner(onChange);
  return (
    <section className="sec">
      <h2>Profil bisnis</h2>
      <div className="card">
        <form style={{ display: "contents" }} onSubmit={(e) => { e.preventDefault(); void run(() => api.saveSettings(s), "Profil tersimpan."); }}>
          <label className="fld"><span style={{ fontWeight: 600 }}>Nama pemilik</span><input value={s.merchantName} onChange={(e) => setS({ ...s, merchantName: e.target.value })} maxLength={100} /></label>
          <label className="fld"><span style={{ fontWeight: 600 }}>Nama login</span>
            <input value={s.alias} onChange={(e) => setS({ ...s, alias: e.target.value })} maxLength={32} autoCapitalize="none" placeholder="mis. candy-kosmetik" />
            <span className="hint">Pengganti kode saat masuk (kode {card.code} tetap bisa dipakai). Huruf kecil, angka, dan tanda hubung. URL publik tetap sama.</span></label>
          {errors.alias && <p className="err" style={{ margin: 0 }}>{errors.alias}</p>}
          <label className="fld"><span style={{ fontWeight: 600 }}>WhatsApp toko</span>
            <input type="tel" inputMode="numeric" value={s.waNumber} onChange={(e) => setS({ ...s, waNumber: e.target.value })} placeholder="0812…" />
            <span className="hint">Opsional. Pelanggan bisa meneruskan masukannya ke nomor ini.</span></label>
          {errors.waNumber && <p className="err" style={{ margin: 0 }}>{errors.waNumber}</p>}
          <Logo card={card} onChange={onChange} />
          {msg && <p className="ok" style={{ margin: 0 }}>{msg}</p>}
          {errors.form && <p className="err" style={{ margin: 0 }}>{errors.form}</p>}
          <button type="submit" className="block" disabled={busy}>Simpan profil</button>
        </form>
      </div>
    </section>
  );
}

function Logo({ card, onChange }: { card: CardFull; onChange: () => Promise<void> }) {
  const { busy, errors, run } = useRunner(onChange);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <span style={{ fontWeight: 600 }}>Logo toko</span>
      <span className="hint" style={{ margin: 0 }}>PNG, JPG, atau WebP, maks 2 MB. Otomatis dipotong persegi 256×256.</span>
      <div className="row" style={{ paddingTop: 4 }}>
        {card.hasLogo ? <img className="thumb" src={`/${card.code}/logo?v=${card.logoVersion}`} alt="" /> : <div className="thumb">{(card.name ?? "?").slice(0, 1).toUpperCase()}</div>}
        <label className="btn" style={{ margin: 0, cursor: "pointer", fontSize: 14 }}>
          {card.hasLogo ? "Ganti logo" : "Unggah logo"}
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void run(async () => { await api.uploadLogo(await processLogo(f)); }, "Logo diperbarui."); }} />
        </label>
        {card.hasLogo && <button type="button" className="danger" disabled={busy} onClick={() => void run(async () => { await api.deleteLogo(); }, "Logo dihapus.")}>Hapus</button>}
      </div>
      {(errors.logo || errors.form) && <p className="err" style={{ margin: 0 }}>{errors.logo ?? errors.form}</p>}
    </div>
  );
}

function Place({ card, onChange }: { card: CardFull; onChange: () => Promise<void> }) {
  const [place, setPlace] = useState({ mapsUrl: "", pin: "" });
  const [showQr, setShowQr] = useState(false);
  const [copied, setCopied] = useState(false);
  const { busy, errors, msg, run } = useRunner(onChange);
  const url = pageUrl(card.code);
  return (
    <section className="sec">
      <h2>Halaman pelanggan &amp; QR/NFC</h2>
      <div className="card">
        <div className="row url" style={{ justifyContent: "space-between" }}>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{url}</span>
          <button className="ghost" style={{ color: "var(--primary)", flex: "none" }} aria-label="Salin URL" onClick={() => { void navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800); }}>
            <Icon n="copy" size={18} />{copied ? "Tersalin" : ""}</button>
        </div>
        <span className="mut sm">Tempat saat ini: <b style={{ color: "var(--ink)" }}>{card.name}</b></span>
        <form style={{ display: "contents" }} onSubmit={(e) => { e.preventDefault(); void run(async () => { await api.changePlace(place.mapsUrl, place.pin); setPlace({ mapsUrl: "", pin: "" }); }, "Tempat diganti. Riwayat lama tetap tersimpan."); }}>
          <label className="fld"><span style={{ fontWeight: 600 }}>Tautan Google Maps (ganti tempat)</span>
            <input type="url" value={place.mapsUrl} onChange={(e) => setPlace({ ...place, mapsUrl: e.target.value })} placeholder="https://maps.app.goo.gl/…" />
            <span className="hint">Kartu yang sama akan mengarah ke tempat baru. Riwayat tempat sebelumnya tetap tersimpan.</span></label>
          {errors.mapsUrl && <p className="err" style={{ margin: 0 }}>{errors.mapsUrl}</p>}
          {place.mapsUrl && (
            <label className="fld"><span style={{ fontWeight: 600 }}>PIN untuk konfirmasi</span>
              <input type="password" inputMode="numeric" maxLength={PIN_LENGTH} value={place.pin} onChange={(e) => setPlace({ ...place, pin: e.target.value })} required /></label>
          )}
          {errors.pin && <p className="err" style={{ margin: 0 }}>{errors.pin}</p>}
          {errors.form && <p className="err" style={{ margin: 0 }}>{errors.form}</p>}
          {msg && <p className="ok" style={{ margin: 0 }}>{msg}</p>}
          {place.mapsUrl && <button type="submit" className="block" disabled={busy}>Ganti tempat</button>}
        </form>
        <button className="sec block" onClick={() => setShowQr(!showQr)}><Icon n="qr" size={18} />Lihat Kode QR &amp; Halaman Ulasan</button>
        <a className="btn" href={url} target="_blank" rel="noopener"><Icon n="external" size={18} />Buka halaman ulasan</a>
      </div>
      {showQr && <CardPanel slug={card.code} />}
      {card.places.length > 1 && (
        <div className="card stack">
          <h3>Riwayat tempat</h3>
          {card.places.map((p, i) => (
            <div key={i} className="mut sm"><b style={{ color: "var(--ink)" }}>{p.placeName}</b> · {fmtDate(p.startedAt)}{p.endedAt ? ` – ${fmtDate(p.endedAt)}` : " – sekarang"}</div>
          ))}
        </div>
      )}
    </section>
  );
}

const TOGGLES: { key: keyof NotifyPrefs; title: string; sub: string; pro?: boolean }[] = [
  { key: "high", title: "Keluhan berat saja", sub: "AI menilai tiap masukan; pesan langsung hanya jika ada keluhan yang mendesak", pro: true },
  { key: "all", title: "Semua masukan baru", sub: "Notifikasi setiap ada masukan masuk" },
  { key: "daily", title: "Laporan harian", sub: "Setiap pagi pukul 08:00 WIB bila ada aktivitas; rangkuman AI setelah 5 masukan baru terkumpul", pro: true },
];

function TelegramSection({ card, onChange }: { card: CardFull; onChange: () => Promise<void> }) {
  const { busy, errors, msg, run } = useRunner(onChange);
  const [waiting, setWaiting] = useState(false);
  const [note, setNote] = useState<Msg>(null);
  const poll = useRef<number | undefined>(undefined);

  // Setelah tombol Start ditekan di Telegram, kartu terhubung lewat webhook: cek berkala sebentar.
  useEffect(() => {
    if (!waiting) return;
    let n = 0;
    poll.current = window.setInterval(() => { n++; void onChange(); if (n > 40) setWaiting(false); }, 3000);
    return () => window.clearInterval(poll.current);
  }, [waiting, onChange]);
  useEffect(() => { if (card.tgConnected) setWaiting(false); }, [card.tgConnected]);

  async function connect() {
    try {
      const { url } = await api.telegramLink();
      window.open(url, "_blank", "noopener");
      setWaiting(true);
      setNote({ ok: true, text: "Tekan Start di Telegram, lalu kembali ke sini." });
    } catch (e) { setNote({ ok: false, text: e instanceof ApiError ? e.message : "Gagal membuat tautan" }); }
  }
  async function test() {
    setNote(null);
    try { await api.telegramTest(); setNote({ ok: true, text: "Pesan tes terkirim ke Telegram Anda." }); }
    catch (e) { setNote({ ok: false, text: e instanceof ApiError ? e.message : "Gagal mengirim tes" }); }
  }

  return (
    <section className="sec">
      <h2>Notifikasi Telegram</h2>
      <div className="card">
        {!card.telegramAvailable ? (
          <p className="mut" style={{ margin: 0 }}>Notifikasi Telegram belum diaktifkan oleh admin. Pilihan di bawah tetap tersimpan dan berlaku begitu fitur aktif.</p>
        ) : card.tgConnected ? (
          <div className="row" style={{ justifyContent: "space-between" }}>
            <span className="row t-ok" style={{ gap: 6, fontWeight: 600 }}><Icon n="done" size={18} />Telegram terhubung</span>
            <span className="row" style={{ gap: 6 }}>
              <button className="sec" onClick={() => void test()}>Kirim tes</button>
              <button className="danger" disabled={busy} onClick={() => void run(() => api.telegramDisconnect(), "Telegram diputus.")}>Putuskan</button>
            </span>
          </div>
        ) : (
          <>
            <span className="mut">Terima setiap masukan pelanggan langsung di Telegram. Di Pro, AI memilah dan meringkasnya, dan Anda bisa memilih hanya yang berat.</span>
            <button className="block" onClick={() => void connect()}><Icon n="send" size={18} />{waiting ? "Menunggu Start di Telegram…" : "Hubungkan Telegram"}</button>
          </>
        )}
        {note && <p className={note.ok ? "ok" : "err"} style={{ margin: 0 }}>{note.text}</p>}

        <div className="divider" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {TOGGLES.map((t) => {
            const locked = !!t.pro && card.effectivePlan !== "pro";
            // Free tanpa AI: pilihan "keluhan berat" tidak ada; satu saklar "semua masukan" mewakili keduanya.
            const free = card.effectivePlan !== "pro";
            const checked = t.key === "all" && free ? card.notify.all || card.notify.high : !locked && card.notify[t.key];
            const patch = (v: boolean) => (t.key === "all" && free ? { all: v, high: v } : { [t.key]: v });
            if (t.key === "high" && free) return null;
            return (
              <label key={t.key} className="switch" style={locked ? { opacity: 0.6 } : undefined}>
                <span><span style={{ fontWeight: 600, display: "block" }}>{t.title}{locked && <span className="badge b-sec" style={{ marginLeft: 6 }}>Pro</span>}</span><span className="hint" style={{ margin: 0 }}>{t.sub}</span></span>
                <input type="checkbox" checked={checked} disabled={busy || locked} onChange={(e) => void run(() => api.setNotify(patch(e.target.checked)), "")} />
              </label>
            );
          })}
        </div>
        {errors.form && <p className="err" style={{ margin: 0 }}>{errors.form}</p>}
        {msg && <p className="ok" style={{ margin: 0 }}>{msg}</p>}
      </div>
    </section>
  );
}

function Security({ onLogout }: { onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ currentPin: "", newPin: "", again: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({}); setMsg("");
    if (f.newPin !== f.again) { setErrors({ again: "Konfirmasi PIN tidak sama" }); return; }
    setBusy(true);
    try { await api.changePin(f.currentPin, f.newPin); setMsg("PIN diganti. Gunakan PIN baru saat masuk berikutnya."); setF({ currentPin: "", newPin: "", again: "" }); setOpen(false); }
    catch (err) { setErrors(err instanceof ApiError ? err.errors : { form: "Terjadi kesalahan" }); }
    finally { setBusy(false); }
  }
  const pinInput = (k: keyof typeof f, label: string) => (
    <label className="fld"><span style={{ fontWeight: 600 }}>{label}</span>
      <input type="password" inputMode="numeric" maxLength={PIN_LENGTH} autoComplete="off" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} required placeholder={`${PIN_LENGTH} angka`} /></label>
  );
  return (
    <section className="sec">
      <h2>Keamanan &amp; Akun</h2>
      <div className="card">
        <button className="ghost block" style={{ justifyContent: "space-between", color: "var(--ink)", padding: "4px 0" }} onClick={() => setOpen(!open)}>
          <span>Ubah PIN</span><Icon n="chevron" size={20} />
        </button>
        {open && (
          <form style={{ display: "contents" }} onSubmit={submit}>
            {pinInput("currentPin", "PIN saat ini")}{errors.currentPin && <p className="err" style={{ margin: 0 }}>{errors.currentPin}</p>}
            {pinInput("newPin", "PIN baru")}{errors.newPin && <p className="err" style={{ margin: 0 }}>{errors.newPin}</p>}
            {pinInput("again", "Ulangi PIN baru")}{errors.again && <p className="err" style={{ margin: 0 }}>{errors.again}</p>}
            {errors.form && <p className="err" style={{ margin: 0 }}>{errors.form}</p>}
            <button type="submit" disabled={busy}>Simpan PIN</button>
          </form>
        )}
        {msg && <p className="ok" style={{ margin: 0 }}>{msg}</p>}
        <div className="divider"><button className="danger block" onClick={onLogout}><Icon n="logout" size={18} />Keluar dari akun</button></div>
      </div>
    </section>
  );
}
