import { useEffect, useState } from "react";
import { nfcUrl, qrUrl } from "@ripiw/shared";
import { download, downloadDesign, nfcSupported, PUBLIC_ORIGIN, qrPng, qrSvg, writeNfc } from "./lib";

export function CardPanel({ slug }: { slug: string }) {
  const nfc = nfcUrl(PUBLIC_ORIGIN, slug);
  const qr = qrUrl(PUBLIC_ORIGIN, slug);
  const [png, setPng] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [designError, setDesignError] = useState(false);

  useEffect(() => { qrPng(qr).then(setPng); }, [qr]);

  async function copy() {
    await navigator.clipboard.writeText(nfc);
    setMsg({ ok: true, text: "URL NFC disalin." });
  }
  async function write() {
    setMsg({ ok: true, text: "Tempelkan kartu NTAG213/215 kosong ke bagian belakang ponsel…" });
    try {
      await writeNfc(nfc);
      setMsg({ ok: true, text: "Berhasil ditulis. Uji dengan menempelkan ponsel lain. Disarankan mengunci kartu dengan kata sandi agar tidak ditimpa pihak lain." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? `Gagal menulis: ${e.message}` : "Gagal menulis ke kartu" });
    }
  }
  async function dlSvg() {
    const url = URL.createObjectURL(new Blob([await qrSvg(qr)], { type: "image/svg+xml" }));
    download(url, `qr-${slug}.svg`);
    URL.revokeObjectURL(url);
  }

  async function dlDesign() {
    setMsg(null);
    setDesignError(false);
    try { await downloadDesign(slug); } catch { setDesignError(true); }
  }

  return (
    <>
      <div className="card">
        <h2>Kode QR (cadangan NFC)</h2>
        {png && <img className="qr" src={png} alt={`QR ${slug}`} />}
        <div className="url">{qr}</div>
        <div className="actions">
          <button onClick={() => void dlDesign()}>Unduh desain</button>
          <button className="sec" onClick={() => download(png, `qr-${slug}.png`)} disabled={!png}>Unduh PNG</button>
          <button className="sec" onClick={dlSvg}>Unduh SVG</button>
        </div>
        {designError && <p className="err">Gagal membuat desain. Coba muat ulang halaman.</p>}
        <p className="mut"><b>Unduh desain</b>: gambar siap cetak berisi QR ini. PNG dan SVG: hanya QR-nya.</p>
        <p className="mut">Cetak berdampingan dengan ikon NFC. Stiker NFC langsung di permukaan logam bisa tidak terbaca.</p>
      </div>

      <div className="card">
        <h2>Kartu NFC</h2>
        <div className="url">{nfc}</div>
        {nfcSupported() ? (
          <div className="actions">
            <button onClick={write}>Tulis ke Kartu NFC</button>
            <button className="sec" onClick={copy}>Salin URL</button>
          </div>
        ) : (
          <>
            <div className="actions"><button onClick={copy}>Salin URL NFC</button></div>
            <p className="mut">Browser ini tidak mendukung Web NFC (iOS/Safari). Tulis dengan aplikasi gratis:</p>
            <ol>
              <li>Pasang <b>NFC Tools</b> atau <b>NXP TagWriter</b>.</li>
              <li>Pilih <b>Write → Add a record → URL/URI</b>, tempel URL di atas.</li>
              <li>Tulis tepat <b>1 rekaman URI</b>, lalu tempelkan kartu NTAG213/215.</li>
              <li>Opsional: kunci dengan kata sandi.</li>
            </ol>
          </>
        )}
        {msg && <p className={msg.ok ? "ok" : "err"}>{msg.text}</p>}
      </div>
    </>
  );
}
