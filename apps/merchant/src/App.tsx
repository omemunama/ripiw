import { useEffect, useState } from "react";
import { nfcUrl } from "@ripiw/shared";

// Placeholder: dasbor merchant (FR-4 s/d FR-9) dibangun di atas kerangka ini.
export function App() {
  const [health, setHealth] = useState<"memuat" | "ok" | "gagal">("memuat");
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then(() => setHealth("ok"))
      .catch(() => setHealth("gagal"));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui", maxWidth: 480, margin: "0 auto", padding: 24 }}>
      <h1>ripiw.id Merchant</h1>
      <p>Status API: {health}</p>
      <p>Contoh URL NFC: <code>{nfcUrl("https://ripiw.id", "kopi-senja")}</code></p>
    </main>
  );
}
