import { and, eq, gt } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { schema, type Db } from "@ripiw/db";
import type { AppEnv, SessionUser } from "./env";

const { users, sessions } = schema;

export const SESSION_COOKIE = "ripiw_session";
const SESSION_TTL_SEC = 30 * 24 * 3600;

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

function randomToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return hex(b.buffer);
}

const isSecure = (c: Context<AppEnv>) => new URL(c.req.url).protocol === "https:";

/** Buat sesi: token acak ke cookie, hanya hash-nya yang disimpan di D1. */
export async function createSession(c: Context<AppEnv>, db: Db, userId: string) {
  const token = randomToken();
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  await db.insert(sessions).values({ id: await sha256(token), userId, expiresAt });
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true, secure: isSecure(c), sameSite: "Lax", path: "/", maxAge: SESSION_TTL_SEC,
  });
}

export async function destroySession(c: Context<AppEnv>, db: Db) {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await db.delete(sessions).where(eq(sessions.id, await sha256(token)));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

export async function getSessionUser(c: Context<AppEnv>, db: Db): Promise<SessionUser | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const now = Math.floor(Date.now() / 1000);
  const row = await db
    .select({ id: users.id, email: users.email, name: users.name })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, await sha256(token)), gt(sessions.expiresAt, now)))
    .get();
  return row ?? null;
}

export const requireUser =
  (getDb: (c: Context<AppEnv>) => Db): MiddlewareHandler<AppEnv> =>
  async (c, next) => {
    const user = await getSessionUser(c, getDb(c));
    if (!user) return c.json({ error: "unauthorized" }, 401);
    c.set("user", user);
    await next();
  };

/** Cari atau buat user dari identitas Google; tautkan ke email yang sudah ada bila perlu. */
export async function upsertGoogleUser(db: Db, g: { sub: string; email: string; name?: string }) {
  const byGoogle = await db.select().from(users).where(eq(users.googleId, g.sub)).get();
  if (byGoogle) return byGoogle;
  const byEmail = await db.select().from(users).where(eq(users.email, g.email)).get();
  if (byEmail) {
    await db.update(users).set({ googleId: g.sub, name: byEmail.name ?? g.name ?? null }).where(eq(users.id, byEmail.id));
    return { ...byEmail, googleId: g.sub };
  }
  const id = crypto.randomUUID();
  await db.insert(users).values({ id, email: g.email, name: g.name ?? null, googleId: g.sub });
  return (await db.select().from(users).where(eq(users.id, id)).get())!;
}

export async function upsertDevUser(db: Db, email: string) {
  const existing = await db.select().from(users).where(eq(users.email, email)).get();
  if (existing) return existing;
  const id = crypto.randomUUID();
  await db.insert(users).values({ id, email, name: "Dev Merchant" });
  return (await db.select().from(users).where(eq(users.id, id)).get())!;
}
