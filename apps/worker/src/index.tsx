import { Hono, type Context } from "hono";
import { createDb } from "@ripiw/db";
import { feedbackInputSchema, parseSource, slugSchema } from "@ripiw/shared";
import type { AppEnv } from "./env";
import {
  countRecentFeedbackByIp, getActiveUnitBySlug, insertFeedback, recordEvent,
} from "./data/units";
import { api } from "./api";
import { Landing, NotFoundPage } from "./pages/landing";
import { FeedbackDone, FeedbackForm } from "./pages/feedback";

const app = new Hono<AppEnv>();

// Dasbor merchant (PWA): di host APP_HOST disajikan di root; di host lain (mis. workers.dev
// sebelum punya domain) disajikan di jalur /app/. API tetap lewat Worker.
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

const notFound = (c: Context<AppEnv>) => c.html(<NotFoundPage />, 404);

// Validasi slug sekali untuk semua rute /:slug/*
app.use("/:slug/*", async (c, next) => {
  if (!slugSchema.safeParse(c.req.param("slug")).success) return c.notFound();
  await next();
});
app.use("/:slug", async (c, next) => {
  if (!slugSchema.safeParse(c.req.param("slug")).success) return c.notFound();
  await next();
});

app.get("/:slug", async (c) => {
  const db = createDb(c.env.DB);
  const unit = await getActiveUnitBySlug(db, c.req.param("slug"));
  if (!unit) return notFound(c);
  const src = parseSource(c.req.query("src"));
  c.executionCtx.waitUntil(recordEvent(db, unit.id, "visit", src));
  return c.html(<Landing unit={unit} src={src} />);
});

// Klik "Beri Ulasan": catat non-blocking, lalu redirect langsung ke Google.
app.get("/:slug/go", async (c) => {
  const db = createDb(c.env.DB);
  const unit = await getActiveUnitBySlug(db, c.req.param("slug"));
  if (!unit) return notFound(c);
  if (!unit.googleReviewUrl) return c.redirect(`/${unit.slug}`, 302);
  c.executionCtx.waitUntil(recordEvent(db, unit.id, "click_google_review", parseSource(c.req.query("src"))));
  return c.redirect(unit.googleReviewUrl, 302);
});

app.get("/:slug/logo", async (c) => {
  const db = createDb(c.env.DB);
  const unit = await getActiveUnitBySlug(db, c.req.param("slug"));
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
  const unit = await getActiveUnitBySlug(createDb(c.env.DB), c.req.param("slug"));
  if (!unit) return notFound(c);
  return c.html(<FeedbackForm unit={unit} src={parseSource(c.req.query("src"))} />);
});

async function hashIp(ip: string, salt: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${salt}:${ip}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

app.post("/:slug/feedback", async (c) => {
  const db = createDb(c.env.DB);
  const unit = await getActiveUnitBySlug(db, c.req.param("slug"));
  if (!unit) return notFound(c);
  const src = parseSource(c.req.query("src"));

  const form = await c.req.parseBody();
  const raw = {
    category: form.category ? String(form.category) : undefined,
    message: String(form.message ?? ""),
    customerName: form.customerName ? String(form.customerName) : undefined,
    customerWa: form.customerWa ? String(form.customerWa) : undefined,
  };
  const parsed = feedbackInputSchema.safeParse(raw);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const i of parsed.error.issues) errors[String(i.path[0] ?? "form")] ??= i.message;
    return c.html(<FeedbackForm unit={unit} src={src} errors={errors} values={raw} />, 400);
  }

  // Rate limit: maks 5 kiriman per IP per 10 menit
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  const ipHash = await hashIp(ip, c.env.IP_SALT ?? "dev-salt");
  if ((await countRecentFeedbackByIp(db, ipHash, 600)) >= 5) {
    return c.html(
      <FeedbackForm unit={unit} src={src} values={raw} errors={{ form: "Terlalu banyak kiriman. Coba lagi beberapa menit lagi." }} />,
      429,
    );
  }

  await insertFeedback(db, { unitId: unit.id, ...parsed.data, ipHash });
  c.executionCtx.waitUntil(recordEvent(db, unit.id, "feedback_open", src));

  const summary = `Masukan untuk ${unit.name}: ${parsed.data.message}`.slice(0, 500);
  const waUrl = unit.waNumber ? `https://wa.me/${unit.waNumber}?text=${encodeURIComponent(summary)}` : null;
  return c.html(<FeedbackDone unit={unit} waUrl={waUrl} />, 201);
});

export default app;
