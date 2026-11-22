import type { AdminCardDto, AnalyticsDto, AnalyticsRange, CardDto, FeedbackDto, FeedbackStatus } from "@ripiw/shared";

export type Me = { id: string; email: string; name: string | null; isAdmin: boolean };
export type PlaceHistory = { placeName: string | null; startedAt: number; endedAt: number | null };
export type CardFull = CardDto & { places: PlaceHistory[] };
export type Period = "current" | "all";
export type Batch = { batchId: string; cards: { code: string; pin: string }[] };

export class ApiError extends Error {
  constructor(public status: number, public errors: Record<string, string>) {
    super(Object.values(errors)[0] ?? `HTTP ${status}`);
  }
}

async function req<T>(method: string, path: string, body?: BodyInit | object, headers: Record<string, string> = {}): Promise<T> {
  const isJson = body !== undefined && !(body instanceof Blob);
  const res = await fetch(`/api${path}`, {
    method,
    headers: { "x-ripiw": "1", ...(isJson ? { "content-type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : isJson ? JSON.stringify(body) : (body as BodyInit),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.errors ?? { form: data.error ?? "Terjadi kesalahan" });
  return data as T;
}

const qs = (o: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const api = {
  // --- sesi ---
  me: () => req<Me>("GET", "/me"), // sesi Google (admin)
  googleLogout: () => req<{ ok: true }>("POST", "/auth/logout"),
  cardLogin: (login: string, pin: string) => req<CardDto>("POST", "/card/login", { login, pin }),
  cardLogout: () => req<{ ok: true }>("POST", "/card/logout"),

  // --- merchant (sesi kartu) ---
  card: () => req<CardFull>("GET", "/card"),
  saveSettings: (v: { merchantName: string; waNumber: string; alias?: string }) => req<CardDto>("PATCH", "/card", v),
  changePlace: (mapsUrl: string, pin: string) => req<CardDto>("POST", "/card/place", { mapsUrl, pin }),
  uploadLogo: (blob: Blob) => req<CardDto>("PUT", "/card/logo", blob, { "content-type": blob.type }),
  deleteLogo: () => req<CardDto>("DELETE", "/card/logo"),
  cardFeedback: (status: FeedbackStatus | "", period: Period) =>
    req<FeedbackDto[]>("GET", `/card/feedback${qs({ status: status || undefined, period })}`),
  setCardFeedbackStatus: (id: string, status: FeedbackStatus) => req<{ ok: true }>("PATCH", `/card/feedback/${id}`, { status }),
  cardAnalytics: (range: AnalyticsRange, period: Period) =>
    req<AnalyticsDto>("GET", `/card/analytics${qs({ range, period })}`),

  // --- admin (sesi Google + ADMIN_EMAILS) ---
  adminSummary: () => req<{ total: number; unclaimed: number; active: number; pro: number }>("GET", "/admin/summary"),
  adminCards: (q: { status?: string; q?: string; batch?: string; offset?: number }) =>
    req<{ total: number; items: AdminCardDto[] }>("GET", `/admin/cards${qs({ status: q.status, q: q.q, batch: q.batch, offset: q.offset ? String(q.offset) : undefined })}`),
  adminCard: (code: string) => req<{ card: AdminCardDto; places: { placeName: string | null; startedAt: number; endedAt: number | null }[] }>("GET", `/admin/cards/${code}`),
  adminBatch: (count: number) => req<Batch>("POST", "/admin/batches", { count }),
  adminPaid: (code: string, months: number) => req<{ proUntil: number }>("POST", `/admin/cards/${code}/paid`, { months }),
  adminNewPin: (code: string) => req<{ pin: string }>("POST", `/admin/cards/${code}/pin`),
  adminReset: (code: string) => req<{ ok: true }>("POST", `/admin/cards/${code}/reset`),
  adminSetAlias: (code: string, alias: string) => req<{ ok: true }>("PATCH", `/admin/cards/${code}`, { alias }),
  adminSetActive: (code: string, active: boolean) => req<{ ok: true }>("PATCH", `/admin/cards/${code}`, { active }),
  adminFeedback: (code: string | undefined, status: FeedbackStatus | "") =>
    req<FeedbackDto[]>("GET", `/admin/feedback${qs({ code, status: status || undefined })}`),
  adminSetFeedbackStatus: (id: string, status: FeedbackStatus) => req<{ ok: true }>("PATCH", `/admin/feedback/${id}`, { status }),
  adminAnalytics: (range: AnalyticsRange, code?: string) => req<AnalyticsDto>("GET", `/admin/analytics${qs({ range, code })}`),
};
