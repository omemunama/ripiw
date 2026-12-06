import { describe, expect, it } from "vitest";
import { isUnreachable } from "./telegram";

describe("isUnreachable", () => {
  it("403 (bot diblokir) memutus koneksi", () => expect(isUnreachable(403, "Forbidden: bot was blocked by the user")).toBe(true));
  it("400 chat not found memutus koneksi", () => expect(isUnreachable(400, "Bad Request: chat not found")).toBe(true));
  it("400 akun dihapus memutus koneksi", () => expect(isUnreachable(400, "Bad Request: user is deactivated")).toBe(true));
  it("400 kesalahan format TIDAK memutus koneksi", () => {
    expect(isUnreachable(400, "Bad Request: can't parse entities: Unsupported start tag")).toBe(false);
    expect(isUnreachable(400, "Bad Request: message is too long")).toBe(false);
    expect(isUnreachable(400, undefined)).toBe(false);
  });
  it("429 dan 500 tidak memutus koneksi", () => {
    expect(isUnreachable(429, "Too Many Requests")).toBe(false);
    expect(isUnreachable(500, "")).toBe(false);
  });
});
