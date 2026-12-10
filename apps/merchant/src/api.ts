import type {
  AdminCardDto, AiReportDto, FeatureRequestDetailDto, FeatureRequestDto, RequestStatus, AiUsageDto, AnalyticsDto, AnalyticsRange, CardDto, FeedbackDetailDto, FeedbackDto, FeedbackPageDto, FeedbackStatus, FeedbackUpdate, InsightStatsDto, NotifyPrefs,
} from "@ripiw/shared";

export type Me = { id: string; email: string; name: string | null; isAdmin: boolean };
export type PlaceHistory = { placeName: string | null; startedAt: number; endedAt: number | null };
export type CardFull = CardDto & { places: PlaceHistory[]; telegramAvailable: boolean };
export type HomeData = { analytics: AnalyticsDto; stats: InsightStatsDto; recent: FeedbackDto[] };
export type AdminHomeData = { summary: { total: number; unclaimed: number; active: number; plus: number }; analytics: AnalyticsDto; stats: InsightStatsDto; recent: FeedbackDto[] };
export type TelegramStatus = { configured: boolean; aiBound: boolean; bot?: string; webhook?: { url: string; lastError: string | null } };
export type Period = "current" | "all";
/** Filter dan halaman daftar masukan; disaring di server. */
export type FeedbackQuery = { page: number; period: Period; status: FeedbackStatus | ""; kind: string; category: string; priority: string };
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
  cardHome: () => req<HomeData>("GET", "/card/home"),
  cardFeedback: (q: FeedbackQuery) => req<FeedbackPageDto>("GET", `/card/feedback${qs({ ...q, page: q.page > 1 ? String(q.page) : undefined })}`),
  cardFeedbackOne: (id: string) => req<FeedbackDetailDto>("GET", `/card/feedback/${id}`),
  updateCardFeedback: (id: string, upd: FeedbackUpdate) => req<FeedbackDetailDto>("PATCH", `/card/feedback/${id}`, upd),
  cardStats: (range: AnalyticsRange, period: Period) => req<InsightStatsDto>("GET", `/card/stats${qs({ range, period })}`),
  cardReports: () => req<AiReportDto[]>("GET", "/card/reports"),
  changePin: (currentPin: string, newPin: string) => req<{ ok: true }>("POST", "/card/pin", { currentPin, newPin }),
  setNotify: (v: Partial<NotifyPrefs>) => req<CardDto>("PATCH", "/card/notify", v),
  telegramLink: () => req<{ url: string }>("GET", "/card/telegram/link"),
  telegramDisconnect: () => req<CardDto>("DELETE", "/card/telegram"),
  telegramTest: () => req<{ ok: true }>("POST", "/card/telegram/test"),
  cardAnalytics: (range: AnalyticsRange, period: Period) =>
    req<AnalyticsDto>("GET", `/card/analytics${qs({ range, period })}`),

  // --- admin (sesi Google + ADMIN_EMAILS) ---
  adminSummary: () => req<{ total: number; unclaimed: number; active: number; plus: number }>("GET", "/admin/summary"),
  adminCards: (q: { status?: string; q?: string; batch?: string; offset?: number }) =>
    req<{ total: number; items: AdminCardDto[] }>("GET", `/admin/cards${qs({ status: q.status, q: q.q, batch: q.batch, offset: q.offset ? String(q.offset) : undefined })}`),
  adminCard: (code: string) => req<{ card: AdminCardDto; places: { placeName: string | null; placeId: string | null; reviewUrl: string | null; startedAt: number; endedAt: number | null }[] }>("GET", `/admin/cards/${code}`),
  adminBatch: (count: number) => req<Batch>("POST", "/admin/batches", { count }),
  adminPaid: (code: string, months: number) => req<{ plusUntil: number }>("POST", `/admin/cards/${code}/paid`, { months }),
  adminNewPin: (code: string) => req<{ pin: string }>("POST", `/admin/cards/${code}/pin`),
  adminHandover: (code: string, keepPlus: boolean) => req<{ pin: string }>("POST", `/admin/cards/${code}/handover`, { keepPlus }),
  adminReset: (code: string) => req<{ ok: true }>("POST", `/admin/cards/${code}/reset`),
  adminSetAlias: (code: string, alias: string) => req<{ ok: true }>("PATCH", `/admin/cards/${code}`, { alias }),
  adminSetActive: (code: string, active: boolean) => req<{ ok: true }>("PATCH", `/admin/cards/${code}`, { active }),
  adminHome: () => req<AdminHomeData>("GET", "/admin/home"),
  adminFeedback: (q: FeedbackQuery, code?: string) => req<FeedbackPageDto>("GET", `/admin/feedback${qs({ ...q, page: q.page > 1 ? String(q.page) : undefined, code })}`),
  adminFeedbackOne: (id: string) => req<FeedbackDetailDto>("GET", `/admin/feedback/${id}`),
  updateAdminFeedback: (id: string, upd: FeedbackUpdate) => req<FeedbackDetailDto>("PATCH", `/admin/feedback/${id}`, upd),
  adminStats: (range: AnalyticsRange, code?: string) => req<InsightStatsDto>("GET", `/admin/stats${qs({ range, code })}`),
  adminAiUsage: (month?: string) => req<AiUsageDto>("GET", `/admin/ai-usage${qs({ month })}`),
  // --- permintaan fitur ---
  cardRequests: () => req<{ items: FeatureRequestDto[]; unread: number }>("GET", "/card/requests"),
  cardRequestsUnread: () => req<{ n: number }>("GET", "/card/requests/unread"),
  cardRequest: (id: string) => req<FeatureRequestDetailDto>("GET", `/card/requests/${id}`),
  createCardRequest: (v: { title: string; body: string }) => req<FeatureRequestDetailDto>("POST", "/card/requests", v),
  sendCardRequest: (id: string, body: string) => req<FeatureRequestDetailDto>("POST", `/card/requests/${id}/messages`, { body }),
  adminRequests: () => req<{ items: FeatureRequestDto[]; unread: number }>("GET", "/admin/requests"),
  adminRequestsUnread: () => req<{ n: number }>("GET", "/admin/requests/unread"),
  adminRequest: (id: string) => req<FeatureRequestDetailDto>("GET", `/admin/requests/${id}`),
  sendAdminRequest: (id: string, body: string) => req<FeatureRequestDetailDto>("POST", `/admin/requests/${id}/messages`, { body }),
  setAdminRequestStatus: (id: string, status: RequestStatus) => req<FeatureRequestDetailDto>("PATCH", `/admin/requests/${id}`, { status }),
  adminTelegram: () => req<TelegramStatus>("GET", "/admin/telegram"),
  adminTelegramSetup: () => req<{ ok: true }>("POST", "/admin/telegram/setup"),
  adminAnalytics: (range: AnalyticsRange, code?: string) => req<AnalyticsDto>("GET", `/admin/analytics${qs({ range, code })}`),
};
