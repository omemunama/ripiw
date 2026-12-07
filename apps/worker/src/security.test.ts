import { describe, expect, it } from "vitest";
import { withSecurityHeaders } from "./security";

describe("withSecurityHeaders", () => {
  it("menambah header dan mempertahankan isi, status, dan header lain", async () => {
    const res = withSecurityHeaders(new Response("halo", { status: 201, headers: { "content-type": "text/plain", "set-cookie": "a=b" } }), true);
    expect(res.status).toBe(201);
    expect(await res.text()).toBe("halo");
    expect(res.headers.get("content-type")).toBe("text/plain");
    expect(res.headers.get("set-cookie")).toBe("a=b");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    expect(res.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=");
  });
  it("tanpa HSTS di HTTP (pengembangan lokal)", () => {
    expect(withSecurityHeaders(new Response("x"), false).headers.get("strict-transport-security")).toBeNull();
  });
  it("tidak menimpa header yang sudah ditetapkan rute", () => {
    expect(withSecurityHeaders(new Response("x", { headers: { "referrer-policy": "no-referrer" } }), true).headers.get("referrer-policy")).toBe("no-referrer");
  });
  it("bekerja untuk respons yang headernya tidak bisa diubah (redirect, respons fetch)", () => {
    const res = withSecurityHeaders(Response.redirect("https://example.com/", 302), true);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://example.com/");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
  });
});
