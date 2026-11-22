import type { PublicUnit } from "../data/units";
import type { Source } from "@ripiw/shared";
import { Footer, Layout } from "./layout";

export const Landing = ({ unit, src, showLogo }: { unit: PublicUnit; src: Source; showLogo: boolean }) => {
  const q = `?src=${src}`;
  const canReview = !!unit.googleReviewUrl;
  return (
    <Layout title={`${unit.name} — Terima kasih`}>
      {showLogo && unit.logoKey ? (
        <img class="logo" src={`/${unit.slug}/logo`} alt={unit.name} width="88" height="88" />
      ) : (
        <div class="logo badge" aria-hidden="true">r</div>
      )}
      <h1>Terima kasih sudah berkunjung!</h1>
      <p class="sub">Bagikan kesan Anda agar tempat ini semakin bermanfaat.</p>

      <a class={canReview ? "card" : "card off"} href={canReview ? `/${unit.slug}/go${q}` : undefined}>
        <b>Beri Ulasan di Google Maps</b>
        <span>{canReview ? "Cerita Anda membantu pengunjung lain mengenal kami" : "Tautan ulasan belum diatur oleh pemilik toko"}</span>
      </a>
      <div class="or">ATAU</div>
      <a class="card" href={`/${unit.slug}/feedback${q}`}>
        <b>Ada kendala atau masukan?</b>
        <span>Sampaikan agar bisa kami tindaklanjuti.</span>
      </a>
      <Footer />
    </Layout>
  );
};

export const NotFoundPage = () => (
  <Layout title="Halaman tidak aktif">
    <h1>Halaman tidak ditemukan</h1>
    <p class="sub">Halaman ulasan toko ini sedang tidak aktif atau tidak ditemukan.</p>
    <Footer />
  </Layout>
);
