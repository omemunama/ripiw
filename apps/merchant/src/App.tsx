import { useCallback, useEffect, useState } from "react";
import type { UnitDto } from "@ripiw/shared";
import { api, type Me } from "./api";
import { Login } from "./Login";
import { UnitList } from "./UnitList";
import { NewUnit } from "./NewUnit";
import { UnitDetail } from "./UnitDetail";
import { Inbox } from "./Inbox";
import { Analytics } from "./Analytics";

function useHash() {
  const [hash, setHash] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1) || "/");
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}
export const go = (path: string) => { location.hash = path; };

export function App() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [units, setUnits] = useState<UnitDto[]>([]);
  const hash = useHash();

  const refresh = useCallback(async () => setUnits(await api.listUnits()), []);

  useEffect(() => {
    api.me().then(setMe, () => setMe(null));
  }, []);
  useEffect(() => {
    if (me) refresh().catch(() => {});
  }, [me, refresh]);

  if (me === undefined) return <div className="wrap mut">Memuat…</div>;
  if (me === null) return <Login />;

  const logout = async () => { await api.logout(); setMe(null); setUnits([]); go("/"); };
  const unitMatch = hash.match(/^\/unit\/([\w-]+)$/);
  const unit = unitMatch ? units.find((u) => u.id === unitMatch[1]) : undefined;
  const tab = hash === "/feedback" ? "feedback" : hash === "/analytics" ? "analytics" : "units";
  const upsert = (u: UnitDto) => setUnits((prev) => [u, ...prev.filter((p) => p.id !== u.id)].sort((a, b) => b.createdAt - a.createdAt));

  return (
    <div className="wrap">
      <header className="bar">
        <h1>ripiw.id</h1>
        <div className="row">
          <span className="mut">{me.email}</span>
          <button className="ghost" onClick={logout}>Keluar</button>
        </div>
      </header>
      <nav className="tabs">
        <a href="#/" className={tab === "units" ? "on" : ""}>Unit</a>
        <a href="#/feedback" className={tab === "feedback" ? "on" : ""}>Masukan</a>
        <a href="#/analytics" className={tab === "analytics" ? "on" : ""}>Analitik</a>
      </nav>
      {hash === "/feedback" ? (
        <Inbox units={units} />
      ) : hash === "/analytics" ? (
        <Analytics units={units} />
      ) : hash === "/new" ? (
        <NewUnit onCreated={(u) => { upsert(u); go(`/unit/${u.id}`); }} />
      ) : unitMatch ? (
        unit ? <UnitDetail unit={unit} onChange={upsert} /> : <p className="mut">Unit tidak ditemukan. <a href="#/">Kembali</a></p>
      ) : (
        <UnitList units={units} />
      )}
    </div>
  );
}
