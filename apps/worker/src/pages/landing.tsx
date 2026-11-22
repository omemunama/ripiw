import type { PublicUnit } from "../data/units";
import type { Source } from "@ripiw/shared";
import { Footer, Layout } from "./layout";

const svg = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" } as const;

const BadgeCheck = () => (
  <svg {...svg} width={30} height={30} stroke="#fff" fill="#fff" stroke-width={0}>
    <path d="M12 1.8l2.4 1.7 2.9-.1 1 2.8 2.4 1.7-.9 2.8.9 2.8-2.4 1.7-1 2.8-2.9-.1L12 20.2l-2.4-1.7-2.9.1-1-2.8-2.4-1.7.9-2.8-.9-2.8 2.4-1.7 1-2.8 2.9.1L12 1.8z" />
    <path d="M8.3 12.2l2.4 2.4 4.9-5" stroke="#1d4ed8" stroke-width={2.2} fill="none" />
  </svg>
);
const Pin = () => (
  <svg {...svg} fill="currentColor" stroke-width={0}>
    <path d="M12 2a7 7 0 00-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 00-7-7zm0 9.5A2.5 2.5 0 1112 6.5a2.5 2.5 0 010 5z" />
  </svg>
);
const Headset = () => (
  <svg {...svg}>
    <path d="M4 14v-2a8 8 0 0116 0v2" />
    <rect x="3" y="14" width="4" height="6" rx="1.5" />
    <rect x="17" y="14" width="4" height="6" rx="1.5" />
    <path d="M9 11.5v1M15 11.5v1M9.5 15.5c1.5 1 3.5 1 5 0" />
  </svg>
);
const Chevron = () => (
  <svg {...svg} width={16} height={16} stroke-width={2.4}>
    <path d="M9 6l6 6-6 6" />
  </svg>
);

export const Landing = ({ unit, src, showLogo }: { unit: PublicUnit; src: Source; showLogo: boolean }) => {
  const q = `?src=${src}`;
  const canReview = !!unit.googleReviewUrl;
  return (
    <Layout title={`${unit.name} — Terima kasih`}>
      <header class="top">
        {showLogo && unit.logoKey ? (
          <img class="logo" src={`/${unit.slug}/logo`} alt={unit.name} width="56" height="56" />
        ) : (
          <div class="logo badge" role="img" aria-label="ripiw.id"><BadgeCheck /></div>
        )}
        <h1>Terima kasih sudah berkunjung!</h1>
        <p class="sub">Bagikan kesan Anda agar tempat ini semakin bermanfaat.</p>
      </header>

      <section class="choices">
        <a class={canReview ? "card" : "card off"} href={canReview ? `/${unit.slug}/go${q}` : undefined}>
          <span class="ico blue"><Pin /></span>
          <span class="txt">
            <b>Beri Ulasan di Google Maps</b>
            <span class="d">{canReview ? "Cerita Anda membantu pengunjung lain mengenal kami" : "Tautan ulasan belum diatur oleh pemilik toko"}</span>
          </span>
          <span class="go"><Chevron /></span>
        </a>
        <div class="or">ATAU</div>
        <a class="card" href={`/${unit.slug}/feedback${q}`}>
          <span class="ico green"><Headset /></span>
          <span class="txt">
            <b>Ada kendala atau masukan?</b>
            <span class="d">Sampaikan agar bisa kami tindaklanjuti.</span>
          </span>
          <span class="go"><Chevron /></span>
        </a>
      </section>
      <Footer />
    </Layout>
  );
};

export const NotFoundPage = () => (
  <Layout title="Halaman tidak aktif">
    <header class="top">
      <h1>Halaman tidak ditemukan</h1>
      <p class="sub">Halaman ulasan toko ini sedang tidak aktif atau tidak ditemukan.</p>
    </header>
    <Footer />
  </Layout>
);
