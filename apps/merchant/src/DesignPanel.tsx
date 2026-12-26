import { useEffect, useState } from "react";
import { ADMIN_WA, whatsappUrl } from "@ripiw/shared";
import { composeDesign, download } from "./lib";

/** Panel merchant: hanya desain siap cetak. QR polos dan penulisan NFC ada di halaman admin (CardPanel). */
export function DesignPanel({ code }: { code: string }) {
  const [url, setUrl] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    let made = "";
    composeDesign(code).then(
      (blob) => {
        if (!live) return;
        made = URL.createObjectURL(blob);
        setUrl(made);
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [code]);

  const wa = whatsappUrl(ADMIN_WA, `Halo admin ripiw.id, saya ingin bertanya soal stand dengan NFC. Kode kartu saya: ${code}`);

  return (
    <div className="card">
      <h2>Desain QR siap cetak</h2>
      {url && <img className="design" src={url} alt={`Desain siap cetak berisi QR kartu ${code}`} />}
      {!url && !failed && <p className="mut">Menyiapkan desain…</p>}
      {failed && <p className="err">Gagal menyiapkan desain. Coba muat ulang halaman.</p>}
      <button className="block" disabled={!url} onClick={() => download(url, `desain-qr-${code}.png`)}>Unduh desain</button>
      <p className="mut">Cetak di kertas, stiker, atau akrilik, paling pas seukuran A6. Coba pindai hasil cetaknya sebelum dipajang.</p>
      <p className="mut">Butuh stand dengan NFC? <a href={wa} target="_blank" rel="noopener">Hubungi admin lewat WhatsApp</a>.</p>
    </div>
  );
}
