import { useCallback, useEffect, useState } from "react";
import { api, type CardFull, type Me, type Period } from "./api";
import { Login } from "./Login";
import { CardHome } from "./CardHome";
import { Inbox } from "./Inbox";
import { Analytics } from "./Analytics";
import { AdminBatch, AdminCardDetail, AdminCards } from "./Admin";

type Session =
  | { kind: "card"; card: CardFull }
  | { kind: "admin"; me: Me }
  | { kind: "none"; notAdmin?: boolean };

function useHash() {
  const [hash, setHash] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1) || "/");
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}

// Pemuat stabil (referensi tetap) agar Inbox/Analytics tidak memuat ulang terus-menerus.
const cardFeedback = (s: Parameters<typeof api.cardFeedback>[0], p: Period) => api.cardFeedback(s, p);
const cardAnalytics = (r: Parameters<typeof api.cardAnalytics>[0], p: Period) => api.cardAnalytics(r, p);
const adminFeedbackAll = (s: Parameters<typeof api.adminFeedback>[1]) => api.adminFeedback(undefined, s);
const adminAnalyticsAll = (r: Parameters<typeof api.adminAnalytics>[0]) => api.adminAnalytics(r);

export function App() {
  const [session, setSession] = useState<Session | undefined>(undefined);
  const hash = useHash();

  const loadSession = useCallback(async () => {
    try { setSession({ kind: "card", card: await api.card() }); return; } catch { /* bukan sesi kartu */ }
    try {
      const me = await api.me();
      setSession(me.isAdmin ? { kind: "admin", me } : { kind: "none", notAdmin: true });
    } catch { setSession({ kind: "none" }); }
  }, []);
  useEffect(() => { void loadSession(); }, [loadSession]);

  if (session === undefined) return <div className="wrap mut">Memuat…</div>;
  if (session.kind === "none") return <Login notAdmin={session.notAdmin} onCard={() => { location.hash = "/"; void loadSession(); }} />;

  const logout = async () => {
    if (session.kind === "card") await api.cardLogout(); else await api.googleLogout();
    location.hash = "/";
    setSession({ kind: "none" });
  };

  if (session.kind === "card") {
    const card = session.card;
    const tab = hash === "/feedback" ? "feedback" : hash === "/analytics" ? "analytics" : "home";
    return (
      <div className="wrap">
        <header className="bar">
          <h1>ripiw.id</h1>
          <div className="row"><span className="mut">{card.alias ?? card.code}</span><button className="ghost" onClick={logout}>Keluar</button></div>
        </header>
        <nav className="tabs">
          <a href="#/" className={tab === "home" ? "on" : ""}>Beranda</a>
          <a href="#/feedback" className={tab === "feedback" ? "on" : ""}>Masukan</a>
          <a href="#/analytics" className={tab === "analytics" ? "on" : ""}>Analitik</a>
        </nav>
        {tab === "home" && <CardHome card={card} onChange={loadSession} />}
        {tab === "feedback" && (
          <Inbox load={cardFeedback} setStatus={api.setCardFeedbackStatus} periodToggle={card.places.length > 1} freeNote={card.plan === "free"} />
        )}
        {tab === "analytics" && <Analytics load={cardAnalytics} periodToggle={card.places.length > 1} />}
      </div>
    );
  }

  // Admin
  const m = hash.match(/^\/admin\/card\/([a-z0-9]+)$/);
  const tab = hash === "/admin/batch" ? "batch" : hash === "/admin/analytics" ? "analytics" : hash === "/admin/feedback" ? "feedback" : "cards";
  return (
    <div className="wrap">
      <header className="bar">
        <h1>ripiw.id · Admin</h1>
        <div className="row"><span className="mut">{session.me.email}</span><button className="ghost" onClick={logout}>Keluar</button></div>
      </header>
      <nav className="tabs">
        <a href="#/admin" className={tab === "cards" ? "on" : ""}>Kartu</a>
        <a href="#/admin/batch" className={tab === "batch" ? "on" : ""}>Batch</a>
        <a href="#/admin/feedback" className={tab === "feedback" ? "on" : ""}>Masukan</a>
        <a href="#/admin/analytics" className={tab === "analytics" ? "on" : ""}>Analitik</a>
      </nav>
      {m ? <AdminCardDetail code={m[1]!} />
        : tab === "batch" ? <AdminBatch />
        : tab === "feedback" ? <Inbox title="Semua masukan" load={adminFeedbackAll} setStatus={api.adminSetFeedbackStatus} showUnit />
        : tab === "analytics" ? <Analytics title="Analitik semua kartu" load={adminAnalyticsAll} />
        : <AdminCards />}
    </div>
  );
}
