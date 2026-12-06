import { describe, expect, it } from "vitest";
import { cardSessionValid, cardSessionVersion, parseCardSession, signCardSession, signTgLink, verifyTgLink } from "./crypto";
import type { Bindings } from "./env";

const env = { PIN_PEPPER: "test-pepper" } as Bindings;

describe("tautan hubung Telegram", () => {
  it("valid untuk kode yang sama dan hanya memakai a-z0-9_", async () => {
    const t = await signTgLink(env, "gn63jt");
    expect(t).toMatch(/^[a-z0-9_]+$/);
    expect(t.length).toBeLessThanOrEqual(64);
    expect(await verifyTgLink(env, t)).toBe("gn63jt");
  });
  it("menolak tanda tangan yang diubah atau kode yang ditukar", async () => {
    const t = await signTgLink(env, "gn63jt");
    expect(await verifyTgLink(env, t.replace("gn63jt", "abcdef"))).toBeNull();
    expect(await verifyTgLink(env, t.slice(0, -1) + (t.endsWith("0") ? "1" : "0"))).toBeNull();
    expect(await verifyTgLink(env, "ngawur")).toBeNull();
  });
  it("menolak token yang sudah kedaluwarsa", async () => {
    const t = await signTgLink(env, "gn63jt");
    const [code, , sig] = t.split("_");
    expect(await verifyTgLink(env, `${code}_1_${sig}`)).toBeNull();
  });
  it("tanda tangan dari rahasia lain ditolak", async () => {
    const t = await signTgLink({ PIN_PEPPER: "lain" } as Bindings, "gn63jt");
    expect(await verifyTgLink(env, t)).toBeNull();
  });
});

describe("sesi kartu terikat versi PIN", () => {
  const v1 = cardSessionVersion({ pinHash: "abcdef0123456789ffff", pinChangedAt: 100 });
  it("valid untuk versi PIN yang sama", async () => {
    const s = parseCardSession(await signCardSession(env, "gn63jt", v1));
    expect(s?.code).toBe("gn63jt");
    expect(await cardSessionValid(env, s!, v1)).toBe(true);
  });
  it("tidak valid setelah PIN diganti", async () => {
    const s = parseCardSession(await signCardSession(env, "gn63jt", v1));
    expect(await cardSessionValid(env, s!, cardSessionVersion({ pinHash: "999999999999999999", pinChangedAt: 200 }))).toBe(false);
  });
  it("tidak valid walau PIN dikembalikan ke nilai lama (waktu ganti berubah)", async () => {
    const s = parseCardSession(await signCardSession(env, "gn63jt", v1));
    expect(await cardSessionValid(env, s!, cardSessionVersion({ pinHash: "abcdef0123456789ffff", pinChangedAt: 300 }))).toBe(false);
  });
  it("menolak token rusak, diubah, atau kedaluwarsa", async () => {
    const tok = await signCardSession(env, "gn63jt", v1);
    expect(parseCardSession(undefined)).toBeNull();
    expect(parseCardSession("ngawur")).toBeNull();
    expect(parseCardSession(tok.replace(/\.\d+\./, ".1."))).toBeNull(); // exp 1 = sudah lewat
    const forged = parseCardSession(tok.replace("gn63jt", "abcdef"));
    expect(await cardSessionValid(env, forged!, v1)).toBe(false);
  });
});
