import type { Unit } from "../env";
import { Footer, Layout } from "./layout";

type Values = { mapsUrl?: string; merchantName?: string; waNumber?: string };

export const ActivatePage = ({
  unit, errors = {}, values = {},
}: { unit: Unit; errors?: Record<string, string>; values?: Values }) => (
  <Layout title="Aktifkan kartu ulasan">
    <header class="top">
      <h1>Aktifkan kartu ulasan</h1>
      <p class="sub">Kartu <b>{unit.slug}</b> belum aktif. Pemilik toko dapat mengaktifkannya dengan PIN dari ripiw.id.</p>
    </header>
    <form method="post" action={`/${unit.slug}/activate`}>
      <label for="mapsUrl">Tautan Google Maps tempat Anda</label>
      <input id="mapsUrl" name="mapsUrl" required value={values.mapsUrl ?? ""} placeholder="https://maps.app.goo.gl/…" autocomplete="off" />
      {errors.mapsUrl && <div class="err">{errors.mapsUrl}</div>}
      <p class="mut-s">Buka Google Maps, cari tempat Anda, ketuk <b>Bagikan</b>, <b>Salin tautan</b>, lalu tempel di sini.</p>

      <label for="pin">PIN</label>
      <input id="pin" name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength={6} required autocomplete="off" placeholder="6 angka" />
      {errors.pin && <div class="err">{errors.pin}</div>}

      <label for="merchantName">Nama pemilik (opsional)</label>
      <input id="merchantName" name="merchantName" maxlength={100} value={values.merchantName ?? ""} />

      <label for="waNumber">WhatsApp penerima keluhan (opsional)</label>
      <input id="waNumber" name="waNumber" inputmode="tel" value={values.waNumber ?? ""} placeholder="0812…" />
      {errors.waNumber && <div class="err">{errors.waNumber}</div>}

      {errors.form && <div class="err">{errors.form}</div>}
      <button type="submit" onclick="this.disabled=true;this.form.submit()">Aktifkan</button>
    </form>
    <Footer />
  </Layout>
);

export const ActivatedPage = ({ unit, dashboardUrl }: { unit: Unit; dashboardUrl: string }) => {
  // Kode terisi otomatis di halaman masuk dasbor (cukup PIN), lalu langsung ke Pengaturan untuk Telegram.
  const sep = dashboardUrl.includes("?") ? "&" : "?";
  const loginUrl = `${dashboardUrl}${sep}kode=${encodeURIComponent(unit.slug)}&lanjut=pengaturan`;
  const step = "display:flex;gap:12px;align-items:flex-start;margin-top:14px";
  const num = "flex:none;width:26px;height:26px;border-radius:50%;background:#eff6ff;color:#2563eb;font-weight:700;font-size:13px;display:grid;place-items:center";
  return (
    <Layout title="Kartu aktif">
      <header class="top">
        <h1>Kartu aktif!</h1>
        <p class="sub">{unit.name} sudah terhubung ke kartu ini. Mulai sekarang, pelanggan yang menempelkan ponsel atau memindai kartu akan melihat halaman ulasan Anda.</p>
      </header>
      <a class="btn" href={loginUrl}>Buka dasbor dan lengkapi pengaturan</a>
      <p class="mut-s" style="text-align:center">Di halaman masuk, kode <b>{unit.slug}</b> sudah terisi. Anda cukup mengetik PIN.</p>
      <a class="btn" style="background:#eff6ff;color:#2563eb;font-size:14px;padding:10px;margin-top:10px" href={`/${unit.slug}`}>Lihat halaman ulasan</a>

      <h2 style="font-size:16px;margin:28px 0 0">Langkah berikutnya</h2>
      <div style={step}>
        <span style={num}>1</span>
        <div><b>Lengkapi di Pengaturan.</b><p class="mut-s">Buat Nama login yang mudah diingat, tekan Hubungkan Telegram agar setiap masukan baru langsung sampai ke ponsel Anda, dan isi WhatsApp toko jika ingin bisa menghubungi pelanggan yang mengizinkan.</p></div>
      </div>
      <div style={step}>
        <span style={num}>2</span>
        <div><b>Cek halaman pelanggan.</b><p class="mut-s">Tekan Lihat halaman ulasan untuk memastikan tempat Anda sudah benar.</p></div>
      </div>
      <div style={step}>
        <span style={num}>3</span>
        <div><b>Simpan PIN Anda.</b><p class="mut-s">PIN hanya diberikan sekali dan dipakai untuk masuk dasbor. Catat di tempat aman. Jika lupa, hubungi admin.</p></div>
      </div>
      <Footer />
    </Layout>
  );
};
