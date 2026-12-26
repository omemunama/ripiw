import QRCode from "qrcode";
import { qrModuleRects } from "@ripiw/shared";
import templateDesain from "./assets/desain-qr.png";

/**
 * Origin publik halaman pelanggan (yang ditulis ke kartu NFC dan QR).
 * Tanpa domain: otomatis origin saat ini (workers.dev). Setelah punya domain, build dengan
 * VITE_PUBLIC_ORIGIN=https://r.ripiw.id agar QR/NFC tidak memakai host dasbor (app.ripiw.id).
 */
export const PUBLIC_ORIGIN: string = import.meta.env.VITE_PUBLIC_ORIGIN ?? location.origin;

// ---- Logo: resize persegi 256x256 di klien (hemat CPU Worker, sekaligus membuang EXIF) ----
const LOGO_INPUT_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const LOGO_MAX_INPUT = 2 * 1024 * 1024;

export async function processLogo(file: File): Promise<Blob> {
  if (!LOGO_INPUT_TYPES.includes(file.type)) throw new Error("Format harus PNG, JPG, atau WebP");
  if (file.size > LOGO_MAX_INPUT) throw new Error("Ukuran file maksimal 2 MB");
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  bmp.close();
  const toBlob = (type: string, q?: number) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, q));
  const webp = await toBlob("image/webp", 0.85);
  const out = webp && webp.type === "image/webp" ? webp : await toBlob("image/png");
  if (!out) throw new Error("Gagal memproses gambar");
  return out;
}

// ---- QR ----
export const qrPng = (url: string) =>
  QRCode.toDataURL(url, { errorCorrectionLevel: "M", width: 1024, margin: 2 });
export const qrSvg = (url: string) =>
  QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 2 });

export function download(href: string, filename: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
}

// ---- Desain QR siap cetak ----
/** Kotak QR (piksel) di dalam assets/desain-qr.png (1191 x 1679, perbandingan kertas seri A). */
const KOTAK_QR = { x: 325, y: 630, size: 564 };

/** Tempel QR kartu ke template desain (PNG). */
export async function composeDesign(code: string): Promise<Blob> {
  const img = new Image();
  img.src = templateDesain;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(img, 0, 0);

  const { modules } = QRCode.create(pageUrl(code, "qr"), { errorCorrectionLevel: "M" });
  ctx.fillStyle = "#000";
  for (const r of qrModuleRects(modules.size, (x, y) => !!modules.get(y, x), KOTAK_QR)) ctx.fillRect(r.x, r.y, r.w, r.h);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Gagal membuat desain");
  return blob;
}

export async function downloadDesign(code: string) {
  const url = URL.createObjectURL(await composeDesign(code));
  download(url, `desain-qr-${code}.png`);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

// ---- Web NFC (Chrome Android) ----
type NDEFReaderLike = { write(msg: unknown, opts?: { overwrite?: boolean }): Promise<void> };
declare global {
  interface Window {
    NDEFReader?: new () => NDEFReaderLike;
  }
}
export const nfcSupported = () => typeof window !== "undefined" && "NDEFReader" in window;

/** Tulis tepat 1 rekaman NDEF URI. Harus dipanggil dari gestur pengguna (klik). */
export async function writeNfc(url: string) {
  const reader = new window.NDEFReader!();
  await reader.write({ records: [{ recordType: "url", data: url }] }, { overwrite: true });
}

// ---- Format ----
export const fmtDate = (sec: number) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "Asia/Jakarta" }).format(new Date(sec * 1000));
export const fmtDateTime = (sec: number) =>
  new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(new Date(sec * 1000));
export const pageUrl = (code: string, src?: "nfc" | "qr") => `${PUBLIC_ORIGIN}/${code}${src ? `?src=${src}` : ""}`;
