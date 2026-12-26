// Penempatan kode QR di dalam template desain siap cetak (dipakai tombol "Unduh desain" di admin).

export type QrBox = { x: number; y: number; size: number };
export type QrRect = { x: number; y: number; w: number; h: number };

/**
 * Persegi piksel untuk setiap modul gelap, urut per baris. Tepi modul dibulatkan ke piksel utuh dari posisi
 * yang sama, sehingga modul bersebelahan selalu berimpit (tanpa garis celah) dan QR tepat selebar kotaknya.
 */
export function qrModuleRects(count: number, isDark: (x: number, y: number) => boolean, box: QrBox): QrRect[] {
  const edge = (start: number, i: number) => start + Math.round((i * box.size) / count);
  const rects: QrRect[] = [];
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      if (!isDark(col, row)) continue;
      const x = edge(box.x, col);
      const y = edge(box.y, row);
      rects.push({ x, y, w: edge(box.x, col + 1) - x, h: edge(box.y, row + 1) - y });
    }
  }
  return rects;
}
