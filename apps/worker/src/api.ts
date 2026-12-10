import { Hono, type Context, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { Google, decodeIdToken, generateCodeVerifier, generateState } from "arctic";
import { createDb } from "@ripiw/db";
import {
  ANALYTICS_RANGES, FEEDBACK_STATUSES, MAX_LOGO_BYTES, batchSchema, cardSettingsSchema,
  REQUEST_STATUSES, FEEDBACK_PAGE_SIZE, PLAN_LIMITS, isPlusActive, requestCreateSchema, requestMessageSchema, requestStatusSchema, planOf, aliasSchema, changePinSchema, changePlaceSchema, detectImageType, feedbackUpdateSchema, loginSchema, normalizeWa, notifySchema, paidSchema,
  type AnalyticsRange, type FeedbackStatus,
} from "@ripiw/shared";
import type { AppEnv, Bindings, Unit } from "./env";
import { createSession, destroySession, getSessionUser, upsertDevUser, upsertGoogleUser } from "./auth";
import { CARD_COOKIE, CARD_SESSION_SEC, cardSessionValid, cardSessionVersion, parseCardSession, signCardSession } from "./crypto";
import { resolvePlace } from "./maps";
import { analytics, feedbackStats, getFeedbackDetail, listFeedback, listFeedbackPage, updateFeedback } from "./data/inbox";
import { addMessage, createRequest, getRequest, listRequests, requestUnit, setRequestStatus, unreadRequests } from "./data/requests";
import { notifyAdminPlaceChange, notifyAdminRequest, notifyMerchantRequest } from "./notify";
import { pinContext } from "./pin";
import { adminAiUsage, aiUsedThisMonth } from "./data/usage";
import { listReports } from "./data/reports";
import {
  adminSummary, aliasTaken, applyPlace, changePin, createBatch, currentPeriodStart, handoverCard, disconnectTelegram, getUnitByLogin, getUnitBySlug,
  listCardsAdmin, listPlaceHistory, markPaid, regeneratePin, resetCard, setActive, setAlias, setLogoKey, setNotify, toCardDto, cardDto,
  updateSettings, verifyPin,
} from "./data/units";
import {
  handleTelegramUpdate, notifyUnit, setTelegramWebhook, telegramLink, telegramReady, telegramWebhookInfo,
} from "./telegram";
import { timingSafeEqual } from "./crypto";

export const api = new Hono<AppEnv>();

const dbOf = (c: { env: Bindings }) => createDb(c.env.DB);
const isSecure = (c: Context<AppEnv>) => new URL(c.req.url).protocol === "https:";

/** Halaman utama dasbor setelah login: root di APP_HOST, selain itu APP_BASE_PATH. */
const appHome = (c: Context<AppEnv>) =>
  new URL(c.req.url).hostname === c.env.APP_HOST ? "/" : (c.env.APP_BASE_PATH ?? "/");

const zodErrors = (issues: { path: PropertyKey[]; message: string }[]) => {
  const e: Record<string, string> = {};
  for (const i of issues) e[String(i.path[0] ?? "form")] ??= i.message;
  return e;
};
const pickRange = (v: string | undefined): AnalyticsRange =>
  (ANALYTICS_RANGES as readonly string[]).includes(v ?? "") ? (v as AnalyticsRange) : "7d";
const pickStatus = (v: string | undefined): FeedbackStatus | undefined =>
  (FEEDBACK_STATUSES as readonly string[]).includes(v ?? "") ? (v as FeedbackStatus) : undefined;

// Perlindungan CSRF: request yang mengubah data wajib membawa header kustom
// (tidak bisa dikirim lintas-origin tanpa preflight CORS, yang tidak kita izinkan).
api.use("*", async (c, next) => {
  const m = c.req.method;
  const path = new URL(c.req.url).pathname;
  if (m !== "GET" && m !== "HEAD" && !path.startsWith("/api/auth/google") && path !== "/api/telegram/webhook" && c.req.header("x-ripiw") !== "1") {
    return c.json({ error: "csrf" }, 403);
  }
  await next();
});

api.get("/health", (c) => c.json({ ok: true }));

// Webhook Telegram: tidak memakai cookie; dilindungi rahasia yang dikirim Telegram di header.
api.post("/telegram/webhook", async (c) => {
  const secret = c.env.TELEGRAM_WEBHOOK_SECRET;
  const got = c.req.header("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || !timingSafeEqual(got, secret)) return c.json({ error: "forbidden" }, 403);
  const update = await c.req.json().catch(() => null);
  if (update) c.executionCtx.waitUntil(handleTelegramUpdate(c.env, dbOf(c), update));
  return c.json({ ok: true });
});

// ===================== Login Google (khusus admin) =====================
const OAUTH_COOKIE_OPTS = (secure: boolean) =>
  ({ httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: 600 }) as const;

function googleClient(env: Bindings) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) return null;
  return new Google(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI);
}

api.get("/auth/google", (c) => {
  const google = googleClient(c.env);
  if (!google) return c.json({ error: "Google OAuth belum dikonfigurasi" }, 503);
  const state = generateState();
  const verifier = generateCodeVerifier();
  setCookie(c, "oauth_state", state, OAUTH_COOKIE_OPTS(isSecure(c)));
  setCookie(c, "oauth_verifier", verifier, OAUTH_COOKIE_OPTS(isSecure(c)));
  return c.redirect(google.createAuthorizationURL(state, verifier, ["openid", "email", "profile"]).toString());
});

api.get("/auth/google/callback", async (c) => {
  const google = googleClient(c.env);
  if (!google) return c.json({ error: "Google OAuth belum dikonfigurasi" }, 503);
  const state = c.req.query("state");
  const code = c.req.query("code");
  const savedState = getCookie(c, "oauth_state");
  const verifier = getCookie(c, "oauth_verifier");
  deleteCookie(c, "oauth_state", { path: "/" });
  deleteCookie(c, "oauth_verifier", { path: "/" });
  if (!state || !code || !savedState || !verifier || state !== savedState) return c.redirect(`${appHome(c)}?error=oauth`);
  try {
    const tokens = await google.validateAuthorizationCode(code, verifier);
    const claims = decodeIdToken(tokens.idToken()) as { sub: string; email?: string; email_verified?: boolean; name?: string };
    if (!claims.email || claims.email_verified === false) return c.redirect(`${appHome(c)}?error=email`);
    const db = dbOf(c);
    const user = await upsertGoogleUser(db, { sub: claims.sub, email: claims.email, name: claims.name });
    await createSession(c, db, user.id);
    return c.redirect(`${appHome(c)}#/admin`);
  } catch {
    return c.redirect(`${appHome(c)}?error=oauth`);
  }
});

// Hanya untuk pengembangan lokal (DEV_LOGIN=1 di .dev.vars).
api.get("/auth/dev-login", async (c) => {
  if (c.env.DEV_LOGIN !== "1") return c.notFound();
  const db = dbOf(c);
  const user = await upsertDevUser(db, c.req.query("email") ?? "dev@example.test");
  await createSession(c, db, user.id);
  return c.redirect(`${appHome(c)}#/admin`);
});

api.post("/auth/logout", async (c) => {
  await destroySession(c, dbOf(c));
  return c.json({ ok: true });
});

const adminEmails = (env: Bindings) =>
  (env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);

// Sesi Google: ada user? admin?
api.get("/me", async (c) => {
  const user = await getSessionUser(c, dbOf(c));
  if (!user) return c.json({ error: "unauthorized" }, 401);
  return c.json({ ...user, isAdmin: adminEmails(c.env).includes(user.email.toLowerCase()) });
});

const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = await getSessionUser(c, dbOf(c));
  if (!user) return c.json({ error: "unauthorized" }, 401);
  if (!adminEmails(c.env).includes(user.email.toLowerCase())) return c.json({ error: "forbidden" }, 403);
  c.set("user", user);
  await next();
};

// ===================== Merchant: kode + PIN =====================
const card = new Hono<AppEnv>();

/** Normalisasi input nama login. "" -> null (hapus). Kembalikan pesan galat bila tidak valid/sudah dipakai. */
async function normalizeAlias(db: ReturnType<typeof dbOf>, raw: string, unitId: string): Promise<{ value: string | null } | { error: string }> {
  if (raw.trim() === "") return { value: null };
  const parsed = aliasSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Nama login tidak valid" };
  if (await aliasTaken(db, parsed.data, unitId)) return { error: "Nama login sudah dipakai" };
  return { value: parsed.data };
}

const lockMsg = (until: number) => {
  const mins = Math.max(1, Math.ceil((until - Math.floor(Date.now() / 1000)) / 60));
  return `Terlalu banyak percobaan. Coba lagi dalam ${mins} menit.`;
};

card.post("/login", async (c) => {
  const parsed = loginSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const unit = await getUnitByLogin(db, parsed.data.login);
  if (!unit) return c.json({ errors: { form: "Kode/nama login atau PIN salah" } }, 401);
  const check = await verifyPin(db, c.env, unit, parsed.data.pin, await pinContext(c));
  if (check.result === "locked") return c.json({ errors: { form: lockMsg(check.lockedUntil!) } }, 429);
  if (check.result === "nopin") return c.json({ errors: { form: "Kartu ini belum punya PIN. Hubungi admin." } }, 403);
  if (check.result === "bad") return c.json({ errors: { form: `Kode/nama login atau PIN salah. Sisa percobaan: ${check.remaining}.` } }, 401);
  if (unit.status !== "active") return c.json({ errors: { form: "Kartu belum diaktivasi. Scan kartu untuk mengaktifkannya." } }, 409);
  setCookie(c, CARD_COOKIE, await signCardSession(c.env, unit.slug, cardSessionVersion(unit)), {
    httpOnly: true, secure: isSecure(c), sameSite: "Lax", path: "/api", maxAge: CARD_SESSION_SEC,
  });
  return c.json(await cardDto(dbOf(c), unit));
});

card.post("/logout", (c) => {
  deleteCookie(c, CARD_COOKIE, { path: "/api" });
  return c.json({ ok: true });
});

const requireCard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const session = parseCardSession(getCookie(c, CARD_COOKIE));
  if (!session) return c.json({ error: "unauthorized" }, 401);
  const unit = await getUnitBySlug(dbOf(c), session.code);
  // Sesi terikat pada versi PIN (hash + waktu ganti): setelah PIN diganti/diatur ulang, sesi di perangkat lain tidak berlaku lagi.
  if (!unit || unit.status !== "active" || !(await cardSessionValid(c.env, session, cardSessionVersion(unit)))) return c.json({ error: "unauthorized" }, 401);
  c.set("card", unit);
  await next();
};
card.use("*", async (c, next) => {
  const p = new URL(c.req.url).pathname;
  if (p.endsWith("/card/login") || p.endsWith("/card/logout")) return next();
  return requireCard(c, next);
});

card.get("/", async (c) => {
  const u = c.get("card");
  return c.json({ ...(await cardDto(dbOf(c), u)), telegramAvailable: telegramReady(c.env), places: (await listPlaceHistory(dbOf(c), u.id)).filter((p) => !hiddenFromMerchant(u, p.startedAt)).map((p) => ({
    placeName: p.placeName, startedAt: p.startedAt, endedAt: p.endedAt,
  })) });
});

// Ubah PIN: wajib PIN lama (sama seperti ganti tempat; percobaan salah ikut menghitung kunci).
card.post("/pin", async (c) => {
  const parsed = changePinSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const unit = c.get("card");
  const check = await verifyPin(db, c.env, unit, parsed.data.currentPin, await pinContext(c));
  if (check.result === "locked") return c.json({ errors: { form: lockMsg(check.lockedUntil!) } }, 429);
  if (check.result !== "ok") return c.json({ errors: { currentPin: check.result === "bad" ? `PIN salah. Sisa percobaan: ${check.remaining}.` : "PIN belum tersedia" } }, 401);
  await changePin(db, c.env, unit, parsed.data.newPin);
  // Perangkat ini tetap masuk; perangkat lain harus login ulang dengan PIN baru.
  const fresh = (await getUnitBySlug(db, unit.slug))!;
  setCookie(c, CARD_COOKIE, await signCardSession(c.env, fresh.slug, cardSessionVersion(fresh)), {
    httpOnly: true, secure: isSecure(c), sameSite: "Lax", path: "/api", maxAge: CARD_SESSION_SEC,
  });
  return c.json({ ok: true });
});

card.patch("/notify", async (c) => {
  const parsed = notifySchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const unit = c.get("card");
  const lim = PLAN_LIMITS[planOf(unit)];
  if ((parsed.data.all && !lim.notifyAll) || (parsed.data.daily && !lim.reports)) {
    return c.json({ errors: { form: "Fitur ini khusus paket Plus." }, locked: true }, 403);
  }
  await setNotify(db, unit.id, parsed.data);
  return c.json(await cardDto(db, (await getUnitBySlug(db, unit.slug))!));
});

card.get("/telegram/link", async (c) => {
  if (!telegramReady(c.env)) return c.json({ error: "Notifikasi Telegram belum tersedia" }, 503);
  return c.json({ url: await telegramLink(c.env, c.get("card").slug) });
});

card.delete("/telegram", async (c) => {
  const db = dbOf(c);
  const unit = c.get("card");
  await disconnectTelegram(db, unit.id);
  return c.json(await cardDto(db, (await getUnitBySlug(db, unit.slug))!));
});

card.post("/telegram/test", async (c) => {
  const unit = c.get("card");
  if (!unit.tgChatId) return c.json({ errors: { form: "Telegram belum terhubung" } }, 409);
  const ok = await notifyUnit(c.env, dbOf(c), unit, `✅ Tes notifikasi dari ripiw.id untuk <b>${unit.name ?? unit.slug}</b>.`);
  return ok ? c.json({ ok: true }) : c.json({ errors: { form: "Pesan gagal dikirim. Hubungkan ulang Telegram." } }, 502);
});

card.patch("/", async (c) => {
  const parsed = cardSettingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  let wa: string | null = null;
  if (parsed.data.waNumber) {
    wa = normalizeWa(parsed.data.waNumber);
    if (!wa) return c.json({ errors: { waNumber: "Nomor WhatsApp tidak valid (contoh: 0812…)" } }, 400);
  }
  const db = dbOf(c);
  const unit = c.get("card");
  let alias: string | null | undefined;
  if (parsed.data.alias !== undefined) {
    const a = await normalizeAlias(db, parsed.data.alias, unit.id);
    if ("error" in a) return c.json({ errors: { alias: a.error } }, 409);
    alias = a.value;
  }
  try {
    await updateSettings(db, unit.id, { merchantName: parsed.data.merchantName || null, waNumber: wa, ...(alias === undefined ? {} : { alias }) });
  } catch {
    return c.json({ errors: { alias: "Nama login sudah dipakai" } }, 409); // balapan dengan unique index
  }
  return c.json(await cardDto(db, (await getUnitBySlug(db, unit.slug))!));
});

// Ganti tempat: wajib PIN lagi. Riwayat tempat lama tersimpan.
card.post("/place", async (c) => {
  const parsed = changePlaceSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const unit = c.get("card");
  const check = await verifyPin(db, c.env, unit, parsed.data.pin, await pinContext(c));
  if (check.result === "locked") return c.json({ errors: { form: lockMsg(check.lockedUntil!) } }, 429);
  if (check.result !== "ok") return c.json({ errors: { pin: check.result === "bad" ? `PIN salah. Sisa percobaan: ${check.remaining}.` : "PIN belum tersedia" } }, 401);
  const place = await resolvePlace(parsed.data.mapsUrl);
  if (!place.ok) return c.json({ errors: { mapsUrl: place.error } }, 400);
  await applyPlace(db, unit, place);
  c.executionCtx.waitUntil(notifyAdminPlaceChange(c.env, unit, { name: unit.name, placeId: unit.placeId }, { name: place.name ?? null, placeId: place.placeId, reviewUrl: place.reviewUrl }));
  return c.json(await cardDto(db, (await getUnitBySlug(db, unit.slug))!));
});

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;

card.put("/logo", async (c) => {
  const unit = c.get("card");
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) return c.json({ errors: { logo: "Ukuran logo harus di bawah 512 KB setelah diproses" } }, 413);
  const type = detectImageType(bytes);
  if (!type) return c.json({ errors: { logo: "Format harus PNG, JPG, atau WebP" } }, 415);
  const key = `logos/${unit.id}/${crypto.randomUUID()}.${EXT[type]}`;
  await c.env.LOGOS.put(key, bytes, { httpMetadata: { contentType: type } });
  const db = dbOf(c);
  await setLogoKey(db, unit.id, key);
  if (unit.logoKey) c.executionCtx.waitUntil(c.env.LOGOS.delete(unit.logoKey));
  return c.json(await cardDto(db, (await getUnitBySlug(db, unit.slug))!));
});

card.delete("/logo", async (c) => {
  const unit = c.get("card");
  const db = dbOf(c);
  if (unit.logoKey) c.executionCtx.waitUntil(c.env.LOGOS.delete(unit.logoKey));
  await setLogoKey(db, unit.id, null);
  return c.json(await cardDto(db, (await getUnitBySlug(db, unit.slug))!));
});

/** period=current (default): hanya sejak tempat saat ini; period=all: termasuk tempat sebelumnya. */
const sinceFor = async (c: Context<AppEnv>) => {
  const u = c.get("card");
  const floor = u.dataFrom ?? null; // data sebelum kartu diserahkan ke pemilik ini tidak boleh terlihat
  if (c.req.query("period") === "all") return floor;
  const cur = await currentPeriodStart(dbOf(c), u.id);
  return cur && floor ? Math.max(cur, floor) : cur ?? floor;
};

/** Masukan/permintaan yang dibuat sebelum kartu diserahkan dianggap tidak ada bagi merchant. */
const hiddenFromMerchant = (u: Unit, createdAt: number) => !!u.dataFrom && createdAt < u.dataFrom;

const feedbackFilter = (c: Context<AppEnv>) => ({
  status: pickStatus(c.req.query("status")),
  category: c.req.query("category") || undefined,
  kind: c.req.query("kind") || undefined,
  priority: c.req.query("priority") || undefined,
});

const pageOf = (c: Context<AppEnv>) => Math.max(1, Math.floor(Number(c.req.query("page"))) || 1);

card.get("/feedback", async (c) =>
  c.json(await listFeedbackPage(dbOf(c), { unitId: c.get("card").id, ...feedbackFilter(c), since: await sinceFor(c) }, pageOf(c))));

card.get("/feedback/:id", async (c) => {
  const f = await getFeedbackDetail(dbOf(c), c.req.param("id"), c.get("card").id);
  return f && !hiddenFromMerchant(c.get("card"), f.createdAt) ? c.json(f) : c.json({ error: "not_found" }, 404);
});

card.patch("/feedback/:id", async (c) => {
  const parsed = feedbackUpdateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const cur = await getFeedbackDetail(dbOf(c), c.req.param("id"), c.get("card").id);
  if (!cur || hiddenFromMerchant(c.get("card"), cur.createdAt)) return c.json({ error: "not_found" }, 404);
  const f = await updateFeedback(dbOf(c), c.req.param("id"), parsed.data, "merchant", c.get("card").id);
  return f ? c.json(f) : c.json({ error: "not_found" }, 404);
});

/** Rentang statistik merchant (dibatasi bila PLAN_LIMITS.rangeDays terisi). */
const cardRange = (c: Context<AppEnv>): AnalyticsRange =>
  PLAN_LIMITS[planOf(c.get("card"))].rangeDays ? "7d" : pickRange(c.req.query("range"));

const DAY = 86400;
/** Awal jendela statistik: sesuai rentang, tetapi tidak lebih awal dari tempat saat ini. */
const statsFrom = (range: AnalyticsRange, since: number | null) => {
  const base = range === "all" ? null : Math.floor(Date.now() / 1000) - (range === "7d" ? 7 : 30) * DAY;
  return since && (!base || since > base) ? since : base;
};

card.get("/stats", async (c) =>
  c.json(await feedbackStats(dbOf(c), { unitId: c.get("card").id, from: statsFrom(cardRange(c), await sinceFor(c)) })));

// Beranda: semua data dalam satu panggilan.
card.get("/home", async (c) => {
  const db = dbOf(c);
  const u = c.get("card");
  const since = await sinceFor(c);
  const [an, stats, recent] = await Promise.all([
    analytics(db, "7d", { unitId: u.id, since }),
    feedbackStats(db, { unitId: u.id, from: statsFrom("7d", since) }),
    listFeedback(db, { unitId: u.id, since, limit: 3, order: "recent" }),
  ]);
  return c.json({ analytics: an, stats, recent });
});

// Riwayat laporan harian dan rangkuman (khusus Plus). Laporan dibuat otomatis oleh cron harian, tidak ada pembuatan manual.
card.get("/reports", async (c) => {
  if (!isPlusActive(c.get("card"))) return c.json([]);
  return c.json(await listReports(dbOf(c), c.get("card").id, 30, c.get("card").dataFrom));
});

card.get("/analytics", async (c) =>
  c.json(await analytics(dbOf(c), cardRange(c), { unitId: c.get("card").id, since: await sinceFor(c) })));

// Permintaan fitur: merchant mengirim pesan ke admin/pengembang dan membaca balasannya.
card.get("/requests", async (c) => {
  const db = dbOf(c);
  const id = c.get("card").id;
  const u = c.get("card");
  const items = (await listRequests(db, "merchant", { unitId: id })).filter((r) => !hiddenFromMerchant(u, r.createdAt));
  return c.json({ items, unread: await unreadRequests(db, "merchant", id) });
});

card.get("/requests/unread", async (c) => c.json({ n: await unreadRequests(dbOf(c), "merchant", c.get("card").id) }));

card.post("/requests", async (c) => {
  const parsed = requestCreateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const unit = c.get("card");
  const r = await createRequest(dbOf(c), unit.id, parsed.data);
  if (!r.ok) return c.json({ errors: { form: r.error } }, 429);
  c.executionCtx.waitUntil(notifyAdminRequest(c.env, unit, parsed.data.title, parsed.data.body, true));
  return c.json(await getRequest(dbOf(c), r.id, "merchant", unit.id), 201);
});

card.get("/requests/:id", async (c) => {
  const peek = await getRequest(dbOf(c), c.req.param("id"), "merchant", c.get("card").id, false);
  if (!peek || hiddenFromMerchant(c.get("card"), peek.createdAt)) return c.json({ error: "not_found" }, 404);
  const r = await getRequest(dbOf(c), c.req.param("id"), "merchant", c.get("card").id);
  return r ? c.json(r) : c.json({ error: "not_found" }, 404);
});

card.post("/requests/:id/messages", async (c) => {
  const parsed = requestMessageSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const unit = c.get("card");
  const id = c.req.param("id");
  const peek = await getRequest(db, id, "merchant", unit.id, false);
  if (!peek || hiddenFromMerchant(unit, peek.createdAt)) return c.json({ error: "not_found" }, 404);
  const r = await addMessage(db, id, "merchant", parsed.data.body, unit.id);
  if (!r.ok) return r.error === "not_found" ? c.json({ error: "not_found" }, 404) : c.json({ errors: { form: r.error } }, 429);
  const d = await getRequest(db, id, "merchant", unit.id);
  c.executionCtx.waitUntil(notifyAdminRequest(c.env, unit, d?.title ?? "", parsed.data.body, false));
  return c.json(d);
});

api.route("/card", card);

// ===================== Admin =====================
const admin = new Hono<AppEnv>();
admin.use("*", requireAdmin);

admin.get("/summary", async (c) => c.json(await adminSummary(dbOf(c))));

admin.get("/cards", async (c) => {
  const status = c.req.query("status");
  return c.json(await listCardsAdmin(dbOf(c), {
    status: status === "active" || status === "unclaimed" ? status : undefined,
    q: c.req.query("q") || undefined,
    batchId: c.req.query("batch") || undefined,
    limit: Math.min(Number(c.req.query("limit")) || 100, 200),
    offset: Number(c.req.query("offset")) || 0,
  }));
});

// Batch: PIN asli hanya muncul di respons ini. Simpan/cetak segera (tidak bisa dilihat lagi).
admin.post("/batches", async (c) => {
  const parsed = batchSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  return c.json(await createBatch(dbOf(c), c.env, parsed.data.count), 201);
});

admin.get("/cards/:code", async (c) => {
  const db = dbOf(c);
  const unit = await getUnitBySlug(db, c.req.param("code"));
  if (!unit) return c.json({ error: "not_found" }, 404);
  const found = (await listCardsAdmin(db, { q: unit.slug, limit: 5 })).items.find((i) => i.code === unit.slug);
  const card = found && { ...found, ai: { used: await aiUsedThisMonth(db, unit.id), limit: found.ai.limit } };
  return c.json({ card, places: await listPlaceHistory(db, unit.id) });
});

admin.post("/cards/:code/paid", async (c) => {
  const parsed = paidSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const unit = await getUnitBySlug(db, c.req.param("code"));
  if (!unit) return c.json({ error: "not_found" }, 404);
  return c.json({ plusUntil: await markPaid(db, unit, parsed.data.months) });
});

admin.post("/cards/:code/pin", async (c) => {
  const db = dbOf(c);
  const unit = await getUnitBySlug(db, c.req.param("code"));
  if (!unit) return c.json({ error: "not_found" }, 404);
  return c.json({ pin: await regeneratePin(db, c.env, unit) });
});

admin.post("/cards/:code/reset", async (c) => {
  const db = dbOf(c);
  const unit = await getUnitBySlug(db, c.req.param("code"));
  if (!unit) return c.json({ error: "not_found" }, 404);
  await resetCard(db, unit);
  return c.json({ ok: true });
});

// Serahkan kartu ke toko lain: reset penuh + PIN baru (tampil sekali). Data lama tetap tersimpan, hanya disembunyikan dari pemilik baru.
admin.post("/cards/:code/handover", async (c) => {
  const body = (await c.req.json().catch(() => null)) as { keepPlus?: unknown } | null;
  const db = dbOf(c);
  const unit = await getUnitBySlug(db, c.req.param("code"));
  if (!unit) return c.json({ error: "not_found" }, 404);
  return c.json({ pin: await handoverCard(db, c.env, unit, body?.keepPlus === true) });
});

admin.patch("/cards/:code", async (c) => {
  const body = (await c.req.json().catch(() => null)) as { active?: unknown; alias?: unknown } | null;
  if (!body || (body.active === undefined && body.alias === undefined)) return c.json({ errors: { form: "Tidak ada perubahan" } }, 400);
  const db = dbOf(c);
  const unit = await getUnitBySlug(db, c.req.param("code"));
  if (!unit) return c.json({ error: "not_found" }, 404);
  if (body.active !== undefined) {
    if (typeof body.active !== "boolean") return c.json({ errors: { active: "Nilai tidak valid" } }, 400);
    await setActive(db, unit.id, body.active);
  }
  if (body.alias !== undefined) {
    if (typeof body.alias !== "string") return c.json({ errors: { alias: "Nilai tidak valid" } }, 400);
    const a = await normalizeAlias(db, body.alias, unit.id);
    if ("error" in a) return c.json({ errors: { alias: a.error } }, 409);
    try { await setAlias(db, unit.id, a.value); } catch { return c.json({ errors: { alias: "Nama login sudah dipakai" } }, 409); }
  }
  return c.json({ ok: true });
});

admin.get("/feedback", async (c) => {
  const db = dbOf(c);
  const code = c.req.query("code");
  const unit = code ? await getUnitBySlug(db, code) : null;
  if (code && !unit) return c.json({ items: [], total: 0, page: 1, pageSize: FEEDBACK_PAGE_SIZE, counts: { baru: 0, diproses: 0, selesai: 0 } });
  return c.json(await listFeedbackPage(db, { unitId: unit?.id, ...feedbackFilter(c) }, pageOf(c)));
});

admin.get("/feedback/:id", async (c) => {
  const f = await getFeedbackDetail(dbOf(c), c.req.param("id"));
  return f ? c.json(f) : c.json({ error: "not_found" }, 404);
});

admin.patch("/feedback/:id", async (c) => {
  const parsed = feedbackUpdateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const f = await updateFeedback(dbOf(c), c.req.param("id"), parsed.data, "admin");
  return f ? c.json(f) : c.json({ error: "not_found" }, 404);
});

admin.get("/stats", async (c) => {
  const db = dbOf(c);
  const code = c.req.query("code");
  const unit = code ? await getUnitBySlug(db, code) : null;
  if (code && !unit) return c.json({ error: "not_found" }, 404);
  return c.json(await feedbackStats(db, { unitId: unit?.id, from: statsFrom(pickRange(c.req.query("range")), null) }));
});

admin.get("/home", async (c) => {
  const db = dbOf(c);
  const [summary, an, stats, recent] = await Promise.all([
    adminSummary(db),
    analytics(db, "7d"),
    feedbackStats(db, { from: statsFrom("7d", null) }),
    listFeedback(db, { limit: 3, order: "recent" }),
  ]);
  return c.json({ summary, analytics: an, stats, recent });
});

// Telegram: status dan pendaftaran webhook (token tidak pernah keluar dari server).
admin.get("/telegram", async (c) => {
  if (!telegramReady(c.env)) return c.json({ configured: false, aiBound: !!c.env.AI });
  return c.json({ configured: true, aiBound: !!c.env.AI, bot: c.env.TELEGRAM_BOT_USERNAME, webhook: await telegramWebhookInfo(c.env) });
});

admin.post("/telegram/setup", async (c) => {
  if (!telegramReady(c.env)) return c.json({ errors: { form: "Rahasia Telegram belum diatur" } }, 409);
  const r = await setTelegramWebhook(c.env, new URL(c.req.url).origin);
  return r.ok ? c.json({ ok: true }) : c.json({ errors: { form: r.description ?? "Gagal mendaftarkan webhook" } }, 502);
});

// Pemakaian AI bulan ini (total, per jenis, kartu terbanyak). ?month=YYYY-MM untuk bulan lain.
admin.get("/ai-usage", async (c) => {
  const m = c.req.query("month");
  return c.json(await adminAiUsage(dbOf(c), m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : undefined));
});

admin.get("/analytics", async (c) => {
  const db = dbOf(c);
  const code = c.req.query("code");
  const unit = code ? await getUnitBySlug(db, code) : null;
  if (code && !unit) return c.json({ error: "not_found" }, 404);
  return c.json(await analytics(db, pickRange(c.req.query("range")), { unitId: unit?.id }));
});

// Permintaan fitur dari semua merchant.
admin.get("/requests", async (c) => {
  const st = c.req.query("status");
  const status = (REQUEST_STATUSES as readonly string[]).includes(st ?? "") ? (st as (typeof REQUEST_STATUSES)[number]) : undefined;
  const db = dbOf(c);
  return c.json({ items: await listRequests(db, "admin", { status }), unread: await unreadRequests(db, "admin") });
});

admin.get("/requests/unread", async (c) => c.json({ n: await unreadRequests(dbOf(c), "admin") }));

admin.get("/requests/:id", async (c) => {
  const r = await getRequest(dbOf(c), c.req.param("id"), "admin");
  return r ? c.json(r) : c.json({ error: "not_found" }, 404);
});

admin.post("/requests/:id/messages", async (c) => {
  const parsed = requestMessageSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const id = c.req.param("id");
  const r = await addMessage(db, id, "admin", parsed.data.body);
  if (!r.ok) return c.json({ error: "not_found" }, 404);
  const [d, unit] = await Promise.all([getRequest(db, id, "admin"), requestUnit(db, id)]);
  if (unit && d) c.executionCtx.waitUntil(notifyMerchantRequest(c.env, db, unit, id, d.title, { reply: parsed.data.body }).then(() => undefined));
  return c.json(d);
});

admin.patch("/requests/:id", async (c) => {
  const parsed = requestStatusSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const id = c.req.param("id");
  const r = await setRequestStatus(db, id, parsed.data.status);
  if (!r) return c.json({ error: "not_found" }, 404);
  const unit = await requestUnit(db, id);
  if (r.changed && unit) c.executionCtx.waitUntil(notifyMerchantRequest(c.env, db, unit, id, r.title, { status: parsed.data.status }).then(() => undefined));
  return c.json(await getRequest(db, id, "admin"));
});

api.route("/admin", admin);

