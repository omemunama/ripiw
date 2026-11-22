export function Login() {
  const error = new URLSearchParams(location.search).get("error");
  return (
    <div className="login">
      <div className="thumb">r</div>
      <h1 style={{ margin: 0 }}>ripiw.id Merchant</h1>
      <p className="mut" style={{ maxWidth: 300, margin: 0 }}>
        Kelola kartu ulasan NFC &amp; QR toko Anda dan baca masukan pelanggan.
      </p>
      {error && <p className="err">Gagal masuk. Silakan coba lagi.</p>}
      <a href="/api/auth/google"><button>Masuk dengan Google</button></a>
    </div>
  );
}
