# Sirkuit Kilat

Game balap skuter listrik 3D berbahasa Indonesia untuk PC. Penonton bergabung lewat komentar. Setiap unit Gift memberi NOS selama lima detik waktu balapan. Semua interaksi di antarmuka lokal adalah simulasi tanpa pembayaran.

![Balapan di Sirkuit Dermaga](docs/pratinjau.jpg)

## Coba tanpa instalasi

Klik dua kali **[Sirkuit Kilat.html](Sirkuit%20Kilat.html)** di folder proyek. Game, aset 3D, dan fon sudah disertakan dalam satu file. Buka di Edge atau Chrome dengan WebGL 2 aktif. Versi ini menjalankan demo, komentar, dan Gift simulasi secara offline.

## Jalankan dengan relai di Windows

Buka **Jalankan.cmd** lalu buka [Sirkuit Kilat](http://127.0.0.1:5187) di Edge atau Chrome dengan WebGL 2 aktif. Biarkan jendela server terbuka. Gunakan Ctrl+C di terminal server untuk menghentikannya.

Jika memakai terminal dengan Node.js dan npm, jalankan perintah berikut dari folder proyek. Instalasi hanya diperlukan pada salinan baru yang belum memiliki paket lokal.

```powershell
npm.cmd ci
npm.cmd start
```

| Tautan lokal | Fungsi |
|---|---|
| [Demo](http://127.0.0.1:5187/) | Langsung menonton delapan pembalap. Gift dapat dicoba pada pembalap demo. |
| [Sesi kosong](http://127.0.0.1:5187/?local=1) | Menunggu komentar pertama sebelum hitung mundur 30 detik. |
| [Sesi kosong dengan layar 9:16](http://127.0.0.1:5187/?local=1&stream=1) | Tampilan bersih untuk sumber browser 1080 × 1920. |
| [Overlay TikTok](http://127.0.0.1:5187/overlay) | Overlay vertikal 9:16 dengan kontrol disembunyikan. Cocok sebagai Browser Source. |

## Coba satu ronde

1. Pilih **Ikut balap**. Masukkan nama dan komentar. Mengirim komentar pertama mengakhiri demo dan membuka grid baru.
2. Setelah peserta pertama masuk, vote **Arena** berlangsung 10 detik. Tulis `A` untuk Sirkuit Dermaga atau `B` untuk Neon Ridge.
3. Vote **LAP** berlangsung 10 detik berikutnya. Tulis `3`, `5`, atau `10`. Jika sebuah tahap tidak mendapat suara, game memilih opsi secara acak.
4. Tambahkan nama lain atau pilih **Mulai sekarang** setelah grid terbuka. Jika hanya ada satu peserta, game menghadirkan tiga lawan CPU.
5. Pilih **Kirim Gift** dan tentukan pengirim. Coba Rose lalu Galaxy. Setelah Rose habis, Galaxy aktif selama lima detik lagi. Jika pengirim baru belum ikut, masukkan nama yang sama saat berkomentar.
6. Klik nama di klasemen untuk mengikuti pembalap lain. Gunakan **Semua pembalap** untuk melihat peserta di luar lima besar.
7. Kirim komentar dari penonton lain ketika balapan sudah berjalan. Namanya masuk antrean pit. Setelah podium selesai, peserta yang menunggu masuk sesuai urutan.

| Tombol | Fungsi |
|---|---|
| J / G | Komentar / Gift |
| C | Kamera otomatis, kejar, duel, atau udara |
| M | Suara motor, angin, ban, tribune, dan NOS |
| Spasi | Jeda atau lanjut |
| F | Layar penuh |
| Esc | Keluar dari mode siaran, menutup dialog, atau melanjutkan balapan yang dijeda |

**Pengaturan** menyediakan mode grafik Auto, Tinggi, dan Hemat. Auto menyesuaikan resolusi internal mengikuti kecepatan render. Hemat mengurangi resolusi dan mematikan pantulan SSR. Suara awalnya nonaktif agar mematuhi aturan autoplay browser. Pilih ikon speaker atau tekan M untuk menyalakannya. Setelah suara diaktifkan, `RACE.mp3` mulai saat fase Race, beep berbunyi pada 3, 2, 1, dan GO, lalu suara NOS berbentuk sweep elektronik diputar setiap Gift mengaktifkan NOS.

Vote Arena dan Vote LAP masing-masing berlangsung 10 detik. Setelah itu countdown grid berlangsung 30 detik. Tombol **Mulai sekarang** tetap tersedia sebagai override operator. Jika tidak ada suara pada tahap vote, opsi dipilih secara acak. Setelah grid dikunci, countdown akhir berbunyi 3, 2, 1, lalu GO.

## Siaran dan relai lokal

Prototipe menyertakan penerima data lokal. **Akses TikTok LIVE asli belum dipasang atau diuji.** Gunakan konektor yang memiliki akses ke komentar dan Gift di akun host. Periksa ketentuan serta program [TikTok for Gaming](https://cp-game.tiktok.com/interactive-game-registration) sebelum menyiarkan interaksi berbayar.

Panduan langkah demi langkah dan contoh adapter tersedia di [TIKTOK_CONNECT.md](TIKTOK_CONNECT.md).

- Untuk mengatur kamera dan membuat komentar simulasi saat siaran, tangkap jendela game yang sama. Pilih **Pengaturan → Mode siaran 9:16**. Pangkas area hitam kiri dan kanan jika jendela lebar. Tombol J dan G tetap bisa dipakai, tetapi dialog ikut terlihat bila jendela tersebut disiarkan.
- Untuk umpan otomatis, masukkan URL `/overlay` atau URL dengan `?stream=1` sebagai sumber browser. Tentukan lebar 1080, tinggi 1920, dan target 60 FPS. Pastikan sumber terus berjalan saat berpindah adegan. Tinjau hasil rekaman lokal untuk memeriksa performa dan posisi kontrol TikTok.
- Setiap tab menjalankan simulasi tersendiri. Komentar dan Gift lewat relai diterima semua tab aktif. Tombol di halaman hanya mengubah tab itu. Memuat ulang halaman, mengatur ulang sesi, atau mengirim peristiwa `end` menghapus saldo. Jeda menghentikan waktu balap dan konsumsi NOS.

Konektor mengirim `POST http://127.0.0.1:5187/events` dengan `Content-Type: application/json`. Server hanya mendengarkan alamat loopback. Uji komunikasi dari PowerShell di komputer yang sama setelah membuka sesi kosong.

```powershell
$url = 'http://127.0.0.1:5187/events'
Invoke-RestMethod -Method Post -Uri $url -ContentType 'application/json' -Body '{"eventId":"c-001","type":"comment","userId":"u-17","username":"rani_live","name":"Rani"}'
Invoke-RestMethod -Method Post -Uri $url -ContentType 'application/json' -Body '{"eventId":"g-001","type":"gift","userId":"u-17","username":"rani_live","giftName":"Galaxy","count":1}'
```

| Properti | Isi |
|---|---|
| `eventId` | ID unik yang stabil saat dikirim ulang. Gunakan ID berbeda untuk setiap pembaruan jumlah Gift. |
| `type` | `comment`, `gift`, atau `end` untuk menutup sesi. |
| `userId` | ID akun sebagai teks. Wajib untuk komentar dan Gift. Dua akun bernama sama dapat berlomba terpisah. |
| `name` | Nama yang ditampilkan. Teks komentar dan foto profil tidak diperlukan oleh game. |
| `username` | Username TikTok yang dipertahankan sebagai identitas tampilan. Jika kosong, game memakai `uniqueId` atau `userId`. |
| `gift` | Nama hasil pemetaan ID katalog ke `Rose`, `Heart Me`, `Galaxy`, atau `Lion`. Nama lain memakai kekuatan Rose. |
| `giftName` | Alias yang diterima relai untuk `gift`. Connector dapat mengirim nama Gift TikTok di sini. |
| `count` | Jumlah unit Gift, secara bawaan 1. |
| `streakId` | Opsional. Jika disertakan, `count` adalah total kumulatif dalam rangkaian yang sama. Urutan 1, 2, 3, 3 memberi tiga aktivasi. |

Relai juga menerima `uniqueId`, `unique_id`, `nickname`, `displayName`, `repeatCount`, `repeat_count`, `giftCount`, dan objek `user` atau `gift` sederhana. Nilai tersebut dinormalisasi ke `userId`, `username`, `name`, `gift`, dan `count`. HTTP 202 menandakan data diteruskan ke klien yang tersambung. Jika tidak ada klien, server mengembalikan 503. Ulangi dengan ID yang sama setelah klien tersambung. Server tidak menyimpan riwayat peristiwa. Hindari memasukkan token TikTok atau cookie ke kolom data.

## Pengembangan

- `npm.cmd test` menjalankan uji logika lintasan, ronde, NOS, deteksi duplikat, antrean, waktu finis, DNF, dan putar ulang.
- `npm.cmd run test:browser` menguji alur browser dengan server pengujian terpisah di port 5189. Tangkapan layar tersimpan di `.qa/`.
- `npm.cmd run build` menghasilkan bundel di `dist/`. Muat ulang browser setelah membangun perubahan. Server membaca bundel itu dari disk.
- `npm.cmd run offline` membangun ulang berkas HTML mandiri dari kode dan aset yang sama.
- `src/race.js` memuat logika simulasi 60 langkah per detik dan tabel Gift. `src/track.js` menyimpan bentuk lintasan. `src/harbor.js`, `src/rider.js`, dan `src/render.js` menangani dunia 3D, animasi, kamera, dan efek. `src/main.js` menangani masukan dan tampilan. [Dokumen desain](GAME_DESIGN.md) menjabarkan target awal.

Model dibuat dari geometri 3D prosedural. Perilaku kendaraan memakai model lintasan dan batas traksi sederhana. Waktu putaran bervariasi menurut manuver dan Gift. Performa 1080p60 dengan aplikasi siaran harus diukur pada perangkat penyiar.

## Hasil uji lokal

Uji singkat di Edge tanpa jendela menggunakan Intel Graphics. Pada kedua pengukuran, 16 pembalap terdaftar dan masing-masing mendapat NOS. Hasil berikut mengukur laju render browser.

| Konfigurasi | Hasil pengamatan |
|---|---|
| Layar 1080 × 1920, grafik Auto, tanpa rekaman | 56–58 FPS dengan resolusi internal 988 × 1756 |
| Grafik Tinggi pada 1080 × 1920, perekaman kanvas 3D menggunakan MediaRecorder VP8 selama 6,5 detik | Sekitar 35 FPS, rata-rata 28,8 ms per frame |

Uji perekaman hanya mencakup kanvas WebGL. Lapisan teks, suara, OBS, TikTok LIVE Studio, dan koneksi ke akun TikTok belum diuji bersama pada sesi siaran. Target 60 FPS memerlukan anggaran sekitar 16,7 ms per frame. Coba Auto atau Hemat saat melakukan uji rekam siaran.

## Aset

Panorama [Qwantani Sunset](https://polyhaven.com/a/qwantani_sunset_puresky) serta material [Asphalt 02](https://polyhaven.com/a/asphalt_02), [Concrete Wall 009](https://polyhaven.com/a/concrete_wall_009), [Metal Plate 02](https://polyhaven.com/a/metal_plate_02), dan [Rubber Tiles](https://polyhaven.com/a/rubber_tiles) berasal dari Poly Haven dengan [lisensi CC0](https://polyhaven.com/en/license). Fon Barlow dan Barlow Condensed, ikon Lucide, serta Three.js dibundel lokal. `RACE.mp3` berasal dari file pengguna di `C:\Users\51225063\Downloads\RACE.mp3` dan disalin ke `public/race.mp3`. Salinan lisensi terdapat di `dist/licenses/` setelah build.
