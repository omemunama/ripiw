# Penanganan keluhan yang tidak terlewat — desain singkat

Tanggal: 2026-12-06 · Ukuran: perubahan kecil–sedang · Status: menunggu persetujuan

## Maksud dan alasan
Pembeda ripiw.id dari kartu/NFC biasa (yang hanya mengalihkan ke form ulasan Google) ada dua:
1. Pelanggan diberi **dua pilihan setara**: ulasan Google atau masukan langsung ke toko.
2. Toko dapat **mengelola masukan** dan **diberi tahu seketika lewat Telegram**.

Naik-turunnya ulasan dan mau-tidaknya pelanggan mengisi **di luar tanggung jawab ripiw.id**. Desain ini hanya memastikan janji nomor 2 benar-benar terpenuhi: tidak ada keluhan yang diam-diam terlewat.

## Celah yang ditutup (hasil pembacaan kode)
1. Paket Free hanya menerima Telegram untuk keluhan prioritas **tinggi**; keluhan sedang/rendah menunggu merchant membuka dasbor.
2. Masukan Free yang melewati kuota AI (15/bulan) **tidak dikirim sama sekali** (`flow.ts`: tanpa analisis tidak ada prioritas, dan `aiDown` hanya berlaku bila kuota masih ada).
3. Tidak ada pengingat: cron hanya membuat laporan.
4. Tombol WhatsApp ke pelanggan tidak punya teks awal.
5. Status "diproses" (tampil "Sudah dibaca") terbit otomatis saat dibuka, sehingga terkesan sedang ditangani.

## Tujuan
- Setiap keluhan (dan setiap masukan yang tak bisa dipastikan jenisnya) sampai ke Telegram merchant yang terhubung, di semua paket.
- Keluhan yang belum selesai diingatkan, tidak lebih dari dua kali.
- Merchant dapat menghubungi pelanggan (bila ada izin) dengan satu ketukan dan teks awal yang sopan.

## Bukan tujuan
- Memantau, menyimpan, atau menampilkan rating/jumlah ulasan Google (ketentuan Google membatasi penyimpanan konten Places selain Place ID; lagi pula bukan tanggung jawab produk).
- Halaman status untuk pelanggan; integrasi posting balasan ke Google; WhatsApp berbayar.
- Mengubah skema paket Free/Pro selain yang tertulis di bawah.

## Anti-tujuan (jangan sampai terjadi)
- Mengubah siapa yang melihat tombol ulasan Google, atau menaruh pilihan masukan sebagai penyaring. Dua pilihan tetap setara.
- Teks/pemasaran yang menjanjikan "mencegah ulasan jelek" atau "menaikkan rating".
- Pengingat yang spam atau datang tengah malam.

## Pendekatan yang dipertimbangkan
1. **Tambal saja (dipilih).** Kecil, tanpa layanan luar, langsung menutup celah.
2. Tambal + pemantauan rating Google: ditolak karena batasan penyimpanan konten Google, dan di luar tanggung jawab ripiw.
3. Tambal + halaman status pelanggan: ditunda; manfaatnya belum jelas sebelum ada pemakaian nyata.

## Rancangan
**Aturan notifikasi masukan baru** (menggantikan logika di `flow.ts`), bila `tgChatId` terisi:
- Pro dengan `notifyAll`: semua masukan.
- Semua paket: jenis **keluhan** (berapa pun prioritasnya), bila `notifyHigh` aktif. Tombol `notifyHigh` dinamai ulang di UI menjadi "Keluhan".
- Semua paket: masukan **belum teranalisis** (AI mati atau kuota habis) dikirim polos dengan catatan "belum dianalisis", karena jenisnya tak diketahui.
- Pujian dan saran pada Free tidak dikirim (tetap terlihat di dasbor).

**Pengingat:** cron per jam (07:00–20:00 WIB) memilih masukan berjenis keluhan atau belum teranalisis yang belum `selesai`. Pengingat pertama setelah 24 jam, kedua setelah 72 jam, lalu berhenti. Dikirim ke Telegram merchant dengan tautan ke dasbor. Kolom baru di `feedback`: `reminders_sent` (default 0) dan `last_reminded_at`. Migrasi hanya menambah kolom, tidak mengubah atau menghapus data.

**Teks awal WhatsApp:** tombol memakai `https://wa.me/{nomor}?text=...` dengan teks tetap (tanpa AI, tanpa kuota): sapaan memakai nama pelanggan bila ada, nama toko, dan topik/kategori. Merchant bebas mengubahnya sebelum mengirim.

**Label status:** "diproses" tetap, tampil "Sudah dibaca"; tambahkan keterangan bahwa "Selesai" ditandai setelah ditangani. Tidak ada perubahan skema status.

**Uji:** tes untuk fungsi keputusan notifikasi (kombinasi paket, jenis, kuota, AI mati), pemilihan pengingat (jeda 24/72 jam, batas dua kali, jam kirim), dan pembuat tautan WhatsApp.

## Panggilan saya (silakan koreksi)
- Pengingat 24 jam dan 72 jam, maksimal dua kali, hanya jam 07:00–20:00 WIB.
- Free menerima semua keluhan, bukan hanya prioritas tinggi. Perbedaan Pro tetap: riwayat tanpa batas, kuota AI 300, laporan, dan semua masukan termasuk pujian.
- Teks WhatsApp tetap, bukan AI.
- Cron tambahan dihitung terhadap batas jumlah Cron Trigger akun (saat ini 2 terpakai).

## Diserahkan ke pembangun
Redaksi final teks pengingat dan teks WhatsApp, nama kolom/indeks pemilihan pengingat, penempatan tombol pengaturan di UI.
