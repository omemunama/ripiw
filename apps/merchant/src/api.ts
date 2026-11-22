import type { UnitDto } from "@ripiw/shared";

export type Me = { id: string; email: string; name: string | null };

export class ApiError extends Error {
  constructor(public status: number, public errors: Record<string, string>) {
    super(Object.values(errors)[0] ?? `HTTP ${status}`);
  }
}

async function req<T>(method: string, path: string, body?: BodyInit | object, headers: Record<string, string> = {}): Promise<T> {
  const isJson = body !== undefined && !(body instanceof Blob);
  const res = await fetch(`/api${path}`, {
    method,
    headers: { "x-ripiw": "1", ...(isJson ? { "content-type": "application/json" } : {}), ...headers },
    body: body === undefined ? undefined : isJson ? JSON.stringify(body) : (body as BodyInit),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.errors ?? { form: data.error ?? "Terjadi kesalahan" });
  return data as T;
}

export const api = {
  me: () => req<Me>("GET", "/me"),
  logout: () => req<{ ok: true }>("POST", "/auth/logout"),
  listUnits: () => req<UnitDto[]>("GET", "/units"),
  createUnit: (v: { name: string; slug: string; googleReview: string; waNumber: string }) =>
    req<UnitDto>("POST", "/units", v),
  updateUnit: (id: string, v: { name: string; googleReview: string; waNumber: string; active?: boolean }) =>
    req<UnitDto>("PATCH", `/units/${id}`, v),
  uploadLogo: (id: string, blob: Blob) => req<UnitDto>("PUT", `/units/${id}/logo`, blob, { "content-type": blob.type }),
  deleteLogo: (id: string) => req<UnitDto>("DELETE", `/units/${id}/logo`),
};
