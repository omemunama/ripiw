import { FEEDBACK_CATEGORIES } from "@ripiw/shared";
import type { Unit } from "../env";
import { Footer, Layout } from "./layout";

type Values = { category?: string; message?: string; customerName?: string; customerWa?: string; contactConsent?: boolean };

export const FeedbackForm = ({
  unit, src, errors = {}, values = {},
  privacyUrl,
}: { unit: Unit; src: string; errors?: Record<string, string>; values?: Values; privacyUrl?: string }) => (
  <Layout title={`Masukan — ${unit.name ?? ""}`}>
    <h1>Ada kendala atau masukan?</h1>
    <p class="sub">Pesan ini dikirim langsung ke pengelola {unit.name ?? "toko ini"}.</p>
    <form method="post" action={`/${unit.slug}/feedback?src=${src}`}>
      <label for="category">Kategori (opsional)</label>
      <select id="category" name="category">
        <option value="">Pilih kategori</option>
        {FEEDBACK_CATEGORIES.map((c) => (<option value={c} selected={values.category === c}>{c}</option>))}
      </select>
      <label for="message">Isi masukan</label>
      <textarea id="message" name="message" required minlength={10} maxlength={1000}>{values.message ?? ""}</textarea>
      {errors.message && <div class="err">{errors.message}</div>}
      <label for="customerName">Nama (opsional)</label>
      <input id="customerName" name="customerName" maxlength={100} value={values.customerName ?? ""} />
      <label for="customerWa">Nomor WhatsApp (opsional)</label>
      <input id="customerWa" name="customerWa" inputmode="tel" value={values.customerWa ?? ""} />
      {errors.customerWa && <div class="err">{errors.customerWa}</div>}
      <p class="priv">
        Nama, nomor WhatsApp, dan pesan Anda hanya dikirim ke pengelola toko ini dan tidak dijual atau dibagikan untuk iklan.
        {privacyUrl && <> <a href={privacyUrl} target="_blank" rel="noopener">Kebijakan privasi</a></>}
      </p>
      <label class="chk">
        <input type="checkbox" name="contactConsent" checked={!!values.contactConsent} />
        <span>Saya mengizinkan toko menghubungi saya lewat WhatsApp terkait masukan ini</span>
      </label>
      {errors.form && <div class="err">{errors.form}</div>}
      <button type="submit" onclick="this.disabled=true;this.form.submit()">Kirim</button>
    </form>
    <Footer />
  </Layout>
);

export const FeedbackDone = ({ unit, waUrl }: { unit: Unit; waUrl: string | null }) => (
  <Layout title="Terkirim">
    <h1>Terima kasih!</h1>
    <p class="sub">Masukan Anda sudah kami terima dan akan ditindaklanjuti.</p>
    {waUrl && <a class="btn wa" href={waUrl} rel="noopener">Kirim juga ke WhatsApp Toko</a>}
    <a class="btn" href={`/${unit.slug}`}>Kembali</a>
    <Footer />
  </Layout>
);
