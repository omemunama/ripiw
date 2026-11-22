import { Hono, type Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { Google, decodeIdToken, generateCodeVerifier, generateState } from "arctic";
import { createDb } from "@ripiw/db";
import {
  ANALYTICS_RANGES, FEEDBACK_STATUSES, feedbackStatusSchema,
  MAX_FREE_UNITS, MAX_LOGO_BYTES, detectImageType, normalizeWa, resolveGoogleReviewUrl,
  unitCreateSchema, unitUpdateSchema, type UnitDto,
} from "@ripiw/shared";
import type { AppEnv } from "./env";
import {
  createSession, destroySession, getSessionUser, requireUser, upsertDevUser, upsertGoogleUser,
} from "./auth";
import { analyticsForUser, listFeedbackForUser, updateFeedbackStatusForUser } from "./data/inbox";
import {
  countFreeUnitsForUser, createUnitForUser, getUnitForUser, listUnitsForUser, slugExists,
  updateUnitForUser, type PublicUnit,
} from "./data/units";

export const api = new Hono<AppEnv>();

/** Halaman utama dasbor setelah login: root di APP_HOST, selain itu APP_BASE_PATH. */
const appHome = (c: Context<AppEnv>) =>
  new URL(c.req.url).hostname === c.env.APP_HOST ? "/" : (c.env.APP_BASE_PATH ?? "/");

const dbOf = (c: { env: AppEnv["Bindings"] }) => createDb(c.env.DB);

const toDto = (u: PublicUnit): UnitDto => ({
  id: u.id, slug: u.slug, name: u.name, hasLogo: !!u.logoKey, logoVersion: u.updatedAt,
  googleReviewUrl: u.googleReviewUrl, waNumber: u.waNumber, plan: u.plan, proUntil: u.proUntil,
  active: u.active, createdAt: u.createdAt,
});

// Perlindungan CSRF: semua request yang mengubah data wajib membawa header kustom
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

// ---------- Auth ----------
const OAUTH_COOKIE_OPTS = (secure: boolean) =>
  ({ httpOnly: true, secure, sameSite: "Lax", path: "/", maxAge: 600 }) as const;

function googleClient(env: AppEnv["Bindings"]) {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_REDIRECT_URI) return null;
  return new Google(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, env.GOOGLE_REDIRECT_URI);
}

api.get("/auth/google", (c) => {
  const google = googleClient(c.env);
  if (!google) return c.json({ error: "Google OAuth belum dikonfigurasi" }, 503);
  const state = generateState();
  const verifier = generateCodeVerifier();
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, "oauth_state", state, OAUTH_COOKIE_OPTS(secure));
  setCookie(c, "oauth_verifier", verifier, OAUTH_COOKIE_OPTS(secure));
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
    const claims = decodeIdToken(tokens.idToken()) as {
      sub: string; email?: string; email_verified?: boolean; name?: string;
    };
    if (!claims.email || claims.email_verified === false) return c.redirect(`${appHome(c)}?error=email`);
    const db = dbOf(c);
    const user = await upsertGoogleUser(db, { sub: claims.sub, email: claims.email, name: claims.name });
    await createSession(c, db, user.id);
    return c.redirect(appHome(c));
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
  return c.redirect(appHome(c));
});

api.post("/auth/logout", async (c) => {
  await destroySession(c, dbOf(c));
  return c.json({ ok: true });
});

api.get("/me", async (c) => {
  const user = await getSessionUser(c, dbOf(c));
  return user ? c.json(user) : c.json({ error: "unauthorized" }, 401);
});

// ---------- Unit (semua query difilter userId) ----------
const units = new Hono<AppEnv>();
units.use("*", requireUser(dbOf));

units.get("/", async (c) => {
  const rows = await listUnitsForUser(dbOf(c), c.get("user").id);
  return c.json(rows.map(toDto));
});

/** Ubah input mentah form menjadi nilai tersimpan, atau kembalikan pesan galat per kolom. */
function normalizeFields(v: { googleReview: string; waNumber: string }) {
  const errors: Record<string, string> = {};
  let googleReviewUrl: string | null = null;
  let waNumber: string | null = null;
  if (v.googleReview) {
    googleReviewUrl = resolveGoogleReviewUrl(v.googleReview);
    if (!googleReviewUrl) errors.googleReview = "Masukkan tautan pendek g.page/r/…/review atau Place ID";
  }
  if (v.waNumber) {
    waNumber = normalizeWa(v.waNumber);
    if (!waNumber) errors.waNumber = "Nomor WhatsApp tidak valid (contoh: 0812…)";
  }
  return { errors, googleReviewUrl, waNumber };
}

const zodErrors = (issues: { path: PropertyKey[]; message: string }[]) => {
  const e: Record<string, string> = {};
  for (const i of issues) e[String(i.path[0] ?? "form")] ??= i.message;
  return e;
};

units.post("/", async (c) => {
  const db = dbOf(c);
  const userId = c.get("user").id;
  const parsed = unitCreateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const f = normalizeFields(parsed.data);
  if (Object.keys(f.errors).length) return c.json({ errors: f.errors }, 400);

  if ((await countFreeUnitsForUser(db, userId)) >= MAX_FREE_UNITS) {
    return c.json({ errors: { form: "Paket Free hanya mencakup 1 unit. Tingkatkan ke Pro untuk menambah unit." } }, 402);
  }
  if (await slugExists(db, parsed.data.slug)) return c.json({ errors: { slug: "Slug sudah dipakai" } }, 409);
  try {
    const u = await createUnitForUser(db, userId, {
      slug: parsed.data.slug, name: parsed.data.name, googleReviewUrl: f.googleReviewUrl, waNumber: f.waNumber,
    });
    return c.json(toDto(u), 201);
  } catch {
    return c.json({ errors: { slug: "Slug sudah dipakai" } }, 409); // balapan dengan unique constraint
  }
});

units.patch("/:id", async (c) => {
  const db = dbOf(c);
  const userId = c.get("user").id;
  const parsed = unitUpdateSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const f = normalizeFields(parsed.data);
  if (Object.keys(f.errors).length) return c.json({ errors: f.errors }, 400);
  const u = await updateUnitForUser(db, userId, c.req.param("id"), {
    name: parsed.data.name, googleReviewUrl: f.googleReviewUrl, waNumber: f.waNumber,
    ...(parsed.data.active === undefined ? {} : { active: parsed.data.active }),
  });
  return u ? c.json(toDto(u)) : c.json({ error: "not_found" }, 404);
});

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;

units.put("/:id/logo", async (c) => {
  const db = dbOf(c);
  const userId = c.get("user").id;
  const unit = await getUnitForUser(db, userId, c.req.param("id"));
  if (!unit) return c.json({ error: "not_found" }, 404);

  const bytes = new Uint8Array(await c.req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) {
    return c.json({ errors: { logo: "Ukuran logo harus di bawah 512 KB setelah diproses" } }, 413);
  }
  const type = detectImageType(bytes);
  if (!type) return c.json({ errors: { logo: "Format harus PNG, JPG, atau WebP" } }, 415);

  const key = `logos/${unit.id}/${crypto.randomUUID()}.${EXT[type]}`;
  await c.env.LOGOS.put(key, bytes, { httpMetadata: { contentType: type } });
  const updated = await updateUnitForUser(db, userId, unit.id, { logoKey: key });
  if (unit.logoKey) c.executionCtx.waitUntil(c.env.LOGOS.delete(unit.logoKey));
  return c.json(toDto(updated!));
});

units.delete("/:id/logo", async (c) => {
  const db = dbOf(c);
  const userId = c.get("user").id;
  const unit = await getUnitForUser(db, userId, c.req.param("id"));
  if (!unit) return c.json({ error: "not_found" }, 404);
  if (unit.logoKey) c.executionCtx.waitUntil(c.env.LOGOS.delete(unit.logoKey));
  const updated = await updateUnitForUser(db, userId, unit.id, { logoKey: null });
  return c.json(toDto(updated!));
});

api.route("/units", units);

// ---------- Masukan & analitik ----------
const inbox = new Hono<AppEnv>(); // GET/PATCH /api/feedback...
const stats = new Hono<AppEnv>(); // GET /api/analytics
inbox.use("*", requireUser(dbOf));
stats.use("*", requireUser(dbOf));

/** unitId opsional; bila ada, harus milik user (kalau tidak, hasil kosong karena filter userId). */
inbox.get("/", async (c) => {
  const status = c.req.query("status");
  const rows = await listFeedbackForUser(dbOf(c), c.get("user").id, {
    unitId: c.req.query("unitId") || undefined,
    status: (FEEDBACK_STATUSES as readonly string[]).includes(status ?? "") ? (status as (typeof FEEDBACK_STATUSES)[number]) : undefined,
  });
  return c.json(rows);
});

inbox.patch("/:id", async (c) => {
  const parsed = feedbackStatusSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ errors: zodErrors(parsed.error.issues) }, 400);
  const ok = await updateFeedbackStatusForUser(dbOf(c), c.get("user").id, c.req.param("id"), parsed.data.status);
  return ok ? c.json({ ok: true }) : c.json({ error: "not_found" }, 404);
});

stats.get("/", async (c) => {
  const r = c.req.query("range") ?? "7d";
  const range = (ANALYTICS_RANGES as readonly string[]).includes(r) ? (r as (typeof ANALYTICS_RANGES)[number]) : "7d";
  return c.json(await analyticsForUser(dbOf(c), c.get("user").id, range, c.req.query("unitId") || undefined));
});

api.route("/feedback", inbox);
api.route("/analytics", stats);
