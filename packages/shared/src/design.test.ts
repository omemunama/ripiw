import { describe, expect, it } from "vitest";
import { qrModuleRects } from "./design";

describe("qrModuleRects", () => {
  it("hanya menggambar modul gelap, di posisi kolom dan barisnya", () => {
    const rects = qrModuleRects(3, (x, y) => x === 1 && y === 2, { x: 100, y: 200, size: 30 });
    expect(rects).toEqual([{ x: 110, y: 220, w: 10, h: 10 }]);
  });

  it("mengisi kotak tanpa celah walau ukurannya tidak habis dibagi jumlah modul", () => {
    const n = 29;
    const box = { x: 325, y: 630, size: 564 };
    const rects = qrModuleRects(n, () => true, box);

    expect(rects).toHaveLength(n * n);
    expect(rects.every((r) => [r.x, r.y, r.w, r.h].every(Number.isInteger))).toBe(true);

    const baris = rects.slice(0, n);
    expect(baris[0]!.x).toBe(box.x);
    expect(baris[n - 1]!.x + baris[n - 1]!.w).toBe(box.x + box.size);
    baris.slice(1).forEach((r, i) => expect(r.x).toBe(baris[i]!.x + baris[i]!.w));

    const kolom = rects.filter((r) => r.x === box.x);
    expect(kolom[0]!.y).toBe(box.y);
    expect(kolom[n - 1]!.y + kolom[n - 1]!.h).toBe(box.y + box.size);
    kolom.slice(1).forEach((r, i) => expect(r.y).toBe(kolom[i]!.y + kolom[i]!.h));
  });
});
