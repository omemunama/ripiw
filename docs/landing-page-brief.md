# Brief: landing page dan kebijakan privasi ripiw.id

Dokumen ini untuk sesi baru yang membuat **landing page `ripiw.id`** dengan skill frontend-design. Semua fakta produk di bawah sudah sesuai dengan aplikasi yang berjalan; jangan menambah klaim di luar ini.

## 1. Tugas

Bangun situs statis dua halaman, bahasa Indonesia:

1. `/` landing page pemasaran.
2. `/privasi` kebijakan privasi (tautan ini dipasang di form pelanggan, lihat bagian 8).

Opsional kalau sempat: `/syarat` (ketentuan layanan singkat). Jangan membuat halaman lain.

Tujuan landing: pemilik usaha kecil paham dalam satu layar apa itu ripiw.id, melihat harga yang jujur, dan menghubungi admin untuk membeli kartu. Belum ada pendaftaran mandiri dan belum ada pembayaran online.

## 2. Produk dalam satu paragraf

ripiw.id adalah **kartu NFC dan QR** yang diletakkan di kasir atau meja. Pelanggan menempelkan ponsel atau memindai QR, lalu melihat halaman netral dengan **dua pilihan setara**: (1) beri ulasan di Google Maps, atau (2) sampaikan masukan atau keluhan secara pribadi ke pemilik toko. Masukan pribadi masuk ke dasbor dan ke Telegram pemilik, sehingga keluhan bisa ditangani sebelum menjadi ulasan publik. Tidak ada aplikasi untuk diunduh pelanggan, tidak ada akun merchant: pemilik masuk dengan kode kartu dan PIN.

Target pembaca: pemilik kafe, restoran, salon, barbershop, klinik, bengkel, toko, dan UMKM lain di Indonesia yang ingin lebih banyak ulasan Google asli dan tidak ingin keluhan terlewat. Nada: ramah, jelas, praktis, tanpa jargon teknis, tanpa hiperbola.

## 3. Cara kerja (untuk bagian "Bagaimana caranya")

1. **Pasang kartu.** Kartu sudah dicetak dengan QR dan chip NFC. Letakkan di kasir atau meja.
2. **Aktifkan sekali.** Scan kartu pertama kali, tempel tautan Google Maps toko Anda dan masukkan PIN dari kartu. Selesai; tautan yang sama sekarang menjadi halaman ulasan toko Anda.
3. **Pelanggan memilih.** Beri ulasan di Google Maps, atau kirim masukan pribadi (kategori, pesan, nama dan WhatsApp opsional).
4. **Anda menanggapi.** Masukan baru masuk ke Telegram Anda. Buka dasbor untuk melihat, menghubungi pelanggan lewat WhatsApp (jika mereka mengizinkan), dan menandai selesai.

## 4. Fitur yang boleh disebut

- Halaman pelanggan netral dengan dua pilihan setara, tanpa akun, tanpa unduh aplikasi.
- Dasbor merchant (PWA, bisa dipasang di layar utama): Beranda, daftar masukan dengan status Baru / Ditangani / Selesai, analitik, logo toko, kode QR.
- Notifikasi **Telegram** untuk setiap masukan baru.
- Tombol WhatsApp dengan pesan pembuka sopan (hanya jika pelanggan mencentang izin dihubungi).
- Paket Plus: **analisis AI** atas masukan (jenis, sentimen, prioritas, ringkasan, saran), **laporan harian** dengan rangkuman AI, riwayat tanpa batas, pilihan notifikasi hanya untuk keluhan berat.
- Satu kartu bisa dipindah ke tempat lain (ganti tautan Maps) dengan PIN.
- Kartu tetap berfungsi walaupun paket berakhir: halaman pelanggan tidak pernah dibatasi.

## 5. Paket dan harga (angka resmi)

- Nama paket: **Basic** (yang didapat dari pembelian kartu) dan **Plus** (langganan). Nama "Pro" sengaja dicadangkan untuk tingkat di atas Plus di masa depan; **jangan menyebut "Pro" di halaman mana pun**, dan jangan menyebut "Gratis" sebagai nama paket (kartu tidak gratis).
- **Kartu: Rp35.000, sekali bayar.**
- Aktivasi pertama otomatis memberi **Plus gratis 1 bulan**.
- **Plus: Rp10.000 per bulan**, dibayar lewat Lynk.id dengan kode kartu di catatan pesanan, lalu admin menandai lunas. Bisa 1, 3, 6, atau 12 bulan.
- Setelah masa Plus habis, kartu **turun ke Basic**, tidak mati.

| | Basic | Plus |
|---|---|---|
| Halaman pelanggan (ulasan + masukan) | ya | ya |
| Notifikasi Telegram setiap masukan | ya | ya |
| Riwayat masukan di dasbor | 7 hari terakhir | tanpa batas |
| Analisis AI per masukan | tidak | ya (hingga 300 per bulan) |
| Laporan harian + rangkuman AI | tidak | ya |
| Pilihan notifikasi hanya keluhan berat | tidak | ya |

Pembelian: **hubungi admin** (tombol WhatsApp). Nomor admin belum ditentukan: pakai placeholder `{{NOMOR_WA_ADMIN}}` di satu tempat yang mudah diganti, jangan menaruh nomor palsu.

## 6. Batas kebijakan (WAJIB, jangan dilanggar di teks maupun visual)

Google Maps melarang beberapa praktik, dan ripiw.id sengaja dirancang agar tidak melakukannya. Teks landing tidak boleh menyiratkan hal berikut:

- **Dilarang menjanjikan** "bintang 5", "naikkan rating", "ulasan dijamin", atau "lebih banyak ulasan positif". Boleh: "mudahkan pelanggan memberi ulasan", "lebih banyak pelanggan punya jalan untuk bersuara".
- **Dilarang menyiratkan penyaringan**: jangan bilang keluhan "dicegah naik ke Google" atau "hanya pelanggan puas yang diarahkan ke Google". Faktanya, **dua pilihan selalu tampil setara untuk semua pelanggan**. Posisikan masukan pribadi sebagai "jalur tambahan bagi yang ingin bicara langsung ke pemilik".
- **Dilarang** menyebut imbalan, diskon, atau hadiah untuk ulasan, kuota ulasan per staf, atau papan peringkat karyawan.
- Jangan menulis testimoni, logo klien, jumlah pengguna, atau angka hasil yang belum ada. Belum ada pelanggan berbayar. Pakai mockup antarmuka yang jelas bertanda contoh, bukan data nyata.
- Jangan mengklaim "resmi dari Google" atau memakai logo Google selain tautan teks seperlunya.

## 7. Identitas visual

Dasbor memakai token berikut (ambil dari `apps/merchant/src/styles.css`); landing sebaiknya terasa satu keluarga dengan aplikasi tetapi boleh lebih ekspresif.

- Primer biru: `#004ac6`, varian terang `#2563eb`, teks di atas primer `#fff`.
- Latar `#faf8ff`; permukaan `#fff`; lapisan lembut `#f3f3fe`, `#ededf9`; sekunder `#eef0ff` dengan teks `#394c84`.
- Teks `#191b23`, teks redup `#434655`, garis `#c3c6d7`.
- Status: hijau `#15803d` (latar `#dcfce7`), kuning `#b45309` (latar `#fef3c7`), merah `#ba1a1a` (latar `#ffdad6`).
- Font: sistem (`system-ui`), tanpa CDN. Sudut membulat ±12px.
- Logo: `apps/merchant/public/brand/logo.png` (berwarna) dan `logo-white.png` (untuk latar gelap), 695×160 px. Ikon: `favicon.png`, `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` di folder yang sama. Salin ke proyek landing.
- Ilustrasi hero yang diusulkan: ponsel menempel pada kartu di meja kasir, dan layar halaman pelanggan dengan dua pilihan ("Beri Ulasan di Google Maps" dan "Ada kendala atau masukan?"). Teks persis di halaman pelanggan: judul "Terima kasih sudah berkunjung!", sub "Bagikan kesan Anda agar tempat ini semakin bermanfaat.".

## 8. Struktur landing yang diusulkan

1. Header: logo, tautan "Cara kerja", "Harga", "Privasi", tombol **Masuk merchant** (ke `https://app.ripiw.id`) dan tombol utama **Hubungi untuk beli** (WhatsApp).
2. Hero: janji satu kalimat, sub, CTA, mockup ponsel.
3. Masalah singkat: ulasan Google penting tetapi pelanggan jarang meluangkan waktu; keluhan sering baru diketahui setelah terlambat.
4. Cara kerja 4 langkah (bagian 3).
5. Dua pilihan setara untuk pelanggan (jelaskan jujur bagian 6).
6. Fitur untuk pemilik: dasbor, Telegram, WhatsApp, AI (Plus).
7. Harga: kartu Rp35.000, Plus gratis 1 bulan lalu Rp10.000 per bulan, tabel Basic vs Plus.
8. FAQ: perlu aplikasi? (tidak) / perlu akun? (tidak, kode + PIN) / bagaimana kalau lupa PIN? (hubungi admin, dibuatkan PIN baru) / kartu bisa dipindah ke toko lain? (ya) / kalau Plus habis? (turun ke Basic, kartu tetap berfungsi) / apakah data pelanggan aman? (tautkan ke privasi) / apakah ini melanggar aturan Google? (jelaskan dua pilihan setara, tanpa imbalan).
9. CTA akhir dan footer: logo, tautan Privasi, kontak, "ripiw.id".

## 9. Halaman `/privasi`

Tulis dalam bahasa awam, singkat, berstruktur. **Fakta aplikasi saat ini** (gunakan persis, jangan menambah yang tidak ada):

**Siapa kami:** penyelenggara layanan ripiw.id. Nama pengelola/badan dan kontak privasi: `{{NAMA_PENGELOLA}}`, `{{EMAIL_KONTAK}}`.

**Data pelanggan (orang yang memindai kartu):**
- Tidak ada akun dan tidak ada cookie pelacak di halaman pelanggan.
- Jika mengirim masukan: kategori, isi pesan, nama (opsional), nomor WhatsApp (opsional), dan pilihan izin dihubungi.
- Dicatat pula: sumber kunjungan (QR, NFC, atau langsung) dan waktu. Alamat IP **tidak disimpan mentah**; hanya hash searah (dengan garam rahasia) untuk membatasi kiriman berulang.
- Data itu **hanya dikirim ke pengelola toko yang kartunya dipindai** (termasuk lewat Telegram milik pengelola itu). ripiw.id tidak menjual data dan tidak memakainya untuk iklan.
- Toko hanya boleh menghubungi lewat WhatsApp jika pelanggan mencentang izin.

**Data merchant:** nama toko, tautan Google Maps, logo yang diunggah, kode kartu, PIN (disimpan hanya dalam bentuk hash, tidak bisa dibaca kembali), nomor WhatsApp kontak (opsional), chat ID Telegram jika dihubungkan, catatan penanganan masukan, status paket dan masa Plus.

**Pemrosesan AI (hanya paket Plus):** isi masukan dianalisis dengan **Cloudflare Workers AI** untuk menentukan jenis, sentimen, prioritas, ringkasan, dan menyusun laporan. Paket Basic tidak memakai AI.

**Pihak ketiga yang memproses data:** Cloudflare (hosting, basis data, penyimpanan logo, AI), Telegram (pengiriman notifikasi ke pengelola), Google (tautan ke Google Maps; ulasan di Google tunduk pada kebijakan Google sendiri, bukan ripiw.id).

**Keamanan:** koneksi HTTPS, PIN di-hash dengan kunci rahasia, sesi login bertanda tangan, pembatasan percobaan PIN. Jangan menulis "100% aman".

**Hak dan permintaan:** cara meminta akses atau penghapusan data lewat `{{EMAIL_KONTAK}}`; penghapusan masukan tertentu dilakukan oleh admin atas permintaan.

**Penyimpanan data (keputusan pemilik: data disembunyikan, tidak dihapus otomatis):** masukan pelanggan tetap tersimpan di server selama kartu merchant ada. Di paket Basic, dasbor hanya menampilkan masukan 7 hari terakhir. Masukan yang lebih lama **tidak ditampilkan dan tidak dapat dilihat merchant, tetapi tetap tersimpan** dan tampil lagi bila Plus aktif. Tulis ini apa adanya, dengan kalimat sederhana. Jangan menulis kata "dihapus" untuk masukan yang lewat 7 hari, karena itu tidak benar. Jangan menjanjikan "terenkripsi" atau "100% aman" kecuali pemilik sudah memverifikasinya; cukup tulis bahwa data disimpan di infrastruktur Cloudflare dan hanya bisa diakses oleh merchant pemilik kartu (dengan PIN) serta pengelola layanan. Yang **masih perlu diputuskan pemilik** dan harus ditulis sebagai placeholder: `{{LAMA_PENYIMPANAN}}` untuk berapa lama data disimpan setelah kartu tidak dipakai lagi atau berhenti berlangganan (belum ada penghapusan otomatis di sistem). Pelanggan yang mengirim masukan berhak meminta penghapusan lewat `{{EMAIL_KONTAK}}` (dilakukan admin). Catat di akhir pekerjaan bahwa pemilik harus memutuskan kebijakan ini sebelum halaman diterbitkan. Jangan mengarang angka.

**Perubahan kebijakan:** tanggal berlaku `{{TANGGAL}}`, pemberitahuan lewat halaman ini.

Catatan hukum: ini bukan nasihat hukum; sarankan pemilik meninjau ulang terhadap UU Pelindungan Data Pribadi (UU PDP) sebelum terbit.

## 10. Teknis

- Proyek **terpisah** dari aplikasi: buat di folder baru `/Users/nursulaeman/Projects/ripiw-landing` (repo git sendiri). Jangan mengubah repo `ripiw`, Worker, `r.ripiw.id`, atau `app.ripiw.id`.
- **Stack (sudah diputuskan): Astro** (output statis, tanpa JavaScript kecuali benar-benar perlu), **CSS biasa** (tanpa Tailwind atau library UI), TypeScript, **pnpm**. Halaman `/privasi` ditulis sebagai Markdown agar mudah diedit pemilik. Header, footer, tabel harga, dan FAQ dibuat sebagai komponen Astro.
- **Hanya lokal.** Jalankan dan uji dengan `pnpm dev` dan `pnpm build` + `pnpm preview`. **Jangan deploy, jangan login ke Cloudflare, jangan membuat proyek atau domain di Cloudflare.** Pemilik akan memeriksa hasilnya dulu; deploy dikerjakan belakangan di sesi aplikasi `ripiw` (target: Cloudflare Workers dengan static assets, domain kustom `ripiw.id`; zona sudah aktif). Siapkan saja `pnpm build` yang menghasilkan folder `dist/` siap unggah dan sertakan `public/_headers`. Tambahkan juga pengalihan `www.ripiw.id` ke `ripiw.id` dalam catatan serah terima, bukan dikerjakan.
- Tanpa CDN pihak ketiga, tanpa font eksternal, tanpa skrip pelacak atau analitik pihak ketiga, tanpa cookie. (Konsisten dengan klaim privasi.)
- Ringan dan cepat di ponsel Android kelas menengah dengan jaringan lambat; gambar ke WebP/AVIF dengan ukuran tetap, `loading="lazy"` kecuali hero.
- Responsif (mobile-first), aksesibel: kontras AA, urutan fokus jelas, label tombol, `lang="id"`, dukung `prefers-reduced-motion`.
- SEO dasar: `<title>`, meta description, Open Graph (gambar 1200×630), `robots.txt`, `sitemap.xml`, JSON-LD `Organization`. Judul disarankan: "ripiw.id — Kartu NFC & QR untuk ulasan Google dan masukan pelanggan".
- Header keamanan lewat berkas `_headers` (nosniff, referrer-policy, `X-Frame-Options: DENY`, CSP ketat tanpa `unsafe-inline` bila memungkinkan).
- Semua teks yang bergantung keputusan pemilik memakai placeholder `{{...}}` yang mudah dicari: `NOMOR_WA_ADMIN`, `NAMA_PENGELOLA`, `EMAIL_KONTAK`, `LAMA_PENYIMPANAN`, `TANGGAL`.

## 11. Definisi selesai

- Dua halaman jadi, tampil baik di lebar 360 px sampai desktop, Lighthouse mobile ≥ 90 untuk Performance, Accessibility, SEO.
- Tidak ada klaim yang melanggar bagian 6; tidak ada testimoni atau angka palsu.
- Semua placeholder terdaftar di akhir pekerjaan, lengkap dengan tempatnya, agar pemilik tinggal mengisi.
- Di akhir, tulis catatan serah terima singkat: cara menjalankan lokal, struktur folder, daftar placeholder, dan apa yang perlu dilakukan saat deploy.
- Setelah terbit (nanti, di sesi aplikasi), alamat final halaman privasi (misalnya `https://ripiw.id/privasi`) diberikan kepada sesi aplikasi untuk dipasang sebagai `PRIVACY_URL` di Worker.
