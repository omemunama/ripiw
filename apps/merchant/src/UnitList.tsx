import type { UnitDto } from "@ripiw/shared";
import { MAX_FREE_UNITS } from "@ripiw/shared";

export function UnitList({ units }: { units: UnitDto[] }) {
  const freeCount = units.filter((u) => u.plan === "free").length;
  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>Unit QR+NFC</h2>
        <a href="#/new"><button disabled={freeCount >= MAX_FREE_UNITS} title={freeCount >= MAX_FREE_UNITS ? "Paket Free hanya 1 unit" : ""}>+ Tambah</button></a>
      </div>
      {units.length === 0 && (
        <div className="card">
          <b>Belum ada unit.</b>
          <p className="mut">Buat unit pertama Anda untuk mendapatkan tautan ulasan, kode QR, dan kartu NFC.</p>
        </div>
      )}
      {units.map((u) => (
        <a key={u.id} href={`#/unit/${u.id}`} className="card unit">
          {u.hasLogo ? (
            <img className="thumb" src={`/${u.slug}/logo?v=${u.logoVersion}`} alt="" />
          ) : (
            <div className="thumb">{u.name.slice(0, 1).toUpperCase()}</div>
          )}
          <div className="grow">
            <b>{u.name}</b>
            <div className="mut">ripiw.id/{u.slug}</div>
          </div>
          {!u.active && <span className="badge off">Nonaktif</span>}
          <span className={u.plan === "pro" ? "badge pro" : "badge"}>{u.plan === "pro" ? "Pro" : "Free"}</span>
        </a>
      ))}
    </>
  );
}
