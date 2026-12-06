// Konteks pemeriksaan PIN dari sebuah request: IP (hash) untuk kunci per IP, dan cara mengirim peringatan Telegram.
import type { Context } from "hono";
import { createDb } from "@ripiw/db";
import { hashIp } from "./crypto";
import type { PinContext } from "./data/units";
import type { AppEnv } from "./env";
import { notifyPinAlert } from "./notify";

export async function pinContext(c: Context<AppEnv>): Promise<PinContext> {
  const ip = c.req.header("cf-connecting-ip") ?? "unknown";
  return {
    ipHash: await hashIp(ip, c.env.IP_SALT ?? "dev-salt"),
    alert: (unit) => c.executionCtx.waitUntil(notifyPinAlert(c.env, createDb(c.env.DB), unit).then(() => undefined, (err) => console.error("peringatan PIN gagal", err))),
  };
}
