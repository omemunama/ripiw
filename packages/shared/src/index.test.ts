import { describe, expect, it } from "vitest";
import { slugSchema, resolveGoogleReviewUrl, normalizeWa, nfcUrl } from "./index";

describe("slug", () => {
  it("menerima slug valid", () => expect(slugSchema.safeParse("kopi-senja").success).toBe(true));
  it("menolak slug terlarang", () => expect(slugSchema.safeParse("dashboard").success).toBe(false));
  it("menolak slug >32 karakter", () => expect(slugSchema.safeParse("a".repeat(33)).success).toBe(false));
  it("URL NFC terpanjang tetap <=60 karakter", () =>
    expect(nfcUrl("https://ripiw.id", "a".repeat(32)).length).toBeLessThanOrEqual(60));
});

describe("resolveGoogleReviewUrl", () => {
  it("menerima tautan g.page", () =>
    expect(resolveGoogleReviewUrl("https://g.page/r/CabcDEF123/review")).toBe("https://g.page/r/CabcDEF123/review"));
  it("mengonversi Place ID", () =>
    expect(resolveGoogleReviewUrl("ChIJN1t_tDeuEmsRUsoyG83frY4")).toContain("writereview?placeid="));
  it("menolak input lain", () => expect(resolveGoogleReviewUrl("https://evil.example")).toBeNull());
});

describe("normalizeWa", () => {
  it("0812... -> 62812...", () => expect(normalizeWa("0812-3456-7890")).toBe("6281234567890"));
  it("+62 -> 62", () => expect(normalizeWa("+6281234567890")).toBe("6281234567890"));
  it("menolak tidak valid", () => expect(normalizeWa("abc")).toBeNull());
});
