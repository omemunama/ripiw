import { describe, expect, it } from "vitest";
import { signTgLink, verifyTgLink } from "./crypto";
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
