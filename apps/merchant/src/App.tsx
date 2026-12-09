import { useCallback, useEffect, useState } from "react";
import type { AnalyticsRange } from "@ripiw/shared";
import { api, type CardFull, type FeedbackQuery, type Me, type Period } from "./api";
import { Login } from "./Login";
import { Analytics } from "./Analytics";
import { AdminCardDetail, AdminSettings } from "./Admin";
import { FeedbackDetail, Inbox, type FeedbackOps } from "./Feedback";
import { AdminHomePage, CardHomePage } from "./Home";
import { RequestList, RequestThread, type RequestOps } from "./Requests";
import { Settings } from "./Settings";
import { Icon, RequestPromo, type IconName } from "./ui";

type Session =
  | { kind: "card"; card: CardFull }
  | { kind: "admin"; me: Me }
  | { kind: "none"; notAdmin?: boolean };

function useHash() {
  const [hash, setHash] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => { setHash(location.hash.slice(1) || "/"); window.scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
}

// Objek/fungsi stabil (referensi tetap) agar komponen tidak memuat ulang terus-menerus.
const cardOps: FeedbackOps = {
  base: "#/feedback",
  key: "card",
  autoRead: true,
  list: (q: FeedbackQuery) => api.cardFeedback(q),
  get: api.cardFeedbackOne,
  update: api.updateCardFeedback,
};
const adminOps: FeedbackOps = {
  base: "#/admin/feedback",
  key: "admin",
  list: (q: FeedbackQuery) => api.adminFeedback(q),
  get: api.adminFeedbackOne,
  update: api.updateAdminFeedback,
};
const cardRequestOps: RequestOps = {
  base: "#/requests", admin: false,
  list: api.cardRequests, get: api.cardRequest, send: api.sendCardRequest, create: api.createCardRequest,
};
const adminRequestOps: RequestOps = {
  base: "#/admin/requests", admin: true,
  list: api.adminRequests, get: api.adminRequest, send: api.sendAdminRequest, setStatus: api.setAdminRequestStatus,
};
const cardAnalytics = (r: AnalyticsRange, p: Period) => api.cardAnalytics(r, p);
const cardStats = (r: AnalyticsRange, p: Period) => api.cardStats(r, p);
const adminAnalyticsAll = (r: AnalyticsRange) => api.adminAnalytics(r);
const adminStatsAll = (r: AnalyticsRange) => api.adminStats(r);

type Tab = { id: string; href: string; label: string; icon: IconName };

function Shell({ top, tabs, active, badge, extraBadge, children }: { top: React.ReactNode; tabs: Tab[]; active: string; badge: number; extraBadge?: Record<string, number>; children: React.ReactNode }) {
  return (
    <div className="shell">
      <header className="topbar">{top}</header>
      <main className="content">{children}</main>
      <nav className="bottomnav" aria-label="Navigasi utama" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((t) => (
          <a key={t.id} href={t.href} className={active === t.id ? "on" : ""} aria-current={active === t.id ? "page" : undefined}>
            <span style={{ position: "relative", display: "inline-flex" }}>
              <Icon n={t.icon} size={22} />
              {(extraBadge?.[t.id] ?? 0) > 0 && <span className="dot" aria-label="Pesan baru">{extraBadge![t.id]}</span>}
              {t.id === "feedback" && badge > 0 && <span className="dot" aria-label={`${badge} masukan baru`}>{badge > 99 ? "99+" : badge}</span>}
            </span>
            {t.label}
          </a>
        ))}
      </nav>
    </div>
  );
}

const CARD_TABS: Tab[] = [
  { id: "home", href: "#/", label: "Beranda", icon: "home" },
  { id: "feedback", href: "#/feedback", label: "Masukan", icon: "inbox" },
  { id: "analytics", href: "#/analytics", label: "Analitik", icon: "chart" },
  { id: "settings", href: "#/settings", label: "Pengaturan", icon: "cards" },
];
const ADMIN_TABS: Tab[] = [
  { id: "home", href: "#/admin", label: "Beranda", icon: "home" },
  { id: "feedback", href: "#/admin/feedback", label: "Masukan", icon: "inbox" },
  { id: "analytics", href: "#/admin/analytics", label: "Analitik", icon: "chart" },
  { id: "settings", href: "#/admin/settings", label: "Pengaturan", icon: "cards" },
];

/** Tujuan setelah masuk: ?lanjut=pengaturan (dari halaman "Kartu aktif") membuka Pengaturan, selain itu Beranda. */
function afterLogin(): string {
  const next = new URLSearchParams(location.search).get("lanjut");
  history.replaceState(null, "", location.pathname); // buang ?kode=&lanjut= dari alamat
  return next === "pengaturan" ? "/settings" : "/";
}

export function App() {
  const [session, setSession] = useState<Session | undefined>(undefined);
  const [newCount, setNewCount] = useState(0);
  const [reqUnread, setReqUnread] = useState(0);
  const hash = useHash();

  const loadSession = useCallback(async () => {
    try { setSession({ kind: "card", card: await api.card() }); return; } catch { /* bukan sesi kartu */ }
    try {
      const me = await api.me();
      setSession(me.isAdmin ? { kind: "admin", me } : { kind: "none", notAdmin: true });
    } catch { setSession({ kind: "none" }); }
  }, []);
  useEffect(() => { void loadSession(); }, [loadSession]);

  // Lencana jumlah masukan belum dibaca di tab Masukan, hanya untuk merchant; diperbarui tiap pindah
  // halaman. Admin sengaja tanpa lencana: masukan ditangani merchant, jadi angkanya tidak bisa dikosongkan admin.
  const kind = session?.kind;
  useEffect(() => {
    if (kind !== "card" && kind !== "admin") return;
    if (kind === "card") api.cardStats("all", "all").then((s) => setNewCount(s.unread), () => {});
    (kind === "card" ? api.cardRequestsUnread() : api.adminRequestsUnread()).then((r) => setReqUnread(r.n), () => {});
  }, [kind, hash]);

  if (session === undefined) return <div className="wrap mut">Memuat…</div>;
  if (session.kind === "none") return <Login notAdmin={session.notAdmin} onCard={() => { location.hash = afterLogin(); void loadSession(); }} />;

  const logout = async () => {
    if (session.kind === "card") await api.cardLogout(); else await api.googleLogout();
    location.hash = "/";
    setSession({ kind: "none" });
  };

  if (session.kind === "card") {
    const card = session.card;
    const fm = hash.match(/^\/feedback\/([A-Za-z0-9-]+)$/);
    const rq = hash.match(/^\/requests(?:\/([A-Za-z0-9-]+))?$/);
    const active = rq ? "settings" : hash === "/settings" ? "settings" : fm || hash === "/feedback" ? "feedback" : hash === "/analytics" ? "analytics" : "home";
    const plusActive = card.plan === "plus" && (card.plusUntil ?? 0) > Date.now() / 1000;
    const top = (
      <>
        <div className="brand">
          <img src={`${import.meta.env.BASE_URL}brand/logo.png`} alt="ripiw.id" className="logo-img" /><span className="sl" aria-hidden="true">/</span><span className="nm">{card.alias ?? card.code}</span>
          <span className={`badge ${plusActive ? "b-sec" : ""}`}>{plusActive ? "Plus" : "Basic"}</span>
        </div>
        <a href="#/settings" className="iconbtn" aria-label="Pengaturan profil merchant" style={{ position: "relative" }}><Icon n="person" />{reqUnread > 0 && <span className="dot" aria-label={`${reqUnread} balasan baru`}>{reqUnread}</span>}</a>
      </>
    );
    return (
      <Shell top={top} tabs={CARD_TABS} active={active} badge={newCount} extraBadge={{ settings: reqUnread }}>
        {active === "home" && <CardHomePage card={card} requestsUnread={reqUnread} />}
        {active === "feedback" && (fm
          ? <FeedbackDetail key={fm[1]} id={fm[1]!} ops={cardOps} backHref="#/feedback" />
          : <Inbox ops={cardOps} periodToggle={card.places.length > 1} basicNote={card.plan === "basic"} footer={<RequestPromo unread={reqUnread} />} />)}
        {active === "analytics" && <Analytics loadAnalytics={cardAnalytics} loadStats={cardStats} periodToggle={card.places.length > 1} insight plus={card.effectivePlan === "plus"} requestsUnread={reqUnread} />}
        {rq ? (rq[1] ? <RequestThread key={rq[1]} id={rq[1]} ops={cardRequestOps} backHref="#/requests" /> : <RequestList ops={cardRequestOps} backHref="#/settings" />)
          : active === "settings" && <Settings card={card} onChange={loadSession} onLogout={logout} requestsUnread={reqUnread} />}
      </Shell>
    );
  }

  // Admin
  const m = hash.match(/^\/admin\/card\/([a-z0-9-]+)$/);
  const fm = hash.match(/^\/admin\/feedback\/([A-Za-z0-9-]+)$/);
  const arq = hash.match(/^\/admin\/requests(?:\/([A-Za-z0-9-]+))?$/);
  const active = arq || hash === "/admin/settings" ? "settings" : fm || hash === "/admin/feedback" ? "feedback" : hash === "/admin/analytics" ? "analytics" : "home";
  const top = (
    <>
      <div className="brand"><img src={`${import.meta.env.BASE_URL}brand/logo.png`} alt="ripiw.id" className="logo-img" /><span className="sl" aria-hidden="true">/</span><span className="nm">Admin</span><span className="badge b-sec">Admin</span></div>
      <a href="#/admin/settings" className="iconbtn" aria-label="Pengaturan admin"><Icon n="person" /></a>
    </>
  );
  return (
    <Shell top={top} tabs={ADMIN_TABS} active={active} badge={0} extraBadge={{ settings: reqUnread }}>
      {m ? <AdminCardDetail code={m[1]!} />
        : arq ? (arq[1] ? <RequestThread key={arq[1]} id={arq[1]} ops={adminRequestOps} backHref="#/admin/requests" /> : <RequestList ops={adminRequestOps} backHref="#/admin/settings" />)
        : active === "feedback" ? (fm
          ? <FeedbackDetail key={fm[1]} id={fm[1]!} ops={adminOps} backHref="#/admin/feedback" />
          : <Inbox title="Semua masukan" ops={adminOps} showUnit />)
        : active === "analytics" ? <Analytics title="Analitik semua kartu" loadAnalytics={adminAnalyticsAll} loadStats={adminStatsAll} />
        : active === "settings" ? <AdminSettings email={session.me.email} onLogout={logout} />
        : <AdminHomePage />}
    </Shell>
  );
}
