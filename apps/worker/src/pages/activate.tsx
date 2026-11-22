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

export const ActivatedPage = ({ unit, dashboardUrl }: { unit: Unit; dashboardUrl: string }) => (
  <Layout title="Kartu aktif">
    <header class="top">
      <h1>Kartu aktif!</h1>
      <p class="sub">{unit.name} sekarang siap dipakai. Kartu yang sama langsung membuka halaman ulasan.</p>
    </header>
    <a class="btn" href={`/${unit.slug}`}>Lihat halaman ulasan</a>
    <a class="btn" style="background:#eff6ff;color:#2563eb" href={dashboardUrl}>Buka dasbor (masukan &amp; analitik)</a>
    <p class="mut-s" style="text-align:center">Di dasbor, masuk dengan kode <b>{unit.slug}</b> dan PIN Anda.</p>
    <Footer />
  </Layout>
);
