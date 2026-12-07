// Header keamanan untuk semua respons Worker (halaman pelanggan, API, dan aset dasbor).
// Sengaja tanpa CSP penuh: halaman pelanggan memakai gaya dan skrip inline. Yang dipasang aman untuk semuanya.
const HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  // Tidak boleh dimasukkan ke iframe situs lain (clickjacking). X-Frame-Options untuk peramban lama.
  "x-frame-options": "DENY",
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

/** Salin respons (header respons dari ASSETS/fetch tidak bisa diubah) dan tambahkan header keamanan. HSTS hanya lewat HTTPS. */
export function withSecurityHeaders(res: Response, https: boolean): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(HEADERS)) if (!out.headers.has(k)) out.headers.set(k, v);
  if (https) out.headers.set("strict-transport-security", "max-age=31536000");
  return out;
}
