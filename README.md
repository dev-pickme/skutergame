# Skuterran

[Integrasi Blender melalui MCP untuk dekorasi arena](blender/README.md)

Game balap skuter listrik 3D berbahasa Indonesia untuk PC di **Sirkuit Pelabuhan**. Penonton bergabung dengan mengetik `!akubang`. Batas normal **100 km/jam** di lintasan lurus dengan suspensi skuter aktif, kemudi stang di tikungan ringan/lurusan, kemiringan badan MotoGP proporsional dengan kecepatan & gaya tikungan, NOS otomatis jeda saat tikungan lalu aktif lagi di lurusan dengan gerakan *standing* singkat di awal Gift, serta ragdoll karakter saat benturan. Semua interaksi di antarmuka lokal adalah simulasi tanpa pembayaran.

![Balapan di Sirkuit Pelabuhan di Skuterran](docs/pratinjau.jpg)

*Tampilan Admin mode demo di **Sirkuit Pelabuhan**: logo **skuterran.**, penghitung **LAP**, panel **KLASEMEN** (menampilkan seluruh peserta aktif hingga 16 pembalap beserta tombol **Semua pembalap**), peta lintasan mini, pemilih kamera (**Otomatis** / **Kejar** / **Duel** / **Udara**), tombol **Simulasi komentar** & **Kirim Gift**, serta speedometer batas normal `100 km/jam` dan bar **NOS**.*

## Cuplikan layar

| Sirkuit Pelabuhan | Podium hasil balapan |
|---|---|
| ![Balapan di Sirkuit Pelabuhan](docs/pratinjau.jpg) | ![Podium hasil balapan tiga besar](docs/podium.jpg) |
| **Sirkuit Pelabuhan (`550 m`):** lintasan senja tepi pelabuhan dengan aspal matte bertekstur, derek kontainer, jembatan gantung pelabuhan, serta pembalap yang memiringkan badan saat menikung. | **Podium (`HASIL BALAPAN`):** selebrasi tiga pembalap teratas beserta catatan waktu pemenang, selisih waktu peringkat 2–3 (atau `DNF`), dan hitung mundur `8 detik` menuju ronde berikutnya. |

| Vote Jumlah LAP (10 detik) | Overlay vertikal 9:16 (`/overlay`) |
|---|---|
| ![Voting pilihan jumlah 3, 5, atau 10 lap](docs/vote-lap.jpg) | <img src="docs/overlay.jpg" alt="Overlay vertikal 9:16 Skuterran dengan NOS aktif dan antrean pit" width="270"> |
| **Pilih Jumlah LAP:** peserta memilih `3 LAP` (`1,65 km`), `5 LAP` (`2,75 km`), atau `10 LAP` (`5,5 km`) pada lintasan `550 meter` per putaran. | Cocok sebagai Browser Source OBS `1080 × 1920` tanpa tombol kontrol admin, peta mini, atau toast. Menampilkan klasemen ringkas, indikator NOS (lonjakan kecepatan di atas `100 km/jam` yang otomatis jeda di tikungan), antrean pit, dan ajakan `!akubang`. |

| Pengaturan grafis | Monitor sesi & relai OBS |
|---|---|
| ![Dialog Pengaturan grafis dan pratinjau 9:16](docs/pengaturan.jpg) | ![Dialog Monitor sesi untuk sumber komentar, Gift, dan URL OBS](docs/monitor-sesi.jpg) |
| **Pengaturan:** akses ke **Monitor sesi** & **Pratinjau 9:16**, mode kualitas **Auto** / **Tinggi** / **Hemat**, pembacaan FPS & resolusi kanvas, slider **Resolusi render**, **Kecerahan**, **Saturasi**, **Sudut pandang**, serta sakelar **Bayangan**, **Pantulan**, dan **Blur gerak**. | **Monitor sesi:** status koneksi & jumlah overlay, waktu event terakhir, pilihan sumber (**Offline · Simulasi saja**, **LIVE · Relai + simulasi**, **LIVE · TikFinity Desktop**), URL OBS `http://127.0.0.1:5187/overlay`, serta tombol **Kosongkan sesi** dan **Mulai demo**. |

## Situs informasi

Buka [beranda](http://127.0.0.1:5187/) untuk video, galeri, panduan, ketentuan dan privasi. `npm.cmd run build` menyiapkan **dist/site** sebagai situs statis yang dapat diunggah secara terpisah. Jangan unggah seluruh dist atau membuka server admin ke internet. Sebelum publikasi, konfirmasi identitas, kontak, aturan partisipasi, hak siar dan kebijakan hosting. Uji halaman dengan `node test/site.mjs`.

## Coba tanpa instalasi

Klik dua kali **[Skuterran.html](Skuterran.html)** di folder proyek. Game, aset 3D, dan fon sudah disertakan dalam satu file. Buka di Edge atau Chrome dengan WebGL 2 aktif. Versi ini menjalankan demo, komentar, dan Gift simulasi secara offline.

## Jalankan dengan relai di Windows

Buka **Jalankan.cmd** lalu buka [admin](http://127.0.0.1:5187/admin) di Edge atau Chrome dengan WebGL 2 aktif. Biarkan jendela server terbuka. Gunakan Ctrl+C di terminal server untuk menghentikannya.

Jika memakai terminal dengan Node.js dan npm, jalankan perintah berikut dari folder proyek. Instalasi hanya diperlukan pada salinan baru yang belum memiliki paket lokal.

```powershell
npm.cmd ci
npm.cmd start
```

| Tautan lokal | Fungsi |
|---|---|
| [Admin](http://127.0.0.1:5187/admin) | Kontrol balapan bersama dengan overlay. Alamat /?local=1 juga membuka admin. |
| [Demo mandiri](http://127.0.0.1:5187/?demo=1) | Delapan pembalap contoh, terpisah dari sesi siaran. |
| [Overlay TikTok](http://127.0.0.1:5187/overlay) | Overlay vertikal 9:16 dengan kontrol disembunyikan. Cocok sebagai Browser Source. |

## Kecepatan dan NOS

| Gift | Batas kecepatan | Durasi per unit |
|---|---:|---:|
| Tanpa Gift | 100 km/jam | — |
| Rose | 112 km/jam | 5 detik |
| Heart Me | 125 km/jam | 8 detik |
| Galaxy | 140 km/jam | 12 detik |
| Lion | 155 km/jam | 18 detik |

Aktivasi berjalan berurutan sesuai antrean. Kecepatan aktual dipengaruhi akselerasi, tikungan dan lalu lintas. Admin dan overlay menghaluskan gerakan dengan interpolasi posisi. Waktu finis tetap dihitung oleh simulasi server pada 60 langkah per detik.

## Coba satu ronde

1. Pilih **Simulasi komentar** atau tekan **J**. Isi nama penonton, pilih `!akubang`, lalu klik **Kirim komentar**. Setelah peserta pertama masuk, tahap pendaftaran grid dibuka selama **60 detik** (maksimal 16 peserta) agar seluruh pemain bisa bergabung lebih dulu. Komentar biasa tidak mendaftarkan pemain. Simulasi hanya memengaruhi sesi game dan tidak dikirim ke TikTok.
2. Tambahkan pemain lain selama 60 detik tersebut, atau klik **Lanjut vote** untuk langsung masuk ke tahap voting.
3. Vote **LAP** berlangsung 10 detik. Tulis `3`, `5`, atau `10`. Jika tidak mendapat suara, game memilih opsi secara acak. Setelah voting selesai, lampu start menyala (jika hanya ada satu peserta, game menghadirkan tiga lawan CPU).
4. Pilih **Kirim Gift** dan tentukan pengirim. Coba Rose lalu Galaxy. Setelah Rose habis, Galaxy aktif selama 12 detik. Jika pengirim baru belum ikut, masukkan nama yang sama saat berkomentar.
5. Klik nama di klasemen untuk mengikuti pembalap lain. Gunakan **Semua pembalap** untuk membuka **Daftar pembalap** (nomor start, kecepatan/waktu finis, dan antrean pit **Start berikutnya**).
6. Kirim `!akubang` dari penonton lain ketika pendaftaran sudah ditutup (saat voting atau balapan berlangsung). Namanya masuk antrean pit. Setelah podium selesai, peserta yang menunggu masuk ke grid untuk ronde berikutnya.

| Tombol | Fungsi |
|---|---|
| J / G | Komentar / Gift |
| C | Kamera otomatis, kejar, duel, atau udara |
| M | Suara motor, angin, ban, tribune, dan NOS |
| Spasi | Jeda atau lanjut |
| F | Layar penuh |
| Esc | Keluar dari mode siaran, menutup dialog, atau melanjutkan balapan yang dijeda |

**Pengaturan** menyediakan mode grafik Auto, Tinggi, dan Hemat. Auto menyesuaikan resolusi internal mengikuti kecepatan render. Hemat mengurangi resolusi dan mematikan pantulan SSR. Suara dan musik balapan aktif otomatis (melalui Web Audio agar browser/download manager tidak memicu unduhan otomatis file `.mp3`); jika browser menahan autoplay awal, musik langsung aktif pada interaksi pertama atau klik ikon speaker / tekan **M**. Saat fase Race berjalan, musik diputar otomatis, beep berbunyi pada 3, 2, 1, dan GO, lalu suara NOS berbentuk sweep elektronik diputar setiap Gift mengaktifkan NOS. Kamera **Otomatis** berpindah ke duel salip-menyalip, menyorot penerima Gift hingga Gift selesai lalu kembali ke mode **Otomatis**, serta otomatis berpindah ke pembalap yang masih berlomba apabila pemain terfokus sudah finis (pemain yang sudah finis tidak dapat di-spectate).

Pendaftaran pemain di grid dibuka lebih dulu selama 60 detik (tombol **Lanjut vote** tersedia sebagai override operator). Setelah itu Vote LAP berlangsung 10 detik. Jika tidak ada suara pada tahap vote, opsi dipilih secara acak. Setelah vote selesai, countdown akhir berbunyi 3, 2, 1, lalu GO.

## Siaran dan relai lokal

Pilih **LIVE · TikFinity Desktop** di Monitor sesi untuk mengaktifkan koneksi lokal tanpa kredensial TikTok Developer. Pengujian memakai event simulasi. Gunakan konektor yang memiliki akses ke komentar dan Gift di akun host. Periksa ketentuan serta program [TikTok for Gaming](https://cp-game.tiktok.com/interactive-game-registration) sebelum menyiarkan interaksi berbayar.

Panduan langkah demi langkah dan contoh adapter tersedia di [TIKTOK_CONNECT.md](TIKTOK_CONNECT.md).

- Jalankan **Jalankan.cmd** untuk sesi bersama, termasuk saat tanpa internet. Di **Pengaturan → Monitor sesi**, pilih **Offline · Simulasi saja** untuk simulasi lokal, **LIVE · Relai + simulasi** untuk menerima konektor HTTP serta simulasi, atau **LIVE · TikFinity Desktop** untuk jembatan Desktop. **LIVE · Relai + simulasi** aktif secara bawaan. Indikator relai menandai penerimaan data terakhir, bukan verifikasi siaran TikTok.
- Tambahkan http://127.0.0.1:5187/overlay di OBS sebagai Browser Source 1080 × 1920. Monitor menampilkan jumlah overlay terhubung, pemain, antrean dan waktu event terakhir. Gunakan **Mulai demo** di monitor untuk uji bersama dan **Kosongkan sesi** sebelum siaran.
- Server memegang satu balapan. Jeda, kamera, fokus, kualitas, skala render, saturasi, kecerahan, sudut pandang, bayangan, pantulan dan blur gerak mengikuti admin. Resolusi Auto beradaptasi per tampilan. Audio diatur per tab. Memuat ulang halaman tidak mereset sesi. Menutup server menghapus sesi dan pengaturan bersama.

Dalam mode relai HTTP, konektor mengirim `POST http://127.0.0.1:5187/events` dengan `Content-Type: application/json`. Server hanya mendengarkan alamat loopback. Uji komunikasi dari PowerShell di komputer yang sama setelah membuka sesi kosong.

```powershell
$url = 'http://127.0.0.1:5187/events'
Invoke-RestMethod -Method Post -Uri $url -ContentType 'application/json' -Body '{"eventId":"c-001","type":"comment","userId":"u-17","username":"rani_live","name":"Rani","comment":"!akubang"}'
Invoke-RestMethod -Method Post -Uri $url -ContentType 'application/json' -Body '{"eventId":"g-001","type":"gift","userId":"u-17","username":"rani_live","giftName":"Galaxy","count":1}'
```

| Properti | Isi |
|---|---|
| `eventId` | ID unik yang stabil saat dikirim ulang. Gunakan ID berbeda untuk setiap pembaruan jumlah Gift. |
| `type` | `comment`, `gift`, atau `end` untuk menutup sesi. |
| `userId` | ID akun sebagai teks. Wajib untuk komentar dan Gift. Dua akun bernama sama dapat berlomba terpisah. |
| `name` | Nama yang ditampilkan. Foto profil tidak diperlukan. |
| `comment` | Teks komentar asli. Kirim `!akubang` untuk bergabung atau pilihan vote dari peserta. |
| `username` | Username TikTok yang dipertahankan sebagai identitas tampilan. Jika kosong, game memakai `uniqueId` atau `userId`. |
| `gift` | Nama hasil pemetaan ID katalog ke `Rose`, `Heart Me`, `Galaxy`, atau `Lion`. Nama lain memakai kekuatan Rose. |
| `giftName` | Alias yang diterima relai untuk `gift`. Connector dapat mengirim nama Gift TikTok di sini. |
| `count` | Jumlah unit Gift, secara bawaan 1. |
| `streakId` | Opsional. Jika disertakan, `count` adalah total kumulatif dalam rangkaian yang sama. Urutan 1, 2, 3, 3 memberi tiga aktivasi. |

Relai juga menerima `uniqueId`, `unique_id`, `nickname`, `displayName`, `repeatCount`, `repeat_count`, `giftCount`, dan objek `user` atau `gift` sederhana. Nilai tersebut dinormalisasi ke `userId`, `username`, `name`, `gift`, dan `count`. HTTP 202 berarti event diterima untuk diproses. Komentar biasa diabaikan. HTTP 409 berarti relai dinonaktifkan oleh admin. Hindari memasukkan token TikTok atau cookie ke kolom data.

## Pengembangan

- `npm.cmd test` menjalankan uji logika lintasan, ronde, NOS, deteksi duplikat, antrean, waktu finis, DNF, dan putar ulang.
- `npm.cmd run test:browser` menguji alur browser dengan server pengujian terpisah di port 5189. Tangkapan layar tersimpan di `.qa/`.
- `npm.cmd run build` menghasilkan bundel di `dist/`. Muat ulang browser setelah membangun perubahan. Server membaca bundel itu dari disk.
- `npm.cmd run offline` membangun ulang berkas HTML mandiri dari kode dan aset yang sama.
- `src/race.js` memuat logika simulasi 60 langkah per detik dan tabel Gift. `src/track.js` menyimpan bentuk lintasan. `src/harbor.js`, `src/rider.js`, dan `src/render.js` menangani dunia 3D, animasi, kamera, dan efek. `src/main.js` menangani masukan dan tampilan. [Dokumen desain](GAME_DESIGN.md) menjabarkan target awal.

Pembalap memakai rig dari `blender/Racer.blend`. Untuk membuat ulang `public/racer.glb`, jalankan `blender -b --disable-autoexec blender/Racer.blend -P blender/racer.py` dari folder proyek. Panel merah pada baju mengikuti warna pemain. Skuter memakai `public/scooter.glb` dari `blender/trotineta.blend`. Ekspor ulang dengan `blender -b --disable-autoexec blender/trotineta.blend -P blender/scooter.py`. Warna bodi dan neon mengikuti pemain. Tikungan memakai batas kecepatan bergaya arkade dengan tambahan akselerasi. Performa 1080p60 dengan aplikasi siaran harus diukur pada perangkat penyiar.

## Hasil uji lokal

Uji singkat di Edge tanpa jendela menggunakan Intel Graphics. Pada kedua pengukuran, 16 pembalap terdaftar dan masing-masing mendapat NOS. Hasil berikut mengukur laju render browser.

| Konfigurasi | Hasil pengamatan |
|---|---|
| Layar 1080 × 1920, grafik Auto, tanpa rekaman | 56–58 FPS dengan resolusi internal 988 × 1756 |
| Grafik Tinggi pada 1080 × 1920, perekaman kanvas 3D menggunakan MediaRecorder VP8 selama 6,5 detik | Sekitar 35 FPS, rata-rata 28,8 ms per frame |

Uji perekaman hanya mencakup kanvas WebGL. Lapisan teks, suara, OBS, TikTok LIVE Studio, dan koneksi ke akun TikTok belum diuji bersama pada sesi siaran. Target 60 FPS memerlukan anggaran sekitar 16,7 ms per frame. Coba Auto atau Hemat saat melakukan uji rekam siaran.

## Aset

Panorama [Qwantani Sunset](https://polyhaven.com/a/qwantani_sunset_puresky) serta material [Asphalt 02](https://polyhaven.com/a/asphalt_02), [Concrete Wall 009](https://polyhaven.com/a/concrete_wall_009), [Metal Plate 02](https://polyhaven.com/a/metal_plate_02), dan [Rubber Tiles](https://polyhaven.com/a/rubber_tiles) berasal dari Poly Haven dengan [lisensi CC0](https://polyhaven.com/en/license). Fon Barlow dan Barlow Condensed, ikon Lucide, serta Three.js dibundel lokal. `RACE.mp3` berasal dari file pengguna di `C:\Users\51225063\Downloads\RACE.mp3` dan disalin ke `public/race.mp3`. Salinan lisensi terdapat di `dist/licenses/` setelah build.
