import { mapsHostKind, parseMapsUrl, resolveGoogleReviewUrl } from "@ripiw/shared";

export type PlaceResult =
  | { ok: true; placeId: string | null; name: string | null; reviewUrl: string }
  | { ok: false; error: string };

const MAX_HOPS = 4;

/**
 * Dari tautan yang ditempel merchant, ambil Place ID + nama tempat.
 * Menerima: tautan ulasan g.page/r/…/review, Place ID mentah, URL Maps panjang, atau tautan pendek
 * (maps.app.goo.gl) yang diikuti manual dengan allowlist host di setiap lompatan (anti-SSRF).
 */
export async function resolvePlace(input: string): Promise<PlaceResult> {
  const v = input.trim();

  // Tautan ulasan resmi: dipakai apa adanya (tanpa nama tempat).
  if (/^https:\/\/g\.page\/r\//.test(v)) {
    const url = resolveGoogleReviewUrl(v);
    return url ? { ok: true, placeId: null, name: null, reviewUrl: url } : { ok: false, error: "Tautan ulasan g.page tidak valid" };
  }

  let current = v;
  if (/^https?:\/\//i.test(v)) {
    for (let hop = 0; hop < MAX_HOPS; hop++) {
      const kind = mapsHostKind(current);
      if (!kind) return { ok: false, error: "Tautan harus dari Google Maps (maps.app.goo.gl atau google.com/maps)" };
      const parsed = parseMapsUrl(current);
      if (parsed.placeId) return finish(parsed.placeId, parsed.name);
      if (kind !== "short" && hop > 0) break;
      let res: Response;
      try {
        res = await fetch(current, { redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (compatible; ripiw)" } });
      } catch {
        return { ok: false, error: "Gagal membuka tautan. Coba lagi." };
      }
      const loc = res.headers.get("location");
      if (!loc || res.status < 300 || res.status >= 400) break;
      current = new URL(loc, current).toString();
    }
    const last = parseMapsUrl(current);
    if (last.placeId) return finish(last.placeId, last.name);
    return { ok: false, error: "Place ID tidak ditemukan di tautan itu. Pastikan itu tautan sebuah tempat (bukan hasil pencarian)." };
  }

  const direct = parseMapsUrl(v);
  if (direct.placeId) return finish(direct.placeId, null);
  return { ok: false, error: "Tempel tautan Google Maps tempat Anda" };
}

function finish(placeId: string, name: string | null): PlaceResult {
  const reviewUrl = resolveGoogleReviewUrl(placeId);
  return reviewUrl ? { ok: true, placeId, name, reviewUrl } : { ok: false, error: "Place ID tidak valid" };
}
