import { Hono, type Context, type MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { Google, decodeIdToken, generateCodeVerifier, generateState } from "arctic";
import { createDb } from "@ripiw/db";
import {
  ANALYTICS_RANGES, FEEDBACK_STATUSES, MAX_LOGO_BYTES, batchSchema, cardSettingsSchema,
  aliasSchema, changePlaceSchema, detectImageType, feedbackStatusSchema, loginSchema, normalizeWa, paidSchema,
  type AnalyticsRange, type FeedbackStatus,
} from "@ripiw/shared";
import type { AppEnv, Bindings } from "./env";
import { createSession, destroySession, getSessionUser, upsertDevUser, upsertGoogleUser } from "./auth";
import { CARD_COOKIE, CARD_SESSION_SEC, signCardSession, verifyCardSession } from "./crypto";
import { resolvePlace } from "./maps";
import { analytics, listFeedback, updateFeedbackStatus } from "./data/inbox";
import {
  adminSummary, aliasTaken, applyPlace, createBatch, currentPeriodStart, getUnitByLogin, getUnitBySlug, listCardsAdmin, listPlaceHistory,
  markPaid, regeneratePin, resetCard, setActive, setAlias, setLogoKey, toCardDto, updateSettings, verifyPin,
} from "./data/units";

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
  if (m !== "GET" && m !== "HEAD" && !path.startsWith("/api/auth/google") && c.req.header("x-ripiw") !== "1") {
    return c.json({ error: "csrf" }, 403);
  }
  await next();
});

api.get("/health", (c) => c.json({ ok: true }));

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
  const check = await verifyPin(db, c.env, unit, parsed.data.pin);
  if (check.result === "locked") return c.json({ errors: { form: lockMsg(check.lockedUntil!) } }, 429);
  if (check.result === "nopin") return c.json({ errors: { form: "Kartu ini belum punya PIN. Hubungi admin." } }, 403);
  if (check.result === "bad") return c.json({ errors: { form: `Kode/nama login atau PIN salah. Sisa percobaan: ${check.remaining}.` } }, 401);
  if (unit.status !== "active") return c.json({ errors: { form: "Kartu belum diaktivasi. Scan kartu untuk mengaktifkannya." } }, 409);
  setCookie(c, CARD_COOKIE, await signCardSession(c.env, unit.slug), {
    httpOnly: true, secure: isSecure(c), sameSite: "Lax", path: "/api", maxAge: CARD_SESSION_SEC,
  });
  return c.json(toCardDto(unit));
});

card.post("/logout", (c) => {
  deleteCookie(c, CARD_COOKIE, { path: "/api" });
  return c.json({ ok: true });
});

const requireCard: MiddlewareHandler<AppEnv> = async (c, next) => {
  const code = await verifyCardSession(c.env, getCookie(c, CARD_COOKIE));
  if (!code) return c.json({ error: "unauthorized" }, 401);
  const unit = await getUnitBySlug(dbOf(c), code);
  if (!unit || unit.status !== "active") return c.json({ error: "unauthorized" }, 401);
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
  return c.json({ ...toCardDto(u), places: (await listPlaceHistory(dbOf(c), u.id)).map((p) => ({
    placeName: p.placeName, startedAt: p.startedAt, endedAt: p.endedAt,
  })) });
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
  return c.json(toCardDto((await getUnitBySlug(db, unit.slug))!));
});

// Ganti tempat: wajib PIN lagi. Riwayat tempat lama tersimpan.
card.post("/place", async (c) => {
  const parsed = changePlaceSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const unit = c.get("card");
  const check = await verifyPin(db, c.env, unit, parsed.data.pin);
  if (check.result === "locked") return c.json({ errors: { form: lockMsg(check.lockedUntil!) } }, 429);
  if (check.result !== "ok") return c.json({ errors: { pin: check.result === "bad" ? `PIN salah. Sisa percobaan: ${check.remaining}.` : "PIN belum tersedia" } }, 401);
  const place = await resolvePlace(parsed.data.mapsUrl);
  if (!place.ok) return c.json({ errors: { mapsUrl: place.error } }, 400);
  await applyPlace(db, unit, place);
  return c.json(toCardDto((await getUnitBySlug(db, unit.slug))!));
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
  return c.json(toCardDto((await getUnitBySlug(db, unit.slug))!));
});

card.delete("/logo", async (c) => {
  const unit = c.get("card");
  const db = dbOf(c);
  if (unit.logoKey) c.executionCtx.waitUntil(c.env.LOGOS.delete(unit.logoKey));
  await setLogoKey(db, unit.id, null);
  return c.json(toCardDto((await getUnitBySlug(db, unit.slug))!));
});

/** period=current (default): hanya sejak tempat saat ini; period=all: termasuk tempat sebelumnya. */
const sinceFor = async (c: Context<AppEnv>) =>
  c.req.query("period") === "all" ? null : await currentPeriodStart(dbOf(c), c.get("card").id);

card.get("/feedback", async (c) =>
  c.json(await listFeedback(dbOf(c), { unitId: c.get("card").id, status: pickStatus(c.req.query("status")), since: await sinceFor(c) })));

card.patch("/feedback/:id", async (c) => {
  const parsed = feedbackStatusSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const ok = await updateFeedbackStatus(dbOf(c), c.req.param("id"), parsed.data.status, c.get("card").id);
  return ok ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
});

card.get("/analytics", async (c) =>
  c.json(await analytics(dbOf(c), pickRange(c.req.query("range")), { unitId: c.get("card").id, since: await sinceFor(c) })));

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
  return c.json({ card: found, places: await listPlaceHistory(db, unit.id) });
});

admin.post("/cards/:code/paid", async (c) => {
  const parsed = paidSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const db = dbOf(c);
  const unit = await getUnitBySlug(db, c.req.param("code"));
  if (!unit) return c.json({ error: "not_found" }, 404);
  return c.json({ proUntil: await markPaid(db, unit, parsed.data.months) });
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
  if (code && !unit) return c.json([]);
  return c.json(await listFeedback(db, { unitId: unit?.id, status: pickStatus(c.req.query("status")), limit: 200 }));
});

admin.patch("/feedback/:id", async (c) => {
  const parsed = feedbackStatusSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const ok = await updateFeedbackStatus(dbOf(c), c.req.param("id"), parsed.data.status);
  return ok ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
});

admin.get("/analytics", async (c) => {
  const db = dbOf(c);
  const code = c.req.query("code");
  const unit = code ? await getUnitBySlug(db, code) : null;
  if (code && !unit) return c.json({ error: "not_found" }, 404);
  return c.json(await analytics(db, pickRange(c.req.query("range")), { unitId: unit?.id }));
});

api.route("/admin", admin);

