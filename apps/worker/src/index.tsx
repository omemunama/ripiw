import { Hono, type Context } from "hono";
import { setCookie } from "hono/cookie";
import { createDb } from "@ripiw/db";
import { activationSchema, feedbackInputSchema, isPlusActive, normalizeWa, parseSource, slugSchema } from "@ripiw/shared";
import type { AppEnv, Bindings, Unit } from "./env";
import { api } from "./api";
import { CARD_COOKIE, CARD_SESSION_SEC, cardSessionVersion, hashIp, signCardSession } from "./crypto";
import { pinContext } from "./pin";
import { withSecurityHeaders } from "./security";
import { resolvePlace } from "./maps";
import {
  applyPlace, countRecentFeedbackByIp, getUnitBySlug, insertFeedback, recordEvent, verifyPin,
} from "./data/units";
import { Landing, NotFoundPage } from "./pages/landing";
import { FeedbackDone, FeedbackForm } from "./pages/feedback";
import { processNewFeedback } from "./flow";
import { runScheduled } from "./cron";
import { ActivatePage, ActivatedPage } from "./pages/activate";

const app = new Hono<AppEnv>();

// Dasbor (PWA): di host APP_HOST disajikan di root; di host lain (mis. workers.dev sebelum punya
// domain) disajikan di jalur /app/. API tetap lewat Worker.
app.use("*", async (c, next) => {
  const url = new URL(c.req.url);
  const path = url.pathname;
  if (path.startsWith("/api/")) return next();
  if (url.hostname === c.env.APP_HOST) return c.env.ASSETS.fetch(c.req.raw);
  if (path === "/app") return c.redirect("/app/", 301);
  if (path.startsWith("/app/")) {
    url.pathname = path.slice("/app".length) || "/";
    return c.env.ASSETS.fetch(new Request(url, c.req.raw));
  }
  await next();
});

app.route("/api", api);

// Logo ripiw.id untuk halaman pelanggan: berkas statis dari aset dasbor, di-cache lama.
app.get("/brand/:file", async (c) => {
  const file = c.req.param("file");
  if (!/^[a-z-]+\.png$/.test(file)) return notFound(c);
  const url = new URL(c.req.url);
  url.pathname = `/brand/${file}`;
  const res = await c.env.ASSETS.fetch(new Request(url, { method: "GET" }));
  if (!res.ok) return notFound(c);
  return new Response(res.body, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } });
});

/** Tautan kebijakan privasi hanya dipakai bila berupa https. */
const privacyUrl = (env: Bindings) => (env.PRIVACY_URL && /^https:\/\//.test(env.PRIVACY_URL) ? env.PRIVACY_URL : undefined);

const notFound = (c: Context<AppEnv>) => c.html(<NotFoundPage />, 404);

// Validasi kode/slug sekali untuk semua rute /:slug dan /:slug/*
const checkSlug = async (c: Context<AppEnv>, next: () => Promise<void>) => {
  if (!slugSchema.safeParse(c.req.param("slug")).success) return c.notFound();
  await next();
};
app.use("/:slug", checkSlug);
app.use("/:slug/*", checkSlug);

/** Kartu yang sudah aktif dan tidak dinonaktifkan admin; selain itu null. */
async function liveUnit(c: Context<AppEnv>): Promise<Unit | null> {
  const u = await getUnitBySlug(createDb(c.env.DB), c.req.param("slug")!);
  return u && u.status === "active" && u.active ? u : null;
}

const dashboardUrl = (c: Context<AppEnv>) => c.env.DASHBOARD_URL ?? c.env.APP_BASE_PATH ?? "/app/";

app.get("/:slug", async (c) => {
  const db = createDb(c.env.DB);
  const unit = await getUnitBySlug(db, c.req.param("slug"));
  if (!unit || !unit.active) return notFound(c);
  if (unit.status === "unclaimed") return c.html(<ActivatePage unit={unit} />);
  const src = parseSource(c.req.query("src"));
  c.executionCtx.waitUntil(recordEvent(db, unit.id, "visit", src));
  return c.html(<Landing unit={unit} src={src} />);
});

// Aktivasi pertama: tempel tautan Maps + PIN. Place ID diambil otomatis dari tautan.
app.post("/:slug/activate", async (c) => {
  const db = createDb(c.env.DB);
  const unit = await getUnitBySlug(db, c.req.param("slug"));
  if (!unit || !unit.active) return notFound(c);
  if (unit.status === "active") return c.redirect(`/${unit.slug}`, 303);

  const form = await c.req.parseBody();
  const raw = {
    mapsUrl: String(form.mapsUrl ?? ""), pin: String(form.pin ?? ""),
    merchantName: String(form.merchantName ?? ""), waNumber: String(form.waNumber ?? ""),
  };
  const values = { mapsUrl: raw.mapsUrl, merchantName: raw.merchantName, waNumber: raw.waNumber };
  const page = (errors: Record<string, string>, status: 400 | 401 | 429 = 400) =>
    c.html(<ActivatePage unit={unit} errors={errors} values={values} />, status);

  const parsed = activationSchema.safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return page(errors);
  }
  let wa: string | null = null;
  if (parsed.data.waNumber) {
    wa = normalizeWa(parsed.data.waNumber);
    if (!wa) return page({ waNumber: "Nomor WhatsApp tidak valid (contoh: 0812…)" });
  }

  const check = await verifyPin(db, c.env, unit, parsed.data.pin, await pinContext(c));
  if (check.result === "locked") return page({ form: "Terlalu banyak percobaan. Coba lagi beberapa menit lagi." }, 429);
  if (check.result === "nopin") return page({ form: "Kartu ini belum punya PIN. Hubungi ripiw.id." }, 401);
  if (check.result === "bad") return page({ pin: `PIN salah. Sisa percobaan: ${check.remaining}.` }, 401);

  const place = await resolvePlace(parsed.data.mapsUrl);
  if (!place.ok) return page({ mapsUrl: place.error });

  await applyPlace(db, unit, place, { merchantName: parsed.data.merchantName || null, waNumber: wa });
  const fresh = (await getUnitBySlug(db, unit.slug))!;

  // Langsung masuk ke dasbor kartu ini (cookie bertanda tangan, berlaku untuk /api).
  setCookie(c, CARD_COOKIE, await signCardSession(c.env, unit.slug, cardSessionVersion(fresh)), {
    httpOnly: true, secure: new URL(c.req.url).protocol === "https:", sameSite: "Lax", path: "/api", maxAge: CARD_SESSION_SEC,
  });
  return c.html(<ActivatedPage unit={fresh} dashboardUrl={dashboardUrl(c)} />);
});

// Klik "Beri Ulasan": catat non-blocking, lalu redirect langsung ke Google.
app.get("/:slug/go", async (c) => {
  const unit = await liveUnit(c);
  if (!unit) return notFound(c);
  if (!unit.googleReviewUrl) return c.redirect(`/${unit.slug}`, 302);
  c.executionCtx.waitUntil(recordEvent(createDb(c.env.DB), unit.id, "click_google_review", parseSource(c.req.query("src"))));
  return c.redirect(unit.googleReviewUrl, 302);
});

app.get("/:slug/logo", async (c) => {
  const unit = await liveUnit(c);
  if (!unit?.logoKey) return c.notFound();
  const obj = await c.env.LOGOS.get(unit.logoKey);
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? "image/webp",
      "cache-control": "public, max-age=3600",
    },
  });
});

app.get("/:slug/feedback", async (c) => {
  const unit = await liveUnit(c);
  if (!unit) return notFound(c);
  return c.html(<FeedbackForm unit={unit} src={parseSource(c.req.query("src"))} privacyUrl={privacyUrl(c.env)} />);
});

app.post("/:slug/feedback", async (c) => {
  const db = createDb(c.env.DB);
  const unit = await liveUnit(c);
  if (!unit) return notFound(c);
  const src = parseSource(c.req.query("src"));

  const form = await c.req.parseBody();
  const raw = {
    category: form.category ? String(form.category) : undefined,
    message: String(form.message ?? ""),
    customerName: form.customerName ? String(form.customerName) : undefined,
    customerWa: form.customerWa ? String(form.customerWa) : undefined,
    contactConsent: form.contactConsent === "on",
  };
  const parsed = feedbackInputSchema.safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return c.html(<FeedbackForm unit={unit} src={src} errors={errors} values={{ ...raw, contactConsent: raw.contactConsent }} privacyUrl={privacyUrl(c.env)} />, 400);
  }

  // Rate limit: maks 5 kiriman per IP per 10 menit
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  const ipHash = await hashIp(ip, c.env.IP_SALT ?? "dev-salt");
  if ((await countRecentFeedbackByIp(db, ipHash, 600)) >= 5) {
    return c.html(
      <FeedbackForm unit={unit} src={src} values={raw} errors={{ form: "Terlalu banyak kiriman. Coba lagi beberapa menit lagi." }} privacyUrl={privacyUrl(c.env)} />,
      429,
    );
  }

  const feedbackId = await insertFeedback(db, { unitId: unit.id, ...parsed.data, ipHash, src, reportId: isPlusActive(unit) ? null : 0 });
  c.executionCtx.waitUntil(recordEvent(db, unit.id, "feedback_open", src));
  // Analisis AI + notifikasi Telegram berjalan di latar; pelanggan tidak menunggu.
  c.executionCtx.waitUntil(processNewFeedback(c.env, db, unit, feedbackId, { message: parsed.data.message, category: parsed.data.category ?? null }));

  const summary = `Masukan untuk ${unit.name ?? "toko"}: ${parsed.data.message}`.slice(0, 500);
  const waUrl = unit.waNumber ? `https://wa.me/${unit.waNumber}?text=${encodeURIComponent(summary)}` : null;
  return c.html(<FeedbackDone unit={unit} waUrl={waUrl} />, 201);
});

export default {
  fetch: async (req: Request, env: Bindings, ctx: ExecutionContext) =>
    withSecurityHeaders(await app.fetch(req, env, ctx), new URL(req.url).protocol === "https:"),
  scheduled: (event: ScheduledController, env: Bindings, ctx: ExecutionContext) => {
    ctx.waitUntil(runScheduled(event.cron, env));
  },
};
