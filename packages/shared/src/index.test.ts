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

import { detectImageType, unitCreateSchema } from "./index";
describe("detectImageType", () => {
  it("PNG", () => expect(detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]))).toBe("image/png"));
  it("JPEG", () => expect(detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg"));
  it("WebP", () =>
    expect(detectImageType(new TextEncoder().encode("RIFFxxxxWEBP"))).toBe("image/webp"));
  it("menolak SVG/PDF", () => {
    expect(detectImageType(new TextEncoder().encode("<svg xmlns=..."))).toBeNull();
    expect(detectImageType(new TextEncoder().encode("%PDF-1.7 ......"))).toBeNull();
  });
});
describe("unitCreateSchema", () => {
  it("menerima input minimal", () =>
    expect(unitCreateSchema.safeParse({ name: "Kopi Senja", slug: "kopi-senja" }).success).toBe(true));
  it("menolak slug terlarang", () =>
    expect(unitCreateSchema.safeParse({ name: "X Y", slug: "api" }).success).toBe(false));
});
