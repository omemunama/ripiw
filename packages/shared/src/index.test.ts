import { describe, expect, it } from "vitest";
import { slugSchema, resolveGoogleReviewUrl, normalizeWa, nfcUrl, isPlusActive, planOf, PLAN_LIMITS, shouldNotifyFeedback, contactMessage, whatsappUrl, FEEDBACK_OUTCOMES, reportBatchSize, nextRenewalReminder, RENEWAL_REMINDER_DAYS, lockedUntilByFailures, REPORT_MAX_FEEDBACK, REPORT_MIN_FEEDBACK, ROLLUP_EVERY } from "./index";

describe("slug", () => {
  it("menerima slug valid", () => expect(slugSchema.safeParse("kopi-senja").success).toBe(true));
  it("menolak slug terlarang", () => expect(slugSchema.safeParse("dashboard").success).toBe(false));
  it("menolak slug >32 karakter", () => expect(slugSchema.safeParse("a".repeat(33)).success).toBe(false));
  it("URL NFC terpanjang tetap <=60 karakter", () =>
    expect(nfcUrl("https://r.ripiw.id", "a".repeat(32)).length).toBeLessThanOrEqual(60));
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

import { detectImageType } from "./index";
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
import { feedbackUpdateSchema, changePinSchema, fidToPlaceId, parseMapsUrl, mapsHostKind, generateCode, generatePin, CODE_ALPHABET } from "./index";
describe("Place ID dari URL Maps", () => {
  it("konversi FID cocok dengan contoh publik Google (Sydney)", () =>
    expect(fidToPlaceId("0x6b12ae37b47f5b37", "0x8eaddfcd1b32ca52")).toBe("ChIJN1t_tDeuEmsRUsoyG83frY4"));
  it("mengurai URL panjang Maps", () => {
    const u = "https://www.google.com/maps/place/kodepagi/@-6.9675992,107.7673885,17z/data=!3m1!4b1!4m6!3m5!1s0x2e68c47c1b779fdd:0xfb518b59533ac016!8m2!3d-6.9675992!4d107.7699688";
    expect(parseMapsUrl(u)).toEqual({ placeId: "ChIJ3Z93G3zEaC4RFsA6U1mLUfs", name: "kodepagi" });
  });
  it("memakai !19s Place ID bila ada", () =>
    expect(parseMapsUrl("https://www.google.com/maps/place/Toko+Candy/data=!4m2!3m1!19sChIJN1t_tDeuEmsRUsoyG83frY4?x=1")).toEqual({ placeId: "ChIJN1t_tDeuEmsRUsoyG83frY4", name: "Toko Candy" }));
  it("tautan hasil alihan pendek: ftid + nama dari q", () =>
    expect(parseMapsUrl("https://maps.google.com?q=2QW3+6G4+TOKO+KOSMETIK+CANDY,+Jl.+Raya&ftid=0x2e68c3c3f4eb2bfd:0xfcd4e252defca48f&g_st=ic")).toMatchObject({ name: "TOKO KOSMETIK CANDY", placeId: expect.stringMatching(/^ChIJ/) }));
  it("menerima Place ID mentah", () => expect(parseMapsUrl("ChIJN1t_tDeuEmsRUsoyG83frY4").placeId).toBe("ChIJN1t_tDeuEmsRUsoyG83frY4"));
  it("tanpa data -> null", () => expect(parseMapsUrl("https://www.google.com/maps").placeId).toBeNull());
  it("allowlist host", () => {
    expect(mapsHostKind("https://maps.app.goo.gl/abc")).toBe("short");
    expect(mapsHostKind("https://www.google.com/maps/place/x")).toBe("long");
    expect(mapsHostKind("https://maps.google.com?q=x&ftid=0x1:0x2")).toBe("long");
    expect(mapsHostKind("https://evil.example/maps/place/x")).toBeNull();
    expect(mapsHostKind("http://maps.app.goo.gl/abc")).toBeNull();
    expect(mapsHostKind("https://www.google.com/search?q=1")).toBeNull();
  });
});
describe("kode dan PIN", () => {
  const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
  it("kode 6 karakter dari alfabet tanpa ambigu", () => {
    for (let i = 0; i < 200; i++) {
      const c = generateCode(rand);
      expect(c).toHaveLength(6);
      for (const ch of c) expect(CODE_ALPHABET.includes(ch)).toBe(true);
    }
  });
  it("PIN 6 angka", () => expect(generatePin(rand)).toMatch(/^[0-9]{6}$/));
});

import { aliasSchema, loginSchema } from "./index";
describe("alias login", () => {
  it("menerima nama yang rapi", () => expect(aliasSchema.safeParse("Candy-Kosmetik").success).toBe(true));
  it("huruf besar dinormalisasi", () => expect(aliasSchema.parse(" Candy ")).toBe("candy"));
  it("menolak terlalu pendek/panjang", () => {
    expect(aliasSchema.safeParse("ab").success).toBe(false);
    expect(aliasSchema.safeParse("a".repeat(33)).success).toBe(false);
  });
  it("menolak karakter tidak valid dan strip di tepi", () => {
    expect(aliasSchema.safeParse("toko kosmetik").success).toBe(false);
    expect(aliasSchema.safeParse("-candy").success).toBe(false);
    expect(aliasSchema.safeParse("candy-").success).toBe(false);
    expect(aliasSchema.safeParse("candy--x").success).toBe(false);
  });
  it("menolak kata terlarang dan bentuk kode kartu", () => {
    expect(aliasSchema.safeParse("admin").success).toBe(false);
    expect(aliasSchema.safeParse("k7x9q2").success).toBe(false);
    expect(aliasSchema.safeParse("k7x9q2a").success).toBe(true);
  });
  it("login menerima kode atau alias", () => {
    expect(loginSchema.safeParse({ login: "K7X9Q2", pin: "123456" }).success).toBe(true);
    expect(loginSchema.safeParse({ login: "candy-kosmetik", pin: "123456" }).success).toBe(true);
    expect(loginSchema.safeParse({ login: "candy kosmetik", pin: "123456" }).success).toBe(false);
  });
});

describe("penanganan masukan", () => {
  it("Selesai boleh tanpa catatan", () => {
    expect(feedbackUpdateSchema.safeParse({ status: "selesai" }).success).toBe(true);
    expect(feedbackUpdateSchema.safeParse({ status: "selesai", note: "Sudah ditangani" }).success).toBe(true);
    expect(feedbackUpdateSchema.safeParse({ status: "diproses" }).success).toBe(true);
  });
  it("tanpa perubahan ditolak; kategori harus dari daftar", () => {
    expect(feedbackUpdateSchema.safeParse({}).success).toBe(false);
    expect(feedbackUpdateSchema.safeParse({ category: "Waktu tunggu" }).success).toBe(true);
    expect(feedbackUpdateSchema.safeParse({ category: "Ngawur" }).success).toBe(false);
  });
  it("ubah PIN: 6 angka dan harus berbeda", () => {
    expect(changePinSchema.safeParse({ currentPin: "123456", newPin: "654321" }).success).toBe(true);
    expect(changePinSchema.safeParse({ currentPin: "123456", newPin: "123456" }).success).toBe(false);
    expect(changePinSchema.safeParse({ currentPin: "123456", newPin: "12ab56" }).success).toBe(false);
  });
});

describe("paket Basic/Plus", () => {
  const now = 1_000_000;
  it("Plus hanya aktif sebelum plusUntil", () => {
    expect(isPlusActive({ plan: "plus", plusUntil: now + 10 }, now)).toBe(true);
    expect(isPlusActive({ plan: "plus", plusUntil: now - 1 }, now)).toBe(false);
    expect(isPlusActive({ plan: "plus", plusUntil: null }, now)).toBe(false);
    expect(isPlusActive({ plan: "basic", plusUntil: now + 10 }, now)).toBe(false);
  });
  it("batas per paket", () => {
    expect(planOf({ plan: "plus", plusUntil: now - 1 }, now)).toBe("basic");
    expect(PLAN_LIMITS.basic.aiPerMonth).toBeLessThan(PLAN_LIMITS.plus.aiPerMonth);
    expect(PLAN_LIMITS.basic.reports).toBe(false);
    expect(PLAN_LIMITS.plus.reports).toBe(true);
  });
});

describe("notifikasi masukan baru", () => {
  const base = { notifyAll: false, notifySevere: true, analyzed: false, priority: null as string | null };
  it("Basic tidak memakai AI dan kuota AI-nya 0", () => {
    expect(PLAN_LIMITS.basic.aiPerMonth).toBe(0);
    expect(PLAN_LIMITS.plus.aiPerMonth).toBeGreaterThan(0);
  });
  it("Basic dikabari untuk setiap masukan walau tanpa analisis", () => {
    expect(shouldNotifyFeedback({ ...base, plan: "basic" })).toBe(true);
    expect(shouldNotifyFeedback({ ...base, plan: "basic", notifySevere: false, notifyAll: true })).toBe(true);
  });
  it("Basic diam bila semua pilihan notifikasi dimatikan", () => {
    expect(shouldNotifyFeedback({ ...base, plan: "basic", notifySevere: false, notifyAll: false })).toBe(false);
  });
  it("Plus 'semua masukan' dikabari untuk apa pun", () => {
    expect(shouldNotifyFeedback({ ...base, plan: "plus", notifyAll: true, analyzed: true, priority: "rendah" })).toBe(true);
  });
  it("Plus 'keluhan berat' hanya untuk prioritas tinggi", () => {
    expect(shouldNotifyFeedback({ ...base, plan: "plus", analyzed: true, priority: "tinggi" })).toBe(true);
    expect(shouldNotifyFeedback({ ...base, plan: "plus", analyzed: true, priority: "sedang" })).toBe(false);
    expect(shouldNotifyFeedback({ ...base, plan: "plus", analyzed: true, priority: "rendah" })).toBe(false);
  });
  it("Plus belum teranalisis (AI gagal/kuota habis) tetap dikabari agar tidak lolos", () => {
    expect(shouldNotifyFeedback({ ...base, plan: "plus", analyzed: false })).toBe(true);
  });
  it("Plus dengan semua pilihan mati tidak dikabari", () => {
    expect(shouldNotifyFeedback({ ...base, plan: "plus", notifySevere: false, analyzed: true, priority: "tinggi" })).toBe(false);
  });
});

describe("laporan harian", () => {
  it("rangkuman AI baru dibuat bila masukan belum diolah cukup", () => {
    expect(reportBatchSize(0)).toBe(0);
    expect(reportBatchSize(REPORT_MIN_FEEDBACK - 1)).toBe(0);
    expect(reportBatchSize(REPORT_MIN_FEEDBACK)).toBe(REPORT_MIN_FEEDBACK);
  });
  it("satu laporan memuat paling banyak 30 masukan, sisanya menunggu laporan berikutnya", () => {
    expect(reportBatchSize(30)).toBe(30);
    expect(reportBatchSize(50)).toBe(30);
    expect(REPORT_MAX_FEEDBACK).toBe(30);
  });
  it("ringkasan tren dibuat tiap 7 laporan masukan", () => expect(ROLLUP_EVERY).toBe(7));
});

describe("penanganan masukan", () => {
  it("teks WhatsApp memakai nama, toko, dan topik; tidak menyinggung ulasan atau isi masukan", () => {
    const t = contactMessage({ customerName: "Sari", unitName: "Kopi Senja", category: "Pelayanan" });
    expect(t).toContain("Halo Kak Sari");
    expect(t).toContain("Kopi Senja");
    expect(t).toContain("tentang pelayanan");
    expect(t.toLowerCase()).not.toMatch(/ulasan|review|bintang|hapus|diskon|gratis/);
    expect(contactMessage({ customerName: null, unitName: "Kopi Senja", category: null })).toMatch(/^Halo Kak, kami dari Kopi Senja\./);
  });
  it("tautan WhatsApp meng-encode teks", () => {
    expect(whatsappUrl("62812", "a b&c")).toBe("https://wa.me/62812?text=a%20b%26c");
  });
  it("pembaruan boleh hanya menandai dibaca, dihubungi, atau hasil; kosong ditolak", () => {
    expect(feedbackUpdateSchema.safeParse({ read: true }).success).toBe(true);
    expect(feedbackUpdateSchema.safeParse({ contacted: true }).success).toBe(true);
    expect(feedbackUpdateSchema.safeParse({ outcome: "diperbaiki" }).success).toBe(true);
    expect(feedbackUpdateSchema.safeParse({}).success).toBe(false);
    expect(feedbackUpdateSchema.safeParse({ outcome: "lain" }).success).toBe(false);
    expect(FEEDBACK_OUTCOMES).toHaveLength(4);
  });
});

describe("nextRenewalReminder", () => {
  const DAY = 86400;
  const now = 1_800_000_000;
  const plus = (inSec: number) => ({ plan: "plus", plusUntil: now + inSec });
  it("belum waktunya bila sisa lebih dari 7 hari", () => expect(nextRenewalReminder(plus(8 * DAY), 0, now)).toBeNull());
  it("H-7, H-3, H-1 berurutan", () => {
    expect(nextRenewalReminder(plus(6.5 * DAY), 0, now)?.stage).toBe(0);
    expect(nextRenewalReminder(plus(6.5 * DAY), 1, now)).toBeNull();
    expect(nextRenewalReminder(plus(2.5 * DAY), 1, now)?.stage).toBe(1);
    expect(nextRenewalReminder(plus(0.5 * DAY), 2, now)?.stage).toBe(2);
  });
  it("tahap yang terlewat dilompati: hanya yang paling mendesak, sekali", () => {
    const r = nextRenewalReminder(plus(2 * DAY), 0, now); // H-7 dan H-3 belum terkirim
    expect(r?.stage).toBe(1);
    expect(nextRenewalReminder(plus(2 * DAY), (r?.stage ?? 0) + 1, now)).toBeNull();
  });
  it("saat berakhir: pesan 'sudah berakhir' sekali, lalu berhenti; tidak untuk masa lama", () => {
    const r = nextRenewalReminder(plus(-60), 3, now);
    expect(r).toMatchObject({ stage: 3, expired: true });
    expect(nextRenewalReminder(plus(-60), 4, now)).toBeNull();
    expect(nextRenewalReminder(plus(-3 * DAY), 0, now)).toBeNull();
  });
  it("tidak untuk paket Basic atau tanpa tanggal", () => {
    expect(nextRenewalReminder({ plan: "basic", plusUntil: now + DAY }, 0, now)).toBeNull();
    expect(nextRenewalReminder({ plan: "plus", plusUntil: null }, 0, now)).toBeNull();
  });
  it("tahapnya sesuai konstanta", () => expect(RENEWAL_REMINDER_DAYS).toEqual([7, 3, 1, 0]));
});

describe("lockedUntilByFailures", () => {
  const now = 10_000;
  it("belum terkunci di bawah batas", () => expect(lockedUntilByFailures([now - 10, now - 20, now - 30, now - 40], now, 5, 1800)).toBeNull());
  it("terkunci pada kegagalan ke-5 sampai yang ke-5 terbaru keluar dari jendela", () => {
    const t = [now, now - 10, now - 20, now - 30, now - 40];
    expect(lockedUntilByFailures(t, now, 5, 1800)).toBe(now - 40 + 1800);
  });
  it("kegagalan di luar jendela tidak dihitung", () => {
    expect(lockedUntilByFailures([now - 5, now - 10, now - 20, now - 30, now - 1801], now, 5, 1800)).toBeNull();
  });
  it("urutan masukan tidak berpengaruh", () => {
    expect(lockedUntilByFailures([now - 40, now, now - 20, now - 10, now - 30], now, 5, 1800)).toBe(now - 40 + 1800);
  });
  it("setelah jendela lewat, kunci terbuka", () => {
    const t = [100, 90, 80, 70, 60];
    expect(lockedUntilByFailures(t, 100 + 1800, 5, 1800)).toBeNull();
  });
});
