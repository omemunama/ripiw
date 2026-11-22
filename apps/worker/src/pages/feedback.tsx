import { FEEDBACK_CATEGORIES } from "@ripiw/shared";
import type { PublicUnit } from "../data/units";
import { Footer, Layout } from "./layout";

type Values = { category?: string; message?: string; customerName?: string; customerWa?: string };

export const FeedbackForm = ({
  unit, src, errors = {}, values = {},
}: { unit: PublicUnit; src: string; errors?: Record<string, string>; values?: Values }) => (
  <Layout title={`Masukan — ${unit.name}`}>
    <h1>Ada kendala atau masukan?</h1>
    <p class="sub">Pesan ini dikirim langsung ke pengelola {unit.name}.</p>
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
      {errors.form && <div class="err">{errors.form}</div>}
      <button type="submit" onclick="this.disabled=true;this.form.submit()">Kirim</button>
    </form>
    <Footer />
  </Layout>
);

export const FeedbackDone = ({ unit, waUrl }: { unit: PublicUnit; waUrl: string | null }) => (
  <Layout title="Terkirim">
    <h1>Terima kasih!</h1>
    <p class="sub">Masukan Anda sudah kami terima dan akan ditindaklanjuti.</p>
    {waUrl && <a class="btn wa" href={waUrl} rel="noopener">Kirim juga ke WhatsApp Toko</a>}
    <a class="btn" href={`/${unit.slug}`}>Kembali</a>
    <Footer />
  </Layout>
);
